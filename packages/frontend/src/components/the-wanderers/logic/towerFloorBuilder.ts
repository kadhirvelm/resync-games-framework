import type {
  DiscreteRoomDef,
  RadialFloorPlan,
  RadialWallSegment,
  RoomDoorwaySegment,
  TowerRoomRole,
} from "./towerRoomLayouts";
import { pointInPolygon } from "./towerRoomLayouts";
import type { GridBounds, GridPoint } from "./wandererSimulation";
import type { WorldMapData } from "./worldMap";

/** Declarative divided wall specification (`solid stub — dashed doorway — solid stub`). */
export interface DividedWallSpec {
  accentColor?: string;
  /** Parametric end of the walkable doorway along `from -> to` (`0..1`). */
  doorEndT: number;
  /** Parametric start of the walkable doorway along `from -> to` (`0..1`). */
  doorStartT: number;
  from: GridPoint;
  id: string;
  to: GridPoint;
}

/** Declarative solid wall specification (`from -> to`, no doorway gap). */
export interface SolidWallSpec {
  from: GridPoint;
  id: string;
  to: GridPoint;
}

/** Declarative radial floor specification built from one shared vertex table. */
export interface RadialFloorSketchSpec {
  biome: "earth" | "frost" | "fire";
  bossAccentColor: string;
  bossCenter: GridPoint;
  /** Angles in degrees (`0° = East`, `90° = North`) where arches open into the Boss Room. */
  bossDoorAnglesDeg: readonly number[];
  /** Half-width in degrees of each Boss Room archway. */
  bossDoorHalfSpanDeg: number;
  bossRadius: number;
  bossStairsPos: GridPoint;
  bounds: GridBounds;
  dividedWalls: readonly DividedWallSpec[];
  entrySpawn: GridPoint;
  floorNumber: 1 | 2 | 3;
  fountainPos: GridPoint;
  name: string;
  relicPositions: readonly GridPoint[];
  rooms: readonly DiscreteRoomDef[];
  solidWalls: readonly SolidWallSpec[];
  treasurePos: GridPoint;
}

/** Named world spawn point checked for wall clearance and Boss Room isolation. */
export interface FloorSpawnCheck {
  allowInBossRoom?: boolean;
  label: string;
  point: GridPoint;
}

/** Single spawn placement violation found during a floor audit. */
export interface FloorSpawnViolation {
  drift: number;
  inBossRoom: boolean;
  label: string;
  point: GridPoint;
  reason: "inside-boss-room" | "out-of-bounds" | "wall-overlap";
}

/** Result of auditing a `RadialFloorPlan` against live world collision. */
export interface RadialFloorAuditReport {
  bossReachable: boolean;
  bossStartWalkable: boolean;
  entryWalkable: boolean;
  floorNumber: 1 | 2 | 3;
  /** Outer rooms whose removal disconnects `entrySpawn` from `bossCenter`. */
  mandatoryRoomIds: string[];
  name: string;
  /** Outer rooms that can be bypassed on some path to `bossCenter`. */
  optionalRoomIds: string[];
  outOfBoundsWallIds: string[];
  reachableRoomIds: string[];
  spawnViolations: FloorSpawnViolation[];
  unreachableRoomIds: string[];
}

/** Standard centerline span (world units) for a normal-sized room doorway.
 * With `WILDS_WALL_THICKNESS = 1.25` and player radius `0.42`, a `4.2` span
 * yields a ~`2.95`-unit visual opening and ~`2.11`-unit walkable clearance. */
export function getNormalDoorWidth(): number {
  return 4.2;
}

/**
 * Computes a rounded point on a circle at `deg` degrees (`0° = East`, `90° = North`).
 * @param cx - Circle center X
 * @param cy - Circle center Y
 * @param r - Circle radius
 * @param deg - Angle in degrees
 * @returns Rounded grid point on the circle
 */
