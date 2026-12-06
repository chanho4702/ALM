/**
 * 이슈 첨부 크기 상한 — 서버 `ALM_MAX_ATTACHMENT_MB`(기본 20MB) 하나에 맞춘다.
 * 서버 multipart 요청 상한은 파일 상한 + 1MB(경계·헤더 여유), nginx 업로드 경로는 21m이다 —
 * 화면·스토어는 파일 크기만 본다. 상한을 바꾸면 서버 env와 이 값을 함께 바꾼다.
 */
export const ATTACHMENT_MAX_MB = 20;
export const ATTACHMENT_MAX_BYTES = ATTACHMENT_MAX_MB * 1024 * 1024;

/** 너무 큰 파일 — 올리기 전 검사와 서버 413 응답이 같은 문구를 쓴다 */
export const ATTACHMENT_TOO_LARGE_MESSAGE = `첨부 파일은 ${ATTACHMENT_MAX_MB}MB 이하만 올릴 수 있습니다`;

export function isAttachmentTooLarge(file: { size: number }): boolean {
  return file.size > ATTACHMENT_MAX_BYTES;
}

/** 올리기 전 검사 — 상한을 넘으면 파일 이름과 함께 막는다(네트워크로 보내지 않는다) */
export function assertAttachmentSize(file: { name: string; size: number }): void {
  if (isAttachmentTooLarge(file)) throw new Error(`${ATTACHMENT_TOO_LARGE_MESSAGE}: ${file.name}`);
}

/** 서버 `/attachments/{id}/inline`이 내주는 이미지 형식(F-09) — 그 밖은 inline이 거부한다 */
export const INLINE_IMAGE_TYPES: readonly string[] = ["image/png", "image/jpeg", "image/gif", "image/webp"];

/**
 * PDF 미리보기 상한 — 이보다 큰 PDF는 메모리에 Blob으로 올리지 않고 내려받기로 안내한다.
 * 올리기 상한(20MB)보다 넉넉하다: 서버 `ALM_MAX_ATTACHMENT_MB`를 올린 설치나 옛 첨부도 미리보기가 무한정 커지지 않게.
 */
export const PDF_PREVIEW_MAX_MB = 50;
export const PDF_PREVIEW_MAX_BYTES = PDF_PREVIEW_MAX_MB * 1024 * 1024;

/**
 * 미리보기 방식 — 이미지(썸네일·라이트박스)와 PDF(모달 안 iframe)는 inline API(서버 84a4db5: PDF도 CSP sandbox로
 * 인라인), 그 밖은 내려받기만.
 */
export function attachmentPreviewKind(contentType: string): "image" | "pdf" | null {
  const type = contentType.split(";")[0].trim().toLowerCase();
  if (INLINE_IMAGE_TYPES.includes(type)) return "image";
  if (type === "application/pdf") return "pdf";
  return null;
}
