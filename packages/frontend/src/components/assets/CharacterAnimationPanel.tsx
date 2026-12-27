"use client";

import {
  CHARACTER_ANIMATION_PROVIDERS,
  type CharacterAnimationAsset,
  type CharacterAnimationClip,
  type CharacterAnimationClipKey,
  type CharacterAnimationProvider,
  isServiceError,
  type ListCharacterAnimationsResponse,
} from "@resync-game-framework/api";
import { ChevronDown, ChevronUp, Pause, Play, Upload, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button, Dialog, Flex } from "@/lib/radix";
import { useClientServiceCallers } from "@/services/clientServiceCallers";
import sharedStyles from "./Assets.module.scss";
import styles from "./CharacterAnimationPanel.module.scss";
import { CharacterEvolutionFlowGraph } from "./CharacterEvolutionFlowGraph";
import { CopyableError } from "./CopyableError";
import {
  type AnimationBranchElement,
  buildCharacterAnimationTree,
  getAnimationLevelBadge,
  getEvolutionGemUrl,
  getShortAnimationName,
} from "./characterAnimationTree";

interface CharacterAnimationPanelProps {
  error: string | null;
  isLoading: boolean;
  result: ListCharacterAnimationsResponse | null;
}

type BranchFilter = "all" | AnimationBranchElement;

const FILTER_OPTIONS: ReadonlyArray<{ id: BranchFilter; label: string }> = [
  { id: "all", label: "All paths" },
  { id: "fire", label: "Fire" },
  { id: "frost", label: "Frost" },
  { id: "earth", label: "Earth" },
];

/**
 * Static portrait card for a node inside the branching evolution tree or fallback library.
 * Keeping library cards static makes comparing all 40+ characters fast and calm;
 * clicking any card opens the live animated player dialog.
 */
function CharacterNodeCard({
  accent,
  asset,
  onSelect,
  variant = "leaf",
}: {
  accent?: AnimationBranchElement | "base";
  asset: CharacterAnimationAsset;
  onSelect: (asset: CharacterAnimationAsset) => void;
  variant?: "leaf" | "root" | "tier1" | "tier2";
}) {
  const shortName = getShortAnimationName(asset.title);
  const levelBadge = getAnimationLevelBadge(asset.title);
  const gemUrl = getEvolutionGemUrl(asset.id);

  return (
    <button
      className={styles.nodeCard}
      data-accent={accent ?? "base"}
      data-variant={variant}
      onClick={() => onSelect(asset)}
      title={`${asset.title} — click to preview animations`}
      type="button"
    >
      <div className={styles.nodeStage}>
        {/* biome-ignore lint/performance/noImgElement: static transparent portrait */}
        <img
          alt={asset.title}
          className={styles.nodePortrait}
          loading="lazy"
          src={asset.portraitUrl}
        />
        {gemUrl ? (
          // biome-ignore lint/performance/noImgElement: static evolution gem orb
          <img
            alt={`${shortName} evolution gem`}
            className={styles.nodeGemBadge}
            loading="lazy"
            src={gemUrl}
          />
        ) : null}
        {levelBadge ? (
          <span className={styles.nodeLevelBadge}>{levelBadge}</span>
        ) : null}
      </div>
      <div className={styles.nodeMeta}>
        <span className={styles.nodeTitle}>{shortName}</span>
        <span className={styles.nodeSub}>
          {asset.clips.length} clips · {asset.poses.length} poses
        </span>
      </div>
    </button>
  );
}

/**
 * Workshop panel displaying stored character animations as a clear static-portrait
 * branching evolution tree (`Base Lv.1 -> Fire/Frost/Earth Lv.10 -> Lv.20 -> Lv.30`),
 * with a collapsible upload composer and a full animated clip preview dialog.
 * @param props - List loading state and stored character animation packages
 */
