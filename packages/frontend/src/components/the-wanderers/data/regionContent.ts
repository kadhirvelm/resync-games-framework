import type { GridPoint } from "../logic/wandererSimulation";

/** Evolution affinity path chosen by picking 1 of 3 options at a wild boost altar. */
export type AffinityPath = "ember" | "frost" | "verdant";

/** One of the three branching evolution choices offered by a Wild Evolution Boost. */
export interface EvolutionChoiceOption {
  accentBg: string;
  color: string;
  id: AffinityPath;
  mechanicalNote: string;
  name: string;
  scaleLabel: string;
  tagline: string;
  visualNote: string;
}

/** Evolution paths offered when touching a Wild Evolution Altar. */
export const EVOLUTION_CHOICES: readonly EvolutionChoiceOption[] = [
  {
    accentBg: "#ffedd5",
    color: "#f97316",
    id: "ember",
    mechanicalNote:
      "A living hearth of roaring cinders—slow to step, devastating when it lands.",
    name: "Ember Giant",
    scaleLabel: "Heavy (118%)",
    tagline: "Towering apex bruiser",
    visualNote: "Blazing flame horns, heavy frame & ember aura",
  },
  {
    accentBg: "#e0f2fe",
    color: "#38bdf8",
    id: "frost",
    mechanicalNote:
      "Light as drifting snow and sharp as icicles, dancing just beyond every swing.",
    name: "Frost Wisp",
    scaleLabel: "Nimble (88%)",
    tagline: "Swift crystal-ringed striker",
    visualNote: "Orbiting ice shards, compact agile form & frost halo",
  },
  {
    accentBg: "#dcfce7",
    color: "#22c55e",
    id: "verdant",
    mechanicalNote:
      "Antlered spirit of the deep meadow whose roots drink life straight from every foe.",
    name: "Earth Warden",
    scaleLabel: "Sturdy (106%)",
    tagline: "Antlered meadow guardian",
    visualNote: "Sprouting leaf antlers, emerald wreath & drifting spores",
  },
];

/** Active boost ability identifiers mapped onto the bottom ability bar. */
export type BoostAbilityId = "ink-nova";

/** Rarity tier for curated world relics. */
export type ItemRarity = "rare" | "relic";

/** Fixed-upgrade item found in the world (same bonus every run). */
export interface ItemDefinition {
  wildsTrait?: "ambush" | "hunt" | "tempo" | "breaker" | "giant";
  attackBonus: number;
  color: string;
  description: string;
  flavor: string;
  id: string;
  maxHealthBonus: number;
  moveSpeedBonus: number;
  name: string;
  rarity: ItemRarity;
  shortTag: string;
}

/** Static placement of a world item on the map. */
export interface WorldItemSpawn {
  guardianId?: string;
  hidden?: boolean;
  id: string;
  itemId: string;
  point: GridPoint;
}

/** Wild boost that grants either a branching affinity evolution or an active ability. */
export interface BoostDefinition {
  abilityId?: BoostAbilityId;
  affinity?: AffinityPath;
  color: string;
  description: string;
  id: string;
  kind: "ability" | "evolution";
  name: string;
  shortTag: string;
}

/** Static placement of a wild boost shrine on the map. */
export interface WorldBoostSpawn {
  boostId: string;
  id: string;
  point: GridPoint;
}

/** Curated enemy archetype definition. */
export interface EnemyArchetype {
  aggroRadius: number;
  attackCooldownSeconds: number;
  attackDamage: number;
  attackRange: number;
  bodyColor: string;
  isBoss: boolean;
  kind: "meadow-boss" | "slime" | "sprite";
  leashRadius: number;
  maxHealth: number;
  moveSpeed: number;
  name: string;
  projectileSpeed: number;
  radius: number;
  ring: 1 | 2 | 3;
  slamRadius: number;
  telegraphSeconds: number;
  xpReward: number;
}

/** Tactical combat role inside a coordinated enemy pack. */
export type EnemyPackRole =
  "frontline" | "backline" | "flanker" | "support" | "leader";

/** Static enemy placement in the curated region. */
export interface WorldEnemySpawn {
  /** Radius of the sacred arena circle that must be entered to awaken a boss. */
  arenaRadius?: number;
  /** Optional encounter identifier recorded in `defeatedEncounterIds` on defeat. */
  encounterId?: string;
  /** Optional reward label announced when defeating this encounter boss. */
  encounterRewardId?: string;
  id: string;
  isAlpha?: boolean;
  kind: EnemyArchetype["kind"];
  /** Optional coordinated pack identifier sharing aggro callouts. */
  packId?: string;
  /** Optional tactical role inside the pack used to stagger opening telegraphs. */
  packRole?: EnemyPackRole;
  point: GridPoint;
  /** Policy governing whether defeating this boss ends the run or unseals progression. */
  victoryPolicy?: "encounter-reward" | "region-victory";
  /** Optional hand-drawn enemy visual set key bound on spawn. */
  visualSetKey?:
    | "moss-slime"
    | "frost-slime"
    | "ember-slime"
    | "alpha-bramble-sprite";
  /** Optional explicit base XP reward override (doubled automatically when `isAlpha` is true). */
  xpRewardOverride?: number;
}

/** Placement of a curated Enemy Lab construct preset in an outer zone. */
export interface WorldConstructEnemySpawn {
  /** Optional biome-themed accent color override. */
  accentColorOverride?: string;
  /** Optional ring-balanced attack damage multiplier. */
  damageScale?: number;
  /** Optional biome-themed health multiplier. */
  healthScale?: number;
  id: string;
  /** Marks this construct as a regional Alpha elite (+1 bonus stat point & 2× XP). */
  isAlpha?: boolean;
  /** Optional biome-themed display name override. */
  nameOverride?: string;
  /** Optional coordinated pack identifier sharing aggro callouts. */
  packId?: string;
  /** Optional tactical role inside the pack used to stagger opening telegraphs. */
  packRole?: EnemyPackRole;
  point: GridPoint;
  presetId: string;
  ring: 1 | 2 | 3;
  /** Optional biome-themed visual scale override. */
  scaleOverride?: number;
  /** Optional hand-drawn enemy visual set key overriding the procedural body shape. */
  visualSetKey?:
    | "moss-slime"
    | "frost-slime"
    | "ember-slime"
    | "alpha-bramble-sprite"
    | "mushroom-archer"
    | "rootcaller"
    | "loam-burrower"
    | "stoneback-mimic";
  /** Optional explicit base XP reward override (doubled automatically when `isAlpha` is true). */
  xpRewardOverride?: number;
}

/** Placement of a curated Boss Lab multi-phase boss in an outer zone. */
export interface WorldConstructBossSpawn {
  /** Optional biome-themed accent color override. */
  accentColorOverride?: string;
  /** Radius of the sacred arena circle that must be entered to awaken the boss. */
  arenaRadius?: number;
  /** Optional attack damage multiplier for region boss parity. */
  damageScale?: number;
  encounterId: string;
  /** Optional max health multiplier for region boss parity. */
  healthScale?: number;
  id: string;
  /** Optional biome-themed display name override. */
  nameOverride?: string;
  point: GridPoint;
  presetId: string;
  rewardId: string;
  /** Optional biome-themed boss subtitle override. */
  subtitleOverride?: string;
  /** Policy governing whether defeating this boss ends the run or unseals progression. */
  victoryPolicy?: "encounter-reward" | "region-victory";
  /** Optional hand-drawn boss visual set key overriding the colossal fallback shape. */
  visualSetKey?: "mossroot-golem";
  /** Optional explicit XP reward override for region boss parity. */
  xpRewardOverride?: number;
}

