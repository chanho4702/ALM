import { render } from "@testing-library/react";
import { createElement } from "react";
import { describe, expect, it } from "vitest";
import { LineTypeIcon } from "./LineGlyphs";
import { largeStatuses, largeTransitions, releaseStatuses, releaseStyledTransitions } from "./__fixtures__/workflows";
import { iconMarkup } from "./workflowImage";
import { autoLayoutFor, buildScene, createSceneCache } from "./workflowScene";

describe("장면 계산 나눠 쓰기", () => {
  it("이름·태그·색만 바뀌면 경로를 다시 계산하지 않고, 결과는 처음부터 계산한 것과 같다", () => {
    const at = autoLayoutFor(largeStatuses, largeTransitions);
    const cache = createSceneCache();
    const first = buildScene(largeStatuses, largeTransitions, at, cache);
    const edited = largeTransitions.map((t, i) =>
      i === 3 ? { ...t, name: "훨씬 길어진 새 이름", appearance: { color: "danger" as const, tags: ["QA"] } } : t,
    );
    const second = buildScene([...largeStatuses], edited, { ...at }, cache);
    expect(second.routes).toBe(first.routes);
    expect(second).toEqual(buildScene(largeStatuses, edited, at));
    expect(buildScene(largeStatuses, largeTransitions, at, cache)).toEqual(first);
  });

  it("카드가 움직이거나 선이 늘거나 어디서나 칩의 줄 수가 바뀌면 다시 계산한다", () => {
    const at = autoLayoutFor(releaseStatuses, releaseStyledTransitions);
    const cache = createSceneCache();
    const first = buildScene(releaseStatuses, releaseStyledTransitions, at, cache);
    const moved = { ...at, qa: { x: at.qa.x, y: at.qa.y + 120 } };
    expect(buildScene(releaseStatuses, releaseStyledTransitions, moved, cache)).toEqual(
      buildScene(releaseStatuses, releaseStyledTransitions, moved),
    );
    const fewer = releaseStyledTransitions.slice(1);
    expect(buildScene(releaseStatuses, fewer, at, cache)).toEqual(buildScene(releaseStatuses, fewer, at));
    const taller = releaseStyledTransitions.map((t) => (t.from.length === 0 ? { ...t, appearance: { tags: ["새 태그"] } } : t));
    const again = buildScene(releaseStatuses, taller, at, cache);
    expect(again.routes).not.toBe(first.routes);
    expect(again).toEqual(buildScene(releaseStatuses, taller, at));
  });
});

describe("그림 저장 — 아이콘", () => {
  it("네임스페이스 선언이 한 번뿐인 올바른 XML을 만든다(두 번이면 그림 저장 전체가 실패한다)", () => {
    const { container } = render(createElement(LineTypeIcon, { type: "back" }));
    const xml = iconMarkup(container.querySelector("svg")!, "red", 56);
    expect(xml.match(/xmlns=/g)).toHaveLength(1);
    const parsed = new DOMParser().parseFromString(xml, "image/svg+xml");
    expect(parsed.querySelector("parsererror")).toBeNull();
    expect(parsed.documentElement.getAttribute("stroke")).toBe("red");
  });
});
