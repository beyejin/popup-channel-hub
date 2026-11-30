import { describe, expect, it } from "vitest";
import {
  addNewContacts,
  failureReasonFromResponse,
  failureReasonOf,
  slackStatusText,
} from "../app/inbox/slack";
import { defaultContacts, mergeContacts } from "../lib/conversations";
import { mergeImport } from "../lib/messages";
import { conversation, email, identities as i, slack, store } from "./fixtures/mvp";

const sender = (identityId: string) => ({ identityId, role: "sender" as const });
const to = (identityId: string) => ({ identityId, role: "to" as const });

describe("받은편지함에 슬랙 불러온 결과 더하기", () => {
  it("TC-S22 슬랙을 불러와도 사용자가 합친 상대는 유지하고 새 상대만 더한다", () => {
    const before = store(
      [
        email({
          id: "mail",
          conversationId: "t-a",
          sentAt: "2026-11-29T00:00:00Z",
          participants: [sender(i.gmailA.id), to(i.gmailMe.id)],
        }),
        slack({
          id: "dm-a1",
          conversationId: "dm-a",
          sentAt: "2026-11-29T01:00:00Z",
          participants: [sender(i.slackA.id)],
        }),
      ],
      [conversation("t-a", "email_thread", "gmail"), conversation("dm-a", "direct", "slack")],
    );
    const merged = mergeContacts(
      defaultContacts(before),
      `contact:${i.gmailA.id}`,
      `contact:${i.slackA.id}`,
    );

    const after = mergeImport(before, {
      identities: [],
      conversations: [conversation("dm-d", "direct", "slack")],
      messages: [
        slack({
          id: "dm-d1",
          conversationId: "dm-d",
          sentAt: "2026-11-30T00:00:00Z",
          participants: [sender(i.slackD.id)],
        }),
      ],
    });
    const contacts = addNewContacts(merged, after);

    expect(contacts.map((contact) => contact.identityIds)).toEqual([
      [i.gmailA.id, i.slackA.id],
      [i.slackD.id],
    ]);
    expect(addNewContacts(contacts, after)).toBe(contacts);
  });
});

describe("받은편지함 슬랙 불러오기 실패 안내", () => {
  it("TC-F21 재연결이 필요한 실패와 다시 시도할 실패를 다른 문구로 보여 준다", () => {
    expect(failureReasonFromResponse(502, { reason: "reconnect" })).toBe("reconnect");
    expect(failureReasonFromResponse(404, { error: "슬랙이 연결되지 않았습니다." })).toBe(
      "reconnect",
    );
    expect(failureReasonFromResponse(502, { reason: "retry" })).toBe("retry");
    expect(failureReasonFromResponse(500, undefined)).toBe("retry");
    expect(failureReasonOf(new TypeError("Failed to fetch"))).toBe("retry");
    expect(slackStatusText({ status: "failed", reason: "reconnect" })).toContain("다시 연결");
    expect(slackStatusText({ status: "failed", reason: "retry" })).toContain("다시 시도");
  });
});
