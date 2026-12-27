# The Wanderers — Floor Sketch → Playable Level Pipeline

Repeatable workflow for turning a hand-drawn floor sketch (solid lines = walls, dashed lines = doorways, circle = Boss Room) into a pixel-aligned, collision-verified Tower Floor.

## 1. Read the sketch & lock the topology

Before writing coordinates, record:

- **Floor slot & bounds**:
  - Floor 1 (Earth): `x ∈ [-224, -76]`, `y ∈ [-48, 48]`, `bossCenter = (-150, 0)`
  - Floor 2 (Frost): `x ∈ [-76, 72]`, `y ∈ [-48, 48]`, `bossCenter = (-2, 0)`
  - Floor 3 (Fire): `x ∈ [72, 228]`, `y ∈ [-48, 48]`, `bossCenter = (150, 0)`
- **Boss Room ring**: `bossRadius` (default `17`) and exact `bossDoorAnglesDeg` (`0° = East`, `90° = North`, `180° = West`, `270° = South`).
  - If the player must traverse **all rooms** before hitting the Boss, give the Boss Room **one doorway** inside the final room and seal every other degree of the ring + the wall separating Entry from the final room.
- **Progression rule**: `strict-all-rooms` (every outer room is mandatory) vs `nonlinear` (branching wings).

## 2. Author from one shared vertex table (`buildRadialFloorPlan`)

In `logic/towerRoomLayouts.ts`, define the floor using `buildRadialFloorPlan` from `logic/towerFloorBuilder.ts`:

1. Declare every shared vertex **once** (`circlePoint(...)`, `lerpPoint(...)`, outer wall points, interior corners).
2. List every dashed room divider in `dividedWalls` (`from`, `to`, `doorStartT`, `doorEndT`). `buildRadialFloorPlan` splits each line into exact solid wall stubs + exact dashed doorway segment.
3. List every unbroken wall in `solidWalls`.
4. Build each room's `polygon` using those **exact same vertex constants** so floor tints, walls, doorways, collision, and minimap stay 1:1 aligned.

See `EARTH_FLOOR_PLAN` in `logic/towerRoomLayouts.ts` for the canonical reference implementation.

## 3. Place floor spawns cleanly

Update the floor's spawns in:

- `data/regionContent.ts` (`REGION_ENEMY_SPAWNS`, `REGION_CONSTRUCT_ENEMY_SPAWNS`, `REGION_ITEM_SPAWNS`, `REGION_BOOST_SPAWNS`, `REGION_FORAGE_SPOTS`, `REGION_LORE_SPOTS`)
- `logic/wildsRun.ts` (`trails` weapon & gem coordinates)

Keep Entry and Healing Fountain rooms calm, and keep all non-boss enemies outside the Boss Room circle.

## 4. Audit topology, collision, spawns & visual blueprint in one command

```bash
# Audit Floor 1 with strict all-rooms check + export a north-up SVG blueprint
bun packages/frontend/scripts/auditWanderersFloor.ts 1 --strict --svg /tmp/floor-1.svg

# Audit all radial floors
bun packages/frontend/scripts/auditWanderersFloor.ts all
```

The auditor runs live `resolveWorldPosition` BFS across the floor and checks:

- `entrySpawn` and `bossCenter` are walkable and connected.
- Which outer rooms are **mandatory** (blocking the room disconnects Entry → Boss), **optional**, or **unreachable**.
- Every wall stays inside `plan.bounds`.
- Every enemy, relic, boost, forage spot, fountain, and lore stone has `0` wall drift and no non-boss enemy sits inside the Boss Room.

## 5. Lock it in with unit tests

Add/update the floor's test in `__tests__/towerRoomLayouts.test.ts` using `auditRadialFloorPlan` (asserting `optionalRoomIds: []` for strict all-rooms floors, `unreachableRoomIds: []`, and `spawnViolations: []`), then run:

```bash
bun test packages/frontend/src/components/the-wanderers/__tests__/towerRoomLayouts.test.ts
bun test packages/frontend/src/components/the-wanderers/__tests__/zonesAndBossArenas.test.ts
```

## Rendering & minimap parity invariants (already wired)

All floors registered in `RADIAL_FLOOR_PLANS` automatically get:

- Full `[-48, 48]` floor ground & exterior sky void cutout (`GridPlaneCanvas.tsx`: `buildTerrainCache`, `drawTowerExteriorVoid`, `drawBiomeWallsAndArches`).
- Pixel-exact minimap walls, room role shading, and dashed doorways (`MiniMap.tsx`), skipping legacy `WILDS_ROOMS` and `WILDS_DIVIDER_GATES`.
- Decor clearance around radial walls and doorways (`worldMap.ts`: `isBlockedForDecor`).
