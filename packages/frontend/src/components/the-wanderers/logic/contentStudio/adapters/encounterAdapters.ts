import type {
  AssetRenditionRecord,
  BossMechanicsPayload,
  ContentRoleKind,
  EnemyMechanicsPayload,
  VisualSetDefinition,
} from "@resync-game-framework/api";
import {
  ENEMY_ARCHETYPES,
  type EnemyArchetype,
} from "../../../data/regionContent";
import { resolveMediaUrl } from "../../../views/canvas/visualSetResolver";
import {
  ALL_BOSS_COLOSSAL_SHAPES,
  type BossBodyShape,
  type BossConstructBlueprint,
  type BossPhaseConfig,
  type BossPhaseTransitionId,
  createBossEnemySignatureSlot,
  createBossSignatureSlot,
} from "../../bossLab";
import {
  ALL_ENEMY_BODY_SHAPES,
  createEnemyPowerSlotFromDraft,
  type EnemyBodyShape,
  type EnemyConstructBlueprint,
  type EnemyRole,
} from "../../enemyLab";
import type {
  CustomBossEncounterSpawn,
  CustomBossPhaseRuntime,
  CustomEnemyDropEntry,
  CustomEnemySpawn,
} from "../../gameplayTypes";
import { createDefaultSandboxDraft } from "../../sandboxBuilder";
import type {
  ContentRoleAdapterContext,
  ContentRoleAdapterHandler,
  ContentRoleAdapterOutput,
  ContentRoleAdapterRegistry,
} from "../releaseRuntime";

const DEFAULT_ENEMY_COLOR = "#7c3aed";
const DEFAULT_BOSS_COLOR = "#b91c1c";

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
 * Returns a finite number if valid, otherwise `fallback`.
 */
function safeFinite(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

/**
 * Sanitizes an optional drop table array into finite positive-weight entries.
 */
function sanitizeDropTable(raw: unknown): CustomEnemyDropEntry[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const entries: CustomEnemyDropEntry[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const contentId = (item as Record<string, unknown>).contentId;
    const weight = (item as Record<string, unknown>).weight;
    if (
      typeof contentId !== "string" ||
      contentId.trim().length === 0 ||
      typeof weight !== "number" ||
      !Number.isFinite(weight) ||
      weight <= 0
    ) {
      continue;
    }
    entries.push({ contentId: contentId.trim(), weight });
  }
  return entries.length > 0 ? entries : undefined;
}

/**
 * Sanitizes an optional resistance map into clamped finite ratios (`-1..0.9`).
 */
function sanitizeResistances(raw: unknown): Record<string, number> | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const out: Record<string, number> = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof value !== "number" || !Number.isFinite(value)) continue;
    out[key.toLowerCase()] = Math.max(-1, Math.min(0.9, value));
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

/**
 * Maps an authored enemy archetype string/tags onto a built-in base kind.
 */
function resolveEnemyBaseKind(
  archetypeId: string,
  tags: readonly string[],
): EnemyArchetype["kind"] {
  const text = [archetypeId, ...tags].join(" ").toLowerCase();
  if (
    text.includes("sprite") ||
    text.includes("wisp") ||
    text.includes("ranger") ||
    text.includes("archer") ||
    text.includes("mage") ||
    text.includes("cultist") ||
    text.includes("bat")
  ) {
    return "sprite";
  }
  return "slime";
}

/**
 * Maps an authored enemy archetype/tags onto an `EnemyBodyShape`.
 */
function resolveEnemyShape(
  archetypeId: string,
  tags: readonly string[],
  baseKind: EnemyArchetype["kind"],
): EnemyBodyShape {
  const tokens = [archetypeId, ...tags].map((t) => t.trim().toLowerCase());
  for (const shape of ALL_ENEMY_BODY_SHAPES) {
    if (tokens.some((token) => token.includes(shape))) {
      return shape;
    }
  }
  return baseKind === "sprite" ? "sprite" : "slime";
}

