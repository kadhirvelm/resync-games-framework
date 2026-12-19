import type { Dirent } from "node:fs";
import { readdir, readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import type { FrameInbetweenAsset } from "@resync-game-framework/api";
import { z } from "zod";

const manifestSchema = z.object({
  createdAt: z.string().min(1),
  fps: z.number().positive(),
  frameCount: z.number().int().min(2),
  frameFiles: z.array(z.string().min(1)).min(2),
  frameHeight: z.number().int().min(1),
  frameWidth: z.number().int().min(1),
  id: z.string().min(1),
  inbetweenCount: z.number().int().min(1),
  loop: z.boolean(),
  prompt: z.string().min(1),
  stripFile: z.string().min(1),
  title: z.string().min(1),
});

/** Metadata saved alongside each generated frame-inbetween sequence. */
export type StoredFrameInbetweenManifest = z.infer<typeof manifestSchema>;

/**
 * Reads all complete frame-inbetween assets, newest first.
 * @param rootPath - Storage root directory
 * @param publicBaseUrl - Absolute static URL prefix
 * @returns Stored frame-inbetween assets
 */
export async function readFrameInbetweens(
  rootPath: string,
  publicBaseUrl: string,
): Promise<FrameInbetweenAsset[]> {
  const entries = await readEntries(rootPath);
  const assets = await Promise.all(
    entries
      .filter((entry) => entry.isDirectory() && !entry.name.startsWith("."))
      .map((entry) => readFrameInbetween(rootPath, entry.name, publicBaseUrl)),
  );

  return assets
    .filter((asset): asset is FrameInbetweenAsset => asset !== undefined)
    .sort((left, right) => right.createdAt.localeCompare(left.createdAt));
}

/**
 * Reads one stored frame-inbetween asset by id.
 * @param rootPath - Storage root directory
 * @param id - Asset folder id
 * @param publicBaseUrl - Absolute static URL prefix
 * @returns Hydrated asset, or undefined when missing or incomplete
 */
export async function readFrameInbetween(
  rootPath: string,
  id: string,
  publicBaseUrl: string,
): Promise<FrameInbetweenAsset | undefined> {
  const directory = join(rootPath, id);
  const manifest = await readManifest(join(directory, "manifest.json"));
  if (manifest === undefined) {
    return undefined;
  }

  const requiredFiles = [manifest.stripFile, ...manifest.frameFiles];
  const exists = await Promise.all(
    requiredFiles.map((file) => fileExists(join(directory, file))),
  );
  if (exists.some((present) => !present)) {
    return undefined;
  }

  const base = publicBaseUrl.replace(/\/$/, "");
  const frameUrls = manifest.frameFiles.map(
    (file) => `${base}/${encodeURIComponent(id)}/${encodeURIComponent(file)}`,
  );

  return {
    createdAt: manifest.createdAt,
    endFrameUrl: frameUrls[frameUrls.length - 1] ?? "",
    fps: manifest.fps,
    frameCount: manifest.frameCount,
    frameHeight: manifest.frameHeight,
    frameUrls,
    frameWidth: manifest.frameWidth,
    id: manifest.id,
    inbetweenCount: manifest.inbetweenCount,
    loop: manifest.loop,
    prompt: manifest.prompt,
    startFrameUrl: frameUrls[0] ?? "",
    stripUrl: `${base}/${encodeURIComponent(id)}/${encodeURIComponent(manifest.stripFile)}`,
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
  path: string,
): Promise<StoredFrameInbetweenManifest | undefined> {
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
