import { useCallback, useEffect, useRef, useState } from "react";
import { Banner, Button, Select, Table, useToast } from "@chanho/react";
import { Download, ExternalLink, ListFilter } from "lucide-react";
import { Link } from "react-router";
import { ListSkeleton } from "../components/Skeletons";
import { formatDateTime } from "../components/time";
import { safeSourceUrl } from "../store/importedPerson";
import { jiraImport } from "../store/jiraImport";
import type {
  JiraImportIssuePage,
  JiraImportJob,
  JiraImportLogItem,
  JiraImportReport,
  JiraIssueStatus,
  JiraLogSeverity,
  JiraRunMode,
} from "../store/model/jiraImport";
import { ImportProblem } from "./ImportProblem";
import type { StepProps } from "./JobDetail";
import {
  formatCount,
  ISSUE_STATUSES,
  issueStatusLook,
  IssueStatusValue,
  messageOf,
  Section,
  SEVERITIES,
  severityLook,
  SeverityValue,
  SubjectValue,
} from "./labels";

const ALL = "__all__";
const ISSUE_PAGE = 50;
const LOG_PAGE = 100;

/** 6단계 결과 — 원본과 맞춰 본 수, 이슈별 결과, 기록 */
export function ResultStep({ job, onRunAgain }: StepProps & { onRunAgain: (mode: JiraRunMode) => void }) {
  const toast = useToast();
  const [report, setReport] = useState<JiraImportReport | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [downloading, setDownloading] = useState(false);

  const load = useCallback(async () => {
    try {
      setReport(await jiraImport.getReport(job.id));
      setError(null);
    } catch (e) {
      setError(e);
    }
  }, [job.id]);
  useEffect(() => {
    void load();
  }, [load, job.runNo, job.status]);

  const download = async () => {
    setDownloading(true);
    try {
      const url = URL.createObjectURL(await jiraImport.downloadReport(job.id));
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `jira-import-${job.sourceProject.key}-${job.id}.csv`;
      anchor.click();
      // 저장 대화상자가 주소를 잡은 뒤 놓는다
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) {
      toast({ title: "내려받지 못했습니다", description: messageOf(e), appearance: "danger" });
    } finally {
      setDownloading(false);
    }
  };

  if (error !== null && !report) return <ImportProblem inJob error={error} onRetry={() => void load()} />;
  if (!report) return <ListSkeleton label="결과 불러오는 중" rows={6} />;

  const idle = job.status !== "RUNNING" && job.status !== "PAUSED";
  const leftover = job.progress.failed + job.progress.partial + job.progress.skipped;

  return (
    <>
      <ResultBanner job={job} complete={report.complete} />
      <Section
        title="원본과 맞춰 보기"
        aside={
          <Button variant="secondary" size="small" loading={downloading} iconBefore={<Download size={16} aria-hidden />} onClick={() => void download()}>
            CSV 내려받기
          </Button>
        }
      >
        <div className="jira-import-table" role="region" aria-label="원본과 맞춰 본 표" tabIndex={0}>
          <Table
            aria-label="원본과 맞춰 보기"
            rows={report.lines.map((line) => ({ ...line, id: line.what }))}
            columns={[
              { key: "what", header: "종류", render: (line) => <SubjectValue what={line.what} /> },
              ...(
                [
                  ["source", "원본"],
                  ["imported", "옮김"],
                  ["skipped", "건너뜀"],
                  ["failed", "실패"],
                  ["target", "지금 WorkTrack"],
                  ["removedLater", "옮긴 뒤 지움"],
                ] as const
              ).map(([key, header]) => ({
                key,
                header,
                align: "right" as const,
                width: "116px",
                render: (line: JiraImportReport["lines"][number]) => {
                  const value = line[key];
                  return value === null ? "—" : formatCount(value);
                },
              })),
            ]}
          />
        </div>
      </Section>
      {idle ? (
        <div className="jira-import-actions">
          <Button onClick={() => onRunAgain("DELTA")}>변경분 가져오기</Button>
          {leftover > 0 ? (
            <Button variant="secondary" onClick={() => onRunAgain("RETRY")}>
              실패만 다시
            </Button>
          ) : null}
          {job.target ? (
            <Link className="jira-import-link" to={`/projects/${job.target.projectId}/issues`}>
              {`${job.target.name} 이슈 보기`}
            </Link>
          ) : null}
        </div>
      ) : null}
      <IssueResults job={job} />
      <ImportLog job={job} />
    </>
  );
}

