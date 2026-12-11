import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, renderHook, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useLocation } from "react-router";
import { ToastProvider } from "@chanho/react";
import { App } from "../../../app/App";
import * as store from "../store/jiraStore";
import { __resetForTest } from "../store/jiraStore";
import { __resetAiTeamActiveForTest } from "../components/useAiTeamActive";
import { OFFICE_POLL_MS, useOfficeData } from "./useOfficeData";

function LocationProbe() {
  const location = useLocation();
  return <div data-testid="location">{`${location.pathname}${location.search}`}</div>;
}

function renderApp(path: string) {
  return render(
    <ToastProvider>
      <MemoryRouter initialEntries={[path]}>
        <App />
        <LocationProbe />
      </MemoryRouter>
    </ToastProvider>,
  );
}

const OFFICE_PATH = "/projects/p1/ai-office";

/** P3a 상태 매핑만 보는 테스트 — 목업의 진행 중 회의(P3e)를 빼서 전원이 자기 자리에 있게 한다 */
async function withoutMeeting() {
  const base = await store.fetchOffice("p1");
  return vi.spyOn(store, "fetchOffice").mockResolvedValue({ ...base, activeMeeting: null });
}

// 사무실은 라우트 lazy 청크다 — 전체 스위트 병렬 실행에서 첫 테스트가 청크 로드에 findBy 한도를 다 쓰지 않게 미리 받는다
beforeAll(async () => {
  await import("./AiOfficePage");
}, 60_000);

