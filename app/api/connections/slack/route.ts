import { NextResponse, type NextRequest } from "next/server";
import { createSlackApi, forgetSlackConnection } from "@/lib/connections/slack";
import { CONNECTION_COOKIE } from "./_shared";

/** 슬랙 연결 해제. 토큰을 취소하고 서버에서 지운다. 메시지는 저장하지 않았으므로 지울 것이 없다. */
export async function DELETE(request: NextRequest) {
  const connection = forgetSlackConnection(request.cookies.get(CONNECTION_COOKIE)?.value);
  if (connection) {
    try {
      await createSlackApi(connection.token)("auth.revoke", {});
    } catch {
      // 취소에 실패해도 우리 쪽 연결은 지운다. 사용자는 슬랙 설정에서 앱을 직접 지울 수 있다.
    }
  }
  const response = new NextResponse(null, { status: 204 });
  response.cookies.delete(CONNECTION_COOKIE);
  return response;
}
