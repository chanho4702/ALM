/**
 * 워크플로 캔버스 배치 — 순수 함수. 정상 흐름을 한 줄로 곧게 놓고 곁가지는 아래 줄로 내린다.
 *
 * 범용 그래프 배치(dagre)를 쓰지 않는다: 되돌리기 전환이 만든 순환이 랭크를 비틀어 정상 흐름이 줄마다
 * 흩어졌고, 우리에겐 "의미(할 일 → 진행 중 → 완료)가 왼쪽에서 오른쪽"이라는 더 강한 규칙이 이미 있다.
 */
import type { StatusKind, WorkflowLayout, WorkflowStatus, WorkflowTransition } from "../store/types";
import { KIND_ORDER, statusKind } from "./labels";
import type { WorkflowLink } from "./workflow/workflowGraph";
import { buildLinks, flowOrder, spinePath } from "./workflow/workflowGraph";

export const NODE_WIDTH = 116;
export const NODE_HEIGHT = 72;

/** 저장된 배치에서 카드 사이에 있어야 하는 최소 틈 — 선과 라벨이 지나갈 자리 */
export const MIN_GAP_X = 96;
export const MIN_GAP_Y = 72;

/** 자동 배치의 열 사이 틈(라벨이 길면 넓어진다)과 줄 사이 틈 */
const COLUMN_GAP = 96;
const COLUMN_GAP_MAX = 152;
const ROW_GAP = 96;
/** 전환이 없을 때 같은 의미의 상태를 쌓는 틈 — 최소 틈보다 좁으면 저장한 뒤 다시 벌어져 자리가 튄다 */
const STACK_GAP = MIN_GAP_Y;

/**
 * 자동 배치. `gapFor`는 정상 흐름의 선이 필요로 하는 라벨 폭을 알려 주면 그 열 틈을 넓힌다.
 * 전환이 없으면(자유 이동) 의미별 열로만 나눈다.
 */
export function computeAutoLayout(
  statuses: WorkflowStatus[],
  transitions: WorkflowTransition[],
  labelWidthOf: (link: WorkflowLink) => number = () => 0,
): WorkflowLayout {
  const order = flowOrder(statuses);
  const links = buildLinks(statuses, transitions);
  const kindOf = (id: string): StatusKind => statusKind(statuses, id);
  const column = new Map<string, number>();
  const row = new Map<string, number>();

  if (links.length === 0) {
    const kinds = [...new Set(order.map((s) => kindOf(s.id)))];
    const stacked = new Map<StatusKind, number>();
    return Object.fromEntries(
      order.map((status) => {
        const kind = kindOf(status.id);
        const index = stacked.get(kind) ?? 0;
        stacked.set(kind, index + 1);
        return [
          status.id,
          { x: kinds.indexOf(kind) * (NODE_WIDTH + COLUMN_GAP), y: index * (NODE_HEIGHT + STACK_GAP) },
        ];
      }),
    );
  }

  // 1) 열 — 줄기가 열을 만들고, 줄기가 없는 의미도 한 열은 가진다. 열은 의미 순서를 벗어나지 않는다
  const spine = spinePath(statuses, links);
  const band = new Map<StatusKind, { first: number; last: number }>();
  let columns = 0;
  for (const kind of [...new Set(order.map((s) => kindOf(s.id)))].sort((a, b) => KIND_ORDER[a] - KIND_ORDER[b])) {
    const onSpine = spine.filter((id) => kindOf(id) === kind);
    const first = columns;
    onSpine.forEach((id, i) => {
      column.set(id, first + i);
      row.set(id, 0);
    });
    columns += Math.max(onSpine.length, 1);
    band.set(kind, { first, last: columns - 1 });
  }

  // 2) 곁가지 — 앞으로 들어오는 선이 있으면 그 다음 열, 아니면 나가는 곳의 앞 열. 줄은 빈 곳을 아래로 찾는다
  const taken = new Set(spine.map((id) => `${column.get(id)}:0`));
  for (const { id } of order) {
    if (column.has(id)) continue;
    const { first, last } = band.get(kindOf(id))!;
    const before = links
      .filter((l) => l.target === id && l.direction === "forward" && column.has(l.source))
      .map((l) => column.get(l.source)! + 1);
    const after = links
      .filter((l) => l.source === id && l.direction === "forward" && column.has(l.target))
      .map((l) => column.get(l.target)! - 1);
    const wanted = before.length > 0 ? Math.max(...before) : after.length > 0 ? Math.min(...after) : last;
    const col = Math.min(last, Math.max(first, wanted));
    let r = 1;
    while (taken.has(`${col}:${r}`)) r++;
    taken.add(`${col}:${r}`);
    column.set(id, col);
    row.set(id, r);
  }

  // 3) 좌표 — 열 틈은 그 틈을 건너는 줄기 라벨 폭에 맞춘다
  const xOf: number[] = [0];
  for (let c = 1; c < columns; c++) {
    const label = Math.max(
      0,
      ...links
        .filter((l) => row.get(l.source) === row.get(l.target) && column.get(l.source) === c - 1 && column.get(l.target) === c)
        .map(labelWidthOf),
    );
    xOf.push(xOf[c - 1] + NODE_WIDTH + Math.min(COLUMN_GAP_MAX, Math.max(COLUMN_GAP, label + 20)));
  }
  return Object.fromEntries(
    order.map(({ id }) => [id, { x: xOf[column.get(id)!], y: row.get(id)! * (NODE_HEIGHT + ROW_GAP) }]),
  );
}

