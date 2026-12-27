import { powerRecipeToDraft } from "../powerLab/compiler";
import type { PowerRecipe } from "../powerLab/types";
import {
  createDefaultSandboxDraft,
  getSandboxDraftSummary,
  type SandboxDraft,
} from "../sandboxBuilder";
import type {
  EnemyBodyShape,
  EnemyBodyShapeMeta,
  EnemyConstructBlueprint,
  EnemyInteractionTraitId,
  EnemyInteractionTraitMeta,
  EnemyMovementBehaviorId,
  EnemyMovementBehaviorMeta,
  EnemyMovementTuning,
  EnemyPowerSlot,
  EnemyRole,
  EnemySignatureAttackId,
  EnemySignatureAttackMeta,
  EnemyStatProfileId,
  EnemyStatProfileMeta,
  EnemyTemperamentId,
} from "./types";

/** Ordered list of all 24 hand-drawn monster silhouettes. */
export const ALL_ENEMY_BODY_SHAPES: readonly EnemyBodyShape[] = [
  "slime",
  "sprite",
  "golem",
  "beetle",
  "spider",
  "mushroom",
  "skeleton",
  "floating-eye",
  "crystal",
  "bat",
  "cultist",
  "mimic-chest",
  "burrower-worm",
  "crab",
  "imp",
  "wraith",
  "plant-beast",
  "knight",
  "serpent",
  "elemental",
  "automaton",
  "toad",
  "tentacle",
  "goblin",
];

/** Ordered list of all 10 one-click enemy stat profiles. */
export const ALL_ENEMY_STAT_PROFILES: readonly EnemyStatProfileId[] = [
  "swarmer",
  "skirmisher",
  "assassin",
  "glass-cannon",
  "sniper",
  "support",
  "artillery",
  "bruiser",
  "juggernaut",
  "miniboss",
];

/** Catalog of 10 rapid combat stat weight-classes for tuning any enemy look. */
export const ENEMY_STAT_PROFILE_CATALOG: Record<
  EnemyStatProfileId,
  EnemyStatProfileMeta
> = {
  artillery: {
    hint: "72 HP · slow/rooted zone control",
    id: "artillery",
    label: "Artillery",
    scale: 1.05,
    stats: {
      aggroRadius: 10,
      attackCooldownSeconds: 1.8,
      attackDamage: 13,
      attackRange: 7.2,
      leashRadius: 14,
      maxHealth: 72,
      moveSpeed: 0.8,
      telegraphSeconds: 0.75,
      xpReward: 32,
    },
  },
  assassin: {
    hint: "38 HP · lightning ambush striker",
    id: "assassin",
    label: "Assassin",
    scale: 0.92,
    stats: {
      aggroRadius: 9.5,
      attackCooldownSeconds: 1.5,
      attackDamage: 16,
      attackRange: 2.2,
      leashRadius: 14,
      maxHealth: 38,
      moveSpeed: 3.8,
      telegraphSeconds: 0.48,
      xpReward: 30,
    },
  },
  bruiser: {
    hint: "88 HP · sturdy melee frontliner",
    id: "bruiser",
    label: "Bruiser",
    scale: 1.15,
    stats: {
      aggroRadius: 8.8,
      attackCooldownSeconds: 2.3,
      attackDamage: 15,
      attackRange: 2.5,
      leashRadius: 12,
      maxHealth: 88,
      moveSpeed: 2.3,
      telegraphSeconds: 0.78,
      xpReward: 34,
    },
  },
  "glass-cannon": {
    hint: "28 HP · hits hard, dies fast",
    id: "glass-cannon",
    label: "Glass Cannon",
    scale: 0.94,
    stats: {
      aggroRadius: 9.5,
      attackCooldownSeconds: 1.8,
      attackDamage: 20,
      attackRange: 5.8,
      leashRadius: 13,
      maxHealth: 28,
      moveSpeed: 2.9,
      telegraphSeconds: 0.65,
      xpReward: 28,
    },
  },
  juggernaut: {
    hint: "150 HP · slow, massive tank",
    id: "juggernaut",
    label: "Juggernaut",
    scale: 1.32,
    stats: {
      aggroRadius: 8.5,
      attackCooldownSeconds: 2.9,
      attackDamage: 22,
      attackRange: 2.8,
      leashRadius: 11,
      maxHealth: 150,
      moveSpeed: 1.6,
      telegraphSeconds: 1.0,
      xpReward: 48,
    },
  },
  miniboss: {
    hint: "220 HP · room centerpiece threat",
    id: "miniboss",
    label: "Mini-Boss",
    scale: 1.45,
    stats: {
      aggroRadius: 10.5,
      attackCooldownSeconds: 2.1,
      attackDamage: 24,
      attackRange: 3.5,
      leashRadius: 15,
      maxHealth: 220,
      moveSpeed: 2.2,
      telegraphSeconds: 0.85,
      xpReward: 75,
    },
  },
  skirmisher: {
    hint: "42 HP · agile hit-and-run",
    id: "skirmisher",
    label: "Skirmisher",
    scale: 0.98,
    stats: {
      aggroRadius: 9.5,
      attackCooldownSeconds: 1.9,
      attackDamage: 9,
      attackRange: 5.5,
      leashRadius: 13,
      maxHealth: 42,
      moveSpeed: 3.2,
      telegraphSeconds: 0.6,
      xpReward: 24,
    },
  },
  sniper: {
    hint: "36 HP · long wind-up, lethal range",
    id: "sniper",
    label: "Sniper",
    scale: 0.95,
    stats: {
      aggroRadius: 11,
      attackCooldownSeconds: 2.6,
      attackDamage: 17,
      attackRange: 8.0,
      leashRadius: 14,
      maxHealth: 36,
      moveSpeed: 2.1,
      telegraphSeconds: 0.95,
      xpReward: 30,
    },
  },
  support: {
    hint: "52 HP · keeps the room alive",
    id: "support",
    label: "Support",
    scale: 1.0,
    stats: {
      aggroRadius: 10,
      attackCooldownSeconds: 2.5,
      attackDamage: 8,
      attackRange: 6.5,
      leashRadius: 14,
      maxHealth: 52,
      moveSpeed: 2.8,
      telegraphSeconds: 0.7,
      xpReward: 34,
    },
  },
  swarmer: {
    hint: "24 HP · fast, fragile pack runner",
    id: "swarmer",
    label: "Swarmer",
    scale: 0.78,
    stats: {
      aggroRadius: 9.5,
      attackCooldownSeconds: 1.3,
      attackDamage: 6,
      attackRange: 1.7,
      leashRadius: 14,
      maxHealth: 24,
      moveSpeed: 3.7,
      telegraphSeconds: 0.45,
      xpReward: 14,
    },
  },
};

