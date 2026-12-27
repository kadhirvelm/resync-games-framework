import { createSeededRng, hashSeedString } from "@resync-game-framework/api";
import {
  ENEMY_ARCHETYPES,
  type ItemDefinition,
  REGION_CONSTRUCT_ENEMY_SPAWNS,
  REGION_ITEM_SPAWNS,
  REGION_ITEMS,
} from "../data/regionContent";
import {
  type BossConstructBlueprint,
  type BossSignatureAttackId,
  createBossSignatureSlot,
} from "./bossLab";
import type {
  EnemyInstance,
  GameplayState,
  WorldItemPickup,
} from "./gameplayTypes";
import { PASSIVE_CATALOG } from "./passives";
import { createDefaultPowerRegistry } from "./powerLab/registry";
import type { GridPoint } from "./wandererSimulation";
import {
  getGemsForFamily,
  getWeaponsByFamily,
  STARTER_WEAPON_BASE_ID,
  WEAPON_BASE_LIST,
  WEAPON_GEM_LIST,
} from "./weaponGems/catalog";
import type {
  WeaponBaseFamily,
  WorldGemPickup,
  WorldWeaponPickup,
} from "./weaponGems/types";

let cachedStandaloneExcludedGems: ReadonlySet<string> | null = null;

/**
 * Lazily derives all prerequisite-gated gems (`requiresAnyOf` in `PowerNodeRegistry`)
 * so solo/standalone Wilds rolls never drop or pre-socket a gem that cannot be
 * installed onto a bare weapon on its own.
 */
function getStandaloneExcludedGemIds(): ReadonlySet<string> {
  if (cachedStandaloneExcludedGems) return cachedStandaloneExcludedGems;
  const registry = createDefaultPowerRegistry();
  const excluded = new Set<string>();
  for (const gem of WEAPON_GEM_LIST) {
    const entry = registry.nodes.get(gem.featureId);
    if ((entry?.compatibility.requiresAnyOf?.length ?? 0) > 0) {
      excluded.add(gem.id);
    }
  }
  cachedStandaloneExcludedGems = excluded;
  return excluded;
}

/** Returns all standalone gems usable across Wilds pickups and enemy drops (lazy to avoid module-init cycles). */
function getStandaloneWildsGems() {
  const excluded = getStandaloneExcludedGemIds();
  return WEAPON_GEM_LIST.filter((gem) => !excluded.has(gem.id));
}

/** Returns non-starter weapons eligible for Wilds world pickups and boss drops (lazy to avoid module-init cycles). */
function getNonStarterWeapons() {
  return WEAPON_BASE_LIST.filter(
    (weapon) => weapon.id !== STARTER_WEAPON_BASE_ID,
  );
}

/** One reward rule for direct hits, forge damage, status ticks and shared kills. */
export function enemyKillXp(enemy: EnemyInstance): number {
  if (enemy.id.startsWith("summon-") || enemy.encounterRewardXp === 0) return 0;
  if (enemy.encounterRewardXp !== undefined) return enemy.encounterRewardXp;
  const base =
    enemy.construct?.stats.xpReward ?? ENEMY_ARCHETYPES[enemy.kind].xpReward;
  return enemy.isAlpha ? base * 2 : base;
}

/** Return a shuffled copy without changing the shared content catalogs. */
function shuffle<T>(entries: readonly T[], rng: () => number): T[] {
  const result = [...entries];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const a = result[i];
    const b = result[j];
    if (a !== undefined && b !== undefined) {
      result[i] = b;
      result[j] = a;
    }
  }
  return result;
}

