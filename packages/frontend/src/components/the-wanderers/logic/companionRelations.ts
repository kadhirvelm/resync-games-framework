import type { AffinityPath } from "../data/regionContent";
import { normalizeDir as normalizeDirection } from "./combatUtils";
import type { MeleeStatusApplication } from "./meleeSkills";
import type { ProjectileModifier } from "./rangedProjectiles";
import type { GridPoint } from "./wandererSimulation";

/** All 15 companion relationship mechanic identifiers. */
export type CompanionRelationKind =
  | "bodyguard"
  | "breeder"
  | "carrier"
  | "command"
  | "echo"
  | "evolution"
  | "fusion"
  | "link"
  | "medic"
  | "mimic"
  | "pack-tactics"
  | "possession"
  | "rebirth"
  | "sacrifice"
  | "scavenger";

/** Metadata catalog for all 15 companion relationship mechanics. */
export const COMPANION_RELATION_CATALOG: Record<
  CompanionRelationKind,
  { hint: string; label: string }
> = {
  bodyguard: { hint: "Intercepts dmg for player", label: "Bodyguard" },
  breeder: { hint: "Spawns temporary mini allies", label: "Breeder" },
  carrier: { hint: "Carries an aura ring", label: "Aura Carrier" },
  command: { hint: "Focus target / move order", label: "Command" },
  echo: { hint: "Copies attacks after a delay", label: "Echo" },
  evolution: { hint: "Transforms after kill/XP goal", label: "Evolution" },
  fusion: { hint: "Merges allies into a giant", label: "Fusion" },
  link: { hint: "Damaging beam to player", label: "Link Beam" },
  medic: { hint: "Heals lowest-HP ally", label: "Medic" },
  mimic: { hint: "Repeats player's last attack", label: "Mimic" },
  "pack-tactics": {
    hint: "Focus-fire stacks bonus dmg",
    label: "Pack Tactics",
  },
  possession: { hint: "Temporarily controls enemy", label: "Possession" },
  rebirth: { hint: "Explodes/heals when revived", label: "Rebirth" },
  sacrifice: { hint: "Consume ally for big burst", label: "Sacrifice" },
  scavenger: { hint: "Collects nearby pickups", label: "Scavenger" },
};

/** Hard maximum offspring a single breeder companion may maintain at once. */
export const MAX_BREEDER_OFFSPRING_PER_PARENT = 2;

/** Hard maximum total temporary breeder offspring across the whole pack. */
export const MAX_BREEDER_OFFSPRING_TOTAL = 4;

/** Default lifetime in seconds for temporary breeder mini-allies. */
export const DEFAULT_BREEDER_LIFETIME_SECONDS = 8.0;

/** Maximum pending delayed echo actions allowed in the queue simultaneously. */
export const MAX_PENDING_COPIED_CASTS = 8;

/** Maximum copied actions (mimic + echo) permitted to fire in a single simulation tick. */
export const MAX_COPIED_CASTS_PER_TICK = 4;

/** Hard maximum simultaneous enemy possessions allowed. */
export const MAX_ACTIVE_POSSESSIONS = 2;

/** Default duration in seconds for temporary enemy possession. */
export const DEFAULT_POSSESSION_DURATION_SECONDS = 5.0;

/**
 * Maximum copy depth for mimic/echo actions.
 * Depth `0` = original action; depth `1` = copied action (cannot trigger another copy).
 */
export const MAX_COPY_DEPTH = 1;

/** Action payload eligible to be copied by `mimic` or delayed by `echo`. */
export interface CompanionCopySourceAction {
  affinity?: AffinityPath | null;
  aimDir: GridPoint;
  baseDamage: number;
  /** Copy recursion depth (`0` for original, `>= 1` for already-copied actions). */
  copyDepth?: number;
  critChance?: number;
  critMultiplier?: number;
  /** Explicit non-recursive guard; when `true`, mimic and echo ignore this action. */
  isCopied?: boolean;
  kind: "melee" | "ranged";
  origin: GridPoint;
  ownerActorId: string;
  ownerPlayerId?: string;
  rangedModifiers?: readonly ProjectileModifier[];
  sourceActionId?: string;
  statuses?: readonly MeleeStatusApplication[];
}

/** Pending echo attack copied from the player or an ally, retaining full snapshot ownership. */
export interface CompanionEchoAction {
  aimDir: GridPoint;
  /** Recursion depth (`1` for copied echoes; blocks re-copying). */
  copyDepth?: number;
  damageRatio: number;
  delayRemainingSeconds: number;
  /** Marks this action as already copied so it cannot trigger recursive mimic/echo. */
  isCopied?: true;
  kind: "melee" | "ranged";
  /** Snapshot launch origin captured when the echo was queued. */
  origin?: GridPoint;
  /** Owning companion ID preserved across the echo delay. */
  ownerCompanionId?: string;
  /** Owning player ID preserved across the echo delay. */
  ownerPlayerId?: string;
  /** Snapshot affinity captured at copy time. */
  snapshotAffinity?: AffinityPath | null;
  /** Snapshot base damage before applying `damageRatio`. */
  snapshotDamage?: number;
  /** Snapshot crit chance captured at copy time. */
  snapshotCritChance?: number;
  /** Snapshot crit multiplier captured at copy time. */
  snapshotCritMultiplier?: number;
  /** Deep-cloned ranged modifiers captured at copy time. */
  snapshotRangedModifiers?: readonly ProjectileModifier[];
  /** Deep-cloned outgoing status applications captured at copy time. */
  snapshotStatuses?: readonly MeleeStatusApplication[];
  /** Lineage identifier of the original source action. */
  sourceActionId?: string;
}

