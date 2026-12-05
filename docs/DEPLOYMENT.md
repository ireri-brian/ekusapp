# EKUSA setup and deployment

The API and admin portal live in this repository. The student mobile app is a
separate Android APK. This guide covers current development and the intended
Ubuntu VPS deployment.

## Run the API and portal in Codespaces

### Configure the database and secrets

Create `backend/.env` from `backend/.env.example` if you do not already have
one. Set `DATABASE_URL` to the Supabase **Session pooler** connection string
for this project. In Codespaces, the direct database hostname can resolve only
to IPv6, which may be unreachable from the workspace. Use the Session pooler
host and port shown by Supabase, with the pooler username (usually
`postgres.<project-ref>`), database `postgres`, and SSL required. Do not use
the Transaction pooler on port `6543` for Prisma migrations.

Set `JWT_ACCESS_SECRET` to a new random value (at least 32 characters). Keep
these values in the ignored `.env` file; never commit them. URL-encode special
characters in the database password when placing it in the connection URL.

Apply the versioned schema using Prisma:

```bash
cd backend
npm ci
npx prisma migrate deploy
npx prisma generate
npm run build
```

`backend/prisma/schema.sql` is a readable SQL copy of the Prisma schema. Do
not paste it into a database and also run the initial migration; choose one
setup method. For an empty database, Prisma migrations are the preferred
method because they record migration history.

### Create the first super administrator

Set these temporary values in `backend/.env`:

- `INITIAL_ADMIN_EMAIL`
- `INITIAL_ADMIN_USERNAME`
- `INITIAL_ADMIN_PASSWORD` (at least 16 characters, unique)
- `INITIAL_ADMIN_NAME`

Then run:

```bash
npm run admin:seed
```

This command creates or updates the initial verified super-admin and hashes
the password with Argon2id. Remove `INITIAL_ADMIN_PASSWORD` from the
environment after seeding. Never share credentials in chat.

### Start the services

In the Codespaces terminal:

```bash
npm run start:dev
```

Forward port `3001` in the VS Code **Ports** tab. In a second terminal:

```bash
cd ../admin-portal
cp .env.example .env.local
npm ci
npm run dev
```

Forward port `5173` and open the forwarded portal URL in the Codespaces
browser. Leave `VITE_API_BASE_URL` empty in `admin-portal/.env.local`: Vite
proxies the portal's `/api` requests to the local API port, so the browser
doesn't need to call `localhost:3001` or access the API port directly.

Sign in using the seeded super-admin account. Both ports should normally stay
**Private** in Codespaces. The API health check is at
`/api/v1/health`; Swagger is at `/docs`.

### Preview the student app in a Codespaces browser

The same React Native UI can run as a web preview without building or
installing an APK. The preview serves the static Expo web export through Vite,
which proxies `/api` requests privately to the local API:

1. In `mobile/.env.local`, set `EXPO_PUBLIC_API_URL=/api/v1`.
2. From `mobile`, export the web bundle:

   ```bash
   npx expo export --platform web
   ```

3. From `admin-portal`, start the preview server:

   ```bash
   npm run preview:mobile
   ```

4. Forward port `8081` and open the preview.

The browser session keeps tokens in memory only because browser builds do not
use native SecureStore; refreshing the page signs the preview out. Native APK
builds store session tokens with SecureStore.

### Offline reading and background refresh

The mobile app persists successful reads for the signed-in session. This
includes the home feed, announcements, events, forum feeds, the inbox, and
message history. Messages in a thread are cached after the thread is opened;
native background refresh also fetches recent messages for conversations in
the inbox. Native cache data is stored in SQLCipher-encrypted SQLite, with
its key in SecureStore. Signing out clears that session's cached content.

The app also refreshes this content when opened, returned to the foreground,
or when network connectivity returns while the app is running. On Android and
iOS, Expo BackgroundTask schedules additional network refreshes with a
60-minute minimum interval. This is best effort, not a deadline: Android
WorkManager and iOS decide when conditions allow a task to run, and force
quitting or device power/network restrictions can delay or prevent it. Sending
messages and other changes still requires a network connection; offline sends
are not queued.

