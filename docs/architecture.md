# Project architecture

The project is split into independent frontend and backend applications:

- `client/` is the Next.js App Router frontend. Its UI components, hooks, services, shared types, utilities, libraries, and styles live under `client/src/`.
- `server/` is the Node.js and Express API. Source is grouped under `server/src/` by configuration, controllers, routes, services, middleware, models, validators, and utilities.
- `database/migrations/` and `database/seeds/` are reserved for later database work.
- `docs/` contains project documentation.

The dashboard and its 11 module routes are migrated. Deity, Nitya Seva, Donation Type, and Donation booking data use persistent JSON files through the Express API. Nitya Seva records reference deities by ID; Donation bookings reuse shared Sevedar records and snapshot the Donation Type details used for each booking. Donation writes are serialized and idempotent, and token prefixes are generated uniquely while previous prefixes are retained when tokens are reset. No Supabase connection or SQL database schema has been added.
