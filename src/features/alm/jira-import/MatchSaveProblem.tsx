import { Banner, Button } from "@chanho/react";
import { formatCount } from "./labels";
import { dropFailedMatches, saveMatches, useMatchSaves } from "./matchSaves";

/** 저장하지 못한 짝 — 짝짓기와 실행 단계에서 같은 자리에 보인다. 풀기 전에는 실행할 수 없다 */
export function MatchSaveProblem({ jobId }: { jobId: string }) {
  const { failed, error, pending } = useMatchSaves(jobId);
  if (failed.length === 0) return null;
  return (
    <>
      <Banner variant="danger">
        {`짝 ${formatCount(failed.length)}개를 저장하지 못했습니다: ${error}`}
      </Banner>
      <div className="jira-import-actions">
        {/* 실패는 위 알림이 다시 보인다 */}
        <Button size="small" loading={pending > 0} onClick={() => void saveMatches(jobId, [...failed]).catch(() => {})}>
          다시 저장
        </Button>
        <Button variant="ghost" size="small" disabled={pending > 0} onClick={() => dropFailedMatches(jobId)}>
          저장된 대로 두기
        </Button>
        <span className="jira-import-help">둘 중 하나를 골라야 가져올 수 있습니다.</span>
      </div>
    </>
  );
}
