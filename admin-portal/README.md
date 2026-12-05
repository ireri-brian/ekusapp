# EKUSA Admin Portal

The portal is a React/TypeScript web client for the EKUSA NestJS API. Admin
permissions are enforced by the API using backend-assigned roles; changing
client state cannot grant access.

## Run locally or in Codespaces

1. Start the API and apply its PostgreSQL migrations.
2. Copy `.env.example` to `.env.local`. Leave `VITE_API_BASE_URL` empty for
   local/Codespaces development; Vite proxies `/api` requests to the API on
   port `3002`. For a production build, set it to the deployed API URL ending
   in `/api/v1`.
3. Run:

   ```bash
   npm ci
   npm run dev
   ```

Vite listens on `0.0.0.0:5173`, suitable for Codespaces port forwarding.
The browser uses the Vite proxy, so it does not need to access the API port
directly. Keep the portal and API ports Private for routine testing.

## Implemented functions

- Admin sign-in and live dashboard counts.
- Announcement drafting, editing, pinning, scheduling, publishing and archiving.
- Event create/edit, categories, publish/cancel and registration lists.
- Member verification, suspension and reinstatement.
- Super-admin role assignment.
- Open user/forum report review and moderation.
- Persistent in-app administrative broadcasts.

Access tokens stay in portal memory rather than browser local storage. Push
delivery, full audit-log exploration, and some moderation functions remain
under development.
