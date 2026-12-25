"use client";

import {
  isServiceError,
  type ListNpcCharactersResponse,
  NPC_CHARACTER_PROVIDERS,
  type NpcCharacterAsset,
  type NpcCharacterClip,
  type NpcCharacterClipKey,
  type NpcCharacterProvider,
} from "@resync-game-framework/api";
import { Pause, Play, Upload, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Button, Dialog, Flex } from "@/lib/radix";
import { useClientServiceCallers } from "@/services/clientServiceCallers";
import sharedStyles from "./Assets.module.scss";
import { CopyableError } from "./CopyableError";
import styles from "./NpcCharacterPanel.module.scss";

interface NpcCharacterPanelProps {
  error: string | null;
  isLoading: boolean;
  result: ListNpcCharactersResponse | null;
}

const CLIP_LABELS: Record<NpcCharacterClipKey, string> = {
  portraitIdle: "Dialog · Idle",
  portraitTalk: "Dialog · Speaking",
  worldIdle: "World · Full-Body Idle",
};

/**
 * Workshop panel for uploading one shoulders-up NPC drawing, keeping it as the
 * animated interactive dialog portrait (idle blink + speaking mouth), and
 * generating a matching full-body animated in-world NPC character sprite.
 * @param props - List loading state and stored NPC character packages
 */
