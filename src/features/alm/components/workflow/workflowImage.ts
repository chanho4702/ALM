/**
 * 워크플로 그림 저장(PNG) — 화면과 같은 장면(`WorkflowScene`)을 캔버스 2D에 직접 그린다.
 *
 * DOM을 통째로 이미지로 바꾸는 라이브러리를 쓰지 않는 이유: 화면에 보이는 만큼이 아니라 **전체 그림**이 필요하고,
 * 본문 서체(Pretendard)는 유니코드 조각 수백 개라 DOM 복제 방식은 서체를 다시 내려받아 넣거나 잃는다.
 * 캔버스 2D는 문서에 이미 올라온 서체를 그대로 쓴다. 의존성도 늘지 않는다.
 */
import type { StatusColor, WorkflowLayout, WorkflowStatus } from "../../store/types";
import { NODE_HEIGHT, NODE_WIDTH } from "../workflowLayout";
import type { ResolvedLine } from "./workflowLines";
import { LINE_COLOR_TOKEN, LINE_DASH } from "./workflowLines";
import type { Rect } from "./workflowRoutes";
import { endMarks, roundedPath, trimEnd } from "./workflowRoutes";
import type { LineText, SceneLabel, WorkflowScene } from "./workflowScene";
import {
  BAND_HEADER,
  CHIP_LINE,
  LABEL_PAD_X,
  LABEL_PAD_Y,
  LINE_SLOT,
  NAME_FONT,
  NAME_LINE,
  SUB_FONT,
  SUB_LINE,
  ruleLine,
} from "./workflowScene";

export interface WorkflowImageInput {
  /** 캔버스가 들어 있는 요소 — 색 토큰과 아이콘 모양을 여기서 읽는다 */
  root: HTMLElement;
  scene: WorkflowScene;
  statuses: WorkflowStatus[];
  positions: WorkflowLayout;
  startId: string | null;
  categoryName: (status: WorkflowStatus) => string;
}

/** 브라우저가 안전하게 만들 수 있는 캔버스 한 변의 한계 */
const MAX_SIDE = 8000;

export function imageScale(bounds: Rect): number {
  return Math.min(2, MAX_SIDE / Math.max(bounds.width, bounds.height));
}

/** 글자를 `max` 폭에 맞게 `lines`줄로 — 넘치면 마지막 줄을 줄임표로 */
export function wrapText(measure: (text: string) => number, text: string, max: number, lines: number): string[] {
  const out: string[] = [];
  let rest = text;
  while (rest && out.length < lines) {
    if (measure(rest) <= max) {
      out.push(rest);
      return out;
    }
    const last = out.length === lines - 1;
    let end = rest.length;
    while (end > 1 && measure(rest.slice(0, end) + (last ? "…" : "")) > max) end--;
    if (!last) {
      const space = rest.lastIndexOf(" ", end);
      if (space > 0) end = space;
    }
    out.push(rest.slice(0, end).trimEnd() + (last ? "…" : ""));
    rest = rest.slice(end).trimStart();
  }
  return out;
}

