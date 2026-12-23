/** @jsxRuntime automatic */
/** @jsxImportSource react */
"use client";

import { Crosshair, Gem, MapPin, Sparkles, Swords, Zap } from "lucide-react";
import { useMemo, useState } from "react";
import { getWeaponIconSrc } from "../data/weaponVisualSet";
import {
  WEAPON_BASE_LIST,
  WEAPON_FAMILY_META,
  WEAPON_GEM_LIST,
  type WeaponBaseDefinition,
  type WeaponBaseFamily,
  type WeaponGemDefinition,
} from "../logic/weaponGems";
import panelStyles from "./PowerLabWeaponGemPanel.module.scss";
import { FacetedGemIcon } from "./WeaponForgeModal";

type SummonMode = "gems" | "weapons";
type WeaponFamilyFilter = "all" | WeaponBaseFamily;
type GemFamilyFilter = "all" | "elemental" | WeaponBaseFamily;

interface PowerLabWeaponGemPanelProps {
  disabled?: boolean;
  onDropGemInWorld: (gem: WeaponGemDefinition) => void;
  onDropWeaponInWorld: (weapon: WeaponBaseDefinition) => void;
  onGrantGemToPouch?: (gem: WeaponGemDefinition) => void;
  onGrantWeaponToForge?: (weapon: WeaponBaseDefinition) => void;
  onOpenWeaponForge?: () => void;
}

/**
 * Renders the family glyph for a base weapon card.
 */
function WeaponFamilyIcon({ family }: { family: WeaponBaseFamily }) {
  if (family === "melee") return <Swords aria-hidden="true" size={16} />;
  if (family === "ranged") return <Zap aria-hidden="true" size={16} />;
  return <Crosshair aria-hidden="true" size={16} />;
}

/**
 * Power Lab panel for summoning Base Weapons (Melee, Ranged, Beam) and
 * installable Gems separately — either dropping glowing world pickups right in
 * front of the player or adding them directly into the Weapon Forge / Gem Pouch.
 * @param props - Summon callbacks, optional Forge shortcut, and preview-only disable flag
 * @returns Separate Weapons & Gems summoner workspace
 */
