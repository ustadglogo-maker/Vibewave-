const { beforeUserCreated, beforeUserSignedIn } = require("firebase-functions/v2/identity");

function ensureAuthenticatedDatabaseRole(event) {
  const existing = event.data?.customClaims || {};
  if (existing.role === "authenticated") return {};
  return {
    customClaims: {
      ...existing,
      role: "authenticated",
    },
  };
}

// Supabase's Firebase third-party Auth integration requires this server-assigned
// claim to select the authenticated Postgres role. It is never set by browser code.
// The admin role is deliberately NOT issued here; VibeWave admin authorization
// remains controlled by the D1 users.role column plus verified Firebase TOTP MFA.
exports.setDatabaseRoleBeforeCreate = beforeUserCreated(ensureAuthenticatedDatabaseRole);
exports.ensureDatabaseRoleBeforeSignIn = beforeUserSignedIn(ensureAuthenticatedDatabaseRole);
