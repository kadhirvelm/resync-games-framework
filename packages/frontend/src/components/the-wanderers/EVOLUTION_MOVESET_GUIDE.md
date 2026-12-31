# Evolution Tree & Moveset Authoring Guide

Canonical blueprint distilled from the completed **Earth (`verdant-*`) 1 → 3 → 9 evolution tree** (13 forms) and the shared evolution/Power Lab runtime. Read this guide alongside `APEX_EVOLUTION_JUICE_GUIDE.md` before crafting or upgrading movesets for **Fire (`ember-*`)**, **Frost (`frost-*`)**, or future elemental paths.

---

## 1. Why Self-Synergizing, Escalating Movesets Feel Great (Design Philosophy)

The goal of an evolution tree is not to hand the player three isolated buttons with bigger numbers—it is to let the player **assemble a self-synergizing combat machine** across Lv. 10 → Lv. 20 → Lv. 30 where every new skill amplifies what the rest of the kit already does.

### A. Legible Setup → Payoff Loops (Player Cleverness Over Stat Sticks)

- Great action-roguelike kits turn a sequence of inputs into a **readable mini-plan**: create a condition, spot the opening, and cash it in. The payoff feels earned because it depends on timing, positioning, and combination rather than raw damage inflation.
- **`Space` is tactical setup, not just an escape**: Every movement skill creates the element's **Echo** (orbiting `Wisps` for Fire, resting `Crystals` for Frost, planted `Seeds` for Earth). Where you dash, burrow, leap, or warp actively shapes the battlefield for your next cast (mirroring deployable/surface setups in _Dead Cells_).
- **Class abilities are explicit payoffs—and loop feeders**: Every class ability detonates, sprouts, or transforms live Echoes. The most satisfying high-tier abilities **feed back into the loop** via `onKill: "plant"`, `onKill: "reset-movement"`, or impact Echo planting so crisp execution chains straight into the next setup.

### B. Additive Kit Layering (`LMB + Space` → `+RMB` → `+Q` → `+E`)

Because The Wanderers **unlocks a new hotbar slot at each evolution milestone** (Lv. 10 `RMB`, Lv. 20 `Q`, Lv. 30 `E`) while upgrading `Space`, players keep their earlier evolution abilities alongside new ones (similar to _Wizard of Legend_'s Arcana layering and _Hades_'s distinct action sockets). Design each tier with a complementary **combat job** so pressing `Space → RMB → Q → E` combines into one cohesive combo:

| Milestone           | Unlocked Slot            | Kit Role & Escalation Feel                                                                                                                        | Example Earth Self-Combo                                                                                                                                                                                               |
| :------------------ | :----------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------ | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Lv. 10 (Tier 1)** | `RMB` (+ `Space`)        | **Foundation**: Teaches the clean 2-beat Echo loop (plant on `Space` → trigger on `RMB`). Crisp, readable, reliable.                              | `Root Burrow` plants a Seed → `Bramble Surge` sprouts it into a second poison patch.                                                                                                                                   |
| **Lv. 20 (Tier 2)** | `Q` (+ upgraded `Space`) | **Amplifier / Controller**: Adds positioning, crowd control, zone shaping, or Echo empowerment (`sprout`) that supercharges `RMB` and `Space`.    | `Gathering Roots` drags enemies onto a Seed → `Bramble Heart` pulls them in and heals while `Bramble Surge` stacks poison.                                                                                             |
| **Lv. 30 (Tier 3)** | `E` (+ apex `Space`)     | **Climactic Centerpiece**: Adds interactive agency, multi-beat choreography, or arena-transforming physics that cashes in the entire kit's setup. | `Fungal Passage` sows 4 Seeds → `Spore Contagion` + `Royal Mycelium` turns the room into halving corpse-explosion cascades; or `Crag Cataclysm` parks solid boulder walls → `Crag Roll` rams them like billiard balls. |

**Authoring rule for Fire & Frost**: Never give a Tier 2 or Tier 3 form the same job as its parent. If Tier 1 is a seeking-wisp detonator (`Wisp Detonation`), Tier 2 should introduce a new axis (e.g., line faultline, mortar zone, or burn-consuming burst), and each Tier 3 sibling should transform how the player orchestrates orbiting Wisps, burns, and arena space.

