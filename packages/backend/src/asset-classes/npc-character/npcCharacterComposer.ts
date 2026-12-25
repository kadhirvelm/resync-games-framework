import type {
  NpcCharacterClipKey,
  NpcCharacterPoseKey,
} from "@resync-game-framework/api";
import sharp from "sharp";
import { cutoutExteriorWhite } from "../character-animation/characterAnimationComposer";

export { cutoutExteriorWhite };

/** Normalized square cell edge for dialog portrait images and strips (crisp at 2× DPR). */
export const NPC_PORTRAIT_CELL_SIZE = 512;

/** Normalized cell width in pixels for full-body in-world NPC sprite strips. */
export const NPC_WORLD_CELL_WIDTH = 240;

/** Normalized cell height in pixels for full-body in-world NPC sprite strips. */
export const NPC_WORLD_CELL_HEIGHT = 272;

/** Foot baseline Y coordinate inside each world NPC cell (matches hero convention). */
export const NPC_WORLD_FOOT_Y = 245;

/** Target full-body character height inside each world NPC cell before squash/stretch. */
export const NPC_WORLD_TARGET_HEIGHT = 220;

/** Reference canvas edge length sent to the image model for consistent edits. */
export const NPC_REFERENCE_SIZE = 1024;

/** Normalized foot-baseline pivot matching The Wanderers hero & NPC renderer convention. */
export const NPC_WORLD_PIVOT = {
  x: 120 / NPC_WORLD_CELL_WIDTH,
  y: NPC_WORLD_FOOT_Y / NPC_WORLD_CELL_HEIGHT,
} as const;

/** Prompt specification for one generated NPC pose. */
export interface NpcCharacterPoseSpec {
  instruction: string;
  key: NpcCharacterPoseKey;
  label: string;
  /** Which reference canvas drives this edit (`source` bust or generated `worldIdle` body). */
  reference: "source" | "worldIdle";
}

/** Ordered specs for the 5 generated poses (3 from source bust, 2 from worldIdle). */
export const NPC_CHARACTER_POSE_SPECS: readonly NpcCharacterPoseSpec[] = [
  {
    instruction:
      "Exact shoulders-up bust edit of the attached NPC drawing. Keep the head, hair, hat, shoulders, clothing, linework, shading, palette, crop, and framing completely identical. Replace ONLY the eyes with a gentle, warm closed-eye blink (soft curved ink lines). Do not zoom out or change the pose.",
    key: "portraitBlink",
    label: "Portrait Blink",
    reference: "source",
  },
  {
    instruction:
      "Exact shoulders-up bust edit of the attached NPC drawing. Keep the head, hair, hat, shoulders, clothing, eyes, linework, shading, palette, crop, and framing completely identical. Change ONLY the mouth to a small friendly slightly-open speaking mouth so it alternates cleanly with the resting mouth in a dialogue animation. Do not zoom out or change the pose.",
    key: "portraitTalk",
    label: "Portrait Talk",
    reference: "source",
  },
  {
    instruction:
      "Create a full-body standing 2D game NPC sprite matching the attached shoulders-up character drawing. Preserve the EXACT face, eyes, hair, hat, expression, outline brush texture, line weight, shading, and color palette of the portrait. Extend the body naturally straight down from the shoulders into a complete head-to-toe outfit, arms/hands resting comfortably, and grounded shoes/boots/robe hem standing on an invisible horizontal floor line. Slight 3/4 view facing right. Full body fits cleanly inside the frame with generous white margin around head, shoulders, sides, and feet. No props blocking the body, no ground shadow, no text.",
    key: "worldIdle",
    label: "World Full-Body",
    reference: "source",
  },
  {
    instruction:
      "Exact full-body edit of the attached standing NPC character. Keep the body silhouette, clothing, hands, feet, ground alignment, linework, shading, and palette completely identical. Replace ONLY the eyes with a gentle closed-eye blink matching the ink brush.",
    key: "worldBlink",
    label: "World Blink",
    reference: "worldIdle",
  },
  {
    instruction:
      "Exact full-body edit of the attached standing NPC character. Keep the exact same face, outfit, legs/feet grounded on the exact same floor line, height, linework, shading, and palette. Give the character a subtle friendly welcoming idle gesture: slightly lift the front hand/arm in a warm greeting or gentle nod while keeping the feet planted firmly in place.",
    key: "worldWave",
    label: "World Greeting",
    reference: "worldIdle",
  },
];

/** Batch 1 specs generated directly from the user's shoulders-up drawing. */
export const NPC_SOURCE_POSE_SPECS: readonly NpcCharacterPoseSpec[] =
  NPC_CHARACTER_POSE_SPECS.filter((spec) => spec.reference === "source");

/** Batch 2 specs generated from the approved full-body `worldIdle` pose for consistency. */
export const NPC_WORLD_FOLLOWUP_SPECS: readonly NpcCharacterPoseSpec[] =
  NPC_CHARACTER_POSE_SPECS.filter((spec) => spec.reference === "worldIdle");

/** Subtle transform applied when placing one pose inside a normalized animation cell. */
export interface NpcCellTransform {
  angle?: number;
  dx?: number;
  dy?: number;
  scaleX?: number;
  scaleY?: number;
}