export function circlePoint(
  cx: number,
  cy: number,
  r: number,
  deg: number,
): GridPoint {
  const rad = (deg * Math.PI) / 180;
  return {
    x: Math.round((cx + Math.cos(rad) * r) * 100) / 100,
    y: Math.round((cy + Math.sin(rad) * r) * 100) / 100,
  };
}

/**
 * Linearly interpolates between two grid points and rounds to 2 decimal places.
 * @param a - Start point (`t = 0`)
 * @param b - End point (`t = 1`)
 * @param t - Interpolation factor (`0..1`)
 * @returns Interpolated grid point
 */
export function lerpPoint(a: GridPoint, b: GridPoint, t: number): GridPoint {
  return {
    x: Math.round((a.x + (b.x - a.x) * t) * 100) / 100,
    y: Math.round((a.y + (b.y - a.y) * t) * 100) / 100,
  };
}

/**
 * Builds curved solid wall arcs and dashed doorway openings around a central
 * circular Boss Room.
 * @param biome - Floor biome key
 * @param cx - Boss center X
 * @param cy - Boss center Y
 * @param radius - Boss arena radius
 * @param doorAnglesDeg - Archway center angles in degrees
 * @param doorHalfSpanDeg - Archway half-span in degrees
 * @param accentColor - Doorway threshold accent color
 * @returns Matching solid wall arcs and dashed doorway segments
 */
export function buildBossRingGeometry(
  biome: "earth" | "frost" | "fire",
  cx: number,
  cy: number,
  radius: number,
  doorAnglesDeg: readonly number[],
  doorHalfSpanDeg: number,
  accentColor: string,
): {
  doorways: RoomDoorwaySegment[];
  walls: RadialWallSegment[];
} {
  const sorted = [...doorAnglesDeg]
    .map((a) => ((a % 360) + 360) % 360)
    .sort((a, b) => a - b);
  const maxHalfSpanRad = Math.asin(
    Math.min(1, getNormalDoorWidth() / Math.max(0.01, 2 * radius)),
  );
  const effectiveHalfSpanDeg = Math.min(
    doorHalfSpanDeg,
    (maxHalfSpanRad * 180) / Math.PI,
  );
  const walls: RadialWallSegment[] = [];
  const doorways: RoomDoorwaySegment[] = [];

  for (let i = 0; i < sorted.length; i += 1) {
    const dAngle = sorted[i] ?? 0;
    const dStart = dAngle - effectiveHalfSpanDeg;
    const dEnd = dAngle + effectiveHalfSpanDeg;
    doorways.push({
      accentColor,
      biome,
      from: circlePoint(cx, cy, radius, dStart),
      id: `${biome}-boss-door-${i}`,
      to: circlePoint(cx, cy, radius, dEnd),
    });

    const nextAngle = sorted[(i + 1) % sorted.length] ?? 0;
    let gapEnd = nextAngle - effectiveHalfSpanDeg;
    if (gapEnd <= dEnd) gapEnd += 360;
    const steps = Math.max(2, Math.ceil((gapEnd - dEnd) / 14));
    for (let s = 0; s < steps; s += 1) {
      const a0 = dEnd + ((gapEnd - dEnd) * s) / steps;
      const a1 = dEnd + ((gapEnd - dEnd) * (s + 1)) / steps;
      walls.push({
        biome,
        from: circlePoint(cx, cy, radius, a0),
        id: `${biome}-boss-wall-${i}-${s}`,
        to: circlePoint(cx, cy, radius, a1),
      });
    }
  }
  return { doorways, walls };
}

/**
 * Splits a straight room divider (`from -> to`) into exact solid wall stubs
 * framing a walkable dashed doorway between `doorStartT` and `doorEndT`.
 * @param biome - Floor biome key
 * @param spec - Divided wall specification
 * @returns Solid wall stubs and matching dashed doorway segment
 */
