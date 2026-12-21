import type { Dirent } from "node:fs";
import { readdir, readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import {
  WEAPON_ATTACK_PROVIDERS,
  WEAPON_ATTACK_STYLES,
  WEAPON_ATTACK_VARIANT_KEYS,
  type WeaponAttackAsset,
} from "@resync-game-framework/api";
import { z } from "zod";

const manifestVariantSchema = z.object({
  file: z.string().min(1),
  key: z.enum(WEAPON_ATTACK_VARIANT_KEYS),
  label: z.string().min(1),
});

const manifestSchema = z.object({
  attackFile: z.string().min(1),
  attackStripFile: z.string().min(1),
  createdAt: z.string().min(1),
  effectFile: z.string().min(1),
  gripPivot: z.object({ x: z.number(), y: z.number() }),
  heldFile: z.string().min(1),
  iconFile: z.string().min(1),
  id: z.string().min(1),
  muzzlePoint: z.object({ x: z.number(), y: z.number() }),
  prompt: z.string(),
  provider: z.enum(WEAPON_ATTACK_PROVIDERS),
  sourceFile: z.string().min(1),
  stripDurationsMs: z.array(z.number().int().positive()).min(1),
  stripFrameCount: z.number().int().positive(),
  stripFrameHeight: z.number().int().positive(),
  stripFrameWidth: z.number().int().positive(),
  title: z.string().min(1),
  variants: z.array(manifestVariantSchema).min(1),
  weaponStyle: z.enum(WEAPON_ATTACK_STYLES),
});

/** Metadata saved alongside each generated weapon attack package. */
export type StoredWeaponAttackManifest = z.infer<typeof manifestSchema>;

/**
 * Reads all complete weapon attack sets, newest first.
 * @param rootPath - Storage root directory
 * @param publicBaseUrl - Absolute public URL prefix
 * @returns Hydrated weapon attack assets
 */
export async function readWeaponAttacks(
  rootPath: string,
  publicBaseUrl: string,
): Promise<WeaponAttackAsset[]> {
  const entries = await readEntries(rootPath);
  const assets = await Promise.all(
    entries
      .filter((entry) => entry.isDirectory() && !entry.name.startsWith("."))
      .map((entry) => readWeaponAttack(rootPath, entry.name, publicBaseUrl)),
  );

  return assets
    .filter((asset): asset is WeaponAttackAsset => asset !== undefined)
    .sort((left, right) => right.createdAt.localeCompare(left.createdAt));
}

/**
 * Reads one stored weapon attack set when its manifest and all files exist.
 * @param rootPath - Storage root directory
 * @param id - Asset folder name
 * @param publicBaseUrl - Absolute public URL prefix
 * @returns Hydrated asset or undefined when missing/incomplete
 */
export async function readWeaponAttack(
  rootPath: string,
  id: string,
  publicBaseUrl: string,
): Promise<WeaponAttackAsset | undefined> {
  const directory = join(rootPath, id);
  const manifest = await readManifest(join(directory, "manifest.json"));
  if (manifest === undefined) return undefined;

  const requiredFiles = [
    manifest.sourceFile,
    manifest.iconFile,
    manifest.heldFile,
    manifest.attackFile,
    manifest.effectFile,
    manifest.attackStripFile,
    ...manifest.variants.map((variant) => variant.file),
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
    attackStripUrl: assetUrl(manifest.attackStripFile),
    attackUrl: assetUrl(manifest.attackFile),
    createdAt: manifest.createdAt,
    effectUrl: assetUrl(manifest.effectFile),
    gripPivot: manifest.gripPivot,
    heldUrl: assetUrl(manifest.heldFile),
    iconUrl: assetUrl(manifest.iconFile),
    id: manifest.id,
    muzzlePoint: manifest.muzzlePoint,
    prompt: manifest.prompt,
    provider: manifest.provider,
    sourceUrl: assetUrl(manifest.sourceFile),
    stripDurationsMs: manifest.stripDurationsMs,
    stripFrameCount: manifest.stripFrameCount,
    stripFrameHeight: manifest.stripFrameHeight,
    stripFrameWidth: manifest.stripFrameWidth,
    title: manifest.title,
    variants: manifest.variants.map((variant) => ({
      key: variant.key,
      label: variant.label,
      url: assetUrl(variant.file),
    })),
    weaponStyle: manifest.weaponStyle,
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
): Promise<StoredWeaponAttackManifest | undefined> {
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
