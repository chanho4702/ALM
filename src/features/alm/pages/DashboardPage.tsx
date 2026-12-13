import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "react-router";
import { Card, EmptyState, Lozenge, ProgressBar } from "@chanho/react";
import type { Issue, Sprint, StatusKind, User, WorkflowStatus } from "../store/types";
import {
  aggregateIssues,
  findIssues,
  getEstimationSummary,
  listIssueWindow,
  listProjectStatuses,
  listSprints,
  listUsers,
} from "../store/jiraStore";
import { RANK_SORT, SPRINT_LOAD_LIMIT } from "../store/issueSearch";
import {
  KIND_LABELS,
  estimateSummary,
  formatPlannedRange,
} from "../components/labels";
import {
  assigneeLead,
  DistributionList,
  IssueMiniList,
  type IssueMiniRow,
} from "../components/DashboardCards";
import { useIssueModal } from "../components/useIssueModal";
import { relTime } from "../components/time";
import {
  DUE_WINDOW_DAYS,
  assigneeDistribution,
  dueRows,
  kindCounts,
  progressOf,
  remainingDays,
  shiftDay,
  statusDistribution,
  toCounts,
  todayKey,
  workProgress,
  type IssueCounts,
} from "./dashboardMetrics";
import { GadgetsSkeleton } from "../components/Skeletons";

/** 상태 카운트 타일 — 색 액센트는 상태 언어(neutral/info/success)를 따른다 */
const STAT_TILES: { key: string; label: string; kind: StatusKind | null; tone: string }[] = [
  { key: "total", label: "전체 이슈", kind: null, tone: "brand" },
  { key: "todo", label: KIND_LABELS.new, kind: "new", tone: "neutral" },
  { key: "inprogress", label: KIND_LABELS.active, kind: "active", tone: "info" },
  { key: "done", label: KIND_LABELS.complete, kind: "complete", tone: "success" },
];

/** 요약 카드 목록에 보이는 이슈 수 */
const LIST_SIZE = 5;

interface SprintFigures {
  total: number;
  done: number;
  hours: number;
  /** 예상 시간이 빈 이슈 수. null이면 모른다 — 상한을 넘은 스프린트는 서버 합계를 쓰는데 이 값이 없다 */
  missingHours: number | null;
}

/** 요약 화면 한 번 읽기 — 건수는 서버가 세고, 이슈 본문은 목록에 보일 몇 건만 받는다(ALM-2) */
interface Summary {
  total: number;
  byStatus: IssueCounts;
  byAssignee: IssueCounts;
  /** 마감이 지났거나 임박한 이슈 — 앞의 몇 건과 전체 건수 */
  risky: Issue[];
  riskyTotal: number;
  overdueTotal: number;
  recent: Issue[];
  users: User[];
  statuses: WorkflowStatus[];
  activeSprint: Sprint | null;
  figures: SprintFigures | null;
}

/** 활성 스프린트의 진행·예상 — 예상 미입력 건수까지 세려면 이슈가 필요하다. 상한을 넘으면 서버 합계를 쓴다 */
async function loadSprintFigures(
  projectId: string,
  sprintId: string,
  statuses: WorkflowStatus[],
): Promise<SprintFigures | null> {
  const window = await listIssueWindow({ projectIds: [projectId], sprintId, triage: false }, SPRINT_LOAD_LIMIT, RANK_SORT);
  if (window.truncated) {
    const group = (await getEstimationSummary(projectId)).groups.find((g) => g.sprintId === sprintId);
    return group
      ? { total: group.issueCount, done: group.completedCount, hours: group.estimateHours, missingHours: null }
      : null;
  }
  const progress = workProgress(window.items, statuses);
  const estimate = estimateSummary(window.items);
  return { total: progress.total, done: progress.done, hours: estimate.totalHours, missingHours: estimate.missing };
}