/** Immediate mimic action executed by a companion without recursion. */
export interface CompanionMimicAction {
  affinity: AffinityPath | null;
  aimDir: GridPoint;
  copyDepth: 1;
  critChance: number;
  critMultiplier: number;
  damage: number;
  isCopied: true;
  kind: "melee" | "ranged";
  origin: GridPoint;
  ownerCompanionId: string;
  ownerPlayerId: string;
  rangedModifiers: ProjectileModifier[];
  sourceActionId: string;
  statuses: MeleeStatusApplication[];
}

/** Active aura ring carried by a `carrier` companion. */
export interface CompanionCarriedAura {
  allyBuff?: {
    durationSeconds: number;
    kind: "frenzy" | "haste" | "shield" | "stun";
    magnitude: number;
  };
  allyHealPerTick?: number;
  damagePerTick: number;
  enemyStatuses: MeleeStatusApplication[];
  id: string;
  radius: number;
  tickIntervalSeconds: number;
  tickRemainingSeconds: number;
}

/** Command issued to a companion (`focus-target` or `move-to`). */
export type CompanionCommandOrder =
  | {
      companionId: string;
      enemyId: string;
      issuedAtTick: number;
      kind: "focus-target";
    }
  | {
      companionId: string;
      issuedAtTick: number;
      kind: "move-to";
      point: GridPoint;
    };

/** Active damaging link beam connecting a player and a companion. */
export interface CompanionLinkRef {
  beamHalfWidth: number;
  companionId: string;
  damagePerTick: number;
  playerId: string;
  tickIntervalSeconds: number;
  tickRemainingSeconds: number;
}

/** Temporary enemy possession record. */
export interface PossessionState {
  enemyId: string;
  /** Initial duration granted when possession began. */
  maxDurationSeconds?: number;
  /** Companion that triggered the possession (preserved for ownership). */
  ownerCompanionId?: string;
  /** Owning player ID (preserved for attribution). */
  ownerPlayerId?: string;
  remainingSeconds: number;
}

/** Minimal living companion view used by pure relation helpers. */
export interface RelationCompanionRef {
  affinity?: AffinityPath | null;
  attackDamage: number;
  attackRange?: number;
  buffs?: readonly { kind: string }[];
  carriedAura?: CompanionCarriedAura;
  critChance?: number;
  critMultiplier?: number;
  evolutionProgress?: number;
  evolutionStage?: 1 | 2 | 3;
  health: number;
  id: string;
  isTemporary?: boolean;
  maxHealth: number;
  ownerPlayerId?: string;
  parentCompanionId?: string;
  position: GridPoint;
  rangedModifiers?: readonly ProjectileModifier[];
  relations?: readonly CompanionRelationKind[];
  reviveRemainingSeconds: number;
  statusEffects?: readonly MeleeStatusApplication[];
}

/** Minimal pickup shape for deterministic scavenger claim resolution. */
export interface ScavengerPickupCandidate {
  id: string;
  point: GridPoint;
}

/** Resolved deterministic claim assigning at most one companion per pickup ID. */
export interface ScavengerPickupClaim {
  companionId: string;
  distance: number;
  pickupId: string;
}

/** Enemy hit emitted by a companion relation (link beam, carried aura, sacrifice, rebirth). */
export interface RelationEnemyHit {
  damage: number;
  enemyId: string;
  ownerCompanionId: string;
  ownerPlayerId: string;
  relation: CompanionRelationKind;
  statuses: MeleeStatusApplication[];
}

/** Ally or player heal emitted by a companion relation (medic, carried aura, rebirth, sacrifice). */
export interface RelationHealEffect {
  amount: number;
  ownerCompanionId: string;
  relation: CompanionRelationKind;
  targetId: string;
}

/** Deep-clones outgoing status applications so later mutations cannot alter snapshot attacks. */
function cloneStatuses(
  statuses: readonly MeleeStatusApplication[] | undefined,
): MeleeStatusApplication[] {
  return (statuses ?? []).map((status) => ({ ...status }));
}

/** Deep-clones ranged projectile modifiers so later mutations cannot alter snapshot attacks. */
function cloneRangedModifiers(
  modifiers: readonly ProjectileModifier[] | undefined,
): ProjectileModifier[] {
  return (modifiers ?? []).map((mod) =>
    mod.kind === "status" ? { ...mod, effect: { ...mod.effect } } : { ...mod },
  );
}

/** Returns whether a companion reference is currently alive and able to act. */
function isLivingCompanion(companion: RelationCompanionRef): boolean {
  return companion.health > 0 && companion.reviveRemainingSeconds <= 0;
}

/** Returns whether a source action is allowed to be copied by `mimic` or `echo`. */
export function canCopyAction(source: CompanionCopySourceAction): boolean {
  if (source.isCopied) return false;
  return (source.copyDepth ?? 0) < MAX_COPY_DEPTH;
}

/** Splits incoming player damage with a bodyguard companion. */
export function evaluateBodyguardIntercept(
  incomingDamage: number,
  companionHealth: number,
  interceptRatio = 0.45,
): { companionDamage: number; playerDamage: number } {
  if (companionHealth <= 0 || incomingDamage <= 0) {
    return { companionDamage: 0, playerDamage: incomingDamage };
  }
  const redirected = Math.min(
    companionHealth,
    Math.round(incomingDamage * interceptRatio),
  );
  return {
    companionDamage: redirected,
    playerDamage: Math.max(0, incomingDamage - redirected),
  };
}

