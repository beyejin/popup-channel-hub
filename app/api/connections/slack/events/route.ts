import { describeEvent, signalFromEvent, verifySlackSignature } from "@/lib/connections/slack";
import { saveSlackSignals, usersForSlack } from "@/lib/db/slack-signals";

/**
 * 슬랙 이벤트 수신. 서명이 맞지 않는 요청은 401로 거절한다(TC-F09).
 * 메시지를 저장하지 않는다. 새 메시지 이벤트는 대화 ID만 담은 신호로 바꿔 짧게 보관하고,
 * 열린 받은편지함이 그 대화만 다시 조회한다(ADR 0018, TC-S67). 신호를 저장하지 못해도 슬랙에는 200을 돌려준다.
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
  const signal = signalFromEvent(payload);
  // 로그에는 이벤트 종류와 건수만 남긴다(본문·ID 제외). 이벤트가 오는지, 왜 신호가 없는지 확인하는 용도다.
  if (!signal) {
    console.info(`슬랙 이벤트 신호 없음: ${describeEvent(payload)}`);
  } else {
    try {
      const userIds = await usersForSlack(signal.teamId, signal.slackUserIds);
      await saveSlackSignals(userIds, signal.channel, signal.threadTs);
      console.info(`슬랙 신호 저장: 대상 ${String(userIds.length)}명`);
    } catch (error) {
      // 신호가 없어도 다음에 화면을 열 때 다시 불러온다. 재전송을 막으려고 200으로 답한다.
      console.error(`슬랙 신호 저장 실패: ${error instanceof Error ? error.name : "unknown"}`);
    }
  }
  return new Response(null, { status: 200 });
}
