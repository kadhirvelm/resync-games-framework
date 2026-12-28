import { describe, expect, it } from "bun:test";
import { playMovementCastSound } from "../audio/combatSounds";
import {
  THE_WANDERERS_AUDIO_IDS,
  type TheWanderersAudioId,
} from "../data/audio";
import {
  type ActiveChainPhantom,
  pickChainPhantomTarget,
  stepChainPhantoms,
} from "../logic/chainPhantoms";
import { emberSkills } from "../logic/evolutionSkillDefs/ember";
import { createInitialGameplayState } from "../logic/gameplayLoop";
import type { EnemyInstance } from "../logic/gameplayTypes";
import {
  createPillarFormation,
  stepPillarFormations,
} from "../logic/pillarFormation";
import { createSkyBarrage, stepSkyBarrages } from "../logic/skyBarrage";

function makeEnemy(
  id: string,
  x: number,
  y: number,
  health = 100,
): EnemyInstance {
  const base = createInitialGameplayState();
  const template = base.enemies[0];
  if (!template) throw new Error("Expected at least one initial enemy");
  return {
    ...template,
    health,
    id,
    maxHealth: health,
    position: { x, y },
  };
}

describe("reusable evolution combat foundations", () => {
  it("skyBarrage supports non-fire affinities, stationary anchors, and custom status/VFX", () => {
    const storm = createSkyBarrage({
      affinity: "frost",
      baseFireballs: 4,
      baseIntervalSeconds: 0.2,
      baseRadius: 5,
      center: { x: 10, y: 4 },
      circleVfx: "evo-blizzard",
      color: "#38bdf8",
      consumedEchoCount: 2,
      durationSeconds: 2,
      extraFireballsPerEcho: 2,
      extraRadiusPerEcho: 0.5,
      fireballScale: 0.3,
      followCaster: false,
      id: "frost-hailstorm",
      impactCue: "evo-shards",
      impactRadius: 1.5,
      impactVfx: "evo-frost-star",
      intervalReductionPerEcho: 0.03,
      projectileVfx: "evo-crystal",
      seed: 42,
      status: { kind: "chill", power: 0.35, seconds: 2.5 },
    });

    expect(storm.affinity).toBe("frost");
    expect(storm.totalFireballs).toBe(8);
    expect(storm.radius).toBe(6);
    expect(storm.followCaster).toBe(false);

    let barrages = [storm];
    const allImpacts = [];
    for (let i = 0; i < 40; i += 1) {
      // Player moves far away, but stationary barrage stays anchored at (10, 4)
      const res = stepSkyBarrages(barrages, 0.1, { x: 50, y: 50 }, []);
      barrages = res.firestorms;
      allImpacts.push(...res.impacts);
    }

    expect(allImpacts.length).toBe(8);
    expect(allImpacts[0]?.affinity).toBe("frost");
    expect(allImpacts[0]?.impactCue).toBe("evo-shards");
    expect(allImpacts[0]?.status?.kind).toBe("chill");
    for (const impact of allImpacts) {
      expect(
        Math.hypot(impact.point.x - 10, impact.point.y - 4),
      ).toBeLessThanOrEqual(6.1);
    }
  });

  it("pillarFormation rises, fires element-agnostic shots at nearby enemies, and sinks cleanly", () => {
    const formation = createPillarFormation({
      affinity: "frost",
      center: { x: 0, y: 0 },
      color: "#38bdf8",
      durationSeconds: 3,
      fireballScale: 0.2,
      fireIntervalSeconds: 0.5,
      fireRange: 8,
      id: "frost-crown",
      pillarCount: 3,
      pillarVfx: "evo-ice-spires",
      projectileVfx: "evo-crystal",
      shotCue: "evo-shards",
      status: { kind: "chill", power: 0.3, seconds: 2 },
    });

    expect(formation.pillars).toHaveLength(3);
    // Center pillar is tallest; flanks step shorter
    expect(formation.pillars[0]!.heightScale).toBeGreaterThan(
      formation.pillars[1]!.heightScale,
    );

    const enemy = makeEnemy("e1", 4, 0);
    let crowns = [formation];
    const allShots = [];
    for (let i = 0; i < 35; i += 1) {
      const res = stepPillarFormations(crowns, 0.1, [enemy]);
      crowns = res.crowns;
      allShots.push(...res.shots);
    }

    expect(crowns).toHaveLength(0);
    expect(allShots.length).toBeGreaterThanOrEqual(3);
    expect(allShots[0]?.affinity).toBe("frost");
    expect(allShots[0]?.shotCue).toBe("evo-shards");
    expect(allShots[0]?.projectileVfx).toBe("evo-crystal");
    expect(allShots[0]?.status?.kind).toBe("chill");
  });

  it("chainPhantoms bounces between distinct enemies without repeating and fizzles when alone", () => {
    const e1 = makeEnemy("e1", 2, 0);
    const e2 = makeEnemy("e2", 5, 0);
    expect(pickChainPhantomTarget([e1, e2], { x: 2, y: 0 }, 8, "e1")?.id).toBe(
      "e2",
    );

    const phantom: ActiveChainPhantom = {
      affinity: "frost",
      burnSeconds: 3,
      burnStackRatio: 0.1,
      color: "#38bdf8",
      damageScale: 0.25,
      facing: 1,
      hitCue: "evo-crystal-pop",
      hopArcHeight: 1.2,
      hopDuration: 0.2,
      hopElapsed: 0,
      hopFrom: { x: 0, y: 0 },
      hopSpeed: 10,
      hopsRemaining: 3,
      hopTo: { x: 2, y: 0 },
      id: "p1",
      pauseSeconds: 0,
      popVfx: "evo-frost-star",
      position: { x: 0, y: 0 },
      remainingSeconds: 5,
      searchRadius: 8,
      statusKind: "chill",
      targetEnemyId: "e1",
      trail: [],
      vfx: "evo-crystal",
      visualHeight: 0,
    };

    let phantoms = [phantom];
    const hitTargets: string[] = [];
    for (let i = 0; i < 20; i += 1) {
      const res = stepChainPhantoms(phantoms, 0.1, { x: 0, y: 0 }, [e1, e2]);
      phantoms = res.phantoms;
      for (const hit of res.hits) {
        hitTargets.push(hit.targetEnemyId);
        expect(hit.statusKind).toBe("chill");
        expect(hit.hitCue).toBe("evo-crystal-pop");
      }
    }

    expect(hitTargets).toEqual(["e1", "e2", "e1"]);
    expect(phantoms).toHaveLength(0);
  });

  it("every Firepath movement plays a fiery cast sound instead of generic dodge", () => {
    for (const formId of Object.keys(emberSkills)) {
      const abilityId = `evo-move-${formId}`;
      const played: TheWanderersAudioId[] = [];
      playMovementCastSound(abilityId, (id) => {
        played.push(id);
      });
      expect(played).not.toContain(THE_WANDERERS_AUDIO_IDS.dodge);
    }
  });
});
