"use client";

import type { ListAudioResponse } from "@resync-game-framework/api";
import { AudioLines } from "lucide-react";
import { useMemo, useState } from "react";
import { Flex } from "@/lib/radix";
import styles from "../Assets.module.scss";
import {
  ASSET_GAME_TAGS_BY_ID,
  type AssetGameId,
  type AssetGameTag,
  audioGameTags,
  ensureGamePromptTag,
} from "../assetGameTags";
import { CopyableError } from "../CopyableError";
import { GameFilterBar } from "../GameFilterBar";
import { GameTagList } from "../GameTagList";
import { type PendingJob, PendingJobCard } from "../PendingJobCard";
import type { AssetClassDefinition } from "./assetClassDefinition";
import { createAssetClassGallery } from "./createAssetClassGallery";

type AudioClip = ListAudioResponse["clips"][number];

/**
 * Displays pending and stored audio clips, with a player on each one.
 * @param props - Gallery request state and generation jobs
 */
function AudioList({
  error,
  isLoading,
  lockedGameId,
  onDismissJob,
  onStopJob,
  pendingJobs,
  result,
}: {
  error: string | null;
  isLoading: boolean;
  /** When set, restricts the list strictly to this game and hides the cross-game filter bar. */
  lockedGameId?: AssetGameId;
  onDismissJob: (id: string) => void;
  onStopJob: (id: string) => void;
  pendingJobs: PendingJob[];
  result: ListAudioResponse | null;
}) {
  const clips = result?.clips ?? [];
  const [gameFilter, setGameFilter] = useState<AssetGameId | "all">("all");
  const activeFilter: AssetGameId | "all" = lockedGameId ?? gameFilter;
  const lockedGameLabel =
    lockedGameId === undefined
      ? null
      : ASSET_GAME_TAGS_BY_ID[lockedGameId].label;

  const taggedClips = useMemo(
    () =>
      clips.map((clip) => ({
        clip,
        tags: audioGameTags(clip),
      })),
    [clips],
  );

  const availableTags = useMemo(() => {
    const seen = new Map<AssetGameId, AssetGameTag>();
    for (const entry of taggedClips) {
      for (const tag of entry.tags) {
        seen.set(tag.id, tag);
      }
    }
    return [...seen.values()];
  }, [taggedClips]);

  const filteredClips = useMemo(
    () =>
      activeFilter === "all"
        ? taggedClips
        : taggedClips.filter((entry) =>
            entry.tags.some((tag) => tag.id === activeFilter),
          ),
    [activeFilter, taggedClips],
  );

  let countLabel = String(clips.length);
  if (lockedGameId !== undefined) {
    countLabel = String(filteredClips.length);
  } else if (gameFilter !== "all") {
    countLabel = `${filteredClips.length}/${clips.length}`;
  }

  return (
    <Flex direction="column" gap="3" width="100%">
      <Flex className={styles.sectionHeader}>
        <span className={styles.sectionTitle}>Library</span>
        {(lockedGameId !== undefined ? filteredClips.length : clips.length) >
          0 && <span className={styles.assetCount}>{countLabel}</span>}
      </Flex>
      {lockedGameId === undefined && (
        <GameFilterBar
          activeGameId={gameFilter}
          availableTags={availableTags}
          onChange={setGameFilter}
        />
      )}
      {isLoading && (
        <Flex align="center" gap="2">
          <div className={styles.loadingSpinner} />
          <span className={styles.loadingText}>Loading audio…</span>
        </Flex>
      )}
      {error != null && <CopyableError message={error} />}
      {!isLoading &&
        pendingJobs.length === 0 &&
        result != null &&
        filteredClips.length === 0 && (
          <Flex className={styles.emptyState}>
            <span>
              {lockedGameLabel === null
                ? "No audio yet"
                : `No audio for ${lockedGameLabel} yet`}
            </span>
            <span className={styles.emptyStateHint}>
              Describe a room tone, an attack, a stinger, or an instrumental
              bed.
            </span>
          </Flex>
        )}
      {(pendingJobs.length > 0 || filteredClips.length > 0) && (
        <div className={styles.backgroundGrid}>
          {pendingJobs.map((job) => (
            <PendingJobCard
              job={job}
              key={job.id}
              onDismiss={() => onDismissJob(job.id)}
              onStop={() => onStopJob(job.id)}
            />
          ))}
          {filteredClips.map(({ clip, tags }) => (
            <AudioCard
              clip={clip}
              key={clip.id}
              showTags={lockedGameId === undefined}
              tags={tags}
            />
          ))}
        </div>
      )}
    </Flex>
  );
}

