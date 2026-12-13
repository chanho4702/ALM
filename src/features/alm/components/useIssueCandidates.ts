import { useEffect, useState } from "react";
import type { Issue } from "../store/types";
import { findIssues } from "../store/jiraStore";

/**
 * 상위 항목·링크 대상 후보를 한 번에 보여 줄 수 — 프로젝트 전체를 읽지 않고 최근 수정 순으로 이만큼만 받는다.
 * 후보가 더 있으면 검색 칸이 나타나 서버 검색(키·제목·설명)으로 좁힌다.
 */
export const CANDIDATE_LIMIT = 50;
const CANDIDATE_SEARCH_DELAY_MS = 250;

export interface CandidatePool {
  items: Issue[];
  total: number;
  /** 읽지 못했다 — 후보가 없는 것과 구분한다 */
  failed: boolean;
}

/**
 * 후보 목록 — 프로젝트 안에서 검색어(비면 최근 수정 순)로 서버 검색 한 페이지만 읽는다. 늦게 온 응답은 버린다.
 * `enabled`가 거짓이면 묻지 않는다(링크 폼이 접혀 있을 때). 이슈 상세와 만들기 대화상자가 같이 쓴다.
 * `excludeTriage`면 트리아지 대기 이슈를 서버가 쪽을 나누기 전에 뺀다 — 받은 뒤 거르면 한 쪽이 통째로 빌 수 있다.
 */
export function useIssueCandidates(
  projectId: string | undefined,
  query: string,
  enabled: boolean,
  excludeTriage = false,
): CandidatePool {
  const [pool, setPool] = useState<CandidatePool>({ items: [], total: 0, failed: false });
  useEffect(() => {
    if (!projectId || !enabled) return;
    let cancelled = false;
    const text = query.trim();
    const timer = setTimeout(
      () => {
        void findIssues(
          { projectIds: [projectId], text: text || undefined, ...(excludeTriage ? { triage: false } : {}) },
          { page: 0, size: CANDIDATE_LIMIT },
          { field: "updated", dir: "desc" },
        )
          .then((page) => {
            if (!cancelled) setPool({ items: page.items, total: page.total, failed: false });
          })
          .catch(() => {
            if (!cancelled) setPool({ items: [], total: 0, failed: true });
          });
      },
      text ? CANDIDATE_SEARCH_DELAY_MS : 0,
    );
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [projectId, query, enabled, excludeTriage]);
  return pool;
}