/** Catalog of 24 monster silhouettes inspired by Sephiria, Hades, Gungeon, Isaac, Hollow Knight, Dead Cells, Moonlighter, Don't Starve, Terraria, and Nuclear Throne. */
export const ENEMY_BODY_SHAPE_CATALOG: Record<
  EnemyBodyShape,
  EnemyBodyShapeMeta
> = {
  automaton: {
    defaultBaseKind: "slime",
    hint: "Clockwork chassis & spinning gear",
    id: "automaton",
    label: "Clockwork Drone",
  },
  bat: {
    defaultBaseKind: "sprite",
    hint: "Flapping wings & sharp fangs",
    id: "bat",
    label: "Winged Bat",
  },
  beetle: {
    defaultBaseKind: "slime",
    hint: "6-legged armored insectoid",
    id: "beetle",
    label: "Insectoid Beetle",
  },
  "burrower-worm": {
    defaultBaseKind: "slime",
    hint: "Segmented tunnel crawler",
    id: "burrower-worm",
    label: "Burrower Worm",
  },
  crab: {
    defaultBaseKind: "slime",
    hint: "Broad shell & snapping claws",
    id: "crab",
    label: "Armored Crab",
  },
  crystal: {
    defaultBaseKind: "sprite",
    hint: "Hovering faceted prism",
    id: "crystal",
    label: "Crystal Sentinel",
  },
  cultist: {
    defaultBaseKind: "sprite",
    hint: "Hooded robed spellcaster",
    id: "cultist",
    label: "Hooded Cultist",
  },
  elemental: {
    defaultBaseKind: "sprite",
    hint: "Flickering flame/frost wisp core",
    id: "elemental",
    label: "Elemental",
  },
  "floating-eye": {
    defaultBaseKind: "sprite",
    hint: "Hovering orb with tracking iris",
    id: "floating-eye",
    label: "Floating Eye",
  },
  goblin: {
    defaultBaseKind: "slime",
    hint: "Pointed ears & spiked raider club",
    id: "goblin",
    label: "Goblin Raider",
  },
  golem: {
    defaultBaseKind: "meadow-boss",
    hint: "Chunky stone brute",
    id: "golem",
    label: "Stone Golem",
  },
  imp: {
    defaultBaseKind: "sprite",
    hint: "Curved devil horns & barbed tail",
    id: "imp",
    label: "Horned Imp",
  },
  knight: {
    defaultBaseKind: "slime",
    hint: "Visored helm, pauldrons & lance",
    id: "knight",
    label: "Armored Sentry",
  },
  "mimic-chest": {
    defaultBaseKind: "slime",
    hint: "Loot chest with jagged jaws",
    id: "mimic-chest",
    label: "Chest Mimic",
  },
  mushroom: {
    defaultBaseKind: "slime",
    hint: "Spotted cap spore-shooter",
    id: "mushroom",
    label: "Fungal Shroom",
  },
  "plant-beast": {
    defaultBaseKind: "slime",
    hint: "Leafy collar & snapping petal jaws",
    id: "plant-beast",
    label: "Carnivorous Plant",
  },
  serpent: {
    defaultBaseKind: "slime",
    hint: "Coiled scales, hood & forked tongue",
    id: "serpent",
    label: "Coiled Serpent",
  },
  skeleton: {
    defaultBaseKind: "slime",
    hint: "Undead skull & ribcage",
    id: "skeleton",
    label: "Skeleton",
  },
  slime: {
    defaultBaseKind: "slime",
    hint: "Compact, bouncy blob",
    id: "slime",
    label: "Slime",
  },
  spider: {
    defaultBaseKind: "slime",
    hint: "8 skittering legs & cluster eyes",
    id: "spider",
    label: "Arachnid Spider",
  },
  sprite: {
    defaultBaseKind: "sprite",
    hint: "Light, floaty star-wisp",
    id: "sprite",
    label: "Star Sprite",
  },
  tentacle: {
    defaultBaseKind: "slime",
    hint: "Writhing lasher emerging from rift",
    id: "tentacle",
    label: "Tentacle Horror",
  },
  toad: {
    defaultBaseKind: "slime",
    hint: "Squat hopper with spring legs",
    id: "toad",
    label: "Hopper Toad",
  },
  wraith: {
    defaultBaseKind: "sprite",
    hint: "Tapering ghostly veil & trail wisps",
    id: "wraith",
    label: "Phantom Wraith",
  },
};

/**
 * Resolves the active `EnemyBodyShape` for a blueprint, falling back cleanly
 * for older saved constructs that only stored `baseKind`.
 * @param blueprint - Enemy construct blueprint
 * @returns Resolved `EnemyBodyShape`
 */
