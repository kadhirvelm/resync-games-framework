# Resync Game Framework

Bun + TypeScript monorepo for building 2D and 3D games alongside the Blueprint Workshop asset-generation studio.

Use **Bun** for all package management and scripts. Never use `npm`, `pnpm`, `yarn`, or `npx`.

## Package map & dependency direction

| Package             | Role                                                                                               | Depends on        |
| ------------------- | -------------------------------------------------------------------------------------------------- | ----------------- |
| `packages/api`      | Shared service contracts, WebSocket schemas, pure shared game rules (`@resync-game-framework/api`) | —                 |
| `packages/database` | Prisma schema, migrations, generated client                                                        | —                 |
| `packages/backend`  | NestJS API, WebSockets, BullMQ asset queue, Mastra agents, ProductNow OAuth/Lore                   | `api`, `database` |
| `packages/frontend` | Next.js 16 + React 19 game library, game experiences, Blueprint Workshop UI                        | `api`             |
| `resync-cli`        | Local dev CLI (`bun run resync <command>`)                                                         | —                 |

Import shared contracts from `@resync-game-framework/api` — never by relative path across packages.

## Common commands

```bash
./scripts/bootstrap.sh          # first-time setup (Bun, Docker, mkcert, .env, build)
bun run dev                     # start Postgres, Redis, backend (8080), frontend (3000) over HTTPS
bun run play                    # share an optimized production build for multiplayer via ngrok
bun run build                   # build all packages
bun run check                   # typecheck all packages
bun run test                    # run tests across packages
bun run lint                    # Biome + Stylelint checks
bun run lint:fix                # auto-fix Biome + Stylelint issues across root and all packages
bun run resync database db:migrate
bun run resync run-tests <frontend|backend|all> [file...]
```

Local URLs: Game Library `https://localhost:3000` · Blueprint Workshop `https://localhost:3000/assets` · Backend `https://localhost:8080` · Cert `.certs/localhost.pem`.

## Where to read next (routing table)

Read the nearest `AGENTS.md` before editing files in that area:

- **Packages**
  - Shared contracts & WebSockets: `packages/api/AGENTS.md`
  - Backend (NestJS, BullMQ, Redis, GameRoom, ProductNow): `packages/backend/AGENTS.md`
  - Frontend (Next.js App Router, services, multiplayer): `packages/frontend/AGENTS.md`
  - Database (Prisma & migrations): `packages/database/AGENTS.md`
  - Local CLI & Docker Compose tools: `resync-cli/AGENTS.md`
- **Blueprint Workshop & Asset Generation**
  - Agent asset-generation API & adding asset classes: `packages/backend/src/asset-classes/AGENTS.md`
  - Mastra agents & shared tool registry: `packages/backend/src/mastra/AGENTS.md`
  - Blueprint Workshop UI & asset registry: `packages/frontend/src/components/assets/AGENTS.md`
- **Games (strictly isolated from each other)**
  - Towers of Coreborn (`towers-of-coreborn`): `packages/frontend/src/components/tower/AGENTS.md`
  - Descent (`descent`): `packages/frontend/src/components/descent/AGENTS.md`
  - Crossword Crypt (`crossword-crypt`): `packages/frontend/src/components/crossword-crypt/AGENTS.md`
  - The Wanderers (`the-wanderers`): `packages/frontend/src/components/the-wanderers/AGENTS.md`
  - 3D Sandbox (`three-d-sandbox`): `packages/frontend/src/components/babylonGame/AGENTS.md`

## Universal boundaries & invariants

- **Game isolation**: Games must not import from one another. Shared game-shell code lives in `packages/frontend/src/components/game-experiences/`, multiplayer rooms live in `packages/backend/src/game-room/` and `packages/frontend/src/services/multiplayer/`, and shared contracts live in `packages/api/`.
- **Blueprint Workshop for agents**: Never add game-specific asset-generation scripts. Discover supported classes via `GET https://localhost:8080/agent/assets/generations`, submit jobs via `POST /agent/assets/generations`, and poll `statusUrl` (`--cacert .certs/localhost.pem`). See `packages/backend/src/asset-classes/AGENTS.md`.
- **Drawing inspiration belongs in the Workshop**: Whenever you generate concept/inspiration sketches (e.g. via `generate_image`), always publish each image into Blueprint Workshop's **Inspiration** tab by writing `packages/backend/src/public/static-images/inspiration-<game>-<slug>/image.webp` and `manifest.json` (with `prompt` prefixed by `[inspiration]` and naming the game for `assetGameTags.ts` badging). Never leave inspiration sketches only in `~/.pi/agent/generated-images/`. See `packages/backend/src/asset-classes/AGENTS.md`.
- **Never commit generated artifacts**: Do not commit `dist`, `.next`, `.turbo`, generated Prisma clients, credentials, or runtime-generated GLBs, images, or audio under `packages/backend/src/public/`.
- **Service errors**: Shared service callers return `ServiceError` values rather than throwing; check `isServiceError(result)` before using a response.
- **Database migrations**: Never hand-edit an existing migration. Generate migrations via `bun run resync database db:create-migration`.

## Code standards

- Always run `bun run lint:fix` to fix formatting and auto-fixable lint issues deterministically instead of editing them manually.
- Prefer clear, descriptive names, guard clauses, and early returns; avoid nested `if` statements.
- Never use nested ternaries.
- Extract reusable or non-trivial logic into small, tested utilities.
- Document every added function, method, and React component with concise JSDoc (parameters and return behavior).
- Keep React components focused; keep game rules out of Phaser, Babylon.js, and React screens.
- Place tests in a sibling `__tests__` directory (`*.test.ts` for utilities, `*.spec.ts` for Nest services).

## GitHub Actions & CI

`.github/workflows/ci.yml` runs `bun run lint`, `bun run check`, and `bun run test`.

- Bind free-text expressions to environment variables before using them in shell scripts; never interpolate directly into `run`.
- Start multi-command shell blocks with `set -euo pipefail`, quote variables, and validate external inputs early.
- Require full 40-character commit SHAs for image/deployment lookups, use least-privilege permissions, and set `continue-on-error: true` on notification steps.

## Keeping instructions accurate

Update the nearest `AGENTS.md` in the same change whenever commands, paths, or module boundaries change. Verify paths and game isolation with:

```bash
bun test scripts/__tests__/agentRouting.test.ts
```

When documentation and existing code disagree, follow the conventions in the existing code and call out the mismatch in your final summary.
