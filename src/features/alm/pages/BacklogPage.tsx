import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent } from "react";
import { Link, useLocation, useParams } from "react-router";
import { Plus } from "lucide-react";
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  closestCorners,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import type { DragEndEvent, DragStartEvent } from "@dnd-kit/core";
import { Badge, Button, ConfirmDialog, EmptyState, TextField, useToast } from "@chanho/react";
import type { Issue, Sprint, User, WorkflowStatus } from "../store/types";
import {
  createIssue,
  createSprint,
  deleteIssue,
  deleteSprint,
  getMyProjectRole,
  listSprints,
  listUsers,
  rankIssue,
  startSprint,
  updateIssue,
  updateSprint,
} from "../store/jiraStore";
import { useIssueModal } from "../components/useIssueModal";
import {
  BacklogDropZone,
  BacklogIssueRow,
  PanelEstimateSummary,
  ServerEstimateSummary,
  SortableBacklogRow,
  SprintPanel,
} from "../components/SprintPanel";
import { SprintEditModal } from "../components/SprintEditModal";
import type { SprintPlanDraft } from "../components/SprintEditModal";
import { errorStatus, isDuplicateSubmit } from "../store/mapping";
import { SprintCompleteModal } from "../components/SprintCompleteModal";
import type { MoveTarget } from "../components/SprintPanel";
import {
  statusKind,
} from "../components/labels";
import { BACKLOG_PAGE_SIZE } from "../store/issueSearch";
import { type BacklogData, loadBacklog, loadNextBacklogPage, nextHiddenIssueId, openSprints } from "./backlogData";
import { BACKLOG_PANEL, resolveBacklogMove } from "./backlogDnd";
import { BulkEditModal } from "../components/BulkEditModal";
import { SelectionBar } from "../components/SelectionBar";
import { usePriorities } from "../components/usePriorities";
import { useIssueActions } from "../components/useIssueActions";
import { useIssueInteractions } from "../components/useIssueInteractions";
import { BacklogSkeleton } from "../components/Skeletons";
import { useSprintCompletion } from "../components/useSprintCompletion";
import { useRealtimeIssueSync } from "../components/realtime/ProjectRealtime";

