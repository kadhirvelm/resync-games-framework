import type { PowerRecipe } from "@resync-game-framework/api";
import { getWeaponIconSrc } from "../../data/weaponVisualSet";
import type { ActiveAbilityDefinition } from "../abilities";
import type { BeamPresetKey } from "../beamSkills";
import {
  DEFAULT_PUNCH_ABILITY,
  HOTBAR_SLOT_INDICES,
  isHotbarSlotUnlocked,
  isWeaponHotbarSlot,
  setEquippedAbilityAtSlot,
} from "../gameplayLoop";
import type { GameplayState, HotbarSlotIndex } from "../gameplayTypes";
import type { ExtendedMeleeBehaviorKind } from "../meleeBehaviors";
import type { MeleeWeaponKind } from "../meleeSkills";
import { draftToPowerRecipe } from "../powerLab/compiler";
import {
  createDefaultPowerRegistry,
  type PowerNodeRegistry,
} from "../powerLab/registry";
import { buildAbilityDefinitionFromRecipe } from "../powerLab/simulationAdapter";
import {
  checkNodeCompatibility,
  createEmptyGearContext,
  validateEffectivePowerRecipe,
} from "../powerLab/validation";
import type { ExtendedProjectileBehaviorKind } from "../projectileBehaviors";
import type { RangedWeaponKind } from "../rangedProjectiles";
import {
  createDefaultSandboxDraft,
  type MeleePresetKey,
  type RangedPresetKey,
  type SandboxDraft,
} from "../sandboxBuilder";
import { ELEMENTAL_REACTIONS, type ExtendedStatusId } from "../statusReactions";
import type { GridPoint } from "../wandererSimulation";
import {
  getWeaponBaseById,
  getWeaponGemById,
  STARTER_WEAPON_BASE_ID,
} from "./catalog";
import {
  type GemSlotCompatibility,
  type GemUnslotCheck,
  MAX_WEAPON_GEM_SOCKETS,
  WEAPON_GEM_SOCKET_INDICES,
  type WeaponArsenalState,
  type WeaponGemDefinition,
  type WeaponGemInstance,
  type WeaponGemSocketIndex,
  type WeaponGemSockets,
  type WeaponInstance,
  type WorldGemPickup,
  type WorldWeaponPickup,
} from "./types";

/**
 * Creates a fresh `WeaponArsenalState` containing the starter base weapon
 * equipped on LMB (slot 0) and an empty gem pouch.
 * @returns Initialized weapon arsenal state
 */
export function createInitialWeaponArsenal(): WeaponArsenalState {
  const starterBase = getWeaponBaseById(STARTER_WEAPON_BASE_ID);
  const starterWeapon: WeaponInstance = {
    baseId: STARTER_WEAPON_BASE_ID,
    color: starterBase?.color ?? "#ea580c",
    equippedSlot: 0,
    family: starterBase?.family ?? "melee",
    instanceId: "wpn-1",
    name: starterBase?.name ?? "Punch",
    sockets: [null, null, null],
    weaponKey: starterBase?.weaponKey ?? "punch",
  };
  return {
    gemPouch: [],
    nextInstanceId: 2,
    weapons: [starterWeapon],
  };
}

/**
 * Returns the player's `WeaponArsenalState`, lazily initializing a default
 * starter arsenal if the state predates weapon-gem tracking.
 * @param gameplay - Current gameplay state
 * @returns Non-null `WeaponArsenalState`
 */
export function getWeaponArsenal(gameplay: GameplayState): WeaponArsenalState {
  return gameplay.weaponArsenal ?? createInitialWeaponArsenal();
}

/**
 * Returns the list of installed `WeaponGemDefinition`s on a weapon (in socket order).
 * @param weapon - Weapon instance to inspect
 * @returns Resolved installed gem blueprints
 */
export function getInstalledGemDefinitions(
  weapon: WeaponInstance,
): WeaponGemDefinition[] {
  const defs: WeaponGemDefinition[] = [];
  for (const socket of weapon.sockets) {
    if (!socket) continue;
    const def = getWeaponGemById(socket.gemId);
    if (def) defs.push(def);
  }
  return defs;
}

/**
 * Counts how many of a weapon's 3 sockets are currently occupied.
 * @param weapon - Weapon instance to inspect
 * @returns Number of installed gems (`0..3`)
 */
export function getInstalledGemCount(weapon: WeaponInstance): number {
  let count = 0;
  for (const socket of weapon.sockets) {
    if (socket !== null) count += 1;
  }
  return count;
}

/**
 * Finds the first empty socket index (`0`, `1`, or `2`), or `null` if all 3 are full.
 * @param weapon - Weapon instance to inspect
 * @returns Empty socket index or `null`
 */
export function findFirstEmptySocket(
  weapon: WeaponInstance,
): WeaponGemSocketIndex | null {
  for (const idx of WEAPON_GEM_SOCKET_INDICES) {
    if (weapon.sockets[idx] === null) return idx;
  }
  return null;
}

/**
 * Returns any Elemental Reactions formed by the status gems currently installed
 * on `weapon`.
 * @param weapon - Weapon instance to inspect
 * @returns Matching elemental reaction labels and summaries
 */
export function getWeaponElementalReactions(
  weapon: WeaponInstance,
): Array<{ effectSummary: string; id: string; label: string }> {
  const statusKeys = new Set<string>();
  for (const def of getInstalledGemDefinitions(weapon)) {
    if (def.kind === "status") {
      statusKeys.add(def.key);
    }
  }
  if (statusKeys.size < 2) return [];
  const matches: Array<{ effectSummary: string; id: string; label: string }> =
    [];
  for (const reaction of ELEMENTAL_REACTIONS) {
    if (
      statusKeys.has(reaction.primary) &&
      statusKeys.has(reaction.secondary)
    ) {
      matches.push({
        effectSummary: reaction.effectSummary,
        id: reaction.id,
        label: reaction.label,
      });
    }
  }
  return matches;
}

/**
 * Finds whether a candidate status gem forms an Elemental Reaction with any
 * status gem already installed on `weapon`.
 */
function findCandidateElementalSynergy(
  weapon: WeaponInstance,
  candidateGem: WeaponGemDefinition,
  ignoreSocketIndex?: WeaponGemSocketIndex,
): string | null {
  if (candidateGem.kind !== "status") return null;
  const installedStatuses = new Set<string>();
  for (const idx of WEAPON_GEM_SOCKET_INDICES) {
    if (idx === ignoreSocketIndex) continue;
    const sock = weapon.sockets[idx];
    if (!sock) continue;
    const def = getWeaponGemById(sock.gemId);
    if (def?.kind === "status") installedStatuses.add(def.key);
  }
  for (const reaction of ELEMENTAL_REACTIONS) {
    if (
      reaction.primary === candidateGem.key &&
      installedStatuses.has(reaction.secondary)
    ) {
      return reaction.label;
    }
    if (
      reaction.symmetric &&
      reaction.secondary === candidateGem.key &&
      installedStatuses.has(reaction.primary)
    ) {
      return reaction.label;
    }
  }
  return null;
}

/**
 * Converts a `WeaponInstance` and its installed gems into a `SandboxDraft`
 * suitable for compilation through the canonical Power Lab compiler.
 * @param weapon - Weapon instance with 0..3 installed gems
 * @returns Canonical `SandboxDraft`
 */
