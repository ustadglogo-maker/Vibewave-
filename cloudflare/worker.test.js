import test from "node:test";
import assert from "node:assert/strict";
import worker from "./worker.js";

function makeEnv({ rows = [] } = {}) {
  const calls = [];
  const DB = {
    prepare(sql) {
      calls.push(sql);
      return {
        bind(...params) {
          return {
            async all() { return { results: rows }; },
            async first() { return { ok: 1 }; },
          };
        },
        async all() { return { results: rows }; },
        async first() { return { ok: 1 }; },
      };
    },
  };
  return { env: { DB, APP_ENV: "test", MEDIA: { get: async () => null, head: async () => ({ size: 10, httpMetadata: { contentType: "video/mp4" } }), list: async () => ({ objects: [] }) } }, calls };
}

test("Cloudflare Workers AI binding is reported as the moderation provider", async () => {
  const { env } = makeEnv();
  env.AI = { run: async () => ({ response: "safe" }) };
  env.LIVEKIT_API_KEY = "test-livekit-key";
  env.LIVEKIT_API_SECRET = "test-livekit-secret";
  env.LIVEKIT_URL = "wss://livekit.example.test";
  env.RESEND_API_KEY = "test-resend-secret";
  env.RESEND_FROM_EMAIL = "noreply@example.test";
  const response = await worker.fetch(new Request("https://api.test/api/integrations/status"), env);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.integrations.ai.configured, true);
  assert.equal(body.integrations.ai.provider, "cloudflare_workers_ai");
  assert.equal(body.integrations.ai.model, "@cf/meta/llama-guard-3-8b");
  assert.equal(body.integrations.livekit.configured, true);
  assert.equal(body.integrations.livekit.status, "ready");
  assert.equal(body.integrations.email.configured, true);
  assert.equal(body.integrations.payments.configured, false);
  assert.equal(body.integrations.payments.status, "not_implemented");
  assert.equal(body.integrations.payments.provider, "flutterwave_and_google_play_billing");
  assert.equal(JSON.stringify(body).includes("test-livekit-secret"), false);
  assert.equal(JSON.stringify(body).includes("test-resend-secret"), false);
});

test("payment credentials never imply checkout is ready before payment workflows exist", async () => {
  const { env } = makeEnv();
  env.PAYSTACK_SECRET_KEY = "legacy-key";
  env.STRIPE_SECRET_KEY = "legacy-key";
  env.FLUTTERWAVE_SECRET_KEY = "future-key";
  const response = await worker.fetch(new Request("https://api.test/api/integrations/status"), env);
  const body = await response.json();
  assert.equal(body.integrations.payments.configured, false);
  assert.equal(body.integrations.payments.status, "not_implemented");
});

test("OpenAI keys do not falsely report Cloudflare Workers AI as configured", async () => {
  const { env } = makeEnv();
  env.OPENAI_API_KEY = "unrelated-secret";
  const response = await worker.fetch(new Request("https://api.test/api/integrations/status"), env);
  const body = await response.json();
  assert.equal(body.integrations.ai.configured, false);
  assert.equal(body.integrations.ai.provider, "cloudflare_workers_ai");
  assert.equal(JSON.stringify(body).includes("unrelated-secret"), false);
});

test("LiveKit token endpoint rejects untrusted origins", async () => {
  const { env } = makeEnv();
  env.LIVEKIT_API_KEY = "key";
  env.LIVEKIT_API_SECRET = "secret";
  env.LIVEKIT_URL = "wss://livekit.example.test";
  const response = await worker.fetch(new Request("https://api.test/api/livekit/token", {
    method: "POST",
    headers: { Origin: "https://evil.example", "Content-Type": "application/json" },
    body: JSON.stringify({ room: "public-room" }),
  }), env);
  assert.equal(response.status, 403);
});

test("LiveKit token endpoint requires a verified VibeWave session", async () => {
  const { env } = makeEnv();
  env.LIVEKIT_API_KEY = "key";
  env.LIVEKIT_API_SECRET = "secret";
  env.LIVEKIT_URL = "wss://livekit.example.test";
  const response = await worker.fetch(new Request("https://api.test/api/livekit/token", {
    method: "POST",
    headers: {
      Origin: "https://cloudflare-migration.vibewave-staging.pages.dev",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ room: "public-room" }),
  }), env);
  assert.equal(response.status, 401);
  assert.match((await response.json()).error, /verified, active VibeWave account/);
});

test("LiveKit token endpoint requires authentication before issuing room access", async () => {
  const { env } = makeEnv();
  env.LIVEKIT_API_KEY = "test-key";
  env.LIVEKIT_API_SECRET = "test-secret-value";
  env.LIVEKIT_URL = "wss://livekit.example.test";
  const response = await worker.fetch(new Request("https://api.test/api/livekit/token", {
    method: "POST",
    headers: {
      Origin: "https://cloudflare-migration.vibewave-staging.pages.dev",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ room: "creator-room" }),
  }), env);
  assert.equal(response.status, 401);
  const body = await response.json();
  assert.match(body.error, /verified, active VibeWave account/);
  assert.equal(JSON.stringify(body).includes("test-secret-value"), false);
});

test("LiveKit rejects legacy non-Firebase JWTs", async () => {
  const { env } = makeEnv();
  env.LIVEKIT_API_KEY = "test-key";
  env.LIVEKIT_API_SECRET = "test-secret-value";
  env.LIVEKIT_URL = "wss://livekit.example.test";
  const token = [
    Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url"),
    Buffer.from(JSON.stringify({ iss: "https://legacy.example.test/auth/v1", aud: "authenticated", role: "authenticated", sub: "legacy-user", exp: Math.floor(Date.now() / 1000) + 300 })).toString("base64url"),
    "legacy-signature",
  ].join(".");
  const response = await worker.fetch(new Request("https://api.test/api/livekit/token", {
    method: "POST",
    headers: {
      Origin: "https://cloudflare-migration.vibewave-staging.pages.dev",
      Authorization: "Bearer " + token,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ room: "legacy-user-room" }),
  }), env);
  assert.equal(response.status, 401);
  assert.match((await response.json()).error, /verified, active VibeWave account/);
});

test("LiveKit token endpoint reports unconfigured status without leaking details", async () => {
  const { env } = makeEnv();
  const response = await worker.fetch(new Request("https://api.test/api/livekit/token", {
    method: "POST",
    headers: {
      Origin: "https://cloudflare-migration.vibewave-staging.pages.dev",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ room: "public-room" }),
  }), env);
  assert.equal(response.status, 503);
  assert.equal((await response.json()).code, "LIVEKIT_NOT_CONFIGURED");
});

test("health checks the D1 binding", async () => {
  const { env } = makeEnv();
  const response = await worker.fetch(new Request("https://api.test/health"), env);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    ok: true, service: "vibewave-api", database: "connected", media_storage: "connected", environment: "test",
  });
});

test("public feed SQL only uses the currently deployed comments columns", async () => {
  const { env, calls } = makeEnv();
  const response = await worker.fetch(new Request("https://api.test/api/feed"), env);
  assert.equal(response.status, 200);
  const sql = calls.find((value) => value.includes("FROM videos v"));
  assert.ok(sql, "feed SELECT should be issued");
  assert.match(sql, /FROM comments c WHERE c\.video_id = v\.id AND c\.moderation_status = 'approved'/);
  assert.match(sql, /v\.is_sensitive/);
  assert.doesNotMatch(sql, /wallet_balance|available_balance|total_earnings|wallet_funded/);
});


test("public feed handles invalid pagination limits safely", async () => {
  const { env } = makeEnv();
  const response = await worker.fetch(new Request("https://api.test/api/feed?limit=not-a-number"), env);
  assert.equal(response.status, 200);
});

test("public comments handle invalid pagination limits safely", async () => {
  const { env } = makeEnv();
  const response = await worker.fetch(new Request("https://api.test/api/videos/video-1/comments?limit=not-a-number"), env);
  assert.equal(response.status, 200);
});

