import { useCallback, useEffect, useMemo } from "react";
import ReactFlow, {
  Background,
  BackgroundVariant,
  Controls,
  Connection,
  Edge,
  Handle,
  MarkerType,
  NodeProps,
  Position,
  ReactFlowProvider,
  useNodesState,
} from "reactflow";
import { useStore } from "../state/store";
import { ProcessVariable } from "../domain/types";
import { validateLink } from "../domain/validation";
import { fmt } from "./format";

export type Highlight = Record<string, "measured" | "target" | "sensor" | "comp" | "suspect" | "dim">;
export type Badges = Record<string, { text: string; color: string }>;

interface NodeData {
  variable: ProcessVariable;
  selected: boolean;
  highlight?: Highlight[string];
  badge?: { text: string; color: string };
}

function VariableNode({ data }: NodeProps<NodeData>) {
  const v = data.variable;
  const cls = [
    "node",
    v.kind === "KCC" ? "kcc" : "kpc",
    data.selected ? "selected" : "",
    data.highlight ? `hl-${data.highlight}` : "",
  ].join(" ");
  return (
    <div className={cls} style={{ position: "relative" }}>
      {v.kind === "KPC" && <Handle type="target" position={Position.Left} />}
      <Handle type="source" position={Position.Right} />
      {data.badge && (
        <span className="nbadge" style={{ background: data.badge.color }}>{data.badge.text}</span>
      )}
      <div className="ntag">
        <span>{v.tag}</span>
        <span className="nkind">{v.kind}</span>
      </div>
      <div className="nname">{v.name}</div>
      <div className="nval">
        {fmt(v.nominal)} ±{fmt(v.tolerance)} {v.unit}
      </div>
    </div>
  );
}

const nodeTypes = { variable: VariableNode };

const provColor: Record<string, string> = {
  physics: "#1f8a8a",
  regression: "#3b6fe0",
  estimate: "#c9881a",
  simulation: "#8a93a6",
};

function CanvasInner({ highlight, badges }: { highlight: Highlight; badges: Badges }) {
  const { state, dispatch } = useStore();
  const { model, selectedId } = state;
  const byId = useMemo(() => new Map(model.variables.map((v) => [v.id, v])), [model.variables]);

  const [nodes, setNodes, onNodesChange] = useNodesState<NodeData>([]);

  // Rebuild nodes from the model whenever structure, selection, or overlays
  // change. This does NOT fire mid-drag (none of these deps change while
  // dragging), so live drag is owned by React Flow and only persisted on stop.
  useEffect(() => {
    setNodes(
      model.variables.map((v) => ({
        id: v.id,
        type: "variable",
        position: v.position ?? { x: 0, y: 0 },
        data: {
          variable: v,
          selected: v.id === selectedId,
          highlight: highlight[v.id],
          badge: badges[v.id],
        },
      })),
    );
  }, [model.variables, selectedId, highlight, badges, setNodes]);

  const edges: Edge[] = useMemo(
    () =>
      model.links.map((l) => {
        const dimmed =
          (highlight[l.sourceId] === "dim" || highlight[l.targetId] === "dim") &&
          !(highlight[l.sourceId] && highlight[l.sourceId] !== "dim");
        return {
          id: l.id,
          source: l.sourceId,
          target: l.targetId,
          label: fmt(l.coefficient, 3),
          labelBgPadding: [3, 1] as [number, number],
          labelBgBorderRadius: 3,
          labelStyle: { fill: "#cfe", fontSize: 9 },
          labelBgStyle: { fill: "#1a2236", opacity: dimmed ? 0.3 : 0.9 },
          style: { stroke: provColor[l.provenance] ?? "#888", strokeWidth: 1.6, opacity: dimmed ? 0.25 : 1 },
          markerEnd: { type: MarkerType.ArrowClosed, color: provColor[l.provenance] ?? "#888" },
        };
      }),
    [model.links, highlight],
  );

  const onConnect = useCallback(
    (conn: Connection) => {
      if (!conn.source || !conn.target) return;
      const issue = validateLink(byId.get(conn.source), byId.get(conn.target));
      if (issue) {
        window.alert(`Cannot draw this link.\n\n${issue.message}`);
        return;
      }
      if (model.links.some((l) => l.sourceId === conn.source && l.targetId === conn.target)) return;
      dispatch({
        type: "addLink",
        link: { id: `L${Date.now()}`, sourceId: conn.source, targetId: conn.target, coefficient: 1, provenance: "estimate" },
      });
    },
    [byId, dispatch, model.links],
  );

  return (
    <ReactFlow
      nodes={nodes}
      edges={edges}
      nodeTypes={nodeTypes}
      onNodesChange={onNodesChange}
      onNodeDragStop={(_, n) => dispatch({ type: "moveVariable", id: n.id, position: n.position })}
      onConnect={onConnect}
      onNodeClick={(_, n) => dispatch({ type: "select", id: n.id })}
      onPaneClick={() => dispatch({ type: "select", id: null })}
      onEdgeClick={(_, e) => {
        if (window.confirm("Delete this propagation link?")) dispatch({ type: "removeLink", id: e.id });
      }}
      fitView
      fitViewOptions={{ padding: 0.12 }}
      minZoom={0.15}
      proOptions={{ hideAttribution: true }}
    >
      <Background variant={BackgroundVariant.Dots} gap={22} size={1} color="#2a3450" />
      <Controls showInteractive={false} />
    </ReactFlow>
  );
}

export function Canvas(props: { highlight?: Highlight; badges?: Badges }) {
  return (
    <ReactFlowProvider>
      <CanvasInner highlight={props.highlight ?? {}} badges={props.badges ?? {}} />
      <div className="legend">
        <div><span className="sw" style={{ background: "var(--kcc)" }} />KCC — input you set (cause)</div>
        <div><span className="sw" style={{ background: "var(--kpc)" }} />KPC — feature you measure (effect)</div>
        <div style={{ marginTop: 4, color: "#7e8aa3" }}>edge = ∂target/∂source · colored by provenance</div>
        <div><span className="sw" style={{ background: "#1f8a8a" }} />physics
          <span className="sw" style={{ background: "#3b6fe0", marginLeft: 8 }} />regression
          <span className="sw" style={{ background: "#c9881a", marginLeft: 8 }} />estimate</div>
      </div>
    </ReactFlowProvider>
  );
}