export function CharacterAnimationPanel({
  error,
  isLoading,
  result,
}: CharacterAnimationPanelProps) {
  const { clientServiceCallers } = useClientServiceCallers();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [sourceDataUrl, setSourceDataUrl] = useState<string | null>(null);
  const [sourceLabel, setSourceLabel] = useState("");
  const [title, setTitle] = useState("");
  const [notes, setNotes] = useState("");
  const [provider, setProvider] =
    useState<CharacterAnimationProvider>("gemini");
  const [submitting, setSubmitting] = useState(false);
  const [activeGenerationId, setActiveGenerationId] = useState<string | null>(
    null,
  );
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [sessionAssets, setSessionAssets] = useState<CharacterAnimationAsset[]>(
    [],
  );
  const [selected, setSelected] = useState<CharacterAnimationAsset | null>(
    null,
  );
  const [activeClipKey, setActiveClipKey] =
    useState<CharacterAnimationClipKey>("walk");
  const [isPlaying, setIsPlaying] = useState(true);
  const [scrubIndex, setScrubIndex] = useState(0);
  const [backdrop, setBackdrop] = useState<"checker" | "meadow">("meadow");
  const [branchFilter, setBranchFilter] = useState<BranchFilter>("all");
  const [composerOpen, setComposerOpen] = useState(false);

  const storedAssets = result?.characterAnimations ?? [];
  const allAssets = useMemo(
    () => mergeUniqueAssets(sessionAssets, storedAssets),
    [sessionAssets, storedAssets],
  );
  const tree = useMemo(
    () => buildCharacterAnimationTree(allAssets),
    [allAssets],
  );
  const visibleBranches = useMemo(
    () =>
      branchFilter === "all"
        ? tree.branches
        : tree.branches.filter((branch) => branch.element === branchFilter),
    [branchFilter, tree.branches],
  );
  const showComposer =
    composerOpen || submitting || (!isLoading && allAssets.length === 0);

  const handleOpenAsset = useCallback((asset: CharacterAnimationAsset) => {
    setSelected(asset);
    setActiveClipKey("walk");
    setScrubIndex(0);
    setIsPlaying(true);
  }, []);

  const handlePickFile = async (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    const dataUrl = await readFileAsDataUrl(file);
    setSourceDataUrl(dataUrl);
    setSourceLabel(file.name);
    if (title.trim() === "") {
      setTitle(file.name.replace(/\.[^.]+$/, ""));
    }
    setSubmitError(null);
  };

  const handleGenerate = async () => {
    if (!sourceDataUrl) {
      setSubmitError("Upload a character drawing (PNG, JPEG, or WebP) first.");
      return;
    }
    const generationId = crypto.randomUUID();
    setSubmitting(true);
    setActiveGenerationId(generationId);
    setSubmitError(null);
    try {
      const response = await clientServiceCallers.characterAnimation.generate({
        generationId,
        prompt: notes.trim() === "" ? undefined : notes.trim(),
        provider,
        sourceImageDataUrl: sourceDataUrl,
        title: title.trim() === "" ? undefined : title.trim(),
      });
      if (isServiceError(response)) {
        setSubmitError(response.message);
        return;
      }
      setSessionAssets((previous) => [response, ...previous]);
      handleOpenAsset(response);
    } finally {
      setSubmitting(false);
      setActiveGenerationId(null);
    }
  };

  const handleCancel = async () => {
    if (!activeGenerationId) return;
    await clientServiceCallers.characterAnimation.cancel({
      generationId: activeGenerationId,
    });
  };

  const selectedClip =
    selected?.clips.find((clip) => clip.clipKey === activeClipKey) ??
    selected?.clips[0] ??
    null;
  const selectedGemUrl = selected ? getEvolutionGemUrl(selected.id) : null;

  return (
    <div className={styles.panel}>
      <div className={styles.topToolbar}>
        <Flex align="center" gap="2" wrap="wrap">
          <span className={sharedStyles.sectionTitle}>Evolution Paths</span>
          {allAssets.length > 0 && (
            <span className={sharedStyles.assetCount}>{allAssets.length}</span>
          )}
          <div className={styles.filterPills}>
            {FILTER_OPTIONS.map((option) => (
              <button
                aria-pressed={branchFilter === option.id}
                className={styles.filterPill}
                data-active={branchFilter === option.id}
                data-element={option.id}
                key={option.id}
                onClick={() => setBranchFilter(option.id)}
                type="button"
              >
                {option.label}
              </button>
            ))}
          </div>
        </Flex>

        <Flex align="center" gap="2">
          {allAssets.length > 0 && (
            <Button
              color="gray"
              onClick={() => setComposerOpen((prev) => !prev)}
              variant="outline"
            >
              {showComposer ? (
                <ChevronUp size={14} />
              ) : (
                <ChevronDown size={14} />
              )}
              {showComposer ? "Hide generator" : "+ Animate drawing"}
            </Button>
          )}
        </Flex>
      </div>

      {showComposer && (
        <section className={styles.composerCard}>
          <label className={styles.dropzone}>
            <input
              accept="image/png,image/jpeg,image/webp"
              className={styles.dropzoneInput}
              onChange={(event) => void handlePickFile(event.target.files)}
              ref={fileInputRef}
              type="file"
            />
            {sourceDataUrl ? (
              <>
                <button
                  aria-label="Remove drawing"
                  className={styles.clearPreviewBtn}
                  onClick={(event) => {
                    event.preventDefault();
                    setSourceDataUrl(null);
                    setSourceLabel("");
                  }}
                  type="button"
                >
                  <X size={14} />
                </button>
                {/* biome-ignore lint/performance/noImgElement: local upload preview */}
                <img
                  alt={sourceLabel || "Uploaded character"}
                  className={styles.dropzonePreview}
                  src={sourceDataUrl}
                />
                <span className={styles.dropzoneHint}>{sourceLabel}</span>
              </>
            ) : (
              <>
                <Upload aria-hidden="true" size={22} />
                <span className={styles.dropzoneLabel}>
                  Upload character drawing
                </span>
                <span className={styles.dropzoneHint}>
                  PNG, JPEG, or WebP (1024×1024 or 960×1088 recommended)
                </span>
              </>
            )}
          </label>

          <div className={styles.controls}>
            <label className={styles.fieldLabel}>
              <span>Character title (optional)</span>
              <input
                className={styles.textInput}
                disabled={submitting}
                onChange={(event) => setTitle(event.target.value)}
                placeholder="e.g. Fire Lv.10 · Ember Giant"
                type="text"
                value={title}
              />
            </label>

            <label className={styles.fieldLabel}>
              <span>Style / motion notes (optional)</span>
              <textarea
                className={styles.textArea}
                disabled={submitting}
                onChange={(event) => setNotes(event.target.value)}
                placeholder="e.g. Keep rough black charcoal crayon outline and soft blue edge shading, no mouth except hit recoil."
                value={notes}
              />
            </label>

            <div className={styles.actionRow}>
              <label className={styles.fieldLabel}>
                <span>Model</span>
                <select
                  className={styles.selectInput}
                  disabled={submitting}
                  onChange={(event) =>
                    setProvider(
                      event.target.value as CharacterAnimationProvider,
                    )
                  }
                  value={provider}
                >
                  {CHARACTER_ANIMATION_PROVIDERS.map((choice) => (
                    <option key={choice} value={choice}>
                      {choice === "gemini"
                        ? "Gemini (Nano Banana)"
                        : "OpenAI (GPT-Image)"}
                    </option>
                  ))}
                </select>
              </label>

              <div className={styles.submitCluster}>
                {submitting && (
                  <Button
                    color="gray"
                    onClick={() => void handleCancel()}
                    variant="outline"
                  >
                    Cancel
                  </Button>
                )}
                <Button
                  disabled={submitting || !sourceDataUrl}
                  onClick={() => void handleGenerate()}
                  variant="solid"
                >
                  {submitting
                    ? "Generating 7 poses & strips…"
                    : "Generate animated set"}
                </Button>
              </div>
            </div>

            {submitError !== null && <CopyableError message={submitError} />}
          </div>
        </section>
      )}

      {isLoading && (
        <Flex align="center" gap="2">
          <div className={sharedStyles.loadingSpinner} />
          <span className={sharedStyles.loadingText}>
            Loading character animations…
          </span>
        </Flex>
      )}
      {error !== null && <CopyableError message={error} />}

      {!isLoading && result !== null && allAssets.length === 0 && (
        <Flex className={sharedStyles.emptyState}>
          <span>No character animations yet</span>
          <span className={sharedStyles.emptyStateHint}>
            Upload a drawing above to generate portrait, idle, walk, dodge, and
            hit strips automatically.
          </span>
        </Flex>
      )}

      {tree.root || visibleBranches.length > 0 ? (
        <CharacterEvolutionFlowGraph
          branches={visibleBranches}
          filterKey={branchFilter}
          onSelect={handleOpenAsset}
          root={tree.root}
        />
      ) : null}

      {tree.standalone.length > 0 && (
        <>
          <Flex className={sharedStyles.sectionHeader}>
            <span className={sharedStyles.sectionTitle}>Other characters</span>
            <span className={sharedStyles.assetCount}>
              {tree.standalone.length}
            </span>
          </Flex>
          <div className={styles.libraryGrid}>
            {tree.standalone.map((asset) => (
              <CharacterNodeCard
                accent="base"
                asset={asset}
                key={asset.id}
                onSelect={handleOpenAsset}
                variant="leaf"
              />
            ))}
          </div>
        </>
      )}

      <Dialog
        content={
          selected === null || selectedClip === null ? null : (
            <div className={styles.dialogBody}>
              <div className={styles.clipTabs}>
                {selected.clips.map((clip) => (
                  <button
                    className={`${styles.clipTab} ${
                      clip.clipKey === selectedClip.clipKey
                        ? styles.clipTabActive
                        : ""
                    }`}
                    key={clip.clipKey}
                    onClick={() => {
                      setActiveClipKey(clip.clipKey);
                      setScrubIndex(0);
                      setIsPlaying(true);
                    }}
                    type="button"
                  >
                    {clip.clipKey} ({clip.frameCount}f)
                  </button>
                ))}
              </div>

              <div
                className={`${styles.playerStage} ${
                  backdrop === "meadow"
                    ? styles.stageMeadow
                    : styles.stageChecker
                }`}
              >
                <ClipPlayer
                  clip={selectedClip}
                  displayScale={0.9}
                  frameOverride={isPlaying ? undefined : scrubIndex}
                  key={`${selectedClip.clipKey}-${selectedClip.stripUrl}`}
                  onFrameChange={setScrubIndex}
                  playing={isPlaying}
                />
              </div>

              <div className={styles.playerControls}>
                <Flex align="center" gap="2">
                  <Button
                    color="gray"
                    onClick={() => setIsPlaying((prev) => !prev)}
                    variant="outline"
                  >
                    {isPlaying ? <Pause size={14} /> : <Play size={14} />}
                    {isPlaying ? "Pause" : "Play"}
                  </Button>
                  <Button
                    color="gray"
                    onClick={() =>
                      setBackdrop((prev) =>
                        prev === "meadow" ? "checker" : "meadow",
                      )
                    }
                    variant="outline"
                  >
                    Bg: {backdrop === "meadow" ? "Meadow" : "Checker"}
                  </Button>
                </Flex>

                <Flex align="center" gap="2">
                  <label className={styles.fieldLabel}>
                    <span>
                      Frame {scrubIndex + 1} / {selectedClip.frameCount}
                    </span>
                    <input
                      max={selectedClip.frameCount - 1}
                      min={0}
                      onChange={(event) => {
                        setIsPlaying(false);
                        setScrubIndex(Number(event.target.value));
                      }}
                      type="range"
                      value={scrubIndex}
                    />
                  </label>
                </Flex>
              </div>

              <div
                className={`${styles.stripPreview} ${
                  backdrop === "meadow"
                    ? styles.stageMeadow
                    : styles.stageChecker
                }`}
              >
                {/* biome-ignore lint/performance/noImgElement: generated sprite strip */}
                <img
                  alt={`${selected.title} ${selectedClip.clipKey} strip`}
                  className={styles.stripImage}
                  src={selectedClip.stripUrl}
                />
              </div>

              <div className={styles.poseGrid}>
                <div className={styles.poseCard}>
                  {/* biome-ignore lint/performance/noImgElement: source character drawing */}
                  <img
                    alt="Original drawing"
                    className={styles.poseImage}
                    src={selected.portraitUrl}
                  />
                  <span className={styles.poseLabel}>Original</span>
                </div>
                {selectedGemUrl ? (
                  <div className={styles.poseCard}>
                    {/* biome-ignore lint/performance/noImgElement: static evolution gem orb */}
                    <img
                      alt={`${getShortAnimationName(selected.title)} evolution gem`}
                      className={styles.poseImage}
                      src={selectedGemUrl}
                    />
                    <span className={styles.poseLabel}>Evolution gem</span>
                  </div>
                ) : null}
                {selected.poses.map((pose) => (
                  <div className={styles.poseCard} key={pose.key}>
                    {/* biome-ignore lint/performance/noImgElement: generated pose */}
                    <img
                      alt={pose.label}
                      className={styles.poseImage}
                      src={pose.url}
                    />
                    <span className={styles.poseLabel}>{pose.label}</span>
                  </div>
                ))}
              </div>
            </div>
          )
        }
        description={
          selected
            ? `${selected.clips.length} animated strips · ${selected.poses.length} key poses · ${selected.provider}`
            : undefined
        }
        isOpen={selected !== null}
        onToggleOpen={(open) => {
          if (!open) setSelected(null);
        }}
        title={selected?.title ?? "Character Animation"}
        width="min(96vw, 900px)"
      />
    </div>
  );
}

