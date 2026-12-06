import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { DndContext } from "@dnd-kit/core";
import { ToastProvider } from "@chanho/react";
import { App } from "../../../app/App";
import * as store from "../store/jiraStore";
import { BoardColumn } from "./BoardColumn";
import { InlineIssueCreate } from "./InlineIssueCreate";
// 지연 로드 청크를 수집 시점에 미리 올린다(병렬 실행에서 첫 findBy 한도 초과 방지)
import "./IssueDetailModal";
import "../pages/BoardPage";

beforeEach(() => {
  vi.restoreAllMocks();
});

/*
 * 한글 IME Enter(N10 후속) — 조합 중 Enter는 글자를 확정할 뿐 이슈를 만들면 안 되고, 확정 뒤 Enter 한 번은 정확히 1회 만든다.
 *
 * jsdom은 Enter keydown으로 폼을 암묵 제출하지 않는다. 그래서 브라우저 규칙(keydown이 막히지 않았으면 암묵 제출)을
 * `pressEnter`가 흉내 낸다 — 폼이 조합 중 Enter의 keydown을 막는지가 실제로 검증하는 계약이다.
 *  - Chrome·Firefox: 조합 확정 Enter의 keydown이 `isComposing: true`, keyCode 229
 *  - Safari: compositionend가 먼저 오고 keydown은 `isComposing: false`지만 keyCode 229
 */
function pressEnter(input: HTMLElement, init: { isComposing: boolean; keyCode: number }) {
  const notPrevented = fireEvent.keyDown(input, { key: "Enter", code: "Enter", ...init });
  if (notPrevented) fireEvent.submit(input.closest("form")!);
}

/** 조합 중 Enter(Chrome) → 확정 직후 Enter(Safari, 229) → 확정된 뒤 진짜 Enter 한 번 */
async function composeThenEnter(input: HTMLElement, user: ReturnType<typeof userEvent.setup>) {
  fireEvent.compositionStart(input);
  pressEnter(input, { isComposing: true, keyCode: 229 });
  fireEvent.compositionEnd(input);
  pressEnter(input, { isComposing: false, keyCode: 229 });
  return () => user.keyboard("{Enter}");
}

describe("IME 조합 중 Enter는 이슈를 만들지 않는다 — 확정 뒤 Enter 한 번이 정확히 1회", () => {
  it("보드 컬럼 인라인 만들기", async () => {
    const onCreate = vi.fn(async () => true);
    render(
      <DndContext>
        <BoardColumn status="todo" columnName="할 일" issues={[]} usersById={{}} onCreateIssue={onCreate} />
      </DndContext>,
    );
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "이슈 만들기" }));
    const input = screen.getByLabelText("할 일 컬럼에 이슈 만들기");
    await user.type(input, "한글 제목");

    const enter = await composeThenEnter(input, user);
    expect(onCreate).not.toHaveBeenCalled();
    expect(input).toHaveValue("한글 제목");

    await enter();
    await waitFor(() => expect(onCreate).toHaveBeenCalledTimes(1));
    expect(onCreate.mock.calls[0]).toEqual(["todo", "한글 제목", expect.any(String)]);
  });

  it("인라인 이슈 만들기(InlineIssueCreate)", async () => {
    const onCreate = vi.fn(async () => true);
    render(<InlineIssueCreate where="Sprint 1" onCreate={onCreate} defaultOpen />);
    const user = userEvent.setup();
    const input = screen.getByLabelText("Sprint 1 새 이슈 제목");
    await user.type(input, "한글 제목");

    const enter = await composeThenEnter(input, user);
    expect(onCreate).not.toHaveBeenCalled();
    expect(input).toHaveValue("한글 제목");

    await enter();
    await waitFor(() => expect(onCreate).toHaveBeenCalledTimes(1));
    expect(onCreate.mock.calls[0]).toEqual(["한글 제목", expect.any(String)]);
    // 연달아 만들기 — 성공하면 비우고 열어 둔다
    await waitFor(() => expect(input).toHaveValue(""));
  });

  it("하위 이슈 폼(이슈 상세)", async () => {
    const createIssue = vi.spyOn(store, "createIssue");
    localStorage.clear();
    store.__resetForTest();
    render(
      <ToastProvider>
        <MemoryRouter initialEntries={["/projects/p1/board?issue=ALM-1"]}>
          <App />
        </MemoryRouter>
      </ToastProvider>,
    );
    const user = userEvent.setup();
    const dialog = await screen.findByRole("dialog", { name: "ALM-1" });
    await user.click(within(dialog).getByRole("button", { name: "하위 이슈" }));
    const input = within(dialog).getByLabelText("하위 이슈 추가");
    await user.type(input, "한글 하위");

    const enter = await composeThenEnter(input, user);
    const calls = () => createIssue.mock.calls.filter(([arg]) => arg.title === "한글 하위");
    expect(calls()).toHaveLength(0);
    expect(input).toHaveValue("한글 하위");

    await enter();
    const children = within(dialog).getByTestId("issue-children");
    expect(await within(children).findByText("한글 하위")).toBeInTheDocument();
    expect(calls()).toHaveLength(1);
  }, 30_000);
});
