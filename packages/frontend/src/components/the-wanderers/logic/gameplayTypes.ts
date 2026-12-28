import type {
  VisualSetDefinition,
  WanderersEnemyAction,
} from "@resync-game-framework/api";
import type {
  AffinityPath,
  BoostAbilityId,
  BoostDefinition,
  EnemyArchetype,
  EnemyPackRole,
  ForageSpot,
  ItemDefinition,
} from "../data/regionContent";
import type {
  ActiveAbilityDefinition,
  GroundHazard,
  PassiveTriggerDefinition,
  PlayerBarrierState,
  PlayerDefensiveState,
} from "./abilities";
import type { AuraCatalogId, AuraInstance, AuraModifier } from "./auras";
import type { BossConstructBlueprint, BossEncounterRuntime } from "./bossLab";
import type {
  CompanionArchetypeId,
  CompanionCombatRole,
  CompanionInstance,
  CompanionModifier,
  PackFormation,
} from "./companions";
import type { AbilityChargeState, CooldownRefundRule } from "./cooldownLoops";
import type {
  EnemyBehaviorRuntime,
  EnemyBodyShape,
  EnemyConstructBlueprint,
} from "./enemyLab";
import type { EvolutionRuntimeState } from "./evolutionRuntime";
import type { EvolutionCue } from "./evolutionSkills";
import type {
  BackpackInstanceData,
  BackpackItemDefinition,
  BackpackState,
} from "./inventory/types";
import type { EnemyMark } from "./marks";
import type {
  MeleeModifier,
  MeleeWeaponKind,
  PendingMeleeStrike,
} from "./meleeSkills";
import type {
  ActiveNpcInteraction,
  NpcInstance,
  NpcWorldFlags,
  PlayerWallet,
} from "./npc/types";
import type { PassiveDefinition } from "./passives";
import type {
  PowerLabRuntimeState,
  WanderersDomainEvent,
} from "./powerLab/types";
import type {
  PendingProjectileSpawn,
  PlayerProjectile,
  ProjectileModifier,
  RangedWeaponKind,
} from "./rangedProjectiles";
import type { GridBounds, GridPoint } from "./wandererSimulation";
import type {
  WeaponArsenalState,
  WorldGemPickup,
  WorldWeaponPickup,
} from "./weaponGems/types";
import type { GroundSurface } from "./worldMap";

/** Hotbar slot indices for the 4 active ability slots (LMB, RMB, Q, E). */
export type HotbarSlotIndex = 0 | 1 | 2 | 3;

/** Ordered hotbar slot indices. */
export const HOTBAR_SLOT_INDICES: readonly HotbarSlotIndex[] = [0, 1, 2, 3];

/** Display keycap labels for each hotbar slot. */
export const HOTBAR_SLOT_LABELS: Record<HotbarSlotIndex, string> = {
  0: "LMB",
  1: "RMB",
  2: "Q",
  3: "E",
};

/** Default hotbar slot index where the evolution class ability lands on first unlock (`RMB`). */
export const CLASS_ABILITY_SLOT_INDEX: HotbarSlotIndex = 1;

/** Hotbar slot indices where looted/forged weapons and the class ability can be equipped (LMB, RMB, Q, E). */
export const WEAPON_HOTBAR_SLOT_INDICES: readonly HotbarSlotIndex[] = [
  0, 1, 2, 3,
];

/**
 * Returns `true` when `slot` is an equippable hotbar slot (`LMB`, `RMB`, `Q`, or `E`).
 * @param slot - Hotbar slot index to test
 * @returns `true` if weapons/abilities may be equipped into `slot`
 */
export function isWeaponHotbarSlot(slot: HotbarSlotIndex): boolean {
  return WEAPON_HOTBAR_SLOT_INDICES.includes(slot);
}

/**
 * Returns `true` when `ability` is an evolution class ability (`evo-class-*`)
 * offered during an evolution level-up.
 * @param ability - Ability descriptor to test
 * @returns `true` if `ability` is an evolution class ability
 */
export function isClassAbility(
  ability: { id: string } | null | undefined,
): boolean {
  return Boolean(ability?.id.startsWith("evo-class-"));
}

/**
 * Finds the first hotbar slot (`0..3`) currently holding an evolution class
 * ability, or `null` if none is equipped.
 * @param gameplay - Gameplay state exposing `equippedAbilitySlotMap`
 * @returns Slot index holding a class ability, or `null`
 */
export function findClassAbilitySlot(
  gameplay: Pick<GameplayState, "equippedAbilitySlotMap">,
): HotbarSlotIndex | null {
  for (const slot of HOTBAR_SLOT_INDICES) {
    if (isClassAbility(gameplay.equippedAbilitySlotMap?.[slot])) {
      return slot;
    }
  }
  return null;
}

/** Maximum reachable character level in a Wilds run. */
export const MAX_CHARACTER_LEVEL = 30;

/** Character levels that unlock Tier 1, Tier 2, and Tier 3 egg evolutions. */
export const EVOLUTION_MILESTONE_LEVELS = [10, 20, 30] as const;

/** Keyboard code used to open the Evolution picker when an evolution is ready. */
export const EVOLUTION_MODAL_KEY_CODE = "KeyT";

/** Display keycap label for opening the Evolution picker. */
export const EVOLUTION_MODAL_KEY_LABEL = "T";

/** Current evolution tier (`0` = base egg critter, `1` = Lv.10, `2` = Lv.20, `3` = Lv.30). */
export type EvolutionTier = 0 | 1 | 2 | 3;

