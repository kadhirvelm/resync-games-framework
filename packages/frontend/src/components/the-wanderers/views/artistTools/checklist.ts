import type { PowerRecipe } from "../../logic/powerLab/types";
import type {
  ArtistAnchorPoint,
  ArtistAssetChecklist,
  ArtistAssetChecklistItem,
  ArtistChecklistPlaybackMode,
  PixelBounds,
} from "./types";

const ICON_BOUNDS: PixelBounds = { height: 64, width: 64 };

function roundToMultipleOfEight(
  value: number,
  min: number,
  max: number,
): number {
  const rounded = Math.round(value / 8) * 8;
  return Math.max(min, Math.min(max, rounded));
}

function resolveAnchor(recipe: PowerRecipe): ArtistAnchorPoint {
  if (recipe.source === "item") {
    return { label: "bottom-center (pedestal)", x: 0.5, y: 0.88 };
  }
  if (recipe.source === "companion") {
    return { label: "bottom-center (feet)", x: 0.5, y: 0.86 };
  }
  if (recipe.source === "aura" || recipe.delivery === "aura") {
    return { label: "center (actor-origin)", x: 0.5, y: 0.5 };
  }
  if (recipe.delivery === "projectile" || recipe.delivery === "beam") {
    return { label: "center-left (muzzle/head)", x: 0.5, y: 0.5 };
  }
  if (recipe.delivery === "area" || recipe.delivery === "construct") {
    return { label: "center (ground plane)", x: 0.5, y: 0.5 };
  }
  if (recipe.delivery === "melee") {
    return { label: "left-center (weapon pivot)", x: 0.25, y: 0.5 };
  }
  return { label: "center (origin)", x: 0.5, y: 0.5 };
}

function resolvePrimaryPlaybackMode(
  recipe: PowerRecipe,
): ArtistChecklistPlaybackMode {
  if (recipe.source === "aura" || recipe.delivery === "aura") {
    return "loop";
  }
  if (recipe.delivery === "area" || recipe.delivery === "construct") {
    return "loop";
  }
  if (recipe.activation.mode === "passive") {
    return "loop";
  }
  const hasOrbit = recipe.nodes.some(
    (n) =>
      n.featureId.includes("orbit") ||
      n.featureId.includes("satellite") ||
      n.duration?.kind === "persistent",
  );
  if (hasOrbit) {
    return "loop";
  }
  return "one-shot";
}

function resolveSuggestedFrameBounds(recipe: PowerRecipe): PixelBounds {
  const radius = Math.max(0.5, recipe.geometry.radius ?? 1);
  const range = Math.max(1, recipe.geometry.range ?? 3);

  if (recipe.source === "item") {
    return { height: 96, width: 96 };
  }
  if (recipe.source === "companion") {
    return { height: 112, width: 112 };
  }
  if (recipe.delivery === "projectile") {
    const size = roundToMultipleOfEight(64 + radius * 48, 64, 192);
    return {
      height: size,
      width: roundToMultipleOfEight(size * 1.25, 96, 256),
    };
  }
  if (recipe.delivery === "beam") {
    return {
      height: roundToMultipleOfEight(64 + radius * 40, 64, 192),
      width: roundToMultipleOfEight(128 + range * 24, 160, 512),
    };
  }
  if (recipe.delivery === "melee") {
    const span = roundToMultipleOfEight(96 + range * 28, 128, 320);
    return { height: span, width: span };
  }
  if (
    recipe.delivery === "area" ||
    recipe.delivery === "aura" ||
    recipe.delivery === "construct"
  ) {
    const diameter = roundToMultipleOfEight(96 + radius * 48, 128, 384);
    return { height: diameter, width: diameter };
  }
  return { height: 160, width: 160 };
}

function hasFeatureMatching(
  recipe: PowerRecipe,
  keywords: readonly string[],
): boolean {
  return recipe.nodes.some((node) => {
    const hay = `${node.featureId} ${node.category}`.toLowerCase();
    return keywords.some((kw) => hay.includes(kw));
  });
}

/**
 * Generates an automated art-production checklist from a `PowerRecipe`.
 * Lists the required icon, animation stages, one-shot vs loop mode,
 * normalized anchor/pivot point, and suggested pixel bounds.
 *
 * @param recipe - Canonical serialized `PowerRecipe`
 * @returns Structured `ArtistAssetChecklist` for the artist panel
 */
