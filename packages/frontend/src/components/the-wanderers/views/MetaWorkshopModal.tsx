"use client";

import { Check, Coins, Gem, Hammer, MessageCircle, X } from "lucide-react";
import { type CSSProperties, useCallback, useMemo, useState } from "react";
import { getMaterialIconUrl } from "../data/materialVisualSet";
import type { GameplayState } from "../logic/gameplayTypes";
import {
  createBlacksmithNpcDefinition,
  createGemologistNpcDefinition,
} from "../logic/homeTown";
import { type BackpackState, countBackpackItem } from "../logic/inventory";
import {
  BLACKSMITH_WEAPON_RECIPES,
  canAffordMetaRecipe,
  countMaterialAcrossContainers,
  GEMOLOGIST_GEM_RECIPES,
  getMetaProgressionState,
  type MetaCraftRecipe,
  WEAPON_FAMILY_LABELS,
} from "../logic/metaProgression";
import {
  buildBlacksmithDialogueNodes,
  buildGemologistDialogueNodes,
  createNpcInstance,
  DEFAULT_CURRENCY_ID,
  DIALOGUE_ACTION_OPEN_STATION,
  getCurrencyBalance,
  META_FLAG_MET_BLACKSMITH,
  META_FLAG_MET_GEMOLOGIST,
  type NpcDialogueChoice,
} from "../logic/npc";
import {
  getWeaponBaseById,
  getWeaponGemById,
  MAX_WEAPON_GEM_SOCKETS,
  type WeaponBaseDefinition,
  type WeaponGemDefinition,
  type WeaponGemKind,
} from "../logic/weaponGems";
import { WILDS_LOOT_BY_ID, WILDS_LOOT_CATALOG } from "../logic/wildsLoot";
import styles from "./MetaStations.module.scss";
import {
  NpcDialogShell,
  NpcDialogueView,
  useDialogueTypewriter,
} from "./NpcDialogShell";
import npcStyles from "./NpcInteractionModal.module.scss";
import { FacetedGemIcon } from "./WeaponForgeModal";
import { WeaponIllustration } from "./WeaponIllustration";

interface MetaWorkshopModalProps {
  backpack: BackpackState;
  gameplay: GameplayState;
  mode: "blacksmith" | "gemologist";
  onClose: () => void;
  onCraft: (recipe: MetaCraftRecipe) => void;
  onMarkMet?: (flagKey: string) => void;
  stash: BackpackState;
  statusMessage?: string | null;
}

const MATERIAL_DEFS = WILDS_LOOT_CATALOG.filter(
  (item) => item.category === "ingredient",
);

const GEM_KIND_LABELS: Readonly<Record<WeaponGemKind, string>> = {
  "beam-preset": "Beam Shape",
  "melee-behavior": "Melee Trait",
  "melee-preset": "Melee Art",
  passive: "Passive",
  "proj-behavior": "Projectile Trait",
  "ranged-preset": "Ranged Pattern",
  status: "Status Effect",
};

interface MetaRecipeDetailPanelProps {
  activeAfford: ReturnType<typeof canAffordMetaRecipe>;
  activeCrafted: boolean;
  activeGem?: WeaponGemDefinition;
  activeRecipe: MetaCraftRecipe;
  activeWeapon?: WeaponBaseDefinition;
  backpack: BackpackState;
  coins: number;
  isBlacksmith: boolean;
  onClose: () => void;
  onCraft: (recipe: MetaCraftRecipe) => void;
  stash: BackpackState;
}

/**
 * Formats a weapon's cooldown seconds cleanly for the detail spec card.
 * @param seconds - Base cooldown duration in seconds
 * @returns Human-readable duration string (e.g. `"0.45s"` or `"Instant"`)
 */
function formatCooldownSeconds(seconds: number): string {
  if (seconds <= 0) return "Instant";
  const rounded = Number(seconds.toFixed(2));
  return `${rounded}s`;
}

/**
 * Resolves the status hint and button label for the docked Forge/Cut footer.
 */
