import { describe, expect, it } from "bun:test";
import {
  type AssetRenditionRecord,
  type ContentDefinitionRecord,
  type ContentPlacementRecord,
  type ContentReleaseManifest,
  type PropMechanicsPayload,
  type TerrainLayerMechanicsPayload,
  THISTLE_BELL_RENDITION,
  THISTLE_BELL_SOURCE_ASSET,
  WANDERERS_CONTENT_COMPATIBILITY_VERSION,
  WANDERERS_CONTENT_SCHEMA_VERSION,
} from "@resync-game-framework/api";
import {
  buildDefaultVisualSetForRole,
  buildWanderersReleaseOverlay,
  createRoleTemplateDefinition,
  getDefaultRoleAdapterRegistry,
  isActorBehindProp,
  isBlockedByCustomProps,
  isBlockedByCustomTerrain,
  resolveCustomTerrainSurface,
  validatePropPlacementSafety,
} from "../logic/contentStudio";
import {
  createInitialGameplayState,
  interactWithCustomProp,
} from "../logic/gameplayLoop";
import { DEFAULT_WANDERER_CONFIG } from "../logic/wandererSimulation";
import { generateSketchWorld, getSurfaceAt } from "../logic/worldMap";
import type {
  CustomTerrainLayer,
  CustomWorldProp,
} from "../views/GridPlaneCanvas";

function requireOverlay(manifest: ContentReleaseManifest) {
  const overlay = buildWanderersReleaseOverlay(manifest);
  if (!overlay) {
    throw new Error("Expected hydrated release overlay");
  }
  return overlay;
}

function makeRendition(id: string, publicUrl: string): AssetRenditionRecord {
  return {
    ...THISTLE_BELL_RENDITION,
    id,
    publicUrl,
    storageKey: `wanderers/test/${id}.png`,
  };
}

function makePlacement(
  id: string,
  def: ContentDefinitionRecord,
  x: number,
  y: number,
  scale = 1,
): ContentPlacementRecord {
  return {
    compatibilityVersion: WANDERERS_CONTENT_COMPATIBILITY_VERSION,
    contentId: def.id,
    contentRevision: def.revision,
    createdAt: "2026-01-15T12:00:00.000Z",
    enabled: true,
    id,
    position: { x, y },
    regionId: "sunlit-meadow",
    revision: 1,
    scale,
    schemaVersion: WANDERERS_CONTENT_SCHEMA_VERSION,
    updatedAt: "2026-01-15T12:00:00.000Z",
  };
}

function makeManifest(
  releaseId: string,
  definitions: ContentDefinitionRecord[],
  placements: ContentPlacementRecord[],
  renditions: AssetRenditionRecord[],
): ContentReleaseManifest {
  return {
    compatibilityVersion: WANDERERS_CONTENT_COMPATIBILITY_VERSION,
    definitions,
    label: `Lane H Release ${releaseId}`,
    placements,
    previousReleaseId: null,
    publishedAt: "2026-01-15T12:05:00.000Z",
    releaseId,
    releaseVersion: 1,
    renditions,
    schemaVersion: WANDERERS_CONTENT_SCHEMA_VERSION,
    sourceAssets: [{ ...THISTLE_BELL_SOURCE_ASSET, id: "asset-lane-h" }],
  };
}

function makeTerrainDef(
  id: string,
  name: string,
  mechanicsOverrides: Partial<TerrainLayerMechanicsPayload> & {
    layerOrder?: number;
    surfaceMaterial?: string;
    worldBounds?: { maxX: number; maxY: number; minX: number; minY: number };
  } = {},
  renditionId = "rend-terrain",
): ContentDefinitionRecord {
  const base = createRoleTemplateDefinition("terrain-layer", { id, name });
  const baseMechanics = base.mechanics as TerrainLayerMechanicsPayload;
  return {
    ...base,
    id,
    mechanics: {
      ...baseMechanics,
      ...mechanicsOverrides,
      role: "terrain-layer",
    } as TerrainLayerMechanicsPayload,
    name,
    status: "published",
    visualSet: {
      ...buildDefaultVisualSetForRole("terrain-layer", { name, renditionId }),
      fallbackIconRenditionId: renditionId,
    },
  };
}