function ResultBanner({ job, complete }: { job: JiraImportJob; complete: boolean }) {
  if (job.status === "FAILED") return <Banner variant="danger">{job.errorMessage ?? "가져오지 못했습니다. 아래 기록에서 이유를 확인하세요."}</Banner>;
  if (job.status === "CANCELLED") return <Banner variant="warning">취소한 작업입니다. 그때까지 옮긴 이슈는 그대로 있습니다.</Banner>;
  if (job.status === "RUNNING" || job.status === "PAUSED") return <Banner variant="info">아직 끝나지 않았습니다. 아래는 지금까지의 수입니다.</Banner>;
  if (complete) return <Banner variant="info">빠진 것 없이 모두 옮겼습니다.</Banner>;
  return <Banner variant="warning">옮겼지만 빠진 것이 있습니다. 아래 이슈별 결과와 기록에서 이유를 확인하세요.</Banner>;
}

function SourceLink({ url, label }: { url: string | null; label: string }) {
  const safe = safeSourceUrl(url);
  if (!safe) return <>{label}</>;
  return (
    <a className="jira-import-link" href={safe} target="_blank" rel="noopener noreferrer">
      {label}
      <ExternalLink size={12} aria-label="원본 새 창" />
    </a>
  );
}

function IssueResults({ job }: { job: JiraImportJob }) {
  const [status, setStatus] = useState<JiraIssueStatus | null>(null);
  const [page, setPage] = useState(0);
  const [data, setData] = useState<JiraImportIssuePage | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    jiraImport.listIssues(job.id, { status, page, size: ISSUE_PAGE }).then(
      (next) => {
        if (!alive) return;
        setData(next);
        setError(null);
      },
      (e) => alive && setError(messageOf(e)),
    );
    return () => {
      alive = false;
    };
  }, [job.id, job.status, status, page]);

  const pages = data ? Math.max(1, Math.ceil(data.total / ISSUE_PAGE)) : 1;
  return (
    <Section
      title="이슈별 결과"
      aside={
        <Select
          label="결과 고르기"
          className="visually-hidden-label jira-import-filter"
          size="compact"
          value={status ?? ALL}
          options={[
            { value: ALL, label: "모든 결과", icon: <ListFilter size={14} aria-hidden /> },
            ...ISSUE_STATUSES.map((value) => {
              const { icon: Icon, label } = issueStatusLook(value);
              return { value, label, icon: <Icon size={14} aria-hidden /> };
            }),
          ]}
          onValueChange={(value) => {
            setPage(0);
            setStatus(value === ALL ? null : (value as JiraIssueStatus));
          }}
        />
      }
    >
      {error ? <Banner variant="danger">{error}</Banner> : null}
      {data && data.items.length === 0 ? <p className="jira-import-help">해당하는 이슈가 없습니다.</p> : null}
      {data && data.items.length > 0 ? (
        <div className="jira-import-table" role="region" aria-label="이슈별 결과 표" tabIndex={0}>
          <Table
            aria-label="이슈별 결과"
            density="compact"
            rows={data.items.map((item) => ({ ...item, id: item.sourceKey }))}
            columns={[
              { key: "sourceKey", header: "원본", width: "110px", render: (item) => <SourceLink url={item.sourceUrl} label={item.sourceKey} /> },
              {
                key: "targetKey",
                header: "WorkTrack",
                width: "110px",
                render: (item) =>
                  item.targetKey ? (
                    <Link className="jira-import-link" to={`/browse/${item.targetKey}`}>
                      {item.targetKey}
                    </Link>
                  ) : (
                    "—"
                  ),
              },
              { key: "status", header: "결과", width: "140px", render: (item) => <IssueStatusValue status={item.status} /> },
              {
                key: "title",
                header: "제목",
                render: (item) => (
                  <span className="jira-import-cell">
                    <span>{item.title}</span>
                    {item.errorMessage ? <span className="jira-import-help">{item.errorMessage}</span> : null}
                  </span>
                ),
              },
              { key: "comments", header: "댓글", width: "72px", align: "right", render: (item) => `${item.commentsDone}/${item.comments}` },
              { key: "attachments", header: "첨부", width: "72px", align: "right", render: (item) => `${item.attachmentsDone}/${item.attachments}` },
            ]}
          />
        </div>
      ) : null}
      {data && pages > 1 ? (
        <div className="jira-import-actions">
          <Button variant="secondary" size="small" disabled={page === 0} onClick={() => setPage(page - 1)}>
            이전
          </Button>
          <span className="jira-import-help">{`${page + 1} / ${pages}쪽 · ${formatCount(data.total)}개`}</span>
          <Button variant="secondary" size="small" disabled={page + 1 >= pages} onClick={() => setPage(page + 1)}>
            다음
          </Button>
        </div>
      ) : null}
    </Section>
  );
}

