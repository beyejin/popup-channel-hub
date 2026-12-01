import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { roomMessages } from "../lib/conversations";
import {
  SLACK_USER_SCOPES,
  SlackRateLimitError,
  buildSlackAuthorizeUrl,
  loadSlackMessages,
  slackFailureReason,
  verifySlackSignature,
  type SlackApi,
} from "../lib/connections/slack";

// 가짜 슬랙 워크스페이스. 실명·연락처 없이 TEST_CASE.md의 기본 준비 데이터(U_ME, U_A)를 쓴다.
const NOW = Date.parse("2026-11-30T00:00:00Z");
const DAY = 24 * 60 * 60;
const ts = (daysAgo: number, seq = 0) => (NOW / 1000 - daysAgo * DAY + seq).toFixed(6);

const USERS: Partial<Record<string, { real_name: string; email?: string; image_72?: string }>> = {
  U_ME: { real_name: "나", email: "me@example.com" },
  U_A: {
    real_name: "상대 A",
    email: "pm-a@example.com",
    image_72: "https://avatars.example.com/u_a_72.png",
  },
  U_D: { real_name: "다른 사람 D", image_72: "http://avatars.example.com/u_d_72.png" },
};

interface FakeMessage {
  ts: string;
  user?: string;
  text: string;
  subtype?: string;
  thread_ts?: string;
  reply_count?: number;
  attachments?: unknown[];
}

interface FakeWorkspace {
  conversations: Record<string, { id: string; is_im?: boolean; user?: string; name?: string }[]>;
  history: Record<string, FakeMessage[]>;
  replies: Record<string, FakeMessage[]>;
}

/** 실제 슬랙처럼 oldest와 cursor를 처리하고, 정해 둔 호출 번호에서 한 번 429를 낸다. */
function fakeApi(
  workspace: FakeWorkspace,
  options: { pageSize?: number; failAt?: number; noUserList?: boolean } = {},
) {
  const pageSize = options.pageSize ?? 100;
  const calls: string[] = [];
  let failed = false;

  function page<T>(items: T[], cursor: string | undefined) {
    const start = cursor ? Number(cursor) : 0;
    const next = start + pageSize;
    return {
      ok: true,
      items: items.slice(start, next),
      response_metadata: { next_cursor: next < items.length ? String(next) : "" },
    };
  }

  const api: SlackApi = (method, params) => {
    calls.push(`${method} ${params.channel ?? params.types ?? params.user ?? ""}`);
    if (!failed && options.failAt === calls.length) {
      failed = true;
      return Promise.reject(new SlackRateLimitError(30));
    }
    const oldest = Number(params.oldest ?? 0);
    const recent = (items: FakeMessage[]) => items.filter((item) => Number(item.ts) >= oldest);
    if (method === "users.info") {
      const user = USERS[params.user ?? ""];
      return Promise.resolve(
        user
          ? { ok: true, user: { id: params.user, real_name: user.real_name, profile: user } }
          : { ok: false, error: "user_not_found" },
      );
    }
    if (method === "users.list" && options.noUserList) {
      return Promise.resolve({ ok: false, error: "missing_scope" });
    }
    if (method === "users.list") {
      const members = Object.entries(USERS).map(([id, user]) => ({
        id,
        real_name: user?.real_name,
        profile: user,
      }));
      const { items, ...rest } = page(members, params.cursor);
      return Promise.resolve({ ...rest, members: items });
    }
    if (method === "conversations.list") {
      const { items, ...rest } = page(
        workspace.conversations[params.types ?? ""] ?? [],
        params.cursor,
      );
      return Promise.resolve({ ...rest, channels: items });
    }
    if (method === "conversations.history") {
      const all = recent(workspace.history[params.channel ?? ""] ?? []);
      const { items, ...rest } = page(all, params.cursor);
      return Promise.resolve({ ...rest, messages: items });
    }
    if (method === "conversations.replies") {
      const all = recent(workspace.replies[`${params.channel ?? ""}:${params.ts ?? ""}`] ?? []);
      const { items, ...rest } = page(all, params.cursor);
      return Promise.resolve({ ...rest, messages: items });
    }
    return Promise.reject(new Error(`예상하지 못한 호출: ${method}`));
  };
  return { api, calls };
}

const connection = { teamId: "T_TEST", userId: "U_ME", token: "xoxp-test" };

