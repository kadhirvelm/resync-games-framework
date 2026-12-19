# 3D Sandbox (`three-d-sandbox`)

Standalone 3D world-exploration prototype mounted at `/three-d-sandbox` (hidden from the home library card list, launched directly or from the Blueprint Workshop's 3D studio). Keep this game strictly isolated from `tower`, `descent`, and `crossword-crypt`.

## Owned directories

- **Frontend game & Babylon viewport**: `packages/frontend/src/components/babylonGame/`
- **Shared 3D asset & prototype contracts**: `packages/api/src/services/assetClasses/threeD.ts`
- **Backend 3D asset & prototype store**: `packages/backend/src/asset-classes/three-d/`

## Architecture rules

- Keep pure gameplay and save rules inside `packages/frontend/src/components/babylonGame/logic/` — never inside Babylon.js rendering components.
- Keep 3D packages and local saves completely independent of 2D dungeon packages and Towers of Coreborn climb data.
- `ModelViewport.tsx` is also consumed by the Blueprint Workshop 3D preview (`components/assets/threeD/ThreeDWorkshop.tsx`). Shared Babylon helpers (`babylonRuntimeLifecycle`, `modelSizing`) live in `packages/frontend/src/lib/babylon/`.
- Smoke-test the 3D workshop pipeline locally (without paid calls) via `bun run scripts/verify-three-d.ts`.
