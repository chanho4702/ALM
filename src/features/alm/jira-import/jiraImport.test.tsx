import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { ToastProvider } from "@chanho/react";
import { App } from "../../../app/App";
import * as jiraStore from "../store/jiraStore";
import * as orgProfile from "../components/OrgAccountGate";
import { jiraImport } from "../store/jiraImport";
import { __resetForTest, createProject, getIssueByKey, listAttachments, listComments, listProjects } from "../store/jiraStore";
import { ApiError } from "../store/mapping";
import { load, persist } from "../store/mock/db";
import { __setJiraImportMockSpeed } from "../store/mock/jiraImport";
import type { JiraImportJob } from "../store/model/jiraImport";
import "./JiraImportPage";
import { __resetMatchSavesForTest } from "./matchSaves";

const BASE = "/settings/jira-import";
const TOKEN = "secret-token-123";
const SOURCE = { kind: "CLOUD" as const, baseUrl: "https://old.atlassian.net", email: "me@corp.example", token: TOKEN };
const OPTIONS = { comments: true, attachments: true, worklogs: true, watchers: true, securedIssues: false };

function open(path: string) {
  return render(
    <ToastProvider>
      <MemoryRouter initialEntries={[path]}>
        <App />
      </MemoryRouter>
    </ToastProvider>,
  );
}

const newJob = () => jiraImport.createJob({ name: null, source: SOURCE, projectKey: "DEMO", options: OPTIONS });

/** 점검이 끝나고 대상까지 고른 작업 */
async function jobWithTarget(projectKey: string): Promise<JiraImportJob> {
  const job = await newJob();
  await jiraImport.getJob(job.id);
  const existing = (await listProjects()).find((p) => p.key === projectKey);
  const project = existing ?? (await createProject({ key: projectKey, name: "옮길 곳", templateId: "blank" }));
  return jiraImport.setTarget(job.id, project.id);
}

async function decideAll(id: string) {
  const values = await jiraImport.getValues(id);
  await jiraImport.saveValues(
    id,
    values.items
      .filter((i) => i.kind !== "USER" && i.target === null)
      .map((i) => ({ kind: i.kind, sourceId: i.sourceId, target: i.suggestion?.target ?? "-" })),
  );
}

/** 밖에서 끝내는 약속 — 느린 서버 흉내 */
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((ok, no) => {
    resolve = ok;
    reject = no;
  });
  return { promise, resolve, reject };
}

const start = () => screen.queryByRole("button", { name: "가져오기 시작" });

/** 짝짓기에서 박준영을 첫 번째로 찾은 구성원과 짝짓는다 */
async function pickPerson(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByRole("button", { name: /^박준영의 짝/ }));
  await user.type(await screen.findByLabelText("구성원 찾기"), "이");
  const people = await screen.findByRole("list", { name: "구성원" });
  await user.click((await within(people).findAllByRole("button"))[0]);
}