/**
 * Maps enemy stats/tags onto a tactical `EnemyRole`.
 */
function resolveEnemyRole(
  mechanics: EnemyMechanicsPayload,
  tags: readonly string[],
): EnemyRole {
  const text = [mechanics.archetypeId, ...tags].join(" ").toLowerCase();
  if (text.includes("ambush")) return "ambusher";
  if (text.includes("artillery") || mechanics.attackRangeTiles >= 5) {
    return "artillery";
  }
  if (text.includes("swarm")) return "swarmer";
  if (text.includes("vanguard") || text.includes("tank")) return "vanguard";
  if (text.includes("controller") || text.includes("support")) {
    return "controller";
  }
  if (mechanics.isAlpha || mechanics.maxHealth >= 85) return "bruiser";
  return "skirmisher";
}

/**
 * Maps authored boss tags/name onto a `BossBodyShape`.
 */
function resolveBossShape(
  name: string,
  tags: readonly string[],
): BossBodyShape {
  const text = [name, ...tags].join(" ").toLowerCase();
  for (const shape of ALL_BOSS_COLOSSAL_SHAPES) {
    if (text.includes(shape)) {
      return shape;
    }
  }
  for (const shape of ALL_ENEMY_BODY_SHAPES) {
    if (text.includes(shape)) {
      return shape;
    }
  }
  return "titan-erma";
}

/**
 * Infers a sensible world ring (`1 | 2 | 3`) for an enemy spawn based on HP/alpha.
 */
function resolveEnemyRing(maxHealth: number, isAlpha: boolean): 1 | 2 | 3 {
  if (isAlpha || maxHealth >= 100) return 3;
  if (maxHealth >= 55) return 2;
  return 1;
}

/**
 * Chooses a phase transition rule for a boss phase after Phase 1.
 */
function resolveBossPhaseTransition(
  phaseName: string,
  abilityIds: readonly string[],
): BossPhaseTransitionId {
  const text = [phaseName, ...abilityIds].join(" ").toLowerCase();
  if (text.includes("pylon") || text.includes("ward")) return "ward-pylons";
  if (text.includes("summon") || text.includes("add")) return "add-wave";
  if (text.includes("storm") || text.includes("cataclysm")) {
    return "cataclysm-storm";
  }
  if (text.includes("rebirth")) return "rebirth-bar";
  return "roar-shockwave";
}

/**
 * Adapter for `role === "enemy"` (standard enemies and alpha/elite enemies).
 *
 * Hydrates `CustomEnemySpawn` records with an `EnemyConstructBlueprint`,
 * `visualSet`, fixed gameplay `footprintRadius`, HP, speed, aggro, telegraphs,
 * resistances, XP reward, and drop table. Art dimensions never alter
 * `footprintRadius`.
 *
 * @param ctx - Hydration context for the approved/published definition
 * @returns Overlay output containing `customEnemySpawns` and metadata
 */
