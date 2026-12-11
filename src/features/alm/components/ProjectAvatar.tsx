import type { Project } from "../store/types";
import { TYPE_ICONS } from "./typeIcons";

/** 타일 6색 틴트(Work 리디자인 D10) — 저장된 진한 색 대신 부드러운 틴트로 그린다. 값은 app.css의 토큰 클래스 */
export type ProjectTone = "lavender" | "yellow" | "green" | "red" | "teal" | "gray";

const TONES: readonly ProjectTone[] = ["lavender", "yellow", "green", "red", "teal", "gray"];

/** 키 문자열 → 6색 중 하나. 같은 프로젝트는 항상 같은 색을 갖는다 */
function toneFromKey(key: string): ProjectTone {
  let hash = 0;
  for (const ch of key) hash = (hash * 31 + ch.charCodeAt(0)) % 360;
  return TONES[hash % TONES.length];
}

/**
 * 프로젝트 색 선택지 — 이름(value)을 저장한다(토큰 밖 hex를 저장하지 않는다). 저장 값은 그대로 두고
 * 그리는 색만 6색 틴트로 매핑한다 — 파랑·보라는 연보라, 분홍은 빨강, 주황은 노랑(D10).
 */
export const PROJECT_COLOR_OPTIONS: { value: string; label: string; tone: ProjectTone }[] = [
  { value: "blue", label: "파랑", tone: "lavender" },
  { value: "teal", label: "청록", tone: "teal" },
  { value: "green", label: "초록", tone: "green" },
  { value: "purple", label: "보라", tone: "lavender" },
  { value: "pink", label: "분홍", tone: "red" },
  { value: "orange", label: "주황", tone: "yellow" },
  { value: "red", label: "빨강", tone: "red" },
];

/** 프로젝트가 그려질 타일 색 — 고른 색이 있으면 그 매핑, 없으면 키 해시 */
export function projectTone(project: { key: string; color?: string | null }): ProjectTone {
  return PROJECT_COLOR_OPTIONS.find((c) => c.value === project.color)?.tone ?? toneFromKey(project.key);
}

export interface ProjectAvatarProps {
  project: Pick<Project, "key"> & Partial<Pick<Project, "icon" | "color">>;
  /** sm 20px(사이드바) · md 32px(헤더/카드) · lg 40px(프로젝트 헤더) */
  size?: "sm" | "md" | "lg";
  className?: string;
}

const ICON_PX = { sm: 12, md: 18, lg: 22 } as const;

/**
 * 프로젝트 타일 — 6색 틴트 사각 + 키 이니셜(Work 리디자인 D10).
 * 세부 설정에서 아이콘/색을 고르면 그것을 쓰고, 없으면 키 해시 색 + 이니셜.
 */
export function ProjectAvatar({ project, size = "md", className }: ProjectAvatarProps) {
  const Icon = project.icon ? TYPE_ICONS[project.icon] : undefined;
  return (
    <span
      className={["project-avatar2", `project-avatar2-${size}`, `project-avatar2-tone-${projectTone(project)}`, className]
        .filter(Boolean)
        .join(" ")}
      aria-hidden
    >
      {Icon ? <Icon size={ICON_PX[size]} /> : project.key.charAt(0)}
    </span>
  );
}
