# Boss Animation Pipeline Guide (`the-wanderers`)

Repeatable steering guide for turning one hand-drawn boss base image (+ optional separate particle/VFX drawings) into a complete, performant, game-ready animated boss package.

## 1. Folder Layout & Naming

Store runtime boss assets under:

```text
packages/frontend/public/the-wanderers/enemies/<bossKey>/
  portrait.png                    # 512×512 static reference & Workshop card portrait
  intro-strip.png                 # 6 frames × 512×512 (3072×512) · ~1.55s one-shot taunt/roar cutscene
  idle-strip.png                  # 6 frames × 512×512 (3072×512) · looping
  walk-strip.png                  # 6 frames × 512×512 (3072×512) · looping
  hit-strip.png                   # 3 frames × 512×512 (1536×512) · one-shot
  roar-strip.png                  # 4 frames × 512×512 (2048×512) · phase transition / ward / rebirth
  death-strip.png                 # 5 frames × 512×512 (2560×512) · one-shot
  attack-<moveSlug>-strip.png     # 4–6 frames × 512×512 · one-shot per move in the boss's deck
  particles/                      # Optional user-supplied VFX sprites (never baked into body strips!)
    <vfxSlug>.png                 # e.g. shockwave-ring.png, fissure-crack.png, meteor.png, shard.png
```

Use lowercase kebab-case matching the boss ID/slug: `mossroot-golem`, `frostbound-monolith`, `cinder-wyrm`, `astral-archon`.

## 2. Canvas, Cutout & Anchor Rules

- **Source art**: Hand-drawn PNG at `1024×1024` or `1536×1536`, 3/4 top-down, facing right, fuzzy charcoal outline, flat soft fills, no baked ground shadow, no text, no VFX.
- **Runtime cell size**: **`512×512` px** per frame (keeps bosses razor-sharp while limiting decoded RGBA memory to `1 MiB` per frame).
- **Pivot**: Bottom-center baseline `{ x: 0.5, y: 472 / 512 }`, matching `actorsRenderer.ts` ground circle placement.
- **Shared scale normalization**: Compute the crop scale once from the boss's `portrait.png` bounding box (`maxW = 448`, `maxH = 424`), then align every clip (`idle`, `walk`, `hit`, `roar`, `death`, and every `attack-*`) to that same visual scale and baseline so the boss never pops in size between states.
- **Safe cutouts**: Use **edge/corner flood-fill transparency** only (never global color-key) so interior whites (snow caps, ice highlights, bone, glowing eyes) stay 100% opaque. Add a 1px luminance feather only on white-halo pixels touching transparent background.
- **No baked VFX**: Keep rocks, lasers, shockwaves, dust clouds, flames, and debris **out** of the boss body strips. Separate particle PNGs live under `particles/` and are layered procedurally by the renderer.
- **Facing**: Keep `defaultFacing: "right"` and `allowMirrorX: true`. Note any asymmetric marks that shouldn't be mirrored.

## 3. Required Core Clips (Every Boss)

| Slot ID    | File              | Frames | Timing        | Loop    | Trigger                                                                                                                   |
| ---------- | ----------------- | -----: | ------------- | ------- | ------------------------------------------------------------------------------------------------------------------------- |
| `portrait` | `portrait.png`    |      1 | —             | —       | Workshop cards, UI, Boss Lab preview                                                                                      |
| `intro`    | `intro-strip.png` |      6 | `~1550ms`     | `false` | Arena entrance (`bossRevealSeconds > 0`, played after `0.53s` camera pan-in) — boss & nearby players are **untouchable**! |
| `idle`     | `idle-strip.png`  |      6 | `170–200ms/f` | `true`  | Dormant & standing ready                                                                                                  |
| `walk`     | `walk-strip.png`  |      6 | `110–140ms/f` | `true`  | Heavy stomp/hover movement (`velocity > 0.12`)                                                                            |
| `hit`      | `hit-strip.png`   |      3 | `75–95ms/f`   | `false` | Hit recoil (`hitFlashSeconds > 0`)                                                                                        |
| `roar`     | `roar-strip.png`  |      4 | `130–160ms/f` | `false` | Phase transitions (`roar-shockwave`, `ward-pylons`, `rebirth-bar`)                                                        |
| `death`    | `death-strip.png` |      5 | `120–160ms/f` | `false` | Boss defeat sequence                                                                                                      |