beforeEach(() => {
  localStorage.clear();
  __resetForTest();
  __resetAiTeamActiveForTest();
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("AI 사무실 진입점 — useAiTeamActive일 때만 탭", () => {
  it("에이전트 기능이 활성이면 프로젝트 뷰 탭 맨 끝에 'AI 사무실'이 붙고 이동한다", async () => {
    const user = userEvent.setup();
    renderApp("/projects/p1/issues");
    const tabs = await screen.findByRole("navigation", { name: "프로젝트 뷰" });
    const tab = await within(tabs).findByRole("button", { name: "AI 사무실" });
    const all = within(tabs).getAllByRole("button");
    expect(all[all.length - 1]).toBe(tab);
    await user.click(tab);
    expect(screen.getByTestId("location")).toHaveTextContent(OFFICE_PATH);
    expect(await screen.findByRole("button", { name: /^기획봇, 기획, 작업 중/ })).toBeInTheDocument();
  });

  it("비활성 플랫폼이면 탭이 없고, URL로 들어와도 빈 상태만 보인다", async () => {
    vi.spyOn(store, "fetchAgentPersonas").mockResolvedValue([]);
    const office = vi.spyOn(store, "fetchOffice");
    renderApp(OFFICE_PATH);
    expect(await screen.findByText("AI 팀이 아직 없습니다")).toBeInTheDocument();
    const tabs = screen.getByRole("navigation", { name: "프로젝트 뷰" });
    expect(within(tabs).queryByRole("button", { name: "AI 사무실" })).not.toBeInTheDocument();
    expect(office).not.toHaveBeenCalled();
  });
});

describe("사무실 캔버스 — 상태 매핑(목업 6인)", () => {
  it("6상태(운영봇 = 원격 접속, AGP-63)가 버튼 접근 이름·말풍선·오버레이로 구분된다", async () => {
    await withoutMeeting();
    const { container } = renderApp(OFFICE_PATH);
    // 로딩 자리표시(같은 이름의 region)가 실제 캔버스로 바뀐 뒤에 region을 잡는다
    await screen.findByRole("button", { name: /^기획봇, 기획, 작업 중, 이슈 ALM-4, 최근 활동: ALM-4 인수 조건 보완/ });
    const stage = screen.getByRole("region", { name: "AI 사무실 평면도" });

    expect(within(stage).getByText("AI 팀원 6명 — 작업 중 2, 대기열 1, 승인 대기 1, 차단됨 1, 원격 접속 중 1")).toBeInTheDocument();
    // 러너 대기(P4a)는 QUEUED의 하위 상태 — 상태 라벨·요약 수는 그대로 "대기열", 접근 이름 끝에 사유가 붙는다
    expect(
      within(stage).getByRole("button", {
        name: "디자인봇, 디자인, 대기열, 이슈 ALM-2, 서버 러너 대기 — 플랫폼 러너가 연결되면 시작합니다 — 말 걸기",
      }),
    ).toBeInTheDocument();
    expect(within(stage).getByRole("button", { name: /^프론트봇, 프론트엔드, 승인 대기, 이슈 ALM-3/ })).toBeInTheDocument();
    expect(within(stage).getByRole("button", { name: /^백엔드봇, 백엔드, 차단됨, 이슈 ALM-5 — / })).toBeInTheDocument();
    expect(
      within(stage).getByRole("button", {
        name: "운영봇, 운영, 원격 접속 중 — 외부 MCP, 최근 활동: projectId=1 (검색어 생략) — 말 걸기",
      }),
    ).toBeInTheDocument();
    expect(within(stage).getByRole("button", { name: /^리뷰봇, 리뷰, 작업 중, 이슈 ALM-1, .*, 내 PC 러너에서 실행 — 말 걸기$/ })).toBeInTheDocument();

    // 말풍선 — 작업 중=이슈키+활동, 리뷰=접두, 대기열·차단=접두만(2행 없음), 원격 접속="원격 작업 중"+도구 라벨
    expect(screen.getByTestId("office-bubble-101")).toHaveTextContent("ALM-4ALM-4 인수 조건 보완");
    // 리뷰봇 최근 활동은 서버 가림 표지("run=9006 (본문 생략)") — 말풍선은 도구 라벨로
    expect(screen.getByTestId("office-bubble-106")).toHaveTextContent(/^리뷰 · ALM-1진행 보고$/);
    // 러너 대기 — 접두가 "대기열" 대신 "러너 대기", 2행은 누가 풀어야 하는지
    expect(screen.getByTestId("office-bubble-102")).toHaveTextContent(/^러너 대기 · ALM-2플랫폼 러너 연결 대기$/);
    expect(screen.getByTestId("office-bubble-104")).toHaveTextContent(/^차단됨 · ALM-5$/);
    expect(screen.getByTestId("office-bubble-105")).toHaveTextContent(/^원격 작업 중이슈 검색$/);

    // 도트 오버레이 — ❗(승인 대기)·Zz(차단)·⌛(대기열)·신호(원격 접속) 각 1개
    expect(container.querySelectorAll('[data-overlay="alert"]')).toHaveLength(1);
    expect(container.querySelectorAll('[data-overlay="zz"]')).toHaveLength(1);
    expect(container.querySelectorAll('[data-overlay="hourglass"]')).toHaveLength(1);
    expect(container.querySelectorAll('[data-overlay="remote"]')).toHaveLength(1);
    // 내 PC 러너 run(리뷰봇)만 모니터에 도트 집(P4a D-P4-4)
    expect(container.querySelectorAll('[data-overlay="house"]')).toHaveLength(1);
    // 서기(대기열) 1명, 앉음(작업 중 2·승인 대기·원격 접속) 4명, 엎드림 1명
    expect(container.querySelectorAll('.office-avatar[data-pose="stand"]')).toHaveLength(1);
    expect(container.querySelectorAll('.office-avatar[data-pose="seat"]')).toHaveLength(4);
    expect(container.querySelectorAll('.office-avatar[data-pose="slump"]')).toHaveLength(1);

    // ❗는 승인 인박스로 가는 별도 링크
    const alert = within(stage).getByRole("link", { name: "프론트봇의 승인 대기 — 승인 인박스 열기" });
    expect(alert).toHaveAttribute("href", `${OFFICE_PATH}/gates?persona=103`);
  });

  it("요약 바 — 오늘 비용 합·이달/상한·작업 중·승인 대기·킬 스위치", async () => {
    renderApp(OFFICE_PATH);
    const bar = (await screen.findByText("오늘 비용")).closest("dl") as HTMLElement;
    expect(within(bar).getByText("$2.73")).toBeInTheDocument();
    const month = within(bar).getByText("이달 비용").nextElementSibling as HTMLElement;
    expect(month).toHaveTextContent("$18.40 / $50.00");
    // 상한이 있으면 예산 진행 막대(18.40/50 = 37%)
    expect(within(month).getByRole("progressbar", { name: "이달 예산 사용률" })).toHaveAttribute("aria-valuenow", "37");
    expect(within(bar).getByText("가동 중")).toBeInTheDocument();
    expect(within(bar).getByRole("link", { name: "1" })).toHaveAttribute("href", `${OFFICE_PATH}/gates`);
    expect(screen.getByRole("button", { name: "승인 인박스, 대기 1건" })).toBeInTheDocument();
    expect(within(bar).getByRole("button", { name: "지금 새로 고침" })).toBeInTheDocument();
  });

  it("5분 컷은 서버 몫 — lastActivity가 null이면 말풍선이 1행이다", async () => {
    const base = await store.fetchOffice("p1");
    vi.spyOn(store, "fetchOffice").mockResolvedValue({
      ...base,
      activeMeeting: null,
      personas: base.personas.map((p) => ({ ...p, lastActivity: null })),
    });
    renderApp(OFFICE_PATH);
    expect(await screen.findByTestId("office-bubble-101")).toHaveTextContent(/^ALM-4$/);
  });

  it("킬 스위치가 켜지면 위험 배너를 띄운다", async () => {
    const base = await store.fetchOffice("p1");
    vi.spyOn(store, "fetchOffice").mockResolvedValue({ ...base, budget: { ...base.budget, killSwitch: true } });
    renderApp(OFFICE_PATH);
    expect(
      await screen.findByText("킬 스위치가 켜져 있어 모든 AI 작업이 멈췄습니다. 새 실행은 시작되지 않습니다."),
    ).toBeInTheDocument();
    expect(screen.getByText("정지됨")).toBeInTheDocument();
  });

  it("첫 조회가 실패하면 오류 빈 상태 + 다시 시도", async () => {
    const spy = vi.spyOn(store, "fetchOffice").mockRejectedValue(new Error("503"));
    const user = userEvent.setup();
    renderApp(OFFICE_PATH);
    expect(await screen.findByText("사무실 상태를 불러오지 못했습니다")).toBeInTheDocument();
    spy.mockRestore();
    await user.click(screen.getByRole("button", { name: "다시 시도" }));
    expect(await screen.findByRole("button", { name: /^기획봇, 기획, 작업 중/ })).toBeInTheDocument();
  });
});

describe("매니저 롤 페르소나(D-P3c-5) — 도트 시안 없이도 그린다", () => {
  it("캔버스·팀 카드에 기획 아바타로 앉고, 접근 이름·카드의 롤 라벨 '매니저'로 구분된다", async () => {
    const user = userEvent.setup();
    const base = await store.fetchOffice("p1");
    vi.spyOn(store, "fetchOffice").mockResolvedValue({
      ...base,
      personas: [
        ...base.personas,
        {
          id: "107", slug: "manager-bot", name: "매니저봇", emoji: null, role: "MANAGER", active: true,
          currentRun: null, lastActivity: null, todayCostUsd: 0,
        },
      ],
    });
    const { container } = renderApp(OFFICE_PATH);
    expect(await screen.findByRole("button", { name: "매니저봇, 매니저, 휴식 중 — 말 걸기" })).toBeInTheDocument();
    // 7명 모두 아바타가 그려진다 — 매니저 몫도 빈 path가 아니다(팔레트 폴백은 pixel 단위 테스트)
    const avatars = container.querySelectorAll(".office-avatar");
    expect(avatars).toHaveLength(7);
    avatars.forEach((a) => expect(a.querySelector("path")).not.toBeNull());

    await user.click(screen.getByRole("tab", { name: "팀 카드" }));
    const cards = await screen.findAllByRole("article");
    expect(cards).toHaveLength(7);
    const manager = cards.find((c) => within(c).queryByRole("heading", { name: "매니저봇" }))!;
    expect(within(manager).getByText("매니저")).toBeInTheDocument();
    expect(manager.querySelector(".lucide-clipboard-pen")).not.toBeNull();
  });
});

describe("게시판 — BLOCKED run 중복 방지", () => {
  it("currentRun과 recentRuns 양쪽의 BLOCKED run은 게시판 보고서에 나오지 않는다", async () => {
    const user = userEvent.setup();
    renderApp(OFFICE_PATH);
    const board = await screen.findByRole("button", { name: "게시판 — 회의록 4건, 최근 작업 보고서 4건" });
    await user.click(board);
    const panel = await screen.findByRole("complementary", { name: "게시판" });
    const reports = within(panel).getByRole("list", { name: "최근 종결 보고서" });
    expect(within(reports).getByRole("link", { name: "ALM-6" })).toBeInTheDocument();
    expect(within(reports).queryByText("ALM-5")).not.toBeInTheDocument();
    expect(within(reports).getAllByText("완료").length).toBeGreaterThan(0);
    expect(within(reports).getAllByRole("listitem")).toHaveLength(4);
  });
});

describe("게시판 — 회의록 게시물(AGP-41)", () => {
  it("종류(아이콘+텍스트)·안건·회의록·시각 — 합성 키 회의는 '프로젝트 전반'이고 안건 이슈 링크가 없다", async () => {
    const user = userEvent.setup();
    renderApp(OFFICE_PATH);
    await user.click(await screen.findByRole("button", { name: /^게시판 — 회의록 4건/ }));
    const panel = await screen.findByRole("complementary", { name: "게시판" });
    expect(within(panel).getByRole("heading", { name: /회의록\s*4/ })).toBeInTheDocument();
    const posts = within(panel).getByRole("list", { name: "회의록 게시물" });
    expect(within(posts).getAllByRole("listitem")).toHaveLength(4);

    // 매니저 보고(P3c) — 회의 계열이라 게시판에 같이 오고, 안건 이슈 없는 순찰이라 '프로젝트 전반'
    const manager = within(posts).getByTestId("office-board-post-8996");
    expect(within(manager).getByText("매니저 보고")).toBeInTheDocument();
    expect(manager.querySelector(".lucide-clipboard-pen")).not.toBeNull();
    expect(manager).toHaveTextContent("프로젝트 전반");
    expect(within(manager).getByRole("link", { name: "매니저 보고 회의록 — 위키에서 열기(새 탭)" })).toHaveAttribute(
      "href",
      "/wiki/spaces/5/pages/315",
    );

    const retro = within(posts).getByTestId("office-board-post-8995");
    expect(retro).toHaveTextContent("회고");
    expect(retro).toHaveTextContent("프로젝트 전반");
    expect(retro).toHaveTextContent("회의록");
    expect(retro).toHaveTextContent("25분 전");
    expect(within(retro).queryByRole("link", { name: /안건/ })).not.toBeInTheDocument();

    const planning = within(posts).getByTestId("office-board-post-8994");
    expect(planning).toHaveTextContent("착수/계획");
    expect(within(planning).getByRole("link", { name: "착수/계획 안건 ALM-4" })).toHaveAttribute(
      "href",
      `${OFFICE_PATH}?issue=ALM-4`,
    );

    const escalation = within(posts).getByTestId("office-board-post-8993");
    expect(escalation).toHaveTextContent("에스컬레이션");
    expect(within(escalation).getByRole("link", { name: "에스컬레이션 안건 ALM-5" })).toBeInTheDocument();
    // 회의록 — 위키 페이지를 새 탭으로(AGP-54 진입점과 같은 방식)
    const minutes = within(retro).getByRole("link", { name: "회고 회의록 — 위키에서 열기(새 탭)" });
    expect(minutes).toHaveAttribute("href", "/wiki/spaces/5/pages/312");
    expect(minutes).toHaveAttribute("target", "_blank");
    expect(minutes).toHaveAttribute("rel", "noopener noreferrer");
    // 안건 이슈 링크 2 + 회의록 링크 4
    expect(within(posts).getAllByRole("link")).toHaveLength(6);
  });

  it("spaceId가 없으면(구 백엔드·스페이스 미설정) 회의록은 링크 없이 라벨만", async () => {
    const user = userEvent.setup();
    const base = await store.fetchOffice("p1");
    vi.spyOn(store, "fetchOffice").mockResolvedValue({
      ...base,
      boardPosts: base.boardPosts.map((p) => ({ ...p, spaceId: null })),
    });
    renderApp(OFFICE_PATH);
    await user.click(await screen.findByRole("button", { name: /^게시판 — 회의록 4건/ }));
    const posts = within(await screen.findByRole("complementary", { name: "게시판" })).getByRole("list", {
      name: "회의록 게시물",
    });
    expect(within(posts).queryByRole("link", { name: /회의록/ })).not.toBeInTheDocument();
    expect(within(posts).getAllByText("회의록")).toHaveLength(4);
    expect(within(posts).getAllByRole("link")).toHaveLength(2);
  });

  it("게시물이 없으면(구 백엔드 포함) 빈 문구, 보고서 목록은 그대로", async () => {
    const user = userEvent.setup();
    const base = await store.fetchOffice("p1");
    vi.spyOn(store, "fetchOffice").mockResolvedValue({ ...base, boardPosts: [] });
    renderApp(OFFICE_PATH);
    await user.click(await screen.findByRole("button", { name: "게시판 — 회의록 0건, 최근 작업 보고서 4건" }));
    const panel = await screen.findByRole("complementary", { name: "게시판" });
    expect(within(panel).getByText("아직 게시물이 없습니다")).toBeInTheDocument();
    expect(within(panel).getByRole("list", { name: "최근 종결 보고서" })).toBeInTheDocument();
  });
});

describe("회의 소집(D-P3b-4)", () => {
  it("이 프로젝트를 관리할 수 없으면(canManage=false) 헤더에 소집 버튼이 없다", async () => {
    store.__setAgentMockScenario({ canManage: false });
    renderApp(OFFICE_PATH);
    await screen.findByRole("button", { name: /^기획봇, 기획, 작업 중/ });
    expect(screen.getByRole("button", { name: "실행 기록" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "회의 소집" })).not.toBeInTheDocument();
  });

  it("전역 관리자가 아니어도 이 프로젝트 관리자(canManage)면 소집 버튼이 보인다 — 판정은 프로젝트 권한", async () => {
    vi.spyOn(store, "getMyOrgProfile").mockResolvedValue({
      id: "u2", displayName: "프로젝트 관리자", email: null, status: "ACTIVE", kind: "HUMAN",
      globalRoles: [], teams: [], joinedVia: "LEGACY",
    });
    const permissions = vi.spyOn(store, "fetchAgentPermissions");
    renderApp(OFFICE_PATH);
    expect(await screen.findByRole("button", { name: "회의 소집" })).toBeInTheDocument();
    expect(permissions).toHaveBeenCalledWith("p1");
  });

  it("안건 없는 착수/계획은 화면이 막고, 안건을 넣으면 소집 → 성공 토스트 + 사무실 재조회", async () => {
    const user = userEvent.setup();
    const create = vi.spyOn(store, "createMeeting");
    const office = vi.spyOn(store, "fetchOffice");
    renderApp(OFFICE_PATH);
    await user.click(await screen.findByRole("button", { name: "회의 소집" }));
    const dialog = await screen.findByRole("dialog", { name: "회의 소집" });
    expect(within(dialog).getByText("0 / 4,000자")).toBeInTheDocument();
    expect(within(dialog).getByRole("radio", { name: /자동\(롤 규칙\) — 기획·디자인·프론트엔드·백엔드/ })).toBeChecked();

    await user.click(within(dialog).getByRole("button", { name: "소집" }));
    expect(
      await within(dialog).findByText("착수/계획·에스컬레이션 회의에는 안건 이슈나 안건 지시가 필요합니다"),
    ).toBeInTheDocument();
    expect(create).not.toHaveBeenCalled();

    await user.type(within(dialog).getByLabelText("안건 지시 (선택)"), "알림 설정 개편");
    expect(within(dialog).getByText("8 / 4,000자")).toBeInTheDocument();
    const before = office.mock.calls.length;
    await user.click(within(dialog).getByRole("button", { name: "소집" }));

    expect(await screen.findByText("착수/계획 회의를 소집했습니다")).toBeInTheDocument();
    expect(screen.getByText("참석: 기획봇, 디자인봇, 프론트봇, 백엔드봇")).toBeInTheDocument();
    expect(create).toHaveBeenCalledWith({
      type: "MEETING", projectId: "p1", agendaIssueKey: undefined, agenda: "알림 설정 개편", personaSlugs: undefined,
    });
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "회의 소집" })).not.toBeInTheDocument());
    await waitFor(() => expect(office.mock.calls.length).toBeGreaterThan(before));
  });

  it("같은 프로젝트에 활성 회의가 있으면 409 문구를 그대로 토스트로 보여 주고 모달은 남는다", async () => {
    const user = userEvent.setup();
    await store.createMeeting({ type: "RETRO", projectId: "p1" });
    renderApp(OFFICE_PATH);
    await user.click(await screen.findByRole("button", { name: "회의 소집" }));
    const dialog = await screen.findByRole("dialog", { name: "회의 소집" });
    await user.type(within(dialog).getByLabelText("안건 지시 (선택)"), "재소집");
    await user.click(within(dialog).getByRole("button", { name: "소집" }));
    expect(await screen.findByText("회의를 소집하지 못했습니다")).toBeInTheDocument();
    expect(screen.getByText("이 프로젝트에 이미 진행 중인 회의 run이 있습니다: projectId=p1")).toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: "회의 소집" })).toBeInTheDocument();
  });

  it("참석자 직접 고르기 — 아무도 안 고르면 막고, 고른 페르소나 slug만 보낸다", async () => {
    const user = userEvent.setup();
    const create = vi.spyOn(store, "createMeeting");
    renderApp(OFFICE_PATH);
    await user.click(await screen.findByRole("button", { name: "회의 소집" }));
    const dialog = await screen.findByRole("dialog", { name: "회의 소집" });
    await user.type(within(dialog).getByLabelText("안건 지시 (선택)"), "배포 장애 회고");
    await user.click(within(dialog).getByRole("radio", { name: "직접 고르기" }));
    const people = within(dialog).getByRole("group", { name: "참석할 팀원" });
    expect(within(people).getAllByRole("checkbox")).toHaveLength(6);

    await user.click(within(dialog).getByRole("button", { name: "소집" }));
    expect(await within(dialog).findByText("참석자를 한 명 이상 고르세요")).toBeInTheDocument();
    expect(create).not.toHaveBeenCalled();

    await user.click(within(people).getByRole("checkbox", { name: /^운영봇/ }));
    await user.click(within(people).getByRole("checkbox", { name: /^리뷰봇/ }));
    await user.click(within(dialog).getByRole("button", { name: "소집" }));
    await waitFor(() =>
      expect(create).toHaveBeenCalledWith(expect.objectContaining({ personaSlugs: ["ops-bot", "reviewer-bot"] })),
    );
    expect(await screen.findByText("참석: 운영봇, 리뷰봇")).toBeInTheDocument();
  });

  it("매니저 보고 — 자동 규칙은 매니저 1명, 안건 없이 보내고 서버 거부 문구를 그대로 토스트", async () => {
    const user = userEvent.setup();
    const create = vi.spyOn(store, "createMeeting");
    renderApp(OFFICE_PATH);
    await user.click(await screen.findByRole("button", { name: "회의 소집" }));
    const dialog = await screen.findByRole("dialog", { name: "회의 소집" });
    await user.click(within(dialog).getByRole("combobox", { name: "종류" }));
    await user.click(await screen.findByRole("option", { name: "매니저 보고" }));
    expect(within(dialog).getByRole("radio", { name: "자동(롤 규칙) — 매니저 롤 1명(단독 순찰)" })).toBeChecked();

    await user.click(within(dialog).getByRole("button", { name: "소집" }));
    expect(within(dialog).queryByText(/안건 이슈나 안건 지시가 필요합니다/)).not.toBeInTheDocument();
    await waitFor(() =>
      expect(create).toHaveBeenCalledWith({
        type: "MANAGER", projectId: "p1", agendaIssueKey: undefined, agenda: undefined, personaSlugs: undefined,
      }),
    );
    // 목업 6인에는 매니저가 없다 — 서버와 같은 문구
    expect(await screen.findByText("MANAGER 회의에 참석할 활성 페르소나가 없습니다")).toBeInTheDocument();

    // 직접 고르기에서 실무 롤을 고르면 클라가 막지 않고 서버 400 문구를 보여 준다
    await user.click(within(dialog).getByRole("radio", { name: "직접 고르기" }));
    await user.click(within(within(dialog).getByRole("group", { name: "참석할 팀원" })).getByRole("checkbox", { name: /^기획봇/ }));
    await user.click(within(dialog).getByRole("button", { name: "소집" }));
    expect(await screen.findByText("MANAGER run의 personaSlugs는 MANAGER 롤 페르소나 1명이어야 합니다")).toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: "회의 소집" })).toBeInTheDocument();
  });
});

