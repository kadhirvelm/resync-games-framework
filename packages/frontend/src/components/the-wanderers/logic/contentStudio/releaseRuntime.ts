import type {
  AbilityMechanicsPayload,
  AssetRenditionRecord,
  ContentDefinitionRecord,
  ContentPlacementRecord,
  ContentReleaseManifest,
  ContentRoleKind,
  VisualSetDefinition,
} from "@resync-game-framework/api";
import {
  resolveMediaUrl,
  type VisualSetMediaCache,
  wanderersMediaCache,
} from "../../views/canvas/visualSetResolver";
import type { ActiveAbilityDefinition } from "../abilities";
import type {
  AbilityVisualOverride,
  CustomBossEncounterSpawn,
  CustomCompanionSpawn,
  CustomEnemySpawn,
  CustomEvolutionChoice,
  CustomPassiveGrant,
  CustomTerrainLayerRuntime,
  CustomWorldPropRuntime,
  GameplayAbilityUnlockPickup,
  WanderersReleaseOverlay,
  WorldBoostPickup,
} from "../gameplayLoop";
import { buildAbilityDefinitionFromRecipe } from "../powerLab/simulationAdapter";
import { registerEncounterAdapters } from "./adapters/encounterAdapters";
import { registerPlayerAndLootAdapters } from "./adapters/playerAndLootAdapters";
import { registerWorldAdapters } from "./adapters/worldAdapters";

/** Context provided to an extension role adapter (Lanes F/G/H). */
export interface ContentRoleAdapterContext {
  backendOrigin?: string;
  cache: VisualSetMediaCache;
  definition: ContentDefinitionRecord;
  placements: readonly ContentPlacementRecord[];
  renditionsById: ReadonlyMap<string, AssetRenditionRecord>;
}

/** Result returned by a custom role adapter handler registered for Lanes F/G/H. */
export interface ContentRoleAdapterOutput {
  boostPickups?: WorldBoostPickup[];
  customBossEncounters?: CustomBossEncounterSpawn[];
  customCompanionSpawns?: CustomCompanionSpawn[];
  customEnemySpawns?: CustomEnemySpawn[];
  customEvolutions?: CustomEvolutionChoice[];
  customPassives?: CustomPassiveGrant[];
  customProps?: CustomWorldPropRuntime[];
  customTerrainLayers?: CustomTerrainLayerRuntime[];
  itemPickups?: GameplayAbilityUnlockPickup[];
  metadata?: Record<string, unknown>;
  playerVisualSet?: VisualSetDefinition;
}

/** Extension handler signature for hydrating non-ability roles into runtime state. */
export type ContentRoleAdapterHandler = (
  ctx: ContentRoleAdapterContext,
) => ContentRoleAdapterOutput | null;

/**
 * Extensible registry allowing Lanes F/G/H to plug in runtime hydrators
 * for any `ContentRoleKind` (`enemy`, `boss`, `companion`, `item`, `prop`,
 * `terrain-layer`, `player-skin`, `evolution`, `passive`, etc.).
 */
export class ContentRoleAdapterRegistry {
  private readonly handlers = new Map<
    ContentRoleKind,
    ContentRoleAdapterHandler
  >();

  /**
   * Registers or replaces an adapter handler for a content role.
   * @param role - Target `ContentRoleKind`
   * @param handler - Pure hydration callback
   */
  public register(
    role: ContentRoleKind,
    handler: ContentRoleAdapterHandler,
  ): void {
    this.handlers.set(role, handler);
  }

  /**
   * Returns the registered adapter handler for `role`, if present.
   * @param role - Target `ContentRoleKind`
   * @returns Registered handler or `undefined`
   */
  public get(role: ContentRoleKind): ContentRoleAdapterHandler | undefined {
    return this.handlers.get(role);
  }

  /**
   * Checks whether an adapter is registered for `role`.
   * @param role - Target `ContentRoleKind`
   * @returns `true` if a handler exists
   */
  public has(role: ContentRoleKind): boolean {
    return this.handlers.has(role);
  }

  /**
   * Lists all roles with registered extension adapters.
   * @returns Array of registered `ContentRoleKind`s
   */
  public listRoles(): ContentRoleKind[] {
    return [...this.handlers.keys()];
  }
}

