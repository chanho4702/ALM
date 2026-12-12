import { inlineAttachment } from "../../store/jiraStore";

/** 편집기가 내용을 다시 넣을 때(노드 뷰 파괴 → 생성) 같은 그림을 또 받지 않게 잠깐 들고 있는 시간 */
const KEEP_MS = 2_000;

interface Entry {
  refs: number;
  url: Promise<string>;
  timer?: ReturnType<typeof setTimeout>;
}

/** 첨부 id → 지금 화면에 있는 그림의 object URL. 같은 그림이 설명과 댓글에 있어도 한 번만 받는다 */
const entries = new Map<string, Entry>();

async function createUrl(id: string): Promise<string> {
  const blob = await inlineAttachment(id);
  if (blob.type && !blob.type.startsWith("image/")) throw new Error("이미지 파일이 아닙니다");
  if (typeof URL.createObjectURL !== "function") throw new Error("이 브라우저는 이미지 미리보기를 지원하지 않습니다");
  return URL.createObjectURL(blob);
}

export interface InlineImageHandle {
  url: Promise<string>;
  /** 다 썼으면 부른다 — 마지막 사용자가 놓으면 잠시 뒤 주소를 해제(revoke)한다 */
  release: () => void;
}

export function acquireInlineImage(id: string): InlineImageHandle {
  let entry = entries.get(id);
  if (entry) {
    clearTimeout(entry.timer);
    entry.refs += 1;
  } else {
    entry = { refs: 1, url: createUrl(id) };
    entries.set(id, entry);
  }
  const held = entry;
  // 실패는 들고 있지 않는다 — 다음에 열 때 다시 받는다
  held.url.catch(() => {
    if (entries.get(id) === held) entries.delete(id);
  });
  let released = false;
  return {
    url: held.url,
    release: () => {
      if (released) return;
      released = true;
      held.refs -= 1;
      if (held.refs > 0) return;
      held.timer = setTimeout(() => {
        if (entries.get(id) === held) entries.delete(id);
        held.url.then(
          (url) => URL.revokeObjectURL?.(url),
          () => undefined,
        );
      }, KEEP_MS);
    },
  };
}
