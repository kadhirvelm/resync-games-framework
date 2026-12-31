import type { WanderersMetaFlags } from "@resync-game-framework/api";
import type { AffinityPath } from "../../data/regionContent";
import { DEFAULT_FOG_REVEAL_RADIUS } from "../fogOfWar";
import type { GameplayState } from "../gameplayTypes";
import {
  META_FLAG_CRAFTED_GEMS,
  META_FLAG_CRAFTED_WEAPONS,
  META_FLAG_UNLOCKED_RELICS,
} from "../metaProgression";
import {
  hasLineOfSight,
  type WallSegment,
} from "../powerLab/projectiles/sweptCollision";
import type { GridPoint } from "../wandererSimulation";
import { STARTER_WEAPON_BASE_ID } from "../weaponGems/catalog";
import {
  COMPENDIUM_CATALOG,
  COMPENDIUM_CATALOG_BY_CATEGORY,
  COMPENDIUM_CATALOG_BY_ID,
  getBranchEvolutionCompendiumId,
  getGemCompendiumId,
  getRelicCompendiumId,
  getTier1EvolutionCompendiumId,
  getWeaponCompendiumId,
  resolveEnemyCompendiumId,
} from "./catalog";
import {
  COMPENDIUM_CATEGORIES,
  type CompendiumCategory,
  type CompendiumCategorySummary,
  type CompendiumDiscoveryState,
  type CompendiumEntryProgress,
  type CompendiumProgressSummary,
  type CompendiumState,
} from "./types";

/**
 * Persistent `worldFlags` / `metaFlags` key storing serialized `CompendiumState`.
 * Stored in each local slot, independently of the active run.
 */
export const META_FLAG_COMPENDIUM = "meta_compendium_v1";

/**
 * Creates a fresh, empty `CompendiumState`.
 * @returns Empty compendium state
 */
export function createEmptyCompendiumState(): CompendiumState {
  return {
    entries: {},
    schemaVersion: 1,
  };
}

/**
 * Parses a JSON string array from `metaFlags` safely.
 */
function readStringArrayFlag(
  flags: WanderersMetaFlags | undefined,
  key: string,
): string[] {
  const raw = flags?.[key];
  if (typeof raw !== "string" || !raw.trim()) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((v): v is string => typeof v === "string");
  } catch {
    return [];
  }
}

/**
 * Reads and validates `CompendiumState` from a save slot's `worldFlags` / `metaFlags`.
 * Gracefully falls back to an empty state on missing or malformed data.
 * @param flags - Meta flags record from progression or gameplay state
 * @returns Hydrated `CompendiumState`
 */
export function readCompendiumFromFlags(
  flags: WanderersMetaFlags | undefined,
): CompendiumState {
  const raw = flags?.[META_FLAG_COMPENDIUM];
  if (typeof raw !== "string" || !raw.trim()) {
    return createEmptyCompendiumState();
  }
  try {
    const parsed = JSON.parse(raw) as Partial<CompendiumState>;
    if (
      !parsed ||
      typeof parsed !== "object" ||
      !parsed.entries ||
      typeof parsed.entries !== "object"
    ) {
      return createEmptyCompendiumState();
    }
    const cleanEntries: Record<string, CompendiumEntryProgress> = {};
    for (const [id, candidate] of Object.entries(parsed.entries)) {
      if (!COMPENDIUM_CATALOG_BY_ID[id]) continue;
      if (!candidate || typeof candidate !== "object") continue;
      const state = candidate.state;
      if (state !== "recorded" && state !== "seen") continue;
      const count = Number.isFinite(candidate.count)
        ? Math.max(0, Math.floor(candidate.count))
        : 0;
      const seenCount =
        typeof candidate.seenCount === "number" &&
        Number.isFinite(candidate.seenCount) &&
        candidate.seenCount >= 0
          ? Math.floor(candidate.seenCount)
          : Math.max(1, count);
      cleanEntries[id] = {
        count: state === "recorded" ? Math.max(1, count) : count,
        ...(typeof candidate.firstRecordedAt === "string"
          ? { firstRecordedAt: candidate.firstRecordedAt }
          : {}),
        ...(typeof candidate.firstSeenAt === "string"
          ? { firstSeenAt: candidate.firstSeenAt }
          : {}),
        seenCount: Math.max(1, seenCount),
        state,
        ...(candidate.unviewed ? { unviewed: true } : {}),
      };
    }
    return {
      entries: cleanEntries,
      schemaVersion: 1,
    };
  } catch {
    return createEmptyCompendiumState();
  }
}

