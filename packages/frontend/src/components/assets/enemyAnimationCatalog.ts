import type { VisualFrameRect } from "@resync-game-framework/api";
import {
  BOSS_VISUAL_KEYS,
  type EnemyVisualKey,
  getEnemyVisualPaths,
  getEnemyVisualSet,
  THE_WANDERERS_ENEMY_VISUALS,
} from "../the-wanderers/data/enemyVisualSet";
import {
  ENEMY_ARCHETYPES,
  REGION_CONSTRUCT_BOSS_SPAWNS,
  REGION_CONSTRUCT_ENEMY_SPAWNS,
  REGION_ENEMY_SPAWNS,
} from "../the-wanderers/data/regionContent";
import { getRoomAtPoint } from "../the-wanderers/logic/worldMap";

/** Biome filter keys matching the three Wilds elemental acts plus finale. */
export type EnemyBiomeKey = "earth" | "frost" | "fire" | "astral";

/** One animation clip attached to an animated enemy showcase entry. */
export interface EnemyAnimationClipEntry {
  frameCount: number;
  frameHeight: number;
  frameWidth: number;
  frames: readonly VisualFrameRect[];
  key: string;
  label: string;
  loop: boolean;
  stripUrl: string;
  totalDurationMs: number;
}

/** One enemy spawn location summary displayed inside the workshop gallery. */
export interface EnemySpawnSummary {
  id: string;
  isAlpha: boolean;
  ring: number;
  roomName: string;
}

/** Required animation clips every normal enemy integration must ship (`idle` + telegraphed `attack`). */
export const REQUIRED_ENEMY_CLIPS = ["idle", "attack"] as const;

/** Required core animation clips every boss integration must ship before its per-move `attack-*` clips. */
export const REQUIRED_BOSS_CLIPS = [
  "intro",
  "idle",
  "walk",
  "hit",
  "roar",
  "death",
] as const;

/** Live animated enemy or boss entry rendered in the Blueprint Workshop Enemy Animations tab. */
export interface EnemyAnimationEntry {
  biome: EnemyBiomeKey;
  clips: readonly EnemyAnimationClipEntry[];
  displayName: string;
  id: EnemyVisualKey;
  isBoss: boolean;
  missingRequiredClips: readonly string[];
  portraitUrl: string;
  spawns: readonly EnemySpawnSummary[];
}

/** Enemy or boss awaiting custom art (shown in the checklist below the animated gallery). */
export interface PendingEnemyArtEntry {
  biome: EnemyBiomeKey;
  displayName: string;
  isAlpha: boolean;
  isBoss: boolean;
  note: string;
  rooms: readonly string[];
}

/** Combined live catalog consumed by `EnemyAnimationPanel`. */
export interface EnemyAnimationCatalog {
  animated: readonly EnemyAnimationEntry[];
  pending: readonly PendingEnemyArtEntry[];
}

const BIOME_BY_VISUAL_KEY: Record<EnemyVisualKey, EnemyBiomeKey> = {
  "acorn-sproutling": "earth",
  "alpha-bramble-sprite": "earth",
  "ember-slime": "fire",
  "fire-elemental": "fire",
  "frost-prism": "frost",
  "frost-slime": "frost",
  "glacier-shell": "frost",
  "hoarfrost-warden": "frost",
  "loam-burrower": "earth",
  "moss-slime": "earth",
  "mossroot-golem": "earth",
  "mushroom-archer": "earth",
  "permafrost-spire": "frost",
  phoenix: "fire",
  "rime-wing": "frost",
  rootcaller: "earth",
  "stoneback-mimic": "earth",
  "training-dummy": "earth",
};

/**
 * Formats a clip slot ID (e.g. `attack-root-slam`) into a readable Workshop tab label.
 */
function formatClipLabel(slotId: string): string {
  if (slotId.startsWith("attack-")) {
    const move = slotId
      .slice("attack-".length)
      .split("-")
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
      .join(" ");
    return `Attack: ${move}`;
  }
  return slotId.charAt(0).toUpperCase() + slotId.slice(1);
}

/**
 * Resolves the human-readable biome key for a world coordinate.
 * @param point - World spawn coordinate
 * @returns Elemental biome key (`earth`, `frost`, `fire`, or `astral`)
 */
function resolveBiomeAtPoint(point: { x: number; y: number }): EnemyBiomeKey {
  const room = getRoomAtPoint(point);
  if (room?.biome) return room.biome;
  return "astral";
}

/**
 * Builds the live Blueprint Workshop Enemy Animations catalog directly from
 * The Wanderers' canonical visual registry and Wilds spawn manifests.
 * @returns Animated enemy entries plus pending bosses/enemies awaiting art
 */
