import { describe, expect, it, vi } from "vitest";
import type { Issue } from "./types";
import { collectIssueWindow } from "./issueSearch";

const row = (n: number) => ({ id: `i${n}`, key: `ALM-${n}` }) as Issue;
const source = (count: number) => {
  const rows = Array.from({ length: count }, (_, n) => row(n + 1));
  return vi.fn(async (page: number, size: number) => ({
    items: rows.slice(page * size, page * size + size),
    total: rows.length,
  }));
};

describe("collectIssueWindow — 상한까지 모으기", () => {
  it("5만 건이어도 상한까지만 읽고 잘렸다고 알린다", async () => {
    const readPage = source(50_000);
    const window = await collectIssueWindow(readPage, 1000);
    expect(readPage).toHaveBeenCalledTimes(5);
    expect(window.items).toHaveLength(1000);
    expect(window).toMatchObject({ total: 50_000, truncated: true });
    expect(window.items.at(-1)!.key).toBe("ALM-1000");
  });

  it("상한 안이면 순서대로 전부 주고 잘리지 않았다고 한다", async () => {
    const readPage = source(450);
    const window = await collectIssueWindow(readPage, 1000);
    expect(readPage).toHaveBeenCalledTimes(3);
    expect(window).toMatchObject({ total: 450, truncated: false });
    expect(window.items.map((i) => i.id)).toEqual(Array.from({ length: 450 }, (_, n) => `i${n + 1}`));
  });

  it("첫 쪽 뒤는 동시에 읽되 다섯 개를 넘지 않는다", async () => {
    let active = 0;
    let peak = 0;
    const inner = source(5000);
    await collectIssueWindow(async (page, size) => {
      active += 1;
      peak = Math.max(peak, active);
      await new Promise((resolve) => setTimeout(resolve, 1));
      active -= 1;
      return inner(page, size);
    }, 5000);
    expect(peak).toBeGreaterThan(1);
    expect(peak).toBeLessThanOrEqual(5);
  });

  it("한 쪽이라도 실패하면 일부만 돌려주지 않고 던진다", async () => {
    const inner = source(600);
    await expect(
      collectIssueWindow((page, size) => (page === 2 ? Promise.reject(new Error("503")) : inner(page, size)), 1000),
    ).rejects.toThrow("503");
  });

  it("읽는 사이 밀려 두 쪽에 걸친 이슈는 한 번만 넣고, 빠진 만큼 잘림으로 본다", async () => {
    const window = await collectIssueWindow(async (page, size) => {
      const from = page === 0 ? 1 : size; // 둘째 쪽이 한 건 밀려 왔다
      return { items: Array.from({ length: page === 0 ? size : 50 }, (_, n) => row(from + n)), total: 250 };
    }, 1000);
    expect(new Set(window.items.map((i) => i.id)).size).toBe(window.items.length);
    expect(window.items).toHaveLength(249);
    expect(window.truncated).toBe(true);
  });
});
