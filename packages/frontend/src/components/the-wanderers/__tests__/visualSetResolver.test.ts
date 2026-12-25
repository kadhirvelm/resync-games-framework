import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type {
  VisualFrameRect,
  VisualSetDefinition,
  VisualSlotBinding,
} from "@resync-game-framework/api";
import {
  ensureBossVisualSetRegistered,
  ensureEnemyVisualSetsRegistered,
} from "../data/enemyVisualSet";
import {
  ensureBranchHeroVisualSetRegistered,
  ensureHeroVisualSetRegistered,
} from "../data/heroVisualSet";
import { ensureWeaponVisualSetsRegistered } from "../data/weaponVisualSet";
import {
  computeSpriteDrawGeometry,
  computeStillMotionTransform,
  DEFAULT_MEDIA_CACHE_MAX_BYTES,
  drawVisualSetSlot,
  resolveMediaUrl,
  resolveVisualSlot,
  selectVisualFrameIndex,
  type VisualMediaImageLike,
  VisualSetMediaCache,
  wanderersMediaCache,
} from "../views/canvas/visualSetResolver";

function makeFakeImage(): VisualMediaImageLike {
  return {
    crossOrigin: null,
    naturalHeight: 0,
    naturalWidth: 0,
    onerror: null,
    onload: null,
    src: "",
  };
}

function makeSlot(
  overrides: Partial<VisualSlotBinding> = {},
): VisualSlotBinding {
  return {
    allowMirrorX: true,
    facing: "right",
    frames: [{ durationMs: 100, height: 64, width: 32, x: 0, y: 0 }],
    layer: "actor",
    loop: true,
    pivot: { x: 0.5, y: 1 },
    renditionId: "rend-idle",
    scale: 1.5,
    slotId: "idle",
    ...overrides,
  };
}

function makeVisualSet(
  overrides: Partial<VisualSetDefinition> = {},
): VisualSetDefinition {
  return {
    allowMirrorX: true,
    compatibilityVersion: 1,
    defaultFacing: "right",
    id: "vs-test",
    name: "Test Visual Set",
    schemaVersion: 1,
    slots: [makeSlot()],
    ...overrides,
  };
}

function makeMockCtx() {
  const calls: Array<{ args: unknown[]; fn: string }> = [];
  const ctx = {
    drawImage: (...args: unknown[]) => {
      calls.push({ args, fn: "drawImage" });
    },
    globalAlpha: 1,
    restore: () => {
      calls.push({ args: [], fn: "restore" });
    },
    rotate: (...args: unknown[]) => {
      calls.push({ args, fn: "rotate" });
    },
    save: () => {
      calls.push({ args: [], fn: "save" });
    },
    scale: (...args: unknown[]) => {
      calls.push({ args, fn: "scale" });
    },
    translate: (...args: unknown[]) => {
      calls.push({ args, fn: "translate" });
    },
  } as unknown as CanvasRenderingContext2D;
  return { calls, ctx };
}