/**
 * Serializes `CompendiumState` into a new `metaFlags` map without mutating the input.
 * @param flags - Existing meta/world flags
 * @param state - Compendium state to persist
 * @returns New flags object containing `META_FLAG_COMPENDIUM`
 */
export function writeCompendiumToFlags(
  flags: WanderersMetaFlags | undefined,
  state: CompendiumState,
): WanderersMetaFlags {
  return {
    ...(flags ?? {}),
    [META_FLAG_COMPENDIUM]: JSON.stringify(state),
  };
}

/**
 * Returns the discovery state (`"unseen"` | `"seen"` | `"recorded"`) of one entry.
 * @param state - Current compendium state
 * @param entryId - Canonical Compendium entry ID
 * @returns Discovery state
 */
export function getCompendiumEntryState(
  state: CompendiumState,
  entryId: string,
): CompendiumDiscoveryState {
  return state.entries[entryId]?.state ?? "unseen";
}

/**
 * Marks a Compendium entry as `"seen"` (encountered/sighted).
 * Never downgrades an already `"recorded"` entry. Returns the exact same `state`
 * reference when no change is needed unless `incrementSeen` is true.
 * @param state - Current compendium state
 * @param entryId - Canonical Compendium entry ID
 * @param nowIso - ISO timestamp string
 * @param incrementSeen - Whether to increment `seenCount` if already seen (default `false`)
 * @returns Updated (or unchanged) `CompendiumState`
 */
export function recordCompendiumSighting(
  state: CompendiumState,
  entryId: string,
  nowIso: string = new Date().toISOString(),
  incrementSeen = false,
): CompendiumState {
  if (!COMPENDIUM_CATALOG_BY_ID[entryId]) return state;
  const existing = state.entries[entryId];
  if (existing) {
    if (!incrementSeen) return state;
    return {
      ...state,
      entries: {
        ...state.entries,
        [entryId]: {
          ...existing,
          seenCount: existing.seenCount + 1,
        },
      },
    };
  }
  return {
    ...state,
    entries: {
      ...state.entries,
      [entryId]: {
        count: 0,
        firstSeenAt: nowIso,
        seenCount: 1,
        state: "seen",
        unviewed: true,
      },
    },
  };
}

/**
 * Marks a Compendium entry as `"recorded"` (collected, crafted, evolved, or defeated).
 * Returns the exact same `state` reference when already recorded and `incrementCount` is `false`.
 * @param state - Current compendium state
 * @param entryId - Canonical Compendium entry ID
 * @param nowIso - ISO timestamp string
 * @param incrementCount - Whether to increment `count` when already recorded (default `false`)
 * @param markUnviewed - Whether a brand-new recording sets `unviewed: true` (default `true`)
 * @returns Updated (or unchanged) `CompendiumState`
 */
export function recordCompendiumDiscovery(
  state: CompendiumState,
  entryId: string,
  nowIso: string = new Date().toISOString(),
  incrementCount = false,
  markUnviewed = true,
): CompendiumState {
  if (!COMPENDIUM_CATALOG_BY_ID[entryId]) return state;
  const existing = state.entries[entryId];
  if (existing?.state === "recorded") {
    if (!incrementCount) return state;
    return {
      ...state,
      entries: {
        ...state.entries,
        [entryId]: {
          ...existing,
          count: existing.count + 1,
          ...(COMPENDIUM_CATALOG_BY_ID[entryId]?.enemy?.masteryThreshold ===
          existing.count + 1
            ? { unviewed: true }
            : {}),
        },
      },
    };
  }
  return {
    ...state,
    entries: {
      ...state.entries,
      [entryId]: {
        count: Math.max(1, (existing?.count ?? 0) + 1),
        firstRecordedAt: nowIso,
        firstSeenAt: existing?.firstSeenAt ?? nowIso,
        seenCount: Math.max(1, existing?.seenCount ?? 1),
        state: "recorded",
        ...(markUnviewed ? { unviewed: true } : {}),
      },
    },
  };
}

/**
 * Clears the `"NEW"` unviewed badge on a single Compendium entry.
 * @param state - Current compendium state
 * @param entryId - Canonical Compendium entry ID
 * @returns Updated (or unchanged) `CompendiumState`
 */
export function markCompendiumEntryViewed(
  state: CompendiumState,
  entryId: string,
): CompendiumState {
  const existing = state.entries[entryId];
  if (!existing?.unviewed) return state;
  const { unviewed: _removed, ...rest } = existing;
  return {
    ...state,
    entries: {
      ...state.entries,
      [entryId]: rest,
    },
  };
}

