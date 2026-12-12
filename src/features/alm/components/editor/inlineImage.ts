import { mergeAttributes, Node } from "@tiptap/core";
import { acquireInlineImage, type InlineImageHandle } from "./inlineImageUrls";

/** 저장해도 되는 그림 주소 — alm-backend 이관 정화기(`ImportedHtml.INLINE_IMAGE`)와 같은 식이다. 바깥 그림·blob 주소는 노드가 되지 않는다 */
const INLINE_IMAGE_SRC = /^\/api\/alm\/attachments\/([1-9]\d{0,18})\/inline$/;

export function inlineAttachmentId(src: string | null | undefined): string | null {
  return INLINE_IMAGE_SRC.exec(src ?? "")?.[1] ?? null;
}

/**
 * 본문 안 첨부 그림 — 문서(저장 HTML)에는 언제나 API 주소만 있고, 화면에 그리는 blob 주소는 노드 뷰의 DOM에만 있다.
 * 그래서 `getHTML()`·복사에 blob 주소가 새지 않는다. API가 JWT를 요구해 `<img src>`로 바로 못 부른다.
 */
export const InlineImage = Node.create({
  name: "image",
  inline: true,
  group: "inline",
  atom: true,
  draggable: true,

  addAttributes() {
    return {
      src: { default: null },
      alt: { default: "" },
    };
  },

  parseHTML() {
    return [{ tag: "img[src]", getAttrs: (element) => (inlineAttachmentId(element.getAttribute("src")) ? null : false) }];
  },

  renderHTML({ HTMLAttributes }) {
    return ["img", mergeAttributes(HTMLAttributes)];
  },

  renderText({ node }) {
    return `[이미지: ${node.attrs.alt || "이름 없음"}]`;
  },

  addNodeView() {
    return ({ node }) => {
      const id = inlineAttachmentId(node.attrs.src);
      const name = String(node.attrs.alt || "") || "첨부 이미지";
      const dom = document.createElement("span");
      dom.className = "rich-image";
      dom.contentEditable = "false";
      let alive = true;
      let handle: InlineImageHandle | null = null;
      let observer: IntersectionObserver | null = null;

      const say = (text: string, failed: boolean) => {
        const note = document.createElement("span");
        note.className = failed ? "rich-image-note is-failed" : "rich-image-note";
        note.textContent = text;
        dom.replaceChildren(note);
      };

      const load = () => {
        if (!id || handle) return;
        handle = acquireInlineImage(id);
        handle.url.then(
          (url) => {
            if (!alive) return;
            const img = document.createElement("img");
            img.src = url;
            img.alt = name;
            img.draggable = false;
            dom.replaceChildren(img);
          },
          (error: unknown) => {
            if (!alive) return;
            say(`이미지를 불러오지 못했습니다: ${name}`, true);
            dom.title = error instanceof Error ? error.message : String(error);
          },
        );
      };

      say(`이미지 불러오는 중: ${name}`, false);
      // 그림이 많은 이슈에서 안 보이는 것까지 한꺼번에 받지 않는다
      if (typeof IntersectionObserver === "function") {
        observer = new IntersectionObserver(
          (entries) => {
            if (!entries.some((entry) => entry.isIntersecting)) return;
            observer?.disconnect();
            load();
          },
          { rootMargin: "400px" },
        );
        observer.observe(dom);
      } else {
        load();
      }

      return {
        dom,
        // 안쪽 DOM은 우리가 바꾼다 — ProseMirror가 사용자의 편집으로 읽지 않게
        ignoreMutation: () => true,
        destroy: () => {
          alive = false;
          observer?.disconnect();
          handle?.release();
        },
      };
    };
  },
});
