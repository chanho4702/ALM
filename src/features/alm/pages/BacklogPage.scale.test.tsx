import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { ToastProvider } from "@chanho/react";
import { App } from "../../../app/App";
import * as store from "../store/jiraStore";
import { __resetForTest, __simulateRemoteIssueChange, createIssue, getIssueByKey, rankIssue, updateIssue } from "../store/jiraStore";
import { loadBacklog, loadNextBacklogPage, nextHiddenIssueId } from "./backlogData";
import { BACKLOG_PANEL } from "./backlogDnd";
import { collectIssueWindow, RANK_SORT } from "../store/issueSearch";
import "./BacklogPage";

/** 큰 프로젝트의 백로그(ALM-2) — 이슈 전량을 읽지 않고, 일부만 받은 상태에서도 건수·합계·순서가 맞는다 */
beforeEach(() => {
  localStorage.clear();
  __resetForTest();
});
afterEach(() => vi.restoreAllMocks());

function renderBacklog() {
  return render(
    <ToastProvider>
      <MemoryRouter initialEntries={["/projects/p1/backlog"]}>
        <App />
      </MemoryRouter>
    </ToastProvider>,
  );
}

async function fillBacklog(count: number) {
  for (let n = 0; n < count; n++) await createIssue({ projectId: "p1", title: `채우기 ${n}`, estimateHours: 1 });
  return (await store.findIssues({ projectIds: ["p1"], noSprint: true, openOnly: true, triage: false }, { page: 0, size: 1 }, RANK_SORT)).total;
}

/** 백로그 구역을 `limit`건만 받은 화면 — 100건을 그리지 않고 덜 받은 상태를 만든다 */
function capBacklog(limit: number) {
  const original = store.listIssueWindow;
  vi.spyOn(store, "listIssueWindow").mockImplementation((criteria, asked, sort) =>
    original(criteria, criteria.noSprint ? limit : asked, sort),
  );
}

const rows = (panel: HTMLElement) => panel.querySelectorAll(".backlog-row");

