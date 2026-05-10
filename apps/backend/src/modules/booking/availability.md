# Booking availability and concurrency

This document is the source of truth for how booking writes work. Read it before
changing anything in `booking.service.ts`, the Prisma `Booking` model, or the
booking-related indexes.

## Invariants

1. A `Cell` is occupied by at most one non-cancelled booking for any given instant.
2. Concurrent attempts to book the same cell at overlapping times must produce
   exactly one success; the loser sees a `CellUnavailable` error.
3. A booking row exists in only one of these states at a time:
   `PENDING_PAYMENT`, `PAID`, `CANCELLATION_PENDING`, `CANCELLED_REFUNDED`,
   `CANCELLED_NO_REFUND`, `COMPLETED`.

## Overlap predicate

Two intervals `[a.start, a.end)` and `[b.start, b.end)` overlap iff:

```
a.start < b.end AND a.end > b.start
```

Note the strict inequalities: a booking ending exactly when another begins does
**not** overlap. Encode this exactly; do not reformulate.

## Concurrency strategy: pg_advisory_xact_lock

Every booking write (`create` / `extend`) opens a transaction and acquires a
Postgres advisory lock keyed by `cellId` before checking availability:

```ts
await tx.$executeRaw`SELECT pg_advisory_xact_lock(${cellId})`;
// re-fetch overlapping bookings inside the same tx
// if none -> insert; otherwise throw CellUnavailable
```

`pg_advisory_xact_lock` is held until the transaction ends; no manual unlock.
Only writes for the same `cellId` serialise; different cells run in parallel.

Why not Serializable isolation: under contention Postgres aborts with `40001`
and the app must retry. Advisory locks give predictable latency and a simpler
mental model. Why not `SELECT ... FOR UPDATE` on the cell row: same effect, but
ties the lock to a row in the `Cell` table — advisory locks are decoupled from
schema and survive cell-row edits.

## Required index

```prisma
@@index([cellId, startTime, endTime], name: "Booking_cell_window_idx")
```

The overlap query filters by `cellId` and a half-open time window; this index
keeps it sargable. Do not drop this index without measuring.

## States that block a cell

When checking overlap, count only bookings in states that occupy the cell:
`PENDING_PAYMENT`, `PAID`, `CANCELLATION_PENDING`. Cancelled / completed states
are ignored.

## Pending-payment TTL

A booking starts as `PENDING_PAYMENT` and immediately blocks the cell. The
`expirePendingPayments` cron (`apps/backend/src/jobs/`) runs every minute and
flips any `PENDING_PAYMENT` row older than `PENDING_PAYMENT_TTL_MINUTES` to
`CANCELLED_NO_REFUND`. The TTL frees the cell without a separate write.

Never implement this TTL with `setTimeout` — process restarts would lose timers.

## Extend booking

Extending an active (`PAID`) booking is the same overlap check applied to the
new (longer) end time, run inside the same advisory-locked transaction. The
extension only writes to the existing row; it never creates a second booking.

## Refund flow

See `apps/backend/src/modules/payment/README.md` (added when payments are
scaffolded). Cancellation is two-phase: mark `CANCELLATION_PENDING`, call the
provider, flip to `CANCELLED_REFUNDED` only on webhook confirmation.
