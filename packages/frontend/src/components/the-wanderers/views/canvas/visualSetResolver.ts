import {
  type AssetRenditionRecord,
  type VisualFrameRect,
  type VisualNormalizedPoint,
  type VisualSetDefinition,
  type VisualSlotBinding,
  type VisualSocketName,
  WANDERERS_MIN_FRAME_DURATION_MS,
} from "@resync-game-framework/api";

/** Default LRU budget. Floor 1 alone uses ~263 MiB before co-op forms and skill art. */
export const DEFAULT_MEDIA_CACHE_MAX_BYTES = 320 * 1024 * 1024;

/** Supported animation playback modes for visual slot frames. */
export type VisualLoopMode = "loop" | "once" | "ping-pong";

/** Supported still-image motion presets when artwork has a single frame or motion hint. */
export type VisualMotionState = "idle" | "walk" | "attack" | "hit" | "death";

/** Lifecycle state of one cached media entry. */
export type MediaCacheEntryStatus = "loading" | "ready" | "error";

/** Minimal image interface satisfied by `HTMLImageElement` and lightweight test fakes. */
export interface VisualMediaImageLike {
  crossOrigin: string | null;
  naturalHeight: number;
  naturalWidth: number;
  onerror: ((event?: unknown) => void) | null;
  onload: ((event?: unknown) => void) | null;
  src: string;
}

/** Storage/public URL source descriptor for resolving a rendition to a safe URL. */
export interface RenditionMediaSource {
  publicUrl?: string;
  storageKey?: string;
}

/** Diagnostic counters returned by `VisualSetMediaCache.getStats()`. */
export interface VisualSetCacheStats {
  entryCount: number;
  errors: number;
  estimatedBytes: number;
  hits: number;
  maxBytes: number;
  misses: number;
}

/** Configuration options for constructing a `VisualSetMediaCache`. */
export interface VisualSetMediaCacheOptions {
  /** Optional image factory for deterministic testing (defaults to `new Image()` in browsers). */
  createImage?: () => VisualMediaImageLike;
  /** Optional backend origin override (defaults to `NEXT_PUBLIC_API_CLIENT_URL`). */
  defaultBackendOrigin?: string;
  /** Maximum estimated decoded RGBA bytes retained before LRU eviction. */
  maxBytes?: number;
}

/** Subtle transform offsets produced by `computeStillMotionTransform`. */
export interface StillMotionTransform {
  offsetX: number;
  offsetY: number;
  rotationRad: number;
  scaleX: number;
  scaleY: number;
}

/** Computed draw rectangle, source crop, mirror flag, and socket projector for a frame. */
export interface SpriteDrawGeometry {
  /** Draw height in screen pixels (derived from world scale and `ppu`). */
  drawHeight: number;
  /** Draw width in screen pixels (preserving source frame aspect ratio). */
  drawWidth: number;
  /** Top-left X offset relative to the anchor pivot point (in local space). */
  drawX: number;
  /** Top-left Y offset relative to the anchor pivot point (in local space). */
  drawY: number;
  /** Whether horizontal mirroring should be applied around the pivot. */
  mirrorX: boolean;
  /** Anchor pivot X in scaled pixel space (`worldX * ppu`). */
  pivotX: number;
  /** Anchor pivot Y in scaled pixel space (`worldY * ppu`). */
  pivotY: number;
  /** Projects a named socket in normalized frame space into pixel space around the anchor. */
  socketToScreen: (socket: VisualSocketName) => { x: number; y: number } | null;
  sourceHeight: number;
  sourceWidth: number;
  sourceX: number;
  sourceY: number;
}

/** Options accepted by `drawVisualSetSlot`. */
export interface DrawVisualSetSlotOptions {
  /** Additional opacity multiplier combined with `slot.opacity` (default `1`). */
  alpha?: number;
  /** Optional cache instance (defaults to `wanderersMediaCache`). */
  cache?: VisualSetMediaCache;
  /** Fallback slot id consulted when `slotName` is absent. */
  defaultSlot?: string;
  /** Animation playback clock in milliseconds (default `0`). */
  elapsedMs?: number;
  /** Horizontal facing sign (`< 0` left, `> 0` right, `0` neutral; default `1`). */
  facingDirX?: number;
  /** Playback mode override; defaults to `"loop"` when `slot.loop` is true, else `"once"`. */
  loopMode?: VisualLoopMode;
  /** Optional still-image motion preset (applied when provided or single-frame). */
  motionState?: VisualMotionState;
  /** Pixels per world unit (including active camera zoom). */
  ppu: number;
  /** When `true`, suppresses motion offsets/tilt/breathing so transforms stay neutral. */
  reducedMotion?: boolean;
  /** Explicit URL override bypassing the rendition registry lookup. */
  renditionUrl?: string | null;
  /** Additional rotation around the pivot in radians (default `0`). */
  rotationRad?: number;
  /** Target height in world units; overrides `slot.scale` without affecting hitboxes. */
  scaleWorldUnits?: number;
  /** Pre-projected screen X coordinate of the entity anchor pivot. */
  screenX: number;
  /** Pre-projected screen Y coordinate of the entity anchor pivot. */
  screenY: number;
  /** Continuous clock in seconds driving still-image motion (default `0`). */
  timeSeconds?: number;
}

