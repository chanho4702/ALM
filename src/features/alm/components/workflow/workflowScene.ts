/**
 * 워크플로 그림 한 장 — 카드·선·라벨·의미 구간을 한 번에 계산한 결과. 캔버스(`WorkflowStage`)와
 * 그림 저장(`workflowImage`)이 **같은 장면**을 그리므로 화면과 파일이 어긋나지 않는다. 순수 함수다.
 */
import type { WorkflowLayout, WorkflowStatus, WorkflowTransition } from "../../store/types";
import { KIND_LABELS } from "../labels";
import type { WorkflowBand } from "../workflowLayout";
import { NODE_HEIGHT, NODE_WIDTH, computeAutoLayout, computeBands } from "../workflowLayout";
import type { WorkflowLink } from "./workflowGraph";
import { buildLinks, globalTransitionsTo, isAutoName } from "./workflowGraph";
import type { ResolvedLine } from "./workflowLines";
import { LINE_TYPE_LABELS, isGated, resolveLine, rulePhrases } from "./workflowLines";
import type { LabelOption, LabelSpotCache, PlacedLabel, Rect, Route, RouteNode } from "./workflowRoutes";
import { placeLabels, routeLinks, textWidth } from "./workflowRoutes";

/** 라벨 글자 크기(캔버스 좌표) — 이름 / 규칙·태그 */
export const NAME_FONT = 14;
export const SUB_FONT = 13;
/** 줄 높이 — CSS(`.workflow-label`)와 같은 값 */
export const NAME_LINE = 20;
export const SUB_LINE = 18;
export const TAG_LINE = 20;
export const LABEL_PAD_X = 8;
export const LABEL_PAD_Y = 3;
const ICON = 18;
const GAP = 8;
/** 이름이 선 위에, 규칙이 선 아래에 놓일 때 선이 지나갈 틈 */
export const LINE_SLOT = 12;
const NAME_MAX = 150;
const RULE_MAX = 150;
export const BAND_HEADER = 38;

/** 선(또는 "어디서나" 칩)에 쓰는 말 — 이름 → 규칙 → 태그 순 */
export interface LineText {
  /** 사용자가 지은 이름. 자동 이름이면 종류 이름("진행"·"되돌리기")을 대신 쓴다 */
  name: string;
  /** 이름이 사용자가 지은 것인가 — 아니면 옅게 쓴다 */
  named: boolean;
  /** 첫 규칙 */
  rule: string;
  /** 규칙이 더 있으면 그 수 */
  moreRules: number;
  gated: boolean;
  tags: string[];
}

export function lineText(
  transition: WorkflowTransition,
  line: ResolvedLine,
  nameOf: (id: string) => string,
): LineText {
  const auto = isAutoName(transition, nameOf);
  const phrases = rulePhrases(transition);
  return {
    name: auto ? LINE_TYPE_LABELS[line.type] : transition.name.trim(),
    named: !auto,
    rule: phrases[0]?.text ?? "",
    moreRules: Math.max(0, phrases.length - 1),
    gated: isGated(transition),
    tags: line.tags,
  };
}

/** 규칙 한 줄 — "외 1"이 줄 끝에서 갈라지지 않게 붙임 빈칸을 쓴다 */
export const ruleLine = (t: LineText): string => (t.moreRules > 0 ? `${t.rule} 외\u00a0${t.moreRules}` : t.rule);
const nameWidth = (t: LineText) => Math.min(textWidth(t.name, NAME_FONT), NAME_MAX) + ICON;
const ruleWidth = (t: LineText) => (t.rule ? Math.min(textWidth(ruleLine(t), SUB_FONT), RULE_MAX) + (t.gated ? ICON : 0) : 0);
const tagWidth = (tag: string) => textWidth(tag, SUB_FONT - 1) + 14;
const tagsWidth = (tags: string[]) => tags.reduce((sum, tag) => sum + tagWidth(tag) + 4, 0);
/** 태그가 여럿이면 첫 태그 + "외 N" — 한 줄을 넘기지 않는다 */
const shortTagsWidth = (tags: string[]) =>
  tags.length === 0 ? 0 : tagWidth(tags[0]) + (tags.length > 1 ? 4 + textWidth(`외 ${tags.length - 1}`, SUB_FONT) : 0);

export type LabelMode = "stacked" | "inline" | "inline-short" | "block" | "name" | "icon";

