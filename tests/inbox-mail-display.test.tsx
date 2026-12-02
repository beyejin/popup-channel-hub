import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { MailThread } from "../app/inbox/MailThread";
import type { ChatMessage } from "../lib/conversations";

const mail = (id: string, isMine: boolean, bodyText: string): ChatMessage => ({
  id,
  channel: "gmail",
  isMine,
  senderLabel: isMine ? "나" : "김서연 (Gmail)",
  sentAt: "2026-12-02T03:00:00Z",
  bodyText,
  ccNames: [],
  attachmentNames: id === "one" ? ["운영안.pdf", "현장.png"] : [],
  isThreadReply: false,
});

describe("TC-S62 Gmail 대화 표시", () => {
  it("받은 메일과 보낸 메일을 접힌 스레드 없이 각각의 말풍선으로 표시한다", () => {
    const html = renderToStaticMarkup(
      <MailThread
        subject="일정 확인"
        mails={[mail("one", false, "첫 번째 본문"), mail("two", true, "답장 본문")]}
        avatarOf={() => undefined}
      />,
    );
    expect(html).toContain('class="timeline-message');
    expect(html).toContain('class="timeline-message mine');
    expect(html).toContain("첫 번째 본문");
    expect(html).toContain("답장 본문");
    expect(html).toContain("운영안.pdf");
    expect(html).toContain("현장.png");
    expect(html).toContain("attachment-thumbnail");
    expect(html).not.toContain("<summary>");
    expect(html).toMatch(/class="message-card"><div class="mail-thread-head">/);
    expect(html.match(/class="message-origin"/g)).toHaveLength(2);
    expect(html).toMatch(/<\/div><div class="message-origin">.*?<time class="message-time">/);
  });
});
