import { describe, expect, it } from "vitest";

/**
 * 화면은 프로젝트 이슈를 전부 읽지 않는다(ALM-2) — 5만 건이면 `listIssues`는 요청 250번이다.
 * 건수는 aggregateIssues, 몇 건은 findIssues, 많이 필요하면 상한이 있는 listIssueWindow를 쓴다.
 */
const sources = import.meta.glob<string>(["../**/*.{ts,tsx}", "!../**/*.test.*", "!../store/**", "!../jira-import/**"], {
  eager: true,
  query: "?raw",
  import: "default",
});

describe("listIssues 사용 금지", () => {
  it("스토어 밖에서 listIssues를 부르지 않는다", () => {
    expect(Object.keys(sources).length).toBeGreaterThan(50);
    const offenders = Object.entries(sources).filter(([, code]) => /\blistIssues\b/.test(code)).map(([path]) => path);
    expect(offenders).toEqual([]);
  });
});
