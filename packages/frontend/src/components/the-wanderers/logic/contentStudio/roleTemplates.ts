import {
  type ContentDefinitionRecord,
  type ContentMechanicsPayload,
  type ContentPlacementRecord,
  type ContentRoleKind,
  POWER_RECIPE_SCHEMA_VERSION,
  type PowerEffectNode,
  type PowerRecipe,
  type VisualDrawLayer,
  type VisualFacing,
  type VisualNormalizedPoint,
  type VisualSetDefinition,
  WANDERERS_CONTENT_COMPATIBILITY_VERSION,
  WANDERERS_CONTENT_SCHEMA_VERSION,
  type WanderersPoint,
} from "@resync-game-framework/api";
import type { ActiveAbilityDefinition } from "../abilities";
import {
  type BalanceVerdict,
  scoreAbilityBudget,
  scoreItemBudget,
} from "../balanceCalculator";
import { buildAbilityDefinitionFromRecipe } from "../powerLab/simulationAdapter";

/** Canonical region anchor coordinates verified walkable in `generateSketchWorld()`. */
export interface RegionAnchorSpec {
  id: string;
  label: string;
  position: WanderersPoint;
}

/** Curated walkable region anchors for authoring placements and intent proposals. */
export const KNOWN_REGION_ANCHORS: readonly RegionAnchorSpec[] = [
  { id: "ripple-pond", label: "Ripple Pond", position: { x: 14, y: 7 } },
  {
    id: "origin-clearing",
    label: "Origin Clearing",
    position: { x: 2.5, y: 0 },
  },
  {
    id: "sketchwood-grove",
    label: "Sketchwood Grove",
    position: { x: -11, y: 8 },
  },
  {
    id: "inkstone-ruins",
    label: "Inkstone Ruins",
    position: { x: -11, y: -8 },
  },
  { id: "sunlit-meadow", label: "Sunlit Meadow", position: { x: 11, y: -7 } },
  {
    id: "disposable-local",
    label: "Disposable Local Test Spot",
    position: { x: 2.2, y: 0 },
  },
];

/** Fields an artist can lock so regenerating a proposal preserves their overrides. */
export type ProposalLockableField =
  | "cooldownSeconds"
  | "description"
  | "manaCost"
  | "name"
  | "regionId"
  | "role"
  | "visualSet";

/** Descriptive preset metadata for one `ContentRoleKind`. */
export interface RoleTemplateSpec {
  defaultColor: string;
  defaultLayer: VisualDrawLayer;
  defaultPivot: VisualNormalizedPoint;
  defaultRegionId: string;
  defaultScale: number;
  description: string;
  label: string;
  recommendedSlots: readonly string[];
  role: ContentRoleKind;
}

/** Complete deterministic template specs covering all 11 supported content roles. */
export const ROLE_TEMPLATES: Record<ContentRoleKind, RoleTemplateSpec> = {
  ability: {
    defaultColor: "#6e9f5e",
    defaultLayer: "projectile",
    defaultPivot: { x: 0.5, y: 0.5 },
    defaultRegionId: "ripple-pond",
    defaultScale: 0.95,
    description:
      "Castable hotbar ability powered by a real catalog PowerRecipe with world pedestal acquisition.",
    label: "Active Ability",
    recommendedSlots: ["flight", "idle"],
    role: "ability",
  },
  boss: {
    defaultColor: "#b91c1c",
    defaultLayer: "actor",
    defaultPivot: { x: 0.5, y: 0.95 },
    defaultRegionId: "sunlit-meadow",
    defaultScale: 2.2,
    description:
      "Multi-phase arena boss encounter with health-gated phase transitions.",
    label: "Boss Encounter",
    recommendedSlots: ["idle", "attack", "death"],
    role: "boss",
  },
  companion: {
    defaultColor: "#f59e0b",
    defaultLayer: "actor",
    defaultPivot: { x: 0.5, y: 0.92 },
    defaultRegionId: "origin-clearing",
    defaultScale: 0.9,
    description:
      "Allied companion that follows the player and attacks nearby foes.",
    label: "Companion",
    recommendedSlots: ["idle", "walk", "attack"],
    role: "companion",
  },
  enemy: {
    defaultColor: "#7c3aed",
    defaultLayer: "actor",
    defaultPivot: { x: 0.5, y: 0.95 },
    defaultRegionId: "sketchwood-grove",
    defaultScale: 1.05,
    description:
      "Standard or alpha enemy archetype with patrol, aggro, and attack stats.",
    label: "Enemy",
    recommendedSlots: ["idle", "walk", "attack", "death"],
    role: "enemy",
  },
  evolution: {
    defaultColor: "#22c55e",
    defaultLayer: "actor",
    defaultPivot: { x: 0.5, y: 0.95 },
    defaultRegionId: "origin-clearing",
    defaultScale: 1.15,
    description: "Character or ability evolution tier with stat multipliers.",
    label: "Evolution",
    recommendedSlots: ["idle", "aura"],
    role: "evolution",
  },
  item: {
    defaultColor: "#eab308",
    defaultLayer: "ground-vfx",
    defaultPivot: { x: 0.5, y: 0.85 },
    defaultRegionId: "inkstone-ruins",
    defaultScale: 0.85,
    description: "Collectible consumable, relic, equipment, or quest item.",
    label: "Item / Relic",
    recommendedSlots: ["idle", "icon"],
    role: "item",
  },
  passive: {
    defaultColor: "#38bdf8",
    defaultLayer: "overlay-vfx",
    defaultPivot: { x: 0.5, y: 0.5 },
    defaultRegionId: "origin-clearing",
    defaultScale: 0.9,
    description: "Triggered passive trait or aura backed by a catalog recipe.",
    label: "Passive / Aura",
    recommendedSlots: ["idle", "icon"],
    role: "passive",
  },
  "player-skin": {
    defaultColor: "#f472b6",
    defaultLayer: "actor",
    defaultPivot: { x: 0.5, y: 1.0 },
    defaultRegionId: "origin-clearing",
    defaultScale: 1.0,
    description:
      "Visual-only character skin override with zero combat changes.",
    label: "Player Skin",
    recommendedSlots: ["idle", "walk"],
    role: "player-skin",
  },
  prop: {
    defaultColor: "#9f7a4d",
    defaultLayer: "actor",
    defaultPivot: { x: 0.5, y: 1.0 },
    defaultRegionId: "sketchwood-grove",
    defaultScale: 1.2,
    description: "Decorative or collidable world prop placed in a region.",
    label: "World Prop",
    recommendedSlots: ["idle"],
    role: "prop",
  },
  "standalone-media": {
    defaultColor: "#64748b",
    defaultLayer: "hud-icon",
    defaultPivot: { x: 0.5, y: 0.5 },
    defaultRegionId: "origin-clearing",
    defaultScale: 1.0,
    description: "Non-combat illustration, lore card, stamp, or HUD artwork.",
    label: "Standalone Media",
    recommendedSlots: ["idle"],
    role: "standalone-media",
  },
  "terrain-layer": {
    defaultColor: "#84a98c",
    defaultLayer: "terrain-bg",
    defaultPivot: { x: 0.5, y: 0.5 },
    defaultRegionId: "ripple-pond",
    defaultScale: 2.0,
    description: "Background or foreground terrain tile/overlay layer.",
    label: "Terrain Layer",
    recommendedSlots: ["idle"],
    role: "terrain-layer",
  },
};

