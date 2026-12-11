// 플랫폼 설치 옵션 REST — `GET /api/platform/features`(게이트웨이 소유)
import { normalizeInstalledProducts, NO_PRODUCTS, type InstalledProducts } from "../model/platform";
import { sharedApiFetch } from "./http";

let cached: Promise<InstalledProducts> | null = null;

/**
 * 설치된 제품 — 세션 1회만 묻는다(설치 옵션은 배포 중에 바뀌지 않는다). **실패를 던지지 않는다** —
 * 못 읽으면 "모르면 없다"(전부 꺼짐)로 접혀, 상대 제품 진입점을 만들지 않는다.
 */
export function getInstalledProducts(): Promise<InstalledProducts> {
  if (!cached) {
    cached = sharedApiFetch("/api/platform/features")
      .then(async (res) => (res.ok ? normalizeInstalledProducts(await res.json()) : { ...NO_PRODUCTS }))
      .catch(() => ({ ...NO_PRODUCTS }));
  }
  return cached;
}