export const adaptEnemy: ContentRoleAdapterHandler = (
  ctx: ContentRoleAdapterContext,
): ContentRoleAdapterOutput | null => {
  if (
    ctx.definition.role !== "enemy" ||
    ctx.definition.mechanics.role !== "enemy"
  ) {
    return null;
  }

  const mechanics = ctx.definition.mechanics as EnemyMechanicsPayload;
  const extended = mechanics as EnemyMechanicsPayload & {
    dropTable?: unknown;
    resistances?: unknown;
    telegraphSeconds?: unknown;
  };
  const iconUrl = resolveSafeIconUrl(
    ctx.definition.visualSet,
    ctx.renditionsById,
    ctx.backendOrigin,
  );
  const allTags = [...ctx.definition.tags, ...mechanics.displayTags];
  const isAlpha = Boolean(mechanics.isAlpha);
  const baseKind = resolveEnemyBaseKind(mechanics.archetypeId, allTags);
  const bodyShape = resolveEnemyShape(mechanics.archetypeId, allTags, baseKind);
  const role = resolveEnemyRole(mechanics, allTags);
  const baseHp = Math.max(1, Math.round(safeFinite(mechanics.maxHealth, 40)));
  const maxHealth = baseHp;
  const moveSpeed = Math.max(
    0.4,
    safeFinite(mechanics.moveSpeedTilesPerSec, 2.5),
  );
  const aggroRadius = Math.max(2, safeFinite(mechanics.aggroRadiusTiles, 8.5));
  const attackRange = Math.max(
    1.1,
    safeFinite(mechanics.attackRangeTiles, 2.0),
  );
  const attackDamage = Math.max(
    1,
    Math.round(safeFinite(mechanics.baseDamage, 8)),
  );
  const telegraphSeconds = Math.max(
    0.35,
    safeFinite(extended.telegraphSeconds, isAlpha ? 0.65 : 0.7),
  );
  const xpReward = Math.max(
    1,
    Math.round(
      safeFinite(mechanics.rewardXp, isAlpha ? baseHp * 0.9 : baseHp * 0.5),
    ),
  );
  const resistances = sanitizeResistances(extended.resistances);
  const dropTable = sanitizeDropTable(extended.dropTable);

  // Gameplay hitbox/footprint strictly comes from archetype rules — never art dimensions.
  const footprintRadius =
    ENEMY_ARCHETYPES[baseKind].radius * (isAlpha ? 1.28 : 1);
  const ring = resolveEnemyRing(maxHealth, isAlpha);
  const isRanged = attackRange >= 3.5;

  const blueprint: EnemyConstructBlueprint = {
    accentColor: DEFAULT_ENEMY_COLOR,
    baseKind,
    bodyShape,
    id: ctx.definition.id,
    interactionTraits: isAlpha ? ["enrage-low-hp"] : [],
    movementBehavior: isRanged ? "kite" : "chase",
    name: ctx.definition.name,
    powerSlots: [
      createEnemyPowerSlotFromDraft(
        {
          ...createDefaultSandboxDraft(),
          abilityFamily: isRanged ? "ranged" : "melee",
        },
        isRanged ? "Studio Bolt" : "Studio Strike",
      ),
    ],
    role,
    scale: isAlpha ? 1.25 : 1.0,
    stats: {
      aggroRadius,
      attackCooldownSeconds: isRanged ? 2.1 : 1.9,
      attackDamage,
      attackRange,
      leashRadius: Math.max(aggroRadius + 4, 12),
      maxHealth,
      moveSpeed,
      telegraphSeconds,
      xpReward,
    },
    tagline: ctx.definition.description,
  };

  const customEnemySpawns: CustomEnemySpawn[] = ctx.placements.map(
    (placement) => ({
      blueprint,
      contentDefId: ctx.definition.id,
      dropTable,
      footprintRadius,
      iconUrl,
      id: `content-enemy-${placement.id}`,
      isAlpha,
      point: { x: placement.position.x, y: placement.position.y },
      resistances,
      ring,
      visualSet: ctx.definition.visualSet,
    }),
  );

  return {
    customEnemySpawns,
    metadata: {
      archetypeId: mechanics.archetypeId,
      contentDefId: ctx.definition.id,
      footprintRadius,
      isAlpha,
      placementCount: customEnemySpawns.length,
      role: "enemy",
      xpReward,
    },
  };
};

/**
 * Adapter for `role === "boss"`.
 *
 * Hydrates `CustomBossEncounterSpawn` records carrying `encounterId`, arena
 * center/radius, trigger radius, phase thresholds (evaluated strictly once per
 * phase), health bar name, reward metadata, and `victoryPolicy`
 * (`"encounter-reward" | "region-victory"`). Never hardwires custom bosses to
 * Meadow Golem victory. Art dimensions never alter `footprintRadius`.
 *
 * @param ctx - Hydration context for the approved/published definition
 * @returns Overlay output containing `customBossEncounters` and metadata
 */
