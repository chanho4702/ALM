import type { LucideIcon } from "lucide-react";
import { ArrowRight, Ban, CircleCheck, CirclePause, Lock, RotateCcw, Undo2 } from "lucide-react";
import type { StatusColor, TransitionLineStyle, TransitionLineType } from "../../store/types";
import type { LineEnd, ResolvedLine } from "./workflowLines";
import { LINE_DASH } from "./workflowLines";
import { endMarks } from "./workflowRoutes";

const TYPE_ICON: Record<TransitionLineType, LucideIcon> = {
  forward: ArrowRight,
  complete: CircleCheck,
  back: Undo2,
  reopen: RotateCcw,
  hold: CirclePause,
  cancel: Ban,
};

/** 선 종류 아이콘 — 옆에 늘 이름이 있어 장식이다. `data-wf-icon`은 그림 저장이 같은 모양을 찾는 열쇠 */
export function LineTypeIcon({ type, size = 14 }: { type: TransitionLineType; size?: number }) {
  const Icon = TYPE_ICON[type];
  return (
    <span className="workflow-icon" data-wf-icon={type}>
      <Icon size={size} strokeWidth={2.25} aria-hidden />
    </span>
  );
}

/** 조건이 걸려 막힐 수 있는 전환 */
export function GateIcon({ size = 13 }: { size?: number }) {
  return (
    <span className="workflow-icon" data-wf-icon="lock">
      <Lock size={size} strokeWidth={2.25} aria-hidden />
    </span>
  );
}

/** 선 색 견본 */
export function ColorSwatch({ color }: { color: StatusColor }) {
  return <span className={`workflow-swatch line-color-${color}`} aria-hidden />;
}

/** 실제로 그려지는 선 한 토막 — 범례와 선 모양 선택지 */
export function LineSample({
  color = "neutral",
  line,
  end = "arrow",
}: {
  color?: StatusColor;
  line: TransitionLineStyle;
  end?: LineEnd;
}) {
  const points = [
    { x: 4, y: 7 },
    { x: 38, y: 7 },
  ];
  const marks = endMarks(points, end);
  return (
    <svg className={`workflow-sample line-color-${color}`} width="42" height="14" viewBox="0 0 42 14" aria-hidden>
      <path className="workflow-line-path" d={`M 4 7 L ${38 - marks.trim} 7`} strokeDasharray={LINE_DASH[line].join(" ")} />
      <LineEndMarks points={points} end={end} />
    </svg>
  );
}

export function LineEndMarks({ points, end }: { points: { x: number; y: number }[]; end: LineEnd }) {
  return endMarks(points, end).marks.map((mark) => (
    <path key={mark.d} className={mark.filled ? "workflow-line-end is-filled" : "workflow-line-end"} d={mark.d} />
  ));
}

/** 종류 아이콘 + 이름 — 목록·패널·범례가 캔버스와 같은 말을 쓴다 */
export function LineTypeTag({ line, label }: { line: ResolvedLine; label: string }) {
  return (
    <span className={`workflow-type line-color-${line.color}`}>
      <LineTypeIcon type={line.type} />
      {label}
    </span>
  );
}