export function weaponToSandboxDraft(weapon: WeaponInstance): SandboxDraft {
  const baseDef = getWeaponBaseById(weapon.baseId);
  const draft = createDefaultSandboxDraft();
  const installed = getInstalledGemDefinitions(weapon);

  draft.root = "ability";
  draft.abilityFamily = weapon.family;
  draft.abilityCooldown = baseDef?.baseCooldown ?? 0.55;
  draft.abilityManaCost = baseDef?.baseManaCost ?? 0;

  if (weapon.family === "melee") {
    draft.meleeWeapon = weapon.weaponKey as MeleeWeaponKind;
    draft.meleeKeys = [];
    draft.meleeBehaviorKeys = [];
    draft.meleeImpactStatuses = [];
    for (const gem of installed) {
      if (gem.kind === "melee-preset") {
        draft.meleeKeys.push(gem.key as MeleePresetKey);
      } else if (gem.kind === "melee-behavior") {
        draft.meleeBehaviorKeys.push(gem.key as ExtendedMeleeBehaviorKind);
      } else if (gem.kind === "status") {
        draft.meleeImpactStatuses.push(gem.key as ExtendedStatusId);
      }
    }
  } else if (weapon.family === "ranged") {
    draft.rangedWeapon = weapon.weaponKey as RangedWeaponKind;
    draft.rangedKeys = [];
    draft.projectileBehaviorKeys = [];
    draft.rangedImpactStatuses = [];
    for (const gem of installed) {
      if (gem.kind === "ranged-preset") {
        draft.rangedKeys.push(gem.key as RangedPresetKey);
      } else if (gem.kind === "proj-behavior") {
        draft.projectileBehaviorKeys.push(
          gem.key as ExtendedProjectileBehaviorKind,
        );
      } else if (gem.kind === "status") {
        draft.rangedImpactStatuses.push(gem.key as ExtendedStatusId);
      }
    }
  } else {
    draft.beamWidth = baseDef?.baseBeamWidth ?? 0.7;
    draft.beamKeys = [];
    draft.beamImpactStatuses = [];
    for (const gem of installed) {
      if (gem.kind === "beam-preset") {
        draft.beamKeys.push(gem.key as BeamPresetKey);
      } else if (gem.kind === "status") {
        draft.beamImpactStatuses.push(gem.key as ExtendedStatusId);
      }
    }
  }

  // Slight mana adjustment when slotting high-impact gems into zero-cost melee weapons
  if (installed.length > 0 && draft.abilityManaCost === 0) {
    const hasHeavyGem = installed.some(
      (g) => g.kind === "melee-behavior" || g.kind === "status",
    );
    if (hasHeavyGem) {
      draft.abilityManaCost = 4 * installed.length;
    }
  }

  return draft;
}

/**
 * Compiles a `WeaponInstance` (base weapon + 0..3 installed gems) into a
 * canonical `PowerRecipe` with friendly weapon+gem naming and accent color.
 * @param weapon - Weapon instance to compile
 * @returns Compiled `PowerRecipe`
 */
export function compileWeaponToRecipe(weapon: WeaponInstance): PowerRecipe {
  const draft = weaponToSandboxDraft(weapon);
  const recipe = draftToPowerRecipe(draft, `weapon-${weapon.instanceId}`);
  const installed = getInstalledGemDefinitions(weapon);
  const gemShortNames = installed.map((g) => g.name.replace(/ Gem$/, ""));
  const displayName =
    gemShortNames.length > 0
      ? `${weapon.name} · ${gemShortNames.join(" + ")}`
      : weapon.name;
  const displayDesc =
    gemShortNames.length > 0
      ? `${weapon.name} forged with ${gemShortNames.join(", ")}.`
      : (getWeaponBaseById(weapon.baseId)?.description ?? recipe.description);
  const accentColor = installed[0]?.color ?? weapon.color;
  const passiveGemNodes = installed
    .filter((gem) => gem.kind === "passive")
    .map((gem, idx) => ({
      category: "passive" as const,
      featureId: gem.featureId,
      nodeId: `weapon-${weapon.instanceId}-passive-${idx}`,
      originMode: "impact-point" as const,
      params: {},
      stackingMode: "refresh-duration" as const,
      targetMode: "self" as const,
      timing: "on-hit" as const,
    }));

  return {
    ...recipe,
    description: displayDesc,
    name: displayName,
    nodes:
      passiveGemNodes.length > 0
        ? [...recipe.nodes, ...passiveGemNodes]
        : recipe.nodes,
    presentation: {
      ...recipe.presentation,
      accentColor,
    },
  };
}

/**
 * Compiles a `WeaponInstance` into a playable `ActiveAbilityDefinition` ready
 * to equip onto any hotbar slot (`LMB`, `RMB`, `Q`, `E`).
 * @param weapon - Weapon instance to compile
 * @returns Playable `ActiveAbilityDefinition`
 */
export function compileWeaponToAbility(
  weapon: WeaponInstance,
): ActiveAbilityDefinition {
  const recipe = compileWeaponToRecipe(weapon);
  const ability = buildAbilityDefinitionFromRecipe(recipe);
  const iconUrl = getWeaponIconSrc(weapon.weaponKey);
  return {
    ...ability,
    iconUrl: iconUrl ?? ability.iconUrl,
    weaponKey: weapon.weaponKey,
  };
}

/**
 * Evaluates whether `gemDef` can be validly installed into `weapon` without
 * violating family restrictions, duplicate rules, socket limits, or any
 * Power Lab compatibility / prerequisite invariant.
 * @param weapon - Target weapon instance
 * @param gemDef - Candidate gem blueprint
 * @param targetSocketIndex - Optional specific socket to test (replaces that socket if occupied)
 * @param registry - Optional Power Lab node registry (defaults to canonical registry)
 * @returns Structured compatibility verdict (`allowed`, `kind`, `reason`, optional `synergyLabel`)
 */
export function checkGemCompatibilityForWeapon(
  weapon: WeaponInstance,
  gemDef: WeaponGemDefinition,
  targetSocketIndex?: WeaponGemSocketIndex,
  registry: PowerNodeRegistry = createDefaultPowerRegistry(),
): GemSlotCompatibility {
  // 1. Weapon family check
  if (!gemDef.compatibleFamilies.includes(weapon.family)) {
    const allowedFamilies = gemDef.compatibleFamilies
      .map((f) => `${f.charAt(0).toUpperCase()}${f.slice(1)}`)
      .join(" / ");
    return {
      allowed: false,
      kind: "family-mismatch",
      reason: `Only fits ${allowedFamilies} weapons.`,
    };
  }

  // 2. Duplicate feature check (excluding the socket being replaced)
  for (const idx of WEAPON_GEM_SOCKET_INDICES) {
    if (idx === targetSocketIndex) continue;
    const sock = weapon.sockets[idx];
    if (!sock) continue;
    const existing = getWeaponGemById(sock.gemId);
    if (existing && existing.featureId === gemDef.featureId) {
      return {
        allowed: false,
        kind: "duplicate",
        reason: `${gemDef.name} is already installed in socket ${idx + 1}.`,
      };
    }
  }

  // 3. Socket capacity check
  const resolvedSocket =
    targetSocketIndex !== undefined
      ? targetSocketIndex
      : findFirstEmptySocket(weapon);
  if (resolvedSocket === null) {
    return {
      allowed: false,
      kind: "sockets-full",
      reason: `All ${MAX_WEAPON_GEM_SOCKETS} gem sockets are full. Unslot a gem first.`,
    };
  }

  // 4. Power Lab validation engine check (incompatibilities + prerequisites)
  const baseSockets: WeaponGemSockets = [...weapon.sockets];
  baseSockets[resolvedSocket] = null;
  const weaponWithoutTarget: WeaponInstance = {
    ...weapon,
    sockets: baseSockets,
  };
  const baseRecipe = compileWeaponToRecipe(weaponWithoutTarget);
  const gearContext = createEmptyGearContext();

  const nodeCheck = checkNodeCompatibility(
    baseRecipe,
    gemDef.featureId,
    gearContext,
    registry,
  );
  if (!nodeCheck.allowed) {
    return {
      allowed: false,
      kind: nodeCheck.kind === "requires" ? "requires" : "incompatible",
      reason: nodeCheck.reason,
    };
  }

  // Also validate the full compiled candidate weapon recipe so multi-node rules always hold
  const candidateSockets: WeaponGemSockets = [...baseSockets];
  candidateSockets[resolvedSocket] = {
    gemId: gemDef.id,
    instanceId: "preview-gem",
  };
  const candidateRecipe = compileWeaponToRecipe({
    ...weapon,
    sockets: candidateSockets,
  });
  const fullReport = validateEffectivePowerRecipe(
    candidateRecipe,
    gearContext,
    { entryPath: "ui", registry },
  );
  const firstBlocking = fullReport.blockingDiagnostics[0];
  if (firstBlocking) {
    return {
      allowed: false,
      kind: firstBlocking.kind === "requires" ? "requires" : "incompatible",
      reason: firstBlocking.message,
    };
  }

  // 5. Highlight synergies & elemental reactions!
  const reactionLabel = findCandidateElementalSynergy(
    weapon,
    gemDef,
    targetSocketIndex,
  );
  if (reactionLabel) {
    return {
      allowed: true,
      kind: "synergy",
      reason: `Triggers ${reactionLabel} Elemental Reaction!`,
      synergyLabel: reactionLabel,
    };
  }
  if (nodeCheck.kind === "synergy") {
    return {
      allowed: true,
      kind: "synergy",
      reason: nodeCheck.reason,
      synergyLabel: "Synergy",
    };
  }

  return {
    allowed: true,
    kind: "compatible",
    reason: "Compatible with this weapon.",
  };
}

