"use client";

import {
  isServiceError,
  type ListWeaponAttacksResponse,
  WEAPON_ATTACK_PROVIDERS,
  WEAPON_ATTACK_STYLES,
  type WeaponAttackAsset,
  type WeaponAttackProvider,
  type WeaponAttackStyle,
} from "@resync-game-framework/api";
import { Pause, Play, Upload, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Button, Dialog, Flex } from "@/lib/radix";
import { useClientServiceCallers } from "@/services/clientServiceCallers";
import sharedStyles from "./Assets.module.scss";
import { CopyableError } from "./CopyableError";
import styles from "./WeaponAttackPanel.module.scss";

interface WeaponAttackPanelProps {
  error: string | null;
  isLoading: boolean;
  result: ListWeaponAttacksResponse | null;
}

/**
 * Workshop panel for uploading one static weapon drawing, choosing an attack
 * style (`thrust`, `slash`, `strike`, `ranged`, or `beam`), generating active
 * in-game attack sprites + VFX + a 3-frame attack strip, and previewing them live.
 * @param props - List loading state and stored weapon attack packages
 */
export function WeaponAttackPanel({
  error,
  isLoading,
  result,
}: WeaponAttackPanelProps) {
  const { clientServiceCallers } = useClientServiceCallers();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [sourceDataUrl, setSourceDataUrl] = useState<string | null>(null);
  const [sourceLabel, setSourceLabel] = useState("");
  const [title, setTitle] = useState("");
  const [notes, setNotes] = useState("");
  const [weaponStyle, setWeaponStyle] = useState<WeaponAttackStyle>("thrust");
  const [provider, setProvider] = useState<WeaponAttackProvider>("gemini");
  const [submitting, setSubmitting] = useState(false);
  const [activeGenerationId, setActiveGenerationId] = useState<string | null>(
    null,
  );
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [sessionAssets, setSessionAssets] = useState<WeaponAttackAsset[]>([]);
  const [selected, setSelected] = useState<WeaponAttackAsset | null>(null);
  const [isPlaying, setIsPlaying] = useState(true);
  const [scrubIndex, setScrubIndex] = useState(0);
  const [backdrop, setBackdrop] = useState<"checker" | "meadow">("meadow");

  const storedAssets = result?.weaponAttacks ?? [];
  const allAssets = useMemo(
    () => mergeUniqueAssets(sessionAssets, storedAssets),
    [sessionAssets, storedAssets],
  );

  useEffect(() => {
    if (!selected || !isPlaying) return;
    const duration = selected.stripDurationsMs[scrubIndex] ?? 100;
    const pauseMs =
      scrubIndex === selected.stripFrameCount - 1 ? 420 : duration;
    const timer = window.setTimeout(() => {
      setScrubIndex((prev) => (prev + 1) % selected.stripFrameCount);
    }, pauseMs);
    return () => window.clearTimeout(timer);
  }, [selected, isPlaying, scrubIndex]);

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
      setSubmitError("Upload a weapon drawing (PNG, JPEG, or WebP) first.");
      return;
    }
    const generationId = crypto.randomUUID();
    setSubmitting(true);
    setActiveGenerationId(generationId);
    setSubmitError(null);
    try {
      const response = await clientServiceCallers.weaponAttack.generate({
        generationId,
        prompt: notes.trim() === "" ? undefined : notes.trim(),
        provider,
        sourceImageDataUrl: sourceDataUrl,
        title: title.trim() === "" ? undefined : title.trim(),
        weaponStyle,
      });
      if (isServiceError(response)) {
        setSubmitError(response.message);
        return;
      }
      setSessionAssets((previous) => [response, ...previous]);
      setSelected(response);
      setScrubIndex(0);
      setIsPlaying(true);
    } finally {
      setSubmitting(false);
      setActiveGenerationId(null);
    }
  };

  const handleCancel = async () => {
    if (!activeGenerationId) return;
    await clientServiceCallers.weaponAttack.cancel({
      generationId: activeGenerationId,
    });
  };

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
                alt="Weapon source preview"
                className={styles.dropzonePreview}
                src={sourceDataUrl}
              />
              <span className={styles.dropzoneLabel}>{sourceLabel}</span>
              <button
                aria-label="Clear weapon drawing"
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
                Drop a weapon drawing
              </span>
              <span className={styles.dropzoneHint}>
                PNG, JPEG, or WebP · kept untouched as the icon
              </span>
            </>
          )}
        </label>

        <div className={styles.fields}>
          <div className={styles.fieldRow}>
            <label className={styles.label}>
              Weapon title
              <input
                className={styles.input}
                onChange={(event) => setTitle(event.target.value)}
                placeholder="e.g. Flint Twig Spear"
                type="text"
                value={title}
              />
            </label>
            <label className={styles.label}>
              Provider
              <select
                className={styles.select}
                onChange={(event) =>
                  setProvider(event.target.value as WeaponAttackProvider)
                }
                value={provider}
              >
                {WEAPON_ATTACK_PROVIDERS.map((entry) => (
                  <option key={entry} value={entry}>
                    {entry === "gemini" ? "Gemini" : "OpenAI"}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className={styles.label}>
            Attack style
            <div className={styles.stylePills}>
              {WEAPON_ATTACK_STYLES.map((style) => (
                <button
                  className={`${styles.stylePill} ${weaponStyle === style ? styles.stylePillActive : ""}`}
                  key={style}
                  onClick={() => setWeaponStyle(style)}
                  type="button"
                >
                  {style}
                </button>
              ))}
            </div>
          </div>

          <label className={styles.label}>
            Notes (optional)
            <textarea
              className={styles.textarea}
              onChange={(event) => setNotes(event.target.value)}
              placeholder="Optional material, motion feel, or game notes (e.g. The Wanderers starter spear)"
              value={notes}
            />
          </label>

          {submitError ? <CopyableError message={submitError} /> : null}

          <Flex gap="2" wrap="wrap">
            <Button
              disabled={submitting || !sourceDataUrl}
              onClick={() => void handleGenerate()}
            >
              {submitting ? "Generating attack kit..." : "Generate attack kit"}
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
        <p className={sharedStyles.empty}>Loading weapon attack kits…</p>
      ) : allAssets.length === 0 ? (
        <p className={sharedStyles.empty}>
          No weapon attack kits yet. Upload one static weapon drawing above to
          generate its active held pose, attack frame, VFX overlay, and 3-frame
          attack strip.
        </p>
      ) : (
        <div className={styles.grid}>
          {allAssets.map((asset) => (
            <button
              className={styles.card}
              key={asset.id}
              onClick={() => {
                setSelected(asset);
                setScrubIndex(0);
                setIsPlaying(true);
              }}
              type="button"
            >
              <div className={styles.cardPreview}>
                <img
                  alt={`${asset.title} icon`}
                  className={styles.cardIconThumb}
                  src={asset.iconUrl}
                />
                <img
                  alt={`${asset.title} active attack`}
                  className={styles.cardAttackThumb}
                  src={asset.attackUrl}
                />
              </div>
              <div className={styles.cardBody}>
                <span className={styles.cardTitle}>{asset.title}</span>
                <span className={styles.cardMeta}>
                  {asset.weaponStyle} · {asset.provider}
                </span>
              </div>
            </button>
          ))}
        </div>
      )}

      <Dialog
        content={
          selected ? (
            <Flex direction="column" gap="4">
              <div
                className={`${styles.stage} ${backdrop === "meadow" ? styles.stageMeadow : ""}`}
              >
                <div
                  className={styles.stripViewport}
                  style={{
                    backgroundImage: `url("${selected.attackStripUrl}")`,
                    backgroundPositionX: `${-scrubIndex * 420}px`,
                    backgroundSize: `${selected.stripFrameCount * 420}px 210px`,
                    height: 210,
                    width: 420,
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
                  aria-label="Attack frame scrubber"
                  className={styles.scrubber}
                  max={selected.stripFrameCount - 1}
                  min={0}
                  onChange={(event) => {
                    setIsPlaying(false);
                    setScrubIndex(Number(event.target.value));
                  }}
                  type="range"
                  value={scrubIndex}
                />
                <span className={styles.cardMeta}>
                  Frame {scrubIndex + 1} / {selected.stripFrameCount}
                </span>
              </div>

              <div className={styles.variantGrid}>
                <div className={styles.variantTile}>
                  <img
                    alt="Original icon"
                    className={styles.variantImg}
                    src={selected.iconUrl}
                  />
                  <span className={styles.variantLabel}>Icon (original)</span>
                </div>
                <div className={styles.variantTile}>
                  <img
                    alt="Held horizontal sprite"
                    className={styles.variantImg}
                    src={selected.heldUrl}
                  />
                  <span className={styles.variantLabel}>Held / Ready</span>
                </div>
                <div className={styles.variantTile}>
                  <img
                    alt="Active attack frame"
                    className={styles.variantImg}
                    src={selected.attackUrl}
                  />
                  <span className={styles.variantLabel}>Active Attack</span>
                </div>
                <div className={styles.variantTile}>
                  <img
                    alt="Isolated VFX overlay"
                    className={styles.variantImg}
                    src={selected.effectUrl}
                  />
                  <span className={styles.variantLabel}>Attack VFX</span>
                </div>
              </div>
            </Flex>
          ) : null
        }
        description={
          selected
            ? `${selected.weaponStyle} · ${selected.stripFrameCount}-frame attack strip · ${selected.provider}`
            : undefined
        }
        isOpen={selected !== null}
        onToggleOpen={(open) => {
          if (!open) setSelected(null);
        }}
        title={selected?.title ?? "Weapon Attack Kit"}
        width="min(96vw, 760px)"
      />
    </div>
  );
}

function mergeUniqueAssets(
  session: WeaponAttackAsset[],
  stored: WeaponAttackAsset[],
): WeaponAttackAsset[] {
  const seen = new Set<string>();
  const merged: WeaponAttackAsset[] = [];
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
