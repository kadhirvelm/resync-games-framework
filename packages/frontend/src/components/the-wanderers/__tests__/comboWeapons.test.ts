import { describe, expect, test } from "bun:test";
import {
  createDefaultComboWeaponConfig,
  decodeComboSteps,
  encodeComboSteps,
  pickRandomComboWeapon,
  resolveComboSteps,
} from "../logic/comboWeapons";
import {
  createSeededRng,
  draftToPowerRecipe,
  powerRecipeToDraft,
} from "../logic/powerLab";
import {
  ArenaScenarioDriver,
  createDefaultArenaOptions,
} from "../logic/powerLab/arena";
import {
  buildCustomAbilityFromDraft,
  buildSandboxSearchIndex,
  createDefaultSandboxDraft,
  searchSandboxEntries,
} from "../logic/sandboxBuilder";

describe("comboWeapons · Chaos & Custom Weapon Chains", () => {
  test("pickRandomComboWeapon avoids back-to-back repeats and honors pool filters", () => {
    const rng = createSeededRng(77);
    const meleePick = pickRandomComboWeapon(rng, "melee", "melee:whip");
    expect(meleePick.domain).toBe("melee");
    expect(meleePick.weaponKind).not.toBe("whip");

    const rangedPick = pickRandomComboWeapon(rng, "ranged", "ranged:bow");
    expect(rangedPick.domain).toBe("ranged");
    expect(rangedPick.weaponKind).not.toBe("bow");
  });

  test("resolveComboSteps handles chaos mode (no back-to-back dupes) and explicit chain mode", () => {
    const chaos = {
      ...createDefaultComboWeaponConfig(),
      mode: "chaos" as const,
      pool: "all" as const,
      stepCount: 4,
      stepDelaySeconds: 0.16,
    };
    const rolled = resolveComboSteps(chaos, createSeededRng(123));
    expect(rolled).toHaveLength(4);
    for (let i = 1; i < rolled.length; i += 1) {
      const prev = rolled[i - 1];
      const curr = rolled[i];
      expect(`${curr?.domain}:${curr?.weaponKind}`).not.toBe(
        `${prev?.domain}:${prev?.weaponKind}`,
      );
    }

    const chain = {
      ...createDefaultComboWeaponConfig(),
      mode: "chain" as const,
      movementOverlay: "whip" as const,
      stepDelaySeconds: 0.18,
      steps: [
        { kind: "melee" as const, weapon: "whip" as const },
        { kind: "ranged" as const, weapon: "throwing-cards" as const },
      ],
    };
    const resolvedChain = resolveComboSteps(chain, createSeededRng(1));
    expect(resolvedChain).toHaveLength(2);
    expect(resolvedChain[0]?.domain).toBe("melee");
    expect(resolvedChain[0]?.weaponKind).toBe("whip");
    expect(resolvedChain[1]?.domain).toBe("ranged");
    expect(resolvedChain[1]?.weaponKind).toBe("throwing-cards");
    expect(resolvedChain[1]?.movementWeapon).toBe("whip");
    expect(resolvedChain[1]?.delaySeconds).toBeCloseTo(0.18, 4);
  });

  test("round-trips combo weapon config through encode/decode, PowerRecipe, and search index", () => {
    const steps = [
      { kind: "melee" as const, weapon: "scythe" as const },
      { kind: "ranged" as const, weapon: "throwing-cards" as const },
      { kind: "random" as const, pool: "ranged" as const },
    ];
    expect(decodeComboSteps(encodeComboSteps(steps))).toEqual(steps);

    const base = createDefaultSandboxDraft();
    const draft = {
      ...base,
      abilityFamily: "combo-weapon" as const,
      comboWeapon: {
        mode: "chain" as const,
        movementOverlay: "whip" as const,
        pool: "all" as const,
        stepCount: 3,
        stepDelaySeconds: 0.22,
        steps,
      },
    };
    const recipe = draftToPowerRecipe(draft, "combo-rt");
    expect(recipe.tags).toContain("combo-weapon");
    const restored = powerRecipeToDraft(recipe, base);
    expect(restored.abilityFamily).toBe("combo-weapon");
    expect(restored.comboWeapon).toEqual(draft.comboWeapon);

    const ability = buildCustomAbilityFromDraft(draft, "combo-slot");
    expect(ability.powerRecipe?.tags).toContain("combo-weapon");

    const index = buildSandboxSearchIndex();
    expect(
      searchSandboxEntries(index, "chaos").some(
        (e) => e.family === "combo-weapon",
      ),
    ).toBe(true);
  });

  test("Arena executes Whip + Throwing Cards chain with paired movement and staggered projectiles", () => {
    const base = createDefaultSandboxDraft();
    const recipe = draftToPowerRecipe(
      {
        ...base,
        abilityFamily: "combo-weapon",
        comboWeapon: {
          mode: "chain",
          movementOverlay: "whip",
          pool: "all",
          stepCount: 2,
          stepDelaySeconds: 0.15,
          steps: [
            { kind: "melee", weapon: "whip" },
            { kind: "ranged", weapon: "throwing-cards" },
          ],
        },
      },
      "whip-cards",
    );

    const driver = new ArenaScenarioDriver(
      createDefaultArenaOptions("cluster", {
        distanceUnits: 2.3,
        repeatCastRecipe: recipe,
        seed: 42,
        targetCount: 3,
        targetSpacingUnits: 0.85,
      }),
    );
    driver.repeatCast(recipe);
    // Right after step 0: Whip cast fired and Throwing Cards step is queued
    const afterCast = driver.getFrameView();
    expect(
      afterCast.domainEvents.some(
        (e) => e.kind === "ability-cast" && e.tags.includes("melee:whip"),
      ),
    ).toBe(true);
    expect(afterCast.runtime.pendingComboSteps).toHaveLength(1);

    // Advance past 0.15s delay so Throwing Cards spawn and hit targets
    driver.stepMany(20);
    const events = driver.getAllRecordedEvents();
    expect(
      events.some(
        (e) =>
          e.kind === "projectile-spawned" &&
          e.tags.includes("ranged-weapon:throwing-cards"),
      ),
    ).toBe(true);
    expect(
      events.some(
        (e) => e.kind === "ability-cast" && e.tags.includes("combo-move:whip"),
      ),
    ).toBe(true);
  });

  test("Arena Chaos mode rolls staggered multi-weapon series that vary by seed", () => {
    const base = createDefaultSandboxDraft();
    const recipe = draftToPowerRecipe(
      {
        ...base,
        abilityFamily: "combo-weapon",
        comboWeapon: {
          ...createDefaultComboWeaponConfig(),
          mode: "chaos",
          pool: "all",
          stepCount: 4,
          stepDelaySeconds: 0.12,
        },
      },
      "chaos-4",
    );

    const runWithSeed = (seed: number) => {
      const driver = new ArenaScenarioDriver(
        createDefaultArenaOptions("single-dummy", {
          distanceUnits: 2.0,
          repeatCastRecipe: recipe,
          seed,
        }),
      );
      driver.repeatCast(recipe);
      driver.stepMany(25);
      return driver
        .getAllRecordedEvents()
        .filter(
          (e) =>
            e.kind === "ability-cast" &&
            e.tags.some((t) => t.startsWith("combo-step:")),
        )
        .map((e) =>
          e.tags.find((t) => t.startsWith("melee:") || t.startsWith("ranged:")),
        );
    };

    const runA = runWithSeed(10);
    const runB = runWithSeed(99);
    expect(runA).toHaveLength(4);
    expect(runB).toHaveLength(4);
    expect(runA).not.toEqual(runB);
  });
});

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ComboWeaponControls } from "../views/ComboWeaponControls";

