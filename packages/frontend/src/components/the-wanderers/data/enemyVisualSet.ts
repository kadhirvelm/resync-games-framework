import type {
  VisualFrameRect,
  VisualSetDefinition,
} from "@resync-game-framework/api";
import {
  type VisualSetMediaCache,
  wanderersMediaCache,
} from "../views/canvas/visualSetResolver";
import {
  ensureBossParticlesRegistered,
  ensureSharedVfxDecalsRegistered,
} from "./bossParticleSet";

/** Frame cell dimensions for normal slime enemy strips. */
const SLIME_FRAME_WIDTH = 256;
const SLIME_FRAME_HEIGHT = 256;
const SLIME_FRAME_COUNT = 6;
const SLIME_ATTACK_FRAME_COUNT = 4;
const SLIME_HIT_DURATIONS_MS = [95, 85, 60] as const;
const SLIME_PIVOT = {
  x: 0.5,
  y: 236 / SLIME_FRAME_HEIGHT,
} as const;

/** Frame cell dimensions for hand-drawn boss strips (`512×512` for crisp detail within the 224 MiB LRU cache). */
const BOSS_FRAME_WIDTH = 512;
const BOSS_FRAME_HEIGHT = 512;
const BOSS_PIVOT = {
  x: 0.5,
  y: 472 / BOSS_FRAME_HEIGHT,
} as const;

/** Canonical keys for regular enemy visual sets (eagerly preloaded at mount). */
export type RegularEnemyVisualKey =
  | "acorn-sproutling"
  | "moss-slime"
  | "frost-slime"
  | "ember-slime"
  | "mushroom-archer"
  | "rootcaller"
  | "loam-burrower"
  | "stoneback-mimic"
  | "rime-wing"
  | "glacier-shell"
  | "frost-prism"
  | "permafrost-spire"
  | "training-dummy";

/** Canonical keys for Alpha Relic Guardian visual sets (lazily preloaded on approach). */
export type AlphaVisualKey =
  "alpha-bramble-sprite" | "fire-elemental" | "hoarfrost-warden" | "phoenix";

/** Canonical keys for boss visual sets (lazily preloaded on biome approach). */
export type BossVisualKey = "mossroot-golem";

/** Canonical keys for all hand-drawn & biome-variant enemy, alpha, and boss visual sets. */
export type EnemyVisualKey =
  RegularEnemyVisualKey | AlphaVisualKey | BossVisualKey;

/** Slot-to-URL map for every clip owned by one enemy or boss visual set. */
export interface EnemyVisualPathMap {
  clips: Readonly<Record<string, string>>;
  portrait: string;
}

