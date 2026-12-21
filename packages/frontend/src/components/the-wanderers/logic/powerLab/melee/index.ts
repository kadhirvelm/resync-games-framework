import type { MeleeLaneExtension } from "../types";
import {
  buildMeleeBehaviorFromNode,
  MELEE_BEHAVIOR_DESCRIPTORS,
} from "./descriptors";
import {
  MELEE_SAMPLE_ECHO_CYCLONE_RECIPE,
  MELEE_SAMPLE_PRECISION_STRIKE_RECIPE,
  MELEE_SAMPLE_RECIPES,
  MELEE_SAMPLE_SKYBREAKER_RECIPE,
  MELEE_SAMPLE_TEMPEST_THROW_RECIPE,
} from "./recipes";
import {
  cancelMeleeChannel,
  createInitialExtendedMeleeRuntime,
  type ExtendedMeleeCastInput,
  type ExtendedMeleeCastResult,
  type ExtendedMeleeRuntimeState,
  executeExtendedMeleeStrike,
  startMeleeChannel,
  stepExtendedMeleeRuntime,
  stepMeleeChannel,
} from "./runtime";

/**
 * Frozen Wave B2 extension seam providing all 14 verified `melee-behavior:*`
 * `PowerNodeDescriptor`s for coordinator registration.
 */
export const MELEE_LANE_EXTENSION: MeleeLaneExtension = {
  descriptors: MELEE_BEHAVIOR_DESCRIPTORS,
};

export {
  buildMeleeBehaviorFromNode,
  cancelMeleeChannel,
  createInitialExtendedMeleeRuntime,
  type ExtendedMeleeCastInput,
  type ExtendedMeleeCastResult,
  type ExtendedMeleeRuntimeState,
  executeExtendedMeleeStrike,
  MELEE_BEHAVIOR_DESCRIPTORS,
  MELEE_SAMPLE_ECHO_CYCLONE_RECIPE,
  MELEE_SAMPLE_PRECISION_STRIKE_RECIPE,
  MELEE_SAMPLE_RECIPES,
  MELEE_SAMPLE_SKYBREAKER_RECIPE,
  MELEE_SAMPLE_TEMPEST_THROW_RECIPE,
  startMeleeChannel,
  stepExtendedMeleeRuntime,
  stepMeleeChannel,
};
