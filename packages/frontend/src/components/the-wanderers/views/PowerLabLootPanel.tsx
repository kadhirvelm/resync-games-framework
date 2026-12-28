/** @jsxRuntime automatic */
/** @jsxImportSource react */
"use client";

import {
  Backpack,
  Coins,
  Crown,
  Dices,
  FlaskConical,
  Gem,
  Leaf,
  MapPin,
  Package,
  Search,
  Sparkles,
} from "lucide-react";
import { useMemo, useState } from "react";
import { getMaterialIconUrl } from "../data/materialVisualSet";
import {
  type BackpackItemCategory,
  type BackpackItemDefinition,
  ITEM_CATEGORY_LABELS,
  ITEM_RARITY_COLORS,
} from "../logic/inventory";
import { WILDS_LOOT_CATALOG } from "../logic/wildsLoot";
import styles from "./PowerLabLootPanel.module.scss";

type LootFilter = "all" | "valuable" | "ingredient" | "consumable";

interface PowerLabLootPanelProps {
  disabled?: boolean;
  onDropItemInWorld: (item: BackpackItemDefinition, quantity: number) => void;
  onGrantItemToPack: (item: BackpackItemDefinition, quantity: number) => void;
  onOpenPack?: () => void;
  onSpawnRandomBundle: (count: number, category?: BackpackItemCategory) => void;
  zone: "home" | "wilds";
}

const FILTER_OPTIONS: ReadonlyArray<{ id: LootFilter; label: string }> = [
  { id: "all", label: "All" },
  { id: "valuable", label: "Treasures" },
  { id: "ingredient", label: "Materials" },
  { id: "consumable", label: "Consumables" },
];

const QUANTITY_OPTIONS = [1, 3, 5] as const;

/**
 * Renders the icon corresponding to a loot item's category.
 */
function LootCategoryIcon({ category }: { category: BackpackItemCategory }) {
  switch (category) {
    case "valuable":
      return <Crown aria-hidden="true" size={14} />;
    case "gem":
      return <Gem aria-hidden="true" size={14} />;
    case "ingredient":
      return <Leaf aria-hidden="true" size={14} />;
    case "consumable":
      return <FlaskConical aria-hidden="true" size={14} />;
    default:
      return <Package aria-hidden="true" size={14} />;
  }
}

/**
 * Admin / Power Lab panel for spawning curated Wilds treasures, supplies, and
 * consumables either physically on the ground (works inside Haven Town and the
 * Wilds) or directly into the player's Pack.
 * @param props - Spawn callbacks, active zone, and disabled guard
 * @returns Loot & Supplies spawner panel
 */