interface MediaCacheEntry {
  settled: Promise<void>;
  finish: () => void;
  estimatedBytes: number;
  image: VisualMediaImageLike;
  status: MediaCacheEntryStatus;
  url: string;
}

const UNSAFE_SCHEME_PATTERN = /^(?:data|javascript|vbscript|blob|file):/i;
const HTTP_ORIGIN_PATTERN = /^https?:\/\//i;
const PROTOCOL_PATTERN = /^[a-z][a-z\d+\-.]*:/i;

/**
 * Checks whether a raw path string contains null bytes, backslashes, or traversal segments.
 * @param value - Raw URL or storage key string
 * @returns `true` when path traversal or dangerous separators are detected
 */
function hasUnsafePathSequence(value: string): boolean {
  if (value.includes("\0") || value.includes("\\")) {
    return true;
  }
  const normalized = value.toLowerCase();
  if (normalized.includes("%2e%2e") || normalized.includes("%5c")) {
    return true;
  }
  const segments = value.split("?")[0]?.split("#")[0]?.split("/") ?? [];
  for (const segment of segments) {
    if (segment === "..") {
      return true;
    }
  }
  return false;
}

/**
 * Validates and resolves a rendition `storageKey`, `publicUrl`, or raw URL to a safe HTTP/static URL.
 * Rejects `data:` URLs, dangerous schemes, and path traversal sequences.
 * @param source - Storage key / public URL object or raw URL string
 * @param backendOrigin - Optional API origin (defaults to `NEXT_PUBLIC_API_CLIENT_URL`)
 * @returns Safe resolved URL string, or `null` when missing or rejected
 */
export function resolveMediaUrl(
  source: RenditionMediaSource | string | null | undefined,
  backendOrigin = process.env.NEXT_PUBLIC_API_CLIENT_URL ?? "",
): string | null {
  if (!source) {
    return null;
  }

  const trimmedOrigin = backendOrigin.trim().replace(/\/+$/, "");
  const origin = HTTP_ORIGIN_PATTERN.test(trimmedOrigin) ? trimmedOrigin : "";

  if (typeof source === "string") {
    return normalizeCandidateUrl(source, origin, false);
  }

  if (source.publicUrl !== undefined && source.publicUrl.trim().length > 0) {
    return normalizeCandidateUrl(source.publicUrl, origin, false);
  }

  if (source.storageKey !== undefined && source.storageKey.trim().length > 0) {
    return normalizeCandidateUrl(source.storageKey, origin, true);
  }

  return null;
}

/**
 * Normalizes a single candidate URL or relative storage key against an optional backend origin.
 * @param rawValue - Candidate URL or storage key
 * @param origin - Trimmed backend origin with no trailing slash
 * @param isStorageKey - When `true`, prefixes relative paths with `/static/`
 * @returns Safe resolved URL string, or `null` if invalid
 */
function normalizeCandidateUrl(
  rawValue: string,
  origin: string,
  isStorageKey: boolean,
): string | null {
  const trimmed = rawValue.trim();
  if (trimmed.length === 0) {
    return null;
  }
  if (UNSAFE_SCHEME_PATTERN.test(trimmed)) {
    return null;
  }
  if (hasUnsafePathSequence(trimmed)) {
    return null;
  }

  if (HTTP_ORIGIN_PATTERN.test(trimmed)) {
    return isStorageKey ? null : trimmed;
  }

  if (PROTOCOL_PATTERN.test(trimmed)) {
    return null;
  }

  if (isStorageKey) {
    if (trimmed.startsWith("/")) {
      return null;
    }
    const staticPath = trimmed.startsWith("static/")
      ? `/${trimmed}`
      : `/static/${trimmed}`;
    return origin.length > 0 ? `${origin}${staticPath}` : staticPath;
  }

  if (trimmed.startsWith("//")) {
    return null;
  }

  const path = trimmed.startsWith("/") ? trimmed : `/${trimmed}`;
  return origin.length > 0 ? `${origin}${path}` : path;
}

