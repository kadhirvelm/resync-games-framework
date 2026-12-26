import { describe, expect, test } from "bun:test";
import { BadRequestException, NotFoundException } from "@nestjs/common";
import type {
  AgentAssetGenerationStatus,
  AssetGenerationPayload,
  AudioGenerationPayload,
  CharacterAnimationGeneratePayload,
  CutoutCleanupGeneratePayload,
  FrameInbetweenGeneratePayload,
  ImageVariationGeneratePayload,
  NpcCharacterGeneratePayload,
  WeaponAttackGeneratePayload,
} from "@resync-game-framework/api";
import { AgentAssetGenerationService } from "../agentAssetGeneration.service";

const GENERATION_ID = "4f1c0b2e-6a7d-4c8e-9f10-123456789abc";

/**
 * Builds the service with small spies for each dispatch target.
 * @param status - Optional queue status returned by the polling stub
 * @returns Service under test and its captured dispatch call
 */
function createHarness(status?: AgentAssetGenerationStatus) {
  const calls: { kind?: string; payload?: unknown; target?: string } = {};
  const queue = {
    getStatus: async () => status,
  };
  const promptService = (target: string) => ({
    enqueue: async (payload: AssetGenerationPayload) => {
      calls.payload = payload;
      calls.target = target;
    },
  });
  const audio = {
    enqueue: async (payload: AudioGenerationPayload) => {
      calls.payload = payload;
      calls.target = "audio";
    },
  };
  const characterAnimation = {
    enqueue: async (payload: CharacterAnimationGeneratePayload) => {
      calls.payload = payload;
      calls.target = "character-animation";
    },
  };
  const cutoutCleanup = {
    enqueue: async (payload: CutoutCleanupGeneratePayload) => {
      calls.payload = payload;
      calls.target = "cutout-cleanup";
    },
  };
  const frameInbetween = {
    enqueue: async (payload: FrameInbetweenGeneratePayload) => {
      calls.payload = payload;
      calls.target = "frame-inbetween";
    },
  };
  const imageVariation = {
    enqueue: async (payload: ImageVariationGeneratePayload) => {
      calls.payload = payload;
      calls.target = "image-variation";
    },
  };
  const npcCharacter = {
    enqueue: async (payload: NpcCharacterGeneratePayload) => {
      calls.payload = payload;
      calls.target = "npc-character";
    },
  };
  const weaponAttack = {
    enqueue: async (payload: WeaponAttackGeneratePayload) => {
      calls.payload = payload;
      calls.target = "weapon-attack";
    },
  };
  const threeD = {
    start: async (payload: Record<string, unknown>) => {
      calls.kind = String(payload.kind);
      calls.payload = payload;
      calls.target = "three-d";
    },
  };
  return {
    calls,
    service: new AgentAssetGenerationService(
      queue as never,
      audio as never,
      promptService("battle-background") as never,
      promptService("card-character") as never,
      characterAnimation as never,
      cutoutCleanup as never,
      promptService("enemy") as never,
      frameInbetween as never,
      imageVariation as never,
      npcCharacter as never,
      promptService("playable-card") as never,
      promptService("sprite-sheet") as never,
      promptService("static-image") as never,
      threeD as never,
      weaponAttack as never,
    ),
  };
}

