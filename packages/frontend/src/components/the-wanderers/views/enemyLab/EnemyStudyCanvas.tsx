"use client";

import { Pause, Play, RotateCcw, ShieldAlert, Zap } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import type { GroundHazard } from "../../logic/abilities";
import {
  createInitialBehaviorRuntime,
  ENEMY_MOVEMENT_CATALOG,
  type EnemyConstructBlueprint,
  evaluateIncomingDamageTraits,
  executeEnemyPowerSlot,
  pointToSegmentDistance,
  stepEnemyConstructBehavior,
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
import {
  drawAttackEffects,
  drawEnemy,
  drawEnemyProjectiles,
  drawFloatingTexts,
  drawGroundHazards,
} from "../gameplayCanvasRenderer";
import labStyles from "./EnemyLab.module.scss";

type PreviewHeroMode = "approaching" | "dummy" | "strafing";

interface EnemyStudyCanvasProps {
  blueprint: EnemyConstructBlueprint;
}

const ARENA_ASPECT = 0.68;

/** Player-facing names for each behavior phase shown on the preview chip. */
const PHASE_LABELS: Record<string, string> = {
  active: "Hunting",
  "arming-detonate": "Arming blast!",
  burrowing: "Underground",
  dashing: "Charging",
  disguised: "Disguised",
  emerging: "Erupting",
  leaping: "Airborne",
  recovering: "Recovering · punish!",
  "stone-shell": "Stone shell",
  telegraph: "Winding up",
  teleporting: "Blinking",
};
const ARENA_CENTER: GridPoint = { x: 0, y: 0 };
const ARENA_HALF_W = 6.2;
const ARENA_HALF_H = 4.1;
const PREVIEW_HERO_MAX_HP = 100;

function clampArena(pt: GridPoint): GridPoint {
  return {
    x: Math.max(-ARENA_HALF_W, Math.min(ARENA_HALF_W, pt.x)),
    y: Math.max(-ARENA_HALF_H, Math.min(ARENA_HALF_H, pt.y)),
  };
}

interface PreviewSimState {
  effects: ActiveAttackEffect[];
  enemy: EnemyInstance;
  floatingTexts: FloatingText[];
  hazards: GroundHazard[];
  heroDamageTaken: number;
  heroHealth: number;
  heroHitFlashSeconds: number;
  heroHits: number;
  heroMaxHealth: number;
  heroPos: GridPoint;
  nextId: { value: number };
  projectiles: EnemyProjectile[];
  timeSeconds: number;
}

function buildInitialPreviewState(
  blueprint: EnemyConstructBlueprint,
): PreviewSimState {
  const startPos: GridPoint = { x: 2.6, y: 0 };
  const enemy: EnemyInstance = {
    attackCooldownSeconds: 0.7,
    behaviorState: createInitialBehaviorRuntime(blueprint, 1, 0),
    bleedDamagePerSecond: 0,
    bleedRemainingSeconds: 0,
    bleedTickAccumulator: 0,
    burnDamagePerSecond: 0,
    burnRemainingSeconds: 0,
    burnTickAccumulator: 0,
    chillRemainingSeconds: 0,
    confusionBuildup: 0,
    confusionRemainingSeconds: 0,
    construct: blueprint,
    facing: -1,
    health: blueprint.stats.maxHealth,
    hitFlashSeconds: 0,
    hitRecoilDir: { x: 0, y: 0 },
    homePoint: { ...ARENA_CENTER },
    id: "preview-enemy",
    isAlpha: false,
    isBoss: blueprint.baseKind === "meadow-boss",
    kind: blueprint.baseKind,
    marks: [],
    maxHealth: blueprint.stats.maxHealth,
    name: blueprint.name,
    patrolPhase: 0,
    poisonDamagePerSecond: 0,
    poisonRemainingSeconds: 0,
    poisonStacks: 0,
    poisonTickAccumulator: 0,
    position: startPos,
    ring: 1,
    stunRemainingSeconds: 0,
    telegraphRemainingSeconds: 0,
    telegraphTarget: null,
    velocity: { x: 0, y: 0 },
  };
  return {
    effects: [],
    enemy,
    floatingTexts: [],
    hazards: [],
    heroDamageTaken: 0,
    heroHealth: PREVIEW_HERO_MAX_HP,
    heroHitFlashSeconds: 0,
    heroHits: 0,
    heroMaxHealth: PREVIEW_HERO_MAX_HP,
    heroPos: { x: -2.4, y: 0 },
    nextId: { value: 1 },
    projectiles: [],
    timeSeconds: 0,
  };
}

/** Records an enemy hit on the preview character with HP drain, floating damage text & flash VFX. */
function recordHeroHit(
  sim: PreviewSimState,
  rawDamage: number,
  sourcePos: GridPoint,
): void {
  if (sim.heroHealth <= 0) return;
  const damage = Math.max(1, Math.round(rawDamage));
  const nextHp = Math.max(0, sim.heroHealth - damage);
  sim.heroHealth = nextHp;
  sim.heroHits += 1;
  sim.heroDamageTaken += damage;
  sim.heroHitFlashSeconds = 0.28;
  sim.floatingTexts.push({
    color: "#ef4444",
    durationSeconds: 0.9,
    emphasis: "player-hurt",
    id: `ft-hero-${sim.nextId.value++}`,
    point: { x: sim.heroPos.x, y: sim.heroPos.y + 0.55 },
    remainingSeconds: 0.9,
    text: nextHp <= 0 ? `-${damage} · KO!` : `-${damage}`,
  });
  sim.effects.push({
    affinity: null,
    angle: Math.atan2(sim.heroPos.y - sourcePos.y, sim.heroPos.x - sourcePos.x),
    color: "#ef4444",
    durationSeconds: 0.28,
    id: `ehit-${sim.nextId.value++}`,
    kind: "player-hit",
    origin: { ...sim.heroPos },
    radius: 0.9,
    remainingSeconds: 0.28,
  });
}

/**
 * Interactive live 2D arena preview inside the Enemy Lab modal.
 * Runs the real `stepEnemyConstructBehavior` loop so designers can watch burrowing,
 * dashing, leaping, teleporting, directional shields, and Power Lab attacks live.
 * @param props - Authored enemy construct blueprint to preview
 * @returns Interactive canvas preview with playback & hit-test controls
 */
export function EnemyStudyCanvas({ blueprint }: EnemyStudyCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const heroSpriteRef = useRef<HTMLImageElement | null>(null);
  const simRef = useRef<PreviewSimState>(buildInitialPreviewState(blueprint));
  const [paused, setPaused] = useState(false);
  const [heroMode, setHeroMode] = useState<PreviewHeroMode>("strafing");
  const [hudPhase, setHudPhase] = useState("active");
  const [hudHp, setHudHp] = useState(blueprint.stats.maxHealth);
  const [hudHits, setHudHits] = useState(0);
  const [hudHeroDamage, setHudHeroDamage] = useState(0);
  const [hudHeroHp, setHudHeroHp] = useState(PREVIEW_HERO_MAX_HP);

  const resetPreview = useCallback(() => {
    simRef.current = buildInitialPreviewState(blueprint);
    setHudPhase("active");
    setHudHp(blueprint.stats.maxHealth);
    setHudHits(0);
    setHudHeroDamage(0);
    setHudHeroHp(PREVIEW_HERO_MAX_HP);
  }, [blueprint]);

  useEffect(() => {
    resetPreview();
  }, [resetPreview]);

  useEffect(() => {
    const img = new Image();
    img.src = DUMMY_CHARACTER_SRC;
    heroSpriteRef.current = img;
  }, []);

  const handleTriggerBehavior = () => {
    const sim = simRef.current;
    if (!sim.enemy.behaviorState) return;
    setPaused(false);
    sim.enemy = {
      ...sim.enemy,
      attackCooldownSeconds: 0,
      behaviorState: {
        ...sim.enemy.behaviorState,
        abilityCooldownSeconds: 0,
      },
    };
  };

  /** Fires the enemy construct's active attack pattern immediately in the preview arena. */
  const handleFireEnemyAttack = () => {
    const sim = simRef.current;
    const bp = sim.enemy.construct;
    const bs = sim.enemy.behaviorState;
    if (!bp || !bs || bp.powerSlots.length === 0) return;
    setPaused(false);
    const slotIndex = bs.nextPowerSlotIndex % bp.powerSlots.length;
    const slot = bp.powerSlots[slotIndex];
    if (!slot) return;

    const exec = executeEnemyPowerSlot(
      slot,
      sim.enemy.position,
      sim.heroPos,
      bp.stats.attackDamage,
      bp.accentColor,
      sim.nextId,
      bs.patternStep,
    );
    sim.projectiles.push(...exec.projectiles);
    sim.hazards.push(...exec.groundHazards);
    sim.effects.push(...exec.effects);
    if (exec.summonedAdds > 0) {
      sim.floatingTexts.push({
        color: bp.accentColor,
        durationSeconds: 0.9,
        emphasis: "heavy",
        id: `ft-sum-${sim.nextId.value++}`,
        point: { x: sim.enemy.position.x, y: sim.enemy.position.y + 0.5 },
        remainingSeconds: 0.9,
        text: `SUMMONED ×${exec.summonedAdds}!`,
      });
    }
    if (exec.barrierGain > 0) {
      sim.floatingTexts.push({
        color: "#38bdf8",
        durationSeconds: 0.85,
        emphasis: "heavy",
        id: `ft-bar-${sim.nextId.value++}`,
        point: { x: sim.enemy.position.x, y: sim.enemy.position.y + 0.5 },
        remainingSeconds: 0.85,
        text: `+${exec.barrierGain} SHIELD`,
      });
    }
    for (const burst of exec.aoeBursts) {
      if (
        Math.hypot(
          sim.heroPos.x - burst.center.x,
          sim.heroPos.y - burst.center.y,
        ) <=
        burst.radius + 0.45
      ) {
        recordHeroHit(sim, burst.damage, burst.center);
      }
    }
    for (const beam of exec.beamStrikes) {
      if (
        pointToSegmentDistance(sim.heroPos, beam.origin, beam.endPoint) <=
        beam.width * 0.55 + 0.45
      ) {
        recordHeroHit(sim, beam.damage, beam.origin);
      }
    }
    setHudHits(sim.heroHits);
    setHudHeroDamage(sim.heroDamageTaken);
    setHudHeroHp(Math.round(sim.heroHealth));
    const dx = sim.heroPos.x - sim.enemy.position.x;
    sim.enemy = {
      ...sim.enemy,
      attackCooldownSeconds: bp.stats.attackCooldownSeconds,
      behaviorState: {
        ...bs,
        barrierAmount: bs.barrierAmount + exec.barrierGain,
        nextPowerSlotIndex: (slotIndex + 1) % bp.powerSlots.length,
        patternStep: bs.patternStep + 1,
      },
      facing: Math.abs(dx) > 0.05 ? (dx > 0 ? 1 : -1) : sim.enemy.facing,
      telegraphRemainingSeconds: 0,
      telegraphTarget: null,
    };
  };

  const handleSimulatePlayerHit = (fromBack: boolean, isProjectile = false) => {
    const sim = simRef.current;
    const bp = sim.enemy.construct;
    const bs = sim.enemy.behaviorState;
    if (!bp || !bs) return;
    const angle = fromBack ? bs.shieldAngleRad + Math.PI : bs.shieldAngleRad;
    const origin = {
      x: sim.enemy.position.x + Math.cos(angle) * 1.5,
      y: sim.enemy.position.y + Math.sin(angle) * 1.5,
    };
    const res = evaluateIncomingDamageTraits(
      bp,
      bs,
      14,
      origin,
      sim.enemy.position,
      false,
      isProjectile,
    );
    if (res.reflectedProjectile) {
      const dx = sim.heroPos.x - sim.enemy.position.x;
      const dy = sim.heroPos.y - sim.enemy.position.y;
      const len = Math.max(0.001, Math.hypot(dx, dy));
      sim.projectiles.push({
        color: "#ec4899",
        damage: 10,
        id: `prefl-${sim.nextId.value++}`,
        position: { ...sim.enemy.position },
        radius: 0.26,
        remainingSeconds: 1.6,
        velocity: { x: (dx / len) * 7.8, y: (dy / len) * 7.8 },
      });
    }
    if (res.feedbackText) {
      sim.floatingTexts.push({
        color: res.feedbackColor,
        durationSeconds: 0.9,
        emphasis: "heavy",
        id: `ft-${sim.nextId.value++}`,
        point: { x: sim.enemy.position.x, y: sim.enemy.position.y + 0.45 },
        remainingSeconds: 0.9,
        text: res.feedbackText,
      });
    }
    const nextHp = Math.max(1, sim.enemy.health - res.finalDamage);
    if (!res.absorbed) {
      sim.floatingTexts.push({
        color: fromBack ? "#facc15" : "#ef4444",
        durationSeconds: 0.75,
        emphasis: "heavy",
        id: `ft-${sim.nextId.value++}`,
        point: { ...sim.enemy.position },
        remainingSeconds: 0.75,
        text: `-${res.finalDamage}`,
      });
    }
    sim.enemy = {
      ...sim.enemy,
      behaviorState: res.nextRuntime,
      health: nextHp,
      hitFlashSeconds: res.absorbed ? 0 : 0.16,
      hitRecoilDir: { x: -Math.cos(angle), y: -Math.sin(angle) },
    };
    setHudHp(Math.round(nextHp));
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
      pixelsPerUnit: 34,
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
        // Move preview hero according to selected target mode
        if (heroMode === "strafing") {
          sim.heroPos = {
            x: -2.4 + Math.cos(sim.timeSeconds * 0.95) * 1.15,
            y: Math.sin(sim.timeSeconds * 1.35) * 2.0,
          };
        } else if (heroMode === "approaching") {
          const dx = sim.enemy.position.x - sim.heroPos.x;
          const dy = sim.enemy.position.y - sim.heroPos.y;
          const d = Math.hypot(dx, dy);
          if (d > 1.7) {
            sim.heroPos = clampArena({
              x: sim.heroPos.x + (dx / d) * 1.8 * dt,
              y: sim.heroPos.y + (dy / d) * 1.8 * dt,
            });
          }
        } else {
          sim.heroPos = { x: -2.4, y: 0 };
        }

        // Step enemy construct behavior
        const enemy = sim.enemy;
        if (enemy.construct && enemy.behaviorState) {
          const step = stepEnemyConstructBehavior({
            attackCooldownSeconds: enemy.attackCooldownSeconds,
            blueprint: enemy.construct,
            dt,
            enemyPos: enemy.position,
            facing: enemy.facing,
            health: enemy.health,
            homePoint: enemy.homePoint,
            maxHealth: enemy.maxHealth,
            nextIdRef: sim.nextId,
            patrolPhase: enemy.patrolPhase + dt,
            playerPos: sim.heroPos,
            resolveCollision: clampArena,
            runtime: enemy.behaviorState,
            speedMult: 1,
            telegraphRemainingSeconds: enemy.telegraphRemainingSeconds,
            telegraphTarget: enemy.telegraphTarget,
          });
          sim.enemy = {
            ...enemy,
            attackCooldownSeconds: step.attackCooldownSeconds,
            behaviorState: step.runtime,
            facing: step.facing,
            health: step.health,
            hitFlashSeconds: Math.max(0, enemy.hitFlashSeconds - dt),
            patrolPhase: enemy.patrolPhase + dt,
            position: step.position,
            telegraphRemainingSeconds: step.telegraphRemainingSeconds,
            telegraphTarget: step.telegraphTarget,
          };
          sim.projectiles.push(...step.projectiles);
          sim.hazards.push(...step.groundHazards);
          sim.effects.push(...step.effects);
          for (const pulse of step.allySupportPulses) {
            sim.floatingTexts.push({
              color: pulse.kind === "heal" ? "#22c55e" : "#eab308",
              durationSeconds: 0.9,
              emphasis: "heavy",
              id: `ft-sup-${sim.nextId.value++}`,
              point: { x: step.position.x, y: step.position.y + 0.5 },
              remainingSeconds: 0.9,
              text:
                pulse.kind === "heal"
                  ? `ALLY +${pulse.amount} HP`
                  : "ALLY SHIELDED!",
            });
          }
          if (step.summonedAdds > 0) {
            sim.floatingTexts.push({
              color: enemy.construct.accentColor,
              durationSeconds: 0.9,
              emphasis: "heavy",
              id: `ft-sum-${sim.nextId.value++}`,
              point: { x: step.position.x, y: step.position.y + 0.5 },
              remainingSeconds: 0.9,
              text: `SUMMONED ×${step.summonedAdds}!`,
            });
          }
          if (step.runtime.selfDestructed) {
            // Respawn kamikaze at start point after a blast so preview loops continuously
            sim.enemy = {
              ...buildInitialPreviewState(enemy.construct).enemy,
              position: { x: 3.2, y: 0 },
            };
          }
          for (const burst of step.aoeBursts) {
            if (
              Math.hypot(
                sim.heroPos.x - burst.center.x,
                sim.heroPos.y - burst.center.y,
              ) <=
              burst.radius + 0.45
            ) {
              recordHeroHit(sim, burst.damage, burst.center);
            }
          }
          for (const beam of step.beamStrikes) {
            if (
              pointToSegmentDistance(sim.heroPos, beam.origin, beam.endPoint) <=
              beam.width * 0.55 + 0.45
            ) {
              recordHeroHit(sim, beam.damage, beam.origin);
            }
          }
        }

        // Decay hero hurt flash
        sim.heroHitFlashSeconds = Math.max(0, sim.heroHitFlashSeconds - dt);

        // Step enemy projectiles with swept segment collision (zero tunneling)
        const nextProjs: EnemyProjectile[] = [];
        for (const proj of sim.projectiles) {
          const rem = proj.remainingSeconds - dt;
          if (rem <= 0) continue;
          let vx = proj.velocity.x;
          let vy = proj.velocity.y;
          const speed = Math.hypot(vx, vy);
          if (proj.homingTurnRate && speed > 0.1) {
            const curA = Math.atan2(vy, vx);
            const desA = Math.atan2(
              sim.heroPos.y - proj.position.y,
              sim.heroPos.x - proj.position.x,
            );
            let diff = desA - curA;
            while (diff > Math.PI) diff -= Math.PI * 2;
            while (diff < -Math.PI) diff += Math.PI * 2;
            const turn = Math.max(
              -proj.homingTurnRate * dt,
              Math.min(proj.homingTurnRate * dt, diff),
            );
            vx = Math.cos(curA + turn) * speed;
            vy = Math.sin(curA + turn) * speed;
          }
          const nextPos = {
            x: proj.position.x + vx * dt,
            y: proj.position.y + vy * dt,
          };
          if (
            pointToSegmentDistance(sim.heroPos, proj.position, nextPos) <=
            proj.radius + 0.48
          ) {
            recordHeroHit(sim, proj.damage, proj.position);
            if (!proj.piercing) continue;
          }
          nextProjs.push({
            ...proj,
            position: nextPos,
            remainingSeconds: rem,
            velocity: { x: vx, y: vy },
          });
        }
        sim.projectiles = nextProjs;

        // Step ground hazards and deal periodic tick damage to the preview hero
        const nextHazards: GroundHazard[] = [];
        for (const hazard of sim.hazards) {
          const rem = hazard.remainingSeconds - dt;
          if (rem <= 0) continue;
          let acc = hazard.tickAccumulator + dt;
          if (acc >= hazard.tickIntervalSeconds) {
            acc -= hazard.tickIntervalSeconds;
            if (
              Math.hypot(
                sim.heroPos.x - hazard.position.x,
                sim.heroPos.y - hazard.position.y,
              ) <=
              hazard.radius + 0.35
            ) {
              recordHeroHit(sim, hazard.damagePerTick, hazard.position);
            }
          }
          nextHazards.push({
            ...hazard,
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
        if (hudTimer >= 0.12) {
          hudTimer = 0;
          const rawPhase = sim.enemy.behaviorState?.phase ?? "active";
          const isShell = sim.enemy.behaviorState?.isInvulnerableShell;
          const winding =
            sim.enemy.telegraphRemainingSeconds > 0 && rawPhase === "active";
          setHudPhase(
            isShell ? "stone-shell" : winding ? "telegraph" : rawPhase,
          );
          setHudHp(Math.round(sim.enemy.health));
          setHudHits(sim.heroHits);
          setHudHeroDamage(sim.heroDamageTaken);
          setHudHeroHp(Math.round(sim.heroHealth));
        }
      }

      // Render canvas at its real on-screen size so it stays crisp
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
        camera.pixelsPerUnit = cssW / (ARENA_HALF_W * 2 + 1.2);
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

        // Faint aggression-radius ring around the enemy so Spot range is visible while tuning
        const enemyPx = {
          x: cssW / 2 + sim.enemy.position.x * camera.pixelsPerUnit,
          y: cssH / 2 + sim.enemy.position.y * camera.pixelsPerUnit,
        };
        const aggroPx =
          (sim.enemy.construct?.stats.aggroRadius ?? 0) * camera.pixelsPerUnit;
        ctx.save();
        ctx.strokeStyle = sim.enemy.behaviorState?.isAggroed
          ? "rgba(220, 38, 38, 0.28)"
          : "rgba(38, 51, 73, 0.16)";
        ctx.lineWidth = 1.25;
        ctx.setLineDash([5, 5]);
        ctx.beginPath();
        ctx.arc(enemyPx.x, enemyPx.y, aggroPx, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();

        // Target character (real sprite, simple fallback while loading)
        const heroPx = {
          x: cssW / 2 + sim.heroPos.x * camera.pixelsPerUnit,
          y: cssH / 2 + sim.heroPos.y * camera.pixelsPerUnit,
        };
        ctx.fillStyle = "rgba(38, 51, 73, 0.18)";
        ctx.beginPath();
        ctx.ellipse(heroPx.x, heroPx.y + 4, 13, 5, 0, 0, Math.PI * 2);
        ctx.fill();
        const sprite = heroSpriteRef.current;
        const heroKo = sim.heroHealth <= 0;
        const spriteH = camera.pixelsPerUnit * 1.4;
        ctx.save();
        if (heroKo) ctx.globalAlpha = 0.42;
        if (sprite?.complete && sprite.naturalWidth > 0) {
          const w = spriteH * (sprite.naturalWidth / sprite.naturalHeight);
          ctx.drawImage(
            sprite,
            heroPx.x - w / 2,
            heroPx.y - spriteH + 4,
            w,
            spriteH,
          );
        } else {
          ctx.fillStyle = "#2563eb";
          ctx.beginPath();
          ctx.arc(heroPx.x, heroPx.y - 10, 10, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
        if (sim.heroHitFlashSeconds > 0) {
          ctx.fillStyle = `rgba(239, 68, 68, ${((sim.heroHitFlashSeconds / 0.28) * 0.45).toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(heroPx.x, heroPx.y - 12, 18, 0, Math.PI * 2);
          ctx.fill();
        }

        // Overhead character health bar
        const barW = 46;
        const barH = 6;
        const barX = heroPx.x - barW / 2;
        const barY = heroPx.y - spriteH - 10;
        const hpRatio = Math.max(
          0,
          Math.min(1, sim.heroHealth / Math.max(1, sim.heroMaxHealth)),
        );
        ctx.fillStyle = "rgba(38, 51, 73, 0.85)";
        ctx.beginPath();
        ctx.roundRect(barX - 1.5, barY - 1.5, barW + 3, barH + 3, 4);
        ctx.fill();
        ctx.fillStyle = "#e7e0d2";
        ctx.beginPath();
        ctx.roundRect(barX, barY, barW, barH, 3);
        ctx.fill();
        if (hpRatio > 0) {
          ctx.fillStyle =
            hpRatio > 0.5 ? "#22c55e" : hpRatio > 0.25 ? "#f59e0b" : "#ef4444";
          ctx.beginPath();
          ctx.roundRect(barX, barY, barW * hpRatio, barH, 3);
          ctx.fill();
        }
        ctx.fillStyle = heroKo ? "#dc2626" : "#263349";
        ctx.font = "800 10px var(--font-inter), system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "bottom";
        ctx.fillText(
          heroKo ? "KO" : `${Math.round(sim.heroHealth)}`,
          heroPx.x,
          barY - 2,
        );

        drawEnemy(ctx, sim.enemy, camera, cssW, cssH, sim.timeSeconds, false);
        drawAttackEffects(ctx, sim.effects, camera, cssW, cssH);
        drawEnemyProjectiles(ctx, sim.projectiles, camera, cssW, cssH);
        drawFloatingTexts(ctx, sim.floatingTexts, camera, cssW, cssH);
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [heroMode, paused]);

  const movement = ENEMY_MOVEMENT_CATALOG[blueprint.movementBehavior];

  return (
    <section
      aria-label="Live enemy preview"
      className={`${styles.study} ${labStyles.previewPane}`}
    >
      <div className={labStyles.previewHeader}>
        <strong>Live preview</strong>
        <span className={labStyles.phaseChip} data-phase={hudPhase}>
          {PHASE_LABELS[hudPhase] ?? hudPhase}
        </span>
      </div>

      <canvas aria-label={`${blueprint.name} preview`} ref={canvasRef} />

      <div className={labStyles.telemetryStrip}>
        <div className={labStyles.telemetryItem}>
          <span>Enemy HP</span>
          <strong>
            {hudHp}/{blueprint.stats.maxHealth}
          </strong>
        </div>
        <div className={labStyles.telemetryItem}>
          <span>Your HP</span>
          <strong>
            {hudHeroHp <= 0 ? "KO" : `${hudHeroHp}/${PREVIEW_HERO_MAX_HP}`}
          </strong>
        </div>
        <div className={labStyles.telemetryItem}>
          <span>Damage taken</span>
          <strong>
            {hudHits} {hudHits === 1 ? "hit" : "hits"} · {hudHeroDamage}
          </strong>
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
              title="Restart preview"
              type="button"
            >
              <RotateCcw size={14} />
            </button>
            <button
              onClick={handleFireEnemyAttack}
              title="Fire the enemy's current attack pattern immediately"
              type="button"
            >
              <Zap size={14} /> Fire attack
            </button>
            <button
              onClick={handleTriggerBehavior}
              title="Skip movement and attack cooldowns"
              type="button"
            >
              Use move
            </button>
          </div>
        </div>

        <div className={labStyles.previewGroup}>
          <span>You</span>
          <div className={styles.studyTools}>
            {(
              [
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
          <span>Hit enemy</span>
          <div className={styles.studyTools}>
            <button
              onClick={() => handleSimulatePlayerHit(false, false)}
              title="Hit the enemy from the front (tests shields and armor plates)"
              type="button"
            >
              <ShieldAlert size={14} /> Front
            </button>
            <button
              onClick={() => handleSimulatePlayerHit(true, false)}
              title="Hit the enemy from behind"
              type="button"
            >
              <ShieldAlert size={14} /> Back
            </button>
            <button
              onClick={() => handleSimulatePlayerHit(false, true)}
              title="Shoot a player projectile at the enemy to test Mirror Carapace reflection"
              type="button"
            >
              <ShieldAlert size={14} /> Reflect shot
            </button>
          </div>
        </div>
      </div>

      <div className={labStyles.previewNote}>
        <p>
          <strong>Tell:</strong> {movement.telegraphCue}
        </p>
        <p>
          <strong>How to beat it:</strong> {movement.counterplay}
        </p>
      </div>
    </section>
  );
}