/**
 * Estimates decoded RGBA buffer size in bytes for a loaded image.
 * @param image - Image-like element exposing `naturalWidth` and `naturalHeight`
 * @returns Estimated RGBA byte count (`>= 0`)
 */
function estimateImageRgbaBytes(image: VisualMediaImageLike): number {
  const w = Math.max(0, Math.floor(image.naturalWidth));
  const h = Math.max(0, Math.floor(image.naturalHeight));
  return w * h * 4;
}

let gpuWarmupCtx: CanvasRenderingContext2D | null = null;

/**
 * Forces the browser 2D compositor to upload a decoded image texture to the GPU
 * during background preload so the first `drawImage` on a `hit` or `attack`
 * frame does not stall combat rendering.
 * @param image - Decoded image candidate
 */
function warmGpuTextureUpload(image: VisualMediaImageLike): void {
  if (
    typeof document === "undefined" ||
    typeof HTMLImageElement === "undefined" ||
    !(image instanceof HTMLImageElement) ||
    image.naturalWidth <= 0 ||
    image.naturalHeight <= 0
  ) {
    return;
  }
  try {
    if (!gpuWarmupCtx) {
      const scratch = document.createElement("canvas");
      scratch.width = 1;
      scratch.height = 1;
      gpuWarmupCtx = scratch.getContext("2d");
    }
    gpuWarmupCtx?.drawImage(image, 0, 0, 1, 1, 0, 0, 1, 1);
  } catch {
    // Ignore tainted/detached canvas environments.
  }
}

/**
 * Creates a default browser `HTMLImageElement` when running in a DOM environment.
 * @returns New image instance, or `null` during SSR
 */
function defaultCreateImage(): VisualMediaImageLike | null {
  if (typeof Image === "undefined") {
    return null;
  }
  return new Image() as unknown as VisualMediaImageLike;
}

/**
 * Bounded LRU texture cache and rendition URL registry for Wanderers visual sets.
 * Never performs synchronous network fetches or decoding inside draw calls.
 */
export class VisualSetMediaCache {
  private readonly createImageFn: () => VisualMediaImageLike | null;
  private readonly defaultBackendOrigin: string;
  private readonly entries = new Map<string, MediaCacheEntry>();
  private batch?: Set<Promise<void>>;
  private readonly maxBytes: number;

  /** Collects unique decode completions requested synchronously, including cache hits and in-flight loads. */
  public collectLoads(register: () => void): Promise<void>[] {
    const loads = new Set<Promise<void>>();
    this.batch = loads;
    try {
      register();
    } finally {
      this.batch = undefined;
    }
    return [...loads];
  }

  private readonly renditions = new Map<string, RenditionMediaSource>();
  private errors = 0;
  private estimatedBytes = 0;
  private hits = 0;
  private misses = 0;

  /**
   * Creates a new bounded media cache.
   * @param options - Optional byte budget, image factory, and backend origin override
   */
  public constructor(options: VisualSetMediaCacheOptions = {}) {
    const rawBudget = options.maxBytes ?? DEFAULT_MEDIA_CACHE_MAX_BYTES;
    this.maxBytes =
      Number.isFinite(rawBudget) && rawBudget >= 0
        ? Math.floor(rawBudget)
        : DEFAULT_MEDIA_CACHE_MAX_BYTES;
    this.createImageFn = options.createImage ?? defaultCreateImage;
    this.defaultBackendOrigin =
      options.defaultBackendOrigin ??
      process.env.NEXT_PUBLIC_API_CLIENT_URL ??
      "";
  }

  /**
   * Registers a single rendition's storage key and/or public URL for slot lookup.
   * @param renditionId - Stable opaque rendition identifier referenced by `VisualSlotBinding.renditionId`
   * @param source - Relative `storageKey` and/or `publicUrl`
   */
  public registerRendition(
    renditionId: string,
    source: RenditionMediaSource,
  ): void {
    const id = renditionId.trim();
    if (id.length === 0) {
      return;
    }
    this.renditions.set(id, {
      publicUrl: source.publicUrl,
      storageKey: source.storageKey,
    });
  }

  /**
   * Batch-registers rendition records (e.g. from a published `ContentReleaseManifest`).
   * @param records - Rendition records exposing `id`, `storageKey`, and optional `publicUrl`
   */
  public registerRenditions(
    records: readonly Pick<
      AssetRenditionRecord,
      "id" | "publicUrl" | "storageKey"
    >[],
  ): void {
    for (const record of records) {
      this.registerRendition(record.id, {
        publicUrl: record.publicUrl,
        storageKey: record.storageKey,
      });
    }
  }

