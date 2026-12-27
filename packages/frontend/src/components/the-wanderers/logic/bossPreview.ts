import {
  type AffinityPath,
  REGION_CONSTRUCT_BOSS_SPAWNS,
  REGION_ITEMS,
} from "../data/regionContent";
import { getEvolutionBranchOptions } from "./evolutions";
import {
  allocateStatPoint,
  computeDerivedStats,
  type GameplayState,
  selectEvolutionChoice,
} from "./gameplayLoop";
import type { AllocatedStats } from "./gameplayTypes";
import { createWildsGameplayState } from "./homeTown";
import type { GridPoint } from "./wandererSimulation";
import { createInitialWeaponArsenal, grantWeaponToArsenal } from "./weaponGems";
import { resolveWorldPosition, type WorldMapData } from "./worldMap";

/** Curated weapon + gem bundle equipped on a hotbar slot during a boss preview. */
interface BossPreviewWeaponSpec {
  baseWeaponId: string;
  gemIds: readonly string[];
  slotIndex: 0 | 2 | 3;
}

/** Declarative level, evolution, gear, and position preset for previewing a Wilds boss. */
export interface BossPreviewPreset {
  accentColor: string;
  affinity: AffinityPath | null;
  arenaRadius: number;
  bossId: string;
  bossPoint: GridPoint;
  evolutionTier: 0 | 1 | 2 | 3;
  /** Whether the preset targets a roaming Alpha Relic Guardian rather than a dormant boss. */
  isAlphaGuardian?: boolean;
  /** Optional role classification for per-level Admin preview UI and toast copy. */
  previewKind?: "boss" | "creature" | "guardian";
  /** Optional explicit spawn point for non-arena creature or Alpha guardian previews. */
  spawnPointOverride?: GridPoint;
  itemIds: readonly string[];
  label: string;
  level: number;
  priorEncounterIds: readonly string[];
  statShares: AllocatedStats;
  subtitle: string;
  weapons: readonly BossPreviewWeaponSpec[];
}

/** One floor's jumpable creature, guardian, and boss previews in the Admin modal. */
export interface FloorPreviewGroup {
  accentColor: string;
  id: string;
  label: string;
  presets: readonly BossPreviewPreset[];
  regionName: string;
}

