import type {
  CharacterAnimationClipKey,
  CharacterAnimationPoseKey,
} from "@resync-game-framework/api";
import sharp from "sharp";
import {
  cleanupWhiteCutoutRgba,
  type WhiteCutoutCleanupParams,
} from "../shared/cleanupWhiteCutout";

/** Normalized cell width in pixels across all character animation strips. */
export const CHARACTER_ANIMATION_CELL_WIDTH = 240;

/** Normalized cell height in pixels across all character animation strips. */
export const CHARACTER_ANIMATION_CELL_HEIGHT = 272;

/** Foot baseline Y coordinate inside each cell. */
export const CHARACTER_ANIMATION_FOOT_Y = 245;

/** Target character height inside each cell before squash/stretch or rotation. */
export const CHARACTER_ANIMATION_TARGET_HEIGHT = 216;

/** Portrait output edge length in pixels. */
export const CHARACTER_ANIMATION_PORTRAIT_SIZE = 272;

/** Reference canvas edge length sent to the image generator for pose edits. */
export const CHARACTER_ANIMATION_REFERENCE_SIZE = 1024;

/** Normalized foot-baseline pivot matching The Wanderers hero convention. */
export const CHARACTER_ANIMATION_PIVOT = {
  x: 120 / CHARACTER_ANIMATION_CELL_WIDTH,
  y: CHARACTER_ANIMATION_FOOT_Y / CHARACTER_ANIMATION_CELL_HEIGHT,
} as const;

/** Prompt spec for one generated key pose. */
export interface CharacterAnimationPoseSpec {
  instruction: string;
  key: CharacterAnimationPoseKey;
  label: string;
}

/** Ordered specs for the 7 poses generated from a user's character drawing. */
export const CHARACTER_ANIMATION_POSE_SPECS: readonly CharacterAnimationPoseSpec[] =
  [
    {
      instruction:
        "Replace ONLY the two eyes with half-closed blinking eyes (two short flat charcoal horizontal dashes/half-moons). Keep the body silhouette, outlines, shading, and feet completely identical to the reference drawing.",
      key: "halfBlink",
      label: "Half Blink",
    },
    {
      instruction:
        "Replace ONLY the two eyes with two small gentle closed-eye curved lines (soft happy blink). Keep the body silhouette, outlines, shading, and feet completely identical to the reference drawing.",
      key: "blink",
      label: "Closed Blink",
    },
    {
      instruction:
        "Change ONLY the pose to a cute 2D game walk stride facing slightly right: the left foot steps forward/pushes off and the right foot extends in the opposite direction with a tiny bounce lean forward. Keep the exact same body shape, line texture, eyes, shading, and style.",
      key: "walkA",
      label: "Walk Stride A",
    },
    {
      instruction:
        "Change ONLY the pose to the opposite walk stride facing slightly right: legs/feet swapped compared to a first step, body slightly taller on the mid-step bounce. Keep the exact same body shape, line texture, eyes, shading, and style.",
      key: "walkB",
      label: "Walk Stride B",
    },
    {
      instruction:
        "Change ONLY the pose to a cute mid-waddle bounce facing slightly right: tilt gently forward right about 8 degrees, slightly squash wider/shorter for a bouncy step, and bring both feet close together underneath the center of the body. Keep the exact same style, shading, eyes, and outline texture.",
      key: "walkHop",
      label: "Mid-Waddle Bounce",
    },
    {
      instruction:
        "Change ONLY the pose to a playful forward dash/leap facing right: tilt the whole body forward diagonally about 25 degrees to the right with slight squash-and-stretch momentum, tuck and kick both feet backward to the left as it leaps forward. No speed lines or shadows. Keep the exact same style, shading, eyes, and outline texture.",
      key: "dodge",
      label: "Dodge Leap",
    },
    {
      instruction:
        "Change ONLY the expression and slight recoil: tilt the body gently backward to the left in surprise, replace the eyes with crisp > < squeezed wince lines and add one tiny surprised o mouth matching the outline brush. Keep feet tucked in recoil. No impact lines or shadows. Keep the exact same body shape, shading, and outline texture.",
      key: "hit",
      label: "Hit Recoil",
    },
  ];

