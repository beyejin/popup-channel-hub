import { auth } from "@/lib/auth";
import { pool } from "@/lib/db";
import { readMessageStore } from "@/lib/db/read-messages";
import { defaultContacts } from "@/lib/conversations";
import { parseSearchQuery, searchMessages } from "@/lib/search";

export async function GET(request: Request): Promise<Response> {
  const response = (data: unknown, status = 200) =>
    Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session)
    return response({ error: { code: "UNAUTHENTICATED", message: "로그인이 필요합니다" } }, 401);
  const params = new URL(request.url).searchParams;
  const query = parseSearchQuery(params.get("q") ?? "");
  const parse = (name: string, fallback: number) => {
    const value = params.get(name);
    return value === null ? fallback : /^\d+$/.test(value) ? Number(value) : NaN;
  };
  const limit = parse("limit", 20);
  const offset = parse("offset", 0);
  if (
    !query.ok ||
    !Number.isSafeInteger(limit) ||
    limit < 1 ||
    limit > 50 ||
    !Number.isSafeInteger(offset) ||
    offset < 0
  ) {
    return response(
      {
        error: { code: "INVALID_REQUEST", message: "검색어 또는 페이지 범위가 올바르지 않습니다" },
      },
      400,
    );
  }
  try {
    const saved = await readMessageStore(session.user.id, pool);
    const store = {
      identities: saved.identities.filter((item) => item.channel === "gmail"),
      conversations: saved.conversations.filter((item) => item.channel === "gmail"),
      messages: saved.messages.filter((item) => item.channel === "gmail"),
    };
    const results = searchMessages(store, defaultContacts(store), query.query);
    const items = results.slice(offset, offset + limit).map((result) => ({
      ...result,
      subject: result.subject ?? null,
      bodyText: result.bodyText ?? null,
    }));
    return response({
      items,
      limit,
      offset,
      hasMore: results.length > offset + limit,
      coverage: ["gmail"],
    });
  } catch (error) {
    console.error("검색 실패:", error instanceof Error ? error.name : "알 수 없는 오류");
    return response({ error: { code: "INTERNAL_ERROR", message: "검색하지 못했습니다" } }, 500);
  }
}