export function buildEnemyAnimationCatalog(): EnemyAnimationCatalog {
  const animatedMap = new Map<EnemyVisualKey, EnemySpawnSummary[]>();
  const pendingMap = new Map<string, PendingEnemyArtEntry>();

  const registerSpawn = (
    key: EnemyVisualKey,
    summary: EnemySpawnSummary,
  ): void => {
    const existing = animatedMap.get(key) ?? [];
    existing.push(summary);
    animatedMap.set(key, existing);
  };

  const registerPending = (entry: PendingEnemyArtEntry): void => {
    const mapKey = `${entry.isBoss ? "boss" : "mob"}:${entry.biome}:${entry.displayName}`;
    const existing = pendingMap.get(mapKey);
    if (existing) {
      for (const room of entry.rooms) {
        if (!existing.rooms.includes(room)) {
          existing.rooms = [...existing.rooms, room];
        }
      }
      return;
    }
    pendingMap.set(mapKey, { ...entry, rooms: [...entry.rooms] });
  };

  for (const spawn of REGION_ENEMY_SPAWNS) {
    const visualKey: EnemyVisualKey | undefined =
      spawn.visualSetKey ?? (spawn.kind === "slime" ? "moss-slime" : undefined);
    const roomName = getRoomAtPoint(spawn.point)?.name ?? "Wilds";
    const arch = ENEMY_ARCHETYPES[spawn.kind];
    if (visualKey) {
      registerSpawn(visualKey, {
        id: spawn.id,
        isAlpha: Boolean(spawn.isAlpha),
        ring: arch.ring,
        roomName,
      });
    } else {
      registerPending({
        biome: resolveBiomeAtPoint(spawn.point),
        displayName: spawn.isAlpha ? `Alpha ${arch.name}` : arch.name,
        isAlpha: Boolean(spawn.isAlpha),
        isBoss: arch.isBoss,
        note: `Ring ${arch.ring}`,
        rooms: [roomName],
      });
    }
  }

  for (const spawn of REGION_CONSTRUCT_ENEMY_SPAWNS) {
    const roomName = getRoomAtPoint(spawn.point)?.name ?? "Wilds";
    if (spawn.visualSetKey) {
      registerSpawn(spawn.visualSetKey, {
        id: spawn.id,
        isAlpha: Boolean(spawn.isAlpha),
        ring: spawn.ring,
        roomName,
      });
    } else {
      registerPending({
        biome: resolveBiomeAtPoint(spawn.point),
        displayName: spawn.nameOverride ?? spawn.presetId,
        isAlpha: Boolean(spawn.isAlpha),
        isBoss: false,
        note: spawn.isAlpha ? "Alpha guardian" : `Ring ${spawn.ring}`,
        rooms: [roomName],
      });
    }
  }

  for (const boss of REGION_CONSTRUCT_BOSS_SPAWNS) {
    const roomName = getRoomAtPoint(boss.point)?.name ?? "Boss Sanctum";
    if (boss.visualSetKey) {
      registerSpawn(boss.visualSetKey, {
        id: boss.id,
        isAlpha: false,
        ring: 3,
        roomName,
      });
    } else {
      registerPending({
        biome: resolveBiomeAtPoint(boss.point),
        displayName: boss.nameOverride ?? boss.id,
        isAlpha: false,
        isBoss: true,
        note: boss.subtitleOverride ?? "Boss",
        rooms: [roomName],
      });
    }
  }

  const animated: EnemyAnimationEntry[] = [];
  for (const key of Object.keys(
    THE_WANDERERS_ENEMY_VISUALS,
  ) as EnemyVisualKey[]) {
    const visualSet = getEnemyVisualSet(key);
    if (!visualSet) continue;
    const isBoss = BOSS_VISUAL_KEYS.has(key);
    const paths = getEnemyVisualPaths(key);
    const clips: EnemyAnimationClipEntry[] = visualSet.slots
      .filter((slot) => slot.slotId !== "portrait")
      .map((slot) => {
        const frames = slot.frames ?? [];
        const first = frames[0];
        const totalDurationMs = frames.reduce(
          (sum, frame) => sum + frame.durationMs,
          0,
        );
        const stripUrl = paths.clips[slot.slotId] ?? paths.portrait;
        return {
          frameCount: frames.length,
          frameHeight: first?.height ?? 256,
          frames,
          frameWidth: first?.width ?? 256,
          key: slot.slotId,
          label: formatClipLabel(slot.slotId),
          loop: slot.loop,
          stripUrl,
          totalDurationMs: Math.max(100, totalDurationMs),
        };
      });
    const presentClipKeys = new Set(clips.map((clip) => clip.key));
    const hasAnyAttackClip =
      presentClipKeys.has("attack") ||
      clips.some((clip) => clip.key.startsWith("attack-"));
    const requiredList = isBoss ? REQUIRED_BOSS_CLIPS : REQUIRED_ENEMY_CLIPS;
    const missingRequiredClips = requiredList.filter((req) =>
      req === "attack" ? !hasAnyAttackClip : !presentClipKeys.has(req),
    );

    animated.push({
      biome: BIOME_BY_VISUAL_KEY[key],
      clips,
      displayName: visualSet.name,
      id: key,
      isBoss,
      missingRequiredClips,
      portraitUrl: paths.portrait,
      spawns: animatedMap.get(key) ?? [],
    });
  }

  const biomeOrder: Record<EnemyBiomeKey, number> = {
    astral: 3,
    earth: 0,
    fire: 2,
    frost: 1,
  };
  animated.sort((a, b) => {
    if (a.isBoss !== b.isBoss) return a.isBoss ? -1 : 1;
    return biomeOrder[a.biome] - biomeOrder[b.biome];
  });

  const pending = [...pendingMap.values()].sort((a, b) => {
    if (a.isBoss !== b.isBoss) return a.isBoss ? -1 : 1;
    if (a.biome !== b.biome) return biomeOrder[a.biome] - biomeOrder[b.biome];
    if (a.isAlpha !== b.isAlpha) return a.isAlpha ? -1 : 1;
    return a.displayName.localeCompare(b.displayName);
  });

  return { animated, pending };
}
