import { ArrowLeft, Settings } from "lucide-react";
import { useLocation, useNavigate } from "react-router";
import type { Project } from "../store/types";
import { useOrgProfile } from "./OrgAccountGate";
import { useAiTeamActive } from "./useAiTeamActive";
import { ProjectAvatar } from "./ProjectAvatar";

/**
 * 조직 관리(공용 패키지 `@chanho/org-admin`)가 마운트된 경로.
 * 라우트 상수는 여기 모아 둔다 — 페이지 모듈에 두면 상수 하나 때문에 그 무거운 화면이
 * 첫 번들에 딸려 들어온다(App은 이 화면을 지연 로드한다).
 */
export const ORG_ADMIN_BASE = "/settings/org";
/** Jira 이관(이슈·댓글·첨부까지) — 전역 관리자 전용, 하위 경로(new·작업 id)가 있는 구획 */
export const JIRA_IMPORT_BASE = "/settings/jira-import";

/** 프로젝트 설정 구획 — URL 세그먼트(`/projects/:id/settings/:section`)와 메뉴 라벨 */
export const PROJECT_SETTINGS_SECTIONS = [
  { id: "general", label: "일반", description: "기본 정보와 담당 규칙", group: "프로젝트" },
  { id: "members", label: "사용자·권한", description: "프로젝트 접근 권한과 역할", group: "프로젝트" },
  { id: "components", label: "컴포넌트", description: "영역별 소유자와 기본 담당 규칙", group: "프로젝트" },
  { id: "workflow", label: "워크플로", description: "상태와 전환 규칙", group: "작업 방식" },
  { id: "types", label: "이슈 타입", description: "프로젝트에서 사용할 이슈 타입", group: "작업 방식" },
  { id: "fields", label: "필드", description: "이슈 타입별 표시·필수 필드", group: "작업 방식" },
  { id: "planning", label: "계획(사이클·추정)", description: "스프린트와 추정 방식", group: "작업 방식" },
  { id: "triage", label: "트리아지", description: "새 이슈의 분류 흐름", group: "작업 방식" },
  { id: "automation", label: "자동화", description: "반복 작업을 처리하는 규칙", group: "작업 방식" },
  // 개발 기록(V41) — 커밋을 모을 git 저장소
  { id: "repositories", label: "저장소", description: "커밋과 브랜치 연동", group: "연동·도구" },
  { id: "import", label: "가져오기", description: "Jira CSV 이슈 가져오기", group: "연동·도구" },
  // agent-service가 있는 플랫폼에서만 메뉴에 보인다(useAiTeamActive) — URL로 들어와도 화면이 빈 상태를 그린다
  { id: "ai-team", label: "AI 팀", description: "AI 직원과 실행 정책", group: "연동·도구" },
] as const;

/**
 * 전역 관리 구획 — `/settings/:section`.
 *
 * 개인 설정 둘을 뺀 나머지는 **전역 관리자(`/api/org/me.globalRoles`에 ADMIN)에게만** 보인다
 * (`isAdminOnlyGlobalSection`). 예전에는 누구에게나 메뉴를 보여주고 서버 403을 화면에 띄웠는데,
 * 그건 "권한이 있나"를 오류로 알려주는 UI였다. 판정을 org-service 한 곳으로 모은 뒤로는 감춘다.
 */
export const GLOBAL_SETTINGS_SECTIONS = [
  { id: "personal", label: "일반 설정", group: "개인 설정" },
  { id: "notifications", label: "알림 설정", group: "개인 설정" },
  { id: "categories", label: "상태 카테고리", group: "이슈 항목" },
  { id: "statuses", label: "상태", group: "이슈 항목" },
  { id: "issue-types", label: "이슈 타입", group: "이슈 항목" },
  { id: "priorities", label: "우선순위", group: "이슈 항목" },
  { id: "fields", label: "필드 구성", group: "이슈 항목" },
  { id: "link-types", label: "링크 타입", group: "이슈 항목" },
  { id: "types", label: "이슈 타입 스킴", group: "이슈 항목" },
  { id: "workflows", label: "워크플로 스킴", group: "이슈 항목" },
  { id: "audit", label: "감사 로그", group: "시스템" },
  { id: "system", label: "시스템 현황", group: "시스템" },
  { id: "banner", label: "공지 배너", group: "시스템" },
  { id: "jira-import", label: "Jira에서 가져오기", group: "시스템" },
  // 조직 관리는 구획 하나가 아니라 공용 패키지(@chanho/org-admin)가 통째로 마운트되는
  // 하위 트리(`/settings/org/*`)다 — 메뉴에서는 한 항목으로 보인다.
  { id: "org", label: "사용자·팀", group: "시스템" },
] as const;