/**
 * Checks whether removing the gem in `socketIndex` leaves all remaining
 * installed gems valid (no broken `requires` prerequisites).
 * @param weapon - Weapon instance
 * @param socketIndex - Socket to check removing
 * @param registry - Optional Power Lab node registry
 * @returns Safety decision with human-readable explanation when blocked
 */
export function checkGemUnslotSafety(
  weapon: WeaponInstance,
  socketIndex: WeaponGemSocketIndex,
  registry: PowerNodeRegistry = createDefaultPowerRegistry(),
): GemUnslotCheck {
  const existing = weapon.sockets[socketIndex];
  if (!existing) {
    return { allowed: true, reason: "Socket is already empty." };
  }
  const nextSockets: WeaponGemSockets = [...weapon.sockets];
  nextSockets[socketIndex] = null;
  const candidateRecipe = compileWeaponToRecipe({
    ...weapon,
    sockets: nextSockets,
  });
  const report = validateEffectivePowerRecipe(
    candidateRecipe,
    createEmptyGearContext(),
    { entryPath: "ui", registry },
  );
  const brokenReq = report.blockingDiagnostics.find(
    (d) => d.kind === "requires",
  );
  if (brokenReq) {
    const removedDef = getWeaponGemById(existing.gemId);
    const removedLabel = removedDef?.name ?? "this gem";
    return {
      allowed: false,
      reason: `Another installed gem depends on ${removedLabel}. ${brokenReq.message}`,
    };
  }
  return { allowed: true, reason: "Safe to unslot." };
}

/**
 * Returns the hotbar ability representing `weapon`, keeping an un-gemmed
 * starter `Punch` bound to `DEFAULT_PUNCH_ABILITY` so it retains its 3-hit
 * jab-cross-haymaker combo, Dash-Strike cancel, and attack buffering.
 * @param weapon - Weapon instance to bind to a hotbar slot
 * @returns Hotbar `ActiveAbilityDefinition`
 */
export function weaponToHotbarAbility(
  weapon: WeaponInstance,
): ActiveAbilityDefinition {
  if (
    weapon.baseId === STARTER_WEAPON_BASE_ID &&
    getInstalledGemCount(weapon) === 0
  ) {
    return DEFAULT_PUNCH_ABILITY;
  }
  return compileWeaponToAbility(weapon);
}

/**
 * Synchronizes an equipped weapon's compiled ability onto its bound hotbar slot.
 */
function syncWeaponToHotbarIfEquipped(
  gameplay: GameplayState,
  weapon: WeaponInstance,
): GameplayState {
  if (weapon.equippedSlot === null) return gameplay;
  const ability = weaponToHotbarAbility(weapon);
  return setEquippedAbilityAtSlot(gameplay, weapon.equippedSlot, ability);
}

/**
 * Installs a loose gem from `gemPouch` into `weaponInstanceId` if compatible.
 * Enforces all Power Lab compatibility & prerequisite rules and immediately
 * recompiles the weapon's hotbar ability when equipped.
 * @param gameplay - Current gameplay state
 * @param weaponInstanceId - Target owned weapon instance ID
 * @param gemInstanceId - Owned loose gem instance ID in `gemPouch`
 * @param socketIndex - Optional explicit socket index (`0..2`)
 * @returns Operation result with updated `gameplay` and status `message`
 */
export function installGemIntoWeapon(
  gameplay: GameplayState,
  weaponInstanceId: string,
  gemInstanceId: string,
  socketIndex?: WeaponGemSocketIndex,
): { gameplay: GameplayState; message: string; ok: boolean } {
  const arsenal = getWeaponArsenal(gameplay);
  const weaponIdx = arsenal.weapons.findIndex(
    (w) => w.instanceId === weaponInstanceId,
  );
  if (weaponIdx < 0) {
    return { gameplay, message: "Weapon not found in arsenal.", ok: false };
  }
  const gemIdx = arsenal.gemPouch.findIndex(
    (g) => g.instanceId === gemInstanceId,
  );
  if (gemIdx < 0) {
    return { gameplay, message: "Gem not found in pouch.", ok: false };
  }

  const weapon = arsenal.weapons[weaponIdx];
  const gemInstance = arsenal.gemPouch[gemIdx];
  if (!weapon || !gemInstance) {
    return { gameplay, message: "Weapon or gem not found.", ok: false };
  }
  const gemDef = getWeaponGemById(gemInstance.gemId);
  if (!gemDef) {
    return { gameplay, message: "Unknown gem definition.", ok: false };
  }

  const targetSocket =
    socketIndex !== undefined ? socketIndex : findFirstEmptySocket(weapon);
  if (targetSocket === null) {
    return {
      gameplay,
      message: `All ${MAX_WEAPON_GEM_SOCKETS} sockets are full. Unslot a gem first.`,
      ok: false,
    };
  }

  const compat = checkGemCompatibilityForWeapon(weapon, gemDef, targetSocket);
  if (!compat.allowed) {
    return { gameplay, message: compat.reason, ok: false };
  }

  const displacedGem = weapon.sockets[targetSocket];
  const nextSockets: WeaponGemSockets = [...weapon.sockets];
  nextSockets[targetSocket] = gemInstance;

  const nextWeapon: WeaponInstance = {
    ...weapon,
    sockets: nextSockets,
  };
  const nextWeapons = [...arsenal.weapons];
  nextWeapons[weaponIdx] = nextWeapon;

  const nextPouch = arsenal.gemPouch.filter(
    (g) => g.instanceId !== gemInstanceId,
  );
  if (displacedGem) {
    nextPouch.push(displacedGem);
  }

  let nextGameplay: GameplayState = {
    ...gameplay,
    weaponArsenal: {
      ...arsenal,
      gemPouch: nextPouch,
      weapons: nextWeapons,
    },
  };
  nextGameplay = syncWeaponToHotbarIfEquipped(nextGameplay, nextWeapon);

  const synergySuffix = compat.synergyLabel ? ` (${compat.synergyLabel}!)` : "";
  return {
    gameplay: nextGameplay,
    message: `Installed ${gemDef.name} into ${weapon.name}${synergySuffix}.`,
    ok: true,
  };
}

/**
 * Removes the gem at `socketIndex` from `weaponInstanceId` and returns it to
 * `gemPouch`, blocking if another installed gem requires it.
 * @param gameplay - Current gameplay state
 * @param weaponInstanceId - Target owned weapon instance ID
 * @param socketIndex - Socket index (`0..2`) to clear
 * @returns Operation result with updated `gameplay` and status `message`
 */