/** Public static paths for each enemy/boss portrait and animation strips. */
const ENEMY_PATHS: Record<EnemyVisualKey, EnemyVisualPathMap> = {
  "acorn-sproutling": {
    clips: {
      attack: "/the-wanderers/enemies/acorn-sproutling/attack-strip.png",
      hit: "/the-wanderers/enemies/acorn-sproutling/hit-strip.png",
      idle: "/the-wanderers/enemies/acorn-sproutling/idle-strip.png",
    },
    portrait: "/the-wanderers/enemies/acorn-sproutling/portrait.png",
  },
  "alpha-bramble-sprite": {
    clips: {
      "attack-bramble-snare":
        "/the-wanderers/enemies/alpha-bramble-sprite/attack-bramble-snare-strip.png",
      "attack-ember-volley":
        "/the-wanderers/enemies/alpha-bramble-sprite/attack-ember-volley-strip.png",
      "attack-thorn-lunge":
        "/the-wanderers/enemies/alpha-bramble-sprite/attack-thorn-lunge-strip.png",
      death: "/the-wanderers/enemies/alpha-bramble-sprite/death-strip.png",
      hit: "/the-wanderers/enemies/alpha-bramble-sprite/hit-strip.png",
      idle: "/the-wanderers/enemies/alpha-bramble-sprite/idle-strip.png",
      walk: "/the-wanderers/enemies/alpha-bramble-sprite/walk-strip.png",
    },
    portrait: "/the-wanderers/enemies/alpha-bramble-sprite/portrait.png",
  },
  "ember-slime": {
    clips: {
      attack: "/the-wanderers/enemies/ember-slime/attack-strip.png",
      hit: "/the-wanderers/enemies/ember-slime/hit-strip.png",
      idle: "/the-wanderers/enemies/ember-slime/idle-strip.png",
    },
    portrait: "/the-wanderers/enemies/ember-slime/portrait.png",
  },
  "fire-elemental": {
    clips: {
      "attack-cinder-fissure":
        "/the-wanderers/enemies/fire-elemental/attack-cinder-fissure-strip.png",
      "attack-ember-charge":
        "/the-wanderers/enemies/fire-elemental/attack-ember-charge-strip.png",
      "attack-magma-slam":
        "/the-wanderers/enemies/fire-elemental/attack-magma-slam-strip.png",
      death: "/the-wanderers/enemies/fire-elemental/death-strip.png",
      hit: "/the-wanderers/enemies/fire-elemental/hit-strip.png",
      idle: "/the-wanderers/enemies/fire-elemental/idle-strip.png",
      walk: "/the-wanderers/enemies/fire-elemental/walk-strip.png",
    },
    portrait: "/the-wanderers/enemies/fire-elemental/portrait.png",
  },
  "frost-prism": {
    clips: {
      attack: "/the-wanderers/enemies/frost-prism/attack-strip.png",
      hit: "/the-wanderers/enemies/frost-prism/hit-strip.png",
      idle: "/the-wanderers/enemies/frost-prism/idle-strip.png",
    },
    portrait: "/the-wanderers/enemies/frost-prism/portrait.png",
  },
  "frost-slime": {
    clips: {
      attack: "/the-wanderers/enemies/frost-slime/attack-strip.png",
      hit: "/the-wanderers/enemies/frost-slime/hit-strip.png",
      idle: "/the-wanderers/enemies/frost-slime/idle-strip.png",
    },
    portrait: "/the-wanderers/enemies/frost-slime/portrait.png",
  },
  "glacier-shell": {
    clips: {
      attack: "/the-wanderers/enemies/glacier-shell/attack-strip.png",
      hit: "/the-wanderers/enemies/glacier-shell/hit-strip.png",
      idle: "/the-wanderers/enemies/glacier-shell/idle-strip.png",
    },
    portrait: "/the-wanderers/enemies/glacier-shell/portrait.png",
  },
  "hoarfrost-warden": {
    clips: {
      "attack-frost-nova":
        "/the-wanderers/enemies/hoarfrost-warden/attack-frost-nova-strip.png",
      "attack-glacier-cleave":
        "/the-wanderers/enemies/hoarfrost-warden/attack-glacier-cleave-strip.png",
      "attack-ice-charge":
        "/the-wanderers/enemies/hoarfrost-warden/attack-ice-charge-strip.png",
      death: "/the-wanderers/enemies/hoarfrost-warden/death-strip.png",
      hit: "/the-wanderers/enemies/hoarfrost-warden/hit-strip.png",
      idle: "/the-wanderers/enemies/hoarfrost-warden/idle-strip.png",
      walk: "/the-wanderers/enemies/hoarfrost-warden/walk-strip.png",
    },
    portrait: "/the-wanderers/enemies/hoarfrost-warden/portrait.png",
  },
  "loam-burrower": {
    clips: {
      attack: "/the-wanderers/enemies/loam-burrower/attack-strip.png",
      hit: "/the-wanderers/enemies/loam-burrower/hit-strip.png",
      idle: "/the-wanderers/enemies/loam-burrower/idle-strip.png",
    },
    portrait: "/the-wanderers/enemies/loam-burrower/portrait.png",
  },
  "moss-slime": {
    clips: {
      attack: "/the-wanderers/enemies/moss-slime/attack-strip.png",
      hit: "/the-wanderers/enemies/moss-slime/hit-strip.png",
      idle: "/the-wanderers/enemies/moss-slime/idle-strip.png",
    },
    portrait: "/the-wanderers/enemies/moss-slime/portrait.png",
  },
  "mossroot-golem": {
    clips: {
      "attack-donut-ring":
        "/the-wanderers/enemies/mossroot-golem/attack-donut-ring-strip.png",
      "attack-fissure-lines":
        "/the-wanderers/enemies/mossroot-golem/attack-fissure-lines-strip.png",
      "attack-leap-slam":
        "/the-wanderers/enemies/mossroot-golem/attack-leap-slam-strip.png",
      "attack-root-slam":
        "/the-wanderers/enemies/mossroot-golem/attack-root-slam-strip.png",
      "attack-triple-dash-chain":
        "/the-wanderers/enemies/mossroot-golem/attack-triple-dash-chain-strip.png",
      death: "/the-wanderers/enemies/mossroot-golem/death-strip.png",
      hit: "/the-wanderers/enemies/mossroot-golem/hit-strip.png",
      idle: "/the-wanderers/enemies/mossroot-golem/idle-strip.png",
      intro: "/the-wanderers/enemies/mossroot-golem/intro-strip.png",
      roar: "/the-wanderers/enemies/mossroot-golem/roar-strip.png",
      walk: "/the-wanderers/enemies/mossroot-golem/walk-strip.png",
    },
    portrait: "/the-wanderers/enemies/mossroot-golem/portrait.png",
  },
  "mushroom-archer": {
    clips: {
      attack: "/the-wanderers/enemies/mushroom-archer/attack-strip.png",
      hit: "/the-wanderers/enemies/mushroom-archer/hit-strip.png",
      idle: "/the-wanderers/enemies/mushroom-archer/idle-strip.png",
    },
    portrait: "/the-wanderers/enemies/mushroom-archer/portrait.png",
  },
  "permafrost-spire": {
    clips: {
      attack: "/the-wanderers/enemies/permafrost-spire/attack-strip.png",
      hit: "/the-wanderers/enemies/permafrost-spire/hit-strip.png",
      idle: "/the-wanderers/enemies/permafrost-spire/idle-strip.png",
    },
    portrait: "/the-wanderers/enemies/permafrost-spire/portrait.png",
  },
  phoenix: {
    clips: {
      "attack-phoenix-dive":
        "/the-wanderers/enemies/phoenix/attack-phoenix-dive-strip.png",
      "attack-solar-feather-fan":
        "/the-wanderers/enemies/phoenix/attack-solar-feather-fan-strip.png",
      "attack-supernova-ring":
        "/the-wanderers/enemies/phoenix/attack-supernova-ring-strip.png",
      death: "/the-wanderers/enemies/phoenix/death-strip.png",
      hit: "/the-wanderers/enemies/phoenix/hit-strip.png",
      idle: "/the-wanderers/enemies/phoenix/idle-strip.png",
      walk: "/the-wanderers/enemies/phoenix/walk-strip.png",
    },
    portrait: "/the-wanderers/enemies/phoenix/portrait.png",
  },
  "rime-wing": {
    clips: {
      attack: "/the-wanderers/enemies/rime-wing/attack-strip.png",
      hit: "/the-wanderers/enemies/rime-wing/hit-strip.png",
      idle: "/the-wanderers/enemies/rime-wing/idle-strip.png",
    },
    portrait: "/the-wanderers/enemies/rime-wing/portrait.png",
  },
  rootcaller: {
    clips: {
      attack: "/the-wanderers/enemies/rootcaller/attack-strip.png",
      hit: "/the-wanderers/enemies/rootcaller/hit-strip.png",
      idle: "/the-wanderers/enemies/rootcaller/idle-strip.png",
    },
    portrait: "/the-wanderers/enemies/rootcaller/portrait.png",
  },
  "stoneback-mimic": {
    clips: {
      attack: "/the-wanderers/enemies/stoneback-mimic/attack-strip.png",
      disguised: "/the-wanderers/enemies/stoneback-mimic/disguised.png",
      hit: "/the-wanderers/enemies/stoneback-mimic/hit-strip.png",
      idle: "/the-wanderers/enemies/stoneback-mimic/idle-strip.png",
    },
    portrait: "/the-wanderers/enemies/stoneback-mimic/portrait.png",
  },
  "training-dummy": {
    clips: {
      attack: "/the-wanderers/enemies/training-dummy/attack-strip.png?v=2",
      hit: "/the-wanderers/enemies/training-dummy/hit-strip.png?v=2",
      idle: "/the-wanderers/enemies/training-dummy/idle-strip.png?v=2",
    },
    portrait: "/the-wanderers/enemies/training-dummy/portrait.png?v=2",
  },
};

