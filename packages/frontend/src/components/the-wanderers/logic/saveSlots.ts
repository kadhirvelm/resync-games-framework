import {
  WANDERERS_PROGRESSION_SCHEMA_VERSION,
  type WanderersProgressionRecord,
} from "@resync-game-framework/api";
import { createEmptyBackpack } from "./inventory/runtime";
import type { BackpackState } from "./inventory/types";
import type { WeaponArsenalState } from "./weaponGems/types";

/** Stable identifiers for the 3 local save slots in The Wanderers. */
export const WANDERERS_SAVE_SLOT_IDS = ["slot-1", "slot-2", "slot-3"] as const;

/** Identifier for one of the local save slots. */
export type WanderersSaveSlotId = (typeof WANDERERS_SAVE_SLOT_IDS)[number];

/** localStorage key holding the map of all saved slot records. */
export const WANDERERS_SAVE_SLOTS_STORAGE_KEY = "the-wanderers:save-slots:v1";

/** localStorage key remembering the active slot to auto-resume on refresh. */
export const WANDERERS_ACTIVE_SAVE_SLOT_STORAGE_KEY =
  "the-wanderers:active-save-slot:v1";

/** Default capacity for a player's Pack container. */
export const SAVE_SLOT_PACK_CAPACITY = 12;

/** Default capacity for Haven Town's storage vault. */
export const SAVE_SLOT_STASH_CAPACITY = 24;

/** Default Haven Town spawn coordinates for brand-new save slots. */
const DEFAULT_HOME_SPAWN = { x: 0, y: -2 } as const;

/** Minimal synchronous storage surface compatible with `window.localStorage`. */
export type SaveSlotStorage = Pick<
  Storage,
  "getItem" | "removeItem" | "setItem"
>;

/** Full persisted state for one isolated Wanderers save slot. */
export interface WanderersSaveSlot {
  backpack: BackpackState;
  createdAt: string;
  homeStash: BackpackState;
  progression: WanderersProgressionRecord;
  regionName: string;
  slotId: WanderersSaveSlotId;
  updatedAt: string;
  weaponArsenal: WeaponArsenalState | null;
}

/** Lightweight card summary derived from a populated save slot. */
export interface WanderersSaveSlotSummary {
  affinityPath: "ember" | "frost" | "verdant" | null;
  coins: number;
  currentZone: "home" | "wilds";
  evolutionFormId: string | null;
  level: number;
  packItemCount: number;
  regionName: string;
  runsCompleted: number;
  slotId: WanderersSaveSlotId;
  slotNumber: number;
  stashItemCount: number;
  updatedAt: string;
}

/** Envelope stored under `WANDERERS_SAVE_SLOTS_STORAGE_KEY`. */
interface SaveSlotsEnvelope {
  schemaVersion: 1;
  slots: Partial<Record<WanderersSaveSlotId, WanderersSaveSlot>>;
}

function getBrowserStorage(override?: SaveSlotStorage): SaveSlotStorage | null {
  if (override) return override;
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage ?? null;
  } catch {
    return null;
  }
}

/**
 * Type guard verifying a raw string matches one of the valid save slot IDs.
 * @param value - Candidate value
 * @returns Whether `value` is a `WanderersSaveSlotId`
 */
export function isWanderersSaveSlotId(
  value: unknown,
): value is WanderersSaveSlotId {
  return (
    typeof value === "string" &&
    (WANDERERS_SAVE_SLOT_IDS as readonly string[]).includes(value)
  );
}

/**
 * Converts a slot ID (`"slot-1".."slot-3"`) to its 1-based display number.
 * @param slotId - Save slot identifier
 * @returns `1`, `2`, or `3`
 */
export function getSaveSlotNumber(slotId: WanderersSaveSlotId): number {
  return WANDERERS_SAVE_SLOT_IDS.indexOf(slotId) + 1;
}

function countContainerItems(container: BackpackState | undefined): number {
  if (!container || !Array.isArray(container.slots)) return 0;
  let total = 0;
  for (const stack of container.slots) {
    if (stack && typeof stack.quantity === "number" && stack.quantity > 0) {
      total += stack.quantity;
    }
  }
  return total;
}

/**
 * Reads the total coin balance from a progression wallet (supports `coins` and `gold` keys).
 * @param wallet - Meta wallet record
 * @returns Non-negative coin balance
 */
function readWalletCoins(wallet: Record<string, number> | undefined): number {
  if (!wallet) return 0;
  const coins = typeof wallet.coins === "number" ? wallet.coins : 0;
  return Math.max(0, Math.floor(coins));
}

