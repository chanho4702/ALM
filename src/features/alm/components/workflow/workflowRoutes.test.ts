import { describe, expect, it } from "vitest";
import type { WorkflowLayout, WorkflowStatus, WorkflowTransition } from "../../store/types";
import { NODE_HEIGHT, NODE_WIDTH, resolvePositions } from "../workflowLayout";
import {
  largeStatuses,
  largeTransitions,
  releaseSavedLayout,
  releaseStatuses,
  releaseStyledTransitions,
  releaseTransitions,
} from "./__fixtures__/workflows";
import type { Point, RouteNode } from "./workflowRoutes";
import { crossesRect, overlaps, placeLabels, roundedPath, routeLinks, simplify } from "./workflowRoutes";
import { autoLayoutFor, buildScene, globalHang } from "./workflowScene";

/** 나란한 두 선이 같은 통로에서 `min`보다 가깝게 겹쳐 가는 길이 */
function sharedLength(a: Point[], b: Point[], min: number): number {
  let sum = 0;
  const span = (p: number, q: number, r: number, s: number) =>
    Math.max(0, Math.min(Math.max(p, q), Math.max(r, s)) - Math.max(Math.min(p, q), Math.min(r, s)));
  for (let i = 1; i < a.length; i++) {
    for (let j = 1; j < b.length; j++) {
      const [p, q, r, s] = [a[i - 1], a[i], b[j - 1], b[j]];
      if (p.y === q.y && r.y === s.y && Math.abs(p.y - r.y) < min) sum += span(p.x, q.x, r.x, s.x);
      else if (p.x === q.x && r.x === s.x && Math.abs(p.x - r.x) < min) sum += span(p.y, q.y, r.y, s.y);
    }
  }
  return sum;
}

const cases: [string, WorkflowStatus[], WorkflowTransition[], WorkflowLayout][] = [
  ["릴리스 관리 자동 배치", releaseStatuses, releaseTransitions, autoLayoutFor(releaseStatuses, releaseTransitions)],
  [
    "릴리스 관리 저장된 배치",
    releaseStatuses,
    releaseTransitions,
    resolvePositions(releaseStatuses, releaseSavedLayout, {}),
  ],
  [
    "모습을 직접 고른 릴리스 관리",
    releaseStatuses,
    releaseStyledTransitions,
    autoLayoutFor(releaseStatuses, releaseStyledTransitions),
  ],
  ["상태 15·전환 30", largeStatuses, largeTransitions, autoLayoutFor(largeStatuses, largeTransitions)],
];

describe.each(cases)("선 경로 — %s", (_, statuses, transitions, positions) => {
  const scene = buildScene(statuses, transitions, positions);
  const cards = statuses.map((s) => ({
    id: s.id,
    ...positions[s.id],
    width: NODE_WIDTH,
    height: NODE_HEIGHT + globalHang(scene.globals.get(s.id)!),
  }));
  const routes = [...scene.routes.values()];

  it("선마다 경로가 있고 모두 직각으로만 꺾인다", () => {
    expect(routes).toHaveLength(scene.links.length);
    for (const route of routes) {
      for (let i = 1; i < route.points.length; i++) {
        const [a, b] = [route.points[i - 1], route.points[i]];
        expect(a.x === b.x || a.y === b.y).toBe(true);
      }
    }
  });

  it("선이 카드를 뚫고 지나가지 않는다", () => {
    const through = routes.flatMap((r) => cards.filter((c) => crossesRect(r.points, c)).map((c) => `${r.id} × ${c.id}`));
    expect(through).toEqual([]);
  });

  it("두 선이 같은 줄에 포개지지 않는다", () => {
    const stuck: string[] = [];
    for (let i = 0; i < routes.length; i++) {
      for (let j = i + 1; j < routes.length; j++) {
        const shared = sharedLength(routes[i].points, routes[j].points, 6);
        if (shared > 16) stuck.push(`${routes[i].id} ∥ ${routes[j].id} ${shared}`);
      }
    }
    expect(stuck).toEqual([]);
  });

  it("같은 면에 붙는 접점은 서로 다른 자리다", () => {
    const ends = routes.flatMap((r) => [r.points[0], r.points[r.points.length - 1]]).map((p) => `${p.x},${p.y}`);
    expect(new Set(ends).size).toBe(ends.length);
  });

  it("라벨은 카드나 다른 라벨과 겹치지 않고, 모든 선에 적어도 종류 아이콘이 있다", () => {
    const labels = [...scene.labels.values()];
    for (const label of labels) {
      expect(cards.filter((card) => overlaps(label, card)).map((c) => `${label.id} × ${c.id}`)).toEqual([]);
      expect(labels.filter((o) => o !== label && overlaps(label, o)).map((o) => `${label.id} × ${o.id}`)).toEqual([]);
    }
    expect(scene.labels.size).toBe(scene.links.length);
    const named = labels.filter((l) => l.key !== "icon").length;
    expect(named).toBeGreaterThanOrEqual(Math.floor(labels.length * 0.9));
  });
});