/**
 * Evolution tier required to unlock each hotbar ability slot:
 * - `0` (`LMB`): unlocked by default (alongside `Space` movement = 2 starting abilities)
 * - `1` (`RMB`): unlocked at Tier 1 evolution (Lv. 10 -> 3 total abilities)
 * - `2` (`Q`): unlocked at Tier 2 evolution (Lv. 20 -> 4 total abilities)
 * - `3` (`E`): unlocked at Tier 3 evolution (Lv. 30 -> 5 total abilities)
 */
export const HOTBAR_SLOT_UNLOCK_TIER: Record<HotbarSlotIndex, EvolutionTier> = {
  0: 0,
  1: 1,
  2: 2,
  3: 3,
};

/** Character level at which each hotbar slot unlocks (`LMB` at 1, `RMB` at 10, `Q` at 20, `E` at 30). */
export const HOTBAR_SLOT_UNLOCK_LEVEL: Record<HotbarSlotIndex, number> = {
  0: 1,
  1: EVOLUTION_MILESTONE_LEVELS[0],
  2: EVOLUTION_MILESTONE_LEVELS[1],
  3: EVOLUTION_MILESTONE_LEVELS[2],
};

/**
 * Resolves the hotbar slot newly unlocked when completing an evolution tier
 * (`1` -> `RMB`, `2` -> `Q`, `3` -> `E`).
 * @param tier - Completed evolution tier (`1 | 2 | 3`)
 * @returns Newly unlocked hotbar slot index
 */
export function getHotbarSlotForEvolutionTier(
  tier: 1 | 2 | 3,
): HotbarSlotIndex {
  return tier;
}

/**
 * Returns the character level required to unlock `slot` (`1`, `10`, `20`, or `30`).
 * @param slot - Hotbar slot index (`0..3`)
 * @returns Unlock milestone level for that slot
 */
export function getHotbarSlotUnlockLevel(slot: HotbarSlotIndex): number {
  return HOTBAR_SLOT_UNLOCK_LEVEL[slot];
}

/**
 * Returns `true` when `slot` is unlocked for the given evolution tier or
 * gameplay state (`LMB` always unlocked; `RMB`/`Q`/`E` unlock at tiers `1`/`2`/`3`).
 * @param evolutionTierOrState - Current evolution tier or gameplay state
 * @param slot - Hotbar slot index (`0..3`) to test
 * @returns `true` if `slot` is unlocked and usable
 */
export function isHotbarSlotUnlocked(
  evolutionTierOrState: EvolutionTier | Pick<GameplayState, "evolutionTier">,
  slot: HotbarSlotIndex,
): boolean {
  const tier =
    typeof evolutionTierOrState === "number"
      ? evolutionTierOrState
      : (evolutionTierOrState.evolutionTier ?? 0);
  return tier >= HOTBAR_SLOT_UNLOCK_TIER[slot];
}

/**
 * Returns the ordered list of hotbar slots currently unlocked for the given
 * evolution tier or gameplay state.
 * @param evolutionTierOrState - Current evolution tier or gameplay state
 * @returns Array of unlocked `HotbarSlotIndex` values
 */
export function getUnlockedHotbarSlots(
  evolutionTierOrState: EvolutionTier | Pick<GameplayState, "evolutionTier">,
): HotbarSlotIndex[] {
  return HOTBAR_SLOT_INDICES.filter((slot) =>
    isHotbarSlotUnlocked(evolutionTierOrState, slot),
  );
}

/** Direct stat keys players allocate points into on level-up. */
export type StatAllocationKey =
  "attack" | "defense" | "health" | "mana" | "speed";

/** Player-allocated points directly on the 5 core stats (reset on death). */
export interface AllocatedStats {
  attack: number;
  defense: number;
  health: number;
  mana: number;
  speed: number;
}

/** Zeroed starting stat allocation. */
export const EMPTY_ALLOCATED_STATS: AllocatedStats = {
  attack: 0,
  defense: 0,
  health: 0,
  mana: 0,
  speed: 0,
};

/** Stat points granted each time the character levels up. */
export const STAT_POINTS_PER_LEVEL = 2;

/** Root 5 core stats derived from character level + direct allocations. */
export interface BaseStats {
  baseAttack: number;
  baseDefense: number;
  baseManaRegen: number;
  baseMaxHealth: number;
  baseMaxMana: number;
  baseMoveSpeed: number;
}

/** Final character stats combining Level + Direct Allocations -> Items & Boosts. */
export interface DerivedCharacterStats {
  wildsTraits?: ItemDefinition["wildsTrait"][];
  attackColor: string;
  attackCooldownMultiplier: number;
  attackDamage: number;
  base: BaseStats;
  burnDamagePerSecond: number;
  characterScale: number;
  defense: number;
  frostBonusDamage: number;
  inkNovaDamage: number;
  leechHealPerHit: number;
  manaRegenPerSecond: number;
  maxHealth: number;
  maxMana: number;
  moveSpeed: number;
  visualStage: 1 | 2 | 3 | 4;
}

/** Contagious fungal mycelium infection that deals continual damage and spreads across nearby enemies. */
export interface MyceliumInfectionState {
  /** Power multiplier carried into any corpse-explosion Royal Mycelium triggered by this host (`1` → `0.5` → `0.25`...). */
  cascadePower?: number;
  /** Damage per second dealt to the infected host. */
  damagePerSecond: number;
  /** Remaining hops allowed to infect neighboring enemies. */
  generationsRemaining: number;
  /** Remaining seconds before this host clears the infection. */
  remainingSeconds: number;
  /** Seconds until this host attempts to infect a nearby neighbor. */
  spreadCooldownSeconds: number;
  /** World-unit radius scanned when spreading to nearby enemies. */
  spreadRadius: number;
  /** Accumulator for `0.5s` continual damage ticks. */
  tickAccumulator: number;
}

