import type {
  AssetRenditionRecord,
  CompanionMechanicsPayload,
  ContentRoleKind,
  EvolutionMechanicsPayload,
  ItemMechanicsPayload,
  PassiveMechanicsPayload,
  PlayerSkinMechanicsPayload,
  PowerRecipe,
  VisualSetDefinition,
} from "@resync-game-framework/api";
import type { AffinityPath, ItemRarity } from "../../../data/regionContent";
import { resolveMediaUrl } from "../../../views/canvas/visualSetResolver";
import { AURA_CATALOG, type AuraCatalogId } from "../../auras";
import type { CompanionArchetypeId } from "../../companions";
import type {
  CustomCompanionSpawn,
  CustomEvolutionChoice,
  CustomPassiveGrant,
  CustomPassiveStatBonuses,
  GameplayAbilityUnlockPickup,
  WorldBoostPickup,
} from "../../gameplayLoop";
import { PASSIVE_CATALOG, type PassiveDefinition } from "../../passives";
import type {
  ContentRoleAdapterContext,
  ContentRoleAdapterHandler,
  ContentRoleAdapterOutput,
  ContentRoleAdapterRegistry,
} from "../releaseRuntime";

const DEFAULT_FALLBACK_COLOR = "#eab308";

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
 * Reads a positive finite numeric bonus from a record across common alias keys.
 */
function readStatBonus(
  record: Readonly<Record<string, number>> | undefined,
  keys: readonly string[],
): number {
  if (!record) return 0;
  for (const key of keys) {
    const val = record[key];
    if (typeof val === "number" && Number.isFinite(val)) {
      return val;
    }
  }
  return 0;
}

/**
 * Parses an unlock level integer from a free-text requirement (e.g. `"Level 3"`).
 */
function parseUnlockLevel(
  unlockRequirement: string | undefined,
  tier: number,
): number {
  if (unlockRequirement) {
    const match = /\blevel\s*(\d+)/i.exec(unlockRequirement);
    if (match?.[1]) {
      const parsed = Number.parseInt(match[1], 10);
      if (Number.isFinite(parsed) && parsed >= 1) {
        return parsed;
      }
    }
  }
  return Math.max(1, Math.floor(tier || 1));
}

/**
 * Parses parent evolution affinity branch from a `targetId` string.
 */
function parseParentBranch(targetId: string): AffinityPath | "any" {
  const normalized = targetId.trim().toLowerCase();
  if (
    normalized === "ember" ||
    normalized === "frost" ||
    normalized === "verdant"
  ) {
    return normalized;
  }
  return "any";
}

/**
 * Formats a concise stat summary tag for custom item pickups.
 */
function formatItemShortTag(
  attackBonus: number,
  maxHealthBonus: number,
  moveSpeedBonus: number,
  itemKind: ItemMechanicsPayload["itemKind"],
): string {
  const parts: string[] = [];
  if (attackBonus !== 0)
    parts.push(`${attackBonus > 0 ? "+" : ""}${attackBonus} ATK`);
  if (maxHealthBonus !== 0)
    parts.push(`${maxHealthBonus > 0 ? "+" : ""}${maxHealthBonus} HP`);
  if (moveSpeedBonus !== 0)
    parts.push(`${moveSpeedBonus > 0 ? "+" : ""}${moveSpeedBonus} SPD`);
  return parts.length > 0 ? parts.join(" · ") : itemKind.toUpperCase();
}

/**
 * Maps a content studio rarity tier onto the runtime `ItemRarity` union.
 */
function mapItemRarity(rarity: ItemMechanicsPayload["rarity"]): ItemRarity {
  return rarity === "epic" || rarity === "legendary" ? "relic" : "rare";
}

/**
 * Maps a passive `PowerRecipe` onto an existing `AuraCatalogId` when it delivers an aura.
 */
