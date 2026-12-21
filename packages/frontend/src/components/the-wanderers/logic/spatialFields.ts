import type { GridPoint } from "./wandererSimulation";

/** All 16 environmental & spatial battlefield entity kinds. */
export type SpatialEntityKind =
  | "amplification-field"
  | "black-hole"
  | "decoy"
  | "elemental-field"
  | "gravity-well"
  | "moving-zone"
  | "portal-pair"
  | "reflective-wall"
  | "resizing-zone"
  | "sanctuary"
  | "temporary-wall"
  | "tether"
  | "time-bubble"
  | "totem"
  | "tripwire"
  | "turret";

/** Guild Wars 2-style combo field element. */
export type ComboFieldElement =
  "fire" | "frost" | "gravity" | "healing" | "lightning" | "poison" | "shadow";

/** Action interacting with a combo field. */
export type ComboActionKind = "dodge" | "melee" | "projectile";

/** Resulting interaction emitted by `FIELD_COMBO_MATRIX`. */
export interface FieldComboOutcome {
  chains?: boolean;
  damageBonusRatio?: number;
  effectSummary: string;
  grantsStealth?: boolean;
  healAmount?: number;
  id: string;
  label: string;
  leavesTrail?: boolean;
  pierceBonus?: number;
  pullsTargets?: boolean;
  statusKind?: string;
}

/** Full 7×3 = 21 combo field interaction matrix. */
export const FIELD_COMBO_MATRIX: Record<
  ComboFieldElement,
  Record<ComboActionKind, FieldComboOutcome>
> = {
  fire: {
    dodge: {
      effectSummary: "Leaves a burning flame trail",
      id: "fire-dodge",
      label: "Flame Trail",
      leavesTrail: true,
      statusKind: "burn",
    },
    melee: {
      damageBonusRatio: 0.25,
      effectSummary: "Imbues swing with Burn",
      id: "fire-melee",
      label: "Burning Cleave",
      statusKind: "burn",
    },
    projectile: {
      damageBonusRatio: 0.2,
      effectSummary: "Turns shot into a flaming bolt",
      id: "fire-proj",
      label: "Flaming Bolt",
      statusKind: "burn",
    },
  },
  frost: {
    dodge: {
      effectSummary: "Leaves a chilling ice afterimage",
      id: "frost-dodge",
      label: "Ice Afterimage",
      leavesTrail: true,
      statusKind: "chill",
    },
    melee: {
      damageBonusRatio: 0.15,
      effectSummary: "Applies Freeze on hit",
      id: "frost-melee",
      label: "Freezing Strike",
      statusKind: "freeze",
    },
    projectile: {
      damageBonusRatio: 0.15,
      effectSummary: "Turns shot into a chilling shard",
      id: "frost-proj",
      label: "Ice Shard",
      statusKind: "chill",
    },
  },
  gravity: {
    dodge: {
      effectSummary: "Creates a pulling vacuum wake",
      id: "grav-dodge",
      label: "Vacuum Wake",
      leavesTrail: true,
      pullsTargets: true,
    },
    melee: {
      effectSummary: "Pulls nearby targets inward",
      id: "grav-melee",
      label: "Pulling Strike",
      pullsTargets: true,
    },
    projectile: {
      effectSummary: "Grants homing pull toward foes",
      id: "grav-proj",
      label: "Homing Bolt",
      pullsTargets: true,
    },
  },
  healing: {
    dodge: {
      effectSummary: "Heals nearby allies on dash",
      healAmount: 14,
      id: "heal-dodge",
      label: "Healing Dash",
    },
    melee: {
      effectSummary: "Grants lifesteal heal on hit",
      healAmount: 10,
      id: "heal-melee",
      label: "Lifesteal Strike",
    },
    projectile: {
      effectSummary: "Shot restores HP to allies hit",
      healAmount: 12,
      id: "heal-proj",
      label: "Healing Bolt",
    },
  },
  lightning: {
    dodge: {
      damageBonusRatio: 0.2,
      effectSummary: "Electrifies your dash path",
      id: "ltg-dodge",
      label: "Electric Dash",
      leavesTrail: true,
      statusKind: "shock",
    },
    melee: {
      chains: true,
      effectSummary: "Adds shocking arcs on hit",
      id: "ltg-melee",
      label: "Shock Punch",
      statusKind: "shock",
    },
    projectile: {
      chains: true,
      effectSummary: "Projectile chains between foes",
      id: "ltg-proj",
      label: "Chain Lightning",
      statusKind: "shock",
    },
  },
  poison: {
    dodge: {
      effectSummary: "Leaves a toxic cloud behind",
      id: "psn-dodge",
      label: "Poison Cloud",
      leavesTrail: true,
      statusKind: "poison",
    },
    melee: {
      damageBonusRatio: 0.15,
      effectSummary: "Coats weapon in poison",
      id: "psn-melee",
      label: "Poisoned Blade",
      statusKind: "poison",
    },
    projectile: {
      effectSummary: "Turns shot into a toxic bolt",
      id: "psn-proj",
      label: "Toxic Projectile",
      statusKind: "poison",
    },
  },
  shadow: {
    dodge: {
      effectSummary: "Grants brief stealth after dash",
      grantsStealth: true,
      id: "shd-dodge",
      label: "Shadow Dash",
    },
    melee: {
      damageBonusRatio: 0.35,
      effectSummary: "Grants backstab crit bonus",
      id: "shd-melee",
      label: "Shadow Cleave",
    },
    projectile: {
      effectSummary: "Adds +2 pierce through enemies",
      id: "shd-proj",
      label: "Piercing Shadow",
      pierceBonus: 2,
    },
  },
};

