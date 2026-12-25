"use client";

import {
  Coins,
  MessageCircle,
  Sparkles,
  Store,
  WandSparkles,
} from "lucide-react";
import { useEffect, useState } from "react";
import {
  isSafePortraitUrl,
  type NpcFallbackShape,
  type NpcInstance,
  type NpcInteractionKind,
  type NpcStageTheme,
  resolveNpcPortraitShape,
  resolveNpcStageTheme,
} from "../logic/npc";
import styles from "./NpcInteractionModal.module.scss";

interface NpcVisualStageProps {
  interactionKind: NpcInteractionKind;
  isSpeaking: boolean;
  npc: NpcInstance;
}

const THEME_PALETTES: Record<
  NpcStageTheme,
  {
    farHills: string;
    grassStroke: string;
    halo: string;
    meadowBack: string;
    meadowFront: string;
    mountains: string;
    orb: string;
    pines: string;
    snow: string;
    stars: string;
  }
> = {
  hearth: {
    farHills: "#7c6b5e",
    grassStroke: "#5e4b3c",
    halo: "#d4944c",
    meadowBack: "#d9bd8b",
    meadowFront: "#b89563",
    mountains: "#bda48e",
    orb: "#fed7aa",
    pines: "#5c4c40",
    snow: "#fff7e6",
    stars: "#fffdf3",
  },
  meadow: {
    farHills: "#668f7f",
    grassStroke: "#426851",
    halo: "#cf9d50",
    meadowBack: "#b5ca86",
    meadowFront: "#7cab77",
    mountains: "#a3bcac",
    orb: "#ffe29b",
    pines: "#35665e",
    snow: "#fff8df",
    stars: "#fffdf3",
  },
  twilight: {
    farHills: "#5c5485",
    grassStroke: "#3e3766",
    halo: "#c084fc",
    meadowBack: "#847ab0",
    meadowFront: "#625891",
    mountains: "#988eb8",
    orb: "#e9d5ff",
    pines: "#3c3563",
    snow: "#f5f3ff",
    stars: "#fef08a",
  },
};

/**
 * Renders the floating emote pill above the NPC portrait based on interaction state.
 */
function StageEmoteBadge({
  accentColor,
  interactionKind,
  isSpeaking,
}: {
  accentColor: string;
  interactionKind: NpcInteractionKind;
  isSpeaking: boolean;
}) {
  return (
    <div
      aria-hidden="true"
      className={styles.emoteBubble}
      data-speaking={isSpeaking}
      style={{ borderColor: accentColor }}
    >
      {interactionKind === "shop" ? (
        <Store color={accentColor} size={15} strokeWidth={2.5} />
      ) : null}
      {interactionKind === "service" ? (
        <WandSparkles color={accentColor} size={15} strokeWidth={2.5} />
      ) : null}
      {interactionKind === "custom" ? (
        <Sparkles color={accentColor} size={15} strokeWidth={2.5} />
      ) : null}
      {interactionKind === "dialogue" ? (
        isSpeaking ? (
          <span className={styles.speakingDots}>
            <i />
            <i />
            <i />
          </span>
        ) : (
          <MessageCircle color={accentColor} size={15} strokeWidth={2.5} />
        )
      ) : null}
      {interactionKind === "shop" ? (
        <Coins color="#b45309" size={13} strokeWidth={2.4} />
      ) : null}
    </div>
  );
}

/**
 * Hand-drawn sketchbook SVG portrait matching the world canvas NPC silhouette.
 */
