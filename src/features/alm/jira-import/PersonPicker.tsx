import { useEffect, useRef, useState } from "react";
import { Button, Popover, TextField } from "@chanho/react";
import { UserRoundX } from "lucide-react";
import { UserAvatar } from "../components/UserAvatar";
import { listUsers } from "../store/jiraStore";
import type { User } from "../store/types";
import { messageOf } from "./labels";

const SEARCH_DEBOUNCE_MS = 250;
const SHOWN = 20;

/** 구성원 고르기 — 이름·이메일을 서버에서 찾는다. 검색어가 없으면 서버가 전원을 주므로(사진까지 받는다) 부르지 않는다 */
export function PersonPicker({
  sourceName,
  selectedName,
  disabled,
  onPick,
}: {
  sourceName: string;
  /** 지금 짝 — 없으면 원래 이름으로 남는다 */
  selectedName: string | null;
  disabled: boolean;
  /** null = 짝을 비운다(원래 이름으로 둔다) */
  onPick: (userId: string | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [users, setUsers] = useState<User[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const q = query.trim();
  useEffect(() => {
    setUsers(null);
    setError(null);
    if (!open || q === "") return;
    let alive = true;
    const timer = setTimeout(() => {
      listUsers({ q }).then(
        (rows) => alive && setUsers(rows),
        (e) => alive && setError(messageOf(e)),
      );
    }, SEARCH_DEBOUNCE_MS);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [open, q]);

  const pick = (id: string | null) => {
    setOpen(false);
    onPick(id);
  };

  return (
    <Popover
      open={open}
      onOpenChange={setOpen}
      label={`${sourceName}의 짝 고르기`}
      initialFocusRef={inputRef}
      className="jira-import-person-popover"
      trigger={
        <Button
          variant="secondary"
          fullWidth
          className="jira-import-person"
          aria-label={`${sourceName}의 짝: ${selectedName ?? "원래 이름으로 둠"}`}
          disabled={disabled}
          iconBefore={selectedName ? <UserAvatar name={selectedName} size="small" /> : <UserRoundX size={16} aria-hidden />}
        >
          {selectedName ?? "원래 이름으로 둠"}
        </Button>
      }
    >
      <TextField ref={inputRef} label="구성원 찾기" placeholder="이름이나 이메일" value={query} onChange={(e) => setQuery(e.target.value)} />
      {q === "" ? (
        <p className="jira-import-help">이름이나 이메일을 적으면 찾습니다.</p>
      ) : error ? (
        <p className="jira-import-warn" role="alert">
          {error}
        </p>
      ) : (
        <ul className="jira-import-person-list" aria-label="구성원" aria-busy={users === null}>
          {users?.slice(0, SHOWN).map((user) => (
            <li key={user.id}>
              <button type="button" onClick={() => pick(user.id)}>
                <UserAvatar user={user} size="small" />
                {user.name}
              </button>
            </li>
          ))}
        </ul>
      )}
      {users && users.length === 0 && !error ? <p className="jira-import-help">찾는 사람이 없습니다.</p> : null}
      {users && users.length > SHOWN ? <p className="jira-import-help">더 있습니다. 이름을 더 적어 좁히세요.</p> : null}
      {selectedName ? (
        <Button variant="ghost" size="small" iconBefore={<UserRoundX size={16} aria-hidden />} onClick={() => pick(null)}>
          원래 이름으로 두기
        </Button>
      ) : null}
    </Popover>
  );
}
