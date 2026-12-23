/** @jsxRuntime automatic */
/** @jsxImportSource react */
"use client";

import {
  ArrowRight,
  Crosshair,
  Flame,
  Footprints,
  Gem,
  Leaf,
  Lock,
  Plus,
  Snowflake,
  Sparkles,
  Swords,
  X,
  Zap,
} from "lucide-react";
import { type CSSProperties, useMemo, useState } from "react";
import type { ActiveAbilityDefinition } from "../logic/abilities";
import {
  getEquippedAbilityInSlot,
  getEquippedMovementAbility,
} from "../logic/gameplayLoop";
import {
  BASIC_ATTACK_RANGE,
  CLASS_ABILITY_SLOT_INDEX,
  type GameplayState,
  HOTBAR_SLOT_INDICES,
  HOTBAR_SLOT_LABELS,
  type HotbarSlotIndex,
  INK_NOVA_COOLDOWN_SECONDS,
  INK_NOVA_MANA_COST,
  INK_NOVA_RADIUS,
} from "../logic/gameplayTypes";
import {
  BASE_MELEE_SKILL_SPEC,
  composeMeleeSpec,
  MELEE_WEAPON_CATALOG,
  type MeleeWeaponKind,
} from "../logic/meleeSkills";
import { compilePowerRecipe } from "../logic/powerLab/compiler";
import {
  BASE_RANGED_ATTACK_SPEC,
  composeRangedSpec,
} from "../logic/rangedProjectiles";
import {
  checkGemCompatibilityForWeapon,
  checkGemUnslotSafety,
  compileWeaponToAbility,
  findFirstEmptySocket,
  getInstalledGemCount,
  getWeaponArsenal,
  getWeaponBaseById,
  getWeaponElementalReactions,
  getWeaponGemById,
  MAX_WEAPON_GEM_SOCKETS,
  WEAPON_FAMILY_META,
  WEAPON_GEM_SOCKET_INDICES,
  type WeaponBaseFamily,
  type WeaponGemCut,
  type WeaponGemSocketIndex,
  type WeaponInstance,
} from "../logic/weaponGems";
import {
  type Find,
  type LootAction,
  type Placement,
  previewGemCarryover,
} from "../logic/weaponGems/loot";
import styles from "../TheWanderersExperience.module.scss";

import forgeStyles from "./WeaponForgeModal.module.scss";
import { WeaponStageIllustration } from "./WeaponIllustration";

export { WeaponStageIllustration };

/** Live ground-pickup drop-target contract when inspecting a find side by side. */
export interface PendingFindDropContext {
  accept?: (action: LootAction) => void;
  find: Find;
  hasSelectedTarget: boolean;
  placements: Placement[];
  dragTarget: string | null;
  preview: (id: string, explicit?: boolean) => void;
  targetSlot: HotbarSlotIndex;
}

interface WeaponForgeModalProps {
  activeSocket?: WeaponGemSocketIndex | null;
  activeWeaponId?: string;
  gameplay: GameplayState;
  onClose: () => void;
  onDropWeapon?: (weaponInstanceId: string) => { message: string; ok: boolean };
  onMoveGem?: (
    fromWeaponId: string,
    fromSocket: WeaponGemSocketIndex,
    toWeaponId: string,
    toSocket?: WeaponGemSocketIndex,
  ) => { message: string; ok: boolean };
  initialWeaponId?: string;
  receipt?: string;
  onSwapHotbarSlots?: (
    fromSlot: HotbarSlotIndex,
    toSlot: HotbarSlotIndex,
  ) => void;
  onUninstallGem: (
    weaponInstanceId: string,
    socketIndex: WeaponGemSocketIndex,
  ) => { message: string; ok: boolean };
  pendingFind?: PendingFindDropContext;
}

/** Normalized 4-cell stat readout + trait pills for any ability or weapon. */
interface AbilityInspectorSummary {
  cooldown: string;
  mana: string;
  primaryLabel: string;
  primaryValue: string;
  rangeLabel: string;
  rangeValue: string;
  traits: string[];
}

/**
 * Computes human-readable combat stats and trait tags for any equipped active
 * ability (compiled weapons, Evolution class abilities, Ink Nova, or Power Lab).
 */
function summarizeAbilityInspectorStats(
  ability: ActiveAbilityDefinition,
  gameplay: GameplayState,
): AbilityInspectorSummary {
  const cooldown = `${ability.cooldownSeconds.toFixed(2)}s`;
  const mana = `${ability.manaCost} MP`;
  const traits: string[] = [];

  if (ability.powerRecipe) {
    const compiled = compilePowerRecipe(ability.powerRecipe, gameplay);
    const dmg = Math.max(1, Math.round(compiled.modifiedDamage));
    const reach = compiled.effectiveRange;
    if (compiled.critChance >= 0.08) {
      traits.push(
        `${Math.round(compiled.critChance * 100)}% Crit (${compiled.critMultiplier.toFixed(1)}×)`,
      );
    }
    return {
      cooldown,
      mana,
      primaryLabel:
        ability.powerRecipe.delivery === "movement" ? "Power" : "Damage",
      primaryValue:
        ability.powerRecipe.delivery === "movement" ? "Mobility" : `${dmg}`,
      rangeLabel:
        ability.powerRecipe.delivery === "movement" ? "Distance" : "Reach",
      rangeValue: `${reach.toFixed(1)}u`,
      traits,
    };
  }

  const eff = ability.effect;
  switch (eff.kind) {
    case "aoe-burst": {
      const dmg = Math.max(
        1,
        Math.round(
          gameplay.stats.attackDamage * eff.damageScale +
            gameplay.stats.maxHealth * (eff.hpScale ?? 0),
        ),
      );
      if (eff.statusEffect) {
        traits.push(
          `${eff.statusEffect.kind} (${eff.statusEffect.magnitude}/s · ${eff.statusEffect.durationSeconds}s)`,
        );
      }
      if (eff.knockbackDist) {
        traits.push(`Knockback ${eff.knockbackDist.toFixed(1)}u`);
      }
      return {
        cooldown,
        mana,
        primaryLabel: "Damage",
        primaryValue: `${dmg}`,
        rangeLabel: "Radius",
        rangeValue: `${eff.radius.toFixed(1)}u`,
        traits,
      };
    }
    case "ground-zone": {
      traits.push(`Lasts ${eff.durationSeconds.toFixed(1)}s`);
      traits.push(`Ticks every ${eff.tickIntervalSeconds}s`);
      if (eff.statusEffect) {
        traits.push(
          `Applies ${eff.statusEffect.kind} (${eff.statusEffect.magnitude}/s)`,
        );
      }
      return {
        cooldown,
        mana,
        primaryLabel: "Damage",
        primaryValue: `${eff.damagePerTick}/tick`,
        rangeLabel: "Radius",
        rangeValue: `${eff.radius.toFixed(1)}u`,
        traits,
      };
    }
    case "ranged-cast": {
      const spec = composeRangedSpec(
        {
          ...BASE_RANGED_ATTACK_SPEC,
          damage: gameplay.stats.attackDamage,
        },
        [...gameplay.rangedModifiers, ...eff.modifiers],
      );
      const perShot = Math.max(1, Math.round(spec.damage));
      const count = spec.multiShot.count;
      if (count > 1) traits.push(`${count}-shot ${spec.multiShot.pattern}`);
      if (spec.pierceCount > 0) traits.push(`Pierce +${spec.pierceCount}`);
      for (const st of spec.statusEffects ?? []) {
        traits.push(`Applies ${st.kind}`);
      }
      return {
        cooldown,
        mana,
        primaryLabel: "Damage",
        primaryValue: count > 1 ? `${perShot} ×${count}` : `${perShot}`,
        rangeLabel: "Range",
        rangeValue: `${spec.maxRange.toFixed(1)}u`,
        traits,
      };
    }
    case "melee-cast": {
      const spec = composeMeleeSpec(BASE_MELEE_SKILL_SPEC, [
        ...gameplay.meleeModifiers,
        ...eff.modifiers,
      ]);
      const dmg = Math.max(
        1,
        Math.round(
          gameplay.stats.attackDamage * spec.damageMultiplier +
            spec.flatDamageBonus,
        ),
      );
      const reach = BASIC_ATTACK_RANGE * spec.rangeMultiplier;
      for (const st of spec.statusEffects) {
        traits.push(`Applies ${st.kind}`);
      }
      return {
        cooldown,
        mana,
        primaryLabel: "Damage",
        primaryValue:
          spec.multiStrike.count > 1
            ? `${dmg} ×${spec.multiStrike.count}`
            : `${dmg}`,
        rangeLabel: "Reach",
        rangeValue: `${reach.toFixed(1)}u`,
        traits,
      };
    }
    case "lightning-zap": {
      const dmg = Math.max(
        1,
        Math.round(gameplay.stats.attackDamage * eff.damageScale),
      );
      traits.push(`Up to ${eff.maxTargets} targets`);
      return {
        cooldown,
        mana,
        primaryLabel: "Damage",
        primaryValue: `${dmg}`,
        rangeLabel: "Radius",
        rangeValue: `${eff.radius.toFixed(1)}u`,
        traits,
      };
    }
    case "barrier": {
      if (eff.thornsDamage) traits.push(`Thorns ${eff.thornsDamage}`);
      return {
        cooldown,
        mana,
        primaryLabel: "Shield",
        primaryValue: `${eff.amount} HP`,
        rangeLabel: "Duration",
        rangeValue: `${eff.durationSeconds.toFixed(1)}s`,
        traits,
      };
    }
    case "heal": {
      const amt = Math.round(
        eff.flatAmount + gameplay.stats.maxHealth * (eff.percentMaxHp ?? 0),
      );
      return {
        cooldown,
        mana,
        primaryLabel: "Heal",
        primaryValue: `+${amt} HP`,
        rangeLabel: "Duration",
        rangeValue: `${(eff.regenDurationSeconds ?? 0).toFixed(1)}s`,
        traits,
      };
    }
    default:
      return {
        cooldown,
        mana,
        primaryLabel: "Damage",
        primaryValue: `${gameplay.stats.attackDamage}`,
        rangeLabel: "Reach",
        rangeValue: `${BASIC_ATTACK_RANGE.toFixed(1)}u`,
        traits,
      };
  }
}

