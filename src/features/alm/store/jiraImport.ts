/**
 * Jira 이관 파사드 — `jiraStore.loadJiraImportApi`(빌드 시점에 목업/REST 하나로 풀린다)를 처음 부를 때 내려받는다.
 * 전역 관리자만, 그것도 이관할 때만 쓰는 호출 스무 개라 첫 화면 묶음에 넣지 않는다.
 */
import { loadJiraImportApi } from "./jiraStore";
import type { JiraImportApi } from "./model/jiraImport";

type AnyCall = (...args: unknown[]) => Promise<unknown>;

function lazyCall<K extends keyof JiraImportApi>(name: K): JiraImportApi[K] {
  const call: AnyCall = async (...args) => {
    const api = await loadJiraImportApi();
    return (api[name] as AnyCall)(...args);
  };
  return call as JiraImportApi[K];
}

export const jiraImport: JiraImportApi = {
  probe: lazyCall("probe"),
  listJobs: lazyCall("listJobs"),
  getJob: lazyCall("getJob"),
  createJob: lazyCall("createJob"),
  deleteJob: lazyCall("deleteJob"),
  analyze: lazyCall("analyze"),
  setTarget: lazyCall("setTarget"),
  setCredentials: lazyCall("setCredentials"),
  setOptions: lazyCall("setOptions"),
  getValues: lazyCall("getValues"),
  saveValues: lazyCall("saveValues"),
  getPreflight: lazyCall("getPreflight"),
  run: lazyCall("run"),
  pause: lazyCall("pause"),
  resume: lazyCall("resume"),
  cancel: lazyCall("cancel"),
  getReport: lazyCall("getReport"),
  listIssues: lazyCall("listIssues"),
  listLog: lazyCall("listLog"),
  downloadReport: lazyCall("downloadReport"),
};