test("combo controls show the actual arena roll and only offer rerolls for random steps", () => {
  const draft = createDefaultSandboxDraft();
  draft.abilityFamily = "combo-weapon";
  for (const mode of ["chaos", "chain"] as const) {
    const combo = {
      ...draft.comboWeapon,
      mode,
      steps: draft.comboWeapon.steps.slice(0, 2),
    };
    const driver = new ArenaScenarioDriver(createDefaultArenaOptions());
    const frame = driver.repeatCast(
      draftToPowerRecipe({ ...draft, comboWeapon: combo }),
    );
    const preview = frame.gameplay.floatingTexts.find((t) =>
      t.id.startsWith("ft-combo-"),
    )?.text;
    if (!preview) throw Error("No combo preview");
    const html = renderToStaticMarkup(
      createElement(ComboWeaponControls, {
        combo,
        onChange: () => {},
        onRoll: () => {},
        preview,
      }),
    );
    expect(html).toContain(preview);
    expect(html.includes("Reroll preview")).toBe(mode === "chaos");
    expect(html.includes("Combo step 1 weapon")).toBe(mode === "chain");
  }
});

test("zero delay fires Whip and Throwing Cards together with one shared step in either order", () => {
  const draft = createDefaultSandboxDraft();
  draft.abilityFamily = "combo-weapon";
  const pair = draft.comboWeapon.steps.slice(0, 2);
  for (const steps of [pair, [...pair].reverse()]) {
    for (const movementOverlay of ["whip", "per-step", "none"] as const) {
      draft.comboWeapon = {
        ...draft.comboWeapon,
        mode: "chain",
        movementOverlay,
        stepDelaySeconds: 0,
        steps,
      };
      const recipe = draftToPowerRecipe(draft);
      expect(
        powerRecipeToDraft(recipe, createDefaultSandboxDraft()).comboWeapon
          .stepDelaySeconds,
      ).toBe(0);
      const driver = new ArenaScenarioDriver(
        createDefaultArenaOptions("single-dummy", { distanceUnits: 2.5 }),
      );
      const frame = driver.repeatCast(recipe);
      const attacks = frame.domainEvents.filter((e) =>
        e.tags.some((t) => t.startsWith("combo-step:")),
      );
      expect(attacks).toHaveLength(2);
      expect(attacks[0]?.tick).toBe(attacks[1]?.tick);
      expect(attacks[0]?.origin).toEqual(attacks[1]?.origin);
      expect(frame.wanderer.position.x).toBeCloseTo(
        movementOverlay === "none" ? 0 : 0.08,
      );
      expect(frame.runtime.pendingComboSteps).toHaveLength(0);
      expect(
        frame.gameplay.activeEffects.filter((e) => e.weaponKind === "whip"),
      ).toHaveLength(1);
      expect(
        frame.gameplay.playerProjectiles.filter(
          (p) => p.weaponKind === "throwing-cards",
        ),
      ).toHaveLength(3);
      expect(
        frame.gameplay.floatingTexts.some((t) => t.text.includes(" + ")),
      ).toBe(true);
    }
  }
});