function resolveAuraIdFromRecipe(
  recipe: PowerRecipe | undefined,
): AuraCatalogId | undefined {
  if (recipe?.delivery !== "aura") return undefined;
  const text = [
    recipe.id,
    recipe.name,
    ...recipe.tags,
    ...recipe.nodes.map((node) => node.featureId),
  ]
    .join(" ")
    .toLowerCase();

  if (text.includes("frost") || text.includes("chill"))
    return "frost-veil-aura";
  if (
    text.includes("ember") ||
    text.includes("burn") ||
    text.includes("fire")
  ) {
    return "ember-halo-aura";
  }
  if (
    text.includes("poison") ||
    text.includes("venom") ||
    text.includes("toxic")
  ) {
    return "toxic-cloud-aura";
  }
  if (
    text.includes("heal") ||
    text.includes("sanctuary") ||
    text.includes("mend")
  ) {
    return "sanctuary-aura";
  }
  if (
    text.includes("stun") ||
    text.includes("spark") ||
    text.includes("shock")
  ) {
    return "static-field-aura";
  }
  if (
    text.includes("speed") ||
    text.includes("haste") ||
    text.includes("tempo")
  ) {
    return "tempo-aura";
  }
  if (text.includes("deflect") || text.includes("shield"))
    return "deflect-aura";
  if (text.includes("drain") || text.includes("leech"))
    return "drain-tether-aura";
  if (text.includes("pull") || text.includes("gravity"))
    return "pull-field-aura";
  if (text.includes("repuls") || text.includes("knock"))
    return "repulsion-aura";
  if (text.includes("pack") || text.includes("banner"))
    return "pack-banner-aura";
  if (text.includes("frost-veil-aura" in AURA_CATALOG ? "frost" : "")) {
    return "frost-veil-aura";
  }
  return "ember-halo-aura";
}

/**
 * Extracts a finite duration in seconds from a recipe's nodes, if authored.
 */
function resolveRecipeDurationSeconds(
  recipe: PowerRecipe | undefined,
): number | undefined {
  if (!recipe) return undefined;
  for (const node of recipe.nodes) {
    if (
      node.duration?.kind === "seconds" &&
      typeof node.duration.seconds === "number" &&
      Number.isFinite(node.duration.seconds) &&
      node.duration.seconds > 0
    ) {
      return node.duration.seconds;
    }
  }
  return undefined;
}

/**
 * Extracts optional flat stat bonuses from a passive recipe's node params.
 */
function resolvePassiveStatBonuses(
  recipe: PowerRecipe | undefined,
): CustomPassiveStatBonuses | undefined {
  if (!recipe) return undefined;
  let attackBonus = 0;
  let defenseBonus = 0;
  let maxHealthBonus = 0;
  let moveSpeedBonus = 0;
  for (const node of recipe.nodes) {
    const params = node.params as Record<string, unknown> | undefined;
    if (!params) continue;
    attackBonus += safeFinite(params.attackBonus ?? params.attack, 0);
    defenseBonus += safeFinite(params.defenseBonus ?? params.defense, 0);
    maxHealthBonus += safeFinite(params.maxHealthBonus ?? params.maxHealth, 0);
    moveSpeedBonus += safeFinite(params.moveSpeedBonus ?? params.moveSpeed, 0);
  }
  if (
    attackBonus === 0 &&
    defenseBonus === 0 &&
    maxHealthBonus === 0 &&
    moveSpeedBonus === 0
  ) {
    return undefined;
  }
  return { attackBonus, defenseBonus, maxHealthBonus, moveSpeedBonus };
}

/**
 * Maps a passive `PowerRecipe` onto a concrete `PassiveDefinition` when applicable.
 */