/** Ready-to-preview boss presets aligned with the 4 curated Wilds boss arenas. */
export const BOSS_PREVIEW_PRESETS: readonly BossPreviewPreset[] = [
  {
    accentColor: "#366931",
    affinity: "verdant",
    arenaRadius: 10.2,
    bossId: "boss-meadow-golem",
    bossPoint: { x: -89, y: 0 },
    evolutionTier: 1,
    itemIds: ["clover-locket", "stoneward-locket"],
    label: "Mossroot Golem",
    level: 10,
    priorEncounterIds: [],
    statShares: { attack: 3, defense: 2, health: 3, mana: 1, speed: 1 },
    subtitle: "Act 1 · Lv. 10",
    weapons: [
      {
        baseWeaponId: "melee:spear",
        gemIds: ["gem:melee-preset:wideCleave", "gem:melee-preset:critEdge"],
        slotIndex: 0,
      },
      {
        baseWeaponId: "ranged:bow",
        gemIds: ["gem:ranged-preset:coneTriple"],
        slotIndex: 2,
      },
      {
        baseWeaponId: "beam:prism-staff",
        gemIds: [],
        slotIndex: 3,
      },
    ],
  },
  {
    accentColor: "#0284c7",
    affinity: "frost",
    arenaRadius: 10.6,
    bossId: "zone-boss-frost-colossus",
    bossPoint: { x: 59, y: 0 },
    evolutionTier: 2,
    itemIds: [
      "clover-locket",
      "stoneward-locket",
      "frostbite-signet",
      "rimeglass-lens",
    ],
    label: "Frostbound Monolith",
    level: 20,
    priorEncounterIds: ["boss-meadow-golem"],
    statShares: { attack: 4, defense: 2, health: 3, mana: 2, speed: 1 },
    subtitle: "Act 2 · Lv. 20",
    weapons: [
      {
        baseWeaponId: "melee:katana",
        gemIds: ["gem:melee-preset:fastSwings", "gem:melee-preset:critEdge"],
        slotIndex: 0,
      },
      {
        baseWeaponId: "ranged:chakram",
        gemIds: ["gem:ranged-preset:boomerang", "gem:ranged-preset:fastBolt"],
        slotIndex: 2,
      },
      {
        baseWeaponId: "beam:frost-ray",
        gemIds: [],
        slotIndex: 3,
      },
    ],
  },
  {
    accentColor: "#dc2626",
    affinity: "ember",
    arenaRadius: 11.2,
    bossId: "zone-boss-ember-wyrm",
    bossPoint: { x: 214, y: 0 },
    evolutionTier: 3,
    itemIds: [
      "clover-locket",
      "stoneward-locket",
      "frostbite-signet",
      "rimeglass-lens",
      "ember-heart",
      "iron-rebar-blade",
    ],
    label: "Cinder Wyrm",
    level: 30,
    priorEncounterIds: ["boss-meadow-golem", "boss-frost-colossus"],
    statShares: { attack: 5, defense: 2, health: 3, mana: 2, speed: 1 },
    subtitle: "Act 3 · Lv. 30",
    weapons: [
      {
        baseWeaponId: "melee:greatsword",
        gemIds: [
          "gem:melee-preset:wideCleave",
          "gem:melee-preset:heavyKnockback",
          "gem:melee-preset:critEdge",
        ],
        slotIndex: 0,
      },
      {
        baseWeaponId: "ranged:hand-cannon",
        gemIds: ["gem:ranged-preset:farRange", "gem:ranged-preset:fastBolt"],
        slotIndex: 2,
      },
      {
        baseWeaponId: "beam:solar-lance",
        gemIds: [],
        slotIndex: 3,
      },
    ],
  },
  {
    accentColor: "#7c3aed",
    affinity: "frost",
    arenaRadius: 12.0,
    bossId: "zone-boss-final-archon",
    bossPoint: { x: 247, y: 0 },
    evolutionTier: 3,
    itemIds: [
      "clover-locket",
      "stoneward-locket",
      "frostbite-signet",
      "rimeglass-lens",
      "ember-heart",
      "sunstone-core",
      "ashstrider-band",
    ],
    label: "Astral Archon",
    level: 30,
    priorEncounterIds: [
      "boss-meadow-golem",
      "boss-frost-colossus",
      "boss-ember-wyrm",
    ],
    statShares: { attack: 5, defense: 3, health: 3, mana: 2, speed: 1 },
    subtitle: "Finale · Lv. 30",
    weapons: [
      {
        baseWeaponId: "melee:scythe",
        gemIds: [
          "gem:melee-preset:ringWhirlwind",
          "gem:melee-preset:bleedEdge",
          "gem:melee-preset:critEdge",
        ],
        slotIndex: 0,
      },
      {
        baseWeaponId: "ranged:sniper-rifle",
        gemIds: ["gem:ranged-preset:farRange", "gem:ranged-preset:fastBolt"],
        slotIndex: 2,
      },
      {
        baseWeaponId: "beam:void-siphon",
        gemIds: [],
        slotIndex: 3,
      },
    ],
  },
];

/** Ready-to-preview Alpha Relic Guardian presets exposed alongside bosses in the Escape menu. */
export const GUARDIAN_PREVIEW_PRESETS: readonly BossPreviewPreset[] = [
  {
    accentColor: "#65a30d",
    affinity: null,
    arenaRadius: 0,
    bossId: "sprite-3",
    bossPoint: { x: -156, y: 15.5 },
    evolutionTier: 0,
    isAlphaGuardian: true,
    itemIds: ["stoneward-locket"],
    label: "Alpha Bramble Sprite",
    level: 5,
    priorEncounterIds: [],
    spawnPointOverride: { x: -164, y: 15.5 },
    statShares: { attack: 3, defense: 2, health: 2, mana: 1, speed: 0 },
    subtitle: "Act 1 Relic Guardian · Lv. 5",
    weapons: [
      {
        baseWeaponId: "melee:spear",
        gemIds: ["gem:melee-preset:wideCleave"],
        slotIndex: 0,
      },
      {
        baseWeaponId: "ranged:bow",
        gemIds: [],
        slotIndex: 2,
      },
    ],
  },
];