### Boss Intro Cutscene Standard (`intro`, `2.65s` total)

Implemented via `logic/bossIntroCutscene.ts` and `views/BossIntroCutsceneOverlay.tsx` (`BOSS_REVEAL_DURATION_SECONDS = BOSS_INTRO_CUTSCENE_SECONDS = 2.65`):

- **1. Show scale & silhouette immediately** — dormant boss looms on its arena pedestal; crossing the arena circle wakes it.
- **2. Camera takeover (`0.00–0.53s`)** — controls lock, player becomes invulnerable, deep-ink letterbox bars slide in, and the camera smoothly pans & zooms (`1.32×` on the canvas transform so `terrainCache` never rebuilds) onto the crouching boss (holding `intro-strip.png` frame 0). Only pulls in players within `bossZoneRadius + 5` so distant co-op teammates stay uninterrupted.
- **3. Bold title slam & full roar (`0.53–2.08s`)** — `BossIntroCutsceneOverlay` slams the uppercase boss name + subtitle pill in the lower third while the boss plays its full `~1.55s` `intro-strip.png` roar, shockwave ring, biome-tinted vignette, and roar screen shake. **Mount `BossIntroCutsceneOverlay` directly under `.screen`**, never inside a `transform`-ed container like `.topStack` (CSS traps `position: fixed` descendants inside transformed ancestors).
- **4. Smooth return (`2.08–2.65s`)** — letterbox bars & title fade out, camera returns to the player, the clean Boss HP bar appears, and combat begins. Honor `prefers-reduced-motion` (no zoom, shake, or slam scale).
- **5. Untouchable during intro** — boss takes **0 damage** and players take **0 damage** while `bossRevealSeconds > 0`.

### Combat Feel & Difficulty Design Rules (Every Boss)

Grounded in tuning **Mossroot Golem** against the player's evasion budget (`4.8 u/s` walk, `3.0 u` i-frame dodge on a `0.85 s` cooldown):

- **No phase announcements in-game** — never show floating `"PHASE SHIFT!"` text, `"Phase 2"` toasts, or `P2/3 (...)` suffixes on the Boss HP bar. Let escalation communicate through the roar animation, shockwave, faster pace, and new attack/closer.
- **Snappy wind-ups (avoid double telegraphs)** — keep `telegraphSeconds` around `0.44–0.52 s` and signature fuses tight (`donut-ring ~0.62 s`, `fissure-lines ~1.0 s`, `leap-slam ~0.62 s`) so walking alone cannot cross the danger zone before impact.
- **Track live until commit** — `stepBossEncounter` tracks the player's position during telegraph wind-ups and locks aim only in the final **`0.18 s`** (plus steps forward during close-range melee slams) so lazy circle-strafing cannot dodge every move.
- **Tempo matched to the player's dodge** — pair `attackCooldownSeconds` near or below the `0.85 s` dodge cooldown (`~0.72 s` for aggressive bosses) with chase speeds close to player walk speed (`~4.45 u/s` × rising phase `paceMultiplier`, e.g., `1.12 / 1.28 / 1.44`).
- **Skip artificial vulnerability naps unless earned** — set `recoveryWindowSeconds: 0` and `attacksBeforeRecovery: 0` (and omit `baitable-dash-stun`) when a stationary exhausted stun feels unnatural; keep pressure continuous.
- **Tight, predictable cycles (2–3 moves per phase)** — prefer small, readable phase loops over bloated move decks so players can learn and anticipate each phase's rhythm.
- **Every boss needs an escalating ranged-reactive gap-closer** — give each phase a closer (`leap-slam` jump, `triple-dash-chain` slide, `teleport-ambush`, or burrow emerge) with a dedicated animation clip. `stepBossEncounter` tracks `rangedPressure` (spiking on ranged hits `> 4.2 u` and kiting `> 5.5 u`), speeds cooldown ticking `1.6×`, and forces the phase's closer after a `1.15 s` internal guard. Escalate across phases (e.g., _Mossroot Golem_: Phase 1 **`leap-slam`** → Phase 2 & 3 **`triple-dash-chain`**).
- **Quick Boss Preview (`logic/bossPreview.ts`)** — register every Wilds boss in `BOSS_PREVIEW_PRESETS` (tier-matched level, evolution, items, and `LMB`/`Q`/`E` weapons, spawning dormant just west of the arena facing east) so creators can test the intro cutscene and fight in 2 clicks from **Esc → Creator labs**.

