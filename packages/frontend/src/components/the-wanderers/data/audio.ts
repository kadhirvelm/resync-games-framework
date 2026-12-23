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
  gemSocket: "gem-socket",
  gemUnsocket: "gem-unsocket",
  itemPickup: "item-pickup",
  levelUp: "level-up",
  musicEarth: "music-earth",
  musicFire: "music-fire",
  musicFrost: "music-frost",
  musicSanctuary: "music-sanctuary",
  playerHurt: "player-hurt",
  statAllocate: "stat-allocate",
  waypoint: "waypoint-tap",
  weaponEquip: "weapon-equip",
  weaponPickup: "weapon-pickup",
  weaponUnequip: "weapon-unequip",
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
    volume: 0.24,
  },
  {
    cue: "heal",
    id: THE_WANDERERS_AUDIO_IDS.dodgeReady,
    loop: false,
    prompt: `${theWanderersAudioTag(THE_WANDERERS_AUDIO_IDS.dodgeReady)} Tiny delicate warm kalimba-like sparkle chime indicating an ability is ready again, soft gentle 0.35s ding followed by silence, cozy sketchbook game UI feedback SFX.`,
    role: "effect",
    volume: 0.14,
  },
  {
    cue: "build",
    id: THE_WANDERERS_AUDIO_IDS.waypoint,
    loop: false,
    prompt: `${theWanderersAudioTag(THE_WANDERERS_AUDIO_IDS.waypoint)} Quick soft graphite pencil dot tap on thick sketchbook paper with a tiny wooden click, 0.2s gesture followed by silence, cozy hand-drawn map waypoint SFX.`,
    role: "effect",
    volume: 0.15,
  },
  {
    cue: "impact",
    id: THE_WANDERERS_AUDIO_IDS.enemyHit,
    loop: false,
    prompt: `${theWanderersAudioTag(THE_WANDERERS_AUDIO_IDS.enemyHit)} Crisp punchy cartoon melee impact smack with a bright woody snap and soft squishy thump, 0.2s gesture followed by silence, hand-drawn 2D action game hit SFX.`,
    role: "effect",
    volume: 0.25,
  },
  {
    cue: "impact",
    id: THE_WANDERERS_AUDIO_IDS.enemyKilled,
    loop: false,
    prompt: `${theWanderersAudioTag(THE_WANDERERS_AUDIO_IDS.enemyKilled)} Satisfying punchy enemy defeat pop with a warm low thud and playful bubbly poof burst, 0.35s gesture followed by silence, hand-drawn 2D action game kill SFX.`,
    role: "effect",
    volume: 0.28,
  },
  {
    cue: "impact",
    id: THE_WANDERERS_AUDIO_IDS.playerHurt,
    loop: false,
    prompt: `${theWanderersAudioTag(THE_WANDERERS_AUDIO_IDS.playerHurt)} Heavy dull low thud with a brief gritty warning crunch indicating the player took damage, 0.3s gesture followed by silence, hand-drawn 2D action game hurt SFX.`,
    role: "effect",
    volume: 0.3,
  },
  {
    cue: "heal",
    id: THE_WANDERERS_AUDIO_IDS.levelUp,
    loop: false,
    prompt: `${theWanderersAudioTag(THE_WANDERERS_AUDIO_IDS.levelUp)} Warm triumphant storybook RPG level-up fanfare: rapid ascending wooden marimba and plucked harp arpeggio resolving into a bright sunlit chime chord with a gentle golden shimmer tail, clean 0.95s gesture followed by silence, cozy hand-drawn 2D adventure game SFX.`,
    role: "effect",
    volume: 0.28,
  },
  {
    cue: "build",
    id: THE_WANDERERS_AUDIO_IDS.weaponPickup,
    loop: false,
    prompt: `${theWanderersAudioTag(THE_WANDERERS_AUDIO_IDS.weaponPickup)} Crisp tactile fantasy weapon pickup foley: firm leather grip grab with a subtle bright steel ring and warm wooden resonance, concise 0.35s gesture followed by silence, hand-drawn 2D action RPG SFX.`,
    role: "effect",
    volume: 0.17,
  },
  {
    cue: "build",
    id: THE_WANDERERS_AUDIO_IDS.weaponEquip,
    loop: false,
    prompt: `${theWanderersAudioTag(THE_WANDERERS_AUDIO_IDS.weaponEquip)} Satisfying crisp weapon equip lock-in: clean metallic draw slide shing ending in a firm leather and wood click-clack, punchy 0.35s gesture followed by silence, cozy hand-drawn 2D action RPG SFX.`,
    role: "effect",
    volume: 0.18,
  },
  {
    cue: "build",
    id: THE_WANDERERS_AUDIO_IDS.weaponUnequip,
    loop: false,
    prompt: `${theWanderersAudioTag(THE_WANDERERS_AUDIO_IDS.weaponUnequip)} Soft tactile weapon unequip stow sound: brief gentle downward wooden latch click and muted leather holster brush, concise 0.25s gesture followed by silence, hand-drawn 2D action RPG SFX.`,
    role: "effect",
    volume: 0.14,
  },
  {
    cue: "build",
    id: THE_WANDERERS_AUDIO_IDS.gemSocket,
    loop: false,
    prompt: `${theWanderersAudioTag(THE_WANDERERS_AUDIO_IDS.gemSocket)} Tactile magical gem socketing sound: crisp stone-into-metal click followed by a warm crystalline harmonic resonance and brief bright sparkle lock-in chime, clean 0.45s gesture followed by silence, cozy hand-drawn 2D action RPG forging SFX.`,
    role: "effect",
    volume: 0.18,
  },
  {
    cue: "build",
    id: THE_WANDERERS_AUDIO_IDS.gemUnsocket,
    loop: false,
    prompt: `${theWanderersAudioTag(THE_WANDERERS_AUDIO_IDS.gemUnsocket)} Clean subtle gem unsocketing pop: delicate downward crystal tap with a soft wooden release click, concise 0.25s gesture followed by silence, cozy hand-drawn 2D action RPG SFX.`,
    role: "effect",
    volume: 0.14,
  },
  {
    cue: "heal",
    id: THE_WANDERERS_AUDIO_IDS.itemPickup,
    loop: false,
    prompt: `${theWanderersAudioTag(THE_WANDERERS_AUDIO_IDS.itemPickup)} Concise pleasant cozy RPG item pickup: soft warm wooden pop paired with a tiny bright kalimba sparkle note, non-fatiguing 0.22s gesture followed by silence, hand-drawn 2D adventure SFX.`,
    role: "effect",
    volume: 0.15,
  },
  {
    cue: "heal",
    id: THE_WANDERERS_AUDIO_IDS.statAllocate,
    loop: false,
    prompt: `${theWanderersAudioTag(THE_WANDERERS_AUDIO_IDS.statAllocate)} Snappy warm ascending two-note plucked kalimba and soft parchment tap confirming a stat point upgrade, crisp 0.25s gesture followed by silence, cozy sketchbook RPG UI SFX.`,
    role: "effect",
    volume: 0.16,
  },
  {
    cue: "room",
    id: THE_WANDERERS_AUDIO_IDS.ambience,
    loop: true,
    prompt: `${theWanderersAudioTag(THE_WANDERERS_AUDIO_IDS.ambience)} Seamless calm sunlit meadow ambience loop with a very gentle summer breeze rustling soft grass, faint distant cheerful songbirds, and quiet trickling pond water, cozy relaxing hand-drawn adventure atmosphere.`,
    role: "ambience",
    volume: 0.16,
  },
  {
    cue: "camp",
    id: THE_WANDERERS_AUDIO_IDS.musicSanctuary,
    loop: true,
    prompt: `${theWanderersAudioTag(THE_WANDERERS_AUDIO_IDS.musicSanctuary)} Seamless cozy instrumental acoustic RPG hub background music loop, gentle fingerpicked acoustic guitar, warm harp arpeggios, soft wooden kalimba, subtle airy pad, peaceful safe haven sanctuary mood, no vocals, hand-drawn indie adventure soundtrack.`,
    role: "music",
    volume: 0.22,
  },
  {
    cue: "battle",
    id: THE_WANDERERS_AUDIO_IDS.musicFire,
    loop: true,
    prompt: `${theWanderersAudioTag(THE_WANDERERS_AUDIO_IDS.musicFire)} Seamless instrumental volcanic fire biome background music loop for a 2D action RPG, driving rhythmic hand percussion and warm low taiko drums, brooding cello ostinato, bright plucked mandolin motif, crackling ember energy, urgent adventurous fantasy mood, no vocals.`,
    role: "music",
    volume: 0.22,
  },
  {
    cue: "battle",
    id: THE_WANDERERS_AUDIO_IDS.musicFrost,
    loop: true,
    prompt: `${theWanderersAudioTag(THE_WANDERERS_AUDIO_IDS.musicFrost)} Seamless instrumental icy frost tundra background music loop for a 2D action RPG, shimmering celesta and crystalline glockenspiel arpeggios, ethereal airy glass strings, delicate brushed winter percussion, wondrous melancholic frozen-ruins atmosphere, no vocals.`,
    role: "music",
    volume: 0.22,
  },
  {
    cue: "battle",
    id: THE_WANDERERS_AUDIO_IDS.musicEarth,
    loop: true,
    prompt: `${theWanderersAudioTag(THE_WANDERERS_AUDIO_IDS.musicEarth)} Seamless instrumental ancient mossy forest earth biome background music loop for a 2D action RPG, warm wooden marimba and kalimba groove, steady plucked acoustic bass, breezy wooden flute melody, light shaker percussion, grounded storybook adventure feel, no vocals.`,
    role: "music",
    volume: 0.22,
  },
] as const;