/**
 * Creates a brand-new blank `WanderersProgressionRecord` starting in Haven Town.
 * @param playerId - Browser/player identifier
 * @param nowIso - ISO timestamp string
 * @returns Fresh progression record
 */
export function createFreshProgressionRecord(
  playerId: string,
  nowIso: string = new Date().toISOString(),
): WanderersProgressionRecord {
  return {
    activeRunSnapshot: null,
    currentZone: "home",
    highestLevelReached: 1,
    metaFlags: {},
    metaWallet: {},
    playerId,
    playerX: DEFAULT_HOME_SPAWN.x,
    playerY: DEFAULT_HOME_SPAWN.y,
    runsCompleted: 0,
    runsStarted: 0,
    schemaVersion: WANDERERS_PROGRESSION_SCHEMA_VERSION,
    totalBossesDefeated: 0,
    totalEnemiesDefeated: 0,
    updatedAt: nowIso,
  };
}

/**
 * Builds a brand-new isolated save slot record ready for immediate play.
 * @param slotId - Target slot identifier
 * @param playerId - Player identifier attached to the slot's progression record
 * @param nowIso - Optional ISO timestamp (defaults to now)
 * @returns Fresh `WanderersSaveSlot`
 */
export function createFreshSaveSlot(
  slotId: WanderersSaveSlotId,
  playerId: string,
  nowIso: string = new Date().toISOString(),
): WanderersSaveSlot {
  return {
    backpack: createEmptyBackpack(SAVE_SLOT_PACK_CAPACITY),
    createdAt: nowIso,
    homeStash: createEmptyBackpack(SAVE_SLOT_STASH_CAPACITY),
    progression: createFreshProgressionRecord(playerId, nowIso),
    regionName: "Haven Town Square",
    slotId,
    updatedAt: nowIso,
    weaponArsenal: null,
  };
}

function readEnvelope(storage?: SaveSlotStorage): SaveSlotsEnvelope {
  const store = getBrowserStorage(storage);
  if (!store) return { schemaVersion: 1, slots: {} };
  try {
    const raw = store.getItem(WANDERERS_SAVE_SLOTS_STORAGE_KEY);
    if (!raw) return { schemaVersion: 1, slots: {} };
    const parsed = JSON.parse(raw) as Partial<SaveSlotsEnvelope>;
    if (
      !parsed ||
      typeof parsed !== "object" ||
      typeof parsed.slots !== "object" ||
      parsed.slots === null
    ) {
      return { schemaVersion: 1, slots: {} };
    }
    const cleanSlots: Partial<Record<WanderersSaveSlotId, WanderersSaveSlot>> =
      {};
    for (const slotId of WANDERERS_SAVE_SLOT_IDS) {
      const candidate = parsed.slots[slotId];
      if (!candidate || typeof candidate !== "object") continue;
      if (!candidate.progression || typeof candidate.progression !== "object")
        continue;
      cleanSlots[slotId] = {
        ...candidate,
        backpack:
          candidate.backpack && Array.isArray(candidate.backpack.slots)
            ? candidate.backpack
            : createEmptyBackpack(SAVE_SLOT_PACK_CAPACITY),
        homeStash:
          candidate.homeStash && Array.isArray(candidate.homeStash.slots)
            ? candidate.homeStash
            : createEmptyBackpack(SAVE_SLOT_STASH_CAPACITY),
        regionName:
          typeof candidate.regionName === "string" &&
          candidate.regionName.trim()
            ? candidate.regionName
            : candidate.progression.currentZone === "wilds"
              ? "Tower Ascension"
              : "Haven Town Square",
        slotId,
        weaponArsenal: candidate.weaponArsenal ?? null,
      };
    }
    return { schemaVersion: 1, slots: cleanSlots };
  } catch {
    return { schemaVersion: 1, slots: {} };
  }
}

function writeEnvelope(
  envelope: SaveSlotsEnvelope,
  storage?: SaveSlotStorage,
): void {
  const store = getBrowserStorage(storage);
  if (!store) return;
  try {
    store.setItem(WANDERERS_SAVE_SLOTS_STORAGE_KEY, JSON.stringify(envelope));
  } catch {
    // Ignore quota or privacy mode errors.
  }
}

/**
 * Checks whether the storage envelope already has been initialized/populated.
 * @param storage - Optional storage implementation
 * @returns `true` if `WANDERERS_SAVE_SLOTS_STORAGE_KEY` exists in storage
 */
