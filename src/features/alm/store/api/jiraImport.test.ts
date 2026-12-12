import { afterEach, describe, expect, it, vi } from "vitest";
import * as client from "../apiClient";
import api from "./jiraImport";

/** Jira 이관 REST 어댑터 — 계약은 migration-service JiraImportController */
const JOB = {
  id: 7,
  status: "READY",
  target: { projectId: 31, key: "DEMO", name: "데모" },
  logCounts: null,
};

function stub(status: number, body?: unknown) {
  return vi.spyOn(client, "sharedApiFetch").mockImplementation(() =>
    Promise.resolve(
      new Response(body === undefined ? null : JSON.stringify(body), {
        status,
        headers: { "Content-Type": "application/json" },
      }),
    ),
  );
}
const bodyOf = (spy: ReturnType<typeof stub>) => JSON.parse(spy.mock.calls[0][1]!.body as string);

afterEach(() => vi.restoreAllMocks());

describe("Jira 이관 REST", () => {
  it("작업 id와 대상 프로젝트 id를 글자로 바꾼다", async () => {
    const spy = stub(200, [JOB]);
    const [job] = await api.listJobs();
    expect(spy.mock.calls[0][0]).toBe("/api/migration/jira/jobs");
    expect(job).toMatchObject({ id: "7", target: { projectId: "31" }, logCounts: {} });
  });

  it("토큰은 주소가 아니라 본문에만 싣는다", async () => {
    const source = { kind: "CLOUD" as const, baseUrl: "https://a.example", email: "a@b.example", token: "t0k" };
    let spy = stub(200, { account: "나", projects: null, issueCount: null });
    expect((await api.probe(source, null)).projects).toEqual([]);
    expect(spy.mock.calls[0][0]).toBe("/api/migration/jira/probe");
    expect(bodyOf(spy)).toEqual({ source, projectKey: null });
    vi.restoreAllMocks();
    spy = stub(200, JOB);
    await api.setCredentials("7", null, "t0k");
    expect(spy.mock.calls[0][0]).toBe("/api/migration/jira/jobs/7/credentials");
    expect(spy.mock.calls[0][1]?.method).toBe("PUT");
    expect(bodyOf(spy)).toEqual({ email: null, token: "t0k" });
  });

  it("대상은 숫자 id, 실행은 방식과 충돌 건너뛰기를 보낸다", async () => {
    let spy = stub(200, JOB);
    await api.setTarget("7", "31");
    expect(bodyOf(spy)).toEqual({ projectId: 31 });
    vi.restoreAllMocks();
    spy = stub(200, JOB);
    await api.run("7", "RETRY", true);
    expect(spy.mock.calls[0][0]).toBe("/api/migration/jira/jobs/7/run");
    expect(bodyOf(spy)).toEqual({ mode: "RETRY", skipConflicts: true });
  });

  it("이슈·기록 조회는 고른 조건만 주소에 싣는다", async () => {
    let spy = stub(200, { items: [{ sourceKey: "DEMO-1", targetIssueId: 9 }], page: 1, size: 50, total: 60 });
    expect((await api.listIssues("7", { status: "FAILED", page: 1, size: 50 })).items[0].targetIssueId).toBe("9");
    expect(spy.mock.calls[0][0]).toBe("/api/migration/jira/jobs/7/issues?status=FAILED&page=1&size=50");
    vi.restoreAllMocks();
    spy = stub(200, { items: [{ id: 3 }], nextAfterId: 3 });
    expect(await api.listLog("7", { severity: null, afterId: null, size: 100 })).toMatchObject({ items: [{ id: "3" }], nextAfterId: "3" });
    expect(spy.mock.calls[0][0]).toBe("/api/migration/jira/jobs/7/log?afterId=0&size=100");
  });

  it("서버 오류 문구를 그대로 던진다(CSV 포함)", async () => {
    stub(503, { error: "이관 서비스에 일시적으로 연결할 수 없습니다." });
    await expect(api.listJobs()).rejects.toThrow("이관 서비스에 일시적으로 연결할 수 없습니다.");
    await expect(api.downloadReport("7")).rejects.toThrow("이관 서비스에 일시적으로 연결할 수 없습니다.");
  });
});
