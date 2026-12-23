import {
  createEnemyPowerSlotFromDraft,
  createEnemyPowerSlotFromRecipe,
  ENEMY_BODY_SHAPE_CATALOG,
} from "../enemyLab";
import type { EnemyBodyShape, EnemySignatureAttackId } from "../enemyLab/types";
import type { PowerRecipe } from "../powerLab/types";
import {
  createDefaultSandboxDraft,
  type SandboxDraft,
} from "../sandboxBuilder";
import type {
  BossAttackSlot,
  BossBodyShape,
  BossColossalShape,
  BossColossalShapeMeta,
  BossConstructBlueprint,
  BossExclusiveTraitId,
  BossExclusiveTraitMeta,
  BossPhaseTransitionId,
  BossPhaseTransitionMeta,
  BossSignatureAttackId,
  BossSignatureAttackMeta,
  BossTierProfileId,
  BossTierProfileMeta,
} from "./types";

/** Ordered list of the 12 boss-exclusive colossal silhouettes. */
export const ALL_BOSS_COLOSSAL_SHAPES: readonly BossColossalShape[] = [
  "leviathan-crab",
  "titan-erma",
  "hydra-colossus",
  "seraph-eye",
  "throne-lich",
  "clockwork-colossus",
  "dread-dragon",
  "spider-matriarch",
  "phantom-train",
  "eclipse-stag",
  "abyssal-kraken",
  "sun-radiance",
];

/** Metadata for the 12 colossal boss silhouettes. */
export const BOSS_COLOSSAL_SHAPE_CATALOG: Record<
  BossColossalShape,
  BossColossalShapeMeta
> = {
  "abyssal-kraken": {
    hint: "Domed cephalopod titan & 6 writhing tentacles",
    id: "abyssal-kraken",
    label: "Abyssal Kraken",
  },
  "clockwork-colossus": {
    hint: "Twin-turbine fortress core & halo gears",
    id: "clockwork-colossus",
    label: "Grand Automaton",
  },
  "dread-dragon": {
    hint: "Horned elder wyrm with sweeping draconic wings",
    id: "dread-dragon",
    label: "Elder Wyrm",
  },
  "eclipse-stag": {
    hint: "Antlered forest deity & floating rune crown",
    id: "eclipse-stag",
    label: "Blighted Stag",
  },
  "hydra-colossus": {
    hint: "3 snapping serpent heads & scaled crest",
    id: "hydra-colossus",
    label: "Three-Headed Hydra",
  },
  "leviathan-crab": {
    hint: "Crowned carapace titan & twin siege claws",
    id: "leviathan-crab",
    label: "Apex Krabken",
  },
  "phantom-train": {
    hint: "Armored furnace engine with exposed heart grate",
    id: "phantom-train",
    label: "Phantom Engine",
  },
  "seraph-eye": {
    hint: "Winged astral eye & orbiting halo rings",
    id: "seraph-eye",
    label: "Astral Qliphoth",
  },
  "spider-matriarch": {
    hint: "Crowned colossal arachnid & glowing egg-sac",
    id: "spider-matriarch",
    label: "Brood Matriarch",
  },
  "sun-radiance": {
    hint: "Radiant sun-blade halo & floating seraph robes",
    id: "sun-radiance",
    label: "Solar Seraph",
  },
  "throne-lich": {
    hint: "Horned sovereign crown, mantle & staff",
    id: "throne-lich",
    label: "Ashen Sovereign",
  },
  "titan-erma": {
    hint: "Runed monolith head + twin floating hands",
    id: "titan-erma",
    label: "Twin-Hand Colossus",
  },
};

/**
 * Checks whether a `BossBodyShape` is one of the 6 boss-exclusive colossal forms.
 * @param shape - Boss body shape identifier
 * @returns `true` if `shape` is a `BossColossalShape`
 */
export function isBossColossalShape(
  shape: BossBodyShape,
): shape is BossColossalShape {
  return Object.hasOwn(BOSS_COLOSSAL_SHAPE_CATALOG, shape);
}

/**
 * Returns display label and hint for any of the 30 boss silhouettes (6 colossal + 24 monster shapes).
 * @param shape - Boss body shape identifier
 * @returns Label and one-line hint
 */
export function getBossBodyShapeMeta(shape: BossBodyShape): {
  hint: string;
  label: string;
} {
  if (isBossColossalShape(shape)) {
    return BOSS_COLOSSAL_SHAPE_CATALOG[shape];
  }
  return ENEMY_BODY_SHAPE_CATALOG[shape as EnemyBodyShape];
}

/** Ordered list of all 24 boss-exclusive signature attacks. */
export const ALL_BOSS_SIGNATURE_ATTACKS: readonly BossSignatureAttackId[] = [
  "sweeping-lasers",
  "rotating-cross-laser",
  "pie-sweep",
  "sniper-lockon",
  "shockwave-rings",
  "safe-zone-cataclysm",
  "donut-ring",
  "checkerboard-blast",
  "fissure-lines",
  "leap-slam",
  "triple-dash-chain",
  "meteor-cataclysm",
  "minefield-bombs",
  "sticky-web-barrage",
  "gravity-singularity",
  "wind-push-wave",
  "rotating-curtain",
  "double-helix-spiral",
  "summon-ward-pylons",
  "tethered-orb-web",
  "arena-wall-sweep",
  "echo-afterimage",
  "mirror-clones",
  "volley-orb",
];

/** Catalog of all 22 boss-exclusive signature attacks with telegraph & counterplay guidance. */
export const BOSS_SIGNATURE_ATTACK_CATALOG: Record<
  BossSignatureAttackId,
  BossSignatureAttackMeta