function ProceduralNpcPortrait({
  accentColor,
  isSpeaking,
  shape,
}: {
  accentColor: string;
  isSpeaking: boolean;
  shape: NpcFallbackShape;
}) {
  if (shape === "shrine") {
    return (
      <svg
        aria-hidden="true"
        className={styles.portraitSvg}
        viewBox="0 0 180 180"
      >
        {/* Stepped stone plinth */}
        <rect
          fill="#d8d0be"
          height="24"
          rx="7"
          stroke="#263349"
          strokeWidth="4"
          width="112"
          x="34"
          y="142"
        />
        <rect
          fill="#e6decb"
          height="14"
          rx="5"
          stroke="#263349"
          strokeWidth="3.5"
          width="88"
          x="46"
          y="130"
        />
        {/* Carved obelisk */}
        <path
          d="M58 132V56Q58 34 90 28Q122 34 122 56V132Z"
          fill="#efe7d6"
          stroke="#263349"
          strokeWidth="4"
        />
        {/* Inner rune arch */}
        <path
          d="M72 126V64Q72 50 90 46Q108 50 108 64V126"
          fill="none"
          stroke="#263349"
          strokeDasharray="4 5"
          strokeOpacity="0.35"
          strokeWidth="2.5"
        />
        {/* Glowing levitating crystal orb */}
        <g className={styles.shrineOrbFloat}>
          <circle
            cx="90"
            cy="84"
            fill={accentColor}
            fillOpacity="0.22"
            r="26"
          />
          <circle
            cx="90"
            cy="84"
            fill={accentColor}
            r="17"
            stroke="#263349"
            strokeWidth="3.5"
          />
          <circle cx="84" cy="78" fill="#fffaf0" fillOpacity="0.85" r="5" />
        </g>
        {/* Orbiting spark stars */}
        <path
          d="M36 62l3 8 8 3-8 3-3 8-3-8-8-3 8-3Z"
          fill="#fef08a"
          stroke="#263349"
          strokeLinejoin="round"
          strokeWidth="2"
        />
        <path
          d="M144 48l2.5 6.5 6.5 2.5-6.5 2.5-2.5 6.5-2.5-6.5-6.5-2.5 6.5-2.5Z"
          fill="#fef08a"
          stroke="#263349"
          strokeLinejoin="round"
          strokeWidth="2"
        />
      </svg>
    );
  }

  if (shape === "stall") {
    return (
      <svg
        aria-hidden="true"
        className={styles.portraitSvg}
        viewBox="0 0 180 180"
      >
        {/* Canopy posts */}
        <rect
          fill="#7f5539"
          height="90"
          rx="3"
          stroke="#263349"
          strokeWidth="3.5"
          width="11"
          x="32"
          y="62"
        />
        <rect
          fill="#7f5539"
          height="90"
          rx="3"
          stroke="#263349"
          strokeWidth="3.5"
          width="11"
          x="137"
          y="62"
        />
        {/* Counter */}
        <rect
          fill="#b08968"
          height="52"
          rx="8"
          stroke="#263349"
          strokeWidth="4"
          width="132"
          x="24"
          y="108"
        />
        <rect
          fill="#ddb892"
          height="13"
          rx="5"
          stroke="#263349"
          strokeWidth="3.5"
          width="142"
          x="19"
          y="100"
        />
        {/* Little potion & pouch on counter */}
        <circle
          cx="64"
          cy="89"
          fill="#65bafa"
          r="10"
          stroke="#263349"
          strokeWidth="3"
        />
        <rect
          fill="#ffdb57"
          height="18"
          rx="5"
          stroke="#263349"
          strokeWidth="3"
          width="20"
          x="102"
          y="82"
        />
        {/* Striped awning */}
        <path
          d="M18 66 32 34h116l14 32Z"
          fill={accentColor}
          stroke="#263349"
          strokeLinejoin="round"
          strokeWidth="4"
        />
        <path
          d="M54 34 46 66h24l4-32Zm52 0 4 32h24l-8-32Z"
          fill="#fffaf0"
          fillOpacity="0.88"
        />
        <path
          d="M18 66 32 34h116l14 32Z"
          fill="none"
          stroke="#263349"
          strokeLinejoin="round"
          strokeWidth="4"
        />
      </svg>
    );
  }

  if (shape === "chest") {
    return (
      <svg
        aria-hidden="true"
        className={styles.portraitSvg}
        viewBox="0 0 180 180"
      >
        {/* Chest body */}
        <rect
          fill="#9c6644"
          height="78"
          rx="12"
          stroke="#263349"
          strokeWidth="4"
          width="118"
          x="31"
          y="78"
        />
        {/* Chest lid line */}
        <path d="M31 106h118" stroke="#263349" strokeWidth="4" />
        {/* Metal straps */}
        <rect
          fill="#e2d9c8"
          height="78"
          stroke="#263349"
          strokeWidth="3"
          width="12"
          x="52"
          y="78"
        />
        <rect
          fill="#e2d9c8"
          height="78"
          stroke="#263349"
          strokeWidth="3"
          width="12"
          x="116"
          y="78"
        />
        {/* Clasp */}
        <rect
          fill={accentColor}
          height="24"
          rx="6"
          stroke="#263349"
          strokeWidth="3.5"
          width="24"
          x="78"
          y="96"
        />
        <circle cx="90" cy="108" fill="#263349" r="3.5" />
      </svg>
    );
  }

  if (shape === "sign") {
    return (
      <svg
        aria-hidden="true"
        className={styles.portraitSvg}
        viewBox="0 0 180 180"
      >
        <rect
          fill="#8d6e63"
          height="112"
          rx="4"
          stroke="#263349"
          strokeWidth="4"
          width="18"
          x="81"
          y="48"
        />
        <path
          d="M30 56h106l18 22-18 22H30a6 6 0 0 1-6-6V62a6 6 0 0 1 6-6Z"
          fill="#efe5d1"
          stroke="#263349"
          strokeLinejoin="round"
          strokeWidth="4"
        />
        <rect fill={accentColor} height="9" rx="4" width="74" x="44" y="69" />
        <rect
          fill="#263349"
          fillOpacity="0.28"
          height="6"
          rx="3"
          width="54"
          x="44"
          y="85"
        />
      </svg>
    );
  }

  // Default expressive townsfolk / character figure
  return (
    <svg
      aria-hidden="true"
      className={styles.portraitSvg}
      viewBox="0 0 180 180"
    >
      {/* Cloak / torso */}
      <path
        d="M52 154c2-40 12-66 38-66s36 26 38 66a10 10 0 0 1-10 10H62a10 10 0 0 1-10-10Z"
        fill={accentColor}
        stroke="#263349"
        strokeWidth="4"
      />
      {/* Warm scarf / collar */}
      <path
        d="M64 96q26 14 52 0l4 14q-30 14-60 0Z"
        fill="#fff4ce"
        stroke="#263349"
        strokeLinejoin="round"
        strokeWidth="3.5"
      />
      {/* Decorative cloak buttons */}
      <circle
        cx="90"
        cy="128"
        fill="#ffe494"
        r="4"
        stroke="#263349"
        strokeWidth="2.2"
      />
      <circle
        cx="90"
        cy="144"
        fill="#ffe494"
        r="4"
        stroke="#263349"
        strokeWidth="2.2"
      />
      {/* Head */}
      <circle
        cx="90"
        cy="64"
        fill="#fffaf0"
        r="32"
        stroke="#263349"
        strokeWidth="4"
      />
      {/* Friendly hat / beret accent */}
      <path
        d="M56 54q34-26 68 0-34-6-68 0Z"
        fill={accentColor}
        stroke="#263349"
        strokeLinejoin="round"
        strokeWidth="3.5"
      />
      {/* Rosy cheeks */}
      <ellipse
        cx="70"
        cy="70"
        fill="#fca5a5"
        fillOpacity="0.65"
        rx="6"
        ry="3.5"
      />
      <ellipse
        cx="110"
        cy="70"
        fill="#fca5a5"
        fillOpacity="0.65"
        rx="6"
        ry="3.5"
      />
      {/* Expressive eyes */}
      <g className={styles.portraitEyes}>
        <circle cx="78" cy="62" fill="#263349" r="4.2" />
        <circle cx="102" cy="62" fill="#263349" r="4.2" />
        <circle cx="79.5" cy="60.4" fill="#fffaf0" r="1.4" />
        <circle cx="103.5" cy="60.4" fill="#fffaf0" r="1.4" />
      </g>
      {/* Smile / speaking mouth */}
      {isSpeaking ? (
        <ellipse cx="90" cy="76" fill="#263349" rx="5.5" ry="4.2" />
      ) : (
        <path
          d="M82 74q8 7 16 0"
          fill="none"
          stroke="#263349"
          strokeLinecap="round"
          strokeWidth="3.2"
        />
      )}
    </svg>
  );
}

