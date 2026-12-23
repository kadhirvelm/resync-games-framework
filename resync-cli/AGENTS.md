# `resync-cli` — Local Dev CLI & Tooling

Builds the `resync` command invoked across the repo via `bun run resync <command>`.

## Commands

| Command                                               | What it does                                                                                                                                                            |
| ----------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `resync dev`                                          | Checks `.certs/`, starts Docker Compose, syncs `.env`, regenerates Prisma client, runs migrations, opens browser, runs Turbo `dev`. (`bun run dev` calls this.)         |
| `resync dev --reset`                                  | Same, after removing Compose containers and volumes (wipes local data).                                                                                                 |
| `resync dev --network`                                | Same, publishing frontend/backend via ngrok (`NGROK_DOMAIN_SUFFIX` or `NGROK_FRONTEND_DOMAIN` + `NGROK_BACKEND_DOMAIN`). Required locally for ProductNow OAuth.         |
| `resync play`                                         | Shares a production build via ngrok for playing with friends: smaller downloads and no live reload, so code edits never interrupt players. Rerun it to publish changes. |
| `resync open`                                         | Opens `FRONTEND_URL` in the browser.                                                                                                                                    |
| `resync ensure-env` / `resync load-env`               | Adds missing `.env` defaults without overwriting / loads `.env` into process env.                                                                                       |
| `resync database <script>`                            | Runs a `packages/database` script with `.env` loaded.                                                                                                                   |
| `resync check-migrations`                             | Verifies migrations match Prisma schema (used in CI).                                                                                                                   |
| `resync run-tests <frontend\|backend\|all> [args...]` | Resets the `test` DB for backend runs, then runs `bun test`.                                                                                                            |
| `resync cd <package>`                                 | Prints path to `packages/<package>`, `resync-cli`, or `root`.                                                                                                           |

## Rebuilding the CLI

After changing code in `resync-cli/`, rebuild it with:

```bash
bun run --cwd resync-cli build
```

Use `./scripts/reset-cli.sh` to reinstall and rebuild from scratch if dependencies drift.

## Docker Compose tools

Started by `bun run dev` alongside Postgres (`5432`) and Redis (`6379`):

- **Gatus** (`http://localhost:8088`) — service health checks (`gatus/config.yaml`)
- **OpenObserve** (`http://localhost:5080`) — container logs (`docker` stream; requires `dev.resync-game-framework.logs: "true"` label; backend/frontend logs print in the `bun run dev` terminal)
- **Redis Insight** (`http://localhost:5540`) & **Redis Commander** (`http://localhost:8081`)
- **pgweb** (`http://localhost:2000`) — Postgres browser
