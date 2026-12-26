import type { HotbarSlotIndex } from "./gameplayTypes";

/** Index of one of the 5 physical action buttons (`0..4`: default LMB, RMB, Q, E, Space). */
export type ActionButtonIndex = 0 | 1 | 2 | 3 | 4;

/** Ordered tuple of all 5 physical action button indices. */
export const ACTION_BUTTON_INDICES: readonly ActionButtonIndex[] = [
  0, 1, 2, 3, 4,
] as const;

/** Human-readable slot titles shown in Keyboard settings. */
export const ACTION_BUTTON_NAMES: Readonly<Record<ActionButtonIndex, string>> =
  {
    0: "Action 1",
    1: "Action 2",
    2: "Action 3",
    3: "Action 4",
    4: "Action 5",
  };

/** Content assigned to one of the 5 action buttons: a hotbar slot (`0..3`) or `"movement"`. */
export type ActionSlotContent = HotbarSlotIndex | "movement";

/** Permutation mapping each physical button (`0..4`) to its assigned content. */
export type ActionSlotOrder = readonly [
  ActionSlotContent,
  ActionSlotContent,
  ActionSlotContent,
  ActionSlotContent,
  ActionSlotContent,
];

/** Physical input bound to one of the 5 action buttons. */
export type ActionInputBinding =
  | { code: string; kind: "key"; label: string }
  | { button: 0 | 2; kind: "mouse"; label: "LMB" | "RMB" };

/** Five-tuple of input bindings for buttons `0..4`. */
export type ActionKeybindTuple = readonly [
  ActionInputBinding,
  ActionInputBinding,
  ActionInputBinding,
  ActionInputBinding,
  ActionInputBinding,
];

/** Complete persisted 5-button layout + keybind configuration. */
export interface ActionBindingsConfig {
  keybinds: ActionKeybindTuple;
  slotOrder: ActionSlotOrder;
}

/** Default 5-button keybinds (`LMB`, `RMB`, `Q`, `E`, `Space`). */
export const DEFAULT_ACTION_KEYBINDS: ActionKeybindTuple = [
  { button: 0, kind: "mouse", label: "LMB" },
  { button: 2, kind: "mouse", label: "RMB" },
  { code: "KeyQ", kind: "key", label: "Q" },
  { code: "KeyE", kind: "key", label: "E" },
  { code: "Space", kind: "key", label: "Space" },
];

/** Default slot assignment (`0 -> LMB`, `1 -> RMB`, `2 -> Q`, `3 -> E`, `movement -> Space`). */
export const DEFAULT_ACTION_SLOT_ORDER: ActionSlotOrder = [
  0,
  1,
  2,
  3,
  "movement",
];

/** Default combined action bindings config. */
export const DEFAULT_ACTION_BINDINGS: ActionBindingsConfig = {
  keybinds: DEFAULT_ACTION_KEYBINDS,
  slotOrder: DEFAULT_ACTION_SLOT_ORDER,
};

/** localStorage key persisting action keybinds & 5-slot arrangement. */
export const ACTION_BINDINGS_STORAGE_KEY = "the-wanderers:action-bindings-v1";

/** Hard-reserved keys that cannot be rebound (directional movement & system/menu keys). */
const RESERVED_KEYBOARD_CODES = new Set([
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
  "ArrowUp",
  "Backquote",
  "Backspace",
  "Delete",
  "Enter",
  "Escape",
  "F1",
  "F2",
  "F3",
  "F4",
  "F5",
  "F6",
  "F7",
  "F8",
  "F9",
  "F10",
  "F11",
  "F12",
  "KeyA",
  "KeyD",
  "KeyS",
  "KeyW",
  "MetaLeft",
  "MetaRight",
  "Tab",
]);

/**
 * Formats a browser `KeyboardEvent.code` into a compact keycap label.
 * @param code - Raw `KeyboardEvent.code`
 * @returns Human-readable short keycap label
 */
export function formatActionKeyLabel(code: string): string {
  if (code === "Space") return "Space";
  if (code === "ShiftLeft" || code === "ShiftRight") return "Shift";
  if (code === "ControlLeft" || code === "ControlRight") return "Ctrl";
  if (code === "AltLeft" || code === "AltRight") return "Alt";
  if (code === "CapsLock") return "Caps";
  if (code.startsWith("Key") && code.length === 4) return code.slice(3);
  if (code.startsWith("Digit") && code.length === 6) return code.slice(5);
  return code.slice(0, 6);
}

/**
 * Validates whether a `KeyboardEvent.code` is allowed for an action button.
 * @param code - Candidate `KeyboardEvent.code`
 * @returns Validated binding or user-facing rejection reason
 */
export function validateActionKeyCode(
  code: string,
): { binding: ActionInputBinding; ok: true } | { ok: false; reason: string } {
  const trimmed = code.trim();
  if (!trimmed) {
    return { ok: false, reason: "Press a valid key or mouse button." };
  }
  if (RESERVED_KEYBOARD_CODES.has(trimmed)) {
    return {
      ok: false,
      reason: `${formatActionKeyLabel(trimmed)} is reserved for movement or menus.`,
    };
  }
  return {
    binding: {
      code: trimmed,
      kind: "key",
      label: formatActionKeyLabel(trimmed),
    },
    ok: true,
  };
}

