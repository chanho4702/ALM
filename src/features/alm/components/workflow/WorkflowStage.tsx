import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import {
  Background,
  Position,
  ReactFlow,
  ReactFlowProvider,
  ViewportPortal,
  applyNodeChanges,
  useReactFlow,
  useStore,
} from "@xyflow/react";
import type { AriaLabelConfig, Connection, NodeChange, NodeHandle } from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { Button, useToast } from "@chanho/react";
import { CircleCheck, Download, Maximize2, Minus, Plus, Scan, TriangleAlert, Workflow } from "lucide-react";
import type { WorkflowLayout, WorkflowStatus, WorkflowTransition } from "../../store/types";
import { NODE_HEIGHT, NODE_WIDTH } from "../workflowLayout";
import { GateIcon, LineSample, LineTypeIcon } from "./LineGlyphs";
import type { StatusNodeType, WorkflowActions } from "./StatusNode";
import { StatusNode, WorkflowActionsContext } from "./StatusNode";
import type { Emphasis, TransitionEdgeType } from "./TransitionEdge";
import { TransitionEdge } from "./TransitionEdge";
import type { WorkflowIssue } from "./workflowGraph";
import { ISSUE_TEXT, reachOf } from "./workflowGraph";
import { saveWorkflowImage } from "./workflowImage";
import { LINE_TYPES, LINE_TYPE_LABELS, rulePhrases } from "./workflowLines";
import type { Rect } from "./workflowRoutes";
import type { WorkflowScene } from "./workflowScene";
import { ownsKey, useLastTouched } from "./useLastTouched";

// React Flow는 이 객체의 정체성이 바뀌면 노드를 전부 다시 만든다 — 컴포넌트 밖 상수로 둔다
const NODE_TYPES = { status: StatusNode };
const EDGE_TYPES = { transition: TransitionEdge };

/**
 * 손잡이 자리 — 재기를 기다리지 않고 첫 화면부터 선을 그린다(CSS의 손잡이 크기와 같은 값).
 * `id: null`은 빼면 안 된다 — 라이브러리가 손잡이를 `…-null-…` 이름으로 찾아, 없으면 선을 이을 수 없다.
 */
const HANDLES: NodeHandle[] = [
  { id: null, type: "target", position: Position.Left, x: -6, y: NODE_HEIGHT / 2 - 6, width: 12, height: 12 },
  { id: null, type: "source", position: Position.Right, x: NODE_WIDTH - 6, y: NODE_HEIGHT / 2 - 6, width: 12, height: 12 },
];

const ARIA: Partial<AriaLabelConfig> = {
  "node.a11yDescription.default": "Enter로 상태를 고르면 이어진 전환이 패널에 나옵니다. 고른 뒤 화살표 키로 옮기고 Esc로 해제합니다.",
  "node.a11yDescription.keyboardDisabled": "Enter로 상태를 고르면 이어진 전환이 패널에 나옵니다. Esc로 해제합니다.",
  "node.a11yDescription.ariaLiveMessage": ({ x, y }: { x: number; y: number }) => `카드를 옮겼습니다. 가로 ${Math.round(x)}, 세로 ${Math.round(y)}`,
};

/** 이보다 작게 줄여야 다 들어간다면 줄이지 않고 시작 쪽을 보여 준다 — 못 읽는 전체 그림은 쓸모가 없다 */
const READABLE_ZOOM = 0.7;
const MAX_FIT_ZOOM = 1.1;
/** 의미 구간 띠를 그림 위아래로 더 까는 길이 — 화면을 어디로 끌어도 띠가 끊기지 않는다 */
const BAND_REACH = 2000;

/** 캔버스에서 고른 것 — 상태 카드이거나 전환이다(`source`가 null이면 "어디서나" 칩이나 전환 전체) */
export type WorkflowSelection =
  | { kind: "status"; id: string }
  | { kind: "transition"; id: string; source: string | null };