> = {
  "arena-wall-sweep": {
    counterplay:
      "Read the bright opening gap in the sweeping light wall and slip through (or i-frame dash across it).",
    hint: "Sweeping light wall with a threadable gap",
    id: "arena-wall-sweep",
    label: "Light-Wall Sweep",
    summary:
      "Sends a towering barrier of light sweeping across the arena (Hollow Knight Radiance style) with a distinct safe gap to thread.",
    telegraphCue: "Vertical beam wall edge + highlighted safe passage gap",
  },
  "checkerboard-blast": {
    counterplay:
      "Stand on an unlit safe tile for beat 1, then step one square over as the checkerboard flips for beat 2.",
    hint: "Alternating safe & blast grid tiles",
    id: "checkerboard-blast",
    label: "Checkerboard Floor",
    summary:
      "Divides the arena into a 4×4 grid that detonates alternating red/safe checkerboard squares on two crisp beats (FFXIV Dancing Green style).",
    telegraphCue: "4×4 tiled floor lighting alternating red blast squares",
  },
  "donut-ring": {
    counterplay:
      "Run straight INSIDE next to the boss! The inner circle is completely safe while the outer ring explodes.",
    hint: "Safe close to boss — outer ring explodes",
    id: "donut-ring",
    label: "Donut Blast (In Safe)",
    summary:
      "Punishes staying far away: marks a wide deadly outer ring while leaving a safe sanctuary tightly hugging the boss (FFXIV Tempting Twist style).",
    telegraphCue: "Crimson outer ring with bright green safe inner pocket",
  },
  "double-helix-spiral": {
    counterplay:
      "Track the slower stream and weave diagonally through the diamond gaps where the twin spirals cross.",
    hint: "Twin counter-rotating bullet spirals",
    id: "double-helix-spiral",
    label: "Double-Helix Spiral",
    summary:
      "Streams two counter-rotating spirals of bullets over 1.8 seconds (Isaac Mega Satan / Touhou style), forming hypnotic crossing weave lanes.",
    telegraphCue: "Counter-rotating twin orb lanes expanding from the boss",
  },
  "echo-afterimage": {
    counterplay:
      "Dodge the first strike, then watch the 3 glowing violet echo rings — they detonate on a delayed second beat!",
    hint: "3 delayed afterimage blasts on a 2nd beat",
    id: "echo-afterimage",
    label: "Delayed Echo Slams",
    summary:
      "Drops 3 spectral afterimage markers along your lane that detonate sequentially on a delayed beat (Consort Radahn / Soul Master style).",
    telegraphCue: "3 sequential violet afterimage rings filling in order",
  },
  "fissure-lines": {
    counterplay:
      "Sidestep off the glowing central line first, then watch the parallel flanking rifts crack open a beat later.",
    hint: "Center rift → 2 delayed side fissures",
    id: "fissure-lines",
    label: "Triple Fissure Lanes",
    summary:
      "Tears a long ground fissure directly toward you, followed by two delayed parallel fissures on either side (Lost Ark Brelshaza / Najjar style).",
    telegraphCue: "Central crimson crack lane + two flanking warning strips",
  },
  "gravity-singularity": {
    counterplay:
      "Walk outward against the pull, then save your dodge-dash to escape the marked inner slam circle before impact.",
    hint: "Vortex tugs you in → delayed ground slam",
    id: "gravity-singularity",
    label: "Gravity Pull → Slam",
    summary:
      "Projects a dark gravity well that pulls you inward, then charges a separate inner shockwave slam with a clear escape beat.",
    telegraphCue:
      "Inward purple vortex rings followed by inner crimson slam zone",
  },
  "leap-slam": {
    counterplay:
      "Watch the boss crouch to charge, then dash clear of the expanding crimson landing crater right before touchdown!",
    hint: "Airborne gap-closer jump onto the player",
    id: "leap-slam",
    label: "Seismic Leap Slam",
    summary:
      "Crouches to coil, then launches skyward across the arena to crash directly onto the player's position with a heavy seismic crater.",
    telegraphCue: "Crouch charge + crimson target crater filling to impact",
  },
  "meteor-cataclysm": {
    counterplay:
      "Keep moving along connected gaps between the 6 impact markers and avoid the lingering ember craters.",
    hint: "6 staggered sky-fall blasts + craters",
    id: "meteor-cataclysm",
    label: "Meteor Cataclysm",
    summary:
      "Calls down a 6-meteor cataclysm around the arena that detonates into burning craters while preserving a woven escape lane.",
    telegraphCue: "Cluster of 6 expanding crimson sky-fall target rings",
  },
  "minefield-bombs": {
    counterplay:
      "Read the pulsing fuses in order and route around the soonest blast — avoid getting cornered between overlapping rings.",
    hint: "6 staggered ticking bombs across arena",
    id: "minefield-bombs",
    label: "Minefield Ring",
    summary:
      "Scatters 6 armed proximity bombs around the fight that detonate in staggered sequence (Gungeon Mine Flayer / FFXIV Titan style).",
    telegraphCue: "6 pulsing bomb circles with radial fuse timers",
  },
  "mirror-clones": {
    counterplay:
      "Track the real boss (marked by its solid golden crown) while dodging the synchronized crossfire from its 2 translucent illusions.",
    hint: "2 phantom decoys fire synchronized crossfire",
    id: "mirror-clones",
    label: "Phantom Mirror Split",
    summary:
      "Projects 2 translucent mirror illusions flanking the arena (Phantom Ganon / Mantis Lords style) that fire a synchronized volley with the real boss.",
    telegraphCue: "2 shimmering mirage silhouettes flanking the real boss",
  },
  "pie-sweep": {
    counterplay:
      "Hug close and rotate smoothly around the boss to step out of each active wedge before it detonates.",
    hint: "3 rotating cone wedges around boss",
    id: "pie-sweep",
    label: "Pizza-Cutter Cone",
    summary:
      "Cleaves 3 consecutive wide pie-slice wedges rotating around the boss (FFXIV Construct 7 Dispose style), rewarding tight circle-strafing.",
    telegraphCue: "Active highlighted cone wedge sweeping around boss pivot",
  },
  "rotating-cross-laser": {
    counterplay:
      "Stay inside one open quadrant between the 4 beams and walk with the rotation (or i-frame dash through a single beam).",
    hint: "4 cardinal beams rotating 90°",
    id: "rotating-cross-laser",
    label: "Rotating + Lasers",
    summary:
      "Fires 4 cardinal laser beams from the boss that slowly rotate 90° (Binding of Isaac The Lamb style), creating 4 moving safe quadrants.",
    telegraphCue: "4 cardinal beam lanes rotating around the boss pivot",
  },
  "rotating-curtain": {
    counterplay:
      "Step through the wide gap between orb clusters rather than backing into the arena corner.",
    hint: "12-orb bullet curtain with weave gaps",
    id: "rotating-curtain",
    label: "Bullet-Hell Curtain",
    summary:
      "Fires a dense 12-orb radial curtain with deliberate safe pockets that rotate on each cast.",
    telegraphCue: "Radial aim spokes showing exact orb lanes & safe gaps",
  },
  "safe-zone-cataclysm": {
    counterplay:
      "Sprint or dash inside the glowing green sanctuary ring before the outer crimson wipe fills!",
    hint: "Arena-wide wipe — stand in green safe ring",
    id: "safe-zone-cataclysm",
    label: "Safe-Spot Cataclysm",
    summary:
      "Charges a room-wide cataclysmic blast while marking one glowing green sanctuary pocket that protects anyone inside.",
    telegraphCue: "Arena-wide crimson charge + bright emerald SAFE ring",
  },
  "shockwave-rings": {
    counterplay:
      "Wait for the expanding golden-red wave to reach you and dodge-dash cleanly through the thin ring.",
    hint: "2 expanding rings you dash through",
    id: "shockwave-rings",
    label: "Expanding Shockwaves",
    summary:
      "Stomps the ground to send out two concentric expanding shockwave rings across the arena.",
    telegraphCue:
      "Inner stomp warning followed by visible expanding ring bands",
  },
  "sniper-lockon": {
    counterplay:
      "Keep strafing until the red sightline turns bright white and locks, then dash perpendicular at the last beat!",
    hint: "Tracking red sightline → lethal snap shot",
    id: "sniper-lockon",
    label: "Sniper Lock-On",
    summary:
      "Tracks you with a piercing red laser sightline, locks its angle for a tense heartbeat, then fires an ultra-fast lethal beam (Furi The Burst style).",
    telegraphCue: "Tracking red sightline that snaps solid before firing",
  },
  "sticky-web-barrage": {
    counterplay:
      "Dodge out of the web fan and stick to the clean gaps — stepping inside cobwebs slows you by 55% for follow-up blasts!",
    hint: "5 sticky silk globs + 3 slowing web zones",
    id: "sticky-web-barrage",
    label: "Sticky Silk Webs",
    summary:
      "Fires a 5-way fan of slowing silk globs and blankets your escape lanes in 3 persistent cobweb zones (-55% speed).",
    telegraphCue: "5-way silver fan + 3 wide cobweb drop rings",
  },
  "summon-ward-pylons": {
    counterplay:
      "Destroy the tethered golden Ward Pylons immediately — breaking the last pylon shatters the shield and exposes the boss!",
    hint: "Raises 2 shield pylons that grant immunity",
    id: "summon-ward-pylons",
    label: "Tethered Ward Pylons",
    summary:
      "Raises 2 crystalline Ward Pylons linked to the boss by golden tethers, making the boss invulnerable until every pylon is broken.",
    telegraphCue: "Golden tether beams linking boss to breakable pylons",
  },
  "sweeping-lasers": {
    counterplay:
      "Move ahead of the rotation arc or time an i-frame dodge through the beam as it sweeps past.",
    hint: "Paired beams sweep across the arena",
    id: "sweeping-lasers",
    label: "Twin Sweeping Lasers",
    summary:
      "Locks two high-energy laser emitters and sweeps them across a wide arc, testing positioning and timed dodges.",
    telegraphCue: "Twin laser aim lines + curved sweep-direction indicator",
  },
  "tethered-orb-web": {
    counterplay:
      "Step safely inside the center square or stay outside the perimeter — crossing the live electric orb links hurts!",
    hint: "4 orbs linked by live electric beams",
    id: "tethered-orb-web",
    label: "Linked Orb Web",
    summary:
      "Conjures 4 floating orbs in a diamond/square connected by live damaging energy beams (Starbound Swansong style), carving the room into zones.",
    telegraphCue: "4 perimeter orb nodes linked by glowing hazard lines",
  },
  "triple-dash-chain": {
    counterplay:
      "Sidestep all 3 directional charge lanes — do not rush in after pass 1! Punish the long pause after pass 3.",
    hint: "3-pass blazing dash combo + trail",
    id: "triple-dash-chain",
    label: "Triple Blaze Dash",
    summary:
      "Chains three consecutive high-speed dashes across the arena leaving burning trails, then pauses exhausted after the third pass.",
    telegraphCue: "Locked crimson charge lane before each of the 3 passes",
  },
  "volley-orb": {
    counterplay:
      "Sidestep the slow golden orb—or use Reflect Ward to bat it straight back into the boss for a Dead Man's Volley counter!",
    hint: "Large homing golden orb (reflectable!)",
    id: "volley-orb",
    label: "Dead Man's Volley",
    summary:
      "Launches a colossal, slow-tracking golden energy orb (Phantom Ganon / Hanged Man style) that rewards timed reflection or tight spacing.",
    telegraphCue: "Expanding golden orb charge + tracking aim line",
  },
  "wind-push-wave": {
    counterplay:
      "Position close to the boss or angle yourself away from outer hazard pools before the gale shoves you back!",
    hint: "Wide gale blast that shoves you across arena",
    id: "wind-push-wave",
    label: "Gale Pushback Wave",
    summary:
      "Unleashes a directional wind gust that knocks players hard across the arena (FFXIV Abductor / Lost Ark Karkosa style), making edge hazards deadly.",
    telegraphCue: "Directional wind-cone chevrons showing push vector",
  },
};

