import type {
  Attachment,
  ChangeField,
  Issue,
  IssueChange,
  IssuePriority,
  IssueResolution,
  IssueType,
  Project,
  ProjectVersion,
  Sprint,
} from "./types";

export interface ProjectDto {
  id: number;
  key: string;
  name: string;
  description: string | null;
  category?: string | null;
  leadId?: number | null;
  defaultAssignee?: string | null;
  icon?: string | null;
  color?: string | null;
  url?: string | null;
  archivedAt?: string | null;
  deletedAt?: string | null;
  purgeAt?: string | null;
  version: number;
  createdAt: string;
  updatedAt: string;
}

/** 서버 V11부터 이슈 타입은 레지스트리 id(task/bug/it-*)다. 옛 응답의 대문자 enum 이름도 소문자로 받는다 */
export type IssueTypeDto = string;
/** 서버 V14부터 우선순위는 레지스트리 id(소문자). 옛 응답의 대문자 enum 이름도 소문자로 받는다 */
export type IssuePriorityDto = string;

export interface IssueDto {
  archivedAt?: string | null;
  id: number;
  key: string;
  projectId: number;
  title: string;
  description: string | null;
  type: IssueTypeDto;
  status: string;
  priority: IssuePriorityDto;
  assigneeId: number | null;
  reporterId: number;
  parentId?: number | null;
  sprintId?: number | null;
  dueDate?: string | null;
  estimateHours?: number | null;
  resolution?: IssueResolutionDto | null;
  /** 서버 V23부터 — resolution이 처음 붙은 순간(ISO-8601 UTC). 사유만 바꾸면 불변, 해제하면 null */
  resolvedAt?: string | null;
  fixVersionId?: number | null;
  labels?: string[] | null;
  componentIds?: number[] | null;
  order?: number;
  version: number;
  createdAt: string;
  updatedAt: string;
  /** V30 — 없으면(구 서버) null/false로 읽는다 */
  startDate?: string | null;
  storyPoints?: number | string | null;
  flagged?: boolean | null;
  /** V35 — PENDING·SNOOZED, 대기열 밖이면 null */
  triageState?: string | null;
  /** V48 — 가져온 이슈의 원래 보고자 이름(reporterId 0)·원본 주소 */
  importedReporterName?: string | null;
  importedSourceUrl?: string | null;
}

export function toBackendId(id: string): number {
  const value = Number(id);
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new Error(`잘못된 백엔드 id: ${id}`);
  }
  return value;
}

export function mapProject(dto: ProjectDto): Project {
  return {
    id: String(dto.id),
    key: dto.key,
    name: dto.name,
    description: dto.description ?? "",
    category: dto.category ?? "",
    leadId: dto.leadId == null ? null : String(dto.leadId),
    defaultAssignee: dto.defaultAssignee === "lead" ? "lead" : "unassigned",
    icon: dto.icon ?? "",
    color: dto.color ?? "",
    url: dto.url ?? "",
    archivedAt: dto.archivedAt ?? null,
    deletedAt: dto.deletedAt ?? null,
    purgeAt: dto.purgeAt ?? null,
    version: dto.version,
    createdAt: dto.createdAt,
  };
}

export function toApiIssueType(type: IssueType): IssueTypeDto {
  return type.trim().toLowerCase();
}

export interface SprintDto {
  id: number;
  projectId: number;
  name: string;
  state: "PLANNED" | "ACTIVE" | "DONE";
  goal?: string | null;
  /** "YYYY-MM-DD" — 서버 LocalDate */
  plannedStart?: string | null;
  plannedEnd?: string | null;
  startedAt?: string | null;
  completedAt?: string | null;
  version: number;
  createdAt: string;
  updatedAt: string;
}

const SPRINT_STATES_FROM_API: Record<SprintDto["state"], Sprint["state"]> = {
  PLANNED: "planned",
  ACTIVE: "active",
  DONE: "done",
};

export function mapSprint(dto: SprintDto): Sprint {
  const sprint: Sprint = {
    id: String(dto.id),
    projectId: String(dto.projectId),
    name: dto.name,
    state: SPRINT_STATES_FROM_API[dto.state],
    version: dto.version,
  };
  if (dto.goal) sprint.goal = dto.goal;
  if (dto.plannedStart) sprint.plannedStart = dto.plannedStart;
  if (dto.plannedEnd) sprint.plannedEnd = dto.plannedEnd;
  if (dto.startedAt) sprint.startedAt = dto.startedAt;
  if (dto.completedAt) sprint.completedAt = dto.completedAt;
  return sprint;
}

