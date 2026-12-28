#!/usr/bin/env bun
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import {
  REGION_BOOST_SPAWNS,
  REGION_CONSTRUCT_ENEMY_SPAWNS,
  REGION_ENEMY_SPAWNS,
  REGION_FORAGE_SPOTS,
  REGION_ITEM_SPAWNS,
  REGION_LORE_SPOTS,
} from "../src/components/the-wanderers/data/regionContent";
import {
  auditRadialFloorPlan,
  type FloorSpawnCheck,
  renderFloorBlueprintSvg,
} from "../src/components/the-wanderers/logic/towerFloorBuilder";
import {
  RADIAL_FLOOR_PLANS,
  type RadialFloorPlan,
} from "../src/components/the-wanderers/logic/towerRoomLayouts";
import {
  generateSketchWorld,
  resolveWorldPosition,
} from "../src/components/the-wanderers/logic/worldMap";

/** Collects all curated world spawns falling inside a floor's X bounds. */
function collectFloorSpawns(plan: RadialFloorPlan): FloorSpawnCheck[] {
  const inFloor = (pt: { x: number; y: number }) =>
    pt.x >= plan.bounds.minX && pt.x <= plan.bounds.maxX;
  const out: FloorSpawnCheck[] = [];

  for (const e of REGION_ENEMY_SPAWNS) {
    if (inFloor(e.point)) out.push({ label: `enemy:${e.id}`, point: e.point });
  }
  for (const e of REGION_CONSTRUCT_ENEMY_SPAWNS) {
    if (inFloor(e.point)) {
      out.push({ label: `construct:${e.id}`, point: e.point });
    }
  }
  for (const item of REGION_ITEM_SPAWNS) {
    if (inFloor(item.point)) {
      out.push({ label: `item:${item.id}`, point: item.point });
    }
  }
  for (const boost of REGION_BOOST_SPAWNS) {
    if (inFloor(boost.point)) {
      out.push({ label: `boost:${boost.id}`, point: boost.point });
    }
  }
  for (const spot of REGION_FORAGE_SPOTS) {
    if (inFloor(spot.point)) {
      out.push({ label: `forage:${spot.id}`, point: spot.point });
    }
  }
  for (const lore of REGION_LORE_SPOTS) {
    if (inFloor(lore.point)) {
      out.push({ label: `lore:${lore.id}`, point: lore.point });
    }
  }
  return out;
}

const args = process.argv.slice(2);
const strictAllRooms = args.includes("--strict");
const svgFlagIdx = args.indexOf("--svg");
const svgArg = svgFlagIdx >= 0 ? args[svgFlagIdx + 1] : undefined;
const floorArg = args.find((a) => !a.startsWith("--") && a !== svgArg) ?? "all";

const targetPlans =
  floorArg === "all"
    ? RADIAL_FLOOR_PLANS
    : RADIAL_FLOOR_PLANS.filter((p) => String(p.floorNumber) === floorArg);

const writeLine = (line: string): void => {
  process.stdout.write(`${line}\n`);
};

if (targetPlans.length === 0) {
  process.stderr.write(
    "Usage: bun packages/frontend/scripts/auditWanderersFloor.ts [1|2|3|all] [--strict] [--svg <path>]\n",
  );
  process.exit(1);
}

const world = generateSketchWorld();
let hasFailure = false;

for (const plan of targetPlans) {
  const spawns = collectFloorSpawns(plan);
  const report = auditRadialFloorPlan(
    plan,
    world,
    resolveWorldPosition,
    spawns,
  );

  const outerCount = plan.rooms.filter(
    (r) => r.role !== "entry" && r.role !== "boss",
  ).length;
  writeLine(`\n=== ${report.name} (Floor ${report.floorNumber}) ===`);
  writeLine(
    `  Entry walkable: ${report.entryWalkable} | Boss walkable: ${report.bossStartWalkable} | Boss reachable: ${report.bossReachable}`,
  );
  writeLine(
    `  Outer rooms: ${outerCount} total | ${report.reachableRoomIds.length} reachable | ${report.mandatoryRoomIds.length} mandatory | ${report.optionalRoomIds.length} optional | ${report.unreachableRoomIds.length} unreachable`,
  );
  if (report.optionalRoomIds.length > 0) {
    writeLine(
      `  Optional (bypassable) rooms: ${report.optionalRoomIds.join(", ")}`,
    );
  }
  if (report.unreachableRoomIds.length > 0) {
    writeLine(`  UNREACHABLE rooms: ${report.unreachableRoomIds.join(", ")}`);
  }
  if (report.outOfBoundsWallIds.length > 0) {
    writeLine(`  OUT-OF-BOUNDS walls: ${report.outOfBoundsWallIds.join(", ")}`);
  }
  if (report.spawnViolations.length > 0) {
    writeLine(`  Spawn violations (${report.spawnViolations.length}):`);
    for (const v of report.spawnViolations) {
      writeLine(
        `    - ${v.label} at (${v.point.x}, ${v.point.y}): ${v.reason} (drift=${v.drift})`,
      );
    }
  } else {
    writeLine(`  Spawns checked: ${spawns.length} (0 violations)`);
  }

  if (svgArg) {
    const outPath =
      targetPlans.length === 1
        ? resolve(svgArg)
        : resolve(
            `${svgArg.replace(/\.svg$/i, "")}-floor-${plan.floorNumber}.svg`,
          );
    mkdirSync(dirname(outPath), { recursive: true });
    writeFileSync(outPath, renderFloorBlueprintSvg(plan, spawns), "utf8");
    writeLine(`  Blueprint SVG written: ${outPath}`);
  }

  const failed =
    !report.entryWalkable ||
    !report.bossStartWalkable ||
    !report.bossReachable ||
    report.unreachableRoomIds.length > 0 ||
    report.outOfBoundsWallIds.length > 0 ||
    report.spawnViolations.length > 0 ||
    (strictAllRooms && report.optionalRoomIds.length > 0);
  if (failed) hasFailure = true;
}

if (hasFailure) {
  process.exit(1);
}
