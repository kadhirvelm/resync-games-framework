import { isAbsolute, join, relative, resolve, sep } from "node:path";
import { getPublicAssetsRootPath } from "./publicAssetsRoot";

/**
 * Checks whether `candidatePath` is equal to or nested inside `parentPath`.
 * @param parentPath - Directory that must not contain the candidate
 * @param candidatePath - Path to verify
 * @returns True when `candidatePath` equals or descends from `parentPath`
 */
function isSameOrInside(parentPath: string, candidatePath: string): boolean {
  const rel = relative(resolve(parentPath), resolve(candidatePath));
  return rel === "" || (!rel.startsWith("..") && !isAbsolute(rel));
}

/**
 * Absolute directory storing private original source assets outside
 * {@link getPublicAssetsRootPath}. Development and tests use
 * `packages/backend/src/private`; production uses `dist/private`.
 * Throws if misconfigured to overlap with the public static directory.
 * @returns Absolute path to the private assets directory
 */
export function getPrivateAssetsRootPath(): string {
  const configuredRoot = process.env.PRIVATE_ASSETS_ROOT?.trim();
  const backendPackageRoot = join(__dirname, "..", "..");
  const defaultRoot =
    process.env.NODE_ENV === "production"
      ? join(backendPackageRoot, "dist", "private")
      : join(backendPackageRoot, "src", "private");

  const resolvedPrivate = configuredRoot
    ? isAbsolute(configuredRoot)
      ? resolve(configuredRoot)
      : resolve(process.cwd(), configuredRoot)
    : resolve(defaultRoot);

  const resolvedPublic = resolve(getPublicAssetsRootPath());
  if (
    isSameOrInside(resolvedPublic, resolvedPrivate) ||
    isSameOrInside(resolvedPrivate, resolvedPublic)
  ) {
    throw new Error(
      "PRIVATE_ASSETS_ROOT must not overlap with PUBLIC_ASSETS_ROOT.",
    );
  }

  return resolvedPrivate;
}

/**
 * Resolves a relative storage key safely inside `rootPath`, rejecting null
 * bytes, backslashes, leading slashes, and `..` traversal segments.
 * @param rootPath - Absolute root directory that must contain the resolved path
 * @param relativeKey - Relative POSIX-style storage key
 * @returns Absolute path guaranteed to stay strictly inside `rootPath`
 */
export function resolveSafeStoragePath(
  rootPath: string,
  relativeKey: string,
): string {
  if (
    !relativeKey ||
    relativeKey.includes("\0") ||
    relativeKey.includes("\\") ||
    relativeKey.startsWith("/") ||
    relativeKey.split("/").some((segment) => segment === "" || segment === "..")
  ) {
    throw new Error(`Unsafe storage key "${relativeKey}".`);
  }
  const normalizedRoot = resolve(rootPath);
  const resolvedPath = resolve(normalizedRoot, relativeKey);
  if (!resolvedPath.startsWith(`${normalizedRoot}${sep}`)) {
    throw new Error(`Storage key "${relativeKey}" escapes its root directory.`);
  }
  return resolvedPath;
}