  /**
   * Resolves a registered `renditionId` into a safe loadable URL.
   * @param renditionId - Rendition identifier from `VisualSlotBinding`
   * @param backendOrigin - Optional backend origin override
   * @returns Safe URL string, or `null` when unregistered or unsafe
   */
  public resolveRenditionUrl(
    renditionId: string,
    backendOrigin?: string,
  ): string | null {
    const source = this.renditions.get(renditionId);
    if (!source) {
      return null;
    }
    return resolveMediaUrl(source, backendOrigin ?? this.defaultBackendOrigin);
  }

  /**
   * Returns a decoded image if cached and ready, otherwise schedules an async load once
   * with `crossOrigin = "anonymous"` and returns `null` so procedural fallback renders cleanly.
   * @param source - Raw URL string or rendition media source object
   * @param backendOrigin - Optional backend origin override
   * @returns Ready image element, or `null` when loading, missing, invalid, or errored
   */
  public getImage(
    source: RenditionMediaSource | string | null | undefined,
    backendOrigin?: string,
  ): VisualMediaImageLike | null {
    if (!source) {
      return null;
    }
    const resolvedUrl = resolveMediaUrl(
      source,
      backendOrigin ?? this.defaultBackendOrigin,
    );
    if (!resolvedUrl) {
      this.errors += 1;
      return null;
    }

    const existing = this.entries.get(resolvedUrl);
    if (existing) {
      this.batch?.add(existing.settled);
      // Promote to most-recently-used position.
      this.entries.delete(resolvedUrl);
      this.entries.set(resolvedUrl, existing);
      if (existing.status === "ready") {
        this.hits += 1;
        return existing.image;
      }
      if (existing.status === "error") {
        this.errors += 1;
        return null;
      }
      this.misses += 1;
      return null;
    }

    const image = this.createImageFn();
    if (!image) {
      this.misses += 1;
      return null;
    }

    this.misses += 1;
    let finish!: () => void;
    const settled = new Promise<void>((resolve) => {
      finish = resolve;
    });
    this.batch?.add(settled);
    const entry: MediaCacheEntry = {
      estimatedBytes: 0,
      finish,
      image,
      settled,
      status: "loading",
      url: resolvedUrl,
    };
    this.entries.set(resolvedUrl, entry);

    const markReady = () => {
      if (this.entries.get(resolvedUrl) !== entry) {
        return;
      }
      warmGpuTextureUpload(image);
      const nextBytes = estimateImageRgbaBytes(image);
      this.estimatedBytes =
        this.estimatedBytes - entry.estimatedBytes + nextBytes;
      entry.estimatedBytes = nextBytes;
      entry.status = "ready";
      finish();
      // Refresh MRU order upon decode completion and enforce byte budget.
      this.entries.delete(resolvedUrl);
      this.entries.set(resolvedUrl, entry);
      this.evictToBudget();
    };
    image.crossOrigin = "anonymous";
    image.onload = () => {
      const decodable = image as VisualMediaImageLike & {
        decode?: () => Promise<void>;
      };
      if (typeof decodable.decode === "function") {
        // Pre-decode RGBA pixels off the main thread so the first `drawImage`
        // on a 1920x272 sprite strip never stalls a 60fps combat frame.
        void decodable.decode().then(markReady, markReady);
        return;
      }
      markReady();
    };
    image.onerror = () => {
      if (this.entries.get(resolvedUrl) !== entry) {
        return;
      }
      this.estimatedBytes -= entry.estimatedBytes;
      entry.estimatedBytes = 0;
      entry.status = "error";
      finish();
      this.errors += 1;
    };
    image.src = resolvedUrl;

    return entry.status === "ready" ? entry.image : null;
  }

  /**
   * Kicks off background image loads for all registered slots (and fallback icon) in a visual set.
   * @param visualSet - Visual set definition to preload
   * @param backendOrigin - Optional backend origin override
   * @returns Number of valid slot URLs touched
   */
  public preloadVisualSet(
    visualSet: VisualSetDefinition | null | undefined,
    backendOrigin?: string,
  ): number {
    if (!visualSet) {
      return 0;
    }
    const seen = new Set<string>();
    const targetOrigin = backendOrigin ?? this.defaultBackendOrigin;

    for (const slot of visualSet.slots) {
      const url = this.resolveRenditionUrl(slot.renditionId, targetOrigin);
      if (!url || seen.has(url)) {
        continue;
      }
      seen.add(url);
      this.getImage(url, targetOrigin);
    }

    if (visualSet.fallbackIconRenditionId) {
      const iconUrl = this.resolveRenditionUrl(
        visualSet.fallbackIconRenditionId,
        targetOrigin,
      );
      if (iconUrl && !seen.has(iconUrl)) {
        seen.add(iconUrl);
        this.getImage(iconUrl, targetOrigin);
      }
    }

    return seen.size;
  }

