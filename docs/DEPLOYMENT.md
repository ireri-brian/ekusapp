# EKUSA deployment

1. Copy `backend/.env.example` to `backend/.env` and set the Supabase PostgreSQL URL.
2. Set long, unique access and refresh JWT secrets.
3. Run `cd backend && npx prisma migrate deploy`.
4. Build and start the API: `docker compose -f infrastructure/docker-compose.yml up -d --build`.
5. Put Nginx in front of `127.0.0.1:3001` and configure TLS.
6. Set `EXPO_PUBLIC_API_URL=https://api.example.com/api/v1` when building the mobile application.

The API does not use Supabase Authentication, Realtime, Edge Functions, or Storage. Database access is server-side through Prisma.
