import { describe, expect, it } from "vitest";
import { seoulDate } from "./seoulDate";

describe("seoulDate — Asia/Seoul 달력 날짜", () => {
  it("UTC 전날 23:30은 서울로 다음 날이다(오전 8시 30분)", () => {
    expect(seoulDate(Date.parse("2026-12-11T23:30:00Z"))).toBe("2026-12-12");
  });

  it("서울 자정 직전까지는 같은 날이다", () => {
    expect(seoulDate(Date.parse("2026-12-12T14:59:59Z"))).toBe("2026-12-12");
    expect(seoulDate(Date.parse("2026-12-12T15:00:00Z"))).toBe("2026-12-13");
  });

  it("plusDays는 서울 달력 기준으로 더한다", () => {
    expect(seoulDate(Date.parse("2026-12-11T23:30:00Z"), 7)).toBe("2026-12-19");
  });
});