const DEFAULT_PORTRAIT_IDLE_DURATIONS_MS = [1850, 420, 145, 380] as const;
const DEFAULT_PORTRAIT_TALK_DURATIONS_MS = [150, 130, 110, 145] as const;

/** Picks the active animated portrait strip URL based on speaking state and load errors. */
function resolveActivePortraitStripUrl({
  failedUrls,
  idleStripUrl,
  isSpeaking,
  talkStripUrl,
}: {
  failedUrls: Record<string, boolean>;
  idleStripUrl: string | undefined;
  isSpeaking: boolean;
  talkStripUrl: string | undefined;
}): string | undefined {
  if (
    isSpeaking &&
    isSafePortraitUrl(talkStripUrl) &&
    !failedUrls[talkStripUrl]
  ) {
    return talkStripUrl;
  }
  if (isSafePortraitUrl(idleStripUrl) && !failedUrls[idleStripUrl]) {
    return idleStripUrl;
  }
  return undefined;
}

/**
 * Plays a horizontal NPC dialog portrait sprite strip (idle blink/breathing or
 * speaking mouth), holding frame 0 when `prefers-reduced-motion` is active.
 */
function AnimatedNpcPortraitStrip({
  alt,
  durationsMs,
  frameCount,
  onError,
  stripUrl,
}: {
  alt: string;
  durationsMs: readonly number[];
  frameCount: number;
  onError: () => void;
  stripUrl: string;
}) {
  const [frameIndex, setFrameIndex] = useState(0);
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    const query = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    if (!query) return;
    setReducedMotion(query.matches);
    const handleChange = (event: MediaQueryListEvent) =>
      setReducedMotion(event.matches);
    query.addEventListener("change", handleChange);
    return () => query.removeEventListener("change", handleChange);
  }, []);

  useEffect(() => {
    if (reducedMotion || frameCount <= 1) return;
    const delay = durationsMs[frameIndex] ?? durationsMs[0] ?? 240;
    const timer = window.setTimeout(() => {
      setFrameIndex((prev) => (prev + 1) % frameCount);
    }, delay);
    return () => window.clearTimeout(timer);
  }, [durationsMs, frameCount, frameIndex, reducedMotion]);

  return (
    <div aria-label={alt} className={styles.portraitStrip} role="img">
      {/* biome-ignore lint/performance/noImgElement: dynamic horizontal portrait strip URL from NPC config */}
      <img
        alt=""
        className={styles.portraitStripSheet}
        onError={onError}
        src={stripUrl}
        style={{
          transform: `translateX(${-(frameIndex * 100) / frameCount}%)`,
          width: `${frameCount * 100}%`,
        }}
      />
    </div>
  );
}

