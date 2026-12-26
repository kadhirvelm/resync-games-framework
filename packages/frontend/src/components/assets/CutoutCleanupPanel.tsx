"use client";

import {
  CUTOUT_CLEANUP_PRESETS,
  type CutoutCleanupAsset,
  type CutoutCleanupPreset,
  isServiceError,
  type ListCutoutCleanupsResponse,
} from "@resync-game-framework/api";
import { Download, Upload, X } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { Button, Dialog, Flex } from "@/lib/radix";
import { useClientServiceCallers } from "@/services/clientServiceCallers";
import sharedStyles from "./Assets.module.scss";
import { CopyableError } from "./CopyableError";
import styles from "./CutoutCleanupPanel.module.scss";

interface CutoutCleanupPanelProps {
  error: string | null;
  isLoading: boolean;
  result: ListCutoutCleanupsResponse | null;
}

type BackdropMode = "meadow" | "dark" | "checker";

const BACKDROP_LABELS: Record<BackdropMode, string> = {
  checker: "Checker",
  dark: "Dark slate",
  meadow: "Meadow",
};

const BACKDROP_CLASS_NAMES: Record<BackdropMode, string | undefined> = {
  checker: styles.stageChecker,
  dark: styles.stageDark,
  meadow: styles.stageMeadow,
};

const PRESET_LABELS: Record<CutoutCleanupPreset, string> = {
  "prop-or-halo": "Props / halos / rings (punch out all white interiors)",
  "single-body-character": "Single-body character (keep largest white body)",
  "white-body-character":
    "White-bodied character (keep face, belly & sparkles)",
};

/**
 * Workshop panel for deterministically punching out trapped enclosed white
 * background pockets and matte halos on sprites, props, halos, or strips.
 * @param props - Loading state and stored cutout cleanup history
 */
