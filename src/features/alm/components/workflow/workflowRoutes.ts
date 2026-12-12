/**
 * 워크플로 선의 경로·접점·라벨 자리 — 순수 함수(DOM·React Flow 없음).
 *
 * 1) 어느 면에서 나와 어느 면으로 들어갈지 방향과 상대 위치로 후보를 정하고, 카드를 피하는 직각 길을 찾는다.
 * 2) 같은 면을 쓰는 선끼리 **꺾이는 순서대로** 접점을 나눈다 — 접점 순서가 맞으면 나오자마자 교차하지 않는다.
 * 3) 나눈 접점으로 다시 길을 찾되, 이미 지나간 선 옆은 비싸게 쳐서 통로를 나눠 쓰게 한다.
 * 4) 라벨은 카드·다른 라벨과 겹치지 않는 자리에만 놓는다. 자리가 없으면 줄이고, 그래도 없으면 감춘다.
 */

export interface Point {
  x: number;
  y: number;
}
export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}
export interface RouteNode extends Rect {
  id: string;
  /** 카드 아래에 매달린 칩("어디서나")의 높이 — 선이 칩도 피한다 */
  hang?: number;
}
export interface RouteLink {
  id: string;
  source: string;
  target: string;
  direction: "forward" | "back";
  /** 정상 흐름의 선 — 접점을 면 가운데에 두어 곧게 간다 */
  spine?: boolean;
}
export type Side = "left" | "right" | "top" | "bottom";

/** 면을 떠나 처음 꺾을 수 있는 거리 — 위아래는 궤도의 라벨이 카드에 닿지 않을 만큼 더 나간다 */
const STUB = 14;
const STUB_Y = 20;
const CLEARANCE = 10;
const TRACK_X = 13;
const TRACK_Y = 30;
const BEND_COST = 42;
const CROSS_COST = 70;
const CROWD_COST = 14;

const OUT: Record<Side, Point> = {
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
  top: { x: 0, y: -1 },
  bottom: { x: 0, y: 1 },
};

interface SidePair {
  from: Side;
  to: Side;
  cost: number;
}

/** 상대 위치와 방향에 맞는 (나가는 면, 들어오는 면) 후보 — 앞으로는 옆에서 옆으로, 되돌리기는 위·아래 궤도로 */
export function sidePairs(source: RouteNode, target: RouteNode, direction: "forward" | "back"): SidePair[] {
  const right = target.x - (source.x + source.width);
  const left = source.x - (target.x + target.width);
  const below = target.y - (source.y + source.height);
  const above = source.y - (target.y + target.height);
  const pair = (from: Side, to: Side, cost: number): SidePair => ({ from, to, cost });

  if (right >= STUB * 2) {
    if (direction === "forward") {
      return [
        pair("right", "left", 0),
        pair("bottom", "bottom", 70),
        pair("top", "top", 90),
        // 줄이 다르면 ㄱ자로 — 카드 사이 틈은 정상 흐름의 라벨 자리라 세로선이 덜 지나갈수록 좋다
        ...(below > 0 ? [pair("bottom", "left", 30), pair("right", "top", 45)] : []),
        ...(above > 0 ? [pair("right", "bottom", 30), pair("top", "left", 30)] : []),
      ];
    }
    return [
      pair("top", "top", 0),
      pair("bottom", "bottom", 20),
      ...(below > 0 ? [pair("bottom", "left", 0), pair("right", "top", 10)] : []),
      ...(above > 0 ? [pair("top", "left", 0), pair("right", "bottom", 10)] : []),
    ];
  }
  if (left >= STUB * 2) {
    const orbit = [pair("top", "top", above > 0 ? 40 : 0), pair("bottom", "bottom", below > 0 ? 40 : 30)];
    if (below > 0) return [pair("bottom", "right", 0), pair("left", "top", 60), pair("left", "right", 90), ...orbit];
    if (above > 0) return [pair("top", "right", 0), pair("left", "bottom", 60), pair("left", "right", 90), ...orbit];
    return orbit;
  }
  // 위아래로 겹쳐 선 카드 — 마주 보는 면이 가장 짧다
  const facing =
    below >= above ? [pair("bottom", "top", 0)] : [pair("top", "bottom", 0)];
  return [...facing, pair("right", "right", 50), pair("left", "left", 60)];
}

export interface Route {
  id: string;
  /** 카드 테두리에서 시작해 카드 테두리에서 끝나는 직각 꺾은선 */
  points: Point[];
  sourceSide: Side;
  targetSide: Side;
}

interface Port {
  side: Side;
  point: Point;
  cost: number;
}

