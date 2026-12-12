import { Checkbox } from "@chanho/react";
import { Clock, Eye, Lock, MessageSquare, Paperclip } from "lucide-react";
import { ValueWithIcon } from "../components/ValueWithIcon";
import type { JiraImportOptions } from "../store/model/jiraImport";

const FIELDS = [
  { key: "comments", label: "댓글", icon: MessageSquare },
  { key: "attachments", label: "첨부 파일", icon: Paperclip },
  { key: "worklogs", label: "작업 기록", icon: Clock },
  { key: "watchers", label: "지켜보는 사람", icon: Eye },
  { key: "securedIssues", label: "보안 수준이 걸린 이슈", icon: Lock },
] as const;

/** 무엇을 함께 가져올까 — 만들 때와 만든 뒤(원본 단계)가 같은 칸을 쓴다 */
export function OptionFields({
  value,
  onChange,
  disabled = false,
}: {
  value: JiraImportOptions;
  onChange: (next: JiraImportOptions) => void;
  disabled?: boolean;
}) {
  return (
    <div className="jira-import-stack">
      <div className="jira-import-choices" role="group" aria-label="함께 가져올 것">
        {FIELDS.map(({ key, label, icon: Icon }) => (
          <Checkbox
            key={key}
            checked={value[key]}
            disabled={disabled}
            onCheckedChange={(checked) => onChange({ ...value, [key]: checked === true })}
            label={<ValueWithIcon icon={<Icon size={16} aria-hidden />}>{label}</ValueWithIcon>}
          />
        ))}
      </div>
      {value.securedIssues ? (
        <p className="jira-import-warn" role="status">
          WorkTrack에는 이슈별 보안이 없습니다. 가져오면 대상 프로젝트의 구성원 모두가 보게 됩니다.
        </p>
      ) : null}
    </div>
  );
}