  /**
   * Evicts least-recently-used decoded entries until estimated bytes fit within `maxBytes`.
   * @returns Number of cache entries evicted
   */
  public evictToBudget(): number {
    let evicted = 0;
    if (this.estimatedBytes <= this.maxBytes) {
      return evicted;
    }

    for (const [key, entry] of this.entries) {
      if (this.estimatedBytes <= this.maxBytes) {
        break;
      }
      if (entry.estimatedBytes <= 0) {
        continue;
      }
      this.entries.delete(key);
      this.estimatedBytes = Math.max(
        0,
        this.estimatedBytes - entry.estimatedBytes,
      );
      evicted += 1;
    }

    return evicted;
  }

  /**
   * Clears all cached media entries and resets cache accounting counters.
   */
  public clear(): void {
    for (const entry of this.entries.values()) entry.finish();
    this.entries.clear();
    this.estimatedBytes = 0;
    this.hits = 0;
    this.misses = 0;
    this.errors = 0;
  }

  /**
   * Returns a snapshot of current cache occupancy, byte usage, and hit/miss/error counts.
   * @returns Snapshot of cache statistics
   */
  public getStats(): VisualSetCacheStats {
    return {
      entryCount: this.entries.size,
      errors: this.errors,
      estimatedBytes: this.estimatedBytes,
      hits: this.hits,
      maxBytes: this.maxBytes,
      misses: this.misses,
    };
  }
}

/** Shared default texture cache singleton for The Wanderers canvas renderers. */
export const wanderersMediaCache = new VisualSetMediaCache();

/**
 * Resolves a slot binding by exact `slotId` (or `clipName`), falling back to `defaultSlot`,
 * conventional `"idle"` / `"default"`, or the first available slot.
 * @param visualSet - Candidate visual set definition
 * @param slotName - Desired logical slot name (e.g. `"idle"`, `"walk"`, `"attack"`, `"death"`)
 * @param defaultSlot - Optional fallback slot identifier
 * @returns Matching `VisualSlotBinding`, or `null` if the visual set has no slots
 */
export function resolveVisualSlot(
  visualSet: VisualSetDefinition | null | undefined,
  slotName?: string,
  defaultSlot?: string,
): VisualSlotBinding | null {
  if (!visualSet || visualSet.slots.length === 0) {
    return null;
  }

  if (slotName) {
    const exactId = visualSet.slots.find((slot) => slot.slotId === slotName);
    if (exactId) {
      return exactId;
    }
    const exactClip = visualSet.slots.find(
      (slot) => slot.clipName === slotName,
    );
    if (exactClip) {
      return exactClip;
    }
  }

  if (defaultSlot) {
    const explicitFallback = visualSet.slots.find(
      (slot) => slot.slotId === defaultSlot || slot.clipName === defaultSlot,
    );
    if (explicitFallback) {
      return explicitFallback;
    }
  }

  const idleFallback = visualSet.slots.find(
    (slot) => slot.slotId === "idle" || slot.slotId === "default",
  );
  if (idleFallback) {
    return idleFallback;
  }

  return visualSet.slots[0] ?? null;
}

/**
 * Sanitizes a frame duration in milliseconds against the Wanderers minimum floor.
 * @param rawDurationMs - Authored frame duration in milliseconds
 * @returns Finite positive duration (`>= 16ms`)
 */
function sanitizeFrameDurationMs(rawDurationMs: number): number {
  if (
    !Number.isFinite(rawDurationMs) ||
    rawDurationMs < WANDERERS_MIN_FRAME_DURATION_MS
  ) {
    return WANDERERS_MIN_FRAME_DURATION_MS;
  }
  return rawDurationMs;
}

/**
 * Selects the active frame index for `elapsedMs` under `"loop"`, `"once"`, or `"ping-pong"` playback.
 * @param frames - Ordered animation frames with millisecond durations
 * @param elapsedMs - Elapsed animation time in milliseconds
 * @param loopMode - Playback wrapping mode (`"loop" | "once" | "ping-pong"`)
 * @returns Zero-based frame index clamped within `[0, Math.max(0, frames.length - 1)]`
 */