interface ClipPlayerProps {
  clip: CharacterAnimationClip;
  displayScale: number;
  frameOverride?: number;
  onFrameChange?: (index: number) => void;
  playing: boolean;
}

/** Plays a horizontal sprite strip according to each frame's `durationsMs`. */
function ClipPlayer({
  clip,
  displayScale,
  frameOverride,
  onFrameChange,
  playing,
}: ClipPlayerProps) {
  const [frameIndex, setFrameIndex] = useState(0);
  const currentIndex =
    frameOverride !== undefined
      ? Math.max(0, Math.min(clip.frameCount - 1, frameOverride))
      : frameIndex % clip.frameCount;

  useEffect(() => {
    if (!playing || clip.frameCount <= 1) return;
    const delay = clip.durationsMs[currentIndex] ?? 100;
    const timer = window.setTimeout(() => {
      const next = (currentIndex + 1) % clip.frameCount;
      setFrameIndex(next);
      onFrameChange?.(next);
    }, delay);
    return () => window.clearTimeout(timer);
  }, [clip.durationsMs, clip.frameCount, currentIndex, onFrameChange, playing]);

  const width = Math.round(clip.frameWidth * displayScale);
  const height = Math.round(clip.frameHeight * displayScale);
  const sheetWidth = Math.round(
    clip.frameWidth * clip.frameCount * displayScale,
  );
  const offsetX = Math.round(-currentIndex * clip.frameWidth * displayScale);

  return (
    <div
      className={styles.spriteFrame}
      style={{
        backgroundImage: `url(${clip.stripUrl})`,
        backgroundPosition: `${offsetX}px 0px`,
        backgroundSize: `${sheetWidth}px ${height}px`,
        height: `${height}px`,
        width: `${width}px`,
      }}
    />
  );
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error(`Could not read ${file.name}.`));
    reader.readAsDataURL(file);
  });
}

function mergeUniqueAssets(
  session: readonly CharacterAnimationAsset[],
  stored: readonly CharacterAnimationAsset[],
): CharacterAnimationAsset[] {
  const seen = new Set<string>();
  const merged: CharacterAnimationAsset[] = [];
  for (const asset of [...session, ...stored]) {
    if (seen.has(asset.id)) continue;
    seen.add(asset.id);
    merged.push(asset);
  }
  return merged;
}
