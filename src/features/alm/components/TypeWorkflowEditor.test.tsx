import { useState } from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";
import { ToastProvider } from "@chanho/react";
import type { IssueTypeDef, TypeWorkflow, WorkflowTransition } from "../store/types";
import { TypeWorkflowEditor } from "./TypeWorkflowEditor";
import { basicStatuses } from "./workflow/__fixtures__/workflows";

const anyDone = (id: string, extra: Partial<WorkflowTransition> = {}): WorkflowTransition => ({
  id,
  name: "마무리",
  from: [],
  to: "done",
  ...extra,
});
const types: IssueTypeDef[] = [
  { id: "task", name: "작업", color: "info", icon: "", description: "", level: "standard", builtIn: true, order: 0 },
  { id: "bug", name: "버그", color: "danger", icon: "", description: "", level: "standard", builtIn: true, order: 0 },
];
const custom = (transitions: WorkflowTransition[]): TypeWorkflow => ({ statuses: basicStatuses.map((s) => s.id), transitions });

function Harness({ initial, latest }: { initial: Record<string, TypeWorkflow>; latest: { current: Record<string, TypeWorkflow> } }) {
  const [value, setValue] = useState(initial);
  latest.current = value;
  return (
    <ToastProvider>
      <TypeWorkflowEditor
        statuses={basicStatuses}
        transitions={[]}
        types={types}
        value={value}
        onChange={setValue}
      />
    </ToastProvider>
  );
}

const pickDone = () =>
  fireEvent.click(document.querySelector('.react-flow__node[data-id="done"]')!);
const toggle = async (user: ReturnType<typeof userEvent.setup>) =>
  user.click(screen.getByRole("checkbox", { name: "모든 상태에서 올 수 있음" }));

describe("타입별 워크플로 캔버스", () => {
  beforeEach(() => localStorage.clear());

  it("한 타입에서 끈 '어디서나' 전환의 규칙이 다른 타입에서 켤 때 붙지 않는다", async () => {
    const user = userEvent.setup();
    const latest = { current: {} as Record<string, TypeWorkflow> };
    const move = { id: "m", name: "", from: ["todo"], to: "inprogress" };
    render(
      <Harness
        latest={latest}
        initial={{
          task: custom([move, anyDone("a", { conditions: [{ type: "assignee" }], postFunctions: [{ type: "clearAssignee" }] })]),
          bug: custom([{ ...move, id: "m2" }]),
        }}
      />,
    );
    pickDone();
    await toggle(user);
    expect(latest.current.task.transitions).toHaveLength(1);

    await user.click(screen.getByRole("combobox", { name: "이슈 타입" }));
    await user.click(await screen.findByRole("option", { name: /버그/ }));
    expect(screen.queryByRole("region", { name: /^상태/ })).not.toBeInTheDocument(); // 고른 것도 타입을 넘지 않는다
    pickDone();
    await toggle(user);
    const added = latest.current.bug.transitions!.at(-1)!;
    expect(added).toMatchObject({ from: [], to: "done" });
    expect(added.id).not.toBe("a");
    expect(added.conditions ?? []).toEqual([]);
    expect(added.postFunctions ?? []).toEqual([]);
  });

  it("전환을 지워도 카드가 자리를 지킨다 — 자동 배치는 열 때와 버튼을 누를 때만 다시 한다", async () => {
    const user = userEvent.setup();
    const latest = { current: {} as Record<string, TypeWorkflow> };
    const { container } = render(
      <Harness
        latest={latest}
        initial={{
          task: custom([
            { id: "long", name: "아주 긴 이름을 가진 첫 전환입니다", from: ["todo"], to: "inprogress" },
            { id: "end", name: "끝", from: ["inprogress"], to: "done" },
          ]),
        }}
      />,
    );
    const places = () => [...container.querySelectorAll<HTMLElement>(".react-flow__node")].map((n) => n.style.transform);
    const before = places();
    await user.click(within(screen.getByRole("list", { name: "전이 목록" })).getByRole("button", { name: /첫 전환입니다 삭제$/ }));
    expect(latest.current.task.transitions).toHaveLength(1);
    expect(places()).toEqual(before);
  });
});
