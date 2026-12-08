import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const [auth, worker, config, functions, app, packageJson, envExample, cloudflareClient, viteConfig] = await Promise.all([
  readFile('src/lib/auth.js', 'utf8'),
  readFile('cloudflare/worker.js', 'utf8'),
  readFile('wrangler.toml', 'utf8'),
  readFile('functions/index.js', 'utf8'),
  readFile('src/App.jsx', 'utf8'),
  readFile('package.json', 'utf8'),
  readFile('.env.example', 'utf8'),
  readFile('src/lib/cloudflare.js', 'utf8'),
  readFile('vite.config.js', 'utf8'),
]);

for (const required of [
  'createUserWithEmailAndPassword',
  'signInWithEmailAndPassword',
  'sendEmailVerification',
  'TotpMultiFactorGenerator',
  'cloudflareApi.provisionAuth',
]) assert.ok(auth.includes(required), 'Firebase auth adapter is missing ' + required);
assert.doesNotMatch(auth, /supabase|vw_link_firebase_profile/i, 'The auth adapter must not depend on Supabase.');

for (const required of [
  'async function verifyFirebaseClaims',
  'url.pathname === "/api/auth/provision"',
  'firebase_uid',
  'INSERT INTO users',
]) assert.ok(worker.includes(required), 'Cloudflare Worker is missing ' + required);
assert.doesNotMatch(worker, /verifySupabaseAccessToken|SUPABASE_URL|SUPABASE_ANON_KEY|vw_lookup_firebase_profile|vw_check_firebase_username/i, 'The Worker must not call or verify Supabase.');

assert.ok(config.includes('FIREBASE_PROJECT_ID = "vibewave-b97c1"'), 'The staging Worker must target the intended Firebase project.');
assert.doesNotMatch(config, /SUPABASE/i, 'Wrangler configuration must not contain Supabase settings.');
assert.doesNotMatch(functions, /beforeUserCreated|beforeUserSignedIn/, 'Firebase must not retain third-party database auth hooks.');
assert.doesNotMatch(app, /supabase/i, 'The frontend must not import or call Supabase.');
assert.doesNotMatch(packageJson, /supabase/i, 'Supabase SDK dependencies must be removed.');
assert.doesNotMatch(envExample, /supabase/i, 'Supabase environment settings must be removed.');
assert.doesNotMatch(cloudflareClient, /supabase/i, 'The Cloudflare client must not contain legacy data-provider fallbacks.');
assert.doesNotMatch(viteConfig, /supabase/i, 'The frontend bundler must not contain legacy provider chunks.');
assert.ok(functions.includes('sign_in_second_factor !== "totp"'), 'Admin claim synchronization must require a completed TOTP sign-in.');
assert.ok(functions.includes('result.is_admin === true'), 'Admin privileges must come from the Cloudflare Worker result.');

console.log('Firebase Authentication + Cloudflare-only provisioning checks passed.');
