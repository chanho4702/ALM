// localStorage 목업 — Jira 이관. 서버와 같은 상태 흐름·문구로 6단계를 끝까지 시연한다.
//
// 진행은 시작 시각에서 지난 시간으로 계산한다 — 새로고침해도 이어진다. 토큰은 저장하지 않고 "있다"만 남긴다.
// 원본 데이터는 jiraImportSource.ts, 대상 프로젝트에 이슈를 쓰는 일은 jiraImportWrite.ts.
import { ApiError } from "../mapping";
import type {
  JiraImportApi,
  JiraImportIssue,
  JiraImportJob,
  JiraImportLogItem,
  JiraImportPreflight,
  JiraImportProgress,
  JiraImportReport,
  JiraImportValue,
  JiraImportValues,
  JiraIssueStatus,
  JiraSource,
  JiraSourceProject,
  JiraValueKind,
} from "../model/jiraImport";
import { JIRA_VALUE_SKIP, JIRA_VALUES_MAX } from "../model/jiraImport";
import type { JiraData } from "../types";
import { enrichBody, load, persist } from "./db";
import { SOURCE_ISSUES, SOURCE_PROJECTS, SOURCE_VALUES, type SourceIssue } from "./jiraImportSource";
import { attachImage, issueUrl, linkIssues, targetOf, valueKey, writeIssue, type MockJob } from "./jiraImportWrite";
import { resolvedBody, resolvedStatuses } from "./rules";

const STORAGE_KEY = "alm.jiraImport.v1";
const ATTACHMENT_BYTES = 4 * 1024 * 1024;

/** 시연 속도 — 테스트가 줄인다 */
const speed = { analyzeMs: 3_000, runMs: 24_000 };

export function __setJiraImportMockSpeed(next: Partial<typeof speed>): void {
  Object.assign(speed, next);
}

interface MockState {
  lastId: number;
  jobs: MockJob[];
}

function read(): MockState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw) as MockState;
  } catch {
    // 손상된 목업 데이터 — 새로 시작한다
  }
  return { lastId: 0, jobs: [] };
}

const write = (state: MockState) => localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
const conflict = (message: string) => new ApiError(409, message);
const bad = (message: string) => new ApiError(400, message);

function checkSource(source: JiraSource): void {
  if (!source.baseUrl.trim()) throw bad("원본 Jira 주소를 입력하세요");
  if (!source.token.trim()) throw bad("토큰을 입력하세요");
  if (!source.baseUrl.trim().startsWith("https://")) {
    throw bad(
      source.kind === "CLOUD"
        ? "Jira Cloud 주소는 https여야 합니다"
        : "원본 Jira 주소는 https여야 합니다 — http면 토큰이 암호화되지 않고 나갑니다. http로만 여는 사내 Jira라면 운영자가 MIGRATION_JIRA_ALLOW_HTTP를 켜야 합니다",
    );
  }
  // 시연용 — "wrong"은 거부된 토큰이다
  if (source.token.trim() === "wrong") {
    throw bad("원본 Jira가 로그인 정보를 거부했습니다 — 토큰이 만료됐거나 잘못됐습니다");
  }
}

function sourceProject(key: string): JiraSourceProject {
  if (!/^[A-Za-z][A-Za-z0-9_]*$/.test(key)) {
    throw bad("프로젝트 키가 올바르지 않습니다 — 영문으로 시작하고 영문·숫자·밑줄만 씁니다");
  }
  const found = SOURCE_PROJECTS.find((p) => p.key === key.toUpperCase());
  if (!found) throw bad("원본 Jira에서 찾을 수 없습니다 — 지워졌거나 이 계정이 볼 수 없습니다");
  return found;
}

// ── 진행 계산 ────────────────────────────────────────────────

const elapsedOf = (job: MockJob) =>
  job.elapsed + (job.status === "RUNNING" || job.status === "ANALYZING" ? Date.now() - job.since : 0);