/** Ordered list of all 11 supported role template specs. */
export const ALL_ROLE_TEMPLATE_SPECS: readonly RoleTemplateSpec[] =
  Object.values(ROLE_TEMPLATES);

/** Player-friendly balance summary reusing `balanceCalculator.ts`. */
export interface IntentBalanceSummary {
  headline: string;
  metrics: {
    cooldownSeconds?: number;
    dpsPerMana?: number;
    effectiveDps?: number;
    manaCost?: number;
    powerScore: number;
  };
  verdict: BalanceVerdict | "cosmetic";
}

/** Options for constructing a role template definition. */
export interface RoleTemplateBuildOptions {
  allowMirrorX?: boolean;
  color?: string;
  cooldownSeconds?: number;
  description?: string;
  facing?: VisualFacing;
  frameHeight?: number;
  frameWidth?: number;
  id?: string;
  manaCost?: number;
  name?: string;
  nowIso?: string;
  pivot?: VisualNormalizedPoint;
  renditionId?: string;
  scale?: number;
  sourceAssetId?: string;
  tags?: readonly string[];
}

/** Options accepted by `parseArtistIntentToProposal`. */
export interface ParseArtistIntentOptions {
  allowMirrorX?: boolean;
  facing?: VisualFacing;
  frameHeight?: number;
  frameWidth?: number;
  id?: string;
  lockedFields?: readonly ProposalLockableField[];
  nowIso?: string;
  pivot?: VisualNormalizedPoint;
  previousDraft?: ContentDefinitionRecord | null;
  previousPlacement?: ContentPlacementRecord | null;
  renditionId?: string;
  role?: ContentRoleKind;
  scale?: number;
  sourceAssetId?: string;
}

/** Structured deterministic proposal returned by `parseArtistIntentToProposal`. */
export interface ArtistIntentProposal {
  assumptions: string[];
  balanceSummary: IntentBalanceSummary;
  definition: ContentDefinitionRecord;
  lockedFieldsApplied: ProposalLockableField[];
  missingInputs: string[];
  placement: ContentPlacementRecord;
  unsupportedRequests: string[];
}

const DEFAULT_TIMESTAMP = "2026-01-15T12:00:00.000Z";
const DEFAULT_FRAME_SIZE = 256;

const UNSUPPORTED_REQUEST_PATTERNS: ReadonlyArray<{
  label: string;
  pattern: RegExp;
}> = [
  {
    label:
      "Custom voice acting or cutscene video generation is not yet supported.",
    pattern:
      /\b(voice\s*acting|voiced\s*cutscene|full\s*motion\s*video|fmv)\b/i,
  },
  {
    label:
      "Cross-server trading, auctions, or real-money economies are unsupported.",
    pattern:
      /\b(real\s*money|auction\s*house|marketplace|crypto|nft|microtransaction)\b/i,
  },
  {
    label:
      "Destructive permanent terrain sculpting across player saves is unsupported.",
    pattern:
      /\b(permanently\s*destroy\s*terrain|terraform\s*world|carve\s*tunnel)\b/i,
  },
  {
    label:
      "Large multi-party MMO raids or persistent matchmaking are unsupported.",
    pattern: /\b(mmo|100-player|raid\s*finder|matchmaking\s*server)\b/i,
  },
  {
    label:
      "Arbitrary custom scripts or engine code injection are forbidden for safety.",
    pattern:
      /\b(execute\s*javascript|<script|custom\s*shader\s*code|arbitrary\s*code)\b/i,
  },
];

