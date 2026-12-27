/** @jsxRuntime automatic */
/** @jsxImportSource react */
"use client";

import { getWeaponIconSrc } from "../data/weaponVisualSet";
import {
  getWeaponBaseById,
  type WeaponBaseFamily,
  type WeaponBaseKey,
} from "../logic/weaponGems";
import forgeStyles from "./WeaponForgeModal.module.scss";

interface WeaponStageIllustrationProps {
  color: string;
  family: WeaponBaseFamily;
  size?: number;
  weaponKey?: WeaponBaseKey;
}

/**
 * Renders the sketchbook SVG shapes for a specific melee weapon key.
 */
function renderMeleeGlyph(weaponKey: WeaponBaseKey | undefined, color: string) {
  switch (weaponKey) {
    case "punch":
      return (
        <>
          {/* Wrapped brawler fist + knuckle impact lines */}
          <path
            d="M20 44V31a5 5 0 0 1 10 0v5h1v-8a5 5 0 0 1 10 0v8h1v-7a5 5 0 0 1 10 0v7h1v-4a5 5 0 0 1 10 0v18c0 11-8 18-19 18H36c-9 0-16-6-16-15Z"
            fill={color}
            stroke="#263349"
            strokeLinejoin="round"
            strokeWidth="3.4"
          />
          {/* Knuckle wrap band */}
          <rect
            fill="#fffaf0"
            height="10"
            rx="3"
            stroke="#263349"
            strokeWidth="2.8"
            width="42"
            x="21"
            y="43"
          />
          {/* Thumb tucked across front */}
          <path
            d="M22 44c0-5 4-8 10-8h9a4.5 4.5 0 0 1 0 9h-8"
            fill="#ffe494"
            stroke="#263349"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth="3"
          />
          {/* Impact motion lines */}
          <path
            d="M30 16l2-6M43 14V8M56 16l4-5"
            stroke="#263349"
            strokeLinecap="round"
            strokeWidth="2.8"
          />
        </>
      );
    case "spear":
      return (
        <>
          <line
            stroke="#263349"
            strokeLinecap="round"
            strokeWidth="7"
            x1="15"
            x2="56"
            y1="69"
            y2="28"
          />
          <line
            stroke="#b45309"
            strokeLinecap="round"
            strokeWidth="3"
            x1="15"
            x2="56"
            y1="69"
            y2="28"
          />
          <path
            d="M52 24L72 12L60 32L52 24Z"
            fill={color}
            stroke="#263349"
            strokeLinejoin="round"
            strokeWidth="3.2"
          />
          <path
            d="M46 31l7 7"
            stroke="#ffe494"
            strokeLinecap="round"
            strokeWidth="4"
          />
        </>
      );
    case "katana":
      return (
        <>
          <path
            d="M24 60Q48 42 70 14L65 13Q44 37 21 56Z"
            fill={color}
            stroke="#263349"
            strokeLinejoin="round"
            strokeWidth="3.2"
          />
          <line
            stroke="#263349"
            strokeLinecap="round"
            strokeWidth="6"
            x1="13"
            x2="24"
            y1="71"
            y2="60"
          />
          <ellipse
            cx="24"
            cy="59"
            fill="#ffe494"
            rx="7"
            ry="3.5"
            stroke="#263349"
            strokeWidth="2.6"
            transform="rotate(45 24 59)"
          />
        </>
      );
    case "twin-daggers":
      return (
        <>
          <path
            d="M16 64L52 20L57 18L55 24L22 68Z"
            fill={color}
            stroke="#263349"
            strokeLinejoin="round"
            strokeWidth="3"
          />
          <path
            d="M68 64L32 20L27 18L29 24L62 68Z"
            fill={color}
            stroke="#263349"
            strokeLinejoin="round"
            strokeWidth="3"
          />
          <path
            d="M16 55l12 10M68 55l-12 10"
            stroke="#ffe494"
            strokeLinecap="round"
            strokeWidth="4.5"
          />
        </>
      );
    case "claws":
      return (
        <>
          <path
            d="M22 50Q38 18 64 14Q46 32 34 52Z"
            fill={color}
            stroke="#263349"
            strokeLinejoin="round"
            strokeWidth="2.8"
          />
          <path
            d="M28 58Q48 30 70 28Q52 44 40 60Z"
            fill={color}
            stroke="#263349"
            strokeLinejoin="round"
            strokeWidth="2.8"
          />
          <path
            d="M34 66Q54 46 72 46Q56 58 46 68Z"
            fill={color}
            stroke="#263349"
            strokeLinejoin="round"
            strokeWidth="2.8"
          />
          <rect
            fill="#ffe494"
            height="12"
            rx="5"
            stroke="#263349"
            strokeWidth="3"
            transform="rotate(38 28 58)"
            width="28"
            x="14"
            y="52"
          />
        </>
      );
    case "nunchucks":
      return (
        <>
          <rect
            fill={color}
            height="34"
            rx="5"
            stroke="#263349"
            strokeWidth="3.2"
            transform="rotate(-22 25 50)"
            width="11"
            x="19"
            y="33"
          />
          <rect
            fill={color}
            height="34"
            rx="5"
            stroke="#263349"
            strokeWidth="3.2"
            transform="rotate(22 59 50)"
            width="11"
            x="53"
            y="33"
          />
          <path
            d="M23 32Q42 12 61 32"
            fill="none"
            stroke="#263349"
            strokeDasharray="5 4"
            strokeLinecap="round"
            strokeWidth="4"
          />
        </>
      );
    case "polearm":
      return (
        <>
          <line
            stroke="#263349"
            strokeLinecap="round"
            strokeWidth="7"
            x1="18"
            x2="62"
            y1="70"
            y2="20"
          />
          <line
            stroke="#b45309"
            strokeLinecap="round"
            strokeWidth="3"
            x1="18"
            x2="62"
            y1="70"
            y2="20"
          />
          <path
            d="M52 24Q68 18 70 38Q58 38 48 34Z"
            fill={color}
            stroke="#263349"
            strokeLinejoin="round"
            strokeWidth="3"
          />
          <polygon
            fill="#ffe494"
            points="66,11 63,25 55,19"
            stroke="#263349"
            strokeLinejoin="round"
            strokeWidth="2.8"
          />
        </>
      );
    case "scythe":
      return (
        <>
          <path
            d="M20 72Q28 40 42 18"
            fill="none"
            stroke="#263349"
            strokeLinecap="round"
            strokeWidth="7"
          />
          <path
            d="M20 72Q28 40 42 18"
            fill="none"
            stroke="#92400e"
            strokeLinecap="round"
            strokeWidth="3"
          />
          <path
            d="M38 18Q66 14 70 40Q56 26 36 28Z"
            fill={color}
            stroke="#263349"
            strokeLinejoin="round"
            strokeWidth="3.2"
          />
        </>
      );
    case "warhammer":
      return (
        <>
          <line
            stroke="#263349"
            strokeLinecap="round"
            strokeWidth="8"
            x1="18"
            x2="54"
            y1="68"
            y2="32"
          />
          <line
            stroke="#b45309"
            strokeLinecap="round"
            strokeWidth="3.5"
            x1="18"
            x2="54"
            y1="68"
            y2="32"
          />
          <rect
            fill={color}
            height="20"
            rx="4"
            stroke="#263349"
            strokeWidth="3.4"
            transform="rotate(45 54 30)"
            width="34"
            x="37"
            y="20"
          />
          <line
            stroke="#ffe494"
            strokeLinecap="round"
            strokeWidth="3"
            x1="46"
            x2="62"
            y1="22"
            y2="38"
          />
        </>
      );
    case "anchor":
      return (
        <>
          <circle
            cx="42"
            cy="18"
            fill="none"
            r="6"
            stroke="#263349"
            strokeWidth="3.5"
          />
          <line
            stroke="#263349"
            strokeLinecap="round"
            strokeWidth="5"
            x1="42"
            x2="42"
            y1="24"
            y2="66"
          />
          <line
            stroke="#263349"
            strokeLinecap="round"
            strokeWidth="5"
            x1="28"
            x2="56"
            y1="33"
            y2="33"
          />
          <path
            d="M19 48Q22 70 42 70Q62 70 65 48"
            fill="none"
            stroke={color}
            strokeLinecap="round"
            strokeWidth="8"
          />
          <path
            d="M19 48Q22 70 42 70Q62 70 65 48"
            fill="none"
            stroke="#263349"
            strokeLinecap="round"
            strokeWidth="3.5"
          />
          <polygon
            fill={color}
            points="14,51 20,40 25,51"
            stroke="#263349"
            strokeLinejoin="round"
            strokeWidth="2.4"
          />
          <polygon
            fill={color}
            points="59,51 64,40 70,51"
            stroke="#263349"
            strokeLinejoin="round"
            strokeWidth="2.4"
          />
        </>
      );
    case "shield":
      return (
        <>
          <path
            d="M42 12L66 22V44C66 58 55 68 42 73C29 68 18 58 18 44V22Z"
            fill={color}
            stroke="#263349"
            strokeLinejoin="round"
            strokeWidth="3.5"
          />
          <path
            d="M42 19L59 26V43C59 53 51 61 42 65C33 61 25 53 25 43V26Z"
            fill="none"
            stroke="#ffe494"
            strokeWidth="2.8"
          />
          <circle
            cx="42"
            cy="42"
            fill="#ffe494"
            r="7"
            stroke="#263349"
            strokeWidth="3"
          />
        </>
      );
    case "whip":
      return (
        <>
          <path
            d="M22 64C12 46 22 22 44 20C60 18 68 30 62 42C56 54 40 50 42 38C44 30 52 30 54 36"
            fill="none"
            stroke="#263349"
            strokeLinecap="round"
            strokeWidth="7"
          />
          <path
            d="M22 64C12 46 22 22 44 20C60 18 68 30 62 42C56 54 40 50 42 38C44 30 52 30 54 36"
            fill="none"
            stroke={color}
            strokeLinecap="round"
            strokeWidth="3.2"
          />
          <line
            stroke="#263349"
            strokeLinecap="round"
            strokeWidth="7"
            x1="16"
            x2="28"
            y1="71"
            y2="59"
          />
          <line
            stroke="#ffe494"
            strokeLinecap="round"
            strokeWidth="3"
            x1="16"
            x2="28"
            y1="71"
            y2="59"
          />
        </>
      );
    default:
      // Greatsword & generic melee blade
      return (
        <>
          <path
            d="M19 65L63 21L69 15L69 27L25 71Z"
            fill={color}
            stroke="#263349"
            strokeLinejoin="round"
            strokeWidth="3.5"
          />
          <path
            d="M27 57L62 22"
            stroke="#fffaf0"
            strokeLinecap="round"
            strokeWidth="3"
          />
          <path
            d="M17 48L36 67"
            stroke="#263349"
            strokeLinecap="round"
            strokeWidth="6.5"
          />
          <path
            d="M18 49L35 66"
            stroke="#ffe494"
            strokeLinecap="round"
            strokeWidth="2.8"
          />
          <circle
            cx="15"
            cy="69"
            fill="#ffe494"
            r="5"
            stroke="#263349"
            strokeWidth="3"
          />
        </>
      );
  }
}

