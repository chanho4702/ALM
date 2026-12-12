import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { KeyboardEvent } from "react";
import { Button, InlineEdit, Lozenge, Modal, Select } from "@chanho/react";
import type { StatusCategory, WorkflowLayout, WorkflowStatus, WorkflowTransition } from "../store/types";
import { listStatusCategories } from "../store/jiraStore";
import { KIND_LABELS, statusAppearance, statusKind } from "./labels";
import { StatusGlyph } from "./StatusGlyph";
import { ValueWithIcon } from "./ValueWithIcon";
import { resolvePositions } from "./workflowLayout";
import { TransitionRulesModal } from "./TransitionRulesModal";
import { CONDITION_LABELS, POST_FUNCTION_LABELS, SCREEN_FIELD_LABELS, VALIDATOR_FIELD_LABELS, conditionKey } from "./workflowRules";
import { GateIcon, LineTypeTag } from "./workflow/LineGlyphs";
import { TagChips } from "./workflow/StatusNode";
import { WorkflowPanel } from "./workflow/WorkflowPanel";
import type { WorkflowFilter, WorkflowReach, WorkflowSelection } from "./workflow/WorkflowStage";
import { WorkflowStage } from "./workflow/WorkflowStage";
import { ownsKey, useLastTouched } from "./workflow/useLastTouched";
import { autoTransitionName, checkWorkflow, isAutoName, startStatusId } from "./workflow/workflowGraph";
import { LINE_TYPE_LABELS, isGated, resolveLine, ruleSummary } from "./workflow/workflowLines";
import { autoLayoutFor, buildScene, createSceneCache } from "./workflow/workflowScene";
import "./workflow/workflow.css";

const ANY = "any"; // "모든 상태" 센티널 — Select는 빈 문자열 value를 쓰지 않는다

export interface WorkflowCanvasProps {
  statuses: WorkflowStatus[];
  transitions: WorkflowTransition[];
  /** 저장된 카드 위치 — 없는 카드는 자동 배치 */
  layout?: WorkflowLayout;
  /** 읽기 전용이면 고르기·강조·그림 저장만 되고 편집은 숨긴다(스킴 사용 중인 프로젝트) */
  readOnly?: boolean;
  onChange?: (transitions: WorkflowTransition[]) => void;
  /** 없으면 배치를 이 화면 안에서만 기억한다(타입별 워크플로) */
  onLayoutChange?: (layout: WorkflowLayout) => void;
}

/** 저장 뒤 서버가 돌려준 새 객체도 같은 배치로 본다 */
const sameLayout = (a: WorkflowLayout, b: WorkflowLayout | undefined) =>
  b !== undefined &&
  Object.keys(a).length === Object.keys(b).length &&
  Object.entries(a).every(([id, p]) => b[id]?.x === p.x && b[id]?.y === p.y);

let transitionSeq = 0;
const newTransitionId = () => `tr-${Date.now()}-${++transitionSeq}`;

/**
 * 워크플로 편집기 — 상태가 카드, 전환이 선이다. 캔버스 조작은 `@xyflow/react`(MIT)가 맡고
 * 배치·경로·라벨 자리는 `workflow/`의 순수 함수가 정한다(`docs/areas/settings-workflow.md`).
 *
 * 카드나 선을 고르면 옆 패널에서 읽고 고친다. 캔버스 아래의 목록은 같은 데이터의 접근 가능한 표현이다 —
 * 드래그로만 편집하게 두면 키보드 사용자가 기능에 닿지 못한다(간트·번다운과 같은 원칙).
 */
