import type { ProjectWorklogRow, User } from "../store/types";
import { isImportedPerson, personName } from "../store/importedPerson";

export interface WorklogSummary {
  total: number;
  byAuthor: { userId: string; name: string; hours: number }[];
  byDay: { day: string; hours: number }[];
}

const round = (value: number) => Math.round(value * 100) / 100;

/** 워크로그 합산 — 사람별(많은 순), 날짜별(오름차순). 이름은 디렉터리, 없으면 "사용자 N" */
export function worklogSummary(rows: ProjectWorklogRow[], users: User[]): WorklogSummary {
  // 가져온 기록은 작성자 id가 모두 "0"이다 — 원래 이름으로 나눠 센다
  const keyOf = (row: ProjectWorklogRow) =>
    isImportedPerson(row.authorId) ? `imported:${row.importedAuthorName ?? ""}` : row.authorId;
  const byAuthor = new Map<string, { name: string; hours: number }>();
  const byDay = new Map<string, number>();
  let total = 0;
  for (const row of rows) {
    total += row.hours;
    const key = keyOf(row);
    const name = byAuthor.get(key)?.name ?? personName(row.authorId, users, row.importedAuthorName, `사용자 ${row.authorId}`);
    byAuthor.set(key, { name, hours: (byAuthor.get(key)?.hours ?? 0) + row.hours });
    byDay.set(row.workedOn, (byDay.get(row.workedOn) ?? 0) + row.hours);
  }
  return {
    total: round(total),
    byAuthor: [...byAuthor.entries()]
      .map(([userId, { name, hours }]) => ({ userId, name, hours: round(hours) }))
      .sort((a, b) => b.hours - a.hours || a.name.localeCompare(b.name)),
    byDay: [...byDay.entries()]
      .map(([day, hours]) => ({ day, hours: round(hours) }))
      .sort((a, b) => a.day.localeCompare(b.day)),
  };
}

/** 오늘 기준 최근 N일 범위 — "YYYY-MM-DD" */
export function recentRange(days: number, today = new Date()): { since: string; until: string } {
  const until = localDay(today);
  const start = new Date(today);
  start.setDate(start.getDate() - (days - 1));
  return { since: localDay(start), until };
}

function localDay(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}
