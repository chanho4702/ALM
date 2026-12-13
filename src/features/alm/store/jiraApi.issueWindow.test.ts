import { afterEach, describe, expect, it, vi } from "vitest";
import * as client from "./apiClient";
import { findIssues, listBoardIssueWindow, listIssuesByIds, listIssueWindow, listProjectLinks } from "./jiraApi";
import { RANK_SORT } from "./issueSearch";

const issue = (id: number) => ({
  id, projectId: 3, key: `ALM-${id}`, title: `이슈 ${id}`, description: "", type: "task", status: "todo", priority: "medium",
  assigneeId: null, reporterId: 1, createdAt: "2026-08-20T00:00:00Z", updatedAt: "2026-08-20T00:00:00Z", version: 1,
  parentId: null, sprintId: null, dueDate: null, estimateHours: null, labels: [], componentIds: [], customValues: {},
});

const reply = (body: unknown, headers: Record<string, string> = {}, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", ...headers } });

afterEach(() => vi.restoreAllMocks());

describe("서버 계약(ALM-2)", () => {
  it("백로그 조건을 noSprint·openOnly·sort=rank로 보낸다", async () => {
    const spy = vi.spyOn(client, "sharedApiFetch").mockResolvedValue(reply({ items: [issue(7)], page: 0, size: 100, total: 1 }));
    await findIssues({ projectIds: ["3"], noSprint: true, openOnly: true, triage: false }, { page: 0, size: 100 }, RANK_SORT);
    const query = new URLSearchParams(String(spy.mock.calls[0][0]).split("?")[1]);
    expect(Object.fromEntries(query)).toMatchObject({
      projectIds: "3", noSprint: "true", openOnly: "true", triage: "false", sort: "rank", dir: "asc", size: "100",
    });
  });

  it("noSprint를 안 주면 파라미터를 보내지 않는다", async () => {
    const spy = vi.spyOn(client, "sharedApiFetch").mockResolvedValue(reply({ items: [], page: 0, size: 100, total: 0 }));
    await findIssues({ projectIds: ["3"] }, { page: 0, size: 100 }, RANK_SORT);
    expect(String(spy.mock.calls[0][0])).not.toContain("noSprint");
  });

  it("창 읽기는 상한까지만 쪽을 요청한다", async () => {
    const spy = vi.spyOn(client, "sharedApiFetch").mockImplementation((path) => {
      const page = Number(new URLSearchParams(String(path).split("?")[1]).get("page"));
      return Promise.resolve(reply({ items: Array.from({ length: 200 }, (_, n) => issue(page * 200 + n + 1)), page, size: 200, total: 50_000 }));
    });
    const window = await listIssueWindow({ projectIds: ["3"] }, 600, RANK_SORT);
    expect(spy).toHaveBeenCalledTimes(3);
    expect(window.items).toHaveLength(600);
    expect(window).toMatchObject({ total: 50_000, truncated: true });
  });

  it("보드는 X-Total-Count를 전체 건수로 읽고, 헤더가 없으면(옛 서버) null이다", async () => {
    const spy = vi.spyOn(client, "sharedApiFetch").mockResolvedValueOnce(reply([issue(1)], { "X-Total-Count": "3120" }));
    expect(await listBoardIssueWindow("11")).toMatchObject({ total: 3120, items: [{ key: "ALM-1" }] });
    spy.mockResolvedValueOnce(reply([issue(1)]));
    expect((await listBoardIssueWindow("11")).total).toBeNull();
  });

  it("프로젝트 링크는 한 번에 읽고 자르기 전 건수를 함께 준다", async () => {
    const spy = vi.spyOn(client, "sharedApiFetch").mockResolvedValue(
      reply([{ id: 5, sourceId: 1, targetId: 2, type: "blocks" }], { "X-Total-Count": "10001" }),
    );
    expect(await listProjectLinks("3")).toEqual({ items: [{ id: "5", sourceId: "1", targetId: "2", type: "blocks" }], total: 10_001 });
    expect(spy.mock.calls.map(([path]) => path)).toEqual(["/api/alm/projects/3/links"]);
  });

  it("id로 읽기는 없어졌거나 볼 수 없는 이슈만 빼고, 서버 오류는 던진다", async () => {
    const spy = vi.spyOn(client, "sharedApiFetch").mockImplementation((path) => {
      if (String(path).endsWith("/2")) return Promise.resolve(reply({ error: "없음" }, {}, 404));
      return Promise.resolve(reply(issue(1)));
    });
    expect((await listIssuesByIds(["1", "2"])).map((i) => i.key)).toEqual(["ALM-1"]);
    spy.mockImplementation(() => Promise.resolve(reply({ error: "점검 중" }, {}, 503)));
    await expect(listIssuesByIds(["1"])).rejects.toThrow("점검 중");
  });
});