export function resolveEnemyBodyShape(
  blueprint: Pick<EnemyConstructBlueprint, "baseKind" | "bodyShape">,
): EnemyBodyShape {
  if (blueprint.bodyShape) return blueprint.bodyShape;
  if (blueprint.baseKind === "meadow-boss") return "golem";
  return blueprint.baseKind;
}

/** Ordered list of all enemy movement behaviors. */
export const ALL_ENEMY_MOVEMENT_BEHAVIORS: readonly EnemyMovementBehaviorId[] =
  [
    "chase",
    "flank",
    "kite",
    "burrow",
    "lunge-dash",
    "teleport-ambush",
    "leap-slam",
    "turret",
    "kamikaze",
    "ambush-mimic",
    "coward-support",
  ];

/** Ordered list of all composable enemy interaction traits. */
export const ALL_ENEMY_INTERACTION_TRAITS: readonly EnemyInteractionTraitId[] =
  [
    "directional-shield",
    "armor-plates",
    "stone-shell-cycle",
    "projectile-reflect",
    "splitter",
    "thorns-shell",
    "regenerator",
    "death-burst",
    "enrage-low-hp",
    "avenger-enrage",
    "tether-aura",
    "hazard-trail",
    "sticky-webber",
    "ally-shield-pulse",
    "ally-healer",
    "target-dummy",
  ];

/** Ordered list of enemy-only signature attacks (bullet-hell, mortars, summons, sticky webs). */
export const ALL_ENEMY_SIGNATURE_ATTACKS: readonly EnemySignatureAttackId[] = [
  "spiral-barrage",
  "cross-volley",
  "mortar-lob",
  "summon-adds",
  "web-shot",
];

/** Display labels for enemy tactical roles. */
export const ENEMY_ROLE_LABELS: Record<EnemyRole, string> = {
  ambusher: "Ambusher",
  artillery: "Artillery",
  bruiser: "Bruiser",
  controller: "Controller",
  skirmisher: "Skirmisher",
  swarmer: "Swarmer",
  vanguard: "Vanguard",
};

/** Catalog of movement behaviors with telegraph & counterplay guidance. */
export const ENEMY_MOVEMENT_CATALOG: Record<
  EnemyMovementBehaviorId,
  EnemyMovementBehaviorMeta
> = {
  "ambush-mimic": {
    cooldownSeconds: 0,
    counterplay:
      "Spot its subtle shimmer and wake it from max range so you have room to dodge its opening burst.",
    hint: "Plays dead / disguised, then ambushes",
    id: "ambush-mimic",
    label: "Disguised Mimic",
    summary:
      "Stays camouflaged and dormant until you walk close (or strike it), then snaps awake with an opening burst and fierce pursuit.",
    telegraphCue: "Faint shimmer while dormant, then sudden wake burst",
  },
  burrow: {
    cooldownSeconds: 4.6,
    counterplay:
      "Watch the rumbling dirt ring under your feet and dash out just before eruption, then punish the recovery.",
    hint: "Tunnels underground, erupts under you",
    id: "burrow",
    label: "Burrow & Erupt",
    summary:
      "Submerges underground (untargetable), tunnels toward the player leaving dust tremors, then erupts with an AoE burst.",
    telegraphCue: "Expanding rumbling earth ring at emergence point",
  },
  chase: {
    cooldownSeconds: 0,
    counterplay:
      "Kite backwards, interrupt with stun/chill, or dodge through its telegraphed strike.",
    hint: "Walks straight at you",
    id: "chase",
    label: "Direct Pursuer",
    summary:
      "Relentlessly closes distance along a direct vector and pressures the player into moving.",
    telegraphCue: "Red impact circle or aim line before strike",
  },
  "coward-support": {
    cooldownSeconds: 0,
    counterplay:
      "Dive past the frontline to take it out first before it keeps healing or shielding the room.",
    hint: "Flees behind allies & casts support",
    id: "coward-support",
    label: "Backline Retreater",
    summary:
      "Actively runs away from the player and hugs nearby allies, casting support pulses or summons from safety.",
    telegraphCue: "Retreats on approach and channels pulses from afar",
  },
  flank: {
    cooldownSeconds: 0,
    counterplay:
      "Track its orbit direction and lead your shots or dash inside its strafe ring.",
    hint: "Circles you at mid-range",
    id: "flank",
    label: "Flank & Circle-Strafe",
    summary:
      "Orbits laterally at mid-range to pressure your blind side, reversing direction after attacks.",
    telegraphCue: "Pauses orbit briefly to lock aim before firing",
  },
  kamikaze: {
    cooldownSeconds: 0,
    counterplay:
      "Shoot, chill, or stun it at range—if it gets close, dash out of the expanding fuse ring before it blows.",
    hint: "Sprints in & self-destructs",
    id: "kamikaze",
    label: "Suicide Rusher",
    summary:
      "Charges straight at you at high speed; once within blast distance, arms a flashing self-destruct ring and detonates.",
    telegraphCue: "Rapidly flashing fuse & expanding blast circle",
  },
  kite: {
    cooldownSeconds: 0,
    counterplay:
      "Use gap-closers, dodge-dashes, or ranged reflects to punish its retreat.",
    hint: "Keeps its distance and shoots",
    id: "kite",
    label: "Skirmisher / Kiter",
    summary:
      "Holds optimal ranged spacing and backpedals whenever the player closes inside comfort range.",
    telegraphCue: "Dashed red aim trajectory while holding stance",
  },
  "leap-slam": {
    cooldownSeconds: 4.2,
    counterplay:
      "Step out of the marked landing zone during hang-time; punish immediately on touchdown.",
    hint: "Jumps onto a marked landing zone",
    id: "leap-slam",
    label: "Leap Slam",
    summary:
      "Vaults high into the air (briefly airborne) toward a locked landing ring and crashes down with a shockwave.",
    telegraphCue: "Growing ground shadow & target ring at landing spot",
  },
  "lunge-dash": {
    cooldownSeconds: 3.6,
    counterplay:
      "Sidestep perpendicular to the locked dash lane; it slides past into a brief recovery window.",
    hint: "Locks a lane, then charges through",
    id: "lunge-dash",
    label: "Committed Lunge Dash",
    summary:
      "Locks a directional lane, then charges through at high speed with a committed overshoot and recovery pause.",
    telegraphCue: "Locked crimson charge lane before high-speed surge",
  },
  "teleport-ambush": {
    cooldownSeconds: 4.4,
    counterplay:
      "Look for the arrival sigil behind or beside you and dodge-roll as it materializes.",
    hint: "Blinks onto your flank",
    id: "teleport-ambush",
    label: "Blink Ambush",
    summary:
      "Vanishes in an ink puff and blinks behind or to the player's flank before unleashing its attack.",
    telegraphCue: "Shimmering arrival ring at blink destination",
  },
  turret: {
    cooldownSeconds: 0,
    counterplay:
      "Strafe around its firing rhythm or burn it down—it cannot move or dodge out of your AoE.",
    hint: "Rooted in place, fires volleys",
    id: "turret",
    label: "Stationary Turret",
    summary:
      "Anchored to its spawn point (never chases or retreats), turning to fire relentless telegraphed volleys and beams.",
    telegraphCue: "Grounded anchor pedestal & steady aim line",
  },
};

