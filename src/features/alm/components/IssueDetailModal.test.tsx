import { beforeEach, describe, expect, it } from "vitest";
import { clearEditor, typeInEditor } from "./editor/editorTestUtils";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useLocation } from "react-router";
import { ToastProvider } from "@chanho/react";
import { App } from "../../../app/App";
import { __resetForTest, updateProjectMemberRole } from "../store/jiraStore";
// 지연 로드(lazy) 청크를 수집 시점에 미리 올린다 — 병렬 실행에서 첫 findBy가 청크 변환을 기다리다 한도를 넘지 않게
import "./IssueDetailModal";
import "../pages/BoardPage";

/** 현재 pathname+search를 노출하는 테스트 프로브 */
function LocationProbe() {
  const location = useLocation();
  return <div data-testid="location">{location.pathname + location.search}</div>;
}

function renderBoard(initialPath: string) {
  return render(
    <ToastProvider>
      <MemoryRouter initialEntries={[initialPath]}>
        <App />
        <LocationProbe />
      </MemoryRouter>
    </ToastProvider>,
  );
}

/** 상태 버튼(A2)으로 전환한다 — 목록은 팝오버(포털)라 screen에서 찾는다 */
async function chooseStatus(user: ReturnType<typeof userEvent.setup>, dialog: HTMLElement, name: string) {
  await user.click(within(dialog).getByRole("button", { name: /^상태: / }));
  await user.click(await screen.findByRole("menuitem", { name }));
}

beforeEach(() => {
  localStorage.clear();
  __resetForTest();
});

describe("IssueDetailModal 값 아이콘", () => {
  it("타입·상태·우선순위 Select는 옵션과 트리거 양쪽에 값 글리프를 그린다 (react 0.11.0)", async () => {
    const user = userEvent.setup();
    renderBoard("/projects/p1/board?issue=ALM-4"); // 시드: ALM-4 = 에픽, 할 일, 보통
    const dialog = await screen.findByRole("dialog", { name: "ALM-4" });

    // 상태 버튼(A2) — 지금 상태의 글리프 + 이름. 접근 이름은 "상태: 할 일"
    const statusTrigger = within(dialog).getByRole("button", { name: "상태: 할 일" });
    expect(await within(statusTrigger).findByTestId("status-glyph-todo")).toBeInTheDocument();

    // 전환 목록 — 항목마다 대상 상태 글리프 + 이름. 접근 이름은 전환 이름(기본 워크플로는 상태 이름)
    await user.click(statusTrigger);
    const doneOption = await screen.findByRole("menuitem", { name: "완료" });
    expect(within(doneOption).getByTestId("status-glyph-done")).toBeInTheDocument();
    await user.keyboard("{Escape}");

    const typeTrigger = within(dialog).getByRole("combobox", { name: "타입" });
    expect(await within(typeTrigger).findByTestId("type-glyph-epic")).toBeInTheDocument();
    await user.click(typeTrigger);
    const bugOption = await screen.findByRole("option", { name: "버그" });
    expect(within(bugOption).getByTestId("type-glyph-bug")).toBeInTheDocument();
    await user.keyboard("{Escape}");

    const priorityTrigger = within(dialog).getByRole("combobox", { name: "우선순위" });
    expect(await within(priorityTrigger).findByTestId("priority-glyph-medium")).toBeInTheDocument();
  });
});

