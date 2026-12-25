# Mastra Agents & Shared Tool Registry

Mastra agents live in `packages/backend/src/mastra/agents/<name>/` and shared tools live in `packages/backend/src/mastra/tools/`.

## Architecture rules

- Every agent is a Nest service exposing a `query` method. Asset classes call `query`; they never construct Mastra agents directly or call image/audio providers themselves.
- Every agent query runs through `GenerationAbortCoordinator.run` (`agents/generationAbort.coordinator.ts`) with a `generationId` and `AbortController`. `abort` writes the stop signal to Redis and publishes it so any replica can cancel an in-flight run.
- Art direction belongs in the agent's instructions and is passed to `generate-image`; asset classes do not embed provider calls.
- `battle-background`, `card-character`, and `card-generator` must read canon lore via `consult-productnow` before painting. Without a ProductNow session, card generation is refused and lore reads return a tool error.

## Agent catalog (`src/mastra/agents/`)

| Agent                 | Responsibility                                                                                                                               |
| --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `battle-background`   | Paints battle room backdrops                                                                                                                 |
| `card-character`      | Paints 4-level character portraits                                                                                                           |
| `card-generator`      | Writes one lore-backed playable card                                                                                                         |
| `enemy`               | Paints one player-facing creature + repeating attack/defend pattern                                                                          |
| `sprite-sheet`        | Paints pixel-art anchor + 4×6 sheet (idle/attack/defend/hurt on white) for backend keying/splitting                                          |
| `frame-inbetween`     | Generates in-between animation frames between keyframes                                                                                      |
| `image-variation`     | Studies 1–6 example images and generates a batch of distinct, style-matched variations                                                       |
| `character-animation` | Turns one full-body character drawing into 7 poses plus portrait/idle/walk/dodge/hit strips                                                  |
| `npc-character`       | Turns one shoulders-up NPC drawing into animated dialog portrait strips (idle + speaking) plus a matching full-body world NPC sprite         |
| `static-image`        | Paints one reusable icon, cutout, texture, illustration, or backdrop (optional reference drawings to flesh out)                              |
| `weapon-attack`       | Converts one static weapon drawing into horizontal held/attack/effect sprites and a 3-frame attack strip                                     |
| `audio`               | Renders one SFX, ambience loop, or instrumental bed via ElevenLabs                                                                           |
| `three-d`             | Designs structured low-poly 3D models or 3D world prototypes                                                                                 |
| `dungeon-coordinator` | Turns one broad setup prompt into a dungeon package (2 rooms, 3 characters × 4 cards + sprites, 2 enemies + sprites) without painting assets |
| `consult-productnow`  | Research subagent loading ProductNow read MCP tools for the browser's OAuth session                                                          |

## Shared tool catalog (`AgentTool` in `packages/api/src/agents/tools.ts`)

Registered in `src/mastra/shared/resyncGameFrameworkAgentToolRegistry.ts`:

| Tool id                  | What it does                                                                                                                                   | Requires                                 |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------- |
| `generate-image`         | Routes 1+ images via `imageModelRouting.ts` across Gemini (Nano Banana 3 / 2.1 / Pro / Flash-Lite) and OpenAI (GPT Image 2.6 Sunburst / Flare) | `GEMINI_CREDENTIALS` or `OPENAI_API_KEY` |
| `generate-audio`         | Renders SFX, ambience loop, or instrumental bed                                                                                                | `ELEVENLABS_API_KEY`                     |
| `generate-3d-model`      | Compiles low-poly JSON to GLB, builds demo model, or calls Meshy                                                                               | `MESHY_API_KEY` (`meshy` only)           |
| `consult-productnow`     | Answers one lore question via the ProductNow research subagent                                                                                 | Connected ProductNow session             |
| `record-productnow-lore` | Appends an entry to a named document in a game's ProductNow folder                                                                             | Connected ProductNow session             |

## Adding a new tool

1. Add a member to `AgentTool`, an entry in `AllAgentTools`, and a branch in `AgentTools` in `packages/api/src/agents/tools.ts`.
2. Add a service in `src/mastra/tools/` with a `createTool()` method and register it in `buildToolRegistry`.
3. Opt agents in via their local tool enum passed to the agent runner.
4. Tools needing per-request context (such as a browser ProductNow session) are built per query and passed beside registry tools — never put in the shared registry. ProductNow's own MCP tools load only inside `consult-productnow`.
