import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useLocation } from "react-router";
import { ToastProvider } from "@chanho/react";
import { App } from "../../../app/App";
import {
  __resetForTest,
  completeSprint,
  getIssueByKey,
  listIssues,
  moveIssue,
  setProjectCustom,
  updateProjectCustomSettings,
} from "../store/jiraStore";

/** 현재 pathname을 노출하는 테스트 프로브 */
function LocationProbe() {
  const location = useLocation();
  return <div data-testid="location">{location.pathname}</div>;
}

// 라우트·모달이 lazy 청크라 전체 스위트 병렬 실행에서 첫 테스트가 콜드 변환에 findBy 한도(5초)를 다 써
// 스켈레톤("… 불러오는 중")에 머무른다 — 청크를 미리 받아 둔다(AiOffice·Dashboards 테스트와 같은 방식)
beforeAll(async () => {
  // 보드 + 활성 스프린트가 없을 때 이동하는 백로그(이동은 startTransition이라 lazy 화면이 와야 위치가 바뀐다)
  await Promise.all([import("./BoardPage"), import("./BacklogPage")]);
}, 60_000);

function renderBoard(initialPath = "/projects/p1/board") {
  return render(
    <ToastProvider>
      <MemoryRouter initialEntries={[initialPath]}>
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

describe("BoardPage", () => {
  it("활성 스프린트의 이슈만 상태별 3컬럼으로 렌더한다", async () => {
    renderBoard();

    // 컬럼별 카드 배치 (시드 기준)
    const todo = await screen.findByRole("region", { name: "할 일" });
    expect(within(todo).getByText("ALM-4")).toBeInTheDocument();
    expect(within(todo).getByText("ALM-5")).toBeInTheDocument();

    const inprogress = screen.getByRole("region", { name: "진행 중" });
    expect(within(inprogress).getByText("ALM-2")).toBeInTheDocument();
    expect(within(inprogress).getByText("ALM-3")).toBeInTheDocument();

    const done = screen.getByRole("region", { name: "완료" });
    expect(within(done).getByText("ALM-1")).toBeInTheDocument();

    // 백로그 이슈(sprintId=null)는 보드에 없다
    expect(screen.queryByText("ALM-6")).not.toBeInTheDocument();
    expect(screen.queryByText("ALM-7")).not.toBeInTheDocument();
    expect(screen.queryByText("ALM-8")).not.toBeInTheDocument();

    // 카드 구성: 제목 · 우선순위 아이콘(접근성 이름은 남는다) · 담당자 Avatar
    expect(within(todo).getByText("백로그 화면 구현")).toBeInTheDocument(); // ALM-4 제목
    // 우선순위 레지스트리는 비동기 로드 — 로드 전엔 Lozenge 폴백이라 아이콘을 기다린다
    expect(await within(todo).findByRole("img", { name: "우선순위: 보통" })).toBeInTheDocument(); // ALM-4 medium
    expect(within(todo).getByRole("img", { name: "우선순위: 낮음" })).toBeInTheDocument(); // ALM-5 low
    expect(within(todo).getByRole("img", { name: "박준영" })).toBeInTheDocument(); // ALM-4 담당자
    expect(within(done).getByRole("img", { name: "우선순위: 높음" })).toBeInTheDocument(); // ALM-1 high
  });

  it("컬럼 머리글이 상태 이름을 읽어 주는 아이콘(글리프)을 갖는다 — 색 단독 구분 금지", async () => {
    renderBoard();
    const todo = await screen.findByRole("region", { name: "할 일" });
    // 이름은 머리글 텍스트가 갖고, 글리프는 카테고리 색 클래스로만 색을 받는다
    const glyph = within(todo).getByRole("img", { name: "상태: 할 일" });
    expect(glyph).toHaveClass("status-glyph", "is-neutral");
    expect(within(screen.getByRole("region", { name: "진행 중" })).getByRole("img", {
      name: "상태: 진행 중",
    })).toHaveClass("is-info");
    expect(within(screen.getByRole("region", { name: "완료" })).getByRole("img", {
      name: "상태: 완료",
    })).toHaveClass("is-success");
  });

  it("커스텀 워크플로 상태는 보드에 컬럼으로 나타나고 그 상태의 카드가 담긴다", async () => {
    // 커스텀 전환 후 진행 중 카테고리에 "코드 리뷰" 상태 추가, ALM-2를 그 상태로 이동
    await setProjectCustom("p1", true);
    await updateProjectCustomSettings("p1", {
      statuses: [
        { id: "todo", name: "할 일", category: "todo", order: 1 },
        { id: "inprogress", name: "진행 중", category: "inprogress", order: 2 },
        { id: "review", name: "코드 리뷰", category: "inprogress", order: 3 },
        { id: "done", name: "완료", category: "done", order: 4 },
      ],
      enabledTypes: ["task", "story", "bug", "epic", "subtask"], enabledPriorities: ["highest", "high", "medium", "low", "lowest"], defaultPriority: "medium",
    });
    const issue = await getIssueByKey("ALM-2");
    await moveIssue(issue!.id, { status: "review" });

    renderBoard();
    const review = await screen.findByRole("region", { name: "코드 리뷰" });
    expect(within(review).getByText("ALM-2")).toBeInTheDocument();
    // 원래 진행 중 컬럼에는 ALM-3만 남는다
    const inprogress = screen.getByRole("region", { name: "진행 중" });
    expect(within(inprogress).getByText("ALM-3")).toBeInTheDocument();
    expect(within(inprogress).queryByText("ALM-2")).not.toBeInTheDocument();
  });

  it("활성 스프린트가 없으면 백로그로 유도하는 EmptyState를 보여준다", async () => {
    const user = userEvent.setup();
    await completeSprint("s1"); // 시드의 활성 스프린트를 종료시킨다 (첫 호출이 시드도 생성)
    renderBoard();

    const heading = await screen.findByRole("heading", { name: "진행 중인 스프린트가 없습니다" });
    // 빈 상태 그림 — DS EmptyState 기본 타일 안에 스프린트(타이머) 아이콘
    expect(heading.parentElement!.querySelector("[data-empty-tile] svg.lucide-timer")).not.toBeNull();
    // 컬럼은 렌더되지 않는다 — 컬럼 하단 인라인 만들기도 없으니 어디서 만드는지 안내한다(지라 "Get started in the backlog")
    expect(screen.queryByRole("region", { name: "할 일" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "이슈 만들기" })).not.toBeInTheDocument();
    expect(screen.getByText("이슈 만들기와 스프린트 계획은 백로그에서 합니다. 스프린트를 시작하면 보드가 열립니다.")).toBeInTheDocument();

    // EmptyState의 주요 액션 버튼을 누르면 백로그로 이동한다
    await user.click(screen.getByRole("button", { name: "백로그로 이동" }));
    await waitFor(() => {
      expect(screen.getByTestId("location")).toHaveTextContent("/projects/p1/backlog");
    });
  });
});

describe("보드 컬럼 인라인 생성", () => {
  it("'+ 이슈 만들기'로 해당 컬럼(상태)·활성 스프린트에 이슈가 생긴다", async () => {
    const user = userEvent.setup();
    renderBoard();

    const inprogress = await screen.findByRole("region", { name: "진행 중" });
    await user.click(within(inprogress).getByRole("button", { name: "이슈 만들기" }));
    await user.type(
      within(inprogress).getByLabelText("진행 중 컬럼에 이슈 만들기"),
      "인라인 생성 이슈",
    );
    await user.click(within(inprogress).getByRole("button", { name: "만들기" }));

    // 진행 중 컬럼에 새 카드(ALM-9)가 나타난다
    expect(await within(screen.getByTestId("board-column-inprogress")).findByText("ALM-9"))
      .toBeInTheDocument();
    expect(
      within(screen.getByTestId("board-column-inprogress")).getByText("인라인 생성 이슈"),
    ).toBeInTheDocument();
  });

  it("폼을 연 사이 스프린트가 끝났으면 끝난 스프린트에 만들지 않고 이유를 알린 뒤 백로그 안내로 바뀐다", async () => {
    const user = userEvent.setup();
    renderBoard();
    const todo = await screen.findByRole("region", { name: "할 일" });
    await user.click(within(todo).getByRole("button", { name: "이슈 만들기" }));
    await user.type(within(todo).getByLabelText("할 일 컬럼에 이슈 만들기"), "늦은 이슈");

    // 다른 탭·사용자가 스프린트를 완료했다 — 이 보드는 아직 모른다
    await completeSprint("s1");
    await user.click(within(todo).getByRole("button", { name: "만들기" }));

    expect((await screen.findAllByText("진행 중인 스프린트가 없어 보드에서 만들 수 없습니다")).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/'늦은 이슈'은\(는\) 만들지 않았습니다/).length).toBeGreaterThan(0);
    expect(
      await screen.findByRole("heading", { name: "진행 중인 스프린트가 없습니다" }),
    ).toBeInTheDocument();
    expect((await listIssues("p1")).some((issue) => issue.title === "늦은 이슈")).toBe(false);
  });
});

describe("보드 툴바 스프린트 완료", () => {
  it("스크럼 보드에서 스프린트를 완료하면 컬럼이 EmptyState로 바뀐다", async () => {
    const user = userEvent.setup();
    renderBoard();
    await screen.findByRole("region", { name: "할 일" });

    await user.click(screen.getByRole("button", { name: "스프린트 완료" }));
    const dialog = await screen.findByRole("dialog", { name: "스프린트 완료" });
    // 미완료 건수는 보드 필터가 아니라 스프린트 전체 기준 (시드 s1: ALM-1만 완료)
    expect(dialog).toHaveTextContent("미완료 이슈 4건");
    await user.click(within(dialog).getByRole("button", { name: "완료 처리" }));

    expect(
      await screen.findByRole("heading", { name: "진행 중인 스프린트가 없습니다" }),
    ).toBeInTheDocument();
  });

  it("칸반 보드에는 스프린트 완료 버튼이 없다", async () => {
    renderBoard("/projects/p1/boards/b2");
    await screen.findByText("백엔드 팀", { selector: ".board-name" });
    expect(screen.queryByRole("button", { name: "스프린트 완료" })).not.toBeInTheDocument();
  });
});

describe("보드 퀵 필터바", () => {
  it("담당자 아바타 토글로 해당 담당자 카드만 남는다", async () => {
    const user = userEvent.setup();
    renderBoard();
    await screen.findByRole("region", { name: "할 일" });

    // 시드 s1: 박준영 담당 = ALM-4 하나
    await user.click(screen.getByRole("button", { name: "담당자 박준영" }));
    await waitFor(() => {
      expect(screen.queryByText("ALM-2")).not.toBeInTheDocument();
    });
    expect(screen.getByText("ALM-4")).toBeInTheDocument();

    // 미지정까지 켜면 ALM-5도 함께
    await user.click(screen.getByRole("button", { name: "담당자 미지정" }));
    expect(await screen.findByText("ALM-5")).toBeInTheDocument();
  });

  it("검색으로 좁히고 초기화로 복원한다", async () => {
    const user = userEvent.setup();
    renderBoard();
    await screen.findByRole("region", { name: "할 일" });

    await user.type(screen.getByLabelText("보드 검색"), "칸반");
    await waitFor(() => {
      expect(screen.queryByText("ALM-4")).not.toBeInTheDocument();
    });
    expect(screen.getByText("ALM-2")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "필터 초기화" }));
    expect(await screen.findByText("ALM-4")).toBeInTheDocument();
    expect(screen.getByLabelText("보드 검색")).toHaveValue("");
  });
});