/** Picks the lowest HP-ratio ally needing healing from a Medic companion. */
export function selectMedicTarget(
  allies: readonly { health: number; id: string; maxHealth: number }[],
): string | null {
  let bestId: string | null = null;
  let bestRatio = 0.999;
  for (const ally of allies) {
    if (ally.maxHealth <= 0 || ally.health <= 0) continue;
    const ratio = ally.health / ally.maxHealth;
    if (ratio < bestRatio) {
      bestRatio = ratio;
      bestId = ally.id;
    }
  }
  return bestId;
}

/** Picks the nearest pickup inside scavenger range. */
export function selectScavengerPickup(
  companionPos: GridPoint,
  pickups: readonly { id: string; point: GridPoint }[],
  range = 5.5,
): string | null {
  let bestId: string | null = null;
  let bestDist = range;
  for (const p of pickups) {
    const d = Math.hypot(
      p.point.x - companionPos.x,
      p.point.y - companionPos.y,
    );
    if (d <= bestDist) {
      bestDist = d;
      bestId = p.id;
    }
  }
  return bestId;
}

/** Merges multiple companion stat blocks into a single fused mega-companion. */
export function computeFusionStats(
  members: readonly { attackDamage: number; maxHealth: number }[],
  synergyBonus = 1.25,
): { attackDamage: number; maxHealth: number } {
  let totalAtk = 0;
  let totalHp = 0;
  for (const m of members) {
    totalAtk += m.attackDamage;
    totalHp += m.maxHealth;
  }
  return {
    attackDamage: Math.round(totalAtk * synergyBonus),
    maxHealth: Math.round(totalHp * synergyBonus),
  };
}

/** Computes pack-tactics multiplier when multiple allies strike the same target. */
export function evaluatePackTacticsMultiplier(
  allyCountOnTarget: number,
  bonusPerAlly = 0.2,
): number {
  const extra = Math.max(0, allyCountOnTarget - 1);
  return 1 + extra * bonusPerAlly;
}

/** Computes sacrifice payload from a consumed companion's current stats. */
export function computeSacrificePayload(
  companionAttack: number,
  companionMaxHp: number,
): { burstDamage: number; healAmount: number } {
  return {
    burstDamage: Math.round(companionAttack * 3.0 + companionMaxHp * 0.45),
    healAmount: Math.round(companionMaxHp * 0.4),
  };
}

/** Computes rebirth burst triggered when a downed companion finishes reviving. */
export function computeRebirthBurst(
  companionAttack: number,
  radius = 2.6,
): { damage: number; radius: number } {
  return { damage: Math.round(companionAttack * 1.8), radius };
}

/** Tests whether an enemy lies across the link beam segment between player & companion. */
export function isPointOnLinkBeam(
  enemyPos: GridPoint,
  playerPos: GridPoint,
  companionPos: GridPoint,
  beamHalfWidth = 0.45,
): boolean {
  const vx = companionPos.x - playerPos.x;
  const vy = companionPos.y - playerPos.y;
  const len2 = vx * vx + vy * vy;
  if (len2 < 0.0001) return false;
  const t = Math.min(
    1,
    Math.max(
      0,
      ((enemyPos.x - playerPos.x) * vx + (enemyPos.y - playerPos.y) * vy) /
        len2,
    ),
  );
  const cx = playerPos.x + t * vx;
  const cy = playerPos.y + t * vy;
  return Math.hypot(enemyPos.x - cx, enemyPos.y - cy) <= beamHalfWidth;
}

/** Steps delayed echo companion actions copied from the player. */
export function stepCompanionEchoes(
  echoes: readonly CompanionEchoAction[],
  dtSeconds: number,
): { ready: CompanionEchoAction[]; remaining: CompanionEchoAction[] } {
  const dt = Math.max(0, dtSeconds);
  const ready: CompanionEchoAction[] = [];
  const remaining: CompanionEchoAction[] = [];
  for (const e of echoes) {
    const nextDelay = e.delayRemainingSeconds - dt;
    if (nextDelay <= 0) {
      ready.push({ ...e, delayRemainingSeconds: 0 });
    } else {
      remaining.push({ ...e, delayRemainingSeconds: nextDelay });
    }
  }
  return { ready, remaining };
}

/**
 * Picks the nearest living bodyguard companion inside intercept range.
 * @param playerPos - Current player position
 * @param companions - Pack companions to inspect
 * @param maxRange - Maximum distance a bodyguard can intercept from
 * @returns Selected bodyguard companion ID or `null`
 */
export function selectBodyguardCompanion(
  playerPos: GridPoint,
  companions: readonly RelationCompanionRef[],
  maxRange = 6.5,
): string | null {
  let bestId: string | null = null;
  let bestDist = maxRange;
  for (const companion of companions) {
    if (!isLivingCompanion(companion)) continue;
    if (!companion.relations?.includes("bodyguard")) continue;
    const dist = Math.hypot(
      companion.position.x - playerPos.x,
      companion.position.y - playerPos.y,
    );
    if (
      dist <= bestDist &&
      (bestId === null || dist < bestDist || companion.id < bestId)
    ) {
      bestDist = dist;
      bestId = companion.id;
    }
  }
  return bestId;
}

