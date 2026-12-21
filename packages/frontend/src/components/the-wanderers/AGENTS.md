# The Wanderers (`the-wanderers`)

Solo & 1–4 player co-op 2D sketchbook exploration playground mounted at `/the-wanderers`, focused on fluid movement, composable powers, and Enemy Lab authoring. Keep this game strictly isolated from `tower`, `descent`, `crossword-crypt`, and `babylonGame`.

## Core Shell & UI

- `TheWanderersExperience.tsx` — Entry shell: Escape menu, bottom-left vitals sticker, radial `Space` Dodge button, 4-slot ability hotbar (`LMB` defaults to `Punch`, `RMB`, `Q`, `E`), top-center Boss HP bar & lore toast, Death/Victory overlays, and fog-of-war minimap. Placeholder sprite: `packages/frontend/public/the-wanderers/dummy-character.svg`.
- `views/GridPlaneCanvas.tsx` — DPR-aware HTML5 canvas host for the sketchbook world, depth-sorted props/actors, pond ripples, animations, and keyboard/mouse combat input.
- `views/MiniMap.tsx` — Fog-of-war minimap with landmark pins, camera viewport box, and click-to-travel.
- `views/CharacterSheetModal.tsx` — Character sheet (`C` or portrait click) for allocating Health/Mana/Defense/Attack/Speed points via `previewStatPoint`.
- `views/EvolutionChoiceModal.tsx` (`EvolutionChoiceModal.module.scss`) — Celebratory 1-of-3 Wild Evolution picker (`Ember Giant`, `Frost Wisp`, `Verdant Warden`) with live miniature transformation stages.
- `views/CoopLobbyModal.tsx` (`CoopLobbyModal.module.scss`) — 1–4 player co-op storybook lobby with illustrated campfire party stage wired to `useWanderersRoom`.
- `audio/useTheWanderersAudio.ts` & `data/audio.ts` — Blueprint Workshop audio clips (`[the-wanderers:audio:*]`), meadow ambience, surface-aware footsteps, and Web Audio fallback.

## Simulation, World & Core Gameplay

- `data/regionContent.ts` — Curated Region 1 content: enemy placements, items, wild boosts, lore markers, and Level 1–4 visual stages.
- `logic/wandererSimulation.ts` — Velocity-based movement, buffered `Space` dodge dash, mana regen, and zoomed follow-camera projection.
- `logic/worldMap.ts` & `logic/fogOfWar.ts` — Deterministic `48 × 36` open world (5 regions, trails, Ripple Pond & footbridge, surface lookup) and `Uint8Array` exploration mask.
- `logic/homeTown.ts` — Moonlighter-style two-zone loop (`"home"` Haven Town <-> `"wilds"` action world): `generateHomeTownWorld`, Mayor Rowan NPC, Wilds Gate & Home Waystone portals, full run-ability reset on returning home, and active run snapshot serialization/hydration across page refreshes.
- `logic/gameplayTypes.ts` — Shared core gameplay types, state interfaces (`GameplayState`, `EnemyInstance`, `ActiveAttackEffect`, `GameplayEvent`), hotbar slot constants, and combat tuning constants.
- `logic/gameplayLoop.ts` — Pure core gameplay loop (re-exports everything from `gameplayTypes.ts`): stats/leveling, items, evolution, basic melee & Ink Nova, slotted abilities, enemy AI/telegraphs, companions, dodge i-frames, boss victory, and full reset.
- `logic/combatUtils.ts` — Shared pure combat helpers (`clamp`, `normalizeDir`, `mergeStatusInto`, `mergeStatuses`, `findNearestEntity`, `pickBestTargetAlongAim`, `pushRingEffect`).
- `logic/coopMultiplayer.ts` & `logic/onlineProjection.ts` — 1–4 player co-op scaling, downed/revive channeling, party-wipe rules, and authoritative snapshot projection.
- `logic/balanceCalculator.ts` — Power-budget & TTK analyzer (`scoreItemBudget`, `scoreAbilityBudget`, `computeBuildBalanceSnapshot`).

## Combat Foundations & Power Lab