/** 규칙 문구를 `width` 안에 두 줄까지 접었을 때의 줄 수 */
function ruleLines(t: LineText, width: number): number {
  if (!t.rule) return 0;
  return ruleWidth(t) + 2 > width ? 2 : 1;
}

/** 쌓은 라벨이 편하게 앉는 폭 — 자동 배치가 열 틈을 여기에 맞춘다 */
function stackedWidth(t: LineText): number {
  // 규칙은 두 줄로 접을 수 있으니 반보다 조금 넓으면 된다
  const rule = Math.min(ruleWidth(t), Math.max(72, ruleWidth(t) * 0.62));
  return Math.max(nameWidth(t), rule, shortTagsWidth(t.tags)) + 6;
}

function labelOptions(t: LineText, straight: number): LabelOption[] {
  const height = NAME_LINE + LABEL_PAD_Y * 2;
  const parts = [nameWidth(t), ruleWidth(t), tagsWidth(t.tags)].filter((w) => w > 0);
  const inline = parts.reduce((a, b) => a + b, 0) + GAP * (parts.length - 1) + LABEL_PAD_X * 2;
  const shortParts = [nameWidth(t), ruleWidth(t), shortTagsWidth(t.tags)].filter((w) => w > 0);
  const inlineShort = shortParts.reduce((a, b) => a + b, 0) + GAP * (shortParts.length - 1) + LABEL_PAD_X * 2;
  const options: LabelOption[] = [];

  if (straight > 0 && inline + 40 > straight) {
    const width = Math.min(stackedWidth(t), straight - 10);
    const below = ruleLines(t, width) * SUB_LINE + (t.tags.length > 0 ? TAG_LINE : 0);
    options.push({
      key: "stacked",
      width,
      height: NAME_LINE + LINE_SLOT + below,
      anchor: NAME_LINE + LINE_SLOT / 2,
      penalty: 0,
      straightOnly: true,
    });
  }
  options.push({ key: "inline", width: inline, height, anchor: height / 2, penalty: 0 });
  if (inlineShort < inline) options.push({ key: "inline-short", width: inlineShort, height, anchor: height / 2, penalty: 15 });
  if (t.rule || t.tags.length > 0) {
    const width = Math.max(nameWidth(t), ruleWidth(t), shortTagsWidth(t.tags)) + LABEL_PAD_X * 2;
    const tall = NAME_LINE + (t.rule ? SUB_LINE : 0) + (t.tags.length > 0 ? TAG_LINE : 0) + LABEL_PAD_Y * 2;
    options.push({ key: "block", width, height: tall, anchor: tall / 2, penalty: 35 });
    options.push({ key: "name", width: nameWidth(t) + LABEL_PAD_X * 2, height, anchor: height / 2, penalty: 170 });
  }
  options.push({ key: "icon", width: 26, height: 26, anchor: 13, penalty: 320 });
  return options;
}

export interface SceneLabel extends PlacedLabel {
  key: LabelMode;
  text: LineText;
}

export interface SceneLink extends WorkflowLink {
  line: ResolvedLine;
  text: LineText;
}

/** 도착 카드 아래에 매단 "어디서나" 전환 */
export interface SceneGlobal {
  transitionId: string;
  line: ResolvedLine;
  text: LineText;
}

export interface WorkflowScene {
  links: SceneLink[];
  routes: Map<string, Route>;
  labels: Map<string, SceneLabel>;
  /** 상태 id → 어디서나 전환들 */
  globals: Map<string, SceneGlobal[]>;
  bands: (WorkflowBand & { label: string })[];
  /** 카드·선·라벨·구간 머리글을 모두 담는 네모 — 화면 맞춤과 그림 저장의 기준 */
  bounds: Rect;
}

/** "어디서나" 칩 한 줄과 그 아래 이름·규칙·태그 줄의 높이 */
export const CHIP_LINE = 24;
const CHIP_OVERLAP = 8;

/** 칩이 카드 아래로 내려오는 높이 — CSS(`.workflow-global`)의 줄 수와 같다 */
export function globalHang(globals: SceneGlobal[]): number {
  if (globals.length === 0) return 0;
  const { text } = globals[0];
  return (
    CHIP_LINE - CHIP_OVERLAP + (text.named ? NAME_LINE : 0) + (text.rule ? SUB_LINE : 0) + (text.tags.length > 0 ? TAG_LINE : 0)
  );
}

