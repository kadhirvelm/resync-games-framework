"use client";

import {
  FRAME_INBETWEEN_COUNT_BOUNDS,
  FRAME_INBETWEEN_PROVIDERS,
  type FrameInbetweenAsset,
  type FrameInbetweenProvider,
  isServiceError,
  type ListFrameInbetweensResponse,
} from "@resync-game-framework/api";
import { useState } from "react";
import { Button, Dialog, Flex } from "@/lib/radix";
import { useClientServiceCallers } from "@/services/clientServiceCallers";
import styles from "./Assets.module.scss";
import { CopyableError } from "./CopyableError";
import { SpriteAnimationPlayer } from "./SpriteAnimationPlayer";

const CARD_FRAME_HEIGHT = 168;
const DETAIL_FRAME_HEIGHT = 200;

interface FrameInbetweenPanelProps {
  error: string | null;
  isLoading: boolean;
  result: ListFrameInbetweensResponse | null;
}

/**
 * Workshop panel for keyframe in-betweening: upload start and end keyframes,
 * describe the motion, generate intermediate frames, and preview/download
 * the normalized animation strip.
 * @param props - List loading state and stored frame-inbetween results
 */
export function FrameInbetweenPanel({
  error,
  isLoading,
  result,
}: FrameInbetweenPanelProps) {
  const { clientServiceCallers } = useClientServiceCallers();
  const [startFrameDataUrl, setStartFrameDataUrl] = useState<string>("");
  const [endFrameDataUrl, setEndFrameDataUrl] = useState<string>("");
  const [prompt, setPrompt] = useState<string>("");
  const [inbetweenCount, setInbetweenCount] = useState<number>(
    FRAME_INBETWEEN_COUNT_BOUNDS.default,
  );
  const [fps, setFps] = useState<number>(8);
  const [loop, setLoop] = useState<boolean>(false);
  const [provider, setProvider] = useState<FrameInbetweenProvider>("gemini");
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [activeGenerationId, setActiveGenerationId] = useState<string | null>(
    null,
  );
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [sessionAssets, setSessionAssets] = useState<FrameInbetweenAsset[]>([]);
  const [selected, setSelected] = useState<FrameInbetweenAsset | null>(null);

  const storedAssets = result?.frameInbetweens ?? [];
  const allAssets = mergeUniqueAssets(sessionAssets, storedAssets);

  async function handleFileChange(
    file: File | undefined,
    setter: (dataUrl: string) => void,
  ): Promise<void> {
    if (file === undefined) {
      return;
    }
    const dataUrl = await readFileAsDataUrl(file);
    setter(dataUrl);
  }

  async function handleGenerate(): Promise<void> {
    if (
      startFrameDataUrl === "" ||
      endFrameDataUrl === "" ||
      prompt.trim() === ""
    ) {
      setSubmitError(
        "Upload both a start and end keyframe and describe the motion.",
      );
      return;
    }

    const generationId = crypto.randomUUID();
    setSubmitting(true);
    setActiveGenerationId(generationId);
    setSubmitError(null);

    try {
      const response = await clientServiceCallers.frameInbetween.generate({
        endFrameDataUrl,
        fps,
        generationId,
        inbetweenCount,
        loop,
        prompt: prompt.trim(),
        provider,
        startFrameDataUrl,
      });

      if (isServiceError(response)) {
        setSubmitError(response.message);
        return;
      }

      setSessionAssets((previous) => [response, ...previous]);
      setSelected(response);
    } finally {
      setSubmitting(false);
      setActiveGenerationId(null);
    }
  }

  async function handleCancel(): Promise<void> {
    if (activeGenerationId === null) {
      return;
    }
    await clientServiceCallers.frameInbetween.cancel({
      generationId: activeGenerationId,
    });
  }

  return (
    <Flex direction="column" gap="4" width="100%">
      <Flex
        direction="column"
        gap="3"
        style={{
          border: "1px solid var(--gray-a5)",
          borderRadius: 10,
          padding: 16,
        }}
      >
        <span className={styles.sectionTitle}>Fill Frame Gaps</span>
        <Flex gap="3" wrap="wrap">
          <KeyframeUploader
            dataUrl={startFrameDataUrl}
            disabled={submitting}
            label="Start keyframe (0%)"
            onSelectFile={(file) =>
              void handleFileChange(file, setStartFrameDataUrl)
            }
          />
          <KeyframeUploader
            dataUrl={endFrameDataUrl}
            disabled={submitting}
            label="End keyframe (100%)"
            onSelectFile={(file) =>
              void handleFileChange(file, setEndFrameDataUrl)
            }
          />
        </Flex>

        <label style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <span className={styles.loadingText}>Motion description</span>
          <input
            disabled={submitting}
            onChange={(event) => setPrompt(event.target.value)}
            placeholder="e.g. smooth walk step forward, arms swinging naturally"
            style={{
              background: "var(--color-surface)",
              border: "1px solid var(--gray-a6)",
              borderRadius: 6,
              padding: "8px 10px",
            }}
            type="text"
            value={prompt}
          />
        </label>

        <Flex align="center" gap="4" wrap="wrap">
          <label style={{ alignItems: "center", display: "flex", gap: 8 }}>
            <span className={styles.loadingText}>In-betweens</span>
            <input
              disabled={submitting}
              max={FRAME_INBETWEEN_COUNT_BOUNDS.max}
              min={FRAME_INBETWEEN_COUNT_BOUNDS.min}
              onChange={(event) =>
                setInbetweenCount(
                  Number(event.target.value) ||
                    FRAME_INBETWEEN_COUNT_BOUNDS.default,
                )
              }
              style={{
                border: "1px solid var(--gray-a6)",
                borderRadius: 6,
                padding: "4px 8px",
                width: 64,
              }}
              type="number"
              value={inbetweenCount}
            />
          </label>

          <label style={{ alignItems: "center", display: "flex", gap: 8 }}>
            <span className={styles.loadingText}>FPS</span>
            <input
              disabled={submitting}
              max={30}
              min={1}
              onChange={(event) => setFps(Number(event.target.value) || 8)}
              style={{
                border: "1px solid var(--gray-a6)",
                borderRadius: 6,
                padding: "4px 8px",
                width: 64,
              }}
              type="number"
              value={fps}
            />
          </label>

          <label style={{ alignItems: "center", display: "flex", gap: 8 }}>
            <span className={styles.loadingText}>Model</span>
            <select
              disabled={submitting}
              onChange={(event) =>
                setProvider(event.target.value as FrameInbetweenProvider)
              }
              style={{
                border: "1px solid var(--gray-a6)",
                borderRadius: 6,
                padding: "5px 8px",
              }}
              value={provider}
            >
              {FRAME_INBETWEEN_PROVIDERS.map((choice) => (
                <option key={choice} value={choice}>
                  {choice === "gemini"
                    ? "Gemini (Nano Banana 3)"
                    : "OpenAI (GPT-Image-2.6)"}
                </option>
              ))}
            </select>
          </label>

          <label style={{ alignItems: "center", display: "flex", gap: 6 }}>
            <input
              checked={loop}
              disabled={submitting}
              onChange={(event) => setLoop(event.target.checked)}
              type="checkbox"
            />
            <span className={styles.loadingText}>Loop</span>
          </label>

          <Flex gap="2" style={{ marginLeft: "auto" }}>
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
              disabled={submitting}
              onClick={() => void handleGenerate()}
              variant="solid"
            >
              {submitting ? "Generating frames…" : "Generate in-betweens"}
            </Button>
          </Flex>
        </Flex>

        {submitError !== null && <CopyableError message={submitError} />}
      </Flex>

      <Flex className={styles.sectionHeader}>
        <span className={styles.sectionTitle}>Library</span>
        {allAssets.length > 0 && (
          <span className={styles.assetCount}>{allAssets.length}</span>
        )}
      </Flex>

      {isLoading && (
        <Flex align="center" gap="2">
          <div className={styles.loadingSpinner} />
          <span className={styles.loadingText}>Loading sequences…</span>
        </Flex>
      )}
      {error !== null && <CopyableError message={error} />}

      {!isLoading && result !== null && allAssets.length === 0 && (
        <Flex className={styles.emptyState}>
          <span>No in-between sequences yet</span>
          <span className={styles.emptyStateHint}>
            Upload two keyframes from your iPad and describe the motion to fill
            in the gap.
          </span>
        </Flex>
      )}

      {allAssets.length > 0 && (
        <div className={styles.spriteSheetGrid}>
          {allAssets.map((asset) => (
            <button
              className={styles.spriteSheetCard}
              key={asset.id}
              onClick={() => setSelected(asset)}
              type="button"
            >
              <div className={styles.spriteStage}>
                <SpriteAnimationPlayer
                  animation={{
                    description: asset.prompt,
                    fps: asset.fps,
                    frameCount: asset.frameCount,
                    kind: "idle",
                    label: asset.title,
                    loop: asset.loop,
                    stripUrl: asset.stripUrl,
                  }}
                  displayHeight={CARD_FRAME_HEIGHT}
                  frameHeight={asset.frameHeight}
                  frameWidth={asset.frameWidth}
                />
              </div>
              <Flex direction="column" gap="1" p="3">
                <span className={styles.cardTitle}>{asset.title}</span>
                <span className={styles.loadingText}>
                  {asset.frameCount} frames ({asset.inbetweenCount} generated) ·{" "}
                  {asset.fps} fps
                </span>
              </Flex>
            </button>
          ))}
        </div>
      )}

      <Dialog
        content={
          selected !== null && (
            <Flex direction="column" gap="4">
              <div className={styles.spriteStage}>
                <SpriteAnimationPlayer
                  animation={{
                    description: selected.prompt,
                    fps: selected.fps,
                    frameCount: selected.frameCount,
                    kind: "idle",
                    label: selected.title,
                    loop: selected.loop,
                    stripUrl: selected.stripUrl,
                  }}
                  displayHeight={DETAIL_FRAME_HEIGHT}
                  frameHeight={selected.frameHeight}
                  frameWidth={selected.frameWidth}
                />
              </div>

              <Flex direction="column" gap="2">
                <span className={styles.sectionTitle}>
                  Normalized frames ({selected.frameWidth}×
                  {selected.frameHeight}px)
                </span>
                <Flex gap="2" wrap="wrap">
                  {selected.frameUrls.map((url, index) => (
                    <a
                      download={`frame-${index + 1}.png`}
                      href={url}
                      key={url}
                      rel="noreferrer"
                      style={{
                        border: "1px solid var(--gray-a5)",
                        borderRadius: 8,
                        display: "flex",
                        flexDirection: "column",
                        gap: 4,
                        padding: 6,
                        textDecoration: "none",
                      }}
                      target="_blank"
                    >
                      <img
                        alt={`Frame ${index + 1}`}
                        src={url}
                        style={{
                          height: 84,
                          objectFit: "contain",
                          width: 84,
                        }}
                      />
                      <span className={styles.loadingText}>
                        Frame {index + 1}
                      </span>
                    </a>
                  ))}
                </Flex>
              </Flex>

              <Flex gap="3" justify="end">
                <a
                  download={`${selected.id}-strip.png`}
                  href={selected.stripUrl}
                  rel="noreferrer"
                  target="_blank"
                >
                  <Button variant="outline">Download strip PNG</Button>
                </a>
                <Button onClick={() => setSelected(null)} variant="solid">
                  Close
                </Button>
              </Flex>
            </Flex>
          )
        }
        description={selected?.prompt}
        isOpen={selected !== null}
        onToggleOpen={(open) => {
          if (!open) {
            setSelected(null);
          }
        }}
        title={selected?.title ?? "Frame Sequence"}
        width="760px"
      />
    </Flex>
  );
}