function resolvePassiveDefinition(
  id: string,
  name: string,
  description: string,
  recipe: PowerRecipe | undefined,
): PassiveDefinition | undefined {
  if (!recipe) return undefined;
  const text = [
    recipe.name,
    ...recipe.tags,
    ...recipe.nodes.map((n) => n.featureId),
  ]
    .join(" ")
    .toLowerCase();
  if (text.includes("crit-damage")) {
    return { ...PASSIVE_CATALOG["warm-stone"], description, id, name };
  }
  if (text.includes("crit")) {
    return { ...PASSIVE_CATALOG["keen-edge"], description, id, name };
  }
  if (text.includes("lifesteal") || text.includes("leech")) {
    return { ...PASSIVE_CATALOG["blood-clemency"], description, id, name };
  }
  if (text.includes("evasion") || text.includes("dodge")) {
    return { ...PASSIVE_CATALOG["greater-evasion"], description, id, name };
  }
  if (text.includes("chill") || text.includes("frost")) {
    return { ...PASSIVE_CATALOG["bleak-shatter"], description, id, name };
  }
  return undefined;
}

/**
 * Picks the closest built-in companion archetype ID for an authored companion.
 */
function resolveCompanionArchetypeId(
  mechanics: CompanionMechanicsPayload,
  tags: readonly string[],
): CompanionArchetypeId {
  const isRanged = mechanics.attackRangeTiles >= 3.5;
  const text = [...tags, ...mechanics.displayTags].join(" ").toLowerCase();
  if (isRanged) {
    if (text.includes("frost") || text.includes("ice")) return "frost-owl";
    if (
      text.includes("heal") ||
      text.includes("moss") ||
      text.includes("verdant")
    ) {
      return "moss-mender";
    }
    return "ember-wisp";
  }
  if (
    text.includes("tank") ||
    text.includes("golem") ||
    mechanics.maxHealth >= 130
  ) {
    return "stone-golem";
  }
  return "meadow-pup";
}

/**
 * Extracts custom companion attack damage from an optional recipe, defaulting
 * deterministically from `maxHealth` and combat role.
 */
function resolveCompanionDamage(mechanics: CompanionMechanicsPayload): number {
  const recipe = mechanics.recipe;
  if (recipe) {
    for (const node of recipe.nodes) {
      const params = node.params as Record<string, unknown> | undefined;
      const dmg = params?.damage ?? params?.attackDamage;
      if (typeof dmg === "number" && Number.isFinite(dmg) && dmg > 0) {
        return Math.round(dmg);
      }
    }
  }
  return Math.max(6, Math.round(mechanics.maxHealth * 0.16));
}

/**
 * Adapter for `role === "player-skin"`.
 * Strictly art-only: attaches `playerVisualSet` with zero stat mutation.
 * @param ctx - Hydration context for the approved/published definition
 * @returns Overlay output containing only `playerVisualSet` and metadata
 */
export const adaptPlayerSkin: ContentRoleAdapterHandler = (
  ctx: ContentRoleAdapterContext,
): ContentRoleAdapterOutput | null => {
  if (
    ctx.definition.role !== "player-skin" ||
    ctx.definition.mechanics.role !== "player-skin"
  ) {
    return null;
  }
  const mechanics = ctx.definition.mechanics as PlayerSkinMechanicsPayload;
  const iconUrl = resolveSafeIconUrl(
    ctx.definition.visualSet,
    ctx.renditionsById,
    ctx.backendOrigin,
  );
  return {
    metadata: {
      accentColor: mechanics.accentColor,
      contentDefId: ctx.definition.id,
      iconUrl,
      role: "player-skin",
      skinOnly: true,
      targetCharacterId: mechanics.targetCharacterId ?? "wanderer",
    },
    playerVisualSet: ctx.definition.visualSet,
  };
};

/**
 * Adapter for `role === "evolution"`.
 * Registers a `CustomEvolutionChoice` with parent branch, unlock level, stat
 * multipliers, affinity label, and `visualSet`, plus optional altar placements.
 * @param ctx - Hydration context for the approved/published definition
 * @returns Overlay output containing `customEvolutions` and optional `boostPickups`
 */
