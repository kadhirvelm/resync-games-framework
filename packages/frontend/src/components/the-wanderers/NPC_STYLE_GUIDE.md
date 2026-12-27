# NPC & Town Booth Style Guide — The Wanderers

Every village NPC, shopkeeper, and tent/stall structure in **The Wanderers** (Haven Town and future towns) must match the **Mayor Rowan visual family** — _never_ shiny vector cartoon art, photorealism, or egg-shaped villager silhouettes (the egg shape belongs strictly to the player / Wanderer).

## Canonical Reference Assets

Always pass these reference images in `referenceImageDataUrls` when generating a new NPC or town booth via Blueprint Workshop's `static-image` API (`POST https://localhost:8080/agent/assets/generations`):

1. `packages/frontend/public/the-wanderers/npcs/mayor/portrait.png` — exact quirky hand-drawn character face, eyes, hair texture, and matte folk-tale color grading.
2. `packages/frontend/public/the-wanderers/npcs/mayor/world-sprite.png` — exact human body proportions, matte cloth folds, and sketchy line weight.
3. `packages/frontend/public/the-wanderers/terrain/sanctum/prop-chest.webp` (convert to PNG buffer first) — exact fuzzy-charcoal wood/iron outline texture for counters, timber posts, props, and crates.

_(Note: `terrain/sanctum/npc-mayor-rowan.webp` is a legacy egg-shaped fallback sprite — do **not** use it as a style reference for new villagers.)_

## Visual Hallmarks (Do vs. Don't)

| Keep (Mayor Style)                                                                                                                                       | Avoid (Too Realistic / Too Shiny)                                   |
| -------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| Slightly imperfect, **fuzzy charcoal / graphite** hand-drawn outlines                                                                                    | Smooth sterile vector curves or heavy comic ink                     |
| **Matte dry colored-pencil & soft grainy watercolor** shading                                                                                            | Glossy highlights, plastic gradients, 3D rendering, or photorealism |
| **Human villagers** with distinct ears, nose, hair, neck, shoulders, arms, clothing                                                                      | Egg-shaped, blob, or round mascot shopkeepers                       |
| **Quirky expressive faces**: wide pale-yellow eyes, gentle crooked/wry smiles, light character lines                                                     | Generic Disney/anime/mobile-game proportions                        |
| **Muted earthy folk-tale palette** (terracotta, dusty plum, sage, ochre, worn cream; optional muted tinted skin tones like cerulean, lavender, or olive) | Neon or hyper-saturated colors and glowing radial light halos       |
| Patched canvas, rough timber posts, weathered crates, dull brass                                                                                         | Pristine symmetrical architecture or heavy particle glows           |

## Prompt Template (`static-image`)

```text
[the-wanderers:town:<slug>] <Short description of the humble patched tent booth, weathered counter, tools/wares, and quirky friendly HUMAN shopkeeper with clothing, hair, matte skin tone, wide quirky pale-yellow eyes, and gentle smile.> MATCH THE EXACT HAND-DRAWN ART STYLE OF THE ATTACHED REFERENCE IMAGES (the quirky sketchy Mayor character and the fuzzy-charcoal wooden chest): textured fuzzy charcoal/graphite hand-drawn outlines (slightly imperfect sketchy linework), matte dry colored-pencil and soft grainy watercolor shading, muted earthy folk-tale palette, zero glossy highlights, zero smooth vector/Disney cartoon cel-shading, zero 3D render look, zero photorealism, zero text, zero frame. Single centered tent booth facing forward on a pure flat solid white background (#FFFFFF) with generous white margin around all sides and no cast shadow. The shopkeeper inside is a quirky stylized hand-sketched HUMAN villager with the exact same slightly eccentric wide pale-yellow eyes, textured hair, matte skin, and folk-tale proportions as the attached Mayor character (NOT egg-shaped, NOT a shiny cartoon mascot).
```

For standalone animated NPC characters (shoulders-up drawing -> animated dialog portrait strips + walking/idle world sprite), feed the finished shoulders-up drawing into the Blueprint Workshop **`npc-character`** asset class (`POST /agent/assets/generations` with `assetClass: "npc-character"`).

## Post-Processing & Cutout Checklist

1. **Edge flood-fill transparency** — remove pure flat white (`r, g, b >= 236`) strictly from the four image edges so interior cream shirts, eyes, and parchment stay 100% opaque.
2. **Enclosed white-pocket cleanup** — inspect the cut image carefully for white background trapped between timber posts, curtains, or chimney pipes (e.g., behind a merchant's shoulders). Seed flood-fills strictly inside those background openings without erasing pale eyes or shirts.
3. **Avoid outer glow halos** — keep hanging lanterns matte and un-haloed in prompts; soft bright white-yellow glows leave jagged opaque halos against grass.
4. **Normalize & cache-bust** — trim, add ~5% transparent margin, resize to `512×512` (town tents/booths), update `packages/frontend/src/components/the-wanderers/data/materialVisualSet.ts` with a bumped `?v=` query parameter, and visually inspect the final transparent PNG before finishing.

## Current Mayor-Style Town Roster

- **Mayor Savi** — `npcs/mayor/portrait.png`, `npcs/mayor/world-sprite.png` (center of Haven Town plaza medallion at `(0, 0)`)
- **Bram · Blacksmith** — `town/blacksmith-tent.png` (patched terracotta/cream forge tent at `(-5.8, 2.4)`)
- **Lyra · Gemologist** — `town/gemologist-tent.png` (patched dusty-plum/cream lapidary tent at `(5.6, 2.4)`)
- **Milo · Merchant** — `town/merchant-tent.png` (patched ochre/sage market stall at `(3.1, -3.2)`)
