# Crossword Crypt (`crossword-crypt`)

Co-op multiplayer puzzle room mounted at `/crossword-crypt`. Keep this game strictly isolated from `tower`, `descent`, and `babylonGame`.

## Owned directories

- **Frontend game**: `packages/frontend/src/components/crossword-crypt/`
- **Shared pure rules & types**: `packages/api/src/crosswordCrypt/`
- **Backend authoritative gateway & Redis store**: `packages/backend/src/crossword-crypt/`
- **Frontend Socket service**: `packages/frontend/src/services/crosswordCrypt/`

## Architecture & security invariants

- Seeded deal and run rules are pure and live in `packages/api/src/crosswordCrypt/` so the backend can enforce them authoritatively.
- `useMultiplayerRoom` owns room codes, membership, and presence. Game-specific commands mutate the Redis-locked public snapshot inside `packages/backend/src/crossword-crypt/crossword-crypt.store.ts` via `crossword-crypt.gateway.ts`.
- **Hidden information rule**: answer keys and every player's private clue slice remain strictly server-owned and are emitted only to the assigned player's socket — **never** place private clues or answer keys into shared `gameState`.

## Canonical asset manifests

Generate missing assets via `POST /agent/assets/generations` (see `packages/backend/src/asset-classes/AGENTS.md`) using exact identifiers from:

- Static art tags: `packages/frontend/src/components/crossword-crypt/data/art.ts`
- Audio ids & cues: `packages/frontend/src/components/crossword-crypt/data/audio.ts`
- Runtime loader: `useCrosswordCryptAssets.ts`
