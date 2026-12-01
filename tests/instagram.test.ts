import { describe, expect, it } from "vitest";
import {
  INSTAGRAM_CONVERSATION_LIMIT,
  INSTAGRAM_MESSAGE_LIMIT,
  InstagramApiError,
  InstagramRateLimitError,
  InstagramUnsupportedAccountError,
  buildInstagramAuthorizeUrl,
  createInstagramApi,
  exchangeInstagramCode,
  instagramFailureReason,
  loadInstagramMessages,
  type InstagramApi,
} from "../lib/connections/instagram";

const ME = "1000";
const PEER = "2000";

function message(index: number, fromMe: boolean) {
  return {
    id: `m${String(index)}`,
    created_time: new Date(Date.UTC(2026, 11, 1, 0, 0, 59 - index)).toISOString(),
    from: fromMe ? { id: ME, username: "me.example" } : { id: PEER, username: "partner.example" },
    to: { data: [fromMe ? { id: PEER, username: "partner.example" } : { id: ME }] },
    message: `본문 ${String(index)}`,
  };
}

function fakeApi(conversations: Record<string, unknown[]>): { api: InstagramApi; calls: string[] } {
  const calls: string[] = [];
  const api: InstagramApi = (path) => {
    calls.push(path);
    if (path === `/${ME}/conversations`)
      return Promise.resolve({ data: Object.keys(conversations).map((id) => ({ id })) });
    const id = path.slice(1);
    return Promise.resolve({ messages: { data: conversations[id] ?? [] } });
  };
  return { api, calls };
}

describe("TC-S72 Instagram 공식 API 읽기", () => {
  it("TC-S72 DM 읽기에 필요한 권한만 요청한다", () => {
    const url = new URL(
      buildInstagramAuthorizeUrl({
        clientId: "app",
        configId: "config",
        redirectUri: "https://x.example/cb",
        state: "s",
      }),
    );
    expect(url.origin + url.pathname).toBe("https://www.facebook.com/dialog/oauth");
    expect(url.searchParams.get("config_id")).toBe("config");
    expect(url.searchParams.has("scope")).toBe(false);
    expect(url.searchParams.get("state")).toBe("s");
  });

  it("TC-S72 메시지가 21개 이상이어도 최신 20개만 공통 형식으로 돌려준다", async () => {
    const items = Array.from({ length: 25 }, (_, index) => message(index, index % 2 === 0));
    const { api } = fakeApi({ c1: items });
    const result = await loadInstagramMessages(api, { userId: ME, username: "me.example" });
    expect(INSTAGRAM_MESSAGE_LIMIT).toBe(20);
    expect(result.batch.messages).toHaveLength(20);
    expect(result.batch.messages.map((m) => m.externalId)).not.toContain("m20");
    expect(result.truncated).toBe(false);
  });

  it("TC-S72 1:1 대화에 나와 상대를 넣고 보낸/받은 방향을 구분한다", async () => {
    const { api } = fakeApi({ c1: [message(0, true), message(1, false)] });
    const { batch } = await loadInstagramMessages(api, { userId: ME, username: "me.example" });
    const [conversation] = batch.conversations;
    expect(conversation).toMatchObject({
      channel: "instagram",
      kind: "direct",
      title: "partner.example",
    });
    expect(conversation.memberIdentityIds).toHaveLength(2);
    const byId = Object.fromEntries(batch.messages.map((m) => [m.externalId, m.direction]));
    expect(byId).toEqual({ m0: "sent", m1: "received" });
    expect(batch.identities.find((i) => i.externalId === ME)?.displayName).toBe("나");
  });

  it("TC-S72 읽는 대화 수를 제한한다", async () => {
    const conversations = Object.fromEntries(
      Array.from({ length: 30 }, (_, index) => [`c${String(index)}`, [message(0, false)]]),
    );
    const { api } = fakeApi(conversations);
    const result = await loadInstagramMessages(api, { userId: ME });
    expect(result.progress.totalConversations).toBe(INSTAGRAM_CONVERSATION_LIMIT);
    expect(result.batch.conversations).toHaveLength(INSTAGRAM_CONVERSATION_LIMIT);
  });

  it("TC-S72 목록에 본문이 없으면 메시지를 하나씩 조회한다", async () => {
    const calls: string[] = [];
    const api: InstagramApi = (path) => {
      calls.push(path);
      if (path === `/${ME}/conversations`) return Promise.resolve({ data: [{ id: "c1" }] });
      if (path === "/c1") return Promise.resolve({ messages: { data: [{ id: "m0" }] } });
      return Promise.resolve(message(0, false));
    };
    const { batch } = await loadInstagramMessages(api, { userId: ME });
    expect(calls).toContain("/m0");
    expect(batch.messages[0]?.bodyText).toBe("본문 0");
  });
});

