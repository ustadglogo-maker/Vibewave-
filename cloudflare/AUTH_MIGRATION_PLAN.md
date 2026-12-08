# Firebase Authentication and Cloudflare identity

## Target architecture

- Firebase Authentication owns credential creation, sign-in, email verification, password recovery, session refresh and TOTP enrollment/challenges.
- Firebase ID tokens are sent as bearer tokens to the Cloudflare Worker.
- The Worker verifies token signature, issuer, audience, expiry and verified-email claim using Firebase public keys.
- Cloudflare D1 owns the VibeWave profile, account status and authorization role.
- A Firebase UID is linked to one D1 profile by verified email. The browser cannot choose or submit a role.
- Administrator routes require both D1 role = admin and a fresh Firebase TOTP sign-in.
- Firebase Cloud Functions synchronize Firebase admin custom claims only after a completed TOTP sign-in and a positive D1 role lookup.

## Registration and sign-in

1. Register with Firebase email/password.
2. Firebase sends an email-verification link.
3. After verification, the browser sends the Firebase ID token and profile details to POST /api/auth/provision.
4. The Worker verifies the token and creates or securely links the D1 profile.
5. Sign-in restores the Firebase session and obtains the D1 account status.
6. Password reset and password changes use Firebase Auth.
7. Admin sign-in requires Firebase TOTP. The D1 role remains authoritative.

## Security requirements

- Never accept a browser-supplied role, is_admin, account_status or Firebase UID as authority.
- Never expose Firebase Admin service-account credentials or Cloudflare API tokens in frontend variables.
- Keep account status and admin roles in D1 and check them on every protected request.
- Require trusted Origin checks for state-changing browser routes.
- Keep audit records append-only.
- Do not enable admin access based only on an email address or client-side route guard.

## Current status

Firebase client auth, verified-email provisioning, Firebase token verification, TOTP handling, D1 profile mapping and D1-backed admin authorization are implemented on the staging branch. The Cloudflare Worker is deployed to the isolated staging environment. The Pages frontend remains gated until the complete staging workflow and browser-level auth tests pass. Production has not been cut over.