/** Transform applied when placing a pose inside one normalized strip cell. */
export interface PoseCellOptions {
  angle?: number;
  dx?: number;
  dy?: number;
  scaleX?: number;
  scaleY?: number;
}

/** Frame recipe selecting either the untouched source drawing or a generated pose. */
export interface ClipFrameRecipe extends PoseCellOptions {
  source: "neutral" | CharacterAnimationPoseKey;
}

/** Definition for one assembled animation clip. */
export interface CharacterAnimationClipSpec {
  clipKey: CharacterAnimationClipKey;
  durationsMs: number[];
  frames: ClipFrameRecipe[];
  loop: boolean;
}

/** Canonical four clips assembled into horizontal transparent sprite strips. */
export const CHARACTER_ANIMATION_CLIP_SPECS: readonly CharacterAnimationClipSpec[] =
  [
    {
      clipKey: "idle",
      durationsMs: [2600, 90, 140, 90],
      frames: [
        { source: "neutral" },
        { source: "halfBlink" },
        { scaleX: 1.01, scaleY: 0.99, source: "blink" },
        { source: "halfBlink" },
      ],
      loop: true,
    },
    {
      clipKey: "walk",
      durationsMs: [95, 95, 95, 95, 95, 95],
      frames: [
        { angle: -3, dy: 0, source: "walkA" },
        { dy: 2, scaleX: 1.04, scaleY: 0.96, source: "walkHop" },
        { angle: 4, dy: -6, source: "walkB" },
        { angle: 2, dy: 0, source: "neutral" },
        { angle: -3, dy: -5, scaleX: 1.02, scaleY: 0.98, source: "walkHop" },
        { angle: 3, dy: -2, source: "walkA" },
      ],
      loop: true,
    },
    {
      clipKey: "dodge",
      durationsMs: [70, 75, 75],
      frames: [
        { dy: 3, scaleX: 1.03, scaleY: 0.95, source: "neutral" },
        { angle: 13, dx: 4, dy: -7, source: "neutral" },
        { dx: 6, dy: -12, source: "dodge" },
      ],
      loop: false,
    },
    {
      clipKey: "hit",
      durationsMs: [60, 90, 270],
      frames: [
        { source: "neutral" },
        {
          angle: -7,
          dx: -7,
          dy: -2,
          scaleX: 1.03,
          scaleY: 0.98,
          source: "hit",
        },
        { angle: -2, dx: -2, dy: 0, source: "hit" },
      ],
      loop: false,
    },
  ];

/**
 * Builds the full image-edit prompt for one character pose.
 * @param spec - Target pose specification
 * @param userNotes - Optional character or style notes supplied by the user
 * @returns Prompt ready for multi-reference image generation
 */
export function buildCharacterPosePrompt(
  spec: CharacterAnimationPoseSpec,
  userNotes: string,
): string {
  const extra = userNotes.trim();
  const extraClause = extra === "" ? "" : ` Additional notes: ${extra}.`;
  return `Exact character pose edit of the attached drawing on a solid pure flat #FFFFFF white background. Preserve the exact artistic medium, brush texture, line weight, shading, palette, proportions, and silhouette of the reference character.${extraClause} ${spec.instruction} No ground shadow, no background objects, no props, no text, solid pure white #FFFFFF background.`;
}

/** Options for {@link cutoutExteriorWhite}. */
export interface CutoutExteriorWhiteOptions {
  /**
   * When enabled, also punches out enclosed neutral-white background pockets
   * (between tree branches, halos, antlers, hanging vines, or root loops) and
   * un-mattes edge halos via {@link cleanupWhiteCutoutRgba}.
   */
  refineEnclosedPockets?: boolean | WhiteCutoutCleanupParams;
}

