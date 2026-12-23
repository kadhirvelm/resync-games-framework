import { describe, expect, test } from "bun:test";
import {
  DEFAULT_ACTION_KEYBINDS,
  DEFAULT_ACTION_SLOT_ORDER,
  findActionButtonByKeyCode,
  findActionButtonByMouseButton,
  rebindActionButton,
  swapActionButtonSlots,
  validateActionKeyCode,
} from "../logic/actionBindings";

describe("actionBindings", () => {
  test("swaps Movement onto Q or E and puts the displaced weapon slot onto Space", () => {
    const movedToQ = swapActionButtonSlots(DEFAULT_ACTION_SLOT_ORDER, 4, 2);
    expect(movedToQ).toEqual([0, 1, "movement", 3, 2]);

    const movedToE = swapActionButtonSlots(DEFAULT_ACTION_SLOT_ORDER, 4, 3);
    expect(movedToE).toEqual([0, 1, 2, "movement", 3]);
  });

  test("rebinds any of the 5 action buttons and swaps duplicates cleanly", () => {
    const rCheck = validateActionKeyCode("KeyR");
    expect(rCheck.ok).toBe(true);
    if (!rCheck.ok) return;

    const withR = rebindActionButton(
      DEFAULT_ACTION_KEYBINDS,
      4,
      rCheck.binding,
    );
    expect(findActionButtonByKeyCode(withR, "KeyR")).toBe(4);
    expect(findActionButtonByKeyCode(withR, "Space")).toBeNull();

    // Binding Button 4 to Q swaps Q and R so all 5 stay unique.
    const qCheck = validateActionKeyCode("KeyQ");
    expect(qCheck.ok).toBe(true);
    if (!qCheck.ok) return;
    const swapped = rebindActionButton(withR, 4, qCheck.binding);
    expect(findActionButtonByKeyCode(swapped, "KeyQ")).toBe(4);
    expect(findActionButtonByKeyCode(swapped, "KeyR")).toBe(2);
    expect(findActionButtonByMouseButton(swapped, 0)).toBe(0);
    expect(findActionButtonByMouseButton(swapped, 2)).toBe(1);
  });

  test("rejects reserved directional and system keys", () => {
    expect(validateActionKeyCode("KeyW").ok).toBe(false);
    expect(validateActionKeyCode("Escape").ok).toBe(false);
    expect(validateActionKeyCode("F2").ok).toBe(false);
    expect(validateActionKeyCode("ShiftLeft").ok).toBe(true);
  });
});
