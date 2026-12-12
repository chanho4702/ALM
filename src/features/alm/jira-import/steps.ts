import type { JiraImportJob, JiraJobStatus } from "../store/model/jiraImport";

/** 이관 6단계 — 짝짓기의 선택지(상태·타입)가 대상 프로젝트에서 나오므로 대상이 짝짓기보다 먼저다 */
export const STEPS = [
  { id: "source", label: "원본" },
  { id: "check", label: "점검" },
  { id: "target", label: "대상" },
  { id: "match", label: "짝짓기" },
  { id: "run", label: "실행" },
  { id: "result", label: "결과" },
] as const;

export type StepId = (typeof STEPS)[number]["id"];

export const isStepId = (value: string | null): value is StepId => STEPS.some((step) => step.id === value);

/** 서버가 일하는 중 — 이 동안만 다시 묻는다 */
export const isActive = (status: JiraJobStatus) => status === "ANALYZING" || status === "RUNNING";
export const isFinished = (status: JiraJobStatus) => status === "COMPLETED" || status === "COMPLETED_WITH_WARNINGS";

/** 작업 상태로 정한 지금 단계 — 새로고침·재접속하면 여기서 이어진다 */
export function currentStep(job: JiraImportJob): StepId {
  if (job.runNo > 0) return job.status === "RUNNING" || job.status === "PAUSED" ? "run" : "result";
  if (job.status !== "READY" || !job.target) return "check";
  return "match";
}

/** 지금 열 수 있는 단계인가 — 앞 단계가 안 끝났으면 잠근다 */
export function canOpen(job: JiraImportJob, step: StepId): boolean {
  switch (step) {
    case "source":
    case "check":
      return true;
    case "target":
      return job.runNo > 0 || job.status === "READY";
    case "match":
    case "run":
      return job.target !== null && (job.runNo > 0 || job.status === "READY");
    case "result":
      return job.runNo > 0;
  }
}

/** 토큰을 다시 받을 때 — 없거나, 원본 쪽 오류로 멈췄을 때. WorkTrack·구성원 서비스의 거부는 원본 토큰으로 풀리지 않는다 */
export function needsToken(job: JiraImportJob): boolean {
  return !job.hasToken || job.errorCode === "SECRET_UNREADABLE" || (job.errorCode?.startsWith("JIRA_") ?? false);
}