/**
 * Removes an opaque near-white exterior background via border flood-fill while
 * keeping interior whites/shading intact. Images that already contain genuine
 * exterior transparency keep their original alpha channel untouched.
 * @param inputBuffer - Raw PNG, JPEG, or WebP buffer
 * @param options - Optional enclosed-pocket cleanup configuration
 * @returns Tightly cropped transparent PNG buffer
 */
export async function cutoutExteriorWhite(
  inputBuffer: Buffer,
  options: CutoutExteriorWhiteOptions = {},
): Promise<Buffer> {
  const { data, info } = await sharp(inputBuffer)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const { height, width } = info;
  const out = Buffer.from(data);

  if (hasMostlyOpaqueBorder(data, width, height)) {
    const visited = new Uint8Array(width * height);
    const queue = new Int32Array(width * height);
    let head = 0;
    let tail = 0;

    const enqueue = (x: number, y: number) => {
      if (x < 0 || y < 0 || x >= width || y >= height) return;
      const pixel = y * width + x;
      if (visited[pixel] === 1) return;
      const idx = pixel * 4;
      if (
        (data[idx] ?? 0) < 240 ||
        (data[idx + 1] ?? 0) < 240 ||
        (data[idx + 2] ?? 0) < 240
      ) {
        return;
      }
      visited[pixel] = 1;
      queue[tail++] = pixel;
    };

    for (let x = 0; x < width; x++) {
      enqueue(x, 0);
      enqueue(x, height - 1);
    }
    for (let y = 0; y < height; y++) {
      enqueue(0, y);
      enqueue(width - 1, y);
    }

    while (head < tail) {
      const pixel = queue[head++];
      if (pixel === undefined) continue;
      const x = pixel % width;
      const y = (pixel - x) / width;
      out[pixel * 4 + 3] = 0;
      enqueue(x + 1, y);
      enqueue(x - 1, y);
      enqueue(x, y + 1);
      enqueue(x, y - 1);
    }

    softenExteriorHalo(out, visited, width, height);
  }

  const cropped = await cropToOpaqueBounds(out, width, height);
  if (!options.refineEnclosedPockets) {
    return cropped;
  }

  const cleanupParams =
    typeof options.refineEnclosedPockets === "object"
      ? options.refineEnclosedPockets
      : {
          defringePasses: 2,
          preserveSparkles: true,
          preset: "white-body-character" as const,
        };
  const { data: croppedRgba, info: croppedInfo } = await sharp(cropped)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const refined = cleanupWhiteCutoutRgba(
    croppedRgba,
    croppedInfo.width,
    croppedInfo.height,
    cleanupParams,
  );
  return cropToOpaqueBounds(
    Buffer.from(refined.output),
    croppedInfo.width,
    croppedInfo.height,
  );
}

/**
 * Places a trimmed character cutout onto a clean 1024×1024 white reference
 * canvas so pose edits stay centered and consistently framed.
 * @param cutoutBuffer - Trimmed transparent PNG character cutout
 * @returns White-backed reference PNG buffer
 */
export async function prepareReferenceCanvas(
  cutoutBuffer: Buffer,
): Promise<Buffer> {
  const size = CHARACTER_ANIMATION_REFERENCE_SIZE;
  const resized = await sharp(cutoutBuffer)
    .resize({ fit: "inside", height: 820, width: 700 })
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
        top: Math.max(0, 920 - height),
      },
    ])
    .png()
    .toBuffer();
}

/**
 * Builds the 272×272 transparent portrait PNG from the user's trimmed drawing.
 * @param cutoutBuffer - Trimmed transparent PNG character cutout
 * @returns Centered portrait PNG buffer
 */