/**
 * Floor 1 · Earth (Mossroot Hollow) creature previews covering every distinct
 * creature type, the Alpha Relic Guardian, and the floor boss.
 */
export const FLOOR_1_EARTH_CREATURE_PREVIEWS: readonly BossPreviewPreset[] = [
  {
    accentColor: "#65a30d",
    affinity: null,
    arenaRadius: 0,
    bossId: "slime-1",
    bossPoint: { x: -217, y: -6.5 },
    evolutionTier: 0,
    itemIds: [],
    label: "Moss Slime",
    level: 1,
    previewKind: "creature",
    priorEncounterIds: [],
    spawnPointOverride: { x: -222.5, y: -6.5 },
    statShares: { attack: 1, defense: 0, health: 1, mana: 0, speed: 0 },
    subtitle: "Room 1A · Creature",
    weapons: [],
  },
  {
    accentColor: "#15803d",
    affinity: null,
    arenaRadius: 0,
    bossId: "earth-scout-1",
    bossPoint: { x: -206, y: -9 },
    evolutionTier: 0,
    itemIds: [],
    label: "Bramble Skirmisher",
    level: 2,
    previewKind: "creature",
    priorEncounterIds: [],
    spawnPointOverride: { x: -211.5, y: -9 },
    statShares: { attack: 2, defense: 1, health: 1, mana: 0, speed: 0 },
    subtitle: "Room 1A · Creature",
    weapons: [
      {
        baseWeaponId: "melee:spear",
        gemIds: [],
        slotIndex: 0,
      },
    ],
  },
  {
    accentColor: "#785a2e",
    affinity: null,
    arenaRadius: 0,
    bossId: "earth-burrower-0",
    bossPoint: { x: -204.5, y: 16.5 },
    evolutionTier: 0,
    itemIds: [],
    label: "Loam Burrower",
    level: 3,
    previewKind: "creature",
    priorEncounterIds: [],
    spawnPointOverride: { x: -210.5, y: 16.5 },
    statShares: { attack: 2, defense: 1, health: 2, mana: 0, speed: 0 },
    subtitle: "Room 1A · Creature",
    weapons: [
      {
        baseWeaponId: "melee:spear",
        gemIds: [],
        slotIndex: 0,
      },
    ],
  },
  {
    accentColor: "#3f6212",
    affinity: null,
    arenaRadius: 0,
    bossId: "earth-caller-1",
    bossPoint: { x: -154.5, y: -15 },
    evolutionTier: 0,
    itemIds: ["clover-locket"],
    label: "Rootcaller",
    level: 4,
    previewKind: "creature",
    priorEncounterIds: [],
    spawnPointOverride: { x: -160.5, y: -15 },
    statShares: { attack: 2, defense: 2, health: 2, mana: 1, speed: 0 },
    subtitle: "Room 1C · Creature",
    weapons: [
      {
        baseWeaponId: "melee:spear",
        gemIds: [],
        slotIndex: 0,
      },
      {
        baseWeaponId: "ranged:bow",
        gemIds: [],
        slotIndex: 2,
      },
    ],
  },
  {
    accentColor: "#65604d",
    affinity: null,
    arenaRadius: 0,
    bossId: "earth-mimic-0",
    bossPoint: { x: -162.5, y: 1.5 },
    evolutionTier: 0,
    itemIds: ["stoneward-locket"],
    label: "Stoneback Mimic",
    level: 5,
    previewKind: "creature",
    priorEncounterIds: [],
    spawnPointOverride: { x: -168.5, y: 1.5 },
    statShares: { attack: 3, defense: 2, health: 2, mana: 1, speed: 0 },
    subtitle: "Room 1C · Creature",
    weapons: [
      {
        baseWeaponId: "melee:spear",
        gemIds: ["gem:melee-preset:wideCleave"],
        slotIndex: 0,
      },
      {
        baseWeaponId: "ranged:bow",
        gemIds: [],
        slotIndex: 2,
      },
    ],
  },
  ...GUARDIAN_PREVIEW_PRESETS.map((preset) => ({
    ...preset,
    previewKind: "guardian" as const,
  })),
  ...BOSS_PREVIEW_PRESETS.filter(
    (preset) => preset.bossId === "boss-meadow-golem",
  ).map((preset) => ({
    ...preset,
    previewKind: "boss" as const,
  })),
];