export function uninstallGemFromWeapon(
  gameplay: GameplayState,
  weaponInstanceId: string,
  socketIndex: WeaponGemSocketIndex,
): { gameplay: GameplayState; message: string; ok: boolean } {
  const arsenal = getWeaponArsenal(gameplay);
  const weaponIdx = arsenal.weapons.findIndex(
    (w) => w.instanceId === weaponInstanceId,
  );
  if (weaponIdx < 0) {
    return { gameplay, message: "Weapon not found in arsenal.", ok: false };
  }
  const weapon = arsenal.weapons[weaponIdx];
  if (!weapon) {
    return { gameplay, message: "Weapon not found in arsenal.", ok: false };
  }
  const existing = weapon.sockets[socketIndex];
  if (!existing) {
    return { gameplay, message: "Socket is already empty.", ok: false };
  }

  const safety = checkGemUnslotSafety(weapon, socketIndex);
  if (!safety.allowed) {
    return { gameplay, message: safety.reason, ok: false };
  }

  const nextSockets: WeaponGemSockets = [...weapon.sockets];
  nextSockets[socketIndex] = null;
  const nextWeapon: WeaponInstance = {
    ...weapon,
    sockets: nextSockets,
  };
  const nextWeapons = [...arsenal.weapons];
  nextWeapons[weaponIdx] = nextWeapon;

  const removedDef = getWeaponGemById(existing.gemId);
  let nextGameplay: GameplayState = {
    ...gameplay,
    weaponArsenal: {
      ...arsenal,
      gemPouch: [...arsenal.gemPouch, existing],
      weapons: nextWeapons,
    },
  };
  nextGameplay = syncWeaponToHotbarIfEquipped(nextGameplay, nextWeapon);

  return {
    gameplay: nextGameplay,
    message: `Removed ${removedDef?.name ?? "gem"} from ${weapon.name}.`,
    ok: true,
  };
}

/**
 * Equips an owned weapon into an unlocked hotbar slot (`0..3` = LMB, RMB, Q, E),
 * compiling its current base + installed gems into the active hotbar ability.
 * Any unlocked slot may hold a weapon (including replacing an evolution ability).
 * @param gameplay - Current gameplay state
 * @param weaponInstanceId - Weapon instance to equip
 * @param slotIndex - Target hotbar slot (`0..3`)
 * @returns Updated gameplay state
 */
export function equipWeaponToSlot(
  gameplay: GameplayState,
  weaponInstanceId: string,
  slotIndex: HotbarSlotIndex,
): GameplayState {
  if (!isWeaponHotbarSlot(slotIndex)) return gameplay;
  if (!isHotbarSlotUnlocked(gameplay, slotIndex)) return gameplay;
  const arsenal = getWeaponArsenal(gameplay);
  const target = arsenal.weapons.find((w) => w.instanceId === weaponInstanceId);
  if (!target) return gameplay;
  if (target.equippedSlot !== null && target.equippedSlot !== slotIndex) {
    gameplay = unequipWeaponFromSlot(gameplay, weaponInstanceId);
  }
  const currentArsenal = getWeaponArsenal(gameplay);
  const nextWeapons = currentArsenal.weapons.map((w) => {
    if (w.instanceId === weaponInstanceId) {
      return { ...w, equippedSlot: slotIndex };
    }
    if (w.equippedSlot === slotIndex) {
      return { ...w, equippedSlot: null };
    }
    return w;
  });

  const updatedTarget = nextWeapons.find(
    (w) => w.instanceId === weaponInstanceId,
  );
  const nextGameplay: GameplayState = {
    ...gameplay,
    weaponArsenal: {
      ...currentArsenal,
      weapons: nextWeapons,
    },
  };
  if (!updatedTarget) return nextGameplay;
  return setEquippedAbilityAtSlot(
    nextGameplay,
    slotIndex,
    weaponToHotbarAbility(updatedTarget),
  );
}

/**
 * Unequips an owned weapon from its current hotbar slot (restoring default
 * Punch on LMB if slot 0 is cleared).
 * @param gameplay - Current gameplay state
 * @param weaponInstanceId - Weapon instance to unequip
 * @returns Updated gameplay state
 */
export function unequipWeaponFromSlot(
  gameplay: GameplayState,
  weaponInstanceId: string,
): GameplayState {
  const arsenal = getWeaponArsenal(gameplay);
  const target = arsenal.weapons.find((w) => w.instanceId === weaponInstanceId);
  if (!target || target.equippedSlot === null) return gameplay;

  const prevSlot = target.equippedSlot;
  const nextWeapons = arsenal.weapons.map((w) =>
    w.instanceId === weaponInstanceId ? { ...w, equippedSlot: null } : w,
  );
  const nextGameplay: GameplayState = {
    ...gameplay,
    weaponArsenal: {
      ...arsenal,
      weapons: nextWeapons,
    },
  };
  if (prevSlot === 0) {
    return setEquippedAbilityAtSlot(nextGameplay, 0, DEFAULT_PUNCH_ABILITY);
  }
  const nextSlotMap = { ...(nextGameplay.equippedAbilitySlotMap ?? {}) };
  delete nextSlotMap[prevSlot];
  const dense: ActiveAbilityDefinition[] = [];
  for (const idx of HOTBAR_SLOT_INDICES) {
    const ab = nextSlotMap[idx];
    if (ab) dense.push(ab);
  }
  const nextPowerLab = nextGameplay.powerLab
    ? {
        ...nextGameplay.powerLab,
        equippedRecipes: Object.fromEntries(
          Object.entries(nextGameplay.powerLab.equippedRecipes).filter(
            ([k]) => Number(k) !== prevSlot,
          ),
        ),
      }
    : nextGameplay.powerLab;
  return {
    ...nextGameplay,
    equippedAbilities: dense,
    equippedAbilitySlotMap: nextSlotMap,
    powerLab: nextPowerLab,
  };
}

/**
 * Moves a weapon or equipped ability (including the evolution class ability)
 * from `fromSlot` to `toSlot`, or swaps the two slots when `toSlot` is
 * already occupied (Noita-style drag-to-reorder across all 4 hotbar slots).
 * @param gameplay - Current gameplay state
 * @param fromSlot - Source hotbar slot (`0..3`)
 * @param toSlot - Destination hotbar slot (`0..3`)
 * @returns Updated gameplay state with reordered hotbar bindings
 */
