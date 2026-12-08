# Cloudflare authentication migration plan

Status: Firebase migration is partially implemented on the staging branch. Firebase Web SDK configuration, Firebase ID-token verification, and the `/api/auth/provision` profile-linking endpoint exist. The browser's primary sign-up/sign-in, email verification, password recovery, session listeners, and administrator MFA still use Supabase Auth. This is not a completed cutover; production authentication has not been changed.

## Existing behavior to preserve

The current browser client uses Supabase Auth with:
- Email/password sign-up and sign-in, with normalized lowercase email.
- Signup profile metadata: username, full name, phone, country, city, date of birth and gender.
- Email confirmation, resend confirmation, and six-digit email OTP verification.
- Password-reset request and authenticated password update.
- Persistent sessions with automatic refresh and auth-state restoration.
- Phone OTP through the existing `phone-otp` Edge Function.
- TOTP MFA enrollment, challenge and verification.
- Server-managed admin role in `app_metadata.role`; admin access requires MFA assurance level AAL2.
- Sign-out and current-session lookup.

The frontend also relies on Supabase session state and auth-state subscriptions. A replacement must preserve these semantics or update every dependent call site together.


## Firebase migration audit — 2026-12-08

Confirmed in the staging source:
- `src/lib/firebase.js` initializes Firebase Auth for project `vibewave-b97c1`.
- `cloudflare/worker.js` verifies Firebase ID-token signatures against Google's Secure Token JWKS, checks issuer/audience/expiry and requires `email_verified === true`.
- `/api/auth/provision` can link a verified Firebase identity to an existing D1 user by email or create a D1 profile while preserving existing user IDs.
- Cloudflare API bearer authentication currently accepts Firebase tokens first, but still falls back to Supabase access tokens.

Cutover blockers found:
- `src/lib/auth.js` still implements all primary email/password, email verification, password reset and session operations with Supabase Auth.
- `src/App.jsx` directly calls `supabase.auth` in session restoration, account-state checks, notification/social/media flows, auth routing, and administrator MFA. Replacing only `auth.js` would leave these call sites using Supabase.
- The current registration UI expects a six-digit email OTP. Firebase's standard email verification is action-link based, so the verification UI and deep-link handler must be migrated together; a six-digit code must not be fabricated or claimed.
- Administrator authorization currently reads Supabase `app_metadata.role` and requires Supabase AAL2. Firebase custom claims and Firebase TOTP MFA/Identity Platform support have not been configured or verified. Admin access must remain fail-closed until that parity exists.
- Phone OTP is currently implemented through a Supabase Edge Function. It has no verified Firebase replacement yet.
- Some app data reads and writes still use Supabase RPC/table APIs. Those are database dependencies, not authentication, and must be kept separate from the auth cutover.

Required next implementation sequence:
1. Add a Firebase-backed auth adapter for email/password, persistent auth-state restoration, sign-out, email action-link verification/resend, password reset, and current-user/token access.
2. Update every direct `supabase.auth` call in the frontend to use that adapter; retain Supabase database calls only where still needed for app data.
3. Provision/link the D1 profile only after Firebase reports the email as verified. Preserve existing D1 user IDs and reject conflicting Firebase UID links.
4. Configure and test Firebase Identity Platform TOTP MFA and server-assigned admin custom claims before enabling admin routes. Do not trust client-provided role metadata.
5. Replace or explicitly retire the Supabase phone-OTP flow.
6. Add tests for new registration, existing-account linking, duplicate/conflicting identities, verification links, reset links, persistent sessions, logout, suspended users, token expiry/revocation, admin claims and MFA.
7. Only after the staging suite passes, remove Supabase JWT fallback from Worker bearer authentication and deploy the frontend/Worker together. Do not delete Supabase database resources as part of removing Supabase Auth.

No production auth cutover or user-data deletion has been performed.

## Security requirements for the Cloudflare implementation