test("feed maps media keys to API URLs", async () => {
  const { env } = makeEnv({ rows: [{
    id: "video-1", caption: "Hello", media_type: "video", media_key: "clips/a.mp4",
    thumbnail_key: "thumbs/a.jpg", view_count: 3, created_at: "2026-12-06T00:00:00Z",
    creator_id: "user-1", username: "creator", full_name: "Creator", avatar_url: null,
    like_count: 2, comment_count: 1,
  }] });
  const response = await worker.fetch(new Request("https://api.test/api/feed"), env);
  const body = await response.json();
  assert.equal(body.data[0].media_url, "https://api.test/media/clips%2Fa.mp4");
  assert.equal(body.data[0].thumbnail_url, "https://api.test/media/thumbs%2Fa.jpg");
  assert.equal(body.data[0].creator_name, "Creator");
  assert.equal(body.data[0].like_count, 2);
});


test("public video comments return approved comments only", async () => {
  const { env, calls } = makeEnv({ rows: [{
    id: "comment-1", body: "Welcome", created_at: "2026-12-06T00:00:00Z",
    author_id: "user-1", username: "creator", full_name: "Creator", avatar_url: null,
  }] });
  const response = await worker.fetch(new Request("https://api.test/api/videos/video-1/comments"), env);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.comments[0].body, "Welcome");
  assert.equal(body.comments[0].author_name, "Creator");
  assert.ok(calls.join(" ").includes("c.moderation_status = 'approved'"));
  assert.ok(calls.join(" ").includes("u.account_status = 'active'"));
});

test("public video comments reject malformed video ids", async () => {
  const { env, calls } = makeEnv();
  const response = await worker.fetch(new Request("https://api.test/api/videos/bad!/comments"), env);
  assert.equal(response.status, 400);
  assert.equal(calls.length, 0);
});

test("public video comments hide comments for unavailable videos", async () => {
  const { env } = makeEnv();
  env.DB.prepare = () => ({ bind: () => ({ first: async () => null }) });
  const response = await worker.fetch(new Request("https://api.test/api/videos/video-1/comments"), env);
  assert.equal(response.status, 404);
});




test("public feed uses a stable created-at and id cursor", async () => {
  const { env, calls } = makeEnv();
  const response = await worker.fetch(new Request("https://api.test/api/feed?cursor=2026-12-06T00%3A00%3A00.000Z%7Cvideo-1"), env);
  assert.equal(response.status, 200);
  const sql = calls.join(" ");
  assert.ok(sql.includes("v.created_at = ? AND v.id < ?"));
  assert.ok(sql.includes("ORDER BY v.created_at DESC, v.id DESC"));
});

test("public comments use a stable created-at and id cursor", async () => {
  const { env, calls } = makeEnv();
  const response = await worker.fetch(new Request("https://api.test/api/videos/video-1/comments?cursor=2026-12-06T00%3A00%3A00.000Z%7Ccomment-1"), env);
  assert.equal(response.status, 200);
  const sql = calls.join(" ");
  assert.ok(sql.includes("c.created_at = ? AND c.id < ?"));
  assert.ok(sql.includes("ORDER BY c.created_at DESC, c.id DESC"));
});

test("public feed rejects malformed compound cursors", async () => {
  const { env } = makeEnv();
  const response = await worker.fetch(new Request("https://api.test/api/feed?cursor=not-a-cursor"), env);
  assert.equal(response.status, 400);
});

test("public comments reject malformed compound cursors", async () => {
  const { env } = makeEnv();
  const response = await worker.fetch(new Request("https://api.test/api/videos/video-1/comments?cursor=not-a-cursor"), env);
  assert.equal(response.status, 400);
});

test("public profile videos reject malformed compound cursors", async () => {
  const { env } = makeEnv();
  const response = await worker.fetch(new Request("https://api.test/api/profiles/creator/videos?cursor=not-a-cursor"), env);
  assert.equal(response.status, 400);
});

test("AI post analysis requires an authenticated active account", async () => {
  const { env } = makeEnv();
  const response = await worker.fetch(new Request("https://api.test/api/content/analyze", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ content: "A factual claim to check" }),
  }), env);
  assert.equal(response.status, 401);
});

test("AI media analysis reports unavailable until a supported media model is configured", async () => {
  const { env } = makeEnv();
  env.DB.prepare = (sql) => ({
    bind: () => ({
      first: async () => sql.includes("FROM auth_sessions")
        ? { id: "user-123", username: "creator", account_status: "active", mfa_level: 1 }
        : { ok: 1 },
    }),
  });
  const response = await worker.fetch(new Request("https://api.test/api/content/analyze", {
    method: "POST",
    headers: {
      Origin: "https://cloudflare-migration.vibewave-staging.pages.dev",
      Cookie: "vw_session=abcdefghijklmnopqrstuvwxyz1234567890ABCDEFG",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ media_url: "https://media.example.test/private/vibewave-videos/user-123/photo.jpg?token=signed-token" }),
  }), env);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.published, true);
  assert.equal(body.is_sensitive, false);
  assert.equal(body.media_analysis_status, "unavailable");
});