export function moveOrSwapWeaponHotbarSlot(
  gameplay: GameplayState,
  fromSlot: HotbarSlotIndex,
  toSlot: HotbarSlotIndex,
): GameplayState {
  if (fromSlot === toSlot) return gameplay;
  if (!isWeaponHotbarSlot(fromSlot) || !isWeaponHotbarSlot(toSlot)) {
    return gameplay;
  }
  if (
    !isHotbarSlotUnlocked(gameplay, fromSlot) ||
    !isHotbarSlotUnlocked(gameplay, toSlot)
  ) {
    return gameplay;
  }
  const arsenal = getWeaponArsenal(gameplay);
  const fromWeapon = arsenal.weapons.find((w) => w.equippedSlot === fromSlot);
  const toWeapon = arsenal.weapons.find((w) => w.equippedSlot === toSlot);
  const fromAbility = gameplay.equippedAbilitySlotMap?.[fromSlot];
  const toAbility = gameplay.equippedAbilitySlotMap?.[toSlot];
  if (!fromWeapon && !fromAbility) return gameplay;

  const nextWeapons = arsenal.weapons.map((w) => {
    if (fromWeapon && w.instanceId === fromWeapon.instanceId) {
      return { ...w, equippedSlot: toSlot };
    }
    if (toWeapon && w.instanceId === toWeapon.instanceId) {
      return { ...w, equippedSlot: fromSlot };
    }
    return w;
  });

  const updatedFrom = fromWeapon
    ? nextWeapons.find((w) => w.instanceId === fromWeapon.instanceId)
    : undefined;
  const updatedTo = toWeapon
    ? nextWeapons.find((w) => w.instanceId === toWeapon.instanceId)
    : undefined;

  let nextGameplay: GameplayState = {
    ...gameplay,
    weaponArsenal: {
      ...arsenal,
      weapons: nextWeapons,
    },
  };

  const clearSlot = (
    state: GameplayState,
    slot: HotbarSlotIndex,
  ): GameplayState => {
    const nextSlotMap = { ...(state.equippedAbilitySlotMap ?? {}) };
    delete nextSlotMap[slot];
    const dense: ActiveAbilityDefinition[] = [];
    for (const idx of HOTBAR_SLOT_INDICES) {
      const ab = nextSlotMap[idx];
      if (ab) dense.push(ab);
    }
    const nextPowerLab = state.powerLab
      ? {
          ...state.powerLab,
          equippedRecipes: Object.fromEntries(
            Object.entries(state.powerLab.equippedRecipes).filter(
              ([k]) => Number(k) !== slot,
            ),
          ),
        }
      : state.powerLab;
    return {
      ...state,
      equippedAbilities: dense,
      equippedAbilitySlotMap: nextSlotMap,
      powerLab: nextPowerLab,
    };
  };

  if (updatedFrom) {
    nextGameplay = setEquippedAbilityAtSlot(
      nextGameplay,
      toSlot,
      weaponToHotbarAbility(updatedFrom),
    );
  } else if (fromAbility) {
    nextGameplay = setEquippedAbilityAtSlot(nextGameplay, toSlot, fromAbility);
  } else {
    nextGameplay = clearSlot(nextGameplay, toSlot);
  }

  if (updatedTo) {
    nextGameplay = setEquippedAbilityAtSlot(
      nextGameplay,
      fromSlot,
      weaponToHotbarAbility(updatedTo),
    );
  } else if (toAbility) {
    nextGameplay = setEquippedAbilityAtSlot(nextGameplay, fromSlot, toAbility);
  } else {
    nextGameplay = clearSlot(nextGameplay, fromSlot);
  }

  return nextGameplay;
}

/**
 * Grants a new base weapon instance directly into the player's Weapon Arsenal.
 * Optionally equips it into the first free hotbar slot when `autoEquipFreeSlot` is true.
 * @param gameplay - Current gameplay state
 * @param baseId - Canonical base weapon ID (`melee:*`, `ranged:*`, `beam:*`)
 * @param options - Optional pre-installed gem IDs or auto-equip preference
 * @returns Updated gameplay state and newly created `WeaponInstance`
 */
export function grantWeaponToArsenal(
  gameplay: GameplayState,
  baseId: string,
  options?: {
    autoEquipFreeSlot?: boolean;
    equipSlot?: HotbarSlotIndex;
    preInstalledGemIds?: readonly string[];
  },
): { gameplay: GameplayState; weapon: WeaponInstance | null } {
  const baseDef = getWeaponBaseById(baseId);
  if (!baseDef) return { gameplay, weapon: null };

  const arsenal = getWeaponArsenal(gameplay);
  let nextId = arsenal.nextInstanceId;
  const instanceId = `wpn-${nextId}`;
  nextId += 1;

  const sockets: WeaponGemSockets = [null, null, null];
  const weapon: WeaponInstance = {
    baseId: baseDef.id,
    color: baseDef.color,
    equippedSlot: null,
    family: baseDef.family,
    instanceId,
    name: baseDef.name,
    sockets,
    weaponKey: baseDef.weaponKey,
  };

  // Validate any pre-installed gems so even preset pickups obey compatibility rules
  if (options?.preInstalledGemIds) {
    for (const gemId of options.preInstalledGemIds) {
      const gemDef = getWeaponGemById(gemId);
      if (!gemDef) continue;
      const openSocket = findFirstEmptySocket(weapon);
      if (openSocket === null) break;
      const check = checkGemCompatibilityForWeapon(weapon, gemDef, openSocket);
      if (!check.allowed) continue;
      weapon.sockets[openSocket] = {
        gemId: gemDef.id,
        instanceId: `gem-${nextId}`,
      };
      nextId += 1;
    }
  }

  let nextGameplay: GameplayState = {
    ...gameplay,
    weaponArsenal: {
      ...arsenal,
      nextInstanceId: nextId,
      weapons: [...arsenal.weapons, weapon],
    },
  };

  if (options?.equipSlot !== undefined) {
    nextGameplay = equipWeaponToSlot(
      nextGameplay,
      instanceId,
      options.equipSlot,
    );
  } else if (options?.autoEquipFreeSlot) {
    const usedSlots = new Set(
      nextGameplay.weaponArsenal?.weapons
        .map((w) => w.equippedSlot)
        .filter((s): s is HotbarSlotIndex => s !== null) ?? [],
    );
    const freeSlot = ([2, 3, 0] as HotbarSlotIndex[]).find(
      (s) => !usedSlots.has(s),
    );
    if (freeSlot !== undefined) {
      nextGameplay = equipWeaponToSlot(nextGameplay, instanceId, freeSlot);
    }
  }

  const finalWeapon =
    nextGameplay.weaponArsenal?.weapons.find(
      (w) => w.instanceId === instanceId,
    ) ?? weapon;
  return { gameplay: nextGameplay, weapon: finalWeapon };
}

/**
 * Grants a new loose gem directly into the player's Gem Pouch.
 * @param gameplay - Current gameplay state
 * @param gemId - Canonical gem ID (`gem:*`)
 * @returns Updated gameplay state and newly created `WeaponGemInstance`
 */
export function grantGemToPouch(
  gameplay: GameplayState,
  gemId: string,
): { gameplay: GameplayState; gem: WeaponGemInstance | null } {
  const gemDef = getWeaponGemById(gemId);
  if (!gemDef) return { gameplay, gem: null };

  const arsenal = getWeaponArsenal(gameplay);
  const gem: WeaponGemInstance = {
    gemId: gemDef.id,
    instanceId: `gem-${arsenal.nextInstanceId}`,
  };
  return {
    gameplay: {
      ...gameplay,
      weaponArsenal: {
        ...arsenal,
        gemPouch: [...arsenal.gemPouch, gem],
        nextInstanceId: arsenal.nextInstanceId + 1,
      },
    },
    gem,
  };
}

/**
 * Drops a glowing base-weapon pickup into the world at `point`.
 * @param gameplay - Current gameplay state
 * @param baseId - Canonical base weapon ID (`melee:*`, `ranged:*`, `beam:*`)
 * @param point - World coordinate to spawn the pickup
 * @param preInstalledGemIds - Optional gem IDs already seated in the weapon
 * @param resolvePoint - Optional collision resolver snapping the spawn out of walls
 * @returns Updated gameplay state containing the new `WorldWeaponPickup`
 */
export function spawnWorldWeaponPickup(
  gameplay: GameplayState,
  baseId: string,
  point: GridPoint,
  preInstalledGemIds?: readonly string[],
  resolvePoint?: (point: GridPoint) => GridPoint,
): GameplayState {
  if (!getWeaponBaseById(baseId)) return gameplay;
  const resolved = resolvePoint ? resolvePoint(point) : point;
  const pickup: WorldWeaponPickup = {
    baseId,
    id: `world-wpn-${gameplay.nextEffectId}`,
    point: { x: resolved.x, y: resolved.y },
    preInstalledGemIds,
  };
  return {
    ...gameplay,
    nextEffectId: gameplay.nextEffectId + 1,
    weaponPickups: [...(gameplay.weaponPickups ?? []), pickup],
  };
}

/**
 * Drops a glowing faceted gem pickup into the world at `point`.
 * @param gameplay - Current gameplay state
 * @param gemId - Canonical gem ID (`gem:*`)
 * @param point - World coordinate to spawn the pickup
 * @param resolvePoint - Optional collision resolver snapping the spawn out of walls
 * @returns Updated gameplay state containing the new `WorldGemPickup`
 */