/** Boss keys tracked separately so startup preloading stays lightweight. */
export const BOSS_VISUAL_KEYS: ReadonlySet<EnemyVisualKey> =
  new Set<EnemyVisualKey>(["mossroot-golem"]);

/** All lazily decoded enemy keys (bosses + multi-attack Alpha Relic Guardians). */
export const LAZY_ENEMY_VISUAL_KEYS: ReadonlySet<EnemyVisualKey> =
  new Set<EnemyVisualKey>([
    "mossroot-golem",
    "alpha-bramble-sprite",
    "fire-elemental",
    "hoarfrost-warden",
    "phoenix",
  ]);

/**
 * Generates horizontal strip frame rects with uniform frame duration.
 */
function buildStripFrames(
  count: number,
  width: number,
  height: number,
  durationMs: number,
): VisualFrameRect[] {
  return Array.from({ length: count }, (_, idx) => ({
    durationMs,
    height,
    width,
    x: idx * width,
    y: 0,
  }));
}

/**
 * Generates horizontal strip frame rects with per-frame durations.
 */
function buildTimedFrames(
  durationsMs: readonly number[],
  width: number,
  height: number,
): VisualFrameRect[] {
  return durationsMs.map((durationMs, idx) => ({
    durationMs,
    height,
    width,
    x: idx * width,
    y: 0,
  }));
}

