import { describe, expect, test } from "bun:test";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

const REPO_ROOT = resolve(import.meta.dir, "../..");
const MAX_ROOT_AGENTS_BYTES = 16_384;

const REPO_PATH_PREFIXES = [
  "packages/",
  "resync-cli/",
  "scripts/",
  ".github/",
  "gatus/",
] as const;

const IGNORED_DIRS = new Set([
  ".git",
  ".next",
  ".turbo",
  "dist",
  "node_modules",
]);

/** Paths intentionally created only at runtime and excluded by `.gitignore`. */
const RUNTIME_GENERATED_PATHS = new Set(["packages/backend/src/public/"]);

/**
 * Recursively collects files matching a predicate while skipping build/vendor trees.
 * @param dir - Directory to walk
 * @param predicate - Matcher invoked with each file's absolute path
 * @returns Matching absolute file paths
 */
function walkFiles(
  dir: string,
  predicate: (absolutePath: string) => boolean,
): string[] {
  const results: string[] = [];
  for (const entry of readdirSync(dir)) {
    if (IGNORED_DIRS.has(entry)) continue;
    const fullPath = join(dir, entry);
    const stats = statSync(fullPath);
    if (stats.isDirectory()) {
      results.push(...walkFiles(fullPath, predicate));
      continue;
    }
    if (predicate(fullPath)) {
      results.push(fullPath);
    }
  }
  return results;
}

/**
 * Extracts backticked repository-relative paths from a Markdown document.
 * @param markdown - Raw AGENTS.md contents
 * @returns Candidate paths starting with a known repository root prefix
 */
