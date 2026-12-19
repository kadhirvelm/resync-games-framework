/** @jsxRuntime automatic */
/** @jsxImportSource react */
import { Plus, Shuffle, Trash2 } from "lucide-react";
import {
  COMBO_MAX_DELAY_SECONDS,
  COMBO_MAX_STEPS,
  COMBO_MIN_DELAY_SECONDS,
  COMBO_MIN_STEPS,
  type ComboMovementOverlay,
  type ComboStepSlot,
  type ComboWeaponConfig,
  encodeComboSteps,
  formatComboSlotLabel,
} from "../logic/comboWeapons";
import { MELEE_WEAPON_CATALOG, MELEE_WEAPON_ORDER } from "../logic/meleeSkills";
import { RANGED_WEAPON_ORDER } from "../logic/rangedProjectiles";
import styles from "../TheWanderersExperience.module.scss";

const slots: ComboStepSlot[] = [
  { kind: "random", pool: "all" },
  { kind: "random", pool: "melee" },
  { kind: "random", pool: "ranged" },
  ...MELEE_WEAPON_ORDER.map((weapon) => ({ kind: "melee" as const, weapon })),
  ...RANGED_WEAPON_ORDER.map((weapon) => ({ kind: "ranged" as const, weapon })),
];
const examples: Pick<
  ComboWeaponConfig,
  "steps" | "movementOverlay" | "stepDelaySeconds"
>[] = [
  {
    movementOverlay: "whip",
    stepDelaySeconds: 0,
    steps: [
      { kind: "melee", weapon: "whip" },
      { kind: "ranged", weapon: "throwing-cards" },
    ],
  },
  {
    movementOverlay: "per-step",
    stepDelaySeconds: 0.2,
    steps: [
      { kind: "melee", weapon: "scythe" },
      { kind: "melee", weapon: "warhammer" },
      { kind: "ranged", weapon: "skull-cannon" },
    ],
  },
  {
    movementOverlay: "katana",
    stepDelaySeconds: 0.16,
    steps: [
      { kind: "melee", weapon: "katana" },
      { kind: "ranged", weapon: "bow" },
      { kind: "ranged", weapon: "chakram" },
    ],
  },
];

/** Explain which footwork the selected pairing adds without promising a second hit. */
function movementHint(move: ComboMovementOverlay, simultaneous: boolean) {
  if (move === "none") return "Attacks won’t move you forward.";
  if (simultaneous) {
    if (move === "per-step")
      return "One shared step using the first melee weapon. Ranged-only combos stay in place.";
    if (move === "random-melee")
      return "All weapons share one randomly chosen step.";
    return `Take one ${MELEE_WEAPON_CATALOG[move].label} step, then fire every weapon together from the same spot.`;
  }
  if (move === "per-step")
    return "Melee attacks step forward. Ranged attacks fire from where you stand.";
  if (move === "random-melee")
    return "Each attack borrows a random melee step. It adds no extra hit.";
  const weapon = MELEE_WEAPON_CATALOG[move];
  return `Each attack steps forward up to ${weapon.lungeDistance} units. Ranged attacks also show the ${weapon.label} swing, but only the projectile hits.`;
}

