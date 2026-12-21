import { createHash, randomUUID } from "node:crypto";
import { access, mkdir, rename, rm, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { BadRequestException } from "@nestjs/common";
import type {
  RenditionRemovePaperBgSettings,
  RenditionTransformSettings,
  SourceAssetMimeType,
} from "@resync-game-framework/api";
import sharp, { type Metadata, type OutputInfo } from "sharp";

/** Maximum allowed byte size for an ingested source image (15 MiB). */
export const MAX_SOURCE_IMAGE_BYTES = 15 * 1024 * 1024;

/** Maximum allowed image width or height in pixels. */
export const MAX_SOURCE_IMAGE_DIMENSION = 4096;

/** Maximum allowed total pixel count for sharp decoding. */
const MAX_SOURCE_IMAGE_PIXELS =
  MAX_SOURCE_IMAGE_DIMENSION * MAX_SOURCE_IMAGE_DIMENSION;

const ALLOWED_FORMATS = new Set(["png", "jpeg", "webp"]);
const STRICT_BASE64_PATTERN = /^[A-Za-z0-9+/]*={0,2}$/;
const DATA_URL_PREFIX_PATTERN = /^\s*data:/i;
const DISALLOWED_TEXT_SIGNATURE_PATTERN =
  /^\s*(?:<\?xml|<!doctype\s+html|<html|<svg|<!--)/i;

const FORMAT_TO_MIME: Record<string, SourceAssetMimeType> = {
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
};

const FORMAT_TO_EXT: Record<string, string> = {
  jpeg: "jpg",
  png: "png",
  webp: "webp",
};

/** Metadata and normalized preview produced by inspecting an uploaded image. */
export interface InspectedSourceImage {
  byteSize: number;
  contentHash: string;
  extension: string;
  hasAlpha: boolean;
  height: number;
  mimeType: SourceAssetMimeType;
  normalizedHeight: number;
  normalizedPngBuffer: Buffer;
  normalizedPngHash: string;
  normalizedWidth: number;
  width: number;
}

/** Content-addressed PNG output produced by the rendition pipeline. */
export interface RenderedRendition {
  buffer: Buffer;
  byteSize: number;
  height: number;
  mimeType: "image/png";
  outputHash: string;
  width: number;
}

/**
 * Computes the SHA-256 hex digest of a buffer.
 * @param buffer - Raw bytes to hash
 * @returns Lowercase hex digest
 */
export function sha256Hex(buffer: Buffer): string {
  return createHash("sha256").update(buffer).digest("hex");
}

/**
 * Decodes raw base64-encoded image bytes and enforces the 15 MiB ceiling.
 * Rejects `data:` URLs, whitespace-corrupted or non-base64 input, and empty payloads.
 * @param contentBase64 - Raw base64 string without a `data:` URI prefix
 * @returns Decoded binary buffer
 * @throws BadRequestException when the payload is missing, invalid, or exceeds 15 MiB
 */
export function decodeBase64Image(contentBase64: unknown): Buffer {
  if (typeof contentBase64 !== "string") {
    throw new BadRequestException("contentBase64 must be a non-empty string.");
  }
  if (DATA_URL_PREFIX_PATTERN.test(contentBase64)) {
    throw new BadRequestException(
      "contentBase64 must contain raw base64 bytes without a data: URL prefix.",
    );
  }
  const compact = contentBase64.replace(/\s+/g, "");
  if (compact.length === 0) {
    throw new BadRequestException("contentBase64 must not be empty.");
  }
  // Reject oversized input before allocating a full decoded buffer.
  const maxBase64Length = Math.ceil(MAX_SOURCE_IMAGE_BYTES / 3) * 4 + 4;
  if (compact.length > maxBase64Length) {
    throw new BadRequestException(
      `Source image exceeds the maximum allowed size of ${MAX_SOURCE_IMAGE_BYTES} bytes.`,
    );
  }
  if (compact.length % 4 !== 0 || !STRICT_BASE64_PATTERN.test(compact)) {
    throw new BadRequestException("contentBase64 is not valid base64 data.");
  }
  const buffer = Buffer.from(compact, "base64");
  if (buffer.length === 0) {
    throw new BadRequestException("Decoded image buffer is empty.");
  }
  if (buffer.length > MAX_SOURCE_IMAGE_BYTES) {
    throw new BadRequestException(
      `Source image exceeds the maximum allowed size of ${MAX_SOURCE_IMAGE_BYTES} bytes.`,
    );
  }
  return buffer;
}

/**
 * Validates actual decoded image bytes using `sharp`, allowing only static
 * PNG, JPEG, and WebP images up to 15 MiB and 4096×4096 pixels. Also builds an
 * orientation-normalized, metadata-stripped PNG suitable for public previewing.
 * @param buffer - Raw uploaded image bytes
 * @returns Authoritative image metadata and normalized PNG preview bytes
 * @throws BadRequestException when the image format, size, dimensions, or bytes are invalid
 */
export async function validateAndInspectImage(
  buffer: Buffer,
): Promise<InspectedSourceImage> {
  if (buffer.length === 0) {
    throw new BadRequestException("Image buffer is empty.");
  }
  if (buffer.length > MAX_SOURCE_IMAGE_BYTES) {
    throw new BadRequestException(
      `Source image exceeds the maximum allowed size of ${MAX_SOURCE_IMAGE_BYTES} bytes.`,
    );
  }

  const headSnippet = buffer
    .subarray(0, Math.min(buffer.length, 512))
    .toString("utf8");
  if (DISALLOWED_TEXT_SIGNATURE_PATTERN.test(headSnippet)) {
    throw new BadRequestException(
      "Only PNG, JPEG, and WebP raster images are accepted (SVG, XML, and HTML are rejected).",
    );
  }

  let metadata: Metadata;
  try {
    metadata = await sharp(buffer, {
      failOn: "error",
      limitInputPixels: MAX_SOURCE_IMAGE_PIXELS,
    }).metadata();
  } catch {
    throw new BadRequestException(
      "Uploaded file could not be decoded as a valid PNG, JPEG, or WebP image.",
    );
  }

  const format = metadata.format;
  if (!format || !ALLOWED_FORMATS.has(format)) {
    throw new BadRequestException(
      `Unsupported image format "${String(format ?? "unknown")}". Only png, jpeg, and webp are allowed.`,
    );
  }

  if ((metadata.pages ?? 1) > 1) {
    throw new BadRequestException(
      "Animated images are not supported for source assets.",
    );
  }

  const width = metadata.width ?? 0;
  const height = metadata.height ?? 0;
  assertValidDimensions(width, height, "Source image");

  // Re-encode to PNG with auto-orientation and no metadata (strips EXIF/ICC/text chunks).
  let normalizedResult: { data: Buffer; info: OutputInfo };
  try {
    normalizedResult = await sharp(buffer, {
      failOn: "error",
      limitInputPixels: MAX_SOURCE_IMAGE_PIXELS,
    })
      .rotate()
      .png()
      .toBuffer({ resolveWithObject: true });
  } catch {
    throw new BadRequestException(
      "Uploaded image failed full pixel decoding and was rejected.",
    );
  }

  assertValidDimensions(
    normalizedResult.info.width,
    normalizedResult.info.height,
    "Normalized image",
  );

  const mimeType = FORMAT_TO_MIME[format];
  const extension = FORMAT_TO_EXT[format];
  if (!mimeType || !extension) {
    throw new BadRequestException(`Unsupported image format "${format}".`);
  }

  return {
    byteSize: buffer.length,
    contentHash: sha256Hex(buffer),
    extension,
    hasAlpha: Boolean(metadata.hasAlpha),
    height,
    mimeType,
    normalizedHeight: normalizedResult.info.height,
    normalizedPngBuffer: normalizedResult.data,
    normalizedPngHash: sha256Hex(normalizedResult.data),
    normalizedWidth: normalizedResult.info.width,
    width,
  };
}

/**
 * Validates image transform settings and ensures all numeric parameters are finite and safe.
 * @param transforms - Caller-supplied transform specification
 * @throws BadRequestException when any transform parameter is invalid
 */
export function validateTransformSettings(
  transforms: RenditionTransformSettings,
): void {
  if (!transforms || typeof transforms !== "object") {
    throw new BadRequestException("transforms must be an object.");
  }

  if (transforms.crop !== undefined) {
    const { x, y, width, height } = transforms.crop;
    assertNonNegativeInteger(x, "transforms.crop.x");
    assertNonNegativeInteger(y, "transforms.crop.y");
    assertPositiveInteger(width, "transforms.crop.width");
    assertPositiveInteger(height, "transforms.crop.height");
  }

  if (transforms.padding !== undefined) {
    const { top, right, bottom, left } = transforms.padding;
    assertNonNegativeInteger(top, "transforms.padding.top");
    assertNonNegativeInteger(right, "transforms.padding.right");
    assertNonNegativeInteger(bottom, "transforms.padding.bottom");
    assertNonNegativeInteger(left, "transforms.padding.left");
    if (
      top > MAX_SOURCE_IMAGE_DIMENSION ||
      right > MAX_SOURCE_IMAGE_DIMENSION ||
      bottom > MAX_SOURCE_IMAGE_DIMENSION ||
      left > MAX_SOURCE_IMAGE_DIMENSION
    ) {
      throw new BadRequestException(
        `Padding values must not exceed ${MAX_SOURCE_IMAGE_DIMENSION} pixels.`,
      );
    }
  }

  if (transforms.maxDimension !== undefined) {
    assertPositiveInteger(transforms.maxDimension, "transforms.maxDimension");
    if (transforms.maxDimension > MAX_SOURCE_IMAGE_DIMENSION) {
      throw new BadRequestException(
        `transforms.maxDimension must not exceed ${MAX_SOURCE_IMAGE_DIMENSION}.`,
      );
    }
  }

  if (transforms.removePaperBg !== undefined) {
    const { enabled, threshold, feather } = transforms.removePaperBg;
    if (typeof enabled !== "boolean") {
      throw new BadRequestException(
        "transforms.removePaperBg.enabled must be a boolean.",
      );
    }
    if (!Number.isFinite(threshold) || threshold < 0 || threshold > 255) {
      throw new BadRequestException(
        "transforms.removePaperBg.threshold must be a finite number in [0, 255].",
      );
    }
    if (!Number.isFinite(feather) || feather < 0 || feather > 255) {
      throw new BadRequestException(
        "transforms.removePaperBg.feather must be a finite number in [0, 255].",
      );
    }
  }

  if (transforms.sliceGrid !== undefined) {
    assertPositiveInteger(
      transforms.sliceGrid.cols,
      "transforms.sliceGrid.cols",
    );
    assertPositiveInteger(
      transforms.sliceGrid.rows,
      "transforms.sliceGrid.rows",
    );
  }
}

/**
 * Applies deterministic non-destructive transforms (orientation, crop, flipX,
 * paper-background removal with soft feathering, transparent padding, and
 * maxDimension scaling) to an original source buffer and outputs a metadata-stripped PNG.
 * @param sourceBuffer - Raw bytes of the immutable private original image
 * @param transforms - Transform configuration to apply
 * @returns Content-addressed PNG rendition bytes and metadata
 * @throws BadRequestException when crop exceeds image bounds or transforms are invalid
 */
export async function renderDerivedRendition(
  sourceBuffer: Buffer,
  transforms: RenditionTransformSettings,
): Promise<RenderedRendition> {
  validateTransformSettings(transforms);

  const oriented = await sharp(sourceBuffer, {
    failOn: "error",
    limitInputPixels: MAX_SOURCE_IMAGE_PIXELS,
  })
    .rotate()
    .toBuffer({ resolveWithObject: true });

  let pipeline = sharp(oriented.data, {
    failOn: "error",
    limitInputPixels: MAX_SOURCE_IMAGE_PIXELS,
  });

  if (transforms.crop) {
    const { x, y, width, height } = transforms.crop;
    if (x + width > oriented.info.width || y + height > oriented.info.height) {
      throw new BadRequestException(
        `Crop rectangle (${x},${y},${width}x${height}) exceeds image bounds (${oriented.info.width}x${oriented.info.height}).`,
      );
    }
    pipeline = pipeline.extract({ height, left: x, top: y, width });
  }

  if (transforms.flipX) {
    pipeline = pipeline.flop();
  }

  if (transforms.removePaperBg?.enabled) {
    const rgba = await pipeline
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    removePaperBackgroundInPlace(rgba.data, transforms.removePaperBg);
    pipeline = sharp(rgba.data, {
      raw: {
        channels: rgba.info.channels,
        height: rgba.info.height,
        width: rgba.info.width,
      },
    });
  }

  if (transforms.padding) {
    const { top, right, bottom, left } = transforms.padding;
    if (top > 0 || right > 0 || bottom > 0 || left > 0) {
      pipeline = pipeline.extend({
        background: { alpha: 0, b: 0, g: 0, r: 0 },
        bottom,
        left,
        right,
        top,
      });
    }
  }

  if (transforms.maxDimension !== undefined) {
    // Materialize prior extend/crop operations so sharp runs resize strictly last.
    const staged = await pipeline.png().toBuffer();
    pipeline = sharp(staged, {
      failOn: "error",
      limitInputPixels: MAX_SOURCE_IMAGE_PIXELS,
    }).resize({
      fit: "inside",
      height: transforms.maxDimension,
      width: transforms.maxDimension,
      withoutEnlargement: true,
    });
  }

  const output = await pipeline.png().toBuffer({ resolveWithObject: true });

  assertValidDimensions(
    output.info.width,
    output.info.height,
    "Rendered rendition",
  );

  return {
    buffer: output.data,
    byteSize: output.data.length,
    height: output.info.height,
    mimeType: "image/png",
    outputHash: sha256Hex(output.data),
    width: output.info.width,
  };
}

/**
 * Converts near-white paper background pixels to transparent in-place with
 * optional soft linear feathering while preserving saturated bright ink colors.
 * @param rgbaData - Tightly packed 4-channel RGBA pixel buffer
 * @param settings - Paper-background removal parameters
 */
function removePaperBackgroundInPlace(
  rgbaData: Buffer,
  settings: RenditionRemovePaperBgSettings,
): void {
  const threshold =
    settings.threshold <= 1 ? settings.threshold * 255 : settings.threshold;
  const feather = settings.feather;
  const featherStart = threshold - feather;

  for (let offset = 0; offset < rgbaData.length; offset += 4) {
    const r = rgbaData[offset] ?? 0;
    const g = rgbaData[offset + 1] ?? 0;
    const b = rgbaData[offset + 2] ?? 0;
    const a = rgbaData[offset + 3] ?? 255;
    if (a === 0) {
      continue;
    }

    // Minimum RGB channel stays low for saturated bright colors (e.g. yellow ink)
    // and stays high for white/off-white paper backgrounds.
    const whiteness = Math.min(r, g, b);
    if (whiteness >= threshold) {
      rgbaData[offset + 3] = 0;
      continue;
    }
    if (feather > 0 && whiteness > featherStart) {
      const remaining = (threshold - whiteness) / feather;
      rgbaData[offset + 3] = Math.round(a * remaining);
    }
  }
}

/**
 * Writes a buffer to a sibling temp file and atomically renames it into place.
 * If another writer already created the content-addressed target file, keeps
 * the existing file and removes the temp file.
 * @param finalPath - Destination file path
 * @param data - File bytes to write
 */
export async function writeFileAtomically(
  finalPath: string,
  data: Buffer,
): Promise<void> {
  await mkdir(dirname(finalPath), { recursive: true });
  const tempPath = `${finalPath}.pending-${randomUUID()}`;
  try {
    await writeFile(tempPath, data);
    try {
      await rename(tempPath, finalPath);
    } catch (error) {
      if (!(await fileExists(finalPath))) {
        throw error;
      }
    }
  } finally {
    await rm(tempPath, { force: true });
  }
}

/**
 * Sanitizes an original filename for safe storage and HTTP `Content-Disposition`.
 * @param filename - Raw client-supplied filename
 * @returns Basename trimmed of path separators and control characters
 */
export function sanitizeFilename(filename: string): string {
  const base = filename.split(/[/\\]/).pop() ?? "source-image";
  const cleaned = [...base]
    .map((char) => {
      const code = char.charCodeAt(0);
      if (code <= 0x1f || code === 0x7f || '"<>|:*?'.includes(char)) {
        return "_";
      }
      return char;
    })
    .join("")
    .trim()
    .slice(0, 180);
  return cleaned || "source-image";
}

function assertValidDimensions(
  width: number,
  height: number,
  label: string,
): void {
  if (
    !Number.isInteger(width) ||
    !Number.isInteger(height) ||
    width < 1 ||
    height < 1
  ) {
    throw new BadRequestException(`${label} has invalid dimensions.`);
  }
  if (
    width > MAX_SOURCE_IMAGE_DIMENSION ||
    height > MAX_SOURCE_IMAGE_DIMENSION
  ) {
    throw new BadRequestException(
      `${label} dimensions (${width}x${height}) exceed the maximum of ${MAX_SOURCE_IMAGE_DIMENSION}x${MAX_SOURCE_IMAGE_DIMENSION} pixels.`,
    );
  }
}

function assertNonNegativeInteger(value: unknown, label: string): void {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0) {
    throw new BadRequestException(`${label} must be a non-negative integer.`);
  }
}

function assertPositiveInteger(value: unknown, label: string): void {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1) {
    throw new BadRequestException(`${label} must be a positive integer.`);
  }
}

async function fileExists(filePath: string): Promise<boolean> {
  try {
    await access(filePath);
    return true;
  } catch {
    return false;
  }
}
