"use client";
/** @jsxRuntime automatic */
/** @jsxImportSource react */

import {
  Check,
  Flame,
  GripVertical,
  Leaf,
  Lock,
  RotateCcw,
  Snowflake,
  X,
} from "lucide-react";
import {
  type CSSProperties,
  type DragEvent,
  useEffect,
  useRef,
  useState,
} from "react";
import { resolveAbilityIconUrl } from "../data/abilityVisualSet";
import {
  type HeroIdlePreviewSpec,
  THE_WANDERERS_HERO_PORTRAIT_SRC,
} from "../data/heroVisualSet";
import {
  EVOLUTION_MOVEMENT_ICON_OVERRIDES,
  THE_WANDERERS_MOVEMENT_ICONS,
} from "../data/movementVisualSet";
import { getEvolutionOrbVisualPath } from "../data/pickupVisualSet";
import { type AffinityPath, EVOLUTION_CHOICES } from "../data/regionContent";
import {
  ECHO_NAMES,
  formatEvolutionEchoExpiryNote,
} from "../logic/evolutionSkills";
import {
  type ActiveEvolutionTier,
  type EvolutionBranchFormId,
  type EvolutionPerkBadge,
  type EvolutionTierSpec,
  getEvolutionBranchOptions,
  getEvolutionTierSpec,
} from "../logic/evolutions";
import type { EvolutionLoadoutChoice } from "../logic/gameplayLoop";
import {
  getHotbarSlotForEvolutionTier,
  getHotbarSlotUnlockLevel,
  HOTBAR_SLOT_INDICES,
  HOTBAR_SLOT_LABELS,
  type HotbarSlotIndex,
  isHotbarSlotUnlocked,
} from "../logic/gameplayTypes";
import sheetStyles from "../TheWanderersExperience.module.scss";
import evoStyles from "./EvolutionChoiceModal.module.scss";

/** Snapshot of one currently equipped hotbar slot shown as a drop target. */
export interface EvolutionCurrentHotbarSlot {
  color: string;
  iconUrl?: string;
  name: string;
  slot: HotbarSlotIndex;
}

/** Snapshot of the player's currently equipped Space movement ability. */
export interface EvolutionCurrentMovement {
  color: string;
  iconUrl: string;
  name: string;
}

interface EvolutionChoiceModalProps {
  characterSrc?: string;
  currentAffinity?: AffinityPath | null;
  currentFormId?: string | null;
  /** Player's currently equipped 4 hotbar slots (`LMB`, `RMB`, `Q`, `E`). */
  currentHotbarSlots?: ReadonlyArray<EvolutionCurrentHotbarSlot | null>;
  /** Player's currently equipped `SPACE` movement ability (defaults to Dodge Roll). */
  currentMovement?: EvolutionCurrentMovement;
  currentTier2FormId?: string | null;
  /** When inspecting one specific dropped Evolution Orb, locks focus to that path. */
  focusedAffinity?: AffinityPath | null;
  /** Optional Tier-2 / Tier-3 branch form ID bound to the inspected Evolution Orb. */
  focusedFormId?: EvolutionBranchFormId | null;
  level?: number;
  nextTier?: ActiveEvolutionTier;
  onClose?: () => void;
  onSelect: (
    choice: AffinityPath,
    formId?: EvolutionBranchFormId,
    loadoutChoice?: EvolutionLoadoutChoice,
  ) => void;
}

type DragPayloadKind = "ability" | "movement";

const DEFAULT_CHARACTER_SRC = THE_WANDERERS_HERO_PORTRAIT_SRC;

const DEFAULT_MOVEMENT_SLOT: EvolutionCurrentMovement = {
  color: "#64748b",
  iconUrl: THE_WANDERERS_MOVEMENT_ICONS.dodge,
  name: "Dodge Roll",
};

const ELEMENT_LABELS: Record<AffinityPath, string> = {
  ember: "Fire",
  frost: "Frost",
  verdant: "Earth",
};

const EVOLUTION_PERKS: Record<
  AffinityPath,
  readonly { kind: "buff" | "tradeoff"; label: string }[]
> = {
  ember: [
    { kind: "buff", label: "+22% Attack" },
    { kind: "buff", label: "+15 HP · +2 Def" },
    { kind: "buff", label: "Burn" },
    { kind: "buff", label: "Orbiting Wisps" },
  ],
  frost: [
    { kind: "buff", label: "+10% Attack" },
    { kind: "buff", label: "+10 HP · +1 Def" },
    { kind: "buff", label: "Slow & Shatter" },
    { kind: "buff", label: "+Speed" },
  ],
  verdant: [
    { kind: "buff", label: "+8% Attack" },
    { kind: "buff", label: "+25 HP · +3 Def" },
    { kind: "buff", label: "Heal on Hit" },
  ],
};

