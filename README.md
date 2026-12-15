# Habuilt

Habuilt is a habit tracker. The signed-in website and the Android widget save a completion through Laravel. The participant id is the authenticated user UUID issued by Laravel Auth (`users.id`).

## Architecture

- Hostinger Postgres (`127.0.0.1:5432/habuilt`) is the sole database for accounts, sessions, habits, check-ins, settings, protocols, biomarkers, rewards, and partner connections.
- Authentication runs directly in Laravel: email/password sign-up with email verification, password reset links (`/auth/reset-password`), Google Sign-In OAuth2/PKCE (`/api/auth/google/start` → `/api/auth/google/callback`), short-lived HS256 JWT access tokens (`AUTH_JWT_SECRET`), and rotating refresh tokens stored hashed in `auth_refresh_tokens` (`httpOnly` cookie on web, Capacitor Preferences on Android).
- The public app origin is `https://habuilt.com`. The widget posts to `/api/habits/check-ins` with the user's bearer token. If that request fails, the completion stays in a local queue until Laravel accepts it.
- A guest never leaves the device.
- ZoetiCoach is an optional server-side coach integration. When configured, each account can opt in from Insights → Coach connection. This shares new habit events. Disconnecting stops future transfers, and existing accounts start with sharing off.

The live Laravel app is deployed from this repo with `.github/workflows/deploy-kvm.yml`.

Check-in points come from the value saved on the habit or protocol. The client cannot raise that value. Reward redemption locks the caller's rows inside one transaction.

## Stack

- Backend: Laravel 13, PHP 8.3, PostgreSQL
- Frontend: Vue 3, Inertia.js, Vite
- Auth: Laravel HS256 JWT + rotating DB refresh tokens + Google OAuth2
- Mail: Laravel SMTP (`MAIL_MAILER=smtp`) for email verification and password reset
- Widget: Android home-screen widget posting to Laravel

## Local development

```bash
composer install
npm install
copy .env.example .env
php artisan key:generate
composer run dev
```

`composer run dev` starts Laravel, the queue listener, Reverb, and the Vite dev server.

## Checks

```bash
npm run build
php artisan test
npm run test:sync
```

Commit source changes. Do not commit `.env` or regenerated `public/build` output.

## Email verification and password recovery

Configure `MAIL_MAILER=smtp`, `MAIL_HOST`, `MAIL_PORT`, `MAIL_USERNAME`, `MAIL_PASSWORD`, `MAIL_FROM_ADDRESS`, and `APP_URL=https://habuilt.com` in the server `.env`.
Sign-ups send a 24-hour verification link to `/auth/verify-email?token=...`, and password recovery sends a 60-minute link to `/auth/reset-password#type=recovery&token=...`. Android opens the web recovery form so the email link finishes in the phone’s browser.

## Google Sign-In

Configure `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` in the server `.env`, and add `https://habuilt.com/api/auth/google/callback` as an authorized redirect URI in Google Cloud Console. Both web and Android use that single callback URI; Android receives a short-lived one-time code via `habuilt://auth/callback?code=...`.

## Migrating users from Supabase Auth

Export existing users from Supabase SQL Editor as a JSON array:

```sql
SELECT json_agg(row_to_json(t)) FROM (
  SELECT
    u.id,
    u.email,
    u.encrypted_password,
    u.email_confirmed_at,
    u.raw_user_meta_data,
    u.created_at,
    (
      SELECT i.provider_id
      FROM auth.identities i
      WHERE i.user_id = u.id AND i.provider = 'google'
      LIMIT 1
    ) AS google_sub
  FROM auth.users u
) t;
```

Save the JSON file securely on the server and import it after migrations run:

```bash
php artisan habuilt:import-users /path/to/supabase-users.json
```

This preserves each user's UUID, verification state, metadata, Google subject ID, and bcrypt password hash, then delete the export file.

## Deployment checks

`/api/health` reports that the app is responding. `/api/ready` checks the primary database and returns HTTP 503 if it is unavailable. The deployment smoke check requires a successful readiness response.

On staging, set `HABUILT_STAGING_URL` and `HABUILT_STAGING_ACCESS_TOKEN` for a disposable test account, then run `bash scripts/verify-staging.sh`. This checks database readiness and reads the test account’s settings.

## Android release

Build with JDK 21 and Android API 36. The Android workflow checks the APK target and compares the packaged web assets with the current build. Regular runs produce debug artifacts. A manually requested signed build produces an APK and an AAB for verification, along with checksums and the source commit.

Configure the approved signer outside the repository using the workflow secrets `HABUILT_ANDROID_KEYSTORE_BASE64`, `HABUILT_ANDROID_KEYSTORE_PASSWORD`, `HABUILT_ANDROID_KEY_ALIAS`, and `HABUILT_ANDROID_KEY_PASSWORD`. Set the public signer fingerprint in the `HABUILT_ANDROID_RELEASE_CERT_SHA256` repository variable.

The former keystore remains in Git history. Identify whether it was a Play upload key or a distribution signing key and follow the corresponding rotation path before distributing a release. Verify update compatibility with an installed build. Use `VITE_APK_DOWNLOAD_URL` only after the linked APK has passed verification and been approved for direct distribution.
