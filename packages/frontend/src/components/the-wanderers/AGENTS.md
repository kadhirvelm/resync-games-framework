# The Wanderers (`the-wanderers`)

Solo & 1–4 player co-op 2D sketchbook exploration playground mounted at `/the-wanderers`, focused on fluid movement, composable powers, and Enemy Lab authoring. Keep this game strictly isolated from `tower`, `descent`, `crossword-crypt`, and `babylonGame`.

## Core Shell & UI

- `TheWanderersExperience.tsx` — Entry shell: Escape menu, bottom-left vitals sticker, radial `Space` Dodge button, 4-slot ability hotbar (`LMB` defaults to `Punch`, `RMB`, `Q`, `E`), top-center Boss HP bar & lore toast, Death/Victory overlays, and fog-of-war minimap. Default animated hero sprites: `data/heroVisualSet.ts` + `packages/frontend/public/the-wanderers/hero/` (legacy fallback SVG: `packages/frontend/public/the-wanderers/dummy-character.svg`).
- `views/GridPlaneCanvas.tsx` — DPR-aware HTML5 canvas host for the sketchbook world, depth-sorted props/actors, pond ripples, animations, and keyboard/mouse combat input.
- `views/MiniMap.tsx` — Fog-of-war minimap with landmark pins, camera viewport box, and click-to-travel.
- `views/CharacterSheetModal.tsx` — Character sheet (`C` or portrait click) for allocating Health/Mana/Defense/Attack/Speed points via `previewStatPoint`.
- `views/EvolutionChoiceModal.tsx` (`EvolutionChoiceModal.module.scss`) — Celebratory 1-of-3 Wild Evolution picker (`Ember Giant`, `Frost Wisp`, `Verdant Warden`) with live miniature transformation stages.
- `views/CoopLobbyModal.tsx` (`CoopLobbyModal.module.scss`) — 1–4 player co-op storybook lobby with illustrated campfire party stage wired to `useWanderersRoom`.
- `views/PauseMenuModal.tsx` (`PauseMenuModal.module.scss`) — Storybook Escape/Pause menu hosting resume, co-op lobby, zone travel, reset, sound/guides toggles, Creator Labs (`Power Lab`, `Enemy Lab`, `Boss Lab`, conditional `Trigger Enemy Attack`), expandable controls, confirmed reset, and exit.
- `audio/useTheWanderersAudio.ts` & `data/audio.ts` — Blueprint Workshop ElevenLabs audio clips (`[the-wanderers:audio:*]`), crossfaded per-biome 30s music beds (`music-sanctuary`, `music-fire`, `music-frost`, `music-earth`), gated meadow ambience, surface-aware footsteps, and Web Audio fallback.

## Simulation, World & Core Gameplay