/**
 * Builds a renderer-neutral `VisualSetDefinition` for a biome slime variant.
 */
function buildSlimeVisualSet(
  key: RegularEnemyVisualKey,
  label: string,
): VisualSetDefinition {
  const idleRenditionId = `the-wanderers-enemy-${key}-idle`;
  const attackRenditionId = `the-wanderers-enemy-${key}-attack`;
  const hitRenditionId = `the-wanderers-enemy-${key}-hit`;
  const portraitRenditionId = `the-wanderers-enemy-${key}-portrait`;
  return {
    allowMirrorX: true,
    compatibilityVersion: 1,
    defaultFacing: "right",
    fallbackIconRenditionId: portraitRenditionId,
    id: `the-wanderers-enemy-${key}`,
    name: label,
    schemaVersion: 1,
    slots: [
      {
        allowMirrorX: true,
        clipName: "idle",
        facing: "right",
        frames: buildStripFrames(
          SLIME_FRAME_COUNT,
          SLIME_FRAME_WIDTH,
          SLIME_FRAME_HEIGHT,
          180,
        ),
        layer: "actor",
        loop: true,
        pivot: SLIME_PIVOT,
        renditionId: idleRenditionId,
        slotId: "idle",
        sockets: {
          center: { x: 0.5, y: 0.62 },
          feet: SLIME_PIVOT,
          head: { x: 0.5, y: 0.32 },
        },
      },
      {
        allowMirrorX: true,
        clipName: "attack",
        facing: "right",
        frames: buildStripFrames(
          SLIME_ATTACK_FRAME_COUNT,
          SLIME_FRAME_WIDTH,
          SLIME_FRAME_HEIGHT,
          130,
        ),
        layer: "actor",
        loop: false,
        pivot: SLIME_PIVOT,
        renditionId: attackRenditionId,
        slotId: "attack",
        sockets: {
          center: { x: 0.5, y: 0.62 },
          feet: SLIME_PIVOT,
          head: { x: 0.5, y: 0.32 },
        },
      },
      {
        allowMirrorX: true,
        clipName: "hit",
        facing: "right",
        frames: buildTimedFrames(
          SLIME_HIT_DURATIONS_MS,
          SLIME_FRAME_WIDTH,
          SLIME_FRAME_HEIGHT,
        ),
        layer: "actor",
        loop: false,
        pivot: SLIME_PIVOT,
        renditionId: hitRenditionId,
        slotId: "hit",
        sockets: {
          center: { x: 0.5, y: 0.62 },
          feet: SLIME_PIVOT,
          head: { x: 0.5, y: 0.32 },
        },
      },
      {
        allowMirrorX: true,
        facing: "right",
        frames: [
          {
            durationMs: 1000,
            height: SLIME_FRAME_HEIGHT,
            width: SLIME_FRAME_WIDTH,
            x: 0,
            y: 0,
          },
        ],
        layer: "hud-icon",
        loop: false,
        pivot: SLIME_PIVOT,
        renditionId: portraitRenditionId,
        slotId: "portrait",
        sockets: {
          center: { x: 0.5, y: 0.62 },
          feet: SLIME_PIVOT,
          head: { x: 0.5, y: 0.32 },
        },
      },
    ],
  };
}

/**
 * Builds the full multi-move `VisualSetDefinition` for Mossroot Golem.
 */
function buildMossrootGolemVisualSet(): VisualSetDefinition {
  const key: BossVisualKey = "mossroot-golem";
  const portraitId = `the-wanderers-enemy-${key}-portrait`;
  const bossSlot = (
    slotId: string,
    durations: readonly number[],
    loop: boolean,
  ) => ({
    allowMirrorX: true,
    clipName: slotId,
    facing: "right" as const,
    frames: buildTimedFrames(durations, BOSS_FRAME_WIDTH, BOSS_FRAME_HEIGHT),
    layer: "actor" as const,
    loop,
    pivot: BOSS_PIVOT,
    renditionId: `the-wanderers-enemy-${key}-${slotId}`,
    slotId,
    sockets: {
      center: { x: 0.5, y: 0.58 },
      feet: BOSS_PIVOT,
      head: { x: 0.55, y: 0.28 },
    },
  });

  return {
    allowMirrorX: true,
    compatibilityVersion: 1,
    defaultFacing: "right",
    fallbackIconRenditionId: portraitId,
    id: `the-wanderers-enemy-${key}`,
    name: "Mossroot Golem",
    schemaVersion: 1,
    slots: [
      bossSlot("intro", [180, 220, 320, 340, 260, 230], false),
      bossSlot("idle", [190, 190, 190, 190, 190, 190], true),
      bossSlot("walk", [120, 120, 120, 120, 120, 120], true),
      bossSlot("hit", [80, 95, 90], false),
      bossSlot("roar", [150, 170, 200, 140], false),
      bossSlot("death", [120, 140, 150, 160, 200], false),
      bossSlot("attack-root-slam", [140, 150, 150, 120, 130], false),
      bossSlot("attack-leap-slam", [150, 150, 140, 160, 140], false),
      bossSlot("attack-donut-ring", [140, 150, 160, 130], false),
      bossSlot("attack-fissure-lines", [130, 140, 150, 120], false),
      bossSlot("attack-triple-dash-chain", [110, 110, 130, 110], false),
      {
        allowMirrorX: true,
        facing: "right",
        frames: [
          {
            durationMs: 1000,
            height: BOSS_FRAME_HEIGHT,
            width: BOSS_FRAME_WIDTH,
            x: 0,
            y: 0,
          },
        ],
        layer: "hud-icon",
        loop: false,
        pivot: BOSS_PIVOT,
        renditionId: portraitId,
        slotId: "portrait",
        sockets: {
          center: { x: 0.5, y: 0.58 },
          feet: BOSS_PIVOT,
          head: { x: 0.55, y: 0.28 },
        },
      },
    ],
  };
}

