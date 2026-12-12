import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { Button, Checkbox, Select, Tag, TextField } from "@chanho/react";
import { ArrowRight, ArrowRightLeft, TriangleAlert, X } from "lucide-react";
import type {
  StatusColor,
  TransitionLineStyle,
  TransitionLineType,
  WorkflowStatus,
  WorkflowTransition,
} from "../../store/types";
import { COLOR_LABELS, STATUS_COLORS, statusKind } from "../labels";
import { StatusGlyph } from "../StatusGlyph";
import { ColorSwatch, LineSample, LineTypeIcon, LineTypeTag } from "./LineGlyphs";
import { TagChips } from "./StatusNode";
import type { WorkflowReach, WorkflowSelection } from "./WorkflowStage";
import type { WorkflowIssue } from "./workflowGraph";
import { ISSUE_TEXT, autoTransitionName, globalTransitionsTo, isAutoName, reachOf } from "./workflowGraph";
import {
  LINE_STYLES,
  LINE_STYLE_LABELS,
  LINE_TYPES,
  LINE_TYPE_LABELS,
  MAX_TAGS,
  RULE_KIND_LABELS,
  flipTransition,
  resolveLine,
  ruleSentences,
  ruleSummary,
  tagError,
  withAppearance,
} from "./workflowLines";

const AUTO = "auto"; // Select는 빈 문자열 value를 쓰지 않는다

export interface WorkflowPanelProps {
  selection: WorkflowSelection;
  statuses: WorkflowStatus[];
  transitions: WorkflowTransition[];
  issues: WorkflowIssue[];
  startId: string | null;
  categoryName: (status: WorkflowStatus) => string;
  readOnly: boolean;
  reach: WorkflowReach;
  onReach: (reach: WorkflowReach) => void;
  onSelect: (selection: WorkflowSelection | null) => void;
  onUpdate: (transition: WorkflowTransition) => void;
  onDelete: (transitionId: string) => void;
  onEditRules: (transitionId: string) => void;
  onAdd: (source: string, target: string) => void;
  canAdd: (source: string, target: string) => boolean;
  onToggleGlobal: (statusId: string, on: boolean) => void;
}

/** 고른 상태·전환의 설명과 편집. 값은 부모 초안에 바로 반영되고 저장은 화면의 저장 버튼이 한다 */
export function WorkflowPanel(props: WorkflowPanelProps) {
  const { selection, statuses, transitions, onSelect } = props;
  const status = selection.kind === "status" ? statuses.find((s) => s.id === selection.id) : undefined;
  const transition = selection.kind === "transition" ? transitions.find((t) => t.id === selection.id) : undefined;
  if (!status && !transition) return null;
  return (
    // nokey — 패널 안에서 누른 Delete·Backspace가 캔버스의 선을 지우지 않게 한다(WorkflowStage의 키 처리가 본다)
    <section className="workflow-panel nokey" aria-label={status ? `상태 ${status.name}` : `전환 ${transition!.name}`}>
      <button type="button" className="workflow-panel-close" aria-label="패널 닫기" onClick={() => onSelect(null)}>
        <X size={16} aria-hidden />
      </button>
      {status ? <StatusPanel {...props} status={status} /> : null}
      {transition ? <TransitionPanel key={transition.id} {...props} transition={transition} /> : null}
    </section>
  );
}

