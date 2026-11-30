import type { ChatMessage } from "@/lib/conversations";
import { splitQuotedText } from "@/lib/quotes";
import { Avatar } from "./Avatar";
import { ChannelLogo } from "./ChannelLogo";
import { MessageBody } from "./MessageBody";
import { attachmentKind, ATTACHMENT_KIND_LABELS } from "./attachments";
import { tidyEmailText, tidyPreview } from "./text";
import { fullTimeLabel } from "./time";

// 보낸 사람 라벨의 `(Gmail)` 꼬리표는 스레드 카드에서는 필요 없다.
function senderName(label: string): string {
  return label.replace(/\s*\([^)]*\)$/, "");
}

function snippetOf(mail: ChatMessage): string {
  if (mail.bodyText === undefined) return "";
  return tidyPreview(tidyEmailText(splitQuotedText(mail.bodyText, { subject: mail.subject }).body));
}

/**
 * 같은 Gmail 스레드의 메일을 한 카드로 보여 준다. 가장 최근 메일은 펼치고 이전 메일은 한 줄로 접는다.
 * 검색 결과로 열린 메일(`highlightId`)은 펼친다. TC-S62.
 */
export function MailThread({
  subject,
  mails,
  highlightId,
  avatarOf,
}: {
  subject?: string;
  mails: ChatMessage[];
  highlightId?: string;
  avatarOf: (mail: ChatMessage) => string | undefined;
}) {
  return (
    <section className="mail-thread" aria-label="메일 스레드">
      <header className="mail-thread-head">
        <ChannelLogo channel="gmail" size={22} className="mail-thread-logo" />
        <h3>{subject ?? "(제목 없음)"}</h3>
        <span>메일 {mails.length}개</span>
      </header>
      {mails.map((mail, index) => (
        <details
          className={`mail ${mail.isMine ? "mine" : ""} ${mail.id === highlightId ? "highlighted" : ""}`}
          key={mail.id}
          id={`message-${mail.id}`}
          open={index === mails.length - 1 || mail.id === highlightId}
        >
          <summary>
            <Avatar
              className="person-avatar mail-avatar"
              name={senderName(mail.senderLabel)}
              url={mail.isMine ? undefined : avatarOf(mail)}
            />
            <span className="mail-from">
              <strong>{senderName(mail.senderLabel)}</strong>
              <span className="mail-snippet">{snippetOf(mail)}</span>
            </span>
            <time>{fullTimeLabel(mail.sentAt)}</time>
          </summary>
          <div className="mail-body">
            {mail.ccNames.length > 0 && <p className="mail-cc">참조: {mail.ccNames.join(", ")}</p>}
            <MessageBody bodyText={mail.bodyText} subject={mail.subject} showLinks />
            {mail.attachmentNames.length > 0 && (
              <div className="attachments" aria-label="첨부 파일">
                {mail.attachmentNames.map((name, i) => (
                  <span key={`${String(i)}-${name}`}>
                    {ATTACHMENT_KIND_LABELS[attachmentKind(name)]} · {name}
                  </span>
                ))}
              </div>
            )}
          </div>
        </details>
      ))}
    </section>
  );
}
