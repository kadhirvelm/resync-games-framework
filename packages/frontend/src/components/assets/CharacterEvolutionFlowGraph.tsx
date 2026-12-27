"use client";

import type { CharacterAnimationAsset } from "@resync-game-framework/api";
import {
  Background,
  BackgroundVariant,
  Controls,
  type Edge,
  Handle,
  MiniMap,
  type Node,
  type NodeProps,
  Position,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import {
  createContext,
  type MouseEvent as ReactMouseEvent,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import styles from "./CharacterAnimationPanel.module.scss";
import {
  type AnimationBranchElement,
  type AnimationBranchGroup,
  computeCharacterGraphLayout,
  getAnimationLevelBadge,
  getEvolutionGemUrl,
  getLineageNodeIds,
  getShortAnimationName,
} from "./characterAnimationTree";

interface HoverLineageState {
  activeLineage: ReadonlySet<string>;
  hasHover: boolean;
}

const EMPTY_LINEAGE: ReadonlySet<string> = new Set();

const HoverLineageContext = createContext<HoverLineageState>({
  activeLineage: EMPTY_LINEAGE,
  hasHover: false,
});

interface EvolutionNodeData extends Record<string, unknown> {
  accent: AnimationBranchElement | "base";
  asset: CharacterAnimationAsset;
  column: 0 | 1 | 2 | 3;
  onHover: (id: string | null) => void;
  onSelect: (asset: CharacterAnimationAsset) => void;
}

interface HeaderNodeData extends Record<string, unknown> {
  label: string;
  sublabel: string;
}

type EvolutionFlowNode = Node<EvolutionNodeData, "evolutionNode">;
type HeaderFlowNode = Node<HeaderNodeData, "tierHeader">;
type AnyFlowNode = EvolutionFlowNode | HeaderFlowNode;

const EDGE_COLORS: Record<
  AnimationBranchElement | "base",
  { base: string; highlight: string }
> = {
  base: { base: "#a8a29e", highlight: "#18181b" },
  earth: { base: "#86efac", highlight: "#16a34a" },
  fire: { base: "#fdba74", highlight: "#ea580c" },
  frost: { base: "#7dd3fc", highlight: "#0284c7" },
};

/**
 * Custom React Flow node displaying a static transparent portrait card for one
 * character evolution form, with left/right ports and click-to-animate trigger.
 */
function EvolutionNodeCard({ data, id }: NodeProps<EvolutionFlowNode>) {
  const { activeLineage, hasHover } = useContext(HoverLineageContext);
  const highlighted = hasHover && activeLineage.has(id);
  const dimmed = hasHover && !highlighted;
  const shortName = getShortAnimationName(data.asset.title);
  const levelBadge = getAnimationLevelBadge(data.asset.title);
  const gemUrl = getEvolutionGemUrl(data.asset.id);

  return (
    <button
      className={`${styles.flowNodeCard} nopan nodrag`}
      data-accent={data.accent}
      data-column={data.column}
      data-dimmed={dimmed}
      data-has-gem={gemUrl !== null}
      data-highlighted={highlighted}
      onBlur={() => data.onHover(null)}
      onClick={(event) => {
        event.stopPropagation();
        data.onSelect(data.asset);
      }}
      onFocus={() => data.onHover(data.asset.id)}
      title={`${data.asset.title} — click to play animations`}
      type="button"
    >
      {data.column > 0 ? (
        <Handle
          className={styles.flowHandle}
          isConnectable={false}
          position={Position.Left}
          type="target"
        />
      ) : null}

      <div className={styles.graphNodeThumb}>
        {/* biome-ignore lint/performance/noImgElement: static transparent portrait */}
        <img
          alt={data.asset.title}
          className={styles.graphNodeImg}
          draggable={false}
          loading="lazy"
          src={data.asset.portraitUrl}
        />
      </div>

      {gemUrl ? (
        <div
          className={styles.graphNodeGem}
          title={`Evolution gem for ${shortName}`}
        >
          {/* biome-ignore lint/performance/noImgElement: static evolution gem orb */}
          <img
            alt={`${shortName} evolution gem`}
            className={styles.graphNodeGemImg}
            draggable={false}
            loading="lazy"
            src={gemUrl}
          />
        </div>
      ) : null}

      <div className={styles.graphNodeCopy}>
        <span className={styles.graphNodeTitle}>{shortName}</span>
        <span className={styles.graphNodeMeta}>
          {levelBadge ? (
            <span className={styles.graphNodeLevel}>{levelBadge}</span>
          ) : null}
          <span>{data.asset.clips.length} clips</span>
        </span>
      </div>

      {data.column < 3 ? (
        <Handle
          className={styles.flowHandle}
          isConnectable={false}
          position={Position.Right}
          type="source"
        />
      ) : null}
    </button>
  );
}

/** Non-interactive column header node that pans & zooms with the graph. */
function TierHeaderNode({ data }: NodeProps<HeaderFlowNode>) {
  return (
    <div className={styles.flowColHeader}>
      <span className={styles.graphColTitle}>{data.label}</span>
      <span className={styles.graphColSub}>{data.sublabel}</span>
    </div>
  );
}

const NODE_TYPES = {
  evolutionNode: EvolutionNodeCard,
  tierHeader: TierHeaderNode,
};

interface InnerFlowProps {
  branches: readonly AnimationBranchGroup[];
  filterKey: string;
  onSelect: (asset: CharacterAnimationAsset) => void;
  root: CharacterAnimationAsset | null;
}

function CharacterEvolutionFlowInner({
  branches,
  filterKey,
  onSelect,
  root,
}: InnerFlowProps) {
  const { fitView } = useReactFlow();
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  const layout = useMemo(
    () => computeCharacterGraphLayout(root, branches),
    [root, branches],
  );
  const activeLineage = useMemo(
    () => getLineageNodeIds(hoveredId, layout.nodes),
    [hoveredId, layout.nodes],
  );

  // Smoothly re-fit the viewport whenever the element branch filter changes
  useEffect(() => {
    void filterKey;
    const frame = window.requestAnimationFrame(() => {
      void fitView({ duration: 220, padding: 0.12 });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [filterKey, fitView]);

  const hoverState = useMemo<HoverLineageState>(
    () => ({ activeLineage, hasHover: hoveredId !== null }),
    [activeLineage, hoveredId],
  );

  // Keep flowNodes stable across hover changes so React Flow never wipes
  // node.measured / flashes visibility:hidden on hover.
  const flowNodes = useMemo<AnyFlowNode[]>(() => {
    const headers: HeaderFlowNode[] = layout.columnHeaders.map((col, idx) => ({
      data: { label: col.label, sublabel: col.sublabel },
      draggable: false,
      focusable: false,
      id: `col-header-${idx}`,
      position: { x: col.x, y: 8 },
      selectable: false,
      style: { pointerEvents: "none" },
      type: "tierHeader",
    }));

    const characterNodes: EvolutionFlowNode[] = layout.nodes.map((node) => ({
      data: {
        accent: node.accent,
        asset: node.asset,
        column: node.column,
        onHover: setHoveredId,
        onSelect,
      },
      draggable: false,
      id: node.id,
      position: { x: node.x, y: node.y },
      style: { cursor: "pointer", height: node.height, width: node.width },
      type: "evolutionNode",
    }));

    return [...headers, ...characterNodes];
  }, [layout, onSelect]);

  const flowEdges = useMemo<Edge[]>(() => {
    const hasHover = hoveredId !== null;
    return layout.edges.map((edge) => {
      const highlighted =
        hasHover &&
        activeLineage.has(edge.fromId) &&
        activeLineage.has(edge.toId);
      const colors = EDGE_COLORS[edge.accent];
      return {
        animated: highlighted,
        id: edge.id,
        source: edge.fromId,
        style: {
          opacity: hasHover && !highlighted ? 0.18 : 1,
          stroke: highlighted ? colors.highlight : colors.base,
          strokeWidth: highlighted ? 3.2 : 2.1,
        },
        target: edge.toId,
        type: "default",
      };
    });
  }, [activeLineage, hoveredId, layout.edges]);

  const handleNodeClick = useCallback(
    (_event: ReactMouseEvent, node: AnyFlowNode) => {
      if (node.type !== "evolutionNode") return;
      onSelect(node.data.asset);
    },
    [onSelect],
  );

  const handleNodeMouseEnter = useCallback(
    (_event: ReactMouseEvent, node: AnyFlowNode) => {
      if (node.type !== "evolutionNode") return;
      setHoveredId(node.id);
    },
    [],
  );

  const handleNodeMouseLeave = useCallback(
    (_event: ReactMouseEvent, node: AnyFlowNode) => {
      if (node.type !== "evolutionNode") return;
      setHoveredId((current) => (current === node.id ? null : current));
    },
    [],
  );

  return (
    <div className={styles.flowContainer}>
      <div className={styles.graphHintBar}>
        <span>
          Scroll / pinch to zoom · drag to pan · hover a node to trace its path
          · click any character to play animations
        </span>
      </div>
      <div className={styles.flowStage}>
        <HoverLineageContext.Provider value={hoverState}>
          <ReactFlow
            edges={flowEdges}
            elementsSelectable={false}
            fitView={true}
            fitViewOptions={{ padding: 0.12 }}
            maxZoom={2.2}
            minZoom={0.22}
            nodes={flowNodes}
            nodesConnectable={false}
            nodesDraggable={false}
            nodeTypes={NODE_TYPES}
            onNodeClick={handleNodeClick}
            onNodeMouseEnter={handleNodeMouseEnter}
            onNodeMouseLeave={handleNodeMouseLeave}
            proOptions={{ hideAttribution: true }}
          >
            <Background
              color="#d6d3d1"
              gap={20}
              size={1.3}
              variant={BackgroundVariant.Dots}
            />
            <Controls position="bottom-left" showInteractive={false} />
            <MiniMap
              nodeColor={(node) => {
                if (node.type === "tierHeader") return "transparent";
                const accent = (node.data as EvolutionNodeData | undefined)
                  ?.accent;
                if (accent === "fire") return "#fb923c";
                if (accent === "frost") return "#38bdf8";
                if (accent === "earth") return "#4ade80";
                return "#263349";
              }}
              pannable={true}
              position="bottom-right"
              zoomable={true}
            />
          </ReactFlow>
        </HoverLineageContext.Provider>
      </div>
    </div>
  );
}

interface CharacterEvolutionFlowGraphProps {
  branches: readonly AnimationBranchGroup[];
  filterKey: string;
  onSelect: (asset: CharacterAnimationAsset) => void;
  root: CharacterAnimationAsset | null;
}

/**
 * Interactive zoomable & pannable React Flow graph (`@xyflow/react`) for
 * exploring character evolution branches with static portraits and live
 * lineage highlighting.
 * @param props - Base root asset, visible element branches, filter key, and selection callback
 */
export function CharacterEvolutionFlowGraph(
  props: CharacterEvolutionFlowGraphProps,
) {
  return (
    <ReactFlowProvider>
      <CharacterEvolutionFlowInner {...props} />
    </ReactFlowProvider>
  );
}
