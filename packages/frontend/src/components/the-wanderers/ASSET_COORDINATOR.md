# The Wanderers — drawing to playable content

## Launch prompt

Copy this into a new coding session when ready. Reading or editing this document alone does not start implementation.

> Act as coordinator for `packages/frontend/src/components/the-wanderers/ASSET_COORDINATOR.md`. Implement the plan in this repo. You are authorized to delegate the bounded work packages below to specialist agents in isolated worktrees, review their changes and integrate them locally. Start with the repository audit and contract, then prove the one-drawing vertical slice before expanding. Maintain a progress checklist and report evidence, blockers and remaining work. Do not publish content, spend credits, send my drawings to external services, push branches, or deploy without separate approval. If no art is supplied, use a locally authored test fixture. Do not stop at a plan.

## What the artist should experience

**Chat is the primary interface.** Ask what to draw → get a short brief based on gaps in the current game (silhouette, pose, facing, optional layers) → attach one drawing in this chat → receive a playable draft and preview → request edits in plain language → explicitly approve a specific revision for placement. Workshop and Labs are optional fine-tuning tools, not required steps. Do not build a separate chat app.

Coordinator and lanes B/C: verify the chat host can pass original attachment bytes to an authorized importer. If only a preview is available, offer a single upload link or local file handoff and resume the same conversation. Never silently substitute a screenshot. Carry intent and draft ID across turns, infer safe defaults, and ask only about consequential ambiguity. Return a preview link or capture, proposed behavior and placement, and any limitations in chat. Keep publication, paid generation and external sharing separately gated.

No filenames as IDs, code edits, mandatory sprite sheets, provider account or manual JSON. Start with one still; allow additional poses, layers, icons, sounds and animation frames later. Never alter the original.

Example: drop a sketch, choose **Ability**, enter “Thistle Bell — lob a seed that bursts into slowing vines; found near Ripple Pond.” Offer a supported recipe, show the actual cost, cooldown, radius, duration, unlock and proposed location. Let me try it against moving targets, adjust the burst, then pick **Replace art**, **Create new ability** or **Save draft**. Clearly flag any mechanic that needs engineering. A pretty icon alone is not a finished ability.

### What I need to supply

- **Required:** one drawing and confirmation of its role. Default to a private draft. Suggest a name; ask for intent only if it cannot be inferred or I want to override the preset.
- **Helpful:** name, one-sentence fantasy, where it belongs, desired strength or reference, facing, anything that must not change. For a reskin, choose the existing target. For a boss, describe the signature warning and attack. For an evolution, identify the parent form.
- **Art tips:** transparent PNG preferred; accept supported flat JPEG/WebP scans with an editable crop and optional background cleanup. Leave room around silhouettes. Align feet and facing across poses; separate foreground from scenery when it should occlude actors. Let me mark non-mirrorable details. Show recommended sizes at actual game scale, not arbitrary hard upload requirements.
- **Optional batch:** drop several files, assign each a role (icon, body, pose, sheet, effect, environment layer, audio), preview ordering, resolve ambiguous matches and duplicates, retry individual failures. Allow multiple drawings to form one entry or one drawing to serve multiple entries.

## Audit before writing code

Read root and nearest package/game/Workshop AGENTS files. Recheck paths, git status, existing uncommitted work and baseline checks. Do not discard or overwrite local work. Isolated worktrees may not contain the current Wanderers refactor: establish an agreed source snapshot before delegation; ask if that cannot be done safely. Record what exists, what is only a type or preview, and what needs production wiring. Do not assume a passing registry test proves live support.