function portPoint(node: RouteNode, side: Side, offset: number): Point {
  const cx = node.x + node.width / 2;
  const cy = node.y + node.height / 2;
  if (side === "left") return { x: node.x, y: cy + offset };
  if (side === "right") return { x: node.x + node.width, y: cy + offset };
  if (side === "top") return { x: cx + offset, y: node.y };
  return { x: cx + offset, y: node.y + node.height + (node.hang ?? 0) };
}

const stubEnd = ({ point, side }: Port): Point => ({
  x: point.x + OUT[side].x * STUB,
  y: point.y + OUT[side].y * STUB_Y,
});

const obstacleOf = (n: RouteNode): Rect => ({
  x: n.x - CLEARANCE,
  y: n.y - CLEARANCE,
  width: n.width + CLEARANCE * 2,
  height: n.height + (n.hang ?? 0) + CLEARANCE * 2,
});

/** 카드 둘레의 길과 접점 줄로 만든 성긴 격자 — 선이 다닐 수 있는 줄만 있다 */
class Grid {
  private readonly cross: number;
  readonly xs: number[];
  readonly ys: number[];
  private readonly blockedH: Uint8Array;
  private readonly blockedV: Uint8Array;
  /** 이미 놓인 선 때문에 비싸진 정도(px당) */
  readonly costH: Float32Array;
  readonly costV: Float32Array;
  /** 격자점을 가로/세로로 지나간 선의 수 — 교차 비용 */
  readonly passH: Uint8Array;
  readonly passV: Uint8Array;

  constructor(
    nodes: RouteNode[],
    ports: Port[],
    links: number,
    /** 놓인 선을 피하는 세기 — 면을 고르는 1차에서는 0, 통로를 나누는 2차에서는 1 */
    private readonly repel: number,
    /** 정상 흐름의 라벨 자리(카드 사이 틈) — 세로선이 가로지르면 이름과 규칙이 끊긴다 */
    quiet: Rect[],
  ) {
    const x = new Set<number>();
    const y = new Set<number>();
    const r = (v: number) => Math.round(v * 2) / 2;
    for (const port of ports) {
      const end = stubEnd(port);
      x.add(r(end.x));
      y.add(r(end.y));
    }
    const track = (set: Set<number>, at: number, min: number) => {
      for (const v of set) if (Math.abs(v - at) < min) return;
      set.add(r(at));
    };
    const lanes = Math.min(4, 2 + Math.ceil(links / 8));
    for (const n of nodes) {
      for (let k = 0; k < lanes; k++) {
        track(x, n.x - STUB - k * TRACK_X, 5);
        track(x, n.x + n.width + STUB + k * TRACK_X, 5);
        track(y, n.y - STUB_Y - k * TRACK_Y, 9);
        track(y, n.y + n.height + (n.hang ?? 0) + STUB_Y + k * TRACK_Y, 9);
      }
    }
    // 바깥 둘레 — 긴 되돌리기가 모두 안쪽에 못 들어갈 때 쓰는 길
    const top = Math.min(...nodes.map((n) => n.y));
    const bottom = Math.max(...nodes.map((n) => n.y + n.height + (n.hang ?? 0)));
    for (let k = lanes; k < Math.min(lanes + links, 14); k++) {
      track(y, top - STUB_Y - k * TRACK_Y, 9);
      track(y, bottom + STUB_Y + k * TRACK_Y, 9);
    }
    this.cross = CROSS_COST * repel;
    this.xs = [...x].sort((a, b) => a - b);
    this.ys = [...y].sort((a, b) => a - b);
    const size = this.xs.length * this.ys.length;
    this.blockedH = new Uint8Array(size);
    this.blockedV = new Uint8Array(size);
    this.costH = new Float32Array(size);
    this.costV = new Float32Array(size);
    this.passH = new Uint8Array(size);
    this.passV = new Uint8Array(size);
    const w = this.xs.length;
    for (const box of nodes.map(obstacleOf)) {
      const [l, t, rgt, btm] = [box.x, box.y, box.x + box.width, box.y + box.height];
      for (let j = 0; j < this.ys.length; j++) {
        const yy = this.ys[j];
        for (let i = 0; i < w; i++) {
          const xx = this.xs[i];
          if (yy > t && yy < btm && i + 1 < w && this.xs[i + 1] > l && xx < rgt) this.blockedH[j * w + i] = 1;
          if (xx > l && xx < rgt && j + 1 < this.ys.length && this.ys[j + 1] > t && yy < btm) this.blockedV[j * w + i] = 1;
        }
      }
    }
    this.hush(quiet);
  }

