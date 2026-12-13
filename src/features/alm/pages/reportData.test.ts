import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as store from "../store/jiraStore";
import {
  __resetForTest,
  createIssue,
  getIssueByKey,
  listIssues,
  listProjectChangeWindow,
  listProjectStatuses,
  listSprints,
  updateIssue,
} from "../store/jiraStore";
import { LEFT_ISSUE_LIMIT, loadProjectScope, loadSprintScope } from "./reportData";
import { burndownSeries, sprintReport } from "./reportMetrics";
import { burnupSeries, controlChart } from "./reportMetricsExt";
import { shiftDay, todayKey } from "./dashboardMetrics";

beforeEach(() => {
  localStorage.clear();
  __resetForTest();
});
afterEach(() => vi.restoreAllMocks());

const activeSprint = async () => (await listSprints("p1")).find((s) => s.state === "active")!;

describe("loadSprintScope — 스프린트 리포트 원자료", () => {
  it("나간 이슈까지 찾아 읽어, 전량을 읽어 계산한 번다운·번업·리포트와 같다", async () => {
    const sprint = await activeSprint();
    await createIssue({ projectId: "p1", title: "스프린트와 무관한 이슈" });
    const added = await createIssue({ projectId: "p1", title: "중간에 넣은 이슈", sprintId: sprint.id, estimateHours: 3 });
    const leaving = (await getIssueByKey("ALM-2"))!;
    await updateIssue(leaving.id, { sprintId: null }, leaving.version);
    await updateIssue(added.id, { status: "done" }, added.version);

    const today = todayKey();
    const scope = await loadSprintScope("p1", sprint, today);
    expect(scope.notice).toBeNull();
    expect(scope.issues.map((i) => i.key)).toContain("ALM-2"); // 지금은 백로그에 있다
    expect(scope.issues.map((i) => i.title)).not.toContain("스프린트와 무관한 이슈");

    const statuses = await listProjectStatuses("p1");
    const full = { issues: await listIssues("p1"), changes: (await listProjectChangeWindow("p1")).items };
    const common = { sprint, statuses, unit: "count" as const, today };
    expect(burndownSeries({ ...common, ...scope })).toEqual(burndownSeries({ ...common, ...full }));
    expect(burnupSeries({ ...common, ...scope })).toEqual(burnupSeries({ ...common, ...full }));
    const report = { sprint, statuses, sprints: await listSprints("p1"), now: new Date().toISOString() };
    const keys = (r: ReturnType<typeof sprintReport>) => ({
      completed: r.completed.map((i) => i.key).sort(),
      notCompleted: r.notCompleted.map((row) => row.issue.key).sort(),
      added: r.added.map((i) => i.key).sort(),
      removed: r.removed.map((i) => i.key).sort(),
    });
    const partial = keys(sprintReport({ ...report, issues: scope.issues, changes: scope.changes }));
    expect(partial).toEqual(keys(sprintReport({ ...report, ...full })));
    expect(partial.removed).toContain("ALM-2");
  });

  it("나간 이슈가 상한보다 많으면 일부만 반영했다고 알린다", async () => {
    const sprint = await activeSprint();
    vi.spyOn(store, "listProjectChangeWindow").mockResolvedValue({
      truncated: false,
      items: Array.from({ length: LEFT_ISSUE_LIMIT + 30 }, (_, n) => ({
        id: `c${n}`, projectId: "p1", issueId: `left-${n}`, field: "sprint" as const, fromValue: sprint.id, toValue: null,
        sprintId: null, actorId: "u1", at: new Date().toISOString(),
      })),
    });
    const byIds = vi.spyOn(store, "listIssuesByIds");
    const scope = await loadSprintScope("p1", sprint, todayKey());
    expect(byIds.mock.calls[0][0]).toHaveLength(LEFT_ISSUE_LIMIT);
    expect(scope.notice).toMatch(/나간 이슈 230개 중 200개만 반영했습니다/);
  });

  it("스프린트 자체가 상한을 넘으면 전체 중 몇 개인지 알린다", async () => {
    const sprint = await activeSprint();
    const original = store.listIssueWindow;
    vi.spyOn(store, "listIssueWindow").mockImplementation((criteria, _limit, sort) => original(criteria, 2, sort));
    expect((await loadSprintScope("p1", sprint, todayKey())).notice).toMatch(/전체 5개 중 2개만 계산했습니다/);
  });
});

describe("loadProjectScope — 프로젝트 리포트 원자료", () => {
  it("컨트롤 차트는 끝난 이슈만, 누적 흐름도는 모든 이슈를 읽는다", async () => {
    const statuses = await listProjectStatuses("p1");
    const control = await loadProjectScope("p1", "control", statuses, todayKey());
    const flow = await loadProjectScope("p1", "cfd", statuses, todayKey());
    expect(control.issues.map((i) => i.status)).toEqual(["done"]);
    expect(flow.issues).toHaveLength((await listIssues("p1")).length);
    expect(flow.notice).toBeNull();
  });
});

describe("컨트롤 차트 이력 — 표시 기간 전에 시작한 이슈", () => {
  const DAY = 24 * 60 * 60 * 1000;
  const ago = (days: number) => new Date(Date.now() - days * DAY).toISOString();
  const move = (fromValue: string, toValue: string, at: string) => ({
    id: at, projectId: "p1", issueId: "old", field: "status" as const, fromValue, toValue, sprintId: null, actorId: "u1", at,
  });
  const setup = async (earlier: Awaited<ReturnType<typeof listProjectChangeWindow>>) => {
    const old = { ...(await getIssueByKey("ALM-1"))!, id: "old", key: "ALM-900", status: "done", createdAt: ago(180) };
    vi.spyOn(store, "listIssueWindow").mockResolvedValue({ items: [old], total: 1, truncated: false });
    const changes = vi.spyOn(store, "listProjectChangeWindow").mockImplementation(async (_project, filter) =>
      filter?.until ? earlier : { items: [move("inprogress", "done", ago(1))], truncated: false },
    );
    const statuses = await listProjectStatuses("p1");
    const from = shiftDay(todayKey(), -30);
    const scope = await loadProjectScope("p1", "control", statuses, from);
    return { changes, old, chart: controlChart({ ...scope, statuses, from, to: todayKey() }) };
  };

  it("만든 때까지 거슬러 읽어, 만든 날이 아니라 진행을 시작한 날부터 잰다", async () => {
    const { changes, old, chart } = await setup({ items: [move("todo", "inprogress", ago(42))], truncated: false });
    expect(changes.mock.calls[1][1]).toMatchObject({ field: "status", since: old.createdAt });
    expect(chart.points.map((p) => [p.key, p.cycleDays])).toEqual([["ALM-900", 41]]);
    expect(chart.unknownCount).toBe(0);
  });

  it("거슬러 읽은 이력이 상한에 잘려 만든 때까지 못 닿으면 추측하지 않고 모른다고 센다", async () => {
    const { chart } = await setup({ items: [move("todo", "inprogress", ago(42))], truncated: true });
    expect(chart).toMatchObject({ points: [], averageDays: null, unknownCount: 1 });
  });

  it("기간 안에 만든 이슈만 끝났으면 한 번만 읽는다", async () => {
    const changes = vi.spyOn(store, "listProjectChangeWindow");
    await loadProjectScope("p1", "control", await listProjectStatuses("p1"), "2000-01-01");
    expect(changes).toHaveBeenCalledTimes(1);
  });
});