describe("보드 컬럼 WIP·설정 모달", () => {
  it("칸반 보드(b2)의 WIP 초과 컬럼이 danger 강조와 카운트를 보여준다", async () => {
    // 시드 b2: kanban·backend 라벨·진행 중 WIP 2 — backend 이슈 3개를 진행 중으로 만든다
    const { createIssue } = await import("../store/jiraStore");
    for (let i = 0; i < 3; i++) {
      await createIssue({
        projectId: "p1",
        title: `백엔드 진행 ${i}`,
        labels: ["backend"],
        status: "inprogress",
      });
    }
    renderBoard("/projects/p1/boards/b2");

    const column = await screen.findByTestId("board-column-inprogress");
    await waitFor(() => {
      expect(column).toHaveClass("is-over-wip");
    });
    expect(within(column).getByText("3/2")).toBeInTheDocument();
    expect(within(column).getByRole("img", { name: "WIP 제한 초과" })).toBeInTheDocument();
  });

  it("보드 설정에서 이름을 바꾸면 툴바에 반영된다", async () => {
    const user = userEvent.setup();
    renderBoard("/projects/p1/boards/b2");
    await screen.findByText("백엔드 팀", { selector: ".board-name" });

    await user.click(screen.getByRole("button", { name: "보드 메뉴" }));
    await user.click(await screen.findByRole("menuitem", { name: "보드 설정" }));
    const dialog = await screen.findByRole("dialog", { name: "보드 설정" });
    expect(dialog).toHaveAccessibleDescription("보드에 표시할 이슈와 열 구성을 관리합니다");

    const nameField = within(dialog).getByLabelText("보드 이름");
    await user.clear(nameField);
    await user.type(nameField, "백엔드 파이프라인");
    await user.click(within(dialog).getByRole("button", { name: "변경 사항 저장" }));

    expect(
      await screen.findByText("백엔드 파이프라인", { selector: ".board-name" }),
    ).toBeInTheDocument();
  });

  it("보드를 삭제하면 기본 보드로 이동한다", async () => {
    const user = userEvent.setup();
    renderBoard("/projects/p1/boards/b2");
    await screen.findByText("백엔드 팀", { selector: ".board-name" });

    await user.click(screen.getByRole("button", { name: "보드 메뉴" }));
    await user.click(await screen.findByRole("menuitem", { name: "보드 설정" }));
    const dialog = await screen.findByRole("dialog", { name: "보드 설정" });
    await user.click(within(dialog).getByRole("button", { name: "보드 삭제" }));

    const confirm = await screen.findByRole("dialog", { name: "보드 삭제" });
    await user.click(within(confirm).getByRole("button", { name: "삭제" }));

    await waitFor(() => {
      expect(screen.getByTestId("location")).toHaveTextContent("/projects/p1/boards/b1");
    });
  });
});

