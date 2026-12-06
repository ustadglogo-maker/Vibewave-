-- Align core audit and settings records with the source platform-control contract.
-- Additive only. Apply on a disposable/staging D1 first; never replay against production blindly.
ALTER TABLE admin_action_audit
  ADD COLUMN actor_type TEXT NOT NULL DEFAULT 'system'
  CHECK (actor_type IN ('admin','worker','system'));
ALTER TABLE admin_action_audit ADD COLUMN ip_address TEXT;

ALTER TABLE platform_settings
  ADD COLUMN updated_by TEXT REFERENCES users(id);
ALTER TABLE platform_feature_flags
  ADD COLUMN updated_by TEXT REFERENCES users(id);

CREATE TRIGGER admin_action_audit_no_update
BEFORE UPDATE ON admin_action_audit
BEGIN
  SELECT RAISE(ABORT, 'Admin audit records are append-only');
END;

CREATE TRIGGER admin_action_audit_no_delete
BEFORE DELETE ON admin_action_audit
BEGIN
  SELECT RAISE(ABORT, 'Admin audit records are append-only');
END;

CREATE INDEX IF NOT EXISTS admin_audit_created_at_idx
  ON admin_action_audit(created_at DESC);
CREATE INDEX IF NOT EXISTS security_events_created_at_idx
  ON security_events(created_at DESC);
