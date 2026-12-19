import type {
  AssetRenditionRecord,
  ContentRoleKind,
  PropMechanicsPayload,
  TerrainLayerMechanicsPayload,
  VisualSetDefinition,
} from "@resync-game-framework/api";
import { resolveMediaUrl } from "../../../views/canvas/visualSetResolver";
import type {
  CustomTerrainLayerRuntime,
  CustomWorldPropRuntime,
  PropPlacementSafetyIssue,
  PropPlacementSafetyResult,
  PropRepeatPolicy,
} from "../../gameplayTypes";
import type { GridBounds, GridPoint } from "../../wandererSimulation";
import type { GroundSurface } from "../../worldMap";
import type {
  ContentRoleAdapterContext,
  ContentRoleAdapterHandler,
  ContentRoleAdapterOutput,
  ContentRoleAdapterRegistry,
} from "../releaseRuntime";

/** Default safe clearing radius around the Origin spawn point `(0, 0)`. */
export const ORIGIN_SPAWN_SAFE_RADIUS = 2.5;

/** Default Ripple Pond wooden footbridge center matching `WORLD_BRIDGE` in `worldMap.ts`. */
export const DEFAULT_BRIDGE_CENTER: GridPoint = { x: 11, y: 7 };

/** Default Ripple Pond bridge deck dimensions matching `WORLD_BRIDGE` in `worldMap.ts`. */
export const DEFAULT_BRIDGE_DIMENSIONS = { height: 2.3, width: 11.4 } as const;

/** Extra walkway margin kept clear around the Ripple Pond bridge corridor. */
export const BRIDGE_CORRIDOR_CLEARANCE = 0.85;

/** Default interaction radius (in world units) for interactable props when not explicitly set. */
export const DEFAULT_PROP_INTERACTION_RADIUS = 2.0;

/** Default actor collision radius matching `resolveWorldStep` in `worldMap.ts`. */
export const DEFAULT_ACTOR_COLLISION_RADIUS = 0.42;

const VALID_GROUND_SURFACES = new Set<GroundSurface>([
  "dirt",
  "grass",
  "stone",
  "wood",
]);

/**
 * Resolves a safe HUD icon URL from a definition's visual set and renditions.
 * Rejects `data:` URLs and unsafe paths via `resolveMediaUrl`.
 */
function resolveSafeIconUrl(
  visualSet: VisualSetDefinition,
  renditionsById: ReadonlyMap<string, AssetRenditionRecord>,
  backendOrigin?: string,
): string | undefined {
  const candidateId =
    visualSet.fallbackIconRenditionId ??
    visualSet.slots.find((slot) => slot.slotId === "icon")?.renditionId ??
    visualSet.slots[0]?.renditionId;
  if (!candidateId) return undefined;
  const record = renditionsById.get(candidateId);
  if (!record) return undefined;
  return (
    resolveMediaUrl(
      { publicUrl: record.publicUrl, storageKey: record.storageKey },
      backendOrigin,
    ) ?? undefined
  );
}

/**
 * Returns `value` when it is a finite number, otherwise `fallback`.
 */
function safeFinite(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

/**
 * Validates and normalizes an optional `GroundSurface` material string.
 */
function sanitizeGroundSurface(raw: unknown): GroundSurface | null {
  if (typeof raw !== "string") return null;
  const normalized = raw.trim().toLowerCase() as GroundSurface;
  return VALID_GROUND_SURFACES.has(normalized) ? normalized : null;
}

/**
 * Validates an optional explicit `GridBounds` rectangle.
 */
function sanitizeWorldBounds(raw: unknown): GridBounds | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const candidate = raw as Record<string, unknown>;
  const minX = candidate.minX;
  const maxX = candidate.maxX;
  const minY = candidate.minY;
  const maxY = candidate.maxY;
  if (
    typeof minX !== "number" ||
    !Number.isFinite(minX) ||
    typeof maxX !== "number" ||
    !Number.isFinite(maxX) ||
    typeof minY !== "number" ||
    !Number.isFinite(minY) ||
    typeof maxY !== "number" ||
    !Number.isFinite(maxY)
  ) {
    return null;
  }
  if (maxX < minX || maxY < minY) return null;
  return { maxX, maxY, minX, minY };
}

