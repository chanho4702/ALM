/**
 * 연결 선의 의미 — 종류·색·선 모양·태그·걸린 규칙을 전환에서 읽어 내는 순수 함수.
 *
 * 종류는 **구조에서 파생한 값이 기본**이고 사용자가 고른 값(`transition.appearance`)이 이긴다.
 * 상태나 전환의 이름으로는 절대 추측하지 않는다 — 보류·취소는 사람이 고를 때만 나온다.
 * 캔버스·범례·목록·패널·그림 저장이 모두 이 표 하나를 본다.
 */
import type {
  StatusColor,
  TransitionAppearance,
  TransitionLineStyle,
  TransitionLineType,
  WorkflowStatus,
  WorkflowTransition,
} from "../../store/types";
import { KIND_ORDER, RESOLUTION_LABELS, statusKind } from "../labels";
import {
  SCREEN_FIELD_LABELS,
  VALIDATOR_FIELD_LABELS,
  conditionKey,
  resolutionFromServer,
} from "../workflowRules";

export const LINE_TYPES: TransitionLineType[] = ["forward", "complete", "back", "reopen", "hold", "cancel"];

export const LINE_TYPE_LABELS: Record<TransitionLineType, string> = {
  forward: "진행",
  complete: "완료",
  back: "되돌리기",
  reopen: "다시 열기",
  hold: "보류",
  cancel: "취소",
};

/** 화살촉 모양 — 색·선 모양을 바꿔도, 흑백으로 뽑아도 종류가 남는다 */
export type LineEnd = "arrow" | "double" | "open" | "ring" | "bar";

interface LineLook {
  color: StatusColor;
  line: TransitionLineStyle;
  end: LineEnd;
}

const DEFAULT_LOOK: Record<TransitionLineType, LineLook> = {
  forward: { color: "neutral", line: "solid", end: "arrow" },
  complete: { color: "success", line: "solid", end: "double" },
  back: { color: "warning", line: "dashed", end: "open" },
  reopen: { color: "info", line: "dotted", end: "ring" },
  hold: { color: "neutral", line: "dashed", end: "open" },
  cancel: { color: "danger", line: "dashed", end: "bar" },
};

export const LINE_STYLES: TransitionLineStyle[] = ["solid", "dashed", "dotted"];
export const LINE_STYLE_LABELS: Record<TransitionLineStyle, string> = { solid: "실선", dashed: "파선", dotted: "점선" };

/** 선 모양 → SVG 점선 배열(둥근 끝 기준). 실선은 비어 있다 */
export const LINE_DASH: Record<TransitionLineStyle, number[]> = { solid: [], dashed: [9, 6], dotted: [1, 6] };

/** 선 색 → 글자 토큰. 면 토큰이 아니라 글자 토큰을 쓰는 이유: 라이트·다크 모두 바탕 대비 4.5:1 이상이다 */
export const LINE_COLOR_TOKEN: Record<StatusColor, string> = {
  neutral: "--chanho-color-text-default",
  info: "--chanho-color-text-info",
  success: "--chanho-color-text-success",
  warning: "--chanho-color-text-warning",
  danger: "--chanho-color-text-danger",
};

/**
 * 자동 판정 — 출발·도착의 의미(kind)와 순서만 본다.
 * 완료 의미로 들어가면 완료, 완료 의미에서 나오면 다시 열기, 나머지는 앞이면 진행·뒤면 되돌리기.
 * 완료끼리 오가는 이동은 들어가는 것도 나오는 것도 아니므로 순서로 정한다.
 * 모든 상태에서 오는 전환(`source === null`)은 앞뒤를 말할 수 없어 완료가 아니면 진행이다.
 */
export function autoLineType(statuses: WorkflowStatus[], source: string | null, target: string): TransitionLineType {
  const to = statusKind(statuses, target);
  if (source === null) return to === "complete" ? "complete" : "forward";
  const from = statusKind(statuses, source);
  if (from !== "complete" && to === "complete") return "complete";
  if (from === "complete" && to !== "complete") return "reopen";
  const orderOf = (id: string) => statuses.find((s) => s.id === id)?.order ?? 0;
  const step = KIND_ORDER[to] - KIND_ORDER[from] || orderOf(target) - orderOf(source);
  return step > 0 ? "forward" : "back";
}

export interface ResolvedLine extends LineLook {
  type: TransitionLineType;
  /** 사용자가 종류를 고르지 않아 구조에서 판정했다 */
  auto: boolean;
  tags: string[];
}

