"use client";
import {
  ArrowRight,
  Backpack,
  Ban,
  Gem,
  Sparkles,
  Swords,
  UserRound,
} from "lucide-react";
import {
  type ReactNode,
  type PointerEvent as ReactPointerEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { resolveAbilityIconUrl } from "../data/abilityVisualSet";
import {
  type ActionKeybindTuple,
  type ActionSlotOrder,
  DEFAULT_ACTION_KEYBINDS,
  DEFAULT_ACTION_SLOT_ORDER,
  getActionKeyLabelForContent,
} from "../logic/actionBindings";
import {
  BASIC_ATTACK_RANGE,
  type GameplayState,
  getEquippedAbilityInSlot,
  type HotbarSlotIndex,
} from "../logic/gameplayLoop";
import { compilePowerRecipe } from "../logic/powerLab/compiler";
import {
  type ExtendedStatusId,
  STATUS_CATALOG,
} from "../logic/statusReactions";
import type { GridPoint } from "../logic/wandererSimulation";
import {
  checkGemUnslotSafety,
  compileWeaponToAbility,
  computeAbilityStatBreakdowns,
  computeScaledCooldownSeconds,
  computeWeaponDefenseBonus,
  getWeaponArsenal,
  getWeaponElementalReactions,
  getWeaponGemById,
  type StatBreakdown,
  WEAPON_GEM_SOCKET_INDICES,
  type WeaponGemDefinition,
  type WeaponGemSocketIndex,
  type WeaponGemSockets,
  type WeaponInstance,
} from "../logic/weaponGems";
import {
  type Find,
  type LootAction,
  type Placement,
  takeGear,
} from "../logic/weaponGems/loot";
import sheet from "../TheWanderersExperience.module.scss";
import s from "./Journal.module.scss";
import { FacetedGemIcon, WeaponStageIllustration } from "./WeaponForgeModal";
import { formatBlockedDropLabel } from "./weaponForgeDrag";

const pages = [
  ["Character", "C", UserRound],
  ["Weapons", "V", Swords],
  ["Boosts", "U", Sparkles],
  ["Pack", "B", Backpack],
] as const;
export type Page = (typeof pages)[number][0];

/** Current target selection shared between the docked New Find card and the Weapons tab. */
export interface FindTarget {
  slot: HotbarSlotIndex;
  socket: WeaponGemSocketIndex;
  weaponId: string;
}

/** Optional drop target metadata allowing a staged gem to be dragged into the Pack. */
export interface PackDropTarget {
  action: LootAction;
  blocked?: string;
  highlight?: boolean;
  id: string;
  isHovered?: boolean;
  label: string;
}

/**
 * Unified sketchbook Journal modal hosting Character, Weapons, and Pack tabs,
 * with an optional docked left-hand New Find card displayed side by side.
 * @param props - Active page, tab change/close handlers, optional docked `sidePanel`, optional `packDrop`, and tab body
 * @returns Accessible modal dialog
 */
export function Journal({
  page,
  change,
  close,
  children,
  packDrop,
  sidePanel,
}: {
  page: Page;
  change: (page: Page) => void;
  close: () => void;
  children: ReactNode;
  packDrop?: PackDropTarget;
  sidePanel?: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const node = dialog.current;
    node?.showModal();
    node?.querySelector<HTMLButtonElement>('[aria-selected="true"]')?.focus();
    return () => node?.close();
  }, []);

  return (
    <dialog
      aria-label="Wanderer's journal"
      className={s.journal}
      data-with-find={Boolean(sidePanel)}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) close();
      }}
      ref={dialog}
    >
      <div
        className={s.layout}
        data-page={page}
        data-with-find={Boolean(sidePanel)}
      >
        {sidePanel ? <div className={s.sideDock}>{sidePanel}</div> : null}
        <div className={s.book}>
          <div
            aria-label="Journal pages"
            aria-orientation="vertical"
            className={s.tabs}
            role="tablist"
          >
            {pages.map(([label, key, Icon], i) => {
              const isPackDrop = label === "Pack" && Boolean(packDrop);
              return (
                <button
                  aria-controls="journal-panel"
                  aria-selected={page === label}
                  data-drop-blocked={
                    isPackDrop && packDrop?.blocked ? "true" : undefined
                  }
                  data-drop-hover={
                    isPackDrop && packDrop?.isHovered && !packDrop.blocked
                      ? "true"
                      : undefined
                  }
                  data-drop-ready={
                    isPackDrop && !packDrop?.blocked ? "true" : undefined
                  }
                  data-pack-highlight={
                    isPackDrop && packDrop?.highlight && !packDrop.blocked
                      ? "true"
                      : undefined
                  }
                  data-placement={isPackDrop ? packDrop?.id : undefined}
                  key={label}
                  onClick={() => change(label)}
                  onKeyDown={(e) => {
                    if (
                      ![
                        "ArrowDown",
                        "ArrowLeft",
                        "ArrowRight",
                        "ArrowUp",
                      ].includes(e.key)
                    ) {
                      return;
                    }
                    e.preventDefault();
                    const step =
                      e.key === "ArrowDown" || e.key === "ArrowRight" ? 1 : -1;
                    const next = (i + step + pages.length) % pages.length;
                    const tab = pages[next];
                    if (tab) {
                      change(tab[0]);
                      e.currentTarget.parentElement
                        ?.querySelectorAll("button")
                        [next]?.focus();
                    }
                  }}
                  role="tab"
                  tabIndex={page === label ? 0 : -1}
                  title={
                    isPackDrop
                      ? (packDrop?.blocked ?? "Drop gem here to store in Pack")
                      : undefined
                  }
                  type="button"
                >
                  <Icon size={16} />
                  <span>{label}</span>
                  <kbd>{key}</kbd>
                </button>
              );
            })}
          </div>
          {children}
        </div>
      </div>
    </dialog>
  );
}

