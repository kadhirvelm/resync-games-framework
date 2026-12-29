# Level 30 Apex Evolution Feel & VFX Guide

Reference blueprint distilled from **Tectonic Monarch** (`verdant-titan`) so every remaining Level 30 evolution feels genuinely monumental — while staying inside the single-target balance rules enforced by `__tests__/evolutionSkills.test.ts`.

For the full **1 → 3 → 9 evolution tree moveset guide**, complete 13-form Earth reference roster, reusable primitives inventory, and **Fire (`ember-*`) path roadmap**, read **`EVOLUTION_MOVESET_GUIDE.md`** first.

> **Core rule:** Tier 3 skills stay **sidegrades in raw single-target damage (`0.6–1.8×` of Lv. 10)**, but should feel **unmistakably grander** through agency, anticipation, spatial drama, ground interaction, and bespoke hand-drawn art.

---

## 1. Space (Movement) — Make Movement an Event

Instead of a fixed-distance hop with a tiny burst at the end:

- **Give the player interactive agency (hold-to-charge / steer):**
  - Holding `Space` scales reach, height, blast radius, damage ratio, and visual tension continuously (e.g., `Monolith Crash`: `4.6u → 14.5u` over `1.25s`, `peakHeight: 5.8u → 11.5u`, `slamRadius: 3.0u → 4.8u`, `slamDamageRatio: 1.1x → 1.9x`).
  - Aim where the **mouse cursor** points (falling back to WASD/facing only when no cursor is hovered), tracking cursor movement instantaneously while held so aim is decoupled from WASD.
  - Always support a clean quick-tap minimum and a failsafe release when the key is no longer held.
- **Draw live ground anticipation while charging:**
  - Crouch/squash the character deeper with intensifying horizontal rumble.
  - Render a dynamic ground-plane trajectory arc and expanding target zone shifting colors from base element → warm apex → bright gold/white at full charge.
- **Break the frame with silhouette & height:**
  - Keep the **camera grounded** over the battlefield so vertical motion actually reads.
  - Use dramatic easing (e.g., `sky-crash` curve in `logic/movementMechanics.ts`): fast launch high **above the top edge of the viewport** → brief hangtime over the target → accelerating vertical dive with speed/meteor streaks and stretch.
  - Show a shrinking grounded shadow + tightening bullseye ring on the target crater, plus a top-edge indicator chevron while off-screen.
- **Defer cooldown & protect the commitment:**
  - Pause cooldown/recharge via `deferredCooldownAbilityId` until touchdown/completion.
  - Keep `playerInvulnSeconds` active for the entire committed flight and landing beat.
  - Plant the element's **Echo** (Seed / Cinder / Crystal) and emit the impact audio cue + scaled screen shake on **actual touchdown**, never on a fixed timer that drifts when charged.
- **Make the ground react physically:**
  - Layer impact VFX from the floor up:
    1. Vertical/directional entry shock column or slash streak + brief pit flash.
    2. Persistent hand-drawn crater/decal (`evo-quake-crater`) with short tremor.
    3. Racing radial cracks/fissures with glowing inner seams.
    4. **3–4 staggered expanding ground-ripple waves** (dark trough shadow + pale crest + energy line + sprite wave + pebbles/debris hopping up as each wave passes under them).
    5. Billowing dust puffs, flying chunks, sparks, and scaled screen shake.
  - Expand `boundMult` in `combatVfxRenderer.ts` (`~2.8×` for wide ripples) so outer waves never clip early near viewport edges.

---

## 2. Class Ability (`RMB` / `Q` / `E`) — Telegraph → Cascade → Payoff

Instead of spawning a single small explosion immediately at the player:

- **Paint the battlefield immediately on press (`delay: 0`):**
  - Use a pure-visual telegraph beat (`strike.kind: "paint-line"`, zero damage) that **snaps outward along the ground** over `~0.16s` with a bright traveling spark tip.
  - Build anticipation during the fuse (`~0.55–0.65s`): pulse brightness, warm glow bed underneath, and subtle tremor right before detonation.