/**
 * Returns a non-empty trimmed string, or `undefined` when empty/non-string.
 */
function sanitizeOptionalString(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined;
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

/**
 * Checks whether `point` lies inside (or on the boundary of) `bounds`.
 * @param point - World coordinate
 * @param bounds - Axis-aligned rectangle
 * @returns `true` if `point` is inside `bounds`
 */
export function isPointInBounds(point: GridPoint, bounds: GridBounds): boolean {
  return (
    point.x >= bounds.minX &&
    point.x <= bounds.maxX &&
    point.y >= bounds.minY &&
    point.y <= bounds.maxY
  );
}

/**
 * Resolves a walkable ground surface override from custom terrain layers.
 * When multiple layers with a `surfaceMaterial` overlap `point`, the layer
 * with the highest `layerOrder` (breaking ties by later index) wins.
 * @param layers - Active custom terrain layers
 * @param point - World coordinate to query
 * @returns Overridden `GroundSurface`, or `null` when no layer overrides `point`
 */
export function resolveCustomTerrainSurface(
  layers: readonly CustomTerrainLayerRuntime[] | undefined,
  point: GridPoint,
): GroundSurface | null {
  if (!layers || layers.length === 0) return null;
  let bestSurface: GroundSurface | null = null;
  let bestOrder = Number.NEGATIVE_INFINITY;

  for (const layer of layers) {
    if (!layer.surfaceMaterial) continue;
    if (!isPointInBounds(point, layer.worldBounds)) continue;
    if (layer.layerOrder >= bestOrder) {
      bestOrder = layer.layerOrder;
      bestSurface = layer.surfaceMaterial;
    }
  }

  return bestSurface;
}

/**
 * Checks whether `point` is blocked by any collidable custom terrain layer.
 * Decorative layers (`hasCollision !== true`) never block movement.
 * @param layers - Active custom terrain layers
 * @param point - World coordinate to query
 * @returns `true` ONLY when a layer with `hasCollision === true` contains `point`
 */
export function isBlockedByCustomTerrain(
  layers: readonly CustomTerrainLayerRuntime[] | undefined,
  point: GridPoint,
): boolean {
  if (!layers || layers.length === 0) return false;
  for (const layer of layers) {
    if (layer.hasCollision !== true) continue;
    if (isPointInBounds(point, layer.worldBounds)) {
      return true;
    }
  }
  return false;
}

/**
 * Checks whether an actor at `point` with `actorRadius` is blocked by any
 * colliding custom world prop. Props with `collisionRadius` of `0` or
 * `undefined` are strictly non-blocking.
 * @param props - Active custom world props
 * @param point - Candidate actor world coordinate
 * @param actorRadius - Actor foot collision radius (defaults to `0.42`)
 * @returns `true` when overlapping a prop with `collisionRadius > 0`
 */
export function isBlockedByCustomProps(
  props: readonly CustomWorldPropRuntime[] | undefined,
  point: GridPoint,
  actorRadius = DEFAULT_ACTOR_COLLISION_RADIUS,
): boolean {
  if (!props || props.length === 0) return false;
  const safeActorRadius = Math.max(0, safeFinite(actorRadius, 0));

  for (const prop of props) {
    const radius = prop.collisionRadius ?? 0;
    if (radius <= 0) continue;
    const minDist = radius + safeActorRadius;
    if (
      Math.hypot(point.x - prop.position.x, point.y - prop.position.y) < minDist
    ) {
      return true;
    }
  }

  return false;
}

/**
 * Returns `true` when an actor should be rendered behind a custom world prop
 * based on its grounded `depthAnchorY` (higher Y is further back on screen).
 * @param prop - Custom world prop with `depthAnchorY`
 * @param actorY - Actor world Y coordinate
 * @returns `true` when the actor walks behind the prop
 */
export function isActorBehindProp(
  prop: Pick<CustomWorldPropRuntime, "depthAnchorY">,
  actorY: number,
): boolean {
  return actorY > prop.depthAnchorY;
}

/**
 * Validates that a custom world prop does not obstruct the Origin spawn
 * clearing or the Ripple Pond footbridge corridor.
 * Non-colliding props (`collisionRadius` missing or `<= 0`) always pass.
 * @param prop - Prop placement descriptor (collision radius + world position)
 * @param originPoint - Origin spawn coordinate (defaults to `{ x: 0, y: 0 }`)
 * @param bridgeCenter - Ripple Pond footbridge center (defaults to `{ x: 11, y: 7 }`)
 * @returns Safety report indicating whether placement is safe plus any issues/warnings
 */
export function validatePropPlacementSafety(
  prop: Pick<CustomWorldPropRuntime, "collisionRadius" | "name" | "position">,
  originPoint: GridPoint = { x: 0, y: 0 },
  bridgeCenter: GridPoint = DEFAULT_BRIDGE_CENTER,
): PropPlacementSafetyResult {
  const radius = prop.collisionRadius ?? 0;
  if (radius <= 0) {
    return { issues: [], safe: true, warnings: [] };
  }

  const issues: PropPlacementSafetyIssue[] = [];
  const warnings: string[] = [];
  const label = prop.name || "Prop";

  // 1. Origin spawn clearing check (`ORIGIN_SPAWN_SAFE_RADIUS` = 2.5 units)
  const distToOrigin = Math.hypot(
    prop.position.x - originPoint.x,
    prop.position.y - originPoint.y,
  );
  const minOriginDistance = ORIGIN_SPAWN_SAFE_RADIUS + radius;
  if (distToOrigin < minOriginDistance) {
    const message = `${label} encroaches on the Origin spawn clearing (distance ${distToOrigin.toFixed(2)} < ${minOriginDistance.toFixed(2)}).`;
    issues.push({
      code: "BLOCKS_ORIGIN_SPAWN",
      distance: distToOrigin,
      message,
      minSafeDistance: minOriginDistance,
    });
    warnings.push(message);
  }

  // 2. Ripple Pond wooden footbridge corridor check
  const halfW = DEFAULT_BRIDGE_DIMENSIONS.width / 2;
  const halfH = DEFAULT_BRIDGE_DIMENSIONS.height / 2;
  const dx = Math.max(0, Math.abs(prop.position.x - bridgeCenter.x) - halfW);
  const dy = Math.max(0, Math.abs(prop.position.y - bridgeCenter.y) - halfH);
  const distToBridge = Math.hypot(dx, dy);
  const minBridgeDistance = radius + BRIDGE_CORRIDOR_CLEARANCE;
  if (distToBridge < minBridgeDistance) {
    const message = `${label} blocks the Ripple Pond footbridge corridor (distance ${distToBridge.toFixed(2)} < ${minBridgeDistance.toFixed(2)}).`;
    issues.push({
      code: "BLOCKS_BRIDGE_CORRIDOR",
      distance: distToBridge,
      message,
      minSafeDistance: minBridgeDistance,
    });
    warnings.push(message);
  }

  return {
    issues,
    safe: issues.length === 0,
    warnings,
  };
}

/**
 * Adapter for `role === "terrain-layer"`.
 *
 * Hydrates `CustomTerrainLayerRuntime` entries with `layerOrder`, `worldBounds`,
 * `tiling`, `parallax`, optional `surfaceMaterial` override, and `hasCollision`.
 * Purely decorative terrain layers strictly default to `hasCollision: false`.
 *
 * @param ctx - Hydration context for the approved/published definition
 * @returns Overlay output containing `customTerrainLayers` and metadata
 */
export const adaptTerrainLayer: ContentRoleAdapterHandler = (
  ctx: ContentRoleAdapterContext,
): ContentRoleAdapterOutput | null => {
  if (
    ctx.definition.role !== "terrain-layer" ||
    ctx.definition.mechanics.role !== "terrain-layer"
  ) {
    return null;
  }

  const mechanics = ctx.definition.mechanics as TerrainLayerMechanicsPayload;
  const extended = mechanics as TerrainLayerMechanicsPayload & {
    layerOrder?: unknown;
    surfaceMaterial?: unknown;
    worldBounds?: unknown;
  };
  const iconUrl = resolveSafeIconUrl(
    ctx.definition.visualSet,
    ctx.renditionsById,
    ctx.backendOrigin,
  );
  const layer: "terrain-bg" | "terrain-fg" =
    mechanics.layer === "terrain-fg" ? "terrain-fg" : "terrain-bg";
  const defaultOrder = layer === "terrain-fg" ? 100 : 0;
  const layerOrder = safeFinite(extended.layerOrder, defaultOrder);
  const tileWidth = Math.max(0.1, safeFinite(mechanics.tileWidth, 2));
  const tileHeight = Math.max(0.1, safeFinite(mechanics.tileHeight, 2));
  const parallax = Math.max(0, safeFinite(mechanics.parallaxFactor, 1));
  const surfaceMaterial = sanitizeGroundSurface(extended.surfaceMaterial);
  const hasCollision = mechanics.hasCollision === true;
  const explicitBounds = sanitizeWorldBounds(extended.worldBounds);

  const customTerrainLayers: CustomTerrainLayerRuntime[] = ctx.placements.map(
    (placement) => {
      const scale = Math.max(0.1, safeFinite(placement.scale, 1));
      const halfW = (tileWidth * scale) / 2;
      const halfH = (tileHeight * scale) / 2;
      const worldBounds: GridBounds = explicitBounds ?? {
        maxX: placement.position.x + halfW,
        maxY: placement.position.y + halfH,
        minX: placement.position.x - halfW,
        minY: placement.position.y - halfH,
      };
      return {
        contentDefId: ctx.definition.id,
        hasCollision,
        iconUrl,
        id: `content-terrain-${placement.id}`,
        layer,
        layerOrder,
        name: ctx.definition.name,
        parallax,
        position: { x: placement.position.x, y: placement.position.y },
        scaleWorldUnits: scale,
        slotName: "idle",
        surfaceMaterial,
        tiling: {
          repeatX: Boolean(mechanics.repeatX),
          repeatY: Boolean(mechanics.repeatY),
          tileHeight,
          tileWidth,
        },
        visualSet: ctx.definition.visualSet,
        worldBounds,
      };
    },
  );

  return {
    customTerrainLayers,
    metadata: {
      contentDefId: ctx.definition.id,
      hasCollision,
      layer,
      layerOrder,
      parallax,
      placementCount: customTerrainLayers.length,
      role: "terrain-layer",
      surfaceMaterial,
    },
  };
};

/**
 * Adapter for `role === "prop"` (obstacles, shrines, NPCs, and lore markers).
 *
 * Hydrates `CustomWorldPropRuntime` entries with `depthAnchorY`, optional
 * `collisionRadius` (`0` = non-blocking), `interactionRadius`, `promptText`,
 * `loreText`, `rewardContentId`, `repeatPolicy`, and `visualSet`. Evaluates
 * `validatePropPlacementSafety` on every placement and reports any warnings.
 *
 * @param ctx - Hydration context for the approved/published definition
 * @returns Overlay output containing `customProps` and safety metadata
 */
export const adaptProp: ContentRoleAdapterHandler = (
  ctx: ContentRoleAdapterContext,
): ContentRoleAdapterOutput | null => {
  if (
    ctx.definition.role !== "prop" ||
    ctx.definition.mechanics.role !== "prop"
  ) {
    return null;
  }

  const mechanics = ctx.definition.mechanics as PropMechanicsPayload;
  const extended = mechanics as PropMechanicsPayload & {
    depthAnchorOffsetY?: unknown;
    depthAnchorY?: unknown;
    interactionRadius?: unknown;
    loreText?: unknown;
    promptText?: unknown;
    repeatPolicy?: unknown;
    rewardContentId?: unknown;
  };
  const iconUrl = resolveSafeIconUrl(
    ctx.definition.visualSet,
    ctx.renditionsById,
    ctx.backendOrigin,
  );
  const rawCollisionRadius =
    mechanics.hasCollision === true &&
    typeof mechanics.collisionRadiusTiles === "number" &&
    Number.isFinite(mechanics.collisionRadiusTiles) &&
    mechanics.collisionRadiusTiles > 0
      ? mechanics.collisionRadiusTiles
      : 0;
  const hasCollision = rawCollisionRadius > 0;
  const interactable = Boolean(mechanics.interactable);
  const interactionRadius = interactable
    ? Math.max(
        0,
        safeFinite(extended.interactionRadius, DEFAULT_PROP_INTERACTION_RADIUS),
      )
    : 0;
  const interactionTag = sanitizeOptionalString(mechanics.interactionTag);
  const promptText =
    sanitizeOptionalString(extended.promptText) ??
    (interactable
      ? (interactionTag ?? `Inspect ${ctx.definition.name}`)
      : undefined);
  const loreText =
    sanitizeOptionalString(extended.loreText) ??
    (interactable
      ? sanitizeOptionalString(ctx.definition.description)
      : undefined);
  const rewardContentId = sanitizeOptionalString(extended.rewardContentId);
  const repeatPolicy: PropRepeatPolicy =
    extended.repeatPolicy === "repeatable" ? "repeatable" : "once";
  const destructible = Boolean(mechanics.destructible);
  const maxHealth =
    typeof mechanics.maxHealth === "number" &&
    Number.isFinite(mechanics.maxHealth) &&
    mechanics.maxHealth > 0
      ? mechanics.maxHealth
      : undefined;
  const depthAnchorOffsetY = safeFinite(extended.depthAnchorOffsetY, 0);
  const explicitDepthAnchorY =
    typeof extended.depthAnchorY === "number" &&
    Number.isFinite(extended.depthAnchorY)
      ? extended.depthAnchorY
      : undefined;

  const safetyWarnings: string[] = [];
  const unsafePlacementIds: string[] = [];

  const customProps: CustomWorldPropRuntime[] = ctx.placements.map(
    (placement) => {
      const id = `content-prop-${placement.id}`;
      const position = { x: placement.position.x, y: placement.position.y };
      const depthAnchorY =
        explicitDepthAnchorY ?? placement.position.y + depthAnchorOffsetY;
      const scale = Math.max(0.1, safeFinite(placement.scale, 1));
      const placementSafety = validatePropPlacementSafety({
        collisionRadius: rawCollisionRadius,
        name: ctx.definition.name,
        position,
      });
      if (!placementSafety.safe) {
        unsafePlacementIds.push(id);
        safetyWarnings.push(...placementSafety.warnings);
      }

      return {
        collisionRadius: rawCollisionRadius,
        contentDefId: ctx.definition.id,
        depthAnchorY,
        destructible,
        hasCollision,
        iconUrl,
        id,
        interactable,
        interactionRadius,
        interactionTag,
        loreText,
        maxHealth,
        name: ctx.definition.name,
        placementSafety,
        position,
        promptText,
        repeatPolicy,
        rewardContentId,
        scaleWorldUnits: scale,
        slotName: "idle",
        visualSet: ctx.definition.visualSet,
      };
    },
  );

  return {
    customProps,
    metadata: {
      collisionRadius: rawCollisionRadius,
      contentDefId: ctx.definition.id,
      hasCollision,
      interactable,
      interactionRadius,
      placementCount: customProps.length,
      repeatPolicy,
      rewardContentId,
      role: "prop",
      safetyWarnings,
      unsafePlacementIds,
    },
  };
};

/** Complete map of Lane H world role adapters indexed by `ContentRoleKind`. */
export const WORLD_ADAPTERS: Partial<
  Record<ContentRoleKind, ContentRoleAdapterHandler>
> = {
  prop: adaptProp,
  "terrain-layer": adaptTerrainLayer,
};

/**
 * Registers all Lane H world adapters (`terrain-layer`, `prop`) onto a
 * `ContentRoleAdapterRegistry`.
 * @param registry - Target adapter registry
 */
export function registerWorldAdapters(
  registry: ContentRoleAdapterRegistry,
): void {
  for (const [role, handler] of Object.entries(WORLD_ADAPTERS)) {
    if (handler) {
      registry.register(role as ContentRoleKind, handler);
    }
  }
}
