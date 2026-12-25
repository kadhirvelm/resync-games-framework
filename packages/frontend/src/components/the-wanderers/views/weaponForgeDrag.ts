import type { ActionButtonIndex } from "../logic/actionBindings";
import type { WeaponGemSocketIndex } from "../logic/weaponGems";

/** Active gem drag origin tracked synchronously across HTML5 drag events. */
export interface DraggingGemRef {
  socketIndex: WeaponGemSocketIndex;
  weaponId: string;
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