// Curated act trails tuned for rare, deliberate gear pacing:
// - Act 1 (Earth): 1 weapon in Root Armory + 1 compatible modifier gem in Spring of Roots.
// - Act 2 (Frost): 2 weapons (Crystal Vault + Permafrost Bastion) + 2 reaction-pair gems.
// - Act 3 (Fire):  2 pre-forged weapons (Slag Treasury + Brimstone Crucible) + 2 reaction-pair gems.
const trails: ReadonlyArray<{
  gems: ReadonlyArray<readonly [number, number]>;
  key: "earth" | "frost" | "fire";
  weapons: ReadonlyArray<readonly [number, number]>;
}> = [
  {
    gems: [[-96, 2]],
    key: "earth",
    weapons: [[-207, -37]],
  },
  {
    gems: [
      [-39, -2],
      [12, 0],
    ],
    key: "frost",
    weapons: [
      [-39, 7],
      [41, -14],
    ],
  },
  {
    gems: [
      [109, -1],
      [161, 1],
    ],
    key: "fire",
    weapons: [
      [109, -6],
      [190, -14],
    ],
  },
];
const pairs = [
  ["wet", "shock"],
  ["wet", "chill"],
  ["oiled", "burn"],
  ["poison", "burn"],
  ["burn", "chill"],
  ["shock", "stun"],
] as const;
const perks = [
  { label: "+50% opening hit", trait: "ambush" },
  { label: "+30% below ⅓ enemy HP", trait: "hunt" },
  { label: "+25% during enemy windup", trait: "tempo" },
  { label: "+35% against exposed bosses", trait: "breaker" },
  { label: "+15% against elites & bosses", trait: "giant" },
] as const;

/** Add only the applicable relic bonuses, evaluated against pre-hit state. */
export function relicDamageMultiplier(
  traits: readonly ItemDefinition["wildsTrait"][] | undefined,
  enemy: EnemyInstance,
): number {
  if (!traits?.length) return 1;
  let bonus = 0;
  if (enemy.health === enemy.maxHealth && traits.includes("ambush"))
    bonus += 0.5;
  if (enemy.health * 3 < enemy.maxHealth && traits.includes("hunt"))
    bonus += 0.3;
  if (enemy.telegraphRemainingSeconds > 0 && traits.includes("tempo"))
    bonus += 0.25;
  if (
    (enemy.bossRuntime?.vulnerableRemainingSeconds ?? 0) > 0 &&
    traits.includes("breaker")
  )
    bonus += 0.35;
  if ((enemy.isAlpha || enemy.isBoss) && traits.includes("giant"))
    bonus += 0.15;
  return 1 + bonus;
}

/**
 * Picks `count` distinct, standalone-compatible gems for a weapon family,
 * mixing family modifier gems (presets & behaviors) with elemental status gems.
 * @param family - Weapon family (`"melee"`, `"ranged"`, or `"beam"`)
 * @param count - Number of pre-installed gems to pick (`0..3`)
 * @param rng - Deterministic run PRNG
 * @returns Array of compatible gem IDs
 */
export function pickCompatibleGemsForWeapon(
  family: WeaponBaseFamily,
  count: number,
  rng: () => number,
): string[] {
  if (count <= 0) return [];
  const excluded = getStandaloneExcludedGemIds();
  const registry = createDefaultPowerRegistry();
  const familyGems = getGemsForFamily(family).filter(
    (gem) => !excluded.has(gem.id),
  );
  const canCoexistWithChosen = (
    candidateFeatureId: string,
    chosenIds: readonly string[],
  ): boolean => {
    const candidateEntry = registry.nodes.get(candidateFeatureId);
    for (const prevId of chosenIds) {
      const prevGem = familyGems.find((g) => g.id === prevId);
      if (!prevGem) continue;
      if (prevGem.featureId === candidateFeatureId) return false;
      const prevEntry = registry.nodes.get(prevGem.featureId);
      if (
        candidateEntry?.compatibility.incompatibleWith?.includes(
          prevGem.featureId,
        )
      ) {
        return false;
      }
      if (
        prevEntry?.compatibility.incompatibleWith?.includes(candidateFeatureId)
      ) {
        return false;
      }
    }
    return true;
  };
  const modifiers = shuffle(
    familyGems.filter((gem) => gem.kind !== "status"),
    rng,
  );
  const statuses = shuffle(
    familyGems.filter((gem) => gem.kind === "status"),
    rng,
  );
  const chosen: string[] = [];
  if (modifiers[0] && chosen.length < count) {
    chosen.push(modifiers[0].id);
  }
  if (
    statuses[0] &&
    chosen.length < count &&
    canCoexistWithChosen(statuses[0].featureId, chosen)
  ) {
    chosen.push(statuses[0].id);
  }
  for (const gem of shuffle(familyGems, rng)) {
    if (chosen.length >= count) break;
    if (
      !chosen.includes(gem.id) &&
      canCoexistWithChosen(gem.featureId, chosen)
    ) {
      chosen.push(gem.id);
    }
  }
  return chosen;
}

