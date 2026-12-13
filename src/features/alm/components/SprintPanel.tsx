import { InlineIssueCreate } from "./InlineIssueCreate";
import type { ReactNode } from "react";
import { Check, MoreHorizontal, Trash2 } from "lucide-react";
import { useDroppable } from "@dnd-kit/core";
import { SortableContext, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { Badge, Button, Dropdown, Lozenge } from "@chanho/react";
import type { EstimationGroup, Issue, Sprint, User, WorkflowStatus } from "../store/types";
import { IssueTypeGlyph } from "./IssueTypeGlyph";
import { PriorityGlyph } from "./PriorityGlyph";
import { StatusGlyph } from "./StatusGlyph";
import { ValueWithIcon } from "./ValueWithIcon";
import {
  priorityAppearance,
  priorityName,
  estimateSummary,
  formatPlannedRange,
  statusAppearance,
  statusName,
} from "./labels";
import { usePriorities } from "./usePriorities";
import { UserAvatar } from "./UserAvatar";
import { IssueFlagMark } from "./IssueCard";

/** 이슈를 옮길 수 있는 대상. sprintId null = 백로그 */
export interface MoveTarget {
  sprintId: string | null;
  label: string; // "백로그" | "Sprint 2" ...
}

export interface BacklogIssueRowProps {
  issue: Issue;
  /** 담당자. 미지정이면 undefined → 아바타 생략 */
  assignee?: User;
  /** 프로젝트의 해석된 워크플로 상태 (이름/색 표시용) */
  statuses?: WorkflowStatus[];
  moveTargets: MoveTarget[];
  onMove: (issue: Issue, sprintId: string | null) => void;
  onDelete: (issue: Issue) => void;
  onOpen: (key: string) => void;
  /** 다중 선택에 들어 있다(⌘/Shift 클릭·x) */
  selected?: boolean;
}

/** 백로그/스프린트 패널 공용 이슈 행. 행 클릭 = 상세 모달, 우측 ⋯ = Dropdown 액션 */
export function BacklogIssueRow({
  issue,
  assignee,
  statuses,
  moveTargets,
  onMove,
  onDelete,
  onOpen,
  selected = false,
}: BacklogIssueRowProps) {
  const priorities = usePriorities();
  return (
    // 행 안에 Dropdown 버튼이 중첩되므로 <button>이 아니라 role="button"으로 (button-in-button 방지)
    // Space는 미리보기 토글(리니어 Peek) 몫이라 행을 여는 키는 Enter만이다 — useIssueInteractions
    <div
      className={selected ? "backlog-row is-selected" : "backlog-row"}
      role="button"
      tabIndex={0}
      data-issue-key={issue.key}
      aria-keyshortcuts="Enter Space"
      onClick={() => onOpen(issue.key)}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          onOpen(issue.key);
        }
      }}
    >
      {selected ? (
        <span className="issue-selected-mark">
          <Check size={12} aria-hidden />
          <span className="visually-hidden">선택됨</span>
        </span>
      ) : null}
      <IssueTypeGlyph type={issue.type} />
      <span className="backlog-row-key">{issue.key}</span>
      <span className="backlog-row-title">{issue.title}</span>
      {issue.flagged ? <IssueFlagMark /> : null}
      {issue.storyPoints !== null && issue.storyPoints !== undefined ? (
        <span className="issue-points" aria-label={`스토리 포인트 ${issue.storyPoints}`} title={`스토리 포인트 ${issue.storyPoints}`}>
          {issue.storyPoints}
        </span>
      ) : null}
      <span className="status-cell">
        <StatusGlyph status={issue.status} statuses={statuses} variant="icon" />
        <Lozenge appearance={statusAppearance(statuses, issue.status)}>
          {statusName(statuses, issue.status)}
        </Lozenge>
      </span>
      {/* 이름은 Lozenge가 갖는다 — 아이콘은 색·모양만 거든다(중복 낭독 방지) */}
      <ValueWithIcon
        icon={<PriorityGlyph defs={priorities} priority={issue.priority} size={14} variant="icon" />}
      >
        <Lozenge appearance={priorityAppearance(priorities, issue.priority)}>
          {priorityName(priorities, issue.priority)}
        </Lozenge>
      </ValueWithIcon>
      {assignee ? <UserAvatar user={assignee} size="small" /> : null}
      {/*
        Dropdown 전체를 stopPropagation 래퍼로 감싼다.
        React Portal은 실제 DOM 위치와 무관하게 "렌더 트리(fiber)" 기준으로 합성 이벤트가 버블링된다
        (https://react.dev/reference/react-dom/createPortal#rendering-to-a-different-part-of-the-dom-tree).
        Radix DropdownMenu.Content/Item은 document.body에 Portal로 렌더되지만 fiber 상으로는
        여전히 이 <Dropdown>의 자식이므로, 메뉴 항목 클릭 이벤트가 이 span → 상위 .backlog-row
        div까지 버블링해 onOpen(행 클릭 = 모달 열기)이 잘못 실행된다.
        트리거 Button의 onClick stopPropagation만으로는 트리거 버튼 자체 클릭만 막을 뿐, 실제
        DOM 트리에서 별도 서브트리인 Portal 메뉴 항목 클릭까지는 막지 못한다 — 그래서 fiber
        조상인 이 span에서 한 번 더 막아야 한다.
      */}
      <span onClick={(e) => e.stopPropagation()}>
        <Dropdown
          trigger={
            <Button variant="subtle" size="small" iconOnly aria-label={`${issue.key} 액션`}>
              <MoreHorizontal size={16} />
            </Button>
          }
          items={[
            // 현재 위치는 이동 대상에서 제외 (백로그 이슈면 "백로그로 이동" 없음)
            ...moveTargets
              .filter((target) => target.sprintId !== issue.sprintId)
              .map((target) => ({
                label: `${target.label}로 이동`,
                onSelect: () => onMove(issue, target.sprintId),
              })),
            { label: "삭제", danger: true, onSelect: () => onDelete(issue) },
          ]}
        />
      </span>
    </div>
  );
}

