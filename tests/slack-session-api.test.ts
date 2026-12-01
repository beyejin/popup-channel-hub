import { beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
const deps = vi.hoisted(() => ({
  session: vi.fn(),
  load: vi.fn(),
  save: vi.fn(),
  remove: vi.fn(),
  exchange: vi.fn(),
  loadMessages: vi.fn(),
}));
vi.mock("@/lib/auth", () => ({ auth: { api: { getSession: deps.session } } }));
vi.mock("@/lib/db/slack", () => ({
  getSlackForUser: deps.load,
  saveSlackForUser: deps.save,
  deleteSlackForUser: deps.remove,
}));
vi.mock("@/lib/connections/slack", async () => ({
  SlackApiError: (await import("../lib/connections/slack/api")).SlackApiError,
  slackFailureReason: (await import("../lib/connections/slack/api")).slackFailureReason,
  isDeadSlackToken: (await import("../lib/connections/slack/api")).isDeadSlackToken,
  createSlackApi: () => vi.fn(),
  exchangeSlackCode: deps.exchange,
  buildSlackAuthorizeUrl: () => "https://slack.com/oauth/v2/authorize",
  loadSlackMessages: deps.loadMessages,
  getSlackConnection: () => undefined,
  forgetSlackConnection: () => undefined,
}));
vi.mock("@/lib/db/tokens", () => import("../lib/db/tokens"));

import { GET as status, DELETE as disconnect } from "../app/api/connections/slack/route";
import { POST as messages } from "../app/api/connections/slack/messages/route";
import { GET as start } from "../app/api/connections/slack/start/route";

beforeEach(() => {
  Object.values(deps).forEach((fn) => fn.mockReset());
});
it("TC-F03 로그인하지 않은 슬랙 조회와 연결 변경을 거절한다", async () => {
  deps.session.mockResolvedValue(null);
  expect((await status(new NextRequest("http://localhost/api/connections/slack"))).status).toBe(
    401,
  );
  expect(
    (
      await disconnect(
        new NextRequest("http://localhost/api/connections/slack", { method: "DELETE" }),
      )
    ).status,
  ).toBe(401);
  expect(
    (
      await messages(
        new NextRequest("http://localhost/api/connections/slack/messages", { method: "POST" }),
      )
    ).status,
  ).toBe(401);
  expect(
    (await start(new NextRequest("http://localhost/api/connections/slack/start"))).status,
  ).toBe(401);
  expect(deps.load).not.toHaveBeenCalled();
  expect(deps.remove).not.toHaveBeenCalled();
});
it("TC-F04 이전 쿠키가 있어도 현재 로그인 사용자 연결만 조회한다", async () => {
  deps.session.mockResolvedValue({ user: { id: "user-b" } });
  deps.load.mockResolvedValue(undefined);
  const result = await status(
    new NextRequest("http://localhost/api/connections/slack", {
      headers: { cookie: "slack_connection=old-user-a" },
    }),
  );
  expect(await result.json()).toEqual({ connected: false });
  expect(deps.load).toHaveBeenCalledWith("user-b");
});

it("TC-F04 연결 시작 후 계정이 바뀌면 슬랙 콜백은 토큰을 교환하지 않는다", async () => {
  vi.stubEnv("TOKEN_ENCRYPTION_KEY", Buffer.alloc(32, 1).toString("base64"));
  vi.stubEnv("SLACK_CLIENT_ID", "test-client");
  vi.stubEnv("SLACK_CLIENT_SECRET", "test-secret");
  const { encryptToken } = await import("../lib/db/tokens");
  const { GET: callback } = await import("../app/api/connections/slack/callback/route");
  deps.session.mockResolvedValue({ user: { id: "user-b" } });
  const stateCookie = encryptToken(JSON.stringify({ state: "test-state", userId: "user-a" }));
  const result = await callback(
    new NextRequest("http://localhost/api/connections/slack/callback?code=test&state=test-state", {
      headers: { cookie: `slack_oauth_state=${stateCookie}` },
    }),
  );
  expect(result.headers.get("location")).toContain("slack=failed");
  expect(deps.exchange).not.toHaveBeenCalled();
  expect(deps.save).not.toHaveBeenCalled();
  vi.unstubAllEnvs();
});

it("TC-S19 같은 사용자로 승인한 슬랙 연결을 저장한다", async () => {
  vi.stubEnv("TOKEN_ENCRYPTION_KEY", Buffer.alloc(32, 1).toString("base64"));
  vi.stubEnv("SLACK_CLIENT_ID", "test-client");
  vi.stubEnv("SLACK_CLIENT_SECRET", "test-secret");
  const { encryptToken } = await import("../lib/db/tokens");
  const { GET: callback } = await import("../app/api/connections/slack/callback/route");
  const connection = { teamId: "T_TEST", userId: "U_TEST", token: "fake-token" };
  deps.session.mockResolvedValue({ user: { id: "user-a" } });
  deps.exchange.mockResolvedValue(connection);
  const stateCookie = encryptToken(JSON.stringify({ state: "test-state", userId: "user-a" }));
  const result = await callback(
    new NextRequest("http://localhost/api/connections/slack/callback?code=test&state=test-state", {
      headers: { cookie: `slack_oauth_state=${stateCookie}` },
    }),
  );
  expect(result.headers.get("location")).toContain("slack=connected");
  expect(deps.save).toHaveBeenCalledWith("user-a", connection);
  vi.unstubAllEnvs();
});

it("TC-F20 슬랙 앱 설정이 없으면 연결 화면으로 돌아가 실패를 표시한다", async () => {
  vi.stubEnv("SLACK_CLIENT_ID", "");
  vi.stubEnv("SLACK_CLIENT_SECRET", "");
  deps.session.mockResolvedValue({ user: { id: "user-a" } });
  const result = await start(new NextRequest("http://localhost/api/connections/slack/start"));
  expect(result.status).toBe(307);
  expect(result.headers.get("location")).toBe("http://localhost/connections?slack=failed");
  vi.unstubAllEnvs();
});

it("TC-F20 슬랙 동의 화면에서 취소하면 거부로 표시하고 토큰을 교환하지 않는다", async () => {
  vi.stubEnv("TOKEN_ENCRYPTION_KEY", Buffer.alloc(32, 1).toString("base64"));
  vi.stubEnv("SLACK_CLIENT_ID", "test-client");
  vi.stubEnv("SLACK_CLIENT_SECRET", "test-secret");
  const { encryptToken } = await import("../lib/db/tokens");
  const { GET: callback } = await import("../app/api/connections/slack/callback/route");
  deps.session.mockResolvedValue({ user: { id: "user-a" } });
  const stateCookie = encryptToken(JSON.stringify({ state: "test-state", userId: "user-a" }));
  const result = await callback(
    new NextRequest(
      "http://localhost/api/connections/slack/callback?error=access_denied&state=test-state",
      { headers: { cookie: `slack_oauth_state=${stateCookie}` } },
    ),
  );
  expect(result.headers.get("location")).toContain("slack=denied");
  expect(deps.exchange).not.toHaveBeenCalled();
  vi.unstubAllEnvs();
});

it("TC-F21 슬랙 불러오기 실패는 권한 부족이면 재연결, 네트워크 오류면 다시 시도로 알려 준다", async () => {
  const { SlackApiError } = await import("../lib/connections/slack/api");
  deps.session.mockResolvedValue({ user: { id: "user-a" } });
  deps.load.mockResolvedValue({ teamId: "T_TEST", userId: "U_TEST", token: "fake-token" });
  const load = () =>
    messages(
      new NextRequest("http://localhost/api/connections/slack/messages", { method: "POST" }),
    );

  deps.loadMessages.mockRejectedValueOnce(new SlackApiError("missing_scope"));
  const denied = await load();
  expect(denied.status).toBe(502);
  expect(await denied.json()).toMatchObject({ code: "missing_scope", reason: "reconnect" });

  deps.loadMessages.mockRejectedValueOnce(new TypeError("fetch failed"));
  const offline = await load();
  expect(offline.status).toBe(502);
  expect(await offline.json()).toMatchObject({ code: "unknown", reason: "retry" });
});

it("TC-S79 슬랙이 토큰이 죽었다고 답하면 그 연결을 지우고, 권한 부족·네트워크 오류면 남긴다", async () => {
  const { SlackApiError } = await import("../lib/connections/slack/api");
  const connection = { teamId: "T_TEST", userId: "U_TEST", token: "fake-token" };
  deps.session.mockResolvedValue({ user: { id: "user-a" } });
  deps.load.mockResolvedValue(connection);
  const load = () =>
    messages(
      new NextRequest("http://localhost/api/connections/slack/messages", { method: "POST" }),
    );

  for (const code of ["token_revoked", "invalid_auth", "account_inactive", "token_expired"]) {
    deps.remove.mockReset();
    deps.loadMessages.mockRejectedValueOnce(new SlackApiError(code));
    const revoked = await load();
    expect(revoked.status).toBe(502);
    expect(await revoked.json()).toMatchObject({ code, reason: "reconnect" });
    expect(deps.remove).toHaveBeenCalledWith("user-a", connection);
  }

  // 삭제가 실패해도 화면에는 재연결 안내를 그대로 돌려준다.
  deps.remove.mockReset();
  deps.remove.mockRejectedValueOnce(new Error("db down"));
  deps.loadMessages.mockRejectedValueOnce(new SlackApiError("token_revoked"));
  const failedDelete = await load();
  expect(failedDelete.status).toBe(502);
  expect(await failedDelete.json()).toMatchObject({ reason: "reconnect" });

  deps.remove.mockReset();
  deps.loadMessages.mockRejectedValueOnce(new SlackApiError("missing_scope"));
  await load();
  deps.loadMessages.mockRejectedValueOnce(new TypeError("fetch failed"));
  await load();
  expect(deps.remove).not.toHaveBeenCalled();
});