/** Hydrated standalone media entry safe for lore cards, stamps, or HUD displays. */
export interface HydratedStandaloneMedia {
  altText: string;
  caption?: string;
  contentDefId: string;
  iconUrl?: string;
  name: string;
  usage: string;
  visualSet: VisualSetDefinition;
}

/** Complete hydrated runtime overlay derived from a published `ContentReleaseManifest`. */
export interface HydratedWanderersReleaseOverlay
  extends WanderersReleaseOverlay {
  activeReleaseId: string;
  adapterOutputs: Partial<Record<ContentRoleKind, ContentRoleAdapterOutput[]>>;
  manifest: ContentReleaseManifest;
  standaloneMedia: HydratedStandaloneMedia[];
  unlockedAbilities: ActiveAbilityDefinition[];
}

/** Options accepted by `buildWanderersReleaseOverlay`. */
export interface BuildReleaseOverlayOptions {
  /** Optional custom role adapter registry for Lanes F/G/H. */
  adapterRegistry?: ContentRoleAdapterRegistry;
  /** Optional backend origin override for resolving rendition URLs. */
  backendOrigin?: string;
  /** Optional texture cache instance (defaults to `wanderersMediaCache`). */
  cache?: VisualSetMediaCache;
  /** Optional additional rendition records overriding manifest renditions by id. */
  renditions?: readonly AssetRenditionRecord[];
}

const DEFAULT_ROLE_ADAPTER_REGISTRY = new ContentRoleAdapterRegistry();
registerPlayerAndLootAdapters(DEFAULT_ROLE_ADAPTER_REGISTRY);
registerEncounterAdapters(DEFAULT_ROLE_ADAPTER_REGISTRY);
registerWorldAdapters(DEFAULT_ROLE_ADAPTER_REGISTRY);

/**
 * Returns the shared default role adapter registry for Lanes F/G/H extensions.
 * @returns Singleton `ContentRoleAdapterRegistry`
 */
export function getDefaultRoleAdapterRegistry(): ContentRoleAdapterRegistry {
  return DEFAULT_ROLE_ADAPTER_REGISTRY;
}

/**
 * Resolves a safe HUD icon URL for a visual set from registered renditions.
 * Always rejects `data:` URLs and unsafe paths via `resolveMediaUrl`.
 * @param visualSet - Definition's visual set
 * @param renditionsById - Map of rendition IDs to rendition records
 * @param backendOrigin - Optional backend API origin
 * @returns Safe URL string or `undefined`
 */
export function resolveAbilityIconUrl(
  visualSet: VisualSetDefinition,
  renditionsById: ReadonlyMap<string, AssetRenditionRecord>,
  backendOrigin?: string,
): string | undefined {
  const candidateId =
    visualSet.fallbackIconRenditionId ??
    visualSet.slots.find((s) => s.slotId === "icon")?.renditionId ??
    visualSet.slots[0]?.renditionId;
  if (!candidateId) return undefined;
  const record = renditionsById.get(candidateId);
  if (!record) return undefined;
  const resolved = resolveMediaUrl(
    { publicUrl: record.publicUrl, storageKey: record.storageKey },
    backendOrigin,
  );
  return resolved ?? undefined;
}

/**
 * Builds a runtime `ActiveAbilityDefinition` from an authored ability definition,
 * preserving exact `manaCost`, `cooldownSeconds`, and `powerRecipe` mechanics.
 * @param definition - Approved/published content definition with `role === "ability"`
 * @param renditionsById - Available rendition records
 * @param backendOrigin - Optional backend API origin
 * @returns Playable `ActiveAbilityDefinition` with visual set & optional safe icon URL
 */
export function hydrateAbilityDefinition(
  definition: ContentDefinitionRecord,
  renditionsById: ReadonlyMap<string, AssetRenditionRecord>,
  backendOrigin?: string,
): ActiveAbilityDefinition {
  const mechanics = definition.mechanics as AbilityMechanicsPayload;
  const base = buildAbilityDefinitionFromRecipe(mechanics.recipe);
  const iconUrl = resolveAbilityIconUrl(
    definition.visualSet,
    renditionsById,
    backendOrigin,
  );

  return {
    ...base,
    contentDefId: definition.id,
    cooldownSeconds: Math.max(0.25, mechanics.cooldownSeconds),
    description: definition.description,
    iconUrl,
    id: definition.id,
    manaCost: Math.max(0, mechanics.manaCost),
    name: definition.name,
    powerRecipe: mechanics.recipe,
    visualSet: definition.visualSet,
  };
}

