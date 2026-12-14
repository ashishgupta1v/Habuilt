# Habuilt

Habuilt is a habit tracker. The signed-in website and the Android widget save a completion through Laravel. The participant id is the subject of that person's Supabase Auth JWT. Neither client uses the service-role key.

## Architecture

- Hostinger Postgres is the application database. Laravel's `DB_CONNECTION`, `DB_HOST`, and `DB_DATABASE` point there.
- Supabase Auth issues the browser and widget session. `SUPABASE_URL` is that Auth host. `SUPABASE_SERVICE_ROLE_KEY` stays on the server and is used only to delete an Auth user.
- `HABUILT_LEDGER_DATABASE_URL` is optional. When it is set, account export, account deletion, and `php artisan habuilt:secure-ledger` also use that second Postgres connection. It is not the application database.
- The public app origin is `https://habuilt.com`. The widget posts to `/api/habits/check-ins` with the user's bearer token. If that request fails, the completion stays in a local queue until Laravel accepts it.
- A guest never leaves the device.
- ZoetiCoach is an optional server-side coach integration. When configured, each account can opt in from Insights → Coach connection. This shares new habit events. Disconnecting stops future transfers, and existing accounts start with sharing off.

The live Laravel app is deployed from this repo with `.github/workflows/deploy-kvm.yml`.

Check-in points come from the value saved on the habit or protocol. The client cannot raise that value. Reward redemption locks the caller's rows inside one transaction.

## Stack

- Backend: Laravel 13, PHP 8.3, PostgreSQL
- Frontend: Vue 3, Inertia.js, Vite
- Auth: Supabase Auth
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

## Email password recovery

Allow-list `https://habuilt.com/auth/reset-password` in Supabase Auth URL Configuration. For links opened in another browser or on another device, point the Reset Password email template to the recovery page with the token hash in its fragment.

```html
<a href="{{ .RedirectTo }}#type=recovery&amp;token_hash={{ .TokenHash }}">Reset password</a>
```

Verify delivery, expiry, and sign-in with the new password on a staging account before rollout. Android opens the web recovery form so the email link can finish in the phone’s browser.

## Deployment checks

`/api/health` reports that the app is responding. `/api/ready` checks the primary database and returns HTTP 503 if it is unavailable. The deployment smoke check requires a successful readiness response.

On staging, set `HABUILT_STAGING_URL` and `HABUILT_STAGING_ACCESS_TOKEN` for a disposable test account, then run `bash scripts/verify-staging.sh`. This checks database readiness and reads the test account’s settings.

## Android release

Build with JDK 21 and Android API 36. The Android workflow checks the APK target and compares the packaged web assets with the current build. Regular runs produce debug artifacts. A manually requested signed build produces an APK and an AAB for verification, along with checksums and the source commit.

Configure the approved signer outside the repository using the workflow secrets `HABUILT_ANDROID_KEYSTORE_BASE64`, `HABUILT_ANDROID_KEYSTORE_PASSWORD`, `HABUILT_ANDROID_KEY_ALIAS`, and `HABUILT_ANDROID_KEY_PASSWORD`. Set the public signer fingerprint in the `HABUILT_ANDROID_RELEASE_CERT_SHA256` repository variable. Configure `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` for signed builds.

The former keystore remains in Git history. Identify whether it was a Play upload key or a distribution signing key and follow the corresponding rotation path before distributing a release. Verify update compatibility with an installed build. Use `VITE_APK_DOWNLOAD_URL` only after the linked APK has passed verification and been approved for direct distribution.