export const adaptBoss: ContentRoleAdapterHandler = (
  ctx: ContentRoleAdapterContext,
): ContentRoleAdapterOutput | null => {
  if (
    ctx.definition.role !== "boss" ||
    ctx.definition.mechanics.role !== "boss"
  ) {
    return null;
  }

  const mechanics = ctx.definition.mechanics as BossMechanicsPayload;
  const extended = mechanics as BossMechanicsPayload & {
    dropTable?: unknown;
    resistances?: unknown;
    rewardXp?: unknown;
  };
  const iconUrl = resolveSafeIconUrl(
    ctx.definition.visualSet,
    ctx.renditionsById,
    ctx.backendOrigin,
  );
  const allTags = [...ctx.definition.tags, ...mechanics.displayTags];
  const maxHealth = Math.max(
    1,
    Math.round(safeFinite(mechanics.maxHealth, 320)),
  );
  const moveSpeed = Math.max(
    0.4,
    safeFinite(mechanics.moveSpeedTilesPerSec, 2.2),
  );
  const arenaRadius = Math.max(3, safeFinite(mechanics.arenaRadius, 12));
  const triggerRadius = Math.max(
    2,
    safeFinite(mechanics.triggerRadius, Math.min(11, arenaRadius)),
  );
  const arenaCenter = {
    x: safeFinite(mechanics.arenaCenter.x, 0),
    y: safeFinite(mechanics.arenaCenter.y, 0),
  };
  const victoryPolicy =
    mechanics.victoryPolicy === "region-victory"
      ? "region-victory"
      : "encounter-reward";
  const rewardXp = Math.max(
    1,
    Math.round(
      safeFinite(extended.rewardXp, Math.max(80, Math.round(maxHealth * 0.45))),
    ),
  );
  const dropTable = sanitizeDropTable(extended.dropTable);
  const resistances = sanitizeResistances(extended.resistances);
  const bodyShape = resolveBossShape(ctx.definition.name, allTags);

  const sortedRawPhases = [...mechanics.phases].sort((a, b) => {
    if (a.phaseIndex !== b.phaseIndex) return a.phaseIndex - b.phaseIndex;
    return b.hpThresholdRatio - a.hpThresholdRatio;
  });

  const runtimePhases: CustomBossPhaseRuntime[] =
    sortedRawPhases.length > 0
      ? sortedRawPhases.map((phase, idx) => ({
          abilityIds: [...phase.abilityIds],
          hpThresholdRatio: Math.max(
            0.01,
            Math.min(
              1,
              safeFinite(phase.hpThresholdRatio, idx === 0 ? 1 : 0.5),
            ),
          ),
          id: `${mechanics.encounterId}-phase-${phase.phaseIndex}`,
          name: phase.name || `Phase ${phase.phaseIndex + 1}`,
          phaseIndex: phase.phaseIndex,
          visualSlotOverride: phase.visualSlotOverride,
        }))
      : [
          {
            abilityIds: [],
            hpThresholdRatio: 1,
            id: `${mechanics.encounterId}-phase-0`,
            name: "Phase 1",
            phaseIndex: 0,
          },
        ];

  const mappedPhases: BossPhaseConfig[] = runtimePhases
    .slice(0, 3)
    .map((phase, idx) => {
      const wantsAdds =
        phase.abilityIds.some((id) => id.toLowerCase().includes("summon")) ||
        phase.name.toLowerCase().includes("add");
      return {
        attackSlots: wantsAdds
          ? [
              createBossEnemySignatureSlot("summon-adds"),
              createBossSignatureSlot("shockwave-rings"),
            ]
          : [createBossSignatureSlot("shockwave-rings")],
        movementBehavior: idx === 0 ? "chase" : "flank",
        paceMultiplier: 1 + idx * 0.18,
        title: phase.name,
        transition:
          idx === 0
            ? "roar-shockwave"
            : resolveBossPhaseTransition(phase.name, phase.abilityIds),
        triggerHpPercent:
          idx === 0
            ? 100
            : Math.max(
                15,
                Math.min(95, Math.round(phase.hpThresholdRatio * 100)),
              ),
      };
    });

  const bossConstruct: BossConstructBlueprint = {
    accentColor: DEFAULT_BOSS_COLOR,
    bodyShape,
    bossTraits: ["unstoppable"],
    id: mechanics.encounterId,
    interactionTraits: [],
    name: ctx.definition.name,
    phases: mappedPhases as [BossPhaseConfig, ...BossPhaseConfig[]],
    scale: 1.5,
    stats: {
      aggroRadius: triggerRadius,
      attackCooldownSeconds: 2.0,
      attackDamage: Math.max(10, Math.round(maxHealth * 0.045)),
      attackRange: Math.min(8, Math.max(3.5, arenaRadius * 0.55)),
      attacksBeforeRecovery: 3,
      leashRadius: Math.max(arenaRadius + 4, 16),
      maxHealth,
      moveSpeed,
      recoveryWindowSeconds: 1.8,
      telegraphSeconds: 0.78,
      xpReward: rewardXp,
    },
    subtitle:
      victoryPolicy === "region-victory" ? "Region Boss" : "Encounter Boss",
    tagline: ctx.definition.description,
  };

  // Gameplay hitbox/footprint strictly comes from boss archetype rules — never art dimensions.
  const footprintRadius = ENEMY_ARCHETYPES["meadow-boss"].radius;

  const spawnPoints =
    ctx.placements.length > 0
      ? ctx.placements.map((placement) => ({
          id: `content-boss-${placement.id}`,
          point: { x: placement.position.x, y: placement.position.y },
        }))
      : [
          {
            id: `content-boss-${mechanics.encounterId}`,
            point: { ...arenaCenter },
          },
        ];

  const customBossEncounters: CustomBossEncounterSpawn[] = spawnPoints.map(
    (entry) => ({
      arenaCenter: { ...arenaCenter },
      arenaRadius,
      bossConstruct,
      contentDefId: ctx.definition.id,
      dropTable,
      encounterId: mechanics.encounterId,
      footprintRadius,
      healthBarName: ctx.definition.name,
      iconUrl,
      id: entry.id,
      phases: runtimePhases.map((phase) => ({
        ...phase,
        abilityIds: [...phase.abilityIds],
      })),
      point: entry.point,
      rewardId: mechanics.rewardId,
      rewardXp,
      ring: 3,
      triggerRadius,
      victoryPolicy,
      visualSet: ctx.definition.visualSet,
    }),
  );

  return {
    customBossEncounters,
    metadata: {
      arenaRadius,
      contentDefId: ctx.definition.id,
      encounterId: mechanics.encounterId,
      footprintRadius,
      phaseCount: runtimePhases.length,
      resistances,
      rewardId: mechanics.rewardId,
      rewardXp,
      role: "boss",
      triggerRadius,
      victoryPolicy,
    },
  };
};

/** Complete map of Lane G role adapters indexed by `ContentRoleKind`. */
export const ENCOUNTER_ADAPTERS: Partial<
  Record<ContentRoleKind, ContentRoleAdapterHandler>
> = {
  boss: adaptBoss,
  enemy: adaptEnemy,
};

/**
 * Registers all Lane G encounter adapters (`enemy`, `boss`) onto a
 * `ContentRoleAdapterRegistry`.
 * @param registry - Target adapter registry
 */
export function registerEncounterAdapters(
  registry: ContentRoleAdapterRegistry,
): void {
  for (const [role, handler] of Object.entries(ENCOUNTER_ADAPTERS)) {
    if (handler) {
      registry.register(role as ContentRoleKind, handler);
    }
  }
}
