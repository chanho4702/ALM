import { describe, expect, it } from "vitest";
import appCss from "./app.css?raw";
import boardCss from "../features/alm/components/board-workflow.css?raw";

/** 괄호 밖 쉼표로만 선택자 목록을 나눈다(`:where(.a, .b)`는 한 덩어리) */
function splitTopLevel(list: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let current = "";
  for (const ch of list) {
    if (ch === "(") depth += 1;
    if (ch === ")") depth -= 1;
    if (ch === "," && depth === 0) {
      parts.push(current);
      current = "";
    } else current += ch;
  }
  parts.push(current);
  return parts;
}

/** 주석을 지운 CSS에서 (선택자, 선언 블록) 쌍을 뽑는다 — @container·@media 안쪽 규칙도 잡힌다 */
function rules(css: string): { selector: string; body: string }[] {
  const plain = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const out: { selector: string; body: string }[] = [];
  for (const match of plain.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    for (const selector of splitTopLevel(match[1])) out.push({ selector: selector.trim(), body: match[2] });
  }
  return out;
}

/** 단순 명시도(클래스·속성·가상 클래스 개수) — `:where()` 안은 0이다 */
function classSpecificity(selector: string): number {
  const stripped = selector.replace(/:where\([^)]*\)/g, "");
  const classes = stripped.match(/\.[\w-]+/g)?.length ?? 0;
  const attrs = stripped.match(/\[[^\]]*\]/g)?.length ?? 0;
  const pseudo = stripped.match(/(?<!:):(?!:)[\w-]+/g)?.length ?? 0;
  return classes + attrs + pseudo;
}

const ISSUE_CARD = /\.issue-card(?![\w-])/;
const STATE_PROPS = /\b(background|box-shadow|border-color|outline)\s*:/;

describe("보드 카드 CSS 명시도 — 상태 규칙이 기본 규칙을 덮는다", () => {
  it("app.css의 issue-card 면 규칙(배경·그림자·테두리)은 클래스 하나(0,1,0)를 넘지 않는다", () => {
    const surface = rules(appCss).filter(
      ({ selector, body }) =>
        ISSUE_CARD.test(selector) &&
        !selector.replace(/:where\([^)]*\)/g, "").includes(":") &&
        STATE_PROPS.test(body),
    );
    expect(surface.length).toBeGreaterThan(0);
    for (const { selector } of surface) {
      // DS Card :focus-visible(0,2,0)·.issue-card.is-flagged(0,2,0)이 이겨야 한다
      expect({ selector, specificity: classSpecificity(selector) }).toEqual({ selector, specificity: 1 });
    }
  });

  it("blocked(is-flagged) 규칙은 기본 면 규칙보다 명시도가 높다", () => {
    const flagged = rules(boardCss).find(({ selector }) => selector === ".issue-card.is-flagged");
    expect(flagged).toBeDefined();
    expect(flagged!.body).toMatch(/background:/);
    expect(classSpecificity(flagged!.selector)).toBeGreaterThan(1);
  });

  it("같은 클래스를 반복해 명시도를 올리지 않는다", () => {
    expect(appCss).not.toMatch(/\.issue-card\.issue-card/);
  });
});
