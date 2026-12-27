import {
  type VisualMediaImageLike,
  type VisualSetMediaCache,
  wanderersMediaCache,
} from "../views/canvas/visualSetResolver";

/** Keys for hand-drawn world pickup & prop sprites stored under `public/the-wanderers/pickups/`. */
export type PickupVisualKey =
  | "consumablePotion"
  | "evolutionOrbEmber"
  | "evolutionOrbEmberArchmage"
  | "evolutionOrbEmberBlitz"
  | "evolutionOrbEmberCaldera"
  | "evolutionOrbEmberComet"
  | "evolutionOrbEmberHellfire"
  | "evolutionOrbEmberInferno"
  | "evolutionOrbEmberMeteor"
  | "evolutionOrbEmberObsidian"
  | "evolutionOrbEmberPhoenix"
  | "evolutionOrbEmberPyro"
  | "evolutionOrbEmberSovereign"
  | "evolutionOrbEmberTitan"
  | "evolutionOrbFrost"
  | "evolutionOrbFrostAstral"
  | "evolutionOrbFrostBastion"
  | "evolutionOrbFrostJuggernaut"
  | "evolutionOrbFrostMirage"
  | "evolutionOrbFrostMonarch"
  | "evolutionOrbFrostOracle"
  | "evolutionOrbFrostPaladin"
  | "evolutionOrbFrostReaper"
  | "evolutionOrbFrostShade"
  | "evolutionOrbFrostTempest"
  | "evolutionOrbFrostValkyrie"
  | "evolutionOrbFrostWraith"
  | "evolutionOrbVerdant"
  | "evolutionOrbVerdantBastion"
  | "evolutionOrbVerdantBloom"
  | "evolutionOrbVerdantBlossom"
  | "evolutionOrbVerdantBriar"
  | "evolutionOrbVerdantCairn"
  | "evolutionOrbVerdantElder"
  | "evolutionOrbVerdantMycelium"
  | "evolutionOrbVerdantMyth"
  | "evolutionOrbVerdantObsidian"
  | "evolutionOrbVerdantStag"
  | "evolutionOrbVerdantTitan"
  | "evolutionOrbVerdantWorldtree"
  | "forageCluster"
  | "fountainBubble"
  | "fountainBubblePop"
  | "healingFountain"
  | "loreStone"
  | "relicEmblem"
  | "supplyPouch"
  | "treasureChest"
  | "weaponGem"
  | "weaponGemCrystal"
  | "weaponGemPlinth"
  | "weaponPedestal"
  | "xpOrb";

/** Public asset paths for hand-drawn world pickup, shrine, flora, and prop art. */
export const THE_WANDERERS_PICKUP_VISUALS: Readonly<
  Record<PickupVisualKey, string>