const fractionOf = (job: MockJob) => (speed.runMs <= 0 ? 1 : Math.min(1, elapsedOf(job) / speed.runMs));

/** 이번 실행이 다시 보는 이슈 — "전부 다시"는 모두, 그 밖은 안 끝난 것만 */
const scopeOf = (job: MockJob) =>
  job.runMode === "FULL" ? SOURCE_ISSUES : SOURCE_ISSUES.filter((i) => job.results[i.number]?.status !== "DONE");

function outcomeOf(job: MockJob, issue: SourceIssue): MockJob["results"][number] {
  if (issue.outcome === "SKIPPED" && !job.options.securedIssues) {
    return { status: "SKIPPED", code: "ISSUE_RESTRICTED", message: "보안 수준이 걸린 이슈라 가져오지 않았습니다" };
  }
  if (job.skipConflicts && conflictsOf(load(), job).some((c) => c.number === issue.number)) {
    return { status: "SKIPPED", code: "KEY_CONFLICT", message: "대상 프로젝트에 같은 번호의 이슈가 이미 있습니다" };
  }
  // 첫 실행에서만 일부러 실패한다 — "실패만 다시"가 고치는 것을 보인다
  if (job.runNo === 1 && issue.outcome === "FAILED") {
    return { status: "FAILED", code: "JIRA_INVALID_RESPONSE", message: "원본 Jira의 응답을 읽을 수 없습니다" };
  }
  if (job.runNo === 1 && issue.outcome === "PARTIAL" && job.options.attachments) {
    return {
      status: "PARTIAL",
      code: "ATTACHMENT_SIZE_MISMATCH",
      message: "받은 첨부 크기가 원본이 알려 준 크기와 다릅니다",
    };
  }
  return { status: "DONE" };
}

/** 지난 시간만큼 상태를 앞으로 보낸다 */
function settle(job: MockJob): void {
  if (job.status === "ANALYZING" && elapsedOf(job) >= speed.analyzeMs) {
    job.status = "READY";
    job.syncedAt = new Date().toISOString();
  }
  if (job.status !== "RUNNING") return;
  const target = targetOf(load(), job);
  if (!target || target.archivedAt) {
    // 이슈는 끝에 한꺼번에 쓴다 — 아직 쓴 것이 없으니 진행도 처음부터다
    job.status = "PAUSED";
    job.elapsed = 0;
    job.stopped = { code: "ALM_TARGET_GONE", message: "대상 프로젝트를 쓸 수 없습니다 — 지워졌거나 보관됐습니다" };
  } else if (fractionOf(job) >= 1) {
    finish(job);
  }
}

function finish(job: MockJob): void {
  const data = load();
  for (const issue of scopeOf(job)) {
    const result = outcomeOf(job, issue);
    const before = job.results[issue.number];
    let issueId = before?.issueId;
    if (result.status === "DONE" || result.status === "PARTIAL") {
      if (!issueId) issueId = writeIssue(data, job, issue, result.status === "PARTIAL");
      else if (before.status === "PARTIAL" && result.status === "DONE") attachImage(data, job, issue, issueId);
    }
    job.results[issue.number] = { ...result, issueId };
  }
  linkIssues(data, job);
  persist();
  const clean = Object.values(job.results).every((r) => r.status === "DONE");
  job.status = clean ? "COMPLETED" : "COMPLETED_WITH_WARNINGS";
  job.hasToken = false;
  job.finishedAt = new Date().toISOString();
  job.syncedAt = job.finishedAt;
}

function withJob<T>(id: string, work: (job: MockJob, state: MockState) => T): T {
  const state = read();
  const job = state.jobs.find((j) => j.id === id);
  if (!job) throw new ApiError(404, `Jira 이관 작업을 찾을 수 없습니다: ${id}`);
  settle(job);
  // 여기서 이슈를 이미 썼을 수 있다 — 아래 동작이 거절돼도 끝난 것은 남겨야 다음에 또 쓰지 않는다
  write(state);
  const result = work(job, state);
  write(state);
  return result;
}