/** Contagious blue-fire curse that burns an enemy, spreads on death, and raises a burning skull companion. */
export interface BluefireCurseState {
  /** Damage per second dealt by the blue-fire curse burn. */
  damagePerSecond: number;
  /** Remaining hops allowed to spread the curse to neighboring enemies on death. */
  generationsRemaining: number;
  /** Hard cap on concurrent summoned burning skulls. */
  maxSkulls: number;
  /** Remaining seconds before this host clears the curse. */
  remainingSeconds: number;
  /** Attack damage dealt by each blue-fire bolt fired by a raised skull. */
  skullBoltDamage: number;
  /** Duration in seconds that each raised burning skull follows the caster. */
  skullLifetimeSeconds: number;
  /** World-unit radius scanned when spreading to nearby enemies on death. */
  spreadRadius: number;
  /** Accumulator for `0.5s` continual blue-fire damage ticks. */
  tickAccumulator: number;
}

/** Runtime enemy instance active in the curated region. */
export interface EnemyInstance {
  /** Optional boss encounter arena center in world coordinates. */
  arenaCenter?: GridPoint;
  /** Optional boss encounter arena radius in world tiles. */
  arenaRadius?: number;
  /** Remaining follow-through duration for an active one-shot attack strip. */
  attackAnimRemainingSeconds?: number;
  /** Active one-shot attack clip slot name (e.g. `"attack-ember-volley"`). */
  attackAnimSlot?: string;
  attackCooldownSeconds: number;
  /** Cycling attack pattern counter for multi-pattern Alpha guardians. */
  attackPatternIndex?: number;
  behaviorState?: EnemyBehaviorRuntime;
  /** Optional contagious blue-fire curse that spreads on death and raises burning skulls. */
  bluefireCurse?: BluefireCurseState;
  bleedDamagePerSecond: number;
  bleedRemainingSeconds: number;
  bleedTickAccumulator: number;
  /** Whether a zone-sealed boss has been awakened by entering its arena. */
  bossActivated?: boolean;
  bossConstruct?: BossConstructBlueprint;
  /** Optional authored boss phase definitions tracked once per threshold. */
  bossPhases?: CustomBossPhaseRuntime[];
  /** Brief materialization countdown after entering a boss arena zone. */
  bossRevealSeconds?: number;
  bossRuntime?: BossEncounterRuntime;
  /** Radius of the sacred arena zone centered on `homePoint` that awakens the boss. */
  bossZoneRadius?: number;
  burnDamagePerSecond: number;
  burnRemainingSeconds: number;
  /** Optional additive burn stack count (e.g. from Wildfire Phantoms, capped at `MAX_BURN_STACKS`). */
  burnStacks?: number;
  burnTickAccumulator: number;
  chillRemainingSeconds: number;
  confusionBuildup: number;
  confusionRemainingSeconds: number;
  construct?: EnemyConstructBlueprint;
  /** Optional authored content definition identifier bound to this enemy. */
  contentDefId?: string;
  /** Optional drop table entries emitted/referenced on defeat. */
  dropTable?: Array<{ contentId: string; weight: number }>;
  /** Optional encounter identifier recorded in `defeatedEncounterIds` on defeat. */
  encounterId?: string;
  /** Optional reward identifier granted when an encounter boss is defeated. */
  encounterRewardId?: string;
  /** Optional explicit XP reward for defeating an encounter boss. */
  encounterRewardXp?: number;
  facing: -1 | 1;
  /** Fixed gameplay hitbox/footprint radius independent of art dimensions. */
  footprintRadius?: number;
  health: number;
  hitFlashSeconds: number;
  hitRecoilDir: GridPoint;
  homePoint: GridPoint;
  /** Optional safe icon URL for HUD or minimap displays. */
  iconUrl?: string;
  id: string;
  isAlpha: boolean;
  isBoss: boolean;
  kind: EnemyArchetype["kind"];
  marks: EnemyMark[];
  maxHealth: number;
  /** Optional contagious mycelium infection that deals continual damage and spreads to nearby enemies. */
  myceliumInfection?: MyceliumInfectionState;
  name: string;
  /** Optional coordinated pack identifier sharing aggro callouts. */
  packId?: string;
  /** Optional tactical role inside the pack used to stagger opening telegraphs. */
  packRole?: EnemyPackRole;
  patrolPhase: number;
  poisonDamagePerSecond: number;
  poisonRemainingSeconds: number;
  poisonStacks: number;
  poisonTickAccumulator: number;
  position: GridPoint;
  /** Optional elemental/damage resistances (`0.0` neutral, `0.5` = 50% reduced, negative = vulnerable). */
  resistances?: Record<string, number>;
  ring: 1 | 2 | 3;
  stunRemainingSeconds: number;
  /** Total duration of the current telegraph wind-up (for smooth progress UI). */
  telegraphDurationSeconds?: number;
  /** Active multi-pattern Alpha guardian attack kind being telegraphed. */
  telegraphKind?:
    | "ember-volley"
    | "bramble-snare"
    | "thorn-lunge"
    | "glacier-cleave"
    | "frost-nova"
    | "ice-charge"
    | "magma-slam"
    | "cinder-fissure"
    | "ember-charge"
    | "solar-feather-fan"
    | "phoenix-dive"
    | "supernova-ring";
  /** Radius of a telegraphed AoE ring attack (e.g. Bramble Snare). */
  telegraphRadius?: number;
  telegraphRemainingSeconds: number;
  telegraphTarget: GridPoint | null;
  /** Optional boss encounter trigger radius in world tiles. */
  triggerRadius?: number;
  /** Phase IDs from `bossPhases` that have already triggered (strictly once per phase). */
  triggeredPhaseIds?: string[];
  velocity: GridPoint;
  /** Policy governing whether defeating this boss triggers region victory or only encounter reward. */
  victoryPolicy?: "encounter-reward" | "region-victory";
  /** Optional renderer-neutral visual set overriding procedural art. */
  visualSet?: VisualSetDefinition;
}