export function WorkflowCanvas({
  statuses,
  transitions,
  layout,
  readOnly = false,
  onChange,
  onLayoutChange,
}: WorkflowCanvasProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const sorted = useMemo(() => [...statuses].sort((a, b) => a.order - b.order), [statuses]);
  const nameOf = (id: string) => sorted.find((status) => status.id === id)?.name ?? id;

  // 카드에 쓰는 카테고리 이름 — 레지스트리를 못 읽으면 의미 이름(할 일/진행 중/완료)으로 충분하다
  const [categories, setCategories] = useState<StatusCategory[]>([]);
  useEffect(() => {
    let alive = true;
    listStatusCategories().then(
      (list) => alive && setCategories(list),
      () => {},
    );
    return () => {
      alive = false;
    };
  }, []);
  const categoryName = useCallback(
    (status: WorkflowStatus) =>
      categories.find((c) => c.id === status.category)?.name ?? KIND_LABELS[statusKind([status], status.id)],
    [categories],
  );

  // ── 배치와 장면 ──
  const [localLayout, setLocalLayout] = useState<WorkflowLayout>();
  const saved = onLayoutChange ? layout : (localLayout ?? layout);
  /** 이 화면에서 정한 배치 — 사용자가 놓은 자리라 벌리지 않는다 */
  const settled = useRef<WorkflowLayout | undefined>(undefined);
  const commitLayout = (next: WorkflowLayout) => {
    settled.current = next;
    (onLayoutChange ?? setLocalLayout)(next);
  };
  // 자동 배치는 열 때와 "자동 배치"를 눌렀을 때만 다시 계산한다 — 전환을 하나 이을 때마다
  // 카드가 튀면 방금 잡은 손잡이 위치가 어긋난다
  const [autoSeed, setAutoSeed] = useState(0);
  const latestTransitions = useRef(transitions);
  latestTransitions.current = transitions;
  const autoLayout = useMemo(
    () => autoLayoutFor(sorted, latestTransitions.current),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [sorted, autoSeed],
  );
  const positions = useMemo(
    () => resolvePositions(sorted, saved, autoLayout, saved !== undefined && sameLayout(saved, settled.current)),
    [sorted, saved, autoLayout],
  );
  const sceneCache = useRef(createSceneCache());
  const scene = useMemo(() => buildScene(sorted, transitions, positions, sceneCache.current), [sorted, transitions, positions]);
  const issues = useMemo(() => checkWorkflow(sorted, transitions), [sorted, transitions]);
  const startId = useMemo(() => startStatusId(sorted), [sorted]);

  // ── 고르기 ──
  const [picked, setPicked] = useState<{ selection: WorkflowSelection; from: "canvas" | "list" } | null>(null);
  const [reach, setReach] = useState<WorkflowReach>("near");
  const [filter, setFilter] = useState<WorkflowFilter | null>(null);
  const [fullscreen, setFullscreen] = useState(false);
  /** 규칙을 고치는 중인 전환 id(C1~C3) */
  const [editingId, setEditingId] = useState<string | null>(null);
  const editing = transitions.find((t) => t.id === editingId) ?? null;

  const alive = (s: WorkflowSelection) => (s.kind === "status" ? sorted : transitions).some((x) => x.id === s.id);
  const selection = picked && alive(picked.selection) ? picked.selection : null;
  // 고르기와 거르기는 한 번에 하나다 — 둘 다 켜 두면 눌린 범례와 실제 강조가 어긋난다
  const select = useCallback((next: WorkflowSelection | null, from: "canvas" | "list" = "canvas") => {
    setPicked(next && { selection: next, from });
    setReach("near");
    if (next) setFilter(null);
  }, []);
  const applyFilter = (next: WorkflowFilter | null) => {
    setFilter(next);
    if (next) setPicked(null);
  };

  // Esc는 고른 것부터 푼다 — 전체 화면이나 설정 모달이 먼저 닫히면 보던 자리를 잃는다.
  // Radix가 문서에서 Esc를 먼저 잡으므로 창에서 가로챈다. 열린 선택 상자·규칙 창(포털)의 Esc는 건드리지 않는다
  const hasSelection = selection !== null || filter !== null;
  const canvasRoot = useCallback(
    () => (fullscreen ? document.querySelector(".workflow-fullscreen") : rootRef.current),
    [fullscreen],
  );
  const touched = useLastTouched(canvasRoot);
  useEffect(() => {
    if (!hasSelection || editingId) return;
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key !== "Escape" || event.isComposing) return;
      if (!ownsKey(event, canvasRoot(), touched.current)) return;
      if ((event.target as Element).matches(".workflow-transitions input")) return; // 목록에서 이름을 고치는 중 — 그 편집부터 취소된다
      event.stopImmediatePropagation();
      event.preventDefault();
      select(null);
      setFilter(null);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [hasSelection, editingId, canvasRoot, touched, select]);

  const closeFullscreen = () => {
    setFullscreen(false);
    // 전체 화면을 연 버튼은 다시 그려진 것이라 모달이 초점을 돌려주지 못한다
    window.setTimeout(() => rootRef.current?.querySelector<HTMLElement>("[data-workflow-fullscreen]")?.focus(), 50);
  };

  // ── 편집 ──
  // 상태 편집기에서 고른 상태가 지워질 수 있다. 사라진 id를 그대로 두면 저장은 성공했다고
  // 하면서 정리 단계에서 조용히 버려진다 — 화면 값을 실재하는 상태로 되돌린다.
  const [fromDraft, setFromDraft] = useState<string>(ANY);
  const [toDraft, setToDraft] = useState<string>(statuses[0]?.id ?? ANY);
  const exists = (id: string) => sorted.some((status) => status.id === id);
  const from = fromDraft === ANY || exists(fromDraft) ? fromDraft : ANY;
  const to = exists(toDraft) ? toDraft : (sorted[0]?.id ?? ANY);

  const canAdd = (source: string, target: string) =>
    exists(target) &&
    source !== target &&
    !transitions.some(
      (t) => t.to === target && (t.from.length === 0 || (source !== ANY && t.from.includes(source))),
    );

  const addTransition = (source: string, target: string): string | null => {
    if (!onChange || !canAdd(source, target)) return null;
    const id = newTransitionId();
    const name = autoTransitionName(source === ANY ? null : nameOf(source), nameOf(target));
    onChange([...transitions, { id, name, from: source === ANY ? [] : [source], to: target }]);
    return id;
  };
  /** 캔버스·패널에서 이은 선은 바로 골라 이름과 종류를 정하게 한다 */
  const connect = (source: string, target: string) => {
    const id = addTransition(source, target);
    if (id) select({ kind: "transition", id, source });
  };
  const update = (next: WorkflowTransition) => onChange?.(transitions.map((t) => (t.id === next.id ? next : t)));
  const remove = (id: string) => onChange?.(transitions.filter((t) => t.id !== id));
  /** 선 하나 지우기 — 여러 출발을 가진 전환은 그 출발만 뺀다 */
  const removeLink = (id: string, source: string) => {
    const t = transitions.find((x) => x.id === id);
    if (t && t.from.length > 1) update({ ...t, from: t.from.filter((x) => x !== source) });
    else remove(id);
  };
  /** 껐다 켜면 규칙과 모습까지 그대로 돌아온다 */
  const droppedGlobals = useRef(new Map<string, WorkflowTransition[]>());
  const toggleGlobal = (statusId: string, on: boolean) => {
    if (!onChange) return;
    const isGlobal = (t: WorkflowTransition) => t.from.length === 0 && t.to === statusId;
    if (on) {
      const back = droppedGlobals.current.get(statusId) ?? [
        { id: newTransitionId(), name: autoTransitionName(null, nameOf(statusId)), from: [], to: statusId },
      ];
      onChange([...transitions, ...back]);
    } else {
      droppedGlobals.current.set(statusId, transitions.filter(isGlobal));
      onChange(transitions.filter((t) => !isGlobal(t)));
    }
  };

  // 목록 줄이 바뀐 것만 다시 그려지게 처리 함수의 정체성을 고정한다 — 부르는 순간의 값은 ref로 읽는다
  const handlers: RowActions = {
    pick: (t, on) =>
      select(on ? { kind: "transition", id: t.id, source: t.from.length === 1 ? t.from[0] : null } : null, "list"),
    rename: (t, name) => update({ ...t, name }),
    editRules: setEditingId,
    remove,
  };
  const latestHandlers = useRef(handlers);
  latestHandlers.current = handlers;
  const rowActions = useRef<RowActions>({
    pick: (...args) => latestHandlers.current.pick(...args),
    rename: (...args) => latestHandlers.current.rename(...args),
    editRules: (...args) => latestHandlers.current.editRules(...args),
    remove: (...args) => latestHandlers.current.remove(...args),
  });

  const stage = (
    <WorkflowStage
      statuses={sorted}
      transitions={transitions}
      scene={scene}
      positions={positions}
      issues={issues}
      startId={startId}
      categoryName={categoryName}
      readOnly={readOnly}
      fullscreen={fullscreen}
      selection={selection}
      deletable={picked?.from === "canvas"}
      reach={reach}
      filter={filter}
      panel={
        selection ? (
          <WorkflowPanel
            selection={selection}
            statuses={sorted}
            transitions={transitions}
            issues={issues}
            startId={startId}
            categoryName={categoryName}
            readOnly={readOnly}
            reach={reach}
            onReach={setReach}
            onSelect={select}
            onUpdate={update}
            onDelete={remove}
            onEditRules={setEditingId}
            onAdd={connect}
            canAdd={canAdd}
            onToggleGlobal={toggleGlobal}
          />
        ) : null
      }
      onSelect={select}
      onFilter={applyFilter}
      onConnect={connect}
      // 보이는 자리를 모두 적되, 이 화면이 모르는 키(옛 "모든 상태" 노드 등)는 그대로 둔다
      onMove={(next) => commitLayout({ ...(saved ?? {}), ...next })}
      onDelete={removeLink}
      onAutoLayout={() => {
        commitLayout({});
        setAutoSeed((seed) => seed + 1);
      }}
      onToggleFullscreen={() => setFullscreen(true)}
    />
  );

  /** 설정 화면의 폼 안에 있다 — 이름·태그 칸의 Enter가 폼 저장으로 번지지 않게 한다(규칙 창은 포털이라 제외) */
  const keepEnter = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== "Enter" || !(event.target instanceof HTMLInputElement)) return;
    if (rootRef.current?.contains(event.target)) event.preventDefault();
  };

  return (
    <div className="workflow-canvas" ref={rootRef} onKeyDown={keepEnter}>
      {fullscreen ? (
        <>
          <div className="workflow-stage-placeholder">전체 화면에서 보는 중입니다</div>
          <Modal title="워크플로" open onOpenChange={(open) => !open && closeFullscreen()} className="workflow-fullscreen">
            {stage}
          </Modal>
        </>
      ) : (
        stage
      )}

      <ul className="workflow-transitions" aria-label="전이 목록">
        {transitions.length === 0 ? (
          <li className="dash-empty">전이를 정하지 않으면 모든 상태로 자유롭게 이동합니다.</li>
        ) : null}
        {transitions.map((transition) => (
          <TransitionRow
            key={transition.id}
            transition={transition}
            statuses={sorted}
            readOnly={readOnly}
            selected={selection?.kind === "transition" && selection.id === transition.id}
            actions={rowActions.current}
          />
        ))}
      </ul>

      {readOnly ? null : (
        <div className="workflow-add">
          <Select
            label="출발 상태"
            value={from}
            options={[
              { value: ANY, label: "모든 상태" },
              ...sorted.map((status) => ({
                value: status.id,
                label: status.name,
                icon: <StatusGlyph status={status.id} statuses={sorted} variant="icon" />,
              })),
            ]}
            onValueChange={setFromDraft}
          />
          <Select
            label="도착 상태"
            value={to}
            options={sorted.map((status) => ({
              value: status.id,
              label: status.name,
              icon: <StatusGlyph status={status.id} statuses={sorted} variant="icon" />,
            }))}
            onValueChange={setToDraft}
          />
          <Button disabled={!canAdd(from, to)} onClick={() => addTransition(from, to)}>
            전이 추가
          </Button>
        </div>
      )}
      {editing ? (
        <TransitionRulesModal
          transition={editing}
          statuses={sorted}
          onCancel={() => setEditingId(null)}
          onSave={(next) => {
            update(next);
            setEditingId(null);
          }}
        />
      ) : null}
    </div>
  );
}

