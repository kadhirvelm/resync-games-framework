# Descent (`descent`)

Base-building strategy game mounted at `/descent`. Keep this game strictly isolated from `tower`, `crossword-crypt`, and `babylonGame`.

## Owned directories

- **Frontend game**: `packages/frontend/src/components/descent/` (plus entry wrapper `packages/frontend/src/components/game-experiences/DescentGameExperience.tsx`)
- **Backend multiplayer/campaign**: `packages/backend/src/descent/`
- **Shared WebSocket contract**: `packages/api/src/websockets/descent.ts`

## Simulation & rules (`logic/`)

- Generic sim (`logic/sim/`) has no default modules; `createAshenGateSim` explicitly composes economy, waves, and the Ashen Gate integration bridge. Views read snapshots and enqueue commands only.
- End-to-end contract test: `logic/__tests__/ashenGateSlice.test.ts`.
- Ashen Gate-owned content stays under `data/layers/ashen_gate/`. The mounted slice ends after Cinderjaw; later layers, heroes, Calamities, and Tribulation are not live runtime content.
- **Seeded mapgen (`logic/mapgen/`)**: `generateAshenGateMap` places nodes from the run seed; node ids are stable, coordinates are not — tests must locate Camp and nodes from the snapshot.
  - Read vents through `worldVentVolumes` (`world.meta.layerTerrain`), never the static layer table directly.
  - `placeWaterways` (`logic/mapgen/rivers.ts`) places impassable `deep_water` disks and walkable `TerrainBridge` gaps (`worldTerrainBridges`, `kind: "bridge"` choke points, rendered via `Descent Plank Bridge` / `plankBridge`). Pass `createAshenGateSim({ waterways: false })` for dry scripted tests.
- **Fog of war (`logic/fog/`)**: stored in `world.meta.fogOfWar`, applied by `buildShellModel` so views never leak out-of-sight enemies or unexplored deposits/veins/vents. Rim/abyss scenery uses `views/sceneryFog.ts` to stay hidden until adjacent map edges are explored.
- **Buildings & economy (`logic/economy/`)**:
  - Odd square footprints (`footprint` in `data/buildings.json`) route through `logic/economy/footprint`.
  - Camps and Barracks expose 3-slot training queues and rally points; finished batches move toward the rally point.
  - Timed `production` rows pay inputs on start and finish after `everyTicks`. Worker rows (Well 3, Farm, Managed Forest, Stone Quarry 1) need adjacent villagers with a `work` task; workerless rows run automatically.
  - `harvest` rows (Spirit Herb Garden, `logic/economy/harvest.ts`) grow automatically, then wait for a `harvest` villager to haul them.
- **Cultivation**: every non-villager soldier cultivates, but only Sword, Flying-Sword, and Formation Cultivators use Qi Arts and Meditation. Ashen Gate caps at Sworn; brewing/feeding only exposes pills backed by live combat modifiers.
- **Exploration mode**: no timed waves or Essence/Pressure scaling. Seeded camps leash back to prizes, publish only fog-discovered info, and drop physical resource caches (`Descent Explorer Cache`) hauled by villagers/Qi cultivators to Camp or Storehouse. Caches, carries, and claims persist in slice/economy metadata for autosave.
- **Campaign & saves**:
  - Solo autosave runs at layer start, every 5 sim-seconds, and terminal outcome. Solo campaign progress and per-mission autosaves live in browser storage.
  - Co-op 3-mission Ashen Crucible campaign uses `DESCENT_CAMPAIGN_MISSIONS` (`packages/api/src/websockets/descent.ts`). Progress lives in the Redis room (survives reconnects, deleted on final leave). Transitions are host-only and fenced to current match id; locked participants submit immutable peer-attested replay outcomes.

## Presentation & canonical assets

- `views/` is a Babylon.js presentation adapter with DOM/WebGL fallback; it never owns rules.
- Loading screen covers the shell until manifests, generated models/paintings, and shaders finish (or 30s timeout); sim clock starts only then. Register new scene loads with `TrackLoad` (`views/loadingProgress.ts`).
- Hold tiers (`Camp` -> `Outpost` -> `Stronghold` -> `Citadel`) swap Camp models (falling back to prior tiers). Units resolve by faction and class; surface nodes, Storehouse, Omen Tower, Palisade Wall, Hold Gate, ember vents, and plateau scenery (`views/ashenBackdrop.ts`) each have distinct canonical roles with procedural fallbacks. Only the Horde Gate is interactive outside the playable map.
- **Canonical asset manifests** (use with `POST /agent/assets/generations`, never commit outputs):
  - 3D models: `data/layers/ashen_gate/threeDAssets.ts`
  - Environment textures: `data/layers/ashen_gate/environmentArt.ts`
  - Audio cues & prompts: `data/layers/ashen_gate/audio.ts`
