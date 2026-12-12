// Jira 이관(migration-service `/api/migration/jira`) 화면 모델 — 서버 응답과 필드 이름이 같고 id만 string이다.

export type JiraSourceKind = "CLOUD" | "DC";

/** 원본 접속 정보 — token은 화면 상태에만 잠깐 있고 저장소·URL·로그에 남기지 않는다 */
export interface JiraSource {
  kind: JiraSourceKind;
  baseUrl: string;
  /** CLOUD만 — DC는 개인 액세스 토큰 하나로 들어간다 */
  email: string | null;
  token: string;
}

export interface JiraSourceProject {
  id: string;
  key: string;
  name: string;
}

export interface JiraProbe {
  account: string;
  project: JiraSourceProject | null;
  /** 이 계정에 보이는 이슈 수 — 클라우드는 어림수 */
  issueCount: number | null;
  projects: JiraSourceProject[];
}

export interface JiraImportOptions {
  comments: boolean;
  attachments: boolean;
  worklogs: boolean;
  watchers: boolean;
  securedIssues: boolean;
}

export type JiraJobStatus =
  | "ANALYZING"
  | "READY"
  | "RUNNING"
  | "PAUSED"
  | "COMPLETED"
  | "COMPLETED_WITH_WARNINGS"
  | "FAILED"
  | "CANCELLED";

export type JiraJobPhase = "ANALYZE" | "SCAN" | "ISSUES" | "RELATIONS" | "VERIFY" | "DONE";
export type JiraRunMode = "FULL" | "DELTA" | "RETRY";

export interface JiraImportProgress {
  sourceTotal: number | null;
  issues: number;
  pending: number;
  done: number;
  partial: number;
  failed: number;
  skipped: number;
  comments: number;
  commentsDone: number;
  commentsSkipped: number;
  attachments: number;
  attachmentBytes: number;
  attachmentsDone: number;
  attachmentsFailed: number;
  worklogs: number;
  worklogsDone: number;
  worklogsSkipped: number;
}

export interface JiraImportTarget {
  projectId: string;
  key: string;
  name: string;
}

export interface JiraImportJob {
  id: string;
  name: string;
  status: JiraJobStatus;
  phase: JiraJobPhase;
  sourceKind: JiraSourceKind;
  baseUrl: string;
  sourceProject: JiraSourceProject;
  /** 끝나거나 취소되면 서버가 토큰을 지운다 — false면 다시 실행하기 전에 받아야 한다 */
  hasToken: boolean;
  target: JiraImportTarget | null;
  /** 대상 프로젝트 키가 원본과 같아 이슈 키가 그대로인가 */
  keepsKeys: boolean;
  options: JiraImportOptions;
  /** 몇 번 실행했나 — 0이면 아직 점검만 했다 */
  runNo: number;
  runMode: JiraRunMode | null;
  progress: JiraImportProgress;
  logCounts: Partial<Record<JiraLogSeverity, number>>;
  errorCode: string | null;
  errorMessage: string | null;
  /** 원본이 쉬라고 한 시각 — 그때까지 쉬는 중 */
  retryAt: string | null;
  createdAt: string;
  runStartedAt: string | null;
  syncedAt: string | null;
  finishedAt: string | null;
}

export interface JiraImportJobInput {
  name: string | null;
  source: JiraSource;
  projectKey: string;
  options: JiraImportOptions;
}

export type JiraValueKind = "TYPE" | "STATUS" | "PRIORITY" | "RESOLUTION" | "LINK_TYPE" | "USER";

/** 짝짓기 대상 값 "-" — 옮기지 않음(RESOLUTION·LINK_TYPE만) */
export const JIRA_VALUE_SKIP = "-";
/** 한 번에 저장할 수 있는 짝짓기 수(서버 상한) */
export const JIRA_VALUES_MAX = 500;

export interface JiraImportValue {
  kind: JiraValueKind;
  sourceId: string;
  name: string;
  email: string | null;
  uses: number;
  target: string | null;
  targetName: string | null;
  decidedBy: string | null;
  suggestion: { target: string; name: string; exact: boolean } | null;
}

