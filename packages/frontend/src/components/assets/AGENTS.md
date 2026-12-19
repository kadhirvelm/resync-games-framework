# Blueprint Workshop Frontend (`components/assets/`)

Mounted at `https://localhost:3000/assets`. Lets humans (and agents via the matching backend API) browse, generate, preview, and organize 2D, 3D, and audio game assets.

For the agent-facing HTTP generation API and backend asset-class modules, see `packages/backend/src/asset-classes/AGENTS.md`.

## Key files

- `Assets.tsx` — Top-level workshop shell, class navigation, and active panel switching.
- `assetClasses/assetClassRegistry.ts` — Ordered list (`ASSET_CLASSES`) of sidebar tabs, grouped by `medium` (`"2d" | "3d" | "both"`) via `groupAssetClasses.ts`.
- `assetClasses/assetClassDefinition.ts` — `AssetClassDefinition` contract for each workshop tab.
- `assetClasses/createAssetClassGallery.tsx` — Shared gallery builder for standard prompt-based asset classes.
- `assetGameTags.ts` — Maps generated static images, audio clips, and 3D models to game badges (`Towers of Coreborn`, `Descent`, `Crossword Crypt`, `3D Sandbox`) for filtering via `GameFilterBar.tsx`.
- `useAssetGenerationJobs.ts` & `assetGenerationJobs.ts` — Client-side job tracking and polling for in-flight generations.
- `DungeonList.tsx` & `DungeonSlotCard.tsx` — Dungeon package planner/slot launcher (Towers of Coreborn).
- `FrameInbetweenPanel.tsx` — Keyframe in-between animation generator UI.
- `ImageVariationPanel.tsx` & `ExampleSketchCanvas.tsx` — Sketchpad/upload UI for generating style-matched image variation batches from 1–6 examples.
- `threeD/` — 3D Workshop (`ThreeDWorkshop.tsx`, `ThreeDModal.tsx`) for generating/importing GLBs, previewing models, and planning 3D world prototypes.

## Conventions

- Every new asset class needs an `AssetClassDefinition` in `assetClasses/` registered in `assetClassRegistry.ts` with an explicit `medium` (`2d`, `3d`, or `both`) so flat art, 3D models, and shared generators stay clearly grouped.
- Keep game-specific tagging isolated in `assetGameTags.ts` (consuming only canonical tag/name constants from each game's data manifests) so the workshop UI stays decoupled from game rules.
- Call backend endpoints only through `src/services/` (`clientServiceCallers`, `threeDService`, `useCallService`).
