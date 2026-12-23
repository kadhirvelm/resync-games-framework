/** @jsxRuntime automatic */
/** @jsxImportSource react */
"use client";

import {
  ArrowRight,
  Crosshair,
  Flame,
  Footprints,
  Leaf,
  Lock,
  Plus,
  Snowflake,
  Sparkles,
  Swords,
  X,
  Zap,
} from "lucide-react";
import { type CSSProperties, useEffect, useMemo, useState } from "react";
import type { ActiveAbilityDefinition } from "../logic/abilities";
import {
  ACTION_BUTTON_INDICES,
  type ActionButtonIndex,
  type ActionKeybindTuple,
  type ActionSlotOrder,
  DEFAULT_ACTION_KEYBINDS,
  DEFAULT_ACTION_SLOT_ORDER,
} from "../logic/actionBindings";
import {
  getEquippedAbilityInSlot,
  getEquippedMovementAbility,
} from "../logic/gameplayLoop";
import {
  BASIC_ATTACK_RANGE,
  findClassAbilitySlot,
  type GameplayState,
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
  getMovementGemSockets,
  getWeaponArsenal,
  getWeaponBaseById,
  getWeaponElementalReactions,
  getWeaponGemById,
  MAX_WEAPON_GEM_SOCKETS,
  MOVEMENT_WEAPON_TARGET_ID,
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

import { DropIconButton } from "./DropIconButton";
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

export interface WeaponFocusTarget {
  gemId?: string;
  socketIndex?: WeaponGemSocketIndex;
  weaponBaseId?: string;
  weaponInstanceId?: string;
}

interface WeaponForgeModalProps {
  actionKeybinds?: ActionKeybindTuple;
  actionSlotOrder?: ActionSlotOrder;
  activeSocket?: WeaponGemSocketIndex | null;
  activeWeaponId?: string;
  focusedTarget?: WeaponFocusTarget | null;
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
  onSwapActionButtons?: (
    fromButton: ActionButtonIndex,
    toButton: ActionButtonIndex,
  ) => void;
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
 * Formats a world distance in human-intuitive meters (`m`, where `1` unit ≈ `1m`)
 * paired with its plain category label (`Reach`, `Range`, `Radius`, or `Distance`).
 * @param units - Distance or radius in world units
 * @param label - Stat category header
 * @returns Plain label and formatted meter value
 */
function formatDistanceStat(
  units: number,
  label: "Distance" | "Radius" | "Range" | "Reach",
): { rangeLabel: string; rangeValue: string } {
  return {
    rangeLabel: label,
    rangeValue: `${units.toFixed(1)}m`,
  };
}

/**
 * Formats knockback distance as a simple meter readout.
 * @param units - Knockback distance in world units
 * @returns Knockback trait label in meters
 */
function formatRelativeKnockback(units: number): string {
  return `Knockback ${units.toFixed(1)}m`;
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
    const delivery = ability.powerRecipe.delivery;
    if (compiled.critChance >= 0.08) {
      traits.push(
        `${Math.round(compiled.critChance * 100)}% Crit (${compiled.critMultiplier.toFixed(1)}×)`,
      );
    }
    const dist = formatDistanceStat(
      reach,
      delivery === "movement" ? "Distance" : "Reach",
    );
    return {
      cooldown,
      mana,
      primaryLabel: delivery === "movement" ? "Power" : "Damage",
      primaryValue: delivery === "movement" ? "Mobility" : `${dmg}`,
      rangeLabel: dist.rangeLabel,
      rangeValue: dist.rangeValue,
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
        traits.push(formatRelativeKnockback(eff.knockbackDist));
      }
      return {
        cooldown,
        mana,
        primaryLabel: "Damage",
        primaryValue: `${dmg}`,
        ...formatDistanceStat(eff.radius, "Radius"),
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
        ...formatDistanceStat(eff.radius, "Radius"),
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
        ...formatDistanceStat(spec.maxRange, "Range"),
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
        ...formatDistanceStat(reach, "Reach"),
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
        ...formatDistanceStat(eff.radius, "Radius"),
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
        ...formatDistanceStat(BASIC_ATTACK_RANGE, "Reach"),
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
 * Small lock icon placed beside Class & Movement tags with a delayed hover/focus
 * tooltip explaining that the skill is required and must remain equipped.
 * @param props - Custom tooltip text explaining why the skill is locked
 * @returns Accessible lock badge with delayed tooltip
 */
function RequiredSkillLockBadge({ tooltip }: { tooltip: string }) {
  return (
    <span
      aria-label={tooltip}
      className={forgeStyles.requiredLockBadge}
      data-tooltip={tooltip}
      role="img"
    >
      <Lock aria-hidden="true" size={11} strokeWidth={2.5} />
    </span>
  );
}

/**
 * Bottom-left row of socketed gem orbs on each weapon / Movement card with
 * hover popovers and direct drag-and-drop gem swapping / reordering.
 * @param props - Target weapon ID, 3-socket tuple, and optional drag/drop callbacks
 * @returns Gem badge row element
 */
function CardGemBadges({
  canDrag,
  draggingGem,
  dragOverTarget,
  onDragEndGem,
  onDragLeaveSocket,
  onDragOverSocket,
  onDragStartGem,
  onDropOnSocket,
  sockets,
  targetId,
}: {
  canDrag: boolean;
  draggingGem: { socketIndex: WeaponGemSocketIndex; weaponId: string } | null;
  dragOverTarget: {
    socketIndex: WeaponGemSocketIndex;
    weaponId: string;
  } | null;
  onDragEndGem: () => void;
  onDragLeaveSocket: (
    weaponId: string,
    socketIndex: WeaponGemSocketIndex,
  ) => void;
  onDragOverSocket: (
    weaponId: string,
    socketIndex: WeaponGemSocketIndex,
  ) => void;
  onDragStartGem: (weaponId: string, socketIndex: WeaponGemSocketIndex) => void;
  onDropOnSocket: (weaponId: string, socketIndex: WeaponGemSocketIndex) => void;
  sockets: readonly ({ gemId: string } | null)[];
  targetId: string;
}) {
  return (
    <div className={forgeStyles.cardGemRow}>
      {WEAPON_GEM_SOCKET_INDICES.map((sIdx) => {
        const s = sockets[sIdx];
        const gDef = s ? getWeaponGemById(s.gemId) : null;
        const isSelfDrag =
          draggingGem?.weaponId === targetId &&
          draggingGem.socketIndex === sIdx;
        const isDropTarget =
          draggingGem !== null &&
          !isSelfDrag &&
          (draggingGem.weaponId !== MOVEMENT_WEAPON_TARGET_ID ||
            targetId === MOVEMENT_WEAPON_TARGET_ID) &&
          (targetId !== MOVEMENT_WEAPON_TARGET_ID ||
            draggingGem.weaponId === MOVEMENT_WEAPON_TARGET_ID);
        const isDragOver =
          isDropTarget &&
          dragOverTarget?.weaponId === targetId &&
          dragOverTarget.socketIndex === sIdx;
        return (
          <span
            aria-label={
              gDef
                ? `Socket ${sIdx + 1}: ${gDef.name} — ${gDef.description}. Drag onto another socket to move or swap.`
                : `Socket ${sIdx + 1}: Empty. Drop a gem here.`
            }
            className={forgeStyles.cardGemOrb}
            data-drag-over={isDragOver}
            data-dragging={isSelfDrag}
            data-drop-ready={isDropTarget}
            data-filled={Boolean(gDef)}
            draggable={Boolean(gDef && canDrag)}
            key={sIdx}
            onDragEnd={onDragEndGem}
            onDragLeave={() => onDragLeaveSocket(targetId, sIdx)}
            onDragOver={(e) => {
              if (!isDropTarget) return;
              e.preventDefault();
              e.stopPropagation();
              e.dataTransfer.dropEffect = "move";
              onDragOverSocket(targetId, sIdx);
            }}
            onDragStart={(e) => {
              if (!gDef || !canDrag) return;
              e.stopPropagation();
              onDragStartGem(targetId, sIdx);
              e.dataTransfer.effectAllowed = "move";
              e.dataTransfer.setData("text/plain", `gem:${targetId}:${sIdx}`);
            }}
            onDrop={(e) => {
              if (!isDropTarget) return;
              e.preventDefault();
              e.stopPropagation();
              onDropOnSocket(targetId, sIdx);
            }}
            role="img"
            style={
              gDef
                ? ({
                    "--gem-accent": gDef.color,
                  } as CSSProperties)
                : undefined
            }
          >
            {gDef ? (
              <FacetedGemIcon color={gDef.color} cut={gDef.cut} size={13} />
            ) : null}
            <span aria-hidden="true" className={forgeStyles.cardGemPopover}>
              {gDef ? (
                <>
                  <strong>{gDef.name}</strong>
                  <span>{gDef.description}</span>
                </>
              ) : (
                <strong>Empty Socket {sIdx + 1}</strong>
              )}
            </span>
          </span>
        );
      })}
    </div>
  );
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
/** Resolves the equipped weapon and optional socket matching a notification focus target. */
function resolveFocusedWeaponTarget(
  target: WeaponFocusTarget | null | undefined,
  equippedWeapons: readonly WeaponInstance[],
): {
  socketIndex: WeaponGemSocketIndex | null;
  weapon: WeaponInstance | undefined;
} {
  if (!target) return { socketIndex: null, weapon: undefined };
  const matchedWeapon =
    (target.weaponInstanceId
      ? equippedWeapons.find((w) => w.instanceId === target.weaponInstanceId)
      : undefined) ??
    (target.weaponBaseId
      ? equippedWeapons.find((w) => w.baseId === target.weaponBaseId)
      : undefined);
  if (!matchedWeapon) return { socketIndex: null, weapon: undefined };
  let matchedSocket: WeaponGemSocketIndex | null = null;
  if (target.socketIndex !== undefined) {
    matchedSocket = target.socketIndex;
  } else if (target.gemId) {
    const idx = matchedWeapon.sockets.findIndex(
      (s) => s?.gemId === target.gemId,
    );
    if (idx === 0 || idx === 1 || idx === 2) {
      matchedSocket = idx;
    }
  }
  return { socketIndex: matchedSocket, weapon: matchedWeapon };
}

export function WeaponForgeModal({
  actionKeybinds = DEFAULT_ACTION_KEYBINDS,
  actionSlotOrder = DEFAULT_ACTION_SLOT_ORDER,
  activeSocket,
  activeWeaponId,
  focusedTarget,
  gameplay,
  onClose,
  onDropWeapon,
  onMoveGem,
  initialWeaponId,
  onSwapActionButtons,
  onSwapHotbarSlots,
  onUninstallGem,
  pendingFind,
}: WeaponForgeModalProps) {
  const arsenal = getWeaponArsenal(gameplay);
  const equippedWeapons = arsenal.weapons.filter(
    (w) => w.equippedSlot !== null,
  );

  const initialFocus = resolveFocusedWeaponTarget(
    focusedTarget,
    equippedWeapons,
  );
  const initialWeapon =
    initialFocus.weapon ??
    equippedWeapons.find((w) => w.instanceId === initialWeaponId) ??
    equippedWeapons[0];

  const [selectedSlot, setSelectedSlot] = useState<
    HotbarSlotIndex | "movement"
  >(initialWeapon?.equippedSlot ?? 0);
  const [internalWeaponId, setInternalWeaponId] = useState<string>(
    initialWeapon?.instanceId ?? "",
  );
  const [internalSocket, setInternalSocket] =
    useState<WeaponGemSocketIndex | null>(initialFocus.socketIndex);
  const [focusedWeaponId, setFocusedWeaponId] = useState<string | null>(
    initialFocus.weapon?.instanceId ?? null,
  );
  const [focusedSocketIndex, setFocusedSocketIndex] =
    useState<WeaponGemSocketIndex | null>(initialFocus.socketIndex);

  useEffect(() => {
    if (!focusedTarget) {
      setFocusedWeaponId(null);
      setFocusedSocketIndex(null);
      return;
    }
    const resolved = resolveFocusedWeaponTarget(focusedTarget, equippedWeapons);
    setFocusedWeaponId(resolved.weapon?.instanceId ?? null);
    setFocusedSocketIndex(resolved.socketIndex);
    if (resolved.weapon) {
      if (resolved.weapon.equippedSlot !== null) {
        setSelectedSlot(resolved.weapon.equippedSlot);
      }
      setInternalWeaponId(resolved.weapon.instanceId);
      setInternalSocket(resolved.socketIndex);
    }
  }, [focusedTarget, equippedWeapons]);
  const [draggingButton, setDraggingButton] =
    useState<ActionButtonIndex | null>(null);
  const [dragOverButton, setDragOverButton] =
    useState<ActionButtonIndex | null>(null);
  const [draggingGem, setDraggingGem] = useState<{
    socketIndex: WeaponGemSocketIndex;
    weaponId: string;
  } | null>(null);
  const [dragOverSocket, setDragOverSocket] =
    useState<WeaponGemSocketIndex | null>(null);
  const [dragOverCardSocket, setDragOverCardSocket] = useState<{
    socketIndex: WeaponGemSocketIndex;
    weaponId: string;
  } | null>(null);
  const [hoveredSocket, setHoveredSocket] =
    useState<WeaponGemSocketIndex | null>(null);

  const selectedWeaponId = pendingFind
    ? (activeWeaponId ?? internalWeaponId)
    : internalWeaponId;
  const selectedSocket =
    activeSocket === undefined ? internalSocket : activeSocket;
  const setSelectedSocket = setInternalSocket;

  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const movementButtonIdx =
    ACTION_BUTTON_INDICES.find((i) => actionSlotOrder[i] === "movement") ?? 4;
  const movementKeyLabel = actionKeybinds[movementButtonIdx].label;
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
  const isMovementSelected = !pendingFind && selectedSlot === "movement";
  const slotWeapon =
    selectedSlot === "movement"
      ? undefined
      : equippedWeapons.find((w) => w.equippedSlot === selectedSlot);
  const fallbackWeapon =
    equippedWeapons.find((w) => w.instanceId === selectedWeaponId) ??
    equippedWeapons[0];
  const weapon: WeaponInstance | undefined = pendingFind
    ? fallbackWeapon
    : slotWeapon;

  const activeSlotAbility =
    !weapon && selectedSlot !== "movement"
      ? resolveSlotAbility(gameplay, selectedSlot)
      : undefined;

  const movementAbility = getEquippedMovementAbility(gameplay);
  const movementSockets = useMemo(
    () => getMovementGemSockets(gameplay),
    [gameplay],
  );
  const movementSummary = useMemo(
    () =>
      movementAbility
        ? summarizeAbilityInspectorStats(movementAbility, gameplay)
        : {
            cooldown: "0.85s",
            mana: "12 MP",
            primaryLabel: "Distance",
            primaryValue: "3.0m",
            rangeLabel: "Distance",
            rangeValue: "3.0m",
            traits: ["i-Frames", "Perfect Dodge"],
          },
    [gameplay, movementAbility],
  );

  const compiledAbility = useMemo(
    () => (weapon ? compileWeaponToAbility(weapon) : null),
    [weapon],
  );
  const reactions = useMemo(
    () => (weapon ? getWeaponElementalReactions(weapon) : []),
    [weapon],
  );

  const inspectedSummary = useMemo(() => {
    if (isMovementSelected) {
      return movementSummary;
    }
    if (compiledAbility) {
      return summarizeAbilityInspectorStats(compiledAbility, gameplay);
    }
    if (activeSlotAbility) {
      return summarizeAbilityInspectorStats(activeSlotAbility, gameplay);
    }
    return null;
  }, [
    activeSlotAbility,
    compiledAbility,
    gameplay,
    isMovementSelected,
    movementSummary,
  ]);

  if (pendingFind && !fallbackWeapon) return null;

  const activeSocketGem =
    weapon && selectedSocket !== null
      ? (() => {
          const s = weapon.sockets[selectedSocket];
          return s ? getWeaponGemById(s.gemId) : null;
        })()
      : null;
  const activeMovementSocketGem =
    isMovementSelected && selectedSocket !== null
      ? (() => {
          const s = movementSockets[selectedSocket];
          return s ? getWeaponGemById(s.gemId) : null;
        })()
      : null;
  const hoveredSocketGem = (() => {
    if (hoveredSocket === null) return null;
    if (weapon) {
      const s = weapon.sockets[hoveredSocket];
      return s ? (getWeaponGemById(s.gemId) ?? null) : null;
    }
    if (isMovementSelected) {
      const s = movementSockets[hoveredSocket];
      return s ? (getWeaponGemById(s.gemId) ?? null) : null;
    }
    return null;
  })();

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

  // Determine left-pane header copy
  const selectedSlotLabel =
    selectedSlot === "movement" ? "Space" : HOTBAR_SLOT_LABELS[selectedSlot];
  let titleLabel = `Slot ${selectedSlotLabel} · Empty`;
  let titleIcon = <Plus aria-hidden="true" size={18} />;

  const classAbilitySlot = findClassAbilitySlot(gameplay);
  if (isMovementSelected) {
    titleLabel = movementAbility?.name ?? "Dodge Dash";
    titleIcon = (
      <Footprints
        aria-hidden="true"
        color={movementAbility?.color ?? "#0284c7"}
        size={20}
      />
    );
  } else if (weapon && familyMeta) {
    titleLabel = weapon.name;
    if (weapon.family === "ranged") {
      titleIcon = (
        <Crosshair aria-hidden="true" color={familyMeta.color} size={20} />
      );
    } else if (weapon.family === "beam") {
      titleIcon = <Zap aria-hidden="true" color={familyMeta.color} size={20} />;
    } else {
      titleIcon = (
        <Swords aria-hidden="true" color={familyMeta.color} size={20} />
      );
    }
  } else if (activeSlotAbility) {
    titleLabel = activeSlotAbility.name;
    titleIcon = (
      <Sparkles aria-hidden="true" color={activeSlotAbility.color} size={20} />
    );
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
          <div className={forgeStyles.leftTitleRow}>
            <span className={forgeStyles.leftTitleIcon}>{titleIcon}</span>
            <h2 className={styles.inspectName} id="wanderers-forge-title">
              {titleLabel}
            </h2>
          </div>
        </div>

        <div className={forgeStyles.weaponStage}>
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
                  {hoveredSocket !== null && hoveredSocketGem ? (
                    <div
                      aria-hidden="true"
                      className={forgeStyles.socketPopover}
                      data-socket={hoveredSocket}
                      role="tooltip"
                    >
                      <div className={forgeStyles.socketPopoverHead}>
                        <FacetedGemIcon
                          color={hoveredSocketGem.color}
                          cut={hoveredSocketGem.cut}
                          size={16}
                        />
                        <strong>{hoveredSocketGem.name}</strong>
                      </div>
                      <p>{hoveredSocketGem.description}</p>
                    </div>
                  ) : null}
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
                    const isSocketDragOver =
                      !pendingFind &&
                      draggingGem !== null &&
                      draggingGem.weaponId === weapon.instanceId &&
                      draggingGem.socketIndex !== idx &&
                      dragOverSocket === idx;
                    const isFocusedOrb =
                      focusedWeaponId === weapon.instanceId &&
                      focusedSocketIndex === idx;
                    return (
                      <button
                        aria-label={`${weapon.name} socket ${idx + 1}: ${def?.name ?? "Open"}`}
                        aria-pressed={isSelected}
                        className={forgeStyles.socketOrb}
                        data-drag-over={isSocketDragOver}
                        data-dragging={
                          draggingGem?.weaponId === weapon.instanceId &&
                          draggingGem.socketIndex === idx
                        }
                        data-filled={Boolean(def)}
                        data-focused={isFocusedOrb ? "true" : undefined}
                        data-selected={isSelected}
                        draggable={Boolean(def && onMoveGem && !pendingFind)}
                        key={idx}
                        {...placementProps(pendingFind, dest)}
                        disabled={
                          !!pendingFind && (!dest || Boolean(dest.blocked))
                        }
                        onClick={() => {
                          setFocusedSocketIndex(null);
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
                          setDragOverButton(null);
                          setDragOverSocket(null);
                        }}
                        onDragLeave={() => {
                          if (dragOverSocket === idx) setDragOverSocket(null);
                        }}
                        onDragOver={(e) => {
                          if (
                            pendingFind ||
                            !draggingGem ||
                            draggingGem.weaponId !== weapon.instanceId ||
                            draggingGem.socketIndex === idx
                          ) {
                            return;
                          }
                          e.preventDefault();
                          e.dataTransfer.dropEffect = "move";
                          setDragOverSocket(idx);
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
                        onDrop={(e) => {
                          if (
                            pendingFind ||
                            !draggingGem ||
                            draggingGem.weaponId !== weapon.instanceId ||
                            draggingGem.socketIndex === idx
                          ) {
                            return;
                          }
                          e.preventDefault();
                          const fromSocket = draggingGem.socketIndex;
                          setDraggingGem(null);
                          setDragOverSocket(null);
                          handleMoveGem(
                            weapon.instanceId,
                            fromSocket,
                            weapon.instanceId,
                            idx,
                          );
                          setSelectedSocket(idx);
                        }}
                        onMouseEnter={() => {
                          setHoveredSocket(idx);
                          if (dest && isGemPlacement && !activeGemReplace) {
                            pendingFind?.preview(dest.id, false);
                          }
                        }}
                        onMouseLeave={() => {
                          setHoveredSocket((cur) => (cur === idx ? null : cur));
                        }}
                        style={
                          def
                            ? ({
                                "--gem-glow": `${def.color}66`,
                                borderColor: def.color,
                              } as CSSProperties)
                            : undefined
                        }
                        title={dest?.blocked ?? (def ? undefined : orbTitle)}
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
            ) : isMovementSelected ? (
              <>
                <div
                  className={forgeStyles.weaponMedallion}
                  style={{ borderColor: movementAbility?.color ?? "#0284c7" }}
                >
                  <Footprints
                    aria-hidden="true"
                    color={movementAbility?.color ?? "#0284c7"}
                    size={44}
                  />
                </div>
                {movementAbility?.powerRecipe ? (
                  <fieldset
                    aria-label="Movement gem sockets"
                    className={forgeStyles.socketArc}
                  >
                    {hoveredSocket !== null && hoveredSocketGem ? (
                      <div
                        aria-hidden="true"
                        className={forgeStyles.socketPopover}
                        data-socket={hoveredSocket}
                        role="tooltip"
                      >
                        <div className={forgeStyles.socketPopoverHead}>
                          <FacetedGemIcon
                            color={hoveredSocketGem.color}
                            cut={hoveredSocketGem.cut}
                            size={16}
                          />
                          <strong>{hoveredSocketGem.name}</strong>
                        </div>
                        <p>{hoveredSocketGem.description}</p>
                      </div>
                    ) : null}
                    {WEAPON_GEM_SOCKET_INDICES.map((idx) => {
                      const sock = movementSockets[idx];
                      const def = sock ? getWeaponGemById(sock.gemId) : null;
                      const isSelected = selectedSocket === idx;
                      const orbTitle = def
                        ? `${def.name} — ${def.tagline}`
                        : `Empty Movement Socket ${idx + 1} (Status Gem)`;
                      const isMoveSocketDragOver =
                        !pendingFind &&
                        draggingGem !== null &&
                        draggingGem.weaponId === MOVEMENT_WEAPON_TARGET_ID &&
                        draggingGem.socketIndex !== idx &&
                        dragOverSocket === idx;
                      return (
                        <button
                          aria-label={`${movementAbility.name} socket ${idx + 1}: ${def?.name ?? "Open"}`}
                          aria-pressed={isSelected}
                          className={forgeStyles.socketOrb}
                          data-drag-over={isMoveSocketDragOver}
                          data-dragging={
                            draggingGem?.weaponId ===
                              MOVEMENT_WEAPON_TARGET_ID &&
                            draggingGem.socketIndex === idx
                          }
                          data-filled={Boolean(def)}
                          data-selected={isSelected}
                          draggable={Boolean(def && onMoveGem && !pendingFind)}
                          key={idx}
                          onClick={() =>
                            setSelectedSocket(isSelected ? null : idx)
                          }
                          onDragEnd={() => {
                            setDraggingGem(null);
                            setDragOverSocket(null);
                          }}
                          onDragLeave={() => {
                            if (dragOverSocket === idx) setDragOverSocket(null);
                          }}
                          onDragOver={(e) => {
                            if (
                              pendingFind ||
                              !draggingGem ||
                              draggingGem.weaponId !==
                                MOVEMENT_WEAPON_TARGET_ID ||
                              draggingGem.socketIndex === idx
                            ) {
                              return;
                            }
                            e.preventDefault();
                            e.dataTransfer.dropEffect = "move";
                            setDragOverSocket(idx);
                          }}
                          onDragStart={(e) => {
                            if (!def || !onMoveGem || pendingFind) return;
                            setDraggingGem({
                              socketIndex: idx,
                              weaponId: MOVEMENT_WEAPON_TARGET_ID,
                            });
                            e.dataTransfer.effectAllowed = "move";
                            e.dataTransfer.setData(
                              "text/plain",
                              `gem:${MOVEMENT_WEAPON_TARGET_ID}:${idx}`,
                            );
                          }}
                          onDrop={(e) => {
                            if (
                              pendingFind ||
                              !draggingGem ||
                              draggingGem.weaponId !==
                                MOVEMENT_WEAPON_TARGET_ID ||
                              draggingGem.socketIndex === idx
                            ) {
                              return;
                            }
                            e.preventDefault();
                            const fromSocket = draggingGem.socketIndex;
                            setDraggingGem(null);
                            setDragOverSocket(null);
                            handleMoveGem(
                              MOVEMENT_WEAPON_TARGET_ID,
                              fromSocket,
                              MOVEMENT_WEAPON_TARGET_ID,
                              idx,
                            );
                            setSelectedSocket(idx);
                          }}
                          onMouseEnter={() => setHoveredSocket(idx)}
                          onMouseLeave={() =>
                            setHoveredSocket((cur) =>
                              cur === idx ? null : cur,
                            )
                          }
                          style={
                            def
                              ? ({
                                  "--gem-glow": `${def.color}66`,
                                  borderColor: def.color,
                                } as CSSProperties)
                              : undefined
                          }
                          title={def ? undefined : orbTitle}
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
                <Plus aria-hidden="true" color="#64748b" size={40} />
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
                  <span className={forgeStyles.inspectorSignature}>
                    {activeSocketGem.tagline}
                  </span>
                </div>
                <p className={forgeStyles.inspectorDesc}>
                  {activeSocketGem.description}
                </p>
                {!pendingFind
                  ? (() => {
                      const unslotCheck = checkGemUnslotSafety(
                        weapon,
                        selectedSocket,
                      );
                      const moveTargets =
                        onMoveGem && unslotCheck.allowed
                          ? equippedWeapons.filter((other) => {
                              if (other.instanceId === weapon.instanceId) {
                                return false;
                              }
                              const openIdx = findFirstEmptySocket(other);
                              if (openIdx === null) return false;
                              return checkGemCompatibilityForWeapon(
                                other,
                                activeSocketGem,
                                openIdx,
                              ).allowed;
                            })
                          : [];
                      return (
                        <div className={forgeStyles.inspectorFooterRow}>
                          <div className={forgeStyles.inspectorTags}>
                            {moveTargets.map((targetWpn) => (
                              <button
                                aria-label={`Move ${activeSocketGem.name} to ${targetWpn.name}`}
                                className={forgeStyles.moveGemBtn}
                                key={targetWpn.instanceId}
                                onClick={() =>
                                  handleMoveGem(
                                    weapon.instanceId,
                                    selectedSocket,
                                    targetWpn.instanceId,
                                  )
                                }
                                type="button"
                              >
                                <ArrowRight aria-hidden="true" size={11} />
                                {targetWpn.name}
                              </button>
                            ))}
                          </div>
                          <DropIconButton
                            ariaLabel={`Drop ${activeSocketGem.name}`}
                            disabled={!unslotCheck.allowed}
                            onClick={() =>
                              handleUninstall(weapon, selectedSocket)
                            }
                            tooltip={
                              unslotCheck.allowed
                                ? `Drop ${activeSocketGem.name}`
                                : unslotCheck.reason
                            }
                          />
                        </div>
                      );
                    })()
                  : null}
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
          ) : isMovementSelected ? (
            activeMovementSocketGem && selectedSocket !== null ? (
              <>
                <div className={forgeStyles.inspectorCardHead}>
                  <strong>
                    Socket {selectedSocket + 1} · {activeMovementSocketGem.name}
                  </strong>
                  <span className={forgeStyles.inspectorSignature}>
                    Space · Status Gem
                  </span>
                </div>
                <p className={forgeStyles.inspectorDesc}>
                  {activeMovementSocketGem.description}
                </p>
                {onUninstallGem ? (
                  <div className={forgeStyles.inspectorFooterRow}>
                    <span className={forgeStyles.inspectorTag}>
                      {activeMovementSocketGem.tagline}
                    </span>
                    <DropIconButton
                      ariaLabel={`Drop ${activeMovementSocketGem.name}`}
                      onClick={() => {
                        const res = onUninstallGem(
                          MOVEMENT_WEAPON_TARGET_ID,
                          selectedSocket,
                        );
                        setErrorMessage(res.ok ? null : res.message);
                        if (res.ok) setSelectedSocket(null);
                      }}
                      tooltip={`Drop ${activeMovementSocketGem.name}`}
                    />
                  </div>
                ) : null}
              </>
            ) : (
              <>
                <div className={forgeStyles.inspectorCardHead}>
                  <strong>{movementAbility?.name ?? "Dodge Dash"}</strong>
                  <span className={forgeStyles.inspectorSignature}>
                    {movementKeyLabel} · Movement
                  </span>
                </div>
                <p className={forgeStyles.inspectorDesc}>
                  {movementAbility?.description ??
                    "Snappy evasive burst with brief invulnerability frames. Dodging right through an enemy attack triggers Perfect Dodge (+25 MP and +35% next-hit empower)."}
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
            )
          ) : (
            <p className={forgeStyles.inspectorDesc}>
              Walk up to any weapon in the Wilds and press [G] to equip it into{" "}
              {selectedSlotLabel}, or drag an equipped weapon or class ability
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
            actionKeybinds={actionKeybinds}
            actionSlotOrder={actionSlotOrder}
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
            <div className={forgeStyles.hotbarRow}>
              {ACTION_BUTTON_INDICES.map((btnIdx) => {
                const slotContent = actionSlotOrder[btnIdx];
                const keyLabel = actionKeybinds[btnIdx].label;
                const isMovementCard = slotContent === "movement";
                const slotIdx = isMovementCard ? null : slotContent;
                const isSelectedSlot = selectedSlot === slotContent;
                const cardWeapon =
                  slotIdx !== null
                    ? equippedWeapons.find((w) => w.equippedSlot === slotIdx)
                    : undefined;
                const cardAbility =
                  slotIdx !== null && !cardWeapon
                    ? resolveSlotAbility(gameplay, slotIdx)
                    : undefined;
                const isClassSlot =
                  slotIdx !== null &&
                  slotIdx === classAbilitySlot &&
                  Boolean(cardAbility);
                const isFilled = Boolean(
                  isMovementCard || cardWeapon || cardAbility,
                );
                const canSwap = Boolean(
                  onSwapActionButtons || onSwapHotbarSlots,
                );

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

                const isSlotDragOver =
                  draggingButton !== null &&
                  draggingButton !== btnIdx &&
                  dragOverButton === btnIdx;
                const isGemDragOver =
                  canAcceptDraggedGem && dragOverButton === btnIdx;
                const cardGemTargetId = cardWeapon
                  ? cardWeapon.instanceId
                  : isMovementCard && movementAbility?.powerRecipe
                    ? MOVEMENT_WEAPON_TARGET_ID
                    : null;
                const cardGemSockets =
                  cardWeapon?.sockets ??
                  (isMovementCard && movementAbility?.powerRecipe
                    ? movementSockets
                    : null);
                const isDragOver = isSlotDragOver || isGemDragOver;

                return (
                  <div
                    className={forgeStyles.hotbarSlotWrap}
                    data-span-full={btnIdx === 4 ? "true" : undefined}
                    key={btnIdx}
                  >
                    <button
                      aria-label={
                        isMovementCard
                          ? `${keyLabel}: ${movementAbility?.name ?? "Dodge Dash"} (Movement). Click to inspect or drag to another key.`
                          : cardWeapon
                            ? `${keyLabel}: ${cardWeapon.name}. Click to inspect or drag to another slot.`
                            : cardAbility
                              ? `${keyLabel}: ${cardAbility.name}${isClassSlot ? " (Class Ability)" : ""}. Click to inspect or drag to another slot.`
                              : `${keyLabel}: Empty slot. Click for info or drag any weapon, class skill, or movement here.`
                      }
                      aria-pressed={isSelectedSlot}
                      className={forgeStyles.hotbarCard}
                      data-drag-over={isDragOver}
                      data-dragging={draggingButton === btnIdx}
                      data-filled={isFilled}
                      data-focused={
                        cardWeapon && focusedWeaponId === cardWeapon.instanceId
                          ? "true"
                          : undefined
                      }
                      data-gem-target={canAcceptDraggedGem}
                      data-selected={isSelectedSlot}
                      draggable={Boolean(isFilled && canSwap)}
                      onClick={() => {
                        setFocusedWeaponId(null);
                        setFocusedSocketIndex(null);
                        setSelectedSlot(slotContent);
                        if (cardWeapon) {
                          setInternalWeaponId(cardWeapon.instanceId);
                        }
                        setSelectedSocket(null);
                        setHoveredSocket(null);
                        setErrorMessage(null);
                      }}
                      onDragEnd={() => {
                        setDraggingButton(null);
                        setDragOverButton(null);
                      }}
                      onDragLeave={() => {
                        if (dragOverButton === btnIdx) setDragOverButton(null);
                      }}
                      onDragOver={(e) => {
                        if (canAcceptDraggedGem) {
                          e.preventDefault();
                          e.dataTransfer.dropEffect = "move";
                          setDragOverButton(btnIdx);
                          return;
                        }
                        if (
                          draggingButton === null ||
                          draggingButton === btnIdx
                        ) {
                          return;
                        }
                        e.preventDefault();
                        e.dataTransfer.dropEffect = "move";
                        setDragOverButton(btnIdx);
                      }}
                      onDragStart={(e) => {
                        if (!isFilled || !canSwap) return;
                        setDraggingButton(btnIdx);
                        e.dataTransfer.effectAllowed = "move";
                        e.dataTransfer.setData("text/plain", String(btnIdx));
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        if (draggingGem && cardWeapon && canAcceptDraggedGem) {
                          const { socketIndex, weaponId } = draggingGem;
                          setDraggingGem(null);
                          setDragOverButton(null);
                          handleMoveGem(
                            weaponId,
                            socketIndex,
                            cardWeapon.instanceId,
                          );
                          return;
                        }
                        const fromBtn = draggingButton;
                        setDraggingButton(null);
                        setDragOverButton(null);
                        if (fromBtn === null || fromBtn === btnIdx) return;
                        if (onSwapActionButtons) {
                          onSwapActionButtons(fromBtn, btnIdx);
                          setSelectedSlot(actionSlotOrder[fromBtn]);
                          setErrorMessage(null);
                          return;
                        }
                        const fromContent = actionSlotOrder[fromBtn];
                        if (
                          fromContent !== "movement" &&
                          slotContent !== "movement" &&
                          onSwapHotbarSlots
                        ) {
                          onSwapHotbarSlots(fromContent, slotContent);
                          setSelectedSlot(slotContent);
                          setErrorMessage(null);
                        }
                      }}
                      onPointerDown={() => {
                        if (!cardWeapon) return;
                        setSelectedSlot(slotContent);
                        setInternalWeaponId(cardWeapon.instanceId);
                        setSelectedSocket(null);
                      }}
                      type="button"
                    >
                      {isMovementCard ? (
                        <>
                          <span className={forgeStyles.hotbarCardArt}>
                            <Footprints
                              aria-hidden="true"
                              color={movementAbility?.color ?? "#0284c7"}
                              size={36}
                            />
                          </span>
                          <div className={forgeStyles.hotbarCardBody}>
                            <div className={forgeStyles.hotbarCardTop}>
                              <kbd className={forgeStyles.hotbarKey}>
                                {keyLabel}
                              </kbd>
                              <span className={forgeStyles.hotbarTypeTag}>
                                Movement
                              </span>
                              <RequiredSkillLockBadge tooltip="Required class skill — must stay equipped. Drag to any of the 5 slots to change its key." />
                            </div>
                            <strong className={forgeStyles.hotbarCardTitle}>
                              {movementAbility?.name ?? "Dodge Dash"}
                            </strong>
                            <div className={forgeStyles.hotbarCardBottom}>
                              <span className={forgeStyles.hotbarCardStats}>
                                <span>{movementSummary.rangeValue} range</span>
                                <span>{movementSummary.cooldown} CD</span>
                                <span>{movementSummary.mana}</span>
                              </span>
                            </div>
                          </div>
                        </>
                      ) : cardWeapon ? (
                        (() => {
                          const wSummary = summarizeAbilityInspectorStats(
                            compileWeaponToAbility(cardWeapon),
                            gameplay,
                          );
                          return (
                            <>
                              <span className={forgeStyles.hotbarCardArt}>
                                <WeaponStageIllustration
                                  color={cardWeapon.color}
                                  family={cardWeapon.family}
                                  weaponKey={cardWeapon.weaponKey}
                                />
                              </span>
                              <div className={forgeStyles.hotbarCardBody}>
                                <div className={forgeStyles.hotbarCardTop}>
                                  <kbd className={forgeStyles.hotbarKey}>
                                    {keyLabel}
                                  </kbd>
                                  <span className={forgeStyles.hotbarTypeTag}>
                                    {
                                      WEAPON_FAMILY_META[cardWeapon.family]
                                        .label
                                    }
                                  </span>
                                </div>
                                <strong className={forgeStyles.hotbarCardTitle}>
                                  {cardWeapon.name}
                                </strong>
                                <div className={forgeStyles.hotbarCardBottom}>
                                  <span className={forgeStyles.hotbarCardStats}>
                                    <span>{wSummary.primaryValue} dmg</span>
                                    <span>{wSummary.cooldown}</span>
                                  </span>
                                </div>
                              </div>
                            </>
                          );
                        })()
                      ) : cardAbility ? (
                        (() => {
                          const aSummary = summarizeAbilityInspectorStats(
                            cardAbility,
                            gameplay,
                          );
                          return (
                            <>
                              <span className={forgeStyles.hotbarCardArt}>
                                <AbilityMedallionGlyph
                                  ability={cardAbility}
                                  affinityPath={gameplay.affinityPath}
                                  size={38}
                                />
                              </span>
                              <div className={forgeStyles.hotbarCardBody}>
                                <div className={forgeStyles.hotbarCardTop}>
                                  <kbd className={forgeStyles.hotbarKey}>
                                    {keyLabel}
                                  </kbd>
                                  <span className={forgeStyles.hotbarTypeTag}>
                                    {isClassSlot ? "Class" : "Ability"}
                                  </span>
                                  {isClassSlot ? (
                                    <RequiredSkillLockBadge tooltip="Required class skill — must stay equipped. Drag to any of the 5 slots to change its key." />
                                  ) : null}
                                </div>
                                <strong className={forgeStyles.hotbarCardTitle}>
                                  {cardAbility.name}
                                </strong>
                                <div className={forgeStyles.hotbarCardBottom}>
                                  <span className={forgeStyles.hotbarCardStats}>
                                    <span>{aSummary.primaryValue}</span>
                                    <span>{aSummary.cooldown}</span>
                                    <span>{aSummary.mana}</span>
                                  </span>
                                </div>
                              </div>
                            </>
                          );
                        })()
                      ) : (
                        <>
                          <span className={forgeStyles.hotbarCardArt}>
                            <Plus
                              aria-hidden="true"
                              color="#7c7262"
                              size={22}
                            />
                          </span>
                          <div className={forgeStyles.hotbarCardBody}>
                            <div className={forgeStyles.hotbarCardTop}>
                              <kbd className={forgeStyles.hotbarKey}>
                                {keyLabel}
                              </kbd>
                            </div>
                            <strong className={forgeStyles.hotbarCardTitle}>
                              Open Slot
                            </strong>
                            <span className={forgeStyles.hotbarCardStats}>
                              Equip weapon or drag here
                            </span>
                          </div>
                        </>
                      )}
                    </button>
                    {cardGemSockets && cardGemTargetId ? (
                      <CardGemBadges
                        canDrag={Boolean(onMoveGem && !pendingFind)}
                        draggingGem={draggingGem}
                        dragOverTarget={dragOverCardSocket}
                        onDragEndGem={() => {
                          setDraggingGem(null);
                          setDragOverButton(null);
                          setDragOverSocket(null);
                          setDragOverCardSocket(null);
                        }}
                        onDragLeaveSocket={(wId, sIdx) => {
                          setDragOverCardSocket((cur) =>
                            cur?.weaponId === wId && cur.socketIndex === sIdx
                              ? null
                              : cur,
                          );
                        }}
                        onDragOverSocket={(wId, sIdx) => {
                          setDragOverCardSocket({
                            socketIndex: sIdx,
                            weaponId: wId,
                          });
                        }}
                        onDragStartGem={(wId, sIdx) => {
                          setDraggingGem({ socketIndex: sIdx, weaponId: wId });
                        }}
                        onDropOnSocket={(toWeaponId, toSocket) => {
                          if (!draggingGem) return;
                          const { socketIndex, weaponId } = draggingGem;
                          setDraggingGem(null);
                          setDragOverButton(null);
                          setDragOverSocket(null);
                          setDragOverCardSocket(null);
                          handleMoveGem(
                            weaponId,
                            socketIndex,
                            toWeaponId,
                            toSocket,
                          );
                        }}
                        sockets={cardGemSockets}
                        targetId={cardGemTargetId}
                      />
                    ) : null}
                    {cardWeapon && onDropWeapon ? (
                      <DropIconButton
                        ariaLabel={`Drop ${cardWeapon.name}`}
                        className={forgeStyles.hotbarCardDrop}
                        onClick={() => handleDropWeapon(cardWeapon.instanceId)}
                        tooltip={`Drop ${cardWeapon.name}`}
                      />
                    ) : null}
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
  actionKeybinds,
  actionSlotOrder,
  activeGemReplace,
  context,
  gameplay,
  onCancelGemReplace,
  onGemSocketClick,
  showRightGemReplace,
  weapon,
  socket,
}: {
  actionKeybinds: ActionKeybindTuple;
  actionSlotOrder: ActionSlotOrder;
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
          {(() => {
            const moveAbility = getEquippedMovementAbility(gameplay);
            if (!moveAbility?.powerRecipe) return null;
            const movePlacements = placements.filter(
              (p) =>
                p.action.kind === "install" &&
                p.action.weaponId === MOVEMENT_WEAPON_TARGET_ID,
            );
            if (movePlacements.length === 0) return null;
            const moveSockets = getMovementGemSockets(gameplay);
            const hasCompatibleSocket = movePlacements.some((p) => !p.blocked);
            const gemCount = moveSockets.filter(Boolean).length;
            return (
              <article
                className={forgeStyles.gemWeaponCard}
                data-compatible={hasCompatibleSocket}
                key={MOVEMENT_WEAPON_TARGET_ID}
              >
                <div className={forgeStyles.gemWeaponHeader}>
                  <div className={forgeStyles.gemWeaponArt}>
                    <Footprints
                      aria-hidden="true"
                      color={moveAbility.color}
                      size={26}
                    />
                  </div>
                  <div className={forgeStyles.gemWeaponInfo}>
                    <div className={forgeStyles.gemWeaponTitleRow}>
                      <kbd className={forgeStyles.hotbarKey}>Space</kbd>
                      <strong>{moveAbility.name}</strong>
                    </div>
                    <small>
                      Movement · {gemCount}/{MAX_WEAPON_GEM_SOCKETS} Status Gems
                    </small>
                  </div>
                  {!hasCompatibleSocket ? (
                    <span
                      className={forgeStyles.gemWeaponBadge}
                      data-tone="blocked"
                    >
                      Status only
                    </span>
                  ) : null}
                </div>
                <div className={forgeStyles.gemWeaponSockets}>
                  {movePlacements.map((dest) => {
                    const { action, occupant, blocked } = dest;
                    if (action.kind !== "install") return null;
                    const installed = moveSockets[action.socket];
                    const crystal =
                      installed && getWeaponGemById(installed.gemId);
                    const isHovered = dragTarget === dest.id;
                    let slotSubtext = "Open";
                    if (blocked) slotSubtext = "Locked";
                    else if (isHovered)
                      slotSubtext = occupant ? "Swap" : "Drop";
                    else if (occupant) slotSubtext = occupant;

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
                        aria-label={`${moveAbility.name} socket ${action.socket + 1}: ${occupant ?? "Open"}`}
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
                        title={
                          blocked ?? occupant ?? "Click or drop status gem here"
                        }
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
          })()}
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

  const movementAbility = getEquippedMovementAbility(gameplay);
  const movementSockets = getMovementGemSockets(gameplay);
  const movementSummary = movementAbility
    ? summarizeAbilityInspectorStats(movementAbility, gameplay)
    : {
        cooldown: "0.85s",
        mana: "12 MP",
        primaryLabel: "Distance",
        primaryValue: "3.0m",
        rangeLabel: "Distance",
        rangeValue: "3.0m",
        traits: ["i-Frames", "Perfect Dodge"],
      };
  const classAbilitySlot = findClassAbilitySlot(gameplay);

  return (
    <div className={forgeStyles.board}>
      <div className={forgeStyles.hotbarRow}>
        {ACTION_BUTTON_INDICES.map((btnIdx) => {
          const slotContent = actionSlotOrder[btnIdx];
          const keyLabel = actionKeybinds[btnIdx].label;

          if (slotContent === "movement") {
            return (
              <div
                className={forgeStyles.hotbarSlotWrap}
                data-span-full={btnIdx === 4 ? "true" : undefined}
                key={btnIdx}
              >
                <button
                  aria-label={`${keyLabel}: ${movementAbility?.name ?? "Dodge Dash"} (Movement, locked)`}
                  className={forgeStyles.hotbarCard}
                  data-filled="true"
                  disabled={true}
                  type="button"
                >
                  <span className={forgeStyles.hotbarCardArt}>
                    <Footprints
                      aria-hidden="true"
                      color={movementAbility?.color ?? "#0284c7"}
                      size={36}
                    />
                  </span>
                  <div className={forgeStyles.hotbarCardBody}>
                    <div className={forgeStyles.hotbarCardTop}>
                      <kbd className={forgeStyles.hotbarKey}>{keyLabel}</kbd>
                      <span className={forgeStyles.hotbarTypeTag}>
                        Movement
                      </span>
                      <RequiredSkillLockBadge tooltip="Required class skill — must stay equipped." />
                    </div>
                    <strong className={forgeStyles.hotbarCardTitle}>
                      {movementAbility?.name ?? "Dodge Dash"}
                    </strong>
                    <div className={forgeStyles.hotbarCardBottom}>
                      <span className={forgeStyles.hotbarCardStats}>
                        <span>{movementSummary.rangeValue} range</span>
                        <span>{movementSummary.cooldown} CD</span>
                        <span>{movementSummary.mana}</span>
                      </span>
                    </div>
                  </div>
                </button>
                {movementAbility?.powerRecipe ? (
                  <CardGemBadges
                    canDrag={false}
                    draggingGem={null}
                    dragOverTarget={null}
                    onDragEndGem={() => {}}
                    onDragLeaveSocket={() => {}}
                    onDragOverSocket={() => {}}
                    onDragStartGem={() => {}}
                    onDropOnSocket={() => {}}
                    sockets={movementSockets}
                    targetId={MOVEMENT_WEAPON_TARGET_ID}
                  />
                ) : null}
              </div>
            );
          }

          const slotIdx = slotContent;
          const dest = placements.find(
            (p) => p.action.kind === "equip" && p.action.slot === slotIdx,
          );
          if (!dest) return null;
          const { action, occupant, blocked } = dest;
          const selected =
            context.hasSelectedTarget &&
            action.kind === "equip" &&
            context.targetSlot === action.slot;
          const held = action.kind === "equip" ? dest.weapon : undefined;
          const cardAbility = !held
            ? resolveSlotAbility(gameplay, slotIdx)
            : undefined;
          const isClassSlot =
            slotIdx === classAbilitySlot && Boolean(cardAbility);
          let verb = occupant ? "Replace" : "Equip";
          if (dragTarget === dest.id) {
            verb = occupant ? "Swap" : "Place";
          }
          if (blocked) verb = "Locked";

          return (
            <div
              className={forgeStyles.hotbarSlotWrap}
              data-span-full={btnIdx === 4 ? "true" : undefined}
              key={btnIdx}
            >
              <button
                className={forgeStyles.hotbarCard}
                data-filled={Boolean(held || cardAbility || occupant)}
                data-selected={selected}
                type="button"
                {...placementProps(context, dest)}
                aria-label={`${keyLabel}: ${held?.name ?? cardAbility?.name ?? occupant ?? "Empty"} · ${verb}`}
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
                title={blocked ?? occupant ?? `Equip on ${keyLabel}`}
              >
                {held ? (
                  (() => {
                    const wSummary = summarizeAbilityInspectorStats(
                      compileWeaponToAbility(held),
                      gameplay,
                    );
                    return (
                      <>
                        <span className={forgeStyles.hotbarCardArt}>
                          <WeaponStageIllustration
                            color={held.color}
                            family={held.family}
                            weaponKey={held.weaponKey}
                          />
                        </span>
                        <div className={forgeStyles.hotbarCardBody}>
                          <div className={forgeStyles.hotbarCardTop}>
                            <kbd className={forgeStyles.hotbarKey}>
                              {keyLabel}
                            </kbd>
                            <span className={forgeStyles.hotbarTypeTag}>
                              {WEAPON_FAMILY_META[held.family].label}
                            </span>
                            <span className={forgeStyles.hotbarActionVerb}>
                              {verb}
                            </span>
                          </div>
                          <strong className={forgeStyles.hotbarCardTitle}>
                            {held.name}
                          </strong>
                          <div className={forgeStyles.hotbarCardBottom}>
                            <span className={forgeStyles.hotbarCardStats}>
                              <span>{wSummary.primaryValue} dmg</span>
                              <span>{wSummary.cooldown}</span>
                            </span>
                          </div>
                        </div>
                      </>
                    );
                  })()
                ) : cardAbility ? (
                  (() => {
                    const aSummary = summarizeAbilityInspectorStats(
                      cardAbility,
                      gameplay,
                    );
                    return (
                      <>
                        <span className={forgeStyles.hotbarCardArt}>
                          <AbilityMedallionGlyph
                            ability={cardAbility}
                            affinityPath={gameplay.affinityPath}
                            size={38}
                          />
                        </span>
                        <div className={forgeStyles.hotbarCardBody}>
                          <div className={forgeStyles.hotbarCardTop}>
                            <kbd className={forgeStyles.hotbarKey}>
                              {keyLabel}
                            </kbd>
                            <span className={forgeStyles.hotbarTypeTag}>
                              {isClassSlot ? "Class" : "Ability"}
                            </span>
                            {isClassSlot ? (
                              <RequiredSkillLockBadge tooltip="Required class skill — must stay equipped." />
                            ) : (
                              <span className={forgeStyles.hotbarActionVerb}>
                                {verb}
                              </span>
                            )}
                          </div>
                          <strong className={forgeStyles.hotbarCardTitle}>
                            {cardAbility.name}
                          </strong>
                          <div className={forgeStyles.hotbarCardBottom}>
                            <span className={forgeStyles.hotbarCardStats}>
                              <span>{aSummary.primaryValue}</span>
                              <span>{aSummary.cooldown}</span>
                              <span>{aSummary.mana}</span>
                            </span>
                          </div>
                        </div>
                      </>
                    );
                  })()
                ) : (
                  <>
                    <span className={forgeStyles.hotbarCardArt}>
                      <Plus aria-hidden="true" color="#7c7262" size={22} />
                    </span>
                    <div className={forgeStyles.hotbarCardBody}>
                      <div className={forgeStyles.hotbarCardTop}>
                        <kbd className={forgeStyles.hotbarKey}>{keyLabel}</kbd>
                        <span className={forgeStyles.hotbarActionVerb}>
                          {verb}
                        </span>
                      </div>
                      <strong className={forgeStyles.hotbarCardTitle}>
                        Open Slot
                      </strong>
                      <span className={forgeStyles.hotbarCardStats}>
                        Click or drop to equip
                      </span>
                    </div>
                  </>
                )}
              </button>
              {held ? (
                <CardGemBadges
                  canDrag={false}
                  draggingGem={null}
                  dragOverTarget={null}
                  onDragEndGem={() => {}}
                  onDragLeaveSocket={() => {}}
                  onDragOverSocket={() => {}}
                  onDragStartGem={() => {}}
                  onDropOnSocket={() => {}}
                  sockets={held.sockets}
                  targetId={held.instanceId}
                />
              ) : null}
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
