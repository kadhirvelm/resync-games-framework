import type { GridBounds, GridPoint } from "./wandererSimulation";

/** Full open-world sketchbook bounds (`48 × 36` world units). */
const WORLD_BOUNDS: GridBounds = {
  maxX: 24,
  maxY: 18,
  minX: -24,
  minY: -18,
};

/** Named area shown on the minimap and region tag. */
interface WorldLandmark {
  color: string;
  id: string;
  name: string;
  point: GridPoint;
  radius: number;
}

/** Soft organic ground patch painted underneath paths and props. */
interface MeadowPatch {
  color: string;
  radiusX: number;
  radiusY: number;
  rotation: number;
  x: number;
  y: number;
}

/** Walkable dirt/stone trail connecting landmarks across the map. */
interface WorldPath {
  points: GridPoint[];
  width: number;
}

/** Decorative and/or solid prop depth-sorted with the player character. */
export interface WorldProp {
  collisionRadius: number;
  kind: "bush" | "flower" | "pillar" | "pine" | "rock" | "signpost" | "tree";
  scale: number;
  tint: string;
  x: number;
  y: number;
}

/** Scenic water feature with an optional wooden footbridge across it. */
export interface WorldPond {
  center: GridPoint;
  radiusX: number;
  radiusY: number;
}

/** Bridge segment that lets the character walk across water. */
export interface WorldBridge {
  height: number;
  width: number;
  x: number;
  y: number;
}

/** Walkable ground material used for surface-aware footstep audio. */
export type GroundSurface = "dirt" | "grass" | "stone" | "wood";

/** Complete generated sketchbook map data shared by renderer, physics, and minimap. */
export interface WorldMapData {
  bounds: GridBounds;
  bridge: WorldBridge;
  landmarks: WorldLandmark[];
  meadowPatches: MeadowPatch[];
  paths: WorldPath[];
  pond: WorldPond;
  props: WorldProp[];
  tufts: Array<{ scale: number; x: number; y: number }>;
}

/** Simple deterministic PRNG (Mulberry32) so the map stays identical across loads. */
function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state += 0x6d2b79f5;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Five memorable regions anchored around the Origin Clearing. */
const WORLD_LANDMARKS: WorldLandmark[] = [
  {
    color: "#e89c3d",
    id: "origin-clearing",
    name: "Origin Clearing",
    point: { x: 0, y: 0 },
    radius: 6,
  },
  {
    color: "#4d8b55",
    id: "sketchwood-grove",
    name: "Sketchwood Grove",
    point: { x: -13, y: 9 },
    radius: 8,
  },
  {
    color: "#3b92c4",
    id: "ripple-pond",
    name: "Ripple Pond",
    point: { x: 11, y: 7 },
    radius: 8,
  },
  {
    color: "#8b7f72",
    id: "inkstone-ruins",
    name: "Inkstone Ruins",
    point: { x: -12, y: -9 },
    radius: 7,
  },
  {
    color: "#c99f3f",
    id: "sunlit-meadow",
    name: "Sunlit Meadow",
    point: { x: 12, y: -8 },
    radius: 8,
  },
];

const WORLD_POND: WorldPond = {
  center: { x: 11, y: 7 },
  radiusX: 5.4,
  radiusY: 3.6,
};

const WORLD_BRIDGE: WorldBridge = {
  height: 2.3,
  width: 11.4,
  x: 11,
  y: 7,
};

/**
 * Checks whether a point lies on the wooden bridge spanning Ripple Pond.
 * @param point - World coordinate
 * @param bridge - Bridge rectangle descriptor
 * @returns True when standing on the bridge deck
 */
export function isPointOnBridge(
  point: GridPoint,
  bridge: WorldBridge = WORLD_BRIDGE,
): boolean {
  const halfW = bridge.width / 2;
  const halfH = bridge.height / 2;
  return (
    point.x >= bridge.x - halfW &&
    point.x <= bridge.x + halfW &&
    point.y >= bridge.y - halfH &&
    point.y <= bridge.y + halfH
  );
}

