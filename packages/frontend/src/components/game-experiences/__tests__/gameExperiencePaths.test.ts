import { describe, expect, test } from "bun:test";
import {
  gameExperiencePath,
  isGameExperienceId,
  legacyExperienceRedirectTarget,
} from "../gameExperiencePaths";

describe("game experience paths", () => {
  test("gives each game its own path", () => {
    expect(gameExperiencePath("towers-of-coreborn")).toBe(
      "/towers-of-coreborn",
    );
    expect(gameExperiencePath("descent")).toBe("/descent");
    expect(gameExperiencePath("crossword-crypt")).toBe("/crossword-crypt");
    expect(gameExperiencePath("the-wanderers")).toBe("/the-wanderers");
    expect(isGameExperienceId("assets")).toBe(false);
    expect(isGameExperienceId("three-d-sandbox")).toBe(false);
  });

  test("redirects an old library query onto the game path", () => {
    expect(legacyExperienceRedirectTarget({ experience: "descent" })).toBe(
      "/descent",
    );
    expect(legacyExperienceRedirectTarget({})).toBeNull();
    expect(
      legacyExperienceRedirectTarget({ experience: "missing" }),
    ).toBeNull();
  });
});
