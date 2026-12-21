"use client";

import {
  FastForward,
  Hammer,
  Pause,
  Play,
  RotateCcw,
  ShieldAlert,
  Zap,
} from "lucide-react";
import {
  useCallback,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
} from "react";
import type { GroundHazard } from "../../logic/abilities";
import {
  BOSS_ATTACK_GEOMETRY,
  BOSS_SIGNATURE_ATTACK_CATALOG,
  type BossConstructBlueprint,
  createBossWardPylonBlueprint,
  createInitialBossRuntime,
  evaluateBossIncomingHit,
  getActiveBossPhase,
  projectBossPhaseToEnemyConstruct,
  stepBossEncounter,
} from "../../logic/bossLab";
import { phaseStart } from "../../logic/bossLab/phaseEditor";
import {
  createInitialBehaviorRuntime,
  ENEMY_MOVEMENT_CATALOG,
  evaluateIncomingDamageTraits,
  pointToSegmentDistance,
} from "../../logic/enemyLab";
import type {
  ActiveAttackEffect,
  EnemyInstance,
  EnemyProjectile,
  FloatingText,
} from "../../logic/gameplayLoop";
import {
  DUMMY_CHARACTER_SRC,
  type GridPoint,
  type WorldCamera,
} from "../../logic/wandererSimulation";
import styles from "../../TheWanderersExperience.module.scss";
import labStyles from "../enemyLab/EnemyLab.module.scss";
import {
  drawAttackEffects,
  drawEnemy,
  drawEnemyProjectiles,
  drawFloatingTexts,
  drawGroundHazards,
} from "../gameplayCanvasRenderer";

type PreviewHeroMode = "approaching" | "dummy" | "safe-seeker" | "strafing";

interface BossStudyCanvasProps {
  phaseIndex: number;
  onSelectPhase: (index: number) => void;
  blueprint: BossConstructBlueprint;
  /** Optional trigger from the editor's "Test this move" button to fire a specific slot immediately. */
  previewSlotTrigger?: {
    nonce: number;
    phaseIndex: number;
    slotIndex: number;
  } | null;
}

const ARENA_ASPECT = 0.68;
const ARENA_HALF_W = 7.4;
const ARENA_HALF_H = 4.9;
const PREVIEW_HERO_MAX_HP = 150;

function clampArena(pt: GridPoint): GridPoint {
  return {
    x: Math.max(-ARENA_HALF_W, Math.min(ARENA_HALF_W, pt.x)),
    y: Math.max(-ARENA_HALF_H, Math.min(ARENA_HALF_H, pt.y)),
  };
}

interface PreviewBossSimState {
  adds: EnemyInstance[];
  boss: EnemyInstance;
  effects: ActiveAttackEffect[];
  floatingTexts: FloatingText[];
  hazards: GroundHazard[];
  heroDamageTaken: number;
  heroHealth: number;
  heroHits: number;
  heroInvulnSeconds: number;
  heroPos: GridPoint;
  heroSlowRatio: number;
  heroSlowSeconds: number;
  nextId: { value: number };
  projectiles: EnemyProjectile[];
  timeSeconds: number;
}

/** Create a fresh isolated arena for a phase entry or a single move rehearsal. */
function buildInitialBossPreview(
  blueprint: BossConstructBlueprint,
  phaseIndex: number,
  slot?: number,
): PreviewBossSimState {
  const { health, ...start } = phaseStart(
    blueprint,
    phaseIndex,
    slot !== undefined,
  );
  const projected = projectBossPhaseToEnemyConstruct(blueprint, phaseIndex);
  const boss: EnemyInstance = {
    attackCooldownSeconds: 0.75,
    behaviorState: createInitialBehaviorRuntime(projected, 1, 0),
    bleedDamagePerSecond: 0,
    bleedRemainingSeconds: 0,
    bleedTickAccumulator: 0,
    bossConstruct: blueprint,
    bossRuntime: {
      ...createInitialBossRuntime(),
      ...start,
      nextSlotIndex: slot ?? 0,
    },
    burnDamagePerSecond: 0,
    burnRemainingSeconds: 0,
    burnTickAccumulator: 0,
    chillRemainingSeconds: 0,
    confusionBuildup: 0,
    confusionRemainingSeconds: 0,
    construct: projected,
    facing: -1,
    health,
    hitFlashSeconds: 0,
    hitRecoilDir: { x: 0, y: 0 },
    homePoint: { x: 0, y: 0 },
    id: "preview-boss",
    isAlpha: false,
    isBoss: true,
    kind: "meadow-boss",
    marks: [],
    maxHealth: blueprint.stats.maxHealth,
    name: blueprint.name,
    patrolPhase: 0,
    poisonDamagePerSecond: 0,
    poisonRemainingSeconds: 0,
    poisonStacks: 0,
    poisonTickAccumulator: 0,
    position: { x: 2.2, y: 0 },
    ring: 3,
    stunRemainingSeconds: 0,
    telegraphRemainingSeconds: 0,
    telegraphTarget: null,
    velocity: { x: 0, y: 0 },
  };
  return {
    adds: [],
    boss,
    effects: [],
    floatingTexts: [],
    hazards: [],
    heroDamageTaken: 0,
    heroHealth: PREVIEW_HERO_MAX_HP,
    heroHits: 0,
    heroInvulnSeconds: 0,
    heroPos: { x: -3.2, y: 0 },
    heroSlowRatio: 0,
    heroSlowSeconds: 0,
    nextId: { value: 1 },
    projectiles: [],
    timeSeconds: 0,
  };
}

