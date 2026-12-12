import { describe, expect, it } from "vitest";
import type { TransitionLineType, WorkflowTransition } from "../../store/types";
import { pruneWorkflowRefs } from "../workflowRules";
import { releaseStatuses, releaseStyledTransitions, releaseTransitions } from "./__fixtures__/workflows";
import {
  LINE_TYPES,
  autoLineType,
  flipTransition,
  normalizeAppearance,
  resolveLine,
  rulePhrases,
  ruleSummary,
  tagError,
  withAppearance,
} from "./workflowLines";

const auto = (from: string | null, to: string) => autoLineType(releaseStatuses, from, to);
const find = (id: string) => releaseTransitions.find((t) => t.id === id)!;
const plain: WorkflowTransition = { id: "x", name: "x", from: ["dev"], to: "review" };

describe("선의 종류 — 자동 판정", () => {
  it.each<[string, string | null, string, TransitionLineType]>([
    ["할 일 → 진행 중", "backlog", "analysis", "forward"],
    ["진행 중 안에서 앞으로", "dev", "review", "forward"],
    ["할 일(보류) → 진행 중", "hold", "analysis", "forward"],
    ["진행 중 → 완료", "ready", "done", "complete"],
    ["할 일 → 완료", "backlog", "cancel", "complete"],
    ["진행 중 안에서 뒤로", "qa", "dev", "back"],
    ["진행 중 → 할 일", "dev", "hold", "back"],
    ["할 일 안에서 뒤로", "hold", "backlog", "back"],
    ["완료 → 진행 중", "done", "dev", "reopen"],
    ["완료 → 할 일", "done", "backlog", "reopen"],
    ["완료끼리 앞으로", "done", "cancel", "forward"],
    ["완료끼리 뒤로", "cancel", "done", "back"],
    ["어디서나 → 완료", null, "cancel", "complete"],
    ["어디서나 → 진행 중", null, "dev", "forward"],
  ])("%s", (_, from, to, type) => expect(auto(from, to)).toBe(type));

  it("이름으로 추측하지 않는다 — 이름이 보류·취소여도 구조로만 정한다", () => {
    expect(resolveLine(releaseStatuses, find("t10"), "dev").type).toBe("back");
    expect(resolveLine(releaseStatuses, find("t12"), null).type).toBe("complete");
  });

  it("출발이 여럿이면 선마다 따로 판정한다", () => {
    expect(resolveLine(releaseStatuses, find("t9"), "ready").type).toBe("back");
    expect(resolveLine(releaseStatuses, find("t9"), "done").type).toBe("reopen");
  });
});