export function spawnWorldGemPickup(
  gameplay: GameplayState,
  gemId: string,
  point: GridPoint,
  resolvePoint?: (point: GridPoint) => GridPoint,
): GameplayState {
  if (!getWeaponGemById(gemId)) return gameplay;
  const resolved = resolvePoint ? resolvePoint(point) : point;
  const pickup: WorldGemPickup = {
    gemId,
    id: `world-gem-${gameplay.nextEffectId}`,
    point: { x: resolved.x, y: resolved.y },
  };
  return {
    ...gameplay,
    gemPickups: [...(gameplay.gemPickups ?? []), pickup],
    nextEffectId: gameplay.nextEffectId + 1,
  };
}

/**
 * Drops an equipped or owned weapon out of the player's loadout onto the ground
 * at `dropPoint` (preserving its installed gems so it can be picked back up).
 * If the dropped weapon occupied LMB (slot `0`), LMB falls back to Punch.
 * @param gameplay - Current gameplay state
 * @param weaponInstanceId - Weapon instance to remove from the loadout
 * @param dropPoint - World coordinate where the dropped weapon pickup lands
 * @returns Updated gameplay state and status message
 */
export function dropWeaponFromLoadout(
  gameplay: GameplayState,
  weaponInstanceId: string,
  dropPoint: GridPoint,
): { gameplay: GameplayState; message: string; ok: boolean } {
  const arsenal = getWeaponArsenal(gameplay);
  const weapon = arsenal.weapons.find((w) => w.instanceId === weaponInstanceId);
  if (!weapon) {
    return { gameplay, message: "Weapon not found in loadout.", ok: false };
  }

  const installedGemIds = weapon.sockets
    .filter((s): s is WeaponGemInstance => s !== null)
    .map((s) => s.gemId);

  let nextGameplay =
    weapon.equippedSlot !== null
      ? unequipWeaponFromSlot(gameplay, weaponInstanceId)
      : gameplay;
  const afterUnequip = getWeaponArsenal(nextGameplay);
  let remainingWeapons = afterUnequip.weapons.filter(
    (w) => w.instanceId !== weaponInstanceId,
  );
  let nextInstanceId = afterUnequip.nextInstanceId;
  // Keep starter Punch represented in weaponArsenal whenever dropping a non-starter
  // weapon from LMB (slot 0) restores DEFAULT_PUNCH_ABILITY.
  if (
    weapon.equippedSlot === 0 &&
    weapon.baseId !== STARTER_WEAPON_BASE_ID &&
    !remainingWeapons.some((w) => w.equippedSlot === 0)
  ) {
    const existingStarterIdx = remainingWeapons.findIndex(
      (w) =>
        w.baseId === STARTER_WEAPON_BASE_ID &&
        w.sockets.every((s) => s === null),
    );
    if (existingStarterIdx >= 0) {
      remainingWeapons = remainingWeapons.map((w, idx) =>
        idx === existingStarterIdx ? { ...w, equippedSlot: 0 } : w,
      );
    } else {
      const starterBase = getWeaponBaseById(STARTER_WEAPON_BASE_ID);
      const hasWpn1 = remainingWeapons.some((w) => w.instanceId === "wpn-1");
      const starterId = hasWpn1 ? `wpn-${nextInstanceId}` : "wpn-1";
      if (hasWpn1) {
        nextInstanceId += 1;
      } else {
        nextInstanceId = Math.max(nextInstanceId, 2);
      }
      remainingWeapons = [
        {
          baseId: STARTER_WEAPON_BASE_ID,
          color: starterBase?.color ?? "#ea580c",
          equippedSlot: 0,
          family: starterBase?.family ?? "melee",
          instanceId: starterId,
          name: starterBase?.name ?? "Punch",
          sockets: [null, null, null],
          weaponKey: starterBase?.weaponKey ?? "punch",
        },
        ...remainingWeapons,
      ];
    }
  }
  const droppedPickup: WorldWeaponPickup = {
    baseId: weapon.baseId,
    id: `wpn-drop-${nextGameplay.nextEffectId}`,
    point: { ...dropPoint },
    preInstalledGemIds:
      installedGemIds.length > 0 ? installedGemIds : undefined,
  };
  nextGameplay = {
    ...nextGameplay,
    nextEffectId: nextGameplay.nextEffectId + 1,
    weaponArsenal: {
      ...afterUnequip,
      nextInstanceId,
      weapons: remainingWeapons,
    },
    weaponPickups: [...(nextGameplay.weaponPickups ?? []), droppedPickup],
  };

  return {
    gameplay: nextGameplay,
    message: `Dropped ${weapon.name} on the ground.`,
    ok: true,
  };
}

/**
 * Removes an installed gem from a weapon socket (checking prerequisite safety)
 * and drops it onto the ground at `dropPoint` instead of destroying it.
 * @param gameplay - Current gameplay state
 * @param weaponInstanceId - Weapon holding the gem
 * @param socketIndex - Socket slot (`0`, `1`, or `2`)
 * @param dropPoint - World coordinate where the dropped gem pickup lands
 * @returns Updated gameplay state and status message
 */
/** Sentinel weaponId targeting the player's `Space` movement ability sockets. */
export const MOVEMENT_WEAPON_TARGET_ID = "__movement__";

const MOVEMENT_GEM_NODE_PREFIX = "move-gem-";

/**
 * Returns the 3-socket tuple for the player's `Space` movement ability.
 * @param gameplay - Current gameplay state
 * @returns Fixed 3-element movement socket tuple
 */
export function getMovementGemSockets(
  gameplay: GameplayState,
): WeaponGemSockets {
  const existing = getWeaponArsenal(gameplay).movementSockets;
  if (existing) {
    return [existing[0] ?? null, existing[1] ?? null, existing[2] ?? null];
  }
  return [null, null, null];
}

/**
 * Recompiles a movement `ActiveAbilityDefinition` with any installed elemental
 * status gems (stripping previously injected `move-gem-*` nodes first so
 * upgrades and unslotting stay idempotent).
 * @param ability - Base or previously gem-augmented movement ability
 * @param sockets - Current 3 movement gem sockets
 * @returns Updated movement ability with gem nodes & reaction-ready recipe
 */
export function applyMovementGemsToAbility(
  ability: ActiveAbilityDefinition,
  sockets: WeaponGemSockets,
): ActiveAbilityDefinition {
  if (!ability.powerRecipe) return ability;
  const installed = sockets
    .map((s) => (s ? getWeaponGemById(s.gemId) : undefined))
    .filter((g): g is WeaponGemDefinition => Boolean(g));
  const baseNodes = ability.powerRecipe.nodes.filter(
    (n) => !n.nodeId.startsWith(MOVEMENT_GEM_NODE_PREFIX),
  );
  const gemNodes = installed.map((gem, idx) => ({
    category: (gem.kind === "status" ? "status" : "behavior") as
      | "behavior"
      | "status",
    featureId: gem.featureId,
    nodeId: `${MOVEMENT_GEM_NODE_PREFIX}${idx}-${gem.key}`,
    params: {},
    timing: (gem.kind === "status" ? "on-hit" : "on-cast") as
      | "on-cast"
      | "on-hit",
  }));
  const nextRecipe: PowerRecipe = {
    ...ability.powerRecipe,
    nodes: [...baseNodes, ...gemNodes],
  };
  return {
    ...ability,
    powerRecipe: nextRecipe,
  };
}

/**
 * Checks whether `gemDef` can legally be installed into the player's `Space`
 * movement ability, enforcing delivery compatibility, no duplicates, 3-socket
 * capacity, and full Power Lab validation rules.
 * @param gameplay - Current gameplay state
 * @param gemDef - Gem definition to test
 * @param targetSocket - Optional explicit socket index (`0..2`)
 * @returns Structured compatibility verdict
 */
