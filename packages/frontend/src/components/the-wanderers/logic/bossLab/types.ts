import type {
  EnemyBodyShape,
  EnemyInteractionTraitId,
  EnemyMovementBehaviorId,
  EnemyPowerSlot,
} from "../enemyLab/types";
import type { GridPoint } from "../wandererSimulation";

/** Colossal boss-exclusive silhouettes layered on top of the 24 Enemy Lab shapes (36 total). */
export type BossColossalShape =
  | "abyssal-kraken"
  | "clockwork-colossus"
  | "dread-dragon"
  | "eclipse-stag"
  | "hydra-colossus"
  | "leviathan-crab"
  | "phantom-train"
  | "seraph-eye"
  | "spider-matriarch"
  | "sun-radiance"
  | "throne-lich"
  | "titan-erma";

/** Any visual silhouette selectable in the Boss Lab. */
export type BossBodyShape = BossColossalShape | EnemyBodyShape;

/** Boss-exclusive signature attacks inspired by Sephiria, Hades, Everything is Crab, Wizard of Legend, Gungeon, Hollow Knight, Sekiro, Cuphead, Elden Ring, Returnal, Furi, FFXIV, Lost Ark, Touhou, Binding of Isaac, and Starbound. */
export type BossSignatureAttackId =
  | "arena-wall-sweep"
  | "checkerboard-blast"
  | "donut-ring"
  | "double-helix-spiral"
  | "echo-afterimage"
  | "fissure-lines"
  | "gravity-singularity"
  | "leap-slam"
  | "meteor-cataclysm"
  | "minefield-bombs"
  | "mirror-clones"
  | "pie-sweep"
  | "rotating-cross-laser"
  | "rotating-curtain"
  | "safe-zone-cataclysm"
  | "shockwave-rings"
  | "sniper-lockon"
  | "sticky-web-barrage"
  | "summon-ward-pylons"
  | "sweeping-lasers"
  | "tethered-orb-web"
  | "triple-dash-chain"
  | "volley-orb"
  | "wind-push-wave";

/** Dramatic phase-transition event triggered the first time a boss crosses into a new phase. */
export type BossPhaseTransitionId =
  | "add-wave"
  | "cataclysm-storm"
  | "rebirth-bar"
  | "roar-shockwave"
  | "ward-pylons";

/** Boss-specific passive combat rules (composable alongside Enemy Lab interaction traits). */
export type BossExclusiveTraitId =
  | "arena-ring-hazards"
  | "baitable-dash-stun"
  | "enrage-timer"
  | "exposed-heart-cycle"
  | "posture-bar"
  | "rotating-shield-orbs"
  | "spotlight-darkness"
  | "unstoppable";

/** Quick stat & cadence tier profiles for bosses. */
export type BossTierProfileId =
  "act-guardian" | "colossus-raid" | "council-duelist" | "pinnacle-boss";

/** One attack slot in a boss phase's rotation deck. */
export interface BossAttackSlot {
  /** Set when this slot fires one of the 8 boss-exclusive signature attacks. */
  bossSignature?: BossSignatureAttackId;
  /** Underlying Enemy Lab / Power Lab power slot (used for Power Lab families, saved recipes, or enemy signatures). */
  enemySlot: EnemyPowerSlot;
  /** Display name shown in the phase rotation bar. */
  label: string;
}

/** Configuration for a single phase of a boss fight (Phase 1, 2, or 3). */
export interface BossPhaseConfig {
  /** Ordered attack rotation deck cycled during this phase (1–3 slots). */
  attackSlots: BossAttackSlot[];
  /** Movement engagement behavior used during this phase. */
  movementBehavior: EnemyMovementBehaviorId;
  /** Speed & attack-rate multiplier applied in this phase (e.g. `1.0` -> `1.2` -> `1.35`). */
  paceMultiplier: number;
  /** Display name for the phase (e.g. `"Phase 2 · Awakened"`). */
  title: string;
  /** Transition mechanic fired upon entering this phase (ignored for Phase 1). */
  transition: BossPhaseTransitionId;
  /** HP percentage (`15`..`85`) at which this phase activates (`100` for Phase 1). */
  triggerHpPercent: number;
}

/** Core numeric stats and Wizard-of-Legend-style cadence/punish window tuning for a boss. */
export interface BossConstructStats {
  aggroRadius: number;
  attackCooldownSeconds: number;
  attackDamage: number;
  attackRange: number;
  /** Number of attacks in a sequence before the boss pauses in an exhausted/vulnerable opening (`2`..`6`). */
  attacksBeforeRecovery: number;
  leashRadius: number;
  maxHealth: number;
  moveSpeed: number;
  /** Duration in seconds of the vulnerable punish window (`+35%` incoming damage) after a full attack chain. */
  recoveryWindowSeconds: number;
  telegraphSeconds: number;
  xpReward: number;
}