/** Builds concise status stat chips (DoT, slow, duration, stacks) for a status gem. */
function buildStatusGemChips(gemDef: WeaponGemDefinition): string[] {
  const chips: string[] = [];
  if (gemDef.kind !== "status") return chips;
  const spec = STATUS_CATALOG[gemDef.key as ExtendedStatusId];
  if (!spec) return chips;
  if (spec.tickIntervalSeconds > 0 && spec.defaultMagnitude > 0) {
    chips.push(`${spec.defaultMagnitude} dmg / ${spec.tickIntervalSeconds}s`);
  } else if (spec.defaultMagnitude > 0 && spec.defaultMagnitude < 1) {
    chips.push(`${Math.round(spec.defaultMagnitude * 100)}% slow`);
  }
  if (spec.defaultDurationSeconds > 0) {
    chips.push(`${spec.defaultDurationSeconds}s`);
  }
  if (spec.maxStacks > 1) {
    chips.push(`Up to ${spec.maxStacks}×`);
  }
  return chips;
}

/**
 * Single draggable gem chip seated on a ground weapon drop. Hovering or focusing
 * reveals its tooltip; dragging onto any compatible weapon or Movement socket
 * on the right extracts and installs it directly.
 */
function DraggableDropGem({
  canDrag,
  dropGemPlacements,
  gem,
  gemIndex,
  lockedReason,
  onDragEnd,
  onDragStart,
  onDragTarget,
  onHover,
  onInstall,
}: {
  canDrag: boolean;
  dropGemPlacements: Placement[];
  gem: WeaponGemDefinition;
  gemIndex: WeaponGemSocketIndex;
  lockedReason?: string;
  onDragEnd: () => void;
  onDragStart: (gemIndex: WeaponGemSocketIndex) => void;
  onDragTarget: (id: string | null) => void;
  onHover: (gemIndex: WeaponGemSocketIndex | null) => void;
  onInstall: (
    gemIndex: WeaponGemSocketIndex,
    weaponId: string,
    socket: WeaponGemSocketIndex,
  ) => void;
}) {
  const ghost = useRef<HTMLDivElement>(null);
  const placementsRef = useRef<Placement[]>(dropGemPlacements);
  placementsRef.current = dropGemPlacements;
  const gesture = useRef<{
    moving: boolean;
    over?: string;
    pointer: number;
    x: number;
    y: number;
  } | null>(null);

  const reset = useCallback(() => {
    const g = gesture.current;
    if (!g) return;
    gesture.current = null;
    if (ghost.current) {
      ghost.current.hidden = true;
      ghost.current.dataset.blocked = "false";
    }
    onDragTarget(null);
    if (g.moving) onDragEnd();
  }, [onDragEnd, onDragTarget]);

  useEffect(() => {
    window.addEventListener("blur", reset);
    return () => window.removeEventListener("blur", reset);
  }, [reset]);

  const hit = (e: ReactPointerEvent) => {
    const element = document
      .elementFromPoint(e.clientX, e.clientY)
      ?.closest<HTMLElement>("[data-placement]");
    if (!element || !e.currentTarget.closest("dialog")?.contains(element)) {
      return undefined;
    }
    return placementsRef.current.find(
      (p) => p.id === element.dataset.placement,
    );
  };

  return (
    <>
      <button
        aria-label={
          canDrag
            ? `${gem.name}: ${gem.description}. Drag onto a weapon socket to install.`
            : `${gem.name}: ${lockedReason ?? gem.description}`
        }
        className={s.dropGemChip}
        data-draggable={canDrag ? "true" : "false"}
        onBlur={() => onHover(null)}
        onFocus={() => onHover(gemIndex)}
        onLostPointerCapture={reset}
        onMouseEnter={() => {
          if (!gesture.current?.moving) onHover(gemIndex);
        }}
        onMouseLeave={() => onHover(null)}
        onPointerCancel={reset}
        onPointerDown={(e) => {
          if (!canDrag || !e.isPrimary || e.button !== 0) return;
          e.preventDefault();
          e.currentTarget.setPointerCapture(e.pointerId);
          gesture.current = {
            moving: false,
            pointer: e.pointerId,
            x: e.clientX,
            y: e.clientY,
          };
        }}
        onPointerMove={(e) => {
          const g = gesture.current;
          const node = ghost.current;
          if (!g || g.pointer !== e.pointerId || !node) return;
          if (!g.moving && Math.hypot(e.clientX - g.x, e.clientY - g.y) < 6) {
            return;
          }
          if (!g.moving) {
            g.moving = true;
            onHover(null);
            onDragStart(gemIndex);
          }
          node.hidden = false;
          const x = Math.min(window.innerWidth - 106, Math.max(106, e.clientX));
          const y = e.clientY < 116 ? e.clientY + 24 : e.clientY - 78;
          node.style.transform = `translate3d(${x - 32}px,${y}px,0)`;
          const dest = hit(e);
          if (dest?.id !== g.over) {
            g.over = dest?.id;
            onDragTarget(g.over ?? null);
          }
          node.dataset.ready = String(Boolean(dest && !dest.blocked));
          node.dataset.blocked = String(Boolean(dest?.blocked));
          const caption = node.querySelector("span");
          if (caption) {
            if (!dest) {
              caption.textContent = "Drag to a weapon socket";
            } else if (dest.blocked) {
              caption.textContent = `Not allowed · ${formatBlockedDropLabel(dest.blocked)}`;
            } else if (dest.occupant) {
              caption.textContent = `Release · Swap ${dest.occupant}`;
            } else {
              caption.textContent = `Release · ${dest.label}`;
            }
          }
        }}
        onPointerUp={(e) => {
          const g = gesture.current;
          if (!g || g.pointer !== e.pointerId) return;
          const dest = g.moving ? hit(e) : undefined;
          reset();
          if (dest && !dest.blocked && dest.action.kind === "install") {
            onInstall(gemIndex, dest.action.weaponId, dest.action.socket);
          }
        }}
        type="button"
      >
        <FacetedGemIcon color={gem.color} cut={gem.cut} size={16} />
        <span>{gem.name}</span>
      </button>
      <div aria-hidden="true" className={s.ghost} hidden={true} ref={ghost}>
        <div className={s.ghostGem}>
          <FacetedGemIcon color={gem.color} cut={gem.cut} size={40} />
        </div>
        <Ban
          aria-hidden="true"
          className={s.ghostBlockedBadge}
          size={22}
          strokeWidth={2.75}
        />
        <span />
      </div>
    </>
  );
}