/**
 * Converts a display name into a safe lowercase URL/content slug.
 * @param name - Human-readable content title
 * @returns Hyphenated lowercase slug defaulting to `"custom-content"`
 */
export function slugifyContentName(name: string): string {
  const cleaned = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return cleaned.length > 0 ? cleaned.slice(0, 48) : "custom-content";
}

/**
 * Resolves a region anchor spec by id, falling back to Ripple Pond.
 * @param regionId - Region identifier
 * @returns Matching `RegionAnchorSpec`
 */
export function getRegionAnchor(regionId: string): RegionAnchorSpec {
  const found = KNOWN_REGION_ANCHORS.find((entry) => entry.id === regionId);
  return (
    found ?? {
      id: "ripple-pond",
      label: "Ripple Pond",
      position: { x: 14, y: 7 },
    }
  );
}

/**
 * Builds a validated default `VisualSetDefinition` tailored to a content role.
 * Never embeds base64 or `data:` URLs.
 * @param role - Target `ContentRoleKind`
 * @param options - Optional rendition, pivot, scale, facing, and frame metadata
 * @returns Renderer-neutral `VisualSetDefinition`
 */
export function buildDefaultVisualSetForRole(
  role: ContentRoleKind,
  options: RoleTemplateBuildOptions = {},
): VisualSetDefinition {
  const spec = ROLE_TEMPLATES[role];
  const slug = slugifyContentName(options.name ?? spec.label);
  const renditionId = options.renditionId?.trim() || `rnd-${slug}-cutout-001`;
  const frameW = Math.max(
    1,
    Math.floor(options.frameWidth ?? DEFAULT_FRAME_SIZE),
  );
  const frameH = Math.max(
    1,
    Math.floor(options.frameHeight ?? DEFAULT_FRAME_SIZE),
  );
  const pivot = options.pivot ?? spec.defaultPivot;
  const facing: VisualFacing = options.facing ?? "right";
  const allowMirrorX = options.allowMirrorX ?? true;
  const scale =
    options.scale !== undefined && options.scale > 0
      ? options.scale
      : spec.defaultScale;

  const baseSlot = {
    allowMirrorX,
    facing,
    frames: [{ durationMs: 140, height: frameH, width: frameW, x: 0, y: 0 }],
    layer: spec.defaultLayer,
    loop: true,
    opacity: 1,
    pivot: { x: clamp01(pivot.x), y: clamp01(pivot.y) },
    renditionId,
    scale,
    sockets: {
      center: { x: 0.5, y: 0.5 },
      feet: { x: 0.5, y: 1.0 },
      impact: { x: 0.5, y: 0.5 },
    },
  };

  const slots = spec.recommendedSlots.map((slotId) => ({
    ...baseSlot,
    allowMirrorX: slotId === "icon" ? false : allowMirrorX,
    clipName: slotId,
    layer: slotId === "icon" ? ("hud-icon" as const) : spec.defaultLayer,
    slotId,
  }));

  return {
    allowMirrorX,
    compatibilityVersion: WANDERERS_CONTENT_COMPATIBILITY_VERSION,
    defaultFacing: facing,
    fallbackIconRenditionId: renditionId,
    id: `vis-${slug}`,
    name: `${options.name ?? spec.label} Visuals`,
    schemaVersion: WANDERERS_CONTENT_SCHEMA_VERSION,
    slots,
    tags: [...(options.tags ?? [role])],
  };
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0.5;
  return Math.max(0, Math.min(1, value));
}

function buildCatalogProjectileRecipe(
  id: string,
  name: string,
  description: string,
  color: string,
  manaCost: number,
  cooldownSeconds: number,
  nodes: PowerEffectNode[],
  iconKey: string,
  tags: string[],
): PowerRecipe {
  return {
    activation: { mode: "active-press", slotHint: 1 },
    costs: {
      cooldownSeconds: Math.max(0.25, cooldownSeconds),
      manaCost: Math.max(0, manaCost),
      maxCharges: 1,
    },
    delivery: "projectile",
    description,
    geometry: {
      count: 1,
      pattern: "point",
      radius: 0.45,
      range: 9,
    },
    id,
    name,
    nodes,
    presentation: {
      accentColor: color,
      iconKey,
      stageCues: ["cast", "impact"],
    },
    schemaVersion: POWER_RECIPE_SCHEMA_VERSION,
    source: "ability",
    tags,
    targeting: { maxRange: 9, mode: "aim-direction" },
  };
}

/**
 * Builds a validated default mechanics payload for any of the 11 `ContentRoleKind`s,
 * using only real Power Lab catalog IDs.
 * @param role - Target content role
 * @param options - Optional metadata overrides
 * @returns Valid role-specific `ContentMechanicsPayload`
 */