export const adaptEvolution: ContentRoleAdapterHandler = (
  ctx: ContentRoleAdapterContext,
): ContentRoleAdapterOutput | null => {
  if (
    ctx.definition.role !== "evolution" ||
    ctx.definition.mechanics.role !== "evolution"
  ) {
    return null;
  }
  const mechanics = ctx.definition.mechanics as EvolutionMechanicsPayload;
  const iconUrl = resolveSafeIconUrl(
    ctx.definition.visualSet,
    ctx.renditionsById,
    ctx.backendOrigin,
  );
  const accentColor =
    mechanics.recipe?.presentation.accentColor ?? DEFAULT_FALLBACK_COLOR;
  const statMultipliers: Record<string, number> = {};
  if (mechanics.statMultipliers) {
    for (const [key, value] of Object.entries(mechanics.statMultipliers)) {
      if (typeof value === "number" && Number.isFinite(value) && value > 0) {
        statMultipliers[key] = value;
      }
    }
  }
  const choice: CustomEvolutionChoice = {
    accentColor,
    affinityLabel:
      mechanics.displayTags[0] ?? mechanics.targetId ?? ctx.definition.name,
    branchId: ctx.definition.slug || ctx.definition.id,
    contentDefId: ctx.definition.id,
    description: ctx.definition.description,
    iconUrl,
    name: ctx.definition.name,
    parentBranch: parseParentBranch(mechanics.targetId),
    statMultipliers,
    tier: Math.max(1, Math.floor(mechanics.tier || 1)),
    unlockLevel: parseUnlockLevel(mechanics.unlockRequirement, mechanics.tier),
    visualSet: ctx.definition.visualSet,
  };

  const boostPickups: WorldBoostPickup[] = ctx.placements.map((placement) => ({
    boost: {
      color: accentColor,
      description: ctx.definition.description,
      id: `custom-evo-${ctx.definition.id}`,
      kind: "evolution",
      name: ctx.definition.name,
      shortTag: `${choice.affinityLabel} · Lv.${choice.unlockLevel}`,
    },
    contentDefId: ctx.definition.id,
    iconUrl,
    id: `content-evolution-${placement.id}`,
    point: { x: placement.position.x, y: placement.position.y },
    visualSet: ctx.definition.visualSet,
  }));

  return {
    boostPickups,
    customEvolutions: [choice],
    metadata: {
      branchId: choice.branchId,
      contentDefId: ctx.definition.id,
      parentBranch: choice.parentBranch,
      role: "evolution",
      unlockLevel: choice.unlockLevel,
    },
  };
};

/**
 * Adapter for `role === "passive"`.
 * Registers a `CustomPassiveGrant` and spawns real pickup pedestals for any
 * enabled placements so passives/auras are granted through gameplay pickup.
 * @param ctx - Hydration context for the approved/published definition
 * @returns Overlay output containing `customPassives` and optional `itemPickups`
 */
export const adaptPassive: ContentRoleAdapterHandler = (
  ctx: ContentRoleAdapterContext,
): ContentRoleAdapterOutput | null => {
  if (
    ctx.definition.role !== "passive" ||
    ctx.definition.mechanics.role !== "passive"
  ) {
    return null;
  }
  const mechanics = ctx.definition.mechanics as PassiveMechanicsPayload;
  const iconUrl = resolveSafeIconUrl(
    ctx.definition.visualSet,
    ctx.renditionsById,
    ctx.backendOrigin,
  );
  const color = mechanics.recipe?.presentation.accentColor ?? "#38bdf8";
  const auraId =
    mechanics.mode === "new"
      ? resolveAuraIdFromRecipe(mechanics.recipe)
      : undefined;
  const durationSeconds =
    mechanics.mode === "new"
      ? resolveRecipeDurationSeconds(mechanics.recipe)
      : undefined;
  const statBonuses =
    mechanics.mode === "new"
      ? resolvePassiveStatBonuses(mechanics.recipe)
      : undefined;
  const passive =
    mechanics.mode === "new"
      ? resolvePassiveDefinition(
          `passive-${ctx.definition.id}`,
          ctx.definition.name,
          ctx.definition.description,
          mechanics.recipe,
        )
      : undefined;

  const grant: CustomPassiveGrant = {
    auraId,
    contentDefId: ctx.definition.id,
    durationSeconds,
    iconUrl,
    id: ctx.definition.id,
    maxStacks: 1,
    mode: mechanics.mode,
    name: ctx.definition.name,
    passive,
    statBonuses,
    targetId: mechanics.targetId,
    visualSet: ctx.definition.visualSet,
  };

  const itemPickups: GameplayAbilityUnlockPickup[] =
    mechanics.mode === "reskin"
      ? []
      : ctx.placements.map((placement) => ({
          contentDefId: ctx.definition.id,
          customPassive: grant,
          hidden: false,
          iconUrl,
          id: `content-passive-${placement.id}`,
          item: {
            attackBonus: 0,
            color,
            contentDefId: ctx.definition.id,
            description: ctx.definition.description,
            flavor: "Passive aura etched in The Wanderers Art Studio.",
            iconUrl,
            id: `passive-token-${ctx.definition.id}`,
            maxHealthBonus: 0,
            moveSpeedBonus: 0,
            name: ctx.definition.name,
            rarity: "rare",
            shortTag: ctx.definition.name.slice(0, 10),
          },
          point: { x: placement.position.x, y: placement.position.y },
          visualSet: ctx.definition.visualSet,
        }));

  return {
    customPassives: [grant],
    itemPickups,
    metadata: {
      auraId,
      contentDefId: ctx.definition.id,
      durationSeconds,
      mode: mechanics.mode,
      role: "passive",
    },
  };
};