describe("백로그 — 쪽 단위 읽기", () => {
  it("100개만 받고 전체 건수·서버 합계를 보이며, 더 보기로 이어 받는다. 전량 조회는 하지 않는다", async () => {
    const listIssues = vi.spyOn(store, "listIssues");
    const total = await fillBacklog(120);
    renderBacklog();
    const user = userEvent.setup();
    const panel = await screen.findByRole("region", { name: "백로그 목록" });
    expect(rows(panel)).toHaveLength(100);
    expect(within(panel).getByText(`전체 ${total}개 중 100개 표시`)).toBeInTheDocument();
    expect(within(panel).getByText(String(total))).toBeInTheDocument();
    // 받은 100개가 아니라 구역 전체(열린 이슈)의 합계
    const summary = await store.getEstimationSummary("p1");
    const group = summary.groups.find((g) => g.sprintId === null)!;
    expect(within(panel).getByText(`예상 ${group.estimateHours - group.completedEstimateHours}h`)).toBeInTheDocument();

    const windows = vi.spyOn(store, "listIssueWindow");
    const pages = vi.spyOn(store, "findIssues");
    await user.click(within(panel).getByRole("button", { name: "더 보기" }));
    await waitFor(() => expect(rows(panel)).toHaveLength(total));
    expect(within(panel).queryByRole("button", { name: "더 보기" })).not.toBeInTheDocument();
    expect(listIssues).not.toHaveBeenCalled();
    // 이미 받은 쪽·스프린트·합계는 다시 읽지 않는다 — 다음 쪽과 마지막 행 확인 둘뿐
    expect(windows).not.toHaveBeenCalled();
    expect(pages.mock.calls.map(([, page]) => page)).toEqual([{ page: 1, size: 100 }, { page: 99, size: 1 }]);
  }, 60_000);

  it("더 보기 전에 건수가 바뀌었으면 이어 붙이지 않고 처음부터 다시 읽는다", async () => {
    await fillBacklog(8);
    capBacklog(4);
    renderBacklog();
    const panel = await screen.findByRole("region", { name: "백로그 목록" });
    await createIssue({ projectId: "p1", title: "그 사이 생긴 이슈" });
    vi.restoreAllMocks();
    await userEvent.setup().click(within(panel).getByRole("button", { name: "더 보기" }));
    expect(await within(panel).findByText("그 사이 생긴 이슈")).toBeInTheDocument();
    expect(within(panel).queryByText(/개 표시/)).not.toBeInTheDocument();
  }, 30_000);

  it("더 보기가 실패하면 받은 목록을 두고 알리며 다시 누를 수 있다", async () => {
    await fillBacklog(8);
    capBacklog(4);
    renderBacklog();
    const user = userEvent.setup();
    const panel = await screen.findByRole("region", { name: "백로그 목록" });
    vi.spyOn(store, "findIssues").mockRejectedValue(new Error("503"));
    await user.click(within(panel).getByRole("button", { name: "더 보기" }));
    expect(await screen.findByText("백로그를 더 불러오지 못했습니다")).toBeInTheDocument();
    expect(rows(panel)).toHaveLength(4);
    expect(within(panel).getByRole("button", { name: "더 보기" })).toBeEnabled();
  }, 30_000);

  it("덜 받은 패널의 스토리 포인트를 남이 바꾸면 머리글 합계도 다시 읽는다", async () => {
    await fillBacklog(8);
    capBacklog(4);
    const summary = vi.spyOn(store, "getEstimationSummary");
    const first = (await store.findIssues({ projectIds: ["p1"], noSprint: true, openOnly: true, triage: false }, { page: 0, size: 1 }, RANK_SORT)).items[0];
    renderBacklog();
    await screen.findByRole("region", { name: "백로그 목록" });
    await screen.findByRole("status", { name: "실시간 연결됨" });
    const calls = summary.mock.calls.length;
    __simulateRemoteIssueChange!(first.key, { title: "제목만 바뀜" });
    expect(await screen.findByText("제목만 바뀜")).toBeInTheDocument();
    await new Promise((resolve) => setTimeout(resolve, 1800));
    expect(summary.mock.calls.length).toBe(calls);
    __simulateRemoteIssueChange!(first.key, { storyPoints: 13 });
    await waitFor(() => expect(summary.mock.calls.length).toBe(calls + 1), { timeout: 4000 });
  }, 30_000);

  it("완료된 이슈는 백로그에서 빠지고 이슈 목록 링크로 안내한다", async () => {
    const done = await createIssue({ projectId: "p1", title: "끝난 백로그 이슈" });
    await createIssue({ projectId: "p1", title: "남은 백로그 이슈" });
    await updateIssue(done.id, { status: "done" }, done.version);
    renderBacklog();
    const panel = await screen.findByRole("region", { name: "백로그 목록" });
    expect(await within(panel).findByText("남은 백로그 이슈")).toBeInTheDocument();
    expect(within(panel).queryByText("끝난 백로그 이슈")).not.toBeInTheDocument();
    expect(within(panel).getByText(/완료된 이슈는 백로그에 나오지 않습니다/)).toBeInTheDocument();
    expect(within(panel).getByRole("link", { name: "이슈 목록에서 보기" })).toHaveAttribute("href", "/projects/p1/issues");
  });

  it("덜 받은 백로그에 새로 만들면 보이지 않는 자리라고 알린다", async () => {
    await fillBacklog(6);
    capBacklog(4);
    renderBacklog();
    const user = userEvent.setup();
    const panel = await screen.findByRole("region", { name: "백로그 목록" });
    await user.click(within(panel).getByRole("button", { name: "이슈 만들기" }));
    await user.type(within(panel).getByRole("textbox", { name: "새 이슈 제목" }), "맨 끝 이슈");
    await user.click(within(panel).getByRole("button", { name: "만들기" }));
    expect(await screen.findByText(/은\(는\) 목록 뒤쪽에 있어 '더 보기'를 눌러야 보입니다/)).toBeInTheDocument();
  }, 30_000);

  it("받지 않은 이슈가 바뀌면 그 이슈를 읽지 않고 화면을 다시 읽어 건수를 맞춘다", async () => {
    const total = await fillBacklog(8);
    capBacklog(4);
    const last = (await store.findIssues({ projectIds: ["p1"], noSprint: true, openOnly: true, triage: false }, { page: 0, size: 200 }, RANK_SORT)).items.at(-1)!;
    renderBacklog();
    const panel = await screen.findByRole("region", { name: "백로그 목록" });
    await screen.findByRole("status", { name: "실시간 연결됨" });
    const single = vi.spyOn(store, "getIssueByKey");
    __simulateRemoteIssueChange!(last.key, { status: "done" });
    expect(await within(panel).findByText(`전체 ${total - 1}개 중 4개 표시`, undefined, { timeout: 5000 })).toBeInTheDocument();
    expect(single).not.toHaveBeenCalled();
  }, 30_000);

  it("스프린트가 상한에 걸리면 전체 건수와 이슈 목록 링크를 보인다", async () => {
    const original = store.listIssueWindow;
    vi.spyOn(store, "listIssueWindow").mockImplementation((criteria, limit, sort) =>
      original(criteria, criteria.sprintId ? 1 : limit, sort),
    );
    renderBacklog();
    const panel = await screen.findByRole("region", { name: "Sprint 1" });
    expect(rows(panel)).toHaveLength(1);
    expect(within(panel).getByText(/전체 \d+개 중 1개 표시/)).toBeInTheDocument();
    expect(within(panel).getByRole("link", { name: "이슈 목록에서 보기" })).toBeInTheDocument();
  });

  it("첫 로드가 실패하면 빈 백로그가 아니라 오류와 다시 시도를 보인다", async () => {
    const spy = vi.spyOn(store, "listIssueWindow").mockRejectedValue(new Error("503"));
    renderBacklog();
    expect(await screen.findByText("백로그를 불러오지 못했습니다")).toBeInTheDocument();
    spy.mockRestore();
    await userEvent.setup().click(screen.getByRole("button", { name: "다시 시도" }));
    expect(await screen.findByRole("region", { name: "백로그 목록" })).toBeInTheDocument();
  });

  it("스프린트 완료 확인은 화면에 받은 이슈가 아니라 서버가 센 미완료 건수를 쓴다", async () => {
    const sprintId = (await getIssueByKey("ALM-1"))!.sprintId!;
    for (let n = 0; n < 7; n++) await createIssue({ projectId: "p1", title: `스프린트 ${n}`, sprintId });
    const { total } = await store.findIssues({ projectIds: ["p1"], sprintId, openOnly: true, triage: false }, { page: 0, size: 1 }, RANK_SORT);
    renderBacklog();
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "스프린트 완료" }));
    expect(await screen.findByText(new RegExp(`미완료 이슈 ${total}건`))).toBeInTheDocument();
    expect(screen.getByText(`외 ${total - 5}건`)).toBeInTheDocument();
  });
});

