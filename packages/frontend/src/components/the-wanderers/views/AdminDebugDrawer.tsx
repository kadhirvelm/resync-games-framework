"use client";

import {
  Activity,
  ArrowLeft,
  Backpack,
  BookOpen,
  Boxes,
  ChevronRight,
  Crosshair,
  Flame,
  Footprints,
  Gem,
  Heart,
  ListTree,
  RotateCcw,
  Search,
  Shield,
  Shuffle,
  Sparkles,
  Swords,
  Users,
  Wrench,
  X,
  Zap,
} from "lucide-react";
import type { MutableRefObject } from "react";
import { useEffect, useMemo, useRef, useState } from "react";
import { getMovementIconSrc } from "../data/movementVisualSet";
import { type EnemyArchetype } from "../data/regionContent";
import { getWeaponIconSrc } from "../data/weaponVisualSet";
import {
  PASSIVE_TRIGGER_CATALOG,
  type PassiveTriggerId,
} from "../logic/abilities";
import { AURA_CATALOG, type AuraCatalogId } from "../logic/auras";
import {
  computeBuildBalanceSnapshot,
  scoreAbilityBudget,
  scoreItemBudget,
} from "../logic/balanceCalculator";
import { ALL_BEAM_PRESET_KEYS, BEAM_PRESET_LABELS } from "../logic/beamSkills";
import {
  COMPANION_RELATION_CATALOG,
  type CompanionRelationKind,
} from "../logic/companionRelations";
import {
  COMPANION_ARCHETYPES,
  type CompanionArchetypeId,
  PACK_FORMATION_CATALOG,
  type PackFormation,
} from "../logic/companions";
import {
  COOLDOWN_LOOP_CATALOG,
  type CooldownLoopId,
} from "../logic/cooldownLoops";
import { resolveEvolutionAbilityDescription } from "../logic/evolutionSkills";
import {
  DEFAULT_PUNCH_ABILITY,
  type GameplayAbilityUnlockPickup,
  type GameplayState,
  getEquippedAbilityInSlot,
  getEquippedMovementAbility,
  HOTBAR_SLOT_INDICES,
  HOTBAR_SLOT_LABELS,
  type HotbarSlotIndex,
  hasUnpickedEvolutionMilestone,
  setEquippedAbilityAtSlot,
  setEquippedMovementAbility,
} from "../logic/gameplayLoop";
import { addItemToBackpack, getBackpackState } from "../logic/inventory";
import { liveCollision } from "../logic/livePower";
import type { EnemyMarkKind } from "../logic/marks";
import { MELEE_BEHAVIOR_CATALOG } from "../logic/meleeBehaviors";
import {
  MELEE_WEAPON_CATALOG,
  MELEE_WEAPON_ORDER,
  type MeleeStatusEffectId,
} from "../logic/meleeSkills";
import { MOVEMENT_MECHANIC_CATALOG } from "../logic/movementMechanics";
import { PASSIVE_CATALOG, type PassiveCatalogId } from "../logic/passives";
import {
  type ArenaScenarioConfig,
  applyCompatibilityAutoFix,
  buildAbilityDefinitionFromRecipe,
  createDefaultPowerRegistry,
  createInitialPowerLabRuntime,
  DEFAULT_ARENA_SCENARIO_CONFIG,
  draftToPowerRecipe,
  executePowerCommand,
  type PowerRecipe,
  powerRecipeToDraft,
} from "../logic/powerLab";
import { createPowerLibraryStore } from "../logic/powerLibrary";
import { PROJECTILE_BEHAVIOR_CATALOG } from "../logic/projectileBehaviors";
import {
  RANGED_WEAPON_CATALOG,
  RANGED_WEAPON_ORDER,
} from "../logic/rangedProjectiles";
import { RESOURCE_MECHANIC_CATALOG } from "../logic/resourceMechanics";
import {
  ALL_COMBO_FIELD_ELEMENTS,
  ALL_COMPANION_RELATION_KEYS,
  ALL_MELEE_BEHAVIOR_KEYS,
  ALL_MOVEMENT_MECHANIC_KEYS,
  ALL_PROJECTILE_BEHAVIOR_KEYS,
  ALL_RESOURCE_MECHANIC_KEYS,
  ALL_SPATIAL_ENTITY_KEYS,
  abilityToSandboxDraft,
  type BurstZoneMode,
  buildCustomAbilityFromDraft,
  buildCustomItemFromDraft,
  buildSandboxSearchIndex,
  COMPANION_MOD_LABELS,
  type CompanionModPresetKey,
  createDefaultSandboxDraft,
  type DefenseMode,
  flightGroups,
  getSandboxDraftSummary,
  getStatusIdsByCategory,
  MELEE_PRESET_LABELS,
  type MeleePresetKey,
  RANGED_PRESET_LABELS,
  type RangedPresetKey,
  type SandboxAbilityFamily,
  type SandboxDraft,
  type SandboxRootKind,
  type SandboxSearchEntry,
  sandboxLocks,
  searchSandboxEntries,
  selectModifier,
  strikeGroups,
  toggleDraftKey,
} from "../logic/sandboxBuilder";
import { SPATIAL_ENTITY_CATALOG } from "../logic/spatialFields";
import {
  type ExtendedStatusCategory,
  type ExtendedStatusId,
  STATUS_CATALOG,
} from "../logic/statusReactions";
import type { WandererState } from "../logic/wandererSimulation";
import {
  MAX_WEAPON_GEM_SOCKETS,
  spawnWorldGemPickup,
  spawnWorldWeaponPickup,
  WEAPON_GEM_CATALOG,
} from "../logic/weaponGems";
import {
  spawnRandomLootBundle,
  spawnWorldLootPickup,
} from "../logic/wildsLoot";
import styles from "../TheWanderersExperience.module.scss";
import { useLabPlayback } from "./arenaInspector";
import { ArenaScenarioControls } from "./arenaInspector/ArenaScenarioControls";
import { ComboWeaponControls } from "./ComboWeaponControls";
import { FoundationsExplorer } from "./FoundationsExplorer";
import { PowerLabLootPanel } from "./PowerLabLootPanel";
import { PowerLabWeaponGemPanel } from "./PowerLabWeaponGemPanel";
import { PowerStudy } from "./PowerStudy";
import { addEffectNode, PowerRecipeEditorPanel } from "./powerEditor";

type DrawerStep =
  | "configure"
  | "foundations"
  | "loadout"
  | "loot-items"
  | "recipe-editor"
  | "weapons-gems";
const branches = [
  ["ranged", "Ranged", Zap, "Projectiles, flight & payloads"],
  ["melee", "Melee", Swords, "Weapon swings & follow-ups"],
  ["combo-weapon", "Combo weapon", Shuffle, "Random & chained weapon series"],
  ["beam", "Beam", Crosshair, "Piercing rays & lines"],
  ["burst-zone", "Area & marks", Flame, "Blasts, ground zones, marks"],
  ["movement", "Movement", Footprints, "Blinks, leaps, grapples, rewind"],
  ["construct", "Constructs", Boxes, "Turrets, wells, portals, walls"],
  ["defense", "Defense", Shield, "Shields, heals, parries"],
  ["aura-cast", "Cast aura", Sparkles, "Aura switched on by a cast"],
  ["companion-skill", "Pack skills", Users, "Summon, buff & ally bonds"],
] as const;

const HEADER_SUBTITLES: Record<DrawerStep, string> = {
  configure:
    "Build your character's active abilities and test them in the live preview.",
  foundations:
    "Every character mechanic, status reaction, and field combo in the engine.",
  loadout: "Character hotbar, balance snapshot, and reset.",
  "loot-items":
    "Spawn Wilds treasures, supplies, and consumables inside Haven Town or the Wilds.",
  "recipe-editor":
    "Advanced character power editor — full effect tree, parameters, and diagnostics.",
  "weapons-gems":
    "Summon base weapons (Melee, Ranged, Beam) and installable gems separately.",
};

/** One-line purpose shown under each Build page title. */
const BRANCH_DESCRIPTIONS: Record<string, string> = {
  aura: "An aura that stays on around the player. Activating applies it now.",
  "aura-cast": "An ability that switches on an aura for a short time.",
  beam: "Instant or continuous rays: ramp power/width, overflow bursts, cones, sweeping & static chains.",
  "burst-zone":
    "Instant blasts, lingering ground zones, or mark-and-detonate combos.",
  "combo-weapon":
    "One press fires the whole combo in your aim direction. Press Play to preview, then equip it to slot 1, 2 or 3.",
  companion: "Spawn an ally and set pack-wide upgrades or relation bonds.",
  "companion-skill":
    "An ability that summons an ally, buffs your pack, or links ally behaviors.",
  construct:
    "Place turrets, totems, wells, portals, walls, or elemental fields.",
  defense: "Defensive abilities that absorb, heal, reduce or reflect damage.",
  enemy: "Spawn enemies in front of you to test against.",
  item: "A pickup with flat stats plus optional effects. Drop it or equip it.",
  melee:
    "Close-range swings. Pick a weapon, strike pattern, behaviors and statuses.",
  movement:
    "Replace your Space dodge with a single mobility skill like Blink, Leap, Grapple, Phase, or Rewind.",
  ranged:
    "Projectiles. Pick a shot pattern, flight behaviors, and ordered impact statuses.",
};

const STATUS_OPTIONS: readonly MeleeStatusEffectId[] = [
  "burn",
  "chill",
  "bleed",
  "poison",
  "confusion",
  "stun",
];

const STATUS_HINTS: Record<MeleeStatusEffectId, string> = {
  bleed: "Repeated wound damage",
  burn: "Fire damage over time",
  chill: "Slows movement",
  confusion: "Builds up to Confused (wanders erratically)",
  poison: "Stacks up to 5× DoT & +20% DoT amp",
  stun: "Interrupts attacks",
};

const MARK_OPTIONS: readonly EnemyMarkKind[] = [
  "ink-mark",
  "ember-brand",
  "frost-rune",
  "bleed-mark",
  "wound",
];

const STATUS_CATEGORIES: ReadonlyArray<{
  id: ExtendedStatusCategory;
  label: string;
}> = [
  { id: "damage", label: "Damage" },
  { id: "control", label: "Control" },
  { id: "vulnerability", label: "Vulnerability" },
];

const STATUS_IDS_BY_CATEGORY: Record<
  ExtendedStatusCategory,
  readonly ExtendedStatusId[]
> = {
  control: getStatusIdsByCategory("control"),
  damage: getStatusIdsByCategory("damage"),
  vulnerability: getStatusIdsByCategory("vulnerability"),
};

/** Merges an optional legacy single status (`sharedStatus` / `zoneStatus`) into an ordered list. */
function mergeSelectedStatuses(
  ordered: readonly ExtendedStatusId[] | undefined,
  legacy: MeleeStatusEffectId | null | undefined,
): ExtendedStatusId[] {
  const base = ordered ? [...ordered] : [];
  if (legacy && !base.includes(legacy)) {
    return [legacy, ...base];
  }
  return base;
}

/**
 * Renders all 28 statuses together in one spot, grouped by Damage / Control /
 * Vulnerability with numbered selection-order prefixes and consistent spacing.
 * @param props - Current ordered status list, optional lock resolver, and toggle handler
 * @returns Unified grouped status grid
 */
