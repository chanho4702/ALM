import { useEffect, useState } from "react";
import { Banner, Button, ProgressBar } from "@chanho/react";
import { jiraImport } from "../store/jiraImport";
import type { JiraImportLogItem } from "../store/model/jiraImport";
import type { StepProps } from "./JobDetail";
import { formatBytes, formatCount, Section, SeverityValue, sourceKindLabel } from "./labels";
import { OptionFields } from "./OptionFields";
import { isActive } from "./steps";
import { TokenForm } from "./TokenForm";

/** 1단계 원본(만든 뒤) — 접속 정보는 읽기만, 함께 가져올 것과 토큰은 바꿀 수 있다 */
export function SourceStep({ job, busy, act }: StepProps) {
  const idle = !isActive(job.status);
  return (
    <>
      <Section title="원본">
        <dl className="jira-import-facts">
          <dt>종류</dt>
          <dd>{sourceKindLabel(job.sourceKind)}</dd>
          <dt>주소</dt>
          <dd>{job.baseUrl}</dd>
          <dt>프로젝트</dt>
          <dd>{`${job.sourceProject.name} (${job.sourceProject.key})`}</dd>
          <dt>토큰</dt>
          <dd>{job.hasToken ? "저장돼 있음" : "없음(지워짐)"}</dd>
        </dl>
      </Section>
      <Section title="함께 가져올 것">
        <OptionFields
          value={job.options}
          disabled={!idle || busy}
          onChange={(next) => void act("바꾸지 못했습니다", () => jiraImport.setOptions(job.id, next))}
        />
        {idle ? null : <p className="jira-import-help">진행 중에는 바꿀 수 없습니다. 끝나거나 멈춘 뒤에 바꾸세요.</p>}
      </Section>
      {idle ? <TokenForm job={job} onSaved={(next) => void act("", async () => next)} /> : null}
    </>
  );
}

/** 2단계 점검 — 원본에 무엇이 얼마나 있는지. 여기까지는 아무것도 옮기지 않는다 */
export function AnalyzeStep({ job, busy, act, go }: StepProps) {
  const [warnings, setWarnings] = useState<JiraImportLogItem[]>([]);
  const analyzing = job.status === "ANALYZING";
  // 첫 실행 전의 실패는 점검 실패다 — 지난 점검 수가 남아 있어도 이유를 먼저 보인다
  const analyzed = !analyzing && job.syncedAt !== null && !(job.runNo === 0 && job.status === "FAILED");

  useEffect(() => {
    if (!analyzed || job.runNo > 0) {
      setWarnings([]);
      return;
    }
    let alive = true;
    // 점검표(실행 단계)에도 나오는 내용이라 못 읽으면 비워 둔다
    jiraImport.listLog(job.id, { severity: "WARN", afterId: null, size: 20 }).then(
      (page) => alive && setWarnings(page.items),
      () => alive && setWarnings([]),
    );
    return () => {
      alive = false;
    };
  }, [analyzed, job.id, job.runNo, job.syncedAt]);

  if (analyzing) {
    return (
      <Section title="원본을 읽는 중">
        <ProgressBar indeterminate label="원본 점검 진행" />
        <p className="jira-import-text" role="status">
          {job.progress.issues > 0
            ? `이슈 ${formatCount(job.progress.issues)}개까지 읽었습니다.`
            : "이슈와 댓글, 첨부가 얼마나 있는지 세고 있습니다."}
        </p>
        {job.retryAt && job.errorMessage ? <p className="jira-import-warn">{job.errorMessage}</p> : null}
        <p className="jira-import-help">이 화면을 닫아도 점검은 계속됩니다.</p>
      </Section>
    );
  }

  const again = () => void act("점검을 시작하지 못했습니다", () => jiraImport.analyze(job.id));
  if (!analyzed) {
    return (
      <>
        <Banner variant="danger">{job.errorMessage ?? "원본 점검을 끝내지 못했습니다."}</Banner>
        <TokenForm job={job} onSaved={(next) => void act("", async () => next)} />
        <div className="jira-import-actions">
          <Button disabled={!job.hasToken} loading={busy} onClick={again}>
            다시 점검
          </Button>
        </div>
      </>
    );
  }

  const p = job.progress;
  const facts = [
    { label: "이슈", value: formatCount(p.issues) },
    { label: "댓글", value: formatCount(p.comments) },
    { label: "첨부", value: formatCount(p.attachments), note: formatBytes(p.attachmentBytes) },
    { label: "작업 기록", value: formatCount(p.worklogs) },
  ];
  return (
    <>
      <Section title="원본에서 찾은 것">
        <dl className="jira-import-stats">
          {facts.map((fact) => (
            <div key={fact.label}>
              <dt>{fact.label}</dt>
              <dd>{fact.value}</dd>
              {fact.note ? <dd className="jira-import-help">{fact.note}</dd> : null}
            </div>
          ))}
        </dl>
        <p className="jira-import-help">아직 아무것도 옮기지 않았습니다.</p>
      </Section>
      {warnings.length > 0 ? (
        <Section title="확인할 것">
          <ul className="jira-import-checks">
            {warnings.map((item) => (
              <li key={item.id}>
                <SeverityValue severity={item.severity} />
                <span>{item.issueKey ? `${item.issueKey}: ${item.message}` : item.message}</span>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}
      <div className="jira-import-actions">
        {job.runNo === 0 && job.status === "READY" ? <Button onClick={() => go("target")}>다음: 대상 고르기</Button> : null}
        {job.runNo === 0 ? (
          <Button variant="secondary" disabled={!job.hasToken} loading={busy} onClick={again}>
            다시 점검
          </Button>
        ) : null}
      </div>
      {job.runNo === 0 && !job.hasToken ? (
        <TokenForm job={job} onSaved={(next) => void act("", async () => next)} />
      ) : null}
    </>
  );
}
