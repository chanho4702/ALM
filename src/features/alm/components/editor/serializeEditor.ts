import type { Editor } from "@tiptap/core";
import { DOMSerializer } from "@tiptap/pm/model";
import { releaseInlineSrc } from "./inlineImage";

/**
 * 저장할 HTML — `editor.getHTML()` 대신 쓴다. 첨부 그림은 화면 DOM에서 주소를 `src`에 두지 않으므로(inlineImage.ts)
 * 화면과 떨어진 문서에서 만들고 거기서만 `src`를 되돌린다.
 */
export function serializeEditor(editor: Editor): string {
  const inert = document.implementation.createHTMLDocument();
  const container = inert.createElement("div");
  DOMSerializer.fromSchema(editor.schema).serializeFragment(editor.state.doc.content, { document: inert }, container);
  releaseInlineSrc(container);
  return container.innerHTML;
}
