/**
 * 워크플로를 그래프로 읽는 순수 함수 — 시작 상태, 앞/뒤 방향, 정상 흐름, 도달 범위, 점검.
 * 배치(`workflowLayout`)·경로(`workflowRoutes`)·화면(`WorkflowCanvas`)이 같은 해석을 쓴다. DOM·스토어 없음.
 */
import type { StatusKind, WorkflowStatus, WorkflowTransition } from "../../store/types";
import { KIND_ORDER, statusKind } from "../labels";

/** 캔버스에 그리는 선 하나 — 출발이 여럿인 전환은 출발마다 선이 하나다 */
export interface WorkflowLink {
  /** `${transitionId}:${source}` */
  id: string;
  transitionId: string;
  source: string;
  target: string;
  /** 흐름 순서로 앞인가 뒤인가 — 배치와 궤도를 가른다. 선의 **종류**(진행·완료·되돌리기…)는 `workflowLines`가 정한다 */
  direction: "forward" | "back";
  /** 정상 흐름(한 줄로 곧게 읽히는 줄기)의 선 */
  spine: boolean;
}

export type WorkflowIssueCode = "no-in" | "no-out" | "unreachable" | "no-finish";

export interface WorkflowIssue {
  statusId: string;
  code: WorkflowIssueCode;
}

export const ISSUE_TEXT: Record<WorkflowIssueCode, string> = {
  "no-in": "들어오는 전환이 없습니다",
  "no-out": "나가는 전환이 없습니다",
  unreachable: "시작 상태에서 올 수 없습니다",
  "no-finish": "완료까지 갈 수 없습니다",
};

/** 흐름 순서 — 의미(할 일 → 진행 중 → 완료)가 먼저, 같은 의미 안에서는 상태 순서 */
export function flowOrder(statuses: WorkflowStatus[]): WorkflowStatus[] {
  return [...statuses].sort(
    (a, b) =>
      KIND_ORDER[statusKind(statuses, a.id)] - KIND_ORDER[statusKind(statuses, b.id)] || a.order - b.order,
  );
}

/**
 * 새 이슈가 놓이는 상태 — 서버 `SchemeService.defaultStatus`·목업 `defaultStatusFor`와 같은 규칙:
 * 첫 '할 일' 의미 상태, 없으면 첫 상태.
 */
export function startStatusId(statuses: WorkflowStatus[]): string | null {
  const sorted = [...statuses].sort((a, b) => a.order - b.order);
  return (sorted.find((s) => statusKind(statuses, s.id) === "new") ?? sorted[0])?.id ?? null;
}

/** 모든 상태에서 올 수 있는 전환(`from: []`) — 선이 아니라 도착 카드의 칩으로 그린다 */
export function globalTransitionsTo(transitions: WorkflowTransition[], statusId: string): WorkflowTransition[] {
  return transitions.filter((t) => t.from.length === 0 && t.to === statusId);
}

/** 전환 → 선. 깨진 참조와 자기 자신으로 가는 출발은 그리지 않는다 */
export function buildLinks(statuses: WorkflowStatus[], transitions: WorkflowTransition[]): WorkflowLink[] {
  const rank = new Map(flowOrder(statuses).map((s, i) => [s.id, i]));
  const links: WorkflowLink[] = [];
  for (const t of transitions) {
    const to = rank.get(t.to);
    if (to === undefined) continue;
    for (const source of new Set(t.from)) {
      const from = rank.get(source);
      if (from === undefined || source === t.to) continue;
      links.push({
        id: `${t.id}:${source}`,
        transitionId: t.id,
        source,
        target: t.to,
        direction: to > from ? "forward" : "back",
        spine: false,
      });
    }
  }
  const spine = spinePath(statuses, links);
  const next = new Map(spine.slice(1).map((id, i) => [spine[i], id]));
  const taken = new Set<string>();
  return links.map((link) => {
    if (link.direction !== "forward" || next.get(link.source) !== link.target || taken.has(link.source)) return link;
    taken.add(link.source); // 같은 두 상태를 잇는 전환이 둘이면 하나만 줄기다
    return { ...link, spine: true };
  });
}

/**
 * 정상 흐름 — 앞으로 가는 선만 따라 시작 상태에서 완료까지 가는 가장 긴 길. 되돌리기는 계산에서 빠지므로
 * 순환이 있어도 흔들리지 않는다. 시작에서 완료에 못 닿으면 시작에서 가장 멀리 가는 길, 시작이 외톨이면
 * 전체에서 가장 나은 길을 쓴다.
 */
