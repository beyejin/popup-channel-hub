import { describe, expect, it } from "vitest";
import { groupMailThreads, isMailThread, threadSubject } from "../app/inbox/mail-thread";

const mail = (id: string, thread: string, sentAt: string, subject?: string, channel = "gmail") => ({
  id,
  channel,
  senderLabel: id,
  sentAt,
  subject,
  threadKey: thread,
});

describe("TC-S62 메일 스레드 묶기", () => {
  it("같은 스레드의 메일을 한 카드로 묶고 안에서는 오래된 순으로 둔다", () => {
    const newestFirst = [
      mail("c", "t1", "2026-11-30T03:00:00Z", "Re: 견적"),
      mail("b", "t2", "2026-11-29T03:00:00Z", "일정"),
      mail("a", "t1", "2026-11-28T03:00:00Z", "견적"),
    ];
    const grouped = groupMailThreads(newestFirst, (m) => m.threadKey);
    expect(grouped).toHaveLength(2);
    const [first, second] = grouped;
    if (!isMailThread(first) || !isMailThread(second)) throw new Error("스레드여야 한다");
    expect(first.thread.mails.map((m) => m.id)).toEqual(["a", "c"]);
    expect(first.thread.subject).toBe("견적");
    expect(first.sentAt).toBe("2026-11-30T03:00:00Z");
    expect(second.thread.mails.map((m) => m.id)).toEqual(["b"]);
  });

  it("슬랙 등 다른 채널 메시지는 묶지 않고 순서를 지킨다", () => {
    const newestFirst = [
      mail("s2", "d1", "2026-11-30T05:00:00Z", undefined, "slack"),
      mail("g1", "t1", "2026-11-30T04:00:00Z", "견적"),
      mail("s1", "d1", "2026-11-30T03:00:00Z", undefined, "slack"),
    ];
    const grouped = groupMailThreads(newestFirst, (m) => m.threadKey);
    expect(grouped.map((item) => (isMailThread(item) ? "thread" : item.id))).toEqual([
      "s2",
      "thread",
      "s1",
    ]);
  });

  it("제목의 답장·전달 접두어를 뗀다", () => {
    expect(threadSubject("Re: RE: 가벽 견적")).toBe("가벽 견적");
    expect(threadSubject("Fwd: 도면")).toBe("도면");
    expect(threadSubject("회신: 일정")).toBe("일정");
    expect(threadSubject("Re:")).toBeUndefined();
    expect(threadSubject(undefined)).toBeUndefined();
  });
});
