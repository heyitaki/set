# Owner setup

Steps the build loop could not do: accounts, real credentials, deploys, and on-device checks. The repo now carries the real ids for every step marked "done": repeat those only when moving to a new account. Run commands from the repo root unless a step says otherwise. Placeholders in angle brackets (`<DOMAIN>`, `<TEAM_ID>`) are values you choose or copy from a console.

The identity constants live in two files that must stay in sync: `apps/mobile/src/config.ts` and `apps/mobile/app.config.ts` (Expo's config loader cannot import TS modules). The Worker's copies are the `vars` in `apps/server/wrangler.jsonc`.

Renaming these does not break the server tests, `bench:room`, or local dev: they pin their own values (`apps/server/vitest.config.ts`, and `--var FIREBASE_PROJECT_ID:demo-set` on every `wrangler dev`). Three other places hardcode them and need the same edit:

- The Maestro flows: `appId: me.akshath.set` in every `.yaml` file under `apps/mobile/e2e/` (including `subflows/`). Change them with the bundle id, or `npm run e2e:ios` cannot launch the app.
- `BUNDLE_ID` in `.github/app.env`, which the release workflow signs, uploads and waits for. Change it with the bundle id.
- The mobile unit tests expect `akshath.me/set` in challenge links (`apps/mobile/src/__tests__/challenges.test.tsx`). Change them with `DOMAIN`.

## 1. Apple Developer Program

1. Enroll at https://developer.apple.com/programs/enroll/ and wait for approval.
2. In Certificates, Identifiers & Profiles, create an App ID with your bundle id (for example `com.<you>.set`) and enable the Sign in with Apple and Associated Domains capabilities.
3. Copy the 10-character team id from Membership details.
4. Replace the placeholders:
   - `BUNDLE_ID` in `apps/mobile/src/config.ts`, `apps/mobile/app.config.ts`, `apps/server/wrangler.jsonc`, and `.github/app.env` (`me.akshath.set` today).
   - `APPLE_TEAM_ID` in `apps/server/wrangler.jsonc` (`7Q3YBVM9K4` today). The Worker uses it in `/.well-known/apple-app-site-association`.
5. Regenerate the native project so the new bundle id lands in Xcode:

```sh
cd apps/mobile
npx expo prebuild --platform ios --clean
```

## 2. Expo account and project (push only)

Expo is used for the push service only. Do not set up EAS Build or EAS Update.

```sh
cd apps/mobile
npx expo login
npx expo whoami
```

1. Create a project at https://expo.dev (slug `set`, matching `slug` in `app.config.ts`) and copy its project id (a UUID).
2. Set `EXPO_PROJECT_ID` in `apps/mobile/src/config.ts` (done). Push registration is skipped while it is empty.
3. In the Apple developer console, create an APNs key (Keys, then the plus button, then Apple Push Notifications service). Download the `.p8` file once and note its key id.
4. On the Expo project page, open Credentials, iOS, your bundle id, and upload the `.p8` key with its key id and your team id.

## 3. Firebase project

1. Create a project at https://console.firebase.google.com and note its project id.
2. Add an iOS app with your bundle id and download `GoogleService-Info.plist`. Replace `apps/mobile/GoogleService-Info.plist` with it (done).
3. In `apps/mobile/app.config.ts`, set `GOOGLE_IOS_URL_SCHEME` to the plist's `REVERSED_CLIENT_ID` value (done):

```sh
/usr/libexec/PlistBuddy -c 'Print :REVERSED_CLIENT_ID' apps/mobile/GoogleService-Info.plist
```

4. Set `FIREBASE_PROJECT_ID` in `apps/server/wrangler.jsonc` (`set-game-bba26` today). Leave `AUTH_EMULATOR` at `"false"`; `npm run dev -w @set/server` and the tests override it.
5. In Authentication, Sign-in method, enable:
   - Email/Password (the password-reset email template is under Templates).
   - Apple (needs a Services ID and key from step 1's developer account; follow the console's Apple panel).
   - Google (enabled from the same panel; it uses the OAuth client Firebase creates for the iOS app).
   - Facebook (needs the Meta app id and secret from section 4).
6. Under Authentication, Settings, Authorized domains, add `DOMAIN`'s host (`akshath.me`).

Release builds talk to real Firebase: `USE_AUTH_EMULATOR` in `config.ts` is false when `NODE_ENV` is `production`.

## 4. Google OAuth and Meta app

Google: Firebase creates the iOS OAuth client when you add the iOS app. Confirm it at https://console.cloud.google.com/apis/credentials (an "iOS client" with your bundle id) and fill in the OAuth consent screen (app name, support email, and publishing status "In production" so friends outside the test-user list can sign in).

Facebook:

1. Create an app at https://developers.facebook.com/apps with the "Authenticate and request data from users with Facebook Login" use case.
2. Add the iOS platform with your bundle id.
3. Copy the app id and the client token (App settings, Advanced).
4. Set `FACEBOOK_APP_ID` and `FACEBOOK_CLIENT_TOKEN` in both `apps/mobile/src/config.ts` and `apps/mobile/app.config.ts` (done). Set the app's Privacy Policy URL to `https://<DOMAIN>/privacy`, which the API Worker serves.
5. Paste the app id and app secret into Firebase's Facebook provider, and copy Firebase's OAuth redirect URI into Facebook Login's Valid OAuth Redirect URIs.
6. Switch the Meta app to Live mode.
7. Rebuild native config: `cd apps/mobile && npx expo prebuild --platform ios --clean`.

## 5. Cloudflare

### Account, domain, API Worker

1. Create an account at https://dash.cloudflare.com, add your domain, and point its nameservers at Cloudflare.
2. Log in and note the account id:

```sh
npx wrangler login
npx wrangler whoami
```

3. Set `DOMAIN` to your host plus an optional path prefix in `apps/mobile/src/config.ts`, `apps/mobile/app.config.ts`, and `apps/server/wrangler.jsonc` (`akshath.me/set` today).
4. Nothing to do for `API_URL` in `apps/mobile/src/config.ts`: release builds use `https://<DOMAIN>`, and Debug and e2e builds keep `wrangler dev` on localhost.
5. The `routes` in `apps/server/wrangler.jsonc` send `akshath.me/set/*` and the host-root `/.well-known/apple-app-site-association` to the Worker. Zone routes only run on proxied DNS records, so keep the `akshath.me` records proxied in Cloudflare. For another domain, change both patterns and `zone_name`.

6. Create the API database and paste the printed `database_id` into the `DB` entry of `apps/server/wrangler.jsonc` (done):

```sh
npx wrangler d1 create set
```

7. Apply migrations and deploy once by hand (CI deploys after that, see section 7):

```sh
cd apps/server
npx wrangler d1 migrations apply DB --remote
npx wrangler deploy
```

8. Check the universal-links file at the host root: `curl -s https://akshath.me/.well-known/apple-app-site-association` should list `<TEAM_ID>.<BUNDLE_ID>` with components under `/set/`.

Worker secrets: the API Worker has none. Every value it reads is a plain var in `apps/server/wrangler.jsonc` (none are sensitive, including `SENTRY_DSN`). If you add a sensitive value later, remove it from `vars` and set it with `cd apps/server && npx wrangler secret put <NAME>`, so the var and the secret never share a name.

### OTA server (needs Node 24.22.1 or later)

The hot-updater CLI declares Node `^24.22.1`. Check with `node --version` and upgrade first if needed. Deploy only through `npm run deploy:ota`, which uses `apps/ota/wrangler.jsonc`; never use the CLI's own Cloudflare setup wizard, because it deploys the package's bundled config instead of `apps/ota/`.

1. Create the OTA database and bucket:

```sh
npx wrangler d1 create set-ota
npx wrangler r2 bucket create set-ota
```

2. In `apps/ota/wrangler.jsonc`, paste the printed `database_id` into the `DB` entry and set `ACCOUNT_ID` to your account id (done).
3. Deploy (applies `apps/ota/migrations/` remotely, then deploys the Worker):

```sh
npm run deploy:ota
```

4. Note the deployed URL (`https://set-ota.<subdomain>.workers.dev`, or a custom domain you add). Check it: `curl -s <OTA_URL>/version` returns JSON with a `version` field.
5. Create credentials for the CLI:
   - An R2 API token with Object Read & Write on `set-ota` (R2, Manage API tokens). Note its access key id and secret access key.
   - A Cloudflare API token with D1 Edit permission (My Profile, API Tokens).
6. Write `apps/mobile/.env.hotupdater` (gitignored; `apps/mobile/hot-updater.config.ts` reads it):

```sh
HOT_UPDATER_CLOUDFLARE_ACCOUNT_ID=<account id>
HOT_UPDATER_CLOUDFLARE_R2_BUCKET_NAME=set-ota
HOT_UPDATER_CLOUDFLARE_R2_ACCESS_KEY_ID=<R2 access key id>
HOT_UPDATER_CLOUDFLARE_R2_SECRET_ACCESS_KEY=<R2 secret access key>
HOT_UPDATER_CLOUDFLARE_D1_DATABASE_ID=<set-ota database_id>
HOT_UPDATER_CLOUDFLARE_API_TOKEN=<D1 API token>
```

Keep `apiKeys()` in the `plugins` of `hot-updater.config.ts`: `api-key create` refuses a config without it.

The OTA Worker signs bundle download URLs with the same R2 credentials, read from Worker secrets; without them every download fails with HTTP 400 and no update ever installs. Set both (done):

```sh
npx wrangler secret put R2_ACCESS_KEY_ID -c apps/ota/wrangler.jsonc
npx wrangler secret put R2_SECRET_ACCESS_KEY -c apps/ota/wrangler.jsonc
```

7. Provision the app's client key:

```sh
cd apps/mobile
npx hot-updater api-key create --name ios
```

8. Set `HOT_UPDATER_URL` to the OTA URL and `HOT_UPDATER_API_KEY` to the printed key in `apps/mobile/src/config.ts`. Update checks are skipped while either is empty.
9. Check that the key authenticates (expect 200; without the header it is 401):

```sh
curl -s -o /dev/null -w '%{http_code}\n' -H 'x-api-key: <key>' <OTA_URL>/release-catalogs/app-version/ios/production/1.0.0
```

10. Updates publish from CI (section 7). To publish by hand, write `.env.hotupdater` and run `cd apps/mobile && npx hot-updater fingerprint create && npx hot-updater deploy -p ios`; `deploy` refuses when `fingerprint.json` (gitignored, written by `fingerprint create` and by prebuild) differs from the project.

## 6. PostHog and Sentry

1. PostHog: create a project at https://posthog.com and copy the project API key. Set `POSTHOG_KEY` in `apps/mobile/src/config.ts`; change `POSTHOG_HOST` if the project is in the EU region (`https://eu.i.posthog.com`).
2. Sentry: create two projects at https://sentry.io, one React Native and one Cloudflare Workers. Set the React Native DSN as `SENTRY_DSN` in `apps/mobile/src/config.ts` and the Workers DSN as `SENTRY_DSN` in `apps/server/wrangler.jsonc`. Both report nothing while empty.
3. Debug-symbol upload stays off (`disableAutoUpload: true` in `app.config.ts`). To turn it on, create a Sentry auth token, remove that option, and export `SENTRY_AUTH_TOKEN`, `SENTRY_ORG`, and `SENTRY_PROJECT` before archiving.

## 7. GitHub and CI deploys

1. Create a private repo and push:

```sh
gh repo create set --private --source . --push
```

2. Create a Cloudflare API token from the "Edit Cloudflare Workers" template, plus D1 Edit permission, and store it:

```sh
gh secret set CLOUDFLARE_API_TOKEN
```

3. `.github/workflows/ci.yml` runs typecheck, lint, and tests on pull requests. `.github/workflows/deploy.yml` runs on pushes to `main`: it runs the same checks, then applies the API Worker's D1 migrations and deploys it (the OTA Worker is deployed by hand with `npm run deploy:ota`).
   `.github/workflows/release.yml` runs on pushes to `main` that touch the app, and on dispatch (`gh workflow run release.yml -f store=true` forces a TestFlight build). It compares the iOS native fingerprint at HEAD with the newest TestFlight build's, which its `store` job records as an annotated tag `store/ios/<build>` (message: the fingerprint) before each upload. When they match it publishes an OTA bundle to the `production` channel on Ubuntu; otherwise `store` builds with `asc` on macOS and uploads to TestFlight, and `verify` waits on Ubuntu for App Store Connect to finish processing. Per-app values (bundle id, Xcode paths, the hot-updater ids) are in `.github/app.env`. The fingerprint covers native package versions and patches plus the files listed under `fingerprint.extraSources` in `apps/mobile/hot-updater.config.ts`; add any new file that changes the native build there. Publishing needs three secrets derived from the Cloudflare API token (R2 S3 credentials are the token's id and the SHA-256 of its value), so recompute them, and the OTA Worker's `R2_*` secrets (section 5), whenever the token rotates. The `store` job signs manually and also needs `DIST_P12_BASE64` and `DIST_P12_PASSWORD` (the Apple Distribution certificate as a base64 `.p12` and its password) and `ASC_KEY_P8`, `ASC_KEY_ID`, `ASC_ISSUER_ID` (an App Store Connect API key, with which it fetches the App Store profile on each run). The global `ios-release` skill sets these five from the keychain and holds the recovery for a red run.

