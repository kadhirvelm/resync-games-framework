import { describe, expect, it } from "bun:test";
import { buildBunTestArgs, hasChangedFlag } from "../runTests";

describe("runTests argument helpers", () => {
  it("detects --changed with or without an explicit git ref", () => {
    expect(hasChangedFlag([])).toBe(false);
    expect(hasChangedFlag(["--only-failures"])).toBe(false);
    expect(hasChangedFlag(["--changed"])).toBe(true);
    expect(hasChangedFlag(["--changed=origin/main"])).toBe(true);
  });

  it("appends --pass-with-no-tests automatically when --changed is passed", () => {
    expect(buildBunTestArgs(["--changed"])).toEqual([
      "--changed",
      "--pass-with-no-tests",
    ]);
    expect(buildBunTestArgs(["--changed=origin/main"])).toEqual([
      "--changed=origin/main",
      "--pass-with-no-tests",
    ]);
    expect(buildBunTestArgs(["--changed", "--pass-with-no-tests"])).toEqual([
      "--changed",
      "--pass-with-no-tests",
    ]);
    expect(buildBunTestArgs(["src/foo.test.ts"])).toEqual(["src/foo.test.ts"]);
  });
});
