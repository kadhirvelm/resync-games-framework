import type {
  WanderersCoopEvent,
  WanderersEnemyAction,
} from "@resync-game-framework/api";
import {
  THE_WANDERERS_AUDIO_IDS as ids,
  resolveWeaponAttackSound,
  type TheWanderersAudioId,
  WEAPON_SOUNDS,
} from "../data/audio";
import type { ActiveAbilityDefinition } from "../logic/abilities";
import {
  EVOLUTION_CUES,
  type EvolutionCue,
  findEvolutionSkillByAbilityId,
} from "../logic/evolutionSkills";
import {
  type EnemyInstance,
  enemyImpactMaterial,
  type GameplayEvent,
  type GameplayState,
} from "../logic/gameplayTypes";
import type { GridPoint } from "../logic/wandererSimulation";
import type { TheWanderersAudioHandle } from "./useTheWanderersAudio";

type Play = TheWanderersAudioHandle["playEffect"];
const evolutionCues: ReadonlySet<string> = new Set(EVOLUTION_CUES);

/** Narrow a gameplay event to an evolution sound cue. */
function isEvolutionCue(event: GameplayEvent): event is EvolutionCue {
  return evolutionCues.has(event);
}
const actionSounds: Record<
  WanderersEnemyAction["action"],
  TheWanderersAudioId
> = {
  "boss-dash": ids.golemDash,
  "boss-donut-ring": ids.golemDonutRing,
  "boss-fissure": ids.golemFissure,
  "boss-leap": ids.golemLeap,
  "boss-roar": ids.golemRoar,
  "boss-slam": ids.golemSlam,
  briar: ids.briar,
  burrow: ids.burrow,
  lunge: ids.lunge,
  mimic: ids.mimic,
  root: ids.root,
  slime: ids.slime,
  snare: ids.snare,
  thorn: ids.thorn,
  volley: ids.volley,
};

/** Play a nearby attack at release, fading out distant fights in split parties. */
export function playEnemyAction(
  beat: WanderersEnemyAction,
  listener: GridPoint,
  play?: Play,
): void {
  if (
    !play ||
    typeof beat.action !== "string" ||
    !beat.origin ||
    !Object.hasOwn(actionSounds, beat.action)
  )
    return;
  const distance = Math.hypot(
    listener.x - beat.origin.x,
    listener.y - beat.origin.y,
  );
  const boss = beat.action.startsWith("boss-");
  const range = boss ? 26 : 15;
  if (!Number.isFinite(distance) || distance >= range) return;
  play(actionSounds[beat.action], {
    pitchJitter: boss ? 0.05 : 0.11,
    volumeScale: Math.min(1, (range - distance) / (range * 0.6)),
  });
}

/** Most evolution cues heard at once, so a big combo stays readable. */
const MAX_EVOLUTION_VOICES = 3;

/** Allowlisted player sound cues relayed across co-op peers. */
const RELAYABLE_PARTY_CUES: ReadonlySet<string> = new Set([
  ...EVOLUTION_CUES,
  ids.burrow,
  ids.dodge,
  ids.nova,
  ids.parry,
  ids.playerHurt,
]);

/** Distance (world units) within which teammate combat sounds remain audible. */
const PARTY_SOUND_RANGE = 15;

/**
 * Extracts bounded, allowlisted player sound cues from a simulation step batch
 * so co-op teammates hear evolution skills, Ink Nova, parries, and hurt cues.
 * @param events - Discrete gameplay events emitted by the local step
 * @returns Deduplicated audio cue ids to relay to peers
 */
export function collectRelayablePartyCues(
  events: readonly GameplayEvent[],
): TheWanderersAudioId[] {
  if (!events.length) return [];
  const cues: TheWanderersAudioId[] = [];
  const evoCues = new Set(events.filter(isEvolutionCue));
  for (const cue of [...evoCues].slice(0, MAX_EVOLUTION_VOICES)) {
    cues.push(cue);
  }
  if (events.includes("nova") || events.includes("mark-detonated")) {
    cues.push(ids.nova);
  }
  if (
    events.includes("player-parried") ||
    events.includes("player-reflected")
  ) {
    cues.push(ids.parry);
  }
  if (events.includes("player-hurt")) {
    cues.push(ids.playerHurt);
  }
  return cues;
}

/**
 * Computes distance-attenuated volume for a nearby remote party sound.
 * @param origin - World position where the sound occurred
 * @param listener - Local player's world position
 * @param maxVolume - Peak volume multiplier at zero distance
 * @param range - Cutoff distance in world units
 * @returns Scaled volume, or `null` when out of audible range
 */
