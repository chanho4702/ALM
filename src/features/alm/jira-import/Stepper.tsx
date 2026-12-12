import { useEffect, useRef } from "react";
import { Check } from "lucide-react";
import { STEPS, type StepId } from "./steps";

/** 6단계 표시 — 열 수 있는 단계는 눌러서 되돌아가 본다 */
export function Stepper({
  current,
  reached = current,
  canOpen,
  onOpen,
}: {
  /** 지금 보고 있는 단계 */
  current: StepId;
  /** 작업이 실제로 와 있는 단계 — 그 앞은 끝난 것으로 표시한다 */
  reached?: StepId;
  canOpen: (step: StepId) => boolean;
  onOpen?: (step: StepId) => void;
}) {
  const indexOf = (id: StepId) => STEPS.findIndex((step) => step.id === id);
  // 서버 상태는 화면에서 앞으로 넘긴 단계를 모른다 — 더 나아간 쪽을 쓴다
  const reachedIndex = Math.max(indexOf(reached), indexOf(current));
  const currentRef = useRef<HTMLLIElement | null>(null);
  // 좁은 화면에서는 옆으로 넘치므로 지금 단계가 보이게 한다
  useEffect(() => {
    // 중괄호 필수 — 최신 Chromium은 값을 돌려주고, 그 값이 정리 함수로 불려 화면이 죽는다
    currentRef.current?.scrollIntoView?.({ block: "nearest", inline: "center" });
  }, [current]);
  return (
    <ol className="jira-import-steps" aria-label="가져오기 단계">
      {STEPS.map((step, index) => {
        const done = index < reachedIndex && step.id !== current;
        const className = step.id === current ? "is-current" : done ? "is-done" : undefined;
        return (
          <li key={step.id} ref={step.id === current ? currentRef : undefined} className={className}>
            <button
              type="button"
              aria-current={step.id === current ? "step" : undefined}
              disabled={!canOpen(step.id)}
              onClick={() => onOpen?.(step.id)}
            >
              <span className="jira-import-step-index" aria-hidden>
                {done ? <Check size={14} /> : index + 1}
              </span>
              {step.label}
            </button>
          </li>
        );
      })}
    </ol>
  );
}
