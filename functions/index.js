const { initializeApp } = require("firebase-admin/app");
const { getAuth } = require("firebase-admin/auth");
const { beforeUserCreated, beforeUserSignedIn } = require("firebase-functions/v2/identity");
const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { defineSecret, defineString } = require("firebase-functions/params");

initializeApp();

const adminClaimSecret = defineSecret("VIBEWAVE_ADMIN_CLAIM_SECRET");
const workerApiUrl = defineString("VIBEWAVE_API_URL");

function ensureAuthenticatedDatabaseRole(event) {
  const existing = event.data?.customClaims || {};
  return {
    customClaims: {
      ...existing,
      role: "authenticated",
    },
  };
}

// Supabase's Firebase third-party Auth integration requires the non-privileged
// role claim. This function never grants the VibeWave administrator role.
exports.setDatabaseRoleBeforeCreate = beforeUserCreated(ensureAuthenticatedDatabaseRole);
exports.ensureDatabaseRoleBeforeSignIn = beforeUserSignedIn(ensureAuthenticatedDatabaseRole);

// Called only after Firebase has completed a TOTP sign-in. The Cloudflare Worker
// checks the user's D1 role; the browser cannot submit or choose an admin role.
exports.syncVibeWaveAdminClaims = onCall(
  { secrets: [adminClaimSecret] },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError("unauthenticated", "Sign in to VibeWave first.");
    }
    if (request.auth.token?.firebase?.sign_in_second_factor !== "totp") {
      throw new HttpsError("permission-denied", "A completed authenticator sign-in is required.");
    }

    const uid = request.auth.uid;
    const response = await fetch(
      workerApiUrl.value().replace(/\/$/, "") + "/api/internal/firebase-claims",
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-vw-claim-secret": adminClaimSecret.value(),
        },
        body: JSON.stringify({ uid }),
      },
    );
    if (!response.ok) {
      throw new HttpsError("unavailable", "VibeWave could not verify administrator status.");
    }
    const result = await response.json();
    const user = await getAuth().getUser(uid);
    const claims = { ...(user.customClaims || {}), role: "authenticated" };

    if (result.is_admin === true) {
      claims.app_metadata = { ...(claims.app_metadata || {}), role: "admin" };
      claims.aal = "aal2";
    } else {
      if (claims.app_metadata) {
        const metadata = { ...claims.app_metadata };
        delete metadata.role;
        if (Object.keys(metadata).length) claims.app_metadata = metadata;
        else delete claims.app_metadata;
      }
      delete claims.aal;
    }

    await getAuth().setCustomUserClaims(uid, claims);
    return { is_admin: result.is_admin === true };
  },
);