/** Forageable wild flora cluster or Healing Fountain for sustenance & XP. */
export interface ForageSpot {
  healAmount: number;
  id: string;
  /** `"forage"` (wild flora) or `"fountain"` (stone healing fountain restoring HP & Mana). */
  kind?: "forage" | "fountain";
  /** Optional mana restored on pickup (used by Healing Fountains). */
  manaAmount?: number;
  name: string;
  point: GridPoint;
  xpAmount: number;
}

/** Baked-in world lore marker discovered by walking close to it. */
export interface LoreSpot {
  id: string;
  point: GridPoint;
  radius: number;
  text: string;
  title: string;
}

/**
 * Visual descriptor for character stages 1–4.
 * Hand-drawn stage sprites can replace `spriteSrc` per level later without
 * touching simulation logic.
 */
export interface CharacterVisualStage {
  auraColor: string;
  crestCount: number;
  label: string;
  scaleBonus: number;
  stage: 1 | 2 | 3 | 4;
}

/** Stage 1–4 visual progression table for the base wanderer. */
export const CHARACTER_VISUAL_STAGES: readonly [
  CharacterVisualStage,
  CharacterVisualStage,
  CharacterVisualStage,
  CharacterVisualStage,
] = [
  {
    auraColor: "rgba(232, 156, 61, 0)",
    crestCount: 0,
    label: "Stage I · Wanderer",
    scaleBonus: 1,
    stage: 1,
  },
  {
    auraColor: "rgba(232, 156, 61, 0.22)",
    crestCount: 1,
    label: "Stage II · Seeker",
    scaleBonus: 1.04,
    stage: 2,
  },
  {
    auraColor: "rgba(245, 158, 11, 0.3)",
    crestCount: 2,
    label: "Stage III · Wayfarer",
    scaleBonus: 1.08,
    stage: 3,
  },
  {
    auraColor: "rgba(234, 179, 8, 0.38)",
    crestCount: 3,
    label: "Stage IV · Ascendant",
    scaleBonus: 1.12,
    stage: 4,
  },
];

/** Fixed-upgrade relics curated across the Fire, Frost, and Earth biomes. */
export const REGION_ITEMS: Record<string, ItemDefinition> = {
  // --- Fire Biome (Ember Caldera) ---
  "ashstrider-band": {
    attackBonus: 5,
    color: "#fb923c",
    description: "+5 Attack, +0.55 Speed",
    flavor:
      "A blackened iron cuff still warm to the touch. You feel lighter stepping across loose ash.",
    id: "ashstrider-band",
    maxHealthBonus: 0,
    moveSpeedBonus: 0.55,
    name: "Ashstrider Band",
    rarity: "rare",
    shortTag: "+5 ATK · +0.55 SPD",
  },
  // --- Legacy compatibility relics ---
  "clover-locket": {
    attackBonus: 0,
    color: "#34d399",
    description: "+35 Max HP & full heal burst",
    flavor:
      "A tarnished brass locket enclosing a pressed four-leaf clover. Someone kept it close.",
    id: "clover-locket",
    maxHealthBonus: 35,
    moveSpeedBonus: 0,
    name: "Clover Locket",
    rarity: "rare",
    shortTag: "+35 HP",
  },
  "ember-heart": {
    attackBonus: 10,
    color: "#ea580c",
    description: "+10 Attack, +20 Max HP",
    flavor:
      "A pulsing slag-glass core harvested from the caldera rim. Strikes land with blistering heat.",
    id: "ember-heart",
    maxHealthBonus: 20,
    moveSpeedBonus: 0,
    name: "Ember Heart",
    rarity: "relic",
    shortTag: "+10 ATK · +20 HP",
  },
  // --- Frost Biome (Frostspire Reach) ---
  "frostbite-signet": {
    attackBonus: 6,
    color: "#38bdf8",
    description: "+6 Attack, +0.5 Speed",
    flavor:
      "A pale silver ring etched with crisp six-point frost glyphs that hum against the wind.",
    id: "frostbite-signet",
    maxHealthBonus: 0,
    moveSpeedBonus: 0.5,
    name: "Frostbite Signet",
    rarity: "rare",
    shortTag: "+6 ATK · +0.5 SPD",
  },
  "iron-rebar-blade": {
    attackBonus: 7,
    color: "#f59e0b",
    description: "+7 Attack",
    flavor:
      "A snapped rod of ribbed steel wrapped in cloth tape — surprisingly balanced.",
    id: "iron-rebar-blade",
    maxHealthBonus: 0,
    moveSpeedBonus: 0,
    name: "Ribbed Steel Rod",
    rarity: "rare",
    shortTag: "+7 ATK",
  },
  // --- Earth Biome (Mossroot Hollow) ---
  "ironbark-rod": {
    attackBonus: 10,
    color: "#65a30d",
    description: "+10 Attack, +20 Max HP",
    flavor:
      "Heartwood wrapped in green moss and river-worn stone — swings with crushing weight.",
    id: "ironbark-rod",
    maxHealthBonus: 20,
    moveSpeedBonus: 0,
    name: "Ironbark Rod",
    rarity: "relic",
    shortTag: "+10 ATK · +20 HP",
  },
  "rimeglass-lens": {
    attackBonus: 6,
    color: "#0ea5e9",
    description: "+6 Attack, +40 Max HP",
    flavor:
      "Clear glacial quartz that keeps your head cool when the blizzard closes in.",
    id: "rimeglass-lens",
    maxHealthBonus: 40,
    moveSpeedBonus: 0,
    name: "Rimeglass Lens",
    rarity: "relic",
    shortTag: "+6 ATK · +40 HP",
  },
  "stoneward-locket": {
    attackBonus: 0,
    color: "#22c55e",
    description: "+50 Max HP & heal 50 HP",
    flavor:
      "A heavy bronze locket enclosing pressed moss and a chip of bedrock.",
    id: "stoneward-locket",
    maxHealthBonus: 50,
    moveSpeedBonus: 0,
    name: "Stoneward Locket",
    rarity: "rare",
    shortTag: "+50 HP",
  },
  "sunstone-core": {
    attackBonus: 10,
    color: "#fb923c",
    description: "+10 Attack, +25 Max HP, +0.6 Speed",
    flavor:
      "A warm amber shard humming faintly like distant power lines before a storm.",
    id: "sunstone-core",
    maxHealthBonus: 25,
    moveSpeedBonus: 0.6,
    name: "Sunstone Relic",
    rarity: "relic",
    shortTag: "+10 ATK · +25 HP · +0.6 SPD",
  },
};

/** Curated static rare item pedestals placed inside Treasure & Fountain rooms across the 3 acts. */
export const REGION_ITEM_SPAWNS: readonly WorldItemSpawn[] = [
  // Act 3 · Slag Treasury and Brimstone Crucible
  {
    id: "item-ashstrider-band",
    itemId: "ashstrider-band",
    point: { x: 109, y: 2.0 },
  },
  {
    guardianId: "fire-brute-1",
    id: "item-ember-heart",
    itemId: "ember-heart",
    point: { x: 193, y: 16 },
  },
  // Act 2 · Crystal Vault and Permafrost Bastion
  {
    id: "item-frostbite-signet",
    itemId: "frostbite-signet",
    point: { x: -39, y: 2.0 },
  },
  {
    guardianId: "frost-warden-1",
    id: "item-rimeglass-lens",
    itemId: "rimeglass-lens",
    point: { x: 35, y: 16 },
  },
  // Act 1 · Root Armory and Bramble Thicket
  {
    id: "item-stoneward-locket",
    itemId: "stoneward-locket",
    point: { x: -187, y: 2.0 },
  },
  {
    guardianId: "sprite-3",
    id: "item-ironbark-rod",
    itemId: "ironbark-rod",
    point: { x: -156, y: 18.5 },
  },
];