function ImportLog({ job }: { job: JiraImportJob }) {
  const [severity, setSeverity] = useState<JiraLogSeverity | null>(null);
  const [items, setItems] = useState<JiraImportLogItem[] | null>(null);
  const [next, setNext] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const generation = useRef(0);

  const load = useCallback(
    async (afterId: string | null) => {
      const mine = ++generation.current;
      try {
        const page = await jiraImport.listLog(job.id, { severity, afterId, size: LOG_PAGE });
        if (mine !== generation.current) return;
        setItems((prev) => (afterId && prev ? [...prev, ...page.items] : page.items));
        setNext(page.nextAfterId);
        setError(null);
      } catch (e) {
        if (mine === generation.current) setError(messageOf(e));
      }
    },
    [job.id, severity],
  );
  useEffect(() => {
    // 앞 조건의 줄과 다음 자리를 버린다 — 남기면 "더 보기"가 옛 자리로 새 조건을 부른다
    setItems(null);
    setNext(null);
    void load(null);
    return () => {
      generation.current += 1;
    };
  }, [load, job.status]);

  return (
    <Section
      title="기록"
      aside={
        <Select
          label="기록 고르기"
          className="visually-hidden-label jira-import-filter"
          size="compact"
          value={severity ?? ALL}
          options={[
            { value: ALL, label: "모든 기록", icon: <ListFilter size={14} aria-hidden /> },
            ...SEVERITIES.map((value) => {
              const { icon: Icon, label } = severityLook(value);
              return { value, label: `${label} ${formatCount(job.logCounts[value] ?? 0)}`, icon: <Icon size={14} aria-hidden /> };
            }),
          ]}
          onValueChange={(value) => setSeverity(value === ALL ? null : (value as JiraLogSeverity))}
        />
      }
    >
      {error ? <Banner variant="danger">{error}</Banner> : null}
      {items === null && !error ? <ListSkeleton label="기록 불러오는 중" rows={3} /> : null}
      {items && items.length === 0 ? <p className="jira-import-help">남은 기록이 없습니다.</p> : null}
      <ul className="jira-import-checks">
        {items?.map((item) => (
          <li key={item.id}>
            <SeverityValue severity={item.severity} />
            <span>
              {item.issueKey ? (
                <>
                  <SourceLink url={item.sourceUrl} label={item.issueKey} />{" "}
                </>
              ) : null}
              {item.message}
            </span>
            <time className="jira-import-help" dateTime={item.at}>
              {formatDateTime(item.at)}
            </time>
          </li>
        ))}
      </ul>
      {next ? (
        <Button variant="ghost" size="small" onClick={() => void load(next)}>
          더 보기
        </Button>
      ) : null}
    </Section>
  );
}
