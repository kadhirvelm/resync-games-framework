# 3D Model Preview Viewport (`babylonGame/`)

Babylon.js 3D model preview viewport consumed by the Blueprint Workshop 3D studio (`packages/frontend/src/components/assets/threeD/ThreeDWorkshop.tsx`).

## Owned directories

- **3D model preview viewport**: `packages/frontend/src/components/babylonGame/` (`ModelViewport.tsx`, `createModelScene.ts`, `modelCamera.ts`)
- **Shared 3D asset & prototype contracts**: `packages/api/src/services/assetClasses/threeD.ts`
- **Backend 3D asset & prototype store**: `packages/backend/src/asset-classes/three-d/`

## Architecture rules

- `ModelViewport.tsx` is consumed by the Blueprint Workshop 3D preview (`packages/frontend/src/components/assets/threeD/ThreeDWorkshop.tsx`). Shared Babylon helpers (`babylonRuntimeLifecycle`, `modelSizing`) live in `packages/frontend/src/lib/babylon/`.
- Smoke-test the 3D workshop pipeline locally (without paid calls) via `bun run scripts/verify-three-d.ts`.
