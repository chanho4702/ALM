import { StoryPointsInput } from "./StoryPointsInput";
import { isDuplicateSubmit } from "../store/mapping";
import { usePlanningSettings } from "./usePlanningSettings";
import { useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent } from "react";
import { Banner, Button, Checkbox, Modal, Select, TextField, useToast } from "@chanho/react";
import { clearCreateIssueDraft, getCreateIssueDraft, saveCreateIssueDraft } from "../store/uiStore";
import type { CreateIssueDraft } from "../store/uiStore";
import { RichTextEditor } from "./editor/RichTextEditor";
import type {
  Component,
  Issue,
  IssueFieldId,
  IssuePriority,
  IssueType,
  Project,
  ProjectVersion,
  SettingsBody,
  Sprint,
  User,
} from "../store/types";
import {
  addIssueLink,
  createIssue,
  getCurrentUser,
  listComponents,
  listSprints,
  listUsers,
  listVersions,
  resolveSettings,
} from "../store/jiraStore";
import { priorityName, ISSUE_TYPES, typeLevel, typeName } from "./labels";
import { FIELD_LABELS, resolveFields, withRequiredMark } from "./fieldConfig";
import { FieldLabel } from "./FieldLabel";
import { IssueTypeGlyph } from "./IssueTypeGlyph";
import { PriorityGlyph } from "./PriorityGlyph";
import { isEmptyHtml } from "../store/richText";
import { usePriorities } from "./usePriorities";
import { useIssueCandidates, type CandidatePool } from "./useIssueCandidates";
import { useIssueTypes } from "./useIssueTypes";
import { useLinkTypes } from "./useLinkTypes";
import { LINK_KIND_DEFAULT, linkKindOptions, parseLinkKind, type LinkKind } from "./linkKinds";
import { useSubmitOnce } from "./useSubmitOnce";

// Radix Select는 option value에 빈 문자열을 허용하지 않는다 → null은 센티널로 표현
const UNASSIGNED = "unassigned";
const NO_PARENT = "__none__";
const BACKLOG = "__backlog__";
const NO_VERSION = "__no_version__";

interface LinkDraft {
  kind: LinkKind;
  targetId: string;
  /** 표시용 — 후보 목록은 검색할 때마다 바뀌므로 고른 순간의 키를 들고 있는다 */
  targetKey: string;
}

/** 후보 선택 칸의 선택지 — 고른 이슈와 방금 만든 이슈는 지금 검색 결과에 없어도 남긴다 */
function candidateOptions(pool: CandidatePool, keep: (Issue | null)[]) {
  const byId = new Map<string, Issue>();
  for (const issue of [...keep, ...pool.items]) if (issue) byId.set(issue.id, issue);
  return [...byId.values()];
}

/** 후보가 한 쪽을 넘을 때만 나오는 서버 검색 칸 — 프로젝트 이슈를 전부 받지 않고 찾는다(이슈 상세와 같은 방식) */
function CandidateSearch({ label, pool, query, onQuery }: {
  label: string;
  pool: CandidatePool;
  query: string;
  onQuery: (query: string) => void;
}) {
  if (!pool.failed && pool.total <= pool.items.length && query === "") return null;
  return (
    <>
      <TextField
        type="search"
        label={label}
        placeholder="키·제목으로 찾기"
        value={query}
        onChange={(event) => onQuery(event.target.value)}
        // 폼 안이라 Enter가 이슈 만들기로 새지 않게 한다
        onKeyDown={(event) => {
          if (event.key === "Enter") event.preventDefault();
        }}
      />
      {pool.failed ? (
        <p className="settings-help" role="alert">
          이슈 후보를 불러오지 못했습니다. 검색어를 바꾸면 다시 찾습니다.
        </p>
      ) : null}
    </>
  );
}

export interface CreateIssueModalProps {
  projects: Project[];
  /** 현재 보고 있는 프로젝트 — 프로젝트 Select 기본값 */
  defaultProjectId?: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** 생성 성공 후 호출 — 셸이 상세 화면으로 이동시킨다 */
  onCreated: (issue: Issue) => void | Promise<void>;
}

