# car-market

Car market booking system (Uzbekistan). Monorepo containing:

- `apps/backend` — Express + TypeScript API
- `apps/mobile` — Expo + React Native client app
- `apps/admin` — Vue 3 + Vite admin/cashier panel
- `packages/database` — Prisma schema and client
- `packages/shared` — zod schemas, types, constants shared across apps

See [CLAUDE.md](./CLAUDE.md) for full project context, conventions, and architectural rules.

## Prerequisites

- Node 22 LTS (use `nvm use` — see `.nvmrc`)
- pnpm 9+
- PostgreSQL 14+ running locally (or via Docker)

## Getting started

```sh
nvm use
pnpm install
cp .env.example .env
# fill in DATABASE_URL and secrets
```

Each app is scaffolded in its own setup step. See CLAUDE.md.
