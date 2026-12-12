// 목업 원본 Jira — 이관 화면 6단계를 백엔드 없이 끝까지 시연하는 작은 프로젝트 하나.
import type { JiraSourceProject, JiraValueKind } from "../model/jiraImport";

export const SOURCE_PROJECTS: JiraSourceProject[] = [
  { id: "10000", key: "DEMO", name: "데모 서비스" },
  { id: "10001", key: "OPS", name: "운영 요청" },
];

export interface SourceValue {
  kind: JiraValueKind;
  sourceId: string;
  name: string;
  email?: string;
  /** 이름·이메일이 같아 자동으로 짝짓는 값 */
  exact?: string;
  /** 확인이 필요한 추천 */
  suggest?: string;
}

export const SOURCE_VALUES: SourceValue[] = [
  { kind: "TYPE", sourceId: "1", name: "작업", exact: "task" },
  { kind: "TYPE", sourceId: "2", name: "버그", exact: "bug" },
  { kind: "TYPE", sourceId: "3", name: "New Feature", suggest: "story" },
  { kind: "STATUS", sourceId: "10", name: "Open", suggest: "todo" },
  { kind: "STATUS", sourceId: "11", name: "진행 중", exact: "inprogress" },
  { kind: "STATUS", sourceId: "12", name: "Code Review", suggest: "inprogress" },
  { kind: "STATUS", sourceId: "13", name: "Closed", suggest: "done" },
  { kind: "PRIORITY", sourceId: "2", name: "High", exact: "high" },
  { kind: "PRIORITY", sourceId: "3", name: "Medium", exact: "medium" },
  { kind: "PRIORITY", sourceId: "(none)", name: "우선순위 없음", suggest: "medium" },
  { kind: "RESOLUTION", sourceId: "1", name: "Fixed", suggest: "DONE" },
  { kind: "LINK_TYPE", sourceId: "10000", name: "Blocks", exact: "blocks" },
  { kind: "LINK_TYPE", sourceId: "10003", name: "Tested by" },
  { kind: "USER", sourceId: "557058:a1", name: "이서연", email: "seoyeon@corp.example", exact: "u2" },
  { kind: "USER", sourceId: "557058:b2", name: "박준영", suggest: "u3" },
  { kind: "USER", sourceId: "557058:c3", name: "Mia Krystof" },
  { kind: "USER", sourceId: "557058:d4", name: "정하늘(퇴사)" },
];

export interface SourceIssue {
  number: number;
  title: string;
  type: string;
  status: string;
  priority: string;
  reporter: string;
  assignee: string | null;
  comments: { author: string; body: string }[];
  /** 첨부 수 — 1이면 본문에도 나오는 그림 */
  image?: boolean;
  worklog?: { author: string; hours: number };
  description: string;
  /** 첫 실행의 결과 — 비우면 성공 */
  outcome?: "PARTIAL" | "FAILED" | "SKIPPED";
}

const MIA = "557058:c3";
const SEOYEON = "557058:a1";
const JUNYOUNG = "557058:b2";
const HANEUL = "557058:d4";

const TABLE =
  '<table><tbody><tr><th><p>환경</p></th><th colspan="2"><p>결과</p></th></tr>' +
  '<tr><td rowspan="2"><p>운영</p></td><td><p>1차</p></td><td><p>성공</p></td></tr>' +
  "<tr><td><p>2차</p></td><td><p>시간 초과</p></td></tr></tbody></table>";

export const SOURCE_ISSUES: SourceIssue[] = [
  {
    number: 1,
    title: "로그인 화면이 느리게 열림",
    type: "2",
    status: "13",
    priority: "2",
    reporter: MIA,
    assignee: SEOYEON,
    image: true,
    worklog: { author: HANEUL, hours: 3.5 },
    description: `<h2>증상</h2><p>첫 화면이 열리는 데 <strong>6초</strong> 걸립니다.</p>{{image}}${TABLE}<pre><code class="language-sql">select count(*) from login_log;</code></pre>`,
    comments: [
      { author: MIA, body: "<p>오전 9시에 특히 심합니다.</p>" },
      { author: SEOYEON, body: "<p>인덱스를 추가해 1초 안으로 줄였습니다.</p>" },
    ],
  },
  { number: 2, title: "결제 실패 안내 문구 바꾸기", type: "1", status: "10", priority: "3", reporter: HANEUL, assignee: JUNYOUNG, description: "<p>영어 오류가 그대로 보입니다.</p>", comments: [{ author: JUNYOUNG, body: "<p>문구 초안을 올렸습니다.</p>" }] },
  { number: 3, title: "알림을 모아서 보내기", type: "3", status: "11", priority: "3", reporter: SEOYEON, assignee: SEOYEON, description: "<ul><li><p>10분마다 한 번</p></li><li><p>급한 알림은 바로</p></li></ul>", comments: [] },
  { number: 4, title: "첨부 내려받기 이름이 깨짐", type: "2", status: "12", priority: "2", reporter: MIA, assignee: null, image: true, description: "<p>한글 파일명이 깨집니다.</p>{{image}}", comments: [{ author: MIA, body: "<p>재현 화면을 첨부합니다.</p>" }], outcome: "PARTIAL" },
  { number: 5, title: "관리자 권한 점검", type: "1", status: "10", priority: "2", reporter: HANEUL, assignee: null, description: "<p>보안 수준이 걸린 이슈입니다.</p>", comments: [], outcome: "SKIPPED" },
  { number: 6, title: "주간 보고서 자동 만들기", type: "3", status: "10", priority: "(none)", reporter: JUNYOUNG, assignee: JUNYOUNG, description: "", comments: [] },
  { number: 7, title: "검색 결과 정렬 추가", type: "1", status: "13", priority: "3", reporter: MIA, assignee: SEOYEON, description: "<p>최근 수정순이 기본입니다.</p>", comments: [{ author: HANEUL, body: "<p>확인했습니다.</p>" }], worklog: { author: SEOYEON, hours: 2 } },
  { number: 8, title: "모바일에서 표가 잘림", type: "2", status: "11", priority: "3", reporter: SEOYEON, assignee: JUNYOUNG, description: TABLE, comments: [] },
  { number: 10, title: "비밀번호 규칙 안내", type: "1", status: "10", priority: "3", reporter: MIA, assignee: null, description: "<p>규칙을 입력란 아래에 적습니다.</p>", comments: [], outcome: "FAILED" },
  { number: 11, title: "화면 전환 속도 재기", type: "1", status: "12", priority: "3", reporter: JUNYOUNG, assignee: JUNYOUNG, description: "<p>먼저 지금 값을 잽니다.</p>", comments: [{ author: JUNYOUNG, body: "<p>평균 420ms입니다.</p>" }], worklog: { author: JUNYOUNG, hours: 1.5 } },
];
