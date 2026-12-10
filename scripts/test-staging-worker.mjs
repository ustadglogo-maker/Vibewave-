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
  body.integrations.livekit.configured === true &&
  body.integrations.ai.provider === "cloudflare_workers_ai" &&
  body.integrations.ai.model === "@cf/meta/llama-guard-3-8b" &&
  !JSON.stringify(body).includes("SECRET")
);
const liveKitProbe = await fetch(new URL("/api/livekit/token", base), {
  method: "POST",
  headers: {
    Origin: process.env.VIBEWAVE_STAGING_ORIGIN || "https://firebase-auth-migration-stag.vibewave-staging.pages.dev",
    "Content-Type": "application/json",
  },
  body: JSON.stringify({ room: "staging-smoke-room" }),
});
const liveKitProbeBody = await liveKitProbe.json().catch(() => ({}));
if (liveKitProbe.status !== 401 || !/verified, active VibeWave account/i.test(liveKitProbeBody.error || "")) {
  throw new Error(`LiveKit staging auth/config check failed: HTTP ${liveKitProbe.status}; body=${JSON.stringify(liveKitProbeBody)}`);
}
console.log("PASS LiveKit credentials are configured and unauthenticated room-token requests are rejected");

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

const stagingOrigin = process.env.VIBEWAVE_STAGING_ORIGIN || "https://firebase-auth-migration-stag.vibewave-staging.pages.dev";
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

// Exercise the exact Firebase-auth staging origin and provisioning route.
// This unauthenticated POST must return a CORS-readable 401, not a browser
// network/CORS failure; a real Firebase ID token is intentionally not used here.
const authProvisionPreflight = await fetch(new URL("/api/auth/provision", base), {
  method: "OPTIONS",
  headers: {
    Origin: stagingOrigin,
    "Access-Control-Request-Method": "POST",
    "Access-Control-Request-Headers": "authorization,content-type",
  },
});
const authAllowedHeaders = authProvisionPreflight.headers.get("access-control-allow-headers") || "";
if (authProvisionPreflight.status !== 204 ||
    authProvisionPreflight.headers.get("access-control-allow-origin") !== stagingOrigin ||
    !/authorization/i.test(authAllowedHeaders) ||
    !/content-type/i.test(authAllowedHeaders)) {
  throw new Error(`Firebase provision CORS preflight failed: HTTP ${authProvisionPreflight.status}; allow-origin=${authProvisionPreflight.headers.get("access-control-allow-origin")}; allow-headers=${authAllowedHeaders}`);
}
const authProvisionProbe = await fetch(new URL("/api/auth/provision", base), {
  method: "POST",
  headers: { Origin: stagingOrigin, "Content-Type": "application/json" },
  body: JSON.stringify({ profile: {} }),
});
const authProvisionBody = await authProvisionProbe.json().catch(() => ({}));
if (authProvisionProbe.status !== 401 ||
    authProvisionBody.error !== "A verified Firebase sign-in is required." ||
    authProvisionProbe.headers.get("access-control-allow-origin") !== stagingOrigin) {
  throw new Error(`Firebase provision unauthenticated probe failed: HTTP ${authProvisionProbe.status}; CORS=${authProvisionProbe.headers.get("access-control-allow-origin")}; body=${JSON.stringify(authProvisionBody)}`);
}
console.log("PASS Firebase auth provisioning CORS preflight and unauthenticated response");



const rejectedOrigin = "https://vibewave-staging.pages.dev.attacker.example";
const rejected = await fetch(new URL("/api/feed", base), {
  method: "OPTIONS",
  headers: { Origin: rejectedOrigin, "Access-Control-Request-Method": "GET" },
});
if (rejected.status !== 403) throw new Error(`Untrusted CORS origin was not rejected: HTTP ${rejected.status}`);
console.log("PASS untrusted CORS origin rejected");

console.log("VibeWave Cloudflare staging smoke tests passed.");