/**
 * useSortable 래퍼 — DragOverlay에는 래핑 없는 BacklogIssueRow를 쓴다
 * (같은 id로 useSortable을 두 번 등록하면 안 되기 때문, SortableIssueCard와 동일 패턴).
 */
export function SortableBacklogRow(props: BacklogIssueRowProps) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: props.issue.id,
  });
  return (
    <div
      ref={setNodeRef}
      style={{
        transform: CSS.Transform.toString(transform),
        transition,
        opacity: isDragging ? 0.4 : undefined,
      }}
      {...attributes}
      {...listeners}
    >
      <BacklogIssueRow {...props} />
    </div>
  );
}

/** 패널의 드롭 영역 — droppable id는 "backlog" 또는 sprintId (resolveBacklogMove 입력) */
export function BacklogDropZone({
  panelId,
  issueIds,
  children,
}: {
  panelId: string;
  issueIds: string[];
  children: ReactNode;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: panelId });
  return (
    <SortableContext items={issueIds} strategy={verticalListSortingStrategy}>
      <div
        ref={setNodeRef}
        className={isOver ? "sprint-panel-issues is-over" : "sprint-panel-issues"}
      >
        {children}
      </div>
    </SortableContext>
  );
}

/**
 * 패널 계획 합계 — 스프린트 패널과 백로그 패널이 같은 표기를 공유한다.
 * 미입력이 없으면 그 칩은 렌더하지 않는다(잡음 제거).
 */
export function PanelEstimateSummary({ issues }: { issues: Issue[] }) {
  const { totalHours, missing, totalPoints, unpointed } = estimateSummary(issues);
  return (
    <>
      {/* 스토리 포인트(V30)는 하나라도 추정된 이슈가 있을 때만 — 시간 추정만 쓰는 팀의 머리글을 어지럽히지 않는다 */}
      {unpointed < issues.length ? (
        <span className="sprint-panel-estimate" aria-label={`스토리 포인트 합계 ${totalPoints}`}>
          {`포인트 ${totalPoints}`}
          {unpointed > 0 ? ` · 미추정 ${unpointed}건` : ""}
        </span>
      ) : null}
      <span className="sprint-panel-estimate">예상 {totalHours}h</span>
      {missing > 0 ? <span className="sprint-panel-estimate">미입력 {missing}건</span> : null}
    </>
  );
}

export interface SprintPanelProps {
  /** 패널 끝 인라인 만들기(Linear) — 제목만으로 이 스프린트에 만든다. 성공이면 true */
  onCreateIssue?: (sprint: Sprint, title: string, idempotencyKey: string) => Promise<boolean>;
  sprint: Sprint;
  /** 이 스프린트의 이슈 (order 오름차순) */
  issues: Issue[];
  /** 서버에 더 있지만 받지 않은 이슈 수(상한). 0이면 다 받았다 */
  hiddenCount?: number;
  /** 서버가 센 추정 합계 — 덜 받았을 때만 쓴다 */
  estimates?: EstimationGroup;
  /** 덜 받았을 때 나머지를 볼 곳(이슈 목록) 링크 */
  moreLink?: ReactNode;
  /** userId → 사용자 (아바타·프로필 사진용) */
  usersById: Record<string, User>;
  /** 프로젝트의 해석된 워크플로 상태 */
  statuses?: WorkflowStatus[];
  moveTargets: MoveTarget[];
  onStart: (sprint: Sprint) => void;
  onComplete: (sprint: Sprint) => void;
  /** 계획 메타(이름·목표·기간) 편집 열기 */
  onEditPlan: (sprint: Sprint) => void;
  /** 스프린트 삭제(F-10) — 프로젝트 관리자에게만 넘긴다. 없으면 ⋯ 메뉴가 없다 */
  onDeleteSprint?: (sprint: Sprint) => void;
  onMove: (issue: Issue, sprintId: string | null) => void;
  onDelete: (issue: Issue) => void;
  onOpen: (key: string) => void;
  /** 다중 선택된 이슈 id */
  selectedIds?: ReadonlySet<string>;
}