/**
 * Evaluates a `medic` heal against the lowest HP-ratio living ally within range.
 * @param medic - Living medic companion
 * @param allies - Candidate allies (companions and/or player)
 * @param healRatio - Fraction of target `maxHealth` restored (`0.18` default)
 * @param range - Maximum heal reach in world units
 * @returns Target ID and positive non-overhealing amount, or `null`
 */
export function evaluateMedicHeal(
  medic: RelationCompanionRef,
  allies: readonly {
    health: number;
    id: string;
    maxHealth: number;
    position?: GridPoint;
  }[],
  healRatio = 0.18,
  range = 6.5,
): RelationHealEffect | null {
  if (!isLivingCompanion(medic)) return null;
  const inRange = allies.filter((ally) => {
    if (!ally.position) return true;
    return (
      Math.hypot(
        ally.position.x - medic.position.x,
        ally.position.y - medic.position.y,
      ) <= range
    );
  });
  const targetId = selectMedicTarget(inRange);
  if (!targetId) return null;
  const target = inRange.find((ally) => ally.id === targetId);
  if (!target) return null;
  const missing = Math.max(0, target.maxHealth - target.health);
  if (missing <= 0) return null;
  const healAmount = Math.min(
    missing,
    Math.max(1, Math.round(target.maxHealth * Math.max(0.01, healRatio))),
  );
  return {
    amount: healAmount,
    ownerCompanionId: medic.id,
    relation: "medic",
    targetId,
  };
}

/**
 * Deterministically resolves simultaneous `scavenger` pickup claims so that at
 * most one companion claims a given pickup ID per tick (and each companion claims
 * at most one pickup per tick). Ties break by `(distance asc, companionId asc, pickupId asc)`.
 * @param companions - Pack companions eligible to claim pickups
 * @param pickups - Currently available world pickups
 * @param range - Scavenger pickup reach in world units
 * @returns Assigned claims and remaining unclaimed pickup IDs
 */
export function resolveScavengerPickupClaims(
  companions: readonly RelationCompanionRef[],
  pickups: readonly ScavengerPickupCandidate[],
  range = 5.5,
): { claims: ScavengerPickupClaim[]; unclaimedPickupIds: string[] } {
  const candidates: ScavengerPickupClaim[] = [];
  for (const companion of companions) {
    if (!isLivingCompanion(companion)) continue;
    if (!companion.relations?.includes("scavenger")) continue;
    for (const pickup of pickups) {
      const distance = Math.hypot(
        pickup.point.x - companion.position.x,
        pickup.point.y - companion.position.y,
      );
      if (distance <= range) {
        candidates.push({
          companionId: companion.id,
          distance,
          pickupId: pickup.id,
        });
      }
    }
  }

  candidates.sort((a, b) => {
    if (Math.abs(a.distance - b.distance) > 1e-9) {
      return a.distance - b.distance;
    }
    if (a.companionId !== b.companionId) {
      return a.companionId.localeCompare(b.companionId);
    }
    return a.pickupId.localeCompare(b.pickupId);
  });

  const claimedPickups = new Set<string>();
  const busyCompanions = new Set<string>();
  const claims: ScavengerPickupClaim[] = [];

  for (const candidate of candidates) {
    if (claimedPickups.has(candidate.pickupId)) continue;
    if (busyCompanions.has(candidate.companionId)) continue;
    claimedPickups.add(candidate.pickupId);
    busyCompanions.add(candidate.companionId);
    claims.push(candidate);
  }

  const unclaimedPickupIds = pickups
    .filter((pickup) => !claimedPickups.has(pickup.id))
    .map((pickup) => pickup.id);

  return { claims, unclaimedPickupIds };
}

/**
 * Counts how many distinct living companions are focusing each enemy target for `pack-tactics`.
 * @param targetAssignments - Map of companion ID to target enemy ID
 * @param livingCompanionIds - Set of currently living companion IDs
 * @returns Map of enemy ID to count of distinct living companions targeting it
 */
export function computePackFocusCounts(
  targetAssignments: Readonly<Record<string, string>>,
  livingCompanionIds: ReadonlySet<string>,
): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const [companionId, enemyId] of Object.entries(targetAssignments)) {
    if (!livingCompanionIds.has(companionId)) continue;
    counts[enemyId] = (counts[enemyId] ?? 0) + 1;
  }
  return counts;
}

/**
 * Creates a non-recursive immediate `mimic` action copying `source` onto `companion`.
 * Returns `null` if `source` was already copied (`isCopied` / `copyDepth >= MAX_COPY_DEPTH`)
 * or if the companion cannot act.
 * @param source - Original player or ally action
 * @param companion - Mimicking companion snapshot
 * @param damageRatio - Damage scaling applied to snapshot base damage
 * @returns Cloned non-recursive mimic action, or `null` when blocked
 */