export function hasSaveSlotsStore(storage?: SaveSlotStorage): boolean {
  const store = getBrowserStorage(storage);
  if (!store) return false;
  try {
    return store.getItem(WANDERERS_SAVE_SLOTS_STORAGE_KEY) !== null;
  } catch {
    return false;
  }
}

/**
 * Loads one save slot by ID, returning `null` if the slot is empty.
 * @param slotId - Target slot identifier
 * @param storage - Optional storage implementation
 * @returns Saved slot record or `null`
 */
export function loadSaveSlot(
  slotId: WanderersSaveSlotId,
  storage?: SaveSlotStorage,
): WanderersSaveSlot | null {
  const envelope = readEnvelope(storage);
  return envelope.slots[slotId] ?? null;
}

/**
 * Persists a full save slot snapshot atomically under `WANDERERS_SAVE_SLOTS_STORAGE_KEY`.
 * @param slot - Complete save slot record
 * @param storage - Optional storage implementation
 */
export function saveSaveSlot(
  slot: WanderersSaveSlot,
  storage?: SaveSlotStorage,
): void {
  const envelope = readEnvelope(storage);
  envelope.slots[slot.slotId] = slot;
  writeEnvelope(envelope, storage);
}

/**
 * Deletes a save slot and clears `active-save-slot` if the deleted slot was active.
 * @param slotId - Slot to remove
 * @param storage - Optional storage implementation
 */
export function deleteSaveSlot(
  slotId: WanderersSaveSlotId,
  storage?: SaveSlotStorage,
): void {
  const envelope = readEnvelope(storage);
  delete envelope.slots[slotId];
  writeEnvelope(envelope, storage);
  if (readActiveSaveSlotId(storage) === slotId) {
    writeActiveSaveSlotId(null, storage);
  }
}

/**
 * Reads the currently active save slot ID used to auto-resume after a page refresh.
 * Returns `null` if no slot is active or if the referenced slot no longer exists.
 * @param storage - Optional storage implementation
 * @returns Active `WanderersSaveSlotId` or `null`
 */
export function readActiveSaveSlotId(
  storage?: SaveSlotStorage,
): WanderersSaveSlotId | null {
  const store = getBrowserStorage(storage);
  if (!store) return null;
  try {
    const raw = store.getItem(WANDERERS_ACTIVE_SAVE_SLOT_STORAGE_KEY);
    if (!isWanderersSaveSlotId(raw)) return null;
    return loadSaveSlot(raw, store) ? raw : null;
  } catch {
    return null;
  }
}

/**
 * Sets or clears the active save slot ID (`null` returns the player to the main menu on refresh).
 * @param slotId - Slot ID to auto-resume, or `null` to show the title screen
 * @param storage - Optional storage implementation
 */
export function writeActiveSaveSlotId(
  slotId: WanderersSaveSlotId | null,
  storage?: SaveSlotStorage,
): void {
  const store = getBrowserStorage(storage);
  if (!store) return;
  try {
    if (slotId === null) {
      store.removeItem(WANDERERS_ACTIVE_SAVE_SLOT_STORAGE_KEY);
      return;
    }
    store.setItem(WANDERERS_ACTIVE_SAVE_SLOT_STORAGE_KEY, slotId);
  } catch {
    // Ignore storage errors in private browsing.
  }
}

/**
 * Derives a compact display summary for rendering one slot card on the Title Screen.
 * @param slot - Populated save slot record
 * @returns Display summary
 */
export function summarizeSaveSlot(
  slot: WanderersSaveSlot,
): WanderersSaveSlotSummary {
  const snap = slot.progression.activeRunSnapshot;
  const currentZone = slot.progression.currentZone;
  const level = currentZone === "wilds" && snap ? Math.max(1, snap.level) : 1;
  return {
    affinityPath: currentZone === "wilds" && snap ? snap.affinityPath : null,
    coins: readWalletCoins(slot.progression.metaWallet),
    currentZone,
    evolutionFormId:
      currentZone === "wilds" && snap ? (snap.evolutionFormId ?? null) : null,
    level,
    packItemCount: countContainerItems(slot.backpack),
    regionName: slot.regionName,
    runsCompleted: slot.progression.runsCompleted ?? 0,
    slotId: slot.slotId,
    slotNumber: getSaveSlotNumber(slot.slotId),
    stashItemCount: countContainerItems(slot.homeStash),
    updatedAt: slot.updatedAt,
  };
}

