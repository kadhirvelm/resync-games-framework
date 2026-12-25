import type { VisualSetDefinition } from "@resync-game-framework/api";
import type { GroundHazard } from "../logic/abilities";
import type {
  ActiveAttackEffect,
  EnemyProjectile,
} from "../logic/gameplayTypes";
import {
  type VisualSetMediaCache,
  wanderersMediaCache,
} from "../views/canvas/visualSetResolver";

/** Canonical particle/VFX sprite slot IDs shared across boss encounters. */
export type BossParticleSlot =
  | "bramble-web-projectile"
  | "bramble-web-zone"
  | "dash-dust-streak"
  | "dash-trail-patch"
  | "falling-boulder"
  | "fissure-crack"
  | "moss-leaf-puff"
  | "perimeter-hazard"
  | "rock-debris"
  | "shockwave-ring"
  | "slam-impact-crater";

/** Metadata contract for one reusable boss particle sprite slot. */
export interface BossParticleSlotSpec {
  /** Whether the sprite faces right (`true`) or is omni-directional/top-down (`false`). */
  directionalRight: boolean;
  /** Expected file name inside `public/the-wanderers/enemies/<bossKey>/particles/`. */
  filename: string;
  /** Short human description of where this sprite appears in combat. */
  usage: string;
}

/**
 * Canonical filenames, orientation rules, and combat usage for all 9 boss VFX slots.
 * Dropping a normalized transparent PNG into `enemies/<bossKey>/particles/<filename>`
 * and registering its path in `BOSS_PARTICLE_PATHS` wires it into every renderer automatically.
 */
export const BOSS_PARTICLE_SPECS: Readonly<
  Record<BossParticleSlot, BossParticleSlotSpec>
> = {
  "bramble-web-projectile": {
    directionalRight: true,
    filename: "bramble-web-projectile.png",
    usage: "Flying projectile sprite for sticky-web-barrage shots",
  },
  "bramble-web-zone": {
    directionalRight: false,
    filename: "bramble-web-zone.png",
    usage: "Top-down ground snare hazard decal for sticky-web-barrage",
  },
  "dash-dust-streak": {
    directionalRight: true,
    filename: "dash-dust-streak.png",
    usage: "Horizontal dust/leaf trail behind triple-dash-chain",
  },
  "dash-trail-patch": {
    directionalRight: false,
    filename: "dash-trail-patch.png",
    usage:
      "Churned muddy earth furrow ground hazard dragged behind triple-dash-chain (bdashtrail-*)",
  },
  "falling-boulder": {
    directionalRight: false,
    filename: "falling-boulder.png",
    usage: "Falling mossy meteor sprite for Boss Lab meteor-cataclysm",
  },
  "fissure-crack": {
    directionalRight: true,
    filename: "fissure-crack.png",
    usage: "Stretched lane crack decal for fissure-lines",
  },
  "moss-leaf-puff": {
    directionalRight: false,
    filename: "moss-leaf-puff.png",
    usage: "Dust/leaf burst cloud for death poofs, roar bursts, and impacts",
  },
  "perimeter-hazard": {
    directionalRight: false,
    filename: "perimeter-hazard.png",
    usage:
      "Persistent thorny briar-root arena hazard patch from arena-ring-hazards (bperim-*)",
  },
  "rock-debris": {
    directionalRight: false,
    filename: "rock-debris.png",
    usage: "Flying armor/stone shards for hit recoil and death bursts",
  },
  "shockwave-ring": {
    directionalRight: false,
    filename: "shockwave-ring.png",
    usage:
      "Expanding ground shockwave ring for donut-ring, shockwave-rings, and roar-shockwave",
  },
  "slam-impact-crater": {
    directionalRight: false,
    filename: "slam-impact-crater.png",
    usage: "Top-down cracked crater decal for heavy slams and meteor hits",
  },
};