/** 고른 상태에서 강조할 범위 */
export type WorkflowReach = "near" | "up" | "down";

/** 범례 거르기 — 종류·태그·어디서나 중 하나 */
export type WorkflowFilter = { kind: "type"; value: string } | { kind: "tag"; value: string } | { kind: "global" };

const sameFilter = (a: WorkflowFilter | null, b: WorkflowFilter) =>
  a !== null && a.kind === b.kind && ("value" in a ? a.value : "") === ("value" in b ? b.value : "");

export interface WorkflowStageProps {
  statuses: WorkflowStatus[];
  transitions: WorkflowTransition[];
  scene: WorkflowScene;
  positions: WorkflowLayout;
  issues: WorkflowIssue[];
  startId: string | null;
  categoryName: (status: WorkflowStatus) => string;
  readOnly: boolean;
  fullscreen: boolean;
  selection: WorkflowSelection | null;
  /** 목록에서 고른 선은 Delete·Backspace로 지우지 않는다 — 초점이 목록 버튼에 있어 실수로 지우기 쉽다 */
  deletable: boolean;
  reach: WorkflowReach;
  filter: WorkflowFilter | null;
  panel: ReactNode;
  onSelect: (selection: WorkflowSelection | null) => void;
  onFilter: (filter: WorkflowFilter | null) => void;
  onConnect: (source: string, target: string) => void;
  onMove: (layout: WorkflowLayout) => void;
  onDelete: (transitionId: string, source: string) => void;
  onAutoLayout: () => void;
  onToggleFullscreen: () => void;
}

/**
 * 내용이 그대로인 카드·선은 앞의 객체를 그대로 돌려준다 — 이름 한 글자에 선 수십 개가 모두 다시 그려지지 않게.
 * 라이브러리는 객체 정체성으로 다시 그릴지 정한다.
 */
function useKept<T extends { id: string }>(next: T[]): T[] {
  const last = useRef<{ list: T[]; byId: Map<string, { key: string; item: T }> }>({ list: [], byId: new Map() });
  return useMemo(() => {
    const byId = new Map(
      next.map((item) => {
        const key = JSON.stringify(item);
        const before = last.current.byId.get(item.id);
        return [item.id, before?.key === key ? before : { key, item }];
      }),
    );
    const list = next.map((item) => byId.get(item.id)!.item);
    const before = last.current.list;
    const same = list.length === before.length && list.every((item, i) => item === before[i]);
    last.current = { list: same ? before : list, byId };
    return last.current.list;
  }, [next]);
}

export function WorkflowStage(props: WorkflowStageProps) {
  return (
    <ReactFlowProvider>
      <StageInner {...props} />
    </ReactFlowProvider>
  );
}

/** 고른 것·거른 것에 이어진 카드와 선. 아무것도 고르지 않았으면 null */
export function highlightOf(
  scene: WorkflowScene,
  statuses: WorkflowStatus[],
  transitions: WorkflowTransition[],
  selection: WorkflowSelection | null,
  reach: WorkflowReach,
  filter: WorkflowFilter | null,
): { nodes: Set<string>; links: Set<string> } | null {
  const nodes = new Set<string>();
  const links = new Set<string>();
  if (selection?.kind === "status") {
    nodes.add(selection.id);
    if (reach === "near") {
      for (const l of scene.links) {
        if (l.source !== selection.id && l.target !== selection.id) continue;
        links.add(l.id);
        nodes.add(l.source).add(l.target);
      }
      // 선으로 그리지 않는 길 — 어디서나 전환의 도착, 이 상태가 그 도착이거나 자유 이동이면 모든 상태
      for (const [id, globals] of scene.globals) if (globals.length > 0) nodes.add(id);
      if (transitions.length === 0 || (scene.globals.get(selection.id)?.length ?? 0) > 0) {
        for (const s of statuses) nodes.add(s.id);
      }
    } else {
      for (const id of reachOf(statuses, transitions, selection.id, reach)) nodes.add(id);
      for (const l of scene.links) if (nodes.has(l.source) && nodes.has(l.target)) links.add(l.id);
    }
    return { nodes, links };
  }
  if (selection?.kind === "transition") {
    for (const l of scene.links) {
      if (l.transitionId !== selection.id) continue;
      links.add(l.id);
      nodes.add(l.source).add(l.target);
    }
    const target = transitions.find((t) => t.id === selection.id)?.to;
    if (target) nodes.add(target);
    return { nodes, links };
  }
  if (filter) {
    for (const l of scene.links) {
      const hit =
        filter.kind === "type" ? l.line.type === filter.value : filter.kind === "tag" && l.line.tags.includes(filter.value);
      if (!hit) continue;
      links.add(l.id);
      nodes.add(l.source).add(l.target);
    }
    for (const [id, globals] of scene.globals) {
      const hit = globals.some((g) =>
        filter.kind === "global" ? true : filter.kind === "type" ? g.line.type === filter.value : g.line.tags.includes(filter.value),
      );
      if (hit) nodes.add(id);
    }
    return { nodes, links };
  }
  return null;
}