export function PowerLabLootPanel({
  disabled = false,
  onDropItemInWorld,
  onGrantItemToPack,
  onOpenPack,
  onSpawnRandomBundle,
  zone,
}: PowerLabLootPanelProps) {
  const [filter, setFilter] = useState<LootFilter>("all");
  const [search, setSearch] = useState("");
  const [quantity, setQuantity] = useState<number>(1);

  const visibleItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return WILDS_LOOT_CATALOG.filter((item) => {
      if (filter !== "all" && item.category !== filter) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.tags?.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [filter, search]);

  const dropLabel = zone === "home" ? "Drop in Town" : "Drop Nearby";

  return (
    <div className={styles.root}>
      <div className={styles.banner}>
        <div className={styles.bannerInfo}>
          <strong>
            <Sparkles aria-hidden="true" size={15} />
            Wilds Treasures &amp; Supplies Spawner
          </strong>
          <span>
            {zone === "home"
              ? "Currently in Haven Town — dropped items appear right on the town ground so you can pick them up and stash them in the Storage Chest."
              : "Currently in the Wilds — drop treasures nearby or send them straight into your Pack."}
          </span>
        </div>
        {onOpenPack ? (
          <button
            className={styles.openPackBtn}
            onClick={onOpenPack}
            type="button"
          >
            <Backpack aria-hidden="true" size={14} />
            Open Pack
          </button>
        ) : null}
      </div>

      {/* Quick Random Spawners */}
      <section className={styles.randomRow}>
        <button
          className={styles.randomPrimaryBtn}
          disabled={disabled}
          onClick={() => onSpawnRandomBundle(1)}
          type="button"
        >
          <Dices aria-hidden="true" size={14} />
          Spawn 1 Random Item
        </button>
        <button
          className={styles.randomPrimaryBtn}
          disabled={disabled}
          onClick={() => onSpawnRandomBundle(5)}
          type="button"
        >
          <Dices aria-hidden="true" size={14} />
          Spawn 5 Random Items
        </button>
        <button
          className={styles.randomSecondaryBtn}
          disabled={disabled}
          onClick={() => onSpawnRandomBundle(1, "valuable")}
          type="button"
        >
          <Gem aria-hidden="true" size={13} />
          Random Treasure
        </button>
        <button
          className={styles.randomSecondaryBtn}
          disabled={disabled}
          onClick={() => onSpawnRandomBundle(1, "ingredient")}
          type="button"
        >
          <Leaf aria-hidden="true" size={13} />
          Random Supply
        </button>
        <button
          className={styles.randomSecondaryBtn}
          disabled={disabled}
          onClick={() => onSpawnRandomBundle(1, "consumable")}
          type="button"
        >
          <FlaskConical aria-hidden="true" size={13} />
          Random Consumable
        </button>
      </section>

      {/* Filter & Quantity Controls */}
      <div className={styles.controlsBar}>
        <div className={styles.filterGroup}>
          {FILTER_OPTIONS.map((opt) => (
            <button
              aria-pressed={filter === opt.id}
              className={styles.filterChip}
              data-active={filter === opt.id}
              key={opt.id}
              onClick={() => setFilter(opt.id)}
              type="button"
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div className={styles.rightControls}>
          <div className={styles.qtyGroup}>
            <span>Qty:</span>
            {QUANTITY_OPTIONS.map((q) => (
              <button
                aria-pressed={quantity === q}
                className={styles.qtyChip}
                data-active={quantity === q}
                key={q}
                onClick={() => setQuantity(q)}
                type="button"
              >
                ×{q}
              </button>
            ))}
          </div>

          <label className={styles.searchWrap}>
            <Search aria-hidden="true" size={13} />
            <input
              aria-label="Filter loot items"
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search items…"
              type="search"
              value={search}
            />
          </label>
        </div>
      </div>

      {/* Item Catalog Grid */}
      <div className={styles.grid}>
        {visibleItems.map((item) => {
          const accent =
            item.color ?? ITEM_RARITY_COLORS[item.rarity ?? "common"];
          return (
            <article
              className={styles.itemCard}
              key={item.id}
              style={{ borderLeftColor: accent }}
            >
              <div className={styles.itemTop}>
                <div className={styles.itemNameRow}>
                  <span
                    className={styles.iconPill}
                    style={{ backgroundColor: `${accent}22`, color: accent }}
                  >
                    {getMaterialIconUrl(item.id) ? (
                      // biome-ignore lint/performance/noImgElement: lightweight static hand-drawn item icon
                      <img
                        alt={item.name}
                        height={20}
                        src={getMaterialIconUrl(item.id)}
                        style={{
                          height: 20,
                          objectFit: "contain",
                          width: 20,
                        }}
                        width={20}
                      />
                    ) : (
                      <LootCategoryIcon category={item.category} />
                    )}
                  </span>
                  <strong>{item.name}</strong>
                </div>
                <span className={styles.priceBadge}>
                  <Coins aria-hidden="true" size={11} />
                  {item.baseValue ?? 0}g
                </span>
              </div>

              <p className={styles.itemDesc}>{item.description}</p>

              <div className={styles.itemBottom}>
                <span className={styles.metaTag}>
                  {ITEM_CATEGORY_LABELS[item.category]}
                </span>
                <div className={styles.itemActions}>
                  <button
                    className={styles.dropBtn}
                    disabled={disabled}
                    onClick={() => onDropItemInWorld(item, quantity)}
                    type="button"
                  >
                    <MapPin aria-hidden="true" size={12} />
                    {dropLabel}
                  </button>
                  <button
                    className={styles.grantBtn}
                    disabled={disabled}
                    onClick={() => onGrantItemToPack(item, quantity)}
                    type="button"
                  >
                    <Backpack aria-hidden="true" size={12} />+ Pack
                  </button>
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
