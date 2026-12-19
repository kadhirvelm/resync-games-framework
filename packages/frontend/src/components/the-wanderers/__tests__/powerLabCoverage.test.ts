import { describe, expect, test } from "bun:test";
import { ABILITY_CATALOG, PASSIVE_TRIGGER_CATALOG } from "../logic/abilities";
import { AURA_CATALOG } from "../logic/auras";
import { BEAM_MODIFIER_PRESETS } from "../logic/beamSkills";
import { COMPANION_RELATION_CATALOG } from "../logic/companionRelations";
import {
  COMPANION_ARCHETYPES,
  COMPANION_MODIFIER_PRESETS,
} from "../logic/companions";
import { COOLDOWN_LOOP_CATALOG } from "../logic/cooldownLoops";
import { MELEE_BEHAVIOR_CATALOG } from "../logic/meleeBehaviors";
import {
  MELEE_MODIFIER_PRESETS,
  MELEE_WEAPON_CATALOG,
} from "../logic/meleeSkills";
import { MOVEMENT_MECHANIC_CATALOG } from "../logic/movementMechanics";
import { PASSIVE_CATALOG } from "../logic/passives";
import {
  ALL_MARK_KINDS,
  ALL_TRIGGER_EVENT_KINDS,
  createDefaultPowerRegistry,
  validateRegisteredNodeOrFail,
} from "../logic/powerLab";
import { PROJECTILE_BEHAVIOR_CATALOG } from "../logic/projectileBehaviors";
import {
  RANGED_MODIFIER_PRESETS,
  RANGED_WEAPON_CATALOG,
} from "../logic/rangedProjectiles";
import { RESOURCE_MECHANIC_CATALOG } from "../logic/resourceMechanics";
import {
  FIELD_COMBO_MATRIX,
  SPATIAL_ENTITY_CATALOG,
} from "../logic/spatialFields";
import { ELEMENTAL_REACTIONS, STATUS_CATALOG } from "../logic/statusReactions";

function enumerateExpectedCanonicalIds(): string[] {
  const ids: string[] = [];
  for (const id of Object.keys(RANGED_MODIFIER_PRESETS)) {
    ids.push(`ranged-preset:${id}`);
  }
  for (const id of Object.keys(RANGED_WEAPON_CATALOG)) {
    ids.push(`ranged-weapon:${id}`);
  }
  for (const id of Object.keys(BEAM_MODIFIER_PRESETS)) {
    ids.push(`beam-preset:${id}`);
  }
  for (const id of Object.keys(MELEE_WEAPON_CATALOG)) {
    ids.push(`melee-weapon:${id}`);
  }
  for (const id of Object.keys(MELEE_MODIFIER_PRESETS)) {
    ids.push(`melee-preset:${id}`);
  }
  for (const id of Object.keys(PROJECTILE_BEHAVIOR_CATALOG)) {
    ids.push(`proj-behavior:${id}`);
  }
  for (const id of Object.keys(MELEE_BEHAVIOR_CATALOG)) {
    ids.push(`melee-behavior:${id}`);
  }
  for (const id of Object.keys(STATUS_CATALOG)) {
    ids.push(`status:${id}`);
  }
  for (const rx of ELEMENTAL_REACTIONS) {
    ids.push(`reaction:${rx.id}`);
  }
  for (const id of Object.keys(SPATIAL_ENTITY_CATALOG)) {
    ids.push(`spatial:${id}`);
  }
  for (const [el, actions] of Object.entries(FIELD_COMBO_MATRIX)) {
    for (const act of Object.keys(actions)) {
      ids.push(`field-combo:${el}:${act}`);
    }
  }
  for (const id of Object.keys(MOVEMENT_MECHANIC_CATALOG)) {
    ids.push(`movement:${id}`);
  }
  for (const id of Object.keys(RESOURCE_MECHANIC_CATALOG)) {
    ids.push(`resource:${id}`);
  }
  for (const id of Object.keys(COMPANION_ARCHETYPES)) {
    ids.push(`companion-archetype:${id}`);
  }
  for (const id of Object.keys(COMPANION_MODIFIER_PRESETS)) {
    ids.push(`companion-mod:${id}`);
  }
  for (const id of Object.keys(COMPANION_RELATION_CATALOG)) {
    ids.push(`companion-relation:${id}`);
  }
  for (const id of Object.keys(AURA_CATALOG)) {
    ids.push(`aura:${id}`);
  }
  for (const id of Object.keys(PASSIVE_CATALOG)) {
    ids.push(`passive:${id}`);
  }
  for (const id of Object.keys(PASSIVE_TRIGGER_CATALOG)) {
    ids.push(`legacy-trigger:${id}`);
  }
  for (const id of Object.keys(ABILITY_CATALOG)) {
    ids.push(`catalog-ability:${id}`);
  }
  for (const id of Object.keys(COOLDOWN_LOOP_CATALOG)) {
    ids.push(`cooldown-loop:${id}`);
  }
  for (const id of ALL_MARK_KINDS) {
    ids.push(`mark:${id}`);
  }
  for (const ev of ALL_TRIGGER_EVENT_KINDS) {
    ids.push(`trigger:${ev}`);
  }
  return ids;
}

describe("Power Lab catalog & registry invariants", () => {
  test("every exported catalog ID, reaction, 7x3 field combo, and trigger event is accounted for in PowerNodeRegistry", () => {
    const expectedIds = enumerateExpectedCanonicalIds();
    const registry = createDefaultPowerRegistry();
    expect(new Set(expectedIds).size).toBe(expectedIds.length);
    expect([...registry.nodes.keys()].sort()).toEqual(expectedIds.sort());
    for (const [id, descriptor] of registry.nodes) {
      expect(descriptor.id).toBe(id);
      expect(descriptor.label.trim().length).toBeGreaterThan(0);
    }
  });

  test("every playable or verified option in PowerNodeRegistry has a real compileStep and runtimeHandler", () => {
    const registry = createDefaultPowerRegistry();
    for (const descriptor of registry.nodes.values()) {
      if (
        descriptor.status === "playable" ||
        descriptor.status === "verified"
      ) {
        expect(typeof descriptor.compileStep).toBe("function");
        expect(typeof descriptor.runtimeHandler).toBe("function");
      }
    }
  });

  test("unknown or reference-only nodes fail explicitly instead of silently succeeding", () => {
    const registry = createDefaultPowerRegistry();

    const unknown = validateRegisteredNodeOrFail(registry, {
      featureId: "nonexistent:imaginary-node",
    });
    expect(unknown.ok).toBe(false);
    if (!unknown.ok) {
      expect(unknown.code).toBe("UNKNOWN_POWER_NODE");
    }

    // Pick any current reference-only node (if any remain) and verify it fails explicitly
    const refDescriptor = [...registry.nodes.values()].find(
      (d) => d.status === "reference",
    );
    if (refDescriptor) {
      const unsupported = validateRegisteredNodeOrFail(registry, {
        featureId: refDescriptor.id,
      });
      expect(unsupported.ok).toBe(false);
      if (!unsupported.ok) {
        expect(unsupported.code).toBe("UNSUPPORTED_POWER_NODE");
      }
    }
  });
});