/** Optional gameplay effects granted when picking up a custom/sandbox world item. */
export interface ItemPickupEffects {
  auraIds?: readonly AuraCatalogId[];
  auraModifiers?: readonly AuraModifier[];
  companionModifiers?: readonly CompanionModifier[];
  cooldownRefundRules?: readonly CooldownRefundRule[];
  meleeModifiers?: readonly MeleeModifier[];
  passives?: readonly PassiveDefinition[];
  passiveTriggers?: readonly PassiveTriggerDefinition[];
  rangedModifiers?: readonly ProjectileModifier[];
}

/** Runtime item definition extending `ItemDefinition` with optional studio metadata. */
export interface CollectedItemDefinition extends ItemDefinition {
  /** IDs of `PASSIVE_CATALOG` passives granted by this relic so dropping removes & transfers them cleanly. */
  attachedPassiveIds?: readonly string[];
  contentDefId?: string;
  iconUrl?: string;
  itemKind?: "consumable" | "equipment" | "quest" | "relic";
  maxStacks?: number;
  persistOnDeath?: boolean;
}

/** Custom authored evolution choice registered by a `contentStudio` `evolution` adapter. */
export interface CustomEvolutionChoice {
  accentColor: string;
  affinityLabel: string;
  branchId: string;
  contentDefId: string;
  description: string;
  iconUrl?: string;
  name: string;
  parentBranch: AffinityPath | "any";
  statMultipliers: Record<string, number>;
  tier: number;
  unlockLevel: number;
  visualSet: VisualSetDefinition;
}

/** Flat stat bonuses optionally carried by a custom passive/aura while active. */
export interface CustomPassiveStatBonuses {
  attackBonus?: number;
  defenseBonus?: number;
  maxHealthBonus?: number;
  moveSpeedBonus?: number;
}

/** Custom authored passive or aura grant registered by a `contentStudio` `passive` adapter. */
export interface CustomPassiveGrant {
  auraId?: AuraCatalogId;
  contentDefId: string;
  durationSeconds?: number;
  iconUrl?: string;
  id: string;
  maxStacks?: number;
  mode: "new" | "reskin";
  name: string;
  passive?: PassiveDefinition;
  statBonuses?: CustomPassiveStatBonuses;
  targetId?: string;
  visualSet: VisualSetDefinition;
}

/** Live custom passive currently active on the player (clears cleanly on expiry/reset). */
export interface ActiveCustomPassive extends CustomPassiveGrant {
  remainingSeconds?: number;
  stacks: number;
}

/** Weighted drop-table entry associated with an authored enemy or boss. */
export interface CustomEnemyDropEntry {
  contentId: string;
  weight: number;
}

/** Health-gated phase runtime specification for an authored boss encounter. */
export interface CustomBossPhaseRuntime {
  abilityIds: string[];
  hpThresholdRatio: number;
  id: string;
  name: string;
  phaseIndex: number;
  visualSlotOverride?: string;
}

/** Hydrated custom enemy or elite spawn descriptor produced by `encounterAdapters`. */
export interface CustomEnemySpawn {
  blueprint: EnemyConstructBlueprint;
  contentDefId: string;
  dropTable?: CustomEnemyDropEntry[];
  /** Gameplay hitbox/footprint radius independent of rendered art dimensions. */
  footprintRadius: number;
  iconUrl?: string;
  id: string;
  isAlpha: boolean;
  point: GridPoint;
  resistances?: Record<string, number>;
  ring: 1 | 2 | 3;
  visualSet: VisualSetDefinition;
}

/** Hydrated custom boss encounter spawn descriptor produced by `encounterAdapters`. */
export interface CustomBossEncounterSpawn {
  arenaCenter: GridPoint;
  arenaRadius: number;
  bossConstruct: BossConstructBlueprint;
  contentDefId: string;
  dropTable?: CustomEnemyDropEntry[];
  encounterId: string;
  /** Gameplay hitbox/footprint radius independent of rendered art dimensions. */
  footprintRadius: number;
  healthBarName: string;
  iconUrl?: string;
  id: string;
  phases: CustomBossPhaseRuntime[];
  point: GridPoint;
  rewardId?: string;
  rewardXp: number;
  ring: 1 | 2 | 3;
  triggerRadius: number;
  victoryPolicy: "encounter-reward" | "region-victory";
  visualSet: VisualSetDefinition;
}

/** Custom companion spawn descriptor hydrated by a `contentStudio` `companion` adapter. */
export interface CustomCompanionSpawn {
  archetypeId: CompanionArchetypeId;
  attackDamage: number;
  attackRange: number;
  color: string;
  combatRole: CompanionCombatRole;
  contentDefId: string;
  followDistance?: number;
  iconUrl?: string;
  id: string;
  lifetimeSeconds?: number;
  maxHealth: number;
  moveSpeed: number;
  name: string;
  point: GridPoint;
  visualSet: VisualSetDefinition;
}

/** Repeat policy for interactable custom world props (shrines, NPCs, lore markers). */
export type PropRepeatPolicy = "once" | "repeatable";

