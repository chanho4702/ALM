/**
 * 서버 이슈 검색·집계 계약(`GET /api/alm/issues/search`·`/aggregate`, `/projects/{id}/labels`)의 프론트 모델.
 * REST 어댑터(`jiraApi.ts`)와 목업(`jiraMock.ts`)이 같은 의미로 구현한다 — 화면은 `jiraStore` 파사드만 쓴다.
 */
import { type Gate, settleWithConcurrency } from "./concurrency";
import type { IssueQuery } from "./searchQuery";
import type { Issue, IssueLink } from "./types";

/** 서버가 아는 정렬 기준. `rank`는 보드·백로그에 보이는 순서다(오름차순으로 쓴다). 담당자 정렬은 없다(이름이 org-service에 있다) — 화면이 정렬 선택지로 내지 않는다 */
export type IssueSortField = "rank" | "updated" | "created" | "due" | "priority" | "key" | "title" | "status" | "type";

export interface IssueSort {
  field: IssueSortField;
  dir: "asc" | "desc";
}

/**
 * 검색 조건. 배열은 비면 "조건 없음", 값끼리 OR, 필드끼리 AND.
 * - `statuses`는 **상태 id**, `statusCategories`는 **상태 분류 id**(커스텀 상태도 소속 분류로 걸린다) — 둘은 OR로 합친다.
 * - `openOnly`는 완료(kind=complete) 분류 상태를 뺀다.
 * - 날짜는 YYYY-MM-DD: `dueBefore`는 배타, `dueFrom`/`dueTo`는 포함. 마감일 없는 이슈는 날짜 조건에 걸리지 않는다.
 * - `updatedSince`는 ISO-8601 시각(포함).
 */
export interface IssueSearchCriteria {
  projectIds?: string[];
  text?: string;
  statuses?: string[];
  statusCategories?: string[];
  openOnly?: boolean;
  priorities?: string[];
  types?: string[];
  /** "unassigned" = 미지정 */
  assigneeIds?: string[];
  labels?: string[];
  componentIds?: string[];
  sprintId?: string;
  /** 스프린트가 없는 이슈만 — 백로그 구역 */
  noSprint?: boolean;
  parentId?: string;
  fixVersionId?: string;
  dueBefore?: string;
  dueFrom?: string;
  dueTo?: string;
  updatedSince?: string;
  /**
   * 트리아지 대기열(V35) — true면 대기열만, false면 대기열 제외, 생략하면 둘 다(검색·AQL의 기본).
   * 보드·백로그·스프린트 목록은 false로 묻는다(서버 `triage=false` — total도 그 기준으로 정확하다).
   */
  triage?: boolean;
}

export type IssueAggregateGroup = "status" | "priority" | "assignee" | "type" | "statusCategory";

/** 집계 결과 — 버킷은 실제로 나온 값만, 건수 내림차순·키 오름차순. 표시 순서는 화면이 정한다 */
export interface IssueAggregate {
  total: number;
  buckets: { key: string; count: number }[];
}

/** 서버 검색 한 페이지의 최대 크기 */
export const MAX_SEARCH_PAGE_SIZE = 200;

/** 보드·백로그에 보이는 순서 */
export const RANK_SORT: IssueSort = { field: "rank", dir: "asc" };

/**
 * 한 번에 읽는 이슈 수의 상한(ALM-2). 프로젝트 하나가 5만 건이어도 화면이 읽는 양은 여기서 멈추고,
 * 상한에 걸리면 화면이 "전체 N개 중 M개"라고 알린다 — 조용히 일부만 보여 주지 않는다.
 */
export const ISSUE_LOAD_LIMIT = 5000;
/** 스프린트 하나(백로그 패널·요약 카드) */
export const SPRINT_LOAD_LIMIT = 1000;
/** 타임라인 — 행마다 막대와 표 줄을 그려 다른 화면보다 작다 */
export const TIMELINE_LOAD_LIMIT = 2000;
/** 백로그 구역 "더 보기" 한 번에 늘리는 수 */
export const BACKLOG_PAGE_SIZE = 100;

/** 앞에서부터 상한까지 읽은 목록. `total`은 조건 전체 건수, `truncated`면 상한 뒤에 더 있다 */
export interface IssueWindow {
  items: Issue[];
  total: number;
  truncated: boolean;
}

/**
 * 검색 쪽을 상한까지 모은다 — 첫 쪽으로 전체 건수를 알고 나머지 쪽은 동시에(상한 5) 읽는다.
 * 한 쪽이라도 실패하면 던진다(빠진 채로 돌려주지 않는다). 읽는 사이 순서가 바뀌어 두 쪽에 걸친 이슈는 한 번만 넣는다.
 * 여러 창을 함께 읽는 화면은 `gate`를 나눠 줘 통틀어 동시 요청 수를 묶는다.
 */
export async function collectIssueWindow(
  readPage: (page: number, size: number) => Promise<{ items: Issue[]; total: number }>,
  limit: number,
  gate: Gate = (work) => work(),
): Promise<IssueWindow> {
  const size = Math.min(MAX_SEARCH_PAGE_SIZE, limit);
  const first = await gate(() => readPage(0, size));
  const pageCount = Math.ceil(Math.min(limit, first.total) / size);
  const rest = await settleWithConcurrency(
    Array.from({ length: Math.max(0, pageCount - 1) }, (_, index) => index + 1),
    (page) => gate(() => readPage(page, size)),
  );
  const byId = new Map(first.items.map((issue) => [issue.id, issue]));
  for (const result of rest) {
    if (result.status === "rejected") throw result.reason;
    for (const issue of result.value.items) if (!byId.has(issue.id)) byId.set(issue.id, issue);
  }
  const items = [...byId.values()].slice(0, limit);
  return { items, total: Math.max(first.total, items.length), truncated: first.total > items.length };
}

/** 보드 카드와 상한 전 건수. `total`이 null이면 건수를 모르는 옛 서버다 */
export interface BoardIssueWindow {
  items: Issue[];
  total: number | null;
}

/** 프로젝트 링크 일괄 조회의 서버 상한 — 목업이 같은 수에서 자른다 */
export const PROJECT_LINK_LIMIT = 10_000;

/** 프로젝트에 걸린 이슈 링크(id 순)와 상한 전 건수 */
export interface ProjectLinkWindow {
  items: IssueLink[];
  total: number;
}

/** 스마트/기본 검색 쿼리 → 서버 검색 조건. 쿼리의 `statuses`는 분류 id, `statusIds`는 상태 id다 */
export function queryToCriteria(query: IssueQuery): { criteria: IssueSearchCriteria; sort: IssueSort } {
  return {
    criteria: {
      projectIds: query.projectIds,
      text: query.text.trim() || undefined,
      statusCategories: query.statuses,
      statuses: query.statusIds,
      priorities: query.priorities,
      types: query.types,
      assigneeIds: query.assigneeIds,
      labels: query.labels,
    },
    // 검색 화면의 정렬 선택지는 방향이 정해져 있다 — 우선순위·마감일은 급한 것부터, 날짜는 최신부터
    sort: { field: query.sort, dir: query.sort === "priority" || query.sort === "due" ? "asc" : "desc" },
  };
}

/** 라벨 정렬 — 대소문자 무시, 같으면 원문 순(서버 `/labels`와 같다) */
export function compareLabels(a: string, b: string): number {
  const la = a.toLowerCase();
  const lb = b.toLowerCase();
  if (la !== lb) return la < lb ? -1 : 1;
  return a < b ? -1 : a > b ? 1 : 0;
}
