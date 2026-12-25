import type { Dirent } from "node:fs";
import { readdir, readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import {
  NPC_CHARACTER_CLIP_KEYS,
  NPC_CHARACTER_POSE_KEYS,
  NPC_CHARACTER_PROVIDERS,
  type NpcCharacterAsset,
} from "@resync-game-framework/api";
import { z } from "zod";

const manifestClipSchema = z.object({
  clipKey: z.enum(NPC_CHARACTER_CLIP_KEYS),
  durationsMs: z.array(z.number().int().positive()).min(1),
  file: z.string().min(1),
  frameCount: z.number().int().positive(),
  frameHeight: z.number().int().positive(),
  frameWidth: z.number().int().positive(),
  loop: z.boolean(),
});

const manifestPoseSchema = z.object({
  file: z.string().min(1),
  key: z.enum(NPC_CHARACTER_POSE_KEYS),
  label: z.string().min(1),
});

const manifestSchema = z.object({
  clips: z.array(manifestClipSchema).min(1),
  createdAt: z.string().min(1),
  id: z.string().min(1),
  portraitFile: z.string().min(1),
  portraitFrameHeight: z.number().int().positive(),
  portraitFrameWidth: z.number().int().positive(),
  portraitIdleStripFile: z.string().min(1),
  portraitTalkStripFile: z.string().min(1),
  poses: z.array(manifestPoseSchema).min(1),
  prompt: z.string(),
  provider: z.enum(NPC_CHARACTER_PROVIDERS),
  sourceFile: z.string().min(1),
  title: z.string().min(1),
  worldFrameHeight: z.number().int().positive(),
  worldFrameWidth: z.number().int().positive(),
  worldIdleStripFile: z.string().min(1),
  worldPivot: z.object({ x: z.number(), y: z.number() }),
  worldSpriteFile: z.string().min(1),
});

/** Metadata saved alongside each generated NPC character package. */
export type StoredNpcCharacterManifest = z.infer<typeof manifestSchema>;

/**
 * Reads all complete NPC character packages, newest first.
 * @param rootPath - Storage root directory
 * @param publicBaseUrl - Absolute public URL prefix
 * @returns Hydrated NPC character assets
 */
export async function readNpcCharacters(
  rootPath: string,
  publicBaseUrl: string,
): Promise<NpcCharacterAsset[]> {
  const entries = await readEntries(rootPath);
  const assets = await Promise.all(
    entries
      .filter((entry) => entry.isDirectory() && !entry.name.startsWith("."))
      .map((entry) => readNpcCharacter(rootPath, entry.name, publicBaseUrl)),
  );

  return assets
    .filter((asset): asset is NpcCharacterAsset => asset !== undefined)
    .sort((left, right) => right.createdAt.localeCompare(left.createdAt));
}

/**
 * Reads one stored NPC character package when its manifest and all files exist.
 * @param rootPath - Storage root directory
 * @param id - Asset folder name
 * @param publicBaseUrl - Absolute public URL prefix
 * @returns Hydrated asset or undefined when missing/incomplete
 */
export async function readNpcCharacter(
  rootPath: string,
  id: string,
  publicBaseUrl: string,
): Promise<NpcCharacterAsset | undefined> {
  const directory = join(rootPath, id);
  const manifest = await readManifest(join(directory, "manifest.json"));
  if (manifest === undefined) return undefined;

  const requiredFiles = [
    manifest.sourceFile,
    manifest.portraitFile,
    manifest.portraitIdleStripFile,
    manifest.portraitTalkStripFile,
    manifest.worldSpriteFile,
    manifest.worldIdleStripFile,
    ...manifest.clips.map((clip) => clip.file),
    ...manifest.poses.map((pose) => pose.file),
  ];
  const uniqueFiles = Array.from(new Set(requiredFiles));
  const fileStats = await Promise.all(
    uniqueFiles.map((file) => fileMtimeMs(join(directory, file))),
  );
  if (fileStats.some((mtime) => mtime === undefined)) return undefined;

  const versionByFile = new Map<string, number>();
  uniqueFiles.forEach((file, index) => {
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
    id: manifest.id,
    portraitFrameHeight: manifest.portraitFrameHeight,
    portraitFrameWidth: manifest.portraitFrameWidth,
    portraitIdleStripUrl: assetUrl(manifest.portraitIdleStripFile),
    portraitTalkStripUrl: assetUrl(manifest.portraitTalkStripFile),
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
    worldFrameHeight: manifest.worldFrameHeight,
    worldFrameWidth: manifest.worldFrameWidth,
    worldIdleStripUrl: assetUrl(manifest.worldIdleStripFile),
    worldPivot: manifest.worldPivot,
    worldSpriteUrl: assetUrl(manifest.worldSpriteFile),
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
): Promise<StoredNpcCharacterManifest | undefined> {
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
