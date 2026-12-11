// 플랫폼 설치 옵션 목업 — 목업/dev는 "모든 제품 설치"가 기준이다(제품 전환 메뉴를 열어 볼 수 있게)
import type { InstalledProducts } from "../model/platform";

export async function getInstalledProducts(): Promise<InstalledProducts> {
  return { wiki: true, alm: true, board: true, agent: true };
}