  private hush(zones: Rect[]): void {
    const w = this.xs.length;
    for (const z of zones) {
      for (let j = 0; j + 1 < this.ys.length; j++) {
        if (this.ys[j + 1] <= z.y || this.ys[j] >= z.y + z.height) continue;
        for (let i = 0; i < w; i++) if (this.xs[i] > z.x && this.xs[i] < z.x + z.width) this.costV[j * w + i] += 5;
      }
    }
  }

  private nearest(list: number[], value: number): number {
    let best = 0;
    for (let i = 1; i < list.length; i++) if (Math.abs(list[i] - value) < Math.abs(list[best] - value)) best = i;
    return best;
  }

  nodeAt(p: Point): number {
    return this.nearest(this.ys, p.y) * this.xs.length + this.nearest(this.xs, p.x);
  }

  /** 놓인 선의 자리를 표시한다(`sign`이 −1이면 걷어 낸다) */
  mark(points: Point[], sign: 1 | -1): void {
    const w = this.xs.length;
    const h = this.ys.length;
    for (let k = 1; k < points.length; k++) {
      const a = points[k - 1];
      const b = points[k];
      const horizontal = a.y === b.y;
      const [lo, hi] = horizontal
        ? [Math.min(a.x, b.x), Math.max(a.x, b.x)]
        : [Math.min(a.y, b.y), Math.max(a.y, b.y)];
      if (horizontal) {
        for (let j = 0; j < h; j++) {
          const d = Math.abs(this.ys[j] - a.y);
          if (d >= TRACK_Y - 1) continue;
          const rate = (d < 9 ? 14 : 1.2) * this.repel;
          for (let i = 0; i < w; i++) {
            if (i + 1 < w && this.xs[i + 1] > lo && this.xs[i] < hi) this.costH[j * w + i] += sign * rate;
            if (d < 1 && this.xs[i] >= lo && this.xs[i] <= hi) this.passH[j * w + i] += sign;
          }
        }
      } else {
        for (let i = 0; i < w; i++) {
          const d = Math.abs(this.xs[i] - a.x);
          if (d >= TRACK_X - 1) continue;
          const rate = (d < 8 ? 14 : 2) * this.repel;
          for (let j = 0; j < h; j++) {
            if (j + 1 < h && this.ys[j + 1] > lo && this.ys[j] < hi) this.costV[j * w + i] += sign * rate;
            if (d < 1 && this.ys[j] >= lo && this.ys[j] <= hi) this.passV[j * w + i] += sign;
          }
        }
      }
    }
  }

  /** 여러 접점 후보를 한꺼번에 놓고 가장 싼 길 하나를 찾는다(A*) */
  search(candidates: { from: Port; to: Port; cost: number }[]): { points: Point[]; from: Port; to: Port } | null {
    let best: { points: Point[]; from: Port; to: Port; cost: number } | null = null;
    for (const c of [...candidates].sort((a, b) => a.cost - b.cost)) {
      const found = this.searchOne(c.from, c.to, best ? best.cost - c.cost : Infinity);
      if (found && (!best || found.cost + c.cost < best.cost - 0.01)) {
        best = { points: found.points, from: c.from, to: c.to, cost: found.cost + c.cost };
      }
    }
    return best;
  }