describe("슬랙 연결: 조회할 때만 가져오기 (ADR 0005)", () => {
  it("TC-S81 슬랙 미리보기를 조회 결과에서 대화 화면까지 전달한다", async () => {
    const { api } = fakeApi({
      conversations: { "public_channel,private_channel": [{ id: "C_POPUP", name: "popup" }] },
      history: {
        C_POPUP: [
          {
            ts: ts(1),
            user: "U_A",
            text: "https://example.com/doc",
            attachments: [{ title_link: "https://example.com/doc", title: "문서", text: "내용" }],
          },
        ],
      },
      replies: {},
    });
    const { batch } = await loadSlackMessages({ api, connection, now: NOW });
    expect(roomMessages(batch, batch.conversations[0].id)[0].linkPreviews).toEqual([
      { url: "https://example.com/doc", title: "문서", description: "내용" },
    ]);
  });

  it("TC-S03 DM, 채널 메시지, 스레드 답글을 가져오고 60일보다 오래된 메시지는 뺀다", async () => {
    const parent = ts(3);
    const { api } = fakeApi({
      conversations: {
        im: [{ id: "D_A", is_im: true, user: "U_A" }],
        mpim: [],
        "public_channel,private_channel": [{ id: "C_POPUP", name: "popup" }],
      },
      history: {
        D_A: [{ ts: ts(1), user: "U_A", text: "가벽 견적 보내 드렸어요" }],
        C_POPUP: [
          { ts: parent, user: "U_D", text: "반입 시간 정해요", thread_ts: parent, reply_count: 2 },
          { ts: ts(2), subtype: "channel_join", user: "U_A", text: "입장" },
          { ts: ts(70), user: "U_A", text: "70일 전 메시지" },
        ],
      },
      replies: {
        [`C_POPUP:${parent}`]: [
          { ts: parent, user: "U_D", text: "반입 시간 정해요", thread_ts: parent },
          { ts: ts(3, 60), user: "U_A", text: "오전 9시 어때요", thread_ts: parent },
          { ts: ts(3, 120), user: "U_ME", text: "좋아요", thread_ts: parent },
        ],
      },
    });

    const result = await loadSlackMessages({ api, connection, now: NOW });

    expect(result.resume).toBeUndefined();
    const texts = result.batch.messages.map((message) => message.bodyText).sort();
    expect(texts).toEqual([
      "가벽 견적 보내 드렸어요",
      "반입 시간 정해요",
      "오전 9시 어때요",
      "좋아요",
    ]);
    const thread = result.batch.messages.filter((message) => message.sourceThreadId === parent);
    expect(thread).toHaveLength(3);
    expect(result.batch.messages.find((m) => m.bodyText === "좋아요")?.direction).toBe("sent");

    // TC-S63: 프로필 사진은 https 주소만 신원에 담고, http나 없는 경우는 비운다
    const avatarOf = (userId: string) =>
      result.batch.identities.find((identity) => identity.externalId === userId)?.avatarUrl;
    expect(avatarOf("U_A")).toBe("https://avatars.example.com/u_a_72.png");
    expect(avatarOf("U_D")).toBeUndefined();
    expect(avatarOf("U_ME")).toBeUndefined();

    const dm = result.batch.conversations.find((c) => c.externalId === "D_A");
    expect(dm?.kind).toBe("direct");
    expect(dm?.memberIdentityIds).toHaveLength(2);
    expect(result.batch.conversations.find((c) => c.externalId === "C_POPUP")?.kind).toBe(
      "channel",
    );
    const identityA = result.batch.identities.find((identity) => identity.externalId === "U_A");
    expect(identityA?.displayName).toBe("상대 A");
  });

  it("TC-S86 사용자 이름은 users.list로 한 번에 받고 users.info는 부르지 않는다", async () => {
    const { api, calls } = fakeApi({
      conversations: { im: [{ id: "D_A", is_im: true, user: "U_A" }] },
      history: { D_A: [{ ts: ts(1), user: "U_A", text: "안녕" }] },
      replies: {},
    });
    const { batch } = await loadSlackMessages({ api, connection, now: NOW });
    expect(calls.filter((call) => call.startsWith("users.list"))).toHaveLength(1);
    expect(calls.some((call) => call.startsWith("users.info"))).toBe(false);
    expect(batch.identities.find((i) => i.externalId === "U_A")?.displayName).toBe("상대 A");
  });

  it("TC-S87 되짚을 시간을 주면 그 뒤의 메시지만 전체 목록에서 가져온다", async () => {
    const { api } = fakeApi({
      conversations: { im: [{ id: "D_A", is_im: true, user: "U_A" }] },
      history: {
        D_A: [
          { ts: ts(1), user: "U_A", text: "어제" },
          { ts: ts(10), user: "U_A", text: "열흘 전" },
        ],
      },
      replies: {},
    });
    const { batch } = await loadSlackMessages({
      api,
      connection,
      now: NOW,
      lookbackSeconds: 3 * DAY,
    });
    expect(batch.messages.map((message) => message.bodyText)).toEqual(["어제"]);
  });

  it("TC-S31 한도에 걸리면 받은 데까지 돌려주고, 이어서 가져와도 같은 메시지가 두 번 나오지 않는다", async () => {
    const workspace: FakeWorkspace = {
      conversations: {
        im: [{ id: "D_A", is_im: true, user: "U_A" }],
        mpim: [],
        "public_channel,private_channel": [{ id: "C_POPUP", name: "popup" }],
      },
      history: {
        D_A: [1, 2, 3].map((day) => ({ ts: ts(day), user: "U_A", text: `DM ${String(day)}` })),
        C_POPUP: [4, 5, 6, 7].map((day) => ({
          ts: ts(day),
          user: "U_D",
          text: `채널 ${String(day)}`,
        })),
      },
      replies: {},
    };
    // 사용자 목록 2쪽, 대화 목록 3번 뒤 대화방 조회를 동시에 부르다 여덟 번째 호출에서 429
    const { api } = fakeApi(workspace, { pageSize: 2, failAt: 8 });

    const first = await loadSlackMessages({ api, connection, now: NOW });

    expect(first.rateLimited?.retryAfterSeconds).toBe(30);
    expect(first.resume).toBeDefined();
    expect(first.progress.totalConversations).toBe(2);
    expect(first.progress.doneConversations).toBeLessThan(2);

    const second = await loadSlackMessages({ api, connection, now: NOW, resume: first.resume });

    expect(second.resume).toBeUndefined();
    expect(second.progress).toEqual({ doneConversations: 2, totalConversations: 2 });
    const all = [...first.batch.messages, ...second.batch.messages].map((m) => m.bodyText);
    expect([...all].sort()).toEqual([
      "DM 1",
      "DM 2",
      "DM 3",
      "채널 4",
      "채널 5",
      "채널 6",
      "채널 7",
    ]);
    expect(new Set(all).size).toBe(all.length);
  });

  it("TC-S85 정해 둔 시간이 지나면 받은 데까지 먼저 돌려주고, 이어받을 때 아는 이름은 다시 묻지 않는다", async () => {
    const workspace: FakeWorkspace = {
      conversations: {
        im: [{ id: "D_A", is_im: true, user: "U_A" }],
        mpim: [],
        "public_channel,private_channel": [
          { id: "C_ONE", name: "one" },
          { id: "C_TWO", name: "two" },
          { id: "C_THREE", name: "three" },
          { id: "C_FOUR", name: "four" },
          { id: "C_FIVE", name: "five" },
        ],
      },
      history: {
        D_A: [{ ts: ts(1), user: "U_A", text: "DM" }],
        C_ONE: [{ ts: ts(2), user: "U_A", text: "채널 1" }],
        C_TWO: [{ ts: ts(3), user: "U_D", text: "채널 2" }],
        C_THREE: [{ ts: ts(4), user: "U_A", text: "채널 3" }],
        C_FOUR: [{ ts: ts(5), user: "U_A", text: "채널 4" }],
        C_FIVE: [{ ts: ts(6), user: "U_D", text: "채널 5" }],
      },
      replies: {},
    };
    const { api: rawApi, calls } = fakeApi(workspace);
    // 슬랙 호출 한 번에 1초가 걸린다고 본다.
    let clock = 0;
    const api: SlackApi = (method, params) => {
      clock += 1000;
      return rawApi(method, params);
    };

    const first = await loadSlackMessages({
      api,
      connection,
      now: NOW,
      timeBudgetMs: 4500,
      clock: () => clock,
    });

    expect(first.rateLimited).toBeUndefined();
    expect(first.resume).toBeDefined();
    expect(first.batch.messages.map((m) => m.bodyText)).toContain("DM");
    expect(first.progress.doneConversations).toBeLessThan(6);

    const before = calls.length;
    let result = first;
    const all = [...first.batch.messages];
    while (result.resume) {
      result = await loadSlackMessages({ api, connection, now: NOW, resume: result.resume });
      all.push(...result.batch.messages);
    }
    expect(all.map((m) => m.bodyText).sort()).toEqual([
      "DM",
      "채널 1",
      "채널 2",
      "채널 3",
      "채널 4",
      "채널 5",
    ]);
    expect(new Set(all.map((m) => m.id)).size).toBe(all.length);
    expect(result.progress).toEqual({ doneConversations: 6, totalConversations: 6 });
    // 첫 응답에서 이름을 알아낸 사람은 다시 묻지 않고, 이어받은 응답에도 같은 이름을 쓴다.
    const later = calls.slice(before).filter((call) => call.startsWith("users.info"));
    expect(later).toEqual([]);
    const names = result.batch.identities.map((identity) => identity.displayName).sort();
    expect(names).toEqual(["다른 사람 D", "상대 A"].filter((name) => names.includes(name)));
    expect(names.length).toBeGreaterThan(0);
  });

  it("TC-S85 여러 대화방을 동시에 불러와도 같은 사람의 이름은 한 번만 묻는다", async () => {
    const { api, calls } = fakeApi(
      {
        conversations: {
          "public_channel,private_channel": [
            { id: "C_ONE", name: "one" },
            { id: "C_TWO", name: "two" },
            { id: "C_THREE", name: "three" },
          ],
        },
        history: {
          C_ONE: [{ ts: ts(1), user: "U_A", text: "1" }],
          C_TWO: [{ ts: ts(2), user: "U_A", text: "2" }],
          C_THREE: [{ ts: ts(3), user: "U_A", text: "3" }],
        },
        replies: {},
      },
      { noUserList: true },
    );
    await loadSlackMessages({ api, connection, now: NOW });
    expect(calls.filter((call) => call === "users.info U_A")).toHaveLength(1);
  });
});