/**
 * Shows the exact 3 sockets actually seated on a ground weapon drop (not merged
 * carryover gems from the equipped weapon). Hovering or focusing any gem opens
 * a tooltip explaining what it does, and dragging any gem onto a socket on the
 * right extracts and installs it directly.
 * @param props - Ground weapon find, active drop-gem placements, and drag/install callbacks
 * @returns Interactive gem socket list for the drop card
 */
function DropSockets({
  dropGemPlacements,
  find,
  onDragTarget,
  onDropGemDragEnd,
  onDropGemDragStart,
  onInstallDropGem,
  weaponsOpen,
}: {
  dropGemPlacements: Placement[];
  find: Extract<Find, { kind: "weapon" }>;
  onDragTarget: (id: string | null) => void;
  onDropGemDragEnd?: () => void;
  onDropGemDragStart?: (gemIndex: WeaponGemSocketIndex) => void;
  onInstallDropGem?: (
    gemIndex: WeaponGemSocketIndex,
    weaponId: string,
    socket: WeaponGemSocketIndex,
  ) => void;
  weaponsOpen: boolean;
}) {
  const [hoveredIdx, setHoveredIdx] = useState<WeaponGemSocketIndex | null>(
    null,
  );
  const dropGemIds = find.gems ?? [];
  const sockets: WeaponGemSockets = [null, null, null];
  for (const i of WEAPON_GEM_SOCKET_INDICES) {
    const gemId = dropGemIds[i];
    if (gemId && getWeaponGemById(gemId)) {
      sockets[i] = { gemId, instanceId: `drop-gem-${i}` };
    }
  }
  const syntheticWeapon: WeaponInstance = {
    baseId: find.def.id,
    color: find.def.color,
    equippedSlot: null,
    family: find.def.family,
    instanceId: "drop-preview",
    name: find.def.name,
    sockets,
    weaponKey: find.def.weaponKey,
  };
  const hoveredSocket = hoveredIdx !== null ? sockets[hoveredIdx] : null;
  const hoveredGem = hoveredSocket
    ? getWeaponGemById(hoveredSocket.gemId)
    : undefined;
  const hoveredSafety =
    hoveredIdx !== null && hoveredGem
      ? checkGemUnslotSafety(syntheticWeapon, hoveredIdx)
      : undefined;
  const hoveredEffectChips = hoveredGem ? buildStatusGemChips(hoveredGem) : [];
  const hasAnyGem = sockets.some(Boolean);

  return (
    <div className={s.dropSocketsWrap}>
      {hoveredGem ? (
        <div className={s.dropGemTooltip} role="tooltip">
          <div className={s.dropGemTooltipHead}>
            <FacetedGemIcon
              color={hoveredGem.color}
              cut={hoveredGem.cut}
              size={20}
            />
            <div className={s.dropGemTooltipTitles}>
              <strong>{hoveredGem.name}</strong>
              <small>
                {hoveredGem.tagline} ·{" "}
                {hoveredGem.compatibleFamilies.join(" / ")}
              </small>
            </div>
          </div>
          <p className={s.dropGemTooltipDesc}>{hoveredGem.description}</p>
          {hoveredEffectChips.length > 0 ? (
            <div className={s.dropGemTooltipChips}>
              {hoveredEffectChips.map((chip) => (
                <span className={s.gemEffectChip} key={chip}>
                  {chip}
                </span>
              ))}
            </div>
          ) : null}
          <span
            className={s.dropGemTooltipHint}
            data-locked={
              hoveredSafety && !hoveredSafety.allowed ? "true" : undefined
            }
          >
            {hoveredSafety && !hoveredSafety.allowed
              ? hoveredSafety.reason
              : weaponsOpen
                ? "Drag onto a weapon socket to install"
                : "Switch to Weapons tab to drag"}
          </span>
        </div>
      ) : null}
      <span className={s.dropSocketsLabel}>
        {hasAnyGem
          ? "Gems on this drop · drag to socket"
          : "No gems on this drop"}
      </span>
      <div className={s.chips}>
        {WEAPON_GEM_SOCKET_INDICES.map((i) => {
          const socket = sockets[i];
          const gem = socket && getWeaponGemById(socket.gemId);
          if (!gem) {
            return (
              <span className={s.openGemChip} key={i}>
                <Gem size={13} />
                Open
              </span>
            );
          }
          const safety = checkGemUnslotSafety(syntheticWeapon, i);
          const canDrag = Boolean(
            weaponsOpen &&
              safety.allowed &&
              onDropGemDragStart &&
              onDropGemDragEnd &&
              onInstallDropGem,
          );
          return (
            <DraggableDropGem
              canDrag={canDrag}
              dropGemPlacements={dropGemPlacements}
              gem={gem}
              gemIndex={i}
              key={`${find.id}-${i}-${gem.id}`}
              lockedReason={safety.allowed ? undefined : safety.reason}
              onDragEnd={() => onDropGemDragEnd?.()}
              onDragStart={(idx) => onDropGemDragStart?.(idx)}
              onDragTarget={onDragTarget}
              onHover={setHoveredIdx}
              onInstall={(idx, weaponId, targetSocket) =>
                onInstallDropGem?.(idx, weaponId, targetSocket)
              }
            />
          );
        })}
      </div>
    </div>
  );
}