| Area                     | Start here                                                                                                                                                                                                              | Reuse or verify                                                                                                                                                                                               |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Blueprint Workshop       | `packages/frontend/src/components/assets/` — `Assets.tsx`, `ExampleSketchCanvas.tsx`, `ImageVariationPanel.tsx`, `FrameInbetweenPanel.tsx`, `assetClasses/`, `assetGameTags.ts`                                         | Existing input, generation, galleries and job tracking. Verify durable original upload separately from generation inputs. Keep Workshop generic; deep-link by asset ID to Wanderers authoring.                |
| Persistence and services | `packages/database/prisma/schema.prisma`, `packages/api/src/services/assetClasses/`, `packages/backend/src/asset-classes/`, `packages/frontend/src/services/`                                                           | Inspect storage, ownership, auth, serving and deletion. The basic `Asset` row alone does not express revisions, bindings or releases. Reuse storage where possible.                                           |
| Game root                | `packages/frontend/src/components/the-wanderers/` (paths below relative to this root)                                                                                                                                   | `TheWanderersExperience.tsx`, `views/GridPlaneCanvas.tsx` own shell, drawing and input. Trace actual `drawCharacter`, terrain and `drawProp` paths, not only the placeholder image.                           |
| Art runtime              | `views/gameplayCanvasRenderer.ts`, `views/canvas/`, `views/artistTools/`, `logic/gameplayTypes.ts`                                                                                                                      | Keep renderer exports stable. Share drawing, transforms and fallback behavior across live, preview and export. Inspect `logic/balanceCalculator.ts`'s `AssetPowerBlueprint` before extending or replacing it. |
| Powers                   | `views/AdminDebugDrawer.tsx`, `views/PowerStudy.tsx`, `views/arenaInspector/`, `logic/sandboxBuilder.ts`, `logic/powerLab/`, `logic/powerLibrary/`, `logic/livePower.ts`                                                | Reuse recipe compiler, validation, playback, saved drafts, scoring and real casts. Verify what is local-only.                                                                                                 |
| Actors and world         | `logic/enemyLab/`, `views/enemyLab/`, `data/regionContent.ts`, `logic/gameplayLoop.ts`, `logic/worldMap.ts`, `logic/companions.ts`, `logic/fogOfWar.ts`                                                                 | Reuse enemy constructs, telegraph geometry, item pickup effects, evolution choices, procedural placement, collision, party logic and minimap. Identify closed ID unions and hardcoded boss checks.            |
| Audio, lore and co-op    | `data/audio.ts`, `audio/useTheWanderersAudio.ts`, `logic/onlineProjection.ts`, `logic/coopMultiplayer.ts`, `packages/api/src/wanderers/`, `packages/api/src/websockets/wanderers.ts`, `packages/backend/src/game-room/` | Use game-scoped ProductNow lore through existing integration when connected; offline must work. Inspect authoritative room combat, snapshots, reconnect and version negotiation.                              |

## Implementation checklist

### 1. Separate artwork, rules and placement

- [ ] Define shared, versioned, runtime-validated contracts in `@resync-game-framework/api`. Keep media generic; game-specific rules belong to Wanderers. No backend imports from frontend. Use stable opaque IDs and immutable revisions, not mutable names, prompt tags, paths or URLs.
- [ ] **Source asset**: owner, access scope, origin/rights, content hash, MIME, dimensions, original storage key, optional notes. **Rendition**: source revision, transformation settings, output hash, size, purpose, attribution and optional provider/job provenance.
- [ ] **Visual set**: named slots, frame rects/durations, loop mode, trim offset, normalized pivot and sockets (feet, hand, muzzle, impact), facing/mirroring, scale in world units, draw layer, shadow/tint, optional event and sound cues. Define axis, unit and timing conventions once.
- [ ] **Content definition**: stable ID, revision, kind, display name, description, tags, rarity, typed mechanics or recipe reference, visual set and fallback, optional lore/audio references. Distinguish skins from new mechanics. Art dimensions must never silently change hitboxes, damage, timing or collision.
- [ ] **Placement**: explicit per-kind binding to a slot, unlock, drop table, spawn, region, layer or encounter; include conditions, weights, limits and seed policy. **Release**: immutable manifest pinning all referenced revisions and compatibility version. Record who approved what. Preserve built-ins when there is no manifest.
- [ ] Specify draft/save, list/search, preview, validate, approve, publish, archive, replace and rollback service operations, errors, permissions, optimistic revisions, idempotency and migration policy. Provide one complete valid example plus invalid fixtures before parallel consumers start. Reject unsupported versions, cycles, dangling references, excessive nesting and arbitrary executable payloads.