/**
 * Checks whether a point falls inside the deep pond ellipse (outside the bridge).
 * @param point - World coordinate
 * @param pond - Pond ellipse
 * @param bridge - Walkable wooden bridge
 * @returns True when the coordinate is blocked water
 */
export function isPointInPond(
  point: GridPoint,
  pond: WorldPond = WORLD_POND,
  bridge: WorldBridge = WORLD_BRIDGE,
): boolean {
  if (isPointOnBridge(point, bridge)) return false;
  const nx = (point.x - pond.center.x) / pond.radiusX;
  const ny = (point.y - pond.center.y) / pond.radiusY;
  return nx * nx + ny * ny < 1;
}

/**
 * Builds the deterministic open-world sketchbook map.
 * @returns Complete immutable world layout
 */
export function generateSketchWorld(): WorldMapData {
  const rng = createSeededRng(4207);

  const meadowPatches: MeadowPatch[] = [
    { color: "#e5ebd0", radiusX: 11, radiusY: 8, rotation: -0.2, x: -13, y: 9 },
    { color: "#dfe8c8", radiusX: 8, radiusY: 6.5, rotation: 0.3, x: -17, y: 4 },
    { color: "#f3e9c8", radiusX: 12, radiusY: 8, rotation: 0.15, x: 12, y: -8 },
    {
      color: "#e9e6d5",
      radiusX: 10,
      radiusY: 7,
      rotation: -0.1,
      x: -12,
      y: -9,
    },
    {
      color: "#dcedf0",
      radiusX: 8.6,
      radiusY: 6.4,
      rotation: 0.1,
      x: 11,
      y: 7,
    },
    { color: "#f2ebd8", radiusX: 6.6, radiusY: 5.2, rotation: 0, x: 0, y: 0 },
  ];

  const paths: WorldPath[] = [
    {
      points: [
        { x: -14, y: 9 },
        { x: -8, y: 5 },
        { x: -3, y: 1.5 },
        { x: 0, y: 0 },
      ],
      width: 1.7,
    },
    {
      points: [
        { x: 0, y: 0 },
        { x: 3.8, y: 3.2 },
        { x: 6, y: 7 },
        { x: 16, y: 7 },
      ],
      width: 1.7,
    },
    {
      points: [
        { x: 0, y: 0 },
        { x: -4.5, y: -3.5 },
        { x: -9.5, y: -7.5 },
        { x: -13, y: -9 },
      ],
      width: 1.5,
    },
    {
      points: [
        { x: 0, y: 0 },
        { x: 5.2, y: -3.2 },
        { x: 9.5, y: -6.8 },
        { x: 14, y: -9 },
      ],
      width: 1.6,
    },
  ];

  const props: WorldProp[] = [];

  // Hand-placed ruin pillars around Inkstone Ruins
  const ruinOffsets: GridPoint[] = [
    { x: -14.8, y: -7.2 },
    { x: -9.4, y: -7.1 },
    { x: -15.2, y: -11.4 },
    { x: -9.8, y: -11.6 },
    { x: -12.4, y: -13.1 },
  ];
  for (const spot of ruinOffsets) {
    props.push({
      collisionRadius: 0.65,
      kind: "pillar",
      scale: 0.95 + rng() * 0.25,
      tint: "#b8afa1",
      x: spot.x,
      y: spot.y,
    });
  }

  // Friendly signpost near the Origin Clearing crossroads
  props.push({
    collisionRadius: 0.35,
    kind: "signpost",
    scale: 1,
    tint: "#9f7a4d",
    x: 2.3,
    y: 1.2,
  });

  // Forest ring around Sketchwood Grove and world edges
  const isNearPathOrLandmark = (x: number, y: number): boolean => {
    if (Math.hypot(x, y) < 5.2) return true;
    if (isPointInPond({ x, y }, WORLD_POND, WORLD_BRIDGE)) return true;
    if (isPointOnBridge({ x, y }, WORLD_BRIDGE)) return true;
    if (Math.hypot(x - 11, y - 7) < 7.2) return true;
    if (Math.hypot(x + 12, y + 9) < 4.5) return true;
    if (Math.hypot(x - 12, y + 8) < 4.2) return true;
    // Keep narrow corridor clear around straight paths
    if (Math.abs(y - x * 0.72) < 1.8 && x < 2 && x > -15) return true;
    if (Math.abs(y + x * 0.66) < 1.8 && x > -2 && x < 15) return true;
    return false;
  };

  for (let i = 0; i < 42; i += 1) {
    const x =
      i < 16
        ? -20 + rng() * 14
        : WORLD_BOUNDS.minX +
          1.8 +
          rng() * (WORLD_BOUNDS.maxX - WORLD_BOUNDS.minX - 3.6);
    const y =
      i < 16
        ? 3 + rng() * 13
        : WORLD_BOUNDS.minY +
          1.8 +
          rng() * (WORLD_BOUNDS.maxY - WORLD_BOUNDS.minY - 3.6);
    if (isNearPathOrLandmark(x, y)) continue;
    const tooClose = props.some((p) => Math.hypot(p.x - x, p.y - y) < 2.2);
    if (tooClose) continue;
    const isPine = rng() > 0.45;
    props.push({
      collisionRadius: isPine ? 0.55 : 0.62,
      kind: isPine ? "pine" : "tree",
      scale: 0.85 + rng() * 0.45,
      tint: isPine ? "#4a7a5c" : "#6b9e63",
      x,
      y,
    });
  }

  // Scattered boulders and bushes
  for (let i = 0; i < 22; i += 1) {
    const x =
      WORLD_BOUNDS.minX +
      2 +
      rng() * (WORLD_BOUNDS.maxX - WORLD_BOUNDS.minX - 4);
    const y =
      WORLD_BOUNDS.minY +
      2 +
      rng() * (WORLD_BOUNDS.maxY - WORLD_BOUNDS.minY - 4);
    if (
      Math.hypot(x, y) < 4 ||
      isPointInPond({ x, y }, WORLD_POND, WORLD_BRIDGE)
    ) {
      continue;
    }
    if (isPointOnBridge({ x, y }, WORLD_BRIDGE)) continue;
    const tooClose = props.some((p) => Math.hypot(p.x - x, p.y - y) < 1.8);
    if (tooClose) continue;
    const isRock = rng() > 0.52;
    props.push({
      collisionRadius: isRock ? 0.52 : 0.35,
      kind: isRock ? "rock" : "bush",
      scale: 0.8 + rng() * 0.4,
      tint: isRock ? "#a3a8ad" : "#7ca86e",
      x,
      y,
    });
  }

  // Walkable wildflowers clustered nicely in Sunlit Meadow and clearings
  const flowerColors = ["#f4a261", "#e9c46a", "#e76f51", "#7ea8e8", "#f28482"];
  for (let i = 0; i < 44; i += 1) {
    const inMeadow = i < 20;
    const x = inMeadow
      ? 6 + rng() * 14
      : WORLD_BOUNDS.minX +
        2 +
        rng() * (WORLD_BOUNDS.maxX - WORLD_BOUNDS.minX - 4);
    const y = inMeadow
      ? -15 + rng() * 12
      : WORLD_BOUNDS.minY +
        2 +
        rng() * (WORLD_BOUNDS.maxY - WORLD_BOUNDS.minY - 4);
    if (isPointInPond({ x, y }, WORLD_POND, WORLD_BRIDGE)) continue;
    props.push({
      collisionRadius: 0,
      kind: "flower",
      scale: 0.75 + rng() * 0.45,
      tint: flowerColors[Math.floor(rng() * flowerColors.length)] ?? "#e9c46a",
      x,
      y,
    });
  }

  const tufts: Array<{ scale: number; x: number; y: number }> = [];
  for (let i = 0; i < 95; i += 1) {
    const x =
      WORLD_BOUNDS.minX +
      1.5 +
      rng() * (WORLD_BOUNDS.maxX - WORLD_BOUNDS.minX - 3);
    const y =
      WORLD_BOUNDS.minY +
      1.5 +
      rng() * (WORLD_BOUNDS.maxY - WORLD_BOUNDS.minY - 3);
    if (isPointInPond({ x, y }, WORLD_POND, WORLD_BRIDGE)) continue;
    tufts.push({ scale: 0.7 + rng() * 0.65, x, y });
  }

  return {
    bounds: WORLD_BOUNDS,
    bridge: WORLD_BRIDGE,
    landmarks: WORLD_LANDMARKS,
    meadowPatches,
    paths,
    pond: WORLD_POND,
    props,
    tufts,
  };
}

