"use client";

import { FlipHorizontal2, Pause, Play } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Button, Dialog, Flex } from "@/lib/radix";
import styles from "./EnemyAnimationPanel.module.scss";
import {
  buildEnemyAnimationCatalog,
  type EnemyAnimationClipEntry,
  type EnemyAnimationEntry,
  type EnemyBiomeKey,
} from "./enemyAnimationCatalog";

type BiomeFilter = "all" | EnemyBiomeKey;
type StageBackdrop = "biome" | "checker" | "dark";

const BIOME_FILTERS: ReadonlyArray<{ id: BiomeFilter; label: string }> = [
  { id: "all", label: "All biomes" },
  { id: "earth", label: "Earth" },
  { id: "frost", label: "Frost" },
  { id: "fire", label: "Fire" },
  { id: "astral", label: "Astral" },
];

const BIOME_LABELS: Record<EnemyBiomeKey, string> = {
  astral: "Astral",
  earth: "Earth",
  fire: "Fire",
  frost: "Frost",
};

const SPEED_OPTIONS = [0.5, 1, 1.5, 2] as const;

/**
 * Renders one horizontal sprite-sheet frame scaled cleanly to `size` pixels.
 * @param props - Active clip descriptor, frame index, pixel size, and optional horizontal mirror
 */
function SpriteSheetFrame({
  clip,
  frameIndex,
  mirrored = false,
  size,
}: {
  clip: EnemyAnimationClipEntry;
  frameIndex: number;
  mirrored?: boolean;
  size: number;
}) {
  const safeIdx =
    clip.frameCount > 0
      ? ((frameIndex % clip.frameCount) + clip.frameCount) % clip.frameCount
      : 0;
  const totalWidth = clip.frameWidth * clip.frameCount;
  const scale = size / Math.max(1, clip.frameWidth);

  return (
    <div
      aria-label={`${clip.label} frame ${safeIdx + 1}`}
      className={styles.spriteFrame}
      role="img"
      style={{
        backgroundImage: `url(${clip.stripUrl})`,
        backgroundPosition: `-${safeIdx * clip.frameWidth * scale}px 0px`,
        backgroundSize: `${totalWidth * scale}px ${clip.frameHeight * scale}px`,
        height: `${size}px`,
        transform: mirrored ? "scaleX(-1)" : undefined,
        width: `${size}px`,
      }}
    />
  );
}

/**
 * Live looping card preview for one animated enemy entry in the Blueprint Workshop.
 */
function AnimatedEnemyCard({
  backdrop,
  enemy,
  onSelect,
  reducedMotion,
}: {
  backdrop: StageBackdrop;
  enemy: EnemyAnimationEntry;
  onSelect: (enemy: EnemyAnimationEntry) => void;
  reducedMotion: boolean;
}) {
  const clip = enemy.clips.find((c) => c.key === "idle") ?? enemy.clips[0];
  const [frameIndex, setFrameIndex] = useState(0);

  useEffect(() => {
    if (!clip || clip.frameCount <= 1 || reducedMotion) return;
    const intervalMs = Math.max(
      60,
      Math.round(clip.totalDurationMs / clip.frameCount),
    );
    const id = window.setInterval(() => {
      setFrameIndex((prev) => (prev + 1) % clip.frameCount);
    }, intervalMs);
    return () => window.clearInterval(id);
  }, [clip, reducedMotion]);

  const roomList = useMemo(() => {
    const unique = [...new Set(enemy.spawns.map((s) => s.roomName))];
    return unique.length > 0 ? unique.join(" · ") : "Not placed";
  }, [enemy.spawns]);

  return (
    <button
      className={styles.card}
      onClick={() => onSelect(enemy)}
      title={`${enemy.displayName} — click to inspect animation frames`}
      type="button"
    >
      <div
        className={styles.stage}
        data-backdrop={backdrop}
        data-biome={enemy.biome}
      >
        {clip ? (
          <SpriteSheetFrame clip={clip} frameIndex={frameIndex} size={156} />
        ) : (
          /* biome-ignore lint/performance/noImgElement: static transparent portrait */
          <img
            alt={enemy.displayName}
            height={148}
            src={enemy.portraitUrl}
            width={148}
          />
        )}
        <span className={styles.biomeBadge}>
          {enemy.isBoss
            ? `Boss · ${BIOME_LABELS[enemy.biome]}`
            : BIOME_LABELS[enemy.biome]}
        </span>
        {clip ? (
          <span className={styles.clipBadge}>
            {enemy.clips.length} clip{enemy.clips.length === 1 ? "" : "s"}
          </span>
        ) : null}
      </div>
      <div className={styles.cardMeta}>
        <span className={styles.cardTitle}>{enemy.displayName}</span>
        <span className={styles.cardSub}>
          {enemy.spawns.length} spawn{enemy.spawns.length === 1 ? "" : "s"} ·{" "}
          {roomList}
        </span>
      </div>
    </button>
  );
}