  private searchOne(from: Port, to: Port, limit: number): { points: Point[]; cost: number } | null {
    const w = this.xs.length;
    const h = this.ys.length;
    const { xs, ys } = this;
    const start = this.nodeAt(stubEnd(from));
    const goal = this.nodeAt(stubEnd(to));
    const gx = xs[goal % w];
    const gy = ys[(goal / w) | 0];
    const startAxis = OUT[from.side].x !== 0 ? 0 : 1;
    const goalAxis = OUT[to.side].x !== 0 ? 0 : 1;
    const dist = new Float64Array(w * h * 2).fill(Infinity);
    const prev = new Int32Array(w * h * 2).fill(-1);
    const heap = new Heap();
    const guess = (node: number, axis: number) => {
      const dx = Math.abs(xs[node % w] - gx);
      const dy = Math.abs(ys[(node / w) | 0] - gy);
      const turns = dx > 0 && dy > 0 ? 1 : (dx > 0 && axis === 1) || (dy > 0 && axis === 0) ? 1 : 0;
      return dx + dy + turns * BEND_COST;
    };
    const s0 = start * 2 + startAxis;
    dist[s0] = 0;
    heap.push(guess(start, startAxis), s0);
    while (heap.size > 0) {
      const state = heap.pop();
      const node = state >> 1;
      const axis = state & 1;
      const d = dist[state];
      if (d + guess(node, axis) > limit) return null;
      if (node === goal && axis === goalAxis) {
        const path: Point[] = [];
        for (let s = state; s !== -1; s = prev[s]) path.push({ x: xs[(s >> 1) % w], y: ys[((s >> 1) / w) | 0] });
        return { points: simplify([from.point, ...path.reverse(), to.point]), cost: d };
      }
      const i = node % w;
      const j = (node / w) | 0;
      const relax = (next: number, nextAxis: number, cost: number) => {
        const ns = next * 2 + nextAxis;
        if (d + cost < dist[ns] - 1e-6) {
          dist[ns] = d + cost;
          prev[ns] = state;
          heap.push(d + cost + guess(next, nextAxis), ns);
        }
      };
      // 제자리에서 꺾기 — 다른 선 위에서 꺾으면 어디로 가는지 헷갈리므로 더 비싸다
      relax(node, 1 - axis, BEND_COST + (this.passH[node] + this.passV[node]) * this.cross);
      if (axis === 0) {
        if (i + 1 < w && !this.blockedH[node]) {
          const len = xs[i + 1] - xs[i];
          relax(node + 1, 0, len * (1 + this.costH[node]) + this.passV[node + 1] * this.cross);
        }
        if (i > 0 && !this.blockedH[node - 1]) {
          const len = xs[i] - xs[i - 1];
          relax(node - 1, 0, len * (1 + this.costH[node - 1]) + this.passV[node - 1] * this.cross);
        }
      } else {
        if (j + 1 < h && !this.blockedV[node]) {
          const len = ys[j + 1] - ys[j];
          relax(node + w, 1, len * (1 + this.costV[node]) + this.passH[node + w] * this.cross);
        }
        if (j > 0 && !this.blockedV[node - w]) {
          const len = ys[j] - ys[j - 1];
          relax(node - w, 1, len * (1 + this.costV[node - w]) + this.passH[node - w] * this.cross);
        }
      }
    }
    return null;
  }
}

/** 최소 힙 — 우선순위와 상태 번호만 담는다 */
class Heap {
  private readonly keys: number[] = [];
  private readonly values: number[] = [];
  get size(): number {
    return this.keys.length;
  }
  push(key: number, value: number): void {
    const { keys, values } = this;
    let i = keys.length;
    keys.push(key);
    values.push(value);
    while (i > 0) {
      const up = (i - 1) >> 1;
      if (keys[up] <= key) break;
      keys[i] = keys[up];
      values[i] = values[up];
      i = up;
    }
    keys[i] = key;
    values[i] = value;
  }
  pop(): number {
    const { keys, values } = this;
    const top = values[0];
    const key = keys.pop()!;
    const value = values.pop()!;
    const n = keys.length;
    if (n > 0) {
      let i = 0;
      for (;;) {
        let c = i * 2 + 1;
        if (c >= n) break;
        if (c + 1 < n && keys[c + 1] < keys[c]) c++;
        if (keys[c] >= key) break;
        keys[i] = keys[c];
        values[i] = values[c];
        i = c;
      }
      keys[i] = key;
      values[i] = value;
    }
    return top;
  }
}

/** 겹친 점과 한 직선 위의 가운데 점을 걷어 낸다 */
export function simplify(points: Point[]): Point[] {
  const out: Point[] = [];
  for (const p of points) {
    const last = out[out.length - 1];
    if (last && Math.abs(last.x - p.x) < 0.5 && Math.abs(last.y - p.y) < 0.5) continue;
    const before = out[out.length - 2];
    if (before && last && ((before.x === last.x && last.x === p.x) || (before.y === last.y && last.y === p.y))) out.pop();
    out.push({ ...p });
  }
  return out;
}

/** 면 위의 접점 간격 — 자리가 모자라면 좁힌다 */
const PORT_GAP: Record<Side, number> = { left: 13, right: 13, top: 30, bottom: 30 };

/**
 * 접점 나누기. 같은 면을 쓰는 선을 **면을 떠난 뒤 꺾이는 방향과 거리** 순으로 세운다: 위로 꺾이는 선은 먼저 꺾일수록
 * 위쪽 접점, 곧게 가는 선이 가운데, 아래로 꺾이는 선은 먼저 꺾일수록 아래쪽 접점이다.
 * 정상 흐름의 선이 있으면 그것을 면 한가운데 두고 나머지를 양옆으로 민다(줄기가 곧아야 한다).
 * 반환값은 `${linkId}:s`·`${linkId}:t` → 면 중심에서의 거리.
 */
