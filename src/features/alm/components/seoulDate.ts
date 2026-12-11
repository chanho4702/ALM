/**
 * Asia/Seoul 달력 날짜(`YYYY-MM-DD`) — 마감일(LocalDate)과 비교하는 "오늘"의 축.
 *
 * 서버 AQL(`AqlResolver.ZONE`)과 목업 AQL 실행기(`store/aql/evaluate.ts`)가 날짜 경계를 Asia/Seoul로
 * 고정하므로 화면도 같은 축을 쓴다 — UTC(`toISOString`)를 쓰면 서울 오전 9시 전에는 하루 밀리고,
 * 브라우저 로컬을 쓰면 KST 밖에서 밀린다. 한국은 서머타임이 없어 고정 오프셋으로 충분하다.
 */
const KST_OFFSET_MS = 9 * 60 * 60 * 1000;
const DAY_MS = 86_400_000;

export function seoulDate(at: number = Date.now(), plusDays = 0): string {
  return new Date(at + KST_OFFSET_MS + plusDays * DAY_MS).toISOString().slice(0, 10);
}