describe("회의 소집 목업 — 서버 규칙 미러", () => {
  it("안건 규칙·이슈 존재·409, 회고는 안건 없이 전원·합성 키", async () => {
    await expect(store.createMeeting({ type: "ESCALATION", projectId: "p1" })).rejects.toThrow(
      "ESCALATION 회의에는 agendaIssueKey 또는 agenda가 필요합니다",
    );
    await expect(store.createMeeting({ type: "MEETING", projectId: "p1", agendaIssueKey: "NOPE-1" })).rejects.toThrow(
      "이슈를 찾을 수 없습니다: NOPE-1",
    );
    const retro = await store.createMeeting({ type: "RETRO", projectId: "p1" });
    expect(retro.run).toMatchObject({ type: "RETRO", status: "QUEUED", trigger: "USER", issueKey: "PROJECT-1" });
    expect(retro.attendees).toHaveLength(6);
    await expect(store.createMeeting({ type: "RETRO", projectId: "p1" })).rejects.toThrow(
      "이 프로젝트에 이미 진행 중인 회의 run이 있습니다: projectId=p1",
    );
    expect((await store.fetchAgentRuns({ size: 100 })).items.some((r) => r.id === retro.run.id && r.type === "RETRO")).toBe(true);
  });

  it("매니저 보고는 안건 없이 통과하지만 매니저 롤 1명만 — 실무 롤·여럿 지정은 서버 문구로 거부", async () => {
    await expect(store.createMeeting({ type: "MANAGER", projectId: "p1" })).rejects.toThrow(
      "MANAGER 회의에 참석할 활성 페르소나가 없습니다",
    );
    await expect(
      store.createMeeting({ type: "MANAGER", projectId: "p1", personaSlugs: ["planner-bot"] }),
    ).rejects.toThrow("MANAGER run의 personaSlugs는 MANAGER 롤 페르소나 1명이어야 합니다");
  });
});