export async function saveWorkflowImage(input: WorkflowImageInput): Promise<void> {
  const canvas = await drawWorkflow(input);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!blob) throw new Error("이 브라우저에서 그림을 만들 수 없습니다");
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "워크플로.png";
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function drawWorkflow({
  root,
  scene,
  statuses,
  positions,
  startId,
  categoryName,
}: WorkflowImageInput): Promise<HTMLCanvasElement> {
  const { bounds } = scene;
  const scale = imageScale(bounds);
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bounds.width * scale);
  canvas.height = Math.round(bounds.height * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("이 브라우저에서 그림을 만들 수 없습니다");
  ctx.scale(scale, scale);
  ctx.translate(-bounds.x, -bounds.y);
  ctx.textBaseline = "middle";
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  const style = getComputedStyle(root);
  const token = (name: string) => style.getPropertyValue(name).trim() || "#000";
  const family = token("--chanho-font-family-sans");
  const font = (size: number, weight = 400) => {
    ctx.font = `${weight} ${size}px ${family}`;
  };
  const surface = token("--chanho-color-background-surface-raised");
  const base = token("--chanho-color-background-subtle");
  const ink = token("--chanho-color-text-default");
  const subtle = token("--chanho-color-text-subtle");
  const lineColor = (color: StatusColor) => token(LINE_COLOR_TOKEN[color]);
  const mix = (color: string, alpha: number, draw: () => void) => {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color;
    ctx.strokeStyle = color;
    draw();
    ctx.restore();
  };
  const box = (r: Rect, radius: number) => {
    ctx.beginPath();
    ctx.roundRect(r.x, r.y, r.width, r.height, radius);
  };
  const measure = (text: string) => ctx.measureText(text).width;

  const icons = new Map<string, HTMLImageElement>();
  const icon = async (selector: string, color: string, size: number) => {
    const key = `${selector}|${color}`;
    let image = icons.get(key);
    if (!image) {
      const svg = root.querySelector<SVGElement>(`${selector} svg`);
      if (!svg) return null;
      image = new Image();
      image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(iconMarkup(svg, color, size * 4))}`;
      await image.decode();
      icons.set(key, image);
    }
    return image;
  };
  const drawIcon = async (selector: string, color: string, x: number, y: number, size: number) => {
    const image = await icon(selector, color, size);
    if (image) ctx.drawImage(image, x, y, size, size);
  };

  ctx.fillStyle = base;
  ctx.fillRect(bounds.x, bounds.y, bounds.width, bounds.height);

  // 의미 구간
  scene.bands.forEach((band, i) => {
    if (i % 2 === 1) {
      mix(ink, 0.035, () => ctx.fillRect(band.x, bounds.y, band.width, bounds.height));
    }
    font(13, 600);
    ctx.fillStyle = subtle;
    ctx.fillText(band.label, band.x + 16, bounds.y + BAND_HEADER / 2);
  });

  // 선
  for (const link of scene.links) {
    const points = scene.routes.get(link.id)?.points;
    if (!points) continue;
    const color = lineColor(link.line.color);
    const { marks, trim } = endMarks(points, link.line.end);
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = link.spine ? 2.5 : 1.75;
    ctx.setLineDash(LINE_DASH[link.line.line]);
    ctx.stroke(new Path2D(roundedPath(trimEnd(points, trim))));
    ctx.setLineDash([]);
    ctx.lineWidth = 1.75;
    for (const mark of marks) {
      const path = new Path2D(mark.d);
      if (mark.filled) ctx.fill(path);
      ctx.stroke(path);
    }
  }

  /** 이름 → 규칙 → 태그를 그린다. `x`는 가운데 */
  const drawName = async (text: LineText, line: ResolvedLine, x: number, y: number, max: number) => {
    const color = lineColor(line.color);
    font(NAME_FONT, text.named ? 600 : 500);
    const [name] = wrapText(measure, text.name, max - 18, 1);
    const left = x - (measure(name) + 18) / 2;
    await drawIcon(`[data-wf-icon="${line.type}"]`, color, left, y + 3, 14);
    ctx.fillStyle = color;
    ctx.fillText(name, left + 18, y + NAME_LINE / 2);
  };
  const drawRule = async (text: LineText, x: number, y: number, max: number, lines: number) => {
    font(SUB_FONT);
    const lock = text.gated ? 17 : 0;
    const rows = wrapText(measure, ruleLine(text), max - lock, lines);
    for (const [i, row] of rows.entries()) {
      const left = x - (measure(row) + (i === 0 ? lock : 0)) / 2;
      if (i === 0 && lock) await drawIcon(`[data-wf-icon="lock"]`, subtle, left, y + 2, 13);
      ctx.fillStyle = subtle;
      ctx.fillText(row, left + (i === 0 ? lock : 0), y + i * SUB_LINE + SUB_LINE / 2);
    }
    return rows.length * SUB_LINE;
  };
  const tagRow = (tags: string[], short: boolean) => {
    const shown = short ? tags.slice(0, 1) : tags;
    font(SUB_FONT - 1, 500);
    const parts = shown.map((tag) => ({ text: tag, width: measure(tag) + 14, chip: true }));
    if (shown.length < tags.length) {
      const more = `외 ${tags.length - shown.length}`;
      parts.push({ text: more, width: measure(more), chip: false });
    }
    return { parts, width: parts.reduce((sum, p) => sum + p.width + 4, -4) };
  };
  const drawTags = (tags: string[], short: boolean, left: number, y: number) => {
    const { parts } = tagRow(tags, short);
    let x = left;
    for (const part of parts) {
      if (part.chip) {
        mix(ink, 0.09, () => {
          box({ x, y: y + 1, width: part.width, height: 18 }, 9);
          ctx.fill();
        });
      }
      ctx.fillStyle = part.chip ? ink : subtle;
      ctx.fillText(part.text, x + (part.chip ? 7 : 0), y + 10);
      x += part.width + 4;
    }
  };
  const drawLabel = async (label: SceneLabel, line: ResolvedLine) => {
    const cx = label.x + label.width / 2;
    const { text } = label;
    if (label.key === "stacked") {
      await drawName(text, line, cx, label.y, label.width);
      let y = label.y + NAME_LINE + LINE_SLOT;
      if (text.rule) y += await drawRule(text, cx, y, label.width, 2);
      if (text.tags.length > 0) drawTags(text.tags, true, cx - tagRow(text.tags, true).width / 2, y);
      return;
    }
    ctx.fillStyle = surface;
    box(label, 6);
    ctx.fill();
    mix(lineColor(line.color), 0.4, () => {
      ctx.lineWidth = 1;
      ctx.stroke();
    });
    if (label.key === "icon") {
      await drawIcon(`[data-wf-icon="${line.type}"]`, lineColor(line.color), cx - 7, label.y + 6, 14);
      return;
    }
    if (label.key === "block" || label.key === "name") {
      let y = label.y + LABEL_PAD_Y;
      await drawName(text, line, cx, y, label.width - LABEL_PAD_X);
      y += NAME_LINE;
      if (label.key === "name") return;
      if (text.rule) y += await drawRule(text, cx, y, label.width - LABEL_PAD_X, 1);
      if (text.tags.length > 0) drawTags(text.tags, true, cx - tagRow(text.tags, true).width / 2, y);
      return;
    }
    // 한 줄 — 왼쪽부터 이름, 규칙, 태그
    const color = lineColor(line.color);
    const y = label.y + LABEL_PAD_Y;
    let x = label.x + LABEL_PAD_X;
    await drawIcon(`[data-wf-icon="${line.type}"]`, color, x, y + 3, 14);
    x += 18;
    font(NAME_FONT, text.named ? 600 : 500);
    const [name] = wrapText(measure, text.name, 150, 1);
    ctx.fillStyle = color;
    ctx.fillText(name, x, y + NAME_LINE / 2);
    x += measure(name) + 8;
    if (text.rule) {
      if (text.gated) {
        await drawIcon(`[data-wf-icon="lock"]`, subtle, x, y + 4, 13);
        x += 17;
      }
      font(SUB_FONT);
      const [rule] = wrapText(measure, ruleLine(text), 160, 1);
      ctx.fillStyle = subtle;
      ctx.fillText(rule, x, y + NAME_LINE / 2);
      x += measure(rule) + 8;
    }
    if (text.tags.length > 0) drawTags(text.tags, label.key === "inline-short", x, y);
  };
  const lineOf = new Map(scene.links.map((l) => [l.id, l.line]));
  for (const label of scene.labels.values()) await drawLabel(label, lineOf.get(label.id)!);

  // 카드
  for (const status of statuses) {
    const at = positions[status.id];
    if (!at) continue;
    const accent = status.color && status.color !== "neutral" ? lineColor(status.color) : subtle;
    const card = { x: at.x, y: at.y, width: NODE_WIDTH, height: NODE_HEIGHT };
    ctx.fillStyle = surface;
    box(card, 8);
    ctx.fill();
    mix(accent, 0.08, () => ctx.fill());
    mix(accent, 0.55, () => {
      ctx.lineWidth = 1.25;
      ctx.stroke();
    });
    font(16, 600);
    const rows = wrapText(measure, status.name, NODE_WIDTH - 18, 2);
    const top = at.y + (NODE_HEIGHT - 18 - rows.length * 19) / 2;
    await drawIcon(`.react-flow__node[data-id="${CSS.escape(status.id)}"] .status-glyph`, accent, at.x + 9, top, 16);
    font(SUB_FONT, 500);
    ctx.fillStyle = subtle;
    const category = status.id === startId ? `${categoryName(status)} · 시작` : categoryName(status);
    ctx.fillText(wrapText(measure, category, NODE_WIDTH - 42, 1)[0], at.x + 30, top + 8.5);
    font(16, 600);
    ctx.fillStyle = ink;
    rows.forEach((row, i) => ctx.fillText(row, at.x + 9, top + 27.5 + i * 19));
    // 칩은 카드 아랫변에 걸쳐 앉는다 — 카드보다 나중에 그린다
    for (const global of (scene.globals.get(status.id) ?? []).slice(0, 1)) {
      const cx = at.x + NODE_WIDTH / 2;
      let y = at.y + NODE_HEIGHT - 8;
      const more = (scene.globals.get(status.id)?.length ?? 1) - 1;
      font(SUB_FONT, 600);
      const chip = more > 0 ? `어디서나 외 ${more}` : "어디서나";
      const chipWidth = measure(chip) + 34;
      const color = lineColor(global.line.color);
      ctx.fillStyle = surface;
      box({ x: cx - chipWidth / 2, y, width: chipWidth, height: CHIP_LINE }, CHIP_LINE / 2);
      ctx.fill();
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.5;
      ctx.setLineDash(LINE_DASH[global.line.line]);
      ctx.stroke();
      ctx.setLineDash([]);
      await drawIcon(`[data-wf-icon="${global.line.type}"]`, color, cx - chipWidth / 2 + 9, y + 5.5, 13);
      font(SUB_FONT, 600);
      ctx.fillStyle = color;
      ctx.fillText(chip, cx - chipWidth / 2 + 26, y + CHIP_LINE / 2);
      y += CHIP_LINE;
      if (global.text.named) {
        font(NAME_FONT, 600);
        ctx.fillStyle = color;
        const [name] = wrapText(measure, global.text.name, NODE_WIDTH + 20, 1);
        ctx.fillText(name, cx - measure(name) / 2, y + NAME_LINE / 2);
        y += NAME_LINE;
      }
      if (global.text.rule) y += await drawRule(global.text, cx, y, NODE_WIDTH + 40, 1);
      if (global.text.tags.length > 0) drawTags(global.text.tags, true, cx - tagRow(global.text.tags, true).width / 2, y);
    }
  }
  return canvas;
}

/** 화면의 아이콘을 홀로 선 SVG 문서로 옮긴다 */
export function iconMarkup(svg: SVGElement, color: string, size: number): string {
  const copy = svg.cloneNode(true) as SVGElement;
  // lucide는 xmlns를 일반 속성으로 달아 둔다. 직렬화가 요소의 네임스페이스로 선언을 또 내면 같은 속성이 둘이라
  // 깨진 XML이 되고 그림 저장 전체가 실패한다 — 선언은 직렬화에 맡긴다
  copy.removeAttribute("xmlns");
  copy.setAttribute("width", String(size));
  copy.setAttribute("height", String(size));
  copy.setAttribute("stroke", color);
  return new XMLSerializer().serializeToString(copy);
}
