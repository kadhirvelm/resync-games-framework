import { describe, expect, it } from "bun:test";
import {
  ensureWeaponVisualSetsRegistered,
  getWeaponIconSrc,
  resolveAbilityWeaponIconUrl,
  THE_WANDERERS_WEAPON_VISUALS,
} from "../data/weaponVisualSet";
import {
  createInitialGameplayState,
  DEFAULT_PUNCH_ABILITY,
  requestBasicAttack,
  setEquippedAbilityAtSlot,
} from "../logic/gameplayLoop";
import { castLivePower } from "../logic/livePower";
import { createInitialWandererState } from "../logic/wandererSimulation";
import {
  compileWeaponToAbility,
  type WeaponInstance,
} from "../logic/weaponGems";
import { generateSketchWorld } from "../logic/worldMap";
import { VisualSetMediaCache } from "../views/canvas/visualSetResolver";

describe("weaponVisualSet", () => {
  it("exposes hand-drawn icon paths for all 32 base weapons", () => {
    expect(Object.keys(THE_WANDERERS_WEAPON_VISUALS)).toHaveLength(32);
    expect(getWeaponIconSrc("punch")).toBe(
      "/the-wanderers/weapons/punch/icon.png?v=2",
    );
    expect(getWeaponIconSrc("spear")).toBe(
      "/the-wanderers/weapons/spear/icon.png",
    );
    expect(getWeaponIconSrc("prism-staff")).toBe(
      "/the-wanderers/weapons/prism-staff/icon.png",
    );
    expect(getWeaponIconSrc("katana")).toBe(
      "/the-wanderers/weapons/katana/icon.png",
    );
    expect(getWeaponIconSrc("arc-conduit")).toBe(
      "/the-wanderers/weapons/arc-conduit/icon.png",
    );
    expect(getWeaponIconSrc("skull-cannon")).toBe(
      "/the-wanderers/weapons/skull-cannon/icon.png",
    );
    expect(getWeaponIconSrc(undefined)).toBeUndefined();
  });

  it("queues all 4 sprite parts per registered weapon during preload", () => {
    const requested: string[] = [];
    const cache = new VisualSetMediaCache({
      createImage: () => {
        let src = "";
        return {
          complete: false,
          crossOrigin: null,
          naturalHeight: 0,
          naturalWidth: 0,
          onerror: null,
          onload: null,
          get src() {
            return src;
          },
          set src(value: string) {
            src = value;
            requested.push(value);
          },
        };
      },
    });

    const count = ensureWeaponVisualSetsRegistered(cache);
    const expectedWeapons = Object.keys(THE_WANDERERS_WEAPON_VISUALS).length;
    const expectedOrigin =
      typeof window !== "undefined" &&
      window.location?.origin &&
      window.location.origin !== "null"
        ? window.location.origin
        : "";
    expect(count).toBe(expectedWeapons * 4);
    expect(requested).toContain(
      `${expectedOrigin}/the-wanderers/weapons/punch/attack.png?v=2`,
    );
    expect(requested).toContain(
      `${expectedOrigin}/the-wanderers/weapons/spear/effect.png`,
    );
  });

  it("keeps a full-charge punch directional instead of turning into a whirlwind nova", () => {
    const start = {
      ...createInitialGameplayState(),
      meleeModifiers: [
        {
          kind: "charge" as const,
          whirlwindAtFull: false,
        },
      ],
    };
    const res = requestBasicAttack(
      start,
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      (p) => p,
      undefined,
      1,
    );
    const hasNova = res.gameplay.activeEffects.some((e) => e.kind === "nova");
    const punchSlash = res.gameplay.activeEffects.find(
      (e) => e.kind === "slash" && e.weaponKind === "punch",
    );
    expect(hasNova).toBe(false);
    expect(punchSlash).toBeDefined();
    expect(punchSlash?.variant).toBe("finisher");
  });

  it("keeps a full-charge spear thrust directional when Charge Strike gem is socketed", () => {
    const start = createInitialGameplayState();
    const spear: WeaponInstance = {
      baseId: "melee:spear",
      color: "#14b8a6",
      equippedSlot: 0,
      family: "melee",
      instanceId: "spear-charge-test",
      name: "Spear",
      sockets: [
        {
          gemId: "gem:melee-preset:chargeStrike",
          instanceId: "gem-charge-1",
        },
        null,
        null,
      ],
      weaponKey: "spear",
    };
    const compiledSpear = compileWeaponToAbility(spear);
    const equipped = setEquippedAbilityAtSlot(start, 0, compiledSpear);

    const cast = castLivePower(
      equipped,
      createInitialWandererState(),
      0,
      { x: 1, y: 0 },
      generateSketchWorld(),
      { chargeRatio: 1 },
    );
    const hasNova = cast.gameplay.activeEffects.some((e) => e.kind === "nova");
    const spearSlash = cast.gameplay.activeEffects.find(
      (e) => e.kind === "slash" && e.weaponKind === "spear",
    );
    expect(hasNova).toBe(false);
    expect(spearSlash).toBeDefined();
    expect(spearSlash?.variant).toBe("finisher");
  });

  it("resolves weapon icons for compiled spear, recipe-only spear, melee-cast modifiers, and default punch", () => {
    const spear: WeaponInstance = {
      baseId: "melee:spear",
      color: "#14b8a6",
      equippedSlot: 2,
      family: "melee",
      instanceId: "spear-1",
      name: "Spear",
      sockets: [null, null, null],
      weaponKey: "spear",
    };
    const compiledSpear = compileWeaponToAbility(spear);
    expect(compiledSpear.iconUrl).toBe("/the-wanderers/weapons/spear/icon.png");
    expect(resolveAbilityWeaponIconUrl(compiledSpear)).toBe(
      "/the-wanderers/weapons/spear/icon.png",
    );
    expect(
      resolveAbilityWeaponIconUrl({ ...compiledSpear, iconUrl: undefined }),
    ).toBe("/the-wanderers/weapons/spear/icon.png");
    expect(
      resolveAbilityWeaponIconUrl({
        effect: {
          kind: "melee-cast",
          modifiers: [{ kind: "weapon", weaponKind: "spear" }],
        },
        id: "custom-spear-cast",
      }),
    ).toBe("/the-wanderers/weapons/spear/icon.png");
    expect(resolveAbilityWeaponIconUrl(DEFAULT_PUNCH_ABILITY)).toBe(
      "/the-wanderers/weapons/punch/icon.png?v=2",
    );

    const prismStaff: WeaponInstance = {
      baseId: "beam:prism-staff",
      color: "#a855f7",
      equippedSlot: 3,
      family: "beam",
      instanceId: "prism-1",
      name: "Prism Staff",
      sockets: [null, null, null],
      weaponKey: "prism-staff",
    };
    const compiledBeam = compileWeaponToAbility(prismStaff);
    expect(compiledBeam.iconUrl).toBe(
      "/the-wanderers/weapons/prism-staff/icon.png",
    );
    expect(
      resolveAbilityWeaponIconUrl({ ...compiledBeam, iconUrl: undefined }),
    ).toBe("/the-wanderers/weapons/prism-staff/icon.png");
  });
});
