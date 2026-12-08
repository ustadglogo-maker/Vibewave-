# VibeWave

**Watch. Listen. Create. Earn.**

Owned by USTADg Global Services.

VibeWave is a React, Vite and Tailwind application. Firebase Authentication handles email/password sign-in, email verification, password recovery and administrator multi-factor authentication. Cloudflare Workers provide the API, Cloudflare D1 stores application data, Cloudflare R2 stores media, and Cloudflare Workers AI supports text-safety screening.

## Architecture

- Authentication: Firebase Authentication and Firebase Identity Platform.
- Application API: Cloudflare Workers.
- Database: Cloudflare D1.
- Media: Cloudflare R2.
- Safety screening: Cloudflare Workers AI.
- Live rooms: LiveKit, when server credentials are configured.

Do not put Firebase Admin credentials, Cloudflare API tokens, payment credentials or LiveKit secrets in frontend source code.

## Development

Install dependencies with npm install. Start the app with npm run dev. Run npm run build, npm run test:worker, npm run test:schema-coverage, npm run test:migrations and npm run test:firebase-auth-migration before release.

Production deployment remains gated until Firebase sign-in, account provisioning, D1 APIs, R2 media, admin MFA and end-to-end staging tests have all passed.