> = {
  consumablePotion: "/the-wanderers/pickups/consumable-potion.png",
  evolutionOrbEmber: "/the-wanderers/pickups/evolution-orb-ember.png",
  evolutionOrbEmberArchmage:
    "/the-wanderers/pickups/evolution-orb-ember-archmage.png",
  evolutionOrbEmberBlitz:
    "/the-wanderers/pickups/evolution-orb-ember-blitz.png",
  evolutionOrbEmberCaldera:
    "/the-wanderers/pickups/evolution-orb-ember-caldera.png",
  evolutionOrbEmberComet:
    "/the-wanderers/pickups/evolution-orb-ember-comet.png",
  evolutionOrbEmberHellfire:
    "/the-wanderers/pickups/evolution-orb-ember-hellfire.png",
  evolutionOrbEmberInferno:
    "/the-wanderers/pickups/evolution-orb-ember-inferno.png",
  evolutionOrbEmberMeteor:
    "/the-wanderers/pickups/evolution-orb-ember-meteor.png",
  evolutionOrbEmberObsidian:
    "/the-wanderers/pickups/evolution-orb-ember-obsidian.png",
  evolutionOrbEmberPhoenix:
    "/the-wanderers/pickups/evolution-orb-ember-phoenix.png",
  evolutionOrbEmberPyro: "/the-wanderers/pickups/evolution-orb-ember-pyro.png",
  evolutionOrbEmberSovereign:
    "/the-wanderers/pickups/evolution-orb-ember-sovereign.png",
  evolutionOrbEmberTitan:
    "/the-wanderers/pickups/evolution-orb-ember-titan.png",
  evolutionOrbFrost: "/the-wanderers/pickups/evolution-orb-frost.png",
  evolutionOrbFrostAstral:
    "/the-wanderers/pickups/evolution-orb-frost-astral.png",
  evolutionOrbFrostBastion:
    "/the-wanderers/pickups/evolution-orb-frost-bastion.png",
  evolutionOrbFrostJuggernaut:
    "/the-wanderers/pickups/evolution-orb-frost-juggernaut.png",
  evolutionOrbFrostMirage:
    "/the-wanderers/pickups/evolution-orb-frost-mirage.png",
  evolutionOrbFrostMonarch:
    "/the-wanderers/pickups/evolution-orb-frost-monarch.png",
  evolutionOrbFrostOracle:
    "/the-wanderers/pickups/evolution-orb-frost-oracle.png",
  evolutionOrbFrostPaladin:
    "/the-wanderers/pickups/evolution-orb-frost-paladin.png",
  evolutionOrbFrostReaper:
    "/the-wanderers/pickups/evolution-orb-frost-reaper.png",
  evolutionOrbFrostShade:
    "/the-wanderers/pickups/evolution-orb-frost-shade.png",
  evolutionOrbFrostTempest:
    "/the-wanderers/pickups/evolution-orb-frost-tempest.png",
  evolutionOrbFrostValkyrie:
    "/the-wanderers/pickups/evolution-orb-frost-valkyrie.png",
  evolutionOrbFrostWraith:
    "/the-wanderers/pickups/evolution-orb-frost-wraith.png",
  evolutionOrbVerdant: "/the-wanderers/pickups/evolution-orb-verdant.png",
  evolutionOrbVerdantBastion:
    "/the-wanderers/pickups/evolution-orb-verdant-bastion.png",
  evolutionOrbVerdantBloom:
    "/the-wanderers/pickups/evolution-orb-verdant-bloom.png",
  evolutionOrbVerdantBlossom:
    "/the-wanderers/pickups/evolution-orb-verdant-blossom.png",
  evolutionOrbVerdantBriar:
    "/the-wanderers/pickups/evolution-orb-verdant-briar.png",
  evolutionOrbVerdantCairn:
    "/the-wanderers/pickups/evolution-orb-verdant-cairn.png",
  evolutionOrbVerdantElder:
    "/the-wanderers/pickups/evolution-orb-verdant-elder.png",
  evolutionOrbVerdantMycelium:
    "/the-wanderers/pickups/evolution-orb-verdant-mycelium.png",
  evolutionOrbVerdantMyth:
    "/the-wanderers/pickups/evolution-orb-verdant-myth.png",
  evolutionOrbVerdantObsidian:
    "/the-wanderers/pickups/evolution-orb-verdant-obsidian.png",
  evolutionOrbVerdantStag:
    "/the-wanderers/pickups/evolution-orb-verdant-stag.png",
  evolutionOrbVerdantTitan:
    "/the-wanderers/pickups/evolution-orb-verdant-titan.png",
  evolutionOrbVerdantWorldtree:
    "/the-wanderers/pickups/evolution-orb-verdant-worldtree.png",
  forageCluster: "/the-wanderers/pickups/forage-cluster.png",
  fountainBubble: "/the-wanderers/pickups/fountain-bubble.png?v=1",
  fountainBubblePop: "/the-wanderers/pickups/fountain-bubble-pop.png?v=1",
  healingFountain: "/the-wanderers/pickups/healing-fountain.png?v=2",
  loreStone: "/the-wanderers/pickups/lore-stone.png",
  relicEmblem: "/the-wanderers/pickups/relic-emblem.png",
  supplyPouch: "/the-wanderers/pickups/supply-pouch.png",
  treasureChest: "/the-wanderers/pickups/treasure-chest.png",
  weaponGem: "/the-wanderers/pickups/weapon-gem.png",
  weaponGemCrystal: "/the-wanderers/pickups/weapon-gem-crystal.png",
  weaponGemPlinth: "/the-wanderers/pickups/weapon-gem-plinth.png?v=2",
  weaponPedestal: "/the-wanderers/pickups/weapon-pedestal.png",
  xpOrb: "/the-wanderers/pickups/xp-orb.png",
};

const EVOLUTION_ORB_KEY_BY_FORM_ID: Readonly<Record<string, PickupVisualKey>> =
  {
    "ember-archmage": "evolutionOrbEmberArchmage",
    "ember-blitz": "evolutionOrbEmberBlitz",
    "ember-caldera": "evolutionOrbEmberCaldera",
    "ember-comet": "evolutionOrbEmberComet",
    "ember-hellfire": "evolutionOrbEmberHellfire",
    "ember-inferno": "evolutionOrbEmberInferno",
    "ember-meteor": "evolutionOrbEmberMeteor",
    "ember-obsidian": "evolutionOrbEmberObsidian",
    "ember-phoenix": "evolutionOrbEmberPhoenix",
    "ember-pyro": "evolutionOrbEmberPyro",
    "ember-sovereign": "evolutionOrbEmberSovereign",
    "ember-titan": "evolutionOrbEmberTitan",
    "frost-astral": "evolutionOrbFrostAstral",
    "frost-bastion": "evolutionOrbFrostBastion",
    "frost-juggernaut": "evolutionOrbFrostJuggernaut",
    "frost-mirage": "evolutionOrbFrostMirage",
    "frost-monarch": "evolutionOrbFrostMonarch",
    "frost-oracle": "evolutionOrbFrostOracle",
    "frost-paladin": "evolutionOrbFrostPaladin",
    "frost-reaper": "evolutionOrbFrostReaper",
    "frost-shade": "evolutionOrbFrostShade",
    "frost-tempest": "evolutionOrbFrostTempest",
    "frost-valkyrie": "evolutionOrbFrostValkyrie",
    "frost-wraith": "evolutionOrbFrostWraith",
    "verdant-bastion": "evolutionOrbVerdantBastion",
    "verdant-bloom": "evolutionOrbVerdantBloom",
    "verdant-blossom": "evolutionOrbVerdantBlossom",
    "verdant-briar": "evolutionOrbVerdantBriar",
    "verdant-cairn": "evolutionOrbVerdantCairn",
    "verdant-elder": "evolutionOrbVerdantElder",
    "verdant-mycelium": "evolutionOrbVerdantMycelium",
    "verdant-myth": "evolutionOrbVerdantMyth",
    "verdant-obsidian": "evolutionOrbVerdantObsidian",
    "verdant-stag": "evolutionOrbVerdantStag",
    "verdant-titan": "evolutionOrbVerdantTitan",
    "verdant-worldtree": "evolutionOrbVerdantWorldtree",
  };