beforeEach(() => {
  localStorage.clear();
  __resetForTest();
  __resetMatchSavesForTest();
  __setJiraImportMockSpeed({ analyzeMs: 0, runMs: 0 });
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("Jira에서 가져오기", () => {
  it("원본부터 결과까지 여섯 단계를 끝까지 간다", async () => {
    const user = userEvent.setup();
    open(BASE);
    await user.click(await screen.findByRole("button", { name: "새로 가져오기" }));

    // 1 원본
    const token = await screen.findByLabelText("API 토큰");
    expect(token).toHaveAttribute("type", "password");
    await user.type(screen.getByLabelText("Jira 주소"), SOURCE.baseUrl);
    await user.type(screen.getByLabelText("이메일"), SOURCE.email);
    await user.type(token, TOKEN);
    await user.click(screen.getByRole("button", { name: "연결 확인" }));
    await user.click(await screen.findByRole("combobox", { name: "원본 프로젝트" }));
    await user.click(await screen.findByRole("option", { name: /DEMO/ }));
    expect(await screen.findByText("이슈 약 10개가 보입니다.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "만들고 점검 시작" }));

    // 2 점검 → 3 대상
    await user.click(await screen.findByRole("button", { name: "다음: 대상 고르기" }, { timeout: 5000 }));
    expect(await screen.findByLabelText("프로젝트 키")).toHaveValue("DEMO");
    expect(screen.getByText("같은 키를 권하는 이유")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "만들고 다음: 짝짓기" }));

    // 4 짝짓기
    expect(await screen.findByText(/사람은 처음 가져오기 전에 짝지어 주세요/)).toBeInTheDocument();
    const next = screen.getByRole("button", { name: "다음: 실행 확인" });
    expect(next).toBeDisabled();
    await user.click(screen.getByRole("button", { name: /추천대로 모두 적용/ }));
    const tested = screen.getByRole("combobox", { name: "Tested by의 짝" });
    await waitFor(() => expect(tested).toBeEnabled());
    await user.click(tested);
    await user.click(await screen.findByRole("option", { name: "옮기지 않음" }));
    expect(await screen.findByText(/모든 값을 짝지었습니다/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "박준영의 짝: 원래 이름으로 둠" }));
    // 이름을 적기 전에는 구성원 전체를 부르지 않는다
    const listUsers = vi.spyOn(jiraStore, "listUsers");
    expect(await screen.findByText("이름이나 이메일을 적으면 찾습니다.")).toBeInTheDocument();
    await user.type(screen.getByLabelText("구성원 찾기"), "이");
    const people = await screen.findByRole("list", { name: "구성원" });
    const person = (await within(people).findAllByRole("button"))[0];
    const personName = person.textContent!.trim();
    await user.click(person);
    expect(await screen.findByRole("button", { name: /^박준영의 짝: (?!원래)/ })).toBeInTheDocument();
    expect(personName).not.toBe("");
    expect(listUsers.mock.calls.every(([query]) => query?.q?.trim())).toBe(true);
    await waitFor(() => expect(next).toBeEnabled());
    await user.click(next);

    // 5 실행
    expect(await screen.findByText(/예약 자동화가 있으면 먼저 꺼 두세요/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "가져오기 시작" }));

    // 6 결과 — 빠진 것까지 알린다
    expect(await screen.findByRole("table", { name: "원본과 맞춰 보기" }, { timeout: 8000 })).toBeInTheDocument();
    expect(screen.getByText(/옮겼지만 빠진 것이 있습니다/)).toBeInTheDocument();
    const results = await screen.findByRole("table", { name: "이슈별 결과" });
    expect(within(results).getAllByText("실패")).toHaveLength(1);
    expect(within(results).getAllByText("일부만 옮김")).toHaveLength(1);

    // 옮긴 이슈에는 댓글·첨부가 원래 이름으로 남는다
    const issue = (await getIssueByKey("DEMO-1"))!;
    const comments = await listComments(issue.id);
    expect(comments.length).toBeGreaterThan(0);
    expect(await listAttachments(issue.id)).not.toHaveLength(0);

    // 실패만 다시 — 끝나면 토큰이 지워졌으므로 다시 받는다
    await user.click(screen.getByRole("button", { name: "실패만 다시" }));
    expect(await screen.findByRole("radio", { name: /실패만 다시/ })).toBeChecked();
    expect(screen.getByRole("button", { name: "실패만 다시 가져오기" })).toBeDisabled();
    await user.type(await screen.findByLabelText("API 토큰"), TOKEN);
    await user.click(screen.getByRole("button", { name: "확인하고 저장" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "실패만 다시 가져오기" })).toBeEnabled());
    await user.click(screen.getByRole("button", { name: "실패만 다시 가져오기" }));
    await waitFor(async () => expect((await jiraImport.listJobs())[0].progress.failed).toBe(0), { timeout: 8000 });

    expect(JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage })).not.toContain(TOKEN);
  }, 60_000);

  it("scrollIntoView가 값을 돌려주는 브라우저에서도 단계를 오갈 수 있다", async () => {
    const user = userEvent.setup();
    // 최신 Chromium은 Promise를 돌려준다(타입은 void)
    const scroll = vi.spyOn(HTMLElement.prototype, "scrollIntoView").mockImplementation(() => Promise.resolve() as unknown as void);
    const job = await jobWithTarget("DEMO");
    open(`${BASE}/${job.id}`);
    await user.click(await screen.findByRole("button", { name: "원본" }));
    expect(await screen.findByText("https://old.atlassian.net")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "작업 목록" }));
    expect(await screen.findByRole("table", { name: "가져오기 작업" })).toBeInTheDocument();
    expect(scroll).toHaveBeenCalled();
  });

  it("거부된 토큰은 서버 문구를 그대로 보인다", async () => {
    const user = userEvent.setup();
    open(`${BASE}/new`);
    await user.type(await screen.findByLabelText("Jira 주소"), SOURCE.baseUrl);
    await user.type(screen.getByLabelText("이메일"), SOURCE.email);
    await user.type(screen.getByLabelText("API 토큰"), "wrong");
    await user.click(screen.getByRole("button", { name: "연결 확인" }));
    expect(await screen.findByText(/원본 Jira가 로그인 정보를 거부했습니다/)).toBeInTheDocument();
    expect(screen.queryByRole("combobox", { name: "원본 프로젝트" })).not.toBeInTheDocument();
  });

  it("번호가 겹치면 막고, 빼고 가져오기를 고르면 시작할 수 있다", async () => {
    const user = userEvent.setup();
    const job = await jobWithTarget("ALM");
    await decideAll(job.id);
    open(`${BASE}/${job.id}?step=run`);
    const skip = await screen.findByRole("checkbox", { name: /겹치는 이슈 \d+개는 빼고 가져오기/ });
    const start = screen.getByRole("button", { name: "가져오기 시작" });
    expect(start).toBeDisabled();
    expect(within(screen.getByRole("list", { name: "겹치는 이슈", hidden: true })).getAllByRole("listitem", { hidden: true })[0]).toHaveTextContent(
      /DEMO-\d+ → ALM-\d+/,
    );
    const run = vi.spyOn(jiraImport, "run");
    await user.click(skip);
    expect(start).toBeEnabled();
    await user.click(start);
    expect(run).toHaveBeenCalledWith(job.id, null, true);
  });

  it("진행 중에는 새로 들어와도 실행 단계로 이어지고, 멈춤·이어서·취소가 된다", async () => {
    const user = userEvent.setup();
    const job = await jobWithTarget("DEMO");
    await decideAll(job.id);
    __setJiraImportMockSpeed({ runMs: 600_000 });
    await jiraImport.run(job.id, null, false);
    open(`${BASE}/${job.id}`);
    expect(await screen.findByText("이 화면을 닫아도 계속 가져옵니다.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "멈추기" }));
    await user.click(await screen.findByRole("button", { name: "이어서 하기" }));
    expect(await screen.findByRole("button", { name: "멈추기" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "작업 취소" }));
    await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "작업 취소" }));
    expect(await screen.findByText(/취소한 작업입니다/)).toBeInTheDocument();
    expect((await jiraImport.getJob(job.id)).hasToken).toBe(false);
  });

  it("그 사이 상태가 바뀌었다는 409를 받으면 알리고 작업을 다시 읽는다", async () => {
    const user = userEvent.setup();
    const job = await jobWithTarget("DEMO");
    await decideAll(job.id);
    open(`${BASE}/${job.id}?step=source`);
    await user.type(await screen.findByLabelText("API 토큰"), TOKEN);
    // 다른 창에서 먼저 시작했다
    __setJiraImportMockSpeed({ runMs: 600_000 });
    await jiraImport.run(job.id, null, false);
    vi.spyOn(jiraImport, "setCredentials").mockRejectedValue(
      new ApiError(409, "그 사이 작업 상태가 바뀌었습니다 — 화면을 새로 고치세요"),
    );
    await user.click(screen.getByRole("button", { name: "확인하고 저장" }));
    expect(await screen.findByText(/그 사이 작업 상태가 바뀌었습니다/)).toBeInTheDocument();
    expect(await screen.findByRole("button", { name: "멈추기" })).toBeInTheDocument();
  });

  it.each([
    ["ORG_REJECTED", "구성원 서비스가 이관 엔진의 요청을 거부했습니다", false],
    ["JIRA_AUTH", "원본 Jira가 로그인 정보를 거부했습니다", true],
  ])("%s로 멈추면 이유를 보이고, 원본 토큰은 원본 문제일 때만 다시 받는다", async (errorCode, errorMessage, asks) => {
    const job = await jobWithTarget("DEMO");
    vi.spyOn(jiraImport, "getJob").mockResolvedValue({ ...job, status: "PAUSED", runNo: 1, errorCode, errorMessage });
    open(`${BASE}/${job.id}?step=run`);
    expect(await screen.findByText(errorMessage)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "이어서 하기" })).toBeEnabled();
    expect(screen.queryAllByLabelText("API 토큰")).toHaveLength(asks ? 1 : 0);
  });

  it("짝 저장이 끝나기 전에는 어느 길로 가도 실행할 수 없고, 창을 닫으려 하면 알린다", async () => {
    const user = userEvent.setup();
    const job = await jobWithTarget("DEMO");
    await decideAll(job.id);
    const saved = deferred<void>();
    const real = jiraImport.saveValues;
    vi.spyOn(jiraImport, "saveValues").mockImplementation(async (...args) => {
      await saved.promise;
      return real(...args);
    });
    const leaving = () => {
      const event = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    };
    open(`${BASE}/${job.id}?step=match`);
    await pickPerson(user);
    expect(leaving()).toBe(true);
    await user.click(screen.getByRole("button", { name: "실행" }));
    expect(await screen.findByLabelText("짝짓기를 저장하는 중")).toBeInTheDocument();
    expect(start()).toBeNull();
    // 작업 목록에 나갔다 와도 같다
    await user.click(screen.getByRole("button", { name: "작업 목록" }));
    await user.click(within(await screen.findByRole("table", { name: "가져오기 작업" })).getByText(job.name));
    await user.click(await screen.findByRole("button", { name: "실행" }));
    expect(await screen.findByLabelText("짝짓기를 저장하는 중")).toBeInTheDocument();
    await act(async () => saved.resolve());
    await waitFor(() => expect(start()).toBeEnabled());
    expect(leaving()).toBe(false);
  });

  it("짝 저장이 실패하면 실행을 막고 알린다 — 다시 저장하거나 저장된 대로 두면 풀린다", async () => {
    const user = userEvent.setup();
    const job = await jobWithTarget("DEMO");
    await decideAll(job.id);
    const save = vi.spyOn(jiraImport, "saveValues").mockRejectedValueOnce(new ApiError(503, "이관 서비스가 응답하지 않습니다"));
    open(`${BASE}/${job.id}?step=match`);
    await pickPerson(user);
    expect(await screen.findByText(/짝 1개를 저장하지 못했습니다: 이관 서비스가 응답하지 않습니다/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "다음: 실행 확인" })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "실행" }));
    await waitFor(() => expect(start()).toBeDisabled());
    await user.click(screen.getByRole("button", { name: "다시 저장" }));
    await waitFor(() => expect(start()).toBeEnabled());
    expect(save).toHaveBeenCalledTimes(2);
    expect((await jiraImport.getValues(job.id)).items.find((i) => i.name === "박준영")?.target).not.toBeNull();

    save.mockRejectedValueOnce(new ApiError(400, "없는 구성원입니다: 9"));
    await user.click(screen.getByRole("button", { name: "짝짓기" }));
    await pickPerson(user);
    await user.click(await screen.findByRole("button", { name: "저장된 대로 두기" }));
    expect(screen.getByRole("button", { name: "다음: 실행 확인" })).toBeEnabled();
  });

  it("가져오는 중에는 추천 단추도 잠근다", async () => {
    const job = await jobWithTarget("DEMO");
    __setJiraImportMockSpeed({ runMs: 600_000 });
    const values = await jiraImport.getValues(job.id);
    expect(values.items.some((i) => i.target === null && i.suggestion)).toBe(true);
    vi.spyOn(jiraImport, "getJob").mockResolvedValue({ ...job, status: "RUNNING", runNo: 1 });
    open(`${BASE}/${job.id}?step=match`);
    for (const button of await screen.findAllByRole("button", { name: /^추천: / })) expect(button).toBeDisabled();
  });

  it("토큰을 바꾸는 동안 다른 변경을 보내지 않는다", async () => {
    const user = userEvent.setup();
    const job = await jobWithTarget("DEMO");
    const answer = deferred<JiraImportJob>();
    vi.spyOn(jiraImport, "setCredentials").mockReturnValue(answer.promise);
    open(`${BASE}/${job.id}?step=source`);
    await user.type(await screen.findByLabelText("API 토큰"), TOKEN);
    await user.click(screen.getByRole("button", { name: "확인하고 저장" }));
    expect(screen.getByRole("button", { name: "작업 취소" })).toBeDisabled();
    for (const box of screen.getAllByRole("checkbox")) expect(box).toBeDisabled();
    await act(async () => answer.reject(new ApiError(400, "원본 Jira가 로그인 정보를 거부했습니다")));
    expect(await screen.findByText("원본 Jira가 로그인 정보를 거부했습니다")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "작업 취소" })).toBeEnabled();
    expect(screen.getByLabelText("API 토큰")).toHaveValue(TOKEN);
  });

  it("기록 종류를 바꾸면 앞 목록과 더 보기를 비우고 새로 받는다", async () => {
    const user = userEvent.setup();
    const job = await jobWithTarget("DEMO");
    vi.spyOn(jiraImport, "getJob").mockResolvedValue({ ...job, status: "COMPLETED", runNo: 1 });
    const row = (id: string, message: string) => ({
      id, at: "2024-03-02T01:00:00.000Z", severity: "INFO" as const, code: "X", issueKey: null, ref: null, message, sourceUrl: null,
    });
    const errors = deferred<{ items: ReturnType<typeof row>[]; nextAfterId: string | null }>();
    vi.spyOn(jiraImport, "listLog").mockImplementation(async (_id, { severity }) =>
      severity === null ? { items: [row("1", "모든 기록의 줄")], nextAfterId: "1" } : errors.promise,
    );
    open(`${BASE}/${job.id}?step=result`);
    expect(await screen.findByText("모든 기록의 줄")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "더 보기" })).toBeInTheDocument();
    await user.click(screen.getByRole("combobox", { name: "기록 고르기" }));
    await user.click(await screen.findByRole("option", { name: /^오류/ }));
    expect(screen.queryByText("모든 기록의 줄")).toBeNull();
    expect(screen.queryByRole("button", { name: "더 보기" })).toBeNull();
    await act(async () => errors.resolve({ items: [row("9", "오류 줄")], nextAfterId: null }));
    expect(await screen.findByText("오류 줄")).toBeInTheDocument();
  });

  it("목업: 끝난 직후의 동작이 거절돼도 옮긴 이슈를 두 번 만들지 않는다", async () => {
    const job = await jobWithTarget("DEMO");
    await decideAll(job.id);
    await jiraImport.run(job.id, null, false);
    await expect(jiraImport.pause(job.id)).rejects.toThrow("실행 중인 작업만 멈출 수 있습니다");
    await jiraImport.getJob(job.id);
    const keys = load().issues.filter((i) => i.projectId === job.target!.projectId).map((i) => i.key);
    expect(keys.length).toBeGreaterThan(0);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("목업: 가져오는 중에 대상이 사라지면 그 작업만 멈추고 목록은 열린다 — 되살리면 이어진다", async () => {
    const job = await jobWithTarget("DEMO");
    await decideAll(job.id);
    await jiraImport.run(job.id, null, false);
    const data = load();
    const target = data.projects.find((p) => p.id === job.target!.projectId)!;
    data.projects = data.projects.filter((p) => p !== target);
    persist();
    expect((await jiraImport.listJobs())[0]).toMatchObject({ status: "PAUSED", errorCode: "ALM_TARGET_GONE" });
    load().projects.push(target);
    persist();
    await jiraImport.resume(job.id);
    expect((await jiraImport.getJob(job.id)).status).toMatch(/^COMPLETED/);
  });

  it("진행 중에만 다시 묻고, 화면을 떠나면 멈춘다", async () => {
    const job = await jobWithTarget("DEMO");
    await decideAll(job.id);
    __setJiraImportMockSpeed({ runMs: 600_000 });
    await jiraImport.run(job.id, null, false);
    const get = vi.spyOn(jiraImport, "getJob");
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const view = open(`${BASE}/${job.id}`);
    await screen.findByRole("button", { name: "멈추기" });
    const first = get.mock.calls.length;
    await act(() => vi.advanceTimersByTimeAsync(6_000));
    const polled = get.mock.calls.length;
    expect(polled).toBeGreaterThan(first);
    view.unmount();
    await vi.advanceTimersByTimeAsync(20_000);
    expect(get.mock.calls.length).toBe(polled);
  });

  it.each([
    [503, "이관 서비스에 일시적으로 연결할 수 없습니다. 잠시 후 다시 시도해 주세요.", true],
    [404, "요청한 주소를 찾을 수 없습니다", true],
    [403, "전역 관리자만 이관할 수 있습니다", false],
  ])("%i이면 이유를 보이고 깨지지 않는다", async (status, message, hint) => {
    const user = userEvent.setup();
    const list = vi.spyOn(jiraImport, "listJobs").mockRejectedValue(new ApiError(status, message));
    open(BASE);
    const problem = await screen.findByRole("alert");
    expect(problem).toHaveTextContent(message);
    if (hint) expect(problem).toHaveTextContent("CSV 파일로 할 수 있습니다");
    else expect(problem).not.toHaveTextContent("CSV");
    list.mockRestore();
    await user.click(within(problem).getByRole("button", { name: "다시 시도" }));
    expect(await screen.findByText("아직 가져온 프로젝트가 없습니다")).toBeInTheDocument();
  });

  it("전역 관리자에게만 화면과 들어가는 길이 있다", async () => {
    const spy = vi.spyOn(orgProfile, "useOrgProfile").mockReturnValue({ profile: null, isGlobalAdmin: false });
    const view = open(BASE);
    expect(await screen.findByText("전역 관리자만 쓸 수 있습니다")).toBeInTheDocument();
    view.unmount();
    const list = open("/projects");
    expect(await screen.findByRole("button", { name: "새 프로젝트" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Jira에서 가져오기" })).not.toBeInTheDocument();
    list.unmount();
    const settings = open("/projects/p1/settings/import");
    expect(await screen.findByLabelText("Jira CSV 파일")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Jira에서 가져오기" })).not.toBeInTheDocument();
    settings.unmount();
    spy.mockRestore();

    open("/projects/p1/settings/import");
    await userEvent.click(await screen.findByRole("button", { name: "Jira에서 가져오기" }));
    expect(await screen.findByText("아직 가져온 프로젝트가 없습니다")).toBeInTheDocument();
  });
});
