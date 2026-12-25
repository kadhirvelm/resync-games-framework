import { describe, expect, it } from "bun:test";
import { MOVEMENT_WEAPON_TARGET_ID } from "../logic/weaponGems";
import {
  canDropGemOnSocket,
  encodeButtonDragPayload,
  encodeGemDragPayload,
  isDragLeavingCurrentTarget,
  parseButtonDragPayload,
  parseGemDragPayload,
} from "../views/weaponForgeDrag";

describe("weaponForgeDrag", () => {
  it("round-trips gem drag payloads including weapon IDs containing colons", () => {
    const encoded = encodeGemDragPayload("wpn:spear:1", 2);
    expect(encoded).toBe("gem:wpn:spear:1:2");
    expect(parseGemDragPayload(encoded)).toEqual({
      socketIndex: 2,
      weaponId: "wpn:spear:1",
    });
    expect(parseGemDragPayload("gem:wpn-1:3")).toBeNull();
    expect(parseGemDragPayload("slot:1")).toBeNull();
    expect(parseGemDragPayload("")).toBeNull();
  });

  it("round-trips hotbar action button payloads and accepts legacy numeric strings", () => {
    expect(parseButtonDragPayload(encodeButtonDragPayload(0))).toBe(0);
    expect(parseButtonDragPayload(encodeButtonDragPayload(4))).toBe(4);
    expect(parseButtonDragPayload("2")).toBe(2);
    expect(parseButtonDragPayload("5")).toBeNull();
    expect(parseButtonDragPayload("gem:wpn-1:0")).toBeNull();
    expect(parseButtonDragPayload("")).toBeNull();
  });

  it("allows same-weapon and cross-weapon gem drops while isolating movement sockets", () => {
    expect(
      canDropGemOnSocket(
        { socketIndex: 0, weaponId: "wpn-a" },
        "wpn-a",
        0,
        MOVEMENT_WEAPON_TARGET_ID,
      ),
    ).toBe(false);
    expect(
      canDropGemOnSocket(
        { socketIndex: 0, weaponId: "wpn-a" },
        "wpn-a",
        1,
        MOVEMENT_WEAPON_TARGET_ID,
      ),
    ).toBe(true);
    expect(
      canDropGemOnSocket(
        { socketIndex: 0, weaponId: "wpn-a" },
        "wpn-b",
        2,
        MOVEMENT_WEAPON_TARGET_ID,
      ),
    ).toBe(true);
    expect(
      canDropGemOnSocket(
        { socketIndex: 0, weaponId: "wpn-a" },
        MOVEMENT_WEAPON_TARGET_ID,
        0,
        MOVEMENT_WEAPON_TARGET_ID,
      ),
    ).toBe(false);
    expect(
      canDropGemOnSocket(
        { socketIndex: 0, weaponId: MOVEMENT_WEAPON_TARGET_ID },
        "wpn-a",
        0,
        MOVEMENT_WEAPON_TARGET_ID,
      ),
    ).toBe(false);
    expect(
      canDropGemOnSocket(
        { socketIndex: 0, weaponId: MOVEMENT_WEAPON_TARGET_ID },
        MOVEMENT_WEAPON_TARGET_ID,
        1,
        MOVEMENT_WEAPON_TARGET_ID,
      ),
    ).toBe(true);
    expect(
      canDropGemOnSocket(null, "wpn-a", 0, MOVEMENT_WEAPON_TARGET_ID),
    ).toBe(false);
  });

  it("ignores dragleave events targeting descendants of currentTarget", () => {
    const child = {} as Node;
    const parent = {
      contains: (node: Node | null) => node === child,
    } as unknown as EventTarget & Node;
    const outside = {} as EventTarget;

    // When Node is available in DOM tests, descendant returns false; null always returns true
    expect(isDragLeavingCurrentTarget(parent, null)).toBe(true);
    expect(isDragLeavingCurrentTarget(parent, outside)).toBe(true);
    if (typeof document !== "undefined") {
      const div = document.createElement("div");
      const span = document.createElement("span");
      const sibling = document.createElement("div");
      div.appendChild(span);
      expect(isDragLeavingCurrentTarget(div, span)).toBe(false);
      expect(isDragLeavingCurrentTarget(div, sibling)).toBe(true);
    }
  });
});
