import { describe, expect, it } from "vitest";
import { isWorkMatePath, pickWorkMateProjectId, switcherProducts } from "./AppShell";

const ALL = { wiki: true, alm: true, board: true, agent: true };
const ONLY_ALM = { wiki: false, alm: true, board: false, agent: false };

describe("제품 전환 목록(Work 리디자인 §5.1, D4)", () => {
  it("설치된 위키만 WorkPage로 넣고, WorkTrack·WorkMate는 항상 있다", () => {
    expect(switcherProducts(ALL, "p1").map((p) => p.name)).toEqual(["WorkPage", "WorkTrack", "WorkMate"]);
    expect(switcherProducts(ONLY_ALM, "p1").map((p) => p.name)).toEqual(["WorkTrack", "WorkMate"]);
  });

  it("WorkMate는 마지막 프로젝트의 AI 사무실, 프로젝트가 없으면 프로젝트 목록으로 간다", () => {
    expect(switcherProducts(ONLY_ALM, "p9").find((p) => p.id === "workmate")?.href).toBe("/alm/projects/p9/ai-office");
    expect(switcherProducts(ONLY_ALM, undefined).find((p) => p.id === "workmate")?.href).toBe("/alm/projects");
  });

  it("AI 사무실·AI 팀 설정만 WorkMate 화면이다", () => {
    expect(isWorkMatePath("/projects/p1/ai-office")).toBe(true);
    expect(isWorkMatePath("/projects/p1/ai-office/runs")).toBe(true);
    expect(isWorkMatePath("/projects/p1/settings/ai-team")).toBe(true);
    expect(isWorkMatePath("/projects/p1/board")).toBe(false);
    expect(isWorkMatePath("/projects/p1/ai-officer")).toBe(false);
    expect(isWorkMatePath("/home")).toBe(false);
  });

  it("WorkMate 진입 프로젝트는 현재 접근 가능한 목록과 대조한다 — 지워진 후보는 건너뛴다", () => {
    const projects = [{ id: "p1" }, { id: "p2" }];
    expect(pickWorkMateProjectId(projects, ["p2", "p1"])).toBe("p2");
    expect(pickWorkMateProjectId(projects, ["gone", "p2"])).toBe("p2");
    expect(pickWorkMateProjectId(projects, [undefined, "gone"])).toBe("p1");
    expect(pickWorkMateProjectId([], ["gone"])).toBeUndefined();
  });
});
