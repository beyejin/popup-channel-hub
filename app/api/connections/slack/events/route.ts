import { verifySlackSignature } from "@/lib/connections/slack";

/**
 * 슬랙 이벤트 수신. 서명이 맞지 않는 요청은 401로 거절한다(TC-F09).
 * 메시지를 저장하지 않으므로 지금은 받았다는 응답만 한다. 새 메시지는 화면을 열 때 다시 가져온다.
 */
export async function POST(request: Request) {
  const body = await request.text();
  const valid = verifySlackSignature({
    secret: process.env.SLACK_SIGNING_SECRET ?? "",
    timestamp: request.headers.get("x-slack-request-timestamp"),
    signature: request.headers.get("x-slack-signature"),
    body,
  });
  if (!valid) return Response.json({ error: "서명을 확인할 수 없습니다." }, { status: 401 });

  let payload: unknown;
  try {
    payload = JSON.parse(body);
  } catch {
    return Response.json({ error: "올바른 JSON 요청이 필요합니다." }, { status: 400 });
  }
  if (
    payload !== null &&
    typeof payload === "object" &&
    "type" in payload &&
    payload.type === "url_verification" &&
    "challenge" in payload &&
    typeof payload.challenge === "string"
  ) {
    return Response.json({ challenge: payload.challenge });
  }
  return new Response(null, { status: 200 });
}