/**
 * Renders the sketchbook SVG shapes for a specific ranged weapon key.
 */
function renderRangedGlyph(
  weaponKey: WeaponBaseKey | undefined,
  color: string,
) {
  switch (weaponKey) {
    case "arcane-bolt":
      return (
        <>
          <line
            stroke="#263349"
            strokeLinecap="round"
            strokeWidth="7"
            x1="18"
            x2="54"
            y1="66"
            y2="30"
          />
          <line
            stroke="#92400e"
            strokeLinecap="round"
            strokeWidth="3"
            x1="18"
            x2="54"
            y1="66"
            y2="30"
          />
          <polygon
            fill={color}
            points="60,10 64,22 76,26 64,30 60,42 56,30 44,26 56,22"
            stroke="#263349"
            strokeLinejoin="round"
            strokeWidth="2.8"
          />
        </>
      );
    case "crossbow":
    case "repeater-crossbow":
      return (
        <>
          <path
            d="M52 16Q68 42 52 68"
            fill="none"
            stroke="#263349"
            strokeLinecap="round"
            strokeWidth="7"
          />
          <path
            d="M52 16Q68 42 52 68"
            fill="none"
            stroke={color}
            strokeLinecap="round"
            strokeWidth="3.2"
          />
          <line
            stroke="#263349"
            strokeWidth="2.2"
            x1="52"
            x2="32"
            y1="18"
            y2="42"
          />
          <line
            stroke="#263349"
            strokeWidth="2.2"
            x1="52"
            x2="32"
            y1="66"
            y2="42"
          />
          <rect
            fill="#b45309"
            height="10"
            rx="4"
            stroke="#263349"
            strokeWidth="3"
            width="46"
            x="16"
            y="37"
          />
          {weaponKey === "repeater-crossbow" ? (
            <rect
              fill="#ffe494"
              height="9"
              rx="2"
              stroke="#263349"
              strokeWidth="2.4"
              width="14"
              x="30"
              y="28"
            />
          ) : null}
          <polygon
            fill="#ffe494"
            points="74,42 62,35 64,42 62,49"
            stroke="#263349"
            strokeLinejoin="round"
            strokeWidth="2.6"
          />
        </>
      );
    case "chakram":
      return (
        <>
          <circle
            cx="42"
            cy="42"
            fill="none"
            r="24"
            stroke="#263349"
            strokeWidth="12"
          />
          <circle
            cx="42"
            cy="42"
            fill="none"
            r="24"
            stroke={color}
            strokeWidth="6.5"
          />
          <circle
            cx="42"
            cy="42"
            fill="none"
            r="24"
            stroke="#ffe494"
            strokeDasharray="10 14"
            strokeWidth="2.4"
          />
        </>
      );
    case "throwing-cards":
      return (
        <>
          <rect
            fill="#fffaf0"
            height="38"
            rx="4"
            stroke="#263349"
            strokeWidth="3"
            transform="rotate(-18 32 44)"
            width="26"
            x="19"
            y="25"
          />
          <rect
            fill="#fffaf0"
            height="38"
            rx="4"
            stroke="#263349"
            strokeWidth="3"
            transform="rotate(14 48 42)"
            width="26"
            x="35"
            y="23"
          />
          <polygon
            fill={color}
            points="48,32 54,42 48,52 42,42"
            stroke="#263349"
            strokeWidth="2"
          />
        </>
      );
    case "skull-cannon":
      return (
        <>
          <circle
            cx="42"
            cy="38"
            fill={color}
            r="21"
            stroke="#263349"
            strokeWidth="3.4"
          />
          <rect
            fill={color}
            height="14"
            rx="4"
            stroke="#263349"
            strokeWidth="3.2"
            width="24"
            x="30"
            y="52"
          />
          <circle cx="34" cy="36" fill="#263349" r="4.5" />
          <circle cx="50" cy="36" fill="#263349" r="4.5" />
          <path
            d="M36 58v6M42 58v6M48 58v6"
            stroke="#263349"
            strokeWidth="2.5"
          />
        </>
      );
    case "torches":
      return (
        <>
          <line
            stroke="#263349"
            strokeLinecap="round"
            strokeWidth="9"
            x1="28"
            x2="46"
            y1="70"
            y2="40"
          />
          <line
            stroke="#b45309"
            strokeLinecap="round"
            strokeWidth="4.5"
            x1="28"
            x2="46"
            y1="70"
            y2="40"
          />
          <path
            d="M46 42C34 36 34 20 48 10C48 18 58 18 56 30C55 37 51 42 46 42Z"
            fill={color}
            stroke="#263349"
            strokeLinejoin="round"
            strokeWidth="3.2"
          />
          <path
            d="M47 38C42 34 43 26 49 21C51 27 52 34 47 38Z"
            fill="#ffe494"
          />
        </>
      );
    case "pistol":
    case "hand-cannon":
    case "machine-gun":
    case "shotgun":
    case "sniper-rifle":
    case "grenade-launcher":
      return (
        <>
          {/* Barrel & receiver */}
          <rect
            fill={color}
            height={weaponKey === "grenade-launcher" ? 15 : 11}
            rx="3"
            stroke="#263349"
            strokeWidth="3.2"
            width={
              weaponKey === "sniper-rifle" || weaponKey === "shotgun" ? 56 : 44
            }
            x={
              weaponKey === "sniper-rifle" || weaponKey === "shotgun" ? 14 : 20
            }
            y="32"
          />
          {/* Grip */}
          <path
            d="M24 43L18 62H29L33 43Z"
            fill="#92400e"
            stroke="#263349"
            strokeLinejoin="round"
            strokeWidth="3"
          />
          {/* Scope on sniper */}
          {weaponKey === "sniper-rifle" ? (
            <rect
              fill="#ffe494"
              height="7"
              rx="3"
              stroke="#263349"
              strokeWidth="2.4"
              width="24"
              x="28"
              y="22"
            />
          ) : null}
          {/* Drum on grenade launcher or mag on machine gun */}
          {weaponKey === "grenade-launcher" ? (
            <circle
              cx="40"
              cy="46"
              fill="#ffe494"
              r="9"
              stroke="#263349"
              strokeWidth="2.8"
            />
          ) : null}
          {weaponKey === "machine-gun" ? (
            <rect fill="#263349" height="16" rx="2" width="7" x="40" y="43" />
          ) : null}
        </>
      );
    default:
      // Bow
      return (
        <>
          <path
            d="M24 14Q58 42 24 70"
            fill="none"
            stroke="#263349"
            strokeLinecap="round"
            strokeWidth="8"
          />
          <path
            d="M24 14Q58 42 24 70"
            fill="none"
            stroke={color}
            strokeLinecap="round"
            strokeWidth="4"
          />
          <line
            stroke="#263349"
            strokeDasharray="3 3"
            strokeWidth="2.2"
            x1="24"
            x2="24"
            y1="16"
            y2="68"
          />
          <line
            stroke="#263349"
            strokeLinecap="round"
            strokeWidth="3.6"
            x1="14"
            x2="68"
            y1="42"
            y2="42"
          />
          <polygon
            fill="#ffe494"
            points="73,42 60,34 63,42 60,50"
            stroke="#263349"
            strokeLinejoin="round"
            strokeWidth="2.6"
          />
        </>
      );
  }
}