function recordHeroHit(sim: PreviewBossSimState, damage: number): void {
  if (sim.heroInvulnSeconds > 0) return;
  sim.heroInvulnSeconds = 0.25;
  sim.heroHits += 1;
  sim.heroDamageTaken += damage;
  sim.heroHealth = Math.max(0, sim.heroHealth - damage);
  sim.floatingTexts.push({
    color: "#ef4444",
    durationSeconds: 0.75,
    emphasis: "player-hurt",
    id: `hft-${sim.nextId.value++}`,
    point: { x: sim.heroPos.x, y: sim.heroPos.y + 0.45 },
    remainingSeconds: 0.75,
    text: `-${damage}`,
  });
  if (sim.heroHealth <= 0) {
    sim.heroHealth = PREVIEW_HERO_MAX_HP;
  }
}

function spawnPreviewPylons(sim: PreviewBossSimState, count: number): string[] {
  const bp = sim.boss.bossConstruct;
  if (!bp) return [];
  const pylonBp = createBossWardPylonBlueprint(bp);
  const ids: string[] = [];
  for (let i = 0; i < count; i += 1) {
    const angle = -Math.PI / 2 + (i * Math.PI * 2) / Math.max(1, count);
    const pt = clampArena({
      x:
        sim.boss.position.x +
        Math.cos(angle) * BOSS_ATTACK_GEOMETRY.pylonSpawnRadius,
      y:
        sim.boss.position.y +
        Math.sin(angle) * BOSS_ATTACK_GEOMETRY.pylonSpawnRadius,
    });
    const idNum = sim.nextId.value++;
    const id = `preview-pylon-${idNum}`;
    ids.push(id);
    sim.adds.push({
      attackCooldownSeconds: 2.0,
      behaviorState: createInitialBehaviorRuntime(pylonBp, idNum, 1),
      bleedDamagePerSecond: 0,
      bleedRemainingSeconds: 0,
      bleedTickAccumulator: 0,
      burnDamagePerSecond: 0,
      burnRemainingSeconds: 0,
      burnTickAccumulator: 0,
      chillRemainingSeconds: 0,
      confusionBuildup: 0,
      confusionRemainingSeconds: 0,
      construct: pylonBp,
      facing: 1,
      health: pylonBp.stats.maxHealth,
      hitFlashSeconds: 0,
      hitRecoilDir: { x: 0, y: 0 },
      homePoint: { ...pt },
      id,
      isAlpha: false,
      isBoss: false,
      kind: pylonBp.baseKind,
      marks: [],
      maxHealth: pylonBp.stats.maxHealth,
      name: "Ward Pylon",
      patrolPhase: 0,
      poisonDamagePerSecond: 0,
      poisonRemainingSeconds: 0,
      poisonStacks: 0,
      poisonTickAccumulator: 0,
      position: pt,
      ring: 3,
      stunRemainingSeconds: 0,
      telegraphRemainingSeconds: 0,
      telegraphTarget: null,
      velocity: { x: 0, y: 0 },
    });
  }
  return ids;
}

/**
 * Interactive Live Boss Arena Preview inside the Boss Lab modal.
 * Runs the real `stepBossEncounter` loop with segmented phase HP bar, Tethered Ward Pylons,
 * Safe-Spot Cataclysms, Sweeping Lasers, Shockwave Rings, and Vulnerable Punish Windows.
 * @param props - Authored boss construct blueprint
 * @returns Interactive canvas preview and encounter controls
 */