/**
 * Clears the `"NEW"` unviewed badge on all entries (or all entries within one category).
 * @param state - Current compendium state
 * @param category - Optional category filter
 * @returns Updated (or unchanged) `CompendiumState`
 */
export function markAllCompendiumEntriesViewed(
  state: CompendiumState,
  category?: CompendiumCategory,
): CompendiumState {
  let changed = false;
  const nextEntries: Record<string, CompendiumEntryProgress> = {
    ...state.entries,
  };
  for (const [id, entry] of Object.entries(state.entries)) {
    if (!entry.unviewed) continue;
    if (category && COMPENDIUM_CATALOG_BY_ID[id]?.category !== category) {
      continue;
    }
    const { unviewed: _removed, ...rest } = entry;
    nextEntries[id] = rest;
    changed = true;
  }
  if (!changed) return state;
  return {
    ...state,
    entries: nextEntries,
  };
}

/**
 * Backfills Compendium discoveries from persistent Haven Town meta-progression flags
 * (crafted weapons, crafted gems, unlocked relics) plus the starter Punch weapon.
 * Backfilled entries do not spam `"NEW"` badges so returning players start cleanly.
 * @param state - Current compendium state
 * @param flags - Persistent meta/world flags
 * @param nowIso - ISO timestamp string
 * @returns Updated (or unchanged) `CompendiumState`
 */
export function backfillCompendiumFromMetaFlags(
  state: CompendiumState,
  flags: WanderersMetaFlags | undefined,
  nowIso: string = new Date().toISOString(),
): CompendiumState {
  let next = recordCompendiumDiscovery(
    state,
    getWeaponCompendiumId(STARTER_WEAPON_BASE_ID),
    nowIso,
    false,
    false,
  );
  for (const weaponId of readStringArrayFlag(
    flags,
    META_FLAG_CRAFTED_WEAPONS,
  )) {
    next = recordCompendiumDiscovery(
      next,
      getWeaponCompendiumId(weaponId),
      nowIso,
      false,
      false,
    );
  }
  for (const gemId of readStringArrayFlag(flags, META_FLAG_CRAFTED_GEMS)) {
    next = recordCompendiumDiscovery(
      next,
      getGemCompendiumId(gemId),
      nowIso,
      false,
      false,
    );
  }
  for (const relicId of readStringArrayFlag(flags, META_FLAG_UNLOCKED_RELICS)) {
    next = recordCompendiumDiscovery(
      next,
      getRelicCompendiumId(relicId),
      nowIso,
      false,
      false,
    );
  }
  return next;
}

/**
 * Records an Evolution Choice offering: marks all offered sibling options as `"seen"`
 * (so players see silhouettes of branches they glimpsed, like Slotbound) without spoiling
 * unoffered branches.
 * @param state - Current compendium state
 * @param offered - Offered evolution options (`affinity` for Tier 1, `formId` for Tier 2/3)
 * @param nowIso - ISO timestamp string
 * @returns Updated `CompendiumState`
 */
export function recordEvolutionOptionsOffered(
  state: CompendiumState,
  offered: readonly {
    affinity: AffinityPath;
    formId?: string;
    tier: 1 | 2 | 3;
  }[],
  nowIso: string = new Date().toISOString(),
): CompendiumState {
  let next = state;
  for (const option of offered) {
    const id =
      option.tier === 1 || !option.formId
        ? getTier1EvolutionCompendiumId(option.affinity)
        : getBranchEvolutionCompendiumId(option.formId);
    next = recordCompendiumSighting(next, id, nowIso);
  }
  return next;
}

/**
 * Records a chosen Evolution transformation as `"recorded"` and increments its `count`.
 * @param state - Current compendium state
 * @param choice - Affinity path chosen
 * @param tier - Resulting evolution tier (`1` | `2` | `3`)
 * @param formId - Optional branching form ID for Tier 2 / Tier 3
 * @param nowIso - ISO timestamp string
 * @returns Updated `CompendiumState`
 */
export function recordEvolutionChosen(
  state: CompendiumState,
  choice: AffinityPath,
  tier: 1 | 2 | 3,
  formId?: string | null,
  nowIso: string = new Date().toISOString(),
): CompendiumState {
  const id =
    tier === 1 || !formId
      ? getTier1EvolutionCompendiumId(choice)
      : getBranchEvolutionCompendiumId(formId);
  return recordCompendiumDiscovery(state, id, nowIso, true, true);
}

