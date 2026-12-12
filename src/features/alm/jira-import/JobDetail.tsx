import { useCallback, useEffect, useRef, useState } from "react";
import { Banner, Button, ConfirmDialog, PageHeader, useToast } from "@chanho/react";
import { ArrowLeft } from "lucide-react";
import { useSearchParams } from "react-router";
import { FormSkeleton } from "../components/Skeletons";
import { jiraImport } from "../store/jiraImport";
import { errorStatus } from "../store/mapping";
import type { JiraImportJob, JiraRunMode } from "../store/model/jiraImport";
import type { Project } from "../store/types";
import { AnalyzeStep, SourceStep } from "./SourceSteps";
import { ImportProblem } from "./ImportProblem";
import { JobStatusValue, messageOf, sourceKindLabel } from "./labels";
import { MatchStep } from "./MatchStep";
import { ResultStep } from "./ResultStep";
import { RunStep } from "./RunStep";
import { canOpen, currentStep, isStepId, type StepId } from "./steps";
import { Stepper } from "./Stepper";
import { TargetStep } from "./TargetStep";
import { useJiraImportJob } from "./useJiraImportJob";

/** 단계 화면이 받는 것 — 동작은 모두 `act`를 거쳐 응답의 작업으로 화면을 바꾸고, 실패는 서버 문구 그대로 보인다 */
export interface StepProps {
  job: JiraImportJob;
  busy: boolean;
  act: (failTitle: string, call: () => Promise<JiraImportJob>) => Promise<JiraImportJob | null>;
  go: (step: StepId) => void;
}

const RUN_MODES: readonly string[] = ["FULL", "DELTA", "RETRY"];

export function JobDetail({
  jobId,
  projects,
  onProjectsChanged,
  onLeave,
}: {
  jobId: string;
  projects: Project[];
  onProjectsChanged: () => void | Promise<void>;
  onLeave: () => void;
}) {
  const toast = useToast();
  const { job, error, apply, reload } = useJiraImportJob(jobId);
  const [params, setParams] = useSearchParams();
  const [busy, setBusy] = useState(false);
  const [cancelling, setCancelling] = useState(false);

  // 보고 있는 단계는 URL에 둔다 — 없거나 아직 못 여는 단계면 작업 상태가 정한다
  const asked = params.get("step");
  const step = job ? (isStepId(asked) && canOpen(job, asked) ? asked : currentStep(job)) : "check";
  const askedMode = params.get("mode");

  const open = useCallback(
    (next: StepId | null, mode?: JiraRunMode, replace = false) => {
      setParams(next ? { step: next, ...(mode ? { mode } : {}) } : {}, { replace });
    },
    [setParams],
  );

  // 실행이 시작되거나 끝나면 그 단계로 옮긴다(멈춤·점검 완료는 같은 단계에 머문다)
  const lastStatus = useRef<JiraImportJob["status"] | null>(null);
  useEffect(() => {
    if (!job) return;
    const before = lastStatus.current;
    lastStatus.current = job.status;
    if (before === null || before === job.status) return;
    if (job.status === "RUNNING" || before === "RUNNING") open(null, undefined, true);
  }, [job, open]);

  const act: StepProps["act"] = async (failTitle, call) => {
    if (busy) return null;
    setBusy(true);
    try {
      const next = await call();
      apply(next);
      return next;
    } catch (e) {
      toast({ title: failTitle, description: messageOf(e), appearance: "danger" });
      // 그 사이 작업 상태가 바뀌었다 — 최신 상태로 다시 그린다
      if (errorStatus(e) === 409) void reload();
      return null;
    } finally {
      setBusy(false);
    }
  };

  const back = (
    <Button variant="ghost" size="small" className="jira-import-back" iconBefore={<ArrowLeft size={16} aria-hidden />} onClick={onLeave}>
      작업 목록
    </Button>
  );

  if (!job) {
    return (
      <>
        {back}
        {error !== null ? (
          <ImportProblem inJob error={error} onRetry={() => void reload()} onBack={onLeave} />
        ) : (
          <FormSkeleton label="가져오기 작업 불러오는 중" />
        )}
      </>
    );
  }

  const stepProps: StepProps = { job, busy, act, go: (next) => open(next) };
  const cancellable = ["ANALYZING", "READY", "RUNNING", "PAUSED", "FAILED"].includes(job.status);

  return (
    <>
      <div className="jira-import-head">
        {back}
        <PageHeader
          title={job.name}
          actions={
            cancellable ? (
              <Button variant="ghost" disabled={busy} onClick={() => setCancelling(true)}>
                작업 취소
              </Button>
            ) : undefined
          }
        />
        <div className="jira-import-meta">
          <JobStatusValue status={job.status} />
          <span>{`${sourceKindLabel(job.sourceKind)} · ${job.sourceProject.name} (${job.sourceProject.key})`}</span>
          {job.target ? <span>{`대상 ${job.target.name} (${job.target.key})`}</span> : null}
        </div>
      </div>
      <Stepper current={step} reached={currentStep(job)} canOpen={(id) => canOpen(job, id)} onOpen={(id) => open(id)} />
      {error !== null ? (
        <Banner variant="warning" action={{ label: "다시 시도", onClick: () => void reload() }}>
          {`최신 상태를 읽지 못했습니다: ${messageOf(error)}`}
        </Banner>
      ) : null}

      {step === "source" ? <SourceStep {...stepProps} /> : null}
      {step === "check" ? <AnalyzeStep {...stepProps} /> : null}
      {step === "target" ? <TargetStep {...stepProps} projects={projects} onProjectsChanged={onProjectsChanged} /> : null}
      {step === "match" ? <MatchStep {...stepProps} /> : null}
      {step === "run" ? (
        <RunStep
          {...stepProps}
          initialMode={askedMode && RUN_MODES.includes(askedMode) ? (askedMode as JiraRunMode) : null}
        />
      ) : null}
      {step === "result" ? <ResultStep {...stepProps} onRunAgain={(mode) => open("run", mode)} /> : null}

      <ConfirmDialog
        open={cancelling}
        onOpenChange={(next) => {
          if (!next && !busy) setCancelling(false);
        }}
        title="작업 취소"
        description="지금까지 옮긴 이슈는 그대로 남고, 저장해 둔 원본 토큰은 지웁니다."
        confirmLabel="작업 취소"
        cancelLabel="돌아가기"
        danger
        loading={busy}
        onConfirm={() =>
          void act("취소하지 못했습니다", () => jiraImport.cancel(job.id)).then(() => setCancelling(false))
        }
      />
    </>
  );
}