/** Canonical looping music track ids mapped to the radial world sections. */
export const THE_WANDERERS_MUSIC_IDS = [
  THE_WANDERERS_AUDIO_IDS.musicSanctuary,
  THE_WANDERERS_AUDIO_IDS.musicFire,
  THE_WANDERERS_AUDIO_IDS.musicFrost,
  THE_WANDERERS_AUDIO_IDS.musicEarth,
] as const;

/** One looping biome/hub background music clip identifier. */
export type TheWanderersMusicId = (typeof THE_WANDERERS_MUSIC_IDS)[number];

/**
 * Resolves the background music clip corresponding to the active region label.
 * @param regionName - Current HUD/world region name
 * @returns Matching looping music track id
 */
export function getMusicAudioIdForRegion(
  regionName: string,
): TheWanderersMusicId {
  if (regionName === "Ember Caldera") return THE_WANDERERS_AUDIO_IDS.musicFire;
  if (regionName === "Frostspire Reach") {
    return THE_WANDERERS_AUDIO_IDS.musicFrost;
  }
  if (regionName === "Mossroot Hollow") {
    return THE_WANDERERS_AUDIO_IDS.musicEarth;
  }
  return THE_WANDERERS_AUDIO_IDS.musicSanctuary;
}

/**
 * Returns whether sunlit meadow birds/breeze ambience fits the given region.
 * @param regionName - Current HUD/world region name
 * @returns True in the calm sanctuary, Earth biome, or Haven Town
 */
export function shouldPlayMeadowAmbienceInRegion(regionName: string): boolean {
  return regionName !== "Ember Caldera" && regionName !== "Frostspire Reach";
}