function resolveCraftButtonState(
  isBlacksmith: boolean,
  crafted: boolean,
  affordable: boolean,
  shortageReason?: string,
): {
  buttonLabel: string;
  hintClassName: string;
  hintText: string;
} {
  if (crafted) {
    return {
      buttonLabel: isBlacksmith ? "Already Forged" : "Already Cut",
      hintClassName: `${styles.detailFooterHint} ${styles.detailFooterHintOwned}`,
      hintText: "Ready to equip in the Tower Sanctum.",
    };
  }
  if (affordable) {
    return {
      buttonLabel: isBlacksmith ? "Forge Weapon" : "Cut Gem",
      hintClassName: styles.detailFooterHint ?? "",
      hintText: isBlacksmith
        ? "All materials ready — strike the anvil!"
        : "All materials ready — shape the crystal!",
    };
  }
  return {
    buttonLabel: isBlacksmith ? "Forge Weapon" : "Cut Gem",
    hintClassName: `${styles.detailFooterHint} ${styles.detailFooterHintShort}`,
    hintText: shortageReason ?? "Not enough coins or materials.",
  };
}

/**
 * Builds the 2-column spec cards displayed inside the workshop detail window.
 */
function buildDetailSpecs(
  activeWeapon: WeaponBaseDefinition | undefined,
  activeGem: WeaponGemDefinition | undefined,
): Array<{ label: string; value: string }> {
  if (activeWeapon) {
    const specs: Array<{ label: string; value: string }> = [
      {
        label: "Cooldown",
        value: formatCooldownSeconds(activeWeapon.baseCooldown),
      },
      {
        label: "Mana Cost",
        value:
          activeWeapon.baseManaCost > 0
            ? `${activeWeapon.baseManaCost}`
            : "Free",
      },
      { label: "Gem Sockets", value: `${MAX_WEAPON_GEM_SOCKETS}` },
    ];
    if (activeWeapon.baseBeamWidth) {
      specs.push({
        label: "Beam Width",
        value: `${activeWeapon.baseBeamWidth}`,
      });
    }
    return specs;
  }
  if (activeGem) {
    return [
      { label: "Type", value: GEM_KIND_LABELS[activeGem.kind] },
      {
        label: "Fits",
        value: activeGem.compatibleFamilies
          .map((family) => WEAPON_FAMILY_LABELS[family])
          .join(", "),
      },
    ];
  }
  return [];
}

/**
 * Renders the hero artwork for either a weapon blueprint or a faceted gem.
 */
function renderDetailArtwork(
  activeWeapon: WeaponBaseDefinition | undefined,
  activeGem: WeaponGemDefinition | undefined,
) {
  if (activeWeapon) {
    return (
      <WeaponIllustration
        color={activeWeapon.color}
        family={activeWeapon.family}
        size={84}
        weaponKey={activeWeapon.weaponKey}
      />
    );
  }
  if (activeGem) {
    return (
      <FacetedGemIcon color={activeGem.color} cut={activeGem.cut} size={76} />
    );
  }
  return null;
}

/**
 * Renders the icon inside the docked Forge/Cut action button.
 */
function renderForgeButtonIcon(isBlacksmith: boolean, crafted: boolean) {
  if (crafted) {
    return <Check aria-hidden="true" size={20} strokeWidth={3} />;
  }
  if (isBlacksmith) {
    return <Hammer aria-hidden="true" size={20} strokeWidth={2.5} />;
  }
  return <Gem aria-hidden="true" size={20} strokeWidth={2.5} />;
}

/**
 * Docked right-side detail window displaying the selected weapon or gem's art,
 * stats, crafting ingredients, and a prominent Forge/Cut action button.
 * @param props - Active recipe, resolved definition, affordability, and callbacks
 * @returns Standalone storybook detail window card
 */