### 2. Intake and art preparation

- [ ] Add a discoverable **Use in The Wanderers** entry from Workshop plus **Import drawing** from the game authoring UI. Support file picker, drop, paste and selecting existing assets. Preserve drafts across reloads. Make the same workflow callable by an authorized agent using documented services and asset IDs, with dry-run validation, not UI automation or filesystem edits.
- [ ] Validate actual decoded format, byte/pixel/frame limits, orientation and alpha; strip private metadata from published derivatives. Reject unsafe active formats, path input and invalid sheets. Isolate originals from public files; enforce ownership, quotas, safe URLs, CORS for canvas export and cleanup of abandoned uploads. Deduplicate within allowed scope. No base64 in saves or network snapshots.
- [ ] Provide non-destructive crop, transparent padding, optional paper removal with before/after, pivot/socket handles, scale preview against player/grid, frame slicing and timing, facing and mirror toggles. Warn on clipping, jitter, unreadable icons and missing required slots. Allow undo, reset and replacement without losing bindings.
- [ ] Default to the artist's exact drawing. Provide still-image idle, walk, attack, hit and death motion via existing transforms where appropriate. Optional extra poses, variation or in-between generation requires explicit consent per job, visible cost/unknown-cost warning and selection of outputs. Discover capabilities with `GET https://localhost:8080/agent/assets/generations`, submit via `POST` there and poll `statusUrl` with the repo certificate. Never add per-game generation scripts. Keep failed jobs resumable and original usable.

### 3. Turn intent into an editable design

- [ ] Provide deterministic role templates and presets without AI. A guided form should propose a name, concise tooltip, play pattern, numeric tuning, art slots, feedback, counters, source and placement. Show assumptions and missing inputs. Let the artist lock fields, compare alternatives and regenerate only unlocked fields.
- [ ] Optional agent assistance converts natural language into **validated data only**, using current catalogs and supported combinations. Show a structured diff and separate unsupported requests from supported approximations. Ask before substitutions, external image analysis, lore writes or paid jobs. Use ProductNow MCP if available for relevant approved project context; do not require it or send raw drawings by default.
- [ ] Reuse existing balance scoring, legal ranges, trigger budgets and simulations. Explain warnings in player terms: burst, sustained DPS, uptime, travel, survivability, time to defeat, counterplay and reward versus nearby peers. Distinguish estimates from measured outcomes. Never silently rebalance approved content.

### 4. Role adapters and completion criteria

Each row needs a template, editor fields, validation, visual bindings, preview, live entry point and regression evidence. A new kind must not require editing a second copy of gameplay rules in React. Mark unsupported modes explicitly; do not pretend a partial adapter is finished.

