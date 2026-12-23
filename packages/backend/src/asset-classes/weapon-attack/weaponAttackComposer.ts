import type {
  WeaponAttackStyle,
  WeaponAttackVariantKey,
} from "@resync-game-framework/api";
import sharp from "sharp";

/** Edge length in pixels of the normalized square weapon icon output. */
export const WEAPON_ATTACK_ICON_SIZE = 256;

/** Frame width in pixels of active horizontal weapon sprites and strip cells. */
export const WEAPON_ATTACK_CELL_WIDTH = 512;

/** Frame height in pixels of active horizontal weapon sprites and strip cells. */
export const WEAPON_ATTACK_CELL_HEIGHT = 256;

/** Number of frames composed into `attack-strip.png` (windup, strike, follow-through). */
export const WEAPON_ATTACK_STRIP_FRAME_COUNT = 3;

/** Edge length of the white-backed reference canvas sent to the image generator. */
export const WEAPON_ATTACK_REFERENCE_SIZE = 1024;

/** Prompt spec for one generated active weapon variant. */
export interface WeaponAttackVariantSpec {
  key: WeaponAttackVariantKey;
  label: string;
}

/** Ordered active-art variants generated from a single weapon drawing. */
export const WEAPON_ATTACK_VARIANT_SPECS: readonly WeaponAttackVariantSpec[] = [
  { key: "held", label: "Held / Ready" },
  { key: "attack", label: "Active Attack" },
  { key: "effect", label: "Attack VFX" },
];

/** Default grip pivot, muzzle point, and frame timings per weapon style. */
export interface WeaponAttackStyleDefaults {
  gripPivot: { x: number; y: number };
  muzzlePoint: { x: number; y: number };
  stripDurationsMs: number[];
}

const STYLE_DEFAULTS: Record<WeaponAttackStyle, WeaponAttackStyleDefaults> = {
  beam: {
    gripPivot: { x: 0.22, y: 0.5 },
    muzzlePoint: { x: 0.86, y: 0.5 },
    stripDurationsMs: [90, 140, 160],
  },
  ranged: {
    gripPivot: { x: 0.28, y: 0.5 },
    muzzlePoint: { x: 0.78, y: 0.5 },
    stripDurationsMs: [95, 70, 110],
  },
  slash: {
    gripPivot: { x: 0.2, y: 0.52 },
    muzzlePoint: { x: 0.88, y: 0.48 },
    stripDurationsMs: [75, 85, 110],
  },
  strike: {
    gripPivot: { x: 0.18, y: 0.5 },
    muzzlePoint: { x: 0.82, y: 0.5 },
    stripDurationsMs: [70, 80, 105],
  },
  thrust: {
    gripPivot: { x: 0.22, y: 0.5 },
    muzzlePoint: { x: 0.92, y: 0.5 },
    stripDurationsMs: [70, 85, 105],
  },
};

const VARIANT_INSTRUCTIONS: Record<
  WeaponAttackStyle,
  Record<WeaponAttackVariantKey, string>
