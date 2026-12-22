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

The Express API exposes `GET /health`, deity management under `/api/deities`, Nitya Seva management under `/api/nitya-sevas`, Donation Type management under `/api/donation-types`, donation bookings under `/api/donation-bookings`, coupon management under `/api/coupons`, administrator-created coupon groups under `/api/coupon-groups`, and coupon sales transactions under `/api/coupon-transactions`. Master and transaction records are stored in local JSON files under `server/data/` until database integration is specified; no master or transaction data is seeded. Donation bookings reuse the shared Sevedar records and snapshot the selected Donation Type master details into each transaction; totals and payment balances are calculated by the API, writes are serialized, and request keys prevent duplicate submissions. Donation transactions are saved in `server/data/donation-transactions.json`. Deity and Donation Type names are Unicode-safe and duplicate names are rejected. Donation Type records receive unique generated token prefixes; resetting prefixes preserves earlier prefixes and does not modify transaction references. Deletion is blocked when donation transactions reference a Donation Type. Nitya Seva records store the selected deity ID, validate it against Deity Master, and prevent deletion of a deity while Nitya Seva records reference it. Cancel a bill with `POST /api/coupon-transactions/:transactionId/cancel`; cancellation marks the transaction `CANCELLED` without deleting it. Legacy transactions without a status are treated as `ACTIVE`. Coupons Report reads the existing transaction and coupon APIs.

## Verify

Run `npm run build` in both `client/` and `server/`. Run `npm run lint` in `client/`.

Most other Settings masters and operational modules are intentionally deferred until their reference details are provided. Authentication and staff records are not configured, so Coupons Report leaves staff filtering unavailable and displays existing transactions as Unassigned. Coupon transactions do not store a deity field, so the report displays Deity Name as Not recorded rather than inferring it from a coupon group. Supabase is not configured.

Nitya Seva token counters are stored by Nitya Seva master ID in `server/data/nitya-seva-token-counters.json`. An Admin with Settings access can reset one counter with `POST /api/nitya-sevas/:id/reset-token`; this does not change issued receipt tokens. Tokens are reserved before the booking file is written, so a failed booking save may leave a gap, and cancelled bookings keep their issued tokens.

See [docs/architecture.md](./docs/architecture.md) for the folder structure.