describe("IssueDetailModal", () => {
  it("?issue= 쿼리로 모달이 열리고, 상태 변경이 Lozenge와 보드 카드에 반영된다", async () => {
    const user = userEvent.setup();
    renderBoard("/projects/p1/board?issue=ALM-4"); // 시드: ALM-4 = todo, 보통, 박준영

    const dialog = await screen.findByRole("dialog", { name: "ALM-4" });
    expect(within(dialog).getByRole("button", { name: "제목 편집" })).toHaveTextContent(
      "백로그 화면 구현",
    );
    expect(within(dialog).getByRole("button", { name: "상태: 할 일" })).toBeInTheDocument();
    expect(within(dialog).getByLabelText("설명")).toBeInTheDocument();

    // 상태 Select: 할 일 → 완료
    await chooseStatus(user, dialog, "완료");

    // 모달 Lozenge 반영
    await waitFor(() => {
      expect(within(dialog).getByRole("button", { name: "상태: 완료" })).toBeInTheDocument();
    });
    // 모달을 연 채로 보드 카드가 완료 컬럼으로 이동 (모달 뒤 보드는 aria-hidden이라 testid로 조회)
    await waitFor(() => {
      expect(within(screen.getByTestId("board-column-done")).getByText("ALM-4")).toBeInTheDocument();
    });
    expect(
      within(screen.getByTestId("board-column-todo")).queryByText("ALM-4"),
    ).not.toBeInTheDocument();
  }, 30_000); // 모달 열기 + 상태 전환 + 보드 카드 반영 확인 — 병렬 워커 부하에서 기본 15s를 넘긴다

  it("제목 인라인 편집(InlineEdit): 클릭 → 입력 → Enter로 저장하고 보드 카드에도 반영된다", async () => {
    const user = userEvent.setup();
    renderBoard("/projects/p1/board?issue=ALM-4");

    const dialog = await screen.findByRole("dialog", { name: "ALM-4" });
    await user.click(within(dialog).getByRole("button", { name: "제목 편집" }));
    const field = within(dialog).getByLabelText("제목");
    await user.clear(field);
    await user.type(field, "백로그 화면 구현 (2차){Enter}");

    // 보기 모드로 복귀하고 저장된 제목을 보여준다
    await waitFor(() => {
      expect(within(dialog).getByRole("button", { name: "제목 편집" })).toHaveTextContent(
        "백로그 화면 구현 (2차)",
      );
    });
    // 보드 카드에도 반영
    await waitFor(() => {
      expect(
        within(screen.getByTestId("board-column-todo")).getByText("백로그 화면 구현 (2차)"),
      ).toBeInTheDocument();
    });
  });

  it("보드 카드를 클릭하면 ?issue= 쿼리와 함께 모달이 열린다", async () => {
    const user = userEvent.setup();
    renderBoard("/projects/p1/board");

    const todo = await screen.findByRole("region", { name: "할 일" });
    await user.click(within(todo).getByText("백로그 화면 구현"));

    expect(await screen.findByRole("dialog", { name: "ALM-4" })).toBeInTheDocument();
    // /board → 기본 보드(/boards/b1) redirect 후에도 ?issue 쿼리는 보존된다
    expect(screen.getByTestId("location")).toHaveTextContent("/projects/p1/boards/b1?issue=ALM-4");
  });

  it("모달을 닫으면 ?issue 쿼리가 제거된다", async () => {
    const user = userEvent.setup();
    renderBoard("/projects/p1/board?issue=ALM-4");

    const dialog = await screen.findByRole("dialog", { name: "ALM-4" });
    await user.click(within(dialog).getByRole("button", { name: "닫기" }));

    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });
    expect(screen.getByTestId("location")).toHaveTextContent(/\/projects\/p1\/boards\/b1$/);
  });

  it("미존재 이슈 키로 공유된 URL을 열면 모달을 열지 않고 쿼리를 제거한다", async () => {
    renderBoard("/projects/p1/board?issue=NOPE-999");

    // 모달이 열리지 않음 (로드 실패 시 getIssueByKey는 null 반환 → 모달 렌더 안 함)
    await waitFor(
      () => {
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      },
      { timeout: 3000 },
    );

    // URL에서 ?issue 쿼리가 제거됨 (onClose → setSearchParams)
    await waitFor(
      () => {
        expect(screen.getByTestId("location")).toHaveTextContent(/\/projects\/p1\/boards\/b1$/);
      },
      { timeout: 3000 },
    );
  });
});