/**
 * Resolves simple circle-vs-prop and pond-edge collisions while clamping to
 * the world bounds so the character glides around trees, pillars, and water.
 * @param point - Candidate world coordinate
 * @param world - Active generated world map
 * @param playerRadius - Character foot collision radius
 * @returns Valid walkable position
 */
export function resolveWorldPosition(
  point: GridPoint,
  world: WorldMapData,
  playerRadius = 0.42,
): GridPoint {
  let x = Math.min(
    world.bounds.maxX - 1.2,
    Math.max(world.bounds.minX + 1.2, point.x),
  );
  let y = Math.min(
    world.bounds.maxY - 1.2,
    Math.max(world.bounds.minY + 1.2, point.y),
  );

  // Push smoothly out of the pond ellipse unless walking across the wooden bridge
  if (isPointInPond({ x, y }, world.pond, world.bridge)) {
    const dx = x - world.pond.center.x;
    const dy = y - world.pond.center.y;
    const nx = dx / world.pond.radiusX;
    const ny = dy / world.pond.radiusY;
    const dist = Math.hypot(nx, ny);
    if (dist > 0.0001) {
      x = world.pond.center.x + (nx / dist) * world.pond.radiusX * 1.03;
      y = world.pond.center.y + (ny / dist) * world.pond.radiusY * 1.03;
    } else {
      y = world.pond.center.y - world.pond.radiusY * 1.03;
    }
  }

  // Push out of solid prop trunks/pillars/rocks
  for (const prop of world.props) {
    if (prop.collisionRadius <= 0) continue;
    const dx = x - prop.x;
    const dy = y - prop.y;
    const minDist = prop.collisionRadius + playerRadius;
    const dist = Math.hypot(dx, dy);
    if (dist > 0.0001 && dist < minDist) {
      const push = minDist / dist;
      x = prop.x + dx * push;
      y = prop.y + dy * push;
    }
  }

  return {
    x: Math.min(world.bounds.maxX - 1.2, Math.max(world.bounds.minX + 1.2, x)),
    y: Math.min(world.bounds.maxY - 1.2, Math.max(world.bounds.minY + 1.2, y)),
  };
}