type CompareStatKey = "Cooldown" | "Damage" | "Defense" | "Mana" | "Reach";

/** Computes a directional tone for a stat change (`better`, `worse`, or `same`). */
function getDeltaTone(
  key: CompareStatKey,
  before: number | undefined,
  after: number | undefined,
): "better" | "same" | "worse" {
  if (before === undefined || after === undefined) return "same";
  const diff = Number((after - before).toFixed(2));
  if (diff === 0) return "same";
  const lowerIsBetter = key === "Mana" || key === "Cooldown";
  if (lowerIsBetter) {
    return diff < 0 ? "better" : "worse";
  }
  return diff > 0 ? "better" : "worse";
}

/**
 * Left-hand docked New Find card rendered side by side with the Weapon Forge.
 * Supports dragging the discovered item onto any pulsing socket or hotbar slot
 * on the right, while displaying a crisp before→after preview of what changes
 * on your character.
 * @param props - Live gameplay state, staged find, synced target, drag callbacks, and decision actions
 * @returns Docked draggable New Find card
 */
/**
 * Builds concise stat/effect chips for a weapon gem (status DoT/slow/duration/stacks
 * plus any elemental reactions unlocked on the previewed weapon).
 * @param find - Staged New Find item
 * @param reactions - Active elemental reactions on the previewed candidate weapon
 * @returns Ordered list of short effect pill labels
 */