export function CutoutCleanupPanel({
  error,
  isLoading,
  result,
}: CutoutCleanupPanelProps) {
  const { clientServiceCallers } = useClientServiceCallers();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [sourceDataUrl, setSourceDataUrl] = useState<string | null>(null);
  const [sourceLabel, setSourceLabel] = useState("");
  const [title, setTitle] = useState("");
  const [preset, setPreset] = useState<CutoutCleanupPreset>(
    "white-body-character",
  );
  const [frameWidthInput, setFrameWidthInput] = useState("");
  const [defringePasses, setDefringePasses] = useState(2);
  const [preserveSparkles, setPreserveSparkles] = useState(true);
  const [stripExteriorWhite, setStripExteriorWhite] = useState(false);
  const [isRunning, setIsRunning] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [sessionAssets, setSessionAssets] = useState<CutoutCleanupAsset[]>([]);
  const [selected, setSelected] = useState<CutoutCleanupAsset | null>(null);
  const [backdrop, setBackdrop] = useState<BackdropMode>("meadow");

  const items = useMemo(
    () => mergeUniqueAssets(sessionAssets, result?.cutoutCleanups ?? []),
    [result?.cutoutCleanups, sessionAssets],
  );

  const stageClassName = BACKDROP_CLASS_NAMES[backdrop];

  const handleFileChange = async (file: File | undefined) => {
    if (!file) return;
    setSubmitError(null);
    try {
      const dataUrl = await readFileAsDataUrl(file);
      setSourceDataUrl(dataUrl);
      setSourceLabel(file.name);
      if (!title.trim()) {
        setTitle(file.name.replace(/\.[^.]+$/, ""));
      }
    } catch (readError) {
      setSubmitError(
        readError instanceof Error
          ? readError.message
          : "Could not read image file.",
      );
    }
  };

  const handleClearFile = () => {
    setSourceDataUrl(null);
    setSourceLabel("");
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const handleCleanup = async () => {
    if (!sourceDataUrl || isRunning) return;
    setSubmitError(null);
    const trimmedWidth = frameWidthInput.trim();
    const parsedWidth =
      trimmedWidth === "" ? undefined : Number.parseInt(trimmedWidth, 10);
    if (
      parsedWidth !== undefined &&
      (!Number.isInteger(parsedWidth) || parsedWidth <= 0)
    ) {
      setSubmitError("Frame width must be a positive whole number.");
      return;
    }

    setIsRunning(true);
    try {
      const response = await clientServiceCallers.cutoutCleanup.generate({
        defringePasses,
        frameWidth: parsedWidth,
        generationId: crypto.randomUUID(),
        preserveSparkles,
        preset,
        sourceImageDataUrl: sourceDataUrl,
        stripExteriorWhite,
        title: title.trim() || undefined,
      });
      if (isServiceError(response)) {
        setSubmitError(response.message);
        return;
      }
      setSessionAssets((prev) => [response, ...prev]);
      setSelected(response);
    } catch (requestError) {
      setSubmitError(
        requestError instanceof Error
          ? requestError.message
          : "Cutout cleanup failed.",
      );
    } finally {
      setIsRunning(false);
    }
  };

  return (
    <div className={styles.panel}>
      <section className={styles.composerCard}>
        <label className={styles.dropzone}>
          <input
            accept="image/png,image/jpeg,image/webp"
            className={styles.dropzoneInput}
            onChange={(event) => handleFileChange(event.target.files?.[0])}
            ref={fileInputRef}
            type="file"
          />
          {sourceDataUrl ? (
            <>
              {/* biome-ignore lint/performance/noImgElement: local upload preview */}
              <img
                alt={sourceLabel || "Uploaded sprite"}
                className={styles.dropzonePreview}
                src={sourceDataUrl}
              />
              <button
                aria-label="Remove uploaded image"
                className={styles.clearPreviewBtn}
                onClick={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  handleClearFile();
                }}
                type="button"
              >
                <X size={14} />
              </button>
              <span className={styles.dropzoneHint}>{sourceLabel}</span>
            </>
          ) : (
            <>
              <Upload size={22} />
              <span className={styles.dropzoneLabel}>
                Upload sprite or strip
              </span>
              <span className={styles.dropzoneHint}>
                PNG, JPEG, or WebP — deterministic &amp; instant
              </span>
            </>
          )}
        </label>

        <div className={styles.controls}>
          <div className={styles.fieldGrid}>
            <label className={styles.fieldLabel}>
              <span>Name</span>
              <input
                className={styles.textInput}
                onChange={(event) => setTitle(event.target.value)}
                placeholder="e.g. Worldtree Avatar portrait"
                type="text"
                value={title}
              />
            </label>
            <label className={styles.fieldLabel}>
              <span>Frame width (optional strip cell)</span>
              <input
                className={styles.textInput}
                min={1}
                onChange={(event) => setFrameWidthInput(event.target.value)}
                placeholder="240 for Wanderers strips"
                type="number"
                value={frameWidthInput}
              />
            </label>
          </div>

          <div className={styles.fieldGrid}>
            <label className={styles.fieldLabel}>
              <span>Preset</span>
              <select
                className={styles.selectInput}
                onChange={(event) =>
                  setPreset(event.target.value as CutoutCleanupPreset)
                }
                value={preset}
              >
                {CUTOUT_CLEANUP_PRESETS.map((option) => (
                  <option key={option} value={option}>
                    {PRESET_LABELS[option]}
                  </option>
                ))}
              </select>
            </label>
            <label className={styles.fieldLabel}>
              <span>Edge defringe passes ({defringePasses})</span>
              <input
                max={3}
                min={0}
                onChange={(event) =>
                  setDefringePasses(Number(event.target.value))
                }
                type="range"
                value={defringePasses}
              />
            </label>
          </div>

          <div className={styles.checkboxRow}>
            <label className={styles.checkboxLabel}>
              <input
                checked={preserveSparkles}
                onChange={(event) => setPreserveSparkles(event.target.checked)}
                type="checkbox"
              />
              <span>Preserve floating sparkles</span>
            </label>
            <label className={styles.checkboxLabel}>
              <input
                checked={stripExteriorWhite}
                onChange={(event) =>
                  setStripExteriorWhite(event.target.checked)
                }
                type="checkbox"
              />
              <span>Strip opaque white exterior background first</span>
            </label>
          </div>

          <p className={styles.helperText}>
            Punches out trapped white islands between branches, halos, antlers,
            rings, vines, and root loops while un-matting outer white halos. No
            AI calls — runs directly in Sharp.
          </p>

          {submitError ? <CopyableError message={submitError} /> : null}

          <Flex align="center" gap="3">
            <Button
              disabled={!sourceDataUrl || isRunning}
              onClick={handleCleanup}
            >
              {isRunning ? "Cleaning..." : "Clean cutout"}
            </Button>
          </Flex>
        </div>
      </section>

      {error ? <CopyableError message={error} /> : null}

      {isLoading && items.length === 0 ? (
        <p className={sharedStyles.emptyState}>Loading cleaned cutouts...</p>
      ) : null}

      {!isLoading && items.length === 0 ? (
        <p className={sharedStyles.emptyState}>
          No cleaned cutouts yet. Upload a sprite or horizontal strip above to
          compare before/after results.
        </p>
      ) : null}

      {items.length > 0 ? (
        <div className={styles.cardGrid}>
          {items.map((item) => (
            <button
              className={styles.resultCard}
              key={item.id}
              onClick={() => setSelected(item)}
              type="button"
            >
              <div className={`${styles.cardStage} ${stageClassName}`}>
                {/* biome-ignore lint/performance/noImgElement: cleaned transparent cutout */}
                <img
                  alt={item.title}
                  className={styles.cardImage}
                  loading="lazy"
                  src={item.afterUrl}
                />
              </div>
              <div className={styles.cardMeta}>
                <span className={styles.cardTitle}>{item.title}</span>
                <span className={styles.cardSub}>
                  {item.stats.removedComponents} pockets ·{" "}
                  {item.stats.removedPixels} px · {item.stats.frameCount}f
                </span>
              </div>
            </button>
          ))}
        </div>
      ) : null}

      <Dialog
        content={
          selected && (
            <div className={styles.compareStack}>
              <Flex align="center" justify="between" wrap="wrap">
                <Flex gap="2">
                  {(["meadow", "dark", "checker"] as const).map((mode) => (
                    <Button
                      color={backdrop === mode ? undefined : "gray"}
                      key={mode}
                      onClick={() => setBackdrop(mode)}
                      variant={backdrop === mode ? "solid" : "outline"}
                    >
                      {BACKDROP_LABELS[mode]}
                    </Button>
                  ))}
                </Flex>
                <a
                  download={`${selected.title.replace(/\s+/g, "-").toLowerCase()}.png`}
                  href={selected.afterUrl}
                >
                  <Button color="gray" variant="outline">
                    <Download size={14} />
                    Download PNG
                  </Button>
                </a>
              </Flex>

              <div className={styles.compareGrid}>
                <div className={styles.comparePane}>
                  <div className={styles.compareHeader}>Before</div>
                  <div className={`${styles.compareStage} ${stageClassName}`}>
                    {/* biome-ignore lint/performance/noImgElement: original uploaded sprite */}
                    <img
                      alt={`${selected.title} before cleanup`}
                      className={styles.compareImage}
                      src={selected.beforeUrl}
                    />
                  </div>
                </div>
                <div className={styles.comparePane}>
                  <div className={styles.compareHeader}>After</div>
                  <div className={`${styles.compareStage} ${stageClassName}`}>
                    {/* biome-ignore lint/performance/noImgElement: cleaned transparent sprite */}
                    <img
                      alt={`${selected.title} after cleanup`}
                      className={styles.compareImage}
                      src={selected.afterUrl}
                    />
                  </div>
                </div>
              </div>

              <div className={styles.statsRow}>
                <span>Removed pockets: {selected.stats.removedComponents}</span>
                <span>Removed pixels: {selected.stats.removedPixels}</span>
                <span>Defringed pixels: {selected.stats.fringedPixels}</span>
                <span>Frames: {selected.stats.frameCount}</span>
                <span>Preset: {selected.options.preset}</span>
              </div>
            </div>
          )
        }
        description={
          selected
            ? `${selected.frameWidth}×${selected.frameHeight} px per frame · ${selected.options.defringePasses} defringe passes`
            : undefined
        }
        isOpen={selected !== null}
        onToggleOpen={(open) => {
          if (!open) setSelected(null);
        }}
        title={selected?.title ?? "Cutout cleanup"}
        width="min(96vw, 900px)"
      />
    </div>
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
  session: readonly CutoutCleanupAsset[],
  stored: readonly CutoutCleanupAsset[],
): CutoutCleanupAsset[] {
  const seen = new Set<string>();
  const merged: CutoutCleanupAsset[] = [];
  for (const asset of [...session, ...stored]) {
    if (seen.has(asset.id)) continue;
    seen.add(asset.id);
    merged.push(asset);
  }
  return merged;
}
