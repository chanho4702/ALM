import { useRef, useState } from "react";
import type { FormEvent } from "react";
import { Banner, Button, PageHeader, Radio, RadioGroup, Select, TextField } from "@chanho/react";
import { CircleCheck, Cloud, FolderKanban, Server } from "lucide-react";
import { useNavigate } from "react-router";
import { JIRA_IMPORT_BASE } from "../components/SettingsSideNav";
import { ValueWithIcon } from "../components/ValueWithIcon";
import { jiraImport } from "../store/jiraImport";
import type { JiraImportOptions, JiraProbe, JiraSource, JiraSourceKind } from "../store/model/jiraImport";
import { formatCount, messageOf, Section } from "./labels";
import { OptionFields } from "./OptionFields";
import { Stepper } from "./Stepper";

const DEFAULT_OPTIONS: JiraImportOptions = {
  comments: true,
  attachments: true,
  worklogs: true,
  watchers: true,
  securedIssues: false,
};
/** 서버가 한 번에 주는 프로젝트 수 상한 */
const PROBE_LIMIT = 200;

/** 1단계 원본 — 연결을 확인하고 프로젝트를 골라 작업을 만든다. 토큰은 이 화면 상태에만 있다 */
export function NewJob() {
  const navigate = useNavigate();
  const [kind, setKind] = useState<JiraSourceKind>("CLOUD");
  const [baseUrl, setBaseUrl] = useState("");
  const [email, setEmail] = useState("");
  const [token, setToken] = useState("");
  const [probe, setProbe] = useState<JiraProbe | null>(null);
  const [projectKey, setProjectKey] = useState("");
  const [issueCount, setIssueCount] = useState<number | null>(null);
  const [name, setName] = useState("");
  const [options, setOptions] = useState(DEFAULT_OPTIONS);
  const [busy, setBusy] = useState<"probe" | "create" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const generation = useRef(0);

  const source: JiraSource = {
    kind,
    baseUrl: baseUrl.trim(),
    email: kind === "CLOUD" ? email.trim() : null,
    token: token.trim(),
  };
  const complete = source.baseUrl !== "" && source.token !== "" && (kind === "DC" || source.email !== "");

  /** 접속 정보를 고치면 앞서 확인한 결과는 다른 계정의 것이다 — 버린다 */
  const edit = (change: () => void) => {
    change();
    generation.current += 1;
    setProbe(null);
    setProjectKey("");
    setIssueCount(null);
    setError(null);
  };

  const connect = async (event: FormEvent) => {
    event.preventDefault();
    if (!complete || busy) return;
    const mine = ++generation.current;
    setBusy("probe");
    setError(null);
    try {
      const result = await jiraImport.probe(source, null);
      if (mine === generation.current) setProbe(result);
    } catch (e) {
      if (mine === generation.current) setError(messageOf(e));
    } finally {
      setBusy(null);
    }
  };

  const pick = async (key: string) => {
    const mine = ++generation.current;
    setProjectKey(key);
    setIssueCount(null);
    setError(null);
    try {
      const result = await jiraImport.probe(source, key);
      if (mine === generation.current) setIssueCount(result.issueCount);
    } catch (e) {
      if (mine === generation.current) setError(messageOf(e));
    }
  };

  const create = async (event: FormEvent) => {
    event.preventDefault();
    if (!projectKey.trim() || busy) return;
    setBusy("create");
    setError(null);
    try {
      const job = await jiraImport.createJob({
        name: name.trim() || null,
        source,
        projectKey: projectKey.trim().toUpperCase(),
        options,
      });
      setToken("");
      navigate(`${JIRA_IMPORT_BASE}/${job.id}`);
    } catch (e) {
      setError(messageOf(e));
      setBusy(null);
    }
  };

  return (
    <>
      <PageHeader title="새로 가져오기" />
      <Stepper current="source" canOpen={(step) => step === "source"} />
      {error ? <Banner variant="danger">{error}</Banner> : null}

      <form className="jira-import-form" onSubmit={connect} autoComplete="off">
        <Section title="원본 Jira에 연결">
          <RadioGroup
            aria-label="Jira 종류"
            className="jira-import-choices"
            value={kind}
            onValueChange={(value) => edit(() => setKind(value as JiraSourceKind))}
          >
            <Radio value="CLOUD" label={<ValueWithIcon icon={<Cloud size={16} aria-hidden />}>Jira Cloud</ValueWithIcon>} />
            <Radio
              value="DC"
              label={<ValueWithIcon icon={<Server size={16} aria-hidden />}>Jira Data Center(사내 설치)</ValueWithIcon>}
            />
          </RadioGroup>
          <TextField
            label="Jira 주소"
            type="url"
            inputMode="url"
            placeholder={kind === "CLOUD" ? "https://회사.atlassian.net" : "https://jira.회사.example"}
            value={baseUrl}
            onChange={(e) => edit(() => setBaseUrl(e.target.value))}
            description={
              kind === "CLOUD"
                ? "https 주소만 쓸 수 있습니다."
                : "https 주소를 권합니다. http로만 여는 사내 Jira는 운영자가 설치 옵션을 켜야 연결됩니다."
            }
          />
          {kind === "CLOUD" ? (
            <TextField
              label="이메일"
              type="email"
              value={email}
              onChange={(e) => edit(() => setEmail(e.target.value))}
              description="토큰을 만든 Atlassian 계정의 이메일입니다."
            />
          ) : null}
          <TextField
            label={kind === "CLOUD" ? "API 토큰" : "개인 액세스 토큰"}
            type="password"
            autoComplete="new-password"
            value={token}
            onChange={(e) => edit(() => setToken(e.target.value))}
            description={
              kind === "CLOUD"
                ? "Atlassian 계정 설정의 보안에서 만듭니다. 범위를 지정한(scoped) 토큰은 쓸 수 없습니다."
                : "Jira 프로필의 개인 액세스 토큰에서 만듭니다."
            }
          />
          <p className="jira-import-help">
            이 계정이 볼 수 있는 이슈만 가져옵니다. 프로젝트 관리자 계정을 권합니다. 토큰은 암호화해 두었다가 작업이 끝나면
            지웁니다.
          </p>
          <div className="jira-import-actions">
            <Button type="submit" variant={probe ? "secondary" : "primary"} disabled={!complete} loading={busy === "probe"}>
              연결 확인
            </Button>
            {probe ? (
              <span className="jira-import-ok" role="status">
                <CircleCheck size={16} aria-hidden />
                {`${probe.account} 계정으로 연결했습니다`}
              </span>
            ) : null}
          </div>
        </Section>
      </form>

      {probe ? (
        <form className="jira-import-form" onSubmit={create} autoComplete="off">
          <Section title="가져올 프로젝트">
            {probe.projects.length > 0 ? (
              <Select
                label="원본 프로젝트"
                searchable
                placeholder="프로젝트 고르기"
                value={probe.projects.some((p) => p.key === projectKey) ? projectKey : ""}
                options={probe.projects.map((p) => ({
                  value: p.key,
                  label: `${p.name} (${p.key})`,
                  icon: <FolderKanban size={16} aria-hidden />,
                }))}
                onValueChange={(key) => void pick(key)}
              />
            ) : null}
            {probe.projects.length === 0 || probe.projects.length >= PROBE_LIMIT ? (
              <TextField
                label="프로젝트 키 직접 입력"
                value={projectKey}
                onChange={(e) => {
                  generation.current += 1;
                  setIssueCount(null);
                  setProjectKey(e.target.value.toUpperCase());
                }}
                description={
                  probe.projects.length === 0
                    ? "목록을 받지 못했습니다. 이슈 번호 앞의 글자를 적으세요(DEMO-12라면 DEMO)."
                    : "목록에는 200개까지만 나옵니다. 없으면 키를 적으세요(DEMO-12라면 DEMO)."
                }
              />
            ) : null}
            {issueCount !== null ? (
              <p className="jira-import-help" role="status">
                {kind === "CLOUD" ? `이슈 약 ${formatCount(issueCount)}개가 보입니다.` : `이슈 ${formatCount(issueCount)}개가 보입니다.`}
              </p>
            ) : null}
          </Section>
          <Section title="함께 가져올 것">
            <OptionFields value={options} onChange={setOptions} />
          </Section>
          <TextField
            label="작업 이름(선택)"
            value={name}
            maxLength={200}
            onChange={(e) => setName(e.target.value)}
            description="비우면 프로젝트 이름으로 만듭니다."
          />
          <div className="jira-import-actions">
            <Button type="submit" disabled={!projectKey.trim()} loading={busy === "create"}>
              만들고 점검 시작
            </Button>
            <Button type="button" variant="ghost" onClick={() => navigate(JIRA_IMPORT_BASE)}>
              취소
            </Button>
          </div>
          <p className="jira-import-help">점검은 원본을 읽기만 합니다. 실제로 옮기는 것은 5단계 실행에서 시작합니다.</p>
        </form>
      ) : null}
    </>
  );
}