- `data/regionContent.ts` — Curated content across the 3 elemental biomes (`Ember Caldera` Fire, `Frostspire Reach` Frost, `Mossroot Hollow` Earth) plus the `Astral Threshold` finale: biome-matched relics, boosts (no Sanctum evolution gem — players evolve together via shared XP at Lv. 10/20/30), forage spots & Healing Fountains, lore, built-in Earth enemies, `REGION_CONSTRUCT_ENEMY_SPAWNS`, and 4 multi-phase `REGION_CONSTRUCT_BOSS_SPAWNS` (`Mossroot Golem`, `Frostbound Monolith`, `Cinder Wyrm`, and Lv. 30 pinnacle final boss `Astral Archon`).
- `logic/wandererSimulation.ts` — Velocity-based movement, buffered `Space` dodge dash, mana regen, and zoomed follow-camera projection.
- `logic/worldMap.ts` & `logic/fogOfWar.ts` — Expanded 21-room winding West → East gauntlet (`WILDS_CORRIDOR_BOUNDS`: `[-250, 288] × [-22, 22]` inside `554 × 56` bounds) from `Origin Clearing` Sanctum (`x <= -224`) through `Mossroot Hollow` (Earth, Lv. 1–10, ending at `Mossroot Golem` guarding `x = -76`), `Frostspire Reach` (Frost, Lv. 10–20, Glacial Mirror Lake & footbridge, ending at `Frostbound Monolith` guarding `x = 72`), `Ember Caldera` (Fire, Lv. 20–30, ending at `Cinder Wyrm` guarding `x = 228`), and the `Astral Threshold` Finale Chamber (`[228, 266]`, Healing Fountain + Lv. 30 final boss `Astral Archon` guarding `x = 266`) into the Exit Sanctuary (`[266, 288]`, `npc-exit-waystone`). Rooms feature varied `minY..maxY` heights, staggered non-collinear doorway `centerY` positions (`WILDS_DIVIDER_GATES`), and interior chicane walls (`WILDS_INTERIOR_WALLS`).
- `logic/homeTown.ts` — Moonlighter-style two-zone loop (`"home"` Haven Town <-> `"wilds"` action world): `generateHomeTownWorld`, Mayor Rowan NPC, grand `"portal-arch"` Wilds Gate & Haven Town Portal archways, Haven Storage Chest (`npc-home-chest`, `ACTION_OPEN_STASH`), preserving Pack, Coins, and equipped Weapons & socketed Weapon Gems across returning home (solo & co-op) and active run snapshot serialization/hydration across page refreshes.
- `logic/wildsRun.ts` — Seeded act deals (one weapon per family, reaction pairs and Alpha-guarded relics), role swaps, Wilds-only phase decks and shared XP/armor rules. The run seed and remaining pickup IDs travel with active bookmarks. Keep forged and basic hits consistent; `__tests__/wildsRun.test.ts` exercises both gate and loot progression.
- `logic/wildsLoot.ts` — Curated catalog of 16 Wilds treasures (`valuable`), supplies (`ingredient`), and field consumables (`consumable`), biome-weighted initial & enemy loot drops (`WorldLootPickup`), Pack haul summaries (`summarizeBackpackHaul`), 24-slot Haven Storage Chest transfers (`transferSlotBetweenContainers`, `depositAllToStash`), localStorage persistence for Pack, Chest, and `WeaponArsenalState` (`ARSENAL_STORAGE_KEY`), and Admin town/wilds loot spawners (`spawnWorldLootPickup`, `spawnRandomLootBundle`).
- `views/ReturnHomeModal.tsx` (`ReturnHomeModal.module.scss`) — Storybook two-column Wilds -> Home return dialog matching `BackpackModal` (illustrated Haven Portal left stage + dark-ink summary footer, chunky organic-medallion haul grid, compact run-reset chips, and Waystone portal transition).
- `views/HomeChestModal.tsx` (`HomeChestModal.module.scss`) — Side-by-side Storybook Haven Storage Chest modal matching `BackpackModal`: **Your Pack** on the left, **Town Vault** on the right, center transfer rail (`Store`, `Take`, `Stack →`, `Store All`, `Take All`), per-container **Auto-Sort**, shared category filters, drag-and-drop + double-click instant move, and dark-ink bottom inspector & progress bar footer.
- `views/PowerLabLootPanel.tsx` (`PowerLabLootPanel.module.scss`) — Admin Power Lab (`F2` -> `Loot & Supplies`) panel for spawning random or specific treasures, supplies, and consumables inside Haven Town or the Wilds.
- `logic/gameplayTypes.ts` — Shared core gameplay types, state interfaces (`GameplayState`, `EnemyInstance`, `ActiveAttackEffect`, `GameplayEvent`), hotbar slot constants (`LMB`/`Q`/`E` equippable weapon slots, `RMB` reserved for the evolution class ability), `MAX_CHARACTER_LEVEL` (`30`), `EVOLUTION_MILESTONE_LEVELS` (`10`, `20`, `30`), and combat tuning constants.
- `logic/evolutions.ts` & `logic/evolutionTier3Forms.ts` — Full **3 → 9 → 27** compounding Egg Critter evolution tree (`ember`, `frost`, `verdant`): Lv. 5 (3 base forms), Lv. 10 (3 specializations per element = 9 forms), and Lv. 15 (3 **unique** apex evolutions per Lv. 10 form = 27 forms; **12 post-Lv. 5 options per element branch**, 39 total evolved forms). Every choice compounds bonuses (`evolutionTier2FormId` + `evolutionTier3FormId`) across RMB class abilities and optional Space movement abilities.
- `logic/gameplayLoop.ts` — Pure core gameplay loop (re-exports everything from `gameplayTypes.ts`): stats/leveling, items, evolution, basic melee & Ink Nova, slotted abilities, enemy AI/telegraphs, companions, dodge i-frames, boss victory, and full reset.
- `logic/combatUtils.ts` — Shared pure combat helpers (`clamp`, `normalizeDir`, `mergeStatusInto`, `mergeStatuses`, `findNearestEntity`, `pickBestTargetAlongAim`, `pushRingEffect`).
- `logic/coopMultiplayer.ts`, `logic/coopWildsRuntime.ts`, & `logic/onlineProjection.ts` — 1–4 player co-op scaling, full-Wilds 60fps synchronized co-op (`coop-wilds` mode with seeded world parity, multi-player enemy/boss aggro, zero-rubber-band pending damage reconciliation, shared kill & forage XP + `partyLevel`/`partyXp` catch-up so the party evolves simultaneously, shared party copies of treasures/relics/boosts/fountains + per-player instanced world weapon/gem copies, teammate VFX, and downed/revive channeling), party-wipe rules, and authoritative snapshot projection.
  - **Sync invariants**: (1) call `flushLocalGameplayDiff` before applying any network state, or hits made between frames are lost; (2) create sessions with an `epoch` (`Date.now()`) so rejoining players are not treated as duplicates; (3) only the host confirms deaths, so client kills stay restorable via `locallyKilledEnemies`; (4) send world state through `buildDueHostWorldUpdate` (full once per second, `partial` in between, never treat an enemy missing from a partial as dead); (5) enemies and hazards created mid-run must be announced by the host (`spawnedEnemies`, `enemyHazards`); (6) never `setState` per peer frame, use `projectCoopPartyHud`'s signature; (7) remote motion goes only through `logic/coopPlayback.ts` (sender timestamps + adaptive jitter buffer): never move client enemies in `stepGameplayLoop` or chase the newest packet, both cause guest-only jitter.
