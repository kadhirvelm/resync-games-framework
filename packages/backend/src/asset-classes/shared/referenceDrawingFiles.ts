import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { BadRequestException } from "@nestjs/common";
import sharp from "sharp";

/** Maximum number of user-supplied reference drawings accepted in one request. */
export const MAX_REFERENCE_DRAWINGS = 6;

const MAX_DECODED_BYTES = 10 * 1024 * 1024;
const DATA_URL_PATTERN = /^data:image\/(png|jpeg|jpg|webp|gif);base64,(.+)$/i;

/** Staged reference drawings written to a temporary directory. */
export interface StagedReferenceDrawings {
  cleanup: () => Promise<void>;
  filePaths: string[];
}

/**
 * Validates an optional array of base64 `data:image/...` drawing URLs.
 * @param value - Untrusted optional request field
 * @param fieldName - Field label used in validation errors
 * @returns Validated data URL array, or undefined when omitted
 * @throws BadRequestException when malformed, oversized, or over the count limit
 */
export function requireOptionalReferenceImageDataUrls(
  value: unknown,
  fieldName = "referenceImageDataUrls",
): string[] | undefined {
  if (value === undefined) {
    return undefined;
  }
  if (!Array.isArray(value)) {
    throw new BadRequestException(
      `${fieldName} must be an array of base64 data:image/... URLs.`,
    );
  }
  if (value.length === 0) {
    return undefined;
  }
  if (value.length > MAX_REFERENCE_DRAWINGS) {
    throw new BadRequestException(
      `${fieldName} accepts at most ${MAX_REFERENCE_DRAWINGS} images.`,
    );
  }

  const urls: string[] = [];
  for (let i = 0; i < value.length; i += 1) {
    const entry = value[i];
    if (typeof entry !== "string" || !DATA_URL_PATTERN.test(entry.trim())) {
      throw new BadRequestException(
        `${fieldName}[${i}] must be a base64 data:image/... URL (png, jpeg, webp, or gif).`,
      );
    }
    urls.push(entry.trim());
  }
  return urls;
}

/**
 * Decodes validated drawing data URLs into normalized PNG temp files for image tools.
 * @param dataUrls - Validated base64 image data URLs
 * @returns Temp PNG file paths and an idempotent cleanup callback
 * @throws BadRequestException when any entry fails decoding or exceeds size limits
 */
export async function stageReferenceDrawings(
  dataUrls: readonly string[],
): Promise<StagedReferenceDrawings> {
  if (dataUrls.length === 0) {
    return { cleanup: async () => undefined, filePaths: [] };
  }

  const tempDir = await mkdtemp(join(tmpdir(), "resync-ref-drawings-"));
  const filePaths: string[] = [];

  try {
    for (let i = 0; i < dataUrls.length; i += 1) {
      const dataUrl = dataUrls[i];
      const match =
        dataUrl === undefined ? null : DATA_URL_PATTERN.exec(dataUrl);
      const encoded = match?.[2];
      if (!match || !encoded) {
        throw new BadRequestException(
          `referenceImageDataUrls[${i}] is not a valid base64 image data URL.`,
        );
      }
      const buffer = Buffer.from(encoded, "base64");
      if (buffer.length === 0 || buffer.length > MAX_DECODED_BYTES) {
        throw new BadRequestException(
          `referenceImageDataUrls[${i}] must be between 1 byte and ${MAX_DECODED_BYTES} bytes.`,
        );
      }
      const pngBuffer = await sharp(buffer).png().toBuffer();
      const filePath = join(tempDir, `reference-${i + 1}.png`);
      await writeFile(filePath, pngBuffer);
      filePaths.push(filePath);
    }
  } catch (error) {
    await rm(tempDir, { force: true, recursive: true }).catch(() => undefined);
    if (error instanceof BadRequestException) {
      throw error;
    }
    throw new BadRequestException(
      "Could not decode one of the reference drawing images.",
    );
  }

  return {
    cleanup: () =>
      rm(tempDir, { force: true, recursive: true }).catch(() => undefined),
    filePaths,
  };
}