/**
 * 지라의 전역 "만들기" 대화상자 — 프로젝트·타입을 고른 뒤 요약부터 연결 이슈까지 한 열로 내려간다.
 * 계층 깊이 제한이 없으므로 어떤 이슈든 상위 항목이 될 수 있다(하위 작업 타입만 상위 항목 필수).
 */
export function CreateIssueModal({
  projects,
  defaultProjectId,
  open,
  onOpenChange,
  onCreated,
}: CreateIssueModalProps) {
  const toast = useToast();
  const [me, setMe] = useState<User | null>(null);
  const [users, setUsers] = useState<User[]>([]);
  const [projectId, setProjectId] = useState(defaultProjectId ?? projects[0]?.id ?? "");
  const planningSettings = usePlanningSettings(projectId || undefined);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [type, setType] = useState<IssueType>("task");
  const issueTypes = useIssueTypes();
  const priorities = usePriorities();
  const linkTypes = useLinkTypes();
  const PRIORITIES = priorities.map((d) => d.id);
  /** 선택한 프로젝트의 활성 타입 (설정 스킴) + 하위 작업 계층 타입 */
  const [enabledTypes, setEnabledTypes] = useState<IssueType[]>([...ISSUE_TYPES]);
  const [priority, setPriority] = useState<IssuePriority>("medium");
  const [assigneeId, setAssigneeId] = useState(UNASSIGNED);
  const [dueDate, setDueDate] = useState("");
  const [labelsText, setLabelsText] = useState("");
  const [components, setComponents] = useState<Component[]>([]);
  const [componentIds, setComponentIds] = useState<string[]>([]);
  /** 상위 항목·연결 후보의 서버 검색어 */
  const [parentQuery, setParentQuery] = useState("");
  const [linkQuery, setLinkQuery] = useState("");
  /** 고른 상위 항목·연결 대상 — 검색어를 바꿔 후보에서 빠져도 선택은 남는다 */
  const [parentIssue, setParentIssue] = useState<Issue | null>(null);
  const [linkTarget, setLinkTarget] = useState<Issue | null>(null);
  /** "계속 만들기"로 방금 만든 이슈 — 바로 상위 항목·연결 대상으로 고를 수 있게 후보에 더한다 */
  const [createdIssues, setCreatedIssues] = useState<Issue[]>([]);
  const [parentId, setParentId] = useState(NO_PARENT);
  const [sprints, setSprints] = useState<Sprint[]>([]);
  const [sprintId, setSprintId] = useState(BACKLOG);
  const [versions, setVersions] = useState<ProjectVersion[]>([]);
  const [fixVersionId, setFixVersionId] = useState(NO_VERSION);
  const [estimateHours, setEstimateHours] = useState("");
  /** 계획 필드(V30) — 시작일·스토리 포인트 */
  const [startDate, setStartDate] = useState("");
  const [storyPoints, setStoryPoints] = useState("");
  const [linkKind, setLinkKind] = useState<LinkKind>(LINK_KIND_DEFAULT);
  const [linkTargetId, setLinkTargetId] = useState(NO_PARENT);
  const [linkDrafts, setLinkDrafts] = useState<LinkDraft[]>([]);
  const [createAnother, setCreateAnother] = useState(false);
  /** 이중 제출 가드 + 멱등 키(N10) — 계속 만들기로 폼을 비우면 다음 제출은 새 키 */
  const submitGuard = useSubmitOnce();
  const submitting = submitGuard.busy;
  /** 프로젝트 설정 본문 — 필드 구성은 아래에서 **선택한 이슈 타입으로** 해석한다 */
  const [settingsBody, setSettingsBody] = useState<SettingsBody | null>(null);

  useEffect(() => {
    void listUsers().then(setUsers);
    void getCurrentUser().then(setMe);
  }, []);

  // ── 초안 보존(Linear) — 닫아도 프로젝트별로 남고, 다시 열면 복원한다 ──
  /** 불러온 초안의 저장 시각 — 있으면 "초안을 불러왔습니다" 배너 */
  const [restoredAt, setRestoredAt] = useState<string | null>(null);
  /** 초안 저장을 잠시 멈춘다(복원·초기화·생성 직후 — 빈 값으로 초안을 덮지 않게) */
  const pauseDraft = useRef(true);
  const draftNow = (): CreateIssueDraft => ({
    type,
    title,
    description: isEmptyHtml(description) ? "" : description,
    priority,
    assigneeId: assigneeId === UNASSIGNED ? null : assigneeId,
    labels: labelsText,
    dueDate,
    estimateHours,
    storyPoints,
  });
  const draftRef = useRef(draftNow);
  draftRef.current = draftNow;
  useEffect(() => {
    if (!projectId) return;
    let alive = true;
    pauseDraft.current = true;
    void getCreateIssueDraft(projectId).then((draft) => {
      if (!alive) return;
      // 이미 쓰기 시작한 폼(다른 프로젝트에서 넘어옴)은 덮지 않는다
      if (draft && !title.trim() && isEmptyHtml(description)) {
        if (draft.type) setType(draft.type as IssueType);
        setTitle(draft.title ?? "");
        setDescription(draft.description ?? "");
        if (draft.priority) setPriority(draft.priority as IssuePriority);
        setAssigneeId(draft.assigneeId ?? UNASSIGNED);
        setLabelsText(draft.labels ?? "");
        setDueDate(draft.dueDate ?? "");
        setEstimateHours(draft.estimateHours ?? "");
        setStoryPoints(draft.storyPoints ?? "");
        setRestoredAt(draft.savedAt ?? new Date().toISOString());
      } else {
        setRestoredAt(null);
      }
      setTimeout(() => {
        if (alive) pauseDraft.current = false;
      }, 0);
    });
    return () => {
      alive = false;
    };
    // 프로젝트를 고를 때만 — 쓰는 동안 다시 읽지 않는다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId]);
  // 입력이 멈추면 저장, 닫을 때(언마운트)는 바로 저장
  useEffect(() => {
    if (!projectId || pauseDraft.current) return;
    const timer = setTimeout(() => void saveCreateIssueDraft(projectId, draftNow()), 300);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId, type, title, description, priority, assigneeId, labelsText, dueDate, estimateHours, storyPoints]);
  useEffect(
    () => () => {
      if (projectId && !pauseDraft.current) void saveCreateIssueDraft(projectId, draftRef.current());
    },
    [projectId],
  );
  const discardDraft = () => {
    pauseDraft.current = true;
    if (projectId) void clearCreateIssueDraft(projectId);
    setRestoredAt(null);
    reset(false);
    setTimeout(() => {
      pauseDraft.current = false;
    }, 0);
  };

  // 프로젝트가 바뀌면 그 프로젝트의 컴포넌트·스프린트·버전을 읽는다(상위 항목·연결 후보는 useIssueCandidates)
  useEffect(() => {
    if (!projectId) return;
    let cancelled = false;
    void listComponents(projectId)
      .then((list) => {
        if (!cancelled) setComponents(list);
      })
      .catch(() => {
        if (!cancelled) setComponents([]);
      });
    void listSprints(projectId)
      .then((list) => {
        if (!cancelled) setSprints(list.filter((s) => s.state !== "done"));
      })
      .catch(() => {
        if (!cancelled) setSprints([]);
      });
    // 보관된 버전은 이슈를 달 수 없다(서버가 거부) — 선택지에서 뺀다
    void listVersions(projectId)
      .then((list) => {
        if (!cancelled) setVersions(list.filter((v) => v.status !== "archived"));
      })
      .catch(() => {
        if (!cancelled) setVersions([]);
      });
    setComponentIds([]);
    setParentId(NO_PARENT);
    setSprintId(BACKLOG);
    setFixVersionId(NO_VERSION);
    setEstimateHours("");
    setStartDate("");
    setStoryPoints("");
    setLinkDrafts([]);
    setLinkTargetId(NO_PARENT);
    setParentQuery("");
    setLinkQuery("");
    setCreatedIssues([]);
    return () => {
      cancelled = true;
    };
  }, [projectId]);

  // 열릴 때마다 현재 프로젝트를 기본값으로 재설정한다
  useEffect(() => {
    if (open) setProjectId(defaultProjectId ?? projects[0]?.id ?? "");
  }, [open, defaultProjectId, projects]);

  // 프로젝트 설정(스킴)의 활성 타입 반영 — 현재 선택이 꺼져 있으면 첫 활성 타입으로
  useEffect(() => {
    if (!open || !projectId) return;
    let cancelled = false;
    void resolveSettings(projectId).then(({ body }) => {
      if (cancelled) return;
      // 하위 작업 계층 타입은 활성 목록과 무관하게 항상 만들 수 있다(상위 항목 필수)
      const subtaskTypes = issueTypes.filter((t) => t.level === "subtask").map((t) => t.id);
      const creatable: IssueType[] = [
        ...body.enabledTypes.filter((t) => typeLevel(issueTypes, t) !== "subtask"),
        ...subtaskTypes,
      ];
      setEnabledTypes(creatable);
      setType((prev) => (creatable.includes(prev) ? prev : creatable[0]));
      setSettingsBody(body);
    });
    return () => {
      cancelled = true;
    };
  }, [open, projectId, issueTypes]);

  /**
   * 숨긴 필드는 그리지도 보내지도 않는다. 타입별 덮어쓰기가 있으면 그쪽이 이기므로
   * **타입을 바꾸면 표시·필수가 즉시 갱신**된다(스토어·서버도 요청의 타입으로 검사한다).
   */
  const fields = useMemo(() => resolveFields(settingsBody, type), [settingsBody, type]);
  const parentRequired = typeLevel(issueTypes, type) === "subtask";
  const show = (id: IssueFieldId) => fields[id].visible;
  const required = (id: IssueFieldId) => fields[id].visible && fields[id].required;
  const fieldLabel = (id: IssueFieldId, text: string) => withRequiredMark(text, required(id));
  /** 하위 작업은 상위 항목이 있어야 만들 수 있다 — 필드를 숨겨도 그때는 그린다(막다른 폼 방지) */
  const showParent = show("parent") || parentRequired;
  const parentPool = useIssueCandidates(projectId || undefined, parentQuery, open && showParent, true);
  const linkPool = useIssueCandidates(projectId || undefined, linkQuery, open && show("links"), true);
  const parentCandidates = candidateOptions(parentPool, [parentId === NO_PARENT ? null : parentIssue, ...createdIssues]);
  const linkCandidates = candidateOptions(linkPool, [linkTargetId === NO_PARENT ? null : linkTarget, ...createdIssues]);
  const parsedLabels = labelsText
    .split(",")
    .map((l) => l.trim())
    .filter(Boolean);
  /**
   * 필드 구성의 필수 검사 — 숨긴 필드는 검사하지 않는다(스토어·서버도 같은 규칙).
   * 첨부·링크는 만든 뒤에 붙는 값이라 여기서 막지 않는다(서버도 강제하지 않는다).
   * 이름 목록으로 모아 버튼 옆에 그대로 보여준다 — 비활성 사유를 눈에 보이게.
   */
  const missingRequiredFields: IssueFieldId[] = [
    ...(required("description") && isEmptyHtml(description) ? (["description"] as const) : []),
    ...(required("assignee") && assigneeId === UNASSIGNED ? (["assignee"] as const) : []),
    ...(required("labels") && parsedLabels.length === 0 ? (["labels"] as const) : []),
    ...(required("components") && componentIds.length === 0 ? (["components"] as const) : []),
    ...(required("parent") && parentId === NO_PARENT ? (["parent"] as const) : []),
    ...(required("sprint") && sprintId === BACKLOG ? (["sprint"] as const) : []),
    ...(required("fixVersion") && fixVersionId === NO_VERSION ? (["fixVersion"] as const) : []),
    ...(required("dueDate") && !dueDate ? (["dueDate"] as const) : []),
    ...(required("estimate") && !estimateHours.trim() ? (["estimate"] as const) : []),
    ...(required("startDate") && !startDate ? (["startDate"] as const) : []),
    ...(required("storyPoints") && !storyPoints.trim() ? (["storyPoints"] as const) : []),
  ];
  const canSubmit =
    !submitting &&
    Boolean(title.trim()) &&
    Boolean(projectId) &&
    missingRequiredFields.length === 0 &&
    (!parentRequired || parentId !== NO_PARENT);

  const reset = (keepContext: boolean) => {
    // 폼을 비우면 남은 멱등 키도 버린다(닫기·취소 뒤 다시 만들면 새 키)
    submitGuard.reset();
    setTitle("");
    setDescription("");
    setLinkDrafts([]);
    setLinkTargetId(NO_PARENT);
    setLinkQuery("");
    if (keepContext) return;
    setParentQuery("");
    setCreatedIssues([]);
    setType("task");
    setPriority("medium");
    setAssigneeId(UNASSIGNED);
    setDueDate("");
    setLabelsText("");
    setComponentIds([]);
    setParentId(NO_PARENT);
    setSprintId(BACKLOG);
    setFixVersionId(NO_VERSION);
    setEstimateHours("");
    setStartDate("");
    setStoryPoints("");
    setCreateAnother(false);
  };

  const addLinkDraft = () => {
    if (linkTargetId === NO_PARENT) return;
    setLinkDrafts((prev) =>
      prev.some((d) => d.kind === linkKind && d.targetId === linkTargetId)
        ? prev
        : [...prev, { kind: linkKind, targetId: linkTargetId, targetKey: linkTarget?.key ?? linkTargetId }],
    );
    setLinkTargetId(NO_PARENT);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canSubmit) return;
    try {
      // 요청 본문 — 실패 뒤 이 값이 바뀌면 멱등 키를 새로 만든다(서버는 같은 키면 처음 이슈를 재응답)
      const input = {
        projectId,
        title,
        // 숨긴 필드는 값도 보내지 않는다 — 스토어가 기본값(우선순위·기본 담당자)을 채운다
        description: show("description") ? description : "",
        type,
        ...(show("priority") ? { priority } : {}),
        assigneeId: show("assignee") && assigneeId !== UNASSIGNED ? assigneeId : null,
        dueDate: show("dueDate") ? dueDate || null : null,
        labels: show("labels") ? parsedLabels : [],
        componentIds: show("components") ? componentIds : [],
        parentId: showParent && parentId !== NO_PARENT ? parentId : null,
        sprintId: show("sprint") && sprintId !== BACKLOG ? sprintId : null,
        fixVersionId: show("fixVersion") && fixVersionId !== NO_VERSION ? fixVersionId : null,
        estimateHours:
          show("estimate") && estimateHours.trim() ? Number(estimateHours) : null,
        // 계획 필드는 값이 있을 때만 싣는다(REST planning은 보낸 키만 바꾼다)
        ...(show("startDate") && startDate ? { startDate } : {}),
        ...(show("storyPoints") && storyPoints.trim() ? { storyPoints: Number(storyPoints) } : {}),
      };
      await submitGuard.run(async (idempotencyKey) => {
        const issue = await createIssue({ ...input, idempotencyKey });
        // 연결 이슈는 생성 뒤에 건다 — 하나가 실패해도 이슈 자체는 남고, 실패만 알린다
        const failed: string[] = [];
        for (const draft of linkDrafts) {
          const { type: linkType, inbound } = parseLinkKind(draft.kind);
          try {
            await addIssueLink({
              sourceId: inbound ? draft.targetId : issue.id,
              targetId: inbound ? issue.id : draft.targetId,
              type: linkType,
            });
          } catch {
            failed.push(draft.targetKey);
          }
        }
        toast({
          title: `${issue.key}를 만들었습니다`,
          description: failed.length > 0 ? `연결하지 못한 이슈: ${failed.join(", ")}` : undefined,
          appearance: failed.length > 0 ? "info" : "success",
        });
        // 만들었으면 초안은 끝 — 지우고, 이어 만들기의 빈 폼으로 초안을 덮지 않게 잠깐 멈춘다
        pauseDraft.current = true;
        void clearCreateIssueDraft(projectId);
        setRestoredAt(null);
        if (createAnother) {
          reset(true);
          // 재응답(200 Replayed)은 같은 이슈 — id로 확인해 한 번만 넣는다
          setCreatedIssues((prev) => (prev.some((i) => i.id === issue.id) ? prev : [issue, ...prev]));
          setTimeout(() => {
            pauseDraft.current = false;
          }, 0);
          return;
        }
        reset(false);
        onOpenChange(false);
        await onCreated(issue);
      }, JSON.stringify(input));
    } catch (error) {
      // 409 이중 제출은 첫 요청이 처리한다 — 실패로 알리지 않는다(N10)
      if (isDuplicateSubmit(error)) return;
      toast({
        title: "이슈 생성 실패",
        description: error instanceof Error ? error.message : String(error),
        appearance: "danger",
      });
    }
  };

  const issueOption = (i: Issue) => ({ value: i.id, label: `${i.key} ${i.title}` });
  const draftLabel = (draft: LinkDraft) => {
    const { type: linkType, inbound } = parseLinkKind(draft.kind);
    const def = linkTypes.find((t) => t.id === linkType);
    const verb = def ? (inbound ? def.inward : def.outward) : linkType;
    return `${verb} ${draft.targetKey}`;
  };

  return (
    <Modal
      trigger={<span hidden />}
      title="이슈 만들기"
      description="필수 항목은 *로 표시됩니다."
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          // 닫아도 초안은 남는다 — 지금 값을 먼저 저장하고 폼만 비운다
          if (projectId && !pauseDraft.current) void saveCreateIssueDraft(projectId, draftNow());
          pauseDraft.current = true;
          reset(false);
        }
        onOpenChange(next);
      }}
      className="create-issue-modal"
    >
      <form className="create-issue-form" onSubmit={handleSubmit}>
        {restoredAt ? (
          <Banner variant="info" action={{ label: "초안 삭제", onClick: discardDraft }}>
            저장해 둔 초안을 불러왔습니다. 닫아도 이 프로젝트의 초안으로 남습니다.
          </Banner>
        ) : null}
        <div className="create-issue-grid">
          {/* 시각 라벨은 아이콘 + 텍스트(FieldLabel), DS 라벨은 접근 이름으로만 남긴다 */}
          <div className="alm-field">
            <FieldLabel field="project" required>프로젝트</FieldLabel>
            <Select
              label="프로젝트 *"
              searchable
              className="visually-hidden-label"
              value={projectId}
              options={projects.map((p) => ({ value: p.id, label: `${p.name} (${p.key})` }))}
              onValueChange={setProjectId}
            />
          </div>
          <div className="alm-field">
            <FieldLabel field="type" required>이슈 타입</FieldLabel>
            <Select
              label="이슈 타입 *"
              className="visually-hidden-label"
              value={type}
              options={enabledTypes.map((t) => ({
                value: t,
                label: typeName(issueTypes, t),
                icon: <IssueTypeGlyph type={t} types={issueTypes} variant="icon" />,
              }))}
              onValueChange={setType}
            />
          </div>
        </div>
        <hr className="create-issue-divider" />
        <div className="alm-field">
          <FieldLabel field="summary" required>요약</FieldLabel>
          <TextField
            label="요약 *"
            className="visually-hidden-label"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="무엇을 해야 하나요?"
          />
        </div>
        {show("description") ? (
        <div className="alm-field create-issue-editor-field">
          {/* 시각 라벨은 다른 필드와 같은 자리. 접근 이름·테스트 레지스트리 키는 "설명"으로 고정한다 */}
          <FieldLabel field="description" required={required("description")}>
            설명
          </FieldLabel>
        <RichTextEditor
          label="설명"
          value={description}
          onChange={setDescription}
          users={users}
          placeholder="배경, 완료 조건, 참고 링크… (@로 멘션)"
          minHeight={120}
        />
        </div>
        ) : null}
        {show("assignee") ? (
        <div className="create-issue-assignee">
          <div className="alm-field">
            <FieldLabel field="assignee" required={required("assignee")}>담당자</FieldLabel>
            <Select
              label={fieldLabel("assignee", "담당자")}
              searchable
              className="visually-hidden-label"
              value={assigneeId}
              options={[
                { value: UNASSIGNED, label: "미지정" },
                ...users.map((u) => ({ value: u.id, label: u.name })),
              ]}
              onValueChange={setAssigneeId}
            />
          </div>
          {me ? (
            <Button
              type="button"
              variant="ghost"
              size="small"
              onClick={() => setAssigneeId(me.id)}
              disabled={assigneeId === me.id}
            >
              나에게 할당
            </Button>
          ) : null}
        </div>
        ) : null}
        <div className="create-issue-grid">
          {show("priority") ? (
          <div className="alm-field">
            <FieldLabel field="priority" required={required("priority")}>우선순위</FieldLabel>
            <Select
              label={fieldLabel("priority", "우선순위")}
              className="visually-hidden-label"
              value={priority}
              options={PRIORITIES.map((p) => ({
                value: p,
                label: priorityName(priorities, p),
                icon: <PriorityGlyph defs={priorities} priority={p} size={14} variant="icon" />,
              }))}
              onValueChange={(v) => setPriority(v as IssuePriority)}
            />
          </div>
          ) : null}
          {show("labels") ? (
          <div className="alm-field">
            <FieldLabel field="labels" required={required("labels")}>라벨</FieldLabel>
            <TextField
              label={fieldLabel("labels", "라벨")}
              className="visually-hidden-label"
              value={labelsText}
              onChange={(e) => setLabelsText(e.target.value)}
              placeholder="콤마로 구분 (예: backend, api)"
            />
          </div>
          ) : null}
        </div>
        {show("components") && components.length === 0 && required("components") ? (
          <div className="alm-field create-issue-empty-field" role="group" aria-label="컴포넌트 *">
            <FieldLabel field="components" required>컴포넌트</FieldLabel>
            <p className="create-issue-empty-note">
              이 프로젝트에 컴포넌트가 없습니다 — 프로젝트 설정 &gt; 컴포넌트에서 먼저 만드세요.
            </p>
          </div>
        ) : null}
        {show("components") && components.length > 0 ? (
          <div className="alm-field">
            <FieldLabel field="components" required={required("components")}>컴포넌트</FieldLabel>
            <div
              className="board-settings-checks"
              role="group"
              aria-label={fieldLabel("components", "컴포넌트")}
            >
            {components.map((c) => (
              <Checkbox
                key={c.id}
                label={c.name}
                checked={componentIds.includes(c.id)}
                onCheckedChange={() =>
                  setComponentIds((prev) => (prev.includes(c.id) ? prev.filter((id) => id !== c.id) : [...prev, c.id]))
                }
              />
            ))}
            </div>
          </div>
        ) : null}
        {showParent ? (
        <div className="alm-field">
          <FieldLabel field="parent" required={parentRequired || required("parent")}>
            상위 항목
          </FieldLabel>
          <Select
            label={parentRequired ? "상위 항목 *" : fieldLabel("parent", "상위 항목")}
            searchable
            className="visually-hidden-label"
            value={parentId}
            options={[{ value: NO_PARENT, label: "없음" }, ...parentCandidates.map(issueOption)]}
            onValueChange={(id) => {
              setParentId(id);
              setParentIssue(parentCandidates.find((i) => i.id === id) ?? null);
            }}
          />
          <CandidateSearch label="상위 항목 검색" pool={parentPool} query={parentQuery} onQuery={setParentQuery} />
        </div>
        ) : null}
        <div className="create-issue-grid">
          {show("sprint") ? (
          <div className="alm-field">
            <FieldLabel field="sprint" required={required("sprint")}>스프린트</FieldLabel>
            <Select
              label={fieldLabel("sprint", "스프린트")}
              searchable
              className="visually-hidden-label"
              value={sprintId}
              options={[
                { value: BACKLOG, label: "백로그" },
                ...sprints.map((s) => ({ value: s.id, label: s.state === "active" ? `${s.name} (진행 중)` : s.name })),
              ]}
              onValueChange={setSprintId}
            />
          </div>
          ) : null}
          {show("startDate") ? (
          <div className="alm-field">
            <FieldLabel field="startDate" required={required("startDate")}>시작일</FieldLabel>
            <TextField
              label={fieldLabel("startDate", "시작일")}
              className="visually-hidden-label"
              type="date"
              value={startDate}
              max={dueDate || undefined}
              onChange={(e) => setStartDate(e.target.value)}
            />
          </div>
          ) : null}
          {show("dueDate") ? (
          <div className="alm-field">
            <FieldLabel field="dueDate" required={required("dueDate")}>마감일</FieldLabel>
            <TextField
              label={fieldLabel("dueDate", "마감일")}
              className="visually-hidden-label"
              type="date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
            />
          </div>
          ) : null}
        </div>
        {show("fixVersion") ? (
          <div className="alm-field">
            <FieldLabel field="fixVersion" required={required("fixVersion")}>수정 버전</FieldLabel>
            <Select
              label={fieldLabel("fixVersion", "수정 버전")}
              searchable
              className="visually-hidden-label"
              value={fixVersionId}
              options={[
                { value: NO_VERSION, label: "없음" },
                ...versions.map((v) => ({ value: v.id, label: v.name })),
              ]}
              onValueChange={setFixVersionId}
            />
          </div>
        ) : null}
        {show("estimate") ? (
          <div className="alm-field">
            <FieldLabel field="estimate" required={required("estimate")}>예상 시간 (h)</FieldLabel>
            <TextField
              label={fieldLabel("estimate", "예상 시간 (h)")}
              className="visually-hidden-label"
              type="number"
              min={0.5}
              step={0.5}
              placeholder="미지정"
              value={estimateHours}
              onChange={(e) => setEstimateHours(e.target.value)}
            />
          </div>
        ) : null}
        {show("storyPoints") ? (
          <div className="alm-field">
            <FieldLabel field="storyPoints" required={required("storyPoints")}>스토리 포인트</FieldLabel>
            <StoryPointsInput
              label={fieldLabel("storyPoints", "스토리 포인트")}
              value={storyPoints.trim() === "" || Number.isNaN(Number(storyPoints)) ? null : Number(storyPoints)}
              settings={planningSettings}
              onChange={(next) => setStoryPoints(next === null ? "" : String(next))}
            />
          </div>
        ) : null}
        {show("links") ? (
        <fieldset className="create-issue-links">
          {/* 링크는 만든 뒤에 붙는 값이라 필수여도 제출을 막지 않는다 — 표시만 한다(서버도 강제하지 않음) */}
          <legend>
            <FieldLabel field="links" required={required("links")} ariaHidden={false}>
              연결 이슈
            </FieldLabel>
          </legend>
          <div className="create-issue-link-row">
            <Select
              label="종류"
              value={linkKind}
              options={linkKindOptions(linkTypes)}
              onValueChange={setLinkKind}
            />
            <Select
              label="대상 이슈"
              value={linkTargetId}
              options={[{ value: NO_PARENT, label: "선택하세요" }, ...linkCandidates.map(issueOption)]}
              searchable
              onValueChange={(id) => {
                setLinkTargetId(id);
                setLinkTarget(linkCandidates.find((i) => i.id === id) ?? null);
              }}
            />
            <Button type="button" size="small" variant="subtle" disabled={linkTargetId === NO_PARENT} onClick={addLinkDraft}>
              추가
            </Button>
          </div>
          <CandidateSearch label="대상 이슈 검색" pool={linkPool} query={linkQuery} onQuery={setLinkQuery} />
          {linkDrafts.length > 0 ? (
            <ul className="create-issue-link-list" aria-label="추가할 연결">
              {linkDrafts.map((draft) => (
                <li key={`${draft.kind}:${draft.targetId}`}>
                  <span>{draftLabel(draft)}</span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="small"
                    aria-label={`${draftLabel(draft)} 제거`}
                    onClick={() => setLinkDrafts((prev) => prev.filter((d) => d !== draft))}
                  >
                    ×
                  </Button>
                </li>
              ))}
            </ul>
          ) : null}
        </fieldset>
        ) : null}
        <div className="create-issue-footer">
          <Checkbox label="다른 이슈 계속 만들기" checked={createAnother} onCheckedChange={(v) => setCreateAnother(v === true)} />
          <div className="project-form-actions">
            {/* 비활성 사유를 문장으로 — 색이나 비활성 상태만으로 알리지 않는다 */}
            {missingRequiredFields.length > 0 ? (
              <span className="create-issue-missing" role="status">
                필수 항목 미입력: {missingRequiredFields.map((id) => FIELD_LABELS[id]).join(", ")}
              </span>
            ) : null}
            <Button
              variant="ghost"
              type="button"
              onClick={() => {
                submitGuard.reset();
                onOpenChange(false);
              }}
            >
              취소
            </Button>
            <Button type="submit" disabled={!canSubmit} loading={submitting}>
              만들기
            </Button>
          </div>
        </div>
      </form>
    </Modal>
  );
}