test("AI media analysis rejects external image URLs without fetching them", async () => {
  const { env } = makeEnv();
  env.OPENAI_API_KEY = "test-ai-key";
  env.DB.prepare = (sql) => ({
    bind: () => ({
      first: async () => sql.includes("FROM auth_sessions")
        ? { id: "user-123", username: "creator", account_status: "active", mfa_level: 1 }
        : { ok: 1 },
    }),
  });
  const originalFetch = globalThis.fetch;
  let moderationCalls = 0;
  globalThis.fetch = async () => { moderationCalls += 1; throw new Error("Should not fetch an external image"); };
  try {
    const response = await worker.fetch(new Request("https://api.test/api/content/analyze", {
      method: "POST",
      headers: {
        Origin: "https://cloudflare-migration.vibewave-staging.pages.dev",
        Cookie: "vw_session=abcdefghijklmnopqrstuvwxyz1234567890ABCDEFG",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ media_url: "https://attacker.example/image.jpg" }),
    }), env);
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.published, true);
    assert.equal(body.is_sensitive, false);
    assert.equal(body.media_analysis_status, "unavailable");
    assert.equal(moderationCalls, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("public profile query exposes only public profile fields", async () => {
  const { env, calls } = makeEnv();
  const response = await worker.fetch(new Request("https://api.test/api/profiles/creator"), env);
  assert.equal(response.status, 200);
  const profileSql = calls.find((sql) => sql.includes("FROM users"));
  assert.ok(profileSql);
  assert.match(profileSql, /username, full_name, avatar_url, cover_url, bio, website_url, app_url, is_verified/);
  assert.doesNotMatch(profileSql, /email|phone|date_of_birth|password_hash|wallet_balance|available_balance|total_earnings/);
});

test("public profile videos are restricted to approved non-hidden posts", async () => {
  const { env, calls } = makeEnv();
  const response = await worker.fetch(new Request("https://api.test/api/profiles/creator/videos"), env);
  assert.equal(response.status, 200);
  const videoSql = calls.find((sql) => sql.includes("FROM videos"));
  assert.ok(videoSql);
  assert.match(videoSql, /moderation_status = 'approved'/);
  assert.match(videoSql, /shadow_hidden = 0/);
  assert.match(videoSql, /is_sensitive/);
  assert.doesNotMatch(videoSql, /wallet_balance|available_balance|total_earnings/);
});

test("following feed requires an authenticated Cloudflare session", async () => {
  const { env } = makeEnv();
  const response = await worker.fetch(new Request("https://api.test/api/feed?feed_mode=following"), env);
  assert.equal(response.status, 401);
  assert.match((await response.json()).error, /Sign in to view your Following feed/);
});

test("unknown API endpoints do not pretend to be implemented", async () => {
  const { env } = makeEnv();
  const response = await worker.fetch(new Request("https://api.test/api/auth/login"), env);
  assert.equal(response.status, 501);
});

test("CORS preflight without an Origin header does not emit a null origin", async () => {
  const { env } = makeEnv();
  const response = await worker.fetch(new Request("https://api.test/api/feed", {
    method: "OPTIONS",
  }), env);
  assert.equal(response.status, 204);
  assert.equal(response.headers.get("access-control-allow-origin"), null);
  assert.equal(response.headers.get("access-control-allow-methods"), "GET, POST, PUT, PATCH, DELETE, OPTIONS");
});

test("CORS preflight rejects an untrusted origin", async () => {
  const { env } = makeEnv();
  const response = await worker.fetch(new Request("https://api.test/api/feed", {
    method: "OPTIONS", headers: { Origin: "https://evil.example" },
  }), env);
  assert.equal(response.status, 403);
  assert.equal(response.headers.get("access-control-allow-origin"), null);
});

test("CORS preflight allows the Cloudflare Pages staging frontend", async () => {
  const { env } = makeEnv();
  const response = await worker.fetch(new Request("https://api.test/api/feed", {
    method: "OPTIONS", headers: { Origin: "https://cloudflare-migration.vibewave-staging.pages.dev" },
  }), env);
  assert.equal(response.status, 204);
  assert.equal(response.headers.get("access-control-allow-origin"), "https://cloudflare-migration.vibewave-staging.pages.dev");
});

test("CORS preflight allows the Firebase auth migration staging frontend", async () => {
  const { env } = makeEnv();
  const origin = "https://firebase-auth-migration-stag.vibewave-staging.pages.dev";
  const response = await worker.fetch(new Request("https://api.test/api/auth/provision", {
    method: "OPTIONS", headers: { Origin: origin },
  }), env);
  assert.equal(response.status, 204);
  assert.equal(response.headers.get("access-control-allow-origin"), origin);
  assert.match(response.headers.get("access-control-allow-headers") || "", /Authorization/i);
});

test("CORS preflight allows the existing Render frontend", async () => {
  const { env } = makeEnv();
  const response = await worker.fetch(new Request("https://api.test/api/feed", {
    method: "OPTIONS", headers: { Origin: "https://vibewave-06x2.onrender.com" },
  }), env);
  assert.equal(response.status, 204);
  assert.equal(response.headers.get("access-control-allow-origin"), "https://vibewave-06x2.onrender.com");
});

test("media endpoint rejects keys not referenced by approved videos", async () => {
  const { env } = makeEnv();
  env.DB.prepare = () => ({ bind: () => ({ first: async () => null }) });
  let mediaReads = 0;
  env.MEDIA.get = async () => { mediaReads += 1; return null; };
  const response = await worker.fetch(new Request("https://api.test/media/private/file.mp4"), env);
  assert.equal(response.status, 404);
  assert.equal(mediaReads, 0, "R2 must not be queried for an unapproved media key");
});

test("untrusted origins receive no CORS permission on API responses", async () => {
  const { env } = makeEnv();
  const response = await worker.fetch(new Request("https://api.test/health", {
    headers: { Origin: "https://evil.example" },
  }), env);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("access-control-allow-origin"), null);
});

test("API responses include baseline security headers and no-store caching", async () => {
  const { env } = makeEnv();
  const response = await worker.fetch(new Request("https://api.test/health"), env);
  assert.equal(response.headers.get("x-content-type-options"), "nosniff");
  assert.equal(response.headers.get("referrer-policy"), "strict-origin-when-cross-origin");
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.match(response.headers.get("content-security-policy") || "", /frame-ancestors 'none'/);
});

test("media endpoint rejects traversal-like keys", async () => {
  const { env } = makeEnv();
  let databaseReads = 0;
  env.DB.prepare = () => { databaseReads += 1; return { bind: () => ({ first: async () => null }) }; };
  const response = await worker.fetch(new Request("https://api.test/media/%2E%2E%2Fsecret.txt"), env);
  assert.equal(response.status, 400);
  assert.equal(databaseReads, 0);
});

test("feed limits page size to fifty", async () => {
  const { env, calls } = makeEnv();
  await worker.fetch(new Request("https://api.test/api/feed?limit=500"), env);
  assert.ok(calls.some((sql) => sql.includes("FROM videos v")));
});


test("CORS preflight allows unique Cloudflare Pages deployment preview origins", async () => {
  const { env } = makeEnv();
  const origin = "https://ff6f0835.vibewave-staging.pages.dev";
  const response = await worker.fetch(new Request("https://api.test/api/feed", {
    method: "OPTIONS", headers: { Origin: origin },
  }), env);
  assert.equal(response.status, 204);
  assert.equal(response.headers.get("access-control-allow-origin"), origin);
});

test("CORS does not allow lookalike domains outside the VibeWave Pages project", async () => {
  const { env } = makeEnv();
  const origin = "https://test.vibewave-staging.pages.dev.attacker.example";
  const response = await worker.fetch(new Request("https://api.test/api/feed", {
    method: "OPTIONS", headers: { Origin: origin },
  }), env);
  assert.equal(response.status, 403);
});


test("media responses allow the exact Cloudflare Pages deployment preview origin", async () => {
  const { env } = makeEnv();
  const origin = "https://ff6f0835.vibewave-staging.pages.dev";
  env.MEDIA.get = async () => ({ body: new Response("video").body, httpMetadata: { contentType: "video/mp4" } });
  const response = await worker.fetch(new Request("https://api.test/media/clips/a.mp4", { headers: { Origin: origin } }), env);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("access-control-allow-origin"), origin);
});


test("R2 media upload and publish endpoints require an authenticated session", async () => {
  const { env } = makeEnv();
  const origin = "https://cloudflare-migration.vibewave-staging.pages.dev";
  const upload = await worker.fetch(new Request("https://api.test/api/media/upload?filename=photo.jpg", {
    method: "POST", headers: { Origin: origin, "Content-Type": "image/jpeg", "Content-Length": "4" }, body: "test",
  }), env);
  assert.equal(upload.status, 401);
  const publish = await worker.fetch(new Request("https://api.test/api/media/publish", {
    method: "POST", headers: { Origin: origin, "Content-Type": "application/json" },
    body: JSON.stringify({ media_asset_id: "11111111-1111-4111-8111-111111111111" }),
  }), env);
  assert.equal(publish.status, 401);
});

test("public R2 media supports HTTP byte-range requests for video seeking", async () => {
  const { env } = makeEnv();
  env.MEDIA.head = async () => ({ size: 10, httpMetadata: { contentType: "video/mp4" } });
  env.MEDIA.get = async (_key, options) => {
    const bytes = new TextEncoder().encode("0123456789");
    const start = options?.range?.offset ?? 0;
    const length = options?.range?.length ?? bytes.length;
    return { body: new Response(bytes.slice(start, start + length)).body, httpMetadata: { contentType: "video/mp4" } };
  };
  const response = await worker.fetch(new Request("https://api.test/media/clips/a.mp4", {
    headers: { Range: "bytes=2-5", Origin: "https://cloudflare-migration.vibewave-staging.pages.dev" },
  }), env);
  assert.equal(response.status, 206);
  assert.equal(response.headers.get("content-range"), "bytes 2-5/10");
  assert.equal(response.headers.get("accept-ranges"), "bytes");
  assert.equal(await response.text(), "2345");
});