export function createMimicAction(
  source: CompanionCopySourceAction,
  companion: RelationCompanionRef,
  damageRatio = 0.65,
): CompanionMimicAction | null {
  if (!canCopyAction(source)) return null;
  if (!isLivingCompanion(companion)) return null;
  if (companion.buffs?.some((b) => b.kind === "stun")) return null;
  const baseDamage = Math.max(source.baseDamage, companion.attackDamage);
  const clampedRatio = Math.max(0.1, damageRatio);
  return {
    affinity: source.affinity ?? companion.affinity ?? null,
    aimDir: normalizeDirection(source.aimDir),
    copyDepth: 1,
    critChance: source.critChance ?? companion.critChance ?? 0.1,
    critMultiplier: source.critMultiplier ?? companion.critMultiplier ?? 1.5,
    damage: Math.max(1, Math.round(baseDamage * clampedRatio)),
    isCopied: true,
    kind: source.kind,
    origin: { ...companion.position },
    ownerCompanionId: companion.id,
    ownerPlayerId:
      source.ownerPlayerId ?? companion.ownerPlayerId ?? "player-1",
    rangedModifiers: cloneRangedModifiers(
      source.rangedModifiers ?? companion.rangedModifiers,
    ),
    sourceActionId: source.sourceActionId ?? `action-${source.ownerActorId}`,
    statuses: cloneStatuses([
      ...(companion.statusEffects ?? []),
      ...(source.statuses ?? []),
    ]),
  };
}

/**
 * Creates a non-recursive delayed `echo` action capturing full ownership,
 * outgoing statuses, and snapshot stats at copy time.
 * @param source - Original player or ally action
 * @param companion - Echoing companion snapshot
 * @param delaySeconds - Delay before the echo fires
 * @param damageRatio - Damage ratio relative to snapshot base damage
 * @returns Echo action ready to enqueue, or `null` when blocked by recursion guard
 */
export function createEchoAction(
  source: CompanionCopySourceAction,
  companion: RelationCompanionRef,
  delaySeconds = 0.35,
  damageRatio = 0.55,
): CompanionEchoAction | null {
  if (!canCopyAction(source)) return null;
  if (!isLivingCompanion(companion)) return null;
  const baseDamage = Math.max(1, source.baseDamage || companion.attackDamage);
  return {
    aimDir: normalizeDirection(source.aimDir),
    copyDepth: 1,
    damageRatio: Math.max(0.1, damageRatio),
    delayRemainingSeconds: Math.max(0.05, delaySeconds),
    isCopied: true,
    kind: source.kind,
    origin: { ...companion.position },
    ownerCompanionId: companion.id,
    ownerPlayerId:
      source.ownerPlayerId ?? companion.ownerPlayerId ?? "player-1",
    snapshotAffinity: source.affinity ?? companion.affinity ?? null,
    snapshotCritChance: source.critChance ?? companion.critChance ?? 0.1,
    snapshotCritMultiplier:
      source.critMultiplier ?? companion.critMultiplier ?? 1.5,
    snapshotDamage: baseDamage,
    snapshotRangedModifiers: cloneRangedModifiers(
      source.rangedModifiers ?? companion.rangedModifiers,
    ),
    snapshotStatuses: cloneStatuses([
      ...(companion.statusEffects ?? []),
      ...(source.statuses ?? []),
    ]),
    sourceActionId: source.sourceActionId ?? `action-${source.ownerActorId}`,
  };
}

/**
 * Enqueues a delayed `echo` action while enforcing `MAX_PENDING_COPIED_CASTS`.
 * @param queue - Current pending echo queue
 * @param action - New echo action to add
 * @param maxQueueSize - Hard queue cap (`MAX_PENDING_COPIED_CASTS` default)
 * @returns Updated queue and whether the action was accepted
 */
export function enqueueEchoAction(
  queue: readonly CompanionEchoAction[],
  action: CompanionEchoAction,
  maxQueueSize = MAX_PENDING_COPIED_CASTS,
): {
  accepted: boolean;
  droppedReason?: "queue-full" | "recursive-copy-blocked";
  queue: CompanionEchoAction[];
} {
  if (action.copyDepth !== undefined && action.copyDepth > MAX_COPY_DEPTH) {
    return {
      accepted: false,
      droppedReason: "recursive-copy-blocked",
      queue: [...queue],
    };
  }
  if (queue.length >= maxQueueSize) {
    return {
      accepted: false,
      droppedReason: "queue-full",
      queue: [...queue],
    };
  }
  return {
    accepted: true,
    queue: [...queue, { ...action, isCopied: true }],
  };
}

/**
 * Computes whether a `breeder` companion can spawn a temporary mini-ally while
 * enforcing both per-parent and pack-wide offspring caps. Temporary offspring
 * cannot themselves breed.
 * @param parent - Potential breeder companion
 * @param existingCompanions - All companions currently in the pack
 * @param options - Optional custom cap overrides
 * @returns Eligibility flag, block reason if denied, and spawn parameters
 */