/** Ordered list of phase transition mechanics. */
export const ALL_BOSS_PHASE_TRANSITIONS: readonly BossPhaseTransitionId[] = [
  "roar-shockwave",
  "ward-pylons",
  "add-wave",
  "cataclysm-storm",
  "rebirth-bar",
];

/** Catalog of phase transition beats triggered at HP thresholds. */
export const BOSS_PHASE_TRANSITION_CATALOG: Record<
  BossPhaseTransitionId,
  BossPhaseTransitionMeta
> = {
  "add-wave": {
    hint: "Summons 3 guard adds + brief ward",
    id: "add-wave",
    label: "Reinforcement Wave",
    summary:
      "Calls in 3 agile guard adds and briefly wards itself while shifting into its next attack deck.",
  },
  "cataclysm-storm": {
    hint: "Drops 6 meteors & surges speed",
    id: "cataclysm-storm",
    label: "Cataclysm Storm",
    summary:
      "Rains down an immediate 6-meteor storm across the arena as the boss ignites into its next phase.",
  },
  "rebirth-bar": {
    hint: "Refills to 60% HP on first defeat!",
    id: "rebirth-bar",
    label: "Undying Rebirth (2nd Bar)",
    summary:
      "When brought to 1 HP, refuses to fall — unleashes a shockwave and refills 60% of its health bar for a final phase!",
  },
  "roar-shockwave": {
    hint: "Radial knockback blast + brief immunity",
    id: "roar-shockwave",
    label: "Phase Roar Shockwave",
    summary:
      "Unleashes a radial shockwave that clears close-range pressure and grants 1.0s of transition immunity.",
  },
  "ward-pylons": {
    hint: "Spawns 2 Tethered Pylons — break to resume",
    id: "ward-pylons",
    label: "Immunity Ward Pylons",
    summary:
      "Becomes invulnerable behind 2 tethered Ward Pylons (Bone Hydra style) until you smash both pylons.",
  },
};

/** Ordered list of all 8 boss-exclusive passive traits. */
export const ALL_BOSS_EXCLUSIVE_TRAITS: readonly BossExclusiveTraitId[] = [
  "unstoppable",
  "baitable-dash-stun",
  "arena-ring-hazards",
  "enrage-timer",
  "posture-bar",
  "exposed-heart-cycle",
  "spotlight-darkness",
  "rotating-shield-orbs",
];

/** Catalog of 8 boss-exclusive passive traits grounded in Sekiro, Cuphead, Furi, Shovel Knight, and Everything is Crab. */
export const BOSS_EXCLUSIVE_TRAIT_CATALOG: Record<
  BossExclusiveTraitId,
  BossExclusiveTraitMeta
> = {
  "arena-ring-hazards": {
    counterplay:
      "Hold center stage rather than hugging the outer edge where burning pools spawn.",
    hint: "Periodically drops outer-ring hazards",
    id: "arena-ring-hazards",
    label: "Shrinking Perimeter",
  },
  "baitable-dash-stun": {
    counterplay:
      "Sidestep its committed dash near obstacles or the arena boundary so it crashes and stuns itself for 2.2s!",
    hint: "Self-stuns if baited into crashing",
    id: "baitable-dash-stun",
    label: "Baitable Crash Stun",
  },
  "enrage-timer": {
    counterplay:
      "Capitalize on every vulnerable punish window — after 45s the boss gains +25% haste.",
    hint: "Gains +25% haste after 45s",
    id: "enrage-timer",
    label: "Escalating Fury",
  },
  "exposed-heart-cycle": {
    counterplay:
      "Survive the armored sequence (50% DR), then unleash everything when the glowing heart opens for 2.0× critical damage!",
    hint: "50% DR armored → 2.0× DMG exposed heart",
    id: "exposed-heart-cycle",
    label: "Exposed Heart Cycle",
  },
  "posture-bar": {
    counterplay:
      "Keep steady pressure to fill the golden Posture meter — breaking posture stuns the boss for a massive +50% punish!",
    hint: "Sekiro posture meter → break stun (+50%)",
    id: "posture-bar",
    label: "Sekiro Posture Bar",
  },
  "rotating-shield-orbs": {
    counterplay:
      "Time your shots and strikes through the open gaps between its 3 slowly rotating guard shields (Furi style).",
    hint: "3 orbiting shields block hits unless threaded",
    id: "rotating-shield-orbs",
    label: "Rotating Guard Shields",
  },
  "spotlight-darkness": {
    counterplay:
      "In Phase 2+, the arena dims into an eclipse — watch the bright glowing telegraphs inside the spotlight ring!",
    hint: "Dims arena in Phase 2+ into spotlight duel",
    id: "spotlight-darkness",
    label: "Eclipse Spotlight",
  },
  unstoppable: {
    counterplay:
      "Rely on dodging and punish windows rather than knockback juggling.",
    hint: "Knockback-immune & shorter stuns",
    id: "unstoppable",
    label: "Unstoppable Juggernaut",
  },
};

