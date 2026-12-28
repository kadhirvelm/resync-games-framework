import type { VisualSetDefinition } from "@resync-game-framework/api";
import { ensureAbilityVisualSetsRegistered } from "../../data/abilityVisualSet";
import { ensureBarrierShieldVfxLoaded } from "../../data/barrierVisualSet";
import {
  ensureBossParticlesRegistered,
  extractBossVisualKey,
} from "../../data/bossParticleSet";
import { ensureChargeVfxLoaded } from "../../data/chargeVisualSet";
import {
  ensureEnemyVisualSetsRegistered,
  THE_WANDERERS_ENEMY_VISUALS,
} from "../../data/enemyVisualSet";
import { preloadEvolutionSkillArt } from "../../data/evolutionSkillArt";
import { evolutionImages } from "../../data/evolutionVfxSet";
import {
  ensureBranchHeroVisualSetRegistered,
  ensureHeroVisualSetRegistered,
} from "../../data/heroVisualSet";
import { ensureMaterialAndTownVisualSetsRegistered } from "../../data/materialVisualSet";
import { ensureMovementVisualSetsRegistered } from "../../data/movementVisualSet";
import { ensureNpcVisualSetsRegistered } from "../../data/npcVisualSet";
import { ensurePickupVisualSetsRegistered } from "../../data/pickupVisualSet";
import { ensureSwiftWindVfxLoaded } from "../../data/swiftVisualSet";
import { areaTerrainImages } from "../../data/terrainVisualSet";
import { ensureWeaponVisualSetsRegistered } from "../../data/weaponVisualSet";
import type { GameplayState } from "../../logic/gameplayTypes";
import type { PlayerMapId } from "../../logic/playerMap";
import { getTowerFloorForX } from "../../logic/worldMap";
import { getPortalArchFrameImage } from "./npcsRenderer";
import { cavePaintings } from "./tutorialRenderer";
import { wanderersMediaCache as cache } from "./visualSetResolver";

/** Distinguishes rest landings from combat floors and overlapping standalone maps. */
export function areaKey(map: PlayerMapId, x: number): string {
  return map === "tower" ? getTowerFloorForX(x).shortLabel : map;
}

/** Selects the entire destination roster, not just actors in the first viewport. */
export function areaVisualSets(
  map: PlayerMapId,
  x: number,
  game: GameplayState,
) {
  const key = areaKey(map, x);
  const sets = new Set<VisualSetDefinition>();
  for (const enemy of game.enemies) {
    if (enemy.visualSet && areaKey(map, enemy.position.x) === key)
      sets.add(enemy.visualSet);
  }
  for (const npc of game.npcs ?? []) {
    const visual = npc.definition.visual?.visualSet;
    if (visual && areaKey(map, npc.position.x) === key) sets.add(visual);
  }
  for (const companion of game.companions)
    if (companion.visualSet) sets.add(companion.visualSet);
  // Tutorial waves and summoned adds are not in the entry snapshot.
  if (map === "awakening-cave" || map === "tower") {
    for (const id of [
      "moss-slime",
      "frost-slime",
      "ember-slime",
      "acorn-sproutling",
    ] as const) {
      sets.add(THE_WANDERERS_ENEMY_VISUALS[id]);
    }
  }
  return sets;
}

/** Starts shared gear, current party forms, floor clips and terrain in the drawing caches. */
export function areaAssetTasks(
  map: PlayerMapId,
  x: number,
  game: GameplayState,
  partyForms: readonly (string | null | undefined)[],
) {
  const floor = map === "tower" ? getTowerFloorForX(x) : null;
  const loads = cache.collectLoads(() => {
    ensureWeaponVisualSetsRegistered();
    ensureMovementVisualSetsRegistered();
    ensureAbilityVisualSetsRegistered();
    ensurePickupVisualSetsRegistered();
    if (!floor || floor.floorNumber === 0) {
      ensureMaterialAndTownVisualSetsRegistered();
      ensureNpcVisualSetsRegistered();
    }
    ensureBarrierShieldVfxLoaded();
    ensureSwiftWindVfxLoaded();
    ensureChargeVfxLoaded();
    getPortalArchFrameImage();
    ensureEnemyVisualSetsRegistered(cache, true);
    for (const set of areaVisualSets(map, x, game)) {
      cache.preloadVisualSet(set);
      const key = extractBossVisualKey(set);
      if (key) ensureBossParticlesRegistered(key, cache, true);
    }
    preloadEvolutionSkillArt([
      ...Object.values(game.equippedAbilitySlotMap ?? {}).map((a) => a?.id),
      game.equippedMovementAbility?.id,
    ]);
    ensureHeroVisualSetRegistered();
    for (const form of [game.evolutionFormId, ...partyForms])
      if (form) ensureBranchHeroVisualSetRegistered(form);
  });
  const images = areaTerrainImages(
    floor?.isRestLanding ? undefined : floor?.floorNumber,
  );
  if (map === "awakening-cave") images.push(...cavePaintings());
  images.push(...evolutionImages());
  for (const image of images) loads.push(image.decode());
  return loads;
}
