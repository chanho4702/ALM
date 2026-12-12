import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { ToastProvider } from "@chanho/react";
import { App } from "../../../app/App";
import * as orgProfile from "../components/OrgAccountGate";
import { jiraImport } from "../store/jiraImport";
import { __resetForTest, createProject, getIssueByKey, listAttachments, listComments, listProjects } from "../store/jiraStore";
import { ApiError } from "../store/mapping";
import { __setJiraImportMockSpeed } from "../store/mock/jiraImport";
import type { JiraImportJob } from "../store/model/jiraImport";
import "./JiraImportPage";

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

beforeEach(() => {
  localStorage.clear();
  __resetForTest();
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
    const people = await screen.findByRole("list", { name: "구성원" });
    const person = (await within(people).findAllByRole("button"))[0];
    const personName = person.textContent!.trim();
    await user.click(person);
    expect(await screen.findByRole("button", { name: /^박준영의 짝: (?!원래)/ })).toBeInTheDocument();
    expect(personName).not.toBe("");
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