- `logic/backgroundTicker.ts` & `logic/adaptiveResolution.ts` — Worker timer that keeps a hidden co-op tab simulating (animation frames stop in hidden tabs), and the averaged frame-time controller that steps canvas DPR `2 → 1.5 → 1` on slow GPUs.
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

## Weapon & Gem Forge Foundation

- `data/weaponVisualSet.ts` + `packages/frontend/public/the-wanderers/weapons/<weaponKey>/` — Hand-drawn weapon icons and active attack sprites (`icon.png`, `held.png`, `attack.png`, `effect.png`, `attack-strip.png`) preloaded on mount via `ensureWeaponVisualSetsRegistered()`. **Whenever a new weapon drawing is converted via the Blueprint Workshop `weapon-attack` agent for The Wanderers, always copy its outputs into `public/the-wanderers/weapons/<weaponKey>/`, register it in `THE_WANDERERS_WEAPON_VISUALS`, and verify all 5 weapon surfaces use it in the same change**: hotbar (`TheWanderersExperience.tsx`), Journal / Weapon Forge / New Find (`views/WeaponIllustration.tsx`), Power Lab summon cards (`views/PowerLabWeaponGemPanel.tsx`), world drops (`views/canvas/worldPickupsRenderer.ts`), and attack VFX (`views/canvas/combatVfxRenderer.ts`), keeping procedural fallback until decoded.
- **Hold-to-charge melee invariant**: `LMB` (`slot 0`) supports hold-to-charge for both `DEFAULT_PUNCH_ABILITY` and weapon-forged `powerRecipe` melee weapons (`delivery === "melee"`). Release calls `castLivePower(..., { chargeRatio })`, and `simulationAdapter.ts` must apply `applyChargeToMeleeSpec` so charged damage, reach, knockback, crit, and heavy `finisher` visual scale all remain active.

- `views/Journal.tsx` and `views/Journal.module.scss` host Character (`C`), Weapons (`V`), Pack (`B` / `I`) and the docked New Find card next to the Weapon Forge. `logic/weaponGems/loot.ts` orders nearby gear and stages one explicit `G` or click comparison. Drag the illustration onto a valid destination or select a preview and confirm. Misses, cancellation and Escape leave the drop untouched. Solo gear takes priority over nearby NPCs on `G`.

