import type { NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { decryptToken } from "@/lib/db/tokens";
import { saveInstagramForUser } from "@/lib/db/instagram";
import {
  InstagramUnsupportedAccountError,
  exchangeInstagramCode,
} from "@/lib/connections/instagram";
import { STATE_COOKIE, backToConnections, instagramClient, redirectUri } from "../_shared";

/**
 * 동의 결과를 받아 SUAT와 연결 정보를 암호화해 저장한다. 메시지는 여기서 가져오지 않는다(ADR 0019).
 * 개인 계정은 연결을 저장하지 않고 프로페셔널 계정만 지원한다고 안내한다(TC-F23).
 */
export async function GET(request: NextRequest) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) return Response.json({ error: "로그인이 필요합니다" }, { status: 401 });
  // 동의 화면에서 취소하면 code 대신 error가 온다.
  if (request.nextUrl.searchParams.get("error")) return backToConnections(request, "denied");
  const client = instagramClient();
  const code = request.nextUrl.searchParams.get("code");
  const state = request.nextUrl.searchParams.get("state");
  const expected = request.cookies.get(STATE_COOKIE)?.value;
  if (!client || !code || !state || !expected) return backToConnections(request, "failed");
  try {
    const saved: unknown = JSON.parse(decryptToken(expected));
    if (
      !saved ||
      typeof saved !== "object" ||
      !("state" in saved) ||
      saved.state !== state ||
      !("userId" in saved) ||
      saved.userId !== session.user.id
    )
      return backToConnections(request, "failed");
  } catch {
    return backToConnections(request, "failed");
  }
  try {
    // Instagram이 붙이는 `#_` 꼬리는 서버로 오지 않지만, 혹시 code 끝에 남으면 제거한다.
    const connection = await exchangeInstagramCode({
      ...client,
      code: code.replace(/#_$/, ""),
      redirectUri: redirectUri(request),
    });
    await saveInstagramForUser(session.user.id, connection);
    return backToConnections(request, "connected");
  } catch (error) {
    if (error instanceof InstagramUnsupportedAccountError)
      return backToConnections(request, "unsupported");
    // 오류 내용에 토큰이나 code가 섞일 수 있어 로그에 남기지 않는다.
    return backToConnections(request, "failed");
  }
}
