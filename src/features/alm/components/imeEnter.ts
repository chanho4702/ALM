import type { KeyboardEvent } from "react";

/**
 * 한글 IME 조합을 확정하는 Enter인가 — Chrome·Firefox는 `isComposing: true`, Safari는 compositionend 뒤라
 * `isComposing: false`지만 keyCode 229를 싣는다(단축키 판정 `keyboardShortcuts.ts`와 같은 기준).
 */
function isImeEnter(event: KeyboardEvent<HTMLElement>): boolean {
  return event.key === "Enter" && (event.nativeEvent.isComposing || event.keyCode === 229);
}

/**
 * 인라인 생성 폼의 입력 onKeyDown에 건다 — 조합 확정 Enter의 기본 동작(폼 암묵 제출)을 막아 이슈가 만들어지지 않게 한다.
 * 확정된 뒤의 Enter는 그대로 제출된다(N10 후속).
 */
export function preventImeEnterSubmit(event: KeyboardEvent<HTMLElement>): void {
  if (isImeEnter(event)) event.preventDefault();
}