function StageInner({
  statuses,
  transitions,
  scene,
  positions,
  issues,
  startId,
  categoryName,
  readOnly,
  fullscreen,
  selection,
  deletable,
  reach,
  filter,
  panel,
  onSelect,
  onFilter,
  onConnect,
  onMove,
  onDelete,
  onAutoLayout,
  onToggleFullscreen,
}: WorkflowStageProps) {
  const toast = useToast();
  const flow = useReactFlow();
  const rootRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const [hovered, setHovered] = useState<string | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  const nameOf = useCallback((id: string) => statuses.find((s) => s.id === id)?.name ?? id, [statuses]);

  const highlight = useMemo(
    () => highlightOf(scene, statuses, transitions, selection, reach, filter),
    [scene, statuses, transitions, selection, reach, filter],
  );

  // ── 카드 ──
  const freshNodes = useMemo<StatusNodeType[]>(
    () =>
      statuses.map((status) => {
        const incoming = scene.links.filter((l) => l.target === status.id).length;
        const outgoing = scene.links.filter((l) => l.source === status.id).length;
        const globals = scene.globals.get(status.id) ?? [];
        const reasons = issues.filter((i) => i.statusId === status.id).map((i) => ISSUE_TEXT[i.code]);
        const summary = [
          `${status.name}, ${categoryName(status)}`,
          `들어오는 전환 ${incoming + globals.length}개, 나가는 전환 ${outgoing}개`,
          globals.length > 0 ? "어디서나 올 수 있음" : "",
          ...reasons,
        ].filter(Boolean);
        return {
          id: status.id,
          type: "status" as const,
          position: positions[status.id] ?? { x: 0, y: 0 },
          data: { status, category: categoryName(status), start: status.id === startId, globals, issues: reasons },
          width: NODE_WIDTH,
          height: NODE_HEIGHT,
          handles: HANDLES,
          draggable: !readOnly,
          connectable: !readOnly,
          deletable: false, // 상태는 아래 상태 목록에서 뺀다 — 캔버스에서 Delete로 사라지면 안 된다
          ariaLabel: summary.join(". "),
          domAttributes: { "aria-roledescription": "워크플로 상태" },
        };
      }),
    [statuses, scene, issues, startId, categoryName, positions, readOnly],
  );
  const built = useKept(freshNodes);
  // 끄는 동안에는 이 화면이 위치를 갖고, 놓으면 부모의 배치가 다시 원천이 된다
  const [nodes, setNodes] = useState(built);
  useEffect(() => setNodes(built), [built]);
  const shownNodes = useMemo(
    () =>
      nodes.map((node) => {
        const state = !highlight ? "" : highlight.nodes.has(node.id) ? " is-active" : " is-dim";
        const selected = selection?.kind === "status" && selection.id === node.id;
        const className = `workflow-node${state}`;
        return node.className === className && node.selected === selected ? node : { ...node, className, selected };
      }),
    [nodes, highlight, selection],
  );

  // ── 선 ──
  const titles = useMemo(() => {
    const byId = new Map(transitions.map((t) => [t.id, t]));
    return new Map(
      scene.links.map((l) => {
        const t = byId.get(l.transitionId)!;
        return [
          l.id,
          [
            `${LINE_TYPE_LABELS[l.line.type]}${l.text.named ? ` · ${l.text.name}` : ""}`,
            `${nameOf(l.source)} → ${nameOf(l.target)}`,
            ...rulePhrases(t).map((p) => p.text),
            ...(l.line.tags.length > 0 ? [`태그: ${l.line.tags.join(", ")}`] : []),
          ].join("\n"),
        ];
      }),
    );
  }, [scene, transitions, nameOf]);

  const freshEdges = useMemo<TransitionEdgeType[]>(
    () =>
      scene.links.flatMap((link) => {
        const route = scene.routes.get(link.id);
        if (!route) return [];
        const lit = highlight?.links.has(link.id) || hovered === link.id;
        const emphasis: Emphasis = lit ? "active" : highlight ? "dim" : "normal";
        return [
          {
            id: link.id,
            type: "transition" as const,
            source: link.source,
            target: link.target,
            selected:
              selection?.kind === "transition" && selection.id === link.transitionId && selection.source === link.source,
            focusable: false,
            zIndex: lit ? 1 : 0,
            data: {
              link,
              route,
              label: scene.labels.get(link.id),
              emphasis,
              live: dragging === link.source || dragging === link.target,
              title: titles.get(link.id) ?? "",
            },
          },
        ];
      }),
    [scene, highlight, hovered, selection, dragging, titles],
  );
  const edges = useKept(freshEdges);

  const actions = useMemo<WorkflowActions>(
    () => ({
      selectTransition: (id, source) => onSelect({ kind: "transition", id, source }),
      hoverLink: setHovered,
    }),
    [onSelect],
  );

  // ── 화면 맞춤 ──
  const width = useStore((s) => s.width);
  const height = useStore((s) => s.height);
  const zoom = useStore((s) => s.transform[2]);
  const userMoved = useRef(false);
  const beforePan = useRef<{ x: number; y: number; zoom: number } | null>(null);
  const { bounds } = scene;
  const motion = () =>
    typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 200;

  const fit = useCallback(
    (whole: boolean, duration = 0) => {
      if (width < 1 || height < 1) return;
      const full = Math.min(width / bounds.width, height / bounds.height, MAX_FIT_ZOOM);
      const z = whole ? full : Math.max(full, READABLE_ZOOM);
      const room = { x: width - bounds.width * z, y: height - bounds.height * z };
      void flow.setViewport(
        {
          zoom: z,
          x: (room.x > 0 ? room.x / 2 : 0) - bounds.x * z,
          y: (room.y > 0 ? room.y / 2 : 0) - bounds.y * z,
        },
        { duration },
      );
    },
    [flow, width, height, bounds],
  );
  useEffect(() => {
    if (!userMoved.current && !dragging) fit(false);
  }, [fit, dragging]);

  // 고른 것이 패널에 가리면 그만큼만 비켜 준다. 해제하면(그 사이 사용자가 움직이지 않았으면) 원래 자리로 돌아온다
  const focusBox = useMemo<Rect | null>(() => {
    if (!selection) return null;
    if (selection.kind === "status" || selection.source === null) {
      const id = selection.kind === "status" ? selection.id : transitions.find((t) => t.id === selection.id)?.to;
      const at = id ? positions[id] : undefined;
      return at ? { x: at.x, y: at.y, width: NODE_WIDTH, height: NODE_HEIGHT } : null;
    }
    const points = scene.routes.get(`${selection.id}:${selection.source}`)?.points;
    if (!points) return null;
    const xs = points.map((p) => p.x);
    const ys = points.map((p) => p.y);
    const [x, y] = [Math.min(...xs), Math.min(...ys)];
    return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
  }, [selection, positions, scene, transitions]);
  const focusKey = selection ? `${selection.kind}:${selection.id}:${"source" in selection ? selection.source : ""}` : "";
  const focusBoxRef = useRef(focusBox);
  focusBoxRef.current = focusBox;
  useEffect(() => {
    if (focusKey === "") {
      if (beforePan.current) void flow.setViewport(beforePan.current, { duration: motion() });
      beforePan.current = null;
      return;
    }
    const box = focusBoxRef.current;
    const panelBox = panelRef.current?.getBoundingClientRect();
    const pane = rootRef.current?.querySelector(".react-flow")?.getBoundingClientRect();
    if (!box || !panelBox || !pane || pane.width === 0) return;
    const overlay = panelBox.top < pane.bottom && panelBox.left > pane.left + 40; // 좁은 폭에서는 패널이 아래에 있다
    const free = { left: 24, right: (overlay ? panelBox.left - pane.left : pane.width) - 24, top: 24, bottom: pane.height - 24 };
    const view = flow.getViewport();
    const at = {
      left: box.x * view.zoom + view.x,
      top: box.y * view.zoom + view.y,
      right: (box.x + box.width) * view.zoom + view.x,
      bottom: (box.y + box.height) * view.zoom + view.y,
    };
    const shift = (lo: number, hi: number, min: number, max: number) =>
      hi > max ? Math.max(max - hi, min - lo) : lo < min ? min - lo : 0;
    const dx = shift(at.left, at.right, free.left, free.right);
    const dy = shift(at.top, at.bottom, free.top, free.bottom);
    if (dx === 0 && dy === 0) return;
    beforePan.current ??= view;
    void flow.setViewport({ ...view, x: view.x + dx, y: view.y + dy }, { duration: motion() });
  }, [focusKey, flow]);

  const reset = (whole: boolean) => {
    userMoved.current = false;
    beforePan.current = null;
    fit(whole, motion());
  };
  const zoomBy = (step: number) => {
    userMoved.current = true;
    void flow.zoomTo(Math.round((zoom + step) * 10) / 10, { duration: motion() });
  };

  // ── 편집 ──
  const commitMove = (moved: { id: string; position: { x: number; y: number } }[]) => {
    // 보이는 대로 저장한다 — 벌려서 보여 준 옛 배치나 자동 배치를 끌기 시작하면 그 순간의 자리가 기준이 된다
    const at = Object.fromEntries(nodes.map((n) => [n.id, n.position]));
    for (const m of moved) at[m.id] = m.position;
    onMove(Object.fromEntries(Object.entries(at).map(([id, p]) => [id, { x: Math.round(p.x), y: Math.round(p.y) }])));
  };
  const handleNodesChange = (changes: NodeChange<StatusNodeType>[]) => {
    setNodes((prev) => applyNodeChanges(changes.filter((c) => c.type !== "select" && c.type !== "remove"), prev));
    const picked = changes.find((c) => c.type === "select" && c.selected);
    if (picked && "id" in picked) onSelect({ kind: "status", id: picked.id });
    // 화살표 키로 옮기면 드래그 끝 이벤트가 없다 — 여기서 저장한다
    if (!dragging && !readOnly) {
      const moved = changes.flatMap((c) =>
        c.type === "position" && c.dragging === false && c.position ? [{ id: c.id, position: c.position }] : [],
      );
      const really = moved.filter((m) => {
        const now = nodes.find((n) => n.id === m.id)?.position;
        return now && (now.x !== m.position.x || now.y !== m.position.y);
      });
      if (really.length > 0) commitMove(really);
    }
  };
  const handleConnect = (connection: Connection) => {
    if (!readOnly && connection.source && connection.target) onConnect(connection.source, connection.target);
  };

  // 고른 선을 Delete·Backspace로 지운다 — 마지막에 만진 캔버스에서만
  const touched = useLastTouched(() => rootRef.current);
  const doomed = !readOnly && deletable && selection?.kind === "transition" ? selection : null;
  const onDeleteRef = useRef(onDelete);
  onDeleteRef.current = onDelete;
  useEffect(() => {
    if (!doomed || doomed.source === null) return;
    const { id, source } = doomed;
    const onKey = (event: KeyboardEvent) => {
      if ((event.key !== "Delete" && event.key !== "Backspace") || event.defaultPrevented || event.repeat) return;
      if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
      if (!ownsKey(event, rootRef.current, touched.current)) return;
      // 글자를 쓰는 중이거나 패널 안이면 선을 지우려는 것이 아니다
      if ((event.target as Element).closest("input, textarea, select, [contenteditable], .nokey")) return;
      event.preventDefault();
      onDeleteRef.current(id, source);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [doomed, touched]);

  const saveImage = () => {
    const root = rootRef.current;
    if (!root) return;
    saveWorkflowImage({ root, scene, statuses, positions, startId, categoryName }).catch((error: unknown) =>
      toast({ title: "그림 저장 실패", description: error instanceof Error ? error.message : undefined, appearance: "danger" }),
    );
  };

  const linkCount = transitions.length;
  return (
    <div className={fullscreen ? "workflow-stage is-fullscreen" : "workflow-stage"} ref={rootRef}>
      <div className="workflow-bar">
        <StageSummary
          statuses={statuses}
          issues={issues}
          linkCount={linkCount}
          onPick={(id) => onSelect({ kind: "status", id })}
        />
        <div className="workflow-tools" role="group" aria-label="캔버스 도구">
          <Button size="small" variant="ghost" iconOnly aria-label="축소" title="축소" onClick={() => zoomBy(-0.1)} iconBefore={<Minus size={16} aria-hidden />} />
          <span className="workflow-zoom" aria-live="polite">{`${Math.round(zoom * 100)}%`}</span>
          <Button size="small" variant="ghost" iconOnly aria-label="확대" title="확대" onClick={() => zoomBy(0.1)} iconBefore={<Plus size={16} aria-hidden />} />
          <Button size="small" variant="ghost" iconOnly aria-label="화면 맞춤" title="화면 맞춤" onClick={() => reset(true)} iconBefore={<Scan size={16} aria-hidden />} />
          <span className="workflow-tools-line" aria-hidden />
          {readOnly ? null : (
            <Button
              size="small"
              variant="ghost"
              iconBefore={<Workflow size={16} aria-hidden />}
              onClick={() => {
                userMoved.current = false;
                beforePan.current = null;
                onAutoLayout();
              }}
            >
              자동 배치
            </Button>
          )}
          <Button size="small" variant="ghost" iconBefore={<Download size={16} aria-hidden />} onClick={saveImage}>
            그림으로 저장
          </Button>
          {fullscreen ? null : (
            <Button
              size="small"
              variant="ghost"
              data-workflow-fullscreen
              iconBefore={<Maximize2 size={16} aria-hidden />}
              onClick={onToggleFullscreen}
            >
              전체 화면
            </Button>
          )}
        </div>
      </div>
      <Legend scene={scene} filter={filter} onFilter={onFilter} />

      <div className={panel ? "workflow-body has-panel" : "workflow-body"}>
        <div className={readOnly ? "workflow-flow is-readonly" : "workflow-flow"} role="group" aria-label="워크플로 캔버스">
          <WorkflowActionsContext.Provider value={actions}>
            <ReactFlow
              nodes={shownNodes}
              edges={edges}
              nodeTypes={NODE_TYPES}
              edgeTypes={EDGE_TYPES}
              ariaLabelConfig={ARIA}
              minZoom={0.15}
              maxZoom={2}
              nodesDraggable={!readOnly}
              nodesConnectable={!readOnly}
              elementsSelectable
              selectNodesOnDrag={false} // 옮기기만 했는데 패널이 열려 자리를 가리지 않게
              edgesFocusable={false}
              connectionRadius={36}
              deleteKeyCode={null} // 라이브러리는 문서 전체의 키를 듣는다 — 캔버스가 둘이면 둘 다 지운다. 위에서 직접 듣는다
              multiSelectionKeyCode={null}
              selectionKeyCode={null}
              // 설정 화면은 세로로 길다 — 캔버스 위를 지나는 스크롤을 가로채지 않는다(Ctrl+휠로 확대). 전체 화면에서는 휠이 확대다
              zoomOnScroll={fullscreen}
              preventScrolling={fullscreen}
              zoomOnDoubleClick={false}
              onNodesChange={handleNodesChange}
              onNodeDragStart={(_, node) => {
                setDragging(node.id);
                userMoved.current = true; // 놓은 뒤 화면 맞춤이 다시 돌아 방금 놓은 자리가 튀지 않게
              }}
              onNodeDragStop={(_, node) => {
                setDragging(null);
                const was = positions[node.id];
                if (!readOnly && was && (was.x !== node.position.x || was.y !== node.position.y)) commitMove([node]);
              }}
              onNodeClick={(_, node) => onSelect({ kind: "status", id: node.id })}
              onEdgeClick={(_, edge) => {
                if (edge.data) onSelect({ kind: "transition", id: edge.data.link.transitionId, source: edge.data.link.source });
              }}
              onEdgeMouseEnter={(_, edge) => setHovered(edge.id)}
              onEdgeMouseLeave={() => setHovered(null)}
              onPaneClick={() => {
                onSelect(null);
                onFilter(null);
              }}
              onMoveStart={(event) => {
                if (event) {
                  userMoved.current = true;
                  beforePan.current = null;
                }
              }}
              onConnect={handleConnect}
              proOptions={{ hideAttribution: false }}
            >
              <Background gap={20} />
              <ViewportPortal>
                {scene.bands.map((band) => (
                  <div
                    key={band.kind}
                    className={`workflow-band is-${band.kind}`}
                    style={{ transform: `translate(${band.x}px, ${bounds.y - BAND_REACH}px)`, width: band.width, height: bounds.height + BAND_REACH * 2 }}
                  />
                ))}
              </ViewportPortal>
              <BandTitles bands={scene.bands} />
            </ReactFlow>
          </WorkflowActionsContext.Provider>
        </div>
        {panel ? (
          <div className="workflow-panel-slot" ref={panelRef}>
            {panel}
          </div>
        ) : null}
      </div>
    </div>
  );
}

/** 구간 머리글 — 캔버스 윗변에 붙어 있고 글자 크기도 확대와 무관하다. 구간이 보이는 동안 함께 남는다 */
function BandTitles({ bands }: { bands: WorkflowScene["bands"] }) {
  const [x, , zoom] = useStore((s) => s.transform);
  const width = useStore((s) => s.width);
  return bands.map((band) => {
    const left = Math.max(0, band.x * zoom + x);
    const right = Math.min(width, (band.x + band.width) * zoom + x);
    if (right - left < 72) return null;
    return (
      <span key={band.kind} className="workflow-band-title" style={{ transform: `translateX(${left}px)` }}>
        {band.label}
      </span>
    );
  });
}

/** 상태·전환 수와 점검 결과 한 줄 — 걸린 상태 이름을 누르면 그 카드를 고른다 */
function StageSummary({
  statuses,
  issues,
  linkCount,
  onPick,
}: {
  statuses: WorkflowStatus[];
  issues: WorkflowIssue[];
  linkCount: number;
  onPick: (id: string) => void;
}) {
  const broken = [...new Set(issues.map((i) => i.statusId))];
  return (
    <div className="workflow-summary">
      <span className="workflow-summary-count">{`상태 ${statuses.length} · 전환 ${linkCount}`}</span>
      {linkCount === 0 ? (
        <span className="workflow-check">전환을 정하지 않아 모든 상태로 자유롭게 이동합니다</span>
      ) : broken.length === 0 ? (
        <span className="workflow-check is-ok">
          <CircleCheck size={14} strokeWidth={2.25} aria-hidden />
          막힌 상태 없음
        </span>
      ) : (
        <span className="workflow-check is-warning" role="status">
          <TriangleAlert size={14} strokeWidth={2.25} aria-hidden />
          {`점검할 상태 ${broken.length}개`}
          {broken.slice(0, 3).map((id) => (
            <button
              key={id}
              type="button"
              className="workflow-check-item"
              title={issues
                .filter((i) => i.statusId === id)
                .map((i) => ISSUE_TEXT[i.code])
                .join("\n")}
              onClick={() => onPick(id)}
            >
              {statuses.find((s) => s.id === id)?.name ?? id}
            </button>
          ))}
          {broken.length > 3 ? <span>{`외 ${broken.length - 3}`}</span> : null}
        </span>
      )}
    </div>
  );
}

/** 범례 — 실제로 그려진 종류와 태그만. 누르면 그것만 강조하고, 다시 누르면 푼다 */
function Legend({
  scene,
  filter,
  onFilter,
}: {
  scene: WorkflowScene;
  filter: WorkflowFilter | null;
  onFilter: (filter: WorkflowFilter | null) => void;
}) {
  const globals = [...scene.globals.values()].flat();
  const lines = [...scene.links.map((l) => l.line), ...globals.map((g) => g.line)];
  const drawn = LINE_TYPES.flatMap((type) => {
    // 같은 종류라도 색·모양을 따로 고른 것이 있을 수 있다 — 견본은 손대지 않은 선을 우선한다
    const line = scene.links.find((l) => l.line.type === type)?.line ?? lines.find((l) => l.type === type);
    return line ? [line] : [];
  });
  const tags = [...new Set(lines.flatMap((l) => l.tags))];
  const gated = scene.links.some((l) => l.text.gated) || globals.some((g) => g.text.gated);
  if (drawn.length === 0) return null;
  const toggle = (next: WorkflowFilter) => onFilter(sameFilter(filter, next) ? null : next);
  const pressed = (next: WorkflowFilter) => sameFilter(filter, next);
  return (
    <div className="workflow-legend" role="group" aria-label="범례 — 누르면 그 선만 강조">
      {drawn.map((line) => {
        const item: WorkflowFilter = { kind: "type", value: line.type };
        return (
          <button key={line.type} type="button" className="workflow-legend-item" aria-pressed={pressed(item)} onClick={() => toggle(item)}>
            <span className={`workflow-type line-color-${line.color}`}>
              <LineTypeIcon type={line.type} />
            </span>
            {LINE_TYPE_LABELS[line.type]}
            <LineSample color={line.color} line={line.line} end={line.end} />
          </button>
        );
      })}
      {globals.length > 0 ? (
        <button type="button" className="workflow-legend-item" aria-pressed={pressed({ kind: "global" })} onClick={() => toggle({ kind: "global" })}>
          <span className="workflow-legend-any">어디서나</span>
        </button>
      ) : null}
      {tags.map((tag) => {
        const item: WorkflowFilter = { kind: "tag", value: tag };
        return (
          <button key={tag} type="button" className="workflow-legend-item is-tag" aria-pressed={pressed(item)} aria-label={`태그 ${tag}`} onClick={() => toggle(item)}>
            <span className="workflow-tag">{tag}</span>
          </button>
        );
      })}
      {gated ? (
        <span className="workflow-legend-note">
          <GateIcon />
          조건이 맞아야 이동
        </span>
      ) : null}
    </div>
  );
}