/** Catalog of composable interaction traits that shape combat counterplay. */
export const ENEMY_TRAIT_CATALOG: Record<
  EnemyInteractionTraitId,
  EnemyInteractionTraitMeta
> = {
  "ally-healer": {
    counterplay:
      "Target the medic first—it heals other injured enemies (never other medics) every few seconds.",
    hint: "Heals nearby injured allies",
    id: "ally-healer",
    label: "Field Medic",
    summary:
      "Periodically pulses a green heal wave to injured nearby allies (non-self-healing), forcing target prioritization.",
  },
  "ally-shield-pulse": {
    counterplay:
      "Kill the Voidstone shielder first so it stops refreshing barriers on nearby enemies.",
    hint: "Pulses shields onto nearby allies",
    id: "ally-shield-pulse",
    label: "Voidstone Shielder",
    summary:
      "Periodically emits a golden ward pulse that grants nearby allies a damage-absorbing shield.",
  },
  "armor-plates": {
    counterplay:
      "Use rapid multi-hit flurries, DoTs, or multi-shot cones to strip all 3 plates quickly.",
    hint: "3 plates soak 65% until broken",
    id: "armor-plates",
    label: "Plated Shell (3×)",
    summary:
      "Starts with 3 shatterable armor plates that absorb 65% of each incoming hit until broken.",
  },
  "avenger-enrage": {
    counterplay:
      "Kill the Avenger first—leaving it for last turns it into a fast, healed juggernaut.",
    hint: "Powers up when allies die",
    id: "avenger-enrage",
    label: "Avenger",
    summary:
      "Whenever another enemy dies nearby, heals 15% HP and gains stacking speed & attack haste.",
  },
  "death-burst": {
    counterplay:
      "Step back or finish it at range — its core detonates on defeat.",
    hint: "Explodes when killed",
    id: "death-burst",
    label: "Volatile Core",
    summary:
      "Explodes in a damaging blast radius upon death, punishing careless point-blank kills.",
  },
  "directional-shield": {
    counterplay:
      "Circle behind, flank after a committed dash, or stun it to drop the frontal guard.",
    hint: "Blocks hits from the front",
    id: "directional-shield",
    label: "Directional Shield",
    summary:
      "Projects a frontal arc shield that blocks 70% of damage from the front and deflects knockback.",
  },
  "enrage-low-hp": {
    counterplay:
      "Burst it down below 40% HP or keep crowd-control ready for its faster attacks.",
    hint: "Faster below 40% HP",
    id: "enrage-low-hp",
    label: "Bloodied Frenzy",
    summary:
      "Below 40% HP, ignites with crimson fury (+35% move speed, -25% attack cooldown).",
  },
  "hazard-trail": {
    counterplay:
      "Do not chase directly in its footprints—cut corners or attack from the side.",
    hint: "Leaves damaging puddles behind",
    id: "hazard-trail",
    label: "Hazard Trail",
    summary:
      "Continuously drops lingering burning/toxic puddles behind itself as it moves, cutting off pursuit paths.",
  },
  "projectile-reflect": {
    counterplay:
      "Use melee strikes, beams, AoE blasts, or wait until it is stunned or recovering.",
    hint: "Bounces ranged shots back at you",
    id: "projectile-reflect",
    label: "Mirror Carapace",
    summary:
      "Deflects incoming player projectiles right back at you while active and unstunned.",
  },
  regenerator: {
    counterplay:
      "Keep pressure or apply Bleed/Burn/Poison so it cannot stay undamaged for 2.5s.",
    hint: "Heals if left alone 2.5s",
    id: "regenerator",
    label: "Living Regen",
    summary:
      "Regenerates 8% Max HP/s after avoiding damage for 2.5 seconds, demanding sustained focus.",
  },
  splitter: {
    counterplay:
      "Save an AoE sweep or burst zone to clear the two smaller spawns before they surround you.",
    hint: "Splits into 2 minis on death",
    id: "splitter",
    label: "Splitter",
    summary:
      "Splits into 2 agile mini-constructs (45% HP, 75% size) when defeated.",
  },
  "sticky-webber": {
    counterplay:
      "Circle wide around the silk patches — stepping inside slows movement by 50%.",
    hint: "Leaves slowing cobweb patches (-50% speed)",
    id: "sticky-webber",
    label: "Sticky Web Trail",
    summary:
      "Drops lingering cobweb patches behind itself as it moves that slow the player by 50% on contact.",
  },
  "stone-shell-cycle": {
    counterplay:
      "Save burst damage for when the shell cracks open; disengage during the 1.6s golden dome.",
    hint: "Alternates invulnerable & open",
    id: "stone-shell-cycle",
    label: "Stone Shell Cycle",
    summary:
      "Cycles between vulnerable (3.4s) and an invulnerable stone shell (1.6s) that blocks all hits.",
  },
  "target-dummy": {
    counterplay:
      "Non-hostile practice target: test combos, statuses, executes, and AoE freely.",
    hint: "Never dies (1 HP), reports total damage & resets after 3s idle",
    id: "target-dummy",
    label: "Training Dummy",
    summary:
      "Cannot die (clamps at 1 HP), never attacks back, holds damage during combat, and reports cumulative damage before resetting to full HP after 3s idle.",
  },
  "tether-aura": {
    counterplay:
      "Respect its pulsing chill ring or fight outside the radius with ranged attacks.",
    hint: "Pulses a damaging ring up close",
    id: "tether-aura",
    label: "Warding Tether",
    summary:
      "Pulses a close-range gravity/chill ring that slows and pressures nearby players.",
  },
  "thorns-shell": {
    counterplay:
      "Use ranged skills, beams, or stun it before trading melee blows.",
    hint: "Hurts melee attackers",
    id: "thorns-shell",
    label: "Spiked Carapace",
    summary:
      "Returns sharp thorn damage to players attacking from close melee range while unstunned.",
  },
};