/**
 * Adapter for `role === "item"`.
 * Spawns real `WorldItemPickup` pedestals carrying `visualSet`, `iconUrl`,
 * stack caps, rarity, and sanitized stat bonuses.
 * @param ctx - Hydration context for the approved/published definition
 * @returns Overlay output containing `itemPickups` and metadata
 */
export const adaptItem: ContentRoleAdapterHandler = (
  ctx: ContentRoleAdapterContext,
): ContentRoleAdapterOutput | null => {
  if (
    ctx.definition.role !== "item" ||
    ctx.definition.mechanics.role !== "item"
  ) {
    return null;
  }
  const mechanics = ctx.definition.mechanics as ItemMechanicsPayload;
  const iconUrl = resolveSafeIconUrl(
    ctx.definition.visualSet,
    ctx.renditionsById,
    ctx.backendOrigin,
  );
  const attackBonus = Math.round(
    readStatBonus(mechanics.statBonuses, [
      "attack",
      "attackBonus",
      "attackDamage",
    ]),
  );
  const maxHealthBonus = Math.round(
    readStatBonus(mechanics.statBonuses, [
      "maxHealth",
      "maxHealthBonus",
      "health",
    ]),
  );
  const moveSpeedBonus = readStatBonus(mechanics.statBonuses, [
    "moveSpeed",
    "moveSpeedBonus",
    "speed",
  ]);
  const maxStacks = Math.max(1, Math.floor(safeFinite(mechanics.maxStacks, 1)));
  const color = mechanics.recipe?.presentation.accentColor ?? "#f59e0b";
  const shortTag = formatItemShortTag(
    attackBonus,
    maxHealthBonus,
    moveSpeedBonus,
    mechanics.itemKind,
  );
  const rarity = mapItemRarity(mechanics.rarity);

  const itemPickups: GameplayAbilityUnlockPickup[] = ctx.placements.map(
    (placement) => ({
      contentDefId: ctx.definition.id,
      hidden: false,
      iconUrl,
      id: `content-item-${placement.id}`,
      item: {
        attackBonus,
        color,
        contentDefId: ctx.definition.id,
        description: ctx.definition.description,
        flavor: `Crafted ${mechanics.itemKind} from The Wanderers Art Studio.`,
        iconUrl,
        id: ctx.definition.id,
        itemKind: mechanics.itemKind,
        maxHealthBonus,
        maxStacks,
        moveSpeedBonus,
        name: ctx.definition.name,
        persistOnDeath: false,
        rarity,
        shortTag,
      },
      itemKind: mechanics.itemKind,
      maxStacks,
      point: { x: placement.position.x, y: placement.position.y },
      visualSet: ctx.definition.visualSet,
    }),
  );

  return {
    itemPickups,
    metadata: {
      attackBonus,
      contentDefId: ctx.definition.id,
      itemKind: mechanics.itemKind,
      maxHealthBonus,
      maxStacks,
      moveSpeedBonus,
      role: "item",
    },
  };
};

