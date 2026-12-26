# Blueprint Workshop — Backend Asset Classes & Agent API

Every generatable asset class lives under `packages/backend/src/asset-classes/` as a self-contained Nest module registered in `asset-classes.module.ts`.

## Generating assets as a coding agent

Do **not** create per-game asset-generation scripts. With the local backend running (`bun run dev`), use the non-blocking agent API:

```bash
# 1. Discover supported asset classes and optional fields
curl --cacert .certs/localhost.pem \
  https://localhost:8080/agent/assets/generations

# 2. Enqueue one generation (returns HTTP 202 with jobId, status, statusUrl)
curl --cacert .certs/localhost.pem \
  -H 'Content-Type: application/json' \
  -d '{"assetClass":"static-image","prompt":"A seamless moonlit basalt floor texture, tagged as example-ground"}' \
  https://localhost:8080/agent/assets/generations

# 3. Poll statusUrl until status is "completed" or "failed"
curl --cacert .certs/localhost.pem \
  https://localhost:8080/agent/assets/generations/<jobId>
```

### Request contract (`packages/api/src/services/assetClasses/agentAssetGeneration.ts`)

| `assetClass`                                               | Extra optional fields                                                                                                                              | Notes                                                                                                                                                                         |
| ---------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `static-image`                                             | `generationId`, `referenceImageDataUrls`                                                                                                           | Reusable icon, cutout, texture, illustration, or backdrop (accepts 1–6 optional drawings to flesh out)                                                                        |
| `battle-background`                                        | `generationId`                                                                                                                                     | Battle room backdrop                                                                                                                                                          |
| `card-character`                                           | `generationId`                                                                                                                                     | Four-level character portrait set                                                                                                                                             |
| `character-animation`                                      | `generationId`, `title`, `prompt`, `provider` (`gemini` \| `open-ai`)                                                                              | Requires `sourceImageDataUrl` (`data:image/...` base64 URL); keeps original drawing as Frame 0 and builds portrait + idle/walk/dodge/hit strips                               |
| `cutout-cleanup`                                           | `generationId`, `title`, `prompt`, `preset`, `frameWidth`, `defringePasses`, `preserveSparkles`, `stripExteriorWhite`                              | Requires `sourceImageDataUrl`; deterministic Sharp post-processor that punches out enclosed white pockets and un-mattes halos (zero AI calls)                                 |
| `npc-character`                                            | `generationId`, `title`, `prompt`, `provider` (`gemini` \| `open-ai`)                                                                              | Requires `sourceImageDataUrl` (shoulders-up drawing, recommended `1024×1024`); preserves exact drawing in animated dialog strips + builds matching full-body world NPC sprite |
| `weapon-attack`                                            | `generationId`, `title`, `prompt`, `weaponStyle` (`thrust` \| `slash` \| `strike` \| `ranged` \| `beam`), `provider` (`gemini` \| `open-ai`)       | Requires `sourceImageDataUrl` (`data:image/...` base64 URL); preserves original drawing as icon and builds held/attack/effect + 3-frame attack strip                          |
| `enemy`                                                    | `generationId`                                                                                                                                     | Creature facing player + attack/defend cycle                                                                                                                                  |
| `sprite-sheet`                                             | `generationId`                                                                                                                                     | Pixel-art anchor + 4×6 sheet split into idle/attack/defend/hurt PNG strips                                                                                                    |
| `frame-inbetween`                                          | `generationId`, `inbetweenCount` (1–6), `fps` (1–30), `loop`, `provider` (`gemini` \| `open-ai`)                                                   | Requires `startFrameDataUrl` and `endFrameDataUrl` (`data:image/...` base64 URLs) plus `prompt`; outputs a normalized transparent horizontal PNG strip                        |
| `image-variation`                                          | `generationId`, `prompt`, `variationCount` (1–12), `aspectRatio`, `backgroundMode` (`transparent` \| `opaque`), `provider` (`gemini` \| `open-ai`) | Requires `exampleImageDataUrls` (1–6 `data:image/...` base64 URLs); outputs a set of distinct, style-matched variations                                                       |
| `playable-card`                                            | `generationId`                                                                                                                                     | Requires a connected ProductNow OAuth session                                                                                                                                 |
| `audio`                                                    | `generationId`, `cue`, `loop`, `role`, `useLore`                                                                                                   | Uses ElevenLabs; keep concurrency bounded                                                                                                                                     |
| `three-d-character`, `three-d-environment`, `three-d-prop` | `generationId`, `provider` (`demo` \| `design` \| `meshy`), `useLore`, `design`                                                                    | `design` compiles low-poly JSON; `meshy` spends credits and must be explicitly chosen                                                                                         |

