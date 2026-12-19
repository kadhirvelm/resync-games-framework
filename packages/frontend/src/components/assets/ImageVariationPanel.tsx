"use client";

import {
  IMAGE_VARIATION_ASPECT_RATIOS,
  IMAGE_VARIATION_BACKGROUND_MODES,
  IMAGE_VARIATION_COUNT_BOUNDS,
  IMAGE_VARIATION_EXAMPLE_BOUNDS,
  IMAGE_VARIATION_PROVIDERS,
  type ImageVariationAspectRatio,
  type ImageVariationAsset,
  type ImageVariationBackgroundMode,
  type ImageVariationProvider,
  isServiceError,
  type ListImageVariationsResponse,
} from "@resync-game-framework/api";
import { Upload, X } from "lucide-react";
import { useState } from "react";
import { Button, Dialog, Flex } from "@/lib/radix";
import { useClientServiceCallers } from "@/services/clientServiceCallers";
import sharedStyles from "./Assets.module.scss";
import { CopyableError } from "./CopyableError";
import { ExampleSketchCanvas } from "./ExampleSketchCanvas";
import styles from "./ImageVariationPanel.module.scss";

interface ImageVariationPanelProps {
  error: string | null;
  isLoading: boolean;
  result: ListImageVariationsResponse | null;
}

interface ExampleDraft {
  dataUrl: string;
  id: string;
  label: string;
}

/**
 * Workshop panel for drawing or uploading 1–6 example images and generating
 * a batch of style-matched variations for games like The Wanderers.
 * @param props - List loading state and stored image-variation sets
 */
