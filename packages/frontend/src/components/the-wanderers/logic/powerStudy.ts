import { ENEMY_ARCHETYPES } from "../data/regionContent";
import { AURA_CATALOG } from "./auras";
import {
  applyChargeToBeamSpec,
  BASE_BEAM_SKILL_SPEC,
  BEAM_MODIFIER_PRESETS,
  buildBeamChargeVisualCue,
  composeBeamSpec,
  getBeamPreviewTiming,
} from "./beamSkills";
import {
  COMPANION_ARCHETYPES,
  COMPANION_MODIFIER_PRESETS,
  type CompanionModifier,
  PACK_FORMATION_CATALOG,
} from "./companions";
import {
  activateAura,
  addAuraModifiers,
  addCompanionModifiers,
  applyCompanionBuff,
  BASIC_ATTACK_RANGE,
  castEquippedAbility,
  createInitialGameplayState,
  type GameplayState,
  getEffectiveMeleeSpec,
  getEffectiveRangedSpec,
  recallActiveProjectiles,
  setEquippedAbilityAtSlot,
  spawnDebugEnemy,
  spawnDebugItem,
  stepGameplayLoop,
  summonCompanion,
} from "./gameplayLoop";
import {
  createConductThreeTargetScenario,
  createInitialPowerLabRuntime,
  createLaunchBounceScenario,
  createSeededRng,
  executeRecipeCast,
  type WanderersDomainEvent,
} from "./powerLab";
import { RANGED_MODIFIER_PRESETS } from "./rangedProjectiles";
import {
  buildAuraModifiersFromDraft,
  buildCustomAbilityFromDraft,
  buildCustomItemFromDraft,
  buildStatusPayload,
  type SandboxDraft,
} from "./sandboxBuilder";
import {
  getConstructPreviewDurationSeconds,
  SPATIAL_ENTITY_CATALOG,
} from "./spatialFields";

export const STUDY_FPS = 30;
export const ORIGIN = { x: 0, y: 0 };
const right = { x: 1, y: 0 };

export * from "./powerLab/arena";

/** Summon the configured ally in either a study scene or the live run. */
export function summonDraft(
  g: GameplayState,
  d: SandboxDraft,
  p: typeof ORIGIN,
) {
  const mods: CompanionModifier[] = [
    ...d.companionModKeys.map((k) => COMPANION_MODIFIER_PRESETS[k]),
    ...d.companionRangedKeys.map((rk) => ({
      kind: "ranged-modifier" as const,
      modifier: RANGED_MODIFIER_PRESETS[rk],
    })),
  ];
  for (const s of d.companionStatuses)
    mods.push({ effect: buildStatusPayload(s), kind: "status" });
  if (g.companions.length >= g.maxCompanions)
    mods.push({ bonusSlots: 1, kind: "capacity" });
  const next = summonCompanion(
    addCompanionModifiers(g, mods),
    d.companionArchetypeId,
    p,
    {
      formation: d.packFormation,
      relations: d.companionRelationKeys,
    },
  );
  if (!d.companionBuffKind) return next;
  return applyCompanionBuff(next, {
    durationSeconds: 6,
    kind: d.companionBuffKind,
    magnitude: 0.45,
  });
}