/** Catalog of enemy-only signature attacks (bullet-hell patterns, mortars, summons). */
export const ENEMY_SIGNATURE_ATTACK_CATALOG: Record<
  EnemySignatureAttackId,
  EnemySignatureAttackMeta
> = {
  "cross-volley": {
    counterplay:
      "Step onto the diagonals during `+` shots and onto the cardinals during `×` shots.",
    hint: "Alternating + and × 4-way volleys",
    id: "cross-volley",
    label: "Cardinal / X Volley",
    summary:
      "Fires geometric 4-way `+` then `×` volleys (Isaac Clotty style), creating rhythmic safe lanes.",
  },
  "mortar-lob": {
    counterplay:
      "Keep moving—three staggered ground rings mark where the shells will land.",
    hint: "3 staggered artillery ground blasts",
    id: "mortar-lob",
    label: "Mortar Barrage",
    summary:
      "Lobs 3 staggered artillery shells around your position, leaving lingering hazard craters.",
  },
  "spiral-barrage": {
    counterplay:
      "Weave smoothly in the direction of rotation instead of running straight backward.",
    hint: "Rotating bullet-hell orb wave",
    id: "spiral-barrage",
    label: "Bullet-Hell Spiral",
    summary:
      "Unleashes a rotating multi-arm spiral of orbs that turns the arena into a weaving puzzle.",
  },
  "summon-adds": {
    counterplay:
      "Focus the summoner down before its tiny swarmers overwhelm your dodging space.",
    hint: "Summons 2 fast swarmer adds",
    id: "summon-adds",
    label: "Summon Swarmers",
    summary:
      "Channels a summoning circle and spawns 2 fragile swarmer adds to pressure you (capped per room).",
  },
  "web-shot": {
    counterplay:
      "Sidestep the 3 silk globs or dash out immediately — hits slow you by 50% and drop a sticky web patch.",
    hint: "3 slowing silk globs that leave webs",
    id: "web-shot",
    label: "Sticky Web Volley",
    summary:
      "Fires a 3-way fan of sticky cobweb globs that slow the player (-50% speed) and weave slowing web patches on impact.",
  },
};

/**
 * Creates an enemy-only signature attack slot (`spiral-barrage`, `cross-volley`, `mortar-lob`, `summon-adds`).
 * @param signatureId - Enemy-only signature attack identifier
 * @returns Configured `EnemyPowerSlot`
 */
export function createEnemySignatureSlot(
  signatureId: EnemySignatureAttackId,
): EnemyPowerSlot {
  const meta = ENEMY_SIGNATURE_ATTACK_CATALOG[signatureId];
  return {
    draft: createDefaultSandboxDraft(),
    label: meta.label,
    signatureAttack: signatureId,
  };
}

/**
 * Wraps a Power Lab `SandboxDraft` as an `EnemyPowerSlot`.
 * @param draft - Power Lab draft configuration
 * @param label - Optional display label
 * @returns Enemy power slot ready for a construct blueprint
 */
export function createEnemyPowerSlotFromDraft(
  draft: SandboxDraft,
  label?: string,
): EnemyPowerSlot {
  return {
    draft: { ...draft },
    label: label ?? getSandboxDraftSummary(draft).title,
  };
}

/**
 * Wraps an imported Character Power Lab `PowerRecipe` as an `EnemyPowerSlot`.
 * @param recipe - Saved or active Power Lab recipe
 * @returns Enemy power slot synchronized with the recipe's draft representation
 */
export function createEnemyPowerSlotFromRecipe(
  recipe: PowerRecipe,
): EnemyPowerSlot {
  const draft = powerRecipeToDraft(recipe, createDefaultSandboxDraft());
  return {
    draft,
    label: recipe.name || getSandboxDraftSummary(draft).title,
    sourceRecipe: recipe,
    sourceRecipeId: recipe.id,
  };
}

