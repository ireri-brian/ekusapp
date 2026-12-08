# EKUSA

EKUSA is an Expo mobile app, a NestJS API, a React admin portal, and a
standalone React information/download website. Local development in
Codespaces can continue independently while the API, portal, and website run
on a VPS.

## VPS deployment

The VPS stack uses Docker Compose and Caddy for HTTPS and routing to the API,
admin portal, and public website. Provide a PostgreSQL database (managed
PostgreSQL or one hosted separately) and separately configured S3-compatible
storage buckets; neither is exposed by this Compose stack.

1. Point the API, admin, and public website DNS records at the VPS. Install
Docker Engine and the Docker Compose plugin. Allow inbound TCP
   ports 80 and 443 (and UDP 443 if you want HTTP/3).
2. Clone this repository on the VPS and create `backend/.env` from
   `backend/.env.example`. Set production values for `DATABASE_URL`,
   `JWT_ACCESS_SECRET` (at least 32 random characters), `CORS_ORIGIN`,
   `NODE_ENV=production`, and all `S3_*` settings. Keep secrets out of Git.
3. Before the first deploy, back up the target database and check migration
   status from `backend/` with `npm ci && npx prisma migrate status`. The first
   migration creates the base schema. Do not run this deployment against a
   database that already has tables unless its migration history has been
   reviewed.
4. Update the two site names in `infrastructure/Caddyfile` if you use
   different domains. Caddy will obtain and renew HTTPS certificates
   automatically after DNS points to the VPS and ports 80/443 are reachable.
5. From the repository root, configure the admin portal's public API URL and
   the public APK URL (the release bucket's stable object URL), then start
   the stack:

   ```bash
   cp infrastructure/.env.example infrastructure/.env
   # Set VITE_API_BASE_URL and VITE_ANDROID_APK_URL in infrastructure/.env
   docker compose --env-file infrastructure/.env \
     -f infrastructure/docker-compose.yml up -d --build
   ```

   On startup, the API runs `prisma migrate deploy` before serving requests.
   Migration files are in `backend/prisma/migrations/`; they are versioned
   with the code. Review and test new migrations against a staging database
   and take a backup before deploying them.
6. Create the first super-admin using the temporary `INITIAL_ADMIN_*` values
   in `backend/.env`:

   ```bash
   docker compose --env-file infrastructure/.env \
     -f infrastructure/docker-compose.yml run --rm api npm run admin:seed
   ```

   Remove `INITIAL_ADMIN_PASSWORD` from `backend/.env` after the seed succeeds.
   Verify `https://api.example.com/api/v1/health`, sign in at the configured
   admin domain, and visit the public website domain.

The public website is a static Vite/React build and makes no API requests.
Admin APK uploads use a separate public-read release bucket; see
[docs/DEPLOYMENT.md](docs/DEPLOYMENT.md#android-release-downloads) for the
required release-storage settings and upload steps.

The stack publishes TCP ports 80 and 443, plus UDP 443 for optional HTTP/3.
Back up PostgreSQL and the private object-storage bucket separately. Preserve
the `caddy_data` Docker volume so certificate state survives container
updates. For updates, pull the desired commit on the VPS and rerun the
`docker compose ... up -d --build` command above. Codespaces changes do not
affect the VPS until you deploy them.

See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) for detailed setup, migration
cautions, Codespaces instructions, and mobile build options.

## License

EKUSA's original code and materials in this repository are proprietary and
all rights are reserved; no reuse or redistribution is permitted without
written permission. See [LICENSE](LICENSE). Third-party dependencies and
components remain under their own licenses; for example,
[mobile/LICENSE](mobile/LICENSE) contains Expo's MIT license.

## Build a test APK with GitHub Actions

Push the repository to GitHub, then open **Actions → Build EKUSA Android
debug APK → Run workflow**. Enter the public HTTPS API base URL, ending in
`/api/v1` (for example `https://api.example.com/api/v1`). Download and extract
the `ekusa-debug-apk` artifact, then install `app-debug.apk` on an Android
device. This debug APK is for testing, not Play Store distribution.

## Apple / iOS builds

An iOS simulator or signed iPhone build cannot be produced on this Linux VPS.
Use a Mac with Xcode, or configure Expo Application Services (EAS) with an
Expo project, iOS bundle identifier, Apple Developer account, and signing
credentials. See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md#ios-builds) before
setting up an iOS GitHub workflow.
