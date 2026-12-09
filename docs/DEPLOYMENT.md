# EKUSA development and deployment

This repository supports two separate environments:

- **Codespaces** for ongoing development.
- **Ubuntu VPS** for a persistent API and admin portal.

The VPS only changes when you deploy a commit there. Keep its `.env` files and
database separate from Codespaces.

## VPS requirements

- Ubuntu VPS with Docker Engine and the Docker Compose plugin.
- DNS `A` records for the API, admin, and public website domains, all pointing
  to the VPS.
- PostgreSQL reachable from the VPS (managed PostgreSQL is recommended).
- Separate S3-compatible buckets for essential images, social/community
  media, and public Android releases.
- DNS for all three domains must point to the VPS, with inbound TCP ports 80
  and 443 reachable. Caddy obtains and renews TLS certificates automatically.
  Update the site names in `infrastructure/Caddyfile` if your domains differ.

The Compose stack contains the API, portal, static website, and Caddy; it does
not create a database or object store. Externally managed PostgreSQL and
S3-compatible storage remain available when app containers are rebuilt.

## First VPS deployment

### 1. Prepare the host and TLS

Install Docker Engine and the Compose plugin using their official Ubuntu
instructions. Open inbound TCP ports 80 and 443 in the VPS firewall; UDP 443
is optional for HTTP/3. Create DNS `A` records for the API, admin, and public
website domains and confirm they resolve to the VPS before starting Caddy. No
Certbot setup or manual certificate mount is needed.

### 2. Configure the API

Clone the repository on the VPS, then create the API environment file:

```bash
cp backend/.env.example backend/.env
```

Edit `backend/.env` and set:

| Variable | Production value |
| --- | --- |
| `NODE_ENV` | `production` |
| `PORT` | `3002` |
| `DATABASE_URL` | PostgreSQL connection string reachable from the VPS |
| `JWT_ACCESS_SECRET` | Unique, random secret of at least 32 characters |
| `CORS_ORIGIN` | `https://admin.example.com` |
| `S3_BUCKET_NAME` | Essential-image bucket, `ekusa-storage` |
| `S3_ACCESS_KEY_ID` / `S3_SECRET_ACCESS_KEY` | Essential-bucket credentials |
| `S3_REGION` / `S3_ENDPOINT` | Essential bucket region and endpoint |
| `S3_BUCKET_NAME_MEDIA` | Separate social-media bucket (currently `test` in the configured environment) |
| `S3_ACCESS_KEY_ID_MEDIA` / `S3_SECRET_ACCESS_KEY_MEDIA` | Credentials scoped to the social-media bucket |
| `S3_REGION_MEDIA` / `S3_ENDPOINT_MEDIA` | Social-media bucket region and endpoint |
| `S3_BUCKET_NAME_RELEASES` | Separate Cloudflare R2 bucket for the latest Android APK |
| `S3_ACCESS_KEY_ID_RELEASES` / `S3_SECRET_ACCESS_KEY_RELEASES` | R2 API token credentials scoped to this bucket with Object Read & Write |
| `S3_REGION_RELEASES` | `auto` |
| `S3_ENDPOINT_RELEASES` | `https://ACCOUNT_ID.r2.cloudflarestorage.com` (replace `ACCOUNT_ID`) |
| `S3_PUBLIC_BASE_URL_RELEASES` | Public HTTPS custom domain or `r2.dev` base URL for this bucket |

Use the database provider's SSL connection options as required, URL-encode
special characters in database credentials, and never commit `.env` files.
Profile pictures, event photos, announcements, and branding use the essential
bucket. Social/community uploads use only the social-media bucket. Keep the
bucket names distinct and use separately scoped credentials; image upload and
retrieval require all settings for the bucket being used, while API startup
does not. For Tigris, set `S3_ENDPOINT_MEDIA` to `https://t3.storage.dev` and
`S3_REGION_MEDIA` to `auto`; the media client uses virtual-host addressing as
required by Tigris. Chat image attachments (JPEG, PNG, or WebP up to 5 MB) use
this social-media bucket under the private `messages/` prefix and are served
through authenticated API routes. Regular chat images are cached in the
signed-in device's local app storage; view-once images are never persisted in
that cache. A recipient can open a view-once image only once; the sender
cannot open it through the API.