export function selectVisualFrameIndex(
  frames: readonly VisualFrameRect[],
  elapsedMs: number,
  loopMode: VisualLoopMode = "loop",
): number {
  const count = frames.length;
  if (count <= 1) {
    return 0;
  }

  const time = Number.isFinite(elapsedMs) ? Math.max(0, elapsedMs) : 0;
  const durations = frames.map((frame) =>
    sanitizeFrameDurationMs(frame.durationMs),
  );

  if (loopMode === "ping-pong") {
    const sequence: number[] = [];
    for (let i = 0; i < count; i += 1) {
      sequence.push(i);
    }
    for (let i = count - 2; i >= 1; i -= 1) {
      sequence.push(i);
    }
    let cycleMs = 0;
    for (const frameIdx of sequence) {
      cycleMs += durations[frameIdx] ?? WANDERERS_MIN_FRAME_DURATION_MS;
    }
    const wrapped = time % Math.max(1, cycleMs);
    let cursor = 0;
    for (const frameIdx of sequence) {
      cursor += durations[frameIdx] ?? WANDERERS_MIN_FRAME_DURATION_MS;
      if (wrapped < cursor) {
        return frameIdx;
      }
    }
    return sequence[sequence.length - 1] ?? 0;
  }

  let totalMs = 0;
  for (const duration of durations) {
    totalMs += duration;
  }

  if (loopMode === "once") {
    if (time >= totalMs) {
      return count - 1;
    }
    let cursor = 0;
    for (let i = 0; i < count; i += 1) {
      cursor += durations[i] ?? WANDERERS_MIN_FRAME_DURATION_MS;
      if (time < cursor) {
        return i;
      }
    }
    return count - 1;
  }

  const wrapped = time % Math.max(1, totalMs);
  let cursor = 0;
  for (let i = 0; i < count; i += 1) {
    cursor += durations[i] ?? WANDERERS_MIN_FRAME_DURATION_MS;
    if (wrapped < cursor) {
      return i;
    }
  }
  return 0;
}

const NEUTRAL_MOTION_TRANSFORM: StillMotionTransform = {
  offsetX: 0,
  offsetY: 0,
  rotationRad: 0,
  scaleX: 1,
  scaleY: 1,
};

/**
 * Computes subtle procedural motion offsets for single-frame or still artwork.
 * Always returns a neutral transform when `reducedMotion` is `true`.
 * @param motionState - Active motion state (`"idle" | "walk" | "attack" | "hit" | "death"`)
 * @param timeSeconds - Continuous animation clock in seconds
 * @param reducedMotion - When `true`, disables all animated motion
 * @returns Transform offsets and scale factors centered on the sprite pivot
 */
export function computeStillMotionTransform(
  motionState: VisualMotionState,
  timeSeconds: number,
  reducedMotion = false,
): StillMotionTransform {
  if (reducedMotion) {
    return { ...NEUTRAL_MOTION_TRANSFORM };
  }

  const t = Number.isFinite(timeSeconds) ? timeSeconds : 0;

  if (motionState === "walk") {
    const wave = Math.sin(t * 9.5);
    return {
      offsetX: 0,
      offsetY: -Math.abs(wave) * 5,
      rotationRad: wave * 0.06,
      scaleX: 1 + Math.abs(wave) * 0.03,
      scaleY: 1 - Math.abs(wave) * 0.03,
    };
  }

  if (motionState === "attack") {
    return {
      offsetX: Math.sin(t * 14) * 3,
      offsetY: -1,
      rotationRad: 0.14,
      scaleX: 1.08,
      scaleY: 0.94,
    };
  }

  if (motionState === "hit") {
    return {
      offsetX: Math.sin(t * 60) * 3.5,
      offsetY: 0,
      rotationRad: -0.09,
      scaleX: 1.12,
      scaleY: 0.88,
    };
  }

  if (motionState === "death") {
    return {
      offsetX: 0,
      offsetY: 4,
      rotationRad: 0.45,
      scaleX: 1.06,
      scaleY: 0.72,
    };
  }

  // Default: gentle idle breathing
  const breath = Math.sin(t * 2.6);
  return {
    offsetX: 0,
    offsetY: 0,
    rotationRad: 0,
    scaleX: 1 - breath * 0.018,
    scaleY: 1 + breath * 0.03,
  };
}

