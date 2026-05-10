# Car Market Booking System

A booking platform for a numbered-cell car market in Uzbekistan. Clients use a mobile app to reserve and pay for parking cells; admins and cashiers use a web panel to manage cells, pricing, refunds, and reports. v1 ships in 4 weeks; scope is intentionally minimal.

## Tech stack

- **Monorepo:** pnpm workspaces, Node 22 LTS (pinned via `.nvmrc`)
- **Backend** (`apps/backend`): Node + Express, TypeScript strict, Prisma, PostgreSQL, zod, jsonwebtoken + bcryptjs, node-cron, expo-server-sdk, pino, vitest
- **Mobile** (`apps/mobile`): Expo SDK (latest), TypeScript, Expo Router, NativeWind, TanStack Query, Zustand, react-hook-form + zod, date-fns, expo-secure-store, expo-notifications
- **Admin** (`apps/admin`): Vue 3 + Vite + TypeScript, Vue Router, Pinia, TanStack Query (Vue), Tailwind, shadcn-vue (Reka UI), TanStack Table (Vue)
- **Shared** (`packages/shared`): zod schemas + derived types + constants
- **Database** (`packages/database`): single Prisma schema and generated client, used by backend and admin

## Folder layout

```
car-market/
├── apps/
│   ├── backend/   # Express API
│   ├── mobile/    # Expo app
│   └── admin/     # Vue admin panel
└── packages/
    ├── database/  # Prisma schema + generated client
    └── shared/    # zod schemas, types, constants
```

Highlights:

- `apps/backend/src/modules/<feature>/` — one folder per domain (auth, booking, cell, group, payment, push, report)
- `packages/database/prisma/schema.prisma` is the single source of truth for the data model
- `packages/shared/src/schemas/` is the single source of truth for request validation

## Common commands

Run from the repo root unless noted.

```sh
pnpm install                # install all workspaces
pnpm -F backend dev         # start API in watch mode
pnpm -F mobile start        # start Expo dev server
pnpm -F admin dev           # start Vite dev server
pnpm -F backend test        # vitest
pnpm -F database migrate:dev    # prisma migrate dev
pnpm -F database migrate:deploy # prisma migrate deploy (CI / prod)
pnpm -F database seed           # seed reference data
pnpm -F database studio         # prisma studio
pnpm -r build                   # build everything
```

## Code conventions

- TypeScript strict mode everywhere; `any` is a code smell.
- Named exports only (no `export default`) except where a framework requires it (Expo Router screens, Vue route components).
- Errors: throw typed `AppError` subclasses in services; one Express error middleware maps them to HTTP responses. Never `res.status(500).send(err.message)` inline.
- Validate every request body and query with a zod schema from `packages/shared`. Controllers receive already-parsed input.
- Prefer `async/await` over `.then()`. Never swallow errors silently.
- Dates are stored and transmitted as ISO 8601 UTC; format to local (Asia/Tashkent) only in the UI.
- Money is stored as integer **tiyin** (1/100 UZS) to avoid float drift.
- User-facing strings are **Uzbek**. Code, comments, commit messages, and this file are English.

## Database

- The schema and migrations live in `packages/database`. Everything else imports the
  Prisma client and types via `import { prisma, ... } from "@car-market/database"`.
  **Never import `@prisma/client` directly** from an app — the singleton in
  `packages/database/src/client.ts` is the only sanctioned entry point.
- Prisma client is generated to `packages/database/generated/client` (gitignored).
  After pulling schema changes, run `pnpm -F @car-market/database generate`.
- Local setup: see `packages/database/README.md`. The dev role needs `CREATEDB`
  (Prisma's `migrate dev` uses a shadow DB). `migrate deploy` in CI/prod does not.
- Money columns (`Group.hourlyRate`, `Booking.amount`) are `BigInt` (tiyin, 1/100
  UZS). The API converts to/from UZS at the boundary; services work in tiyin.
- **Composite index `Booking_cell_window_idx` on `(cellId, startTime, endTime)`
  is non-negotiable** — it backs every availability check. Do not drop it.

### Booking status state machine

Allowed transitions (anything else is a bug):

```
PENDING_PAYMENT ──► PAID                  (payment webhook success)
PENDING_PAYMENT ──► CANCELLED_NO_REFUND   (10-min TTL cron)
PAID            ──► CANCELLATION_PENDING  (client cancels)
PAID            ──► COMPLETED             (cron, endTime < now())
CANCELLATION_PENDING ──► CANCELLED_REFUNDED   (refund webhook success)
CANCELLATION_PENDING stays put on refund failure (admin review).
```

`COMPLETED`, `CANCELLED_REFUNDED`, `CANCELLED_NO_REFUND` are terminal.

## Architectural rules

- **Booking writes go through `BookingService.create` / `extend` / `cancel`.** Never write to the `Booking` table from a controller, a script, or another service.
- **Booking creation/extension uses `pg_advisory_xact_lock(cellId)`** inside a transaction, then checks overlap with `existing.startTime < requested.endTime AND existing.endTime > requested.startTime`. The composite index `(cellId, startTime, endTime)` must exist.
- **Refunds are two-phase.** Cancellation marks `CANCELLATION_PENDING`, calls the provider, and only the provider's webhook flips the row to `CANCELLED_REFUNDED`. Refund failures stay in `CANCELLATION_PENDING` for admin review — never silently flip to refunded.
- **Pending payments expire via the `expirePendingPayments` cron job** (runs every minute, flips rows older than 10 minutes from `PENDING_PAYMENT` to `CANCELLED_NO_REFUND`). Do not implement TTL with `setTimeout`.
- **Push notifications fire only on payment-success webhook**, nowhere else (per v1 scope).
- **Money math** uses integer tiyin throughout; never `parseFloat` a price.
- **Auth:** access token (short, e.g. 15m), refresh token (longer, rotation on use, stored hashed). Mobile keeps both in `expo-secure-store`; admin keeps access in memory + refresh in HttpOnly cookie.

## Things to NEVER do without asking

- Run `prisma migrate deploy` or any DB write against a non-local database.
- Commit `.env`, secrets, signing keys, or service-account JSONs.
- Modify `packages/database/prisma/schema.prisma` — propose the change first.
- Add a new top-level dependency to a workspace without flagging it (size/licence/maintenance matters).
- Change the booking overlap query, the advisory-lock pattern, or the booking state machine — read `apps/backend/src/modules/booking/availability.md` first.
- Bypass the shared zod schemas by hand-writing a request type.
- Add a new booking state, role, or payment provider without discussion.

## Read before working in these areas

- Booking availability and concurrency: `apps/backend/src/modules/booking/availability.md`
- Payment + refund flow: `apps/backend/src/modules/payment/README.md` (added when we scaffold payments)
- Push token registration: `apps/backend/src/modules/push/README.md` (added with push)

## Out of scope for v1

Camera/device entry-exit, YOLO car-type verification, overstay charges, multi-language, multi-market, reminder notifications, receipt PDFs, in-app support, visual cell map, queue visibility, VIP booking, SMS OTP, cashier mobile app. Don't build any of these without an explicit request.