### Motion Cadence Rules

- **`intro`**: Distinct dramatic stance (rise tall, chest-beat/roar, wing flare) that clearly says "boss!" before frame 1 of combat.
- **`idle`**: Subtle living motion specific to the boss (heavy breathing + shifting moss/glow/floating hands/wing tuck). Never ship a static frozen strip.
- **`walk`**: Clear weight shift (left foot stomp → center settle → right foot stomp → center settle; or figure-8 float for flying/levitating bosses).
- **`hit`**: Frame 1 sharp recoil lean-back, Frame 2 compressed brace, Frame 3 rebound toward neutral.
- **`roar`**: Frame 1 crouch inhale → Frame 2–3 full chest/wing/arm flare roar → Frame 4 recover. Matches the `chargingRoar` telegraph window (~1.0s)!
- **`death`**: Frame 1 stagger back → Frame 2 crack/kneel → Frame 3–4 slump collapse → Frame 5 settled defeat pose.

## 4. Per-Moveset Attack Clips (`attack-<moveSlug>-strip.png`)

Every boss gets **one dedicated attack clip per move in its active `tuneWildsBoss` deck** (`logic/wildsRun.ts`). Structure every attack strip with **4–6 frames** (`loop: false`):

1. **Anticipation / wind-up (1–2 frames, `140–200ms/f`)** — unmistakably different silhouette from idle; lines up with `telegraphRemainingSeconds > 0`.
2. **Release / impact peak (1–2 frames, `90–120ms/f`)** — maximum extension, slam, beam brace, or dash streak.
3. **Follow-through / hold (1 frame, `110ms`)** — brief weight sell at peak.
4. **Recover settle (1 frame, `120ms`)** — transition back to neutral.

### Boss Gap-Closer Rule (Every Boss)

Every boss must include at least one **gap-closer** (`leap-slam`, `triple-dash-chain`, `teleport-ambush`, or burrow emerge) with a clear wind-up/landing telegraph so ranged players cannot kite them indefinitely. Pair it with a dedicated charge/leap/dash animation clip (`attack-leap-slam-strip.png`, `attack-triple-dash-chain-strip.png`, etc.) and keep each phase to a tight, readable 2–3 move cycle.

### Current Wilds Boss Movesets (Ground Truth from `tuneWildsBoss`)

1. **`mossroot-golem` (Act 1 · Earth · Lv. 10)**
   - `attack-leap-slam-strip.png` — _Seismic Leap Slam_ (Phase 1 gap-closer): deep coiled jump-charge crouch → spring skyward with boulder fists raised → airborne slam crash onto target crater
   - `attack-root-slam-strip.png` — _Colossal Root Slam_: raise both giant stone arms high overhead → crash straight down into the floor
   - `attack-donut-ring-strip.png` — _Donut Ring_: plant fists wide into the ground, bracing as shockwave expands outward
   - `attack-fissure-lines-strip.png` — _Fissure Lines_: rear back one arm, uppercut/pound ground forward to split earth lines
   - `attack-triple-dash-chain-strip.png` — _Triple Dash Chain_ (Phase 2 & Phase 3 gap-closer): drop shoulder low into bull-charge stance, leaning heavily right
   - Transitions: `roar-strip.png` (Phase 2 & Phase 3 `roar-shockwave`)