async function loadSummary(projectId: string, today: string): Promise<Summary> {
  const project = { projectIds: [projectId], triage: false };
  const statusesRead = listProjectStatuses(projectId);
  const sprintRead = Promise.all([listSprints(projectId), statusesRead]).then(async ([sprints, statuses]) => {
    const active = sprints.find((sprint) => sprint.state === "active") ?? null;
    return { active, figures: active ? await loadSprintFigures(projectId, active.id, statuses) : null };
  });
  const dueAsc = { field: "due", dir: "asc" } as const;
  const [byStatus, byAssignee, risky, overdue, recent, users, statuses, sprint] = await Promise.all([
    aggregateIssues(project, "status"),
    aggregateIssues(project, "assignee"),
    findIssues({ ...project, openOnly: true, dueTo: shiftDay(today, DUE_WINDOW_DAYS) }, { page: 0, size: LIST_SIZE }, dueAsc),
    findIssues({ ...project, openOnly: true, dueTo: shiftDay(today, -1) }, { page: 0, size: 1 }, dueAsc),
    findIssues(project, { page: 0, size: LIST_SIZE }, { field: "updated", dir: "desc" }),
    listUsers(),
    statusesRead,
    sprintRead,
  ]);
  return {
    total: byStatus.total,
    byStatus: toCounts(byStatus.buckets),
    byAssignee: toCounts(byAssignee.buckets),
    risky: risky.items,
    riskyTotal: risky.total,
    overdueTotal: overdue.total,
    recent: recent.items,
    users,
    statuses,
    activeSprint: sprint.active,
    figures: sprint.figures,
  };
}

function dueLabel(daysLeft: number): string {
  if (daysLeft < 0) return `${-daysLeft}일 지남`;
  if (daysLeft === 0) return "오늘 마감";
  return `${daysLeft}일 남음`;
}

/**
 * 프로젝트 요약 — "지금 이 프로젝트가 어떤 상태인가"를 첫 화면에서 답한다.
 * 설계: docs/superpowers/specs/2026-08-28-project-summary-dashboard-design.md
 */