describe("IssueDetailModal 코멘트/활동 탭 (W3)", () => {
  it("코멘트 탭: 시드 코멘트가 작성자 이름과 함께 보이고, 작성하면 목록에 반영된다", async () => {
    const user = userEvent.setup();
    renderBoard("/projects/p1/board?issue=ALM-2"); // 시드: 코멘트 2개 (김찬호/이서연)

    const dialog = await screen.findByRole("dialog", { name: "ALM-2" });
    // 코멘트 탭이 기본 활성 (첫 항목)
    expect(await within(dialog).findByRole("tab", { name: "코멘트 (2)" })).toBeInTheDocument();
    const comments = within(dialog).getByTestId("issue-comments");
    expect(
      within(comments).getByText("드래그 라이브러리는 @dnd-kit로 확정했습니다."),
    ).toBeInTheDocument();
    expect(within(comments).getByText("이서연")).toBeInTheDocument();

    // 작성 → 현재 유저(김찬호) 명의로 목록에 추가, 입력 초기화
    typeInEditor("코멘트", "리뷰 완료했습니다");
    await user.click(within(comments).getByRole("button", { name: "코멘트 남기기" }));
    expect(await within(comments).findByText("리뷰 완료했습니다")).toBeInTheDocument();
    expect(within(comments).getAllByText("김찬호")).toHaveLength(2); // 시드 1 + 새 코멘트
    expect(within(comments).getByRole("textbox", { name: "코멘트" })).toHaveTextContent("");
  });

  it("빈 코멘트 제출은 스토어가 거부하고 danger Toast를 보여준다", async () => {
    const user = userEvent.setup();
    renderBoard("/projects/p1/board?issue=ALM-4");

    const dialog = await screen.findByRole("dialog", { name: "ALM-4" });
    const comments = await within(dialog).findByTestId("issue-comments");
    await user.click(within(comments).getByRole("button", { name: "코멘트 남기기" }));

    expect(await screen.findByText("코멘트 내용을 입력하세요")).toBeInTheDocument();
  });

  it("활동 탭: 상태 변경이 유저 이름과 함께 자동 로그로 보인다", async () => {
    const user = userEvent.setup();
    renderBoard("/projects/p1/board?issue=ALM-4"); // 시드: todo

    const dialog = await screen.findByRole("dialog", { name: "ALM-4" });
    // 상태 변경 (활동로그는 스토어 부수효과로 기록된다)
    await chooseStatus(user, dialog, "완료");
    await waitFor(() => {
      expect(within(dialog).getByRole("button", { name: "상태: 완료" })).toBeInTheDocument();
    });

    // 활동 탭으로 전환 → created + status 로그가 시간순으로 보인다
    await user.click(within(dialog).getByRole("tab", { name: "활동" }));
    const activity = await within(dialog).findByTestId("issue-activity");
    expect(within(activity).getByText("이슈 생성")).toBeInTheDocument();
    expect(within(activity).getByText(/할 일 → 완료/)).toBeInTheDocument();
    // actor는 유저 이름으로 표시 (u1 = 김찬호)
    expect(within(activity).getAllByText("김찬호").length).toBeGreaterThanOrEqual(2);
  });

  it("빈 제목은 저장하지 않고 기존 제목을 유지한다 (InlineEdit)", async () => {
    const user = userEvent.setup();
    renderBoard("/projects/p1/board?issue=ALM-4");

    const dialog = await screen.findByRole("dialog", { name: "ALM-4" });
    await user.click(within(dialog).getByRole("button", { name: "제목 편집" }));
    await user.clear(within(dialog).getByLabelText("제목"));
    await user.keyboard("{Enter}"); // 빈 값 저장 시도 → InlineEdit이 무시한다

    // 저장되지 않고 기존 제목으로 복귀
    await waitFor(() => {
      expect(within(dialog).getByRole("button", { name: "제목 편집" })).toHaveTextContent(
        "백로그 화면 구현",
      );
    });
  });
});

describe("IssueDetailModal 확장 (마감일·라벨·생성/수정일·삭제)", () => {
  it("마감일을 입력하면 저장되고, 지우면 미지정으로 돌아간다", async () => {
    renderBoard("/projects/p1/board?issue=ALM-4");

    const dialog = await screen.findByRole("dialog", { name: "ALM-4" });
    const due = within(dialog).getByLabelText("마감일");
    fireEvent.change(due, { target: { value: "2026-08-01" } });

    expect(await screen.findByText("마감일을 저장했습니다")).toBeInTheDocument();
    expect(within(dialog).getByLabelText("마감일")).toHaveValue("2026-08-01");
  });

  it("라벨을 추가하고 제거할 수 있다", async () => {
    const user = userEvent.setup();
    renderBoard("/projects/p1/board?issue=ALM-4"); // 시드: 라벨 없음

    const dialog = await screen.findByRole("dialog", { name: "ALM-4" });
    await user.type(within(dialog).getByLabelText("라벨 추가"), "urgent{Enter}");
    expect(await within(dialog).findByText("urgent")).toBeInTheDocument();

    await user.click(within(dialog).getByRole("button", { name: "urgent 태그 제거" }));
    await waitFor(() => {
      expect(within(dialog).queryByText("urgent")).not.toBeInTheDocument();
    });
  });

  it("생성일과 수정일을 속성 패널에 표시한다", async () => {
    renderBoard("/projects/p1/board?issue=ALM-4");

    const dialog = await screen.findByRole("dialog", { name: "ALM-4" });
    expect(within(dialog).getByText("생성일")).toBeInTheDocument();
    expect(within(dialog).getByText("수정일")).toBeInTheDocument();
  });

  it("이슈 삭제: 확인 모달을 거쳐 삭제하면 모달이 닫히고 보드에서 사라진다", async () => {
    const user = userEvent.setup();
    renderBoard("/projects/p1/board?issue=ALM-4");

    const dialog = await screen.findByRole("dialog", { name: "ALM-4" });
    await user.click(within(dialog).getByRole("button", { name: "이슈 삭제" }));

    const confirm = await screen.findByRole("dialog", { name: "이슈 삭제" });
    await user.click(within(confirm).getByRole("button", { name: "삭제" }));

    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });
    expect(
      within(screen.getByTestId("board-column-todo")).queryByText("ALM-4"),
    ).not.toBeInTheDocument();
  });
});