/**
 * Shipped per-boss particle sprite paths under `public/the-wanderers/enemies/<bossKey>/particles/`.
 * Keep entries present **only** once the normalized transparent PNG exists on disk so
 * the browser never issues 404 requests. Unlisted slots seamlessly keep procedural fallbacks.
 */
export const BOSS_PARTICLE_PATHS: Partial<
  Record<string, Partial<Record<BossParticleSlot, string>>>
> = {
  "mossroot-golem": {
    "bramble-web-projectile":
      "/the-wanderers/enemies/mossroot-golem/particles/bramble-web-projectile.png",
    "bramble-web-zone":
      "/the-wanderers/enemies/mossroot-golem/particles/bramble-web-zone.png",
    "dash-dust-streak":
      "/the-wanderers/enemies/mossroot-golem/particles/dash-dust-streak.png",
    "dash-trail-patch":
      "/the-wanderers/enemies/mossroot-golem/particles/dash-trail-patch.png",
    "falling-boulder":
      "/the-wanderers/enemies/mossroot-golem/particles/falling-boulder.png",
    "fissure-crack":
      "/the-wanderers/enemies/mossroot-golem/particles/fissure-crack.png",
    "moss-leaf-puff":
      "/the-wanderers/enemies/mossroot-golem/particles/moss-leaf-puff.png",
    "perimeter-hazard":
      "/the-wanderers/enemies/mossroot-golem/particles/perimeter-hazard.png",
    "rock-debris":
      "/the-wanderers/enemies/mossroot-golem/particles/rock-debris.png",
    "shockwave-ring":
      "/the-wanderers/enemies/mossroot-golem/particles/shockwave-ring.png",
    "slam-impact-crater":
      "/the-wanderers/enemies/mossroot-golem/particles/slam-impact-crater.png",
  },
  "mushroom-archer": {
    "bramble-web-projectile":
      "/the-wanderers/enemies/mushroom-archer/particles/bramble-web-projectile.png",
  },
};

/** Canonical slots for shared hand-painted telegraph, safe-zone, and status ground decals. */
export type SharedVfxDecalSlot =
  "safe-ring" | "telegraph-lane" | "telegraph-ring" | "vulnerable-ring";

/** Public paths for shared hand-painted ground decals used across all enemies and bosses. */
export const SHARED_VFX_DECAL_PATHS: Readonly<
  Record<SharedVfxDecalSlot, string>
> = {
  "safe-ring": "/the-wanderers/vfx/safe-ring.png",
  "telegraph-lane": "/the-wanderers/vfx/telegraph-lane.png",
  "telegraph-ring": "/the-wanderers/vfx/telegraph-ring.png",
  "vulnerable-ring": "/the-wanderers/vfx/vulnerable-ring.png",
};

/** Canonical slots for shared hand-painted enemy VFX sprites (burrow, explosions, mortar craters, darts). */
export type SharedEnemyVfxSlot =
  | "burrow-erupt-burst"
  | "burrow-mound"
  | "explosion-burst"
  | "mortar-hazard"
  | "thorn-dart-projectile";

/** Public paths for shared hand-painted enemy VFX sprites under `public/the-wanderers/vfx/enemies/`. */
export const SHARED_ENEMY_VFX_PATHS: Readonly<
  Record<SharedEnemyVfxSlot, string>
> = {
  "burrow-erupt-burst": "/the-wanderers/vfx/enemies/burrow-erupt-burst.png",
  "burrow-mound": "/the-wanderers/vfx/enemies/burrow-mound.png",
  "explosion-burst": "/the-wanderers/vfx/enemies/explosion-burst.png",
  "mortar-hazard": "/the-wanderers/vfx/enemies/mortar-hazard.png",
  "thorn-dart-projectile":
    "/the-wanderers/vfx/enemies/thorn-dart-projectile.png",
};

const registeredSharedDecals = new WeakSet<VisualSetMediaCache>();