/**
 * Renders the affinity icon for an evolution badge.
 */
function EvolutionIcon({ id, size = 15 }: { id: AffinityPath; size?: number }) {
  if (id === "ember") return <Flame aria-hidden="true" size={size} />;
  if (id === "frost") return <Snowflake aria-hidden="true" size={size} />;
  return <Leaf aria-hidden="true" size={size} />;
}

/**
 * Renders the previewed hero's live idle sprite strip inside the Evolution
 * modal stage, honoring `prefers-reduced-motion` by holding frame 0.
 * @param props - Display label and idle strip spec
 * @returns Animated CSS sprite element sized proportionally to the stage
 */
export function HeroIdleStageSprite({
  alt,
  idleSpec,
}: {
  alt: string;
  idleSpec: HeroIdlePreviewSpec;
}) {
  const [frameIndex, setFrameIndex] = useState(0);
  const durationsRef = useRef(idleSpec.durationsMs);
  durationsRef.current = idleSpec.durationsMs;
  const currentFrame = frameIndex % idleSpec.frameCount;

  useEffect(() => {
    if (idleSpec.frameCount <= 1) return;
    if (
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
    ) {
      return;
    }
    const delay = durationsRef.current[currentFrame] ?? 140;
    const timer = window.setTimeout(() => {
      setFrameIndex((prev) => (prev + 1) % idleSpec.frameCount);
    }, delay);
    return () => window.clearTimeout(timer);
  }, [currentFrame, idleSpec.frameCount]);

  const height = 186;
  const scale = height / idleSpec.frameHeight;
  const width = Math.round(idleSpec.frameWidth * scale);
  const sheetWidth = Math.round(
    idleSpec.frameWidth * idleSpec.frameCount * scale,
  );
  const offsetX = Math.round(-currentFrame * idleSpec.frameWidth * scale);

  return (
    <div
      aria-label={alt}
      role="img"
      style={{
        backgroundImage: `url(${idleSpec.stripUrl})`,
        backgroundPosition: `${offsetX}px 0px`,
        backgroundRepeat: "no-repeat",
        backgroundSize: `${sheetWidth}px ${height}px`,
        height: `${height}px`,
        width: `${width}px`,
      }}
    />
  );
}

/** Structured evolution upgrade chip with plain-English hover/focus explanation. */
export interface EvolutionStatChipDetail {
  description: string;
  kind: "buff" | "tradeoff";
  label: string;
}

/**
 * Builds detailed upgrade chips (label, tone, and hover popover explanation)
 * displayed under the evolved character portrait on the left pane.
 * @param spec - Selected evolution tier specification
 * @returns Ordered list of upgrade chip details
 */
export function buildEvolutionStatChipDetails(
  spec: EvolutionTierSpec,
): EvolutionStatChipDetail[] {
  const chips: EvolutionStatChipDetail[] = [];
  const attackPct = Math.round((spec.baseAttackMult - 1) * 100);
  if (attackPct !== 0) {
    chips.push({
      description: `Multiplies your base Attack by ${spec.baseAttackMult.toFixed(2)}×, scaling all melee, ranged, and beam damage.`,
      kind: attackPct < 0 ? "tradeoff" : "buff",
      label: `${attackPct > 0 ? "+" : ""}${attackPct}% Attack`,
    });
  }
  if (spec.maxHealthBonus > 0) {
    chips.push({
      description: `Permanently adds +${spec.maxHealthBonus} to your maximum Health for this run.`,
      kind: "buff",
      label: `+${spec.maxHealthBonus} Max HP`,
    });
  }
  if (spec.defenseBonus > 0) {
    chips.push({
      description: `Adds +${spec.defenseBonus} Defense, reducing incoming damage and boosting weapon guard & barriers.`,
      kind: "buff",
      label: `+${spec.defenseBonus} Defense`,
    });
  }
  if (spec.moveSpeedBonus !== 0) {
    const pct = Math.round(spec.moveSpeedBonus * 100);
    chips.push({
      description:
        pct > 0
          ? `Boosts your movement speed by +${spec.moveSpeedBonus.toFixed(2)} u/s for easier dodging and kiting.`
          : `Slightly slows your movement speed (${spec.moveSpeedBonus.toFixed(2)} u/s) in exchange for heavier power.`,
      kind: pct < 0 ? "tradeoff" : "buff",
      label: `${pct > 0 ? "+" : ""}${pct}% Move Speed`,
    });
  }
  if (spec.burnRatio > 0) {
    const pct = Math.round(spec.burnRatio * 100);
    chips.push({
      description: `Ignites enemies you hit, dealing ${pct}% of your base Attack per second as Burn damage (min 4/s).`,
      kind: "buff",
      label: `Burn ${pct}%`,
    });
  }
  if (spec.frostRatio > 0) {
    const pct = Math.round(spec.frostRatio * 100);
    chips.push({
      description: `Chills enemies on hit to slow them and adds ${pct}% of your base Attack as bonus frost shatter damage (min 3).`,
      kind: "buff",
      label: `Frost Slow ${pct}%`,
    });
  }
  if (spec.leechRatio > 0) {
    const pct = Math.round(spec.leechRatio * 100);
    chips.push({
      description: `Heals you on every hit for ${pct}% of your base Attack (at least ${spec.leechMin} HP per hit).`,
      kind: "buff",
      label: `Lifesteal ${pct}%`,
    });
  }
  const sizePct = Math.round((spec.characterScale - 1) * 100);
  if (sizePct !== 0) {
    chips.push({
      description: `Changes your character's body size to ${Math.round(spec.characterScale * 100)}% in the world.`,
      kind: sizePct < 0 ? "tradeoff" : "buff",
      label: `${sizePct > 0 ? "+" : ""}${sizePct}% Size`,
    });
  }
  return chips;
}

