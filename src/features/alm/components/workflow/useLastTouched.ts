import { useEffect, useRef } from "react";

/**
 * 마지막으로 누르거나 초점이 간 곳이 `root` 안인가. 선 라벨을 누르면 초점이 문서에 남아 키 이벤트만으로는
 * 어느 캔버스의 것인지 알 수 없다 — 한 화면에 캔버스가 둘(프로젝트·타입별)일 수 있다.
 */
export function useLastTouched(root: () => Element | null) {
  const rootOf = useRef(root);
  rootOf.current = root;
  const inside = useRef(false);
  useEffect(() => {
    const note = (event: Event) => {
      inside.current = event.target instanceof Node && rootOf.current()?.contains(event.target) === true;
    };
    document.addEventListener("pointerdown", note, true);
    document.addEventListener("focusin", note, true);
    return () => {
      document.removeEventListener("pointerdown", note, true);
      document.removeEventListener("focusin", note, true);
    };
  }, []);
  return inside;
}

/** 이 키 이벤트가 `root`의 것인가 — 그 안에서 났거나, 감싼 쪽(문서·모달)에서 났는데 마지막에 만진 곳이 여기일 때 */
export function ownsKey(event: KeyboardEvent, root: Element | null, touched: boolean): boolean {
  const at = event.target;
  return at instanceof Element && root !== null && (root.contains(at) || (touched && at.contains(root)));
}
