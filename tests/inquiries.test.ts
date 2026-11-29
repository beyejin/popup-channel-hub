import { describe, expect, it } from "vitest";
import { defaultContacts, mergeContacts } from "../lib/conversations";
import { replyStatuses } from "../lib/inquiries";
import { conversation, email, identities as i, slack, store } from "./fixtures/mvp";

const sender = (identityId: string) => ({ identityId, role: "sender" as const });
const to = (identityId: string) => ({ identityId, role: "to" as const });
const contactOf = (identityId: string) => `contact:${identityId}`;

describe("답변 여부", () => {
  it("TC-S32 마지막 메시지를 상대가 보냈으면 답변 대기, 내가 보냈으면 답함이다", () => {
    const data = store([
      email({
        id: "a1",
        conversationId: "t-a",
        sentAt: "2026-11-29T00:00:00Z",
        participants: [sender(i.gmailA.id), to(i.gmailMe.id)],
      }),
      email({
        id: "a2",
        conversationId: "t-a",
        direction: "sent",
        sentAt: "2026-11-30T00:00:00Z",
        participants: [sender(i.gmailMe.id), to(i.gmailA.id)],
      }),
      email({
        id: "b1",
        conversationId: "t-b",
        sentAt: "2026-11-30T01:00:00Z",
        participants: [sender(i.gmailB.id), to(i.gmailMe.id)],
      }),
    ]);

    const statuses = replyStatuses(data, defaultContacts(data));

    expect(statuses.get(contactOf(i.gmailA.id))).toBe("replied");
    expect(statuses.get(contactOf(i.gmailB.id))).toBe("awaitingReply");
  });

  it("TC-S32 합친 상대는 채널과 상관없이 가장 최근 메시지로 정한다", () => {
    const data = store([
      email({
        id: "a1",
        conversationId: "t-a",
        direction: "sent",
        sentAt: "2026-11-29T00:00:00Z",
        participants: [sender(i.gmailMe.id), to(i.gmailA.id)],
      }),
      slack({
        id: "a2",
        conversationId: "dm-a",
        sentAt: "2026-11-30T00:00:00Z",
        participants: [sender(i.slackA.id), to(i.slackMe.id)],
      }),
    ]);
    const contacts = mergeContacts(
      defaultContacts(data),
      contactOf(i.gmailA.id),
      contactOf(i.slackA.id),
    );

    expect(replyStatuses(data, contacts).get(contactOf(i.gmailA.id))).toBe("awaitingReply");
  });

  it("TC-S37 누가 보냈는지 모르는 메시지가 마지막이면 확인 필요이다", () => {
    const data = store([
      email({
        id: "u1",
        conversationId: "t-a",
        direction: "unknown",
        sentAt: "2026-11-30T00:00:00Z",
        participants: [sender(i.gmailA.id)],
      }),
    ]);

    expect(replyStatuses(data, defaultContacts(data)).get(contactOf(i.gmailA.id))).toBe(
      "needsCheck",
    );
  });

  it("그룹 DM·채널 대화방은 답변 여부를 판단하지 않는다", () => {
    const data = store(
      [
        slack({
          id: "ch1",
          conversationId: "ch-popup",
          sentAt: "2026-11-30T00:00:00Z",
          participants: [sender(i.slackD.id)],
        }),
      ],
      [conversation("ch-popup", "channel", "slack")],
    );

    expect(replyStatuses(data, defaultContacts(data)).size).toBe(0);
  });
});
