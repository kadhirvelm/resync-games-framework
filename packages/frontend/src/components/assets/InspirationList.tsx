"use client";

import type { ListStaticImagesResponse } from "@resync-game-framework/api";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Dialog, Flex } from "@/lib/radix";
import styles from "./Assets.module.scss";
import {
  ASSET_GAME_TAGS_BY_ID,
  type AssetGameId,
  type AssetGameTag,
  isInspirationStaticImage,
  staticImageGameTags,
} from "./assetGameTags";
import { CopyableError } from "./CopyableError";
import { GameFilterBar } from "./GameFilterBar";
import { GameTagList } from "./GameTagList";
import viewerStyles from "./InspirationList.module.scss";
import { type PendingJob, PendingJobCard } from "./PendingJobCard";

interface InspirationListProps {
  error: string | null;
  isLoading: boolean;
  /** When set, restricts the list strictly to this game and hides the cross-game filter bar. */
  lockedGameId?: AssetGameId;
  onDismissJob: (id: string) => void;
  onStopJob: (id: string) => void;
  pendingJobs: PendingJob[];
  result: ListStaticImagesResponse | null;
}

/**
 * Displays rough drawing-inspiration images in a grid with a flip-through
 * preview dialog (buttons, thumbnail strip, and Left/Right arrow keys).
 * @param props - List response, loading state, and job actions
 * @returns Inspiration gallery and lightbox viewer
 */