```sh
T=$(security find-generic-password -s claude-local-cloudflare-set -a aki -w)
printf '%s' "$T" | gh secret set HOT_UPDATER_CLOUDFLARE_API_TOKEN
curl -s -H "Authorization: Bearer $T" https://api.cloudflare.com/client/v4/user/tokens/verify | node -pe 'JSON.parse(require("fs").readFileSync(0)).result.id' | tr -d '\n' | gh secret set HOT_UPDATER_CLOUDFLARE_R2_ACCESS_KEY_ID
printf '%s' "$T" | shasum -a 256 | cut -d' ' -f1 | tr -d '\n' | gh secret set HOT_UPDATER_CLOUDFLARE_R2_SECRET_ACCESS_KEY
```

4. Push a commit to `main` and confirm the Deploy run is green:

```sh
gh run list --workflow deploy.yml --limit 1
gh run watch
```

## 8. First TestFlight build

1. The team has no registered devices, so Xcode's automatic signing cannot archive, and Xcode on the laptop has no Apple account. Builds come from CI instead: create the app record, App Store profile and internal TestFlight group as the global `ios-release` skill's "New app: Apple records" lists, set the five release secrets, then dispatch a build:

```sh
gh workflow run release.yml -f store=true
```

2. The app record's privacy policy URL is `https://<DOMAIN>/privacy`. Once the build finishes processing, under TestFlight create an external group, add the build, and submit it for beta review.
3. Enable the group's public link and copy it. Set `TESTFLIGHT_URL` in `apps/server/src/links.ts` and push so the link fallback pages use it.

## 9. Checks on real phones

Install the TestFlight build on at least two phones and check:

- Latency (req 24): on LTE, run a room with two or more phones and confirm claims feel instant; the target is claim-sent to result-received p95 under 150 ms. `npm run bench:room` covers the local budgets only.
- Feel: tap response on cards and the find/miss animations on an older and a newer phone.
- Universal links: open `https://<DOMAIN>/r/<code>`, `https://<DOMAIN>/c/<id>`, and `https://<DOMAIN>/u/<username>` from Messages; each opens the app, and on a phone without the app shows the fallback page with the TestFlight link.
- QR: scan a friend's profile QR from Friends and confirm the request arrives.
- Push: friend request and accept, room invite, challenge received, and challenge beaten each arrive; the 10:00 daily reminder fires.
- OTA: push a visible JS change to `main`, wait for the Release run to publish it, then quit and reopen the app twice (the first launch downloads, the next runs it) and confirm it shows.
- Password reset: request one from the email sign-in screen and complete it from the email.
- Sign-in: Apple, Google, Facebook, and email each sign in, and a guest's local results import after the first sign-in.