/** Describe shape and timing choices for the artist, separate from simulated properties. */
function drawingCue(d: SandboxDraft): string {
  if (d.root === "enemy")
    return "Keep the red footprint clear. Draw an idle pose, a compressed wind-up and a sharp release.";
  if (d.root === "item")
    return "Start with the diamond silhouette. Pick one symbol for the main effect and repeat it in the pickup flash.";
  if (d.root === "aura" || d.abilityFamily === "aura-cast")
    return "Leave the center open for the character. Accent the edge on each tick, then let it fade between pulses.";
  if (d.root === "companion" || d.abilityFamily === "companion-skill")
    return "Separate the idle silhouette from the attack pose. Keep the friendly ring visible underneath.";
  if (d.abilityFamily === "combo-weapon")
    return "Chain varied weapon silhouettes cleanly in sequence. Keep the cast-name callout clear above the character.";
  if (d.abilityFamily === "melee")
    return "Sketch the fist at rest, full extension and recoil. Keep the brightest shape at contact.";
  if (d.abilityFamily === "beam")
    return "Anchor the beam near the hand and taper the far tip. Flash the full line on impact, then break it into thin streaks.";
  if (d.abilityFamily === "movement")
    return "Draw a stretched departure silhouette, a faint path line, and a settled arrival pose.";
  if (d.abilityFamily === "construct")
    return "Give the placed object a grounded footprint and a quiet idle pulse so it reads apart from enemies.";
  if (d.abilityFamily === "defense")
    return {
      "attack-haste":
        "Sweep crisp golden speed arcs around the hands to show faster strikes.",
      barrier:
        "Wrap a translucent shell around the body. Put the hardest edge on the outside.",
      berserk:
        "Flare a fierce crimson aura around the shoulders to telegraph boosted attack power.",
      cleanse:
        "Burst crisp mint sparkles outward to show impurities washing off the silhouette.",
      "death-ward":
        "Float a delicate diamond halo above the chest to signal a last-stand save.",
      "denial-wave":
        "Expand a thick cyan ring outward with motion lines showing enemies pushed away.",
      "directional-shield":
        "Arc a thick curved energy buckler in front of the player that rotates smoothly with aim.",
      "evasion-veil":
        "Trail soft curling teal ribbons around the feet to suggest slipping through attacks.",
      fortify:
        "Layer broad plates around the torso to suggest weight and resistance.",
      "frost-armor":
        "Lock sharp icy facets around the torso with cold breath drifting off the edges.",
      haste:
        "Stream sharp cyan wind lines behind the stride to sell top movement speed.",
      heal: "Lift small shapes upward from the player. Let them fade as health returns.",
      "heroic-tonic":
        "Pop a bright emerald surge ring around the feet as all stats brighten together.",
      invulnerability:
        "Enclose the entire character in a glowing golden crystal dome with a bright highlight.",
      "iron-skin":
        "Etch sturdy stone-gray rim plates tight around the character outline.",
      "mana-shield":
        "Wrap a crisp sapphire rune sphere around the body tethered to the mana color.",
      "orbiting-shields":
        "Orbit three sturdy kite shields cleanly around the character along a faint dashed track.",
      "parry-stance":
        "Use a short, sharp glint to distinguish the counter window from a lingering shield.",
      "reflect-ward":
        "Reverse the direction of the streak as it touches the ward.",
      "temp-max-hp":
        "Pulse a warm crimson vitality ring under the feet as the health cap swells.",
    }[d.defenseMode];
  if (d.abilityFamily === "burst-zone")
    return {
      "aoe-burst":
        "Draw the leading rim expanding away from the caster. Fade the center before the edge.",
      "apply-mark":
        "Place a compact stamp above each target. Leave space for stack counts.",
      "detonate-marks":
        "Pull the stamp inward, then break it into outward fragments. Mark targets first.",
      "ground-zone":
        "Show a stable boundary and a quieter repeating texture inside it.",
      "lightning-zap":
        "Use broken angular lines with small bright contacts on separate targets.",
    }[d.burstZoneMode];
  if (d.rangedKeys.includes("orbitGuard"))
    return "Draw a rotating diamond and a short curved tail. Keep the player readable at the center.";
  if (
    d.rangedKeys.includes("boomerang") ||
    d.rangedKeys.includes("recallBlade")
  )
    return "Give the returning edge a distinct highlight. Check that the silhouette reads in both directions.";
  return "Separate the bright head from the tapered tail. Use the impact frame to size the flash against the target.";
}

