"use client";

import { Check, Copy } from "lucide-react";
import { useMemo, useState } from "react";
import { Button, Dialog, Flex } from "@/lib/radix";
import styles from "./EnvironmentPanel.module.scss";
import {
  buildEnvironmentCatalog,
  type EnvironmentCatalogEntry,
  type EnvironmentCategoryKey,
  PENDING_ENVIRONMENT_SLOTS,
} from "./environmentCatalog";

type CategoryFilter = "all" | EnvironmentCategoryKey;
type StageBackdrop = "parchment" | "checker" | "dark";

const CATEGORY_FILTERS: ReadonlyArray<{ id: CategoryFilter; label: string }> = [
  { id: "all", label: "All" },
  { id: "pickups", label: "Pickups & Shrines" },
  { id: "sanctum", label: "Sanctum" },
  { id: "mossroot", label: "Mossroot Hollow" },
  { id: "tower", label: "Tower" },
  { id: "portals", label: "Portals & UI" },
];

const CATEGORY_LABELS: Record<EnvironmentCategoryKey, string> = {
  mossroot: "Mossroot",
  pickups: "Pickup",
  portals: "Portal / UI",
  sanctum: "Sanctum",
  tower: "Tower",
};

const BACKDROPS: ReadonlyArray<{ id: StageBackdrop; label: string }> = [
  { id: "parchment", label: "Parchment" },
  { id: "checker", label: "Checker" },
  { id: "dark", label: "Dark" },
];

/**
 * Inspectable gallery panel showcasing every shipped environmental pickup,
 * shrine, flora cluster, terrain tile, portal, and prop for The Wanderers.
 */
export function EnvironmentPanel() {
  const [category, setCategory] = useState<CategoryFilter>("all");
  const [backdrop, setBackdrop] = useState<StageBackdrop>("checker");
  const [selected, setSelected] = useState<EnvironmentCatalogEntry | null>(
    null,
  );
  const [copiedPath, setCopiedPath] = useState(false);

  const catalog = useMemo(() => buildEnvironmentCatalog(), []);
  const filtered = useMemo(
    () =>
      category === "all"
        ? catalog
        : catalog.filter((entry) => entry.category === category),
    [catalog, category],
  );
  const pendingFiltered = useMemo(
    () =>
      category === "all"
        ? PENDING_ENVIRONMENT_SLOTS
        : PENDING_ENVIRONMENT_SLOTS.filter(
            (slot) => slot.category === category,
          ),
    [category],
  );

  const handleCopyPath = async (path: string) => {
    try {
      await navigator.clipboard.writeText(path);
      setCopiedPath(true);
      window.setTimeout(() => setCopiedPath(false), 1600);
    } catch {
      setCopiedPath(false);
    }
  };

  return (
    <div className={styles.panel}>
      <div className={styles.headerRow}>
        <p className={styles.summary}>
          {filtered.length} of {catalog.length} environment & pickup assets in
          The Wanderers
        </p>
        <fieldset aria-label="Backdrop switcher" className={styles.filterRow}>
          {BACKDROPS.map((option) => (
            <button
              className={styles.filterPill}
              data-active={backdrop === option.id}
              key={option.id}
              onClick={() => setBackdrop(option.id)}
              type="button"
            >
              {option.label}
            </button>
          ))}
        </fieldset>
      </div>

      <fieldset
        aria-label="Environment category filters"
        className={styles.filterRow}
      >
        {CATEGORY_FILTERS.map((filter) => (
          <button
            className={styles.filterPill}
            data-active={category === filter.id}
            key={filter.id}
            onClick={() => setCategory(filter.id)}
            type="button"
          >
            {filter.label}
          </button>
        ))}
      </fieldset>

      <div className={styles.cardGrid}>
        {filtered.map((entry) => (
          <button
            className={styles.card}
            key={entry.id}
            onClick={() => {
              setCopiedPath(false);
              setSelected(entry);
            }}
            type="button"
          >
            <div className={styles.stage} data-backdrop={backdrop}>
              <span className={styles.categoryBadge}>
                {CATEGORY_LABELS[entry.category]}
              </span>
              {/* biome-ignore lint/performance/noImgElement: direct static asset inspection preview */}
              <img
                alt={entry.label}
                className={styles.previewImage}
                loading="lazy"
                src={entry.url}
              />
            </div>
            <div className={styles.cardBody}>
              <p className={styles.cardTitle}>{entry.label}</p>
              <p className={styles.cardSubtitle}>{entry.subtitle}</p>
            </div>
          </button>
        ))}
      </div>

      {pendingFiltered.length > 0 && (
        <section>
          <div className={styles.sectionHeading}>
            <h3>Awaiting custom art</h3>
            <span>{pendingFiltered.length} remaining</span>
          </div>
          <div className={styles.pendingList}>
            {pendingFiltered.map((slot) => (
              <div className={styles.pendingCard} key={slot.id}>
                <p className={styles.pendingTitle}>{slot.label}</p>
                <p className={styles.pendingDetail}>{slot.detail}</p>
              </div>
            ))}
          </div>
        </section>
      )}

      <Dialog
        className={styles.dialogContent}
        content={
          selected ? (
            <Flex direction="column" gap="3">
              <div className={styles.filterRow}>
                {BACKDROPS.map((option) => (
                  <button
                    className={styles.filterPill}
                    data-active={backdrop === option.id}
                    key={option.id}
                    onClick={() => setBackdrop(option.id)}
                    type="button"
                  >
                    {option.label}
                  </button>
                ))}
              </div>
              <div className={styles.dialogStage} data-backdrop={backdrop}>
                {/* biome-ignore lint/performance/noImgElement: full-size static asset inspection */}
                <img
                  alt={selected.label}
                  className={styles.dialogImage}
                  src={selected.url}
                />
              </div>
              <div className={styles.pathBox}>{selected.url}</div>
              <Flex gap="2" justify="end">
                <Button
                  onClick={() => void handleCopyPath(selected.url)}
                  variant="soft"
                >
                  {copiedPath ? <Check size={14} /> : <Copy size={14} />}
                  {copiedPath ? "Copied" : "Copy path"}
                </Button>
                <Button onClick={() => setSelected(null)}>Close</Button>
              </Flex>
            </Flex>
          ) : null
        }
        description={selected?.subtitle ?? ""}
        isOpen={Boolean(selected)}
        onToggleOpen={(open) => {
          if (!open) setSelected(null);
        }}
        title={selected?.label ?? "Environment asset"}
        width="560px"
      />
    </div>
  );
}
