import { useCallback, useEffect, useState } from "react";
import { Button, ConfirmDialog, EmptyState, PageHeader, Table, useToast } from "@chanho/react";
import { Import, Trash2 } from "lucide-react";
import { useNavigate } from "react-router";
import { JIRA_IMPORT_BASE } from "../components/SettingsSideNav";
import { ListSkeleton } from "../components/Skeletons";
import { formatDateTime } from "../components/time";
import { jiraImport } from "../store/jiraImport";
import type { JiraImportJob } from "../store/model/jiraImport";
import { ImportProblem } from "./ImportProblem";
import { formatCount, JobStatusValue, messageOf } from "./labels";
import { isActive } from "./steps";

export function JobList() {
  const navigate = useNavigate();
  const toast = useToast();
  const [jobs, setJobs] = useState<JiraImportJob[] | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [deleting, setDeleting] = useState<JiraImportJob | null>(null);
  const [busy, setBusy] = useState(false);

  const reload = useCallback(async () => {
    try {
      setJobs(await jiraImport.listJobs());
      setError(null);
    } catch (e) {
      setError(e);
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  const remove = async () => {
    if (!deleting || busy) return;
    setBusy(true);
    try {
      await jiraImport.deleteJob(deleting.id);
      setDeleting(null);
      toast({ title: "작업 기록을 지웠습니다", appearance: "success" });
      await reload();
    } catch (e) {
      toast({ title: "지우지 못했습니다", description: messageOf(e), appearance: "danger" });
    } finally {
      setBusy(false);
    }
  };

  const create = () => navigate(`${JIRA_IMPORT_BASE}/new`);

  if (error !== null && jobs === null) {
    return (
      <>
        <PageHeader title="Jira에서 가져오기" />
        <ImportProblem error={error} onRetry={() => void reload()} />
      </>
    );
  }

  return (
    <>
      <PageHeader
        title="Jira에서 가져오기"
        actions={jobs && jobs.length > 0 ? <Button onClick={create}>새로 가져오기</Button> : undefined}
      />
      <p className="jira-import-lead">
        Jira 프로젝트 하나를 이슈·댓글·첨부·작업 기록까지 그대로 옮깁니다. 글쓴이와 날짜도 유지합니다.
      </p>
      {jobs === null ? (
        <ListSkeleton label="가져오기 작업 불러오는 중" rows={4} />
      ) : jobs.length === 0 ? (
        <EmptyState
          icon={<Import size={28} aria-hidden />}
          title="아직 가져온 프로젝트가 없습니다"
          description="Jira Cloud와 Data Center를 모두 지원합니다. 원본은 읽기만 하고 바꾸지 않습니다."
          primaryAction={{ label: "새로 가져오기", onClick: create }}
        />
      ) : (
        <div className="jira-import-table" role="region" aria-label="가져오기 작업 표" tabIndex={0}>
          <Table
            aria-label="가져오기 작업"
            rows={jobs}
            onRowClick={(job) => navigate(`${JIRA_IMPORT_BASE}/${job.id}`)}
            columns={[
              {
                key: "name",
                header: "작업",
                render: (job) => (
                  <span className="jira-import-cell">
                    <strong>{job.name}</strong>
                    <span className="jira-import-help">{new URL(job.baseUrl).host}</span>
                  </span>
                ),
              },
              {
                key: "project",
                header: "원본 → 대상",
                width: "170px",
                render: (job) => `${job.sourceProject.key} → ${job.target?.key ?? "아직 안 고름"}`,
              },
              { key: "status", header: "상태", width: "190px", render: (job) => <JobStatusValue status={job.status} /> },
              {
                key: "issues",
                header: "옮긴 이슈",
                width: "110px",
                align: "right",
                render: (job) =>
                  `${formatCount(job.progress.done + job.progress.partial)} / ${formatCount(job.progress.issues)}`,
              },
              { key: "createdAt", header: "만든 때", width: "150px", render: (job) => formatDateTime(job.createdAt) },
              {
                key: "manage",
                header: "",
                width: "64px",
                align: "right",
                render: (job) => (
                  <span onClick={(event) => event.stopPropagation()}>
                    <Button
                      variant="ghost"
                      size="small"
                      iconOnly
                      aria-label={`${job.name} 기록 지우기`}
                      title={isActive(job.status) ? "진행 중인 작업은 먼저 멈추거나 취소하세요" : "기록 지우기"}
                      disabled={isActive(job.status)}
                      onClick={() => setDeleting(job)}
                    >
                      <Trash2 size={16} aria-hidden />
                    </Button>
                  </span>
                ),
              },
            ]}
          />
        </div>
      )}
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => {
          if (!open && !busy) setDeleting(null);
        }}
        title="작업 기록 지우기"
        description={`"${deleting?.name ?? ""}"의 기록만 지웁니다. 이미 옮긴 이슈는 그대로 남습니다. 지우면 이 작업으로 변경분을 가져올 수 없습니다.`}
        confirmLabel="지우기"
        danger
        loading={busy}
        onConfirm={() => void remove()}
      />
    </>
  );
}
