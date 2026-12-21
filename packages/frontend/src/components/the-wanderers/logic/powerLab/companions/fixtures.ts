import {
  POWER_RECIPE_SCHEMA_VERSION,
  type PowerRecipe,
} from "@resync-game-framework/api";
import {
  type CompanionCommandOrder,
  type CompanionLinkRef,
} from "../../companionRelations";
import {
  COMPANION_ARCHETYPES,
  type CompanionInstance,
  createCompanionInstance,
} from "../../companions";
import type { GridPoint } from "../../wandererSimulation";
import {
  type CompanionRelationRuntimeState,
  createInitialCompanionRelationState,
} from "./runtime";

/** Sample B7 `PowerRecipe` demonstrating non-recursive `mimic` + delayed `echo`. */
export const DEMO_COMPANION_MIMIC_ECHO_RECIPE: PowerRecipe = {
  activation: { mode: "triggered" },
  costs: { cooldownSeconds: 0, manaCost: 0, maxCharges: 1 },
  delivery: "companion",
  description:
    "Companions mirror player casts immediately (mimic) and again after a delay (echo) without recursion, preserving snapshot owner, statuses, and stats.",
  geometry: { count: 1, pattern: "single", radius: 0.4, range: 8 },
  id: "demo-companion-mimic-echo",
  name: "Mirror & Echo Pack",
  nodes: [
    {
      category: "companion",
      featureId: "companion-relation:mimic",
      nodeId: "n-mimic",
      params: { damageRatio: 0.65 },
      timing: "on-cast",
    },
    {
      category: "companion",
      featureId: "companion-relation:echo",
      nodeId: "n-echo",
      params: { damageRatio: 0.55, delaySeconds: 0.35 },
      timing: "on-expire",
    },
    {
      category: "status",
      duration: { kind: "seconds", seconds: 4 },
      featureId: "status:wet",
      nodeId: "n-wet",
      params: { durationSeconds: 4, magnitude: 1 },
      timing: "on-impact",
    },
    {
      category: "status",
      duration: { kind: "seconds", seconds: 3 },
      featureId: "status:shock",
      nodeId: "n-shock",
      params: { durationSeconds: 3, magnitude: 10 },
      timing: "on-impact",
    },
  ],
  presentation: {
    accentColor: "#c084fc",
    stageCues: ["cast", "travel", "hit"],
  },
  schemaVersion: POWER_RECIPE_SCHEMA_VERSION,
  source: "companion",
  tags: ["companion", "b7", "mimic", "echo"],
  targeting: { maxRange: 8, mode: "aim-direction" },
};

/** Sample B7 `PowerRecipe` combining bodyguard, rebirth, medic, and link beam. */
export const DEMO_COMPANION_PACK_RECIPE: PowerRecipe = {
  activation: { mode: "passive" },
  costs: { cooldownSeconds: 0, manaCost: 0, maxCharges: 1 },
  delivery: "companion",
  description:
    "Guardian pack combining bodyguard interception, rebirth revival burst, medic healing, pack-tactics focus fire, and a damaging link beam.",
  geometry: { count: 2, pattern: "single", radius: 0.4, range: 6.5 },
  id: "demo-companion-pack-relations",
  name: "Aegis Pack Protocol",
  nodes: [
    {
      category: "companion",
      featureId: "companion-relation:bodyguard",
      nodeId: "n-bodyguard",
      params: { interceptRatio: 0.45, maxRange: 6.5 },
      timing: "on-hurt",
    },
    {
      category: "companion",
      featureId: "companion-relation:rebirth",
      nodeId: "n-rebirth",
      params: { allyHealRatio: 0.2, radius: 2.6 },
      timing: "on-expire",
    },
    {
      category: "companion",
      featureId: "companion-relation:medic",
      nodeId: "n-medic",
      params: { healRatio: 0.18, range: 6.5 },
      timing: "on-periodic",
    },
    {
      category: "companion",
      featureId: "companion-relation:pack-tactics",
      nodeId: "n-pack-tactics",
      params: { bonusPerAlly: 0.2 },
      timing: "on-impact",
    },
    {
      category: "companion",
      featureId: "companion-relation:link",
      nodeId: "n-link",
      params: { beamHalfWidth: 0.45, damagePerTick: 8 },
      timing: "on-periodic",
    },
  ],
  presentation: {
    accentColor: "#60a5fa",
    stageCues: ["cast", "travel", "hit"],
  },
  schemaVersion: POWER_RECIPE_SCHEMA_VERSION,
  source: "companion",
  tags: ["companion", "b7", "pack"],
  targeting: { maxRange: 6.5, mode: "ally-lowest-hp" },
};

