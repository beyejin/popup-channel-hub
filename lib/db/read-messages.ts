import type {
  Conversation,
  Identity,
  Message,
  MessageStore,
  Participant,
  SourceChannel,
} from "../messages";

interface Queryable {
  query(sql: string, values: string[]): Promise<{ rows: unknown[] }>;
}
interface IdentityRow {
  id: string;
  channel: SourceChannel;
  connection_id: string;
  external_id: string;
  display_name: string;
}
interface ConversationRow {
  id: string;
  channel: SourceChannel;
  connection_id: string;
  external_id: string;
  kind: Conversation["kind"];
  title: string | null;
}
interface MessageRow {
  id: string;
  channel: SourceChannel;
  external_id: string;
  conversation_id: string;
  source_thread_id: string | null;
  direction: Message["direction"];
  subject: string | null;
  body_text: string | null;
  attachment_names: string[] | null;
  source_url: string | null;
  sent_at: Date;
  is_bulk: boolean;
}
interface ParticipantRow {
  message_id: string;
  identity_id: string;
  role: Participant["role"];
}

/** DB에 저장된 메시지를 기존 대화 로직의 공통 형식으로 읽는다. 모든 참조도 사용자 범위로 제한한다. */
export async function readMessageStore(userId: string, db: Queryable): Promise<MessageStore> {
  const identities = (
    await db.query(
      `select i.id, c.channel, i.connection_id, i.external_id, i.display_name
    from identities i join connections c on c.id = i.connection_id and c.user_id = i.user_id
    where i.user_id = $1`,
      [userId],
    )
  ).rows as IdentityRow[];
  const conversations = (
    await db.query(
      `select t.id, c.channel, t.connection_id, t.external_id, t.kind, t.title
    from conversations t join connections c on c.id = t.connection_id and c.user_id = t.user_id
    where t.user_id = $1`,
      [userId],
    )
  ).rows as ConversationRow[];
  const messages = (
    await db.query(
      `select m.id, c.channel, m.external_id, m.conversation_id, m.source_thread_id,
    m.direction, m.subject, m.body_text, m.attachment_names, m.source_url, m.sent_at, m.is_bulk
    from messages m join connections c on c.id = m.connection_id and c.user_id = m.user_id
    join conversations t on t.id = m.conversation_id and t.user_id = m.user_id and t.connection_id = m.connection_id
    where m.user_id = $1`,
      [userId],
    )
  ).rows as MessageRow[];
  const participants = (
    await db.query(
      `select p.message_id, p.identity_id, p.role
    from message_participants p join messages m on m.id = p.message_id
    join identities i on i.id = p.identity_id and i.user_id = m.user_id and i.connection_id = m.connection_id
    where m.user_id = $1`,
      [userId],
    )
  ).rows as ParticipantRow[];
  const byMessage = new Map<string, Participant[]>();
  for (const p of participants) {
    const list = byMessage.get(p.message_id) ?? [];
    list.push({ identityId: p.identity_id, role: p.role });
    byMessage.set(p.message_id, list);
  }
  return {
    identities: identities.map((i): Identity => ({
      id: i.id,
      channel: i.channel,
      connectionId: i.connection_id,
      externalId: i.external_id,
      displayName: i.display_name,
    })),
    conversations: conversations.map((c): Conversation => ({
      id: c.id,
      channel: c.channel,
      connectionId: c.connection_id,
      externalId: c.external_id,
      kind: c.kind,
      ...(c.title !== null && { title: c.title }),
    })),
    messages: messages.map((m): Message => ({
      id: m.id,
      channel: m.channel,
      externalId: m.external_id,
      conversationId: m.conversation_id,
      direction: m.direction,
      participants: byMessage.get(m.id) ?? [],
      sentAt: m.sent_at.toISOString(),
      ...(m.source_thread_id !== null && { sourceThreadId: m.source_thread_id }),
      ...(m.subject !== null && { subject: m.subject }),
      ...(m.body_text !== null && { bodyText: m.body_text }),
      ...(m.attachment_names !== null && {
        attachments: m.attachment_names.map((name) => ({ name })),
      }),
      ...(m.source_url !== null && { sourceUrl: m.source_url }),
      ...(m.is_bulk && { isBulk: true }),
    })),
  };
}