export function assignPorts(nodes: RouteNode[], links: RouteLink[], routes: Map<string, Route>): Map<string, number> {
  interface Entry {
    key: string;
    spine: boolean;
    /** 곧게 이어진 앞으로 가는 선 — 줄기가 없는 면에서는 이것이 가운데를 차지해야 꺾이지 않는다 */
    straight: boolean;
    order: number[];
  }
  const sides = new Map<string, Entry[]>();
  for (const link of links) {
    const route = routes.get(link.id);
    if (!route) continue;
    const straight = link.direction === "forward" && route.points.length === 2;
    const add = (nodeId: string, side: Side, points: Point[], end: "s" | "t") => {
      const key = `${nodeId}|${side}`;
      sides.set(key, [
        ...(sides.get(key) ?? []),
        { key: `${link.id}:${end}`, spine: link.spine === true, straight, order: turnOrder(points, side) },
      ]);
    };
    add(link.source, route.sourceSide, route.points, "s");
    add(link.target, route.targetSide, [...route.points].reverse(), "t");
  }
  const sizeOf = new Map(nodes.map((n) => [n.id, n]));
  const offsets = new Map<string, number>();
  for (const [key, entries] of sides) {
    const cut = key.lastIndexOf("|");
    const node = sizeOf.get(key.slice(0, cut))!;
    const side = key.slice(cut + 1) as Side;
    entries.sort((a, b) => compare(a.order, b.order) || (a.key < b.key ? -1 : 1));
    const main = entries.findIndex((e) => e.spine);
    const pivot = main === -1 ? entries.findIndex((e) => e.straight) : main;
    const span = (side === "left" || side === "right" ? node.height : node.width) / 2 - 10;
    const before = pivot === -1 ? (entries.length - 1) / 2 : pivot;
    const after = entries.length - 1 - before;
    const gap = Math.min(PORT_GAP[side], span / Math.max(before, after, 1));
    entries.forEach((e, i) => offsets.set(e.key, Math.round((i - before) * gap * 2) / 2));
  }
  return offsets;
}

function compare(a: number[], b: number[]): number {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] - b[i];
  return 0;
}

/** 면을 떠난 길이 어느 쪽으로, 얼마나 가서 꺾이는가 — 접점을 세우는 순서 */
function turnOrder(points: Point[], side: Side): number[] {
  const [a, b, c, d] = points;
  if (!c) return [0, 0, 0];
  const along = side === "left" || side === "right";
  const turn = Math.sign(along ? c.y - b.y : c.x - b.x);
  const first = Math.abs(b.x - a.x) + Math.abs(b.y - a.y);
  const second = Math.abs(c.x - b.x) + Math.abs(c.y - b.y);
  // 되돌아 들어오는 ㄷ자는 짧을수록 안쪽, 계속 나아가는 계단은 길수록 안쪽
  const outward = along ? OUT[side].x : OUT[side].y;
  const third = d ? Math.sign(along ? d.x - c.x : d.y - c.y) : 0;
  const inner = third === -outward ? second : -second;
  return [turn, turn < 0 ? first : -first, turn < 0 ? inner : -inner];
}

