# Sri Mariyamma Temple ERP

Independent Next.js frontend and Express API for Sri Mariyamma Temple, Urwa, Mangaluru.

## Run the frontend

```sh
cd client
npm install
npm run dev
```

The dashboard is available at `/dashboard`. The root route redirects there. The nine module routes are `/nitya-seva`, `/shashwat-seva`, `/donation`, `/member-master`, `/miscellaneous-receipts`, `/coupons`, `/reports`, `/settings`, and `/hall-booking`. The Reports menu links to Coupons Report at `/reports/coupons`.

## Run the API

```sh
cd server
npm install
npm run dev
```

The API requires MySQL connection settings, a `SESSION_SECRET` of at least 32 bytes, and `FIELD_ENCRYPTION_KEY_VERSION`. On Windows, provide `FIELD_ENCRYPTION_KEY`; on Linux, provide `FIELD_ENCRYPTION_KEY_FILE` as an absolute path to a key file outside the repository, readable only by the service account (for example, permissions `600`). The server refuses to start if the key is missing or invalid. Both API and Next.js listeners bind to `127.0.0.1` for use behind a local reverse proxy.

`GET /health` and `GET /api/health` verify MySQL connectivity and return `503` when it is unavailable. Production frontend requests default to the same-origin `/api`; set `NEXT_PUBLIC_API_BASE_URL` only when the API is intentionally hosted elsewhere. The donation, miscellaneous receipt, sales, coupon transaction, hall booking, Nitya Seva booking, and Shashwatha Seva booking list endpoints accept `?page=1&pageSize=50` (maximum page size 100) and include full-result count metadata; requests without pagination parameters keep the existing response shape so current reports and their totals are unchanged.

## Verify

Run `npm run build` in both `client/` and `server/`. Run `npm run lint` in `client/`.

Most other Settings masters and operational modules are intentionally deferred until their reference details are provided. Authentication and staff records are not configured, so Coupons Report leaves staff filtering unavailable and displays existing transactions as Unassigned. Coupon transactions do not store a deity field, so the report displays Deity Name as Not recorded rather than inferring it from a coupon group. Supabase is not configured.

Nitya Seva token counters are stored by Nitya Seva master ID in `server/data/nitya-seva-token-counters.json`. An Admin with Settings access can reset one counter with `POST /api/nitya-sevas/:id/reset-token`; this does not change issued receipt tokens. Tokens are reserved before the booking file is written, so a failed booking save may leave a gap, and cancelled bookings keep their issued tokens.

See [docs/architecture.md](./docs/architecture.md) for the folder structure.

For Ubuntu VPS setup and recovery, see [DEPLOY.md](./DEPLOY.md) and [RESTORE.md](./RESTORE.md).