function MetaRecipeDetailPanel({
  activeAfford,
  activeCrafted,
  activeGem,
  activeRecipe,
  activeWeapon,
  backpack,
  coins,
  isBlacksmith,
  onClose,
  onCraft,
  stash,
}: MetaRecipeDetailPanelProps) {
  const accent = activeWeapon?.color ?? activeGem?.color ?? "#ffdb57";
  const title = activeWeapon?.name ?? activeGem?.name ?? "";
  const tagline = activeWeapon?.tagline ?? activeGem?.tagline ?? "";
  const description = activeWeapon?.description ?? activeGem?.description ?? "";
  let badgeLabel = "Gem";
  if (activeWeapon) {
    badgeLabel = WEAPON_FAMILY_LABELS[activeWeapon.family];
  } else if (activeGem) {
    badgeLabel = GEM_KIND_LABELS[activeGem.kind];
  }

  const buttonState = resolveCraftButtonState(
    isBlacksmith,
    activeCrafted,
    activeAfford.affordable,
    activeAfford.reason,
  );
  const specs = buildDetailSpecs(activeWeapon, activeGem);

  return (
    <aside
      aria-label={`${title} details`}
      className={styles.detailWindow}
      style={
        {
          "--detail-bg": `${accent}2b`,
          "--detail-glow": `${accent}42`,
        } as CSSProperties
      }
    >
      <div className={styles.detailHero}>
        <div className={styles.detailHeroTop}>
          <span className={styles.detailKindBadge}>{badgeLabel}</span>
          <button
            aria-label="Close item details"
            className={styles.detailCloseBtn}
            onClick={onClose}
            type="button"
          >
            <X aria-hidden="true" size={16} />
          </button>
        </div>

        <div className={styles.detailPedestal}>
          <div className={styles.detailArt}>
            {renderDetailArtwork(activeWeapon, activeGem)}
          </div>
        </div>

        <h3 className={styles.detailTitle}>{title}</h3>
        {tagline ? <p className={styles.detailTagline}>{tagline}</p> : null}
      </div>

      <div className={styles.detailBody}>
        {activeCrafted || activeWeapon ? (
          <div className={styles.detailTagRow}>
            {activeCrafted ? (
              <span
                className={`${styles.detailPill} ${styles.detailPillOwned}`}
              >
                Owned · Sanctum Ready
              </span>
            ) : null}
            {activeWeapon ? (
              <span className={styles.detailPill}>
                {WEAPON_FAMILY_LABELS[activeWeapon.family]}
              </span>
            ) : null}
          </div>
        ) : null}

        {description ? (
          <p className={styles.detailDescription}>{description}</p>
        ) : null}

        {specs.length > 0 ? (
          <div className={styles.detailSpecGrid}>
            {specs.map((spec) => (
              <div className={styles.detailSpecCard} key={spec.label}>
                <span className={styles.detailSpecLabel}>{spec.label}</span>
                <span className={styles.detailSpecValue}>{spec.value}</span>
              </div>
            ))}
          </div>
        ) : null}

        <div className={styles.detailSection}>
          <h4 className={styles.detailSectionHeading}>Crafting Cost</h4>
          <div className={styles.detailCostList}>
            <div
              className={`${styles.detailCostRow} ${coins < activeRecipe.coinCost ? styles.detailCostRowShort : ""}`}
            >
              <span className={styles.detailCostIconWrap}>
                <Coins aria-hidden="true" color="#b45309" size={18} />
              </span>
              <span className={styles.detailCostName}>Gold Coins</span>
              <span
                className={`${styles.detailCostCount} ${coins >= activeRecipe.coinCost ? styles.costOk : styles.costShort}`}
              >
                {coins}/{activeRecipe.coinCost}g
              </span>
            </div>

            {activeRecipe.materials.map((mat) => {
              const def = WILDS_LOOT_BY_ID[mat.itemId];
              const packOwned = countBackpackItem(backpack, mat.itemId);
              const chestOwned = countBackpackItem(stash, mat.itemId);
              const owned = packOwned + chestOwned;
              const iconUrl = getMaterialIconUrl(mat.itemId);
              const hasEnough = owned >= mat.quantity;
              return (
                <div
                  className={`${styles.detailCostRow} ${hasEnough ? "" : styles.detailCostRowShort}`}
                  key={mat.itemId}
                >
                  <span className={styles.detailCostIconWrap}>
                    {iconUrl ? (
                      // biome-ignore lint/performance/noImgElement: lightweight static material icon
                      <img
                        alt=""
                        className={styles.detailCostIcon}
                        src={iconUrl}
                      />
                    ) : null}
                  </span>
                  <span className={styles.detailCostNameWrap}>
                    <span className={styles.detailCostName}>
                      {def?.name ?? mat.itemId}
                    </span>
                    {owned > 0 ? (
                      <span className={styles.detailCostSplit}>
                        Pack {packOwned} · Vault {chestOwned}
                      </span>
                    ) : null}
                  </span>
                  <span
                    className={`${styles.detailCostCount} ${hasEnough ? styles.costOk : styles.costShort}`}
                  >
                    {owned}/{mat.quantity}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      <div className={styles.detailFooter}>
        <p className={buttonState.hintClassName}>{buttonState.hintText}</p>
        <button
          className={`${styles.juicyForgeBtn} ${activeCrafted ? styles.juicyForgeBtnOwned : ""}`}
          disabled={activeCrafted || !activeAfford.affordable}
          onClick={() => onCraft(activeRecipe)}
          type="button"
        >
          {renderForgeButtonIcon(isBlacksmith, activeCrafted)}
          {buttonState.buttonLabel}
        </button>
      </div>
    </aside>
  );
}

/**
 * Storybook crafting & dialogue modal shared by Bram the Blacksmith (weapons)
 * and Lyra the Gemologist (socketable gems), matching Mayor Rowan's two-column
 * NPC-on-the-left + interaction-on-the-right pattern.
 * @param props - Workshop mode, live gameplay/container states, and craft callback
 * @returns Fullscreen Mayor-style NPC workshop modal overlay
 */
export function MetaWorkshopModal({
  backpack,
  gameplay,
  mode,
  onClose,
  onCraft,
  onMarkMet,
  stash,
  statusMessage,
}: MetaWorkshopModalProps) {
  const isBlacksmith = mode === "blacksmith";
  const metFlag = isBlacksmith
    ? META_FLAG_MET_BLACKSMITH
    : META_FLAG_MET_GEMOLOGIST;
  const hasMet = Boolean(gameplay.worldFlags?.[metFlag]);

  const recipes = isBlacksmith
    ? BLACKSMITH_WEAPON_RECIPES
    : GEMOLOGIST_GEM_RECIPES;
  const meta = getMetaProgressionState(gameplay.worldFlags);
  const coins = getCurrencyBalance(gameplay, DEFAULT_CURRENCY_ID);
  const craftedSet = useMemo(
    () => new Set(isBlacksmith ? meta.craftedWeaponIds : meta.craftedGemIds),
    [isBlacksmith, meta.craftedGemIds, meta.craftedWeaponIds],
  );
  const craftedCount = Math.max(
    0,
    isBlacksmith ? meta.craftedWeaponIds.length - 1 : meta.craftedGemIds.length,
  );

  const [view, setView] = useState<"craft" | "talk">(hasMet ? "craft" : "talk");
  const [dialogueNodeId, setDialogueNodeId] = useState<string>("greeting");
  const [filterKey, setFilterKey] = useState<string>("all");
  const [ownershipFilter, setOwnershipFilter] = useState<
    "all" | "crafted" | "uncrafted"
  >("all");
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const npc = useMemo(() => {
    const npcId = isBlacksmith ? "npc-blacksmith" : "npc-gemologist";
    const existing = gameplay.npcs?.find((entry) => entry.id === npcId);
    if (existing) return existing;
    const def = isBlacksmith
      ? createBlacksmithNpcDefinition()
      : createGemologistNpcDefinition();
    return createNpcInstance(def, { x: 0, y: 0 });
  }, [gameplay.npcs, isBlacksmith]);

  const dialogueNodes = useMemo(
    () =>
      isBlacksmith
        ? buildBlacksmithDialogueNodes(craftedCount, recipes.length)
        : buildGemologistDialogueNodes(craftedCount, recipes.length),
    [craftedCount, isBlacksmith, recipes.length],
  );
  const activeDialogueNode =
    dialogueNodes.find((node) => node.id === dialogueNodeId) ??
    dialogueNodes[0];

  const activeSpeechText =
    view === "talk"
      ? (activeDialogueNode?.text ?? null)
      : (statusMessage ?? null);
  const { finishNow, isTyping, revealedCount } = useDialogueTypewriter(
    activeSpeechText,
    "character",
  );

  const openCraftTab = useCallback(() => {
    if (!hasMet) onMarkMet?.(metFlag);
    setView("craft");
  }, [hasMet, metFlag, onMarkMet]);

  const handleSelectDialogueChoice = useCallback(
    (choice?: NpcDialogueChoice) => {
      if (!choice) {
        onClose();
        return;
      }
      if (choice.actionTag === DIALOGUE_ACTION_OPEN_STATION) {
        openCraftTab();
        return;
      }
      if (choice.close) {
        if (!hasMet) onMarkMet?.(metFlag);
        onClose();
        return;
      }
      if (choice.nextNodeId) {
        setDialogueNodeId(choice.nextNodeId);
      }
    },
    [hasMet, metFlag, onClose, onMarkMet, openCraftTab],
  );

  const filteredRecipes = useMemo(() => {
    return recipes.filter((recipe) => {
      const isCrafted = craftedSet.has(recipe.targetId);
      if (ownershipFilter === "crafted" && !isCrafted) return false;
      if (ownershipFilter === "uncrafted" && isCrafted) return false;
      if (filterKey === "all") return true;
      if (isBlacksmith) {
        return getWeaponBaseById(recipe.targetId)?.family === filterKey;
      }
      return Boolean(
        getWeaponGemById(recipe.targetId)?.compatibleFamilies.includes(
          filterKey as "beam" | "melee" | "ranged",
        ),
      );
    });
  }, [craftedSet, filterKey, isBlacksmith, ownershipFilter, recipes]);

  const activeRecipe = selectedId
    ? (filteredRecipes.find((r) => r.targetId === selectedId) ?? null)
    : null;

  const activeWeapon =
    isBlacksmith && activeRecipe
      ? getWeaponBaseById(activeRecipe.targetId)
      : undefined;
  const activeGem =
    !isBlacksmith && activeRecipe
      ? getWeaponGemById(activeRecipe.targetId)
      : undefined;
  const activeCrafted = activeRecipe
    ? craftedSet.has(activeRecipe.targetId)
    : false;
  const activeAfford = activeRecipe
    ? canAffordMetaRecipe(gameplay, backpack, stash, activeRecipe)
    : null;

  const headerControls = (
    <div className={npcStyles.tabGroup} role="tablist">
      <button
        aria-selected={view === "craft"}
        className={npcStyles.tabPill}
        data-active={view === "craft"}
        onClick={openCraftTab}
        role="tab"
        type="button"
      >
        {isBlacksmith ? (
          <Hammer aria-hidden="true" size={14} />
        ) : (
          <Gem aria-hidden="true" size={14} />
        )}
        {isBlacksmith ? "Forge" : "Gems"}
      </button>
      <button
        aria-selected={view === "talk"}
        className={npcStyles.tabPill}
        data-active={view === "talk"}
        onClick={() => {
          setDialogueNodeId("greeting");
          setView("talk");
        }}
        role="tab"
        type="button"
      >
        <MessageCircle aria-hidden="true" size={14} />
        Talk
      </button>
    </div>
  );

  const footer = (
    <div className={npcStyles.footerWallet}>
      <div className={npcStyles.footerWalletRow}>
        <Coins aria-hidden="true" color="#ffdb57" size={16} />
        <b>Gold Coins</b>
        <span>{coins}g</span>
      </div>
      <div className={npcStyles.footerWalletRow}>
        {isBlacksmith ? (
          <Hammer aria-hidden="true" color="#ffae51" size={15} />
        ) : (
          <Gem aria-hidden="true" color="#c084fc" size={15} />
        )}
        <b>{isBlacksmith ? "Weapons Forged" : "Gems Cut"}</b>
        <span>
          {craftedCount} / {recipes.length}
        </span>
      </div>
    </div>
  );

  const detailSidePanel =
    view === "craft" &&
    activeRecipe &&
    activeAfford &&
    (activeWeapon || activeGem) ? (
      <MetaRecipeDetailPanel
        activeAfford={activeAfford}
        activeCrafted={activeCrafted}
        activeGem={activeGem}
        activeRecipe={activeRecipe}
        activeWeapon={activeWeapon}
        backpack={backpack}
        coins={coins}
        isBlacksmith={isBlacksmith}
        onClose={() => setSelectedId(null)}
        onCraft={onCraft}
        stash={stash}
      />
    ) : null;

  return (
    <NpcDialogShell
      closeLabel={isBlacksmith ? "Close Bram's Forge" : "Close Lyra's Bench"}
      emoteIcon={
        isBlacksmith ? (
          <Hammer color="#ea580c" size={15} strokeWidth={2.5} />
        ) : (
          <Gem color="#7c3aed" size={15} strokeWidth={2.5} />
        )
      }
      footer={footer}
      headerControls={headerControls}
      interactionKind={view === "talk" ? "dialogue" : "shop"}
      isSpeaking={isTyping}
      npc={npc}
      npcName={isBlacksmith ? "Bram" : "Lyra"}
      npcTitle={isBlacksmith ? "Master Weaponsmith" : "Lapidary & Gemcutter"}
      onClose={onClose}
      roleBadge={isBlacksmith ? "Weaponsmith" : "Gemcutter"}
      sectionTitle={
        view === "talk"
          ? "Conversation"
          : isBlacksmith
            ? "Bram's Forge"
            : "Lyra's Bench"
      }
      sidePanel={detailSidePanel}
      stageTheme={isBlacksmith ? "hearth" : "twilight"}
    >
      {view === "talk" && activeDialogueNode ? (
        <NpcDialogueView
          dialogueNode={activeDialogueNode}
          finishNow={finishNow}
          isTyping={isTyping}
          onSelectChoice={handleSelectDialogueChoice}
          primaryActionTag={DIALOGUE_ACTION_OPEN_STATION}
          revealedCount={revealedCount}
          worldFlags={gameplay.worldFlags}
        />
      ) : (
        <div className={styles.stationPane}>
          {statusMessage ? (
            <div
              className={`${styles.stationQuip} ${styles.stationQuipHighlight}`}
              role="status"
            >
              <p>{statusMessage}</p>
            </div>
          ) : null}

          <div
            className={styles.materialStrip}
            title="Combined Pack + Town Vault materials"
          >
            {MATERIAL_DEFS.map((mat) => {
              const owned = countMaterialAcrossContainers(
                backpack,
                stash,
                mat.id,
              );
              const iconUrl = getMaterialIconUrl(mat.id);
              return (
                <span className={styles.materialChip} key={mat.id}>
                  {iconUrl ? (
                    // biome-ignore lint/performance/noImgElement: lightweight static material icon
                    <img
                      alt={mat.name}
                      className={styles.materialChipImg}
                      src={iconUrl}
                    />
                  ) : null}
                  {owned}
                </span>
              );
            })}
          </div>

          <div className={styles.filterBar}>
            {[
              { id: "all", label: "All" },
              { id: "melee", label: "Melee" },
              { id: "ranged", label: "Ranged" },
              { id: "beam", label: "Beam" },
            ].map((opt) => (
              <button
                className={`${styles.filterPill} ${filterKey === opt.id ? styles.filterPillActive : ""}`}
                key={opt.id}
                onClick={() => setFilterKey(opt.id)}
                type="button"
              >
                {opt.label}
              </button>
            ))}
            <span style={{ flex: 1 }} />
            {(["all", "uncrafted", "crafted"] as const).map((status) => (
              <button
                className={`${styles.filterPill} ${ownershipFilter === status ? styles.filterPillActive : ""}`}
                key={status}
                onClick={() => setOwnershipFilter(status)}
                type="button"
              >
                {status === "all"
                  ? "Any"
                  : status === "crafted"
                    ? "Owned"
                    : "To Craft"}
              </button>
            ))}
          </div>

          <div className={styles.gridWrap}>
            {filteredRecipes.length === 0 ? (
              <div className={styles.emptyState}>
                No recipes match this filter.
              </div>
            ) : (
              <div className={styles.cardGrid}>
                {filteredRecipes.map((recipe) => {
                  const weapon = isBlacksmith
                    ? getWeaponBaseById(recipe.targetId)
                    : undefined;
                  const gem = !isBlacksmith
                    ? getWeaponGemById(recipe.targetId)
                    : undefined;
                  const isCrafted = craftedSet.has(recipe.targetId);
                  const afford = canAffordMetaRecipe(
                    gameplay,
                    backpack,
                    stash,
                    recipe,
                  );
                  const isSelected = activeRecipe?.targetId === recipe.targetId;
                  const accent = weapon?.color ?? gem?.color ?? "#e2e8f0";
                  return (
                    <button
                      aria-pressed={isSelected}
                      className={`${styles.slotCard} ${isSelected ? styles.slotCardSelected : ""}`}
                      key={recipe.id}
                      onClick={() => setSelectedId(recipe.targetId)}
                      style={{ "--slot-bg": `${accent}26` } as CSSProperties}
                      type="button"
                    >
                      {isCrafted ? (
                        <span
                          className={`${styles.badgeTop} ${styles.badgeGreen}`}
                        >
                          Owned
                        </span>
                      ) : afford.affordable ? (
                        <span className={styles.badgeTop}>Ready</span>
                      ) : null}
                      <div className={styles.medallion}>
                        {weapon ? (
                          <WeaponIllustration
                            color={weapon.color}
                            family={weapon.family}
                            size={34}
                            weaponKey={weapon.weaponKey}
                          />
                        ) : gem ? (
                          <FacetedGemIcon
                            color={gem.color}
                            cut={gem.cut}
                            size={32}
                          />
                        ) : null}
                      </div>
                      <span className={styles.cardName}>
                        {weapon?.name ?? gem?.name}
                      </span>
                      <span className={styles.cardSub}>{recipe.coinCost}g</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </NpcDialogShell>
  );
}
