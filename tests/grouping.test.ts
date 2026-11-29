import { describe, expect, it } from "vitest";
import { groupByContact } from "../lib/grouping";
import type { Message } from "../lib/types";

describe("상대 목록", () => {
  it("TC-S04 마지막 메시지가 최신인 상대부터 정렬한다", () => {
    const messages: Message[] = [
      {
        id: "slack:room-a:1",
        channel: "slack",
        conversationId: "room-a",
        senderName: "상대 A",
        text: "먼저 보낸 메시지",
        sentAt: "2026-01-01T00:00:00Z",
      },
      {
        id: "slack:room-b:1",
        channel: "slack",
        conversationId: "room-b",
        senderName: "상대 B",
        text: "나중에 보낸 메시지",
        sentAt: "2026-01-02T00:00:00Z",
      },
    ];
    const threads = groupByContact(messages, { aliases: [] });
    expect(threads.map((thread) => thread.contact.displayName)).toEqual(["상대 B", "상대 A"]);
  });
});
