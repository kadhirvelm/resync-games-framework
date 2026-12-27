import type { SandboxDraft, SandboxSearchEntry } from "../../sandboxBuilder";
import {
  createDefaultPowerRegistry,
  type PowerNodeRegistry,
} from "../registry";

/** Rich synonym dictionary expanding search discovery across player phrasing. */
export const FEATURE_SEARCH_SYNONYMS: Readonly<Record<string, string>> = {
  "companion-relation:bodyguard": "tank intercept protect cover ally guard",
  "companion-relation:breeder": "spawn offspring egg clone multiply minion",
  "companion-relation:carrier": "transport carry pickup loot fetch",
  "companion-relation:command": "order directive focus target pet",
  "companion-relation:echo": "replay repeat duplicate skill pet",
  "companion-relation:evolution": "grow upgrade tier transform pet",
  "companion-relation:fusion": "merge combine absorb pet",
  "companion-relation:link": "tether chain bond beam share pet",
  "companion-relation:medic": "heal restore nurse support ally pet",
  "companion-relation:mimic": "copy imitate cast same pet",
  "companion-relation:pack-tactics": "group swarm flank surround pack",
  "companion-relation:possession": "inhabit control swap pet",
  "companion-relation:rebirth": "revive respawn phoenix resurrect pet",
  "companion-relation:sacrifice": "detonate explode consume martyr pet",
  "companion-relation:scavenger": "collect loot salvage forage pet",
  "melee-behavior:aftershock": "quake delayed slam tremor echo ground",
  "melee-behavior:ground-bounce": "slam landing bounce airborne shockwave drop",
  "melee-behavior:launch": "airborne juggle uppercut knockup lift skyward",
  "movement:blink": "teleport flash warp dash instant",
  "movement:dash-clone": "decoy mirage afterimage shadow dash",
  "movement:dash-trail": "wake path leave fire line dash",
  "movement:grapple": "hook pull zipline rope yank",
  "movement:leap": "jump vault pounce slam hop",
  "movement:momentum-storage": "charge speed kinetic build dash",
  "movement:perfect-dodge": "iframe counter evade timing parry dash",
  "movement:phase": "ghost intangible pass through walls",
  "movement:position-swap": "switch trade place teleport swap",
  "movement:reverse-grapple": "reel pull enemy to me tether",
  "movement:rewind": "recall time undo past position",
  "movement:shadow-step": "backstab teleport behind ambush",
  "movement:transformation": "morph shapeshift beast form",
  "proj-behavior:accelerating": "speed up faster boost ramp",
  "proj-behavior:converging": "focus pinpoint narrow cross multishot",
  "proj-behavior:delayed-explosion": "bomb fuse time blast grenade",
  "proj-behavior:growing": "enlarge scale giant expand big",
  "proj-behavior:intercepting": "defend block parry destroy bullets",
  "proj-behavior:lingering": "persist stay hover remain zone",
  "proj-behavior:mine": "trap landmine proximity snare bomb",
  "proj-behavior:orbit-seeker":
    "orbit homing guard wait chase missile seeker solstice petal",
  "proj-behavior:oscillating": "wave sine wiggle wobble snake",
  "proj-behavior:payload": "nested child subprojectile carrier",
  "proj-behavior:satellite": "moon orbit revolve guard mini",
  "proj-behavior:spiral": "helix vortex swirl corkscrew spin",
  "proj-behavior:sticky": "attach latch adhere glue cling",
  "proj-behavior:trailing": "tail wake breadcrumbs dots stream",
  "proj-behavior:wall-bounce": "ricochet rebound bank reflect wall",
  "ranged-preset:boomerang": "return come back arc curve",
  "ranged-preset:chainLightning": "bounce jump arc electric zap shock",
  "ranged-preset:coneTriple": "fan spread shotgun multishot triple 3",
  "ranged-preset:farRange": "distance long sniper reach",
  "ranged-preset:fastBolt": "speed velocity rapid quick",
  "ranged-preset:homing": "seek track guide lock auto-aim curve",
  "ranged-preset:orbitGuard": "circle revolve shield spin around player",
  "ranged-preset:pierceTwo": "penetrate through skewer pass",
  "ranged-preset:recallBlade": "pull back retract recast return",
  "ranged-preset:ringBurst": "circle radial nova 360 surround 6",
  "ranged-preset:splitShards": "fragment fork shatter scatter multiply",
  "ranged-preset:staggeredBurst": "volley rapid burst sequence 3",
  "reaction:combust": "explode poison fire toxic blast",
  "reaction:conduct": "chain lightning electric wet shock jump arc",
  "reaction:demolition": "shatter stone petrify smash crush",
  "reaction:freeze": "ice solid encase wet chill cold",
  "reaction:ignite": "oil fire blaze flare torch",
  "reaction:overload": "shock stun burst electric boom",
  "reaction:panic": "bleed fear flee terror",
  "reaction:rupture": "mark burst pop detonate bleed",
  "reaction:shatter": "break ice frozen crit burst",
  "reaction:singularity": "black hole gravity pull implode",
  "reaction:steam": "vapor mist blind burn chill",
  "reaction:wildfire": "root vine forest burn spread",
  "resource:alternating-attacks": "weave combo swap melee ranged",
  "resource:blood-magic": "health cost hp sacrifice drain",
  "resource:combo-meter": "chain streak multiplier hits",
  "resource:glass-cannon": "fragile burst risky high damage",
  "resource:heat": "overheat thermal gauge cool vent",
  "resource:kill-stacking": "snowball rampage stacks murder",
  "resource:mana-scaling": "int mp pool arcana spellpower",
  "resource:missing-hp-scaling": "berserk low health desperate execute",
  "resource:overcharge": "overspend empower amplify burst",
  "resource:overheal-conversion": "excess heal shield barrier ward",
  "resource:perfect-rhythm": "beat cadence tempo timing sync",
  "resource:shield-conversion": "barrier absorb consume team ally shield",
  "resource:stored-damage": "bank absorb release counter vengeance",
  "status:bleed": "blood wound slash dot hemorrhage",
  "status:burn": "fire flame ignite scorching dot",
  "status:chill": "ice cold frost slow cryo",
  "status:confusion": "disorient dizzy chaos wild",
  "status:freeze": "frozen ice solid immobile",
  "status:poison": "toxic venom acid plague dot",
  "status:shock": "lightning electric zap storm volt",
  "status:stun": "daze interrupt paralyze shock",
  "status:suspension": "airborne float levitate juggle",
  "status:wet": "water soaked damp hydro drench",
};

