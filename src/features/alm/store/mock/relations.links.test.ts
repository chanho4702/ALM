import { beforeEach, expect, it } from "vitest";
import { __resetForTest, listProjectLinks } from "../jiraStore";
import { PROJECT_LINK_LIMIT } from "../issueSearch";
import { load } from "./db";

beforeEach(() => {
  localStorage.clear();
  __resetForTest();
});

it("목업도 서버처럼 프로젝트 링크를 id 순 10,000건까지만 주고 전체 건수를 알린다", async () => {
  const data = load();
  const [a, b] = data.issues.filter((issue) => issue.projectId === "p1");
  data.links = Array.from({ length: PROJECT_LINK_LIMIT + 3 }, (_, n) => ({
    id: String(PROJECT_LINK_LIMIT + 3 - n), sourceId: a.id, targetId: b.id, type: "blocks",
  }));
  const window = await listProjectLinks("p1");
  expect(window.total).toBe(PROJECT_LINK_LIMIT + 3);
  expect(window.items).toHaveLength(PROJECT_LINK_LIMIT);
  expect([window.items[0].id, window.items.at(-1)!.id]).toEqual(["1", String(PROJECT_LINK_LIMIT)]);
});

it("한쪽이라도 보관된 이슈의 링크는 빠진다", async () => {
  const data = load();
  const before = await listProjectLinks("p1");
  const gone = before.items[0].targetId;
  data.archivedIssues.push(...data.issues.filter((issue) => issue.id === gone));
  data.issues = data.issues.filter((issue) => issue.id !== gone);
  const after = await listProjectLinks("p1");
  expect(after.total).toBeLessThan(before.total);
  expect(after.items.some((link) => link.sourceId === gone || link.targetId === gone)).toBe(false);
});
