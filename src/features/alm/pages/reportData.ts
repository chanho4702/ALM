import type { Issue, IssueChange, Sprint, WorkflowStatus } from "../store/types";
import { listIssuesByIds, listIssueWindow, listProjectChangeWindow } from "../store/jiraStore";
import { ISSUE_LOAD_LIMIT, type IssueSearchCriteria, type IssueSort } from "../store/issueSearch";
import { statusKind } from "../components/labels";
import { historySince, touchedIssueIds } from "./reportMetrics";

/** 스프린트를 떠난 이슈를 한 건씩 찾아 읽는 상한 — 서버에 일괄 조회가 없다 */
export const LEFT_ISSUE_LIMIT = 200;

const KEY_ASC: IssueSort = { field: "key", dir: "asc" };
const UPDATED_DESC: IssueSort = { field: "updated", dir: "desc" };

/** 리포트 하나를 그릴 원자료. `notice`가 있으면 전부가 아니다 — 화면이 그대로 보여 준다 */
export interface ReportScope {
  issues: Issue[];
  changes: IssueChange[];
  historyTruncated: boolean;
  notice: string | null;
  /** 컨트롤 차트만 — 상태 이력이 빠짐없이 있는 시작 시각(`controlChart`의 `historyFrom`) */
  historyFrom?: string | null;
}

const byKey = (a: Issue, b: Issue) => a.key.localeCompare(b.key, undefined, { numeric: true });

/**
 * 스프린트 기준 리포트(번다운·번업·스프린트 리포트)의 원자료 — 지금 그 스프린트에 있는 이슈와, 변경 이력에는 나오지만
 * 지금은 다른 곳에 있는 이슈(나갔거나 이월)만 읽는다. 프로젝트 전량을 읽은 것과 결과가 같다.
 */
export async function loadSprintScope(projectId: string, sprint: Sprint, today: string): Promise<ReportScope> {
  const [current, history] = await Promise.all([
    listIssueWindow({ projectIds: [projectId], sprintId: sprint.id, triage: false }, ISSUE_LOAD_LIMIT, KEY_ASC),
    // 시작 전 이력은 stateAt이 현재 값에서 거꾸로 메운다(감사 A-08) — 이 스프린트 기간만 받는다
    listProjectChangeWindow(projectId, { since: historySince([sprint], today) }),
  ]);
  const have = new Set(current.items.map((issue) => issue.id));
  // 지금 소속도 다 못 받았으면 나간 이슈와 구분할 수 없다 — 찾지 않고 잘렸다고 알린다
  const leftIds = current.truncated ? [] : touchedIssueIds(sprint.id, history.items).filter((id) => !have.has(id));
  const left = (await listIssuesByIds(leftIds.slice(0, LEFT_ISSUE_LIMIT))).filter(
    (issue) => issue.projectId === projectId && !issue.triageState,
  );
  let notice: string | null = null;
  if (current.truncated) {
    notice = `스프린트 이슈가 많아 전체 ${current.total.toLocaleString()}개 중 ${current.items.length.toLocaleString()}개만 계산했습니다 — 합계와 선이 실제보다 작습니다.`;
  } else if (leftIds.length > LEFT_ISSUE_LIMIT) {
    notice = `이 스프린트에서 나간 이슈 ${leftIds.length.toLocaleString()}개 중 ${LEFT_ISSUE_LIMIT.toLocaleString()}개만 반영했습니다 — 범위와 선이 부정확할 수 있습니다.`;
  }
  return {
    issues: [...current.items, ...left].sort(byKey),
    changes: history.items,
    historyTruncated: history.truncated,
    notice,
  };
}

/**
 * 컨트롤 차트의 상태 이력. 표시 기간의 이력만으로는 그 전에 시작한 이슈의 첫 진행 전환이 없다 — 기간 안에 끝난 이슈 중
 * 기간 전에 만든 것이 있으면 그 생성 시각까지 거슬러 한 번 더 읽는다. 그래도 상한에 잘리면 닿은 시각(`from`)을 준다.
 */
async function loadStatusHistory(projectId: string, issues: Issue[], statuses: WorkflowStatus[], rangeFromDay: string) {
  const since = historySince([], rangeFromDay);
  const recent = await listProjectChangeWindow(projectId, { field: "status", since });
  if (recent.truncated) return { items: recent.items, truncated: true, from: recent.items[0]?.at ?? since };
  const finished = new Set(
    recent.items.filter((change) => statusKind(statuses, change.toValue ?? "") === "complete").map((change) => change.issueId),
  );
  const older = issues
    .filter((issue) => finished.has(issue.id) && Date.parse(issue.createdAt) < Date.parse(since))
    .map((issue) => issue.createdAt)
    .sort();
  if (older.length === 0) return { items: recent.items, truncated: false, from: since };
  const earlier = await listProjectChangeWindow(projectId, { field: "status", since: older[0], until: since });
  return {
    items: [...earlier.items, ...recent.items],
    truncated: false, // 표시 기간은 다 있다 — 시작을 못 찾은 이슈는 차트가 따로 센다
    from: earlier.truncated ? (earlier.items[0]?.at ?? since) : older[0],
  };
}

/**
 * 프로젝트 기준 리포트의 원자료 — 누적 흐름도는 모든 이슈가, 컨트롤 차트는 끝난 이슈만 필요하다.
 * 최근에 바뀐 5,000건까지만 읽고, 넘으면 `notice`로 알린다.
 */
export async function loadProjectScope(
  projectId: string,
  kind: "cfd" | "control",
  statuses: WorkflowStatus[],
  rangeFromDay: string,
): Promise<ReportScope> {
  const complete = statuses.filter((s) => statusKind(statuses, s.id) === "complete").map((s) => s.id);
  const criteria: IssueSearchCriteria = {
    projectIds: [projectId],
    triage: false,
    ...(kind === "control" && complete.length > 0 ? { statuses: complete } : {}),
  };
  const issuesRead = listIssueWindow(criteria, ISSUE_LOAD_LIMIT, UPDATED_DESC);
  const [window, history] = await Promise.all([
    issuesRead,
    kind === "control"
      ? issuesRead.then(({ items }) => loadStatusHistory(projectId, items, statuses, rangeFromDay))
      : listProjectChangeWindow(projectId, { since: historySince([], rangeFromDay) }).then((window) => ({ ...window, from: null })),
  ]);
  const counted = `${window.items.length.toLocaleString()}개만 계산했습니다(전체 ${window.total.toLocaleString()}개)`;
  const notice =
    kind === "cfd"
      ? `이슈가 많아 최근에 바뀐 ${counted} — 상태별 수가 실제보다 작습니다.`
      : `완료된 이슈가 많아 최근에 바뀐 ${counted} — 오래된 완료 건이 빠질 수 있습니다.`;
  return {
    issues: [...window.items].sort(byKey),
    changes: history.items,
    historyTruncated: history.truncated,
    notice: window.truncated ? notice : null,
    historyFrom: history.from,
  };
}
