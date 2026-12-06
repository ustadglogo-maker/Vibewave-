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
  body.database === "connected" && body.environment === "staging"
);
await check("/api/public/settings", 200, (body) => body.settings && typeof body.settings === "object");
await check("/api/radio/stations", 200, (body) => Array.isArray(body.stations));
await check("/api/feed", 200, (body) => Array.isArray(body.data) && Array.isArray(body.items));
await check("/api/profiles/does-not-exist-vw-smoke", 404, (body) => body.error === "Profile not found");
await check("/api/videos/bad!/comments", 400, (body) => body.error === "Invalid video id");


for (const iterations of [100000, 310000, 600000]) {
  try {
    const response = await fetch(new URL(`/_staging/pbkdf2-benchmark?iterations=${iterations}`, base));
    if (!response.ok) {
      console.log(`PBKDF2 ${iterations} iterations exceeded or failed the current staging Worker CPU budget (HTTP ${response.status}).`);
      break;
    }
    const result = await response.json();
    console.log(`PBKDF2 benchmark: ${result.iterations} iterations in ${result.elapsed_ms} ms.`);
  } catch (error) {
    console.log(`PBKDF2 benchmark ${iterations} could not complete under current Worker limits: ${error.message}`);
    break;
  }
}

console.log("VibeWave Cloudflare staging smoke tests passed.");