export function buildArtistAssetChecklist(
  recipe: PowerRecipe,
): ArtistAssetChecklist {
  const anchor = resolveAnchor(recipe);
  const primaryPlaybackMode = resolvePrimaryPlaybackMode(recipe);
  const suggestedFrameBounds = resolveSuggestedFrameBounds(recipe);

  const items: ArtistAssetChecklistItem[] = [
    {
      anchor: { label: "center (UI icon)", x: 0.5, y: 0.5 },
      id: "icon",
      kind: "icon",
      label: "Ability / Power Icon",
      notes: `Readable at 32px and 64px using accent ${recipe.presentation.accentColor}.`,
      playbackMode: "one-shot",
      stage: "icon",
      suggestedBounds: ICON_BOUNDS,
    },
  ];

  const requiredStages: string[] = ["icon"];

  const needsCharge =
    recipe.activation.mode === "charge-release" ||
    recipe.activation.mode === "channel" ||
    hasFeatureMatching(recipe, ["charge", "channel"]);
  if (needsCharge) {
    requiredStages.push("charge");
    items.push({
      anchor,
      id: "stage-charge",
      kind: "stage",
      label: "Charge / Wind-up",
      notes: "Escalating silhouette buildup signaling release timing.",
      playbackMode: recipe.activation.mode === "channel" ? "loop" : "one-shot",
      stage: "charge",
      suggestedBounds: suggestedFrameBounds,
    });
  }

  if (recipe.source === "companion" || recipe.source === "item") {
    requiredStages.push("idle");
    items.push({
      anchor,
      id: "stage-idle",
      kind: "stage",
      label: "Idle Silhouette",
      notes: "Clean looping idle pose matching the ground contact marker.",
      playbackMode: "loop",
      stage: "idle",
      suggestedBounds: suggestedFrameBounds,
    });
  }

  if (recipe.source !== "item") {
    requiredStages.push("cast");
    items.push({
      anchor,
      id: "stage-cast",
      kind: "stage",
      label: "Cast / Release",
      notes: `Sharp initial silhouette for ${recipe.delivery} delivery.`,
      playbackMode: "one-shot",
      stage: "cast",
      suggestedBounds: suggestedFrameBounds,
    });
  }

  if (recipe.delivery === "projectile" || recipe.delivery === "beam") {
    requiredStages.push("travel");
    items.push({
      anchor,
      id: "stage-travel",
      kind: "stage",
      label: "Travel / Flight",
      notes:
        "Distinct bright head and readable direction in both orientations.",
      playbackMode: "loop",
      stage: "travel",
      suggestedBounds: suggestedFrameBounds,
    });
  }

  const needsTrail =
    recipe.delivery === "projectile" ||
    hasFeatureMatching(recipe, ["trail", "dash-trail", "homing", "spiral"]);
  if (needsTrail) {
    requiredStages.push("trail");
    items.push({
      anchor,
      id: "stage-trail",
      kind: "stage",
      label: "Motion Trail",
      notes: "Tapered additive/ink streak fading away from the moving head.",
      playbackMode: "loop",
      stage: "trail",
      suggestedBounds: {
        height: roundToMultipleOfEight(
          suggestedFrameBounds.height * 0.65,
          48,
          192,
        ),
        width: roundToMultipleOfEight(
          suggestedFrameBounds.width * 1.1,
          64,
          256,
        ),
      },
    });
  }

  if (recipe.source !== "item") {
    requiredStages.push("hit");
    items.push({
      anchor: { label: "center (impact point)", x: 0.5, y: 0.5 },
      id: "stage-hit",
      kind: "stage",
      label: "Hit / Impact Flash",
      notes:
        "Peak-brightness contact burst sized against the target footprint.",
      playbackMode: "one-shot",
      stage: "hit",
      suggestedBounds: {
        height: roundToMultipleOfEight(
          suggestedFrameBounds.height * 0.9,
          64,
          256,
        ),
        width: roundToMultipleOfEight(
          suggestedFrameBounds.width * 0.9,
          64,
          256,
        ),
      },
    });
  }

  const isGroundZoneOrAura =
    recipe.delivery === "area" ||
    recipe.delivery === "aura" ||
    recipe.delivery === "construct" ||
    recipe.source === "aura";
  const needsStatus =
    isGroundZoneOrAura ||
    hasFeatureMatching(recipe, [
      "status:",
      "reaction:",
      "barrier",
      "shield",
      "aura",
      "field",
    ]);
  if (needsStatus) {
    requiredStages.push("status");
    items.push({
      anchor: isGroundZoneOrAura
        ? anchor
        : { label: "top-center (above target)", x: 0.5, y: 0.2 },
      id: "stage-status",
      kind: "stage",
      label: "Persistent Status / Zone",
      notes:
        "Looping boundary or compact badge leaving the actor center legible.",
      playbackMode: "loop",
      stage: "status",
      suggestedBounds: isGroundZoneOrAura
        ? suggestedFrameBounds
        : { height: 64, width: 64 },
    });
  }

  if (recipe.source !== "item") {
    requiredStages.push("dissipation");
    items.push({
      anchor,
      id: "stage-dissipation",
      kind: "stage",
      label: "Dissipation / Fade-out",
      notes:
        "Clean break-up and alpha fade so effects clear without harsh popping.",
      playbackMode: "one-shot",
      stage: "dissipation",
      suggestedBounds: suggestedFrameBounds,
    });
  }

  return {
    anchor,
    delivery: recipe.delivery,
    iconBounds: ICON_BOUNDS,
    items,
    primaryPlaybackMode,
    recipeId: recipe.id,
    recipeName: recipe.name,
    requiredStages,
    source: recipe.source,
    suggestedFrameBounds,
  };
}
