import type { ServiceDefinition } from "./genericTypes/service";
import {
  AudioServiceApi,
  AudioServiceDefinition,
  BattleBackgroundServiceApi,
  BattleBackgroundServiceDefinition,
  CardCharacterServiceApi,
  CardCharacterServiceDefinition,
  CharacterAnimationServiceApi,
  CharacterAnimationServiceDefinition,
  CutoutCleanupServiceApi,
  CutoutCleanupServiceDefinition,
  EnemyServiceApi,
  EnemyServiceDefinition,
  FrameInbetweenServiceApi,
  FrameInbetweenServiceDefinition,
  ImageVariationServiceApi,
  ImageVariationServiceDefinition,
  NpcCharacterServiceApi,
  NpcCharacterServiceDefinition,
  PlayableCardServiceApi,
  PlayableCardServiceDefinition,
  SpriteSheetServiceApi,
  SpriteSheetServiceDefinition,
  StaticImageServiceApi,
  StaticImageServiceDefinition,
  WeaponAttackServiceApi,
  WeaponAttackServiceDefinition,
} from "./services/assetClasses";
import {
  type ThreeDAssetServiceApi,
  ThreeDCharacterServiceDefinition,
  ThreeDEnvironmentServiceDefinition,
  ThreeDPropServiceDefinition,
  type ThreeDWorkshopServiceApi,
  ThreeDWorkshopServiceDefinition,
} from "./services/assetClasses/threeD";
import {
  DungeonServiceApi,
  DungeonServiceDefinition,
} from "./services/dungeon";
import { PlayerServiceApi, PlayerServiceDefinition } from "./services/player";
import {
  ProductNowLoreServiceApi,
  ProductNowLoreServiceDefinition,
} from "./services/productNowLore";
import {
  ProductNowMcpServiceApi,
  ProductNowMcpServiceDefinition,
} from "./services/productNowMcp";
import {
  SourceAssetServiceApi,
  SourceAssetServiceDefinition,
} from "./services/sourceAssets";
import {
  WanderersContentServiceApi,
  WanderersContentServiceDefinition,
} from "./services/wanderersContent";
import {
  WanderersProgressionServiceApi,
  WanderersProgressionServiceDefinition,
} from "./services/wanderersProgression";

export type AvailableServices = {
  threeDProp: ThreeDAssetServiceApi;
  threeDEnvironment: ThreeDAssetServiceApi;
  threeDCharacter: ThreeDAssetServiceApi;
  threeDWorkshop: ThreeDWorkshopServiceApi;
  audio: AudioServiceApi;
  battleBackground: BattleBackgroundServiceApi;
  cardCharacter: CardCharacterServiceApi;
  characterAnimation: CharacterAnimationServiceApi;
  cutoutCleanup: CutoutCleanupServiceApi;
  dungeon: DungeonServiceApi;
  enemy: EnemyServiceApi;
  frameInbetween: FrameInbetweenServiceApi;
  imageVariation: ImageVariationServiceApi;
  npcCharacter: NpcCharacterServiceApi;
  playableCard: PlayableCardServiceApi;
  player: PlayerServiceApi;
  productNowLore: ProductNowLoreServiceApi;
  productNowMcp: ProductNowMcpServiceApi;
  sourceAsset: SourceAssetServiceApi;
  spriteSheet: SpriteSheetServiceApi;
  staticImage: StaticImageServiceApi;
  wanderersContent: WanderersContentServiceApi;
  wanderersProgression: WanderersProgressionServiceApi;
  weaponAttack: WeaponAttackServiceApi;
};

export type AvailableServicesDefinition = {
  [key in keyof AvailableServices]: ServiceDefinition<AvailableServices[key]>;
};

export const AVAILABLE_SERVICES: AvailableServicesDefinition = {
  audio: AudioServiceDefinition,
  battleBackground: BattleBackgroundServiceDefinition,
  cardCharacter: CardCharacterServiceDefinition,
  characterAnimation: CharacterAnimationServiceDefinition,
  cutoutCleanup: CutoutCleanupServiceDefinition,
  dungeon: DungeonServiceDefinition,
  enemy: EnemyServiceDefinition,
  frameInbetween: FrameInbetweenServiceDefinition,
  imageVariation: ImageVariationServiceDefinition,
  npcCharacter: NpcCharacterServiceDefinition,
  playableCard: PlayableCardServiceDefinition,
  player: PlayerServiceDefinition,
  productNowLore: ProductNowLoreServiceDefinition,
  productNowMcp: ProductNowMcpServiceDefinition,
  sourceAsset: SourceAssetServiceDefinition,
  spriteSheet: SpriteSheetServiceDefinition,
  staticImage: StaticImageServiceDefinition,
  threeDCharacter: ThreeDCharacterServiceDefinition,
  threeDEnvironment: ThreeDEnvironmentServiceDefinition,
  threeDProp: ThreeDPropServiceDefinition,
  threeDWorkshop: ThreeDWorkshopServiceDefinition,
  wanderersContent: WanderersContentServiceDefinition,
  wanderersProgression: WanderersProgressionServiceDefinition,
  weaponAttack: WeaponAttackServiceDefinition,
};