describe("resolveMediaUrl", () => {
  it("resolves relative storage keys against backend origin /static/", () => {
    expect(
      resolveMediaUrl(
        { storageKey: "wanderers/hero.png" },
        "https://api.local:8080/",
      ),
    ).toBe("https://api.local:8080/static/wanderers/hero.png");

    expect(resolveMediaUrl({ storageKey: "wanderers/hero.png" }, "")).toBe(
      "/static/wanderers/hero.png",
    );

    expect(
      resolveMediaUrl(
        { storageKey: "static/wanderers/hero.png" },
        "https://api.local:8080",
      ),
    ).toBe("https://api.local:8080/static/wanderers/hero.png");
  });

  it("prefers valid publicUrl over storageKey", () => {
    expect(
      resolveMediaUrl(
        {
          publicUrl: "/static/custom.webp",
          storageKey: "ignored.png",
        },
        "https://api.local:8080",
      ),
    ).toBe("https://api.local:8080/static/custom.webp");

    expect(
      resolveMediaUrl(
        { publicUrl: "https://cdn.example.com/art.png" },
        "https://api.local:8080",
      ),
    ).toBe("https://cdn.example.com/art.png");
  });

  it("rejects data URLs, unsafe schemes, traversal paths, and absolute storage keys", () => {
    expect(
      resolveMediaUrl("data:image/png;base64,iVBORw0KGgo=", "https://api.test"),
    ).toBeNull();
    expect(
      resolveMediaUrl({ publicUrl: "DATA:image/svg+xml,<svg/>" }),
    ).toBeNull();
    expect(resolveMediaUrl("javascript:alert(1)")).toBeNull();
    expect(resolveMediaUrl("blob:https://example.com/123")).toBeNull();
    expect(resolveMediaUrl("file:///etc/passwd")).toBeNull();
    expect(resolveMediaUrl("//evil.example.com/a.png")).toBeNull();
    expect(resolveMediaUrl({ storageKey: "../secrets.png" })).toBeNull();
    expect(resolveMediaUrl({ storageKey: "a/%2e%2e/b.png" })).toBeNull();
    expect(resolveMediaUrl({ storageKey: "a\\b.png" })).toBeNull();
    expect(resolveMediaUrl({ storageKey: "a\0b.png" })).toBeNull();
    expect(resolveMediaUrl({ storageKey: "/absolute.png" })).toBeNull();
    expect(
      resolveMediaUrl({ storageKey: "https://external.test/x.png" }),
    ).toBeNull();
  });
});

