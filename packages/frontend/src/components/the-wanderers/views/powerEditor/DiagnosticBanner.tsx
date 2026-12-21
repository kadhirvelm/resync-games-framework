/** @jsxRuntime automatic */
/** @jsxImportSource react */
"use client";

import type { CompatibilityDiagnostic } from "../../logic/powerLab/types";
import type { PrerequisiteFixOption } from "../../logic/powerLab/validation";
import styles from "./PowerEditor.module.scss";

export interface DiagnosticBannerProps {
  autoFixes?: readonly PrerequisiteFixOption[];
  diagnostics: readonly CompatibilityDiagnostic[];
  emptyMessage?: string;
  onApplyAutoFix?: (autoFixFeatureId: string) => void;
}

const KIND_LABELS: Record<CompatibilityDiagnostic["kind"], string> = {
  compatible: "Compatible",
  incompatible: "Incompatible",
  requires: "Requires",
  situational: "Situational",
  synergy: "Synergy",
};

const KIND_CLASS: Record<CompatibilityDiagnostic["kind"], string> = {
  compatible: styles.diagCompatible ?? "",
  incompatible: styles.diagIncompatible ?? "",
  requires: styles.diagRequires ?? "",
  situational: styles.diagSituational ?? "",
  synergy: styles.diagSynergy ?? "",
};

/**
 * Renders inline C1 compatibility diagnostics beside controls (never hover-only).
 * Displays all 5 diagnostic kinds (`compatible`, `synergy`, `requires`,
 * `situational`, `incompatible`) with explicit text labels and optional 1-click
 * safe prerequisite auto-fix buttons.
 * @param props - Diagnostics, optional auto-fix safety metadata, and fix callback
 * @returns Accessible diagnostic list
 */
export function DiagnosticBanner({
  autoFixes = [],
  diagnostics,
  emptyMessage,
  onApplyAutoFix,
}: DiagnosticBannerProps) {
  if (diagnostics.length === 0) {
    if (!emptyMessage) return null;
    return (
      <div className={styles.diagList} role="status">
        <div className={`${styles.diagItem} ${styles.diagCompatible}`}>
          <div className={styles.diagBody}>
            <span className={styles.diagKind}>Compatible</span>
            <span>{emptyMessage}</span>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div aria-live="polite" className={styles.diagList} role="status">
      {diagnostics.map((diag, idx) => {
        const fixId = diag.autoFixFeatureId;
        const fixOption = fixId
          ? autoFixes.find(
              (f) =>
                f.autoFixFeatureId === fixId &&
                (f.targetFeatureId === diag.featureId || !f.targetFeatureId),
            )
          : undefined;
        const canFix =
          diag.kind === "requires" &&
          Boolean(fixId) &&
          Boolean(onApplyAutoFix) &&
          (fixOption ? fixOption.safe : true);
        const fixUnsafeReason =
          diag.kind === "requires" && fixOption && !fixOption.safe
            ? fixOption.unsafeReason
            : undefined;
        const key = `${diag.kind}-${diag.featureId}-${diag.nodeId ?? ""}-${diag.relatedFeatureId ?? ""}-${idx}`;

        return (
          <div
            className={`${styles.diagItem} ${KIND_CLASS[diag.kind]}`}
            data-diag-kind={diag.kind}
            key={key}
            role={diag.kind === "incompatible" ? "alert" : undefined}
          >
            <div className={styles.diagBody}>
              <span className={styles.diagKind}>{KIND_LABELS[diag.kind]}</span>
              <span>{diag.message}</span>
              {fixUnsafeReason ? (
                <span className={styles.diagUnsafeNote}>
                  Auto-fix blocked: {fixUnsafeReason}
                </span>
              ) : null}
            </div>
            {canFix && fixId && onApplyAutoFix ? (
              <button
                aria-label={`${fixOption?.label ?? `Add ${fixId}`} to resolve prerequisite`}
                className={styles.actionBtn}
                data-autofix-id={fixId}
                onClick={() => onApplyAutoFix(fixId)}
                type="button"
              >
                {fixOption?.label ?? `Add ${fixId}`}
              </button>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}
