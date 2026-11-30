import { auth } from "@/lib/auth";
import { pool } from "@/lib/db";
import { readMessageStore } from "@/lib/db/read-messages";
import { readContacts } from "@/lib/db/contacts";
import { messageLocations } from "@/lib/conversations";
import { compareLatestFirst } from "@/lib/messages";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  const response = (data: unknown, status = 200) =>
    Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session)
    return response({ error: { code: "UNAUTHENTICATED", message: "로그인이 필요합니다" } }, 401);
  const params = new URL(request.url).searchParams;
  const parse = (name: string, fallback: number) => {
    const value = params.get(name);
    return value === null ? fallback : /^\d+$/.test(value) ? Number(value) : NaN;
  };
  const limit = parse("limit", 20);
  const offset = parse("offset", 0);
  if (
    !Number.isSafeInteger(limit) ||
    limit < 1 ||
    limit > 50 ||
    !Number.isSafeInteger(offset) ||
    offset < 0
  ) {
    return response(
      { error: { code: "INVALID_REQUEST", message: "페이지 범위가 올바르지 않습니다" } },
      400,
    );
  }
  try {
    const saved = await readMessageStore(session.user.id, pool);
    const contacts = await readContacts(session.user.id);
    const store = {
      identities: saved.identities.filter((item) => item.channel === "gmail"),
      conversations: saved.conversations.filter((item) => item.channel === "gmail"),
      messages: saved.messages.filter((item) => item.channel === "gmail"),
    };
    const { id } = await context.params;
    const contact = contacts.find((item) => item.id === id);
    if (!contact)
      return response({ error: { code: "NOT_FOUND", message: "상대를 찾을 수 없습니다" } }, 404);
    const identity = (identityId: string) => {
      const match = store.identities.find((item) => item.id === identityId);
      return match ? { id: match.id, displayName: match.displayName } : null;
    };
    const messages = store.messages
      .filter((message) =>
        messageLocations(store, contacts, message).some(
          (location) => location.kind === "contact" && location.id === id,
        ),
      )
      .sort(compareLatestFirst);
    const items = messages.slice(offset, offset + limit).map((message) => ({
      id: message.id,
      channel: message.channel,
      conversationId: message.conversationId,
      direction: message.direction,
      sender: identity(message.participants.find((p) => p.role === "sender")?.identityId ?? ""),
      sentAt: message.sentAt,
      subject: message.subject ?? null,
      bodyText: message.bodyText ?? null,
      cc: message.participants
        .filter((p) => p.role === "cc")
        .flatMap((p) => {
          const found = identity(p.identityId);
          return found ? [found] : [];
        }),
      attachments: message.attachments ?? [],
      sourceUrl: message.sourceUrl ?? null,
      sourceThreadId: message.sourceThreadId ?? null,
    }));
    return response({
      contact: {
        id: contact.id,
        displayName: contact.displayName,
        identities: store.identities
          .filter((item) => contact.identityIds.includes(item.id))
          .map(({ id, channel, displayName }) => ({ id, channel, displayName })),
      },
      items,
      rooms: [],
      limit,
      offset,
      hasMore: messages.length > offset + limit,
      coverage: ["gmail"],
    });
  } catch (error) {
    console.error("상대 대화 조회 실패:", error instanceof Error ? error.name : "알 수 없는 오류");
    return response(
      { error: { code: "INTERNAL_ERROR", message: "대화를 가져오지 못했습니다" } },
      500,
    );
  }
}