/**
 * Blueprint Workshop panel showcasing all live animated enemies in The Wanderers
 * (with looping cards, frame scrubber, speed/mirror/backdrop controls, and sprite
 * strip inspection) alongside the remaining bosses and enemies awaiting custom art.
 */
export function EnemyAnimationPanel() {
  const catalog = useMemo(() => buildEnemyAnimationCatalog(), []);
  const [biomeFilter, setBiomeFilter] = useState<BiomeFilter>("all");
  const [backdrop, setBackdrop] = useState<StageBackdrop>("biome");
  const [selected, setSelected] = useState<EnemyAnimationEntry | null>(null);
  const [activeClipIdx, setActiveClipIdx] = useState(0);
  const [frameIndex, setFrameIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(true);
  const [speed, setSpeed] = useState<(typeof SPEED_OPTIONS)[number]>(1);
  const [mirrored, setMirrored] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReducedMotion(mq.matches);
    const handler = (event: MediaQueryListEvent) =>
      setReducedMotion(event.matches);
    mq.addEventListener("change", handler);
    return () => mq.removeEventListener("change", handler);
  }, []);

  const activeClip = selected?.clips[activeClipIdx] ?? selected?.clips[0];

  useEffect(() => {
    if (!selected || !activeClip || !isPlaying || activeClip.frameCount <= 1) {
      return;
    }
    const baseMs = activeClip.totalDurationMs / activeClip.frameCount;
    const intervalMs = Math.max(40, Math.round(baseMs / speed));
    const id = window.setInterval(() => {
      setFrameIndex((prev) => (prev + 1) % activeClip.frameCount);
    }, intervalMs);
    return () => window.clearInterval(id);
  }, [activeClip, isPlaying, selected, speed]);

  const visibleAnimated = useMemo(
    () =>
      biomeFilter === "all"
        ? catalog.animated
        : catalog.animated.filter((entry) => entry.biome === biomeFilter),
    [biomeFilter, catalog.animated],
  );

  const visiblePending = useMemo(
    () =>
      biomeFilter === "all"
        ? catalog.pending
        : catalog.pending.filter((entry) => entry.biome === biomeFilter),
    [biomeFilter, catalog.pending],
  );

  const handleOpen = (entry: EnemyAnimationEntry) => {
    setSelected(entry);
    setActiveClipIdx(0);
    setFrameIndex(0);
    setMirrored(false);
    setIsPlaying(!reducedMotion);
  };

  return (
    <div className={styles.panel}>
      <div className={styles.headerRow}>
        <p className={styles.summary}>
          <strong>{catalog.animated.length}</strong> animated enemy{" "}
          {catalog.animated.length === 1 ? "set" : "sets"} live in The Wanderers
          · <strong>{catalog.pending.length}</strong> bosses &amp; enemies still
          awaiting custom art.
        </p>
        <div className={styles.filterRow}>
          {(["biome", "checker", "dark"] as const).map((mode) => (
            <button
              className={styles.filterPill}
              data-active={backdrop === mode}
              key={mode}
              onClick={() => setBackdrop(mode)}
              type="button"
            >
              {mode === "biome"
                ? "Biome"
                : mode === "checker"
                  ? "Checker"
                  : "Dark"}
            </button>
          ))}
        </div>
      </div>

      <div className={styles.filterRow}>
        {BIOME_FILTERS.map((opt) => (
          <button
            className={styles.filterPill}
            data-active={biomeFilter === opt.id}
            key={opt.id}
            onClick={() => setBiomeFilter(opt.id)}
            type="button"
          >
            {opt.label}
          </button>
        ))}
      </div>

      <div className={styles.sectionHeading}>
        <h3>Animated enemies</h3>
        <span>
          Click any card to scrub frames, change speed, or flip facing
        </span>
      </div>

      {visibleAnimated.length === 0 ? (
        <p className={styles.summary}>No animated enemies in this biome yet.</p>
      ) : (
        <div className={styles.cardGrid}>
          {visibleAnimated.map((enemy) => (
            <AnimatedEnemyCard
              backdrop={backdrop}
              enemy={enemy}
              key={enemy.id}
              onSelect={handleOpen}
              reducedMotion={reducedMotion}
            />
          ))}
        </div>
      )}

      {visiblePending.length > 0 ? (
        <>
          <div className={styles.sectionHeading}>
            <h3>Awaiting custom art</h3>
            <span>{visiblePending.length} remaining in filtered view</span>
          </div>
          <div className={styles.pendingGrid}>
            {visiblePending.map((item) => {
              let kind: "boss" | "alpha" | "normal" = "normal";
              if (item.isBoss) kind = "boss";
              else if (item.isAlpha) kind = "alpha";
              return (
                <div
                  className={styles.pendingCard}
                  key={`${kind}-${item.biome}-${item.displayName}`}
                >
                  <div className={styles.pendingTop}>
                    <span className={styles.pendingName}>
                      {item.displayName}
                    </span>
                    <span className={styles.pendingTag} data-kind={kind}>
                      {kind === "boss"
                        ? "Boss"
                        : kind === "alpha"
                          ? "Alpha"
                          : BIOME_LABELS[item.biome]}
                    </span>
                  </div>
                  <span className={styles.pendingRooms}>
                    {item.note} · {item.rooms.join(", ")}
                  </span>
                </div>
              );
            })}
          </div>
        </>
      ) : null}

      <Dialog
        content={
          selected && activeClip ? (
            <Flex direction="column" gap="4">
              <div className={styles.filterRow}>
                {selected.clips.map((clip, idx) => (
                  <button
                    className={styles.filterPill}
                    data-active={idx === activeClipIdx}
                    key={clip.key}
                    onClick={() => {
                      setActiveClipIdx(idx);
                      setFrameIndex(0);
                      setIsPlaying(true);
                    }}
                    type="button"
                  >
                    {clip.label} ({clip.frameCount}f)
                  </button>
                ))}
              </div>

              <div
                className={`${styles.stage} ${styles.playerStage}`}
                data-backdrop={backdrop}
                data-biome={selected.biome}
              >
                <SpriteSheetFrame
                  clip={activeClip}
                  frameIndex={frameIndex}
                  mirrored={mirrored}
                  size={240}
                />
              </div>

              <div className={styles.controlsRow}>
                <Flex align="center" gap="2">
                  <Button
                    onClick={() => setIsPlaying((prev) => !prev)}
                    size="2"
                    variant="solid"
                  >
                    {isPlaying ? <Pause size={14} /> : <Play size={14} />}
                    {isPlaying ? "Pause" : "Play"}
                  </Button>
                  <Button
                    onClick={() => setMirrored((prev) => !prev)}
                    size="2"
                    variant={mirrored ? "solid" : "soft"}
                  >
                    <FlipHorizontal2 size={14} />
                    {mirrored ? "Facing left" : "Facing right"}
                  </Button>
                </Flex>

                <div className={styles.filterRow}>
                  {SPEED_OPTIONS.map((rate) => (
                    <button
                      className={styles.filterPill}
                      data-active={speed === rate}
                      key={rate}
                      onClick={() => setSpeed(rate)}
                      type="button"
                    >
                      {rate}×
                    </button>
                  ))}
                </div>
              </div>

              <Flex align="center" gap="3">
                <input
                  aria-label="Animation frame scrubber"
                  max={Math.max(0, activeClip.frameCount - 1)}
                  min={0}
                  onChange={(event) => {
                    setIsPlaying(false);
                    setFrameIndex(Number(event.target.value));
                  }}
                  style={{ flex: 1 }}
                  type="range"
                  value={frameIndex}
                />
                <span className={styles.summary}>
                  Frame {frameIndex + 1} / {activeClip.frameCount}
                </span>
              </Flex>

              <div className={styles.stripPreview}>
                {activeClip.frames.map((frame, idx) => (
                  <button
                    className={styles.stripCell}
                    data-active={idx === frameIndex}
                    key={`${activeClip.key}-${frame.x}-${frame.y}`}
                    onClick={() => {
                      setIsPlaying(false);
                      setFrameIndex(idx);
                    }}
                    type="button"
                  >
                    <SpriteSheetFrame
                      clip={activeClip}
                      frameIndex={idx}
                      mirrored={mirrored}
                      size={60}
                    />
                    <span className={styles.stripCellIndex}>{idx + 1}</span>
                  </button>
                ))}
              </div>

              <div className={styles.metaBar}>
                <span>
                  <strong>Spawns:</strong>{" "}
                  {selected.spawns
                    .map((s) => `${s.roomName} (${s.id}, R${s.ring})`)
                    .join(" · ")}
                </span>
                <span>
                  <strong>Strip:</strong> <code>{activeClip.stripUrl}</code>
                </span>
              </div>
            </Flex>
          ) : null
        }
        description={
          selected && activeClip
            ? `${BIOME_LABELS[selected.biome]} biome · ${activeClip.frameWidth}×${activeClip.frameHeight}px cells · ${activeClip.frameCount} frames (${activeClip.totalDurationMs}ms loop)`
            : undefined
        }
        isOpen={Boolean(selected)}
        onToggleOpen={(open) => {
          if (!open) setSelected(null);
        }}
        title={selected?.displayName ?? "Enemy animation"}
        width="640px"
      />
    </div>
  );
}
