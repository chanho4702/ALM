import { useSyncExternalStore } from "react";
import { jiraImport } from "../store/jiraImport";
import { JIRA_VALUES_MAX, type JiraImportValues, type JiraValueDecision } from "../store/model/jiraImport";
import { messageOf } from "./labels";

/**
 * 짝짓기 저장 줄 — 화면이 아니라 작업마다 하나다. 단계를 옮기거나 작업 목록에 나갔다 와도 저장은 이어지고,
 * 글쓴이는 첫 실행 때 굳어지므로 실행 단계가 이 줄이 비었는지 보고 시작을 연다.
 */
export interface MatchSaves {
  /** 아직 답을 못 받은 저장 수 */
  pending: number;
  /** 저장하지 못한 짝 — 다시 저장하거나 버릴 때까지 남는다 */
  failed: readonly JiraValueDecision[];
  error: string | null;
}

const NONE: MatchSaves = { pending: 0, failed: [], error: null };
const states = new Map<string, MatchSaves>();
const tails = new Map<string, Promise<unknown>>();
const listeners = new Set<() => void>();

const stateOf = (jobId: string) => states.get(jobId) ?? NONE;
const keyOf = (item: JiraValueDecision) => `${item.kind}:${item.sourceId}`;

function without(failed: readonly JiraValueDecision[], items: JiraValueDecision[]) {
  const keys = new Set(items.map(keyOf));
  return failed.filter((item) => !keys.has(keyOf(item)));
}

const warnBeforeUnload = (event: BeforeUnloadEvent) => event.preventDefault();

function update(jobId: string, patch: Partial<MatchSaves>): void {
  states.set(jobId, { ...stateOf(jobId), ...patch });
  // 새로고침·창 닫기는 보내던 저장을 끊을 수 있다 — 저장 중일 때만 브라우저가 묻게 한다
  if ([...states.values()].some((state) => state.pending > 0)) window.addEventListener("beforeunload", warnBeforeUnload);
  else window.removeEventListener("beforeunload", warnBeforeUnload);
  listeners.forEach((listener) => listener());
}

/** 지금까지 줄 선 저장이 모두 끝날 때까지 기다린다 */
export const matchSavesIdle = (jobId: string): Promise<unknown> => tails.get(jobId) ?? Promise.resolve();

/**
 * 저장을 줄 끝에 세운다 — 응답이 목록 전체라 순서가 뒤집히면 방금 고른 값이 옛 값으로 돌아간다.
 * 뒤에 선 저장이 없으면 서버의 최신 목록을, 있으면 null을 준다. 실패하면 남겨 두고 던진다.
 */
export function saveMatches(jobId: string, items: JiraValueDecision[]): Promise<JiraImportValues | null> {
  update(jobId, { pending: stateOf(jobId).pending + 1 });
  const run = matchSavesIdle(jobId).then(async () => {
    let at = 0;
    let values: JiraImportValues | null = null;
    let patch: Partial<MatchSaves> = {};
    try {
      for (; at < items.length; at += JIRA_VALUES_MAX) {
        values = await jiraImport.saveValues(jobId, items.slice(at, at + JIRA_VALUES_MAX));
      }
      const failed = without(stateOf(jobId).failed, items);
      patch = { failed, ...(failed.length === 0 ? { error: null } : {}) };
    } catch (e) {
      patch = { failed: [...without(stateOf(jobId).failed, items), ...items.slice(at)], error: messageOf(e) };
      throw e;
    } finally {
      update(jobId, { ...patch, pending: stateOf(jobId).pending - 1 });
    }
    return stateOf(jobId).pending === 0 ? values : null;
  });
  tails.set(jobId, run.catch(() => {}));
  return run;
}

/** 저장하지 못한 짝을 버리고 서버에 저장된 대로 둔다 */
export const dropFailedMatches = (jobId: string) => update(jobId, { failed: [], error: null });

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

export const useMatchSaves = (jobId: string): MatchSaves => useSyncExternalStore(subscribe, () => stateOf(jobId));

export function __resetMatchSavesForTest(): void {
  states.clear();
  tails.clear();
  window.removeEventListener("beforeunload", warnBeforeUnload);
}
