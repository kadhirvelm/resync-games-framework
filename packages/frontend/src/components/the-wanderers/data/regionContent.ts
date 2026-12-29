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
      "Surrounded by floating wisps of fire that orbit you and surge into enemies to detonate on command.",
    name: "Ember Wisp",
    scaleLabel: "Balanced (100%)",
    tagline: "Flame-ringed ember conduit",
    visualNote: "Orbiting fire wisps, balanced frame & warm ember aura",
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
      "Antlered spirit of the deep meadow whose deep roots anchor an unyielding bulwark of living bark.",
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
  /** Optional Compendium counterplay/veteran field note unlocked after mastery. */
  compendiumCounterplay?: string;
  /** Optional Compendium field-guide description shown once defeated. */
  compendiumNote?: string;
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
  /** Optional Compendium counterplay/veteran field note unlocked after mastery. */
  compendiumCounterplay?: string;
  /** Optional Compendium field-guide description shown once defeated. */
  compendiumNote?: string;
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
    | "fire-elemental"
    | "hoarfrost-warden"
    | "phoenix"
    | "mushroom-archer"
    | "rootcaller"
    | "loam-burrower"
    | "stoneback-mimic"
    | "rime-wing"
    | "glacier-shell"
    | "frost-prism"
    | "permafrost-spire";
  /** Optional explicit base XP reward override (doubled automatically when `isAlpha` is true). */
  xpRewardOverride?: number;
}

