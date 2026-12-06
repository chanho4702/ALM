import { useEffect, useState } from "react";
import { Button, Modal, Spinner } from "@chanho/react";
import { Download, ExternalLink } from "lucide-react";
import type { Attachment } from "../store/types";
import { inlineAttachment } from "../store/jiraStore";
import { PDF_PREVIEW_MAX_BYTES, PDF_PREVIEW_MAX_MB } from "../store/attachmentLimits";

const revokeUrl = (url: string) => {
  if (typeof URL.revokeObjectURL === "function") URL.revokeObjectURL(url);
};

type PreviewState =
  | { status: "loading" }
  | { status: "ready"; url: string; blob: Blob }
  | { status: "error"; message: string }
  | { status: "tooLarge" };

/**
 * PDF 첨부 미리보기(N8 후속) — `<iframe src>`는 Authorization을 못 싣는다. 그래서 inline API(서버가 CSP sandbox·
 * nosniff·same-origin CORP로 내준다)를 인증 fetch로 받아 Blob → object URL로 모달 안 iframe에 띄운다.
 *
 * - Blob은 항상 `application/pdf`로 다시 감싼다 — 서버가 매직 바이트로 판별했지만, 화면이 HTML로 해석할 여지를 남기지 않는다.
 * - object URL은 닫을 때(언마운트) 해제한다. 받기 전에 닫으면 늦게 온 Blob은 URL을 만들지 않고 버린다.
 * - 상한({@link PDF_PREVIEW_MAX_MB}MB)을 넘으면 받지 않고 내려받기로 안내한다.
 * - 크기는 이미지 라이트박스와 같은 `xlarge`(960px) — 문서는 폭이 좁으면 읽을 수 없다.
 */
export function AttachmentPdfPreview({
  attachment,
  onClose,
  onDownload,
}: {
  attachment: Attachment;
  onClose: () => void;
  onDownload: (attachment: Attachment) => void;
}) {
  const tooLarge = attachment.sizeBytes > PDF_PREVIEW_MAX_BYTES;
  const [state, setState] = useState<PreviewState>(tooLarge ? { status: "tooLarge" } : { status: "loading" });

  useEffect(() => {
    if (tooLarge) return;
    let alive = true;
    let created: string | null = null;
    inlineAttachment(attachment.id).then(
      (raw) => {
        if (!alive) return;
        if (typeof URL.createObjectURL !== "function") {
          setState({ status: "error", message: "이 브라우저는 미리보기를 지원하지 않습니다" });
          return;
        }
        const blob = new Blob([raw], { type: "application/pdf" });
        created = URL.createObjectURL(blob);
        setState({ status: "ready", url: created, blob });
      },
      (error: unknown) => {
        if (alive) setState({ status: "error", message: error instanceof Error ? error.message : String(error) });
      },
    );
    return () => {
      alive = false;
      if (created) revokeUrl(created);
    };
  }, [attachment.id, tooLarge]);

  /** 새 탭은 모달과 수명이 달라 따로 URL을 만든다 — 탭이 문서를 읽을 시간을 두고 해제한다 */
  const openInNewTab = () => {
    if (state.status !== "ready") return;
    const url = URL.createObjectURL(state.blob);
    window.open(url, "_blank", "noopener");
    setTimeout(() => revokeUrl(url), 60_000);
  };

  return (
    <Modal
      trigger={<span hidden />}
      title={attachment.filename}
      open
      size="xlarge"
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      className="issue-attachment-pdf-preview"
    >
      <div className="issue-attachment-pdf-body">
        {state.status === "loading" ? (
          <div className="issue-attachment-pdf-status">
            {/* Spinner가 role=status로 읽어 준다 — 보이는 글은 시각 사용자용 */}
            <Spinner size="large" label="PDF 불러오는 중" />
            <span aria-hidden>PDF 불러오는 중</span>
          </div>
        ) : null}
        {state.status === "ready" ? (
          <iframe className="issue-attachment-pdf-frame" src={state.url} title={`${attachment.filename} PDF 미리보기`} />
        ) : null}
        {state.status === "error" ? (
          <div className="issue-attachment-pdf-status" role="alert">
            <strong>PDF를 미리 볼 수 없습니다</strong>
            <span>{state.message}</span>
          </div>
        ) : null}
        {state.status === "tooLarge" ? (
          <div className="issue-attachment-pdf-status" role="note">
            <strong>{`${PDF_PREVIEW_MAX_MB}MB를 넘는 PDF는 미리 보지 않습니다`}</strong>
            <span>내려받아서 여세요.</span>
          </div>
        ) : null}
      </div>
      <div className="issue-attachment-pdf-actions">
        {state.status === "ready" ? (
          <Button variant="subtle" size="small" iconBefore={<ExternalLink size={14} aria-hidden />} onClick={openInNewTab}>
            새 탭에서 열기
          </Button>
        ) : null}
        <Button
          variant={state.status === "ready" || state.status === "loading" ? "subtle" : "primary"}
          size="small"
          iconBefore={<Download size={14} aria-hidden />}
          onClick={() => onDownload(attachment)}
        >
          내려받기
        </Button>
      </div>
    </Modal>
  );
}
