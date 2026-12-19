/** @jsxRuntime automatic */
/** @jsxImportSource react */
"use client";

import type { ArenaPresetId } from "../../logic/powerLab/arena";

/** Display metadata for each preset card in the Test arena grid. */
export interface ArenaPresetCardMeta {
  /** Short group label shown on the card. */
  category: string;
  /** Short realistic use-case line shown under the description. */
  useFor: string;
}

/**
 * Card metadata keyed by canonical preset ID.
 * Add a matching entry here whenever a new preset is added to `ARENA_PRESET_CATALOG`.
 */
export const ARENA_PRESET_CARD_META: Record<
  ArenaPresetId,
  ArenaPresetCardMeta
> = {
  ambush: {
    category: "Combat",
    useFor: "Frontline rushers + backline shooters",
  },
  boss: {
    category: "Boss",
    useFor: "Telegraphs, CC & time-to-kill",
  },
  "boss-with-adds": {
    category: "Boss",
    useFor: "Boss cleave & add-clear triggers",
  },
  cluster: {
    category: "Pack",
    useFor: "AoE blasts, splash & chains",
  },
  "companion-pack": {
    category: "Allies",
    useFor: "Pack buffs & summon synergy",
  },
  "conduct-triad": {
    category: "Reactions",
    useFor: "Wet → Shock chaining vs. dry control",
  },
  "confined-arena": {
    category: "Combat",
    useFor: "Wall-bounce & knockback slams",
  },
  "elemental-arena": {
    category: "Reactions",
    useFor: "Fire, frost & lightning field combos",
  },
  "elite-pack": {
    category: "Combat",
    useFor: "2.5× HP elites for sustained DPS & DoTs",
  },
  "firing-squad": {
    category: "Combat",
    useFor: "Shields, parries & dodge timing",
  },
  "flank-pincer": {
    category: "Movement",
    useFor: "Two-sided threats & boomerang/whirlwind",
  },
  "infinite-dummy": {
    category: "Dummies",
    useFor: "Sustained DPS & DoT totals",
  },
  line: {
    category: "Pack",
    useFor: "Pierce, beams & linear projectiles",
  },
  "long-range-sniper": {
    category: "Movement",
    useFor: "Max-range reach, speed & homing",
  },
  "low-hp-executes": {
    category: "Pack",
    useFor: "25% HP execute, on-kill & resets",
  },
  "moving-targets": {
    category: "Movement",
    useFor: "Homing, boomerang & tracking",
  },
  "simulated-coop": {
    category: "Allies",
    useFor: "Local 1–4 player scaling (offline)",
  },
  "single-dummy": {
    category: "Dummies",
    useFor: "Single-hit damage & status checks",
  },
  surround: {
    category: "Pack",
    useFor: "360° rings, novas & knockback",
  },
};

const PLAYER_COLOR = "#2563eb";
const INK = "#263349";
const ENEMY = "#22a06b";
const WET = "#0ea5e9";
const BOSS = "#dc2626";
const ALLY = "#6366f1";
const DRY = "#94a3b8";

function PlayerDot({ x = 22, y = 26 }: { x?: number; y?: number }) {
  return (
    <g>
      <circle
        cx={x}
        cy={y}
        fill={PLAYER_COLOR}
        r={5.5}
        stroke={INK}
        strokeWidth={1.5}
      />
      <circle cx={x + 1.8} cy={y - 1.2} fill="#fff" r={1.2} />
    </g>
  );
}

function EnemyDot({
  color = ENEMY,
  r = 4.2,
  x,
  y,
}: {
  color?: string;
  r?: number;
  x: number;
  y: number;
}) {
  return (
    <circle cx={x} cy={y} fill={color} r={r} stroke={INK} strokeWidth={1.2} />
  );
}

