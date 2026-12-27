import type { AssetClassDefinition } from "./assetClassDefinition";
import { AUDIO_ASSET_CLASS, createAudioAssetClass } from "./audioAssetClass";
import { BATTLE_BACKGROUND_ASSET_CLASS } from "./battleBackgroundAssetClass";
import { CARD_CHARACTER_ASSET_CLASS } from "./cardCharacterAssetClass";
import { CHARACTER_ANIMATION_ASSET_CLASS } from "./characterAnimationAssetClass";
import { CUTOUT_CLEANUP_ASSET_CLASS } from "./cutoutCleanupAssetClass";
import { DUNGEON_ASSET_CLASS } from "./dungeonAssetClass";
import { ENEMY_ANIMATION_ASSET_CLASS } from "./enemyAnimationAssetClass";
import { ENEMY_ASSET_CLASS } from "./enemyAssetClass";
import { ENVIRONMENT_ASSET_CLASS } from "./environmentAssetClass";
import {
  createInspirationAssetClass,
  INSPIRATION_ASSET_CLASS,
} from "./inspirationAssetClass";
import { NPC_CHARACTER_ASSET_CLASS } from "./npcCharacterAssetClass";
import { PLAYABLE_CARD_ASSET_CLASS } from "./playableCardAssetClass";
import { SPRITE_SHEET_ASSET_CLASS } from "./spriteSheetAssetClass";
import {
  createStaticImageAssetClass,
  STATIC_IMAGE_ASSET_CLASS,
} from "./staticImageAssetClass";
import { DESCENT_THREE_D_ASSET_CLASSES } from "./threeDAssetClasses";
import { WEAPON_ATTACK_ASSET_CLASS } from "./weaponAttackAssetClass";

const THE_WANDERERS_ASSET_CLASSES: readonly AssetClassDefinition[] = [
  CHARACTER_ANIMATION_ASSET_CLASS,
  NPC_CHARACTER_ASSET_CLASS,
  ENEMY_ANIMATION_ASSET_CLASS,
  ENVIRONMENT_ASSET_CLASS,
  WEAPON_ATTACK_ASSET_CLASS,
  createInspirationAssetClass("the-wanderers"),
  createStaticImageAssetClass("the-wanderers"),
  createAudioAssetClass("the-wanderers"),
];

const TOWERS_OF_COREBORN_ASSET_CLASSES: readonly AssetClassDefinition[] = [
  DUNGEON_ASSET_CLASS,
  CARD_CHARACTER_ASSET_CLASS,
  ENEMY_ASSET_CLASS,
  BATTLE_BACKGROUND_ASSET_CLASS,
  PLAYABLE_CARD_ASSET_CLASS,
  SPRITE_SHEET_ASSET_CLASS,
  createStaticImageAssetClass("towers-of-coreborn"),
  createAudioAssetClass("towers-of-coreborn"),
];

const DESCENT_ASSET_CLASSES: readonly AssetClassDefinition[] = [
  ...DESCENT_THREE_D_ASSET_CLASSES,
  createStaticImageAssetClass("descent"),
  createAudioAssetClass("descent"),
];

const CROSSWORD_CRYPT_ASSET_CLASSES: readonly AssetClassDefinition[] = [
  createStaticImageAssetClass("crossword-crypt"),
  createAudioAssetClass("crossword-crypt"),
];

const SHARED_ASSET_CLASSES: readonly AssetClassDefinition[] = [
  CUTOUT_CLEANUP_ASSET_CLASS,
  INSPIRATION_ASSET_CLASS,
  STATIC_IMAGE_ASSET_CLASS,
  AUDIO_ASSET_CLASS,
];

/**
 * Workshop tabs registered game by game. The sidebar groups them by `gameId`
 * in {@link ASSET_WORKSHOP_GAME_IDS} order; repeated asset classes (such as
 * Audio or Static images) are instantiated per game so each tab displays and
 * tags only that game's assets. The first tab is selected by default.
 */
export const ASSET_CLASSES: readonly AssetClassDefinition[] = [
  ...THE_WANDERERS_ASSET_CLASSES,
  ...TOWERS_OF_COREBORN_ASSET_CLASSES,
  ...DESCENT_ASSET_CLASSES,
  ...CROSSWORD_CRYPT_ASSET_CLASSES,
  ...SHARED_ASSET_CLASSES,
];
