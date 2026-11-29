import { randomBytes } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { createSlackApi, exchangeSlackCode, saveSlackConnection } from "@/lib/connections/slack";
import {
  CONNECTION_COOKIE,
  COOKIE_OPTIONS,
  STATE_COOKIE,
  redirectUri,
  slackClient,
} from "../_shared";

function backToConnections(request: NextRequest, result: "connected" | "failed") {
  const url = new URL("/connections", request.url);
  url.searchParams.set("slack", result);
  const response = NextResponse.redirect(url);
  response.cookies.delete(STATE_COOKIE);
  return response;
}

/**
 * 설치 결과를 받아 사용자 토큰만 서버에 둔다. 메시지는 여기서 가져오지 않는다.
 * 슬랙 약관이 백그라운드 수집과 장기 저장을 막아서, 화면을 열 때 messages 경로로 가져온다(ADR 0005).
 */
export async function GET(request: NextRequest) {
  const client = slackClient();
  const code = request.nextUrl.searchParams.get("code");
  const state = request.nextUrl.searchParams.get("state");
  const expected = request.cookies.get(STATE_COOKIE)?.value;
  if (!client || !code || !state || state !== expected) {
    return backToConnections(request, "failed");
  }
  try {
    // 토큰 교환은 토큰 없이 부른다.
    const connection = await exchangeSlackCode(createSlackApi(""), {
      ...client,
      code,
      redirectUri: redirectUri(request),
    });
    const key = randomBytes(24).toString("hex");
    saveSlackConnection(key, connection);
    const response = backToConnections(request, "connected");
    response.cookies.set(CONNECTION_COOKIE, key, COOKIE_OPTIONS);
    return response;
  } catch {
    // 오류 내용에 토큰이나 code가 섞일 수 있어 로그에 남기지 않는다.
    return backToConnections(request, "failed");
  }
}
