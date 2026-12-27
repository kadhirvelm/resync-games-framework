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
import {
  type CSSProperties,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  getGemCutIconSrc,
  hexToRgbUnit,
  resolveAbilityIconUrl,
} from "../data/abilityVisualSet";
import { resolveMovementAbilityIconUrl } from "../data/movementVisualSet";
import type { ActiveAbilityDefinition } from "../logic/abilities";
import {
  type EvolutionAbilityDescriptionParts,
  resolveEvolutionAbilityDescriptionParts,
} from "../logic/evolutionSkills";
import {
  type AbilityKeywordMetrics,
  type AbilityKeywordTooltip,
  computeEvolutionKeywordMetrics,
  resolveKeywordTooltip,
  splitDescriptionSentences,
  tokenizeAbilityText,
} from "./abilityDescriptionFormat";

const ECHO_COMBO_LABELS: Record<
  NonNullable<EvolutionAbilityDescriptionParts["affinity"]>,
  string
> = {
  ember: "Cinders",
  frost: "Crystals",
  verdant: "Seeds",
};

/**
 * Renders one sentence with restrained semantic highlights and hover/focus
 * tooltips for statuses, Echo resources, and healing/barrier terms.
 * @param text - Sentence to format
 * @param metrics - Optional live ability numbers for keyword tooltips
 * @param onHoverTooltip - Callback to show or clear the active keyword tooltip
 * @returns Array of inline text and styled spans
 */
function renderHighlightedAbilityText(
  text: string,
  metrics: AbilityKeywordMetrics | undefined,
  onHoverTooltip: (tooltip: AbilityKeywordTooltip | null) => void,
) {
  return tokenizeAbilityText(text).map((token) => {
    if (token.kind === "plain") return token.text;
    const tooltip = resolveKeywordTooltip(token.text, token.kind, metrics);
    if (!tooltip) {
      return (
        <span
          className={forgeStyles.descToken}
          data-kind={token.kind}
          key={`${token.offset}-${token.text}`}
        >
          {token.text}
        </span>
      );
    }
    return (
      <button
        className={`${forgeStyles.descToken} ${forgeStyles.descTokenInteractive}`}
        data-kind={token.kind}
        key={`${token.offset}-${token.text}`}
        onBlur={() => onHoverTooltip(null)}
        onFocus={() => onHoverTooltip(tooltip)}
        onMouseEnter={() => onHoverTooltip(tooltip)}
        onMouseLeave={() => onHoverTooltip(null)}
        type="button"
      >
        {token.text}
      </button>
    );
  });
}

/**
 * Displays an ability's description as a crisp lead sentence followed by
 * scannable bullets for Echo combo rules and movement Echo expiry notes,
 * with interactive hover/focus tooltips on status and Echo keywords.
 * @param props - Structured description parts and optional live keyword metrics
 * @returns Scannable formatted description block
 */
function AbilityDescriptionBlock({
  metrics,
  parts,
}: {
  metrics?: AbilityKeywordMetrics;
  parts: EvolutionAbilityDescriptionParts;
}) {
  const [activeTooltip, setActiveTooltip] =
    useState<AbilityKeywordTooltip | null>(null);
  const summarySentences = splitDescriptionSentences(parts.summary);
  const lead = summarySentences[0] ?? parts.summary;
  const extraSummary = summarySentences.slice(1);
  const comboSentences = parts.combo
    ? splitDescriptionSentences(parts.combo)
    : [];
  const hasBullets =
    extraSummary.length > 0 ||
    comboSentences.length > 0 ||
    Boolean(parts.expiry);

  return (
    <div
      className={forgeStyles.abilityDescBlock}
      data-affinity={parts.affinity}
    >
      {activeTooltip ? (
        <div className={forgeStyles.descPopover} role="tooltip">
          <strong>{activeTooltip.title}</strong>
          <p>{activeTooltip.summary}</p>
          {activeTooltip.detail ? (
            <p className={forgeStyles.descPopoverDetail}>
              {activeTooltip.detail}
            </p>
          ) : null}
        </div>
      ) : null}
      <p className={forgeStyles.inspectorDescLead}>
        {renderHighlightedAbilityText(lead, metrics, setActiveTooltip)}
      </p>
      {hasBullets ? (
        <ul className={forgeStyles.inspectorBullets}>
          {extraSummary.map((line) => (
            <li key={line}>
              {renderHighlightedAbilityText(line, metrics, setActiveTooltip)}
            </li>
          ))}
          {comboSentences.map((line, index) => (
            <li
              className={
                index === 0 ? forgeStyles.inspectorComboBullet : undefined
              }
              key={line}
            >
              {index === 0 && parts.affinity ? (
                <strong className={forgeStyles.comboLabel}>
                  {ECHO_COMBO_LABELS[parts.affinity]}:{" "}
                </strong>
              ) : null}
              {renderHighlightedAbilityText(line, metrics, setActiveTooltip)}
            </li>
          ))}
          {parts.expiry ? (
            <li className={forgeStyles.inspectorExpiryBullet}>
              {renderHighlightedAbilityText(
                parts.expiry,
                metrics,
                setActiveTooltip,
              )}
            </li>
          ) : null}
        </ul>
      ) : null}
    </div>
  );
}

/**
 * Renders the hand-drawn icon matching an equipped movement ability (or default Dodge),
 * falling back cleanly to Lucide `Footprints` if the image fails to load.
 */