/** Placement of a curated Boss Lab multi-phase boss in an outer zone. */
export interface WorldConstructBossSpawn {
  /** Optional biome-themed accent color override. */
  accentColorOverride?: string;
  /** Radius of the sacred arena circle that must be entered to awaken the boss. */
  arenaRadius?: number;
  /** Optional Compendium counterplay/veteran field note unlocked after mastery. */
  compendiumCounterplay?: string;
  /** Optional Compendium field-guide description shown once defeated. */
  compendiumNote?: string;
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
  // --- Tower Summit Tri-Elemental Completion Relics (unlocked on first ascent) ---
  "spire-crest-earth": {
    attackBonus: 6,
    color: "#22c55e",
    description: "+6 Attack, +45 Max HP — Tower Spirit's Earth Blessing",
    flavor:
      "Forged from the living heart of Mossroot Hollow when the First Spire acknowledged your ascent.",
    id: "spire-crest-earth",
    maxHealthBonus: 45,
    moveSpeedBonus: 0,
    name: "Crest of Rootbound Earth",
    rarity: "relic",
    shortTag: "+6 ATK · +45 HP",
  },
  "spire-crest-fire": {
    attackBonus: 12,
    color: "#f97316",
    description:
      "+12 Attack, +15 Max HP, +0.3 Speed — Tower Spirit's Fire Blessing",
    flavor:
      "A quiet, steady ember gifted by the First Spire's Spirit after you quelled the Caldera.",
    id: "spire-crest-fire",
    maxHealthBonus: 15,
    moveSpeedBonus: 0.3,
    name: "Crest of Hearthfire",
    rarity: "relic",
    shortTag: "+12 ATK · +15 HP · +0.3 SPD",
  },
  "spire-crest-frost": {
    attackBonus: 7,
    color: "#38bdf8",
    description:
      "+7 Attack, +30 Max HP, +0.5 Speed — Tower Spirit's Frost Blessing",
    flavor:
      "Crystalized twilight wind from the peak of the First Spire, keeping every step razor-sharp.",
    id: "spire-crest-frost",
    maxHealthBonus: 30,
    moveSpeedBonus: 0.5,
    name: "Crest of Still Frost",
    rarity: "relic",
    shortTag: "+7 ATK · +30 HP · +0.5 SPD",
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
    point: { x: 206, y: -31 },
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
  // Act 1 · Earth Relic Vaults (NW Reliquary + SE Bramble Vault)
  {
    id: "item-stoneward-locket",
    itemId: "stoneward-locket",
    point: { x: -206, y: 34 },
  },
  {
    guardianId: "sprite-3",
    id: "item-ironbark-rod",
    itemId: "ironbark-rod",
    point: { x: -94, y: -30 },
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
    point: { x: -186, y: 0 },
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
      attackDamage: 28,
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
  // Floor 1 · SW Rootbound Approach (Pack 1A-1 & Pack 1A-SW)
  {
    id: "slime-1",
    kind: "slime",
    packId: "earth-1a-south-scout",
    packRole: "frontline",
    point: { x: -214, y: -15 },
    xpRewardOverride: 40,
  },
  {
    id: "slime-4",
    kind: "slime",
    packId: "earth-1a-south-scout",
    packRole: "frontline",
    point: { x: -204, y: -18 },
    xpRewardOverride: 30,
  },
  {
    id: "slime-5",
    kind: "slime",
    packId: "earth-1a-sw-flank",
    packRole: "frontline",
    point: { x: -186, y: -19 },
    xpRewardOverride: 30,
  },
  // Floor 1 · SSW Briarside Pocket (Pack 1A-2)
  {
    id: "slime-2",
    kind: "slime",
    packId: "earth-1a-north-gate",
    packRole: "frontline",
    point: { x: -213, y: -34 },
    xpRewardOverride: 30,
  },
  {
    id: "slime-3",
    kind: "slime",
    packId: "earth-1a-north-gate",
    packRole: "frontline",
    point: { x: -202, y: -35 },
    xpRewardOverride: 30,
  },
  // Floor 1 · SE Bramble Vault — Act 1 Relic Guardian Alpha elite (~Lv. 5)
  // Pack 1C-3 (Alpha Grove Retinue: Alpha Bramble Sprite + Rootcaller healer + Mushroom Archer sentry)
  {
    id: "sprite-3",
    isAlpha: true,
    kind: "sprite",
    packId: "earth-1c-alpha-grove",
    packRole: "leader",
    point: { x: -100, y: -33 },
    visualSetKey: "alpha-bramble-sprite",
    xpRewardOverride: 75,
  },
];

/** Curated terrain-matched Enemy Lab monsters distributed into synergistic room packs across all 3 acts (Lv. 1–10, 10–20, 20–30). */
export const REGION_CONSTRUCT_ENEMY_SPAWNS: readonly WorldConstructEnemySpawn[] =
  [
    // === Act 3 · Fire (Ember Caldera, Lv. 20–30, x ∈ [72, 228]) — 39 enemies across 6 outer rooms ===
    // Floor 3 · NW Cinder Reliquary (6 enemies: Pack 3A-1 + Pack 3A-NW)
    {
      accentColorOverride: "#ea580c",
      damageScale: 4.65,
      healthScale: 30.0,
      id: "fire-impling-1",
      nameOverride: "Ember Impling",
      packId: "fire-3a-north-breach",
      packRole: "flanker",
      point: { x: 84.0, y: 24.0 },
      presetId: "preset-fuse-bomber",
      ring: 1,
      xpRewardOverride: 275,
    },
    {
      accentColorOverride: "#dc2626",
      damageScale: 7.65,
      healthScale: 16.0,
      id: "fire-hopper-1b",
      nameOverride: "Magma Hopper",
      packId: "fire-3a-north-breach",
      packRole: "frontline",
      point: { x: 92.0, y: 20.0 },
      presetId: "preset-cinder-hopper",
      ring: 1,
      xpRewardOverride: 280,
    },
    {
      accentColorOverride: "#c2410c",
      damageScale: 8.1,
      healthScale: 19.5,
      id: "fire-burrower-0",
      nameOverride: "Ash Burrower",
      packId: "fire-3a-north-breach",
      packRole: "flanker",
      point: { x: 98.0, y: 28.0 },
      presetId: "preset-burrow-mole",
      ring: 1,
      xpRewardOverride: 275,
    },
    {
      accentColorOverride: "#b91c1c",
      damageScale: 9.8,
      healthScale: 17.5,
      id: "fire-nw-conduit-1",
      nameOverride: "Brimstone Conduit",
      packId: "fire-3a-nw-cinder",
      packRole: "support",
      point: { x: 84.0, y: 36.0 },
      presetId: "preset-voidstone-warden",
      ring: 1,
      xpRewardOverride: 280,
    },
    {
      accentColorOverride: "#fb923c",
      damageScale: 7.6,
      healthScale: 16.5,
      id: "fire-nw-prism-1",
      nameOverride: "Cinder Prism",
      packId: "fire-3a-nw-cinder",
      packRole: "backline",
      point: { x: 102.0, y: 38.0 },
      presetId: "preset-prism-sentinel",
      ring: 1,
      xpRewardOverride: 275,
    },
    {
      accentColorOverride: "#dc2626",
      damageScale: 7.65,
      healthScale: 16.0,
      id: "fire-nw-hopper-2",
      nameOverride: "Magma Hopper",
      packId: "fire-3a-nw-cinder",
      packRole: "frontline",
      point: { x: 112.0, y: 26.0 },
      presetId: "preset-cinder-hopper",
      ring: 1,
      xpRewardOverride: 280,
    },

    // Floor 3 · SW Ash Gatehouse (7 enemies: Pack 3A-2 + Pack 3A-SW)
    {
      accentColorOverride: "#f97316",
      damageScale: 4.65,
      healthScale: 30.0,
      id: "fire-impling-2",
      nameOverride: "Ember Slime",
      packId: "fire-3a-south-gate",
      packRole: "flanker",
      point: { x: 86.0, y: -22.0 },
      presetId: "preset-fuse-bomber",
      ring: 1,
      visualSetKey: "ember-slime",
      xpRewardOverride: 275,
    },
    {
      accentColorOverride: "#dc2626",
      damageScale: 7.65,
      healthScale: 16.0,
      id: "fire-hopper-1",
      nameOverride: "Magma Hopper",
      packId: "fire-3a-south-gate",
      packRole: "frontline",
      point: { x: 94.0, y: -26.0 },
      presetId: "preset-cinder-hopper",
      ring: 1,
      xpRewardOverride: 285,
    },
    {
      accentColorOverride: "#b91c1c",
      damageScale: 9.8,
      healthScale: 17.5,
      id: "fire-conduit-0",
      nameOverride: "Brimstone Conduit",
      packId: "fire-3a-south-gate",
      packRole: "support",
      point: { x: 84.0, y: -32.0 },
      presetId: "preset-voidstone-warden",
      ring: 1,
      xpRewardOverride: 285,
    },
    {
      accentColorOverride: "#c2410c",
      damageScale: 8.1,
      healthScale: 19.5,
      id: "fire-sw-burrower-1",
      nameOverride: "Ash Burrower",
      packId: "fire-3a-sw-flank",
      packRole: "flanker",
      point: { x: 102.0, y: -32.0 },
      presetId: "preset-burrow-mole",
      ring: 1,
      xpRewardOverride: 280,
    },
    {
      accentColorOverride: "#ea580c",
      damageScale: 4.65,
      healthScale: 30.0,
      id: "fire-sw-impling-2",
      nameOverride: "Ember Impling",
      packId: "fire-3a-sw-flank",
      packRole: "flanker",
      point: { x: 110.0, y: -24.0 },
      presetId: "preset-fuse-bomber",
      ring: 1,
      xpRewardOverride: 275,
    },
    {
      accentColorOverride: "#dc2626",
      damageScale: 7.65,
      healthScale: 16.0,
      id: "fire-sw-hopper-2",
      nameOverride: "Magma Hopper",
      packId: "fire-3a-sw-flank",
      packRole: "frontline",
      point: { x: 112.0, y: -36.0 },
      presetId: "preset-cinder-hopper",
      ring: 1,
      xpRewardOverride: 285,
    },
    {
      accentColorOverride: "#fb923c",
      damageScale: 7.6,
      healthScale: 16.5,
      id: "fire-sw-prism-1",
      nameOverride: "Cinder Prism",
      packId: "fire-3a-sw-flank",
      packRole: "backline",
      point: { x: 96.0, y: -40.0 },
      presetId: "preset-prism-sentinel",
      ring: 1,
      xpRewardOverride: 280,
    },

    // Floor 3 · S Magma Trench (6 enemies: Pack 3C-1 + Pack 3C-2)
    {
      accentColorOverride: "#c2410c",
      damageScale: 8.75,
      healthScale: 21.2,
      id: "fire-burrower-1",
      nameOverride: "Ash Burrower",
      packId: "fire-3c-south-ambush",
      packRole: "flanker",
      point: { x: 137.0, y: -28.0 },
      presetId: "preset-burrow-mole",
      ring: 2,
      xpRewardOverride: 290,
    },
    {
      accentColorOverride: "#dc2626",
      damageScale: 8.35,
      healthScale: 18.4,
      id: "fire-hopper-2b",
      nameOverride: "Magma Hopper",
      packId: "fire-3c-south-ambush",
      packRole: "frontline",
      point: { x: 142.0, y: -34.0 },
      presetId: "preset-cinder-hopper",
      ring: 2,
      xpRewardOverride: 295,
    },
    {
      accentColorOverride: "#ea580c",
      damageScale: 5.0,
      healthScale: 32.0,
      id: "fire-impling-3b",
      nameOverride: "Ember Impling",
      packId: "fire-3c-south-ambush",
      packRole: "flanker",
      point: { x: 134.0, y: -40.0 },
      presetId: "preset-fuse-bomber",
      ring: 2,
      xpRewardOverride: 285,
    },
    {
      accentColorOverride: "#c2410c",
      damageScale: 8.75,
      healthScale: 21.2,
      id: "fire-burrower-2",
      nameOverride: "Ash Burrower",
      packId: "fire-3c-center-blaze",
      packRole: "flanker",
      point: { x: 156.0, y: -28.0 },
      presetId: "preset-burrow-mole",
      ring: 2,
      xpRewardOverride: 290,
    },
    {
      accentColorOverride: "#dc2626",
      damageScale: 8.35,
      healthScale: 18.4,
      id: "fire-hopper-2",
      nameOverride: "Magma Hopper",
      packId: "fire-3c-center-blaze",
      packRole: "frontline",
      point: { x: 164.0, y: -34.0 },
      presetId: "preset-cinder-hopper",
      ring: 2,
      xpRewardOverride: 295,
    },
    {
      accentColorOverride: "#b91c1c",
      damageScale: 10.2,
      healthScale: 18.5,
      id: "fire-conduit-1b",
      nameOverride: "Brimstone Conduit",
      packId: "fire-3c-center-blaze",
      packRole: "support",
      point: { x: 154.0, y: -40.0 },
      presetId: "preset-voidstone-warden",
      ring: 2,
      xpRewardOverride: 295,
    },

    // Floor 3 · N Phoenix Roost (7 enemies: Alpha Phoenix + Pack 3C-3 + Pack 3C-N)
    {
      accentColorOverride: "#f97316",
      damageScale: 10.6,
      healthScale: 72.0,
      id: "fire-phoenix-1",
      isAlpha: true,
      nameOverride: "Phoenix",
      packId: "fire-3c-phoenix-roost",
      packRole: "leader",
      point: { x: 150.0, y: 33.0 },
      presetId: "preset-cinder-hopper",
      ring: 2,
      scaleOverride: 1.42,
      visualSetKey: "phoenix",
      xpRewardOverride: 550,
    },
    {
      accentColorOverride: "#f97316",
      damageScale: 5.1,
      healthScale: 34.3,
      id: "fire-impling-3",
      nameOverride: "Ember Slime",
      packId: "fire-3c-phoenix-roost",
      packRole: "flanker",
      point: { x: 140.0, y: 28.0 },
      presetId: "preset-fuse-bomber",
      ring: 2,
      visualSetKey: "ember-slime",
      xpRewardOverride: 290,
    },
    {
      accentColorOverride: "#fb923c",
      damageScale: 8.0,
      healthScale: 17.8,
      id: "fire-prism-1",
      nameOverride: "Cinder Prism",
      packId: "fire-3c-phoenix-roost",
      packRole: "backline",
      point: { x: 160.0, y: 28.0 },
      presetId: "preset-prism-sentinel",
      ring: 2,
      xpRewardOverride: 295,
    },
    {
      accentColorOverride: "#c2410c",
      damageScale: 8.75,
      healthScale: 21.2,
      id: "fire-burrower-2b",
      nameOverride: "Ash Burrower",
      packId: "fire-3c-north-cinder",
      packRole: "flanker",
      point: { x: 136.0, y: 38.0 },
      presetId: "preset-burrow-mole",
      ring: 2,
      xpRewardOverride: 290,
    },
    {
      accentColorOverride: "#dc2626",
      damageScale: 8.35,
      healthScale: 18.4,
      id: "fire-n-hopper-1",
      nameOverride: "Magma Hopper",
      packId: "fire-3c-north-cinder",
      packRole: "frontline",
      point: { x: 146.0, y: 42.0 },
      presetId: "preset-cinder-hopper",
      ring: 2,
      xpRewardOverride: 295,
    },
    {
      accentColorOverride: "#b91c1c",
      damageScale: 10.2,
      healthScale: 18.5,
      id: "fire-n-conduit-1",
      nameOverride: "Brimstone Conduit",
      packId: "fire-3c-north-cinder",
      packRole: "support",
      point: { x: 162.0, y: 38.0 },
      presetId: "preset-voidstone-warden",
      ring: 2,
      xpRewardOverride: 295,
    },
    {
      accentColorOverride: "#ea580c",
      damageScale: 5.0,
      healthScale: 32.0,
      id: "fire-n-impling-2",
      nameOverride: "Ember Impling",
      packId: "fire-3c-north-cinder",
      packRole: "flanker",
      point: { x: 152.0, y: 23.0 },
      presetId: "preset-fuse-bomber",
      ring: 2,
      xpRewardOverride: 285,
    },

    // Floor 3 · SE Obsidian Vault (7 enemies: Alpha Fire Elemental + Pack 3E-1 + Pack 3E-2)
    {
      accentColorOverride: "#ea580c",
      damageScale: 11.8,
      healthScale: 84.0,
      id: "fire-brute-1",
      isAlpha: true,
      nameOverride: "Fire Elemental",
      packId: "fire-3e-alpha-crucible",
      packRole: "leader",
      point: { x: 202.0, y: -31.0 },
      presetId: "preset-cinder-hopper",
      ring: 3,
      scaleOverride: 1.38,
      visualSetKey: "fire-elemental",
      xpRewardOverride: 600,
    },
    {
      accentColorOverride: "#b91c1c",
      damageScale: 11.4,
      healthScale: 20.0,
      id: "fire-conduit-1",
      nameOverride: "Brimstone Conduit",
      packId: "fire-3e-alpha-crucible",
      packRole: "support",
      point: { x: 192.0, y: -26.0 },
      presetId: "preset-voidstone-warden",
      ring: 3,
      xpRewardOverride: 320,
    },
    {
      accentColorOverride: "#fb923c",
      damageScale: 8.6,
      healthScale: 19.5,
      id: "fire-prism-2",
      nameOverride: "Cinder Prism",
      packId: "fire-3e-alpha-crucible",
      packRole: "backline",
      point: { x: 212.0, y: -24.0 },
      presetId: "preset-prism-sentinel",
      ring: 3,
      xpRewardOverride: 315,
    },
    {
      accentColorOverride: "#b91c1c",
      damageScale: 11.4,
      healthScale: 20.0,
      id: "fire-conduit-2",
      nameOverride: "Brimstone Conduit",
      packId: "fire-3e-south-forge",
      packRole: "support",
      point: { x: 186.0, y: -36.0 },
      presetId: "preset-voidstone-warden",
      ring: 3,
      xpRewardOverride: 320,
    },
    {
      accentColorOverride: "#c2410c",
      damageScale: 9.65,
      healthScale: 24.0,
      id: "fire-burrower-3",
      nameOverride: "Ash Burrower",
      packId: "fire-3e-south-forge",
      packRole: "flanker",
      point: { x: 198.0, y: -40.0 },
      presetId: "preset-burrow-mole",
      ring: 3,
      xpRewardOverride: 310,
    },
    {
      accentColorOverride: "#f97316",
      damageScale: 5.5,
      healthScale: 36.0,
      id: "fire-impling-4",
      nameOverride: "Ember Slime",
      packId: "fire-3e-south-forge",
      packRole: "flanker",
      point: { x: 214.0, y: -38.0 },
      presetId: "preset-fuse-bomber",
      ring: 3,
      visualSetKey: "ember-slime",
      xpRewardOverride: 305,
    },
    {
      accentColorOverride: "#dc2626",
      damageScale: 9.0,
      healthScale: 20.3,
      id: "fire-se-hopper-2",
      nameOverride: "Magma Hopper",
      packId: "fire-3e-south-forge",
      packRole: "frontline",
      point: { x: 184.0, y: -22.0 },
      presetId: "preset-cinder-hopper",
      ring: 3,
      xpRewardOverride: 315,
    },

    // Floor 3 · E Slag Treasury (6 enemies: Pack 3E-3 + Pack 3E-East)
    {
      accentColorOverride: "#dc2626",
      damageScale: 9.0,
      healthScale: 20.3,
      id: "fire-hopper-3",
      nameOverride: "Magma Hopper",
      packId: "fire-3e-gate-guard",
      packRole: "frontline",
      point: { x: 192.0, y: -4.0 },
      presetId: "preset-cinder-hopper",
      ring: 3,
      xpRewardOverride: 320,
    },
    {
      accentColorOverride: "#b91c1c",
      damageScale: 11.4,
      healthScale: 20.0,
      id: "fire-conduit-2b",
      nameOverride: "Brimstone Conduit",
      packId: "fire-3e-gate-guard",
      packRole: "support",
      point: { x: 202.0, y: -8.0 },
      presetId: "preset-voidstone-warden",
      ring: 3,
      xpRewardOverride: 320,
    },
    {
      accentColorOverride: "#c2410c",
      damageScale: 9.65,
      healthScale: 24.0,
      id: "fire-burrower-3b",
      nameOverride: "Ash Burrower",
      packId: "fire-3e-gate-guard",
      packRole: "flanker",
      point: { x: 184.0, y: -8.0 },
      presetId: "preset-burrow-mole",
      ring: 3,
      xpRewardOverride: 310,
    },
    {
      accentColorOverride: "#fb923c",
      damageScale: 8.6,
      healthScale: 19.5,
      id: "fire-e-prism-1",
      nameOverride: "Cinder Prism",
      packId: "fire-3e-east-vault",
      packRole: "backline",
      point: { x: 186.0, y: 6.0 },
      presetId: "preset-prism-sentinel",
      ring: 3,
      xpRewardOverride: 310,
    },
    {
      accentColorOverride: "#dc2626",
      damageScale: 9.0,
      healthScale: 20.3,
      id: "fire-e-hopper-2",
      nameOverride: "Magma Hopper",
      packId: "fire-3e-east-vault",
      packRole: "frontline",
      point: { x: 202.0, y: 6.0 },
      presetId: "preset-cinder-hopper",
      ring: 3,
      xpRewardOverride: 320,
    },
    {
      accentColorOverride: "#f97316",
      damageScale: 5.5,
      healthScale: 36.0,
      id: "fire-e-impling-1",
      nameOverride: "Ember Slime",
      packId: "fire-3e-east-vault",
      packRole: "flanker",
      point: { x: 214.0, y: 0.0 },
      presetId: "preset-fuse-bomber",
      ring: 3,
      visualSetKey: "ember-slime",
      xpRewardOverride: 305,
    },

    // === Act 2 · Frost (Frostspire Reach, Lv. 10–20, x ∈ [-76, 72]) — 39 enemies across 6 outer rooms ===
    // Floor 2 · SW Glacier Reliquary (7 enemies: Pack 2A-1 + Pack 2A-SW)
    {
      accentColorOverride: "#0284c7",
      damageScale: 3.7,
      healthScale: 6.3,
      id: "frost-shell-1b",
      nameOverride: "Glacier Shell",
      packId: "frost-2a-south-flank",
      packRole: "frontline",
      point: { x: -66.0, y: -21.0 },
      presetId: "preset-aegis-charger",
      ring: 1,
      visualSetKey: "glacier-shell",
      xpRewardOverride: 165,
    },
    {
      accentColorOverride: "#38bdf8",
      damageScale: 4.6,
      healthScale: 8.2,
      id: "frost-wing-1",
      nameOverride: "Rime Wing",
      packId: "frost-2a-south-flank",
      packRole: "flanker",
      point: { x: -70.5, y: -15.5 },
      presetId: "preset-blink-assassin",
      ring: 1,
      visualSetKey: "rime-wing",
      xpRewardOverride: 160,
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
      xpRewardOverride: 160,
    },
    {
      accentColorOverride: "#0ea5e9",
      damageScale: 4.1,
      healthScale: 7.2,
      id: "frost-sw-prism-1",
      nameOverride: "Frost Prism",
      packId: "frost-2a-sw-vanguard",
      packRole: "backline",
      point: { x: -52.0, y: -30.0 },
      presetId: "preset-prism-sentinel",
      ring: 1,
      visualSetKey: "frost-prism",
      xpRewardOverride: 165,
    },
    {
      accentColorOverride: "#0284c7",
      damageScale: 3.7,
      healthScale: 6.3,
      id: "frost-sw-shell-2",
      nameOverride: "Glacier Shell",
      packId: "frost-2a-sw-vanguard",
      packRole: "frontline",
      point: { x: -42.0, y: -26.0 },
      presetId: "preset-aegis-charger",
      ring: 1,
      visualSetKey: "glacier-shell",
      xpRewardOverride: 165,
    },
    {
      accentColorOverride: "#38bdf8",
      damageScale: 4.6,
      healthScale: 8.2,
      id: "frost-sw-wing-3",
      nameOverride: "Rime Wing",
      packId: "frost-2a-sw-vanguard",
      packRole: "flanker",
      point: { x: -34.0, y: -36.0 },
      presetId: "preset-blink-assassin",
      ring: 1,
      visualSetKey: "rime-wing",
      xpRewardOverride: 160,
    },
    {
      accentColorOverride: "#0369a1",
      damageScale: 5.2,
      healthScale: 7.8,
      id: "frost-sw-spire-1",
      nameOverride: "Permafrost Spire",
      packId: "frost-2a-sw-vanguard",
      packRole: "support",
      point: { x: -46.0, y: -38.0 },
      presetId: "preset-voidstone-warden",
      ring: 1,
      visualSetKey: "permafrost-spire",
      xpRewardOverride: 170,
    },

    // Floor 2 · NW Rime Ridge (7 enemies: Pack 2A-2 + Pack 2A-NW)
    {
      accentColorOverride: "#0284c7",
      damageScale: 3.7,
      healthScale: 6.3,
      id: "frost-shell-1",
      nameOverride: "Glacier Shell",
      packId: "frost-2a-north-gate",
      packRole: "frontline",
      point: { x: -56.0, y: 22.0 },
      presetId: "preset-aegis-charger",
      ring: 1,
      visualSetKey: "glacier-shell",
      xpRewardOverride: 165,
    },
    {
      accentColorOverride: "#0ea5e9",
      damageScale: 4.1,
      healthScale: 7.2,
      id: "frost-prism-0",
      nameOverride: "Frost Prism",
      packId: "frost-2a-north-gate",
      packRole: "backline",
      point: { x: -53.5, y: 19.0 },
      presetId: "preset-prism-sentinel",
      ring: 1,
      visualSetKey: "frost-prism",
      xpRewardOverride: 165,
    },
    {
      accentColorOverride: "#38bdf8",
      damageScale: 4.6,
      healthScale: 8.2,
      id: "frost-wing-1b",
      nameOverride: "Frost Slime",
      packId: "frost-2a-north-gate",
      packRole: "flanker",
      point: { x: -62.0, y: 19.5 },
      presetId: "preset-blink-assassin",
      ring: 1,
      visualSetKey: "frost-slime",
      xpRewardOverride: 160,
    },
    {
      accentColorOverride: "#0284c7",
      damageScale: 3.7,
      healthScale: 6.3,
      id: "frost-nw-shell-2",
      nameOverride: "Glacier Shell",
      packId: "frost-2a-nw-ridge",
      packRole: "frontline",
      point: { x: -42.0, y: 28.0 },
      presetId: "preset-aegis-charger",
      ring: 1,
      visualSetKey: "glacier-shell",
      xpRewardOverride: 165,
    },
    {
      accentColorOverride: "#38bdf8",
      damageScale: 4.6,
      healthScale: 8.2,
      id: "frost-nw-wing-2",
      nameOverride: "Rime Wing",
      packId: "frost-2a-nw-ridge",
      packRole: "flanker",
      point: { x: -34.0, y: 34.0 },
      presetId: "preset-blink-assassin",
      ring: 1,
      visualSetKey: "rime-wing",
      xpRewardOverride: 160,
    },
    {
      accentColorOverride: "#0ea5e9",
      damageScale: 4.1,
      healthScale: 7.2,
      id: "frost-nw-prism-2",
      nameOverride: "Frost Prism",
      packId: "frost-2a-nw-ridge",
      packRole: "backline",
      point: { x: -48.0, y: 38.0 },
      presetId: "preset-prism-sentinel",
      ring: 1,
      visualSetKey: "frost-prism",
      xpRewardOverride: 165,
    },
    {
      accentColorOverride: "#0369a1",
      damageScale: 5.2,
      healthScale: 7.8,
      id: "frost-nw-spire-1",
      nameOverride: "Permafrost Spire",
      packId: "frost-2a-nw-ridge",
      packRole: "support",
      point: { x: -62.0, y: 34.0 },
      presetId: "preset-voidstone-warden",
      ring: 1,
      visualSetKey: "permafrost-spire",
      xpRewardOverride: 170,
    },

    // Floor 2 · S Frostbite Shelf (6 enemies: Pack 2C-1 + Pack 2C-2)
    {
      accentColorOverride: "#0284c7",
      damageScale: 4.2,
      healthScale: 7.4,
      id: "frost-shell-2b",
      nameOverride: "Glacier Shell",
      packId: "frost-2c-south-ambush",
      packRole: "frontline",
      point: { x: -14.0, y: -28.0 },
      presetId: "preset-aegis-charger",
      ring: 2,
      visualSetKey: "glacier-shell",
      xpRewardOverride: 165,
    },
    {
      accentColorOverride: "#0ea5e9",
      damageScale: 4.65,
      healthScale: 8.4,
      id: "frost-prism-1",
      nameOverride: "Frost Prism",
      packId: "frost-2c-south-ambush",
      packRole: "backline",
      point: { x: -6.0, y: -34.0 },
      presetId: "preset-prism-sentinel",
      ring: 2,
      visualSetKey: "frost-prism",
      xpRewardOverride: 160,
    },
    {
      accentColorOverride: "#38bdf8",
      damageScale: 5.2,
      healthScale: 9.8,
      id: "frost-wing-3b",
      nameOverride: "Frost Slime",
      packId: "frost-2c-south-ambush",
      packRole: "flanker",
      point: { x: -16.0, y: -38.0 },
      presetId: "preset-blink-assassin",
      ring: 2,
      visualSetKey: "frost-slime",
      xpRewardOverride: 160,
    },
    {
      accentColorOverride: "#0369a1",
      damageScale: 5.8,
      healthScale: 8.6,
      id: "frost-spire-0",
      nameOverride: "Permafrost Spire",
      packId: "frost-2c-center-spire",
      packRole: "support",
      point: { x: 4.0, y: -28.0 },
      presetId: "preset-voidstone-warden",
      ring: 2,
      visualSetKey: "permafrost-spire",
      xpRewardOverride: 170,
    },
    {
      accentColorOverride: "#38bdf8",
      damageScale: 5.4,
      healthScale: 10.45,
      id: "frost-wing-3",
      nameOverride: "Frost Slime",
      packId: "frost-2c-center-spire",
      packRole: "flanker",
      point: { x: 12.0, y: -34.0 },
      presetId: "preset-blink-assassin",
      ring: 2,
      visualSetKey: "frost-slime",
      xpRewardOverride: 160,
    },
    {
      accentColorOverride: "#0ea5e9",
      damageScale: 4.65,
      healthScale: 8.4,
      id: "frost-prism-2",
      nameOverride: "Frost Prism",
      packId: "frost-2c-center-spire",
      packRole: "backline",
      point: { x: 4.0, y: -40.0 },
      presetId: "preset-prism-sentinel",
      ring: 2,
      visualSetKey: "frost-prism",
      xpRewardOverride: 165,
    },

    // Floor 2 · N Crystal Arch (6 enemies: Pack 2C-3 + Pack 2C-North)
    {
      accentColorOverride: "#0284c7",
      damageScale: 4.3,
      healthScale: 7.65,
      id: "frost-shell-2",
      nameOverride: "Glacier Shell",
      packId: "frost-2c-north-arch",
      packRole: "frontline",
      point: { x: -10.0, y: 28.0 },
      presetId: "preset-aegis-charger",
      ring: 2,
      visualSetKey: "glacier-shell",
      xpRewardOverride: 170,
    },
    {
      accentColorOverride: "#0ea5e9",
      damageScale: 4.65,
      healthScale: 8.4,
      id: "frost-prism-2b",
      nameOverride: "Frost Prism",
      packId: "frost-2c-north-arch",
      packRole: "backline",
      point: { x: -2.0, y: 34.0 },
      presetId: "preset-prism-sentinel",
      ring: 2,
      visualSetKey: "frost-prism",
      xpRewardOverride: 170,
    },
    {
      accentColorOverride: "#38bdf8",
      damageScale: 5.4,
      healthScale: 10.45,
      id: "frost-wing-3c",
      nameOverride: "Rime Wing",
      packId: "frost-2c-north-arch",
      packRole: "flanker",
      point: { x: 6.0, y: 28.0 },
      presetId: "preset-blink-assassin",
      ring: 2,
      visualSetKey: "rime-wing",
      xpRewardOverride: 165,
    },
    {
      accentColorOverride: "#0369a1",
      damageScale: 5.8,
      healthScale: 8.6,
      id: "frost-n-spire-1",
      nameOverride: "Permafrost Spire",
      packId: "frost-2c-north-ward",
      packRole: "support",
      point: { x: -12.0, y: 38.0 },
      presetId: "preset-voidstone-warden",
      ring: 2,
      visualSetKey: "permafrost-spire",
      xpRewardOverride: 175,
    },
    {
      accentColorOverride: "#38bdf8",
      damageScale: 5.4,
      healthScale: 10.45,
      id: "frost-n-wing-2",
      nameOverride: "Frost Slime",
      packId: "frost-2c-north-ward",
      packRole: "flanker",
      point: { x: 0.0, y: 42.0 },
      presetId: "preset-blink-assassin",
      ring: 2,
      visualSetKey: "frost-slime",
      xpRewardOverride: 165,
    },
    {
      accentColorOverride: "#0ea5e9",
      damageScale: 4.65,
      healthScale: 8.4,
      id: "frost-n-prism-2",
      nameOverride: "Frost Prism",
      packId: "frost-2c-north-ward",
      packRole: "backline",
      point: { x: 12.0, y: 36.0 },
      presetId: "preset-prism-sentinel",
      ring: 2,
      visualSetKey: "frost-prism",
      xpRewardOverride: 170,
    },

    // Floor 2 · SE Permafrost Bastion (6 enemies: Pack 2E-1 + Pack 2E-3)
    {
      accentColorOverride: "#0369a1",
      damageScale: 6.8,
      healthScale: 10.0,
      id: "frost-spire-1",
      nameOverride: "Permafrost Spire",
      packId: "frost-2e-south-ridge",
      packRole: "support",
      point: { x: 34.0, y: -26.0 },
      presetId: "preset-voidstone-warden",
      ring: 3,
      visualSetKey: "permafrost-spire",
      xpRewardOverride: 180,
    },
    {
      accentColorOverride: "#38bdf8",
      damageScale: 6.0,
      healthScale: 12.3,
      id: "frost-wing-4",
      nameOverride: "Rime Wing",
      packId: "frost-2e-south-ridge",
      packRole: "flanker",
      point: { x: 42.0, y: -22.0 },
      presetId: "preset-blink-assassin",
      ring: 3,
      visualSetKey: "rime-wing",
      xpRewardOverride: 175,
    },
    {
      accentColorOverride: "#0ea5e9",
      damageScale: 5.3,
      healthScale: 9.6,
      id: "frost-prism-3",
      nameOverride: "Frost Prism",
      packId: "frost-2e-south-ridge",
      packRole: "backline",
      point: { x: 30.0, y: -34.0 },
      presetId: "preset-prism-sentinel",
      ring: 3,
      visualSetKey: "frost-prism",
      xpRewardOverride: 175,
    },
    {
      accentColorOverride: "#0284c7",
      damageScale: 4.6,
      healthScale: 8.7,
      id: "frost-shell-3",
      nameOverride: "Glacier Shell",
      packId: "frost-2e-gate-wall",
      packRole: "frontline",
      point: { x: 50.0, y: -30.0 },
      presetId: "preset-aegis-charger",
      ring: 3,
      visualSetKey: "glacier-shell",
      xpRewardOverride: 180,
    },
    {
      accentColorOverride: "#0369a1",
      damageScale: 6.8,
      healthScale: 10.0,
      id: "frost-spire-2b",
      nameOverride: "Permafrost Spire",
      packId: "frost-2e-gate-wall",
      packRole: "support",
      point: { x: 56.0, y: -38.0 },
      presetId: "preset-voidstone-warden",
      ring: 3,
      visualSetKey: "permafrost-spire",
      xpRewardOverride: 180,
    },
    {
      accentColorOverride: "#0ea5e9",
      damageScale: 5.5,
      healthScale: 9.8,
      id: "frost-prism-3b",
      nameOverride: "Frost Prism",
      packId: "frost-2e-gate-wall",
      packRole: "backline",
      point: { x: 44.0, y: -38.0 },
      presetId: "preset-prism-sentinel",
      ring: 3,
      visualSetKey: "frost-prism",
      xpRewardOverride: 175,
    },

    // Floor 2 · NE Crystal Vault (7 enemies: Alpha Hoarfrost Warden + Pack 2E-2 + Pack 2E-NE)
    {
      accentColorOverride: "#075985",
      damageScale: 5.15,
      healthScale: 29.0,
      id: "frost-warden-1",
      isAlpha: true,
      nameOverride: "Hoarfrost Warden",
      packId: "frost-2e-alpha-bastion",
      packRole: "leader",
      point: { x: 38.0, y: 24.0 },
      presetId: "preset-aegis-charger",
      ring: 3,
      scaleOverride: 1.28,
      visualSetKey: "hoarfrost-warden",
      xpRewardOverride: 250,
    },
    {
      accentColorOverride: "#0369a1",
      damageScale: 6.8,
      healthScale: 10.0,
      id: "frost-spire-2",
      nameOverride: "Permafrost Spire",
      packId: "frost-2e-alpha-bastion",
      packRole: "support",
      point: { x: 46.0, y: 22.0 },
      presetId: "preset-voidstone-warden",
      ring: 3,
      visualSetKey: "permafrost-spire",
      xpRewardOverride: 180,
    },
    {
      accentColorOverride: "#38bdf8",
      damageScale: 6.0,
      healthScale: 12.3,
      id: "frost-wing-4b",
      nameOverride: "Frost Slime",
      packId: "frost-2e-alpha-bastion",
      packRole: "flanker",
      point: { x: 32.0, y: 30.0 },
      presetId: "preset-blink-assassin",
      ring: 3,
      visualSetKey: "frost-slime",
      xpRewardOverride: 175,
    },
    {
      accentColorOverride: "#0284c7",
      damageScale: 4.6,
      healthScale: 8.7,
      id: "frost-ne-shell-1",
      nameOverride: "Glacier Shell",
      packId: "frost-2e-ne-vault",
      packRole: "frontline",
      point: { x: 54.0, y: 30.0 },
      presetId: "preset-aegis-charger",
      ring: 3,
      visualSetKey: "glacier-shell",
      xpRewardOverride: 180,
    },
    {
      accentColorOverride: "#0ea5e9",
      damageScale: 5.5,
      healthScale: 9.8,
      id: "frost-ne-prism-1",
      nameOverride: "Frost Prism",
      packId: "frost-2e-ne-vault",
      packRole: "backline",
      point: { x: 44.0, y: 36.0 },
      presetId: "preset-prism-sentinel",
      ring: 3,
      visualSetKey: "frost-prism",
      xpRewardOverride: 175,
    },
    {
      accentColorOverride: "#38bdf8",
      damageScale: 6.0,
      healthScale: 12.3,
      id: "frost-ne-wing-2",
      nameOverride: "Rime Wing",
      packId: "frost-2e-ne-vault",
      packRole: "flanker",
      point: { x: 58.0, y: 38.0 },
      presetId: "preset-blink-assassin",
      ring: 3,
      visualSetKey: "rime-wing",
      xpRewardOverride: 175,
    },
    {
      accentColorOverride: "#0369a1",
      damageScale: 6.8,
      healthScale: 10.0,
      id: "frost-ne-spire-2",
      nameOverride: "Permafrost Spire",
      packId: "frost-2e-ne-vault",
      packRole: "support",
      point: { x: 34.0, y: 40.0 },
      presetId: "preset-voidstone-warden",
      ring: 3,
      visualSetKey: "permafrost-spire",
      xpRewardOverride: 180,
    },

    // === Act 1 · Earth (Mossroot Hollow, Lv. 1–10, x ∈ [-224, -76]) — 50 constructs + 6 built-in = 56 enemies across all 11 outer rooms ===
    // Floor 1 · SW Rootbound Approach (5 enemies: Pack 1A-1 + Pack 1A-SW)
    {
      accentColorOverride: "#15803d",
      damageScale: 1.15,
      healthScale: 1.4,
      id: "earth-scout-1",
      nameOverride: "Bramble Skirmisher",
      packId: "earth-1a-south-scout",
      packRole: "backline",
      point: { x: -196, y: -15 },
      presetId: "preset-thorn-skirmisher",
      ring: 1,
      visualSetKey: "mushroom-archer",
      xpRewardOverride: 35,
    },
    {
      accentColorOverride: "#785a2e",
      damageScale: 1.25,
      healthScale: 1.65,
      id: "earth-sw-burrower-1",
      nameOverride: "Loam Burrower",
      packId: "earth-1a-sw-flank",
      packRole: "flanker",
      point: { x: -178, y: -14 },
      presetId: "preset-burrow-mole",
      ring: 1,
      visualSetKey: "loam-burrower",
      xpRewardOverride: 40,
    },

    // Floor 1 · SSW Briarside Pocket (5 enemies: Pack 1A-2 + Pack 1A-SSW)
    {
      accentColorOverride: "#785a2e",
      damageScale: 1.25,
      healthScale: 1.65,
      id: "earth-burrower-0",
      nameOverride: "Loam Burrower",
      packId: "earth-1a-north-gate",
      packRole: "flanker",
      point: { x: -208, y: -41 },
      presetId: "preset-burrow-mole",
      ring: 1,
      visualSetKey: "loam-burrower",
      xpRewardOverride: 40,
    },
    {
      accentColorOverride: "#15803d",
      damageScale: 1.15,
      healthScale: 1.4,
      id: "earth-ssw-scout-1",
      nameOverride: "Bramble Skirmisher",
      packId: "earth-1a-ssw-vault",
      packRole: "backline",
      point: { x: -218, y: -42 },
      presetId: "preset-thorn-skirmisher",
      ring: 1,
      visualSetKey: "mushroom-archer",
      xpRewardOverride: 35,
    },
    {
      accentColorOverride: "#785a2e",
      damageScale: 1.25,
      healthScale: 1.65,
      id: "earth-ssw-burrower-2",
      nameOverride: "Loam Burrower",
      packId: "earth-1a-ssw-vault",
      packRole: "flanker",
      point: { x: -197, y: -42 },
      presetId: "preset-burrow-mole",
      ring: 1,
      visualSetKey: "loam-burrower",
      xpRewardOverride: 40,
    },

    // Floor 1 · S Loam Burrows (5 enemies: Pack 1C-1 + Pack 1C-S)
    {
      accentColorOverride: "#15803d",
      damageScale: 1.65,
      healthScale: 2.75,
      id: "earth-skirmisher-1",
      nameOverride: "Bramble Skirmisher",
      packId: "earth-1c-south-ambush",
      packRole: "backline",
      point: { x: -174, y: -32 },
      presetId: "preset-thorn-skirmisher",
      ring: 2,
      visualSetKey: "mushroom-archer",
      xpRewardOverride: 45,
    },
    {
      accentColorOverride: "#785a2e",
      damageScale: 1.82,
      healthScale: 3.0,
      id: "earth-burrower-1",
      nameOverride: "Loam Burrower",
      packId: "earth-1c-south-ambush",
      packRole: "flanker",
      point: { x: -166, y: -37 },
      presetId: "preset-burrow-mole",
      ring: 2,
      visualSetKey: "loam-burrower",
      xpRewardOverride: 45,
    },
    {
      accentColorOverride: "#3f6212",
      damageScale: 2.0,
      healthScale: 2.8,
      id: "earth-caller-1",
      nameOverride: "Rootcaller",
      packId: "earth-1c-south-ambush",
      packRole: "support",
      point: { x: -160, y: -31 },
      presetId: "preset-brood-caller",
      ring: 2,
      visualSetKey: "rootcaller",
      xpRewardOverride: 45,
    },
    {
      accentColorOverride: "#65604d",
      damageScale: 1.7,
      healthScale: 2.6,
      id: "earth-s-mimic-1",
      nameOverride: "Stoneback Mimic",
      packId: "earth-1c-s-den",
      packRole: "frontline",
      point: { x: -180, y: -40 },
      presetId: "preset-chest-mimic",
      ring: 2,
      visualSetKey: "stoneback-mimic",
      xpRewardOverride: 50,
    },
    {
      accentColorOverride: "#15803d",
      damageScale: 1.65,
      healthScale: 2.75,
      id: "earth-s-skirmisher-2",
      nameOverride: "Bramble Skirmisher",
      packId: "earth-1c-s-den",
      packRole: "backline",
      point: { x: -164, y: -22 },
      presetId: "preset-thorn-skirmisher",
      ring: 2,
      visualSetKey: "mushroom-archer",
      xpRewardOverride: 45,
    },

    // Floor 1 · SE-South Root Cleft (4 enemies: Pack 1C-2)
    {
      accentColorOverride: "#65604d",
      damageScale: 1.7,
      healthScale: 2.6,
      id: "earth-mimic-0",
      nameOverride: "Stoneback Mimic",
      packId: "earth-1c-center-crossfire",
      packRole: "frontline",
      point: { x: -142, y: -38 },
      presetId: "preset-chest-mimic",
      ring: 2,
      visualSetKey: "stoneback-mimic",
      xpRewardOverride: 50,
    },
    {
      accentColorOverride: "#15803d",
      damageScale: 1.65,
      healthScale: 2.75,
      id: "earth-skirmisher-2",
      nameOverride: "Bramble Skirmisher",
      packId: "earth-1c-center-crossfire",
      packRole: "backline",
      point: { x: -134, y: -41 },
      presetId: "preset-thorn-skirmisher",
      ring: 2,
      visualSetKey: "mushroom-archer",
      xpRewardOverride: 45,
    },
    {
      accentColorOverride: "#785a2e",
      damageScale: 1.75,
      healthScale: 2.8,
      id: "earth-burrower-1b",
      nameOverride: "Loam Burrower",
      packId: "earth-1c-center-crossfire",
      packRole: "flanker",
      point: { x: -139, y: -32 },
      presetId: "preset-burrow-mole",
      ring: 2,
      visualSetKey: "loam-burrower",
      xpRewardOverride: 45,
    },
    {
      accentColorOverride: "#3f6212",
      damageScale: 1.9,
      healthScale: 2.8,
      id: "earth-ses-caller-1",
      nameOverride: "Rootcaller",
      packId: "earth-1c-center-crossfire",
      packRole: "support",
      point: { x: -133, y: -34 },
      presetId: "preset-brood-caller",
      ring: 2,
      visualSetKey: "rootcaller",
      xpRewardOverride: 45,
    },

    // Floor 1 · SE Bramble Vault (6 enemies: Alpha sprite-3 + Pack 1C-3 + Pack 1C-SE)
    {
      accentColorOverride: "#3f6212",
      damageScale: 1.9,
      healthScale: 2.8,
      id: "earth-caller-1b",
      nameOverride: "Rootcaller",
      packId: "earth-1c-alpha-grove",
      packRole: "support",
      point: { x: -92, y: -37 },
      presetId: "preset-brood-caller",
      ring: 2,
      visualSetKey: "rootcaller",
      xpRewardOverride: 45,
    },
    {
      accentColorOverride: "#15803d",
      damageScale: 1.65,
      healthScale: 2.75,
      id: "earth-skirmisher-1b",
      nameOverride: "Bramble Skirmisher",
      packId: "earth-1c-alpha-grove",
      packRole: "backline",
      point: { x: -107, y: -38 },
      presetId: "preset-thorn-skirmisher",
      ring: 2,
      visualSetKey: "mushroom-archer",
      xpRewardOverride: 45,
    },
    {
      accentColorOverride: "#65604d",
      damageScale: 1.7,
      healthScale: 2.6,
      id: "earth-se-mimic-1",
      nameOverride: "Stoneback Mimic",
      packId: "earth-1c-se-guard",
      packRole: "frontline",
      point: { x: -116, y: -28 },
      presetId: "preset-chest-mimic",
      ring: 2,
      visualSetKey: "stoneback-mimic",
      xpRewardOverride: 50,
    },
    {
      accentColorOverride: "#785a2e",
      damageScale: 1.75,
      healthScale: 2.8,
      id: "earth-se-burrower-1",
      nameOverride: "Loam Burrower",
      packId: "earth-1c-se-guard",
      packRole: "flanker",
      point: { x: -108, y: -22 },
      presetId: "preset-burrow-mole",
      ring: 2,
      visualSetKey: "loam-burrower",
      xpRewardOverride: 45,
    },
    {
      accentColorOverride: "#15803d",
      damageScale: 1.65,
      healthScale: 2.75,
      id: "earth-se-skirmisher-2",
      nameOverride: "Bramble Skirmisher",
      packId: "earth-1c-se-guard",
      packRole: "backline",
      point: { x: -86, y: -24 },
      presetId: "preset-thorn-skirmisher",
      ring: 2,
      visualSetKey: "mushroom-archer",
      xpRewardOverride: 45,
    },

    // Floor 1 · ESE Spore Gallery (5 enemies: Pack 1E-2 + Pack 1E-ESE)
    {
      accentColorOverride: "#65604d",
      damageScale: 2.36,
      healthScale: 3.5,
      id: "earth-mimic-1",
      nameOverride: "Stoneback Mimic",
      packId: "earth-1e-south-trap",
      packRole: "frontline",
      point: { x: -110, y: -10 },
      presetId: "preset-chest-mimic",
      ring: 3,
      visualSetKey: "stoneback-mimic",
      xpRewardOverride: 50,
    },
    {
      accentColorOverride: "#785a2e",
      damageScale: 2.18,
      healthScale: 4.05,
      id: "earth-burrower-2",
      nameOverride: "Loam Burrower",
      packId: "earth-1e-south-trap",
      packRole: "flanker",
      point: { x: -100, y: -11 },
      presetId: "preset-burrow-mole",
      ring: 3,
      visualSetKey: "loam-burrower",
      xpRewardOverride: 45,
    },
    {
      accentColorOverride: "#15803d",
      damageScale: 2.35,
      healthScale: 4.2,
      id: "earth-skirmisher-3b",
      nameOverride: "Bramble Skirmisher",
      packId: "earth-1e-south-trap",
      packRole: "backline",
      point: { x: -92, y: -9 },
      presetId: "preset-thorn-skirmisher",
      ring: 3,
      visualSetKey: "mushroom-archer",
      xpRewardOverride: 45,
    },
    {
      accentColorOverride: "#3f6212",
      damageScale: 2.45,
      healthScale: 3.95,
      id: "earth-ese-caller-1",
      nameOverride: "Rootcaller",
      packId: "earth-1e-ese-flank",
      packRole: "support",
      point: { x: -122, y: -10 },
      presetId: "preset-brood-caller",
      ring: 3,
      visualSetKey: "rootcaller",
      xpRewardOverride: 45,
    },
    {
      accentColorOverride: "#785a2e",
      damageScale: 2.1,
      healthScale: 3.85,
      id: "earth-ese-burrower-2",
      nameOverride: "Loam Burrower",
      packId: "earth-1e-ese-flank",
      packRole: "flanker",
      point: { x: -84, y: -9 },
      presetId: "preset-burrow-mole",
      ring: 3,
      visualSetKey: "loam-burrower",
      xpRewardOverride: 45,
    },

    // Floor 1 · NE Canopy Bastion (6 enemies: Pack 1E-1 + Pack 1E-NE)
    {
      accentColorOverride: "#3f6212",
      damageScale: 2.45,
      healthScale: 3.95,
      id: "earth-caller-2",
      nameOverride: "Rootcaller",
      packId: "earth-1e-north-flank",
      packRole: "support",
      point: { x: -104, y: 24 },
      presetId: "preset-brood-caller",
      ring: 3,
      visualSetKey: "rootcaller",
      xpRewardOverride: 50,
    },
    {
      accentColorOverride: "#15803d",
      damageScale: 2.45,
      healthScale: 4.5,
      id: "earth-skirmisher-3",
      nameOverride: "Bramble Skirmisher",
      packId: "earth-1e-north-flank",
      packRole: "backline",
      point: { x: -92, y: 26 },
      presetId: "preset-thorn-skirmisher",
      ring: 3,
      visualSetKey: "mushroom-archer",
      xpRewardOverride: 45,
    },
    {
      accentColorOverride: "#785a2e",
      damageScale: 2.1,
      healthScale: 3.85,
      id: "earth-burrower-2b",
      nameOverride: "Loam Burrower",
      packId: "earth-1e-north-flank",
      packRole: "flanker",
      point: { x: -98, y: 33 },
      presetId: "preset-burrow-mole",
      ring: 3,
      visualSetKey: "loam-burrower",
      xpRewardOverride: 45,
    },
    {
      accentColorOverride: "#65604d",
      damageScale: 2.36,
      healthScale: 3.5,
      id: "earth-ne-mimic-1",
      nameOverride: "Stoneback Mimic",
      packId: "earth-1e-ne-bastion",
      packRole: "frontline",
      point: { x: -112, y: 16 },
      presetId: "preset-chest-mimic",
      ring: 3,
      visualSetKey: "stoneback-mimic",
      xpRewardOverride: 50,
    },
    {
      accentColorOverride: "#65604d",
      damageScale: 2.36,
      healthScale: 3.5,
      id: "earth-ne-mimic-2",
      nameOverride: "Stoneback Mimic",
      packId: "earth-1e-ne-bastion",
      packRole: "frontline",
      point: { x: -86, y: 16 },
      presetId: "preset-chest-mimic",
      ring: 3,
      visualSetKey: "stoneback-mimic",
      xpRewardOverride: 50,
    },
    {
      accentColorOverride: "#15803d",
      damageScale: 2.4,
      healthScale: 4.4,
      id: "earth-ne-skirmisher-2",
      nameOverride: "Bramble Skirmisher",
      packId: "earth-1e-ne-bastion",
      packRole: "backline",
      point: { x: -86, y: 36 },
      presetId: "preset-thorn-skirmisher",
      ring: 3,
      visualSetKey: "mushroom-archer",
      xpRewardOverride: 45,
    },

    // Floor 1 · N Bramble Ridge (5 enemies: Pack 1E-N1 + Pack 1E-N2)
    {
      accentColorOverride: "#65604d",
      damageScale: 2.36,
      healthScale: 3.5,
      id: "earth-n-mimic-1",
      nameOverride: "Stoneback Mimic",
      packId: "earth-1e-n-ridge",
      packRole: "frontline",
      point: { x: -134, y: 32 },
      presetId: "preset-chest-mimic",
      ring: 3,
      visualSetKey: "stoneback-mimic",
      xpRewardOverride: 50,
    },
    {
      accentColorOverride: "#15803d",
      damageScale: 2.4,
      healthScale: 4.4,
      id: "earth-n-skirmisher-1",
      nameOverride: "Bramble Skirmisher",
      packId: "earth-1e-n-ridge",
      packRole: "backline",
      point: { x: -126, y: 38 },
      presetId: "preset-thorn-skirmisher",
      ring: 3,
      visualSetKey: "mushroom-archer",
      xpRewardOverride: 45,
    },
    {
      accentColorOverride: "#785a2e",
      damageScale: 2.18,
      healthScale: 4.05,
      id: "earth-n-burrower-1",
      nameOverride: "Loam Burrower",
      packId: "earth-1e-n-ridge",
      packRole: "flanker",
      point: { x: -118, y: 32 },
      presetId: "preset-burrow-mole",
      ring: 3,
      visualSetKey: "loam-burrower",
      xpRewardOverride: 45,
    },
    {
      accentColorOverride: "#3f6212",
      damageScale: 2.45,
      healthScale: 3.95,
      id: "earth-n-caller-1",
      nameOverride: "Rootcaller",
      packId: "earth-1e-n-stalk",
      packRole: "support",
      point: { x: -138, y: 22 },
      presetId: "preset-brood-caller",
      ring: 3,
      visualSetKey: "rootcaller",
      xpRewardOverride: 45,
    },
    {
      accentColorOverride: "#15803d",
      damageScale: 2.35,
      healthScale: 4.2,
      id: "earth-n-skirmisher-2",
      nameOverride: "Bramble Skirmisher",
      packId: "earth-1e-n-stalk",
      packRole: "backline",
      point: { x: -124, y: 27 },
      presetId: "preset-thorn-skirmisher",
      ring: 3,
      visualSetKey: "mushroom-archer",
      xpRewardOverride: 45,
    },

    // Floor 1 · NNW Hollow Grove (5 enemies: Pack 1E-NNW1 + Pack 1E-NNW2)
    {
      accentColorOverride: "#65604d",
      damageScale: 2.36,
      healthScale: 3.6,
      id: "earth-nnw-mimic-1",
      nameOverride: "Stoneback Mimic",
      packId: "earth-1e-nnw-grove",
      packRole: "frontline",
      point: { x: -172, y: 30 },
      presetId: "preset-chest-mimic",
      ring: 3,
      visualSetKey: "stoneback-mimic",
      xpRewardOverride: 50,
    },
    {
      accentColorOverride: "#3f6212",
      damageScale: 2.45,
      healthScale: 3.95,
      id: "earth-nnw-caller-1",
      nameOverride: "Rootcaller",
      packId: "earth-1e-nnw-grove",
      packRole: "support",
      point: { x: -162, y: 36 },
      presetId: "preset-brood-caller",
      ring: 3,
      visualSetKey: "rootcaller",
      xpRewardOverride: 45,
    },
    {
      accentColorOverride: "#15803d",
      damageScale: 2.4,
      healthScale: 4.4,
      id: "earth-nnw-skirmisher-1",
      nameOverride: "Bramble Skirmisher",
      packId: "earth-1e-nnw-grove",
      packRole: "backline",
      point: { x: -180, y: 36 },
      presetId: "preset-thorn-skirmisher",
      ring: 3,
      visualSetKey: "mushroom-archer",
      xpRewardOverride: 45,
    },
    {
      accentColorOverride: "#785a2e",
      damageScale: 2.18,
      healthScale: 4.05,
      id: "earth-nnw-burrower-1",
      nameOverride: "Loam Burrower",
      packId: "earth-1e-nnw-guard",
      packRole: "flanker",
      point: { x: -166, y: 26 },
      presetId: "preset-burrow-mole",
      ring: 3,
      visualSetKey: "loam-burrower",
      xpRewardOverride: 45,
    },
    {
      accentColorOverride: "#3f6212",
      damageScale: 2.45,
      healthScale: 3.95,
      id: "earth-nnw-caller-2",
      nameOverride: "Rootcaller",
      packId: "earth-1e-nnw-guard",
      packRole: "support",
      point: { x: -178, y: 29 },
      presetId: "preset-brood-caller",
      ring: 3,
      visualSetKey: "rootcaller",
      xpRewardOverride: 45,
    },

    // Floor 1 · NW Reliquary (5 enemies: Pack 1E-NW1 + Pack 1E-NW2)
    {
      accentColorOverride: "#65604d",
      damageScale: 2.36,
      healthScale: 3.6,
      id: "earth-nw-mimic-1",
      nameOverride: "Stoneback Mimic",
      packId: "earth-1e-nw-reliquary",
      packRole: "frontline",
      point: { x: -204, y: 30 },
      presetId: "preset-chest-mimic",
      ring: 3,
      visualSetKey: "stoneback-mimic",
      xpRewardOverride: 50,
    },
    {
      accentColorOverride: "#3f6212",
      damageScale: 2.45,
      healthScale: 3.95,
      id: "earth-nw-caller-1",
      nameOverride: "Rootcaller",
      packId: "earth-1e-nw-reliquary",
      packRole: "support",
      point: { x: -214, y: 38 },
      presetId: "preset-brood-caller",
      ring: 3,
      visualSetKey: "rootcaller",
      xpRewardOverride: 45,
    },
    {
      accentColorOverride: "#15803d",
      damageScale: 2.4,
      healthScale: 4.4,
      id: "earth-nw-skirmisher-1",
      nameOverride: "Bramble Skirmisher",
      packId: "earth-1e-nw-reliquary",
      packRole: "backline",
      point: { x: -196, y: 38 },
      presetId: "preset-thorn-skirmisher",
      ring: 3,
      visualSetKey: "mushroom-archer",
      xpRewardOverride: 45,
    },
    {
      accentColorOverride: "#785a2e",
      damageScale: 2.18,
      healthScale: 4.05,
      id: "earth-nw-burrower-1",
      nameOverride: "Loam Burrower",
      packId: "earth-1e-nw-ward",
      packRole: "flanker",
      point: { x: -214, y: 26 },
      presetId: "preset-burrow-mole",
      ring: 3,
      visualSetKey: "loam-burrower",
      xpRewardOverride: 45,
    },
    {
      accentColorOverride: "#15803d",
      damageScale: 2.35,
      healthScale: 4.2,
      id: "earth-nw-skirmisher-2",
      nameOverride: "Bramble Skirmisher",
      packId: "earth-1e-nw-ward",
      packRole: "backline",
      point: { x: -196, y: 26 },
      presetId: "preset-thorn-skirmisher",
      ring: 3,
      visualSetKey: "mushroom-archer",
      xpRewardOverride: 45,
    },

    // Floor 1 · WNW Sanctum Threshold (5 enemies: Pack 1E-3 + Pack 1E-WNW)
    {
      accentColorOverride: "#65604d",
      damageScale: 2.36,
      healthScale: 3.6,
      id: "earth-mimic-2",
      nameOverride: "Stoneback Mimic",
      packId: "earth-1e-gate-gauntlet",
      packRole: "frontline",
      point: { x: -192, y: 14 },
      presetId: "preset-chest-mimic",
      ring: 3,
      visualSetKey: "stoneback-mimic",
      xpRewardOverride: 50,
    },
    {
      accentColorOverride: "#3f6212",
      damageScale: 2.45,
      healthScale: 3.95,
      id: "earth-caller-2b",
      nameOverride: "Rootcaller",
      packId: "earth-1e-gate-gauntlet",
      packRole: "support",
      point: { x: -202, y: 15 },
      presetId: "preset-brood-caller",
      ring: 3,
      visualSetKey: "rootcaller",
      xpRewardOverride: 45,
    },
    {
      accentColorOverride: "#15803d",
      damageScale: 2.4,
      healthScale: 4.4,
      id: "earth-skirmisher-3c",
      nameOverride: "Bramble Skirmisher",
      packId: "earth-1e-gate-gauntlet",
      packRole: "backline",
      point: { x: -184, y: 15 },
      presetId: "preset-thorn-skirmisher",
      ring: 3,
      visualSetKey: "mushroom-archer",
      xpRewardOverride: 45,
    },
    {
      accentColorOverride: "#785a2e",
      damageScale: 2.18,
      healthScale: 4.05,
      id: "earth-wnw-burrower-1",
      nameOverride: "Loam Burrower",
      packId: "earth-1e-wnw-vanguard",
      packRole: "flanker",
      point: { x: -212, y: 14 },
      presetId: "preset-burrow-mole",
      ring: 3,
      visualSetKey: "loam-burrower",
      xpRewardOverride: 45,
    },
    {
      accentColorOverride: "#65604d",
      damageScale: 2.36,
      healthScale: 3.6,
      id: "earth-wnw-mimic-2",
      nameOverride: "Stoneback Mimic",
      packId: "earth-1e-wnw-vanguard",
      packRole: "frontline",
      point: { x: -172, y: 14 },
      presetId: "preset-chest-mimic",
      ring: 3,
      visualSetKey: "stoneback-mimic",
      xpRewardOverride: 45,
    },
  ];

/** Curated 3-phase Boss Lab Act Bosses guarding Gate 1 (`-76`), Gate 2 (`72`), and Exit Gate (`228`). */
export const REGION_CONSTRUCT_BOSS_SPAWNS: readonly WorldConstructBossSpawn[] =
  [
    {
      accentColorOverride: "#366931",
      arenaRadius: 10.2,
      damageScale: 3.6,
      encounterId: "boss-meadow-golem",
      healthScale: 9,
      id: "boss-meadow-golem",
      nameOverride: "Mossroot Golem",
      // Central circular Boss Room of Floor 1 (Mossroot Hollow)
      point: { x: -150, y: 0 },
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
      damageScale: 5.2,
      encounterId: "boss-frost-colossus",
      healthScale: 13.5,
      id: "zone-boss-frost-colossus",
      nameOverride: "Frostbound Monolith",
      // Central hexagonal Boss Room of Floor 2 (Frostspire Reach)
      point: { x: -2, y: 0 },
      presetId: "boss-preset-erma",
      rewardId: "Floor 3 Stairs Unsealed",
      subtitleOverride: "Lv. 20 Floor 2 Guardian",
      victoryPolicy: "encounter-reward",
      xpRewardOverride: 1080,
    },
    {
      accentColorOverride: "#dc2626",
      arenaRadius: 11.2,
      damageScale: 7.5,
      encounterId: "boss-ember-wyrm",
      healthScale: 19.5,
      id: "zone-boss-ember-wyrm",
      nameOverride: "Cinder Wyrm",
      // Central circular Boss Pit of Floor 3 (Ember Caldera)
      point: { x: 150, y: 0 },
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
  // Floor Entry Sanctums · Safe enemy-free arrival chambers with a full-restore Healing Fountain
  {
    healAmount: 9999,
    id: "fountain-earth-entry",
    kind: "fountain",
    manaAmount: 9999,
    name: "Mossy Threshold Healing Fountain",
    point: { x: -192, y: 0 },
    xpAmount: 0,
  },
  {
    healAmount: 9999,
    id: "fountain-frost-entry",
    kind: "fountain",
    manaAmount: 9999,
    name: "Rime Sanctum Healing Fountain",
    point: { x: -54, y: 0 },
    xpAmount: 0,
  },
  {
    healAmount: 9999,
    id: "fountain-fire-entry",
    kind: "fountain",
    manaAmount: 9999,
    name: "Ash Sanctum Healing Fountain",
    point: { x: 94, y: 0 },
    xpAmount: 0,
  },
  // Inter-floor Breathing-Room Landings · Free Full-Restore Healing Fountains
  {
    healAmount: 9999,
    id: "fountain-rest-1-2",
    kind: "fountain",
    manaAmount: 9999,
    name: "Moss-Frost Healing Fountain",
    point: { x: 300, y: 0 },
    xpAmount: 0,
  },
  {
    healAmount: 9999,
    id: "fountain-rest-2-3",
    kind: "fountain",
    manaAmount: 9999,
    name: "Frost-Ember Healing Fountain",
    point: { x: 324, y: 0 },
    xpAmount: 0,
  },
  {
    healAmount: 9999,
    id: "fountain-rest-3-4",
    kind: "fountain",
    manaAmount: 9999,
    name: "Threshold Healing Fountain",
    point: { x: 348, y: 0 },
    xpAmount: 0,
  },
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
    point: { x: 92, y: -32 },
    xpAmount: 220,
  },
  {
    healAmount: 9999,
    id: "fountain-fire",
    kind: "fountain",
    manaAmount: 9999,
    name: "Ember Healing Fountain",
    // Floor 3 · NE Ember Spring sanctuary room
    point: { x: 202, y: 31 },
    xpAmount: 0,
  },
  {
    healAmount: 110,
    id: "forage-fire-2",
    name: "Cinder Fig",
    point: { x: 194, y: -20 },
    xpAmount: 260,
  },
  // Act 2 · Frost (Frostspire Reach, Lv. 10–20)
  {
    healAmount: 55,
    id: "forage-frost-1",
    name: "Frostberry Sprig",
    point: { x: -56, y: -24 },
    xpAmount: 120,
  },
  {
    healAmount: 9999,
    id: "fountain-frost",
    kind: "fountain",
    manaAmount: 9999,
    name: "Frostwell Healing Fountain",
    // Floor 2 · East Frostwell Sanctuary room
    point: { x: 46, y: 0 },
    xpAmount: 0,
  },
  {
    healAmount: 70,
    id: "forage-frost-2",
    name: "Snowmint Cluster",
    point: { x: 40, y: 20 },
    xpAmount: 160,
  },
  // Act 1 · Earth (Mossroot Hollow, Lv. 1–10)
  {
    healAmount: 24,
    id: "forage-earth-1",
    name: "Mossberry Cluster",
    point: { x: -214, y: -18 },
    xpAmount: 60,
  },
  {
    healAmount: 9999,
    id: "fountain-earth",
    kind: "fountain",
    manaAmount: 9999,
    name: "Mossroot Healing Fountain",
    // Floor 1 · East Spring of Roots sanctuary room
    point: { x: -104, y: 4 },
    xpAmount: 0,
  },
  {
    healAmount: 32,
    id: "forage-earth-2",
    name: "Dewcap Mushroom",
    point: { x: -92, y: 6 },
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
    point: { x: -60, y: 4 },
    radius: 2.6,
    text: "A frosted brass transit dial bolted into tower masonry. Scratched along the rim: 'ELEVENTH EXODUS — CROSSING KEY LOST. DO NOT FOLLOW.'",
    title: "Frozen Transit Dial",
  },
  {
    id: "lore-earth-monolith",
    point: { x: -200, y: 2 },
    radius: 2.6,
    text: "Bent green highway steel swallowed by creeping roots inside the stonework. Faded reflective letters still read: 'EXIT 14 — SPIRE PERIMETER.'",
    title: "Moss-Swallowed Sign",
  },
  {
    id: "lore-rest-1-2",
    point: { x: 294.5, y: -3.8 },
    radius: 2.2,
    text: "Catch your breath beside the fountain. Drink to restore full HP & MP, check your Journal and Weapons, and ascend when you are ready for Frostspire Reach.",
    title: "Moss-Frost Rest Stone",
  },
  {
    id: "lore-rest-2-3",
    point: { x: 318.5, y: -3.8 },
    radius: 2.2,
    text: "A quiet stone landing above the frostline. Rest at the healing fountain and tune your build before climbing into Ember Caldera.",
    title: "Frost-Ember Rest Stone",
  },
  {
    id: "lore-rest-3-4",
    point: { x: 342.5, y: -3.8 },
    radius: 2.2,
    text: "The last calm chamber before the Astral Threshold. Drink deep, prepare your weapons, and step upward when ready to face the Archon.",
    title: "Threshold Rest Stone",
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
