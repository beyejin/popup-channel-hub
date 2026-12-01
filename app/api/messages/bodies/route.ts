import { auth } from "@/lib/auth";
import { MAX_BODY_IDS, readMessageBodies } from "@/lib/db/message-bodies";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** 목록에는 본문 앞부분만 있으므로, 대화를 열 때 그 메일들의 전체 본문을 받아 간다 */
export async function POST(request: Request): Promise<Response> {
  const response = (data: unknown, status = 200) =>
    Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session)
    return response({ error: { code: "UNAUTHENTICATED", message: "로그인이 필요합니다" } }, 401);
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    body = undefined;
  }
  const ids = body !== null && typeof body === "object" && "ids" in body ? body.ids : undefined;
  if (
    !Array.isArray(ids) ||
    ids.length === 0 ||
    ids.length > MAX_BODY_IDS ||
    !ids.every((id): id is string => typeof id === "string" && UUID.test(id))
  ) {
    return response(
      { error: { code: "INVALID_REQUEST", message: "메시지 ID 목록이 올바르지 않습니다" } },
      400,
    );
  }
  try {
    return response({ items: await readMessageBodies(session.user.id, ids) });
  } catch (error) {
    console.error("본문 조회 실패:", error instanceof Error ? error.name : "알 수 없는 오류");
    return response(
      { error: { code: "INTERNAL_ERROR", message: "본문을 불러오지 못했습니다" } },
      500,
    );
  }
}