/**
 * Builds the multi-attack `VisualSetDefinition` for the Act 1 Alpha Bramble Sprite
 * Relic Guardian (3 distinct attack patterns matching its horn mask & forked ember staff).
 */
function buildAlphaBrambleSpriteVisualSet(): VisualSetDefinition {
  const key: AlphaVisualKey = "alpha-bramble-sprite";
  const portraitId = `the-wanderers-enemy-${key}-portrait`;
  const spriteSlot = (
    slotId: string,
    durations: readonly number[],
    loop: boolean,
  ) => ({
    allowMirrorX: true,
    clipName: slotId,
    facing: "right" as const,
    frames: buildTimedFrames(durations, BOSS_FRAME_WIDTH, BOSS_FRAME_HEIGHT),
    layer: "actor" as const,
    loop,
    pivot: BOSS_PIVOT,
    renditionId: `the-wanderers-enemy-${key}-${slotId}`,
    slotId,
    sockets: {
      center: { x: 0.5, y: 0.58 },
      feet: BOSS_PIVOT,
      head: { x: 0.52, y: 0.28 },
    },
  });

  return {
    allowMirrorX: true,
    compatibilityVersion: 1,
    defaultFacing: "right",
    fallbackIconRenditionId: portraitId,
    id: `the-wanderers-enemy-${key}`,
    name: "Alpha Bramble Sprite",
    schemaVersion: 1,
    slots: [
      spriteSlot("idle", [180, 180, 190, 180, 180, 180], true),
      spriteSlot("walk", [120, 110, 125, 110, 120, 115], true),
      spriteSlot("hit", [95, 85, 60], false),
      spriteSlot("death", [140, 170, 185, 195, 220], false),
      spriteSlot("attack-ember-volley", [130, 145, 155, 110, 120], false),
      spriteSlot("attack-bramble-snare", [140, 160, 165, 120, 130], false),
      spriteSlot("attack-thorn-lunge", [140, 145, 100, 115, 120], false),
      {
        allowMirrorX: true,
        facing: "right",
        frames: [
          {
            durationMs: 1000,
            height: BOSS_FRAME_HEIGHT,
            width: BOSS_FRAME_WIDTH,
            x: 0,
            y: 0,
          },
        ],
        layer: "hud-icon",
        loop: false,
        pivot: BOSS_PIVOT,
        renditionId: portraitId,
        slotId: "portrait",
        sockets: {
          center: { x: 0.5, y: 0.58 },
          feet: BOSS_PIVOT,
          head: { x: 0.52, y: 0.28 },
        },
      },
    ],
  };
}

/**
 * Builds the multi-attack `VisualSetDefinition` for the Act 2 Hoarfrost Warden
 * Alpha Relic Guardian (3 distinct attack patterns matching its glacier halberd & crystal shield).
 */
