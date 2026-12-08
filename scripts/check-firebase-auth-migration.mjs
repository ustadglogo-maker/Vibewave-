import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const [auth, worker, config, functions] = await Promise.all([
  readFile('src/lib/auth.js', 'utf8'),
  readFile('cloudflare/worker.js', 'utf8'),
  readFile('wrangler.toml', 'utf8'),
  readFile('functions/index.js', 'utf8'),
]);

assert.match(auth, /createUserWithEmailAndPassword/, 'Sign-up must use Firebase Authentication.');
assert.match(auth, /signInWithEmailAndPassword/, 'Sign-in must use Firebase Authentication.');
assert.match(auth, /sendEmailVerification/, 'Email verification must use Firebase action links.');
assert.match(auth, /TotpMultiFactorGenerator/, 'Admin MFA must use Firebase TOTP.');
assert.match(auth, /cloudflareApi\\.provisionAuth/, 'Verified Firebase users must be provisioned in Cloudflare D1.');
assert.doesNotMatch(auth, /supabase|vw_link_firebase_profile/i, 'The auth adapter must not depend on Supabase.');

assert.match(worker, /async function verifyFirebaseClaims/, 'Cloudflare must verify Firebase ID tokens.');
assert.match(worker, /url\\.pathname === "\\/api\\/auth\\/provision"/, 'Cloudflare must expose Firebase profile provisioning.');
assert.match(worker, /firebase_uid/, 'Cloudflare D1 must bind profiles to Firebase UIDs.');
assert.match(worker, /INSERT INTO users/, 'Cloudflare must create VibeWave profiles in D1.');
assert.doesNotMatch(worker, /verifySupabaseAccessToken|SUPABASE_URL|SUPABASE_ANON_KEY|vw_lookup_firebase_profile|vw_check_firebase_username/i, 'The Worker must not call or verify Supabase.');

assert.match(config, /FIREBASE_PROJECT_ID\\s*=\\s*"vibewave-b97c1"/, 'The staging Worker must target the intended Firebase project.');
assert.doesNotMatch(config, /SUPABASE/i, 'Wrangler configuration must not contain Supabase settings.');
assert.doesNotMatch(functions, /beforeUserCreated|beforeUserSignedIn/, 'Firebase must not retain Supabase third-party auth hooks.');
assert.match(functions, /sign_in_second_factor !== "totp"/, 'Admin claim synchronization must require a completed TOTP sign-in.');
assert.match(functions, /result\\.is_admin === true/, 'Admin privileges must come from the Cloudflare Worker result.');

console.log('Firebase Authentication + Cloudflare-only provisioning checks passed.');
