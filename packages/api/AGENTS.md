# `packages/api` — Shared Contracts

Shared TypeScript contracts imported by both `packages/backend` and `packages/frontend` via `@resync-game-framework/api`.

## Layout

- `src/availableServices.ts` — Master registry (`AVAILABLE_SERVICES`) of backend HTTP services.
- `src/services/assetClasses/` — Asset-class request/response contracts (`audio.ts`, `battleBackground.ts`, `cardCharacter.ts`, `enemy.ts`, `frameInbetween.ts`, `imageVariation.ts`, `playableCard.ts`, `spriteSheet.ts`, `staticImage.ts`, `threeD.ts`, `weaponAttack.ts`, `agentAssetGeneration.ts`).
- `src/services/` — Domain services (`dungeon.ts`, `player.ts`, `productNowLore.ts`, `productNowMcp.ts`, `sourceAssets.ts`, `wanderersContent.ts`, `wanderersProgression.ts`).
- `src/agents/tools.ts` — `AgentTool` enum, `AllAgentTools`, and `AgentTools` typing for Mastra agents.
- `src/websockets/` — Shared Socket.IO contracts (`game.ts` for `GameRoomState`, `descent.ts` for Descent campaign/multiplayer, `wanderers.ts` for The Wanderers authoritative co-op combat).
- `src/wanderers/` — Versioned JSON-safe `PowerRecipe`, `WanderersCombatCommand`, `WanderersDomainEvent`, seeded PRNG, and drawing-to-playable-content contracts (`content.ts`, `contentValidation.ts`, `contentFixtures.ts`) shared between Wanderers frontend and backend.
- `src/crosswordCrypt/` — Pure seeded deal/run rules shared between Crossword Crypt client and server.

## Rules

- Keep this package free of Next.js, NestJS, Prisma, and browser-only runtime dependencies.
- Anything shared between frontend and backend belongs here; never duplicate contract types across packages.
- When adding a new asset class `foo`:
  1. Add `src/services/assetClasses/foo.ts` and export it from `src/services/assetClasses/index.ts`.
  2. Register it in `AVAILABLE_SERVICES` (`src/availableServices.ts`).
  3. If coding agents should generate it via `/agent/assets/generations`, add it to `AGENT_ASSET_CLASSES` and `AGENT_ASSET_CLASS_CATALOG` in `src/services/assetClasses/agentAssetGeneration.ts`.
- Run `bun run check` from `packages/api` after contract changes, then check downstream callers in `backend` and `frontend`.