export function buildDividedWallGeometry(
  biome: "earth" | "frost" | "fire",
  spec: DividedWallSpec,
): {
  doorway: RoomDoorwaySegment;
  walls: RadialWallSegment[];
} {
  const segLen = Math.hypot(spec.to.x - spec.from.x, spec.to.y - spec.from.y);
  const requestedSpanT = Math.max(0, spec.doorEndT - spec.doorStartT);
  const maxSpanT =
    segLen > 0.01 ? getNormalDoorWidth() / segLen : requestedSpanT;
  const effectiveSpanT = Math.min(requestedSpanT, maxSpanT);
  const midT = (spec.doorStartT + spec.doorEndT) * 0.5;
  const startT = Math.max(0, midT - effectiveSpanT * 0.5);
  const endT = Math.min(1, midT + effectiveSpanT * 0.5);
  const d0 = lerpPoint(spec.from, spec.to, startT);
  const d1 = lerpPoint(spec.from, spec.to, endT);
  const walls: RadialWallSegment[] = [];
  if (startT > 0.01) {
    walls.push({ biome, from: spec.from, id: `${spec.id}-wall-a`, to: d0 });
  }
  if (endT < 0.99) {
    walls.push({ biome, from: d1, id: `${spec.id}-wall-b`, to: spec.to });
  }
  return {
    doorway: {
      ...(spec.accentColor ? { accentColor: spec.accentColor } : {}),
      biome,
      from: d0,
      id: `${spec.id}-door`,
      to: d1,
    },
    walls,
  };
}

/**
 * Compiles a single declarative `RadialFloorSketchSpec` into a `RadialFloorPlan`
 * whose boss ring, divided walls, solid walls, doorways, and room polygons are
 * guaranteed to share identical geometry.
 * @param spec - Declarative floor sketch spec
 * @returns Compiled radial floor plan
 */
export function buildRadialFloorPlan(
  spec: RadialFloorSketchSpec,
): RadialFloorPlan {
  const bossRing = buildBossRingGeometry(
    spec.biome,
    spec.bossCenter.x,
    spec.bossCenter.y,
    spec.bossRadius,
    spec.bossDoorAnglesDeg,
    spec.bossDoorHalfSpanDeg,
    spec.bossAccentColor,
  );
  const dividers = spec.dividedWalls.map((d) =>
    buildDividedWallGeometry(spec.biome, d),
  );
  const solidWalls: RadialWallSegment[] = spec.solidWalls.map((w) => ({
    biome: spec.biome,
    from: w.from,
    id: w.id,
    to: w.to,
  }));

  return {
    biome: spec.biome,
    bossCenter: spec.bossCenter,
    bossRadius: spec.bossRadius,
    bossStairsPos: spec.bossStairsPos,
    bounds: spec.bounds,
    doorways: [...bossRing.doorways, ...dividers.map((d) => d.doorway)],
    entrySpawn: spec.entrySpawn,
    floorNumber: spec.floorNumber,
    fountainPos: spec.fountainPos,
    name: spec.name,
    relicPositions: spec.relicPositions,
    rooms: spec.rooms,
    treasurePos: spec.treasurePos,
    walls: [
      ...bossRing.walls,
      ...dividers.flatMap((d) => d.walls),
      ...solidWalls,
    ],
  };
}

/**
 * Audits a radial floor plan using live movement collision (`resolvePosition`):
 * verifies `entrySpawn -> bossCenter` reachability, classifies every outer room
 * as mandatory (cannot be skipped) vs optional vs unreachable, checks wall
 * bounds, and validates spawn clearance.
 * @param plan - Compiled radial floor plan to audit
 * @param world - Generated Tower world map
 * @param resolvePosition - Live world collision resolver (e.g. `resolveWorldPosition`)
 * @param spawns - Optional list of world spawns on this floor to verify
 * @param gridStep - BFS sampling step in world units (default `2`)
 * @returns Structured audit report
 */