/**
 * Determines whether a slot should be mirrored horizontally around its pivot.
 * Never mirrors when `visualSet.allowMirrorX` or `slot.allowMirrorX` is `false`.
 * @param visualSet - Owning visual set definition
 * @param slot - Active visual slot binding
 * @param facingDirX - Desired horizontal facing direction (`< 0` left, `> 0` right)
 * @returns `true` only when mirroring is allowed and source facing opposes `facingDirX`
 */
function shouldMirrorSlotX(
  visualSet: VisualSetDefinition,
  slot: VisualSlotBinding,
  facingDirX: number,
): boolean {
  if (!visualSet.allowMirrorX || !slot.allowMirrorX) {
    return false;
  }
  if (slot.facing === "omni" || facingDirX === 0) {
    return false;
  }
  if (slot.facing === "right" && facingDirX < 0) {
    return true;
  }
  if (slot.facing === "left" && facingDirX > 0) {
    return true;
  }
  return false;
}

/**
 * Resolves a socket's pixel coordinate relative to the sprite anchor pivot.
 * @param socketPoint - Normalized socket coordinates in `[0, 1]`
 * @param pivot - Normalized pivot coordinates in `[0, 1]`
 * @param drawWidth - Rendered width in pixels
 * @param drawHeight - Rendered height in pixels
 * @param mirrorX - Whether the sprite is mirrored horizontally around the pivot
 * @param pivotX - Anchor X in pixel space
 * @param pivotY - Anchor Y in pixel space
 * @returns Projected pixel coordinate for the socket
 */
function projectSocketPoint(
  socketPoint: VisualNormalizedPoint,
  pivot: VisualNormalizedPoint,
  drawWidth: number,
  drawHeight: number,
  mirrorX: boolean,
  pivotX: number,
  pivotY: number,
): { x: number; y: number } {
  const localX = (socketPoint.x - pivot.x) * drawWidth;
  const localY = (socketPoint.y - pivot.y) * drawHeight;
  return {
    x: pivotX + (mirrorX ? -localX : localX),
    y: pivotY + localY,
  };
}

/**
 * Computes source crop, pivot-anchored draw dimensions, mirroring, and socket projection
 * for rendering one frame of a visual slot. Never modifies hitboxes or gameplay radii.
 * @param visualSet - Owning visual set definition
 * @param slot - Resolved visual slot binding
 * @param frame - Selected source frame rectangle
 * @param worldX - World X coordinate of the entity anchor
 * @param worldY - World Y coordinate of the entity anchor
 * @param ppu - Pixels per world unit (including zoom)
 * @param facingDirX - Desired horizontal facing sign (`< 0` left, `> 0` right)
 * @param scaleWorldUnits - Optional height override in world units (defaults to `slot.scale ?? 1`)
 * @returns Pivot-relative draw geometry and socket projector
 */
export function computeSpriteDrawGeometry(
  visualSet: VisualSetDefinition,
  slot: VisualSlotBinding,
  frame: VisualFrameRect,
  worldX: number,
  worldY: number,
  ppu: number,
  facingDirX: number,
  scaleWorldUnits?: number,
): SpriteDrawGeometry {
  const safePpu = Number.isFinite(ppu) && ppu > 0 ? ppu : 1;
  const sourceWidth = Math.max(
    1,
    Number.isFinite(frame.width) ? frame.width : 1,
  );
  const sourceHeight = Math.max(
    1,
    Number.isFinite(frame.height) ? frame.height : 1,
  );
  const sourceX = Math.max(0, Number.isFinite(frame.x) ? frame.x : 0);
  const sourceY = Math.max(0, Number.isFinite(frame.y) ? frame.y : 0);

  let effectiveWorldHeight = 1;
  if (
    scaleWorldUnits !== undefined &&
    Number.isFinite(scaleWorldUnits) &&
    scaleWorldUnits > 0
  ) {
    effectiveWorldHeight = scaleWorldUnits;
  } else if (
    slot.scale !== undefined &&
    Number.isFinite(slot.scale) &&
    slot.scale > 0
  ) {
    effectiveWorldHeight = slot.scale;
  }

  const aspect = sourceWidth / sourceHeight;
  const drawHeight = effectiveWorldHeight * safePpu;
  const drawWidth = drawHeight * aspect;
  const pivotX = worldX * safePpu;
  const pivotY = worldY * safePpu;
  const drawX = -slot.pivot.x * drawWidth;
  const drawY = -slot.pivot.y * drawHeight;
  const mirrorX = shouldMirrorSlotX(visualSet, slot, facingDirX);

  return {
    drawHeight,
    drawWidth,
    drawX,
    drawY,
    mirrorX,
    pivotX,
    pivotY,
    socketToScreen: (socket: VisualSocketName) => {
      const point = slot.sockets?.[socket];
      if (!point) {
        return null;
      }
      return projectSocketPoint(
        point,
        slot.pivot,
        drawWidth,
        drawHeight,
        mirrorX,
        pivotX,
        pivotY,
      );
    },
    sourceHeight,
    sourceWidth,
    sourceX,
    sourceY,
  };
}