/**
 * Lists all 3 save slots in order (`slot-1`, `slot-2`, `slot-3`), returning `null` for empty slots.
 * @param storage - Optional storage implementation
 * @returns Fixed-length 3-entry array of slot summaries or `null`
 */
export function listSaveSlotSummaries(storage?: SaveSlotStorage): Array<{
  slotId: WanderersSaveSlotId;
  slotNumber: number;
  summary: WanderersSaveSlotSummary | null;
}> {
  const envelope = readEnvelope(storage);
  return WANDERERS_SAVE_SLOT_IDS.map((slotId) => {
    const slot = envelope.slots[slotId] ?? null;
    return {
      slotId,
      slotNumber: getSaveSlotNumber(slotId),
      summary: slot ? summarizeSaveSlot(slot) : null,
    };
  });
}

/**
 * Finds the most recently played populated save slot ID, or `null` if all slots are empty.
 * @param storage - Optional storage implementation
 * @returns Most recently updated slot ID or `null`
 */
export function getMostRecentSaveSlotId(
  storage?: SaveSlotStorage,
): WanderersSaveSlotId | null {
  const envelope = readEnvelope(storage);
  let bestId: WanderersSaveSlotId | null = null;
  let bestTime = -1;
  for (const slotId of WANDERERS_SAVE_SLOT_IDS) {
    const slot = envelope.slots[slotId];
    if (!slot) continue;
    const t = Date.parse(slot.updatedAt);
    const score = Number.isFinite(t) ? t : 0;
    if (score >= bestTime) {
      bestTime = score;
      bestId = slotId;
    }
  }
  return bestId;
}

/**
 * Determines whether a legacy `WanderersProgressionRecord` plus containers represent
 * meaningful prior progress worth migrating into Slot 1 on first launch.
 * @param input - Legacy progression record and container states
 * @returns Whether to auto-import into Slot 1
 */
export function hasLegacyWanderersProgress(input: {
  backpack: BackpackState;
  homeStash: BackpackState;
  progression: WanderersProgressionRecord | null;
  weaponArsenal: WeaponArsenalState | null;
}): boolean {
  if (countContainerItems(input.backpack) > 0) return true;
  if (countContainerItems(input.homeStash) > 0) return true;
  if (input.weaponArsenal && input.weaponArsenal.weapons.length > 0)
    return true;
  const p = input.progression;
  if (!p) return false;
  if (p.currentZone === "wilds") return true;
  if (p.activeRunSnapshot !== null) return true;
  if (p.runsStarted > 0 || p.runsCompleted > 0) return true;
  if (Object.keys(p.metaWallet ?? {}).length > 0) return true;
  if (Object.keys(p.metaFlags ?? {}).length > 0) return true;
  return false;
}

/**
 * Formats an ISO timestamp as a concise human-friendly relative time label.
 * @param iso - ISO timestamp string
 * @param nowMs - Reference epoch milliseconds (defaults to `Date.now()`)
 * @returns Short relative label such as `"Just now"`, `"5m ago"`, or `"Apr 12"`
 */
export function formatSaveSlotUpdatedAt(
  iso: string,
  nowMs: number = Date.now(),
): string {
  const parsed = Date.parse(iso);
  if (!Number.isFinite(parsed)) return "Saved";
  const diffSeconds = Math.max(0, Math.floor((nowMs - parsed) / 1000));
  if (diffSeconds < 60) return "Just now";
  const diffMinutes = Math.floor(diffSeconds / 60);
  if (diffMinutes < 60) return `${diffMinutes}m ago`;
  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 7) return `${diffDays}d ago`;
  return new Date(parsed).toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
  });
}

/**
 * Lightweight browser-storage check used by the Game Library selector card
 * to detect whether The Wanderers has at least one saved slot to resume.
 * @param storage - Browser-compatible readable storage
 * @returns Whether at least one valid save slot exists
 */
export function hasStoredWanderersSave(
  storage: Pick<Storage, "getItem">,
): boolean {
  try {
    const raw = storage.getItem(WANDERERS_SAVE_SLOTS_STORAGE_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw) as Partial<SaveSlotsEnvelope>;
    if (!parsed || typeof parsed !== "object" || !parsed.slots) return false;
    return WANDERERS_SAVE_SLOT_IDS.some((slotId) => {
      const entry = parsed.slots?.[slotId];
      return Boolean(entry && typeof entry === "object" && entry.progression);
    });
  } catch {
    return false;
  }
}
