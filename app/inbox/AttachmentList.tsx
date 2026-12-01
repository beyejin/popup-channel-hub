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
        const label = `${ATTACHMENT_KIND_LABELS[attachmentKind(name)]} · ${name}`;
        const href = gmailAttachmentPreviewUrl(channel, messageId, index, name);
        return href ? (
          <a
            key={`${String(index)}-${name}`}
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`${label} 미리보기, 새 탭에서 열기`}
          >
            {label}
          </a>
        ) : (
          <span key={`${String(index)}-${name}`}>{label}</span>
        );
      })}
    </div>
  );
}