export function checkGemCompatibilityForMovement(
  gameplay: GameplayState,
  gemDef: WeaponGemDefinition,
  targetSocket?: WeaponGemSocketIndex,
): GemSlotCompatibility {
  const movementAbility = gameplay.equippedMovementAbility;
  if (!movementAbility?.powerRecipe) {
    return {
      allowed: false,
      kind: "family-mismatch",
      reason:
        "Evolve at Level 10 (or equip a movement power) to socket gems into Space.",
    };
  }
  if (gemDef.kind !== "status") {
    return {
      allowed: false,
      kind: "family-mismatch",
      reason: `Only elemental status gems fit into Movement sockets (${gemDef.name} is weapon-only).`,
    };
  }

  const sockets = getMovementGemSockets(gameplay);
  const openSocket =
    targetSocket ??
    WEAPON_GEM_SOCKET_INDICES.find((idx) => sockets[idx] === null) ??
    null;
  if (openSocket === null) {
    return {
      allowed: false,
      kind: "sockets-full",
      reason: `${movementAbility.name} already has all 3 gem sockets filled.`,
    };
  }

  for (const idx of WEAPON_GEM_SOCKET_INDICES) {
    if (idx === openSocket) continue;
    const sock = sockets[idx];
    if (sock && sock.gemId === gemDef.id) {
      return {
        allowed: false,
        kind: "duplicate",
        reason: `${gemDef.name} is already socketed in ${movementAbility.name}.`,
      };
    }
  }

  const baseSockets: WeaponGemSockets = [...sockets] as WeaponGemSockets;
  baseSockets[openSocket] = null;
  const baseRecipe = applyMovementGemsToAbility(
    movementAbility,
    baseSockets,
  ).powerRecipe;
  const nextSockets: WeaponGemSockets = [...sockets] as WeaponGemSockets;
  nextSockets[openSocket] = {
    gemId: gemDef.id,
    instanceId: "preview-move-gem",
  };
  const candidateAbility = applyMovementGemsToAbility(
    movementAbility,
    nextSockets,
  );
  const candidateRecipe = candidateAbility.powerRecipe;
  if (baseRecipe && candidateRecipe) {
    const registry = createDefaultPowerRegistry();
    const compat = checkNodeCompatibility(
      baseRecipe,
      gemDef.featureId,
      createEmptyGearContext(),
      registry,
    );
    if (compat.kind === "incompatible") {
      return {
        allowed: false,
        kind: "incompatible",
        reason: compat.reason ?? "Incompatible with current movement sockets.",
      };
    }
    if (compat.kind === "requires") {
      return {
        allowed: false,
        kind: "requires",
        reason: compat.reason ?? "Missing prerequisite for this gem.",
      };
    }
    const validation = validateEffectivePowerRecipe(
      candidateRecipe,
      createEmptyGearContext(),
      { entryPath: "ui", registry },
    );
    if (validation.blockingDiagnostics.length > 0) {
      return {
        allowed: false,
        kind: "incompatible",
        reason:
          validation.blockingDiagnostics[0]?.message ??
          "Incompatible with current movement sockets.",
      };
    }
    if (compat.kind === "synergy") {
      return {
        allowed: true,
        kind: "synergy",
        reason: compat.reason ?? `Synergy with ${movementAbility.name}.`,
        synergyLabel: "Synergy",
      };
    }
  }

  return {
    allowed: true,
    kind: "compatible",
    reason: `Infuses ${movementAbility.name} with ${gemDef.name}.`,
  };
}

/**
 * Installs a gem into the player's `Space` movement ability socket (`0..2`)
 * and recompiles `equippedMovementAbility.powerRecipe`.
 * @param gameplay - Current gameplay state
 * @param gemId - Canonical gem ID (`gem:status:*`)
 * @param targetSocket - Optional explicit socket index (`0..2`)
 * @returns Updated gameplay state and status message
 */
export function installGemIntoMovement(
  gameplay: GameplayState,
  gemId: string,
  targetSocket?: WeaponGemSocketIndex,
): { gameplay: GameplayState; message: string; ok: boolean } {
  const gemDef = getWeaponGemById(gemId);
  if (!gemDef) {
    return { gameplay, message: "Unknown gem definition.", ok: false };
  }
  const compat = checkGemCompatibilityForMovement(
    gameplay,
    gemDef,
    targetSocket,
  );
  if (!compat.allowed) {
    return { gameplay, message: compat.reason, ok: false };
  }
  const movementAbility = gameplay.equippedMovementAbility;
  if (!movementAbility) {
    return { gameplay, message: "No movement ability equipped.", ok: false };
  }

  const arsenal = getWeaponArsenal(gameplay);
  const sockets = getMovementGemSockets(gameplay);
  const slot =
    targetSocket ??
    WEAPON_GEM_SOCKET_INDICES.find((idx) => sockets[idx] === null) ??
    0;
  const nextSockets: WeaponGemSockets = [...sockets] as WeaponGemSockets;
  nextSockets[slot] = {
    gemId: gemDef.id,
    instanceId: `m-gem-${arsenal.nextInstanceId}`,
  };
  const nextMovement = applyMovementGemsToAbility(movementAbility, nextSockets);
  return {
    gameplay: {
      ...gameplay,
      equippedMovementAbility: nextMovement,
      weaponArsenal: {
        ...arsenal,
        movementSockets: nextSockets,
        nextInstanceId: arsenal.nextInstanceId + 1,
      },
    },
    message: compat.synergyLabel
      ? `Socketed ${gemDef.name} into ${movementAbility.name} (${compat.synergyLabel}!).`
      : `Socketed ${gemDef.name} into ${movementAbility.name}.`,
    ok: true,
  };
}

/**
 * Removes a socketed gem from the player's `Space` movement ability and drops
 * it onto the ground at `dropPoint`.
 * @param gameplay - Current gameplay state
 * @param socketIndex - Socket index (`0..2`) to empty
 * @param dropPoint - World coordinate where the dropped gem lands
 * @returns Updated gameplay state and status message
 */
export function dropGemFromMovement(
  gameplay: GameplayState,
  socketIndex: WeaponGemSocketIndex,
  dropPoint: GridPoint,
): { gameplay: GameplayState; message: string; ok: boolean } {
  const sockets = getMovementGemSockets(gameplay);
  const removed = sockets[socketIndex];
  if (!removed) {
    return { gameplay, message: "Socket is already empty.", ok: false };
  }
  const gemDef = getWeaponGemById(removed.gemId);
  const arsenal = getWeaponArsenal(gameplay);
  const nextSockets: WeaponGemSockets = [...sockets] as WeaponGemSockets;
  nextSockets[socketIndex] = null;
  const nextMovement = gameplay.equippedMovementAbility
    ? applyMovementGemsToAbility(gameplay.equippedMovementAbility, nextSockets)
    : gameplay.equippedMovementAbility;

  let nextGameplay: GameplayState = {
    ...gameplay,
    equippedMovementAbility: nextMovement,
    weaponArsenal: {
      ...arsenal,
      movementSockets: nextSockets,
    },
  };
  nextGameplay = spawnWorldGemPickup(nextGameplay, removed.gemId, dropPoint);
  return {
    gameplay: nextGameplay,
    message: `Dropped ${gemDef?.name ?? "gem"} on the ground.`,
    ok: true,
  };
}

