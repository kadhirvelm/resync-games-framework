/** @jsxRuntime automatic */
/** @jsxImportSource react */
"use client";

import { useState } from "react";
import { COMPANION_RELATION_CATALOG } from "../logic/companionRelations";
import {
  DEFAULT_ACTIVATION_BUDGET_PER_TICK,
  MAX_TRIGGER_DEPTH,
} from "../logic/conditionalTriggers";
import { MELEE_BEHAVIOR_CATALOG } from "../logic/meleeBehaviors";
import { MOVEMENT_MECHANIC_CATALOG } from "../logic/movementMechanics";
import {
  MAX_PAYLOAD_ACTIVATIONS_PER_STEP,
  MAX_PAYLOAD_DEPTH,
  PROJECTILE_BEHAVIOR_CATALOG,
} from "../logic/projectileBehaviors";
import { RESOURCE_MECHANIC_CATALOG } from "../logic/resourceMechanics";
import {
  type ComboActionKind,
  type ComboFieldElement,
  FIELD_COMBO_MATRIX,
  SPATIAL_ENTITY_CATALOG,
} from "../logic/spatialFields";
import { ELEMENTAL_REACTIONS, STATUS_CATALOG } from "../logic/statusReactions";
import styles from "../TheWanderersExperience.module.scss";

type FoundationSection =
  | "companions"
  | "melee"
  | "movement"
  | "ranged"
  | "reactions"
  | "resources"
  | "spatial"
  | "statuses";

const SECTIONS: readonly [FoundationSection, string][] = [
  ["ranged", "Ranged (14)"],
  ["melee", "Melee (14)"],
  ["statuses", "Statuses (28)"],
  ["reactions", "Reactions (12)"],
  ["spatial", "Spatial (16)"],
  ["movement", "Movement (24)"],
  ["resources", "Resources (13)"],
  ["companions", "Companions (15)"],
];

const FIELD_ELEMENTS: readonly ComboFieldElement[] = [
  "fire",
  "frost",
  "poison",
  "lightning",
  "healing",
  "shadow",
  "gravity",
];

const FIELD_ACTIONS: readonly ComboActionKind[] = [
  "projectile",
  "melee",
  "dodge",
];

export interface FoundationsExplorerProps {
  /**
   * Optional deep-link callback fired when a mechanic entry is selected.
   * Receives the canonical `PowerNodeRegistry` feature ID (e.g. `"status:wet"`,
   * `"proj-behavior:sticky"`, `"field-combo:fire:projectile"`).
   * When omitted, entries render in read-only reference mode.
   */
  onSelectFeature?: (featureId: string) => void;
}

/**
 * Renders a Foundation card entry as an actionable deep-link button when
 * `onSelectFeature` is provided, or as a read-only reference card otherwise.
 */
function FoundationCard({
  actionLabel = "Edit →",
  detail,
  featureId,
  onSelectFeature,
  subtitle,
  title,
}: {
  actionLabel?: string;
  detail: string;
  featureId: string;
  onSelectFeature?: (featureId: string) => void;
  subtitle?: string;
  title: string;
}) {
  const body = (
    <div className={styles.debugTreeCardText}>
      <strong>
        {title} {subtitle ? <small>({subtitle})</small> : null}
      </strong>
      <span>{detail}</span>
    </div>
  );

  if (!onSelectFeature) {
    return (
      <div className={styles.debugTreeCard} data-feature-id={featureId}>
        {body}
      </div>
    );
  }

  return (
    <button
      aria-label={`${title} — open in Power Editor (${featureId})`}
      className={styles.debugTreeCard}
      data-feature-id={featureId}
      onClick={() => onSelectFeature(featureId)}
      style={{
        cursor: "pointer",
        justifyContent: "space-between",
        textAlign: "left",
        width: "100%",
      }}
      type="button"
    >
      {body}
      <small style={{ flexShrink: 0, fontWeight: 700, opacity: 0.85 }}>
        {actionLabel}
      </small>
    </button>
  );
}

/**
 * Browsable reference & deep-link exploration view inside the Power Sketchbook modal
 * exposing every composable combat foundation module (advanced ranged, melee,
 * statuses, elemental reactions, spatial fields & 7x3 combo matrix, movement,
 * resources, companion relations, and trigger guardrails).
 * @param props - Optional deep-link callback to jump straight into editing a mechanic
 * @returns Foundations browser panel
 */