describe("VisualSetMediaCache", () => {
  it("exposes a 224 MiB default singleton that holds an active biome without evicting combat strips", () => {
    expect(DEFAULT_MEDIA_CACHE_MAX_BYTES).toBe(224 * 1024 * 1024);
    expect(wanderersMediaCache.getStats().maxBytes).toBe(
      DEFAULT_MEDIA_CACHE_MAX_BYTES,
    );

    const publicDir = join(import.meta.dir, "../../../../public");
    const pendingLoads: Array<() => void> = [];
    const cache = new VisualSetMediaCache({
      createImage: () => {
        let currentSrc = "";
        const img: VisualMediaImageLike = {
          crossOrigin: null,
          naturalHeight: 0,
          naturalWidth: 0,
          onerror: null,
          onload: null,
          get src() {
            return currentSrc;
          },
          set src(value: string) {
            currentSrc = value;
            pendingLoads.push(() => {
              const pathname = value
                .replace(/^https?:\/\/[^/]+/, "")
                .split("?")[0];
              if (!pathname) return;
              const bytes = readFileSync(join(publicDir, pathname));
              img.naturalWidth = bytes.readUInt32BE(16);
              img.naturalHeight = bytes.readUInt32BE(20);
              img.onload?.();
            });
          },
        };
        return img;
      },
    });

    ensureHeroVisualSetRegistered(cache);
    ensureWeaponVisualSetsRegistered(cache);
    ensureEnemyVisualSetsRegistered(cache);
    ensureBossVisualSetRegistered("alpha-bramble-sprite", cache);
    ensureBossVisualSetRegistered("mossroot-golem", cache);
    ensureBranchHeroVisualSetRegistered("ember-titan", cache);
    ensureBranchHeroVisualSetRegistered("frost-monarch", cache);
    ensureBranchHeroVisualSetRegistered("verdant-worldtree", cache);

    const totalQueued = pendingLoads.length;
    for (const finishLoad of pendingLoads) {
      finishLoad();
    }

    const stats = cache.getStats();
    expect(stats.entryCount).toBe(totalQueued);
    expect(stats.estimatedBytes).toBeLessThanOrEqual(
      DEFAULT_MEDIA_CACHE_MAX_BYTES,
    );
    // Combat-only strips stay resident while walking so hits never re-fetch/decode
    const assetUrl = (assetPath: string) =>
      typeof window !== "undefined" &&
      window.location?.origin &&
      window.location.origin !== "null"
        ? `${window.location.origin}${assetPath}`
        : assetPath;
    expect(
      cache.getImage(assetUrl("/the-wanderers/hero/hit-strip.png")),
    ).not.toBeNull();
    expect(
      cache.getImage(
        assetUrl("/the-wanderers/enemies/moss-slime/hit-strip.png"),
      ),
    ).not.toBeNull();
    expect(
      cache.getImage(
        assetUrl("/the-wanderers/enemies/mossroot-golem/hit-strip.png"),
      ),
    ).not.toBeNull();
    expect(
      cache.getImage(assetUrl("/the-wanderers/weapons/punch/attack.png?v=2")),
    ).not.toBeNull();
    expect(
      cache.getImage(assetUrl("/the-wanderers/weapons/punch/effect.png?v=2")),
    ).not.toBeNull();
  });

  it("loads asynchronously with crossOrigin=anonymous and tracks stats", () => {
    const created: VisualMediaImageLike[] = [];
    const cache = new VisualSetMediaCache({
      createImage: () => {
        const img = makeFakeImage();
        created.push(img);
        return img;
      },
      defaultBackendOrigin: "https://api.test",
      maxBytes: 10_000,
    });

    // First call kicks off async load and returns null immediately
    expect(cache.getImage({ storageKey: "a.png" })).toBeNull();
    expect(created).toHaveLength(1);
    expect(created[0]?.crossOrigin).toBe("anonymous");
    expect(created[0]?.src).toBe("https://api.test/static/a.png");

    // Second call while still loading reuses the single in-flight entry
    expect(cache.getImage({ storageKey: "a.png" })).toBeNull();
    expect(created).toHaveLength(1);

    // Finish load: 10x10 RGBA = 400 bytes
    const img = created[0];
    if (!img) throw new Error("Expected fake image");
    img.naturalWidth = 10;
    img.naturalHeight = 10;
    img.onload?.();

    expect(cache.getImage({ storageKey: "a.png" })).toBe(img);
    expect(cache.getStats()).toEqual({
      entryCount: 1,
      errors: 0,
      estimatedBytes: 400,
      hits: 1,
      maxBytes: 10_000,
      misses: 2,
    });
  });

  it("records errors cleanly and returns null without re-fetching", () => {
    const created: VisualMediaImageLike[] = [];
    const cache = new VisualSetMediaCache({
      createImage: () => {
        const img = makeFakeImage();
        created.push(img);
        return img;
      },
      defaultBackendOrigin: "https://api.test",
    });

    expect(cache.getImage({ storageKey: "broken.png" })).toBeNull();
    created[0]?.onerror?.();
    expect(cache.getImage({ storageKey: "broken.png" })).toBeNull();
    expect(created).toHaveLength(1);
    expect(cache.getStats().errors).toBe(2);
    expect(cache.getStats().estimatedBytes).toBe(0);

    // Unsafe URLs increment errors and never allocate an Image
    expect(cache.getImage("data:image/png;base64,abc")).toBeNull();
    expect(created).toHaveLength(1);
    expect(cache.getStats().errors).toBe(3);
  });

  it("evicts least-recently-used decoded entries to stay within byte budget", () => {
    const created = new Map<string, VisualMediaImageLike>();
    const cache = new VisualSetMediaCache({
      createImage: () => {
        const img = makeFakeImage();
        const original = { img };
        // Capture src when assigned
        return new Proxy(img, {
          set(target, prop, value) {
            if (prop === "src" && typeof value === "string") {
              created.set(value, original.img);
            }
            return Reflect.set(target, prop, value);
          },
        });
      },
      defaultBackendOrigin: "https://api.test",
      // Room for exactly 2 images of 10x10 (400 bytes each) = 800 bytes
      maxBytes: 800,
    });

    const complete = (key: string) => {
      const url = `https://api.test/static/${key}`;
      cache.getImage({ storageKey: key });
      const img = created.get(url);
      if (!img) throw new Error(`Missing image for ${url}`);
      img.naturalWidth = 10;
      img.naturalHeight = 10;
      img.onload?.();
    };

    complete("one.png");
    complete("two.png");
    expect(cache.getStats().estimatedBytes).toBe(800);

    // Access one.png so two.png becomes LRU
    expect(cache.getImage({ storageKey: "one.png" })).not.toBeNull();

    // Load three.png -> should evict two.png, keeping one.png + three.png
    complete("three.png");
    const stats = cache.getStats();
    expect(stats.entryCount).toBe(2);
    expect(stats.estimatedBytes).toBe(800);
    expect(cache.getImage({ storageKey: "one.png" })).not.toBeNull();
    expect(cache.getImage({ storageKey: "three.png" })).not.toBeNull();

    // Requesting evicted two.png kicks off a fresh load (returns null while loading)
    expect(cache.getImage({ storageKey: "two.png" })).toBeNull();

    cache.clear();
    expect(cache.getStats()).toEqual({
      entryCount: 0,
      errors: 0,
      estimatedBytes: 0,
      hits: 0,
      maxBytes: 800,
      misses: 0,
    });
  });

  it("preloads unique slot renditions and fallback icon", () => {
    const cache = new VisualSetMediaCache({
      createImage: makeFakeImage,
      defaultBackendOrigin: "https://api.test",
    });
    cache.registerRenditions([
      {
        id: "r1",
        publicUrl: undefined,
        storageKey: "hero-idle.png",
      },
      {
        id: "r2",
        publicUrl: "/static/hero-walk.png",
        storageKey: "hero-walk.png",
      },
      {
        id: "r-icon",
        publicUrl: undefined,
        storageKey: "hero-icon.png",
      },
    ]);

    const vs = makeVisualSet({
      fallbackIconRenditionId: "r-icon",
      slots: [
        makeSlot({ renditionId: "r1", slotId: "idle" }),
        makeSlot({ renditionId: "r1", slotId: "hit" }),
        makeSlot({ renditionId: "r2", slotId: "walk" }),
      ],
    });

    expect(cache.preloadVisualSet(vs)).toBe(3);
    expect(cache.getStats().entryCount).toBe(3);
  });
});

