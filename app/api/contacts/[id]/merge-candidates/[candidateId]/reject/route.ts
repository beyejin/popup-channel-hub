import { auth } from "@/lib/auth";
import { rejectMergeCandidate } from "@/lib/db/contacts";
import { contactError, isUuid, response } from "../../../../response";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string; candidateId: string }> },
): Promise<Response> {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session)
    return response({ error: { code: "UNAUTHENTICATED", message: "로그인이 필요합니다" } }, 401);
  const { id, candidateId } = await context.params;
  if (!isUuid(id) || !isUuid(candidateId))
    return response(
      { error: { code: "INVALID_REQUEST", message: "상대 ID가 올바르지 않습니다" } },
      400,
    );
  try {
    await rejectMergeCandidate(session.user.id, id, candidateId);
    return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return contactError(error);
  }
}