/** Ordered list of quick boss stat & cadence profiles. */
export const ALL_BOSS_TIER_PROFILES: readonly BossTierProfileId[] = [
  "act-guardian",
  "council-duelist",
  "colossus-raid",
  "pinnacle-boss",
];

/** Quick stat & cadence presets tailored for boss encounters. */
export const BOSS_TIER_PROFILE_CATALOG: Record<
  BossTierProfileId,
  BossTierProfileMeta
> = {
  "act-guardian": {
    hint: "320 HP · 3-move cadence · generous 2.0s opening",
    id: "act-guardian",
    label: "Act 1 Guardian",
    scale: 1.45,
    stats: {
      aggroRadius: 12,
      attackCooldownSeconds: 2.0,
      attackDamage: 16,
      attackRange: 6.5,
      attacksBeforeRecovery: 3,
      leashRadius: 18,
      maxHealth: 320,
      moveSpeed: 2.3,
      recoveryWindowSeconds: 2.0,
      telegraphSeconds: 0.8,
      xpReward: 120,
    },
  },
  "colossus-raid": {
    hint: "520 HP · heavy hitter · 4-move cadence",
    id: "colossus-raid",
    label: "Colossus Raid",
    scale: 1.68,
    stats: {
      aggroRadius: 13,
      attackCooldownSeconds: 2.2,
      attackDamage: 22,
      attackRange: 7.5,
      attacksBeforeRecovery: 4,
      leashRadius: 20,
      maxHealth: 520,
      moveSpeed: 1.8,
      recoveryWindowSeconds: 2.1,
      telegraphSeconds: 0.85,
      xpReward: 200,
    },
  },
  "council-duelist": {
    hint: "380 HP · fast 4-move combo → 1.8s punish",
    id: "council-duelist",
    label: "Council Duelist",
    scale: 1.35,
    stats: {
      aggroRadius: 12.5,
      attackCooldownSeconds: 1.55,
      attackDamage: 18,
      attackRange: 7.0,
      attacksBeforeRecovery: 4,
      leashRadius: 18,
      maxHealth: 380,
      moveSpeed: 3.1,
      recoveryWindowSeconds: 1.8,
      telegraphSeconds: 0.65,
      xpReward: 160,
    },
  },
  "pinnacle-boss": {
    hint: "680 HP · 5-move barrage · relentless apex test",
    id: "pinnacle-boss",
    label: "Pinnacle Final Boss",
    scale: 1.78,
    stats: {
      aggroRadius: 14,
      attackCooldownSeconds: 1.65,
      attackDamage: 24,
      attackRange: 8.2,
      attacksBeforeRecovery: 5,
      leashRadius: 22,
      maxHealth: 680,
      moveSpeed: 2.6,
      recoveryWindowSeconds: 1.7,
      telegraphSeconds: 0.68,
      xpReward: 320,
    },
  },
};

/**
 * Creates a `BossAttackSlot` backed by one of the 8 boss-exclusive signature attacks.
 * @param sigId - Boss signature attack id
 * @returns Configured `BossAttackSlot`
 */
export function createBossSignatureSlot(
  sigId: BossSignatureAttackId,
): BossAttackSlot {
  const meta = BOSS_SIGNATURE_ATTACK_CATALOG[sigId];
  return {
    bossSignature: sigId,
    enemySlot: createEnemyPowerSlotFromDraft(
      createDefaultSandboxDraft(),
      meta.label,
    ),
    label: meta.label,
  };
}

/**
 * Creates a `BossAttackSlot` backed by a Character Power Lab `SandboxDraft`.
 * @param draft - Power Lab draft configuration
 * @param label - Optional label override
 * @returns Configured `BossAttackSlot`
 */
export function createBossDraftSlot(
  draft: SandboxDraft,
  label?: string,
): BossAttackSlot {
  const enemySlot = createEnemyPowerSlotFromDraft(draft, label);
  return {
    enemySlot,
    label: enemySlot.label,
  };
}

const ENEMY_SIG_FALLBACK_LABELS: Record<EnemySignatureAttackId, string> = {
  "cross-volley": "Cardinal / X Volley",
  "mortar-lob": "Mortar Barrage",
  "spiral-barrage": "Bullet-Hell Spiral",
  "summon-adds": "Summon Swarmers",
  "web-shot": "Sticky Web Volley",
};

/**
 * Creates a `BossAttackSlot` backed by an Enemy Lab signature attack (`spiral-barrage`, `cross-volley`, `mortar-lob`, `summon-adds`).
 * @param sigId - Enemy signature attack id
 * @returns Configured `BossAttackSlot`
 */
export function createBossEnemySignatureSlot(
  sigId: EnemySignatureAttackId,
): BossAttackSlot {
  const label = ENEMY_SIG_FALLBACK_LABELS[sigId];
  return {
    enemySlot: {
      draft: createDefaultSandboxDraft(),
      label,
      signatureAttack: sigId,
    },
    label,
  };
}

/**
 * Creates a `BossAttackSlot` imported from a saved Character Power Lab `PowerRecipe`.
 * @param recipe - Saved Power Lab recipe
 * @returns Configured `BossAttackSlot`
 */
export function createBossRecipeSlot(recipe: PowerRecipe): BossAttackSlot {
  const enemySlot = createEnemyPowerSlotFromRecipe(recipe);
  return {
    enemySlot,
    label: enemySlot.label,
  };
}

