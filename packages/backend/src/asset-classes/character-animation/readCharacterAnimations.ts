import type { Dirent } from "node:fs";
import { readdir, readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import {
  CHARACTER_ANIMATION_CLIP_KEYS,
  CHARACTER_ANIMATION_POSE_KEYS,
  CHARACTER_ANIMATION_PROVIDERS,
  type CharacterAnimationAsset,
} from "@resync-game-framework/api";
import { z } from "zod";

const manifestClipSchema = z.object({
  clipKey: z.enum(CHARACTER_ANIMATION_CLIP_KEYS),
  durationsMs: z.array(z.number().int().positive()).min(1),
  file: z.string().min(1),
  frameCount: z.number().int().positive(),
  frameHeight: z.number().int().positive(),
  frameWidth: z.number().int().positive(),
  loop: z.boolean(),
});

const manifestPoseSchema = z.object({
  file: z.string().min(1),
  key: z.enum(CHARACTER_ANIMATION_POSE_KEYS),
  label: z.string().min(1),
});

const manifestSchema = z.object({
  clips: z.array(manifestClipSchema).min(1),
  createdAt: z.string().min(1),
  frameHeight: z.number().int().positive(),
  frameWidth: z.number().int().positive(),
  id: z.string().min(1),
  pivot: z.object({ x: z.number(), y: z.number() }),
  portraitFile: z.string().min(1),
  poses: z.array(manifestPoseSchema).min(1),
  prompt: z.string(),
  provider: z.enum(CHARACTER_ANIMATION_PROVIDERS),
  sourceFile: z.string().min(1),
  title: z.string().min(1),
});

/** Metadata saved alongside each generated character animation package. */
export type StoredCharacterAnimationManifest = z.infer<typeof manifestSchema>;

/**
 * Reads all complete character animation sets, newest first.
 * @param rootPath - Storage root directory
 * @param publicBaseUrl - Absolute public URL prefix
 * @returns Hydrated character animation assets
 */
export async function readCharacterAnimations(
  rootPath: string,
  publicBaseUrl: string,
): Promise<CharacterAnimationAsset[]> {
  const entries = await readEntries(rootPath);
  const assets = await Promise.all(
    entries
      .filter((entry) => entry.isDirectory() && !entry.name.startsWith("."))
      .map((entry) =>
        readCharacterAnimation(rootPath, entry.name, publicBaseUrl),
      ),
  );

  return assets
    .filter((asset): asset is CharacterAnimationAsset => asset !== undefined)
    .sort((left, right) => right.createdAt.localeCompare(left.createdAt));
}

/**
 * Reads one stored character animation set when its manifest and all files exist.
 * @param rootPath - Storage root directory
 * @param id - Asset folder name
 * @param publicBaseUrl - Absolute public URL prefix
 * @returns Hydrated asset or undefined when missing/incomplete
 */
export async function readCharacterAnimation(
  rootPath: string,
  id: string,
  publicBaseUrl: string,
): Promise<CharacterAnimationAsset | undefined> {
  const directory = join(rootPath, id);
  const manifest = await readManifest(join(directory, "manifest.json"));
  if (manifest === undefined) return undefined;

  const requiredFiles = [
    manifest.sourceFile,
    manifest.portraitFile,
    ...manifest.clips.map((clip) => clip.file),
    ...manifest.poses.map((pose) => pose.file),
  ];
  const fileStats = await Promise.all(
    requiredFiles.map((file) => fileMtimeMs(join(directory, file))),
  );
  if (fileStats.some((mtime) => mtime === undefined)) return undefined;

  const versionByFile = new Map<string, number>();
  requiredFiles.forEach((file, index) => {
    const mtime = fileStats[index];
    if (mtime !== undefined) versionByFile.set(file, Math.floor(mtime));
  });

  const base = publicBaseUrl.replace(/\/$/, "");
  const assetUrl = (file: string) => {
    const version = versionByFile.get(file);
    const query = version !== undefined ? `?v=${version}` : "";
    return `${base}/${encodeURIComponent(id)}/${file
      .split("/")
      .map(encodeURIComponent)
      .join("/")}${query}`;
  };

  return {
    clips: manifest.clips.map((clip) => ({
      clipKey: clip.clipKey,
      durationsMs: clip.durationsMs,
      frameCount: clip.frameCount,
      frameHeight: clip.frameHeight,
      frameWidth: clip.frameWidth,
      loop: clip.loop,
      stripUrl: assetUrl(clip.file),
    })),
    createdAt: manifest.createdAt,
    frameHeight: manifest.frameHeight,
    frameWidth: manifest.frameWidth,
    id: manifest.id,
    pivot: manifest.pivot,
    portraitUrl: assetUrl(manifest.portraitFile),
    poses: manifest.poses.map((pose) => ({
      key: pose.key,
      label: pose.label,
      url: assetUrl(pose.file),
    })),
    prompt: manifest.prompt,
    provider: manifest.provider,
    sourceUrl: assetUrl(manifest.sourceFile),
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
  filePath: string,
): Promise<StoredCharacterAnimationManifest | undefined> {
  try {
    const raw = await readFile(filePath, "utf8");
    const parsed = manifestSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : undefined;
  } catch {
    return undefined;
  }
}

async function fileMtimeMs(filePath: string): Promise<number | undefined> {
  try {
    const info = await stat(filePath);
    return info.isFile() ? info.mtimeMs : undefined;
  } catch {
    return undefined;
  }
}