function KeyframeUploader({
  dataUrl,
  disabled,
  label,
  onSelectFile,
}: {
  dataUrl: string;
  disabled: boolean;
  label: string;
  onSelectFile: (file: File | undefined) => void;
}) {
  return (
    <label
      style={{
        border: "1px dashed var(--gray-a6)",
        borderRadius: 8,
        cursor: disabled ? "not-allowed" : "pointer",
        display: "flex",
        flex: "1 1 220px",
        flexDirection: "column",
        gap: 8,
        padding: 12,
      }}
    >
      <span className={styles.loadingText}>{label}</span>
      {dataUrl !== "" ? (
        <img
          alt={label}
          src={dataUrl}
          style={{
            height: 112,
            objectFit: "contain",
            width: "100%",
          }}
        />
      ) : (
        <span className={styles.emptyStateHint}>
          Choose PNG, JPEG, or WebP…
        </span>
      )}
      <input
        accept="image/png,image/jpeg,image/webp"
        disabled={disabled}
        onChange={(event) => onSelectFile(event.target.files?.[0])}
        style={{ display: "none" }}
        type="file"
      />
    </label>
  );
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        resolve(reader.result);
        return;
      }
      reject(new Error("Failed to read image file."));
    };
    reader.onerror = () =>
      reject(reader.error ?? new Error("Failed to read image file."));
    reader.readAsDataURL(file);
  });
}

function mergeUniqueAssets(
  sessionAssets: readonly FrameInbetweenAsset[],
  storedAssets: readonly FrameInbetweenAsset[],
): FrameInbetweenAsset[] {
  const seen = new Set<string>();
  const merged: FrameInbetweenAsset[] = [];
  for (const asset of [...sessionAssets, ...storedAssets]) {
    if (seen.has(asset.id)) {
      continue;
    }
    seen.add(asset.id);
    merged.push(asset);
  }
  return merged;
}
