import { createHmac } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

process.env.SLACK_SIGNING_SECRET = "test-signing-secret";
process.env.CRON_SECRET = "test-cron-secret";

const deps = vi.hoisted(() => ({
  revoke: vi.fn(),
  users: vi.fn(),
  save: vi.fn(),
  expired: vi.fn(),
}));
vi.mock("@/lib/db/slack", () => ({ deleteSlackByRevocation: deps.revoke }));
vi.mock("@/lib/db/slack-signals", () => ({
  usersForSlack: deps.users,
  saveSlackSignals: deps.save,
  deleteExpiredSlackSignals: deps.expired,
}));

vi.mock("@/lib/connections/slack", async () => import("../lib/connections/slack"));
vi.mock("@/lib/auth/cron", async () => import("../lib/auth/cron"));

import { revocationFromEvent } from "../lib/connections/slack";
import { POST as events } from "../app/api/connections/slack/events/route";
import { GET as cron } from "../app/api/cron/slack-signals/route";

function signed(body: unknown, secret = "test-signing-secret") {
  const text = JSON.stringify(body);
  const timestamp = String(Math.floor(Date.now() / 1000));
  const signature = `v0=${createHmac("sha256", secret).update(`v0:${timestamp}:${text}`).digest("hex")}`;
  return new NextRequest("http://localhost/api/connections/slack/events", {
    method: "POST",
    headers: { "x-slack-request-timestamp": timestamp, "x-slack-signature": signature },
    body: text,
  });
}

const tokensRevoked = {
  type: "event_callback",
  team_id: "T123",
  event: { type: "tokens_revoked", tokens: { oauth: ["U1", "U2"], bot: ["UB"] } },
};
const appUninstalled = {
  type: "event_callback",
  team_id: "T123",
  event: { type: "app_uninstalled" },
};

beforeEach(() => {
  Object.values(deps).forEach((fn) => fn.mockReset());
  deps.revoke.mockResolvedValue({ connections: 1, signals: 3 });
  deps.expired.mockResolvedValue(4);
  vi.spyOn(console, "info").mockImplementation(() => undefined);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

describe("TC-S75 슬랙 철회 이벤트 해석", () => {
  it("tokens_revoked는 사용자 토큰(oauth)이 철회된 사용자만 대상으로 삼는다", () => {
    expect(revocationFromEvent(tokensRevoked)).toEqual({
      kind: "tokens_revoked",
      teamId: "T123",
      slackUserIds: ["U1", "U2"],
    });
  });

  it("app_uninstalled는 워크스페이스 전체를 대상으로 삼는다", () => {
    expect(revocationFromEvent(appUninstalled)).toEqual({
      kind: "app_uninstalled",
      teamId: "T123",
    });
  });

  it("봇 토큰만 철회됐거나 형식이 틀리면 대상이 없다", () => {
    const botOnly = {
      ...tokensRevoked,
      event: { type: "tokens_revoked", tokens: { bot: ["UB"] } },
    };
    expect(revocationFromEvent(botOnly)).toBeUndefined();
    expect(revocationFromEvent({ ...appUninstalled, team_id: "../x" })).toBeUndefined();
    expect(revocationFromEvent({ ...appUninstalled, type: "url_verification" })).toBeUndefined();
    expect(revocationFromEvent({ ...tokensRevoked, event: { type: "message" } })).toBeUndefined();
    expect(revocationFromEvent(null)).toBeUndefined();
  });
});

describe("TC-S75 슬랙 외부 토큰 철회·앱 삭제 이벤트", () => {
  it("서명이 틀리면 거절하고 아무것도 지우지 않는다", async () => {
    const response = await events(signed(tokensRevoked, "wrong-secret"));
    expect(response.status).toBe(401);
    expect(deps.revoke).not.toHaveBeenCalled();
  });

  it("tokens_revoked는 해당 워크스페이스·사용자의 연결과 신호만 지우고 200으로 답한다", async () => {
    const response = await events(signed(tokensRevoked));
    expect(response.status).toBe(200);
    expect(deps.revoke).toHaveBeenCalledWith("T123", ["U1", "U2"]);
    expect(deps.save).not.toHaveBeenCalled();
  });

  it("app_uninstalled는 워크스페이스의 모든 연결을 지운다", async () => {
    expect((await events(signed(appUninstalled))).status).toBe(200);
    expect(deps.revoke).toHaveBeenCalledWith("T123", undefined);
  });

  it("건수만 로그에 남기고 ID는 남기지 않는다", async () => {
    await events(signed(tokensRevoked));
    const logs = JSON.stringify(vi.mocked(console.info).mock.calls);
    expect(logs).toContain("1");
    expect(logs).toContain("3");
    for (const secret of ["T123", "U1", "U2"]) expect(logs).not.toContain(secret);
  });

  it("삭제에 실패하면 슬랙이 다시 보내도록 500으로 답한다", async () => {
    deps.revoke.mockRejectedValue(new Error("db down"));
    expect((await events(signed(tokensRevoked))).status).toBe(500);
  });
});

describe("TC-S76 슬랙 신호 만료 행 주기 삭제", () => {
  const request = (authorization?: string) =>
    new Request("http://localhost/api/cron/slack-signals", {
      headers: authorization ? { authorization } : {},
    });

  it("CRON_SECRET이 없거나 틀리면 401이고 지우지 않는다", async () => {
    expect((await cron(request())).status).toBe(401);
    expect((await cron(request("Bearer wrong"))).status).toBe(401);
    expect(deps.expired).not.toHaveBeenCalled();
  });

  it("올바른 비밀값이면 만료 행을 지우고 건수를 돌려준다", async () => {
    const response = await cron(request("Bearer test-cron-secret"));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ deleted: 4 });
  });
});
