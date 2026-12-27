import type { Dirent } from "node:fs";
import { readdir, readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import {
  CUTOUT_CLEANUP_PRESETS,
  type CutoutCleanupAsset,
} from "@resync-game-framework/api";
import { z } from "zod";

const manifestSchema = z.object({
  afterFile: z.string().min(1),
  beforeFile: z.string().min(1),
  createdAt: z.string().min(1),
  frameHeight: z.number().int().positive(),
  frameWidth: z.number().int().positive(),
  id: z.string().min(1),
  options: z.object({
    defringePasses: z.number().int().min(0).max(3),
    frameWidth: z.number().int().positive().optional(),
    preserveSparkles: z.boolean(),
    preset: z.enum(CUTOUT_CLEANUP_PRESETS),
    stripExteriorWhite: z.boolean(),
  }),
  prompt: z.string(),
  stats: z.object({
    frameCount: z.number().int().positive(),
    fringedPixels: z.number().int().nonnegative(),
    removedComponents: z.number().int().nonnegative(),
    removedPixels: z.number().int().nonnegative(),
  }),
  title: z.string().min(1),
});

/** Metadata saved alongside each stored cutout cleanup result. */
export type StoredCutoutCleanupManifest = z.infer<typeof manifestSchema>;

/**
 * Reads all complete cutout cleanup assets, newest first.
 * @param rootPath - Storage root directory
 * @param publicBaseUrl - Absolute public URL prefix
 * @returns Hydrated cutout cleanup assets
 */
export async function readCutoutCleanups(
  rootPath: string,
  publicBaseUrl: string,
): Promise<CutoutCleanupAsset[]> {
  const entries = await readEntries(rootPath);
  const assets = await Promise.all(
    entries
      .filter((entry) => entry.isDirectory() && !entry.name.startsWith("."))
      .map((entry) => readCutoutCleanup(rootPath, entry.name, publicBaseUrl)),
  );

  return assets
    .filter((asset): asset is CutoutCleanupAsset => asset !== undefined)
    .sort((left, right) => right.createdAt.localeCompare(left.createdAt));
}

/**
 * Reads one stored cutout cleanup asset when its manifest and PNG files exist.
 * @param rootPath - Storage root directory
 * @param id - Asset folder name
 * @param publicBaseUrl - Absolute public URL prefix
 * @returns Hydrated asset or undefined when missing/incomplete
 */
export async function readCutoutCleanup(
  rootPath: string,
  id: string,
  publicBaseUrl: string,
): Promise<CutoutCleanupAsset | undefined> {
  const directory = join(rootPath, id);
  const manifest = await readManifest(join(directory, "manifest.json"));
  if (manifest === undefined) return undefined;

  const [beforeMtime, afterMtime] = await Promise.all([
    fileMtimeMs(join(directory, manifest.beforeFile)),
    fileMtimeMs(join(directory, manifest.afterFile)),
  ]);
  if (beforeMtime === undefined || afterMtime === undefined) return undefined;

  const base = `${publicBaseUrl.replace(/\/$/, "")}/${encodeURIComponent(id)}`;
  return {
    afterUrl: `${base}/${manifest.afterFile}?v=${Math.floor(afterMtime)}`,
    beforeUrl: `${base}/${manifest.beforeFile}?v=${Math.floor(beforeMtime)}`,
    createdAt: manifest.createdAt,
    frameHeight: manifest.frameHeight,
    frameWidth: manifest.frameWidth,
    id: manifest.id,
    options: manifest.options,
    prompt: manifest.prompt,
    stats: manifest.stats,
    title: manifest.title,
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
  manifestPath: string,
): Promise<StoredCutoutCleanupManifest | undefined> {
  try {
    const parsed = JSON.parse(await readFile(manifestPath, "utf8")) as unknown;
    const result = manifestSchema.safeParse(parsed);
    return result.success ? result.data : undefined;
  } catch {
    return undefined;
  }
}

async function fileMtimeMs(filePath: string): Promise<number | undefined> {
  try {
    const stats = await stat(filePath);
    return stats.isFile() ? stats.mtimeMs : undefined;
  } catch {
    return undefined;
  }
}
