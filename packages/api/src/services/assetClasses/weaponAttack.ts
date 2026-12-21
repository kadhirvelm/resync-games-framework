import type { ServiceDefinition } from "../../genericTypes/service";
import {
  ASSET_CLASS_ENDPOINTS,
  type AssetClassServiceApi,
} from "./assetClassService";

/** Image providers supported for generating active weapon attack art sets. */
export const WEAPON_ATTACK_PROVIDERS = ["gemini", "open-ai"] as const;

/** Image provider chosen for weapon attack generation. */
export type WeaponAttackProvider = (typeof WEAPON_ATTACK_PROVIDERS)[number];

/** Attack motion archetypes driving how the active in-game weapon art is generated. */
export const WEAPON_ATTACK_STYLES = [
  "thrust",
  "slash",
  "strike",
  "ranged",
  "beam",
] as const;

/** Attack motion archetype chosen for one weapon. */
export type WeaponAttackStyle = (typeof WEAPON_ATTACK_STYLES)[number];

/** Canonical active-art variants generated from a single weapon icon drawing. */
export const WEAPON_ATTACK_VARIANT_KEYS = ["held", "attack", "effect"] as const;

/** One generated weapon attack variant key. */
export type WeaponAttackVariantKey =
  (typeof WEAPON_ATTACK_VARIANT_KEYS)[number];

/** One generated weapon variant preview descriptor. */
export interface WeaponAttackVariant {
  key: WeaponAttackVariantKey;
  label: string;
  url: string;
}

/** Request payload for turning one static weapon drawing into active attack art. */
export interface WeaponAttackGeneratePayload {
  /** Client-supplied UUID v4 used for idempotency and distributed cancellation. */
  generationId: string;
  /** Optional style, material, or attack-feel guidance appended to prompts. */
  prompt?: string;
  /** Image model provider (`gemini` uses Nano Banana; `open-ai` uses GPT-Image). */
  provider?: WeaponAttackProvider;
  /** Base64 data URL (`data:image/png;base64,...`) of the user's weapon drawing. */
  sourceImageDataUrl: string;
  /** Optional display name for the weapon attack set. */
  title?: string;
  /** Attack motion style guiding pose and VFX generation (defaults to `thrust`). */
  weaponStyle?: WeaponAttackStyle;
}

/** Stored weapon attack asset containing icon, active sprites, VFX, and 3-frame attack strip. */
export interface WeaponAttackAsset {
  attackStripUrl: string;
  attackUrl: string;
  createdAt: string;
  effectUrl: string;
  gripPivot: { x: number; y: number };
  heldUrl: string;
  iconUrl: string;
  id: string;
  muzzlePoint: { x: number; y: number };
  prompt: string;
  provider: WeaponAttackProvider;
  sourceUrl: string;
  stripDurationsMs: number[];
  stripFrameCount: number;
  stripFrameHeight: number;
  stripFrameWidth: number;
  title: string;
  variants: WeaponAttackVariant[];
  weaponStyle: WeaponAttackStyle;
}

/** Stored weapon attack sets, newest first. */
export interface ListWeaponAttacksResponse {
  weaponAttacks: WeaponAttackAsset[];
}

/**
 * Weapon attacks: takes one static weapon drawing and converts it into a
 * style-matched active attack kit (clean icon, horizontal held sprite, active
 * attack pose, isolated VFX/projectile overlay, and 3-frame attack strip).
 */
export type WeaponAttackServiceApi = AssetClassServiceApi<
  WeaponAttackAsset,
  ListWeaponAttacksResponse,
  WeaponAttackGeneratePayload
>;

export const WeaponAttackServiceDefinition: ServiceDefinition<WeaponAttackServiceApi> =
  {
    controller: "weapon-attacks",
    endpoints: ASSET_CLASS_ENDPOINTS,
  };