2. **`frostbound-monolith` (Act 2 · Frost · Lv. 20)**
   - `attack-sniper-lockon-strip.png` — _Sniper Lock-On_: align twin floating hands straight forward into a pinpoint targeting frame
   - `attack-sweeping-lasers-strip.png` — _Sweeping Lasers_: spread both hands wide outward in an arcing channel pose
   - `attack-arena-wall-sweep-strip.png` — _Arena Wall Sweep_: raise monolith tall, hands sweeping horizontally edge-to-edge
   - `attack-rotating-cross-laser-strip.png` — _Rotating Cross Laser_: cross hands/runes tightly over core, then snap into 4-way X brace
   - Transitions: `roar-strip.png` (`ward-pylons` at 50% HP, `roar-shockwave` at 25% HP)

3. **`cinder-wyrm` (Act 3 · Fire · Lv. 30)**
   - `attack-fissure-lines-strip.png` — _Fissure Lines_: rear wing & jaw back, slam foreclaw/snout forward along ground
   - `attack-triple-dash-strip.png` — _Triple Dash Chain_: fold wings tight into arrow/diving lunge toward right
   - `attack-meteor-cataclysm-strip.png` — _Meteor Cataclysm_: rear head straight upward, wings flared, roaring skyward
   - `attack-safe-zone-cataclysm-strip.png` — _Safe Zone Cataclysm_: coil upward hovering with wings cupped inward, charging core
   - Transitions: `roar-strip.png` (`roar-shockwave` for Phases 2 & 3)

4. **`astral-archon` (Finale · Astral · Lv. 30)**
   - Reuses the exact clip slugs above (`fissure-lines`, `sweeping-lasers`, `donut-ring`, `triple-dash-chain`, `arena-wall-sweep`, `sniper-lockon`, `meteor-cataclysm`, `safe-zone-cataclysm`, `rotating-cross-laser`) plus `roar-strip.png` for `ward-pylons` and `rebirth-bar`.

## 5. Repeatable Keyframe Generation & Assembly Steps

1. **Normalize the base image first**: Cut out background (if opaque) via edge flood-fill, crop tightly, save `portrait.png` at `512×512` anchored at `{ x: 0.5, y: 472/512 }`.
2. **Generate only key poses (never ask image models for multi-frame sprite sheets)**:
   - Pass **only the boss's own `portrait.png`** as `referenceImages` (never the Egg Hero, to avoid silhouette bleed).
   - Prompt for a **single pose** on pure flat `#FFFFFF` background, matching the exact charcoal outline, colors, proportions, and zero baked shadow/VFX/text.
   - Typical minimum generated poses per boss: `2` walk stride poses + `1` hit recoil + `1` roar + `1` death collapse + `1–2` keyframes (wind-up & strike) per unique move.
3. **Assemble strips deterministically with `sharp`**:
   - Flood-fill remove white background with 1px halo feathering.
   - Scale every pose to match the base `portrait.png` scale factor and clamp inside `512×512` cells before compositing so wide wings/arms never clip.
   - Layer clean squash/stretch, anticipation tilt, and vertical offsets for in-between frames.