function StatusPanel({
  status,
  statuses,
  transitions,
  issues,
  startId,
  categoryName,
  readOnly,
  reach,
  onReach,
  onSelect,
  onAdd,
  canAdd,
  onToggleGlobal,
}: WorkflowPanelProps & { status: WorkflowStatus }) {
  const exists = (id: string) => statuses.some((s) => s.id === id);
  const globals = globalTransitionsTo(transitions, status.id);
  const incoming = transitions
    .filter((t) => t.to === status.id)
    .flatMap((t) =>
      t.from.length === 0
        ? [{ transition: t, source: null }]
        : t.from.filter((id) => id !== t.to && exists(id)).map((source) => ({ transition: t, source: source as string | null })),
    );
  const outgoing = transitions
    .filter((t) => t.to !== status.id && exists(t.to) && (t.from.length === 0 || t.from.includes(status.id)))
    .map((t) => ({ transition: t, source: t.from.length === 0 ? null : status.id }));
  const free = transitions.length === 0;
  const reachable = new Set(outgoing.map((o) => o.transition.to)).size;
  const up = reachOf(statuses, transitions, status.id, "up").size;
  const down = reachOf(statuses, transitions, status.id, "down").size;
  const targets = statuses.filter((s) => canAdd(status.id, s.id));
  const [draft, setDraft] = useState("");
  const target = targets.some((s) => s.id === draft) ? draft : targets[0]?.id;
  const reasons = issues.filter((i) => i.statusId === status.id);

  const addForm =
    readOnly || !target ? null : (
      <div className="workflow-panel-add">
        <Select
          label="갈 상태"
          size="compact"
          value={target}
          options={targets.map((s) => ({
            value: s.id,
            label: s.name,
            icon: <StatusGlyph status={s.id} statuses={statuses} variant="icon" />,
          }))}
          onValueChange={setDraft}
        />
        <Button size="small" variant="secondary" onClick={() => onAdd(status.id, target)}>
          전환 추가
        </Button>
      </div>
    );
  const globalToggle = readOnly ? null : (
    <Checkbox
      label="모든 상태에서 올 수 있음"
      checked={globals.length > 0}
      onCheckedChange={() => onToggleGlobal(status.id, globals.length === 0)}
    />
  );

  return (
    <>
      <header className="workflow-panel-head">
        <span className="workflow-panel-kicker">{status.id === startId ? `${categoryName(status)} · 시작 상태` : categoryName(status)}</span>
        <h4 className="workflow-panel-title">
          <StatusGlyph status={status.id} statuses={statuses} size={16} variant="icon" />
          {status.name}
        </h4>
      </header>
      {reasons.map((issue) => (
        <p key={issue.code} className="workflow-panel-warning">
          <TriangleAlert size={14} strokeWidth={2.25} aria-hidden />
          {ISSUE_TEXT[issue.code]}
        </p>
      ))}
      {free ? (
        <>
          <p className="workflow-panel-note">전환을 정하지 않아 다른 모든 상태로 이동할 수 있습니다.</p>
          {addForm}
          {globalToggle}
        </>
      ) : (
        <>
          <p className="workflow-panel-note">{`여기서 바로 갈 수 있는 상태 ${reachable}개`}</p>
          <div className="workflow-segments" role="group" aria-label="강조 범위">
            {(
              [
                ["near", "바로 이어진"],
                ["up", `앞 ${up}`],
                ["down", `뒤 ${down}`],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                aria-pressed={reach === value}
                title={value === "up" ? "이 상태로 올 수 있는 모든 상태" : value === "down" ? "이 상태에서 갈 수 있는 모든 상태" : undefined}
                onClick={() => onReach(value)}
              >
                {label}
              </button>
            ))}
          </div>
          {addForm}
          <LinkList title="나가는 전환" empty="나가는 전환이 없습니다" items={outgoing} show="target" statuses={statuses} onSelect={onSelect} />
          {globalToggle}
          <LinkList title="들어오는 전환" empty="들어오는 전환이 없습니다" items={incoming} show="source" statuses={statuses} onSelect={onSelect} />
        </>
      )}
    </>
  );
}