| Role                                             | Flesh out                                                                                                                            | Prove in the game                                                                                                                                 |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| Ability, spell, weapon, combo                    | Delivery, aim, cost, cooldown, charge, range, damage, statuses, synergies; icon, held art, projectile, trail, impact and ground cues | Learn/equip, aim, cast, hit/miss, spend once, cooldown and swap. Preview agrees with live collision and timing.                                   |
| Passive, aura, status                            | Trigger, target, stacks, duration, modifiers, reactions, proc limits, badge and VFX                                                  | Grant through actual progression, activate, refresh/expire and remove without leaking bonuses.                                                    |
| Player, skin, evolution                          | Base form, parent/branch, unlock, stats, affinity, stages, portrait, facing, sockets, dodge and hurt poses                           | Spawn or select at altar, update sheet/HUD/world, respect branch locks and reset. Skin-only swaps retain stats.                                   |
| Item, relic, consumable, pickup                  | Rarity, icon/world art, effect, stack/cap, use or auto-pickup, eligibility, loot source                                              | Find or earn, collect once, show tooltip/inventory, apply effect and enforce persistence/reset policy.                                            |
| Companion, summon                                | Role, AI, range, formation, cap, lifespan, attacks, buffs and owner                                                                  | Summon, follow, fight, expire and clean up; respect ownership and slot limits.                                                                    |
| Enemy, elite                                     | Silhouette, footprint, HP, speed, behavior, aggro, attacks, telegraphs, resistances, spawn budget, drops                             | Preview in Enemy Lab, encounter in region, dodge actual hit, kill and receive correct credit/reward.                                              |
| Boss                                             | Encounter ID, arena, trigger, phases and thresholds, transition rules, tells, adds, health bar, music, reward and victory policy     | Start, transition once, wipe/retry, defeat, clean up and award once. Do not hardwire every boss to Meadow Golem victory.                          |
| Background, biome, terrain                       | Layer order, world anchor, bounds, tiling/seams, parallax, palette, surface, optional collision mask                                 | Pan and zoom across seams and boundaries; verify walkability, footstep material, fog and minimap. Decorative layers have no collision by default. |
| Prop, obstacle, shrine, NPC, lore marker         | Depth anchor, optional footprint, interaction radius, prompt, dialogue/lore, rewards and repeat policy                               | Walk behind, collide only when intended, interact, update discovery and prevent spawn/route blockage.                                             |
| Standalone icon, portrait, animation, VFX, sound | Bind to an existing content ID and named slot/event; scale, duration, volume, loops and accessibility fallback                       | Replace in HUD, live play and preview; no gameplay changes, double sounds or missing danger cues.                                                 |

### 5. Preview, release and runtime

- [ ] Use one shared resolver/cache for stills, sprite strips, layers and cues. Preload critical assets, load regions on demand, bound decoded memory, release stale resources and avoid fetching/decoding per frame. Preserve procedural art or placeholder on missing, slow or corrupt media. Retain readable telegraphs, reduced motion, contrast and mute controls.
- [ ] Offer **Try in sandbox** and **Try in world** in isolated state, with reset, pause/step, scale references, hitbox/anchor overlays, sample encounters, before/after and representative zoom/HUD sizes. No progression, multiplayer writes or accidental save changes. Include a real acquisition path, not only debug spawning.
- [ ] Support `draft → validated → approved → published → archived`. Block invalid or incomplete publication with actionable field errors. Show visual/rule diff, affected uses, compatibility, placement conflicts and asset weights. Require explicit approval for each release. Publish atomically after verifying dependencies; retain previous release and rollback without re-uploading. Prevent deleting referenced assets. Test in a disposable local release, never against real published content.
- [ ] Pin a release per run/room. Verify save upgrades, missing revisions and reconnect behavior. Server validates authoritative gameplay IDs and rules; clients resolve visuals locally. Use compact IDs, never textures or artist-authored executable code on the wire. Keep snapshots under 64 KiB. Reject incompatible versions clearly; gate unsupported co-op mechanics as solo-only until implemented and tested. No silent divergence.
- [ ] Provide searchable library filters (role, region, status, missing art, unused, version), usage links, revision history, draft export/import with dependency checks, broken-reference diagnostics, retry and storage cleanup. Document backup/restore and how to add the next role or slot.

## Coordinator execution order and ownership

Use the repository's delegation skill and available profiles. Give each worker a bounded task, exact writable paths, dependencies, fixtures and acceptance checks. One writer per worktree. Coordinator owns integration, shared entry points, lockfile, shared contracts after freeze and cross-lane conflicts. No nested delegation. Stop and report launch/runtime failures. Do not use parallel writers on the same checkout.