/**
 * Renders the sketchbook SVG shapes for a specific beam focus key.
 */
function renderBeamGlyph(weaponKey: WeaponBaseKey | undefined, color: string) {
  switch (weaponKey) {
    case "frost-ray":
      return (
        <>
          <line
            stroke="#263349"
            strokeLinecap="round"
            strokeWidth="7"
            x1="18"
            x2="48"
            y1="66"
            y2="36"
          />
          <line
            stroke="#38bdf8"
            strokeLinecap="round"
            strokeWidth="3"
            x1="18"
            x2="48"
            y1="66"
            y2="36"
          />
          <path
            d="M56 12v28M42 26h28M46 16l20 20M66 16L46 36"
            stroke="#263349"
            strokeLinecap="round"
            strokeWidth="5"
          />
          <path
            d="M56 12v28M42 26h28M46 16l20 20M66 16L46 36"
            stroke={color}
            strokeLinecap="round"
            strokeWidth="2.6"
          />
        </>
      );
    case "arc-conduit":
      return (
        <>
          <line
            stroke="#263349"
            strokeLinecap="round"
            strokeWidth="7"
            x1="20"
            x2="46"
            y1="66"
            y2="40"
          />
          <line
            stroke="#d97706"
            strokeLinecap="round"
            strokeWidth="3"
            x1="20"
            x2="46"
            y1="66"
            y2="40"
          />
          <polygon
            fill={color}
            points="58,10 44,30 55,30 48,46 68,24 56,24"
            stroke="#263349"
            strokeLinejoin="round"
            strokeWidth="2.8"
          />
        </>
      );
    case "solar-lance":
      return (
        <>
          <line
            stroke="#263349"
            strokeLinecap="round"
            strokeWidth="7"
            x1="16"
            x2="48"
            y1="68"
            y2="36"
          />
          <line
            stroke="#d97706"
            strokeLinecap="round"
            strokeWidth="3"
            x1="16"
            x2="48"
            y1="68"
            y2="36"
          />
          <circle
            cx="56"
            cy="26"
            fill={color}
            r="13"
            stroke="#263349"
            strokeWidth="3.2"
          />
          <circle cx="56" cy="26" fill="#fffaf0" r="5" />
          <path
            d="M56 7v4M75 26h-4M69 13l-3 3M43 13l3 3"
            stroke="#263349"
            strokeLinecap="round"
            strokeWidth="3"
          />
        </>
      );
    case "void-siphon":
      return (
        <>
          <path
            d="M20 66L44 42M44 42L44 18M44 42L68 42"
            fill="none"
            stroke="#263349"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth="6.5"
          />
          <circle
            cx="58"
            cy="26"
            fill={color}
            r="10"
            stroke="#263349"
            strokeWidth="3"
          />
          <circle cx="58" cy="26" fill="#fffaf0" r="3.5" />
        </>
      );
    default:
      // Prism Staff
      return (
        <>
          <line
            stroke="#263349"
            strokeLinecap="round"
            strokeWidth="7"
            x1="20"
            x2="52"
            y1="66"
            y2="34"
          />
          <line
            stroke="#b45309"
            strokeLinecap="round"
            strokeWidth="3"
            x1="20"
            x2="52"
            y1="66"
            y2="34"
          />
          <polygon
            fill={color}
            points="58,10 72,24 58,38 44,24"
            stroke="#263349"
            strokeLinejoin="round"
            strokeWidth="3.2"
          />
          <polygon fill="#fffaf0" points="58,16 64,24 58,29 52,24" />
          <path
            d="M58 4V8M74 24H78M68 12L72 8"
            stroke="#ffe494"
            strokeLinecap="round"
            strokeWidth="3"
          />
        </>
      );
  }
}