/** Tiling configuration for a custom terrain layer. */
export interface CustomTerrainTiling {
  repeatX: boolean;
  repeatY: boolean;
  tileHeight: number;
  tileWidth: number;
}

/**
 * Hydrated custom terrain layer produced by `worldAdapters`.
 * Structurally compatible with `GridPlaneCanvas`'s `CustomTerrainLayer`.
 */
export interface CustomTerrainLayerRuntime {
  contentDefId: string;
  /** Decorative layers must default to `false`. */
  hasCollision: boolean;
  iconUrl?: string;
  id: string;
  layer: "terrain-bg" | "terrain-fg";
  layerOrder: number;
  name: string;
  parallax: number;
  position: GridPoint;
  scaleWorldUnits?: number;
  slotName?: string;
  /** Optional walkable surface override inside `worldBounds`. */
  surfaceMaterial: GroundSurface | null;
  tiling: CustomTerrainTiling;
  visualSet: VisualSetDefinition;
  worldBounds: GridBounds;
}

/** Safety diagnostic emitted when a colliding prop obstructs spawn or a key route. */
export interface PropPlacementSafetyIssue {
  code: "BLOCKS_BRIDGE_CORRIDOR" | "BLOCKS_ORIGIN_SPAWN";
  distance: number;
  message: string;
  minSafeDistance: number;
}

/** Outcome of validating a custom prop placement against spawn and route clearances. */
export interface PropPlacementSafetyResult {
  issues: PropPlacementSafetyIssue[];
  safe: boolean;
  warnings: string[];
}

/**
 * Hydrated custom world prop (obstacle, shrine, NPC, or lore marker) produced by `worldAdapters`.
 * Structurally compatible with `GridPlaneCanvas`'s `CustomWorldProp`.
 */
export interface CustomWorldPropRuntime {
  /** `0` or `undefined` means non-blocking. */
  collisionRadius?: number;
  contentDefId: string;
  /** Ground-plane Y anchor used for walk-behind depth sorting (`actor.y > depthAnchorY` = behind). */
  depthAnchorY: number;
  destructible: boolean;
  hasCollision: boolean;
  iconUrl?: string;
  id: string;
  interactable: boolean;
  interactionRadius: number;
  interactionTag?: string;
  loreText?: string;
  maxHealth?: number;
  name: string;
  placementSafety?: PropPlacementSafetyResult;
  position: GridPoint;
  promptText?: string;
  repeatPolicy: PropRepeatPolicy;
  rewardContentId?: string;
  scaleWorldUnits?: number;
  slotName?: string;
  visualSet: VisualSetDefinition;
}

/** Physical Evolution Gem orb dropped near the player at Lv. 10, 20, or 30. */
export interface WorldEvolutionGemPickup {
  affinity: AffinityPath;
  color: string;
  /** Optional Tier-2 / Tier-3 branching form ID (undefined for Tier-1 Lv. 10 base forms). */
  formId?: string;
  id: string;
  label: string;
  /** Which circular orb sprite variation to display (`ember` | `frost` | `verdant`). */
  orbVariant: AffinityPath;
  point: GridPoint;
  tier: 1 | 2 | 3;
}

/** Uncollected backpack treasure, supply, or consumable pickup dropped in the world. */
export interface WorldLootPickup {
  definition: BackpackItemDefinition;
  id: string;
  instanceData?: BackpackInstanceData;
  point: GridPoint;
  quantity: number;
}

/** Uncollected world item pickup. */
export interface WorldItemPickup {
  guardianId?: string;
  /** Optional authored content definition identifier bound to this pickup. */
  contentDefId?: string;
  /** Optional custom passive/aura granted when collecting this pickup. */
  customPassive?: CustomPassiveGrant;
  hidden: boolean;
  /** Optional safe icon URL for HUD/tooltip previews. */
  iconUrl?: string;
  id: string;
  item: CollectedItemDefinition;
  /** Optional item category (`consumable`, `relic`, `equipment`, `quest`). */
  itemKind?: "consumable" | "equipment" | "quest" | "relic";
  /** Optional maximum stack count enforced when collecting this item. */
  maxStacks?: number;
  onPickup?: ItemPickupEffects;
  point: GridPoint;
  /** Optional renderer-neutral visual set overriding the pedestal emblem. */
  visualSet?: VisualSetDefinition;
}

/** Uncollected wild boost shrine. */
export interface WorldBoostPickup {
  boost: BoostDefinition;
  /** Optional authored content definition identifier bound to this shrine. */
  contentDefId?: string;
  /** Optional safe icon URL for HUD/tooltip previews. */
  iconUrl?: string;
  id: string;
  point: GridPoint;
  /** Optional renderer-neutral visual set overriding the altar prism. */
  visualSet?: VisualSetDefinition;
}

/** Short-lived visual record of a defeated enemy playing its death animation. */
export interface DyingEnemy {
  /** Original live enemy ID so guarded relics can wait for the death fade. */
  enemyId?: string;
  /** When true, holds spoils/relic unlock until the full death animation fades out. */
  deferDropUntilComplete?: boolean;
  /** Whether the defeated enemy was an Alpha Relic Guardian. */
  isAlpha?: boolean;
  /** Cleared once spoils and weapon/gem drops are spawned. */
  pendingDrop?: { enemyId: string; isAlpha: boolean };
  /** Preserved Enemy Lab accent color for consistent death visuals. */
  accentColor?: string;
  /** Preserved Enemy Lab body shape so dying animation matches the living silhouette. */
  bodyShape?: EnemyBodyShape;
  durationSeconds: number;
  facing: -1 | 1;
  id: string;
  isBoss: boolean;
  kind: EnemyArchetype["kind"];
  knockbackDir: GridPoint;
  position: GridPoint;
  remainingSeconds: number;
  seed: number;
  /** Optional renderer-neutral visual set preserved for death-slot playback. */
  visualSet?: VisualSetDefinition;
}

