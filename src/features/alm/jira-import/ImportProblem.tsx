import { Button, Card } from "@chanho/react";
import { errorStatus } from "../store/mapping";
import { messageOf } from "./labels";

/**
 * 이관 화면을 열지 못한 이유. 이관 서비스는 선택 설치라 없을 수 있다(WorkTrack 단독 설치) — 서버 문구를 그대로 보이고,
 * 없는 곳에서도 되는 길(CSV 가져오기)을 함께 알린다.
 */
export function ImportProblem({
  error,
  inJob = false,
  onRetry,
  onBack,
}: {
  error: unknown;
  /** 작업 안에서 난 오류 — 설치 안내는 목록에서만 한다 */
  inJob?: boolean;
  onRetry: () => void;
  onBack?: () => void;
}) {
  const status = errorStatus(error);
  const denied = status === 401 || status === 403;
  return (
    <Card padding="lg" title={denied ? "Jira 이관을 쓸 수 없습니다" : "Jira 이관 정보를 불러오지 못했습니다"}>
      <div className="jira-import-stack" role="alert">
        <p className="jira-import-text">{messageOf(error)}</p>
        {denied || inJob ? null : (
          <p className="jira-import-help">
            이관 서비스를 설치하지 않았거나 꺼 둔 곳에서는 이 화면을 쓸 수 없습니다. 이슈 목록만 옮긴다면 프로젝트 설정의
            가져오기에서 CSV 파일로 할 수 있습니다.
          </p>
        )}
        <div className="jira-import-actions">
          <Button variant="secondary" onClick={onRetry}>
            다시 시도
          </Button>
          {onBack ? (
            <Button variant="ghost" onClick={onBack}>
              작업 목록으로
            </Button>
          ) : null}
        </div>
      </div>
    </Card>
  );
}