> = {
  beam: {
    attack:
      "Reorient the exact weapon from the reference drawing so it points horizontally to the right (handle on the left, crystal/focus tip on the right) while actively channeling a bright focused beam burst emerging from the tip with delicate sketchy energy rings and soft pastel watercolor glow. Keep the weapon itself crisp and faithful to the reference.",
    effect:
      "Draw ONLY the isolated beam energy blast firing horizontally from left to right in the exact same hand-drawn fuzzy charcoal outline and soft watercolor style as the reference weapon (no weapon handle or shaft). Include a bright glowing focal flare on the left, a sleek tapering energy corridor extending right, and tiny sketchy spark flecks.",
    held: "Reorient the exact weapon from the reference drawing to lie strictly horizontal pointing right (handle/base on the left, crystal/focus tip on the right), centered vertically with no motion blur, no glow beam, and no hands holding it. Preserve the exact shaft, wood grain, bindings, tip silhouette, outlines, and palette.",
  },
  ranged: {
    attack:
      "Reorient the exact weapon from the reference drawing to face strictly right in its active firing pose (e.g., string drawn back or muzzle kicking with a crisp launch flash and small sketchy spark puffs flying right). Preserve the exact materials, outlines, and watercolor shading of the reference.",
    effect:
      "Draw ONLY the isolated flying projectile or bolt launched horizontally from left to right that matches the exact materials, fuzzy charcoal outline, and soft watercolor palette of the reference weapon (for a bow, draw a matching wooden arrow; for a wand, draw a matching glowing bolt; no launcher body). Add subtle short wind lines behind it on the left.",
    held: "Reorient the exact weapon from the reference drawing to face strictly right in its clean ready pose, centered vertically with no hands holding it, no arrow/projectile flying, and no motion blur. Preserve the exact materials, bindings, outlines, and palette.",
  },
  slash: {
    attack:
      "Reorient the exact weapon from the reference drawing horizontally pointing right mid-swing, surrounded by a bold sweeping curved charcoal-sketch swoosh arc and pale watercolor motion smear trailing behind the blade/edge. Keep the weapon recognizable with exact matching materials and line texture.",
    effect:
      "Draw ONLY the isolated sweeping curved slash arc VFX oriented horizontally facing right, rendered in the exact same fuzzy charcoal outline and soft translucent watercolor shading matching the reference weapon's tip/blade color (no weapon handle or body). Include crisp motion tapers and 2-3 tiny sketchy spark glints.",
    held: "Reorient the exact weapon from the reference drawing to lie strictly horizontal pointing right (grip/hilt on the left, blade/tip on the right), centered vertically with no motion smear and no hands holding it. Preserve the exact silhouette, materials, bindings, outlines, and palette.",
  },
  strike: {
    attack:
      "Reorient the exact weapon/fist from the reference drawing pointing strictly right at the moment of impact, adding snappy sketchy speed lines trailing left, a crisp curved impact shock-arc right in front of the striking face, and 2-3 tiny puff/spark marks. Keep the exact silhouette, line texture, and shading.",
    effect:
      "Draw ONLY the isolated impact shockwave VFX pointing right in the exact same fuzzy charcoal-pencil outline and soft watercolor palette as the reference drawing (no hand or weapon body). Include a bold curved shock-arc, radiating sketchy burst spikes, and 2-3 tiny dust puffs.",
    held: "Reorient the exact weapon/fist from the reference drawing pointing strictly right in a clean resting/ready pose, centered vertically with no speed lines, no impact arcs, and no background elements. Preserve the exact silhouette, line texture, and shading.",
  },
  thrust: {
    attack:
      "Reorient the exact weapon from the reference drawing to point strictly horizontal to the right in an explosive forward thrust/stab pose. Add sharp straight sketchy motion streaks trailing back along the shaft, a crisp V-shaped wind cone / piercing glint right at the tip, and subtle watercolor speed wash. Keep the exact wooden shaft, twine lashing, tip material, and fuzzy charcoal outline faithful to the reference.",
    effect:
      "Draw ONLY the isolated horizontal thrust/pierce wind-cone VFX pointing right in the exact same fuzzy charcoal-pencil outline and soft pale watercolor style matching the reference weapon's tip color (no weapon shaft or head). Include a sharp V-shaped air wake tapering back left, sleek horizontal speed lines, and a tiny tip spark.",
    held: "Reorient the exact weapon from the reference drawing to lie strictly horizontal pointing right (butt/handle on the left, spear tip on the right), centered vertically with no hands holding it, no motion lines, and no spark effects. Preserve the exact wood grain, bindings, stone/metal tip shape, fuzzy charcoal outlines, and watercolor shading.",
  },
};

/**
 * Returns default grip pivot, muzzle point, and 3-frame strip timings for a style.
 * @param style - Weapon attack archetype
 * @returns Normalized socket coordinates and frame durations in ms
 */
export function getWeaponAttackStyleDefaults(
  style: WeaponAttackStyle,
): WeaponAttackStyleDefaults {
  const defaults = STYLE_DEFAULTS[style];
  return {
    gripPivot: { ...defaults.gripPivot },
    muzzlePoint: { ...defaults.muzzlePoint },
    stripDurationsMs: [...defaults.stripDurationsMs],
  };
}

