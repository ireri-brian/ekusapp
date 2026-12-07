# EKUSA development and deployment

This repository supports two separate environments:

- **Codespaces** for ongoing development.
- **Ubuntu VPS** for a persistent API and admin portal.

The VPS only changes when you deploy a commit there. Keep its `.env` files and
database separate from Codespaces.

## VPS requirements

- Ubuntu VPS with Docker Engine and the Docker Compose plugin.
- DNS `A` records for the API and admin domains, both pointing to the VPS.
- PostgreSQL reachable from the VPS (managed PostgreSQL is recommended).
- An S3-compatible private bucket for uploaded images.
- DNS for both domains must point to the VPS, with inbound TCP ports 80 and
  443 reachable. Caddy obtains and renews TLS certificates automatically.
  Replace the example site names in `infrastructure/Caddyfile` if needed.

The Compose stack contains the API, portal, and Caddy only; it does not create
a database or object store. Externally managed PostgreSQL and S3-compatible
storage remain available when app containers are rebuilt.

## First VPS deployment

### 1. Prepare the host and TLS

Install Docker Engine and the Compose plugin using their official Ubuntu
instructions. Open inbound TCP ports 80 and 443 in the VPS firewall; UDP 443
is optional for HTTP/3. Create DNS `A` records for both domains and confirm
they resolve to the VPS before starting Caddy. No Certbot setup or manual
certificate mount is needed.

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
| `S3_BUCKET_NAME` | Private bucket name |
| `S3_ACCESS_KEY_ID` / `S3_SECRET_ACCESS_KEY` | Credentials restricted to that bucket |
| `S3_REGION` / `S3_ENDPOINT` | Region and S3-compatible service endpoint |

Use the database provider's SSL connection options as required, URL-encode
special characters in database credentials, and never commit `.env` files.
Image upload and retrieval require all S3 values; API startup itself does not.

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
tables, and status-view tracking. The first migration is intended for an empty
database. If the target already contains tables or data, do not assume that
`migrate deploy` can adopt it: first reconcile the existing schema and Prisma
migration history in a staging environment. Do not use `prisma db push` as a
production migration substitute.

### 4. Configure and start Compose

From the repository root:

```bash
cp infrastructure/.env.example infrastructure/.env
```

Set `VITE_API_BASE_URL` in `infrastructure/.env` to the public API origin plus
the versioned prefix, for example `https://api.example.com/api/v1`. Replace
the example domains in `infrastructure/Caddyfile` if needed.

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
object storage independently.

## Continue development in Codespaces

The Codespaces post-create setup runs `npm ci` for the backend, admin portal,
and mobile app, generates the Prisma client, and configures ports 3002, 5173,
and 8081 for forwarding.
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

Use a dedicated development database for Codespaces; avoid running mutations
against shared test data you need to preserve.

## Android APK builds

### GitHub Actions

Use **Actions → Build EKUSA Android debug APK → Run workflow** and provide a
public HTTPS URL ending in `/api/v1`. Use the VPS API URL for a persistent test
build; a Codespaces-forwarded URL stops working when that Codespace stops.
Download the `ekusa-debug-apk` artifact and extract `app-debug.apk`. Enable
installation from the source you use on the Android device to install it.

The generated debug APK is for testing and is not a Play Store release.
Play Store distribution should use a signed Android App Bundle (`.aab`) with
signing keys stored as protected GitHub secrets or managed by EAS; never commit
keystores or passwords.

### Build locally

Install Node.js 22, Java 17, Android Studio/Android SDK, then:

```bash
cd mobile
npm ci
EXPO_PUBLIC_API_URL=https://api.example.com/api/v1 \
  CI=1 npx expo prebuild --platform android
cd android
./gradlew --no-daemon assembleDebug
```

The APK is at `mobile/android/app/build/outputs/apk/debug/app-debug.apk`.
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
