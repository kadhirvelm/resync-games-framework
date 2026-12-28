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
  /** Optional custom icon displayed inside the floating emote bubble when not speaking. */
  emoteIcon?: React.ReactNode;
  interactionKind: NpcInteractionKind;
  isSpeaking: boolean;
  npc: NpcInstance;
  /** Optional scenic backdrop theme override (defaults to `resolveNpcStageTheme(npc)`). */
  stageTheme?: NpcStageTheme;
}

/**
 * Renders the floating emote pill above the NPC portrait based on interaction state.
 */
function StageEmoteBadge({
  accentColor,
  emoteIcon,
  interactionKind,
  isSpeaking,
}: {
  accentColor: string;
  emoteIcon?: React.ReactNode;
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
      {isSpeaking ? (
        <span className={styles.speakingDots}>
          <i />
          <i />
          <i />
        </span>
      ) : emoteIcon ? (
        emoteIcon
      ) : (
        <>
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
            <MessageCircle color={accentColor} size={15} strokeWidth={2.5} />
          ) : null}
          {interactionKind === "shop" ? (
            <Coins color="#b45309" size={13} strokeWidth={2.4} />
          ) : null}
        </>
      )}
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

  if (shape === "forge-tent") {
    // Bram the Blacksmith — sturdy apron, brass smithing goggles, bushy beard, hammer & forge sparks
    return (
      <svg
        aria-hidden="true"
        className={styles.portraitSvg}
        viewBox="0 0 180 180"
      >
        {/* Forge glow halo */}
        <circle cx="90" cy="108" fill="#fb923c" fillOpacity="0.18" r="56" />
        {/* Broad tunic shoulders */}
        <path
          d="M42 156c4-42 16-66 48-66s44 24 48 66a10 10 0 0 1-10 10H52a10 10 0 0 1-10-10Z"
          fill="#6b4f3a"
          stroke="#263349"
          strokeWidth="4"
        />
        {/* Heavy leather blacksmith apron */}
        <path
          d="M62 104h56l6 62H56Z"
          fill="#b45309"
          stroke="#263349"
          strokeLinejoin="round"
          strokeWidth="3.5"
        />
        {/* Apron straps & brass rivets */}
        <path
          d="M68 92v16M112 92v16"
          stroke="#92400e"
          strokeLinecap="round"
          strokeWidth="6"
        />
        <circle
          cx="68"
          cy="111"
          fill="#fde68a"
          r="3"
          stroke="#263349"
          strokeWidth="1.8"
        />
        <circle
          cx="112"
          cy="111"
          fill="#fde68a"
          r="3"
          stroke="#263349"
          strokeWidth="1.8"
        />
        {/* Held smithing hammer */}
        <g transform="rotate(14 142 126)">
          <rect
            fill="#8d6e63"
            height="54"
            rx="4"
            stroke="#263349"
            strokeWidth="3"
            width="10"
            x="137"
            y="96"
          />
          <rect
            fill="#64748b"
            height="22"
            rx="5"
            stroke="#263349"
            strokeWidth="3.5"
            width="36"
            x="124"
            y="78"
          />
          <rect fill="#cbd5e1" height="5" rx="2" width="24" x="130" y="83" />
        </g>
        {/* Head */}
        <circle
          cx="90"
          cy="66"
          fill="#fffaf0"
          r="31"
          stroke="#263349"
          strokeWidth="4"
        />
        {/* Bushy reddish-brown beard */}
        <path
          d="M62 72q28 36 56 0-6 26-28 28-22-2-28-28Z"
          fill="#9a3412"
          stroke="#263349"
          strokeLinejoin="round"
          strokeWidth="3.5"
        />
        {/* Bandana + brass smithing goggles on forehead */}
        <path
          d="M58 56q32-24 64 0-32-6-64 0Z"
          fill="#ea580c"
          stroke="#263349"
          strokeLinejoin="round"
          strokeWidth="3.5"
        />
        <circle
          cx="77"
          cy="47"
          fill="#fde68a"
          r="9"
          stroke="#263349"
          strokeWidth="3"
        />
        <circle
          cx="103"
          cy="47"
          fill="#fde68a"
          r="9"
          stroke="#263349"
          strokeWidth="3"
        />
        <path d="M86 47h8" stroke="#263349" strokeWidth="3" />
        {/* Rosy cheeks */}
        <ellipse
          cx="69"
          cy="70"
          fill="#fca5a5"
          fillOpacity="0.65"
          rx="5.5"
          ry="3.2"
        />
        <ellipse
          cx="111"
          cy="70"
          fill="#fca5a5"
          fillOpacity="0.65"
          rx="5.5"
          ry="3.2"
        />
        {/* Eyes */}
        <g className={styles.portraitEyes}>
          <circle cx="78" cy="64" fill="#263349" r="4" />
          <circle cx="102" cy="64" fill="#263349" r="4" />
          <circle cx="79.4" cy="62.5" fill="#fffaf0" r="1.4" />
          <circle cx="103.4" cy="62.5" fill="#fffaf0" r="1.4" />
        </g>
        {/* Warm grin / speaking mouth */}
        {isSpeaking ? (
          <ellipse cx="90" cy="78" fill="#263349" rx="5.8" ry="4.4" />
        ) : (
          <path
            d="M82 76q8 6 16 0"
            fill="none"
            stroke="#fffaf0"
            strokeLinecap="round"
            strokeWidth="3"
          />
        )}
        {/* Floating forge sparks */}
        <path
          d="M32 64l3 7 7 3-7 3-3 7-3-7-7-3 7-3Z"
          fill="#ffdb57"
          stroke="#263349"
          strokeLinejoin="round"
          strokeWidth="1.8"
        />
        <circle
          cx="44"
          cy="44"
          fill="#fb923c"
          r="3.5"
          stroke="#263349"
          strokeWidth="1.5"
        />
      </svg>
    );
  }

  if (shape === "gem-tent") {
    // Lyra the Gemologist — violet lapidary hood, golden jeweler spectacles, crystal pendant & cut gem
    return (
      <svg
        aria-hidden="true"
        className={styles.portraitSvg}
        viewBox="0 0 180 180"
      >
        {/* Arcane crystal aura */}
        <circle cx="90" cy="100" fill="#a78bfa" fillOpacity="0.18" r="56" />
        {/* Hooded mantle back */}
        <path
          d="M48 74q42-56 84 0l8 80a10 10 0 0 1-10 12H50a10 10 0 0 1-10-12Z"
          fill="#5b21b6"
          stroke="#263349"
          strokeLinejoin="round"
          strokeWidth="4"
        />
        {/* Inner lavender cloak */}
        <path
          d="M54 156c4-38 14-64 36-64s32 26 36 64a10 10 0 0 1-10 10H64a10 10 0 0 1-10-10Z"
          fill="#7c3aed"
          stroke="#263349"
          strokeWidth="3.5"
        />
        {/* Gold-trimmed shawl + crystal pendant */}
        <path
          d="M62 96q28 16 56 0l4 14q-32 16-64 0Z"
          fill="#ede9fe"
          stroke="#263349"
          strokeLinejoin="round"
          strokeWidth="3.2"
        />
        <path
          d="M90 112l9 12-9 13-9-13Z"
          fill="#38bdf8"
          stroke="#263349"
          strokeLinejoin="round"
          strokeWidth="2.8"
        />
        {/* Levitating cut amethyst gem beside her */}
        <g className={styles.shrineOrbFloat}>
          <path
            d="M144 86l13 13-13 18-13-18Z"
            fill="#c084fc"
            stroke="#263349"
            strokeLinejoin="round"
            strokeWidth="3"
          />
          <path d="M144 86l5 13-5 18-5-18Z" fill="#f3e8ff" fillOpacity="0.6" />
        </g>
        {/* Head */}
        <circle
          cx="90"
          cy="66"
          fill="#fffaf0"
          r="29"
          stroke="#263349"
          strokeWidth="4"
        />
        {/* Golden round lapidary spectacles */}
        <circle
          cx="78"
          cy="64"
          fill="#e0f2fe"
          fillOpacity="0.45"
          r="9.5"
          stroke="#d97706"
          strokeWidth="2.8"
        />
        <circle
          cx="102"
          cy="64"
          fill="#e0f2fe"
          fillOpacity="0.45"
          r="9.5"
          stroke="#d97706"
          strokeWidth="2.8"
        />
        <path d="M87.5 64h5" stroke="#d97706" strokeWidth="2.6" />
        {/* Eyes */}
        <g className={styles.portraitEyes}>
          <circle cx="78" cy="64" fill="#263349" r="3.8" />
          <circle cx="102" cy="64" fill="#263349" r="3.8" />
          <circle cx="79.3" cy="62.6" fill="#fffaf0" r="1.3" />
          <circle cx="103.3" cy="62.6" fill="#fffaf0" r="1.3" />
        </g>
        {/* Rosy cheeks */}
        <ellipse
          cx="69"
          cy="73"
          fill="#f9a8d4"
          fillOpacity="0.55"
          rx="5"
          ry="2.8"
        />
        <ellipse
          cx="111"
          cy="73"
          fill="#f9a8d4"
          fillOpacity="0.55"
          rx="5"
          ry="2.8"
        />
        {/* Smile / speaking mouth */}
        {isSpeaking ? (
          <ellipse cx="90" cy="78" fill="#263349" rx="5" ry="3.8" />
        ) : (
          <path
            d="M83 77q7 6 14 0"
            fill="none"
            stroke="#263349"
            strokeLinecap="round"
            strokeWidth="3"
          />
        )}
        {/* Starlight sparkles */}
        <path
          d="M34 52l3 8 8 3-8 3-3 8-3-8-8-3 8-3Z"
          fill="#fef08a"
          stroke="#263349"
          strokeLinejoin="round"
          strokeWidth="1.8"
        />
      </svg>
    );
  }

  if (shape === "merchant-tent") {
    // Milo the Merchant — jaunty feathered cap, warm vest, neckerchief & golden coin pouch
    return (
      <svg
        aria-hidden="true"
        className={styles.portraitSvg}
        viewBox="0 0 180 180"
      >
        {/* Warm golden aura */}
        <circle cx="90" cy="102" fill="#facc15" fillOpacity="0.18" r="56" />
        {/* Merchant coat */}
        <path
          d="M48 156c4-40 14-66 42-66s38 26 42 66a10 10 0 0 1-10 10H58a10 10 0 0 1-10-10Z"
          fill="#0f766e"
          stroke="#263349"
          strokeWidth="4"
        />
        {/* Golden merchant vest lapels */}
        <path
          d="M72 92l18 28 18-28v74H72Z"
          fill="#eab308"
          stroke="#263349"
          strokeLinejoin="round"
          strokeWidth="3.2"
        />
        {/* Red traveler neckerchief */}
        <path
          d="M64 94q26 15 52 0l3 12q-29 14-58 0Z"
          fill="#ef4444"
          stroke="#263349"
          strokeLinejoin="round"
          strokeWidth="3.2"
        />
        {/* Brass coin pouch */}
        <g transform="translate(124 114)">
          <path
            d="M10 10h22l5 24a12 12 0 0 1-12 14h-8a12 12 0 0 1-12-14Z"
            fill="#d97706"
            stroke="#263349"
            strokeLinejoin="round"
            strokeWidth="3.2"
          />
          <circle
            cx="21"
            cy="28"
            fill="#ffdb57"
            r="7"
            stroke="#263349"
            strokeWidth="2.4"
          />
        </g>
        {/* Head */}
        <circle
          cx="90"
          cy="66"
          fill="#fffaf0"
          r="30"
          stroke="#263349"
          strokeWidth="4"
        />
        {/* Jaunty feathered merchant cap */}
        <path
          d="M52 54q38-32 76 0-38-5-76 0Z"
          fill="#0f766e"
          stroke="#263349"
          strokeLinejoin="round"
          strokeWidth="3.5"
        />
        <path
          d="M116 40q18-16 26-4-10 12-22 14Z"
          fill="#ffdb57"
          stroke="#263349"
          strokeLinejoin="round"
          strokeWidth="2.6"
        />
        {/* Rosy cheeks */}
        <ellipse
          cx="70"
          cy="72"
          fill="#fca5a5"
          fillOpacity="0.65"
          rx="5.5"
          ry="3.2"
        />
        <ellipse
          cx="110"
          cy="72"
          fill="#fca5a5"
          fillOpacity="0.65"
          rx="5.5"
          ry="3.2"
        />
        {/* Expressive eyes */}
        <g className={styles.portraitEyes}>
          <circle cx="78" cy="63" fill="#263349" r="4.1" />
          <circle cx="102" cy="63" fill="#263349" r="4.1" />
          <circle cx="79.4" cy="61.5" fill="#fffaf0" r="1.4" />
          <circle cx="103.4" cy="61.5" fill="#fffaf0" r="1.4" />
        </g>
        {/* Cheerful grin / speaking mouth */}
        {isSpeaking ? (
          <ellipse cx="90" cy="77" fill="#263349" rx="5.6" ry="4.2" />
        ) : (
          <path
            d="M80 74q10 9 20 0"
            fill="none"
            stroke="#263349"
            strokeLinecap="round"
            strokeWidth="3.2"
          />
        )}
        {/* Floating gold coin sparkle */}
        <path
          d="M36 58l3 7 7 3-7 3-3 7-3-7-7-3 7-3Z"
          fill="#ffdb57"
          stroke="#263349"
          strokeLinejoin="round"
          strokeWidth="1.8"
        />
      </svg>
    );
  }

  if (shape === "armory-rack") {
    // Sanctum Armory Rack — carved stone & timber stand holding sword, bow & runic staff
    return (
      <svg
        aria-hidden="true"
        className={styles.portraitSvg}
        viewBox="0 0 180 180"
      >
        <rect
          fill="#8d6e63"
          height="16"
          rx="6"
          stroke="#263349"
          strokeWidth="4"
          width="124"
          x="28"
          y="142"
        />
        <rect
          fill="#a1887f"
          height="88"
          rx="4"
          stroke="#263349"
          strokeWidth="3.5"
          width="12"
          x="42"
          y="56"
        />
        <rect
          fill="#a1887f"
          height="88"
          rx="4"
          stroke="#263349"
          strokeWidth="3.5"
          width="12"
          x="126"
          y="56"
        />
        <rect
          fill="#bcaaa4"
          height="12"
          rx="4"
          stroke="#263349"
          strokeWidth="3.5"
          width="112"
          x="34"
          y="70"
        />
        {/* Gleaming sword */}
        <path
          d="M72 138V44l6-12 6 12v94Z"
          fill="#e2e8f0"
          stroke="#263349"
          strokeLinejoin="round"
          strokeWidth="3.2"
        />
        <rect
          fill="#ffdb57"
          height="8"
          rx="3"
          stroke="#263349"
          strokeWidth="2.8"
          width="28"
          x="64"
          y="112"
        />
        {/* Runic staff */}
        <rect
          fill="#7c3aed"
          height="96"
          rx="4"
          stroke="#263349"
          strokeWidth="3"
          width="9"
          x="104"
          y="46"
        />
        <circle
          cx="108.5"
          cy="40"
          fill="#38bdf8"
          r="13"
          stroke="#263349"
          strokeWidth="3.2"
        />
        <circle cx="105" cy="36" fill="#fffaf0" r="3.5" />
        {/* Sparkles */}
        <path
          d="M34 46l2.5 6.5 6.5 2.5-6.5 2.5-2.5 6.5-2.5-6.5-6.5-2.5 6.5-2.5Z"
          fill="#fef08a"
          stroke="#263349"
          strokeLinejoin="round"
          strokeWidth="1.8"
        />
      </svg>
    );
  }

  if (shape === "relic-pedestal") {
    // Sanctum Relic Pedestal — carved stone altar with levitating relic emblem
    return (
      <svg
        aria-hidden="true"
        className={styles.portraitSvg}
        viewBox="0 0 180 180"
      >
        <rect
          fill="#cbd5e1"
          height="20"
          rx="6"
          stroke="#263349"
          strokeWidth="4"
          width="108"
          x="36"
          y="142"
        />
        <path
          d="M58 142l8-48h48l8 48Z"
          fill="#e2e8f0"
          stroke="#263349"
          strokeLinejoin="round"
          strokeWidth="4"
        />
        <rect
          fill="#f1f5f9"
          height="14"
          rx="5"
          stroke="#263349"
          strokeWidth="3.5"
          width="80"
          x="50"
          y="86"
        />
        {/* Levitating golden relic crest */}
        <g className={styles.shrineOrbFloat}>
          <circle
            cx="90"
            cy="54"
            fill={accentColor}
            fillOpacity="0.22"
            r="30"
          />
          <path
            d="M90 26l22 28-22 24-22-24Z"
            fill="#ffdb57"
            stroke="#263349"
            strokeLinejoin="round"
            strokeWidth="3.5"
          />
          <circle
            cx="90"
            cy="52"
            fill={accentColor}
            r="8"
            stroke="#263349"
            strokeWidth="2.5"
          />
        </g>
      </svg>
    );
  }

  if (shape === "sealed-tower-gate") {
    // Barricaded Stonewatch Spire gate
    return (
      <svg
        aria-hidden="true"
        className={styles.portraitSvg}
        viewBox="0 0 180 180"
      >
        <path
          d="M38 156V78a52 52 0 0 1 104 0v78Z"
          fill="#94a3b8"
          stroke="#263349"
          strokeWidth="4"
        />
        <path
          d="M58 156V86a32 32 0 0 1 64 0v70Z"
          fill="#334155"
          stroke="#263349"
          strokeWidth="3.5"
        />
        {/* Crossed wooden barricade planks */}
        <path
          d="M36 96l108 32M36 128l108-32"
          stroke="#b45309"
          strokeLinecap="round"
          strokeWidth="12"
        />
        <path
          d="M36 96l108 32M36 128l108-32"
          stroke="#263349"
          strokeLinecap="round"
          strokeWidth="2.5"
        />
        <circle
          cx="90"
          cy="112"
          fill="#ef4444"
          r="13"
          stroke="#263349"
          strokeWidth="3"
        />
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
  emoteIcon,
  interactionKind,
  isSpeaking,
  npc,
  stageTheme,
}: NpcVisualStageProps) {
  const [failedUrls, setFailedUrls] = useState<Record<string, boolean>>({});
  const visual = npc.definition.visual;
  const accentColor = visual?.accentColor ?? "#d97706";
  const shape = resolveNpcPortraitShape(npc);
  const theme = stageTheme ?? resolveNpcStageTheme(npc);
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
  const hasCustomPortrait = Boolean(activeStripUrl || showCustomImage);

  const markFailed = (url: string) => {
    setFailedUrls((prev) => ({ ...prev, [url]: true }));
  };

  return (
    <div
      className={styles.stageFigureWrap}
      data-speaking={isSpeaking}
      data-theme={theme}
    >
      <StageEmoteBadge
        accentColor={accentColor}
        emoteIcon={emoteIcon}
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
            height={228}
            onError={() => markFailed(iconUrl)}
            src={iconUrl}
            width={228}
          />
        ) : (
          <ProceduralNpcPortrait
            accentColor={accentColor}
            isSpeaking={isSpeaking}
            shape={shape}
          />
        )}
      </div>

      {hasCustomPortrait ? null : (
        <div aria-hidden="true" className={styles.stageFloorPad} />
      )}
    </div>
  );
}