describe("IssueDetailModal 댓글 수정/삭제", () => {
  it("수정은 본인 댓글에만, 삭제는 프로젝트 관리자에게 모든 댓글에 보인다 (시드: c1=김찬호 본인·관리자, c2=이서연)", async () => {
    renderBoard("/projects/p1/board?issue=ALM-2");

    const dialog = await screen.findByRole("dialog", { name: "ALM-2" });
    const comments = await within(dialog).findByTestId("issue-comments");
    expect(within(comments).getAllByRole("button", { name: "수정" })).toHaveLength(1);
    await waitFor(() => expect(within(comments).getAllByRole("button", { name: "삭제" })).toHaveLength(2));
  });

  it("관리자가 아니면 남의 댓글에는 삭제 버튼이 없다", async () => {
    await updateProjectMemberRole("p1", "u2", "admin");
    await updateProjectMemberRole("p1", "u1", "editor");
    renderBoard("/projects/p1/board?issue=ALM-2");

    const dialog = await screen.findByRole("dialog", { name: "ALM-2" });
    const comments = await within(dialog).findByTestId("issue-comments");
    expect(within(comments).getAllByRole("button", { name: "수정" })).toHaveLength(1);
    expect(within(comments).getAllByRole("button", { name: "삭제" })).toHaveLength(1);
  });

  it("본인 댓글을 수정하면 본문이 바뀌고 (수정됨) 표시가 붙는다", async () => {
    const user = userEvent.setup();
    renderBoard("/projects/p1/board?issue=ALM-2");

    const dialog = await screen.findByRole("dialog", { name: "ALM-2" });
    const comments = await within(dialog).findByTestId("issue-comments");
    await user.click(within(comments).getByRole("button", { name: "수정" }));

    expect(within(comments).getByRole("textbox", { name: "코멘트 수정" })).toBeInTheDocument();
    clearEditor("코멘트 수정");
    typeInEditor("코멘트 수정", "dnd-kit v6로 업그레이드했습니다.");
    await user.click(within(comments).getByRole("button", { name: "저장" }));

    expect(
      await within(comments).findByText("dnd-kit v6로 업그레이드했습니다."),
    ).toBeInTheDocument();
    expect(within(comments).getByText(/\(수정됨\)/)).toBeInTheDocument();
  });

  it("본인 댓글을 삭제하면 목록에서 사라진다", async () => {
    const user = userEvent.setup();
    // 편집자로 내려 본인 댓글에만 삭제 버튼이 있게 한다(관리자는 남의 댓글도 지운다)
    await updateProjectMemberRole("p1", "u2", "admin");
    await updateProjectMemberRole("p1", "u1", "editor");
    renderBoard("/projects/p1/board?issue=ALM-2");

    const dialog = await screen.findByRole("dialog", { name: "ALM-2" });
    const comments = await within(dialog).findByTestId("issue-comments");
    await user.click(within(comments).getByRole("button", { name: "삭제" }));

    await waitFor(() => {
      expect(
        within(comments).queryByText("드래그 라이브러리는 @dnd-kit로 확정했습니다."),
      ).not.toBeInTheDocument();
    });
    // 타인 댓글은 남아 있다
    expect(within(comments).getByText("컬럼 간 이동부터 붙여볼게요.")).toBeInTheDocument();
  });
});