export function DashboardPage() {
  const { projectId } = useParams();
  const [summary, setSummary] = useState<Summary | null>(null); // null = 로딩 중
  const [loadError, setLoadError] = useState<string | null>(null);

  // 프로젝트를 바꾸는 중에 먼저 시작한 조회가 늦게 끝나면 이전 프로젝트 데이터로 화면을 덮는다.
  // 세대 번호로 마지막 요청만 반영한다(모달 저장 후 재조회도 같은 경로를 쓴다).
  const generation = useRef(0);
  const reload = useCallback(async () => {
    if (!projectId) return;
    const mine = ++generation.current;
    try {
      const next = await loadSummary(projectId, todayKey());
      if (mine !== generation.current) return;
      setSummary(next);
      setLoadError(null);
    } catch (error) {
      // 건수 하나라도 못 읽으면 0이나 빈 목록으로 보이지 않게 화면 전체를 오류로 낸다
      if (mine === generation.current) {
        setLoadError(error instanceof Error ? error.message : "잠시 후 다시 시도해 주세요.");
      }
    }
  }, [projectId]);

  useEffect(() => {
    setLoadError(null);
    setSummary(null); // 프로젝트가 바뀌면 이전 데이터를 보여주지 않고 로딩으로 되돌린다
    void reload();
  }, [reload]);

  const { openIssue, issueModal } = useIssueModal(reload);

  const today = todayKey();
  /** 담당자 행의 프로필 사진 조회용 — UserAvatar가 avatarUrl을 읽는다 */
  const usersById = useMemo(
    () => Object.fromEntries((summary?.users ?? []).map((u) => [u.id, u])),
    [summary],
  );

  if (loadError !== null) {
    return (
      <div role="alert">
        <EmptyState
          title="요약을 불러오지 못했습니다"
          description={loadError}
          primaryAction={{
            label: "다시 시도",
            onClick: () => {
              setLoadError(null);
              setSummary(null);
              void reload();
            },
          }}
        />
      </div>
    );
  }

  if (summary === null) {
    return (
      <GadgetsSkeleton label="대시보드 불러오는 중" />
    );
  }

  const { total, statuses, users, activeSprint, figures } = summary;
  if (total === 0) {
    return (
      <EmptyState
        title="아직 이슈가 없습니다"
        description="백로그에서 첫 이슈를 만들면 현황이 여기에 나타납니다."
      />
    );
  }

  const counts = kindCounts(summary.byStatus, statuses);
  const progress = progressOf(total, counts.complete);
  const risky = dueRows(summary.risky, statuses, today);
  const overdueCount = summary.overdueTotal;
  const soonCount = summary.riskyTotal - overdueCount;
  const sprintProgress = progressOf(figures?.total ?? 0, figures?.done ?? 0);
  const sprintDaysLeft = activeSprint ? remainingDays(activeSprint.plannedEnd, today) : null;

  return (
    <>
      <div className="dashboard">
        <div className="dashboard-stats">
          {STAT_TILES.map((tile) => (
            <Card key={tile.key} padding="md" className={`stat-tile stat-tile-${tile.tone}`}>
              <span className="stat-tile-label">{tile.label}</span>
              <span className="stat-tile-value" data-testid={`stat-${tile.key}`}>
                {tile.kind ? counts[tile.kind] : total}
              </span>
              <span className="stat-tile-sub">
                {tile.kind
                  ? `전체의 ${Math.round((counts[tile.kind] / total) * 100)}%`
                  : "프로젝트 누적"}
              </span>
            </Card>
          ))}
        </div>

        <div className="dashboard-grid">
          <Card padding="md" title="활성 스프린트" role="region" aria-label="활성 스프린트">
            {activeSprint ? (
              <div className="dash-sprint">
                <p className="dash-sprint-name">{activeSprint.name}</p>
                {activeSprint.goal ? (
                  <p className="dash-sprint-goal">{activeSprint.goal}</p>
                ) : (
                  <p className="dash-empty">목표가 아직 없습니다. 백로그에서 계획을 적어보세요.</p>
                )}
                <p className="dash-sprint-meta">
                  {formatPlannedRange(activeSprint.plannedStart, activeSprint.plannedEnd) || "기간 미설정"}
                  {sprintDaysLeft === null
                    ? ""
                    : sprintDaysLeft < 0
                      ? ` · 종료 예정일 ${-sprintDaysLeft}일 지남`
                      : ` · ${sprintDaysLeft}일 남음`}
                </p>
                <p className="dash-sprint-progress">
                  {`${sprintProgress.total}개 중 ${sprintProgress.done}개 완료`}
                </p>
                <ProgressBar
                  label="활성 스프린트 완료율"
                  value={sprintProgress.percent}
                  variant="success"
                />
                <p className="dash-sprint-meta">
                  예상 {figures?.hours ?? 0}h
                  {figures?.missingHours ? ` · 미입력 ${figures.missingHours}건` : ""}
                </p>
              </div>
            ) : (
              <p className="dash-empty">
                진행 중인 스프린트가 없습니다. 백로그에서 스프린트를 시작하세요.
              </p>
            )}
          </Card>

          <Card padding="md" title="완료 진행" role="region" aria-label="완료 진행">
            <div className="dash-progress">
              <span className="dash-progress-value">{progress.percent}%</span>
              <span className="dash-progress-sub">{`${progress.done} / ${progress.total} 완료`}</span>
              <ProgressBar label="프로젝트 완료율" value={progress.percent} variant="success" />
              <div className="dash-progress-flags">
                <Lozenge appearance={soonCount > 0 ? "warning" : "neutral"}>
                  {`마감 임박 ${soonCount}건`}
                </Lozenge>
                <Lozenge appearance={overdueCount > 0 ? "danger" : "neutral"}>
                  {`지연 ${overdueCount}건`}
                </Lozenge>
              </div>
            </div>
          </Card>

          <Card padding="md" title="상태별 분포" role="region" aria-label="상태별 분포">
            <DistributionList
              rows={statusDistribution(summary.byStatus, statuses)}
              testId="status-stats"
              emptyText="워크플로 상태가 없습니다."
            />
          </Card>

          <Card padding="md" title="담당자별 작업량" role="region" aria-label="담당자별 작업량">
            <DistributionList
              rows={assigneeDistribution(summary.byAssignee, users)}
              testId="assignee-stats"
              emptyText="배정된 이슈가 없습니다."
              lead={assigneeLead(usersById)}
            />
          </Card>

          <Card padding="md" title="마감 임박·지연" role="region" aria-label="마감 임박·지연">
            <IssueMiniList
              rows={risky.map<IssueMiniRow>((row) => ({
                issue: row.issue,
                meta: (
                  <Lozenge appearance={row.overdue ? "danger" : "warning"}>
                    {dueLabel(row.daysLeft)}
                  </Lozenge>
                ),
              }))}
              statuses={statuses}
              emptyText="마감이 임박한 이슈가 없습니다."
              onOpen={openIssue}
            />
          </Card>

          <Card padding="md" title="최근 업데이트" role="region" aria-label="최근 업데이트">
            <IssueMiniList
              rows={summary.recent.map<IssueMiniRow>((issue) => ({
                issue,
                meta: relTime(issue.updatedAt),
              }))}
              statuses={statuses}
              emptyText="최근 변경이 없습니다."
              onOpen={openIssue}
            />
          </Card>
        </div>
      </div>
      {issueModal}
    </>
  );
}
