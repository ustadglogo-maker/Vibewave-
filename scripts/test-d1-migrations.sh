#!/usr/bin/env sh
set -eu

# Build a disposable local D1 database and apply the candidate schema chain.
# --local is mandatory: this test must never connect to the production database.
STATE_DIR="$(mktemp -d)"
trap 'rm -rf "$STATE_DIR"' EXIT INT TERM

run_sql() {
  npx --yes wrangler@4 d1 execute vibewave-production \
    --local \
    --persist-to "$STATE_DIR" \
    --file "$1"
}

echo "Creating disposable local D1 schema from the observed core baseline..."
run_sql worker/migrations/0001_core.sql

echo "Applying candidate feature schema to disposable D1..."
run_sql cloudflare/migrations/0002_feature_schema.sql

echo "Applying candidate moderation metadata to disposable D1..."
run_sql cloudflare/migrations/0003_feed_moderation_metadata.sql

echo "Applying control-plane audit alignment to disposable D1..."
run_sql cloudflare/migrations/0004_control_plane_audit_alignment.sql

echo "Checking foreign-key definitions and required tables..."
npx --yes wrangler@4 d1 execute vibewave-production \
  --local \
  --persist-to "$STATE_DIR" \
  --command "PRAGMA foreign_key_check;"

npx --yes wrangler@4 d1 execute vibewave-production \
  --local \
  --persist-to "$STATE_DIR" \
  --command "SELECT name FROM sqlite_master WHERE type='table' AND name IN ('users','videos','comments','wallet_transactions','marketplace_orders','platform_feature_flags') ORDER BY name;"

echo "Disposable D1 migration smoke test completed."
