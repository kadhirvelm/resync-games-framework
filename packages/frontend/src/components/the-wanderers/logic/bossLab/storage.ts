import { cloneBossConstruct } from "./catalog";
import type { BossConstructBlueprint, SavedBossConstruct } from "./types";

const BOSS_LAB_STORAGE_KEY = "the-wanderers:boss-lab:constructs:v1";

/**
 * Loads all saved Boss Lab blueprints from browser localStorage.
 * @returns Array of saved boss construct entries
 */
export function loadSavedBossConstructs(): SavedBossConstruct[] {
  if (typeof window === "undefined" || !window.localStorage) {
    return [];
  }
  try {
    const raw = window.localStorage.getItem(BOSS_LAB_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is SavedBossConstruct =>
        Boolean(item) &&
        typeof item.savedAtIso === "string" &&
        Boolean(item.blueprint) &&
        typeof item.blueprint.id === "string" &&
        typeof item.blueprint.name === "string" &&
        Array.isArray(item.blueprint.phases),
    );
  } catch {
    return [];
  }
}

/**
 * Saves or updates a Boss Lab blueprint in browser localStorage.
 * @param blueprint - Boss construct blueprint to persist
 * @returns Updated list of saved boss constructs
 */
export function saveBossConstruct(
  blueprint: BossConstructBlueprint,
): SavedBossConstruct[] {
  const existing = loadSavedBossConstructs();
  const entry: SavedBossConstruct = {
    blueprint: cloneBossConstruct(blueprint),
    savedAtIso: new Date().toISOString(),
  };
  const idx = existing.findIndex((item) => item.blueprint.id === blueprint.id);
  const next =
    idx >= 0
      ? existing.map((item, i) => (i === idx ? entry : item))
      : [entry, ...existing];
  if (typeof window !== "undefined" && window.localStorage) {
    try {
      window.localStorage.setItem(BOSS_LAB_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore quota errors in sandboxed environments
    }
  }
  return next;
}

/**
 * Deletes a saved Boss Lab blueprint by id.
 * @param id - Blueprint id to remove
 * @returns Remaining saved boss constructs
 */
export function deleteSavedBossConstruct(id: string): SavedBossConstruct[] {
  const next = loadSavedBossConstructs().filter(
    (item) => item.blueprint.id !== id,
  );
  if (typeof window !== "undefined" && window.localStorage) {
    try {
      window.localStorage.setItem(BOSS_LAB_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
  }
  return next;
}