/** P3g — 봇 클릭은 걸어가서 말 걸기. 개인 오피스는 대화 장면의 "개인 오피스 열기" 버튼으로 연다(스펙 §2.5) */
async function openPanelViaDialog(user: ReturnType<typeof userEvent.setup>, avatar: HTMLElement, name: string) {
  await user.click(avatar);
  const dialog = await screen.findByRole("dialog", { name: new RegExp(`^${name}(과|와) 대화$`) });
  await user.click(within(dialog).getByRole("button", { name: "개인 오피스 열기" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument(), { timeout: 3000 });
  return screen.findByRole("complementary", { name });
}

function reduceMotion() {
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    value: (query: string) => ({
      matches: query.includes("reduce"),
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      addListener: () => undefined,
      removeListener: () => undefined,
      onchange: null,
      dispatchEvent: () => false,
    }),
  });
}

describe("개인 오피스 패널", () => {
  beforeEach(reduceMotion);
  afterEach(() => {
    delete (window as { matchMedia?: unknown }).matchMedia;
  });

  it("아바타 → 대화 장면 → '개인 오피스 열기'로 비모달 패널이 열리고 제목으로 포커스, Esc로 닫고 그 봇 버튼으로 돌아간다", async () => {
    const user = userEvent.setup();
    renderApp(OFFICE_PATH);
    const avatar = await screen.findByRole("button", { name: /^백엔드봇, 백엔드, 차단됨/ });
    expect(avatar).toHaveAttribute("aria-haspopup", "dialog");
    const panel = await openPanelViaDialog(user, avatar, "백엔드봇");
    const title = within(panel).getByRole("heading", { level: 2, name: "백엔드봇" });
    await waitFor(() => expect(title).toHaveFocus());
    expect(within(panel).getByText("차단됨 — 다음 조치가 필요합니다.")).toBeInTheDocument();
    expect(within(panel).getByText("3회")).toBeInTheDocument();
    expect(await within(panel).findByRole("heading", { name: /오늘 한 일/ })).toBeInTheDocument();
    expect(within(panel).getByText("projectId=1 (검색어 생략)")).toBeInTheDocument();
    expect(within(panel).getByRole("heading", { name: /최근 실행/ })).toBeInTheDocument();

    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("complementary", { name: "백엔드봇" })).not.toBeInTheDocument());
    await waitFor(() => expect(avatar).toHaveFocus());
  });

  it("다른 봇과 대화해 '개인 오피스 열기'를 누르면 패널 내용만 바뀌고, 닫기 버튼으로도 닫힌다", async () => {
    const user = userEvent.setup();
    renderApp(OFFICE_PATH);
    // 운영봇은 원격 접속(AGP-63) — 워커 run이 없어 현재 작업 대신 원격 안내, 오늘 한 일은 외부 MCP 활동
    const remote = await openPanelViaDialog(user, await screen.findByRole("button", { name: /^운영봇, 운영, 원격 접속 중/ }), "운영봇");
    expect(within(remote).getByText("워커 실행 없이 외부 MCP로 원격 작업 중입니다")).toBeInTheDocument();
    expect(await within(remote).findByRole("heading", { name: /오늘 한 일/ })).toBeInTheDocument();

    const waiting = await openPanelViaDialog(user, screen.getByRole("button", { name: /^프론트봇, 프론트엔드, 승인 대기/ }), "프론트봇");
    expect(within(waiting).getByText("사람의 승인을 기다리고 있습니다.")).toBeInTheDocument();
    await user.click(within(waiting).getByRole("button", { name: "개인 오피스 닫기" }));
    await waitFor(() => expect(screen.queryByRole("complementary")).not.toBeInTheDocument());
  });
});