/** Active melee slash, radial Ink Nova, hit spark, death burst, or golden level-up shockwave. */
export interface ActiveAttackEffect {
  affinity: AffinityPath | null;
  angle: number;
  /** Optional parabolic flight path for lobbed projectiles (e.g. volcano fireballs). */
  arc?: { from: GridPoint; peakHeight: number; to: GridPoint };
  color: string;
  durationSeconds: number;
  id: string;
  kind:
    | "death"
    | "evolution"
    | "hit-spark"
    | "levelup"
    | "nova"
    | "player-hit"
    | "ranged-cast"
    | "slash";
  origin: GridPoint;
  /** Draws the burst closing in instead of spreading out, for pulls. */
  contracts?: boolean;
  radius: number;
  /** Optional ranged weapon key rendered in the player's hands during `"ranged-cast"`. */
  rangedWeaponKind?: RangedWeaponKind;
  remainingSeconds: number;
  /** Optional fixed width scale (world units) forcing a single rising spire instead of a mini-cluster ring. */
  singleSpriteScale?: number;
  sweepDirection?: -1 | 1;
  variant?: "combo-1" | "combo-2" | "dash-strike" | "finisher";
  /** Optional boss particle slot override (e.g. `"shockwave-ring"`). */
  visualParticleSlot?: string;
  /** Optional boss visual key owning custom particle art (e.g. `"mossroot-golem"`). */
  visualSourceKey?: string;
  weaponKind?: MeleeWeaponKind;
}

/** Enemy projectile traveling across the world. */
export interface EnemyProjectile {
  boomerangOrigin?: GridPoint;
  boomerangReturning?: boolean;
  color: string;
  damage: number;
  distanceTraveled?: number;
  homingTurnRate?: number;
  id: string;
  maxRange?: number;
  piercing?: boolean;
  position: GridPoint;
  radius: number;
  remainingSeconds: number;
  /** Optional sticky web patch spawned when this projectile expires or hits. */
  spawnWebOnHit?: boolean;
  /** Optional slow duration (seconds) applied to the player on hit. */
  slowDurationSeconds?: number;
  /** Optional sticky slow fraction (`0`..`0.75`) applied to the player on hit. */
  slowRatio?: number;
  velocity: GridPoint;
  /** Optional boss particle slot override (e.g. `"bramble-web-projectile"`). */
  visualParticleSlot?: string;
  /** Optional boss visual key owning custom particle art (e.g. `"mossroot-golem"`). */
  visualSourceKey?: string;
}

/** Energy shard knocked off enemies in combat; magnetically pulled into the player to fuel abilities. */
export interface CombatShard {
  color: string;
  id: string;
  manaValue: number;
  position: GridPoint;
  remainingSeconds: number;
  velocity: GridPoint;
}

/** Short-lived floating combat/XP/pickup text in world space. */
export interface FloatingText {
  color: string;
  durationSeconds: number;
  emphasis: "heavy" | "normal" | "player-hurt";
  id: string;
  point: GridPoint;
  remainingSeconds: number;
  text: string;
}

/** High-level run status (`"downed"` occurs in co-op while teammates are still alive). */
export type RunStatus = "dead" | "downed" | "playing" | "victory";

/**
 * Whether the player can move, attack, and cast for the given run status.
 * Solo `"victory"` stays controllable so players can keep wandering after defeating the boss.
 * @param runStatus - Current run lifecycle status
 * @param isOnline - True when an authoritative online room owns the run
 * @returns `true` if player controls should be accepted
 */
export function isRunControllable(
  runStatus: RunStatus,
  isOnline = false,
): boolean {
  if (isOnline) {
    return runStatus === "playing";
  }
  return runStatus === "playing" || runStatus === "victory";
}

/** Destination inside the Wanderer's Journal when clicking a notification. */
export type ToastTarget =
  | { page: "Character" }
  | {
      gemId?: string;
      page: "Weapons";
      socketIndex?: 0 | 1 | 2;
      weaponBaseId?: string;
      weaponInstanceId?: string;
    }
  | {
      customPassiveId?: string;
      page: "Boosts";
      passiveId?: string;
      relicId?: string;
    }
  | {
      itemId?: string;
      page: "Pack";
    };

/** Banner/notification message displayed in the top-right feed and bell history. */
export interface DiscoveryToast {
  accentColor: string;
  body: string;
  id?: string;
  remainingSeconds: number;
  target?: ToastTarget;
  title: string;
}

/** Summary counters tracked for the current run (reset completely on death). */
export interface RunStats {
  bossDefeated: boolean;
  enemiesDefeated: number;
  itemsFound: number;
  loreFound: number;
}

/** Classify the struck body before death removes it from the simulation. */
export function enemyImpactMaterial(
  enemy: EnemyInstance,
): Extract<GameplayEvent, `impact-${string}`> | undefined {
  const art = enemy.visualSet?.id;
  if (art?.endsWith("-slime")) return "impact-gel";
  if (
    art?.endsWith("-stoneback-mimic") ||
    art?.endsWith("-golem") ||
    art?.endsWith("-monolith")
  )
    return "impact-stone";
  if (
    art?.endsWith("-rootcaller") ||
    art?.endsWith("-bramble-sprite") ||
    art?.endsWith("-mushroom-archer")
  )
    return "impact-wood";
  if (!enemy.construct && enemy.kind === "slime") return "impact-gel";
  return undefined;
}