/**
 * 카드가 겹치지 않게 벌린다 — 옛 배치는 160×40 상자 기준으로 저장돼 있어 새 카드에서는 붙거나 포개질 수 있다.
 * 먼저 전체를 같은 비율로 늘려 사용자가 잡은 모양을 지키고, 그래도 남는 겹침만 아래로 민다.
 * 충분히 떨어져 있으면 **입력을 그대로** 돌려준다(두 번 적용해도 같다). 저장은 하지 않는다.
 */
export function spreadLayout(layout: WorkflowLayout, ids: string[]): WorkflowLayout {
  const present = ids.filter((id) => layout[id]);
  const needX = NODE_WIDTH + MIN_GAP_X;
  const needY = NODE_HEIGHT + MIN_GAP_Y;
  let scaleX = 1;
  let scaleY = 1;
  const pairs = present.flatMap((a, i) => present.slice(i + 1).map((b) => [a, b] as const));
  for (const [a, b] of pairs) {
    const gapX = Math.abs(layout[a].x - layout[b].x);
    const gapY = Math.abs(layout[a].y - layout[b].y);
    if (gapX >= needX - 1 || gapY >= needY - 1) continue; // 1px은 반올림 여유 — 두 번 적용해도 같게
    const dx = gapX / needX;
    const dy = gapY / needY;
    // 더 많이 떨어진 축으로 벌린다 — 나란히 놓은 것은 옆으로, 쌓아 놓은 것은 아래로
    if (dx >= dy) scaleX = Math.max(scaleX, dx > 0 ? Math.min(1 / dx, MAX_SPREAD) : 1);
    else scaleY = Math.max(scaleY, Math.min(1 / dy, MAX_SPREAD));
  }
  const placed: WorkflowLayout = {};
  let changed = scaleX > 1 || scaleY > 1;
  for (const id of [...present].sort((a, b) => layout[a].y - layout[b].y || layout[a].x - layout[b].x)) {
    const at = { x: Math.round(layout[id].x * scaleX), y: Math.round(layout[id].y * scaleY) };
    if (scaleX === 1) at.x = layout[id].x;
    if (scaleY === 1) at.y = layout[id].y;
    for (;;) {
      const hit = Object.values(placed).find((p) => Math.abs(p.x - at.x) < needX - 1 && Math.abs(p.y - at.y) < needY - 1);
      if (!hit) break;
      at.y = hit.y + needY;
      changed = true;
    }
    placed[id] = at;
  }
  return changed ? placed : layout;
}