function MovementAbilityIcon({
  ability,
  size,
}: {
  ability: ActiveAbilityDefinition | undefined;
  size: number;
}) {
  const iconUrl = resolveMovementAbilityIconUrl(ability);
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  if (failedUrl === iconUrl) {
    return (
      <Footprints
        aria-hidden="true"
        color={ability?.color ?? "#0284c7"}
        size={size}
      />
    );
  }
  return (
    // biome-ignore lint/performance/noImgElement: local hand-drawn movement icon inside Weapon Forge
    <img
      alt=""
      aria-hidden="true"
      height={size}
      onError={() => setFailedUrl(iconUrl)}
      src={iconUrl}
      style={{ objectFit: "contain" }}
      width={size}
    />
  );
}

import {
  ACTION_BUTTON_INDICES,
  type ActionButtonIndex,
  type ActionKeybindTuple,
  type ActionSlotOrder,
  DEFAULT_ACTION_KEYBINDS,
  DEFAULT_ACTION_SLOT_ORDER,
  findActionButtonForContent,
  getActionKeyLabelForContent,
} from "../logic/actionBindings";
import {
  getEquippedAbilityInSlot,
  getEquippedMovementAbility,
} from "../logic/gameplayLoop";
import {
  type GameplayState,
  getHotbarSlotUnlockLevel,
  type HotbarSlotIndex,
  INK_NOVA_COOLDOWN_SECONDS,
  INK_NOVA_MANA_COST,
  INK_NOVA_RADIUS,
  isClassAbility,
  isHotbarSlotUnlocked,
} from "../logic/gameplayTypes";
import {
  MELEE_WEAPON_CATALOG,
  type MeleeWeaponKind,
} from "../logic/meleeSkills";
import {
  type AbilityInspectorSummary,
  checkGemCompatibilityForWeapon,
  checkGemUnslotSafety,
  compileWeaponToAbility,
  computeAbilityStatBreakdowns,
  computeScaledCooldownSeconds,
  findFirstEmptySocket,
  getInstalledGemCount,
  getMovementGemSockets,
  getWeaponArsenal,
  getWeaponBaseById,
  getWeaponElementalReactions,
  getWeaponGemById,
  MAX_WEAPON_GEM_SOCKETS,
  MOVEMENT_WEAPON_TARGET_ID,
  type StatBreakdown,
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
import {
  canDropGemOnSocket,
  type DraggingGemRef,
  encodeButtonDragPayload,
  encodeGemDragPayload,
  isDragLeavingCurrentTarget,
  parseButtonDragPayload,
  parseGemDragPayload,
} from "./weaponForgeDrag";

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

/** Stat keys rendered in the left dark-ink inspector bar. */
type WeaponStatCellKey = "cooldown" | "defense" | "mana" | "primary" | "range";

/**
 * Resolves the glyph icon for an evolution or active ability medallion.
 */
function AbilityMedallionGlyph({
  ability,
  affinityPath,
  size = 48,
}: {
  ability: ActiveAbilityDefinition;
  affinityPath: GameplayState["affinityPath"];
  size?: number;
}) {
  const iconSrc = resolveAbilityIconUrl(ability, affinityPath);
  if (iconSrc) {
    return (
      // biome-ignore lint/performance/noImgElement: static hand-drawn ability icon under public/the-wanderers/abilities/
      <img
        alt=""
        aria-hidden="true"
        draggable={false}
        height={size}
        src={iconSrc}
        style={{ objectFit: "contain" }}
        width={size}
      />
    );
  }
  const fallbackSize = Math.round(size * 0.72);
  if (ability.id.includes("ember") || affinityPath === "ember") {
    return (
      <Flame aria-hidden="true" color={ability.color} size={fallbackSize} />
    );
  }
  if (ability.id.includes("frost") || affinityPath === "frost") {
    return (
      <Snowflake aria-hidden="true" color={ability.color} size={fallbackSize} />
    );
  }
  if (ability.id.includes("verdant") || affinityPath === "verdant") {
    return (
      <Leaf aria-hidden="true" color={ability.color} size={fallbackSize} />
    );
  }
  return (
    <Sparkles aria-hidden="true" color={ability.color} size={fallbackSize} />
  );
}

/**
 * Renders a hand-drawn storybook crystal gem sprite tinted cleanly to the
 * gem's accent color via SVG `feColorMatrix` while keeping dark outlines crisp.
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
  const rawId = useId();
  const filterId = `gem-tint-${rawId.replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const [r, g, b] = hexToRgbUnit(color);
  const matrix = `${r.toFixed(3)} 0 0 0 0  0 ${g.toFixed(3)} 0 0 0  0 0 ${b.toFixed(3)} 0 0  0 0 0 1 0`;
  const src = getGemCutIconSrc(cut);
  return (
    <svg aria-hidden="true" height={size} viewBox="0 0 64 64" width={size}>
      <defs>
        <filter colorInterpolationFilters="sRGB" id={filterId}>
          <feColorMatrix type="matrix" values={matrix} />
        </filter>
      </defs>
      <image
        filter={`url(#${filterId})`}
        height="64"
        href={src}
        preserveAspectRatio="xMidYMid meet"
        width="64"
        x="0"
        y="0"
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
  getActiveDraggingGem,
  onDragEndGem,
  onDragLeaveSocket,
  onDragOverSocket,
  onDragStartGem,
  onDropOnSocket,
  passthrough = false,
  sockets,
  targetId,
}: {
  canDrag: boolean;
  draggingGem: DraggingGemRef | null;
  dragOverTarget: {
    socketIndex: WeaponGemSocketIndex;
    weaponId: string;
  } | null;
  getActiveDraggingGem?: () => DraggingGemRef | null;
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
  onDropOnSocket: (
    weaponId: string,
    socketIndex: WeaponGemSocketIndex,
    fallbackSource?: DraggingGemRef | null,
  ) => void;
  passthrough?: boolean;
  sockets: readonly ({ gemId: string } | null)[];
  targetId: string;
}) {
  return (
    <div
      className={forgeStyles.cardGemRow}
      data-passthrough={passthrough ? "true" : undefined}
    >
      {WEAPON_GEM_SOCKET_INDICES.map((sIdx) => {
        const s = sockets[sIdx];
        const gDef = s ? getWeaponGemById(s.gemId) : null;
        const isSelfDrag =
          draggingGem?.weaponId === targetId &&
          draggingGem.socketIndex === sIdx;
        const isDropTarget = canDropGemOnSocket(
          draggingGem,
          targetId,
          sIdx,
          MOVEMENT_WEAPON_TARGET_ID,
        );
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
            onDragLeave={(e) => {
              if (
                isDragLeavingCurrentTarget(e.currentTarget, e.relatedTarget)
              ) {
                onDragLeaveSocket(targetId, sIdx);
              }
            }}
            onDragOver={(e) => {
              const active = getActiveDraggingGem?.() ?? draggingGem;
              if (
                !canDropGemOnSocket(
                  active,
                  targetId,
                  sIdx,
                  MOVEMENT_WEAPON_TARGET_ID,
                )
              ) {
                return;
              }
              e.preventDefault();
              e.stopPropagation();
              e.dataTransfer.dropEffect = "move";
              onDragOverSocket(targetId, sIdx);
            }}
            onDragStart={(e) => {
              if (!gDef || !canDrag) return;
              e.stopPropagation();
              e.dataTransfer.effectAllowed = "move";
              e.dataTransfer.setData(
                "text/plain",
                encodeGemDragPayload(targetId, sIdx),
              );
              onDragStartGem(targetId, sIdx);
            }}
            onDrop={(e) => {
              const active =
                getActiveDraggingGem?.() ??
                draggingGem ??
                parseGemDragPayload(e.dataTransfer.getData("text/plain"));
              if (
                !canDropGemOnSocket(
                  active,
                  targetId,
                  sIdx,
                  MOVEMENT_WEAPON_TARGET_ID,
                )
              ) {
                return;
              }
              e.preventDefault();
              e.stopPropagation();
              onDropOnSocket(targetId, sIdx, active);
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
  const draggingButtonRef = useRef<ActionButtonIndex | null>(null);
  const draggingGemRef = useRef<DraggingGemRef | null>(null);
  const [draggingButton, setDraggingButton] =
    useState<ActionButtonIndex | null>(null);
  const [dragOverButton, setDragOverButton] =
    useState<ActionButtonIndex | null>(null);
  const [draggingGem, setDraggingGem] = useState<DraggingGemRef | null>(null);
  const [dragOverSocket, setDragOverSocket] =
    useState<WeaponGemSocketIndex | null>(null);
  const [dragOverCardSocket, setDragOverCardSocket] = useState<{
    socketIndex: WeaponGemSocketIndex;
    weaponId: string;
  } | null>(null);
  const [hoveredSocket, setHoveredSocket] =
    useState<WeaponGemSocketIndex | null>(null);
  const [hoveredStatKey, setHoveredStatKey] =
    useState<WeaponStatCellKey | null>(null);

  const startDraggingButton = (btnIdx: ActionButtonIndex) => {
    draggingButtonRef.current = btnIdx;
    requestAnimationFrame(() => {
      if (draggingButtonRef.current === btnIdx) {
        setDraggingButton(btnIdx);
      }
    });
  };

  const clearDraggingButton = () => {
    draggingButtonRef.current = null;
    setDraggingButton(null);
    setDragOverButton(null);
  };

  const startDraggingGem = (source: DraggingGemRef) => {
    draggingGemRef.current = source;
    requestAnimationFrame(() => {
      if (draggingGemRef.current === source) {
        setDraggingGem(source);
      }
    });
  };

  const clearDraggingGem = () => {
    draggingGemRef.current = null;
    setDraggingGem(null);
    setDragOverButton(null);
    setDragOverSocket(null);
    setDragOverCardSocket(null);
  };

  const selectedWeaponId = pendingFind
    ? (activeWeaponId ?? internalWeaponId)
    : internalWeaponId;
  const selectedSocket =
    activeSocket === undefined ? internalSocket : activeSocket;
  const setSelectedSocket = setInternalSocket;

  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const movementKeyLabel = getActionKeyLabelForContent(
    actionSlotOrder,
    actionKeybinds,
    "movement",
  );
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
  const movementSummary = useMemo<AbilityInspectorSummary>(() => {
    if (movementAbility) {
      return computeAbilityStatBreakdowns(movementAbility, gameplay);
    }
    const baseCd = 0.85;
    const effectiveCd = computeScaledCooldownSeconds(baseCd, gameplay.stats);
    const reductionPct = Math.max(
      0,
      Math.round((1 - (gameplay.stats.attackCooldownMultiplier ?? 1)) * 100),
    );
    const deltaCd = Number((effectiveCd - baseCd).toFixed(2));
    return {
      breakdowns: {
        cooldown: {
          rows: [
            { label: "Base cooldown", value: `${baseCd.toFixed(2)}s` },
            {
              label: `Character Speed (${reductionPct > 0 ? `-${reductionPct}%` : "0%"})`,
              tone: deltaCd < 0 ? "bonus" : "muted",
              value: deltaCd < 0 ? `${deltaCd.toFixed(2)}s` : "+0.00s",
            },
          ],
          title: "Cooldown Breakdown",
          totalLabel: "In practice",
          totalValue: `${effectiveCd.toFixed(2)}s`,
        },
        mana: {
          rows: [
            { label: "Cast cost", value: "12 MP" },
            {
              label: "Your mana pool",
              tone: "muted",
              value: `${gameplay.stats.maxMana} MP (${gameplay.stats.manaRegenPerSecond}/s)`,
            },
          ],
          title: "Mana Cost",
          totalLabel: "Per cast",
          totalValue: "12 MP",
        },
        primary: {
          rows: [{ label: "Dash distance", value: "3.0m" }],
          title: "Dodge Dash",
          totalLabel: "Distance",
          totalValue: "3.0m",
        },
        range: {
          rows: [{ label: "Dash distance", value: "3.0m" }],
          title: "Distance",
          totalLabel: "Distance",
          totalValue: "3.0m",
        },
      },
      cooldown: `${effectiveCd.toFixed(2)}s`,
      cooldownSeconds: effectiveCd,
      mana: "12 MP",
      primaryLabel: "Distance",
      primaryValue: "3.0m",
      rangeLabel: "Distance",
      rangeValue: "3.0m",
      traits: ["i-Frames", "Perfect Dodge"],
    };
  }, [gameplay, movementAbility]);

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
    if (compiledAbility && weapon) {
      return computeAbilityStatBreakdowns(compiledAbility, gameplay, weapon);
    }
    if (activeSlotAbility) {
      return computeAbilityStatBreakdowns(activeSlotAbility, gameplay);
    }
    return null;
  }, [
    activeSlotAbility,
    compiledAbility,
    gameplay,
    isMovementSelected,
    movementSummary,
    weapon,
  ]);

  const hoveredStatBreakdown: StatBreakdown | null =
    hoveredStatKey && inspectedSummary
      ? (inspectedSummary.breakdowns[hoveredStatKey] ?? null)
      : null;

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
  const selectedSlotLabel = getActionKeyLabelForContent(
    actionSlotOrder,
    actionKeybinds,
    selectedSlot,
  );
  let titleLabel = `Slot ${selectedSlotLabel} · Empty`;
  let titleIcon = <Plus aria-hidden="true" size={18} />;

  if (isMovementSelected) {
    titleLabel = movementAbility?.name ?? "Dodge Dash";
    titleIcon = <MovementAbilityIcon ability={movementAbility} size={22} />;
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
        <div className={forgeStyles.forgeStageBackdrop}>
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
                        canDropGemOnSocket(
                          draggingGem,
                          weapon.instanceId,
                          idx,
                          MOVEMENT_WEAPON_TARGET_ID,
                        ) &&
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
                          onDragEnd={clearDraggingGem}
                          onDragLeave={(e) => {
                            if (
                              isDragLeavingCurrentTarget(
                                e.currentTarget,
                                e.relatedTarget,
                              ) &&
                              dragOverSocket === idx
                            ) {
                              setDragOverSocket(null);
                            }
                          }}
                          onDragOver={(e) => {
                            const active =
                              draggingGemRef.current ?? draggingGem;
                            if (
                              pendingFind ||
                              !canDropGemOnSocket(
                                active,
                                weapon.instanceId,
                                idx,
                                MOVEMENT_WEAPON_TARGET_ID,
                              )
                            ) {
                              return;
                            }
                            e.preventDefault();
                            e.dataTransfer.dropEffect = "move";
                            setDragOverSocket(idx);
                          }}
                          onDragStart={(e) => {
                            if (!def || !onMoveGem || pendingFind) return;
                            e.dataTransfer.effectAllowed = "move";
                            e.dataTransfer.setData(
                              "text/plain",
                              encodeGemDragPayload(weapon.instanceId, idx),
                            );
                            startDraggingGem({
                              socketIndex: idx,
                              weaponId: weapon.instanceId,
                            });
                          }}
                          onDrop={(e) => {
                            const active =
                              draggingGemRef.current ??
                              draggingGem ??
                              parseGemDragPayload(
                                e.dataTransfer.getData("text/plain"),
                              );
                            if (
                              pendingFind ||
                              !active ||
                              !canDropGemOnSocket(
                                active,
                                weapon.instanceId,
                                idx,
                                MOVEMENT_WEAPON_TARGET_ID,
                              )
                            ) {
                              return;
                            }
                            e.preventDefault();
                            clearDraggingGem();
                            handleMoveGem(
                              active.weaponId,
                              active.socketIndex,
                              weapon.instanceId,
                              idx,
                            );
                            setSelectedSocket(idx);
                          }}
                          onMouseEnter={() => {
                            setHoveredSocket(idx);
                          }}
                          onMouseLeave={() => {
                            setHoveredSocket((cur) =>
                              cur === idx ? null : cur,
                            );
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
                    <MovementAbilityIcon ability={movementAbility} size={78} />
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
                            draggable={Boolean(
                              def && onMoveGem && !pendingFind,
                            )}
                            key={idx}
                            onClick={() =>
                              setSelectedSocket(isSelected ? null : idx)
                            }
                            onDragEnd={clearDraggingGem}
                            onDragLeave={(e) => {
                              if (
                                isDragLeavingCurrentTarget(
                                  e.currentTarget,
                                  e.relatedTarget,
                                ) &&
                                dragOverSocket === idx
                              ) {
                                setDragOverSocket(null);
                              }
                            }}
                            onDragOver={(e) => {
                              const active =
                                draggingGemRef.current ?? draggingGem;
                              if (
                                pendingFind ||
                                !canDropGemOnSocket(
                                  active,
                                  MOVEMENT_WEAPON_TARGET_ID,
                                  idx,
                                  MOVEMENT_WEAPON_TARGET_ID,
                                )
                              ) {
                                return;
                              }
                              e.preventDefault();
                              e.dataTransfer.dropEffect = "move";
                              setDragOverSocket(idx);
                            }}
                            onDragStart={(e) => {
                              if (!def || !onMoveGem || pendingFind) return;
                              e.dataTransfer.effectAllowed = "move";
                              e.dataTransfer.setData(
                                "text/plain",
                                encodeGemDragPayload(
                                  MOVEMENT_WEAPON_TARGET_ID,
                                  idx,
                                ),
                              );
                              startDraggingGem({
                                socketIndex: idx,
                                weaponId: MOVEMENT_WEAPON_TARGET_ID,
                              });
                            }}
                            onDrop={(e) => {
                              const active =
                                draggingGemRef.current ??
                                draggingGem ??
                                parseGemDragPayload(
                                  e.dataTransfer.getData("text/plain"),
                                );
                              if (
                                pendingFind ||
                                !active ||
                                !canDropGemOnSocket(
                                  active,
                                  MOVEMENT_WEAPON_TARGET_ID,
                                  idx,
                                  MOVEMENT_WEAPON_TARGET_ID,
                                )
                              ) {
                                return;
                              }
                              e.preventDefault();
                              clearDraggingGem();
                              handleMoveGem(
                                MOVEMENT_WEAPON_TARGET_ID,
                                active.socketIndex,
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
                    size={78}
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
              <AbilityDescriptionBlock
                metrics={computeEvolutionKeywordMetrics(
                  activeSlotAbility.id,
                  gameplay,
                )}
                parts={resolveEvolutionAbilityDescriptionParts(
                  activeSlotAbility.id,
                  activeSlotAbility.description,
                )}
              />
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
                    {movementKeyLabel} · Status Gem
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
                <AbilityDescriptionBlock
                  metrics={computeEvolutionKeywordMetrics(
                    movementAbility?.id,
                    gameplay,
                  )}
                  parts={
                    movementAbility
                      ? resolveEvolutionAbilityDescriptionParts(
                          movementAbility.id,
                          movementAbility.description,
                        )
                      : {
                          summary:
                            "Snappy evasive burst with brief invulnerability frames. Dodging right through an enemy attack triggers Perfect Dodge (+25 MP and +35% next-hit empower).",
                        }
                  }
                />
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

        {/* DARK-INK STAT FOOTER WITH HOVER BREAKDOWN */}
        <div className={`${styles.inspectBars} ${forgeStyles.weaponStatBar}`}>
          {hoveredStatBreakdown ? (
            <div className={forgeStyles.statBreakdownPopover} role="tooltip">
              <div className={forgeStyles.statBreakdownTitle}>
                {hoveredStatBreakdown.title}
              </div>
              <div className={forgeStyles.statBreakdownRows}>
                {hoveredStatBreakdown.rows.map((row) => (
                  <div
                    className={forgeStyles.statBreakdownRow}
                    data-tone={row.tone}
                    key={row.label}
                  >
                    <span>{row.label}</span>
                    <strong>{row.value}</strong>
                  </div>
                ))}
              </div>
              <div className={forgeStyles.statBreakdownTotal}>
                <span>{hoveredStatBreakdown.totalLabel}</span>
                <strong>{hoveredStatBreakdown.totalValue}</strong>
              </div>
              {hoveredStatBreakdown.note ? (
                <p className={forgeStyles.statBreakdownNote}>
                  {hoveredStatBreakdown.note}
                </p>
              ) : null}
            </div>
          ) : null}
          <div
            className={forgeStyles.weaponStatGrid}
            data-cols={inspectedSummary?.defenseValue ? "5" : "4"}
          >
            {(
              [
                {
                  key: "primary" as const,
                  label: inspectedSummary?.primaryLabel ?? "Damage",
                  value: inspectedSummary?.primaryValue ?? "—",
                },
                ...(inspectedSummary?.defenseValue
                  ? [
                      {
                        key: "defense" as const,
                        label: "Defense",
                        value: inspectedSummary.defenseValue,
                      },
                    ]
                  : []),
                {
                  key: "cooldown" as const,
                  label: "Cooldown",
                  value: inspectedSummary?.cooldown ?? "—",
                },
                {
                  key: "mana" as const,
                  label: "Mana",
                  value: inspectedSummary?.mana ?? "—",
                },
                {
                  key: "range" as const,
                  label: inspectedSummary?.rangeLabel ?? "Reach",
                  value: inspectedSummary?.rangeValue ?? "—",
                },
              ] satisfies Array<{
                key: WeaponStatCellKey;
                label: string;
                value: string;
              }>
            ).map((cell) => {
              const hasBreakdown = Boolean(
                inspectedSummary?.breakdowns[cell.key],
              );
              return (
                <button
                  aria-label={`${cell.label}: ${cell.value}`}
                  className={forgeStyles.weaponStatCell}
                  data-active={hoveredStatKey === cell.key ? "true" : undefined}
                  data-interactive={hasBreakdown ? "true" : undefined}
                  key={cell.key}
                  onBlur={() =>
                    setHoveredStatKey((cur) => (cur === cell.key ? null : cur))
                  }
                  onFocus={() => {
                    if (hasBreakdown) setHoveredStatKey(cell.key);
                  }}
                  onMouseEnter={() => {
                    if (hasBreakdown) setHoveredStatKey(cell.key);
                  }}
                  onMouseLeave={() =>
                    setHoveredStatKey((cur) => (cur === cell.key ? null : cur))
                  }
                  type="button"
                >
                  <span>{cell.label}</span>
                  <strong>{cell.value}</strong>
                </button>
              );
            })}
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
                const isLockedSlot =
                  slotIdx !== null && !isHotbarSlotUnlocked(gameplay, slotIdx);
                const unlockLevel =
                  slotIdx !== null ? getHotbarSlotUnlockLevel(slotIdx) : 1;
                const cardWeapon =
                  slotIdx !== null && !isLockedSlot
                    ? equippedWeapons.find((w) => w.equippedSlot === slotIdx)
                    : undefined;
                const cardAbility =
                  slotIdx !== null && !isLockedSlot && !cardWeapon
                    ? resolveSlotAbility(gameplay, slotIdx)
                    : undefined;
                const isClassSlot =
                  slotIdx !== null && isClassAbility(cardAbility);
                const isFilled = Boolean(
                  !isLockedSlot &&
                    (isMovementCard || cardWeapon || cardAbility),
                );
                const canSwap = Boolean(
                  !isLockedSlot && (onSwapActionButtons || onSwapHotbarSlots),
                );

                // Determine if a currently dragged gem can be dropped onto this weapon card
                const canCardAcceptGem = (
                  source: DraggingGemRef | null,
                ): boolean => {
                  if (
                    !source ||
                    !cardWeapon ||
                    cardWeapon.instanceId === source.weaponId
                  ) {
                    return false;
                  }
                  const sourceWpn = equippedWeapons.find(
                    (w) => w.instanceId === source.weaponId,
                  );
                  const movingSock = sourceWpn?.sockets[source.socketIndex];
                  const movingDef = movingSock
                    ? getWeaponGemById(movingSock.gemId)
                    : null;
                  const openIdx = findFirstEmptySocket(cardWeapon);
                  if (!movingDef || openIdx === null) return false;
                  return checkGemCompatibilityForWeapon(
                    cardWeapon,
                    movingDef,
                    openIdx,
                  ).allowed;
                };
                const canAcceptDraggedGem = canCardAcceptGem(draggingGem);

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

                let slotAriaLabel = `${keyLabel}: Empty slot. Click for info or drag any weapon, class skill, or movement here.`;
                if (isLockedSlot) {
                  slotAriaLabel = `${keyLabel}: Locked slot. Unlocks at Lv. ${unlockLevel} evolution.`;
                } else if (isMovementCard) {
                  slotAriaLabel = `${keyLabel}: ${movementAbility?.name ?? "Dodge Dash"} (Movement). Click to inspect or drag to another key.`;
                } else if (cardWeapon) {
                  slotAriaLabel = `${keyLabel}: ${cardWeapon.name}. Click to inspect or drag to another slot.`;
                } else if (cardAbility) {
                  slotAriaLabel = `${keyLabel}: ${cardAbility.name}${isClassSlot ? " (Class Ability)" : ""}. Click to inspect or drag to another slot.`;
                }

                return (
                  <div
                    className={forgeStyles.hotbarSlotWrap}
                    data-span-full={btnIdx === 4 ? "true" : undefined}
                    key={btnIdx}
                  >
                    <button
                      aria-label={slotAriaLabel}
                      aria-pressed={isSelectedSlot}
                      className={forgeStyles.hotbarCard}
                      data-drag-over={!isLockedSlot && isDragOver}
                      data-dragging={draggingButton === btnIdx}
                      data-filled={isFilled}
                      data-focused={
                        cardWeapon && focusedWeaponId === cardWeapon.instanceId
                          ? "true"
                          : undefined
                      }
                      data-gem-target={canAcceptDraggedGem}
                      data-locked={isLockedSlot}
                      data-selected={isSelectedSlot}
                      disabled={isLockedSlot}
                      draggable={Boolean(isFilled && canSwap)}
                      onClick={() => {
                        if (isLockedSlot) return;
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
                      onDragEnd={clearDraggingButton}
                      onDragLeave={(e) => {
                        if (
                          isDragLeavingCurrentTarget(
                            e.currentTarget,
                            e.relatedTarget,
                          ) &&
                          dragOverButton === btnIdx
                        ) {
                          setDragOverButton(null);
                        }
                      }}
                      onDragOver={(e) => {
                        if (isLockedSlot) return;
                        const activeGem = draggingGemRef.current ?? draggingGem;
                        if (canCardAcceptGem(activeGem)) {
                          e.preventDefault();
                          e.dataTransfer.dropEffect = "move";
                          setDragOverButton(btnIdx);
                          return;
                        }
                        const activeBtn =
                          draggingButtonRef.current ?? draggingButton;
                        if (activeBtn === null || activeBtn === btnIdx) {
                          return;
                        }
                        e.preventDefault();
                        e.dataTransfer.dropEffect = "move";
                        setDragOverButton(btnIdx);
                      }}
                      onDragStart={(e) => {
                        if (isLockedSlot || !isFilled || !canSwap) return;
                        e.dataTransfer.effectAllowed = "move";
                        e.dataTransfer.setData(
                          "text/plain",
                          encodeButtonDragPayload(btnIdx),
                        );
                        startDraggingButton(btnIdx);
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        if (isLockedSlot) {
                          clearDraggingButton();
                          clearDraggingGem();
                          return;
                        }
                        const rawPayload = e.dataTransfer.getData("text/plain");
                        const activeGem =
                          draggingGemRef.current ??
                          draggingGem ??
                          parseGemDragPayload(rawPayload);
                        if (
                          activeGem &&
                          cardWeapon &&
                          canCardAcceptGem(activeGem)
                        ) {
                          clearDraggingGem();
                          handleMoveGem(
                            activeGem.weaponId,
                            activeGem.socketIndex,
                            cardWeapon.instanceId,
                          );
                          return;
                        }
                        const fromBtn =
                          draggingButtonRef.current ??
                          draggingButton ??
                          parseButtonDragPayload(rawPayload);
                        clearDraggingButton();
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
                      type="button"
                    >
                      {isMovementCard ? (
                        <>
                          <span className={forgeStyles.hotbarCardArt}>
                            <MovementAbilityIcon
                              ability={movementAbility}
                              size={48}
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
                          const wSummary = computeAbilityStatBreakdowns(
                            compileWeaponToAbility(cardWeapon),
                            gameplay,
                            cardWeapon,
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
                          const aSummary = computeAbilityStatBreakdowns(
                            cardAbility,
                            gameplay,
                          );
                          return (
                            <>
                              <span className={forgeStyles.hotbarCardArt}>
                                <AbilityMedallionGlyph
                                  ability={cardAbility}
                                  affinityPath={gameplay.affinityPath}
                                  size={48}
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
                      ) : isLockedSlot ? (
                        <>
                          <span className={forgeStyles.hotbarCardArt}>
                            <Lock
                              aria-hidden="true"
                              color="#7c7262"
                              size={20}
                            />
                          </span>
                          <div className={forgeStyles.hotbarCardBody}>
                            <div className={forgeStyles.hotbarCardTop}>
                              <kbd className={forgeStyles.hotbarKey}>
                                {keyLabel}
                              </kbd>
                              <span className={forgeStyles.hotbarTypeTag}>
                                Locked
                              </span>
                            </div>
                            <strong className={forgeStyles.hotbarCardTitle}>
                              Lv. {unlockLevel} Evolution
                            </strong>
                            <span className={forgeStyles.hotbarCardStats}>
                              Unlocks on evolution
                            </span>
                          </div>
                        </>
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
                        getActiveDraggingGem={() => draggingGemRef.current}
                        onDragEndGem={clearDraggingGem}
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
                          startDraggingGem({
                            socketIndex: sIdx,
                            weaponId: wId,
                          });
                        }}
                        onDropOnSocket={(toWeaponId, toSocket, fallback) => {
                          const active =
                            fallback ?? draggingGemRef.current ?? draggingGem;
                          if (!active) return;
                          clearDraggingGem();
                          handleMoveGem(
                            active.weaponId,
                            active.socketIndex,
                            toWeaponId,
                            toSocket,
                          );
                        }}
                        passthrough={draggingButton !== null}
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
    const ownedWeapons = [...new Set(placements.map((p) => p.weapon))].filter(
      (w): w is WeaponInstance => Boolean(w),
    );
    const movementKeyLabel = getActionKeyLabelForContent(
      actionSlotOrder,
      actionKeybinds,
      "movement",
    );
    const moveAbility = getEquippedMovementAbility(gameplay);
    const movePlacements = moveAbility?.powerRecipe
      ? placements.filter(
          (p) =>
            p.action.kind === "install" &&
            p.action.weaponId === MOVEMENT_WEAPON_TARGET_ID,
        )
      : [];
    const gemCards = [
      ...ownedWeapons.map((group) => ({
        kind: "weapon" as const,
        order:
          group.equippedSlot === null
            ? 99
            : findActionButtonForContent(actionSlotOrder, group.equippedSlot),
        weapon: group,
      })),
      ...(moveAbility?.powerRecipe && movePlacements.length > 0
        ? [
            {
              kind: "movement" as const,
              order: findActionButtonForContent(actionSlotOrder, "movement"),
            },
          ]
        : []),
    ].sort((a, b) => a.order - b.order);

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
          {gemCards.map((card) => {
            if (card.kind === "movement") {
              if (!moveAbility) return null;
              const moveSockets = getMovementGemSockets(gameplay);
              const hasCompatibleSocket = movePlacements.some(
                (p) => !p.blocked,
              );
              const gemCount = moveSockets.filter(Boolean).length;
              return (
                <article
                  className={forgeStyles.gemWeaponCard}
                  data-compatible={hasCompatibleSocket}
                  key={MOVEMENT_WEAPON_TARGET_ID}
                >
                  <div className={forgeStyles.gemWeaponHeader}>
                    <div className={forgeStyles.gemWeaponArt}>
                      <MovementAbilityIcon ability={moveAbility} size={30} />
                    </div>
                    <div className={forgeStyles.gemWeaponInfo}>
                      <div className={forgeStyles.gemWeaponTitleRow}>
                        <kbd className={forgeStyles.hotbarKey}>
                          {movementKeyLabel}
                        </kbd>
                        <strong>{moveAbility.name}</strong>
                      </div>
                      <small>
                        Movement · {gemCount}/{MAX_WEAPON_GEM_SOCKETS} Status
                        Gems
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
                          title={
                            blocked ??
                            occupant ??
                            "Click or drop status gem here"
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
            }

            const group = card.weapon;
            const isSelectedWeapon = weapon.instanceId === group.instanceId;
            const groupPlacements = placements.filter(
              (p) => p.weapon?.instanceId === group.instanceId,
            );
            const hasCompatibleSocket = groupPlacements.some((p) => !p.blocked);
            const slotLabel =
              group.equippedSlot === null
                ? "Stored"
                : getActionKeyLabelForContent(
                    actionSlotOrder,
                    actionKeybinds,
                    group.equippedSlot,
                  );
            const gemCount = getInstalledGemCount(group);

            let statusBadge = null;
            if (!isSelectedWeapon && !hasCompatibleSocket) {
              statusBadge = (
                <span
                  className={forgeStyles.gemWeaponBadge}
                  data-tone="blocked"
                >
                  Doesn&apos;t fit
                </span>
              );
            }

            const preferredOpenPlacement = groupPlacements.find(
              (p) => !p.blocked && !p.occupant,
            );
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
                  data-placement={preferredOpenPlacement?.id}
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

  const movementAbility = getEquippedMovementAbility(gameplay);
  const movementSockets = getMovementGemSockets(gameplay);
  const movementSummary = movementAbility
    ? computeAbilityStatBreakdowns(movementAbility, gameplay)
    : {
        cooldown: `${computeScaledCooldownSeconds(0.85, gameplay.stats).toFixed(2)}s`,
        mana: "12 MP",
        primaryLabel: "Distance",
        primaryValue: "3.0m",
        rangeLabel: "Distance",
        rangeValue: "3.0m",
        traits: ["i-Frames", "Perfect Dodge"],
      };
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
                    <MovementAbilityIcon ability={movementAbility} size={48} />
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
                    passthrough={true}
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
          const isLockedSlot = !isHotbarSlotUnlocked(gameplay, slotIdx);
          const unlockLevel = getHotbarSlotUnlockLevel(slotIdx);
          const held =
            !isLockedSlot && action.kind === "equip" ? dest.weapon : undefined;
          const cardAbility =
            !isLockedSlot && !held
              ? resolveSlotAbility(gameplay, slotIdx)
              : undefined;
          const isClassSlot = isClassAbility(cardAbility);
          let verb = occupant ? "Replace" : "Equip";
          if (dragTarget === dest.id) {
            verb = occupant ? "Swap" : "Place";
          }
          if (blocked || isLockedSlot) verb = "Locked";

          return (
            <div
              className={forgeStyles.hotbarSlotWrap}
              data-span-full={btnIdx === 4 ? "true" : undefined}
              key={btnIdx}
            >
              <button
                className={forgeStyles.hotbarCard}
                data-filled={Boolean(
                  !isLockedSlot && (held || cardAbility || occupant),
                )}
                data-locked={isLockedSlot}
                data-selected={selected}
                type="button"
                {...placementProps(context, dest)}
                aria-label={`${keyLabel}: ${isLockedSlot ? `Locked until Lv. ${unlockLevel}` : (held?.name ?? cardAbility?.name ?? occupant ?? "Empty")} · ${verb}`}
                aria-pressed={selected}
                disabled={isLockedSlot}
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
                title={blocked ?? occupant ?? `Equip on ${keyLabel}`}
              >
                {held ? (
                  (() => {
                    const wSummary = computeAbilityStatBreakdowns(
                      compileWeaponToAbility(held),
                      gameplay,
                      held,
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
                    const aSummary = computeAbilityStatBreakdowns(
                      cardAbility,
                      gameplay,
                    );
                    return (
                      <>
                        <span className={forgeStyles.hotbarCardArt}>
                          <AbilityMedallionGlyph
                            ability={cardAbility}
                            affinityPath={gameplay.affinityPath}
                            size={48}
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
                            <span className={forgeStyles.hotbarActionVerb}>
                              {verb}
                            </span>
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
                ) : isLockedSlot ? (
                  <>
                    <span className={forgeStyles.hotbarCardArt}>
                      <Lock aria-hidden="true" color="#7c7262" size={20} />
                    </span>
                    <div className={forgeStyles.hotbarCardBody}>
                      <div className={forgeStyles.hotbarCardTop}>
                        <kbd className={forgeStyles.hotbarKey}>{keyLabel}</kbd>
                        <span className={forgeStyles.hotbarActionVerb}>
                          Lv. {unlockLevel}
                        </span>
                      </div>
                      <strong className={forgeStyles.hotbarCardTitle}>
                        Locked Slot
                      </strong>
                      <span className={forgeStyles.hotbarCardStats}>
                        Unlocks at Lv. {unlockLevel} evolution
                      </span>
                    </div>
                  </>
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
                  passthrough={true}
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