export function dropGemFromWeapon(
  gameplay: GameplayState,
  weaponInstanceId: string,
  socketIndex: WeaponGemSocketIndex,
  dropPoint: GridPoint,
): { gameplay: GameplayState; message: string; ok: boolean } {
  if (weaponInstanceId === MOVEMENT_WEAPON_TARGET_ID) {
    return dropGemFromMovement(gameplay, socketIndex, dropPoint);
  }
  const arsenal = getWeaponArsenal(gameplay);
  const weapon = arsenal.weapons.find((w) => w.instanceId === weaponInstanceId);
  const existing = weapon?.sockets[socketIndex];
  const res = uninstallGemFromWeapon(gameplay, weaponInstanceId, socketIndex);
  if (!res.ok || !existing) {
    return res;
  }

  const removedDef = getWeaponGemById(existing.gemId);
  const updatedArsenal = getWeaponArsenal(res.gameplay);
  let nextGameplay: GameplayState = {
    ...res.gameplay,
    weaponArsenal: {
      ...updatedArsenal,
      gemPouch: updatedArsenal.gemPouch.filter(
        (g) => g.instanceId !== existing.instanceId,
      ),
    },
  };
  nextGameplay = spawnWorldGemPickup(nextGameplay, existing.gemId, dropPoint);

  return {
    gameplay: nextGameplay,
    message: `Dropped ${removedDef?.name ?? "gem"} on the ground.`,
    ok: true,
  };
}

/**
 * Moves an installed gem from one owned weapon socket to another owned weapon
 * (or reorders sockets within the same weapon), enforcing unslot prerequisite
 * safety and full Power Lab compatibility on the destination weapon.
 * @param gameplay - Current gameplay state
 * @param fromWeaponId - Source weapon instance ID
 * @param fromSocket - Source socket index (`0`, `1`, or `2`)
 * @param toWeaponId - Destination weapon instance ID
 * @param toSocket - Optional destination socket index (defaults to first open socket)
 * @returns Updated gameplay state and status message
 */
export function moveGemBetweenWeapons(
  gameplay: GameplayState,
  fromWeaponId: string,
  fromSocket: WeaponGemSocketIndex,
  toWeaponId: string,
  toSocket?: WeaponGemSocketIndex,
): { gameplay: GameplayState; message: string; ok: boolean } {
  const arsenal = getWeaponArsenal(gameplay);

  // Movement socket reorder
  if (
    fromWeaponId === MOVEMENT_WEAPON_TARGET_ID &&
    toWeaponId === MOVEMENT_WEAPON_TARGET_ID
  ) {
    const sockets = getMovementGemSockets(gameplay);
    const moving = sockets[fromSocket];
    if (!moving) {
      return { gameplay, message: "No gem in that socket.", ok: false };
    }
    if (toSocket === undefined || toSocket === fromSocket) {
      return { gameplay, message: "Gem is already in that socket.", ok: false };
    }
    const movingDef = getWeaponGemById(moving.gemId);
    const nextSockets: WeaponGemSockets = [...sockets] as WeaponGemSockets;
    nextSockets[fromSocket] = sockets[toSocket] ?? null;
    nextSockets[toSocket] = moving;
    const nextMovement = gameplay.equippedMovementAbility
      ? applyMovementGemsToAbility(
          gameplay.equippedMovementAbility,
          nextSockets,
        )
      : gameplay.equippedMovementAbility;
    return {
      gameplay: {
        ...gameplay,
        equippedMovementAbility: nextMovement,
        weaponArsenal: { ...arsenal, movementSockets: nextSockets },
      },
      message: `Moved ${movingDef?.name ?? "gem"} to Socket ${toSocket + 1}.`,
      ok: true,
    };
  }

  const fromIdx = arsenal.weapons.findIndex(
    (w) => w.instanceId === fromWeaponId,
  );
  const toIdx = arsenal.weapons.findIndex((w) => w.instanceId === toWeaponId);
  const fromWeapon = fromIdx >= 0 ? arsenal.weapons[fromIdx] : undefined;
  const toWeapon = toIdx >= 0 ? arsenal.weapons[toIdx] : undefined;
  if (!fromWeapon || !toWeapon) {
    return { gameplay, message: "Weapon not found in arsenal.", ok: false };
  }

  const movingGem = fromWeapon.sockets[fromSocket];
  if (!movingGem) {
    return { gameplay, message: "No gem in that socket.", ok: false };
  }
  const movingDef = getWeaponGemById(movingGem.gemId);
  if (!movingDef) {
    return { gameplay, message: "Unknown gem definition.", ok: false };
  }

  // Same-weapon socket reorder
  if (fromWeaponId === toWeaponId) {
    if (toSocket === undefined || toSocket === fromSocket) {
      return { gameplay, message: "Gem is already in that socket.", ok: false };
    }
    const nextSockets: WeaponGemSockets = [...fromWeapon.sockets];
    const targetExisting = nextSockets[toSocket];
    nextSockets[toSocket] = movingGem;
    nextSockets[fromSocket] = targetExisting;
    const nextWeapon: WeaponInstance = {
      ...fromWeapon,
      sockets: nextSockets,
    };
    const nextWeapons = [...arsenal.weapons];
    nextWeapons[fromIdx] = nextWeapon;
    let nextGameplay: GameplayState = {
      ...gameplay,
      weaponArsenal: { ...arsenal, weapons: nextWeapons },
    };
    nextGameplay = syncWeaponToHotbarIfEquipped(nextGameplay, nextWeapon);
    return {
      gameplay: nextGameplay,
      message: `Moved ${movingDef.name} to Socket ${toSocket + 1}.`,
      ok: true,
    };
  }

  const unslotCheck = checkGemUnslotSafety(fromWeapon, fromSocket);
  if (!unslotCheck.allowed) {
    return { gameplay, message: unslotCheck.reason, ok: false };
  }

  const resolvedToSocket =
    toSocket !== undefined ? toSocket : findFirstEmptySocket(toWeapon);
  if (resolvedToSocket === null) {
    return {
      gameplay,
      message: `${toWeapon.name} has no open gem sockets.`,
      ok: false,
    };
  }

  const destCompat = checkGemCompatibilityForWeapon(
    toWeapon,
    movingDef,
    resolvedToSocket,
  );
  if (!destCompat.allowed) {
    return { gameplay, message: destCompat.reason, ok: false };
  }

  const displacedGem = toWeapon.sockets[resolvedToSocket];
  if (displacedGem) {
    const destUnslot = checkGemUnslotSafety(toWeapon, resolvedToSocket);
    if (!destUnslot.allowed) {
      return { gameplay, message: destUnslot.reason, ok: false };
    }
    const displacedDef = getWeaponGemById(displacedGem.gemId);
    if (!displacedDef) {
      return { gameplay, message: "Unknown destination gem.", ok: false };
    }
    const reverseCompat = checkGemCompatibilityForWeapon(
      fromWeapon,
      displacedDef,
      fromSocket,
    );
    if (!reverseCompat.allowed) {
      return { gameplay, message: reverseCompat.reason, ok: false };
    }
  }

  const nextFromSockets: WeaponGemSockets = [...fromWeapon.sockets];
  nextFromSockets[fromSocket] = displacedGem ?? null;
  const nextToSockets: WeaponGemSockets = [...toWeapon.sockets];
  nextToSockets[resolvedToSocket] = movingGem;

  const nextFromWeapon: WeaponInstance = {
    ...fromWeapon,
    sockets: nextFromSockets,
  };
  const nextToWeapon: WeaponInstance = {
    ...toWeapon,
    sockets: nextToSockets,
  };

  const nextWeapons = [...arsenal.weapons];
  nextWeapons[fromIdx] = nextFromWeapon;
  nextWeapons[toIdx] = nextToWeapon;

  let nextGameplay: GameplayState = {
    ...gameplay,
    weaponArsenal: {
      ...arsenal,
      weapons: nextWeapons,
    },
  };
  nextGameplay = syncWeaponToHotbarIfEquipped(nextGameplay, nextFromWeapon);
  nextGameplay = syncWeaponToHotbarIfEquipped(nextGameplay, nextToWeapon);

  const synergySuffix = destCompat.synergyLabel
    ? ` (${destCompat.synergyLabel}!)`
    : "";
  return {
    gameplay: nextGameplay,
    message: displacedGem
      ? `Swapped ${movingDef.name} into ${toWeapon.name}${synergySuffix}.`
      : `Moved ${movingDef.name} to ${toWeapon.name}${synergySuffix}.`,
    ok: true,
  };
}