/**
 * Resolves the canonical `PickupVisualKey` for an evolution orb, preferring
 * the form's dedicated hand-drawn Lv. 20 / Lv. 30 orb sprite before falling
 * back to its Tier-2 parent or base elemental affinity orb.
 * @param affinity - Evolution element (`ember`, `frost`, or `verdant`)
 * @param formId - Selected evolution form ID, if any
 * @param parentTier2FormId - Optional Tier-2 parent ID for Tier-3 forms
 * @returns Canonical `PickupVisualKey`
 */
export function getEvolutionOrbVisualKey(
  affinity: "ember" | "frost" | "verdant",
  formId?: string | null,
  parentTier2FormId?: string | null,
): PickupVisualKey {
  if (formId && EVOLUTION_ORB_KEY_BY_FORM_ID[formId]) {
    return EVOLUTION_ORB_KEY_BY_FORM_ID[formId];
  }
  if (parentTier2FormId && EVOLUTION_ORB_KEY_BY_FORM_ID[parentTier2FormId]) {
    return EVOLUTION_ORB_KEY_BY_FORM_ID[parentTier2FormId];
  }
  if (affinity === "ember") {
    return "evolutionOrbEmber";
  }
  if (affinity === "frost") {
    return "evolutionOrbFrost";
  }
  return "evolutionOrbVerdant";
}

/**
 * Resolves the best hand-drawn evolution orb path for a given evolution form,
 * preferring an exact Tier-2 branch orb, then the parent Tier-2 orb (for Tier-3
 * apex forms), and finally the base elemental affinity orb.
 * @param affinity - Evolution element (`ember`, `frost`, or `verdant`)
 * @param formId - Selected evolution form ID, if any
 * @param parentTier2FormId - Optional Tier-2 parent ID for Tier-3 forms
 * @returns Public asset URL for the evolution orb PNG
 */
export function getEvolutionOrbVisualPath(
  affinity: "ember" | "frost" | "verdant",
  formId?: string | null,
  parentTier2FormId?: string | null,
): string {
  return THE_WANDERERS_PICKUP_VISUALS[
    getEvolutionOrbVisualKey(affinity, formId, parentTier2FormId)
  ];
}

/**
 * Resolves a frontend-public asset path against the active browser origin when
 * available so `VisualSetMediaCache` loads from Next.js `public/` rather than
 * the API server origin.
 * @param assetPath - Root-relative path under `packages/frontend/public`
 * @returns Absolute URL in the browser, or root-relative path in SSR/tests
 */
function resolveFrontendAssetUrl(assetPath: string): string {
  if (
    typeof window === "undefined" ||
    !window.location?.origin ||
    window.location.origin === "null"
  ) {
    return assetPath;
  }
  return `${window.location.origin}${assetPath}`;
}

/**
 * Fetches a decoded hand-drawn pickup image from the shared Wanderers media
 * cache without blocking canvas draw calls.
 * @param key - Canonical pickup visual key
 * @param cache - Target media cache (defaults to `wanderersMediaCache`)
 * @returns Decoded image element when ready, or `null` while loading
 */
export function getPickupVisualImage(
  key: PickupVisualKey,
  cache: VisualSetMediaCache = wanderersMediaCache,
): VisualMediaImageLike | null {
  const assetPath = THE_WANDERERS_PICKUP_VISUALS[key];
  return cache.getImage(resolveFrontendAssetUrl(assetPath));
}

/**
 * Preloads every registered hand-drawn pickup sprite into the shared Wanderers
 * media cache so world drops show custom art on their first visible frame.
 * @param cache - Target media cache (defaults to `wanderersMediaCache`)
 * @returns Number of pickup sprite URLs queued/checked
 */
export function ensurePickupVisualSetsRegistered(
  cache: VisualSetMediaCache = wanderersMediaCache,
): number {
  let count = 0;
  for (const assetPath of Object.values(THE_WANDERERS_PICKUP_VISUALS)) {
    cache.getImage(resolveFrontendAssetUrl(assetPath));
    count += 1;
  }
  return count;
}