- `logic/weaponGems/` (`types.ts`, `catalog.ts`, `runtime.ts`, `index.ts`), `views/WeaponForgeModal.tsx` (`WeaponForgeModal.module.scss`), `views/PowerLabWeaponGemPanel.tsx` (`PowerLabWeaponGemPanel.module.scss`), and `__tests__/weaponGems.test.ts` — Base-weapon ability foundation across Melee (13), Ranged (14), and Beam (5) weapons. Every base weapon has 3 gem sockets (`MAX_WEAPON_GEM_SOCKETS = 3`) and compiles through the canonical Power Lab compiler (`draftToPowerRecipe` + `buildAbilityDefinitionFromRecipe`). Gem installation enforces family compatibility, duplicate rules, socket limits, and full Power Lab validation (`checkNodeCompatibility` / `validateEffectivePowerRecipe`, plus safe unslotting of prerequisites) while highlighting Elemental Reaction synergies. Toggle the Weapon Forge in-game with `V` or the Journal → Weapons tab, and summon weapons and gems separately (always dropped into the world so pickups, medallions, and icons are visible) from the Power Lab (`F2` -> `Weapons & Gems`).

## Backpack & Item Foundation

- `logic/inventory/` (`types.ts`, `runtime.ts`, `index.ts`), `views/BackpackModal.tsx` (`BackpackModal.module.scss`), and `__tests__/inventoryFoundation.test.ts` — Preset-free slot-based backpack (default 12 slots, upgradeable, optional carry-weight cap) and item taxonomy (`valuable`, `ingredient`, `consumable`, `quest`, `key`, `misc`) separating immutable `BackpackItemDefinition` blueprints from per-stack `BackpackInstanceData` (`quality`, `charges`, `durability`, custom fields). Supports stack merging/splitting, sorting, category/tag matching, atomic multi-item exchanges (`executeBackpackExchange`), consumable effects (`consumeBackpackSlot`), quest/key ownership flags (`sellable`, `droppable`, `tradable`, `questBound`), and full NPC/shop integration (`requiresItems`, `backpack-item` costs/rewards, and `sellBackpackItemToNpc`). Toggle in-game with `B` / `I` or the Journal → Pack tab.

## NPC & Interactables Foundation

- `logic/npc/` (`types.ts`, `runtime.ts`, `presentation.ts`, `index.ts`), `views/canvas/npcsRenderer.ts`, `views/NpcVisualStage.tsx`, `views/NpcInteractionModal.tsx` (`NpcInteractionModal.module.scss`), and `__tests__/npcFoundation.test.ts` — Preset-free base foundation for non-player interactable characters and world objects (`character`, `station`, `shrine`, `container`, `signpost`, `custom`): multi-currency `wallet`, per-run `worldFlags`, availability gating, solid collision (`resolveNpcCollision`), movement (`stationary`, `idle-turn`, `patrol`), proximity prompt (`KeyG`), shop-like constructs (multi-cost buy/barter, finite stock, purchase caps, item selling), branching dialogue (with typewriter pacing, keyboard shortcuts, and choice transitions into shops), services, and custom hooks.

## Content Pipeline Runtime

- `logic/contentStudio/` (`roleTemplates.ts`, `releaseRuntime.ts`, `adapters/playerAndLootAdapters.ts`, `adapters/encounterAdapters.ts`, `adapters/worldAdapters.ts`) — Headless drawing-to-playable-content runtime: deterministic role templates, local disposable release hydration, and role adapters for all 11 content roles (driven via chat/agent APIs without an in-game authoring UI).

## Canvas Renderers

- `views/gameplayCanvasRenderer.ts` — Public barrel re-exporting all canvas draw functions from `views/canvas/`:
  - `views/canvas/visualSetResolver.ts` — Shared media resolver, 96 MiB bounded LRU texture cache, frame playback, pivot/socket transforms, still-image motion, and procedural fallback.
  - `views/canvas/canvasHelpers.ts` — Cached pill label renderer (`drawWorldLabel`).
  - `views/canvas/worldPickupsRenderer.ts` — Origin controls, difficulty rings, lore spots, forage spots, items, and boosts.
  - `views/canvas/actorsRenderer.ts` — Living/dying enemies, telegraphs, status badges, teammates, and companions.
  - `views/canvas/npcsRenderer.ts` — NPCs and interactable objects with `visualSet` support, geometric fallback shapes, range highlight ring, and `[G]` prompt labels.
  - `views/canvas/combatVfxRenderer.ts` — Ground hazards, auras, weapon slashes, projectiles, charge indicators, floating text, and hurt vignette.
  - `views/canvas/characterFlairRenderer.ts` — Level 1–4 character evolution & affinity flair.
  - `views/canvas/powerLabVfxRenderer.ts` — Beam charge telegraphs, spatial constructs, and Power Lab visual cues.

