-- Authentication hardening primitives for the Cloudflare-native session model.
-- Additive schema only; no authentication route is enabled by this migration.
ALTER TABLE users
  ADD COLUMN password_hash_version TEXT NOT NULL DEFAULT 'legacy-unknown';
ALTER TABLE users
  ADD COLUMN password_hash_updated_at TEXT;

ALTER TABLE auth_sessions ADD COLUMN revoked_at TEXT;
ALTER TABLE auth_sessions ADD COLUMN replaced_by TEXT;
ALTER TABLE auth_sessions
  ADD COLUMN mfa_level INTEGER NOT NULL DEFAULT 1 CHECK (mfa_level IN (1,2));
ALTER TABLE auth_sessions ADD COLUMN csrf_token_hash TEXT;
ALTER TABLE auth_sessions ADD COLUMN ip_hash TEXT;
ALTER TABLE auth_sessions ADD COLUMN user_agent_hash TEXT;

CREATE TABLE mfa_factors (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  factor_type TEXT NOT NULL CHECK (factor_type IN ('totp')),
  secret_ciphertext TEXT NOT NULL,
  secret_iv TEXT NOT NULL,
  secret_key_version TEXT NOT NULL,
  verified_at TEXT,
  disabled_at TEXT,
  last_used_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE UNIQUE INDEX mfa_one_active_totp_per_user
  ON mfa_factors(user_id)
  WHERE factor_type = 'totp' AND disabled_at IS NULL;

CREATE TABLE mfa_challenges (
  id TEXT PRIMARY KEY,
  factor_id TEXT NOT NULL REFERENCES mfa_factors(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  challenge_hash TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  consumed_at TEXT,
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  ip_hash TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE phone_otp_challenges (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  phone TEXT NOT NULL,
  code_hash TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  consumed_at TEXT,
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  ip_hash TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE INDEX auth_sessions_user_expiry_idx
  ON auth_sessions(user_id, expires_at);
CREATE INDEX auth_sessions_revoked_expiry_idx
  ON auth_sessions(revoked_at, expires_at);
CREATE INDEX auth_attempts_email_created_idx
  ON auth_attempts(email, created_at DESC);
CREATE INDEX auth_attempts_ip_created_idx
  ON auth_attempts(ip_hash, created_at DESC);
CREATE INDEX email_verification_tokens_expiry_idx
  ON email_verification_tokens(user_id, expires_at, consumed_at);
CREATE INDEX password_reset_tokens_expiry_idx
  ON password_reset_tokens(user_id, expires_at, consumed_at);
CREATE INDEX mfa_challenges_user_expiry_idx
  ON mfa_challenges(user_id, expires_at, consumed_at);
CREATE INDEX phone_otp_challenges_user_expiry_idx
  ON phone_otp_challenges(user_id, phone, expires_at, consumed_at);
