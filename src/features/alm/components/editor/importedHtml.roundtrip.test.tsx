import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen, waitFor } from "@testing-library/react";
import * as store from "../../store/jiraStore";
import { htmlToText, isEmptyHtml } from "../../store/richText";
import { RichTextEditor } from "./RichTextEditor";
import { RichTextView } from "./RichTextView";
import { editorHtml, typeMarkdown } from "./editorTestUtils";
import { editorRegistry } from "./editorTestRegistry";
import { inlineAttachmentId } from "./inlineImage";
// alm-backend·migration-service의 src/test/resources/fixtures/alm-import-api/html-cases.json과 같은 내용이어야 한다
import cases from "./__fixtures__/importHtmlCases.json";

/** 이관 엔진(JiraHtml)이 만드는 모양을 한데 모은 본문 */
const IMPORTED = [
  "<h2>배경</h2>",
  '<p>가 <strong>굵게 <code>코드</code></strong> <em>기울임</em> <s>취소</s><br>둘째 줄 <a href="https://a.example/x?y=1&amp;z=2"><code>링크 코드</code></a></p>',
  '<p><span data-type="mention" class="user-mention" data-id="42" data-label="김찬호">@김찬호</span> 확인 <a href="/alm/browse/DEMO-12">DEMO-12</a></p>',
  '<pre><code class="language-java">if (a &lt; b) {\n    return "  두 칸  ";\n}</code></pre>',
  "<table><tbody>",
  '<tr><th colspan="2"><p>머리</p></th><th><p>셋</p></th></tr>',
  '<tr><td rowspan="2"><p>가</p><ul><li><p>칸 안 목록</p></li></ul></td><td><p>나</p></td><td><p><img src="/api/alm/attachments/78/inline" alt="칸 그림.png"></p></td></tr>',
  '<tr><td><p>라</p></td><td><pre><code class="language-sql">select 1</code></pre></td></tr>',
  "</tbody></table>",
  '<ul data-type="taskList"><li data-type="taskItem" data-checked="true"><p>끝난 일</p></li><li data-type="taskItem" data-checked="false"><p>남은 일</p><ul data-type="taskList"><li data-type="taskItem" data-checked="true"><p>안쪽</p></li></ul></li></ul>',
  '<ol start="5"><li><p>다섯</p><ul><li><p>안쪽</p></li></ul></li><li><p>여섯</p></li></ol>',
  "<blockquote><p><strong>패널 제목</strong></p><p>내용</p></blockquote>",
  "<hr>",
  '<p><img src="/api/alm/attachments/77/inline" alt="화면.png"></p>',
].join("");

