import type { NextRequest } from "next/server";
import {
  SlackApiError,
  createSlackApi,
  isDeadSlackToken,
  loadSlackMessages,
  slackFailureReason,
  type SlackRefreshTarget,
  type SlackResume,
} from "@/lib/connections/slack";
import { auth } from "@/lib/auth";
import { deleteSlackForUser, getSlackForUser } from "@/lib/db/slack";

function isResume(value: unknown): value is SlackResume {
  if (value === null || typeof value !== "object") return false;
  return (
    (!("lookbackSeconds" in value) || typeof value.lookbackSeconds === "number") &&
    "tasks" in value &&
    Array.isArray(value.tasks) &&
    "doneConversations" in value &&
    typeof value.doneConversations === "number" &&
    "totalConversations" in value &&
    typeof value.totalConversations === "number"
  );
}

const MAX_REFRESH_TARGETS = 10;

function isRefresh(value: unknown): value is SlackRefreshTarget[] {
  return (
    Array.isArray(value) &&
    value.length > 0 &&
    value.length <= MAX_REFRESH_TARGETS &&
    value.every(
      (item: unknown) =>
        item !== null &&
        typeof item === "object" &&
        "channel" in item &&
        typeof item.channel === "string" &&
        /^[A-Z0-9]{2,32}$/.test(item.channel) &&
        (!("threadTs" in item) ||
          (typeof item.threadTs === "string" && /^\d{1,12}\.\d{1,8}$/.test(item.threadTs))),
    )
  );
}

/**
 * 화면을 열 때 슬랙에서 최근 60일을 가져와 응답으로만 돌려준다. 서버에 저장하지 않는다(ADR 0005).
 * 본문에 이전 응답의 `resume`을 넣으면 한도에 걸린 위치부터 이어서 가져온다(TC-S31).
 * 본문에 `refresh`(대화 목록)를 넣으면 그 대화만 최근 30분을 다시 가져온다(TC-S69).
 */
export async function POST(request: NextRequest) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) return Response.json({ error: "로그인이 필요합니다" }, { status: 401 });
  const connection = await getSlackForUser(session.user.id);
  if (!connection) return Response.json({ error: "슬랙이 연결되지 않았습니다." }, { status: 404 });

  let resume: SlackResume | undefined;
  let refresh: SlackRefreshTarget[] | undefined;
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
    const targets =
      body !== null && typeof body === "object" && "refresh" in body ? body.refresh : undefined;
    if (targets !== undefined && !isRefresh(targets)) {
      return Response.json({ error: "다시 가져올 대화가 올바르지 않습니다." }, { status: 400 });
    }
    refresh = targets;
  }

  try {
    const real = createSlackApi(connection.token);
    const stats = new Map<string, { n: number; ms: number }>();
    let inflight = 0;
    let peak = 0;
    const started = Date.now();
    const api: typeof real = async (method, params) => {
      const t = Date.now();
      inflight += 1;
      peak = Math.max(peak, inflight);
      try {
        return await real(method, params);
      } finally {
        inflight -= 1;
        const s = stats.get(method) ?? { n: 0, ms: 0 };
        stats.set(method, { n: s.n + 1, ms: s.ms + Date.now() - t });
      }
    };
    const result = await loadSlackMessages({
      api,
      connection,
      resume,
      refresh,
    });
    console.info(
      "slack-timing",
      JSON.stringify({ total: Date.now() - started, peak, stats: Object.fromEntries(stats) }),
    );
    return Response.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const code = error instanceof SlackApiError ? error.code : "unknown";
    if (isDeadSlackToken(code)) {
      // 외부에서 토큰이 철회·만료됐다. 이벤트 구독이 없으므로 여기서 연결과 신호를 지운다(TC-S79).
      // 지우지 못해도 화면에는 재연결 안내를 돌려주고, 다음 불러오기에서 다시 시도한다.
      try {
        await deleteSlackForUser(session.user.id, connection);
        console.info(`슬랙 ${code}: 연결 삭제`);
      } catch (deleteError) {
        console.error(
          `슬랙 ${code} 연결 삭제 실패: ${deleteError instanceof Error ? deleteError.name : "unknown"}`,
        );
      }
    }
    // reason으로 화면이 재연결 안내와 다시 시도 중 무엇을 보여 줄지 정한다(TC-F21).
    return Response.json(
      { error: "슬랙에서 메시지를 가져오지 못했습니다.", code, reason: slackFailureReason(code) },
      { status: 502 },
    );
  }
}
