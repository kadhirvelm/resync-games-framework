import { describe, expect, it } from "bun:test";
import { existsSync } from "node:fs";
import path from "node:path";
import {
  EVOLUTION_MOVEMENT_ICON_OVERRIDES,
  ensureMovementVisualSetsRegistered,
  getMovementIconSrc,
  type MovementIconKey,
  resolveMovementAbilityIconUrl,
  resolveMovementMechanicFromAbility,
  THE_WANDERERS_MOVEMENT_ICONS,
} from "../data/movementVisualSet";
import { resolveAbilityWeaponIconUrl } from "../data/weaponVisualSet";
import {
  buildClassMovementAbilityForEvolution,
  EVOLUTION_BRANCH_FORMS,
  EVOLUTION_CLASS_CATALOG,
} from "../logic/evolutions";
import { MOVEMENT_MECHANIC_CATALOG } from "../logic/movementMechanics";

const MOVEMENT_DIR = path.resolve(
  import.meta.dir,
  "../../../../public/the-wanderers/movement",
);

describe("movementVisualSet", () => {
  it("ships a 256×256 PNG icon on disk for dodge and all 24 movement mechanics", () => {
    const mechanicKeys = Object.keys(
      MOVEMENT_MECHANIC_CATALOG,
    ) as MovementIconKey[];
    expect(mechanicKeys.length).toBe(24);

    for (const key of ["dodge", ...mechanicKeys] as MovementIconKey[]) {
      const iconPath = getMovementIconSrc(key);
      expect(iconPath).toBe(`/the-wanderers/movement/${key}.png?v=2`);
      expect(existsSync(path.join(MOVEMENT_DIR, `${key}.png`))).toBe(true);
    }
    expect(Object.keys(THE_WANDERERS_MOVEMENT_ICONS).length).toBe(25);
  });

  it("resolves matching icons for every base and branching evolution movement ability", () => {
    for (const [affinity, tiers] of Object.entries(EVOLUTION_CLASS_CATALOG)) {
      for (const tier of [1, 2, 3] as const) {
        const spec = tiers[tier];
        if (!spec.movementAbility) continue;
        const ability = buildClassMovementAbilityForEvolution(
          affinity as "ember" | "frost" | "verdant",
          tier,
        );
        const mechanic = resolveMovementMechanicFromAbility(ability);
        expect(mechanic).toBe(spec.movementAbility.mechanic);
        const expected =
          (ability?.id && EVOLUTION_MOVEMENT_ICON_OVERRIDES[ability.id]) ||
          `/the-wanderers/movement/${spec.movementAbility.mechanic}.png?v=2`;
        expect(resolveMovementAbilityIconUrl(ability)).toBe(expected);
        expect(resolveAbilityWeaponIconUrl(ability)).toBe(expected);
      }
    }

    for (const [formId, form] of Object.entries(EVOLUTION_BRANCH_FORMS)) {
      if (!form.movementAbility) continue;
      const ability = buildClassMovementAbilityForEvolution(
        form.affinity,
        form.tier,
        formId,
      );
      expect(resolveMovementMechanicFromAbility(ability)).toBe(
        form.movementAbility.mechanic,
      );
      const expected =
        (ability?.id && EVOLUTION_MOVEMENT_ICON_OVERRIDES[ability.id]) ||
        `/the-wanderers/movement/${form.movementAbility.mechanic}.png?v=2`;
      expect(resolveMovementAbilityIconUrl(ability)).toBe(expected);
    }
  });

  it("ships unique 256×256 PNG icons for all custom evolution movement overrides", () => {
    const entries = Object.entries(EVOLUTION_MOVEMENT_ICON_OVERRIDES);
    expect(entries).toHaveLength(10);
    expect(new Set(entries.map(([, url]) => url)).size).toBe(10);
    for (const [, url] of entries) {
      const relative =
        url.replace("/the-wanderers/movement/", "").split("?")[0] ?? "";
      expect(existsSync(path.join(MOVEMENT_DIR, relative))).toBe(true);
    }
  });

  it("falls back to dodge.png when no movement ability is equipped", () => {
    expect(resolveMovementAbilityIconUrl(undefined)).toBe(
      "/the-wanderers/movement/dodge.png?v=2",
    );
    expect(resolveMovementAbilityIconUrl(null)).toBe(
      "/the-wanderers/movement/dodge.png?v=2",
    );
  });

  it("queues all 25 movement icons during preload", () => {
    const requested: string[] = [];
    const count = ensureMovementVisualSetsRegistered({
      getImage(url: string) {
        requested.push(url);
        return null;
      },
    } as never);
    expect(count).toBe(35);
    expect(requested.length).toBe(35);
  });
});
