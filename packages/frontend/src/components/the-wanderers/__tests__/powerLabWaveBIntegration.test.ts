import { describe, expect, test } from "bun:test";
import { addStoredMomentum } from "../logic/movementMechanics";
import {
  createDefaultPowerRegistry,
  createDefaultWorldCollisionAdapter,
  createPayloadBudget,
  createSeededRng,
  createTickActivationBudgets,
  dispatchPrimaryHitWithSecondaries,
  executeFieldComboOutcome,
  executeMovementMechanic,
  resolveProjectilePayloadsWithDiagnostics,
  resolveReactionGameplayOutcomes,
  validateAndExecuteResourceCast,
} from "../logic/powerLab";
import { createExtendedProjectileState } from "../logic/projectileBehaviors";
import { applyExtendedStatus } from "../logic/statusReactions";

describe("Power Lab Wave B · Cross-Lane Integration Verification", () => {
  test("registry promotes all 8 Wave B lanes so zero reference-only nodes remain across all catalog entries", () => {
    const registry = createDefaultPowerRegistry();
    expect(registry.nodes.size).toBeGreaterThanOrEqual(291);
    const remainingReference = [...registry.nodes.values()].filter(
      (d) => d.status === "reference",
    );
    expect(remainingReference.map((d) => d.id)).toEqual([]);
  });

  test("field x projectile x reaction: Fire field imbues passing projectile with Burn, triggering Ignite on an Oiled enemy", () => {
    const comboResult = executeFieldComboOutcome("fire", "projectile", {
      actorId: "player",
      baseDamage: 20,
      position: { x: 2.5, y: 0 },
    });
    expect(comboResult.appliedStatus).toBe("burn");
    expect(comboResult.modifiedDamage).toBeGreaterThan(20);

    // Apply imbued Burn onto an Oiled enemy -> triggers Ignite reaction!
    const oiledStatuses = applyExtendedStatus([], "oiled");
    const reactionRes = resolveReactionGameplayOutcomes({
      baseAttack: comboResult.modifiedDamage,
      incoming: "burn",
      incomingDamage: comboResult.modifiedDamage,
      nearbyPeers: [
        {
          health: 120,
          id: "enemy-peer",
          position: { x: 5.2, y: 0 },
          statuses: [],
        },
      ],
      origin: { x: 4.5, y: 0 },
      statuses: oiledStatuses,
      targetId: "enemy-oiled",
    });
    expect(reactionRes.effects.some((e) => e.reactionId === "ignite")).toBe(
      true,
    );
  });

  test("movement x resources: Blink respects bounds, builds stored momentum, and atomic Blood Magic respects 1-HP floor", () => {
    const world = createDefaultWorldCollisionAdapter();
    const moveRes = executeMovementMechanic({
      actorHealth: 100,
      actorId: "player",
      actorPosition: { x: 0, y: 0 },
      aimDir: { x: 1, y: 0 },
      mechanic: "blink",
      params: { distance: 4.0 },
      validation: { collision: world },
    });
    expect(moveRes.executed).toBe(true);
    expect(moveRes.distanceMoved).toBeGreaterThan(3.5);
    const momentum = addStoredMomentum(
      { maxStoredPower: 40, storedPower: 0 },
      moveRes.distanceMoved,
    );
    expect(momentum.storedPower).toBeGreaterThan(0);

    // Low-HP blood-magic rejection must spend 0 HP and 0 mana
    const lowHpRejected = validateAndExecuteResourceCast(
      {
        attackDamage: 20,
        barrier: 0,
        cooldownRemainingSeconds: 0,
        health: 3,
        mana: 0,
        maxHealth: 100,
        maxMana: 100,
      },
      {
        comboMeter: { hits: 0, maxHits: 20, resetTimerSeconds: 0 },
        elapsedSeconds: 0,
        heat: {
          heat: 0,
          maxHeat: 100,
          overheated: false,
          overheatRemainingSeconds: 0,
        },
        killStacks: { maxStacks: 10, remainingSeconds: 0, stacks: 0 },
        lastAttackKind: null,
        lastAttackTimeSeconds: null,
        storedDamage: 0,
      },
      {
        attackKind: "ranged",
        chargeRatio: 0,
        manaCost: 20,
        modifiers: { "blood-magic": { hpPerMana: 0.6 } },
      },
    );
    expect(lowHpRejected.allowed).toBe(false);
    expect(lowHpRejected.nextAccount.health).toBe(3);
  });

  test("simultaneous budget exhaustion: primary hit always succeeds while excess secondary payloads and triggers are deterministically rejected", () => {
    const rng = createSeededRng(99);
    const sharedPayloadBudget = createPayloadBudget(1);
    const projState = createExtendedProjectileState(
      [
        {
          kind: "payload",
          payload: {
            canChain: true,
            damageRatio: 0.5,
            effectId: "frost-nova",
            hook: "on-impact",
            radius: 2,
          },
        },
        {
          kind: "payload",
          payload: {
            canChain: true,
            damageRatio: 0.5,
            effectId: "lightning-zap",
            hook: "on-impact",
            radius: 2,
          },
        },
      ],
      20,
      0.3,
      10,
      0,
      {
        castId: "cast-1",
        originEntityKind: "companion",
        ownerActorId: "comp-1",
      },
    );
    const payloadRes = resolveProjectilePayloadsWithDiagnostics(
      projState,
      "on-impact",
      { x: 2, y: 0 },
      sharedPayloadBudget,
    );
    expect(payloadRes.activations).toHaveLength(1);
    expect(payloadRes.activations[0]?.ownerActorId).toBe("comp-1");
    expect(payloadRes.exhaustedCount).toBe(1);

    // Exhausted trigger budget still protects primary hit
    const zeroBudgets = {
      ...createTickActivationBudgets(),
      conditionalRemaining: 0,
    };
    const primaryRes = dispatchPrimaryHitWithSecondaries(
      () => ({ damage: 42, targetId: "enemy-1" }),
      {
        actorId: "player",
        budgets: zeroBudgets,
        castId: "cast-1",
        context: { targetHpRatio: 0.5 },
        cooldowns: {},
        depth: 0,
        event: "on-proj-impact",
        rng,
        rules: [
          {
            canChain: false,
            cooldownSeconds: 0,
            effectId: "ember-burst",
            event: "on-proj-impact",
            id: "r-1",
            predicate: { kind: "always" },
          },
        ],
        team: "player",
        tick: 1,
      },
      0,
    );
    expect(primaryRes.primaryHitApplied).toBe(true);
    expect(primaryRes.primaryHit.damage).toBe(42);
    expect(primaryRes.secondaryDispatch.activations).toHaveLength(0);
    expect(primaryRes.secondaryDispatch.rejections[0]?.rejectedReason).toBe(
      "conditional-budget-exhausted",
    );
  });
});