describe("팀 카드 토글", () => {
  it("팀 카드 탭은 ?view=team으로 남고, 6장 카드가 상태를 아이콘+텍스트로 보인다. 연 패널은 탭을 바꿔도 유지된다", async () => {
    const user = userEvent.setup();
    renderApp(OFFICE_PATH);
    await screen.findByRole("button", { name: /^기획봇/ });
    await user.click(screen.getByRole("tab", { name: "팀 카드" }));
    expect(screen.getByTestId("location")).toHaveTextContent(`${OFFICE_PATH}?view=team`);

    const cards = await screen.findAllByRole("article");
    expect(cards).toHaveLength(6);
    const backend = cards.find((c) => within(c).queryByRole("heading", { name: "백엔드봇" }))!;
    expect(within(backend).getByText("차단됨")).toBeInTheDocument();
    expect(within(backend).getByRole("link", { name: "ALM-5" })).toBeInTheDocument();
    expect(within(backend).getByText("오늘 $1.05")).toBeInTheDocument();
    const frontend = cards.find((c) => within(c).queryByRole("heading", { name: "프론트봇" }))!;
    expect(within(frontend).getByRole("button", { name: "승인 인박스" })).toBeInTheDocument();
    const ops = cards.find((c) => within(c).queryByRole("heading", { name: "운영봇" }))!;
    expect(within(ops).getByText("원격 접속 중 — 외부 MCP")).toBeInTheDocument();

    await user.click(within(ops).getByRole("button", { name: "운영봇 개인 오피스 열기" }));
    expect(await screen.findByRole("complementary", { name: "운영봇" })).toBeInTheDocument();
    await user.click(screen.getByRole("tab", { name: "사무실" }));
    expect(await screen.findByRole("region", { name: "AI 사무실 평면도" })).toBeInTheDocument();
    expect(screen.getByRole("complementary", { name: "운영봇" })).toBeInTheDocument();
    expect(screen.getByTestId("location")).toHaveTextContent(new RegExp(`${OFFICE_PATH}$`));
  });
});

