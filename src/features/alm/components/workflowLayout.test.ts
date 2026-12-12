import { describe, expect, it } from "vitest";
import type { WorkflowLayout, WorkflowStatus, WorkflowTransition } from "../store/types";
import { WORKFLOW_ANY_NODE } from "../store/types";
import {
  largeStatuses,
  largeTransitions,
  releaseSavedLayout,
  releaseStatuses,
  releaseTransitions,
} from "./workflow/__fixtures__/workflows";
import {
  MIN_GAP_X,
  MIN_GAP_Y,
  NODE_HEIGHT,
  NODE_WIDTH,
  computeAutoLayout,
  computeBands,
  resolvePositions,
  spreadLayout,
} from "./workflowLayout";

const statuses: WorkflowStatus[] = [
  { id: "todo", name: "할 일", category: "todo", order: 1, kind: "new", color: "neutral" },
  { id: "review", name: "리뷰", category: "inprogress", order: 3, kind: "active", color: "info" },
  { id: "inprogress", name: "진행 중", category: "inprogress", order: 2, kind: "active", color: "info" },
  { id: "done", name: "완료", category: "done", order: 4, kind: "complete", color: "success" },
];

const overlapping = (layout: WorkflowLayout) =>
  Object.keys(layout).flatMap((a, i, all) =>
    all
      .slice(i + 1)
      .filter(
        (b) =>
          Math.abs(layout[a].x - layout[b].x) < NODE_WIDTH && Math.abs(layout[a].y - layout[b].y) < NODE_HEIGHT,
      )
      .map((b) => `${a}/${b}`),
  );

describe("워크플로 자동 배치", () => {
  it("전이가 있으면 흐름 방향(왼쪽 → 오른쪽)으로 열이 나뉜다", () => {
    const transitions: WorkflowTransition[] = [
      { id: "t1", name: "시작", from: ["todo"], to: "inprogress" },
      { id: "t2", name: "리뷰 요청", from: ["inprogress"], to: "review" },
      { id: "t3", name: "완료", from: ["review"], to: "done" },
    ];
    const layout = computeAutoLayout(statuses, transitions);
    expect(layout.todo.x).toBeLessThan(layout.inprogress.x);
    expect(layout.inprogress.x).toBeLessThan(layout.review.x);
    expect(layout.review.x).toBeLessThan(layout.done.x);
    expect(layout[WORKFLOW_ANY_NODE]).toBeUndefined();
  });

  it("전이가 없으면 의미(할 일/진행 중/완료) 순서로 열을 나누고 같은 의미는 아래로 쌓는다", () => {
    const layout = computeAutoLayout(statuses, []);
    expect(layout.todo.x).toBeLessThan(layout.inprogress.x);
    expect(layout.inprogress.x).toBe(layout.review.x);
    expect(layout.inprogress.y).toBeLessThan(layout.review.y);
    expect(layout.review.x).toBeLessThan(layout.done.x);
  });

  // 전역 전이는 이제 선이 아니라 도착 카드의 "어디서나" 칩이다 — 가상 노드가 없다(2026-12-12)
  it("전역 전이('모든 상태')는 가상 노드를 만들지 않고 배치에 영향을 주지 않는다", () => {
    const layout = computeAutoLayout(statuses, [{ id: "t1", name: "완료로", from: [], to: "done" }]);
    expect(layout[WORKFLOW_ANY_NODE]).toBeUndefined();
    expect(layout).toEqual(computeAutoLayout(statuses, []));
  });

  it("되돌리기 순환이 있어도 정상 흐름은 한 줄이고 곁가지는 그 아래 줄이다", () => {
    const layout = computeAutoLayout(releaseStatuses, releaseTransitions);
    const spine = ["backlog", "analysis", "dev", "review", "qa", "ready", "done"];
    expect(new Set(spine.map((id) => layout[id].y))).toEqual(new Set([0]));
    const xs = spine.map((id) => layout[id].x);
    expect(xs).toEqual([...xs].sort((a, b) => a - b));
    expect(layout.hold.x).toBe(layout.backlog.x); // '할 일' 의미라 그 구간에 남는다
    expect(layout.hold.y).toBeGreaterThan(0);
    expect(layout.cancel.y).toBeGreaterThan(0);
  });

  it("상태 15·전환 30에서도 카드가 겹치지 않고 의미 순서가 지켜진다", () => {
    const layout = computeAutoLayout(largeStatuses, largeTransitions);
    expect(overlapping(layout)).toEqual([]);
    expect(computeBands(largeStatuses, layout, { left: -20, right: 4000 }).map((b) => b.kind)).toEqual([
      "new",
      "active",
      "complete",
    ]);
  });

  it("줄기 라벨이 길면 그 열 틈만 넓어진다", () => {
    const wide = computeAutoLayout(releaseStatuses, releaseTransitions, (l) => (l.source === "qa" ? 120 : 0));
    const plain = computeAutoLayout(releaseStatuses, releaseTransitions);
    expect(wide.qa).toEqual(plain.qa);
    expect(wide.ready.x).toBeGreaterThan(plain.ready.x);
  });
});