export async function buildPortraitBuffer(
  cutoutBuffer: Buffer,
): Promise<Buffer> {
  const size = CHARACTER_ANIMATION_PORTRAIT_SIZE;
  const resized = await sharp(cutoutBuffer)
    .resize({ fit: "inside", height: 224, width: 224 })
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
 * Renders one character pose inside a normalized 240×272 transparent frame cell.
 * @param poseCutout - Trimmed transparent PNG pose cutout
 * @param options - Optional squash/stretch, rotation, and foot offset
 * @returns Cell-sized transparent PNG buffer
 */
export async function renderPoseCell(
  poseCutout: Buffer,
  options: PoseCellOptions = {},
): Promise<Buffer> {
  const { angle = 0, dx = 0, dy = 0, scaleX = 1, scaleY = 1 } = options;
  let buffer = await sharp(poseCutout)
    .resize({
      fit: "inside",
      height: CHARACTER_ANIMATION_TARGET_HEIGHT,
      width: 196,
    })
    .png()
    .toBuffer();

  if (scaleX !== 1 || scaleY !== 1) {
    const meta = await sharp(buffer).metadata();
    buffer = await sharp(buffer)
      .resize({
        fit: "fill",
        height: Math.max(1, Math.round((meta.height ?? 1) * scaleY)),
        width: Math.max(1, Math.round((meta.width ?? 1) * scaleX)),
      })
      .png()
      .toBuffer();
  }

  if (angle !== 0) {
    buffer = await sharp(buffer)
      .rotate(angle, { background: { alpha: 0, b: 0, g: 0, r: 0 } })
      .png()
      .toBuffer();
  }

  const rotatedMeta = await sharp(buffer).metadata();
  if (
    (rotatedMeta.width ?? 0) > CHARACTER_ANIMATION_CELL_WIDTH - 8 ||
    (rotatedMeta.height ?? 0) > CHARACTER_ANIMATION_CELL_HEIGHT - 8
  ) {
    buffer = await sharp(buffer)
      .resize({
        fit: "inside",
        height: CHARACTER_ANIMATION_CELL_HEIGHT - 8,
        width: CHARACTER_ANIMATION_CELL_WIDTH - 8,
      })
      .png()
      .toBuffer();
  }

  const finalMeta = await sharp(buffer).metadata();
  const fw = finalMeta.width ?? 1;
  const fh = finalMeta.height ?? 1;
  const left = Math.max(
    0,
    Math.min(
      CHARACTER_ANIMATION_CELL_WIDTH - fw,
      Math.round((CHARACTER_ANIMATION_CELL_WIDTH - fw) / 2 + dx),
    ),
  );
  const top = Math.max(
    0,
    Math.min(
      CHARACTER_ANIMATION_CELL_HEIGHT - fh,
      Math.round(CHARACTER_ANIMATION_FOOT_Y - fh + dy),
    ),
  );

  return sharp({
    create: {
      background: { alpha: 0, b: 0, g: 0, r: 0 },
      channels: 4,
      height: CHARACTER_ANIMATION_CELL_HEIGHT,
      width: CHARACTER_ANIMATION_CELL_WIDTH,
    },
  })
    .composite([{ input: buffer, left, top }])
    .png()
    .toBuffer();
}

/**
 * Stitches equal-sized transparent frame buffers into one horizontal sprite strip.
 * @param frames - Ordered 240×272 transparent PNG buffers
 * @returns Horizontal PNG sprite strip buffer
 */
export async function composeHorizontalStrip(
  frames: readonly Buffer[],
): Promise<Buffer> {
  const width = frames.length * CHARACTER_ANIMATION_CELL_WIDTH;
  return sharp({
    create: {
      background: { alpha: 0, b: 0, g: 0, r: 0 },
      channels: 4,
      height: CHARACTER_ANIMATION_CELL_HEIGHT,
      width,
    },
  })
    .composite(
      frames.map((input, index) => ({
        input,
        left: index * CHARACTER_ANIMATION_CELL_WIDTH,
        top: 0,
      })),
    )
    .png()
    .toBuffer();
}

/**
 * Assembles the portrait and all four animation strips from the untouched
 * neutral cutout and the 7 generated pose cutouts.
 * @param neutralCutout - Trimmed cutout of the user's original drawing
 * @param poseCutouts - Trimmed cutouts keyed by canonical pose key
 * @returns Portrait PNG and all four clip strip PNGs
 */
export async function buildCharacterAnimationStrips(
  neutralCutout: Buffer,
  poseCutouts: Record<CharacterAnimationPoseKey, Buffer>,
): Promise<{
  portrait: Buffer;
  strips: Record<CharacterAnimationClipKey, Buffer>;
}> {
  const portrait = await buildPortraitBuffer(neutralCutout);
  const strips = {} as Record<CharacterAnimationClipKey, Buffer>;

  for (const clip of CHARACTER_ANIMATION_CLIP_SPECS) {
    const frames = await Promise.all(
      clip.frames.map((frame) => {
        const poseBuffer =
          frame.source === "neutral"
            ? neutralCutout
            : poseCutouts[frame.source];
        return renderPoseCell(poseBuffer, frame);
      }),
    );
    strips[clip.clipKey] = await composeHorizontalStrip(frames);
  }

  return { portrait, strips };
}

/** Returns true when border pixels are predominantly opaque (requiring white-bg flood fill). */
function hasMostlyOpaqueBorder(
  data: Buffer,
  width: number,
  height: number,
): boolean {
  let opaque = 0;
  let total = 0;
  for (let x = 0; x < width; x++) {
    total += 2;
    if ((data[x * 4 + 3] ?? 0) > 200) opaque++;
    if ((data[((height - 1) * width + x) * 4 + 3] ?? 0) > 200) opaque++;
  }
  for (let y = 1; y < height - 1; y++) {
    total += 2;
    if ((data[y * width * 4 + 3] ?? 0) > 200) opaque++;
    if ((data[(y * width + width - 1) * 4 + 3] ?? 0) > 200) opaque++;
  }
  return total > 0 && opaque / total > 0.8;
}

/** Softens near-white anti-aliased fringe pixels directly bordering removed background. */
function softenExteriorHalo(
  out: Buffer,
  visited: Uint8Array,
  width: number,
  height: number,
): void {
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const pixel = y * width + x;
      if (visited[pixel] === 1) continue;
      const touchesBg =
        visited[pixel - 1] === 1 ||
        visited[pixel + 1] === 1 ||
        visited[pixel - width] === 1 ||
        visited[pixel + width] === 1;
      if (!touchesBg) continue;
      const idx = pixel * 4;
      const lum =
        0.299 * (out[idx] ?? 0) +
        0.587 * (out[idx + 1] ?? 0) +
        0.114 * (out[idx + 2] ?? 0);
      if (lum > 180) {
        const alpha = Math.round(
          Math.max(0, Math.min(255, ((245 - lum) / 65) * 255)),
        );
        out[idx + 3] = Math.min(out[idx + 3] ?? 255, alpha);
      }
    }
  }
}

/** Crops an RGBA buffer tightly to its visible pixels (`alpha > 24`). */
async function cropToOpaqueBounds(
  rgba: Buffer,
  width: number,
  height: number,
): Promise<Buffer> {
  let minX = width;
  let minY = height;
  let maxX = 0;
  let maxY = 0;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if ((rgba[(y * width + x) * 4 + 3] ?? 0) > 24) {
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX < minX || maxY < minY) {
    return sharp(rgba, { raw: { channels: 4, height, width } })
      .png()
      .toBuffer();
  }

  return sharp(rgba, { raw: { channels: 4, height, width } })
    .extract({
      height: maxY - minY + 1,
      left: minX,
      top: minY,
      width: maxX - minX + 1,
    })
    .png()
    .toBuffer();
}