function AllStatusesGrid({
  getLock,
  onToggle,
  selected,
}: {
  getLock?: (statusId: ExtendedStatusId) => string | undefined;
  onToggle: (statusId: ExtendedStatusId) => void;
  selected: readonly ExtendedStatusId[];
}) {
  return (
    <div className={styles.statusCategoryList}>
      {STATUS_CATEGORIES.map((category) => {
        const items = STATUS_IDS_BY_CATEGORY[category.id];
        if (items.length === 0) return null;
        return (
          <div className={styles.statusCategoryGroup} key={category.id}>
            <strong className={styles.statusCategoryLabel}>
              {category.label}
            </strong>
            <div className={styles.debugRowGroup}>
              {items.map((stKey) => {
                const orderIdx = selected.indexOf(stKey);
                const active = orderIdx >= 0;
                const meta = STATUS_CATALOG[stKey];
                return (
                  <button
                    aria-pressed={active}
                    className={styles.debugPillBtn}
                    data-hint={meta.hint}
                    {...lockProps(getLock?.(stKey))}
                    key={stKey}
                    onClick={() => onToggle(stKey)}
                    type="button"
                  >
                    {active ? `${orderIdx + 1}. ${meta.label}` : meta.label}
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}

const COMPANION_RANGED_INHERIT_KEYS = [
  "pierceTwo",
  "homing",
  "coneTriple",
  "chainLightning",
  "splitShards",
  "boomerang",
] as const;

/**
 * Renders the shared tactical pack formation selector (`flank`, `orbit`, `ring`, `vanguard`).
 * @param props - Active formation and selection callback
 * @returns Formation pill button group
 */
function PackFormationPicker({
  onSelect,
  selected,
}: {
  onSelect: (formation: PackFormation) => void;
  selected: PackFormation;
}) {
  return (
    <>
      <strong className={styles.debugSubhead}>Pack formation</strong>
      <div className={styles.debugRowGroup}>
        {(Object.keys(PACK_FORMATION_CATALOG) as PackFormation[]).map((fk) => (
          <button
            aria-pressed={selected === fk}
            className={styles.debugPillBtn}
            data-hint={PACK_FORMATION_CATALOG[fk].hint}
            key={fk}
            onClick={() => onSelect(fk)}
            type="button"
          >
            {PACK_FORMATION_CATALOG[fk].label}
          </button>
        ))}
      </div>
    </>
  );
}

/**
 * Renders ranged projectile modifier toggles inherited by ranged companions.
 * @param props - Active ranged modifier keys and toggle callback
 * @returns Ranged inheritance pill button group
 */
function CompanionRangedInheritancePicker({
  onToggle,
  selected,
}: {
  onToggle: (key: (typeof COMPANION_RANGED_INHERIT_KEYS)[number]) => void;
  selected: readonly string[];
}) {
  return (
    <>
      <strong className={styles.debugSubhead}>
        Ranged inheritance (projectile mods)
      </strong>
      <div className={styles.debugRowGroup}>
        {COMPANION_RANGED_INHERIT_KEYS.map((rk) => (
          <button
            aria-pressed={selected.includes(rk)}
            className={styles.debugPillBtn}
            data-hint={RANGED_PRESET_LABELS[rk].hint}
            key={rk}
            onClick={() => onToggle(rk)}
            type="button"
          >
            {RANGED_PRESET_LABELS[rk].label}
          </button>
        ))}
      </div>
    </>
  );
}

/**
 * Renders a collapsible multi-select grid for companion relationship bonds.
 * @param props - Selected relation keys and toggle callback
 * @returns Collapsible companion relation picker
 */
function CompanionRelationDetails({
  onToggle,
  selected,
}: {
  onToggle: (key: CompanionRelationKind) => void;
  selected: readonly CompanionRelationKind[];
}) {
  return (
    <>
      <strong className={styles.debugSubhead}>
        Companion relations ({ALL_COMPANION_RELATION_KEYS.length})
      </strong>
      <div className={styles.debugRowGroup}>
        {ALL_COMPANION_RELATION_KEYS.map((rKey) => {
          const meta = COMPANION_RELATION_CATALOG[rKey];
          const active = selected.includes(rKey);
          return (
            <button
              aria-pressed={active}
              className={styles.debugPillBtn}
              data-hint={meta.hint}
              key={rKey}
              onClick={() => onToggle(rKey)}
              type="button"
            >
              {meta.label}
            </button>
          );
        })}
      </div>
    </>
  );
}

/** Disabled cards keep their reason visible without relying on hover. */
function lockProps(reason?: string) {
  return reason
    ? {
        "aria-description": reason,
        "data-lock": reason,
        disabled: true,
        title: reason,
      }
    : {};
}

function formatNextEvolutionButtonLabel(level: number): string {
  if (level < 10) return "Level → 10";
  if (level < 20) return "Level → 20";
  return "Level → 30";
}

interface AdminDebugDrawerProps {
  world: import("../logic/worldMap").WorldMapData;
  previewOnly?: boolean;
  gameplayRef: MutableRefObject<GameplayState>;
  onClose: () => void;
  onLevelToNextEvolution?: () => void;
  onOpenEvolution?: () => void;
  onOpenPack?: () => void;
  onOpenWeaponForge?: () => void;
  onSyncNow: () => void;
  stateRef: MutableRefObject<WandererState>;
  zone?: "home" | "wilds";
}

/**
 * Tree-navigable Admin Sandbox & Thing Summoner (`\`` key).
 * Walk down a clear category tree (Active Ability -> Ranged / Melee / Zone /
 * Defense / Aura / Companion, Item/Relic, Companion, Aura, or Enemy), toggle
 * attributes, search any foundation by keyword, and drop/equip/summon it live
 * using default basic assets.
 * @param props - Live simulation refs and close/sync callbacks
 * @returns Modal power builder
 */
export function AdminDebugDrawer({
  previewOnly = false,
  world,
  gameplayRef,
  onClose,
  onLevelToNextEvolution,
  onOpenEvolution,
  onOpenPack,
  onOpenWeaponForge,
  onSyncNow,
  stateRef,
  zone = "wilds",
}: AdminDebugDrawerProps) {
  const [step, setStep] = useState<DrawerStep>("configure");
  const [draft, setDraft] = useState<SandboxDraft>(() =>
    createDefaultSandboxDraft(),
  );
  const [customRecipe, setCustomRecipe] = useState<PowerRecipe | null>(null);
  const [focusedFeatureId, setFocusedFeatureId] = useState<string | null>(null);
  const [editingSlot, setEditingSlot] = useState<
    HotbarSlotIndex | "movement" | null
  >(null);
  const [arenaScenario, setArenaScenario] = useState<ArenaScenarioConfig>(
    DEFAULT_ARENA_SCENARIO_CONFIG,
  );

  const [searchQuery, setSearchQuery] = useState("");
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [library] = useState(() => createPowerLibraryStore());
  const [subtree, setSubtree] = useState<PowerRecipe | null>(null);
  const builderRecipe = useMemo(
    () => draftToPowerRecipe(draft, "active-draft"),
    [draft],
  );
  const [, setVersion] = useState(0);

  const activeRecipe =
    step === "configure" ? builderRecipe : (customRecipe ?? builderRecipe);
  const previewRecipe = subtree ?? activeRecipe;
  const lab = useLabPlayback(previewRecipe, arenaScenario);
  const showPreview = step === "configure" || step === "recipe-editor";
  const searchIndex = useMemo(() => buildSandboxSearchIndex(), []);
  const searchResults = useMemo(
    () =>
      searchSandboxEntries(searchIndex, searchQuery).filter(
        (entry) => entry.root === "ability",
      ),
    [searchIndex, searchQuery],
  );

  const mutate = (
    updater: (g: GameplayState) => GameplayState,
    feedback?: string,
  ) => {
    if (previewOnly) return;
    gameplayRef.current = updater(gameplayRef.current);
    if (feedback) {
      setStatusNote(feedback);
    }
    setVersion((v) => v + 1);
    onSyncNow();
  };

  /** Update the draft without changing the run. */
  const patchDraft = (patch: Partial<SandboxDraft>) => {
    setStatusNote(null);
    setSubtree(null);
    setDraft((prev) => ({ ...prev, ...patch }));
  };

  /** Preserve the full authored tree separately from the basic builder. */
  const handleRecipeChange = (next: PowerRecipe) => {
    if (!customRecipe) library.setActiveDraft(activeRecipe, "Before editing");
    const result = library.setActiveDraft(next);
    setStatusNote(
      result.ok ? null : `Cannot persist draft: ${result.errors.join(" ")}`,
    );
    setFocusedFeatureId(null);
    setSubtree(null);
    setCustomRecipe(next);
  };

  const handleEquipActiveRecipe = (slotIndex: HotbarSlotIndex) => {
    const ab = buildAbilityDefinitionFromRecipe(activeRecipe);
    setEditingSlot(slotIndex);
    mutate(
      (g) => setEquippedAbilityAtSlot(g, slotIndex, ab),
      `Saved ${ab.name} to [${HOTBAR_SLOT_LABELS[slotIndex]}]`,
    );
  };

  const handleEquipActiveMovement = () => {
    const movementCount = activeRecipe.nodes.filter((n) =>
      n.featureId.startsWith("movement:"),
    ).length;
    if (movementCount > 1) {
      setStatusNote(
        "Cannot equip: only one movement mechanic is allowed at a time.",
      );
      return;
    }
    const ab = buildAbilityDefinitionFromRecipe(activeRecipe);
    setEditingSlot("movement");
    mutate(
      (g) => setEquippedMovementAbility(g, ab),
      `Saved ${ab.name} to [Space]`,
    );
  };

  const handleTestCastActiveRecipe = () => {
    if (previewOnly) return;
    const cmdRes = executePowerCommand(
      stateRef.current,
      gameplayRef.current,
      gameplayRef.current.powerLab ?? createInitialPowerLabRuntime(),
      {
        actorId: "player",
        aim: { x: stateRef.current.facing, y: 0 },
        clientTick: 0,
        kind: "test-cast",
        recipe: activeRecipe,
        seq: Date.now(),
      },
      liveCollision(world),
    );
    if (cmdRes.domainEvents.some((ev) => ev.kind === "ability-rejected")) {
      const reason =
        cmdRes.domainEvents.find((ev) => ev.kind === "ability-rejected")
          ?.rejectedReason ?? "Cast rejected";
      setStatusNote(`Cannot cast: ${reason}`);
      return;
    }
    library.recordRecentTest({
      recipeId: activeRecipe.id,
      recipeName: activeRecipe.name,
      scenarioPresetId: arenaScenario.presetId,
      scenarioSeed: arenaScenario.seed,
    });
    stateRef.current = cmdRes.wanderer;
    mutate(() => cmdRes.gameplay, `Cast ${activeRecipe.name}!`);
    onClose();
  };

  /** Add a catalog selection without discarding the existing effect tree. */
  const openFeature = (featureId: string) => {
    const descriptor = createDefaultPowerRegistry().nodes.get(featureId);
    if (!descriptor) return;
    const base = customRecipe ?? builderRecipe;
    if (!base.nodes.some((node) => node.featureId === featureId))
      handleRecipeChange(addEffectNode(base, descriptor).recipe);
    setFocusedFeatureId(featureId);
    setSearchQuery("");
    setStep("recipe-editor");
    setStatusNote(`Inspecting ${descriptor.label}`);
  };

  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = dialog.current;
    el?.showModal();
    return () => el?.close();
  }, []);
  const branch = draft.root === "ability" ? draft.abilityFamily : draft.root;
  /** Open a branch without discarding the current selections. */
  const navigate = (
    root: SandboxRootKind,
    family?: SandboxAbilityFamily,
    patch?: Partial<SandboxDraft>,
  ) => {
    setStep("configure");
    setSearchQuery("");
    patchDraft({
      root,
      ...(family ? { abilityFamily: family } : {}),
      ...patch,
    });
  };
  /** Search jumps also select a matching attribute, keeping compatible choices. */
  const applySearchJump = (entry: SandboxSearchEntry) => {
    if (locks.search(entry)) return;
    if (entry.featureId && !entry.patch) return openFeature(entry.featureId);
    const patch = { ...entry.patch };
    const ranged = patch.rangedKeys?.[0];
    const melee = patch.meleeKeys?.[0];
    if (ranged)
      patch.rangedKeys = selectModifier(
        draft.rangedKeys,
        ranged,
        flightGroups,
        false,
      );
    if (melee)
      patch.meleeKeys = selectModifier(
        draft.meleeKeys,
        melee,
        strikeGroups,
        false,
      );
    if (patch.itemPassiveIds)
      patch.itemPassiveIds = [
        ...new Set([...draft.itemPassiveIds, ...patch.itemPassiveIds]),
      ];
    if (patch.itemTriggerIds)
      patch.itemTriggerIds = [
        ...new Set([...draft.itemTriggerIds, ...patch.itemTriggerIds]),
      ];
    if (patch.itemCooldownLoopIds)
      patch.itemCooldownLoopIds = [
        ...new Set([
          ...draft.itemCooldownLoopIds,
          ...patch.itemCooldownLoopIds,
        ]),
      ];
    if (patch.beamKeys)
      patch.beamKeys = [
        ...new Set([...(draft.beamKeys ?? []), ...patch.beamKeys]),
      ];
    if (patch.rangedImpactStatuses)
      patch.rangedImpactStatuses = [
        ...new Set([
          ...(draft.rangedImpactStatuses ?? []),
          ...patch.rangedImpactStatuses,
        ]),
      ];
    if (patch.projectileBehaviorKeys)
      patch.projectileBehaviorKeys = [
        ...new Set([
          ...(draft.projectileBehaviorKeys ?? []),
          ...patch.projectileBehaviorKeys,
        ]),
      ];
    if (patch.meleeBehaviorKeys)
      patch.meleeBehaviorKeys = [
        ...new Set([
          ...(draft.meleeBehaviorKeys ?? []),
          ...patch.meleeBehaviorKeys,
        ]),
      ];
    if (patch.meleeImpactStatuses)
      patch.meleeImpactStatuses = [
        ...new Set([
          ...(draft.meleeImpactStatuses ?? []),
          ...patch.meleeImpactStatuses,
        ]),
      ];
    if (patch.movementMechanicKeys && patch.movementMechanicKeys.length > 0) {
      const selected = patch.movementMechanicKeys[0];
      if (selected) patch.movementMechanicKeys = [selected];
    }
    if (patch.constructEntityKeys)
      patch.constructEntityKeys = [
        ...new Set([
          ...(draft.constructEntityKeys ?? []),
          ...patch.constructEntityKeys,
        ]),
      ];
    if (patch.resourceKeys)
      patch.resourceKeys = [
        ...new Set([...(draft.resourceKeys ?? []), ...patch.resourceKeys]),
      ];
    if (patch.companionRelationKeys)
      patch.companionRelationKeys = [
        ...new Set([
          ...(draft.companionRelationKeys ?? []),
          ...patch.companionRelationKeys,
        ]),
      ];
    navigate(entry.root, entry.family, patch);
  };

  const fullRestore = () => {
    if (previewOnly) return;
    stateRef.current = {
      ...stateRef.current,
      dodgeCooldownRemainingSeconds: 0,
      health: stateRef.current.maxHealth,
      mana: stateRef.current.maxMana,
    };
    mutate(
      (g) => ({
        ...g,
        abilityCharges: {},
        abilityCooldowns: {},
        novaCooldownSeconds: 0,
        rangedCooldownSeconds: 0,
      }),
      "Restored HP/MP & reset CDs",
    );
  };

  /**
   * Drops the currently configured Power Lab ability into the world in front of
   * the player instead of directly equipping it, so pickups, icons, and the
   * New Find flow are always visible.
   */
  const dropBuiltAbilityInWorld = () => {
    const pos = stateRef.current.position;
    const dropPoint = {
      x: pos.x + stateRef.current.facing * 2.2,
      y: pos.y + (Math.random() - 0.5) * 1.1,
    };

    if (
      draft.abilityFamily === "melee" ||
      draft.abilityFamily === "ranged" ||
      draft.abilityFamily === "beam"
    ) {
      let baseId: string;
      const candidateGemIds: string[] = [];
      if (draft.abilityFamily === "melee") {
        baseId = `melee:${draft.meleeWeapon}`;
        for (const k of draft.meleeKeys) {
          candidateGemIds.push(`gem:melee-preset:${k}`);
        }
        for (const k of draft.meleeBehaviorKeys) {
          candidateGemIds.push(`gem:melee-behavior:${k}`);
        }
        for (const k of draft.meleeImpactStatuses) {
          candidateGemIds.push(`gem:status:${k}`);
        }
      } else if (draft.abilityFamily === "ranged") {
        baseId = `ranged:${draft.rangedWeapon}`;
        for (const k of draft.rangedKeys) {
          candidateGemIds.push(`gem:ranged-preset:${k}`);
        }
        for (const k of draft.projectileBehaviorKeys) {
          candidateGemIds.push(`gem:proj-behavior:${k}`);
        }
        for (const k of draft.rangedImpactStatuses) {
          candidateGemIds.push(`gem:status:${k}`);
        }
      } else {
        baseId = "beam:prism-staff";
        for (const k of draft.beamKeys) {
          candidateGemIds.push(`gem:beam-preset:${k}`);
        }
        for (const k of draft.beamImpactStatuses) {
          candidateGemIds.push(`gem:status:${k}`);
        }
      }

      const preInstalledGemIds = Array.from(
        new Set(
          candidateGemIds.filter((id) => Boolean(WEAPON_GEM_CATALOG[id])),
        ),
      ).slice(0, MAX_WEAPON_GEM_SOCKETS);

      mutate(
        (cur) =>
          spawnWorldWeaponPickup(
            cur,
            baseId,
            dropPoint,
            preInstalledGemIds.length > 0 ? preInstalledGemIds : undefined,
          ),
        `Dropped ${summary.title} in world`,
      );
      return;
    }

    const ab = buildCustomAbilityFromDraft(draft, `${Date.now()}`);
    const pickup: GameplayAbilityUnlockPickup = {
      hidden: false,
      id: `lab-drop-${Date.now()}-${Math.round(Math.random() * 1000)}`,
      item: {
        attackBonus: 0,
        color: ab.color,
        description: ab.description,
        flavor: "Summoned from Power Lab",
        id: ab.id,
        maxHealthBonus: 0,
        moveSpeedBonus: 0,
        name: ab.name,
        rarity: "rare",
        shortTag: ab.name,
      },
      point: dropPoint,
      unlockAbility: ab,
    };
    mutate(
      (cur) => ({
        ...cur,
        itemPickups: [...cur.itemPickups, pickup],
      }),
      `Dropped ${ab.name} in world`,
    );
  };

  const equipBuiltMovementAbility = () => {
    const ab = buildCustomAbilityFromDraft(draft, `${Date.now()}`);
    setEditingSlot("movement");
    mutate(
      (g) => setEquippedMovementAbility(g, ab),
      `Saved ${ab.name} to [Space]`,
    );
  };

  const resetMovementToDefault = () => {
    setEditingSlot((prev) => (prev === "movement" ? null : prev));
    mutate(
      (g) => setEquippedMovementAbility(g, undefined),
      "Reset [Space] to default Dodge",
    );
  };

  /** Loads the equipped Space movement skill (or opens Movement builder if default Dodge is active). */
  const loadEquippedMovement = () => {
    const moveAb = getEquippedMovementAbility(gameplayRef.current);
    if (!moveAb) {
      setEditingSlot("movement");
      navigate("ability", "movement");
      setStatusNote(
        "Editing [Space] · Dodge (default) — pick a movement skill & click Save Space",
      );
      return;
    }
    const loadedDraft = abilityToSandboxDraft(
      moveAb,
      createDefaultSandboxDraft(),
    );
    setDraft(loadedDraft);
    setCustomRecipe(moveAb.powerRecipe ?? null);
    setSubtree(null);
    setSearchQuery("");
    setEditingSlot("movement");
    setStep("configure");
    setStatusNote(`Editing Space · ${moveAb.name} — tweak & click Save Space`);
  };

  /** Loads an equipped hotbar slot back into the Builder so the user can tweak & overwrite it. */
  const loadEquippedSlot = (slotIndex: HotbarSlotIndex) => {
    const ab = getEquippedAbilityInSlot(gameplayRef.current, slotIndex);
    if (!ab) return;
    const loadedDraft = abilityToSandboxDraft(ab, createDefaultSandboxDraft());
    setDraft(loadedDraft);
    setCustomRecipe(ab.powerRecipe ?? null);
    setSubtree(null);
    setSearchQuery("");
    setEditingSlot(slotIndex);
    setStep("configure");
    setStatusNote(
      `Editing ${HOTBAR_SLOT_LABELS[slotIndex]} · ${ab.name} — tweak & click Save ${HOTBAR_SLOT_LABELS[slotIndex]}`,
    );
  };

  /** Jump from Build into Recipe with the current draft loaded for deep edits. */
  const handleOpenDraftInRecipe = () => {
    handleRecipeChange(builderRecipe);
    setStep("recipe-editor");
    setStatusNote("Opened in Recipe for deep node editing & triggers");
  };

  const handleAutoFixDiagnostic = (featureId: string) => {
    const fixed = applyCompatibilityAutoFix(
      draftToPowerRecipe(draft, "autofix"),
      featureId,
    );
    setDraft((prev) => powerRecipeToDraft(fixed, prev));
    setStatusNote("Added required prerequisite");
  };

  const clearAllBuild = () => {
    mutate(
      (g) => ({
        ...g,
        abilityCharges: {},
        abilityCooldowns: {},
        activeAuras: [],
        auraModifiers: [],
        companionModifiers: [],
        companions: [],
        cooldownRefundRules: [],
        equippedAbilities: [DEFAULT_PUNCH_ABILITY],
        equippedAbilitySlotMap: { 0: DEFAULT_PUNCH_ABILITY },
        equippedMovementAbility: undefined,
        groundHazards: [],
        meleeModifiers: [],
        passives: [],
        passiveTriggers: [],
        pendingMeleeStrikes: [],
        pendingProjectiles: [],
        playerProjectiles: [],
        powerLab: createInitialPowerLabRuntime(),
        rangedModifiers: [],
      }),
      "Cleared active sandbox build",
    );
  };

  const g = gameplayRef.current;
  const locks = sandboxLocks(draft, g);
  const summary = getSandboxDraftSummary(draft);
  const balance = computeBuildBalanceSnapshot(g);

  let previewBudget = "";
  if (draft.root === "ability" && branch !== "combo-weapon")
    previewBudget = `${scoreAbilityBudget(buildCustomAbilityFromDraft(draft, "p"), g.stats.attackDamage, g.stats.maxHealth).powerScore} power`;
  if (draft.root === "item")
    previewBudget = `${scoreItemBudget(buildCustomItemFromDraft(draft, "p").item).budgetScore} points`;
  const rootTitle: Record<SandboxRootKind, string> = {
    ability: "Active Ability",
    aura: "Aura",
    companion: "Companion",
    enemy: "Enemy",
    item: "Item / Relic",
  };

  const familyTitle: Record<SandboxAbilityFamily, string> = {
    "aura-cast": "Aura Cast",
    beam: "Beam",
    "burst-zone": "Burst / Zone / Mark",
    "combo-weapon": "Combo Weapon",
    "companion-skill": "Companion Skill",
    construct: "Constructs",
    defense: "Defense & Sustain",
    melee: "Close-Up (Melee)",
    movement: "Movement",
    ranged: "Ranged",
  };

  return (
    <dialog
      aria-label="Character Power Lab"
      className={styles.debugDrawer}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      ref={dialog}
    >
      <header className={styles.debugHeader}>
        <div className={styles.debugTitleRow}>
          <Wrench aria-hidden="true" size={18} />
          <div>
            <strong>
              Character Power Lab{previewOnly ? " · Online preview only" : ""}
            </strong>
            <small>{HEADER_SUBTITLES[step]}</small>
          </div>
        </div>
        <div className={styles.debugQuickActions}>
          <button
            aria-pressed={step === "weapons-gems"}
            className={styles.debugMiniBtn}
            data-active={step === "weapons-gems"}
            onClick={() => {
              setSearchQuery("");
              setStep(step === "weapons-gems" ? "configure" : "weapons-gems");
            }}
            title="Summon base weapons and gems separately"
            type="button"
          >
            <Gem aria-hidden="true" size={13} /> Weapons &amp; Gems
          </button>
          <button
            aria-pressed={step === "loot-items"}
            className={styles.debugMiniBtn}
            data-active={step === "loot-items"}
            onClick={() => {
              setSearchQuery("");
              setStep(step === "loot-items" ? "configure" : "loot-items");
            }}
            title="Spawn random treasures, supplies, and consumables in Town or Wilds"
            type="button"
          >
            <Backpack aria-hidden="true" size={13} /> Loot &amp; Supplies
          </button>
          <button
            aria-pressed={step === "foundations"}
            className={styles.debugMiniBtn}
            data-active={step === "foundations"}
            onClick={() => {
              setSearchQuery("");
              setStep(step === "foundations" ? "configure" : "foundations");
            }}
            title="Browse every mechanic, reaction, and field combo"
            type="button"
          >
            <BookOpen aria-hidden="true" size={13} /> Catalog
          </button>
          <button
            aria-pressed={step === "loadout"}
            className={styles.debugMiniBtn}
            data-active={step === "loadout"}
            onClick={() => {
              setSearchQuery("");
              setStep(step === "loadout" ? "configure" : "loadout");
            }}
            title="View active hotbar, balance snapshot, and reset"
            type="button"
          >
            <Activity aria-hidden="true" size={13} /> Current run
          </button>
          <button
            className={styles.debugMiniBtn}
            disabled={previewOnly}
            onClick={fullRestore}
            title="Refill HP/MP and clear every cooldown"
            type="button"
          >
            <Heart aria-hidden="true" size={13} /> Restore HP/MP
          </button>
          {onLevelToNextEvolution
            ? (() => {
                const owedEvolution = hasUnpickedEvolutionMilestone(
                  gameplayRef.current,
                );
                const atMaxLevel = gameplayRef.current.level >= 30;
                const disabled = previewOnly || owedEvolution || atMaxLevel;
                let buttonTitle =
                  "Level up straight to the next evolution milestone (Lv. 10 / 20 / 30) and spawn its 3 Evolution Gems nearby";
                if (owedEvolution) {
                  buttonTitle =
                    "Pick your current evolution before advancing to the next milestone";
                } else if (atMaxLevel) {
                  buttonTitle = "Already at max level (Lv. 30)";
                }
                return (
                  <button
                    className={styles.debugMiniBtn}
                    disabled={disabled}
                    onClick={() => {
                      onLevelToNextEvolution();
                    }}
                    title={buttonTitle}
                    type="button"
                  >
                    <Zap aria-hidden="true" size={13} />{" "}
                    {formatNextEvolutionButtonLabel(gameplayRef.current.level)}
                  </button>
                );
              })()
            : null}
          {onOpenEvolution ? (
            <button
              className={styles.debugMiniBtn}
              disabled={previewOnly}
              onClick={() => {
                onOpenEvolution();
              }}
              title="Open the Evolution picker immediately for testing"
              type="button"
            >
              <Sparkles aria-hidden="true" size={13} /> Evolve
            </button>
          ) : null}
          <button
            aria-label="Close Power Lab"
            className={styles.debugCloseBtn}
            onClick={onClose}
            type="button"
          >
            <X aria-hidden="true" size={16} />
          </button>
        </div>
      </header>

      {step === "configure" ? (
        <div className={styles.debugSearchWrap}>
          <Search
            aria-hidden="true"
            className={styles.debugSearchIcon}
            size={14}
          />
          <input
            aria-label="Search attributes, abilities, passives, companions"
            autoFocus={true}
            className={styles.debugSearchInput}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Find any trait, status, passive or companion (e.g. homing, bleed, heal)"
            type="text"
            value={searchQuery}
          />
          {searchQuery ? (
            <button
              aria-label="Clear search"
              className={styles.debugSearchClear}
              onClick={() => setSearchQuery("")}
              type="button"
            >
              <X aria-hidden="true" size={13} />
            </button>
          ) : null}
        </div>
      ) : null}

      <div
        className={styles.workbench}
        data-preview={showPreview}
        data-rail={step === "configure"}
      >
        {step === "configure" ? (
          <nav aria-label="Ability categories" className={styles.branchNav}>
            <strong>Abilities</strong>
            {branches.map(([key, label, Icon, hint]) => (
              <button
                aria-pressed={
                  !searchQuery && step === "configure" && branch === key
                }
                key={key}
                onClick={() => navigate("ability", key)}
                type="button"
              >
                <Icon aria-hidden="true" size={16} />
                <span>
                  {label}
                  <small>{hint}</small>
                </span>
              </button>
            ))}
            <strong>Equipped · edit</strong>
            <div className={styles.equippedEditList}>
              {(() => {
                const moveAb = getEquippedMovementAbility(g);
                return (
                  <button
                    aria-pressed={editingSlot === "movement"}
                    className={styles.equippedEditBtn}
                    data-empty={false}
                    key="edit-movement"
                    onClick={loadEquippedMovement}
                    title={
                      moveAb
                        ? `Edit ${moveAb.name} on Space`
                        : "Swap default Dodge on Space for a movement skill"
                    }
                    type="button"
                  >
                    <small>Space</small>
                    <span>{moveAb?.name ?? "Dodge"}</span>
                  </button>
                );
              })()}
              {HOTBAR_SLOT_INDICES.map((slotIdx) => {
                const ab = getEquippedAbilityInSlot(g, slotIdx);
                const label = HOTBAR_SLOT_LABELS[slotIdx];
                return (
                  <button
                    aria-pressed={editingSlot === slotIdx}
                    className={styles.equippedEditBtn}
                    data-empty={!ab}
                    disabled={!ab}
                    key={`edit-${slotIdx}`}
                    onClick={() => loadEquippedSlot(slotIdx)}
                    title={
                      ab
                        ? `Load ${ab.name} from ${label} to edit`
                        : `${label} is empty`
                    }
                    type="button"
                  >
                    <small>{label}</small>
                    <span>{ab?.name ?? "Empty"}</span>
                  </button>
                );
              })}
            </div>
          </nav>
        ) : null}
        <div
          className={styles.debugBody}
          key={searchQuery ? "search" : step + branch}
        >
          {!searchQuery && step === "configure" && (
            <div className={styles.branchTitle}>
              <div>
                <strong>
                  {draft.root === "ability"
                    ? familyTitle[draft.abilityFamily]
                    : rootTitle[draft.root]}
                </strong>
                <p className={styles.debugHint}>
                  {BRANCH_DESCRIPTIONS[branch]}
                </p>
              </div>
              <div className={styles.branchHeaderActions}>
                <button
                  className={styles.debugMiniBtn}
                  onClick={() => {
                    setDraft({
                      ...createDefaultSandboxDraft(),
                      abilityFamily: draft.abilityFamily,
                      root: draft.root,
                    });
                    setEditingSlot(null);
                    setStatusNote(null);
                  }}
                  title="Reset every option back to its default"
                  type="button"
                >
                  <RotateCcw aria-hidden="true" size={12} /> Reset
                </button>
                <button
                  className={styles.debugMiniBtn}
                  onClick={handleOpenDraftInRecipe}
                  title="Switch to the full effect-tree editor for custom parameters and triggers"
                  type="button"
                >
                  <ListTree aria-hidden="true" size={12} /> Advanced editor
                </button>
              </div>
            </div>
          )}
          {/* Instant search results overlay */}
          {searchQuery ? (
            <div className={styles.debugSection}>
              <p className={styles.debugHint}>
                {searchResults.length > 0
                  ? "Click a match to jump straight to that branch:"
                  : `No matches for "${searchQuery}".`}
              </p>
              <div className={styles.debugList}>
                {searchResults.map((entry) => (
                  <button
                    className={styles.debugTreeCard}
                    {...lockProps(locks.search(entry))}
                    key={entry.label}
                    onClick={() => applySearchJump(entry)}
                    type="button"
                  >
                    <div className={styles.debugTreeCardText}>
                      <strong>{entry.label}</strong>
                      <span>{entry.description}</span>
                    </div>
                    <ChevronRight aria-hidden="true" size={14} />
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          {/* STEP 3: Leaf Configuration */}
          {!searchQuery && step === "configure" && draft.root === "ability" ? (
            <div className={styles.debugSection}>
              {branch === "combo-weapon" && (
                <>
                  <ComboWeaponControls
                    combo={draft.comboWeapon}
                    onChange={(comboWeapon) => patchDraft({ comboWeapon })}
                    onRoll={() =>
                      setArenaScenario((prev) => ({
                        ...prev,
                        seed: prev.seed + 1,
                      }))
                    }
                    preview={
                      lab.studyProps.scenarioFrames[1]?.floatingTexts.find(
                        (t) => t.id.startsWith("ft-combo-"),
                      )?.text
                    }
                  />
                  {(() => {
                    const comboSelected = mergeSelectedStatuses(
                      draft.meleeImpactStatuses,
                      draft.sharedStatus,
                    );
                    return (
                      <>
                        <strong className={styles.debugSubhead}>
                          Extra effect on every hit (order matters)
                        </strong>
                        <AllStatusesGrid
                          onToggle={(stKey) =>
                            patchDraft({
                              meleeImpactStatuses: toggleDraftKey(
                                comboSelected,
                                stKey,
                              ),
                              sharedStatus:
                                draft.sharedStatus === stKey
                                  ? null
                                  : draft.sharedStatus,
                            })
                          }
                          selected={comboSelected}
                        />
                      </>
                    );
                  })()}
                </>
              )}
              <strong className={styles.debugSubhead}>
                {branch === "combo-weapon"
                  ? "Cost & cooldown per combo"
                  : "Cost & cooldown"}
              </strong>
              <div className={styles.debugControlRow}>
                <label className={styles.debugNumLabel}>
                  <span>Cooldown (s)</span>
                  <input
                    max={12}
                    min={0.25}
                    onChange={(e) =>
                      patchDraft({ abilityCooldown: Number(e.target.value) })
                    }
                    step={0.25}
                    type="number"
                    value={draft.abilityCooldown}
                  />
                </label>
                <label className={styles.debugNumLabel}>
                  <span>Mana</span>
                  <input
                    max={80}
                    min={0}
                    onChange={(e) =>
                      patchDraft({ abilityManaCost: Number(e.target.value) })
                    }
                    step={5}
                    type="number"
                    value={draft.abilityManaCost}
                  />
                </label>
                <label className={styles.debugNumLabel}>
                  <span>Charges</span>
                  <input
                    max={5}
                    min={1}
                    onChange={(e) =>
                      patchDraft({ abilityMaxCharges: Number(e.target.value) })
                    }
                    step={1}
                    type="number"
                    value={draft.abilityMaxCharges}
                  />
                </label>
                {branch !== "combo-weapon" && (
                  <>
                    {" "}
                    <label className={styles.debugNumLabel}>
                      <span>Range (opt)</span>
                      <input
                        max={24}
                        min={0.5}
                        onChange={(e) =>
                          patchDraft({
                            abilityRangeOverride:
                              e.target.value === ""
                                ? null
                                : Number(e.target.value),
                          })
                        }
                        placeholder="auto"
                        step={0.5}
                        type="number"
                        value={draft.abilityRangeOverride ?? ""}
                      />
                    </label>
                    <label className={styles.debugNumLabel}>
                      <span>Count (opt)</span>
                      <input
                        max={16}
                        min={1}
                        onChange={(e) =>
                          patchDraft({
                            abilityCountOverride:
                              e.target.value === ""
                                ? null
                                : Number(e.target.value),
                          })
                        }
                        placeholder="auto"
                        step={1}
                        type="number"
                        value={draft.abilityCountOverride ?? ""}
                      />
                    </label>
                  </>
                )}{" "}
              </div>

              {draft.abilityFamily === "ranged" ? (
                <>
                  <strong className={styles.debugSubhead}>Weapon</strong>
                  <p className={styles.debugHint}>
                    Pick a ranged weapon archetype first — each has its own
                    projectile silhouette, cadence, pierce, and feel.
                  </p>
                  <div className={styles.debugRowGroup}>
                    {RANGED_WEAPON_ORDER.map((weaponKind) => {
                      const weapon = RANGED_WEAPON_CATALOG[weaponKind];
                      const active =
                        (draft.rangedWeapon ?? "arcane-bolt") === weaponKind;
                      return (
                        <button
                          aria-pressed={active}
                          className={styles.debugPillBtn}
                          data-hint={weapon.hint}
                          key={weaponKind}
                          onClick={() =>
                            patchDraft({ rangedWeapon: weaponKind })
                          }
                          type="button"
                        >
                          {weapon.label}
                        </button>
                      );
                    })}
                  </div>
                  <p className={styles.debugHint}>
                    <strong>
                      {
                        RANGED_WEAPON_CATALOG[
                          draft.rangedWeapon ?? "arcane-bolt"
                        ].label
                      }
                      :
                    </strong>{" "}
                    {
                      RANGED_WEAPON_CATALOG[draft.rangedWeapon ?? "arcane-bolt"]
                        .signatureLabel
                    }
                  </p>
                  <strong className={styles.debugSubhead}>
                    Shot pattern, flight &amp; behaviors
                  </strong>
                  <p className={styles.debugHint}>
                    Choose one shot pattern. Orbit uses its own speed, radius
                    and hit rules. Deselect a highlighted trait to unlock
                    alternatives.
                  </p>
                  <div className={styles.debugRowGroup}>
                    {(
                      Object.keys(RANGED_PRESET_LABELS) as RangedPresetKey[]
                    ).map((key) => {
                      const active = draft.rangedKeys.includes(key);
                      return (
                        <button
                          aria-pressed={active}
                          className={styles.debugPillBtn}
                          data-hint={RANGED_PRESET_LABELS[key].hint}
                          {...lockProps(locks.ranged(key))}
                          key={key}
                          onClick={() =>
                            patchDraft({
                              rangedKeys: selectModifier(
                                draft.rangedKeys,
                                key,
                                flightGroups,
                              ),
                            })
                          }
                          type="button"
                        >
                          {RANGED_PRESET_LABELS[key].label}
                        </button>
                      );
                    })}
                    {ALL_PROJECTILE_BEHAVIOR_KEYS.map((bKey) => {
                      const meta = PROJECTILE_BEHAVIOR_CATALOG[bKey];
                      const active =
                        draft.projectileBehaviorKeys.includes(bKey);
                      return (
                        <button
                          aria-pressed={active}
                          className={styles.debugPillBtn}
                          data-hint={meta.hint}
                          {...lockProps(locks.projectileBehavior(bKey))}
                          key={bKey}
                          onClick={() =>
                            patchDraft({
                              projectileBehaviorKeys: toggleDraftKey(
                                draft.projectileBehaviorKeys,
                                bKey,
                              ),
                            })
                          }
                          type="button"
                        >
                          {meta.label}
                        </button>
                      );
                    })}
                  </div>

                  <strong className={styles.debugSubhead}>
                    Impact statuses (order matters)
                  </strong>
                  <p className={styles.debugHint}>
                    Applied in selection order on impact (e.g. Wet then Shock
                    triggers Conduct chain lightning to nearby Wet targets).
                  </p>
                  <AllStatusesGrid
                    onToggle={(stKey) =>
                      patchDraft({
                        rangedImpactStatuses: toggleDraftKey(
                          draft.rangedImpactStatuses ?? [],
                          stKey,
                        ),
                      })
                    }
                    selected={draft.rangedImpactStatuses ?? []}
                  />

                  {(locks.diagnostics ?? []).map((d) => (
                    <div
                      className={styles.debugRowGroup}
                      key={d.featureId + d.kind}
                    >
                      <span className={styles.debugHint}>{d.message}</span>
                      {d.kind === "requires" && d.autoFixFeatureId ? (
                        <button
                          className={styles.debugMiniBtn}
                          onClick={() => {
                            if (d.autoFixFeatureId) {
                              handleAutoFixDiagnostic(d.autoFixFeatureId);
                            }
                          }}
                          type="button"
                        >
                          Add prerequisite
                        </button>
                      ) : null}
                    </div>
                  ))}
                </>
              ) : null}

              {draft.abilityFamily === "melee" ? (
                <>
                  <strong className={styles.debugSubhead}>Weapon</strong>
                  <p className={styles.debugHint}>
                    Pick a close-up weapon archetype first — each has its own
                    reach, hitbox, cadence, and feel.
                  </p>
                  <div className={styles.debugRowGroup}>
                    {MELEE_WEAPON_ORDER.map((weaponKind) => {
                      const weapon = MELEE_WEAPON_CATALOG[weaponKind];
                      const active = draft.meleeWeapon === weaponKind;
                      return (
                        <button
                          aria-pressed={active}
                          className={styles.debugPillBtn}
                          data-hint={weapon.hint}
                          key={weaponKind}
                          onClick={() =>
                            patchDraft({ meleeWeapon: weaponKind })
                          }
                          type="button"
                        >
                          {weapon.label}
                        </button>
                      );
                    })}
                  </div>
                  <p className={styles.debugHint}>
                    <strong>
                      {MELEE_WEAPON_CATALOG[draft.meleeWeapon].label}:
                    </strong>{" "}
                    {MELEE_WEAPON_CATALOG[draft.meleeWeapon].signatureLabel}
                  </p>
                  <strong className={styles.debugSubhead}>
                    Strike pattern, feel &amp; behaviors
                  </strong>
                  <p className={styles.debugHint}>
                    Choose one strike pattern. Combine any follow-up behaviors
                    like Launch, Ground Bounce, and Aftershock.
                  </p>
                  <div className={styles.debugRowGroup}>
                    {(Object.keys(MELEE_PRESET_LABELS) as MeleePresetKey[]).map(
                      (key) => {
                        const active = draft.meleeKeys.includes(key);
                        return (
                          <button
                            aria-pressed={active}
                            className={styles.debugPillBtn}
                            data-hint={MELEE_PRESET_LABELS[key].hint}
                            {...lockProps(locks.melee(key))}
                            key={key}
                            onClick={() =>
                              patchDraft({
                                meleeKeys: selectModifier(
                                  draft.meleeKeys,
                                  key,
                                  strikeGroups,
                                ),
                              })
                            }
                            type="button"
                          >
                            {MELEE_PRESET_LABELS[key].label}
                          </button>
                        );
                      },
                    )}
                    {ALL_MELEE_BEHAVIOR_KEYS.map((bKey) => {
                      const list = draft.meleeBehaviorKeys ?? [];
                      const active = list.includes(bKey);
                      const meta = MELEE_BEHAVIOR_CATALOG[bKey];
                      return (
                        <button
                          aria-pressed={active}
                          className={styles.debugPillBtn}
                          data-hint={meta.hint}
                          {...lockProps(locks.meleeBehavior(bKey))}
                          key={bKey}
                          onClick={() =>
                            patchDraft({
                              meleeBehaviorKeys: toggleDraftKey(list, bKey),
                            })
                          }
                          type="button"
                        >
                          {meta.label}
                        </button>
                      );
                    })}
                  </div>
                  <strong className={styles.debugSubhead}>
                    Status on hit (order matters)
                  </strong>
                  {(() => {
                    const meleeSelected = mergeSelectedStatuses(
                      draft.meleeImpactStatuses,
                      draft.sharedStatus,
                    );
                    return (
                      <AllStatusesGrid
                        getLock={(stKey) =>
                          STATUS_OPTIONS.includes(stKey as MeleeStatusEffectId)
                            ? locks.status(stKey as MeleeStatusEffectId)
                            : undefined
                        }
                        onToggle={(stKey) =>
                          patchDraft({
                            meleeImpactStatuses: toggleDraftKey(
                              meleeSelected,
                              stKey,
                            ),
                            sharedStatus:
                              draft.sharedStatus === stKey
                                ? null
                                : draft.sharedStatus,
                          })
                        }
                        selected={meleeSelected}
                      />
                    );
                  })()}

                  {(locks.diagnostics ?? []).map((d) => (
                    <div
                      className={styles.debugRowGroup}
                      key={d.featureId + d.kind}
                    >
                      <span className={styles.debugHint}>{d.message}</span>
                      {d.kind === "requires" && d.autoFixFeatureId ? (
                        <button
                          className={styles.debugMiniBtn}
                          onClick={() => {
                            if (d.autoFixFeatureId) {
                              handleAutoFixDiagnostic(d.autoFixFeatureId);
                            }
                          }}
                          type="button"
                        >
                          Add prerequisite
                        </button>
                      ) : null}
                    </div>
                  ))}
                </>
              ) : null}

              {draft.abilityFamily === "beam" ? (
                <>
                  <strong className={styles.debugSubhead}>Beam traits</strong>
                  <p className={styles.debugHint}>
                    Combine Continuous channel, Power Up ramp, Overflow burst,
                    Wide Area, Cone ×3, Sweeping rotation, Static Chain, or Hold
                    Charge. Beams also bounce off Reflective Walls.
                  </p>
                  <div className={styles.debugRowGroup}>
                    {ALL_BEAM_PRESET_KEYS.map((bKey) => {
                      const meta = BEAM_PRESET_LABELS[bKey];
                      const active = (draft.beamKeys ?? []).includes(bKey);
                      return (
                        <button
                          aria-pressed={active}
                          className={styles.debugPillBtn}
                          data-hint={meta.hint}
                          key={bKey}
                          onClick={() =>
                            patchDraft({
                              beamKeys: toggleDraftKey(
                                draft.beamKeys ?? [],
                                bKey,
                              ),
                            })
                          }
                          type="button"
                        >
                          {meta.label}
                        </button>
                      );
                    })}
                  </div>
                  <strong className={styles.debugSubhead}>
                    Beam width ({draft.beamWidth.toFixed(1)}u)
                  </strong>
                  <input
                    aria-label="Beam width"
                    max={2.5}
                    min={0.4}
                    onChange={(e) =>
                      patchDraft({ beamWidth: Number(e.target.value) })
                    }
                    step={0.1}
                    type="range"
                    value={draft.beamWidth}
                  />
                  <strong className={styles.debugSubhead}>
                    Impact statuses (order matters)
                  </strong>
                  <AllStatusesGrid
                    onToggle={(stKey) =>
                      patchDraft({
                        beamImpactStatuses: toggleDraftKey(
                          draft.beamImpactStatuses ?? [],
                          stKey,
                        ),
                      })
                    }
                    selected={draft.beamImpactStatuses ?? []}
                  />
                </>
              ) : null}

              {draft.abilityFamily === "movement" ? (
                <>
                  <strong className={styles.debugSubhead}>
                    Movement mechanics ({ALL_MOVEMENT_MECHANIC_KEYS.length})
                  </strong>
                  <p className={styles.debugHint}>
                    Pick one movement mechanic to replace your Space dodge.
                  </p>
                  <div className={styles.debugRowGroup}>
                    {ALL_MOVEMENT_MECHANIC_KEYS.map((mKey) => {
                      const meta = MOVEMENT_MECHANIC_CATALOG[mKey];
                      const active = draft.movementMechanicKeys.includes(mKey);
                      return (
                        <button
                          aria-pressed={active}
                          className={styles.debugPillBtn}
                          data-hint={meta.hint}
                          key={mKey}
                          onClick={() =>
                            patchDraft({
                              movementMechanicKeys: [mKey],
                            })
                          }
                          style={{
                            alignItems: "center",
                            display: "inline-flex",
                            gap: 6,
                          }}
                          type="button"
                        >
                          {/* biome-ignore lint/performance/noImgElement: compact movement mechanic icon inside Power Lab */}
                          <img
                            alt=""
                            aria-hidden="true"
                            height={18}
                            src={getMovementIconSrc(mKey)}
                            style={{ objectFit: "contain" }}
                            width={18}
                          />
                          {meta.label}
                        </button>
                      );
                    })}
                  </div>
                </>
              ) : null}

              {draft.abilityFamily === "construct" ? (
                <>
                  <strong className={styles.debugSubhead}>
                    Spatial constructs ({ALL_SPATIAL_ENTITY_KEYS.length})
                  </strong>
                  <p className={styles.debugHint}>
                    Pick one or more entities to deploy ahead of you on cast.
                  </p>
                  <div className={styles.debugRowGroup}>
                    {ALL_SPATIAL_ENTITY_KEYS.map((sKey) => {
                      const meta = SPATIAL_ENTITY_CATALOG[sKey];
                      const active = draft.constructEntityKeys.includes(sKey);
                      return (
                        <button
                          aria-pressed={active}
                          className={styles.debugPillBtn}
                          data-hint={meta.hint}
                          key={sKey}
                          onClick={() =>
                            patchDraft({
                              constructEntityKeys: toggleDraftKey(
                                draft.constructEntityKeys,
                                sKey,
                              ),
                            })
                          }
                          type="button"
                        >
                          {meta.label}
                        </button>
                      );
                    })}
                  </div>
                  {draft.constructEntityKeys.includes("elemental-field") ? (
                    <>
                      <strong className={styles.debugSubhead}>
                        Elemental field type
                      </strong>
                      <div className={styles.debugRowGroup}>
                        {ALL_COMBO_FIELD_ELEMENTS.map((el) => (
                          <button
                            aria-pressed={draft.constructFieldElement === el}
                            className={styles.debugPillBtn}
                            key={el}
                            onClick={() =>
                              patchDraft({
                                constructFieldElement:
                                  draft.constructFieldElement === el
                                    ? null
                                    : el,
                              })
                            }
                            type="button"
                          >
                            {el}
                          </button>
                        ))}
                      </div>
                    </>
                  ) : null}
                </>
              ) : null}

              {draft.abilityFamily === "burst-zone" ? (
                <>
                  <strong className={styles.debugSubhead}>Effect type</strong>
                  <div className={styles.debugRowGroup}>
                    {(
                      [
                        ["aoe-burst", "AoE Burst"],
                        ["lightning-zap", "Lightning Zap"],
                        ["ground-zone", "Ground Zone"],
                        ["apply-mark", "Apply Mark"],
                        ["detonate-marks", "Detonate Marks"],
                      ] as Array<[BurstZoneMode, string]>
                    ).map(([mode, label]) => (
                      <button
                        aria-pressed={draft.burstZoneMode === mode}
                        className={styles.debugPillBtn}
                        key={mode}
                        onClick={() => patchDraft({ burstZoneMode: mode })}
                        type="button"
                      >
                        {label}
                      </button>
                    ))}
                  </div>

                  {draft.burstZoneMode === "ground-zone" ? (
                    <div className={styles.debugRowGroup}>
                      {(["flame", "poison", "web"] as const).map((zk) => (
                        <button
                          aria-pressed={draft.groundZoneKind === zk}
                          className={styles.debugPillBtn}
                          key={zk}
                          onClick={() => patchDraft({ groundZoneKind: zk })}
                          type="button"
                        >
                          {zk}
                        </button>
                      ))}
                    </div>
                  ) : null}

                  {draft.burstZoneMode === "apply-mark" ? (
                    <div className={styles.debugRowGroup}>
                      {MARK_OPTIONS.map((mk) => (
                        <button
                          aria-pressed={draft.markKind === mk}
                          className={styles.debugPillBtn}
                          key={mk}
                          onClick={() => patchDraft({ markKind: mk })}
                          type="button"
                        >
                          {mk}
                        </button>
                      ))}
                    </div>
                  ) : null}

                  <strong className={styles.debugSubhead}>
                    Radius (
                    {(draft.burstZoneMode === "lightning-zap"
                      ? Math.max(3, draft.burstRadius)
                      : draft.burstRadius
                    ).toFixed(1)}
                    u)
                  </strong>
                  <input
                    aria-label="Effect radius"
                    max={6}
                    min={draft.burstZoneMode === "lightning-zap" ? 3 : 1.5}
                    onChange={(e) =>
                      patchDraft({ burstRadius: Number(e.target.value) })
                    }
                    step={0.5}
                    type="range"
                    value={
                      draft.burstZoneMode === "lightning-zap"
                        ? Math.max(3, draft.burstRadius)
                        : draft.burstRadius
                    }
                  />

                  {draft.burstZoneMode !== "apply-mark" &&
                    draft.burstZoneMode !== "detonate-marks" && (
                      <>
                        <strong className={styles.debugSubhead}>
                          Status applied (order matters)
                        </strong>
                        {(() => {
                          const areaSelected = mergeSelectedStatuses(
                            draft.areaImpactStatuses,
                            draft.zoneStatus,
                          );
                          return (
                            <AllStatusesGrid
                              onToggle={(stKey) =>
                                patchDraft({
                                  areaImpactStatuses: toggleDraftKey(
                                    areaSelected,
                                    stKey,
                                  ),
                                  zoneStatus:
                                    draft.zoneStatus === stKey
                                      ? null
                                      : draft.zoneStatus,
                                })
                              }
                              selected={areaSelected}
                            />
                          );
                        })()}
                      </>
                    )}
                </>
              ) : null}

              {draft.abilityFamily === "defense" ? (
                <>
                  <strong className={styles.debugSubhead}>
                    Defense &amp; buffs (20)
                  </strong>
                  <div className={styles.debugRowGroup}>
                    {(
                      [
                        [
                          "barrier",
                          "Shield + Thorns",
                          "35-HP shield + 10 contact thorns for 5s",
                        ],
                        [
                          "heal",
                          "Heal + Regen",
                          "Instant HP burst + 6 HP/s regen for 4s",
                        ],
                        [
                          "fortify",
                          "Damage Resist",
                          "45% less damage + 20 shield for 4s",
                        ],
                        [
                          "reflect-ward",
                          "Reflect",
                          "Bounces shots & melee back at 150%",
                        ],
                        [
                          "parry-stance",
                          "Parry",
                          "Blocks next hit, counters & refunds 15 MP",
                        ],
                        [
                          "cleanse",
                          "Cleanse",
                          "Clears debuffs + 3s immunity + 16 HP",
                        ],
                        [
                          "invulnerability",
                          "Invulnerable",
                          "Blocks all incoming damage for 1.8s",
                        ],
                        [
                          "frost-armor",
                          "Ice Shield",
                          "35% less damage + 25 shield; chills nearby & attackers",
                        ],
                        [
                          "denial-wave",
                          "Pushback Wave",
                          "Pushes foes back, clears shots, +15 shield",
                        ],
                        [
                          "death-ward",
                          "Last Stand",
                          "Next lethal hit restores 30% Max HP (8s)",
                        ],
                        [
                          "evasion-veil",
                          "Dodge Veil",
                          "+50% dodge for 4s; refunds +8 MP per dodge",
                        ],
                        [
                          "mana-shield",
                          "Mana Shield",
                          "Sends 50% incoming damage to MP for 5s",
                        ],
                        [
                          "temp-max-hp",
                          "Max Health Up",
                          "Temp +40 Max HP (+35%) for 8s + heals bonus",
                        ],
                        [
                          "haste",
                          "Move Speed Up",
                          "+50% max movement speed for 6s",
                        ],
                        [
                          "attack-haste",
                          "Attack Speed Up",
                          "+50% attack speed for 6s",
                        ],
                        [
                          "berserk",
                          "Attack Up",
                          "+40% ATK & +20% Crit Chance for 6s",
                        ],
                        ["iron-skin", "Defense Up", "+12 flat Defense for 6s"],
                        [
                          "heroic-tonic",
                          "All-Stats Brew",
                          "+25 HP, +25% spd/atk spd, +20% ATK, +6 DEF (5s)",
                        ],
                        [
                          "directional-shield",
                          "Front Shield",
                          "Moving 120° curved shield blocking frontal shots & hits",
                        ],
                        [
                          "orbiting-shields",
                          "Spinning Shields",
                          "3 spinning shield plates blocking incoming shots",
                        ],
                      ] as Array<[DefenseMode, string, string]>
                    ).map(([mode, label, hint]) => (
                      <button
                        aria-pressed={draft.defenseMode === mode}
                        className={styles.debugPillBtn}
                        data-hint={hint}
                        key={mode}
                        onClick={() => patchDraft({ defenseMode: mode })}
                        type="button"
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </>
              ) : null}

              {draft.abilityFamily === "aura-cast" ? (
                <>
                  <strong className={styles.debugSubhead}>
                    Aura to cast ({Object.keys(AURA_CATALOG).length})
                  </strong>
                  <div className={styles.debugRowGroup}>
                    {Object.values(AURA_CATALOG).map((aura) => (
                      <button
                        aria-pressed={draft.auraId === aura.id}
                        className={styles.debugPillBtn}
                        data-hint={aura.description}
                        key={aura.id}
                        onClick={() =>
                          patchDraft({ auraId: aura.id as AuraCatalogId })
                        }
                        type="button"
                      >
                        {aura.name}
                      </button>
                    ))}
                  </div>
                  <strong className={styles.debugSubhead}>
                    Aura tuning (optional)
                  </strong>
                  <div className={styles.debugControlRow}>
                    <label className={styles.debugNumLabel}>
                      <span>Size ×</span>
                      <input
                        max={2.5}
                        min={0.6}
                        onChange={(e) =>
                          patchDraft({ auraSizeMult: Number(e.target.value) })
                        }
                        step={0.1}
                        type="number"
                        value={draft.auraSizeMult}
                      />
                    </label>
                    <label className={styles.debugNumLabel}>
                      <span>Tick ×</span>
                      <input
                        max={2.5}
                        min={0.5}
                        onChange={(e) =>
                          patchDraft({
                            auraTickSpeedMult: Number(e.target.value),
                          })
                        }
                        step={0.1}
                        type="number"
                        value={draft.auraTickSpeedMult}
                      />
                    </label>
                    <label className={styles.debugNumLabel}>
                      <span>Power ×</span>
                      <input
                        max={3}
                        min={0.5}
                        onChange={(e) =>
                          patchDraft({
                            auraPotencyMult: Number(e.target.value),
                          })
                        }
                        step={0.1}
                        type="number"
                        value={draft.auraPotencyMult}
                      />
                    </label>
                  </div>
                  <strong className={styles.debugSubhead}>
                    Extra status on pulse (optional)
                  </strong>
                  <div className={styles.debugRowGroup}>
                    {STATUS_OPTIONS.map((st) => (
                      <button
                        aria-pressed={draft.auraExtraStatus === st}
                        className={styles.debugPillBtn}
                        data-hint={STATUS_HINTS[st]}
                        key={st}
                        onClick={() =>
                          patchDraft({
                            auraExtraStatus:
                              draft.auraExtraStatus === st ? null : st,
                          })
                        }
                        type="button"
                      >
                        {STATUS_CATALOG[st].label}
                      </button>
                    ))}
                  </div>
                </>
              ) : null}

              {draft.abilityFamily === "companion-skill" ? (
                <>
                  <strong className={styles.debugSubhead}>
                    Pack skill type
                  </strong>
                  <div className={styles.debugRowGroup}>
                    {(
                      [
                        [
                          "summon",
                          "Summon Ally",
                          "Call a companion with upgrades, statuses & bonds",
                        ],
                        [
                          "command",
                          "Pack Command",
                          "Mark a target & focus-fire with haste",
                        ],
                        [
                          "rally",
                          "Rally & Recall",
                          "Snap allies to formation, heal, cleanse & shield",
                        ],
                        [
                          "buff",
                          "Buff / Infuse",
                          "Boost pack & infuse attacks with elemental status",
                        ],
                        [
                          "sacrifice",
                          "Sacrifice Burst",
                          "Detonate weakest/temp ally for AoE blast & heal",
                        ],
                        [
                          "fuse",
                          "Fuse Pack",
                          "Merge 2+ allies into an Alpha Fused Giant",
                        ],
                        [
                          "possess",
                          "Possess Foe",
                          "Charm a nearby enemy to fight for your pack",
                        ],
                      ] as const
                    ).map(([mode, label, hint]) => (
                      <button
                        aria-pressed={draft.companionSkillMode === mode}
                        className={styles.debugPillBtn}
                        data-hint={hint}
                        key={mode}
                        onClick={() => patchDraft({ companionSkillMode: mode })}
                        type="button"
                      >
                        {label}
                      </button>
                    ))}
                  </div>

                  {draft.companionSkillMode === "summon" ||
                  draft.companionSkillMode === "rally" ? (
                    <PackFormationPicker
                      onSelect={(fk) => patchDraft({ packFormation: fk })}
                      selected={draft.packFormation}
                    />
                  ) : null}

                  {draft.companionSkillMode === "summon" ? (
                    <>
                      <strong className={styles.debugSubhead}>
                        Ally to summon
                      </strong>
                      <div className={styles.debugRowGroup}>
                        {(
                          Object.keys(
                            COMPANION_ARCHETYPES,
                          ) as CompanionArchetypeId[]
                        ).map((id) => {
                          const comp = COMPANION_ARCHETYPES[id];
                          return (
                            <button
                              aria-pressed={draft.summonId === id}
                              className={styles.debugPillBtn}
                              data-hint={comp.roleSummary}
                              key={id}
                              onClick={() => patchDraft({ summonId: id })}
                              type="button"
                            >
                              {comp.name} ({comp.combatRole})
                            </button>
                          );
                        })}
                      </div>

                      <strong className={styles.debugSubhead}>
                        Pack upgrades
                      </strong>
                      <div className={styles.debugRowGroup}>
                        {(
                          Object.keys(
                            COMPANION_MOD_LABELS,
                          ) as CompanionModPresetKey[]
                        ).map((k) => (
                          <button
                            aria-pressed={draft.companionModKeys.includes(k)}
                            className={styles.debugPillBtn}
                            data-hint={COMPANION_MOD_LABELS[k].hint}
                            key={k}
                            onClick={() =>
                              patchDraft({
                                companionModKeys: toggleDraftKey(
                                  draft.companionModKeys,
                                  k,
                                ),
                              })
                            }
                            type="button"
                          >
                            {COMPANION_MOD_LABELS[k].label}
                          </button>
                        ))}
                      </div>

                      {COMPANION_ARCHETYPES[draft.summonId].combatRole ===
                      "ranged" ? (
                        <CompanionRangedInheritancePicker
                          onToggle={(rk) =>
                            patchDraft({
                              companionRangedKeys: toggleDraftKey(
                                draft.companionRangedKeys,
                                rk,
                              ),
                            })
                          }
                          selected={draft.companionRangedKeys}
                        />
                      ) : null}
                    </>
                  ) : null}

                  {draft.companionSkillMode === "buff" ? (
                    <>
                      <strong className={styles.debugSubhead}>
                        Buff to apply
                      </strong>
                      <div className={styles.debugRowGroup}>
                        {(["frenzy", "haste", "shield"] as const).map((bk) => (
                          <button
                            aria-pressed={draft.companionBuffKind === bk}
                            className={styles.debugPillBtn}
                            key={bk}
                            onClick={() =>
                              patchDraft({ companionBuffKind: bk })
                            }
                            type="button"
                          >
                            {bk}
                          </button>
                        ))}
                      </div>
                    </>
                  ) : null}

                  {draft.companionSkillMode === "summon" ||
                  draft.companionSkillMode === "buff" ? (
                    <>
                      <strong className={styles.debugSubhead}>
                        Status infusion (primes reactions)
                      </strong>
                      <div className={styles.debugRowGroup}>
                        {STATUS_OPTIONS.map((st) => (
                          <button
                            aria-pressed={draft.companionStatuses.includes(st)}
                            className={styles.debugPillBtn}
                            data-hint={STATUS_HINTS[st]}
                            key={st}
                            onClick={() =>
                              patchDraft({
                                companionStatuses: toggleDraftKey(
                                  draft.companionStatuses,
                                  st,
                                ),
                              })
                            }
                            type="button"
                          >
                            {STATUS_CATALOG[st].label}
                          </button>
                        ))}
                      </div>
                    </>
                  ) : null}

                  <CompanionRelationDetails
                    onToggle={(rKey) =>
                      patchDraft({
                        companionRelationKeys: toggleDraftKey(
                          draft.companionRelationKeys,
                          rKey,
                        ),
                      })
                    }
                    selected={draft.companionRelationKeys}
                  />
                </>
              ) : null}

              <strong className={styles.debugSubhead}>
                Resource &amp; risk-reward ({ALL_RESOURCE_MECHANIC_KEYS.length})
              </strong>
              <div className={styles.debugRowGroup}>
                {ALL_RESOURCE_MECHANIC_KEYS.map((rKey) => {
                  const meta = RESOURCE_MECHANIC_CATALOG[rKey];
                  const active = draft.resourceKeys.includes(rKey);
                  return (
                    <button
                      aria-pressed={active}
                      className={styles.debugPillBtn}
                      data-hint={meta.hint}
                      key={rKey}
                      onClick={() =>
                        patchDraft({
                          resourceKeys: toggleDraftKey(
                            draft.resourceKeys,
                            rKey,
                          ),
                        })
                      }
                      type="button"
                    >
                      {meta.label}
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}

          {!searchQuery && step === "configure" && draft.root === "item" ? (
            <div className={styles.debugSection}>
              <strong className={styles.debugSubhead}>Flat stats</strong>
              <div className={styles.debugControlRow}>
                <label className={styles.debugNumLabel}>
                  <span>+ATK</span>
                  <input
                    max={50}
                    min={0}
                    onChange={(e) =>
                      patchDraft({ itemAttackBonus: Number(e.target.value) })
                    }
                    type="number"
                    value={draft.itemAttackBonus}
                  />
                </label>
                <label className={styles.debugNumLabel}>
                  <span>+HP</span>
                  <input
                    max={200}
                    min={0}
                    onChange={(e) =>
                      patchDraft({ itemHpBonus: Number(e.target.value) })
                    }
                    step={5}
                    type="number"
                    value={draft.itemHpBonus}
                  />
                </label>
                <label className={styles.debugNumLabel}>
                  <span>+SPD</span>
                  <input
                    max={3}
                    min={0}
                    onChange={(e) =>
                      patchDraft({ itemSpeedBonus: Number(e.target.value) })
                    }
                    step={0.2}
                    type="number"
                    value={draft.itemSpeedBonus}
                  />
                </label>
              </div>
              <strong className={styles.debugSubhead}>
                Effects (optional · expand a group)
              </strong>
              <details open={draft.itemPassiveIds.length > 0}>
                <summary>
                  Passive Effects · {draft.itemPassiveIds.length}
                </summary>
                <div className={styles.debugRowGroup}>
                  {Object.values(PASSIVE_CATALOG).map((p) => (
                    <button
                      aria-pressed={draft.itemPassiveIds.includes(
                        p.id as PassiveCatalogId,
                      )}
                      className={styles.debugPillBtn}
                      data-hint={p.description}
                      {...lockProps(locks.unique("itemPassiveIds", p.id))}
                      key={p.id}
                      onClick={() =>
                        patchDraft({
                          itemPassiveIds: toggleDraftKey(
                            draft.itemPassiveIds,
                            p.id as PassiveCatalogId,
                          ),
                        })
                      }
                      type="button"
                    >
                      {p.name}
                    </button>
                  ))}
                </div>
              </details>
              <details open={draft.itemTriggerIds.length > 0}>
                <summary>
                  Reactive Triggers · {draft.itemTriggerIds.length}
                </summary>
                <div className={styles.debugRowGroup}>
                  {Object.values(PASSIVE_TRIGGER_CATALOG).map((t) => (
                    <button
                      aria-pressed={draft.itemTriggerIds.includes(
                        t.id as PassiveTriggerId,
                      )}
                      className={styles.debugPillBtn}
                      data-hint={t.description}
                      {...lockProps(locks.unique("itemTriggerIds", t.id))}
                      key={t.id}
                      onClick={() =>
                        patchDraft({
                          itemTriggerIds: toggleDraftKey(
                            draft.itemTriggerIds,
                            t.id as PassiveTriggerId,
                          ),
                        })
                      }
                      type="button"
                    >
                      {t.name}
                    </button>
                  ))}
                </div>
              </details>
              <details open={draft.itemCooldownLoopIds.length > 0}>
                <summary>
                  Cooldown Loops · {draft.itemCooldownLoopIds.length}
                </summary>
                <div className={styles.debugRowGroup}>
                  {Object.values(COOLDOWN_LOOP_CATALOG).map((loop) => (
                    <button
                      aria-pressed={draft.itemCooldownLoopIds.includes(
                        loop.id as CooldownLoopId,
                      )}
                      className={styles.debugPillBtn}
                      data-hint={loop.description}
                      {...lockProps(
                        locks.unique("itemCooldownLoopIds", loop.id),
                      )}
                      key={loop.id}
                      onClick={() =>
                        patchDraft({
                          itemCooldownLoopIds: toggleDraftKey(
                            draft.itemCooldownLoopIds,
                            loop.id as CooldownLoopId,
                          ),
                        })
                      }
                      type="button"
                    >
                      {loop.name}
                    </button>
                  ))}
                </div>
              </details>
              <details open={draft.itemRangedKeys.length > 0}>
                <summary>
                  Attach Ranged Mods · {draft.itemRangedKeys.length}
                </summary>
                <div className={styles.debugRowGroup}>
                  {(Object.keys(RANGED_PRESET_LABELS) as RangedPresetKey[]).map(
                    (key) => (
                      <button
                        aria-pressed={draft.itemRangedKeys.includes(key)}
                        className={styles.debugPillBtn}
                        data-hint={RANGED_PRESET_LABELS[key].hint}
                        {...lockProps(locks.ranged(key, true))}
                        key={key}
                        onClick={() =>
                          patchDraft({
                            itemRangedKeys: selectModifier(
                              draft.itemRangedKeys,
                              key,
                              flightGroups,
                            ),
                          })
                        }
                        type="button"
                      >
                        {RANGED_PRESET_LABELS[key].label}
                      </button>
                    ),
                  )}
                </div>
              </details>
              <details open={draft.itemMeleeKeys.length > 0}>
                <summary>
                  Attach Melee Mods · {draft.itemMeleeKeys.length}
                </summary>
                <div className={styles.debugRowGroup}>
                  {(Object.keys(MELEE_PRESET_LABELS) as MeleePresetKey[]).map(
                    (key) => (
                      <button
                        aria-pressed={draft.itemMeleeKeys.includes(key)}
                        className={styles.debugPillBtn}
                        data-hint={MELEE_PRESET_LABELS[key].hint}
                        {...lockProps(locks.melee(key, true))}
                        key={key}
                        onClick={() =>
                          patchDraft({
                            itemMeleeKeys: selectModifier(
                              draft.itemMeleeKeys,
                              key,
                              strikeGroups,
                            ),
                          })
                        }
                        type="button"
                      >
                        {MELEE_PRESET_LABELS[key].label}
                      </button>
                    ),
                  )}
                </div>
              </details>
              <details open={draft.itemAuraIds.length > 0}>
                <summary>Attach Aura · {draft.itemAuraIds.length}</summary>
                <div className={styles.debugRowGroup}>
                  {Object.values(AURA_CATALOG).map((aura) => (
                    <button
                      aria-pressed={draft.itemAuraIds.includes(
                        aura.id as AuraCatalogId,
                      )}
                      className={styles.debugPillBtn}
                      data-hint={aura.description}
                      key={aura.id}
                      onClick={() =>
                        patchDraft({
                          itemAuraIds: toggleDraftKey(
                            draft.itemAuraIds,
                            aura.id as AuraCatalogId,
                          ),
                        })
                      }
                      type="button"
                    >
                      {aura.name}
                    </button>
                  ))}
                </div>
              </details>
              <details open={draft.itemCompanionModKeys.length > 0}>
                <summary>
                  Attach Companion Mods · {draft.itemCompanionModKeys.length}
                </summary>
                <div className={styles.debugRowGroup}>
                  {(
                    Object.keys(COMPANION_MOD_LABELS) as CompanionModPresetKey[]
                  ).map((key) => (
                    <button
                      aria-pressed={draft.itemCompanionModKeys.includes(key)}
                      className={styles.debugPillBtn}
                      data-hint={COMPANION_MOD_LABELS[key].hint}
                      key={key}
                      onClick={() =>
                        patchDraft({
                          itemCompanionModKeys: toggleDraftKey(
                            draft.itemCompanionModKeys,
                            key,
                          ),
                        })
                      }
                      type="button"
                    >
                      {COMPANION_MOD_LABELS[key].label}
                    </button>
                  ))}
                </div>
              </details>
            </div>
          ) : null}

          {!searchQuery &&
          step === "configure" &&
          draft.root === "companion" ? (
            <div className={styles.debugSection}>
              <strong className={styles.debugSubhead}>Ally type</strong>
              <div className={styles.debugRowGroup}>
                {(
                  Object.keys(COMPANION_ARCHETYPES) as CompanionArchetypeId[]
                ).map((id) => {
                  const c = COMPANION_ARCHETYPES[id];
                  return (
                    <button
                      {...lockProps(locks.ally(id))}
                      aria-pressed={draft.companionArchetypeId === id}
                      className={styles.debugPillBtn}
                      data-hint={c.roleSummary}
                      key={id}
                      onClick={() => patchDraft({ companionArchetypeId: id })}
                      type="button"
                    >
                      {c.name} ({c.combatRole})
                    </button>
                  );
                })}
              </div>

              <PackFormationPicker
                onSelect={(fk) => patchDraft({ packFormation: fk })}
                selected={draft.packFormation}
              />

              {COMPANION_ARCHETYPES[draft.companionArchetypeId].combatRole ===
              "ranged" ? (
                <CompanionRangedInheritancePicker
                  onToggle={(rk) =>
                    patchDraft({
                      companionRangedKeys: toggleDraftKey(
                        draft.companionRangedKeys,
                        rk,
                      ),
                    })
                  }
                  selected={draft.companionRangedKeys}
                />
              ) : null}

              <strong className={styles.debugSubhead}>Pack upgrades</strong>
              <p className={styles.debugHint}>
                These upgrades affect the entire pack, including future summons.
              </p>
              <div className={styles.debugRowGroup}>
                {(
                  Object.keys(COMPANION_MOD_LABELS) as CompanionModPresetKey[]
                ).map((k) => (
                  <button
                    aria-pressed={draft.companionModKeys.includes(k)}
                    {...lockProps(locks.pack(k))}
                    className={styles.debugPillBtn}
                    data-hint={COMPANION_MOD_LABELS[k].hint}
                    key={k}
                    onClick={() =>
                      patchDraft({
                        companionModKeys: toggleDraftKey(
                          draft.companionModKeys,
                          k,
                        ),
                      })
                    }
                    type="button"
                  >
                    {COMPANION_MOD_LABELS[k].label}
                  </button>
                ))}
              </div>

              <strong className={styles.debugSubhead}>
                Statuses allies apply
              </strong>
              <div className={styles.debugRowGroup}>
                {STATUS_OPTIONS.map((st) => (
                  <button
                    aria-pressed={draft.companionStatuses.includes(st)}
                    {...lockProps(locks.packStatus(st))}
                    className={styles.debugPillBtn}
                    data-hint={STATUS_HINTS[st]}
                    key={st}
                    onClick={() =>
                      patchDraft({
                        companionStatuses: toggleDraftKey(
                          draft.companionStatuses,
                          st,
                        ),
                      })
                    }
                    type="button"
                  >
                    {STATUS_CATALOG[st].label}
                  </button>
                ))}
              </div>

              <strong className={styles.debugSubhead}>
                Starting buff (optional)
              </strong>
              <div className={styles.debugRowGroup}>
                {(["frenzy", "haste", "shield"] as const).map((bk) => (
                  <button
                    aria-pressed={draft.companionBuffKind === bk}
                    className={styles.debugPillBtn}
                    key={bk}
                    onClick={() =>
                      patchDraft({
                        companionBuffKind:
                          draft.companionBuffKind === bk ? null : bk,
                      })
                    }
                    type="button"
                  >
                    {bk}
                  </button>
                ))}
              </div>
              <CompanionRelationDetails
                onToggle={(rKey) =>
                  patchDraft({
                    companionRelationKeys: toggleDraftKey(
                      draft.companionRelationKeys,
                      rKey,
                    ),
                  })
                }
                selected={draft.companionRelationKeys}
              />
            </div>
          ) : null}

          {!searchQuery && step === "configure" && draft.root === "aura" ? (
            <div className={styles.debugSection}>
              <strong className={styles.debugSubhead}>Aura type</strong>
              <div className={styles.debugRowGroup}>
                {Object.values(AURA_CATALOG).map((aura) => (
                  <button
                    aria-pressed={draft.auraId === aura.id}
                    className={styles.debugPillBtn}
                    data-hint={aura.description}
                    key={aura.id}
                    onClick={() =>
                      patchDraft({ auraId: aura.id as AuraCatalogId })
                    }
                    type="button"
                  >
                    {aura.name}
                  </button>
                ))}
              </div>

              <strong className={styles.debugSubhead}>Strength</strong>
              <div className={styles.debugControlRow}>
                <label className={styles.debugNumLabel}>
                  <span>Size ×</span>
                  <input
                    max={2.5}
                    min={0.6}
                    onChange={(e) =>
                      patchDraft({ auraSizeMult: Number(e.target.value) })
                    }
                    step={0.1}
                    type="number"
                    value={draft.auraSizeMult}
                  />
                </label>
                <label className={styles.debugNumLabel}>
                  <span>Tick ×</span>
                  <input
                    max={2.5}
                    min={0.5}
                    onChange={(e) =>
                      patchDraft({ auraTickSpeedMult: Number(e.target.value) })
                    }
                    step={0.1}
                    type="number"
                    value={draft.auraTickSpeedMult}
                  />
                </label>
                <label className={styles.debugNumLabel}>
                  <span>Power ×</span>
                  <input
                    max={3}
                    min={0.5}
                    onChange={(e) =>
                      patchDraft({ auraPotencyMult: Number(e.target.value) })
                    }
                    step={0.1}
                    type="number"
                    value={draft.auraPotencyMult}
                  />
                </label>
              </div>

              <strong className={styles.debugSubhead}>
                Extra status (optional)
              </strong>
              <div className={styles.debugRowGroup}>
                {STATUS_OPTIONS.map((st) => (
                  <button
                    aria-pressed={draft.auraExtraStatus === st}
                    {...lockProps(locks.auraStatus(st))}
                    className={styles.debugPillBtn}
                    data-hint={STATUS_HINTS[st]}
                    key={st}
                    onClick={() =>
                      patchDraft({
                        auraExtraStatus:
                          draft.auraExtraStatus === st ? null : st,
                      })
                    }
                    type="button"
                  >
                    {STATUS_CATALOG[st].label}
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          {!searchQuery && step === "configure" && draft.root === "enemy" ? (
            <div className={styles.debugSection}>
              <strong className={styles.debugSubhead}>Enemy type</strong>
              <div className={styles.debugRowGroup}>
                {(
                  [
                    ["slime", "Ink Slime"],
                    ["sprite", "Bramble Sprite"],
                    ["meadow-boss", "Meadow Golem"],
                  ] as Array<[EnemyArchetype["kind"], string]>
                ).map(([kind, label]) => (
                  <button
                    aria-pressed={draft.enemyKind === kind}
                    className={styles.debugPillBtn}
                    key={kind}
                    onClick={() => patchDraft({ enemyKind: kind })}
                    type="button"
                  >
                    {label}
                  </button>
                ))}
              </div>

              <strong className={styles.debugSubhead}>Variant & count</strong>
              <div className={styles.debugRowGroup}>
                <button
                  aria-pressed={draft.enemyAlpha}
                  className={styles.debugPillBtn}
                  onClick={() => patchDraft({ enemyAlpha: !draft.enemyAlpha })}
                  type="button"
                >
                  Alpha Variant
                </button>
                {([1, 3, 5] as const).map((cnt) => (
                  <button
                    aria-pressed={draft.enemyCount === cnt}
                    className={styles.debugPillBtn}
                    key={cnt}
                    onClick={() => patchDraft({ enemyCount: cnt })}
                    type="button"
                  >
                    ×{cnt}
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          {/* D1 Recipe & Nested Effect Editor (Advanced editor) */}
          {!searchQuery && step === "recipe-editor" ? (
            <>
              <div className={styles.advancedBar}>
                <button
                  className={styles.debugMiniBtn}
                  onClick={() => setStep("configure")}
                  type="button"
                >
                  <ArrowLeft aria-hidden="true" size={12} /> Simple build
                </button>
                {subtree ? (
                  <button
                    className={styles.debugMiniBtn}
                    onClick={() => setSubtree(null)}
                    type="button"
                  >
                    Preview entire recipe
                  </button>
                ) : null}
              </div>
              <PowerRecipeEditorPanel
                actionFeedback={
                  statusNote
                    ? {
                        kind: statusNote.startsWith("Cannot") ? "error" : "ok",
                        message: statusNote,
                      }
                    : null
                }
                canRedo={library.canRedo()}
                canUndo={library.canUndo()}
                diagnostics={
                  previewOnly
                    ? [
                        {
                          featureId: "online",
                          kind: "incompatible",
                          message: "Live changes are disabled in online rooms.",
                        },
                      ]
                    : []
                }
                equippedMovementName={getEquippedMovementAbility(g)?.name}
                focusFeatureId={focusedFeatureId}
                gear={g}
                onEquipMovement={handleEquipActiveMovement}
                onEquipSlot={handleEquipActiveRecipe}
                onPreviewSubtree={setSubtree}
                onRecipeChange={handleRecipeChange}
                onRedo={() => {
                  const r = library.redo();
                  if (r.ok) {
                    setSubtree(null);
                    setCustomRecipe(r.data);
                  }
                }}
                onSelectNavItem={(id) => {
                  if (id === "loadout") setStep(id);
                }}
                onTestCastInRun={handleTestCastActiveRecipe}
                onUndo={() => {
                  const r = library.undo();
                  if (r.ok) {
                    setSubtree(null);
                    setCustomRecipe(r.data);
                  }
                }}
                recipe={activeRecipe}
                slotOccupancy={{
                  0: getEquippedAbilityInSlot(g, 0)?.name,
                  1: getEquippedAbilityInSlot(g, 1)?.name,
                  2: getEquippedAbilityInSlot(g, 2)?.name,
                  3: getEquippedAbilityInSlot(g, 3)?.name,
                }}
                statContext={g}
              />
            </>
          ) : null}

          {!searchQuery && step === "loot-items" ? (
            <PowerLabLootPanel
              disabled={previewOnly}
              onDropItemInWorld={(item, quantity) => {
                const pos = stateRef.current.position;
                const dropPoint = {
                  x: pos.x + stateRef.current.facing * 2.0,
                  y: pos.y + (Math.random() - 0.5) * 1.1,
                };
                mutate(
                  (cur) => spawnWorldLootPickup(cur, item, dropPoint, quantity),
                  `Dropped ${item.name} ×${quantity} ${zone === "home" ? "in Haven Town" : "nearby"}`,
                );
              }}
              onGrantItemToPack={(item, quantity) => {
                mutate((cur) => {
                  const res = addItemToBackpack(
                    getBackpackState(cur),
                    item,
                    quantity,
                  );
                  return {
                    ...cur,
                    backpack: res.backpack,
                  };
                }, `Added ${item.name} ×${quantity} to Pack`);
              }}
              onOpenPack={
                onOpenPack
                  ? () => {
                      onClose();
                      onOpenPack();
                    }
                  : undefined
              }
              onSpawnRandomBundle={(count, category) => {
                const pos = stateRef.current.position;
                mutate(
                  (cur) => {
                    const res = spawnRandomLootBundle(cur, pos, count, {
                      category,
                      radius: count > 1 ? 2.2 : 1.9,
                    });
                    return res.gameplay;
                  },
                  `Spawned ${count} random ${category ?? "loot"} ${count === 1 ? "item" : "items"} ${zone === "home" ? "in Haven Town" : "nearby"}`,
                );
              }}
              zone={zone}
            />
          ) : null}

          {!searchQuery && step === "weapons-gems" ? (
            <PowerLabWeaponGemPanel
              disabled={previewOnly}
              onDropGemInWorld={(gem) => {
                const pos = stateRef.current.position;
                const dropPoint = {
                  x: pos.x + stateRef.current.facing * 2.1,
                  y: pos.y + (Math.random() - 0.5) * 1.1,
                };
                mutate(
                  (cur) => spawnWorldGemPickup(cur, gem.id, dropPoint),
                  `Dropped ${gem.name} in world`,
                );
              }}
              onDropWeaponInWorld={(weapon) => {
                const pos = stateRef.current.position;
                const dropPoint = {
                  x: pos.x + stateRef.current.facing * 2.2,
                  y: pos.y + (Math.random() - 0.5) * 1.1,
                };
                mutate(
                  (cur) => spawnWorldWeaponPickup(cur, weapon.id, dropPoint),
                  `Dropped ${weapon.name} in world`,
                );
              }}
              onOpenWeaponForge={
                onOpenWeaponForge
                  ? () => {
                      onClose();
                      onOpenWeaponForge();
                    }
                  : undefined
              }
            />
          ) : null}

          {!searchQuery && step === "foundations" && (
            <FoundationsExplorer onSelectFeature={openFeature} />
          )}

          {/* Active Loadout & Balance Inspector */}
          {!searchQuery && step === "loadout" ? (
            <div className={styles.debugSection} data-variant="run">
              <strong className={styles.debugSubhead}>Movement (Space)</strong>
              <div className={styles.debugRunSlots}>
                {(() => {
                  const moveAb = getEquippedMovementAbility(g);
                  return (
                    <button
                      aria-label={
                        moveAb
                          ? `Edit ${moveAb.name} equipped on Space`
                          : "Swap default Dodge equipped on Space"
                      }
                      className={styles.debugRunSlotBtn}
                      data-active={editingSlot === "movement"}
                      onClick={loadEquippedMovement}
                      type="button"
                    >
                      <span>Space · {moveAb ? "Edit" : "Swap"}</span>
                      <strong>{moveAb?.name ?? "Dodge (default)"}</strong>
                      <small>
                        {moveAb
                          ? resolveEvolutionAbilityDescription(
                              moveAb.id,
                              moveAb.description,
                            )
                          : "Quick buffered dash with i-frames."}
                      </small>
                    </button>
                  );
                })()}
                {getEquippedMovementAbility(g) ? (
                  <button
                    className={styles.debugMiniBtn}
                    disabled={previewOnly}
                    onClick={resetMovementToDefault}
                    type="button"
                  >
                    <RotateCcw aria-hidden="true" size={12} /> Reset to default
                    Dodge
                  </button>
                ) : null}
              </div>

              <strong className={styles.debugSubhead}>Hotbar</strong>
              <div className={styles.debugRunSlots}>
                {HOTBAR_SLOT_INDICES.map((i) => {
                  const a = getEquippedAbilityInSlot(g, i);
                  const label = HOTBAR_SLOT_LABELS[i];
                  if (!a) {
                    return (
                      <div data-empty="true" key={i}>
                        <span>{label}</span>
                        <strong>Empty</strong>
                        <small>Equip something from Build or Recipe.</small>
                      </div>
                    );
                  }
                  return (
                    <button
                      aria-label={`Edit ${a.name} equipped on ${label}`}
                      className={styles.debugRunSlotBtn}
                      data-active={editingSlot === i}
                      key={i}
                      onClick={() => loadEquippedSlot(i)}
                      type="button"
                    >
                      <span>{label} · Edit</span>
                      <strong>{a.name}</strong>
                      <small>{a.description}</small>
                    </button>
                  );
                })}
              </div>

              <strong className={styles.debugSubhead}>Balance snapshot</strong>
              <div className={styles.debugMetricGrid}>
                <div>
                  <span>Melee DPS</span>
                  <strong>{balance.expectedMeleeDps}</strong>
                </div>
                <div>
                  <span>Effective HP</span>
                  <strong>{balance.effectiveHp}</strong>
                </div>
                <div>
                  <span>Time to kill · Slime</span>
                  <strong>{balance.ttkSlimeSeconds}s</strong>
                </div>
                <div>
                  <span>Time to kill · Boss</span>
                  <strong>{balance.ttkBossSeconds}s</strong>
                </div>
              </div>

              <strong className={styles.debugSubhead}>What's active</strong>
              <div className={styles.debugMetricGrid}>
                {(
                  [
                    ["Items", g.collectedItems.length],
                    ["Passives", g.passives.length],
                    ["Triggers", g.passiveTriggers.length],
                    ["Cooldown loops", g.cooldownRefundRules.length],
                    ["Auras", g.activeAuras.length],
                    ["Ranged mods", g.rangedModifiers.length],
                    ["Melee mods", g.meleeModifiers.length],
                    ["Companions", `${g.companions.length}/${g.maxCompanions}`],
                  ] as const
                ).map(([label, value]) => (
                  <div key={label}>
                    <span>{label}</span>
                    <strong>{value}</strong>
                  </div>
                ))}
              </div>

              <div>
                <button
                  className={styles.debugMiniBtn}
                  disabled={previewOnly}
                  onClick={clearAllBuild}
                  title="Unequip abilities and remove every sandbox modifier, aura and companion"
                  type="button"
                >
                  <RotateCcw aria-hidden="true" size={12} /> Clear sandbox build
                </button>
              </div>
              {statusNote ? (
                <div className={styles.debugStatusToast} role="status">
                  {statusNote}
                </div>
              ) : null}
            </div>
          ) : null}
        </div>

        {showPreview ? (
          <PowerStudy {...lab.studyProps} draft={draft} key="lab">
            <ArenaScenarioControls
              compact={true}
              displayFlags={lab.inspectorProps.displayFlags}
              isPaused={lab.inspectorProps.isPaused ?? false}
              onDisplayFlagsChange={lab.inspectorProps.onDisplayFlagsChange}
              onPauseToggle={lab.inspectorProps.onPauseToggle}
              onPlaybackSpeedChange={lab.inspectorProps.onPlaybackSpeedChange}
              onRepeatCast={lab.inspectorProps.onRepeatCast}
              onReset={lab.inspectorProps.onReset}
              onRespawnTargets={lab.inspectorProps.onRespawnTargets}
              onScenarioChange={setArenaScenario}
              onSingleStep={lab.inspectorProps.onSingleStep}
              playbackSpeed={lab.inspectorProps.playbackSpeed ?? 1}
              scenario={arenaScenario}
            />
          </PowerStudy>
        ) : null}
      </div>
      {/* Sticky Preview & Summon Footer */}
      {!searchQuery && step === "configure" ? (
        <footer className={styles.debugFooter}>
          <div className={styles.debugSummaryRow}>
            {(() => {
              let draftIconSrc: string | undefined;
              if (draft.root === "ability") {
                if (draft.abilityFamily === "melee") {
                  draftIconSrc = getWeaponIconSrc(draft.meleeWeapon);
                } else if (draft.abilityFamily === "ranged") {
                  draftIconSrc = getWeaponIconSrc(draft.rangedWeapon);
                } else if (draft.abilityFamily === "beam") {
                  draftIconSrc = getWeaponIconSrc("prism-staff");
                }
              }
              if (draftIconSrc) {
                return (
                  <span className={styles.debugSummaryIcon}>
                    {/* biome-ignore lint/performance/noImgElement: static hand-drawn weapon icon under public/the-wanderers/weapons/ */}
                    <img
                      alt=""
                      aria-hidden="true"
                      height={28}
                      src={draftIconSrc}
                      width={28}
                    />
                  </span>
                );
              }
              return (
                <span
                  className={styles.debugSummaryDot}
                  style={{ background: summary.color }}
                />
              );
            })()}
            <div className={styles.debugSummaryText}>
              <strong>{summary.title}</strong>
              <span>
                {summary.tags.join(" · ")}
                {previewBudget ? ` · ${previewBudget}` : ""}
              </span>
            </div>
          </div>

          {locks.action && (
            <strong className={styles.debugHint} role="status">
              {locks.action}. Deselect the highlighted trait.
            </strong>
          )}
          {!locks.action && statusNote ? (
            <div className={styles.debugStatusToast} role="status">
              {statusNote}
            </div>
          ) : null}

          {draft.root === "ability" && draft.abilityFamily === "movement" ? (
            <div className={styles.debugFooterActions}>
              <fieldset className={styles.debugSlotGroup}>
                <legend>Equip movement slot</legend>
                {(() => {
                  const currentMove = getEquippedMovementAbility(g);
                  const isEditingMove = editingSlot === "movement";
                  return (
                    <>
                      <button
                        className={styles.debugPrimaryBtn}
                        data-editing={isEditingMove}
                        disabled={previewOnly || Boolean(locks.action)}
                        onClick={equipBuiltMovementAbility}
                        title={
                          currentMove
                            ? `Replace ${currentMove.name} on Space`
                            : "Replace default Dodge on Space"
                        }
                        type="button"
                      >
                        <strong>
                          {isEditingMove ? "Save Space" : "Space"}
                        </strong>
                        <small>{currentMove?.name ?? "Dodge (default)"}</small>
                      </button>
                      {currentMove ? (
                        <button
                          className={styles.debugMiniBtn}
                          disabled={previewOnly}
                          onClick={resetMovementToDefault}
                          title="Revert Space back to the default Dodge dash"
                          type="button"
                        >
                          <RotateCcw aria-hidden="true" size={12} /> Default
                          Dodge
                        </button>
                      ) : null}
                    </>
                  );
                })()}
              </fieldset>
            </div>
          ) : null}

          {draft.root === "ability" && draft.abilityFamily !== "movement" ? (
            <div className={styles.debugFooterActions}>
              <button
                className={styles.debugPrimaryBtn}
                disabled={previewOnly || Boolean(locks.action)}
                onClick={dropBuiltAbilityInWorld}
                title={`Spawn ${summary.title} as a world pickup nearby`}
                type="button"
              >
                Spawn
              </button>
            </div>
          ) : null}
        </footer>
      ) : null}
    </dialog>
  );
}