/**
 * Resolves the glyph icon for an evolution or active ability medallion.
 */
function AbilityMedallionGlyph({
  ability,
  affinityPath,
  size = 42,
}: {
  ability: ActiveAbilityDefinition;
  affinityPath: GameplayState["affinityPath"];
  size?: number;
}) {
  if (ability.id.includes("ember") || affinityPath === "ember") {
    return <Flame aria-hidden="true" color={ability.color} size={size} />;
  }
  if (ability.id.includes("frost") || affinityPath === "frost") {
    return <Snowflake aria-hidden="true" color={ability.color} size={size} />;
  }
  if (ability.id.includes("verdant") || affinityPath === "verdant") {
    return <Leaf aria-hidden="true" color={ability.color} size={size} />;
  }
  return <Sparkles aria-hidden="true" color={ability.color} size={size} />;
}

/**
 * Renders a crisp hand-drawn faceted crystal SVG in the gem's accent color and cut.
 */
export function FacetedGemIcon({
  color,
  cut,
  size = 28,
}: {
  color: string;
  cut: WeaponGemCut;
  size?: number;
}) {
  if (cut === "diamond" || cut === "marquise") {
    return (
      <svg aria-hidden="true" height={size} viewBox="0 0 36 36" width={size}>
        <polygon
          fill={color}
          points="18,3 31,18 18,33 5,18"
          stroke="#263349"
          strokeLinejoin="round"
          strokeWidth="2.6"
        />
        <polygon
          fill="rgba(255,250,240,0.55)"
          points="18,7 25,18 18,16 11,18"
        />
      </svg>
    );
  }
  if (cut === "prism") {
    return (
      <svg aria-hidden="true" height={size} viewBox="0 0 36 36" width={size}>
        <polygon
          fill={color}
          points="18,3 31,28 5,28"
          stroke="#263349"
          strokeLinejoin="round"
          strokeWidth="2.6"
        />
        <polygon fill="rgba(255,250,240,0.55)" points="18,8 23,20 13,20" />
      </svg>
    );
  }
  if (cut === "teardrop") {
    return (
      <svg aria-hidden="true" height={size} viewBox="0 0 36 36" width={size}>
        <path
          d="M18 4C18 4 29 15 29 22A11 11 0 1 1 7 22C7 15 18 4 18 4Z"
          fill={color}
          stroke="#263349"
          strokeLinejoin="round"
          strokeWidth="2.6"
        />
        <ellipse
          cx="15"
          cy="20"
          fill="rgba(255,250,240,0.5)"
          rx="3.2"
          ry="5"
          transform="rotate(-18 15 20)"
        />
      </svg>
    );
  }
  return (
    <svg aria-hidden="true" height={size} viewBox="0 0 36 36" width={size}>
      <polygon
        fill={color}
        points="12,4 24,4 32,14 26,32 10,32 4,14"
        stroke="#263349"
        strokeLinejoin="round"
        strokeWidth="2.6"
      />
      <polygon
        fill="rgba(255,250,240,0.55)"
        points="13,8 23,8 26,15 18,19 10,15"
      />
    </svg>
  );
}

/**
 * Returns the small family glyph for weapon tabs.
 */
function _FamilyGlyph({ family }: { family: WeaponBaseFamily }) {
  if (family === "melee") return <Swords aria-hidden="true" size={14} />;
  if (family === "ranged") return <Zap aria-hidden="true" size={14} />;
  return <Crosshair aria-hidden="true" size={14} />;
}

/**
 * Resolves a fallback `ActiveAbilityDefinition` for unlocked Ink Nova on `Q`
 * when no weapon or slotted ability occupies `slot 2`.
 */
function resolveSlotAbility(
  gameplay: GameplayState,
  slotIdx: HotbarSlotIndex,
): ActiveAbilityDefinition | undefined {
  const direct = getEquippedAbilityInSlot(gameplay, slotIdx);
  if (direct) return direct;
  if (slotIdx === 2 && gameplay.unlockedAbilities.includes("ink-nova")) {
    return {
      color: "#a855f7",
      cooldownSeconds: INK_NOVA_COOLDOWN_SECONDS,
      description:
        "Unleashes a radial burst of sketchbook ink around you, damaging every nearby enemy.",
      effect: {
        color: "#a855f7",
        damageScale: Math.max(
          1,
          gameplay.stats.inkNovaDamage /
            Math.max(1, gameplay.stats.attackDamage),
        ),
        kind: "aoe-burst",
        radius: INK_NOVA_RADIUS,
      },
      id: "ink-nova",
      manaCost: INK_NOVA_MANA_COST,
      name: "Ink Nova",
    };
  }
  return undefined;
}

/**
 * Visual-first Weapon & Hotbar Inspector modal matching `BackpackModal`:
 * - Every hotbar card (`LMB`, `RMB`, `Q`, `E`) is clickable and updates the
 *   left inspector with its illustration, full description, traits, and 4-stat
 *   readout (`Damage`, `Cooldown`, `Mana`, `Reach/Radius`).
 * - Clicking a weapon shows its 3 gem sockets; clicking `RMB` Class Ability
 *   shows its Evolution rank details and paired `Space` movement ability.
 * @param props - Live gameplay state and weapon/gem mutation callbacks
 * @returns Accessible two-column weapon & hotbar dialog
 */