/**
 * One stored clip and the words that produced it.
 * @param props.clip - Stored audio asset
 * @param props.showTags - Whether to display game badges on the card
 * @param props.tags - Games using this clip
 */
function AudioCard({
  clip,
  showTags,
  tags,
}: {
  clip: AudioClip;
  showTags: boolean;
  tags: readonly AssetGameTag[];
}) {
  return (
    <article className={styles.backgroundCard}>
      <span className={styles.backgroundTitle}>{clip.title}</span>
      <span className={styles.backgroundDescription}>
        {clip.role} · {clip.cue}
      </span>
      {showTags && <GameTagList fallbackLabel="General" tags={tags} />}
      {/* biome-ignore lint/a11y/useMediaCaption: generated game audio has no speech track */}
      <audio
        className={styles.promptSlotAudio}
        controls={true}
        preload="none"
        src={clip.audioUrl}
      />
    </article>
  );
}

/**
 * Builds an Audio workshop tab, either for one specific game (displaying and
 * tagging only that game's clips) or as the shared cross-game audio library.
 * @param gameId - Optional game scope; omit for the shared all-games library
 * @returns An {@link AssetClassDefinition} for the workshop registry
 */
export function createAudioAssetClass(
  gameId?: AssetGameId,
): AssetClassDefinition {
  const gameLabel =
    gameId === undefined ? null : ASSET_GAME_TAGS_BY_ID[gameId].label;

  const Gallery = createAssetClassGallery({
    list: (callers) => callers.audio.list(),
    render: ({
      error,
      isLoading,
      onDismissJob,
      onStopJob,
      pendingJobs,
      result,
    }) => (
      <AudioList
        error={error}
        isLoading={isLoading}
        lockedGameId={gameId}
        onDismissJob={onDismissJob}
        onStopJob={onStopJob}
        pendingJobs={pendingJobs}
        result={result}
      />
    ),
  });

  return {
    cancel: (callers, generationId) => callers.audio.cancel({ generationId }),
    category: "Sound",
    dialogDescription:
      gameLabel === null
        ? "Describe a sound. We'll render one clip: a short effect, a looping room tone, or an instrumental bed."
        : `Sound effects, ambience, and music for ${gameLabel}. New clips generated here are automatically tagged for ${gameLabel}.`,
    dialogTitle:
      gameLabel === null ? "Generate audio" : `Generate ${gameLabel} audio`,
    form: {
      hint: "Needs ELEVENLABS_API_KEY on the backend. Name the gesture, the space, and whether it loops. Interface clicks stay synthesized.",
      placeholder:
        "e.g. a one-shot iron bell struck underwater, no music and no voice",
      promptLabel: "Describe the sound",
      submitLabel: "Generate audio",
    },
    Gallery,
    gameId: gameId ?? "shared",
    generate: (callers, prompt, generationId) =>
      callers.audio.generate({
        generationId,
        prompt:
          gameId === undefined ? prompt : ensureGamePromptTag(prompt, gameId),
      }),
    generateButtonLabel: "+ Generate audio",
    Icon: AudioLines,
    id: gameId === undefined ? "audio" : `${gameId}:audio`,
    medium: "both",
    refreshClassIds: gameId === undefined ? undefined : ["audio"],
    subtitle: "effects, ambience, and music",
    tabLabel: "Audio",
  };
}

export const AUDIO_ASSET_CLASS: AssetClassDefinition = createAudioAssetClass();