/**
 * Adapter for `role === "companion"`.
 * Hydrates `CustomCompanionSpawn` descriptors preserving `visualSet`, role,
 * damage, range, health, speed, follow distance, and optional finite lifespan.
 * @param ctx - Hydration context for the approved/published definition
 * @returns Overlay output containing `customCompanionSpawns` and metadata
 */
export const adaptCompanion: ContentRoleAdapterHandler = (
  ctx: ContentRoleAdapterContext,
): ContentRoleAdapterOutput | null => {
  if (
    ctx.definition.role !== "companion" ||
    ctx.definition.mechanics.role !== "companion"
  ) {
    return null;
  }
  const mechanics = ctx.definition.mechanics as CompanionMechanicsPayload;
  const iconUrl = resolveSafeIconUrl(
    ctx.definition.visualSet,
    ctx.renditionsById,
    ctx.backendOrigin,
  );
  const archetypeId = resolveCompanionArchetypeId(
    mechanics,
    ctx.definition.tags,
  );
  const combatRole = mechanics.attackRangeTiles >= 3.5 ? "ranged" : "melee";
  const attackDamage = resolveCompanionDamage(mechanics);
  const lifetimeSeconds = resolveRecipeDurationSeconds(mechanics.recipe);
  const color = mechanics.recipe?.presentation.accentColor ?? "#f59e0b";

  const basePoints =
    ctx.placements.length > 0
      ? ctx.placements.map((placement) => ({
          id: `content-companion-${placement.id}`,
          point: { x: placement.position.x, y: placement.position.y },
        }))
      : [
          {
            id: `content-companion-${ctx.definition.id}`,
            point: { x: 1.5, y: 0 },
          },
        ];

  const customCompanionSpawns: CustomCompanionSpawn[] = basePoints.map(
    (entry) => ({
      archetypeId,
      attackDamage,
      attackRange: Math.max(0.8, safeFinite(mechanics.attackRangeTiles, 2.0)),
      color,
      combatRole,
      contentDefId: ctx.definition.id,
      followDistance:
        mechanics.followDistanceTiles !== undefined
          ? Math.max(0.5, safeFinite(mechanics.followDistanceTiles, 2.0))
          : undefined,
      iconUrl,
      id: entry.id,
      lifetimeSeconds,
      maxHealth: Math.max(1, Math.round(safeFinite(mechanics.maxHealth, 60))),
      moveSpeed: Math.max(0.5, safeFinite(mechanics.moveSpeedTilesPerSec, 4.2)),
      name: ctx.definition.name,
      point: entry.point,
      visualSet: ctx.definition.visualSet,
    }),
  );

  return {
    customCompanionSpawns,
    metadata: {
      archetypeId,
      attackDamage,
      combatRole,
      contentDefId: ctx.definition.id,
      lifetimeSeconds,
      role: "companion",
    },
  };
};

/** Complete map of Lane F role adapters indexed by `ContentRoleKind`. */
export const PLAYER_AND_LOOT_ADAPTERS: Partial<
  Record<ContentRoleKind, ContentRoleAdapterHandler>
> = {
  companion: adaptCompanion,
  evolution: adaptEvolution,
  item: adaptItem,
  passive: adaptPassive,
  "player-skin": adaptPlayerSkin,
};

/**
 * Registers all Lane F role adapters (`player-skin`, `evolution`, `passive`,
 * `item`, `companion`) onto a `ContentRoleAdapterRegistry`.
 * @param registry - Target adapter registry
 */
export function registerPlayerAndLootAdapters(
  registry: ContentRoleAdapterRegistry,
): void {
  for (const [role, handler] of Object.entries(PLAYER_AND_LOOT_ADAPTERS)) {
    if (handler) {
      registry.register(role as ContentRoleKind, handler);
    }
  }
}