/** Wild boosts: evolution altar, direct evolution gems, and active abilities. */
export const REGION_BOOSTS: Record<string, BoostDefinition> = {
  "ink-nova": {
    abilityId: "ink-nova",
    color: "#a855f7",
    description: "Unlocks [1] Ink Nova · Burst scales with Base Attack",
    id: "ink-nova",
    kind: "ability",
    name: "Ink Nova",
    shortTag: "[1] Ink Nova",
  },
  "wild-evolution": {
    color: "#eab308",
    description: "Choose an evolution to transform your form & attacks",
    id: "wild-evolution",
    kind: "evolution",
    name: "Evolution Altar",
    shortTag: "Choose Evolution",
  },
};

/** Static boost shrine placements (Evolution Gem removed from Origin Clearing so party evolves together via shared XP at Lv. 10 / 20 / 30). */
export const REGION_BOOST_SPAWNS: readonly WorldBoostSpawn[] = [
  {
    boostId: "ink-nova",
    id: "boost-ink-nova",
    point: { x: -187, y: -12.5 },
  },
];

/** Curated base enemy archetypes (Act 1 Earth — Lv. 1–10 starter curve). */
export const ENEMY_ARCHETYPES: Record<EnemyArchetype["kind"], EnemyArchetype> =
  {
    "meadow-boss": {
      aggroRadius: 15,
      attackCooldownSeconds: 1.85,
      attackDamage: 56,
      attackRange: 3.4,
      bodyColor: "#5c7a49",
      isBoss: true,
      kind: "meadow-boss",
      leashRadius: 22,
      maxHealth: 3200,
      moveSpeed: 2.7,
      name: "Mossroot Golem",
      projectileSpeed: 0,
      radius: 1.15,
      ring: 3,
      slamRadius: 3.4,
      telegraphSeconds: 0.72,
      xpReward: 700,
    },
    slime: {
      aggroRadius: 9.5,
      attackCooldownSeconds: 1.3,
      attackDamage: 11,
      attackRange: 1.35,
      bodyColor: "#63a355",
      isBoss: false,
      kind: "slime",
      leashRadius: 18,
      maxHealth: 52,
      moveSpeed: 1.9,
      name: "Moss Slime",
      projectileSpeed: 0,
      radius: 0.5,
      ring: 1,
      slamRadius: 1.35,
      telegraphSeconds: 0.46,
      xpReward: 80,
    },
    sprite: {
      aggroRadius: 11.5,
      attackCooldownSeconds: 1.7,
      attackDamage: 22,
      attackRange: 5.6,
      bodyColor: "#8b6d46",
      isBoss: false,
      kind: "sprite",
      leashRadius: 20,
      maxHealth: 200,
      moveSpeed: 2.45,
      name: "Bramble Sprite",
      projectileSpeed: 7.2,
      radius: 0.46,
      ring: 3,
      slamRadius: 0,
      telegraphSeconds: 0.52,
      xpReward: 160,
    },
  };

/** Built-in Act 1 (Earth, Lv. 1–10) starter & elite enemies across Mossroot Hollow. */
export const REGION_ENEMY_SPAWNS: readonly WorldEnemySpawn[] = [
  // Room 1A · Mossy Threshold (-224..-198, y ∈ [-15..22])
  // Pack 1A-1 (South Approach Skirmish: 2 Moss Slimes + Mushroom Archer backline)
  {
    id: "slime-1",
    kind: "slime",
    packId: "earth-1a-south-scout",
    packRole: "frontline",
    point: { x: -217, y: -6.5 },
    xpRewardOverride: 40,
  },
  {
    id: "slime-4",
    kind: "slime",
    packId: "earth-1a-south-scout",
    packRole: "frontline",
    point: { x: -213, y: -11.5 },
    xpRewardOverride: 40,
  },
  // Pack 1A-2 (North Gatehouse Guard: 2 Moss Slimes + Loam Burrower flanker)
  {
    id: "slime-2",
    kind: "slime",
    packId: "earth-1a-north-gate",
    packRole: "frontline",
    point: { x: -209, y: 12.0 },
    xpRewardOverride: 40,
  },
  {
    id: "slime-3",
    kind: "slime",
    packId: "earth-1a-north-gate",
    packRole: "frontline",
    point: { x: -202.5, y: 6.5 },
    xpRewardOverride: 40,
  },
  // Room 1C · Bramble Thicket (-176..-148, y ∈ [-22..22]) — Act 1 Relic Guardian Alpha elite (~Lv. 5)
  // Pack 1C-3 (Alpha Grove Retinue: Alpha Bramble Sprite + Rootcaller healer + Mushroom Archer sentry)
  {
    id: "sprite-3",
    isAlpha: true,
    kind: "sprite",
    packId: "earth-1c-alpha-grove",
    packRole: "leader",
    point: { x: -156, y: 15.5 },
    visualSetKey: "alpha-bramble-sprite",
    xpRewardOverride: 140,
  },
];

