import { useState } from "react";
import { Banner, Button, Radio, RadioGroup, Select, TextField } from "@chanho/react";
import { ProjectAvatar } from "../components/ProjectAvatar";
import { jiraImport } from "../store/jiraImport";
import { createProject } from "../store/jiraStore";
import type { Project } from "../store/types";
import type { StepProps } from "./JobDetail";
import { messageOf, Section } from "./labels";

/** 서버 규칙과 같다(alm-backend ProjectCreateRequest) */
const PROJECT_KEY = /^[A-Z][A-Z0-9_-]{1,11}$/;

/** 3단계 대상 — 새 프로젝트(권장)나 있는 프로젝트 */
export function TargetStep({
  job,
  busy,
  act,
  go,
  projects,
  onProjectsChanged,
}: StepProps & { projects: Project[]; onProjectsChanged: () => void | Promise<void> }) {
  const sourceKey = job.sourceProject.key;
  const active = projects.filter((p) => !p.archivedAt);
  const sameKey = active.find((p) => p.key === sourceKey);
  const [way, setWay] = useState<"new" | "existing">(job.target || sameKey ? "existing" : "new");
  const [projectId, setProjectId] = useState(job.target?.projectId ?? sameKey?.id ?? "");
  const [key, setKey] = useState(sameKey || !PROJECT_KEY.test(sourceKey) ? "" : sourceKey);
  const [name, setName] = useState(job.sourceProject.name);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (job.runNo > 0 && job.target) {
    return (
      <Section title="대상 프로젝트">
        <p className="jira-import-text">{`${job.target.name} (${job.target.key})`}</p>
        <p className="jira-import-help">한 번 가져온 뒤에는 대상을 바꿀 수 없습니다. 다른 프로젝트로 옮기려면 새 작업을 만드세요.</p>
      </Section>
    );
  }

  const choose = async (id: string) => {
    const next = await act("대상을 정하지 못했습니다", () => jiraImport.setTarget(job.id, id));
    if (next) go("match");
  };

  const submit = async () => {
    setError(null);
    if (way === "existing") {
      await choose(projectId);
      return;
    }
    setCreating(true);
    try {
      const project = await createProject({ key, name: name.trim(), templateId: "blank" });
      await onProjectsChanged();
      // 여기서부터 실패하면 프로젝트는 이미 있다 — 다시 누를 때 또 만들지 않게 "있는 프로젝트"로 바꿔 둔다
      setWay("existing");
      setProjectId(project.id);
      await choose(project.id);
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setCreating(false);
    }
  };

  const picked = way === "existing" ? active.find((p) => p.id === projectId)?.key : key;
  const keyProblem = key !== "" && !PROJECT_KEY.test(key) ? "영문으로 시작하는 2~12자여야 합니다." : undefined;
  const ready = way === "existing" ? projectId !== "" : PROJECT_KEY.test(key) && name.trim() !== "";

  return (
    <>
      {error ? <Banner variant="danger">{error}</Banner> : null}
      <Section title="어디로 가져올까요?">
        <RadioGroup
          aria-label="대상 프로젝트"
          className="jira-import-choices"
          value={way}
          onValueChange={(value) => setWay(value as "new" | "existing")}
        >
          <Radio value="new" label="새 프로젝트 만들기(권장)" />
          <Radio value="existing" label="있는 프로젝트" disabled={active.length === 0} />
        </RadioGroup>
        {way === "new" ? (
          <div className="jira-import-pair">
            <TextField
              label="프로젝트 키"
              value={key}
              error={keyProblem}
              onChange={(e) => setKey(e.target.value.toUpperCase())}
              description={sameKey ? `${sourceKey} 키는 이미 다른 프로젝트가 쓰고 있습니다.` : "원본과 같은 키를 권합니다."}
            />
            <TextField label="프로젝트 이름" value={name} onChange={(e) => setName(e.target.value)} />
          </div>
        ) : (
          <Select
            label="있는 프로젝트"
            searchable
            placeholder="프로젝트 고르기"
            value={projectId}
            options={active.map((project) => ({
              value: project.id,
              label: `${project.name} (${project.key})`,
              icon: <ProjectAvatar project={project} size="sm" />,
            }))}
            onValueChange={setProjectId}
          />
        )}
        <div className="jira-import-note">
          <strong>같은 키를 권하는 이유</strong>
          <p>
            {`키가 ${sourceKey}로 같으면 ${sourceKey}-12 같은 이슈 번호가 그대로 남습니다. 커밋이나 문서, 메신저에 적어 둔 번호로 계속 찾을 수 있습니다.`}
          </p>
          {picked && picked !== sourceKey ? (
            <p>{`지금 고른 키로는 번호만 남습니다: ${sourceKey}-12 → ${picked}-12`}</p>
          ) : null}
        </div>
      </Section>
      <div className="jira-import-actions">
        <Button disabled={!ready} loading={busy || creating} onClick={() => void submit()}>
          {way === "new" ? "만들고 다음: 짝짓기" : "다음: 짝짓기"}
        </Button>
      </div>
    </>
  );
}