function buildGemEffectChips(
  find: Extract<Find, { kind: "gem" }>,
  reactions: ReadonlyArray<{ label: string }>,
): string[] {
  const chips = buildStatusGemChips(find.def);
  for (const rx of reactions) {
    chips.push(`Reaction: ${rx.label}`);
  }
  return chips;
}

export function CompareFind({
  actionKeybinds = DEFAULT_ACTION_KEYBINDS,
  actionSlotOrder = DEFAULT_ACTION_SLOT_ORDER,
  dropGemPlacements = [],
  game,
  find,
  position,
  target,
  hasSelectedTarget,
  placements,
  onPreview,
  onDragTarget,
  onDropGemDragEnd,
  onDropGemDragStart,
  onInstallDropGem,
  packDrop,
  packOpen = false,
  showWeapons,
  weaponsOpen,
  accept,
  others,
  select,
}: {
  actionKeybinds?: ActionKeybindTuple;
  actionSlotOrder?: ActionSlotOrder;
  dropGemPlacements?: Placement[];
  game: GameplayState;
  find: Find;
  position: GridPoint;
  target: FindTarget;
  hasSelectedTarget: boolean;
  placements: Placement[];
  onPreview: (id: string) => void;
  onDragTarget: (id: string | null) => void;
  onDropGemDragEnd?: () => void;
  onDropGemDragStart?: (gemIndex: WeaponGemSocketIndex) => void;
  onInstallDropGem?: (
    gemIndex: WeaponGemSocketIndex,
    weaponId: string,
    socket: WeaponGemSocketIndex,
  ) => void;
  packDrop?: PackDropTarget;
  packOpen?: boolean;
  weaponsOpen: boolean;
  showWeapons: () => void;
  accept: (action: LootAction) => void;
  others: Find[];
  select: (id: string) => void;
}) {
  const { weapons } = getWeaponArsenal(game);
  const equippedWeapons = weapons.filter((w) => w.equippedSlot !== null);
  const weapon =
    equippedWeapons.find((w) => w.instanceId === target.weaponId) ??
    equippedWeapons[0];
  const bound = equippedWeapons.find((w) => w.equippedSlot === target.slot);

  let old = getEquippedAbilityInSlot(game, target.slot);
  if (find.kind === "gem" && weapon) {
    const active =
      weapon.equippedSlot === null
        ? undefined
        : getEquippedAbilityInSlot(game, weapon.equippedSlot);
    old = active ?? compileWeaponToAbility(weapon);
  }

  const resolvedWeaponId = weapon?.instanceId ?? target.weaponId;
  const action: LootAction =
    find.kind === "gem"
      ? { kind: "install", socket: target.socket, weaponId: resolvedWeaponId }
      : { kind: "equip", slot: target.slot };
  const preview = takeGear(game, position, find.id, action);
  const candidate = preview.ok ? preview.weapon : undefined;
  const after =
    find.kind === "ability"
      ? find.def
      : candidate && compileWeaponToAbility(candidate);

  const [hoveredCompareKey, setHoveredCompareKey] =
    useState<CompareStatKey | null>(null);

  const beforeStats =
    old?.powerRecipe && compilePowerRecipe(old.powerRecipe, game);
  const afterStats =
    after?.powerRecipe && compilePowerRecipe(after.powerRecipe, game);
  const afterSummary = after
    ? computeAbilityStatBreakdowns(
        after,
        game,
        find.kind === "weapon" ? (candidate ?? find.def) : undefined,
      )
    : undefined;
  const punch = old?.id === "default-punch";
  const beforeDamage =
    beforeStats !== undefined
      ? Math.max(1, Math.round(beforeStats.modifiedDamage)) *
        Math.max(1, Math.round(beforeStats.shotCount || 1))
      : punch
        ? game.stats.attackDamage
        : undefined;
  const afterDamage = afterSummary?.effectiveDamage;
  const beforeCooldown =
    old !== undefined
      ? computeScaledCooldownSeconds(old.cooldownSeconds, game.stats)
      : undefined;
  const afterCooldown =
    after !== undefined
      ? computeScaledCooldownSeconds(after.cooldownSeconds, game.stats)
      : undefined;
  const beforeDefense = bound
    ? computeWeaponDefenseBonus(bound, game.stats).effectiveDefense
    : undefined;
  const afterDefense =
    find.kind === "weapon"
      ? computeWeaponDefenseBonus(candidate ?? find.def, game.stats)
          .effectiveDefense
      : undefined;

  const comparison: Array<{
    after: number | undefined;
    before: number | undefined;
    breakdown?: StatBreakdown;
    key: CompareStatKey;
    prefix?: string;
    unit: string;
  }> = [
    {
      after: afterDamage,
      before: beforeDamage,
      breakdown: afterSummary?.breakdowns.primary,
      key: "Damage",
      unit: "",
    },
    ...(find.kind === "weapon"
      ? [
          {
            after: afterDefense,
            before: beforeDefense,
            breakdown: afterSummary?.breakdowns.defense,
            key: "Defense" as const,
            prefix: "+",
            unit: " DEF",
          },
        ]
      : []),
    {
      after: afterCooldown,
      before: beforeCooldown,
      breakdown: afterSummary?.breakdowns.cooldown,
      key: "Cooldown",
      unit: "s",
    },
    {
      after: after?.manaCost,
      before: old?.manaCost,
      breakdown: afterSummary?.breakdowns.mana,
      key: "Mana",
      unit: " MP",
    },
    {
      after: afterStats?.effectiveRange,
      before:
        beforeStats?.effectiveRange ?? (punch ? BASIC_ATTACK_RANGE : undefined),
      breakdown: afterSummary?.breakdowns.range,
      key: "Reach",
      unit: "m",
    },
  ];
  const changedStats = comparison.filter(
    (row) => getDeltaTone(row.key, row.before, row.after) !== "same",
  );
  const hoveredCompareBreakdown = hoveredCompareKey
    ? comparison.find((row) => row.key === hoveredCompareKey)?.breakdown
    : undefined;

  const reactions = candidate ? getWeaponElementalReactions(candidate) : [];
  const { def } = find;

  const targetSummary =
    find.kind === "gem"
      ? `${weapon?.name ?? "Weapon"} · Socket ${target.socket + 1}`
      : `${getActionKeyLabelForContent(actionSlotOrder, actionKeybinds, target.slot)} Slot`;

  let icon: ReactNode;
  if (find.kind === "gem") {
    icon = (
      <FacetedGemIcon color={find.def.color} cut={find.def.cut} size={76} />
    );
  } else if (find.kind === "weapon") {
    icon = (
      <WeaponStageIllustration
        color={find.def.color}
        family={find.def.family}
        weaponKey={find.def.weaponKey}
      />
    );
  } else {
    const abilityIconUrl = resolveAbilityIconUrl(find.def);
    if (abilityIconUrl) {
      icon = (
        // biome-ignore lint/performance/noImgElement: static hand-drawn ability icon under public/the-wanderers/abilities/
        <img
          alt=""
          aria-hidden="true"
          draggable={false}
          height={76}
          src={abilityIconUrl}
          style={{ objectFit: "contain" }}
          width={76}
        />
      );
    } else {
      icon = <Sparkles color={find.def.color} size={64} />;
    }
  }

  let metaLabel = "Ability";
  if (find.kind === "gem") {
    metaLabel =
      find.def.compatibleFamilies.length === 3
        ? "Gem"
        : `${find.def.compatibleFamilies.join(" / ")} gem`;
  } else if (find.kind === "weapon") {
    metaLabel = `${find.def.family} weapon`;
  }

  const isGem = find.kind === "gem";
  const gemEffectChips = isGem ? buildGemEffectChips(find, reactions) : [];
  const allPlacementsBlocked =
    isGem && placements.every((placement) => Boolean(placement.blocked));
  const canDragPiece = weaponsOpen || (packOpen && isGem && Boolean(packDrop));
  const showFindBody = !isGem || others.length > 1;

  return (
    <aside
      aria-label="New find"
      className={s.findCard}
      data-gem-only={isGem ? "true" : undefined}
      data-has-body={showFindBody ? "true" : "false"}
    >
      <section className={s.findHero}>
        <span className={sheet.inspectLevelPill}>{metaLabel}</span>
        <h2 className={s.findName}>{def.name}</h2>

        {canDragPiece ? (
          <DragPiece
            accept={accept}
            highlight={onDragTarget}
            key={find.id}
            name={def.name}
            packDrop={isGem ? packDrop : undefined}
            placements={placements}
            preview={onPreview}
          >
            {icon}
          </DragPiece>
        ) : (
          <button onClick={showWeapons} type="button">
            Back to Weapons →
          </button>
        )}
        <p className={s.findDesc}>{def.description}</p>

        {isGem && packDrop ? (
          <div
            className={s.packCallout}
            data-blocked={packDrop.blocked ? "true" : undefined}
            data-urgent={
              allPlacementsBlocked && !packDrop.blocked ? "true" : undefined
            }
          >
            <Backpack aria-hidden="true" size={13} />
            <span>
              {packDrop.blocked
                ? packDrop.blocked
                : allPlacementsBlocked
                  ? "Can’t equip · Drag to Pack to store"
                  : "Or drag to Pack to store"}
            </span>
          </div>
        ) : null}

        {gemEffectChips.length > 0 ? (
          <div className={s.gemEffectRow}>
            {gemEffectChips.map((chip) => (
              <span className={s.gemEffectChip} key={chip}>
                {chip}
              </span>
            ))}
          </div>
        ) : null}

        {find.kind === "weapon" ? (
          <DropSockets
            dropGemPlacements={dropGemPlacements}
            find={find}
            onDragTarget={onDragTarget}
            onDropGemDragEnd={onDropGemDragEnd}
            onDropGemDragStart={onDropGemDragStart}
            onInstallDropGem={onInstallDropGem}
            weaponsOpen={weaponsOpen}
          />
        ) : null}
      </section>

      {showFindBody ? (
        <div className={s.findBody}>
          {!isGem ? (
            <>
              {/* Crisp "What happens" preview */}
              <div aria-live="polite" className={s.summary}>
                <div className={s.summaryHeader}>
                  <span>{targetSummary}</span>
                </div>

                <div className={s.changeHeadline}>
                  <span className={s.beforeName}>
                    {old ? old.name : "Empty slot"}
                  </span>
                  {after ? (
                    <strong className={s.afterName}>
                      <ArrowRight aria-hidden="true" size={14} />
                      {after.name}
                    </strong>
                  ) : null}
                </div>

                {after ? (
                  <div className={s.statsWrap}>
                    {hoveredCompareBreakdown ? (
                      <div className={s.statTooltip} role="tooltip">
                        <div className={s.statTooltipTitle}>
                          {hoveredCompareBreakdown.title}
                        </div>
                        <div className={s.statTooltipRows}>
                          {hoveredCompareBreakdown.rows.map((row) => (
                            <div
                              className={s.statTooltipRow}
                              data-tone={row.tone}
                              key={row.label}
                            >
                              <span>{row.label}</span>
                              <strong>{row.value}</strong>
                            </div>
                          ))}
                        </div>
                        <div className={s.statTooltipTotal}>
                          <span>{hoveredCompareBreakdown.totalLabel}</span>
                          <strong>{hoveredCompareBreakdown.totalValue}</strong>
                        </div>
                      </div>
                    ) : null}
                    <div className={s.stats}>
                      {changedStats.map(
                        ({
                          after: value,
                          before,
                          breakdown,
                          key,
                          prefix,
                          unit,
                        }) => {
                          const tone = getDeltaTone(key, before, value);
                          const pfx = prefix ?? "";
                          return (
                            <button
                              className={s.statCell}
                              data-active={
                                hoveredCompareKey === key ? "true" : undefined
                              }
                              data-interactive={breakdown ? "true" : undefined}
                              data-tone={tone}
                              key={key}
                              onBlur={() =>
                                setHoveredCompareKey((cur) =>
                                  cur === key ? null : cur,
                                )
                              }
                              onFocus={() => {
                                if (breakdown) setHoveredCompareKey(key);
                              }}
                              onMouseEnter={() => {
                                if (breakdown) setHoveredCompareKey(key);
                              }}
                              onMouseLeave={() =>
                                setHoveredCompareKey((cur) =>
                                  cur === key ? null : cur,
                                )
                              }
                              type="button"
                            >
                              {key}
                              <strong>
                                {before !== undefined
                                  ? `${pfx}${Number(before.toFixed(2))}${unit} → `
                                  : ""}
                                {value === undefined
                                  ? "—"
                                  : `${pfx}${Number(value.toFixed(2))}${unit}`}
                              </strong>
                            </button>
                          );
                        },
                      )}
                    </div>
                  </div>
                ) : null}

                {reactions.map((r) => (
                  <div className={s.reactionPill} key={r.id}>
                    <Sparkles aria-hidden="true" size={13} />
                    <span>
                      {r.label}: {r.effectSummary}
                    </span>
                  </div>
                ))}

                {!preview.ok ? (
                  <strong className={s.error}>{preview.message}</strong>
                ) : null}
              </div>

              {hasSelectedTarget ? (
                <div className={s.actions}>
                  <button
                    className={s.primaryAction}
                    disabled={!preview.ok}
                    onClick={() => accept(action)}
                    type="button"
                  >
                    Equip
                  </button>
                </div>
              ) : null}
            </>
          ) : null}

          {others.length > 1 ? (
            <div className={s.near}>
              <span>Also here:</span>
              {others
                .filter((o) => o.id !== find.id)
                .map((o) => (
                  <button key={o.id} onClick={() => select(o.id)} type="button">
                    {o.def.name}
                  </button>
                ))}
            </div>
          ) : null}
        </div>
      ) : null}
    </aside>
  );
}

