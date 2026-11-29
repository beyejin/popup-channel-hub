import type { ContactThread } from "@/lib/types";

interface Props {
  thread: ContactThread;
  highlight: string[];
}

export function Conversation({ thread, highlight }: Props) {
  return (
    <section className="panel conversation">
      <h2>{thread.contact.displayName}와의 대화</h2>
      <div className="messages">
        {thread.messages.map((message) => (
          <article
            id={`message-${message.id}`}
            className={`message ${highlight.includes(message.id) ? "highlight" : ""}`}
            key={message.id}
          >
            <div>
              <strong>{message.senderName}</strong>
              <small>
                {message.channel === "kakao" ? "카카오톡" : "슬랙"} ·{" "}
                {new Date(message.sentAt).toLocaleString("ko-KR")}
              </small>
            </div>
            <p>{message.text}</p>
          </article>
        ))}
      </div>
    </section>
  );
}