/** 6 curated roguelike starter bosses showcasing multi-phase gates, cadence openings, and boss-exclusive attacks. */
export const BOSS_STARTER_PRESETS: readonly [
  BossConstructBlueprint,
  ...BossConstructBlueprint[],
] = [
  {
    accentColor: "#dc2626",
    bodyShape: "leviathan-crab",
    bossTraits: ["unstoppable", "baitable-dash-stun", "arena-ring-hazards"],
    id: "boss-preset-krabken",
    interactionTraits: ["armor-plates"],
    name: "Krabken Sovereign",
    phases: [
      {
        attackSlots: [
          createBossDraftSlot(
            {
              ...createDefaultSandboxDraft(),
              abilityFamily: "melee",
              meleeKeys: ["wideCleave", "heavyKnockback"],
              meleeWeapon: "greatsword",
            },
            "Colossal Claw Slam",
          ),
          createBossSignatureSlot("donut-ring"),
          createBossSignatureSlot("fissure-lines"),
        ],
        movementBehavior: "lunge-dash",
        paceMultiplier: 1.06,
        title: "Phase 1 · Territorial Shell",
        transition: "roar-shockwave",
        triggerHpPercent: 100,
      },
      {
        attackSlots: [
          createBossSignatureSlot("meteor-cataclysm"),
          createBossSignatureSlot("triple-dash-chain"),
          createBossSignatureSlot("shockwave-rings"),
          createBossSignatureSlot("donut-ring"),
        ],
        movementBehavior: "chase",
        paceMultiplier: 1.24,
        title: "Phase 2 · Tidal Cataclysm",
        transition: "cataclysm-storm",
        triggerHpPercent: 55,
      },
    ],
    scale: 1.6,
    stats: { ...BOSS_TIER_PROFILE_CATALOG["act-guardian"].stats },
    subtitle: "Apex Carapace Titan",
    tagline:
      "Punishes kiting with Donut Blasts & Triple Fissures, closes gaps with Triple Dashes, and unleashes Phase 2 Meteor Cataclysms.",
  },
  {
    accentColor: "#0e7490",
    bodyShape: "titan-erma",
    bossTraits: ["unstoppable", "arena-ring-hazards", "rotating-shield-orbs"],
    id: "boss-preset-erma",
    interactionTraits: ["directional-shield"],
    name: "Erma, Runed Colossus",
    phases: [
      {
        attackSlots: [
          createBossSignatureSlot("sweeping-lasers"),
          createBossSignatureSlot("sniper-lockon"),
          createBossSignatureSlot("double-helix-spiral"),
          createBossSignatureSlot("gravity-singularity"),
        ],
        movementBehavior: "flank",
        paceMultiplier: 1.08,
        title: "Phase 1 · Calibration",
        transition: "roar-shockwave",
        triggerHpPercent: 100,
      },
      {
        attackSlots: [
          createBossSignatureSlot("safe-zone-cataclysm"),
          createBossSignatureSlot("sweeping-lasers"),
          createBossSignatureSlot("arena-wall-sweep"),
          createBossSignatureSlot("rotating-curtain"),
        ],
        movementBehavior: "teleport-ambush",
        paceMultiplier: 1.24,
        title: "Phase 2 · Overdrive Protocol",
        transition: "ward-pylons",
        triggerHpPercent: 50,
      },
      {
        attackSlots: [
          createBossSignatureSlot("rotating-cross-laser"),
          createBossSignatureSlot("safe-zone-cataclysm"),
          createBossSignatureSlot("double-helix-spiral"),
          createBossSignatureSlot("triple-dash-chain"),
        ],
        movementBehavior: "teleport-ambush",
        paceMultiplier: 1.38,
        title: "Phase 3 · Glacial Singularity",
        transition: "cataclysm-storm",
        triggerHpPercent: 25,
      },
    ],
    scale: 1.68,
    stats: {
      ...BOSS_TIER_PROFILE_CATALOG["colossus-raid"].stats,
      aggroRadius: 17,
      attackCooldownSeconds: 1.65,
      attackRange: 9.2,
      attacksBeforeRecovery: 4,
      leashRadius: 25,
      moveSpeed: 2.65,
      recoveryWindowSeconds: 1.75,
    },
    subtitle: "Twin-Hand Monolith",
    tagline:
      "Flanks behind rotating shields with Sniper Lock-Ons, Gravity Pulls, Ward Pylons at 50% HP, and Phase 3 Cross-Laser Cataclysms.",
  },
  {
    accentColor: "#15803d",
    bodyShape: "hydra-colossus",
    bossTraits: ["unstoppable"],
    id: "boss-preset-hydra",
    interactionTraits: ["hazard-trail"],
    name: "Lernaean Hydra",
    phases: [
      {
        attackSlots: [
          createBossDraftSlot(
            {
              ...createDefaultSandboxDraft(),
              abilityFamily: "ranged",
              rangedKeys: ["coneTriple", "homing"],
              rangedWeapon: "torches",
            },
            "Venom Spit ×3",
          ),
          createBossSignatureSlot("shockwave-rings"),
        ],
        movementBehavior: "flank",
        paceMultiplier: 1.0,
        title: "Phase 1 · Awakening",
        transition: "roar-shockwave",
        triggerHpPercent: 100,
      },
      {
        attackSlots: [
          createBossEnemySignatureSlot("mortar-lob"),
          createBossSignatureSlot("rotating-curtain"),
        ],
        movementBehavior: "flank",
        paceMultiplier: 1.15,
        title: "Phase 2 · Severed Brood",
        transition: "ward-pylons",
        triggerHpPercent: 66,
      },
      {
        attackSlots: [
          createBossSignatureSlot("meteor-cataclysm"),
          createBossSignatureSlot("shockwave-rings"),
          createBossEnemySignatureSlot("summon-adds"),
        ],
        movementBehavior: "chase",
        paceMultiplier: 1.3,
        title: "Phase 3 · Frenzy Heads",
        transition: "ward-pylons",
        triggerHpPercent: 33,
      },
    ],
    scale: 1.62,
    stats: { ...BOSS_TIER_PROFILE_CATALOG["colossus-raid"].stats },
    subtitle: "Many-Headed Serpent",
    tagline:
      "Three-phase raid boss that shields itself behind Tethered Ward Pylons at 66% and 33% HP until you shatter them.",
  },
  {
    accentColor: "#b45309",
    bodyShape: "cultist",
    bossTraits: ["baitable-dash-stun"],
    id: "boss-preset-zeal",
    interactionTraits: ["enrage-low-hp"],
    name: "Empress Zeal",
    phases: [
      {
        attackSlots: [
          createBossSignatureSlot("triple-dash-chain"),
          createBossDraftSlot(
            {
              ...createDefaultSandboxDraft(),
              abilityFamily: "ranged",
              rangedKeys: ["ringBurst"],
              rangedWeapon: "torches",
            },
            "Blazing Ring ×6",
          ),
          createBossDraftSlot(
            {
              ...createDefaultSandboxDraft(),
              abilityFamily: "beam",
              beamKeys: ["multiCone"],
              beamWidth: 0.7,
            },
            "Twin Solar Lance",
          ),
        ],
        movementBehavior: "kite",
        paceMultiplier: 1.0,
        title: "Phase 1 · Council Cadence",
        transition: "roar-shockwave",
        triggerHpPercent: 100,
      },
      {
        attackSlots: [
          createBossSignatureSlot("triple-dash-chain"),
          createBossSignatureSlot("meteor-cataclysm"),
          createBossSignatureSlot("gravity-singularity"),
        ],
        movementBehavior: "teleport-ambush",
        paceMultiplier: 1.25,
        title: "Phase 2 · Supernova Signature",
        transition: "cataclysm-storm",
        triggerHpPercent: 50,
      },
    ],
    scale: 1.35,
    stats: { ...BOSS_TIER_PROFILE_CATALOG["council-duelist"].stats },
    subtitle: "Flame Council Duelist",
    tagline:
      "Wizard-of-Legend cadence boss: chains 4 fierce attacks ending in Triple Blaze Dash, then pauses vulnerable (+35% DMG) for your counterattack.",
  },
  {
    accentColor: "#7e22ce",
    bodyShape: "seraph-eye",
    bossTraits: ["unstoppable", "enrage-timer"],
    id: "boss-preset-qliphoth",
    interactionTraits: ["projectile-reflect"],
    name: "Qliphoth, Astral Eye",
    phases: [
      {
        attackSlots: [
          createBossSignatureSlot("rotating-curtain"),
          createBossEnemySignatureSlot("cross-volley"),
        ],
        movementBehavior: "teleport-ambush",
        paceMultiplier: 1.0,
        title: "Phase 1 · Watcher",
        transition: "roar-shockwave",
        triggerHpPercent: 100,
      },
      {
        attackSlots: [
          createBossSignatureSlot("safe-zone-cataclysm"),
          createBossSignatureSlot("gravity-singularity"),
        ],
        movementBehavior: "teleport-ambush",
        paceMultiplier: 1.18,
        title: "Phase 2 · Eclipse",
        transition: "roar-shockwave",
        triggerHpPercent: 60,
      },
      {
        attackSlots: [
          createBossSignatureSlot("safe-zone-cataclysm"),
          createBossSignatureSlot("sweeping-lasers"),
          createBossSignatureSlot("rotating-curtain"),
        ],
        movementBehavior: "turret",
        paceMultiplier: 1.32,
        title: "Phase 3 · Astral Cataclysm",
        transition: "ward-pylons",
        triggerHpPercent: 30,
      },
    ],
    scale: 1.72,
    stats: { ...BOSS_TIER_PROFILE_CATALOG["pinnacle-boss"].stats },
    subtitle: "Eldritch Horizon",
    tagline:
      "Blinks across the arena weaving bullet curtains, Gravity Pull → Slams, and Qliphoth Safe-Spot Cataclysms.",
  },
  {
    accentColor: "#be185d",
    bodyShape: "throne-lich",
    bossTraits: ["unstoppable", "arena-ring-hazards"],
    id: "boss-preset-sovereign",
    interactionTraits: ["avenger-enrage"],
    name: "Ashen Sovereign",
    phases: [
      {
        attackSlots: [
          createBossDraftSlot(
            {
              ...createDefaultSandboxDraft(),
              abilityFamily: "melee",
              meleeKeys: ["ringWhirlwind"],
              meleeWeapon: "scythe",
            },
            "Reaper Whirlwind",
          ),
          createBossEnemySignatureSlot("summon-adds"),
        ],
        movementBehavior: "chase",
        paceMultiplier: 1.0,
        title: "Phase 1 · First Health Bar",
        transition: "roar-shockwave",
        triggerHpPercent: 100,
      },
      {
        attackSlots: [
          createBossSignatureSlot("sweeping-lasers"),
          createBossSignatureSlot("shockwave-rings"),
          createBossSignatureSlot("gravity-singularity"),
        ],
        movementBehavior: "lunge-dash",
        paceMultiplier: 1.28,
        title: "Phase 2 · Undying Second Bar",
        transition: "rebirth-bar",
        triggerHpPercent: 15,
      },
    ],
    scale: 1.6,
    stats: { ...BOSS_TIER_PROFILE_CATALOG["colossus-raid"].stats },
    subtitle: "Undying Monarch",
    tagline:
      "Hades-style 2-health-bar boss: refuses to die on first defeat, refilling 60% HP and unleashing sweeping beams & shockwaves.",
  },
  {
    accentColor: "#d97706",
    bodyShape: "sun-radiance",
    bossTraits: ["posture-bar", "rotating-shield-orbs"],
    id: "boss-preset-radiance",
    interactionTraits: [],
    name: "Solar Radiance",
    phases: [
      {
        attackSlots: [
          createBossSignatureSlot("arena-wall-sweep"),
          createBossSignatureSlot("volley-orb"),
        ],
        movementBehavior: "flank",
        paceMultiplier: 1.0,
        title: "Phase 1 · Sunlit Halo",
        transition: "roar-shockwave",
        triggerHpPercent: 100,
      },
      {
        attackSlots: [
          createBossSignatureSlot("arena-wall-sweep"),
          createBossSignatureSlot("sweeping-lasers"),
          createBossSignatureSlot("volley-orb"),
        ],
        movementBehavior: "teleport-ambush",
        paceMultiplier: 1.25,
        title: "Phase 2 · Blinding Zenith",
        transition: "cataclysm-storm",
        triggerHpPercent: 50,
      },
    ],
    scale: 1.65,
    stats: { ...BOSS_TIER_PROFILE_CATALOG["council-duelist"].stats },
    subtitle: "Radiant Halo Seraph",
    tagline:
      "Threads sweeping Walls of Light and reflectable Volley Orbs behind rotating shields — break its Sekiro Posture bar for a massive punish!",
  },
  {
    accentColor: "#4f46e5",
    bodyShape: "eclipse-stag",
    bossTraits: ["spotlight-darkness", "exposed-heart-cycle"],
    id: "boss-preset-eclipse-stag",
    interactionTraits: [],
    name: "Eclipse Phantom",
    phases: [
      {
        attackSlots: [
          createBossSignatureSlot("echo-afterimage"),
          createBossSignatureSlot("mirror-clones"),
        ],
        movementBehavior: "teleport-ambush",
        paceMultiplier: 1.0,
        title: "Phase 1 · Twilight Stalker",
        transition: "roar-shockwave",
        triggerHpPercent: 100,
      },
      {
        attackSlots: [
          createBossSignatureSlot("mirror-clones"),
          createBossSignatureSlot("echo-afterimage"),
          createBossSignatureSlot("safe-zone-cataclysm"),
        ],
        movementBehavior: "flank",
        paceMultiplier: 1.24,
        title: "Phase 2 · Total Eclipse",
        transition: "roar-shockwave",
        triggerHpPercent: 55,
      },
    ],
    scale: 1.55,
    stats: { ...BOSS_TIER_PROFILE_CATALOG["act-guardian"].stats },
    subtitle: "Blighted Forest Deity",
    tagline:
      "Splits into Phantom Mirror Clones, drops delayed Echo Slams, dims the arena into an Eclipse Spotlight, and exposes its heart (2.0× DMG) on recovery.",
  },
  {
    accentColor: "#b45309",
    bodyShape: "clockwork-colossus",
    bossTraits: ["posture-bar", "unstoppable"],
    id: "boss-preset-automaton",
    interactionTraits: [],
    name: "Grand Automaton",
    phases: [
      {
        attackSlots: [
          createBossSignatureSlot("checkerboard-blast"),
          createBossSignatureSlot("pie-sweep"),
        ],
        movementBehavior: "turret",
        paceMultiplier: 1.0,
        title: "Phase 1 · Clockwork Grid",
        transition: "roar-shockwave",
        triggerHpPercent: 100,
      },
      {
        attackSlots: [
          createBossSignatureSlot("rotating-cross-laser"),
          createBossSignatureSlot("checkerboard-blast"),
          createBossSignatureSlot("pie-sweep"),
        ],
        movementBehavior: "turret",
        paceMultiplier: 1.24,
        title: "Phase 2 · Overclocked Core",
        transition: "roar-shockwave",
        triggerHpPercent: 55,
      },
    ],
    scale: 1.68,
    stats: { ...BOSS_TIER_PROFILE_CATALOG["colossus-raid"].stats },
    subtitle: "Clockwork Fortress",
    tagline:
      "Mechanical puzzle boss built around FFXIV Checkerboard Floors, rotating Pizza-Cutter Cones, and Isaac-style Rotating + Lasers.",
  },
  {
    accentColor: "#dc2626",
    bodyShape: "dread-dragon",
    bossTraits: [
      "unstoppable",
      "baitable-dash-stun",
      "arena-ring-hazards",
      "rotating-shield-orbs",
    ],
    id: "boss-preset-elder-wyrm",
    interactionTraits: ["enrage-low-hp", "projectile-reflect"],
    name: "Elder Wyrm",
    phases: [
      {
        attackSlots: [
          createBossSignatureSlot("fissure-lines"),
          createBossSignatureSlot("donut-ring"),
          createBossSignatureSlot("triple-dash-chain"),
          createBossSignatureSlot("double-helix-spiral"),
        ],
        movementBehavior: "lunge-dash",
        paceMultiplier: 1.1,
        title: "Phase 1 · Scorched Earth",
        transition: "roar-shockwave",
        triggerHpPercent: 100,
      },
      {
        attackSlots: [
          createBossSignatureSlot("meteor-cataclysm"),
          createBossSignatureSlot("wind-push-wave"),
          createBossSignatureSlot("arena-wall-sweep"),
          createBossSignatureSlot("echo-afterimage"),
        ],
        movementBehavior: "teleport-ambush",
        paceMultiplier: 1.26,
        title: "Phase 2 · Ash Gale",
        transition: "ward-pylons",
        triggerHpPercent: 62,
      },
      {
        attackSlots: [
          createBossSignatureSlot("safe-zone-cataclysm"),
          createBossSignatureSlot("triple-dash-chain"),
          createBossSignatureSlot("rotating-cross-laser"),
          createBossSignatureSlot("donut-ring"),
        ],
        movementBehavior: "lunge-dash",
        paceMultiplier: 1.42,
        title: "Phase 3 · Caldera Apocalypse",
        transition: "cataclysm-storm",
        triggerHpPercent: 30,
      },
    ],
    scale: 1.76,
    stats: {
      ...BOSS_TIER_PROFILE_CATALOG["pinnacle-boss"].stats,
      aggroRadius: 18,
      attackCooldownSeconds: 1.55,
      attackRange: 9.8,
      attacksBeforeRecovery: 5,
      leashRadius: 26,
      moveSpeed: 3.05,
      recoveryWindowSeconds: 1.6,
    },
    subtitle: "Cinderwing Sovereign",
    tagline:
      "Three-phase pinnacle dragon combining Donut Blasts, Triple Dashes, Ward Pylons, Gale Pushback Waves, and Cross-Laser Cataclysms.",
  },
  {
    accentColor: "#6d28d9",
    bodyShape: "spider-matriarch",
    bossTraits: ["exposed-heart-cycle"],
    id: "boss-preset-brood-matriarch",
    interactionTraits: ["sticky-webber"],
    name: "Brood Matriarch",
    phases: [
      {
        attackSlots: [
          createBossSignatureSlot("sticky-web-barrage"),
          createBossSignatureSlot("minefield-bombs"),
          createBossSignatureSlot("tethered-orb-web"),
        ],
        movementBehavior: "kite",
        paceMultiplier: 1.0,
        title: "Phase 1 · Silk & Spores",
        transition: "roar-shockwave",
        triggerHpPercent: 100,
      },
      {
        attackSlots: [
          createBossSignatureSlot("sticky-web-barrage"),
          createBossSignatureSlot("tethered-orb-web"),
          createBossEnemySignatureSlot("summon-adds"),
        ],
        movementBehavior: "flank",
        paceMultiplier: 1.2,
        title: "Phase 2 · Web Trap",
        transition: "add-wave",
        triggerHpPercent: 55,
      },
    ],
    scale: 1.62,
    stats: { ...BOSS_TIER_PROFILE_CATALOG["council-duelist"].stats },
    subtitle: "Silken Weaver Queen",
    tagline:
      "Traps you in slowing Sticky Silk Webs (-55% speed) between ticking Minefield Bombs and live Linked Orb Webs while summoning broodlings — punish her exposed heart on recovery!",
  },
  {
    accentColor: "#475569",
    bodyShape: "phantom-train",
    bossTraits: ["exposed-heart-cycle", "posture-bar"],
    id: "boss-preset-phantom-engine",
    interactionTraits: ["armor-plates"],
    name: "Phantom Engine",
    phases: [
      {
        attackSlots: [
          createBossSignatureSlot("sniper-lockon"),
          createBossSignatureSlot("arena-wall-sweep"),
        ],
        movementBehavior: "lunge-dash",
        paceMultiplier: 1.0,
        title: "Phase 1 · Express Line",
        transition: "roar-shockwave",
        triggerHpPercent: 100,
      },
      {
        attackSlots: [
          createBossSignatureSlot("triple-dash-chain"),
          createBossSignatureSlot("sniper-lockon"),
          createBossSignatureSlot("fissure-lines"),
        ],
        movementBehavior: "lunge-dash",
        paceMultiplier: 1.28,
        title: "Phase 2 · Runaway Furnace",
        transition: "roar-shockwave",
        triggerHpPercent: 50,
      },
    ],
    scale: 1.66,
    stats: { ...BOSS_TIER_PROFILE_CATALOG["council-duelist"].stats },
    subtitle: "Iron Furnace Express",
    tagline:
      "Locks red Furi-style sniper sightlines, sweeps Light Walls, and charges Triple Blaze Dashes — punish its glowing furnace heart (2.0× DMG) when it vents!",
  },
  {
    accentColor: "#0f766e",
    bodyShape: "abyssal-kraken",
    bossTraits: ["rotating-shield-orbs", "arena-ring-hazards"],
    id: "boss-preset-abyssal-kraken",
    interactionTraits: [],
    name: "Abyssal Kraken",
    phases: [
      {
        attackSlots: [
          createBossSignatureSlot("double-helix-spiral"),
          createBossSignatureSlot("donut-ring"),
        ],
        movementBehavior: "flank",
        paceMultiplier: 1.0,
        title: "Phase 1 · Riptide Coil",
        transition: "roar-shockwave",
        triggerHpPercent: 100,
      },
      {
        attackSlots: [
          createBossSignatureSlot("double-helix-spiral"),
          createBossSignatureSlot("wind-push-wave"),
          createBossSignatureSlot("rotating-cross-laser"),
        ],
        movementBehavior: "flank",
        paceMultiplier: 1.24,
        title: "Phase 2 · Maelstrom",
        transition: "ward-pylons",
        triggerHpPercent: 55,
      },
      {
        attackSlots: [
          createBossSignatureSlot("double-helix-spiral"),
          createBossSignatureSlot("safe-zone-cataclysm"),
          createBossSignatureSlot("wind-push-wave"),
        ],
        movementBehavior: "turret",
        paceMultiplier: 1.32,
        title: "Phase 3 · Leviathan Fury",
        transition: "cataclysm-storm",
        triggerHpPercent: 28,
      },
    ],
    scale: 1.78,
    stats: { ...BOSS_TIER_PROFILE_CATALOG["pinnacle-boss"].stats },
    subtitle: "Trench Sovereign",
    tagline:
      "Bullet-hell apex boss weaving counter-rotating Double-Helix Spirals, Donut Blasts, Gale Pushback Waves, and 3-phase Ward Pylon transitions.",
  },
];