/** Curated terrain-matched Enemy Lab monsters distributed into synergistic 3-enemy packs across all 3 acts (Lv. 1–10, 10–20, 20–30). */
export const REGION_CONSTRUCT_ENEMY_SPAWNS: readonly WorldConstructEnemySpawn[] =
  [
    // === Act 3 · Fire (Ember Caldera, Lv. 20–30, x ∈ [72, 228]) — 24 enemies (8 packs of 3) ===
    // Room 3A · Ash Gatehouse (72..98, y ∈ [-22..18]) — arrival (75.8, -8.0), chicane x=85 y∈[-5.5, 10], exit (98, -9.5)
    // Pack 3A-1 · Northern Cinder Pincer (Magma Hopper + Ember Impling + Ash Burrower)
    {
      accentColorOverride: "#ea580c",
      damageScale: 4.65,
      healthScale: 30.0,
      id: "fire-impling-1",
      nameOverride: "Ember Impling",
      packId: "fire-3a-north-breach",
      packRole: "flanker",
      point: { x: 79.0, y: 5.5 },
      presetId: "preset-fuse-bomber",
      ring: 1,
      xpRewardOverride: 400,
    },
    {
      accentColorOverride: "#dc2626",
      damageScale: 7.65,
      healthScale: 16.0,
      id: "fire-hopper-1b",
      nameOverride: "Magma Hopper",
      packId: "fire-3a-north-breach",
      packRole: "frontline",
      point: { x: 84.5, y: 13.5 },
      presetId: "preset-cinder-hopper",
      ring: 1,
      xpRewardOverride: 430,
    },
    {
      accentColorOverride: "#c2410c",
      damageScale: 8.1,
      healthScale: 19.5,
      id: "fire-burrower-0",
      nameOverride: "Ash Burrower",
      packId: "fire-3a-north-breach",
      packRole: "flanker",
      point: { x: 91.5, y: 11.5 },
      presetId: "preset-burrow-mole",
      ring: 1,
      xpRewardOverride: 400,
    },
    // Pack 3A-2 · Southern Ash Gatehouse (Magma Hopper + Ember Slime + Brimstone Conduit turret)
    {
      accentColorOverride: "#f97316",
      damageScale: 4.65,
      healthScale: 30.0,
      id: "fire-impling-2",
      nameOverride: "Ember Slime",
      packId: "fire-3a-south-gate",
      packRole: "flanker",
      point: { x: 86.0, y: -14.5 },
      presetId: "preset-fuse-bomber",
      ring: 1,
      visualSetKey: "ember-slime",
      xpRewardOverride: 405,
    },
    {
      accentColorOverride: "#dc2626",
      damageScale: 7.65,
      healthScale: 16.0,
      id: "fire-hopper-1",
      nameOverride: "Magma Hopper",
      packId: "fire-3a-south-gate",
      packRole: "frontline",
      point: { x: 92.0, y: -8.0 },
      presetId: "preset-cinder-hopper",
      ring: 1,
      xpRewardOverride: 435,
    },
    {
      accentColorOverride: "#b91c1c",
      damageScale: 9.8,
      healthScale: 17.5,
      id: "fire-conduit-0",
      nameOverride: "Brimstone Conduit",
      packId: "fire-3a-south-gate",
      packRole: "support",
      point: { x: 93.5, y: -16.5 },
      presetId: "preset-voidstone-warden",
      ring: 1,
      xpRewardOverride: 430,
    },

    // Room 3C · Magma Tunnels (120..150, y ∈ [-22..22]) — entry (120, 11.5), chicanes x=130 & x=140, exit (150, -11.0)
    // Pack 3C-1 · Western Tunnel Ambush (Ash Burrower + Magma Hopper + Ember Impling)
    {
      accentColorOverride: "#c2410c",
      damageScale: 8.75,
      healthScale: 21.2,
      id: "fire-burrower-1",
      nameOverride: "Ash Burrower",
      packId: "fire-3c-west-tunnel",
      packRole: "flanker",
      point: { x: 125.5, y: 3.5 },
      presetId: "preset-burrow-mole",
      ring: 2,
      xpRewardOverride: 410,
    },
    {
      accentColorOverride: "#dc2626",
      damageScale: 8.35,
      healthScale: 18.4,
      id: "fire-hopper-2b",
      nameOverride: "Magma Hopper",
      packId: "fire-3c-west-tunnel",
      packRole: "frontline",
      point: { x: 133.5, y: 14.5 },
      presetId: "preset-cinder-hopper",
      ring: 2,
      xpRewardOverride: 425,
    },
    {
      accentColorOverride: "#ea580c",
      damageScale: 5.0,
      healthScale: 32.0,
      id: "fire-impling-3b",
      nameOverride: "Ember Impling",
      packId: "fire-3c-west-tunnel",
      packRole: "flanker",
      point: { x: 125.5, y: -9.5 },
      presetId: "preset-fuse-bomber",
      ring: 2,
      xpRewardOverride: 385,
    },
    // Pack 3C-2 · Central S-Curve Crossfire (Magma Hopper + Ash Burrower + Brimstone Conduit)
    {
      accentColorOverride: "#c2410c",
      damageScale: 8.75,
      healthScale: 21.2,
      id: "fire-burrower-2",
      nameOverride: "Ash Burrower",
      packId: "fire-3c-center-crucible",
      packRole: "flanker",
      point: { x: 134.5, y: -11.5 },
      presetId: "preset-burrow-mole",
      ring: 2,
      xpRewardOverride: 415,
    },
    {
      accentColorOverride: "#dc2626",
      damageScale: 8.35,
      healthScale: 18.4,
      id: "fire-hopper-2",
      nameOverride: "Magma Hopper",
      packId: "fire-3c-center-crucible",
      packRole: "frontline",
      point: { x: 141.5, y: 11.0 },
      presetId: "preset-cinder-hopper",
      ring: 2,
      xpRewardOverride: 430,
    },
    {
      accentColorOverride: "#b91c1c",
      damageScale: 10.2,
      healthScale: 18.5,
      id: "fire-conduit-1b",
      nameOverride: "Brimstone Conduit",
      packId: "fire-3c-center-crucible",
      packRole: "support",
      point: { x: 135.5, y: 0.5 },
      presetId: "preset-voidstone-warden",
      ring: 2,
      xpRewardOverride: 405,
    },
    // Pack 3C-3 · Eastern Magma Outflow (Ember Slime + Ash Burrower + Cinder Prism)
    {
      accentColorOverride: "#f97316",
      damageScale: 5.1,
      healthScale: 34.3,
      id: "fire-impling-3",
      nameOverride: "Ember Slime",
      packId: "fire-3c-east-exit",
      packRole: "flanker",
      point: { x: 145.5, y: -9.5 },
      presetId: "preset-fuse-bomber",
      ring: 2,
      visualSetKey: "ember-slime",
      xpRewardOverride: 405,
    },
    {
      accentColorOverride: "#c2410c",
      damageScale: 8.75,
      healthScale: 21.2,
      id: "fire-burrower-2b",
      nameOverride: "Ash Burrower",
      packId: "fire-3c-east-exit",
      packRole: "flanker",
      point: { x: 145.5, y: -17.5 },
      presetId: "preset-burrow-mole",
      ring: 2,
      xpRewardOverride: 420,
    },
    {
      accentColorOverride: "#f97316",
      damageScale: 8.0,
      healthScale: 17.8,
      id: "fire-prism-1",
      nameOverride: "Cinder Prism",
      packId: "fire-3c-east-exit",
      packRole: "backline",
      point: { x: 146.0, y: 2.0 },
      presetId: "preset-prism-sentinel",
      ring: 2,
      xpRewardOverride: 425,
    },

    // Room 3E · Brimstone Crucible (172..200, y ∈ [-22..22]) — entry (172, 0), chicane x=186 y∈[-6, 7], exit (200, -8)
    // Pack 3E-1 · Southern Slag Forge (Brimstone Conduit + Ash Burrower + Ember Slime)
    {
      accentColorOverride: "#b91c1c",
      damageScale: 11.4,
      healthScale: 20.0,
      id: "fire-conduit-2",
      nameOverride: "Brimstone Conduit",
      packId: "fire-3e-south-forge",
      packRole: "support",
      point: { x: 182.5, y: -14.5 },
      presetId: "preset-voidstone-warden",
      ring: 3,
      xpRewardOverride: 600,
    },
    {
      accentColorOverride: "#c2410c",
      damageScale: 9.65,
      healthScale: 24.0,
      id: "fire-burrower-3",
      nameOverride: "Ash Burrower",
      packId: "fire-3e-south-forge",
      packRole: "flanker",
      point: { x: 193.5, y: -15.5 },
      presetId: "preset-burrow-mole",
      ring: 3,
      xpRewardOverride: 570,
    },
    {
      accentColorOverride: "#f97316",
      damageScale: 5.5,
      healthScale: 36.0,
      id: "fire-impling-4",
      nameOverride: "Ember Slime",
      packId: "fire-3e-south-forge",
      packRole: "flanker",
      point: { x: 177.5, y: -10.5 },
      presetId: "preset-fuse-bomber",
      ring: 3,
      visualSetKey: "ember-slime",
      xpRewardOverride: 550,
    },
    // Pack 3E-2 · Cinder Brute Alpha Retinue (Alpha Cinder Brute + Brimstone Conduit + Cinder Prism)
    {
      accentColorOverride: "#991b1b",
      damageScale: 10.0,
      healthScale: 25.8,
      id: "fire-brute-1",
      isAlpha: true,
      nameOverride: "Cinder Brute",
      packId: "fire-3e-alpha-crucible",
      packRole: "leader",
      point: { x: 189.0, y: 15.0 },
      presetId: "preset-cinder-hopper",
      ring: 3,
      scaleOverride: 1.28,
      xpRewardOverride: 710,
    },
    {
      accentColorOverride: "#b91c1c",
      damageScale: 11.4,
      healthScale: 20.0,
      id: "fire-conduit-1",
      nameOverride: "Brimstone Conduit",
      packId: "fire-3e-alpha-crucible",
      packRole: "support",
      point: { x: 180.5, y: 13.5 },
      presetId: "preset-voidstone-warden",
      ring: 3,
      xpRewardOverride: 600,
    },
    {
      accentColorOverride: "#f97316",
      damageScale: 8.6,
      healthScale: 19.5,
      id: "fire-prism-2",
      nameOverride: "Cinder Prism",
      packId: "fire-3e-alpha-crucible",
      packRole: "backline",
      point: { x: 195.0, y: 9.5 },
      presetId: "preset-prism-sentinel",
      ring: 3,
      xpRewardOverride: 550,
    },
    // Pack 3E-3 · Caldera Crown Guard (Magma Hopper + Brimstone Conduit + Ash Burrower)
    {
      accentColorOverride: "#dc2626",
      damageScale: 9.0,
      healthScale: 20.3,
      id: "fire-hopper-3",
      nameOverride: "Magma Hopper",
      packId: "fire-3e-boss-gate",
      packRole: "frontline",
      point: { x: 192.5, y: -2.0 },
      presetId: "preset-cinder-hopper",
      ring: 3,
      xpRewardOverride: 615,
    },
    {
      accentColorOverride: "#b91c1c",
      damageScale: 11.4,
      healthScale: 20.0,
      id: "fire-conduit-2b",
      nameOverride: "Brimstone Conduit",
      packId: "fire-3e-boss-gate",
      packRole: "support",
      point: { x: 196.5, y: -11.0 },
      presetId: "preset-voidstone-warden",
      ring: 3,
      xpRewardOverride: 605,
    },
    {
      accentColorOverride: "#c2410c",
      damageScale: 9.65,
      healthScale: 24.0,
      id: "fire-burrower-3b",
      nameOverride: "Ash Burrower",
      packId: "fire-3e-boss-gate",
      packRole: "flanker",
      point: { x: 190.5, y: -8.5 },
      presetId: "preset-burrow-mole",
      ring: 3,
      xpRewardOverride: 580,
    },

    // === Act 2 · Frost (Frostspire Reach, Lv. 10–20, x ∈ [-76, 72]) — 24 enemies (8 packs of 3) ===
    // Room 2A · Rime Entryway (-76..-50, y ∈ [-20..22]) — arrival (-72.2, 4.5), chicane x=-63 y∈[-4.5, 11], exit (-50, 10.0)
    // Pack 2A-1 · Southern Rime Ambush (Glacier Shell + Rime Wing + Frost Slime)
    {
      accentColorOverride: "#1d4ed8",
      damageScale: 3.7,
      healthScale: 6.3,
      id: "frost-shell-1b",
      nameOverride: "Glacier Shell",
      packId: "frost-2a-south-flank",
      packRole: "frontline",
      point: { x: -66.5, y: -9.5 },
      presetId: "preset-aegis-charger",
      ring: 1,
      xpRewardOverride: 265,
    },
    {
      accentColorOverride: "#0284c7",
      damageScale: 4.6,
      healthScale: 8.2,
      id: "frost-wing-1",
      nameOverride: "Rime Wing",
      packId: "frost-2a-south-flank",
      packRole: "flanker",
      point: { x: -70.5, y: -15.5 },
      presetId: "preset-blink-assassin",
      ring: 1,
      xpRewardOverride: 235,
    },
    {
      accentColorOverride: "#38bdf8",
      damageScale: 4.6,
      healthScale: 8.2,
      id: "frost-wing-2",
      nameOverride: "Frost Slime",
      packId: "frost-2a-south-flank",
      packRole: "flanker",
      point: { x: -58.5, y: -14.5 },
      presetId: "preset-blink-assassin",
      ring: 1,
      visualSetKey: "frost-slime",
      xpRewardOverride: 235,
    },
    // Pack 2A-2 · Northern Exit Bastion (Glacier Shell + Frost Prism + Frost Slime)
    {
      accentColorOverride: "#1d4ed8",
      damageScale: 3.7,
      healthScale: 6.3,
      id: "frost-shell-1",
      nameOverride: "Glacier Shell",
      packId: "frost-2a-north-gate",
      packRole: "frontline",
      point: { x: -56.5, y: 7.5 },
      presetId: "preset-aegis-charger",
      ring: 1,
      xpRewardOverride: 270,
    },
    {
      accentColorOverride: "#0ea5e9",
      damageScale: 4.1,
      healthScale: 7.2,
      id: "frost-prism-0",
      nameOverride: "Frost Prism",
      packId: "frost-2a-north-gate",
      packRole: "backline",
      point: { x: -53.5, y: 15.5 },
      presetId: "preset-prism-sentinel",
      ring: 1,
      xpRewardOverride: 245,
    },
    {
      accentColorOverride: "#38bdf8",
      damageScale: 4.6,
      healthScale: 8.2,
      id: "frost-wing-1b",
      nameOverride: "Frost Slime",
      packId: "frost-2a-north-gate",
      packRole: "flanker",
      point: { x: -61.5, y: 16.5 },
      presetId: "preset-blink-assassin",
      ring: 1,
      visualSetKey: "frost-slime",
      xpRewardOverride: 235,
    },

    // Room 2C · Glacial Crossing (-28..2, y ∈ [-22..22]) — entry (-28, -7.5), chicane x=-13 y∈[-22, -1.5], exit (2, 11.5)
    // Pack 2C-1 · Western Ice-Lens Crossing (Glacier Shell + Frost Prism + Frost Slime)
    {
      accentColorOverride: "#1d4ed8",
      damageScale: 4.2,
      healthScale: 7.4,
      id: "frost-shell-2b",
      nameOverride: "Glacier Shell",
      packId: "frost-2c-west-crossfire",
      packRole: "frontline",
      point: { x: -18.5, y: -2.0 },
      presetId: "preset-aegis-charger",
      ring: 2,
      xpRewardOverride: 270,
    },
    {
      accentColorOverride: "#0ea5e9",
      damageScale: 4.65,
      healthScale: 8.4,
      id: "frost-prism-1",
      nameOverride: "Frost Prism",
      packId: "frost-2c-west-crossfire",
      packRole: "backline",
      point: { x: -22.5, y: 6.5 },
      presetId: "preset-prism-sentinel",
      ring: 2,
      xpRewardOverride: 245,
    },
    {
      accentColorOverride: "#38bdf8",
      damageScale: 5.2,
      healthScale: 9.8,
      id: "frost-wing-3b",
      nameOverride: "Frost Slime",
      packId: "frost-2c-west-crossfire",
      packRole: "flanker",
      point: { x: -21.5, y: -16.0 },
      presetId: "preset-blink-assassin",
      ring: 2,
      visualSetKey: "frost-slime",
      xpRewardOverride: 230,
    },
    // Pack 2C-2 · Eastern Glacial Pocket (Permafrost Spire + Frost Slime + Frost Prism)
    {
      accentColorOverride: "#0369a1",
      damageScale: 5.8,
      healthScale: 8.6,
      id: "frost-spire-0",
      nameOverride: "Permafrost Spire",
      packId: "frost-2c-east-pocket",
      packRole: "support",
      point: { x: -5.5, y: -15.5 },
      presetId: "preset-voidstone-warden",
      ring: 2,
      xpRewardOverride: 275,
    },
    {
      accentColorOverride: "#38bdf8",
      damageScale: 5.4,
      healthScale: 10.45,
      id: "frost-wing-3",
      nameOverride: "Frost Slime",
      packId: "frost-2c-east-pocket",
      packRole: "flanker",
      point: { x: -8.5, y: -7.5 },
      presetId: "preset-blink-assassin",
      ring: 2,
      visualSetKey: "frost-slime",
      xpRewardOverride: 240,
    },
    {
      accentColorOverride: "#0ea5e9",
      damageScale: 4.65,
      healthScale: 8.4,
      id: "frost-prism-2",
      nameOverride: "Frost Prism",
      packId: "frost-2c-east-pocket",
      packRole: "backline",
      point: { x: -1.5, y: -6.5 },
      presetId: "preset-prism-sentinel",
      ring: 2,
      xpRewardOverride: 245,
    },
    // Pack 2C-3 · Northern Exit Hold (Glacier Shell + Frost Prism + Rime Wing)
    {
      accentColorOverride: "#1d4ed8",
      damageScale: 4.3,
      healthScale: 7.65,
      id: "frost-shell-2",
      nameOverride: "Glacier Shell",
      packId: "frost-2c-north-bridge",
      packRole: "frontline",
      point: { x: -5.5, y: 7.5 },
      presetId: "preset-aegis-charger",
      ring: 2,
      xpRewardOverride: 275,
    },
    {
      accentColorOverride: "#0ea5e9",
      damageScale: 4.65,
      healthScale: 8.4,
      id: "frost-prism-2b",
      nameOverride: "Frost Prism",
      packId: "frost-2c-north-bridge",
      packRole: "backline",
      point: { x: -2.0, y: 16.5 },
      presetId: "preset-prism-sentinel",
      ring: 2,
      xpRewardOverride: 250,
    },
    {
      accentColorOverride: "#0284c7",
      damageScale: 5.4,
      healthScale: 10.45,
      id: "frost-wing-3c",
      nameOverride: "Rime Wing",
      packId: "frost-2c-north-bridge",
      packRole: "flanker",
      point: { x: -11.0, y: 15.5 },
      presetId: "preset-blink-assassin",
      ring: 2,
      xpRewardOverride: 240,
    },

    // Room 2E · Permafrost Bastion (22..46, y ∈ [-22..20]) — entry (22, -5.0), chicane x=34 y∈[-9, 5], exit (46, -8)
    // Pack 2E-1 · Western Bastion Gate (Permafrost Spire + Rime Wing + Frost Prism)
    {
      accentColorOverride: "#0369a1",
      damageScale: 6.8,
      healthScale: 10.0,
      id: "frost-spire-1",
      nameOverride: "Permafrost Spire",
      packId: "frost-2e-west-breach",
      packRole: "support",
      point: { x: 28.5, y: 4.5 },
      presetId: "preset-voidstone-warden",
      ring: 3,
      xpRewardOverride: 365,
    },
    {
      accentColorOverride: "#38bdf8",
      damageScale: 6.0,
      healthScale: 12.3,
      id: "frost-wing-4",
      nameOverride: "Rime Wing",
      packId: "frost-2e-west-breach",
      packRole: "flanker",
      point: { x: 29.0, y: -13.5 },
      presetId: "preset-blink-assassin",
      ring: 3,
      xpRewardOverride: 325,
    },
    {
      accentColorOverride: "#0ea5e9",
      damageScale: 5.3,
      healthScale: 9.6,
      id: "frost-prism-3",
      nameOverride: "Frost Prism",
      packId: "frost-2e-west-breach",
      packRole: "backline",
      point: { x: 26.0, y: -17.5 },
      presetId: "preset-prism-sentinel",
      ring: 3,
      xpRewardOverride: 340,
    },
    // Pack 2E-2 · Hoarfrost Warden Alpha Retinue (Alpha Hoarfrost Warden + Permafrost Spire + Frost Slime)
    {
      accentColorOverride: "#075985",
      damageScale: 5.15,
      healthScale: 10.8,
      id: "frost-warden-1",
      isAlpha: true,
      nameOverride: "Hoarfrost Warden",
      packId: "frost-2e-alpha-bastion",
      packRole: "leader",
      point: { x: 34.5, y: 12.0 },
      presetId: "preset-aegis-charger",
      ring: 3,
      scaleOverride: 1.28,
      xpRewardOverride: 420,
    },
    {
      accentColorOverride: "#0369a1",
      damageScale: 6.8,
      healthScale: 10.0,
      id: "frost-spire-2",
      nameOverride: "Permafrost Spire",
      packId: "frost-2e-alpha-bastion",
      packRole: "support",
      point: { x: 41.0, y: 13.5 },
      presetId: "preset-voidstone-warden",
      ring: 3,
      xpRewardOverride: 370,
    },
    {
      accentColorOverride: "#38bdf8",
      damageScale: 6.0,
      healthScale: 12.3,
      id: "frost-wing-4b",
      nameOverride: "Frost Slime",
      packId: "frost-2e-alpha-bastion",
      packRole: "flanker",
      point: { x: 28.0, y: 14.5 },
      presetId: "preset-blink-assassin",
      ring: 3,
      visualSetKey: "frost-slime",
      xpRewardOverride: 350,
    },
    // Pack 2E-3 · Frostspire Throne Guard (Glacier Shell + Permafrost Spire + Frost Prism)
    {
      accentColorOverride: "#1d4ed8",
      damageScale: 4.6,
      healthScale: 8.7,
      id: "frost-shell-3",
      nameOverride: "Glacier Shell",
      packId: "frost-2e-boss-guard",
      packRole: "frontline",
      point: { x: 40.5, y: -6.5 },
      presetId: "preset-aegis-charger",
      ring: 3,
      xpRewardOverride: 360,
    },
    {
      accentColorOverride: "#0369a1",
      damageScale: 6.8,
      healthScale: 10.0,
      id: "frost-spire-2b",
      nameOverride: "Permafrost Spire",
      packId: "frost-2e-boss-guard",
      packRole: "support",
      point: { x: 42.5, y: -15.5 },
      presetId: "preset-voidstone-warden",
      ring: 3,
      xpRewardOverride: 360,
    },
    {
      accentColorOverride: "#0ea5e9",
      damageScale: 5.5,
      healthScale: 9.8,
      id: "frost-prism-3b",
      nameOverride: "Frost Prism",
      packId: "frost-2e-boss-guard",
      packRole: "backline",
      point: { x: 38.0, y: 1.5 },
      presetId: "preset-prism-sentinel",
      ring: 3,
      xpRewardOverride: 330,
    },

    // === Act 1 · Earth (Mossroot Hollow, Lv. 1–10, x ∈ [-224, -76]) — 19 constructs + 5 built-in = 24 enemies (8 packs of 3) ===
    // Room 1A · Mossy Threshold (-224..-198, y ∈ [-15..22]) — completes Pack 1A-1 & Pack 1A-2
    {
      accentColorOverride: "#15803d",
      damageScale: 1.15,
      healthScale: 1.4,
      id: "earth-scout-1",
      nameOverride: "Bramble Skirmisher",
      packId: "earth-1a-south-scout",
      packRole: "backline",
      point: { x: -206.0, y: -9.0 },
      presetId: "preset-thorn-skirmisher",
      ring: 1,
      visualSetKey: "mushroom-archer",
      xpRewardOverride: 40,
    },
    {
      accentColorOverride: "#785a2e",
      damageScale: 1.25,
      healthScale: 1.65,
      id: "earth-burrower-0",
      nameOverride: "Loam Burrower",
      packId: "earth-1a-north-gate",
      packRole: "flanker",
      point: { x: -204.5, y: 16.5 },
      presetId: "preset-burrow-mole",
      ring: 1,
      visualSetKey: "loam-burrower",
      xpRewardOverride: 80,
    },

    // Room 1C · Bramble Thicket (-176..-148, y ∈ [-22..22]) — entry (-176, -12), chicanes x=-166 & x=-157, exit (-148, 11.5)
    // Pack 1C-1 · Southern Thicket Pincer (Mushroom Archer + Loam Burrower + Rootcaller)
    {
      accentColorOverride: "#15803d",
      damageScale: 1.65,
      healthScale: 2.75,
      id: "earth-skirmisher-1",
      nameOverride: "Bramble Skirmisher",
      packId: "earth-1c-south-ambush",
      packRole: "backline",
      point: { x: -169.5, y: -15.5 },
      presetId: "preset-thorn-skirmisher",
      ring: 2,
      visualSetKey: "mushroom-archer",
      xpRewardOverride: 105,
    },
    {
      accentColorOverride: "#785a2e",
      damageScale: 1.82,
      healthScale: 3.0,
      id: "earth-burrower-1",
      nameOverride: "Loam Burrower",
      packId: "earth-1c-south-ambush",
      packRole: "flanker",
      point: { x: -162.0, y: -13.5 },
      presetId: "preset-burrow-mole",
      ring: 2,
      visualSetKey: "loam-burrower",
      xpRewardOverride: 125,
    },
    {
      accentColorOverride: "#3f6212",
      damageScale: 2.0,
      healthScale: 2.8,
      id: "earth-caller-1",
      nameOverride: "Rootcaller",
      packId: "earth-1c-south-ambush",
      packRole: "support",
      point: { x: -154.5, y: -15.0 },
      presetId: "preset-brood-caller",
      ring: 2,
      visualSetKey: "rootcaller",
      xpRewardOverride: 90,
    },
    // Pack 1C-2 · Central S-Curve Hold (Stoneback Mimic + Mushroom Archer + Loam Burrower)
    {
      accentColorOverride: "#65604d",
      damageScale: 1.7,
      healthScale: 2.6,
      id: "earth-mimic-0",
      nameOverride: "Stoneback Mimic",
      packId: "earth-1c-center-crossfire",
      packRole: "frontline",
      point: { x: -162.5, y: 1.5 },
      presetId: "preset-chest-mimic",
      ring: 2,
      visualSetKey: "stoneback-mimic",
      xpRewardOverride: 125,
    },
    {
      accentColorOverride: "#15803d",
      damageScale: 1.65,
      healthScale: 2.75,
      id: "earth-skirmisher-2",
      nameOverride: "Bramble Skirmisher",
      packId: "earth-1c-center-crossfire",
      packRole: "backline",
      point: { x: -169.5, y: 9.5 },
      presetId: "preset-thorn-skirmisher",
      ring: 2,
      visualSetKey: "mushroom-archer",
      xpRewardOverride: 110,
    },
    {
      accentColorOverride: "#785a2e",
      damageScale: 1.75,
      healthScale: 2.8,
      id: "earth-burrower-1b",
      nameOverride: "Loam Burrower",
      packId: "earth-1c-center-crossfire",
      packRole: "flanker",
      point: { x: -152.5, y: -3.5 },
      presetId: "preset-burrow-mole",
      ring: 2,
      visualSetKey: "loam-burrower",
      xpRewardOverride: 115,
    },
    // Pack 1C-3 · Alpha Bramble Sprite Retinue (completes sprite-3 pack in NE alcove)
    {
      accentColorOverride: "#3f6212",
      damageScale: 1.9,
      healthScale: 2.8,
      id: "earth-caller-1b",
      nameOverride: "Rootcaller",
      packId: "earth-1c-alpha-grove",
      packRole: "support",
      point: { x: -162.5, y: 16.5 },
      presetId: "preset-brood-caller",
      ring: 2,
      visualSetKey: "rootcaller",
      xpRewardOverride: 120,
    },
    {
      accentColorOverride: "#15803d",
      damageScale: 1.65,
      healthScale: 2.75,
      id: "earth-skirmisher-1b",
      nameOverride: "Bramble Skirmisher",
      packId: "earth-1c-alpha-grove",
      packRole: "backline",
      point: { x: -151.0, y: 14.5 },
      presetId: "preset-thorn-skirmisher",
      ring: 2,
      visualSetKey: "mushroom-archer",
      xpRewardOverride: 120,
    },

    // Room 1E · Hollow Ambush (-128..-102, y ∈ [-22..20]) — entry (-128, 0), chicane x=-115 y∈[-4, 7], exit (-102, -8)
    // Pack 1E-1 · Northern Canopy Ambush (Rootcaller + Mushroom Archer + Loam Burrower)
    {
      accentColorOverride: "#3f6212",
      damageScale: 2.45,
      healthScale: 3.95,
      id: "earth-caller-2",
      nameOverride: "Rootcaller",
      packId: "earth-1e-north-flank",
      packRole: "support",
      point: { x: -118.5, y: 14.5 },
      presetId: "preset-brood-caller",
      ring: 3,
      visualSetKey: "rootcaller",
      xpRewardOverride: 135,
    },
    {
      accentColorOverride: "#15803d",
      damageScale: 2.45,
      healthScale: 4.5,
      id: "earth-skirmisher-3",
      nameOverride: "Bramble Skirmisher",
      packId: "earth-1e-north-flank",
      packRole: "backline",
      point: { x: -108.0, y: 14.0 },
      presetId: "preset-thorn-skirmisher",
      ring: 3,
      visualSetKey: "mushroom-archer",
      xpRewardOverride: 120,
    },
    {
      accentColorOverride: "#785a2e",
      damageScale: 2.1,
      healthScale: 3.85,
      id: "earth-burrower-2b",
      nameOverride: "Loam Burrower",
      packId: "earth-1e-north-flank",
      packRole: "flanker",
      point: { x: -122.0, y: 9.5 },
      presetId: "preset-burrow-mole",
      ring: 3,
      visualSetKey: "loam-burrower",
      xpRewardOverride: 115,
    },
    // Pack 1E-2 · Southern Mimic Trap (Stoneback Mimic + Loam Burrower + Mushroom Archer)
    {
      accentColorOverride: "#65604d",
      damageScale: 2.36,
      healthScale: 3.5,
      id: "earth-mimic-1",
      nameOverride: "Stoneback Mimic",
      packId: "earth-1e-south-trap",
      packRole: "frontline",
      point: { x: -121.5, y: -12.5 },
      presetId: "preset-chest-mimic",
      ring: 3,
      visualSetKey: "stoneback-mimic",
      xpRewardOverride: 145,
    },
    {
      accentColorOverride: "#785a2e",
      damageScale: 2.18,
      healthScale: 4.05,
      id: "earth-burrower-2",
      nameOverride: "Loam Burrower",
      packId: "earth-1e-south-trap",
      packRole: "flanker",
      point: { x: -112.5, y: -16.5 },
      presetId: "preset-burrow-mole",
      ring: 3,
      visualSetKey: "loam-burrower",
      xpRewardOverride: 120,
    },
    {
      accentColorOverride: "#15803d",
      damageScale: 2.35,
      healthScale: 4.2,
      id: "earth-skirmisher-3b",
      nameOverride: "Bramble Skirmisher",
      packId: "earth-1e-south-trap",
      packRole: "backline",
      point: { x: -118.5, y: -18.5 },
      presetId: "preset-thorn-skirmisher",
      ring: 3,
      visualSetKey: "mushroom-archer",
      xpRewardOverride: 110,
    },
    // Pack 1E-3 · Boss Gate Vanguard (Stoneback Mimic + Rootcaller + Mushroom Archer)
    {
      accentColorOverride: "#65604d",
      damageScale: 2.36,
      healthScale: 3.6,
      id: "earth-mimic-2",
      nameOverride: "Stoneback Mimic",
      packId: "earth-1e-gate-gauntlet",
      packRole: "frontline",
      point: { x: -109.5, y: -4.5 },
      presetId: "preset-chest-mimic",
      ring: 3,
      visualSetKey: "stoneback-mimic",
      xpRewardOverride: 135,
    },
    {
      accentColorOverride: "#3f6212",
      damageScale: 2.45,
      healthScale: 3.95,
      id: "earth-caller-2b",
      nameOverride: "Rootcaller",
      packId: "earth-1e-gate-gauntlet",
      packRole: "support",
      point: { x: -105.0, y: 3.5 },
      presetId: "preset-brood-caller",
      ring: 3,
      visualSetKey: "rootcaller",
      xpRewardOverride: 125,
    },
    {
      accentColorOverride: "#15803d",
      damageScale: 2.4,
      healthScale: 4.4,
      id: "earth-skirmisher-3c",
      nameOverride: "Bramble Skirmisher",
      packId: "earth-1e-gate-gauntlet",
      packRole: "backline",
      point: { x: -105.5, y: -12.5 },
      presetId: "preset-thorn-skirmisher",
      ring: 3,
      visualSetKey: "mushroom-archer",
      xpRewardOverride: 115,
    },
  ];