/** 모든 선의 경로를 정한다. 같은 입력이면 늘 같은 결과다 */
export function routeLinks(nodes: RouteNode[], links: RouteLink[]): Map<string, Route> {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const live = links.filter((l) => byId.has(l.source) && byId.has(l.target) && l.source !== l.target);
  if (live.length === 0) return new Map();

  const candidates = (link: RouteLink, offsets?: Map<string, number>, fixed?: Route) => {
    const s = byId.get(link.source)!;
    const t = byId.get(link.target)!;
    return sidePairs(s, t, link.direction)
      .filter((p) => !fixed || (p.from === fixed.sourceSide && p.to === fixed.targetSide))
      .map((p) => ({
        from: { side: p.from, point: portPoint(s, p.from, offsets?.get(`${link.id}:s`) ?? 0), cost: 0 },
        to: { side: p.to, point: portPoint(t, p.to, offsets?.get(`${link.id}:t`) ?? 0), cost: 0 },
        cost: p.cost,
      }));
  };
  /** 길을 못 찾는 배치(카드가 맞닿음)에서도 선은 있어야 한다 — 두 접점을 곧장 잇는다 */
  const fallback = (c: { from: Port; to: Port }): Point[] => {
    const a = stubEnd(c.from);
    const b = stubEnd(c.to);
    return simplify([c.from.point, a, { x: b.x, y: a.y }, b, c.to.point]);
  };
  const solve = (grid: Grid, link: RouteLink, options: ReturnType<typeof candidates>): Route => {
    const found = grid.search(options);
    const pick = found ?? { ...options[0], points: fallback(options[0]) };
    return { id: link.id, points: pick.points, sourceSide: pick.from.side, targetSide: pick.to.side };
  };
  // 줄기 먼저, 그다음 짧은 것부터 — 짧은 선이 안쪽 통로를, 긴 선이 바깥 궤도를 쓴다
  const reach = (l: RouteLink) => {
    const s = byId.get(l.source)!;
    const t = byId.get(l.target)!;
    return Math.abs(s.x - t.x) + Math.abs(s.y - t.y);
  };
  const order = [...live].sort(
    (a, b) => Number(b.spine ?? false) - Number(a.spine ?? false) || reach(a) - reach(b) || (a.id < b.id ? -1 : 1),
  );

  const quiet = live.flatMap((l): Rect[] => {
    const s = byId.get(l.source)!;
    const t = byId.get(l.target)!;
    if (!l.spine || Math.abs(s.y - t.y) > s.height / 2 || t.x <= s.x + s.width) return [];
    return [{ x: s.x + s.width, y: s.y, width: t.x - s.x - s.width, height: s.height }];
  });

  // 1차 — 면을 고른다. 다른 선은 보지 않고 저마다 가장 짧은 길을 잡아야 접점 순서가 모양대로 나온다.
  // 다만 이미 붙은 선이 많은 면은 조금 비싸게 쳐서 한 면에만 몰리지 않게 한다
  const first = new Map<string, Route>();
  const load = new Map<string, number>();
  const draft = new Grid(nodes, live.flatMap((l) => candidates(l).flatMap((c) => [c.from, c.to])), live.length, 0, quiet);
  for (const link of order) {
    const keyS = (side: Side) => `${link.source}|${side}`;
    const keyT = (side: Side) => `${link.target}|${side}`;
    const crowd = (key: string) => (load.get(key) ?? 0) * CROWD_COST;
    const route = solve(
      draft,
      link,
      candidates(link).map((c) => ({ ...c, cost: c.cost + crowd(keyS(c.from.side)) + crowd(keyT(c.to.side)) })),
    );
    for (const key of [keyS(route.sourceSide), keyT(route.targetSide)]) load.set(key, (load.get(key) ?? 0) + 1);
    first.set(link.id, route);
  }

  // 2차 — 접점을 나눈 뒤 통로를 나눠 쓴다. 한 번씩 걷어 내고 다시 놓아 먼저 놓인 선의 이득을 줄인다
  const offsets = assignPorts(nodes, live, first);
  const options = new Map(live.map((l) => [l.id, candidates(l, offsets, first.get(l.id))]));
  const grid = new Grid(nodes, [...options.values()].flatMap((list) => list.flatMap((c) => [c.from, c.to])), live.length, 1, quiet);
  const routes = new Map<string, Route>();
  for (const link of order) {
    const route = solve(grid, link, options.get(link.id)!);
    grid.mark(route.points, 1);
    routes.set(link.id, route);
  }
  for (let round = 0; round < 2; round++) {
    for (const link of order) {
      grid.mark(routes.get(link.id)!.points, -1);
      const route = solve(grid, link, options.get(link.id)!);
      grid.mark(route.points, 1);
      routes.set(link.id, route);
    }
  }
  return routes;
}

/** 꺾은선 → SVG 경로. 모서리는 둥글게(짧은 변에서는 반지름을 줄인다) */
export function roundedPath(points: Point[], radius = 10): string {
  if (points.length === 0) return "";
  let d = `M ${points[0].x} ${points[0].y}`;
  for (let i = 1; i < points.length - 1; i++) {
    const [a, b, c] = [points[i - 1], points[i], points[i + 1]];
    const inLen = Math.abs(b.x - a.x) + Math.abs(b.y - a.y);
    const outLen = Math.abs(c.x - b.x) + Math.abs(c.y - b.y);
    const r = Math.min(radius, inLen / 2, outLen / 2);
    const enter = { x: b.x - Math.sign(b.x - a.x) * r, y: b.y - Math.sign(b.y - a.y) * r };
    const leave = { x: b.x + Math.sign(c.x - b.x) * r, y: b.y + Math.sign(c.y - b.y) * r };
    d += ` L ${enter.x} ${enter.y} Q ${b.x} ${b.y} ${leave.x} ${leave.y}`;
  }
  const end = points[points.length - 1];
  return points.length > 1 ? `${d} L ${end.x} ${end.y}` : d;
}

/** 두 사각형이 (여유 `gap`을 두고) 겹치는가 */
export function overlaps(a: Rect, b: Rect, gap = 0): boolean {
  return (
    a.x < b.x + b.width + gap && b.x < a.x + a.width + gap && a.y < b.y + b.height + gap && b.y < a.y + a.height + gap
  );
}

/** 꺾은선이 사각형 안을 지나가는가(테두리에 닿는 것은 아니다) */
export function crossesRect(points: Point[], rect: Rect): boolean {
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    if (
      Math.max(a.x, b.x) > rect.x + 0.5 &&
      Math.min(a.x, b.x) < rect.x + rect.width - 0.5 &&
      Math.max(a.y, b.y) > rect.y + 0.5 &&
      Math.min(a.y, b.y) < rect.y + rect.height - 0.5
    )
      return true;
  }
  return false;
}