export function evaluateBreederSpawn(
  parent: RelationCompanionRef,
  existingCompanions: readonly RelationCompanionRef[],
  options?: {
    lifetimeSeconds?: number;
    maxOffspringPerParent?: number;
    maxOffspringTotal?: number;
    statScale?: number;
  },
):
  | {
      allowed: false;
      reason:
        | "downed"
        | "not-breeder"
        | "pack-cap"
        | "parent-cap"
        | "temporary-cannot-breed";
    }
  | {
      allowed: true;
      attackDamage: number;
      lifetimeSeconds: number;
      maxHealth: number;
      parentCompanionId: string;
    } {
  if (!isLivingCompanion(parent)) {
    return { allowed: false, reason: "downed" };
  }
  if (!parent.relations?.includes("breeder")) {
    return { allowed: false, reason: "not-breeder" };
  }
  if (parent.isTemporary) {
    return { allowed: false, reason: "temporary-cannot-breed" };
  }
  const perParentCap =
    options?.maxOffspringPerParent ?? MAX_BREEDER_OFFSPRING_PER_PARENT;
  const totalCap = options?.maxOffspringTotal ?? MAX_BREEDER_OFFSPRING_TOTAL;
  const livingTemp = existingCompanions.filter((c) => c.isTemporary);
  if (livingTemp.length >= totalCap) {
    return { allowed: false, reason: "pack-cap" };
  }
  const parentOffspring = livingTemp.filter(
    (c) => c.parentCompanionId === parent.id,
  );
  if (parentOffspring.length >= perParentCap) {
    return { allowed: false, reason: "parent-cap" };
  }
  const scale = Math.max(0.25, Math.min(1, options?.statScale ?? 0.45));
  return {
    allowed: true,
    attackDamage: Math.max(1, Math.round(parent.attackDamage * scale)),
    lifetimeSeconds: Math.max(
      0.5,
      options?.lifetimeSeconds ?? DEFAULT_BREEDER_LIFETIME_SECONDS,
    ),
    maxHealth: Math.max(10, Math.round(parent.maxHealth * scale)),
    parentCompanionId: parent.id,
  };
}

/**
 * Computes fusion result metadata for merging two or more living non-temporary
 * companions into one mega-companion.
 * @param members - Living companions selected for fusion
 * @param synergyBonus - Multiplicative stat bonus applied after summing member stats
 * @returns Combined fusion plan or `null` when fewer than 2 valid members are supplied
 */
export function evaluateFusionPlan(
  members: readonly RelationCompanionRef[],
  synergyBonus = 1.25,
): {
  attackDamage: number;
  combinedRelations: CompanionRelationKind[];
  consumedIds: string[];
  maxHealth: number;
  memberIds: string[];
  statuses: MeleeStatusApplication[];
} | null {
  const valid = members.filter((m) => isLivingCompanion(m) && !m.isTemporary);
  if (valid.length < 2) return null;
  const stats = computeFusionStats(valid, synergyBonus);
  const relationsSet = new Set<CompanionRelationKind>();
  const statusMap = new Map<string, MeleeStatusApplication>();
  for (const member of valid) {
    for (const rel of member.relations ?? []) {
      relationsSet.add(rel);
    }
    for (const status of member.statusEffects ?? []) {
      const prev = statusMap.get(status.kind);
      if (!prev) {
        statusMap.set(status.kind, { ...status });
      } else {
        prev.durationSeconds = Math.max(
          prev.durationSeconds,
          status.durationSeconds,
        );
        prev.magnitude = Math.max(prev.magnitude, status.magnitude);
      }
    }
  }
  const memberIds = valid.map((m) => m.id);
  return {
    attackDamage: stats.attackDamage,
    combinedRelations: [...relationsSet],
    consumedIds: memberIds,
    maxHealth: stats.maxHealth,
    memberIds,
    statuses: [...statusMap.values()],
  };
}

/**
 * Evaluates a `sacrifice` burst from a living companion against nearby enemies.
 * @param target - Companion being sacrificed
 * @param enemies - Living enemy targets
 * @param radius - Burst radius around the sacrificed companion
 * @returns Burst payload, enemy hits, and heal amount, or `null` if downed
 */
export function executeSacrificeBurst(
  target: RelationCompanionRef,
  enemies: readonly { id: string; position: GridPoint; radius: number }[],
  radius = 3.2,
): {
  burstDamage: number;
  consumedCompanionId: string;
  healAmount: number;
  hits: RelationEnemyHit[];
} | null {
  if (!isLivingCompanion(target)) return null;
  const payload = computeSacrificePayload(
    target.attackDamage,
    target.maxHealth,
  );
  const ownerPlayerId = target.ownerPlayerId ?? "player-1";
  const hits: RelationEnemyHit[] = [];
  for (const enemy of enemies) {
    const dist = Math.hypot(
      enemy.position.x - target.position.x,
      enemy.position.y - target.position.y,
    );
    if (dist <= radius + enemy.radius) {
      hits.push({
        damage: payload.burstDamage,
        enemyId: enemy.id,
        ownerCompanionId: target.id,
        ownerPlayerId,
        relation: "sacrifice",
        statuses: cloneStatuses(target.statusEffects),
      });
    }
  }
  return {
    burstDamage: payload.burstDamage,
    consumedCompanionId: target.id,
    healAmount: payload.healAmount,
    hits,
  };
}

/**
 * Evaluates the AoE damage & heal burst emitted when a `rebirth` companion revives.
 * @param companion - Newly revived companion
 * @param enemies - Living enemies near the revival point
 * @param radius - Burst radius in world units
 * @param allyHealRatio - Optional heal fraction applied to nearby living allies
 * @returns Rebirth hit list and heal amount
 */
export function evaluateRebirthBurstHits(
  companion: RelationCompanionRef,
  enemies: readonly { id: string; position: GridPoint; radius: number }[],
  radius = 2.6,
  allyHealRatio = 0.2,
): {
  damage: number;
  healAmount: number;
  hits: RelationEnemyHit[];
  radius: number;
} {
  const burst = computeRebirthBurst(companion.attackDamage, radius);
  const ownerPlayerId = companion.ownerPlayerId ?? "player-1";
  const hits: RelationEnemyHit[] = [];
  for (const enemy of enemies) {
    const dist = Math.hypot(
      enemy.position.x - companion.position.x,
      enemy.position.y - companion.position.y,
    );
    if (dist <= burst.radius + enemy.radius) {
      hits.push({
        damage: burst.damage,
        enemyId: enemy.id,
        ownerCompanionId: companion.id,
        ownerPlayerId,
        relation: "rebirth",
        statuses: cloneStatuses(companion.statusEffects),
      });
    }
  }
  return {
    damage: burst.damage,
    healAmount: Math.max(1, Math.round(companion.maxHealth * allyHealRatio)),
    hits,
    radius: burst.radius,
  };
}

