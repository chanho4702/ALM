import { useCallback, useEffect, useState } from "react";
import { Banner, Button, Checkbox, ProgressBar, Radio, RadioGroup } from "@chanho/react";
import { Link } from "react-router";
import { ListSkeleton } from "../components/Skeletons";
import { formatClock } from "../components/time";
import { jiraImport } from "../store/jiraImport";
import type { JiraImportJob, JiraImportPreflight, JiraRunMode } from "../store/model/jiraImport";
import { ImportProblem } from "./ImportProblem";
import type { StepProps } from "./JobDetail";
import { CheckLevelValue, formatCount, PHASE_LABELS, RUN_MODE_LABELS, Section } from "./labels";
import { useMatchSaves } from "./matchSaves";
import { MatchSaveProblem } from "./MatchSaveProblem";
import { needsToken } from "./steps";
import { TokenForm } from "./TokenForm";

/** 5단계 실행 — 시작 전 점검표, 진행 중 화면, 멈춘 작업 이어하기 */
export function RunStep({ initialMode, ...props }: StepProps & { initialMode: JiraRunMode | null }) {
  const { job } = props;
  if (job.status === "RUNNING" || job.status === "PAUSED") return <RunProgress {...props} />;
  return <RunStart {...props} initialMode={initialMode} />;
}

/** 짝짓기에서 푸는 점검 — 안 정한 값, 고른 타입에 없는 상태 */
const MATCH_CHECKS: readonly string[] = ["VALUES_UNMAPPED", "STATUS_NOT_ALLOWED"];

const MODE_HELP: Record<JiraRunMode, string> = {
  DELTA: "지난번 뒤로 원본에서 바뀐 이슈와, 실패했거나 건너뛴 이슈를 가져옵니다.",
  RETRY: "실패했거나 건너뛴 이슈만 다시 해 봅니다. 원본의 새 변경은 보지 않습니다.",
  FULL: "처음부터 모두 다시 봅니다. 이미 옮긴 이슈를 또 만들지는 않습니다.",
};

