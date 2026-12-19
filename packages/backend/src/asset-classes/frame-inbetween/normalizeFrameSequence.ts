import sharp from "sharp";
import { MIN_VISIBLE_ALPHA } from "../sprite-sheet/spriteEdgeMatte";
import {
  type FrameMeasurement,
  type FramePlacement,
  measureFrame,
  type PixelRegion,
  planNormalizedFrames,
  type RgbaImage,
  removeBackground,
} from "../sprite-sheet/spriteFrameGeometry";

const ENCLOSED_BACKGROUND_FRACTION = 0.01;

/** Normalized frame sequence ready to be saved to disk. */
export interface NormalizedFrameSequence {
  frameHeight: number;
  /** Individual normalized transparent PNG buffers, in playback order. */
  frames: Buffer[];
  frameWidth: number;
  /** Horizontal transparent PNG strip containing all frames side by side. */
  strip: Buffer;
}

/**
 * Normalizes an ordered sequence of frames (start, in-betweens, end) onto a
 * shared transparent canvas with locked scale and baseline alignment.
 * @param sources - Raw image buffers or file paths in playback order
 * @returns Normalized individual frame PNGs and a combined horizontal strip PNG
 * @throws Error when fewer than two frames are provided or a frame is empty
 */
export async function normalizeFrameSequence(
  sources: readonly (Buffer | string)[],
): Promise<NormalizedFrameSequence> {
  if (sources.length < 2) {
    throw new Error(
      "At least two frames are required to normalize a sequence.",
    );
  }

  const images = await Promise.all(
    sources.map((source) => prepareFrameImage(source)),
  );
  const measurements: (FrameMeasurement | undefined)[] = images.map((image) =>
    measureFrame(image, fullRegion(image)),
  );
  const plan = planNormalizedFrames([measurements]);
  const placements = plan.animations[0] ?? [];

  const frames = await Promise.all(
    images.map((image, index) =>
      renderNormalizedFrame(image, placements[index], plan),
    ),
  );
  const strip = await renderHorizontalStrip(frames, plan);

  return {
    frameHeight: plan.frameHeight,
    frames,
    frameWidth: plan.frameWidth,
    strip,
  };
}

/**
 * Decodes an image to RGBA and ensures a clean transparent background.
 * Frames that already carry alpha transparency only have faint alpha dust
 * stripped; opaque frames run the sprite-sheet background-removal pass.
 * @param source - Image bytes or file path
 * @returns Clean RGBA image
 */
async function prepareFrameImage(source: Buffer | string): Promise<RgbaImage> {
  const { data, info } = await sharp(source)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const image: RgbaImage = {
    data: new Uint8Array(data),
    height: info.height,
    width: info.width,
  };

  if (hasMeaningfulTransparency(image.data)) {
    stripFaintAlphaDust(image.data);
    return image;
  }

  removeBackground(
    image,
    Math.round(image.width * image.height * ENCLOSED_BACKGROUND_FRACTION),
  );
  return image;
}

/**
 * Checks whether an image already has transparent pixels (e.g. an iPad RGBA PNG).
 * @param data - Raw RGBA pixel bytes
 * @returns True when at least one pixel is transparent
 */
function hasMeaningfulTransparency(data: Uint8Array): boolean {
  for (let i = 3; i < data.length; i += 4) {
    if ((data[i] ?? 255) < MIN_VISIBLE_ALPHA) {
      return true;
    }
  }
  return false;
}

/**
 * Zeroes out barely-visible alpha dust so tight bounds are not skewed.
 * @param data - Raw RGBA pixel bytes, mutated in place
 */
function stripFaintAlphaDust(data: Uint8Array): void {
  for (let i = 3; i < data.length; i += 4) {
    if ((data[i] ?? 0) < MIN_VISIBLE_ALPHA) {
      data[i] = 0;
    }
  }
}

function fullRegion(image: RgbaImage): PixelRegion {
  return {
    bottom: image.height,
    left: 0,
    right: image.width,
    top: 0,
  };
}

/**
 * Renders one frame onto the shared `frameWidth × frameHeight` transparent canvas.
 * @param image - Prepared RGBA frame
 * @param placement - Target placement from `planNormalizedFrames`
 * @param plan - Shared canvas dimensions
 * @returns Transparent PNG buffer
 */
async function renderNormalizedFrame(
  image: RgbaImage,
  placement: FramePlacement | undefined,
  plan: { frameHeight: number; frameWidth: number },
): Promise<Buffer> {
  const canvas = new Uint8Array(plan.frameWidth * plan.frameHeight * 4);

  if (placement !== undefined) {
    const cropped = await sharp(image.data, {
      raw: { channels: 4, height: image.height, width: image.width },
    })
      .extract({
        height: placement.source.bottom - placement.source.top,
        left: placement.source.left,
        top: placement.source.top,
        width: placement.source.right - placement.source.left,
      })
      .resize(placement.targetWidth, placement.targetHeight, {
        fit: "fill",
        kernel: "lanczos3",
      })
      .raw()
      .toBuffer();

    copyIntoCanvas(
      cropped,
      placement.targetWidth,
      placement.targetHeight,
      canvas,
      plan.frameWidth,
      placement.targetLeft,
      placement.targetTop,
    );
  }

  return sharp(canvas, {
    raw: { channels: 4, height: plan.frameHeight, width: plan.frameWidth },
  })
    .png()
    .toBuffer();
}

/**
 * Packs normalized individual frame PNGs side by side into one horizontal strip PNG.
 * @param frames - Normalized PNG buffers of equal dimensions
 * @param plan - Shared frame dimensions
 * @returns Horizontal strip PNG buffer
 */
async function renderHorizontalStrip(
  frames: readonly Buffer[],
  plan: { frameHeight: number; frameWidth: number },
): Promise<Buffer> {
  const stripWidth = plan.frameWidth * frames.length;
  const composites = frames.map((input, index) => ({
    input,
    left: index * plan.frameWidth,
    top: 0,
  }));

  return sharp({
    create: {
      background: { alpha: 0, b: 0, g: 0, r: 0 },
      channels: 4,
      height: plan.frameHeight,
      width: stripWidth,
    },
  })
    .composite(composites)
    .png()
    .toBuffer();
}

function copyIntoCanvas(
  source: Buffer,
  sourceWidth: number,
  sourceHeight: number,
  target: Uint8Array,
  targetWidth: number,
  targetLeft: number,
  targetTop: number,
): void {
  const rowBytes = sourceWidth * 4;
  for (let row = 0; row < sourceHeight; row += 1) {
    const srcOffset = row * rowBytes;
    const dstOffset = ((targetTop + row) * targetWidth + targetLeft) * 4;
    target.set(source.subarray(srcOffset, srcOffset + rowBytes), dstOffset);
  }
}