export function computePartySoundVolume(
  origin: GridPoint | undefined,
  listener: GridPoint,
  maxVolume = 0.52,
  range = PARTY_SOUND_RANGE,
): number | null {
  if (!origin) return null;
  const distance = Math.hypot(listener.x - origin.x, listener.y - origin.y);
  if (!Number.isFinite(distance) || distance >= range) return null;
  return maxVolume * (1 - distance / range);
}

/** Explicit cast-sound overrides for evolution movements with bespoke or delayed cues. */
const MOVEMENT_CAST_SOUND_OVERRIDES: Partial<
  Record<string, { id: TheWanderersAudioId; pitchJitter: number }>
> = {
  "evo-move-ember-archmage": { id: ids.evoArchmageDrift, pitchJitter: 0.06 },
  "evo-move-ember-blitz": { id: ids.evoWildfireFlash, pitchJitter: 0.08 },
  "evo-move-ember-caldera": { id: ids.evoCinderPop, pitchJitter: 0.06 },
  "evo-move-ember-inferno": { id: ids.evoMoveEmber, pitchJitter: 0.05 },
  "evo-move-ember-obsidian": { id: ids.evoWarlordStampede, pitchJitter: 0.04 },
  "evo-move-ember-sovereign": { id: ids.evoMoveEmber, pitchJitter: 0.05 },
  "evo-move-ember-titan": { id: ids.evoMagma, pitchJitter: 0.05 },
  "evo-move-verdant-obsidian": { id: ids.evoCragCharge, pitchJitter: 0.04 },
  "evo-move-verdant-titan": { id: ids.evoMonolithCharge, pitchJitter: 0.04 },
};

/**
 * Play the dash sound, unless an evolution movement brings its own.
 * @param abilityId - Equipped movement ability ID
 * @param play - Effect player
 * @returns The audio cue played (so co-op callers can relay it), or `null`
 */
export function playMovementCastSound(
  abilityId: string | undefined,
  play?: Play,
): TheWanderersAudioId | null {
  const override = abilityId
    ? MOVEMENT_CAST_SOUND_OVERRIDES[abilityId]
    : undefined;
  if (override) {
    play?.(override.id, { pitchJitter: override.pitchJitter });
    return override.id;
  }
  const skill = findEvolutionSkillByAbilityId(abilityId);
  if (skill?.pair.movement.params?.visualTheme === "quake") {
    play?.(ids.burrow, { pitchJitter: 0.06, volumeScale: 1.15 });
    return ids.burrow;
  }
  const hasOwnSound = skill?.pair.movement.steps.some(
    (step) => step.cue && !step.delay,
  );
  if (!hasOwnSound) {
    play?.(ids.dodge, { pitchJitter: 0.06 });
    return ids.dodge;
  }
  return null;
}

/** Play the swing even on a miss, but only the strongest contact per simulation batch. */
export function playCombatEventSounds(
  events: readonly GameplayEvent[],
  play?: Play,
): void {
  if (!play || !events.length) return;
  const cues = new Set(events.filter(isEvolutionCue));
  for (const cue of [...cues].slice(0, MAX_EVOLUTION_VOICES))
    play(cue, { pitchJitter: 0.07 });
  if (events.includes("attack")) {
    const heavy =
      events.includes("combo-finisher") || events.includes("dash-strike");
    play(heavy ? ids.finisher : ids.punch, {
      pitchJitter: heavy ? 0.05 : 0.12,
    });
  } else if (events.includes("nova") || events.includes("mark-detonated"))
    play(ids.nova, { pitchJitter: 0.06 });
  else if (events.includes("ranged-attack"))
    play(ids.weaponRangedArcane, { pitchJitter: 0.09 });
  else if (events.includes("ability-cast"))
    play(ids.weaponBeamCast, { pitchJitter: 0.08 });
  // Contact is independent of the outcome. A killing crit still needs a physical hit.
  if (events.includes("enemy-hit")) {
    const material = events.find(
      (event) =>
        event === "impact-gel" ||
        event === "impact-wood" ||
        event === "impact-stone",
    );
    play(material ?? ids.enemyHit, { pitchJitter: 0.065 });
  }
  if (events.includes("boss-defeated")) play(ids.collapse);
  else if (events.includes("enemy-killed"))
    play(ids.enemyKilled, { pitchJitter: 0.08 });
  else if (events.includes("crit")) play(ids.crit, { pitchJitter: 0.06 });

  if (events.includes("player-hurt"))
    play(ids.playerHurt, { pitchJitter: 0.06 });
  if (events.includes("player-parried") || events.includes("player-reflected"))
    play(ids.parry, { pitchJitter: 0.06 });
}