/** Discrete gameplay events emitted during a tick for sound/UI hooks. */
export type GameplayEvent =
  | EvolutionCue
  | "ability-cast"
  | "attack"
  | "boss-awakened"
  | "boss-dash"
  | "boss-defeated"
  | "boss-donut-ring"
  | "boss-fissure"
  | "boss-leap"
  | "boss-roar"
  | "boss-slam"
  | "combo-finisher"
  | "crit"
  | "dash-strike"
  | "impact-gel"
  | "impact-wood"
  | "impact-stone"
  | "enemy-hit"
  | "enemy-killed"
  | "level-up"
  | "lore"
  | "mark-detonated"
  | "nova"
  | "npc-interacted"
  | "npc-purchase"
  | "npc-sell"
  | "npc-service"
  | "pickup"
  | "player-dodged"
  | "player-hurt"
  | "player-parried"
  | "player-reflected"
  | "projectile-recalled"
  | "ranged-attack";

/** Complete pure gameplay loop state for a single run. */
export interface GameplayState {
  wildsSeed?: number;
  /** Recorded actor position on isolated study frames only. */
  studyPosition?: GridPoint;
  abilityCharges: Record<string, AbilityChargeState>;
  abilityCooldowns: Record<string, number>;
  activeAuras: AuraInstance[];
  /** Live custom passives/auras granted by content releases. */
  activeCustomPassives?: ActiveCustomPassive[];
  activeEffects: ActiveAttackEffect[];
  affinityPath: AffinityPath | null;
  allocatedStats: AllocatedStats;
  attackBufferSeconds: number;
  attackCooldownSeconds: number;
  /** Slot-based backpack storing valuables, ingredients, consumables, keys, and quest items. */
  backpack?: BackpackState;
  auraModifiers: AuraModifier[];
  boostPickups: WorldBoostPickup[];
  bufferedAttackAim: GridPoint;
  /** Preserved hold-to-charge ratio (`[0, 1]`) for a buffered basic melee release. */
  bufferedAttackChargeRatio?: number;
  /** Selected custom evolution choice id (locks branch until reset). */
  chosenCustomEvolutionId?: string | null;
  collectedItems: CollectedItemDefinition[];
  /** Active energy shards knocked loose in combat that magnetically refill mana. */
  combatShards?: CombatShard[];
  comboResetSeconds: number;
  comboStep: 1 | 2 | 3;
  companionModifiers: CompanionModifier[];
  companions: CompanionInstance[];
  cooldownRefundCooldowns: Record<string, number>;
  cooldownRefundRules: CooldownRefundRule[];
  /** Display name of the currently active/visible boss encounter for HUD bars. */
  activeBossName?: string;
  /** Hydrated custom boss encounters available from an active release overlay. */
  customBossEncounters?: CustomBossEncounterSpawn[];
  /** Hydrated custom companion spawns available from an active release overlay. */
  customCompanionSpawns?: CustomCompanionSpawn[];
  /** Hydrated custom enemy/elite spawns available from an active release overlay. */
  customEnemySpawns?: CustomEnemySpawn[];
  /** Hydrated custom evolution choices available from an active release overlay. */
  customEvolutions?: CustomEvolutionChoice[];
  /** Hydrated custom passive/aura grants available from an active release overlay. */
  customPassives?: CustomPassiveGrant[];
  /** Currently open NPC interaction session (shop, dialogue, service, or custom). */
  activeNpcInteraction?: ActiveNpcInteraction | null;
  /** Hydrated custom world props available from an active release overlay. */
  customProps?: CustomWorldPropRuntime[];
  /** Hydrated custom terrain layers available from an active release overlay. */
  customTerrainLayers?: CustomTerrainLayerRuntime[];
  /** Encounter IDs of custom bosses already defeated this run (rewards awarded once). */
  defeatedEncounterIds?: string[];
  /** IDs of custom interactable props discovered during this run. */
  discoveredCustomPropIds?: string[];
  discoveredLoreIds: string[];
  dyingEnemies: DyingEnemy[];
  enemies: EnemyInstance[];
  equippedAbilities: ActiveAbilityDefinition[];
  equippedAbilitySlotMap?: Partial<
    Record<HotbarSlotIndex, ActiveAbilityDefinition>
  >;
  /** Custom movement ability replacing the default Space dodge dash. */
  equippedMovementAbility?: ActiveAbilityDefinition;
  /** Active branching evolution form ID (`ember-titan`, `frost-monarch`, etc.) or `null`. */
  evolutionFormId?: string | null;
  /** Queued evolution skill steps and resting Echoes. */
  evolutionRuntime?: EvolutionRuntimeState;
  /** Current egg evolution tier (`0` base, `1` Lv.5, `2` Lv.10, `3` Lv.15). */
  evolutionTier: EvolutionTier;
  /** Selected Tier-2 (Lv. 10) specialization form ID, compounded into Tier-3. */
  evolutionTier2FormId?: string | null;
  /** Selected Tier-3 (Lv. 15) apex ascension form ID. */
  evolutionTier3FormId?: string | null;
  floatingTexts: FloatingText[];
  foragePickups: ForageSpot[];
  groundHazards: GroundHazard[];
  hitStopSeconds: number;
  itemPickups: WorldItemPickup[];
  level: number;
  levelUpCelebrationSeconds: number;
  maxCompanions: number;
  meleeModifiers: MeleeModifier[];
  /** Active non-player interactable characters and objects in the world. */
  npcs?: NpcInstance[];
  /** Multi-currency player wallet used by shop-like NPC constructs. */
  wallet?: PlayerWallet;
  /** Per-run key-value flags used for NPC availability, dialogue, and quest gating. */
  worldFlags?: NpcWorldFlags;
  nextEffectId: number;
  novaBufferSeconds: number;
  novaCooldownSeconds: number;
  /** Active tactical formation for companions (`flank`, `vanguard`, `orbit`, `ring`). */
  packFormation?: PackFormation;
  passives: PassiveDefinition[];
  passiveTriggers: PassiveTriggerDefinition[];
  pendingEvolutionChoice: boolean;
  pendingMeleeStrikes: PendingMeleeStrike[];
  pendingProjectiles: PendingProjectileSpawn[];
  /** Internal debounce preventing one dodge from triggering multiple Perfect Dodge rewards. */
  perfectDodgeCooldownSeconds?: number;
  /** Remaining empower window after dodging through an enemy attack (+35% next melee strike). */
  perfectDodgeEmpowerSeconds?: number;
  playerBarrier: PlayerBarrierState;
  playerDefenseState: PlayerDefensiveState;
  playerHurtDir: GridPoint;
  playerHurtFlashSeconds: number;
  playerInvulnSeconds: number;
  playerProjectiles: PlayerProjectile[];
  /** Art-only player skin visual set (never modifies combat stats). */
  playerVisualSet?: VisualSetDefinition;
  powerLab?: PowerLabRuntimeState;
  projectiles: EnemyProjectile[];
  rangedCooldownSeconds: number;
  rangedModifiers: ProjectileModifier[];
  runStats: RunStats;
  runStatus: RunStatus;
  screenShakeIntensity: number;
  screenShakeSeconds: number;
  stats: DerivedCharacterStats;
  toast: DiscoveryToast | null;
  triggerCooldowns: Record<string, number>;
  unlockedAbilities: BoostAbilityId[];
  unspentStatPoints: number;
  /** Owned base weapons (3 gem sockets each) and loose gem pouch. */
  weaponArsenal?: WeaponArsenalState;
  /** Uncollected base weapon pickups in the world. */
  weaponPickups?: WorldWeaponPickup[];
  /** Uncollected gem pickups in the world. */
  gemPickups?: WorldGemPickup[];
  /** Uncollected Evolution Gem orbs dropped near the player at Lv. 10, 20, and 30. */
  evolutionGemPickups?: WorldEvolutionGemPickup[];
  /** Uncollected backpack treasures, supplies, and consumables dropped in the world. */
  lootPickups?: WorldLootPickup[];
  xp: number;
  xpToNextLevel: number;
}

