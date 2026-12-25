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
  point: GridPoint;
  /** Policy governing whether defeating this boss ends the run or unseals progression. */
  victoryPolicy?: "encounter-reward" | "region-victory";
  /** Optional hand-drawn enemy visual set key bound on spawn. */
  visualSetKey?:
    | "moss-slime"
    | "frost-slime"
    | "ember-slime"
    | "alpha-bramble-sprite";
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
  { id: "slime-1", kind: "slime", point: { x: -217, y: -6.5 } },
  { id: "slime-2", kind: "slime", point: { x: -209, y: 12.0 } },
  { id: "slime-3", kind: "slime", point: { x: -203, y: 6.5 } },
  // Room 1C · Bramble Thicket (-176..-148, y ∈ [-22..22]) — Act 1 Relic Guardian Alpha elite (~Lv. 5)
  {
    id: "sprite-3",
    isAlpha: true,
    kind: "sprite",
    point: { x: -156, y: 15.5 },
    visualSetKey: "alpha-bramble-sprite",
  },
];

/** Curated terrain-matched Enemy Lab monsters across all 3 acts (Lv. 1–10, 10–20, 20–30). */
export const REGION_CONSTRUCT_ENEMY_SPAWNS: readonly WorldConstructEnemySpawn[] =
  [
    // === Act 3 · Fire (Ember Caldera, Lv. 20–30, x ∈ [72, 228]) ===
    // Room 3A · Ash Gatehouse (72..98, y ∈ [-22..18])
    {
      accentColorOverride: "#ea580c",
      damageScale: 4.65,
      healthScale: 30.0,
      id: "fire-impling-1",
      nameOverride: "Ember Impling",
      point: { x: 79, y: 5.5 },
      presetId: "preset-fuse-bomber",
      ring: 1,
      xpRewardOverride: 810,
    },
    {
      accentColorOverride: "#f97316",
      damageScale: 4.65,
      healthScale: 30.0,
      id: "fire-impling-2",
      nameOverride: "Ember Slime",
      point: { x: 85, y: -13.5 },
      presetId: "preset-fuse-bomber",
      ring: 1,
      visualSetKey: "ember-slime",
      xpRewardOverride: 810,
    },
    {
      accentColorOverride: "#dc2626",
      damageScale: 7.65,
      healthScale: 16.0,
      id: "fire-hopper-1",
      nameOverride: "Magma Hopper",
      point: { x: 92, y: -8.5 },
      presetId: "preset-cinder-hopper",
      ring: 1,
      xpRewardOverride: 880,
    },
    // Room 3C · Magma Tunnels (120..150, y ∈ [-22..22])
    {
      accentColorOverride: "#c2410c",
      damageScale: 8.75,
      healthScale: 21.2,
      id: "fire-burrower-1",
      nameOverride: "Ash Burrower",
      point: { x: 126, y: 8.5 },
      presetId: "preset-burrow-mole",
      ring: 2,
      xpRewardOverride: 930,
    },
    {
      accentColorOverride: "#c2410c",
      damageScale: 8.75,
      healthScale: 21.2,
      id: "fire-burrower-2",
      nameOverride: "Ash Burrower",
      point: { x: 134, y: -11.5 },
      presetId: "preset-burrow-mole",
      ring: 2,
      xpRewardOverride: 930,
    },
    {
      accentColorOverride: "#dc2626",
      damageScale: 8.35,
      healthScale: 18.4,
      id: "fire-hopper-2",
      nameOverride: "Magma Hopper",
      point: { x: 141, y: 11.5 },
      presetId: "preset-cinder-hopper",
      ring: 2,
      xpRewardOverride: 970,
    },
    {
      accentColorOverride: "#f97316",
      damageScale: 5.1,
      healthScale: 34.3,
      id: "fire-impling-3",
      nameOverride: "Ember Slime",
      point: { x: 145, y: -9.5 },
      presetId: "preset-fuse-bomber",
      ring: 2,
      visualSetKey: "ember-slime",
      xpRewardOverride: 890,
    },
    // Room 3E · Brimstone Crucible (172..200, y ∈ [-22..22])
    {
      accentColorOverride: "#b91c1c",
      damageScale: 11.4,
      healthScale: 20.0,
      id: "fire-conduit-1",
      nameOverride: "Brimstone Conduit",
      point: { x: 179, y: 12.5 },
      presetId: "preset-voidstone-warden",
      ring: 3,
      xpRewardOverride: 1100,
    },
    {
      accentColorOverride: "#b91c1c",
      damageScale: 11.4,
      healthScale: 20.0,
      id: "fire-conduit-2",
      nameOverride: "Brimstone Conduit",
      point: { x: 186, y: -14.5 },
      presetId: "preset-voidstone-warden",
      ring: 3,
      xpRewardOverride: 1100,
    },
    {
      accentColorOverride: "#dc2626",
      damageScale: 9.0,
      healthScale: 20.3,
      id: "fire-hopper-3",
      nameOverride: "Magma Hopper",
      point: { x: 193, y: 8.0 },
      presetId: "preset-cinder-hopper",
      ring: 3,
      xpRewardOverride: 1030,
    },
    {
      accentColorOverride: "#c2410c",
      damageScale: 9.65,
      healthScale: 24.0,
      id: "fire-burrower-3",
      nameOverride: "Ash Burrower",
      point: { x: 195, y: -11.5 },
      presetId: "preset-burrow-mole",
      ring: 3,
      xpRewardOverride: 1020,
    },
    {
      accentColorOverride: "#991b1b",
      damageScale: 10.0,
      healthScale: 25.8,
      id: "fire-brute-1",
      isAlpha: true,
      nameOverride: "Cinder Brute",
      point: { x: 189, y: 15.0 },
      presetId: "preset-cinder-hopper",
      ring: 3,
      scaleOverride: 1.28,
      xpRewardOverride: 920,
    },

    // === Act 2 · Frost (Frostspire Reach, Lv. 10–20, x ∈ [-76, 72]) ===
    // Room 2A · Rime Entryway (-76..-50, y ∈ [-20..22])
    {
      accentColorOverride: "#0284c7",
      damageScale: 4.6,
      healthScale: 8.2,
      id: "frost-wing-1",
      nameOverride: "Rime Wing",
      point: { x: -69, y: -9.5 },
      presetId: "preset-blink-assassin",
      ring: 1,
      xpRewardOverride: 475,
    },
    {
      accentColorOverride: "#38bdf8",
      damageScale: 4.6,
      healthScale: 8.2,
      id: "frost-wing-2",
      nameOverride: "Frost Slime",
      point: { x: -61, y: -13.0 },
      presetId: "preset-blink-assassin",
      ring: 1,
      visualSetKey: "frost-slime",
      xpRewardOverride: 475,
    },
    {
      accentColorOverride: "#1d4ed8",
      damageScale: 3.7,
      healthScale: 6.3,
      id: "frost-shell-1",
      nameOverride: "Glacier Shell",
      point: { x: -55, y: 8.5 },
      presetId: "preset-aegis-charger",
      ring: 1,
      xpRewardOverride: 535,
    },
    // Room 2C · Glacial Crossing (-28..2, y ∈ [-22..22])
    {
      accentColorOverride: "#0ea5e9",
      damageScale: 4.65,
      healthScale: 8.4,
      id: "frost-prism-1",
      nameOverride: "Frost Prism",
      point: { x: -23, y: -6.5 },
      presetId: "preset-prism-sentinel",
      ring: 2,
      xpRewardOverride: 565,
    },
    {
      accentColorOverride: "#0ea5e9",
      damageScale: 4.65,
      healthScale: 8.4,
      id: "frost-prism-2",
      nameOverride: "Frost Prism",
      point: { x: -18, y: 5.5 },
      presetId: "preset-prism-sentinel",
      ring: 2,
      xpRewardOverride: 565,
    },
    {
      accentColorOverride: "#1d4ed8",
      damageScale: 4.3,
      healthScale: 7.65,
      id: "frost-shell-2",
      nameOverride: "Glacier Shell",
      point: { x: -5, y: 4.5 },
      presetId: "preset-aegis-charger",
      ring: 2,
      xpRewardOverride: 595,
    },
    {
      accentColorOverride: "#38bdf8",
      damageScale: 5.4,
      healthScale: 10.45,
      id: "frost-wing-3",
      nameOverride: "Frost Slime",
      point: { x: -7, y: -10.5 },
      presetId: "preset-blink-assassin",
      ring: 2,
      visualSetKey: "frost-slime",
      xpRewardOverride: 545,
    },
    // Room 2E · Permafrost Bastion (22..46, y ∈ [-22..20])
    {
      accentColorOverride: "#0369a1",
      damageScale: 6.8,
      healthScale: 10.0,
      id: "frost-spire-1",
      nameOverride: "Permafrost Spire",
      point: { x: 28, y: 6.5 },
      presetId: "preset-voidstone-warden",
      ring: 3,
      xpRewardOverride: 685,
    },
    {
      accentColorOverride: "#0369a1",
      damageScale: 6.8,
      healthScale: 10.0,
      id: "frost-spire-2",
      nameOverride: "Permafrost Spire",
      point: { x: 39, y: 8.5 },
      presetId: "preset-voidstone-warden",
      ring: 3,
      xpRewardOverride: 685,
    },
    {
      accentColorOverride: "#1d4ed8",
      damageScale: 4.6,
      healthScale: 8.7,
      id: "frost-shell-3",
      nameOverride: "Glacier Shell",
      point: { x: 41, y: -9.5 },
      presetId: "preset-aegis-charger",
      ring: 3,
      xpRewardOverride: 635,
    },
    {
      accentColorOverride: "#38bdf8",
      damageScale: 6.0,
      healthScale: 12.3,
      id: "frost-wing-4",
      nameOverride: "Rime Wing",
      point: { x: 29, y: -12.0 },
      presetId: "preset-blink-assassin",
      ring: 3,
      xpRewardOverride: 585,
    },
    {
      accentColorOverride: "#075985",
      damageScale: 5.15,
      healthScale: 10.8,
      id: "frost-warden-1",
      isAlpha: true,
      nameOverride: "Hoarfrost Warden",
      point: { x: 34, y: 11.5 },
      presetId: "preset-aegis-charger",
      ring: 3,
      scaleOverride: 1.28,
      xpRewardOverride: 525,
    },

    // === Act 1 · Earth (Mossroot Hollow, Lv. 1–10, x ∈ [-224, -76]) ===
    // Room 1C · Bramble Thicket (-176..-148, y ∈ [-22..22])
    {
      accentColorOverride: "#15803d",
      damageScale: 1.65,
      healthScale: 2.75,
      id: "earth-skirmisher-1",
      nameOverride: "Bramble Skirmisher",
      point: { x: -171, y: -8.5 },
      presetId: "preset-thorn-skirmisher",
      ring: 2,
      visualSetKey: "mushroom-archer",
      xpRewardOverride: 210,
    },
    {
      accentColorOverride: "#15803d",
      damageScale: 1.65,
      healthScale: 2.75,
      id: "earth-skirmisher-2",
      nameOverride: "Bramble Skirmisher",
      point: { x: -163, y: 10.5 },
      presetId: "preset-thorn-skirmisher",
      ring: 2,
      visualSetKey: "mushroom-archer",
      xpRewardOverride: 210,
    },
    {
      accentColorOverride: "#3f6212",
      damageScale: 2.0,
      healthScale: 2.8,
      id: "earth-caller-1",
      nameOverride: "Rootcaller",
      point: { x: -158, y: -11.5 },
      presetId: "preset-brood-caller",
      ring: 2,
      visualSetKey: "rootcaller",
      xpRewardOverride: 240,
    },
    {
      accentColorOverride: "#785a2e",
      damageScale: 1.82,
      healthScale: 3.0,
      id: "earth-burrower-1",
      nameOverride: "Loam Burrower",
      point: { x: -152, y: 9.5 },
      presetId: "preset-burrow-mole",
      ring: 2,
      visualSetKey: "loam-burrower",
      xpRewardOverride: 250,
    },
    // Room 1E · Hollow Ambush (-128..-102, y ∈ [-22..20])
    {
      accentColorOverride: "#65604d",
      damageScale: 2.36,
      healthScale: 3.5,
      id: "earth-mimic-1",
      nameOverride: "Stoneback Mimic",
      point: { x: -122, y: -12.5 },
      presetId: "preset-chest-mimic",
      ring: 3,
      visualSetKey: "stoneback-mimic",
      xpRewardOverride: 310,
    },
    {
      accentColorOverride: "#3f6212",
      damageScale: 2.45,
      healthScale: 3.95,
      id: "earth-caller-2",
      nameOverride: "Rootcaller",
      point: { x: -118, y: 14.0 },
      presetId: "preset-brood-caller",
      ring: 3,
      visualSetKey: "rootcaller",
      xpRewardOverride: 270,
    },
    {
      accentColorOverride: "#785a2e",
      damageScale: 2.18,
      healthScale: 4.05,
      id: "earth-burrower-2",
      nameOverride: "Loam Burrower",
      point: { x: -110, y: -11.5 },
      presetId: "preset-burrow-mole",
      ring: 3,
      visualSetKey: "loam-burrower",
      xpRewardOverride: 280,
    },
    {
      accentColorOverride: "#15803d",
      damageScale: 2.45,
      healthScale: 4.5,
      id: "earth-skirmisher-3",
      nameOverride: "Bramble Skirmisher",
      point: { x: -106, y: 6.5 },
      presetId: "preset-thorn-skirmisher",
      ring: 3,
      visualSetKey: "mushroom-archer",
      xpRewardOverride: 260,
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
    point: { x: -232.5, y: -4.5 },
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