function makePropDef(
  id: string,
  name: string,
  mechanicsOverrides: Partial<PropMechanicsPayload> & {
    depthAnchorOffsetY?: number;
    depthAnchorY?: number;
    interactionRadius?: number;
    loreText?: string;
    promptText?: string;
    repeatPolicy?: "once" | "repeatable";
    rewardContentId?: string;
  } = {},
  renditionId = "rend-prop",
): ContentDefinitionRecord {
  const base = createRoleTemplateDefinition("prop", { id, name });
  const baseMechanics = base.mechanics as PropMechanicsPayload;
  return {
    ...base,
    description: `${name} description`,
    id,
    mechanics: {
      ...baseMechanics,
      ...mechanicsOverrides,
      role: "prop",
    } as PropMechanicsPayload,
    name,
    status: "published",
    visualSet: {
      ...buildDefaultVisualSetForRole("prop", { name, renditionId }),
      fallbackIconRenditionId: renditionId,
    },
  };
}

describe("Lane H — World Adapters (Terrain Layers, Props, Route Safety & Interaction)", () => {
  it("registers terrain-layer and prop adapters in the default registry", () => {
    const registry = getDefaultRoleAdapterRegistry();
    expect(registry.has("terrain-layer")).toBe(true);
    expect(registry.has("prop")).toBe(true);
  });

  it("preserves 100% backward compatibility when releaseOverlay is omitted or null", () => {
    const baselineOmitted = createInitialGameplayState(DEFAULT_WANDERER_CONFIG);
    const baselineNull = createInitialGameplayState(
      DEFAULT_WANDERER_CONFIG,
      1,
      null,
    );

    expect(baselineOmitted.customTerrainLayers).toEqual([]);
    expect(baselineOmitted.customProps).toEqual([]);
    expect(baselineOmitted.discoveredCustomPropIds).toEqual([]);
    expect(baselineNull.customTerrainLayers).toEqual([]);
    expect(baselineNull.customProps).toEqual([]);
    expect(baselineNull.discoveredCustomPropIds).toEqual([]);

    const noOp = interactWithCustomProp(baselineOmitted, { x: 0, y: 0 });
    expect(noOp.interacted).toBe(false);
    expect(noOp.prop).toBeNull();
    expect(noOp.gameplay).toBe(baselineOmitted);
  });

  it("hydrates decorative terrain layers as non-colliding by default and sorts by layerOrder", () => {
    const fgLayerDef = makeTerrainDef("ter-fg", "Canopy Fringe", {
      layer: "terrain-fg",
      layerOrder: 120,
      parallaxFactor: 1.15,
      repeatX: false,
      repeatY: false,
      tileHeight: 4,
      tileWidth: 4,
    });
    const bgLayerDef = makeTerrainDef("ter-bg", "Moss Carpet", {
      layer: "terrain-bg",
      layerOrder: 5,
      parallaxFactor: 0.9,
      repeatX: true,
      repeatY: true,
      surfaceMaterial: "stone",
      tileHeight: 6,
      tileWidth: 8,
    });

    const rend = makeRendition(
      "rend-terrain",
      "/public/assets/wanderers/moss.png",
    );
    const manifest = makeManifest(
      "rel-terrain-dec",
      [fgLayerDef, bgLayerDef],
      [
        makePlacement("p-fg", fgLayerDef, -6, 4),
        makePlacement("p-bg", bgLayerDef, -6, 4),
      ],
      [rend],
    );

    const overlay = requireOverlay(manifest);
    const layers = overlay.customTerrainLayers ?? [];
    expect(layers).toHaveLength(2);

    // Sorted ascending by layerOrder
    expect(layers[0]?.contentDefId).toBe("ter-bg");
    expect(layers[0]?.layerOrder).toBe(5);
    expect(layers[0]?.hasCollision).toBe(false);
    expect(layers[0]?.parallax).toBe(0.9);
    expect(layers[0]?.tiling).toEqual({
      repeatX: true,
      repeatY: true,
      tileHeight: 6,
      tileWidth: 8,
    });
    expect(layers[1]?.contentDefId).toBe("ter-fg");
    expect(layers[1]?.layerOrder).toBe(120);
    expect(layers[1]?.hasCollision).toBe(false);

    // Structurally compatible with GridPlaneCanvas CustomTerrainLayer[]
    const canvasLayers: readonly CustomTerrainLayer[] = layers;
    expect(canvasLayers).toHaveLength(2);

    // Decorative layers NEVER block movement
    expect(isBlockedByCustomTerrain(layers, { x: -6, y: 4 })).toBe(false);
    expect(isBlockedByCustomTerrain(layers, { x: -100, y: 100 })).toBe(false);
  });

  it("blocks movement ONLY on colliding terrain layers inside worldBounds", () => {
    const cliffDef = makeTerrainDef("ter-cliff", "Sketch Cliff", {
      hasCollision: true,
      layer: "terrain-bg",
      tileHeight: 4,
      tileWidth: 6,
      worldBounds: { maxX: -8, maxY: -2, minX: -14, minY: -6 },
    });
    const decorativeDef = makeTerrainDef("ter-flower", "Petal Mat", {
      hasCollision: false,
      layer: "terrain-bg",
      tileHeight: 4,
      tileWidth: 4,
      worldBounds: { maxX: 6, maxY: -2, minX: 2, minY: -6 },
    });
    const rend = makeRendition(
      "rend-terrain",
      "/public/assets/wanderers/cliff.png",
    );
    const manifest = makeManifest(
      "rel-terrain-col",
      [cliffDef, decorativeDef],
      [
        makePlacement("p-cliff", cliffDef, -11, -4),
        makePlacement("p-petal", decorativeDef, 4, -4),
      ],
      [rend],
    );

    const overlay = requireOverlay(manifest);
    const layers = overlay.customTerrainLayers ?? [];

    expect(isBlockedByCustomTerrain(layers, { x: -11, y: -4 })).toBe(true);
    expect(isBlockedByCustomTerrain(layers, { x: -14, y: -6 })).toBe(true);
    expect(isBlockedByCustomTerrain(layers, { x: -7.9, y: -4 })).toBe(false);
    expect(isBlockedByCustomTerrain(layers, { x: 4, y: -4 })).toBe(false);
  });

  it("resolves custom terrain surface overrides respecting bounds and highest layerOrder", () => {
    const world = generateSketchWorld();
    const stoneBase = makeTerrainDef("ter-stone", "Ancient Flagstone", {
      layerOrder: 10,
      surfaceMaterial: "stone",
      worldBounds: { maxX: -1, maxY: 12, minX: -9, minY: 4 },
    });
    const woodDeck = makeTerrainDef("ter-wood", "Grove Deck", {
      layerOrder: 25,
      surfaceMaterial: "wood",
      worldBounds: { maxX: -3, maxY: 9, minX: -7, minY: 6 },
    });
    const noSurface = makeTerrainDef("ter-nosurf", "Shadow Wash", {
      layerOrder: 99,
      worldBounds: { maxX: -3, maxY: 9, minX: -7, minY: 6 },
    });

    const rend = makeRendition(
      "rend-terrain",
      "/public/assets/wanderers/deck.png",
    );
    const manifest = makeManifest(
      "rel-surface",
      [woodDeck, stoneBase, noSurface],
      [
        makePlacement("p-wood", woodDeck, -5, 7.5),
        makePlacement("p-stone", stoneBase, -5, 8),
        makePlacement("p-nosurf", noSurface, -5, 7.5),
      ],
      [rend],
    );

    const overlay = requireOverlay(manifest);
    const layers = overlay.customTerrainLayers ?? [];

    // Higher-order wood deck wins over stone inside overlap; noSurface doesn't clobber
    expect(resolveCustomTerrainSurface(layers, { x: -5, y: 7.5 })).toBe("wood");
    // Outside wood deck, inside stone base -> stone
    expect(resolveCustomTerrainSurface(layers, { x: -8, y: 5 })).toBe("stone");
    // Outside all custom layers -> null (caller falls back to getSurfaceAt)
    const outsidePoint = { x: -20, y: -15 };
    expect(resolveCustomTerrainSurface(layers, outsidePoint)).toBeNull();
    expect(
      resolveCustomTerrainSurface(layers, outsidePoint) ??
        getSurfaceAt(outsidePoint, world),
    ).toBe("grass");
  });

  it("handles prop walk-behind depthAnchorY and collides ONLY when collisionRadius > 0", () => {
    const solidArchDef = makePropDef("prop-arch", "Moss Arch", {
      collisionRadiusTiles: 0.8,
      depthAnchorOffsetY: -0.35,
      hasCollision: true,
    });
    const ghostShrineDef = makePropDef("prop-ghost", "Ethereal Lantern", {
      collisionRadiusTiles: 0,
      hasCollision: false,
      interactable: true,
    });
    const mismatchedFlagDef = makePropDef("prop-dec", "Painted Banner", {
      // Even if radius is accidentally authored, hasCollision: false forces 0 (non-blocking)
      collisionRadiusTiles: 1.5,
      hasCollision: false,
    });

    const rend = makeRendition(
      "rend-prop",
      "/public/assets/wanderers/arch.png",
    );
    const manifest = makeManifest(
      "rel-props",
      [solidArchDef, ghostShrineDef, mismatchedFlagDef],
      [
        makePlacement("p-arch", solidArchDef, -8, 2),
        makePlacement("p-ghost", ghostShrineDef, -4, 2),
        makePlacement("p-banner", mismatchedFlagDef, 4, -5),
      ],
      [rend],
    );

    const overlay = requireOverlay(manifest);
    const props = overlay.customProps ?? [];
    expect(props).toHaveLength(3);

    // Structurally compatible with GridPlaneCanvas CustomWorldProp[]
    const canvasProps: readonly CustomWorldProp[] = props;
    expect(canvasProps).toHaveLength(3);

    const arch = props.find((p) => p.contentDefId === "prop-arch");
    const ghost = props.find((p) => p.contentDefId === "prop-ghost");
    const banner = props.find((p) => p.contentDefId === "prop-dec");
    if (!arch || !ghost || !banner) {
      throw new Error("Expected arch, ghost, and banner props");
    }

    // Depth anchor walk-behind check
    expect(arch.depthAnchorY).toBeCloseTo(1.65, 5);
    expect(isActorBehindProp(arch, 2.0)).toBe(true);
    expect(isActorBehindProp(arch, 1.0)).toBe(false);

    // Collision check
    expect(arch.collisionRadius).toBe(0.8);
    expect(ghost.collisionRadius).toBe(0);
    expect(banner.collisionRadius).toBe(0);
    expect(isBlockedByCustomProps(props, { x: -8, y: 2 }, 0.42)).toBe(true);
    expect(isBlockedByCustomProps(props, { x: -6.7, y: 2 }, 0.42)).toBe(false);
    expect(isBlockedByCustomProps(props, { x: -4, y: 2 }, 0.42)).toBe(false);
    expect(isBlockedByCustomProps(props, { x: 4, y: -5 }, 0.42)).toBe(false);
  });

  it("validates Origin spawn clearing and Ripple Pond footbridge corridor blockage", () => {
    const originBlocker = validatePropPlacementSafety({
      collisionRadius: 0.7,
      name: "Origin Boulder",
      position: { x: 1.5, y: 0.5 },
    });
    expect(originBlocker.safe).toBe(false);
    expect(originBlocker.issues[0]?.code).toBe("BLOCKS_ORIGIN_SPAWN");
    expect(originBlocker.warnings.length).toBeGreaterThan(0);

    const bridgeCenterBlocker = validatePropPlacementSafety({
      collisionRadius: 0.6,
      name: "Bridge Gate",
      position: { x: 11, y: 7 },
    });
    expect(bridgeCenterBlocker.safe).toBe(false);
    expect(bridgeCenterBlocker.issues[0]?.code).toBe("BLOCKS_BRIDGE_CORRIDOR");

    const bridgeEntranceBlocker = validatePropPlacementSafety({
      collisionRadius: 0.6,
      name: "Ramp Stone",
      position: { x: 4.9, y: 7 },
    });
    expect(bridgeEntranceBlocker.safe).toBe(false);
    expect(bridgeEntranceBlocker.issues[0]?.code).toBe(
      "BLOCKS_BRIDGE_CORRIDOR",
    );

    // Non-colliding decorative props always pass even directly on origin or bridge
    expect(
      validatePropPlacementSafety({
        collisionRadius: 0,
        name: "Petal Rug",
        position: { x: 0, y: 0 },
      }).safe,
    ).toBe(true);
    expect(
      validatePropPlacementSafety({
        collisionRadius: undefined,
        name: "Bridge Lantern Glow",
        position: { x: 11, y: 7 },
      }).safe,
    ).toBe(true);

    // Safe clearing placement passes
    expect(
      validatePropPlacementSafety({
        collisionRadius: 0.7,
        name: "Meadow Obelisk",
        position: { x: -10, y: -6 },
      }).safe,
    ).toBe(true);

    // Adapter surfaces warnings in metadata and placementSafety
    const badPropDef = makePropDef("prop-bad", "Bad Statue", {
      collisionRadiusTiles: 0.8,
      hasCollision: true,
    });
    const manifest = makeManifest(
      "rel-safety",
      [badPropDef],
      [makePlacement("p-bad", badPropDef, 0.5, 0.5)],
      [makeRendition("rend-prop", "/public/assets/wanderers/statue.png")],
    );
    const overlay = requireOverlay(manifest);
    const output = overlay.adapterOutputs.prop?.[0];
    expect(
      (output?.metadata?.unsafePlacementIds as string[] | undefined)?.length,
    ).toBe(1);
    expect(overlay.customProps?.[0]?.placementSafety?.safe).toBe(false);
  });

  it("enforces once vs repeatable prop discovery, interactionRadius, rewardContentId, and toast", () => {
    const onceShrineDef = makePropDef("prop-once", "Inkwell Shrine", {
      hasCollision: false,
      interactable: true,
      interactionRadius: 2.2,
      loreText: "Ancient ink lingers within the basin.",
      promptText: "Read Shrine",
      repeatPolicy: "once",
      rewardContentId: "item-ink-drop",
    });
    const repeatNpcDef = makePropDef("prop-repeat", "Sketch Merchant", {
      hasCollision: false,
      interactable: true,
      interactionRadius: 2.5,
      loreText: "Mind the bridge trolls east of the pond.",
      promptText: "Talk",
      repeatPolicy: "repeatable",
      rewardContentId: "hint-bridge",
    });

    const rend = makeRendition(
      "rend-prop",
      "/public/assets/wanderers/shrine.png",
    );
    const manifest = makeManifest(
      "rel-interact",
      [onceShrineDef, repeatNpcDef],
      [
        makePlacement("p-once", onceShrineDef, -6, 0),
        makePlacement("p-repeat", repeatNpcDef, 6, -4),
      ],
      [rend],
    );

    const overlay = requireOverlay(manifest);
    const initial = createInitialGameplayState(
      DEFAULT_WANDERER_CONFIG,
      1,
      overlay,
    );
    expect(initial.customProps).toHaveLength(2);
    expect(initial.discoveredCustomPropIds).toEqual([]);

    // Out of range -> no interaction
    const farAttempt = interactWithCustomProp(initial, { x: -12, y: 0 });
    expect(farAttempt.interacted).toBe(false);
    expect(farAttempt.prop).toBeNull();

    // First interaction with "once" shrine -> discovered + reward + toast
    const onceFirst = interactWithCustomProp(initial, { x: -5, y: 0 });
    expect(onceFirst.interacted).toBe(true);
    expect(onceFirst.prop?.id).toBe("content-prop-p-once");
    expect(onceFirst.rewardContentId).toBe("item-ink-drop");
    expect(onceFirst.gameplay.discoveredCustomPropIds).toEqual([
      "content-prop-p-once",
    ]);
    expect(onceFirst.gameplay.runStats.loreFound).toBe(1);
    expect(onceFirst.gameplay.toast?.title).toBe("Inkwell Shrine");
    expect(onceFirst.gameplay.toast?.body).toBe(
      "Ancient ink lingers within the basin.",
    );

    // Second interaction with "once" shrine -> blocked
    const onceSecond = interactWithCustomProp(onceFirst.gameplay, {
      x: -5,
      y: 0,
    });
    expect(onceSecond.interacted).toBe(false);
    expect(onceSecond.prop).toBeNull();
    expect(onceSecond.gameplay.discoveredCustomPropIds).toEqual([
      "content-prop-p-once",
    ]);
    expect(onceSecond.gameplay.runStats.loreFound).toBe(1);

    // First interaction with "repeatable" NPC -> discovered + reward + loreFound incremented
    const repFirst = interactWithCustomProp(onceFirst.gameplay, {
      x: 6,
      y: -3.5,
    });
    expect(repFirst.interacted).toBe(true);
    expect(repFirst.rewardContentId).toBe("hint-bridge");
    expect(repFirst.gameplay.discoveredCustomPropIds).toEqual([
      "content-prop-p-once",
      "content-prop-p-repeat",
    ]);
    expect(repFirst.gameplay.runStats.loreFound).toBe(2);

    // Second interaction with "repeatable" NPC -> still interacts, no duplicate id or double lore count
    const repSecond = interactWithCustomProp(repFirst.gameplay, {
      x: 6,
      y: -3.5,
    });
    expect(repSecond.interacted).toBe(true);
    expect(repSecond.rewardContentId).toBe("hint-bridge");
    expect(repSecond.gameplay.discoveredCustomPropIds).toEqual([
      "content-prop-p-once",
      "content-prop-p-repeat",
    ]);
    expect(repSecond.gameplay.runStats.loreFound).toBe(2);
    expect(repSecond.gameplay.toast?.title).toBe("Sketch Merchant");

    // Dead player cannot interact
    const deadAttempt = interactWithCustomProp(
      { ...repSecond.gameplay, runStatus: "dead" },
      { x: 6, y: -3.5 },
    );
    expect(deadAttempt.interacted).toBe(false);
  });

  it("ignores draft terrain layers and props during release hydration", () => {
    const draftTerrain: ContentDefinitionRecord = {
      ...makeTerrainDef("ter-draft", "Draft Floor"),
      status: "draft",
    };
    const draftProp: ContentDefinitionRecord = {
      ...makePropDef("prop-draft", "Draft Prop"),
      status: "draft",
    };
    const manifest = makeManifest(
      "rel-drafts",
      [draftTerrain, draftProp],
      [
        makePlacement("p-dt", draftTerrain, 0, 0),
        makePlacement("p-dp", draftProp, 0, 0),
      ],
      [],
    );

    const overlay = requireOverlay(manifest);
    expect(overlay.customTerrainLayers).toEqual([]);
    expect(overlay.customProps).toEqual([]);
  });
});