function LinkList({
  title,
  empty,
  items,
  show,
  statuses,
  onSelect,
}: {
  title: string;
  empty: string;
  items: { transition: WorkflowTransition; source: string | null }[];
  show: "source" | "target";
  statuses: WorkflowStatus[];
  onSelect: (selection: WorkflowSelection) => void;
}) {
  const nameOf = (id: string) => statuses.find((s) => s.id === id)?.name ?? id;
  return (
    <section className="workflow-panel-group">
      <h5>{`${title} ${items.length}`}</h5>
      {items.length === 0 ? <p className="workflow-panel-note">{empty}</p> : null}
      <ul aria-label={title}>
        {items.map(({ transition, source }) => {
          const line = resolveLine(statuses, transition, source);
          const other = show === "target" ? transition.to : source;
          const rule = ruleSummary(transition);
          return (
            <li key={`${transition.id}:${source ?? ""}`}>
              <button
                type="button"
                className="workflow-panel-link"
                onClick={() => onSelect({ kind: "transition", id: transition.id, source })}
              >
                <span className="workflow-panel-link-main">
                  <LineTypeTag line={line} label={LINE_TYPE_LABELS[line.type]} />
                  <span className="workflow-panel-link-status">
                    {show === "target" ? <ArrowRight size={12} aria-hidden /> : null}
                    {other ? nameOf(other) : "모든 상태"}
                    {show === "target" && source === null ? " (어디서나)" : ""}
                  </span>
                </span>
                {isAutoName(transition, nameOf) && !rule ? null : (
                  <span className="workflow-panel-link-sub">
                    {[isAutoName(transition, nameOf) ? "" : transition.name, rule].filter(Boolean).join(" · ")}
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function TransitionPanel({
  transition,
  selection,
  statuses,
  transitions,
  readOnly,
  onSelect,
  onUpdate,
  onDelete,
  onEditRules,
}: WorkflowPanelProps & { transition: WorkflowTransition }) {
  const [notice, setNotice] = useState("");
  const nameOf = (id: string) => statuses.find((s) => s.id === id)?.name ?? id;
  const autoName = autoTransitionName(transition.from.length > 0 ? nameOf(transition.from[0]) : null, nameOf(transition.to));
  const picked = selection.kind === "transition" ? selection.source : null;
  const source = picked ?? transition.from[0] ?? null;
  const line = resolveLine(statuses, transition, source);
  const look = transition.appearance;
  const sentences = ruleSentences(transition);
  const named = !isAutoName(transition, nameOf);
  // 쓰는 중인 이름은 따로 든다 — "완료로 보내기"를 쓰다 "완료로"에서 자동 이름으로 읽혀 칸이 비면 안 된다.
  // 목록·규칙 창에서 이름이 바뀌면 그 값으로 되돌린다
  const [nameDraft, setNameDraft] = useState(named ? transition.name : "");
  const sentName = useRef(transition.name);
  useEffect(() => {
    if (transition.name === sentName.current) return;
    sentName.current = transition.name;
    setNameDraft(named ? transition.name : "");
  }, [transition.name, named]);
  const rename = (value: string) => {
    setNameDraft(value);
    sentName.current = value.trim() === "" ? autoName : value;
    onUpdate({ ...transition, name: sentName.current });
  };

  const flipped = flipTransition(statuses, transition);
  const blocked = !flipped
    ? "출발 상태가 하나인 전환만 방향을 뒤집을 수 있습니다"
    : transitions.some((t) => t.id !== transition.id && t.to === flipped.transition.to && t.from.includes(flipped.transition.from[0]))
      ? "반대 방향 전환이 이미 있어 뒤집을 수 없습니다"
      : null;

  return (
    <>
      <header className="workflow-panel-head">
        <span className="workflow-panel-kicker">
          <LineTypeTag line={line} label={LINE_TYPE_LABELS[line.type]} />
        </span>
        <h4 className="workflow-panel-title">{named ? transition.name : "이름 없는 전환"}</h4>
        <p className="workflow-panel-route">
          {transition.from.length === 0 ? (
            <span>모든 상태</span>
          ) : (
            transition.from.map((id) => (
              <StatusLink key={id} id={id} statuses={statuses} name={nameOf(id)} onSelect={onSelect} />
            ))
          )}
          <ArrowRight size={16} role="img" aria-label="에서" />
          <StatusLink id={transition.to} statuses={statuses} name={nameOf(transition.to)} onSelect={onSelect} />
        </p>
        {readOnly && line.tags.length > 0 ? <TagChips tags={line.tags} /> : null}
      </header>

      <section className="workflow-panel-group">
        <div className="workflow-panel-group-head">
          <h5>규칙</h5>
          {readOnly ? null : (
            <Button size="small" variant="ghost" onClick={() => onEditRules(transition.id)}>
              규칙 편집
            </Button>
          )}
        </div>
        {sentences.length === 0 ? (
          <p className="workflow-panel-note">걸린 규칙이 없어 누구나 이동할 수 있습니다.</p>
        ) : (
          <dl className="workflow-panel-rules">
            {sentences.map((s) => (
              <div key={s.text}>
                <dt>{RULE_KIND_LABELS[s.kind]}</dt>
                <dd>{s.text}</dd>
              </div>
            ))}
          </dl>
        )}
      </section>

      {readOnly ? null : (
        <>
          <section className="workflow-panel-group workflow-panel-fields">
            <h5>선 편집</h5>
            <TextField
              label="이름"
              size="compact"
              value={nameDraft}
              placeholder="예: 리뷰 승인"
              onChange={(e) => rename(e.target.value)}
            />
            <Select
              label="종류"
              size="compact"
              value={line.auto ? AUTO : line.type}
              options={[
                {
                  value: AUTO,
                  label: `자동 · ${LINE_TYPE_LABELS[resolveLine(statuses, { ...transition, appearance: null }, source).type]}`,
                  icon: <LineTypeIcon type={resolveLine(statuses, { ...transition, appearance: null }, source).type} />,
                },
                ...LINE_TYPES.map((type) => ({
                  value: type,
                  label: LINE_TYPE_LABELS[type],
                  icon: <LineTypeIcon type={type} />,
                  // 완료가 아닌 상태로 가는 전환을 "완료"라 부를 수는 없다(서버 계약)
                  disabled: type === "complete" && statusKind(statuses, transition.to) !== "complete",
                })),
              ]}
              onValueChange={(v) => onUpdate(withAppearance(transition, { type: v === AUTO ? null : (v as TransitionLineType) }))}
            />
            <div className="workflow-panel-pair">
              <Select
                label="색"
                size="compact"
                value={look?.color ?? AUTO}
                options={[
                  ...[withAppearance(transition, { color: null })].map((t) => {
                    const { color } = resolveLine(statuses, t, source);
                    return { value: AUTO, label: `자동 · ${COLOR_LABELS[color]}`, icon: <ColorSwatch color={color} /> };
                  }),
                  ...STATUS_COLORS.map((color) => ({ value: color, label: COLOR_LABELS[color], icon: <ColorSwatch color={color} /> })),
                ]}
                onValueChange={(v) => onUpdate(withAppearance(transition, { color: v === AUTO ? null : (v as StatusColor) }))}
              />
              <Select
                label="선 모양"
                size="compact"
                value={look?.line ?? AUTO}
                options={[
                  ...[withAppearance(transition, { line: null })].map((t) => {
                    const auto = resolveLine(statuses, t, source);
                    return {
                      value: AUTO,
                      label: `자동 · ${LINE_STYLE_LABELS[auto.line]}`,
                      icon: <LineSample color={line.color} line={auto.line} end={line.end} />,
                    };
                  }),
                  ...LINE_STYLES.map((style) => ({
                    value: style,
                    label: LINE_STYLE_LABELS[style],
                    icon: <LineSample color={line.color} line={style} end={line.end} />,
                  })),
                ]}
                onValueChange={(v) => onUpdate(withAppearance(transition, { line: v === AUTO ? null : (v as TransitionLineStyle) }))}
              />
            </div>
            <TagInput tags={line.tags} onChange={(tags) => onUpdate(withAppearance(transition, { tags }))} />
          </section>
          {notice ? (
            <p className="workflow-panel-notice" role="status">
              {notice}
            </p>
          ) : null}
          {blocked ? <p className="workflow-panel-note">{`${blocked}.`}</p> : null}
          <div className="workflow-panel-actions">
            <Button
              size="small"
              variant="secondary"
              iconBefore={<ArrowRightLeft size={14} aria-hidden />}
              disabled={blocked !== null}
              onClick={() => {
                if (!flipped) return;
                // 자동 이름("A → B")은 방향을 담고 있어 함께 뒤집는다
                const name = named ? transition.name : autoTransitionName(nameOf(transition.to), nameOf(transition.from[0]));
                onUpdate({ ...flipped.transition, name });
                onSelect({ kind: "transition", id: transition.id, source: flipped.transition.from[0] });
                setNotice(
                  flipped.dropped.length > 0
                    ? `방향을 뒤집었습니다. 완료로 가는 전환에만 쓸 수 있어 빠진 것: ${flipped.dropped.join(", ")}`
                    : "방향을 뒤집었습니다.",
                );
              }}
            >
              방향 뒤집기
            </Button>
            <Button size="small" variant="danger-secondary" onClick={() => onDelete(transition.id)}>
              전환 삭제
            </Button>
          </div>
        </>
      )}
    </>
  );
}

function StatusLink({
  id,
  statuses,
  name,
  onSelect,
}: {
  id: string;
  statuses: WorkflowStatus[];
  name: string;
  onSelect: (selection: WorkflowSelection) => void;
}): ReactNode {
  return (
    <button type="button" className="workflow-panel-status" onClick={() => onSelect({ kind: "status", id })}>
      <StatusGlyph status={id} statuses={statuses} size={14} variant="icon" />
      {name}
    </button>
  );
}

/** 태그 칩 입력 — Enter나 쉼표로 더한다. 한글 조합을 끝내는 Enter는 무시한다 */
function TagInput({ tags, onChange }: { tags: string[]; onChange: (tags: string[]) => void }) {
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | undefined>();
  const add = () => {
    const reason = tagError(tags, draft);
    setError(reason ?? undefined);
    if (reason) return;
    onChange([...tags, draft.trim()]);
    setDraft("");
  };
  return (
    <div className="workflow-tag-input">
      <TextField
        label="태그"
        size="compact"
        value={draft}
        error={error}
        disabled={tags.length >= MAX_TAGS}
        placeholder={tags.length >= MAX_TAGS ? `${MAX_TAGS}개까지 달 수 있습니다` : "입력하고 Enter"}
        onChange={(e) => {
          setDraft(e.target.value);
          setError(undefined);
        }}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing || (e.key !== "Enter" && e.key !== ",")) return;
          e.preventDefault();
          if (draft.trim()) add();
        }}
        onBlur={() => {
          if (draft.trim()) add();
        }}
      />
      {tags.length > 0 ? (
        <ul aria-label="달린 태그">
          {tags.map((tag) => (
            <li key={tag}>
              <Tag label={tag} onRemove={() => onChange(tags.filter((t) => t !== tag))} />
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
