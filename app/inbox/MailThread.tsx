import type { ChatMessage } from "@/lib/conversations";
import { Avatar } from "./Avatar";
import { ChannelLogo } from "./ChannelLogo";
import { MessageBody } from "./MessageBody";
import { AttachmentList } from "./AttachmentList";
import { messageTimeLabel } from "./time";

/** 같은 Gmail 스레드의 메일을 순서대로 대화 말풍선으로 보여 준다. TC-S62. */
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
      <header className={`mail-thread-head ${mails[0]?.isMine ? "sent" : ""}`}>
        <ChannelLogo channel="gmail" size={18} className="mail-thread-logo" />
        <h3>{subject ?? "(제목 없음)"}</h3>
      </header>
      {mails.map((mail) => (
        <article
          className={`timeline-message ${mail.isMine ? "mine" : ""} ${mail.id === highlightId ? "highlighted" : ""}`}
          key={mail.id}
          id={`message-${mail.id}`}
        >
          {!mail.isMine && (
            <Avatar className="msg-avatar" name={mail.senderLabel} url={avatarOf(mail)} />
          )}
          <div className="msg-col">
            <div className="message-card">
              <MessageBody bodyText={mail.bodyText} subject={mail.subject} showLinks />
              <AttachmentList
                channel={mail.channel}
                messageId={mail.id}
                names={mail.attachmentNames}
              />
            </div>
            <div className="message-origin">
              <ChannelLogo channel="gmail" size={16} />
              <time className="message-time">{messageTimeLabel(mail.sentAt)}</time>
            </div>
          </div>
        </article>
      ))}
    </section>
  );
}