/**
 * Checks whether two `ActionInputBinding` values represent the same physical input.
 */
export function isSameActionInput(
  a: ActionInputBinding,
  b: ActionInputBinding,
): boolean {
  if (a.kind !== b.kind) return false;
  if (a.kind === "mouse" && b.kind === "mouse") return a.button === b.button;
  if (a.kind === "key" && b.kind === "key") return a.code === b.code;
  return false;
}

/**
 * Rebinds one of the 5 action buttons to `nextBinding`. If another button
 * already uses `nextBinding`, swaps their bindings so all 5 stay unique.
 * @param keybinds - Current 5-button keybind tuple
 * @param buttonIndex - Target button (`0..4`) to rebind
 * @param nextBinding - New keyboard or mouse binding
 * @returns Updated 5-button keybind tuple
 */
export function rebindActionButton(
  keybinds: ActionKeybindTuple,
  buttonIndex: ActionButtonIndex,
  nextBinding: ActionInputBinding,
): ActionKeybindTuple {
  const next = [...keybinds] as [
    ActionInputBinding,
    ActionInputBinding,
    ActionInputBinding,
    ActionInputBinding,
    ActionInputBinding,
  ];
  const existingIdx = next.findIndex(
    (entry, idx) =>
      idx !== buttonIndex && isSameActionInput(entry, nextBinding),
  );
  if (existingIdx !== -1) {
    next[existingIdx] = next[buttonIndex];
  }
  next[buttonIndex] = nextBinding;
  return next;
}

/**
 * Swaps the assigned content (`0 | 1 | 2 | 3 | "movement"`) between two of the
 * 5 physical action buttons so Movement, Class, and Weapons can live on any key.
 * @param order - Current 5-slot content permutation
 * @param fromButton - Source button index (`0..4`)
 * @param toButton - Destination button index (`0..4`)
 * @returns Updated 5-slot content permutation
 */
export function swapActionButtonSlots(
  order: ActionSlotOrder,
  fromButton: ActionButtonIndex,
  toButton: ActionButtonIndex,
): ActionSlotOrder {
  if (fromButton === toButton) return order;
  const next = [...order] as [
    ActionSlotContent,
    ActionSlotContent,
    ActionSlotContent,
    ActionSlotContent,
    ActionSlotContent,
  ];
  const tmp = next[fromButton];
  next[fromButton] = next[toButton];
  next[toButton] = tmp;
  return next;
}

/**
 * Resets the 5-slot attack arrangement back to the default layout
 * (`slot 0 -> button 0 / LMB`, `1 -> RMB`, `2 -> Q`, `3 -> E`, `movement -> Space`)
 * while preserving the player's custom keybinds.
 * @param config - Current action bindings config
 * @returns Updated config with `DEFAULT_ACTION_SLOT_ORDER`
 */
export function resetActionSlotOrder(
  config: ActionBindingsConfig,
): ActionBindingsConfig {
  return {
    ...config,
    slotOrder: DEFAULT_ACTION_SLOT_ORDER,
  };
}

/**
 * Finds which physical action button (`0..4`) currently holds `content`.
 * @param slotOrder - Active 5-slot content permutation
 * @param content - Hotbar slot (`0..3`) or `"movement"`
 * @returns Matching button index (defaults to `4` for `"movement"` or `content` if not found)
 */
export function findActionButtonForContent(
  slotOrder: ActionSlotOrder,
  content: ActionSlotContent,
): ActionButtonIndex {
  for (const idx of ACTION_BUTTON_INDICES) {
    if (slotOrder[idx] === content) return idx;
  }
  return content === "movement" ? 4 : content;
}

/**
 * Resolves the active keycap label (e.g. `"LMB"`, `"Q"`, `"Space"`, or a rebound key)
 * for a logical hotbar slot (`0..3`) or `"movement"`.
 * @param slotOrder - Active 5-slot content permutation
 * @param keybinds - Active 5-button keybinds
 * @param content - Hotbar slot (`0..3`) or `"movement"`
 * @returns Current displayed keycap label for that content
 */
export function getActionKeyLabelForContent(
  slotOrder: ActionSlotOrder,
  keybinds: ActionKeybindTuple,
  content: ActionSlotContent,
): string {
  const buttonIndex = findActionButtonForContent(slotOrder, content);
  return keybinds[buttonIndex].label;
}

/**
 * Finds which physical button (`0..4`) is bound to a given `KeyboardEvent.code`.
 * @param keybinds - Active 5-button keybinds
 * @param code - `KeyboardEvent.code`
 * @returns Matching button index or `null`
 */
export function findActionButtonByKeyCode(
  keybinds: ActionKeybindTuple,
  code: string,
): ActionButtonIndex | null {
  for (const idx of ACTION_BUTTON_INDICES) {
    const bind = keybinds[idx];
    if (bind.kind === "key" && bind.code === code) return idx;
  }
  return null;
}

