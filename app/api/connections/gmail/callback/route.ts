import { NextResponse, type NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import {
  exchangeCode,
  fetchGmailAddress,
  GMAIL_SCOPE,
  STATE_COOKIE,
} from "@/lib/connections/gmail/oauth";
import { saveConnection } from "@/lib/db/connections";

// Gmail 동의 결과를 받아 연결을 저장한다. 처음 가져오기는 아직 없다(README 할 일).
export async function GET(request: NextRequest) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (session === null) return NextResponse.json({ error: "로그인이 필요합니다" }, { status: 401 });

  const params = request.nextUrl.searchParams;
  const state = params.get("state");
  if (state === null || state !== request.cookies.get(STATE_COOKIE)?.value) {
    return NextResponse.json({ error: "잘못된 연결 요청입니다" }, { status: 400 });
  }

  const back = (result: string) => {
    const response = NextResponse.redirect(new URL(`/connections?gmail=${result}`, request.url));
    response.cookies.delete({ name: STATE_COOKIE, path: "/api/connections/gmail" });
    return response;
  };

  const code = params.get("code");
  if (code === null) return back("denied");

  try {
    const tokens = await exchangeCode(code);
    if (!tokens.scope.split(" ").includes(GMAIL_SCOPE) || tokens.refreshToken === undefined) {
      return back("denied");
    }
    await saveConnection({
      userId: session.user.id,
      channel: "gmail",
      externalAccountId: await fetchGmailAddress(tokens.accessToken),
      credentials: tokens.refreshToken,
    });
    return back("connected");
  } catch (error) {
    // 토큰이나 메일 내용을 남기지 않게 메시지만 기록한다.
    console.error("Gmail 연결 실패:", error instanceof Error ? error.message : "알 수 없는 오류");
    return back("failed");
  }
}