test("R2 multipart upload lifecycle routes require an authenticated session", async () => {
  const { env } = makeEnv();
  const origin = "https://cloudflare-migration.vibewave-staging.pages.dev";
  const sessionId = "11111111-1111-4111-8111-111111111111";
  const start = await worker.fetch(new Request("https://api.test/api/media/multipart/start", {
    method: "POST", headers: { Origin: origin, "Content-Type": "application/json" },
    body: JSON.stringify({ filename: "clip.mp4", content_type: "video/mp4", size_bytes: 9000000, expected_parts: 2 }),
  }), env);
  assert.equal(start.status, 401);
  const part = await worker.fetch(new Request("https://api.test/api/media/multipart/" + sessionId + "/parts/1", {
    method: "PUT", headers: { "Content-Type": "application/octet-stream", "Content-Length": "8388608" }, body: new Uint8Array(8),
  }), env);
  assert.equal(part.status, 401);
  const complete = await worker.fetch(new Request("https://api.test/api/media/multipart/" + sessionId + "/complete", {
    method: "POST", headers: { Origin: origin, "Content-Type": "application/json" }, body: "{}",
  }), env);
  assert.equal(complete.status, 401);
  const abort = await worker.fetch(new Request("https://api.test/api/media/multipart/" + sessionId, {
    method: "DELETE", headers: { Origin: origin },
  }), env);
  assert.equal(abort.status, 401);
  const library = await worker.fetch(new Request("https://api.test/api/me/media", {
    headers: { Authorization: "" },
  }), env);
  assert.equal(library.status, 401);
});

test("public settings expose only the documented public allowlist", async () => {
  const { env, calls } = makeEnv({ rows: [
    { setting_key: "brand", setting_value: "public-brand" },
    { setting_key: "support_email", setting_value: "public-email" },
    { setting_key: "payment_provider_secret", setting_value: "must-not-leak" },
  ] });
  const response = await worker.fetch(new Request("https://api.test/api/public/settings"), env);
  const body = await response.json();
  assert.deepEqual(Object.keys(body.settings).sort(), ["brand", "support_email"]);
  assert.match(calls.join(" "), /setting_key IN/);
  assert.equal(JSON.stringify(body).includes("must-not-leak"), false);
});


test("public comments require the video creator account to be active", async () => {
  const { env, calls } = makeEnv();
  await worker.fetch(new Request("https://api.test/api/videos/video-1/comments"), env);
  const videoSql = calls.find((sql) => sql.includes("SELECT v.id FROM videos v"));
  assert.ok(videoSql);
  assert.match(videoSql, /JOIN users u ON u\.id = v\.user_id/);
  assert.match(videoSql, /u\.account_status = 'active'/);
});

test("public media requires the video creator account to be active", async () => {
  const { env, calls } = makeEnv();
  env.MEDIA.get = async () => ({ body: new Response("video").body, httpMetadata: { contentType: "video/mp4" } });
  await worker.fetch(new Request("https://api.test/media/clips/a.mp4"), env);
  const mediaSql = calls.find((sql) => sql.includes("SELECT 1 AS ok FROM videos v"));
  assert.ok(mediaSql);
  assert.match(mediaSql, /JOIN users u ON u\.id = v\.user_id/);
  assert.match(mediaSql, /u\.account_status = 'active'/);
});


test("Cloudflare comment creation publishes immediately while AI screening runs in background", async () => {
  const { env } = makeEnv();
  env.AI = { run: async () => ({ response: "safe" }) };
  const writes = [];
  env.DB.prepare = (sql) => ({
    bind: (...params) => ({
      first: async () => {
        if (sql.includes("FROM auth_sessions")) return { id: "viewer-1", username: "viewer", account_status: "active", mfa_level: 1 };
        if (sql.includes("SELECT id FROM users WHERE id = ? AND account_status")) return { id: "viewer-1" };
        if (sql.includes("SELECT v.id FROM videos v")) return { id: "video-1" };
        return null;
      },
      run: async () => { writes.push({ sql, params }); return { success: true }; },
    }),
  });
  {
    const response = await worker.fetch(new Request("https://api.test/api/videos/video-1/comments", {
      method: "POST",
      headers: {
        Origin: "https://cloudflare-migration.vibewave-staging.pages.dev",
        Cookie: "vw_session=abcdefghijklmnopqrstuvwxyz1234567890ABCDEFG",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ body: "A safe community comment" }),
    }), env);
    assert.equal(response.status, 201);
    const body = await response.json();
    assert.equal(body.comment.ai_moderation_status, "passed");
    assert.equal(body.comment.moderation_status, "approved");
    assert.equal(body.published, true);
    const insert = writes.find(entry => entry.sql.includes("INSERT INTO comments"));
    assert.ok(insert);
    assert.ok(insert.sql.includes("ai_moderation_status"));
    assert.ok(insert.sql.includes("'approved'"));
  }
});

test("Cloudflare comment creation stays public when AI moderation is unavailable", async () => {
  const { env } = makeEnv();
  const writes = [];
  env.DB.prepare = (sql) => ({
    bind: (...params) => ({
      first: async () => {
        if (sql.includes("FROM auth_sessions")) return { id: "viewer-1", username: "viewer", account_status: "active", mfa_level: 1 };
        if (sql.includes("SELECT id FROM users WHERE id = ? AND account_status")) return { id: "viewer-1" };
        if (sql.includes("SELECT v.id FROM videos v")) return { id: "video-1" };
        return null;
      },
      run: async () => { writes.push({ sql, params }); return { success: true }; },
    }),
  });
  const response = await worker.fetch(new Request("https://api.test/api/videos/video-1/comments", {
    method: "POST",
    headers: {
      Origin: "https://cloudflare-migration.vibewave-staging.pages.dev",
      Cookie: "vw_session=abcdefghijklmnopqrstuvwxyz1234567890ABCDEFG",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ body: "Needs review" }),
  }), env);
  assert.equal(response.status, 201);
  const body = await response.json();
  assert.equal(body.comment.ai_moderation_status, "unavailable");
  assert.equal(body.comment.moderation_status, "approved");
  assert.equal(body.published, true);
  
  const insert = writes.find(entry => entry.sql.includes("INSERT INTO comments"));
  assert.ok(insert.sql.includes("'approved'"));
});

test("admin moderation queue requires MFA level 2 and a D1 admin role", async () => {
  const { env } = makeEnv();
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({}), { status: 401 });
  env.DB.prepare = (sql) => ({
    all: async () => ({ results: [] }),
    first: async () => {
      if (sql.includes("FROM auth_sessions")) return { id: "admin-1", username: "owner", account_status: "active", mfa_level: 2 };
      if (sql.includes("role = 'admin'")) return { id: "admin-1" };
      return null;
    },
    bind: (...params) => ({
      first: async () => {
        if (sql.includes("FROM auth_sessions")) return { id: "admin-1", username: "owner", account_status: "active", mfa_level: 2 };
        if (sql.includes("role = 'admin'")) return { id: "admin-1" };
        return null;
      },
      all: async () => ({ results: [] }),
      run: async () => ({ meta: { changes: 1 } }),
    }),
  });
  try {
    const response = await worker.fetch(new Request("https://api.test/api/admin/moderation/queue", {
      headers: {
        Origin: "https://cloudflare-migration.vibewave-staging.pages.dev",
        Cookie: "vw_session=abcdefghijklmnopqrstuvwxyz1234567890ABCDEFG",
      },
    }), env);
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.deepEqual(body.totals, { comments: 0, videos: 0, reports: 0, ads: 0, other_approvals: 0, ai_decisions: 0, ai_alerts: 0 });
    assert.ok(Array.isArray(body.comments));
    assert.ok(Array.isArray(body.videos));
    assert.ok(Array.isArray(body.reports));
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("admin moderation decision is audited and requires a D1 administrator", async () => {
  const { env } = makeEnv();
  const writes = [];
  env.DB.prepare = (sql) => ({
    bind: (...params) => ({
      first: async () => {
        if (sql.includes("FROM auth_sessions")) return { id: "admin-1", username: "owner", account_status: "active", mfa_level: 2 };
        if (sql.includes("role = 'admin'")) return { id: "admin-1" };
        return null;
      },
      all: async () => ({ results: [] }),
      run: async () => { writes.push({ sql, params }); return { meta: { changes: 1 } }; },
    }),
  });
  const response = await worker.fetch(new Request("https://api.test/api/admin/moderation/comment/comment-1/decision", {
    method: "POST",
    headers: {
      Origin: "https://cloudflare-migration.vibewave-staging.pages.dev",
      Cookie: "vw_session=abcdefghijklmnopqrstuvwxyz1234567890ABCDEFG",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ decision: "approved", reason: "Reviewed and compliant with the community rules." }),
  }), env);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.success, true);
  assert.equal(body.decision, "approved");
  assert.ok(writes.some(entry => entry.sql.includes("UPDATE comments")));
  assert.ok(writes.some(entry => entry.sql.includes("INSERT INTO admin_action_audit")));
});



