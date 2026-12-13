import { useCallback, useEffect, useRef, useState } from "react";
import type { Issue, IssueTypeDef, WorkflowStatus } from "../store/types";
import {
  aggregateIssues,
  findIssues,
  getIssueByKey,
  listIssueAncestors,
  listIssuesByIds,
  listIssueTypes,
  listProjectStatuses,
} from "../store/jiraStore";
import { settleWithConcurrency } from "../store/concurrency";
import { MAX_SEARCH_PAGE_SIZE } from "../store/issueSearch";
import { statusKind, typeLevel } from "../components/labels";
import type { EpicDigest } from "./officeModel";

/** 목표 재조회 주기(P3e §3.4) — 목표는 자주 안 바뀐다. 사무실 10초 폴링과 분리 */
export const GOALS_POLL_MS = 60_000;

/** 큰 프로젝트에서 진행을 세어 보일 목표 수 — 하나마다 집계 요청이 하나 나간다 */
export const GOAL_DIGEST_LIMIT = 20;

/** 프로젝트 이슈가 한 쪽(200건)에 다 들어오면 전부로 정확히 세고, 넘으면 서버 집계로 만든 요약을 쓴다 */
type GoalSource = { issues: Issue[]; digest: null } | { issues: null; digest: EpicDigest };

/** 상위 이슈를 거슬러 오르는 단계 수 */
const PARENT_DEPTH = 5;

/**
 * 에픽이 하나도 없는 큰 프로젝트의 목표 — 작은 프로젝트와 같은 뜻(하위가 있는 최상위 이슈)이되, 서버가 그 조건으로 찾아 주지
 * 못하므로 최근에 바뀐 이슈의 상위를 따라 올라가 찾는다. 읽는 수는 단계마다 20건까지다.
 */
async function parentGoals(recent: Issue[], isOpen: (issue: Issue) => boolean): Promise<Issue[]> {
  const known = new Map(recent.map((issue) => [issue.id, issue]));
  const asked = new Set<string>();
  for (let depth = 0; depth < PARENT_DEPTH; depth += 1) {
    const missing = [...new Set([...known.values()].flatMap((issue) => issue.parentId ?? []))]
      .filter((id) => !known.has(id) && !asked.has(id))
      .slice(0, GOAL_DIGEST_LIMIT);
    if (missing.length === 0) break;
    for (const id of missing) asked.add(id);
    for (const issue of await listIssuesByIds(missing)) known.set(issue.id, issue);
  }
  const parents = new Set([...known.values()].map((issue) => issue.parentId));
  return [...known.values()].filter((issue) => issue.parentId === null && parents.has(issue.id) && isOpen(issue));
}

async function loadSource(
  projectId: string,
  statuses: WorkflowStatus[],
  types: IssueTypeDef[],
  workingKeys: string[],
): Promise<GoalSource> {
  const project = { projectIds: [projectId], triage: false };
  const newest = { field: "updated", dir: "desc" } as const;
  const probe = await findIssues(project, { page: 0, size: MAX_SEARCH_PAGE_SIZE }, newest);
  if (probe.total <= probe.items.length) return { issues: probe.items, digest: null };

  const epicTypes = types.filter((type) => typeLevel(types, type.id) === "epic").map((type) => type.id);
  const epicCriteria = { ...project, types: epicTypes.length > 0 ? epicTypes : ["epic"], openOnly: true };
  const activeStatuses = statuses.filter((s) => statusKind(statuses, s.id) === "active").map((s) => s.id);
  const page = { page: 0, size: GOAL_DIGEST_LIMIT };
  const [active, open, chainResults] = await Promise.all([
    activeStatuses.length > 0 ? findIssues({ ...epicCriteria, statuses: activeStatuses }, page, newest) : null,
    findIssues(epicCriteria, page, newest),
    // AI가 맡은 이슈가 어느 목표 아래인지 — 부모를 따라 올라간다(동시에 일하는 AI 수만큼)
    settleWithConcurrency(workingKeys, async (key): Promise<[string, Issue[]]> => {
      const issue = await getIssueByKey(key);
      return [key, issue ? [issue, ...(await listIssueAncestors(issue.id, issue.parentId))] : []];
    }),
  ]);
  const chains = chainResults.flatMap((result) => (result.status === "fulfilled" ? [result.value] : []));
  const isOpen = (issue: Issue) =>
    issue.projectId === projectId && !issue.triageState && statusKind(statuses, issue.status) !== "complete";
  const isOpenEpic = (issue: Issue) => isOpen(issue) && epicCriteria.types.includes(issue.type);
  const worked = chains.flatMap(([, chain]) => chain);
  // 끝나지 않은 에픽이 없을 때만 — 다 끝난 것인지, 에픽을 안 쓰는 프로젝트인지 가른다
  const noEpics =
    open.total === 0 && (await findIssues({ ...epicCriteria, openOnly: undefined }, { page: 0, size: 1 }, newest)).total === 0;
  const goals = noEpics
    ? await parentGoals([...worked, ...probe.items], isOpen)
    : [...worked.filter(isOpenEpic), ...(active?.items ?? []), ...open.items];
  // AI가 붙은 목표 → 진행 중 → 나머지 순으로 상한까지
  const byId = new Map<string, Issue>();
  for (const issue of goals) {
    if (byId.size < GOAL_DIGEST_LIMIT && !byId.has(issue.id)) byId.set(issue.id, issue);
  }
  const counted = await settleWithConcurrency([...byId.values()], async (issue) => {
    const children = await aggregateIssues({ ...project, parentId: issue.id }, "status");
    const done = children.buckets
      .filter((bucket) => statusKind(statuses, bucket.key) === "complete")
      .reduce((sum, bucket) => sum + bucket.count, 0);
    return { issue, done, total: children.total };
  });
  const epics = counted.map((result) => {
    if (result.status === "rejected") throw result.reason; // 못 센 목표를 "하위 이슈 없음"으로 보이지 않는다
    return result.value;
  });
  return {
    issues: null,
    digest: {
      source: noEpics ? "parent" : "epic",
      epics,
      openTotal: noEpics ? null : open.total,
      chains: Object.fromEntries(chains.map(([key, chain]) => [key, chain.map((issue) => issue.id)])),
    },
  };
}