/** Result returned by `stepGameplayLoop`. */
export interface GameplayStepResult {
  enemyActions?: WanderersEnemyAction[];
  domainEvents?: WanderersDomainEvent[];
  events: GameplayEvent[];
  gameplay: GameplayState;
  lungeDirection?: GridPoint;
  lungeDistance?: number;
  playerDamageTaken: number;
  playerHealAmount: number;
  playerManaRefund?: number;
  playerPositionOverride?: GridPoint;
  playerPositionOverrideIgnoresInterior?: boolean;
  /** True when dashing into a Frost Crystal Pylon reset the player's dodge cooldown. */
  resetDodgeCooldown?: boolean;
}

// Hades-inspired deliberate starting cadence (Jab 0.40s -> Cross 0.38s -> Haymaker 0.62s)
// so punches have real commitment and enemies have time to telegraph. Dash cancels recovery.
export const BASIC_ATTACK_COOLDOWN_SECONDS = 0.4;
export const COMBO_FINISHER_COOLDOWN_SECONDS = 0.62;
export const ATTACK_BUFFER_SECONDS = 0.14;
export const NOVA_BUFFER_SECONDS = 0.15;
export const COMBO_WINDOW_SECONDS = 1.0;
export const DASH_STRIKE_WINDOW_SECONDS = 0.16;
export const BASIC_ATTACK_RANGE = 1.95;
export const DASH_STRIKE_RANGE = 2.5;
export const BASIC_ATTACK_HALF_ANGLE_RAD = 0.42;
export const INK_NOVA_COOLDOWN_SECONDS = 3.5;
export const INK_NOVA_MANA_COST = 30;
export const INK_NOVA_RADIUS = 3.5;
export const ENEMY_HIT_FLASH_SECONDS = 0.24;
export const PLAYER_HURT_FLASH_SECONDS = 0.42;
export const PLAYER_HURT_HITSTOP_SECONDS = 0.045;
export const ENEMY_DEATH_DURATION_SECONDS = 0.68;
export const ALPHA_DEATH_DURATION_SECONDS = 1.85;
export const BOSS_DEATH_DURATION_SECONDS = 1.2;
export const ENEMY_DEATH_HITSTOP_SECONDS = 0.055;
export const BOSS_DEATH_HITSTOP_SECONDS = 0.13;
export const PERFECT_DODGE_MANA_REFUND = 25;
export const PERFECT_DODGE_EMPOWER_SECONDS = 2.2;
export const PERFECT_DODGE_DAMAGE_MULTIPLIER = 1.35;
export const PERFECT_DODGE_COOLDOWN_SECONDS = 0.35;
export const PERFECT_DODGE_HITSTOP_SECONDS = 0.03;
export const COMBAT_SHARD_LIFETIME_SECONDS = 9;
export const COMBAT_SHARD_MAGNET_RADIUS = 2.75;
export const COMBAT_SHARD_COLLECT_RADIUS = 0.65;
export const COMBAT_SHARD_HIT_MANA = 10;
export const COMBAT_SHARD_KILL_MANA = 12;