/**
 * Hand-drawn sketchbook weapon illustration matching the specific `weaponKey`
 * (e.g. fist for `punch`, bow for `bow`, katana for `katana`, prism for `prism-staff`).
 * @param props - Weapon accent color, family, and concrete `weaponKey`
 * @returns Crisp 84×84 sketchbook weapon SVG
 */
export function WeaponStageIllustration({
  color,
  family,
  size,
  weaponKey,
}: WeaponStageIllustrationProps) {
  const sizeStyle = size ? { height: size, width: size } : undefined;
  const iconSrc = getWeaponIconSrc(weaponKey);
  if (iconSrc) {
    return (
      // biome-ignore lint/performance/noImgElement: static hand-drawn weapon icon under public/the-wanderers/weapons/
      <img
        alt=""
        aria-hidden="true"
        className={forgeStyles.weaponIllustration}
        draggable={false}
        src={iconSrc}
        style={{ ...sizeStyle, objectFit: "contain" }}
      />
    );
  }
  let content: React.ReactNode;
  if (family === "melee") {
    content = renderMeleeGlyph(weaponKey, color);
  } else if (family === "ranged") {
    content = renderRangedGlyph(weaponKey, color);
  } else {
    content = renderBeamGlyph(weaponKey, color);
  }
  return (
    <svg
      aria-hidden="true"
      className={forgeStyles.weaponIllustration}
      style={sizeStyle}
      viewBox="0 0 84 84"
    >
      {content}
    </svg>
  );
}

interface WeaponIllustrationProps {
  color: string;
  family: WeaponBaseFamily;
  size?: number;
  weaponId?: string;
  weaponKey?: WeaponBaseKey;
}

/**
 * Sized weapon illustration helper that accepts either a `weaponKey` or a
 * catalog `weaponId` and delegates to `WeaponStageIllustration`.
 * @param props - Weapon color, family, optional size in px, and key or catalog ID
 * @returns Weapon illustration image or sketchbook SVG
 */
export function WeaponIllustration({
  color,
  family,
  size,
  weaponId,
  weaponKey,
}: WeaponIllustrationProps) {
  const resolvedKey =
    weaponKey ??
    (weaponId ? getWeaponBaseById(weaponId)?.weaponKey : undefined);
  return (
    <WeaponStageIllustration
      color={color}
      family={family}
      size={size}
      weaponKey={resolvedKey}
    />
  );
}