describe("슬랙 이벤트 서명 검증", () => {
  const secret = "test-signing-secret";
  const body = JSON.stringify({ type: "event_callback", event: { type: "message", text: "안녕" } });
  const timestamp = String(NOW / 1000);
  const sign = (text: string) => `v0=${createHmac("sha256", secret).update(text).digest("hex")}`;

  it("서명이 맞으면 받는다", () => {
    const signature = sign(`v0:${timestamp}:${body}`);
    expect(verifySlackSignature({ secret, timestamp, signature, body, now: NOW })).toBe(true);
  });

  it("TC-F09 서명이 틀리면 거절한다", () => {
    const signature = sign(`v0:${timestamp}:${body}변조`);
    expect(verifySlackSignature({ secret, timestamp, signature, body, now: NOW })).toBe(false);
    expect(verifySlackSignature({ secret, timestamp, signature: "v0=zz", body, now: NOW })).toBe(
      false,
    );
  });

  it("TC-F09 5분보다 오래된 요청은 서명이 맞아도 거절한다", () => {
    const old = String(NOW / 1000 - 301);
    const signature = sign(`v0:${old}:${body}`);
    expect(verifySlackSignature({ secret, timestamp: old, signature, body, now: NOW })).toBe(false);
  });
});

describe("슬랙 앱 설치 주소", () => {
  it("사용자 토큰 읽기 권한만 요청한다", () => {
    const url = new URL(
      buildSlackAuthorizeUrl({
        clientId: "123.456",
        redirectUri: "https://example.com/api/connections/slack/callback",
        state: "state-1",
      }),
    );
    expect(url.origin + url.pathname).toBe("https://slack.com/oauth/v2/authorize");
    expect(url.searchParams.get("user_scope")?.split(",")).toEqual([...SLACK_USER_SCOPES]);
    expect(url.searchParams.get("scope")).toBeNull();
    expect(url.searchParams.get("state")).toBe("state-1");
    expect(
      SLACK_USER_SCOPES.every((scope) => /:(read|history)$|^users:read\.email$/.test(scope)),
    ).toBe(true);
  });
});

describe("슬랙 불러오기 실패 원인", () => {
  it("TC-F21 토큰 취소·만료·권한 부족은 재연결, 그 밖의 오류는 다시 시도로 나눈다", () => {
    for (const code of ["invalid_auth", "token_revoked", "token_expired", "missing_scope"])
      expect(slackFailureReason(code)).toBe("reconnect");
    for (const code of ["ratelimited", "http_500", "unknown", "internal_error"])
      expect(slackFailureReason(code)).toBe("retry");
  });
});
