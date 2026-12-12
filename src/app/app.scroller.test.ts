import { describe, expect, it } from "vitest";
import appCss from "./app.css?raw";

describe("본문 스크롤 컨테이너", () => {
  // 스위치·체크박스의 숨은 input은 position:absolute다. 스크롤 컨테이너가 기준이 아니면
  // 문서 자체가 내용 길이만큼 늘어나 셸(상단바·사이드바)이 밀려 올라간다.
  it("본문이 안쪽 absolute 요소의 기준이 된다", () => {
    const plain = appCss.replace(/\/\*[\s\S]*?\*\//g, "");
    const body = /(?:^|\})\s*\.jira-main\s*\{([^}]*)\}/.exec(plain)?.[1] ?? "";
    expect(body).toMatch(/overflow-y:\s*auto/);
    expect(body).toMatch(/position:\s*relative/);
  });

  // 셸은 100dvh에 묶이고 넘침을 숨긴다 — 이 상자가 스크롤하지 않으면 검색·설정 화면의 아래쪽에 닿을 수 없다.
  it("프로젝트 뷰 밖 화면도 셸 안에서 스크롤된다", () => {
    const plain = appCss.replace(/\/\*[\s\S]*?\*\//g, "");
    const body = /(?:^|\})\s*\.app-shell-content\s*\{([^}]*)\}/.exec(plain)?.[1] ?? "";
    expect(body).toMatch(/overflow-y:\s*auto/);
    expect(body).toMatch(/position:\s*relative/);
  });
});
