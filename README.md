# BIOVAULT

BIOVAULT website foundation. Module A is in progress; the current preview contains
the responsive header and a scroll-driven microscopic-to-culture hero only.
Remaining homepage sections are pending owner review of the hero.

## Requirements

- Node.js 20.19+ (Node.js 22 LTS recommended)
- npm

## Frontend

```powershell
cd client
npm install
Copy-Item .env.example .env
npm run dev
```

Vite runs at `http://localhost:5173` by default.

## Backend

In another terminal:

```powershell
cd server
npm install
Copy-Item .env.example .env
npm run dev
```

The API runs at `http://localhost:5000` by default. Its root URL returns a
service status message; check the health endpoint at
`http://localhost:5000/api/health`.

The frontend API base URL is configured with `VITE_API_BASE_URL` in `client/.env`.
The backend uses `PORT`, `CLIENT_ORIGIN`, and `NODE_ENV` in `server/.env`.
Frontend environment variables are public at build time; never put secrets in them.

## Module 0 scope

Module 0 established the app shells, shared brand style tokens, API client,
Express security middleware, and health endpoint. The current Module A preview
adds the responsive header and procedural microscopic hero; it does not yet
include the remaining homepage sections, database models, authentication,
business APIs, WhatsApp integration, or production deployment configuration.
