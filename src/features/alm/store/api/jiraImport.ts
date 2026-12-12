// migration-service REST 어댑터 — Jira 이관(`/api/migration/jira`). 이관 화면을 열 때만 내려받는다(store/jiraImport.ts).
import { ApiError, extractApiError, toBackendId } from "../mapping";
import type {
  JiraImportApi,
  JiraImportIssue,
  JiraImportIssuePage,
  JiraImportJob,
  JiraImportLogItem,
  JiraImportLogPage,
  JiraImportPreflight,
  JiraImportReport,
  JiraImportTarget,
  JiraImportValue,
  JiraImportValues,
  JiraProbe,
} from "../model/jiraImport";
import { json, jsonBody, postJson, searchParams, sharedApiFetch } from "./http";

const BASE = "/api/migration/jira";

type JobDto = Omit<JiraImportJob, "id" | "target" | "logCounts"> & {
  id: number;
  target: (Omit<JiraImportTarget, "projectId"> & { projectId: number }) | null;
  logCounts: JiraImportJob["logCounts"] | null;
};
type IssueDto = Omit<JiraImportIssue, "targetIssueId"> & { targetIssueId: number | null };
type LogDto = Omit<JiraImportLogItem, "id"> & { id: number };

export function mapJiraJob({ id, target, logCounts, ...rest }: JobDto): JiraImportJob {
  return {
    ...rest,
    id: String(id),
    target: target ? { ...target, projectId: String(target.projectId) } : null,
    logCounts: logCounts ?? {},
  };
}

/** 사람 짝은 서버 long id를 글자로 준다 — 빈 값만 다듬는다 */
const mapValues = (dto: JiraImportValues): JiraImportValues => ({
  items: dto.items.map((item): JiraImportValue => ({ ...item, target: item.target ?? null })),
  options: dto.options ?? {},
  undecided: dto.undecided,
});

const jobPath = (id: string, tail = "") => `${BASE}/jobs/${toBackendId(id)}${tail}`;
const get = async <T>(path: string) => json<T>(await sharedApiFetch(path));
const jobCall = async (path: string, init: RequestInit) => mapJiraJob(await json<JobDto>(await sharedApiFetch(path, init)));
const post = (id: string, tail: string) => jobCall(jobPath(id, tail), { method: "POST" });

const api: JiraImportApi = {
  probe: async (source, projectKey) =>
    json<JiraProbe>(await sharedApiFetch(`${BASE}/probe`, postJson({ source, projectKey }))).then((dto) => ({
      ...dto,
      projects: dto.projects ?? [],
    })),
  listJobs: async () => (await get<JobDto[]>(`${BASE}/jobs`)).map(mapJiraJob),
  getJob: async (id) => mapJiraJob(await get<JobDto>(jobPath(id))),
  createJob: (input) => jobCall(`${BASE}/jobs`, postJson({ ...input, targetProjectId: null })),
  deleteJob: async (id) => {
    await json(await sharedApiFetch(jobPath(id), { method: "DELETE" }));
  },
  analyze: (id) => post(id, "/analyze"),
  setTarget: (id, projectId) => jobCall(jobPath(id, "/target"), jsonBody({ projectId: toBackendId(projectId) })),
  setCredentials: (id, email, token) => jobCall(jobPath(id, "/credentials"), jsonBody({ email, token })),
  setOptions: (id, options) => jobCall(jobPath(id, "/options"), jsonBody(options)),
  getValues: async (id) => mapValues(await get<JiraImportValues>(jobPath(id, "/values"))),
  saveValues: async (id, items) =>
    mapValues(await json<JiraImportValues>(await sharedApiFetch(jobPath(id, "/values"), jsonBody({ items })))),
  getPreflight: (id) => get<JiraImportPreflight>(jobPath(id, "/preflight")),
  run: (id, mode, skipConflicts) => jobCall(jobPath(id, "/run"), postJson({ mode, skipConflicts })),
  pause: (id) => post(id, "/pause"),
  resume: (id) => post(id, "/resume"),
  cancel: (id) => post(id, "/cancel"),
  getReport: async (id) => {
    const dto = await get<Omit<JiraImportReport, "job"> & { job: JobDto }>(jobPath(id, "/report"));
    return { ...dto, job: mapJiraJob(dto.job) };
  },
  listIssues: async (id, { status, page, size }) => {
    const query = searchParams({ status: status ?? undefined, page: String(page), size: String(size) });
    const dto = await get<Omit<JiraImportIssuePage, "items"> & { items: IssueDto[] }>(jobPath(id, `/issues?${query}`));
    return {
      ...dto,
      items: dto.items.map((item) => ({
        ...item,
        targetIssueId: item.targetIssueId === null ? null : String(item.targetIssueId),
      })),
    };
  },
  listLog: async (id, { severity, afterId, size }) => {
    const query = searchParams({ severity: severity ?? undefined, afterId: afterId ?? "0", size: String(size) });
    const dto = await get<{ items: LogDto[]; nextAfterId: number | null }>(jobPath(id, `/log?${query}`));
    const page: JiraImportLogPage = {
      items: dto.items.map((item) => ({ ...item, id: String(item.id) })),
      nextAfterId: dto.nextAfterId === null ? null : String(dto.nextAfterId),
    };
    return page;
  },
  downloadReport: async (id) => {
    const response = await sharedApiFetch(jobPath(id, "/report.csv"));
    if (!response.ok) {
      throw new ApiError(response.status, extractApiError(response.status, await response.json().catch(() => null)));
    }
    return response.blob();
  },
};

export default api;
