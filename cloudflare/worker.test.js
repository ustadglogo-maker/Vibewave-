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
  return { env: { DB, APP_ENV: "test", MEDIA: { get: async () => null } }, calls };
}

test("health checks the D1 binding", async () => {
  const { env } = makeEnv();
  const response = await worker.fetch(new Request("https://api.test/health"), env);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    ok: true, service: "vibewave-api", database: "connected", environment: "test",
  });
});

test("public feed SQL only uses the currently deployed comments columns", async () => {
  const { env, calls } = makeEnv();
  const response = await worker.fetch(new Request("https://api.test/api/feed"), env);
  assert.equal(response.status, 200);
  const sql = calls.find((value) => value.includes("FROM videos v"));
  assert.ok(sql, "feed SELECT should be issued");
  assert.match(sql, /FROM comments c WHERE c\.video_id = v\.id/);
  assert.doesNotMatch(sql, /c\.moderation_status/);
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

test("following feed remains explicitly unavailable until auth exists", async () => {
  const { env } = makeEnv();
  const response = await worker.fetch(new Request("https://api.test/api/feed?feed_mode=following"), env);
  assert.equal(response.status, 501);
  assert.match((await response.json()).error, /authenticated Cloudflare session/);
});

test("unknown API endpoints do not pretend to be implemented", async () => {
  const { env } = makeEnv();
  const response = await worker.fetch(new Request("https://api.test/api/auth/login"), env);
  assert.equal(response.status, 501);
});

test("CORS preflight rejects an untrusted origin", async () => {
  const { env } = makeEnv();
  const response = await worker.fetch(new Request("https://api.test/api/feed", {
    method: "OPTIONS", headers: { Origin: "https://evil.example" },
  }), env);
  assert.equal(response.status, 403);
  assert.equal(response.headers.get("access-control-allow-origin"), null);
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