### C. Emergent Chain Reactions with Balance Guardrails

Simple, readable rules create emergent chains that make a build feel like a machine the player engineered (like _Dead Cells_ oil→fire/poison spread, _Risk of Rain 2_ proc chains, and _Path of Exile_ clear vs. single-target tuning):

- **Reward crowd-clearing spectacle separately from boss DPS**: Multi-lane cascades (`Tectonic Rupture`), billiard-ball boulder chains (`Crag Cataclysm`), orbiting homing guard missiles (`Solstice Petals`), and corpse-explosion contagion (`Royal Mycelium`) feel explosively powerful against packs while staying inside the `0.6–1.8×` single-target DPS band so bosses still demand positioning and timing.
- **Attenuate runaway loops**: Halve power across cascade generations (`cascadePower`: `1 → 0.5 → 0.25`, capped by `MAX_MYCELIUM_CASCADES_PER_TICK`), consume setup resources on big payoffs (`versus: { consume: true }`, Echo consumption), and cap `sprout` empowerment once per cast.

### D. Escalating Agency, Space, & Feedback (Never Just Bigger Numbers)

Tier 1 → Tier 2 → Tier 3 should feel unmistakably more epic through **four non-numeric levers**:

1. **Player Agency**: Move from fixed-distance dashes (Tier 1) → multi-charge / directional control (Tier 2) → hold-to-charge cursor-aimed leaps, swelling rolls, and accelerating steerable charges (Tier 3).
2. **Spatial Choreography**: Move from single bursts → drifting/shrinking zones & ring aftershocks → painted multi-lane telegraphs with domino cascades, push-out/pull-in waves, and physical barriers/fortresses.
3. **Arena Interaction**: Let Tier 3 skills physically reshape or persist on the floor (solid boulder walls, projectile-blocking obelisk citadels, towering canopies, summoned packs, persistent craters).
4. **Contrastive Impact Feel**: Reserve the biggest hit-stop, screen shake, multi-ring ripples, and bespoke sound cues for apex payoffs—keeping audio capped at 3 concurrent evolution cues and silhouettes readable against ground decals so spectacle never becomes visual noise.

---

## 2. Tree Architecture & File Organization

Every elemental path is a strict **1 → 3 → 9 branching tree** (13 forms per element, 39 total):

- **Tier 1 (Lv. 10, 1 form)**: Establishes the element's core fantasy and **Echo** loop (Movement plants Echo → Class Ability triggers Echo).
- **Tier 2 (Lv. 20, 3 forms)**: Splits into 3 distinct playstyles (e.g., vanguard/juggernaut, caster/zone controller, agile striker/skirmisher). Introduces Echo empowerment and a noticeably upgraded movement mechanic.
- **Tier 3 (Lv. 30, 9 apex forms — 3 exclusive descendants per Lv. 20 parent)**: Every sibling must change **what the player does** (agency, geometry, spatial interaction, or combat loop)—never just larger numbers.

### One-File-Per-Form Layout

Follow the `logic/evolutionSkillDefs/verdant/` pattern when upgrading Fire (`ember/`) or Frost (`frost/`):

```text
logic/evolutionSkillDefs/
  types.ts                # Shared EvolutionStep, EvolutionStrike, EvolutionSproutEmpower, EVOLUTION_VFX_SLOTS, EVOLUTION_CUES
  shared.ts               # burn/chill/poison/stun, volley, plantAtCast, plantOnArrival, statusSeed
  verdant/                # 13 forms: verdant-1.ts .. verdant-worldtree.ts + index.ts barrel
  ember/                  # 13 forms: ember-1.ts .. ember-titan.ts + index.ts barrel
  frost/                  # 13 forms: frost-1.ts .. frost-*.ts + index.ts barrel
```

Keeping one file per form makes per-form tuning, code review, and parallel art/test iteration fast and isolated.

---

## 3. Earth (`verdant-*`) Reference Roster

Use the completed Earth tree as the bar for mechanical variety, Echo interaction, and bespoke feel across all 13 slots of an element:

