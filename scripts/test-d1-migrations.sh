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

echo "Checking foreign-key integrity and expected migration artifacts..."
assert_sql() {
  SQL="$1"
  EXPECTED="$2"
  OUTPUT="$(npx --yes wrangler@4 d1 execute vibewave-production --local --persist-to "$STATE_DIR" --command "$SQL")"
  printf '%s\\n' "$OUTPUT"
  printf '%s\\n' "$OUTPUT" | grep -q "$EXPECTED" || {
    echo "Migration assertion failed: expected $EXPECTED" >&2
    exit 1
  }
}

assert_sql "SELECT CASE WHEN NOT EXISTS (SELECT 1 FROM pragma_foreign_key_check) THEN 'FK_CHECK_OK' ELSE 'FK_CHECK_FAIL' END AS result;" "FK_CHECK_OK"
assert_sql "SELECT CASE WHEN (SELECT COUNT(*) FROM pragma_table_info('admin_action_audit') WHERE name IN ('actor_type','ip_address')) = 2 THEN 'AUDIT_COLUMNS_OK' ELSE 'AUDIT_COLUMNS_FAIL' END AS result;" "AUDIT_COLUMNS_OK"
assert_sql "SELECT CASE WHEN (SELECT COUNT(*) FROM sqlite_master WHERE type='trigger' AND name IN ('admin_action_audit_no_update','admin_action_audit_no_delete')) = 2 THEN 'AUDIT_TRIGGERS_OK' ELSE 'AUDIT_TRIGGERS_FAIL' END AS result;" "AUDIT_TRIGGERS_OK"
assert_sql "SELECT CASE WHEN (SELECT COUNT(*) FROM pragma_table_info('platform_settings') WHERE name='updated_by') = 1 AND (SELECT COUNT(*) FROM pragma_table_info('platform_feature_flags') WHERE name='updated_by') = 1 THEN 'SETTINGS_ACTOR_COLUMNS_OK' ELSE 'SETTINGS_ACTOR_COLUMNS_FAIL' END AS result;" "SETTINGS_ACTOR_COLUMNS_OK"

npx --yes wrangler@4 d1 execute vibewave-production --local --persist-to "$STATE_DIR" \
  --command "INSERT INTO admin_action_audit (id, action) VALUES ('migration-test-audit', 'migration_test');"
if npx --yes wrangler@4 d1 execute vibewave-production --local --persist-to "$STATE_DIR" \
  --command "UPDATE admin_action_audit SET action='tampered' WHERE id='migration-test-audit';" >/dev/null 2>&1; then
  echo "Audit update trigger did not block mutation." >&2
  exit 1
fi
if npx --yes wrangler@4 d1 execute vibewave-production --local --persist-to "$STATE_DIR" \
  --command "DELETE FROM admin_action_audit WHERE id='migration-test-audit';" >/dev/null 2>&1; then
  echo "Audit delete trigger did not block mutation." >&2
  exit 1
fi
echo "Append-only audit triggers blocked UPDATE and DELETE as expected."

echo "Disposable D1 migration smoke test completed."

echo "Validating isolated staging Worker configuration without deployment..."
npx --yes wrangler@4 deploy --dry-run --env staging