/** Offsets (in world tiles) used when spawning extra single-copy co-op weapons/gems beside act trail anchors. */
const COOP_EXTRA_PICKUP_OFFSETS: ReadonlyArray<readonly [number, number]> = [
  [1.9, 1.3],
  [-1.9, 1.3],
  [0, -2.0],
];

/** Deal distinct weapons (with act-scaled pre-socketed gems), full-catalog gems, passive armory relics, and guarded relics using the party's run RNG, scaling scattered single-copy weapons & gems with `partySize` (`1..4`). */
export function dealWildsRewards(
  rng: () => number,
  partySize = 1,
): Required<
  Pick<GameplayState, "weaponPickups" | "gemPickups" | "itemPickups">
> {
  const clampedPartySize = Math.max(1, Math.min(4, Math.floor(partySize)));
  const families: WeaponBaseFamily[] = ["melee", "ranged", "beam"];
  const decks = new Map(
    families.map((f) => [
      f,
      shuffle(
        getWeaponsByFamily(f).filter((w) => w.id !== STARTER_WEAPON_BASE_ID),
        rng,
      ),
    ]),
  );
  const reactions = shuffle(pairs, rng);
  // Draw from ALL standalone non-status gems (presets + melee/projectile behaviors) for each family
  const excludedStandalone = getStandaloneExcludedGemIds();
  const tricks = new Map(
    families.map((family) => [
      family,
      shuffle(
        getGemsForFamily(family).filter(
          (gem) => gem.kind !== "status" && !excludedStandalone.has(gem.id),
        ),
        rng,
      ),
    ]),
  );
  const rolledPerks = shuffle(perks, rng);
  const rolledPassives = shuffle(Object.values(PASSIVE_CATALOG), rng);
  const weaponPickups: NonNullable<GameplayState["weaponPickups"]> = [];
  const gemPickups: NonNullable<GameplayState["gemPickups"]> = [];
  const itemPickups: WorldItemPickup[] = [];
  // Shuffle all 3 weapon families so Acts 1 + 2 guarantee all 3 families appear across the first 3 weapons.
  const runFamilyOrder = shuffle(families, rng);
  const deckCursor = new Map<WeaponBaseFamily, number>(
    families.map((f) => [f, 0]),
  );
  const drawWeapon = (family: WeaponBaseFamily) => {
    const idx = deckCursor.get(family) ?? 0;
    const weapon = decks.get(family)?.[idx];
    if (!weapon) throw new Error(`Missing ${family} weapon`);
    deckCursor.set(family, idx + 1);
    return weapon;
  };

  for (const [act, trail] of trails.entries()) {
    const pair = reactions[act];
    if (!pair) throw new Error("Missing reaction pair");
    let actFamilies: WeaponBaseFamily[];
    let actGems: string[];
    if (act === 0) {
      // Act 1: 1 weapon in Root Armory + 1 compatible modifier/behavior gem in Spring of Roots
      const starter = runFamilyOrder[0] ?? "melee";
      const trick = tricks.get(starter)?.pop();
      if (!trick) throw new Error("Missing compatible weapon trick");
      actFamilies = [starter];
      actGems = [trick.id];
    } else if (act === 1) {
      // Act 2: remaining 2 weapon families + 1 elemental reaction pair
      actFamilies = [
        runFamilyOrder[1] ?? "ranged",
        runFamilyOrder[2] ?? "beam",
      ];
      actGems = [`gem:status:${pair[0]}`, `gem:status:${pair[1]}`];
    } else {
      // Act 3: 2 fresh weapon families + 1 elemental reaction pair
      const act3Order = shuffle(families, rng);
      actFamilies = [act3Order[0] ?? "melee", act3Order[1] ?? "ranged"];
      actGems = [`gem:status:${pair[0]}`, `gem:status:${pair[1]}`];
    }

    for (const [i, family] of actFamilies.entries()) {
      const wp = trail.weapons[i];
      const gp = trail.gems[i];
      const gemId = actGems[i];
      if (!wp || !gp || !gemId) continue;
      const [x, y] = wp;
      const [gx, gy] = gp;
      const weapon = drawWeapon(family);
      // Scale pre-forged sockets across acts so deeper finds tempt mid-run swaps:
      // Act 1 Armory: 0 gems (clean starter find); Act 2 Bastion: 1 gem; Act 3 Treasury: 1 gem, Crucible: 2 gems.
      let preSocketCount = 0;
      if (act === 1 && i === 1) preSocketCount = 1;
      else if (act === 2) preSocketCount = i === 0 ? 1 : 2;
      const preInstalledGemIds = pickCompatibleGemsForWeapon(
        family,
        preSocketCount,
        rng,
      );
      weaponPickups.push({
        baseId: weapon.id,
        id: `zone-wpn-${trail.key}-${i}`,
        point: { x, y },
        ...(preInstalledGemIds.length > 0 ? { preInstalledGemIds } : {}),
      });
      gemPickups.push({
        gemId,
        id: `zone-gem-${trail.key}-${i}`,
        point: { x: gx, y: gy },
      });
    }
  }

  // Scale scattered single-copy map weapons & gems with co-op party size (+1 weapon & +1 gem
  // per act per extra teammate) so the 5 baseline solo slots stay identical for any given seed.
  if (clampedPartySize > 1) {
    for (const [act, trail] of trails.entries()) {
      const allNonStarter = shuffle(getNonStarterWeapons(), rng);
      const allStandaloneGems = shuffle(getStandaloneWildsGems(), rng);
      let extraWpnCursor = 0;
      let extraGemCursor = 0;
      for (let extra = 1; extra < clampedPartySize; extra += 1) {
        const offset = COOP_EXTRA_PICKUP_OFFSETS[extra - 1] ?? [1.9, 1.3];
        const wp = trail.weapons[0];
        const extraWeapon =
          allNonStarter[extraWpnCursor % allNonStarter.length];
        extraWpnCursor += 1;
        if (wp && extraWeapon) {
          const preSocketCount = act === 2 ? 1 : 0;
          const preInstalledGemIds = pickCompatibleGemsForWeapon(
            extraWeapon.family,
            preSocketCount,
            rng,
          );
          weaponPickups.push({
            baseId: extraWeapon.id,
            id: `zone-wpn-${trail.key}-0-p${extra}`,
            point: { x: wp[0] + offset[0], y: wp[1] + offset[1] },
            ...(preInstalledGemIds.length > 0 ? { preInstalledGemIds } : {}),
          });
        }

        const gp = trail.gems[0];
        const extraGem =
          allStandaloneGems[extraGemCursor % allStandaloneGems.length];
        extraGemCursor += 1;
        if (gp && extraGem) {
          gemPickups.push({
            gemId: extraGem.id,
            id: `zone-gem-${trail.key}-0-p${extra}`,
            point: { x: gp[0] + offset[0], y: gp[1] + offset[1] },
          });
        }
      }
    }
  }
  for (const spawn of REGION_ITEM_SPAWNS) {
    const item = REGION_ITEMS[spawn.itemId];
    if (!item) continue;
    if (spawn.guardianId) {
      const perk = rolledPerks.pop();
      itemPickups.push({
        guardianId: spawn.guardianId,
        hidden: false,
        id: spawn.id,
        item: perk
          ? {
              ...item,
              description: `${item.description} · ${perk.label}`,
              shortTag: perk.label,
              wildsTrait: perk.trait,
            }
          : item,
        point: { ...spawn.point },
      });
    } else {
      const passive = rolledPassives.pop();
      itemPickups.push({
        hidden: false,
        id: spawn.id,
        item: passive
          ? {
              ...item,
              attachedPassiveIds: [passive.id],
              description: `${item.description} · ${passive.name}: ${passive.description}`,
              shortTag: `${item.shortTag} · ${passive.name}`,
            }
          : item,
        ...(passive ? { onPickup: { passives: [passive] } } : {}),
        point: { ...spawn.point },
      });
    }
  }
  return { gemPickups, itemPickups, weaponPickups };
}