/** Complete authored Boss Construct blueprint created in the Boss Lab. */
export interface BossConstructBlueprint {
  /** Wilds roars telegraph through the transition instead of hitting on the threshold frame. */
  warnBeforeRoar?: boolean;
  accentColor: string;
  bodyShape: BossBodyShape;
  bossTraits: BossExclusiveTraitId[];
  id: string;
  interactionTraits: EnemyInteractionTraitId[];
  name: string;
  /** 1 to 3 ordered phases (Phase 1 starts at 100% HP). */
  phases: [BossPhaseConfig, ...BossPhaseConfig[]];
  scale: number;
  stats: BossConstructStats;
  subtitle: string;
  tagline: string;
}

/** Active Boss Lab runtime state attached to a boss `EnemyInstance`. */
export interface BossEncounterRuntime {
  /** Charge a stationary shockwave until transition immunity ends. */
  chargingRoar?: boolean;
  /** Active boss-specific continuous hazard/telegraph state (sweeping beams, expanding rings, safe-spot wipe, dash chain). */
  activeMechanic: BossActiveMechanic | null;
  /** Current 0-based index into `blueprint.phases`. */
  activePhaseIndex: number;
  /** Attacks completed since the last exhausted punish window. */
  attacksSinceRecovery: number;
  /** Elapsed encounter time in seconds (drives `enrage-timer` & perimeter hazards). */
  elapsedFightSeconds: number;
  /** Remaining seconds of brief transition roar invulnerability. */
  invulnerableTransitionSeconds: number;
  /** Last observed HP used to detect ranged hits and trigger reactive gap-closers. */
  lastKnownHealth?: number;
  /** Next slot index within the current phase's `attackSlots`. */
  nextSlotIndex: number;
  /** Monotonic pattern counter for rotating curtains & alternating volleys. */
  patternStep: number;
  /** Remaining seconds until next `arena-ring-hazards` perimeter drop. */
  perimeterHazardCooldownSeconds: number;
  /** Sekiro-style posture buildup (`0`..`100`); reaching 100 triggers a Posture Break stun! */
  postureMeter: number;
  /** IDs of currently living Tethered Ward Pylons protecting this boss. */
  pylonEnemyIds: string[];
  /** Accumulated ranged-kiting pressure that prompts bosses to jump/dash onto distant players. */
  rangedPressure?: number;
  /** Short internal cooldown (seconds) between reactive gap-closer overrides. */
  reactiveCloserCooldownSeconds?: number;
  /** Whether a `rebirth-bar` second health bar has already triggered. */
  rebirthTriggered: boolean;
  /** Phase indices (`1`, `2`) whose entry transition has already fired. */
  triggeredPhaseIndices: number[];
  /** Remaining seconds in the Wizard-of-Legend-style exhausted/vulnerable punish window (`+35%` dmg taken). */
  vulnerableRemainingSeconds: number;
}

