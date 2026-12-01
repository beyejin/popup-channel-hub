import { after, NextResponse, type NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import {
  exchangeCode,
  fetchGmailAddress,
  GMAIL_SCOPE,
  STATE_COOKIE,
} from "@/lib/connections/gmail/oauth";
import { createGmailApi } from "@/lib/connections/gmail/api";
import { importRecent } from "@/lib/connections/gmail/import";
import { SYNC_BUDGET_MS } from "@/lib/connections/gmail/run";
import { saveConnection } from "@/lib/db/connections";
import { createImportStore } from "@/lib/db/messages";

export const maxDuration = 60;

// Gmail 동의 결과를 받아 연결을 저장하고, 응답을 보낸 뒤 최근 3개월을 가져온다(TC-S01).
export async function GET(request: NextRequest) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (session === null) return NextResponse.json({ error: "로그인이 필요합니다" }, { status: 401 });

  const back = (result: string) => {
    const response = NextResponse.redirect(new URL(`/connections?gmail=${result}`, request.url));
    response.cookies.delete({ name: STATE_COOKIE, path: "/api/connections/gmail" });
    return response;
  };

  // 동의 화면에 10분 넘게 머물러 확인값 쿠키가 만료됐거나 값이 다르면 다시 시작하게 한다(TC-F24).
  const params = request.nextUrl.searchParams;
  const state = params.get("state");
  if (state === null || state !== request.cookies.get(STATE_COOKIE)?.value) {
    return back("expired");
  }

  const code = params.get("code");
  if (code === null) return back("denied");

  try {
    const tokens = await exchangeCode(code);
    if (!tokens.scope.split(" ").includes(GMAIL_SCOPE) || tokens.refreshToken === undefined) {
      return back("denied");
    }
    const userId = session.user.id;
    const myAddress = await fetchGmailAddress(tokens.accessToken);
    const connectionId = await saveConnection({
      userId,
      channel: "gmail",
      externalAccountId: myAddress,
      credentials: tokens.refreshToken,
    });
    // 시간 한도에 도달하면 저장한 페이지 위치에서 다음 크론 호출이 이어서 가져온다.
    const deadline = Date.now() + SYNC_BUDGET_MS;
    after(() =>
      importRecent({
        gmail: createGmailApi(tokens.accessToken, { deadline }),
        store: createImportStore(userId, connectionId),
        connectionId,
        myAddress,
        deadline,
      }),
    );
    return back("connected");
  } catch (error) {
    // 토큰이나 메일 내용을 남기지 않게 메시지만 기록한다.
    console.error("Gmail 연결 실패:", error instanceof Error ? error.message : "알 수 없는 오류");
    return back("failed");
  }
}
