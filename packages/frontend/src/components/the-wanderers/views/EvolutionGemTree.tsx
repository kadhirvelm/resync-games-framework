import { Flame, Leaf, List, Snowflake } from "lucide-react";
import Image from "next/image";
import { type CSSProperties, useEffect, useRef } from "react";
import { getEvolutionOrbVisualPath } from "../data/pickupVisualSet";
import type {
  CompendiumCatalogEntry,
  CompendiumState,
} from "../logic/compendium";
import {
  adjacentGem,
  evolutionRoute,
  evolutionTrees,
  gemLabel,
} from "../logic/compendium/evolutionTree";
import styles from "./CompendiumModal.module.scss";

const elements = {
  ember: { color: "#b64219", Icon: Flame, label: "Ember", paper: "#ffe0c1" },
  frost: {
    color: "#09699c",
    Icon: Snowflake,
    label: "Frost",
    paper: "#d2f2ff",
  },
  verdant: { color: "#26724b", Icon: Leaf, label: "Earth", paper: "#d7f4c9" },
};

/** Show one complete elemental tree and highlight the selected gem's ancestors. */
export function EvolutionGemTree({
  book,
  selected,
  select,
  showList,
}: {
  book: CompendiumState;
  selected: CompendiumCatalogEntry;
  select: (id: string) => void;
  showList: () => void;
}) {
  const tree = evolutionTrees.find(
    (t) => t.root.evolution?.affinity === selected.evolution?.affinity,
  );
  const route = evolutionRoute(selected);
  const canvas = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!tree) return;
    const index = tree.nodes.findIndex((node) => node.entry === selected);
    const node = canvas.current?.querySelectorAll("button")[index];
    if (!node) return;
    if (
      document.activeElement === document.body ||
      canvas.current?.contains(document.activeElement)
    )
      node.focus({ preventScroll: true });
    node.scrollIntoView({ block: "nearest" });
  }, [selected, tree]);
  if (!tree || !selected.evolution) return null;
  const theme = elements[selected.evolution.affinity];
  const unread = tree.nodes.find(
    ({ entry }) => entry !== selected && book.entries[entry.id]?.unviewed,
  );
  return (
    <>
      <div className={styles.treeTools}>
        {evolutionTrees.map(({ root, nodes }) => {
          if (!root.evolution) return null;
          const { Icon, label, paper } = elements[root.evolution.affinity];
          const count = nodes.filter(
            (n) => book.entries[n.entry.id]?.state === "recorded",
          ).length;
          const fresh = nodes.some((n) => book.entries[n.entry.id]?.unviewed);
          return (
            <button
              aria-pressed={tree.root === root}
              key={root.id}
              onClick={() => select(root.id)}
              style={{ "--tab": paper } as CSSProperties}
              type="button"
            >
              <Icon size={16} />
              {label}{" "}
              <span>
                {count}/{nodes.length}
              </span>
              {fresh && <b title="New gem">!</b>}
            </button>
          );
        })}
        <button onClick={showList} type="button">
          <List size={15} />
          List
        </button>
      </div>
      <div
        className={styles.treeScroll}
        style={
          { "--branch": theme.color, "--tint": theme.paper } as CSSProperties
        }
      >
        <div className={styles.levels}>
          <span>Lv. 10 · Path</span>
          <span>Lv. 20 · Branch</span>
          <span>Lv. 30 · Apex</span>
        </div>
        <div className={styles.tree} ref={canvas}>
          <svg
            aria-hidden="true"
            preserveAspectRatio="none"
            viewBox="0 0 100 180"
          >
            {[...tree.nodes]
              .sort(
                (a, b) =>
                  Number(route.includes(a.entry)) -
                  Number(route.includes(b.entry)),
              )
              .map(({ entry, row, column }) => {
                const parent = tree.nodes.find(
                  (n) => n.entry.id === entry.evolution?.parentId,
                );
                if (!parent) return null;
                const x = column === 2 ? 29.5 : 64.5;
                return (
                  <path
                    d={`M${x - 4},${parent.row * 20 - 10} H${x} V${row * 20 - 10} H${x + 4}`}
                    data-lit={route.includes(entry)}
                    key={entry.id}
                  />
                );
              })}
          </svg>
          {tree.nodes.map(({ entry, row, column }) => {
            const form = entry.evolution;
            if (!form) return null;
            const progress = book.entries[entry.id];
            const label = gemLabel(book, entry);
            const active = entry === selected;
            return (
              <button
                aria-label={`${theme.label}, level ${form.unlockLevel}, ${label}, row ${row}`}
                aria-pressed={active}
                className={styles.gemNode}
                data-route={route.includes(entry)}
                data-state={progress?.state ?? "unseen"}
                key={entry.id}
                onClick={() => select(entry.id)}
                onKeyDown={(event) => {
                  if (!event.key.startsWith("Arrow")) return;
                  event.preventDefault();
                  event.stopPropagation();
                  const next = adjacentGem(tree, entry, event.key);
                  if (next) select(next);
                }}
                style={{ gridColumn: column, gridRow: row }}
                tabIndex={active ? 0 : -1}
                type="button"
              >
                {progress ? (
                  <Image
                    alt=""
                    height={38}
                    src={getEvolutionOrbVisualPath(form.affinity, form.formId)}
                    unoptimized={true}
                    width={38}
                  />
                ) : (
                  <b>?</b>
                )}
                <span>{label}</span>
                {progress?.unviewed && <i>!</i>}
              </button>
            );
          })}
        </div>
      </div>
      <div className={styles.treeFoot}>
        <span>Gold shows the path. Choose one gem per tier.</span>
        {unread && (
          <button onClick={() => select(unread.entry.id)} type="button">
            Next new
          </button>
        )}
      </div>
    </>
  );
}
