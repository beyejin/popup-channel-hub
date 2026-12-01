import { auth } from "@/lib/auth";
import { assignRoomToContact, RoomInvalidError } from "@/lib/db/rooms";
import { contactError, isUuid, response } from "../../response";

const invalid = (message: string) => response({ error: { code: "INVALID_REQUEST", message } }, 400);

function field(body: unknown, name: string): unknown {
  return typeof body === "object" && body !== null && name in body
    ? (body as Record<string, unknown>)[name]
    : undefined;
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session)
    return response({ error: { code: "UNAUTHENTICATED", message: "로그인이 필요합니다" } }, 401);
  const { id } = await context.params;
  if (!isUuid(id)) return invalid("상대 ID가 올바르지 않습니다");
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return invalid("요청 본문이 올바르지 않습니다");
  }
  const roomId = field(body, "roomId");
  const title = field(body, "title");
  const kind = field(body, "kind");
  if (typeof roomId !== "string") return invalid("대화방 ID가 올바르지 않습니다");
  if (title !== undefined && typeof title !== "string") return invalid("제목이 올바르지 않습니다");
  if (kind !== undefined && kind !== "group" && kind !== "channel")
    return invalid("대화방 종류가 올바르지 않습니다");
  try {
    await assignRoomToContact(session.user.id, id, { roomId, title, kind });
    return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof RoomInvalidError) return invalid("대화방 정보가 올바르지 않습니다");
    return contactError(error);
  }
}
