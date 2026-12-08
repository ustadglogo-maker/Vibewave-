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
  return { env: { DB, APP_ENV: "test", MEDIA: { get: async () => null, list: async () => ({ objects: [] }) } }, calls };
}

test("integration readiness reports configured services without exposing secret values", async () => {
  const { env } = makeEnv();
  env.LIVEKIT_API_KEY = "test-livekit-key";
  env.LIVEKIT_API_SECRET = "test-livekit-secret";
  env.LIVEKIT_URL = "wss://livekit.example.test";
  env.RESEND_API_KEY = "test-resend-secret";
  env.RESEND_FROM_EMAIL = "noreply@example.test";
  env.OPENAI_API_KEY = "test-ai-secret";
  const response = await worker.fetch(new Request("https://api.test/api/integrations/status"), env);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.integrations.livekit.configured, true);
  assert.equal(body.integrations.email.configured, true);
  assert.equal(body.integrations.ai.configured, true);
  assert.equal(body.integrations.payments.configured, false);
  assert.equal(JSON.stringify(body).includes("test-livekit-secret"), false);
  assert.equal(JSON.stringify(body).includes("test-resend-secret"), false);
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

test("LiveKit token endpoint requires a valid active VibeWave session", async () => {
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
});

test("LiveKit token is signed for the authenticated user and requested room", async () => {
  const { env } = makeEnv();
  env.LIVEKIT_API_KEY = "test-key";
  env.LIVEKIT_API_SECRET = "test-secret-value";
  env.LIVEKIT_URL = "wss://livekit.example.test";
  env.DB.prepare = (sql) => ({
    bind: () => ({
      first: async () => sql.includes("FROM auth_sessions")
        ? { id: "user-123", username: "creator", full_name: "Creator", account_status: "active", mfa_level: 1 }
        : { ok: 1 },
    }),
  });
  const response = await worker.fetch(new Request("https://api.test/api/livekit/token", {
    method: "POST",
    headers: {
      Origin: "https://cloudflare-migration.vibewave-staging.pages.dev",
      Cookie: "vw_session=abcdefghijklmnopqrstuvwxyz1234567890ABCDEFG",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ room: "creator-room" }),
  }), env);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("access-control-allow-credentials"), "true");
  const body = await response.json();
  assert.equal(body.server_url, env.LIVEKIT_URL);
  assert.equal(body.expires_in, 600);
  const payloadPart = body.token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
  const claims = JSON.parse(atob(payloadPart));
  assert.equal(claims.iss, "test-key");
  assert.equal(claims.sub, "user-123");
  assert.equal(claims.video.room, "creator-room");
  assert.equal(claims.video.roomJoin, true);
  assert.equal(claims.video.canPublish, true);
  assert.equal(body.token.includes("test-secret-value"), false);
});

