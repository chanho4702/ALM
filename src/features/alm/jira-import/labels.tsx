import type { ReactNode } from "react";
import { Lozenge } from "@chanho/react";
import type { LozengeProps } from "@chanho/react";
import {
  Ban,
  CircleAlert,
  CircleCheck,
  CircleDashed,
  CircleX,
  Clock,
  Info,
  LoaderCircle,
  MessageSquare,
  Paperclip,
  Pause,
  ScanSearch,
  SkipForward,
  SquareCheck,
  TriangleAlert,
  type LucideIcon,
} from "lucide-react";
import { ValueWithIcon } from "../components/ValueWithIcon";
import { errorStatus } from "../store/mapping";
import type {
  JiraCheckLevel,
  JiraImportJob,
  JiraIssueStatus,
  JiraJobPhase,
  JiraJobStatus,
  JiraLogSeverity,
  JiraReportSubject,
  JiraRunMode,
  JiraValueKind,
} from "../store/model/jiraImport";

/** 이관 화면의 값 표기 — 서버 값(영문 enum)을 보이기 직전에 한 번만 우리말로 바꾼다. 모르는 값은 그대로 보인다 */
interface ValueLook {
  label: string;
  icon: LucideIcon;
  appearance: NonNullable<LozengeProps["appearance"]>;
}

const JOB_STATUS: Record<JiraJobStatus, ValueLook> = {
  ANALYZING: { label: "점검 중", icon: ScanSearch, appearance: "info" },
  READY: { label: "준비됨", icon: CircleDashed, appearance: "neutral" },
  RUNNING: { label: "가져오는 중", icon: LoaderCircle, appearance: "info" },
  PAUSED: { label: "멈춤", icon: Pause, appearance: "warning" },
  COMPLETED: { label: "완료", icon: CircleCheck, appearance: "success" },
  COMPLETED_WITH_WARNINGS: { label: "완료(확인할 것 있음)", icon: TriangleAlert, appearance: "warning" },
  FAILED: { label: "실패", icon: CircleX, appearance: "danger" },
  CANCELLED: { label: "취소됨", icon: Ban, appearance: "neutral" },
};

const ISSUE_STATUS: Record<JiraIssueStatus, ValueLook> = {
  PENDING: { label: "대기", icon: Clock, appearance: "neutral" },
  RUNNING: { label: "옮기는 중", icon: LoaderCircle, appearance: "info" },
  DONE: { label: "옮김", icon: CircleCheck, appearance: "success" },
  PARTIAL: { label: "일부만 옮김", icon: TriangleAlert, appearance: "warning" },
  FAILED: { label: "실패", icon: CircleX, appearance: "danger" },
  SKIPPED: { label: "건너뜀", icon: SkipForward, appearance: "neutral" },
};

const SEVERITY: Record<JiraLogSeverity, ValueLook> = {
  ERROR: { label: "오류", icon: CircleX, appearance: "danger" },
  WARN: { label: "주의", icon: TriangleAlert, appearance: "warning" },
  INFO: { label: "안내", icon: Info, appearance: "neutral" },
};

const CHECK_LEVEL: Record<JiraCheckLevel, ValueLook> = {
  BLOCK: { label: "막힘", icon: CircleAlert, appearance: "danger" },
  WARN: { label: "주의", icon: TriangleAlert, appearance: "warning" },
  INFO: { label: "안내", icon: Info, appearance: "neutral" },
  OK: { label: "확인", icon: CircleCheck, appearance: "success" },
};

export const ISSUE_STATUSES = Object.keys(ISSUE_STATUS) as JiraIssueStatus[];
export const SEVERITIES = Object.keys(SEVERITY) as JiraLogSeverity[];
export const issueStatusLook = (status: JiraIssueStatus) => ISSUE_STATUS[status];
export const severityLook = (severity: JiraLogSeverity) => SEVERITY[severity];

function ValueLabel({ look, raw }: { look: ValueLook | undefined; raw: string }) {
  const Icon = look?.icon ?? Info;
  return (
    <ValueWithIcon icon={<Icon size={14} aria-hidden className={`jira-import-icon is-${look?.appearance ?? "neutral"}`} />}>
      <Lozenge appearance={look?.appearance ?? "neutral"}>{look?.label ?? raw}</Lozenge>
    </ValueWithIcon>
  );
}

export const JobStatusValue = ({ status }: { status: JiraJobStatus }) => <ValueLabel look={JOB_STATUS[status]} raw={status} />;
export const IssueStatusValue = ({ status }: { status: JiraIssueStatus }) => <ValueLabel look={ISSUE_STATUS[status]} raw={status} />;
export const SeverityValue = ({ severity }: { severity: JiraLogSeverity }) => <ValueLabel look={SEVERITY[severity]} raw={severity} />;
export const CheckLevelValue = ({ level }: { level: JiraCheckLevel }) => <ValueLabel look={CHECK_LEVEL[level]} raw={level} />;

export const PHASE_LABELS: Record<JiraJobPhase, string> = {
  ANALYZE: "원본 읽기",
  SCAN: "바뀐 이슈 찾기",
  ISSUES: "이슈·댓글·첨부 옮기기",
  RELATIONS: "상위 이슈와 링크 잇기",
  VERIFY: "수 맞춰 보기",
  DONE: "마침",
};

export const RUN_MODE_LABELS: Record<JiraRunMode, string> = {
  FULL: "전부",
  DELTA: "변경분",
  RETRY: "실패만 다시",
};

export const KIND_LABELS: Record<JiraValueKind, string> = {
  TYPE: "이슈 타입",
  STATUS: "상태",
  PRIORITY: "우선순위",
  RESOLUTION: "해결",
  LINK_TYPE: "링크 종류",
  USER: "사람",
};

const SUBJECTS: Record<JiraReportSubject, { label: string; icon: LucideIcon }> = {
  issues: { label: "이슈", icon: SquareCheck },
  comments: { label: "댓글", icon: MessageSquare },
  attachments: { label: "첨부", icon: Paperclip },
  worklogs: { label: "작업 기록", icon: Clock },
};

export function SubjectValue({ what }: { what: JiraReportSubject }) {
  const subject = SUBJECTS[what];
  if (!subject) return <>{what}</>;
  return <ValueWithIcon icon={<subject.icon size={14} aria-hidden />}>{subject.label}</ValueWithIcon>;
}

export const sourceKindLabel = (kind: JiraImportJob["sourceKind"]) =>
  kind === "CLOUD" ? "Jira Cloud" : "Jira Data Center";

export const formatCount = (value: number) => value.toLocaleString("ko-KR");

export function formatBytes(bytes: number): string {
  const units = ["B", "KB", "MB", "GB", "TB"];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${unit === 0 ? value : value.toFixed(1)} ${units[unit]}`;
}

/** 서버가 준 문장을 그대로 — 응답 자체가 없으면(연결 끊김) 브라우저의 영어 문구 대신 우리말로 */
export function messageOf(error: unknown): string {
  if (errorStatus(error) === null && error instanceof TypeError) return "서버에 연결하지 못했습니다. 잠시 후 다시 시도하세요.";
  return error instanceof Error ? error.message : String(error);
}

/** 제목 + 본문 한 덩이 — 이관 화면의 모든 구획이 같은 모양을 쓴다 */
export function Section({ title, aside, children }: { title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section className="jira-import-section" aria-label={title}>
      <div className="jira-import-section-head">
        <h2>{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  );
}