export function auditRadialFloorPlan(
  plan: RadialFloorPlan,
  world: WorldMapData,
  resolvePosition: (
    point: GridPoint,
    world: WorldMapData,
    radius?: number,
  ) => GridPoint,
  spawns: readonly FloorSpawnCheck[] = [],
  gridStep = 1,
): RadialFloorAuditReport {
  const { bounds, entrySpawn, bossCenter } = plan;
  const cols = Math.floor((bounds.maxX - bounds.minX) / gridStep) + 1;
  const rows = Math.floor((bounds.maxY - bounds.minY) / gridStep) + 1;

  const toCell = (x: number, y: number) => ({
    c: Math.max(
      0,
      Math.min(cols - 1, Math.round((x - bounds.minX) / gridStep)),
    ),
    r: Math.max(
      0,
      Math.min(rows - 1, Math.round((y - bounds.minY) / gridStep)),
    ),
  });
  const toWorld = (c: number, r: number): GridPoint => ({
    x: bounds.minX + c * gridStep,
    y: bounds.minY + r * gridStep,
  });

  const roomAtPoint = (pt: GridPoint): DiscreteRoomDef | null => {
    const dBoss = Math.hypot(pt.x - bossCenter.x, pt.y - bossCenter.y);
    if (dBoss <= plan.bossRadius) {
      return plan.rooms.find((r) => r.role === "boss") ?? null;
    }
    for (const room of plan.rooms) {
      if (room.role === "boss") continue;
      if (pointInPolygon(pt, room.polygon)) return room;
    }
    return null;
  };

  const walkable = new Uint8Array(cols * rows);
  const cellRoomIds: Array<string | null> = new Array(cols * rows).fill(null);
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      const pt = toWorld(c, r);
      const resolved = resolvePosition(pt, world, 0.42);
      const idx = r * cols + c;
      if (Math.hypot(resolved.x - pt.x, resolved.y - pt.y) < 0.05) {
        walkable[idx] = 1;
        cellRoomIds[idx] = roomAtPoint(pt)?.id ?? null;
      }
    }
  }

  const start = toCell(entrySpawn.x, entrySpawn.y);
  const goal = toCell(bossCenter.x, bossCenter.y);
  const startIdx = start.r * cols + start.c;
  const goalIdx = goal.r * cols + goal.c;

  const runBfs = (
    blockedRoomId?: string,
  ): { reachedGoal: boolean; visitedRooms: Set<string> } => {
    const visited = new Uint8Array(cols * rows);
    const visitedRooms = new Set<string>();
    if (!walkable[startIdx]) return { reachedGoal: false, visitedRooms };
    const queue: number[] = [startIdx];
    visited[startIdx] = 1;
    const startRoomId = cellRoomIds[startIdx];
    if (startRoomId) visitedRooms.add(startRoomId);
    let reachedGoal = false;

    for (let head = 0; head < queue.length; head += 1) {
      const cur = queue[head];
      if (cur === undefined) continue;
      if (cur === goalIdx) reachedGoal = true;
      const cr = Math.floor(cur / cols);
      const cc = cur % cols;
      const neighbors: ReadonlyArray<readonly [number, number]> = [
        [cc + 1, cr],
        [cc - 1, cr],
        [cc, cr + 1],
        [cc, cr - 1],
      ];
      for (const [nc, nr] of neighbors) {
        if (nc < 0 || nc >= cols || nr < 0 || nr >= rows) continue;
        const nIdx = nr * cols + nc;
        if (visited[nIdx] || !walkable[nIdx]) continue;
        const roomId = cellRoomIds[nIdx];
        if (blockedRoomId && roomId === blockedRoomId) continue;
        visited[nIdx] = 1;
        if (roomId) visitedRooms.add(roomId);
        queue.push(nIdx);
      }
    }
    return { reachedGoal, visitedRooms };
  };

  const full = runBfs();
  const outerRooms = plan.rooms.filter(
    (r) => r.role !== "entry" && r.role !== "boss",
  );
  const reachableRoomIds: string[] = [];
  const unreachableRoomIds: string[] = [];
  const mandatoryRoomIds: string[] = [];
  const optionalRoomIds: string[] = [];

  for (const room of outerRooms) {
    if (!full.visitedRooms.has(room.id)) {
      unreachableRoomIds.push(room.id);
      continue;
    }
    reachableRoomIds.push(room.id);
    if (full.reachedGoal && !runBfs(room.id).reachedGoal) {
      mandatoryRoomIds.push(room.id);
    } else {
      optionalRoomIds.push(room.id);
    }
  }

  const outOfBoundsWallIds: string[] = [];
  for (const wall of plan.walls) {
    const out =
      Math.min(wall.from.x, wall.to.x) < bounds.minX - 0.05 ||
      Math.max(wall.from.x, wall.to.x) > bounds.maxX + 0.05 ||
      Math.min(wall.from.y, wall.to.y) < bounds.minY - 0.05 ||
      Math.max(wall.from.y, wall.to.y) > bounds.maxY + 0.05;
    if (out) outOfBoundsWallIds.push(wall.id);
  }

  const spawnViolations: FloorSpawnViolation[] = [];
  for (const spawn of spawns) {
    const out =
      spawn.point.x < bounds.minX ||
      spawn.point.x > bounds.maxX ||
      spawn.point.y < bounds.minY ||
      spawn.point.y > bounds.maxY;
    const inBoss =
      Math.hypot(spawn.point.x - bossCenter.x, spawn.point.y - bossCenter.y) <=
      plan.bossRadius;
    const resolved = resolvePosition(spawn.point, world, 0.42);
    const drift =
      Math.round(
        Math.hypot(resolved.x - spawn.point.x, resolved.y - spawn.point.y) *
          100,
      ) / 100;

    if (out) {
      spawnViolations.push({
        drift,
        inBossRoom: inBoss,
        label: spawn.label,
        point: spawn.point,
        reason: "out-of-bounds",
      });
    } else if (!spawn.allowInBossRoom && inBoss) {
      spawnViolations.push({
        drift,
        inBossRoom: true,
        label: spawn.label,
        point: spawn.point,
        reason: "inside-boss-room",
      });
    } else if (drift >= 0.05) {
      spawnViolations.push({
        drift,
        inBossRoom: inBoss,
        label: spawn.label,
        point: spawn.point,
        reason: "wall-overlap",
      });
    }
  }

  return {
    bossReachable: full.reachedGoal,
    bossStartWalkable: walkable[goalIdx] === 1,
    entryWalkable: walkable[startIdx] === 1,
    floorNumber: plan.floorNumber,
    mandatoryRoomIds,
    name: plan.name,
    optionalRoomIds,
    outOfBoundsWallIds,
    reachableRoomIds,
    spawnViolations,
    unreachableRoomIds,
  };
}

