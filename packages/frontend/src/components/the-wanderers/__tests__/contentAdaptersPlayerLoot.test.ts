import { describe, expect, it } from "bun:test";
import {
  type AssetRenditionRecord,
  type ContentDefinitionRecord,
  type ContentPlacementRecord,
  type ContentReleaseManifest,
  type PassiveMechanicsPayload,
  POWER_RECIPE_SCHEMA_VERSION,
  THISTLE_BELL_RENDITION,
  THISTLE_BELL_SOURCE_ASSET,
  WANDERERS_CONTENT_COMPATIBILITY_VERSION,
  WANDERERS_CONTENT_SCHEMA_VERSION,
} from "@resync-game-framework/api";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  buildDefaultVisualSetForRole,
  buildWanderersReleaseOverlay,
  createRoleTemplateDefinition,
  getDefaultRoleAdapterRegistry,
} from "../logic/contentStudio";
import {
  addCompanionModifiers,
  createInitialGameplayState,
  grantCustomPassive,
  selectCustomEvolutionChoice,
  selectEvolutionChoice,
  spawnDebugEnemy,
  stepGameplayLoop,
  summonCustomCompanion,
} from "../logic/gameplayLoop";
import {
  createInitialWandererState,
  DEFAULT_WANDERER_CONFIG,
} from "../logic/wandererSimulation";
import { CharacterSheetModal } from "../views/CharacterSheetModal";
import type { WandererHudSnapshot } from "../views/GridPlaneCanvas";

function makeRendition(id: string, publicUrl: string): AssetRenditionRecord {
  return {
    ...THISTLE_BELL_RENDITION,
    id,
    publicUrl,
    storageKey: `wanderers/test/${id}.png`,
  };
}

function makePlacement(
  id: string,
  def: ContentDefinitionRecord,
  x: number,
  y: number,
): ContentPlacementRecord {
  return {
    compatibilityVersion: WANDERERS_CONTENT_COMPATIBILITY_VERSION,
    contentId: def.id,
    contentRevision: def.revision,
    createdAt: "2026-01-15T12:00:00.000Z",
    enabled: true,
    id,
    position: { x, y },
    regionId: "origin-clearing",
    revision: 1,
    scale: 1,
    schemaVersion: WANDERERS_CONTENT_SCHEMA_VERSION,
    updatedAt: "2026-01-15T12:00:00.000Z",
  };
}

function makeManifest(
  releaseId: string,
  definitions: ContentDefinitionRecord[],
  placements: ContentPlacementRecord[],
  renditions: AssetRenditionRecord[],
): ContentReleaseManifest {
  return {
    compatibilityVersion: WANDERERS_CONTENT_COMPATIBILITY_VERSION,
    definitions,
    label: `Lane F Release ${releaseId}`,
    placements,
    previousReleaseId: null,
    publishedAt: "2026-01-15T12:00:00.000Z",
    releaseId,
    releaseVersion: 1,
    renditions,
    schemaVersion: WANDERERS_CONTENT_SCHEMA_VERSION,
    sourceAssets: [THISTLE_BELL_SOURCE_ASSET],
  };
}

function stepAt(
  gameplay: ReturnType<typeof createInitialGameplayState>,
  pos: { x: number; y: number },
  totalSeconds: number,
) {
  let current = gameplay;
  let last = stepGameplayLoop(
    current,
    pos,
    false,
    Math.min(0.05, totalSeconds),
    (p) => p,
    () => 0.99,
  );
  current = last.gameplay;
  let remaining = Math.max(0, totalSeconds - Math.min(0.05, totalSeconds));
  while (remaining > 1e-6) {
    const dt = Math.min(0.05, remaining);
    last = stepGameplayLoop(
      current,
      pos,
      false,
      dt,
      (p) => p,
      () => 0.99,
    );
    current = last.gameplay;
    remaining -= dt;
  }
  return last;
}