function extractRepoPaths(markdown: string): string[] {
  const matches = markdown.matchAll(/`([^`\s]+)`/g);
  const paths: string[] = [];
  for (const match of matches) {
    const raw = match[1];
    if (!raw || raw.includes("<") || raw.includes("*") || raw.includes("...")) {
      continue;
    }
    const clean = raw.replace(/[.,:;)]+$/, "");
    if (REPO_PATH_PREFIXES.some((prefix) => clean.startsWith(prefix))) {
      paths.push(clean);
    }
  }
  return paths;
}

/**
 * Extracts ES module import specifiers from a TypeScript/JavaScript source file.
 * @param source - File contents
 * @returns All static and dynamic import specifiers
 */
function extractImportSpecifiers(source: string): string[] {
  const specifiers: string[] = [];
  const staticImports = source.matchAll(
    /(?:import|export)\s+(?:type\s+)?[\s\S]*?\s+from\s+["']([^"']+)["']/g,
  );
  for (const match of staticImports) {
    if (match[1]) specifiers.push(match[1]);
  }
  const dynamicImports = source.matchAll(/import\(\s*["']([^"']+)["']\s*\)/g);
  for (const match of dynamicImports) {
    if (match[1]) specifiers.push(match[1]);
  }
  return specifiers;
}

/**
 * Resolves a frontend import specifier to a repo-relative path when it targets
 * `packages/frontend/src/`.
 * @param importerPath - Absolute path of the importing file
 * @param specifier - Raw import specifier
 * @returns Repo-relative path under `packages/frontend/src/` or null
 */
function resolveFrontendImport(
  importerPath: string,
  specifier: string,
): string | null {
  if (specifier.startsWith("@/")) {
    return `packages/frontend/src/${specifier.slice(2)}`;
  }
  if (!specifier.startsWith(".")) return null;
  const resolved = resolve(dirname(importerPath), specifier);
  const prefix = `${REPO_ROOT}/`;
  return resolved.startsWith(prefix) ? resolved.slice(prefix.length) : null;
}

describe("Agent routing instructions", () => {
  test("keeps root AGENTS.md concise and standardizes on AGENTS.md only", () => {
    const rootAgentsPath = join(REPO_ROOT, "AGENTS.md");
    const claudeFiles = walkFiles(REPO_ROOT, (file) =>
      file.endsWith("/CLAUDE.md"),
    );

    expect(existsSync(rootAgentsPath)).toBe(true);
    expect(claudeFiles).toEqual([]);

    const rootBytes = Buffer.byteLength(readFileSync(rootAgentsPath, "utf8"));
    expect(rootBytes).toBeLessThanOrEqual(MAX_ROOT_AGENTS_BYTES);
  });

  test("every repo path referenced in any AGENTS.md file exists on disk", () => {
    const agentFiles = walkFiles(REPO_ROOT, (file) =>
      file.endsWith("/AGENTS.md"),
    );
    expect(agentFiles.length).toBeGreaterThanOrEqual(10);

    const missing: string[] = [];
    for (const file of agentFiles) {
      const relativeDoc = file.slice(REPO_ROOT.length + 1);
      const content = readFileSync(file, "utf8");
      for (const candidate of extractRepoPaths(content)) {
        if (RUNTIME_GENERATED_PATHS.has(candidate)) continue;
        const target = join(REPO_ROOT, candidate);
        if (!existsSync(target)) {
          missing.push(`${relativeDoc} -> ${candidate}`);
        }
      }
    }

    expect(missing).toEqual([]);
  });
});

describe("Game isolation boundaries", () => {
  const frontendGameGroups: Record<string, readonly string[]> = {
    babylonGame: ["packages/frontend/src/components/babylonGame"],
    "crossword-crypt": ["packages/frontend/src/components/crossword-crypt"],
    descent: ["packages/frontend/src/components/descent"],
    "the-wanderers": ["packages/frontend/src/components/the-wanderers"],
    tower: [
      "packages/frontend/src/components/tower",
      "packages/frontend/src/components/phaserGame",
    ],
  };

  test("frontend games never import directly from another game", () => {
    const violations: string[] = [];

    for (const [owner, dirs] of Object.entries(frontendGameGroups)) {
      const forbiddenPrefixes = Object.entries(frontendGameGroups)
        .filter(([other]) => other !== owner)
        .flatMap(([, otherDirs]) => otherDirs);

      for (const relDir of dirs) {
        const absDir = join(REPO_ROOT, relDir);
        const files = walkFiles(
          absDir,
          (file) => file.endsWith(".ts") || file.endsWith(".tsx"),
        );

        for (const file of files) {
          const source = readFileSync(file, "utf8");
          for (const specifier of extractImportSpecifiers(source)) {
            const target = resolveFrontendImport(file, specifier);
            if (!target) continue;
            const forbidden = forbiddenPrefixes.find(
              (prefix) => target === prefix || target.startsWith(`${prefix}/`),
            );
            if (forbidden) {
              violations.push(
                `${file.slice(REPO_ROOT.length + 1)} imports ${specifier} (${forbidden})`,
              );
            }
          }
        }
      }
    }

    expect(violations).toEqual([]);
  });

  test("backend game modules never import directly from another game", () => {
    const backendGameGroups: Record<string, readonly string[]> = {
      "crossword-crypt": ["packages/backend/src/crossword-crypt"],
      descent: ["packages/backend/src/descent"],
      tower: ["packages/backend/src/dungeon", "packages/backend/src/player"],
    };
    const violations: string[] = [];

    for (const [owner, dirs] of Object.entries(backendGameGroups)) {
      const forbiddenSegments = Object.entries(backendGameGroups)
        .filter(([other]) => other !== owner)
        .flatMap(([, otherDirs]) =>
          otherDirs.map((dir) => dir.replace("packages/backend/", "")),
        );

      for (const relDir of dirs) {
        const absDir = join(REPO_ROOT, relDir);
        const files = walkFiles(absDir, (file) => file.endsWith(".ts"));
        for (const file of files) {
          const source = readFileSync(file, "utf8");
          for (const specifier of extractImportSpecifiers(source)) {
            const normalized = specifier.startsWith(".")
              ? resolve(dirname(file), specifier).slice(
                  join(REPO_ROOT, "packages/backend/").length,
                )
              : specifier;
            const forbidden = forbiddenSegments.find(
              (segment) =>
                normalized === segment || normalized.startsWith(`${segment}/`),
            );
            if (forbidden) {
              violations.push(
                `${file.slice(REPO_ROOT.length + 1)} imports ${specifier}`,
              );
            }
          }
        }
      }
    }

    expect(violations).toEqual([]);
  });
});
