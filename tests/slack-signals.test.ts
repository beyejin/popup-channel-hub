import { describe, expect, it } from "vitest";
import {
  describeEvent,
  SlackApiError,
  SlackRateLimitError,
  loadSlackMessages,
  signalFromEvent,
  type SlackApi,
} from "../lib/connections/slack";
import { parseSignals } from "../app/inbox/slack";

const event = (overrides: Record<string, unknown> = {}, rest: Record<string, unknown> = {}) => ({
  type: "event_callback",
  team_id: "T123",
  authorizations: [{ team_id: "T123", user_id: "U1", is_bot: false }],
  event: {
    type: "message",
    channel: "C99",
    user: "U2",
    text: "비밀 본문",
    ts: "1700000000.0001",
    ...overrides,
  },
  ...rest,
});

describe("TC-S67 슬랙 이벤트를 신호로 바꾸기", () => {
  it("메시지 이벤트에서 워크스페이스·대상 사용자·대화 ID만 뽑는다", () => {
    const signal = signalFromEvent(event());
    expect(signal).toEqual({ teamId: "T123", slackUserIds: ["U1"], channel: "C99" });
    // 본문·발신자는 신호에 없다
    expect(JSON.stringify(signal)).not.toContain("비밀 본문");
    expect(JSON.stringify(signal)).not.toContain("U2");
  });

  it("스레드 답글이면 원글 시각을 담고, 원글 자체는 담지 않는다", () => {
    expect(signalFromEvent(event({ thread_ts: "1699999999.0001" }))?.threadTs).toBe(
      "1699999999.0001",
    );
    expect(signalFromEvent(event({ thread_ts: "1700000000.0001" }))?.threadTs).toBeUndefined();
  });

  it("대상 사용자를 모르거나 봇뿐이면 신호를 만들지 않는다", () => {
    expect(signalFromEvent(event({}, { authorizations: undefined }))).toBeUndefined();
    expect(signalFromEvent(event({}, { authorizations: [] }))).toBeUndefined();
    expect(
      signalFromEvent(event({}, { authorizations: [{ user_id: "UBOT", is_bot: true }] })),
    ).toBeUndefined();
  });

  it("같은 사용자는 한 번만 담는다", () => {
    const authorizations = [{ user_id: "U1" }, { user_id: "U1" }, { user_id: "U3" }];
    expect(signalFromEvent(event({}, { authorizations }))?.slackUserIds).toEqual(["U1", "U3"]);
  });

  it("화면에 보이지 않는 종류와 잘못된 값은 무시한다", () => {
    expect(signalFromEvent(event({ subtype: "message_changed" }))).toBeUndefined();
    expect(signalFromEvent(event({ subtype: "channel_join" }))).toBeUndefined();
    expect(signalFromEvent(event({ type: "reaction_added" }))).toBeUndefined();
    expect(signalFromEvent(event({ channel: "../x" }))).toBeUndefined();
    expect(signalFromEvent(event({}, { team_id: "t 1" }))).toBeUndefined();
    expect(signalFromEvent({ type: "url_verification" })).toBeUndefined();
    expect(signalFromEvent(null)).toBeUndefined();
    expect(signalFromEvent(event({ subtype: "file_share" }))?.channel).toBe("C99");
  });
});

describe("TC-S70 열린 화면의 신호 응답 읽기", () => {
  it("마지막 위치와 대화 목록을 읽고 알 수 없는 항목은 버린다", () => {
    expect(
      parseSignals({
        last: 7,
        targets: [{ channel: "C1" }, { channel: "C2", threadTs: "1.1" }, { nope: true }, 3],
      }),
    ).toEqual({ last: 7, targets: [{ channel: "C1" }, { channel: "C2", threadTs: "1.1" }] });
  });

  it("형식이 다르면 오류다", () => {
    expect(() => parseSignals({ last: "7", targets: [] })).toThrow();
    expect(() => parseSignals({ last: 1 })).toThrow();
    expect(() => parseSignals(null)).toThrow();
  });
});

const NOW = Date.UTC(2026, 11, 1, 3, 0, 0);

interface Call {
  method: string;
  params: Record<string, string | undefined>;
}