/** Live multi-frame boss signature mechanic executing across ticks. */
export type BossActiveMechanic =
  | {
      baseAngleRad: number;
      damage: number;
      durationSeconds: number;
      kind: "sweeping-lasers";
      length: number;
      remainingSeconds: number;
      sweepArcRad: number;
      tickCooldownSeconds: number;
    }
  | {
      center: GridPoint;
      damage: number;
      durationSeconds: number;
      hitWaveIndices: number[];
      kind: "shockwave-rings";
      maxRadius: number;
      remainingSeconds: number;
    }
  | {
      arenaRadius: number;
      center: GridPoint;
      damage: number;
      detonated: boolean;
      durationSeconds: number;
      kind: "safe-zone-cataclysm";
      remainingSeconds: number;
      safeCenter: GridPoint;
      safeRadius: number;
    }
  | {
      currentPass: number;
      damage: number;
      dashDir: GridPoint;
      kind: "triple-dash-chain";
      lastTrailPos?: GridPoint;
      passPhase: "dashing" | "windup";
      passRemainingSeconds: number;
      totalPasses: number;
      trailGroupId?: string;
    }
  | {
      center: GridPoint;
      damage: number;
      kind: "gravity-singularity";
      phase: "pull" | "slam-windup";
      pullRadius: number;
      remainingSeconds: number;
      slamRadius: number;
    }
  | {
      axis: "horizontal" | "vertical";
      damage: number;
      durationSeconds: number;
      gapCenter: number;
      gapHalfWidth: number;
      hitPlayer: boolean;
      kind: "arena-wall-sweep";
      origin: GridPoint;
      remainingSeconds: number;
      spanHalfLength: number;
      sweepDistance: number;
    }
  | {
      damage: number;
      detonatedIndices: number[];
      durationSeconds: number;
      echoes: Array<{ center: GridPoint; triggerAtElapsed: number }>;
      kind: "echo-afterimage";
      radius: number;
      remainingSeconds: number;
    }
  | {
      clones: GridPoint[];
      damage: number;
      durationSeconds: number;
      firedVolley: boolean;
      kind: "mirror-clones";
      remainingSeconds: number;
    }
  | {
      center: GridPoint;
      cols: number;
      damage: number;
      detonatedRounds: number[];
      durationSeconds: number;
      kind: "checkerboard-blast";
      remainingSeconds: number;
      rows: number;
      tileSize: number;
    }
  | {
      center: GridPoint;
      damage: number;
      detonated: boolean;
      durationSeconds: number;
      innerSafeRadius: number;
      kind: "donut-ring";
      outerRadius: number;
      remainingSeconds: number;
    }
  | {
      baseAngleRad: number;
      center: GridPoint;
      coneHalfAngleRad: number;
      damage: number;
      detonatedWedges: number[];
      durationSeconds: number;
      kind: "pie-sweep";
      radius: number;
      remainingSeconds: number;
      wedgeCount: number;
    }
  | {
      baseAngleRad: number;
      damage: number;
      durationSeconds: number;
      kind: "rotating-cross-laser";
      length: number;
      remainingSeconds: number;
      rotateDirection: -1 | 1;
      sweepArcRad: number;
      tickCooldownSeconds: number;
    }
  | {
      angleRad: number;
      damage: number;
      detonatedBatches: number[];
      durationSeconds: number;
      kind: "fissure-lines";
      length: number;
      origin: GridPoint;
      remainingSeconds: number;
      width: number;
    }
  | {
      bombs: Array<{ center: GridPoint; triggerAtElapsed: number }>;
      damage: number;
      detonatedIndices: number[];
      durationSeconds: number;
      kind: "minefield-bombs";
      radius: number;
      remainingSeconds: number;
    }
  | {
      damage: number;
      durationSeconds: number;
      fired: boolean;
      kind: "sniper-lockon";
      lockedAngleRad: number | null;
      range: number;
      remainingSeconds: number;
    }
  | {
      damage: number;
      durationSeconds: number;
      fireCooldownSeconds: number;
      kind: "double-helix-spiral";
      remainingSeconds: number;
      step: number;
    }
  | {
      damage: number;
      durationSeconds: number;
      kind: "tethered-orb-web";
      orbs: GridPoint[];
      remainingSeconds: number;
      tickCooldownSeconds: number;
    }
  | {
      damage: number;
      detonated: boolean;
      durationSeconds: number;
      kind: "leap-slam";
      landingRadius: number;
      remainingSeconds: number;
      startPos: GridPoint;
      targetPos: GridPoint;
    }
  | {
      center: GridPoint;
      damage: number;
      detonated: boolean;
      direction: GridPoint;
      durationSeconds: number;
      kind: "wind-push-wave";
      pushDistance: number;
      radius: number;
      remainingSeconds: number;
    };

/** Metadata for a boss-exclusive signature attack. */
export interface BossSignatureAttackMeta {
  counterplay: string;
  hint: string;
  id: BossSignatureAttackId;
  label: string;
  summary: string;
  telegraphCue: string;
}

/** Metadata for a boss phase transition mechanic. */
export interface BossPhaseTransitionMeta {
  hint: string;
  id: BossPhaseTransitionId;
  label: string;
  summary: string;
}

/** Metadata for a boss-exclusive trait. */
export interface BossExclusiveTraitMeta {
  counterplay: string;
  hint: string;
  id: BossExclusiveTraitId;
  label: string;
}

/** Metadata for a colossal boss body silhouette. */
export interface BossColossalShapeMeta {
  hint: string;
  id: BossColossalShape;
  label: string;
}

/** Metadata & stat bundle for one quick boss tier profile. */
export interface BossTierProfileMeta {
  hint: string;
  id: BossTierProfileId;
  label: string;
  scale: number;
  stats: BossConstructStats;
}

/** Saved custom boss entry stored in browser localStorage. */
export interface SavedBossConstruct {
  blueprint: BossConstructBlueprint;
  savedAtIso: string;
}