/** Frame recipe selecting either the source/neutral frame or a generated pose. */
export interface NpcClipFrameRecipe extends NpcCellTransform {
  source: "portraitSource" | NpcCharacterPoseKey;
}

/** Definition for one assembled animation clip inside an NPC character package. */
export interface NpcCharacterClipSpec {
  clipKey: NpcCharacterClipKey;
  durationsMs: number[];
  frameHeight: number;
  frames: NpcClipFrameRecipe[];
  frameWidth: number;
  loop: boolean;
}

/** Canonical three clips assembled into horizontal transparent sprite strips. */
export const NPC_CHARACTER_CLIP_SPECS: readonly NpcCharacterClipSpec[] = [
  {
    clipKey: "portraitIdle",
    durationsMs: [1850, 420, 145, 380],
    frameHeight: NPC_PORTRAIT_CELL_SIZE,
    frames: [
      { source: "portraitSource" },
      { dy: 2, scaleX: 1.012, scaleY: 0.992, source: "portraitSource" },
      { dy: 1, source: "portraitBlink" },
      { dy: -1, scaleX: 0.996, scaleY: 1.006, source: "portraitSource" },
    ],
    frameWidth: NPC_PORTRAIT_CELL_SIZE,
    loop: true,
  },
  {
    clipKey: "portraitTalk",
    durationsMs: [150, 130, 110, 145],
    frameHeight: NPC_PORTRAIT_CELL_SIZE,
    frames: [
      { source: "portraitSource" },
      { dy: -3, scaleX: 1.008, scaleY: 1.012, source: "portraitTalk" },
      { dy: 1, scaleX: 1.006, scaleY: 0.994, source: "portraitSource" },
      { dy: -2, scaleX: 1.012, scaleY: 1.004, source: "portraitTalk" },
    ],
    frameWidth: NPC_PORTRAIT_CELL_SIZE,
    loop: true,
  },
  {
    clipKey: "worldIdle",
    durationsMs: [720, 480, 130, 560, 480, 420],
    frameHeight: NPC_WORLD_CELL_HEIGHT,
    frames: [
      { source: "worldIdle" },
      { dy: 1, scaleX: 1.018, scaleY: 0.986, source: "worldIdle" },
      { source: "worldBlink" },
      { angle: 1.5, dy: -2, source: "worldWave" },
      { dy: 1, scaleX: 1.012, scaleY: 0.992, source: "worldWave" },
      { source: "worldIdle" },
    ],
    frameWidth: NPC_WORLD_CELL_WIDTH,
    loop: true,
  },
];

/**
 * Builds the image-edit prompt for one NPC portrait or full-body pose.
 * @param spec - Target pose specification
 * @param userNotes - Optional role, outfit, personality, or game-style notes
 * @returns Prompt ready for reference-conditioned image generation
 */
export function buildNpcPosePrompt(
  spec: NpcCharacterPoseSpec,
  userNotes: string,
): string {
  const extra = userNotes.trim();
  const extraClause = extra === "" ? "" : ` Character notes: ${extra}.`;
  return `Character sprite generation based on the attached reference drawing on a solid pure flat #FFFFFF white background. Preserve the exact artistic medium, brush texture, line weight, shading, and color palette.${extraClause} ${spec.instruction} No background scenery, no frame or border, no text, no ground shadow, solid pure white #FFFFFF background.`;
}

/**
 * Places a trimmed cutout onto a clean 1024×1024 white reference canvas for edits.
 * @param cutoutBuffer - Trimmed transparent PNG cutout
 * @param mode - `"portrait"` centers shoulders-up near bottom; `"world"` stands feet near bottom
 * @returns White-backed 1024×1024 PNG reference buffer
 */
export async function prepareNpcReferenceCanvas(
  cutoutBuffer: Buffer,
  mode: "portrait" | "world",
): Promise<Buffer> {
  const size = NPC_REFERENCE_SIZE;
  const maxWidth = mode === "portrait" ? 760 : 660;
  const maxHeight = mode === "portrait" ? 800 : 820;
  const bottomAnchor = mode === "portrait" ? 940 : 920;

  const resized = await sharp(cutoutBuffer)
    .resize({ fit: "inside", height: maxHeight, width: maxWidth })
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
        top: Math.max(0, bottomAnchor - height),
      },
    ])
    .png()
    .toBuffer();
}

/**
 * Renders one shoulders-up portrait frame bottom-anchored inside a 512×512 transparent cell.
 * @param cutoutBuffer - Trimmed transparent PNG portrait cutout
 * @param transform - Optional subtle breathing squash/stretch or vertical offset
 * @returns 512×512 transparent PNG cell buffer
 */
