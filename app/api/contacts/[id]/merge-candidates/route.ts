import { auth } from "@/lib/auth";
import { listMergeCandidates } from "@/lib/db/contacts";
import { contactError, isUuid, response } from "../../response";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session)
    return response({ error: { code: "UNAUTHENTICATED", message: "로그인이 필요합니다" } }, 401);
  const { id } = await context.params;
  if (!isUuid(id))
    return response(
      { error: { code: "INVALID_REQUEST", message: "상대 ID가 올바르지 않습니다" } },
      400,
    );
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
    const candidates = await listMergeCandidates(session.user.id, id, limit + 1, offset);
    return response({
      items: candidates.slice(0, limit),
      limit,
      offset,
      hasMore: candidates.length > limit,
    });
  } catch (error) {
    return contactError(error);
  }
}