/**
 * Draws a visual set slot onto a Canvas 2D context if its media is already loaded and ready.
 * Never blocks or decodes synchronously; returns `false` when missing/loading/error so callers
 * seamlessly execute their existing procedural fallback.
 * @param ctx - Canvas 2D rendering context
 * @param visualSet - Optional visual set definition attached to an entity
 * @param slotName - Logical slot name to render (e.g. `"idle"`, `"walk"`, `"attack"`, `"death"`)
 * @param options - Anchor screen coordinates, scale, playback clock, motion, and cache options
 * @returns `true` if a ready image was drawn, `false` otherwise
 */
export function drawVisualSetSlot(
  ctx: CanvasRenderingContext2D,
  visualSet: VisualSetDefinition | null | undefined,
  slotName: string,
  options: DrawVisualSetSlotOptions,
): boolean {
  if (!visualSet) {
    return false;
  }

  const slot = resolveVisualSlot(visualSet, slotName, options.defaultSlot);
  if (!slot || slot.frames.length === 0) {
    return false;
  }

  const cache = options.cache ?? wanderersMediaCache;
  const resolvedUrl =
    options.renditionUrl !== undefined
      ? resolveMediaUrl(options.renditionUrl)
      : cache.resolveRenditionUrl(slot.renditionId);
  if (!resolvedUrl) {
    return false;
  }

  const image = cache.getImage(resolvedUrl);
  if (!image || image.naturalWidth <= 0 || image.naturalHeight <= 0) {
    return false;
  }

  let loopMode: VisualLoopMode = slot.loop ? "loop" : "once";
  if (options.loopMode !== undefined) {
    loopMode = options.loopMode;
  }

  const frameIndex = selectVisualFrameIndex(
    slot.frames,
    options.elapsedMs ?? 0,
    loopMode,
  );
  const frame = slot.frames[frameIndex] ?? slot.frames[0];
  if (!frame) {
    return false;
  }

  const geometry = computeSpriteDrawGeometry(
    visualSet,
    slot,
    frame,
    0,
    0,
    options.ppu,
    options.facingDirX ?? 1,
    options.scaleWorldUnits,
  );

  const shouldApplyMotion =
    options.motionState !== undefined || slot.frames.length <= 1;
  const motion = shouldApplyMotion
    ? computeStillMotionTransform(
        options.motionState ?? "idle",
        options.timeSeconds ?? 0,
        options.reducedMotion ?? false,
      )
    : NEUTRAL_MOTION_TRANSFORM;

  const slotOpacity =
    slot.opacity !== undefined && Number.isFinite(slot.opacity)
      ? Math.max(0, Math.min(1, slot.opacity))
      : 1;
  const optionAlpha =
    options.alpha !== undefined && Number.isFinite(options.alpha)
      ? Math.max(0, Math.min(1, options.alpha))
      : 1;
  const finalAlpha = slotOpacity * optionAlpha;
  if (finalAlpha <= 0) {
    return true;
  }

  const sx = Math.min(geometry.sourceX, Math.max(0, image.naturalWidth - 1));
  const sy = Math.min(geometry.sourceY, Math.max(0, image.naturalHeight - 1));
  const sw = Math.max(
    1,
    Math.min(geometry.sourceWidth, image.naturalWidth - sx),
  );
  const sh = Math.max(
    1,
    Math.min(geometry.sourceHeight, image.naturalHeight - sy),
  );

  const scaleX = geometry.mirrorX ? -motion.scaleX : motion.scaleX;

  ctx.save();
  ctx.globalAlpha *= finalAlpha;
  ctx.translate(
    options.screenX + motion.offsetX,
    options.screenY + motion.offsetY,
  );
  ctx.rotate((options.rotationRad ?? 0) + motion.rotationRad);
  ctx.scale(scaleX, motion.scaleY);
  ctx.drawImage(
    image as CanvasImageSource,
    sx,
    sy,
    sw,
    sh,
    geometry.drawX,
    geometry.drawY,
    geometry.drawWidth,
    geometry.drawHeight,
  );
  ctx.restore();

  return true;
}