1. Passwords must never be stored or logged in plaintext. Use a reviewed password-hashing implementation with a unique random salt and an intentionally expensive, versioned parameter set. Do not substitute a fast hash such as SHA-256.
2. Session identifiers must be cryptographically random, stored hashed server-side, delivered in Secure, HttpOnly, SameSite cookies, and rotated after authentication or privilege changes.
3. Enforce expiry, revocation, logout, session listing/revocation, login throttling, signup throttling, and generic login/reset responses that do not disclose whether an email exists.
4. Email verification and password-reset tokens must be random, single-use, hashed at rest, short-lived, purpose-bound and invalidated after use.
5. Phone OTP must be rate-limited and bound to the authenticated user and exact phone number. Never accept a user ID from the browser as proof of identity.
6. Admin role must be assigned only by a trusted administrative process. Never accept role, MFA state, or account status from signup metadata or client requests.
7. Admin APIs must require a verified session, server-side admin role, and a fresh TOTP challenge equivalent to the current AAL2 requirement.
8. Add CSRF protection to cookie-authenticated state-changing routes, strict Origin checks, safe CORS, input validation, audit logging, and account lock/suspension checks.
9. Use Cloudflare secrets for email/SMS provider credentials. Never commit secrets or ask the user to paste them into chat.
10. Keep public registration disabled until a verified sending domain and working email provider are configured and end-to-end verification/reset delivery has passed.

## Required endpoints before frontend cutover

- `POST /api/auth/register`
- `POST /api/auth/verify-email`
- `POST /api/auth/resend-verification`
- `POST /api/auth/login`
- `POST /api/auth/logout`
- `GET /api/auth/session`
- `POST /api/auth/password-reset`
- `POST /api/auth/password-reset/complete`
- `POST /api/auth/mfa/enroll`
- `POST /api/auth/mfa/challenge`
- `POST /api/auth/mfa/verify`
- `POST /api/auth/phone/send`
- `POST /api/auth/phone/verify`

All routes require negative tests for missing/expired/replayed tokens, rate limits, cross-user access, CSRF, account suspension and privilege escalation.

## Data model work required

Before writing a migration, reconcile the live D1 schema and migration history. The planned auth model needs user identity/profile linkage, password hash metadata, email verification state, one-time token records, session records, MFA factors and replay protection, login/rate-limit counters, and append-only security events. Preserve existing user IDs where feasible so videos, likes, comments and follows remain linked.

Do not apply the draft migrations in `cloudflare/migrations` to production. The deployed D1 schema and Wrangler migration baseline must be reconciled first.

## Rollout gates

1. Read-only schema parity and backup verification.
2. Reproducible migration on a disposable staging database.
3. Unit, integration, abuse-case and browser tests.
4. Email verification, reset, session persistence, MFA and admin authorization end-to-end tests.
5. Feature parity review for every Supabase RPC/table/storage call.
6. Explicit approval before production data migration or DNS/frontend cutover.

Until every gate passes, Supabase and Render remain the live rollback path and the Cloudflare Worker remains a partial API.


## Current implementation gate — Cloudflare Free CPU budget

A temporary PBKDF2-HMAC-SHA256 benchmark was run against the isolated staging Worker on 2026-12-06. The 100,000-iteration call reported 0 ms, which is below the timer's useful resolution and does not establish its real cost. The 310,000-iteration call failed with HTTP 500; the exact runtime cause was not confirmed. This is an inconclusive benchmark, not proof that a particular work factor is safe or impossible. The temporary benchmark route was removed immediately after testing.

Cloudflare documents a 10 ms CPU limit per HTTP request on Workers Free. A password KDF must not be weakened simply to fit that limit. A proper, instrumented staging benchmark must confirm the selected work factor fits the configured CPU budget. Therefore password registration/login endpoints remain disabled until one of these is explicitly selected and validated:

1. An approved runtime/identity design that meets a current, reviewed password-hashing work factor within the existing Free CPU limit; or
2. Explicit approval for a paid Workers CPU budget; or
3. An approved external identity provider or passwordless migration that preserves the required account recovery and administrator security guarantees.

No weak fast hash or low-iteration password scheme will be introduced. Public registration also remains disabled until the Resend sender domain is verified and end-to-end delivery is tested.


## First-party session cookie requirement

The current staging frontend target (`vibewave-staging.pages.dev`) and API Worker (`vibewave-api-staging.chatza.workers.dev`) are on different registrable domains. A Secure, HttpOnly session cookie would therefore be cross-site and may be blocked by browser third-party-cookie protections, even with `SameSite=None`. Production session cutover should wait until the frontend and API can use subdomains of the same user-owned registrable domain, or until a separately reviewed token transport is approved. The user has not purchased a domain yet, so this is intentionally deferred.

## Implementation progress — 2026-12-08

