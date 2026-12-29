import type { ActiveMovementEffect } from "../../logic/movementMechanics";

/** Apply Crag Roll growth to the derived hero scale while charging. */
export function heroBodyScale(
  base = 1,
  effects?: readonly ActiveMovementEffect[],
): number {
  const roll = effects?.find(
    (effect) =>
      effect.kind === "ramming-roll" &&
      effect.heldMode &&
      effect.visualTheme === "crag",
  );
  if (roll?.kind !== "ramming-roll" || roll.phase !== "charging") return base;
  return base * (1 + (roll.chargeRatio ?? 0) * 0.92);
}

/** Convert the hero's scale to CSS pixels using the viewing camera, not the sender's viewport. */
export function heroSpriteSize(ppu: number, scale = 1): number {
  return Math.max(66, Math.min(118, ppu * 1.44)) * scale;
}
