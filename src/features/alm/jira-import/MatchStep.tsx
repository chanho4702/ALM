import { useCallback, useEffect, useState } from "react";
import type { ReactNode } from "react";
import { Banner, Button, Select, Switch, useToast } from "@chanho/react";
import { ArrowRight, Ban, Link } from "lucide-react";
import { IssueTypeGlyph } from "../components/IssueTypeGlyph";
import { PriorityGlyph } from "../components/PriorityGlyph";
import { ResolutionGlyph } from "../components/ResolutionGlyph";
import { ListSkeleton } from "../components/Skeletons";
import { StatusGlyph } from "../components/StatusGlyph";
import { useIssueTypes } from "../components/useIssueTypes";
import { usePriorities } from "../components/usePriorities";
import { jiraImport } from "../store/jiraImport";
import { resolveSettings } from "../store/jiraStore";
import {
  JIRA_VALUE_SKIP,
  type JiraImportValue,
  type JiraImportValues,
  type JiraValueDecision,
  type JiraValueKind,
} from "../store/model/jiraImport";
import type { IssueResolution, WorkflowStatus } from "../store/types";
import { ImportProblem } from "./ImportProblem";
import type { StepProps } from "./JobDetail";
import { formatCount, KIND_LABELS, messageOf, Section } from "./labels";
import { matchSavesIdle, saveMatches, useMatchSaves } from "./matchSaves";
import { MatchSaveProblem } from "./MatchSaveProblem";
import { PersonPicker } from "./PersonPicker";

const VALUE_KINDS: JiraValueKind[] = ["TYPE", "STATUS", "PRIORITY", "RESOLUTION", "LINK_TYPE"];
const SKIPPABLE: readonly JiraValueKind[] = ["RESOLUTION", "LINK_TYPE"];
const PAGE = 50;

const suggested = (items: JiraImportValue[]): JiraValueDecision[] =>
  items.flatMap(({ kind, sourceId, target, suggestion }) =>
    target === null && suggestion ? [{ kind, sourceId, target: suggestion.target }] : [],
  );

