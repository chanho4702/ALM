import { useState } from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@chanho/react";
import type { WorkflowLayout, WorkflowStatus, WorkflowTransition } from "../store/types";
import { WorkflowCanvas } from "./WorkflowCanvas";
import {
  basicStatuses,
  releaseStatuses,
  releaseStyledTransitions,
  releaseTransitions,
} from "./workflow/__fixtures__/workflows";

/** 부모 화면(설정 폼)을 흉내낸다 — 초안을 들고 있고, Enter로 저장되면 알 수 있다 */
function Harness({
  statuses = releaseStatuses,
  initial,
  readOnly = false,
  onSubmit = () => {},
  onLayout,
  latest,
  initialLayout = {},
}: {
  statuses?: WorkflowStatus[];
  initial: WorkflowTransition[];
  readOnly?: boolean;
  onSubmit?: () => void;
  onLayout?: (layout: WorkflowLayout) => void;
  latest?: { current: WorkflowTransition[] };
  initialLayout?: WorkflowLayout;
}) {
  const [transitions, setTransitions] = useState(initial);
  const [layout, setLayout] = useState(initialLayout);
  if (latest) latest.current = transitions;
  return (
    <ToastProvider>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit();
        }}
      >
        <WorkflowCanvas
          statuses={statuses}
          transitions={transitions}
          layout={layout}
          readOnly={readOnly}
          onChange={setTransitions}
          onLayoutChange={(next) => {
            setLayout(next);
            onLayout?.(next);
          }}
        />
        <button type="submit">저장</button>
      </form>
    </ToastProvider>
  );
}

const pickFromList = (name: string) =>
  screen.getByRole("button", { name: new RegExp(`전이 ${name} 캔버스에서 보기$`) });
const of = (list: WorkflowTransition[], id: string) => list.find((t) => t.id === id)!;

async function choose(user: ReturnType<typeof userEvent.setup>, label: string, option: string | RegExp) {
  await user.click(screen.getByRole("combobox", { name: label }));
  await user.click(await screen.findByRole("option", { name: option }));
}

