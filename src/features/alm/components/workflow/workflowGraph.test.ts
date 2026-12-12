import { describe, expect, it } from "vitest";
import type { WorkflowStatus, WorkflowTransition } from "../../store/types";
import { basicStatuses, releaseStatuses, releaseTransitions } from "./__fixtures__/workflows";
import { buildLinks, checkWorkflow, isAutoName, reachOf, spinePath, startStatusId } from "./workflowGraph";

const links = buildLinks(releaseStatuses, releaseTransitions);
const linkOf = (id: string) => links.find((l) => l.id === id)!;

describe("워크플로 그래프 — 방향과 정상 흐름", () => {
  it("의미와 순서가 앞으로 가면 앞으로, 아니면 뒤로다", () => {
    expect(linkOf("t2:analysis").direction).toBe("forward");
    expect(linkOf("t6:qa").direction).toBe("back");
    // 보류는 순서(3)가 분석 중(2)보다 뒤지만 의미가 '할 일'이라 뒤로 가는 것이다
    expect(linkOf("t10:analysis").direction).toBe("back");
    expect(linkOf("t11:hold").direction).toBe("forward");
  });

  it("출발이 여럿이면 선도 여럿이고, 모든 상태에서 오는 전환은 선을 만들지 않는다", () => {
    expect(links.filter((l) => l.transitionId === "t10").map((l) => l.source)).toEqual(["analysis", "dev", "review"]);
    expect(links.some((l) => l.transitionId === "t12")).toBe(false);
  });

  it("되돌리기 순환이 있어도 정상 흐름은 시작에서 완료까지 한 줄이다", () => {
    expect(spinePath(releaseStatuses, links)).toEqual(["backlog", "analysis", "dev", "review", "qa", "ready", "done"]);
    expect(links.filter((l) => l.spine)).toHaveLength(6);
  });

  it("건너뛰는 지름길이 있어도 가장 긴 길을 줄기로 삼는다", () => {
    const shortcut = buildLinks(releaseStatuses, [
      ...releaseTransitions,
      { id: "x", name: "긴급", from: ["dev"], to: "done" },
    ]);
    expect(spinePath(releaseStatuses, shortcut)).toHaveLength(7);
    expect(shortcut.find((l) => l.transitionId === "x")!.spine).toBe(false);
  });

  it("깨진 참조와 자기 자신으로 가는 출발은 그리지 않는다", () => {
    const broken: WorkflowTransition[] = [
      { id: "a", name: "", from: ["gone"], to: "done" },
      { id: "b", name: "", from: ["todo"], to: "gone" },
      { id: "c", name: "", from: ["todo", "done"], to: "done" },
    ];
    expect(buildLinks(basicStatuses, broken).map((l) => l.id)).toEqual(["c:todo"]);
  });
});

describe("워크플로 그래프 — 시작 상태와 도달 범위", () => {
  it("시작은 순서가 가장 앞인 '할 일' 의미 상태다(서버 defaultStatus와 같은 규칙)", () => {
    expect(startStatusId(releaseStatuses)).toBe("backlog");
    const activeFirst = basicStatuses.map((s) => ({ ...s, order: s.id === "inprogress" ? 0 : s.order }));
    expect(startStatusId(activeFirst)).toBe("todo");
    expect(startStatusId(basicStatuses.filter((s) => s.kind !== "new"))).toBe("inprogress");
    expect(startStatusId([])).toBeNull();
  });

  it("뒤 범위는 갈 수 있는 모든 상태, 앞 범위는 올 수 있는 모든 상태다", () => {
    expect(reachOf(releaseStatuses, releaseTransitions, "backlog", "up").size).toBe(0);
    expect(reachOf(releaseStatuses, releaseTransitions, "backlog", "down").size).toBe(8);
    // 취소에서는 아무 데도 못 가지만, 모든 상태에서 취소로 올 수 있다
    expect(reachOf(releaseStatuses, releaseTransitions, "cancel", "down").size).toBe(0);
    expect(reachOf(releaseStatuses, releaseTransitions, "cancel", "up").size).toBe(8);
  });
});

describe("워크플로 점검", () => {
  it("길이 다 이어진 워크플로와 전환이 없는 워크플로(자유 이동)는 경고가 없다", () => {
    expect(checkWorkflow(releaseStatuses, releaseTransitions)).toEqual([]);
    expect(checkWorkflow(releaseStatuses, [])).toEqual([]);
  });

  it("들어오는 길이 없는 상태와 나갈 길이 없는 상태를 찾는다 — 완료는 나갈 길이 없어도 된다", () => {
    const transitions: WorkflowTransition[] = [{ id: "a", name: "", from: ["todo"], to: "done" }];
    expect(checkWorkflow(basicStatuses, transitions)).toEqual([
      { statusId: "inprogress", code: "no-in" },
      { statusId: "inprogress", code: "no-out" },
    ]);
  });

  it("서로 오가기만 하는 섬은 '시작에서 못 옴'과 '완료에 못 닿음'으로 알린다", () => {
    const island: WorkflowStatus[] = [
      ...basicStatuses,
      { id: "a", name: "가", category: "inprogress", kind: "active", order: 4 },
      { id: "b", name: "나", category: "inprogress", kind: "active", order: 5 },
    ];
    const transitions: WorkflowTransition[] = [
      { id: "1", name: "", from: ["todo"], to: "inprogress" },
      { id: "2", name: "", from: ["inprogress"], to: "done" },
      { id: "3", name: "", from: ["a"], to: "b" },
      { id: "4", name: "", from: ["b"], to: "a" },
    ];
    expect(checkWorkflow(island, transitions)).toEqual([
      { statusId: "a", code: "unreachable" },
      { statusId: "a", code: "no-finish" },
      { statusId: "b", code: "unreachable" },
      { statusId: "b", code: "no-finish" },
    ]);
  });

  it("모든 상태에서 갈 수 있는 전환도 길로 친다", () => {
    const transitions: WorkflowTransition[] = [
      { id: "1", name: "", from: ["todo"], to: "inprogress" },
      { id: "2", name: "", from: [], to: "done" },
    ];
    expect(checkWorkflow(basicStatuses, transitions)).toEqual([]);
  });
});

describe("자동 이름", () => {
  const nameOf = (id: string) => basicStatuses.find((s) => s.id === id)!.name;
  it("'A → B'·'B로'·빈 이름은 자동 이름이고 사용자가 지은 이름은 아니다", () => {
    const base = { id: "x", from: ["todo"], to: "done" };
    expect(isAutoName({ ...base, name: "할 일 → 완료" }, nameOf)).toBe(true);
    expect(isAutoName({ ...base, from: [], name: "완료로" }, nameOf)).toBe(true);
    expect(isAutoName({ ...base, name: " " }, nameOf)).toBe(true);
    expect(isAutoName({ ...base, name: "끝내기" }, nameOf)).toBe(false);
  });
});