## Standard UI Pattern (Storybook Pack Design System)

Match the `BackpackModal` / `CharacterSheetModal` / `NpcInteractionModal` visual language for all inventory, storage, shop, portal, and modal screens in The Wanderers:

- **Outer shell**: Warm cream paper `#fffaf0`, `border: 3px solid #263349`, `border-radius: 24px`, `box-shadow: 0 6px #263349, 0 24px 60px #18213250`, max-width `~820–860px`.
- **Two-column layout** (`36% minmax(0, 1fr)` collapsing to single column at `<= 680px`):
  - **Left stage**: Soft scenic gradient background (`#ffedd5 → #fff7ed → #b89563` for Pack/Chest/Town; `#d1fae5 → #f0fdf4 → #b89563` for Haven Portal), `border-right: 3px solid #263349`, dark-ink pill eyebrow (`#263349` fill, `#ffe494` gold uppercase text), bold title, scenic SVG backdrop + hand-drawn centerpiece illustration (or zoomed tilted item medallion when a slot is selected), `#fffdf8` inspector card with chunky `#ffdb57` primary / `#fffaf0` secondary buttons, and a `#263349` dark-ink footer band with rounded progress bars and gold `#ffe494` numeric readouts.
  - **Right pane**: Bold title, chunky `#fff0b8`/`#ffdb57` action pills (`Sort`, `Store All`), square `34×34` close button, rounded category/view filter pills (active `#263349` / `#ffe494`), and a **chunky 4-column slot grid** (`#f5eedc` dashed empty slots with subtle index numbers, `#fffdf8` filled slots with `2px solid #263349` + `0 3px #263349`, tilted organic-blob medallion icons tinted `--slot-accent`, and `#263349`/`#ffe494` quantity pills).
- **HUD stickers**: Match the bottom-left vitals sticker (`#fffaf0`, `2px solid var(--ink)`, `0 3px var(--ink)` shadow, rounded pill/sticker geometry, dark-ink `#263349` keycaps with `#ffe494` labels). Keep the top-left Menu control hamburger-only and keep Pack access tucked right above the vitals frame.

## Character Idle Animation Standard

Every character, evolution, and playable hero added to The Wanderers **must** have a distinctive, living idle animation **baked into its 8-frame `idle-strip.png` asset** (`1920×272` — 5 motion frames + 3 blink frames) so it plays cleanly everywhere (in-game canvas, Evolution/Character modals, and asset previews) without relying on a separate overlay:

- **Base Egg (`hero/`)**: 5 gentle breathing/look frames + 3 blink frames.
- **Fire (`hero-ember/`)**: 5 flickering flame-crown & rising spark droplet frames + 3 blink frames.
- **Frost (`hero-frost/`)**: 5 wind-blowing scarf frames + 3 blink frames.
- **Earth (`hero-earth/`)**: 5 creeping & golden-flashing amber root-vein frames + 3 blink frames.
- **Branching Lv. 10 & Lv. 15 Forms (`hero-<formId>/`, 36 total)**: On-demand registered via `ensureBranchHeroVisualSetRegistered(formId)` so lower-end laptops only decode active evolved strips (9 Lv. 10 + 27 unique Lv. 15 forms across `ember`, `frost`, and `verdant`, also published in Blueprint Workshop `character-animations/`).
- **Never ship a raw 4-frame blink-only `idle-strip.png`**: when regenerating via the `character-animation` agent, expand its 4 blink frames into an 8-frame strip with 5 distinctive character-matched idle motion frames before updating `data/heroVisualSet.ts` and bumping `?v=` cache-busters.
- **Reduced motion**: Honor `prefers-reduced-motion` by holding frame 0 in UI previews and skipping ambient loops on canvas.

## Evolution & Character Art Generation Lessons

Follow these rules on the first pass whenever expanding evolutions or generating character/enemy art for The Wanderers:

