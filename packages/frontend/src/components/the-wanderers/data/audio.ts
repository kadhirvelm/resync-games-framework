import type { AudioCue, AudioRole } from "@resync-game-framework/api";
import type { GroundSurface } from "../logic/worldMap";

/** Canonical generated audio clip identifiers for The Wanderers. */
export const THE_WANDERERS_AUDIO_IDS = {
  ambience: "meadow-ambience",
  dodge: "dodge-dash",
  dodgeReady: "dodge-ready",
  enemyHit: "enemy-hit",
  enemyKilled: "enemy-killed",
  footstepDirt: "footstep-dirt",
  footstepGrass: "footstep-grass",
  footstepStone: "footstep-stone",
  footstepWood: "footstep-wood",
  playerHurt: "player-hurt",
  waypoint: "waypoint-tap",
} as const;

/** One The Wanderers audio clip identifier. */
export type TheWanderersAudioId =
  (typeof THE_WANDERERS_AUDIO_IDS)[keyof typeof THE_WANDERERS_AUDIO_IDS];

/** Maps each walkable ground surface to its canonical footstep clip id. */
export const SURFACE_FOOTSTEP_AUDIO_ID: Record<
  GroundSurface,
  TheWanderersAudioId
> = {
  dirt: THE_WANDERERS_AUDIO_IDS.footstepDirt,
  grass: THE_WANDERERS_AUDIO_IDS.footstepGrass,
  stone: THE_WANDERERS_AUDIO_IDS.footstepStone,
  wood: THE_WANDERERS_AUDIO_IDS.footstepWood,
};

/** Canonical prompt prefix tagging a clip in the Blueprint Workshop. */
export const THE_WANDERERS_AUDIO_TAG_PREFIX = "[the-wanderers:audio:";

/**
 * Formats the canonical prompt tag prefix for one The Wanderers audio clip.
 * @param id - Canonical audio clip identifier
 * @returns Bracketed tag prefix stored at the start of the clip prompt
 */
export function theWanderersAudioTag(id: TheWanderersAudioId): string {
  return `${THE_WANDERERS_AUDIO_TAG_PREFIX}${id}]`;
}

/** Generation and playback specification for one The Wanderers sound. */
export interface TheWanderersAudioSpec {
  cue: AudioCue;
  id: TheWanderersAudioId;
  loop: boolean;
  prompt: string;
  role: AudioRole;
  volume: number;
}

