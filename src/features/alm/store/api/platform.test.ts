import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

async function load(response: Response | Error) {
  const fetchMock = vi.fn(() => (response instanceof Error ? Promise.reject(response) : Promise.resolve(response)));
  vi.stubGlobal("fetch", fetchMock);
  const { getInstalledProducts } = await import("./platform");
  return { getInstalledProducts, fetchMock };
}

describe("getInstalledProducts (REST)", () => {
  it("products의 true만 켜짐으로 읽는다", async () => {
    const { getInstalledProducts } = await load(
      new Response(JSON.stringify({ products: { wiki: true, alm: true, board: "yes", agent: 1 } }), { status: 200 }),
    );
    expect(await getInstalledProducts()).toEqual({ wiki: true, alm: true, board: false, agent: false });
  });

  it("products가 없는 구버전 게이트웨이·오류 응답은 전부 꺼짐", async () => {
    const { getInstalledProducts } = await load(new Response("{}", { status: 404 }));
    expect(await getInstalledProducts()).toEqual({ wiki: false, alm: false, board: false, agent: false });
  });

  it("네트워크 실패도 던지지 않고 전부 꺼짐, 세션 1회만 묻는다", async () => {
    const { getInstalledProducts, fetchMock } = await load(new Error("offline"));
    expect(await getInstalledProducts()).toEqual({ wiki: false, alm: false, board: false, agent: false });
    await getInstalledProducts();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