| Tier           | Form ID             | Name               | Class Ability (RMB/Q/E)                                                                                                    | Space Movement                                                                                         | Signature Reusable Primitive                                                            |
| :------------- | :------------------ | :----------------- | :------------------------------------------------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------- |
| Lv. 10         | `verdant-1`         | Earth Warden       | **Bramble Surge** — 4s poison zone; sprouts all Seeds into 3s patches                                                      | **Root Burrow** — `burrow` tunnel + knockback eruption                                                 | Base Echo loop (`plantAtCast` + `at: "echoes"`)                                         |
| Lv. 20         | `verdant-elder`     | Bramble Elder      | **Bramble Heart** — 4s pulling poison zone + HoT `mend`; Seeds stun                                                        | **Gathering Roots** — `burrow` that pulls enemies toward exit; 2 Seeds                                 | `zone.pull`, `mend` repeats, dual-end Echo planting                                     |
| Lv. 20         | `verdant-cairn`     | Stone Colossus     | **Bedrock Quake** — stun slam + 8-point stone `ring`; kills drop Seeds                                                     | **Quake Burrow** — slow wide `burrow` + 3s `ward` barrier                                              | `visualTheme: "quake"` crater/wave VFX, `onKill: "plant"`                               |
| Lv. 20         | `verdant-bloom`     | Spore Warden       | **Spore Contagion** — big fast cloud that slows & shrinks; all Seeds → static clouds                                       | **Spore Tunnel** — 2-charge fast `burrow` + 2s spore cloud                                             | `driftDecelerates` + `endRadiusRatio`, `sproutAllSeeds: true`, `charges: 2`             |
| Lv. 30 (Elder) | `verdant-worldtree` | Worldtree Avatar   | **Worldtree** — towering 5s canopy zone + pulsing root pulls + HoT; Seeds → saplings                                       | **Rootway** — `burrow` emerging in a healing bloom (`rootway-bloom`)                                   | Overhead depth-sorted canopy (`drawWorldtreeCanopy`), `visualTheme: "worldtree"`        |
| Lv. 30 (Elder) | `verdant-stag`      | Ironwood Regent    | **Ironwood Crown** — 6 swelling 360° waves push out, then 5 shrinking waves pull home + `haste`                            | **Stag Charge** — hold-to-accelerate steerable `bull-rush`, slams on release                           | `minOuterPushRadius`, `singleSpriteScale`, deferred `bull-rush` arrival & cooldown      |
| Lv. 30 (Elder) | `verdant-briar`     | Briar Executioner  | **Briar Guillotine** — pull+stun snare → 0.85s execute blade (`versus: wounded`) + Seed; nearby kills reset Space          | **Briar Ambush** — `shadow-step` behind target + thorn burst; 2 Seeds                                  | `applyBriarGuillotineNearbyKillRefresh`, `versus: { state: "wounded" }`                 |
| Lv. 30 (Cairn) | `verdant-titan`     | Tectonic Monarch   | **Tectonic Rupture** — instant 3-lane `paint-line` cone → rolling crystal cascade                                          | **Monolith Crash** — hold-to-charge cursor-aimed `sky-crash` leap (4.6–14.5u)                          | `line-fan`, `paint-line`, `holdToCharge` leap + trajectory overlay + multi-wave crater  |
| Lv. 30 (Cairn) | `verdant-bastion`   | Rune Citadel       | **Rune Citadel** — 6-pillar 8s fortress blocking enemy shots + barrier refresh on wall cross; all Seeds → 4s mini-citadels | **Obelisk Drop** — `burrow` → 0.5s invulnerable `obelisk-form` → shatter + heavy 4s shield             | `strike.kind: "citadel"`, `strike.kind: "obelisk-form"`, `sproutAllSeeds: true`         |
| Lv. 30 (Cairn) | `verdant-obsidian`  | Geo Behemoth       | **Crag Cataclysm** — stomp + 8 rolling knockback boulders that rest as 10s solid barriers; all Seeds → billiard boulders   | **Crag Roll** — hold-to-swell cursor-aimed `ramming-roll` (5–22u) that rams boulders & explodes        | `boulderFriction`, `billiardLaunchSpeed`, `restAsBarrierSeconds`, `holdToCharge` roll   |
| Lv. 30 (Bloom) | `verdant-myth`      | Grove Archdruid    | **Wild Swarm** — summons 3 temporary poisoning Grove Leshies; all Seeds → extra Leshies + `haste`                          | **Beast Shift** — `transformation` (`visualTheme: "beast-shift"`) sprinting fast over hazards; 3 Seeds | `strike.kind: "summon"` (`isTemporary: true`), custom morph form (`drawBeastShiftForm`) |
| Lv. 30 (Bloom) | `verdant-mycelium`  | Mycelium Sovereign | **Royal Mycelium** — 5s court + double mushroom ring + contagious `infect` that cascades on death at 50% halving power     | **Fungal Passage** — `burrow` firing 3 sideways offshoots that plant Seeds + 4th on emergence          | `strike.infect` + `queueMyceliumCorpseCascade`, `visualTheme: "mycelium"` offshoots     |
| Lv. 30 (Bloom) | `verdant-blossom`   | Solstice Keeper    | **Solstice Petals** — detonates Seeds into homing sticky Day/Night missiles that orbit you for 12s when no foe is near     | **Petal Shift** — fast `delayed-warp` exploding at both ends while scattering 5 Seeds                  | Reusable Power Lab `extendedBehaviors`: `orbit-seeker` + `sticky` + `delayed-explosion` |

