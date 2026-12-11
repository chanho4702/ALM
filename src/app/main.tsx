// 서체 — DS 토큰의 첫 family 'Pretendard Variable'. 외부 CDN 없이(온프렘) 번들에 넣는다: dynamic-subset이라
// 글자 범위별 woff2로 쪼개져 화면에 쓰인 범위만 내려받는다. 토큰 CSS보다 먼저 싣는다.
import "pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css";
import "@chanho/tokens/css";
import "@chanho/react/styles.css";
import "@chanho/org-admin/styles.css";
import "./app.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router";
import { ToastProvider } from "@chanho/react";
import { App } from "./App";
import { applyTheme, readStoredTheme } from "../features/alm/components/ThemeToggle";
import { AuthGate } from "../auth/AuthGate";
import { installPreloadErrorHandler } from "../features/alm/components/newVersion";
import { NewVersionBanner } from "../features/alm/components/NewVersionBanner";
import { __simulateRemoteIssueChange } from "../features/alm/store/jiraStore";

// 첫 페인트 전에 저장된 테마를 적용해 깜빡임을 막는다
applyTheme(readStoredTheme());
// 배포로 사라진 청크를 받으려다 실패하면 화면을 깨뜨리지 않고 새 버전 안내를 띄운다(자동 새로고침 없음)
installPreloadErrorHandler();

// 목업 개발 화면 전용 — 콘솔에서 "다른 사람의 변경"을 흉내 내 실시간 하이라이트를 본다(REST 빌드에는 목업이 없어 undefined)
if (__simulateRemoteIssueChange) {
  (window as unknown as { __almSimulateRemoteChange?: typeof __simulateRemoteIssueChange }).__almSimulateRemoteChange =
    __simulateRemoteIssueChange;
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ToastProvider>
      <NewVersionBanner />
      <AuthGate>
        <BrowserRouter basename="/alm">
          <App />
        </BrowserRouter>
      </AuthGate>
    </ToastProvider>
  </StrictMode>,
);