function globalsOf(statuses: WorkflowStatus[], transitions: WorkflowTransition[], id: string): SceneGlobal[] {
  const nameOf = (s: string) => statuses.find((x) => x.id === s)?.name ?? s;
  return globalTransitionsTo(transitions, id).map((t) => {
    const line = resolveLine(statuses, t, null);
    return { transitionId: t.id, line, text: lineText(t, line, nameOf) };
  });
}

function sceneLinks(statuses: WorkflowStatus[], transitions: WorkflowTransition[]): SceneLink[] {
  const nameOf = (id: string) => statuses.find((s) => s.id === id)?.name ?? id;
  const byId = new Map(transitions.map((t) => [t.id, t]));
  return buildLinks(statuses, transitions).map((link) => {
    const transition = byId.get(link.transitionId)!;
    const line = resolveLine(statuses, transition, link.source);
    return { ...link, line, text: lineText(transition, line, nameOf) };
  });
}

/** 라벨 폭까지 아는 자동 배치 */
export function autoLayoutFor(statuses: WorkflowStatus[], transitions: WorkflowTransition[]): WorkflowLayout {
  const widths = new Map(sceneLinks(statuses, transitions).map((l) => [l.id, stackedWidth(l.text)]));
  return computeAutoLayout(statuses, transitions, (link) => widths.get(link.id) ?? 0);
}

/**
 * 앞 장면의 경로와 라벨 자리 후보. 경로는 카드와 선의 **모양**에만 달렸으므로 이름·규칙·태그·색이 바뀌는 동안
 * (이름 칸의 한 글자마다) 그대로 쓴다 — 전환이 수십 개면 경로 계산이 글자 입력을 눈에 띄게 늦춘다.
 */
export interface SceneCache {
  key: string;
  routes: Map<string, Route>;
  spots: LabelSpotCache;
}
export const createSceneCache = (): SceneCache => ({ key: "", routes: new Map(), spots: new Map() });

export function buildScene(
  statuses: WorkflowStatus[],
  transitions: WorkflowTransition[],
  positions: WorkflowLayout,
  cache: SceneCache = createSceneCache(),
): WorkflowScene {
  const links = sceneLinks(statuses, transitions);
  const globals = new Map(statuses.map((s) => [s.id, globalsOf(statuses, transitions, s.id)]));
  const nodes: RouteNode[] = statuses.map((s) => ({
    id: s.id,
    x: Math.round(positions[s.id]?.x ?? 0),
    y: Math.round(positions[s.id]?.y ?? 0),
    width: NODE_WIDTH,
    height: NODE_HEIGHT,
    hang: globalHang(globals.get(s.id)!),
  }));
  const key = JSON.stringify([nodes, links.map((l) => [l.id, l.source, l.target, l.direction, l.spine])]);
  if (cache.key !== key) Object.assign(cache, { key, routes: routeLinks(nodes, links), spots: new Map() });
  const { routes, spots } = cache;
  const textOf = new Map(links.map((l) => [l.id, l.text]));
  const placed = placeLabels(nodes, links, routes, (link, straight) => labelOptions(textOf.get(link.id)!, straight), spots);
  const labels = new Map(
    [...placed].map(([id, label]) => [id, { ...label, key: label.key as LabelMode, text: textOf.get(id)! }]),
  );

  let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity];
  const cover = (x: number, y: number, width = 0, height = 0) => {
    left = Math.min(left, x);
    top = Math.min(top, y);
    right = Math.max(right, x + width);
    bottom = Math.max(bottom, y + height);
  };
  for (const n of nodes) cover(n.x, n.y, n.width, n.height + (n.hang ?? 0));
  for (const route of routes.values()) for (const p of route.points) cover(p.x, p.y);
  for (const label of labels.values()) cover(label.x, label.y, label.width, label.height);
  if (nodes.length === 0) [left, top, right, bottom] = [0, 0, 1, 1];

  const pad = 16;
  const bounds: Rect = {
    x: left - pad,
    y: top - pad - BAND_HEADER,
    width: right - left + pad * 2,
    height: bottom - top + pad * 2 + BAND_HEADER,
  };
  const bands = computeBands(statuses, positions, { left: bounds.x, right: bounds.x + bounds.width }).map((band) => ({
    ...band,
    label: KIND_LABELS[band.kind],
  }));
  return { links, routes, labels, globals, bands, bounds };
}