export function WeaponForgeModal({
  activeSocket,
  activeWeaponId,
  gameplay,
  onClose,
  onDropWeapon,
  onMoveGem,
  initialWeaponId,
  onSwapHotbarSlots,
  onUninstallGem,
  pendingFind,
}: WeaponForgeModalProps) {
  const arsenal = getWeaponArsenal(gameplay);
  const equippedWeapons = arsenal.weapons.filter(
    (w) => w.equippedSlot !== null,
  );
  const initialWeapon =
    equippedWeapons.find((w) => w.instanceId === initialWeaponId) ??
    equippedWeapons[0];

  const [selectedSlot, setSelectedSlot] = useState<HotbarSlotIndex>(
    initialWeapon?.equippedSlot ?? 0,
  );
  const [internalWeaponId, setInternalWeaponId] = useState<string>(
    initialWeapon?.instanceId ?? "",
  );
  const [internalSocket, setInternalSocket] =
    useState<WeaponGemSocketIndex | null>(null);
  const [draggingSlot, setDraggingSlot] = useState<HotbarSlotIndex | null>(
    null,
  );
  const [dragOverSlot, setDragOverSlot] = useState<HotbarSlotIndex | null>(
    null,
  );
  const [draggingGem, setDraggingGem] = useState<{
    socketIndex: WeaponGemSocketIndex;
    weaponId: string;
  } | null>(null);
  const [dragOverSocket, setDragOverSocket] =
    useState<WeaponGemSocketIndex | null>(null);

  const selectedWeaponId = pendingFind
    ? (activeWeaponId ?? internalWeaponId)
    : internalWeaponId;
  const selectedSocket =
    activeSocket === undefined ? internalSocket : activeSocket;
  const setSelectedSocket = setInternalSocket;

  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [pendingGemReplace, setPendingGemReplace] = useState<{
    destId: string;
    source: "left" | "right";
  } | null>(null);

  const activeGemReplace =
    pendingFind?.find.kind === "gem" && pendingGemReplace
      ? pendingFind.placements.find(
          (p) =>
            p.id === pendingGemReplace.destId &&
            !p.blocked &&
            p.action.kind === "install" &&
            Boolean(p.occupant),
        )
      : undefined;

  /**
   * Handles clicking a gem socket either on the left weapon stage or on a
   * weapon card on the right: open sockets install immediately, while occupied
   * sockets preview and open an inline replace confirmation.
   */
  const handleGemSocketClick = (dest: Placement, source: "left" | "right") => {
    if (!pendingFind || dest.blocked || dest.action.kind !== "install") {
      return;
    }
    if (!dest.occupant && pendingFind.accept) {
      setPendingGemReplace(null);
      pendingFind.accept(dest.action);
      return;
    }
    pendingFind.preview(dest.id, true);
    setPendingGemReplace({ destId: dest.id, source });
  };

  // Active weapon used when comparing a ground find OR when the selected slot holds a weapon
  const slotWeapon = equippedWeapons.find(
    (w) => w.equippedSlot === selectedSlot,
  );
  const fallbackWeapon =
    equippedWeapons.find((w) => w.instanceId === selectedWeaponId) ??
    equippedWeapons[0];
  const weapon: WeaponInstance | undefined = pendingFind
    ? fallbackWeapon
    : slotWeapon;

  const activeSlotAbility = !weapon
    ? resolveSlotAbility(gameplay, selectedSlot)
    : undefined;

  const compiledAbility = useMemo(
    () => (weapon ? compileWeaponToAbility(weapon) : null),
    [weapon],
  );
  const reactions = useMemo(
    () => (weapon ? getWeaponElementalReactions(weapon) : []),
    [weapon],
  );

  const inspectedSummary = useMemo(() => {
    if (compiledAbility) {
      return summarizeAbilityInspectorStats(compiledAbility, gameplay);
    }
    if (activeSlotAbility) {
      return summarizeAbilityInspectorStats(activeSlotAbility, gameplay);
    }
    return null;
  }, [activeSlotAbility, compiledAbility, gameplay]);

  const movementAbility = getEquippedMovementAbility(gameplay);
  const movementSummary = useMemo(
    () =>
      movementAbility
        ? summarizeAbilityInspectorStats(movementAbility, gameplay)
        : null,
    [gameplay, movementAbility],
  );

  if (pendingFind && !fallbackWeapon) return null;

  const activeSocketGem =
    weapon && selectedSocket !== null
      ? (() => {
          const s = weapon.sockets[selectedSocket];
          return s ? getWeaponGemById(s.gemId) : null;
        })()
      : null;

  const handleUninstall = (
    targetWeapon: WeaponInstance,
    socketIndex: WeaponGemSocketIndex,
  ) => {
    const res = onUninstallGem(targetWeapon.instanceId, socketIndex);
    setErrorMessage(res.ok ? null : res.message);
  };

  /** Moves a gem between owned weapons (or reorders sockets on the same weapon). */
  const handleMoveGem = (
    fromWeaponId: string,
    fromSocket: WeaponGemSocketIndex,
    toWeaponId: string,
    toSocket?: WeaponGemSocketIndex,
  ) => {
    if (!onMoveGem) return;
    const res = onMoveGem(fromWeaponId, fromSocket, toWeaponId, toSocket);
    setErrorMessage(res.ok ? null : res.message);
    if (res.ok) {
      setSelectedSocket(null);
    }
  };

  const handleDropWeapon = (weaponInstanceId: string) => {
    if (!onDropWeapon) return;
    const res = onDropWeapon(weaponInstanceId);
    setErrorMessage(res.ok ? null : res.message);
    if (res.ok && weaponInstanceId === selectedWeaponId) {
      const nextFallback = equippedWeapons.find(
        (w) => w.instanceId !== weaponInstanceId,
      );
      setInternalWeaponId(nextFallback?.instanceId ?? "");
      if (
        nextFallback?.equippedSlot !== null &&
        nextFallback?.equippedSlot !== undefined
      ) {
        setSelectedSlot(nextFallback.equippedSlot);
      }
      setInternalSocket(null);
    }
  };

  const familyMeta = weapon ? WEAPON_FAMILY_META[weapon.family] : null;
  const baseDef = weapon ? getWeaponBaseById(weapon.baseId) : null;
  const meleeSignature =
    weapon?.family === "melee"
      ? MELEE_WEAPON_CATALOG[weapon.weaponKey as MeleeWeaponKind]
          ?.signatureLabel
      : undefined;
  const installedCount = weapon ? getInstalledGemCount(weapon) : 0;

  // Determine left-pane header copy
  let eyebrowLabel = "Open Weapon Slot";
  let titleLabel = `Slot ${HOTBAR_SLOT_LABELS[selectedSlot]} · Empty`;
  let badgeLabel = "Ready for Melee, Ranged, or Beam";
  let badgeBg = "#f5eedc";
  let badgeBorder = "#b9ab92";

  if (weapon && familyMeta) {
    eyebrowLabel = `${familyMeta.label} Weapon`;
    titleLabel = weapon.name;
    badgeLabel =
      weapon.equippedSlot !== null
        ? `Equipped · ${HOTBAR_SLOT_LABELS[weapon.equippedSlot]}${baseDef?.tagline ? ` · ${baseDef.tagline}` : ""}`
        : (baseDef?.tagline ?? familyMeta.tagline);
    badgeBg = familyMeta.accentBg;
    badgeBorder = familyMeta.color;
  } else if (activeSlotAbility) {
    eyebrowLabel =
      selectedSlot === CLASS_ABILITY_SLOT_INDEX
        ? "Class Ability"
        : "Active Ability";
    titleLabel = activeSlotAbility.name;
    badgeLabel = `Equipped · ${HOTBAR_SLOT_LABELS[selectedSlot]}`;
    badgeBg = `${activeSlotAbility.color}22`;
    badgeBorder = activeSlotAbility.color;
  } else if (selectedSlot === CLASS_ABILITY_SLOT_INDEX) {
    eyebrowLabel = "Class Slot · RMB";
    titleLabel = "Class Ability Locked";
    badgeLabel = "Unlocks at Level 10";
  }

  return (
    <div
      aria-labelledby="wanderers-forge-title"
      className={`${styles.inspectModal} ${forgeStyles.forgeModal}`}
      data-comparing={Boolean(pendingFind)}
      id="journal-panel"
      role="tabpanel"
    >
      {/* LEFT PANE — Grounded sketchbook stage, description card & 4-stat bar */}
      <aside className={`${styles.inspectLeft} ${forgeStyles.forgeLeft}`}>
        <div className={styles.inspectIdentity}>
          <span
            className={styles.inspectLevelPill}
            style={{ color: "#ffe494" }}
          >
            {eyebrowLabel}
          </span>
          <h2 className={styles.inspectName} id="wanderers-forge-title">
            {titleLabel}
          </h2>
          <span
            className={styles.inspectPathBadge}
            style={{
              background: badgeBg,
              border: `1.5px solid ${badgeBorder}`,
              color: "#263349",
            }}
          >
            {badgeLabel}
          </span>
        </div>

        <div className={forgeStyles.weaponStage}>
          <svg
            aria-hidden="true"
            className={styles.landscape}
            preserveAspectRatio="none"
            viewBox="0 0 300 270"
          >
            <circle cx="150" cy="127" fill="#ffe29b" r="104" />
            <circle
              cx="150"
              cy="127"
              fill="none"
              r="114"
              stroke="#cf9d50"
              strokeDasharray="3 7"
            />
            <path
              d="M0 183 45 106 87 167 124 134 193 172 249 93 300 160V270H0Z"
              fill="#a3bcac"
            />
            <path d="M0 157Q182 250 300 148V270H0Z" fill="#668f7f" />
            <path d="M0 200Q90 182 173 203T300 187V270H0Z" fill="#b5ca86" />
            <path d="M0 221Q110 248 300 205V270H0Z" fill="#7cab77" />
            <path
              d="M53 49l3 10 9 3-9 3-3 10-3-10-10-3 10-3ZM246 36l4 13 12 4-12 4-4 13-4-13-12-4 12-4Z"
              fill="#fffdf3"
            />
          </svg>

          <div className={forgeStyles.weaponCenterpiece}>
            {weapon ? (
              <>
                <div
                  className={forgeStyles.weaponMedallion}
                  style={{ borderColor: "#263349" }}
                >
                  <WeaponStageIllustration
                    color={weapon.color}
                    family={weapon.family}
                    weaponKey={weapon.weaponKey}
                  />
                </div>

                <fieldset
                  aria-label="Weapon gem sockets"
                  className={forgeStyles.socketArc}
                >
                  {WEAPON_GEM_SOCKET_INDICES.map((idx) => {
                    const sock = weapon.sockets[idx];
                    const def = sock ? getWeaponGemById(sock.gemId) : null;
                    const isSelected = selectedSocket === idx;
                    const dest = pendingFind?.placements.find(
                      (p) =>
                        p.weapon === weapon &&
                        p.action.kind === "install" &&
                        p.action.socket === idx,
                    );
                    const orbTitle = def
                      ? `${def.name} — ${def.tagline}`
                      : `Empty Socket ${idx + 1}`;
                    const isGemPlacement = pendingFind?.find.kind === "gem";
                    return (
                      <button
                        aria-label={`${weapon.name} socket ${idx + 1}: ${def?.name ?? "Open"}`}
                        aria-pressed={isSelected}
                        className={forgeStyles.socketOrb}
                        data-dragging={
                          draggingGem?.weaponId === weapon.instanceId &&
                          draggingGem.socketIndex === idx
                        }
                        data-filled={Boolean(def)}
                        data-selected={isSelected}
                        draggable={Boolean(def && onMoveGem && !pendingFind)}
                        key={idx}
                        {...placementProps(pendingFind, dest)}
                        disabled={
                          !!pendingFind && (!dest || Boolean(dest.blocked))
                        }
                        onClick={() => {
                          if (dest && isGemPlacement) {
                            handleGemSocketClick(dest, "left");
                            return;
                          }
                          if (dest) {
                            pendingFind?.preview(dest.id, true);
                            return;
                          }
                          setSelectedSocket(isSelected ? null : idx);
                        }}
                        onDragEnd={() => {
                          setDraggingGem(null);
                          setDragOverSlot(null);
                          setDragOverSocket(null);
                        }}
                        onDragStart={(e) => {
                          if (!def || !onMoveGem || pendingFind) return;
                          setDraggingGem({
                            socketIndex: idx,
                            weaponId: weapon.instanceId,
                          });
                          e.dataTransfer.effectAllowed = "move";
                          e.dataTransfer.setData(
                            "text/plain",
                            `gem:${weapon.instanceId}:${idx}`,
                          );
                        }}
                        onMouseEnter={() => {
                          if (dest && isGemPlacement && !activeGemReplace) {
                            pendingFind?.preview(dest.id, false);
                          }
                        }}
                        style={
                          def
                            ? ({
                                "--gem-glow": `${def.color}66`,
                                borderColor: def.color,
                              } as CSSProperties)
                            : undefined
                        }
                        title={dest?.blocked ?? orbTitle}
                        type="button"
                      >
                        {def ? (
                          <FacetedGemIcon
                            color={def.color}
                            cut={def.cut}
                            size={26}
                          />
                        ) : (
                          <Plus aria-hidden="true" size={18} />
                        )}
                        <span className={forgeStyles.socketIndex}>
                          {idx + 1}
                        </span>
                      </button>
                    );
                  })}
                </fieldset>

                {pendingFind?.find.kind === "gem" ? (
                  <p className={forgeStyles.stageSocketHint}>
                    Drag <strong>{pendingFind.find.def.name}</strong> or click a
                    socket
                  </p>
                ) : null}

                {reactions.length > 0 ? (
                  <div className={forgeStyles.reactionBanner}>
                    <Sparkles aria-hidden="true" size={13} />
                    <span>
                      {reactions.map((r) => r.label).join(" · ")} Ready!
                    </span>
                  </div>
                ) : null}
              </>
            ) : activeSlotAbility ? (
              <div
                className={forgeStyles.weaponMedallion}
                style={{ borderColor: activeSlotAbility.color }}
              >
                <AbilityMedallionGlyph
                  ability={activeSlotAbility}
                  affinityPath={gameplay.affinityPath}
                  size={46}
                />
              </div>
            ) : (
              <div
                className={forgeStyles.weaponMedallion}
                style={{ borderColor: "#64748b" }}
              >
                {selectedSlot === CLASS_ABILITY_SLOT_INDEX ? (
                  <Lock aria-hidden="true" color="#475569" size={40} />
                ) : (
                  <Plus aria-hidden="true" color="#64748b" size={40} />
                )}
              </div>
            )}
          </div>
        </div>

        {/* DESCRIPTION CARD (matches BackpackModal's .selectedCard) */}
        <div className={forgeStyles.inspectorCard}>
          {activeGemReplace &&
          pendingGemReplace?.source === "left" &&
          activeGemReplace.weapon?.instanceId === weapon?.instanceId &&
          pendingFind?.find.kind === "gem" ? (
            <div
              aria-live="polite"
              className={forgeStyles.inlineGemReplace}
              role="alertdialog"
            >
              <div>
                <strong>Replace {activeGemReplace.occupant}?</strong>
                <p>
                  Socket{" "}
                  {activeGemReplace.action.kind === "install"
                    ? activeGemReplace.action.socket + 1
                    : ""}{" "}
                  will swap in <strong>{pendingFind.find.def.name}</strong> and
                  discard <strong>{activeGemReplace.occupant}</strong>.
                </p>
              </div>
              <div className={forgeStyles.replaceConfirmActions}>
                <button
                  className={forgeStyles.replaceCancelBtn}
                  onClick={() => setPendingGemReplace(null)}
                  type="button"
                >
                  Cancel
                </button>
                <button
                  className={forgeStyles.replaceConfirmBtn}
                  onClick={() => {
                    const action = activeGemReplace.action;
                    setPendingGemReplace(null);
                    pendingFind.accept?.(action);
                  }}
                  type="button"
                >
                  Replace
                </button>
              </div>
            </div>
          ) : null}
          {weapon ? (
            activeSocketGem && selectedSocket !== null ? (
              <>
                <div className={forgeStyles.inspectorCardHead}>
                  <strong>
                    Socket {selectedSocket + 1} · {activeSocketGem.name}
                  </strong>
                </div>
                <p className={forgeStyles.inspectorDesc}>
                  {activeSocketGem.description}
                </p>
              </>
            ) : (
              <>
                <p className={forgeStyles.inspectorDesc}>
                  {baseDef?.description ??
                    compiledAbility?.description ??
                    "Equipped combat weapon."}
                </p>
                {meleeSignature ? (
                  <p className={forgeStyles.inspectorSignature}>
                    {meleeSignature}
                  </p>
                ) : null}
                <div className={forgeStyles.inspectorFooterRow}>
                  <div className={forgeStyles.inspectorTags}>
                    {WEAPON_GEM_SOCKET_INDICES.map((sIdx) => {
                      const sock = weapon.sockets[sIdx];
                      const gDef = sock ? getWeaponGemById(sock.gemId) : null;
                      if (!gDef) return null;
                      return (
                        <span
                          className={forgeStyles.inspectorGemPill}
                          key={sIdx}
                          style={{ borderColor: gDef.color }}
                        >
                          + {gDef.name}
                        </span>
                      );
                    })}
                    {installedCount === 0 ? (
                      <span className={forgeStyles.inspectorTag}>
                        3 open gem sockets
                      </span>
                    ) : null}
                  </div>
                  {!pendingFind && onDropWeapon ? (
                    <button
                      aria-label={`Drop ${weapon.name}`}
                      className={forgeStyles.tinyDropBtn}
                      onClick={() => handleDropWeapon(weapon.instanceId)}
                      title={`Drop ${weapon.name} onto the ground`}
                      type="button"
                    >
                      Drop
                    </button>
                  ) : null}
                </div>
              </>
            )
          ) : activeSlotAbility ? (
            <>
              <p className={forgeStyles.inspectorDesc}>
                {activeSlotAbility.description}
              </p>
              {inspectedSummary && inspectedSummary.traits.length > 0 ? (
                <div className={forgeStyles.inspectorTags}>
                  {inspectedSummary.traits.map((trait) => (
                    <span className={forgeStyles.inspectorTag} key={trait}>
                      {trait}
                    </span>
                  ))}
                </div>
              ) : null}
            </>
          ) : selectedSlot === CLASS_ABILITY_SLOT_INDEX ? (
            <p className={forgeStyles.inspectorDesc}>
              Reach Level 10 to choose Fire, Frost, or Earth and unlock your
              signature RMB Class Ability.
            </p>
          ) : (
            <p className={forgeStyles.inspectorDesc}>
              Walk up to any weapon in the Wilds and press [G] to equip it into{" "}
              {HOTBAR_SLOT_LABELS[selectedSlot]}, or drag an equipped weapon
              from another slot to move it here.
            </p>
          )}
        </div>

        {/* DARK-INK 4-STAT FOOTER */}
        <div className={styles.inspectBars}>
          <div className={forgeStyles.weaponStatGrid}>
            <div className={forgeStyles.weaponStatCell}>
              <span>{inspectedSummary?.primaryLabel ?? "Damage"}</span>
              <strong>{inspectedSummary?.primaryValue ?? "—"}</strong>
            </div>
            <div className={forgeStyles.weaponStatCell}>
              <span>Cooldown</span>
              <strong>{inspectedSummary?.cooldown ?? "—"}</strong>
            </div>
            <div className={forgeStyles.weaponStatCell}>
              <span>Mana</span>
              <strong>{inspectedSummary?.mana ?? "—"}</strong>
            </div>
            <div className={forgeStyles.weaponStatCell}>
              <span>{inspectedSummary?.rangeLabel ?? "Reach"}</span>
              <strong>{inspectedSummary?.rangeValue ?? "—"}</strong>
            </div>
          </div>
        </div>
      </aside>

      {/* RIGHT PANE — Hotbar Loadout & contextual Socket / Ability details */}
      <div className={`${styles.inspectRight} ${forgeStyles.forgeRight}`}>
        <div className={styles.inspectTopBar}>
          <h3>Weapons &amp; Abilities</h3>
          {weapon ? (
            <span
              className={styles.ptsChip}
              data-ready={installedCount < MAX_WEAPON_GEM_SOCKETS}
            >
              <Gem aria-hidden="true" size={15} />
              {installedCount}/{MAX_WEAPON_GEM_SOCKETS} Gems
            </span>
          ) : null}
          <button
            aria-label="Close weapons"
            className={styles.sheetClose}
            onClick={onClose}
            type="button"
          >
            <X size={18} />
          </button>
        </div>

        {pendingFind && fallbackWeapon ? (
          <PlacementBoard
            activeGemReplace={activeGemReplace}
            context={pendingFind}
            gameplay={gameplay}
            key={pendingFind.find.id}
            onCancelGemReplace={() => setPendingGemReplace(null)}
            onGemSocketClick={(dest) => handleGemSocketClick(dest, "right")}
            showRightGemReplace={pendingGemReplace?.source === "right"}
            socket={selectedSocket}
            weapon={fallbackWeapon}
          />
        ) : (
          <>
            {/* 4-Slot Visual Hotbar (every slot clickable to inspect!) */}
            <div className={forgeStyles.sectionHead}>
              <h4>Hotbar Loadout</h4>
              <small className={forgeStyles.hotbarHint}>
                Click any slot to inspect · Drag LMB · Q · E to reorder
              </small>
            </div>
            <div className={forgeStyles.hotbarRow}>
              {HOTBAR_SLOT_INDICES.map((slotIdx) => {
                const isClassSlot = slotIdx === CLASS_ABILITY_SLOT_INDEX;
                const isSelectedSlot = selectedSlot === slotIdx;

                if (isClassSlot) {
                  const classAbility = resolveSlotAbility(
                    gameplay,
                    CLASS_ABILITY_SLOT_INDEX,
                  );
                  return (
                    <div className={forgeStyles.hotbarSlotWrap} key={slotIdx}>
                      <button
                        aria-label={
                          classAbility
                            ? `RMB: ${classAbility.name}. Click to inspect stats and description.`
                            : "RMB: Class Ability locked until Level 10. Click for details."
                        }
                        aria-pressed={isSelectedSlot}
                        className={forgeStyles.hotbarCard}
                        data-filled={Boolean(classAbility)}
                        data-selected={isSelectedSlot}
                        onClick={() => {
                          setSelectedSlot(slotIdx);
                          setSelectedSocket(null);
                          setErrorMessage(null);
                        }}
                        type="button"
                      >
                        <kbd className={forgeStyles.hotbarKey}>
                          {HOTBAR_SLOT_LABELS[slotIdx]}
                        </kbd>
                        {classAbility ? (
                          <>
                            <AbilityMedallionGlyph
                              ability={classAbility}
                              affinityPath={gameplay.affinityPath}
                              size={30}
                            />
                            <strong>{classAbility.name}</strong>
                            <span className={forgeStyles.hotbarHint}>
                              Class
                            </span>
                          </>
                        ) : (
                          <span className={forgeStyles.hotbarEmpty}>
                            <Lock aria-hidden="true" size={16} />
                            Class · Lv.5
                          </span>
                        )}
                      </button>
                    </div>
                  );
                }

                const cardWeapon = equippedWeapons.find(
                  (w) => w.equippedSlot === slotIdx,
                );
                const cardAbility = !cardWeapon
                  ? resolveSlotAbility(gameplay, slotIdx)
                  : undefined;
                const isFilled = Boolean(cardWeapon || cardAbility);

                // Determine if a currently dragged gem can be dropped onto this weapon card
                let canAcceptDraggedGem = false;
                if (
                  draggingGem &&
                  cardWeapon &&
                  cardWeapon.instanceId !== draggingGem.weaponId
                ) {
                  const sourceWpn = equippedWeapons.find(
                    (w) => w.instanceId === draggingGem.weaponId,
                  );
                  const movingSock =
                    sourceWpn?.sockets[draggingGem.socketIndex];
                  const movingDef = movingSock
                    ? getWeaponGemById(movingSock.gemId)
                    : null;
                  const openIdx = findFirstEmptySocket(cardWeapon);
                  if (movingDef && openIdx !== null) {
                    canAcceptDraggedGem = checkGemCompatibilityForWeapon(
                      cardWeapon,
                      movingDef,
                      openIdx,
                    ).allowed;
                  }
                }

                const isWeaponDragOver =
                  draggingSlot !== null &&
                  draggingSlot !== slotIdx &&
                  dragOverSlot === slotIdx;
                const isGemDragOver =
                  canAcceptDraggedGem && dragOverSlot === slotIdx;
                const isDragOver = isWeaponDragOver || isGemDragOver;

                return (
                  <div className={forgeStyles.hotbarSlotWrap} key={slotIdx}>
                    <button
                      aria-label={
                        cardWeapon
                          ? `${HOTBAR_SLOT_LABELS[slotIdx]}: ${cardWeapon.name}. Click to inspect or drag to another slot.`
                          : cardAbility
                            ? `${HOTBAR_SLOT_LABELS[slotIdx]}: ${cardAbility.name}. Click to inspect.`
                            : `${HOTBAR_SLOT_LABELS[slotIdx]}: Empty slot. Click for info or drag a weapon here.`
                      }
                      aria-pressed={isSelectedSlot}
                      className={forgeStyles.hotbarCard}
                      data-drag-over={isDragOver}
                      data-dragging={draggingSlot === slotIdx}
                      data-filled={isFilled}
                      data-gem-target={canAcceptDraggedGem}
                      data-selected={isSelectedSlot}
                      draggable={Boolean(cardWeapon && onSwapHotbarSlots)}
                      onClick={() => {
                        setSelectedSlot(slotIdx);
                        if (cardWeapon) {
                          setInternalWeaponId(cardWeapon.instanceId);
                        }
                        setSelectedSocket(null);
                        setErrorMessage(null);
                      }}
                      onDragEnd={() => {
                        setDraggingSlot(null);
                        setDragOverSlot(null);
                      }}
                      onDragLeave={() => {
                        if (dragOverSlot === slotIdx) setDragOverSlot(null);
                      }}
                      onDragOver={(e) => {
                        if (canAcceptDraggedGem) {
                          e.preventDefault();
                          e.dataTransfer.dropEffect = "move";
                          setDragOverSlot(slotIdx);
                          return;
                        }
                        if (draggingSlot === null || draggingSlot === slotIdx) {
                          return;
                        }
                        e.preventDefault();
                        e.dataTransfer.dropEffect = "move";
                        setDragOverSlot(slotIdx);
                      }}
                      onDragStart={(e) => {
                        if (!cardWeapon || !onSwapHotbarSlots) return;
                        setDraggingSlot(slotIdx);
                        e.dataTransfer.effectAllowed = "move";
                        e.dataTransfer.setData("text/plain", String(slotIdx));
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        if (draggingGem && cardWeapon && canAcceptDraggedGem) {
                          const { socketIndex, weaponId } = draggingGem;
                          setDraggingGem(null);
                          setDragOverSlot(null);
                          setDragOverSocket(null);
                          handleMoveGem(
                            weaponId,
                            socketIndex,
                            cardWeapon.instanceId,
                          );
                          return;
                        }
                        const from = draggingSlot;
                        setDraggingSlot(null);
                        setDragOverSlot(null);
                        if (
                          from === null ||
                          from === slotIdx ||
                          !onSwapHotbarSlots
                        ) {
                          return;
                        }
                        onSwapHotbarSlots(from, slotIdx);
                        setSelectedSlot(slotIdx);
                        setErrorMessage(null);
                      }}
                      onPointerDown={() => {
                        if (!cardWeapon) return;
                        setSelectedSlot(slotIdx);
                        setInternalWeaponId(cardWeapon.instanceId);
                        setSelectedSocket(null);
                      }}
                      type="button"
                    >
                      <kbd className={forgeStyles.hotbarKey}>
                        {HOTBAR_SLOT_LABELS[slotIdx]}
                      </kbd>
                      {cardWeapon ? (
                        <>
                          <WeaponStageIllustration
                            color={cardWeapon.color}
                            family={cardWeapon.family}
                            weaponKey={cardWeapon.weaponKey}
                          />
                          <strong>{cardWeapon.name}</strong>
                          <span
                            aria-hidden="true"
                            className={forgeStyles.weaponTabPips}
                          >
                            {WEAPON_GEM_SOCKET_INDICES.map((sIdx) => {
                              const s = cardWeapon.sockets[sIdx];
                              const gDef = s ? getWeaponGemById(s.gemId) : null;
                              return (
                                <span
                                  className={forgeStyles.weaponTabPip}
                                  key={sIdx}
                                  style={
                                    gDef
                                      ? {
                                          backgroundColor: gDef.color,
                                          borderColor: gDef.color,
                                        }
                                      : undefined
                                  }
                                />
                              );
                            })}
                          </span>
                        </>
                      ) : cardAbility ? (
                        <>
                          <AbilityMedallionGlyph
                            ability={cardAbility}
                            affinityPath={gameplay.affinityPath}
                            size={30}
                          />
                          <strong>{cardAbility.name}</strong>
                          <span className={forgeStyles.hotbarHint}>
                            Ability
                          </span>
                        </>
                      ) : (
                        <span className={forgeStyles.hotbarEmpty}>
                          <Plus aria-hidden="true" size={18} />
                          Empty
                        </span>
                      )}
                    </button>
                  </div>
                );
              })}
            </div>

            {/* Error banner (only shown when an action is blocked) */}
            {errorMessage ? (
              <div
                aria-live="polite"
                className={forgeStyles.statusToast}
                data-tone="error"
              >
                {errorMessage}
              </div>
            ) : null}

            {/* CONTEXTUAL LOWER SECTION */}
            {weapon ? (
              <>
                <div className={forgeStyles.sectionHead}>
                  <h4>
                    {weapon.name} · Gem Sockets
                    {selectedSocket !== null
                      ? ` (Socket ${selectedSocket + 1})`
                      : ""}
                  </h4>
                  <small className={forgeStyles.hotbarHint}>
                    Drag a gem onto another weapon or click → to move it
                  </small>
                </div>
                <div className={forgeStyles.socketCards}>
                  {WEAPON_GEM_SOCKET_INDICES.map((idx) => {
                    const sock = weapon.sockets[idx];
                    const def = sock ? getWeaponGemById(sock.gemId) : null;
                    const unslotCheck = def
                      ? checkGemUnslotSafety(weapon, idx)
                      : null;
                    const isSelected = selectedSocket === idx;
                    const isSameWeaponReorder =
                      draggingGem !== null &&
                      draggingGem.weaponId === weapon.instanceId &&
                      draggingGem.socketIndex !== idx;
                    const moveTargets =
                      def && onMoveGem && (!unslotCheck || unslotCheck.allowed)
                        ? equippedWeapons.filter((other) => {
                            if (other.instanceId === weapon.instanceId) {
                              return false;
                            }
                            const openIdx = findFirstEmptySocket(other);
                            if (openIdx === null) return false;
                            return checkGemCompatibilityForWeapon(
                              other,
                              def,
                              openIdx,
                            ).allowed;
                          })
                        : [];

                    return (
                      <section
                        className={forgeStyles.socketCard}
                        data-drag-over={
                          isSameWeaponReorder && dragOverSocket === idx
                        }
                        data-dragging={
                          draggingGem?.weaponId === weapon.instanceId &&
                          draggingGem.socketIndex === idx
                        }
                        data-filled={Boolean(def)}
                        data-selected={isSelected}
                        key={idx}
                      >
                        {def ? (
                          <>
                            <button
                              aria-pressed={isSelected}
                              className={forgeStyles.socketCardSelectBtn}
                              draggable={Boolean(onMoveGem)}
                              onClick={() =>
                                setSelectedSocket(isSelected ? null : idx)
                              }
                              onDragEnd={() => {
                                setDraggingGem(null);
                                setDragOverSlot(null);
                                setDragOverSocket(null);
                              }}
                              onDragLeave={() => {
                                if (dragOverSocket === idx)
                                  setDragOverSocket(null);
                              }}
                              onDragOver={(e) => {
                                if (!isSameWeaponReorder) return;
                                e.preventDefault();
                                e.dataTransfer.dropEffect = "move";
                                setDragOverSocket(idx);
                              }}
                              onDragStart={(e) => {
                                if (!onMoveGem) return;
                                setDraggingGem({
                                  socketIndex: idx,
                                  weaponId: weapon.instanceId,
                                });
                                e.dataTransfer.effectAllowed = "move";
                                e.dataTransfer.setData(
                                  "text/plain",
                                  `gem:${weapon.instanceId}:${idx}`,
                                );
                              }}
                              onDrop={(e) => {
                                e.preventDefault();
                                if (!draggingGem || !isSameWeaponReorder)
                                  return;
                                const { socketIndex, weaponId } = draggingGem;
                                setDraggingGem(null);
                                setDragOverSocket(null);
                                handleMoveGem(
                                  weaponId,
                                  socketIndex,
                                  weapon.instanceId,
                                  idx,
                                );
                              }}
                              type="button"
                            >
                              <div className={forgeStyles.socketCardTop}>
                                <FacetedGemIcon
                                  color={def.color}
                                  cut={def.cut}
                                  size={26}
                                />
                                <div className={forgeStyles.socketCardTitle}>
                                  <strong>{def.name}</strong>
                                  <small>{def.tagline}</small>
                                </div>
                              </div>
                              <p className={forgeStyles.socketCardDesc}>
                                {def.description}
                              </p>
                            </button>
                            <div className={forgeStyles.socketCardActions}>
                              {moveTargets.map((targetWpn) => (
                                <button
                                  aria-label={`Move ${def.name} to ${targetWpn.name}`}
                                  className={forgeStyles.moveGemBtn}
                                  key={targetWpn.instanceId}
                                  onClick={() =>
                                    handleMoveGem(
                                      weapon.instanceId,
                                      idx,
                                      targetWpn.instanceId,
                                    )
                                  }
                                  title={`Move ${def.name} to ${targetWpn.name}`}
                                  type="button"
                                >
                                  <ArrowRight aria-hidden="true" size={11} />
                                  {targetWpn.name}
                                </button>
                              ))}
                              <button
                                className={forgeStyles.unslotBtn}
                                disabled={Boolean(
                                  unslotCheck && !unslotCheck.allowed,
                                )}
                                onClick={() => handleUninstall(weapon, idx)}
                                title={
                                  unslotCheck && !unslotCheck.allowed
                                    ? unslotCheck.reason
                                    : `Drop ${def.name} onto the ground`
                                }
                                type="button"
                              >
                                {unslotCheck && !unslotCheck.allowed
                                  ? "Required"
                                  : "Drop"}
                              </button>
                            </div>
                          </>
                        ) : (
                          <button
                            className={forgeStyles.emptySocketHint}
                            onDragLeave={() => {
                              if (dragOverSocket === idx)
                                setDragOverSocket(null);
                            }}
                            onDragOver={(e) => {
                              if (!isSameWeaponReorder) return;
                              e.preventDefault();
                              e.dataTransfer.dropEffect = "move";
                              setDragOverSocket(idx);
                            }}
                            onDrop={(e) => {
                              e.preventDefault();
                              if (!draggingGem || !isSameWeaponReorder) return;
                              const { socketIndex, weaponId } = draggingGem;
                              setDraggingGem(null);
                              setDragOverSocket(null);
                              handleMoveGem(
                                weaponId,
                                socketIndex,
                                weapon.instanceId,
                                idx,
                              );
                            }}
                            type="button"
                          >
                            Socket {idx + 1} · Open
                          </button>
                        )}
                      </section>
                    );
                  })}
                </div>
              </>
            ) : selectedSlot === CLASS_ABILITY_SLOT_INDEX ? (
              <>
                <div className={forgeStyles.sectionHead}>
                  <h4>Evolution Class Kit</h4>
                  <small className={forgeStyles.hotbarHint}>
                    Upgrades automatically at Levels 5 · 10 · 15
                  </small>
                </div>
                <div className={forgeStyles.abilityDetailStack}>
                  {activeSlotAbility ? (
                    <div className={forgeStyles.abilityDetailCard}>
                      <div className={forgeStyles.abilityDetailTop}>
                        <kbd className={forgeStyles.hotbarKey}>RMB</kbd>
                        <strong>{activeSlotAbility.name}</strong>
                        {inspectedSummary ? (
                          <span className={forgeStyles.abilityDetailMeta}>
                            {inspectedSummary.primaryLabel}:{" "}
                            {inspectedSummary.primaryValue} ·{" "}
                            {inspectedSummary.cooldown} CD ·{" "}
                            {inspectedSummary.mana} ·{" "}
                            {inspectedSummary.rangeValue}
                          </span>
                        ) : null}
                      </div>
                      <p>{activeSlotAbility.description}</p>
                    </div>
                  ) : (
                    <div className={forgeStyles.abilityDetailCard}>
                      <div className={forgeStyles.abilityDetailTop}>
                        <kbd className={forgeStyles.hotbarKey}>RMB</kbd>
                        <strong>Class Ability Locked</strong>
                      </div>
                      <p>
                        Reach Level 10 to unlock your elemental RMB Class
                        Ability and Space movement upgrade.
                      </p>
                    </div>
                  )}

                  {movementAbility ? (
                    <div className={forgeStyles.abilityDetailCard}>
                      <div className={forgeStyles.abilityDetailTop}>
                        <kbd className={forgeStyles.hotbarKey}>Space</kbd>
                        <Footprints
                          aria-hidden="true"
                          color={movementAbility.color}
                          size={15}
                        />
                        <strong>{movementAbility.name}</strong>
                        {movementSummary ? (
                          <span className={forgeStyles.abilityDetailMeta}>
                            {movementSummary.cooldown} CD ·{" "}
                            {movementSummary.mana} ·{" "}
                            {movementSummary.rangeValue}
                          </span>
                        ) : null}
                      </div>
                      <p>{movementAbility.description}</p>
                    </div>
                  ) : null}
                </div>
              </>
            ) : activeSlotAbility ? (
              <>
                <div className={forgeStyles.sectionHead}>
                  <h4>Ability Details</h4>
                </div>
                <div className={forgeStyles.abilityDetailCard}>
                  <div className={forgeStyles.abilityDetailTop}>
                    <kbd className={forgeStyles.hotbarKey}>
                      {HOTBAR_SLOT_LABELS[selectedSlot]}
                    </kbd>
                    <strong>{activeSlotAbility.name}</strong>
                  </div>
                  <p>{activeSlotAbility.description}</p>
                </div>
              </>
            ) : (
              <>
                <div className={forgeStyles.sectionHead}>
                  <h4>Slot {HOTBAR_SLOT_LABELS[selectedSlot]} · Open</h4>
                </div>
                <div className={forgeStyles.abilityDetailCard}>
                  <p>
                    Explore the Wilds and press <strong>[G]</strong> near any
                    dropped weapon to equip it straight into{" "}
                    <strong>{HOTBAR_SLOT_LABELS[selectedSlot]}</strong>, or drag
                    an equipped weapon card here to move it.
                  </p>
                </div>
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}

/** Attach a stable hit zone shared by the illustrated stage and the large destinations. */
function placementProps(context?: PendingFindDropContext, dest?: Placement) {
  if (!dest || !context) return {};
  return {
    "aria-disabled": !!dest.blocked,
    "data-drop-hover": context.dragTarget === dest.id && !dest.blocked,
    "data-drop-ready": !dest.blocked,
    "data-placement": dest.id,
    onFocus: () => context.preview(dest.id),
  };
}

/** Present actual equipped occupants and all owned weapons/sockets without enabling unrelated forge edits. */
function PlacementBoard({
  activeGemReplace,
  context,
  gameplay,
  onCancelGemReplace,
  onGemSocketClick,
  showRightGemReplace,
  weapon,
  socket,
}: {
  activeGemReplace?: Placement;
  context: PendingFindDropContext;
  gameplay: GameplayState;
  onCancelGemReplace: () => void;
  onGemSocketClick: (dest: Placement) => void;
  showRightGemReplace: boolean;
  weapon: WeaponInstance;
  socket: WeaponGemSocketIndex | null;
}) {
  const { find, placements, dragTarget } = context;
  const gem = find.kind === "gem";
  const [confirmReplaceId, setConfirmReplaceId] = useState<string | null>(null);
  const confirmReplace =
    !gem && confirmReplaceId
      ? placements.find(
          (p) =>
            p.id === confirmReplaceId &&
            !p.blocked &&
            p.action.kind === "equip" &&
            Boolean(p.occupant),
        )
      : undefined;
  const carryoverPreview =
    find.kind === "weapon" && confirmReplace?.weapon
      ? previewGemCarryover(gameplay, confirmReplace.weapon, find)
      : null;

  if (gem) {
    const ownedWeapons = [...new Set(placements.map((p) => p.weapon))]
      .filter((w): w is WeaponInstance => Boolean(w))
      .sort((a, b) => (a.equippedSlot ?? 99) - (b.equippedSlot ?? 99));

    const selectWeaponForLeft = (targetWeapon: WeaponInstance) => {
      const weaponPlacements = placements.filter(
        (p) => p.weapon?.instanceId === targetWeapon.instanceId,
      );
      const preferred =
        weaponPlacements.find((p) => !p.blocked && !p.occupant) ??
        weaponPlacements.find((p) => !p.blocked) ??
        weaponPlacements[0];
      if (preferred) {
        context.preview(preferred.id, false);
      }
      onCancelGemReplace();
    };

    return (
      <div className={forgeStyles.board}>
        <div className={forgeStyles.sectionHead}>
          <h4>Your Weapons</h4>
          <small className={forgeStyles.hotbarHint}>
            Click a weapon to inspect on the left
          </small>
        </div>
        <p className={forgeStyles.gemBoardHint}>
          Select a weapon to place <strong>{find.def.name}</strong> on the left,
          or drag / click any socket below to move it quickly.
        </p>

        <div className={forgeStyles.gemWeaponList}>
          {ownedWeapons.map((group) => {
            const isSelectedWeapon = weapon.instanceId === group.instanceId;
            const groupPlacements = placements.filter(
              (p) => p.weapon?.instanceId === group.instanceId,
            );
            const hasCompatibleSocket = groupPlacements.some((p) => !p.blocked);
            const slotLabel =
              group.equippedSlot === null
                ? "Stored"
                : HOTBAR_SLOT_LABELS[group.equippedSlot];
            const gemCount = getInstalledGemCount(group);

            let statusBadge = null;
            if (isSelectedWeapon) {
              statusBadge = (
                <span className={forgeStyles.gemWeaponBadge}>Viewing</span>
              );
            } else if (!hasCompatibleSocket) {
              statusBadge = (
                <span
                  className={forgeStyles.gemWeaponBadge}
                  data-tone="blocked"
                >
                  Doesn&apos;t fit
                </span>
              );
            }

            return (
              <article
                className={forgeStyles.gemWeaponCard}
                data-compatible={hasCompatibleSocket}
                data-selected={isSelectedWeapon}
                key={group.instanceId}
              >
                <button
                  aria-label={`Inspect ${group.name} (${slotLabel}) on the left`}
                  aria-pressed={isSelectedWeapon}
                  className={forgeStyles.gemWeaponHeader}
                  onClick={() => selectWeaponForLeft(group)}
                  type="button"
                >
                  <div className={forgeStyles.gemWeaponArt}>
                    <WeaponStageIllustration
                      color={group.color}
                      family={group.family}
                      weaponKey={group.weaponKey}
                    />
                  </div>
                  <div className={forgeStyles.gemWeaponInfo}>
                    <div className={forgeStyles.gemWeaponTitleRow}>
                      <kbd className={forgeStyles.hotbarKey}>{slotLabel}</kbd>
                      <strong>{group.name}</strong>
                    </div>
                    <small>
                      {WEAPON_FAMILY_META[group.family].label} · {gemCount}/
                      {MAX_WEAPON_GEM_SOCKETS} Gems
                    </small>
                  </div>
                  {statusBadge}
                </button>

                <div className={forgeStyles.gemWeaponSockets}>
                  {groupPlacements.map((dest) => {
                    const { action, occupant, blocked } = dest;
                    if (action.kind !== "install") return null;
                    const installed = group.sockets[action.socket];
                    const crystal =
                      installed && getWeaponGemById(installed.gemId);
                    const isSelectedSocket =
                      context.hasSelectedTarget &&
                      isSelectedWeapon &&
                      socket === action.socket;
                    const isHovered = dragTarget === dest.id;
                    let slotSubtext = "Open";
                    if (blocked) slotSubtext = "Locked";
                    else if (isHovered) {
                      slotSubtext = occupant ? "Swap" : "Drop";
                    } else if (occupant) {
                      slotSubtext = occupant;
                    }

                    let slotIcon = <Plus aria-hidden="true" size={14} />;
                    if (crystal) {
                      slotIcon = (
                        <FacetedGemIcon
                          color={crystal.color}
                          cut={crystal.cut}
                          size={18}
                        />
                      );
                    } else if (blocked) {
                      slotIcon = <Lock aria-hidden="true" size={14} />;
                    }

                    return (
                      <button
                        aria-label={`${group.name} socket ${action.socket + 1}: ${occupant ?? "Open"}`}
                        aria-pressed={isSelectedSocket}
                        className={forgeStyles.gemSocketPill}
                        data-filled={Boolean(crystal)}
                        key={dest.id}
                        type="button"
                        {...placementProps(context, dest)}
                        disabled={Boolean(blocked)}
                        onClick={() => onGemSocketClick(dest)}
                        onMouseEnter={() => {
                          if (!activeGemReplace) {
                            context.preview(dest.id, false);
                          }
                        }}
                        title={blocked ?? occupant ?? "Click or drop gem here"}
                      >
                        <span className={forgeStyles.gemSocketNum}>
                          #{action.socket + 1}
                        </span>
                        {slotIcon}
                        <span className={forgeStyles.gemSocketLabel}>
                          {slotSubtext}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </article>
            );
          })}
        </div>

        {activeGemReplace?.occupant ? (
          <div
            aria-live="polite"
            className={forgeStyles.replaceConfirm}
            data-right-only={!showRightGemReplace}
            role="alertdialog"
          >
            <div>
              <strong>Replace {activeGemReplace.occupant}?</strong>
              <p>
                Placing <strong>{find.def.name}</strong> in{" "}
                <strong>{activeGemReplace.label}</strong> will replace and
                discard <strong>{activeGemReplace.occupant}</strong>.
              </p>
            </div>
            <div className={forgeStyles.replaceConfirmActions}>
              <button
                className={forgeStyles.replaceCancelBtn}
                onClick={onCancelGemReplace}
                type="button"
              >
                Cancel
              </button>
              <button
                className={forgeStyles.replaceConfirmBtn}
                onClick={() => {
                  const action = activeGemReplace.action;
                  onCancelGemReplace();
                  context.accept?.(action);
                }}
                type="button"
              >
                Replace Gem
              </button>
            </div>
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <div className={forgeStyles.board}>
      <div className={forgeStyles.sectionHead}>
        <h4>Hotbar Loadout</h4>
        <small className={forgeStyles.hotbarHint}>
          Drag or click LMB · Q · E to equip {find.def.name}
        </small>
      </div>
      <div className={forgeStyles.hotbarRow}>
        {HOTBAR_SLOT_INDICES.map((slotIdx) => {
          if (slotIdx === CLASS_ABILITY_SLOT_INDEX) {
            const classAbility = resolveSlotAbility(
              gameplay,
              CLASS_ABILITY_SLOT_INDEX,
            );
            return (
              <div className={forgeStyles.hotbarSlotWrap} key={slotIdx}>
                <div
                  aria-disabled="true"
                  className={forgeStyles.hotbarCard}
                  data-filled={Boolean(classAbility)}
                  data-reserved="true"
                  title="RMB is reserved for your evolution class ability."
                >
                  <kbd className={forgeStyles.hotbarKey}>
                    {HOTBAR_SLOT_LABELS[slotIdx]}
                  </kbd>
                  {classAbility ? (
                    <>
                      <AbilityMedallionGlyph
                        ability={classAbility}
                        affinityPath={gameplay.affinityPath}
                        size={28}
                      />
                      <strong>{classAbility.name}</strong>
                      <span className={forgeStyles.hotbarHint}>Class</span>
                    </>
                  ) : (
                    <span className={forgeStyles.hotbarEmpty}>
                      <Lock aria-hidden="true" size={16} />
                      Class · Lv.5
                    </span>
                  )}
                </div>
              </div>
            );
          }

          const dest = placements.find(
            (p) => p.action.kind === "equip" && p.action.slot === slotIdx,
          );
          if (!dest) return null;
          const { action, occupant, blocked } = dest;
          const selected =
            context.hasSelectedTarget &&
            action.kind === "equip" &&
            context.targetSlot === action.slot;
          const held = action.kind === "equip" && dest.weapon;
          let verb = occupant ? "Replace" : "Equip";
          if (dragTarget === dest.id) {
            verb = occupant ? "Swap" : "Place";
          }
          if (blocked) verb = "Locked";

          let slotGraphic = <Plus aria-hidden="true" size={18} />;
          if (held) {
            slotGraphic = (
              <WeaponStageIllustration
                color={held.color}
                family={held.family}
                weaponKey={held.weaponKey}
              />
            );
          } else if (blocked) {
            slotGraphic = <Lock aria-hidden="true" size={18} />;
          }

          return (
            <div className={forgeStyles.hotbarSlotWrap} key={slotIdx}>
              <button
                className={forgeStyles.hotbarCard}
                data-filled={Boolean(held || occupant)}
                data-selected={selected}
                type="button"
                {...placementProps(context, dest)}
                aria-label={`${dest.label}: ${occupant ?? "Empty"} · ${verb}`}
                aria-pressed={selected}
                onClick={() => {
                  if (!blocked && action.kind === "equip" && context.accept) {
                    if (!occupant) {
                      setConfirmReplaceId(null);
                      context.accept(action);
                      return;
                    }
                    context.preview(dest.id, true);
                    setConfirmReplaceId(dest.id);
                    return;
                  }
                  context.preview(dest.id, true);
                }}
                onMouseEnter={() => {
                  if (!confirmReplaceId) {
                    context.preview(dest.id, false);
                  }
                }}
                title={blocked ?? occupant ?? `Equip on ${dest.label}`}
              >
                <kbd className={forgeStyles.hotbarKey}>{dest.label}</kbd>
                {slotGraphic}
                <strong>{occupant ?? "Empty"}</strong>
                <span className={forgeStyles.hotbarActionVerb}>{verb}</span>
              </button>
            </div>
          );
        })}
      </div>
      {confirmReplace?.occupant ? (
        <div
          aria-live="polite"
          className={forgeStyles.replaceConfirm}
          role="alertdialog"
        >
          <div>
            <strong>Drop {confirmReplace.occupant}?</strong>
            <p>
              Equipping <strong>{find.def.name}</strong> on{" "}
              <strong>{confirmReplace.label}</strong> will replace and drop{" "}
              <strong>{confirmReplace.occupant}</strong>.
            </p>
            {carryoverPreview && carryoverPreview.kept.length > 0 ? (
              <p className={forgeStyles.carryoverKept}>
                Keeping gems:{" "}
                <strong>
                  {carryoverPreview.kept.map((g) => g.name).join(", ")}
                </strong>
              </p>
            ) : null}
            {carryoverPreview && carryoverPreview.lost.length > 0 ? (
              <p className={forgeStyles.carryoverLost}>
                Won&apos;t fit (dropped):{" "}
                <strong>
                  {carryoverPreview.lost.map((g) => g.name).join(", ")}
                </strong>
              </p>
            ) : null}
          </div>
          <div className={forgeStyles.replaceConfirmActions}>
            <button
              className={forgeStyles.replaceCancelBtn}
              onClick={() => setConfirmReplaceId(null)}
              type="button"
            >
              Cancel
            </button>
            <button
              className={forgeStyles.replaceConfirmBtn}
              onClick={() => {
                const action = confirmReplace.action;
                setConfirmReplaceId(null);
                context.accept?.(action);
              }}
              type="button"
            >
              Drop &amp; Equip
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
