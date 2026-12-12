// 목업 이관이 대상 프로젝트에 이슈를 쓰는 부분 — 원본 작성자·시각을 그대로 두고, 짝짓지 않은 사람은 id "0" + 원래 이름.
import { IMPORTED_PERSON_ID } from "../importedPerson";
import type {
  JiraImportOptions,
  JiraIssueStatus,
  JiraJobStatus,
  JiraRunMode,
  JiraSourceKind,
  JiraSourceProject,
  JiraValueKind,
} from "../model/jiraImport";
import { JIRA_VALUE_SKIP } from "../model/jiraImport";
import type { JiraData, Project } from "../types";
import { nextId } from "./db";
import { IMPORTED_PNG_ID_BASE, importedPng } from "./jiraImportPng";
import { SOURCE_VALUES, type SourceIssue } from "./jiraImportSource";
import { statusKindOf } from "./rules";

export interface MockJob {
  id: string;
  name: string;
  status: JiraJobStatus;
  sourceKind: JiraSourceKind;
  baseUrl: string;
  sourceProject: JiraSourceProject;
  hasToken: boolean;
  targetId: string | null;
  options: JiraImportOptions;
  runNo: number;
  runMode: JiraRunMode | null;
  skipConflicts: boolean;
  /** `종류:원본 id` → 짝. target null은 사람이 비운 것(자동으로 다시 채우지 않는다) */
  decisions: Record<string, { target: string | null; by: "AUTO" | "USER" }>;
  /** 이번 구간이 시작된 시각 — 멈추면 지난 시간이 elapsed로 간다 */
  since: number;
  elapsed: number;
  createdAt: string;
  runStartedAt: string | null;
  syncedAt: string | null;
  finishedAt: string | null;
  /** 스스로 멈춘 이유 — 이어서 하면 지운다 */
  stopped?: { code: string; message: string } | null;
  /** 원본 번호 → 결과 */
  results: Record<number, { status: JiraIssueStatus; code?: string; message?: string; issueId?: string }>;
}

const IMAGE_NAME = "응답 시간.png";
const IMAGE_MISSING = `<p>[이미지: ${IMAGE_NAME}]</p>`;

export const valueKey = (kind: JiraValueKind, sourceId: string) => `${kind}:${sourceId}`;
export const issueUrl = (job: MockJob, number: number) => `${job.baseUrl}/browse/${job.sourceProject.key}-${number}`;
export const targetOf = (data: JiraData, job: MockJob): Project | null =>
  data.projects.find((p) => p.id === job.targetId) ?? null;

const decided = (job: MockJob, kind: JiraValueKind, sourceId: string) =>
  job.decisions[valueKey(kind, sourceId)]?.target ?? null;

function personOf(job: MockJob, sourceId: string): { id: string; name: string | null } {
  const user = decided(job, "USER", sourceId);
  if (user) return { id: user, name: null };
  return { id: IMPORTED_PERSON_ID, name: SOURCE_VALUES.find((v) => v.sourceId === sourceId)?.name ?? null };
}

/** 원본 시각 — 번호 순서대로 하루씩 */
const day = (source: SourceIssue, offset: number) =>
  new Date(Date.UTC(2024, 2, source.number + offset, 1, 20)).toISOString();

export function writeIssue(data: JiraData, job: MockJob, source: SourceIssue, imageFailed: boolean): string {
  const target = targetOf(data, job)!;
  const status = decided(job, "STATUS", source.status)!;
  const complete = statusKindOf(data, target.id, status) === "complete";
  const reporter = personOf(job, source.reporter);
  const id = nextId();
  data.issues.push({
    id,
    key: `${target.key}-${source.number}`,
    projectId: target.id,
    title: source.title,
    description: source.description.replace("{{image}}", IMAGE_MISSING),
    type: decided(job, "TYPE", source.type)!,
    status,
    priority: decided(job, "PRIORITY", source.priority)!,
    assigneeId: source.assignee ? decided(job, "USER", source.assignee) : null,
    reporterId: reporter.id,
    ...(reporter.name ? { importedReporterName: reporter.name } : {}),
    importedSourceUrl: issueUrl(job, source.number),
    sprintId: null,
    parentId: null,
    dueDate: null,
    estimateHours: null,
    resolution: complete ? "done" : null,
    resolvedAt: complete ? day(source, 6) : null,
    fixVersionId: null,
    startDate: null,
    storyPoints: null,
    flagged: false,
    triageState: null,
    labels: ["jira"],
    componentIds: [],
    order: source.number,
    version: 0,
    createdAt: day(source, 0),
    updatedAt: day(source, 6),
  });
  data.issueCounters[target.id] = Math.max(data.issueCounters[target.id] ?? 0, source.number);
  if (job.options.comments) {
    source.comments.forEach((comment, index) => {
      const author = personOf(job, comment.author);
      data.comments.push({
        id: nextId(),
        issueId: id,
        authorId: author.id,
        ...(author.name ? { importedAuthorName: author.name } : {}),
        body: comment.body,
        createdAt: day(source, index + 1),
      });
    });
  }
  if (source.worklog && job.options.worklogs) {
    const author = personOf(job, source.worklog.author);
    data.worklogs.push({
      id: nextId(),
      issueId: id,
      authorId: author.id,
      ...(author.name ? { importedAuthorName: author.name } : {}),
      hours: source.worklog.hours,
      comment: "",
      workedOn: day(source, 2).slice(0, 10),
      at: day(source, 2),
    });
  }
  if (!imageFailed) attachImage(data, job, source, id);
  return id;
}

/** 그림 첨부를 붙이고 본문의 `[이미지: …]` 자리를 그림으로 바꾼다 — 첫 실행에서 실패한 첨부를 다시 받을 때도 쓴다 */
export function attachImage(data: JiraData, job: MockJob, source: SourceIssue, issueId: string): void {
  if (!source.image || !job.options.attachments) return;
  const used = data.attachments.map((a) => Number(a.id)).filter((n) => n >= IMPORTED_PNG_ID_BASE);
  const id = String(Math.max(IMPORTED_PNG_ID_BASE - 1, ...used) + 1);
  const uploader = personOf(job, source.reporter);
  data.attachments.push({
    id,
    issueId,
    filename: IMAGE_NAME,
    contentType: "image/png",
    sizeBytes: importedPng(id)?.size ?? 0,
    uploadedBy: uploader.id,
    ...(uploader.name ? { importedUploaderName: uploader.name } : {}),
    createdAt: day(source, 1),
  });
  const issue = data.issues.find((i) => i.id === issueId);
  if (!issue) return;
  issue.description = issue.description.replace(
    IMAGE_MISSING,
    `<p><img src="/api/alm/attachments/${id}/inline" alt="${IMAGE_NAME}"></p>`,
  );
}

/** 1번이 2번을 막는 링크 하나 — 링크 종류를 "옮기지 않음"으로 두면 만들지 않는다 */
export function linkIssues(data: JiraData, job: MockJob): void {
  const type = decided(job, "LINK_TYPE", "10000");
  const sourceId = job.results[1]?.issueId;
  const targetId = job.results[2]?.issueId;
  if (!type || type === JIRA_VALUE_SKIP || !sourceId || !targetId) return;
  if (data.links.some((l) => l.sourceId === sourceId && l.targetId === targetId)) return;
  data.links.push({ id: nextId(), sourceId, targetId, type });
}