describe("AgentAssetGenerationService", () => {
  test("returns a self-describing catalog covering every agent asset class", () => {
    const { service } = createHarness();
    const catalog = service.catalog();

    expect(catalog.enqueueEndpoint).toBe("/agent/assets/generations");
    expect(catalog.statusEndpointTemplate).toBe(
      "/agent/assets/generations/:jobId",
    );
    expect(catalog.assetClasses.length).toBe(16);
    expect(
      catalog.assetClasses.find(
        (entry) => entry.assetClass === "cutout-cleanup",
      )?.requiredFields,
    ).toEqual(["sourceImageDataUrl"]);
    expect(
      catalog.assetClasses.find(
        (entry) => entry.assetClass === "frame-inbetween",
      )?.requiredFields,
    ).toEqual(["startFrameDataUrl", "endFrameDataUrl", "prompt"]);
    expect(
      catalog.assetClasses.find(
        (entry) => entry.assetClass === "image-variation",
      )?.requiredFields,
    ).toEqual(["exampleImageDataUrls"]);
    expect(
      catalog.assetClasses.find((entry) => entry.assetClass === "playable-card")
        ?.requiresProductNow,
    ).toBe(true);
  });

  test("creates an id and queues prompt-only assets without waiting", async () => {
    const { calls, service } = createHarness();

    const accepted = await service.enqueue({
      assetClass: "static-image",
      prompt: "A seamless moonlit stone texture",
    });

    expect(calls.target).toBe("static-image");
    expect(calls.payload).toEqual({
      generationId: accepted.jobId,
      prompt: "A seamless moonlit stone texture",
    });
    expect(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(
        accepted.jobId,
      ),
    ).toBe(true);
    expect(accepted.statusUrl).toBe(
      `/agent/assets/generations/${accepted.jobId}`,
    );
  });

  test("preserves audio options and a caller-supplied id", async () => {
    const { calls, service } = createHarness();

    const accepted = await service.enqueue({
      assetClass: "audio",
      cue: "battle",
      generationId: GENERATION_ID,
      loop: true,
      prompt: "Driving ritual drums",
      role: "music",
      useLore: false,
    });

    expect(accepted.jobId).toBe(GENERATION_ID);
    expect(calls.target).toBe("audio");
    expect(calls.payload).toEqual({
      cue: "battle",
      generationId: GENERATION_ID,
      loop: true,
      prompt: "Driving ritual drums",
      role: "music",
      useLore: false,
    });
  });

  test("maps each 3D asset class to the workshop kind", async () => {
    const { calls, service } = createHarness();

    await service.enqueue({
      assetClass: "three-d-character",
      generationId: GENERATION_ID,
      prompt: "A low-poly stone guardian",
      provider: "design",
      useLore: false,
    });

    expect(calls.target).toBe("three-d");
    expect(calls.kind).toBe("character");
  });

  test("rejects unsupported classes and expired job ids", async () => {
    const { service } = createHarness();

    expect(
      service.enqueue({
        assetClass: "video",
        prompt: "Not supported",
      } as never),
    ).rejects.toThrow(BadRequestException);
    expect(service.status(GENERATION_ID)).rejects.toThrow(NotFoundException);
  });

  test("dispatches frame-inbetween payloads and preserves options", async () => {
    const { calls, service } = createHarness();
    const startFrameDataUrl = "data:image/png;base64,AAAA";
    const endFrameDataUrl = "data:image/png;base64,BBBB";

    const accepted = await service.enqueue({
      assetClass: "frame-inbetween",
      endFrameDataUrl,
      fps: 12,
      generationId: GENERATION_ID,
      inbetweenCount: 4,
      loop: true,
      prompt: "Smooth sword swing from guard to follow-through",
      provider: "gemini",
      startFrameDataUrl,
    });

    expect(accepted.jobId).toBe(GENERATION_ID);
    expect(calls.target).toBe("frame-inbetween");
    expect(calls.payload).toEqual({
      endFrameDataUrl,
      fps: 12,
      generationId: GENERATION_ID,
      inbetweenCount: 4,
      loop: true,
      prompt: "Smooth sword swing from guard to follow-through",
      provider: "gemini",
      startFrameDataUrl,
    });
  });

  test("dispatches character-animation payloads with optional notes", async () => {
    const { calls, service } = createHarness();
    const accepted = await service.enqueue({
      assetClass: "character-animation",
      sourceImageDataUrl: "data:image/png;base64,iVBORw0KGgo=",
      title: "Egg Hero",
    });

    expect(accepted.assetClass).toBe("character-animation");
    expect(calls.target).toBe("character-animation");
    expect(calls.payload).toEqual({
      generationId: accepted.jobId,
      sourceImageDataUrl: "data:image/png;base64,iVBORw0KGgo=",
      title: "Egg Hero",
    });
  });

  test("dispatches npc-character payloads with optional notes", async () => {
    const { calls, service } = createHarness();
    const accepted = await service.enqueue({
      assetClass: "npc-character",
      prompt: "Cozy herbalist wearing a mossy apron",
      sourceImageDataUrl: "data:image/png;base64,iVBORw0KGgo=",
      title: "Elder Fern",
    });

    expect(accepted.assetClass).toBe("npc-character");
    expect(calls.target).toBe("npc-character");
    expect(calls.payload).toEqual({
      generationId: accepted.jobId,
      prompt: "Cozy herbalist wearing a mossy apron",
      sourceImageDataUrl: "data:image/png;base64,iVBORw0KGgo=",
      title: "Elder Fern",
    });
  });

  test("dispatches image-variation payloads with optional prompt", async () => {
    const { calls, service } = createHarness();
    const exampleImageDataUrls = [
      "data:image/png;base64,AAAA",
      "data:image/png;base64,BBBB",
    ];

    const accepted = await service.enqueue({
      aspectRatio: "1:1",
      assetClass: "image-variation",
      backgroundMode: "transparent",
      exampleImageDataUrls,
      generationId: GENERATION_ID,
      provider: "gemini",
      variationCount: 6,
    });

    expect(accepted.jobId).toBe(GENERATION_ID);
    expect(calls.target).toBe("image-variation");
    expect(calls.payload).toEqual({
      aspectRatio: "1:1",
      backgroundMode: "transparent",
      exampleImageDataUrls,
      generationId: GENERATION_ID,
      provider: "gemini",
      variationCount: 6,
    });
  });

  test("rejects malformed prompt, frame-inbetween, and audio option fields", async () => {
    const { service } = createHarness();

    expect(
      service.enqueue({
        assetClass: "static-image",
        prompt: 42,
      } as never),
    ).rejects.toThrow("Generation prompt must be a string");
    expect(
      service.enqueue({
        assetClass: "audio",
        cue: "opening",
        prompt: "A short sting",
      } as never),
    ).rejects.toThrow("Audio cue must be one of");
    expect(
      service.enqueue({
        assetClass: "frame-inbetween",
        endFrameDataUrl: "data:image/png;base64,BBBB",
        loop: "yes",
        prompt: "A smooth jump",
        startFrameDataUrl: "data:image/png;base64,AAAA",
      } as never),
    ).rejects.toThrow("Frame in-between loop must be a boolean");
  });
});