export function BacklogPage() {
  const { projectId } = useParams();
  const [loading, setLoading] = useState(true);
  /** 첫 로드 실패 — 빈 백로그로 보이지 않게 따로 그린다 */
  const [loadFailed, setLoadFailed] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  /** 패널 키 → 서버에 더 있지만 받지 않은 건수(ALM-2) */
  const [hidden, setHidden] = useState<BacklogData["hidden"]>({});
  const [estimates, setEstimates] = useState<BacklogData["estimates"]>({});
  const [labelOptions, setLabelOptions] = useState<string[]>([]);
  /** 백로그 구역에서 받을 수 — "더 보기"로 늘리고, 다시 읽을 때도 유지한다 */
  const backlogLimit = useRef(BACKLOG_PAGE_SIZE);
  /** 늦게 온 응답(이전 프로젝트·이전 읽기)이 최신 화면을 덮지 않게 */
  const generation = useRef(0);
  /** 전체 읽기가 도는 중 — 그 사이의 "더 보기"는 이어 붙이지 않고 늘린 수로 다시 읽는다 */
  const refreshing = useRef(0);
  const loadedProject = useRef<string | null>(null);
  const [sprints, setSprints] = useState<Sprint[]>([]);
  const [issues, setIssues] = useState<Issue[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [statuses, setStatuses] = useState<WorkflowStatus[]>([]);
  const [newTitle, setNewTitle] = useState("");
  /** 백로그 하단 인라인 생성 열림 여부 — 보드 컬럼 생성과 같은 토글 */
  const [creating, setCreating] = useState(false);
  const [activeIssue, setActiveIssue] = useState<Issue | null>(null);
  const [editingSprint, setEditingSprint] = useState<Sprint | null>(null);
  /** 스프린트 계획 저장 충돌(409) — 모달과 초안은 그대로 두고 사용자가 해소 방법을 고른다 */
  const [sprintConflict, setSprintConflict] = useState(false);
  /** 계획 저장 중 — 모달 입력을 잠가 저장 완료(모달 닫힘)로 그 사이 입력을 잃지 않게 한다 */
  const [sprintSaving, setSprintSaving] = useState(false);
  /** 스프린트 삭제(F-10)는 프로젝트 관리자만 — 서버도 403으로 막는다 */
  const [isProjectAdmin, setIsProjectAdmin] = useState(false);
  const [deletingSprint, setDeletingSprint] = useState<Sprint | null>(null);
  const toast = useToast();

  // 행 클릭(상세)과 드래그 구분: 5px 이상 움직여야 드래그 시작
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }));

  /** 화면 다시 읽기. 읽은 값을 돌려준다(실패했거나 더 새 읽기에 밀리면 null) */
  const refresh = useCallback(async (): Promise<BacklogData | null> => {
    if (!projectId) return null;
    const mine = ++generation.current;
    refreshing.current += 1;
    try {
      const data = await loadBacklog(projectId, backlogLimit.current);
      if (mine !== generation.current) return null;
      loadedProject.current = projectId;
      setSprints(data.sprints);
      setIssues(data.issues);
      setStatuses(data.statuses);
      setHidden(data.hidden);
      setEstimates(data.estimates);
      setLabelOptions(data.labels);
      setLoadFailed(false);
      setLoading(false);
      return data;
    } catch (error) {
      if (mine !== generation.current) return null;
      setLoading(false);
      // 이미 그린 목록은 그대로 두고 알린다 — 처음부터 못 읽었을 때만 오류 화면
      if (loadedProject.current === projectId) {
        toast({
          title: "백로그를 다시 불러오지 못했습니다",
          description: error instanceof Error ? error.message : String(error),
          appearance: "danger",
        });
      } else {
        setLoadFailed(true);
      }
      return null;
    } finally {
      refreshing.current -= 1;
    }
  }, [projectId, toast]);
  const reload = useCallback(async () => {
    await refresh();
  }, [refresh]);

  useEffect(() => {
    setLoading(true); // projectId 전환 시 이전 프로젝트 잔상 방지
    setLoadFailed(false);
    loadedProject.current = null;
    backlogLimit.current = BACKLOG_PAGE_SIZE;
    void listUsers().then(setUsers);
    void reload();
  }, [reload]);

  const showMore = async () => {
    if (!projectId) return;
    const loaded = backlogIssues.map((issue) => issue.id);
    const before = backlogLimit.current;
    const mine = generation.current;
    backlogLimit.current = (Math.floor(loaded.length / BACKLOG_PAGE_SIZE) + 1) * BACKLOG_PAGE_SIZE;
    setLoadingMore(true);
    try {
      const added = refreshing.current > 0 ? null : await loadNextBacklogPage(projectId, loaded, backlogTotal);
      if (mine !== generation.current) return; // 그 사이 시작한 전체 읽기가 늘린 수로 읽는다
      if (!added) {
        await refresh();
        return;
      }
      setIssues((list) => {
        const have = new Set(list.map((issue) => issue.id));
        return [...list, ...added.filter((issue) => !have.has(issue.id))];
      });
      setHidden((prev) => ({ ...prev, [BACKLOG_PANEL]: backlogTotal - loaded.length - added.length }));
      setLabelOptions((prev) => [...new Set([...prev, ...added.flatMap((issue) => issue.labels)])].sort());
    } catch (error) {
      if (mine !== generation.current) return;
      backlogLimit.current = before;
      toast({
        title: "백로그를 더 불러오지 못했습니다",
        description: error instanceof Error ? error.message : String(error),
        appearance: "danger",
      });
    } finally {
      setLoadingMore(false);
    }
  };

  useEffect(() => {
    if (!projectId) return;
    let alive = true;
    void getMyProjectRole(projectId).then(
      (role) => {
        if (alive) setIsProjectAdmin(role === "admin");
      },
      () => {
        if (alive) setIsProjectAdmin(false);
      },
    );
    return () => {
      alive = false;
    };
  }, [projectId]);

  const { openIssue, issueModal } = useIssueModal(reload);

  // 보드의 "새 스프린트 보기"(#sprint-<id>) — 그려진 뒤 그 패널로 스크롤
  const { hash } = useLocation();
  useEffect(() => {
    if (loading || !hash.startsWith("#sprint-")) return;
    document.getElementById(hash.slice(1))?.scrollIntoView?.({ block: "start" });
  }, [loading, hash]);

  // 실시간 동기화 — 남의 변경은 그 행만 다시 읽어 갈아 끼우고 하이라이트, 순서·스프린트 신호는 다시 읽는다
  const openSprintIds = useMemo(() => new Set(openSprints(sprints).map((s) => s.id)), [sprints]);
  useRealtimeIssueSync({
    issues,
    setIssues,
    reload,
    // 완료된 스프린트의 이슈와 끝난 백로그 이슈는 이 화면에 없다
    belongs: (issue) =>
      !issue.triageState &&
      (issue.sprintId === null ? statusKind(statuses, issue.status) !== "complete" : openSprintIds.has(issue.sprintId)),
    partial: Object.values(hidden).some((count) => count > 0),
    groupOf: (issue) => issue.sprintId ?? BACKLOG_PANEL,
    // 덜 받은 패널의 머리글 합계는 서버 값이다 — 추정치나 완료 여부가 바뀌면 다시 읽는다
    totalsOf: (issue) =>
      (hidden[issue.sprintId ?? BACKLOG_PANEL] ?? 0) > 0
        ? JSON.stringify([issue.estimateHours, issue.storyPoints, statusKind(statuses, issue.status) === "complete"])
        : "",
  });

  /** 스프린트 완료(V39) — 결과 토스트 + 상단 배너(새 스프린트 보기 → 그 패널로 스크롤) */
  const completion = useSprintCompletion({
    projectId,
    reload,
    onShowSprint: (sprintId) =>
      setTimeout(() => document.getElementById(`sprint-${sprintId}`)?.scrollIntoView?.({ block: "start", behavior: "smooth" }), 0),
  });

  /** 스프린트 패널 인라인 만들기(Linear) — 제목만, 그 스프린트로 */
  const createInSprint = async (sprint: Sprint, title: string, idempotencyKey: string): Promise<boolean> => {
    if (!projectId) return false;
    try {
      const created = await createIssue({ projectId, title, sprintId: sprint.id, idempotencyKey });
      toast({ title: `${created.key}를 ${sprint.name}에 만들었습니다`, appearance: "success" });
      await reload();
      return true;
    } catch (error) {
      // 409 이중 제출은 첫 요청이 처리한다 — 실패로 알리지 않는다(N10)
      if (!isDuplicateSubmit(error)) toast({ title: "이슈 생성 실패", description: error instanceof Error ? error.message : String(error), appearance: "danger" });
      return false;
    }
  };

  /** userId → 사용자. 행·카드 아바타가 프로필 사진을 여기서 읽는다 */
  const usersById = useMemo(() => Object.fromEntries(users.map((u) => [u.id, u])), [users]);

  // done 스프린트는 패널을 만들지 않는다 — active 먼저, planned 다음 (스펙 §4)
  const visibleSprints = useMemo(() => openSprints(sprints), [sprints]);

  const moveTargets: MoveTarget[] = useMemo(
    () => [
      { sprintId: null, label: "백로그" },
      ...visibleSprints.map((s) => ({ sprintId: s.id, label: s.name })),
    ],
    [visibleSprints],
  );

  // 서버가 완료 이슈를 빼고 주지만, 화면에서 방금 완료로 바꾼 행도 바로 사라지게 같은 규칙을 건다
  const backlogIssues = useMemo(
    () => issues.filter((i) => i.sprintId === null && statusKind(statuses, i.status) !== "complete"),
    [issues, statuses],
  );
  const hiddenIn = (panelKey: string) => hidden[panelKey] ?? 0;
  const sprintTotal = (sprintId: string) => issues.filter((i) => i.sprintId === sprintId).length + hiddenIn(sprintId);
  const backlogTotal = backlogIssues.length + hiddenIn(BACKLOG_PANEL);

  // 웨이브 B — 다중 선택·우클릭 메뉴·미리보기·속성 단축키·명령 팔레트 범위(useIssueInteractions).
  // 순서는 보이는 대로: 진행 중 → 예정 스프린트 패널, 마지막에 백로그
  const priorities = usePriorities();
  const orderedIssues = useMemo(
    () => [
      ...visibleSprints.flatMap((sprint) => issues.filter((issue) => issue.sprintId === sprint.id)),
      ...backlogIssues,
    ],
    [issues, backlogIssues, visibleSprints],
  );
  const [bulkOpen, setBulkOpen] = useState(false);
  const { actions: issueActions, dialogs: issueActionDialogs } = useIssueActions({ setIssues, reload, statuses });
  const interactions = useIssueInteractions({
    source: "backlog",
    projectId,
    issues: orderedIssues,
    options: { statuses, users, priorities, labels: labelOptions },
    actions: issueActions,
    openIssue,
    sprints,
  });

  /** 패널 키 → order순 이슈 id 배열 (resolveBacklogMove 입력) */
  const panels = useMemo(() => {
    const map: Record<string, string[]> = {
      [BACKLOG_PANEL]: backlogIssues.map((i) => i.id),
    };
    for (const sprint of visibleSprints) {
      map[sprint.id] = issues.filter((i) => i.sprintId === sprint.id).map((i) => i.id);
    }
    return map;
  }, [issues, backlogIssues, visibleSprints]);

  /** 옮기거나 만든 이슈가 지금 보이는 범위 밖이면 어디 있는지 알린다 — 사라진 것처럼 보이지 않게 */
  const explainIfNotShown = (issue: Issue, data: BacklogData | null) => {
    if (!data || data.issues.some((i) => i.id === issue.id)) return;
    toast({
      title:
        statusKind(data.statuses, issue.status) === "complete"
          ? `${issue.key}은(는) 완료된 이슈라 백로그에 나오지 않습니다`
          : `${issue.key}은(는) 목록 뒤쪽에 있어 '더 보기'를 눌러야 보입니다`,
    });
  };

  const handleDragStart = (event: DragStartEvent) => {
    setActiveIssue(issues.find((i) => i.id === event.active.id) ?? null);
  };

  const handleDragEnd = async (event: DragEndEvent) => {
    setActiveIssue(null);
    const { active, over } = event;
    if (!over) return;
    const target = resolveBacklogMove(String(active.id), String(over.id), panels);
    if (!target || !projectId) return;
    const moving = issues.find((i) => i.id === active.id);
    const panelKey = target.sprintId ?? BACKLOG_PANEL;
    try {
      // 덜 받은 패널의 보이는 끝 — 안 보이는 다음 이슈 앞에 놓는다
      const beforeId =
        target.beforeId ??
        (hiddenIn(panelKey) > 0
          ? await nextHiddenIssueId(projectId, panelKey, panels[panelKey], String(active.id))
          : undefined);
      await rankIssue(String(active.id), { ...target, beforeId }); // 빈번한 조작이라 성공 toast는 생략
    } catch (error) {
      toast({
        title: "이슈 이동 실패",
        description: error instanceof Error ? error.message : String(error),
        appearance: "danger",
      });
      await reload();
      return;
    }
    const data = await refresh();
    if (moving && target.sprintId === null) explainIfNotShown(moving, data);
  };

  /** 스토어 액션 공통 래퍼: 성공/도메인 에러 Toast, 끝나면 항상 재조회 (스펙 §5) */
  const run = async (failTitle: string, successTitle: string, action: () => Promise<unknown>) => {
    let succeeded = false;
    try {
      await action();
      succeeded = true;
      toast({ title: successTitle, appearance: "success" });
    } catch (error) {
      toast({
        title: failTitle,
        description: error instanceof Error ? error.message : String(error),
        appearance: "danger",
      });
    }
    const data = await refresh();
    return succeeded ? data : null;
  };

  const handleCreateIssue = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    let created: Issue | null = null;
    const data = await run("이슈 생성 실패", "이슈를 생성했습니다", async () => {
      if (!projectId) throw new Error("프로젝트를 찾을 수 없습니다");
      created = await createIssue({ projectId, title: newTitle }); // sprintId 생략 = 백로그로 생성
      setNewTitle(""); // 성공했을 때만 입력 초기화
      setCreating(false); // 보드 컬럼 인라인 생성과 같은 패턴 — 성공하면 닫는다
    });
    if (created) explainIfNotShown(created, data);
  };

  /** 계획 저장 — 모달을 연 때 본 버전(또는 해소 시 다시 읽은 최신 버전)으로 보낸다 */
  const saveSprintPlan = async (sprint: Sprint, patch: Partial<SprintPlanDraft>, version: number) => {
    setSprintSaving(true);
    try {
      await saveSprintPlanUnlocked(sprint, patch, version);
    } finally {
      setSprintSaving(false);
    }
  };

  const saveSprintPlanUnlocked = async (sprint: Sprint, patch: Partial<SprintPlanDraft>, version: number) => {
    try {
      await updateSprint(sprint.id, patch, version);
      // 성공했을 때만 닫는다 — 거부(기간 역전·버전 충돌)당한 초안을 삼키지 않기 위해.
      setEditingSprint(null);
      setSprintConflict(false);
      toast({ title: "스프린트를 수정했습니다", appearance: "success" });
    } catch (error) {
      if (errorStatus(error) === 409) {
        setSprintConflict(true);
        return;
      }
      toast({
        title: "스프린트 수정 실패",
        description: error instanceof Error ? error.message : String(error),
        appearance: "danger",
      });
    }
    await reload();
  };

  const touchedPlan = (snapshot: Sprint, draft: SprintPlanDraft): Partial<SprintPlanDraft> => {
    const before: SprintPlanDraft = {
      name: snapshot.name,
      goal: snapshot.goal ?? "",
      plannedStart: snapshot.plannedStart ?? "",
      plannedEnd: snapshot.plannedEnd ?? "",
    };
    return Object.fromEntries(
      (Object.keys(draft) as (keyof SprintPlanDraft)[])
        .filter((key) => draft[key] !== before[key])
        .map((key) => [key, draft[key]]),
    );
  };

  const latestSprint = async (id: string) => {
    if (!projectId) throw new Error("프로젝트를 찾을 수 없습니다");
    const found = (await listSprints(projectId)).find((s) => s.id === id);
    if (!found) throw new Error("스프린트를 찾을 수 없습니다");
    return found;
  };

  const resolveSprintConflict = async (sprint: Sprint, draft: SprintPlanDraft, mode: "reload" | "reapply") => {
    setSprintSaving(true); // 다시 읽기·다시 적용 동안에도 입력을 잠근다
    try {
      const latest = await latestSprint(sprint.id);
      if (mode === "reload") {
        setSprintConflict(false);
        setEditingSprint(latest); // 모달이 최신 값으로 초안을 다시 채운다(내 입력은 버림)
      } else {
        // 모달을 연 때 값(sprint)과 달라진 필드만 최신 버전 위에 얹는다 — 동료가 바꾼 다른 필드를 되돌리지 않는다
        await saveSprintPlanUnlocked(latest, touchedPlan(sprint, draft), latest.version);
      }
    } catch (error) {
      toast({
        title: "스프린트를 다시 읽지 못했습니다",
        description: error instanceof Error ? error.message : String(error),
        appearance: "danger",
      });
    } finally {
      setSprintSaving(false);
    }
  };

  const handleMove = (issue: Issue, sprintId: string | null) =>
    void run("이슈 이동 실패", "이슈를 이동했습니다", () => updateIssue(issue.id, { sprintId }, issue.version)).then(
      (data) => explainIfNotShown(issue, data),
    );

  const handleDelete = (issue: Issue) =>
    void run("이슈 삭제 실패", `${issue.key} 이슈를 삭제했습니다`, () => deleteIssue(issue.id));

  if (loading) {
    return (
      <BacklogSkeleton label="백로그 불러오는 중" />
    );
  }
  if (loadFailed) {
    return (
      <EmptyState
        title="백로그를 불러오지 못했습니다"
        description="잠시 후 다시 시도해 주세요."
        primaryAction={{
          label: "다시 시도",
          onClick: () => {
            setLoading(true);
            void reload();
          },
        }}
      />
    );
  }
  const issueListLink = <Link to={`/projects/${projectId}/issues`}>이슈 목록에서 보기</Link>;

  return (
    <>
      <div className="view-actions">
        <div className="backlog-heading">
          <h2>백로그</h2>
          <span className="backlog-heading-count">{`이슈 ${visibleSprints.reduce((sum, sprint) => sum + sprintTotal(sprint.id), backlogTotal).toLocaleString()}개`}</span>
        </div>
        <Button
          variant="secondary"
          onClick={() =>
            void run("스프린트 생성 실패", "스프린트를 만들었습니다", () => {
              if (!projectId) throw new Error("프로젝트를 찾을 수 없습니다");
              return createSprint(projectId);
            })
          }
        >
          스프린트 만들기
        </Button>
      </div>
      <SprintCompleteModal
        sprint={completion.pending?.sprint ?? null}
        unfinished={completion.pending?.unfinished ?? []}
        unfinishedTotal={completion.pending?.unfinishedTotal ?? 0}
        // 이관 후보: 같은 프로젝트에서 완료되지 않은 다른 스프린트
        targets={sprints.filter(
          (sprint) => sprint.id !== completion.pending?.sprint.id && sprint.state !== "done",
        )}
        statuses={statuses}
        onClose={completion.cancel}
        onConfirm={(sprint, options) => void completion.complete(sprint, options)}
      />
      <ConfirmDialog
        open={deletingSprint !== null}
        onOpenChange={(open) => {
          if (!open) setDeletingSprint(null);
        }}
        title={deletingSprint ? `${deletingSprint.name}을(를) 삭제할까요?` : "스프린트 삭제"}
        description={`들어 있는 이슈 ${deletingSprint ? sprintTotal(deletingSprint.id).toLocaleString() : 0}개는 원래 순서대로 백로그 맨 위로 돌아갑니다. 되돌릴 수 없습니다.`}
        confirmLabel="삭제"
        danger
        onConfirm={() => {
          const target = deletingSprint;
          setDeletingSprint(null);
          if (target) void run("스프린트 삭제 실패", `${target.name}을(를) 삭제했습니다`, () => deleteSprint(target.id));
        }}
      />
      <SprintEditModal
        sprint={editingSprint}
        conflict={sprintConflict}
        saving={sprintSaving}
        onClose={() => {
          setEditingSprint(null);
          setSprintConflict(false);
        }}
        onSave={(sprint, draft) => void saveSprintPlan(sprint, draft, sprint.version)}
        onResolveConflict={(sprint, draft, mode) => void resolveSprintConflict(sprint, draft, mode)}
      />
      {completion.notice}
      {interactions.withContextMenu(
      <section className="backlog-page" {...interactions.containerProps}>
        <DndContext
          sensors={sensors}
          collisionDetection={closestCorners}
          onDragStart={handleDragStart}
          onDragEnd={handleDragEnd}
          onDragCancel={() => setActiveIssue(null)}
        >
        {visibleSprints.map((sprint) => (
          <SprintPanel
            key={sprint.id}
            sprint={sprint}
            issues={issues.filter((i) => i.sprintId === sprint.id)}
            hiddenCount={hiddenIn(sprint.id)}
            estimates={estimates[sprint.id]}
            moreLink={issueListLink}
            usersById={usersById}
            statuses={statuses}
            moveTargets={moveTargets}
            onStart={(s) => void run("스프린트 시작 실패", "스프린트를 시작했습니다", () => startSprint(s.id))}
            onComplete={(s) => void completion.request(s)}
            onEditPlan={setEditingSprint}
            onDeleteSprint={isProjectAdmin ? setDeletingSprint : undefined}
            onMove={handleMove}
            onDelete={handleDelete}
            onOpen={openIssue}
            selectedIds={interactions.selected}
            onCreateIssue={createInSprint}
          />
        ))}

        <section className="sprint-panel" aria-label="백로그 목록">
          <header className="sprint-panel-header">
            <h3>백로그</h3>
            <Badge>{backlogTotal}</Badge>
            {hiddenIn(BACKLOG_PANEL) > 0 ? (
              <ServerEstimateSummary group={estimates[BACKLOG_PANEL]} openOnly />
            ) : (
              <PanelEstimateSummary issues={backlogIssues} />
            )}
          </header>
          <BacklogDropZone panelId={BACKLOG_PANEL} issueIds={backlogIssues.map((i) => i.id)}>
            {backlogIssues.map((issue) => (
              <SortableBacklogRow
                key={issue.id}
                issue={issue}
                assignee={issue.assigneeId ? usersById[issue.assigneeId] : undefined}
                statuses={statuses}
                moveTargets={moveTargets}
                onMove={handleMove}
                onDelete={handleDelete}
                onOpen={openIssue}
                selected={interactions.selected.has(issue.id)}
              />
            ))}
            {backlogTotal === 0 ? (
              <p className="sprint-panel-empty">백로그가 비어 있습니다</p>
            ) : null}
          </BacklogDropZone>
          {hiddenIn(BACKLOG_PANEL) > 0 ? (
            <div className="sprint-panel-more">
              <span role="status">
                {`전체 ${backlogTotal.toLocaleString()}개 중 ${backlogIssues.length.toLocaleString()}개 표시`}
              </span>
              <Button variant="secondary" size="small" disabled={loadingMore} onClick={() => void showMore()}>
                {loadingMore ? "불러오는 중…" : "더 보기"}
              </Button>
            </div>
          ) : null}
          <p className="board-scope-note">완료된 이슈는 백로그에 나오지 않습니다. {issueListLink}</p>
          {/* 보드 컬럼과 같은 인라인 생성 패턴 — 평소엔 ghost 버튼, 누르면 필드가 열린다 */}
          {creating ? (
            <form className="backlog-create-form" onSubmit={handleCreateIssue}>
              <TextField
                label="새 이슈 제목"
                className="visually-hidden-label"
                placeholder="무엇을 해야 하나요?"
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                autoFocus
                onKeyDown={(e) => {
                  if (e.key === "Escape") {
                    setNewTitle("");
                    setCreating(false);
                  }
                }}
              />
              <Button
                type="button"
                size="small"
                variant="ghost"
                onClick={() => {
                  setNewTitle("");
                  setCreating(false);
                }}
              >
                취소
              </Button>
              <Button type="submit" size="small" disabled={!newTitle.trim()}>
                만들기
              </Button>
            </form>
          ) : (
            <Button
              variant="ghost"
              size="small"
              className="backlog-create-toggle"
              iconBefore={<Plus size={14} />}
              onClick={() => setCreating(true)}
            >
              이슈 만들기
            </Button>
          )}
        </section>
        <DragOverlay>
          {activeIssue ? (
            <BacklogIssueRow
              issue={activeIssue}
              assignee={
                activeIssue.assigneeId ? usersById[activeIssue.assigneeId] : undefined
              }
              moveTargets={[]}
              onMove={() => {}}
              onDelete={() => {}}
              onOpen={() => {}}
            />
          ) : null}
        </DragOverlay>
        </DndContext>
        <SelectionBar
          count={interactions.selected.size}
          onClear={interactions.clearSelection}
          onBulkEdit={() => setBulkOpen(true)}
          onDelete={() => issueActions.requestDelete(interactions.targets())}
        />
      </section>,
      )}
      <BulkEditModal
        open={bulkOpen}
        targets={orderedIssues
          .filter((issue) => interactions.selected.has(issue.id))
          .map((issue) => ({ id: issue.id, key: issue.key, version: issue.version }))}
        statuses={statuses}
        users={users}
        sprints={sprints}
        onOpenChange={setBulkOpen}
        onDone={() => {
          interactions.clearSelection();
          void reload();
        }}
      />
      {interactions.peek}
      {issueActionDialogs}
      {issueModal}
    </>
  );
}