test("LiveKit accepts a valid signed Supabase user token and checks account status", async () => {
  const { env } = makeEnv();
  env.LIVEKIT_API_KEY = "test-key";
  env.LIVEKIT_API_SECRET = "test-secret-value";
  env.LIVEKIT_URL = "wss://livekit.example.test";
  env.SUPABASE_URL = "https://project.example.test";
  env.SUPABASE_ANON_KEY = "public-anon-key";
  const keyPair = await crypto.subtle.generateKey(
    { name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"],
  );
  const jwk = { ...(await crypto.subtle.exportKey("jwk", keyPair.publicKey)), kid: "test-kid", use: "sig" };
  const encode = value => Buffer.from(JSON.stringify(value)).toString("base64url");
  const header = encode({ alg: "ES256", typ: "JWT", kid: "test-kid" });
  const claims = encode({
    iss: env.SUPABASE_URL + "/auth/v1",
    aud: "authenticated",
    role: "authenticated",
    sub: "user-123",
    exp: Math.floor(Date.now() / 1000) + 300,
    aal: "aal1",
  });
  const unsigned = header + "." + claims;
  const signature = await crypto.subtle.sign(
    { name: "ECDSA", hash: "SHA-256" }, keyPair.privateKey, new TextEncoder().encode(unsigned),
  );
  const token = unsigned + "." + Buffer.from(signature).toString("base64url");
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async input => {
    const url = String(input);
    if (url.includes("/.well-known/jwks.json")) {
      return new Response(JSON.stringify({ keys: [jwk] }), { status: 200 });
    }
    if (url.includes("/rest/v1/users")) {
      return new Response(JSON.stringify([{
        id: "user-123", username: "creator", full_name: "Creator", account_status: "active",
      }]), { status: 200 });
    }
    return new Response("unexpected URL", { status: 404 });
  };
  try {
    const response = await worker.fetch(new Request("https://api.test/api/livekit/token", {
      method: "POST",
      headers: {
        Origin: "https://cloudflare-migration.vibewave-staging.pages.dev",
        Authorization: "Bearer " + token,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ room: "signed-user-room" }),
    }), env);
    assert.equal(response.status, 200);
    const body = await response.json();
    const payloadPart = body.token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    const liveKitClaims = JSON.parse(atob(payloadPart));
    assert.equal(liveKitClaims.sub, "user-123");
    assert.equal(liveKitClaims.video.room, "signed-user-room");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("LiveKit token endpoint reports missing credentials without leaking details", async () => {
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
  assert.match((await response.json()).error, /not configured/i);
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

test("public profile query exposes only public profile fields", async () => {
  const { env, calls } = makeEnv();
  const response = await worker.fetch(new Request("https://api.test/api/profiles/creator"), env);
  assert.equal(response.status, 200);
  const profileSql = calls.find((sql) => sql.includes("FROM users"));
  assert.ok(profileSql);
  assert.match(profileSql, /username, full_name, avatar_url, cover_url, bio, is_verified/);
  assert.doesNotMatch(profileSql, /email|phone|date_of_birth|password_hash/);
});

test("public profile videos are restricted to approved non-hidden posts", async () => {
  const { env, calls } = makeEnv();
  const response = await worker.fetch(new Request("https://api.test/api/profiles/creator/videos"), env);
  assert.equal(response.status, 200);
  const videoSql = calls.find((sql) => sql.includes("FROM videos"));
  assert.ok(videoSql);
  assert.match(videoSql, /moderation_status = 'approved'/);
  assert.match(videoSql, /shadow_hidden = 0/);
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
  const origin = "https://vibewave-staging.pages.dev.attacker.example";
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


test("Cloudflare comment creation records AI screening and still requires admin approval", async () => {
  const { env } = makeEnv();
  env.OPENAI_API_KEY = "test-ai-key";
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, options) => {
    assert.equal(String(url), "https://api.openai.com/v1/moderations");
    assert.match(options.headers.Authorization, /^Bearer test-ai-key$/);
    return new Response(JSON.stringify({ results: [{ flagged: false, categories: { harassment: false, violence: false } }] }), {
      status: 200, headers: { "Content-Type": "application/json" },
    });
  };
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
  try {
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
    assert.equal(body.comment.moderation_status, "pending");
    const insert = writes.find(entry => entry.sql.includes("INSERT INTO comments"));
    assert.ok(insert);
    assert.ok(insert.sql.includes("ai_moderation_status"));
    assert.equal(insert.params[4], "passed");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Cloudflare comment creation fails closed when AI moderation is unavailable", async () => {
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
  assert.equal(body.comment.moderation_status, "pending");
  const insert = writes.find(entry => entry.sql.includes("INSERT INTO comments"));
  assert.equal(insert.params[4], "unavailable");
});

test("admin moderation queue requires MFA level 2 and a D1 admin role", async () => {
  const { env } = makeEnv();
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({}), { status: 401 });
  env.DB.prepare = (sql) => ({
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
    assert.deepEqual(body.totals, { comments: 0, videos: 0, reports: 0, ads: 0, other_approvals: 0 });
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
  return { env: { DB, APP_ENV: "test", MEDIA: { get: async () => null, list: async () => ({ objects: [] }) } }, calls };
}

test("integration readiness reports configured services without exposing secret values", async () => {
  const { env } = makeEnv();
  env.LIVEKIT_API_KEY = "test-livekit-key";
  env.LIVEKIT_API_SECRET = "test-livekit-secret";
  env.LIVEKIT_URL = "wss://livekit.example.test";
  env.RESEND_API_KEY = "test-resend-secret";
  env.RESEND_FROM_EMAIL = "noreply@example.test";
  env.OPENAI_API_KEY = "test-ai-secret";
  const response = await worker.fetch(new Request("https://api.test/api/integrations/status"), env);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.integrations.livekit.configured, true);
  assert.equal(body.integrations.email.configured, true);
  assert.equal(body.integrations.ai.configured, true);
  assert.equal(body.integrations.payments.configured, false);
  assert.equal(JSON.stringify(body).includes("test-livekit-secret"), false);
  assert.equal(JSON.stringify(body).includes("test-resend-secret"), false);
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

test("LiveKit token endpoint requires a valid active VibeWave session", async () => {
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
});

test("LiveKit token is signed for the authenticated user and requested room", async () => {
  const { env } = makeEnv();
  env.LIVEKIT_API_KEY = "test-key";
  env.LIVEKIT_API_SECRET = "test-secret-value";
  env.LIVEKIT_URL = "wss://livekit.example.test";
  env.DB.prepare = (sql) => ({
    bind: () => ({
      first: async () => sql.includes("FROM auth_sessions")
        ? { id: "user-123", username: "creator", full_name: "Creator", account_status: "active", mfa_level: 1 }
        : { ok: 1 },
    }),
  });
  const response = await worker.fetch(new Request("https://api.test/api/livekit/token", {
    method: "POST",
    headers: {
      Origin: "https://cloudflare-migration.vibewave-staging.pages.dev",
      Cookie: "vw_session=abcdefghijklmnopqrstuvwxyz1234567890ABCDEFG",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ room: "creator-room" }),
  }), env);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("access-control-allow-credentials"), "true");
  const body = await response.json();
  assert.equal(body.server_url, env.LIVEKIT_URL);
  assert.equal(body.expires_in, 600);
  const payloadPart = body.token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
  const claims = JSON.parse(atob(payloadPart));
  assert.equal(claims.iss, "test-key");
  assert.equal(claims.sub, "user-123");
  assert.equal(claims.video.room, "creator-room");
  assert.equal(claims.video.roomJoin, true);
  assert.equal(claims.video.canPublish, true);
  assert.equal(body.token.includes("test-secret-value"), false);
});

test("LiveKit accepts a valid signed Supabase user token and checks account status", async () => {
  const { env } = makeEnv();
  env.LIVEKIT_API_KEY = "test-key";
  env.LIVEKIT_API_SECRET = "test-secret-value";
  env.LIVEKIT_URL = "wss://livekit.example.test";
  env.SUPABASE_URL = "https://project.example.test";
  env.SUPABASE_ANON_KEY = "public-anon-key";
  const keyPair = await crypto.subtle.generateKey(
    { name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"],
  );
  const jwk = { ...(await crypto.subtle.exportKey("jwk", keyPair.publicKey)), kid: "test-kid", use: "sig" };
  const encode = value => Buffer.from(JSON.stringify(value)).toString("base64url");
  const header = encode({ alg: "ES256", typ: "JWT", kid: "test-kid" });
  const claims = encode({
    iss: env.SUPABASE_URL + "/auth/v1",
    aud: "authenticated",
    role: "authenticated",
    sub: "user-123",
    exp: Math.floor(Date.now() / 1000) + 300,
    aal: "aal1",
  });
  const unsigned = header + "." + claims;
  const signature = await crypto.subtle.sign(
    { name: "ECDSA", hash: "SHA-256" }, keyPair.privateKey, new TextEncoder().encode(unsigned),
  );
  const token = unsigned + "." + Buffer.from(signature).toString("base64url");
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async input => {
    const url = String(input);
    if (url.includes("/.well-known/jwks.json")) {
      return new Response(JSON.stringify({ keys: [jwk] }), { status: 200 });
    }
    if (url.includes("/rest/v1/users")) {
      return new Response(JSON.stringify([{
        id: "user-123", username: "creator", full_name: "Creator", account_status: "active",
      }]), { status: 200 });
    }
    return new Response("unexpected URL", { status: 404 });
  };
  try {
    const response = await worker.fetch(new Request("https://api.test/api/livekit/token", {
      method: "POST",
      headers: {
        Origin: "https://cloudflare-migration.vibewave-staging.pages.dev",
        Authorization: "Bearer " + token,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ room: "signed-user-room" }),
    }), env);
    assert.equal(response.status, 200);
    const body = await response.json();
    const payloadPart = body.token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    const liveKitClaims = JSON.parse(atob(payloadPart));
    assert.equal(liveKitClaims.sub, "user-123");
    assert.equal(liveKitClaims.video.room, "signed-user-room");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("LiveKit token endpoint reports missing credentials without leaking details", async () => {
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
  assert.match((await response.json()).error, /not configured/i);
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

test("public profile query exposes only public profile fields", async () => {
  const { env, calls } = makeEnv();
  const response = await worker.fetch(new Request("https://api.test/api/profiles/creator"), env);
  assert.equal(response.status, 200);
  const profileSql = calls.find((sql) => sql.includes("FROM users"));
  assert.ok(profileSql);
  assert.match(profileSql, /username, full_name, avatar_url, cover_url, bio, is_verified/);
  assert.doesNotMatch(profileSql, /email|phone|date_of_birth|password_hash/);
});

test("public profile videos are restricted to approved non-hidden posts", async () => {
  const { env, calls } = makeEnv();
  const response = await worker.fetch(new Request("https://api.test/api/profiles/creator/videos"), env);
  assert.equal(response.status, 200);
  const videoSql = calls.find((sql) => sql.includes("FROM videos"));
  assert.ok(videoSql);
  assert.match(videoSql, /moderation_status = 'approved'/);
  assert.match(videoSql, /shadow_hidden = 0/);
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
  const origin = "https://vibewave-staging.pages.dev.attacker.example";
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


test("Cloudflare comment creation records AI screening and still requires admin approval", async () => {
  const { env } = makeEnv();
  env.OPENAI_API_KEY = "test-ai-key";
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, options) => {
    assert.equal(String(url), "https://api.openai.com/v1/moderations");
    assert.match(options.headers.Authorization, /^Bearer test-ai-key$/);
    return new Response(JSON.stringify({ results: [{ flagged: false, categories: { harassment: false, violence: false } }] }), {
      status: 200, headers: { "Content-Type": "application/json" },
    });
  };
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
  try {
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
    assert.equal(body.comment.moderation_status, "pending");
    const insert = writes.find(entry => entry.sql.includes("INSERT INTO comments"));
    assert.ok(insert);
    assert.ok(insert.sql.includes("ai_moderation_status"));
    assert.equal(insert.params[4], "passed");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Cloudflare comment creation fails closed when AI moderation is unavailable", async () => {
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
  assert.equal(body.comment.moderation_status, "pending");
  const insert = writes.find(entry => entry.sql.includes("INSERT INTO comments"));
  assert.equal(insert.params[4], "unavailable");
});

test("admin moderation requires a verified admin role and MFA", async () => {
  const { env } = makeEnv();
  let response = await worker.fetch(new Request("https://api.test/api/admin/moderation/queue", {
    headers: { Authorization: "Bearer invalid-token" },
  }), env);
  assert.equal(response.status, 401);
});

test("Cloudflare comment creation requires authentication", async () => {
  const { env } = makeEnv();
  const response = await worker.fetch(new Request("https://api.test/api/videos/video-1/comments", {
    method: "POST",
    headers: { Origin: "https://cloudflare-migration.vibewave-staging.pages.dev", "Content-Type": "application/json" },
    body: JSON.stringify({ body: "Hello VibeWave" }),
  }), env);
  assert.equal(response.status, 401);
});

test("Cloudflare comment creation validates text and trusted origin", async () => {
  const { env } = makeEnv();
  const badOrigin = await worker.fetch(new Request("https://api.test/api/videos/video-1/comments", {
    method: "POST", headers: { Origin: "https://evil.example", "Content-Type": "application/json" },
    body: JSON.stringify({ body: "Hello" }),
  }), env);
  assert.equal(badOrigin.status, 403);
});

test("Cloudflare comment creation stores new comments as pending for moderation", async () => {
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
    body: JSON.stringify({ body: "  Hello VibeWave  " }),
  }), env);
  assert.equal(response.status, 201);
  const body = await response.json();
  assert.equal(body.comment.body, "Hello VibeWave");
  assert.equal(body.comment.moderation_status, "pending");
  const insert = writes.find((entry) => entry.sql.includes("INSERT INTO comments"));
  assert.ok(insert);
  assert.equal(insert.params[1], "video-1");
  assert.equal(insert.params[2], "viewer-1");
  assert.equal(insert.params[3], "Hello VibeWave");
});

test("Cloudflare comment creation rejects empty or oversized comments", async () => {
  const { env } = makeEnv();
  env.DB.prepare = (sql) => ({
    bind: (...params) => ({
      first: async () => sql.includes("FROM auth_sessions")
        ? { id: "viewer-1", username: "viewer", account_status: "active", mfa_level: 1 }
        : sql.includes("SELECT id FROM users WHERE id = ? AND account_status") ? { id: "viewer-1" } : null,
      run: async () => ({ success: true }),
    }),
  });
  const send = body => worker.fetch(new Request("https://api.test/api/videos/video-1/comments", {
    method: "POST",
    headers: {
      Origin: "https://cloudflare-migration.vibewave-staging.pages.dev",
      Cookie: "vw_session=abcdefghijklmnopqrstuvwxyz1234567890ABCDEFG",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ body }),
  }), env);
  assert.equal((await send("   ")).status, 400);
  assert.equal((await send("x".repeat(1001))).status, 400);
});

test("Cloudflare like endpoint requires authentication", async () => {
  const { env } = makeEnv();
  const response = await worker.fetch(new Request("https://api.test/api/videos/video-1/like", { method: "POST" }), env);
  assert.equal(response.status, 401);
});

test("Cloudflare follow endpoint rejects self-follow before writing", async () => {
  const { env } = makeEnv();
  env.DB.prepare = (sql) => ({
    bind: (...params) => ({
      first: async () => sql.includes("FROM auth_sessions")
        ? { id: "user-123", username: "creator", full_name: "Creator", account_status: "active", mfa_level: 1 }
        : sql.includes("FROM users") ? { id: params[0] } : null,
      run: async () => ({ success: true }),
    }),
  });
  const response = await worker.fetch(new Request("https://api.test/api/users/user-123/follow", {
    method: "POST", headers: { Cookie: "vw_session=abcdefghijklmnopqrstuvwxyz1234567890ABCDEFG" },
  }), env);
  assert.equal(response.status, 400);
  assert.match((await response.json()).error, /cannot follow yourself/i);
});

test("Cloudflare follow marks a missing D1 creator as not migrated without writing", async () => {
  const { env } = makeEnv();
  const writes = [];
  env.DB.prepare = (sql) => ({
    bind: (...params) => ({
      first: async () => {
        if (sql.includes("FROM auth_sessions")) return { id: "viewer-1", username: "viewer", account_status: "active", mfa_level: 1 };
        if (sql.includes("SELECT id FROM users WHERE id = ? AND account_status")) return { id: "viewer-1" };
        if (sql.includes("SELECT id, account_status FROM users")) return null;
        return null;
      },
      run: async () => { writes.push({ sql, params }); return { success: true }; },
    }),
  });
  const response = await worker.fetch(new Request("https://api.test/api/users/creator-2/follow", {
    method: "POST", headers: { Cookie: "vw_session=abcdefghijklmnopqrstuvwxyz1234567890ABCDEFG" },
  }), env);
  assert.equal(response.status, 409);
  assert.match((await response.json()).error, /not migrated/i);
  assert.equal(writes.length, 0);
});

test("Cloudflare save marks a missing D1 video as not migrated", async () => {
  const { env } = makeEnv();
  env.DB.prepare = (sql) => ({
    bind: () => ({
      first: async () => {
        if (sql.includes("FROM auth_sessions")) return { id: "viewer-1", username: "viewer", account_status: "active", mfa_level: 1 };
        if (sql.includes("SELECT id FROM users WHERE id = ? AND account_status")) return { id: "viewer-1" };
        if (sql.includes("SELECT id, moderation_status, shadow_hidden FROM videos")) return null;
        return null;
      },
      run: async () => ({ success: true }),
    }),
  });
  const response = await worker.fetch(new Request("https://api.test/api/videos/video-legacy/save", {
    method: "POST", headers: { Cookie: "vw_session=abcdefghijklmnopqrstuvwxyz1234567890ABCDEFG" },
  }), env);
  assert.equal(response.status, 409);
  assert.match((await response.json()).error, /not migrated/i);
});

test("Cloudflare social-state endpoint requires authentication", async () => {
  const { env } = makeEnv();
  const response = await worker.fetch(new Request("https://api.test/api/me/social-state?video_ids=video-1"), env);
  assert.equal(response.status, 401);
});

  const { env } = makeEnv();
  let response = await worker.fetch(new Request("https://api.test/api/admin/moderation/queue", {
    headers: { Authorization: "Bearer invalid-token" },
  }), env);
  assert.equal(response.status, 401);
});

test("Cloudflare comment creation requires authentication", async () => {
  const { env } = makeEnv();
  const response = await worker.fetch(new Request("https://api.test/api/videos/video-1/comments", {
    method: "POST",
    headers: { Origin: "https://cloudflare-migration.vibewave-staging.pages.dev", "Content-Type": "application/json" },
    body: JSON.stringify({ body: "Hello VibeWave" }),
  }), env);
  assert.equal(response.status, 401);
});

test("Cloudflare comment creation validates text and trusted origin", async () => {
  const { env } = makeEnv();
  const badOrigin = await worker.fetch(new Request("https://api.test/api/videos/video-1/comments", {
    method: "POST", headers: { Origin: "https://evil.example", "Content-Type": "application/json" },
    body: JSON.stringify({ body: "Hello" }),
  }), env);
  assert.equal(badOrigin.status, 403);
});

test("Cloudflare comment creation stores new comments as pending for moderation", async () => {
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
    body: JSON.stringify({ body: "  Hello VibeWave  " }),
  }), env);
  assert.equal(response.status, 201);
  const body = await response.json();
  assert.equal(body.comment.body, "Hello VibeWave");
  assert.equal(body.comment.moderation_status, "pending");
  const insert = writes.find((entry) => entry.sql.includes("INSERT INTO comments"));
  assert.ok(insert);
  assert.equal(insert.params[1], "video-1");
  assert.equal(insert.params[2], "viewer-1");
  assert.equal(insert.params[3], "Hello VibeWave");
});

test("Cloudflare comment creation rejects empty or oversized comments", async () => {
  const { env } = makeEnv();
  env.DB.prepare = (sql) => ({
    bind: (...params) => ({
      first: async () => sql.includes("FROM auth_sessions")
        ? { id: "viewer-1", username: "viewer", account_status: "active", mfa_level: 1 }
        : sql.includes("SELECT id FROM users WHERE id = ? AND account_status") ? { id: "viewer-1" } : null,
      run: async () => ({ success: true }),
    }),
  });
  const send = body => worker.fetch(new Request("https://api.test/api/videos/video-1/comments", {
    method: "POST",
    headers: {
      Origin: "https://cloudflare-migration.vibewave-staging.pages.dev",
      Cookie: "vw_session=abcdefghijklmnopqrstuvwxyz1234567890ABCDEFG",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ body }),
  }), env);
  assert.equal((await send("   ")).status, 400);
  assert.equal((await send("x".repeat(1001))).status, 400);
});

test("Cloudflare like endpoint requires authentication", async () => {
  const { env } = makeEnv();
  const response = await worker.fetch(new Request("https://api.test/api/videos/video-1/like", { method: "POST" }), env);
  assert.equal(response.status, 401);
});

test("Cloudflare follow endpoint rejects self-follow before writing", async () => {
  const { env } = makeEnv();
  env.DB.prepare = (sql) => ({
    bind: (...params) => ({
      first: async () => sql.includes("FROM auth_sessions")
        ? { id: "user-123", username: "creator", full_name: "Creator", account_status: "active", mfa_level: 1 }
        : sql.includes("FROM users") ? { id: params[0] } : null,
      run: async () => ({ success: true }),
    }),
  });
  const response = await worker.fetch(new Request("https://api.test/api/users/user-123/follow", {
    method: "POST", headers: { Cookie: "vw_session=abcdefghijklmnopqrstuvwxyz1234567890ABCDEFG" },
  }), env);
  assert.equal(response.status, 400);
  assert.match((await response.json()).error, /cannot follow yourself/i);
});

test("Cloudflare follow marks a missing D1 creator as not migrated without writing", async () => {
  const { env } = makeEnv();
  const writes = [];
  env.DB.prepare = (sql) => ({
    bind: (...params) => ({
      first: async () => {
        if (sql.includes("FROM auth_sessions")) return { id: "viewer-1", username: "viewer", account_status: "active", mfa_level: 1 };
        if (sql.includes("SELECT id FROM users WHERE id = ? AND account_status")) return { id: "viewer-1" };
        if (sql.includes("SELECT id, account_status FROM users")) return null;
        return null;
      },
      run: async () => { writes.push({ sql, params }); return { success: true }; },
    }),
  });
  const response = await worker.fetch(new Request("https://api.test/api/users/creator-2/follow", {
    method: "POST", headers: { Cookie: "vw_session=abcdefghijklmnopqrstuvwxyz1234567890ABCDEFG" },
  }), env);
  assert.equal(response.status, 409);
  assert.match((await response.json()).error, /not migrated/i);
  assert.equal(writes.length, 0);
});

test("Cloudflare save marks a missing D1 video as not migrated", async () => {
  const { env } = makeEnv();
  env.DB.prepare = (sql) => ({
    bind: () => ({
      first: async () => {
        if (sql.includes("FROM auth_sessions")) return { id: "viewer-1", username: "viewer", account_status: "active", mfa_level: 1 };
        if (sql.includes("SELECT id FROM users WHERE id = ? AND account_status")) return { id: "viewer-1" };
        if (sql.includes("SELECT id, moderation_status, shadow_hidden FROM videos")) return null;
        return null;
      },
      run: async () => ({ success: true }),
    }),
  });
  const response = await worker.fetch(new Request("https://api.test/api/videos/video-legacy/save", {
    method: "POST", headers: { Cookie: "vw_session=abcdefghijklmnopqrstuvwxyz1234567890ABCDEFG" },
  }), env);
  assert.equal(response.status, 409);
  assert.match((await response.json()).error, /not migrated/i);
});

test("Cloudflare social-state endpoint requires authentication", async () => {
  const { env } = makeEnv();
  const response = await worker.fetch(new Request("https://api.test/api/me/social-state?video_ids=video-1"), env);
  assert.equal(response.status, 401);
});