Completed in the staging branch:
- Browser sign-up/sign-in, Firebase email verification link, password reset request, sign-out, auth-state subscription and session token retrieval now use the Firebase Web SDK in `src/lib/auth.js`.
- The auth UI no longer requests a six-digit email verification OTP. Firebase's email action link is the verification mechanism.
- Firebase verified users are provisioned/linked through the Cloudflare `/api/auth/provision` endpoint.
- Added `GET /api/me/auth-status`; the Worker derives admin status from the D1 `users.role` field and derives MFA level from the verified Firebase ID token's `firebase.sign_in_second_factor` claim. The client cannot set admin status.
- Admin TOTP enrollment and challenge use Firebase's `TotpMultiFactorGenerator` API. Admin access remains fail-closed unless the Firebase project has Identity Platform TOTP MFA enabled and the token proves a TOTP second factor.
- The Supabase client no longer persists or refreshes Supabase Auth sessions. It is configured to supply a verified Firebase ID token to Supabase Data API calls.
- Added Firebase Identity Platform blocking-function source in `functions/index.js` to set only the non-privileged `role: authenticated` claim needed by Supabase's Firebase third-party integration. It does not assign VibeWave admin privileges.

Important external setup still required before enabling the new frontend in staging:
1. Enable Firebase Authentication with Identity Platform for project `vibewave-b97c1`, enable email/password, enable TOTP MFA, and authorize the staging and production app domains.
2. Deploy the blocking Firebase functions in `functions/` using an authorized Firebase deployment identity.
3. In Supabase project `qjlyxztjoiucosucrmeg`, add the Firebase third-party Auth integration for project ID `vibewave-b97c1`.
4. Resolve the database identity mismatch before allowing Firebase tokens to reach protected Supabase tables. The live schema has `public.users.id` as UUID with a foreign key to `auth.users.id`; Firebase UIDs are not guaranteed to equal those existing UUIDs. The live project currently has 7 public RLS policies and 14 public SQL functions that reference `auth.uid()`. A token-only swap would break ownership checks, user foreign keys, and RPCs. A reviewed mapping migration and profile synchronization path are required.
5. The Worker currently still accepts Supabase access tokens as a temporary compatibility fallback. Remove that fallback only after the database mapping and all protected API flows pass staging tests.
6. Test an existing Supabase account using the same email: the user will need to establish Firebase credentials (Supabase password hashes cannot be retrieved for direct Firebase password import). The verified Firebase identity must link to the existing VibeWave profile without changing ownership IDs.

The staging frontend has not been intentionally promoted as a Firebase-only release. Production remains unchanged. Do not disable Supabase Auth in the Supabase dashboard or delete `auth.users` until the database migration, Firebase deployment, and account migration are verified.

### Live database checks that block a safe cutover

A read-only check of the connected VibeWave Supabase project found:
- `public.users` currently contains 2 profiles.
- One existing Supabase Auth account has the server-managed `raw_app_meta_data.role = 'admin'` claim, and it matches an existing `public.users` profile by email. The staged lookup function carries that trusted admin designation into D1; it does not accept a browser-supplied role.
- `public.users.id` is UUID and has a foreign key to `auth.users.id`.
- 7 public RLS policies and 4 Storage object policies currently depend on `auth.uid()` or Supabase `app_metadata.role`.
- 14 public SQL functions and 1 private media-access function currently reference `auth.uid()`.
- The Cloudflare staging D1 database `vibewave-staging` currently has no rows in its `users` table.

This means the existing profile rows and ownership IDs have not yet been migrated into staging D1. The current D1 provision endpoint can create a new UUID when it does not find an email; using that default for an existing Supabase user could create a second identity and orphan old content. Do not use that path for legacy users until a verified cross-database ID lookup/link has been implemented.

A future migration must preserve the existing Supabase UUIDs (or provide a complete, tested mapping) across D1, Supabase tables, foreign keys, RLS policies, and RPC functions. It must also replace admin policies that currently read Supabase `app_metadata.role`; the Firebase database-role blocking function only assigns `role: authenticated` and intentionally never grants VibeWave administrator privileges.

### Latest implementation additions

