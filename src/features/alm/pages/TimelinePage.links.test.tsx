import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { ToastProvider } from "@chanho/react";
import * as store from "../store/jiraStore";
import { __resetForTest, getIssueByKey } from "../store/jiraStore";

// 차트 라이브러리는 jsdom에서 못 그린다 — 넘겨받은 의존선 수만 글로 보이는 대역을 쓴다
vi.mock("@svar-ui/react-gantt", () => ({
  Willow: ({ children }: { children: React.ReactNode }) => children,
  Gantt: ({ links }: { links: unknown[] }) => <p>{`의존선 ${links.length}개`}</p>,
}));
vi.mock("@svar-ui/react-gantt/all.css", () => ({}));
vi.mock("../components/useIssueModal", () => ({
  useIssueModal: (reload: () => void) => ({ openIssue: () => {}, issueModal: <button onClick={reload}>상세에서 바꿈</button> }),
}));
import { TimelinePage } from "./TimelinePage";

beforeEach(() => {
  localStorage.clear();
  __resetForTest();
  vi.stubGlobal("SVGGraphicsElement", class { getBBox() {} });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("다시 읽을 때 링크만 실패하면 옛 선을 남기지 않고 그리지 않았다고 알린다", async () => {
  const [a, b] = [(await getIssueByKey("ALM-1"))!, (await getIssueByKey("ALM-2"))!];
  const spy = vi.spyOn(store, "listProjectLinks").mockResolvedValue({
    items: [{ id: "1", sourceId: a.id, targetId: b.id, type: "blocks" }], total: 1,
  });
  const router = createMemoryRouter([{ path: "/projects/:projectId/timeline", element: <TimelinePage /> }], {
    initialEntries: ["/projects/p1/timeline"],
  });
  render(<ToastProvider><RouterProvider router={router} /></ToastProvider>);
  expect(await screen.findByText("의존선 1개")).toBeInTheDocument();
  spy.mockRejectedValue(new Error("503"));
  screen.getByRole("button", { name: "상세에서 바꿈" }).click();
  await waitFor(() => expect(screen.getByText("의존선 0개")).toBeInTheDocument());
  expect(screen.getByText(/차단 관계를 불러오지 못해 선을 그리지 않았습니다/)).toBeInTheDocument();
});