function buildHoarfrostWardenVisualSet(): VisualSetDefinition {
  const key: AlphaVisualKey = "hoarfrost-warden";
  const portraitId = `the-wanderers-enemy-${key}-portrait`;
  const wardenSlot = (
    slotId: string,
    durations: readonly number[],
    loop: boolean,
  ) => ({
    allowMirrorX: true,
    clipName: slotId,
    facing: "right" as const,
    frames: buildTimedFrames(durations, BOSS_FRAME_WIDTH, BOSS_FRAME_HEIGHT),
    layer: "actor" as const,
    loop,
    pivot: BOSS_PIVOT,
    renditionId: `the-wanderers-enemy-${key}-${slotId}`,
    slotId,
    sockets: {
      center: { x: 0.5, y: 0.56 },
      feet: BOSS_PIVOT,
      head: { x: 0.52, y: 0.24 },
    },
  });

  return {
    allowMirrorX: true,
    compatibilityVersion: 1,
    defaultFacing: "right",
    fallbackIconRenditionId: portraitId,
    id: `the-wanderers-enemy-${key}`,
    name: "Hoarfrost Warden",
    schemaVersion: 1,
    slots: [
      wardenSlot("idle", [180, 180, 190, 180, 180, 180], true),
      wardenSlot("walk", [120, 110, 125, 110, 120, 115], true),
      wardenSlot("hit", [95, 85, 60], false),
      wardenSlot("death", [140, 170, 185, 195, 220], false),
      wardenSlot("attack-glacier-cleave", [130, 145, 155, 110, 120], false),
      wardenSlot("attack-frost-nova", [140, 160, 165, 120, 130], false),
      wardenSlot("attack-ice-charge", [135, 120, 105, 120, 125], false),
      {
        allowMirrorX: true,
        facing: "right",
        frames: [
          {
            durationMs: 1000,
            height: BOSS_FRAME_HEIGHT,
            width: BOSS_FRAME_WIDTH,
            x: 0,
            y: 0,
          },
        ],
        layer: "hud-icon",
        loop: false,
        pivot: BOSS_PIVOT,
        renditionId: portraitId,
        slotId: "portrait",
        sockets: {
          center: { x: 0.5, y: 0.56 },
          feet: BOSS_PIVOT,
          head: { x: 0.52, y: 0.24 },
        },
      },
    ],
  };
}

/**
 * Builds the multi-attack `VisualSetDefinition` for the Act 3 Fire Elemental
 * Alpha Relic Guardian (3 distinct attack patterns: Magma Slam, Cinder Fissure, Ember Charge).
 */
function buildFireElementalVisualSet(): VisualSetDefinition {
  const key: AlphaVisualKey = "fire-elemental";
  const portraitId = `the-wanderers-enemy-${key}-portrait`;
  const elementalSlot = (
    slotId: string,
    durations: readonly number[],
    loop: boolean,
  ) => ({
    allowMirrorX: true,
    clipName: slotId,
    facing: "right" as const,
    frames: buildTimedFrames(durations, BOSS_FRAME_WIDTH, BOSS_FRAME_HEIGHT),
    layer: "actor" as const,
    loop,
    pivot: BOSS_PIVOT,
    renditionId: `the-wanderers-enemy-${key}-${slotId}`,
    slotId,
    sockets: {
      center: { x: 0.5, y: 0.54 },
      feet: BOSS_PIVOT,
      head: { x: 0.52, y: 0.22 },
    },
  });

  return {
    allowMirrorX: true,
    compatibilityVersion: 1,
    defaultFacing: "right",
    fallbackIconRenditionId: portraitId,
    id: `the-wanderers-enemy-${key}`,
    name: "Fire Elemental",
    schemaVersion: 1,
    slots: [
      elementalSlot("idle", [170, 175, 185, 175, 180, 170], true),
      elementalSlot("walk", [125, 115, 125, 115, 125, 120], true),
      elementalSlot("hit", [95, 85, 65], false),
      elementalSlot("death", [145, 170, 190, 200, 220], false),
      elementalSlot("attack-magma-slam", [125, 150, 115, 155, 130], false),
      elementalSlot("attack-cinder-fissure", [120, 130, 115, 140, 125], false),
      elementalSlot("attack-ember-charge", [120, 100, 105, 125, 125], false),
      {
        allowMirrorX: true,
        facing: "right",
        frames: [
          {
            durationMs: 1000,
            height: BOSS_FRAME_HEIGHT,
            width: BOSS_FRAME_WIDTH,
            x: 0,
            y: 0,
          },
        ],
        layer: "hud-icon",
        loop: false,
        pivot: BOSS_PIVOT,
        renditionId: portraitId,
        slotId: "portrait",
        sockets: {
          center: { x: 0.5, y: 0.54 },
          feet: BOSS_PIVOT,
          head: { x: 0.52, y: 0.22 },
        },
      },
    ],
  };
}

/**
 * Builds the multi-attack `VisualSetDefinition` for the Act 3 Phoenix
 * Alpha predator (3 distinct aerial patterns: Solar Feather Fan, Phoenix Dive, Supernova Ring).
 */
