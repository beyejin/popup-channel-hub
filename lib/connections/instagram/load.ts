// Instagram 1:1 DM을 대화별 최신 20개만 읽어 공통 형식으로 바꾼다(ADR 0019). 서버에 저장하지 않고 응답으로만 돌려준다.
import type { Conversation, Identity, ImportBatch, Message } from "../../messages";
import { InstagramRateLimitError, type InstagramApi } from "./api";

/** API가 대화마다 상세를 주는 최신 메시지 수. 더 오래된 메시지는 조회할 수 없고 이전 페이지도 없다 */
export const INSTAGRAM_MESSAGE_LIMIT = 20;
/** 한 번에 읽는 대화 수. 대화 API는 계정당 초당 2회라 너무 많이 읽지 않는다 */
export const INSTAGRAM_CONVERSATION_LIMIT = 20;

export interface InstagramLoadResult {
  batch: ImportBatch;
  progress: { doneConversations: number; totalConversations: number };
  /** 한도에 걸려 일부 대화를 못 읽었다. 다시 시도하면 처음부터 읽는다 */
  truncated: boolean;
}

interface InstagramUser {
  id: string;
  username?: string;
}

interface InstagramMessage {
  id: string;
  createdTime: string;
  from?: InstagramUser;
  to: InstagramUser[];
  text: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object";
}

function readUser(value: unknown): InstagramUser | undefined {
  if (!isRecord(value) || (typeof value.id !== "string" && typeof value.id !== "number"))
    return undefined;
  return {
    id: String(value.id),
    ...(typeof value.username === "string" ? { username: value.username } : {}),
  };
}

function readMessage(value: unknown): InstagramMessage | undefined {
  if (!isRecord(value) || typeof value.id !== "string" || typeof value.created_time !== "string")
    return undefined;
  const from = readUser(value.from);
  const toData = isRecord(value.to) && Array.isArray(value.to.data) ? value.to.data : [];
  return {
    id: value.id,
    createdTime: value.created_time,
    ...(from !== undefined ? { from } : {}),
    to: toData.flatMap((item: unknown) => readUser(item) ?? []),
    text: typeof value.message === "string" ? value.message : "",
  };
}

/** 상세 필드가 목록에 없을 때만 메시지를 하나씩 조회한다. 본문과 보낸 사람이 목록에 있으면 그대로 쓴다. */
async function messagesOf(api: InstagramApi, conversationId: string): Promise<InstagramMessage[]> {
  const detail = await api(`/${conversationId}`, {
    fields: `messages.limit(${String(INSTAGRAM_MESSAGE_LIMIT)}){id,created_time,from,to,message}`,
  });
  const list = isRecord(detail) && isRecord(detail.messages) ? detail.messages.data : undefined;
  if (!Array.isArray(list)) return [];
  const result: InstagramMessage[] = [];
  for (const item of list.slice(0, INSTAGRAM_MESSAGE_LIMIT) as unknown[]) {
    const expanded = isRecord(item) && "from" in item ? readMessage(item) : undefined;
    if (expanded) {
      result.push(expanded);
      continue;
    }
    if (!isRecord(item) || typeof item.id !== "string") continue;
    const single = readMessage(
      await api(`/${item.id}`, { fields: "id,created_time,from,to,message" }),
    );
    if (single) result.push(single);
  }
  return result;
}

export async function loadInstagramMessages(
  api: InstagramApi,
  me: { userId: string; username?: string },
): Promise<InstagramLoadResult> {
  const connectionId = `instagram:${me.userId}`;
  const identities = new Map<string, Identity>();
  const conversations: Conversation[] = [];
  const messages: Message[] = [];

  const addIdentity = (user: InstagramUser): string => {
    const id = `instagram:${me.userId}:user:${user.id}`;
    const existing = identities.get(id);
    const isMe = user.id === me.userId;
    const name = isMe ? "나" : (user.username ?? existing?.displayName ?? user.id);
    identities.set(id, {
      id,
      channel: "instagram",
      connectionId,
      externalId: user.id,
      displayName: name,
    });
    return id;
  };

  const list = await api(`/${me.userId}/conversations`, { platform: "instagram" });
  const entries = isRecord(list) && Array.isArray(list.data) ? (list.data as unknown[]) : [];
  const ids = entries
    .flatMap((entry) => (isRecord(entry) && typeof entry.id === "string" ? [entry.id] : []))
    .slice(0, INSTAGRAM_CONVERSATION_LIMIT);

  let done = 0;
  let truncated = false;
  for (const conversationId of ids) {
    let items: InstagramMessage[];
    try {
      items = await messagesOf(api, conversationId);
    } catch (error) {
      if (error instanceof InstagramRateLimitError) {
        truncated = true;
        break;
      }
      throw error;
    }
    done += 1;
    if (items.length === 0) continue;

    const internalId = `${connectionId}:conv:${conversationId}`;
    const members = [addIdentity({ id: me.userId, username: me.username })];
    for (const item of items) {
      const sender = item.from ?? undefined;
      const peer =
        sender && sender.id !== me.userId ? sender : item.to.find((u) => u.id !== me.userId);
      if (peer) {
        const peerId = addIdentity(peer);
        if (!members.includes(peerId)) members.push(peerId);
      }
    }
    const peerName = members[1] ? identities.get(members[1])?.displayName : undefined;
    conversations.push({
      id: internalId,
      channel: "instagram",
      connectionId,
      externalId: conversationId,
      kind: "direct",
      ...(peerName !== undefined ? { title: peerName } : {}),
      memberIdentityIds: members,
    });
    for (const item of items) {
      const sentByMe = item.from?.id === me.userId;
      const senderId = item.from ? addIdentity(item.from) : members[0]; // 보낸 사람이 없으면 방향을 알 수 없어 `unknown`으로 둔다
      messages.push({
        id: `${internalId}:${item.id}`,
        channel: "instagram",
        externalId: item.id,
        conversationId: internalId,
        direction: item.from ? (sentByMe ? "sent" : "received") : "unknown",
        participants: [{ identityId: senderId, role: "sender" }],
        bodyText: item.text,
        sourceUrl: "https://www.instagram.com/direct/inbox/",
        sentAt: new Date(item.createdTime).toISOString(),
      });
    }
  }

  return {
    batch: { identities: [...identities.values()], conversations, messages },
    progress: { doneConversations: done, totalConversations: ids.length },
    truncated,
  };
}