export function FoundationsExplorer({
  onSelectFeature,
}: FoundationsExplorerProps) {
  const [section, setSection] = useState<FoundationSection>("ranged");

  return (
    <div className={styles.debugSection}>
      <div className={styles.branchTitle}>
        <div>
          <strong>Mechanics catalog</strong>
          <p className={styles.debugHint}>
            Every mechanic the engine supports.
            {onSelectFeature
              ? " Click one to add it to your recipe and open the Recipe tab."
              : ""}
          </p>
        </div>
        <small
          className={styles.debugHint}
          title="Max trigger depth / max payload depth · trigger activations per tick / payload activations per step"
        >
          Safety limits: depth {MAX_TRIGGER_DEPTH}/{MAX_PAYLOAD_DEPTH} · budget{" "}
          {DEFAULT_ACTIVATION_BUDGET_PER_TICK}/
          {MAX_PAYLOAD_ACTIVATIONS_PER_STEP}
        </small>
      </div>

      <div className={styles.debugRowGroup}>
        {SECTIONS.map(([id, label]) => (
          <button
            aria-pressed={section === id}
            className={styles.debugPillBtn}
            data-section-id={id}
            key={id}
            onClick={() => setSection(id)}
            type="button"
          >
            {label}
          </button>
        ))}
      </div>

      {section === "ranged" ? (
        <div className={styles.debugList}>
          {Object.entries(PROJECTILE_BEHAVIOR_CATALOG).map(([key, item]) => (
            <FoundationCard
              detail={item.hint}
              featureId={`proj-behavior:${key}`}
              key={key}
              onSelectFeature={onSelectFeature}
              subtitle={item.category}
              title={item.label}
            />
          ))}
        </div>
      ) : null}

      {section === "melee" ? (
        <div className={styles.debugList}>
          {Object.entries(MELEE_BEHAVIOR_CATALOG).map(([key, item]) => (
            <FoundationCard
              detail={item.hint}
              featureId={`melee-behavior:${key}`}
              key={key}
              onSelectFeature={onSelectFeature}
              subtitle={item.category}
              title={item.label}
            />
          ))}
        </div>
      ) : null}

      {section === "statuses" ? (
        <div className={styles.debugRowGroup}>
          {Object.entries(STATUS_CATALOG).map(([key, item]) => {
            const featureId = `status:${key}`;
            const label = `${item.category} · ${item.hint}`;
            if (!onSelectFeature) {
              return (
                <span
                  className={styles.debugPillBtn}
                  data-feature-id={featureId}
                  data-hint={label}
                  key={key}
                  style={{ borderLeft: `4px solid ${item.color}` }}
                >
                  {item.label}
                </span>
              );
            }
            return (
              <button
                aria-label={`Add status ${item.label} (${label})`}
                className={styles.debugPillBtn}
                data-feature-id={featureId}
                data-hint={label}
                key={key}
                onClick={() => onSelectFeature(featureId)}
                style={{ borderLeft: `4px solid ${item.color}` }}
                type="button"
              >
                {item.label} +
              </button>
            );
          })}
        </div>
      ) : null}

      {section === "reactions" ? (
        <div className={styles.debugList}>
          {ELEMENTAL_REACTIONS.map((rx) => (
            <FoundationCard
              detail={rx.effectSummary}
              featureId={`reaction:${rx.id}`}
              key={rx.id}
              onSelectFeature={onSelectFeature}
              title={`${rx.label} (${rx.primary} + ${rx.secondary})`}
            />
          ))}
        </div>
      ) : null}

      {section === "spatial" ? (
        <>
          <strong className={styles.debugSubhead}>Spatial Entities (16)</strong>
          <div className={styles.debugRowGroup}>
            {Object.entries(SPATIAL_ENTITY_CATALOG).map(([key, item]) => {
              const featureId = `spatial:${key}`;
              if (!onSelectFeature) {
                return (
                  <span
                    className={styles.debugPillBtn}
                    data-feature-id={featureId}
                    data-hint={item.hint}
                    key={key}
                    style={{ borderLeft: `4px solid ${item.color}` }}
                  >
                    {item.label}
                  </span>
                );
              }
              return (
                <button
                  aria-label={`Add spatial entity ${item.label} (${item.hint})`}
                  className={styles.debugPillBtn}
                  data-feature-id={featureId}
                  data-hint={item.hint}
                  key={key}
                  onClick={() => onSelectFeature(featureId)}
                  style={{ borderLeft: `4px solid ${item.color}` }}
                  type="button"
                >
                  {item.label} +
                </button>
              );
            })}
          </div>
          <strong className={styles.debugSubhead}>
            Elemental Field Combos (7 × 3)
          </strong>
          <div className={styles.debugList}>
            {FIELD_ELEMENTS.map((el) => (
              <div className={styles.debugTreeCard} key={el}>
                <div className={styles.debugTreeCardText}>
                  <strong style={{ textTransform: "capitalize" }}>{el}</strong>
                  <div className={styles.debugRowGroup}>
                    {FIELD_ACTIONS.map((act) => {
                      const combo = FIELD_COMBO_MATRIX[el][act];
                      const featureId = `field-combo:${el}:${act}`;
                      if (!onSelectFeature) {
                        return (
                          <span
                            className={styles.debugPillBtn}
                            data-feature-id={featureId}
                            key={act}
                          >
                            {act}: {combo.label}
                          </span>
                        );
                      }
                      return (
                        <button
                          aria-label={`Open ${el} ${act} field combo: ${combo.label}`}
                          className={styles.debugPillBtn}
                          data-feature-id={featureId}
                          key={act}
                          onClick={() => onSelectFeature(featureId)}
                          type="button"
                        >
                          {act}: {combo.label} →
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </>
      ) : null}

      {section === "movement" ? (
        <div className={styles.debugList}>
          {Object.entries(MOVEMENT_MECHANIC_CATALOG).map(([key, item]) => (
            <FoundationCard
              detail={item.hint}
              featureId={`movement:${key}`}
              key={key}
              onSelectFeature={onSelectFeature}
              title={item.label}
            />
          ))}
        </div>
      ) : null}

      {section === "resources" ? (
        <div className={styles.debugList}>
          {Object.entries(RESOURCE_MECHANIC_CATALOG).map(([key, item]) => (
            <FoundationCard
              detail={item.hint}
              featureId={`resource:${key}`}
              key={key}
              onSelectFeature={onSelectFeature}
              title={item.label}
            />
          ))}
        </div>
      ) : null}

      {section === "companions" ? (
        <div className={styles.debugList}>
          {Object.entries(COMPANION_RELATION_CATALOG).map(([key, item]) => (
            <FoundationCard
              detail={item.hint}
              featureId={`companion-relation:${key}`}
              key={key}
              onSelectFeature={onSelectFeature}
              title={item.label}
            />
          ))}
        </div>
      ) : null}
    </div>
  );
}