/** Compile an isolated two-second study using the real cast, movement and hit rules. */
export function buildPowerStudy(d: SandboxDraft, options?: { seed?: number }) {
  const rng = createSeededRng(options?.seed ?? 42);
  const domainEvents: WanderersDomainEvent[] = [];
  let g: GameplayState = {
    ...createInitialGameplayState(),
    boostPickups: [],
    enemies: [],
    foragePickups: [],
    itemPickups: [],
  };
  const ability = buildCustomAbilityFromDraft(d, "study");
  const effect = ability.effect;
  let description = ability.description;
  let accent = ability.color;
  let detail = "";
  let center = 0;
  let scale = 42;
  let recall = false;
  let actor = true;
  if (d.root === "item") {
    const { item, onPickup } = buildCustomItemFromDraft(d, "study");
    g = spawnDebugItem(g, item, ORIGIN, onPickup);
    actor = false;
    scale = 82;
    description = item.description;
    accent = item.color;
    detail = "Pedestal · effects begin on pickup";
  } else if (d.root === "enemy") {
    const enemy = ENEMY_ARCHETYPES[d.enemyKind];
    accent = enemy.bodyColor;
    for (let i = 0; i < d.enemyCount; i++)
      g = spawnDebugEnemy(
        g,
        d.enemyKind,
        { x: (i - (d.enemyCount - 1) / 2) * 2.3, y: 0 },
        d.enemyAlpha,
      );
    actor = false;
    scale = Math.min(72, 190 / d.enemyCount);
    description = enemy.name;
    detail = `${g.enemies[0]?.maxHealth} HP · ${enemy.attackRange} reach · ${enemy.telegraphSeconds}s warning`;
  } else if (d.root === "companion") {
    const c = COMPANION_ARCHETYPES[d.companionArchetypeId];
    g = summonDraft(g, d, ORIGIN);
    if (d.companionModKeys.includes("extraCompanionSlot")) {
      while (g.companions.length < g.maxCompanions) {
        g = summonCompanion(g, d.companionArchetypeId, ORIGIN, {
          formation: d.packFormation,
          relations: d.companionRelationKeys,
        });
      }
      if (d.companionBuffKind) {
        g = applyCompanionBuff(g, {
          durationSeconds: 6,
          kind: d.companionBuffKind,
          magnitude: 0.45,
        });
      }
    }
    accent = c.bodyColor;
    const stats = g.companions[0]?.stats;
    const rels = g.companions[0]?.relations ?? [];
    const relTag = rels.length > 0 ? ` · ${rels.join(", ")}` : "";
    const formTag =
      d.packFormation !== "flank"
        ? ` · ${PACK_FORMATION_CATALOG[d.packFormation].label}`
        : "";
    description = c.roleSummary
      ? `${c.name} — ${c.roleSummary}`
      : `${c.name} · ${c.attackStyle.replaceAll("-", " ")}`;
    detail = `${g.companions.length}/${g.maxCompanions} slots · ${stats?.attackDamage} damage · ${stats?.attackRange} reach · ${stats?.attackCooldownSeconds.toFixed(2)}s between attacks${formTag}${relTag}`;
    scale = g.companions.length > 1 ? 46 : 52;
    g = spawnDebugEnemy(g, "slime", { x: 2.7, y: 0 });
  } else if (d.root === "aura") {
    g = activateAura(
      addAuraModifiers(g, buildAuraModifiersFromDraft(d)),
      d.auraId,
    );
    description = AURA_CATALOG[d.auraId].description;
    accent = AURA_CATALOG[d.auraId].color;
  } else {
    if (effect.kind === "melee-cast") {
      const spec = getEffectiveMeleeSpec(g, effect.modifiers);
      const damage = Math.round(
        g.stats.attackDamage * spec.damageMultiplier + spec.flatDamageBonus,
      );
      const reach = BASIC_ATTACK_RANGE * spec.rangeMultiplier;
      const pullTag = spec.knockbackMultiplier < 0 ? " · pulls in" : "";
      center = spec.fullCircle ? 0 : Math.min(1.6, reach * 0.38);
      scale = Math.min(54, Math.max(36, 150 / Math.max(2, reach)));
      detail = `${spec.multiStrike.count}× hit · ${damage} dmg · ${Math.round(spec.critChance * 100)}% crit · ${reach.toFixed(1)} reach · ${spec.speedMultiplier.toFixed(2)}× speed${pullTag}`;
    }
    if (effect.kind === "ranged-cast") {
      const s = getEffectiveRangedSpec(g, effect.modifiers);
      accent = s.color;
      center =
        s.orbit || s.multiShot.pattern === "ring" ? 0 : s.maxRange * 0.43;
      scale = Math.min(
        52,
        (center ? 375 : 134) / (s.orbit?.radius ?? s.maxRange),
      );
      detail = `${s.multiShot.count} ${s.multiShot.count === 1 ? "shot" : "shots"} · ${s.maxRange.toFixed(1)} range · ${s.speed.toFixed(1)} units/s`;
      if (s.orbit)
        detail = `${s.orbit.radius} orbit radius · ${s.orbit.durationSeconds}s duration · replaces normal flight`;
      detail += ` · ${s.damage} damage per hit`;
      recall = Boolean(s.recall && !s.orbit);
    }
    if ("radius" in effect) {
      scale = Math.min(54, 132 / effect.radius);
      detail = `${effect.radius} unit radius`;
      if ("statusEffect" in effect && effect.statusEffect)
        detail += ` · ${effect.statusEffect.kind} for ${effect.statusEffect.durationSeconds}s`;
    }
    if (
      effect.kind === "buff-companions" ||
      effect.kind === "command-companions" ||
      effect.kind === "rally-companions" ||
      effect.kind === "sacrifice-companion" ||
      effect.kind === "fuse-companions"
    ) {
      g = summonCompanion(g, d.summonId, ORIGIN, {
        formation: d.packFormation,
        relations: d.companionRelationKeys,
      });
      g = summonCompanion(g, "meadow-pup", ORIGIN, {
        formation: d.packFormation,
        relations: d.companionRelationKeys,
      });
      detail = `${g.companions.length}/${g.maxCompanions} active pack · ${PACK_FORMATION_CATALOG[d.packFormation].label} formation`;
      scale = 46;
    }
    if (effect.kind === "summon-companion") {
      const c = COMPANION_ARCHETYPES[effect.archetypeId];
      const innate = "defaultRelations" in c ? (c.defaultRelations ?? []) : [];
      const rels = Array.from(
        new Set([...innate, ...(effect.relations ?? [])]),
      );
      detail = `${c.combatRole} · ${c.stats.attackDamage} dmg · ${c.stats.attackRange} reach${rels.length > 0 ? ` · ${rels.join(", ")}` : ""}`;
      scale = 50;
    }
    if (effect.kind === "possess-enemy") {
      detail = `${effect.range}u range · ${effect.durationSeconds}s charm`;
      scale = 46;
    }
    const hasConductScenario =
      effect.kind === "ranged-cast" &&
      ((d.rangedImpactStatuses ?? []).includes("wet") ||
        (d.rangedImpactStatuses ?? []).includes("shock"));
    const hasLaunchScenario =
      effect.kind === "melee-cast" && (d.meleeBehaviorKeys?.length ?? 0) > 0;

    if (hasConductScenario) {
      const conductScene = createConductThreeTargetScenario();
      g = conductScene.gameplay;
      detail += " · 3 targets + 1 dry control";
    } else if (hasLaunchScenario) {
      const launchScene = createLaunchBounceScenario();
      g = launchScene.gameplay;
    } else if (d.abilityFamily === "beam") {
      const baseRange =
        d.abilityRangeOverride ?? BASE_BEAM_SKILL_SPEC.baseLength;
      const beamSpec = composeBeamSpec(
        {
          ...BASE_BEAM_SKILL_SPEC,
          baseLength: baseRange,
          baseWidth: d.beamWidth,
        },
        (d.beamKeys ?? []).map((k) => BEAM_MODIFIER_PRESETS[k]),
      );
      const previewBeamSpec = beamSpec.charge
        ? applyChargeToBeamSpec(beamSpec, 1, 1).spec
        : beamSpec;
      center =
        previewBeamSpec.sweepRadPerSec !== 0
          ? 0
          : previewBeamSpec.baseLength * 0.42;
      scale = Math.min(
        52,
        (center ? 360 : 145) / Math.max(2, previewBeamSpec.baseLength),
      );
      const parts = [
        `${previewBeamSpec.baseLength.toFixed(1)}u`,
        `${previewBeamSpec.baseWidth.toFixed(1)}u wide`,
      ];
      if (beamSpec.charge)
        parts.push(`charge ${beamSpec.charge.maxChargeSeconds.toFixed(1)}s`);
      if (previewBeamSpec.isContinuous)
        parts.push(`${previewBeamSpec.durationSeconds.toFixed(1)}s continuous`);
      if (previewBeamSpec.beamCount > 1)
        parts.push(`${previewBeamSpec.beamCount}× cone`);
      if (previewBeamSpec.rampDamageMultiplierMax > 1)
        parts.push(
          `up to ${previewBeamSpec.rampDamageMultiplierMax.toFixed(1)}× dmg`,
        );
      if (previewBeamSpec.overflowDamageMultiplier > 0) parts.push("Overflow");
      if (previewBeamSpec.staticArcTargets > 0)
        parts.push(`arcs ×${previewBeamSpec.staticArcTargets}`);
      detail = parts.join(" · ");
      g = spawnDebugEnemy(g, "slime", {
        x: Math.min(2.6, previewBeamSpec.baseLength * 0.45),
        y: 0,
      });
      if (
        previewBeamSpec.beamCount > 1 ||
        previewBeamSpec.staticArcTargets > 0 ||
        previewBeamSpec.sweepRadPerSec !== 0
      ) {
        g = spawnDebugEnemy(g, "slime", { x: 3.2, y: 1.15 });
        g = spawnDebugEnemy(g, "slime", { x: 3.2, y: -1.15 });
      }
      if (previewBeamSpec.overflowBurstRadius > 0) {
        g = spawnDebugEnemy(g, "slime", { x: -1.4, y: 0.9 });
      }
    } else if (d.abilityFamily === "combo-weapon") {
      center = 2.1;
      scale = 40;
      const combo = d.comboWeapon;
      detail =
        combo.mode === "chaos"
          ? `Chaos ×${combo.stepCount} (${combo.pool}) · ${combo.stepDelaySeconds.toFixed(2)}s gap`
          : `Chain ×${combo.steps.length} · ${combo.stepDelaySeconds.toFixed(2)}s gap`;
      g = spawnDebugEnemy(g, "slime", { x: 2.0, y: 0 });
      g = spawnDebugEnemy(g, "slime", { x: 3.4, y: 0.7 });
      g = spawnDebugEnemy(g, "slime", { x: 3.4, y: -0.7 });
    } else if (d.abilityFamily === "movement") {
      center = 1.4;
      scale = 50;
      detail = `${d.movementMechanicKeys.length} movement mechanic${d.movementMechanicKeys.length === 1 ? "" : "s"}`;
      g = spawnDebugEnemy(g, "slime", { x: 2.3, y: 0 });
    } else if (d.abilityFamily === "construct") {
      const kinds = d.constructEntityKeys;
      const maxRadius = kinds.reduce(
        (acc, k) => Math.max(acc, SPATIAL_ENTITY_CATALOG[k].defaultRadius),
        2.0,
      );
      const hasPortal = kinds.includes("portal-pair");
      center = hasPortal ? 2.6 : 1.7;
      const span = hasPortal ? 5.6 : Math.max(4.0, maxRadius * 2.1);
      scale = Math.max(24, Math.min(50, 290 / span));
      detail = `${kinds.length} construct${kinds.length === 1 ? "" : "s"} placed`;
      g = spawnDebugEnemy(g, "slime", { x: 2.2, y: 0 });
      if (
        kinds.includes("gravity-well") ||
        kinds.includes("black-hole") ||
        kinds.includes("totem") ||
        kinds.includes("turret")
      ) {
        g = spawnDebugEnemy(g, "slime", { x: 3.4, y: 1.0 });
        g = spawnDebugEnemy(g, "slime", { x: 3.4, y: -1.0 });
      }
    } else if (
      effect.kind === "melee-cast" ||
      effect.kind === "ranged-cast" ||
      "radius" in effect
    ) {
      let distance = 1.5;
      if (effect.kind === "ranged-cast") {
        distance = 2.6;
      } else if (effect.kind === "melee-cast") {
        const meleeReach =
          BASIC_ATTACK_RANGE *
          getEffectiveMeleeSpec(g, effect.modifiers).rangeMultiplier;
        distance = Math.min(
          meleeReach * 0.72,
          Math.max(1.3, meleeReach - 0.55),
        );
      }
      g = spawnDebugEnemy(g, "slime", { x: distance, y: 0 });
      if (effect.kind === "ranged-cast")
        g = spawnDebugEnemy(g, "slime", { x: 4.1, y: 0.9 });
      if (effect.kind === "detonate-marks")
        g = castEquippedAbility(
          setEquippedAbilityAtSlot(
            g,
            0,
            buildCustomAbilityFromDraft(
              { ...d, burstZoneMode: "apply-mark" },
              "mark",
            ),
          ),
          0,
          ORIGIN,
          right,
          999,
          (p) => p,
          rng,
        ).gameplay;
    }
    const castRes = castEquippedAbility(
      setEquippedAbilityAtSlot(g, 0, ability),
      0,
      ORIGIN,
      right,
      Infinity,
      (p) => p,
      rng,
    );
    g = castRes.gameplay;
    if (castRes.domainEvents) {
      domainEvents.push(...castRes.domainEvents);
    }
  }
  const aura = g.activeAuras[0];
  if (aura) {
    scale = Math.min(52, 132 / aura.radius);
    detail = `${aura.radius.toFixed(1)} radius · pulse every ${aura.tickIntervalSeconds.toFixed(2)}s`;
    accent = aura.color;
  }
  let studyDurationTicks = STUDY_FPS * 2;
  const frames: GameplayState[] = [];
  if (
    d.root === "ability" &&
    d.abilityFamily === "beam" &&
    ability.powerRecipe
  ) {
    const beamTiming = getBeamPreviewTiming(ability.powerRecipe);
    const beamSpec = composeBeamSpec(
      {
        ...BASE_BEAM_SKILL_SPEC,
        baseLength: d.abilityRangeOverride ?? BASE_BEAM_SKILL_SPEC.baseLength,
        baseWidth: d.beamWidth,
      },
      (d.beamKeys ?? []).map((k) => BEAM_MODIFIER_PRESETS[k]),
    );
    frames.push(g);
    if (beamSpec.charge) {
      const chargeTicks = Math.max(
        1,
        Math.round(beamSpec.charge.maxChargeSeconds * STUDY_FPS),
      );
      const baseLab = g.powerLab ?? createInitialPowerLabRuntime();
      for (let c = 1; c <= chargeTicks; c += 1) {
        const cue = buildBeamChargeVisualCue(
          ORIGIN,
          right,
          beamSpec,
          c / chargeTicks,
          accent,
        );
        frames.push({
          ...g,
          powerLab: {
            ...baseLab,
            visualCues: [{ ...cue, id: `study-charge-${c}` }],
          },
        });
      }
    }
    const exec = executeRecipeCast(
      setEquippedAbilityAtSlot(g, 0, ability),
      g.powerLab ?? createInitialPowerLabRuntime(),
      ability.powerRecipe,
      "player",
      ORIGIN,
      right,
      beamTiming.chargeRatioOnRelease,
      (p) => p,
      rng,
    );
    g = { ...exec.gameplay, powerLab: exec.runtime };
    if (exec.domainEvents) {
      domainEvents.push(...exec.domainEvents);
    }
    frames.push(g);
    studyDurationTicks = Math.max(
      1,
      Math.ceil(
        (beamTiming.activeSeconds + beamTiming.tailSeconds) * STUDY_FPS,
      ),
    );
  } else {
    if (
      d.root === "ability" &&
      d.abilityFamily === "construct" &&
      ability.powerRecipe
    ) {
      studyDurationTicks = Math.max(
        STUDY_FPS * 2,
        Math.ceil(
          getConstructPreviewDurationSeconds(ability.powerRecipe) * STUDY_FPS,
        ),
      );
    }
    frames.push(g);
  }
  for (let i = 1; i <= studyDurationTicks; i++) {
    if (recall && i === 10) g = recallActiveProjectiles(g, ORIGIN).gameplay;
    const stepRes = stepGameplayLoop(
      g,
      ORIGIN,
      false,
      1 / STUDY_FPS,
      (p) => p,
      rng,
    );
    g = stepRes.gameplay;
    if (stepRes.domainEvents) {
      domainEvents.push(...stepRes.domainEvents);
    }
    frames.push(g);
  }
  const contact = frames.findIndex(
    (f) =>
      f.enemies.some((e) => e.hitFlashSeconds > 0) || f.dyingEnemies.length > 0,
  );
  return {
    accent,
    actor,
    center,
    contact,
    cue: drawingCue(d),
    description,
    detail,
    domainEvents,
    frames,
    scale,
  };
}
