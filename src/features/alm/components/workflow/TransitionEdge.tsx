import { memo, useContext } from "react";
import { EdgeLabelRenderer, getSmoothStepPath } from "@xyflow/react";
import type { Edge, EdgeProps } from "@xyflow/react";
import { GateIcon, LineEndMarks, LineTypeIcon } from "./LineGlyphs";
import { TagChips, WorkflowActionsContext } from "./StatusNode";
import { LINE_DASH } from "./workflowLines";
import type { Route } from "./workflowRoutes";
import { endMarks, roundedPath, trimEnd } from "./workflowRoutes";
import type { SceneLabel, SceneLink } from "./workflowScene";
import { ruleLine } from "./workflowScene";

export type Emphasis = "normal" | "active" | "dim";

export interface TransitionEdgeData extends Record<string, unknown> {
  link: SceneLink;
  route: Route;
  label: SceneLabel | undefined;
  emphasis: Emphasis;
  /** 카드를 끄는 동안 — 미리 계산한 경로 대신 카드를 따라가는 임시 선을 그린다 */
  live: boolean;
  /** 호버·패널에서 쓰는 한 줄 설명 */
  title: string;
}
export type TransitionEdgeType = Edge<TransitionEdgeData, "transition">;

/** 전환 선 — 경로·접점·라벨 자리는 `buildScene`이 정해 준다. 여기서는 그리기만 한다 */
export const TransitionEdge = memo(function TransitionEdge(props: EdgeProps<TransitionEdgeType>) {
  const { data } = props;
  const actions = useContext(WorkflowActionsContext);
  if (!data) return null;
  const { link, route, label, emphasis, live, title } = data;
  const { line } = link;
  if (live) {
    const [path] = getSmoothStepPath({ ...props, borderRadius: 10 });
    return (
      <g className={`workflow-line line-color-${line.color} is-live`}>
        <path className="workflow-line-path" d={path} strokeDasharray={LINE_DASH[line.line].join(" ")} />
      </g>
    );
  }
  const path = roundedPath(trimEnd(route.points, endMarks(route.points, line.end).trim));
  const classes = ["workflow-line", `line-color-${line.color}`, `is-${emphasis}`, link.spine ? "is-spine" : ""].join(" ");
  return (
    <>
      <g className={classes}>
        <title>{title}</title>
        <path className="react-flow__edge-interaction workflow-line-hit" d={path} />
        {emphasis === "active" ? <path className="workflow-line-halo" d={path} /> : null}
        <path className={`workflow-line-path is-${line.line}`} d={path} strokeDasharray={LINE_DASH[line.line].join(" ")} />
        <LineEndMarks points={route.points} end={line.end} />
        {/* 흐름 방향 — 고르거나 가리킨 선만 도착 쪽으로 흐른다(CSS, 움직임 줄이기 설정이면 멈춘다) */}
        {emphasis === "active" && line.line === "solid" ? <path className="workflow-line-flow" d={path} /> : null}
      </g>
      {label ? (
        <EdgeLabelRenderer>
          <div
            // 라벨은 선의 그림이다 — 같은 내용이 아래 전환 목록에 글자로 있어 낭독하지 않는다
            aria-hidden
            className={`workflow-label nodrag nopan is-${label.key} is-${emphasis} line-color-${line.color}`}
            title={title}
            style={{ transform: `translate(${label.x}px, ${label.y}px)`, width: label.width, height: label.height }}
            onClick={() => actions.selectTransition(link.transitionId, link.source)}
            onMouseEnter={() => actions.hoverLink(link.id)}
            onMouseLeave={() => actions.hoverLink(null)}
          >
            <LabelBody label={label} type={line.type} />
          </div>
        </EdgeLabelRenderer>
      ) : null}
    </>
  );
});

function LabelBody({ label, type }: { label: SceneLabel; type: SceneLink["line"]["type"] }) {
  const { text, key } = label;
  if (key === "icon") return <LineTypeIcon type={type} />;
  return (
    <>
      <span className={text.named ? "workflow-label-name" : "workflow-label-name is-auto"}>
        <LineTypeIcon type={type} />
        <span>{text.name}</span>
      </span>
      {key !== "name" && text.rule ? (
        <span className="workflow-label-rule">
          {text.gated ? <GateIcon /> : null}
          <span>{ruleLine(text)}</span>
        </span>
      ) : null}
      {key !== "name" && text.tags.length > 0 ? <TagChips tags={text.tags} short={key !== "inline"} /> : null}
    </>
  );
}