/** Catalog metadata for all 16 spatial entities. */
export const SPATIAL_ENTITY_CATALOG: Record<
  SpatialEntityKind,
  {
    color: string;
    defaultDuration: number;
    defaultRadius: number;
    hint: string;
    label: string;
  }
> = {
  "amplification-field": {
    color: "#f59e0b",
    defaultDuration: 6,
    defaultRadius: 2.4,
    hint: "Boosts passing projectiles",
    label: "Amp Field",
  },
  "black-hole": {
    color: "#312e81",
    defaultDuration: 4,
    defaultRadius: 3.0,
    hint: "Absorbs shots then detonates",
    label: "Black Hole",
  },
  decoy: {
    color: "#eab308",
    defaultDuration: 5,
    defaultRadius: 0.8,
    hint: "Draws aggro then explodes",
    label: "Decoy",
  },
  "elemental-field": {
    color: "#0ea5e9",
    defaultDuration: 6,
    defaultRadius: 2.8,
    hint: "Imbues crossing attacks",
    label: "Elemental Field",
  },
  "gravity-well": {
    color: "#6366f1",
    defaultDuration: 4.5,
    defaultRadius: 3.4,
    hint: "Pulls foes toward center",
    label: "Gravity Well",
  },
  "moving-zone": {
    color: "#f97316",
    defaultDuration: 5,
    defaultRadius: 1.8,
    hint: "Travels across the map",
    label: "Moving Zone",
  },
  "portal-pair": {
    color: "#a855f7",
    defaultDuration: 8,
    defaultRadius: 0.95,
    hint: "Teleports shots A -> B",
    label: "Portal Pair",
  },
  "reflective-wall": {
    color: "#38bdf8",
    defaultDuration: 5,
    defaultRadius: 2.0,
    hint: "Reflects incoming projectiles",
    label: "Reflect Wall",
  },
  "resizing-zone": {
    color: "#14b8a6",
    defaultDuration: 5,
    defaultRadius: 1.5,
    hint: "Expands/contracts over time",
    label: "Resizing Zone",
  },
  sanctuary: {
    color: "#22c55e",
    defaultDuration: 6,
    defaultRadius: 3.2,
    hint: "Heals & shields inside",
    label: "Sanctuary",
  },
  "temporary-wall": {
    color: "#64748b",
    defaultDuration: 5,
    defaultRadius: 1.8,
    hint: "Blocks movement & cover",
    label: "Temp Wall",
  },
  tether: {
    color: "#ec4899",
    defaultDuration: 4,
    defaultRadius: 3.5,
    hint: "Links two anchors with damage",
    label: "Tether",
  },
  "time-bubble": {
    color: "#818cf8",
    defaultDuration: 4.5,
    defaultRadius: 3.4,
    hint: "Slows foes & enemy shots",
    label: "Time Bubble",
  },
  totem: {
    color: "#d97706",
    defaultDuration: 7,
    defaultRadius: 3.6,
    hint: "Stationary periodic pulse",
    label: "Totem",
  },
  tripwire: {
    color: "#ef4444",
    defaultDuration: 8,
    defaultRadius: 0.6,
    hint: "Triggers when line is crossed",
    label: "Tripwire",
  },
  turret: {
    color: "#0284c7",
    defaultDuration: 8,
    defaultRadius: 5.5,
    hint: "Stationary shooter",
    label: "Turret",
  },
};