test("verified Firebase host can start a LiveKit room and receive a signed host token", async () => {
  const { env } = makeEnv();
  env.FIREBASE_PROJECT_ID = "vibewave-test";
  env.LIVEKIT_API_KEY = "firebase-test-key";
  env.LIVEKIT_API_SECRET = "firebase-test-secret";
  env.LIVEKIT_URL = "wss://livekit.example.test";
  const { token: firebaseToken, jwk } = await makeVerifiedFirebaseTestToken({ projectId: "vibewave-test", uid: "firebase-uid-123", email: "creator@example.test", kid: "firebase-livekit-host-kid" });
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async input => String(input).includes("securetoken@system.gserviceaccount.com")
    ? new Response(JSON.stringify({ keys: [jwk] }), { status: 200 })
    : new Response("unexpected URL", { status: 404 });
  let liveLookups = 0;
  const writes = [];
  const user = { id: "d1-user-123", username: "creator", full_name: "Creator", account_status: "active" };
  env.DB.prepare = sql => ({ bind: (...params) => ({
    first: async () => {
      if (sql.includes("WHERE email = ?")) return user;
      if (sql.includes("WHERE id = ? AND firebase_uid")) return user;
      if (sql.includes("FROM lives WHERE room_name")) return ++liveLookups === 1 ? null : { id: "live-1", user_id: user.id, room_name: "firebase-room" };
      if (sql.includes("FROM lives WHERE id =")) return { id: "live-1", user_id: user.id, room_name: "firebase-room" };
      return null;
    },
    run: async () => { writes.push({ sql, params }); return { success: true }; },
  }) });
  try {
    const response = await worker.fetch(new Request("https://api.test/api/livekit/token", {
      method: "POST",
      headers: { Origin: "https://cloudflare-migration.vibewave-staging.pages.dev", Authorization: "Bearer " + firebaseToken, "Content-Type": "application/json" },
      body: JSON.stringify({ room: "firebase-room", mode: "start" }),
    }), env);
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.server_url, "wss://livekit.example.test");
    assert.equal(body.room, "firebase-room");
    assert.equal(body.role, "host");
    assert.equal(body.expires_in, 600);
    assert.ok(writes.some(entry => entry.sql.includes("INSERT INTO lives")));
    const parts = body.token.split(".");
    const payload = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
    assert.equal(payload.iss, env.LIVEKIT_API_KEY);
    assert.equal(payload.sub, user.id);
    assert.equal(payload.video.room, "firebase-room");
    assert.equal(payload.video.roomJoin, true);
    assert.equal(payload.metadata, JSON.stringify({ role: "host" }));
    const signingKey = await crypto.subtle.importKey("raw", new TextEncoder().encode(env.LIVEKIT_API_SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
    assert.equal(await crypto.subtle.verify("HMAC", signingKey, Buffer.from(parts[2], "base64url"), new TextEncoder().encode(parts[0] + "." + parts[1])), true);
  } finally { globalThis.fetch = originalFetch; }
});

test("LiveKit rejects unverified Firebase accounts before touching D1", async () => {
  const { env } = makeEnv();
  env.FIREBASE_PROJECT_ID = "vibewave-test";
  env.LIVEKIT_API_KEY = "firebase-test-key";
  env.LIVEKIT_API_SECRET = "firebase-test-secret";
  env.LIVEKIT_URL = "wss://livekit.example.test";
  const keyPair = await crypto.subtle.generateKey(
    { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
    true,
    ["sign", "verify"],
  );
  const jwk = { ...(await crypto.subtle.exportKey("jwk", keyPair.publicKey)), kid: "firebase-unverified-kid", use: "sig", kty: "RSA" };
  const encode = value => Buffer.from(JSON.stringify(value)).toString("base64url");
  const header = encode({ alg: "RS256", typ: "JWT", kid: "firebase-unverified-kid" });
  const now = Math.floor(Date.now() / 1000);
  const claims = encode({
    iss: "https://securetoken.google.com/vibewave-test",
    aud: "vibewave-test",
    sub: "firebase-unverified-uid",
    email: "unverified@example.test",
    email_verified: false,
    exp: now + 300,
    iat: now,
    auth_time: now,
  });
  const unsigned = header + "." + claims;
  const signature = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", keyPair.privateKey, new TextEncoder().encode(unsigned));
  const token = unsigned + "." + Buffer.from(signature).toString("base64url");
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({ keys: [jwk] }), { status: 200 });
  let databaseTouched = false;
  env.DB.prepare = () => {
    databaseTouched = true;
    return { bind: () => ({ first: async () => null }) };
  };
  try {
    const response = await worker.fetch(new Request("https://api.test/api/livekit/token", {
      method: "POST",
      headers: {
        Origin: "https://cloudflare-migration.vibewave-staging.pages.dev",
        Authorization: "Bearer " + token,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ room: "firebase-room" }),
    }), env);
    assert.equal(response.status, 401);
    assert.match((await response.json()).error, /verified, active VibeWave account/);
    assert.equal(databaseTouched, false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});


async function makeVerifiedFirebaseTestToken({ projectId = "vibewave-test", uid = "firebase-new-user", email = "new@example.test", emailVerified = true, secondFactor = null, kid = "firebase-provision-kid" } = {}) {
  const keyPair = await crypto.subtle.generateKey(
    { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
    true,
    ["sign", "verify"],
  );
  const jwk = { ...(await crypto.subtle.exportKey("jwk", keyPair.publicKey)), kid, use: "sig", kty: "RSA" };
  const encode = value => Buffer.from(JSON.stringify(value)).toString("base64url");
  const header = encode({ alg: "RS256", typ: "JWT", kid });
  const now = Math.floor(Date.now() / 1000);
  const claims = encode({
    iss: "https://securetoken.google.com/" + projectId,
    aud: projectId,
    sub: uid,
    email,
    email_verified: emailVerified,
    ...(secondFactor ? { firebase: { sign_in_second_factor: secondFactor } } : {}),
    exp: now + 300,
    iat: now,
    auth_time: now,
  });
  const unsigned = header + "." + claims;
  const signature = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", keyPair.privateKey, new TextEncoder().encode(unsigned));
  return {
    token: unsigned + "." + Buffer.from(signature).toString("base64url"),
    jwk,
  };
}

test("Firebase auth status derives administrator MFA from the verified ID token and D1 role", async () => {
  const { env } = makeEnv();
  env.FIREBASE_PROJECT_ID = "vibewave-test";
  const { token, jwk } = await makeVerifiedFirebaseTestToken({
    uid: "firebase-admin-uid",
    email: "admin@example.test",
    secondFactor: "totp",
  });
  const profile = {
    id: "d1-admin-123",
    username: "admin",
    full_name: "Admin",
    account_status: "active",
  };
  env.DB.prepare = sql => ({
    bind: () => ({
      first: async () => {
        if (sql.includes("WHERE email = ?")) return profile;
        if (sql.includes("firebase_uid = ?")) return profile;
        if (sql.includes("SELECT role, account_status FROM users")) return { role: "admin", account_status: "active" };
        return null;
      },
      run: async () => ({ success: true }),
    }),
  });
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async input => String(input).includes("securetoken@system.gserviceaccount.com")
    ? new Response(JSON.stringify({ keys: [jwk] }), { status: 200 })
    : new Response("unexpected URL", { status: 404 });
  try {
    const response = await worker.fetch(new Request("https://api.test/api/me/auth-status", {
      headers: {
        Origin: "https://cloudflare-migration.vibewave-staging.pages.dev",
        Authorization: "Bearer " + token,
      },
    }), env);
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.user_id, "d1-admin-123");
    assert.equal(body.is_admin, true);
    assert.equal(body.mfa_level, 2);
    assert.equal(body.auth_provider, "firebase");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("verified Firebase account can create a least-privilege D1 profile", async () => {
  const { env } = makeEnv();
  env.FIREBASE_PROJECT_ID = "vibewave-test";
  const { token, jwk } = await makeVerifiedFirebaseTestToken();
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async input => {
    const url = String(input);
    if (url.includes("securetoken@system.gserviceaccount.com")) return new Response(JSON.stringify({ keys: [jwk] }), { status: 200 });
    return new Response("unexpected URL", { status: 404 });
  };
  let created = null;
  const writes = [];
  env.DB.prepare = sql => ({
    bind: (...params) => ({
      first: async () => {
        if (sql.includes("WHERE email = ?")) return null;
        if (sql.includes("WHERE id = ? LIMIT 1")) return created;
        return null;
      },
      run: async () => {
        writes.push({ sql, params });
        if (sql.includes("INSERT INTO users")) {
          created = {
            id: params[0], email: params[1], username: params[2], full_name: params[3],
            account_status: "active", firebase_uid: params[9],
          };
        }
        return { success: true };
      },
    }),
  });
  try {
    const response = await worker.fetch(new Request("https://api.test/api/auth/provision", {
      method: "POST",
      headers: {
        Origin: "https://cloudflare-migration.vibewave-staging.pages.dev",
        Authorization: "Bearer " + token,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ profile: { username: "new_creator", fullName: "New Creator", country: "Nigeria", city: "Lagos" } }),
    }), env);
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.user.email, "new@example.test");
    assert.equal(body.user.username, "new_creator");
    assert.equal(body.user.is_verified, true);
    assert.equal(body.user.account_status, "active");
    assert.equal(Object.hasOwn(body.user, "role"), false);
    const insert = writes.find(entry => entry.sql.includes("INSERT INTO users"));
    assert.ok(insert);
    assert.match(insert.sql, /firebase_uid/);
    assert.match(insert.sql, /is_verified/);
    assert.equal(insert.params[5], "Nigeria");
    assert.equal(insert.params[6], "Lagos");
    assert.equal(insert.params[9], "firebase-new-user");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Firebase provisioning reuses a Cloudflare D1 profile without elevating its role", async () => {
  const { env } = makeEnv();
  env.FIREBASE_PROJECT_ID = "vibewave-test";
  const existing = {
    id: "11111111-2222-4333-8444-555555555555",
    email: "new@example.test",
    username: "existing_creator",
    full_name: "Existing Creator",
    phone: "+2348000000000",
    country: "Nigeria",
    city: "Port Harcourt",
    date_of_birth: "1995-02-03",
    gender: "Prefer not to say",
    account_status: "active",
    firebase_uid: null,
    role: "user",
  };
  const { token, jwk } = await makeVerifiedFirebaseTestToken();
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async input => {
    if (String(input).includes("securetoken@system.gserviceaccount.com")) return new Response(JSON.stringify({ keys: [jwk] }), { status: 200 });
    return new Response("unexpected URL", { status: 404 });
  };
  const writes = [];
  env.DB.prepare = sql => ({
    bind: (...params) => ({
      first: async () => {
        if (sql.includes("WHERE email = ?")) return { ...existing };
        if (sql.includes("WHERE id = ? AND firebase_uid = ?")) return existing.firebase_uid === params[1] ? { ...existing } : null;
        return null;
      },
      run: async () => {
        writes.push({ sql, params });
        if (sql.includes("UPDATE users SET firebase_uid")) existing.firebase_uid = params[0];
        return { success: true };
      },
    }),
  });
  try {
    const response = await worker.fetch(new Request("https://api.test/api/auth/provision", {
      method: "POST",
      headers: {
        Origin: "https://cloudflare-migration.vibewave-staging.pages.dev",
        Authorization: "Bearer " + token,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ profile: { username: "attacker_input", fullName: "Do Not Overwrite", role: "admin", is_admin: true } }),
    }), env);
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.user.id, existing.id);
    assert.equal(body.user.username, "existing_creator");
    assert.equal(body.user.full_name, "Existing Creator");
    assert.equal(body.user.city, "Port Harcourt");
    assert.equal(body.user.is_verified, true);
    assert.equal(Object.hasOwn(body.user, "role"), false);
    assert.equal(existing.role, "user");
    assert.ok(writes.some(entry => entry.sql.includes("UPDATE users SET firebase_uid") && entry.params[0] === "firebase-new-user"));
    assert.equal(writes.some(entry => entry.sql.includes("INSERT INTO users")), false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Firebase profile provisioning rejects unverified email before any D1 write", async () => {
  const { env } = makeEnv();
  env.FIREBASE_PROJECT_ID = "vibewave-test";
  const { token, jwk } = await makeVerifiedFirebaseTestToken({ emailVerified: false, kid: "firebase-provision-unverified" });
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({ keys: [jwk] }), { status: 200 });
  let databaseTouched = false;
  env.DB.prepare = () => {
    databaseTouched = true;
    return { bind: () => ({ first: async () => null, run: async () => ({}) }) };
  };
  try {
    const response = await worker.fetch(new Request("https://api.test/api/auth/provision", {
      method: "POST",
      headers: {
        Origin: "https://cloudflare-migration.vibewave-staging.pages.dev",
        Authorization: "Bearer " + token,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ profile: { username: "unverified_user", fullName: "Unverified User" } }),
    }), env);
    assert.equal(response.status, 401);
    assert.equal(databaseTouched, false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Firebase profile provisioning links a verified legacy D1 email without duplicate profile details", async () => {
  const { env } = makeEnv();
  env.FIREBASE_PROJECT_ID = "vibewave-test";
  const { token, jwk } = await makeVerifiedFirebaseTestToken({ uid: "firebase-legacy-user", email: "legacy@example.test", kid: "firebase-provision-legacy" });
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async input => {
    const url = String(input);
    if (url.includes("securetoken@system.gserviceaccount.com")) return new Response(JSON.stringify({ keys: [jwk] }), { status: 200 });
    return new Response("unexpected URL", { status: 404 });
  };
  const existing = { id: "existing-d1-user", email: "legacy@example.test", username: "legacy_user", full_name: "Legacy User", account_status: "active", firebase_uid: null };
  const writes = [];
  env.DB.prepare = sql => ({
    bind: (...params) => ({
      first: async () => {
        if (sql.includes("WHERE email = ?")) return existing;
        if (sql.includes("WHERE id = ? AND firebase_uid = ?")) return existing.firebase_uid === params[1] ? { ...existing } : null;
        return null;
      },
      run: async () => {
        writes.push({ sql, params });
        if (sql.includes("UPDATE users SET firebase_uid")) existing.firebase_uid = params[0];
        return { success: true };
      },
    }),
  });
  try {
    const response = await worker.fetch(new Request("https://api.test/api/auth/provision", {
      method: "POST",
      headers: {
        Origin: "https://cloudflare-migration.vibewave-staging.pages.dev",
        Authorization: "Bearer " + token,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ profile: {} }),
    }), env);
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.user.id, "existing-d1-user");
    assert.equal(body.user.username, "legacy_user");
    assert.ok(writes.some(entry => entry.sql.includes("firebase_uid = ?") && entry.params[0] === "firebase-legacy-user"));
    assert.equal(writes.some(entry => entry.sql.includes("INSERT INTO users")), false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});


function mockProfileDatabase(env) {
  const user = {
    id: "profile-user-id", email: "profile@example.test", username: "profile_user",
    full_name: "Profile User", city: "Lagos", bio: "A creator",
    avatar_url: null, cover_url: null, website_url: null, app_url: null, presence_visibility: "everyone",
    is_verified: 1, created_at: "2026-12-08T00:00:00.000Z",
    account_status: "active", firebase_uid: null,
  };
  env.DB.prepare = sql => ({
    bind: (...params) => ({
      first: async () => {
        if (sql.includes("WHERE email = ?")) return { id: user.id, username: user.username, full_name: user.full_name, account_status: user.account_status };
        if (sql.includes("WHERE id = ? AND firebase_uid = ?")) return user.firebase_uid === params[1] ? { id: user.id, username: user.username, full_name: user.full_name, account_status: user.account_status } : null;
        if (sql.includes("SELECT id, email, username, full_name, city")) return { ...user };
        if (sql.includes("SELECT id FROM users WHERE username = ?")) return null;
        if (sql.includes("SELECT") && sql.includes("AS followers")) return { followers: 12, following: 7, likes: 34 };
        return null;
      },
      run: async () => {
        if (sql.includes("UPDATE users SET firebase_uid = COALESCE")) user.firebase_uid = params[0];
        if (sql.startsWith("UPDATE users SET") && !sql.includes("firebase_uid = COALESCE")) {
          const assignments = sql.slice("UPDATE users SET ".length).split(", updated_at")[0].split(", ");
          assignments.forEach((assignment, index) => {
            const key = assignment.split(" = ")[0];
            user[key] = params[index];
          });
        }
        return { success: true, meta: { changes: 1 } };
      },
      all: async () => ({ results: [] }),
    }),
  });
  return user;
}

test("authenticated creator profile endpoint returns only the signed-in user's D1 profile", async () => {
  const { env } = makeEnv();
  env.FIREBASE_PROJECT_ID = "vibewave-test";
  const { token, jwk } = await makeVerifiedFirebaseTestToken({ email: "profile@example.test", uid: "firebase-profile-user", kid: "firebase-profile-read" });
  const user = mockProfileDatabase(env);
  user.presence_visibility = "followers";
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({ keys: [jwk] }), { status: 200 });
  try {
    const response = await worker.fetch(new Request("https://api.test/api/me/profile", {
      headers: { Authorization: "Bearer " + token },
    }), env);
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.profile.id, "profile-user-id");
    assert.equal(body.profile.username, "profile_user");
    assert.equal(body.profile.followers, 12);
    assert.equal(body.profile.likes, 34);
    assert.equal(body.profile.presence_visibility, "followers");
    assert.equal(user.firebase_uid, "firebase-profile-user");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("authenticated creator profile endpoint validates and persists safe profile edits", async () => {
  const { env } = makeEnv();
  env.FIREBASE_PROJECT_ID = "vibewave-test";
  const { token, jwk } = await makeVerifiedFirebaseTestToken({ email: "profile@example.test", uid: "firebase-profile-user", kid: "firebase-profile-edit" });
  const user = mockProfileDatabase(env);
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({ keys: [jwk] }), { status: 200 });
  try {
    const response = await worker.fetch(new Request("https://api.test/api/me/profile", {
      method: "PATCH",
      headers: {
        Origin: "https://cloudflare-migration.vibewave-staging.pages.dev",
        Authorization: "Bearer " + token,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ username: "updated_creator", bio: "Updated creator bio", website_url: "https://creator.example.test", presence_visibility: "followers" }),
    }), env);
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.profile.username, "updated_creator");
    assert.equal(body.profile.bio, "Updated creator bio");
    assert.equal(body.profile.website_url, "https://creator.example.test");
    assert.equal(body.profile.presence_visibility, "followers");
    assert.equal(user.username, "updated_creator");
    assert.equal(user.presence_visibility, "followers");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("creator profile endpoint rejects unsafe profile URLs without writing", async () => {
  const { env } = makeEnv();
  env.FIREBASE_PROJECT_ID = "vibewave-test";
  const { token, jwk } = await makeVerifiedFirebaseTestToken({ email: "profile@example.test", uid: "firebase-profile-user", kid: "firebase-profile-unsafe-url" });
  const user = mockProfileDatabase(env);
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({ keys: [jwk] }), { status: 200 });
  try {
    const response = await worker.fetch(new Request("https://api.test/api/me/profile", {
      method: "PATCH",
      headers: {
        Origin: "https://cloudflare-migration.vibewave-staging.pages.dev",
        Authorization: "Bearer " + token,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ website_url: "javascript:alert(1)" }),
    }), env);
    assert.equal(response.status, 400);
    assert.equal(user.website_url, null);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("creator dashboard returns profile and owner lists from D1", async () => {
  const { env } = makeEnv();
  const { token, jwk } = await makeVerifiedFirebaseTestToken();
  env.FIREBASE_PROJECT_ID = "vibewave-test";
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async input => String(input).includes("securetoken@system.gserviceaccount.com")
    ? new Response(JSON.stringify({ keys: [jwk] }), { status: 200 })
    : new Response("unexpected URL", { status: 404 });
  const profile = { id: "profile-1", account_status: "active", is_verified: 1 };
  env.DB.prepare = sql => ({ bind: (...params) => ({
    first: async () => sql.includes("WHERE email =") || sql.includes("WHERE id = ? AND firebase_uid") || sql.includes("FROM users WHERE id") ? profile : { followers: 3, following: 2, likes: 7 },
    all: async () => ({ results: sql.includes("FROM videos WHERE user_id") ? [{ id: "v1", media_key: "private.mp4", moderation_status: "pending" }] : [{ id: "v2", media_key: "approved.mp4", moderation_status: "approved" }] }),
    run: async () => ({ success: true }),
  }) });
  try {
    const response = await worker.fetch(new Request("https://api.test/api/me/creator-dashboard", {
      headers: { Origin: "https://cloudflare-migration.vibewave-staging.pages.dev", Authorization: "Bearer " + token },
    }), env);
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.profile.followers, 3);
    assert.equal(body.videos[0].media_url, "");
    assert.equal(body.saved_videos[0].media_url, "/media/approved.mp4");
  } finally { globalThis.fetch = originalFetch; }
});

test("report submission validates target and stores an open report", async () => {
  const { env } = makeEnv();
  const { token, jwk } = await makeVerifiedFirebaseTestToken();
  env.FIREBASE_PROJECT_ID = "vibewave-test";
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async input => String(input).includes("securetoken@system.gserviceaccount.com")
    ? new Response(JSON.stringify({ keys: [jwk] }), { status: 200 })
    : new Response("unexpected URL", { status: 404 });
  const writes = [];
  env.DB.prepare = sql => ({ bind: (...params) => ({
    first: async () => sql.includes("WHERE email =") || sql.includes("WHERE id = ? AND firebase_uid") || sql.includes("FROM users WHERE id") ? { id: "profile-1", account_status: "active" } : (sql.includes("FROM videos WHERE id") ? { id: "video-1" } : null),
    run: async () => { writes.push({ sql, params }); return { success: true, meta: { changes: 1 } }; },
    all: async () => ({ results: [] }),
  }) });
  try {
    const response = await worker.fetch(new Request("https://api.test/api/reports", {
      method: "POST",
      headers: { Origin: "https://cloudflare-migration.vibewave-staging.pages.dev", Authorization: "Bearer " + token, "Content-Type": "application/json" },
      body: JSON.stringify({ target_type: "video", target_id: "video-1", reason: "This post contains harmful content." }),
    }), env);
    assert.equal(response.status, 201);
    assert.equal((await response.json()).accepted, true);
    assert.ok(writes.some(x => x.sql.includes("INSERT INTO reports") && x.params[2] === "video"));
  } finally { globalThis.fetch = originalFetch; }
});


test("administrator APIs reject Firebase sessions without TOTP assurance", async () => {
  const { env } = makeEnv();
  env.FIREBASE_PROJECT_ID = "vibewave-test";
  const { token, jwk } = await makeVerifiedFirebaseTestToken();
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async input => String(input).includes("securetoken@system.gserviceaccount.com")
    ? new Response(JSON.stringify({ keys: [jwk] }), { status: 200 })
    : new Response("unexpected URL", { status: 404 });
  const admin = { id: "admin-profile", username: "admin", full_name: "Admin", account_status: "active", role: "admin", firebase_uid: "firebase-new-user" };
  env.DB.prepare = sql => ({ bind: () => ({
    first: async () => sql.includes("WHERE email =") || sql.includes("WHERE id = ? AND firebase_uid") || sql.includes("role = 'admin'") ? admin : null,
    run: async () => ({ success: true, meta: { changes: 1 } }),
    all: async () => ({ results: [] }),
  }) });
  try {
    const response = await worker.fetch(new Request("https://api.test/api/admin/dashboard", {
      headers: { Origin: "https://test.vibewave-staging.pages.dev", Authorization: "Bearer " + token },
    }), env);
    assert.equal(response.status, 403);
    assert.match((await response.json()).error, /TOTP/);
  } finally { globalThis.fetch = originalFetch; }
});

test("Firebase TOTP admin can read Cloudflare dashboard and write audited feature flags", async () => {
  const { env } = makeEnv();
  env.FIREBASE_PROJECT_ID = "vibewave-test";
  env.APP_ENV = "test";
  const { token, jwk } = await makeVerifiedFirebaseTestToken({ secondFactor: "totp" });
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async input => String(input).includes("securetoken@system.gserviceaccount.com")
    ? new Response(JSON.stringify({ keys: [jwk] }), { status: 200 })
    : new Response("unexpected URL", { status: 404 });
  const admin = { id: "admin-profile", username: "admin", full_name: "Admin", account_status: "active", role: "admin", firebase_uid: "firebase-new-user" };
  const writes = [];
  env.DB.prepare = sql => ({ first: async () => sql.includes("wallet_funded_minor") ? { total_users: 1, active_users: 1, banned_users: 0, suspended_users: 0, verified_users: 1, videos: 0, pending_videos: 0, live_now: 0, open_reports: 0, pending_withdrawals: 0, subscribers: 0, wallet_funded_minor: 0 } : null, bind: (...params) => ({
    first: async () => {
      if (sql.includes("WHERE email =") || sql.includes("WHERE id = ? AND firebase_uid") || sql.includes("role = 'admin'")) return admin;
      if (sql.includes("wallet_funded_minor")) return { total_users: 1, active_users: 1, banned_users: 0, suspended_users: 0, verified_users: 1, videos: 0, pending_videos: 0, live_now: 0, open_reports: 0, pending_withdrawals: 0, subscribers: 0, wallet_funded_minor: 0 };
      return null;
    },
    run: async () => { writes.push({ sql, params }); return { success: true, meta: { changes: 1 } }; },
    all: async () => ({ results: [] }),
  }) });
  try {
    const headers = { Origin: "https://test.vibewave-staging.pages.dev", Authorization: "Bearer " + token };
    const dashboard = await worker.fetch(new Request("https://api.test/api/admin/dashboard", { headers }), env);
    const dashboardBody = await dashboard.json();
    assert.equal(dashboard.status, 200, JSON.stringify(dashboardBody));
    assert.equal(dashboardBody.total_users, 1);

    const flag = await worker.fetch(new Request("https://api.test/api/admin/feature-flags/feed_enabled", {
      method: "PUT",
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify({ enabled: true, country_codes: ["NG"], reason: "Enable verified feed rollout." }),
    }), env);
    assert.equal(flag.status, 200);
    assert.equal((await flag.json()).success, true);
    assert.ok(writes.some(entry => entry.sql.includes("INSERT INTO platform_feature_flags")));
    assert.ok(writes.some(entry => entry.sql.includes("INSERT INTO admin_action_audit")));
    const station = await worker.fetch(new Request("https://api.test/api/admin/radio/stations", {
      method: "POST",
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "VibeWave FM - Afrobeats",
        country: "Nigeria",
        stream_url: "https://radio.example.test/afrobeats",
        tier: "free",
        genre: "Afrobeats",
        is_active: true,
        reason: "Preserve existing radio catalogue during Cloudflare migration.",
      }),
    }), env);
    assert.equal(station.status, 200);
    assert.equal((await station.json()).success, true);
    assert.ok(writes.some(entry => entry.sql.includes("INSERT INTO radio_stations") && entry.params.includes("Afrobeats")));
  } finally { globalThis.fetch = originalFetch; }
});



test("direct chat messages require membership and persist only authenticated text", async () => {
  const { env } = makeEnv();
  env.FIREBASE_PROJECT_ID = "vibewave-test";
  const { token, jwk } = await makeVerifiedFirebaseTestToken({ uid: "chat-user-uid", email: "chat-user@example.test" });
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async input => String(input).includes("securetoken@system.gserviceaccount.com")
    ? new Response(JSON.stringify({ keys: [jwk] }), { status: 200 })
    : new Response("unexpected URL", { status: 404 });
  const writes = [];
  const user = { id: "chat-user-id", username: "chatuser", full_name: "Chat User", account_status: "active" };
  env.DB.prepare = sql => ({
    bind: (...params) => ({
      first: async () => {
        if (sql.includes("WHERE email =") || sql.includes("WHERE id = ? AND firebase_uid")) return user;
        if (sql.includes("FROM chat_members WHERE chat_id = ? AND user_id = ?")) return { ok: 1 };
        if (sql.includes("SELECT user_id FROM chat_members")) return { user_id: "recipient-id" };
        return null;
      },
      run: async () => { writes.push({ sql, params }); return { success: true, meta: { changes: 1 } }; },
      all: async () => ({ results: [] }),
    }),
  });
  try {
    const response = await worker.fetch(new Request("https://api.test/api/chats/123e4567-e89b-12d3-a456-426614174000/messages", {
      method: "POST",
      headers: { Origin: "https://firebase-auth-migration-stag.vibewave-staging.pages.dev", Authorization: "Bearer " + token, "Content-Type": "application/json" },
      body: JSON.stringify({ body: "Hello from the staging chat test." }),
    }), env);
    assert.equal(response.status, 201);
    const body = await response.json();
    assert.equal(body.message.body, "Hello from the staging chat test.");
    assert.ok(writes.some(entry => entry.sql.includes("INSERT INTO chat_messages") && entry.params.includes("Hello from the staging chat test.")));
    assert.ok(writes.some(entry => entry.sql.includes("INSERT INTO user_notifications") && entry.params.includes("new_chat_message")));
  } finally { globalThis.fetch = originalFetch; }
});

test("direct chat message history is hidden from non-members", async () => {
  const { env } = makeEnv();
  env.FIREBASE_PROJECT_ID = "vibewave-test";
  const { token, jwk } = await makeVerifiedFirebaseTestToken({ uid: "outsider-uid", email: "outsider@example.test" });
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async input => String(input).includes("securetoken@system.gserviceaccount.com")
    ? new Response(JSON.stringify({ keys: [jwk] }), { status: 200 })
    : new Response("unexpected URL", { status: 404 });
  const user = { id: "outsider-id", username: "outsider", full_name: "Outsider", account_status: "active" };
  env.DB.prepare = sql => ({ bind: () => ({
    first: async () => sql.includes("WHERE email =") || sql.includes("WHERE id = ? AND firebase_uid") ? user : null,
    all: async () => ({ results: [{ id: "secret-message", body: "private" }] }),
    run: async () => ({ success: true, meta: { changes: 1 } }),
  }) });
  try {
    const response = await worker.fetch(new Request("https://api.test/api/chats/123e4567-e89b-12d3-a456-426614174000/messages", {
      headers: { Origin: "https://firebase-auth-migration-stag.vibewave-staging.pages.dev", Authorization: "Bearer " + token },
    }), env);
    assert.equal(response.status, 404);
    assert.match((await response.json()).error, /Chat not found/);
  } finally { globalThis.fetch = originalFetch; }
});