export function buildDefaultMechanicsForRole(
  role: ContentRoleKind,
  options: RoleTemplateBuildOptions = {},
): ContentMechanicsPayload {
  const spec = ROLE_TEMPLATES[role];
  const name = options.name?.trim() || spec.label;
  const slug = slugifyContentName(name);
  const description = options.description?.trim() || spec.description;
  const color = options.color ?? spec.defaultColor;
  const iconKey = options.renditionId?.trim() || `rnd-${slug}-cutout-001`;
  const manaCost = Math.max(0, options.manaCost ?? 18);
  const cooldownSeconds = Math.max(0.25, options.cooldownSeconds ?? 4.5);
  const tags = options.tags ? [...options.tags] : [role];

  switch (role) {
    case "ability": {
      const recipe = buildCatalogProjectileRecipe(
        `recipe-${slug}`,
        name,
        description,
        color,
        manaCost,
        cooldownSeconds,
        [
          {
            category: "weapon",
            featureId: "ranged-weapon:arcane-bolt",
            nodeId: "node-weapon",
            originMode: "caster",
            params: {},
            targetMode: "nearest-enemy",
            timing: "on-cast",
          },
        ],
        iconKey,
        tags,
      );
      return {
        cooldownSeconds,
        displayTags: tags,
        manaCost,
        mode: "new",
        recipe,
        role: "ability",
      };
    }
    case "passive": {
      const recipe: PowerRecipe = {
        activation: { mode: "triggered" },
        costs: { cooldownSeconds: 2, manaCost: 0, maxCharges: 1 },
        delivery: "aura",
        description,
        geometry: { count: 1, pattern: "ring", radius: 2.5, range: 2.5 },
        id: `recipe-${slug}`,
        name,
        nodes: [
          {
            category: "status",
            duration: { kind: "seconds", seconds: 2.5 },
            featureId: "status:chill",
            nodeId: "node-aura-status",
            originMode: "caster",
            params: {},
            stackingMode: "refresh-duration",
            targetMode: "enemies-in-radius",
            timing: "on-periodic",
          },
        ],
        presentation: { accentColor: color, iconKey, stageCues: ["pulse"] },
        schemaVersion: POWER_RECIPE_SCHEMA_VERSION,
        source: "character-passive",
        tags,
        targeting: { maxRange: 2.5, mode: "self" },
      };
      return {
        displayTags: tags,
        mode: "new",
        recipe,
        role: "passive",
      };
    }
    case "player-skin":
      return {
        accentColor: color,
        displayTags: tags,
        role: "player-skin",
        skinOnly: true,
        targetCharacterId: "wanderer",
      };
    case "evolution":
      return {
        displayTags: tags,
        role: "evolution",
        statMultipliers: { attack: 1.15, maxHealth: 1.1 },
        targetId: "wanderer",
        tier: 1,
        unlockRequirement: "Level 2 or Evolution Altar",
      };
    case "item":
      return {
        displayTags: tags,
        itemKind: "relic",
        maxStacks: 1,
        rarity: "rare",
        role: "item",
        statBonuses: { attack: 4, maxHealth: 15 },
      };
    case "companion":
      return {
        attackRangeTiles: 4.5,
        displayTags: tags,
        followDistanceTiles: 2.0,
        maxHealth: 65,
        moveSpeedTilesPerSec: 4.2,
        role: "companion",
      };
    case "enemy":
      return {
        aggroRadiusTiles: 6.5,
        archetypeId: slug,
        attackRangeTiles: 1.8,
        baseDamage: 10,
        displayTags: tags,
        isAlpha: false,
        maxHealth: 55,
        moveSpeedTilesPerSec: 2.8,
        rewardXp: 25,
        role: "enemy",
      };
    case "boss":
      return {
        arenaCenter: { x: 11, y: -7 },
        arenaRadius: 7.5,
        displayTags: tags,
        encounterId: slug,
        maxHealth: 420,
        moveSpeedTilesPerSec: 2.4,
        phases: [
          {
            abilityIds: ["shockwave-rings"],
            hpThresholdRatio: 1.0,
            name: "Awakening",
            phaseIndex: 0,
          },
          {
            abilityIds: ["shockwave-rings", "meteor-cataclysm"],
            hpThresholdRatio: 0.5,
            name: "Enraged",
            phaseIndex: 1,
          },
        ],
        role: "boss",
        triggerRadius: 5.5,
        victoryPolicy: "encounter-reward",
      };
    case "terrain-layer":
      return {
        displayTags: tags,
        hasCollision: false,
        layer: "terrain-bg",
        parallaxFactor: 1,
        repeatX: false,
        repeatY: false,
        role: "terrain-layer",
        tileHeight: 2,
        tileWidth: 2,
      };
    case "prop":
      return {
        collisionRadiusTiles: 0.55,
        destructible: false,
        displayTags: tags,
        hasCollision: true,
        interactable: false,
        role: "prop",
      };
    case "standalone-media":
      return {
        altText: name,
        caption: description,
        displayTags: tags,
        role: "standalone-media",
        usage: "lore-card",
      };
  }
}

