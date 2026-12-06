const base = process.env.VIBEWAVE_STAGING_API || "https://vibewave-api-staging.chatza.workers.dev";

async function check(path, expectedStatus, validate = () => true) {
  const response = await fetch(new URL(path, base), { headers: { Accept: "application/json" } });
  const body = await response.json().catch(() => ({}));
  if (response.status !== expectedStatus || !validate(body)) {
    throw new Error(`Staging smoke test failed for ${path}: HTTP ${response.status}; body=${JSON.stringify(body)}`);
  }
  console.log(`PASS ${path} -> HTTP ${response.status}`);
}

await check("/health", 200, (body) =>
  body.ok === true && body.service === "vibewave-api" &&
  body.database === "connected" && body.media_storage === "connected" && body.environment === "staging"
);
await check("/api/public/settings", 200, (body) => body.settings && typeof body.settings === "object");
await check("/api/radio/stations", 200, (body) => Array.isArray(body.stations));
await check("/api/feed", 200, (body) => Array.isArray(body.data) && Array.isArray(body.items));
await check("/api/feed?cursor=malformed", 400, (body) => body.error === "Invalid cursor");
await check("/api/profiles/does-not-exist-vw-smoke", 404, (body) => body.error === "Profile not found");
await check("/api/profiles/does-not-exist-vw-smoke/videos", 404, (body) => body.error === "Profile not found");
await check("/api/videos/bad!/comments", 400, (body) => body.error === "Invalid video id");
await check("/media/vw-staging-smoke-missing-object", 404, (body) => body.error === "Media not found");


console.log("VibeWave Cloudflare staging smoke tests passed.");

