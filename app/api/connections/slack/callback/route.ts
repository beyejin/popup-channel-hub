import { NextResponse, type NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { decryptToken } from "@/lib/db/tokens";
import { saveSlackForUser } from "@/lib/db/slack";
import { createSlackApi, exchangeSlackCode } from "@/lib/connections/slack";
import { STATE_COOKIE, redirectUri, slackClient } from "../_shared";

function backToConnections(request: NextRequest, result: "connected" | "failed") {
  const url = new URL("/connections", request.url);
  url.searchParams.set("slack", result);
  const response = NextResponse.redirect(url);
  response.cookies.delete(STATE_COOKIE);
  return response;
}

/**
 * 설치 결과를 받아 사용자 토큰만 서버에 둔다. 메시지는 여기서 가져오지 않는다.
 * 저장 조건을 확인하는 동안 화면을 열 때 messages 경로로만 가져온다(ADR 0005).
 */
export async function GET(request: NextRequest) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) return Response.json({ error: "로그인이 필요합니다" }, { status: 401 });
  const client = slackClient();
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
    // 토큰 교환은 토큰 없이 부른다.
    const connection = await exchangeSlackCode(createSlackApi(""), {
      ...client,
      code,
      redirectUri: redirectUri(request),
    });
    await saveSlackForUser(session.user.id, connection);
    return backToConnections(request, "connected");
  } catch {
    // 오류 내용에 토큰이나 code가 섞일 수 있어 로그에 남기지 않는다.
    return backToConnections(request, "failed");
  }
}