/** Role fill colors used by the SVG blueprint exporter. */
const SVG_ROLE_FILLS: Record<TowerRoomRole, string> = {
  boss: "#fecaca",
  combat: "#e2e8f0",
  elite: "#fde68a",
  entry: "#bbf7d0",
  fountain: "#bae6fd",
  relic: "#ddd6fe",
  treasure: "#fef08a",
};

/**
 * Exports a clean, north-up SVG blueprint of a `RadialFloorPlan` (with rooms,
 * solid walls, dashed doorways, entry, boss, fountain, relics, and optional
 * spawn dots) for side-by-side visual review against a hand-drawn sketch.
 * @param plan - Compiled radial floor plan
 * @param spawns - Optional spawn points to plot on the blueprint
 * @returns Standalone SVG markup string
 */
export function renderFloorBlueprintSvg(
  plan: RadialFloorPlan,
  spawns: readonly FloorSpawnCheck[] = [],
): string {
  const { bounds } = plan;
  const pad = 8;
  const scale = 6;
  const width = (bounds.maxX - bounds.minX + pad * 2) * scale;
  const height = (bounds.maxY - bounds.minY + pad * 2) * scale;
  const sx = (x: number) => ((x - bounds.minX + pad) * scale).toFixed(1);
  const sy = (y: number) => ((bounds.maxY - y + pad) * scale).toFixed(1);

  const lines: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`,
    `  <rect width="100%" height="100%" fill="#fffaf0"/>`,
    `  <text x="16" y="28" font-family="Inter, sans-serif" font-size="16" font-weight="700" fill="#1e293b">${plan.name}</text>`,
  ];

  // Room fills + labels
  for (const room of plan.rooms) {
    const pts = room.polygon.map((p) => `${sx(p.x)},${sy(p.y)}`).join(" ");
    lines.push(
      `  <polygon points="${pts}" fill="${SVG_ROLE_FILLS[room.role]}" fill-opacity="0.55" stroke="none"/>`,
    );
  }

  // Outer perimeter
  lines.push(
    `  <rect x="${sx(bounds.minX)}" y="${sy(bounds.maxY)}" width="${((bounds.maxX - bounds.minX) * scale).toFixed(1)}" height="${((bounds.maxY - bounds.minY) * scale).toFixed(1)}" fill="none" stroke="#1e293b" stroke-width="5"/>`,
  );

  // Dashed doorways
  for (const door of plan.doorways) {
    lines.push(
      `  <line x1="${sx(door.from.x)}" y1="${sy(door.from.y)}" x2="${sx(door.to.x)}" y2="${sy(door.to.y)}" stroke="${door.accentColor ?? "#0f766e"}" stroke-width="4" stroke-dasharray="10 7" stroke-linecap="round"/>`,
    );
  }

  // Solid interior walls
  for (const wall of plan.walls) {
    lines.push(
      `  <line x1="${sx(wall.from.x)}" y1="${sy(wall.from.y)}" x2="${sx(wall.to.x)}" y2="${sy(wall.to.y)}" stroke="#1e293b" stroke-width="5" stroke-linecap="round"/>`,
    );
  }

  // Room labels
  for (const room of plan.rooms) {
    lines.push(
      `  <text x="${sx(room.center.x)}" y="${sy(room.center.y)}" text-anchor="middle" font-family="Inter, sans-serif" font-size="11" font-weight="700" fill="#1e293b">${room.name}</text>`,
    );
    lines.push(
      `  <text x="${sx(room.center.x)}" y="${(Number(sy(room.center.y)) + 13).toFixed(1)}" text-anchor="middle" font-family="Inter, sans-serif" font-size="9" fill="#475569">${room.role.toUpperCase()}</text>`,
    );
  }

  // Key markers (Entry, Boss, Fountain, Relics)
  lines.push(
    `  <circle cx="${sx(plan.entrySpawn.x)}" cy="${sy(plan.entrySpawn.y)}" r="7" fill="#16a34a" stroke="#fff" stroke-width="2"/>`,
  );
  lines.push(
    `  <circle cx="${sx(plan.bossCenter.x)}" cy="${sy(plan.bossCenter.y)}" r="9" fill="#dc2626" stroke="#fff" stroke-width="2"/>`,
  );
  lines.push(
    `  <circle cx="${sx(plan.fountainPos.x)}" cy="${sy(plan.fountainPos.y)}" r="6" fill="#0284c7" stroke="#fff" stroke-width="2"/>`,
  );
  for (const relic of plan.relicPositions) {
    lines.push(
      `  <circle cx="${sx(relic.x)}" cy="${sy(relic.y)}" r="6" fill="#7c3aed" stroke="#fff" stroke-width="2"/>`,
    );
  }

  // Optional spawns
  for (const spawn of spawns) {
    lines.push(
      `  <circle cx="${sx(spawn.point.x)}" cy="${sy(spawn.point.y)}" r="4" fill="#ea580c" stroke="#1e293b" stroke-width="1"/>`,
    );
  }

  lines.push("</svg>");
  return lines.join("\n");
}