export function spinePath(
  statuses: WorkflowStatus[],
  links: Pick<WorkflowLink, "source" | "target" | "direction">[],
): string[] {
  const order = flowOrder(statuses).map((s) => s.id);
  const rank = new Map(order.map((id, i) => [id, i]));
  const forward = new Map<string, string[]>();
  for (const link of links) {
    if (link.direction !== "forward") continue;
    forward.set(link.source, [...(forward.get(link.source) ?? []), link.target]);
  }
  interface Best {
    finishes: boolean;
    length: number;
    next: string | null;
  }
  const best = new Map<string, Best>();
  for (const id of [...order].reverse()) {
    let pick: Best = { finishes: statusKind(statuses, id) === "complete", length: 1, next: null };
    const targets = [...(forward.get(id) ?? [])].sort((a, b) => rank.get(a)! - rank.get(b)!);
    for (const target of targets) {
      const tail = best.get(target)!;
      const longer = tail.length + 1 > pick.length;
      if ((tail.finishes && !pick.finishes) || (tail.finishes === pick.finishes && longer)) {
        pick = { finishes: tail.finishes, length: tail.length + 1, next: target };
      }
    }
    best.set(id, pick);
  }
  const walk = (from: string) => {
    const path = [from];
    for (let cur = best.get(from)?.next; cur; cur = best.get(cur)?.next) path.push(cur);
    return path;
  };
  const start = startStatusId(statuses);
  if (start && best.get(start)!.length > 1) return walk(start);
  let head: string | null = null;
  for (const id of order) {
    const b = best.get(id)!;
    const h = head ? best.get(head)! : null;
    if (b.length > 1 && (!h || (b.finishes && !h.finishes) || (b.finishes === h.finishes && b.length > h.length))) head = id;
  }
  return head ? walk(head) : [];
}

/**
 * 도달 범위 — `down`은 이 상태에서 갈 수 있는 모든 상태, `up`은 이 상태로 올 수 있는 모든 상태.
 * "모든 상태에서" 전환도 길로 친다. 자기 자신은 빼고 돌려준다.
 */
export function reachOf(
  statuses: WorkflowStatus[],
  transitions: WorkflowTransition[],
  from: string,
  way: "up" | "down",
): Set<string> {
  const ids = statuses.map((s) => s.id);
  const valid = new Set(ids);
  const next = new Map<string, Set<string>>(ids.map((id) => [id, new Set()]));
  for (const t of transitions) {
    if (!valid.has(t.to)) continue;
    for (const source of t.from.length === 0 ? ids : t.from) {
      if (!valid.has(source) || source === t.to) continue;
      if (way === "down") next.get(source)!.add(t.to);
      else next.get(t.to)!.add(source);
    }
  }
  const seen = new Set<string>([from]);
  const queue = [from];
  while (queue.length > 0) {
    for (const id of next.get(queue.shift()!) ?? []) {
      if (seen.has(id)) continue;
      seen.add(id);
      queue.push(id);
    }
  }
  seen.delete(from);
  return seen;
}

/**
 * 워크플로 점검 — 막힌 상태를 찾는다. 전환이 하나도 없으면 자유 이동이라 점검할 것이 없다.
 * 상태마다 원인에 가까운 것 하나씩만 낸다(들어오는 길이 없으면 "시작에서 못 온다"는 말은 군더더기).
 */
export function checkWorkflow(statuses: WorkflowStatus[], transitions: WorkflowTransition[]): WorkflowIssue[] {
  const valid = new Set(statuses.map((s) => s.id));
  const live = transitions.filter((t) => valid.has(t.to));
  if (live.length === 0) return [];
  const start = startStatusId(statuses);
  const issues: WorkflowIssue[] = [];
  const fromStart = start ? reachOf(statuses, live, start, "down") : new Set<string>();
  const kindOf = (id: string): StatusKind => statusKind(statuses, id);
  for (const status of [...statuses].sort((a, b) => a.order - b.order)) {
    const id = status.id;
    if (id !== start) {
      if (reachesDirectly(live, valid, id, "in") === 0) issues.push({ statusId: id, code: "no-in" });
      else if (!fromStart.has(id)) issues.push({ statusId: id, code: "unreachable" });
    }
    if (kindOf(id) !== "complete") {
      if (reachesDirectly(live, valid, id, "out") === 0) issues.push({ statusId: id, code: "no-out" });
      else if (![...reachOf(statuses, live, id, "down")].some((to) => kindOf(to) === "complete")) {
        issues.push({ statusId: id, code: "no-finish" });
      }
    }
  }
  return issues;
}

function reachesDirectly(transitions: WorkflowTransition[], valid: Set<string>, id: string, way: "in" | "out"): number {
  return transitions.filter((t) => {
    if (t.from.length === 0) return way === "in" ? t.to === id : t.to !== id;
    const from = t.from.filter((source) => valid.has(source) && source !== t.to);
    return way === "in" ? t.to === id && from.length > 0 : from.includes(id);
  }).length;
}

/** 자동으로 붙은 이름("A → B"·"B로")인가 — 선 위에서는 군더더기라 감춘다 */
export function isAutoName(transition: WorkflowTransition, nameOf: (id: string) => string): boolean {
  const name = transition.name.trim();
  const to = nameOf(transition.to);
  if (name === "" || name === `${to}로` || name === `${to}으로`) return true;
  return transition.from.some((id) => name === `${nameOf(id)} → ${to}`);
}

/** 손잡이를 잇거나 폼에서 더할 때 붙는 이름 */
export function autoTransitionName(source: string | null, target: string): string {
  return source === null ? `${target}로` : `${source} → ${target}`;
}