describe("TC-F11 Instagram 읽기 실패", () => {
  it("TC-F11 한도에 걸리면 받은 대화까지 돌려주고 일부만 읽었다고 표시한다", async () => {
    let call = 0;
    const api: InstagramApi = (path) => {
      if (path === `/${ME}/conversations`)
        return Promise.resolve({ data: [{ id: "c1" }, { id: "c2" }] });
      call += 1;
      if (call === 2) return Promise.reject(new InstagramRateLimitError());
      return Promise.resolve({ messages: { data: [message(0, false)] } });
    };
    const result = await loadInstagramMessages(api, { userId: ME });
    expect(result.truncated).toBe(true);
    expect(result.progress).toEqual({ doneConversations: 1, totalConversations: 2 });
    expect(result.batch.messages).toHaveLength(1);
  });

  it("TC-F11 토큰 만료·권한 없음은 다시 연결, 그 밖은 다시 시도로 나눈다", () => {
    expect(instagramFailureReason("190")).toBe("reconnect");
    expect(instagramFailureReason("10")).toBe("reconnect");
    expect(instagramFailureReason("230")).toBe("reconnect");
    expect(instagramFailureReason("2")).toBe("retry");
    expect(instagramFailureReason("http_500")).toBe("retry");
  });

  it("TC-F11 Graph 오류 응답을 오류 코드만 담은 예외로 바꾸고 토큰을 싣지 않는다", async () => {
    const secret = "IGQ-secret-token";
    const fetchImpl = (() =>
      Promise.resolve(
        Response.json(
          { error: { message: `Invalid ${secret}`, type: "OAuthException", code: 190 } },
          { status: 400 },
        ),
      )) as typeof fetch;
    const error = await createInstagramApi(secret, fetchImpl)("/me").catch((e: unknown) => e);
    expect(error).toBeInstanceOf(InstagramApiError);
    expect((error as InstagramApiError).code).toBe("190");
    expect((error as Error).message).not.toContain(secret);
  });

  it("TC-F11 한도 오류 코드와 429는 한도 예외로 바꾼다", async () => {
    const limited = (() =>
      Promise.resolve(Response.json({ error: { code: 613 } }, { status: 400 }))) as typeof fetch;
    await expect(createInstagramApi("t", limited)("/me")).rejects.toBeInstanceOf(
      InstagramRateLimitError,
    );
    const http429 = (() => Promise.resolve(new Response("{}", { status: 429 }))) as typeof fetch;
    await expect(createInstagramApi("t", http429)("/me")).rejects.toBeInstanceOf(
      InstagramRateLimitError,
    );
  });
});

describe("TC-F23 개인 Instagram 계정 연결 제한", () => {
  function oauthFetch(accounts: unknown[]): typeof fetch {
    return (input: RequestInfo | URL) => {
      const url = input instanceof URL ? input.href : typeof input === "string" ? input : input.url;
      if (url.startsWith("https://graph.facebook.com/v27.0/oauth/access_token"))
        return Promise.resolve(Response.json({ access_token: "long", expires_in: 5183944 }));
      if (url.startsWith("https://graph.facebook.com/v27.0/me?"))
        return Promise.resolve(Response.json({ client_business_id: "business-1" }));
      if (url.startsWith("https://graph.facebook.com/v27.0/me/assigned_instagram_accounts?"))
        return Promise.resolve(Response.json({ data: accounts }));
      return Promise.resolve(Response.json({ error: { code: 100 } }, { status: 400 }));
    };
  }
  const options = {
    clientId: "app",
    clientSecret: "secret",
    configId: "config",
    code: "code",
    redirectUri: "https://x.example/cb",
  };

  it("TC-S72 토큰 교환 요청에 OAuth 콜백 주소를 보낸다", async () => {
    const urls: string[] = [];
    const responses = oauthFetch([{ id: "1000", username: "me.example" }]);
    const fetchImpl = ((input: RequestInfo | URL) => {
      urls.push(input instanceof URL ? input.href : typeof input === "string" ? input : input.url);
      return responses(input);
    }) as typeof fetch;
    await exchangeInstagramCode(options, fetchImpl);
    expect(new URL(urls[0] ?? "").searchParams.get("redirect_uri")).toBe(options.redirectUri);
  });

  it("TC-F23 개인 계정은 연결 정보를 만들지 않고 거절한다", async () => {
    await expect(exchangeInstagramCode(options, oauthFetch([]))).rejects.toBeInstanceOf(
      InstagramUnsupportedAccountError,
    );
  });

  it("TC-S72 선택된 프로페셔널 계정과 SUAT 만료 시각을 돌려준다", async () => {
    const now = new Date("2026-12-01T00:00:00.000Z");
    const connection = await exchangeInstagramCode(
      options,
      oauthFetch([{ id: "1000", username: "me.example" }]),
      () => now,
    );
    expect(connection).toEqual({
      userId: "1000",
      businessId: "business-1",
      configId: "config",
      username: "me.example",
      token: "long",
      expiresAt: new Date(now.getTime() + 5183944 * 1000).toISOString(),
    });
  });
});