/**
 * Creates a complete validated `ContentDefinitionRecord` draft from a role template.
 * @param role - Desired `ContentRoleKind`
 * @param options - Optional metadata and visual binding overrides
 * @returns Draft `ContentDefinitionRecord` passing `validateContentDefinition`
 */
export function createRoleTemplateDefinition(
  role: ContentRoleKind,
  options: RoleTemplateBuildOptions = {},
): ContentDefinitionRecord {
  const spec = ROLE_TEMPLATES[role];
  const name = options.name?.trim() || spec.label;
  const slug = slugifyContentName(name);
  const now = options.nowIso ?? DEFAULT_TIMESTAMP;
  const sourceAssetId = options.sourceAssetId?.trim();

  return {
    compatibilityVersion: WANDERERS_CONTENT_COMPATIBILITY_VERSION,
    createdAt: now,
    description: options.description?.trim() || spec.description,
    id: options.id?.trim() || `cnt-${slug}`,
    mechanics: buildDefaultMechanicsForRole(role, { ...options, name }),
    name,
    revision: 1,
    role,
    schemaVersion: WANDERERS_CONTENT_SCHEMA_VERSION,
    slug,
    sourceAssetIds: sourceAssetId ? [sourceAssetId] : [],
    status: "draft",
    tags: options.tags ? [...options.tags] : [role],
    updatedAt: now,
    visualSet: buildDefaultVisualSetForRole(role, { ...options, name }),
  };
}

/**
 * Builds a concise, player-friendly balance summary reusing `balanceCalculator.ts`.
 * @param definition - Authored content definition
 * @returns Structured balance summary
 */
export function summarizeDefinitionBalance(
  definition: ContentDefinitionRecord,
): IntentBalanceSummary {
  if (definition.mechanics.role === "ability") {
    const ability: ActiveAbilityDefinition = {
      ...buildAbilityDefinitionFromRecipe(definition.mechanics.recipe),
      cooldownSeconds: definition.mechanics.cooldownSeconds,
      manaCost: definition.mechanics.manaCost,
      name: definition.name,
    };
    const report = scoreAbilityBudget(ability);
    return {
      headline: `${report.verdict} · ${report.effectiveDps} DPS · ${report.dpsPerMana} DPS/MP (${ability.manaCost} MP, ${ability.cooldownSeconds}s CD)`,
      metrics: {
        cooldownSeconds: ability.cooldownSeconds,
        dpsPerMana: report.dpsPerMana,
        effectiveDps: report.effectiveDps,
        manaCost: ability.manaCost,
        powerScore: report.powerScore,
      },
      verdict: report.verdict,
    };
  }

  if (definition.mechanics.role === "item") {
    const bonuses = definition.mechanics.statBonuses ?? {};
    const report = scoreItemBudget({
      attackBonus: bonuses.attack ?? 0,
      color: "#eab308",
      description: definition.description,
      flavor: "Authored in The Wanderers Art Studio.",
      id: definition.id,
      maxHealthBonus: bonuses.maxHealth ?? 0,
      moveSpeedBonus: bonuses.moveSpeed ?? 0,
      name: definition.name,
      rarity:
        definition.mechanics.rarity === "legendary" ||
        definition.mechanics.rarity === "epic"
          ? "relic"
          : "rare",
      shortTag: definition.name.slice(0, 6).toUpperCase(),
    });
    return {
      headline: `${report.verdict} · Budget ${report.budgetScore} (target ${report.targetMin}–${report.targetMax})`,
      metrics: { powerScore: report.budgetScore },
      verdict: report.verdict,
    };
  }

  return {
    headline: `Cosmetic / world role (${definition.role}) — no player DPS budget consumed.`,
    metrics: { powerScore: 0 },
    verdict: "cosmetic",
  };
}

function extractTitleFromPrompt(rawPrompt: string, fallback: string): string {
  const trimmed = rawPrompt.trim();
  if (trimmed.length === 0) return fallback;

  const dashSplit = trimmed.split(/\s*(?:—|–|:|\s-\s)\s*/);
  if (
    dashSplit.length >= 2 &&
    dashSplit[0] &&
    dashSplit[0].trim().length <= 42
  ) {
    return dashSplit[0].trim();
  }

  const words = trimmed.split(/\s+/).slice(0, 3);
  const candidate = words.join(" ").replace(/[.,;!?]+$/, "");
  return candidate.length > 0 ? candidate : fallback;
}