describe("담당자 스윔레인", () => {
  it("그룹=담당자 전환 시 담당자 밴드가 렌더되고 미지정이 마지막이다", async () => {
    const user = userEvent.setup();
    renderBoard();
    await screen.findByRole("region", { name: "할 일" });

    await user.click(screen.getByRole("combobox", { name: "그룹" }));
    await user.click(await screen.findByRole("option", { name: "담당자별" }));

    // 시드 s1: 김찬호(ALM-1,3) 이서연(ALM-2) 박준영(ALM-4) 미지정(ALM-5)
    const bands = await screen.findAllByRole("region", { name: /스윔레인/ });
    expect(bands.length).toBe(4);
    expect(bands[bands.length - 1]).toHaveAttribute("data-testid", "swimlane-unassigned");

    // 김찬호 밴드에는 김찬호 담당 이슈만
    const mine = screen.getByTestId("swimlane-u1");
    expect(within(mine).getByText("ALM-1")).toBeInTheDocument();
    expect(within(mine).getByText("ALM-3")).toBeInTheDocument();
    expect(within(mine).queryByText("ALM-2")).not.toBeInTheDocument();

    // 미지정 밴드
    expect(within(screen.getByTestId("swimlane-unassigned")).getByText("ALM-5")).toBeInTheDocument();

    // 그룹 해제 → 단일 3컬럼 복귀
    await user.click(screen.getByRole("combobox", { name: "그룹" }));
    await user.click(await screen.findByRole("option", { name: "그룹 없음" }));
    await waitFor(() => {
      expect(screen.queryByTestId("swimlane-u1")).not.toBeInTheDocument();
    });
  });
});