describe("워크플로 캔버스 — 고르고 읽기", () => {
  beforeEach(() => localStorage.clear());

  it("목록에서 전환을 고르면 출발·도착과 규칙을 문장으로 풀어 보여 준다", async () => {
    const user = userEvent.setup();
    render(<Harness initial={releaseTransitions} />);
    await user.click(pickFromList("배포 완료"));
    const panel = screen.getByRole("region", { name: "전환 배포 완료" });
    expect(within(panel).getByText("프로젝트 관리자만 이동할 수 있습니다")).toBeInTheDocument();
    expect(within(panel).getByText("이동하면 해결이 '완료됨' 값으로 바뀝니다")).toBeInTheDocument();
    expect(within(panel).getByRole("button", { name: "배포 대기" })).toBeInTheDocument();
    expect(pickFromList("배포 완료")).toHaveAttribute("aria-pressed", "true");
  });

  it("상태를 고르면 이어진 전환이 나오고, 전환을 누르면 그 전환으로 옮겨 간다", async () => {
    const user = userEvent.setup();
    render(<Harness initial={releaseTransitions} />);
    await user.click(pickFromList("QA 통과"));
    await user.click(within(screen.getByRole("region", { name: "전환 QA 통과" })).getByRole("button", { name: "QA 검증" }));
    const panel = screen.getByRole("region", { name: "상태 QA 검증" });
    // 배포 대기·개발 중 + 어디서나 취소
    expect(within(panel).getByText("여기서 바로 갈 수 있는 상태 3개")).toBeInTheDocument();
    expect(within(within(panel).getByRole("list", { name: "들어오는 전환" })).getAllByRole("listitem")).toHaveLength(1);
    await user.click(within(within(panel).getByRole("list", { name: "나가는 전환" })).getByRole("button", { name: /QA 반려/ }));
    expect(screen.getByRole("region", { name: "전환 QA 반려" })).toBeInTheDocument();
  });

  it("고르면 이어지지 않은 카드는 흐려지고, 캔버스 안에서 Esc를 누르면 풀린다", async () => {
    const user = userEvent.setup();
    const { container } = render(<Harness initial={releaseTransitions} />);
    const card = (id: string) => container.querySelector(`.react-flow__node[data-id="${id}"]`)!;
    await user.click(pickFromList("개발 착수"));
    expect(card("dev")).toHaveClass("is-active");
    expect(card("done")).toHaveClass("is-dim");
    screen.getByRole("button", { name: "패널 닫기" }).focus();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("region", { name: /^전환/ })).not.toBeInTheDocument();
    expect(card("done")).not.toHaveClass("is-dim");
    // 선 라벨을 누르면 초점이 문서에 남는다 — 그때도 Esc가 듣는다
    await user.click(container.querySelector(".workflow-label")!);
    expect(screen.getByRole("region", { name: /^전환/ })).toBeInTheDocument();
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(screen.queryByRole("region", { name: /^전환/ })).not.toBeInTheDocument();
  });

  it("상태 카드는 키보드로 닿고, 읽는 이름에 의미·전환 수가 들어 있다", () => {
    const { container } = render(<Harness initial={releaseTransitions} />);
    const card = container.querySelector('.react-flow__node[data-id="dev"]')!;
    expect(card).toHaveAttribute("tabindex", "0");
    expect(card.getAttribute("aria-label")).toContain("개발 중, 진행 중. 들어오는 전환 5개, 나가는 전환 2개");
  });

  it("범례는 그려진 종류와 태그만 보여 주고, 누르면 그것만 강조한다", async () => {
    const user = userEvent.setup();
    const { container } = render(<Harness initial={releaseStyledTransitions} />);
    const legend = screen.getByRole("group", { name: /^범례/ });
    expect(within(legend).getAllByRole("button").map((b) => b.textContent)).toEqual([
      "진행", "완료", "되돌리기", "다시 열기", "보류", "취소", "어디서나", "승인", "QA", "긴급",
    ]);
    const qa = within(legend).getByRole("button", { name: "태그 QA" });
    await user.click(qa);
    expect(qa).toHaveAttribute("aria-pressed", "true");
    const card = (id: string) => container.querySelector(`.react-flow__node[data-id="${id}"]`)!;
    expect(card("qa")).toHaveClass("is-active");
    expect(card("backlog")).toHaveClass("is-dim");
    await user.click(qa);
    expect(card("backlog")).not.toHaveClass("is-dim");
  });

  it("막힌 상태를 한 줄로 알리고 이름을 누르면 이유가 나온다. 전환이 없으면 경고하지 않는다", async () => {
    const user = userEvent.setup();
    const { unmount } = render(<Harness initial={releaseTransitions.filter((t) => t.id !== "t7" && t.id !== "t11")} />);
    expect(screen.getByText("점검할 상태 2개")).toBeInTheDocument();
    await user.click(within(screen.getByRole("status")).getByRole("button", { name: "배포 대기" }));
    expect(
      within(screen.getByRole("region", { name: "상태 배포 대기" })).getByText("들어오는 전환이 없습니다", { selector: ".workflow-panel-warning" }),
    ).toBeInTheDocument();
    unmount();
    render(<Harness initial={[]} statuses={basicStatuses} />);
    expect(screen.queryByText(/점검할 상태/)).not.toBeInTheDocument();
    expect(screen.getByText("전환을 정하지 않아 모든 상태로 자유롭게 이동합니다")).toBeInTheDocument();
  });

  it("읽기 전용에서도 고르고 읽을 수 있지만 고치는 도구는 없다", async () => {
    const user = userEvent.setup();
    render(<Harness initial={releaseStyledTransitions} readOnly />);
    await user.click(pickFromList("리뷰 승인"));
    const panel = screen.getByRole("region", { name: "전환 리뷰 승인" });
    expect(within(panel).getByText("편집 권한이 있는 사람만 이동할 수 있습니다")).toBeInTheDocument();
    expect(within(panel).getByText("승인")).toBeInTheDocument();
    expect(within(panel).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(panel).queryByRole("button", { name: /삭제|뒤집기|편집/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "자동 배치" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "그림으로 저장" })).toBeInTheDocument();
  });

  it("전체 화면으로 열고 닫으면 초점이 연 버튼으로 돌아온다. Esc는 고른 것부터 푼다", async () => {
    const user = userEvent.setup();
    render(<Harness initial={releaseTransitions} />);
    await user.click(pickFromList("개발 착수"));
    await user.click(screen.getByRole("button", { name: "전체 화면" }));
    const dialog = await screen.findByRole("dialog", { name: "워크플로" });
    within(dialog).getByRole("button", { name: "확대" }).focus();
    await user.keyboard("{Escape}");
    expect(screen.getByRole("dialog", { name: "워크플로" })).toBeInTheDocument();
    expect(within(dialog).queryByRole("region", { name: /^전환/ })).not.toBeInTheDocument();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await waitFor(() => expect(screen.getByRole("button", { name: "전체 화면" })).toHaveFocus());
  });
});