/**
 * Deterministically rolls bonus weapon and gem drops on enemy defeat from `wildsSeed` + `enemyId`:
 * - Act Bosses: 1 pre-forged weapon (1–2 compatible gems) + 1 bonus gem
 * - Alpha Elites: 1 guaranteed modifier gem from the full standalone catalog
 * - Regular enemies: act-scaled rare gem drop (2% Act 1, 4% Act 2, 5% Act 3) so gear stays exciting
 * @param seed - Active Wilds run seed
 * @param enemyId - Defeated enemy ID
 * @param point - World position of the defeated enemy
 * @param isBoss - Whether the enemy is a boss
 * @param isAlpha - Whether the enemy is an Alpha elite
 * @param resolve - Collision resolver keeping drops out of walls
 * @returns Newly dropped weapon and gem pickups
 */
export function rollWildsCombatGearDrops(
  seed: number,
  enemyId: string,
  point: GridPoint,
  isBoss: boolean,
  isAlpha: boolean,
  resolve: (p: GridPoint) => GridPoint,
): { gems: WorldGemPickup[]; weapons: WorldWeaponPickup[] } {
  if (enemyId === "zone-boss-final-archon") {
    return { gems: [], weapons: [] };
  }
  const rng = createSeededRng(seed ^ hashSeedString(`gear:${enemyId}`));
  const weapons: WorldWeaponPickup[] = [];
  const gems: WorldGemPickup[] = [];
  const angle = rng() * Math.PI * 2;

  if (isBoss) {
    const nonStarterWeapons = getNonStarterWeapons();
    const weapon =
      nonStarterWeapons[Math.floor(rng() * nonStarterWeapons.length)];
    if (weapon) {
      const socketCount = point.x >= 72 ? 2 : 1;
      const preInstalledGemIds = pickCompatibleGemsForWeapon(
        weapon.family,
        socketCount,
        rng,
      );
      weapons.push({
        baseId: weapon.id,
        id: `boss-wpn-${enemyId}`,
        point: resolve({
          x: point.x + Math.cos(angle) * 1.1,
          y: point.y + Math.sin(angle) * 1.1,
        }),
        ...(preInstalledGemIds.length > 0 ? { preInstalledGemIds } : {}),
      });
    }
    const standaloneGems = getStandaloneWildsGems();
    const gem = standaloneGems[Math.floor(rng() * standaloneGems.length)];
    if (gem) {
      gems.push({
        gemId: gem.id,
        id: `boss-gem-${enemyId}`,
        point: resolve({
          x: point.x + Math.cos(angle + Math.PI) * 1.1,
          y: point.y + Math.sin(angle + Math.PI) * 1.1,
        }),
      });
    }
    return { gems, weapons };
  }

  let regularGemDropChance = 0.02;
  if (point.x >= 72) {
    regularGemDropChance = 0.05;
  } else if (point.x >= -76) {
    regularGemDropChance = 0.04;
  }

  if (isAlpha || rng() < regularGemDropChance) {
    const standaloneGems = getStandaloneWildsGems();
    const pool = isAlpha
      ? standaloneGems.filter((g) => g.kind !== "status")
      : standaloneGems;
    const gem = pool[Math.floor(rng() * pool.length)];
    if (gem) {
      gems.push({
        gemId: gem.id,
        id: `enemy-gem-${enemyId}`,
        point: resolve({
          x: point.x + Math.cos(angle + 1.2) * 0.65,
          y: point.y + Math.sin(angle + 1.2) * 0.65,
        }),
      });
    }
  }

  return { gems, weapons };
}

