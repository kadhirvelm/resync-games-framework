import type { WanderersCoopZone, WanderersPoint } from "./types";

/**
 * Where players start in each zone. This is the only place these coordinates
 * are written down: Haven Town and the Tower are separate maps that reuse the
 * same numbers, and town's `(0, -2)` is inside Frostspire Reach on the Tower map.
 */
export const WANDERERS_ZONE_SPAWNS: Readonly<
  Record<WanderersCoopZone, Readonly<WanderersPoint>>
> = {
  home: { x: 0, y: -2 },
  wilds: { x: -233, y: 0 },
};

/** Keeps party members from standing on top of each other. */
const SEAT_OFFSETS: readonly WanderersPoint[] = [
  { x: -1.5, y: 1 },
  { x: 1.5, y: 1 },
  { x: -1.5, y: -1.5 },
  { x: 1.5, y: -1.5 },
];

/**
 * Returns where a party member starts in a zone.
 * @param zone - Zone being entered
 * @param seatIndex - Zero-based position in the party roster
 * @returns New spawn point, safe to mutate
 */
export function getWanderersCoopSpawn(
  zone: WanderersCoopZone,
  seatIndex: number,
): WanderersPoint {
  const anchor = WANDERERS_ZONE_SPAWNS[zone];
  const seat = Math.max(0, Math.floor(seatIndex)) % SEAT_OFFSETS.length;
  const offset = SEAT_OFFSETS[seat] ?? { x: 0, y: 0 };
  return { x: anchor.x + offset.x, y: anchor.y + offset.y };
}