function buildPhoenixVisualSet(): VisualSetDefinition {
  const key: AlphaVisualKey = "phoenix";
  const portraitId = `the-wanderers-enemy-${key}-portrait`;
  const hoverPivot = {
    x: 0.5,
    y: 492 / BOSS_FRAME_HEIGHT,
  } as const;
  const phoenixSlot = (
    slotId: string,
    durations: readonly number[],
    loop: boolean,
  ) => ({
    allowMirrorX: true,
    clipName: slotId,
    facing: "right" as const,
    frames: buildTimedFrames(durations, BOSS_FRAME_WIDTH, BOSS_FRAME_HEIGHT),
    layer: "actor" as const,
    loop,
    pivot: hoverPivot,
    renditionId: `the-wanderers-enemy-${key}-${slotId}`,
    slotId,
    sockets: {
      center: { x: 0.5, y: 0.48 },
      feet: hoverPivot,
      head: { x: 0.56, y: 0.28 },
    },
  });

  return {
    allowMirrorX: true,
    compatibilityVersion: 1,
    defaultFacing: "right",
    fallbackIconRenditionId: portraitId,
    id: `the-wanderers-enemy-${key}`,
    name: "Phoenix",
    schemaVersion: 1,
    slots: [
      phoenixSlot("idle", [150, 140, 150, 150, 140, 150], true),
      phoenixSlot("walk", [115, 110, 115, 110, 115, 110], true),
      phoenixSlot("hit", [95, 85, 65], false),
      phoenixSlot("death", [145, 165, 185, 200, 220], false),
      phoenixSlot("attack-solar-feather-fan", [115, 130, 110, 145, 120], false),
      phoenixSlot("attack-phoenix-dive", [120, 100, 105, 140, 125], false),
      phoenixSlot("attack-supernova-ring", [125, 140, 115, 155, 130], false),
      {
        allowMirrorX: true,
        facing: "right",
        frames: [
          {
            durationMs: 1000,
            height: BOSS_FRAME_HEIGHT,
            width: BOSS_FRAME_WIDTH,
            x: 0,
            y: 0,
          },
        ],
        layer: "hud-icon",
        loop: false,
        pivot: hoverPivot,
        renditionId: portraitId,
        slotId: "portrait",
        sockets: {
          center: { x: 0.5, y: 0.48 },
          feet: hoverPivot,
          head: { x: 0.56, y: 0.28 },
        },
      },
    ],
  };
}

/** Registered hand-drawn & biome-variant enemy and boss visual sets. */
export const THE_WANDERERS_ENEMY_VISUALS: Record<
  EnemyVisualKey,
  VisualSetDefinition
> = {
  "acorn-sproutling": buildSlimeVisualSet(
    "acorn-sproutling",
    "Acorn Sproutling",
  ),
  "alpha-bramble-sprite": buildAlphaBrambleSpriteVisualSet(),
  "ember-slime": buildSlimeVisualSet("ember-slime", "Ember Slime"),
  "fire-elemental": buildFireElementalVisualSet(),
  "frost-prism": buildSlimeVisualSet("frost-prism", "Frost Prism"),
  "frost-slime": buildSlimeVisualSet("frost-slime", "Frost Slime"),
  "glacier-shell": buildSlimeVisualSet("glacier-shell", "Glacier Shell"),
  "hoarfrost-warden": buildHoarfrostWardenVisualSet(),
  "loam-burrower": buildSlimeVisualSet("loam-burrower", "Loam Burrower"),
  "moss-slime": buildSlimeVisualSet("moss-slime", "Moss Slime"),
  "mossroot-golem": buildMossrootGolemVisualSet(),
  "mushroom-archer": buildSlimeVisualSet("mushroom-archer", "Mushroom Archer"),
  "permafrost-spire": buildSlimeVisualSet(
    "permafrost-spire",
    "Permafrost Spire",
  ),
  phoenix: buildPhoenixVisualSet(),
  "rime-wing": buildSlimeVisualSet("rime-wing", "Rime Wing"),
  rootcaller: buildSlimeVisualSet("rootcaller", "Rootcaller"),
  "stoneback-mimic": (() => {
    const base = buildSlimeVisualSet("stoneback-mimic", "Stoneback Mimic");
    return {
      ...base,
      slots: [
        ...base.slots,
        {
          allowMirrorX: true,
          clipName: "disguised",
          facing: "right",
          frames: [
            {
              durationMs: 1000,
              height: SLIME_FRAME_HEIGHT,
              width: SLIME_FRAME_WIDTH,
              x: 0,
              y: 0,
            },
          ],
          layer: "actor",
          loop: false,
          pivot: SLIME_PIVOT,
          renditionId: "the-wanderers-enemy-stoneback-mimic-disguised",
          slotId: "disguised",
          sockets: {
            center: { x: 0.5, y: 0.62 },
            feet: SLIME_PIVOT,
            head: { x: 0.5, y: 0.32 },
          },
        },
      ],
    };
  })(),
  "training-dummy": buildSlimeVisualSet("training-dummy", "Training Dummy"),
};

