// 플랫폼 설치 옵션 — 게이트웨이가 소유하는 `GET /api/platform/features`의 `products`(설계 2026-11-08 §4.2).
// 상단바 제품 전환(Work 리디자인 §5.1)이 설치된 제품만 보이게 하는 데 쓴다(제품 단독 판매 전제).

/** 설치된 제품 — `true`만 켜짐이다. 모르면(구버전 게이트웨이·실패) 전부 꺼짐 */
export interface InstalledProducts {
  wiki: boolean;
  alm: boolean;
  board: boolean;
  agent: boolean;
}

export const NO_PRODUCTS: InstalledProducts = Object.freeze({ wiki: false, alm: false, board: false, agent: false });

/** 서버 응답을 좁힌다 — 없음·문자열·숫자는 전부 꺼짐(wiki-front `normalizeProducts`와 같은 규칙) */
export function normalizeInstalledProducts(raw: unknown): InstalledProducts {
  const products = (raw as { products?: unknown } | null | undefined)?.products;
  if (!products || typeof products !== "object") return { ...NO_PRODUCTS };
  const p = products as Record<string, unknown>;
  return { wiki: p.wiki === true, alm: p.alm === true, board: p.board === true, agent: p.agent === true };
}