/** Live spatial entity record. */
export interface SpatialEntity {
  absorbedProjectiles: number;
  amplificationMultiplier?: number;
  anchorB?: GridPoint;
  color: string;
  damage?: number;
  durationSeconds: number;
  fieldElement?: ComboFieldElement;
  hasDetonated?: boolean;
  id: string;
  kind: SpatialEntityKind;
  maxRadius: number;
  minRadius: number;
  portalCooldownSeconds?: number;
  position: GridPoint;
  radius: number;
  remainingSeconds: number;
  slowFactor?: number;
  tauntRadius?: number;
  team?: "enemy" | "neutral" | "player";
  tickAccumulator: number;
  tickIntervalSeconds: number;
  velocity: GridPoint;
  wallHalfThickness?: number;
}

/** Canonical display color for each elemental combo field element. */
export const ELEMENTAL_FIELD_COLORS: Record<ComboFieldElement, string> = {
  fire: "#f97316",
  frost: "#38bdf8",
  gravity: "#6366f1",
  healing: "#22c55e",
  lightning: "#eab308",
  poison: "#84cc16",
  shadow: "#7c3aed",
};

/**
 * Returns the canonical visual color for a given `ComboFieldElement`.
 * @param element - Field element identifier
 * @returns Hex accent color
 */
export function getElementalFieldColor(element?: ComboFieldElement): string {
  if (!element) return SPATIAL_ENTITY_CATALOG["elemental-field"].color;
  return ELEMENTAL_FIELD_COLORS[element];
}

/**
 * Computes deterministic, centered placement coordinates (`position`, optional
 * `anchorB`, and `velocity`) for a newly spawned construct so walls and
 * tripwires span cleanly across the aim lane, tethers reach forward toward
 * enemies, portal pairs stay comfortably framed, and multi-construct casts fan
 * apart instead of overlapping on one pixel.
 * @param kind - Construct entity kind
 * @param origin - Caster world position
 * @param aimDir - Normalized or raw aim vector
 * @param radius - Effective radius / half-length override
 * @param index - Zero-based index inside a multi-construct cast
 * @param totalCount - Total constructs spawned in this cast
 * @returns Placement record `{ anchorB?, position, velocity }`
 */
export function getConstructPlacement(
  kind: SpatialEntityKind,
  origin: GridPoint,
  aimDir: GridPoint,
  radius?: number,
  index = 0,
  totalCount = 1,
): { anchorB?: GridPoint; position: GridPoint; velocity: GridPoint } {
  const len = Math.hypot(aimDir.x, aimDir.y);
  const aim =
    len > 1e-6 ? { x: aimDir.x / len, y: aimDir.y / len } : { x: 1, y: 0 };
  const perp = { x: -aim.y, y: aim.x };
  const fanOffset = totalCount > 1 ? (index - (totalCount - 1) / 2) * 1.4 : 0;
  const effectiveRadius = radius ?? SPATIAL_ENTITY_CATALOG[kind].defaultRadius;

  if (kind === "temporary-wall" || kind === "reflective-wall") {
    const halfLen = Math.max(0.8, effectiveRadius);
    const center = {
      x: origin.x + aim.x * 1.5 + perp.x * fanOffset,
      y: origin.y + aim.y * 1.5 + perp.y * fanOffset,
    };
    return {
      anchorB: {
        x: center.x + perp.x * halfLen,
        y: center.y + perp.y * halfLen,
      },
      position: {
        x: center.x - perp.x * halfLen,
        y: center.y - perp.y * halfLen,
      },
      velocity: { x: 0, y: 0 },
    };
  }

  if (kind === "tripwire") {
    const halfLen = Math.max(1.8, effectiveRadius);
    const center = {
      x: origin.x + aim.x * 1.5 + perp.x * fanOffset,
      y: origin.y + aim.y * 1.5 + perp.y * fanOffset,
    };
    return {
      anchorB: {
        x: center.x + perp.x * halfLen,
        y: center.y + perp.y * halfLen,
      },
      position: {
        x: center.x - perp.x * halfLen,
        y: center.y - perp.y * halfLen,
      },
      velocity: { x: 0, y: 0 },
    };
  }

  if (kind === "tether") {
    const span = Math.max(2.2, Math.min(4.2, effectiveRadius));
    const start = {
      x: origin.x + aim.x * 0.9 + perp.x * fanOffset,
      y: origin.y + aim.y * 0.9 + perp.y * fanOffset,
    };
    return {
      anchorB: {
        x: start.x + aim.x * span,
        y: start.y + aim.y * span,
      },
      position: start,
      velocity: { x: 0, y: 0 },
    };
  }

  if (kind === "portal-pair") {
    const a = {
      x: origin.x + aim.x * 1.1 + perp.x * fanOffset,
      y: origin.y + aim.y * 1.1 + perp.y * fanOffset,
    };
    return {
      anchorB: {
        x: a.x + aim.x * 3.2,
        y: a.y + aim.y * 3.2,
      },
      position: a,
      velocity: { x: 0, y: 0 },
    };
  }

  const distance = kind === "turret" || kind === "totem" ? 1.2 : 2.0;
  return {
    position: {
      x: origin.x + aim.x * distance + perp.x * fanOffset,
      y: origin.y + aim.y * distance + perp.y * fanOffset,
    },
    velocity:
      kind === "moving-zone"
        ? { x: aim.x * 2.5, y: aim.y * 2.5 }
        : { x: 0, y: 0 },
  };
}

