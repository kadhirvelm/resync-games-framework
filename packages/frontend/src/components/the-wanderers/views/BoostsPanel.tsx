"use client";

import { Gem, Gift, Shield, Sparkles, X } from "lucide-react";
import Image from "next/image";
import { type CSSProperties, useEffect, useRef, useState } from "react";
import type { CoopPartyMember } from "../logic/coopMultiplayer";
import type { GameplayState } from "../logic/gameplayLoop";
import type { PassiveDefinition } from "../logic/passives";
import styles from "./BoostsPanel.module.scss";
import { DropIconButton } from "./DropIconButton";

/** Aggregates stat and passive bonus pills strictly from the supplied relics & passives. */
function summarizeBoostPills(
  relics: GameplayState["collectedItems"],
  passives: readonly PassiveDefinition[],
): string[] {
  let atk = 0;
  let hp = 0;
  let spd = 0;
  const traitTags: string[] = [];
  for (const item of relics) {
    atk += item.attackBonus;
    hp += item.maxHealthBonus;
    spd += item.moveSpeedBonus;
    if (item.wildsTrait && item.shortTag) {
      traitTags.push(item.shortTag);
    }
  }

  let critChance = 0;
  let critDamage = 0;
  let finisherCrit = 0;
  let lifesteal = 0;
  let evasion = 0;
  const conditionalPills: string[] = [];

  for (const passive of passives) {
    const eff = passive.effect;
    if (eff.kind === "crit-chance") {
      critChance += eff.bonusChance;
    } else if (eff.kind === "crit-damage") {
      critDamage += eff.bonusMultiplier;
    } else if (eff.kind === "finisher-crit") {
      finisherCrit += eff.bonusChance;
    } else if (eff.kind === "lifesteal") {
      lifesteal += eff.ratio;
    } else if (eff.kind === "evasion") {
      evasion += eff.chance;
    } else if (eff.kind === "bonus-vs-status") {
      conditionalPills.push(
        `+${Math.round(eff.bonusDamageRatio * 100)}% vs ${eff.status}`,
      );
    } else if (eff.kind === "privileged-status") {
      conditionalPills.push(
        `+${Math.round(eff.bonusDamageRatio * 100)}% (${eff.minStatuses}+ debuffs)`,
      );
    } else if (eff.kind === "execute-low-hp") {
      conditionalPills.push(
        `+${Math.round(eff.maxBonusDamageRatio * 100)}% Execute`,
      );
    } else if (eff.kind === "first-strike") {
      conditionalPills.push(
        `+${Math.round(eff.bonusDamageRatio * 100)}% First Hit`,
      );
    } else if (eff.kind === "high-confidence") {
      conditionalPills.push(
        `+${Math.round(eff.bonusDamageRatio * 100)}% High HP`,
      );
    } else if (eff.kind === "close-quarters") {
      conditionalPills.push(
        `+${Math.round(eff.bonusDamageRatio * 100)}% Close Range`,
      );
    } else if (eff.kind === "speed-to-damage") {
      conditionalPills.push(
        `+${Math.round(eff.damageRatioPerSpeedUnit * 100)}% DMG/SPD`,
      );
    }
  }

  const pills: string[] = [];
  if (atk > 0) pills.push(`+${atk} ATK`);
  if (hp > 0) pills.push(`+${hp} HP`);
  if (spd > 0) pills.push(`+${Number(spd.toFixed(2))} SPD`);
  if (critChance > 0) pills.push(`+${Math.round(critChance * 100)}% Crit`);
  if (critDamage > 0) pills.push(`+${Math.round(critDamage * 100)}% Crit DMG`);
  if (finisherCrit > 0) {
    pills.push(`+${Math.round(finisherCrit * 100)}% Finisher Crit`);
  }
  if (lifesteal > 0) pills.push(`+${Math.round(lifesteal * 100)}% Lifesteal`);
  if (evasion > 0) pills.push(`+${Math.round(evasion * 100)}% Evasion`);
  pills.push(...conditionalPills, ...traitTags);
  return pills;
}

export interface BoostFocusTarget {
  customPassiveId?: string;
  passiveId?: string;
  relicId?: string;
}

interface BoostsPanelProps {
  allies: readonly CoopPartyMember[];
  focusedTarget?: BoostFocusTarget | null;
  gameplay: GameplayState;
  onClose?: () => void;
  onDropPassive: (passiveId: string, ally?: CoopPartyMember) => void;
  onDropRelic: (itemIndex: number, ally?: CoopPartyMember) => void;
  statusMessage: string | null;
}