/**
 * Eagerly queues all 4 shared painted VFX decals (`telegraph-ring`, `telegraph-lane`,
 * `safe-ring`, `vulnerable-ring`) plus shared enemy VFX sprites (`burrow-mound`,
 * `burrow-erupt-burst`, `explosion-burst`, `thorn-dart-projectile`) so Act 1
 * enemies and telegraphs never fall back to flat vector circles.
 * @param cache - Target media cache (defaults to `wanderersMediaCache`)
 * @returns Number of shared decal renditions registered
 */
export function ensureSharedVfxDecalsRegistered(
  cache: VisualSetMediaCache = wanderersMediaCache,
): number {
  if (registeredSharedDecals.has(cache)) return 0;
  registeredSharedDecals.add(cache);
  let count = 0;
  for (const [slot, assetPath] of Object.entries(SHARED_VFX_DECAL_PATHS)) {
    const url = resolveFrontendAssetUrl(assetPath);
    cache.registerRendition(`the-wanderers-shared-vfx-${slot}`, {
      publicUrl: url,
    });
    cache.getImage(url);
    count += 1;
  }
  for (const [slot, assetPath] of Object.entries(SHARED_ENEMY_VFX_PATHS)) {
    const url = resolveFrontendAssetUrl(assetPath);
    cache.registerRendition(`the-wanderers-enemy-vfx-${slot}`, {
      publicUrl: url,
    });
    cache.getImage(url);
  }
  return count;
}

/**
 * Retrieves a decoded shared painted enemy VFX sprite if ready, or `null` while loading.
 * @param slot - Shared enemy VFX slot
 * @param cache - Target media cache (defaults to `wanderersMediaCache`)
 * @returns Decoded image source or `null`
 */
export function getSharedEnemyVfxImage(
  slot: SharedEnemyVfxSlot,
  cache: VisualSetMediaCache = wanderersMediaCache,
): CanvasImageSource | null {
  const url = resolveFrontendAssetUrl(SHARED_ENEMY_VFX_PATHS[slot]);
  const img = cache.getImage(url);
  if (!img || img.naturalWidth <= 0 || img.naturalHeight <= 0) return null;
  return img as unknown as CanvasImageSource;
}

/**
 * Retrieves a decoded shared painted VFX decal image if ready, or `null` while loading.
 * @param slot - Shared VFX decal slot
 * @param cache - Target media cache (defaults to `wanderersMediaCache`)
 * @returns Decoded image source or `null`
 */
export function getSharedVfxDecalImage(
  slot: SharedVfxDecalSlot,
  cache: VisualSetMediaCache = wanderersMediaCache,
): CanvasImageSource | null {
  const url = resolveFrontendAssetUrl(SHARED_VFX_DECAL_PATHS[slot]);
  const img = cache.getImage(url);
  if (!img || img.naturalWidth <= 0 || img.naturalHeight <= 0) return null;
  return img as unknown as CanvasImageSource;
}

/**
 * Draws a soft feathered radial contact shadow ellipse beneath an actor so
 * sprites sit naturally on the ground instead of on a hard flat oval.
 * @param ctx - Canvas 2D rendering context
 * @param cx - Center X in screen pixels
 * @param cy - Center Y in screen pixels
 * @param rx - Horizontal shadow radius in pixels
 * @param ry - Vertical shadow radius in pixels
 * @param alpha - Peak center opacity (default `0.36`)
 */
