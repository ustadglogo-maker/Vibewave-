#!/usr/bin/env sh
set -eu

# Apply the ordered Wrangler migration chain to a disposable local database.
# --local and the isolated staging config are mandatory: this test never contacts production.
STATE_DIR="$(mktemp -d)"
trap 'rm -rf "$STATE_DIR"' EXIT INT TERM

wrangler_local() {
  npx --yes wrangler@4 "$@" --local --env staging --persist-to "$STATE_DIR"
}

echo "Applying ordered Wrangler migrations to disposable local staging D1..."
wrangler_local d1 migrations apply vibewave-staging

assert_sql() {
  SQL="$1"
  EXPECTED="$2"
  OUTPUT="$(wrangler_local d1 execute vibewave-staging --command "$SQL")"
  printf '%s\\n' "$OUTPUT"
  printf '%s\\n' "$OUTPUT" | grep -q "$EXPECTED" || {
    echo "Migration assertion failed: expected $EXPECTED" >&2
    exit 1
  }
}

echo "Checking migration history, foreign-key integrity and expected migration artifacts..."
assert_sql "SELECT CASE WHEN (SELECT COUNT(*) FROM d1_migrations) = 14 THEN 'MIGRATION_HISTORY_OK' ELSE 'MIGRATION_HISTORY_FAIL' END AS result;" "MIGRATION_HISTORY_OK"
assert_sql "SELECT CASE WHEN NOT EXISTS (SELECT 1 FROM pragma_foreign_key_check) THEN 'FK_CHECK_OK' ELSE 'FK_CHECK_FAIL' END AS result;" "FK_CHECK_OK"
assert_sql "SELECT CASE WHEN (SELECT COUNT(*) FROM pragma_table_info('admin_action_audit') WHERE name IN ('actor_type','ip_address')) = 2 THEN 'AUDIT_COLUMNS_OK' ELSE 'AUDIT_COLUMNS_FAIL' END AS result;" "AUDIT_COLUMNS_OK"
assert_sql "SELECT CASE WHEN (SELECT COUNT(*) FROM sqlite_master WHERE type='trigger' AND name IN ('admin_action_audit_no_update','admin_action_audit_no_delete')) = 2 THEN 'AUDIT_TRIGGERS_OK' ELSE 'AUDIT_TRIGGERS_FAIL' END AS result;" "AUDIT_TRIGGERS_OK"
assert_sql "SELECT CASE WHEN (SELECT COUNT(*) FROM pragma_table_info('platform_settings') WHERE name='updated_by') = 1 AND (SELECT COUNT(*) FROM pragma_table_info('platform_feature_flags') WHERE name='updated_by') = 1 THEN 'SETTINGS_ACTOR_COLUMNS_OK' ELSE 'SETTINGS_ACTOR_COLUMNS_FAIL' END AS result;" "SETTINGS_ACTOR_COLUMNS_OK"
assert_sql "SELECT CASE WHEN (SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name IN ('mfa_factors','mfa_challenges','phone_otp_challenges')) = 3 THEN 'AUTH_TABLES_OK' ELSE 'AUTH_TABLES_FAIL' END AS result;" "AUTH_TABLES_OK"
assert_sql "SELECT CASE WHEN (SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name='admin_feature_flags') = 0 THEN 'DUPLICATE_FLAGS_REMOVED_OK' ELSE 'DUPLICATE_FLAGS_REMOVED_FAIL' END AS result;" "DUPLICATE_FLAGS_REMOVED_OK"
assert_sql "SELECT CASE WHEN (SELECT COUNT(*) FROM pragma_table_info('auth_sessions') WHERE name IN ('revoked_at','replaced_by','mfa_level','csrf_token_hash')) = 4 THEN 'SESSION_SECURITY_COLUMNS_OK' ELSE 'SESSION_SECURITY_COLUMNS_FAIL' END AS result;" "SESSION_SECURITY_COLUMNS_OK"
assert_sql "SELECT CASE WHEN (SELECT COUNT(*) FROM pragma_table_info('comments') WHERE name IN ('ai_moderation_status','ai_moderation_reason','ai_moderation_labels','ai_moderated_at')) = 4 AND (SELECT COUNT(*) FROM pragma_table_info('videos') WHERE name IN ('ai_moderation_status','ai_moderation_reason','ai_moderation_labels','ai_moderated_at')) = 4 THEN 'AI_MODERATION_COLUMNS_OK' ELSE 'AI_MODERATION_COLUMNS_FAIL' END AS result;" "AI_MODERATION_COLUMNS_OK"
assert_sql "SELECT CASE WHEN (SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name IN ('media_upload_sessions','media_upload_parts')) = 2 THEN 'R2_MULTIPART_TABLES_OK' ELSE 'R2_MULTIPART_TABLES_FAIL' END AS result;" "R2_MULTIPART_TABLES_OK"
assert_sql "SELECT CASE WHEN (SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name='media_assets') = 1 THEN 'R2_MEDIA_TABLE_OK' ELSE 'R2_MEDIA_TABLE_FAIL' END AS result;" "R2_MEDIA_TABLE_OK"
assert_sql "SELECT CASE WHEN (SELECT COUNT(*) FROM pragma_table_info('users') WHERE name='firebase_uid') = 1 AND (SELECT COUNT(*) FROM pragma_table_info('videos') WHERE name='title') = 1 THEN 'FIREBASE_MEDIA_COLUMNS_OK' ELSE 'FIREBASE_MEDIA_COLUMNS_FAIL' END AS result;" "FIREBASE_MEDIA_COLUMNS_OK"
assert_sql "SELECT CASE WHEN (SELECT COUNT(*) FROM pragma_table_info('users') WHERE name IN ('website_url','app_url')) = 2 AND (SELECT COUNT(*) FROM pragma_table_info('videos') WHERE name IN ('ai_generated_status','fact_check_status','fact_check_reason','fact_check_sources','ai_content_checked_at')) = 5 THEN 'AI_CONTENT_LABEL_COLUMNS_OK' ELSE 'AI_CONTENT_LABEL_COLUMNS_FAIL' END AS result;" "AI_CONTENT_LABEL_COLUMNS_OK"
assert_sql "SELECT CASE WHEN (SELECT COUNT(*) FROM pragma_table_info('users') WHERE name='presence_visibility') = 1 THEN 'PROFILE_PRESENCE_VISIBILITY_OK' ELSE 'PROFILE_PRESENCE_VISIBILITY_FAIL' END AS result;" "PROFILE_PRESENCE_VISIBILITY_OK"
assert_sql "SELECT CASE WHEN (SELECT COUNT(*) FROM pragma_table_info('radio_stations') WHERE name='genre') = 1 THEN 'RADIO_GENRE_COLUMN_OK' ELSE 'RADIO_GENRE_COLUMN_FAIL' END AS result;" "RADIO_GENRE_COLUMN_OK"
assert_sql "SELECT CASE WHEN (SELECT COUNT(*) FROM pragma_table_info('radio_stations') WHERE name='logo_url') = 1 AND (SELECT COUNT(*) FROM pragma_table_info('radio_stations') WHERE name='listener_count') = 1 THEN 'RADIO_METADATA_COLUMNS_OK' ELSE 'RADIO_METADATA_COLUMNS_FAIL' END AS result;" "RADIO_METADATA_COLUMNS_OK"

wrangler_local d1 execute vibewave-staging --command "INSERT INTO admin_action_audit (id, action) VALUES ('migration-test-audit', 'migration_test');"
if wrangler_local d1 execute vibewave-staging --command "UPDATE admin_action_audit SET action='tampered' WHERE id='migration-test-audit';" >/dev/null 2>&1; then
  echo "Audit update trigger did not block mutation." >&2
  exit 1
fi
if wrangler_local d1 execute vibewave-staging --command "DELETE FROM admin_action_audit WHERE id='migration-test-audit';" >/dev/null 2>&1; then
  echo "Audit delete trigger did not block mutation." >&2
  exit 1
fi
echo "Append-only audit triggers blocked UPDATE and DELETE as expected."

echo "Validating isolated staging Worker configuration without deployment..."
npx --yes wrangler@4 deploy --dry-run --env staging

echo "Disposable local D1 migration and staging configuration tests completed."
