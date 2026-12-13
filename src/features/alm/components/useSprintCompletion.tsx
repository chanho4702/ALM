import { useState } from "react";
import type { ReactNode } from "react";
import { Banner, useToast } from "@chanho/react";
import type { CompleteSprintOptions, Issue, Sprint, SprintCompletion } from "../store/types";
import { completeSprint, findIssues, listSprints } from "../store/jiraStore";
import { RANK_SORT } from "../store/issueSearch";
import { UNFINISHED_PREVIEW } from "./SprintCompleteModal";
import "./inlineCreate.css";

/** 완료 결과 문장 — "미완료 3건을 Sprint 4(으)로 이월했습니다 · 새 스프린트 Sprint 4를 자동으로 만들었습니다" */
export function describeCompletion(result: SprintCompletion, sprints: Pick<Sprint, "id" | "name">[]): string {
  const carry = result.carryOver;
  if (!carry) return `${result.name}을(를) 완료했습니다`;
  const name = (id: string | null) => sprints.find((s) => s.id === id)?.name ?? "다음 스프린트";
  const parts: string[] = [];
  if (carry.movedCount === 0) parts.push("미완료 이슈가 없습니다");
  else if (carry.target === "sprint") parts.push(`미완료 ${carry.movedCount}건을 ${name(carry.sprintId)}(으)로 이월했습니다`);
  else parts.push(`미완료 ${carry.movedCount}건을 백로그로 보냈습니다`);
  if (carry.nextSprintAutoCreated && carry.nextSprintId) parts.push(`새 스프린트 ${name(carry.nextSprintId)}을(를) 자동으로 만들었습니다`);
  return parts.join(" · ");
}

export interface UseSprintCompletionOptions {
  projectId: string | undefined;
  /** 완료 뒤 화면 재조회 */
  reload: () => void | Promise<void>;
  /** 결과 배너의 "새 스프린트 보기" — 백로그는 그 스프린트로 스크롤, 보드는 백로그로 이동 */
  onShowSprint: (sprintId: string) => void;
}

/** 완료 확인 중인 스프린트 — 미완료 이슈는 앞의 몇 건만 받고 건수는 서버가 센다 */
export interface PendingCompletion {
  sprint: Sprint;
  unfinished: Issue[];
  unfinishedTotal: number;
}

/**
 * 스프린트 완료 공용 흐름(백로그·보드) — 완료 요청 → 결과 토스트(n건 이월) → 결과 배너(새 스프린트 링크).
 * DS 토스트에 동작 버튼이 없어(ToastOptions = title·description·appearance) "새 스프린트 보기"는 화면 위 배너가 맡는다.
 */
export function useSprintCompletion({ projectId, reload, onShowSprint }: UseSprintCompletionOptions): {
  /** 완료 확인 창을 연다 — 화면에 받은 이슈가 아니라 **스프린트 전체**의 미완료를 서버에 묻는다(보드 필터·상한과 무관) */
  request: (sprint: Sprint) => Promise<void>;
  /** 확인 창에 넘길 값. null이면 닫힘 */
  pending: PendingCompletion | null;
  cancel: () => void;
  complete: (sprint: Sprint, options: CompleteSprintOptions) => Promise<void>;
  notice: ReactNode;
} {
  const toast = useToast();
  const [result, setResult] = useState<{ text: string; nextSprintId: string | null; created: boolean } | null>(null);

  const [pending, setPending] = useState<PendingCompletion | null>(null);

  const request = async (sprint: Sprint) => {
    try {
      const page = await findIssues(
        { projectIds: [sprint.projectId], sprintId: sprint.id, openOnly: true, triage: false },
        { page: 0, size: UNFINISHED_PREVIEW },
        RANK_SORT,
      );
      setPending({ sprint, unfinished: page.items, unfinishedTotal: page.total });
    } catch (error) {
      // 몇 건이 옮겨질지 모르는 채로 완료하게 두지 않는다
      toast({
        title: "미완료 이슈를 불러오지 못했습니다",
        description: error instanceof Error ? error.message : String(error),
        appearance: "danger",
      });
    }
  };

  const complete = async (sprint: Sprint, options: CompleteSprintOptions) => {
    setPending(null);
    try {
      const completion = await completeSprint(sprint.id, options);
      const sprints = projectId ? await listSprints(projectId).catch(() => []) : [];
      const text = describeCompletion(completion, sprints);
      toast({ title: "스프린트를 완료했습니다", description: text, appearance: "success" });
      const carry = completion.carryOver;
      setResult(
        carry
          ? { text: `${sprint.name} 완료 — ${text}`, nextSprintId: carry.nextSprintId, created: carry.nextSprintAutoCreated }
          : null,
      );
    } catch (error) {
      toast({
        title: "스프린트 완료 실패",
        description: error instanceof Error ? error.message : String(error),
        appearance: "danger",
      });
    }
    await reload();
  };

  const notice = result ? (
    <Banner
      variant="info"
      className="sprint-completion-notice"
      onDismiss={() => setResult(null)}
      action={
        result.nextSprintId
          ? {
              label: result.created ? "새 스프린트 보기" : "다음 스프린트 보기",
              onClick: () => {
                onShowSprint(result.nextSprintId!);
                setResult(null);
              },
            }
          : undefined
      }
    >
      {result.text}
    </Banner>
  ) : null;

  return { request, pending, cancel: () => setPending(null), complete, notice };
}
