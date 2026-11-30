import { auth } from "@/lib/auth";
import { ContactConflictError, mergeStoredContacts } from "@/lib/db/contacts";
import { contactError, isUuid, response } from "../../response";

export async function POST(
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
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return response(
      { error: { code: "INVALID_REQUEST", message: "요청 본문이 올바르지 않습니다" } },
      400,
    );
  }
  const sourceId =
    typeof body === "object" && body !== null && "contactId" in body ? body.contactId : undefined;
  if (!isUuid(sourceId))
    return response(
      { error: { code: "INVALID_REQUEST", message: "합칠 상대 ID가 올바르지 않습니다" } },
      400,
    );
  if (id === sourceId) return contactError(new ContactConflictError());
  try {
    const contact = await mergeStoredContacts(session.user.id, id, sourceId);
    return response({ contact });
  } catch (error) {
    return contactError(error);
  }
}
