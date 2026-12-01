import type { NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { getInstagramForUser } from "@/lib/db/instagram";
import {
  InstagramApiError,
  createInstagramApi,
  instagramFailureReason,
  loadInstagramMessages,
} from "@/lib/connections/instagram";

/**
 * 연결된 프로페셔널 계정의 1:1 DM에서 대화별 최신 20개를 읽어 응답으로만 돌려준다.
 * 서버에 저장하지 않고 이전 페이지도 제공하지 않는다(ADR 0019, TC-S72).
 */
export async function POST(request: NextRequest) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) return Response.json({ error: "로그인이 필요합니다" }, { status: 401 });
  const connection = await getInstagramForUser(session.user.id);
  if (!connection)
    return Response.json({ error: "Instagram이 연결되지 않았습니다." }, { status: 404 });
  // 구형 Instagram Login 토큰은 Unified Login API에서 쓸 수 없으므로 다시 연결하도록 안내한다.
  if (!connection.businessId || !connection.configId)
    return Response.json(
      { error: "Instagram을 다시 연결해 주세요.", reason: "reconnect" },
      { status: 502 },
    );
  // 만료 기간을 설정한 Meta 구성이라면 만료 후 다시 연결하도록 안내한다.
  if (connection.expiresAt && new Date(connection.expiresAt).getTime() <= Date.now())
    return Response.json(
      { error: "Instagram 연결이 만료되었습니다.", reason: "reconnect" },
      { status: 502 },
    );
  try {
    const result = await loadInstagramMessages(createInstagramApi(connection.token), {
      userId: connection.userId,
      username: connection.username,
    });
    return Response.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    // 오류 응답에 토큰·원문을 넣지 않는다(TC-F11).
    const reason =
      error instanceof InstagramApiError && error.messagesDisabled
        ? "messages_disabled"
        : error instanceof InstagramApiError
          ? instagramFailureReason(error.code)
          : "retry";
    return Response.json({ error: "Instagram을 불러오지 못했습니다.", reason }, { status: 502 });
  }
}
