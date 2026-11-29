// TEST_CASE.md의 기본 준비 데이터. 가짜 데이터이며 실명·연락처를 넣지 않는다.
import type { Conversation, Identity, Message, MessageStore } from "../../lib/messages";

export const identities = {
  gmailA: {
    id: "i-gmail-a",
    channel: "gmail",
    externalId: "pm-a@example.com",
    displayName: "가나 스튜디오",
  },
  slackA: { id: "i-slack-a", channel: "slack", externalId: "U_A", displayName: "상대 A" },
  gmailB: {
    id: "i-gmail-b",
    channel: "gmail",
    externalId: "artist-b@example.com",
    displayName: "상대 B",
  },
  gmailC: {
    id: "i-gmail-c",
    channel: "gmail",
    externalId: "cc-c@example.com",
    displayName: "참조인 C",
  },
  gmailMe: { id: "i-gmail-me", channel: "gmail", externalId: "me@example.com", displayName: "나" },
  slackMe: { id: "i-slack-me", channel: "slack", externalId: "U_ME", displayName: "나" },
  slackD: { id: "i-slack-d", channel: "slack", externalId: "U_D", displayName: "다른 사람 D" },
} satisfies Record<string, Identity>;

export function conversation(
  id: string,
  kind: Conversation["kind"],
  channel: Conversation["channel"],
): Conversation {
  return { id, channel, externalId: id, kind };
}

type MessageInput = Partial<Message> & Pick<Message, "id" | "conversationId" | "sentAt">;

export function email(input: MessageInput): Message {
  return {
    channel: "gmail",
    externalId: input.id,
    direction: "received",
    participants: [],
    ...input,
  };
}

export function slack(input: MessageInput): Message {
  return {
    channel: "slack",
    externalId: input.id,
    direction: "received",
    participants: [],
    ...input,
  };
}

export function store(
  messages: Message[],
  conversations: Conversation[] = [],
  extraIdentities: Identity[] = [],
): MessageStore {
  return {
    identities: [...Object.values(identities), ...extraIdentities],
    conversations,
    messages,
  };
}