/** Curated searchable recipe combinations & synergies. */
export const COMBINATION_SEARCH_ENTRIES: readonly SandboxSearchEntry[] = [
  {
    description:
      "3 homing bolts apply Wet then Shock, triggering Conduct lightning chains.",
    family: "ranged",
    featureId: "reaction:conduct",
    keywords:
      "combo combination synergy conduct wet shock lightning chain cone homing stormwake",
    label: "Combo · Wet + Shock (Conduct)",
    patch: {
      abilityFamily: "ranged",
      rangedImpactStatuses: ["wet", "shock"],
      rangedKeys: ["coneTriple", "homing"],
    },
    root: "ability",
    synonyms: "electric storm arc chain jump synergy reaction",
  },
  {
    description: "Applies Wet then Chill to encase foes in solid Freeze.",
    family: "ranged",
    featureId: "reaction:freeze",
    keywords: "combo combination synergy freeze wet chill ice solid reaction",
    label: "Combo · Wet + Chill (Freeze)",
    patch: {
      abilityFamily: "ranged",
      rangedImpactStatuses: ["wet", "chill"],
      rangedKeys: ["coneTriple"],
    },
    root: "ability",
    synonyms: "cold cryo frost stun lock ice",
  },
  {
    description:
      "Launches foes airborne for a landing Ground Bounce shockwave plus delayed Aftershock.",
    family: "melee",
    featureId: "melee-behavior:ground-bounce",
    keywords:
      "combo combination synergy launch ground-bounce aftershock airborne slam juggle skybreaker",
    label: "Combo · Launch + Ground Bounce + Aftershock",
    patch: {
      abilityFamily: "melee",
      meleeBehaviorKeys: ["launch", "ground-bounce", "aftershock"],
      meleeWeapon: "warhammer",
    },
    root: "ability",
    synonyms: "uppercut drop tremor quake smash slam",
  },
  {
    description:
      "Classic working ranged trio: Homing bolts that pierce through targets in a 3-shot cone.",
    family: "ranged",
    keywords:
      "combo combination synergy homing pierce cone triple working ranged",
    label: "Combo · Homing + Pierce + Cone",
    patch: {
      abilityFamily: "ranged",
      rangedKeys: ["homing", "pierceTwo", "coneTriple"],
    },
    root: "ability",
    synonyms: "fan seek penetrate spread",
  },
  {
    description:
      "Orbiting 6-shot protective ring around the player (compatible multi-shot + orbit).",
    family: "ranged",
    keywords: "combo combination orbit ring guard radial shield revolve 6",
    label: "Combo · Orbit + Ring ×6",
    patch: {
      abilityFamily: "ranged",
      rangedKeys: ["orbitGuard", "ringBurst"],
    },
    root: "ability",
    synonyms: "circle spin guard nova",
  },
  {
    description:
      "Sticky attaches projectiles to moving foes so Delayed Explosion detonates directly on them.",
    family: "ranged",
    featureId: "proj-behavior:sticky",
    keywords:
      "combo combination synergy sticky delayed explosion blast bomb fuse attach",
    label: "Combo · Sticky + Delayed Blast",
    root: "ability",
    synonyms: "grenade cling adhere timer mine",
  },
  {
    description:
      "Orbiting homing projectiles circle you until an enemy enters range, then break orbit, stick to the target, and explode.",
    family: "ranged",
    featureId: "proj-behavior:orbit-seeker",
    keywords:
      "combo combination synergy orbit seeker homing sticky delayed explosion missile glass solstice",
    label: "Combo · Orbit Seeker + Sticky Blast",
    patch: {
      abilityFamily: "ranged",
      rangedKeys: ["homing", "coneTriple"],
    },
    root: "ability",
    synonyms: "guard orbit homing missile sticky bomb",
  },
];