/** Curated 3-phase Boss Lab Act Bosses guarding Gate 1 (`-76`), Gate 2 (`72`), and Exit Gate (`228`). */
export const REGION_CONSTRUCT_BOSS_SPAWNS: readonly WorldConstructBossSpawn[] =
  [
    {
      accentColorOverride: "#366931",
      arenaRadius: 10.2,
      damageScale: 3.15,
      encounterId: "boss-meadow-golem",
      healthScale: 9,
      id: "boss-meadow-golem",
      nameOverride: "Mossroot Golem",
      point: { x: -89, y: 0 },
      presetId: "boss-preset-krabken",
      rewardId: "Floor 2 Stairs Unsealed",
      subtitleOverride: "Lv. 10 Floor 1 Guardian",
      victoryPolicy: "encounter-reward",
      visualSetKey: "mossroot-golem",
      xpRewardOverride: 500,
    },
    {
      accentColorOverride: "#0284c7",
      arenaRadius: 10.6,
      damageScale: 4.7,
      encounterId: "boss-frost-colossus",
      healthScale: 9.5,
      id: "zone-boss-frost-colossus",
      nameOverride: "Frostbound Monolith",
      point: { x: 59, y: 0 },
      presetId: "boss-preset-erma",
      rewardId: "Floor 3 Stairs Unsealed",
      subtitleOverride: "Lv. 20 Floor 2 Guardian",
      victoryPolicy: "encounter-reward",
      xpRewardOverride: 1080,
    },
    {
      accentColorOverride: "#dc2626",
      arenaRadius: 11.2,
      damageScale: 6.6,
      encounterId: "boss-ember-wyrm",
      healthScale: 19.5,
      id: "zone-boss-ember-wyrm",
      nameOverride: "Cinder Wyrm",
      point: { x: 214, y: 0 },
      presetId: "boss-preset-elder-wyrm",
      rewardId: "Summit Stairs Unsealed",
      subtitleOverride: "Lv. 30 Floor 3 Guardian",
      victoryPolicy: "encounter-reward",
      xpRewardOverride: 2100,
    },
    {
      accentColorOverride: "#7c3aed",
      arenaRadius: 12.0,
      damageScale: 6.8,
      encounterId: "boss-final-archon",
      healthScale: 17,
      id: "zone-boss-final-archon",
      nameOverride: "Astral Archon",
      point: { x: 247, y: 0 },
      presetId: "boss-preset-radiance",
      rewardId: "Tower Summit Cleared",
      subtitleOverride: "Lv. 30 Tower Summit Sovereign",
      victoryPolicy: "region-victory",
      xpRewardOverride: 3000,
    },
  ];

