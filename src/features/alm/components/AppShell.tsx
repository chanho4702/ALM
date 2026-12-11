import { lazy, useEffect, useRef, useState } from "react";
import { Bell, Menu, PanelLeft, Plus, Search } from "lucide-react";
import { Outlet, useLocation, useNavigate } from "react-router";
import { Badge, Button, Modal, ProductSwitcher, TopBar } from "@chanho/react";
import type { ProductSwitcherProduct } from "@chanho/react";
import type { Issue, Project, User } from "../store/types";
import {
  AVATAR_CHANGED_EVENT,
  getCurrentUser,
  getInstalledProducts,
  listNotificationInbox,
  type InstalledProducts,
} from "../store/jiraStore";
import { INBOX_CHANGED_EVENT } from "./inboxEvents";
import {
  isSideNavCollapsed,
  listRecentProjectIds,
  recordProjectVisit,
  setSideNavCollapsed,
  setUiUser,
  UI_CHANGED_EVENT,
} from "../store/uiStore";
import { LazyModal } from "./LazyContent";
import { GlobalSideNav } from "./GlobalSideNav";
import { SettingsSideNav, isSettingsPath } from "./SettingsSideNav";
import { AnnouncementBanner } from "./AnnouncementBanner";
import { SettingsMenu } from "./SettingsMenu";
import { AccountMenu } from "./AccountMenu";
import { ShortcutHelpModal } from "./ShortcutHelpModal";
import { useKeyboardShortcuts } from "./useKeyboardShortcuts";
import { CommandPaletteHost } from "./CommandPaletteHost";
import { openCommandPalette } from "./commandScope";
import { useAuth } from "../../../auth/AuthGate";
import "./AppShell.css";

const MOBILE_QUERY = "(max-width: 720px)";

function useMobileShell() {
  const [mobile, setMobile] = useState(() => window.matchMedia?.(MOBILE_QUERY).matches ?? false);
  useEffect(() => {
    const query = window.matchMedia?.(MOBILE_QUERY);
    if (!query) return;
    const update = () => setMobile(query.matches);
    update();
    query.addEventListener?.("change", update);
    return () => query.removeEventListener?.("change", update);
  }, []);
  return mobile;
}

/** WorkMate(AI 팀) 화면 — 프로젝트의 AI 사무실(실행 기록·승인 포함)과 AI 팀 설정. 상단바 워드마크가 WorkMate가 된다(D3) */
export function isWorkMatePath(pathname: string): boolean {
  return /^\/projects\/[^/]+\/(ai-office(\/|$)|settings\/ai-team(\/|$))/.test(pathname);
}

/**
 * 상단바 제품 전환 항목(Work 리디자인 §5.1) — 설치 옵션 `products`에서 파생한다(제품 단독 판매 전제).
 * WorkTrack은 지금 이 앱이라 항상 있고, WorkMate는 WorkTrack 안의 AI 팀이라 WorkTrack과 함께 보인다(D4).
 * WorkMate 진입점은 마지막으로 연 프로젝트의 AI 사무실이다(D3) — 프로젝트가 없으면 프로젝트 목록.
 */
export function switcherProducts(
  installed: InstalledProducts,
  workMateProjectId: string | undefined,
): ProductSwitcherProduct[] {
  return [
    ...(installed.wiki
      ? [{ id: "wiki", name: "WorkPage", description: "문서·스페이스 — 위키", href: "/wiki/" }]
      : []),
    { id: "alm", name: "WorkTrack", description: "이슈·보드·스프린트", href: "/alm/home" },
    {
      id: "workmate",
      name: "WorkMate",
      description: "AI 팀원 — 사무실·실행 기록·승인",
      href: workMateProjectId ? `/alm/projects/${workMateProjectId}/ai-office` : "/alm/projects",
    },
  ];
}

/**
 * WorkMate 진입 프로젝트 — 후보(지금 연 프로젝트, 최근 방문 순)를 **현재 접근 가능한 프로젝트 목록과 대조**한다.
 * 지워진 프로젝트가 기억에 남아 있어도 그리로 보내지 않는다: 후보가 모두 없으면 첫 프로젝트,
 * 프로젝트가 하나도 없으면 undefined(→ 프로젝트 목록).
 */
