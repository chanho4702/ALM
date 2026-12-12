import { Card, PageHeader } from "@chanho/react";
import { Route, Routes, useNavigate, useParams } from "react-router";
import { useOrgProfile } from "../components/OrgAccountGate";
import { JIRA_IMPORT_BASE } from "../components/SettingsSideNav";
import type { Project } from "../store/types";
import { JobDetail } from "./JobDetail";
import { JobList } from "./JobList";
import { NewJob } from "./NewJob";
import "./jira-import.css";

export interface JiraImportPageProps {
  projects: Project[];
  onProjectsChanged: () => void | Promise<void>;
}

/**
 * Jira에서 가져오기(`/settings/jira-import/*`) — 작업 목록 · 새 작업(원본 단계) · 작업 상세(점검~결과).
 * 서버가 전역 관리자만 받으므로 화면도 여기서 막는다.
 */
export function JiraImportPage({ projects, onProjectsChanged }: JiraImportPageProps) {
  const { isGlobalAdmin } = useOrgProfile();
  if (!isGlobalAdmin) {
    return (
      <main className="project-list-content settings-page">
        <PageHeader title="Jira에서 가져오기" />
        <Card padding="lg" title="전역 관리자만 쓸 수 있습니다">
          <p className="dash-empty">
            다른 사이트의 글을 한꺼번에 옮기는 일이라 전역 관리자 권한이 필요합니다. 필요하면 관리자에게 요청하세요.
          </p>
        </Card>
      </main>
    );
  }
  return (
    <main className="project-list-content settings-page jira-import-page">
      <Routes>
        <Route index element={<JobList />} />
        <Route path="new" element={<NewJob />} />
        <Route path=":jobId" element={<JobRoute projects={projects} onProjectsChanged={onProjectsChanged} />} />
      </Routes>
    </main>
  );
}

/** 작업을 바꾸면 화면 상태(고른 단계·입력)를 버린다 */
function JobRoute(props: JiraImportPageProps) {
  const { jobId = "" } = useParams();
  const navigate = useNavigate();
  return <JobDetail key={jobId} jobId={jobId} onLeave={() => navigate(JIRA_IMPORT_BASE)} {...props} />;
}