export type ProjectSettingsSection = (typeof PROJECT_SETTINGS_SECTIONS)[number]["id"];
export type GlobalSettingsSection = (typeof GLOBAL_SETTINGS_SECTIONS)[number]["id"];

/** 전역 관리자에게만 여는 구획 — 개인 설정 두 개를 뺀 전부 */
const PERSONAL_SECTIONS: readonly string[] = ["personal", "notifications"];

export const isAdminOnlyGlobalSection = (value: string): boolean =>
  isGlobalSettingsSection(value) && !PERSONAL_SECTIONS.includes(value);

export const isProjectSettingsSection = (value: string): value is ProjectSettingsSection =>
  PROJECT_SETTINGS_SECTIONS.some((section) => section.id === value);
export const isGlobalSettingsSection = (value: string): value is GlobalSettingsSection =>
  GLOBAL_SETTINGS_SECTIONS.some((section) => section.id === value);

/** 설정 라우트인가 — AppShell이 전역 사이드바 대신 설정 사이드바를 세울지 판단한다 */
export const isSettingsPath = (pathname: string) =>
  /^\/settings(\/|$)/.test(pathname) || /^\/projects\/[^/]+\/settings(\/|$)/.test(pathname);

export interface SettingsSideNavProps {
  projects: Project[];
}

/** `/settings/org/users` 처럼 하위 경로가 있는 구획도 한 항목으로 활성 표시한다 */
const sectionOf = (segment: string | undefined) => segment ?? "types";

/**
 * 설정 전용 사이드바 — 설정에 들어오면 전역 사이드바 자리를 이것이 차지한다(지라의 프로젝트 설정
 * 사이드바). 돌아가기 → 머리(무엇의 설정인가) → 구획 메뉴. 구획은 URL이 진실이라 새로고침·공유가 된다.
 */
export function SettingsSideNav({ projects }: SettingsSideNavProps) {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { isGlobalAdmin } = useOrgProfile();
  const aiTeamActive = useAiTeamActive();

  const projectMatch = pathname.match(/^\/projects\/([^/]+)\/settings(?:\/([^/?]+))?/);
  const project = projectMatch ? projects.find((p) => p.id === projectMatch[1]) : undefined;
  const globalMatch = pathname.match(/^\/settings(?:\/([^/?]+))?/);

  const items: ReadonlyArray<{ id: string; label: string; group?: string }> = project
    ? PROJECT_SETTINGS_SECTIONS.filter((section) => aiTeamActive || section.id !== "ai-team")
    : GLOBAL_SETTINGS_SECTIONS.filter(
        (section) => isGlobalAdmin || !isAdminOnlyGlobalSection(section.id),
      );
  const active = project ? (projectMatch?.[2] ?? "general") : sectionOf(globalMatch?.[1]);
  const base = project ? `/projects/${project.id}/settings` : "/settings";

  const itemClass = (isActive: boolean) =>
    isActive ? "global-nav-item is-active" : "global-nav-item";

  return (
    <nav className="global-nav settings-nav" aria-label="설정 메뉴">
      <div className="global-nav-scroll">
        <button
          type="button"
          className="settings-nav-back"
          onClick={() => navigate(project ? `/projects/${project.id}/board` : "/home")}
        >
          <ArrowLeft size={16} aria-hidden />
          {project ? "프로젝트로 돌아가기" : "홈으로"}
        </button>

        <div className="settings-nav-head">
          {project ? (
            <ProjectAvatar project={project} size="sm" />
          ) : (
            <span className="settings-nav-glyph" aria-hidden>
              <Settings size={16} />
            </span>
          )}
          <span className="settings-nav-head-text">
            <span className="settings-nav-eyebrow">{project ? "프로젝트 설정" : "설정"}</span>
            <span className="settings-nav-name" title={project?.name}>
              {project ? project.name : "개인 · ALM 관리"}
            </span>
          </span>
        </div>

        <ul className="global-nav-list">
          {items.map((item, index) => (
            <li key={item.id}>
              {item.group && items[index - 1]?.group !== item.group ? (
                <span className="global-nav-section settings-nav-group">{item.group}</span>
              ) : null}
              <button
                type="button"
                className={itemClass(active === item.id)}
                aria-current={active === item.id ? "page" : undefined}
                onClick={() => navigate(`${base}/${item.id}`)}
              >
                <span className="global-nav-label">{item.label}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </nav>
  );
}