interface SelectedBoostSummary {
  accentColor: string;
  description: string;
  icon: "gem" | "shield" | "sparkles";
  kindLabel: string;
  name: string;
  pills: string[];
}

/** Splits `·`-separated boost clauses into clean individual lines. */
function splitBoostLines(text: string): string[] {
  return text
    .split(/\s*·\s*/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}

function BoostStageIcon({
  icon,
  size = 44,
}: {
  icon: SelectedBoostSummary["icon"];
  size?: number;
}) {
  if (icon === "gem") return <Gem aria-hidden="true" size={size} />;
  if (icon === "shield") return <Shield aria-hidden="true" size={size} />;
  return <Sparkles aria-hidden="true" size={size} />;
}

/** Resolves the card selection key matching a notification focus target. */
function resolveFocusedBoostKey(
  target: BoostFocusTarget | null | undefined,
  relics: GameplayState["collectedItems"],
  standalonePassives: readonly PassiveDefinition[],
  customPassives: NonNullable<GameplayState["activeCustomPassives"]>,
): string | null {
  if (!target) return null;
  if (target.relicId) {
    for (let i = relics.length - 1; i >= 0; i -= 1) {
      if (relics[i]?.id === target.relicId) {
        return `relic:${i}`;
      }
    }
  }
  if (target.passiveId) {
    const standalone = standalonePassives.find(
      (p) => p.id === target.passiveId,
    );
    if (standalone) return `passive:${standalone.id}`;
    for (let i = relics.length - 1; i >= 0; i -= 1) {
      if (relics[i]?.attachedPassiveIds?.includes(target.passiveId)) {
        return `relic:${i}`;
      }
    }
  }
  if (target.customPassiveId) {
    const cp = customPassives.find(
      (entry) => entry.contentDefId === target.customPassiveId,
    );
    if (cp) return `custom:${cp.contentDefId}`;
  }
  return null;
}

/**
 * Storybook two-column Boosts tab matching `BackpackModal`,
 * `CharacterSheetModal`, and `WeaponForgeModal`:
 * - Left pane: illustrated Boosts emblem (or selected boost preview) + dark-ink
 *   totals footer bar (`+HP`, `+ATK`, `+SPD`, Relic & Passive counts).
 * - Right pane: scrollable grid of active relics, passives, auras, and effects
 *   with icon-only Drop controls and co-op Give buttons.
 * @param props - Live gameplay state, connected allies, drop/give handlers, and feedback text
 */
export function BoostsPanel({
  allies,
  focusedTarget,
  gameplay,
  onClose,
  onDropPassive,
  onDropRelic,
  statusMessage,
}: BoostsPanelProps) {
  const relics = gameplay.collectedItems;
  const relicPassiveIds = new Set(
    relics.flatMap((entry) => entry.attachedPassiveIds ?? []),
  );
  const standalonePassives = gameplay.passives.filter(
    (p) => !relicPassiveIds.has(p.id),
  );
  const auras = gameplay.activeAuras;
  const customPassives = gameplay.activeCustomPassives ?? [];

  const initialFocusKey = resolveFocusedBoostKey(
    focusedTarget,
    relics,
    standalonePassives,
    customPassives,
  );
  const [selectedKey, setSelectedKey] = useState<string | null>(
    initialFocusKey,
  );
  const [focusedKey, setFocusedKey] = useState<string | null>(initialFocusKey);
  const focusedCardRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!focusedTarget) {
      setFocusedKey(null);
      return;
    }
    const nextKey = resolveFocusedBoostKey(
      focusedTarget,
      relics,
      standalonePassives,
      customPassives,
    );
    setFocusedKey(nextKey);
    if (nextKey) {
      setSelectedKey(nextKey);
    }
  }, [focusedTarget, relics, standalonePassives, customPassives]);

  useEffect(() => {
    if (focusedKey) {
      focusedCardRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "nearest",
      });
    }
  }, [focusedKey]);

  const totalPills = summarizeBoostPills(relics, gameplay.passives);

  const hasAny =
    relics.length > 0 ||
    standalonePassives.length > 0 ||
    auras.length > 0 ||
    customPassives.length > 0;

  let selectedBoost: SelectedBoostSummary | null = null;
  if (selectedKey) {
    if (selectedKey.startsWith("relic:")) {
      const idx = Number.parseInt(selectedKey.slice("relic:".length), 10);
      const item = Number.isInteger(idx) ? relics[idx] : undefined;
      if (item) {
        const linkedPassives = gameplay.passives.filter((p) =>
          item.attachedPassiveIds?.includes(p.id),
        );
        selectedBoost = {
          accentColor: item.color,
          description: item.description,
          icon: "gem",
          kindLabel: item.rarity,
          name: item.name,
          pills: summarizeBoostPills([item], linkedPassives),
        };
      }
    } else if (selectedKey.startsWith("passive:")) {
      const id = selectedKey.slice("passive:".length);
      const p = standalonePassives.find((entry) => entry.id === id);
      if (p) {
        selectedBoost = {
          accentColor: p.color,
          description: p.description,
          icon: "sparkles",
          kindLabel: "Passive",
          name: p.name,
          pills: summarizeBoostPills([], [p]),
        };
      }
    } else if (selectedKey.startsWith("aura:")) {
      const id = selectedKey.slice("aura:".length);
      const aura = auras.find((entry) => entry.id === id);
      if (aura) {
        selectedBoost = {
          accentColor: aura.color,
          description: `Radius ${aura.radius.toFixed(1)}u${
            Number.isFinite(aura.remainingSeconds)
              ? ` · ${aura.remainingSeconds.toFixed(1)}s left`
              : " · Permanent"
          }`,
          icon: "shield",
          kindLabel: "Aura",
          name: aura.name,
          pills: [
            `${aura.radius.toFixed(1)}u Radius`,
            Number.isFinite(aura.remainingSeconds)
              ? `${aura.remainingSeconds.toFixed(1)}s`
              : "Permanent",
          ],
        };
      }
    } else if (selectedKey.startsWith("custom:")) {
      const id = selectedKey.slice("custom:".length);
      const cp = customPassives.find((entry) => entry.contentDefId === id);
      if (cp) {
        selectedBoost = {
          accentColor: cp.passive?.color ?? "#8b5cf6",
          description:
            cp.passive?.description ?? "Active custom passive effect.",
          icon: "sparkles",
          kindLabel: `Effect ×${cp.stacks}`,
          name: cp.name,
          pills: [`×${cp.stacks} Stacks`],
        };
      }
    }
  }

  return (
    <div
      aria-label="Boosts"
      className={styles.modal}
      id="journal-panel"
      role="tabpanel"
    >
      {/* LEFT PANE — Illustrated Boosts centerpiece + dark-ink totals footer */}
      <aside className={styles.boostsLeft}>
        <div className={styles.identity}>
          {selectedBoost ? (
            <>
              <span className={styles.rolePill}>{selectedBoost.kindLabel}</span>
              <h2 className={styles.title}>{selectedBoost.name}</h2>
            </>
          ) : (
            <>
              <h2 className={styles.title}>Boosts</h2>
              <p className={styles.subtitle}>
                Relics &amp; run power-ups · Clear in Haven
              </p>
            </>
          )}
        </div>

        <div className={styles.stageWrap}>
          {selectedBoost ? (
            <div
              className={styles.stageMedallion}
              style={
                {
                  "--boost-accent": selectedBoost.accentColor,
                } as CSSProperties
              }
            >
              <BoostStageIcon icon={selectedBoost.icon} size={42} />
            </div>
          ) : (
            <Image
              alt="Relic talisman"
              className={styles.charmIllustration}
              height={176}
              src="/the-wanderers/ui/boosts-charm.png?v=2"
              unoptimized={true}
              width={176}
            />
          )}
          <div aria-hidden="true" className={styles.stageFloorPad} />
        </div>

        {selectedBoost ? (
          <div className={styles.selectedCard}>
            <ul className={styles.effectLines}>
              {splitBoostLines(selectedBoost.description).map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </div>
        ) : null}

        {(() => {
          const footerPills = selectedBoost ? selectedBoost.pills : totalPills;
          if (footerPills.length === 0) return null;
          return (
            <div className={styles.footerBar}>
              <div className={styles.footerStats}>
                {footerPills.map((pill) => (
                  <span className={styles.footerPill} key={pill}>
                    {pill}
                  </span>
                ))}
              </div>
            </div>
          );
        })()}
      </aside>

      {/* RIGHT PANE — Header + boost cards grid */}
      <div className={styles.boostsRight}>
        {onClose ? (
          <div className={styles.topBar}>
            <button
              aria-label="Close journal"
              className={styles.closeBtn}
              onClick={onClose}
              type="button"
            >
              <X aria-hidden="true" size={18} strokeWidth={2.5} />
            </button>
          </div>
        ) : null}

        {statusMessage ? (
          <div className={styles.statusNote}>{statusMessage}</div>
        ) : null}

        <div className={styles.scrollBody}>
          {!hasAny ? <div className={styles.empty}>No boosts yet.</div> : null}

          {hasAny ? (
            <div className={styles.grid}>
              {(() => {
                const seenCounts = new Map<string, number>();
                return relics.map((item, idx) => {
                  const count = (seenCounts.get(item.id) ?? 0) + 1;
                  seenCounts.set(item.id, count);
                  const cardKey = count === 1 ? item.id : `${item.id}#${count}`;
                  const selectId = `relic:${idx}`;
                  const linkedPassives = gameplay.passives.filter((p) =>
                    item.attachedPassiveIds?.includes(p.id),
                  );
                  const isFocused = focusedKey === selectId;
                  return (
                    <article
                      className={styles.card}
                      data-focused={isFocused ? "true" : undefined}
                      data-selected={selectedKey === selectId}
                      key={cardKey}
                      onClick={() => {
                        setFocusedKey(null);
                        setSelectedKey((cur) =>
                          cur === selectId ? null : selectId,
                        );
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          setFocusedKey(null);
                          setSelectedKey((cur) =>
                            cur === selectId ? null : selectId,
                          );
                        }
                      }}
                      ref={isFocused ? focusedCardRef : undefined}
                      style={{ "--boost-accent": item.color } as CSSProperties}
                    >
                      <div className={styles.cardTop}>
                        <div className={styles.medallion}>
                          <Gem aria-hidden="true" size={18} />
                        </div>
                        <div className={styles.cardTitles}>
                          <strong>{item.name}</strong>
                          <span className={styles.rarityTag}>
                            {item.rarity}
                          </span>
                        </div>
                      </div>
                      <div className={styles.badges}>
                        {item.attackBonus > 0 ? (
                          <span className={styles.badge}>
                            +{item.attackBonus} ATK
                          </span>
                        ) : null}
                        {item.maxHealthBonus > 0 ? (
                          <span className={styles.badge}>
                            +{item.maxHealthBonus} HP
                          </span>
                        ) : null}
                        {item.moveSpeedBonus > 0 ? (
                          <span className={styles.badge}>
                            +{item.moveSpeedBonus} SPD
                          </span>
                        ) : null}
                        {item.wildsTrait ? (
                          <span className={styles.perkBadge}>
                            {item.shortTag}
                          </span>
                        ) : null}
                        {linkedPassives.map((p) => (
                          <span className={styles.perkBadge} key={p.id}>
                            {p.name}
                          </span>
                        ))}
                      </div>
                      <DropIconButton
                        ariaLabel={`Drop ${item.name}`}
                        className={styles.cardDrop}
                        onClick={() => {
                          if (selectedKey === selectId) setSelectedKey(null);
                          onDropRelic(idx);
                        }}
                        tooltip={`Drop ${item.name}`}
                      />
                      <ul className={styles.effectLines}>
                        {splitBoostLines(item.description).map((line) => (
                          <li key={line}>{line}</li>
                        ))}
                      </ul>
                      {allies.length > 0 ? (
                        <div className={styles.actions}>
                          {allies.map((ally) => (
                            <button
                              className={styles.giftBtn}
                              key={ally.id}
                              onClick={(e) => {
                                e.stopPropagation();
                                if (selectedKey === selectId) {
                                  setSelectedKey(null);
                                }
                                onDropRelic(idx, ally);
                              }}
                              type="button"
                            >
                              <Gift size={13} />
                              Give to {ally.name}
                            </button>
                          ))}
                        </div>
                      ) : null}
                    </article>
                  );
                });
              })()}

              {standalonePassives.map((passive) => {
                const selectId = `passive:${passive.id}`;
                const isFocused = focusedKey === selectId;
                return (
                  <article
                    className={styles.card}
                    data-focused={isFocused ? "true" : undefined}
                    data-selected={selectedKey === selectId}
                    key={passive.id}
                    onClick={() => {
                      setFocusedKey(null);
                      setSelectedKey((cur) =>
                        cur === selectId ? null : selectId,
                      );
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        setFocusedKey(null);
                        setSelectedKey((cur) =>
                          cur === selectId ? null : selectId,
                        );
                      }
                    }}
                    ref={isFocused ? focusedCardRef : undefined}
                    style={{ "--boost-accent": passive.color } as CSSProperties}
                  >
                    <div className={styles.cardTop}>
                      <div className={styles.medallion}>
                        <Sparkles aria-hidden="true" size={18} />
                      </div>
                      <div className={styles.cardTitles}>
                        <strong>{passive.name}</strong>
                        <span className={styles.rarityTag}>Passive</span>
                      </div>
                    </div>
                    <ul className={styles.effectLines}>
                      {splitBoostLines(passive.description).map((line) => (
                        <li key={line}>{line}</li>
                      ))}
                    </ul>
                    <DropIconButton
                      ariaLabel={`Drop ${passive.name}`}
                      className={styles.cardDrop}
                      onClick={() => {
                        if (selectedKey === selectId) setSelectedKey(null);
                        onDropPassive(passive.id);
                      }}
                      tooltip={`Drop ${passive.name}`}
                    />
                    {allies.length > 0 ? (
                      <div className={styles.actions}>
                        {allies.map((ally) => (
                          <button
                            className={styles.giftBtn}
                            key={ally.id}
                            onClick={(e) => {
                              e.stopPropagation();
                              if (selectedKey === selectId) {
                                setSelectedKey(null);
                              }
                              onDropPassive(passive.id, ally);
                            }}
                            type="button"
                          >
                            <Gift size={13} />
                            Give to {ally.name}
                          </button>
                        ))}
                      </div>
                    ) : null}
                  </article>
                );
              })}

              {auras.map((aura) => {
                const selectId = `aura:${aura.id}`;
                return (
                  <article
                    className={styles.card}
                    data-selected={selectedKey === selectId}
                    key={aura.id}
                    onClick={() =>
                      setSelectedKey((cur) =>
                        cur === selectId ? null : selectId,
                      )
                    }
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        setSelectedKey((cur) =>
                          cur === selectId ? null : selectId,
                        );
                      }
                    }}
                    style={{ "--boost-accent": aura.color } as CSSProperties}
                  >
                    <div className={styles.cardTop}>
                      <div className={styles.medallion}>
                        <Shield aria-hidden="true" size={18} />
                      </div>
                      <div className={styles.cardTitles}>
                        <strong>{aura.name}</strong>
                        <span className={styles.rarityTag}>Aura</span>
                      </div>
                    </div>
                    <p className={styles.effect}>
                      Radius {aura.radius.toFixed(1)}u
                      {Number.isFinite(aura.remainingSeconds)
                        ? ` · ${aura.remainingSeconds.toFixed(1)}s left`
                        : " · Permanent"}
                    </p>
                  </article>
                );
              })}

              {customPassives.map((cp) => {
                const selectId = `custom:${cp.contentDefId}`;
                const isFocused = focusedKey === selectId;
                return (
                  <article
                    className={styles.card}
                    data-focused={isFocused ? "true" : undefined}
                    data-selected={selectedKey === selectId}
                    key={cp.contentDefId}
                    onClick={() => {
                      setFocusedKey(null);
                      setSelectedKey((cur) =>
                        cur === selectId ? null : selectId,
                      );
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        setFocusedKey(null);
                        setSelectedKey((cur) =>
                          cur === selectId ? null : selectId,
                        );
                      }
                    }}
                    ref={isFocused ? focusedCardRef : undefined}
                    style={
                      {
                        "--boost-accent": cp.passive?.color ?? "#8b5cf6",
                      } as CSSProperties
                    }
                  >
                    <div className={styles.cardTop}>
                      <div className={styles.medallion}>
                        <Sparkles aria-hidden="true" size={18} />
                      </div>
                      <div className={styles.cardTitles}>
                        <strong>{cp.name}</strong>
                        <span className={styles.rarityTag}>
                          Effect ×{cp.stacks}
                        </span>
                      </div>
                    </div>
                    <p className={styles.effect}>
                      {cp.passive?.description ??
                        "Active custom passive effect."}
                    </p>
                  </article>
                );
              })}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
