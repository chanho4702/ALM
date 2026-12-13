import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { ToastProvider } from "@chanho/react";
import { App } from "../../../app/App";
import * as store from "../store/jiraStore";
import { __resetForTest, createIssue, getIssueByKey, updateIssue } from "../store/jiraStore";
import { shiftDay, todayKey } from "./dashboardMetrics";
// 지연 로드 청크를 미리 올린다 — 병렬 실행에서 첫 findBy가 청크 변환을 기다리다 한도를 넘지 않게
import "../components/CreateIssueModal";
import "./DashboardPage";
import "./ReportsPage";
import "./TimelinePage";
import "./BoardPage";

/** 큰 프로젝트(ALM-2) — 요약·리포트·타임라인·이슈 만들기가 전량을 읽지 않고, 잘리면 화면이 말한다 */
beforeEach(() => {
  localStorage.clear();
  __resetForTest();
});
afterEach(() => vi.restoreAllMocks());

function renderAt(path: string) {
  return render(
    <ToastProvider>
      <MemoryRouter initialEntries={[path]}>
        <App />
      </MemoryRouter>
    </ToastProvider>,
  );
}

/** 모든 창 읽기의 상한을 줄여 큰 프로젝트를 흉내 낸다 */
function capWindows(limit: number) {
  const original = store.listIssueWindow;
  return vi.spyOn(store, "listIssueWindow").mockImplementation((criteria, _limit, sort) => original(criteria, limit, sort));
}

describe("요약 대시보드", () => {
  it("지연·임박 건수는 목록에 보이는 다섯 건이 아니라 서버가 센 전체다", async () => {
    const yesterday = shiftDay(todayKey(), -1);
    for (let n = 0; n < 8; n++) await createIssue({ projectId: "p1", title: `지난 일 ${n}`, dueDate: yesterday });
    renderAt("/projects/p1/dashboard");
    const progress = await screen.findByRole("region", { name: "완료 진행" });
    expect(within(progress).getByText("지연 8건")).toBeInTheDocument();
    expect(within(progress).getByText("마감 임박 2건")).toBeInTheDocument();
    const list = screen.getByRole("region", { name: "마감 임박·지연" });
    expect(within(list).getAllByRole("button")).toHaveLength(5);
  });

  it("최근 업데이트는 방금 바꾼 이슈가 맨 앞이고 다섯 건까지다", async () => {
    const issue = (await getIssueByKey("ALM-7"))!;
    await updateIssue(issue.id, { title: "방금 바꾼 제목" }, issue.version);
    renderAt("/projects/p1/dashboard");
    const recent = await screen.findByRole("region", { name: "최근 업데이트" });
    const rows = within(recent).getAllByRole("button");
    expect(rows[0]).toHaveTextContent("방금 바꾼 제목");
    expect(rows).toHaveLength(5);
  });

  it("스프린트가 상한을 넘으면 받은 이슈 대신 서버 합계로 진행을 보인다", async () => {
    capWindows(2);
    renderAt("/projects/p1/dashboard");
    const card = await screen.findByRole("region", { name: "활성 스프린트" });
    expect(within(card).getByText("5개 중 1개 완료")).toBeInTheDocument();
    expect(within(card).queryByText(/미입력/)).not.toBeInTheDocument();
  });

  it("집계를 못 읽으면 0건이 아니라 오류와 다시 시도를 보인다", async () => {
    const spy = vi.spyOn(store, "aggregateIssues").mockRejectedValue(new Error("ALM 서비스를 사용할 수 없습니다"));
    renderAt("/projects/p1/dashboard");
    expect(await screen.findByText("요약을 불러오지 못했습니다")).toBeInTheDocument();
    expect(screen.getByText("ALM 서비스를 사용할 수 없습니다")).toBeInTheDocument();
    spy.mockRestore();
    await userEvent.setup().click(screen.getByRole("button", { name: "다시 시도" }));
    expect(await screen.findByTestId("stat-total")).toHaveTextContent("8");
  });
});

describe("리포트", () => {
  it("벨로시티·워크로그로 바꿔도 이슈를 읽지 않고, 누적 흐름도를 고를 때 읽는다", async () => {
    const window = vi.spyOn(store, "listIssueWindow");
    renderAt("/projects/p1/reports");
    const user = userEvent.setup();
    await screen.findByRole("region", { name: "번다운" });
    expect(window).toHaveBeenCalledTimes(1);
    expect(window.mock.calls[0][0].sprintId).toBeTruthy();
    const pick = async (name: string) => {
      await user.click(screen.getByRole("combobox", { name: "리포트" }));
      await user.click(await screen.findByRole("option", { name }));
    };
    await pick("워크로그");
    await screen.findByTestId("worklog-report");
    expect(window).toHaveBeenCalledTimes(1);
    await pick("누적 흐름도");
    await waitFor(() => expect(window).toHaveBeenCalledTimes(2));
    expect(window.mock.calls[1][0].sprintId).toBeUndefined();
  });

  it("누적 흐름도가 상한에 걸리면 몇 개로 계산했는지 알린다", async () => {
    capWindows(3);
    renderAt("/projects/p1/reports");
    const user = userEvent.setup();
    expect(await screen.findByText(/스프린트 이슈가 많아 전체 5개 중 3개만 계산했습니다/)).toBeInTheDocument();
    await user.click(screen.getByRole("combobox", { name: "리포트" }));
    await user.click(await screen.findByRole("option", { name: "누적 흐름도" }));
    expect(await screen.findByText(/최근에 바뀐 3개만 계산했습니다\(전체 8개\)/)).toBeInTheDocument();
  });
});

