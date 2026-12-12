import { Extension, textblockTypeInputRule } from "@tiptap/core";
import type { AnyExtension } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import TaskList from "@tiptap/extension-task-list";
import TaskItem from "@tiptap/extension-task-item";
import Code from "@tiptap/extension-code";
import Table from "@tiptap/extension-table";
import TableRow from "@tiptap/extension-table-row";
import TableCell from "@tiptap/extension-table-cell";
import TableHeader from "@tiptap/extension-table-header";
import { InlineImage } from "./inlineImage";
import "./taskList.css";
import "./richMedia.css";

/**
 * 설명·코멘트 저장 포맷(HTML)의 **스키마 확장 단일 원천** — 편집기(RichTextEditor)와 읽기 전용 렌더(RichTextView)가
 * 같은 목록을 쓴다. 갈라지면 편집기에서 만든 노드(체크 목록 등)가 렌더에서 떨어진다.
 *
 * 마크다운 단축 입력(StarterKit 입력 규칙 + 여기): `#`·`##`(제목 2) · `###`(제목 3) · `-`/`*` 글머리 · `1.` 번호 ·
 * `[]`/`[ ]`/`[x]` 체크 목록 · `>` 인용 · ``` 코드 블록 · `**굵게**` · `` `코드` ``.
 */

/** `# ` — 저장 포맷의 제목은 2·3단계뿐이라 한 단계 `#`도 제목 2로 받는다(Linear처럼 `#`로 제목을 연다) */
const SingleHashHeading = Extension.create({
  name: "singleHashHeading",
  addInputRules() {
    const heading = this.editor.schema.nodes.heading;
    if (!heading) return [];
    return [textblockTypeInputRule({ find: /^#\s$/, type: heading, getAttributes: () => ({ level: 2 }) })];
  },
});

/**
 * 표 — 칸 합치기(colspan·rowspan)를 지킨다. 기본 확장은 저장 HTML에 `<colgroup>`과 폭 style을 붙이는데,
 * 우리는 폭을 다루지 않으므로 서버 허용 목록(alm-backend `ImportedHtml`)과 같은 모양인 `table > tbody`만 남긴다.
 */
const PlainTable = Table.extend({
  renderHTML({ HTMLAttributes }) {
    return ["table", HTMLAttributes, ["tbody", 0]];
  },
});

/** 합칠 수 있는 칸 수 — 서버 정화기(`ImportedHtml.SPAN_COUNT`)와 같은 1~99. 붙여넣은 표의 큰 값은 ProseMirror가 그만큼 일해 화면이 멎는다 */
const SPAN_COUNT = /^[1-9]\d?$/;

/** 합치지 않은 칸에 `colspan="1"`을 붙이지 않는다 — 큰 표가 설명 글자 수 상한(5만)을 껍데기로 채우지 않게 */
const span = (name: "colspan" | "rowspan") => ({
  default: 1,
  parseHTML: (element: HTMLElement) => {
    const value = element.getAttribute(name) ?? "";
    return SPAN_COUNT.test(value) ? Number(value) : 1;
  },
  renderHTML: (attributes: Record<string, unknown>) => (attributes[name] === 1 ? {} : { [name]: attributes[name] }),
});
const spans = { colspan: span("colspan"), rowspan: span("rowspan") };
const PlainCell = TableCell.extend({
  addAttributes() {
    return { ...this.parent?.(), ...spans };
  },
});
const PlainHeader = TableHeader.extend({
  addAttributes() {
    return { ...this.parent?.(), ...spans };
  },
});

/** 기본 인라인 코드는 다른 서식을 모두 밀어낸다 — `<a><code>…</code></a>`를 열기만 해도 링크가 사라진다 */
const CombinableCode = Code.extend({ excludes: "" });

export function richTextSchemaExtensions(): AnyExtension[] {
  return [
    StarterKit.configure({ heading: { levels: [2, 3] }, code: false }),
    CombinableCode,
    TaskList,
    // 체크 목록 안에 다른 목록을 둘 수 있게(편집기·렌더 동일)
    TaskItem.configure({ nested: true }),
    SingleHashHeading,
    PlainTable.configure({ resizable: false }),
    TableRow,
    PlainHeader,
    PlainCell,
    InlineImage,
  ];
}