/** Per-floor preview groups exposed in the Admin modal (currently Floor 1 · Earth only). */
export const FLOOR_PREVIEW_GROUPS: readonly FloorPreviewGroup[] = [
  {
    accentColor: "#366931",
    id: "floor-1-earth",
    label: "Floor 1 · Earth",
    presets: FLOOR_1_EARTH_CREATURE_PREVIEWS,
    regionName: "Mossroot Hollow",
  },
];

/**
 * Finds a boss, Alpha Relic Guardian, or creature preview preset by spawn ID.
 * @param bossId - Spawn ID from `FLOOR_PREVIEW_GROUPS`, `BOSS_PREVIEW_PRESETS`, or `GUARDIAN_PREVIEW_PRESETS`
 * @returns Matching preset, or `undefined` if not found
 */
export function getBossPreviewPreset(
  bossId: string,
): BossPreviewPreset | undefined {
  return (
    FLOOR_1_EARTH_CREATURE_PREVIEWS.find(
      (preset) => preset.bossId === bossId,
    ) ??
    BOSS_PREVIEW_PRESETS.find((preset) => preset.bossId === bossId) ??
    GUARDIAN_PREVIEW_PRESETS.find((preset) => preset.bossId === bossId)
  );
}

/**
 * Distributes `totalPoints` across stat buckets according to integer weights.
 * @param totalPoints - Available stat points to spend
 * @param weights - Relative weights for each stat key
 * @returns Gameplay state with allocated stats
 */
function allocateWeightedStats(
  gameplay: GameplayState,
  totalPoints: number,
  weights: AllocatedStats,
): GameplayState {
  const keys: Array<keyof AllocatedStats> = [
    "health",
    "attack",
    "defense",
    "mana",
    "speed",
  ];
  const weightSum = keys.reduce((sum, key) => sum + weights[key], 0);
  if (totalPoints <= 0 || weightSum <= 0) return gameplay;

  let next = gameplay;
  for (const key of keys) {
    const count = Math.floor((totalPoints * weights[key]) / weightSum);
    for (let i = 0; i < count; i += 1) {
      next = allocateStatPoint(next, key).gameplay;
    }
  }
  let idx = 0;
  while (next.unspentStatPoints > 0 && idx < 40) {
    const key = keys[idx % keys.length];
    if (!key) break;
    const updated = allocateStatPoint(next, key).gameplay;
    if (updated.unspentStatPoints === next.unspentStatPoints) break;
    next = updated;
    idx += 1;
  }
  return next;
}

/**
 * Builds a clean solo Wilds run positioned just outside the chosen boss's
 * arena entrance, leveled, evolved, and equipped appropriately so a creator
 * can immediately trigger the intro cutscene and playtest the full fight.
 * @param preset - Boss preview preset definition
 * @param wildsWorld - Wilds world map data for safe spawn clamping
 * @param existingGameplay - Current gameplay state (preserves pack & meta flags)
 * @returns Ready gameplay state and safe spawn position facing the boss
 */