export function NpcCharacterPanel({
  error,
  isLoading,
  result,
}: NpcCharacterPanelProps) {
  const { clientServiceCallers } = useClientServiceCallers();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [sourceDataUrl, setSourceDataUrl] = useState<string | null>(null);
  const [sourceLabel, setSourceLabel] = useState("");
  const [title, setTitle] = useState("");
  const [notes, setNotes] = useState("");
  const [provider, setProvider] = useState<NpcCharacterProvider>("gemini");
  const [submitting, setSubmitting] = useState(false);
  const [activeGenerationId, setActiveGenerationId] = useState<string | null>(
    null,
  );
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [sessionAssets, setSessionAssets] = useState<NpcCharacterAsset[]>([]);
  const [selected, setSelected] = useState<NpcCharacterAsset | null>(null);
  const [activeClipKey, setActiveClipKey] =
    useState<NpcCharacterClipKey>("portraitIdle");
  const [isPlaying, setIsPlaying] = useState(true);
  const [scrubIndex, setScrubIndex] = useState(0);
  const [backdrop, setBackdrop] = useState<"checker" | "meadow">("meadow");

  const storedAssets = result?.npcCharacters ?? [];
  const allAssets = useMemo(
    () => mergeUniqueAssets(sessionAssets, storedAssets),
    [sessionAssets, storedAssets],
  );

  const activeClip: NpcCharacterClip | undefined = useMemo(() => {
    if (!selected) return undefined;
    return (
      selected.clips.find((clip) => clip.clipKey === activeClipKey) ??
      selected.clips[0]
    );
  }, [activeClipKey, selected]);

  useEffect(() => {
    if (!activeClip || !isPlaying) return;
    const duration = activeClip.durationsMs[scrubIndex] ?? 240;
    const timer = window.setTimeout(() => {
      setScrubIndex((prev) => (prev + 1) % activeClip.frameCount);
    }, duration);
    return () => window.clearTimeout(timer);
  }, [activeClip, isPlaying, scrubIndex]);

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
      setSubmitError(
        "Upload a shoulders-up NPC drawing (PNG, JPEG, or WebP) first.",
      );
      return;
    }
    const generationId = crypto.randomUUID();
    setSubmitting(true);
    setActiveGenerationId(generationId);
    setSubmitError(null);
    try {
      const response = await clientServiceCallers.npcCharacter.generate({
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
      setSelected(response);
      setActiveClipKey("portraitIdle");
      setScrubIndex(0);
      setIsPlaying(true);
    } finally {
      setSubmitting(false);
      setActiveGenerationId(null);
    }
  };

  const handleCancel = async () => {
    if (!activeGenerationId) return;
    await clientServiceCallers.npcCharacter.cancel({
      generationId: activeGenerationId,
    });
  };

  const viewportSize = useMemo(() => {
    if (!activeClip) return { height: 224, width: 224 };
    const isPortrait =
      activeClip.clipKey === "portraitIdle" ||
      activeClip.clipKey === "portraitTalk";
    if (isPortrait) return { height: 224, width: 224 };
    return { height: 238, width: 210 };
  }, [activeClip]);

  return (
    <div className={styles.panel}>
      <div className={styles.composerCard}>
        <label
          className={styles.dropzone}
          onDragOver={(event) => event.preventDefault()}
          onDrop={(event) => {
            event.preventDefault();
            void handlePickFile(event.dataTransfer.files);
          }}
        >
          <input
            accept="image/png,image/jpeg,image/webp"
            className={styles.dropzoneInput}
            onChange={(event) => void handlePickFile(event.target.files)}
            ref={fileInputRef}
            type="file"
          />
          {sourceDataUrl ? (
            <>
              <img
                alt="NPC shoulders-up preview"
                className={styles.dropzonePreview}
                src={sourceDataUrl}
              />
              <span className={styles.dropzoneLabel}>{sourceLabel}</span>
              <button
                aria-label="Clear NPC drawing"
                className={styles.clearPreviewBtn}
                onClick={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  setSourceDataUrl(null);
                  setSourceLabel("");
                  if (fileInputRef.current) fileInputRef.current.value = "";
                }}
                type="button"
              >
                <X size={14} />
              </button>
            </>
          ) : (
            <>
              <Upload size={22} />
              <span className={styles.dropzoneLabel}>
                Drop a shoulders-up NPC drawing
              </span>
              <span className={styles.dropzoneHint}>
                1024×1024 px · PNG/JPEG/WebP on flat white or transparent
                background
              </span>
            </>
          )}
        </label>

        <div className={styles.fields}>
          <div className={styles.canvasHint}>
            <strong>Canvas guide:</strong> Draw on a <strong>1024×1024</strong>{" "}
            square canvas, centered shoulders-up facing slightly right with
            ~10–12% margin around head/hat. Your exact drawing stays as Frame 0
            of the dialog portrait.
          </div>

          <div className={styles.fieldRow}>
            <label className={styles.label}>
              NPC name / title
              <input
                className={styles.input}
                onChange={(event) => setTitle(event.target.value)}
                placeholder="e.g. Elder Fern"
                type="text"
                value={title}
              />
            </label>
            <label className={styles.label}>
              Provider
              <select
                className={styles.select}
                onChange={(event) =>
                  setProvider(event.target.value as NpcCharacterProvider)
                }
                value={provider}
              >
                {NPC_CHARACTER_PROVIDERS.map((entry) => (
                  <option key={entry} value={entry}>
                    {entry === "gemini" ? "Gemini" : "OpenAI"}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <label className={styles.label}>
            Outfit & world-body notes (optional)
            <textarea
              className={styles.textarea}
              onChange={(event) => setNotes(event.target.value)}
              placeholder="e.g. Cozy herbalist wearing a long mossy apron, satchel, and sturdy boots (for The Wanderers)"
              value={notes}
            />
          </label>

          {submitError ? <CopyableError message={submitError} /> : null}

          <Flex gap="2" wrap="wrap">
            <Button
              disabled={submitting || !sourceDataUrl}
              onClick={() => void handleGenerate()}
            >
              {submitting
                ? "Building NPC kit..."
                : "Generate dialog + world NPC"}
            </Button>
            {submitting ? (
              <Button onClick={() => void handleCancel()} variant="soft">
                Cancel
              </Button>
            ) : null}
          </Flex>
        </div>
      </div>

      {error ? <CopyableError message={error} /> : null}

      {isLoading && allAssets.length === 0 ? (
        <p className={sharedStyles.empty}>Loading NPC characters…</p>
      ) : allAssets.length === 0 ? (
        <p className={sharedStyles.empty}>
          No NPC character kits yet. Upload a shoulders-up drawing above to
          create animated dialog portrait strips and a matching full-body world
          NPC sprite.
        </p>
      ) : (
        <div className={styles.grid}>
          {allAssets.map((asset) => (
            <button
              className={styles.card}
              key={asset.id}
              onClick={() => {
                setSelected(asset);
                setActiveClipKey("portraitIdle");
                setScrubIndex(0);
                setIsPlaying(true);
              }}
              type="button"
            >
              <div className={styles.cardPreview}>
                <img
                  alt={`${asset.title} dialog portrait`}
                  className={styles.cardPortraitThumb}
                  src={asset.portraitUrl}
                />
                <img
                  alt={`${asset.title} world sprite`}
                  className={styles.cardWorldThumb}
                  src={asset.worldSpriteUrl}
                />
              </div>
              <div className={styles.cardBody}>
                <span className={styles.cardTitle}>{asset.title}</span>
                <span className={styles.cardMeta}>
                  Dialog + World · {asset.provider}
                </span>
              </div>
            </button>
          ))}
        </div>
      )}

      <Dialog
        content={
          selected && activeClip ? (
            <Flex direction="column" gap="4">
              <div className={styles.clipTabs} role="tablist">
                {selected.clips.map((clip) => (
                  <button
                    aria-selected={activeClip.clipKey === clip.clipKey}
                    className={`${styles.clipTab} ${
                      activeClip.clipKey === clip.clipKey
                        ? styles.clipTabActive
                        : ""
                    }`}
                    key={clip.clipKey}
                    onClick={() => {
                      setActiveClipKey(clip.clipKey);
                      setScrubIndex(0);
                      setIsPlaying(true);
                    }}
                    role="tab"
                    type="button"
                  >
                    {CLIP_LABELS[clip.clipKey]}
                  </button>
                ))}
              </div>

              <div
                className={`${styles.stage} ${
                  backdrop === "meadow" ? styles.stageMeadow : ""
                }`}
              >
                <div
                  className={styles.stripViewport}
                  style={{
                    backgroundImage: `url("${activeClip.stripUrl}")`,
                    backgroundPositionX: `${-scrubIndex * viewportSize.width}px`,
                    backgroundSize: `${activeClip.frameCount * viewportSize.width}px ${viewportSize.height}px`,
                    height: viewportSize.height,
                    width: viewportSize.width,
                  }}
                />
              </div>

              <div className={styles.controls}>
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
                <input
                  aria-label="NPC animation frame scrubber"
                  className={styles.scrubber}
                  max={activeClip.frameCount - 1}
                  min={0}
                  onChange={(event) => {
                    setIsPlaying(false);
                    setScrubIndex(Number(event.target.value));
                  }}
                  type="range"
                  value={scrubIndex}
                />
                <span className={styles.cardMeta}>
                  Frame {scrubIndex + 1} / {activeClip.frameCount}
                </span>
              </div>

              <div className={styles.poseGrid}>
                <div className={styles.poseTile}>
                  <img
                    alt="Original dialog portrait"
                    className={styles.poseImg}
                    src={selected.portraitUrl}
                  />
                  <span className={styles.poseLabel}>Portrait (source)</span>
                </div>
                {selected.poses
                  .filter((pose) => pose.key !== "worldIdle")
                  .map((pose) => (
                    <div className={styles.poseTile} key={pose.key}>
                      <img
                        alt={pose.label}
                        className={styles.poseImg}
                        src={pose.url}
                      />
                      <span className={styles.poseLabel}>{pose.label}</span>
                    </div>
                  ))}
              </div>
            </Flex>
          ) : null
        }
        description={
          selected
            ? `Dialog portrait ${selected.portraitFrameWidth}×${selected.portraitFrameHeight} · World sprite ${selected.worldFrameWidth}×${selected.worldFrameHeight} · ${selected.provider}`
            : undefined
        }
        isOpen={selected !== null}
        onToggleOpen={(open) => {
          if (!open) setSelected(null);
        }}
        title={selected?.title ?? "NPC Character"}
        width="min(96vw, 760px)"
      />
    </div>
  );
}

function mergeUniqueAssets(
  session: NpcCharacterAsset[],
  stored: NpcCharacterAsset[],
): NpcCharacterAsset[] {
  const seen = new Set<string>();
  const merged: NpcCharacterAsset[] = [];
  for (const item of [...session, ...stored]) {
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    merged.push(item);
  }
  return merged;
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(new Error("Could not read image file."));
    reader.readAsDataURL(file);
  });
}
