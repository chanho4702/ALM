import { useState } from "react";
import type { FormEvent } from "react";
import { Banner, Button, TextField } from "@chanho/react";
import { jiraImport } from "../store/jiraImport";
import type { JiraImportJob } from "../store/model/jiraImport";
import { messageOf, Section } from "./labels";

/** 원본 토큰 다시 넣기 — 작업이 끝나면 서버가 토큰을 지우고, 만료되면 작업이 멈춘다 */
export function TokenForm({ job, onSaved }: { job: JiraImportJob; onSaved: (job: JiraImportJob) => void }) {
  const [email, setEmail] = useState("");
  const [token, setToken] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (!token.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      const next = await jiraImport.setCredentials(job.id, email.trim() || null, token.trim());
      setToken("");
      onSaved(next);
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={save} autoComplete="off">
      <Section title="원본 토큰 다시 넣기">
        <p className="jira-import-text">
          {job.hasToken
            ? "토큰이 만료됐거나 바뀌었으면 새 토큰으로 바꿉니다."
            : "작업이 끝나거나 취소되면 토큰을 지웁니다. 다시 가져오려면 토큰을 넣어 주세요."}
        </p>
        {error ? <Banner variant="danger">{error}</Banner> : null}
        {job.sourceKind === "CLOUD" ? (
          <TextField
            label="이메일(선택)"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            description="비우면 처음에 넣은 이메일을 그대로 씁니다."
          />
        ) : null}
        <TextField
          label={job.sourceKind === "CLOUD" ? "API 토큰" : "개인 액세스 토큰"}
          type="password"
          autoComplete="new-password"
          value={token}
          onChange={(e) => setToken(e.target.value)}
        />
        <div className="jira-import-actions">
          <Button type="submit" variant="secondary" disabled={!token.trim()} loading={busy}>
            확인하고 저장
          </Button>
        </div>
      </Section>
    </form>
  );
}
