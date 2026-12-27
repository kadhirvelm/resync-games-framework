import { describe, expect, test } from "bun:test";
import {
  DEFAULT_ACTION_KEYBINDS,
  DEFAULT_ACTION_SLOT_ORDER,
  findActionButtonByKeyCode,
  findActionButtonByMouseButton,
  findActionButtonForContent,
  getActionKeyLabelForContent,
  rebindActionButton,
  resetActionSlotOrder,
  resolveHotbarSlotByKeyCode,
  resolveHotbarSlotByMouseButton,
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

  test("resolves button index and key label after swapping slots and rebinding keys", () => {
    // Move slot 2 (default Q) onto button 0 (LMB) and Movement onto button 2 (Q).
    const order = swapActionButtonSlots(
      swapActionButtonSlots(DEFAULT_ACTION_SLOT_ORDER, 0, 2),
      4,
      2,
    );
    expect(findActionButtonForContent(order, 2)).toBe(0);
    expect(getActionKeyLabelForContent(order, DEFAULT_ACTION_KEYBINDS, 2)).toBe(
      "LMB",
    );
    expect(
      getActionKeyLabelForContent(order, DEFAULT_ACTION_KEYBINDS, "movement"),
    ).toBe("Q");
    expect(findActionButtonForContent(order, "movement")).toBe(2);

    // Rebinding button 2 to R updates the label for whatever content lives on button 2.
    const rCheck = validateActionKeyCode("KeyR");
    expect(rCheck.ok).toBe(true);
    if (!rCheck.ok) return;
    const keybinds = rebindActionButton(
      DEFAULT_ACTION_KEYBINDS,
      2,
      rCheck.binding,
    );
    expect(getActionKeyLabelForContent(order, keybinds, "movement")).toBe("R");
  });

  test("resetActionSlotOrder puts slot 0 (Punch) back on LMB while preserving custom keybinds", () => {
    const rCheck = validateActionKeyCode("KeyR");
    expect(rCheck.ok).toBe(true);
    if (!rCheck.ok) return;
    const customKeybinds = rebindActionButton(
      DEFAULT_ACTION_KEYBINDS,
      2,
      rCheck.binding,
    );
    const swappedOrder = swapActionButtonSlots(DEFAULT_ACTION_SLOT_ORDER, 0, 2);
    const reset = resetActionSlotOrder({
      keybinds: customKeybinds,
      slotOrder: swappedOrder,
    });
    expect(reset.slotOrder).toEqual(DEFAULT_ACTION_SLOT_ORDER);
    expect(findActionButtonForContent(reset.slotOrder, 0)).toBe(0);
    expect(
      getActionKeyLabelForContent(reset.slotOrder, reset.keybinds, 0),
    ).toBe("LMB");
    expect(reset.keybinds).toEqual(customKeybinds);
  });

  test("rejects reserved directional and system keys", () => {
    expect(validateActionKeyCode("KeyW").ok).toBe(false);
    expect(validateActionKeyCode("Escape").ok).toBe(false);
    expect(validateActionKeyCode("F2").ok).toBe(false);
    expect(validateActionKeyCode("ShiftLeft").ok).toBe(true);
  });

  test("resolves hotbar slots on press/release across swapped mouse and key bindings", () => {
    expect(
      resolveHotbarSlotByMouseButton(
        DEFAULT_ACTION_SLOT_ORDER,
        DEFAULT_ACTION_KEYBINDS,
        0,
      ),
    ).toBe(0);
    expect(
      resolveHotbarSlotByMouseButton(
        DEFAULT_ACTION_SLOT_ORDER,
        DEFAULT_ACTION_KEYBINDS,
        2,
      ),
    ).toBe(1);
    expect(
      resolveHotbarSlotByKeyCode(
        DEFAULT_ACTION_SLOT_ORDER,
        DEFAULT_ACTION_KEYBINDS,
        "KeyQ",
      ),
    ).toBe(2);
    expect(
      resolveHotbarSlotByKeyCode(
        DEFAULT_ACTION_SLOT_ORDER,
        DEFAULT_ACTION_KEYBINDS,
        "KeyE",
      ),
    ).toBe(3);
    expect(
      resolveHotbarSlotByKeyCode(
        DEFAULT_ACTION_SLOT_ORDER,
        DEFAULT_ACTION_KEYBINDS,
        "Space",
      ),
    ).toBeNull();

    // Swapping slot 0 (Punch) onto button 1 (RMB) must release slot 0 on RMB, not LMB.
    const punchOnRmb = swapActionButtonSlots(DEFAULT_ACTION_SLOT_ORDER, 0, 1);
    expect(
      resolveHotbarSlotByMouseButton(punchOnRmb, DEFAULT_ACTION_KEYBINDS, 2),
    ).toBe(0);
    expect(
      resolveHotbarSlotByMouseButton(punchOnRmb, DEFAULT_ACTION_KEYBINDS, 0),
    ).toBe(1);

    // Swapping slot 0 onto Q and rebinding Q to R must resolve slot 0 on KeyR only.
    const punchOnQ = swapActionButtonSlots(DEFAULT_ACTION_SLOT_ORDER, 0, 2);
    const rCheck = validateActionKeyCode("KeyR");
    expect(rCheck.ok).toBe(true);
    if (!rCheck.ok) return;
    const keybindsWithR = rebindActionButton(
      DEFAULT_ACTION_KEYBINDS,
      2,
      rCheck.binding,
    );
    expect(resolveHotbarSlotByKeyCode(punchOnQ, keybindsWithR, "KeyR")).toBe(0);
    expect(
      resolveHotbarSlotByKeyCode(punchOnQ, keybindsWithR, "KeyQ"),
    ).toBeNull();
    expect(resolveHotbarSlotByMouseButton(punchOnQ, keybindsWithR, 0)).toBe(2);
  });
});