/**
 * Deterministic B7 fixture creating a mixed melee/ranged companion pack with
 * active relations, link beam, focus command, and enemies primed for Wet+Shock tests.
 */
export function createCompanionPackScenario(
  playerPos: GridPoint = { x: 0, y: 0 },
): {
  companions: CompanionInstance[];
  enemies: Array<{ id: string; position: GridPoint; radius: number }>;
  pickups: Array<{ id: string; point: GridPoint }>;
  playerPositions: Record<string, GridPoint>;
  state: CompanionRelationRuntimeState;
} {
  const nextIdRef = { value: 1 };
  const pup = createCompanionInstance(
    COMPANION_ARCHETYPES["meadow-pup"],
    [],
    playerPos,
    0,
    3,
    nextIdRef,
  );
  const wisp = createCompanionInstance(
    COMPANION_ARCHETYPES["ember-wisp"],
    [],
    playerPos,
    1,
    3,
    nextIdRef,
  );
  const beetle = createCompanionInstance(
    COMPANION_ARCHETYPES["bramble-beetle"],
    [],
    playerPos,
    2,
    3,
    nextIdRef,
  );

  const companions: CompanionInstance[] = [
    {
      ...pup,
      ownerPlayerId: "player-1",
      position: { x: playerPos.x + 1.2, y: playerPos.y },
      relations: ["bodyguard", "rebirth", "pack-tactics", "scavenger", "mimic"],
    },
    {
      ...wisp,
      ownerPlayerId: "player-1",
      position: { x: playerPos.x + 3.0, y: playerPos.y },
      relations: ["echo", "link", "medic", "pack-tactics", "evolution"],
    },
    {
      ...beetle,
      carriedAura: {
        allyHealPerTick: 6,
        damagePerTick: 5,
        enemyStatuses: [{ durationSeconds: 2, kind: "stun", magnitude: 1 }],
        id: "aura-beetle",
        radius: 2.8,
        tickIntervalSeconds: 0.5,
        tickRemainingSeconds: 0.1,
      },
      ownerPlayerId: "player-1",
      position: { x: playerPos.x - 1.2, y: playerPos.y },
      relations: ["breeder", "carrier", "scavenger", "possession"],
    },
  ];

  const link: CompanionLinkRef = {
    beamHalfWidth: 0.45,
    companionId: wisp.id,
    damagePerTick: 8,
    playerId: "player-1",
    tickIntervalSeconds: 0.25,
    tickRemainingSeconds: 0.05,
  };
  const commands: CompanionCommandOrder[] = [
    {
      companionId: pup.id,
      enemyId: "enemy-a",
      issuedAtTick: 0,
      kind: "focus-target",
    },
    {
      companionId: wisp.id,
      enemyId: "enemy-a",
      issuedAtTick: 0,
      kind: "focus-target",
    },
  ];

  return {
    companions,
    enemies: [
      {
        id: "enemy-a",
        position: { x: playerPos.x + 2.0, y: playerPos.y },
        radius: 0.45,
      },
      {
        id: "enemy-b",
        position: { x: playerPos.x + 4.5, y: playerPos.y + 0.5 },
        radius: 0.45,
      },
      {
        id: "enemy-c",
        position: { x: playerPos.x + 1.5, y: playerPos.y + 2.0 },
        radius: 0.45,
      },
    ],
    pickups: [
      { id: "pickup-1", point: { x: playerPos.x + 0.2, y: playerPos.y } },
      { id: "pickup-2", point: { x: playerPos.x - 1.0, y: playerPos.y + 0.4 } },
    ],
    playerPositions: { "player-1": { ...playerPos } },
    state: {
      ...createInitialCompanionRelationState(nextIdRef.value),
      commands,
      links: [link],
    },
  };
}