export function buildBossPreviewState(
  preset: BossPreviewPreset,
  wildsWorld: WorldMapData,
  existingGameplay?: Pick<GameplayState, "backpack" | "wallet" | "worldFlags">,
): {
  gameplay: GameplayState;
  preset: BossPreviewPreset;
  spawnPoint: GridPoint;
} {
  const spawnInfo = REGION_CONSTRUCT_BOSS_SPAWNS.find(
    (entry) => entry.id === preset.bossId,
  );
  const arenaCenter = spawnInfo?.point ?? preset.bossPoint;
  const arenaRadius = spawnInfo?.arenaRadius ?? preset.arenaRadius;

  // Start from a clean Wilds state so the target boss is dormant & full HP.
  let gameplay = createWildsGameplayState(
    1,
    undefined,
    existingGameplay?.worldFlags ?? {},
    existingGameplay?.wallet ?? {},
    undefined,
    existingGameplay?.backpack,
    undefined,
    createInitialWeaponArsenal(),
  );

  // Unseal gates leading up to this boss without marking the target boss defeated.
  gameplay = {
    ...gameplay,
    defeatedEncounterIds: [...preset.priorEncounterIds],
  };

  // Level up and allocate balanced stats for the boss's tier.
  const collectedItems = preset.itemIds
    .map((id) => REGION_ITEMS[id])
    .filter((item): item is NonNullable<typeof item> => Boolean(item));
  const totalStatPoints = Math.max(0, preset.level - 1) * 2;
  gameplay = {
    ...gameplay,
    collectedItems,
    level: preset.level,
    unspentStatPoints: totalStatPoints,
    xp: 0,
  };
  gameplay = allocateWeightedStats(
    gameplay,
    totalStatPoints,
    preset.statShares,
  );

  // Apply tier-matched evolution branch (Tier 1 -> Tier 2 -> Tier 3) when applicable.
  const spawnPoint = resolveWorldPosition(
    preset.spawnPointOverride ?? {
      x: arenaCenter.x - arenaRadius - 1.5,
      y: arenaCenter.y,
    },
    wildsWorld,
    0.42,
    gameplay.defeatedEncounterIds,
  );
  if (preset.evolutionTier >= 1 && preset.affinity) {
    gameplay = selectEvolutionChoice(
      gameplay,
      preset.affinity,
      spawnPoint,
    ).gameplay;
    if (preset.evolutionTier >= 2) {
      const t2Options = getEvolutionBranchOptions(preset.affinity, 2);
      const chosenT2 = t2Options[0]?.formId ?? null;
      if (chosenT2) {
        gameplay = selectEvolutionChoice(
          gameplay,
          preset.affinity,
          spawnPoint,
          chosenT2,
        ).gameplay;
        if (preset.evolutionTier >= 3) {
          const t3Options = getEvolutionBranchOptions(
            preset.affinity,
            3,
            chosenT2,
          );
          const chosenT3 = t3Options[0]?.formId ?? null;
          if (chosenT3) {
            gameplay = selectEvolutionChoice(
              gameplay,
              preset.affinity,
              spawnPoint,
              chosenT3,
            ).gameplay;
          }
        }
      }
    }
  }

  // Equip appropriate weapons + compatible gems across LMB / Q / E.
  for (const weaponSpec of preset.weapons) {
    gameplay = grantWeaponToArsenal(gameplay, weaponSpec.baseWeaponId, {
      equipSlot: weaponSpec.slotIndex,
      preInstalledGemIds: weaponSpec.gemIds,
    }).gameplay;
  }

  // Recompute derived stats & clear any stale evolution banner or toast.
  const finalStats = computeDerivedStats(
    gameplay.level,
    gameplay.collectedItems,
    gameplay.affinityPath,
    undefined,
    gameplay.allocatedStats,
    gameplay.activeCustomPassives ?? [],
    null,
    gameplay.evolutionTier ?? 0,
    gameplay.evolutionFormId ?? null,
    gameplay.evolutionTier2FormId ?? null,
    gameplay.evolutionTier3FormId ?? null,
  );
  let toastTitle = `Boss Preview · ${preset.label} (Lv. ${preset.level})`;
  let toastBody =
    "Step right into the arena to trigger the intro cutscene & fight.";
  if (preset.previewKind === "creature") {
    toastTitle = `Creature Preview · ${preset.label} (Lv. ${preset.level})`;
    toastBody = `Head east to fight and preview ${preset.label}.`;
  } else if (preset.isAlphaGuardian || preset.previewKind === "guardian") {
    toastTitle = `Guardian Preview · ${preset.label} (Lv. ${preset.level})`;
    toastBody =
      "Head east inside Bramble Thicket to fight the Act 1 Relic Guardian.";
  }

  gameplay = {
    ...gameplay,
    pendingEvolutionChoice: false,
    runStatus: "playing",
    stats: finalStats,
    toast: {
      accentColor: preset.accentColor,
      body: toastBody,
      remainingSeconds: 4.5,
      title: toastTitle,
    },
  };

  return {
    gameplay,
    preset,
    spawnPoint,
  };
}
