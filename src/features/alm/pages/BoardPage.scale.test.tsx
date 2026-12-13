import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { ToastProvider } from "@chanho/react";
import { App } from "../../../app/App";
import * as store from "../store/jiraStore";
import { __emitProjectStreamEvent, __resetForTest } from "../store/jiraStore";
import { RANK_SORT } from "../store/issueSearch";
import "./BoardPage";

/** 큰 프로젝트의 보드(ALM-2) — 서버가 자르거나 뺀 것을 화면이 말한다 */
beforeEach(() => {
  localStorage.clear();
  __resetForTest();
});
afterEach(() => vi.restoreAllMocks());

function renderBoard(path = "/projects/p1/board") {
  return render(
    <ToastProvider>
      <MemoryRouter initialEntries={[path]}>
        <App />
      </MemoryRouter>
    </ToastProvider>,
  );
}

const withTotal = (total: (shown: number) => number | null) => {
  const original = store.listBoardIssueWindow;
  return vi.spyOn(store, "listBoardIssueWindow").mockImplementation(async (id) => {
    const window = await original(id);
    return { ...window, total: total(window.items.length) };
  });
};
const kanbanPath = async () => `/projects/p1/boards/${(await store.listBoards("p1")).find((b) => b.type === "kanban")!.id}`;

describe("보드 안내", () => {
  it("서버가 자른 보드는 전체 건수와 좁히는 방법을 알린다", async () => {
    withTotal(() => 3120);
    renderBoard();
    expect(await screen.findByText(/전체 3,120장 중 \d+장 표시 — 필터나 검색으로 좁혀 주세요/)).toBeInTheDocument();
  });

  it("다 받은 스크럼 보드에는 안내가 없다", async () => {
    renderBoard();
    await screen.findByText("ALM-2");
    expect(screen.queryByText(/장 표시/)).not.toBeInTheDocument();
    expect(screen.queryByText(/14일이 넘은/)).not.toBeInTheDocument();
  });

  it("칸반은 14일 지난 완료 이슈가 빠진다고 알리고 이슈 목록으로 잇는다", async () => {
    renderBoard(await kanbanPath());
    expect(await screen.findByText(/완료된 지 14일이 넘은 이슈는 보드에 나오지 않습니다/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "이슈 목록에서 보기" })).toHaveAttribute("href", "/projects/p1/issues");
  });

  it("건수 헤더가 없는 옛 서버에서는 아무 안내도 내지 않는다", async () => {
    withTotal(() => null);
    renderBoard(await kanbanPath());
    await screen.findByText("ALM-6");
    expect(screen.queryByText(/14일이 넘은/)).not.toBeInTheDocument();
    expect(screen.queryByText(/장 표시/)).not.toBeInTheDocument();
  });
});

describe("잘린 보드", () => {
  const setWip = async () => {
    const board = (await store.listBoards("p1")).find((b) => b.type === "scrum")!;
    const original = store.getBoard;
    const columns = (await store.listProjectStatuses("p1")).map((s) => ({ id: s.id, name: s.name, statuses: [s.id], wipLimit: 10 }));
    vi.spyOn(store, "getBoard").mockImplementation(async (id) => ({ ...(await original(id))!, resolvedColumns: columns }));
    return `/projects/p1/boards/${board.id}`;
  };

  it("일부 장수로 WIP 제한을 비교하지 않고, 왜 그런지 안내에 적는다", async () => {
    withTotal(() => 3120);
    renderBoard(await setWip());
    expect(await screen.findByText(/WIP 제한과 비교하지 않습니다/)).toBeInTheDocument();
    expect(screen.queryByText(/^\d+\/10$/)).not.toBeInTheDocument();
  });

  it("다 받은 보드는 그대로 비교한다", async () => {
    renderBoard(await setWip());
    expect((await screen.findAllByText(/^\d+\/10$/)).length).toBeGreaterThan(0);
  });

  it("보이던 카드가 사라지면 한 번 다시 읽어 빈자리와 안내 숫자를 맞춘다", async () => {
    const board = withTotal((shown) => shown + 1);
    renderBoard();
    await screen.findByText("ALM-2");
    await screen.findByRole("status", { name: "실시간 연결됨" });
    const calls = board.mock.calls.length;
    for (const key of ["ALM-2", "ALM-3"]) {
      const issue = (await store.getIssueByKey(key))!;
      __emitProjectStreamEvent!({
        kind: "issue", type: "issue.deleted", projectId: "p1", issueId: issue.id, issueKey: key, version: null,
        changedFields: [], sprintId: null, actorId: "u2", at: null, eventId: null,
      });
    }
    await waitFor(() => expect(board.mock.calls.length).toBe(calls + 1), { timeout: 4000 });
    await new Promise((resolve) => setTimeout(resolve, 400));
    expect(board.mock.calls.length).toBe(calls + 1); // 신호 둘에 다시 읽기는 한 번
  });
});

describe("보드의 스프린트 완료", () => {
  it("프로젝트 전량을 읽지 않고 미완료 건수를 서버에 묻는다", async () => {
    const all = vi.spyOn(store, "listIssues");
    renderBoard();
    const user = userEvent.setup();
    await screen.findByText("ALM-2");
    const sprintId = (await store.getIssueByKey("ALM-2"))!.sprintId!;
    const { total } = await store.findIssues({ projectIds: ["p1"], sprintId, openOnly: true, triage: false }, { page: 0, size: 1 }, RANK_SORT);
    await user.click(screen.getByRole("button", { name: "스프린트 완료" }));
    expect(await screen.findByText(new RegExp(`미완료 이슈 ${total}건`))).toBeInTheDocument();
    expect(all).not.toHaveBeenCalled();
  });

  it("미완료를 못 읽으면 완료 창을 열지 않고 알린다", async () => {
    renderBoard();
    await screen.findByText("ALM-2");
    vi.spyOn(store, "findIssues").mockRejectedValue(new Error("서버 점검 중"));
    await userEvent.setup().click(screen.getByRole("button", { name: "스프린트 완료" }));
    expect(await screen.findByText("미완료 이슈를 불러오지 못했습니다")).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