---

## 4. Non-Negotiable Mechanical & Balance Invariants

Every new or upgraded skill is verified by `__tests__/evolutionSkills.test.ts` and the cross-character reliability tests:

1. **Echo Compatibility Across Tiers**:
   - Movement creates the element's Echo (orbiting `Wisps` for Fire, `Crystals` for Frost, `Seeds` for Earth).
   - Class ability consumes Echoes via `at: "echoes"` (and optionally empowers the main cast via `sprout`).
   - Any Lv. 10 / 20 / 30 movement of an element must feed any Lv. 10 / 20 / 30 class ability of that same element.
   - Unused Echoes auto-burst after `ECHO_LIFETIME_SECONDS` (`9s`), capped at `MAX_ECHOES` (`5`).
2. **Attack-Ratio Scaling Only**:
   - Author every damage, DoT, and infection value as a ratio of Attack (`scale`, `tick`, `status.power`, `infect.damagePerSecondRatio`). Never author flat damage.
   - `evolutionPotency(level)` (`1.0` at Lv. 10 → `1.6` at Lv. 30) is the sole scaling curve and ignores tier so kept Lv. 10 skills stay viable.
   - Movement runtime damage (`stepMovementRuntimeForTick`) automatically uses live `gameplay.stats.attackDamage` and `empowerEvolutionMovement()` potency scaling.
3. **Sidegrade Single-Target Balance (`0.6–1.8×`)**:
   - Tier 2 and Tier 3 class abilities must stay within `0.6–1.8×` of the Lv. 10 starter average single-target DPS. Make Tier 3 feel monumental through **agency, geometry, AoE/crowd control, Echo combos, and VFX**—not power creep.
4. **Declarative Echo Empowerment (`sprout`)**:
   - When an ability uses `sprout: EvolutionSproutEmpower`, empowerment is capped **once per cast** even with multiple Echoes nearby.
   - Set `sproutAllSeeds: true` **only** when every live Echo (including the trigger Echo) should spawn a discrete world entity (e.g., mini-citadel, stationary boulder, static spore cloud, summoned companion). Leave it omitted/`false` for burst/cascade abilities so a single Echo doesn't double-dip on top of the target.
5. **Movement Protection, Aim, & Evasion Parity**:
   - Every Space movement grants at least `DEFAULT_WANDERER_CONFIG.dodgeDurationSeconds` invulnerability.
   - Targeted movements (`shadow-step`, `flicker-strike`, `position-swap`) automatically fall back to a 4u `blink` when no enemy is within `range` (`logic/evolutionMovement.ts`).
   - **Aim rule (`usesMovementDirectionForCast`)**: Only `holdToCharge` movements aim toward the mouse cursor; default dodge and all other movements follow the Wanderer's running direction.
   - **Variable-duration arrival (`pendingMovementArrival`)**: Held `bull-rush` and `holdToCharge` leaps/rolls automatically defer delayed arrival steps (Echoes, barriers, landing bursts) until actual slam/touchdown via `applyEvolutionMovementEvents()` in `logic/evolutionRuntime.ts`.
   - **Evasion parity (`isPlayerActivelyEvading` in `logic/livePower.ts`)**: Active burrow, airborne leap, phase, obelisk cocoon, bull-rush, cyclone, flicker-strike, and rolling boulders count as evading for Perfect Dodge, slow/pull immunity, and Ink Shard magnetism (while hold-charge windups do not).