/** 선 하나의 최종 모습 — 고른 값이 있으면 그것, 없으면 종류의 기본값. 끝 모양은 늘 종류를 따른다 */
export function resolveLine(
  statuses: WorkflowStatus[],
  transition: WorkflowTransition,
  source: string | null,
): ResolvedLine {
  const look = transition.appearance;
  const picked = look?.type ?? null;
  // "완료"는 완료 의미로 가는 전환에만 쓸 수 있다 — 도착이 바뀌어 어긋난 값은 무시하고 자동으로 본다
  const usable = picked && (picked !== "complete" || statusKind(statuses, transition.to) === "complete");
  const type = usable ? picked : autoLineType(statuses, source, transition.to);
  const base = DEFAULT_LOOK[type];
  return {
    type,
    auto: !usable,
    color: look?.color ?? base.color,
    line: look?.line ?? base.line,
    end: base.end,
    tags: look?.tags ?? [],
  };
}

export const MAX_TAGS = 3;
export const MAX_TAG_LENGTH = 20;

/** 태그를 더할 수 없으면 이유를, 있으면 null을 준다(서버 검증과 같은 규칙) */
export function tagError(tags: string[], raw: string): string | null {
  const tag = raw.trim();
  if (tag === "") return "태그를 입력하세요";
  if ([...tag].length > MAX_TAG_LENGTH) return `태그는 ${MAX_TAG_LENGTH}자까지 쓸 수 있습니다`;
  if (tags.includes(tag)) return "이미 있는 태그입니다";
  if (tags.length >= MAX_TAGS) return `태그는 ${MAX_TAGS}개까지 달 수 있습니다`;
  return null;
}

/** 모두 비면 null — 손대지 않은 전환이 저장 본문에서 달라지지 않게 한다 */
export function normalizeAppearance(look: TransitionAppearance | null | undefined): TransitionAppearance | null {
  if (!look) return null;
  const tags = [...new Set((look.tags ?? []).map((t) => t.trim()).filter(Boolean))];
  const next: TransitionAppearance = {
    ...(look.type ? { type: look.type } : {}),
    ...(look.color ? { color: look.color } : {}),
    ...(look.line ? { line: look.line } : {}),
    ...(tags.length > 0 ? { tags } : {}),
  };
  return Object.keys(next).length > 0 ? next : null;
}

/** 전환의 모습 일부를 바꾼다 */
export function withAppearance(transition: WorkflowTransition, patch: Partial<TransitionAppearance>): WorkflowTransition {
  return { ...transition, appearance: normalizeAppearance({ ...(transition.appearance ?? {}), ...patch }) };
}

export type RuleKind = "condition" | "validator" | "screen" | "post";

export interface RulePhrase {
  kind: RuleKind;
  text: string;
}

const CONDITION_PHRASE: Record<string, string> = {
  assignee: "담당자만",
  "role:ADMIN": "관리자만",
  "role:EDIT": "편집자만",
  subtasksDone: "하위 이슈 완료 후",
};

const joinShort = (names: string[]) =>
  names.length > 2 ? `${names.slice(0, 2).join("·")} 외 ${names.length - 2}` : names.join("·");

/**
 * 걸린 규칙을 선 위에 쓸 짧은 말로 — "관리자만", "담당자·예상 시간 필수", "코멘트 입력", "해결: 완료됨".
 * 막힐 수 있는 것(조건)이 먼저다.
 */
export function rulePhrases(transition: WorkflowTransition): RulePhrase[] {
  const phrases: RulePhrase[] = (transition.conditions ?? []).map((c) => ({
    kind: "condition",
    text: CONDITION_PHRASE[conditionKey(c)] ?? c.type,
  }));
  const required = (transition.validators ?? []).map((v) => VALIDATOR_FIELD_LABELS[v] ?? v);
  if (required.length > 0) phrases.push({ kind: "validator", text: `${joinShort(required)} 필수` });
  const asked = (transition.screenFields ?? []).map((f) => SCREEN_FIELD_LABELS[f] ?? f);
  if (asked.length > 0) phrases.push({ kind: "screen", text: `${joinShort(asked)} 입력` });
  for (const f of transition.postFunctions ?? []) {
    if (f.type === "setResolution") {
      const value = resolutionFromServer(f.value);
      phrases.push({ kind: "post", text: `해결: ${value ? RESOLUTION_LABELS[value] : (f.value ?? "")}` });
    } else phrases.push({ kind: "post", text: f.type === "assignToActor" ? "담당자: 실행한 사람" : "담당자 비움" });
  }
  return phrases;
}