/**
 * Checks whether a world coordinate overlaps the pond or any solid prop.
 * @param point - Candidate world coordinate
 * @param world - Active generated world map
 * @param playerRadius - Character foot collision radius
 * @returns True if `point` is blocked by bounds, water, or a solid prop
 */
function isWorldPointBlocked(
  point: GridPoint,
  world: WorldMapData,
  playerRadius: number,
): boolean {
  if (
    point.x < world.bounds.minX + 1.2 ||
    point.x > world.bounds.maxX - 1.2 ||
    point.y < world.bounds.minY + 1.2 ||
    point.y > world.bounds.maxY - 1.2
  ) {
    return true;
  }
  if (isPointInPond(point, world.pond, world.bridge)) {
    return true;
  }
  for (const prop of world.props) {
    if (prop.collisionRadius <= 0) continue;
    const minDist = prop.collisionRadius + playerRadius;
    if (Math.hypot(point.x - prop.x, point.y - prop.y) < minDist - 0.002) {
      return true;
    }
  }
  return false;
}

/**
 * Resolves movement from `from` to `to` with smooth tangent wall-sliding and
 * Celeste-style corner correction: when a walk or dash barely clips the outer
 * lip of a tree, boulder, or ruin pillar, nudges laterally around the corner
 * so momentum flows smoothly instead of snagging.
 * @param from - Previous valid world coordinate
 * @param to - Desired next world coordinate
 * @param world - Active generated world map
 * @param playerRadius - Character foot collision radius
 * @returns Valid walkable position preserving tangential momentum
 */