/** Check the reveal radius before testing walls. */
function isWithinRadius(a: GridPoint, b: GridPoint, radius: number): boolean {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return dx * dx + dy * dy <= radius * radius;
}

/**
 * Per-run mutable tracker used by `syncCompendiumFromGameplay` to detect
 * defeated enemies (which are removed from `gameplay.enemies` on death)
 * without double-counting across frames.
 */
export interface CompendiumRunTracker {
  /** Enemy instance IDs whose defeat has already been counted in this run. */
  countedDefeatedEnemyIds: Set<string>;
  /** Known living enemy instance IDs mapped to their canonical Compendium ID. */
  knownEnemyCompIds: Map<string, string>;
}

/**
 * Creates a fresh per-run Compendium enemy tracker.
 * @returns Empty `CompendiumRunTracker`
 */
export function createCompendiumRunTracker(): CompendiumRunTracker {
  return {
    countedDefeatedEnemyIds: new Set<string>(),
    knownEnemyCompIds: new Map<string, string>(),
  };
}

/**
 * Synchronizes live gameplay encounters into `CompendiumState`:
 * - Owned weapons & gems (including socketed gems & pouch gems) → `"recorded"`
 * - Collected relics (`gameplay.collectedItems`) → `"recorded"`
 * - Active evolution path & branching forms → `"recorded"`
 * - Nearby ground weapon/gem/relic pickups → `"seen"`
 * - Nearby living enemies (or awakened bosses) → `"seen"`
 * - Newly defeated enemies (removed from `gameplay.enemies` or `health <= 0`) → `"recorded"` with `+1` defeat count
 *
 * Returns the exact same `state` object reference if nothing changed.
 * @param state - Current compendium state
 * @param gameplay - Live `GameplayState`
 * @param playerPos - Current player world position
 * @param walls - Current room boundaries including closed doors
 * @param confirmedDefeats - In co-op only the host can confirm a defeat
 * @param tracker - Mutable per-run tracker preventing double-counting
 * @param nowIso - ISO timestamp string
 * @returns Updated (or unchanged) `CompendiumState`
 */