- **Use bold, wide multi-lane geometry:**
  - Favor memorable shapes over single-point AoEs: e.g., `pattern.kind: "line-fan"` (`branches: 3`, `spreadRad: 1.04`, `startDistance: 1.05`) fanning three distinct lanes cleanly from the caster's feet.
- **Detonate in a rolling staggered cascade:**
  - Fire bursts outward along every lane (`stagger: ~0.08–0.09s`) so the explosions ripple like dominoes instead of one flat pop.
  - Pair each burst with knockback, a short stun/control rider, subtle seismic screen shake, and `onKill: "plant"` to keep the Echo loop flowing.
- **Tie Echo combos to the new apex art:**
  - Update both `sprout.vfx` and the `at: "echoes"` step to use the new signature burst sprite so consuming Echoes feels just as explosive as the main cast.

---

## 3. Bespoke Blueprint Workshop Art Pipeline

Never leave a Level 30 apex reusing generic Tier-1 sprites like `evo-stone` or `evo-fissure`. Give each form **3 tailored assets** matching its hero portrait's silhouette and accent palette (e.g., Tectonic Monarch's golden crystal crown + mossy slate boulders):

1. **Ground telegraph strip** (`public/the-wanderers/vfx/evolution-skills/evo-<theme>-line.png`, `768×288` RGBA)
   - Horizontal left→right orientation so canvas rotates cleanly by `-worldAngleRad`.
   - Reference both the form's portrait and a style-matched ground decal (e.g., `evo-quake-crater.png`).
2. **Signature explosion / eruption burst** (`public/the-wanderers/vfx/evolution-skills/evo-<theme>-burst.png`, `512×512` RGBA)
   - Dramatic upward/radial silhouette incorporating the hero's signature material (crystals, magma plumes, aurora blades, roots, etc.).
3. **Refreshed chunky ability & movement icons** (`public/the-wanderers/abilities/evolution/<formId>.png` & `public/the-wanderers/movement/evolution/<formId>.png`, `256×256` RGBA)
   - Simple, bold cel-shaded silhouettes matching `weapons/punch/icon.png`, `movement/dodge.png`, and `abilities/evolution/verdant-1.png` (1 base color + 1 clean shadow band + 1 tiny white pill highlight; no realism/cross-hatching).
   - Register custom movement icons in `EVOLUTION_MOVEMENT_ICON_OVERRIDES` (`data/movementVisualSet.ts`) so Space doesn't fall back to a generic mechanic icon like the green winged boot (`leap.png`).

**Generation & cleanup rules:**

- Generate via the running local backend: `POST https://localhost:8080/agent/assets/generations` (`assetClass: "static-image"`, `--cacert .certs/localhost.pem`). Never add per-game generation scripts.
- When an output comes back on flat white, remove it with **edge flood-fill transparency** + soft 1-pass defringe (never global color-key, so interior white highlights stay opaque).
- Register new VFX slots in `EVOLUTION_VFX_SLOTS` (`logic/evolutionSkillDefs/types.ts`).
- Auto-preload paired slots together in `data/evolutionSkillArt.ts` (lazy-loaded only when the form is equipped).
- Put flat ground decals in `GROUND_ATTACK_VFX_SLOTS` (`views/canvas/combatVfxRenderer.ts`) and towering eruptions on the overhead layer.
- Always provide crisp procedural canvas fallbacks so frame 1 looks right even before PNG decoding finishes.

---

## 4. Reusable Primitives Already Built

Reuse these before inventing new plumbing:

