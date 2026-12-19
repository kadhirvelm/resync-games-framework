import { describe, expect, it } from "bun:test";
import {
  type AssetRenditionRecord,
  CONTENT_ROLE_KINDS,
  type ContentDefinitionRecord,
  type ContentReleaseManifest,
  THISTLE_BELL_RENDITION,
  THISTLE_BELL_SOURCE_ASSET,
  validateContentDefinition,
  validateReleaseManifest,
  WANDERERS_CONTENT_COMPATIBILITY_VERSION,
  WANDERERS_CONTENT_SCHEMA_VERSION,
} from "@resync-game-framework/api";
import {
  applyAbilityArtOverride,
  buildWanderersReleaseOverlay,
  ContentRoleAdapterRegistry,
  createRoleTemplateDefinition,
  parseArtistIntentToProposal,
} from "../logic/contentStudio";
import {
  castEquippedAbility,
  createInitialGameplayState,
  DEFAULT_PUNCH_ABILITY,
  type GameplayState,
  getEquippedAbilityInSlot,
  setEquippedAbilityAtSlot,
  stepGameplayLoop,
  withDefaultLoadout,
} from "../logic/gameplayLoop";
import { castLivePower } from "../logic/livePower";
import { createInitialPowerLabRuntime } from "../logic/powerLab/dispatcher";
import { executeRecipeCast } from "../logic/powerLab/simulationAdapter";
import {
  createInitialWandererState,
  DEFAULT_WANDERER_CONFIG,
} from "../logic/wandererSimulation";
import { generateSketchWorld } from "../logic/worldMap";
import {
  drawVisualSetSlot,
  type VisualMediaImageLike,
  VisualSetMediaCache,
} from "../views/canvas/visualSetResolver";

function buildReleaseFixture(options?: {
  rendition?: AssetRenditionRecord;
  releaseId?: string;
  releaseVersion?: number;
  previousReleaseId?: string | null;
}): {
  definition: ContentDefinitionRecord;
  manifest: ContentReleaseManifest;
  rendition: AssetRenditionRecord;
} {
  const rendition: AssetRenditionRecord = options?.rendition ?? {
    ...THISTLE_BELL_RENDITION,
    publicUrl: "https://localhost:8080/static/thistle-bell-v1.png",
  };

  const proposal = parseArtistIntentToProposal(
    "Thistle Bell — lob a seed that bursts into slowing vines; found near Ripple Pond",
    {
      id: "cnt-thistle-bell-gate",
      renditionId: rendition.id,
      sourceAssetId: THISTLE_BELL_SOURCE_ASSET.id,
    },
  );

  const definition: ContentDefinitionRecord = {
    ...proposal.definition,
    approvedBy: "gate-reviewer",
    status: "approved",
  };

  const manifest: ContentReleaseManifest = {
    compatibilityVersion: WANDERERS_CONTENT_COMPATIBILITY_VERSION,
    definitions: [definition],
    label: `Gate Release v${options?.releaseVersion ?? 1}`,
    placements: [proposal.placement],
    previousReleaseId: options?.previousReleaseId ?? null,
    publishedAt: "2026-01-15T12:00:00.000Z",
    releaseId: options?.releaseId ?? "rel-gate-v1",
    releaseVersion: options?.releaseVersion ?? 1,
    renditions: [rendition],
    schemaVersion: WANDERERS_CONTENT_SCHEMA_VERSION,
    sourceAssets: [THISTLE_BELL_SOURCE_ASSET],
  };

  return { definition, manifest, rendition };
}

function createMockCanvasContext(): CanvasRenderingContext2D {
  return {
    drawImage: () => {},
    globalAlpha: 1,
    restore: () => {},
    rotate: () => {},
    save: () => {},
    scale: () => {},
    translate: () => {},
  } as unknown as CanvasRenderingContext2D;
}

