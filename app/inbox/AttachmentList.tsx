import type { SourceChannel } from "@/lib/messages";
import { attachmentKind, ATTACHMENT_KIND_LABELS, gmailAttachmentPreviewUrl } from "./attachments";

export function AttachmentList({
  channel,
  messageId,
  names,
}: {
  channel: SourceChannel;
  messageId: string;
  names: string[];
}) {
  if (names.length === 0) return null;

  return (
    <div className="attachments" aria-label="첨부 파일">
      {names.map((name, index) => {
        const kind = attachmentKind(name);
        const label = `${ATTACHMENT_KIND_LABELS[kind]} · ${name}`;
        const href = gmailAttachmentPreviewUrl(channel, messageId, index, name);
        return href ? (
          <a
            key={`${String(index)}-${name}`}
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`${label} 미리보기, 새 탭에서 열기`}
          >
            {kind === "image" && (
              // 인증된 원본 첨부 경로를 직접 사용하며 화면에 들어올 때만 불러온다.
              // eslint-disable-next-line @next/next/no-img-element
              <img
                className="attachment-thumbnail"
                src={href}
                alt=""
                loading="lazy"
                onError={(event) => {
                  event.currentTarget.hidden = true;
                }}
              />
            )}
            <span>{label}</span>
          </a>
        ) : (
          <span key={`${String(index)}-${name}`}>{label}</span>
        );
      })}
    </div>
  );
}