export function BossStudyCanvas({
  blueprint,
  phaseIndex,
  onSelectPhase,
  previewSlotTrigger = null,
}: BossStudyCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const heroSpriteRef = useRef<HTMLImageElement | null>(null);
  const simRef = useRef<PreviewBossSimState>(
    buildInitialBossPreview(blueprint, phaseIndex),
  );
  const [paused, setPaused] = useState(false);
  const [heroMode, setHeroMode] = useState<PreviewHeroMode>("safe-seeker");
  const [hudChip, setHudChip] = useState({ key: "active", label: "Ready" });
  const [hudHp, setHudHp] = useState(blueprint.stats.maxHealth);
  const [hudPhaseIdx, setHudPhaseIdx] = useState(0);
  const [hudHeroHp, setHudHeroHp] = useState(PREVIEW_HERO_MAX_HP);
  const [hudCadence, setHudCadence] = useState("0/3 moves");
  const [hudPylonCount, setHudPylonCount] = useState(0);

  const [moveIndex, setMoveIndex] = useState(0);
  /** Restart the selected phase, including its one-time entry effect. */
  const resetPreview = useCallback(() => {
    simRef.current = buildInitialBossPreview(blueprint, phaseIndex);
    setMoveIndex(0);
    setHudChip({ key: "active", label: "Ready" });
    setHudHp(simRef.current.boss.health);
    setHudPhaseIdx(phaseIndex);
    setHudHeroHp(PREVIEW_HERO_MAX_HP);
    setHudCadence(`0/${blueprint.stats.attacksBeforeRecovery} moves`);
    setHudPylonCount(0);
  }, [blueprint, phaseIndex]);

  // Follow damage-driven transitions without replaying their entry attacks twice.
  const followedPhase = useRef<number | null>(null);
  const followPhase = useEffectEvent((index: number) => {
    if (index === phaseIndex) return;
    followedPhase.current = index;
    onSelectPhase(index);
  });
  useEffect(() => {
    if (
      followedPhase.current !== phaseIndex ||
      simRef.current.boss.bossConstruct !== blueprint
    )
      resetPreview();
    followedPhase.current = null;
  }, [resetPreview, blueprint, phaseIndex]);

  useEffect(() => {
    const img = new Image();
    img.src = DUMMY_CHARACTER_SRC;
    heroSpriteRef.current = img;
  }, []);

  const consumed = useRef(previewSlotTrigger);
  useEffect(() => {
    if (!previewSlotTrigger || previewSlotTrigger === consumed.current) return;
    consumed.current = previewSlotTrigger;
    const sim = buildInitialBossPreview(
      blueprint,
      previewSlotTrigger.phaseIndex,
      previewSlotTrigger.slotIndex,
    );
    sim.boss.telegraphRemainingSeconds =
      sim.boss.construct?.stats.telegraphSeconds ??
      blueprint.stats.telegraphSeconds;
    sim.boss.telegraphTarget = { ...sim.heroPos };
    simRef.current = sim;
    setMoveIndex(previewSlotTrigger.slotIndex);
    setPaused(false);
  }, [previewSlotTrigger, blueprint]);

  /** Skip only the wait, so the normal wind-up and impact still run. */
  const handleFireNextAttack = () => {
    const sim = simRef.current;
    const br = sim.boss.bossRuntime;
    if (!br || br.activeMechanic || sim.boss.telegraphRemainingSeconds > 0)
      return;
    sim.boss = {
      ...sim.boss,
      bossRuntime: { ...br, vulnerableRemainingSeconds: 0 },
      stunRemainingSeconds: 0,
      telegraphRemainingSeconds:
        sim.boss.construct?.stats.telegraphSeconds ??
        blueprint.stats.telegraphSeconds,
      telegraphTarget: { ...sim.heroPos },
    };
    setPaused(false);
  };

  const handleHitBoss = () => {
    const sim = simRef.current;
    const bp = sim.boss.bossConstruct;
    const br = sim.boss.bossRuntime;
    const ec = sim.boss.construct;
    const bs = sim.boss.behaviorState;
    if (!bp || !br || !ec || !bs) return;

    const incomingAngle = Math.atan2(
      sim.heroPos.y - sim.boss.position.y,
      sim.heroPos.x - sim.boss.position.x,
    );
    const bossEval = evaluateBossIncomingHit(bp, br, incomingAngle);
    if (bossEval.feedbackText) {
      sim.floatingTexts.push({
        color: bossEval.feedbackColor,
        durationSeconds: 0.9,
        emphasis: "heavy",
        id: `bft-${sim.nextId.value++}`,
        point: { x: sim.boss.position.x, y: sim.boss.position.y + 0.65 },
        remainingSeconds: 0.9,
        text: bossEval.feedbackText,
      });
    }
    if (bossEval.absorbed) return;

    const nextBr = {
      ...br,
      postureMeter: bossEval.nextPostureMeter ?? br.postureMeter,
      vulnerableRemainingSeconds: bossEval.postureBroken
        ? Math.max(br.vulnerableRemainingSeconds, 2.4)
        : br.vulnerableRemainingSeconds,
    };

    const scaledDmg = Math.round(35 * bossEval.damageMultiplier);
    const traitRes = evaluateIncomingDamageTraits(
      ec,
      bs,
      scaledDmg,
      sim.heroPos,
      sim.boss.position,
      sim.boss.stunRemainingSeconds > 0,
    );
    if (traitRes.feedbackText) {
      sim.floatingTexts.push({
        color: traitRes.feedbackColor,
        durationSeconds: 0.85,
        emphasis: "heavy",
        id: `bft-${sim.nextId.value++}`,
        point: { x: sim.boss.position.x, y: sim.boss.position.y + 0.45 },
        remainingSeconds: 0.85,
        text: traitRes.feedbackText,
      });
    }
    if (traitRes.absorbed) {
      sim.boss = { ...sim.boss, behaviorState: traitRes.nextRuntime };
      return;
    }

    const hasPendingRebirth =
      bp.phases.slice(1).some((p) => p.transition === "rebirth-bar") &&
      !br.rebirthTriggered;
    const minHp = hasPendingRebirth ? 1 : 5;
    const nextHp = Math.max(minHp, sim.boss.health - traitRes.finalDamage);
    sim.floatingTexts.push({
      color: br.vulnerableRemainingSeconds > 0 ? "#facc15" : "#ef4444",
      durationSeconds: 0.75,
      emphasis: "heavy",
      id: `bft-${sim.nextId.value++}`,
      point: { ...sim.boss.position },
      remainingSeconds: 0.75,
      text: `-${traitRes.finalDamage}`,
    });
    sim.boss = {
      ...sim.boss,
      behaviorState: traitRes.nextRuntime,
      bossRuntime: nextBr,
      health: nextHp,
      hitFlashSeconds: 0.16,
    };
  };

  const handleBreakPylon = () => {
    const sim = simRef.current;
    if (sim.adds.length === 0) return;
    const broken = sim.adds[0];
    sim.adds = sim.adds.slice(1);
    if (broken) {
      sim.effects.push({
        affinity: null,
        angle: 0,
        color: "#eab308",
        durationSeconds: 0.38,
        id: `pylonbreak-${sim.nextId.value++}`,
        kind: "nova",
        origin: { ...broken.position },
        radius: 1.5,
        remainingSeconds: 0.38,
      });
    }
  };

  useEffect(() => {
    let rafId = 0;
    let lastTs = performance.now();
    let hudTimer = 0;

    const camera: WorldCamera = {
      deadzoneHeight: 0,
      deadzoneWidth: 0,
      lerpX: 1,
      lerpY: 1,
      pixelsPerUnit: 30,
      roundPixels: true,
      x: 0,
      y: 0,
      zoom: 1,
    };

    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;
      const sim = simRef.current;

      if (!paused) {
        sim.timeSeconds += dt;
        sim.heroInvulnSeconds = Math.max(0, sim.heroInvulnSeconds - dt);
        sim.heroSlowSeconds = Math.max(0, sim.heroSlowSeconds - dt);
        const heroSpeedMult =
          sim.heroSlowSeconds > 0 ? Math.max(0.25, 1 - sim.heroSlowRatio) : 1;

        // Move preview hero (including auto-running into green Safe Spot when `safe-seeker` is active!)
        const activeMech = sim.boss.bossRuntime?.activeMechanic;
        if (
          heroMode === "safe-seeker" &&
          activeMech?.kind === "safe-zone-cataclysm"
        ) {
          const dx = activeMech.safeCenter.x - sim.heroPos.x;
          const dy = activeMech.safeCenter.y - sim.heroPos.y;
          const d = Math.hypot(dx, dy);
          if (d > 0.25) {
            sim.heroPos = clampArena({
              x: sim.heroPos.x + (dx / d) * 3.8 * heroSpeedMult * dt,
              y: sim.heroPos.y + (dy / d) * 3.8 * heroSpeedMult * dt,
            });
          }
        } else if (heroMode === "strafing" || heroMode === "safe-seeker") {
          sim.heroPos = clampArena({
            x:
              -3.1 +
              Math.cos(sim.timeSeconds * 0.9) *
                1.35 *
                (0.55 + 0.45 * heroSpeedMult),
            y:
              Math.sin(sim.timeSeconds * 1.25) *
              2.3 *
              (0.55 + 0.45 * heroSpeedMult),
          });
        } else if (heroMode === "approaching") {
          const dx = sim.boss.position.x - sim.heroPos.x;
          const dy = sim.boss.position.y - sim.heroPos.y;
          const d = Math.hypot(dx, dy);
          if (d > 2.0) {
            sim.heroPos = clampArena({
              x: sim.heroPos.x + (dx / d) * 2.1 * heroSpeedMult * dt,
              y: sim.heroPos.y + (dy / d) * 2.1 * heroSpeedMult * dt,
            });
          }
        } else {
          sim.heroPos = { x: -3.2, y: 0 };
        }

        // Step Boss Encounter
        const boss = sim.boss;
        if (boss.bossConstruct && boss.bossRuntime && boss.behaviorState) {
          const livingIds = new Set(sim.adds.map((a) => a.id));
          const step = stepBossEncounter({
            attackCooldownSeconds: boss.attackCooldownSeconds,
            behaviorState: boss.behaviorState,
            boss: boss.bossConstruct,
            bossPos: boss.position,
            bossRuntime: boss.bossRuntime,
            dt,
            facing: boss.facing,
            health: boss.health,
            homePoint: boss.homePoint,
            livingEnemyIds: livingIds,
            maxHealth: boss.maxHealth,
            nextIdRef: sim.nextId,
            patrolPhase: boss.patrolPhase + dt * 0.6,
            playerPos: sim.heroPos,
            resolveCollision: clampArena,
            speedMult: 1,
            stunRemainingSeconds: Math.max(0, boss.stunRemainingSeconds - dt),
            telegraphRemainingSeconds: boss.telegraphRemainingSeconds,
            telegraphTarget: boss.telegraphTarget,
          });

          if (
            step.playerPullDisplacement.x !== 0 ||
            step.playerPullDisplacement.y !== 0
          ) {
            sim.heroPos = clampArena({
              x: sim.heroPos.x + step.playerPullDisplacement.x,
              y: sim.heroPos.y + step.playerPullDisplacement.y,
            });
          }

          if (
            step.bossRuntime.activePhaseIndex !==
            boss.bossRuntime.activePhaseIndex
          )
            followPhase(step.bossRuntime.activePhaseIndex);
          const newPylonIds =
            step.spawnPylonCount > 0
              ? spawnPreviewPylons(sim, step.spawnPylonCount)
              : [];
          if (step.phaseTransitionBanner) {
            sim.floatingTexts.push({
              color: boss.bossConstruct.accentColor,
              durationSeconds: 1.3,
              emphasis: "heavy",
              id: `btransft-${sim.nextId.value++}`,
              point: { x: step.position.x, y: step.position.y + 0.85 },
              remainingSeconds: 1.3,
              text: step.phaseTransitionBanner,
            });
          }

          sim.boss = {
            ...boss,
            attackCooldownSeconds: step.attackCooldownSeconds,
            behaviorState: step.behaviorState,
            bossRuntime: {
              ...step.bossRuntime,
              pylonEnemyIds: [
                ...step.bossRuntime.pylonEnemyIds,
                ...newPylonIds,
              ],
            },
            construct: step.enemyConstruct,
            facing: step.facing,
            health: step.health,
            hitFlashSeconds: Math.max(0, boss.hitFlashSeconds - dt),
            patrolPhase: boss.patrolPhase + dt * 0.6,
            position: step.position,
            stunRemainingSeconds: step.stunRemainingSeconds,
            telegraphRemainingSeconds: step.telegraphRemainingSeconds,
            telegraphTarget: step.telegraphTarget,
          };

          sim.projectiles.push(...step.projectiles);
          sim.hazards.push(...step.groundHazards);
          sim.effects.push(...step.effects);
          for (const burst of step.aoeBursts) {
            if (
              Math.hypot(
                sim.heroPos.x - burst.center.x,
                sim.heroPos.y - burst.center.y,
              ) <=
              burst.radius + 0.35
            ) {
              recordHeroHit(sim, burst.damage);
            }
          }
          for (const beam of step.beamStrikes) {
            if (
              pointToSegmentDistance(sim.heroPos, beam.origin, beam.endPoint) <=
              beam.width * 0.55 + 0.35
            ) {
              recordHeroHit(sim, beam.damage);
            }
          }
        }

        // Step projectiles
        const nextProjs: EnemyProjectile[] = [];
        for (const proj of sim.projectiles) {
          const rem = proj.remainingSeconds - dt;
          if (rem <= 0) continue;
          const nextPos = {
            x: proj.position.x + proj.velocity.x * dt,
            y: proj.position.y + proj.velocity.y * dt,
          };
          if (
            pointToSegmentDistance(sim.heroPos, proj.position, nextPos) <=
            proj.radius + 0.42
          ) {
            recordHeroHit(sim, proj.damage);
            if (proj.slowRatio && proj.slowRatio > 0) {
              sim.heroSlowRatio = Math.max(sim.heroSlowRatio, proj.slowRatio);
              sim.heroSlowSeconds = Math.max(
                sim.heroSlowSeconds,
                proj.slowDurationSeconds ?? 2.0,
              );
              sim.floatingTexts.push({
                color: "#64748b",
                durationSeconds: 0.85,
                emphasis: "heavy",
                id: `wft-${sim.nextId.value++}`,
                point: { x: sim.heroPos.x, y: sim.heroPos.y + 0.65 },
                remainingSeconds: 0.85,
                text: "WEBBED!",
              });
            }
            if (!proj.piercing) continue;
          }
          nextProjs.push({ ...proj, position: nextPos, remainingSeconds: rem });
        }
        sim.projectiles = nextProjs;

        // Step ground hazards
        const nextHazards: GroundHazard[] = [];
        for (const haz of sim.hazards) {
          const rem = haz.remainingSeconds - dt;
          if (rem <= 0) continue;
          if (
            (haz.kind === "web" || (haz.slowRatio ?? 0) > 0) &&
            Math.hypot(
              sim.heroPos.x - haz.position.x,
              sim.heroPos.y - haz.position.y,
            ) <=
              haz.radius + 0.35
          ) {
            sim.heroSlowRatio = Math.max(
              sim.heroSlowRatio,
              haz.slowRatio ?? 0.5,
            );
            sim.heroSlowSeconds = Math.max(sim.heroSlowSeconds, 0.55);
          }
          let acc = haz.tickAccumulator + dt;
          if (acc >= haz.tickIntervalSeconds) {
            acc -= haz.tickIntervalSeconds;
            if (
              Math.hypot(
                sim.heroPos.x - haz.position.x,
                sim.heroPos.y - haz.position.y,
              ) <=
              haz.radius + 0.35
            ) {
              recordHeroHit(sim, haz.damagePerTick);
            }
          }
          nextHazards.push({
            ...haz,
            remainingSeconds: rem,
            tickAccumulator: acc,
          });
        }
        sim.hazards = nextHazards;
        sim.effects = sim.effects
          .map((e) => ({ ...e, remainingSeconds: e.remainingSeconds - dt }))
          .filter((e) => e.remainingSeconds > 0);
        sim.floatingTexts = sim.floatingTexts
          .map((f) => ({ ...f, remainingSeconds: f.remainingSeconds - dt }))
          .filter((f) => f.remainingSeconds > 0);

        hudTimer += dt;
        if (hudTimer >= 0.1) {
          hudTimer = 0;
          const br = sim.boss.bossRuntime;
          const bp = sim.boss.bossConstruct;
          if (br && bp) {
            let chip = {
              key: "active",
              label: `Phase ${br.activePhaseIndex + 1}`,
            };
            if (br.pylonEnemyIds.length > 0) {
              chip = {
                key: "stone-shell",
                label: `Shielded · ${br.pylonEnemyIds.length} Pylons`,
              };
            } else if (br.vulnerableRemainingSeconds > 0) {
              chip = {
                key: "stone-shell",
                label: `Vulnerable +35% (${br.vulnerableRemainingSeconds.toFixed(1)}s)`,
              };
            } else if (br.activeMechanic) {
              chip = {
                key: "leaping",
                label:
                  BOSS_SIGNATURE_ATTACK_CATALOG[br.activeMechanic.kind].label,
              };
            } else if (sim.boss.telegraphRemainingSeconds > 0) {
              chip = { key: "telegraph", label: "Winding up" };
            }
            if (chip.key === "active") chip.label = "Ready";
            setHudChip(chip);
            setHudHp(Math.round(sim.boss.health));
            setHudPhaseIdx(br.activePhaseIndex);
            const count = getActiveBossPhase(bp, br.activePhaseIndex)
              .attackSlots.length;
            setMoveIndex(
              br.activeMechanic
                ? (br.nextSlotIndex + count - 1) % count
                : br.nextSlotIndex,
            );
            setHudHeroHp(Math.round(sim.heroHealth));
            setHudPylonCount(br.pylonEnemyIds.length);
            setHudCadence(
              br.vulnerableRemainingSeconds > 0
                ? `OPEN ${br.vulnerableRemainingSeconds.toFixed(1)}s!`
                : `${br.attacksSinceRecovery}/${bp.stats.attacksBeforeRecovery} moves`,
            );
          }
        }
      }

      // Render crisp arena + segmented Boss HP bar
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext("2d");
      if (canvas && ctx) {
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        const cssW = Math.max(240, canvas.clientWidth);
        const cssH = Math.round(cssW * ARENA_ASPECT);
        if (
          canvas.width !== Math.round(cssW * dpr) ||
          canvas.height !== Math.round(cssH * dpr)
        ) {
          canvas.width = Math.round(cssW * dpr);
          canvas.height = Math.round(cssH * dpr);
          canvas.style.height = `${cssH}px`;
        }
        camera.pixelsPerUnit = cssW / (ARENA_HALF_W * 2 + 1.0);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, cssW, cssH);

        drawGroundHazards(
          ctx,
          sim.hazards,
          camera,
          cssW,
          cssH,
          sim.timeSeconds,
        );

        // Draw Ward Pylons / adds
        const allActors = [sim.boss, ...sim.adds];
        for (const add of sim.adds) {
          drawEnemy(
            ctx,
            add,
            camera,
            cssW,
            cssH,
            sim.timeSeconds,
            false,
            allActors,
          );
        }

        // Draw Hero
        const heroPx = {
          x: cssW / 2 + sim.heroPos.x * camera.pixelsPerUnit,
          y: cssH / 2 + sim.heroPos.y * camera.pixelsPerUnit,
        };
        ctx.fillStyle = "rgba(38, 51, 73, 0.18)";
        ctx.beginPath();
        ctx.ellipse(heroPx.x, heroPx.y + 4, 12, 4.5, 0, 0, Math.PI * 2);
        ctx.fill();
        const sprite = heroSpriteRef.current;
        if (sprite?.complete && sprite.naturalWidth > 0) {
          const h = camera.pixelsPerUnit * 1.4;
          const w = h * (sprite.naturalWidth / sprite.naturalHeight);
          ctx.drawImage(sprite, heroPx.x - w / 2, heroPx.y - h + 4, w, h);
        }
        // Subtle silver silk slow ring when hero is webbed
        if (sim.heroSlowSeconds > 0) {
          ctx.save();
          ctx.strokeStyle = "#64748b";
          ctx.lineWidth = 2.6;
          ctx.setLineDash([4, 3]);
          ctx.beginPath();
          ctx.ellipse(heroPx.x, heroPx.y + 3, 18, 9, 0, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }

        // Draw Boss + encounter overlays (lasers, shockwaves, safe-spot, tethers)
        drawEnemy(
          ctx,
          sim.boss,
          camera,
          cssW,
          cssH,
          sim.timeSeconds,
          true,
          allActors,
        );
        drawAttackEffects(ctx, sim.effects, camera, cssW, cssH);
        drawEnemyProjectiles(ctx, sim.projectiles, camera, cssW, cssH);
        drawFloatingTexts(ctx, sim.floatingTexts, camera, cssW, cssH);

        // Draw Eclipse Spotlight darkness overlay when `spotlight-darkness` is active in Phase 2+
        const bp = sim.boss.bossConstruct;
        const br = sim.boss.bossRuntime;
        if (
          bp?.bossTraits.includes("spotlight-darkness") &&
          br &&
          br.activePhaseIndex >= 1
        ) {
          ctx.save();
          const grad = ctx.createRadialGradient(
            heroPx.x,
            heroPx.y,
            camera.pixelsPerUnit * 1.4,
            heroPx.x,
            heroPx.y,
            camera.pixelsPerUnit * 5.2,
          );
          grad.addColorStop(0, "rgba(15, 23, 42, 0)");
          grad.addColorStop(1, "rgba(15, 23, 42, 0.58)");
          ctx.fillStyle = grad;
          ctx.fillRect(0, 0, cssW, cssH);
          ctx.restore();
        }

        // Draw segmented Boss Health Bar (+ optional Sekiro Posture Bar) across top of arena
        if (bp) {
          const barW = cssW - 36;
          const barH = 10;
          const barX = 18;
          const barY = 12;
          const hpRatio = Math.max(
            0,
            Math.min(1, sim.boss.health / Math.max(1, sim.boss.maxHealth)),
          );
          ctx.fillStyle = "rgba(24, 33, 51, 0.85)";
          ctx.beginPath();
          ctx.roundRect(barX - 2, barY - 2, barW + 4, barH + 4, 6);
          ctx.fill();

          ctx.fillStyle = "#334155";
          ctx.beginPath();
          ctx.roundRect(barX, barY, barW, barH, 4);
          ctx.fill();

          ctx.fillStyle = bp.accentColor;
          ctx.beginPath();
          ctx.roundRect(barX, barY, barW * hpRatio, barH, 4);
          ctx.fill();

          // Phase threshold tick marks
          for (const ph of bp.phases.slice(1)) {
            if (ph.transition === "rebirth-bar") continue;
            const tx = barX + (barW * ph.triggerHpPercent) / 100;
            ctx.strokeStyle = "#fffaf0";
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(tx, barY - 1);
            ctx.lineTo(tx, barY + barH + 1);
            ctx.stroke();
          }

          // Sekiro Posture Bar right under Boss HP bar
          if (bp.bossTraits.includes("posture-bar") && br) {
            const pY = barY + barH + 5;
            const pH = 5;
            const pRatio = Math.max(0, Math.min(1, br.postureMeter / 100));
            ctx.fillStyle = "rgba(24, 33, 51, 0.8)";
            ctx.beginPath();
            ctx.roundRect(barX, pY, barW, pH, 3);
            ctx.fill();
            if (pRatio > 0) {
              ctx.fillStyle = "#facc15";
              ctx.beginPath();
              ctx.roundRect(barX, pY, barW * pRatio, pH, 3);
              ctx.fill();
            }
          }
        }
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [heroMode, paused]);

  const activePhase = getActiveBossPhase(blueprint, hudPhaseIdx);
  const previewMove =
    activePhase.attackSlots[moveIndex] ?? activePhase.attackSlots[0];
  const firstBossSig = previewMove?.bossSignature;
  const tellText = firstBossSig
    ? BOSS_SIGNATURE_ATTACK_CATALOG[firstBossSig].telegraphCue
    : ENEMY_MOVEMENT_CATALOG[activePhase.movementBehavior].telegraphCue;
  const counterText = firstBossSig
    ? BOSS_SIGNATURE_ATTACK_CATALOG[firstBossSig].counterplay
    : ENEMY_MOVEMENT_CATALOG[activePhase.movementBehavior].counterplay;

  return (
    <section
      aria-label="Live boss arena preview"
      className={`${styles.study} ${labStyles.previewPane}`}
    >
      <div className={labStyles.previewHeader}>
        <strong>Preview · Phase {hudPhaseIdx + 1}</strong>
        <span className={labStyles.phaseChip} data-phase={hudChip.key}>
          {hudChip.label}
        </span>
      </div>

      <canvas aria-label={`${blueprint.name} boss preview`} ref={canvasRef} />

      <div className={labStyles.telemetryStrip}>
        <div className={labStyles.telemetryItem}>
          <span>
            Boss HP · P{hudPhaseIdx + 1}/{blueprint.phases.length}
          </span>
          <strong>
            {hudHp}/{blueprint.stats.maxHealth}
          </strong>
        </div>
        <div className={labStyles.telemetryItem}>
          <span>Your HP</span>
          <strong>
            {hudHeroHp}/{PREVIEW_HERO_MAX_HP}
          </strong>
        </div>
        <div className={labStyles.telemetryItem}>
          <span>Cadence</span>
          <strong>{hudCadence}</strong>
        </div>
      </div>

      <div className={labStyles.previewControlsCard}>
        <div className={labStyles.previewGroup}>
          <span>Run</span>
          <div className={styles.studyTools}>
            <button
              aria-label={paused ? "Play" : "Pause"}
              onClick={() => setPaused((p) => !p)}
              title={paused ? "Play" : "Pause"}
              type="button"
            >
              {paused ? <Play size={14} /> : <Pause size={14} />}
            </button>
            <button
              aria-label="Restart"
              onClick={resetPreview}
              title="Replay selected phase"
              type="button"
            >
              <RotateCcw size={14} />
            </button>
            <button
              onClick={handleFireNextAttack}
              title="Start the next attack with its warning"
              type="button"
            >
              <Zap size={14} /> Start attack
            </button>
            {hudPhaseIdx + 1 < blueprint.phases.length ? (
              <button
                onClick={() => {
                  onSelectPhase(hudPhaseIdx + 1);
                  setPaused(false);
                }}
                title="Edit and preview the next phase"
                type="button"
              >
                <FastForward size={14} /> Next phase
              </button>
            ) : null}
          </div>
        </div>

        <div className={labStyles.previewGroup}>
          <span>You</span>
          <div className={styles.studyTools}>
            {(
              [
                ["safe-seeker", "Smart weave"],
                ["strafing", "Strafe"],
                ["approaching", "Close in"],
                ["dummy", "Stand still"],
              ] as const
            ).map(([mode, label]) => (
              <button
                aria-pressed={heroMode === mode}
                key={mode}
                onClick={() => setHeroMode(mode)}
                type="button"
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className={labStyles.previewGroup}>
          <span>Test</span>
          <div className={styles.studyTools}>
            <button
              onClick={handleHitBoss}
              title="Deal a 35-damage strike to test phases, armor, and +35% Vulnerable bonus"
              type="button"
            >
              <ShieldAlert size={14} /> Hit boss (35)
            </button>
            {hudPylonCount > 0 ? (
              <button
                onClick={handleBreakPylon}
                title="Destroy one Tethered Ward Pylon protecting the boss"
                type="button"
              >
                <Hammer size={14} /> Break pylon ({hudPylonCount})
              </button>
            ) : null}
          </div>
        </div>
      </div>

      <div className={labStyles.previewNote}>
        <p>
          <strong>{previewMove?.label}:</strong> {tellText}
        </p>
        <p>
          <strong>How to beat it:</strong> {counterText}
        </p>
      </div>
    </section>
  );
}