export function ImageVariationPanel({
  error,
  isLoading,
  result,
}: ImageVariationPanelProps) {
  const { clientServiceCallers } = useClientServiceCallers();
  const [examples, setExamples] = useState<ExampleDraft[]>([]);
  const [loadedImage, setLoadedImage] = useState<{
    dataUrl: string;
    nonce: number;
  } | null>(null);
  const [prompt, setPrompt] = useState("");
  const [variationCount, setVariationCount] = useState<number>(
    IMAGE_VARIATION_COUNT_BOUNDS.default,
  );
  const [aspectRatio, setAspectRatio] =
    useState<ImageVariationAspectRatio>("1:1");
  const [backgroundMode, setBackgroundMode] =
    useState<ImageVariationBackgroundMode>("transparent");
  const [provider, setProvider] = useState<ImageVariationProvider>("gemini");
  const [submitting, setSubmitting] = useState(false);
  const [activeGenerationId, setActiveGenerationId] = useState<string | null>(
    null,
  );
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [sessionAssets, setSessionAssets] = useState<ImageVariationAsset[]>([]);
  const [selected, setSelected] = useState<ImageVariationAsset | null>(null);

  const storedAssets = result?.imageVariations ?? [];
  const allAssets = mergeUniqueAssets(sessionAssets, storedAssets);
  const canAddMore = examples.length < IMAGE_VARIATION_EXAMPLE_BOUNDS.max;

  const appendExample = (dataUrl: string, label: string) => {
    setExamples((previous) => {
      if (previous.length >= IMAGE_VARIATION_EXAMPLE_BOUNDS.max) {
        return previous;
      }
      return [...previous, { dataUrl, id: crypto.randomUUID(), label }];
    });
    setSubmitError(null);
  };

  const handleUploadFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) {
      return;
    }
    const remaining = IMAGE_VARIATION_EXAMPLE_BOUNDS.max - examples.length;
    const selectedFiles = Array.from(files).slice(0, remaining);
    const dataUrls = await Promise.all(
      selectedFiles.map(async (file) => ({
        dataUrl: await readFileAsDataUrl(file),
        label: file.name,
      })),
    );
    for (const item of dataUrls) {
      appendExample(item.dataUrl, item.label);
    }
  };

  const handleGenerate = async () => {
    if (examples.length === 0) {
      setSubmitError("Draw or upload at least one example image first.");
      return;
    }

    const generationId = crypto.randomUUID();
    setSubmitting(true);
    setActiveGenerationId(generationId);
    setSubmitError(null);

    try {
      const response = await clientServiceCallers.imageVariation.generate({
        aspectRatio,
        backgroundMode,
        exampleImageDataUrls: examples.map((item) => item.dataUrl),
        generationId,
        prompt: prompt.trim() === "" ? undefined : prompt.trim(),
        provider,
        variationCount,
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
  };

  const handleCancel = async () => {
    if (activeGenerationId === null) {
      return;
    }
    await clientServiceCallers.imageVariation.cancel({
      generationId: activeGenerationId,
    });
  };

  return (
    <Flex direction="column" gap="4" width="100%">
      <section className={styles.composerCard}>
        <div className={styles.workspaceGrid}>
          <ExampleSketchCanvas
            canAdd={canAddMore}
            disabled={submitting}
            loadedImage={loadedImage}
            onAddDrawing={(dataUrl) =>
              appendExample(dataUrl, `Sketch ${examples.length + 1}`)
            }
          />

          <div className={styles.examplesColumn}>
            <div className={styles.examplesHeader}>
              <span className={sharedStyles.sectionTitle}>
                Examples ({examples.length}/{IMAGE_VARIATION_EXAMPLE_BOUNDS.max}
                )
              </span>
              <label className={styles.uploadButton}>
                <Upload aria-hidden="true" size={13} />
                Upload image
                <input
                  accept="image/png,image/jpeg,image/webp"
                  disabled={submitting || !canAddMore}
                  multiple={true}
                  onChange={(event) => {
                    void handleUploadFiles(event.target.files);
                    event.target.value = "";
                  }}
                  style={{ display: "none" }}
                  type="file"
                />
              </label>
            </div>

            {examples.length === 0 ? (
              <div className={styles.exampleEmpty}>
                Draw a few quick examples on the sketchpad or upload PNG/JPEG
                sketches. The agent studies all of them to lock the shared style
                and generate fresh variations.
              </div>
            ) : (
              <div className={styles.exampleGrid}>
                {examples.map((example, index) => (
                  <div className={styles.exampleTile} key={example.id}>
                    <img
                      alt={example.label}
                      className={styles.exampleThumb}
                      src={example.dataUrl}
                    />
                    <button
                      aria-label={`Remove example ${index + 1}`}
                      className={styles.removeButton}
                      disabled={submitting}
                      onClick={() =>
                        setExamples((previous) =>
                          previous.filter((item) => item.id !== example.id),
                        )
                      }
                      type="button"
                    >
                      <X size={12} />
                    </button>
                    <div className={styles.exampleMeta}>
                      <span>#{index + 1}</span>
                      <button
                        className={styles.exampleAction}
                        disabled={submitting}
                        onClick={() =>
                          setLoadedImage({
                            dataUrl: example.dataUrl,
                            nonce: Date.now(),
                          })
                        }
                        type="button"
                      >
                        Load
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <label className={styles.fieldLabel}>
              <span>Direction (optional)</span>
              <input
                className={styles.textInput}
                disabled={submitting}
                onChange={(event) => setPrompt(event.target.value)}
                placeholder="e.g. mossy meadow props for The Wanderers — vary silhouettes and flowers, keep ink linework"
                type="text"
                value={prompt}
              />
            </label>

            <div className={styles.controlsRow}>
              <label className={styles.fieldLabel}>
                <span>Variations</span>
                <input
                  className={styles.numberInput}
                  disabled={submitting}
                  max={IMAGE_VARIATION_COUNT_BOUNDS.max}
                  min={IMAGE_VARIATION_COUNT_BOUNDS.min}
                  onChange={(event) =>
                    setVariationCount(
                      clamp(
                        Number(event.target.value) ||
                          IMAGE_VARIATION_COUNT_BOUNDS.default,
                        IMAGE_VARIATION_COUNT_BOUNDS.min,
                        IMAGE_VARIATION_COUNT_BOUNDS.max,
                      ),
                    )
                  }
                  type="number"
                  value={variationCount}
                />
              </label>

              <label className={styles.fieldLabel}>
                <span>Aspect</span>
                <select
                  className={styles.selectInput}
                  disabled={submitting}
                  onChange={(event) =>
                    setAspectRatio(
                      event.target.value as ImageVariationAspectRatio,
                    )
                  }
                  value={aspectRatio}
                >
                  {IMAGE_VARIATION_ASPECT_RATIOS.map((ratio) => (
                    <option key={ratio} value={ratio}>
                      {ratio}
                    </option>
                  ))}
                </select>
              </label>

              <label className={styles.fieldLabel}>
                <span>Background</span>
                <select
                  className={styles.selectInput}
                  disabled={submitting}
                  onChange={(event) =>
                    setBackgroundMode(
                      event.target.value as ImageVariationBackgroundMode,
                    )
                  }
                  value={backgroundMode}
                >
                  {IMAGE_VARIATION_BACKGROUND_MODES.map((mode) => (
                    <option key={mode} value={mode}>
                      {mode === "transparent"
                        ? "Transparent cutout"
                        : "Keep background"}
                    </option>
                  ))}
                </select>
              </label>

              <label className={styles.fieldLabel}>
                <span>Model</span>
                <select
                  className={styles.selectInput}
                  disabled={submitting}
                  onChange={(event) =>
                    setProvider(event.target.value as ImageVariationProvider)
                  }
                  value={provider}
                >
                  {IMAGE_VARIATION_PROVIDERS.map((choice) => (
                    <option key={choice} value={choice}>
                      {choice === "gemini"
                        ? "Gemini (Nano Banana 3)"
                        : "OpenAI (GPT-Image-2.6)"}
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
                  disabled={submitting || examples.length === 0}
                  onClick={() => void handleGenerate()}
                  variant="solid"
                >
                  {submitting
                    ? "Generating variations…"
                    : "Generate variations"}
                </Button>
              </div>
            </div>

            {submitError !== null && <CopyableError message={submitError} />}
          </div>
        </div>
      </section>

      <Flex className={sharedStyles.sectionHeader}>
        <span className={sharedStyles.sectionTitle}>Library</span>
        {allAssets.length > 0 && (
          <span className={sharedStyles.assetCount}>{allAssets.length}</span>
        )}
      </Flex>

      {isLoading && (
        <Flex align="center" gap="2">
          <div className={sharedStyles.loadingSpinner} />
          <span className={sharedStyles.loadingText}>
            Loading variation sets…
          </span>
        </Flex>
      )}
      {error !== null && <CopyableError message={error} />}

      {!isLoading && result !== null && allAssets.length === 0 && (
        <Flex className={sharedStyles.emptyState}>
          <span>No variation sets yet</span>
          <span className={sharedStyles.emptyStateHint}>
            Draw or upload a few examples of a rock, tree, flower, or prop to
            build a matching family of variations.
          </span>
        </Flex>
      )}

      {allAssets.length > 0 && (
        <div className={styles.libraryGrid}>
          {allAssets.map((asset) => {
            const cellClass =
              asset.backgroundMode === "transparent"
                ? styles.mosaicCellChecker
                : styles.mosaicCell;
            const previewItems = asset.variations.slice(0, 4);
            return (
              <button
                className={styles.setCard}
                key={asset.id}
                onClick={() => setSelected(asset)}
                type="button"
              >
                <div className={styles.mosaicGrid}>
                  {previewItems.map((item) => (
                    <img
                      alt={item.name}
                      className={cellClass}
                      key={item.id}
                      src={item.url}
                    />
                  ))}
                </div>
                <div className={styles.setCardBody}>
                  <span className={styles.setCardTitle}>{asset.title}</span>
                  <span className={styles.setCardMeta}>
                    {asset.variationCount} variations · {asset.exampleCount}{" "}
                    example{asset.exampleCount === 1 ? "" : "s"} ·{" "}
                    {asset.backgroundMode === "transparent"
                      ? "transparent"
                      : "opaque"}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      )}

      <Dialog
        content={
          selected !== null && (
            <Flex direction="column" gap="4">
              <div className={styles.detailSection}>
                <span className={sharedStyles.sectionTitle}>
                  Variations ({selected.variationCount})
                </span>
                <div className={styles.detailGrid}>
                  {selected.variations.map((item) => (
                    <a
                      className={styles.detailTile}
                      download={`${selected.id}-${item.id}.png`}
                      href={item.url}
                      key={item.id}
                      rel="noreferrer"
                      target="_blank"
                    >
                      <img
                        alt={item.name}
                        className={
                          selected.backgroundMode === "transparent"
                            ? styles.mosaicCellChecker
                            : styles.mosaicCell
                        }
                        src={item.url}
                      />
                      <div className={styles.detailCaption}>
                        <span className={styles.detailName}>{item.name}</span>
                        <span className={styles.detailDescription}>
                          {item.description}
                        </span>
                      </div>
                    </a>
                  ))}
                </div>
              </div>

              <div className={styles.detailSection}>
                <span className={sharedStyles.sectionTitle}>
                  Input examples ({selected.exampleCount})
                </span>
                <div className={styles.exampleGrid}>
                  {selected.exampleUrls.map((url, index) => (
                    <div className={styles.exampleTile} key={url}>
                      <img
                        alt={`Example ${index + 1}`}
                        className={styles.exampleThumb}
                        src={url}
                      />
                      <div className={styles.exampleMeta}>
                        <span>Example {index + 1}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className={styles.detailSection}>
                <span className={sharedStyles.sectionTitle}>Style lock</span>
                <div className={styles.styleNoteBox}>{selected.styleNotes}</div>
              </div>

              <Flex justify="end">
                <Button onClick={() => setSelected(null)} variant="solid">
                  Close
                </Button>
              </Flex>
            </Flex>
          )
        }
        description={
          selected?.prompt ||
          "Style-matched variations generated from your drawn examples."
        }
        isOpen={selected !== null}
        onToggleOpen={(open) => {
          if (!open) {
            setSelected(null);
          }
        }}
        title={selected?.title ?? "Image Variations"}
        width="820px"
      />
    </Flex>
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

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function mergeUniqueAssets(
  sessionAssets: readonly ImageVariationAsset[],
  storedAssets: readonly ImageVariationAsset[],
): ImageVariationAsset[] {
  const seen = new Set<string>();
  const merged: ImageVariationAsset[] = [];
  for (const asset of [...sessionAssets, ...storedAssets]) {
    if (seen.has(asset.id)) {
      continue;
    }
    seen.add(asset.id);
    merged.push(asset);
  }
  return merged;
}