interface RowActions {
  pick: (transition: WorkflowTransition, on: boolean) => void;
  rename: (transition: WorkflowTransition, name: string) => void;
  editRules: (id: string) => void;
  remove: (id: string) => void;
}

/** 목록 한 줄 — 종류 · 이름 · 출발 → 도착 · 규칙 · 태그 · 동작. 종류 버튼이 캔버스의 같은 선을 고른다 */
const TransitionRow = memo(function TransitionRow({
  transition,
  statuses,
  readOnly,
  selected,
  actions,
}: {
  transition: WorkflowTransition;
  statuses: WorkflowStatus[];
  readOnly: boolean;
  selected: boolean;
  actions: RowActions;
}) {
  const nameOf = (id: string) => statuses.find((s) => s.id === id)?.name ?? id;
  const line = resolveLine(statuses, transition, transition.from[0] ?? null);
  const named = !isAutoName(transition, nameOf);
  return (
    <li className={selected ? "workflow-transition-row is-selected" : "workflow-transition-row"}>
      <button
        type="button"
        className="workflow-transition-type"
        aria-pressed={selected}
        aria-label={`${LINE_TYPE_LABELS[line.type]} 전이 ${transition.name} 캔버스에서 보기`}
        onClick={() => actions.pick(transition, !selected)}
      >
        <LineTypeTag line={line} label={LINE_TYPE_LABELS[line.type]} />
      </button>
      <span className="workflow-transition-name">
        {readOnly ? (
          <span className={named ? undefined : "workflow-transition-unnamed"}>{named ? transition.name : "이름 없음"}</span>
        ) : (
          <InlineEdit
            label={`전이 ${transition.name} 이름`}
            value={named ? transition.name : ""}
            placeholder="이름 붙이기"
            onSave={(name) => actions.rename(transition, name)}
          />
        )}
      </span>
      <span className="workflow-transition-route">
        <span className="workflow-transition-from">
          {transition.from.length === 0 ? (
            <Lozenge appearance="info">모든 상태</Lozenge>
          ) : (
            transition.from.map((id) => (
              <ValueWithIcon key={id} icon={<StatusGlyph status={id} statuses={statuses} variant="icon" />}>
                <Lozenge appearance={statusAppearance(statuses, id)}>{nameOf(id)}</Lozenge>
              </ValueWithIcon>
            ))
          )}
        </span>
        <span aria-hidden>→</span>
        <ValueWithIcon icon={<StatusGlyph status={transition.to} statuses={statuses} variant="icon" />}>
          <Lozenge appearance={statusAppearance(statuses, transition.to)}>{nameOf(transition.to)}</Lozenge>
        </ValueWithIcon>
      </span>
      <span className="workflow-transition-extra">
        <TransitionRuleSummary transition={transition} />
        {line.tags.length > 0 ? <TagChips tags={line.tags} /> : null}
      </span>
      {readOnly ? null : (
        <span className="workflow-transition-actions">
          <Button variant="subtle" size="small" aria-label={`전이 ${transition.name} 규칙`} onClick={() => actions.editRules(transition.id)}>
            규칙
          </Button>
          <Button variant="subtle" size="small" aria-label={`전이 ${transition.name} 삭제`} onClick={() => actions.remove(transition.id)}>
            삭제
          </Button>
        </span>
      )}
    </li>
  );
});