/** 한두 쌍이 거의 포개졌다고 화면 전체를 몇 배로 늘리지 않는다 — 나머지는 미는 것으로 푼다 */
const MAX_SPREAD = 1.6;

const tight = (a: { x: number; y: number }, b: { x: number; y: number }) =>
  Math.abs(a.x - b.x) < NODE_WIDTH + MIN_GAP_X - 1 && Math.abs(a.y - b.y) < NODE_HEIGHT + MIN_GAP_Y - 1;

/**
 * 160×40 상자 시절에 저장된 배치인가 — 저장 값에 표시가 없어 간격으로 가린다. 옛 배치는 거의 모든 카드가 좁게
 * 붙어 있고, 지금 화면에서 만든 배치는 넉넉한 자리에서 시작해 사용자가 옮긴 몇 장만 가까울 수 있다.
 */
function isLegacySpacing(layout: WorkflowLayout, ids: string[]): boolean {
  const crowded = ids.filter((id) => ids.some((other) => other !== id && tight(layout[id], layout[other])));
  return crowded.length * 3 > ids.length * 2;
}

/**
 * 화면에 그릴 위치 — 저장된 위치가 우선, 없는 상태는 자동 배치. 모르는 키(`__any__`)는 무시한다.
 * **옛 배치를 읽을 때만** 벌린다. 사용자가 놓은 자리(`settled` — 이 화면에서 방금 정한 배치)는 붙어 있어도 그대로 두고,
 * 자리가 없는 상태만 빈 곳을 찾아 놓는다.
 */
export function resolvePositions(
  statuses: WorkflowStatus[],
  saved: WorkflowLayout | undefined,
  auto: WorkflowLayout,
  settled = false,
): WorkflowLayout {
  const ids = statuses.map((s) => s.id);
  const merged: WorkflowLayout = Object.fromEntries(ids.map((id) => [id, saved?.[id] ?? auto[id] ?? { x: 0, y: 0 }]));
  if (!saved || !ids.some((id) => saved[id])) return merged;
  if (!settled && isLegacySpacing(merged, ids)) return spreadLayout(merged, ids);
  const placed = ids.filter((id) => saved[id]);
  for (const id of ids) {
    if (saved[id]) continue;
    const at = { ...merged[id] };
    for (let hit; (hit = placed.find((other) => tight(merged[other], at))); ) at.y = merged[hit].y + NODE_HEIGHT + MIN_GAP_Y;
    merged[id] = at;
    placed.push(id);
  }
  return merged;
}

export interface WorkflowBand {
  kind: StatusKind;
  /** 왼쪽·오른쪽 경계 */
  x: number;
  width: number;
}

/**
 * 의미 구간(할 일 / 진행 중 / 완료)의 세로 띠. 사용자가 카드를 섞어 놓아 구간이 갈라지지 않으면 **그리지 않는다** —
 * 틀린 자리에 머리글을 다는 것보다 없는 편이 낫다(카드에는 카테고리 이름이 늘 있다).
 */
export function computeBands(
  statuses: WorkflowStatus[],
  positions: WorkflowLayout,
  bounds: { left: number; right: number },
): WorkflowBand[] {
  const range = new Map<StatusKind, { left: number; right: number }>();
  for (const s of statuses) {
    const at = positions[s.id];
    if (!at) continue;
    const kind = statusKind(statuses, s.id);
    const r = range.get(kind);
    range.set(kind, {
      left: Math.min(r?.left ?? Infinity, at.x),
      right: Math.max(r?.right ?? -Infinity, at.x + NODE_WIDTH),
    });
  }
  const kinds = [...range.keys()].sort((a, b) => KIND_ORDER[a] - KIND_ORDER[b]);
  const edges = [bounds.left];
  for (let i = 1; i < kinds.length; i++) {
    const before = range.get(kinds[i - 1])!;
    const after = range.get(kinds[i])!;
    if (before.right > after.left) return [];
    edges.push((before.right + after.left) / 2);
  }
  edges.push(bounds.right);
  return kinds.map((kind, i) => ({ kind, x: edges[i], width: edges[i + 1] - edges[i] }));
}