describe("IssueDetailModal 이슈 관계", () => {
  it("차단됨 경고: ALM-2는 미완료 차단자(ALM-3)가 있어 danger Lozenge가 보인다", async () => {
    renderBoard("/projects/p1/board?issue=ALM-2");
    const dialog = await screen.findByRole("dialog", { name: "ALM-2" });
    expect(await within(dialog).findByTestId("issue-blocked-lozenge")).toHaveTextContent("차단됨");
  });

  it("에픽(ALM-4)의 하위 이슈 목록에 ALM-2가 보이고, 클릭하면 그 이슈 모달로 전환된다", async () => {
    const user = userEvent.setup();
    renderBoard("/projects/p1/board?issue=ALM-4");
    const dialog = await screen.findByRole("dialog", { name: "ALM-4" });

    const childrenSection = await within(dialog).findByTestId("issue-children");
    expect(within(childrenSection).getByText("ALM-2")).toBeInTheDocument();
    expect(within(childrenSection).getByText(/완료 0\/1/)).toBeInTheDocument();

    await user.click(within(childrenSection).getByText("칸반 보드 UI 구현"));
    expect(await screen.findByRole("dialog", { name: "ALM-2" })).toBeInTheDocument();
  });

  it("일반 이슈에서 하위 작업을 인라인 추가하면 목록에 나타난다", async () => {
    const user = userEvent.setup();
    renderBoard("/projects/p1/board?issue=ALM-1");
    const dialog = await screen.findByRole("dialog", { name: "ALM-1" });

    await user.click(within(dialog).getByRole("button", { name: "하위 이슈" }));
    await user.type(within(dialog).getByLabelText("하위 이슈 추가"), "세부 구현");
    await user.click(within(dialog).getByRole("button", { name: "추가" }));

    const childrenSection = within(dialog).getByTestId("issue-children");
    expect(await within(childrenSection).findByText("세부 구현")).toBeInTheDocument();
    expect(within(childrenSection).getByRole("img", { name: "하위 작업" })).toBeInTheDocument();
  });

  it("링크 섹션: 차단됨 그룹 표시, 링크 추가/제거", async () => {
    const user = userEvent.setup();
    renderBoard("/projects/p1/board?issue=ALM-2");
    const dialog = await screen.findByRole("dialog", { name: "ALM-2" });

    const linksSection = await within(dialog).findByTestId("issue-links");
    expect(within(linksSection).getByText("차단됨")).toBeInTheDocument();
    expect(within(linksSection).getByText("ALM-3")).toBeInTheDocument();

    // 관련 링크 추가: ALM-2 ↔ ALM-5 — 폼은 기본 접힘이라 [+ 링크]로 먼저 편다
    await user.click(within(linksSection).getByRole("button", { name: "링크" }));
    await user.click(within(linksSection).getByRole("combobox", { name: "종류" }));
    await user.click(await screen.findByRole("option", { name: "관련됨" }));
    await user.click(within(linksSection).getByRole("combobox", { name: "대상 이슈" }));
    await user.click(await screen.findByRole("option", { name: /ALM-5/ }));
    await user.click(within(linksSection).getByRole("button", { name: "링크 추가" }));

    expect(
      await within(linksSection).findByText("관련됨", { selector: ".issue-link-group-title" }),
    ).toBeInTheDocument();
    expect(within(linksSection).getByText("ALM-5")).toBeInTheDocument();

    // 차단 링크 제거 → 차단됨 그룹 사라짐
    await user.click(within(linksSection).getByRole("button", { name: "ALM-3 링크 제거" }));
    await waitFor(() => {
      expect(within(linksSection).queryByText("ALM-3")).not.toBeInTheDocument();
    });
  });

  it("상위 항목 Select로 에픽을 지정하면 상위 경로가 보이고, 에픽 모달에도 상위 항목 Select가 있다", async () => {
    const user = userEvent.setup();
    renderBoard("/projects/p1/board?issue=ALM-1");
    const dialog = await screen.findByRole("dialog", { name: "ALM-1" });

    await user.click(within(dialog).getByRole("combobox", { name: "상위 항목" }));
    await user.click(await screen.findByRole("option", { name: /ALM-4/ }));
    expect(await screen.findByText("상위 항목을 변경했습니다")).toBeInTheDocument();
    const path = await within(dialog).findByRole("navigation", { name: "상위 항목 경로" });
    expect(within(path).getByRole("button", { name: /ALM-4/ })).toBeInTheDocument();

    // 계층 깊이 제한 없음 — 에픽도 상위 항목을 가질 수 있다
    await user.click(within(path).getByRole("button", { name: /ALM-4/ }));
    const epicDialog = await screen.findByRole("dialog", { name: "ALM-4" });
    expect(within(epicDialog).getByRole("combobox", { name: "상위 항목" })).toBeInTheDocument();
  });

  it("하위의 하위: 하위 작업 아래에 또 하위 이슈를 만들면 상위 모달에 중첩 목록으로 보인다", async () => {
    const user = userEvent.setup();
    renderBoard("/projects/p1/board?issue=ALM-1");
    const dialog = await screen.findByRole("dialog", { name: "ALM-1" });
    await user.click(within(dialog).getByRole("button", { name: "하위 이슈" }));
    await user.type(within(dialog).getByLabelText("하위 이슈 추가"), "1단계");
    await user.click(within(dialog).getByRole("button", { name: "추가" }));
    const childrenSection = within(dialog).getByTestId("issue-children");
    await user.click(await within(childrenSection).findByText("1단계"));

    const childDialog = await screen.findByRole("dialog", { name: /ALM-\d+/ });
    await user.click(within(childDialog).getByRole("button", { name: "하위 이슈" }));
    await user.type(within(childDialog).getByLabelText("하위 이슈 추가"), "2단계");
    await user.click(within(childDialog).getByRole("button", { name: "추가" }));
    expect(await within(childDialog).findByText("2단계")).toBeInTheDocument();

    // 상위(ALM-1)로 돌아가면 1단계 아래 2단계가 중첩돼 보인다
    const path = within(childDialog).getByRole("navigation", { name: "상위 항목 경로" });
    await user.click(within(path).getByRole("button", { name: /ALM-1/ }));
    const parentDialog = await screen.findByRole("dialog", { name: "ALM-1" });
    const nested = await within(parentDialog).findByRole("list", { name: /의 하위 이슈$/ });
    expect(within(nested).getByText("2단계")).toBeInTheDocument();
  }, 30_000); // 4단계 모달 흐름 + 접힘 토글 2회 — 병렬 워커 부하에서 기본 15s를 넘긴다
});

