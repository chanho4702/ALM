import { beforeEach, describe, expect, it } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { ToastProvider } from "@chanho/react";
import { App } from "../../../app/App";
import { __resetForTest, listProjectWorklogs } from "../store/jiraStore";
import { load, persist } from "../store/mock/db";
import { personName, safeSourceUrl } from "../store/importedPerson";
import { issuesToCsv } from "../store/csv";
import { mapAttachment, mapIssue, type IssueDto } from "../store/mapping";
import { worklogSummary } from "../pages/worklogMetrics";
import "./IssueDetailModal";
import "../pages/BoardPage";

/** 시드 ALM-4를 가져온 이슈로 바꾼다 — 사람은 모두 짝짓지 않은 상태(id 0 + 원래 이름) */
function seedImported(sourceUrl: string | null) {
  const data = load();
  const issue = data.issues.find((i) => i.key === "ALM-4")!;
  Object.assign(issue, { reporterId: "0", importedReporterName: "김원본", importedSourceUrl: sourceUrl });
  const at = "2024-03-02T01:00:00.000Z";
  data.comments.push({ id: "c-imp", issueId: issue.id, authorId: "0", importedAuthorName: "이댓글", body: "<p>옮긴 댓글</p>", createdAt: at });
  data.worklogs.push({ id: "w-imp", issueId: issue.id, authorId: "0", importedAuthorName: "박기록", hours: 2, comment: "", workedOn: "2024-03-02", at });
  data.attachments.push({ id: "a-imp", issueId: issue.id, filename: "로그.txt", contentType: "text/plain", sizeBytes: 3, uploadedBy: "0", importedUploaderName: "최첨부", createdAt: at });
  persist();
}

async function openIssue() {
  render(
    <ToastProvider>
      <MemoryRouter initialEntries={["/projects/p1/board?issue=ALM-4"]}>
        <App />
      </MemoryRouter>
    </ToastProvider>,
  );
  return screen.findByRole("dialog", { name: "ALM-4" });
}

beforeEach(() => {
  localStorage.clear();
  __resetForTest();
});

describe("가져온 이슈의 사람·원본", () => {
  it("보고자·댓글·첨부·작업 기록이 원래 이름과 '가져옴'으로 보이고 원본 링크가 열린다", async () => {
    seedImported("https://old.example.com/browse/DEMO-4");
    const user = userEvent.setup();
    const dialog = await openIssue();
    expect(await within(dialog).findByText("김원본")).toBeInTheDocument();
    expect(within(dialog).getAllByText("가져옴").length).toBeGreaterThan(0);
    expect(await within(dialog).findByText(/최첨부/)).toBeInTheDocument();
    const link = within(dialog).getByRole("link", { name: "old.example.com에서 열기" });
    expect(link).toHaveAttribute("href", "https://old.example.com/browse/DEMO-4");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
    expect(await within(dialog).findByText("이댓글")).toBeInTheDocument();
    expect(within(dialog).getByText(/· 가져옴$/)).toBeInTheDocument();
    await user.click(within(dialog).getByRole("tab", { name: /워크로그/ }));
    expect(await within(dialog).findByText("박기록")).toBeInTheDocument();
    expect(dialog).not.toHaveTextContent("사용자 0");
  });

  it("http(s)가 아닌 원본 주소는 링크로 만들지 않는다", async () => {
    seedImported("javascript:alert(1)");
    const dialog = await openIssue();
    await within(dialog).findByText("김원본");
    expect(within(dialog).queryByRole("link", { name: /에서 열기/ })).toBeNull();
    for (const bad of ["data:text/html,x", "/browse/A-1", "", null, undefined]) expect(safeSourceUrl(bad)).toBeNull();
  });
});

describe("가져온 사람 이름 규칙", () => {
  it("이름이 비어도 '사용자 0'이 되지 않는다", () => {
    expect(personName("0", [], null, "사용자 0")).toBe("알 수 없음");
    expect(personName("0", [], " 홍길동 ")).toBe("홍길동");
    expect(personName("3", [{ id: "3", name: "김" }], "무시")).toBe("김");
  });

  it("작업 시간 합계는 id가 모두 0이어도 원래 이름별로 나눈다", () => {
    const row = (id: string, name: string, hours: number) => ({
      id, issueId: "1", issueKey: "A-1", authorId: "0", importedAuthorName: name, hours, comment: "", workedOn: "2024-03-02",
    });
    const summary = worklogSummary([row("1", "가", 1), row("2", "나", 3), row("3", "가", 1)], []);
    expect(summary.byAuthor.map((a) => [a.name, a.hours])).toEqual([["나", 3], ["가", 2]]);
    expect(new Set(summary.byAuthor.map((a) => a.userId)).size).toBe(2);
  });

  it("프로젝트 작업 기록 조회가 원래 이름을 싣고, 합계에 그대로 나온다", async () => {
    seedImported(null);
    const projectId = load().issues.find((i) => i.key === "ALM-4")!.projectId;
    const rows = await listProjectWorklogs(projectId, { since: "2024-03-02", until: "2024-03-02" });
    expect(worklogSummary(rows, []).byAuthor).toEqual([expect.objectContaining({ name: "박기록", hours: 2 })]);
  });

  it("서버 응답의 원래 이름·원본 주소를 옮기고, 없으면 필드를 만들지 않는다", () => {
    const dto: IssueDto = {
      id: 7, key: "A-7", projectId: 1, title: "t", description: "", type: "task", status: "todo", priority: "MEDIUM",
      assigneeId: null, reporterId: 0, parentId: null, dueDate: null, estimateHours: null, labels: [], order: 1, version: 0,
      createdAt: "2024-01-01T00:00:00Z", updatedAt: "2024-01-01T00:00:00Z",
      importedReporterName: "김원본", importedSourceUrl: "https://old.example.com/browse/A-7",
    };
    const issue = mapIssue(dto);
    expect(issue).toMatchObject({ reporterId: "0", importedReporterName: "김원본", importedSourceUrl: "https://old.example.com/browse/A-7" });
    expect(mapIssue({ ...dto, importedReporterName: null, importedSourceUrl: null })).not.toHaveProperty("importedReporterName");
    expect(
      mapAttachment({ id: 1, issueId: 7, filename: "a", contentType: "b", sizeBytes: 1, uploadedBy: 0, createdAt: "", importedUploaderName: "최첨부" }),
    ).toMatchObject({ uploadedBy: "0", importedUploaderName: "최첨부" });
    expect(issuesToCsv([issue], { statuses: [], users: [], types: [] } as never)).toContain("김원본");
  });
});
