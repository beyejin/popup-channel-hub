import { auth } from "@/lib/auth";
import { removeRoomFromContact, RoomInvalidError } from "@/lib/db/rooms";
import { contactError, isUuid, response } from "../../../response";

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string; roomId: string }> },
): Promise<Response> {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session)
    return response({ error: { code: "UNAUTHENTICATED", message: "로그인이 필요합니다" } }, 401);
  const { id, roomId } = await context.params;
  if (!isUuid(id))
    return response(
      { error: { code: "INVALID_REQUEST", message: "상대 ID가 올바르지 않습니다" } },
      400,
    );
  try {
    await removeRoomFromContact(session.user.id, id, roomId);
    return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof RoomInvalidError)
      return response(
        { error: { code: "INVALID_REQUEST", message: "대화방 ID가 올바르지 않습니다" } },
        400,
      );
    return contactError(error);
  }
}