describe("IssueDetailModal 해결", () => {
  it("완료 이슈에만 해결 Select가 보이고, 값을 바꾸면 저장된다", async () => {
    const user = userEvent.setup();
    renderBoard("/projects/p1/board?issue=ALM-1"); // 시드: 완료, 해결 = 완료됨

    const dialog = await screen.findByRole("dialog", { name: "ALM-1" });
    const select = within(dialog).getByRole("combobox", { name: "해결" });
    expect(select).toHaveTextContent("완료됨");

    await user.click(select);
    await user.click(await screen.findByRole("option", { name: "하지 않음" }));

    await waitFor(() => {
      expect(within(dialog).getByRole("combobox", { name: "해결" })).toHaveTextContent("하지 않음");
    });
  });

  it("완료가 아닌 이슈에는 해결 Select가 없고, 완료로 바꾸면 '완료됨'으로 나타난다", async () => {
    const user = userEvent.setup();
    renderBoard("/projects/p1/board?issue=ALM-5"); // 시드: 할 일

    const dialog = await screen.findByRole("dialog", { name: "ALM-5" });
    expect(within(dialog).queryByRole("combobox", { name: "해결" })).not.toBeInTheDocument();

    await chooseStatus(user, dialog, "완료");

    expect(await within(dialog).findByRole("combobox", { name: "해결" })).toHaveTextContent("완료됨");
  });

  it("해결일은 해결된 이슈에만 읽기 전용으로 선다", async () => {
    const user = userEvent.setup();
    renderBoard("/projects/p1/board?issue=ALM-5"); // 시드: 할 일 — 아직 해결 없음

    const dialog = await screen.findByRole("dialog", { name: "ALM-5" });
    expect(within(dialog).queryByText("해결일")).not.toBeInTheDocument();

    await chooseStatus(user, dialog, "완료");

    expect(await within(dialog).findByText("해결일")).toBeInTheDocument();
    // 편집 컨트롤이 아니라 값만 — 해결 시각은 서버가 찍는다
    expect(within(dialog).queryByRole("combobox", { name: "해결일" })).not.toBeInTheDocument();
  });
});

