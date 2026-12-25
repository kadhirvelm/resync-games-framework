# Blueprint Workshop Frontend (`components/assets/`)

Mounted at `https://localhost:3000/assets`. Lets humans (and agents via the matching backend API) browse, generate, preview, and organize 2D, 3D, and audio game assets.

For the agent-facing HTTP generation API and backend asset-class modules, see `packages/backend/src/asset-classes/AGENTS.md`.

## Key files

- `Assets.tsx` — Top-level workshop shell, class navigation, and active panel switching.
- `assetClasses/assetClassRegistry.ts` — Ordered list (`ASSET_CLASSES`) of sidebar tabs, grouped by `medium` (`"2d" | "3d" | "both"`) via `groupAssetClasses.ts`.
- `assetClasses/assetClassDefinition.ts` — `AssetClassDefinition` contract for each workshop tab.
- `assetClasses/createAssetClassGallery.tsx` — Shared gallery builder for standard prompt-based asset classes.
- `assetGameTags.ts` — Maps generated static images, audio clips, and 3D models to game badges (`Towers of Coreborn`, `Descent`, `Crossword Crypt`, `The Wanderers`, `3D Sandbox`) for filtering via `GameFilterBar.tsx`, and classifies drawing-inspiration sketches via `isInspirationStaticImage`.
- `InspirationList.tsx` (`InspirationList.module.scss`) & `assetClasses/inspirationAssetClass.tsx` — Dedicated `Inspiration` tab separating rough concept sketches and references from finished `Static images`, with arrow-key/button/filmstrip flip preview. Agents generating inspiration sketches (e.g. via `generate_image`) must always publish them as `packages/backend/src/public/static-images/inspiration-<game>-<slug>/` (`image.webp` + `manifest.json`, `[inspiration]` prompt prefix) so they appear here.
- `useAssetGenerationJobs.ts` & `assetGenerationJobs.ts` — Client-side job tracking and polling for in-flight generations.
- `DungeonList.tsx` & `DungeonSlotCard.tsx` — Dungeon package planner/slot launcher (Towers of Coreborn).
- `CharacterAnimationPanel.tsx` (`CharacterAnimationPanel.module.scss`), `CharacterEvolutionFlowGraph.tsx`, `characterAnimationTree.ts`, & `assetClasses/characterAnimationAssetClass.tsx` — Upload a single character drawing to generate 7 poses + portrait/idle/walk/dodge/hit strips; displays stored evolutions in an interactive zoomable/pannable React Flow (`@xyflow/react`) graph (`Base Lv.1 -> Fire/Frost/Earth Lv.10 -> Lv.20 -> Lv.30`) with static portraits, hover lineage tracing, `<Controls />` zoom/fit-view, `<MiniMap />`, element filter pills, collapsible generator composer, and click-to-animate dialog.
- `NpcCharacterPanel.tsx` (`NpcCharacterPanel.module.scss`) & `assetClasses/npcCharacterAssetClass.tsx` — Upload a shoulders-up NPC drawing (`1024×1024` recommended) to preserve it as animated dialog portrait strips (idle blink + speaking mouth) and generate a matching full-body animated in-world NPC sprite (`240×272` cells, hero foot pivot).
- `EnemyAnimationPanel.tsx` (`EnemyAnimationPanel.module.scss`), `enemyAnimationCatalog.ts`, & `assetClasses/enemyAnimationAssetClass.tsx` — Live **Enemy animations** tab pulling directly from The Wanderers' `THE_WANDERERS_ENEMY_VISUALS` and Wilds spawn manifests; enforces `REQUIRED_ENEMY_CLIPS` (`idle`, `attack`), displays looping animated cards (biome/checker/dark backdrops, biome filter pills), a click-to-open player dialog with clip tabs (`Idle` / `Attack`), play/pause, speed, mirror flip, frame scrubber, strip preview, and the remaining bosses/enemies awaiting custom art.
- `EnvironmentPanel.tsx` (`EnvironmentPanel.module.scss`), `environmentCatalog.ts`, & `assetClasses/environmentAssetClass.tsx` — Dedicated **Environment** tab pulling directly from The Wanderers' `THE_WANDERERS_PICKUP_VISUALS`, `SANCTUM_TERRAIN_PATHS`, `MOSSROOT_TERRAIN_PATHS`, `TOWER_TERRAIN_PATHS`, and portal/UI assets; supports category filter pills (`Pickups & Shrines`, `Sanctum`, `Mossroot Hollow`, `Tower`, `Portals & UI`), backdrop toggles (`Parchment`, `Checker`, `Dark`), click-to-inspect dialog with path copy, and an awaiting-art checklist for remaining biomes/variants.
- `WeaponAttackPanel.tsx` (`WeaponAttackPanel.module.scss`) & `assetClasses/weaponAttackAssetClass.tsx` — Upload a single weapon icon drawing and choose an attack style (`thrust`, `slash`, `strike`, `ranged`, `beam`) to generate horizontal held/attack/effect sprites plus a 3-frame attack strip with live preview.
- `FrameInbetweenPanel.tsx` — Keyframe in-between animation generator UI.
- `ImageVariationPanel.tsx` & `ExampleSketchCanvas.tsx` — Sketchpad/upload UI for generating style-matched image variation batches from 1–6 examples.
- `threeD/` — 3D Workshop (`ThreeDWorkshop.tsx`, `ThreeDModal.tsx`) for generating/importing GLBs, previewing models, and planning 3D world prototypes.

## Conventions

- Every new asset class needs an `AssetClassDefinition` in `assetClasses/` registered in `assetClassRegistry.ts` with an explicit `medium` (`2d`, `3d`, or `both`) so flat art, 3D models, and shared generators stay clearly grouped.
- Keep game-specific tagging isolated in `assetGameTags.ts` (consuming only canonical tag/name constants from each game's data manifests) so the workshop UI stays decoupled from game rules.
- Call backend endpoints only through `src/services/` (`clientServiceCallers`, `threeDService`, `useCallService`).