describe("타임라인", () => {
  it("상한에 걸리면 전체 건수와 함께 일부라고 알린다", async () => {
    capWindows(3);
    renderAt("/projects/p1/timeline");
    expect(await screen.findByText(/전체 8개 중 최근에 바뀐 3개만 표시합니다/)).toBeInTheDocument();
    expect(within(screen.getByRole("list", { name: "타임라인 이슈" })).getAllByRole("listitem")).toHaveLength(3);
  });

  it("링크 조회를 기다리지 않고 일정을 먼저 그리고, 실패해도 일정은 남는다", async () => {
    let fail!: (error: Error) => void;
    const spy = vi.spyOn(store, "listProjectLinks").mockReturnValue(new Promise((_, reject) => (fail = reject)));
    renderAt("/projects/p1/timeline");
    expect(await screen.findByRole("table", { name: "일정 표" })).toBeInTheDocument();
    expect(screen.queryByText(/개만 표시합니다/)).not.toBeInTheDocument();
    fail(new Error("503"));
    expect(await screen.findByText(/차단 관계를 불러오지 못해/)).toBeInTheDocument();
    expect(screen.getByRole("table", { name: "일정 표" })).toBeInTheDocument();
    expect(spy).toHaveBeenCalledTimes(1); // 이슈마다가 아니라 프로젝트에 한 번
  });

  it("링크가 서버 상한에 걸리면 일부만 이었다고 알린다", async () => {
    vi.spyOn(store, "listProjectLinks").mockResolvedValue({ items: [], total: 10_001 });
    renderAt("/projects/p1/timeline");
    expect(await screen.findByText(/차단 관계를 일부만 선으로/)).toBeInTheDocument();
  });

  it("이슈를 못 읽으면 빈 타임라인이 아니라 오류를 보인다", async () => {
    vi.spyOn(store, "listIssueWindow").mockRejectedValue(new Error("503"));
    renderAt("/projects/p1/timeline");
    expect(await screen.findByText("타임라인을 불러오지 못했습니다")).toBeInTheDocument();
  });
});

describe("이슈 만들기 — 상위 항목 서버 검색", () => {
  it("후보가 한 쪽을 넘으면 검색으로 찾고, 검색어를 바꿔도 고른 상위 항목이 남는다", async () => {
    for (let n = 0; n < 55; n++) await createIssue({ projectId: "p1", title: `채우기 ${n}` });
    renderAt("/projects/p1/board");
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "만들기" }));
    const dialog = await screen.findByRole("dialog", { name: "이슈 만들기" });
    const search = await within(dialog).findByRole("searchbox", { name: "상위 항목 검색" });
    await user.type(search, "백로그 화면");
    const parent = within(dialog).getByRole("combobox", { name: "상위 항목" });
    await waitFor(async () => {
      await user.click(parent);
      await user.click(screen.getByRole("option", { name: /ALM-4 / }));
    });
    await user.clear(search);
    await user.type(search, "채우기 3{Enter}");
    await new Promise((resolve) => setTimeout(resolve, 400)); // 검색 지연(250ms) 뒤 후보가 바뀐다
    expect(parent).toHaveTextContent("ALM-4");
    expect(screen.getByRole("dialog", { name: "이슈 만들기" })).toBeInTheDocument(); // 검색 칸의 Enter는 제출이 아니다

    await user.type(within(dialog).getByLabelText("요약 *"), "상위를 찾아 만든 이슈");
    await user.click(within(dialog).getByRole("button", { name: "만들기" }));
    expect(await screen.findByText(/를 만들었습니다/)).toBeInTheDocument();
    const created = (await store.findIssues({ projectIds: ["p1"], text: "상위를 찾아 만든" }, { page: 0, size: 1 }, { field: "updated", dir: "desc" })).items[0];
    expect(created.parentId).toBe((await getIssueByKey("ALM-4"))!.id);
  }, 30_000);

  it("트리아지 대기 이슈는 받은 뒤 거르지 않고 서버 조건으로 뺀다", async () => {
    renderAt("/projects/p1/board");
    const user = userEvent.setup();
    const open = await screen.findByRole("button", { name: "만들기" });
    const spy = vi.spyOn(store, "findIssues");
    await user.click(open);
    await screen.findByRole("dialog", { name: "이슈 만들기" });
    await waitFor(() => expect(spy.mock.calls.some(([, page]) => page.size === 50)).toBe(true));
    for (const [criteria, page] of spy.mock.calls) if (page.size === 50) expect(criteria.triage).toBe(false);
  });

  it("후보를 못 읽으면 빈 목록으로 두지 않고 알리고, 검색어를 바꾸면 다시 찾는다", async () => {
    renderAt("/projects/p1/board");
    const user = userEvent.setup();
    const open = await screen.findByRole("button", { name: "만들기" });
    const spy = vi.spyOn(store, "findIssues").mockRejectedValue(new Error("503"));
    await user.click(open);
    const dialog = await screen.findByRole("dialog", { name: "이슈 만들기" });
    expect((await within(dialog).findAllByText(/이슈 후보를 불러오지 못했습니다/)).length).toBeGreaterThan(0);
    spy.mockRestore();
    await user.type(within(dialog).getByRole("searchbox", { name: "상위 항목 검색" }), "백로그 화면");
    await waitFor(async () => {
      await user.click(within(dialog).getByRole("combobox", { name: "상위 항목" }));
      expect(screen.getByRole("option", { name: /ALM-4 / })).toBeInTheDocument();
    });
  });
});
