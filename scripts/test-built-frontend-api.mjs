import fs from "node:fs";
import path from "node:path";

const expected = String(process.env.VITE_CLOUDFLARE_API_URL || "").trim();
if (!expected) {
  throw new Error("VITE_CLOUDFLARE_API_URL must be set when validating a built frontend.");
}

const root = path.resolve("dist");
if (!fs.existsSync(root)) throw new Error("dist/ does not exist. Build the frontend first.");

const files = [];
function walk(directory) {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) walk(full);
    else if (/\.m?js$/i.test(entry.name)) files.push(full);
  }
}
walk(root);

const bundle = files.map(file => fs.readFileSync(file, "utf8")).join("\n");
const knownApiHosts = [
  "https://vibewave-api.chatza.workers.dev",
  "https://vibewave-api-staging.chatza.workers.dev",
];

if (expected === "same-origin") {
  const present = knownApiHosts.filter(host => bundle.includes(host));
  if (present.length !== 0) {
    throw new Error(`Staging frontend must use the same-origin Pages proxy; direct API hosts found: ${present.join(", ")}`);
  }
  console.log("Built staging frontend verified: API requests use same-origin Pages proxy.");
} else {
  if (!bundle.includes(expected)) {
    throw new Error(`Built JavaScript does not contain the configured API URL: ${expected}`);
  }
  const present = knownApiHosts.filter(host => bundle.includes(host));
  if (present.length !== 1 || present[0] !== expected.replace(/\/$/, "")) {
    throw new Error(`API environment mismatch. Expected only ${expected}; found: ${present.join(", ") || "no known VibeWave API host"}`);
  }
  console.log(`Built frontend API target verified: ${expected}`);
}