export interface JiraImportValues {
  items: JiraImportValue[];
  /** 사람(USER)은 없다 — 구성원 검색을 쓴다 */
  options: Partial<Record<JiraValueKind, { id: string; name: string; hint: string | null }[]>>;
  /** 실행을 막는 값의 수 — 사람은 세지 않는다 */
  undecided: number;
}

export interface JiraValueDecision {
  kind: JiraValueKind;
  sourceId: string;
  /** null = 비우기 */
  target: string | null;
}

export type JiraCheckLevel = "BLOCK" | "WARN" | "INFO" | "OK";

export interface JiraImportPreflight {
  blocked: boolean;
  conflictCount: number;
  /** 앞의 50개만 온다 */
  conflicts: { number: number; sourceKey: string; targetKey: string }[];
  checks: { code: string; level: JiraCheckLevel; message: string }[];
}

export type JiraReportSubject = "issues" | "comments" | "attachments" | "worklogs";

export interface JiraImportReport {
  job: JiraImportJob;
  lines: {
    what: JiraReportSubject;
    source: number;
    imported: number;
    skipped: number;
    failed: number;
    target: number | null;
    removedLater: number | null;
  }[];
  /** 빠진 것이 하나도 없을 때만 true */
  complete: boolean;
}

export type JiraIssueStatus = "PENDING" | "RUNNING" | "DONE" | "PARTIAL" | "FAILED" | "SKIPPED";

export interface JiraImportIssue {
  sourceKey: string;
  title: string;
  status: JiraIssueStatus;
  errorCode: string | null;
  errorMessage: string | null;
  targetIssueId: string | null;
  targetKey: string | null;
  sourceUrl: string | null;
  comments: number;
  commentsDone: number;
  attachments: number;
  attachmentsDone: number;
  attachmentsFailed: number;
}

export interface JiraImportIssuePage {
  items: JiraImportIssue[];
  page: number;
  size: number;
  total: number;
}

export type JiraLogSeverity = "ERROR" | "WARN" | "INFO";

export interface JiraImportLogItem {
  id: string;
  severity: JiraLogSeverity;
  code: string;
  issueKey: string | null;
  ref: string | null;
  message: string;
  sourceUrl: string | null;
  at: string;
}

export interface JiraImportLogPage {
  items: JiraImportLogItem[];
  /** 다음 요청의 afterId — null이면 끝 */
  nextAfterId: string | null;
}

/** 이관 화면이 쓰는 데이터 계약 — 목업과 REST가 같은 모양을 구현한다 */
export interface JiraImportApi {
  probe(source: JiraSource, projectKey: string | null): Promise<JiraProbe>;
  listJobs(): Promise<JiraImportJob[]>;
  getJob(id: string): Promise<JiraImportJob>;
  createJob(input: JiraImportJobInput): Promise<JiraImportJob>;
  deleteJob(id: string): Promise<void>;
  analyze(id: string): Promise<JiraImportJob>;
  setTarget(id: string, projectId: string): Promise<JiraImportJob>;
  setCredentials(id: string, email: string | null, token: string): Promise<JiraImportJob>;
  setOptions(id: string, options: JiraImportOptions): Promise<JiraImportJob>;
  getValues(id: string): Promise<JiraImportValues>;
  saveValues(id: string, items: JiraValueDecision[]): Promise<JiraImportValues>;
  getPreflight(id: string): Promise<JiraImportPreflight>;
  run(id: string, mode: JiraRunMode | null, skipConflicts: boolean): Promise<JiraImportJob>;
  pause(id: string): Promise<JiraImportJob>;
  resume(id: string): Promise<JiraImportJob>;
  cancel(id: string): Promise<JiraImportJob>;
  getReport(id: string): Promise<JiraImportReport>;
  listIssues(id: string, query: { status: JiraIssueStatus | null; page: number; size: number }): Promise<JiraImportIssuePage>;
  listLog(id: string, query: { severity: JiraLogSeverity | null; afterId: string | null; size: number }): Promise<JiraImportLogPage>;
  /** JWT가 필요해 링크가 아니라 fetch로 받는다 */
  downloadReport(id: string): Promise<Blob>;
}