describe("폴링 — 10초, 탭이 숨으면 멈춤", () => {
  function setHidden(hidden: boolean) {
    Object.defineProperty(document, "hidden", { configurable: true, get: () => hidden });
    document.dispatchEvent(new Event("visibilitychange"));
  }

  afterEach(() => {
    Object.defineProperty(document, "hidden", { configurable: true, get: () => false });
  });

  it("10초마다 조회하고, 숨겨지면 멈췄다가 다시 보이면 즉시 1회 조회 후 재개한다", async () => {
    vi.useFakeTimers();
    const spy = vi.spyOn(store, "fetchOffice");
    const { result, unmount } = renderHook(() => useOfficeData("p1", null));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(spy).toHaveBeenCalledTimes(1);
    expect(result.current.status).toBe("ready");

    await act(async () => {
      await vi.advanceTimersByTimeAsync(OFFICE_POLL_MS);
    });
    expect(spy).toHaveBeenCalledTimes(2);

    act(() => setHidden(true));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(OFFICE_POLL_MS * 3);
    });
    expect(spy).toHaveBeenCalledTimes(2);

    await act(async () => {
      setHidden(false);
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(spy).toHaveBeenCalledTimes(3);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(OFFICE_POLL_MS);
    });
    expect(spy).toHaveBeenCalledTimes(4);

    unmount();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(OFFICE_POLL_MS * 2);
    });
    expect(spy).toHaveBeenCalledTimes(4);
  });

  it("패널이 열려 있으면 활동도 같은 타이머로 함께 조회하고, 이후 실패는 마지막 데이터를 유지한다(stale)", async () => {
    vi.useFakeTimers();
    const office = vi.spyOn(store, "fetchOffice");
    const activity = vi.spyOn(store, "fetchPersonaActivity");
    const { result } = renderHook(() => useOfficeData("p1", "104"));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(result.current.activityStatus).toBe("ready");
    const before = activity.mock.calls.length;

    office.mockRejectedValueOnce(new Error("503"));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(OFFICE_POLL_MS);
    });
    expect(activity.mock.calls.length).toBe(before + 1);
    expect(result.current.stale).toBe(true);
    expect(result.current.office?.personas).toHaveLength(6);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(OFFICE_POLL_MS);
    });
    expect(result.current.stale).toBe(false);
  });
});

