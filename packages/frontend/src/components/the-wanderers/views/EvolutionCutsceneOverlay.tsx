"use client";

import {
  type CSSProperties,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { getEvolutionBurstPath } from "../data/evolutionVfxSet";
import {
  getHeroIdlePreviewForEvolution,
  type HeroIdlePreviewSpec,
} from "../data/heroVisualSet";
import { getEvolutionOrbVisualPath } from "../data/pickupVisualSet";
import type { AffinityPath } from "../data/regionContent";
import type { ActiveEvolutionTier } from "../logic/evolutions";
import styles from "./EvolutionCutsceneOverlay.module.scss";

/** Snapshot describing one active full-screen Evolution transformation ceremony. */
export interface ActiveEvolutionCutscene {
  afterAffinity: AffinityPath;
  afterFormId: string | null;
  afterName: string;
  afterTagline: string;
  beforeAffinity: AffinityPath | null;
  beforeFormId: string | null;
  color: string;
  id: string;
  parentTier2FormId?: string | null;
  statChips: readonly string[];
  tier: ActiveEvolutionTier;
}

interface EvolutionCutsceneOverlayProps {
  cutscene: ActiveEvolutionCutscene | null;
  muted?: boolean;
  onComplete: () => void;
  onRevealBeat?: () => void;
}

type CeremonyPhase = "charge" | "flash" | "morph" | "reveal";

/**
 * Plays a short 2-part synthesized ceremonial audio sequence:
 * 1) Rising anticipation chimes + harmonic swell during charge & morph.
 * 2) Impact boom + triumphant shimmering major-9th fanfare at the reveal beat.
 */
function playEvolutionCeremonyAudio(muted: boolean): () => void {
  if (muted || typeof window === "undefined") return () => {};
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!AudioCtx) return () => {};

  let ctx: AudioContext | null = null;
  try {
    ctx = new AudioCtx();
    const now = ctx.currentTime;
    const master = ctx.createGain();
    master.gain.setValueAtTime(0.22, now);
    master.connect(ctx.destination);

    // Beat 1–2: Rising anticipation arpeggio (0.08s .. 1.62s)
    const riseNotes = [
      261.63, 293.66, 329.63, 392.0, 440.0, 493.88, 523.25, 587.33,
    ];
    riseNotes.forEach((freq, idx) => {
      if (!ctx) return;
      const t = now + 0.08 + idx * (0.21 - idx * 0.012);
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = idx % 2 === 0 ? "triangle" : "sine";
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.26, t + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.32);
      osc.connect(gain);
      gain.connect(master);
      osc.start(t);
      osc.stop(t + 0.35);
    });

    // Sub-bass rising tension swell into the 1.75s impact flash
    const swellOsc = ctx.createOscillator();
    const swellGain = ctx.createGain();
    swellOsc.type = "sine";
    swellOsc.frequency.setValueAtTime(72, now + 0.1);
    swellOsc.frequency.exponentialRampToValueAtTime(146.8, now + 1.72);
    swellGain.gain.setValueAtTime(0.001, now + 0.1);
    swellGain.gain.exponentialRampToValueAtTime(0.32, now + 1.65);
    swellGain.gain.exponentialRampToValueAtTime(0.001, now + 1.85);
    swellOsc.connect(swellGain);
    swellGain.connect(master);
    swellOsc.start(now + 0.1);
    swellOsc.stop(now + 1.9);

    // Beat 3–4 (1.76s): Deep impact punch + triumphant brassy/chime fanfare chord
    const boomT = now + 1.76;
    const boomOsc = ctx.createOscillator();
    const boomGain = ctx.createGain();
    boomOsc.type = "sine";
    boomOsc.frequency.setValueAtTime(150, boomT);
    boomOsc.frequency.exponentialRampToValueAtTime(42, boomT + 0.42);
    boomGain.gain.setValueAtTime(0.6, boomT);
    boomGain.gain.exponentialRampToValueAtTime(0.0001, boomT + 0.52);
    boomOsc.connect(boomGain);
    boomGain.connect(master);
    boomOsc.start(boomT);
    boomOsc.stop(boomT + 0.55);

    const fanfareChord = [523.25, 659.25, 783.99, 987.77, 1046.5, 1174.66];
    fanfareChord.forEach((freq, idx) => {
      if (!ctx) return;
      const t = boomT + idx * 0.045;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = idx < 3 ? "triangle" : "sine";
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.24, t + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 1.35);
      osc.connect(gain);
      gain.connect(master);
      osc.start(t);
      osc.stop(t + 1.4);
    });
  } catch {
    // Ignore autoplay/audio-context errors safely
  }

  return () => {
    if (ctx && ctx.state !== "closed") {
      void ctx.close().catch(() => {});
    }
  };
}