/**
 * Computes the preview duration in seconds for a construct recipe so expiration
 * bursts (`black-hole`, `decoy`), full `resizing-zone` pulses, and multiple
 * periodic ticks (`turret`, `totem`, `sanctuary`, `tether`) play to completion.
 * @param recipe - Recipe nodes referencing `spatial:*` feature IDs
 * @returns Preview duration clamped to `[2.0, 6.0]` seconds
 */
export function getConstructPreviewDurationSeconds(recipe: {
  nodes: ReadonlyArray<{
    featureId: string;
    params: Readonly<Record<string, unknown>>;
  }>;
}): number {
  let target = 2.2;
  for (const node of recipe.nodes) {
    if (!node.featureId.startsWith("spatial:")) continue;
    const kind = node.featureId.slice("spatial:".length) as SpatialEntityKind;
    const meta = SPATIAL_ENTITY_CATALOG[kind];
    if (!meta) continue;
    const dur =
      typeof node.params.durationSeconds === "number"
        ? Math.max(0.5, node.params.durationSeconds)
        : meta.defaultDuration;
    if (kind === "black-hole" || kind === "decoy") {
      target = Math.max(target, dur + 0.6);
    } else if (kind === "resizing-zone") {
      target = Math.max(target, dur);
    } else if (
      kind === "turret" ||
      kind === "totem" ||
      kind === "sanctuary" ||
      kind === "tether" ||
      kind === "gravity-well"
    ) {
      target = Math.max(target, Math.min(3.5, dur));
    }
  }
  return Math.max(2.0, Math.min(6.0, target));
}

/**
 * Instantiates a spatial battlefield entity using catalog defaults plus overrides.
 * @param kind - Spatial entity archetype
 * @param id - Unique entity id
 * @param position - World center (or portal A / segment start)
 * @param options - Optional overrides
 * @returns Initialized spatial entity
 */
export function createSpatialEntity(
  kind: SpatialEntityKind,
  id: string,
  position: GridPoint,
  options?: Partial<SpatialEntity>,
): SpatialEntity {
  const meta = SPATIAL_ENTITY_CATALOG[kind];
  const radius = options?.radius ?? meta.defaultRadius;
  const durationSeconds = options?.durationSeconds ?? meta.defaultDuration;
  return {
    absorbedProjectiles: options?.absorbedProjectiles ?? 0,
    amplificationMultiplier: options?.amplificationMultiplier,
    anchorB: options?.anchorB ? { ...options.anchorB } : undefined,
    color: options?.color ?? meta.color,
    damage: options?.damage,
    durationSeconds,
    fieldElement: options?.fieldElement,
    hasDetonated: options?.hasDetonated ?? false,
    id,
    kind,
    maxRadius: options?.maxRadius ?? radius * 1.8,
    minRadius: options?.minRadius ?? radius * 0.6,
    portalCooldownSeconds: options?.portalCooldownSeconds,
    position: { ...position },
    radius,
    remainingSeconds: options?.remainingSeconds ?? durationSeconds,
    slowFactor: options?.slowFactor,
    tauntRadius: options?.tauntRadius,
    team: options?.team,
    tickAccumulator: options?.tickAccumulator ?? 0,
    tickIntervalSeconds: options?.tickIntervalSeconds ?? 0.8,
    velocity: options?.velocity ? { ...options.velocity } : { x: 0, y: 0 },
    wallHalfThickness: options?.wallHalfThickness,
  };
}