export function syncCompendiumFromGameplay(
  state: CompendiumState,
  gameplay: GameplayState,
  playerPos: GridPoint,
  tracker: CompendiumRunTracker,
  nowIso: string = new Date().toISOString(),
  walls?: readonly WallSegment[],
  confirmedDefeats?: ReadonlySet<string>,
): CompendiumState {
  let next = state;

  /** Restrict field notes to things the local player could see. */
  function visible(point: GridPoint) {
    return (
      isWithinRadius(playerPos, point, DEFAULT_FOG_REVEAL_RADIUS) &&
      hasLineOfSight(playerPos, point, walls)
    );
  }
  // 1. Owned weapons & gems (arsenal + sockets + pouch)
  const arsenal = gameplay.weaponArsenal;
  if (arsenal) {
    for (const weapon of arsenal.weapons) {
      next = recordCompendiumDiscovery(
        next,
        getWeaponCompendiumId(weapon.baseId),
        nowIso,
      );
      for (const socket of weapon.sockets) {
        if (socket) {
          next = recordCompendiumDiscovery(
            next,
            getGemCompendiumId(socket.gemId),
            nowIso,
          );
        }
      }
    }
    for (const gem of arsenal.gemPouch) {
      next = recordCompendiumDiscovery(
        next,
        getGemCompendiumId(gem.gemId),
        nowIso,
      );
    }
    if (arsenal.movementSockets) {
      for (const socket of arsenal.movementSockets) {
        if (socket) {
          next = recordCompendiumDiscovery(
            next,
            getGemCompendiumId(socket.gemId),
            nowIso,
          );
        }
      }
    }
  }

  // 2. Collected relics
  for (const item of gameplay.collectedItems) {
    next = recordCompendiumDiscovery(
      next,
      getRelicCompendiumId(item.id),
      nowIso,
    );
  }

  // A visible orb counts even when the player walks past without opening the picker.
  const orbs = gameplay.evolutionGemPickups;
  if (orbs?.length)
    next = recordEvolutionOptionsOffered(
      next,
      orbs.filter((orb) => visible(orb.point)),
      nowIso,
    );
  // 3. Current evolution lineage
  if (gameplay.affinityPath && gameplay.evolutionTier >= 1) {
    next = recordCompendiumDiscovery(
      next,
      getTier1EvolutionCompendiumId(gameplay.affinityPath),
      nowIso,
    );
  }
  if (gameplay.evolutionTier2FormId) {
    next = recordCompendiumDiscovery(
      next,
      getBranchEvolutionCompendiumId(gameplay.evolutionTier2FormId),
      nowIso,
    );
  }
  if (gameplay.evolutionTier3FormId) {
    next = recordCompendiumDiscovery(
      next,
      getBranchEvolutionCompendiumId(gameplay.evolutionTier3FormId),
      nowIso,
    );
  }
  if (gameplay.evolutionFormId) {
    next = recordCompendiumDiscovery(
      next,
      getBranchEvolutionCompendiumId(gameplay.evolutionFormId),
      nowIso,
    );
  }

  // 4. Nearby ground weapon, gem, and relic pickups -> "seen"
  if (gameplay.weaponPickups) {
    for (const pickup of gameplay.weaponPickups) {
      if (visible(pickup.point)) {
        next = recordCompendiumSighting(
          next,
          getWeaponCompendiumId(pickup.baseId),
          nowIso,
        );
      }
    }
  }
  if (gameplay.gemPickups) {
    for (const pickup of gameplay.gemPickups) {
      if (visible(pickup.point)) {
        next = recordCompendiumSighting(
          next,
          getGemCompendiumId(pickup.gemId),
          nowIso,
        );
      }
    }
  }
  for (const worldItem of gameplay.itemPickups ?? []) {
    if (!worldItem.hidden && visible(worldItem.point)) {
      next = recordCompendiumSighting(
        next,
        getRelicCompendiumId(worldItem.item.id),
        nowIso,
      );
    }
  }

  // 5. Enemies & bosses: sighting vs. defeating
  const aliveEnemyIds = new Set<string>();
  for (const enemy of gameplay.enemies) {
    if (enemy.health > 0) aliveEnemyIds.add(enemy.id);
    if (
      tracker.knownEnemyCompIds.has(enemy.id) ||
      tracker.countedDefeatedEnemyIds.has(enemy.id)
    )
      continue;
    if (
      enemy.behaviorState?.phase === "disguised" ||
      (enemy.isBoss && enemy.bossActivated === false) ||
      !visible(enemy.position)
    )
      continue;
    const compId = resolveEnemyCompendiumId(enemy.name, enemy.isBoss);
    if (!compId) continue;
    tracker.knownEnemyCompIds.set(enemy.id, compId);
    next = recordCompendiumSighting(next, compId, nowIso);
  }
  for (const [enemyId, compId] of tracker.knownEnemyCompIds) {
    if (
      aliveEnemyIds.has(enemyId) ||
      (confirmedDefeats && !confirmedDefeats.has(enemyId))
    )
      continue;
    tracker.knownEnemyCompIds.delete(enemyId);
    tracker.countedDefeatedEnemyIds.add(enemyId);
    next = recordCompendiumDiscovery(next, compId, nowIso, true, true);
  }
  return next;
}

/**
 * Computes overall and per-category Compendium completion statistics.
 * @param state - Current compendium state
 * @returns Progress summary for badges, progress bars, and tab counters
 */
export function summarizeCompendiumProgress(
  state: CompendiumState,
): CompendiumProgressSummary {
  const byCategory = {} as Record<
    CompendiumCategory,
    CompendiumCategorySummary
  >;
  let totalRecorded = 0;
  let totalSeen = 0;
  let totalUnviewed = 0;

  for (const category of COMPENDIUM_CATEGORIES) {
    const items = COMPENDIUM_CATALOG_BY_CATEGORY[category];
    let recorded = 0;
    let seen = 0;
    let unviewed = 0;
    for (const item of items) {
      const progress = state.entries[item.id];
      if (!progress) continue;
      if (progress.state === "recorded") {
        recorded += 1;
      } else if (progress.state === "seen") {
        seen += 1;
      }
      if (progress.unviewed) {
        unviewed += 1;
      }
    }
    const total = items.length;
    byCategory[category] = {
      category,
      percent: total > 0 ? Math.round((recorded / total) * 100) : 0,
      recorded,
      seen,
      total,
      unviewed,
    };
    totalRecorded += recorded;
    totalSeen += seen;
    totalUnviewed += unviewed;
  }

  const total = COMPENDIUM_CATALOG.length;
  return {
    byCategory,
    percent: total > 0 ? Math.round((totalRecorded / total) * 100) : 0,
    recorded: totalRecorded,
    seen: totalSeen,
    total,
    unviewed: totalUnviewed,
  };
}