export function resolveWorldStep(
  from: GridPoint,
  to: GridPoint,
  world: WorldMapData,
  playerRadius = 0.42,
): GridPoint {
  if (!isWorldPointBlocked(to, world, playerRadius)) {
    return to;
  }

  const moveX = to.x - from.x;
  const moveY = to.y - from.y;
  const moveLen = Math.hypot(moveX, moveY);
  if (moveLen < 0.0001) {
    return resolveWorldPosition(to, world, playerRadius);
  }

  // Perpendicular unit vector for Celeste-style lateral corner nudge probes
  const perpX = -moveY / moveLen;
  const perpY = moveX / moveLen;
  const nudgeDistances = [0.09, 0.18, 0.28];

  for (const nudge of nudgeDistances) {
    for (const sign of [1, -1]) {
      const candidate = {
        x: to.x + perpX * nudge * sign,
        y: to.y + perpY * nudge * sign,
      };
      if (!isWorldPointBlocked(candidate, world, playerRadius)) {
        return candidate;
      }
    }
  }

  return resolveWorldPosition(to, world, playerRadius);
}

/**
 * Computes shortest distance from `point` to line segment `a -> b`.
 * @param point - Query world coordinate
 * @param a - Segment start
 * @param b - Segment end
 * @returns Euclidean distance in world units
 */
function distanceToSegment(
  point: GridPoint,
  a: GridPoint,
  b: GridPoint,
): number {
  const vx = b.x - a.x;
  const vy = b.y - a.y;
  const lenSq = vx * vx + vy * vy;
  if (lenSq < 0.0001) {
    return Math.hypot(point.x - a.x, point.y - a.y);
  }
  const t = Math.max(
    0,
    Math.min(1, ((point.x - a.x) * vx + (point.y - a.y) * vy) / lenSq),
  );
  return Math.hypot(point.x - (a.x + t * vx), point.y - (a.y + t * vy));
}

/**
 * Resolves the walkable ground surface underneath `point` so footsteps match
 * the visual terrain (wooden bridge, stone plaza/ruins, dirt trails, or grass).
 * @param point - Character world coordinate
 * @param world - Active world map
 * @returns Ground surface material
 */
export function getSurfaceAt(
  point: GridPoint,
  world: WorldMapData,
): GroundSurface {
  // 1. Wooden footbridge over Ripple Pond
  if (isPointOnBridge(point, world.bridge)) {
    return "wood";
  }

  // 2. Origin Clearing stone compass plaza
  const plazaNx = point.x / 2.85;
  const plazaNy = point.y / 2.25;
  if (plazaNx * plazaNx + plazaNy * plazaNy <= 1) {
    return "stone";
  }

  // 3. Inkstone Ruins stone courtyard
  if (Math.hypot(point.x + 12.2, point.y + 9.6) <= 4.4) {
    return "stone";
  }

  // 4. Sandy dirt trails connecting landmarks
  for (const path of world.paths) {
    const halfWidth = path.width * 0.55;
    for (let i = 1; i < path.points.length; i += 1) {
      const a = path.points[i - 1];
      const b = path.points[i];
      if (!a || !b) continue;
      if (distanceToSegment(point, a, b) <= halfWidth) {
        return "dirt";
      }
    }
  }

  return "grass";
}

/**
 * Returns the nearest named landmark/region for the given world position.
 * @param point - Player or camera position
 * @param world - Active world map
 * @returns Friendly region name
 */
export function getRegionName(point: GridPoint, world: WorldMapData): string {
  let closest = world.landmarks[0];
  let bestDist = Number.POSITIVE_INFINITY;

  for (const landmark of world.landmarks) {
    const dist = Math.hypot(
      point.x - landmark.point.x,
      point.y - landmark.point.y,
    );
    if (dist < bestDist) {
      bestDist = dist;
      closest = landmark;
    }
  }

  if (closest && bestDist <= closest.radius + 3.5) {
    return closest.name;
  }
  return "Open Meadow";
}
