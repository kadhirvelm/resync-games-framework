import type {
  NpcCategory,
  NpcFallbackShape,
  NpcInstance,
  NpcInteraction,
} from "./types";

/** Scenic backdrop palette variants for the NPC portrait stage. */
export type NpcStageTheme = "hearth" | "meadow" | "twilight";

/** Characters revealed per typewriter tick for character/NPC dialogue. */
export const TYPEWRITER_CHARS_PER_STEP = 3;

/** Base millisecond delay per tick during dialogue typewriter reveal. */
export const TYPEWRITER_BASE_DELAY_MS = 12;

/** Pause duration in milliseconds after sentence-ending punctuation. */
export const TYPEWRITER_SENTENCE_PAUSE_MS = 55;

/** Pause duration in milliseconds after clause-separating punctuation. */
export const TYPEWRITER_CLAUSE_PAUSE_MS = 28;

/** Characters revealed per typewriter tick when reading a signpost. */
export const SIGNPOST_TYPEWRITER_CHARS_PER_STEP = 6;

/** Millisecond delay between typewriter ticks when reading a signpost. */
export const SIGNPOST_TYPEWRITER_DELAY_MS = 8;

/** Typewriter pacing configuration for an NPC dialogue reveal. */
export interface DialogueTypewriterConfig {
  charsPerStep: number;
  initialDelayMs: number;
  stepDelayMs: (prevChar: string) => number;
}

/**
 * Resolves a friendly, storybook-style ribbon label for an NPC and its active interaction.
 * Avoids exposing raw internal enum strings like `character · dialogue`.
 * @param npc - Live NPC instance being interacted with
 * @param interaction - Active interaction on the NPC
 * @returns Short human-readable badge label for the tilted left-pane ribbon
 */
export function resolveNpcRoleBadge(
  npc: NpcInstance,
  interaction: NpcInteraction,
): string {
  if (npc.definition.category === "character") {
    if (interaction.kind === "shop") return "Merchant";
    if (interaction.kind === "service") return "Guide";
    return "Townsfolk";
  }
  switch (npc.definition.category) {
    case "shrine":
      return "Shrine";
    case "station":
      return interaction.kind === "shop" ? "Market Stall" : "Workshop";
    case "container":
      return "Treasure";
    case "signpost":
      return "Signpost";
    default:
      return "Encounter";
  }
}

/**
 * Resolves the procedural portrait silhouette for an NPC when no custom image URL is set.
 * Mirrors the world canvas renderer so the portrait matches the in-world figure.
 * @param npc - Live NPC instance
 * @returns Fallback silhouette shape identifier
 */
export function resolveNpcPortraitShape(npc: NpcInstance): NpcFallbackShape {
  if (npc.definition.visual?.shape) return npc.definition.visual.shape;
  switch (npc.definition.category) {
    case "station":
      return "stall";
    case "shrine":
      return "shrine";
    case "container":
      return "chest";
    case "signpost":
      return "sign";
    default:
      return "figure";
  }
}

/**
 * Picks a scenic backdrop palette for the NPC's portrait stage based on category.
 * @param npc - Live NPC instance
 * @returns Scenic theme identifier (`meadow`, `twilight`, or `hearth`)
 */
export function resolveNpcStageTheme(npc: NpcInstance): NpcStageTheme {
  if (npc.definition.category === "shrine") return "twilight";
  if (
    npc.definition.category === "station" ||
    npc.definition.category === "container"
  ) {
    return "hearth";
  }
  return "meadow";
}

/**
 * Resolves the primary section heading displayed in the right-hand pane top bar.
 * @param interaction - Active NPC interaction
 * @returns Concise heading string
 */
export function resolveInteractionSectionTitle(
  interaction: NpcInteraction,
): string {
  switch (interaction.kind) {
    case "dialogue":
      return "Conversation";
    case "shop":
      return interaction.title ?? "Shop Wares";
    case "service":
      return interaction.title ?? "Services";
    case "custom":
      return interaction.title ?? "Encounter";
  }
}

/**
 * Returns the typewriter reveal delay in milliseconds after printing `char`,
 * adding subtle dramatic pauses on punctuation while keeping dialogue snappy.
 * @param char - Most recently revealed character
 * @returns Milliseconds to wait before revealing the next character
 */
export function getTypewriterStepDelayMs(char: string): number {
  if (char === "." || char === "!" || char === "?") {
    return TYPEWRITER_SENTENCE_PAUSE_MS;
  }
  if (char === "," || char === ";" || char === ":" || char === "—") {
    return TYPEWRITER_CLAUSE_PAUSE_MS;
  }
  return TYPEWRITER_BASE_DELAY_MS;
}

/**
 * Returns typewriter reveal pacing for the given NPC category. Signposts
 * stream characters much faster without punctuation pauses so lore plaques and
 * trail signs feel crisp to read.
 * @param category - NPC category being read
 * @returns Typewriter step size, initial delay, and per-step delay resolver
 */
export function getDialogueTypewriterConfig(
  category?: NpcCategory,
): DialogueTypewriterConfig {
  if (category === "signpost") {
    return {
      charsPerStep: SIGNPOST_TYPEWRITER_CHARS_PER_STEP,
      initialDelayMs: 0,
      stepDelayMs: () => SIGNPOST_TYPEWRITER_DELAY_MS,
    };
  }
  return {
    charsPerStep: TYPEWRITER_CHARS_PER_STEP,
    initialDelayMs: 0,
    stepDelayMs: getTypewriterStepDelayMs,
  };
}

/**
 * Checks whether an optional custom portrait URL is non-empty and safe to render.
 * @param url - Candidate image URL from NPC visual config
 * @returns `true` when safe to pass to an `<img>` element
 */
export function isSafePortraitUrl(url: string | undefined): url is string {
  if (typeof url !== "string") return false;
  const trimmed = url.trim();
  if (trimmed.length === 0) return false;
  return !trimmed.toLowerCase().startsWith("data:");
}