/**
 * Builds the full image-edit prompt for one active weapon variant.
 * @param style - Weapon attack motion style
 * @param variantKey - Target variant (`held`, `attack`, or `effect`)
 * @param userNotes - Optional style, material, or weapon-feel notes
 * @returns Prompt ready for `precision-edit` multi-reference generation
 */
export function buildWeaponAttackPrompt(
  style: WeaponAttackStyle,
  variantKey: WeaponAttackVariantKey,
  userNotes: string,
): string {
  const extra = userNotes.trim();
  const extraClause = extra === "" ? "" : ` Additional notes: ${extra}.`;
  const instruction = VARIANT_INSTRUCTIONS[style][variantKey];
  return `Exact weapon asset conversion based on the attached drawing on a solid pure flat #FFFFFF white background. Preserve the exact artistic medium, fuzzy charcoal line texture, line weight, shading, and color palette of the reference drawing.${extraClause} ${instruction} No character, no hands unless the reference itself is a hand/fist, no floor shadow, no text, no border, solid pure white #FFFFFF background.`;
}

/**
 * Places a trimmed weapon cutout onto a clean 1024×1024 white reference canvas
 * so horizontal active-pose edits stay consistently centered and unclipped.
 * @param cutoutBuffer - Trimmed transparent PNG cutout of the user's weapon drawing
 * @returns White-backed square reference PNG buffer
 */
export async function prepareWeaponReferenceCanvas(
  cutoutBuffer: Buffer,
): Promise<Buffer> {
  const size = WEAPON_ATTACK_REFERENCE_SIZE;
  const resized = await sharp(cutoutBuffer)
    .resize({ fit: "inside", height: 760, width: 760 })
    .png()
    .toBuffer();
  const meta = await sharp(resized).metadata();
  const width = meta.width ?? 1;
  const height = meta.height ?? 1;
  return sharp({
    create: {
      background: { alpha: 1, b: 255, g: 255, r: 255 },
      channels: 4,
      height: size,
      width: size,
    },
  })
    .composite([
      {
        input: resized,
        left: Math.round((size - width) / 2),
        top: Math.round((size - height) / 2),
      },
    ])
    .png()
    .toBuffer();
}

/**
 * Builds the 256×256 transparent icon PNG from the user's untouched weapon cutout.
 * @param cutoutBuffer - Trimmed transparent PNG cutout of the original drawing
 * @returns Centered square icon PNG buffer
 */
export async function buildWeaponIconBuffer(
  cutoutBuffer: Buffer,
): Promise<Buffer> {
  const size = WEAPON_ATTACK_ICON_SIZE;
  const resized = await sharp(cutoutBuffer)
    .resize({ fit: "inside", height: 216, width: 216 })
    .png()
    .toBuffer();
  const meta = await sharp(resized).metadata();
  const width = meta.width ?? 1;
  const height = meta.height ?? 1;
  return sharp({
    create: {
      background: { alpha: 0, b: 0, g: 0, r: 0 },
      channels: 4,
      height: size,
      width: size,
    },
  })
    .composite([
      {
        input: resized,
        left: Math.round((size - width) / 2),
        top: Math.round((size - height) / 2),
      },
    ])
    .png()
    .toBuffer();
}

/**
 * Fits a trimmed active weapon or VFX cutout into a normalized 512×256
 * horizontal transparent cell with optional horizontal shift and padding.
 * @param cutoutBuffer - Trimmed transparent PNG cutout
 * @param options - Optional offset (`dx`, `dy`), max box, and opacity multiplier
 * @returns Cell-sized transparent PNG buffer
 */