/**
 * Deep-clones a `BossConstructBlueprint` so UI edits never mutate presets or live bosses.
 * @param blueprint - Source boss blueprint
 * @returns Independent deep copy
 */
export function cloneBossConstruct(
  blueprint: BossConstructBlueprint,
): BossConstructBlueprint {
  return structuredClone(blueprint);
}

/**
 * Returns a fresh editable copy of the default starter boss (*Krabken Sovereign*).
 * @returns Editable `BossConstructBlueprint`
 */
export function createDefaultBossConstruct(): BossConstructBlueprint {
  return cloneBossConstruct(BOSS_STARTER_PRESETS[0]);
}

/**
 * Builds the 3-phase Act 1 Boss Construct (*Mossroot Golem*) with anti-kiting
 * Donut Blasts, Triple Fissure Lanes, Triple Dashes, Sticky Root Webs, and
 * Phase 3 Tethered Ward Pylons.
 */
export function createMossrootGolemBossConstruct(): BossConstructBlueprint {
  return {
    accentColor: "#366931",
    bodyShape: "golem",
    bossTraits: ["unstoppable", "arena-ring-hazards"],
    id: "boss-meadow-golem-construct",
    interactionTraits: ["enrage-low-hp"],
    name: "Mossroot Golem",
    phases: [
      {
        attackSlots: [
          createBossSignatureSlot("leap-slam"),
          createBossDraftSlot(
            {
              ...createDefaultSandboxDraft(),
              abilityFamily: "melee",
              meleeKeys: ["wideCleave", "heavyKnockback"],
              meleeWeapon: "greatsword",
            },
            "Colossal Root Slam",
          ),
          createBossSignatureSlot("donut-ring"),
        ],
        movementBehavior: "lunge-dash",
        paceMultiplier: 1.12,
        title: "Phase 1 · Rooted Sentinel",
        transition: "roar-shockwave",
        triggerHpPercent: 100,
      },
      {
        attackSlots: [
          createBossSignatureSlot("triple-dash-chain"),
          createBossSignatureSlot("fissure-lines"),
          createBossSignatureSlot("donut-ring"),
        ],
        movementBehavior: "chase",
        paceMultiplier: 1.28,
        title: "Phase 2 · Bramble Stampede",
        transition: "roar-shockwave",
        triggerHpPercent: 65,
      },
      {
        attackSlots: [
          createBossSignatureSlot("triple-dash-chain"),
          createBossSignatureSlot("fissure-lines"),
          createBossSignatureSlot("donut-ring"),
        ],
        movementBehavior: "lunge-dash",
        paceMultiplier: 1.44,
        title: "Phase 3 · Splintered Heart",
        transition: "roar-shockwave",
        triggerHpPercent: 30,
      },
    ],
    scale: 1.62,
    stats: {
      ...BOSS_TIER_PROFILE_CATALOG["act-guardian"].stats,
      aggroRadius: 16,
      attackCooldownSeconds: 0.72,
      attackRange: 11.5,
      attacksBeforeRecovery: 0,
      leashRadius: 24,
      moveSpeed: 4.45,
      recoveryWindowSeconds: 0,
      telegraphSeconds: 0.46,
    },
    subtitle: "Lv. 10 Ancient Root Titan",
    tagline:
      "Relentless root colossus with clean, readable cycles: Slam & Ring → Fissures & Ring → Triple Charge, Fissures & Ring.",
  };
}

