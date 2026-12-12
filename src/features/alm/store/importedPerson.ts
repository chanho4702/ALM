/**
 * 다른 도구에서 가져온 글의 사람 — 우리 구성원과 짝짓지 않았으면 서버가 id 0과 원래 이름을 준다(alm-backend V48).
 * 0은 사용자가 아니다: 디렉터리에서 찾지 않고, "사용자 0"으로 보이지도 않게 한다.
 */
export const IMPORTED_PERSON_ID = "0";

export function isImportedPerson(id: string | null | undefined): boolean {
  return id === IMPORTED_PERSON_ID;
}

/** 화면에 쓸 이름 — 가져온 사람은 원래 이름, 이름도 없으면 "알 수 없음" */
export function personName(
  id: string | null | undefined,
  users: readonly { id: string; name: string }[],
  importedName?: string | null,
  fallback = "알 수 없음",
): string {
  if (isImportedPerson(id)) return importedName?.trim() || "알 수 없음";
  return users.find((user) => user.id === id)?.name ?? fallback;
}

/** 원본 링크는 http(s)만 연다 — 서버가 거르더라도 화면에서 한 번 더 본다 */
export function safeSourceUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" || parsed.protocol === "http:" ? parsed.href : null;
  } catch {
    return null;
  }
}