/** Curated starter basic enemies demonstrating distinct roguelike roles, behaviors, and Power Lab attacks. */
export const ENEMY_STARTER_PRESETS: readonly [
  EnemyConstructBlueprint,
  ...EnemyConstructBlueprint[],
] = [
  {
    accentColor: "#b45309",
    baseKind: "slime",
    bodyShape: "burrower-worm",
    id: "preset-burrow-mole",
    interactionTraits: ["death-burst"],
    movementBehavior: "burrow",
    name: "Tunneling Mole-Slime",
    powerSlots: [
      createEnemyPowerSlotFromDraft(
        {
          ...createDefaultSandboxDraft(),
          abilityFamily: "burst-zone",
          burstRadius: 2.3,
          burstZoneMode: "ground-zone",
          groundZoneKind: "flame",
        },
        "Eruption Cinder Zone",
      ),
    ],
    role: "ambusher",
    scale: 1.05,
    stats: {
      aggroRadius: 8.5,
      attackCooldownSeconds: 2.1,
      attackDamage: 11,
      attackRange: 2.4,
      leashRadius: 12,
      maxHealth: 52,
      moveSpeed: 2.6,
      telegraphSeconds: 0.7,
      xpReward: 26,
    },
    tagline:
      "Tunnels underground out of reach, rumbles beneath your feet, and erupts in a fiery crater.",
  },
  {
    accentColor: "#15803d",
    baseKind: "sprite",
    bodyShape: "mushroom",
    id: "preset-thorn-skirmisher",
    interactionTraits: ["enrage-low-hp"],
    movementBehavior: "kite",
    name: "Thorn Skirmisher",
    powerSlots: [
      createEnemyPowerSlotFromDraft(
        {
          ...createDefaultSandboxDraft(),
          abilityFamily: "ranged",
          rangedImpactStatuses: ["poison"],
          rangedKeys: ["coneTriple", "homing"],
          rangedWeapon: "bow",
        },
        "Homing Thorn Fan ×3",
      ),
    ],
    role: "artillery",
    scale: 0.96,
    stats: {
      aggroRadius: 9.5,
      attackCooldownSeconds: 2.0,
      attackDamage: 9,
      attackRange: 6.2,
      leashRadius: 13,
      maxHealth: 40,
      moveSpeed: 3.1,
      telegraphSeconds: 0.65,
      xpReward: 24,
    },
    tagline:
      "Backpedals to hold firing distance and curves a 3-dart poison volley.",
  },
  {
    accentColor: "#1d4ed8",
    baseKind: "slime",
    bodyShape: "crab",
    id: "preset-aegis-charger",
    interactionTraits: ["directional-shield", "armor-plates"],
    movementBehavior: "lunge-dash",
    name: "Aegis Charger",
    powerSlots: [
      createEnemyPowerSlotFromDraft(
        {
          ...createDefaultSandboxDraft(),
          abilityFamily: "melee",
          meleeKeys: ["wideCleave", "heavyKnockback"],
          meleeWeapon: "greatsword",
        },
        "Shield-Breaker Cleave",
      ),
    ],
    role: "vanguard",
    scale: 1.18,
    stats: {
      aggroRadius: 8.5,
      attackCooldownSeconds: 2.2,
      attackDamage: 14,
      attackRange: 2.4,
      leashRadius: 11,
      maxHealth: 76,
      moveSpeed: 2.4,
      telegraphSeconds: 0.72,
      xpReward: 34,
    },
    tagline:
      "Blocks frontal strikes with an arc shield; sidestep its committed dash to punish its back.",
  },
  {
    accentColor: "#7e22ce",
    baseKind: "sprite",
    bodyShape: "bat",
    id: "preset-blink-assassin",
    interactionTraits: ["splitter"],
    movementBehavior: "teleport-ambush",
    name: "Ink-Blink Shade",
    powerSlots: [
      createEnemyPowerSlotFromDraft(
        {
          ...createDefaultSandboxDraft(),
          abilityFamily: "melee",
          meleeImpactStatuses: ["bleed"],
          meleeKeys: ["crossSlash", "daggerFlurry"],
          meleeWeapon: "twin-daggers",
        },
        "Cross-Slash Flurry",
      ),
    ],
    role: "ambusher",
    scale: 0.92,
    stats: {
      aggroRadius: 9.0,
      attackCooldownSeconds: 1.9,
      attackDamage: 10,
      attackRange: 2.3,
      leashRadius: 13,
      maxHealth: 44,
      moveSpeed: 3.3,
      telegraphSeconds: 0.58,
      xpReward: 28,
    },
    tagline:
      "Blinks onto your flank with a brief sigil warning and splits into two shades on defeat.",
  },
  {
    accentColor: "#0e7490",
    baseKind: "sprite",
    bodyShape: "floating-eye",
    id: "preset-prism-sentinel",
    interactionTraits: ["armor-plates", "thorns-shell"],
    movementBehavior: "flank",
    name: "Prism Sentinel",
    powerSlots: [
      createEnemyPowerSlotFromDraft(
        {
          ...createDefaultSandboxDraft(),
          abilityFamily: "beam",
          beamImpactStatuses: ["shock"],
          beamKeys: ["multiCone"],
          beamWidth: 0.55,
        },
        "Twin Prism Ray",
      ),
    ],
    role: "controller",
    scale: 1.08,
    stats: {
      aggroRadius: 9.2,
      attackCooldownSeconds: 2.4,
      attackDamage: 12,
      attackRange: 6.0,
      leashRadius: 12,
      maxHealth: 62,
      moveSpeed: 2.8,
      telegraphSeconds: 0.78,
      xpReward: 32,
    },
    tagline:
      "Circle-strafes around the arena behind plated armor and fires telegraphed energy beams.",
  },
  {
    accentColor: "#dc2626",
    baseKind: "slime",
    bodyShape: "beetle",
    id: "preset-cinder-hopper",
    interactionTraits: ["tether-aura", "regenerator"],
    movementBehavior: "leap-slam",
    name: "Cinder Hopper",
    powerSlots: [
      createEnemyPowerSlotFromDraft(
        {
          ...createDefaultSandboxDraft(),
          abilityFamily: "ranged",
          rangedImpactStatuses: ["burn"],
          rangedKeys: ["ringBurst"],
          rangedWeapon: "torches",
        },
        "Radial Ember Ring",
      ),
    ],
    role: "bruiser",
    scale: 1.12,
    stats: {
      aggroRadius: 8.8,
      attackCooldownSeconds: 2.3,
      attackDamage: 12,
      attackRange: 3.4,
      leashRadius: 12,
      maxHealth: 64,
      moveSpeed: 2.7,
      telegraphSeconds: 0.68,
      xpReward: 30,
    },
    tagline:
      "Leaps into telegraphed impact circles and scatters a radial ring of burning orbs.",
  },
  {
    accentColor: "#0e7490",
    baseKind: "meadow-boss",
    bodyShape: "crystal",
    id: "preset-voidstone-warden",
    interactionTraits: ["ally-shield-pulse", "stone-shell-cycle"],
    movementBehavior: "turret",
    name: "Voidstone Warden",
    powerSlots: [createEnemySignatureSlot("cross-volley")],
    role: "controller",
    scale: 0.9,
    stats: {
      aggroRadius: 10,
      attackCooldownSeconds: 1.7,
      attackDamage: 10,
      attackRange: 7.5,
      leashRadius: 14,
      maxHealth: 70,
      moveSpeed: 0.5,
      telegraphSeconds: 0.65,
      xpReward: 34,
    },
    tagline:
      "Rooted support turret that pulses shields onto allies, cycles an invulnerable shell, and fires + / × volleys.",
  },
  {
    accentColor: "#dc2626",
    baseKind: "slime",
    bodyShape: "spider",
    id: "preset-fuse-bomber",
    interactionTraits: ["hazard-trail"],
    movementBehavior: "kamikaze",
    name: "Fuse-Cap Bomber",
    powerSlots: [
      createEnemyPowerSlotFromDraft(
        {
          ...createDefaultSandboxDraft(),
          abilityFamily: "burst-zone",
          burstRadius: 2.6,
          burstZoneMode: "aoe-burst",
        },
        "Self-Destruct Blast",
      ),
    ],
    role: "swarmer",
    scale: 0.92,
    stats: {
      aggroRadius: 9.5,
      attackCooldownSeconds: 1.5,
      attackDamage: 18,
      attackRange: 1.9,
      leashRadius: 14,
      maxHealth: 28,
      moveSpeed: 3.6,
      telegraphSeconds: 0.65,
      xpReward: 20,
    },
    tagline:
      "Sprints straight at you leaving burning footprints and arms an expanding self-destruct ring up close.",
  },
  {
    accentColor: "#be185d",
    baseKind: "slime",
    bodyShape: "mimic-chest",
    id: "preset-chest-mimic",
    interactionTraits: ["projectile-reflect"],
    movementBehavior: "ambush-mimic",
    name: "Chest Mimic",
    powerSlots: [createEnemySignatureSlot("spiral-barrage")],
    role: "ambusher",
    scale: 1.08,
    stats: {
      aggroRadius: 9,
      attackCooldownSeconds: 1.8,
      attackDamage: 11,
      attackRange: 5.5,
      leashRadius: 12,
      maxHealth: 66,
      moveSpeed: 2.9,
      telegraphSeconds: 0.55,
      xpReward: 36,
    },
    tagline:
      "Lies disguised until you approach, snaps awake with a bullet-hell spiral, and bounces ranged shots back.",
  },
  {
    accentColor: "#15803d",
    baseKind: "sprite",
    bodyShape: "cultist",
    id: "preset-brood-caller",
    interactionTraits: ["ally-healer", "avenger-enrage"],
    movementBehavior: "coward-support",
    name: "Brood Caller",
    powerSlots: [
      createEnemySignatureSlot("summon-adds"),
      createEnemySignatureSlot("mortar-lob"),
    ],
    role: "controller",
    scale: 0.98,
    stats: {
      aggroRadius: 10,
      attackCooldownSeconds: 2.6,
      attackDamage: 9,
      attackRange: 6.8,
      leashRadius: 14,
      maxHealth: 48,
      moveSpeed: 3.0,
      telegraphSeconds: 0.7,
      xpReward: 35,
    },
    tagline:
      "Retreats behind allies, heals the pack, summons swarmers, and grows stronger whenever an ally falls.",
  },
  {
    accentColor: "#d97706",
    baseKind: "slime",
    bodyShape: "golem",
    id: "preset-target-dummy",
    interactionTraits: ["target-dummy"],
    movementBehavior: "turret",
    name: "Training Dummy",
    powerSlots: [],
    role: "vanguard",
    scale: 1.0,
    stats: {
      aggroRadius: 0,
      attackCooldownSeconds: 99,
      attackDamage: 0,
      attackRange: 0,
      leashRadius: 0,
      maxHealth: 2000,
      moveSpeed: 0,
      telegraphSeconds: 0.5,
      xpReward: 0,
    },
    tagline:
      "Immortal practice target that never fights back, tracks cumulative damage, and resets to full HP after 3s idle.",
  },
];