/**
 * Finds which physical button (`0..4`) is bound to a given mouse button (`0` or `2`).
 * @param keybinds - Active 5-button keybinds
 * @param mouseButton - `MouseEvent.button` (`0` = LMB, `2` = RMB)
 * @returns Matching button index or `null`
 */
export function findActionButtonByMouseButton(
  keybinds: ActionKeybindTuple,
  mouseButton: number,
): ActionButtonIndex | null {
  if (mouseButton !== 0 && mouseButton !== 2) return null;
  for (const idx of ACTION_BUTTON_INDICES) {
    const bind = keybinds[idx];
    if (bind.kind === "mouse" && bind.button === mouseButton) return idx;
  }
  return null;
}

/**
 * Resolves the hotbar slot (`0..3`) currently assigned to a keyboard code,
 * respecting custom keybinds and slot order.
 * @param slotOrder - Active 5-slot content permutation
 * @param keybinds - Active 5-button keybinds
 * @param code - `KeyboardEvent.code`
 * @returns Assigned hotbar slot index, or `null` if unbound or assigned to `"movement"`
 */
export function resolveHotbarSlotByKeyCode(
  slotOrder: ActionSlotOrder,
  keybinds: ActionKeybindTuple,
  code: string,
): HotbarSlotIndex | null {
  const buttonIndex = findActionButtonByKeyCode(keybinds, code);
  if (buttonIndex === null) return null;
  const content = slotOrder[buttonIndex];
  return content === "movement" ? null : content;
}

/**
 * Resolves the hotbar slot (`0..3`) currently assigned to a mouse button
 * (`0` = LMB, `2` = RMB), respecting custom keybinds and slot order.
 * @param slotOrder - Active 5-slot content permutation
 * @param keybinds - Active 5-button keybinds
 * @param mouseButton - `MouseEvent.button` (`0` = LMB, `2` = RMB)
 * @returns Assigned hotbar slot index, or `null` if unbound or assigned to `"movement"`
 */
export function resolveHotbarSlotByMouseButton(
  slotOrder: ActionSlotOrder,
  keybinds: ActionKeybindTuple,
  mouseButton: number,
): HotbarSlotIndex | null {
  const buttonIndex = findActionButtonByMouseButton(keybinds, mouseButton);
  if (buttonIndex === null) return null;
  const content = slotOrder[buttonIndex];
  return content === "movement" ? null : content;
}

/**
 * Loads persisted 5-button keybinds & slot order from `localStorage`.
 * @returns Validated `ActionBindingsConfig`
 */
export function loadActionBindings(): ActionBindingsConfig {
  if (typeof window === "undefined") return DEFAULT_ACTION_BINDINGS;
  try {
    const raw = window.localStorage.getItem(ACTION_BINDINGS_STORAGE_KEY);
    if (!raw) return DEFAULT_ACTION_BINDINGS;
    const parsed = JSON.parse(raw) as {
      keybinds?: unknown;
      slotOrder?: unknown;
    };
    let keybinds = DEFAULT_ACTION_KEYBINDS;
    if (Array.isArray(parsed.keybinds) && parsed.keybinds.length === 5) {
      const valid: ActionInputBinding[] = [];
      for (const entry of parsed.keybinds) {
        if (
          entry &&
          typeof entry === "object" &&
          (entry as { kind?: unknown }).kind === "mouse" &&
          ((entry as { button?: unknown }).button === 0 ||
            (entry as { button?: unknown }).button === 2)
        ) {
          const btn = (entry as { button: 0 | 2 }).button;
          valid.push({
            button: btn,
            kind: "mouse",
            label: btn === 0 ? "LMB" : "RMB",
          });
        } else if (
          entry &&
          typeof entry === "object" &&
          (entry as { kind?: unknown }).kind === "key" &&
          typeof (entry as { code?: unknown }).code === "string"
        ) {
          const check = validateActionKeyCode((entry as { code: string }).code);
          if (check.ok) valid.push(check.binding);
        }
      }
      if (valid.length === 5) {
        keybinds = valid as unknown as ActionKeybindTuple;
      }
    }

    let slotOrder = DEFAULT_ACTION_SLOT_ORDER;
    if (Array.isArray(parsed.slotOrder) && parsed.slotOrder.length === 5) {
      const allowed = new Set<ActionSlotContent>([0, 1, 2, 3, "movement"]);
      const seen = new Set<ActionSlotContent>();
      for (const item of parsed.slotOrder) {
        if (allowed.has(item as ActionSlotContent)) {
          seen.add(item as ActionSlotContent);
        }
      }
      if (seen.size === 5) {
        slotOrder = parsed.slotOrder as unknown as ActionSlotOrder;
      }
    }

    return { keybinds, slotOrder };
  } catch {
    return DEFAULT_ACTION_BINDINGS;
  }
}

/**
 * Persists 5-button keybinds & slot order to `localStorage`.
 * @param config - Updated action bindings config
 */
export function saveActionBindings(config: ActionBindingsConfig): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      ACTION_BINDINGS_STORAGE_KEY,
      JSON.stringify(config),
    );
  } catch {
    // Ignore storage quota or private-mode errors.
  }
}