/**
 * Renders an animated hand-drawn character strip at large ceremonial scale,
 * optionally as a glowing white transformation silhouette during the morph beat.
 */
function CeremonyHeroSprite({
  alt,
  idleSpec,
  morphNew,
  silhouette,
}: {
  alt: string;
  idleSpec: HeroIdlePreviewSpec;
  morphNew?: boolean;
  silhouette: boolean;
}) {
  const [frameIndex, setFrameIndex] = useState(0);
  const durationsRef = useRef(idleSpec.durationsMs);
  durationsRef.current = idleSpec.durationsMs;
  const currentFrame = frameIndex % idleSpec.frameCount;

  useEffect(() => {
    if (idleSpec.frameCount <= 1) return;
    if (
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
    ) {
      return;
    }
    const delay = durationsRef.current[currentFrame] ?? 140;
    const timer = window.setTimeout(() => {
      setFrameIndex((prev) => (prev + 1) % idleSpec.frameCount);
    }, delay);
    return () => window.clearTimeout(timer);
  }, [currentFrame, idleSpec.frameCount]);

  const height = 248;
  const scale = height / idleSpec.frameHeight;
  const width = Math.round(idleSpec.frameWidth * scale);
  const sheetWidth = Math.round(
    idleSpec.frameWidth * idleSpec.frameCount * scale,
  );
  const offsetX = Math.round(-currentFrame * idleSpec.frameWidth * scale);

  return (
    <div
      aria-label={alt}
      className={styles.heroSprite}
      data-morph-new={morphNew ? "true" : undefined}
      data-silhouette={silhouette}
      role="img"
      style={{
        backgroundImage: `url(${idleSpec.stripUrl})`,
        backgroundPosition: `${offsetX}px 0px`,
        backgroundRepeat: "no-repeat",
        backgroundSize: `${sheetWidth}px ${height}px`,
        height: `${height}px`,
        width: `${width}px`,
      }}
    />
  );
}

/**
 * Full-screen, 100% hand-drawn (zero SVG) ceremonial Evolution transformation
 * overlay:
 * 1. Spinning hand-drawn golden rune circle + Evolution Orb diving into hero
 * 2. Accelerating white-silhouette morph alternating Old ↔ New form
 * 3. Blinding impact flash + screen shake
 * 4. Hand-drawn elemental burst explosion + triumphant hero pop + form banner
 * @param props - Active evolution cutscene snapshot and completion/audio callbacks
 * @returns Full-viewport ceremonial overlay or `null` when idle
 */
