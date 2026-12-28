import type { ActionButtonIndex } from "../logic/actionBindings";
import type { GameplayState } from "../logic/gameplayTypes";
import {
  checkGemCompatibilityForWeapon,
  checkGemUnslotSafety,
  findFirstEmptySocket,
  getMovementGemSockets,
  getWeaponArsenal,
  getWeaponGemById,
  MOVEMENT_WEAPON_TARGET_ID,
  type WeaponGemSocketIndex,
} from "../logic/weaponGems";

/** Active gem drag origin tracked synchronously across HTML5 drag events. */
export interface DraggingGemRef {
  socketIndex: WeaponGemSocketIndex;
  weaponId: string;
}

/** Validation outcome for dragging a socketed gem onto a target socket or card. */
export interface GemMoveTargetCheck {
  allowed: boolean;
  isSelf?: boolean;
  reason?: string;
}

const GEM_PREFIX = "gem:";
const BUTTON_PREFIX = "slot:";

/**
 * Serializes a gem drag origin for `DataTransfer.setData("text/plain", ...)`.
 * @param weaponId - Owning weapon instance ID (or movement target sentinel)
 * @param socketIndex - Source socket index (`0`..`2`)
 * @returns Encoded drag payload string
 */
export function encodeGemDragPayload(
  weaponId: string,
  socketIndex: WeaponGemSocketIndex,
): string {
  return `${GEM_PREFIX}${weaponId}:${socketIndex}`;
}

/**
 * Parses a gem drag payload from `DataTransfer.getData("text/plain")`.
 * @param raw - Raw string from `DataTransfer`
 * @returns Parsed gem origin or `null` if invalid
 */
export function parseGemDragPayload(raw: string): DraggingGemRef | null {
  if (!raw.startsWith(GEM_PREFIX)) return null;
  const body = raw.slice(GEM_PREFIX.length);
  const sep = body.lastIndexOf(":");
  if (sep <= 0) return null;
  const weaponId = body.slice(0, sep);
  const socketNum = Number(body.slice(sep + 1));
  if (socketNum !== 0 && socketNum !== 1 && socketNum !== 2) return null;
  return { socketIndex: socketNum, weaponId };
}

/**
 * Serializes a hotbar action-button drag origin for `DataTransfer`.
 * @param buttonIndex - Source action button index (`0`..`4`)
 * @returns Encoded drag payload string
 */
export function encodeButtonDragPayload(
  buttonIndex: ActionButtonIndex,
): string {
  return `${BUTTON_PREFIX}${buttonIndex}`;
}

/**
 * Parses a hotbar action-button drag payload from `DataTransfer`.
 * Accepts both the prefixed `slot:<idx>` format and plain numeric strings.
 * @param raw - Raw string from `DataTransfer`
 * @returns Parsed `ActionButtonIndex` or `null` if invalid
 */
export function parseButtonDragPayload(raw: string): ActionButtonIndex | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const body = trimmed.startsWith(BUTTON_PREFIX)
    ? trimmed.slice(BUTTON_PREFIX.length)
    : trimmed;
  if (!/^[0-4]$/.test(body)) return null;
  return Number(body) as ActionButtonIndex;
}

/**
 * Determines whether a dragged gem can be dropped onto a specific socket
 * (same-weapon reorder or cross-weapon move/swap, while keeping movement
 * sockets isolated from weapon sockets).
 * @param source - Active dragged gem origin
 * @param targetWeaponId - Destination weapon ID (or movement sentinel)
 * @param targetSocketIndex - Destination socket index
 * @param movementTargetId - Sentinel ID for the movement ability's sockets
 * @returns `true` when the socket is a valid drop target
 */
export function canDropGemOnSocket(
  source: DraggingGemRef | null,
  targetWeaponId: string,
  targetSocketIndex: WeaponGemSocketIndex,
  movementTargetId: string,
): boolean {
  if (!source) return false;
  if (
    source.weaponId === targetWeaponId &&
    source.socketIndex === targetSocketIndex
  ) {
    return false;
  }
  const sourceIsMovement = source.weaponId === movementTargetId;
  const targetIsMovement = targetWeaponId === movementTargetId;
  return sourceIsMovement === targetIsMovement;
}

/**
 * Formats a blocked-drop reason into a concise single-line caption for floating
 * drag ghosts without truncating essential compatibility details.
 * @param reason - Raw rejection message from compatibility checks
 * @returns Short human-readable label (e.g. `"Melee only"` or `"Doesn’t fit"`)
 */
export function formatBlockedDropLabel(reason?: string): string {
  const trimmed = reason?.trim();
  if (!trimmed) return "Not allowed";
  if (trimmed.length <= 36) return trimmed;
  const firstSentence = trimmed.split(/[.!?]/)[0]?.trim() ?? trimmed;
  if (firstSentence.length <= 36) return firstSentence;
  return `${firstSentence.slice(0, 33).trimEnd()}…`;
}

/**
 * Evaluates whether a dragged socketed gem can be moved or swapped into a
 * specific weapon or movement socket, returning a clear rejection reason when
 * blocked so the UI can show a "not allowed" indicator.
 * @param gameplay - Current gameplay state containing arsenal and movement sockets
 * @param source - Active dragged gem origin
 * @param targetWeaponId - Destination weapon instance ID or `MOVEMENT_WEAPON_TARGET_ID`
 * @param targetSocketIndex - Destination socket index (`0`..`2`)
 * @returns `{ allowed, isSelf?, reason? }`
 */
