/** 워크플로 캔버스 테스트·목업 확인용 자료 — 운영 '릴리스 관리'와 같은 구성(상태 9·전환 12)과 큰 워크플로(15·30) */
import type {
  StatusColor,
  StatusKind,
  WorkflowLayout,
  WorkflowStatus,
  WorkflowTransition,
} from "../../../store/types";

const CATEGORY: Record<StatusKind, { id: string; color: StatusColor }> = {
  new: { id: "todo", color: "neutral" },
  active: { id: "inprogress", color: "info" },
  complete: { id: "done", color: "success" },
};

const status = (id: string, name: string, kind: StatusKind, order: number, icon = ""): WorkflowStatus => ({
  id,
  name,
  category: CATEGORY[kind].id,
  order,
  kind,
  color: CATEGORY[kind].color,
  icon,
});

export const releaseStatuses: WorkflowStatus[] = [
  status("backlog", "백로그", "new", 1, "archive"),
  status("analysis", "분석 중", "active", 2, "search"),
  status("hold", "보류", "new", 3, "circle-pause"),
  status("dev", "개발 중", "active", 4, "wrench"),
  status("review", "코드 리뷰", "active", 5, "git-pull-request"),
  status("qa", "QA 검증", "active", 6, "flask"),
  status("ready", "배포 대기", "active", 7, "rocket"),
  status("done", "완료", "complete", 8, "circle-check"),
  status("cancel", "취소", "complete", 9, "circle-x"),
];

/** 모두 자동(직접 고른 모습이 없음) */
export const releaseTransitions: WorkflowTransition[] = [
  { id: "t1", name: "분석 시작", from: ["backlog"], to: "analysis", postFunctions: [{ type: "assignToActor" }] },
  { id: "t2", name: "개발 착수", from: ["analysis"], to: "dev", validators: ["assignee", "estimate"] },
  { id: "t3", name: "리뷰 요청", from: ["dev"], to: "review", validators: ["fixVersion"] },
  { id: "t4", name: "수정 요청", from: ["review"], to: "dev", screenFields: ["comment"] },
  { id: "t5", name: "리뷰 승인", from: ["review"], to: "qa", conditions: [{ type: "role", role: "EDIT" }] },
  { id: "t6", name: "QA 반려", from: ["qa"], to: "dev", screenFields: ["comment", "assignee"] },
  { id: "t7", name: "QA 통과", from: ["qa"], to: "ready", conditions: [{ type: "subtasksDone" }] },
  {
    id: "t8",
    name: "배포 완료",
    from: ["ready"],
    to: "done",
    conditions: [{ type: "role", role: "ADMIN" }],
    postFunctions: [{ type: "setResolution", value: "DONE" }],
  },
  { id: "t9", name: "롤백", from: ["ready", "done"], to: "dev", screenFields: ["comment"] },
  { id: "t10", name: "보류", from: ["analysis", "dev", "review"], to: "hold", screenFields: ["comment", "dueDate"] },
  { id: "t11", name: "재개", from: ["hold"], to: "analysis" },
  {
    id: "t12",
    name: "작업 취소",
    from: [],
    to: "cancel",
    screenFields: ["resolution", "comment"],
    postFunctions: [{ type: "clearAssignee" }],
  },
];

/** 일부 전환에 종류·색·선 모양·태그를 직접 고른 것 */
export const releaseStyledTransitions: WorkflowTransition[] = releaseTransitions.map((t) => {
  if (t.id === "t5") return { ...t, appearance: { color: "info", tags: ["승인"] } };
  if (t.id === "t6") return { ...t, appearance: { color: "danger", tags: ["QA"] } };
  if (t.id === "t7") return { ...t, appearance: { tags: ["QA", "승인"] } };
  if (t.id === "t9") return { ...t, appearance: { color: "danger", tags: ["긴급"] } };
  if (t.id === "t10") return { ...t, appearance: { type: "hold", line: "dotted" } };
  if (t.id === "t12") return { ...t, appearance: { type: "cancel" } };
  return t;
});