- Supply a UUID v4 as `generationId` for idempotency (retrying with the same payload returns the job; reusing for a different payload returns `409`).
- **Drawing-inspiration sketches**: Any concept or sketch exploration generated outside the backend queue (e.g. via `generate_image`) must still be published into the Workshop **Inspiration** tab so the user can view it there — convert to `image.webp` and write `packages/backend/src/public/static-images/inspiration-<game>-<slug>/` containing `image.webp` and `manifest.json` (`id`, `title`, `description`, `prompt` starting with `[inspiration]` and naming the game so `assetGameTags.ts` badges it, `aspectRatio` in `"1:1" | "3:4" | "4:3" | "9:16" | "16:9"`, `imageSize` in `"1K" | "2K"`, `createdAt` ISO timestamp). Verify via `POST https://localhost:8080/static-images/list` (`--cacert .certs/localhost.pem`). Never commit generated images under `packages/backend/src/public/`.
- **Generating a game's roster**: inspect that game's canonical asset manifests for exact names, prompt tags, audio cues, and roles. Submit only missing assets, preserve exact runtime identifiers in prompts/designs, keep provider concurrency bounded (especially Meshy and ElevenLabs), and **never commit generated GLBs, images, or MP3s**.
- **The Wanderers weapon art wiring**: after generating a weapon via `weapon-attack` for The Wanderers, always copy its `icon.png`, `held.png`, `attack.png`, `effect.png`, and `attack-strip.png` into `packages/frontend/public/the-wanderers/weapons/<weaponKey>/` and register it in `packages/frontend/src/components/the-wanderers/data/weaponVisualSet.ts` so it appears across all 5 surfaces (hotbar, Journal/Weapon Forge/New Find, `PowerLabWeaponGemPanel.tsx`, world drops, and attack VFX) — see `packages/frontend/src/components/the-wanderers/AGENTS.md`.
- Smoke-test 3D locally with `bun run scripts/verify-three-d.ts` (uses `demo` provider, refuses non-local backends, zero paid calls).

## Asset-class modules in this directory

- `agent-asset-generation/` — Agent-facing HTTP controller/service (`GET/POST /agent/assets/generations`, `GET /agent/assets/generations/:jobId`)
- `audio/`, `battle-background/`, `card-character/`, `character-animation/`, `cutout-cleanup/`, `enemy/`, `frame-inbetween/`, `image-variation/`, `npc-character/`, `playable-card/`, `sprite-sheet/`, `static-image/`, `three-d/`, `weapon-attack/`
- `shared/` — `cleanupWhiteCutout` (enclosed white-pocket + halo cleanup reused by `character-animation` and `cutout-cleanup`), `createAssetClassStorage`, atomic directory publication (`writeAssetDirectoryAtomically`), `requireGenerationId`

### 3D pipeline specifics (`three-d/`)

- Owns validation, atomic storage, prototype package hydration, and the refresh-safe job journal.
- Low-poly characters use the built-in 6-joint rig and 5 clips (`idle`, `walk`, `attack`, `hit`, `death`).
- Meshy characters run as one journaled preview -> refine -> auto-rig -> multi-animation pipeline normalized to those 5 clips before validation.

### Frame in-between specifics (`frame-inbetween/`)

- Generates intermediate animation frames between start/end frames and normalizes the sequence (`normalizeFrameSequence.ts`).

## Adding a new asset class

1. **API contract**: Add `packages/api/src/services/assetClasses/<name>.ts`, export it from `packages/api/src/services/assetClasses/index.ts`, and register it in `AVAILABLE_SERVICES`.
2. **Backend module**: Add `packages/backend/src/asset-classes/<name>/` (follow `card-character/`). Use `createAssetClassStorage` — never hand-build public asset paths.
3. **Queue & cancellation**: Register a stable BullMQ handler in `onModuleInit`, route `generate` through `GenerationQueueService.enqueueAndWait`, route `cancel` through both the queue and the agent abort path, and persist under `generationId` via atomic publication.
4. **Module wiring**: Import `FooModule` in `asset-classes.module.ts` (and expose it in `agent-asset-generation/` if coding agents should invoke it).
5. **Frontend workshop**: Add an `AssetClassDefinition` in `packages/frontend/src/components/assets/assetClasses/` and register it in `assetClassRegistry.ts` with `medium: "2d" | "3d" | "both"`.
