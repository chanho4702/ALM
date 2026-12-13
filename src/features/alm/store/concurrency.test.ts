import { describe, expect, it } from "vitest";
import { createGate } from "./concurrency";

describe("createGate", () => {
  it("여러 묶음이 나눠 써도 통틀어 상한까지만 함께 돌고, 실패한 일은 자리를 내준다", async () => {
    const gate = createGate(2);
    let running = 0;
    let peak = 0;
    const job = (n: number) =>
      gate(async () => {
        peak = Math.max(peak, ++running);
        await new Promise((resolve) => setTimeout(resolve, 1));
        running -= 1;
        if (n === 1) throw new Error("실패");
        return n;
      });
    const results = await Promise.allSettled(Array.from({ length: 7 }, (_, n) => job(n)));
    expect(peak).toBe(2);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(6);
    expect(results[1].status).toBe("rejected");
  });
});