/**
 * Resolves a frontend-public asset path against the active browser origin when available
 * and non-opaque (`!== "null"`).
 */
function resolveFrontendAssetUrl(assetPath: string): string {
  if (
    typeof window === "undefined" ||
    !window.location?.origin ||
    window.location.origin === "null"
  ) {
    return assetPath;
  }
  return `${window.location.origin}${assetPath}`;
}

/**
 * Returns the static public clip URLs and portrait path for an enemy or boss visual key.
 * @param key - Canonical enemy or boss visual key
 * @returns Portrait path and map of clip slot IDs to strip URLs
 */
export function getEnemyVisualPaths(key: EnemyVisualKey): EnemyVisualPathMap {
  return ENEMY_PATHS[key];
}

/**
 * Looks up a registered enemy or boss `VisualSetDefinition` by key.
 * @param key - Canonical enemy or boss visual key
 * @returns Matching `VisualSetDefinition`, or `undefined` if unknown
 */
export function getEnemyVisualSet(
  key: EnemyVisualKey | undefined,
): VisualSetDefinition | undefined {
  if (!key) return undefined;
  return THE_WANDERERS_ENEMY_VISUALS[key];
}

const registeredBossKeys = new WeakMap<
  VisualSetMediaCache,
  Set<BossVisualKey | AlphaVisualKey>
>();

/**
 * Registers and queues all clips for one boss or Alpha Relic Guardian visual set
 * on demand so startup memory stays lean and the 224 MiB LRU cache never thrashes.
 * @param key - Boss or Alpha visual key (e.g. `"mossroot-golem"` or `"alpha-bramble-sprite"`)
 * @param cache - Target media cache (defaults to `wanderersMediaCache`)
 * @returns Number of renditions registered/queued
 */
export function ensureBossVisualSetRegistered(
  key: BossVisualKey | AlphaVisualKey,
  cache: VisualSetMediaCache = wanderersMediaCache,
): number {
  let seen = registeredBossKeys.get(cache);
  if (!seen) {
    seen = new Set<BossVisualKey | AlphaVisualKey>();
    registeredBossKeys.set(cache, seen);
  }
  if (seen.has(key)) return 0;
  seen.add(key);

  const visualSet = THE_WANDERERS_ENEMY_VISUALS[key];
  const paths = ENEMY_PATHS[key];
  let count = 0;
  for (const slot of visualSet.slots) {
    const path =
      slot.slotId === "portrait" ? paths.portrait : paths.clips[slot.slotId];
    if (!path) continue;
    const url = resolveFrontendAssetUrl(path);
    cache.registerRendition(slot.renditionId, { publicUrl: url });
    cache.getImage(url);
    count += 1;
  }
  if (BOSS_VISUAL_KEYS.has(key)) {
    count += ensureBossParticlesRegistered(key, cache);
  }
  return count;
}

/**
 * Registers and preloads all regular biome slime sprites (`idle-strip.png`,
 * `attack-strip.png`, and `portrait.png`) plus boss & Alpha rendition URL mappings
 * (boss/Alpha strips decode lazily on biome approach via `ensureBossVisualSetRegistered`).
 * @param cache - Target media cache (defaults to `wanderersMediaCache`)
 * @param registerOnly - Let the area loader choose which enemy clips to decode.
 * @returns Number of eagerly preloaded regular enemy media renditions
 */
export function ensureEnemyVisualSetsRegistered(
  cache: VisualSetMediaCache = wanderersMediaCache,
  registerOnly = false,
): number {
  ensureSharedVfxDecalsRegistered(cache);
  let count = 0;
  for (const [rawKey, visualSet] of Object.entries(
    THE_WANDERERS_ENEMY_VISUALS,
  )) {
    const key = rawKey as EnemyVisualKey;
    const paths = ENEMY_PATHS[key];
    const isLazy = LAZY_ENEMY_VISUAL_KEYS.has(key);
    for (const slot of visualSet.slots) {
      const path =
        slot.slotId === "portrait" ? paths.portrait : paths.clips[slot.slotId];
      if (!path) continue;
      const url = resolveFrontendAssetUrl(path);
      cache.registerRendition(slot.renditionId, { publicUrl: url });
      if (!registerOnly && (!isLazy || slot.slotId === "portrait")) {
        cache.getImage(url);
        if (!isLazy) count += 1;
      }
    }
    if (!registerOnly && !isLazy) {
      ensureBossParticlesRegistered(key, cache);
    }
  }
  return count;
}