const change = (id: string, work: (job: MockJob) => void) =>
  withJob(id, (job) => {
    work(job);
    return view(job);
  });

// ── 응답 모양 ────────────────────────────────────────────────

const count = (issues: SourceIssue[], pick: (issue: SourceIssue) => number) =>
  issues.reduce((sum, issue) => sum + pick(issue), 0);

function progressOf(job: MockJob): JiraImportProgress {
  const all = job.syncedAt !== null && job.status !== "ANALYZING" ? SOURCE_ISSUES : [];
  const statusOf = new Map<number, JiraIssueStatus>(
    all.map((i) => [i.number, job.results[i.number]?.status ?? "PENDING"]),
  );
  if (job.status === "RUNNING" || job.status === "PAUSED") {
    // 앞의 80%가 이슈, 나머지가 상위·링크와 대조
    const scope = scopeOf(job);
    const finished = Math.floor(Math.min(1, fractionOf(job) / 0.8) * scope.length);
    scope.forEach((issue, index) =>
      statusOf.set(issue.number, index < finished ? outcomeOf(job, issue).status : "PENDING"),
    );
  }
  const having = (status: JiraIssueStatus) => [...statusOf.values()].filter((s) => s === status).length;
  const moved = all.filter((i) => statusOf.get(i.number) === "DONE" || statusOf.get(i.number) === "PARTIAL");
  const images = count(all, (i) => (i.image ? 1 : 0));
  const partial = having("PARTIAL");
  return {
    sourceTotal: all.length || null,
    issues: all.length,
    pending: having("PENDING"),
    done: having("DONE"),
    partial,
    failed: having("FAILED"),
    skipped: having("SKIPPED"),
    comments: count(all, (i) => i.comments.length),
    commentsDone: job.options.comments ? count(moved, (i) => i.comments.length) : 0,
    commentsSkipped: 0,
    attachments: images,
    attachmentBytes: images * ATTACHMENT_BYTES,
    attachmentsDone: job.options.attachments ? count(moved, (i) => (i.image ? 1 : 0)) - partial : 0,
    attachmentsFailed: job.options.attachments ? partial : 0,
    worklogs: count(all, (i) => (i.worklog ? 1 : 0)),
    worklogsDone: job.options.worklogs ? count(moved, (i) => (i.worklog ? 1 : 0)) : 0,
    worklogsSkipped: 0,
  };
}

function phaseOf(job: MockJob): JiraImportJob["phase"] {
  if (job.status === "ANALYZING") return "ANALYZE";
  if (job.status !== "RUNNING" && job.status !== "PAUSED") return job.runNo > 0 ? "DONE" : "ANALYZE";
  const fraction = fractionOf(job);
  return fraction < 0.8 ? "ISSUES" : fraction < 0.92 ? "RELATIONS" : "VERIFY";
}

function view(job: MockJob): JiraImportJob {
  const target = targetOf(load(), job);
  // 중간에 한 번 원본이 쉬라고 한다 — 쉬는 중 표시를 시연한다
  const fraction = job.status === "RUNNING" ? fractionOf(job) : 0;
  const resting = fraction > 0.3 && fraction < 0.42;
  const logs = logOf(job);
  const having = (severity: JiraImportLogItem["severity"]) => logs.filter((l) => l.severity === severity).length;
  return {
    id: job.id,
    name: job.name,
    status: job.status,
    phase: phaseOf(job),
    sourceKind: job.sourceKind,
    baseUrl: job.baseUrl,
    sourceProject: job.sourceProject,
    hasToken: job.hasToken,
    target: target ? { projectId: target.id, key: target.key, name: target.name } : null,
    keepsKeys: target?.key === job.sourceProject.key,
    options: { ...job.options },
    runNo: job.runNo,
    runMode: job.runMode,
    progress: progressOf(job),
    logCounts: { ERROR: having("ERROR"), WARN: having("WARN"), INFO: having("INFO") },
    errorCode: resting ? "JIRA_THROTTLED" : (job.stopped?.code ?? null),
    errorMessage: resting ? "원본 Jira가 요청 속도를 제한하고 있습니다" : (job.stopped?.message ?? null),
    retryAt: resting ? new Date(job.since - job.elapsed + speed.runMs * 0.42).toISOString() : null,
    createdAt: job.createdAt,
    runStartedAt: job.runStartedAt,
    syncedAt: job.syncedAt,
    finishedAt: job.finishedAt,
  };
}