export const ALL_ENEMY_TEMPERAMENTS: readonly EnemyTemperamentId[] = [
  "cautious",
  "steady",
  "aggressive",
  "relentless",
];

/** One-click temperament bundles adjusting pursuit speed, wind-up mobility, and punish windows. */
export const ENEMY_TEMPERAMENT_PRESETS: Record<
  EnemyTemperamentId,
  { hint: string; label: string; tuning: EnemyMovementTuning }
> = {
  aggressive: {
    hint: "Fast chase · moves in wind-up",
    label: "Aggressive",
    tuning: {
      abilityCooldownSeconds: 2.6,
      chaseSpeedMult: 1.25,
      moveWhileTelegraphing: true,
      patrolSpeedMult: 0.7,
      pursuitMemorySeconds: 5.0,
      recoverySeconds: 0.4,
      returnHomeOnDisengage: true,
    },
  },
  cautious: {
    hint: "Slow · stops to wind up",
    label: "Cautious",
    tuning: {
      abilityCooldownSeconds: 4.8,
      chaseSpeedMult: 0.75,
      moveWhileTelegraphing: false,
      patrolSpeedMult: 0.2,
      pursuitMemorySeconds: 1.5,
      recoverySeconds: 0.95,
      returnHomeOnDisengage: true,
    },
  },
  relentless: {
    hint: "Nonstop rush · tiny recovery",
    label: "Relentless",
    tuning: {
      abilityCooldownSeconds: 1.7,
      chaseSpeedMult: 1.55,
      moveWhileTelegraphing: true,
      patrolSpeedMult: 1.0,
      pursuitMemorySeconds: 10.0,
      recoverySeconds: 0.2,
      returnHomeOnDisengage: false,
    },
  },
  steady: {
    hint: "Balanced pace & pauses",
    label: "Steady",
    tuning: {
      chaseSpeedMult: 1.0,
      moveWhileTelegraphing: false,
      patrolSpeedMult: 0.42,
      pursuitMemorySeconds: 3.0,
      recoverySeconds: 0.65,
      returnHomeOnDisengage: true,
    },
  },
};