/** 라벨을 그리는 한 가지 방법. 앞의 것이 되도록 쓰이고(`penalty`), 자리가 없으면 더 작은 것을 쓴다 */
export interface LabelOption {
  key: string;
  width: number;
  height: number;
  /** 라벨 위 끝에서 선까지의 거리 — 보통 높이의 절반이고, 이름을 선 위에·규칙을 아래에 둘 때만 다르다 */
  anchor: number;
  penalty: number;
  /** 꺾이지 않은 가로선에만 쓴다 — 선을 가리지 않고 위아래로 나눠 놓는 모양 */
  straightOnly?: boolean;
}

export interface PlacedLabel extends Rect {
  id: string;
  key: string;
}

interface LabelSpot {
  label: PlacedLabel;
  cost: number;
}
export type LabelSpotCache = Map<string, { key: string; list: LabelSpot[] }>;

/**
 * 라벨 자리를 정한다. 카드와 다른 라벨은 절대 덮지 않고, 다른 선은 되도록 피한다. 자리가 없으면 결과에 없다.
 */
export function placeLabels(
  nodes: RouteNode[],
  links: RouteLink[],
  routes: Map<string, Route>,
  optionsOf: (link: RouteLink, straight: number) => LabelOption[],
  /** 같은 카드·경로로 다시 부를 때 넘기면 크기가 그대로인 라벨의 자리 후보를 다시 찾지 않는다 */
  cache: LabelSpotCache = new Map(),
): Map<string, PlacedLabel> {
  const placed = new Map<string, PlacedLabel>();
  const cards = nodes.map((n) => ({ ...n, height: n.height + (n.hang ?? 0) }));
  const total = (id: string) => {
    const p = routes.get(id)!.points;
    return p.slice(1).reduce((sum, b, i) => sum + Math.abs(b.x - p[i].x) + Math.abs(b.y - p[i].y), 0);
  };
  // 자리가 좁은 것(짧은 선)부터 — 긴 선은 어디든 앉을 수 있다
  const order = links
    .filter((l) => routes.has(l.id))
    .sort((a, b) => Number(b.spine ?? false) - Number(a.spine ?? false) || total(a.id) - total(b.id) || (a.id < b.id ? -1 : 1));

  /** 카드를 피하는 자리를 좋은 순으로 */
  const candidates = (link: RouteLink): LabelSpot[] => {
    const points = routes.get(link.id)!.points;
    const straight = points.length === 2 && points[0].y === points[1].y ? Math.abs(points[1].x - points[0].x) : 0;
    const options = optionsOf(link, straight);
    const key = JSON.stringify(options);
    const known = cache.get(link.id);
    if (known?.key === key) return known.list;
    const list: LabelSpot[] = [];
    for (const o of options) {
      if (o.straightOnly && !straight) continue;
      for (const spot of spots(points, o)) {
        const label: PlacedLabel = {
          id: link.id,
          key: o.key,
          x: spot.x - o.width / 2,
          y: spot.y - o.anchor,
          width: o.width,
          height: o.height,
        };
        if (cards.some((c) => overlaps(label, c, o.straightOnly ? 1 : 4))) continue;
        let cost = o.penalty + spot.cost;
        for (const [id, route] of routes) if (id !== link.id && crossesRect(route.points, label)) cost += 110;
        list.push({ label, cost });
      }
    }
    list.sort((x, y) => x.cost - y.cost);
    cache.set(link.id, { key, list });
    return list;
  };
  const spotsOf = new Map(order.map((link) => [link.id, candidates(link)]));
  const clashes = (label: PlacedLabel, on: Map<string, PlacedLabel>) =>
    [...on.values()].filter((other) => other.id !== label.id && overlaps(label, other, 3));
  const firstFree = (id: string, on: Map<string, PlacedLabel>) =>
    spotsOf.get(id)!.find(({ label }) => clashes(label, on).length === 0)?.label;

  for (const link of order) {
    const label = firstFree(link.id, placed);
    if (label) placed.set(link.id, label);
  }
  // 자리를 못 얻은 선 — 먼저 앉은 라벨이 비켜 줄 수 있으면 비켜 앉힌다(나란한 두 선에서 앞사람이 가운데를 차지한 경우)
  for (const link of order) {
    if (placed.has(link.id)) continue;
    for (const { label } of spotsOf.get(link.id)!) {
      const trial = new Map(placed);
      const movers = clashes(label, trial);
      for (const m of movers) trial.delete(m.id);
      trial.set(link.id, label);
      const settled = movers.every((m) => {
        const next = firstFree(m.id, trial);
        if (next) trial.set(m.id, next);
        return next !== undefined;
      });
      if (!settled) continue;
      for (const [id, at] of trial) placed.set(id, at);
      break;
    }
  }
  return placed;
}