const GAP_MESSAGE = "번호가 1개 비어 있습니다 — 지워졌거나 이 계정이 볼 수 없는 이슈일 수 있습니다";

function logOf(job: MockJob): JiraImportLogItem[] {
  const rows: Pick<JiraImportLogItem, "severity" | "code" | "issueKey" | "message" | "sourceUrl">[] = [];
  if (job.syncedAt) {
    rows.push({ severity: "WARN", code: "SOURCE_NUMBER_GAPS", issueKey: null, message: GAP_MESSAGE, sourceUrl: null });
    rows.push({
      severity: "INFO",
      code: "SPRINT_NOT_IMPORTED",
      issueKey: null,
      message: "'Sprint' 필드는 옮기지 않습니다",
      sourceUrl: null,
    });
  }
  for (const [number, result] of Object.entries(job.results)) {
    if (!result.message) continue;
    rows.push({
      severity: result.status === "SKIPPED" ? "WARN" : "ERROR",
      code: result.code ?? "ISSUE_FAILED",
      issueKey: `${job.sourceProject.key}-${number}`,
      message: result.message,
      sourceUrl: issueUrl(job, Number(number)),
    });
  }
  return rows.map((row, index) => ({ ...row, ref: null, at: job.syncedAt ?? job.createdAt, id: String(index + 1) }));
}

// ── 대상·짝짓기 ──────────────────────────────────────────────

function optionsOf(data: JiraData, projectId: string): JiraImportValues["options"] {
  const body = enrichBody(data, resolvedBody(data, projectId));
  const option = (id: string, name: string, hint: string | null = null) => ({ id, name, hint });
  return {
    TYPE: data.issueTypes.filter((t) => body.enabledTypes.includes(t.id)).map((t) => option(t.id, t.name)),
    STATUS: resolvedStatuses(data, projectId).map((s) => option(s.id, s.name, s.kind ?? null)),
    PRIORITY: data.priorities.filter((p) => body.enabledPriorities.includes(p.id)).map((p) => option(p.id, p.name)),
    RESOLUTION: [
      option("DONE", "완료"),
      option("WONT_DO", "하지 않음"),
      option("DUPLICATE", "중복"),
      option("CANNOT_REPRODUCE", "재현 불가"),
    ],
    LINK_TYPE: data.linkTypes.map((l) => option(l.id, l.name, `${l.outward} / ${l.inward}`)),
  };
}

function nameOf(
  data: JiraData,
  options: JiraImportValues["options"],
  kind: JiraValueKind,
  target: string,
): string | null {
  if (kind === "USER") return data.users.find((u) => u.id === target)?.name ?? null;
  return options[kind]?.find((o) => o.id === target)?.name ?? null;
}

/** 이름·이메일이 같은 값은 자동으로 짝짓는다 — 사람이 손댄 값은 건드리지 않는다 */
function matchExact(data: JiraData, job: MockJob): void {
  if (!job.targetId) return;
  const options = optionsOf(data, job.targetId);
  for (const value of SOURCE_VALUES) {
    const key = valueKey(value.kind, value.sourceId);
    if (!value.exact || key in job.decisions) continue;
    if (nameOf(data, options, value.kind, value.exact) === null) continue;
    job.decisions[key] = { target: value.exact, by: "AUTO" };
  }
}