describe("카드 에픽 태그", () => {
  it("에픽 자식 카드(ALM-2)에 부모 에픽 이름 Lozenge가 보인다", async () => {
    renderBoard();
    // ALM-2(스토리, parent=에픽 ALM-4 "백로그 화면 구현")는 진행 중 컬럼
    const inprogress = await screen.findByTestId("board-column-inprogress");
    expect(
      await within(inprogress).findByText("백로그 화면 구현"),
    ).toBeInTheDocument(); // 에픽 태그 (i4 카드 자체는 todo 컬럼에 있다)
  });
});

describe("에픽 스윔레인", () => {
  it("그룹=에픽별 전환 시 에픽 밴드에 자식만 모이고 '에픽 없음'이 마지막이다", async () => {
    const user = userEvent.setup();
    renderBoard();
    await screen.findByRole("region", { name: "할 일" });

    await user.click(screen.getByRole("combobox", { name: "그룹" }));
    await user.click(await screen.findByRole("option", { name: "에픽별" }));

    // 시드: 에픽 ALM-4(i4)의 자식 = ALM-2
    const epicBand = await screen.findByTestId("swimlane-i4");
    expect(within(epicBand).getByText("ALM-2")).toBeInTheDocument();
    expect(within(epicBand).queryByText("ALM-3")).not.toBeInTheDocument();

    const bands = screen.getAllByRole("region", { name: /스윔레인/ });
    expect(bands[bands.length - 1]).toHaveAttribute("data-testid", "swimlane-noepic");
    // 에픽 카드 자신(ALM-4)은 '에픽 없음' 밴드에
    expect(within(screen.getByTestId("swimlane-noepic")).getByText("ALM-4")).toBeInTheDocument();
  });
});
