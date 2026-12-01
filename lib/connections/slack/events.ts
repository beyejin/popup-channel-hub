// 슬랙 이벤트를 열린 받은편지함에 알릴 신호로 바꾼다. 메시지 본문과 발신자는 읽지 않는다(ADR 0018).

export interface SlackSignalInput {
  teamId: string;
  /** 이 이벤트를 볼 수 있는 슬랙 사용자. 이벤트의 `authorizations`에서 읽는다 */
  slackUserIds: string[];
  channel: string;
  /** 스레드 답글일 때만 있다. 원글의 시각 */
  threadTs?: string;
}

// 화면에 보여 주는 메시지와 같은 종류만 알린다(load.ts의 SHOWN_SUBTYPES와 같다).
const SIGNAL_SUBTYPES = new Set([undefined, "thread_broadcast", "file_share", "me_message"]);
const SLACK_ID = /^[A-Z0-9]{2,32}$/;
const SLACK_TS = /^\d{1,12}\.\d{1,8}$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object";
}

/** 슬랙이 알려 준 외부 철회. `slackUserIds`가 없으면 워크스페이스 전체다 */
export type SlackRevocation =
  | { kind: "tokens_revoked"; teamId: string; slackUserIds: string[] }
  | { kind: "app_uninstalled"; teamId: string };

/**
 * `tokens_revoked`(사용자 토큰 철회)와 `app_uninstalled`(앱 삭제) 이벤트에서 지울 대상을 뽑는다.
 * 이 서비스는 사용자 토큰만 쓰므로 `tokens.oauth`의 사용자만 대상이다. 대상이 없거나 형식이 틀리면 undefined다.
 */
export function revocationFromEvent(payload: unknown): SlackRevocation | undefined {
  if (!isRecord(payload) || payload.type !== "event_callback") return undefined;
  const { team_id: teamId, event } = payload;
  if (typeof teamId !== "string" || !SLACK_ID.test(teamId) || !isRecord(event)) return undefined;
  if (event.type === "app_uninstalled") return { kind: "app_uninstalled", teamId };
  if (event.type !== "tokens_revoked" || !isRecord(event.tokens)) return undefined;
  const { oauth } = event.tokens;
  const slackUserIds = Array.isArray(oauth)
    ? [...new Set(oauth.filter((id): id is string => typeof id === "string" && SLACK_ID.test(id)))]
    : [];
  return slackUserIds.length > 0 ? { kind: "tokens_revoked", teamId, slackUserIds } : undefined;
}

/**
 * 신호를 만들지 못한 이유를 로그에 남기려고 이벤트의 종류와 건수만 적는다.
 * 본문·대화 ID·사용자 ID는 담지 않는다.
 */
export function describeEvent(payload: unknown): string {
  if (!isRecord(payload)) return "형식 오류";
  const event = isRecord(payload.event) ? payload.event : {};
  const kind = (value: unknown) => (typeof value === "string" ? value : "-");
  const auths = Array.isArray(payload.authorizations)
    ? String(payload.authorizations.length)
    : "없음";
  return `type=${kind(payload.type)} event=${kind(event.type)} subtype=${kind(event.subtype)} authorizations=${auths}`;
}

/**
 * `event_callback`의 메시지 이벤트에서 신호를 뽑는다. 대상 사용자를 알 수 없거나(`authorizations` 없음)
 * 알릴 필요가 없는 이벤트는 undefined다. 대상을 모르면 다른 사용자에게 대화 ID가 갈 수 있어 만들지 않는다.
 */
export function signalFromEvent(payload: unknown): SlackSignalInput | undefined {
  if (!isRecord(payload) || payload.type !== "event_callback") return undefined;
  const { team_id: teamId, event, authorizations } = payload;
  if (typeof teamId !== "string" || !SLACK_ID.test(teamId)) return undefined;
  if (!isRecord(event) || event.type !== "message") return undefined;
  const subtype = typeof event.subtype === "string" ? event.subtype : undefined;
  if (!SIGNAL_SUBTYPES.has(subtype)) return undefined;
  const channel = event.channel;
  if (typeof channel !== "string" || !SLACK_ID.test(channel)) return undefined;

  const slackUserIds = Array.isArray(authorizations)
    ? [
        ...new Set(
          authorizations
            .filter(isRecord)
            .filter((item) => item.is_bot !== true)
            .map((item) => item.user_id)
            .filter((id): id is string => typeof id === "string" && SLACK_ID.test(id)),
        ),
      ]
    : [];
  if (slackUserIds.length === 0) return undefined;

  const { thread_ts: threadTs, ts } = event;
  const isReply =
    typeof threadTs === "string" &&
    SLACK_TS.test(threadTs) &&
    typeof ts === "string" &&
    threadTs !== ts;
  return { teamId, slackUserIds, channel, ...(isReply ? { threadTs } : {}) };
}