/**
 * Applies an art-only visual override to an ability without changing its
 * `manaCost`, `cooldownSeconds`, `effect`, or `powerRecipe`.
 * @param ability - Existing playable ability definition
 * @param override - Visual override payload
 * @returns New ability definition with swapped art and identical mechanics
 */
export function applyAbilityArtOverride(
  ability: ActiveAbilityDefinition,
  override: AbilityVisualOverride,
): ActiveAbilityDefinition {
  return {
    ...ability,
    contentDefId: override.contentDefId ?? ability.contentDefId,
    iconUrl: override.iconUrl ?? ability.iconUrl,
    visualSet: override.visualSet ?? ability.visualSet,
  };
}

/**
 * Hydrates a published `ContentReleaseManifest` into a runtime `WanderersReleaseOverlay`.
 * - Returns `null` cleanly when no release manifest is active (`null`/`undefined`).
 * - Registers all renditions into `wanderersMediaCache` (or the supplied cache).
 * - Turns approved/published `mode: "new"` ability definitions with enabled placements
 *   into real `GameplayAbilityUnlockPickup` world pedestals.
 * - Turns `mode: "reskin"` abilities into art-only `abilityOverrides`.
 * - Collects `standalone-media` entries separately without touching combat state.
 * - Invokes registered Lane F/G/H role adapters for any other roles.
 *
 * @param manifest - Active release manifest, or `null`/`undefined` for built-ins only
 * @param optionsOrRenditions - Optional extra renditions array or options object
 * @returns Hydrated overlay, or `null` when no release is active
 */