function renderPresetShapes(presetId: ArenaPresetId) {
  switch (presetId) {
    case "single-dummy":
      return (
        <>
          <line
            stroke="#94a3b8"
            strokeDasharray="3 3"
            strokeWidth={1}
            x1={29}
            x2={72}
            y1={26}
            y2={26}
          />
          <PlayerDot x={24} y={26} />
          <EnemyDot color={ENEMY} r={5} x={78} y={26} />
        </>
      );
    case "infinite-dummy":
      return (
        <>
          <PlayerDot x={24} y={26} />
          <circle
            cx={78}
            cy={26}
            fill="none"
            r={9}
            stroke="#ca8a04"
            strokeDasharray="3 2"
            strokeWidth={1.5}
          />
          <EnemyDot color="#eab308" r={5} x={78} y={26} />
          <text
            fill={INK}
            fontSize="9"
            fontWeight="800"
            textAnchor="middle"
            x={78}
            y={12}
          >
            ∞
          </text>
        </>
      );
    case "line":
      return (
        <>
          <line
            stroke="#2563eb66"
            strokeDasharray="2 3"
            strokeWidth={1.5}
            x1={26}
            x2={92}
            y1={26}
            y2={26}
          />
          <PlayerDot x={18} y={26} />
          <EnemyDot x={46} y={26} />
          <EnemyDot x={62} y={26} />
          <EnemyDot x={78} y={26} />
          <EnemyDot x={94} y={26} />
        </>
      );
    case "cluster":
      return (
        <>
          <PlayerDot x={20} y={26} />
          <circle
            cx={76}
            cy={26}
            fill="#ef444418"
            r={16}
            stroke="#ef444455"
            strokeDasharray="2 2"
            strokeWidth={1}
          />
          <EnemyDot x={70} y={20} />
          <EnemyDot x={82} y={21} />
          <EnemyDot x={76} y={29} />
          <EnemyDot x={68} y={32} />
          <EnemyDot x={85} y={32} />
        </>
      );
    case "surround":
      return (
        <>
          <circle
            cx={56}
            cy={26}
            fill="none"
            r={18}
            stroke="#94a3b866"
            strokeDasharray="2 3"
            strokeWidth={1}
          />
          <PlayerDot x={56} y={26} />
          <EnemyDot x={56} y={8} />
          <EnemyDot x={72} y={17} />
          <EnemyDot x={72} y={35} />
          <EnemyDot x={56} y={44} />
          <EnemyDot x={40} y={35} />
          <EnemyDot x={40} y={17} />
        </>
      );
    case "moving-targets":
      return (
        <>
          <PlayerDot x={20} y={26} />
          <path
            d="M 60 14 L 84 14 M 80 11 L 84 14 L 80 17"
            fill="none"
            stroke="#64748b"
            strokeWidth={1.3}
          />
          <EnemyDot x={56} y={14} />
          <path
            d="M 86 38 L 62 38 M 66 35 L 62 38 L 66 41"
            fill="none"
            stroke="#64748b"
            strokeWidth={1.3}
          />
          <EnemyDot x={90} y={38} />
          <EnemyDot x={72} y={26} />
        </>
      );
    case "firing-squad":
      return (
        <>
          <PlayerDot x={18} y={26} />
          {[12, 26, 40].map((y) => (
            <g key={y}>
              <line
                stroke="#dc2626"
                strokeDasharray="3 2"
                strokeWidth={1.2}
                x1={78}
                x2={34}
                y1={y}
                y2={26}
              />
              <EnemyDot color="#ea580c" x={84} y={y} />
            </g>
          ))}
        </>
      );
    case "boss":
      return (
        <>
          <PlayerDot x={24} y={26} />
          <circle
            cx={76}
            cy={26}
            fill="#dc26261a"
            r={18}
            stroke="#dc262655"
            strokeDasharray="3 2"
            strokeWidth={1.2}
          />
          <EnemyDot color={BOSS} r={10} x={76} y={26} />
        </>
      );
    case "confined-arena":
      return (
        <>
          <rect
            fill="#f1ece1"
            height={38}
            rx={4}
            stroke={INK}
            strokeWidth={2}
            width={88}
            x={12}
            y={7}
          />
          <PlayerDot x={28} y={26} />
          <EnemyDot x={66} y={18} />
          <EnemyDot x={76} y={32} />
          <EnemyDot x={86} y={24} />
        </>
      );
    case "elemental-arena":
      return (
        <>
          <circle cx={62} cy={17} fill="#f9731630" r={11} stroke="#f97316" />
          <circle cx={82} cy={22} fill="#38bdf830" r={11} stroke="#0ea5e9" />
          <circle cx={68} cy={36} fill="#eab30830" r={11} stroke="#ca8a04" />
          <PlayerDot x={22} y={26} />
          <EnemyDot x={62} y={17} />
          <EnemyDot x={82} y={22} />
          <EnemyDot x={68} y={36} />
        </>
      );
    case "companion-pack":
      return (
        <>
          <PlayerDot x={24} y={26} />
          <polygon
            fill={ALLY}
            points="39,14 43,18 39,22 35,18"
            stroke={INK}
            strokeWidth={1.1}
          />
          <polygon
            fill={ALLY}
            points="39,30 43,34 39,38 35,34"
            stroke={INK}
            strokeWidth={1.1}
          />
          <EnemyDot x={76} y={18} />
          <EnemyDot x={82} y={29} />
          <EnemyDot x={68} y={35} />
        </>
      );
    case "simulated-coop":
      return (
        <>
          <PlayerDot x={22} y={18} />
          <circle
            cx={22}
            cy={34}
            fill={ALLY}
            r={4.5}
            stroke={INK}
            strokeWidth={1.2}
          />
          <circle
            cx={34}
            cy={26}
            fill="#14b8a6"
            r={4.5}
            stroke={INK}
            strokeWidth={1.2}
          />
          <EnemyDot x={74} y={18} />
          <EnemyDot x={82} y={28} />
          <EnemyDot x={70} y={36} />
        </>
      );
    case "conduct-triad":
      return (
        <>
          <PlayerDot x={20} y={26} />
          <path
            d="M 58 24 L 74 14 L 74 36 Z"
            fill="none"
            stroke="#0ea5e9"
            strokeDasharray="2 2"
            strokeWidth={1.3}
          />
          <EnemyDot color={WET} r={4.5} x={58} y={24} />
          <EnemyDot color={WET} r={4.5} x={74} y={14} />
          <EnemyDot color={WET} r={4.5} x={74} y={36} />
          <EnemyDot color={DRY} r={4} x={94} y={26} />
        </>
      );
    case "ambush":
      return (
        <>
          <PlayerDot x={18} y={26} />
          <EnemyDot x={48} y={18} />
          <EnemyDot x={48} y={34} />
          <line
            stroke="#dc2626"
            strokeDasharray="3 2"
            strokeWidth={1.1}
            x1={84}
            x2={56}
            y1={14}
            y2={23}
          />
          <line
            stroke="#dc2626"
            strokeDasharray="3 2"
            strokeWidth={1.1}
            x1={84}
            x2={56}
            y1={38}
            y2={29}
          />
          <EnemyDot color="#ea580c" x={88} y={14} />
          <EnemyDot color="#ea580c" x={88} y={38} />
        </>
      );
    case "boss-with-adds":
      return (
        <>
          <PlayerDot x={20} y={26} />
          <EnemyDot color={BOSS} r={8.5} x={76} y={26} />
          <EnemyDot r={3.6} x={60} y={12} />
          <EnemyDot r={3.6} x={60} y={40} />
          <EnemyDot r={3.6} x={94} y={26} />
        </>
      );
    case "low-hp-executes":
      return (
        <>
          <PlayerDot x={20} y={26} />
          {(
            [
              [64, 18],
              [80, 18],
              [64, 34],
              [80, 34],
            ] as const
          ).map(([x, y]) => (
            <g key={`${x}-${y}`}>
              <EnemyDot color="#fca5a5" r={4} x={x} y={y} />
              <rect
                fill="#e2e8f0"
                height={2.2}
                rx={1}
                width={10}
                x={x - 5}
                y={y - 8}
              />
              <rect
                fill="#dc2626"
                height={2.2}
                rx={1}
                width={3}
                x={x - 5}
                y={y - 8}
              />
            </g>
          ))}
        </>
      );
    case "flank-pincer":
      return (
        <>
          <PlayerDot x={56} y={26} />
          <EnemyDot x={20} y={18} />
          <EnemyDot x={20} y={34} />
          <EnemyDot x={92} y={18} />
          <EnemyDot x={92} y={34} />
          <path
            d="M 27 26 L 44 26 M 85 26 L 68 26"
            fill="none"
            stroke="#64748b"
            strokeDasharray="2 2"
            strokeWidth={1.2}
          />
        </>
      );
    case "long-range-sniper":
      return (
        <>
          <line
            stroke="#2563eb66"
            strokeDasharray="3 3"
            strokeWidth={1.2}
            x1={22}
            x2={92}
            y1={26}
            y2={26}
          />
          <PlayerDot x={16} y={26} />
          <EnemyDot color="#ea580c" r={4.5} x={96} y={26} />
          <text
            fill="#64748b"
            fontSize="7"
            fontWeight="700"
            textAnchor="middle"
            x={56}
            y={20}
          >
            max range
          </text>
        </>
      );
    case "elite-pack":
      return (
        <>
          <PlayerDot x={20} y={26} />
          {[14, 26, 38].map((y) => (
            <g key={y}>
              <circle
                cx={76}
                cy={y}
                fill="none"
                r={7}
                stroke="#7c3aed"
                strokeWidth={1.2}
              />
              <EnemyDot color="#8b5cf6" r={4.5} x={76} y={y} />
            </g>
          ))}
        </>
      );
  }
}

/**
 * Miniature spatial diagram for an Arena preset card.
 * @param props - Preset ID to illustrate
 * @returns Compact decorative SVG preview
 */
export function ArenaPresetDiagram({ presetId }: { presetId: ArenaPresetId }) {
  return (
    <svg
      aria-hidden="true"
      height="52"
      preserveAspectRatio="xMidYMid meet"
      viewBox="0 0 112 52"
      width="100%"
    >
      {renderPresetShapes(presetId)}
    </svg>
  );
}