describe("Wanderers Content Pipeline — First-Gate E2E", () => {
  it("preserves built-ins identically when releaseOverlay is omitted or null", () => {
    const defaultState = createInitialGameplayState();
    const nullOverlayState = createInitialGameplayState(
      DEFAULT_WANDERER_CONFIG,
      1,
      null,
    );

    expect(buildWanderersReleaseOverlay(null)).toBeNull();
    expect(buildWanderersReleaseOverlay(undefined)).toBeNull();
    expect(nullOverlayState.itemPickups.length).toBe(
      defaultState.itemPickups.length,
    );
    expect(nullOverlayState.boostPickups.length).toBe(
      defaultState.boostPickups.length,
    );
    expect(nullOverlayState.enemies.length).toBe(defaultState.enemies.length);
    expect(nullOverlayState.equippedAbilities).toEqual([]);
    expect(nullOverlayState.stats).toEqual(defaultState.stats);
  });

  it("provides valid deterministic templates for all 11 ContentRoleKinds", () => {
    expect(CONTENT_ROLE_KINDS.length).toBe(11);
    for (const role of CONTENT_ROLE_KINDS) {
      const def = createRoleTemplateDefinition(role, {
        name: `Sample ${role}`,
        renditionId: `rnd-sample-${role}`,
        sourceAssetId: THISTLE_BELL_SOURCE_ASSET.id,
      });
      const validation = validateContentDefinition(def);
      expect(validation.valid).toBe(true);
      expect(JSON.stringify(def)).not.toContain("data:image");
      expect(JSON.stringify(def)).not.toContain("base64");
    }
  });

  it("parses artist intent deterministically, uses real catalog IDs, flags unsupported requests, and respects lockedFields", () => {
    const proposal = parseArtistIntentToProposal(
      "Thistle Bell — lob a seed that bursts into slowing vines; found near Ripple Pond",
      {
        renditionId: THISTLE_BELL_RENDITION.id,
        sourceAssetId: THISTLE_BELL_SOURCE_ASSET.id,
      },
    );

    expect(proposal.definition.name).toBe("Thistle Bell");
    expect(proposal.definition.role).toBe("ability");
    expect(proposal.placement.regionId).toBe("ripple-pond");
    expect(proposal.balanceSummary.metrics.powerScore).toBeGreaterThan(0);
    expect(validateContentDefinition(proposal.definition).valid).toBe(true);

    const mechanics = proposal.definition.mechanics;
    expect(mechanics.role).toBe("ability");
    if (mechanics.role === "ability") {
      const featureIds = mechanics.recipe.nodes.map((n) => n.featureId);
      expect(featureIds).toContain("ranged-weapon:arcane-bolt");
      expect(featureIds).toContain("ranged-preset:splitShards");
      expect(featureIds).toContain("status:chill");
      expect(featureIds).toContain("status:root");
    }

    // Never leaks base64 data URLs
    const serialized = JSON.stringify(proposal);
    expect(serialized).not.toContain("data:");

    // Flags unsupported requests explicitly
    const risky = parseArtistIntentToProposal(
      "Dragon Bell — shoot bolts with voiced cutscene and real money auction house",
    );
    expect(risky.unsupportedRequests.length).toBeGreaterThanOrEqual(2);
    expect(risky.missingInputs.length).toBeGreaterThanOrEqual(1);

    // Respects lockedFields on regeneration
    const lockedPrev = {
      ...proposal.definition,
      mechanics:
        proposal.definition.mechanics.role === "ability"
          ? {
              ...proposal.definition.mechanics,
              cooldownSeconds: 9.5,
              manaCost: 42,
              recipe: {
                ...proposal.definition.mechanics.recipe,
                costs: {
                  ...proposal.definition.mechanics.recipe.costs,
                  cooldownSeconds: 9.5,
                  manaCost: 42,
                },
              },
            }
          : proposal.definition.mechanics,
      name: "Artist Locked Name",
    };
    const regenerated = parseArtistIntentToProposal(
      "Completely Different Name — shoot fire arrows near Sunlit Meadow",
      {
        lockedFields: ["name", "manaCost", "cooldownSeconds", "regionId"],
        previousDraft: lockedPrev,
        previousPlacement: proposal.placement,
      },
    );
    expect(regenerated.definition.name).toBe("Artist Locked Name");
    expect(regenerated.placement.regionId).toBe("ripple-pond");
    expect(regenerated.lockedFieldsApplied).toContain("name");
    expect(regenerated.lockedFieldsApplied).toContain("manaCost");
    expect(regenerated.lockedFieldsApplied).toContain("cooldownSeconds");
    expect(regenerated.lockedFieldsApplied).toContain("regionId");
    if (regenerated.definition.mechanics.role === "ability") {
      expect(regenerated.definition.mechanics.manaCost).toBe(42);
      expect(regenerated.definition.mechanics.cooldownSeconds).toBe(9.5);
    }
  });

  it("runs the full First-Gate loop: pedestal pickup once -> unlock/equip -> cast spends mana once, enforces cooldown, matches sandbox damage, and attaches visualSet", () => {
    const cache = new VisualSetMediaCache({
      createImage: (): VisualMediaImageLike => ({
        crossOrigin: null,
        naturalHeight: 0,
        naturalWidth: 0,
        onerror: null,
        onload: null,
        src: "",
      }),
    });
    const { definition, manifest } = buildReleaseFixture();
    expect(validateReleaseManifest(manifest).valid).toBe(true);

    const overlay = buildWanderersReleaseOverlay(manifest, { cache });
    expect(overlay).not.toBeNull();
    expect(overlay?.itemPickups?.length).toBe(1);
    expect(cache.resolveRenditionUrl(THISTLE_BELL_RENDITION.id)).toBe(
      "https://localhost:8080/static/thistle-bell-v1.png",
    );

    const initialWorld = withDefaultLoadout(
      createInitialGameplayState(DEFAULT_WANDERER_CONFIG, 1, overlay),
    );
    const pedestal = initialWorld.itemPickups.find(
      (p) => p.contentDefId === definition.id,
    );
    expect(pedestal).toBeDefined();
    if (!pedestal) throw new Error("Expected Ripple Pond pedestal");
    expect(initialWorld.equippedAbilities.length).toBe(1);
    expect(getEquippedAbilityInSlot(initialWorld, 0)?.id).toBe(
      DEFAULT_PUNCH_ABILITY.id,
    );

    // Walk onto Ripple Pond pedestal: collected ONCE, unlocks & equips Thistle Bell in slot 1
    const pickupStep = stepGameplayLoop(
      initialWorld,
      pedestal.point,
      false,
      0.016,
      (p) => p,
      () => 0.5,
    );
    expect(pickupStep.events).toContain("pickup");
    expect(
      pickupStep.gameplay.itemPickups.some(
        (p) => p.contentDefId === definition.id,
      ),
    ).toBe(false);
    const equipped = getEquippedAbilityInSlot(pickupStep.gameplay, 1);
    expect(equipped).toBeDefined();
    if (!equipped?.powerRecipe) {
      throw new Error("Expected equipped ability with powerRecipe");
    }
    expect(equipped.id).toBe(definition.id);
    expect(equipped.visualSet?.id).toBe(definition.visualSet.id);
    expect(equipped.iconUrl).toBe(
      "https://localhost:8080/static/thistle-bell-v1.png",
    );
    // Built-in Punch remains untouched on slot 0
    expect(getEquippedAbilityInSlot(pickupStep.gameplay, 0)?.id).toBe(
      DEFAULT_PUNCH_ABILITY.id,
    );
    // Pure ability pedestal does not inflate player stats
    expect(pickupStep.gameplay.stats).toEqual(initialWorld.stats);

    // Walking over the exact same spot again does NOT duplicate pickup
    const secondWalk = stepGameplayLoop(
      pickupStep.gameplay,
      pedestal.point,
      false,
      0.016,
      (p) => p,
      () => 0.5,
    );
    expect(secondWalk.events).not.toContain("pickup");

    // Place a target dummy straight ahead at (4.5, 0) in both live world and sandbox preview
    const templateEnemy = pickupStep.gameplay.enemies[0];
    if (!templateEnemy) throw new Error("Expected template enemy");
    const targetEnemy = {
      ...templateEnemy,
      health: 200,
      homePoint: { x: 4.5, y: 0 },
      id: "gate-target",
      isAlpha: false,
      isBoss: false,
      maxHealth: 200,
      position: { x: 4.5, y: 0 },
      velocity: { x: 0, y: 0 },
    };

    const liveState = {
      ...pickupStep.gameplay,
      enemies: [targetEnemy],
    };

    // Cast 1: spends mana once, spawns projectile carrying artist visualSet
    const cast1 = castEquippedAbility(
      liveState,
      1,
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      100,
      (p) => p,
      () => 0.5,
    );
    expect(cast1.manaSpent).toBe(equipped.manaCost);
    expect(cast1.gameplay.playerProjectiles.length).toBeGreaterThanOrEqual(1);
    expect(cast1.gameplay.playerProjectiles[0]?.visualSet?.id).toBe(
      definition.visualSet.id,
    );
    expect(cast1.gameplay.abilityCooldowns[definition.id]).toBe(
      equipped.cooldownSeconds,
    );

    // Cast 2 immediately while on cooldown: rejected, spends 0 mana
    const cast2 = castEquippedAbility(
      cast1.gameplay,
      1,
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      100,
      (p) => p,
      () => 0.5,
    );
    expect(cast2.manaSpent).toBe(0);
    expect(cast2.events).toEqual([]);

    // Step live projectile until impact and record damage
    let liveSim = cast1.gameplay;
    for (let i = 0; i < 40; i += 1) {
      liveSim = stepGameplayLoop(
        liveSim,
        { x: 0, y: 0 },
        false,
        1 / 30,
        (p) => p,
        () => 0.5,
      ).gameplay;
    }
    const liveDamage = 200 - (liveSim.enemies[0]?.health ?? 0);
    expect(liveDamage).toBeGreaterThan(0);

    // Compare against isolated sandbox preview execution using executeRecipeCast
    const sandboxBase = {
      ...createInitialGameplayState(DEFAULT_WANDERER_CONFIG),
      enemies: [{ ...targetEnemy }],
      powerLab: createInitialPowerLabRuntime(),
    };
    const sandboxCast = executeRecipeCast(
      sandboxBase,
      sandboxBase.powerLab,
      equipped.powerRecipe,
      "sandbox-player",
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      0,
      (p) => p,
      () => 0.5,
      undefined,
      { visualSet: equipped.visualSet },
    );
    expect(sandboxCast.gameplay.playerProjectiles[0]?.visualSet?.id).toBe(
      definition.visualSet.id,
    );
    let sandboxSim: GameplayState = {
      ...sandboxCast.gameplay,
      powerLab: sandboxCast.runtime,
    };
    for (let i = 0; i < 40; i += 1) {
      sandboxSim = stepGameplayLoop(
        sandboxSim,
        { x: 0, y: 0 },
        false,
        1 / 30,
        (p) => p,
        () => 0.5,
      ).gameplay;
    }
    const sandboxDamage = 200 - (sandboxSim.enemies[0]?.health ?? 0);
    expect(liveDamage).toBe(sandboxDamage);

    // Verify castLivePower forwards visualSet for both slot 1 and slot 3
    const world = generateSketchWorld();
    const actor = createInitialWandererState(world.bounds);
    const livePowerSlot1 = castLivePower(
      liveState,
      actor,
      1,
      { x: 1, y: 0 },
      world,
    );
    expect(livePowerSlot1.gameplay.playerProjectiles[0]?.visualSet?.id).toBe(
      definition.visualSet.id,
    );
    const slot3State = setEquippedAbilityAtSlot(liveState, 3, equipped);
    const livePowerSlot3 = castLivePower(
      slot3State,
      actor,
      3,
      { x: 1, y: 0 },
      world,
    );
    expect(livePowerSlot3.gameplay.playerProjectiles[0]?.visualSet?.id).toBe(
      definition.visualSet.id,
    );
  });

  it("replaces art without changing mechanics and restores prior rendition on rollback", () => {
    const v1 = buildReleaseFixture({ releaseId: "rel-v1", releaseVersion: 1 });
    const v2Rendition: AssetRenditionRecord = {
      ...THISTLE_BELL_RENDITION,
      id: "rnd-thistle-bell-cutout-002",
      publicUrl: "https://localhost:8080/static/thistle-bell-v2.png",
      revision: 2,
      storageKey: "wanderers/renditions/thistle-bell/cutout-v2.png",
    };
    const v2 = buildReleaseFixture({
      previousReleaseId: v1.manifest.releaseId,
      releaseId: "rel-v2",
      releaseVersion: 2,
      rendition: v2Rendition,
    });

    const overlayV1 = buildWanderersReleaseOverlay(v1.manifest);
    const overlayV2 = buildWanderersReleaseOverlay(v2.manifest);
    const abilityV1 = overlayV1?.unlockedAbilities[0];
    const abilityV2 = overlayV2?.unlockedAbilities[0];
    if (!abilityV1 || !abilityV2) {
      throw new Error("Expected hydrated v1 and v2 abilities");
    }

    // Art changed...
    expect(abilityV1.visualSet?.slots[0]?.renditionId).toBe(v1.rendition.id);
    expect(abilityV2.visualSet?.slots[0]?.renditionId).toBe(v2Rendition.id);
    expect(abilityV2.iconUrl).toBe(
      "https://localhost:8080/static/thistle-bell-v2.png",
    );

    // ...mechanics are 100% identical!
    expect(abilityV2.manaCost).toBe(abilityV1.manaCost);
    expect(abilityV2.cooldownSeconds).toBe(abilityV1.cooldownSeconds);
    expect(abilityV2.powerRecipe?.nodes).toEqual(abilityV1.powerRecipe?.nodes);

    // Art-only override preserves mechanics verbatim
    const overridden = applyAbilityArtOverride(abilityV1, {
      iconUrl: abilityV2.iconUrl,
      visualSet: abilityV2.visualSet,
    });
    expect(overridden.manaCost).toBe(abilityV1.manaCost);
    expect(overridden.cooldownSeconds).toBe(abilityV1.cooldownSeconds);
    expect(overridden.visualSet?.slots[0]?.renditionId).toBe(v2Rendition.id);

    // Simulate rollback to v1 manifest -> restores prior rendition & iconUrl
    const rolledBackOverlay = buildWanderersReleaseOverlay(v1.manifest);
    expect(
      rolledBackOverlay?.unlockedAbilities[0]?.visualSet?.slots[0]?.renditionId,
    ).toBe(v1.rendition.id);
    expect(rolledBackOverlay?.unlockedAbilities[0]?.iconUrl).toBe(
      "https://localhost:8080/static/thistle-bell-v1.png",
    );
  });

  it("returns false from drawVisualSetSlot when media is missing/unloaded so procedural fallback runs", () => {
    const emptyCache = new VisualSetMediaCache({
      createImage: () => null as unknown as VisualMediaImageLike,
    });
    const { definition } = buildReleaseFixture();
    const ctx = createMockCanvasContext();

    const drew = drawVisualSetSlot(ctx, definition.visualSet, "flight", {
      cache: emptyCache,
      ppu: 40,
      screenX: 100,
      screenY: 100,
    });
    expect(drew).toBe(false);
  });

  it("supports extensible role adapters (Lanes F/G/H), standalone-media, and reskin overrides", () => {
    const registry = new ContentRoleAdapterRegistry();
    let adapterCalled = false;
    registry.register("prop", ({ definition }) => {
      adapterCalled = true;
      return { metadata: { hydratedPropId: definition.id } };
    });

    const propDef = createRoleTemplateDefinition("prop", {
      name: "Pond Lantern",
      renditionId: THISTLE_BELL_RENDITION.id,
      sourceAssetId: THISTLE_BELL_SOURCE_ASSET.id,
    });
    propDef.status = "published";

    const mediaDef = createRoleTemplateDefinition("standalone-media", {
      name: "Ripple Pond Lore Card",
      renditionId: THISTLE_BELL_RENDITION.id,
      sourceAssetId: THISTLE_BELL_SOURCE_ASSET.id,
    });
    mediaDef.status = "published";

    const base = buildReleaseFixture();
    const reskinDef: ContentDefinitionRecord = {
      ...base.definition,
      id: "cnt-punch-reskin",
      mechanics: {
        ...base.definition.mechanics,
        mode: "reskin",
        role: "ability",
        targetId: DEFAULT_PUNCH_ABILITY.id,
      } as ContentDefinitionRecord["mechanics"],
      status: "published",
    };

    const manifest: ContentReleaseManifest = {
      ...base.manifest,
      definitions: [propDef, mediaDef, reskinDef],
      placements: [],
    };

    const overlay = buildWanderersReleaseOverlay(manifest, {
      adapterRegistry: registry,
    });
    if (!overlay) throw new Error("Expected hydrated overlay");
    expect(adapterCalled).toBe(true);
    expect(overlay.adapterOutputs.prop?.[0]?.metadata).toEqual({
      hydratedPropId: propDef.id,
    });
    expect(overlay.standaloneMedia.length).toBe(1);
    expect(overlay.standaloneMedia[0]?.name).toBe("Ripple Pond Lore Card");
    expect(
      overlay.abilityOverrides?.[DEFAULT_PUNCH_ABILITY.id]?.contentDefId,
    ).toBe("cnt-punch-reskin");
  });
});
