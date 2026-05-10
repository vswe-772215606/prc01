# @car-market/database

Single source of truth for the schema and Prisma client. Imported by the backend
(and eventually the admin) via `import { prisma, ... } from "@car-market/database"`.
**Never import `@prisma/client` directly from an app.**

## Layout

```
prisma/
  schema.prisma           # the schema (do not edit without review)
  migrations/             # one folder per migration, committed
  seed.ts                 # idempotent dev seed (1 market, 3 groups, 30 cells, 2 clients)
src/
  client.ts               # PrismaClient singleton (globalThis-guarded)
  index.ts                # re-exports prisma + generated types/enums
generated/client/         # GITIGNORED. Run `pnpm generate` after pulling.
.env                      # GITIGNORED. Local DATABASE_URL only.
```

## First-time local setup

1. **Install Postgres** (server already running on `127.0.0.1:5432`).
2. **Create the role and database:**

   ```sh
   sudo -u postgres psql <<'SQL'
   CREATE USER car_market WITH PASSWORD 'car_market_dev';
   CREATE DATABASE car_market_dev OWNER car_market;
   GRANT ALL PRIVILEGES ON DATABASE car_market_dev TO car_market;
   ALTER USER car_market CREATEDB;   -- needed for Prisma's shadow DB during `migrate dev`
   SQL
   ```

3. **Create `packages/database/.env`** (gitignored):

   ```env
   DATABASE_URL="postgresql://car_market:car_market_dev@127.0.0.1:5432/car_market_dev?schema=public"
   ```

4. **Apply migrations and generate the client:**

   ```sh
   pnpm -F @car-market/database migrate:dev      # applies all migrations + regenerates client
   ```

5. **Seed:**

   ```sh
   pnpm -F @car-market/database seed             # safe to run repeatedly
   ```

## Common commands

Run from the repo root.

```sh
pnpm -F @car-market/database generate           # regenerate client (after pulling schema changes)
pnpm -F @car-market/database migrate:dev        # create/apply a new migration in dev
pnpm -F @car-market/database migrate:dev --name <slug>   # name the new migration
pnpm -F @car-market/database migrate:deploy     # CI / production: apply pending migrations only
pnpm -F @car-market/database studio             # open Prisma Studio
pnpm -F @car-market/database seed               # run the dev seed
```

## Schema rules

- **Money is `BigInt` (tiyin, 1/100 UZS).** Never `parseFloat`. The API serialises
  to a numeric string at the response boundary.
- **The composite index `Booking_cell_window_idx` on `(cellId, startTime, endTime)`
  is non-negotiable.** It backs every availability check in the booking service.
  See `apps/backend/src/modules/booking/availability.md`.
- **Booking status state machine:**
  - `PENDING_PAYMENT` → `PAID` (payment webhook success)
  - `PENDING_PAYMENT` → `CANCELLED_NO_REFUND` (10-min TTL cron)
  - `PAID` → `CANCELLATION_PENDING` (client cancels, refund call queued)
  - `PAID` → `COMPLETED` (cron, when `endTime < now()`)
  - `CANCELLATION_PENDING` → `CANCELLED_REFUNDED` (refund webhook success)
  - `CANCELLATION_PENDING` stays put on refund failure — admin reviews.

## Test seed credentials

```
+998901111111 / test1234   (Test Client 1, plate 01A111AA, sedan)
+998902222222 / test1234   (Test Client 2, plate 01B222BB, SUV)
```

These exist only in dev seed data. Don't reuse in prod.
