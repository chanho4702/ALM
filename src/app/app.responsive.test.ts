import { describe, expect, it } from "vitest";
import css from "./app.css?raw";

describe("제품 화면 반응형 CSS", () => {
  it("모바일 보드는 한 열을 화면 폭에 맞추고 열 단위로 스냅한다", () => {
    expect(css).toMatch(
      /@media \(max-width: 640px\)[\s\S]*?--alm-board-column-width:\s*min\(26rem, calc\(100cqw - var\(--chanho-space-400\)\)\);/,
    );
    expect(css).toMatch(
      /@media \(max-width: 640px\)[\s\S]*?\.board-columns\s*\{[^}]*scroll-padding-inline:\s*var\(--alm-content-gutter\);[^}]*scroll-snap-type:\s*x mandatory;/,
    );
  });

  it("홈 행은 640px 이하에서 키·추천 이유를 숨기지 않고 둘째 줄로 접는다", () => {
    // 640px 컨테이너 블록은 여럿이다 — 홈 행 규칙이 든 블록을 고른다
    const narrow =
      [...css.matchAll(/@container \(max-width: 640px\) \{([\s\S]*?)\r?\n\}/g)]
        .map((match) => match[1])
        .find((block) => block.includes(".home-row {")) ?? "";
    expect(narrow).toContain(".home-row {");
    // 숨김 규칙에 키·이유가 없다(화면과 접근성 트리 양쪽에서 사라지지 않게)
    for (const block of narrow.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      if (/display:\s*none/.test(block[2])) {
        expect(block[1]).not.toMatch(/\.home-row-(key|reason)\b/);
      }
    }
    expect(narrow).toMatch(/grid-template-areas:\s*"glyph title title status"\s*". key reason priority";/);
    expect(narrow).toMatch(/\.home-row-key\s*\{\s*grid-area:\s*key;/);
    expect(narrow).toMatch(/\.home-row-reason\s*\{\s*grid-area:\s*reason;/);
  });
});
