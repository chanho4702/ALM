import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  __resetForTest,
  createBoard,
  createIssue,
  findIssues,
  aggregateIssues,
  listBoardIssueWindow,
  listIssuesByIds,
  listIssueWindow,
  rankIssue,
  updateIssue,
} from "./jiraStore";
import { RANK_SORT } from "./issueSearch";

/** 목업이 서버 계약(ALM-2)과 같은 뜻인지 — 스프린트 없음·보드 순서·상한·칸반 14일 */
beforeEach(() => {
  localStorage.clear();
  __resetForTest();
});
afterEach(() => vi.useRealTimers());

const backlog = { projectIds: ["p1"], noSprint: true, triage: false };

describe("백로그 조건 — noSprint·rank", () => {
  it("noSprint는 스프린트 없는 이슈만, 집계도 같은 조건을 쓴다", async () => {
    const page = await findIssues(backlog, { page: 0, size: 200 }, RANK_SORT);
    expect(page.items.length).toBeGreaterThan(0);
    expect(page.items.every((issue) => issue.sprintId === null)).toBe(true);
    const counts = await aggregateIssues(backlog, "status");
    expect(counts.buckets.reduce((sum, bucket) => sum + bucket.count, 0)).toBe(page.total);
  });

  it("rank 정렬은 드래그로 바꾼 순서를 따른다", async () => {
    const a = await createIssue({ projectId: "p1", title: "먼저 만든 것" });
    const b = await createIssue({ projectId: "p1", title: "나중에 만든 것" });
    const ids = async () => (await findIssues(backlog, { page: 0, size: 200 }, RANK_SORT)).items.map((i) => i.id);
    expect((await ids()).slice(-2)).toEqual([a.id, b.id]);
    await rankIssue(b.id, { sprintId: null, beforeId: a.id });
    expect((await ids()).slice(-2)).toEqual([b.id, a.id]);
  });

  it("상한을 넘으면 앞에서부터 자르고 전체 건수를 준다", async () => {
    for (let n = 0; n < 5; n++) await createIssue({ projectId: "p1", title: `채우기 ${n}` });
    const all = await listIssueWindow(backlog, 100, RANK_SORT);
    const cut = await listIssueWindow(backlog, 3, RANK_SORT);
    expect(all.truncated).toBe(false);
    expect(cut).toMatchObject({ total: all.total, truncated: true });
    expect(cut.items.map((i) => i.id)).toEqual(all.items.slice(0, 3).map((i) => i.id));
  });

  it("id 조회는 없는 이슈를 뺀다", async () => {
    expect((await listIssuesByIds(["i1", "없는-id"])).map((i) => i.key)).toEqual(["ALM-1"]);
  });
});

describe("칸반 보드 — 완료된 지 14일 넘은 이슈", () => {
  it("14일이 지나면 카드와 전체 건수에서 빠지고, 안 끝난 이슈는 그대로다", async () => {
    const board = await createBoard({ projectId: "p1", name: "칸반 전체", type: "kanban" });
    const done = await createIssue({ projectId: "p1", title: "끝낼 것" });
    const open = await createIssue({ projectId: "p1", title: "열어 둘 것" });
    await updateIssue(done.id, { status: "done" }, done.version);
    const before = await listBoardIssueWindow(board.id);
    expect(before.items.map((i) => i.id)).toEqual(expect.arrayContaining([done.id, open.id]));
    expect(before.total).toBe(before.items.length);

    vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + 15 * 24 * 60 * 60 * 1000 });
    const after = await listBoardIssueWindow(board.id);
    expect(after.items.map((i) => i.id)).toContain(open.id);
    expect(after.items.map((i) => i.id)).not.toContain(done.id);
    expect(after.total).toBe(after.items.length);
  });
});
