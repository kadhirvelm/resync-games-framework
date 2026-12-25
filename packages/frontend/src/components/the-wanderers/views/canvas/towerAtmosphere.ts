/** Visual atmosphere palette for the exterior sky/space outside a Tower floor. */
export interface TowerAltitudeAtmosphere {
  /** Whether to draw a thin warm/violet atmospheric curve glow near the horizon. */
  atmosphereBandColor: string | null;
  /** Cloud layer opacity (`0` in outer space, higher near Tower Base). */
  cloudOpacity: number;
  /** Primary cloud puff fill color. */
  cloudColor: string;
  /** Soft secondary cloud underside tint. */
  cloudShadowColor: string;
  /** Floor index used for logging/tests (`0` Base .. `5` Summit). */
  floorNumber: number;
  /** Vertical gradient bottom stop (near lower horizon). */
  horizonColor: string;
  /** Vertical gradient middle stop. */
  midColor: string;
  /** Optional subtle cosmic nebula glow tint (`null` on lower daylight floors). */
  nebulaColor: string | null;
  /** Number of visible twinkling stars outside the walls. */
  starCount: number;
  /** Max alpha multiplier for twinkling stars (`0` in bright daylight). */
  starOpacity: number;
  /** Vertical gradient top stop (zenith). */
  zenithColor: string;
}

const BASE_ATMOSPHERE: TowerAltitudeAtmosphere = {
  atmosphereBandColor: null,
  cloudColor: "rgba(255, 253, 248, 0.88)",
  cloudOpacity: 0.92,
  cloudShadowColor: "rgba(182, 214, 242, 0.55)",
  floorNumber: 0,
  horizonColor: "#dff1fc",
  midColor: "#8ec8f5",
  nebulaColor: null,
  starCount: 0,
  starOpacity: 0,
  zenithColor: "#4f9ce0",
};

const TOWER_ATMOSPHERES: readonly TowerAltitudeAtmosphere[] = [
  // Floor 0: Tower Base — bright clear daytime sky
  BASE_ATMOSPHERE,
  // Floor 1: Mossroot Hollow — sunlit high meadow sky
  {
    atmosphereBandColor: null,
    cloudColor: "rgba(255, 253, 248, 0.78)",
    cloudOpacity: 0.76,
    cloudShadowColor: "rgba(155, 198, 236, 0.45)",
    floorNumber: 1,
    horizonColor: "#c4e2f8",
    midColor: "#66a9e6",
    nebulaColor: null,
    starCount: 0,
    starOpacity: 0,
    zenithColor: "#2f74c9",
  },
  // Floor 2: Frostspire Reach — crisp upper atmosphere / thin high clouds & first faint stars
  {
    atmosphereBandColor: "rgba(186, 230, 253, 0.22)",
    cloudColor: "rgba(232, 244, 255, 0.52)",
    cloudOpacity: 0.48,
    cloudShadowColor: "rgba(116, 160, 212, 0.34)",
    floorNumber: 2,
    horizonColor: "#9cc4e8",
    midColor: "#3e78c2",
    nebulaColor: null,
    starCount: 16,
    starOpacity: 0.38,
    zenithColor: "#1b438c",
  },
  // Floor 3: Ember Caldera — stratosphere dusk / amber sunset rim transitioning into dark sky
  {
    atmosphereBandColor: "rgba(251, 146, 60, 0.26)",
    cloudColor: "rgba(244, 196, 180, 0.32)",
    cloudOpacity: 0.22,
    cloudShadowColor: "rgba(122, 72, 114, 0.28)",
    floorNumber: 3,
    horizonColor: "#744564",
    midColor: "#2a3873",
    nebulaColor: "rgba(249, 115, 22, 0.08)",
    starCount: 42,
    starOpacity: 0.7,
    zenithColor: "#121b42",
  },
  // Floor 4: Astral Threshold — outer space with dense starfield & faint violet nebula
  {
    atmosphereBandColor: "rgba(167, 139, 250, 0.16)",
    cloudColor: "rgba(255, 255, 255, 0)",
    cloudOpacity: 0,
    cloudShadowColor: "rgba(255, 255, 255, 0)",
    floorNumber: 4,
    horizonColor: "#1a173b",
    midColor: "#101531",
    nebulaColor: "rgba(168, 85, 247, 0.18)",
    starCount: 78,
    starOpacity: 0.96,
    zenithColor: "#070b1a",
  },
  // Floor 5: Summit Sanctuary — luminous deep astral space with aurora/nebula wash
  {
    atmosphereBandColor: "rgba(52, 211, 153, 0.18)",
    cloudColor: "rgba(255, 255, 255, 0)",
    cloudOpacity: 0,
    cloudShadowColor: "rgba(255, 255, 255, 0)",
    floorNumber: 5,
    horizonColor: "#1e1b4b",
    midColor: "#121336",
    nebulaColor: "rgba(56, 189, 248, 0.2)",
    starCount: 96,
    starOpacity: 1,
    zenithColor: "#060817",
  },
];

/**
 * Resolves the sky-to-space atmosphere palette for a given Tower floor index.
 * Clamps out-of-range values smoothly to Base (`0`) or Summit (`5`).
 * @param floorNumber - Tower floor index (`0` = Base, `1..4` = climb floors, `5` = Summit)
 * @returns Exterior sky/space palette for that altitude
 */
export function getTowerAltitudeAtmosphere(
  floorNumber: number,
): TowerAltitudeAtmosphere {
  const clamped = Math.max(
    0,
    Math.min(TOWER_ATMOSPHERES.length - 1, Math.floor(floorNumber)),
  );
  return TOWER_ATMOSPHERES[clamped] ?? BASE_ATMOSPHERE;
}