/**
 * Advances all spatial entities by `dtSeconds`, handling moving zones,
 * expanding/contracting zones, periodic turret/totem triggers, and black-hole
 * / decoy expiration bursts.
 * @param entities - Live spatial entities
 * @param dtSeconds - Elapsed time step
 * @returns Surviving entities, firing turret/totem IDs, and expiration burst events
 */
export function stepSpatialEntities(
  entities: readonly SpatialEntity[],
  dtSeconds: number,
): {
  entities: SpatialEntity[];
  expirationBursts: Array<{
    damageMultiplier: number;
    id: string;
    kind: SpatialEntityKind;
    position: GridPoint;
    radius: number;
  }>;
  periodicFires: Array<{
    id: string;
    kind: SpatialEntityKind;
    position: GridPoint;
  }>;
} {
  const dt = Math.max(0, dtSeconds);
  const next: SpatialEntity[] = [];
  const periodicFires: Array<{
    id: string;
    kind: SpatialEntityKind;
    position: GridPoint;
  }> = [];
  const expirationBursts: Array<{
    damageMultiplier: number;
    id: string;
    kind: SpatialEntityKind;
    position: GridPoint;
    radius: number;
  }> = [];

  for (const entity of entities) {
    const remaining = entity.remainingSeconds - dt;
    if (remaining <= 1e-6) {
      if (
        !entity.hasDetonated &&
        (entity.kind === "black-hole" || entity.kind === "decoy")
      ) {
        expirationBursts.push({
          damageMultiplier:
            entity.kind === "black-hole"
              ? 1 + entity.absorbedProjectiles * 0.35
              : 1.2,
          id: entity.id,
          kind: entity.kind,
          position: { ...entity.position },
          radius: entity.radius,
        });
      }
      continue;
    }

    let pos = entity.position;
    let radius = entity.radius;
    if (entity.kind === "moving-zone") {
      pos = {
        x: pos.x + entity.velocity.x * dt,
        y: pos.y + entity.velocity.y * dt,
      };
    } else if (entity.kind === "resizing-zone") {
      const progress = 1 - remaining / Math.max(0.01, entity.durationSeconds);
      const wave = Math.sin(progress * Math.PI);
      radius = entity.minRadius + (entity.maxRadius - entity.minRadius) * wave;
    }

    let acc = entity.tickAccumulator + dt;
    if (
      (entity.kind === "totem" ||
        entity.kind === "turret" ||
        entity.kind === "sanctuary") &&
      acc >= entity.tickIntervalSeconds
    ) {
      acc -= entity.tickIntervalSeconds;
      periodicFires.push({
        id: entity.id,
        kind: entity.kind,
        position: { ...pos },
      });
    }

    next.push({
      ...entity,
      position: pos,
      radius,
      remainingSeconds: remaining,
      tickAccumulator: acc,
    });
  }

  return { entities: next, expirationBursts, periodicFires };
}

/**
 * Pulls a target point smoothly toward a gravity well / black hole center.
 * @param targetPos - Entity position
 * @param wellCenter - Well center position
 * @param wellRadius - Active pull radius
 * @param pullSpeed - Units per second pull strength
 * @param dtSeconds - Elapsed time step
 * @returns Updated position
 */
export function applyGravityPull(
  targetPos: GridPoint,
  wellCenter: GridPoint,
  wellRadius: number,
  pullSpeed: number,
  dtSeconds: number,
): GridPoint {
  const dx = wellCenter.x - targetPos.x;
  const dy = wellCenter.y - targetPos.y;
  const dist = Math.hypot(dx, dy);
  if (dist > wellRadius || dist < 0.05) return targetPos;
  const step = Math.min(dist, pullSpeed * Math.max(0, dtSeconds));
  return {
    x: targetPos.x + (dx / dist) * step,
    y: targetPos.y + (dy / dist) * step,
  };
}

/**
 * Evaluates portal teleportation with an explicit `alreadyTeleported` guard
 * to avoid infinite bounce loops.
 * @param pos - Projectile position
 * @param portal - Portal-pair entity (`position` = A, `anchorB` = B)
 * @param alreadyTeleported - True if projectile already crossed this portal recently
 * @returns New position and teleported flag
 */
