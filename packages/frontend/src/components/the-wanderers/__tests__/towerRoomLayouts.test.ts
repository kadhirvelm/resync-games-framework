import { describe, expect, it } from "bun:test";
import {
  REGION_BOOST_SPAWNS,
  REGION_CONSTRUCT_BOSS_SPAWNS,
  REGION_CONSTRUCT_ENEMY_SPAWNS,
  REGION_ENEMY_SPAWNS,
  REGION_FORAGE_SPOTS,
  REGION_ITEM_SPAWNS,
  REGION_LORE_SPOTS,
} from "../data/regionContent";
import {
  autoOpenNearbyTowerRoomDoors,
  createWildsGameplayState,
  getWorldWithClosedRoomDoors,
  openTowerRoomDoor,
} from "../logic/homeTown";
import {
  auditRadialFloorPlan,
  type FloorSpawnCheck,
  renderFloorBlueprintSvg,
} from "../logic/towerFloorBuilder";
import {
  EARTH_FLOOR_PLAN,
  FIRE_FLOOR_PLAN,
  FROST_FLOOR_PLAN,
  getAllRadialFloorWalls,
  getDiscreteRoomAtPoint,
  getRadialFloorPlanForX,
  getRoomsByRole,
  RADIAL_FLOOR_HALF_HEIGHT,
  RADIAL_FLOOR_PLANS,
} from "../logic/towerRoomLayouts";
import {
  generateSketchWorld,
  getTowerFloorCorridorBoundsForX,
  resolveWorldPosition,
  resolveWorldSegment,
  resolveWorldStep,
  TOWER_STAIRCASE_PORTALS,
} from "../logic/worldMap";

