import { describe, expect, it } from "vitest";
import { addNewContacts } from "../app/inbox/slack";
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