export function InspirationList({
  error,
  isLoading,
  lockedGameId,
  onDismissJob,
  onStopJob,
  pendingJobs,
  result,
}: InspirationListProps) {
  const images = useMemo(
    () => (result?.staticImages ?? []).filter(isInspirationStaticImage),
    [result?.staticImages],
  );
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [gameFilter, setGameFilter] = useState<AssetGameId | "all">("all");
  const activeFilter: AssetGameId | "all" = lockedGameId ?? gameFilter;
  const lockedGameLabel =
    lockedGameId === undefined
      ? null
      : ASSET_GAME_TAGS_BY_ID[lockedGameId].label;

  const taggedImages = useMemo(
    () =>
      images.map((image) => ({
        image,
        tags: staticImageGameTags(image),
      })),
    [images],
  );

  const availableTags = useMemo(() => {
    const seen = new Map<AssetGameId, AssetGameTag>();
    for (const entry of taggedImages) {
      for (const tag of entry.tags) {
        seen.set(tag.id, tag);
      }
    }
    return [...seen.values()];
  }, [taggedImages]);

  const filteredImages = useMemo(
    () =>
      activeFilter === "all"
        ? taggedImages
        : taggedImages.filter((entry) =>
            entry.tags.some((tag) => tag.id === activeFilter),
          ),
    [activeFilter, taggedImages],
  );

  const selectedIndex =
    selectedId === null
      ? -1
      : filteredImages.findIndex((entry) => entry.image.id === selectedId);
  const selected =
    selectedIndex >= 0 ? (filteredImages[selectedIndex]?.image ?? null) : null;

  const stepSelection = useCallback(
    (delta: number) => {
      if (filteredImages.length <= 1 || selectedIndex < 0) return;
      const nextIndex =
        (selectedIndex + delta + filteredImages.length) % filteredImages.length;
      const nextImage = filteredImages[nextIndex]?.image;
      if (nextImage) setSelectedId(nextImage.id);
    },
    [filteredImages, selectedIndex],
  );

  useEffect(() => {
    if (selected === null || filteredImages.length <= 1) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "ArrowLeft") {
        event.preventDefault();
        stepSelection(-1);
      } else if (event.key === "ArrowRight") {
        event.preventDefault();
        stepSelection(1);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [filteredImages.length, selected, stepSelection]);

  const hasContent = pendingJobs.length > 0 || filteredImages.length > 0;
  const canFlip = filteredImages.length > 1;
  const totalCount =
    lockedGameId !== undefined ? filteredImages.length : images.length;
  let countLabel = String(images.length);
  if (lockedGameId !== undefined) {
    countLabel = String(filteredImages.length);
  } else if (gameFilter !== "all") {
    countLabel = `${filteredImages.length}/${images.length}`;
  }

  return (
    <Flex direction="column" gap="3" width="100%">
      <Flex className={styles.sectionHeader}>
        <span className={styles.sectionTitle}>Sketches & References</span>
        {totalCount > 0 && (
          <span className={styles.assetCount}>{countLabel}</span>
        )}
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
          <span className={styles.loadingText}>Loading inspiration…</span>
        </Flex>
      )}
      {error != null && <CopyableError message={error} />}
      {!isLoading && !hasContent && result != null && (
        <Flex className={styles.emptyState}>
          <span>
            {lockedGameLabel === null
              ? "No inspiration images yet"
              : `No inspiration images for ${lockedGameLabel} yet`}
          </span>
          <span className={styles.emptyStateHint}>
            Add rough concept sketches or references to compare side-by-side
            before drawing final assets.
          </span>
        </Flex>
      )}

      {hasContent && (
        <div className={styles.staticImageGrid}>
          {pendingJobs.map((job) => (
            <PendingJobCard
              job={job}
              key={job.id}
              onDismiss={() => onDismissJob(job.id)}
              onStop={() => onStopJob(job.id)}
            />
          ))}
          {filteredImages.map(({ image, tags }) => (
            <button
              className={styles.staticImageCard}
              key={image.id}
              onClick={() => setSelectedId(image.id)}
              type="button"
            >
              {/* biome-ignore lint/performance/noImgElement: generated backend asset */}
              <img
                alt={image.title}
                className={styles.staticImagePreview}
                src={image.imageUrl}
              />
              <span className={styles.staticImageHeader}>
                <span className={styles.staticImageTitle}>{image.title}</span>
                <span className={styles.staticImageRatio}>
                  {image.aspectRatio}
                </span>
              </span>
              {lockedGameId === undefined && (
                <GameTagList fallbackLabel="General" tags={tags} />
              )}
              <span className={styles.staticImageDescription}>
                {image.description}
              </span>
            </button>
          ))}
        </div>
      )}

      <Dialog
        content={
          selected == null ? null : (
            <div className={viewerStyles.viewer}>
              <div className={viewerStyles.stage}>
                {canFlip && (
                  <button
                    aria-label="Previous image"
                    className={`${viewerStyles.navButton} ${viewerStyles.navPrev}`}
                    onClick={() => stepSelection(-1)}
                    type="button"
                  >
                    <ChevronLeft aria-hidden="true" size={20} />
                  </button>
                )}
                {/* biome-ignore lint/performance/noImgElement: generated backend asset */}
                <img
                  alt={selected.title}
                  className={viewerStyles.stageImage}
                  src={selected.imageUrl}
                />
                {canFlip && (
                  <button
                    aria-label="Next image"
                    className={`${viewerStyles.navButton} ${viewerStyles.navNext}`}
                    onClick={() => stepSelection(1)}
                    type="button"
                  >
                    <ChevronRight aria-hidden="true" size={20} />
                  </button>
                )}
              </div>

              <div className={viewerStyles.toolbar}>
                <span className={viewerStyles.counter}>
                  {selectedIndex + 1} / {filteredImages.length}
                </span>
                {canFlip && (
                  <span className={viewerStyles.hint}>
                    Use ← / → keys or click thumbnails to flip
                  </span>
                )}
              </div>

              {canFlip && (
                <div className={viewerStyles.filmstrip}>
                  {filteredImages.map(({ image }) => {
                    const isActive = image.id === selected.id;
                    return (
                      <button
                        aria-label={`View ${image.title}`}
                        className={`${viewerStyles.thumbButton} ${
                          isActive
                            ? viewerStyles.thumbButtonActive
                            : viewerStyles.thumbButtonInactive
                        }`}
                        key={image.id}
                        onClick={() => setSelectedId(image.id)}
                        type="button"
                      >
                        {/* biome-ignore lint/performance/noImgElement: generated backend asset */}
                        <img
                          alt=""
                          className={viewerStyles.thumbImage}
                          src={image.imageUrl}
                        />
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )
        }
        description={selected?.description}
        isOpen={selected != null}
        onToggleOpen={(open) => {
          if (!open) setSelectedId(null);
        }}
        title={selected?.title ?? "Inspiration"}
        width="min(96vw, 880px)"
      />
    </Flex>
  );
}