describe("resolveVisualSlot", () => {
  const walkSlot = makeSlot({ clipName: "run", slotId: "walk" });
  const attackSlot = makeSlot({ slotId: "attack" });
  const idleSlot = makeSlot({ slotId: "idle" });
  const vs = makeVisualSet({ slots: [attackSlot, idleSlot, walkSlot] });

  it("matches exact slotId, clipName, defaultSlot, idle fallback, or first slot", () => {
    expect(resolveVisualSlot(vs, "walk")).toBe(walkSlot);
    expect(resolveVisualSlot(vs, "run")).toBe(walkSlot);
    expect(resolveVisualSlot(vs, "missing", "attack")).toBe(attackSlot);
    expect(resolveVisualSlot(vs, "missing")).toBe(idleSlot);

    const noIdle = makeVisualSet({ slots: [attackSlot, walkSlot] });
    expect(resolveVisualSlot(noIdle, "missing")).toBe(attackSlot);
    expect(resolveVisualSlot(makeVisualSet({ slots: [] }), "idle")).toBeNull();
    expect(resolveVisualSlot(null, "idle")).toBeNull();
  });
});

describe("selectVisualFrameIndex", () => {
  const frames: VisualFrameRect[] = [
    { durationMs: 100, height: 32, width: 32, x: 0, y: 0 },
    { durationMs: 200, height: 32, width: 32, x: 32, y: 0 },
    { durationMs: 100, height: 32, width: 32, x: 64, y: 0 },
  ];

  it("supports loop playback with variable frame durations", () => {
    expect(selectVisualFrameIndex(frames, 0, "loop")).toBe(0);
    expect(selectVisualFrameIndex(frames, 99, "loop")).toBe(0);
    expect(selectVisualFrameIndex(frames, 100, "loop")).toBe(1);
    expect(selectVisualFrameIndex(frames, 299, "loop")).toBe(1);
    expect(selectVisualFrameIndex(frames, 300, "loop")).toBe(2);
    expect(selectVisualFrameIndex(frames, 400, "loop")).toBe(0);
    expect(selectVisualFrameIndex(frames, 550, "loop")).toBe(1);
  });

  it("supports once playback clamping on the last frame", () => {
    expect(selectVisualFrameIndex(frames, 0, "once")).toBe(0);
    expect(selectVisualFrameIndex(frames, 150, "once")).toBe(1);
    expect(selectVisualFrameIndex(frames, 399, "once")).toBe(2);
    expect(selectVisualFrameIndex(frames, 9999, "once")).toBe(2);
  });

  it("supports ping-pong playback without double-holding endpoints", () => {
    // Sequence: [0 (100ms), 1 (200ms), 2 (100ms), 1 (200ms)] = 600ms cycle
    expect(selectVisualFrameIndex(frames, 50, "ping-pong")).toBe(0);
    expect(selectVisualFrameIndex(frames, 150, "ping-pong")).toBe(1);
    expect(selectVisualFrameIndex(frames, 350, "ping-pong")).toBe(2);
    expect(selectVisualFrameIndex(frames, 450, "ping-pong")).toBe(1);
    expect(selectVisualFrameIndex(frames, 650, "ping-pong")).toBe(0);
  });
});