export async function renderWeaponCell(
  cutoutBuffer: Buffer,
  options: {
    dx?: number;
    dy?: number;
    maxHeight?: number;
    maxWidth?: number;
  } = {},
): Promise<Buffer> {
  const {
    dx = 0,
    dy = 0,
    maxHeight = WEAPON_ATTACK_CELL_HEIGHT - 36,
    maxWidth = WEAPON_ATTACK_CELL_WIDTH - 48,
  } = options;
  const resized = await sharp(cutoutBuffer)
    .resize({ fit: "inside", height: maxHeight, width: maxWidth })
    .png()
    .toBuffer();
  const meta = await sharp(resized).metadata();
  const width = meta.width ?? 1;
  const height = meta.height ?? 1;
  const left = Math.max(
    0,
    Math.min(
      WEAPON_ATTACK_CELL_WIDTH - width,
      Math.round((WEAPON_ATTACK_CELL_WIDTH - width) / 2 + dx),
    ),
  );
  const top = Math.max(
    0,
    Math.min(
      WEAPON_ATTACK_CELL_HEIGHT - height,
      Math.round((WEAPON_ATTACK_CELL_HEIGHT - height) / 2 + dy),
    ),
  );

  return sharp({
    create: {
      background: { alpha: 0, b: 0, g: 0, r: 0 },
      channels: 4,
      height: WEAPON_ATTACK_CELL_HEIGHT,
      width: WEAPON_ATTACK_CELL_WIDTH,
    },
  })
    .composite([{ input: resized, left, top }])
    .png()
    .toBuffer();
}

/**
 * Assembles the icon, normalized held/attack/effect sprites, and a 3-frame
 * horizontal attack strip (windup, active lunge, follow-through with VFX).
 * @param neutralCutout - Trimmed cutout of the user's untouched weapon drawing
 * @param variants - Trimmed cutouts of the 3 generated active variants
 * @returns Transparent PNG buffers ready to persist atomically
 */
export async function buildWeaponAttackOutputs(
  neutralCutout: Buffer,
  variants: Record<WeaponAttackVariantKey, Buffer>,
): Promise<{
  attack: Buffer;
  attackStrip: Buffer;
  effect: Buffer;
  held: Buffer;
  icon: Buffer;
}> {
  const icon = await buildWeaponIconBuffer(neutralCutout);
  const held = await renderWeaponCell(variants.held, {
    maxHeight: 196,
    maxWidth: 420,
  });
  const attack = await renderWeaponCell(variants.attack, {
    maxHeight: 220,
    maxWidth: 468,
  });
  const effect = await renderWeaponCell(variants.effect, {
    maxHeight: 220,
    maxWidth: 448,
  });

  // 3-frame strip: 0 = coiled windup, 1 = forward active strike, 2 = lingering follow-through + VFX
  const windupFrame = await renderWeaponCell(variants.held, {
    dx: -36,
    maxHeight: 190,
    maxWidth: 390,
  });
  const strikeFrame = await renderWeaponCell(variants.attack, {
    dx: 16,
    maxHeight: 224,
    maxWidth: 472,
  });
  const followOverlay = await renderWeaponCell(variants.effect, {
    dx: 28,
    maxHeight: 220,
    maxWidth: 420,
  });
  const fadedOverlay = await applyOpacity(followOverlay, 0.72);
  const followBase = await renderWeaponCell(variants.held, {
    dx: 24,
    maxHeight: 190,
    maxWidth: 390,
  });
  const followFrame = await sharp(followBase)
    .composite([{ input: fadedOverlay }])
    .png()
    .toBuffer();

  const attackStrip = await sharp({
    create: {
      background: { alpha: 0, b: 0, g: 0, r: 0 },
      channels: 4,
      height: WEAPON_ATTACK_CELL_HEIGHT,
      width: WEAPON_ATTACK_CELL_WIDTH * WEAPON_ATTACK_STRIP_FRAME_COUNT,
    },
  })
    .composite([
      { input: windupFrame, left: 0, top: 0 },
      { input: strikeFrame, left: WEAPON_ATTACK_CELL_WIDTH, top: 0 },
      { input: followFrame, left: WEAPON_ATTACK_CELL_WIDTH * 2, top: 0 },
    ])
    .png()
    .toBuffer();

  return { attack, attackStrip, effect, held, icon };
}

/** Scales the alpha channel of an RGBA PNG buffer without changing RGB values. */
async function applyOpacity(buffer: Buffer, opacity: number): Promise<Buffer> {
  const { data, info } = await sharp(buffer)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const scaled = Buffer.from(data);
  for (let i = 3; i < scaled.length; i += 4) {
    scaled[i] = Math.round((scaled[i] ?? 0) * opacity);
  }
  return sharp(scaled, {
    raw: {
      channels: 4,
      height: info.height,
      width: info.width,
    },
  })
    .png()
    .toBuffer();
}