/**
 * Illustrated scenic stage for the left pane of `NpcInteractionModal`,
 * mirroring `CharacterVisualStage` in `CharacterSheetModal` with a grounded
 * hand-drawn portrait, emote bubble, and category-matched landscape backdrop.
 * @param props - Live NPC instance, active interaction kind, and speaking state
 * @returns Scenic NPC portrait stage
 */
export function NpcVisualStage({
  interactionKind,
  isSpeaking,
  npc,
}: NpcVisualStageProps) {
  const [failedUrls, setFailedUrls] = useState<Record<string, boolean>>({});
  const visual = npc.definition.visual;
  const accentColor = visual?.accentColor ?? "#d97706";
  const shape = resolveNpcPortraitShape(npc);
  const theme = resolveNpcStageTheme(npc);
  const palette = THEME_PALETTES[theme];
  const iconUrl = visual?.iconUrl;
  const idleStripUrl = visual?.portraitIdleStripUrl;
  const talkStripUrl = visual?.portraitTalkStripUrl;

  const activeStripUrl = resolveActivePortraitStripUrl({
    failedUrls,
    idleStripUrl,
    isSpeaking,
    talkStripUrl,
  });
  const isTalkStrip =
    activeStripUrl !== undefined && activeStripUrl === talkStripUrl;
  const activeFrameCount = isTalkStrip
    ? (visual?.portraitTalkFrameCount ?? 4)
    : (visual?.portraitIdleFrameCount ?? 4);
  const activeDurations = isTalkStrip
    ? (visual?.portraitTalkDurationsMs ?? DEFAULT_PORTRAIT_TALK_DURATIONS_MS)
    : (visual?.portraitIdleDurationsMs ?? DEFAULT_PORTRAIT_IDLE_DURATIONS_MS);
  const showCustomImage =
    !activeStripUrl && isSafePortraitUrl(iconUrl) && !failedUrls[iconUrl];

  const markFailed = (url: string) => {
    setFailedUrls((prev) => ({ ...prev, [url]: true }));
  };

  return (
    <div
      className={styles.stageFigureWrap}
      data-speaking={isSpeaking}
      data-theme={theme}
    >
      <svg
        aria-hidden="true"
        className={styles.landscape}
        preserveAspectRatio="none"
        viewBox="0 0 300 270"
      >
        <circle cx="150" cy="122" fill={palette.orb} r="102" />
        <circle
          cx="150"
          cy="122"
          fill="none"
          r="112"
          stroke={palette.halo}
          strokeDasharray="3 7"
        />
        <path
          d="M0 183 45 106 87 167 124 134 193 172 249 93 300 160V270H0Z"
          fill={palette.mountains}
        />
        <path
          d="M27 137 45 106 65 136 46 125 40 132ZM228 123 249 93 270 121 249 111 244 122Z"
          fill={palette.snow}
        />
        <path d="M0 157Q182 250 300 148V270H0Z" fill={palette.farHills} />
        <path
          d="M0 216 23 172 13 175 32 133 50 175 41 172 64 215ZM246 210 266 166 257 169 274 128 294 167 285 166 300 195V216Z"
          fill={palette.pines}
        />
        <path
          d="M0 200Q90 182 173 203T300 187V270H0Z"
          fill={palette.meadowBack}
        />
        <path d="M0 221Q110 248 300 205V270H0Z" fill={palette.meadowFront} />
        <path
          d="M36 236l6 6 3-10m189-3 5 6 6-8M68 205l4 5 5-7"
          fill="none"
          stroke={palette.grassStroke}
          strokeLinecap="round"
          strokeWidth="3"
        />
        <path
          d="M53 49l3 10 9 3-9 3-3 10-3-10-10-3 10-3ZM246 36l4 13 12 4-12 4-4 13-4-13-12-4 12-4Z"
          fill={palette.stars}
        />
      </svg>

      <StageEmoteBadge
        accentColor={accentColor}
        interactionKind={interactionKind}
        isSpeaking={isSpeaking}
      />

      <div className={styles.stageSprite} data-speaking={isSpeaking}>
        {activeStripUrl ? (
          <AnimatedNpcPortraitStrip
            alt={npc.definition.name}
            durationsMs={activeDurations}
            frameCount={activeFrameCount}
            key={activeStripUrl}
            onError={() => markFailed(activeStripUrl)}
            stripUrl={activeStripUrl}
          />
        ) : showCustomImage && iconUrl ? (
          // biome-ignore lint/performance/noImgElement: dynamic runtime portrait URL from NPC config
          <img
            alt={npc.definition.name}
            className={styles.portraitImage}
            height={176}
            onError={() => markFailed(iconUrl)}
            src={iconUrl}
            width={176}
          />
        ) : (
          <ProceduralNpcPortrait
            accentColor={accentColor}
            isSpeaking={isSpeaking}
            shape={shape}
          />
        )}
      </div>

      <div
        aria-hidden="true"
        className={styles.stageFloorPad}
        style={{ borderColor: `${accentColor}66` }}
      />
    </div>
  );
}
