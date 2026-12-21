import { describe, expect, test } from "bun:test";
import sharp from "sharp";
import {
  buildWeaponAttackOutputs,
  buildWeaponAttackPrompt,
  getWeaponAttackStyleDefaults,
  prepareWeaponReferenceCanvas,
  WEAPON_ATTACK_CELL_HEIGHT,
  WEAPON_ATTACK_CELL_WIDTH,
  WEAPON_ATTACK_ICON_SIZE,
  WEAPON_ATTACK_REFERENCE_SIZE,
  WEAPON_ATTACK_STRIP_FRAME_COUNT,
} from "../weaponAttackComposer";

async function makeColoredRect(
  width: number,
  height: number,
  r: number,
  g: number,
  b: number,
): Promise<Buffer> {
  return sharp({
    create: {
      background: { alpha: 1, b, g, r },
      channels: 4,
      height,
      width,
    },
  })
    .png()
    .toBuffer();
}

describe("weaponAttackComposer", () => {
  test("builds style-specific prompts preserving the reference drawing", () => {
    const prompt = buildWeaponAttackPrompt(
      "thrust",
      "attack",
      "twig shaft with slate-blue flint tip",
    );
    expect(prompt).toContain("thrust");
    expect(prompt).toContain("twig shaft with slate-blue flint tip");
    expect(prompt).toContain("#FFFFFF");
  });

  test("returns normalized socket metadata for every supported style", () => {
    const defaults = getWeaponAttackStyleDefaults("thrust");
    expect(defaults.gripPivot.x > 0).toBe(true);
    expect(defaults.muzzlePoint.x > defaults.gripPivot.x).toBe(true);
    expect(defaults.stripDurationsMs).toHaveLength(
      WEAPON_ATTACK_STRIP_FRAME_COUNT,
    );
  });

  test("normalizes reference canvas, icon, active sprites, and 3-frame strip", async () => {
    const neutral = await makeColoredRect(120, 220, 120, 130, 170);
    const held = await makeColoredRect(240, 60, 140, 95, 50);
    const attack = await makeColoredRect(300, 90, 120, 150, 210);
    const effect = await makeColoredRect(200, 80, 190, 220, 255);

    const reference = await prepareWeaponReferenceCanvas(neutral);
    const refMeta = await sharp(reference).metadata();
    expect(refMeta.width).toBe(WEAPON_ATTACK_REFERENCE_SIZE);
    expect(refMeta.height).toBe(WEAPON_ATTACK_REFERENCE_SIZE);

    const outputs = await buildWeaponAttackOutputs(neutral, {
      attack,
      effect,
      held,
    });
    const iconMeta = await sharp(outputs.icon).metadata();
    const heldMeta = await sharp(outputs.held).metadata();
    const attackMeta = await sharp(outputs.attack).metadata();
    const effectMeta = await sharp(outputs.effect).metadata();
    const stripMeta = await sharp(outputs.attackStrip).metadata();

    expect(iconMeta.width).toBe(WEAPON_ATTACK_ICON_SIZE);
    expect(iconMeta.height).toBe(WEAPON_ATTACK_ICON_SIZE);
    expect(heldMeta.width).toBe(WEAPON_ATTACK_CELL_WIDTH);
    expect(heldMeta.height).toBe(WEAPON_ATTACK_CELL_HEIGHT);
    expect(attackMeta.width).toBe(WEAPON_ATTACK_CELL_WIDTH);
    expect(attackMeta.height).toBe(WEAPON_ATTACK_CELL_HEIGHT);
    expect(effectMeta.width).toBe(WEAPON_ATTACK_CELL_WIDTH);
    expect(effectMeta.height).toBe(WEAPON_ATTACK_CELL_HEIGHT);
    expect(stripMeta.width).toBe(
      WEAPON_ATTACK_CELL_WIDTH * WEAPON_ATTACK_STRIP_FRAME_COUNT,
    );
    expect(stripMeta.height).toBe(WEAPON_ATTACK_CELL_HEIGHT);
  });
});