export function drawSoftContactShadow(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  alpha = 0.36,
): void {
  const safeRx = Math.max(1, rx);
  const safeRy = Math.max(1, ry);
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(1, safeRy / safeRx);
  const grad = ctx.createRadialGradient(0, 0, safeRx * 0.12, 0, 0, safeRx);
  grad.addColorStop(0, `rgba(22, 30, 20, ${alpha})`);
  grad.addColorStop(0.55, `rgba(22, 30, 20, ${alpha * 0.55})`);
  grad.addColorStop(1, "rgba(22, 30, 20, 0)");
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(0, 0, safeRx, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/**
 * Draws a shared hand-painted circular VFX decal scaled around `(cx, cy)`.
 * Returns `false` when the decal is still decoding so callers can fall back gracefully.
 * @param ctx - Canvas 2D rendering context
 * @param cx - Center X in screen pixels
 * @param cy - Center Y in screen pixels
 * @param radiusPx - Outer radius in pixels
 * @param slot - Ring decal slot ID
 * @param alpha - Layer opacity
 * @param rotationRad - Optional rotation angle in radians
 * @param yScale - Optional vertical squash (`1` = circle, `< 1` = top-down oval)
 * @returns True if the sprite was drawn
 */
export function drawPaintedRingDecal(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radiusPx: number,
  slot: Exclude<SharedVfxDecalSlot, "telegraph-lane">,
  alpha: number,
  rotationRad = 0,
  yScale = 1,
): boolean {
  const img = getSharedVfxDecalImage(slot);
  if (!img) return false;
  const diameter = Math.max(12, radiusPx * 2.08);
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(cx, cy);
  ctx.scale(1, yScale);
  if (rotationRad !== 0) ctx.rotate(rotationRad);
  ctx.drawImage(img, -diameter / 2, -diameter / 2, diameter, diameter);
  ctx.restore();
  return true;
}

/**
 * Draws a single crisp hairline timing ring expanding from `innerRadiusPx` to
 * `outerRadiusPx` (with a subtle rim pulse in the final 22%) so dodge timing
 * stays razor-clear inside hand-painted telegraph decals.
 * @param ctx - Canvas 2D rendering context
 * @param cx - Center X in screen pixels
 * @param cy - Center Y in screen pixels
 * @param outerRadiusPx - Exact hitbox radius in screen pixels
 * @param progress - Normalized charge progress (`0`..`1`)
 * @param color - Optional hairline color (defaults to warm cream `#fef3c7`)
 * @param innerRadiusPx - Optional starting radius (`0` for filled AoEs, inner safe radius for donuts)
 */
export function drawTimingSweepRing(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  outerRadiusPx: number,
  progress: number,
  color = "#fef3c7",
  innerRadiusPx = 0,
): void {
  const clamped = Math.max(0.02, Math.min(1, progress));
  const sweepR = innerRadiusPx + (outerRadiusPx - innerRadiusPx) * clamped;
  const imminent = clamped >= 0.78;
  ctx.save();
  ctx.strokeStyle = imminent ? "#ffffff" : color;
  ctx.globalAlpha = imminent ? 0.94 : 0.78;
  ctx.lineWidth = imminent ? 3.2 : 2.1;
  ctx.beginPath();
  ctx.arc(cx, cy, Math.max(2, sweepR), 0, Math.PI * 2);
  ctx.stroke();

  if (imminent) {
    ctx.strokeStyle = color;
    ctx.globalAlpha = 0.65;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, Math.max(2, outerRadiusPx), 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Draws a soft feathered radial ground glow with zero hard vector border to
 * boost figure-ground separation for safe zones, punish halos, and live hazards.
 * @param ctx - Canvas 2D rendering context
 * @param cx - Center X in screen pixels
 * @param cy - Center Y in screen pixels
 * @param rx - Horizontal radius in pixels
 * @param ry - Vertical radius in pixels
 * @param colorRgb - Comma-separated RGB triplet (e.g. `"249, 115, 22"`)
 * @param peakAlpha - Center opacity (`0`..`1`)
 */
export function drawGroundGlow(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  colorRgb: string,
  peakAlpha: number,
): void {
  const safeRx = Math.max(2, rx);
  const safeRy = Math.max(2, ry);
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(1, safeRy / safeRx);
  const grad = ctx.createRadialGradient(0, 0, safeRx * 0.08, 0, 0, safeRx);
  grad.addColorStop(0, `rgba(${colorRgb}, ${peakAlpha})`);
  grad.addColorStop(0.58, `rgba(${colorRgb}, ${peakAlpha * 0.42})`);
  grad.addColorStop(1, `rgba(${colorRgb}, 0)`);
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(0, 0, safeRx, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/**
 * Draws the shared hand-painted directional danger lane decal stretching from
 * `fromPx` to `toPx` with fading right-facing chevron arrows rotated to match.
 * Returns `false` when the decal is still decoding.
 * @param ctx - Canvas 2D rendering context
 * @param fromX - Lane start X in screen pixels
 * @param fromY - Lane start Y in screen pixels
 * @param toX - Lane end X in screen pixels
 * @param toY - Lane end Y in screen pixels
 * @param widthPx - Lane thickness in screen pixels
 * @param alpha - Layer opacity
 * @returns True if the sprite was drawn
 */
export function drawPaintedLaneDecal(
  ctx: CanvasRenderingContext2D,
  fromX: number,
  fromY: number,
  toX: number,
  toY: number,
  widthPx: number,
  alpha: number,
): boolean {
  const img = getSharedVfxDecalImage("telegraph-lane");
  if (!img) return false;
  const dx = toX - fromX;
  const dy = toY - fromY;
  const len = Math.max(18, Math.hypot(dx, dy));
  const h = Math.max(26, widthPx * 1.38);
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate((fromX + toX) / 2, (fromY + toY) / 2);
  ctx.rotate(Math.atan2(dy, dx));
  ctx.drawImage(img, -len / 2, -h / 2, len, h);
  ctx.restore();
  return true;
}

const ENEMY_VISUAL_SET_PREFIX = "the-wanderers-enemy-";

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
 * Extracts the canonical enemy/boss visual key (e.g. `"mossroot-golem"`) from a
 * `VisualSetDefinition` ID, returning `undefined` for non-standard or missing sets.
 * @param visualSet - Optional enemy or boss visual set definition
 * @returns Canonical key string or `undefined`
 */
export function extractBossVisualKey(
  visualSet: Pick<VisualSetDefinition, "id"> | undefined,
): string | undefined {
  const id = visualSet?.id;
  if (!id?.startsWith(ENEMY_VISUAL_SET_PREFIX)) return undefined;
  const key = id.slice(ENEMY_VISUAL_SET_PREFIX.length);
  return key.length > 0 ? key : undefined;
}

/**
 * Returns the public asset URL for a registered boss particle slot, or `undefined`
 * if that boss does not yet ship a custom sprite for the slot.
 * @param bossKey - Canonical boss visual key (e.g. `"mossroot-golem"`)
 * @param slot - Target particle slot ID
 * @returns Public path string or `undefined`
 */
export function getBossParticleUrl(
  bossKey: string | undefined,
  slot: BossParticleSlot | string | undefined,
): string | undefined {
  if (!bossKey || !slot) return undefined;
  const entries = BOSS_PARTICLE_PATHS[bossKey];
  if (!entries) return undefined;
  return entries[slot as BossParticleSlot];
}

const registeredParticleKeys = new WeakMap<VisualSetMediaCache, Set<string>>();

/**
 * Lazily queues all shipped particle PNGs for a single boss visual key so they share
 * the 96 MiB LRU cache and load only when entering that boss's biome.
 * @param bossKey - Canonical boss visual key (e.g. `"mossroot-golem"`)
 * @param cache - Target media cache (defaults to `wanderersMediaCache`)
 * @returns Number of particle sprites registered and queued
 */
export function ensureBossParticlesRegistered(
  bossKey: string,
  cache: VisualSetMediaCache = wanderersMediaCache,
): number {
  let seen = registeredParticleKeys.get(cache);
  if (!seen) {
    seen = new Set<string>();
    registeredParticleKeys.set(cache, seen);
  }
  if (seen.has(bossKey)) return 0;

  const entries = BOSS_PARTICLE_PATHS[bossKey];
  if (!entries) return 0;
  const pairs = Object.entries(entries).filter(
    (entry): entry is [string, string] => Boolean(entry[1]),
  );
  if (pairs.length === 0) return 0;

  seen.add(bossKey);
  let count = 0;
  for (const [slot, assetPath] of pairs) {
    const url = resolveFrontendAssetUrl(assetPath);
    cache.registerRendition(`the-wanderers-boss-particle-${bossKey}-${slot}`, {
      publicUrl: url,
    });
    cache.getImage(url);
    count += 1;
  }
  return count;
}

/**
 * Retrieves a decoded boss particle sprite if registered and loaded in `cache`.
 * Always returns `null` when a slot is unauthored or still decoding so renderers
 * fall back cleanly to procedural VFX.
 * @param bossKey - Canonical boss visual key (e.g. `"mossroot-golem"`)
 * @param slot - Target particle slot ID
 * @param cache - Target media cache (defaults to `wanderersMediaCache`)
 * @returns Decoded image element or `null`
 */
export function getBossParticleImage(
  bossKey: string | undefined,
  slot: BossParticleSlot | string | undefined,
  cache: VisualSetMediaCache = wanderersMediaCache,
): CanvasImageSource | null {
  const assetPath = getBossParticleUrl(bossKey, slot);
  if (!assetPath) return null;
  const url = resolveFrontendAssetUrl(assetPath);
  const img = cache.getImage(url);
  if (!img || img.naturalWidth <= 0 || img.naturalHeight <= 0) return null;
  return img as unknown as CanvasImageSource;
}

/** Batch of boss-emitted VFX entities ready to be stamped with their owning boss key. */
export interface BossVfxBatch {
  effects: ActiveAttackEffect[];
  groundHazards: GroundHazard[];
  projectiles: EnemyProjectile[];
}

/**
 * Stamps `visualSourceKey` and inferred `visualParticleSlot` onto projectiles,
 * ground hazards, and attack effects emitted by a boss so canvas renderers can
 * layer that boss's custom `particles/` PNGs cleanly with zero simulation coupling.
 * @param bossKey - Canonical boss visual key extracted via `extractBossVisualKey`
 * @param batch - Mutable or freshly created arrays of emitted VFX objects
 * @returns The same `batch` object (for convenient inline chaining)
 */
export function tagBossVfxOutputs(
  bossKey: string | undefined,
  batch: BossVfxBatch,
): BossVfxBatch {
  if (!bossKey) return batch;

  for (const proj of batch.projectiles) {
    if (proj.visualSourceKey) continue;
    proj.visualSourceKey = bossKey;
    if (!proj.visualParticleSlot && proj.spawnWebOnHit) {
      proj.visualParticleSlot = "bramble-web-projectile";
    }
  }

  for (const hazard of batch.groundHazards) {
    if (hazard.visualSourceKey) continue;
    hazard.visualSourceKey = bossKey;
    if (hazard.visualParticleSlot) continue;
    if (hazard.kind === "web") {
      hazard.visualParticleSlot = "bramble-web-zone";
    } else if (hazard.id.startsWith("bperim-")) {
      hazard.visualParticleSlot = "perimeter-hazard";
    } else if (hazard.id.startsWith("bdashtrail-")) {
      hazard.visualParticleSlot = "dash-trail-patch";
      if (!hazard.trailStyle) {
        if (bossKey.includes("moss") || bossKey.includes("earth")) {
          hazard.trailStyle = "earth-roots";
        } else if (bossKey.includes("frost")) {
          hazard.trailStyle = "frost";
        } else if (bossKey.includes("astral")) {
          hazard.trailStyle = "shadow";
        } else {
          hazard.trailStyle = "fire";
        }
      }
    }
  }

  for (const effect of batch.effects) {
    if (effect.visualSourceKey) continue;
    effect.visualSourceKey = bossKey;
    if (effect.visualParticleSlot) continue;
    if (effect.id.startsWith("bdonut-")) {
      effect.visualParticleSlot = "shockwave-ring";
    } else if (
      effect.id.startsWith("bmeteor-") ||
      effect.id.startsWith("bleap-")
    ) {
      effect.visualParticleSlot = "slam-impact-crater";
    } else if (effect.id.startsWith("bwebfx-")) {
      effect.visualParticleSlot = "moss-leaf-puff";
    }
  }

  return batch;
}
