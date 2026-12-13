import type { EstimationGroup, Issue, Sprint, WorkflowStatus } from "../store/types";
import {
  findIssues,
  getEstimationSummary,
  listIssueWindow,
  listProjectLabels,
  listProjectStatuses,
  listSprints,
} from "../store/jiraStore";
import { createGate } from "../store/concurrency";
import { BACKLOG_PAGE_SIZE, RANK_SORT, SPRINT_LOAD_LIMIT, type IssueSearchCriteria } from "../store/issueSearch";
import { BACKLOG_PANEL } from "./backlogDnd";

export interface BacklogData {
  sprints: Sprint[];
  statuses: WorkflowStatus[];
  /** 패널 순서(진행 중 → 예정 → 백로그), 패널 안은 보드 순서 */
  issues: Issue[];
  /** 패널 키 → 서버에 더 있지만 받지 않은 건수. 0이면 다 받았다 */
  hidden: Record<string, number>;
  /** 패널 키 → 서버가 센 추정 합계. 덜 받은 패널이 있을 때만 읽는다 */
  estimates: Record<string, EstimationGroup>;
  labels: string[];
}

/** 패널 하나의 검색 조건 — 백로그 구역은 스프린트가 없고 끝나지 않은 이슈(지라와 같다) */
export function panelCriteria(projectId: string, panelKey: string): IssueSearchCriteria {
  return panelKey === BACKLOG_PANEL
    ? { projectIds: [projectId], noSprint: true, openOnly: true, triage: false }
    : { projectIds: [projectId], sprintId: panelKey, triage: false };
}

/** 열린 스프린트 — 진행 중 먼저, 예정 다음. 완료된 스프린트는 패널을 만들지 않는다 */
export function openSprints(sprints: Sprint[]): Sprint[] {
  return [...sprints.filter((s) => s.state === "active"), ...sprints.filter((s) => s.state === "planned")];
}

/**
 * 백로그 화면 한 번 읽기(ALM-2) — 프로젝트 이슈를 전부 받지 않고 열린 스프린트마다(상한 1,000건)와
 * 백로그 구역의 앞 `backlogLimit`건만 받는다. 나머지는 건수로만 안다(`hidden`).
 * 스프린트가 아무리 많아도 이슈 검색은 패널 전체를 통틀어 동시에 5개까지만 보낸다.
 */
export async function loadBacklog(projectId: string, backlogLimit: number): Promise<BacklogData> {
  const sprintsRead = listSprints(projectId);
  const gate = createGate();
  const [sprints, statuses, backlog, labels, sprintWindows] = await Promise.all([
    sprintsRead,
    listProjectStatuses(projectId),
    listIssueWindow(panelCriteria(projectId, BACKLOG_PANEL), backlogLimit, RANK_SORT, gate),
    // 라벨 후보(일괄 편집·단축키)는 부가 정보 — 못 읽으면 받은 이슈의 라벨만 쓴다
    listProjectLabels(projectId).catch((): string[] => []),
    sprintsRead.then((list) =>
      Promise.all(
        openSprints(list).map(async (sprint) => ({
          key: sprint.id,
          window: await listIssueWindow(panelCriteria(projectId, sprint.id), SPRINT_LOAD_LIMIT, RANK_SORT, gate),
        })),
      ),
    ),
  ]);
  const panels = [...sprintWindows, { key: BACKLOG_PANEL, window: backlog }];
  const hidden = Object.fromEntries(panels.map(({ key, window }) => [key, window.total - window.items.length]));
  // 덜 받은 패널의 합계는 받은 이슈로 더하면 틀린다 — 서버 합계를 쓰고, 못 읽으면 합계를 내지 않는다
  const summary = panels.some(({ window }) => window.truncated)
    ? await getEstimationSummary(projectId).catch(() => null)
    : null;
  // 읽는 사이 패널을 옮긴 이슈가 두 패널에 걸치지 않게 한 번만 넣는다
  const byId = new Map(panels.flatMap(({ window }) => window.items).map((issue) => [issue.id, issue]));
  const issues = [...byId.values()];
  return {
    sprints,
    statuses,
    issues,
    hidden,
    estimates: Object.fromEntries((summary?.groups ?? []).map((group) => [group.sprintId ?? BACKLOG_PANEL, group])),
    labels: [...new Set([...labels, ...issues.flatMap((issue) => issue.labels)])].sort(),
  };
}

/**
 * 백로그 구역의 다음 쪽만 읽는다("더 보기"). 이미 받은 이슈 수를 자리로 쓰므로, 그 사이 순서나 건수가 바뀌었으면
 * 이어 붙인 목록에 빠진 이슈가 생긴다 — 마지막 행이 제자리에 있고 건수가 그대로인지 함께 확인한다.
 *
 * @returns 이어 붙일 이슈. null이면 그 사이 바뀌었으니 처음부터 다시 읽어야 한다
 */
export async function loadNextBacklogPage(projectId: string, loadedIds: string[], total: number): Promise<Issue[] | null> {
  const loaded = loadedIds.length;
  if (loaded === 0) return null;
  const criteria = panelCriteria(projectId, BACKLOG_PANEL);
  const page = Math.floor(loaded / BACKLOG_PAGE_SIZE);
  const [next, last] = await Promise.all([
    findIssues(criteria, { page, size: BACKLOG_PAGE_SIZE }, RANK_SORT),
    findIssues(criteria, { page: loaded - 1, size: 1 }, RANK_SORT),
  ]);
  if (next.total !== total || last.total !== total || last.items[0]?.id !== loadedIds[loaded - 1]) return null;
  const have = new Set(loadedIds);
  const added = next.items.filter((issue) => !have.has(issue.id));
  return added.length === Math.min(total, (page + 1) * BACKLOG_PAGE_SIZE) - loaded ? added : null;
}

/** 새 자리 확인 때 더 읽는 여유 — 그 사이 몇 건이 끼어들어도 기준 행을 놓치지 않게 */
const NEXT_ROW_MARGIN = 20;

/**
 * 덜 받은 패널의 "보이는 맨 끝"에 놓았을 때 바로 뒤에 있는 이슈 id. 보이는 끝은 패널의 끝이 아니므로
 * 자리를 주지 않으면(beforeId 생략) 안 보이는 이슈들 뒤로 밀려난다.
 *
 * @returns 뒤에 아무것도 없으면 undefined(진짜 맨 끝)
 * @throws 기준 행이 그 사이 다른 곳으로 갔다 — 엉뚱한 자리에 놓지 않고 실패로 알린다
 */
export async function nextHiddenIssueId(
  projectId: string,
  panelKey: string,
  loadedIds: string[],
  movingId: string,
): Promise<string | undefined> {
  const anchor = loadedIds.filter((id) => id !== movingId).at(-1);
  if (!anchor) return undefined;
  const { items } = await listIssueWindow(
    panelCriteria(projectId, panelKey),
    loadedIds.length + NEXT_ROW_MARGIN,
    RANK_SORT,
  );
  const rows = items.filter((issue) => issue.id !== movingId);
  const index = rows.findIndex((issue) => issue.id === anchor);
  if (index === -1) throw new Error("그 사이 목록 순서가 바뀌었습니다. 다시 옮겨 주세요.");
  return rows[index + 1]?.id;
}