/** 조건이 있어 막힐 수 있는 선인가 — 자물쇠를 단다 */
export const isGated = (transition: WorkflowTransition): boolean => (transition.conditions?.length ?? 0) > 0;

/** 첫 규칙 + "외 N" */
export function ruleSummary(transition: WorkflowTransition): string {
  const phrases = rulePhrases(transition);
  if (phrases.length === 0) return "";
  return phrases.length === 1 ? phrases[0].text : `${phrases[0].text} 외 ${phrases.length - 1}`;
}

export interface FlipResult {
  transition: WorkflowTransition;
  /** 새 도착에서 쓸 수 없어 빠지는 것들의 이름 */
  dropped: string[];
}

/**
 * 방향 뒤집기 — 출발이 하나인 전환만 뒤집을 수 있다(여럿이면 null). 해결 칸·해결 후처리·"완료" 종류는 완료로 가는
 * 전환에만 쓸 수 있으므로 새 도착이 완료가 아니면 빼고 무엇을 뺐는지 알려 준다.
 */
export function flipTransition(statuses: WorkflowStatus[], transition: WorkflowTransition): FlipResult | null {
  if (transition.from.length !== 1 || transition.from[0] === transition.to) return null;
  const target = transition.from[0];
  const flipped: WorkflowTransition = { ...transition, from: [transition.to], to: target };
  const dropped: string[] = [];
  if (statusKind(statuses, target) !== "complete") {
    if (transition.screenFields?.includes("resolution")) {
      flipped.screenFields = transition.screenFields.filter((f) => f !== "resolution");
      dropped.push("전환 화면의 해결 칸");
    }
    if (transition.postFunctions?.some((f) => f.type === "setResolution")) {
      flipped.postFunctions = transition.postFunctions.filter((f) => f.type !== "setResolution");
      dropped.push("해결 설정 후처리");
    }
    if (transition.appearance?.type === "complete") {
      flipped.appearance = normalizeAppearance({ ...transition.appearance, type: null });
      dropped.push("완료 종류");
    }
  }
  return { transition: flipped, dropped };
}

const CONDITION_SENTENCE: Record<string, string> = {
  assignee: "담당자만 이동할 수 있습니다",
  "role:ADMIN": "프로젝트 관리자만 이동할 수 있습니다",
  "role:EDIT": "편집 권한이 있는 사람만 이동할 수 있습니다",
  subtasksDone: "하위 이슈를 모두 끝내야 이동할 수 있습니다",
};

/** 걸린 규칙을 패널에 쓸 문장으로 — 줄이지 않고 전부 */
export function ruleSentences(transition: WorkflowTransition): RulePhrase[] {
  const out: RulePhrase[] = (transition.conditions ?? []).map((c) => ({
    kind: "condition",
    text: CONDITION_SENTENCE[conditionKey(c)] ?? `${c.type} 조건을 지켜야 합니다`,
  }));
  const required = (transition.validators ?? []).map((v) => VALIDATOR_FIELD_LABELS[v] ?? v);
  if (required.length > 0) out.push({ kind: "validator", text: `${required.join(", ")} 값이 있어야 이동할 수 있습니다` });
  const asked = (transition.screenFields ?? []).map((f) => SCREEN_FIELD_LABELS[f] ?? f);
  if (asked.length > 0) out.push({ kind: "screen", text: `이동할 때 창을 열어 ${asked.join(", ")} 칸을 받습니다` });
  for (const f of transition.postFunctions ?? []) {
    if (f.type === "setResolution") {
      const value = resolutionFromServer(f.value);
      out.push({ kind: "post", text: `이동하면 해결이 '${value ? RESOLUTION_LABELS[value] : (f.value ?? "")}' 값으로 바뀝니다` });
    } else if (f.type === "assignToActor") out.push({ kind: "post", text: "이동하면 이동한 사람이 담당자가 됩니다" });
    else out.push({ kind: "post", text: "이동하면 담당자를 비웁니다" });
  }
  return out;
}

export const RULE_KIND_LABELS: Record<RuleKind, string> = {
  condition: "조건",
  validator: "검증",
  screen: "화면",
  post: "후처리",
};