describe("loadBacklog·loadNextBacklogPage", () => {
  it("열린 스프린트가 많아도 이슈 검색을 통틀어 다섯 개까지만 함께 보낸다", async () => {
    const sprint = (await store.listSprints("p1"))[0];
    vi.spyOn(store, "listSprints").mockResolvedValue(
      Array.from({ length: 30 }, (_, n) => ({ ...sprint, id: `s${n}`, state: "planned" as const })),
    );
    let running = 0;
    let peak = 0;
    let calls = 0;
    vi.spyOn(store, "listIssueWindow").mockImplementation((_criteria, limit, _sort, gate) =>
      collectIssueWindow(async () => {
        calls += 1;
        peak = Math.max(peak, ++running);
        await new Promise((resolve) => setTimeout(resolve, 1));
        running -= 1;
        return { items: [], total: 450 }; // 쪽마다 더 있는 스프린트
      }, limit, gate),
    );
    await loadBacklog("p1", 100);
    expect(calls).toBe(30 * 3 + 1);
    expect(peak).toBe(5);
  });

  it("마지막으로 받은 행이 자리를 옮겼으면 이어 붙이지 않는다", async () => {
    const total = await fillBacklog(4);
    const all = (await store.findIssues({ projectIds: ["p1"], noSprint: true, openOnly: true, triage: false }, { page: 0, size: 200 }, RANK_SORT)).items.map((i) => i.id);
    expect((await loadNextBacklogPage("p1", all.slice(0, 3), total))?.map((i) => i.id)).toEqual(all.slice(3));
    await rankIssue(all[0], { sprintId: null });
    expect(await loadNextBacklogPage("p1", all.slice(0, 3), total)).toBeNull();
  });
});

describe("nextHiddenIssueId — 보이는 끝에 놓기", () => {
  const ordered = async () =>
    (await store.findIssues({ projectIds: ["p1"], noSprint: true, openOnly: true, triage: false }, { page: 0, size: 200 }, RANK_SORT)).items.map((i) => i.id);

  it("보이는 마지막 행 바로 뒤 이슈를 찾아, 놓은 자리가 화면과 서버에서 같다", async () => {
    await fillBacklog(30);
    const ids = await ordered();
    const loaded = ids.slice(0, 10);
    const beforeId = await nextHiddenIssueId("p1", BACKLOG_PANEL, loaded, loaded[0]);
    expect(beforeId).toBe(ids[10]);
    await rankIssue(loaded[0], { sprintId: null, beforeId });
    expect((await ordered()).slice(0, 10)).toEqual([...loaded.slice(1), loaded[0]]);
  });

  it("뒤에 아무것도 없으면 undefined, 기준 행이 사라졌으면 던진다", async () => {
    await fillBacklog(3);
    const ids = await ordered();
    expect(await nextHiddenIssueId("p1", BACKLOG_PANEL, ids, ids[0])).toBeUndefined();
    await expect(nextHiddenIssueId("p1", BACKLOG_PANEL, [ids[0], "없는-id"], ids[0])).rejects.toThrow(/순서가 바뀌었습니다/);
  });
});