describe("저장된 배치 벌리기", () => {
  const ids = releaseStatuses.map((s) => s.id);

  it("운영에 저장된 160×40 시절 배치는 줄과 열을 지킨 채 벌어지고, 다시 적용해도 같다", () => {
    const once = spreadLayout(releaseSavedLayout, ids);
    expect(overlapping(once)).toEqual([]);
    for (const a of ids) {
      for (const b of ids) {
        const was = releaseSavedLayout;
        expect(Math.sign(once[a].x - once[b].x)).toBe(Math.sign(was[a].x - was[b].x));
        expect(Math.sign(once[a].y - once[b].y)).toBe(Math.sign(was[a].y - was[b].y));
      }
    }
    expect(spreadLayout(once, ids)).toBe(once);
  });

  it("충분히 떨어진 배치와 자동 배치는 그대로 돌려준다", () => {
    const roomy: WorkflowLayout = { a: { x: 3, y: 7 }, b: { x: 3 + NODE_WIDTH + MIN_GAP_X, y: 7 } };
    expect(spreadLayout(roomy, ["a", "b"])).toBe(roomy);
    const auto = computeAutoLayout(releaseStatuses, releaseTransitions);
    expect(spreadLayout(auto, ids)).toBe(auto);
    const free = computeAutoLayout(releaseStatuses, []);
    expect(spreadLayout(free, ids)).toBe(free);
  });

  it("같은 자리에 포개진 카드는 아래로 민다", () => {
    const same: WorkflowLayout = { a: { x: 10, y: 10 }, b: { x: 10, y: 10 }, c: { x: 14, y: 12 } };
    const apart = spreadLayout(same, ["a", "b", "c"]);
    expect(overlapping(apart)).toEqual([]);
    expect(Math.abs(apart.a.y - apart.b.y)).toBeGreaterThanOrEqual(NODE_HEIGHT + MIN_GAP_Y);
  });

  it("저장된 위치가 없는 상태만 자동 배치로 채우고 모르는 키는 그리지 않는다", () => {
    const auto = computeAutoLayout(releaseStatuses, releaseTransitions);
    const partial = Object.fromEntries(Object.entries(releaseSavedLayout).filter(([id]) => id !== "hold"));
    const at = resolvePositions(releaseStatuses, partial, auto);
    expect(Object.keys(at).sort()).toEqual([...ids].sort());
    expect(overlapping(at)).toEqual([]);
  });
});

describe("저장된 배치 읽기 — 옛 배치만 벌린다", () => {
  const auto = computeAutoLayout(releaseStatuses, releaseTransitions);

  it("넉넉한 배치에서 카드 둘만 가까이 놓은 것은 사용자가 고른 자리다 — 다시 열어도 그대로다", () => {
    const placed: WorkflowLayout = { ...auto, hold: { x: auto.cancel.x - NODE_WIDTH - 20, y: auto.cancel.y } };
    expect(resolvePositions(releaseStatuses, placed, auto)).toEqual(placed);
  });

  it("방금 이 화면에서 정한 배치는 아무리 붙어 있어도 손대지 않고, 자리가 없는 상태만 빈 곳에 놓는다", () => {
    const at = resolvePositions(releaseStatuses, releaseSavedLayout, auto, true);
    for (const s of releaseStatuses) expect(at[s.id]).toEqual(releaseSavedLayout[s.id]);
    const { hold: _hold, ...rest } = releaseSavedLayout;
    const filled = resolvePositions(releaseStatuses, rest, { ...auto, hold: rest.backlog }, true);
    expect(filled.backlog).toEqual(rest.backlog);
    expect(filled.hold).not.toEqual(rest.backlog);
  });
});

describe("의미 구간", () => {
  it("구간이 왼쪽에서 오른쪽으로 갈라지면 띠가 빈틈없이 이어진다", () => {
    const layout = computeAutoLayout(releaseStatuses, releaseTransitions);
    const bands = computeBands(releaseStatuses, layout, { left: -24, right: 1700 });
    expect(bands.map((b) => b.kind)).toEqual(["new", "active", "complete"]);
    expect(bands[0].x).toBe(-24);
    expect(bands[0].x + bands[0].width).toBe(bands[1].x);
    expect(bands[2].x + bands[2].width).toBe(1700);
  });

  it("카드를 섞어 놓아 구간이 겹치면 틀린 머리글 대신 띠를 그리지 않는다", () => {
    expect(computeBands(releaseStatuses, releaseSavedLayout, { left: 0, right: 1000 })).toEqual([]);
  });
});
