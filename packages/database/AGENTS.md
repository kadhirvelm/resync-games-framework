# `packages/database` — Prisma & Postgres

Owns the Postgres schema (`prisma/schema.prisma`), migrations (`prisma/migrations/`), seed scripts, and generated Prisma client.

## Commands

Run database commands through the `resync` CLI so `.env` is loaded consistently:

```bash
bun run resync database db:create-migration   # create migration from schema diff (does not apply)
bun run resync database db:migrate            # apply pending migrations
bun run resync database db:seed               # seed local data
bun run resync database db:studio             # open Prisma Studio
bun run resync database db:validate           # validate schema
bun run resync check-migrations               # CI check: migrations match schema
```

## Rules

- Never hand-edit an existing migration file.
- Never commit generated Prisma client output.
- Backend tests run against the `test` database reset by `bun run resync run-tests backend`.
