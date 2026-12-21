/** @jsxRuntime automatic */
/** @jsxImportSource react */
"use client";

import type { PowerParamScalar } from "@resync-game-framework/api";
import type { PowerParameterSpec } from "../../logic/powerLab/types";
import styles from "./PowerEditor.module.scss";

export interface ParameterControlsProps {
  /** Node ID used to build stable accessible input IDs. */
  nodeId: string;
  /** Called when the user edits a parameter value. */
  onChange: (spec: PowerParameterSpec, value: PowerParamScalar) => void;
  /** Called when the user clicks Reset on a parameter. */
  onReset: (spec: PowerParameterSpec) => void;
  /** Parameter specifications from `PowerNodeDescriptor.parameters`. */
  parameters: readonly PowerParameterSpec[];
  /** Current authored parameter values on the node. */
  values: Readonly<Record<string, PowerParamScalar>>;
}

function formatEffectiveValue(
  spec: PowerParameterSpec,
  value: PowerParamScalar,
): string {
  if (typeof value === "boolean") {
    return value ? "On" : "Off";
  }
  if (typeof value === "number") {
    const formatted = Number.isInteger(value)
      ? String(value)
      : value.toFixed(2);
    return spec.unit ? `${formatted} ${spec.unit}` : formatted;
  }
  return spec.unit ? `${value} ${spec.unit}` : String(value);
}

/**
 * Renders typed, accessible parameter controls from `PowerNodeDescriptor.parameters`
 * including plain-language explanations, units, min/max/step bounds, effective
 * value readout, and per-field reset-to-default actions.
 * @param props - Parameter specs, current values, and change/reset callbacks
 * @returns Typed parameter controls list
 */
export function ParameterControls({
  nodeId,
  onChange,
  onReset,
  parameters,
  values,
}: ParameterControlsProps) {
  if (parameters.length === 0) {
    return (
      <div className={styles.paramMeta}>
        No editable parameters for this node.
      </div>
    );
  }

  return (
    <div className={styles.paramList}>
      {parameters.map((spec) => {
        const currentValue = values[spec.key] ?? spec.defaultValue;
        const isDefault = currentValue === spec.defaultValue;
        const inputId = `pe-param-${nodeId}-${spec.key}`;
        const descId = `pe-param-desc-${nodeId}-${spec.key}`;
        const unitLabel = spec.unit ? ` (${spec.unit})` : "";

        return (
          <div className={styles.paramRow} key={spec.key}>
            <div className={styles.paramHeader}>
              <label className={styles.fieldLabel} htmlFor={inputId}>
                {spec.label}
                {unitLabel}
              </label>
              <div className={styles.treeActions}>
                <span
                  className={styles.treeBadge}
                  data-effective-value={String(currentValue)}
                >
                  Effective: {formatEffectiveValue(spec, currentValue)}
                </span>
                <button
                  aria-label={`Reset ${spec.label} to default (${String(spec.defaultValue)})`}
                  className={styles.iconBtn}
                  disabled={isDefault}
                  onClick={() => onReset(spec)}
                  type="button"
                >
                  Reset
                </button>
              </div>
            </div>

            <div className={styles.paramMeta} id={descId}>
              {spec.explanation}
              {spec.kind === "number" &&
              (spec.min !== undefined ||
                spec.max !== undefined ||
                spec.step !== undefined)
                ? ` · Range ${spec.min ?? "−∞"}–${spec.max ?? "∞"}${spec.step !== undefined ? `, step ${spec.step}` : ""}${spec.unit ? ` ${spec.unit}` : ""}`
                : ""}
              {` · Default: ${formatEffectiveValue(spec, spec.defaultValue)}`}
            </div>

            {spec.kind === "number" ? (
              <div className={styles.paramControlRow}>
                <input
                  aria-describedby={descId}
                  aria-label={`${spec.label} slider`}
                  className={styles.rangeInput}
                  max={spec.max}
                  min={spec.min}
                  onChange={(e) => {
                    const parsed = Number(e.target.value);
                    if (Number.isFinite(parsed)) {
                      onChange(spec, parsed);
                    }
                  }}
                  step={spec.step ?? "any"}
                  type="range"
                  value={
                    typeof currentValue === "number"
                      ? currentValue
                      : Number(spec.defaultValue)
                  }
                />
                <input
                  aria-describedby={descId}
                  className={styles.numberInput}
                  id={inputId}
                  max={spec.max}
                  min={spec.min}
                  onChange={(e) => {
                    const parsed = Number(e.target.value);
                    if (Number.isFinite(parsed)) {
                      onChange(spec, parsed);
                    }
                  }}
                  step={spec.step ?? "any"}
                  type="number"
                  value={
                    typeof currentValue === "number"
                      ? currentValue
                      : Number(spec.defaultValue)
                  }
                />
                {spec.unit ? (
                  <span className={styles.paramMeta}>{spec.unit}</span>
                ) : null}
              </div>
            ) : null}

            {spec.kind === "boolean" ? (
              <label className={styles.checkboxLabel} htmlFor={inputId}>
                <input
                  aria-describedby={descId}
                  checked={Boolean(currentValue)}
                  id={inputId}
                  onChange={(e) => onChange(spec, e.target.checked)}
                  type="checkbox"
                />
                <span>{currentValue ? "Enabled" : "Disabled"}</span>
              </label>
            ) : null}

            {spec.kind === "enum" ? (
              <select
                aria-describedby={descId}
                className={styles.select}
                id={inputId}
                onChange={(e) => onChange(spec, e.target.value)}
                value={String(currentValue)}
              >
                {(spec.options ?? [String(currentValue)]).map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}