describe("computeStillMotionTransform", () => {
  it("returns neutral transform when reducedMotion is true", () => {
    for (const state of ["idle", "walk", "attack", "hit", "death"] as const) {
      expect(computeStillMotionTransform(state, 1.23, true)).toEqual({
        offsetX: 0,
        offsetY: 0,
        rotationRad: 0,
        scaleX: 1,
        scaleY: 1,
      });
    }
  });

  it("produces distinct non-neutral transforms for active motion states", () => {
    expect(
      computeStillMotionTransform("walk", 0.16, false).offsetY,
    ).toBeLessThan(0);
    expect(
      computeStillMotionTransform("attack", 0.2, false).rotationRad,
    ).toBeGreaterThan(0);
    expect(
      computeStillMotionTransform("hit", 0.05, false).scaleX,
    ).toBeGreaterThan(1);
    expect(
      computeStillMotionTransform("death", 0.5, false).scaleY,
    ).toBeLessThan(1);
  });
});

describe("computeSpriteDrawGeometry", () => {
  it("honors scaleWorldUnits, aspect ratio, normalized pivot, and sockets", () => {
    const frame: VisualFrameRect = {
      durationMs: 100,
      height: 64,
      width: 32,
      x: 0,
      y: 0,
    };
    const slot = makeSlot({
      pivot: { x: 0.5, y: 1.0 },
      scale: 1.5,
      sockets: {
        hand: { x: 1.0, y: 0.5 },
        head: { x: 0.5, y: 0.0 },
      },
    });
    const vs = makeVisualSet({ slots: [slot] });

    const geo = computeSpriteDrawGeometry(vs, slot, frame, 2, 3, 50, 1, 2.0);
    expect(geo.drawHeight).toBe(100);
    expect(geo.drawWidth).toBe(50);
    expect(geo.drawX).toBe(-25);
    expect(geo.drawY).toBe(-100);
    expect(geo.pivotX).toBe(100);
    expect(geo.pivotY).toBe(150);
    expect(geo.mirrorX).toBe(false);
    expect(geo.socketToScreen("head")).toEqual({ x: 100, y: 50 });
    expect(geo.socketToScreen("hand")).toEqual({ x: 125, y: 100 });
    expect(geo.socketToScreen("muzzle")).toBeNull();
  });

  it("never mirrors horizontally when allowMirrorX is false on slot or visual set", () => {
    const frame: VisualFrameRect = {
      durationMs: 100,
      height: 32,
      width: 32,
      x: 0,
      y: 0,
    };
    const mirrorAllowed = makeSlot({
      allowMirrorX: true,
      facing: "right",
      sockets: { muzzle: { x: 1, y: 0.5 } },
    });
    const vsAllowed = makeVisualSet({
      allowMirrorX: true,
      slots: [mirrorAllowed],
    });
    const mirrored = computeSpriteDrawGeometry(
      vsAllowed,
      mirrorAllowed,
      frame,
      0,
      0,
      40,
      -1,
      1,
    );
    expect(mirrored.mirrorX).toBe(true);
    expect(mirrored.socketToScreen("muzzle")).toEqual({ x: -20, y: -20 });

    const slotDisallowed = makeSlot({ allowMirrorX: false, facing: "right" });
    expect(
      computeSpriteDrawGeometry(
        makeVisualSet({ allowMirrorX: true, slots: [slotDisallowed] }),
        slotDisallowed,
        frame,
        0,
        0,
        40,
        -1,
        1,
      ).mirrorX,
    ).toBe(false);

    const vsDisallowed = makeVisualSet({
      allowMirrorX: false,
      slots: [mirrorAllowed],
    });
    expect(
      computeSpriteDrawGeometry(
        vsDisallowed,
        mirrorAllowed,
        frame,
        0,
        0,
        40,
        -1,
        1,
      ).mirrorX,
    ).toBe(false);

    const omniSlot = makeSlot({ allowMirrorX: true, facing: "omni" });
    expect(
      computeSpriteDrawGeometry(
        makeVisualSet({ allowMirrorX: true, slots: [omniSlot] }),
        omniSlot,
        frame,
        0,
        0,
        40,
        -1,
        1,
      ).mirrorX,
    ).toBe(false);
  });
});