/** 운영에 저장된 배치(160×40 상자 시절) — 가상 노드 키까지 그대로 */
export const releaseSavedLayout: WorkflowLayout = Object.fromEntries(
  (
    [
      ["backlog", 0, 1],
      ["analysis", 1, 1],
      ["hold", 1, 0],
      ["dev", 2, 1],
      ["review", 3, 0],
      ["qa", 3, 2],
      ["ready", 4, 2],
      ["done", 4, 0],
      ["cancel", 4, 3],
      ["__any__", 0, 3],
    ] as const
  ).map(([id, c, r]) => [id, { x: c * 205, y: r * 105 }]),
);

export const basicStatuses: WorkflowStatus[] = [
  status("todo", "할 일", "new", 1, "circle"),
  status("inprogress", "진행 중", "active", 2, "loader-circle"),
  status("done", "완료", "complete", 3, "circle-check"),
];

export const largeStatuses: WorkflowStatus[] = [
  status("s1", "접수", "new", 1, "archive"),
  status("s2", "분류 중", "new", 2, "search"),
  status("s3", "정보 요청", "new", 3, "message-square"),
  status("s4", "요구사항 분석", "active", 4, "target"),
  status("s5", "설계", "active", 5, "paintbrush"),
  status("s6", "설계 검토", "active", 6, "eye"),
  status("s7", "개발 중", "active", 7, "wrench"),
  status("s8", "외부 업체 회신 대기", "active", 8, "hourglass"),
  status("s9", "코드 리뷰", "active", 9, "git-pull-request"),
  status("s10", "통합 테스트", "active", 10, "flask"),
  status("s11", "사용자 인수 테스트", "active", 11, "thumbs-up"),
  status("s12", "배포 대기", "active", 12, "rocket"),
  status("s13", "배포 완료", "complete", 13, "circle-check"),
  status("s14", "반려", "complete", 14, "circle-x"),
  status("s15", "중복", "complete", 15, "circle-slash"),
];

const t = (
  n: number,
  name: string,
  from: number[],
  to: number,
  extra: Partial<WorkflowTransition> = {},
): WorkflowTransition => ({
  id: `l${n}`,
  name,
  from: from.map((i) => `s${i}`),
  to: `s${to}`,
  ...extra,
});

export const largeTransitions: WorkflowTransition[] = [
  t(1, "분류", [1], 2),
  t(2, "분석 시작", [2], 4, { postFunctions: [{ type: "assignToActor" }] }),
  t(3, "정보 요청", [2], 3, { screenFields: ["comment"] }),
  t(4, "정보 도착", [3], 2),
  t(5, "설계 착수", [4], 5, { validators: ["assignee"] }),
  t(6, "검토 요청", [5], 6),
  t(7, "설계 보완", [6], 5, { screenFields: ["comment"] }),
  t(8, "설계 승인", [6], 7, { conditions: [{ type: "role", role: "ADMIN" }] }),
  t(9, "외부 확인", [7], 8, { screenFields: ["comment", "dueDate"] }),
  t(10, "회신 도착", [8], 7),
  t(11, "리뷰 요청", [7], 9, { validators: ["fixVersion"] }),
  t(12, "수정 요청", [9], 7, { screenFields: ["comment"] }),
  t(13, "리뷰 승인", [9], 10, { conditions: [{ type: "role", role: "EDIT" }] }),
  t(14, "테스트 실패", [10], 7, { screenFields: ["comment"] }),
  t(15, "테스트 통과", [10], 11, { conditions: [{ type: "subtasksDone" }] }),
  t(16, "인수 반려", [11], 7, { screenFields: ["comment", "assignee"] }),
  t(17, "인수 승인", [11], 12),
  t(18, "배포", [12], 13, {
    conditions: [{ type: "role", role: "ADMIN" }],
    postFunctions: [{ type: "setResolution", value: "DONE" }],
  }),
  t(19, "롤백", [13], 12, { screenFields: ["comment"] }),
  t(20, "재분석", [5], 4),
  t(21, "설계 변경", [7], 5),
  t(22, "긴급 배포", [9], 12, { conditions: [{ type: "role", role: "ADMIN" }] }),
  t(23, "접수 반려", [2], 14, { screenFields: ["resolution"] }),
  t(24, "중복 처리", [2], 15, { screenFields: ["resolution"] }),
  t(25, "재접수", [14], 1),
  t(26, "중복 해제", [15], 2),
  t(27, "요구 변경", [11], 4),
  t(28, "외부 검수", [10], 8),
  t(29, "검수 완료", [8], 10),
  t(30, "중단", [], 14, { screenFields: ["resolution", "comment"] }),
];