4. **Visually inspect every strip** (`read` on each `*-strip.png`): verify zero white fringes, zero opaque background blocks, zero clipping at cell borders, and consistent proportions across frames.
5. **Handle separate particle files (`data/bossParticleSet.ts`)**: When the user supplies separate PNGs for rocks, fissures, shockwaves, meteors, webs, dust, or shards, normalize them into `particles/<vfxSlug>.png` (`256×256` or `512×512` transparent RGBA) and register each shipped file in `BOSS_PARTICLE_PATHS` inside `data/bossParticleSet.ts`. Only list files that actually exist on disk so the browser never sends 404s; `ensureBossVisualSetRegistered` preloads them lazily alongside the boss, `tagBossVfxOutputs` tags emitted projectiles/hazards/effects in `gameplayLoop.ts`, and `bossBodyShapes.ts`, `actorsRenderer.ts`, and `combatVfxRenderer.ts` automatically swap in sprites with seamless procedural fallback.
6. **Wire into code & Blueprint Workshop**:
   - Register the boss `VisualSetDefinition` in `data/enemyVisualSet.ts` with `idle`, `walk`, `hit`, `roar`, `death`, and every `attack-<moveSlug>` slot.
   - Bind `visualSetKey` on the boss spawn in `data/regionContent.ts` (and pass it through `logic/gameplayLoop.ts` for `REGION_CONSTRUCT_BOSS_SPAWNS`).
   - Resolve the active move slug in `views/canvas/actorsRenderer.ts` when `enemy.bossConstruct && enemy.bossRuntime` is active (falling back to `"attack"` → `"idle"` if a move clip isn't authored yet).
   - Verify the boss automatically moves from **Awaiting custom art** into the live **Enemy animations** tab (`components/assets/enemyAnimationCatalog.ts`) with **every clip tab** (`Idle`, `Walk`, `Hit`, `Roar`, `Death`, and each `Attack: <move>`) clickable and scrubbable.

## 6. Memory Budget & Lazy Loading

At `512×512` RGBA (`1 MiB/frame`), one full boss with ~40 total frames across all clips uses **`~40 MiB` decoded**.
The shared cache (`DEFAULT_MEDIA_CACHE_MAX_BYTES`) is **`224 MiB`**.

- **Do NOT eagerly preload all 4 bosses at mount.**
- Preload a boss only when entering its biome / boss approach room (or lazily on first view in the **Enemy animations** tab) and let the LRU cache evict the previous act's boss when moving east.
- Keep `attack-*` strips to **4–5 crisp frames** rather than 8–12 redundant frames so each full boss stays comfortably under `35–45 MiB`.

## 7. Verification Checklist (Before Reporting Done)

- [ ] Every strip exists at exact `N × 512` width by `512` height with clean transparent edges.
- [ ] Every strip inspected visually with `read` (no clipping, no halos, consistent scale).
- [ ] Boss has `idle`, `walk`, `hit`, `roar`, `death`, and one `attack-<moveSlug>` clip per move in `tuneWildsBoss`.
- [ ] Boss follows the **Combat Feel & Difficulty Design Rules** above (no phase announcements, tight readable 2–3 move cycles, live aim-tracking wind-ups, escalating ranged-reactive gap-closer, registered in `logic/bossPreview.ts`).
- [ ] When adding a new clip or signature attack, update `enemyVisualSet.test.ts` (strip list + lazy rendition count) and `bossLab.test.ts` (`ALL_BOSS_SIGNATURE_ATTACKS` count).
- [ ] Separate user particle PNGs live under `particles/` and are not baked into body strips.
- [ ] Boss appears with all clip tabs in **Blueprint Workshop → Enemy animations**.
- [ ] **Compendium bestiary parity**: Bosses, Alphas (`isAlpha: true`), and seeded variants (`dealWildsEnemies`) auto-register in the Compendium — bind `visualSetKey` on the spawn in `data/regionContent.ts` for the portrait, and optionally add `compendiumNote` / `compendiumCounterplay` right on the spawn (falls back to `FIELD_NOTES` / behavior copy automatically; no hardcoded counts to bump in `__tests__/compendium.test.ts`).
- [ ] Verify:
  - `cd packages/frontend && bun run check`
  - `cd packages/frontend && bun test src/components/the-wanderers/__tests__ src/components/assets/__tests__`
  - `bun test scripts/__tests__/agentRouting.test.ts`
  - `bun run lint`