/**
 * Resolves effective movement tuning defaults merged with any authored overrides.
 * @param blueprint - Enemy construct blueprint
 * @returns Fully populated tuning values for runtime and UI controls
 */
export function resolveMovementTuning(
  blueprint: Pick<
    EnemyConstructBlueprint,
    "movementBehavior" | "movementTuning"
  >,
): Required<Omit<EnemyMovementTuning, "disengageRadius" | "preferredRange">> & {
  disengageRadius: number | undefined;
  preferredRange: number | undefined;
} {
  const baseCd =
    ENEMY_MOVEMENT_CATALOG[blueprint.movementBehavior].cooldownSeconds || 3.2;
  const t = blueprint.movementTuning;
  return {
    abilityCooldownSeconds: t?.abilityCooldownSeconds ?? baseCd,
    chaseSpeedMult: t?.chaseSpeedMult ?? 1.0,
    dashDistance: t?.dashDistance ?? 4.5,
    disengageRadius: t?.disengageRadius,
    moveWhileTelegraphing: t?.moveWhileTelegraphing ?? false,
    patrolSpeedMult: t?.patrolSpeedMult ?? 0.42,
    preferredRange: t?.preferredRange,
    pursuitMemorySeconds: t?.pursuitMemorySeconds ?? 3.0,
    recoverySeconds: t?.recoverySeconds ?? 0.65,
    returnHomeOnDisengage: t?.returnHomeOnDisengage ?? true,
  };
}

/**
 * Deep-clones an enemy construct blueprint so edits never mutate presets or live spawns.
 * @param blueprint - Source blueprint to clone
 * @returns Independent copy of the blueprint
 */
export function cloneEnemyConstruct(
  blueprint: EnemyConstructBlueprint,
): EnemyConstructBlueprint {
  return structuredClone(blueprint);
}

/**
 * Returns the default starting enemy construct for the Enemy Lab (Tunneling Mole-Slime).
 * @returns Fresh editable copy of the default starter preset
 */
export function createDefaultEnemyConstruct(): EnemyConstructBlueprint {
  return cloneEnemyConstruct(ENEMY_STARTER_PRESETS[0]);
}

/**
 * Computes a concise tactical threat rating and counterplay summary for an enemy construct.
 * @param blueprint - Authored enemy construct
 * @returns Threat score, tier label, and top counterplay tip
 */
export function computeEnemyThreatSummary(blueprint: EnemyConstructBlueprint): {
  counterplayTip: string;
  threatScore: number;
  tierLabel: "Basic" | "Elite" | "Skirmisher" | "Threat";
} {
  const hpFactor = blueprint.stats.maxHealth / 40;
  const dpsFactor =
    blueprint.stats.attackDamage /
    Math.max(0.6, blueprint.stats.attackCooldownSeconds);
  const behaviorBonus = blueprint.movementBehavior === "chase" ? 0.5 : 1.5;
  const traitBonus = blueprint.interactionTraits.length * 1.4;
  const powerBonus = blueprint.powerSlots.length * 1.2;
  const threatScore = Math.round(
    (hpFactor * 3 + dpsFactor * 1.1 + behaviorBonus + traitBonus + powerBonus) *
      10,
  );
  let tierLabel: "Basic" | "Elite" | "Skirmisher" | "Threat" = "Basic";
  if (threatScore >= 130) {
    tierLabel = "Elite";
  } else if (threatScore >= 95) {
    tierLabel = "Threat";
  } else if (threatScore >= 65) {
    tierLabel = "Skirmisher";
  }
  const behaviorTip =
    ENEMY_MOVEMENT_CATALOG[blueprint.movementBehavior].counterplay;
  return {
    counterplayTip: behaviorTip,
    threatScore,
    tierLabel,
  };
}
