# `packages/backend` — NestJS API, WebSockets & Workers

NestJS backend serving game APIs, Socket.IO multiplayer rooms, BullMQ asset-generation workers, Mastra AI agents, and ProductNow OAuth/Lore.

## Commands

```bash
bun run check                   # typecheck backend
bun run lint:fix                # apply Biome fixes
bun run worker                  # run headless asset-generation worker (no HTTP server)
bun run test:coverage           # backend tests with coverage
bun run resync run-tests backend [path/to/file.test.ts]
```

Debugger listens on `localhost:9229` during `bun run dev`.

## Architecture & subsystem routing

- Entry point: `src/runtimes/main.ts` · Root module: `src/app.module.ts`
- Configuration: `src/configuration/` — always read env values through `ConfigurationService` outside startup/configuration code.
- Database & Redis: `src/database/` (`PrismaService`; use transactions for multi-step writes) and `src/infra/redis/`.
- **Asset generation & Blueprint Workshop**: `src/asset-classes/AGENTS.md`
- **Source drawings & Wanderers content releases**: `src/source-assets/` (private original storage via `src/library/privateAssetsRoot.ts` + non-destructive `sharp` renditions under `/static/source-renditions/`) and `src/wanderers-content/` (draft/validate/approve/publish/rollback release lifecycle).
- **Wanderers progression**: `src/wanderers-progression/` — persistent Haven Town (`"home"`) vs. Wilds (`"wilds"`) zone, meta flags/counters, and active run bookmarking keyed by the `resync_player` cookie (`WanderersProgression` table).
- **Mastra agents & tools**: `src/mastra/AGENTS.md`
- **Multiplayer rooms (`src/game-room/`)**: `GameRoomGateway` and `GameRoomStore` own room codes, membership, capacity, host transfer, disconnect cleanup (explicit final leave deletes room; unexpected final disconnect retains 60s), Redis persistence, and revision-checked state updates. A private `resumeToken` lets a client reclaim its seat before the server notices the old socket died; never expose it in public rooms or member records. Wanderers `coop-wilds` frames must be relayed before any Redis write, and `transferHost` replaces a host that stops sending world state for 5s. For game-specific server-authoritative commands, add the event/ack to `packages/api/src/websockets/`, handle it with `@getSocketDecorator`, mutate through a Redis-locked store, and broadcast via `getServerEmitter(roomId)`.
- **Game backend modules (keep isolated)**:
  - `src/descent/` — Descent co-op campaign/match gateway & store
  - `src/crossword-crypt/` — Crossword Crypt server-authoritative gateway & store (private slices stay server-side)
  - `src/dungeon/` & `src/player/` — Towers of Coreborn dungeon packages, anonymous `resync_player` cookie, cultivators (`CultivatorPainter`), and saved climbs

## BullMQ generation queue (`src/generation-queue/`)

- API processes enqueue jobs (and may wait for synchronous responses); worker processes execute registered handlers (`bun run worker`).
- Set `ASSET_GENERATION_WORKER_ENABLED=false` on API-only replicas. Tune concurrency with `ASSET_GENERATION_WORKER_CONCURRENCY` and `ASSET_GENERATION_GLOBAL_CONCURRENCY`.
- All replicas in an environment must share `ASSET_GENERATION_QUEUE_NAME`, Redis, and `PUBLIC_ASSETS_ROOT`; use distinct queue names per environment.
- **Handler invariants**:
  - Client `generationId` is both the BullMQ job id and stored asset id — never replace it with a random id.
  - Handlers must be idempotent: return an already-complete asset before calling a provider, and publish via `writeAssetDirectoryAtomically`.
  - Serialize the ProductNow session id in jobs needing Lore and rebind it inside the worker.
  - Register terminal cleanup via `GenerationQueueService.register(..., { onFailed })`; never start fire-and-forget work in a controller or treat Redis progress records as a queue.
  - Cancellation must remove waiting jobs and invoke the agent's distributed abort path.

## ProductNow MCP OAuth & Lore

- `src/product-now-mcp/`: serves OAuth Client ID Metadata at `/.well-known/oauth-client-metadata/resync-game-framework.json`; stores per-browser OAuth state encrypted in Postgres. Keep MCP tokens server-side.
- `src/product-now-lore/`: every call names a `gameId`. Read `PRODUCTNOW_GAMES_FOLDER_ID` and `PRODUCTNOW_LORE_DOCUMENT_ID` through `readProductNowWorkspace` (never hardcode workspace ids).
  - Towers of Coreborn uses the games folder directly; other games get a subfolder on first use.
  - Without a document id, agents look for a document named `"Lore"`.
  - Writes return asynchronously; callers poll `getEditStatus`.
  - Socket handlers resolve the browser session via `ProductNowLoreService.requireSession` and the handshake cookie.