/** 4단계 짝짓기 — 원본의 값과 사람을 우리 것과 잇는다. 고르는 즉시 저장한다 */
export function MatchStep({ job, go }: StepProps) {
  const toast = useToast();
  const [values, setValues] = useState<JiraImportValues | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [openOnly, setOpenOnly] = useState(false);
  const saves = useMatchSaves(job.id);
  const iconOf = useValueIcons(job.target?.projectId ?? null);

  const load = useCallback(async () => {
    try {
      // 저장하다 나갔다 온 길이면 그 저장까지 반영된 목록을 읽는다
      await matchSavesIdle(job.id);
      setValues(await jiraImport.getValues(job.id));
      setError(null);
    } catch (e) {
      setError(e);
    }
  }, [job.id]);
  // 실패가 생기거나 풀리면(다시 저장·저장된 대로 두기) 서버에 저장된 값으로 맞춘다
  useEffect(() => {
    void load();
  }, [load, saves.failed.length]);

  const locked = job.status === "RUNNING";
  const save = (items: JiraValueDecision[]) => {
    if (items.length === 0 || locked) return;
    // 고른 값을 먼저 보이고, 서버 응답으로 맞춘다
    setValues((prev) => prev && applyLocally(prev, items));
    saveMatches(job.id, items).then(
      (next) => next && setValues(next),
      (e) => {
        toast({ title: "저장하지 못했습니다", description: messageOf(e), appearance: "danger" });
        void load();
      },
    );
  };

  if (error !== null && values === null) return <ImportProblem inJob error={error} onRetry={() => void load()} />;
  if (values === null) return <ListSkeleton label="짝짓기 목록 불러오는 중" rows={6} />;

  const valueItems = values.items.filter((item) => item.kind !== "USER");
  const people = values.items.filter((item) => item.kind === "USER");
  const valueSuggestions = suggested(valueItems);
  const peopleSuggestions = suggested(people);
  const shown = (items: JiraImportValue[]) => (openOnly ? items.filter((item) => item.target === null) : items);

  return (
    <>
      <MatchSaveProblem jobId={job.id} />
      <div className="jira-import-toolbar">
        <p role="status">
          {values.undecided > 0 ? (
            <>
              아직 정하지 않은 값이 <strong>{values.undecided}개</strong> 있습니다
            </>
          ) : (
            "모든 값을 짝지었습니다"
          )}
          {saves.pending > 0 ? " · 저장 중" : ""}
        </p>
        <Switch label="안 정한 것만 보기" checked={openOnly} onCheckedChange={setOpenOnly} />
        <Button
          variant="secondary"
          size="small"
          disabled={valueSuggestions.length === 0 || locked}
          onClick={() => save(valueSuggestions)}
        >
          {valueSuggestions.length > 0 ? `추천대로 모두 적용(${valueSuggestions.length})` : "추천대로 모두 적용"}
        </Button>
      </div>
      {locked ? <Banner variant="info">가져오는 중에는 짝을 바꿀 수 없습니다. 바꾸려면 먼저 멈추세요.</Banner> : null}

      {VALUE_KINDS.map((kind) => {
        const items = shown(valueItems.filter((item) => item.kind === kind));
        if (items.length === 0) return null;
        const options = (values.options[kind] ?? []).map((option) => ({
          value: option.id,
          label: kind === "LINK_TYPE" && option.hint ? `${option.name} (${option.hint})` : option.name,
          icon: iconOf(kind, option.id),
        }));
        if (SKIPPABLE.includes(kind)) {
          options.push({ value: JIRA_VALUE_SKIP, label: "옮기지 않음", icon: <Ban size={16} aria-hidden /> });
        }
        return (
          <Section key={kind} title={KIND_LABELS[kind]}>
            <MatchRows items={items} disabled={locked} onApply={(item) => save(suggested([item]))}>
              {(item) => (
                <Select
                  label={`${item.name}의 짝`}
                  className="visually-hidden-label"
                  placeholder="고르세요"
                  searchable={options.length > 8}
                  disabled={locked}
                  value={item.target ?? ""}
                  options={options}
                  onValueChange={(target) => save([{ kind, sourceId: item.sourceId, target }])}
                />
              )}
            </MatchRows>
          </Section>
        );
      })}

      {people.length > 0 ? (
        <Section
          title={KIND_LABELS.USER}
          aside={
            peopleSuggestions.length > 0 ? (
              <Button variant="secondary" size="small" disabled={locked} onClick={() => save(peopleSuggestions)}>
                {`이름이 같은 사람 모두 적용(${peopleSuggestions.length})`}
              </Button>
            ) : null
          }
        >
          <div className="jira-import-note">
            {job.runNo === 0 ? (
              <p>
                <strong>사람은 처음 가져오기 전에 짝지어 주세요.</strong> 이미 옮긴 글의 글쓴이는 나중에 짝지어도 바뀌지 않습니다.
                짝이 없으면 글에 원래 이름이 남고, 담당자는 비워 둡니다.
              </p>
            ) : (
              <p>이미 옮긴 글의 글쓴이는 바뀌지 않습니다. 지금 짝지으면 앞으로 옮길 글에만 쓰입니다.</p>
            )}
          </div>
          <MatchRows items={shown(people)} disabled={locked} onApply={(item) => save(suggested([item]))}>
            {(item) => (
              <PersonPicker
                sourceName={item.name}
                selectedName={item.target === null ? null : (item.targetName ?? "구성원")}
                disabled={locked}
                onPick={(target) => save([{ kind: "USER", sourceId: item.sourceId, target }])}
              />
            )}
          </MatchRows>
          {shown(people).length === 0 ? <p className="jira-import-help">모두 짝지었습니다.</p> : null}
        </Section>
      ) : null}

      <div className="jira-import-actions">
        <Button disabled={values.undecided > 0 || saves.pending > 0 || saves.failed.length > 0} onClick={() => go("run")}>
          다음: 실행 확인
        </Button>
        {values.undecided > 0 ? <span className="jira-import-help">값을 모두 정하면 넘어갈 수 있습니다. 사람은 비워 두어도 됩니다.</span> : null}
      </div>
    </>
  );
}