### Android release downloads

Android APKs are stored only in the dedicated release bucket, never in the
essential-image or social-media buckets. In Cloudflare R2, create a bucket
(for example, `ekusa-releases`) and an R2 API token with **Object Read & Write**
scoped to that bucket. Put its Access Key ID and Secret Access Key in the
release variables above; the secret is shown only when the token is created.
Set the endpoint to `https://ACCOUNT_ID.r2.cloudflarestorage.com` and region
to `auto`. Enable public reads for the release bucket and connect an R2 custom
domain for production (Cloudflare's `r2.dev` URL is suitable for testing).
Set `S3_PUBLIC_BASE_URL_RELEASES` to that public domain's base URL, without a
trailing slash. The API replaces the stable object
`android/ekusa-latest.apk`; the website links directly to it and makes no API
requests.

The first-admin values (`INITIAL_ADMIN_EMAIL`, `INITIAL_ADMIN_USERNAME`,
`INITIAL_ADMIN_PASSWORD`, and `INITIAL_ADMIN_NAME`) are only needed for the
one-time seed step below. Use a unique password of at least 16 characters.

### 3. Check database migration safety

Back up the target database before deploying. Then, from `backend/`, install
dependencies and inspect the migration history against that database:

```bash
cd backend
npm ci
npx prisma migrate status
```

The checked-in migrations create the initial schema, social follow/status
tables, status-view tracking, and chat image/view-once fields. The first
migration is intended for an empty database. If the target already contains
tables or data, do not assume that `migrate deploy` can adopt it: first
reconcile the existing schema and Prisma migration history in a staging
environment. Do not use `prisma db push` as a production migration substitute.

### 4. Configure and start Compose

From the repository root:

```bash
cp infrastructure/.env.example infrastructure/.env
```

Set `VITE_API_BASE_URL` in `infrastructure/.env` to the public API origin plus
the versioned prefix, for example `https://api.example.com/api/v1`. Set
`VITE_ANDROID_APK_URL` to the stable public R2 object URL returned by
the admin upload endpoint (the public base URL plus
`/android/ekusa-latest.apk`). Replace the example domains in
`infrastructure/Caddyfile` if needed.

Build and start:

```bash
docker compose --env-file infrastructure/.env \
  -f infrastructure/docker-compose.yml up -d --build
docker compose --env-file infrastructure/.env \
  -f infrastructure/docker-compose.yml ps
docker compose --env-file infrastructure/.env \
  -f infrastructure/docker-compose.yml logs --tail=100 api
```

The API container runs `npx prisma migrate deploy` before starting NestJS.
Compose waits for the API health check before starting Caddy. The API and
portal are not published directly to the host; Caddy serves HTTPS on ports 80
and 443, obtains and renews certificates, and proxies traffic to the services.
Its `caddy_data` and `caddy_config` volumes persist across container rebuilds;
do not remove them during normal updates.

The public information website is served at the root and `www` domains in the
Caddy configuration. It is built as a static site in its own `website/`
project and runs separately from the API/admin. The current standalone APK is
hosted at `website/public/downloads/ekusa-latest.apk`; the website download
button points to that local file by default. Replace that file when publishing
a new build, or set `VITE_ANDROID_APK_URL` to a public R2 URL once release
storage is configured. To preview the site in development:

```bash
cd website
npm ci
npm run dev
```

Vite listens on port `5190` (not the admin portal's port). Its APK download
link is baked into the static build from `VITE_ANDROID_APK_URL`; update the
Compose environment and rebuild the website if that URL changes.
For local development, set that variable in `website/.env.local` if you want
the download button to point to a published APK; the informational pages work
without it.

### 5. Seed the first administrator and verify

With the initial-admin values set in `backend/.env`, run:

```bash
docker compose --env-file infrastructure/.env \
  -f infrastructure/docker-compose.yml run --rm api npm run admin:seed
```

Remove `INITIAL_ADMIN_PASSWORD` from the environment file after a successful
seed. Verify the API health check at
`https://api.example.com/api/v1/health`, then sign in to
`https://admin.example.com`.

### 6. Deploy later commits

Keep the environment files and external services in place. To deploy a
specific commit:

```bash
git pull
docker compose --env-file infrastructure/.env \
  -f infrastructure/docker-compose.yml up -d --build
```

Review any new SQL under `backend/prisma/migrations/`, test it on a staging
database, and back up the production database before deployment. `migrate
deploy` applies pending migrations at API startup; it does not roll back
failed or incompatible migrations.

Caddy renews certificates automatically while the service is running. Keep
ports 80/443 reachable and preserve its data volumes. Back up PostgreSQL and
each object-storage bucket independently.

## Continue development in Codespaces

The Codespaces post-create setup runs `npm ci` for the backend, admin portal,
website, and mobile app, generates the Prisma client, and configures ports
3002, 5173, 5190, and 8081 for forwarding.
Development can continue without changing the VPS:

1. Configure `backend/.env` with a development database and a unique
   `JWT_ACCESS_SECRET`. Use `NODE_ENV=development` and keep secrets local.
2. If the configured test database contains data that must be preserved, do
   not run migrations or seed scripts against it. Start the API only when its
   schema is already compatible with the checked-out code; use a disposable
   database or isolated copy to test schema changes.
3. In `backend/`, run `npm run start:dev`. Rerun `npx prisma generate` after
   changing the Prisma schema; generating the client does not change database
   data.
4. In a second terminal, set up `admin-portal/.env.local` from
   `admin-portal/.env.example`, leave `VITE_API_BASE_URL` empty, then run
   `npm run dev` in `admin-portal/`. Vite proxies `/api` to the API on port
   `3002`.
5. Run `npm start` in `mobile/` to start Expo when working on the mobile app.
   Expo web uses the local API on port `3002` by default. For native devices,
   set `EXPO_PUBLIC_API_URL` to an address reachable from the device; Android
   emulators use `http://10.0.2.2:3002/api/v1`, while physical devices need the
   development computer's LAN address.

Use a dedicated development database for Codespaces; avoid running mutations
against shared test data you need to preserve.

## Android APK builds

### GitHub Actions

Use **Actions → Build EKUSA Android debug APK → Run workflow** and provide a
public HTTPS URL ending in `/api/v1`. Use the VPS API URL for a persistent test
build; a Codespaces-forwarded URL stops working when that Codespace stops.
Download the `ekusa-production-apk` artifact and extract `app-release.apk`
for a standalone install. The production APK includes the JavaScript bundle
and does not require Metro. The `ekusa-debug-apk` / `app-debug.apk` is a
developer build that requires Metro on port 8081; it is not a standalone
install. The workflow disables Android R8 shrinking for the production APK
to avoid release-only class-stripping issues while diagnosing the reported
startup crash.

The generated release APK is signed with the local debug key for sideload
testing, not Play Store distribution. Play Store distribution should use a
signed Android App Bundle (`.aab`) with signing keys stored as protected
GitHub secrets or managed by EAS; never commit keystores or passwords.

### Build locally

Install Node.js 22, Java 17, Android Studio/Android SDK, then:

```bash
cd mobile
npm ci
EXPO_PUBLIC_API_URL=https://api.example.com/api/v1 \
  CI=1 npx expo prebuild --platform android
cd android
./gradlew --no-daemon assembleDebug
./gradlew --no-daemon \
  -Pandroid.enableMinifyInReleaseBuilds=false \
  -Pandroid.enableShrinkResourcesInReleaseBuilds=false \
  assembleRelease
```

The debug APK is at `mobile/android/app/build/outputs/apk/debug/app-debug.apk`
and requires Metro. The standalone release APK is at
`mobile/android/app/build/outputs/apk/release/app-release.apk`.
PowerShell users can set the environment variable with
`$env:EXPO_PUBLIC_API_URL="https://api.example.com/api/v1"` before running the
Expo command.

## iOS builds

The VPS and GitHub's standard Linux runners cannot build a signed iOS app.
For local development, use a Mac with Xcode and run `npx expo run:ios` from
`mobile/`. For a distributable `.ipa`, configure an Expo EAS project, set a
unique iOS bundle identifier, use an Apple Developer account, and provide
Apple signing credentials through EAS. The project does not currently have
those Apple/EAS settings, so a signed iOS GitHub workflow cannot run until
they are supplied. Do not store Apple certificates or private keys in the
repository.