- Removed every direct `supabase.auth` call from `src/App.jsx`; the frontend auth adapter is Firebase-backed.
- `src/lib/supabase.js` now supplies Firebase ID tokens through the Supabase JS `accessToken` callback and disables Supabase Auth session persistence/refresh.
- Added `supabase/config.toml` to declare Firebase project `vibewave-b97c1` as the third-party Auth provider.
- Added a staged SQL migration at `supabase/migrations/20261208000000_firebase_third_party_auth.sql`. It preserves existing public UUIDs, adds a Firebase UID mapping, replaces `auth.uid()` ownership checks with the mapped UUID helper, adds profile lookup, username availability and profile-link RPCs, and removes only the `public.users.id -> auth.users.id` foreign key. It does not delete `auth.users` rows or application profiles.
- The Worker now looks up a legacy Supabase profile using the verified Firebase token before creating a D1 profile. If a legacy profile exists, it reuses that UUID and carries over its trusted administrator role; new usernames are checked against the existing Supabase profiles before D1 creation. If the Supabase integration/RPC is unavailable, it returns a configuration error instead of creating a duplicate ID.
- Added a Firebase callable function that asks the Worker to verify the D1 administrator role and only then sets the Supabase-compatible admin claims. The Worker endpoint is protected by a shared secret; client-supplied admin roles are ignored.
- The staging Pages deployment is gated by the GitHub repository variable `VIBEWAVE_FIREBASE_AUTH_READY=true`. The new Firebase UI must not be published until the external Firebase and Supabase configuration plus the SQL migration are tested.

### Required deployment/configuration sequence

1. In Firebase project `vibewave-b97c1`, enable Firebase Authentication with Identity Platform, enable Email/Password and TOTP MFA, and add the staging/production domains to Authorized Domains.
2. Generate one strong random shared secret. Set it as Cloudflare Worker secret `FIREBASE_ADMIN_CLAIM_SECRET` for staging and as Firebase Functions secret `VIBEWAVE_ADMIN_CLAIM_SECRET`. Never put it in source code or chat.
3. Set Firebase Functions parameter `VIBEWAVE_API_URL` to `https://vibewave-api-staging.chatza.workers.dev`, then deploy the functions from the repository root with `firebase deploy --only functions --project vibewave-b97c1`.
4. Add the Firebase third-party Auth integration in the Supabase dashboard for project `qjlyxztjoiucosucrmeg`. The repository config file documents the same provider for future CLI configuration.
5. Apply `supabase/migrations/20261208000000_firebase_third_party_auth.sql` to a dedicated staging Supabase database first. Verify the legacy-profile lookup/link RPCs, every RLS policy, all 15 affected SQL functions, existing profile ownership, and admin TOTP claims before applying it to the connected live database.
6. Confirm the two existing public profiles keep their exact UUIDs and can sign in using newly established Firebase credentials. Supabase password hashes cannot be exported for a direct password migration; existing users must establish Firebase credentials using their existing email.
7. Run the full staging workflow, test registration/verification/login/reset/logout/session restore, legacy profile linking, user-owned data, admin TOTP, and every protected RPC. Only then set GitHub variable `VIBEWAVE_FIREBASE_AUTH_READY=true` to allow the staging Pages deployment.
8. After the frontend and data flows pass, remove Supabase JWT/session-cookie fallback from the Worker and test again. Do not delete the legacy `auth.users` rows; the hosted Supabase platform currently does not support disabling Supabase Auth itself, but VibeWave can stop using it for application sign-in.

The SQL migration file has been committed but has **not** been applied to the connected Supabase project. The Firebase Functions have been committed but have **not** been deployed, and the shared secret has not been configured. Production and the live Supabase schema remain unchanged.

### SQL migration validation

- The Firebase UUID-preserving SQL migration was executed against the connected Supabase schema inside an explicit transaction that ended with `ROLLBACK`.
- The complete function/policy DDL parsed and executed without a SQL error, including the public RPCs, private media helper, public RLS policies, and Storage object policies.
- A synthetic verified Firebase JWT was set inside the rollback transaction; profile lookup, profile linking, and Firebase-UID-to-UUID resolution succeeded. The probe profile was then confirmed absent after rollback.
- Follow-up read-only checks confirmed the rollback: `public.users.firebase_uid` is still absent and the existing `users_id_fkey` to `auth.users` is still present. No live Supabase schema change or profile modification was retained.
- The migration is not yet applied to any staging or production Supabase database. A dedicated staging database is still required for behavioral tests before any live application.