6. **Clean State Lifecycle**:
   - Temporary evolution summons (`strike.kind: "summon"`) must set `isTemporary: true` so they never block permanent companion slots.
   - Any new transient runtime state added to `EvolutionRuntimeState` or `PowerLabRuntimeState` must be cleared in both `ascendTowerStaircasePortal()` (`logic/homeTown.ts`) and `revertToPreviousEvolutionMilestone()` (`logic/gameplayLoop.ts`).
7. **Descriptions & Live Tooltips**:
   - Every ability/movement description must mention its Echo combo, any cooldown refund, and exact durations (`4s`, `8s`, etc.) for lasting zones or barriers.
   - If you add a new `EvolutionStrike` kind that grants a barrier, heal, or status, wire its metrics into `collectStepMetrics()` in `views/abilityDescriptionFormat.ts` so hover tooltips show live numbers.

---

## 5. Reusable Primitives Inventory (Reuse Before Inventing!)

Before adding new plumbing for Fire or Frost, check what already exists:

| Desired Mechanic                                                           | Reusable Primitive                                                                                              | Where to Configure / Extend                                                            |
| :------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------- |
| Hold-to-charge cursor-aimed mega leap (`sky-crash`)                        | `mechanic: "leap"` + `holdToCharge: 1`                                                                          | `logic/movementMechanics.ts`, `logic/powerLab/movement/executor.ts`, `waveBRuntime.ts` |
| Hold-to-accelerate steerable charge + slam on release                      | `mechanic: "bull-rush"` + `accelPerSecond` / `maxHoldDurationSeconds`                                           | `executor.ts`, `waveBRuntime.ts` (`bull-rush-slam`), `evolutionRuntime.ts`             |
| Hold-to-swell cursor-aimed rolling boulder/orb                             | `mechanic: "ramming-roll"` + `holdToCharge: 1`                                                                  | `executor.ts`, `waveBRuntime.ts` (`roll-detonate`)                                     |
| Underground tunnel with side offshoots or themed bloom                     | `mechanic: "burrow"` + `visualTheme`                                                                            | `movementMechanics.ts`, `waveBRuntime.ts`, `powerLabVfxRenderer.ts`                    |
| Custom form transformation with morph-in/out sprite                        | `mechanic: "transformation"` + `visualTheme`                                                                    | `movementMechanics.ts`, `executor.ts`, `powerLabVfxRenderer.ts` (`drawBeastShiftForm`) |
| Instant multi-lane ground telegraph → rolling cascade                      | `strike.kind: "paint-line"` + `pattern.kind: "line-fan"`                                                        | `evolutionSkillDefs/types.ts`, `evolutionRuntime.ts`, `combatVfxRenderer.ts`           |
| Swelling/shrinking 360° push-out → pull-in waves                           | Concentric `ring` bursts + `minOuterPushRadius` + `pushFromCenter` + `singleSpriteScale`                        | `verdant-stag.ts`, `evolutionRuntime.ts`                                               |
| Homing sticky missiles that orbit you when idle                            | `strike.kind: "volley"` + `extendedBehaviors: ["orbit-seeker", "sticky", "delayed-explosion"]` + `explosionVfx` | `projectileBehaviors.ts`, `rangedProjectiles.ts`, `verdant-blossom.ts`                 |
| Rolling knockback projectiles that park as solid barriers & billiard-chain | `volley` + `boulderFriction`, `billiardLaunchSpeed`, `restAsBarrierSeconds`, `stationarySeconds`                | `rangedProjectiles.ts`, `verdant-obsidian.ts`                                          |
| Decelerating / shrinking drifting ground zone                              | `strike.kind: "zone"` + `drift`, `driftDecelerates: true`, `endRadiusRatio`                                     | `gameplayLoop.ts` (`moveGroundHazard`), `verdant-bloom.ts`                             |
| Contagious DoT + halving corpse explosion cascades                         | `strike.infect: EvolutionInfect`                                                                                | `gameplayLoop.ts`, `evolutionRuntime.ts` (`queueMyceliumCorpseCascade`)                |
| Projectile-blocking pillar fortress + wall-cross barrier                   | `strike.kind: "citadel"` + `strike.kind: "obelisk-form"`                                                        | `logic/runeCitadel.ts`, `combatVfxRenderer.ts`                                         |
| Temporary elemental summons                                                | `strike.kind: "summon"` (`isTemporary: true`)                                                                   | `evolutionRuntime.ts`, `data/companionVisualSet.ts`                                    |
| Execute / status-payoff bursts                                             | `strike.versus: { state: "burn" \| "chill" \| "poison" \| "wounded", multiplier, consume? }`                    | `gameplayLoop.ts` (`applyBurstVersus`)                                                 |
| Kill-triggered Echo planting or Space reset                                | `step.onKill: "plant" \| "reset-movement"`                                                                      | `evolutionRuntime.ts`                                                                  |
| Hold-to-charge ability (`projectile` cannonball or `inhale-burst` vacuum)  | `ability.charge: EvolutionAbilityChargeSpec`                                                                    | `logic/evolutionAbilityCharge.ts`, `views/canvas/evolutionVfxRenderer.ts`              |
| Sky barrage / meteor rain storm (caster-following or stationary)           | `strike.kind: "sky-barrage"` + `createSkyBarrage` / `stepSkyBarrages`                                           | `logic/skyBarrage.ts`, `views/canvas/evolutionVfxRenderer.ts`                          |
| Rising/sinking turret pillar formation (crown arc firing at nearby foes)   | `strike.kind: "pillar-formation"` + `createPillarFormation` / `stepPillarFormations`                            | `logic/pillarFormation.ts`, `views/canvas/evolutionVfxRenderer.ts`                     |
| Chain-hopping spirit/phantom bouncing between distinct enemies             | `strike.kind: "chain-phantoms"` + `stepChainPhantoms` / `pickChainPhantomTarget`                                | `logic/chainPhantoms.ts`, `views/canvas/evolutionVfxRenderer.ts`                       |
| Grounded beacon anchors + cursor-targeted reduced-cooldown beacon hop      | `strike.plantBeacon: EvolutionBeaconSpec` + `visualTheme: "starfall-hop"`                                       | `logic/starfallStars.ts`, `views/canvas/evolutionVfxRenderer.ts`                       |
| Contagious death-spread + on-death companion raise curse                   | `strike.deathCurse: EvolutionDeathCurse`                                                                        | `logic/evolutionSkillDefs/types.ts`, `logic/gameplayLoop.ts`                           |