| Capability                                              | Where it lives                                                                                                                                               |
| ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Hold-to-charge steerable leap + `sky-crash` arc         | `logic/movementMechanics.ts` (`LeapState`, `computeLeapHeight`, `computeLeapHorizontalProgress`, `computeChargedLeapStats`, `launchChargingLeap`)            |
| Hold-to-charge leap runtime & failsafe release          | `logic/powerLab/movement/executor.ts`, `logic/powerLab/integration/waveBRuntime.ts` (`releaseActiveLeap`), `logic/livePower.ts`, `views/GridPlaneCanvas.tsx` |
| Touchdown Echo + scaled screen shake + audio            | `logic/gameplayLoop.ts` (`airborne-landed` + `visual:monolith` tag)                                                                                          |
| Live trajectory arc, target preview & top-edge chevron  | `views/canvas/combatVfxRenderer.ts` (`drawMonolithLeapGroundOverlay`, `drawMonolithLeapSkyIndicator`)                                                        |
| Multi-ring ground-heave ripple crash VFX                | `views/canvas/combatVfxRenderer.ts` (`drawMonolithCrashVfx`)                                                                                                 |
| Multi-branch cone/fan lines (`line-fan`)                | `logic/evolutionSkillDefs/types.ts`, `logic/evolutionRuntime.ts` (`expandPattern`)                                                                           |
| Zero-damage instant painted ground lines (`paint-line`) | `logic/evolutionSkillDefs/types.ts`, `logic/evolutionRuntime.ts` (`fireBeat`), `views/canvas/combatVfxRenderer.ts` (`drawTectonicFaultLine`)                 |
| Staggered upward eruption bursts + ground flash         | `views/canvas/combatVfxRenderer.ts` (`drawTectonicExplosionBurst`), `logic/gameplayLoop.ts` (`burstSeconds` + `quakeSlamShake`)                              |
| Canonical reference implementation                      | `logic/evolutionSkillDefs/verdant/verdant-titan.ts`                                                                                                          |

---

## 5. Checklist for Each Remaining Level 30 Form

- [ ] **Space movement** has interactive agency (hold/steer/charge or multi-beat momentum), unmistakable silhouette motion, deferred cooldown, invulnerability during commitment, and an actual-arrival Echo + screen shake.
- [ ] **Space impact VFX** interacts physically with the ground (crater/decal + multi-wave ripples + debris/dust + wide `boundMult`).
- [ ] **Class ability (`RMB`/`Q`/`E`)** paints an instant readable telegraph on press, then detonates in a bold multi-lane/geometric staggered cascade.
- [ ] **3 bespoke Blueprint Workshop assets** generated, flood-fill cleaned, wired into `EVOLUTION_VFX_SLOTS` + `preloadEvolutionSkillArt`, and matching the hero portrait's palette & icon style.
- [ ] **Ground vs. overhead layer sorting** is clean (`GROUND_ATTACK_VFX_SLOTS` for painted lines/craters, overhead for erupting spires/explosions) with procedural fallbacks.
- [ ] **Compendium & Evolution Gem Tree parity**: form is linked under its exact Lv. 20 parent in `EVOLUTION_TIER3_BY_PARENT` (`logic/evolutions.ts`), has a unique orb PNG in `EVOLUTION_ORB_KEY_BY_FORM_ID` (`data/pickupVisualSet.ts`), and shows its portrait, 8-frame idle preview, and updated ability/movement descriptions in `CompendiumModal` / `EvolutionGemTree` (verified by `__tests__/compendium.test.ts`).
- [ ] **Tests added** in `__tests__/evolutionSkills.test.ts` covering preload, charge/agency scaling, deferred cooldown, immediate telegraph with zero premature damage, cascade hits across lanes, Echo planting/consumption, and the 39-evolution `0.6–1.8×` balance check.
- [ ] Verify with:

  ```bash
  bun run check
  bun test packages/frontend/src/components/the-wanderers/__tests__/evolutionSkills.test.ts
  bun test packages/frontend/src/components/the-wanderers/__tests__/compendium.test.ts
  ```