function MatchRows({
  items,
  disabled,
  onApply,
  children,
}: {
  items: JiraImportValue[];
  disabled: boolean;
  onApply: (item: JiraImportValue) => void;
  children: (item: JiraImportValue) => ReactNode;
}) {
  const [limit, setLimit] = useState(PAGE);
  return (
    <>
      <ul className="jira-import-match">
        {items.slice(0, limit).map((item) => (
          <li key={item.sourceId} className={item.target === null && item.kind !== "USER" ? "is-open" : undefined}>
            <span className="jira-import-cell">
              <strong>{item.name}</strong>
              <span className="jira-import-help">
                {[item.email, `${formatCount(item.uses)}번 쓰임`].filter(Boolean).join(" · ")}
              </span>
            </span>
            <ArrowRight size={16} aria-hidden className="jira-import-arrow" />
            <span className="jira-import-match-target">{children(item)}</span>
            <span className="jira-import-match-hint">
              {item.target === null && item.suggestion ? (
                <Button variant="secondary" size="small" disabled={disabled} onClick={() => onApply(item)}>
                  {`추천: ${item.suggestion.name}`}
                </Button>
              ) : item.decidedBy === "AUTO" ? (
                <span className="jira-import-help">자동으로 짝지음</span>
              ) : null}
            </span>
          </li>
        ))}
      </ul>
      {items.length > limit ? (
        <Button variant="ghost" size="small" onClick={() => setLimit((n) => n + PAGE)}>
          {`${formatCount(items.length - limit)}개 더 보기`}
        </Button>
      ) : null}
    </>
  );
}

function applyLocally(values: JiraImportValues, decisions: JiraValueDecision[]): JiraImportValues {
  const byKey = new Map(decisions.map((d) => [`${d.kind}:${d.sourceId}`, d.target]));
  const items = values.items.map((item) => {
    const key = `${item.kind}:${item.sourceId}`;
    if (!byKey.has(key)) return item;
    const target = byKey.get(key) ?? null;
    const targetName =
      values.options[item.kind]?.find((option) => option.id === target)?.name ??
      (item.suggestion?.target === target ? item.suggestion.name : null);
    return { ...item, target, targetName, decidedBy: "USER" };
  });
  return { ...values, items, undecided: items.filter((i) => i.kind !== "USER" && i.target === null).length };
}

/** 우리 값의 아이콘 — 다른 화면과 같은 글리프 */
function useValueIcons(projectId: string | null) {
  const types = useIssueTypes();
  const priorities = usePriorities();
  const [statuses, setStatuses] = useState<WorkflowStatus[]>([]);
  useEffect(() => {
    if (!projectId) return;
    let alive = true;
    // 아이콘만의 값이라 못 읽으면 기본 아이콘으로 둔다
    resolveSettings(projectId).then(
      (settings) => alive && setStatuses(settings.body.statuses),
      () => {},
    );
    return () => {
      alive = false;
    };
  }, [projectId]);
  return (kind: JiraValueKind, id: string): ReactNode => {
    switch (kind) {
      case "TYPE":
        return <IssueTypeGlyph type={id} types={types} variant="icon" />;
      case "STATUS":
        return <StatusGlyph status={id} statuses={statuses} variant="icon" />;
      case "PRIORITY":
        return <PriorityGlyph defs={priorities} priority={id} size={14} variant="icon" />;
      case "RESOLUTION":
        return <ResolutionGlyph resolution={id.toLowerCase() as IssueResolution} variant="icon" />;
      default:
        return <Link size={14} aria-hidden />;
    }
  };
}