/** Route accepted forged casts from keyboard, mouse and HUD through the same mix. */
export function playLivePowerCastSounds(
  ability: ActiveAbilityDefinition,
  previous: GameplayState,
  cast: {
    domainEvents: readonly {
      kind: string;
      isCrit?: boolean;
      targetId?: string;
    }[];
    gameplay: GameplayState;
  },
  play?: Play,
  chargeRatio = 0,
): void {
  const recipe = ability.powerRecipe;
  if (
    !play ||
    !recipe ||
    cast.domainEvents.some((e) => e.kind === "ability-rejected")
  )
    return;
  if (
    cast.gameplay === previous &&
    !cast.domainEvents.some((e) => e.kind === "ability-cast")
  )
    return;
  const cue = resolveWeaponAttackSound(recipe, {
    chargeRatio,
    weaponKey: ability.weaponKey,
  });
  const finisher =
    cue.id === ids.punch &&
    previous.comboStep === 3 &&
    previous.comboResetSeconds > 0;
  play(finisher ? ids.finisher : cue.id, {
    pitchJitter: cue.pitchJitter,
    volumeScale: cue.volumeScale,
  });
  const impacts: GameplayEvent[] = [];
  for (const e of cast.domainEvents) {
    if (e.kind === "enemy-killed")
      impacts.push(
        previous.enemies.some(
          (enemy) => enemy.id === e.targetId && enemy.isBoss,
        )
          ? "boss-defeated"
          : "enemy-killed",
      );
    if (e.kind === "damage-dealt") {
      if (!impacts.includes("enemy-hit")) {
        impacts.push("enemy-hit");
        const target = previous.enemies.find(
          (enemy) => enemy.id === e.targetId,
        );
        const material = target && enemyImpactMaterial(target);
        if (material) impacts.push(material);
      }
      if (e.isCrit) impacts.push("crit");
    }
  }
  playCombatEventSounds(impacts, play);
}

/**
 * Play a subdued nearby ally attack, evolution cue, or kill; ignore ambient
 * novas without a weapon and distant fights.
 * @param event - Co-op event carrying a cast, sound cue, or kill
 * @param listener - Local player's world position
 * @param play - Audio effect playback callback
 */
export function playPartySound(
  event: Extract<
    WanderersCoopEvent,
    { kind: "vfx-cast" | "enemy-killed" | "party-sound" }
  >,
  listener: GridPoint,
  play: Play,
): void {
  const origin = event.kind === "enemy-killed" ? event.position : event.origin;
  const volumeScale = computePartySoundVolume(origin, listener);
  if (volumeScale === null) return;
  if (event.kind === "enemy-killed") {
    play(event.isBoss ? ids.collapse : ids.enemyKilled, {
      pitchJitter: 0.08,
      remote: true,
      volumeScale,
    });
    return;
  }
  if (event.kind === "party-sound") {
    if (!RELAYABLE_PARTY_CUES.has(event.cue)) return;
    play(event.cue as TheWanderersAudioId, {
      pitchJitter: 0.07,
      remote: true,
      volumeScale,
    });
    return;
  }
  const key = event.weaponKind;
  if (key && Object.hasOwn(WEAPON_SOUNDS, key)) {
    play(WEAPON_SOUNDS[key as keyof typeof WEAPON_SOUNDS], {
      pitchJitter: 0.08,
      remote: true,
      volumeScale,
    });
    return;
  }
  if (event.effectKind === "nova") return;
  if (event.effectKind === "beam") {
    play(ids.weaponBeamCast, { remote: true, volumeScale: volumeScale * 0.5 });
    return;
  }
  if (event.effectKind === "slash") {
    const heavy =
      event.variant === "finisher" || event.variant === "dash-strike";
    play(heavy ? ids.finisher : ids.punch, {
      pitchJitter: heavy ? 0.05 : 0.1,
      remote: true,
      volumeScale,
    });
    return;
  }
  if (event.effectKind === "projectile") {
    play(ids.weaponRangedArcane, {
      pitchJitter: 0.08,
      remote: true,
      volumeScale,
    });
  }
}

/**
 * Play a subdued, distance-attenuated impact sound when a teammate hits an enemy.
 * @param enemy - Enemy instance struck (used for position and impact material)
 * @param isCrit - Whether the teammate's hit was a critical strike
 * @param listener - Local player's world position
 * @param play - Audio effect playback callback
 */
export function playTeammateHitSound(
  enemy: EnemyInstance,
  isCrit: boolean,
  listener: GridPoint,
  play: Play,
): void {
  const volumeScale = computePartySoundVolume(enemy.position, listener, 0.42);
  if (volumeScale === null) return;
  const material = enemyImpactMaterial(enemy);
  play(material ?? ids.enemyHit, {
    pitchJitter: 0.07,
    remote: true,
    volumeScale,
  });
  if (isCrit) {
    play(ids.crit, {
      pitchJitter: 0.06,
      remote: true,
      volumeScale: volumeScale * 0.85,
    });
  }
}