/**
 * Builds the Pinnacle Level 30 Final Boss (*Astral Archon*) guarding the Haven
 * Return Gate beyond Act 3. Combines Master Sura's multi-elemental Power Lab
 * arcana, Radiance's Light-Wall Sweeps, Sekiro's Posture Break + Reflectable
 * Volley Orb, Ward Pylons + Eclipse Spotlight, and Hades' Undying Rebirth Bar.
 */
export function createAstralArchonFinalBossConstruct(): BossConstructBlueprint {
  return {
    accentColor: "#7c3aed",
    bodyShape: "sun-radiance",
    bossTraits: [
      "unstoppable",
      "posture-bar",
      "rotating-shield-orbs",
      "spotlight-darkness",
      "arena-ring-hazards",
    ],
    id: "boss-final-archon-construct",
    interactionTraits: ["projectile-reflect", "enrage-low-hp"],
    name: "Astral Archon",
    phases: [
      {
        attackSlots: [
          createBossDraftSlot(
            {
              ...createDefaultSandboxDraft(),
              abilityFamily: "beam",
              beamImpactStatuses: ["burn"],
              beamKeys: ["multiCone"],
              beamWidth: 0.75,
            },
            "Solar Prism Arcana",
          ),
          createBossSignatureSlot("donut-ring"),
          createBossDraftSlot(
            {
              ...createDefaultSandboxDraft(),
              abilityFamily: "ranged",
              rangedImpactStatuses: ["chill"],
              rangedKeys: ["ringBurst", "homing"],
              rangedWeapon: "chakram",
            },
            "Rime Tempest Arcana",
          ),
          createBossSignatureSlot("fissure-lines"),
          createBossSignatureSlot("double-helix-spiral"),
        ],
        movementBehavior: "flank",
        paceMultiplier: 1.12,
        title: "Phase 1 · Tri-Elemental Trial",
        transition: "roar-shockwave",
        triggerHpPercent: 100,
      },
      {
        attackSlots: [
          createBossSignatureSlot("arena-wall-sweep"),
          createBossSignatureSlot("checkerboard-blast"),
          createBossSignatureSlot("triple-dash-chain"),
          createBossSignatureSlot("sniper-lockon"),
          createBossSignatureSlot("gravity-singularity"),
        ],
        movementBehavior: "teleport-ambush",
        paceMultiplier: 1.28,
        title: "Phase 2 · Eclipse Citadel",
        transition: "ward-pylons",
        triggerHpPercent: 55,
      },
      {
        attackSlots: [
          createBossSignatureSlot("volley-orb"),
          createBossSignatureSlot("safe-zone-cataclysm"),
          createBossSignatureSlot("rotating-cross-laser"),
          createBossSignatureSlot("echo-afterimage"),
          createBossSignatureSlot("meteor-cataclysm"),
        ],
        movementBehavior: "lunge-dash",
        paceMultiplier: 1.42,
        title: "Phase 3 · Undying Ascension",
        transition: "rebirth-bar",
        triggerHpPercent: 10,
      },
    ],
    scale: 1.88,
    stats: {
      ...BOSS_TIER_PROFILE_CATALOG["pinnacle-boss"].stats,
      aggroRadius: 19,
      attackCooldownSeconds: 1.45,
      attackDamage: 28,
      attackRange: 10.5,
      attacksBeforeRecovery: 5,
      leashRadius: 28,
      maxHealth: 900,
      moveSpeed: 3.15,
      recoveryWindowSeconds: 1.55,
      telegraphSeconds: 0.62,
      xpReward: 3000,
    },
    subtitle: "Lv. 30 Sovereign of the Ink",
    tagline:
      "Pinnacle 3-phase final boss: masters all three elements, raises Eclipse Ward Pylons at 55% HP, and rises with an Undying Rebirth Bar & Reflectable Volley Orbs!",
  };
}