The browser preview persists cached reads in IndexedDB and can show them while
the signed-in page remains open offline. Browser builds do not run native
background tasks, and browser preview sign-in is memory-only, so reloading or
closing the page signs out and prevents offline access until signing in again.

Because SQLite encryption and background tasks require native configuration,
create a fresh APK after pulling these changes; an APK built from an earlier
revision will not include them.

## Build the Android debug APK

The mobile app now includes account registration, password sign-in, persistent
native refresh sessions, offline content caching, best-effort background
refresh, and a profile loaded from the API. New registrations are automatically
verified and can sign in immediately. Administrators can still suspend
existing accounts.

1. Push the repository to GitHub.
2. Open **Actions → Build EKUSA Android debug APK → Run workflow**.
3. Supply the HTTPS forwarded API URL ending with `/api/v1`.
4. Download the `ekusa-debug-apk` artifact and extract `app-debug.apk`.
5. Install it on an Android device.

The Codespace must stay running while the phone uses its API. A phone outside
the authenticated Codespaces session may require making the forwarded API
port Public. That is not recommended for routine testing; the API currently
does not have all production security and platform features complete. Never
use real student personal data in this build.

## Deploy to the Ubuntu VPS

### Prepare DNS and TLS

Create DNS `A` records for `api.example.com` and `admin.example.com` pointing
to the VPS. Install Docker Engine, the Docker Compose plugin, and Certbot on
the VPS. Replace the example domains in `infrastructure/nginx.conf`.

Before starting the Compose stack, obtain one certificate containing both
names:

```bash
sudo certbot certonly --standalone \
  --cert-name api.example.com \
  -d api.example.com -d admin.example.com
```

The Nginx configuration expects that certificate at
`/etc/letsencrypt/live/api.example.com/`.

### Configure and start

1. Set `backend/.env` on the VPS with the production Supabase PostgreSQL URL,
   a unique `JWT_ACCESS_SECRET`, `CORS_ORIGIN=https://admin.example.com`, and
   the five S3 values shown in `backend/.env.example`. The bucket can remain
   private: the API stores uploaded images and serves them through stable
   `/api/v1/media/...` URLs.
   Add no secrets to Git.
2. Copy `infrastructure/.env.example` to `infrastructure/.env`; set
   `VITE_API_BASE_URL=https://api.example.com/api/v1`.
3. Start the stack from the repository root:

   ```bash
   docker compose --env-file infrastructure/.env -f infrastructure/docker-compose.yml up -d --build
   ```

   The API container runs `prisma migrate deploy` before it starts. Compose
   health-checks the API and restarts services automatically.
4. Seed the first admin once:

   ```bash
   docker compose --env-file infrastructure/.env -f infrastructure/docker-compose.yml \
     run --rm api npm run admin:seed
   ```

   Ensure the `INITIAL_ADMIN_*` values are set in `backend/.env`, then remove
   the password from that environment when seed completes.
5. Verify `https://api.example.com/api/v1/health` and sign in at
   `https://admin.example.com`.

Renew the Certbot certificate using the normal host Certbot timer. For
standalone HTTP-01 renewal, stop the Nginx container before renewal and start
it again afterward so Certbot can bind port 80. Back up Supabase PostgreSQL
and S3-compatible object storage independently; neither is stored in this
Compose stack.

## Current implementation status

The schema, initial migration, account/session foundation, role-protected
admin publishing endpoints, portal, scheduled announcement publishing,
database-backed feeds, event registration, forum posting and replies, messaging,
private S3-compatible image storage for member avatars and announcement images,
and offline content caching are present.

This is not yet a production-complete system. Automatic registration means
anyone who can reach the public API can create a verified student account;
apply additional registration controls before a public launch. Profile editing
and account settings, remaining Connect and messaging features, push delivery,
branding/logo setup, deeper moderation, and end-to-end production tests are
still required. SecureStore protects native app tokens and the SQLCipher key;
web preview sessions are memory-only and are cleared when the page reloads.
Native background refresh is best effort and is not supported by the browser
preview. Do not treat demo screens or the current Codespaces API as ready for
real student use.