export function buildWanderersReleaseOverlay(
  manifest: ContentReleaseManifest | null | undefined,
  optionsOrRenditions?:
    | readonly AssetRenditionRecord[]
    | BuildReleaseOverlayOptions,
): HydratedWanderersReleaseOverlay | null {
  if (!manifest) {
    return null;
  }

  const options: BuildReleaseOverlayOptions = Array.isArray(optionsOrRenditions)
    ? { renditions: optionsOrRenditions }
    : ((optionsOrRenditions as BuildReleaseOverlayOptions | undefined) ?? {});

  const cache = options.cache ?? wanderersMediaCache;
  const registry = options.adapterRegistry ?? DEFAULT_ROLE_ADAPTER_REGISTRY;
  const backendOrigin = options.backendOrigin;

  const renditionsById = new Map<string, AssetRenditionRecord>();
  for (const r of manifest.renditions) {
    renditionsById.set(r.id, r);
  }
  if (options.renditions) {
    for (const r of options.renditions) {
      renditionsById.set(r.id, r);
    }
  }

  cache.registerRenditions([...renditionsById.values()]);

  const placementsByContent = new Map<string, ContentPlacementRecord[]>();
  for (const placement of manifest.placements) {
    if (!placement.enabled) continue;
    const key = `${placement.contentId}@${placement.contentRevision}`;
    const existing = placementsByContent.get(key) ?? [];
    existing.push(placement);
    placementsByContent.set(key, existing);
  }

  const abilityOverrides: Record<string, AbilityVisualOverride> = {};
  const itemPickups: GameplayAbilityUnlockPickup[] = [];
  const boostPickups: WorldBoostPickup[] = [];
  const customEvolutions: CustomEvolutionChoice[] = [];
  const customPassives: CustomPassiveGrant[] = [];
  const customCompanionSpawns: CustomCompanionSpawn[] = [];
  const customEnemySpawns: CustomEnemySpawn[] = [];
  const customBossEncounters: CustomBossEncounterSpawn[] = [];
  const customTerrainLayers: CustomTerrainLayerRuntime[] = [];
  const customProps: CustomWorldPropRuntime[] = [];
  let playerVisualSet: VisualSetDefinition | undefined;
  const standaloneMedia: HydratedStandaloneMedia[] = [];
  const unlockedAbilities: ActiveAbilityDefinition[] = [];
  const adapterOutputs: Partial<
    Record<ContentRoleKind, ContentRoleAdapterOutput[]>
  > = {};

  for (const definition of manifest.definitions) {
    const isPublishedOrApproved =
      definition.status === "approved" || definition.status === "published";
    if (!isPublishedOrApproved) {
      continue;
    }

    const defPlacements =
      placementsByContent.get(`${definition.id}@${definition.revision}`) ?? [];

    if (
      definition.role === "ability" &&
      definition.mechanics.role === "ability"
    ) {
      const iconUrl = resolveAbilityIconUrl(
        definition.visualSet,
        renditionsById,
        backendOrigin,
      );
      if (definition.mechanics.mode === "reskin") {
        const targetId = definition.mechanics.targetId ?? definition.id;
        abilityOverrides[targetId] = {
          contentDefId: definition.id,
          iconUrl,
          visualSet: definition.visualSet,
        };
        continue;
      }

      const ability = hydrateAbilityDefinition(
        definition,
        renditionsById,
        backendOrigin,
      );
      unlockedAbilities.push(ability);

      for (const placement of defPlacements) {
        itemPickups.push({
          contentDefId: definition.id,
          hidden: false,
          iconUrl,
          id: `content-pedestal-${placement.id}`,
          item: {
            attackBonus: 0,
            color: ability.color,
            description: definition.description,
            flavor: "Crafted in The Wanderers Art Studio.",
            id: `ability-token-${definition.id}`,
            maxHealthBonus: 0,
            moveSpeedBonus: 0,
            name: definition.name,
            rarity: "rare",
            shortTag: definition.name.slice(0, 6).toUpperCase(),
          },
          point: { x: placement.position.x, y: placement.position.y },
          unlockAbility: ability,
          visualSet: definition.visualSet,
        });
      }
      continue;
    }

    if (
      definition.role === "standalone-media" &&
      definition.mechanics.role === "standalone-media"
    ) {
      standaloneMedia.push({
        altText: definition.mechanics.altText,
        caption: definition.mechanics.caption,
        contentDefId: definition.id,
        iconUrl: resolveAbilityIconUrl(
          definition.visualSet,
          renditionsById,
          backendOrigin,
        ),
        name: definition.name,
        usage: definition.mechanics.usage,
        visualSet: definition.visualSet,
      });
      continue;
    }

    const adapter = registry.get(definition.role);
    if (adapter) {
      const output = adapter({
        backendOrigin,
        cache,
        definition,
        placements: defPlacements,
        renditionsById,
      });
      if (output) {
        const list = adapterOutputs[definition.role] ?? [];
        list.push(output);
        adapterOutputs[definition.role] = list;
        if (output.itemPickups) itemPickups.push(...output.itemPickups);
        if (output.boostPickups) boostPickups.push(...output.boostPickups);
        if (output.playerVisualSet) playerVisualSet = output.playerVisualSet;
        if (output.customEvolutions) {
          customEvolutions.push(...output.customEvolutions);
        }
        if (output.customPassives) {
          customPassives.push(...output.customPassives);
        }
        if (output.customCompanionSpawns) {
          customCompanionSpawns.push(...output.customCompanionSpawns);
        }
        if (output.customEnemySpawns) {
          customEnemySpawns.push(...output.customEnemySpawns);
        }
        if (output.customBossEncounters) {
          customBossEncounters.push(...output.customBossEncounters);
        }
        if (output.customTerrainLayers) {
          customTerrainLayers.push(...output.customTerrainLayers);
        }
        if (output.customProps) {
          customProps.push(...output.customProps);
        }
      }
    }
  }

  customTerrainLayers.sort((a, b) => a.layerOrder - b.layerOrder);

  return {
    abilityOverrides,
    activeReleaseId: manifest.releaseId,
    adapterOutputs,
    boostPickups,
    customBossEncounters,
    customCompanionSpawns,
    customEnemySpawns,
    customEvolutions,
    customPassives,
    customProps,
    customTerrainLayers,
    itemPickups,
    manifest,
    playerVisualSet,
    releaseId: manifest.releaseId,
    standaloneMedia,
    unlockedAbilities,
  };
}