export function evaluateGemMoveTarget(
  gameplay: GameplayState,
  source: DraggingGemRef | null,
  targetWeaponId: string,
  targetSocketIndex: WeaponGemSocketIndex,
): GemMoveTargetCheck {
  if (!source) return { allowed: false };
  if (
    source.weaponId === targetWeaponId &&
    source.socketIndex === targetSocketIndex
  ) {
    return { allowed: false, isSelf: true };
  }

  const sourceIsMovement = source.weaponId === MOVEMENT_WEAPON_TARGET_ID;
  const targetIsMovement = targetWeaponId === MOVEMENT_WEAPON_TARGET_ID;
  if (sourceIsMovement && !targetIsMovement) {
    return {
      allowed: false,
      reason: "Movement gems can only stay on your movement slot.",
    };
  }
  if (!sourceIsMovement && targetIsMovement) {
    return {
      allowed: false,
      reason: "Weapon gems cannot be placed in movement sockets.",
    };
  }

  // Same-movement or same-weapon reorder is always allowed when a gem exists at source.
  if (sourceIsMovement && targetIsMovement) {
    const sockets = getMovementGemSockets(gameplay);
    if (!sockets[source.socketIndex]) {
      return { allowed: false, reason: "No gem in that socket." };
    }
    return { allowed: true };
  }

  const arsenal = getWeaponArsenal(gameplay);
  const fromWeapon = arsenal.weapons.find(
    (w) => w.instanceId === source.weaponId,
  );
  const toWeapon = arsenal.weapons.find((w) => w.instanceId === targetWeaponId);
  if (!fromWeapon || !toWeapon) {
    return { allowed: false, reason: "Weapon not found." };
  }

  const movingGem = fromWeapon.sockets[source.socketIndex];
  const movingDef = movingGem ? getWeaponGemById(movingGem.gemId) : undefined;
  if (!movingGem || !movingDef) {
    return { allowed: false, reason: "No gem in that socket." };
  }

  if (source.weaponId === targetWeaponId) {
    return { allowed: true };
  }

  const unslotCheck = checkGemUnslotSafety(fromWeapon, source.socketIndex);
  if (!unslotCheck.allowed) {
    return { allowed: false, reason: unslotCheck.reason };
  }

  const destCompat = checkGemCompatibilityForWeapon(
    toWeapon,
    movingDef,
    targetSocketIndex,
  );
  if (!destCompat.allowed) {
    return { allowed: false, reason: destCompat.reason };
  }

  const displacedGem = toWeapon.sockets[targetSocketIndex];
  if (displacedGem) {
    const destUnslot = checkGemUnslotSafety(toWeapon, targetSocketIndex);
    if (!destUnslot.allowed) {
      return { allowed: false, reason: destUnslot.reason };
    }
    const displacedDef = getWeaponGemById(displacedGem.gemId);
    if (!displacedDef) {
      return { allowed: false, reason: "Cannot swap unknown gem." };
    }
    const reverseCompat = checkGemCompatibilityForWeapon(
      fromWeapon,
      displacedDef,
      source.socketIndex,
    );
    if (!reverseCompat.allowed) {
      return { allowed: false, reason: reverseCompat.reason };
    }
  }

  return { allowed: true };
}

/**
 * Evaluates whether a dragged socketed gem can be dropped onto a weapon card
 * as a whole (auto-placing into its first open socket).
 * @param gameplay - Current gameplay state containing arsenal and movement sockets
 * @param source - Active dragged gem origin
 * @param targetWeaponId - Destination weapon instance ID
 * @returns `{ allowed, isSelf?, reason? }`
 */
export function evaluateGemCardMoveTarget(
  gameplay: GameplayState,
  source: DraggingGemRef | null,
  targetWeaponId: string,
): GemMoveTargetCheck {
  if (!source) return { allowed: false };
  if (source.weaponId === targetWeaponId) {
    return { allowed: false, isSelf: true };
  }
  if (source.weaponId === MOVEMENT_WEAPON_TARGET_ID) {
    return {
      allowed: false,
      reason: "Movement gems can only stay on your movement slot.",
    };
  }
  if (targetWeaponId === MOVEMENT_WEAPON_TARGET_ID) {
    return {
      allowed: false,
      reason: "Weapon gems cannot be placed in movement sockets.",
    };
  }
  const arsenal = getWeaponArsenal(gameplay);
  const fromWeapon = arsenal.weapons.find(
    (w) => w.instanceId === source.weaponId,
  );
  const toWeapon = arsenal.weapons.find((w) => w.instanceId === targetWeaponId);
  if (!fromWeapon || !toWeapon) {
    return { allowed: false, reason: "Weapon not found." };
  }
  const openIdx = findFirstEmptySocket(toWeapon);
  if (openIdx === null) {
    return {
      allowed: false,
      reason: `${toWeapon.name} has no open gem sockets.`,
    };
  }
  return evaluateGemMoveTarget(gameplay, source, targetWeaponId, openIdx);
}

/**
 * Returns `true` only when a `dragleave` event actually exits `currentTarget`
 * rather than moving into one of its descendant elements.
 * @param currentTarget - Element owning the `onDragLeave` handler
 * @param relatedTarget - Event's `relatedTarget` (newly entered node)
 * @returns `true` when the pointer truly left `currentTarget`
 */
export function isDragLeavingCurrentTarget(
  currentTarget: EventTarget & Node,
  relatedTarget: EventTarget | null,
): boolean {
  if (!relatedTarget) return true;
  if (typeof Node !== "undefined" && relatedTarget instanceof Node) {
    return !currentTarget.contains(relatedTarget);
  }
  return true;
}