describe("fluid radial Tower floor layouts", () => {
  it("defines distinct nonlinear radial plans for Earth (Floor 1), Frost (Floor 2), and Fire (Floor 3)", () => {
    expect(RADIAL_FLOOR_PLANS).toHaveLength(3);
    expect(EARTH_FLOOR_PLAN.rooms.length).toBeGreaterThanOrEqual(10);
    expect(FROST_FLOOR_PLAN.rooms.length).toBeGreaterThanOrEqual(8);
    expect(FIRE_FLOOR_PLAN.rooms.length).toBeGreaterThanOrEqual(8);

    // Each floor uses the taller square-ish radial arena bounds
    for (const plan of RADIAL_FLOOR_PLANS) {
      expect(plan.bounds.maxY).toBe(RADIAL_FLOOR_HALF_HEIGHT);
      expect(plan.bounds.minY).toBe(-RADIAL_FLOOR_HALF_HEIGHT);
      expect(getTowerFloorCorridorBoundsForX(plan.bossCenter.x)).toEqual(
        plan.bounds,
      );
      expect(getRadialFloorPlanForX(plan.bossCenter.x)?.floorNumber).toBe(
        plan.floorNumber,
      );
    }

    // Distinct radial circuits across Earth, Frost, and Fire, each with strictly 1 Boss Sanctum entry
    expect(EARTH_FLOOR_PLAN.doorways.length).not.toBe(
      FROST_FLOOR_PLAN.doorways.length,
    );
    expect(FROST_FLOOR_PLAN.bossRadius).not.toBe(FIRE_FLOOR_PLAN.bossRadius);
    for (const plan of RADIAL_FLOOR_PLANS) {
      const bossDoors = plan.doorways.filter((d) =>
        d.id.includes("-boss-door-"),
      );
      expect(bossDoors).toHaveLength(1);
    }
  });

  it("assigns clear room roles across every radial floor", () => {
    for (const plan of RADIAL_FLOOR_PLANS) {
      expect(getRoomsByRole(plan, "entry")).toHaveLength(1);
      expect(getRoomsByRole(plan, "boss")).toHaveLength(1);
      expect(getRoomsByRole(plan, "fountain")).toHaveLength(1);
      expect(getRoomsByRole(plan, "treasure")).toHaveLength(1);
      expect(getRoomsByRole(plan, "elite")).toHaveLength(1);
      expect(getRoomsByRole(plan, "relic").length).toBeGreaterThanOrEqual(2);
      expect(getRoomsByRole(plan, "combat").length).toBeGreaterThanOrEqual(2);
    }
  });

  it("places every floor Boss, Healing Fountain, and Boss Staircase inside its assigned room", () => {
    const bossByFloor = [
      { id: "boss-meadow-golem", plan: EARTH_FLOOR_PLAN },
      { id: "zone-boss-frost-colossus", plan: FROST_FLOOR_PLAN },
      { id: "zone-boss-ember-wyrm", plan: FIRE_FLOOR_PLAN },
    ];
    for (const { id, plan } of bossByFloor) {
      const boss = REGION_CONSTRUCT_BOSS_SPAWNS.find((b) => b.id === id);
      expect(boss).toBeDefined();
      expect(boss?.point).toEqual(plan.bossCenter);
      expect(getDiscreteRoomAtPoint(boss?.point ?? { x: 0, y: 0 })?.role).toBe(
        "boss",
      );
      expect(getDiscreteRoomAtPoint(plan.bossStairsPos)?.role).toBe("boss");
    }

    const fountainsByFloor = [
      { id: "fountain-earth", plan: EARTH_FLOOR_PLAN },
      { id: "fountain-frost", plan: FROST_FLOOR_PLAN },
      { id: "fountain-fire", plan: FIRE_FLOOR_PLAN },
    ];
    for (const { id, plan } of fountainsByFloor) {
      const f = REGION_FORAGE_SPOTS.find((spot) => spot.id === id);
      expect(f).toBeDefined();
      expect(f?.point).toEqual(plan.fountainPos);
      expect(getDiscreteRoomAtPoint(f?.point ?? { x: 0, y: 0 })?.role).toBe(
        "fountain",
      );
    }

    const f1Portal = TOWER_STAIRCASE_PORTALS.find(
      (p) => p.id === "npc-stairs-floor-1",
    );
    expect(f1Portal?.destinationPoint).toEqual(EARTH_FLOOR_PLAN.entrySpawn);
    const f2Portal = TOWER_STAIRCASE_PORTALS.find(
      (p) => p.id === "npc-stairs-floor-2",
    );
    expect(f2Portal?.position).toEqual(EARTH_FLOOR_PLAN.bossStairsPos);
  });

  it("exposes radial walls on the generated Tower world", () => {
    const world = generateSketchWorld();
    const expected = getAllRadialFloorWalls();
    expect(world.interiorWalls?.length).toBe(expected.length);
    expect(expected.length).toBeGreaterThanOrEqual(40);
  });

  it("forces the wanderer through every Floor 1 room before reaching the Boss Room and keeps all spawns clear", () => {
    const world = generateSketchWorld();
    const inEarthFloor = (pt: { x: number; y: number }) =>
      pt.x >= EARTH_FLOOR_PLAN.bounds.minX &&
      pt.x <= EARTH_FLOOR_PLAN.bounds.maxX;

    const spawns: FloorSpawnCheck[] = [
      ...REGION_ENEMY_SPAWNS.filter((e) => inEarthFloor(e.point)).map((e) => ({
        label: `enemy:${e.id}`,
        point: e.point,
      })),
      ...REGION_CONSTRUCT_ENEMY_SPAWNS.filter((e) => inEarthFloor(e.point)).map(
        (e) => ({ label: `construct:${e.id}`, point: e.point }),
      ),
      ...REGION_ITEM_SPAWNS.filter((i) => inEarthFloor(i.point)).map((i) => ({
        label: `item:${i.id}`,
        point: i.point,
      })),
      ...REGION_BOOST_SPAWNS.filter((b) => inEarthFloor(b.point)).map((b) => ({
        label: `boost:${b.id}`,
        point: b.point,
      })),
      ...REGION_FORAGE_SPOTS.filter((f) => inEarthFloor(f.point)).map((f) => ({
        label: `forage:${f.id}`,
        point: f.point,
      })),
      ...REGION_LORE_SPOTS.filter((l) => inEarthFloor(l.point)).map((l) => ({
        label: `lore:${l.id}`,
        point: l.point,
      })),
    ];

    const report = auditRadialFloorPlan(
      EARTH_FLOOR_PLAN,
      world,
      resolveWorldPosition,
      spawns,
    );

    expect(report.entryWalkable).toBe(true);
    expect(report.bossStartWalkable).toBe(true);
    expect(report.bossReachable).toBe(true);
    expect(report.unreachableRoomIds).toEqual([]);
    expect(report.optionalRoomIds).toEqual([]);
    expect(report.mandatoryRoomIds.length).toBeGreaterThanOrEqual(11);
    expect(report.outOfBoundsWallIds).toEqual([]);
    expect(report.spawnViolations).toEqual([]);

    const svg = renderFloorBlueprintSvg(EARTH_FLOOR_PLAN, spawns);
    expect(svg).toContain("<svg");
    expect(svg).toContain("Mossroot Sanctum");
  });

  it("forces the wanderer through every Floor 2 room with 1 entrance/1 exit and keeps all spawns clear", () => {
    const world = generateSketchWorld();
    const inFrostFloor = (pt: { x: number; y: number }) =>
      pt.x >= FROST_FLOOR_PLAN.bounds.minX &&
      pt.x <= FROST_FLOOR_PLAN.bounds.maxX;

    const spawns: FloorSpawnCheck[] = [
      ...REGION_CONSTRUCT_ENEMY_SPAWNS.filter((e) => inFrostFloor(e.point)).map(
        (e) => ({ label: `construct:${e.id}`, point: e.point }),
      ),
      ...REGION_ITEM_SPAWNS.filter((i) => inFrostFloor(i.point)).map((i) => ({
        label: `item:${i.id}`,
        point: i.point,
      })),
      ...REGION_BOOST_SPAWNS.filter((b) => inFrostFloor(b.point)).map((b) => ({
        label: `boost:${b.id}`,
        point: b.point,
      })),
      ...REGION_FORAGE_SPOTS.filter((f) => inFrostFloor(f.point)).map((f) => ({
        label: `forage:${f.id}`,
        point: f.point,
      })),
      ...REGION_LORE_SPOTS.filter((l) => inFrostFloor(l.point)).map((l) => ({
        label: `lore:${l.id}`,
        point: l.point,
      })),
    ];

    const report = auditRadialFloorPlan(
      FROST_FLOOR_PLAN,
      world,
      resolveWorldPosition,
      spawns,
    );

    expect(report.entryWalkable).toBe(true);
    expect(report.bossStartWalkable).toBe(true);
    expect(report.bossReachable).toBe(true);
    expect(report.unreachableRoomIds).toEqual([]);
    expect(report.optionalRoomIds).toEqual([]);
    expect(report.mandatoryRoomIds).toHaveLength(7);
    expect(report.outOfBoundsWallIds).toEqual([]);
    expect(report.spawnViolations).toEqual([]);
  });

  it("forces the wanderer through every Floor 3 room with 1 entrance/1 exit and keeps all spawns clear", () => {
    const world = generateSketchWorld();
    const inFireFloor = (pt: { x: number; y: number }) =>
      pt.x >= FIRE_FLOOR_PLAN.bounds.minX &&
      pt.x <= FIRE_FLOOR_PLAN.bounds.maxX;

    const spawns: FloorSpawnCheck[] = [
      ...REGION_CONSTRUCT_ENEMY_SPAWNS.filter((e) => inFireFloor(e.point)).map(
        (e) => ({ label: `construct:${e.id}`, point: e.point }),
      ),
      ...REGION_ITEM_SPAWNS.filter((i) => inFireFloor(i.point)).map((i) => ({
        label: `item:${i.id}`,
        point: i.point,
      })),
      ...REGION_BOOST_SPAWNS.filter((b) => inFireFloor(b.point)).map((b) => ({
        label: `boost:${b.id}`,
        point: b.point,
      })),
      ...REGION_FORAGE_SPOTS.filter((f) => inFireFloor(f.point)).map((f) => ({
        label: `forage:${f.id}`,
        point: f.point,
      })),
      ...REGION_LORE_SPOTS.filter((l) => inFireFloor(l.point)).map((l) => ({
        label: `lore:${l.id}`,
        point: l.point,
      })),
    ];

    const report = auditRadialFloorPlan(
      FIRE_FLOOR_PLAN,
      world,
      resolveWorldPosition,
      spawns,
    );

    expect(report.entryWalkable).toBe(true);
    expect(report.bossStartWalkable).toBe(true);
    expect(report.bossReachable).toBe(true);
    expect(report.unreachableRoomIds).toEqual([]);
    expect(report.optionalRoomIds).toEqual([]);
    expect(report.mandatoryRoomIds).toHaveLength(7);
    expect(report.outOfBoundsWallIds).toEqual([]);
    expect(report.spawnViolations).toEqual([]);
  });

  it("keeps every doorway normal-sized across Floors 1–3 and blocks passage until opened", () => {
    const world = generateSketchWorld();
    for (const plan of RADIAL_FLOOR_PLANS) {
      for (const door of plan.doorways) {
        const len = Math.hypot(
          door.to.x - door.from.x,
          door.to.y - door.from.y,
        );
        expect(len).toBeLessThanOrEqual(4.25);
        expect(len).toBeGreaterThanOrEqual(3.8);
      }
    }

    const firstDoor = EARTH_FLOOR_PLAN.doorways.find(
      (d) => d.id === "earth-div-entry-sw-door",
    );
    expect(firstDoor).toBeDefined();
    if (!firstDoor) return;

    const mid = {
      x: (firstDoor.from.x + firstDoor.to.x) * 0.5,
      y: (firstDoor.from.y + firstDoor.to.y) * 0.5,
    };
    const gameplay = createWildsGameplayState(1);
    const closedWorld = getWorldWithClosedRoomDoors(world, gameplay.worldFlags);
    const blocked = resolveWorldPosition(mid, closedWorld, 0.42);
    expect(Math.hypot(blocked.x - mid.x, blocked.y - mid.y)).toBeGreaterThan(
      0.8,
    );

    const doorNpc = gameplay.npcs?.find(
      (n) => n.id === `npc-door-${firstDoor.id}`,
    );
    expect(doorNpc?.definition.visual?.slotName).toBe("closed");
    expect(doorNpc?.definition.promptLabel).toBe("");
    expect(doorNpc?.definition.interactions).toHaveLength(0);

    // Approaching the gateway auto-opens it without needing [G]
    const approached = autoOpenNearbyTowerRoomDoors(gameplay, {
      x: mid.x,
      y: mid.y + 2.0,
    });
    expect(approached.openedDoorIds).toContain(firstDoor.id);
    const opened = openTowerRoomDoor(gameplay, firstDoor.id);
    expect(opened.opened).toBe(true);
    const openWorld = getWorldWithClosedRoomDoors(
      world,
      opened.gameplay.worldFlags,
    );
    const passable = resolveWorldPosition(mid, openWorld, 0.42);
    expect(Math.hypot(passable.x - mid.x, passable.y - mid.y)).toBeLessThan(
      0.1,
    );

    const openedNpc = opened.gameplay.npcs?.find(
      (n) => n.id === `npc-door-${firstDoor.id}`,
    );
    expect(openedNpc?.definition.visual?.slotName).toBe("open");
    expect(openedNpc?.definition.interactions.length).toBe(0);

    // Outer-room gates beyond legacy room Y limits (|y| > 22) must never teleport
    // the player when walking or dashing through them via resolveWorldSegment/Step.
    const outerGate = EARTH_FLOOR_PLAN.doorways.find(
      (d) => Math.abs((d.from.y + d.to.y) * 0.5) > 26,
    );
    expect(outerGate).toBeDefined();
    if (outerGate) {
      const gMid = {
        x: (outerGate.from.x + outerGate.to.x) * 0.5,
        y: (outerGate.from.y + outerGate.to.y) * 0.5,
      };
      const unlockedOuter = openTowerRoomDoor(gameplay, outerGate.id).gameplay;
      const unlockedWorld = getWorldWithClosedRoomDoors(
        world,
        unlockedOuter.worldFlags,
      );
      const from = { x: gMid.x, y: gMid.y };
      const to = { x: gMid.x + 1.5, y: gMid.y };
      const stepped = resolveWorldStep(from, to, unlockedWorld, 0.42);
      const phased = resolveWorldSegment(from, to, unlockedWorld, 0.42, [], {
        ignoreInteriorWalls: true,
      });
      expect(Math.hypot(stepped.x - from.x, stepped.y - from.y)).toBeLessThan(
        2.5,
      );
      expect(Math.hypot(phased.x - to.x, phased.y - to.y)).toBeLessThan(0.1);
    }
  });

  it("turns every floor Entry room into a safe Sanctum with a full-restore Healing Fountain and zero enemies", () => {
    const entryFountains = [
      { id: "fountain-earth-entry", plan: EARTH_FLOOR_PLAN },
      { id: "fountain-frost-entry", plan: FROST_FLOOR_PLAN },
      { id: "fountain-fire-entry", plan: FIRE_FLOOR_PLAN },
    ];
    const allEnemies = [
      ...REGION_ENEMY_SPAWNS,
      ...REGION_CONSTRUCT_ENEMY_SPAWNS,
    ];

    for (const { id, plan } of entryFountains) {
      const fountain = REGION_FORAGE_SPOTS.find((spot) => spot.id === id);
      expect(fountain).toBeDefined();
      expect(fountain?.kind).toBe("fountain");
      expect(fountain?.healAmount).toBeGreaterThanOrEqual(9999);
      expect(fountain?.manaAmount).toBeGreaterThanOrEqual(9999);
      if (!fountain) continue;
      expect(getDiscreteRoomAtPoint(fountain.point)?.role).toBe("entry");
      expect(getDiscreteRoomAtPoint(plan.entrySpawn)?.role).toBe("entry");

      const enemiesInEntry = allEnemies.filter(
        (enemy) =>
          getDiscreteRoomAtPoint(enemy.point)?.id === `${plan.biome}-entry`,
      );
      expect(enemiesInEntry).toHaveLength(0);
    }
  });
});
