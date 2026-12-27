import { describe, expect, test } from "bun:test";
import { ASSET_CLASSES } from "../assetClassRegistry";
import { DESCENT_THREE_D_ASSET_CLASSES } from "../threeDAssetClasses";

describe("3D asset workshop tabs", () => {
  test("registers Descent 3D model tabs under Descent", () => {
    expect(
      DESCENT_THREE_D_ASSET_CLASSES.map((assetClass) => assetClass.id),
    ).toEqual([
      "descent:three-d-characters",
      "descent:three-d-props",
      "descent:three-d-environments",
    ]);
    expect(
      ASSET_CLASSES.filter(
        (assetClass) =>
          assetClass.medium === "3d" && assetClass.gameId === "descent",
      ).map((assetClass) => assetClass.tabLabel),
    ).toEqual(["3D characters", "3D props", "3D environments"]);
  });

  test("keeps every 3D tab inside one readable sidebar category", () => {
    expect(
      new Set(
        DESCENT_THREE_D_ASSET_CLASSES.map((assetClass) => assetClass.category),
      ),
    ).toEqual(new Set(["Models"]));
  });
});