export type IssueResolutionDto = "DONE" | "WONT_DO" | "DUPLICATE" | "CANNOT_REPRODUCE";

const RESOLUTIONS_FROM_API: Record<IssueResolutionDto, IssueResolution> = {
  DONE: "done",
  WONT_DO: "wont_do",
  DUPLICATE: "duplicate",
  CANNOT_REPRODUCE: "cannot_reproduce",
};

/** 서버 해결 어휘 → 화면 모델. 모르는 값은 null */
export function fromApiResolution(resolution: string | null | undefined): IssueResolution | null {
  return resolution && resolution in RESOLUTIONS_FROM_API ? RESOLUTIONS_FROM_API[resolution as IssueResolutionDto] : null;
}

export function toApiResolution(resolution: IssueResolution | null): IssueResolutionDto | null {
  if (resolution === null) return null;
  return resolution.toUpperCase() as IssueResolutionDto;
}

export interface VersionDto {
  id: number;
  projectId: number;
  name: string;
  description?: string | null;
  startDate?: string | null;
  releaseDate?: string | null;
  status: "UNRELEASED" | "RELEASED" | "ARCHIVED";
  releasedAt?: string | null;
  version: number;
  createdAt: string;
  updatedAt: string;
}

const VERSION_STATUS_FROM_API: Record<VersionDto["status"], ProjectVersion["status"]> = {
  UNRELEASED: "unreleased",
  RELEASED: "released",
  ARCHIVED: "archived",
};

export function mapVersion(dto: VersionDto): ProjectVersion {
  const version: ProjectVersion = {
    id: String(dto.id),
    projectId: String(dto.projectId),
    name: dto.name,
    description: dto.description ?? "",
    status: VERSION_STATUS_FROM_API[dto.status],
    createdAt: dto.createdAt,
    version: dto.version,
  };
  if (dto.startDate) version.startDate = dto.startDate;
  if (dto.releaseDate) version.releaseDate = dto.releaseDate;
  if (dto.releasedAt) version.releasedAt = dto.releasedAt;
  return version;
}

export interface AttachmentDto {
  id: number;
  issueId: number;
  filename: string;
  contentType: string;
  sizeBytes: number;
  uploadedBy: number;
  createdAt: string;
  importedUploaderName?: string | null;
}

export function mapAttachment(dto: AttachmentDto): Attachment {
  return {
    id: String(dto.id),
    issueId: String(dto.issueId),
    filename: dto.filename,
    contentType: dto.contentType,
    sizeBytes: dto.sizeBytes,
    uploadedBy: String(dto.uploadedBy),
    createdAt: dto.createdAt,
    ...(dto.importedUploaderName ? { importedUploaderName: dto.importedUploaderName } : {}),
  };
}

export interface IssueChangeDto {
  id: number;
  issueId: number;
  projectId: number;
  sprintId?: number | null;
  field: "STATUS" | "SPRINT";
  fromValue?: string | null;
  toValue?: string | null;
  actorId: number;
  changedAt: string;
}

const CHANGE_FIELDS_FROM_API: Record<IssueChangeDto["field"], ChangeField> = {
  STATUS: "status",
  SPRINT: "sprint",
};

/** 서버 이력 → 화면 모델. id는 문자열로, 시각 필드 이름은 `at`으로 맞춘다 */
export function mapIssueChange(dto: IssueChangeDto): IssueChange {
  return {
    id: String(dto.id),
    issueId: String(dto.issueId),
    projectId: String(dto.projectId),
    sprintId: dto.sprintId == null ? null : String(dto.sprintId),
    field: CHANGE_FIELDS_FROM_API[dto.field],
    fromValue: dto.fromValue ?? null,
    toValue: dto.toValue ?? null,
    actorId: String(dto.actorId),
    at: dto.changedAt,
  };
}

export function toApiChangeField(field: ChangeField): IssueChangeDto["field"] {
  return field === "status" ? "STATUS" : "SPRINT";
}

export function toApiIssuePriority(priority: IssuePriority): IssuePriorityDto {
  return priority.trim().toLowerCase();
}