function mapCategoryToRoot(category: string): {
  family?: SandboxDraft["abilityFamily"];
  root: SandboxSearchEntry["root"];
} {
  if (category === "companion") return { root: "companion" };
  if (category === "aura") return { root: "aura" };
  if (category === "passive" || category === "cooldown-loop") {
    return { root: "item" };
  }
  if (category === "spatial") return { family: "burst-zone", root: "ability" };
  if (category === "weapon") return { family: "melee", root: "ability" };
  return { root: "ability" };
}

function inferFamilyHint(id: string): string {
  if (id.startsWith("trigger:")) {
    return "trigger conditional event when if then";
  }
  if (id.startsWith("reaction:")) return "reaction elemental combo";
  if (id.startsWith("field-combo:")) return "field combo spatial matrix";
  if (id.startsWith("spatial:")) {
    return "spatial entity battlefield zone construct";
  }
  if (id.startsWith("movement:")) return "movement mobility dash locomotion";
  if (id.startsWith("resource:")) return "resource risk reward economy gauge";
  if (id.startsWith("companion-relation:")) {
    return "companion relation pet ally bond";
  }
  if (id.startsWith("proj-behavior:")) return "projectile ranged behavior";
  if (id.startsWith("melee-behavior:")) return "melee close-up behavior";
  if (id.startsWith("status:")) return "status effect debuff affliction";
  return "";
}

function buildSearchPatch(id: string): Partial<SandboxDraft> | undefined {
  if (
    id === "melee-behavior:launch" ||
    id === "melee-behavior:ground-bounce" ||
    id === "melee-behavior:aftershock"
  ) {
    return {
      abilityFamily: "melee",
      meleeBehaviorKeys: [
        id.slice(
          "melee-behavior:".length,
        ) as SandboxDraft["meleeBehaviorKeys"][number],
      ],
    };
  }
  return undefined;
}

/**
 * Generates searchable index entries for every registered `PowerNodeDescriptor`
 * in `PowerNodeRegistry`, covering effects, synonyms, triggers, statuses,
 * reactions, spatial entities, field combos, movement, resources, companion
 * relations, and curated combinations.
 *
 * @param registry - Optional feature registry (defaults to canonical registry)
 * @param existingFeatureIds - Feature IDs already indexed by `sandboxBuilder` to avoid duplicates
 * @returns Array of `SandboxSearchEntry` records
 */
export function buildRegistrySearchEntries(
  registry: PowerNodeRegistry = createDefaultPowerRegistry(),
  existingFeatureIds: ReadonlySet<string> = new Set(),
): SandboxSearchEntry[] {
  const entries: SandboxSearchEntry[] = [...COMBINATION_SEARCH_ENTRIES];

  for (const [id, desc] of registry.nodes.entries()) {
    if (existingFeatureIds.has(id)) continue;
    const mapping = mapCategoryToRoot(desc.category);
    const synonyms = FEATURE_SEARCH_SYNONYMS[id] ?? "";
    const categoryLabel = desc.category.replace(/-/g, " ");
    const familyHint = inferFamilyHint(id);
    const patch = buildSearchPatch(id);

    entries.push({
      category: desc.category,
      description: desc.explanation,
      family: mapping.family,
      featureId: id,
      keywords: `${id} ${desc.label} ${categoryLabel} ${familyHint} ${desc.explanation} ${synonyms}`,
      label: `${categoryLabel.charAt(0).toUpperCase()}${categoryLabel.slice(1)} · ${desc.label}`,
      patch,
      root: mapping.root,
      synonyms,
    });
  }

  return entries;
}
