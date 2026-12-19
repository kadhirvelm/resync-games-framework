# `packages/frontend` — Next.js Game Client & Blueprint Workshop

Next.js 16 + React 19 App Router client hosting the Game Library (`/`), each game at `/<gameId>`, and the Blueprint Workshop (`/assets`).

## Commands

```bash
bun run check                   # typecheck frontend
bun run lint:fix                # apply Biome + Stylelint fixes
bun run knip                    # find unused files, exports, and dependencies
bun run resync run-tests frontend [path/to/file.test.ts]
```

## App Router & component boundaries

- Routes live in `src/app/`. Prefer Server Components; add `"use client"` only for hooks, event handlers, or browser APIs.
- Call backend endpoints through `src/services/` (`useCallService`, `clientServiceCallers`); never `fetch` backend service routes directly from components.
- Check `isServiceError(result)` before reading service responses.
- Keep game rules out of React screens, Phaser scenes, and Babylon.js viewports.

## Subsystem routing

- **Blueprint Workshop (`/assets`)**: `src/components/assets/AGENTS.md`
- **Game Library & Host (`src/components/game-experiences/`)**: registers games in `gameExperienceCatalog.tsx` and routes `/<gameId>` via `src/app/[gameId]/`.
- **Games (strictly isolated from each other — never cross-import)**:
  - Towers of Coreborn (`/towers-of-coreborn`): `src/components/tower/AGENTS.md`
  - Descent (`/descent`): `src/components/descent/AGENTS.md`
  - Crossword Crypt (`/crossword-crypt`): `src/components/crossword-crypt/AGENTS.md`
  - The Wanderers (`/the-wanderers`): `src/components/the-wanderers/AGENTS.md`
  - 3D Sandbox (`/three-d-sandbox`): `src/components/babylonGame/AGENTS.md`

## ProductNow lore

`ProductNowProvider` in the root layout holds the browser's ProductNow connection. From any client component, call `useProductNowLore(gameId)` to search, read, create, edit, or append lore for that game. Writes finish in the background; call `waitForEdit` before reading the result. Render `ProductNowConnection` where a game wants a connect button. Do not call ProductNow endpoints directly from components.

## Generating game assets

Do not create per-game asset-generation scripts. Read the game's data manifests for canonical asset names, prompt tags, roles, and audio cues, then use the running backend's `POST /agent/assets/generations` endpoint and poll `statusUrl` (full contract in `packages/backend/src/asset-classes/AGENTS.md`). Never commit generated GLBs, images, or audio.

## Multiplayer game clients

Games use `useMultiplayerRoom` from `src/services/multiplayer/` (see its `README.md` for a copy-ready example); never import `socket.io-client` directly from components.

- Define only small (< 64 KiB) JSON-safe game-owned state; players, host, room code, capacity, timestamps, and revision belong to the framework.
- Use one stable `gameId` per game and a stable browser/account player id (never generate a fresh id per render).
- Render from `room.gameState`, derive lobby UI from `room.players` and `isHost`, await `updateGameState` before submitting another transition, and keep optimistic visual effects local.
- On `REVISION_CONFLICT`, reapply the user's intent to the returned latest room instead of retrying the stale snapshot.
- Hidden information, anti-cheat decisions, economy writes, and competitive validation must use game-specific backend commands rather than client-owned full snapshots.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