/**
 * Curated biome-matched forageable clusters AND Healing Fountains across the 3 acts + Astral Threshold.
 */
export const REGION_FORAGE_SPOTS: readonly ForageSpot[] = [
  // Astral Threshold · Pre-Final-Boss Restorative Fountain
  {
    healAmount: 9999,
    id: "fountain-finale",
    kind: "fountain",
    manaAmount: 9999,
    name: "Astral Healing Fountain",
    point: { x: 233, y: 12.5 },
    xpAmount: 0,
  },
  // Act 3 · Fire (Ember Caldera, Lv. 20–30)
  {
    healAmount: 90,
    id: "forage-fire-1",
    name: "Ashbloom Pod",
    point: { x: 89, y: 11.5 },
    xpAmount: 220,
  },
  {
    healAmount: 9999,
    id: "fountain-fire",
    kind: "fountain",
    manaAmount: 9999,
    name: "Ember Healing Fountain",
    point: { x: 161, y: -3.0 },
    xpAmount: 0,
  },
  {
    healAmount: 110,
    id: "forage-fire-2",
    name: "Cinder Fig",
    point: { x: 182, y: -15.5 },
    xpAmount: 260,
  },
  // Act 2 · Frost (Frostspire Reach, Lv. 10–20)
  {
    healAmount: 55,
    id: "forage-frost-1",
    name: "Frostberry Sprig",
    point: { x: -57, y: -13.5 },
    xpAmount: 120,
  },
  {
    healAmount: 9999,
    id: "fountain-frost",
    kind: "fountain",
    manaAmount: 9999,
    name: "Frostwell Healing Fountain",
    point: { x: 12, y: 4.5 },
    xpAmount: 0,
  },
  {
    healAmount: 70,
    id: "forage-frost-2",
    name: "Snowmint Cluster",
    point: { x: 38, y: 13.5 },
    xpAmount: 160,
  },
  // Act 1 · Earth (Mossroot Hollow, Lv. 1–10)
  {
    healAmount: 24,
    id: "forage-earth-1",
    name: "Mossberry Cluster",
    point: { x: -206, y: -9.5 },
    xpAmount: 60,
  },
  {
    healAmount: 9999,
    id: "fountain-earth",
    kind: "fountain",
    manaAmount: 9999,
    name: "Mossroot Healing Fountain",
    point: { x: -138, y: 5.0 },
    xpAmount: 0,
  },
  {
    healAmount: 32,
    id: "forage-earth-2",
    name: "Dewcap Mushroom",
    point: { x: -115, y: 14.5 },
    xpAmount: 80,
  },
];

