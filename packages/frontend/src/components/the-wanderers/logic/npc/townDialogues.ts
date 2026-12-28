import type { NpcDialogueNode } from "./types";

/** Persistent world flag recorded once the player meets Bram the Blacksmith. */
export const META_FLAG_MET_BLACKSMITH = "met_blacksmith";

/** Persistent world flag recorded once the player meets Lyra the Gemologist. */
export const META_FLAG_MET_GEMOLOGIST = "met_gemologist";

/** Persistent world flag recorded once the player meets Milo the Merchant. */
export const META_FLAG_MET_MERCHANT = "met_merchant";

/** Choice action tag used by town NPCs to jump directly into their interactive tab. */
export const DIALOGUE_ACTION_OPEN_STATION = "open-station";

/**
 * Builds Bram the Blacksmith's concise branching dialogue nodes.
 * @param forgedCount - Number of non-starter weapons the player has forged
 * @param totalCount - Total forgeable weapon blueprints
 * @returns Ordered dialogue nodes starting at `"greeting"`
 */
export function buildBlacksmithDialogueNodes(
  forgedCount: number,
  totalCount: number,
): readonly NpcDialogueNode[] {
  const safeForged = Math.max(0, forgedCount);
  const greetingText =
    safeForged > 0
      ? `Anvil's hot. ${safeForged} of ${totalCount} forged.`
      : "Bring Tower materials and I'll forge your gear.";

  return [
    {
      choices: [
        {
          actionTag: DIALOGUE_ACTION_OPEN_STATION,
          id: "open-forge",
          label: "Open forge",
        },
        {
          id: "ask-sanctum",
          label: "How does forging work?",
          nextNodeId: "about-sanctum",
        },
        {
          id: "ask-bram-lore",
          label: "Where does this metal come from?",
          nextNodeId: "bram-lore",
        },
        {
          close: true,
          id: "farewell",
          label: "Leave",
        },
      ],
      id: "greeting",
      speaker: "Bram",
      text: greetingText,
    },
    {
      choices: [
        {
          actionTag: DIALOGUE_ACTION_OPEN_STATION,
          id: "open-forge-from-sanctum",
          label: "Open forge",
        },
        {
          id: "back-from-sanctum",
          label: "Back",
          nextNodeId: "greeting",
        },
      ],
      id: "about-sanctum",
      speaker: "Bram",
      text: "Uses your Pack and Vault. Forged weapons wait in the Sanctum.",
    },
    {
      choices: [
        {
          id: "back-from-bram-lore",
          label: "Back",
          nextNodeId: "greeting",
        },
      ],
      id: "bram-lore",
      speaker: "Bram",
      text: "Half of it's Tower ore — the rest I pull from deep in the roots. Stamped flat, straight as a rule. Way too even for any hammer I've ever seen.",
    },
  ];
}

/**
 * Builds Lyra the Gemologist's concise branching dialogue nodes.
 * @param craftedCount - Number of weapon gems the player has cut
 * @param totalCount - Total craftable gem recipes
 * @returns Ordered dialogue nodes starting at `"greeting"`
 */
export function buildGemologistDialogueNodes(
  craftedCount: number,
  totalCount: number,
): readonly NpcDialogueNode[] {
  const safeCrafted = Math.max(0, craftedCount);
  const greetingText =
    safeCrafted > 0
      ? `Welcome back. ${safeCrafted} of ${totalCount} gems cut.`
      : "Bring Tower crystals and I'll cut weapon gems.";

  return [
    {
      choices: [
        {
          actionTag: DIALOGUE_ACTION_OPEN_STATION,
          id: "open-gems",
          label: "Craft gems",
        },
        {
          id: "ask-sockets",
          label: "How do gems work?",
          nextNodeId: "about-sockets",
        },
        {
          id: "ask-lyra-lore",
          label: "What are these crystals?",
          nextNodeId: "lyra-lore",
        },
        {
          close: true,
          id: "farewell",
          label: "Leave",
        },
      ],
      id: "greeting",
      speaker: "Lyra",
      text: greetingText,
    },
    {
      choices: [
        {
          actionTag: DIALOGUE_ACTION_OPEN_STATION,
          id: "open-gems-from-sockets",
          label: "Craft gems",
        },
        {
          id: "back-from-sockets",
          label: "Back",
          nextNodeId: "greeting",
        },
      ],
      id: "about-sockets",
      speaker: "Lyra",
      text: "Each weapon holds 3 gems. Socket them at the Sanctum Armory.",
    },
    {
      choices: [
        {
          id: "back-from-lyra-lore",
          label: "Back",
          nextNodeId: "greeting",
        },
      ],
      id: "lyra-lore",
      speaker: "Lyra",
      text: "Hold one in the dark and listen — they don't shimmer, they answer. Like the Tower is a seam pinched between here and somewhere far wider.",
    },
  ];
}

/**
 * Builds Milo the Merchant's concise branching dialogue nodes.
 * @param treasureGoldValue - Combined gold value of treasures currently in Pack & Vault
 * @returns Ordered dialogue nodes starting at `"greeting"`
 */
export function buildMerchantDialogueNodes(
  treasureGoldValue: number,
): readonly NpcDialogueNode[] {
  const greetingText =
    treasureGoldValue > 0
      ? `Nice haul — ${treasureGoldValue}g in treasures.`
      : "Buying treasures, selling supplies.";

  return [
    {
      choices: [
        {
          actionTag: DIALOGUE_ACTION_OPEN_STATION,
          id: "open-market",
          label:
            treasureGoldValue > 0 ? `Trade (${treasureGoldValue}g)` : "Trade",
        },
        {
          id: "ask-trade",
          label: "How's trade work?",
          nextNodeId: "about-trade",
        },
        {
          id: "ask-milo-lore",
          label: "Ever find strange relics?",
          nextNodeId: "milo-lore",
        },
        {
          close: true,
          id: "farewell",
          label: "Leave",
        },
      ],
      id: "greeting",
      speaker: "Milo",
      text: greetingText,
    },
    {
      choices: [
        {
          actionTag: DIALOGUE_ACTION_OPEN_STATION,
          id: "open-market-from-trade",
          label: "Trade",
        },
        {
          id: "back-from-trade",
          label: "Back",
          nextNodeId: "greeting",
        },
      ],
      id: "about-trade",
      speaker: "Milo",
      text: "I buy from your Pack and Vault. Need materials? Check Buy.",
    },
    {
      choices: [
        {
          id: "back-from-milo-lore",
          label: "Back",
          nextNodeId: "greeting",
        },
      ],
      id: "milo-lore",
      speaker: "Milo",
      text: "Once bought a brass dial with twelve marks. The old climbers didn't just fight — they crossed straight through and never came back. Wish I knew how.",
    },
  ];
}