1. **Audit and contract gate — coordinator + read-only reviewer.** Trace one existing power, one construct and one world pickup end-to-end. Record current tests and size/performance baseline, capabilities, missing pieces, privacy/storage assumptions, and contract examples. Resolve material product decisions before irreversible work. Freeze v1 schema and mock responses with the contract owner.
2. **First slice — parallel after contract freeze.** A owns shared API contracts and fixtures, then B, C, D and E work against those contracts in isolation. Coordinator wires the shell and routes. Integrate in dependency order and demo the gate below. Do not fan out every content type yet.
3. **Expansion — only after the slice passes.** F, G and H own distinct adapters; I verifies server support. Assign shared edits to the coordinator through narrow registration points. Reuse the slice rather than creating separate upload/editor pipelines. Integrate each role with its own evidence.
4. **Release review — J independently checks the integrated result.** Fix failures, update nearest AGENTS files, artist guide and service examples. Hand back a playable local demo, status by role and explicit remaining limitations. Do not publish on the artist's behalf.

| Lane                | Owned deliverable                                                                                                                     |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| A — contracts       | API schemas, discriminated role payloads, manifest, fixtures, error codes and version compatibility.                                  |
| B — storage         | Database and backend upload/revision services, permissions, validation, release transactions and cleanup.                             |
| C — artist intake   | Generic Workshop import, crop/slice/metadata UI and typed frontend service callers. No game rules in Workshop.                        |
| D — rendering       | Wanderers media resolver, cache, transforms, fallback and focused canvas adapters.                                                    |
| E — authoring       | Wanderers draft editor, intent templates, Power Lab ability/weapon/passive bindings, preview and balance.                             |
| F — player and loot | Evolution, skin, item, pickup and companion adapters and integration tests.                                                           |
| G — encounters      | Enemy Lab visual bindings, enemy/elite/boss definitions, phases, telegraphs and rewards.                                              |
| H — world           | Background, terrain, prop, interaction, map placement and collision checks.                                                           |
| I — multiplayer     | Server-side approved definitions, room revision pinning, supported-role matrix, reconnect and mismatch tests.                         |
| J — verification    | Independent browser flows, performance comparison, accessibility, error recovery, regression evidence and artist-facing instructions. |

### First gate: one drawing, one real ability

- [ ] Start with “What should I draw?” in chat. Attach a transparent still with generation and external services disabled. Verify original bytes, refresh and retrieve the same editable draft. Request a change in chat and verify the preview updates without opening an editor. Report any attachment workaround separately; do not claim chat-only completion if a manual upload was required.
- [ ] Pick a supported projectile preset; bind the drawing to icon and projectile, adjust pivot and scale, and preview. Show cost, cooldown and a target hit. Suggest only catalog-supported effects.
- [ ] Bind to a real acquisition source in a disposable local region, approve locally, start a clean run, acquire, equip and cast. Verify visuals, damage and cooldown against preview. No source edits between import and play.
- [ ] Replace just the drawing, verify unchanged mechanics, roll back, then simulate missing media and verify fallback. Confirm a second unmodified run still uses built-in content when no release is selected.
- [ ] Report screenshots or recording, IDs/revisions, test commands, observed results and any unsupported behavior. **Do not mark complete based solely on typechecking or mock previews.**

### Final checks and handoff

Use Bun only. Follow nearest AGENTS instructions, service error handling, game isolation and generated migration workflow. No generated media in Git. Keep meaningful regression coverage; do not remove tests solely for size. Run targeted tests per lane, then from repository root:

```bash
bun run lint:fix
bun run lint
bun run check
bun test packages/frontend/src/components/the-wanderers/__tests__ packages/backend/src/game-room/__tests__/wanderers-room.spec.ts scripts/__tests__/agentRouting.test.ts
bun run test
bun run build
```

Review unrelated formatting changes. Test invalid files, unauthorized access, interrupted upload, duplicate retries, stale edits, concurrent publication, corrupt manifests, cache eviction, rollback and old saves. Compare load time, decoded texture memory, frame time and network size against the same baseline scene. Report actual measurements and blockers rather than claiming unverified results.

Return an artist quick-start, a sample agent request using an uploaded asset ID, and a matrix for each role: **import / edit / preview / acquire or place / solo / co-op / replace / rollback**, with evidence or a named gap in every cell. Include a short list of decisions still needed from the artist.