function usesOf(kind: JiraValueKind, id: string): number {
  return count(SOURCE_ISSUES, (issue) => {
    switch (kind) {
      case "TYPE":
        return issue.type === id ? 1 : 0;
      case "STATUS":
        return issue.status === id ? 1 : 0;
      case "PRIORITY":
        return issue.priority === id ? 1 : 0;
      case "RESOLUTION":
        return issue.status === "13" ? 1 : 0;
      case "LINK_TYPE":
        return issue.number === 1 ? 1 : 0;
      case "USER":
        return [issue.reporter, issue.assignee, issue.worklog?.author, ...issue.comments.map((c) => c.author)].filter(
          (person) => person === id,
        ).length;
    }
  });
}

function valuesOf(data: JiraData, job: MockJob): JiraImportValues {
  matchExact(data, job);
  const options = job.targetId ? optionsOf(data, job.targetId) : {};
  const items = SOURCE_VALUES.map((value): JiraImportValue => {
    const decision = job.decisions[valueKey(value.kind, value.sourceId)];
    const target = decision?.target ?? null;
    const suggested = value.exact ?? value.suggest ?? null;
    const suggestedName = suggested ? nameOf(data, options, value.kind, suggested) : null;
    return {
      kind: value.kind,
      sourceId: value.sourceId,
      name: value.name,
      email: value.email ?? null,
      uses: usesOf(value.kind, value.sourceId),
      target,
      targetName: target ? nameOf(data, options, value.kind, target) : null,
      decidedBy: target ? decision.by : null,
      suggestion:
        suggested && suggestedName
          ? { target: suggested, name: suggestedName, exact: Boolean(value.exact) }
          : null,
    };
  });
  return { items, options, undecided: items.filter((i) => i.kind !== "USER" && i.target === null).length };
}

function conflictsOf(data: JiraData, job: MockJob): JiraImportPreflight["conflicts"] {
  const target = targetOf(data, job);
  if (!target) return [];
  // 지난번에 이 작업이 옮긴 이슈는 충돌이 아니다
  const ours = new Set(Object.values(job.results).map((r) => r.issueId));
  const taken = new Set(
    [...data.issues, ...data.archivedIssues]
      .filter((i) => i.projectId === target.id && !ours.has(i.id))
      .map((i) => i.key),
  );
  return SOURCE_ISSUES.filter((i) => taken.has(`${target.key}-${i.number}`)).map((i) => ({
    number: i.number,
    sourceKey: `${job.sourceProject.key}-${i.number}`,
    targetKey: `${target.key}-${i.number}`,
  }));
}