/** Swap only authored pairs of roles within the same room. Keep XP and threat attached to each foe. */
export function dealWildsEnemies(rng: () => number) {
  const spawns = REGION_CONSTRUCT_ENEMY_SPAWNS.map((s) => ({ ...s }));
  for (const [a, b] of [
    ["earth-skirmisher-2", "earth-burrower-1"],
    ["earth-caller-2", "earth-burrower-2"],
    ["frost-wing-2", "frost-shell-1"],
    ["frost-prism-2", "frost-wing-3"],
    ["frost-spire-1", "frost-shell-3"],
    ["fire-impling-2", "fire-hopper-1"],
    ["fire-burrower-2", "fire-hopper-2"],
    ["fire-conduit-2", "fire-burrower-3"],
  ]) {
    const left = spawns.find((s) => s.id === a);
    const right = spawns.find((s) => s.id === b);
    if (left && right && rng() < 0.5) {
      [left.point, right.point] = [right.point, left.point];
      [left.packId, right.packId] = [right.packId, left.packId];
    }
  }
  // Reinforcement choices use the original slot's HP, damage and XP budget.
  for (const spawn of spawns) {
    if (spawn.id === "earth-caller-2" && rng() < 0.5) {
      spawn.presetId = "preset-thorn-skirmisher";
      spawn.nameOverride = "Briar Sniper";
      spawn.visualSetKey = "mushroom-archer";
      spawn.healthScale = 4.75;
      spawn.damageScale = 2.45;
    }
    if (spawn.id === "frost-prism-2" && rng() < 0.5) {
      spawn.presetId = "preset-voidstone-warden";
      spawn.nameOverride = "Icebound Relay";
      spawn.healthScale = 7.45;
      spawn.damageScale = 4.7;
    }
    if (spawn.id === "fire-burrower-2" && rng() < 0.5) {
      spawn.presetId = "preset-prism-sentinel";
      spawn.nameOverride = "Cinder Prism";
      spawn.healthScale = 17.8;
      spawn.damageScale = 8;
    }
  }
  return spawns;
}

