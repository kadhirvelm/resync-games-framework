"use client";

import { Check, Gem, Shield, Sparkles, Swords } from "lucide-react";
import { type CSSProperties, useMemo } from "react";
import type { GameplayState } from "../logic/gameplayTypes";
import {
  createSanctumArmoryNpcDefinition,
  createSanctumGemPedestalNpcDefinition,
  createSanctumRelicPedestalNpcDefinition,
} from "../logic/homeTown";
import {
  buildSanctumStarterWeapon,
  getAvailableSanctumGems,
  getAvailableSanctumRelics,
  getAvailableSanctumWeapons,
  getMetaProgressionState,
  SANCTUM_RELIC_CATALOG,
  WEAPON_FAMILY_LABELS,
} from "../logic/metaProgression";
import { createNpcInstance } from "../logic/npc";
import {
  checkGemCompatibilityForWeapon,
  getWeaponBaseById,
  MAX_WEAPON_GEM_SOCKETS,
} from "../logic/weaponGems";
import styles from "./MetaStations.module.scss";
import { NpcDialogShell } from "./NpcDialogShell";
import npcStyles from "./NpcInteractionModal.module.scss";
import { FacetedGemIcon } from "./WeaponForgeModal";
import { WeaponIllustration } from "./WeaponIllustration";

export type SanctumLoadoutTab = "gem" | "relic" | "weapon";

interface SanctumLoadoutModalProps {
  gameplay: GameplayState;
  mode: SanctumLoadoutTab;
  onAddGem: (gemId: string) => void;
  onClose: () => void;
  onRemoveGem: (socketIndex: number) => void;
  onSelectRelic: (relicId: string | null) => void;
  onSelectWeapon: (weaponBaseId: string) => void;
  statusMessage?: string | null;
}

interface SanctumGemCardState {
  isEnabled: boolean;
  cardClassName: string;
  subLabel: string;
  title: string;
}

/**
 * Resolves display labels, styling, and socketability for one crafted gem card
 * inside the Gem Altar modal.
 * @param params - Socket state, compatibility result, and active weapon name
 * @returns Normalized presentation metadata for the gem card
 */
function resolveSanctumGemCardState(params: {
  activeWeaponName: string;
  alreadySocketed: boolean;
  compatAllowed: boolean;
  compatReason?: string;
  full: boolean;
  tagline: string;
}): SanctumGemCardState {
  if (params.alreadySocketed) {
    return {
      cardClassName: `${styles.slotCard} ${styles.slotCardSelected}`,
      isEnabled: true,
      subLabel: "Click to remove",
      title: "Remove from your starting weapon",
    };
  }
  if (params.compatAllowed && !params.full) {
    return {
      cardClassName: styles.slotCard ?? "",
      isEnabled: true,
      subLabel: params.tagline,
      title: `Socket onto ${params.activeWeaponName}`,
    };
  }
  return {
    cardClassName: `${styles.slotCard} ${styles.slotCardLocked}`,
    isEnabled: false,
    subLabel: params.full ? "Full" : "Incompatible",
    title: params.compatReason ?? "Sockets full",
  };
}

/**
 * Resolves station metadata (title, subtitle, role badge, NPC id/definition,
 * emote icon) for one of the three discrete pre-run loadout stations.
 */
function resolveStationMeta(
  mode: SanctumLoadoutTab,
  socketedCount: number,
  gameplay: GameplayState,
) {
  if (mode === "gem") {
    const existing = gameplay.npcs?.find((e) => e.id === "npc-sanctum-gems");
    return {
      closeLabel: "Close Gem Altar",
      emoteIcon: <Gem color="#9333ea" size={15} strokeWidth={2.5} />,
      npc:
        existing ??
        createNpcInstance(createSanctumGemPedestalNpcDefinition(), {
          x: 0,
          y: 0,
        }),
      npcName: "Gem Altar",
      npcTitle: "Pre-Run Weapon Gems",
      roleBadge: "Gems",
      sectionTitle: `Starting Gems (${socketedCount}/${MAX_WEAPON_GEM_SOCKETS})`,
    };
  }
  if (mode === "relic") {
    const existing = gameplay.npcs?.find((e) => e.id === "npc-sanctum-relics");
    return {
      closeLabel: "Close Relic Pedestal",
      emoteIcon: <Sparkles color="#0ea5e9" size={15} strokeWidth={2.5} />,
      npc:
        existing ??
        createNpcInstance(createSanctumRelicPedestalNpcDefinition(), {
          x: 0,
          y: 0,
        }),
      npcName: "Relic Pedestal",
      npcTitle: "Pre-Run Starting Relic",
      roleBadge: "Relics",
      sectionTitle: "Starting Relic",
    };
  }
  const existing = gameplay.npcs?.find((e) => e.id === "npc-sanctum-armory");
  return {
    closeLabel: "Close Weapon Rack",
    emoteIcon: <Swords color="#ea580c" size={15} strokeWidth={2.5} />,
    npc:
      existing ??
      createNpcInstance(createSanctumArmoryNpcDefinition(), { x: 0, y: 0 }),
    npcName: "Weapon Rack",
    npcTitle: "Pre-Run Starting Weapon",
    roleBadge: "Weapons",
    sectionTitle: "Starting Weapon",
  };
}