/** 덜 받은 패널의 합계 — 받은 이슈로 더하면 틀리므로 서버가 센 값만 쓴다. 못 읽었으면 내지 않는다 */
export function ServerEstimateSummary({ group, openOnly = false }: { group?: EstimationGroup; openOnly?: boolean }) {
  if (!group) return null;
  const round = (value: number) => Math.round(value * 10) / 10;
  const points = round(group.storyPoints - (openOnly ? group.completedStoryPoints : 0));
  const hours = round(group.estimateHours - (openOnly ? group.completedEstimateHours : 0));
  return (
    <>
      {group.unestimatedCount < group.issueCount ? (
        <span className="sprint-panel-estimate" aria-label={`스토리 포인트 합계 ${points}`}>
          {`포인트 ${points}`}
        </span>
      ) : null}
      <span className="sprint-panel-estimate">예상 {hours}h</span>
    </>
  );
}

/** planned/active 스프린트 패널 — planned엔 시작 Button, active엔 완료 Button (스펙 §4) */
export function SprintPanel({
  sprint,
  issues,
  hiddenCount = 0,
  estimates,
  moreLink,
  usersById,
  statuses,
  moveTargets,
  onStart,
  onComplete,
  onEditPlan,
  onDeleteSprint,
  onMove,
  onDelete,
  onOpen,
  selectedIds,
  onCreateIssue,
}: SprintPanelProps) {
  const period = formatPlannedRange(sprint.plannedStart, sprint.plannedEnd);
  return (
    <section className="sprint-panel" aria-label={sprint.name} id={`sprint-${sprint.id}`}>
      <header className="sprint-panel-header">
        <h3>{sprint.name}</h3>
        {period ? <span className="sprint-panel-period">{period}</span> : null}
        <Badge appearance={sprint.state === "active" ? "brand" : "neutral"}>{issues.length + hiddenCount}</Badge>
        {hiddenCount > 0 ? <ServerEstimateSummary group={estimates} /> : <PanelEstimateSummary issues={issues} />}
        {/* 액션 둘을 한 그룹으로 — 머리글 메타와 버튼 사이가 벌어지지 않게 (지라 백로그) */}
        <div className="sprint-panel-actions">
          <Button
            variant="subtle"
            size="small"
            aria-label={`${sprint.name} 계획 수정`}
            onClick={() => onEditPlan(sprint)}
          >
            계획 수정
          </Button>
          {sprint.state === "planned" ? (
            <Button size="small" onClick={() => onStart(sprint)}>
              스프린트 시작
            </Button>
          ) : null}
          {sprint.state === "active" ? (
            <Button size="small" variant="secondary" onClick={() => onComplete(sprint)}>
              스프린트 완료
            </Button>
          ) : null}
          {onDeleteSprint ? (
            <Dropdown
              trigger={
                <Button variant="subtle" size="small" iconOnly aria-label={`${sprint.name} 메뉴`}>
                  <MoreHorizontal size={16} />
                </Button>
              }
              items={[
                {
                  label: "스프린트 삭제",
                  description: sprint.state === "planned" ? "이슈는 백로그 맨 위로 돌아갑니다" : "예정 스프린트만 삭제할 수 있습니다",
                  icon: <Trash2 size={14} />,
                  danger: true,
                  disabled: sprint.state !== "planned",
                  onSelect: () => onDeleteSprint(sprint),
                },
              ]}
            />
          ) : null}
        </div>
      </header>
      {sprint.goal ? <p className="sprint-panel-goal">{sprint.goal}</p> : null}
      <BacklogDropZone panelId={sprint.id} issueIds={issues.map((i) => i.id)}>
        {issues.map((issue) => (
          <SortableBacklogRow
            key={issue.id}
            issue={issue}
            assignee={issue.assigneeId ? usersById[issue.assigneeId] : undefined}
            statuses={statuses}
            moveTargets={moveTargets}
            onMove={onMove}
            onDelete={onDelete}
            onOpen={onOpen}
            selected={selectedIds?.has(issue.id) ?? false}
          />
        ))}
        {issues.length + hiddenCount === 0 ? <p className="sprint-panel-empty">이슈가 없습니다</p> : null}
      </BacklogDropZone>
      {hiddenCount > 0 ? (
        <p className="sprint-panel-more" role="status">
          {`전체 ${(issues.length + hiddenCount).toLocaleString()}개 중 ${issues.length.toLocaleString()}개 표시`} {moreLink}
        </p>
      ) : null}
      {onCreateIssue && sprint.state !== "done" ? (
        <InlineIssueCreate where={sprint.name} onCreate={(title, idempotencyKey) => onCreateIssue(sprint, title, idempotencyKey)} />
      ) : null}
    </section>
  );
}