/** Teach a signature, remix it, then combine it with an earlier test. Only modifies the Wilds clone. */
export function tuneWildsBoss(boss: BossConstructBlueprint, id: string): void {
  const [first, second, last] = boss.phases;
  if (!first || !second || !last) return;
  boss.warnBeforeRoar = true;
  const openingSlam = first.attackSlots.find((slot) => !slot.bossSignature);
  let decks: BossSignatureAttackId[][];
  switch (id) {
    case "boss-meadow-golem":
      boss.bossTraits = ["unstoppable", "arena-ring-hazards"];
      boss.interactionTraits = ["enrage-low-hp"];
      boss.tagline =
        "Learn the cycle: Leap → Slam → Ring, then Leap → Fissures → Ring, then Triple Charge → Fissures → Ring.";
      boss.stats.attackCooldownSeconds = 0.72;
      boss.stats.attackRange = 11.5;
      boss.stats.attacksBeforeRecovery = 0;
      boss.stats.moveSpeed = 4.45;
      boss.stats.recoveryWindowSeconds = 0;
      boss.stats.telegraphSeconds = 0.46;
      first.movementBehavior = "lunge-dash";
      first.paceMultiplier = 1.12;
      second.paceMultiplier = 1.28;
      last.paceMultiplier = 1.44;
      last.transition = "roar-shockwave";
      last.title = "Phase 3 · Splintered Heart";
      decks = [
        ["leap-slam", "donut-ring"],
        ["triple-dash-chain", "fissure-lines", "donut-ring"],
        ["triple-dash-chain", "fissure-lines", "donut-ring"],
      ];
      break;
    case "boss-frost-colossus":
      boss.bossTraits = ["unstoppable", "rotating-shield-orbs"];
      boss.interactionTraits = [];
      boss.tagline =
        "Fire between the orbiting shields. Break the ward pylons at half health.";
      boss.stats.attacksBeforeRecovery = 3;
      boss.stats.recoveryWindowSeconds = 2;
      last.transition = "roar-shockwave";
      decks = [
        ["sniper-lockon", "sweeping-lasers", "leap-slam"],
        ["sweeping-lasers", "arena-wall-sweep", "leap-slam"],
        ["arena-wall-sweep", "rotating-cross-laser", "leap-slam"],
      ];
      break;
    case "boss-ember-wyrm":
      boss.bossTraits = [
        "unstoppable",
        "baitable-dash-stun",
        "arena-ring-hazards",
      ];
      boss.interactionTraits = ["enrage-low-hp"];
      boss.tagline =
        "Keep moving through the falling embers. Save a dodge for the charge.";
      boss.stats.attacksBeforeRecovery = 3;
      boss.stats.recoveryWindowSeconds = 1.85;
      second.transition = "roar-shockwave";
      last.transition = "roar-shockwave";
      decks = [
        ["fissure-lines", "triple-dash-chain"],
        ["meteor-cataclysm", "fissure-lines", "triple-dash-chain"],
        ["safe-zone-cataclysm", "triple-dash-chain", "meteor-cataclysm"],
      ];
      break;
    case "boss-final-archon":
      boss.bossTraits = ["unstoppable", "posture-bar", "rotating-shield-orbs"];
      boss.interactionTraits = [];
      boss.tagline =
        "Keep striking to break posture. Destroy the wards. Keep fighting after rebirth.";
      boss.stats.attacksBeforeRecovery = 4;
      boss.stats.recoveryWindowSeconds = 1.7;
      decks = [
        ["fissure-lines", "sweeping-lasers", "donut-ring", "triple-dash-chain"],
        ["arena-wall-sweep", "sniper-lockon", "meteor-cataclysm", "donut-ring"],
        [
          "safe-zone-cataclysm",
          "rotating-cross-laser",
          "triple-dash-chain",
          "fissure-lines",
        ],
      ];
      break;
    default:
      return;
  }
  for (const [i, phase] of boss.phases.entries()) {
    const deck = decks[i];
    if (deck)
      phase.attackSlots = deck.map((signature) =>
        createBossSignatureSlot(signature),
      );
  }
  if (id === "boss-meadow-golem" && openingSlam) {
    // Keep Leap Slam first so ranged kiters are immediately pressured, followed by Slam -> Ring.
    first.attackSlots.splice(1, 0, openingSlam);
  }
  boss.stats.telegraphSeconds = Math.max(0.44, boss.stats.telegraphSeconds);
}