/**
 * Discrete pre-run loadout modal shared by the three separate Haven Town
 * stations flanking the Tower Gate:
 * - **Weapon Rack** (`mode="weapon"`): pick your starting weapon
 * - **Gem Altar** (`mode="gem"`): socket up to 3 crafted gems
 * - **Relic Pedestal** (`mode="relic"`): equip 1 discovered relic
 * No tabs — each station displays only its own unlocked options.
 * @param props - Active gameplay state, discrete station mode, and mutation handlers
 * @returns Fullscreen Mayor-style loadout modal overlay
 */
export function SanctumLoadoutModal({
  gameplay,
  mode,
  onAddGem,
  onClose,
  onRemoveGem,
  onSelectRelic,
  onSelectWeapon,
  statusMessage,
}: SanctumLoadoutModalProps) {
  const meta = getMetaProgressionState(gameplay.worldFlags);
  const activeWeaponDef = getWeaponBaseById(meta.startingWeaponId);
  const activeRelicDef = meta.startingRelicId
    ? SANCTUM_RELIC_CATALOG.find((r) => r.id === meta.startingRelicId)
    : undefined;
  const starterWeaponInstance = useMemo(
    () => buildSanctumStarterWeapon(gameplay.worldFlags),
    [gameplay.worldFlags],
  );

  const station = useMemo(
    () => resolveStationMeta(mode, meta.startingGemIds.length, gameplay),
    [gameplay, meta.startingGemIds.length, mode],
  );

  const availableWeapons = useMemo(
    () => getAvailableSanctumWeapons(gameplay.worldFlags),
    [gameplay.worldFlags],
  );
  const availableGems = useMemo(
    () => getAvailableSanctumGems(gameplay.worldFlags),
    [gameplay.worldFlags],
  );
  const availableRelics = useMemo(
    () => getAvailableSanctumRelics(gameplay.worldFlags),
    [gameplay.worldFlags],
  );
  const socketedGemIdsSet = useMemo(
    () => new Set(meta.startingGemIds),
    [meta.startingGemIds],
  );

  const renderFooter = () => {
    if (mode === "gem") {
      return (
        <>
          <div className={npcStyles.footerWalletRow}>
            <Swords aria-hidden="true" color="#ffae51" size={15} />
            <b>Weapon</b>
            <span>{activeWeaponDef?.name ?? "Punch"}</span>
          </div>
          <div className={npcStyles.footerWalletRow}>
            <Gem aria-hidden="true" color="#c084fc" size={15} />
            <b>Sockets</b>
            <span>
              {meta.startingGemIds.length}/{MAX_WEAPON_GEM_SOCKETS}
            </span>
          </div>
        </>
      );
    }
    if (mode === "relic") {
      return (
        <div className={npcStyles.footerWalletRow}>
          <Sparkles aria-hidden="true" color="#ffe494" size={15} />
          <b>Equipped</b>
          <span>{activeRelicDef?.name ?? "None"}</span>
        </div>
      );
    }
    return (
      <div className={npcStyles.footerWalletRow}>
        <Swords aria-hidden="true" color="#ffae51" size={15} />
        <b>Equipped</b>
        <span>{activeWeaponDef?.name ?? "Punch"}</span>
      </div>
    );
  };

  const footer = <div className={npcStyles.footerWallet}>{renderFooter()}</div>;

  const renderBody = () => {
    if (mode === "weapon") {
      return (
        <>
          <div className={styles.cardGrid}>
            {availableWeapons.map((weapon) => {
              const equipped = meta.startingWeaponId === weapon.id;
              return (
                <button
                  className={`${styles.slotCard} ${equipped ? styles.slotCardSelected : ""}`}
                  key={weapon.id}
                  onClick={() => onSelectWeapon(weapon.id)}
                  style={{ "--slot-bg": `${weapon.color}26` } as CSSProperties}
                  type="button"
                >
                  {equipped ? (
                    <span className={`${styles.badgeTop} ${styles.badgeGreen}`}>
                      <Check aria-hidden="true" size={10} /> Equipped
                    </span>
                  ) : null}
                  <div className={styles.medallion}>
                    <WeaponIllustration
                      color={weapon.color}
                      family={weapon.family}
                      size={34}
                      weaponKey={weapon.weaponKey}
                    />
                  </div>
                  <span className={styles.cardName}>{weapon.name}</span>
                  <span className={styles.cardSub}>
                    {WEAPON_FAMILY_LABELS[weapon.family]}
                  </span>
                </button>
              );
            })}
          </div>
          {availableWeapons.length === 1 ? (
            <p className={styles.hintNote}>
              Forge more weapons with Bram in Haven Town to unlock them here.
            </p>
          ) : null}
        </>
      );
    }

    if (mode === "gem") {
      if (availableGems.length === 0) {
        return (
          <div className={styles.emptyState}>
            No crafted gems yet. Bring tower materials to Lyra the Gemologist in
            Haven Town!
          </div>
        );
      }
      return (
        <div className={styles.cardGrid}>
          {availableGems.map((gem) => {
            const alreadySocketed = socketedGemIdsSet.has(gem.id);
            const compat = checkGemCompatibilityForWeapon(
              starterWeaponInstance,
              gem,
              Math.min(2, meta.startingGemIds.length) as 0 | 1 | 2,
            );
            const full = meta.startingGemIds.length >= MAX_WEAPON_GEM_SOCKETS;
            const cardState = resolveSanctumGemCardState({
              activeWeaponName: activeWeaponDef?.name ?? "weapon",
              alreadySocketed,
              compatAllowed: compat.allowed,
              compatReason: compat.reason,
              full,
              tagline: gem.tagline,
            });
            return (
              <button
                aria-pressed={alreadySocketed}
                className={cardState.cardClassName}
                disabled={!cardState.isEnabled}
                key={gem.id}
                onClick={() => {
                  if (alreadySocketed) {
                    onRemoveGem(meta.startingGemIds.indexOf(gem.id));
                    return;
                  }
                  onAddGem(gem.id);
                }}
                style={
                  {
                    "--slot-bg": `${gem.color}26`,
                  } as CSSProperties
                }
                title={cardState.title}
                type="button"
              >
                {alreadySocketed ? (
                  <span className={`${styles.badgeTop} ${styles.badgeGreen}`}>
                    <Check aria-hidden="true" size={10} /> Socketed
                  </span>
                ) : null}
                <div className={styles.medallion}>
                  <FacetedGemIcon color={gem.color} cut={gem.cut} size={32} />
                </div>
                <span className={styles.cardName}>{gem.name}</span>
                <span className={styles.cardSub}>{cardState.subLabel}</span>
              </button>
            );
          })}
        </div>
      );
    }

    if (availableRelics.length === 0) {
      return (
        <div className={styles.emptyState}>
          No relics discovered yet. Find relics inside the Tower to unlock them
          at the Relic Pedestal!
        </div>
      );
    }
    return (
      <div className={styles.cardGrid}>
        <button
          className={`${styles.slotCard} ${meta.startingRelicId === null ? styles.slotCardSelected : ""}`}
          onClick={() => onSelectRelic(null)}
          type="button"
        >
          {meta.startingRelicId === null ? (
            <span className={`${styles.badgeTop} ${styles.badgeGreen}`}>
              Active
            </span>
          ) : null}
          <div className={styles.medallion}>
            <Shield aria-hidden="true" size={22} />
          </div>
          <span className={styles.cardName}>No Relic</span>
          <span className={styles.cardSub}>Empty slot</span>
        </button>
        {availableRelics.map((relic) => {
          const equipped = meta.startingRelicId === relic.id;
          return (
            <button
              className={`${styles.slotCard} ${equipped ? styles.slotCardSelected : ""}`}
              key={relic.id}
              onClick={() => onSelectRelic(relic.id)}
              style={{ "--slot-bg": `${relic.color}26` } as CSSProperties}
              type="button"
            >
              {equipped ? (
                <span className={`${styles.badgeTop} ${styles.badgeGreen}`}>
                  <Check aria-hidden="true" size={10} /> Equipped
                </span>
              ) : null}
              <div className={styles.medallion}>
                {/* biome-ignore lint/performance/noImgElement: lightweight static relic icon */}
                <img
                  alt={relic.name}
                  height={30}
                  src="/the-wanderers/pickups/relic-emblem.png"
                  style={{ objectFit: "contain" }}
                  width={30}
                />
              </div>
              <span className={styles.cardName}>{relic.name}</span>
              <span className={styles.cardSub}>{relic.shortTag}</span>
            </button>
          );
        })}
      </div>
    );
  };

  return (
    <NpcDialogShell
      closeLabel={station.closeLabel}
      emoteIcon={station.emoteIcon}
      footer={footer}
      interactionKind="custom"
      isSpeaking={false}
      npc={station.npc}
      npcName={station.npcName}
      npcTitle={station.npcTitle}
      onClose={onClose}
      roleBadge={station.roleBadge}
      sectionTitle={station.sectionTitle}
      stageTheme="twilight"
    >
      <div className={styles.stationPane}>
        {statusMessage ? (
          <div
            className={`${styles.stationQuip} ${styles.stationQuipHighlight}`}
            role="status"
          >
            <p>{statusMessage}</p>
          </div>
        ) : null}

        <div className={styles.gridWrap}>{renderBody()}</div>
      </div>
    </NpcDialogShell>
  );
}
