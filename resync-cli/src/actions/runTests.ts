import { execSync, spawnSync } from "node:child_process";
import { DATABASE_HOST_URL } from "../constants/database";
import { getRoot } from "../utils/getRoot";
import { loadEnvironment } from "./loadEnvironment";

const TEST_TYPES = ["frontend", "backend", "all"] as const;

/**
 * Checks whether the forwarded `bun test` arguments include `--changed`.
 * @param args - Raw CLI arguments forwarded to `bun test`
 * @returns True when `--changed` or `--changed=<ref>` is present
 */
export function hasChangedFlag(args: readonly string[] = []): boolean {
  return args.some(
    (arg) => arg === "--changed" || arg.startsWith("--changed="),
  );
}

/**
 * Builds the argument list passed to `bun test`, automatically adding
 * `--pass-with-no-tests` when `--changed` is used so unaffected packages exit 0.
 * @param args - Raw CLI arguments forwarded to `bun test`
 * @returns Normalized argument list for `bun test`
 */
export function buildBunTestArgs(args: readonly string[] = []): string[] {
  const normalized = [...args];
  if (
    hasChangedFlag(normalized) &&
    !normalized.includes("--pass-with-no-tests")
  ) {
    normalized.push("--pass-with-no-tests");
  }
  return normalized;
}

/**
 * Executes `bun test` in the target package directory and exits non-zero on failure.
 * @param cwd - Package directory to execute tests in
 * @param args - Normalized `bun test` arguments
 * @param env - Optional environment overrides
 */
function runBunTest(
  cwd: string,
  args: readonly string[],
  env?: NodeJS.ProcessEnv,
): void {
  const result = spawnSync("bun", ["test", ...args], {
    cwd,
    env: env ?? process.env,
    stdio: "inherit",
  });

  if (result.error) {
    throw result.error;
  }

  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

/**
 * Runs frontend, backend, or all workspace test suites, resetting the test
 * database first when backend tests are included.
 * @param testType - Target test scope (`frontend`, `backend`, or `all`)
 * @param args - Optional file paths or `bun test` flags such as `--changed`
 */
export function runTests(
  testType: "backend" | "frontend" | "all",
  args: string[] = [],
): void {
  loadEnvironment();

  if (!TEST_TYPES.includes(testType)) {
    throw new Error(
      `Invalid test type: ${testType}. Must be one of: ${TEST_TYPES.join(", ")}`,
    );
  }

  const root = getRoot();
  const testArgs = buildBunTestArgs(args);
  const backendEnv = {
    ...process.env,
    DATABASE_HOST_URL,
  };

  if (testType !== "frontend") {
    // Reset the test database before running the tests
    execSync("bunx prisma migrate reset --force", {
      cwd: `${root}/packages/database`,
      env: backendEnv,
      stdio: "inherit",
    });
  }

  if (testType === "backend") {
    runBunTest(`${root}/packages/backend`, testArgs, backendEnv);
    return;
  }

  if (testType === "frontend") {
    runBunTest(`${root}/packages/frontend`, testArgs);
    return;
  }

  runBunTest(`${root}/packages/backend`, testArgs, backendEnv);
  runBunTest(`${root}/packages/frontend`, testArgs);
}