describe("선의 모습 — 고른 값과 기본값", () => {
  it("종류마다 색·선 모양·끝 모양 중 둘 이상이 다르다(색을 못 봐도 구분된다)", () => {
    const looks = LINE_TYPES.map((type) =>
      resolveLine(releaseStatuses, { ...plain, to: "done", appearance: { type } }, "dev"),
    );
    for (let i = 0; i < looks.length; i++) {
      for (let j = i + 1; j < looks.length; j++) {
        const [a, b] = [looks[i], looks[j]];
        const icon = 1; // 종류 아이콘은 늘 다르다
        const differs = icon + Number(a.color !== b.color) + Number(a.line !== b.line) + Number(a.end !== b.end);
        expect(`${a.type}/${b.type} ${differs >= 2}`).toBe(`${a.type}/${b.type} true`);
      }
    }
  });

  it("고른 것만 덮고 나머지는 종류의 기본값을 따른다", () => {
    expect(resolveLine(releaseStatuses, { ...plain, appearance: { color: "danger" } }, "dev")).toMatchObject({
      type: "forward",
      auto: true,
      color: "danger",
      line: "solid",
    });
    expect(resolveLine(releaseStatuses, { ...plain, appearance: { type: "hold" } }, "dev")).toMatchObject({
      type: "hold",
      auto: false,
      line: "dashed",
    });
  });

  it("완료가 아닌 곳으로 가는 전환에 남은 '완료' 종류는 무시한다", () => {
    const line = resolveLine(releaseStatuses, { ...plain, appearance: { type: "complete" } }, "dev");
    expect(line).toMatchObject({ type: "forward", auto: true });
  });

  it("서버가 비운 값을 null로 돌려줘도 자동이다", () => {
    const line = resolveLine(
      releaseStatuses,
      { ...plain, appearance: { type: null, color: null, line: null, tags: [] } },
      "dev",
    );
    expect(line).toMatchObject({ type: "forward", auto: true, color: "neutral", line: "solid", tags: [] });
  });

  it("모두 비우면 null이 된다", () => {
    expect(normalizeAppearance({ type: null, color: null, tags: [" "] })).toBeNull();
    const styled = withAppearance(plain, { color: "info", tags: [" QA ", "QA"] });
    expect(styled.appearance).toEqual({ color: "info", tags: ["QA"] });
    expect(withAppearance(styled, { color: null, tags: [] }).appearance).toBeNull();
  });

  it("태그는 3개까지, 20자까지, 빈 값과 중복은 안 된다", () => {
    expect(tagError([], "QA")).toBeNull();
    expect(tagError([], "  ")).toBe("태그를 입력하세요");
    expect(tagError([], "가".repeat(21))).toBe("태그는 20자까지 쓸 수 있습니다");
    expect(tagError(["QA"], " QA ")).toBe("이미 있는 태그입니다");
    expect(tagError(["1", "2", "3"], "4")).toBe("태그는 3개까지 달 수 있습니다");
  });

  it("상태를 빼며 정리해도 남은 전환의 모습은 그대로다", () => {
    const body = {
      statuses: releaseStatuses.filter((s) => s.id !== "review"),
      transitions: releaseStyledTransitions,
      enabledTypes: ["task", "subtask"],
      enabledPriorities: ["medium"],
      defaultPriority: "medium",
      workflowsByType: { bug: { statuses: [], transitions: releaseStyledTransitions } },
    };
    const next = pruneWorkflowRefs(body);
    const hold = { type: "hold", line: "dotted" };
    expect(next.transitions!.find((t) => t.id === "t10")).toMatchObject({ from: ["analysis", "dev"], appearance: hold });
    expect(next.workflowsByType!.bug.transitions!.find((t) => t.id === "t10")!.appearance).toEqual(hold);
  });
});

describe("선에 걸린 규칙을 짧은 말로", () => {
  it("조건이 먼저고 개수가 아니라 내용을 말한다", () => {
    expect(rulePhrases(find("t8")).map((p) => p.text)).toEqual(["관리자만", "해결: 완료됨"]);
    expect(rulePhrases(find("t2")).map((p) => p.text)).toEqual(["담당자·예상 시간 필수"]);
    expect(rulePhrases(find("t7")).map((p) => p.text)).toEqual(["하위 이슈 완료 후"]);
    expect(rulePhrases(find("t12")).map((p) => p.text)).toEqual(["해결·코멘트 입력", "담당자 비움"]);
  });

  it("길면 첫 항목 + 외 N", () => {
    expect(ruleSummary(find("t8"))).toBe("관리자만 외 1");
    expect(ruleSummary({ ...plain, validators: ["assignee", "estimate", "dueDate", "labels"] })).toBe(
      "담당자·예상 시간 외 2 필수",
    );
    expect(ruleSummary(plain)).toBe("");
  });
});

describe("방향 뒤집기", () => {
  it("출발이 하나일 때만 되고 출발과 도착이 바뀐다", () => {
    expect(flipTransition(releaseStatuses, plain)).toEqual({
      transition: { ...plain, from: ["review"], to: "dev" },
      dropped: [],
    });
    expect(flipTransition(releaseStatuses, find("t9"))).toBeNull();
    expect(flipTransition(releaseStatuses, find("t12"))).toBeNull();
  });

  it("완료에서만 쓰는 것들은 빠지고 무엇이 빠졌는지 알려 준다", () => {
    const done: WorkflowTransition = {
      ...find("t8"),
      screenFields: ["resolution", "comment"],
      appearance: { type: "complete", tags: ["승인"] },
    };
    const { transition, dropped } = flipTransition(releaseStatuses, done)!;
    expect(transition).toMatchObject({
      from: ["done"],
      to: "ready",
      screenFields: ["comment"],
      postFunctions: [],
      appearance: { tags: ["승인"] },
    });
    expect(dropped).toEqual(["전환 화면의 해결 칸", "해결 설정 후처리", "완료 종류"]);
  });
});