describe("Lane F — Player Skin, Evolution, Passive, Item & Companion Adapters", () => {
  it("registers all 5 Lane F role adapters in the default registry", () => {
    const registry = getDefaultRoleAdapterRegistry();
    expect(registry.has("player-skin")).toBe(true);
    expect(registry.has("evolution")).toBe(true);
    expect(registry.has("passive")).toBe(true);
    expect(registry.has("item")).toBe(true);
    expect(registry.has("companion")).toBe(true);
  });

  it("preserves 100% backward compatibility when releaseOverlay is omitted or null", () => {
    const omitted = createInitialGameplayState();
    const withNull = createInitialGameplayState(
      DEFAULT_WANDERER_CONFIG,
      1,
      null,
    );

    expect(withNull.playerVisualSet).toBeUndefined();
    expect(omitted.playerVisualSet).toBeUndefined();
    expect(withNull.itemPickups.length).toBe(omitted.itemPickups.length);
    expect(withNull.boostPickups.length).toBe(omitted.boostPickups.length);
    expect(withNull.customEvolutions).toEqual([]);
    expect(withNull.customPassives).toEqual([]);
    expect(withNull.customCompanionSpawns).toEqual([]);
    expect(withNull.stats).toEqual(omitted.stats);
  });

  it("hydrates player-skin as strictly art-only with zero stat mutation", () => {
    const rnd = makeRendition(
      "rnd-skin-emerald",
      "https://localhost:8080/static/emerald-cloak.png",
    );
    const skinDef = {
      ...createRoleTemplateDefinition("player-skin", {
        id: "cnt-skin-emerald",
        name: "Emerald Cloak",
        renditionId: rnd.id,
        sourceAssetId: THISTLE_BELL_SOURCE_ASSET.id,
      }),
      approvedBy: "reviewer",
      status: "approved" as const,
    };

    const overlay = buildWanderersReleaseOverlay(
      makeManifest("rel-skin", [skinDef], [], [rnd]),
    );
    expect(overlay).not.toBeNull();
    expect(overlay?.playerVisualSet?.id).toBe(skinDef.visualSet.id);

    const baseline = createInitialGameplayState();
    const skinned = createInitialGameplayState(
      DEFAULT_WANDERER_CONFIG,
      1,
      overlay,
    );

    expect(skinned.playerVisualSet?.slots[0]?.renditionId).toBe(rnd.id);
    expect(skinned.stats.maxHealth).toBe(baseline.stats.maxHealth);
    expect(skinned.stats.attackDamage).toBe(baseline.stats.attackDamage);
    expect(skinned.stats.defense).toBe(baseline.stats.defense);
    expect(skinned.stats.moveSpeed).toBe(baseline.stats.moveSpeed);
  });

  it("registers custom evolution choices respecting unlock level, branch lock, and reset", () => {
    const rnd = makeRendition(
      "rnd-evo-solar",
      "https://localhost:8080/static/solar-titan.png",
    );
    const baseDef = createRoleTemplateDefinition("evolution", {
      id: "cnt-evo-solar",
      name: "Solar Titan",
      renditionId: rnd.id,
      sourceAssetId: THISTLE_BELL_SOURCE_ASSET.id,
    });
    const evoDef: ContentDefinitionRecord = {
      ...baseDef,
      approvedBy: "reviewer",
      mechanics: {
        displayTags: ["Solar", "Heavy"],
        role: "evolution",
        statMultipliers: { attack: 1.5, defense: 1.25, maxHealth: 1.3 },
        targetId: "ember",
        tier: 2,
        unlockRequirement: "Level 2",
      },
      status: "approved",
    };
    const placement = makePlacement("plc-evo-solar", evoDef, 1.0, 0.0);
    const overlay = buildWanderersReleaseOverlay(
      makeManifest("rel-evo", [evoDef], [placement], [rnd]),
    );
    expect(overlay?.customEvolutions?.length).toBe(1);
    expect(overlay?.customEvolutions?.[0]?.parentBranch).toBe("ember");
    expect(overlay?.customEvolutions?.[0]?.unlockLevel).toBe(2);
    expect(overlay?.customEvolutions?.[0]?.affinityLabel).toBe("Solar");
    expect(overlay?.customEvolutions?.[0]?.visualSet.id).toBe(
      evoDef.visualSet.id,
    );

    const baseState = createInitialGameplayState(
      DEFAULT_WANDERER_CONFIG,
      1,
      overlay,
    );
    const baseAtk = baseState.stats.attackDamage;

    // Unlock level gate: Level 1 cannot pick a Level 2 evolution.
    const blocked = selectCustomEvolutionChoice(baseState, evoDef.id);
    expect(blocked.gameplay.chosenCustomEvolutionId).toBeNull();
    expect(blocked.gameplay.stats.attackDamage).toBe(baseAtk);

    // At Level 2, choosing succeeds and boosts derived stats.
    const lv2 = { ...baseState, level: 2 };
    const chosen = selectCustomEvolutionChoice(lv2, evoDef.id, { x: 0, y: 0 });
    expect(chosen.gameplay.chosenCustomEvolutionId).toBe(evoDef.id);
    expect(chosen.gameplay.affinityPath).toBe("ember");
    expect(chosen.gameplay.stats.attackDamage).toBeGreaterThan(
      lv2.stats.attackDamage,
    );
    expect(chosen.gameplay.stats.maxHealth).toBeGreaterThan(
      lv2.stats.maxHealth,
    );
    expect(chosen.healAmount).toBeGreaterThan(0);

    // Branch lock: cannot re-choose custom or switch to built-in evolution.
    const rechooseCustom = selectCustomEvolutionChoice(
      chosen.gameplay,
      evoDef.id,
    );
    expect(rechooseCustom.gameplay.stats).toEqual(chosen.gameplay.stats);
    const rechooseBuiltin = selectEvolutionChoice(chosen.gameplay, "frost");
    expect(rechooseBuiltin.gameplay.affinityPath).toBe("ember");

    // Evolution boost shrine is also locked out when stepping over it.
    const afterWalk = stepAt(chosen.gameplay, { x: 1.0, y: 0.0 }, 0.05);
    expect(afterWalk.gameplay.pendingEvolutionChoice).toBe(false);

    // Clean reset on new run.
    const resetState = createInitialGameplayState(
      DEFAULT_WANDERER_CONFIG,
      1,
      overlay,
    );
    expect(resetState.chosenCustomEvolutionId).toBeNull();
    expect(resetState.affinityPath).toBeNull();
  });

  it("grants passives/auras via pickup, refreshes cleanly, expires with zero stat leak, and ignores reskin stat mutation", () => {
    const rnd = makeRendition(
      "rnd-passive-frost",
      "https://localhost:8080/static/frost-aura.png",
    );
    const passiveMechanics: PassiveMechanicsPayload = {
      displayTags: ["frost", "aura"],
      mode: "new",
      recipe: {
        activation: { mode: "triggered" },
        costs: { cooldownSeconds: 1, manaCost: 0, maxCharges: 1 },
        delivery: "aura",
        description: "Chills foes and grants temporary battle stats.",
        geometry: { count: 1, pattern: "ring", radius: 3, range: 3 },
        id: "rec-frost-aura",
        name: "Frost Aura",
        nodes: [
          {
            category: "status",
            duration: { kind: "seconds", seconds: 2.0 },
            featureId: "status:chill",
            nodeId: "n1",
            originMode: "caster",
            params: {
              attackBonus: 8,
              defenseBonus: 4,
              maxHealthBonus: 20,
              moveSpeedBonus: 0.75,
            },
            stackingMode: "refresh-duration",
            targetMode: "enemies-in-radius",
            timing: "on-periodic",
          },
        ],
        presentation: {
          accentColor: "#38bdf8",
          iconKey: rnd.id,
          stageCues: ["pulse"],
        },
        schemaVersion: POWER_RECIPE_SCHEMA_VERSION,
        source: "character-passive",
        tags: ["frost", "crit"],
        targeting: { maxRange: 3, mode: "self" },
      },
      role: "passive",
    };

    const passiveDef: ContentDefinitionRecord = {
      ...createRoleTemplateDefinition("passive", {
        id: "cnt-passive-frost",
        name: "Frost Aura",
        renditionId: rnd.id,
        sourceAssetId: THISTLE_BELL_SOURCE_ASSET.id,
      }),
      approvedBy: "reviewer",
      mechanics: passiveMechanics,
      status: "approved",
    };

    const reskinDef: ContentDefinitionRecord = {
      ...passiveDef,
      id: "cnt-passive-reskin",
      mechanics: {
        ...passiveMechanics,
        mode: "reskin",
        targetId: "cnt-passive-frost",
      },
      name: "Frost Aura Skin",
      slug: "frost-aura-skin",
    };

    const placement = makePlacement("plc-passive-1", passiveDef, 0.2, 0);
    const overlay = buildWanderersReleaseOverlay(
      makeManifest("rel-passive", [passiveDef, reskinDef], [placement], [rnd]),
    );
    expect(overlay?.customPassives?.length).toBe(2);

    const initial = createInitialGameplayState(
      DEFAULT_WANDERER_CONFIG,
      1,
      overlay,
    );
    const baselineStats = { ...initial.stats };

    // Reskin passive is strictly a no-op.
    const reskinGrant = overlay?.customPassives?.find(
      (entry) => entry.mode === "reskin",
    );
    expect(reskinGrant).toBeDefined();
    if (reskinGrant) {
      const afterReskin = grantCustomPassive(initial, reskinGrant);
      expect(afterReskin.stats).toEqual(baselineStats);
      expect(afterReskin.activeCustomPassives).toEqual([]);
    }

    // Collect the real passive pickup in-world.
    const picked = stepAt(initial, { x: 0.2, y: 0 }, 0.05);
    expect(picked.gameplay.activeCustomPassives?.length).toBe(1);
    expect(picked.gameplay.activeAuras.length).toBe(1);
    expect(picked.gameplay.passives.length).toBe(1);
    expect(picked.gameplay.stats.attackDamage).toBe(
      baselineStats.attackDamage + 8,
    );
    expect(picked.gameplay.stats.defense).toBe(baselineStats.defense + 4);
    expect(picked.gameplay.stats.maxHealth).toBe(baselineStats.maxHealth + 20);
    expect(picked.gameplay.stats.moveSpeed).toBeCloseTo(
      baselineStats.moveSpeed + 0.75,
      5,
    );

    // Re-grant refreshes timer cleanly without stacking beyond maxStacks=1.
    const newGrant = overlay?.customPassives?.find(
      (entry) => entry.mode === "new",
    );
    expect(newGrant).toBeDefined();
    const afterWait = stepAt(picked.gameplay, { x: 10, y: 10 }, 1.2);
    expect(
      afterWait.gameplay.activeCustomPassives?.[0]?.remainingSeconds,
    ).toBeCloseTo(0.8, 2);
    if (!newGrant) throw new Error("Expected new passive grant");
    const refreshed = grantCustomPassive(afterWait.gameplay, newGrant);
    expect(refreshed.activeCustomPassives?.[0]?.stacks).toBe(1);
    expect(refreshed.activeCustomPassives?.[0]?.remainingSeconds).toBeCloseTo(
      2.0,
      2,
    );
    expect(refreshed.passives.length).toBe(1);
    expect(refreshed.activeAuras.length).toBe(1);

    // Expire past 2.0s -> zero stat leak, aura & passive cleaned up.
    const expired = stepAt(refreshed, { x: 10, y: 10 }, 2.1);
    expect(expired.gameplay.activeCustomPassives).toEqual([]);
    expect(expired.gameplay.activeAuras).toEqual([]);
    expect(expired.gameplay.passives).toEqual([]);
    expect(expired.gameplay.stats.attackDamage).toBe(
      baselineStats.attackDamage,
    );
    expect(expired.gameplay.stats.defense).toBe(baselineStats.defense);
    expect(expired.gameplay.stats.maxHealth).toBe(baselineStats.maxHealth);
    expect(expired.gameplay.stats.moveSpeed).toBeCloseTo(
      baselineStats.moveSpeed,
      5,
    );
  });

  it("spawns real item pickups with visualSet & iconUrl, enforces stack caps, and renders >3 relics in CharacterSheetModal", () => {
    const rndRelic = makeRendition(
      "rnd-item-amber",
      "https://localhost:8080/static/amber-charm.png",
    );
    const unsafeRnd: AssetRenditionRecord = {
      ...makeRendition("rnd-item-unsafe", "data:image/png;base64,AAAA"),
      publicUrl: "data:image/png;base64,AAAA",
    };
    const itemDef: ContentDefinitionRecord = {
      ...createRoleTemplateDefinition("item", {
        id: "cnt-item-amber",
        name: "Amber Charm",
        renditionId: rndRelic.id,
        sourceAssetId: THISTLE_BELL_SOURCE_ASSET.id,
      }),
      approvedBy: "reviewer",
      mechanics: {
        displayTags: ["relic"],
        itemKind: "relic",
        maxStacks: 2,
        rarity: "epic",
        role: "item",
        statBonuses: { attack: 5, maxHealth: 15, moveSpeed: 0.2 },
      },
      status: "approved",
    };
    const unsafeItemDef: ContentDefinitionRecord = {
      ...itemDef,
      id: "cnt-item-unsafe",
      name: "Unsafe Icon Trinket",
      slug: "unsafe-icon-trinket",
      visualSet: buildDefaultVisualSetForRole("item", {
        name: "Unsafe Icon Trinket",
        renditionId: unsafeRnd.id,
      }),
    };

    const placements = [
      makePlacement("plc-amber-1", itemDef, 0.1, 0),
      makePlacement("plc-amber-2", itemDef, 2.0, 0),
      makePlacement("plc-amber-3", itemDef, 4.0, 0),
      makePlacement("plc-unsafe-1", unsafeItemDef, 6.0, 0),
    ];

    const overlay = buildWanderersReleaseOverlay(
      makeManifest("rel-items", [itemDef, unsafeItemDef], placements, [
        rndRelic,
        unsafeRnd,
      ]),
    );
    expect(overlay?.itemPickups?.length).toBe(4);
    expect(overlay?.itemPickups?.[0]?.iconUrl).toBe(rndRelic.publicUrl);
    expect(overlay?.itemPickups?.[0]?.visualSet?.id).toBe(itemDef.visualSet.id);
    // data: URLs are rejected safely by resolveMediaUrl.
    expect(overlay?.itemPickups?.[3]?.iconUrl).toBeUndefined();

    let state = createInitialGameplayState(DEFAULT_WANDERER_CONFIG, 1, overlay);
    const startAtk = state.stats.attackDamage;

    // Collect pickup 1 once (re-stepping same spot does not double-collect).
    state = stepAt(state, { x: 0.1, y: 0 }, 0.05).gameplay;
    state = stepAt(state, { x: 0.1, y: 0 }, 0.05).gameplay;
    expect(state.collectedItems.length).toBe(1);
    expect(state.collectedItems[0]?.iconUrl).toBe(rndRelic.publicUrl);
    expect(state.stats.attackDamage).toBe(startAtk + 5);

    // Collect pickup 2 -> reaches maxStacks=2.
    state = stepAt(state, { x: 2.0, y: 0 }, 0.05).gameplay;
    expect(state.collectedItems.length).toBe(2);
    expect(state.stats.attackDamage).toBe(startAtk + 10);

    // Collect pickup 3 -> blocked by maxStacks=2.
    state = stepAt(state, { x: 4.0, y: 0 }, 0.05).gameplay;
    expect(state.collectedItems.length).toBe(2);
    expect(state.stats.attackDamage).toBe(startAtk + 10);

    // Collect two more distinct relics -> total 4 (> hardcoded 3 REGION_ITEM_SPAWNS).
    state = stepAt(state, { x: 6.0, y: 0 }, 0.05).gameplay;
    state = stepAt(state, { x: 5.4, y: -2.4 }, 0.05).gameplay; // built-in rebar blade
    expect(state.collectedItems.length).toBe(4);

    // CharacterSheetModal renders all 4 collected items and safe custom iconUrl.
    const wanderer = createInitialWandererState(
      { maxX: 30, maxY: 30, minX: -30, minY: -30 },
      DEFAULT_WANDERER_CONFIG,
    );
    const hud: WandererHudSnapshot = {
      activity: "idle",
      affinityPath: null,
      allocatedStats: state.allocatedStats,
      attackDamage: state.stats.attackDamage,
      boss: null,
      burnDamagePerSecond: 0,
      canDodge: true,
      characterScale: state.stats.characterScale,
      collectedItems: state.collectedItems,
      defense: state.stats.defense,
      discoveredLoreIds: [],
      dodgeBuffered: false,
      dodgeCooldownRemaining: 0,
      dodgeReadyFlash: false,
      equippedAbilitySlots: [],
      exploredPercent: 10,
      facing: 1,
      frostBonusDamage: 0,
      health: wanderer.health,
      inkNovaDamage: state.stats.inkNovaDamage,
      leechHealPerHit: 0,
      level: state.level,
      levelUpCelebration: false,
      mana: wanderer.mana,
      manaRegenPerSecond: state.stats.manaRegenPerSecond,
      maxHealth: state.stats.maxHealth,
      maxMana: state.stats.maxMana,
      moveSpeed: state.stats.moveSpeed,
      novaCooldownRemaining: 0,
      pendingEvolutionChoice: false,
      playerHurtFlash: false,
      playerStatuses: [],
      position: { x: 0, y: 0 },
      regionName: "Origin Clearing",
      runStats: state.runStats,
      runStatus: "playing",
      target: { x: 0, y: 0 },
      toast: null,
      unlockedAbilities: [],
      unspentStatPoints: 0,
      visualStage: 1,
      xp: 0,
      xpToNextLevel: state.xpToNextLevel,
    };
    const markup = renderToStaticMarkup(
      createElement(CharacterSheetModal, {
        characterSrc: "/static/character.png",
        hud,
        onAllocateStat: () => {},
        onClose: () => {},
      }),
    );
    expect(markup).toContain("Relics 4/4");
    expect(markup).toContain("https://localhost:8080/static/amber-charm.png");
    expect(markup).not.toContain("data:image/png;base64,AAAA");
    expect(markup).toContain("Ribbed Steel Rod");
  });

  it("summons custom companions respecting slot caps, visualSet, combat attacks, and lifespan cleanup", () => {
    const rndComp = makeRendition(
      "rnd-comp-fox",
      "https://localhost:8080/static/ink-fox.png",
    );
    const compDef: ContentDefinitionRecord = {
      ...createRoleTemplateDefinition("companion", {
        id: "cnt-comp-fox",
        name: "Ink Fox",
        renditionId: rndComp.id,
        sourceAssetId: THISTLE_BELL_SOURCE_ASSET.id,
      }),
      approvedBy: "reviewer",
      mechanics: {
        attackRangeTiles: 2.0,
        displayTags: ["melee"],
        followDistanceTiles: 1.5,
        maxHealth: 80,
        moveSpeedTilesPerSec: 5.0,
        recipe: {
          activation: { mode: "triggered" },
          costs: { cooldownSeconds: 1, manaCost: 0, maxCharges: 1 },
          delivery: "companion",
          description: "Short-lived leaping fox ally.",
          geometry: { count: 1, pattern: "point", radius: 0.4, range: 2 },
          id: "rec-ink-fox",
          name: "Ink Fox",
          nodes: [
            {
              category: "companion",
              duration: { kind: "seconds", seconds: 1.5 },
              featureId: "companion-archetype:meadow-pup",
              nodeId: "n1",
              originMode: "caster",
              params: { attackDamage: 18 },
              targetMode: "nearest-enemy",
              timing: "on-cast",
            },
          ],
          presentation: {
            accentColor: "#f97316",
            iconKey: rndComp.id,
            stageCues: ["spawn"],
          },
          schemaVersion: POWER_RECIPE_SCHEMA_VERSION,
          source: "ability",
          tags: ["companion"],
          targeting: { maxRange: 6, mode: "self" },
        },
        role: "companion",
      },
      status: "approved",
    };

    const overlay = buildWanderersReleaseOverlay(
      makeManifest(
        "rel-comp",
        [compDef],
        [makePlacement("plc-fox", compDef, 1, 0)],
        [rndComp],
      ),
    );
    const spawn = overlay?.customCompanionSpawns?.[0];
    expect(spawn).toBeDefined();
    if (!spawn) throw new Error("Expected custom companion spawn");
    expect(spawn.attackDamage).toBe(18);
    expect(spawn.attackRange).toBe(2.0);
    expect(spawn.lifetimeSeconds).toBe(1.5);
    expect(spawn.visualSet.id).toBe(compDef.visualSet.id);

    let state = createInitialGameplayState(DEFAULT_WANDERER_CONFIG, 1, overlay);
    // Default cap is 1.
    state = summonCustomCompanion(state, spawn, { x: 0, y: 0 });
    expect(state.companions.length).toBe(1);
    expect(state.companions[0]?.visualSet?.id).toBe(compDef.visualSet.id);
    expect(state.companions[0]?.iconUrl).toBe(rndComp.publicUrl);
    expect(state.companions[0]?.remainingLifetimeSeconds).toBe(1.5);

    // Slot cap blocks summoning a second companion until capacity rises.
    const blocked = summonCustomCompanion(state, spawn, { x: 0, y: 0 });
    expect(blocked.companions.length).toBe(1);

    // Spawn an enemy right next to the companion and confirm it attacks.
    const compPos = state.companions[0]?.position ?? { x: 0, y: 0 };
    state = spawnDebugEnemy(state, "slime", {
      x: compPos.x + 1.0,
      y: compPos.y,
    });
    const enemyId = state.enemies[state.enemies.length - 1]?.id;
    const initialHp = state.enemies[state.enemies.length - 1]?.health ?? 0;

    state = stepAt(state, { x: 0, y: 0 }, 0.35).gameplay;
    const afterAttackHp =
      state.enemies.find((e) => e.id === enemyId)?.health ?? initialHp;
    expect(afterAttackHp).toBeLessThan(initialHp);

    // Advance past remaining lifespan -> companion expires and cleans up.
    state = stepAt(state, { x: 0, y: 0 }, 1.5).gameplay;
    expect(state.companions.length).toBe(0);

    // Increasing capacity lets a new summon succeed.
    state = addCompanionModifiers(state, [{ bonusSlots: 1, kind: "capacity" }]);
    state = summonCustomCompanion(state, spawn, { x: 0, y: 0 });
    state = summonCustomCompanion(state, spawn, { x: 0, y: 0 });
    expect(state.companions.length).toBe(2);
  });
});