/** Defense value that halves incoming hit damage (`50%` DR, `+100%` effective HP). */
export const ARMOR_HALF_DAMAGE_DEFENSE = 80;

/** Upper cap on Defense damage reduction (`65%` DR) so extreme buff stacks still respect boss telegraphs. */
export const MAX_ARMOR_DAMAGE_REDUCTION = 0.65;

/**
 * Computes the incoming-damage multiplier for a target's Defense using the
 * industry-standard hyperbolic armor curve (`K / (K + defense)` for positive
 * defense, symmetric `2 - K / (K - defense)` for negative armor shred).
 * @param defense - Effective defense rating after buffs/shred
 * @returns Damage taken multiplier (`0.25` to `< 2.0`)
 */
export function armorDamageMultiplier(defense: number): number {
  const k = ARMOR_HALF_DAMAGE_DEFENSE;
  if (defense >= 0) {
    return Math.max(1 - MAX_ARMOR_DAMAGE_REDUCTION, k / (k + defense));
  }
  return 2 - k / (k - defense);
}

/**
 * Returns the signed damage-reduction ratio for a given Defense value
 * (`0.5` at `50` DEF, capped at `0.75` at `150+` DEF; negative when shredded).
 * @param defense - Effective defense rating
 * @returns Reduction ratio (`-1` to `0.75`)
 */
export function armorDamageReductionRatio(defense: number): number {
  return 1 - armorDamageMultiplier(defense);
}

/**
 * Applies hyperbolic armor mitigation (`amount * K / (K + defense)`) so every
 * point of Defense adds linear effective HP (`+2%` eHP per point up to the 75%
 * cap) without creating flat-subtraction cliffs or wasting stat points.
 * @param amount - Raw incoming hit damage
 * @param defense - Effective defense rating
 * @returns Mitigated hit damage (minimum `1` for positive hits)
 */
export function damageAfterArmor(amount: number, defense: number): number {
  if (amount <= 0) return 0;
  return Math.max(1, Math.round(amount * armorDamageMultiplier(defense)));
}