export async function renderPortraitCell(
  cutoutBuffer: Buffer,
  transform: NpcCellTransform = {},
): Promise<Buffer> {
  const { dx = 0, dy = 0, scaleX = 1, scaleY = 1 } = transform;
  const size = NPC_PORTRAIT_CELL_SIZE;
  const maxDraw = Math.round(size * 0.88);
  const bottomAnchor = size - 16;

  let buffer = await sharp(cutoutBuffer)
    .resize({ fit: "inside", height: maxDraw, width: maxDraw })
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

  const finalMeta = await sharp(buffer).metadata();
  if ((finalMeta.width ?? 0) > size - 8 || (finalMeta.height ?? 0) > size - 8) {
    buffer = await sharp(buffer)
      .resize({ fit: "inside", height: size - 8, width: size - 8 })
      .png()
      .toBuffer();
  }

  const clampedMeta = await sharp(buffer).metadata();
  const width = clampedMeta.width ?? 1;
  const height = clampedMeta.height ?? 1;
  const left = clampInt(
    Math.round((size - width) / 2 + dx),
    0,
    Math.max(0, size - width),
  );
  const top = clampInt(
    Math.round(bottomAnchor - height + dy),
    0,
    Math.max(0, size - height),
  );

  return sharp({
    create: {
      background: { alpha: 0, b: 0, g: 0, r: 0 },
      channels: 4,
      height: size,
      width: size,
    },
  })
    .composite([{ input: buffer, left, top }])
    .png()
    .toBuffer();
}

/**
 * Renders one full-body world NPC frame seated on the foot baseline inside a 240×272 cell.
 * @param poseCutout - Trimmed transparent PNG full-body cutout
 * @param transform - Optional subtle sway, rotation, and squash/stretch
 * @returns 240×272 transparent PNG cell buffer
 */
export async function renderWorldNpcCell(
  poseCutout: Buffer,
  transform: NpcCellTransform = {},
): Promise<Buffer> {
  const { angle = 0, dx = 0, dy = 0, scaleX = 1, scaleY = 1 } = transform;
  let buffer = await sharp(poseCutout)
    .resize({
      fit: "inside",
      height: NPC_WORLD_TARGET_HEIGHT,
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
    (rotatedMeta.width ?? 0) > NPC_WORLD_CELL_WIDTH - 8 ||
    (rotatedMeta.height ?? 0) > NPC_WORLD_CELL_HEIGHT - 8
  ) {
    buffer = await sharp(buffer)
      .resize({
        fit: "inside",
        height: NPC_WORLD_CELL_HEIGHT - 8,
        width: NPC_WORLD_CELL_WIDTH - 8,
      })
      .png()
      .toBuffer();
  }

  const finalMeta = await sharp(buffer).metadata();
  const width = finalMeta.width ?? 1;
  const height = finalMeta.height ?? 1;
  const left = clampInt(
    Math.round((NPC_WORLD_CELL_WIDTH - width) / 2 + dx),
    0,
    Math.max(0, NPC_WORLD_CELL_WIDTH - width),
  );
  const top = clampInt(
    Math.round(NPC_WORLD_FOOT_Y - height + dy),
    0,
    Math.max(0, NPC_WORLD_CELL_HEIGHT - height),
  );

  return sharp({
    create: {
      background: { alpha: 0, b: 0, g: 0, r: 0 },
      channels: 4,
      height: NPC_WORLD_CELL_HEIGHT,
      width: NPC_WORLD_CELL_WIDTH,
    },
  })
    .composite([{ input: buffer, left, top }])
    .png()
    .toBuffer();
}

/**
 * Assembles portrait, static world sprite, and all three horizontal animation strips.
 * Keeps the user's exact shoulders-up drawing untouched as Frame 0 of both dialog strips.
 * @param sourceCutout - Trimmed cutout of the user's uploaded shoulders-up drawing
 * @param poseCutouts - All 5 generated pose cutouts
 * @returns Composed PNG buffers ready for atomic publication
 */
export async function buildNpcCharacterAssets(
  sourceCutout: Buffer,
  poseCutouts: Record<NpcCharacterPoseKey, Buffer>,
): Promise<{
  portrait: Buffer;
  strips: Record<NpcCharacterClipKey, Buffer>;
  worldSprite: Buffer;
}> {
  const portrait = await renderPortraitCell(sourceCutout);
  const worldSprite = await renderWorldNpcCell(poseCutouts.worldIdle);

  const strips = {} as Record<NpcCharacterClipKey, Buffer>;
  for (const clip of NPC_CHARACTER_CLIP_SPECS) {
    const isPortraitClip =
      clip.clipKey === "portraitIdle" || clip.clipKey === "portraitTalk";
    const cells = await Promise.all(
      clip.frames.map((frame) => {
        const frameBuffer =
          frame.source === "portraitSource"
            ? sourceCutout
            : poseCutouts[frame.source];
        return isPortraitClip
          ? renderPortraitCell(frameBuffer, frame)
          : renderWorldNpcCell(frameBuffer, frame);
      }),
    );

    strips[clip.clipKey] = await sharp({
      create: {
        background: { alpha: 0, b: 0, g: 0, r: 0 },
        channels: 4,
        height: clip.frameHeight,
        width: clip.frameWidth * cells.length,
      },
    })
      .composite(
        cells.map((input, index) => ({
          input,
          left: index * clip.frameWidth,
          top: 0,
        })),
      )
      .png()
      .toBuffer();
  }

  return { portrait, strips, worldSprite };
}

function clampInt(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}
