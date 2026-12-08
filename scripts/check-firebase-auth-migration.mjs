import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const [migration, config, auth, supabase, functions] = await Promise.all([
  readFile('supabase/migrations/20261208000000_firebase_third_party_auth.sql', 'utf8'),
  readFile('supabase/config.toml', 'utf8'),
  readFile('src/lib/auth.js', 'utf8'),
  readFile('src/lib/supabase.js', 'utf8'),
  readFile('functions/index.js', 'utf8'),
]);

function includes(source, pattern, message) {
  assert.match(source, pattern, message);
}

includes(config, /\[auth\.third_party\.firebase\][\s\S]*enabled\s*=\s*true[\s\S]*project_id\s*=\s*"vibewave-b97c1"/, 'Firebase third-party auth must target the intended Firebase project.');
includes(migration, /add column if not exists firebase_uid text/i, 'Migration must add a Firebase UID mapping.');
includes(migration, /create or replace function public\.vw_current_user_id\(\)/i, 'Migration must translate Firebase UIDs to stable VibeWave UUIDs.');
includes(migration, /create or replace function public\.vw_is_vibewave_firebase_jwt\(\)/i, 'Migration must validate the Firebase issuer, audience and verified email.');
includes(migration, /firebase_uid\s*=\s*auth\.jwt\(\)->>'sub'/i, 'User mapping must bind to the signed Firebase subject.');
includes(migration, /already linked to a different Firebase identity/i, 'Migration must reject conflicting Firebase identity links.');
includes(migration, /More than one legacy profile uses this email/i, 'Migration must reject ambiguous legacy email matches.');
includes(migration, /where n\.nspname in \('public', 'private'\)[\s\S]*replace\(fn\.definition, 'auth\.uid\(\)', 'public\.vw_current_user_id\(\)'\)/i, 'Migration must update existing SQL functions to use the stable profile UUID.');
for (const policy of [
  'Users manage own saved videos',
  'users_select_own_profile',
  'users_update_own_profile',
  'VibeWave users create pending videos',
  'VibeWave users read own videos',
  'Users delete own VibeWave videos',
  'Users read own VibeWave videos',
  'Users upload own VibeWave videos',
  'VibeWave users upload own media',
]) {
  assert.ok(migration.includes(policy), `Migration must preserve and remap the existing "${policy}" ownership policy.`);
}
includes(migration, /create policy "VibeWave Firebase issuer only"[\s\S]*as restrictive/i, 'Migration must restrict authenticated access to the intended Firebase issuer.');
includes(migration, /revoke all on function public\.vw_link_firebase_profile/i, 'Profile-linking RPC must not be executable by anonymous users.');
includes(migration, /grant execute on function public\.vw_link_firebase_profile/i, 'Verified users must be able to link their own profile.');
assert.doesNotMatch(migration, /\b(drop\s+table|truncate\s+table|delete\s+from\s+(public\.)?users|drop\s+schema\s+auth)\b/i, 'Migration must not delete existing users or the Supabase Auth schema.');

includes(auth, /createUserWithEmailAndPassword/, 'Sign-up must use Firebase Auth.');
includes(auth, /signInWithEmailAndPassword/, 'Sign-in must use Firebase Auth.');
includes(auth, /sendEmailVerification/, 'Email verification must use Firebase action links.');
includes(auth, /TotpMultiFactorGenerator/, 'Admin MFA must use Firebase TOTP.');
includes(auth, /getIdToken\(true\)/, 'The auth adapter must refresh Firebase ID tokens after verified state changes.');
includes(supabase, /accessToken:\s*async\s*\(\)/, 'Supabase data requests must use the Firebase access token.');
includes(supabase, /persistSession:\s*false/, 'Supabase Auth session persistence must remain disabled.');
includes(functions, /beforeUserCreated/, 'Firebase blocking function must assign the authenticated database role on signup.');
includes(functions, /beforeUserSignedIn/, 'Firebase blocking function must assign the authenticated database role on sign-in.');
includes(functions, /sign_in_second_factor !== "totp"/, 'Admin claim synchronization must require a completed TOTP sign-in.');
includes(functions, /result\.is_admin === true/, 'Admin privileges must be derived from the server-side Worker result.');

console.log('Firebase auth migration safety checks passed.');