function inferRoleFromPrompt(prompt: string): {
  inferred: boolean;
  role: ContentRoleKind;
} {
  if (/\b(boss|phase\s*1|phase\s*2|arena\s*encounter)\b/i.test(prompt)) {
    return { inferred: true, role: "boss" };
  }
  if (/\b(companion|pet|familiar|ally|wisp\s*helper)\b/i.test(prompt)) {
    return { inferred: true, role: "companion" };
  }
  if (/\b(enemy|monster|goblin|slime|foe|creature)\b/i.test(prompt)) {
    return { inferred: true, role: "enemy" };
  }
  if (/\b(skin|outfit|costume|reskin\s*player)\b/i.test(prompt)) {
    return { inferred: true, role: "player-skin" };
  }
  if (/\b(evolution|evolve|tier\s*\d)\b/i.test(prompt)) {
    return { inferred: true, role: "evolution" };
  }
  if (/\b(passive|aura)\b/i.test(prompt)) {
    return { inferred: true, role: "passive" };
  }
  if (/\b(terrain|tile|ground\s*layer|floor\s*layer)\b/i.test(prompt)) {
    return { inferred: true, role: "terrain-layer" };
  }
  if (/\b(prop|statue|lantern|signpost|barrel|bush|rock)\b/i.test(prompt)) {
    return { inferred: true, role: "prop" };
  }
  if (
    /\b(cutscene|lore\s*card|stamp|portrait|loading\s*screen|hud\s*art)\b/i.test(
      prompt,
    )
  ) {
    return { inferred: true, role: "standalone-media" };
  }
  if (/\b(relic|potion|trinket|charm|item|collectible)\b/i.test(prompt)) {
    return { inferred: true, role: "item" };
  }
  return { inferred: false, role: "ability" };
}

function inferRegionFromPrompt(prompt: string): {
  found: boolean;
  region: RegionAnchorSpec;
} {
  const lower = prompt.toLowerCase();
  for (const anchor of KNOWN_REGION_ANCHORS) {
    if (
      lower.includes(anchor.label.toLowerCase()) ||
      lower.includes(anchor.id.replace(/-/g, " "))
    ) {
      return { found: true, region: anchor };
    }
  }
  return {
    found: false,
    region: {
      id: "ripple-pond",
      label: "Ripple Pond",
      position: { x: 14, y: 7 },
    },
  };
}

/**
 * Deterministically maps a natural-language artist description into a validated,
 * catalog-only `ContentDefinitionRecord` draft, world placement, assumptions,
 * missing inputs, unsupported requests, and balance summary.
 * Respects `options.lockedFields` so artist overrides are preserved across regenerations.
 *
 * @param description - Artist description (e.g. `"Thistle Bell — lob a seed that bursts into slowing vines; found near Ripple Pond"`)
 * @param options - Optional role override, locked fields, previous draft, and asset IDs
 * @returns Validated deterministic proposal
 */