/** Carry a small copy above the dialog. Only a deliberate release over a live target commits. */
function DragPiece({
  children,
  packDrop,
  placements,
  preview,
  highlight,
  accept,
  name,
}: {
  children: ReactNode;
  packDrop?: PackDropTarget;
  placements: Placement[];
  preview: (id: string) => void;
  highlight: (id: string | null) => void;
  accept: (action: LootAction) => void;
  name: string;
}) {
  const ghost = useRef<HTMLDivElement>(null);
  const gesture = useRef<{
    pointer: number;
    x: number;
    y: number;
    moving: boolean;
    over?: string;
  } | null>(null);
  /** Clear capture visuals on a miss, cancellation or focus loss. */
  const reset = useCallback(() => {
    if (!gesture.current) return;
    gesture.current = null;
    if (ghost.current) {
      ghost.current.hidden = true;
      ghost.current.dataset.blocked = "false";
    }
    highlight(null);
  }, [highlight]);
  useEffect(() => {
    window.addEventListener("blur", reset);
    return () => window.removeEventListener("blur", reset);
  }, [reset]);
  /** Hit test the exact underlying socket or Pack drop zone rather than the last hovered destination. */
  const hit = (
    e: ReactPointerEvent,
  ):
    | {
        action: LootAction;
        blocked?: string;
        id: string;
        isPack?: boolean;
        label: string;
      }
    | undefined => {
    const element = document
      .elementFromPoint(e.clientX, e.clientY)
      ?.closest<HTMLElement>("[data-placement]");
    if (!element || !e.currentTarget.closest("dialog")?.contains(element))
      return;
    const pid = element.dataset.placement;
    if (packDrop && pid === packDrop.id) {
      return { ...packDrop, isPack: true };
    }
    return placements.find((p) => p.id === pid);
  };
  return (
    <>
      <section
        aria-label={`Drag ${name}`}
        className={s.piece}
        onLostPointerCapture={reset}
        onPointerCancel={reset}
        onPointerDown={(e) => {
          if (!e.isPrimary || e.button !== 0) return;
          e.preventDefault();
          e.currentTarget.setPointerCapture(e.pointerId);
          gesture.current = {
            moving: false,
            pointer: e.pointerId,
            x: e.clientX,
            y: e.clientY,
          };
        }}
        onPointerMove={(e) => {
          const g = gesture.current;
          const node = ghost.current;
          if (!g || g.pointer !== e.pointerId || !node) return;
          if (!g.moving && Math.hypot(e.clientX - g.x, e.clientY - g.y) < 6)
            return;
          g.moving = true;
          node.hidden = false;
          const x = Math.min(window.innerWidth - 106, Math.max(106, e.clientX));
          const y = e.clientY < 116 ? e.clientY + 24 : e.clientY - 78;
          node.style.transform = `translate3d(${x - 32}px,${y}px,0)`;
          const dest = hit(e);
          if (dest?.id !== g.over) {
            g.over = dest?.id;
            highlight(g.over ?? null);
            if (dest && !dest.isPack) preview(dest.id);
          }
          node.dataset.ready = String(!!dest && !dest.blocked);
          node.dataset.blocked = String(Boolean(dest?.blocked));
          const caption = node.querySelector("span");
          if (caption) {
            if (!dest) {
              caption.textContent = packDrop
                ? "Drag to socket or Pack"
                : "Move to a slot";
            } else if (dest.blocked) {
              caption.textContent = dest.isPack
                ? dest.blocked
                : `Not allowed · ${formatBlockedDropLabel(dest.blocked)}`;
            } else {
              caption.textContent = `Release · ${dest.label}`;
            }
          }
        }}
        onPointerUp={(e) => {
          const g = gesture.current;
          if (!g || g.pointer !== e.pointerId) return;
          const dest = g.moving ? hit(e) : undefined;
          reset();
          if (dest && !dest.blocked) accept(dest.action);
        }}
      >
        <div className={s.sun}>{children}</div>
      </section>
      <div aria-hidden="true" className={s.ghost} hidden={true} ref={ghost}>
        {children}
        <Ban
          aria-hidden="true"
          className={s.ghostBlockedBadge}
          size={22}
          strokeWidth={2.75}
        />
        <span />
      </div>
    </>
  );
}
