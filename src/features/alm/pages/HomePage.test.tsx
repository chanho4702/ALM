import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useLocation } from "react-router";
import { ToastProvider } from "@chanho/react";
import { App } from "../../../app/App";
import { __resetForTest, createIssue, listProjects } from "../store/jiraStore";
import { listViewedIssues, recordIssueView } from "../store/uiStore";
// 지연 로드(lazy) 청크를 수집 시점에 미리 올린다 — 병렬 실행에서 첫 findBy가 청크 변환을 기다리다 한도를 넘지 않게
import "../components/IssueDetailModal";

/** 현재 pathname+search를 노출하는 테스트 프로브 */
function LocationProbe() {
  const location = useLocation();
  return <div data-testid="location">{location.pathname + location.search}</div>;
}

function renderHome() {
  return render(
    <ToastProvider>
      <MemoryRouter initialEntries={["/home"]}>
        <App />
        <LocationProbe />
      </MemoryRouter>
    </ToastProvider>,
  );
}

beforeEach(() => {
  localStorage.clear();
  __resetForTest();
});

describe("HomePage (For you)", () => {
  it("오늘의 작업·이어서 하기 카드·추천 작업(기본 탭)을 보여준다", async () => {
    renderHome();

    expect(
      await screen.findByRole("heading", { name: "오늘의 작업" }),
    ).toBeInTheDocument();

    // 이어서 하기: 프로젝트 카드 + 최근 이슈 카드
    const resume = screen.getByTestId("resume-cards");
    expect(within(resume).getByText("ALM 플랫폼")).toBeInTheDocument();
    expect(within(resume).getAllByText(/^ALM-\d+$/).length).toBeGreaterThan(0);

    // 기본 탭 = 추천 작업: 시드의 마감 임박 이슈(ALM-2·ALM-4, due +7일)
    const recommended = screen.getByTestId("recommended-issues");
    expect(within(recommended).getByText("ALM-2")).toBeInTheDocument();
    expect(within(recommended).getByText("ALM-4")).toBeInTheDocument();
    expect(within(recommended).getAllByText("마감 임박").length).toBe(2);
  });

  it("이어서 하기는 최대 4행 — 프로젝트 2행까지, 나머지는 최근 이슈", async () => {
    renderHome();
    await screen.findByRole("heading", { name: "오늘의 작업" });

    const cards = within(screen.getByTestId("resume-cards")).getAllByRole("button");
    expect(cards).toHaveLength(4);
  });

  it("오늘 요약 줄의 '나에게 배정'을 누르면 해당 탭이 열린다", async () => {
    const user = userEvent.setup();
    renderHome();
    await screen.findByRole("heading", { name: "오늘의 작업" });

    // 시드: 김찬호 담당 미완료 1건(ALM-3 — ALM-1은 완료), 마감 임박(7일 내) 2건, 기한 지남 0건
    const summary = screen.getByTestId("home-summary");
    expect(summary).toHaveTextContent("나에게 배정 1");
    expect(summary).toHaveTextContent("기한 지남 0");
    expect(summary).toHaveTextContent("이번 주 마감 2");

    await user.click(within(summary).getByRole("button", { name: /나에게 배정/ }));
    expect(await screen.findByTestId("my-issues")).toBeInTheDocument();
  });

  it("나에게 배정됨 탭: 내 담당 미완료 이슈만 보여준다 (시드: 김찬호 = ALM-1 완료, ALM-3 진행 중)", async () => {
    const user = userEvent.setup();
    renderHome();
    await screen.findByRole("heading", { name: "오늘의 작업" });

    await user.click(screen.getByRole("tab", { name: /나에게 배정됨/ }));
    const mine = await screen.findByTestId("my-issues");
    expect(within(mine).getByText("ALM-3")).toBeInTheDocument();
    expect(within(mine).queryByText("ALM-1")).not.toBeInTheDocument(); // 완료 — 지라 "나에게 배정됨"처럼 미해결만
    expect(within(mine).queryByText("ALM-4")).not.toBeInTheDocument(); // 박준영 담당
  });

  it("최근 업데이트 탭: 날짜 그룹과 함께 목록을 보여준다", async () => {
    const user = userEvent.setup();
    renderHome();
    await screen.findByRole("heading", { name: "오늘의 작업" });

    await user.click(screen.getByRole("tab", { name: "최근 업데이트" }));
    const recent = await screen.findByTestId("recent-issues");
    expect(within(recent).getAllByText(/^ALM-\d+$/).length).toBeGreaterThan(0);
    expect(within(recent).getByText("오늘")).toBeInTheDocument(); // 시드 updatedAt = now
  });

  it("이슈를 클릭하면 상세가 열린 이슈 목록으로 이동한다", async () => {
    const user = userEvent.setup();
    renderHome();
    await screen.findByRole("heading", { name: "오늘의 작업" });

    await user.click(screen.getByRole("tab", { name: /나에게 배정됨/ }));
    const mine = await screen.findByTestId("my-issues");
    await user.click(within(mine).getByText("이슈 상세 모달 구현")); // ALM-3

    await waitFor(() => {
      expect(screen.getByTestId("location")).toHaveTextContent("/projects/p1/issues?issue=ALM-3");
    });
    expect(await screen.findByRole("dialog", { name: "ALM-3" })).toBeInTheDocument();
  });
  it("최근 본 탭: 상세를 연 이슈를 최근 본 순서대로, 없어진 이슈는 조용히 빼고 기록에서도 지운다", async () => {
    const user = userEvent.setup();
    // 시드 현재 사용자 = 김찬호(u1). ALM-999는 없는 이슈(삭제된 것과 같다)
    await recordIssueView("u1", "ALM-999");
    await recordIssueView("u1", "ALM-5");
    await recordIssueView("u1", "ALM-2");
    renderHome();
    await screen.findByRole("heading", { name: "오늘의 작업" });

    await user.click(screen.getByRole("tab", { name: "최근 본" }));
    const viewed = await screen.findByTestId("viewed-issues");
    const metas = within(viewed).getAllByText(/^ALM-\d+$/).map((el) => el.textContent);
    expect(metas).toEqual(["ALM-2", "ALM-5"]);
    expect(within(viewed).getByText("오늘")).toBeInTheDocument();
    await waitFor(async () => {
      expect((await listViewedIssues("u1")).map((v) => v.key)).toEqual(["ALM-2", "ALM-5"]);
    });
  });

  it("최근 본 탭: 기록이 없으면 안내를 보여 주고, 이슈 상세를 열면 기록된다", async () => {
    const user = userEvent.setup();
    renderHome();
    await screen.findByRole("heading", { name: "오늘의 작업" });

    await user.click(screen.getByRole("tab", { name: "최근 본" }));
    expect(await screen.findByText("최근 본 이슈가 없습니다")).toBeInTheDocument();

    await user.click(screen.getByRole("tab", { name: /나에게 배정됨/ }));
    await user.click(within(await screen.findByTestId("my-issues")).getByText("이슈 상세 모달 구현")); // ALM-3
    expect(await screen.findByRole("dialog", { name: "ALM-3" })).toBeInTheDocument();
    await waitFor(async () => {
      expect((await listViewedIssues("u1")).map((v) => v.key)).toEqual(["ALM-3"]);
    });

  });

  it("최근 본 탭: 한 번 읽은 뒤 홈에 머문 채 이슈를 열면, 다시 들어올 때 새 기록을 보여 준다", async () => {
    const user = userEvent.setup();
    renderHome();
    await screen.findByRole("heading", { name: "오늘의 작업" });
    await user.click(screen.getByRole("tab", { name: "최근 본" }));
    expect(await screen.findByText("최근 본 이슈가 없습니다")).toBeInTheDocument();

    // 다른 탭에 있는 동안 이슈 상세가 기록을 남긴다(상세 모달이 하는 일)
    await user.click(screen.getByRole("tab", { name: /나에게 배정됨/ }));
    await act(async () => {
      await recordIssueView("u1", "ALM-3");
    });
    await user.click(screen.getByRole("tab", { name: "최근 본" }));
    const viewed = await screen.findByTestId("viewed-issues");
    expect(within(viewed).getByText("ALM-3")).toBeInTheDocument();

    // "최근 본"을 보고 있는 중에 기록이 바뀌어도 바로 다시 읽는다
    await act(async () => {
      await recordIssueView("u1", "ALM-5");
    });
    await waitFor(() => {
      const metas = within(screen.getByTestId("viewed-issues"))
        .getAllByText(/^ALM-\d+$/)
        .map((el) => el.textContent);
      expect(metas).toEqual(["ALM-5", "ALM-3"]);
    });
  });

  it("오늘 요약은 수치 타일이고, 행은 한 줄에 키·프로젝트·마감(아이콘+날짜)·우선순위·상태를 보여 준다", async () => {
    renderHome();
    await screen.findByRole("heading", { name: "오늘의 작업" });

    const summary = screen.getByRole("group", { name: "오늘 요약" });
    expect(within(summary).getAllByRole("button")).toHaveLength(3);

    const recommended = screen.getByTestId("recommended-issues");
    const row = within(recommended).getByText("ALM-2").closest("button")!;
    expect(within(row).getByText("ALM 플랫폼")).toBeInTheDocument();
    // 마감: 날짜 글자 앞에 접근용 "마감" — 아이콘(장식)과 함께, 7일 안이라 경고 톤
    const due = row.querySelector(".home-row-due")!;
    expect(due).toHaveClass("is-soon");
    expect(due.textContent).toMatch(/^마감 \d{1,2}월 \d{1,2}일$/);
    expect(due.querySelector("svg")).not.toBeNull();
    expect(within(row).getByRole("img", { name: /^우선순위: / })).toBeInTheDocument();
  });

  describe("마감 판정의 날짜 경계 — 요약·추천 질의와 행 톤이 같은 Asia/Seoul 달력 날짜", () => {
    afterEach(() => {
      vi.useRealTimers();
    });

    it("서울 오전 8시 30분(UTC 전날 23:30)에 어제 마감은 요약·추천·행 모두 '기한 지남'이다", async () => {
      // UTC로는 아직 12월 11일이라 예전 질의는 이 이슈를 '마감 임박'으로 셌고, 행은 '지남' 아이콘을 그렸다
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(new Date("2026-12-11T23:30:00Z"));
      const [project] = await listProjects();
      await createIssue({ projectId: project.id, title: "어제 마감 경계 확인", dueDate: "2026-12-11" });

      renderHome();
      await screen.findByRole("heading", { name: "오늘의 작업" });

      expect(screen.getByTestId("home-summary")).toHaveTextContent("기한 지남 1");
      const recommended = screen.getByTestId("recommended-issues");
      const row = within(recommended).getByText("어제 마감 경계 확인").closest("button")!;
      expect(within(row).getByText("기한 지남")).toBeInTheDocument();
      expect(within(row).queryByText("마감 임박")).toBeNull();
      expect(row.querySelector(".home-row-due")).toHaveClass("is-overdue");
    });

    it("서울 자정 직전(UTC 14:59)에는 오늘 마감이 아직 '마감 임박'이다", async () => {
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(new Date("2026-12-12T14:59:00Z"));
      const [project] = await listProjects();
      await createIssue({ projectId: project.id, title: "오늘 마감 경계 확인", dueDate: "2026-12-12" });

      renderHome();
      await screen.findByRole("heading", { name: "오늘의 작업" });

      const recommended = screen.getByTestId("recommended-issues");
      const row = within(recommended).getByText("오늘 마감 경계 확인").closest("button")!;
      expect(within(row).getByText("마감 임박")).toBeInTheDocument();
      expect(row.querySelector(".home-row-due")).toHaveClass("is-soon");
    });
  });
});