export function evaluatePortalTeleport(
  pos: GridPoint,
  portal: SpatialEntity,
  alreadyTeleported: boolean,
): { position: GridPoint; teleported: boolean } {
  if (alreadyTeleported || portal.kind !== "portal-pair" || !portal.anchorB) {
    return { position: pos, teleported: false };
  }
  const distA = Math.hypot(
    pos.x - portal.position.x,
    pos.y - portal.position.y,
  );
  if (distA <= portal.radius) {
    return { position: { ...portal.anchorB }, teleported: true };
  }
  const distB = Math.hypot(pos.x - portal.anchorB.x, pos.y - portal.anchorB.y);
  if (distB <= portal.radius) {
    return { position: { ...portal.position }, teleported: true };
  }
  return { position: pos, teleported: false };
}

/**
 * Reflects a velocity vector off a reflective wall segment `[a, b]`.
 * @param velocity - Incoming velocity
 * @param a - Segment start
 * @param b - Segment end
 * @returns Reflected velocity vector
 */
export function evaluateReflectiveWall(
  velocity: GridPoint,
  a: GridPoint,
  b: GridPoint,
): GridPoint {
  const sx = b.x - a.x;
  const sy = b.y - a.y;
  const len = Math.hypot(sx, sy);
  if (len < 0.0001) return { x: -velocity.x, y: -velocity.y };
  const nx = -sy / len;
  const ny = sx / len;
  const dot = velocity.x * nx + velocity.y * ny;
  return { x: velocity.x - 2 * dot * nx, y: velocity.y - 2 * dot * ny };
}

/**
 * Tests whether a moving entity crossed a tripwire segment `[a, b]`.
 * Uses exact parametric intersection so fast shots and collinear crossings
 * are both caught reliably.
 * @param prevPos - Previous frame position
 * @param nextPos - Current frame position
 * @param a - Tripwire anchor A
 * @param b - Tripwire anchor B
 * @returns True if the path intersects the wire segment
 */
export function evaluateTripwireCrossing(
  prevPos: GridPoint,
  nextPos: GridPoint,
  a: GridPoint,
  b: GridPoint,
): boolean {
  const epsilon = 1e-9;
  const rx = nextPos.x - prevPos.x;
  const ry = nextPos.y - prevPos.y;
  const sx = b.x - a.x;
  const sy = b.y - a.y;
  const denom = rx * sy - ry * sx;
  const qpx = a.x - prevPos.x;
  const qpy = a.y - prevPos.y;

  if (Math.abs(denom) <= epsilon) {
    const cross = qpx * ry - qpy * rx;
    if (Math.abs(cross) > epsilon) return false;
    const minX1 = Math.min(prevPos.x, nextPos.x) - epsilon;
    const maxX1 = Math.max(prevPos.x, nextPos.x) + epsilon;
    const minY1 = Math.min(prevPos.y, nextPos.y) - epsilon;
    const maxY1 = Math.max(prevPos.y, nextPos.y) + epsilon;
    const minX2 = Math.min(a.x, b.x) - epsilon;
    const maxX2 = Math.max(a.x, b.x) + epsilon;
    const minY2 = Math.min(a.y, b.y) - epsilon;
    const maxY2 = Math.max(a.y, b.y) + epsilon;
    return maxX1 >= minX2 && maxX2 >= minX1 && maxY1 >= minY2 && maxY2 >= minY1;
  }

  const t = (qpx * sy - qpy * sx) / denom;
  const u = (qpx * ry - qpy * rx) / denom;
  return t >= -epsilon && t <= 1 + epsilon && u >= -epsilon && u <= 1 + epsilon;
}

/**
 * Resolves the combo outcome when an action interacts with an elemental field.
 * @param element - Field element
 * @param action - Attack/dodge action kind
 * @returns Matching `FieldComboOutcome` from the 7×3 matrix
 */
export function evaluateFieldCombo(
  element: ComboFieldElement,
  action: ComboActionKind,
): FieldComboOutcome {
  return FIELD_COMBO_MATRIX[element][action];
}

/**
 * Returns the movement/projectile speed multiplier inside a Time Bubble.
 * @param pos - Query position
 * @param bubbles - Active `time-bubble` spatial entities
 * @param slowFactor - Speed ratio inside bubble (e.g. `0.35`)
 * @returns Combined speed multiplier in `(0, 1]`
 */
export function evaluateTimeBubbleMultiplier(
  pos: GridPoint,
  bubbles: readonly SpatialEntity[],
  slowFactor = 0.35,
): number {
  for (const bubble of bubbles) {
    if (bubble.kind !== "time-bubble") continue;
    const dist = Math.hypot(
      pos.x - bubble.position.x,
      pos.y - bubble.position.y,
    );
    if (dist <= bubble.radius) return slowFactor;
  }
  return 1;
}