export interface EpicGoalsData {
  status: "idle" | "loading" | "ready" | "error";
  /** 프로젝트 이슈 전부. 큰 프로젝트면 비어 있고 `digest`를 쓴다 */
  issues: Issue[];
  digest: EpicDigest | null;
  statuses: WorkflowStatus[];
  types: IssueTypeDef[];
  /** 한 번이라도 불러왔는가 — 게시판 버튼 접근 이름의 "진행 중 목표 n개"는 그 뒤에만 붙는다 */
  loaded: boolean;
  retry: () => void;
}

const NO_ISSUES: Issue[] = [];
const EMPTY_SOURCE: GoalSource = { issues: NO_ISSUES, digest: null };

/**
 * 게시판 "지금 만드는 것"의 원자료 — 게시판 패널을 열 때 1회, 열려 있는 동안 60초마다 다시 부른다.
 * 탭이 숨으면 멈추고 다시 보이면 즉시 1회. 닫아도 마지막 값은 남긴다(접근 이름의 목표 수).
 */
export function useEpicGoals(projectId: string, open: boolean, workingKeys: string[]): EpicGoalsData {
  const [status, setStatus] = useState<EpicGoalsData["status"]>("idle");
  const [source, setSource] = useState<GoalSource>(EMPTY_SOURCE);
  // 사무실 폴링(10초)마다 새 배열이 온다 — 의존성에 넣지 않고 다음 조회 때 최신 값을 읽는다
  const workingRef = useRef(workingKeys);
  workingRef.current = workingKeys;
  const [statuses, setStatuses] = useState<WorkflowStatus[]>([]);
  const [types, setTypes] = useState<IssueTypeDef[]>([]);
  const [loaded, setLoaded] = useState(false);
  const generation = useRef(0);

  const load = useCallback(async () => {
    const mine = ++generation.current;
    setStatus((prev) => (prev === "ready" ? prev : "loading"));
    try {
      const [statusList, typeList] = await Promise.all([listProjectStatuses(projectId), listIssueTypes()]);
      const next = await loadSource(projectId, statusList, typeList, [...new Set(workingRef.current)]);
      if (mine !== generation.current) return;
      setSource(next);
      setStatuses(statusList);
      setTypes(typeList);
      setLoaded(true);
      setStatus("ready");
    } catch {
      if (mine !== generation.current) return;
      setStatus("error");
    }
  }, [projectId]);

  useEffect(() => {
    if (!open) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let cancelled = false;
    const clear = () => {
      if (timer !== null) clearTimeout(timer);
      timer = null;
    };
    const tick = async () => {
      clear();
      await load();
      if (!cancelled && !document.hidden) timer = setTimeout(() => void tick(), GOALS_POLL_MS);
    };
    void tick();
    const onVisibility = () => {
      if (document.hidden) clear();
      else void tick();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      cancelled = true;
      generation.current += 1;
      clear();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [open, load]);

  const retry = useCallback(() => {
    setStatus("loading");
    void load();
  }, [load]);

  return { status, issues: source.issues ?? NO_ISSUES, digest: source.digest, statuses, types, loaded, retry };
}