describe("안건 이슈 없는 회의 run — 합성 키 가드", () => {
  beforeEach(reduceMotion);
  afterEach(() => {
    delete (window as { matchMedia?: unknown }).matchMedia;
  });

  it("말풍선은 회의 라벨, 접근 이름은 '프로젝트 전반', 개인 오피스 현재 작업은 이슈 링크 없음", async () => {
    const user = userEvent.setup();
    const base = await store.fetchOffice("p1");
    vi.spyOn(store, "fetchOffice").mockResolvedValue({
      ...base,
      activeMeeting: null,
      personas: base.personas.map((p) =>
        p.id === "101"
          ? // 전달 대기 지시(P4b 목업 시드)는 이 테스트의 관심사가 아니다 — 접근 이름 끝을 합성 키 표기로 고정
            { ...p, currentRun: { ...p.currentRun!, type: "RETRO", issueKey: "PROJECT-1", pendingDirectiveCount: 0 }, lastActivity: null }
          : p,
      ),
    });
    renderApp(OFFICE_PATH);
    const avatar = await screen.findByRole("button", { name: /^기획봇, 기획, 작업 중, 회고 회의 프로젝트 전반 — / });
    expect(screen.getByTestId("office-bubble-101")).toHaveTextContent(/^회고 회의$/);
    expect(screen.queryByText("PROJECT-1")).not.toBeInTheDocument();

    const panel = await openPanelViaDialog(user, avatar, "기획봇");
    expect(within(panel).getByText("프로젝트 전반")).toBeInTheDocument();
    expect(within(panel).queryByRole("link", { name: "PROJECT-1" })).not.toBeInTheDocument();
  });
});
