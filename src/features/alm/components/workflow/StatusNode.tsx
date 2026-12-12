import { createContext, memo, useContext } from "react";
import { Handle, Position } from "@xyflow/react";
import type { Node, NodeProps } from "@xyflow/react";
import { TriangleAlert } from "lucide-react";
import type { WorkflowStatus } from "../../store/types";
import { StatusGlyph } from "../StatusGlyph";
import { GateIcon, LineTypeIcon } from "./LineGlyphs";
import type { SceneGlobal } from "./workflowScene";
import { ruleLine } from "./workflowScene";

/** 노드·선이 부르는 동작 — 값이 바뀌지 않는 함수들이라 컨텍스트가 리렌더를 일으키지 않는다 */
export interface WorkflowActions {
  selectTransition: (transitionId: string, source: string | null) => void;
  hoverLink: (linkId: string | null) => void;
}
export const WorkflowActionsContext = createContext<WorkflowActions>({
  selectTransition: () => {},
  hoverLink: () => {},
});

export interface StatusNodeData extends Record<string, unknown> {
  status: WorkflowStatus;
  /** 카드에 쓰는 카테고리 이름 */
  category: string;
  start: boolean;
  globals: SceneGlobal[];
  /** 점검에서 걸린 이유들 */
  issues: string[];
}
export type StatusNodeType = Node<StatusNodeData, "status">;

/** 상태 카드 — 아이콘·카테고리 한 줄, 이름 두 줄까지. 손잡이는 호버·포커스·연결 중에만 보인다(CSS) */
export const StatusNode = memo(function StatusNode({ data, isConnectable }: NodeProps<StatusNodeType>) {
  const { status, category, start, globals, issues } = data;
  return (
    <>
      <Handle type="target" position={Position.Left} isConnectable={isConnectable} aria-hidden tabIndex={-1} />
      <div className={`workflow-card is-${status.color ?? "neutral"}`} title={status.name}>
        <span className="workflow-card-top">
          <StatusGlyph status={status.id} statuses={[status]} size={16} variant="icon" />
          <span className="workflow-card-category">{start ? `${category} · 시작` : category}</span>
        </span>
        <span className="workflow-card-name">{status.name}</span>
        {issues.length > 0 ? (
          <span className="workflow-card-warning" title={issues.join("\n")}>
            <TriangleAlert size={14} strokeWidth={2.25} aria-hidden />
          </span>
        ) : null}
      </div>
      {globals.length > 0 ? <GlobalChip globals={globals} /> : null}
      <Handle type="source" position={Position.Right} isConnectable={isConnectable} aria-hidden tabIndex={-1} />
    </>
  );
});

/** 모든 상태에서 올 수 있는 전환 — 긴 선 대신 도착 카드 아래에 매단다. 선 라벨과 같은 순서(이름 → 규칙 → 태그)로 쓴다 */
function GlobalChip({ globals }: { globals: SceneGlobal[] }) {
  const { selectTransition } = useContext(WorkflowActionsContext);
  const [{ transitionId, line, text }] = globals;
  const more = globals.length - 1;
  return (
    // 키보드 경로는 카드(Enter) → 패널의 전환 목록이다 — 칩은 마우스 지름길이라 탭 순서에 넣지 않는다
    <div
      className={`workflow-global nodrag line-color-${line.color} is-${line.line}`}
      onClick={(event) => {
        event.stopPropagation();
        selectTransition(transitionId, null);
      }}
    >
      <span className="workflow-global-chip">
        <LineTypeIcon type={line.type} size={13} />
        어디서나{more > 0 ? ` 외 ${more}` : ""}
      </span>
      {text.named ? <span className="workflow-global-name">{text.name}</span> : null}
      {text.rule ? (
        <span className="workflow-label-rule">
          {text.gated ? <GateIcon /> : null}
          <span>{ruleLine(text)}</span>
        </span>
      ) : null}
      {text.tags.length > 0 ? <TagChips tags={text.tags} short /> : null}
    </div>
  );
}

export function TagChips({ tags, short = false }: { tags: string[]; short?: boolean }) {
  const shown = short ? tags.slice(0, 1) : tags;
  return (
    <span className="workflow-tags">
      {shown.map((tag) => (
        <span key={tag} className="workflow-tag">
          {tag}
        </span>
      ))}
      {shown.length < tags.length ? <span className="workflow-tag-more">외 {tags.length - shown.length}</span> : null}
    </span>
  );
}
