import { auth } from "@/lib/auth";
import { pool } from "@/lib/db";
import { readMessageStore } from "@/lib/db/read-messages";
import { readContacts } from "@/lib/db/contacts";
import { listConversations } from "@/lib/conversations";
import { replyStatuses } from "@/lib/inquiries";

export async function GET(request: Request): Promise<Response> {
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
    const statuses = replyStatuses(store, contacts);
    const items = listConversations(store, contacts).map((item) => ({
      ...item,
      replyStatus: statuses.get(item.id) ?? null,
    }));
    return response({
      items: items.slice(offset, offset + limit),
      limit,
      offset,
      hasMore: items.length > offset + limit,
      coverage: ["gmail"],
    });
  } catch (error) {
    console.error("상대 목록 조회 실패:", error instanceof Error ? error.name : "알 수 없는 오류");
    return response(
      { error: { code: "INTERNAL_ERROR", message: "상대 목록을 가져오지 못했습니다" } },
      500,
    );
  }
}