function fakeApi(options: { rateLimitHistoryOnce?: boolean; missing?: string[] } = {}) {
  const calls: Call[] = [];
  let limited = false;
  const api: SlackApi = (method, params) => {
    calls.push({ method, params });
    if (method === "conversations.info") {
      if (options.missing?.includes(params.channel ?? "")) {
        return Promise.reject(new SlackApiError("channel_not_found"));
      }
      return Promise.resolve({
        ok: true,
        channel: { id: params.channel, name: "popup", is_channel: true },
      });
    }
    if (method === "conversations.history") {
      if (options.rateLimitHistoryOnce && !limited) {
        limited = true;
        return Promise.reject(new SlackRateLimitError(30));
      }
      return Promise.resolve({
        ok: true,
        messages: [{ ts: String(NOW / 1000 - 60), user: "U2", text: "새 메시지" }],
      });
    }
    if (method === "conversations.replies") {
      return Promise.resolve({
        ok: true,
        messages: [{ ts: String(NOW / 1000 - 30), user: "U2", text: "새 답글", thread_ts: "1.1" }],
      });
    }
    if (method === "conversations.list") return Promise.resolve({ ok: true, channels: [] });
    if (method === "users.info") {
      return Promise.resolve({ ok: true, user: { id: params.user, real_name: "상대" } });
    }
    return Promise.resolve({ ok: false, error: "unexpected" });
  };
  return { api, calls };
}

const connection = { teamId: "T123", userId: "U1" };

describe("TC-S69 신호를 받은 대화만 다시 불러오기", () => {
  it("전체 목록을 조회하지 않고 지정한 대화의 최근 30분만 가져온다", async () => {
    const { api, calls } = fakeApi();
    const result = await loadSlackMessages({
      api,
      connection,
      now: NOW,
      refresh: [{ channel: "C99" }],
    });
    expect(calls.map((call) => call.method)).not.toContain("conversations.list");
    const history = calls.find((call) => call.method === "conversations.history");
    expect(history?.params.channel).toBe("C99");
    expect(Number(history?.params.oldest)).toBe(NOW / 1000 - 30 * 60);
    expect(result.batch.messages.map((message) => message.bodyText)).toEqual(["새 메시지"]);
    expect(result.resume).toBeUndefined();
    expect(result.progress).toEqual({ doneConversations: 1, totalConversations: 1 });
  });

  it("스레드 답글 신호는 그 스레드의 답글을 가져온다", async () => {
    const { api, calls } = fakeApi();
    const result = await loadSlackMessages({
      api,
      connection,
      now: NOW,
      refresh: [{ channel: "C99", threadTs: "1.1" }],
    });
    expect(calls.map((call) => call.method)).toContain("conversations.replies");
    expect(calls.map((call) => call.method)).not.toContain("conversations.history");
    expect(result.batch.messages[0]?.bodyText).toBe("새 답글");
  });

  it("볼 수 없는 대화는 건너뛰고 나머지를 가져온다", async () => {
    const { api } = fakeApi({ missing: ["C_GONE"] });
    const result = await loadSlackMessages({
      api,
      connection,
      now: NOW,
      refresh: [{ channel: "C_GONE" }, { channel: "C99" }],
    });
    expect(result.batch.messages).toHaveLength(1);
    expect(result.progress.doneConversations).toBe(2);
  });

  it("한도에 걸리면 같은 범위로 이어서 가져온다", async () => {
    const { api, calls } = fakeApi({ rateLimitHistoryOnce: true });
    const first = await loadSlackMessages({
      api,
      connection,
      now: NOW,
      refresh: [{ channel: "C99" }],
    });
    expect(first.rateLimited?.retryAfterSeconds).toBe(30);
    expect(first.resume?.lookbackSeconds).toBe(30 * 60);
    const second = await loadSlackMessages({
      api,
      connection,
      now: NOW + 30_000,
      resume: first.resume,
    });
    const history = calls.filter((call) => call.method === "conversations.history").at(-1);
    expect(Number(history?.params.oldest)).toBe((NOW + 30_000) / 1000 - 30 * 60);
    expect(second.resume).toBeUndefined();
    expect(second.batch.messages).toHaveLength(1);
  });

  it("지정하지 않으면 기존처럼 목록을 조회하고 60일을 가져온다", async () => {
    const { api, calls } = fakeApi();
    await loadSlackMessages({ api, connection, now: NOW });
    expect(calls.map((call) => call.method)).toContain("conversations.list");
  });
});

describe("TC-S67 신호가 없을 때 남기는 로그", () => {
  it("이벤트 종류와 건수만 적고 본문·ID는 적지 않는다", () => {
    const text = describeEvent(event({ subtype: "message_changed" }));
    expect(text).toBe("type=event_callback event=message subtype=message_changed authorizations=1");
    expect(text).not.toContain("비밀 본문");
    expect(text).not.toContain("C99");
    expect(text).not.toContain("U1");
    expect(describeEvent(event({}, { authorizations: undefined }))).toContain(
      "authorizations=없음",
    );
    expect(describeEvent(null)).toBe("형식 오류");
  });
});