/**
 * Baked-in world lore fragments discovered through exploration.
 */
export const REGION_LORE_SPOTS: readonly LoreSpot[] = [
  {
    id: "lore-sanctuary-compass",
    point: { x: -233, y: -3.5 },
    radius: 2.1,
    text: "Climb the Ascending Staircase ahead to reach Floor 1. Defeat each floor's guardian to unseal the stairs leading higher.",
    title: "Tower Entry Plaque",
  },
  {
    id: "lore-fire-marker",
    point: { x: 135, y: 15.5 },
    radius: 2.6,
    text: "A heat-warped ceramic specimen tag melted into basalt. Stamped in faded ink: 'WANDERER COHORT 09 — FLUCTUATION TOLERANCE: PASS.'",
    title: "Scorched Clinic Tag",
  },
  {
    id: "lore-frost-station",
    point: { x: -13, y: 4.5 },
    radius: 2.6,
    text: "A frosted brass transit dial bolted into tower masonry. Scratched along the rim: 'ELEVENTH EXODUS — CROSSING KEY LOST. DO NOT FOLLOW.'",
    title: "Frozen Transit Dial",
  },
  {
    id: "lore-earth-monolith",
    point: { x: -162, y: 15.5 },
    radius: 2.6,
    text: "Bent green highway steel swallowed by creeping roots inside the stonework. Faded reflective letters still read: 'EXIT 14 — SPIRE PERIMETER.'",
    title: "Moss-Swallowed Sign",
  },
];

/**
 * Returns the visual stage descriptor for a given character level (clamped 1–4).
 * @param level - Current character level
 * @returns Visual stage descriptor for rendering
 */
export function getCharacterVisualStage(level: number): CharacterVisualStage {
  const index = Math.min(
    CHARACTER_VISUAL_STAGES.length - 1,
    Math.max(0, Math.floor(level) - 1),
  );
  return CHARACTER_VISUAL_STAGES[index] ?? CHARACTER_VISUAL_STAGES[0];
}