---

## 6. Bespoke Art, VFX, & Audio Checklist

Follow `APEX_EVOLUTION_JUICE_GUIDE.md` §3 for the full Workshop generation workflow (`POST https://localhost:8080/agent/assets/generations`, `assetClass: "static-image"`, `--cacert .certs/localhost.pem`, edge flood-fill cutout—never global color-key):

1. **VFX Slots**: Add new filenames to `EVOLUTION_VFX_SLOTS` (`logic/evolutionSkillDefs/types.ts`), save PNGs under `packages/frontend/public/the-wanderers/vfx/evolution-skills/`, and wire paired preloading in `preloadEvolutionSkillArt()` (`data/evolutionSkillArt.ts`) so art stays lazy-loaded per equipped form.
2. **Ground vs. Overhead Layering**: Register flat ground decals/telegraphs in `GROUND_ATTACK_VFX_SLOTS` (`views/canvas/combatVfxRenderer.ts`); leave rising eruptions/spires on the overhead layer. Expand `boundMult` for wide ripple effects so they never clip near viewport edges, and always keep `ctx.save()` / `ctx.restore()` balanced.
3. **Chunky Cel-Shaded Icons (`256×256` RGBA)**: Match `weapons/punch/icon.png`, `movement/dodge.png`, and `abilities/evolution/verdant-1.png`. Register custom movement icons in `EVOLUTION_MOVEMENT_ICON_OVERRIDES` (`data/movementVisualSet.ts`).
4. **Audio Cues**: Register any new `evo-*` cues in `EVOLUTION_CUES` (`evolutionSkillDefs/types.ts`) and `THE_WANDERERS_AUDIO_SPECS` (`data/audio.ts`).
5. **Media Cache Headroom**: Verify `visualSetResolver.test.ts` stays green (`DEFAULT_MEDIA_CACHE_MAX_BYTES = 256 MiB`) so combat strips never evict mid-fight.
6. **Compendium & Evolution Gem Tree**: New/edited evolutions appear automatically in **Escape → Compendium → Evolutions** (and **Gems → Gem trees**) from `EVOLUTION_CLASS_CATALOG`, `EVOLUTION_BRANCH_ORDER`, and `EVOLUTION_TIER3_BY_PARENT` (`logic/evolutions.ts`). Ensure every form has:
   - Its lineage parent/child IDs wired cleanly (`1 → 3 → 9` per element — no orphan or shared Tier-3 forms).
   - A unique evolution orb sprite registered in `EVOLUTION_ORB_KEY_BY_FORM_ID` (`data/pickupVisualSet.ts`) so sighted/recorded gem tree nodes show distinct art.
   - Its portrait and 8-frame `idle-strip.png` registered in `data/heroVisualSet.ts` for the live stage preview.
   - Accurate `name`, `tagline`, `mechanicalNote`, `description`, `classAbility`, and `movementAbility` copy (used directly by the Compendium inspector and spoiler-safe search).
   - **Never hardcode or infer unvisited offers** into the Compendium — only actual `evolutionGemPickups` or chosen evolutions unlock tree nodes.

