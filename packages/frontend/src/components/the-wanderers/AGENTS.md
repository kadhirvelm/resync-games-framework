# The Wanderers (`the-wanderers`)

Solo 2D sketchbook exploration playground mounted at `/the-wanderers`, focused on fluid movement and interaction feel. Keep this game strictly isolated from `tower`, `descent`, `crossword-crypt`, and `babylonGame`.

## Layout

- `TheWanderersExperience.tsx` — Entry shell with a keyboard-triggered Escape menu (Resume, Mute sound, guide dots toggle, Reset, All games), bottom-left vitals sticker (portrait + HP/MP with segmented dodge mana), slim bottom-center ability bar (radial-cooldown `Space` Dodge + empty slots `1`–`3`), and bottom-right fog-of-war minimap. Manual control by default (`characterSrc` defaults to `/the-wanderers/dummy-character.svg`).
- `audio/useTheWanderersAudio.ts` — Loads generated Blueprint Workshop audio clips tagged `[the-wanderers:audio:*]`, unlocks browser audio on first gesture, loops sunlit meadow ambience, and plays animation-synced, surface-aware footsteps (`grass`, `dirt`, `stone`, `wood`) using a 6-variation shuffle-bag, left/right foot alternation, and 3-layer Web Audio fallback.
- `data/audio.ts` — Canonical audio identifiers, tag prefixes, and generation prompts (`footstep-grass`, `footstep-dirt`, `footstep-stone`, `footstep-wood`, `dodge-dash`, `dodge-ready`, `waypoint-tap`, `meadow-ambience`).
- `logic/worldMap.ts` — Deterministic open-world generator (`48 × 36` units) with 5 named regions, biome patches, winding trails, Ripple Pond with wooden footbridge, depth-sorted props, surface detection (`getSurfaceAt`), and collision/region helpers.
- `logic/fogOfWar.ts` — Exploration mask (`Uint8Array`) tracking previously visited areas of the world for the minimap fog of war.
- `logic/wandererSimulation.ts` — Pure simulation covering velocity-based walking (acceleration/deceleration), auto-wandering, buffered `Space` dodge dash (`requestDodge`) with cooldown/mana cost/ready flash, mana regen, and Phaser-style zoomed follow-camera projection (`zoom`, `deadzone`, 60fps-normalized `lerp`, `roundPixels`, bounds clamp).
- `views/GridPlaneCanvas.tsx` — DPR-aware HTML5 canvas renderer for the illustrated sketchbook world, depth-sorted props, animated pond ripples, footstep/dodge dust puffs, idle/walk/dodge animations, keyboard input, and click-to-walk.
- `views/MiniMap.tsx` — Interactive bottom-right minimap with light parchment fog of war revealing previously explored terrain, discovered landmarks, camera viewport box, explored `%`, and click-to-travel.
- `__tests__/wandererSimulation.test.ts` — Unit tests for smooth acceleration/deceleration, dodge buffering/cooldown/mana rules, camera deadzone/clamping, fog-of-war reveal, pond/bridge collisions, and region lookup.
- Placeholder sprite: `packages/frontend/public/the-wanderers/dummy-character.svg`.