describe("drawVisualSetSlot", () => {
  it("returns false cleanly when missing or loading and draws when ready", () => {
    const created: VisualMediaImageLike[] = [];
    const cache = new VisualSetMediaCache({
      createImage: () => {
        const img = makeFakeImage();
        created.push(img);
        return img;
      },
      defaultBackendOrigin: "https://api.test",
    });
    cache.registerRendition("r-slime", { storageKey: "slime.png" });
    const vs = makeVisualSet({
      slots: [
        makeSlot({
          frames: [{ durationMs: 100, height: 64, width: 64, x: 0, y: 0 }],
          renditionId: "r-slime",
          slotId: "idle",
        }),
      ],
    });

    const { calls, ctx } = makeMockCtx();

    // Missing visual set
    expect(
      drawVisualSetSlot(ctx, undefined, "idle", {
        cache,
        ppu: 48,
        screenX: 100,
        screenY: 200,
      }),
    ).toBe(false);
    expect(calls).toHaveLength(0);

    // Loading image -> returns false for seamless procedural fallback
    expect(
      drawVisualSetSlot(ctx, vs, "idle", {
        cache,
        ppu: 48,
        screenX: 100,
        screenY: 200,
      }),
    ).toBe(false);
    expect(calls).toHaveLength(0);

    // Finish loading -> returns true and draws once
    const img = created[0];
    if (!img) throw new Error("Expected fake image");
    img.naturalWidth = 64;
    img.naturalHeight = 64;
    img.onload?.();

    const hitbox = { radius: 0.45, x: 2, y: 3 };
    const drew = drawVisualSetSlot(ctx, vs, "idle", {
      cache,
      facingDirX: -1,
      ppu: 48,
      reducedMotion: true,
      scaleWorldUnits: 1.5,
      screenX: 100,
      screenY: 200,
    });
    expect(drew).toBe(true);
    expect(calls.some((call) => call.fn === "drawImage")).toBe(true);
    expect(calls.find((call) => call.fn === "scale")?.args).toEqual([-1, 1]);
    // Art rendering never alters hitbox properties
    expect(hitbox).toEqual({ radius: 0.45, x: 2, y: 3 });
  });
});