/** 뜻이 같은 표기 차이만 지운다 — 편집기가 붙이는 링크 target·체크 목록 껍데기·기본값 1인 칸 합치기·맨 글자의 문단 */
function canonical(html: string): string {
  const body = new DOMParser().parseFromString(html, "text/html").body;
  body.querySelectorAll("li[data-type='taskItem']").forEach((li) => {
    li.querySelector(":scope > label")?.remove();
    const content = li.querySelector(":scope > div");
    if (content) content.replaceWith(...content.childNodes);
  });
  for (const element of body.querySelectorAll("*")) {
    for (const name of ["target", "rel", "data-mention-suggestion-char"]) element.removeAttribute(name);
    for (const name of ["colspan", "rowspan"]) if (element.getAttribute(name) === "1") element.removeAttribute(name);
  }
  const inline = (node: Node) => node.nodeType === Node.TEXT_NODE || /^(STRONG|EM|S|CODE|A|SPAN|IMG|BR)$/.test(node.nodeName);
  for (const parent of [body, ...body.querySelectorAll("td, th, li, blockquote")]) {
    let paragraph: HTMLElement | null = null;
    for (const child of [...parent.childNodes]) {
      if (!inline(child)) {
        paragraph = null;
        continue;
      }
      if (!paragraph) {
        paragraph = document.createElement("p");
        parent.insertBefore(paragraph, child);
      }
      paragraph.append(child);
    }
  }
  // 속성 순서는 뜻이 없다
  const write = (node: Node): string => {
    if (node.nodeType === Node.TEXT_NODE) return (node.textContent ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;");
    const element = node as Element;
    const attrs = [...element.attributes].map((a) => ` ${a.name}="${a.value}"`).sort().join("");
    return `<${element.localName}${attrs}>${[...element.childNodes].map(write).join("")}</${element.localName}>`;
  };
  return [...body.childNodes].map(write).join("");
}

/** 열고, 맨 앞에 글자 하나를 쳐서 저장 본문을 받는다 */
async function typeOneAndSave(html: string): Promise<string> {
  const onChange = vi.fn();
  const { unmount } = render(<RichTextEditor label="설명" value={html} onChange={onChange} />);
  await screen.findByRole("textbox", { name: "설명" });
  expect(onChange).not.toHaveBeenCalled(); // 열기만 해서는 저장할 것이 생기지 않는다
  act(() => {
    editorRegistry.get("설명")!.commands.insertContentAt(0, "<p>덧붙임</p>");
  });
  const saved = onChange.mock.calls.at(-1)?.[0] as string;
  unmount();
  return saved;
}

describe("이관된 본문의 왕복 보존", () => {
  beforeEach(() => {
    vi.spyOn(store, "inlineAttachment").mockRejectedValue(new Error("첨부를 찾을 수 없습니다"));
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("표(칸 합치기)·그림·코드 언어·체크 목록·멘션·코드에 걸린 링크가 한 글자 고쳐 저장해도 그대로다", async () => {
    const saved = await typeOneAndSave(IMPORTED);
    expect(canonical(saved)).toBe(canonical(`<p>덧붙임</p>${IMPORTED}`));
    // 저장한 것을 다시 열어 저장해도 달라지지 않는다
    expect(canonical(await typeOneAndSave(saved))).toBe(canonical(`<p>덧붙임</p>${saved}`));
  });

  it.each(cases.map((c) => [c.name, c.sanitized] as const))("서버 허용 목록의 결과를 잃지 않는다 — %s", async (_name, html) => {
    expect(canonical(await typeOneAndSave(html))).toBe(canonical(`<p>덧붙임</p>${html}`));
  });

  it("칸 수가 안 맞는 표도 글자를 잃지 않는다 — 모자란 칸만 채운다", async () => {
    const saved = await typeOneAndSave(
      '<table><tbody><tr><td rowspan="3"><p>가</p></td><td><p>나</p></td><td><p>다</p></td></tr><tr><td><p>라</p></td></tr></tbody></table>',
    );
    for (const text of ["가", "나", "다", "라"]) expect(saved).toContain(`<p>${text}</p>`);
  });

  it("저장 본문에는 표 폭 style·colgroup이 붙지 않는다", async () => {
    const saved = await typeOneAndSave(IMPORTED);
    expect(saved).not.toMatch(/colgroup|style=|span="1"/);
  });

  it("서버가 막는 그림 주소는 화면도 노드로 받지 않는다", async () => {
    for (const src of [
      "https://t.example/p.gif",
      "//t.example/a",
      "/api/alm/attachments/77/inline/../x",
      "/api/alm/attachments/0/inline",
      "blob:http://localhost/1",
      "data:image/png;base64,AAAA",
    ]) {
      expect(inlineAttachmentId(src)).toBeNull();
      expect(await typeOneAndSave(`<p>가<img src="${src}"></p>`)).not.toContain("<img");
    }
    expect(inlineAttachmentId("/api/alm/attachments/77/inline")).toBe("77");
  });

  it("그림 주소 속성이 둘이면 검사한 그 값을 저장한다 — 검사하지 않은 값이 남지 않는다", async () => {
    const good = "/api/alm/attachments/77/inline";
    const evil = "https://t.example/p.gif";
    for (const [src, held] of [[good, evil], [evil, good]]) {
      const saved = await typeOneAndSave(`<p>가<img src="${src}" data-inline-src="${held}"></p>`);
      expect(saved).not.toContain("t.example");
    }
    expect(await typeOneAndSave(`<p>가<img src="${good}" data-inline-src="${evil}"></p>`)).toContain(`src="${good}"`);
  });

  it("칸 합치기는 서버와 같이 1~99만 받는다 — 터무니없는 값은 합치지 않은 칸이 된다", async () => {
    for (const bad of ["100", "100000000", "0", "-3", "1.5", "2x"]) {
      const saved = await typeOneAndSave(`<table><tbody><tr><td colspan="${bad}" rowspan="${bad}"><p>가</p></td></tr></tbody></table>`);
      expect(saved).toContain("<td><p>가</p></td>");
    }
    expect(await typeOneAndSave('<table><tbody><tr><td colspan="99"><p>가</p></td></tr></tbody></table>')).toContain('colspan="99"');
  });

  it("그림만 있는 본문을 빈 본문으로 보지 않는다", () => {
    expect(isEmptyHtml('<p><img src="/api/alm/attachments/7/inline" alt="가"></p>')).toBe(false);
    expect(isEmptyHtml("<table><tbody><tr><td><p></p></td></tr></tbody></table>")).toBe(false);
    expect(isEmptyHtml("<p></p>")).toBe(true);
    expect(htmlToText('<p>앞 <img src="/api/alm/attachments/7/inline" alt="a>b.png"> 뒤</p>')).toBe("앞 [이미지: a>b.png] 뒤");
  });
});

describe("본문 그림 보이기", () => {
  const revoke = vi.fn();
  beforeEach(() => {
    revoke.mockReset();
    let n = 0;
    vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: vi.fn(() => `blob:test/${++n}`), revokeObjectURL: revoke }));
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("인증 fetch로 받은 blob 주소는 화면에만 있고 저장 본문에는 API 주소가 남는다 — 닫으면 해제한다", async () => {
    const inline = vi.spyOn(store, "inlineAttachment").mockResolvedValue(new Blob(["x"], { type: "image/png" }));
    const body = '<p><img src="/api/alm/attachments/501/inline" alt="화면.png"></p>';
    const { unmount } = render(
      <>
        <RichTextEditor label="설명" value={body} onChange={() => {}} />
        <RichTextView html={body} />
      </>,
    );
    await waitFor(() => expect(screen.getAllByRole("img", { name: "화면.png" })).toHaveLength(2));
    for (const img of screen.getAllByRole("img", { name: "화면.png" })) expect(img.getAttribute("src")).toMatch(/^blob:/);
    expect(inline).toHaveBeenCalledTimes(1); // 설명과 댓글에 같은 그림이 있어도 한 번만 받는다
    expect(editorHtml("설명")).toContain('src="/api/alm/attachments/501/inline"');
    expect(editorHtml("설명")).not.toContain("blob:");

    vi.useFakeTimers();
    unmount();
    vi.runAllTimers();
    vi.useRealTimers();
    await waitFor(() => expect(revoke).toHaveBeenCalledTimes(1));
  });

  it("열 때도 칠 때도 닫을 때도 브라우저가 API 주소를 직접 부르지 않는다 — 화면 문서의 img에 src를 두지 않는다", async () => {
    vi.spyOn(store, "inlineAttachment").mockReturnValue(new Promise(() => {}));
    const onChange = vi.fn();
    const body = '<p>가<img src="/api/alm/attachments/503/inline" alt="화면.png"></p>';
    const setAttribute = vi.spyOn(Element.prototype, "setAttribute");
    const { unmount } = render(
      <>
        <RichTextEditor label="설명" value={body} onChange={onChange} />
        <RichTextView html={body} />
      </>,
    );
    expect(await screen.findAllByText("이미지 불러오는 중: 화면.png")).toHaveLength(2);
    typeMarkdown("설명", "나");
    expect(onChange).toHaveBeenLastCalledWith(expect.stringContaining('src="/api/alm/attachments/503/inline"'));
    unmount(); // 닫을 때도 EditorContent가 노드 뷰를 비우며 다시 그린다
    const live = setAttribute.mock.calls.filter(
      ([name], i) => name === "src" && (setAttribute.mock.contexts[i] as Element).ownerDocument === document,
    );
    expect(live).toEqual([]);
  });

  it("못 받으면 빈칸이 아니라 파일 이름과 함께 알린다", async () => {
    vi.spyOn(store, "inlineAttachment").mockRejectedValue(new Error("첨부를 찾을 수 없습니다"));
    render(<RichTextView html={'<p><img src="/api/alm/attachments/502/inline" alt="설계.png"></p>'} />);
    expect(await screen.findByText("이미지를 불러오지 못했습니다: 설계.png")).toBeInTheDocument();
  });
});