export function PowerLabWeaponGemPanel({
  disabled = false,
  onDropGemInWorld,
  onDropWeaponInWorld,
  onOpenWeaponForge,
}: PowerLabWeaponGemPanelProps) {
  const [mode, setMode] = useState<SummonMode>("weapons");
  const [weaponFilter, setWeaponFilter] = useState<WeaponFamilyFilter>("all");
  const [gemFilter, setGemFilter] = useState<GemFamilyFilter>("all");
  const [query, setQuery] = useState("");

  const normalizedQuery = query.trim().toLowerCase();

  const filteredWeapons = useMemo(() => {
    return WEAPON_BASE_LIST.filter((w) => {
      if (weaponFilter !== "all" && w.family !== weaponFilter) return false;
      if (!normalizedQuery) return true;
      return (
        w.name.toLowerCase().includes(normalizedQuery) ||
        w.description.toLowerCase().includes(normalizedQuery) ||
        w.family.includes(normalizedQuery)
      );
    });
  }, [normalizedQuery, weaponFilter]);

  const filteredGems = useMemo(() => {
    return WEAPON_GEM_LIST.filter((g) => {
      if (gemFilter === "elemental" && g.kind !== "status") return false;
      if (
        (gemFilter === "melee" ||
          gemFilter === "ranged" ||
          gemFilter === "beam") &&
        (g.kind === "status" || !g.compatibleFamilies.includes(gemFilter))
      ) {
        return false;
      }
      if (!normalizedQuery) return true;
      return (
        g.name.toLowerCase().includes(normalizedQuery) ||
        g.description.toLowerCase().includes(normalizedQuery) ||
        g.key.toLowerCase().includes(normalizedQuery)
      );
    });
  }, [gemFilter, normalizedQuery]);

  return (
    <div className={panelStyles.panel}>
      <div className={panelStyles.modeTabs}>
        <div className={panelStyles.segmented} role="tablist">
          <button
            aria-selected={mode === "weapons"}
            className={panelStyles.modeBtn}
            data-active={mode === "weapons"}
            onClick={() => {
              setMode("weapons");
              setQuery("");
            }}
            role="tab"
            type="button"
          >
            <Swords aria-hidden="true" size={15} />
            Summon Weapons ({WEAPON_BASE_LIST.length})
          </button>
          <button
            aria-selected={mode === "gems"}
            className={panelStyles.modeBtn}
            data-active={mode === "gems"}
            onClick={() => {
              setMode("gems");
              setQuery("");
            }}
            role="tab"
            type="button"
          >
            <Gem aria-hidden="true" size={15} />
            Summon Gems ({WEAPON_GEM_LIST.length})
          </button>
        </div>

        {onOpenWeaponForge ? (
          <button
            className={panelStyles.forgeShortcutBtn}
            onClick={onOpenWeaponForge}
            type="button"
          >
            <Sparkles aria-hidden="true" size={14} />
            Open Weapons [V]
          </button>
        ) : null}
      </div>

      {mode === "weapons" ? (
        <>
          <div className={panelStyles.toolbar}>
            <div className={panelStyles.filterGroup}>
              {(
                [
                  ["all", "All Weapons"],
                  ["melee", "Melee"],
                  ["ranged", "Ranged"],
                  ["beam", "Beam"],
                ] as const
              ).map(([key, label]) => (
                <button
                  aria-pressed={weaponFilter === key}
                  className={panelStyles.filterChip}
                  data-active={weaponFilter === key}
                  key={key}
                  onClick={() => setWeaponFilter(key)}
                  type="button"
                >
                  {label}
                </button>
              ))}
            </div>
            <input
              aria-label="Filter base weapons"
              className={panelStyles.searchInput}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search weapons..."
              type="search"
              value={query}
            />
          </div>

          <div className={panelStyles.cardGrid}>
            {filteredWeapons.map((weapon) => {
              const fam = WEAPON_FAMILY_META[weapon.family];
              const customIconSrc = getWeaponIconSrc(weapon.weaponKey);
              return (
                <article className={panelStyles.card} key={weapon.id}>
                  <div className={panelStyles.cardHead}>
                    <span
                      className={panelStyles.weaponBadge}
                      style={{
                        backgroundColor: customIconSrc
                          ? "#fffdf8"
                          : weapon.color,
                      }}
                    >
                      {customIconSrc ? (
                        // biome-ignore lint/performance/noImgElement: static hand-drawn weapon icon under public/the-wanderers/weapons/
                        <img
                          alt=""
                          aria-hidden="true"
                          height={28}
                          src={customIconSrc}
                          style={{ objectFit: "contain" }}
                          width={28}
                        />
                      ) : (
                        <WeaponFamilyIcon family={weapon.family} />
                      )}
                    </span>
                    <div className={panelStyles.cardTitle}>
                      <strong>{weapon.name}</strong>
                      <small>
                        {fam.label} · 3 Sockets · {weapon.tagline}
                      </small>
                    </div>
                  </div>
                  <p className={panelStyles.cardDesc}>{weapon.description}</p>
                  <div className={panelStyles.cardActions}>
                    <button
                      className={panelStyles.dropBtn}
                      disabled={disabled}
                      onClick={() => onDropWeaponInWorld(weapon)}
                      type="button"
                    >
                      <MapPin aria-hidden="true" size={13} />
                      Drop in World
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        </>
      ) : (
        <>
          <div className={panelStyles.toolbar}>
            <div className={panelStyles.filterGroup}>
              {(
                [
                  ["all", "All Gems"],
                  ["melee", "Melee"],
                  ["ranged", "Ranged"],
                  ["beam", "Beam"],
                  ["elemental", "Elemental (Any)"],
                ] as const
              ).map(([key, label]) => (
                <button
                  aria-pressed={gemFilter === key}
                  className={panelStyles.filterChip}
                  data-active={gemFilter === key}
                  key={key}
                  onClick={() => setGemFilter(key)}
                  type="button"
                >
                  {label}
                </button>
              ))}
            </div>
            <input
              aria-label="Filter gems"
              className={panelStyles.searchInput}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search gems..."
              type="search"
              value={query}
            />
          </div>

          <div className={panelStyles.cardGrid}>
            {filteredGems.map((gem) => (
              <article className={panelStyles.card} key={gem.id}>
                <div className={panelStyles.cardHead}>
                  <FacetedGemIcon color={gem.color} cut={gem.cut} size={32} />
                  <div className={panelStyles.cardTitle}>
                    <strong>{gem.name}</strong>
                    <small>{gem.compatibleFamilies.join(" / ")}</small>
                  </div>
                </div>
                <p className={panelStyles.cardDesc}>{gem.tagline}</p>
                <div className={panelStyles.familyTagRow}>
                  {gem.compatibleFamilies.length === 3 ? (
                    <span className={panelStyles.familyTag}>Any Weapon</span>
                  ) : (
                    gem.compatibleFamilies.map((f) => (
                      <span className={panelStyles.familyTag} key={f}>
                        {f}
                      </span>
                    ))
                  )}
                </div>
                <div className={panelStyles.cardActions}>
                  <button
                    className={panelStyles.dropBtn}
                    disabled={disabled}
                    onClick={() => onDropGemInWorld(gem)}
                    type="button"
                  >
                    <MapPin aria-hidden="true" size={13} />
                    Drop in World
                  </button>
                </div>
              </article>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