- **True branching tree (`3 → 9 → 27`), never shared Tier-3 pools**: Every Tier-2 (Lv. 10) form must own **3 exclusive Tier-3 (Lv. 15) apex evolutions** (`EVOLUTION_TIER3_BY_PARENT` — 12 post-Lv. 5 options per element branch). Always pass `currentTier2FormId` into `getEvolutionBranchOptions(affinity, 3, parentTier2FormId)`.
- **Chain `referenceImageDataUrls` to the immediate parent**: Generate Lv. 10 forms from the Lv. 5 portrait, and generate Lv. 15 forms from their **exact Lv. 10 parent portrait** (never back to Lv. 5) so the visual lineage reads cleanly.
- **Mandate bold silhouette transformations on Pass 1**: Never prompt Lv. 15 evolutions as "more shards / longer scarf / bigger mushrooms." Give each sibling a **distinct macro silhouette** (e.g., giant parasol hat, antlered crown, hooded reaper w/ held scythe or staff, astrolabe halo, hurricane vortex ring, or twin mirage/speed afterimages) plus contrast accents (mask/shadowed hood w/ glowing eyes, deep cloak tint) so all 3 siblings stay unmistakable at `58×58` card scale.
- **Avoid egg silhouette bleed on enemies**: Do **not** pass the tall Egg Hero portrait as a reference when generating non-egg enemies (slimes, crawlers, flying units) — it forces their bodies into an egg shape. Describe the fuzzy-charcoal sketchbook style in text and specify a contrasting low/wide/winged silhouette.
- **Never use the backend `enemy` asset class for The Wanderers**: It is hardcoded for Towers of Coreborn watercolor creatures facing left. Use `static-image` (1024×1024, facing right, flat white background, generous margin, no baked shadow/text) and `character-animation` instead.
- **Always dual-publish to Blueprint Workshop (`character-animations/`)**: Writing only to `packages/frontend/public/the-wanderers/hero-<formId>/` leaves the **Character Animations** tab stale. Always write/refresh the matching `packages/backend/src/public/character-animations/wanderers-<formId>/` package (`manifest.json`, `source.png`, `portrait.png`, 4 strips, and 7 `poses/*.png`) titled `<Element> Lv.<N> · <Name> (from <Parent>)`, and delete obsolete workshop folders when removing a character/weapon.
- **Clean white-bg cutouts + safe strip rotation**: Use corner/edge flood-fill transparency (never global color-key) so interior whites on the egg body stay 100% opaque; clamp rotated frames to `240×272` before compositing into strips so wide wings/halos/weapons never throw or clip.
- **Lazy-load branching hero strips**: Only eagerly preload Base Egg + Lv. 5 forms at mount; decode Lv. 10/15 forms on demand via `ensureBranchHeroVisualSetRegistered(formId)` to keep older laptops light.

## Tests

Run all Wanderers frontend tests with:

```bash
bun test packages/frontend/src/components/the-wanderers/__tests__
```

Core test suites live under `__tests__/` covering simulation (`wandererSimulation.test.ts`), gameplay loop (`gameplayLoop.test.ts`), combat foundations (`abilities.test.ts`, `combatFoundations.test.ts`, `combatUtils.test.ts`, `companions.test.ts`, `weaponsArsenal.test.ts`, `meleeSkills.test.ts`, `meleeBehaviors.test.ts`, `rangedProjectiles.test.ts`, `projectileBehaviors.test.ts`, `beamSkills.test.ts`, `comboWeapons.test.ts`, `statusReactions.test.ts`, `spatialFields.test.ts`, `movementAndResources.test.ts`, `companionRelationsAndTriggers.test.ts`), Power Lab (`powerLabCoverage.test.ts`, `powerLabLive.test.ts`, `powerLabC1Validation.test.ts`, `powerLabC2Arena.test.ts`, `powerLabC4Library.test.ts`, `powerLabD1Editor.test.ts`, `powerLabD2Artist.test.ts`, `powerLabD5Network.test.ts`, `sandboxBuilder.test.ts`, `powerStudy.test.ts`), Enemy Lab (`enemyLab.test.ts`), co-op (`coopMultiplayer.test.ts`, `coopWildsSimulation.test.ts`, `coopReliability.test.ts`, `coopPlayback.test.ts`), adaptive resolution (`adaptiveResolution.test.ts`), balance (`balanceCalculator.test.ts`), HUD (`statusIndicators.test.ts`), and audio (`audioMix.test.ts`).