/**
 * V2 이전 응답에 확장 필드가 없으면 화면 계약을 깨지 않도록 기본값으로 채운다.
 */
export function mapIssue(dto: IssueDto, order = 1): Issue {
  const type = String(dto.type ?? "task").toLowerCase();
  const priority = String(dto.priority ?? "medium").toLowerCase();
  if (!type) throw new Error(`지원하지 않는 이슈 타입입니다: ${dto.type}`);
  return {
    id: String(dto.id),
    key: dto.key,
    projectId: String(dto.projectId),
    title: dto.title,
    description: dto.description ?? "",
    type,
    status: dto.status,
    priority,
    assigneeId: dto.assigneeId === null ? null : String(dto.assigneeId),
    reporterId: String(dto.reporterId),
    sprintId: dto.sprintId == null ? null : String(dto.sprintId),
    parentId: dto.parentId == null ? null : String(dto.parentId),
    dueDate: dto.dueDate ?? null,
    estimateHours: dto.estimateHours ?? null,
    resolution: dto.resolution ? RESOLUTIONS_FROM_API[dto.resolution] : null,
    // 옛 응답(V23 이전)에는 없다 — 없으면 "해결일 모름"으로 null이고, 화면은 그 줄을 감춘다
    resolvedAt: dto.resolvedAt ?? null,
    fixVersionId: dto.fixVersionId == null ? null : String(dto.fixVersionId),
    archivedAt: dto.archivedAt ?? null,
    labels: dto.labels ? [...dto.labels] : [],
    componentIds: dto.componentIds ? dto.componentIds.map(String) : [],
    order: dto.order ?? order,
    version: dto.version,
    createdAt: dto.createdAt,
    updatedAt: dto.updatedAt,
    startDate: dto.startDate ?? null,
    // BigDecimal은 수 또는 문자열로 올 수 있다 — 화면은 언제나 number
    storyPoints: dto.storyPoints === null || dto.storyPoints === undefined || dto.storyPoints === "" ? null : Number(dto.storyPoints),
    flagged: Boolean(dto.flagged),
    triageState: dto.triageState === "PENDING" ? "pending" : dto.triageState === "SNOOZED" ? "snoozed" : null,
    ...(dto.importedReporterName ? { importedReporterName: dto.importedReporterName } : {}),
    ...(dto.importedSourceUrl ? { importedSourceUrl: dto.importedSourceUrl } : {}),
  };
}

/**
 * HTTP 상태를 싣는 API 오류 — 메시지는 `extractApiError`와 같다(기존 `Error` 소비자는 그대로 동작).
 * 상태로 갈래를 나눠야 하는 화면(AI 사무실 대화의 409/429/503 대사 등)만 `errorStatus`로 읽는다.
 */
export class ApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

/**
 * 이중 제출(N10) — 같은 멱등 키의 첫 요청이 서버에서 아직 처리 중(409)이라 이 요청은 버렸다.
 * 첫 요청의 응답이 결과를 처리하므로 화면은 실패 토스트를 띄우지 않는다(`isDuplicateSubmit`).
 */
export class DuplicateSubmitError extends ApiError {
  constructor(message: string) {
    super(409, message);
    this.name = "DuplicateSubmitError";
  }
}

/** 멱등 키 409(같은 요청 처리 중)인가 — 생성 화면이 실패 토스트를 생략하는 기준 */
export function isDuplicateSubmit(error: unknown): boolean {
  return error instanceof DuplicateSubmitError;
}

/** 오류의 HTTP 상태 — 상태를 모르는 오류(네트워크·목업의 일반 Error)면 null */
export function errorStatus(error: unknown): number | null {
  return error instanceof ApiError ? error.status : null;
}

export function extractApiError(status: number, body: unknown): string {
  const error = body as { error?: unknown; message?: unknown } | null;
  if (typeof error?.error === "string" && error.error) return error.error;
  if (typeof error?.message === "string" && error.message) return error.message;
  if (status === 409) return "다른 사용자가 먼저 수정했습니다. 새로고침 후 다시 시도하세요.";
  if (status === 403) return "권한이 없습니다.";
  if (status === 404) return "찾을 수 없습니다.";
  if (status === 401) return "로그인이 만료되었습니다. 다시 로그인하세요.";
  return `요청 실패(${status})`;
}