describe("IssueDetailModal 수정 버전", () => {
  it("수정 버전 Select에서 버전을 고르면 저장되고, 보관된 버전은 목록에 없다", async () => {
    const user = userEvent.setup();
    const { createVersion, archiveVersion, getIssueByKey } = await import("../store/jiraStore");
    await createVersion("p1", { name: "1.0" });
    const old = await createVersion("p1", { name: "0.9" });
    await archiveVersion(old.id);
    renderBoard("/projects/p1/board?issue=ALM-5");

    const dialog = await screen.findByRole("dialog", { name: "ALM-5" });
    await user.click(within(dialog).getByRole("combobox", { name: "수정 버전" }));
    expect(screen.queryByRole("option", { name: "0.9" })).not.toBeInTheDocument();
    await user.click(await screen.findByRole("option", { name: "1.0" }));

    await waitFor(async () => {
      expect((await getIssueByKey("ALM-5"))!.fixVersionId).not.toBeNull();
    });
  });
});

describe("IssueDetailModal 첨부", () => {
  it("파일을 올리면 목록에 나타나고, 삭제하면 사라진다", async () => {
    const user = userEvent.setup();
    renderBoard("/projects/p1/board?issue=ALM-5");

    const dialog = await screen.findByRole("dialog", { name: "ALM-5" });
    const section = within(dialog).getByRole("region", { name: "첨부" });
    // 목록은 비동기로 온다 — 로딩 문구 다음에 빈 상태가 나타난다
    expect(await within(section).findByText("첨부된 파일이 없습니다")).toBeInTheDocument();

    const input = within(section).getByLabelText("파일 올리기") as HTMLInputElement;
    await user.upload(input, new File(["hello"], "메모.txt", { type: "text/plain" }));

    const row = await within(section).findByText("메모.txt");
    expect(row.closest("li")).toHaveTextContent("5 B");

    await user.click(within(section).getByRole("button", { name: "메모.txt 삭제" }));
    await waitFor(() => {
      expect(within(section).queryByText("메모.txt")).not.toBeInTheDocument();
    });
  });
});

describe("IssueDetailModal 워크로그", () => {
  it("시드(ALM-2): 진행률 '기록 5h / 예상 8h', 워크로그 탭에 2건", async () => {
    const user = userEvent.setup();
    renderBoard("/projects/p1/board?issue=ALM-2");
    const dialog = await screen.findByRole("dialog", { name: "ALM-2" });

    const tracking = await within(dialog).findByTestId("issue-time-tracking");
    expect(tracking).toHaveTextContent("기록 5h / 예상 8h");

    await user.click(within(dialog).getByRole("tab", { name: "워크로그 (2)" }));
    const worklogs = within(dialog).getByTestId("issue-worklogs");
    expect(within(worklogs).getByText("컬럼 드래그 구현")).toBeInTheDocument();
    // u1은 프로젝트 관리자 — 본인 것과 남의 것 모두 삭제 버튼(서버 규칙: 작성자 또는 프로젝트 ADMIN)
    await waitFor(() => expect(within(worklogs).getAllByRole("button", { name: "워크로그 삭제" })).toHaveLength(2));
  });

  it("작업 시간을 기록하면 목록·탭 카운트·진행률이 갱신되고, 예상 초과 시 danger", async () => {
    const user = userEvent.setup();
    renderBoard("/projects/p1/board?issue=ALM-2");
    const dialog = await screen.findByRole("dialog", { name: "ALM-2" });

    await user.click(await within(dialog).findByRole("tab", { name: "워크로그 (2)" }));
    const worklogs = within(dialog).getByTestId("issue-worklogs");
    await user.type(within(worklogs).getByLabelText("시간 (h)"), "4");
    await user.type(within(worklogs).getByLabelText("메모"), "마무리 작업");
    await user.click(within(worklogs).getByRole("button", { name: "기록" }));

    expect(await within(dialog).findByRole("tab", { name: "워크로그 (3)" })).toBeInTheDocument();
    // 5+4=9h > 예상 8h → 초과 표시
    const tracking = within(dialog).getByTestId("issue-time-tracking");
    expect(tracking).toHaveTextContent("기록 9h / 예상 8h");
    expect(tracking.querySelector(".issue-time-label")).toHaveClass("is-over");
  });

  it("예상 시간을 바꾸면 저장된다 (blur)", async () => {
    const user = userEvent.setup();
    renderBoard("/projects/p1/board?issue=ALM-1"); // 예상 없음
    const dialog = await screen.findByRole("dialog", { name: "ALM-1" });

    const estimate = within(dialog).getByLabelText("예상 시간 (h)");
    await user.type(estimate, "6");
    await user.tab(); // blur → 저장
    expect(await screen.findByText("예상 시간을 저장했습니다")).toBeInTheDocument();
  });
});

