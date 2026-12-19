import type { Dirent } from "node:fs";
import { readdir, readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import {
  IMAGE_VARIATION_ASPECT_RATIOS,
  IMAGE_VARIATION_BACKGROUND_MODES,
  IMAGE_VARIATION_PROVIDERS,
  type ImageVariationAsset,
} from "@resync-game-framework/api";
import { z } from "zod";

const manifestVariationSchema = z.object({
  description: z.string().min(1),
  file: z.string().min(1),
  id: z.string().min(1),
  name: z.string().min(1),
});

const manifestSchema = z.object({
  aspectRatio: z.enum(IMAGE_VARIATION_ASPECT_RATIOS),
  backgroundMode: z.enum(IMAGE_VARIATION_BACKGROUND_MODES),
  createdAt: z.string().min(1),
  exampleFiles: z.array(z.string().min(1)).min(1),
  id: z.string().min(1),
  prompt: z.string(),
  provider: z.enum(IMAGE_VARIATION_PROVIDERS),
  styleNotes: z.string().min(1),
  title: z.string().min(1),
  variations: z.array(manifestVariationSchema).min(1),
});

/** Metadata saved alongside each generated image-variation set. */
export type StoredImageVariationManifest = z.infer<typeof manifestSchema>;

/**
 * Reads all complete image-variation sets, newest first.
 * @param rootPath - Storage root directory
 * @param publicBaseUrl - Absolute static URL prefix
 * @returns Stored image-variation sets
 */
export async function readImageVariations(
  rootPath: string,
  publicBaseUrl: string,
): Promise<ImageVariationAsset[]> {
  const entries = await readEntries(rootPath);
  const assets = await Promise.all(
    entries
      .filter((entry) => entry.isDirectory() && !entry.name.startsWith("."))
      .map((entry) => readImageVariation(rootPath, entry.name, publicBaseUrl)),
  );

  return assets
    .filter((asset): asset is ImageVariationAsset => asset !== undefined)
    .sort((left, right) => right.createdAt.localeCompare(left.createdAt));
}

/**
 * Reads one stored image-variation set by id.
 * @param rootPath - Storage root directory
 * @param id - Asset folder id
 * @param publicBaseUrl - Absolute static URL prefix
 * @returns Hydrated asset, or undefined when missing or incomplete
 */
export async function readImageVariation(
  rootPath: string,
  id: string,
  publicBaseUrl: string,
): Promise<ImageVariationAsset | undefined> {
  const directory = join(rootPath, id);
  const manifest = await readManifest(join(directory, "manifest.json"));
  if (manifest === undefined) {
    return undefined;
  }

  const requiredFiles = [
    ...manifest.exampleFiles,
    ...manifest.variations.map((item) => item.file),
  ];
  const exists = await Promise.all(
    requiredFiles.map((file) => fileExists(join(directory, file))),
  );
  if (exists.some((present) => !present)) {
    return undefined;
  }

  const base = publicBaseUrl.replace(/\/$/, "");
  const assetUrl = (file: string) =>
    `${base}/${encodeURIComponent(id)}/${encodeURIComponent(file)}`;

  return {
    aspectRatio: manifest.aspectRatio,
    backgroundMode: manifest.backgroundMode,
    createdAt: manifest.createdAt,
    exampleCount: manifest.exampleFiles.length,
    exampleUrls: manifest.exampleFiles.map(assetUrl),
    id: manifest.id,
    prompt: manifest.prompt,
    provider: manifest.provider,
    styleNotes: manifest.styleNotes,
    title: manifest.title,
    variationCount: manifest.variations.length,
    variations: manifest.variations.map((item) => ({
      description: item.description,
      id: item.id,
      name: item.name,
      url: assetUrl(item.file),
    })),
  };
}

async function readEntries(rootPath: string): Promise<Dirent[]> {
  try {
    return await readdir(rootPath, { withFileTypes: true });
  } catch {
    return [];
  }
}

async function readManifest(
  path: string,
): Promise<StoredImageVariationManifest | undefined> {
  try {
    const raw = await readFile(path, "utf8");
    const parsed = manifestSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : undefined;
  } catch {
    return undefined;
  }
}

async function fileExists(path: string): Promise<boolean> {
  try {
    const info = await stat(path);
    return info.isFile() && info.size > 0;
  } catch {
    return false;
  }
}
