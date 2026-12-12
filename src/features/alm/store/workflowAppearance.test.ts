import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { pruneWorkflowRefs } from "../components/workflowRules";
import * as client from "./apiClient";
import * as api from "./jiraApi";
import {
  __resetForTest,
  listSchemes,
  resolveSettings,
  setProjectCustom,
  updateProjectCustomSettings,
  updateScheme,
} from "./jiraStore";
import type { TransitionAppearance, WorkflowTransition } from "./types";

const look: TransitionAppearance = { type: "hold", color: "danger", line: "dotted", tags: ["QA", "승인"] };
const transitions: WorkflowTransition[] = [
  { id: "t1", name: "시작", from: ["todo"], to: "inprogress", appearance: look },
  { id: "t2", name: "끝", from: ["inprogress"], to: "done" },
];

beforeEach(() => {
  localStorage.clear();
  __resetForTest();
});
afterEach(() => vi.restoreAllMocks());

describe("전환 모습(appearance) — 전환을 다시 만드는 길마다 남는다", () => {
  it("깨진 참조를 덜어 내도 남고, 프로젝트 커스텀·타입별 워크플로로 저장해 다시 읽어도 같다", async () => {
    await setProjectCustom("p1", true);
    const { body } = await resolveSettings("p1");
    const draft = pruneWorkflowRefs({
      ...body,
      transitions: [{ ...transitions[0], from: ["todo", "사라진 상태"] }, transitions[1]],
      workflowsByType: {
        bug: { statuses: body.statuses.map((s) => s.id), transitions: transitions.map((t) => ({ ...t, id: `${t.id}-bug` })) },
      },
    });
    await updateProjectCustomSettings("p1", draft);
    __resetForTest(); // 메모리가 아니라 저장된 값에서 읽는다
    const saved = (await resolveSettings("p1")).body;
    expect(saved.transitions?.[0]).toMatchObject({ from: ["todo"], appearance: look });
    expect(saved.transitions?.[1].appearance ?? null).toBeNull();
    expect(saved.workflowsByType?.bug.transitions?.[0].appearance).toEqual(look);
  });

  it("스킴으로 저장한 뒤 읽은 값을 고쳐도 저장된 태그가 함께 바뀌지 않는다", async () => {
    const [scheme] = await listSchemes();
    await updateScheme(scheme.id, { body: { ...scheme.body, transitions } });
    const first = (await listSchemes())[0].body.transitions![0];
    first.appearance!.tags!.push("몰래");
    expect((await listSchemes())[0].body.transitions![0].appearance).toEqual(look);
  });

  it("서버와 같은 규칙으로 거른다", async () => {
    const [scheme] = await listSchemes();
    const save = (appearance: unknown) =>
      updateScheme(scheme.id, {
        body: { ...scheme.body, transitions: [{ ...transitions[0], appearance: appearance as TransitionAppearance }] },
      });
    await expect(save({ type: "jump" })).rejects.toThrow("없는 전환 종류입니다");
    await expect(save({ tags: ["a", "b", "c", "d"] })).rejects.toThrow("전환 태그는 3개까지 붙일 수 있습니다");
    await expect(save({ tags: ["QA", " QA "] })).rejects.toThrow("같은 전환 태그를 두 번 붙일 수 없습니다");
    await expect(save({ tags: ["가".repeat(21)] })).rejects.toThrow("전환 태그는 20자 이하여야 합니다");
  });

  it("REST는 본문을 그대로 보내고, 서버가 준 null·빈 태그도 그대로 돌려준다", async () => {
    const { body } = await resolveSettings("p1");
    const fromServer = { type: null, color: "info", line: null, tags: [] };
    const spy = vi.spyOn(client, "sharedApiFetch").mockImplementation(() =>
      Promise.resolve(
        new Response(
          JSON.stringify({
            id: "1",
            name: "기본",
            isDefault: true,
            body: { ...body, transitions: [{ ...transitions[0], appearance: fromServer }] },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      ),
    );
    const saved = await api.updateScheme("1", { body: { ...body, transitions } });
    const sent = JSON.parse(spy.mock.calls[0][1]!.body as string) as { body: { transitions: WorkflowTransition[] } };
    expect(sent.body.transitions[0].appearance).toEqual(look);
    expect(saved.body.transitions![0].appearance).toEqual(fromServer);
  });
});