describe("선 경로 — 모양", () => {
  it("정상 흐름은 꺾이지 않는 한 줄이고, 되돌리기는 카드 위나 아래에서 나간다", () => {
    const scene = buildScene(releaseStatuses, releaseTransitions, autoLayoutFor(releaseStatuses, releaseTransitions));
    for (const link of scene.links.filter((l) => l.spine)) expect(scene.routes.get(link.id)!.points).toHaveLength(2);
    for (const link of scene.links.filter((l) => l.direction === "back")) {
      expect(["top", "bottom"]).toContain(scene.routes.get(link.id)!.sourceSide);
    }
  });

  it("양방향으로 오가는 두 전환은 서로 다른 두 선이다", () => {
    const scene = buildScene(releaseStatuses, releaseTransitions, autoLayoutFor(releaseStatuses, releaseTransitions));
    const there = scene.routes.get("t3:dev")!;
    const back = scene.routes.get("t4:review")!;
    expect(back.points).not.toEqual([...there.points].reverse());
    expect(sharedLength(there.points, back.points, 12)).toBe(0);
  });

  it("같은 입력이면 같은 그림이다", () => {
    const at = autoLayoutFor(largeStatuses, largeTransitions);
    expect([...buildScene(largeStatuses, largeTransitions, at).routes]).toEqual([
      ...buildScene(largeStatuses, largeTransitions, at).routes,
    ]);
  });

  it("카드가 맞닿아 길이 없어도 선을 잃지 않는다", () => {
    const nodes: RouteNode[] = [
      { id: "a", x: 0, y: 0, width: 100, height: 40 },
      { id: "b", x: 102, y: 0, width: 100, height: 40 },
    ];
    const routes = routeLinks(nodes, [{ id: "ab", source: "a", target: "b", direction: "forward" }]);
    expect(routes.get("ab")!.points.length).toBeGreaterThanOrEqual(2);
  });

  it("라벨이 앉을 자리가 없으면 겹쳐 그리지 않고 뺀다", () => {
    const nodes: RouteNode[] = [
      { id: "a", x: 0, y: 0, width: 100, height: 40 },
      { id: "b", x: 130, y: 0, width: 100, height: 40 },
    ];
    const links = [{ id: "ab", source: "a", target: "b", direction: "forward" as const }];
    const routes = routeLinks(nodes, links);
    const labels = placeLabels(nodes, links, routes, () => [
      { key: "inline", width: 120, height: 24, anchor: 12, penalty: 0 },
    ]);
    for (const label of labels.values()) for (const n of nodes) expect(overlaps(label, n)).toBe(false);
  });

  it("둥근 모서리는 짧은 변보다 커지지 않고, 한 직선의 가운데 점은 없앤다", () => {
    const line = [
      { x: 0, y: 0 },
      { x: 5, y: 0 },
      { x: 9, y: 0 },
    ];
    expect(simplify(line)).toEqual([line[0], line[2]]);
    const corner = [
      { x: 0, y: 0 },
      { x: 8, y: 0 },
      { x: 8, y: 50 },
    ];
    expect(roundedPath(corner)).toBe("M 0 0 L 4 0 Q 8 0 8 4 L 8 50");
  });
});