/**
 * Evaluates one step of a `carrier` companion's carried aura ring.
 * @param companion - Carrier companion instance
 * @param enemies - Living enemy targets
 * @param allies - Living ally targets (player + companions)
 * @param dtSeconds - Elapsed step time in seconds
 * @returns Updated aura timer plus any enemy hits or ally heals emitted on this tick
 */
export function stepCarriedAura(
  companion: RelationCompanionRef,
  enemies: readonly { id: string; position: GridPoint; radius: number }[],
  allies: readonly {
    health: number;
    id: string;
    maxHealth: number;
    position: GridPoint;
  }[],
  dtSeconds: number,
): {
  aura: CompanionCarriedAura | undefined;
  enemyHits: RelationEnemyHit[];
  heals: RelationHealEffect[];
  pulsed: boolean;
} {
  const aura = companion.carriedAura;
  if (!aura) {
    return { aura: undefined, enemyHits: [], heals: [], pulsed: false };
  }
  if (!isLivingCompanion(companion)) {
    return { aura, enemyHits: [], heals: [], pulsed: false };
  }
  const dt = Math.max(0, dtSeconds);
  const nextRemaining = aura.tickRemainingSeconds - dt;
  if (nextRemaining > 0) {
    return {
      aura: { ...aura, tickRemainingSeconds: nextRemaining },
      enemyHits: [],
      heals: [],
      pulsed: false,
    };
  }
  const ownerPlayerId = companion.ownerPlayerId ?? "player-1";
  const enemyHits: RelationEnemyHit[] = [];
  if (aura.damagePerTick > 0 || aura.enemyStatuses.length > 0) {
    for (const enemy of enemies) {
      const dist = Math.hypot(
        enemy.position.x - companion.position.x,
        enemy.position.y - companion.position.y,
      );
      if (dist <= aura.radius + enemy.radius) {
        enemyHits.push({
          damage: Math.max(0, Math.round(aura.damagePerTick)),
          enemyId: enemy.id,
          ownerCompanionId: companion.id,
          ownerPlayerId,
          relation: "carrier",
          statuses: cloneStatuses(aura.enemyStatuses),
        });
      }
    }
  }
  const heals: RelationHealEffect[] = [];
  if (aura.allyHealPerTick && aura.allyHealPerTick > 0) {
    for (const ally of allies) {
      if (ally.health <= 0 || ally.health >= ally.maxHealth) continue;
      const dist = Math.hypot(
        ally.position.x - companion.position.x,
        ally.position.y - companion.position.y,
      );
      if (dist <= aura.radius) {
        heals.push({
          amount: Math.min(
            ally.maxHealth - ally.health,
            Math.round(aura.allyHealPerTick),
          ),
          ownerCompanionId: companion.id,
          relation: "carrier",
          targetId: ally.id,
        });
      }
    }
  }
  return {
    aura: {
      ...aura,
      tickRemainingSeconds: Math.max(0.1, aura.tickIntervalSeconds),
    },
    enemyHits,
    heals,
    pulsed: true,
  };
}

/**
 * Steps active `link` beams, emitting segment hits against enemies crossing each beam.
 * @param links - Active link beam references
 * @param playerPositions - Living player positions keyed by player ID
 * @param companions - Pack companions
 * @param enemies - Living enemy targets
 * @param dtSeconds - Elapsed step time in seconds
 * @returns Updated links and emitted beam hits
 */
export function stepLinkBeams(
  links: readonly CompanionLinkRef[],
  playerPositions: Readonly<Record<string, GridPoint>>,
  companions: readonly RelationCompanionRef[],
  enemies: readonly { id: string; position: GridPoint; radius: number }[],
  dtSeconds: number,
): { hits: RelationEnemyHit[]; links: CompanionLinkRef[] } {
  const dt = Math.max(0, dtSeconds);
  const compById = new Map(companions.map((c) => [c.id, c]));
  const nextLinks: CompanionLinkRef[] = [];
  const hits: RelationEnemyHit[] = [];

  for (const link of links) {
    const comp = compById.get(link.companionId);
    const playerPos = playerPositions[link.playerId];
    if (!comp || !playerPos || !isLivingCompanion(comp)) continue;
    const rem = link.tickRemainingSeconds - dt;
    if (rem > 0) {
      nextLinks.push({ ...link, tickRemainingSeconds: rem });
      continue;
    }
    for (const enemy of enemies) {
      if (
        isPointOnLinkBeam(
          enemy.position,
          playerPos,
          comp.position,
          link.beamHalfWidth + enemy.radius,
        )
      ) {
        hits.push({
          damage: Math.max(1, Math.round(link.damagePerTick)),
          enemyId: enemy.id,
          ownerCompanionId: comp.id,
          ownerPlayerId: link.playerId,
          relation: "link",
          statuses: cloneStatuses(comp.statusEffects),
        });
      }
    }
    nextLinks.push({
      ...link,
      tickRemainingSeconds: Math.max(0.1, link.tickIntervalSeconds),
    });
  }

  return { hits, links: nextLinks };
}

