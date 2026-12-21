import { cloneEnemyConstruct } from "./catalog";
import type { EnemyConstructBlueprint, SavedEnemyConstruct } from "./types";

const ENEMY_LAB_STORAGE_KEY = "the-wanderers:enemy-lab:constructs:v1";

/**
 * Reads all saved enemy constructs from browser localStorage (returns empty array if unavailable).
 * @returns Array of saved enemy construct records
 */
export function loadSavedEnemyConstructs(): SavedEnemyConstruct[] {
  if (typeof window === "undefined" || !window.localStorage) {
    return [];
  }
  try {
    const raw = window.localStorage.getItem(ENEMY_LAB_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is SavedEnemyConstruct =>
        Boolean(item) &&
        typeof item.savedAtIso === "string" &&
        Boolean(item.blueprint) &&
        typeof item.blueprint.id === "string" &&
        typeof item.blueprint.name === "string",
    );
  } catch {
    return [];
  }
}

/**
 * Saves or updates an enemy construct in browser localStorage.
 * @param blueprint - Enemy construct blueprint to persist
 * @returns Updated list of all saved enemy constructs
 */
export function saveEnemyConstruct(
  blueprint: EnemyConstructBlueprint,
): SavedEnemyConstruct[] {
  const existing = loadSavedEnemyConstructs();
  const entry: SavedEnemyConstruct = {
    blueprint: cloneEnemyConstruct(blueprint),
    savedAtIso: new Date().toISOString(),
  };
  const idx = existing.findIndex((item) => item.blueprint.id === blueprint.id);
  const next =
    idx >= 0
      ? existing.map((item, i) => (i === idx ? entry : item))
      : [entry, ...existing];
  if (typeof window !== "undefined" && window.localStorage) {
    try {
      window.localStorage.setItem(ENEMY_LAB_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors in sandboxed environments
    }
  }
  return next;
}

/**
 * Deletes a saved enemy construct by id.
 * @param id - Blueprint id to remove
 * @returns Remaining saved enemy constructs
 */
export function deleteSavedEnemyConstruct(id: string): SavedEnemyConstruct[] {
  const next = loadSavedEnemyConstructs().filter(
    (item) => item.blueprint.id !== id,
  );
  if (typeof window !== "undefined" && window.localStorage) {
    try {
      window.localStorage.setItem(ENEMY_LAB_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
  }
  return next;
}