function preflightOf(data: JiraData, job: MockJob): JiraImportPreflight {
  const checks: JiraImportPreflight["checks"] = [];
  const add = (code: string, level: JiraImportPreflight["checks"][number]["level"], message: string) =>
    checks.push({ code, level, message });
  const p = progressOf(job);
  if (!job.syncedAt) {
    add("NOT_ANALYZED", "BLOCK", "원본 점검을 끝내지 못했습니다 — 점검을 다시 하세요");
  } else {
    const size = `${(p.attachmentBytes / 1024 / 1024).toFixed(1)} MB`;
    add("SOURCE_OK", "OK", `이슈 ${p.issues}개, 댓글 ${p.comments}개, 첨부 ${p.attachments}개(${size})를 확인했습니다`);
  }
  if (!job.hasToken) add("TOKEN_MISSING", "BLOCK", "원본 토큰을 다시 입력하세요");
  add("SOURCE_NUMBER_GAPS", "WARN", GAP_MESSAGE);
  const target = targetOf(data, job);
  const conflicts = conflictsOf(data, job);
  if (!target) {
    add("TARGET_MISSING", "BLOCK", "대상 프로젝트를 고르세요");
    return { blocked: true, conflictCount: 0, conflicts: [], checks };
  }
  if (target.key === job.sourceProject.key) {
    add("KEYS_KEPT", "OK", "이슈 키를 그대로 씁니다");
  } else {
    const example = `${job.sourceProject.key}-12 → ${target.key}-12`;
    add("KEYS_CHANGE", "WARN", `대상 프로젝트 키가 달라 번호만 그대로입니다(${example})`);
  }
  if (conflicts.length > 0) {
    add(
      "KEY_CONFLICT",
      "BLOCK",
      `대상 프로젝트에 같은 번호의 이슈가 ${conflicts.length}개 있습니다 — 빈 프로젝트를 고르거나, 겹치는 이슈를 빼고 가져오세요`,
    );
  }
  const open = valuesOf(data, job).items.filter((i) => i.target === null);
  const values = open.filter((i) => i.kind !== "USER");
  if (values.length > 0) {
    add("VALUES_UNMAPPED", "BLOCK", `짝짓지 않은 값이 ${values.length}개 있습니다: ${values.map((i) => i.name).join(", ")}`);
  }
  const strangers = open.length - values.length;
  if (strangers > 0) {
    add(
      "USERS_UNMAPPED",
      "WARN",
      `짝짓지 않은 사람이 ${strangers}명 있습니다 — 글에는 원래 이름만 남고, 담당자는 비워 둡니다`,
    );
  }
  if (!job.options.securedIssues) add("SECURED_ISSUES_SKIPPED", "INFO", "보안 수준이 걸린 이슈는 가져오지 않습니다");
  add("RESTRICTED_SKIPPED", "INFO", "공개 범위가 제한된 댓글과 작업 기록은 가져오지 않고 목록으로 남깁니다");
  add("NOT_IMPORTED", "INFO", "스프린트·사용자 지정 필드·변경 이력·외부 링크는 옮기지 않습니다");
  return {
    blocked: checks.some((c) => c.level === "BLOCK"),
    conflictCount: conflicts.length,
    conflicts: conflicts.slice(0, 50),
    checks,
  };
}

const TOKEN_NEEDED = "원본 토큰을 다시 입력하세요 — 작업이 끝나면 토큰을 지웁니다";