export function pickWorkMateProjectId(
  projects: Pick<Project, "id">[],
  candidates: (string | undefined)[],
): string | undefined {
  const available = new Set(projects.map((project) => project.id));
  return candidates.find((id): id is string => id !== undefined && available.has(id)) ?? projects[0]?.id;
}

/** 설치 옵션을 읽기 전·못 읽었을 때 — 지금 앱(WorkTrack·WorkMate)만 */
const ONLY_THIS_APP: InstalledProducts = { wiki: false, alm: true, board: false, agent: false };

const CreateIssueModal = lazy(() =>
  import("./CreateIssueModal").then((module) => ({ default: module.CreateIssueModal })),
);
const SearchModal = lazy(() =>
  import("./SearchModal").then((module) => ({ default: module.SearchModal })),
);

export interface AppShellProps {
  projects: Project[];
  /** 프로젝트 목록이 바뀌었을 때 App이 다시 로드하도록 알린다 */
  onProjectsChanged: () => void | Promise<void>;
}

/**
 * 새 지라 내비게이션의 전역 셸 — 상단바(검색·만들기·사용자) + 상주 전역 사이드바.
 * 프로젝트 전환/이동은 사이드바가 담당한다.
 */
export function AppShell({ projects }: AppShellProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const { user: authUser, logout } = useAuth();
  const [me, setMe] = useState<User | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const mobile = useMobileShell();
  const [navigationOpen, setNavigationOpen] = useState(false);
  const [shortcutHelpOpen, setShortcutHelpOpen] = useState(false);
  const [installed, setInstalled] = useState<InstalledProducts>(ONLY_THIS_APP);
  /** WorkMate 진입점 후보 — 이번 세션에 연 프로젝트, 그다음 최근 방문 순(렌더 때 현재 목록과 대조한다) */
  const [lastProjectId, setLastProjectId] = useState<string | undefined>(undefined);
  const [recentProjectIds, setRecentProjectIds] = useState<string[]>([]);
  const [navCollapsed, setNavCollapsed] = useState(false);
  const shellRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setNavigationOpen(false);
  }, [location.key, mobile]);

  /** 벨 배지 — 인박스의 읽지 않음 수(미뤄 둔 것·보관한 것 제외). 못 읽으면 배지만 숨긴다(벨은 그대로 인박스를 연다) */
  const reloadNotifications = () =>
    void listNotificationInbox({ filter: "unread", limit: 1 }).then(
      (page) => setUnreadCount(page.unreadCount),
      () => setUnreadCount(0),
    );

  useEffect(() => {
    // 개인 설정에서 프로필 사진을 바꾸면 상단바 아바타도 바로 따라간다(새로고침 없이)
    const loadMe = () =>
      void getCurrentUser().then((user) => {
        // 즐겨찾기·만들기 초안은 사용자별 — 현재 사용자를 알자마자 uiStore 자리를 맞춘다
        setUiUser(user.id);
        setMe(user);
      });
    // 사이드바 접힘 — 상단바 토글의 aria-expanded가 사이드바 자체 토글과 같은 값을 보게 구독한다
    const loadNavState = () => {
      void isSideNavCollapsed().then(setNavCollapsed);
      void listRecentProjectIds().then(setRecentProjectIds);
    };
    loadMe();
    reloadNotifications();
    loadNavState();
    void getInstalledProducts().then((products) => setInstalled({ ...products, alm: true }));
    window.addEventListener(AVATAR_CHANGED_EVENT, loadMe);
    window.addEventListener(INBOX_CHANGED_EVENT, reloadNotifications);
    window.addEventListener(UI_CHANGED_EVENT, loadNavState);
    return () => {
      window.removeEventListener(AVATAR_CHANGED_EVENT, loadMe);
      window.removeEventListener(INBOX_CHANGED_EVENT, reloadNotifications);
      window.removeEventListener(UI_CHANGED_EVENT, loadNavState);
    };
  }, []);

  // 현재 URL의 프로젝트 — 전역 만들기 모달의 기본 프로젝트
  const currentProjectId = location.pathname.match(/^\/projects\/([^/]+)/)?.[1];
  const currentProject = projects.find((p) => p.id === currentProjectId);

  // 프로젝트 방문 기록 → 홈의 최근 작업 재개 데이터
  useEffect(() => {
    if (!currentProject) return;
    setLastProjectId(currentProject.id);
    void recordProjectVisit(currentProject.id);
  }, [currentProject?.id]);

  const openSearch = () => {
    setSearchQuery("");
    setSearchOpen(true);
  };

  /** `/` — 지라처럼 상단바 검색란에 포커스(첫 글자에 검색 모달이 열린다). 좁은 화면은 검색란이 없어 모달을 연다 */
  const focusSearch = () => {
    const input = shellRef.current?.querySelector<HTMLInputElement>(":scope > header input[type='search']");
    if (input) input.focus();
    else openSearch();
  };

  // 지라 클라우드 전역 단축키 — 모달이 열려 있거나 입력 중이면 동작하지 않는다(useKeyboardShortcuts)
  useKeyboardShortcuts({
    "?": () => setShortcutHelpOpen(true),
    "/": focusSearch,
    c: () => {
      if (projects.length > 0) setCreateOpen(true);
    },
    "g d": () => navigate("/dashboards"),
    "g p": () => navigate("/projects"),
    "g b": () => {
      if (currentProject) navigate(`/projects/${currentProject.id}/board`);
    },
    "g i": () => navigate(currentProject ? `/projects/${currentProject.id}/issues` : "/search"),
    // Linear g i(Inbox) 자리는 지라 이슈 목록이 쓰고 있어 인박스는 g n(notifications)
    "g n": () => navigate("/notifications"),
  });

  const openIssue = (issue: Issue) => {
    setSearchOpen(false);
    navigate(`/projects/${issue.projectId}/issues?issue=${issue.key}`);
  };

  const workMate = isWorkMatePath(location.pathname);
  const products = switcherProducts(installed, pickWorkMateProjectId(projects, [lastProjectId, ...recentProjectIds]));
  /**
   * 같은 앱 안(WorkTrack ↔ WorkMate)은 새로 고침 없이 라우터로, WorkPage는 링크 그대로.
   * DS ProductSwitcher(0.19.1~)는 수정 키 없는 주 버튼 클릭에서만 이 콜백을 부른다 — Ctrl/Cmd·가운데 클릭은
   * 앵커 기본 동작(새 탭)으로 가므로 여기서 수정 키를 다시 거르지 않는다.
   */
  const navigateProduct = (product: ProductSwitcherProduct, event: { preventDefault: () => void }) => {
    if (!product.href.startsWith("/alm/")) return;
    event.preventDefault();
    navigate(product.href.slice("/alm".length));
  };
  const showNavToggle = !mobile && !isSettingsPath(location.pathname);
  const brand = (
    <span className="alm-topbar-brand">
      {showNavToggle ? (
        <Button
          variant="ghost"
          iconOnly
          className="topbar-icon"
          iconBefore={<PanelLeft size={18} aria-hidden="true" />}
          aria-label="사이드바 접기/펴기"
          aria-expanded={!navCollapsed}
          title={navCollapsed ? "사이드바 펼치기" : "사이드바 접기"}
          onClick={() => void setSideNavCollapsed(!navCollapsed)}
        />
      ) : null}
      <ProductSwitcher
        current={workMate ? "workmate" : "alm"}
        products={products}
        onNavigate={navigateProduct}
      />
    </span>
  );
  const createAction = projects.length > 0 ? (
    <Button iconBefore={<Plus size={16} aria-hidden="true" />} onClick={() => setCreateOpen(true)}>
      만들기
    </Button>
  ) : null;
  const mobileCreateAction = projects.length > 0 ? (
    <Button
      iconBefore={<Plus size={16} aria-hidden="true" />}
      aria-label="이슈 만들기"
      title="이슈 만들기"
      onClick={() => setCreateOpen(true)}
    >
      만들기
    </Button>
  ) : null;
  const searchField = (
    <label className="alm-global-search">
      <Search size={16} aria-hidden="true" />
      <input
        type="search"
        aria-label="전역 검색"
        placeholder="이슈, 프로젝트 검색"
        onChange={(event) => {
          const query = event.currentTarget.value;
          if (!query.trim()) return;
          setSearchQuery(query);
          setSearchOpen(true);
          event.currentTarget.value = "";
        }}
      />
      <kbd aria-hidden="true">/</kbd>
    </label>
  );
  /** 벨 = 인박스 열기(Linear Inbox 전체 화면) */
  const openNotifications = () => {
    reloadNotifications();
    navigate("/notifications");
  };
  const notificationAction = (
    <Button
      variant="ghost"
      className="notification-bell topbar-icon"
      aria-label={unreadCount > 0 ? `알림 ${unreadCount}개 미읽음` : "알림"}
      aria-keyshortcuts="G N"
      title="인박스 열기 (g n)"
      onClick={openNotifications}
    >
      <Bell size={18} />
      {unreadCount > 0 ? <Badge appearance="point">{unreadCount}</Badge> : null}
    </Button>
  );
  const accountActions = (
    <>
      <SettingsMenu
        onOpenCommandPalette={openCommandPalette}
        onOpenShortcutHelp={() => setShortcutHelpOpen(true)}
      />
      {me || authUser ? (
        <AccountMenu
          user={me}
          label={authUser?.name ?? authUser?.email ?? me?.name ?? "사용자"}
          onLogout={authUser ? () => void logout() : undefined}
        />
      ) : null}
    </>
  );
  const navigation = isSettingsPath(location.pathname) ? (
    <SettingsSideNav projects={projects} />
  ) : (
    <GlobalSideNav projects={projects} forceExpanded={mobile} />
  );

  return (
    <div ref={shellRef} className={mobile ? "app-shell app-shell-mobile" : "app-shell"}>
      {mobile ? (
        <header className="app-mobile-topbar">
          <Modal
            trigger={
              <Button
                variant="ghost"
                iconBefore={<Menu size={20} />}
                aria-label="내비게이션 열기"
              />
            }
            title="내비게이션"
            open={navigationOpen}
            onOpenChange={setNavigationOpen}
            className="app-mobile-navigation"
          >
            {navigation}
            <div className="app-mobile-account-actions">{accountActions}</div>
          </Modal>
          {brand}
          <div className="app-mobile-actions">
            <Button
              variant="ghost"
              iconBefore={<Search size={18} />}
              aria-label="이슈 검색 열기"
              onClick={openSearch}
            />
            {mobileCreateAction}
            {notificationAction}
          </div>
        </header>
      ) : <TopBar
        brand={brand}
        searchTrailing={
          <>
            {searchField}
            {createAction}
          </>
        }
        actions={
          <>
            {notificationAction}
            {accountActions}
          </>
        }
      />}
      <AnnouncementBanner />
      <div className="app-body">
        {/* 설정에 들어오면 전역 사이드바 자리를 설정 메뉴가 차지한다 — 지라의 프로젝트 설정 사이드바 */}
        {mobile ? null : navigation}
        <div className="app-shell-content">
          <Outlet />
        </div>
      </div>

      {createOpen ? (
        <LazyModal title="이슈 만들기" onClose={() => setCreateOpen(false)}>
          <CreateIssueModal
            projects={projects}
            defaultProjectId={currentProject?.id}
            open
            onOpenChange={setCreateOpen}
            onCreated={(issue) => navigate(`/projects/${issue.projectId}/issues?issue=${issue.key}`)}
          />
        </LazyModal>
      ) : null}
      {searchOpen ? (
        <LazyModal title="이슈 검색" onClose={() => setSearchOpen(false)}>
          <SearchModal
            projects={projects}
            initialQuery={searchQuery}
            open
            onOpenChange={setSearchOpen}
            onNavigate={openIssue}
            onAdvanced={(query) => {
              setSearchOpen(false);
              navigate(`/search?q=${encodeURIComponent(query)}`);
            }}
            onAql={(aql) => {
              setSearchOpen(false);
              navigate(`/search?aql=${encodeURIComponent(aql)}`);
            }}
          />
        </LazyModal>
      ) : null}
      <ShortcutHelpModal open={shortcutHelpOpen} onOpenChange={setShortcutHelpOpen} />
      <CommandPaletteHost
        projects={projects}
        currentProject={currentProject}
        onCreateIssue={() => setCreateOpen(true)}
        onShowShortcuts={() => setShortcutHelpOpen(true)}
        onOpenNotifications={openNotifications}
      />
    </div>
  );
}