/** 선 위에서 라벨 중심이 될 수 있는 자리 — 가로 구간 가운데를 가장 좋아한다 */
function spots(points: Point[], option: LabelOption): (Point & { cost: number })[] {
  const out: (Point & { cost: number })[] = [];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    const horizontal = a.y === b.y;
    const length = Math.abs(b.x - a.x) + Math.abs(b.y - a.y);
    // 화살촉과 꺾임이 보이게 라벨 양옆으로 선이 조금은 남아야 한다
    const need = (horizontal ? option.width : option.height) + (option.straightOnly ? 0 : 28);
    const short = length < need ? 60 + (need - length) : 0;
    for (const t of [0.5, 0.42, 0.58, 0.34, 0.66, 0.26, 0.74, 0.18, 0.82, 0.1, 0.9]) {
      out.push({
        x: a.x + (b.x - a.x) * t,
        y: a.y + (b.y - a.y) * t,
        cost: short + (horizontal ? 0 : 30) + Math.abs(t - 0.5) * 40 - Math.min(length, 400) * 0.05,
      });
    }
  }
  return out;
}

/** 글자 폭 어림 — 한글·한자는 글자 크기만큼, 나머지는 그 절반 남짓. 실제 폭보다 조금 넉넉하다 */
export function textWidth(text: string, fontSize: number): number {
  let em = 0;
  for (const ch of text) em += /[ᄀ-ᇿ　-鿿가-힯＀-￯]/.test(ch) ? 0.89 : /[A-Z0-9→]/.test(ch) ? 0.68 : /[ \u00a0·:]/.test(ch) ? 0.3 : 0.56;
  return Math.ceil(em * fontSize);
}

export interface EndMark {
  d: string;
  /** 채운 모양인가, 선으로만 그린 모양인가 */
  filled: boolean;
}

/**
 * 끝 모양 — 도착 쪽 화살촉(종류마다 다르다)과, 다시 열기는 출발 쪽 빈 동그라미. 캔버스·범례·그림 저장이 함께 쓴다.
 * `trim`은 굵은 선이 화살촉 끝을 뭉개지 않게 선을 덜 그릴 길이다.
 */
export function endMarks(
  points: Point[],
  end: "arrow" | "double" | "open" | "ring" | "bar",
): { marks: EndMark[]; trim: number } {
  const tip = points[points.length - 1];
  const before = points[points.length - 2];
  if (!tip || !before) return { marks: [], trim: 0 };
  const ux = Math.sign(tip.x - before.x);
  const uy = Math.sign(tip.y - before.y);
  const at = (back: number, side: number) => `${tip.x - ux * back - uy * side} ${tip.y - uy * back + ux * side}`;
  const triangle = (from: number, size: number, half: number): EndMark => ({
    d: `M ${at(from, 0)} L ${at(from + size, half)} L ${at(from + size, -half)} Z`,
    filled: true,
  });
  const chevron: EndMark = { d: `M ${at(8, 5)} L ${at(1, 0)} L ${at(8, -5)}`, filled: false };
  if (end === "arrow") return { marks: [triangle(0, 10, 5)], trim: 7 };
  if (end === "double") return { marks: [triangle(0, 8, 5), triangle(8, 8, 5)], trim: 13 };
  if (end === "bar") {
    return { marks: [triangle(0, 9, 5), { d: `M ${at(13, 5)} L ${at(13, -5)}`, filled: false }], trim: 7 };
  }
  if (end === "open") return { marks: [chevron], trim: 2 };
  const start = points[0];
  const next = points[1];
  const cx = start.x + Math.sign(next.x - start.x) * 4;
  const cy = start.y + Math.sign(next.y - start.y) * 4;
  return {
    marks: [chevron, { d: `M ${cx - 3.5} ${cy} a 3.5 3.5 0 1 0 7 0 a 3.5 3.5 0 1 0 -7 0`, filled: false }],
    trim: 2,
  };
}

/** 끝에서 `length`만큼 덜 그린 꺾은선 */
export function trimEnd(points: Point[], length: number): Point[] {
  const tip = points[points.length - 1];
  const before = points[points.length - 2];
  if (!before) return points;
  const size = Math.abs(tip.x - before.x) + Math.abs(tip.y - before.y);
  const cut = Math.min(length, size / 2);
  return [
    ...points.slice(0, -1),
    { x: tip.x - Math.sign(tip.x - before.x) * cut, y: tip.y - Math.sign(tip.y - before.y) * cut },
  ];
}