const api: JiraImportApi = {
  async probe(source, projectKey) {
    checkSource(source);
    const project = projectKey ? sourceProject(projectKey) : null;
    return {
      account: "이관 담당자",
      project,
      issueCount: project ? SOURCE_ISSUES.length : null,
      projects: project ? [] : SOURCE_PROJECTS,
    };
  },

  async listJobs() {
    const state = read();
    state.jobs.forEach(settle);
    write(state);
    return state.jobs.map(view).reverse();
  },

  async getJob(id) {
    return withJob(id, view);
  },

  async createJob(input) {
    checkSource(input.source);
    const project = sourceProject(input.projectKey);
    const state = read();
    const job: MockJob = {
      id: String(++state.lastId),
      name: input.name?.trim() || `${project.name} 가져오기`,
      status: "ANALYZING",
      sourceKind: input.source.kind,
      baseUrl: input.source.baseUrl.trim().replace(/\/+$/, ""),
      sourceProject: project,
      hasToken: true,
      targetId: null,
      options: { ...input.options },
      runNo: 0,
      runMode: null,
      skipConflicts: false,
      decisions: {},
      since: Date.now(),
      elapsed: 0,
      createdAt: new Date().toISOString(),
      runStartedAt: null,
      syncedAt: null,
      finishedAt: null,
      results: {},
    };
    state.jobs.push(job);
    write(state);
    return view(job);
  },

  async deleteJob(id) {
    withJob(id, (job, state) => {
      if (job.status === "ANALYZING" || job.status === "RUNNING") {
        throw conflict("진행 중인 작업은 지울 수 없습니다 — 먼저 멈추거나 취소하세요");
      }
      state.jobs = state.jobs.filter((j) => j !== job);
    });
  },

  async analyze(id) {
    return change(id, (job) => {
      if (!job.hasToken) throw conflict(TOKEN_NEEDED);
      if (job.runNo > 0) throw conflict("이미 가져온 작업은 다시 점검하지 않습니다 — 변경분 가져오기를 쓰세요");
      Object.assign(job, { status: "ANALYZING", since: Date.now(), elapsed: 0, syncedAt: null, finishedAt: null });
    });
  },

  async setTarget(id, projectId) {
    return change(id, (job) => {
      if (job.runNo > 0 && job.targetId !== projectId) {
        throw conflict("이미 가져온 작업의 대상 프로젝트는 바꿀 수 없습니다 — 새 작업을 만드세요");
      }
      const data = load();
      const project = data.projects.find((p) => p.id === projectId);
      if (!project || project.archivedAt) throw conflict("대상 프로젝트를 쓸 수 없습니다 — 지워졌거나 보관됐습니다");
      job.targetId = projectId;
      matchExact(data, job);
    });
  },

  async setCredentials(id, email, token) {
    return change(id, (job) => {
      checkSource({ kind: job.sourceKind, baseUrl: job.baseUrl, email, token });
      job.hasToken = true;
    });
  },

  async setOptions(id, options) {
    return change(id, (job) => {
      if (job.status === "RUNNING" || job.status === "ANALYZING") {
        throw conflict("진행 중에는 바꿀 수 없습니다 — 끝나거나 멈춘 뒤에 바꾸세요");
      }
      job.options = { ...options };
    });
  },

  async getValues(id) {
    return withJob(id, (job) => valuesOf(load(), job));
  },

  async saveValues(id, items) {
    return withJob(id, (job) => {
      if (!job.targetId) throw conflict("대상 프로젝트를 먼저 고르세요");
      if (items.length === 0 || items.length > JIRA_VALUES_MAX) throw bad("한 번에 1~500개를 보냅니다");
      const data = load();
      const options = optionsOf(data, job.targetId);
      for (const { kind, sourceId, target } of items) {
        if (!SOURCE_VALUES.some((v) => v.kind === kind && v.sourceId === sourceId)) {
          throw bad(`이 작업에 없는 원본 값입니다: ${sourceId}`);
        }
        const skipped = target === JIRA_VALUE_SKIP && (kind === "RESOLUTION" || kind === "LINK_TYPE");
        if (target !== null && !skipped && nameOf(data, options, kind, target) === null) {
          throw bad(kind === "USER" ? `없는 구성원입니다: ${target}` : `대상 프로젝트에 없는 값입니다: ${target}`);
        }
      }
      for (const { kind, sourceId, target } of items) {
        job.decisions[valueKey(kind, sourceId)] = { target, by: "USER" };
      }
      return valuesOf(data, job);
    });
  },

  async getPreflight(id) {
    return withJob(id, (job) => preflightOf(load(), job));
  },

  async run(id, mode, skipConflicts) {
    return change(id, (job) => {
      if (["RUNNING", "ANALYZING", "PAUSED"].includes(job.status)) {
        throw conflict("이미 진행 중이거나 멈춰 둔 작업입니다");
      }
      if (!job.hasToken) throw conflict(TOKEN_NEEDED);
      const block = preflightOf(load(), job).checks.find(
        (c) => c.level === "BLOCK" && !(skipConflicts && c.code === "KEY_CONFLICT"),
      );
      if (block) throw conflict(block.message);
      Object.assign(job, {
        status: "RUNNING",
        runMode: mode ?? (job.runNo === 0 ? "FULL" : "DELTA"),
        runNo: job.runNo + 1,
        skipConflicts,
        since: Date.now(),
        elapsed: 0,
        runStartedAt: new Date().toISOString(),
        finishedAt: null,
      });
    });
  },

  async pause(id) {
    return change(id, (job) => {
      if (job.status !== "RUNNING") throw conflict("실행 중인 작업만 멈출 수 있습니다");
      job.elapsed = elapsedOf(job);
      job.status = "PAUSED";
    });
  },

  async resume(id) {
    return change(id, (job) => {
      if (!job.hasToken) throw conflict(TOKEN_NEEDED);
      if (job.status !== "PAUSED") throw conflict("지금은 시작할 수 없는 상태입니다 — 화면을 새로 고치세요");
      job.since = Date.now();
      job.status = "RUNNING";
      job.stopped = null;
    });
  },

  async cancel(id) {
    return change(id, (job) => {
      if (["COMPLETED", "COMPLETED_WITH_WARNINGS", "CANCELLED"].includes(job.status)) {
        throw conflict("이미 끝난 작업입니다");
      }
      Object.assign(job, { status: "CANCELLED", hasToken: false, finishedAt: new Date().toISOString() });
    });
  },

  async getReport(id) {
    return withJob(id, (job): JiraImportReport => {
      const p = progressOf(job);
      const { comments, attachments, worklogs } = job.options;
      const finished = job.status.startsWith("COMPLETED");
      type Line = JiraImportReport["lines"][number];
      const line = (what: Line["what"], source: number, imported: number, skipped: number, failed: number): Line => ({
        what,
        source,
        imported,
        skipped,
        failed,
        target: finished ? imported : null,
        removedLater: finished && what !== "worklogs" ? 0 : null,
      });
      return {
        job: view(job),
        lines: [
          line("issues", p.issues, p.done + p.partial, p.skipped, p.failed),
          line("comments", p.comments, p.commentsDone, comments ? 0 : p.comments, 0),
          line("attachments", p.attachments, p.attachmentsDone, attachments ? 0 : p.attachments, p.attachmentsFailed),
          line("worklogs", p.worklogs, p.worklogsDone, worklogs ? 0 : p.worklogs, 0),
        ],
        complete: job.status === "COMPLETED",
      };
    });
  },

  async listIssues(id, { status, page, size }) {
    return withJob(id, (job) => {
      const data = load();
      const rows = SOURCE_ISSUES.map((issue): JiraImportIssue => {
        const result = job.results[issue.number] ?? { status: "PENDING" as const };
        const written = data.issues.find((i) => i.id === result.issueId);
        const moved = result.status === "DONE" || result.status === "PARTIAL";
        const images = issue.image ? 1 : 0;
        return {
          sourceKey: `${job.sourceProject.key}-${issue.number}`,
          title: issue.title,
          status: result.status,
          errorCode: result.code ?? null,
          errorMessage: result.message ?? null,
          targetIssueId: written?.id ?? null,
          targetKey: written?.key ?? null,
          sourceUrl: issueUrl(job, issue.number),
          comments: issue.comments.length,
          commentsDone: moved && job.options.comments ? issue.comments.length : 0,
          attachments: images,
          attachmentsDone: result.status === "DONE" && job.options.attachments ? images : 0,
          attachmentsFailed: result.status === "PARTIAL" ? images : 0,
        };
      }).filter((row) => status === null || row.status === status);
      return { items: rows.slice(page * size, (page + 1) * size), page, size, total: rows.length };
    });
  },

  async listLog(id, { severity, afterId, size }) {
    return withJob(id, (job) => {
      const rows = logOf(job).filter(
        (l) => (!severity || l.severity === severity) && Number(l.id) > Number(afterId ?? 0),
      );
      const items = rows.slice(0, size);
      return { items, nextAfterId: rows.length > size ? items[items.length - 1].id : null };
    });
  },

  async downloadReport(id) {
    const { items } = await api.listIssues(id, { status: null, page: 0, size: 200 });
    const cell = (value: string | null) => `"${(value ?? "").replace(/"/g, '""')}"`;
    const rows = items.map((i) => [i.sourceKey, i.status, i.targetKey, i.title, i.errorMessage].map(cell).join(","));
    return new Blob(["﻿원본 키,결과,옮긴 키,제목,사유\r\n", rows.join("\r\n")], { type: "text/csv;charset=UTF-8" });
  },
};

export default api;