describe("워크플로 캔버스 — 선 편집", () => {
  beforeEach(() => localStorage.clear());

  it("이름·종류·색·선 모양·태그를 바꾸면 초안에 바로 들어가고, Enter가 폼을 저장하지 않는다", async () => {
    const user = userEvent.setup();
    const latest = { current: [] as WorkflowTransition[] };
    const onSubmit = vi.fn();
    render(<Harness initial={releaseTransitions} latest={latest} onSubmit={onSubmit} />);
    await user.click(pickFromList("보류"));
    const name = screen.getByRole("textbox", { name: "이름" });
    await user.clear(name);
    await user.type(name, "잠시 멈춤{Enter}");
    await choose(user, "종류", "보류");
    await choose(user, "색", "주황");
    await choose(user, "선 모양", "점선");
    await user.type(screen.getByRole("textbox", { name: "태그" }), "대기{Enter}");
    expect(of(latest.current, "t10")).toEqual({
      ...of(releaseTransitions, "t10"),
      name: "잠시 멈춤",
      appearance: { type: "hold", color: "warning", line: "dotted", tags: ["대기"] },
    });
    expect(onSubmit).not.toHaveBeenCalled();
    // 같은 종류·태그가 목록 줄에도 글자로 나온다
    const row = pickFromList("잠시 멈춤").closest("li")!;
    expect(within(row).getByText("보류", { selector: ".workflow-type" })).toBeInTheDocument();
    expect(within(row).getByText("대기")).toBeInTheDocument();
  });

  it("모두 자동으로 되돌리면 모습이 null로 비고, 이름을 지우면 자동 이름이 된다", async () => {
    const user = userEvent.setup();
    const latest = { current: [] as WorkflowTransition[] };
    render(<Harness initial={releaseStyledTransitions} latest={latest} />);
    await user.click(pickFromList("리뷰 승인"));
    await choose(user, "색", /^자동/);
    await user.click(screen.getByRole("button", { name: "승인 태그 제거" }));
    await user.clear(screen.getByRole("textbox", { name: "이름" }));
    expect(of(latest.current, "t5").appearance).toBeNull();
    expect(of(latest.current, "t5").name).toBe("코드 리뷰 → QA 검증");
  });

  it("종류가 자동이면 판정 결과를 함께 쓰고, 완료가 아닌 곳으로 가면 '완료'를 고를 수 없다", async () => {
    const user = userEvent.setup();
    render(<Harness initial={releaseTransitions} />);
    await user.click(pickFromList("수정 요청"));
    const type = screen.getByRole("combobox", { name: "종류" });
    expect(type).toHaveTextContent("자동 · 되돌리기");
    await user.click(type);
    expect(await screen.findByRole("option", { name: "완료" })).toHaveAttribute("aria-disabled", "true");
  });

  it("태그는 3개까지, 겹치는 태그는 이유를 알려 준다", async () => {
    const user = userEvent.setup();
    render(<Harness initial={releaseStyledTransitions} />);
    await user.click(pickFromList("QA 통과"));
    const input = screen.getByRole("textbox", { name: "태그" });
    await user.type(input, "QA{Enter}");
    expect(screen.getByText("이미 있는 태그입니다")).toBeInTheDocument();
    await user.clear(input);
    await user.type(input, "필수{Enter}");
    expect(screen.getByRole("textbox", { name: "태그" })).toBeDisabled();
  });

  it("방향을 뒤집으면 출발·도착이 바뀌고, 완료 전용 규칙은 무엇이 빠졌는지 알린다", async () => {
    const user = userEvent.setup();
    const latest = { current: [] as WorkflowTransition[] };
    // "롤백"이 완료 → 개발 중이라 배포 완료의 반대 방향은 비어 있다
    render(<Harness initial={releaseTransitions} latest={latest} />);
    await user.click(pickFromList("배포 완료"));
    await user.click(screen.getByRole("button", { name: "방향 뒤집기" }));
    expect(of(latest.current, "t8")).toMatchObject({ from: ["done"], to: "ready", postFunctions: [] });
    expect(screen.getByText(/빠진 것: 해결 설정 후처리/)).toBeInTheDocument();
    // 반대 방향이 이미 있으면 뒤집을 수 없다
    await user.click(pickFromList("리뷰 요청"));
    expect(screen.getByRole("button", { name: "방향 뒤집기" })).toBeDisabled();
    expect(screen.getByText("반대 방향 전환이 이미 있어 뒤집을 수 없습니다.")).toBeInTheDocument();
  });

  it("목록에서 이름을 바꾸고, 규칙 창을 저장해도 고른 모습이 남는다", async () => {
    const user = userEvent.setup();
    const latest = { current: [] as WorkflowTransition[] };
    render(<Harness initial={releaseStyledTransitions} latest={latest} />);
    await user.click(screen.getByRole("button", { name: "전이 QA 반려 이름 편집" }));
    const input = screen.getByRole("textbox", { name: "전이 QA 반려 이름" });
    await user.clear(input);
    await user.type(input, "재작업{Enter}");
    expect(of(latest.current, "t6").name).toBe("재작업");
    await user.click(screen.getByRole("button", { name: "전이 재작업 규칙" }));
    const dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("checkbox", { name: "담당자만" }));
    await user.click(within(dialog).getByRole("button", { name: /적용|저장/ }));
    expect(of(latest.current, "t6")).toMatchObject({
      conditions: [{ type: "assignee" }],
      appearance: { color: "danger", tags: ["QA"] },
    });
  });

  it("상태 패널에서 전환을 더하면 새 전환이 골라지고, '모든 상태에서 올 수 있음'은 껐다 켜도 규칙이 남는다", async () => {
    const user = userEvent.setup();
    const latest = { current: [] as WorkflowTransition[] };
    render(<Harness initial={releaseStyledTransitions} latest={latest} />);
    await user.click(pickFromList("작업 취소"));
    await user.click(within(screen.getByRole("region", { name: "전환 작업 취소" })).getByRole("button", { name: "취소" }));
    const global = screen.getByRole("checkbox", { name: "모든 상태에서 올 수 있음" });
    expect(global).toBeChecked();
    await user.click(global);
    expect(latest.current.some((t) => t.id === "t12")).toBe(false);
    await user.click(screen.getByRole("checkbox", { name: "모든 상태에서 올 수 있음" }));
    expect(of(latest.current, "t12")).toEqual(of(releaseStyledTransitions, "t12"));

    await choose(user, "갈 상태", "백로그");
    await user.click(screen.getByRole("button", { name: "전환 추가" }));
    expect(latest.current.at(-1)).toMatchObject({ name: "취소 → 백로그", from: ["cancel"], to: "backlog" });
    expect(screen.getByRole("region", { name: "전환 취소 → 백로그" })).toBeInTheDocument();
  });

  it("패널의 글자 칸에서 누른 Backspace는 선을 지우지 않고, 화살표로 카드를 옮기면 모든 자리를 저장한다", async () => {
    const user = userEvent.setup();
    const latest = { current: [] as WorkflowTransition[] };
    const onLayout = vi.fn();
    const { container } = render(<Harness initial={releaseTransitions} latest={latest} onLayout={onLayout} />);
    await user.click(pickFromList("재개"));
    await user.type(screen.getByRole("textbox", { name: "태그" }), "ㄱ{Backspace}{Backspace}");
    expect(latest.current).toHaveLength(12);
    expect(onLayout).not.toHaveBeenCalled(); // 보기만 해서는 배치를 저장하지 않는다
    const card = container.querySelector<HTMLElement>('.react-flow__node[data-id="dev"]')!;
    card.focus();
    fireEvent.keyDown(card, { key: "Enter" });
    expect(await screen.findByRole("region", { name: "상태 개발 중" })).toBeInTheDocument();
    fireEvent.keyDown(card, { key: "ArrowDown" });
    await waitFor(() => expect(onLayout).toHaveBeenCalled());
    expect(Object.keys(onLayout.mock.calls.at(-1)![0] as WorkflowLayout)).toHaveLength(9);
  });
});