/**
 * Builds the concise list of stat & elemental upgrade chips displayed under the
 * evolved character portrait on the left pane.
 */
export function buildEvolutionStatChips(spec: EvolutionTierSpec): string[] {
  return buildEvolutionStatChipDetails(spec).map((chip) => chip.label);
}

/**
 * Computes the default evolution loadout choice, equipping the offered class
 * ability in the newly unlocked hotbar slot and the offered movement ability
 * in `SPACE` so players opt out only if they want to keep their current gear.
 * @param tier - Evolution tier being claimed
 * @param hasMovementAbility - Whether the selected evolution offers a movement ability
 * @returns Default class-slot and movement selection state
 */
export function getDefaultEvolutionLoadoutChoice(
  tier: ActiveEvolutionTier,
  hasMovementAbility: boolean,
): { classAbilitySlot: HotbarSlotIndex; equipMovement: boolean } {
  return {
    classAbilitySlot: getHotbarSlotForEvolutionTier(tier),
    equipMovement: hasMovementAbility,
  };
}

/**
 * Two-column Evolution inspection & loadout modal:
 * - Left pane: the evolved character stage + orb medallion with full stat
 *   upgrades & passive details directly underneath.
 * - Right pane: draggable offered Class Ability and Movement cards at the top,
 *   your current 4 Hotbar slots (`LMB`/`RMB`/`Q`/`E`) + `SPACE` movement slot
 *   below as drop targets, and the **Evolve** button at the bottom. Both the
 *   offered ability (in the newly unlocked slot) and offered movement (in
 *   `SPACE`) default to equipped; players can drag to reassign, click a slot
 *   (or `×`), toggle the movement card, or click **Keep Current** to opt out.
 * @param props - Current hero state, equipped loadout snapshot, optional focused orb, and callbacks
 * @returns Accessible two-column evolution modal
 */
