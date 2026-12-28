import type { AudioCue, AudioRole } from "@resync-game-framework/api";
import type { WeaponBaseKey } from "../logic/weaponGems/types";
import type { GroundSurface } from "../logic/worldMap";

/** Canonical generated audio clip identifiers for The Wanderers. */
export const THE_WANDERERS_AUDIO_IDS = {
  ambience: "meadow-ambience",
  anchor: "combat-anchor",
  arc: "combat-arc",
  automatic: "combat-automatic",
  briar: "combat-briar",
  burrow: "combat-burrow",
  cannon: "combat-cannon",
  cards: "combat-cards",
  chain: "combat-chain",
  claws: "combat-claws",
  collapse: "combat-collapse",
  crit: "combat-crit",
  crossbow: "combat-crossbow",
  dodge: "dodge-dash",
  dodgeReady: "dodge-ready",
  enemyHit: "enemy-hit",
  enemyKilled: "enemy-killed",
  evoArchmageDrift: "evo-archmage-drift",
  evoArchmageImpact: "evo-archmage-impact",
  evoArchmageStorm: "evo-archmage-storm",
  evoAurora: "evo-aurora",
  evoBasaltCrownRise: "evo-basalt-crown-rise",
  evoBasaltFireball: "evo-basalt-fireball",
  evoBlizzard: "evo-blizzard",
  evoBoulderClack: "evo-boulder-clack",
  evoBoulderCrumble: "evo-boulder-crumble",
  evoBramble: "evo-bramble",
  evoBriarAmbush: "evo-briar-ambush",
  evoCataclysmBurst: "evo-cataclysm-burst",
  evoCataclysmInhale: "evo-cataclysm-inhale",
  evoCinderPlant: "evo-cinder-plant",
  evoCinderPop: "evo-cinder-pop",
  evoCitadelWard: "evo-citadel-ward",
  evoCragCharge: "evo-crag-charge",
  evoCragDetonate: "evo-crag-detonate",
  evoCragStomp: "evo-crag-stomp",
  evoCrystalPlant: "evo-crystal-plant",
  evoCrystalPop: "evo-crystal-pop",
  evoCurse: "evo-curse",
  evoErupt: "evo-erupt",
  evoFreeze: "evo-freeze",
  evoGlacier: "evo-glacier",
  evoGuillotine: "evo-guillotine",
  evoIronwoodCrown: "evo-ironwood-crown",
  evoMagma: "evo-magma",
  evoMeteor: "evo-meteor",
  evoMonolithCharge: "evo-monolith-charge",
  evoMonolithCrash: "evo-monolith-crash",
  evoMonolithLaunch: "evo-monolith-launch",
  evoMoveEmber: "evo-move-ember",
  evoMoveFrost: "evo-move-frost",
  evoMoveVerdant: "evo-move-verdant",
  evoObelisk: "evo-obelisk",
  evoObeliskShatter: "evo-obelisk-shatter",
  evoPetals: "evo-petals",
  evoPhoenix: "evo-phoenix",
  evoPhoenixLand: "evo-phoenix-land",
  evoPhoenixLaunch: "evo-phoenix-launch",
  evoQuake: "evo-quake",
  evoReap: "evo-reap",
  evoSeedBloom: "evo-seed-bloom",
  evoSeedPlant: "evo-seed-plant",
  evoShards: "evo-shards",
  evoSolarSun: "evo-solar-sun",
  evoSpores: "evo-spores",
  evoStagCharge: "evo-stag-charge",
  evoStarfallHop: "evo-starfall-hop",
  evoStarfallImpact: "evo-starfall-impact",
  evoSun: "evo-sun",
  evoTectonicBurst: "evo-tectonic-burst",
  evoTectonicTear: "evo-tectonic-tear",
  evoWarlordBlast: "evo-warlord-blast",
  evoWarlordStampede: "evo-warlord-stampede",
  evoWildfireBurst: "evo-wildfire-burst",
  evoWildfireFlash: "evo-wildfire-flash",
  evoWildfirePhantomHit: "evo-wildfire-phantom-hit",
  evoWorldtree: "evo-worldtree",
  finisher: "combat-finisher",
  footstepDirt: "footstep-dirt",
  footstepGrass: "footstep-grass",
  footstepStone: "footstep-stone",
  footstepWood: "footstep-wood",
  frostRay: "combat-frostray",
  gel: "impact-gel",
  gelAlt: "impact-gelalt",
  gemSocket: "gem-socket",
  gemUnsocket: "gem-unsocket",
  golemDash: "golem-dash",
  golemDonutRing: "golem-donut-ring",
  golemFissure: "golem-fissure",
  golemLeap: "golem-leap",
  golemRoar: "golem-roar",
  golemSlam: "golem-slam",
  greatsword: "combat-greatsword",
  grenade: "combat-grenade",
  itemPickup: "item-pickup",
  levelUp: "level-up",
  lunge: "combat-lunge",
  mimic: "combat-mimic",
  musicEarth: "music-earth",
  musicFire: "music-fire",
  musicFrost: "music-frost",
  musicSanctuary: "music-sanctuary",
  nova: "combat-nova",
  parry: "combat-parry",
  playerHurt: "player-hurt",
  polearm: "combat-polearm",
  punch: "combat-punch",
  repeater: "combat-repeater",
  root: "combat-root",
  scatter: "combat-scatter",
  scythe: "combat-scythe",
  shield: "combat-shield",
  skull: "combat-skull",
  slime: "combat-slime",
  snare: "combat-snare",
  sniper: "combat-sniper",
  solar: "combat-solar",
  spear: "combat-spear",
  statAllocate: "stat-allocate",
  stone: "impact-stone",
  stoneAlt: "impact-stonealt",
  thorn: "combat-thorn",
  torch: "combat-torch",
  void: "combat-void",
  volley: "combat-volley",
  waypoint: "waypoint-tap",
  weaponBeamCast: "weapon-beam-cast",
  weaponEquip: "weapon-equip",
  weaponMeleeBlade: "weapon-melee-blade",
  weaponMeleeHeavy: "weapon-melee-heavy",
  weaponMeleeLight: "weapon-melee-light",
  weaponPickup: "weapon-pickup",
  weaponRangedArcane: "weapon-ranged-arcane",
  weaponRangedBow: "weapon-ranged-bow",
  weaponRangedFirearm: "weapon-ranged-firearm",
  weaponRangedThrow: "weapon-ranged-throw",
  weaponUnequip: "weapon-unequip",
  whip: "combat-whip",
  wood: "impact-wood",
  woodAlt: "impact-woodalt",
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

/** Short, dry combat transients leave room for overlapping hits and movement. */
const combatSpecs = [
  {
    cue: "attack",
    design:
      "Small hot coal dropped and catching flame, soft fwip and crackle, 0.3s",
    id: THE_WANDERERS_AUDIO_IDS.evoCinderPlant,
    volume: 0.26,
  },
  {
    cue: "attack",
    design: "Ember coal bursting, tight fiery pop with bright sparks, 0.4s",
    id: THE_WANDERERS_AUDIO_IDS.evoCinderPop,
    volume: 0.38,
  },
  {
    cue: "attack",
    design:
      "Volcanic ground eruption, deep whump and roaring flame plume, 0.9s",
    id: THE_WANDERERS_AUDIO_IDS.evoErupt,
    volume: 0.68,
  },
  {
    cue: "attack",
    design:
      "Meteor whistling down for a split second then crashing with rocky explosion, 0.9s",
    id: THE_WANDERERS_AUDIO_IDS.evoMeteor,
    volume: 0.46,
  },
  {
    cue: "attack",
    design:
      "0.7s non-looping stylized fantasy RPG blink one-shot: snappy magical fire teleport whoosh with shimmering golden arcane chime and crackling embers left sizzling on the ground.",
    id: THE_WANDERERS_AUDIO_IDS.evoArchmageDrift,
    volume: 0.56,
  },
  {
    cue: "attack",
    design:
      "1.4s non-looping stylized fantasy RPG ultimate cast one-shot: deep resonant golden rune gong bursting into a sweeping roaring arcane firestorm vortex overhead.",
    id: THE_WANDERERS_AUDIO_IDS.evoArchmageStorm,
    volume: 0.68,
  },
  {
    cue: "attack",
    design:
      "0.65s non-looping stylized fantasy RPG meteor impact one-shot: sharp whistling fireball descent slamming cleanly into stone with a crisp booming fiery explosion and crackle.",
    id: THE_WANDERERS_AUDIO_IDS.evoArchmageImpact,
    volume: 0.52,
  },
  {
    cue: "attack",
    design:
      "0.9s non-looping stylized fantasy RPG combat one-shot: a blazing cosmic star whistling down from the sky and slamming cleanly into stone ground with a resonant golden chime, rock crunch, and ember sizzle.",
    id: THE_WANDERERS_AUDIO_IDS.evoStarfallImpact,
    volume: 0.62,
  },
  {
    cue: "attack",
    design:
      "0.55s non-looping stylized fantasy RPG dash one-shot: a nimble cosmic comet hero launching and snapping onto a glowing grounded star with an airy fiery whoosh and bright golden sparkle chime.",
    id: THE_WANDERERS_AUDIO_IDS.evoStarfallHop,
    volume: 0.58,
  },
  {
    cue: "attack",
    design:
      "Heavy stone slab cracking up through the ground with wet lava spatter, 0.8s",
    id: THE_WANDERERS_AUDIO_IDS.evoMagma,
    volume: 0.78,
  },
  {
    cue: "attack",
    design:
      "1.3s non-looping fantasy RPG spell cast one-shot: a royal crown of towering volcanic basalt spires erupting violently upward from cracked earth in rapid staggered succession! Massive booming obsidian stone crack and deep tectonic thud at 0.00 for the tall center spire, followed by crisp cascading basalt monolith scrapes rising out of molten gravel, glowing ember hiss, and a warm resonant dark-mineral harmonic ring settling cleanly by 1.3s. Weighty, heroic, regal, no voice, no music.",
    id: THE_WANDERERS_AUDIO_IDS.evoBasaltCrownRise,
    volume: 0.82,
  },
  {
    cue: "attack",
    design:
      "0.55s non-looping crisp fantasy RPG combat one-shot: a carved volcanic basalt spire firing a compact superheated fireball straight from its glowing ember core! Tight snappy molten stone pop and pressurized flame whoosh launch with bright crackling sparks trailing off cleanly by 0.55s so rapid repeated volleys never sound muddy. Punchy, focused, clean mid-high transient, no voice, no music.",
    id: THE_WANDERERS_AUDIO_IDS.evoBasaltFireball,
    volume: 0.56,
  },
  {
    cue: "attack",
    design:
      "0.95s non-looping fantasy RPG dash sound effect: an obsidian warlord igniting in roaring flames and blasting forward into a relentless blazing stampede! Explosive ignition flare and heavy volcanic hoof-slam takeoff at 0.00, surging into a fierce wide rush of roaring fire wind, crackling sparks, and grinding hot basalt gravel speeding forward, fading cleanly by 0.95s. Aggressive, heroic, fiery, no voice, no music.",
    id: THE_WANDERERS_AUDIO_IDS.evoWarlordStampede,
    volume: 0.78,
  },
  {
    cue: "attack",
    design:
      "0.85s non-looping fantasy RPG impact explosion one-shot: a flaming charge slamming to a halt in a sharp fiery mini explosion that ignites nearby enemies! Tight punchy bass thump and crispy magma blast snap at 0.00, bright spreading burst of roaring fire and sizzling flying embers decaying quickly to silence by 0.85s. Crisp, impactful, fiery, clean low end, no long reverb, no voice, no music.",
    id: THE_WANDERERS_AUDIO_IDS.evoWarlordBlast,
    volume: 0.8,
  },
  {
    cue: "attack",
    design:
      "0.42s non-looping crisp action RPG dash sound effect: a blazing shinobi wildfire flash-step teleport! Sharp electric-blue flame snap and fast whip-crack whoosh vanishing into hot crackling embers by 0.42s. Supersonic, agile, fierce, tight transient, clean tail, no voice, no ambience, no music.",
    id: THE_WANDERERS_AUDIO_IDS.evoWildfireFlash,
    volume: 0.72,
  },
  {
    cue: "attack",
    design:
      "0.85s non-looping fantasy RPG spell cast one-shot: consuming orbiting fire wisps and unleashing a pack of living wildfire spirits! Punchy fiery ignition pop and crisp electric-blue flame whoosh bursting radially into fluttering whistling spark trails decaying cleanly by 0.85s. Dynamic, lively, fierce, no long reverb, no voice, no ambience, no music.",
    id: THE_WANDERERS_AUDIO_IDS.evoWildfireBurst,
    volume: 0.78,
  },
  {
    cue: "impact",
    design:
      "0.32s non-looping crisp action RPG combat hit one-shot: a small living wildfire spirit bouncing off an enemy and stacking a burn! Tight bright ember snap, sizzling spark crackle, and playful fiery ricochet pop fading cleanly by 0.32s so rapid repeated bounces never sound muddy. Punchy, focused, clean mid-high transient, no voice, no ambience, no music.",
    id: THE_WANDERERS_AUDIO_IDS.evoWildfirePhantomHit,
    volume: 0.56,
  },
  {
    cue: "attack",
    design:
      "1.3s non-looping fantasy RPG combat sound effect: a giant blazing miniature sun igniting and surging forward! Deep warm sub-bass ignition whoosh at 0.00 expanding rapidly into a massive, full-bodied roar of intense furnace fire and rushing solar flame, laced with crisp crackling plasma embers fading cleanly by 1.3s. Weighty, fiery, awe-inspiring, dry open-air mix. Strictly fire and wind only — no bells, no chimes, no choir, no shimmer, no metallic tones, no voice, no music.",
    id: THE_WANDERERS_AUDIO_IDS.evoSolarSun,
    volume: 0.62,
  },
  {
    cue: "attack",
    design:
      "Radiant sun igniting, swelling golden whoosh with warm choral shimmer texture, 1.2s",
    id: THE_WANDERERS_AUDIO_IDS.evoSun,
    volume: 0.46,
  },
  {
    cue: "attack",
    design:
      "Ghostly blue flame curse igniting, hollow reversed whoosh and dark crackle, 1s",
    id: THE_WANDERERS_AUDIO_IDS.evoCurse,
    volume: 0.46,
  },
  {
    cue: "attack",
    design:
      "Phoenix wings unfurling, fiery feather flap with a rising bright shimmer, 0.9s",
    id: THE_WANDERERS_AUDIO_IDS.evoPhoenix,
    volume: 0.46,
  },
  {
    cue: "attack",
    design:
      "Tiny ice crystal forming, delicate glassy chime and frost creak, 0.3s",
    id: THE_WANDERERS_AUDIO_IDS.evoCrystalPlant,
    volume: 0.26,
  },
  {
    cue: "attack",
    design: "Ice crystal shattering into bright glass shards, crisp, 0.4s",
    id: THE_WANDERERS_AUDIO_IDS.evoCrystalPop,
    volume: 0.38,
  },
  {
    cue: "attack",
    design: "Volley of ice shards launched, fast glassy whooshes, 0.5s",
    id: THE_WANDERERS_AUDIO_IDS.evoShards,
    volume: 0.46,
  },
  {
    cue: "attack",
    design:
      "Massive ice pillars slamming up, deep glacial crack and crunch, 0.9s",
    id: THE_WANDERERS_AUDIO_IDS.evoGlacier,
    volume: 0.46,
  },
  {
    cue: "attack",
    design: "Icy gale surging, howling wind burst with sleet hiss, 1.2s",
    id: THE_WANDERERS_AUDIO_IDS.evoBlizzard,
    volume: 0.46,
  },
  {
    cue: "attack",
    design: "Shimmering aurora sweep, airy crystalline glissando whoosh, 1s",
    id: THE_WANDERERS_AUDIO_IDS.evoAurora,
    volume: 0.46,
  },
  {
    cue: "attack",
    design:
      "Huge icy scythe sweep, broad low blade whoosh ending in a cold ring, 0.7s",
    id: THE_WANDERERS_AUDIO_IDS.evoReap,
    volume: 0.46,
  },
  {
    cue: "attack",
    design:
      "Everything freezing solid at once, air sucked inward then hard ice snap, 1s",
    id: THE_WANDERERS_AUDIO_IDS.evoFreeze,
    volume: 0.46,
  },
  {
    cue: "attack",
    design:
      "Loud close-up wooden tap as a small acorn hits packed soil, single crisp warm knock, 0.2s",
    id: THE_WANDERERS_AUDIO_IDS.evoSeedPlant,
    volume: 0.42,
  },
  {
    cue: "attack",
    design:
      "Punchy fantasy RPG plant-sprout whoosh: crisp springy soil-pop transient launching immediately into a brisk, juicy rising leafy whoosh and swirling foliage burst as vines shoot upward. Bold, loud, clear, energetic across warm low-mid body and bright rushing leaf highs. No bells, no chimes, no harp, no dings, no music.",
    id: THE_WANDERERS_AUDIO_IDS.evoSeedBloom,
    volume: 0.58,
  },
  {
    cue: "attack",
    design:
      "Thorny vines tearing up through soil, creaking wood and rustling leaves, 0.9s",
    id: THE_WANDERERS_AUDIO_IDS.evoBramble,
    volume: 0.56,
  },
  {
    cue: "attack",
    design:
      "Heavy fantasy Briar Guillotine executioner blade plunging downward: rapid downward metallic cleaver whoosh slamming straight into earth with a colossal heavy ironwood-and-steel chop, snapping thorny vines, and a crisp venomous hiss, 0.85s",
    id: THE_WANDERERS_AUDIO_IDS.evoGuillotine,
    volume: 0.64,
  },
  {
    cue: "attack",
    design:
      "Swift dark-briar shadow ambush teleport: snappy rustling vine-root whip zip launching into a sharp thorny bramble burst and quick venomous sting, 0.42s",
    id: THE_WANDERERS_AUDIO_IDS.evoBriarAmbush,
    volume: 0.54,
  },
  {
    cue: "attack",
    design:
      "Regal ironwood antler wave erupting radially: punchy resonant hardwood crack and twisting gnarled timber surge sweeping outward with snapping branches and seismic wood shockwave, 0.65s",
    id: THE_WANDERERS_AUDIO_IDS.evoIronwoodCrown,
    volume: 0.6,
  },
  {
    cue: "attack",
    design:
      "Thunderous ironwood stag antler charge: heavy galloping woody hoofbeats accelerating with rushing wind and rattling gnarled antlers, 0.65s",
    id: THE_WANDERERS_AUDIO_IDS.evoStagCharge,
    volume: 0.56,
  },
  {
    cue: "attack",
    design: "Earthquake slam, deep ground thud with rolling rubble, 1s",
    id: THE_WANDERERS_AUDIO_IDS.evoQuake,
    volume: 0.56,
  },
  {
    cue: "attack",
    design:
      "Punchy 0.9s non-looping fantasy RPG sound effect, close-miked and dry: a massive stone behemoth stomps the ground and eight giant obsidian boulders heave violently up out of cracked earth! Deep seismic thud at 0.00 fused with heavy granite cracking and boulders rumbling upward through soil, weighty and crisp, fades cleanly by 0.9s. No voice, no music.",
    id: THE_WANDERERS_AUDIO_IDS.evoCragStomp,
    volume: 0.64,
  },
  {
    cue: "attack",
    design:
      "Short 0.3s non-looping fantasy RPG foley sound effect, close-miked and dry: two huge solid granite boulders slamming sharply together like giant heavy billiard balls! One tight resonant stone-on-stone clack and heavy knock at 0.00 with a brief crisp pebble scatter, punchy and clean, fully silent by 0.3s. No voice, no music.",
    id: THE_WANDERERS_AUDIO_IDS.evoBoulderClack,
    volume: 0.52,
  },
  {
    cue: "attack",
    design:
      "Short 0.65s non-looping fantasy RPG foley sound effect, close-miked and dry: a large cracked boulder crumbling and collapsing softly into rubble and dust! Crisp dry rock crack breaking apart into trickling gravel pebbles and a gentle dusty settling puff fading to silence by 0.65s. No voice, no music.",
    id: THE_WANDERERS_AUDIO_IDS.evoBoulderCrumble,
    volume: 0.36,
  },
  {
    cue: "attack",
    design:
      "Deep 1.4s non-looping fantasy RPG sound effect, close-miked and dry: a colossal magma behemoth taking a huge roaring inhale, sucking swirling fire and air violently inward! Low subterranean volcanic rumble swelling steadily in intensity fused with a rushing backward wind vacuum and crackling ember hiss rising in tension toward a massive release. No voice, no music, no chimes.",
    id: THE_WANDERERS_AUDIO_IDS.evoCataclysmInhale,
    volume: 0.78,
  },
  {
    cue: "attack",
    design:
      "Massive 1.6s non-looping fantasy RPG explosion sound effect: a volcanic behemoth unleashing an enormous burning cataclysm blast in every direction! Instant chest-rattling sub-bass boom and sharp magma eruption crack at 0.00, roaring wide wall of rushing flames and scattering embers, settling into a deep sizzling scorched-earth rumble fading cleanly by 1.6s. Bold, weighty, punchy, no voice, no music.",
    id: THE_WANDERERS_AUDIO_IDS.evoCataclysmBurst,
    volume: 0.8,
  },
  {
    cue: "attack",
    design:
      "Short 0.85s non-looping fantasy RPG sound effect, close-miked and dry: a living obsidian mountain swelling larger as it charges up a giant rolling boulder dash! Deep subterranean magma rumble rising steadily in pitch and intensity with gritty grinding basalt rock slabs pressing outward, taut rising energy, no voice, no music, no chimes.",
    id: THE_WANDERERS_AUDIO_IDS.evoCragCharge,
    volume: 0.44,
  },
  {
    cue: "attack",
    design:
      "Massive 1.1s non-looping fantasy RPG explosion sound effect: a giant molten-cracked obsidian boulder detonates outward! Instant sharp shattering granite blast fused with a deep seismic sub-bass boom at 0.00, fiery magma whoosh, and heavy rock chunks scattering into a short fading rumble. Bold, punchy, fully gone by 1.1s. No voice, no music.",
    id: THE_WANDERERS_AUDIO_IDS.evoCragDetonate,
    volume: 0.68,
  },
  {
    cue: "attack",
    design:
      "Short 0.9s non-looping fantasy RPG sound effect, close-miked and dry: a massive boulder creature crouching down to charge up a giant leap, low rumbling bedrock tremor rising slowly in tension with gritty stone slabs grinding softly together, crisp subtle crystal hum climbing slightly at the end. No voice, no music, no chimes.",
    id: THE_WANDERERS_AUDIO_IDS.evoMonolithCharge,
    volume: 0.42,
  },
  {
    cue: "attack",
    design:
      "Crisp 0.9s non-looping fantasy RPG sound effect: a hero leaps skyward and ignites into a roaring phoenix! Instant explosive whoosh of blazing wings flapping upward fused with a bright soaring harmonic ember shimmer and fierce wind rush rising in pitch, punchy and majestic, fading cleanly by 0.9s. No voice, no words, no music.",
    id: THE_WANDERERS_AUDIO_IDS.evoPhoenixLaunch,
    volume: 0.62,
  },
  {
    cue: "attack",
    design:
      "Weighty 1.2s non-looping fantasy RPG impact and slide sound effect: a blazing phoenix dives straight down from the sky, crashes hard into the ground with a deep punchy fiery thud and sub-bass boom at 0.00, then immediately slides forward skimming the earth in a fierce roaring jet of crackling flames and rushing embers tapering off cleanly by 1.2s. Bold, visceral, no voice, no music.",
    id: THE_WANDERERS_AUDIO_IDS.evoPhoenixLand,
    volume: 0.72,
  },
  {
    cue: "attack",
    design:
      "Punchy 0.8s non-looping fantasy RPG sound effect: colossal stone monarch rockets straight up into the sky! Massive deep rock push-off thud at 0.00 fused directly into an intense rising upward wind blast and whipping air rush fading up into the clouds, dry tactile low-mid punch with crisp soaring highs. No voice, no music.",
    id: THE_WANDERERS_AUDIO_IDS.evoMonolithLaunch,
    volume: 0.56,
  },
  {
    cue: "attack",
    design:
      "Massive 1.5s non-looping fantasy RPG impact sound effect: a giant crystal-armored stone monolith crashes straight down from the sky! Instant sharp cracking stone impact fused with a huge deep seismic sub-bass slam at 0.00, brief shimmering golden crystal burst, and gritty broken boulders tumbling outward into a dwindling earthquake rumble. Bold, weighty, punchy, fully gone by 1.5s. No voice, no music.",
    id: THE_WANDERERS_AUDIO_IDS.evoMonolithCrash,
    volume: 0.78,
  },
  {
    cue: "attack",
    design:
      "Crisp 0.65s non-looping fantasy RPG telegraph sound effect: three glowing crystal fault lines tearing rapidly outward across stone ground! Fast snapping rock fracture zip at 0.00 racing outward with gritty scraping pebbles and a rising taut amber-crystal resonance hum building tension just before detonation. Dry, sharp, dramatic, no voice, no music.",
    id: THE_WANDERERS_AUDIO_IDS.evoTectonicTear,
    volume: 0.52,
  },
  {
    cue: "attack",
    design:
      "Punchy 1.1s non-looping fantasy RPG explosion sound effect: jagged golden crystal spires and mossy boulders erupt straight upward out of a cracked fault line! Snappy shattering stone-and-crystal blast fused with a tight heavy earth boom and bright sparkling mineral shards scattering downward. Clear, crunchy, energetic, fades cleanly by 1.1s. No voice, no music.",
    id: THE_WANDERERS_AUDIO_IDS.evoTectonicBurst,
    volume: 0.62,
  },
  {
    cue: "attack",
    design:
      "Punchy 0.9s non-looping fantasy RPG spore cloud launch sound effect: crisp bulbous mushroom puffball burst launching immediately into a bold, forceful rushing blast of pressurized mist and dense fizzy green spore clouds blowing outward, then tapering off softly into airy crackling hiss as the cloud slows down. No voices, no bells, no chimes, no music.",
    id: THE_WANDERERS_AUDIO_IDS.evoSpores,
    volume: 0.66,
  },
  {
    cue: "attack",
    design:
      "Punchy fantasy RPG giant tree eruption: crisp woody trunk crack and resonant wooden creak launching immediately into a brisk rising rush of thickening branches and a bright, lush burst of rustling fluttering leaves. Loud, clear, energetic across warm wooden midrange and crisp airy foliage highs without sub-bass rumble. No bells, no chimes, no harp, no dings, no music.",
    id: THE_WANDERERS_AUDIO_IDS.evoWorldtree,
    volume: 0.72,
  },
  {
    cue: "attack",
    design:
      "Stone obelisk landing with a heavy thud and a resonant rune hum, 0.9s",
    id: THE_WANDERERS_AUDIO_IDS.evoObelisk,
    volume: 0.56,
  },
  {
    cue: "impact",
    design:
      "Magical carved stone ward barrier deflecting an incoming bolt: crisp golden rune chime over a short muted stone ring, 0.35s",
    id: THE_WANDERERS_AUDIO_IDS.evoCitadelWard,
    volume: 0.42,
  },
  {
    cue: "impact",
    design:
      "Heavy ancient rune obelisk cracking and bursting open outward: chunky stone shatter crunch with a deep warm golden shield swell activating right after, 0.75s",
    id: THE_WANDERERS_AUDIO_IDS.evoObeliskShatter,
    volume: 0.52,
  },
  {
    cue: "attack",
    design:
      "Whirl of petals, silky flutter gust with a gentle bell sparkle, 0.8s",
    id: THE_WANDERERS_AUDIO_IDS.evoPetals,
    volume: 0.54,
  },
  {
    cue: "attack",
    design: "Soft breezy flame whoosh for a quick dodge dash, 0.3s",
    id: THE_WANDERERS_AUDIO_IDS.evoMoveEmber,
    volume: 0.24,
  },
  {
    cue: "attack",
    design: "Quick icy teleport, glassy blink and cold air puff, 0.35s",
    id: THE_WANDERERS_AUDIO_IDS.evoMoveFrost,
    volume: 0.32,
  },
  {
    cue: "attack",
    design: "Diving through soil, earthy burrow scoop with leafy rush, 0.45s",
    id: THE_WANDERERS_AUDIO_IDS.evoMoveVerdant,
    volume: 0.68,
  },
  {
    cue: "impact",
    design:
      "Solid dry granite thud with a crisp short pebble knock, balanced low-mid punch, no metallic hiss or sizzle. Loud, dry, one tight contact at time zero, 0.15s decay",
    id: THE_WANDERERS_AUDIO_IDS.stoneAlt,
    volume: 0.55,
  },
  {
    cue: "impact",
    design:
      "Heavy stone impact with a crisp granite crack and tiny gravel ticks. Loud, dry, one tight contact at time zero, 0.15s decay",
    id: THE_WANDERERS_AUDIO_IDS.stone,
    volume: 0.55,
  },
  {
    cue: "impact",
    design:
      "One loud dry hardwood knock on solid oak timber, punchy clean midrange tap, immediate impact then total silence",
    id: THE_WANDERERS_AUDIO_IDS.woodAlt,
    volume: 0.55,
  },
  {
    cue: "impact",
    design:
      "One loud crisp wooden block hit, tight hollow oak whack, immediate impact then total silence",
    id: THE_WANDERERS_AUDIO_IDS.wood,
    volume: 0.55,
  },
  {
    cue: "impact",
    design:
      "Tight padded grassy puff impact with a soft woody pop and gentle dry bounce, no wet squelch, no balloon sound. Loud, dry, one tight contact at time zero, 0.15s decay",
    id: THE_WANDERERS_AUDIO_IDS.gelAlt,
    volume: 0.55,
  },
  {
    cue: "impact",
    design:
      "Crisp dry muffled moss-leaf thud with a soft springy low-mid bounce, no wet squelch, no sloshing. Loud, dry, one tight contact at time zero, 0.15s decay",
    id: THE_WANDERERS_AUDIO_IDS.gel,
    volume: 0.55,
  },
  {
    cue: "attack",
    design:
      "Crisp playing cards flicked at speed, papery snap followed by a slicing flutter. Full volume, punchy from the first millisecond, 0.25s",
    id: THE_WANDERERS_AUDIO_IDS.cards,
    volume: 0.78,
  },
  {
    cue: "attack",
    design:
      "Quick double bowstring snaps with ratchet clicks from a repeating crossbow. Full volume, punchy from the first millisecond, 0.25s",
    id: THE_WANDERERS_AUDIO_IDS.repeater,
    volume: 0.58,
  },
  {
    cue: "attack",
    design:
      "Short three-shot burst of tight staccato arcade gunfire with punchy mechanical chatter. Full volume, punchy from the first millisecond, 0.25s",
    id: THE_WANDERERS_AUDIO_IDS.automatic,
    volume: 0.63,
  },
  {
    cue: "attack",
    design:
      "Grenade tube launch, punchy compressed air thunk with a hollow resonant tail. Full volume, punchy from the first millisecond, 0.25s",
    id: THE_WANDERERS_AUDIO_IDS.grenade,
    volume: 0.5,
  },
  {
    cue: "attack",
    design:
      "Sweeping crescent blade, eerie descending metal hiss with a sharp leading slice. Full volume, punchy from the first millisecond, 0.25s",
    id: THE_WANDERERS_AUDIO_IDS.scythe,
    volume: 0.55,
  },
  {
    cue: "attack",
    design:
      "Single crisp heavy halberd polearm air slash whoosh, clean deep wind swoosh with a tight subtle steel slice edge, immediate transient from the first millisecond, 0.25s then silence",
    id: THE_WANDERERS_AUDIO_IDS.polearm,
    volume: 0.62,
  },
  {
    cue: "attack",
    design:
      "A single spear thrust, airy pointed zip and short woody shaft knock. Full volume, punchy from the first millisecond, 0.25s",
    id: THE_WANDERERS_AUDIO_IDS.spear,
    volume: 0.64,
  },
  {
    cue: "attack",
    design:
      "Three fast talon scratches fused into a crisp ripping swipe. Full volume, punchy from the first millisecond, 0.25s",
    id: THE_WANDERERS_AUDIO_IDS.claws,
    volume: 0.47,
  },
  {
    cue: "attack",
    design:
      "Massive two handed sword swing, deep broad blade whoosh with a sharp steel edge. Full volume, punchy from the first millisecond, 0.25s",
    id: THE_WANDERERS_AUDIO_IDS.greatsword,
    volume: 0.48,
  },
  {
    cue: "attack",
    design:
      "Heavy iron anchor swung through air with a chain tug and weighty metal clunk. Full volume, punchy from the first millisecond, 0.25s",
    id: THE_WANDERERS_AUDIO_IDS.anchor,
    volume: 0.51,
  },
  {
    cue: "attack",
    design:
      "Fast martial arts fist punch whoosh through air, crisp sharp air swoosh with tight weighty snap, 0.18s",
    id: THE_WANDERERS_AUDIO_IDS.punch,
    volume: 0.57,
  },
  {
    cue: "attack",
    design:
      "Punchy heavyweight uppercut impact, tight rising air swoosh into a firm padded mid-bass thump, crisp and clean without distortion, 0.28s",
    id: THE_WANDERERS_AUDIO_IDS.finisher,
    volume: 0.65,
  },
  {
    cue: "attack",
    design: "Bullwhip uncoils with a crisp rounded leather crack, 0.22s",
    id: THE_WANDERERS_AUDIO_IDS.whip,
    volume: 0.56,
  },
  {
    cue: "attack",
    design:
      "Nunchaku spin with a pair of woody clacks and tiny chain rattle, 0.24s",
    id: THE_WANDERERS_AUDIO_IDS.chain,
    volume: 0.59,
  },
  {
    cue: "attack",
    design: "Chunky oak shield bash with muted bronze rim clonk, 0.23s",
    id: THE_WANDERERS_AUDIO_IDS.shield,
    volume: 0.52,
  },
  {
    cue: "attack",
    design:
      "Mechanical crossbow latch click into taut wood snap and bolt hiss, 0.2s",
    id: THE_WANDERERS_AUDIO_IDS.crossbow,
    volume: 0.48,
  },
  {
    cue: "attack",
    design:
      "Hand cannon discharge, low punchy brass bark and short smoky tail, 0.32s",
    id: THE_WANDERERS_AUDIO_IDS.cannon,
    volume: 0.73,
  },
  {
    cue: "attack",
    design:
      "Short chunky shotgun blast with a tight scattering of pellets and wooden pump clack, 0.33s",
    id: THE_WANDERERS_AUDIO_IDS.scatter,
    volume: 0.51,
  },
  {
    cue: "attack",
    design: "Sharp rifle report with a narrow whistling air trail, 0.3s",
    id: THE_WANDERERS_AUDIO_IDS.sniper,
    volume: 0.76,
  },
  {
    cue: "attack",
    design:
      "Hollow bone clatter and ghostly compressed air burst launching a skull, 0.3s",
    id: THE_WANDERERS_AUDIO_IDS.skull,
    volume: 0.77,
  },
  {
    cue: "attack",
    design:
      "Flaming torch flung through air, brief fire rush with ember crackle, 0.24s",
    id: THE_WANDERERS_AUDIO_IDS.torch,
    volume: 0.75,
  },
  {
    cue: "attack",
    design:
      "Icy beam ignition, crisp frost crackling into a thin glassy hiss, 0.36s",
    id: THE_WANDERERS_AUDIO_IDS.frostRay,
    volume: 0.54,
  },
  {
    cue: "attack",
    design: "Electric beam snaps on with a bright forked lightning zap, 0.28s",
    id: THE_WANDERERS_AUDIO_IDS.arc,
    volume: 0.58,
  },
  {
    cue: "attack",
    design: "Focused sunbeam erupts with a hot rushing flare, 0.35s",
    id: THE_WANDERERS_AUDIO_IDS.solar,
    volume: 0.54,
  },
  {
    cue: "attack",
    design:
      "Dark sucking beam, reversed air rush into a deep hollow pulse, 0.38s",
    id: THE_WANDERERS_AUDIO_IDS.void,
    volume: 0.46,
  },
  {
    cue: "attack",
    design:
      "Clean single magic ink burst, warm airy whoosh expanding from a tight soft bass pop, immediate onset at time zero, single continuous decay, no second burst, no static sizzle, 0.4s",
    id: THE_WANDERERS_AUDIO_IDS.nova,
    volume: 0.39,
  },
  {
    cue: "impact",
    design:
      "Crisp short critical-hit accent, bright clean wooden crack with a delicate subtle chime sparkle, immediate onset at time zero, no harsh sizzle, 0.18s",
    id: THE_WANDERERS_AUDIO_IDS.crit,
    volume: 0.37,
  },
  {
    cue: "impact",
    design:
      "Perfect deflection, clean bright steel ping and soft recoil, 0.25s",
    id: THE_WANDERERS_AUDIO_IDS.parry,
    volume: 0.36,
  },
  {
    cue: "attack",
    design:
      "Playful compact moss-creature hop thump with a soft dry grassy puff and tiny leaf rustle, single clean gesture, no wet splat, no squelch, no rubbery flop, 0.25s",
    id: THE_WANDERERS_AUDIO_IDS.slime,
    volume: 0.44,
  },
  {
    cue: "attack",
    design:
      "Tiny mushroom archer shoots a thorn, springy stalk snap into a dart zip, 0.2s",
    id: THE_WANDERERS_AUDIO_IDS.thorn,
    volume: 0.42,
  },
  {
    cue: "attack",
    design:
      "Loud close-up dry dirt eruption, single punchy earthy thud and brief gravel pop, 0.35s",
    id: THE_WANDERERS_AUDIO_IDS.burrow,
    volume: 0.48,
  },
  {
    cue: "attack",
    design:
      "Heavy wooden treasure chest lid snapping shut with a crisp dry timber clack and short brass latch knock, strong mid-range body, immediate onset, no sub boom, 0.25s",
    id: THE_WANDERERS_AUDIO_IDS.mimic,
    volume: 0.48,
  },
  {
    cue: "attack",
    design:
      "Clean medium-loud dry wooden branch creak with a brief crisp leaf snap, single forest spell cast, 0.35s",
    id: THE_WANDERERS_AUDIO_IDS.root,
    volume: 0.44,
  },
  {
    cue: "attack",
    design:
      "One tight wooden bowstring twang firing a small dart arrow, clean woody pluck then pure silence",
    id: THE_WANDERERS_AUDIO_IDS.briar,
    volume: 0.46,
  },
  {
    cue: "attack",
    design:
      "Three tiny fire seeds spat in a rapid fan, crackling pops and airy zip, 0.3s",
    id: THE_WANDERERS_AUDIO_IDS.volley,
    volume: 0.46,
  },
  {
    cue: "attack",
    design:
      "Loud close-up dry twig snap and taut rope whip crack, single crisp woody clamp, 0.28s",
    id: THE_WANDERERS_AUDIO_IDS.snare,
    volume: 0.46,
  },
  {
    cue: "attack",
    design:
      "One quick low cloth whoosh into a soft padded shoulder thump, punchy melee dash then pure silence",
    id: THE_WANDERERS_AUDIO_IDS.lunge,
    volume: 0.46,
  },
  {
    cue: "death",
    design:
      "Massive stone forest golem collapses, deep boulder crash with a shower of gravel and snapping branches, 1.1s",
    id: THE_WANDERERS_AUDIO_IDS.collapse,
    volume: 0.45,
  },
] as const;

/** Canonical audio roster for The Wanderers (`the-wanderers`). */
export const THE_WANDERERS_AUDIO_SPECS: readonly TheWanderersAudioSpec[] = [
  ...combatSpecs.map(
    ({ id, cue, volume, design }): TheWanderersAudioSpec => ({
      cue,
      id,
      loop: false,
      prompt: `${theWanderersAudioTag(id)} ${design}. One immediate isolated action RPG sound effect, close and tactile with a clear transient, then silence. No voices, ambience or music.`,
      role: "effect",
      volume,
    }),
  ),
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
    prompt: `${theWanderersAudioTag(THE_WANDERERS_AUDIO_IDS.enemyHit)} Crisp punchy melee impact thwack with a clean woody snap and warm tight thump, no squishing or wet sounds, 0.18s gesture followed by silence, hand-drawn 2D action game hit SFX.`,
    role: "effect",
    volume: 0.4,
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
    cue: "attack",
    id: THE_WANDERERS_AUDIO_IDS.weaponMeleeLight,
    loop: false,
    prompt: `${theWanderersAudioTag(THE_WANDERERS_AUDIO_IDS.weaponMeleeLight)} Subtle crisp light melee flick whoosh for daggers, claws, or whip: soft airy cloth snap and gentle low impulse, quiet non-fatiguing 0.18s gesture followed by silence, cozy hand-drawn 2D action RPG SFX.`,
    role: "effect",
    volume: 0.57,
  },
  {
    cue: "attack",
    id: THE_WANDERERS_AUDIO_IDS.weaponMeleeBlade,
    loop: false,
    prompt: `${theWanderersAudioTag(THE_WANDERERS_AUDIO_IDS.weaponMeleeBlade)} Subtle sleek steel blade slice whisper for katana, spear, or scythe: gentle airy metallic swish without harsh ringing, quiet 0.2s gesture followed by silence, cozy hand-drawn 2D action RPG SFX.`,
    role: "effect",
    volume: 0.56,
  },
  {
    cue: "attack",
    id: THE_WANDERERS_AUDIO_IDS.weaponMeleeHeavy,
    loop: false,
    prompt: `${theWanderersAudioTag(THE_WANDERERS_AUDIO_IDS.weaponMeleeHeavy)} Subtle warm heavy weapon swing for greatsword, warhammer, or anchor: low muffled air swoosh with a soft muted weight impulse, restrained 0.26s gesture followed by silence, cozy hand-drawn 2D action RPG SFX.`,
    role: "effect",
    volume: 0.47,
  },
  {
    cue: "attack",
    id: THE_WANDERERS_AUDIO_IDS.weaponRangedBow,
    loop: false,
    prompt: `${theWanderersAudioTag(THE_WANDERERS_AUDIO_IDS.weaponRangedBow)} Subtle soft wooden bowstring release twang and brief feathery arrow zip, quiet non-intrusive 0.18s gesture followed by silence, cozy hand-drawn 2D action RPG SFX.`,
    role: "effect",
    volume: 0.51,
  },
  {
    cue: "attack",
    id: THE_WANDERERS_AUDIO_IDS.weaponRangedThrow,
    loop: false,
    prompt: `${theWanderersAudioTag(THE_WANDERERS_AUDIO_IDS.weaponRangedThrow)} Subtle light spinning throw flick for chakram, throwing cards, or torch: brief soft airy spin swish, quiet 0.16s gesture followed by silence, cozy hand-drawn 2D action RPG SFX.`,
    role: "effect",
    volume: 0.62,
  },
  {
    cue: "attack",
    id: THE_WANDERERS_AUDIO_IDS.weaponRangedArcane,
    loop: false,
    prompt: `${theWanderersAudioTag(THE_WANDERERS_AUDIO_IDS.weaponRangedArcane)} Subtle warm hollow magical bolt cast pop with a tiny delicate shimmer tail for wand or arcane projectile, quiet 0.2s gesture followed by silence, cozy hand-drawn 2D action RPG SFX.`,
    role: "effect",
    volume: 0.58,
  },
  {
    cue: "attack",
    id: THE_WANDERERS_AUDIO_IDS.weaponRangedFirearm,
    loop: false,
    prompt: `${theWanderersAudioTag(THE_WANDERERS_AUDIO_IDS.weaponRangedFirearm)} Subtle dampened storybook brass pop-snap shot for pistol or rifle, soft muffled percussion without loud gunshot harshness, quiet 0.16s gesture followed by silence, cozy hand-drawn 2D action RPG SFX.`,
    role: "effect",
    volume: 0.41,
  },
  {
    cue: "attack",
    id: THE_WANDERERS_AUDIO_IDS.weaponBeamCast,
    loop: false,
    prompt: `${theWanderersAudioTag(THE_WANDERERS_AUDIO_IDS.weaponBeamCast)} Subtle gentle crystalline beam hum pulse with a soft harmonic shimmer for prism staff or laser ray, quiet non-fatiguing 0.24s gesture followed by silence, cozy hand-drawn 2D action RPG SFX.`,
    role: "effect",
    volume: 0.43,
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
    cue: "attack",
    id: THE_WANDERERS_AUDIO_IDS.golemRoar,
    loop: false,
    prompt: `${theWanderersAudioTag(THE_WANDERERS_AUDIO_IDS.golemRoar)} Powerful primal monster boss roar of a giant mossy gorilla-like forest golem: deep guttural beast bellow and fierce resonant chest growl layered over a subtle low seismic earth rumble, ferocious 1.35s boss battle cry SFX followed by clean silence, no music, fantasy action RPG.`,
    role: "effect",
    volume: 0.36,
  },
  {
    cue: "attack",
    id: THE_WANDERERS_AUDIO_IDS.golemLeap,
    loop: false,
    prompt: `${theWanderersAudioTag(THE_WANDERERS_AUDIO_IDS.golemLeap)} Massive stone golem launching itself skyward with a heavy booming rock push-off, rushing deep wind whoosh, and tumbling gravel spray, punchy 0.55s monster jump SFX followed by silence, fantasy action RPG.`,
    role: "effect",
    volume: 0.34,
  },
  {
    cue: "impact",
    id: THE_WANDERERS_AUDIO_IDS.golemSlam,
    loop: false,
    prompt: `${theWanderersAudioTag(THE_WANDERERS_AUDIO_IDS.golemSlam)} Huge ancient stone golem smashing colossal boulder fists straight into mossy earth, earth-shattering sub-bass impact thud with crunchy cracking rock debris, heavy root snap, and resonant shockwave boom, punchy 0.75s boss slam SFX followed by silence, fantasy action RPG.`,
    role: "effect",
    volume: 0.4,
  },
  {
    cue: "impact",
    id: THE_WANDERERS_AUDIO_IDS.golemDonutRing,
    loop: false,
    prompt: `${theWanderersAudioTag(THE_WANDERERS_AUDIO_IDS.golemDonutRing)} Expanding seismic earth shockwave ring erupting across stone floor, deep sweeping resonant bass pulse layered with cascading shattered slate and vibrating moss-covered rock ring reverberation, clean 0.8s boss AOE SFX followed by silence, fantasy action RPG.`,
    role: "effect",
    volume: 0.38,
  },
  {
    cue: "attack",
    id: THE_WANDERERS_AUDIO_IDS.golemDash,
    loop: false,
    prompt: `${theWanderersAudioTag(THE_WANDERERS_AUDIO_IDS.golemDash)} Massive heavy stone golem bull-charging forward at high speed, grinding granite scrape and violent rushing wind swoosh over pounding heavy boulder footsteps and flying grit, urgent 0.45s monster charge SFX followed by silence, fantasy action RPG.`,
    role: "effect",
    volume: 0.34,
  },
  {
    cue: "impact",
    id: THE_WANDERERS_AUDIO_IDS.golemFissure,
    loop: false,
    prompt: `${theWanderersAudioTag(THE_WANDERERS_AUDIO_IDS.golemFissure)} Violent jagged earth fissure ripping open straight across ancient stone tiles, tearing seismic rock crack followed by a sharp upward burst of splintering boulders, roots, and crumbling rubble, punchy 0.65s earth-split boss attack SFX followed by silence, fantasy action RPG.`,
    role: "effect",
    volume: 0.36,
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

/** Resolved weapon cast sound effect id and playback tuning. */
export interface WeaponAttackSoundCue {
  id: TheWanderersAudioId;
  pitchJitter: number;
  volumeScale: number;
}

const ids = THE_WANDERERS_AUDIO_IDS;
/** Each base weapon has its own attack sample. Gains above balance the initial transient, not the silent tail. */
export const WEAPON_SOUNDS = {
  anchor: ids.anchor,
  "arc-conduit": ids.arc,
  "arcane-bolt": ids.weaponRangedArcane,
  bow: ids.weaponRangedBow,
  chakram: ids.weaponRangedThrow,
  claws: ids.claws,
  crossbow: ids.crossbow,
  "frost-ray": ids.frostRay,
  greatsword: ids.greatsword,
  "grenade-launcher": ids.grenade,
  "hand-cannon": ids.cannon,
  katana: ids.weaponMeleeBlade,
  "machine-gun": ids.automatic,
  nunchucks: ids.chain,
  pistol: ids.weaponRangedFirearm,
  polearm: ids.polearm,
  "prism-staff": ids.weaponBeamCast,
  punch: ids.punch,
  "repeater-crossbow": ids.repeater,
  scythe: ids.scythe,
  shield: ids.shield,
  shotgun: ids.scatter,
  "skull-cannon": ids.skull,
  "sniper-rifle": ids.sniper,
  "solar-lance": ids.solar,
  spear: ids.spear,
  "throwing-cards": ids.cards,
  torches: ids.torch,
  "twin-daggers": ids.weaponMeleeLight,
  "void-siphon": ids.void,
  warhammer: ids.weaponMeleeHeavy,
  whip: ids.whip,
} satisfies Record<WeaponBaseKey, TheWanderersAudioId>;

/** Resolve a forged weapon or custom recipe, giving rapid volleys more headroom. */
export function resolveWeaponAttackSound(
  recipe: { delivery: string; nodes?: ReadonlyArray<{ featureId?: string }> },
  options?: { chargeRatio?: number; weaponKey?: WeaponBaseKey },
): WeaponAttackSoundCue {
  const node = recipe.nodes?.find((n) => n.featureId?.includes("-weapon:"));
  const key = options?.weaponKey ?? node?.featureId?.split(":")[1];
  const boost = Math.max(0, Math.min(1, options?.chargeRatio ?? 0));
  let id: TheWanderersAudioId = ids.weaponRangedArcane;
  if (key && Object.hasOwn(WEAPON_SOUNDS, key))
    id = WEAPON_SOUNDS[key as WeaponBaseKey];
  else if (recipe.delivery === "beam") id = ids.weaponBeamCast;
  else if (recipe.delivery === "melee") id = ids.weaponMeleeLight;
  else if (recipe.delivery === "movement") id = ids.dodge;
  else if (recipe.delivery === "area") id = ids.nova;
  if (key === "punch" && boost >= 0.45) id = ids.finisher;
  const rapid = key === "machine-gun" || key === "repeater-crossbow";
  return {
    id,
    pitchJitter: rapid ? 0.12 : 0.075,
    volumeScale: rapid ? 0.68 : 1 + boost * 0.22,
  };
}