/** Edit a combo draft and show the weapon order recorded by the preview arena. */
export function ComboWeaponControls({
  combo,
  onChange,
  onRoll,
  preview,
}: {
  combo: ComboWeaponConfig;
  onChange: (config: ComboWeaponConfig) => void;
  onRoll: () => void;
  preview?: string;
}) {
  const simultaneous = combo.stepDelaySeconds === 0;
  const random = combo.mode === "chaos";
  const count = random ? combo.stepCount : combo.steps.length;
  const hasRoll = random || combo.steps.some((s) => s.kind === "random");
  /** Keep the inactive mode’s choices when editing the current one. */
  const patch = (changes: Partial<ComboWeaponConfig>) =>
    onChange({ ...combo, ...changes });
  return (
    <>
      <strong className={styles.debugSubhead}>
        Choose how to pick weapons
      </strong>
      <div className={styles.debugRowGroup}>
        <button
          aria-pressed={random}
          className={styles.debugPillBtn}
          data-hint="Roll a new sequence every time you cast."
          onClick={() => patch({ mode: "chaos" })}
          type="button"
        >
          Chaos · Random
        </button>
        <button
          aria-pressed={!random}
          className={styles.debugPillBtn}
          data-hint="Pick the order or leave a step random."
          onClick={() => patch({ mode: "chain" })}
          type="button"
        >
          Custom chain
        </button>
      </div>
      <div className={styles.comboPreview}>
        <div aria-live="polite">
          <small>
            {hasRoll ? "Sample roll" : "Attack order"} · {count} attacks{" "}
            {simultaneous
              ? "at once"
              : `over ${((count - 1) * combo.stepDelaySeconds).toFixed(2)}s`}
          </small>
          <strong>{preview ?? "Press Play to see the sequence"}</strong>
        </div>
        {hasRoll && (
          <button
            className={styles.debugMiniBtn}
            onClick={onRoll}
            type="button"
          >
            <Shuffle aria-hidden="true" size={13} /> Reroll preview
          </button>
        )}
      </div>
      {random ? (
        <>
          <strong className={styles.debugSubhead}>
            Choose weapons and length
          </strong>
          <div className={styles.debugRowGroup}>
            {(["all", "melee", "ranged"] as const).map((pool) => (
              <button
                aria-pressed={combo.pool === pool}
                className={styles.debugPillBtn}
                key={pool}
                onClick={() => patch({ pool })}
                type="button"
              >
                {
                  {
                    all: "All weapons",
                    melee: "Melee only",
                    ranged: "Ranged only",
                  }[pool]
                }
              </button>
            ))}
          </div>
          <div className={styles.debugRowGroup}>
            {Array.from(
              { length: COMBO_MAX_STEPS - COMBO_MIN_STEPS + 1 },
              (_, i) => i + COMBO_MIN_STEPS,
            ).map((n) => (
              <button
                aria-pressed={combo.stepCount === n}
                className={styles.debugPillBtn}
                key={n}
                onClick={() => patch({ stepCount: n })}
                type="button"
              >
                {n} attacks
              </button>
            ))}
          </div>
          <p className={styles.debugHint}>
            No weapon repeats twice in a row. Rerolling only changes the
            preview.
          </p>
        </>
      ) : (
        <>
          <strong className={styles.debugSubhead}>Build your sequence</strong>
          <details>
            <summary>Start from an example</summary>
            <div className={styles.debugRowGroup}>
              {examples.map((example) => (
                <button
                  className={styles.debugPillBtn}
                  key={encodeComboSteps(example.steps)}
                  onClick={() => patch(example)}
                  type="button"
                >
                  {example.steps
                    .map(formatComboSlotLabel)
                    .join(example.stepDelaySeconds === 0 ? " + " : " → ")}
                </button>
              ))}
            </div>
          </details>
          <p className={styles.debugHint}>
            {simultaneous
              ? "All attacks fire together."
              : "Attacks fire from top to bottom."}{" "}
            Choose Random for a surprise on that step.
          </p>
          {combo.steps.map((slot, index) => (
            <div
              className={styles.comboStep}
              key={["first", "second", "third", "fourth", "fifth"][index]}
            >
              <b>{index + 1}</b>
              <select
                aria-label={`Combo step ${index + 1} weapon`}
                onChange={(e) => {
                  const next = slots.find(
                    (s) => encodeComboSteps([s]) === e.target.value,
                  );
                  if (next)
                    patch({
                      steps: combo.steps.map((s, i) =>
                        i === index ? next : s,
                      ),
                    });
                }}
                value={encodeComboSteps([slot])}
              >
                {(["random", "melee", "ranged"] as const).map((kind) => (
                  <optgroup
                    key={kind}
                    label={
                      { melee: "Melee", random: "Random", ranged: "Ranged" }[
                        kind
                      ]
                    }
                  >
                    {slots
                      .filter((s) => s.kind === kind)
                      .map((s) => {
                        const value = encodeComboSteps([s]);
                        return (
                          <option key={value} value={value}>
                            {value === "x:all"
                              ? "Random weapon"
                              : formatComboSlotLabel(s)}
                          </option>
                        );
                      })}
                  </optgroup>
                ))}
              </select>
              <span>
                {simultaneous || index === 0
                  ? "Start"
                  : `+${(index * combo.stepDelaySeconds).toFixed(2)}s`}
              </span>
              {count > COMBO_MIN_STEPS && (
                <button
                  aria-label={`Remove combo step ${index + 1}`}
                  className={styles.debugMiniBtn}
                  onClick={() =>
                    patch({ steps: combo.steps.filter((_, i) => i !== index) })
                  }
                  type="button"
                >
                  <Trash2 size={14} />
                </button>
              )}
            </div>
          ))}
          {count < COMBO_MAX_STEPS && (
            <div>
              <button
                className={styles.debugMiniBtn}
                onClick={() =>
                  patch({
                    steps: [...combo.steps, { kind: "random", pool: "all" }],
                  })
                }
                type="button"
              >
                <Plus size={14} /> Add attack ({count}/{COMBO_MAX_STEPS})
              </button>
            </div>
          )}
        </>
      )}
      <strong className={styles.debugSubhead}>
        Time between attacks ·{" "}
        {simultaneous ? "All at once" : `${combo.stepDelaySeconds.toFixed(2)}s`}
      </strong>
      <label className={styles.comboTempo}>
        0s · Together
        <input
          aria-label="Time between attacks"
          max={COMBO_MAX_DELAY_SECONDS}
          min={COMBO_MIN_DELAY_SECONDS}
          onChange={(e) => patch({ stepDelaySeconds: Number(e.target.value) })}
          step={0.01}
          type="range"
          value={combo.stepDelaySeconds}
        />
        Slower
      </label>
      <label className={styles.comboMovement}>
        Movement
        <select
          onChange={(e) =>
            patch({ movementOverlay: e.target.value as ComboMovementOverlay })
          }
          value={combo.movementOverlay}
        >
          <option value="per-step">
            {simultaneous
              ? "Use the first melee weapon’s movement"
              : "Use each weapon’s movement"}
          </option>
          <option value="none">Stay in place</option>
          <option value="random-melee">
            {simultaneous
              ? "One random movement"
              : "Random movement per attack"}
          </option>
          <optgroup label="Use the same movement for every attack">
            {MELEE_WEAPON_ORDER.map((w) => (
              <option key={w} value={w}>
                {MELEE_WEAPON_CATALOG[w].label} movement
              </option>
            ))}
          </optgroup>
        </select>
      </label>
      <p className={styles.debugHint}>
        {movementHint(combo.movementOverlay, simultaneous)}
      </p>
    </>
  );
}
