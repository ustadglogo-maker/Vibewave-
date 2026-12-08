import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const cloudflareDir = path.join(root, "cloudflare/migrations");
const migrationFiles = fs.readdirSync(cloudflareDir)
  .filter((name) => name.endsWith(".sql"))
  .sort()
  .map((name) => path.join("cloudflare/migrations", name));

function readTables(files) {
  const tables = new Set();
  for (const file of files) {
    const sql = fs.readFileSync(file, "utf8");
    for (const match of sql.matchAll(/CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?["'`]?([a-z_][a-z0-9_]*)/gi)) {
      tables.add(match[1].toLowerCase());
    }
    for (const match of sql.matchAll(/DROP\s+TABLE\s+(?:IF\s+EXISTS\s+)?["'`]?([a-z_][a-z0-9_]*)/gi)) {
      tables.delete(match[1].toLowerCase());
    }
  }
  return tables;
}

const expectedTables = new Set([
  "account_appeals", "admin_action_audit", "admin_wallet", "ads", "ai_detections", "ai_logs",
  "app_releases", "approval_queue", "auth_attempts", "auth_sessions", "bans", "blocked_identifiers",
  "boosts", "calls", "chat_members", "chat_messages", "chats", "coin_transactions", "coins",
  "comments", "data_plans", "data_sales", "data_usage", "effects", "email_verification_tokens",
  "events", "fake_news_reports", "follows", "integration_configs", "integrations", "likes", "lives",
  "marketplace_orders", "marketplace_products", "media_assets", "media_upload_parts",
  "media_upload_sessions", "mfa_challenges", "mfa_factors", "monetization_requests", "music_library",
  "password_reset_tokens", "phone_otp_challenges", "platform_feature_flags", "platform_settings",
  "radio_stations", "referrals", "replays", "reports", "saved_videos", "security_events", "stickers",
  "stories", "strikes", "subscriptions", "support_payments", "templates", "user_notifications",
  "users", "verification_requests", "videos", "wallet_transactions", "withdrawals",
  "worker_applications", "worker_compensation", "worker_payout_requests", "workers",
]);

if (!migrationFiles.length) throw new Error("Cloudflare D1 migration directory is empty.");
const tables = readTables(migrationFiles);
const missing = [...expectedTables].filter((name) => !tables.has(name));
const unexpected = [...tables].filter((name) => !expectedTables.has(name)).sort();

console.log("Cloudflare D1 migration files: " + migrationFiles.length);
console.log("Cloudflare D1 application tables: " + tables.size);
console.log("Required table coverage: " + (expectedTables.size - missing.length) + "/" + expectedTables.size);
if (missing.length) {
  console.error("Missing required D1 tables:", missing.join(", "));
  process.exitCode = 1;
} else if (unexpected.length) {
  console.error("Unexpected D1 table declarations:", unexpected.join(", "));
  process.exitCode = 1;
} else {
  console.log("PASS: the Cloudflare D1 migration chain declares every required application table.");
}
console.log("NOTE: this checks table names only, not columns, indexes, constraints, triggers, authorization, or API behavior.");