/**
 * 전환 규칙 요약 — 선 라벨과 같은 짧은 말("관리자만 외 1"). 전체는 title과 접근 이름에.
 * 규칙이 없으면 아무것도 그리지 않는다.
 */
function TransitionRuleSummary({ transition }: { transition: WorkflowTransition }) {
  const conditions = (transition.conditions ?? []).map((c) => CONDITION_LABELS[conditionKey(c)] ?? c.type);
  const validators = (transition.validators ?? []).map((v) => VALIDATOR_FIELD_LABELS[v] ?? v);
  const screen = (transition.screenFields ?? []).map((f) => SCREEN_FIELD_LABELS[f] ?? f);
  const post = (transition.postFunctions ?? []).map((f) => POST_FUNCTION_LABELS[f.type] ?? f.type);
  const detail = [
    conditions.length ? `조건: ${conditions.join(", ")}` : "",
    validators.length ? `필수: ${validators.join(", ")}` : "",
    screen.length ? `화면: ${screen.join(", ")}` : "",
    post.length ? `후처리: ${post.join(", ")}` : "",
  ].filter(Boolean);
  if (detail.length === 0) return null;
  return (
    <span className="workflow-rule-summary" aria-label={detail.join(" · ")} title={detail.join("\n")}>
      {isGated(transition) ? <GateIcon /> : null}
      <span aria-hidden>{ruleSummary(transition)}</span>
    </span>
  );
}