/**
 * Computes a concise encounter summary (effective HP including Rebirth bar, phase count, and counterplay headline).
 * @param blueprint - Boss construct blueprint
 * @returns Summary metrics for footer & preview display
 */
export function computeBossEncounterSummary(
  blueprint: BossConstructBlueprint,
): {
  counterplayHeadline: string;
  effectiveHp: number;
  phaseCount: number;
  tierBadge: "Guardian" | "Pinnacle" | "Raid Boss" | "Warlord";
} {
  const hasRebirth = blueprint.phases
    .slice(1)
    .some((p) => p.transition === "rebirth-bar");
  const effectiveHp = Math.round(
    blueprint.stats.maxHealth * (hasRebirth ? 1.6 : 1),
  );
  const phaseCount = blueprint.phases.length;
  let tierBadge: "Guardian" | "Pinnacle" | "Raid Boss" | "Warlord" = "Guardian";
  if (effectiveHp >= 650 || phaseCount >= 3) {
    tierBadge = "Pinnacle";
  } else if (effectiveHp >= 480) {
    tierBadge = "Raid Boss";
  } else if (effectiveHp >= 360) {
    tierBadge = "Warlord";
  }
  const firstSig = blueprint.phases
    .flatMap((p) => p.attackSlots)
    .find((s) => s.bossSignature)?.bossSignature;
  const counterplayHeadline = firstSig
    ? BOSS_SIGNATURE_ATTACK_CATALOG[firstSig].counterplay
    : `Dodge ${blueprint.stats.attacksBeforeRecovery} attacks, then punish its ${blueprint.stats.recoveryWindowSeconds.toFixed(1)}s exhausted opening (+35% DMG)!`;
  return {
    counterplayHeadline,
    effectiveHp,
    phaseCount,
    tierBadge,
  };
}