function RunStart({ job, busy, act, go, initialMode }: StepProps & { initialMode: JiraRunMode | null }) {
  const [preflight, setPreflight] = useState<JiraImportPreflight | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [skipConflicts, setSkipConflicts] = useState(false);
  const [mode, setMode] = useState<JiraRunMode>(initialMode ?? "DELTA");
  const first = job.runNo === 0;
  const saves = useMatchSaves(job.id);
  const saving = saves.pending > 0;

  const load = useCallback(async () => {
    try {
      setPreflight(await jiraImport.getPreflight(job.id));
      setError(null);
    } catch (e) {
      setPreflight(null);
      setError(e);
    }
  }, [job.id]);
  useEffect(() => {
    // 짝이 저장되는 중의 점검표는 옛 짝으로 만든 것이다
    if (!saving) void load();
    // 토큰을 넣으면 점검표가 달라진다
  }, [load, job.hasToken, saving]);

  if (saving) return <ListSkeleton label="짝짓기를 저장하는 중" rows={6} />;
  if (error !== null) return <ImportProblem inJob error={error} onRetry={() => void load()} />;
  if (!preflight) return <ListSkeleton label="점검표 불러오는 중" rows={6} />;

  const blocks = preflight.checks.filter((check) => check.level === "BLOCK");
  const blocked = saves.failed.length > 0 || blocks.some((check) => !(skipConflicts && check.code === "KEY_CONFLICT"));
  const targetId = job.target?.projectId;

  return (
    <>
      <MatchSaveProblem jobId={job.id} />
      {job.hasToken ? null : <TokenForm job={job} busy={busy} act={act} />}
      <Section
        title="시작하기 전에"
        aside={
          <Button variant="ghost" size="small" onClick={() => void load()}>
            다시 확인
          </Button>
        }
      >
        <ul className="jira-import-checks">
          {preflight.checks.map((check, index) => (
            <li key={`${check.code}-${index}`}>
              <CheckLevelValue level={check.level} />
              <span>{check.message}</span>
              {MATCH_CHECKS.includes(check.code) ? (
                <Button variant="ghost" size="small" onClick={() => go("match")}>
                  짝짓기로
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
        {preflight.conflictCount > 0 ? (
          <div className="jira-import-conflicts">
            <details>
              <summary>{`겹치는 번호 ${formatCount(preflight.conflictCount)}개 보기`}</summary>
              <ul aria-label="겹치는 이슈">
                {preflight.conflicts.map((conflict) => (
                  <li key={conflict.number}>{`${conflict.sourceKey} → ${conflict.targetKey}(이미 있음)`}</li>
                ))}
              </ul>
              {preflight.conflictCount > preflight.conflicts.length ? (
                <p className="jira-import-help">{`앞의 ${preflight.conflicts.length}개만 보입니다.`}</p>
              ) : null}
            </details>
            <Checkbox
              checked={skipConflicts}
              onCheckedChange={(checked) => setSkipConflicts(checked === true)}
              label={`겹치는 이슈 ${formatCount(preflight.conflictCount)}개는 빼고 가져오기`}
            />
          </div>
        ) : null}
      </Section>

      <div className="jira-import-note">
        {first ? (
          <p>
            <strong>글쓴이는 지금 짝지은 대로 굳어집니다.</strong> 나중에 짝을 바꿔도 이미 옮긴 글은 그대로입니다.
          </p>
        ) : null}
        <p>
          <strong>예약 자동화가 있으면 먼저 꺼 두세요.</strong> 가져오는 동안에는 알림이나 자동화가 돌지 않지만, 끝난 뒤 정해진
          시각에 도는 규칙은 옮긴 이슈도 대상으로 삼습니다.{" "}
          {targetId ? (
            <Link className="jira-import-link" to={`/projects/${targetId}/settings/automation`}>
              대상 프로젝트의 자동화 보기
            </Link>
          ) : null}
        </p>
      </div>

      {first ? null : (
        <Section title="무엇을 다시 가져올까요?">
          <RadioGroup
            aria-label="가져오기 방식"
            className="jira-import-modes"
            value={mode}
            onValueChange={(value) => setMode(value as JiraRunMode)}
          >
            {(["DELTA", "RETRY", "FULL"] as const).map((value) => (
              <Radio
                key={value}
                value={value}
                label={
                  <span className="jira-import-cell">
                    <strong>{RUN_MODE_LABELS[value]}</strong>
                    <span className="jira-import-help">{MODE_HELP[value]}</span>
                  </span>
                }
              />
            ))}
          </RadioGroup>
          <p className="jira-import-help">
            WorkTrack에서 고친 내용은 덮어쓰지 않습니다. 원본에서 지운 이슈와 댓글은 WorkTrack에서 지우지 않습니다.
          </p>
        </Section>
      )}

      <div className="jira-import-actions">
        <Button
          disabled={blocked || !job.hasToken}
          loading={busy}
          onClick={() =>
            void act("시작하지 못했습니다", () => jiraImport.run(job.id, first ? null : mode, skipConflicts)).then(
              // 그 사이 사정이 달라졌을 수 있다 — 막힌 이유를 점검표로 다시 보인다
              (next) => (next ? undefined : load()),
            )
          }
        >
          {first ? "가져오기 시작" : `${RUN_MODE_LABELS[mode]} 가져오기`}
        </Button>
        {blocked && saves.failed.length === 0 ? <span className="jira-import-help">'막힘'을 풀어야 시작할 수 있습니다.</span> : null}
      </div>
    </>
  );
}

const PHASES: JiraImportJob["phase"][] = ["ISSUES", "RELATIONS", "VERIFY"];

function RunProgress({ job, busy, act }: StepProps) {
  const p = job.progress;
  // 멈춘 동안에는 짝을 바꿀 수 있다 — 이어서 할 때도 저장이 끝나야 한다
  const saves = useMatchSaves(job.id);
  const finished = p.issues - p.pending;
  const paused = job.status === "PAUSED";
  const phases = job.phase === "SCAN" || (job.runMode === "DELTA" && job.runNo > 1) ? (["SCAN", ...PHASES] as const) : PHASES;
  const at = phases.indexOf(job.phase);
  const rows = [
    { label: "이슈", done: p.done + p.partial, total: p.issues, failed: p.failed, skipped: p.skipped },
    ...(job.options.comments ? [{ label: "댓글", done: p.commentsDone, total: p.comments, failed: 0, skipped: p.commentsSkipped }] : []),
    ...(job.options.attachments
      ? [{ label: "첨부", done: p.attachmentsDone, total: p.attachments, failed: p.attachmentsFailed, skipped: 0 }]
      : []),
    ...(job.options.worklogs
      ? [{ label: "작업 기록", done: p.worklogsDone, total: p.worklogs, failed: 0, skipped: p.worklogsSkipped }]
      : []),
  ];

  return (
    <>
      <MatchSaveProblem jobId={job.id} />
      {paused ? (
        <Banner variant="warning">{job.errorMessage ?? "멈춰 두었습니다. 이어서 하면 남은 이슈부터 가져옵니다."}</Banner>
      ) : job.retryAt ? (
        <Banner variant="info">
          {`${job.errorMessage ?? "잠시 기다리는 중입니다"} — ${formatClock(job.retryAt)}에 저절로 이어집니다`}
        </Banner>
      ) : null}
      <Section title={paused ? "멈춤" : "가져오는 중"}>
        <ProgressBar
          label="가져오기 진행"
          value={p.issues > 0 ? Math.round((finished / p.issues) * 100) : 0}
          indeterminate={!paused && job.phase === "SCAN"}
        />
        <p className="jira-import-text" role="status">
          {`이슈 ${formatCount(p.issues)}개 가운데 ${formatCount(finished)}개를 처리했습니다 · ${PHASE_LABELS[job.phase] ?? job.phase}`}
        </p>
        <ol className="jira-import-phases" aria-label="진행 순서">
          {phases.map((phase, index) => (
            <li key={phase} className={index < at ? "is-done" : index === at ? "is-current" : undefined} aria-current={index === at ? "step" : undefined}>
              {PHASE_LABELS[phase]}
            </li>
          ))}
        </ol>
        <dl className="jira-import-stats">
          {rows.map((row) => (
            <div key={row.label}>
              <dt>{row.label}</dt>
              <dd>{`${formatCount(row.done)} / ${formatCount(row.total)}`}</dd>
              {row.failed + row.skipped > 0 ? (
                <dd className="jira-import-help">
                  {[row.failed > 0 ? `실패 ${formatCount(row.failed)}` : "", row.skipped > 0 ? `건너뜀 ${formatCount(row.skipped)}` : ""]
                    .filter(Boolean)
                    .join(" · ")}
                </dd>
              ) : null}
            </div>
          ))}
        </dl>
        <div className="jira-import-actions">
          {paused ? (
            <Button
              disabled={!job.hasToken || saves.failed.length > 0}
              loading={busy || saves.pending > 0}
              onClick={() => void act("이어서 하지 못했습니다", () => jiraImport.resume(job.id))}
            >
              이어서 하기
            </Button>
          ) : (
            <Button variant="secondary" loading={busy} onClick={() => void act("멈추지 못했습니다", () => jiraImport.pause(job.id))}>
              멈추기
            </Button>
          )}
          {paused ? null : <span className="jira-import-help">이 화면을 닫아도 계속 가져옵니다.</span>}
        </div>
        {paused ? null : (
          <p className="jira-import-help">
            끝날 무렵 본문의 이슈 링크를 바꾸느라 처리한 수가 잠깐 줄었다가 다시 늘 수 있습니다. 정상입니다.
          </p>
        )}
      </Section>
      {paused && needsToken(job) ? (
        <TokenForm job={job} busy={busy} act={act} />
      ) : null}
    </>
  );
}
