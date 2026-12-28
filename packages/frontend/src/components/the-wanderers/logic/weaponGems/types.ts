import type { HotbarSlotIndex } from "../gameplayTypes";
import type { MeleeWeaponKind } from "../meleeSkills";
import type { RangedWeaponKind } from "../rangedProjectiles";
import type { GridPoint } from "../wandererSimulation";

/** Maximum number of gem sockets every base weapon can hold. */
export const MAX_WEAPON_GEM_SOCKETS = 3;

/** Fixed socket index (`0`, `1`, or `2`). */
export type WeaponGemSocketIndex = 0 | 1 | 2;

/** Ordered list of weapon gem socket indices. */
export const WEAPON_GEM_SOCKET_INDICES: readonly WeaponGemSocketIndex[] = [
  0, 1, 2,
];

/** The three core base-weapon families that all weapon abilities derive from. */
export type WeaponBaseFamily = "beam" | "melee" | "ranged";

/** Base weapon archetypes for the beam family. */
export type BeamWeaponKind =
  "arc-conduit" | "frost-ray" | "prism-staff" | "solar-lance" | "void-siphon";

/** Union of all concrete base weapon keys across melee, ranged, and beam. */
export type WeaponBaseKey = BeamWeaponKind | MeleeWeaponKind | RangedWeaponKind;

/** Visual rarity tier shared by weapons and gems. */
export type WeaponGemRarity = "common" | "epic" | "rare" | "relic" | "uncommon";

/** Faceted crystal cut shapes used to render gems distinctly in UI and world pickups. */
export type WeaponGemCut =
  "diamond" | "hex" | "marquise" | "octagon" | "prism" | "teardrop";

/** Foundation modifier category conferred by a gem. */
export type WeaponGemKind =
  | "beam-preset"
  | "melee-behavior"
  | "melee-preset"
  | "passive"
  | "proj-behavior"
  | "ranged-preset"
  | "status";

/** Immutable blueprint describing one base weapon (melee, ranged, or beam). */
export interface WeaponBaseDefinition {
  baseBeamWidth?: number;
  baseCooldown: number;
  baseManaCost: number;
  color: string;
  description: string;
  family: WeaponBaseFamily;
  id: string;
  name: string;
  rarity: WeaponGemRarity;
  tagline: string;
  weaponKey: WeaponBaseKey;
}

/** Immutable blueprint describing one installable weapon gem. */
export interface WeaponGemDefinition {
  color: string;
  compatibleFamilies: readonly WeaponBaseFamily[];
  cut: WeaponGemCut;
  description: string;
  /** Canonical Power Lab registry feature ID (e.g. `ranged-preset:orbit`, `status:burn`). */
  featureId: string;
  id: string;
  /** Underlying catalog key (e.g. `orbit`, `launch`, `sweeping`, `burn`). */
  key: string;
  kind: WeaponGemKind;
  name: string;
  rarity: WeaponGemRarity;
  tagline: string;
}

/** One owned gem instance (either inside a weapon socket or in the player's gem pouch). */
export interface WeaponGemInstance {
  gemId: string;
  instanceId: string;
}

/** Fixed 3-socket tuple on every base weapon. */
export type WeaponGemSockets = [
  WeaponGemInstance | null,
  WeaponGemInstance | null,
  WeaponGemInstance | null,
];

/** One owned base weapon instance with 3 gem sockets and optional hotbar slot binding. */
export interface WeaponInstance {
  baseId: string;
  color: string;
  equippedSlot: HotbarSlotIndex | null;
  family: WeaponBaseFamily;
  instanceId: string;
  name: string;
  sockets: WeaponGemSockets;
  weaponKey: WeaponBaseKey;
}

/** Player's weapon arsenal and loose gem pouch stored on `GameplayState`. */
export interface WeaponArsenalState {
  gemPouch: WeaponGemInstance[];
  /** Optional 3 gem sockets bound to the Space movement ability. */
  movementSockets?: WeaponGemSockets;
  nextInstanceId: number;
  weapons: WeaponInstance[];
}

/** Uncollected base weapon pickup placed in the world. */
export interface WorldWeaponPickup {
  baseId: string;
  id: string;
  point: GridPoint;
  preInstalledGemIds?: readonly string[];
}

/** Uncollected gem pickup placed in the world. */
export interface WorldGemPickup {
  gemId: string;
  id: string;
  point: GridPoint;
}

/** Structured compatibility verdict for installing a gem into a weapon. */
export interface GemSlotCompatibility {
  allowed: boolean;
  kind:
    | "compatible"
    | "duplicate"
    | "family-mismatch"
    | "incompatible"
    | "requires"
    | "sockets-full"
    | "synergy";
  reason: string;
  synergyLabel?: string;
}

/** Result of checking whether a gem can safely be removed without breaking prerequisites. */
export interface GemUnslotCheck {
  allowed: boolean;
  reason: string;
}