describe("IssueDetailModal 관심 등록", () => {
  it("관심 버튼으로 워처가 되고 다시 누르면 빠진다", async () => {
    const user = userEvent.setup();
    renderBoard("/projects/p1/issues?issue=ALM-3");
    const dialog = await screen.findByRole("dialog");

    // 시드 이슈는 이력이 없어 워처가 비어 있다
    const button = await within(dialog).findByRole("button", { name: /관심 등록/ });
    expect(button).toHaveAttribute("aria-pressed", "false");
    await user.click(button);
    expect(await within(dialog).findByRole("button", { name: /관심 해제/ })).toHaveAttribute("aria-pressed", "true");
    expect(within(dialog).getByRole("button", { name: /관심 해제/ })).toHaveTextContent("1");
    await user.click(within(dialog).getByRole("button", { name: /관심 해제/ }));
    expect(await within(dialog).findByRole("button", { name: /관심 등록/ })).toHaveTextContent("0");
  });
});

describe("IssueDetailModal 담당자·워처 아바타", () => {
  it("담당자 필드에 얼굴이 붙고, 미지정으로 바꾸면 사라진다", async () => {
    const user = userEvent.setup();
    renderBoard("/projects/p1/issues?issue=ALM-4"); // 시드: ALM-4 담당자 = 박준영
    const dialog = await screen.findByRole("dialog");

    expect(within(dialog).getByRole("combobox", { name: "담당자" })).toHaveTextContent("박준영");
    expect(within(dialog).getByRole("img", { name: "박준영" })).toBeInTheDocument();

    await user.click(within(dialog).getByRole("combobox", { name: "담당자" }));
    await user.click(await screen.findByRole("option", { name: "미지정" }));

    await waitFor(() => {
      expect(within(dialog).queryByRole("img", { name: "박준영" })).not.toBeInTheDocument();
    });
    expect(within(dialog).getByRole("combobox", { name: "담당자" })).toHaveTextContent("미지정");
  });

  it("워처가 생기면 얼굴 스택이 붙고, 눌러 이름 목록을 볼 수 있다", async () => {
    const user = userEvent.setup();
    renderBoard("/projects/p1/issues?issue=ALM-3");
    const dialog = await screen.findByRole("dialog");

    // 워처가 없으면 스택도 없다
    await within(dialog).findByRole("button", { name: /관심 등록/ });
    expect(within(dialog).queryByRole("button", { name: /관찰자/ })).not.toBeInTheDocument();

    await user.click(within(dialog).getByRole("button", { name: /관심 등록/ }));

    const stack = await within(dialog).findByRole("button", { name: "관찰자 1명: 김찬호" });
    await user.click(stack);

    const menu = await screen.findByRole("menu");
    expect(within(menu).getByText("관찰자 1명")).toBeInTheDocument();
    expect(within(menu).getByRole("menuitem", { name: "김찬호" })).toBeInTheDocument();
  });
});

describe("IssueDetailModal Work 리디자인 (§6.6)", () => {
  it("하위 이슈 진행 막대(완료/전체)를 보여 주고, 삭제는 위험-보조 버튼이다(D7)", async () => {
    renderBoard("/projects/p1/board?issue=ALM-4"); // 시드: ALM-4의 하위 = ALM-2(진행 중)
    const dialog = await screen.findByRole("dialog", { name: "ALM-4" });

    const progress = await within(dialog).findByRole("progressbar", { name: "하위 이슈 완료 0/1" });
    expect(progress).toHaveAttribute("aria-valuenow", "0");

    const del = within(dialog).getByRole("button", { name: "이슈 삭제" });
    expect(del.className).toMatch(/danger-secondary|dangerSecondary/);
    expect(del.querySelector("svg")).not.toBeNull();
  });
});