export function EvolutionCutsceneOverlay({
  cutscene,
  muted = false,
  onComplete,
  onRevealBeat,
}: EvolutionCutsceneOverlayProps) {
  const [phase, setPhase] = useState<CeremonyPhase>("charge");
  const [showNewForm, setShowNewForm] = useState(false);
  const timersRef = useRef<number[]>([]);
  const revealedRef = useRef(false);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;
  const onRevealBeatRef = useRef(onRevealBeat);
  onRevealBeatRef.current = onRevealBeat;

  const skipToReveal = useCallback(() => {
    for (const id of timersRef.current) {
      window.clearTimeout(id);
    }
    timersRef.current = [];
    setShowNewForm(true);
    setPhase("reveal");
    if (!revealedRef.current) {
      revealedRef.current = true;
      onRevealBeatRef.current?.();
    }
  }, []);

  useEffect(() => {
    if (!cutscene) return;
    revealedRef.current = false;
    const reducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

    const stopAudio = playEvolutionCeremonyAudio(muted);

    if (reducedMotion) {
      setPhase("reveal");
      setShowNewForm(true);
      revealedRef.current = true;
      onRevealBeatRef.current?.();
      return () => {
        stopAudio();
      };
    }

    setPhase("charge");
    setShowNewForm(false);

    const timers: number[] = [];
    // Beat 2: Enter classic Pokémon-style accelerating white-silhouette morph
    // Old form glows white first (700ms), then snaps back & forth Old ↔ New
    // with big size/glow contrast, accelerating into the reveal flash.
    timers.push(window.setTimeout(() => setPhase("morph"), 700));

    const swapScheduleMs = [
      920, 1240, 1520, 1760, 1960, 2120, 2245, 2345, 2425, 2490, 2545,
    ];
    swapScheduleMs.forEach((ms, idx) => {
      timers.push(
        window.setTimeout(() => {
          setShowNewForm(idx % 2 === 0);
        }, ms),
      );
    });

    // Beat 3: Impact flash at 2.60s
    timers.push(
      window.setTimeout(() => {
        setShowNewForm(true);
        setPhase("flash");
        if (!revealedRef.current) {
          revealedRef.current = true;
          onRevealBeatRef.current?.();
        }
      }, 2600),
    );

    // Beat 4: Grand elemental wreath & reveal at 2.84s (stays until player dismisses)
    timers.push(window.setTimeout(() => setPhase("reveal"), 2840));
    timersRef.current = timers;

    return () => {
      stopAudio();
      for (const id of timersRef.current) {
        window.clearTimeout(id);
      }
      timersRef.current = [];
    };
  }, [cutscene, muted]);

  // First Space/Enter/Escape skips straight to the reveal; second exits.
  useEffect(() => {
    if (!cutscene) return;
    const handleKey = (event: KeyboardEvent) => {
      if (event.repeat) return;
      if (
        event.code === "Space" ||
        event.code === "Enter" ||
        event.code === "Escape"
      ) {
        event.preventDefault();
        event.stopPropagation();
        if (phase === "reveal") {
          onCompleteRef.current();
        } else {
          skipToReveal();
        }
      }
    };
    window.addEventListener("keydown", handleKey, { capture: true });
    return () =>
      window.removeEventListener("keydown", handleKey, { capture: true });
  }, [cutscene, phase, skipToReveal]);

  if (!cutscene) return null;

  const beforeSpec = getHeroIdlePreviewForEvolution(
    cutscene.beforeAffinity,
    cutscene.beforeFormId,
  );
  const afterSpec = getHeroIdlePreviewForEvolution(
    cutscene.afterAffinity,
    cutscene.afterFormId,
  );
  const burstSrc = getEvolutionBurstPath(cutscene.afterAffinity);
  const orbSrc = getEvolutionOrbVisualPath(
    cutscene.afterAffinity,
    cutscene.afterFormId,
    cutscene.parentTier2FormId,
  );
  const isSilhouette = phase === "morph" || phase === "flash";
  const activeSpec = showNewForm ? afterSpec : beforeSpec;

  return (
    <div
      aria-label={`Evolving into ${cutscene.afterName}`}
      aria-live="assertive"
      className={styles.overlay}
      data-affinity={cutscene.afterAffinity}
      data-phase={phase}
      onClick={() => {
        if (phase === "reveal") {
          onComplete();
        } else {
          skipToReveal();
        }
      }}
      onKeyDown={(event) => {
        if (
          event.key === "Enter" ||
          event.key === " " ||
          event.key === "Escape"
        ) {
          event.preventDefault();
          if (phase === "reveal") {
            onComplete();
          } else {
            skipToReveal();
          }
        }
      }}
      role="dialog"
      style={
        {
          "--evo-color": cutscene.color,
        } as CSSProperties
      }
    >
      {/* Dramatic darkened stage with elemental radial wash */}
      <div aria-hidden="true" className={styles.vignette} />

      {/* Full-viewport atmospheric Evolution Orb glow backdrop */}
      {/* biome-ignore lint/performance/noImgElement: atmospheric blurred evolution orb backdrop */}
      <img
        alt=""
        aria-hidden="true"
        className={styles.orbBackdropAura}
        src={orbSrc}
      />

      {/* Center ceremonial transformation stage */}
      <div className={styles.stage}>
        {/* Hand-drawn elemental burst wreath framing the hero on reveal */}
        {/* biome-ignore lint/performance/noImgElement: hand-drawn elemental burst explosion */}
        <img
          alt=""
          aria-hidden="true"
          className={styles.elementBurst}
          src={burstSrc}
        />

        {/* Hand-drawn Evolution Orb diving into the hero during charge */}
        {phase === "charge" ? (
          /* biome-ignore lint/performance/noImgElement: hand-drawn evolution orb diving into hero */
          <img
            alt=""
            aria-hidden="true"
            className={styles.divingOrb}
            src={orbSrc}
          />
        ) : null}

        {/* Transforming Hero Sprite (Old -> Silhouette Morph -> New) */}
        <div
          className={styles.heroWrap}
          data-morph-new={isSilhouette && showNewForm ? "true" : undefined}
        >
          {isSilhouette ? (
            <div
              aria-hidden="true"
              className={styles.morphPulseRing}
              data-morph-new={showNewForm ? "true" : undefined}
              key={showNewForm ? "new" : "old"}
            />
          ) : null}
          <CeremonyHeroSprite
            alt={cutscene.afterName}
            idleSpec={activeSpec}
            morphNew={isSilhouette && showNewForm}
            silhouette={isSilhouette}
          />
        </div>
      </div>

      {/* Reveal Storybook Title Banner with Evolution Gem beside the name */}
      {phase === "reveal" ? (
        <div className={styles.revealBanner}>
          <h2 className={styles.formName}>{cutscene.afterName}</h2>
          {/* biome-ignore lint/performance/noImgElement: hand-drawn evolution gem crest beside title */}
          <img
            alt=""
            aria-hidden="true"
            className={styles.bannerGem}
            src={orbSrc}
          />
        </div>
      ) : null}

      {/* Blinding impact flash layer */}
      <div aria-hidden="true" className={styles.impactFlash} />
    </div>
  );
}
