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
await check("/api/integrations/status", 200, (body) =>
  ["livekit", "email", "ai", "payments"].every((name) =>
    typeof body.integrations?.[name]?.configured === "boolean"
  ) &&
  body.integrations.ai.provider === "cloudflare_workers_ai" &&
  body.integrations.ai.model === "@cf/meta/llama-guard-3-8b" &&
  !JSON.stringify(body).includes("SECRET")
);
const liveKitProbe = await fetch(new URL("/api/livekit/token", base), {
  method: "POST",
  headers: {
    Origin: process.env.VIBEWAVE_STAGING_ORIGIN || "https://cloudflare-migration.vibewave-staging.pages.dev",
    "Content-Type": "application/json",
  },
  body: JSON.stringify({ room: "staging-smoke-room" }),
});
if (![401, 503].includes(liveKitProbe.status)) {
  const body = await liveKitProbe.json().catch(() => ({}));
  throw new Error(`LiveKit token guard returned unexpected HTTP ${liveKitProbe.status}: ${JSON.stringify(body)}`);
}
console.log(`PASS /api/livekit/token rejects unauthenticated smoke request -> HTTP ${liveKitProbe.status}`);

await check("/api/radio/stations", 200, (body) =>
  Array.isArray(body.stations) &&
  ["Afrobeats", "Gospel", "Talk"].every((genre) =>
    body.stations.some((station) => station.genre === genre)
  )
);
await check("/api/feed", 200, (body) => Array.isArray(body.data) && Array.isArray(body.items));
await check("/api/feed?cursor=malformed", 400, (body) => body.error === "Invalid cursor");
await check("/api/profiles/does-not-exist-vw-smoke", 404, (body) => body.error === "Profile not found");
await check("/api/profiles/does-not-exist-vw-smoke/videos", 404, (body) => body.error === "Profile not found");
await check("/api/videos/bad!/comments", 400, (body) => body.error === "Invalid video id");
await check("/media/vw-staging-smoke-missing-object", 404, (body) => body.error === "Media not found");

const stagingOrigin = process.env.VIBEWAVE_STAGING_ORIGIN || "https://cloudflare-migration.vibewave-staging.pages.dev";
const preflight = await fetch(new URL("/api/feed", base), {
  method: "OPTIONS",
  headers: { Origin: stagingOrigin, "Access-Control-Request-Method": "GET" },
});
if (preflight.status !== 204 || preflight.headers.get("access-control-allow-origin") !== stagingOrigin) {
  throw new Error(`Staging CORS preflight failed: HTTP ${preflight.status}; allow-origin=${preflight.headers.get("access-control-allow-origin")}`);
}
console.log("PASS staging Pages origin CORS preflight");
const liveKitPreflight = await fetch(new URL("/api/livekit/token", base), {
  method: "OPTIONS",
  headers: {
    Origin: stagingOrigin,
    "Access-Control-Request-Method": "POST",
    "Access-Control-Request-Headers": "authorization,content-type",
  },
});
if (liveKitPreflight.status !== 204 ||
    liveKitPreflight.headers.get("access-control-allow-origin") !== stagingOrigin ||
    liveKitPreflight.headers.get("access-control-allow-credentials") !== "true") {
  throw new Error(`LiveKit CORS preflight failed: HTTP ${liveKitPreflight.status}`);
}
console.log("PASS LiveKit authorization CORS preflight");


const rejectedOrigin = "https://vibewave-staging.pages.dev.attacker.example";
const rejected = await fetch(new URL("/api/feed", base), {
  method: "OPTIONS",
  headers: { Origin: rejectedOrigin, "Access-Control-Request-Method": "GET" },
});
if (rejected.status !== 403) throw new Error(`Untrusted CORS origin was not rejected: HTTP ${rejected.status}`);
console.log("PASS untrusted CORS origin rejected");

console.log("VibeWave Cloudflare staging smoke tests passed.");