/** Canonical audio roster for The Wanderers (`the-wanderers`). */
export const THE_WANDERERS_AUDIO_SPECS: readonly TheWanderersAudioSpec[] = [
  {
    cue: "impact",
    id: THE_WANDERERS_AUDIO_IDS.footstepGrass,
    loop: false,
    prompt: `${theWanderersAudioTag(THE_WANDERERS_AUDIO_IDS.footstepGrass)} Single dry soft footstep on meadow grass with a gentle warm heel thud and brief leaf brush, 0.25s gesture followed by silence, cozy hand-drawn 2D adventure SFX.`,
    role: "effect",
    volume: 0.26,
  },
  {
    cue: "impact",
    id: THE_WANDERERS_AUDIO_IDS.footstepDirt,
    loop: false,
    prompt: `${theWanderersAudioTag(THE_WANDERERS_AUDIO_IDS.footstepDirt)} Single dry light boot footstep on packed sandy dirt path with subtle fine gravel grit, 0.25s gesture followed by silence, cozy hand-drawn 2D adventure SFX.`,
    role: "effect",
    volume: 0.28,
  },
  {
    cue: "impact",
    id: THE_WANDERERS_AUDIO_IDS.footstepStone,
    loop: false,
    prompt: `${theWanderersAudioTag(THE_WANDERERS_AUDIO_IDS.footstepStone)} Single dry crisp light boot tap on weathered courtyard stone flagstone, 0.2s gesture followed by silence, cozy hand-drawn 2D adventure SFX.`,
    role: "effect",
    volume: 0.27,
  },
  {
    cue: "impact",
    id: THE_WANDERERS_AUDIO_IDS.footstepWood,
    loop: false,
    prompt: `${theWanderersAudioTag(THE_WANDERERS_AUDIO_IDS.footstepWood)} Single dry warm hollow footstep on wooden footbridge planks, gentle natural knock, 0.25s gesture followed by silence, cozy hand-drawn 2D adventure SFX.`,
    role: "effect",
    volume: 0.3,
  },
  {
    cue: "attack",
    id: THE_WANDERERS_AUDIO_IDS.dodge,
    loop: false,
    prompt: `${theWanderersAudioTag(THE_WANDERERS_AUDIO_IDS.dodge)} Crisp airy cartoon dash whoosh with a light breezy cloth flick and soft hop impulse, snappy 0.35s gesture followed by silence, lighthearted hand-drawn 2D adventure game dodge SFX.`,
    role: "effect",
    volume: 0.44,
  },
  {
    cue: "heal",
    id: THE_WANDERERS_AUDIO_IDS.dodgeReady,
    loop: false,
    prompt: `${theWanderersAudioTag(THE_WANDERERS_AUDIO_IDS.dodgeReady)} Tiny delicate warm kalimba-like sparkle chime indicating an ability is ready again, soft gentle 0.35s ding followed by silence, cozy sketchbook game UI feedback SFX.`,
    role: "effect",
    volume: 0.26,
  },
  {
    cue: "build",
    id: THE_WANDERERS_AUDIO_IDS.waypoint,
    loop: false,
    prompt: `${theWanderersAudioTag(THE_WANDERERS_AUDIO_IDS.waypoint)} Quick soft graphite pencil dot tap on thick sketchbook paper with a tiny wooden click, 0.2s gesture followed by silence, cozy hand-drawn map waypoint SFX.`,
    role: "effect",
    volume: 0.34,
  },
  {
    cue: "impact",
    id: THE_WANDERERS_AUDIO_IDS.enemyHit,
    loop: false,
    prompt: `${theWanderersAudioTag(THE_WANDERERS_AUDIO_IDS.enemyHit)} Crisp punchy cartoon melee impact smack with a bright woody snap and soft squishy thump, 0.2s gesture followed by silence, hand-drawn 2D action game hit SFX.`,
    role: "effect",
    volume: 0.42,
  },
  {
    cue: "impact",
    id: THE_WANDERERS_AUDIO_IDS.enemyKilled,
    loop: false,
    prompt: `${theWanderersAudioTag(THE_WANDERERS_AUDIO_IDS.enemyKilled)} Satisfying punchy enemy defeat pop with a warm low thud and playful bubbly poof burst, 0.35s gesture followed by silence, hand-drawn 2D action game kill SFX.`,
    role: "effect",
    volume: 0.48,
  },
  {
    cue: "impact",
    id: THE_WANDERERS_AUDIO_IDS.playerHurt,
    loop: false,
    prompt: `${theWanderersAudioTag(THE_WANDERERS_AUDIO_IDS.playerHurt)} Heavy dull low thud with a brief gritty warning crunch indicating the player took damage, 0.3s gesture followed by silence, hand-drawn 2D action game hurt SFX.`,
    role: "effect",
    volume: 0.5,
  },
  {
    cue: "room",
    id: THE_WANDERERS_AUDIO_IDS.ambience,
    loop: true,
    prompt: `${theWanderersAudioTag(THE_WANDERERS_AUDIO_IDS.ambience)} Seamless calm sunlit meadow ambience loop with a very gentle summer breeze rustling soft grass, faint distant cheerful songbirds, and quiet trickling pond water, cozy relaxing hand-drawn adventure atmosphere.`,
    role: "ambience",
    volume: 0.16,
  },
] as const;