---

## 7. Fire (`ember-*`) Path Upgrade Roadmap

When starting the Fire path pass, split `logic/evolutionSkillDefs/ember.ts` into `logic/evolutionSkillDefs/ember/ember-*.ts` + `index.ts` (matching `verdant/`). Keep the exact 1 → 3 → 9 lineage defined in `logic/evolutions.ts` (`EVOLUTION_TIER3_BY_PARENT`):

- **Tier 1 (Lv. 10)**: `ember-1` (**Ember Wisp**) — `Wisp Detonation` / `Blaze Trail` (orbiting Fire Wisp foundation; seeking burn detonation).
- **Branch A — Juggernaut (`ember-titan`, Cinder Titan)** → `Molten Faultline` / `Magma Charge` (`bull-rush`):
  - `ember-inferno` (**Inferno Maw**) — `Cataclysm` (hold-to-inhale wisps/foes → colossal scorched blast) / `Inferno Leap`.
  - `ember-obsidian` (**Obsidian Warlord**) — `Basalt Crown` / `Warlord Stampede` (prime candidate for basalt barrier/fortress or eruption stampede).
  - `ember-caldera` (**Caldera Colossus**) — `Walking Volcano` / `Magma Roll` (prime candidate for `holdToCharge` lava `ramming-roll` leaving magma pools).
- **Branch B — Pyromancer (`ember-pyro`, Pyre Caller)** → `Pyre Mortar` / `Flashpoint Retreat` (`backstep`):
  - `ember-sovereign` (**Solar Sovereign**) — `Newborn Sun` / `Solar Wheel` (drifting gravity sun + supernova + fiery cyclone).
  - `ember-archmage` (**Flame Archmage**) — `Five-Orb Orbit` / `Arcane Drift` (prime candidate for `orbit-seeker` + `delayed-explosion` fire orbs).
  - `ember-hellfire` (**Bluefire Wraith**) — `Bluefire Curse` / `Wisp Walk` (prime candidate for contagious bluefire `infect` + curse rupture + custom wisp `transformation`).
- **Branch C — Striker (`ember-comet`, Ash Runner)** → `Comet Flare` / `Comet Dash` (`reset-dash`):
  - `ember-phoenix` (**Phoenix Ascendant**) — `Phoenix Barrage` / `Phoenix Flight` (piercing boomerang feathers + custom phoenix `transformation` dive).
  - `ember-meteor` (**Starfall Striker**) — `Starfall` / `Meteor Streak` (tracking starfall telegraph + `delayed-warp` multi-Cinder streak).
  - `ember-blitz` (**Wildfire Blitz**) — `Wildfire Lash` / `Wildfire Flash` (`flicker-strike` chain + kill-reset loop).

---

## 8. Verification Commands

Run after every form or batch of forms:

```bash
bun run lint:fix
bun run check
cd packages/frontend && bun test src/components/the-wanderers/__tests__/evolutionSkills.test.ts
cd packages/frontend && bun test src/components/the-wanderers/__tests__/compendium.test.ts
cd packages/frontend && bun test src/components/the-wanderers/__tests__
bun test scripts/__tests__/agentRouting.test.ts
```