export function EvolutionChoiceModal({
  characterSrc: _characterSrc = DEFAULT_CHARACTER_SRC,
  currentAffinity = null,
  currentFormId = null,
  currentHotbarSlots = [],
  currentMovement = DEFAULT_MOVEMENT_SLOT,
  currentTier2FormId = null,
  focusedAffinity = null,
  focusedFormId = null,
  level: _level,
  nextTier = 1,
  onClose,
  onSelect,
}: EvolutionChoiceModalProps) {
  const isBranching = nextTier >= 2 && currentAffinity !== null;

  const candidateCards: Array<{
    badgeLabel?: string;
    formId?: EvolutionBranchFormId;
    key: string;
    perks: readonly EvolutionPerkBadge[];
    spec: EvolutionTierSpec;
  }> = isBranching
    ? getEvolutionBranchOptions(
        currentAffinity,
        nextTier as 2 | 3,
        currentTier2FormId,
      ).map((branch) => ({
        badgeLabel: branch.archetypeLabel,
        formId: branch.formId,
        key: branch.formId,
        perks: branch.perks ?? EVOLUTION_PERKS[branch.affinity],
        spec: getEvolutionTierSpec(
          currentAffinity,
          nextTier,
          branch.formId,
          currentTier2FormId,
          branch.tier === 3 ? branch.formId : null,
        ),
      }))
    : EVOLUTION_CHOICES.map((option) => ({
        key: option.id,
        perks: EVOLUTION_PERKS[option.id],
        spec: getEvolutionTierSpec(option.id, nextTier),
      }));

  const isOrbLocked = Boolean(focusedFormId || focusedAffinity);
  const initialKey =
    (focusedFormId &&
      candidateCards.find((c) => c.formId === focusedFormId)?.key) ??
    (focusedAffinity &&
      candidateCards.find((c) => c.spec.affinity === focusedAffinity)?.key) ??
    candidateCards[0]?.key ??
    null;

  const defaultLoadout = getDefaultEvolutionLoadoutChoice(nextTier, true);
  const newlyUnlockedSlot = defaultLoadout.classAbilitySlot;
  const [selectedKey, setSelectedKey] = useState<string | null>(initialKey);
  const [assignedClassSlot, setAssignedClassSlot] =
    useState<HotbarSlotIndex | null>(defaultLoadout.classAbilitySlot);
  const [equipMovement, setEquipMovement] = useState(
    defaultLoadout.equipMovement,
  );
  const [draggingKind, setDraggingKind] = useState<DragPayloadKind | null>(
    null,
  );
  const [hoveredHotbarSlot, setHoveredHotbarSlot] =
    useState<HotbarSlotIndex | null>(null);
  const [hoveredSpaceSlot, setHoveredSpaceSlot] = useState(false);
  const [armedAbilityClick, setArmedAbilityClick] = useState(false);
  const [hoveredPerkLabel, setHoveredPerkLabel] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    setSelectedKey(initialKey);
    setAssignedClassSlot(newlyUnlockedSlot);
    setEquipMovement(defaultLoadout.equipMovement);
    setArmedAbilityClick(false);
  }, [defaultLoadout.equipMovement, initialKey, newlyUnlockedSlot]);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  const selectedCard =
    candidateCards.find((card) => card.key === selectedKey) ??
    candidateCards[0] ??
    null;
  const selectedSpec = selectedCard?.spec ?? null;
  const previewAffinity = selectedSpec?.affinity ?? currentAffinity ?? "ember";
  const previewFormId = selectedCard?.formId ?? currentFormId;

  const handleSelectPathTab = (key: string) => {
    setSelectedKey(key);
    setAssignedClassSlot(newlyUnlockedSlot);
    setEquipMovement(defaultLoadout.equipMovement);
    setArmedAbilityClick(false);
  };

  const handleDragStart = (
    event: DragEvent<HTMLElement>,
    kind: DragPayloadKind,
  ) => {
    event.dataTransfer.setData("text/plain", kind);
    event.dataTransfer.effectAllowed = "copyMove";
    setDraggingKind(kind);
    if (kind === "ability") {
      setArmedAbilityClick(false);
    }
  };

  const handleDragEnd = () => {
    setDraggingKind(null);
    setHoveredHotbarSlot(null);
    setHoveredSpaceSlot(false);
  };

  const handleDropOnHotbarSlot = (
    event: DragEvent<HTMLElement>,
    slot: HotbarSlotIndex,
  ) => {
    event.preventDefault();
    const payload =
      (event.dataTransfer.getData("text/plain") as DragPayloadKind) ||
      draggingKind;
    setDraggingKind(null);
    setHoveredHotbarSlot(null);
    if (payload !== "ability" || !isHotbarSlotUnlocked(nextTier, slot)) return;
    setAssignedClassSlot(slot);
    setArmedAbilityClick(false);
  };

  const handleDropOnSpaceSlot = (event: DragEvent<HTMLElement>) => {
    event.preventDefault();
    const payload =
      (event.dataTransfer.getData("text/plain") as DragPayloadKind) ||
      draggingKind;
    setDraggingKind(null);
    setHoveredSpaceSlot(false);
    if (payload !== "movement" || !selectedSpec?.movementAbility) return;
    setEquipMovement(true);
  };

  const handleConfirm = () => {
    if (!selectedCard || confirming) return;
    const loadoutChoice: EvolutionLoadoutChoice = {
      classAbilitySlot: assignedClassSlot,
      equipMovement: Boolean(selectedSpec?.movementAbility) && equipMovement,
    };
    const reducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reducedMotion) {
      onSelect(selectedCard.spec.affinity, selectedCard.formId, loadoutChoice);
      return;
    }
    setConfirming(true);
    timerRef.current = window.setTimeout(() => {
      onSelect(selectedCard.spec.affinity, selectedCard.formId, loadoutChoice);
    }, 180);
  };

  if (!selectedCard || !selectedSpec) return null;

  const isMovementEquipped =
    equipMovement && Boolean(selectedSpec.movementAbility);
  const statChipDetails = buildEvolutionStatChipDetails(selectedSpec);
  const hoveredPerk = hoveredPerkLabel
    ? (statChipDetails.find((c) => c.label === hoveredPerkLabel) ?? null)
    : null;
  const offeredClassIconUrl = resolveAbilityIconUrl(
    selectedSpec.classAbility,
    selectedSpec.affinity,
  );
  const offeredMovementId = selectedSpec.classAbility.id.replace(
    "evo-class-",
    "evo-move-",
  );
  const offeredMovementIconUrl = selectedSpec.movementAbility
    ? (EVOLUTION_MOVEMENT_ICON_OVERRIDES[offeredMovementId] ??
      THE_WANDERERS_MOVEMENT_ICONS[selectedSpec.movementAbility.mechanic] ??
      THE_WANDERERS_MOVEMENT_ICONS.dodge)
    : null;
  const previewOrbSrc = getEvolutionOrbVisualPath(
    previewAffinity,
    previewFormId,
    currentTier2FormId,
  );

  return (
    <div className={evoStyles.backdrop}>
      <div
        aria-labelledby="wanderers-evo-title"
        aria-modal="true"
        className={`${sheetStyles.inspectModal} ${evoStyles.evoModal}`}
        role="dialog"
      >
        {/* LEFT PANE — Mystery Evolution Gem Centerpiece + Stat & Upgrade Details Below */}
        <aside className={sheetStyles.inspectLeft}>
          <div
            className={`${sheetStyles.inspectIdentity} ${evoStyles.identityRow}`}
          >
            <span
              className={sheetStyles.inspectPathBadge}
              style={{
                background: selectedSpec.accentBg,
                borderColor: selectedSpec.color,
                color: "#263349",
              }}
            >
              <EvolutionIcon id={selectedSpec.affinity} size={13} />
              <span>
                {ELEMENT_LABELS[selectedSpec.affinity]}
                {selectedCard.badgeLabel ? ` · ${selectedCard.badgeLabel}` : ""}
              </span>
            </span>
          </div>

          <div
            className={`${sheetStyles.stageFigureWrap} ${evoStyles.heroStage}`}
            data-affinity={previewAffinity}
            style={
              {
                "--gem-accent": selectedSpec.color,
              } as CSSProperties
            }
          >
            <div className={evoStyles.orbHeroStack}>
              <div aria-hidden="true" className={evoStyles.stageGemAura} />
              {/* biome-ignore lint/performance/noImgElement: hand-drawn evolution gem centerpiece */}
              <img
                alt={`${selectedSpec.name} evolution gem`}
                className={evoStyles.stageGem}
                draggable={false}
                src={previewOrbSrc}
              />
            </div>
          </div>

          {statChipDetails.length > 0 ? (
            <div className={evoStyles.leftFooter}>
              {hoveredPerk ? (
                <div className={evoStyles.perkPopover} role="tooltip">
                  <strong>{hoveredPerk.label}</strong>
                  <p>{hoveredPerk.description}</p>
                </div>
              ) : null}
              <div className={evoStyles.perkRow}>
                {statChipDetails.map((chip) => (
                  <button
                    aria-label={`${chip.label}: ${chip.description}`}
                    className={evoStyles.perkChip}
                    data-active={
                      hoveredPerkLabel === chip.label ? "true" : undefined
                    }
                    data-kind={chip.kind}
                    key={chip.label}
                    onBlur={() =>
                      setHoveredPerkLabel((cur) =>
                        cur === chip.label ? null : cur,
                      )
                    }
                    onFocus={() => setHoveredPerkLabel(chip.label)}
                    onMouseEnter={() => setHoveredPerkLabel(chip.label)}
                    onMouseLeave={() =>
                      setHoveredPerkLabel((cur) =>
                        cur === chip.label ? null : cur,
                      )
                    }
                    type="button"
                  >
                    {chip.label}
                  </button>
                ))}
              </div>
            </div>
          ) : null}
        </aside>

        {/* RIGHT PANE — Drag Offered Ability & Movement into Equipped Slots */}
        <section className={evoStyles.rightPane}>
          <div className={evoStyles.rightHeader}>
            <h2 className={evoStyles.rightTitle} id="wanderers-evo-title">
              {selectedSpec.name}
            </h2>
            {onClose ? (
              <button
                aria-label="Close evolution preview"
                className={evoStyles.closeBtn}
                onClick={onClose}
                type="button"
              >
                <X aria-hidden="true" size={16} />
              </button>
            ) : null}
          </div>

          {!isOrbLocked && candidateCards.length > 1 ? (
            <div className={evoStyles.pathTabs}>
              {candidateCards.map((card) => (
                <button
                  className={evoStyles.pathTab}
                  data-active={card.key === selectedCard.key}
                  key={card.key}
                  onClick={() => handleSelectPathTab(card.key)}
                  style={
                    {
                      "--tab-accent": card.spec.color,
                    } as CSSProperties
                  }
                  type="button"
                >
                  <EvolutionIcon id={card.spec.affinity} size={13} />
                  {card.spec.name}
                </button>
              ))}
            </div>
          ) : null}

          <div className={evoStyles.detailsStack}>
            <p className={evoStyles.evolutionIntro}>
              {selectedSpec.mechanicalNote}
            </p>

            <div className={evoStyles.offeredGrid}>
              {/* Draggable Offered Class Ability */}
              <button
                className={evoStyles.draggablePowerCard}
                data-armed={armedAbilityClick}
                data-assigned={assignedClassSlot !== null}
                data-dragging={draggingKind === "ability"}
                draggable={true}
                onClick={() => {
                  setArmedAbilityClick((prev) => !prev);
                }}
                onDragEnd={handleDragEnd}
                onDragStart={(event) => handleDragStart(event, "ability")}
                style={
                  {
                    "--power-accent": selectedSpec.classAbility.color,
                  } as CSSProperties
                }
                type="button"
              >
                <div className={evoStyles.powerCardHeader}>
                  <span aria-hidden="true" className={evoStyles.dragGrip}>
                    <GripVertical size={14} />
                  </span>
                  {offeredClassIconUrl ? (
                    /* biome-ignore lint/performance/noImgElement: direct static evolution ability icon */
                    <img
                      alt=""
                      className={evoStyles.offerMoveIcon}
                      draggable={false}
                      src={offeredClassIconUrl}
                    />
                  ) : (
                    <span
                      className={evoStyles.abilitySwatch}
                      style={{ background: selectedSpec.classAbility.color }}
                    >
                      <EvolutionIcon id={selectedSpec.affinity} size={13} />
                    </span>
                  )}
                  <strong className={evoStyles.powerName}>
                    {selectedSpec.classAbility.name}
                  </strong>
                  <span className={evoStyles.rankPill}>Ability</span>
                </div>
                <p className={evoStyles.powerDesc}>
                  {selectedSpec.classAbility.description}
                </p>
                <p className={evoStyles.comboLine}>
                  <strong>{ECHO_NAMES[selectedSpec.affinity].plural}</strong>
                  {selectedSpec.classAbility.combo}
                </p>
                <div className={evoStyles.metaRow}>
                  <span>{selectedSpec.classAbility.manaCost} MP</span>
                  <span>{selectedSpec.classAbility.cooldownSeconds}s CD</span>
                  {assignedClassSlot !== null || armedAbilityClick ? (
                    <span className={evoStyles.assignBadge}>
                      {assignedClassSlot !== null
                        ? `Equipped → ${HOTBAR_SLOT_LABELS[assignedClassSlot]}`
                        : "Click a slot below"}
                    </span>
                  ) : null}
                </div>
              </button>

              {/* Draggable Offered Movement Ability */}
              {selectedSpec.movementAbility ? (
                <button
                  className={evoStyles.draggablePowerCard}
                  data-assigned={equipMovement}
                  data-dragging={draggingKind === "movement"}
                  draggable={true}
                  onClick={() => setEquipMovement((prev) => !prev)}
                  onDragEnd={handleDragEnd}
                  onDragStart={(event) => handleDragStart(event, "movement")}
                  style={
                    {
                      "--power-accent": selectedSpec.movementAbility.color,
                    } as CSSProperties
                  }
                  type="button"
                >
                  <div className={evoStyles.powerCardHeader}>
                    <span aria-hidden="true" className={evoStyles.dragGrip}>
                      <GripVertical size={14} />
                    </span>
                    {offeredMovementIconUrl ? (
                      /* biome-ignore lint/performance/noImgElement: direct static movement icon */
                      <img
                        alt=""
                        className={evoStyles.offerMoveIcon}
                        draggable={false}
                        src={offeredMovementIconUrl}
                      />
                    ) : null}
                    <strong className={evoStyles.powerName}>
                      {selectedSpec.movementAbility.name}
                    </strong>
                    <span className={evoStyles.rankPill}>Movement</span>
                  </div>
                  <p className={evoStyles.powerDesc}>
                    {selectedSpec.movementAbility.description}
                  </p>
                  <p className={evoStyles.comboLine}>
                    <strong>{ECHO_NAMES[selectedSpec.affinity].plural}</strong>
                    {selectedSpec.movementAbility.combo}{" "}
                    {formatEvolutionEchoExpiryNote(selectedSpec.affinity)}
                  </p>
                  <div className={evoStyles.metaRow}>
                    <span>{selectedSpec.movementAbility.manaCost} MP</span>
                    <span>
                      {selectedSpec.movementAbility.cooldownSeconds}s CD
                    </span>
                    {typeof selectedSpec.movementAbility.params
                      .maxHoldDurationSeconds === "number" ? (
                      <span>
                        Max{" "}
                        {
                          selectedSpec.movementAbility.params
                            .maxHoldDurationSeconds
                        }
                        s hold
                      </span>
                    ) : null}
                    {equipMovement ? (
                      <span className={evoStyles.assignBadge}>
                        Equipped → SPACE
                      </span>
                    ) : null}
                  </div>
                </button>
              ) : null}
            </div>

            {/* Drop Targets: Your Equipped Abilities + Space Movement */}
            <div className={evoStyles.sectionLabelRow}>
              <span className={evoStyles.sectionLabel}>
                Your Equipped Abilities
              </span>
              {assignedClassSlot !== null || isMovementEquipped ? (
                <button
                  className={evoStyles.resetLoadoutBtn}
                  onClick={() => {
                    setAssignedClassSlot(null);
                    setEquipMovement(false);
                    setArmedAbilityClick(false);
                  }}
                  type="button"
                >
                  <RotateCcw aria-hidden="true" size={11} />
                  Keep Current
                </button>
              ) : null}
            </div>

            <p className={evoStyles.keepHint}>
              Unlocks <strong>{HOTBAR_SLOT_LABELS[newlyUnlockedSlot]}</strong>!
              The new ability and movement are equipped by default — drag to
              reassign or click × to keep what you have. Skills you keep scale
              with your level.
            </p>

            <div className={evoStyles.loadoutRow}>
              {/* 4 Hotbar Ability Drop Slots */}
              <div className={evoStyles.hotbarDropGrid}>
                {HOTBAR_SLOT_INDICES.map((slot) => {
                  const isUnlocked = isHotbarSlotUnlocked(nextTier, slot);
                  const isNewlyUnlocked = slot === newlyUnlockedSlot;
                  const unlockLevel = getHotbarSlotUnlockLevel(slot);
                  const existing = currentHotbarSlots[slot] ?? null;
                  const isAssignedHere =
                    isUnlocked && assignedClassSlot === slot;
                  const isValidDrop =
                    isUnlocked &&
                    (draggingKind === "ability" || armedAbilityClick);
                  const isOver = isUnlocked && hoveredHotbarSlot === slot;

                  let slotTitle = `Drop offered ability onto ${HOTBAR_SLOT_LABELS[slot]}`;
                  if (!isUnlocked) {
                    slotTitle = `${HOTBAR_SLOT_LABELS[slot]} unlocks at Lv. ${unlockLevel} evolution`;
                  } else if (isAssignedHere) {
                    slotTitle = "Click to revert and leave slot open";
                  }

                  let slotTopBadge = null;
                  if (!isUnlocked) {
                    slotTopBadge = (
                      <span
                        aria-hidden="true"
                        className={evoStyles.slotLockBadge}
                      >
                        <Lock size={11} />
                      </span>
                    );
                  } else if (isAssignedHere) {
                    slotTopBadge = (
                      <span
                        aria-hidden="true"
                        className={evoStyles.slotUndoBtn}
                      >
                        <X size={11} />
                      </span>
                    );
                  } else if (isNewlyUnlocked) {
                    slotTopBadge = (
                      <span className={evoStyles.slotNewPill}>New</span>
                    );
                  }

                  let slotBodyContent = (
                    <>
                      <span className={evoStyles.slotEmptyDash}>—</span>
                      <span className={evoStyles.slotSub}>Empty</span>
                    </>
                  );
                  if (!isUnlocked) {
                    slotBodyContent = (
                      <>
                        <span
                          aria-hidden="true"
                          className={evoStyles.slotEmptyDash}
                        >
                          <Lock size={14} />
                        </span>
                        <span className={evoStyles.slotSub}>
                          Lv. {unlockLevel}
                        </span>
                      </>
                    );
                  } else if (isAssignedHere) {
                    slotBodyContent = (
                      <>
                        {offeredClassIconUrl ? (
                          /* biome-ignore lint/performance/noImgElement: direct static evolution ability icon */
                          <img
                            alt=""
                            className={evoStyles.slotIcon}
                            draggable={false}
                            src={offeredClassIconUrl}
                          />
                        ) : (
                          <span
                            className={evoStyles.slotSwatch}
                            style={{
                              background: selectedSpec.classAbility.color,
                            }}
                          >
                            <EvolutionIcon
                              id={selectedSpec.affinity}
                              size={14}
                            />
                          </span>
                        )}
                        <span className={evoStyles.slotName}>
                          {selectedSpec.classAbility.name}
                        </span>
                        <span className={evoStyles.slotSub}>
                          {existing
                            ? `Replaces ${existing.name}`
                            : "Fills empty slot"}
                        </span>
                      </>
                    );
                  } else if (existing) {
                    slotBodyContent = (
                      <>
                        {existing.iconUrl ? (
                          /* biome-ignore lint/performance/noImgElement: direct static weapon/ability icon */
                          <img
                            alt=""
                            className={evoStyles.slotIcon}
                            draggable={false}
                            src={existing.iconUrl}
                          />
                        ) : (
                          <span
                            className={evoStyles.slotSwatch}
                            style={{ background: existing.color }}
                          >
                            {existing.name.slice(0, 2).toUpperCase()}
                          </span>
                        )}
                        <span className={evoStyles.slotName}>
                          {existing.name}
                        </span>
                        <span className={evoStyles.slotSub}>Equipped</span>
                      </>
                    );
                  }

                  return (
                    <button
                      className={evoStyles.dropSlot}
                      data-assigned={isAssignedHere}
                      data-drop-over={isOver}
                      data-drop-ready={isValidDrop}
                      data-locked={!isUnlocked}
                      data-new-slot={isNewlyUnlocked}
                      disabled={!isUnlocked}
                      key={slot}
                      onClick={() => {
                        if (!isUnlocked) return;
                        if (isAssignedHere) {
                          setAssignedClassSlot(null);
                          return;
                        }
                        if (armedAbilityClick) {
                          setAssignedClassSlot(slot);
                          setArmedAbilityClick(false);
                        }
                      }}
                      onDragLeave={() => {
                        if (hoveredHotbarSlot === slot) {
                          setHoveredHotbarSlot(null);
                        }
                      }}
                      onDragOver={(event) => {
                        if (!isUnlocked || draggingKind !== "ability") return;
                        event.preventDefault();
                        event.dataTransfer.dropEffect = "move";
                        if (hoveredHotbarSlot !== slot) {
                          setHoveredHotbarSlot(slot);
                        }
                      }}
                      onDrop={(event) => handleDropOnHotbarSlot(event, slot)}
                      title={slotTitle}
                      type="button"
                    >
                      <div className={evoStyles.dropSlotTop}>
                        <span className={evoStyles.keycap}>
                          {HOTBAR_SLOT_LABELS[slot]}
                        </span>
                        {slotTopBadge}
                      </div>

                      <div className={evoStyles.dropSlotBody}>
                        {slotBodyContent}
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* SPACE Movement Drop Slot */}
              <button
                className={`${evoStyles.dropSlot} ${evoStyles.spaceDropSlot}`}
                data-assigned={isMovementEquipped}
                data-drop-over={hoveredSpaceSlot}
                data-drop-ready={
                  draggingKind === "movement" &&
                  Boolean(selectedSpec.movementAbility)
                }
                onClick={() => {
                  if (isMovementEquipped) {
                    setEquipMovement(false);
                  }
                }}
                onDragLeave={() => setHoveredSpaceSlot(false)}
                onDragOver={(event) => {
                  if (
                    draggingKind !== "movement" ||
                    !selectedSpec.movementAbility
                  ) {
                    return;
                  }
                  event.preventDefault();
                  event.dataTransfer.dropEffect = "move";
                  if (!hoveredSpaceSlot) setHoveredSpaceSlot(true);
                }}
                onDrop={handleDropOnSpaceSlot}
                title={
                  isMovementEquipped
                    ? "Click to revert and keep previous movement"
                    : "Drop offered movement onto SPACE"
                }
                type="button"
              >
                <div className={evoStyles.dropSlotTop}>
                  <span className={evoStyles.keycap}>SPACE</span>
                  {isMovementEquipped ? (
                    <span aria-hidden="true" className={evoStyles.slotUndoBtn}>
                      <X size={11} />
                    </span>
                  ) : null}
                </div>

                <div className={evoStyles.dropSlotBody}>
                  {isMovementEquipped && selectedSpec.movementAbility ? (
                    <>
                      {offeredMovementIconUrl ? (
                        /* biome-ignore lint/performance/noImgElement: direct static movement icon */
                        <img
                          alt=""
                          className={evoStyles.slotIcon}
                          draggable={false}
                          src={offeredMovementIconUrl}
                        />
                      ) : null}
                      <span className={evoStyles.slotName}>
                        {selectedSpec.movementAbility.name}
                      </span>
                      <span className={evoStyles.slotSub}>
                        Replaces {currentMovement.name}
                      </span>
                    </>
                  ) : (
                    <>
                      {/* biome-ignore lint/performance/noImgElement: direct static movement icon */}
                      <img
                        alt=""
                        className={evoStyles.slotIcon}
                        draggable={false}
                        src={currentMovement.iconUrl}
                      />
                      <span className={evoStyles.slotName}>
                        {currentMovement.name}
                      </span>
                      <span className={evoStyles.slotSub}>Movement</span>
                    </>
                  )}
                </div>
              </button>
            </div>
          </div>

          <footer className={evoStyles.actionFooter}>
            <div className={evoStyles.actionButtons}>
              {onClose ? (
                <button
                  className={evoStyles.secondaryBtn}
                  onClick={onClose}
                  type="button"
                >
                  Keep Looking
                </button>
              ) : null}
              <button
                className={evoStyles.acceptBtn}
                disabled={confirming}
                onClick={handleConfirm}
                type="button"
              >
                <Check aria-hidden="true" size={16} strokeWidth={2.8} />
                {confirming ? "Evolving..." : "Evolve"}
              </button>
            </div>
          </footer>
        </section>
      </div>
    </div>
  );
}