/**
 * Creates a bounded temporary `possession` record preserving companion & player ownership.
 * @param enemyId - Target enemy ID
 * @param ownerCompanionId - Companion casting possession
 * @param durationSeconds - Requested duration in seconds
 * @param ownerPlayerId - Owning player ID
 * @returns Initialized possession state
 */
export function createPossession(
  enemyId: string,
  ownerCompanionId: string,
  durationSeconds = DEFAULT_POSSESSION_DURATION_SECONDS,
  ownerPlayerId = "player-1",
): PossessionState {
  const duration = Math.max(0.25, durationSeconds);
  return {
    enemyId,
    maxDurationSeconds: duration,
    ownerCompanionId,
    ownerPlayerId,
    remainingSeconds: duration,
  };
}

/**
 * Clamps active possessions to `maxCount`, keeping entries with the most remaining time
 * (tie-breaking deterministically by `enemyId`).
 * @param possessions - Active possession list
 * @param maxCount - Hard simultaneous possession cap
 * @returns Kept active possessions and dropped enemy IDs
 */
export function clampPossessions(
  possessions: readonly PossessionState[],
  maxCount = MAX_ACTIVE_POSSESSIONS,
): { active: PossessionState[]; droppedIds: string[] } {
  const dedup = new Map<string, PossessionState>();
  for (const p of possessions) {
    const prev = dedup.get(p.enemyId);
    if (!prev || p.remainingSeconds > prev.remainingSeconds) {
      dedup.set(p.enemyId, p);
    }
  }
  const sorted = [...dedup.values()].sort((a, b) => {
    if (Math.abs(a.remainingSeconds - b.remainingSeconds) > 1e-9) {
      return b.remainingSeconds - a.remainingSeconds;
    }
    return a.enemyId.localeCompare(b.enemyId);
  });
  const active = sorted.slice(0, Math.max(0, maxCount));
  const droppedIds = sorted.slice(Math.max(0, maxCount)).map((p) => p.enemyId);
  return { active, droppedIds };
}

/**
 * Removes obsolete `link`, `command`, and `possession` references when allies,
 * companions, or enemies disappear. Delayed `echo` actions are intentionally
 * NOT purged so already-cast attacks retain their snapshot owner & stats.
 * @param refs - Active link, command, and possession arrays
 * @param livingCompanionIds - IDs of companions still present (living or reviving)
 * @param activeCompanionIds - IDs of living companions able to hold links/possessions
 * @param livingEnemyIds - IDs of living enemies currently in the world
 * @param livingPlayerIds - IDs of living players currently in the world
 * @returns Pruned references and counts of removed entries
 */
export function cleanupCompanionReferences(
  refs: {
    commands: readonly CompanionCommandOrder[];
    links: readonly CompanionLinkRef[];
    possessions: readonly PossessionState[];
  },
  livingCompanionIds: ReadonlySet<string>,
  activeCompanionIds: ReadonlySet<string>,
  livingEnemyIds: ReadonlySet<string>,
  livingPlayerIds: ReadonlySet<string>,
): {
  commands: CompanionCommandOrder[];
  links: CompanionLinkRef[];
  possessions: PossessionState[];
  removedCommands: number;
  removedLinks: number;
  removedPossessions: number;
} {
  const commands = refs.commands.filter((cmd) => {
    if (!livingCompanionIds.has(cmd.companionId)) return false;
    if (cmd.kind === "focus-target" && !livingEnemyIds.has(cmd.enemyId)) {
      return false;
    }
    return true;
  });
  const links = refs.links.filter(
    (link) =>
      activeCompanionIds.has(link.companionId) &&
      livingPlayerIds.has(link.playerId),
  );
  const possessions = refs.possessions.filter((p) => {
    if (!livingEnemyIds.has(p.enemyId)) return false;
    if (p.ownerCompanionId && !livingCompanionIds.has(p.ownerCompanionId)) {
      return false;
    }
    return true;
  });
  return {
    commands,
    links,
    possessions,
    removedCommands: refs.commands.length - commands.length,
    removedLinks: refs.links.length - links.length,
    removedPossessions: refs.possessions.length - possessions.length,
  };
}

/** Checks evolution stage progression based on accumulated kills/XP. */
export function evaluateCompanionEvolution(
  currentStage: 1 | 2 | 3,
  progress: number,
  stage2Threshold = 5,
  stage3Threshold = 15,
): { evolved: boolean; nextStage: 1 | 2 | 3 } {
  let nextStage: 1 | 2 | 3 = currentStage;
  if (progress >= stage3Threshold) nextStage = 3;
  else if (progress >= stage2Threshold) nextStage = 2;
  return { evolved: nextStage > currentStage, nextStage };
}

/** Steps enemy possession timers, returning expired enemy IDs. */
export function stepPossessions(
  possessions: readonly PossessionState[],
  dtSeconds: number,
): { active: PossessionState[]; expiredIds: string[] } {
  const dt = Math.max(0, dtSeconds);
  const active: PossessionState[] = [];
  const expiredIds: string[] = [];
  for (const p of possessions) {
    const rem = p.remainingSeconds - dt;
    if (rem <= 0) expiredIds.push(p.enemyId);
    else active.push({ ...p, remainingSeconds: rem });
  }
  return { active, expiredIds };
}