export function parseArtistIntentToProposal(
  description: string,
  options: ParseArtistIntentOptions = {},
): ArtistIntentProposal {
  const prompt = description.trim();
  const lockedSet = new Set<ProposalLockableField>(options.lockedFields ?? []);
  const lockedFieldsApplied: ProposalLockableField[] = [];
  const assumptions: string[] = [];
  const missingInputs: string[] = [];
  const unsupportedRequests: string[] = [];

  for (const entry of UNSUPPORTED_REQUEST_PATTERNS) {
    if (entry.pattern.test(prompt)) {
      unsupportedRequests.push(entry.label);
    }
  }

  const prev = options.previousDraft ?? null;
  const prevPlacement = options.previousPlacement ?? null;

  let role: ContentRoleKind;
  if (lockedSet.has("role") && prev) {
    role = prev.role;
    lockedFieldsApplied.push("role");
  } else if (options.role) {
    role = options.role;
  } else {
    const inferred = inferRoleFromPrompt(prompt);
    role = inferred.role;
    if (!inferred.inferred) {
      assumptions.push(
        `Defaulted role to "${role}" because no specific role keyword was detected.`,
      );
    }
  }

  let name: string;
  if (lockedSet.has("name") && prev) {
    name = prev.name;
    lockedFieldsApplied.push("name");
  } else {
    name = extractTitleFromPrompt(prompt, ROLE_TEMPLATES[role].label);
    if (prompt.length === 0) {
      missingInputs.push(
        'Provide a short title and description (e.g. "Thistle Bell — lob a seed that bursts into slowing vines; found near Ripple Pond").',
      );
    }
  }

  let descText: string;
  if (lockedSet.has("description") && prev) {
    descText = prev.description;
    lockedFieldsApplied.push("description");
  } else {
    descText = prompt.length > 0 ? prompt : ROLE_TEMPLATES[role].description;
  }

  const regionMatch = inferRegionFromPrompt(prompt);
  let region = regionMatch.region;
  if (lockedSet.has("regionId") && prevPlacement) {
    region = getRegionAnchor(prevPlacement.regionId);
    lockedFieldsApplied.push("regionId");
  } else if (!regionMatch.found) {
    assumptions.push(
      `No region specified; defaulted placement anchor to ${region.label}.`,
    );
  }

  const sourceAssetId = options.sourceAssetId?.trim();
  if (!sourceAssetId) {
    missingInputs.push(
      "Upload or select a drawing/source asset to bind custom artwork (procedural fallback remains active until media is ready).",
    );
  }

  const slug = slugifyContentName(name);
  const now = options.nowIso ?? DEFAULT_TIMESTAMP;
  const renditionId =
    options.renditionId?.trim() ||
    prev?.visualSet.slots[0]?.renditionId ||
    `rnd-${slug}-cutout-001`;

  let definition = createRoleTemplateDefinition(role, {
    allowMirrorX: options.allowMirrorX,
    description: descText,
    facing: options.facing,
    frameHeight: options.frameHeight,
    frameWidth: options.frameWidth,
    id: options.id ?? prev?.id ?? `cnt-${slug}`,
    name,
    nowIso: now,
    pivot: options.pivot,
    renditionId,
    scale: options.scale,
    sourceAssetId: sourceAssetId || prev?.sourceAssetIds[0],
    tags: [role, region.id],
  });

  // Upgrade ability mechanics deterministically from real catalog nodes.
  if (role === "ability" && definition.mechanics.role === "ability") {
    const nodes: PowerEffectNode[] = [];
    const tags = new Set<string>(["ability", region.id]);
    let accentColor = ROLE_TEMPLATES.ability.defaultColor;

    // 1. Base ranged weapon node (mapped to real catalog IDs)
    if (/\b(arrow|bow)\b/i.test(prompt)) {
      nodes.push({
        category: "weapon",
        featureId: "ranged-weapon:bow",
        nodeId: "node-weapon",
        originMode: "caster",
        params: {},
        targetMode: "nearest-enemy",
        timing: "on-cast",
      });
    } else if (/\b(chakram|boomerang|disc|ring)\b/i.test(prompt)) {
      nodes.push({
        category: "weapon",
        featureId: "ranged-weapon:chakram",
        nodeId: "node-weapon",
        originMode: "caster",
        params: {},
        targetMode: "nearest-enemy",
        timing: "on-cast",
      });
    } else if (/\b(card|dart|knife|petal)\b/i.test(prompt)) {
      nodes.push({
        category: "weapon",
        featureId: "ranged-weapon:throwing-cards",
        nodeId: "node-weapon",
        originMode: "caster",
        params: {},
        targetMode: "nearest-enemy",
        timing: "on-cast",
      });
    } else if (/\b(torch|lantern|bomb|cannon)\b/i.test(prompt)) {
      nodes.push({
        category: "weapon",
        featureId: "ranged-weapon:torches",
        nodeId: "node-weapon",
        originMode: "caster",
        params: {},
        targetMode: "nearest-enemy",
        timing: "on-cast",
      });
    } else {
      nodes.push({
        category: "weapon",
        featureId: "ranged-weapon:arcane-bolt",
        nodeId: "node-weapon",
        originMode: "caster",
        params: {},
        targetMode: "nearest-enemy",
        timing: "on-cast",
      });
      if (!/\b(lob|seed|bolt|shoot|projectile|throw|cast)\b/i.test(prompt)) {
        assumptions.push(
          'Used catalog delivery "ranged-weapon:arcane-bolt" for the projectile cast.',
        );
      }
    }

    // 2. Projectile behavior presets (real catalog IDs)
    if (/\b(burst|explode|shatter|split|scatter|seed)\b/i.test(prompt)) {
      nodes.push({
        category: "preset",
        featureId: "ranged-preset:splitShards",
        nodeId: "node-burst-split",
        originMode: "impact-point",
        params: {},
        targetMode: "enemies-in-radius",
        timing: "on-impact",
      });
      tags.add("burst");
      assumptions.push(
        'Mapped burst effect to catalog modifier "ranged-preset:splitShards".',
      );
    }
    if (/\b(homing|seek|track|guided)\b/i.test(prompt)) {
      nodes.push({
        category: "preset",
        featureId: "ranged-preset:homing",
        nodeId: "node-homing",
        originMode: "caster",
        params: {},
        targetMode: "nearest-enemy",
        timing: "on-cast",
      });
      tags.add("homing");
    }
    if (/\b(chain|ricochet|arc)\b/i.test(prompt)) {
      nodes.push({
        category: "preset",
        featureId: "ranged-preset:chainLightning",
        nodeId: "node-chain",
        originMode: "impact-point",
        params: {},
        targetMode: "enemies-in-radius",
        timing: "on-impact",
      });
      tags.add("chain");
    }
    if (/\b(pierce|through|penetrate)\b/i.test(prompt)) {
      nodes.push({
        category: "preset",
        featureId: "ranged-preset:pierceTwo",
        nodeId: "node-pierce",
        originMode: "caster",
        params: {},
        targetMode: "nearest-enemy",
        timing: "on-cast",
      });
      tags.add("pierce");
    }
    if (/\b(triple|cone|fan|spread)\b/i.test(prompt)) {
      nodes.push({
        category: "preset",
        featureId: "ranged-preset:coneTriple",
        nodeId: "node-cone",
        originMode: "caster",
        params: {},
        targetMode: "nearest-enemy",
        timing: "on-cast",
      });
      tags.add("multi-shot");
    }

    // 3. Real catalog statuses
    if (/\b(slow|slowing|chill|frost|ice|vines?|thistle)\b/i.test(prompt)) {
      nodes.push({
        category: "status",
        duration: { kind: "seconds", seconds: 3.0 },
        featureId: "status:chill",
        nodeId: "node-status-chill",
        originMode: "impact-point",
        params: {},
        stackingMode: "refresh-duration",
        targetMode: "enemies-in-radius",
        timing: "on-impact",
      });
      tags.add("slow");
      accentColor = /\b(frost|ice)\b/i.test(prompt) ? "#38bdf8" : "#6e9f5e";
    }
    if (
      /\b(vines?|snares?|entangl(?:e|ing|ed)|roots?|traps?)\b/i.test(prompt)
    ) {
      nodes.push({
        category: "status",
        duration: { kind: "seconds", seconds: 1.5 },
        featureId: "status:root",
        nodeId: "node-status-root",
        originMode: "impact-point",
        params: {},
        stackingMode: "refresh-duration",
        targetMode: "enemies-in-radius",
        timing: "on-impact",
      });
      tags.add("nature");
      assumptions.push(
        'Mapped vine/snare intent to real catalog statuses "status:chill" and "status:root".',
      );
    }
    if (/\b(burn|fire|flame|ember|scorch)\b/i.test(prompt)) {
      nodes.push({
        category: "status",
        duration: { kind: "seconds", seconds: 3.0 },
        featureId: "status:burn",
        nodeId: "node-status-burn",
        originMode: "impact-point",
        params: {},
        stackingMode: "refresh-duration",
        targetMode: "enemies-in-radius",
        timing: "on-impact",
      });
      tags.add("fire");
      accentColor = "#f97316";
    }
    if (/\b(poison|venom|toxic|acid)\b/i.test(prompt)) {
      nodes.push({
        category: "status",
        duration: { kind: "seconds", seconds: 3.5 },
        featureId: "status:poison",
        nodeId: "node-status-poison",
        originMode: "impact-point",
        params: {},
        stackingMode: "add-stacks",
        targetMode: "enemies-in-radius",
        timing: "on-impact",
      });
      tags.add("poison");
      accentColor = "#84cc16";
    }
    if (/\b(shock|lightning|thunder|zap|storm)\b/i.test(prompt)) {
      nodes.push({
        category: "status",
        duration: { kind: "seconds", seconds: 2.0 },
        featureId: "status:shock",
        nodeId: "node-status-shock",
        originMode: "impact-point",
        params: {},
        stackingMode: "refresh-duration",
        targetMode: "enemies-in-radius",
        timing: "on-impact",
      });
      tags.add("shock");
      accentColor = "#38bdf8";
    }
    if (/\b(wet|water|splash|rain|soaked)\b/i.test(prompt)) {
      nodes.push({
        category: "status",
        duration: { kind: "seconds", seconds: 3.5 },
        featureId: "status:wet",
        nodeId: "node-status-wet",
        originMode: "impact-point",
        params: {},
        stackingMode: "refresh-duration",
        targetMode: "enemies-in-radius",
        timing: "on-impact",
      });
      tags.add("water");
    }

    const prevMana =
      prev?.mechanics.role === "ability" ? prev.mechanics.manaCost : undefined;
    const prevCd =
      prev?.mechanics.role === "ability"
        ? prev.mechanics.cooldownSeconds
        : undefined;

    let manaCost = 18;
    let cooldownSeconds = 4.5;
    if (nodes.length >= 4) {
      manaCost = 22;
      cooldownSeconds = 5.0;
    } else if (nodes.length >= 2) {
      manaCost = 18;
      cooldownSeconds = 4.5;
    } else {
      manaCost = 14;
      cooldownSeconds = 3.0;
    }

    if (lockedSet.has("manaCost") && prevMana !== undefined) {
      manaCost = prevMana;
      lockedFieldsApplied.push("manaCost");
    }
    if (lockedSet.has("cooldownSeconds") && prevCd !== undefined) {
      cooldownSeconds = prevCd;
      lockedFieldsApplied.push("cooldownSeconds");
    }

    const tagList = [...tags];
    const recipe = buildCatalogProjectileRecipe(
      `recipe-${slug}`,
      name,
      descText,
      accentColor,
      manaCost,
      cooldownSeconds,
      nodes,
      renditionId,
      tagList,
    );

    definition = {
      ...definition,
      mechanics: {
        cooldownSeconds,
        displayTags: tagList,
        manaCost,
        mode: "new",
        recipe,
        role: "ability",
      },
      tags: tagList,
    };
  }

  if (lockedSet.has("visualSet") && prev) {
    definition = {
      ...definition,
      visualSet: prev.visualSet,
    };
    lockedFieldsApplied.push("visualSet");
  }

  const placement: ContentPlacementRecord = {
    compatibilityVersion: WANDERERS_CONTENT_COMPATIBILITY_VERSION,
    contentId: definition.id,
    contentRevision: definition.revision,
    createdAt: now,
    enabled: true,
    id: prevPlacement?.id ?? `plc-${slug}-${region.id}-001`,
    layerOverride: ROLE_TEMPLATES[role].defaultLayer,
    maxCount: 1,
    position:
      lockedSet.has("regionId") && prevPlacement
        ? { ...prevPlacement.position }
        : { ...region.position },
    regionId: region.id,
    revision: prevPlacement?.revision ?? 1,
    rotationDeg: 0,
    scale: definition.visualSet.slots[0]?.scale ?? 1,
    schemaVersion: WANDERERS_CONTENT_SCHEMA_VERSION,
    spawnWeight: 1,
    tags: [region.id, `${role}-pickup`],
    updatedAt: now,
  };

  return {
    assumptions,
    balanceSummary: summarizeDefinitionBalance(definition),
    definition,
    lockedFieldsApplied,
    missingInputs,
    placement,
    unsupportedRequests,
  };
}