describe("워크플로 캔버스 — 교차 리뷰에서 나온 것", () => {
  beforeEach(() => localStorage.clear());
  const cardIn = (root: ParentNode, id: string) => root.querySelector<HTMLElement>(`.react-flow__node[data-id="${id}"]`)!;
  const at = (root: ParentNode, id: string) => cardIn(root, id).style.transform;

  it("캔버스가 둘이고 양쪽에 고른 선이 있어도 Delete는 마지막에 만진 캔버스에서만 지운다", async () => {
    const user = userEvent.setup();
    const one = { current: [] as WorkflowTransition[] };
    const two = { current: [] as WorkflowTransition[] };
    const { container } = render(
      <>
        <Harness initial={releaseTransitions} latest={one} />
        <Harness initial={releaseTransitions} latest={two} />
        <p>바깥 글</p>
      </>,
    );
    const [a, b] = [...container.querySelectorAll(".workflow-canvas")];
    await user.click(a.querySelector(".workflow-label")!);
    await user.click(b.querySelector(".workflow-label")!);
    expect(screen.getAllByRole("region", { name: /^전환/ })).toHaveLength(2);

    fireEvent.keyDown(document.body, { key: "Delete", code: "Delete" });
    fireEvent.keyUp(document.body, { key: "Delete", code: "Delete" });
    await waitFor(() => expect(two.current).toHaveLength(11));
    expect(one.current).toHaveLength(12);

    // 캔버스 밖을 만진 뒤의 Delete는 어느 쪽도 지우지 않는다
    await user.click(screen.getByText("바깥 글"));
    fireEvent.keyDown(document.body, { key: "Delete", code: "Delete" });
    fireEvent.keyUp(document.body, { key: "Delete", code: "Delete" });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect([one.current.length, two.current.length]).toEqual([12, 11]);

    // Esc도 마찬가지 — 만진 쪽부터 푼다
    await user.click(b.querySelector(".workflow-label")!);
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(within(a as HTMLElement).getByRole("region", { name: /^전환/ })).toBeInTheDocument();
    expect(within(b as HTMLElement).queryByRole("region", { name: /^전환/ })).not.toBeInTheDocument();
  });

  it("카드를 다른 카드 가까이 옮겨도 놓은 자리에 있고 다른 카드는 밀리지 않는다", async () => {
    const onLayout = vi.fn();
    const { container } = render(
      <Harness
        statuses={basicStatuses}
        initial={[]}
        initialLayout={{ todo: { x: 0, y: 0 }, inprogress: { x: 212, y: 0 }, done: { x: 424, y: 0 } }}
        onLayout={onLayout}
      />,
    );
    const card = cardIn(container, "inprogress");
    fireEvent.keyDown(card, { key: "Enter" });
    await screen.findByRole("region", { name: /^상태/ });
    fireEvent.keyDown(card, { key: "ArrowLeft" });
    await waitFor(() => expect(onLayout).toHaveBeenCalled());
    const saved = onLayout.mock.calls.at(-1)![0] as WorkflowLayout;
    expect(saved.inprogress.x).toBeLessThan(212);
    expect(at(container, "inprogress")).toBe(`translate(${saved.inprogress.x}px,0px)`);
    expect(at(container, "todo")).toBe("translate(0px,0px)");
    expect(at(container, "done")).toBe("translate(424px,0px)");
  });

  it("고른 것이 있을 때 범례를 누르면 선택이 풀리고 거른 것이 강조된다. 다시 고르면 거르기가 풀린다", async () => {
    const user = userEvent.setup();
    const { container } = render(<Harness initial={releaseStyledTransitions} />);
    await user.click(pickFromList("분석 시작"));
    const qa = screen.getByRole("button", { name: "태그 QA" });
    await user.click(qa);
    expect(screen.queryByRole("region", { name: /^전환/ })).not.toBeInTheDocument();
    expect(cardIn(container, "qa")).toHaveClass("is-active");
    expect(cardIn(container, "backlog")).toHaveClass("is-dim");
    await user.click(pickFromList("분석 시작"));
    expect(qa).toHaveAttribute("aria-pressed", "false");
    expect(cardIn(container, "backlog")).toHaveClass("is-active");
  });

  it("바로 이어진 강조는 패널이 세는 '갈 수 있는 상태'와 같다 — 어디서나 전환의 도착과 출발을 포함한다", async () => {
    const { container } = render(<Harness initial={releaseTransitions} />);
    const lit = () =>
      [...container.querySelectorAll<HTMLElement>(".react-flow__node.is-active")].map((n) => n.dataset.id).sort();
    fireEvent.click(cardIn(container, "qa"));
    await screen.findByRole("region", { name: "상태 QA 검증" });
    expect(lit()).toEqual(["cancel", "dev", "qa", "ready", "review"]);
    // 취소는 모든 상태에서 올 수 있다
    fireEvent.click(cardIn(container, "cancel"));
    await screen.findByRole("region", { name: "상태 취소" });
    expect(lit()).toHaveLength(9);
  });

  it("전환이 하나도 없으면(자유 이동) 고른 상태에서 모든 상태가 이어진 것으로 강조된다", async () => {
    const { container } = render(<Harness statuses={basicStatuses} initial={[]} />);
    fireEvent.click(cardIn(container, "todo"));
    await screen.findByRole("region", { name: /^상태/ });
    expect(container.querySelectorAll(".react-flow__node.is-dim")).toHaveLength(0);
  });
});