- `logic/abilities.ts`, `logic/auras.ts`, `logic/cooldownLoops.ts`, `logic/marks.ts`, `logic/passives.ts` — Active abilities, defensive states, player auras, multi-charge cooldown loops, enemy marks, and roguelike passives.
- `logic/meleeSkills.ts` & `logic/meleeBehaviors.ts` — 13 melee weapons, spatial hitboxes, footwork lunges, weapon signatures, charge whirlwind, and 14 extended melee behaviors.
- `logic/rangedProjectiles.ts` & `logic/projectileBehaviors.ts` — 14 ranged weapons (8 classic + 6 firearms), pierce/boomerang/homing/orbit/chain/split/recall, and 14 extended projectile behaviors.
- `logic/beamSkills.ts` — Echoes of Mystralia-inspired continuous/charge beams, ramping, Overflow bursts, sweeping cones, static arcs, and wall bounces.
- `logic/comboWeapons.ts` & `views/ComboWeaponControls.tsx` — Chaos random and custom multi-weapon chains with optional paired melee movement.
- `logic/companions.ts` & `logic/companionRelations.ts` — Scalable companions, melee/ranged roles, formations, buffs, and 15 companion relationship mechanics.
- `logic/statusReactions.ts`, `logic/spatialFields.ts`, `logic/movementMechanics.ts`, `logic/resourceMechanics.ts`, `logic/conditionalTriggers.ts` — 28 statuses, 12 elemental reactions, 16 spatial constructs + 7×3 field combo matrix, 24 movement mechanics, 13 resource mechanics, and 9-family conditional triggers.
- `logic/powerLab/` — Power Lab integration spine (`types.ts`, `registry.ts`, `dispatcher.ts`, `compiler.ts`, `simulationAdapter.ts`, `storage.ts`, `arena/`, `validation/`, `metrics/`).
- `logic/powerLibrary/` — Persistent saved recipe library (`store.ts`, `validation.ts`, `migrations.ts`, `interchange.ts`, `diff.ts`).
- `logic/sandboxBuilder.ts`, `logic/powerStudy.ts`, `logic/livePower.ts` — Power Lab draft compilers, search index, 2-second study preview, and live slot casting.
- `views/AdminDebugDrawer.tsx`, `views/PowerStudy.tsx`, `views/FoundationsExplorer.tsx`, `views/powerEditor/`, `views/arenaInspector/`, `views/artistTools/` — Character Power Lab modal (`F2` / `` ` ``), live Arena preview (`useLabPlayback`, `ArenaScenarioControls`), advanced `PowerRecipeEditorPanel`, and artist export tools.

## Enemy Lab

- `logic/enemyLab/` (`types.ts`, `catalog.ts`, `runtime.ts`, `telegraph.ts`, `storage.ts`), `views/enemyLab/` (`EnemyLabModal.tsx`, `EnemyStudyCanvas.tsx`, `EnemyLab.module.scss`), and `views/enemyBodyShapes.ts` — Dedicated Enemy Lab modal (`F3`) with 24 silhouettes, 10 stat profiles, 11 behaviors, 14 traits, 4 enemy-only signature attacks, Power Lab attack reuse, live preview, and world spawning.

## Boss Lab

- `logic/bossLab/` (`types.ts`, `catalog.ts`, `runtime.ts`, `builder.ts`, `storage.ts`, `index.ts`), `views/bossLab/` (`BossLabModal.tsx`, `BossStudyCanvas.tsx`, `BossLab.module.scss`, `index.ts`), `views/bossBodyShapes.ts`, and `__tests__/bossLab.test.ts` — Dedicated Boss Lab modal (`F4`) with a single phase picker synced to the preview (`logic/bossLab/phaseEditor.ts` handles HP ranges, adding phases and preview entry), separate Look & stats and Rules & traits panels, live Boss Design Critic (`validateBossConstruct`), agent-friendly declarative builder (`assembleBossFromSpec` / `bossConstructToSpec` / `getBossLabAgentCatalog` + Spec JSON copy/paste drawer), 12 boss-exclusive colossal forms (+ all 24 monster silhouettes), 1–3 HP threshold phases, 5 phase transitions (`roar-shockwave`, `ward-pylons`, `add-wave`, `cataclysm-storm`, `rebirth-bar`), Wizard-of-Legend attack cadence & vulnerable punish windows, 23 grouped boss-exclusive signature attacks, 8 grouped boss-exclusive combat rules, full Character Power Lab & Enemy Lab attack reuse, 13 starter bosses, segmented Boss HP + Sekiro Posture Bar preview, per-slot move rehearsal with wind-up, and live world summoning (`spawnBossConstruct`).

## Backpack & Item Foundation

- `logic/inventory/` (`types.ts`, `runtime.ts`, `index.ts`), `views/BackpackModal.tsx` (`BackpackModal.module.scss`), and `__tests__/inventoryFoundation.test.ts` — Preset-free slot-based backpack (default 12 slots, upgradeable, optional carry-weight cap) and item taxonomy (`valuable`, `ingredient`, `consumable`, `quest`, `key`, `misc`) separating immutable `BackpackItemDefinition` blueprints from per-stack `BackpackInstanceData` (`quality`, `charges`, `durability`, custom fields). Supports stack merging/splitting, sorting, category/tag matching, atomic multi-item exchanges (`executeBackpackExchange`), consumable effects (`consumeBackpackSlot`), quest/key ownership flags (`sellable`, `droppable`, `tradable`, `questBound`), and full NPC/shop integration (`requiresItems`, `backpack-item` costs/rewards, and `sellBackpackItemToNpc`). Toggle in-game with `B` / `I` or the `Pack` HUD pill.

## NPC & Interactables Foundation

- `logic/npc/` (`types.ts`, `runtime.ts`, `presentation.ts`, `index.ts`), `views/canvas/npcsRenderer.ts`, `views/NpcVisualStage.tsx`, `views/NpcInteractionModal.tsx` (`NpcInteractionModal.module.scss`), and `__tests__/npcFoundation.test.ts` — Preset-free base foundation for non-player interactable characters and world objects (`character`, `station`, `shrine`, `container`, `signpost`, `custom`): multi-currency `wallet`, per-run `worldFlags`, availability gating, solid collision (`resolveNpcCollision`), movement (`stationary`, `idle-turn`, `patrol`), proximity prompt (`KeyG`), shop-like constructs (multi-cost buy/barter, finite stock, purchase caps, item selling), branching dialogue (with typewriter pacing, keyboard shortcuts, and choice transitions into shops), services, and custom hooks.

## Content Pipeline Runtime

- `logic/contentStudio/` (`roleTemplates.ts`, `releaseRuntime.ts`, `adapters/playerAndLootAdapters.ts`, `adapters/encounterAdapters.ts`, `adapters/worldAdapters.ts`) — Headless drawing-to-playable-content runtime: deterministic role templates, local disposable release hydration, and role adapters for all 11 content roles (driven via chat/agent APIs without an in-game authoring UI).

## Canvas Renderers

- `views/gameplayCanvasRenderer.ts` — Public barrel re-exporting all canvas draw functions from `views/canvas/`:
  - `views/canvas/visualSetResolver.ts` — Shared media resolver, 32 MiB bounded LRU texture cache, frame playback, pivot/socket transforms, still-image motion, and procedural fallback.
  - `views/canvas/canvasHelpers.ts` — Cached pill label renderer (`drawWorldLabel`).
  - `views/canvas/worldPickupsRenderer.ts` — Origin controls, difficulty rings, lore spots, forage spots, items, and boosts.
  - `views/canvas/actorsRenderer.ts` — Living/dying enemies, telegraphs, status badges, teammates, and companions.
  - `views/canvas/npcsRenderer.ts` — NPCs and interactable objects with `visualSet` support, geometric fallback shapes, range highlight ring, and `[G]` prompt labels.
  - `views/canvas/combatVfxRenderer.ts` — Ground hazards, auras, weapon slashes, projectiles, charge indicators, floating text, and hurt vignette.
  - `views/canvas/characterFlairRenderer.ts` — Level 1–4 character evolution & affinity flair.
  - `views/canvas/powerLabVfxRenderer.ts` — Beam charge telegraphs, spatial constructs, and Power Lab visual cues.

## Tests

Run all Wanderers frontend tests with:

```bash
bun test packages/frontend/src/components/the-wanderers/__tests__
```

Core test suites live under `__tests__/` covering simulation (`wandererSimulation.test.ts`), gameplay loop (`gameplayLoop.test.ts`), combat foundations (`abilities.test.ts`, `combatFoundations.test.ts`, `combatUtils.test.ts`, `companions.test.ts`, `weaponsArsenal.test.ts`, `meleeSkills.test.ts`, `meleeBehaviors.test.ts`, `rangedProjectiles.test.ts`, `projectileBehaviors.test.ts`, `beamSkills.test.ts`, `comboWeapons.test.ts`, `statusReactions.test.ts`, `spatialFields.test.ts`, `movementAndResources.test.ts`, `companionRelationsAndTriggers.test.ts`), Power Lab (`powerLabCoverage.test.ts`, `powerLabFirstSlice.test.ts`, `powerLabWaveBIntegration.test.ts`, `powerLabLive.test.ts`, `powerLabC1Validation.test.ts`, `powerLabC2Arena.test.ts`, `powerLabC4Library.test.ts`, `powerLabD1Editor.test.ts`, `powerLabD2Artist.test.ts`, `powerLabD5Network.test.ts`, `sandboxBuilder.test.ts`, `powerStudy.test.ts`), Enemy Lab (`enemyLab.test.ts`), co-op (`coopMultiplayer.test.ts`), balance (`balanceCalculator.test.ts`), HUD (`statusIndicators.test.ts`), and audio (`audioMix.test.ts`).
