import type { NextRequest } from "next/server";
import {
  SlackApiError,
  createSlackApi,
  loadSlackMessages,
  slackFailureReason,
  type SlackResume,
} from "@/lib/connections/slack";
import { auth } from "@/lib/auth";
import { getSlackForUser } from "@/lib/db/slack";

function isResume(value: unknown): value is SlackResume {
  return (
    value !== null &&
    typeof value === "object" &&
    "tasks" in value &&
    Array.isArray(value.tasks) &&
    "doneConversations" in value &&
    typeof value.doneConversations === "number" &&
    "totalConversations" in value &&
    typeof value.totalConversations === "number"
  );
}

/**
 * 화면을 열 때 슬랙에서 최근 60일을 가져와 응답으로만 돌려준다. 서버에 저장하지 않는다(ADR 0005).
 * 본문에 이전 응답의 `resume`을 넣으면 한도에 걸린 위치부터 이어서 가져온다(TC-S31).
 */
export async function POST(request: NextRequest) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) return Response.json({ error: "로그인이 필요합니다" }, { status: 401 });
  const connection = await getSlackForUser(session.user.id);
  if (!connection) return Response.json({ error: "슬랙이 연결되지 않았습니다." }, { status: 404 });

  let resume: SlackResume | undefined;
  const text = await request.text();
  if (text !== "") {
    let body: unknown;
    try {
      body = JSON.parse(text);
    } catch {
      return Response.json({ error: "올바른 JSON 요청이 필요합니다." }, { status: 400 });
    }
    const value =
      body !== null && typeof body === "object" && "resume" in body ? body.resume : undefined;
    if (value !== undefined && !isResume(value)) {
      return Response.json({ error: "이어서 가져올 위치가 올바르지 않습니다." }, { status: 400 });
    }
    resume = value;
  }

  try {
    const result = await loadSlackMessages({
      api: createSlackApi(connection.token),
      connection,
      resume,
    });
    return Response.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const code = error instanceof SlackApiError ? error.code : "unknown";
    // reason으로 화면이 재연결 안내와 다시 시도 중 무엇을 보여 줄지 정한다(TC-F21).
    return Response.json(
      { error: "슬랙에서 메시지를 가져오지 못했습니다.", code, reason: slackFailureReason(code) },
      { status: 502 },
    );
  }
}
