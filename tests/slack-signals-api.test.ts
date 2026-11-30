import { createHmac } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

process.env.SLACK_SIGNING_SECRET = "test-signing-secret";

const deps = vi.hoisted(() => ({
  session: vi.fn(),
  connection: vi.fn(),
  users: vi.fn(),
  save: vi.fn(),
  read: vi.fn(),
  loadMessages: vi.fn(),
}));
vi.mock("@/lib/auth", () => ({ auth: { api: { getSession: deps.session } } }));
vi.mock("@/lib/db/slack", () => ({ getSlackForUser: deps.connection }));
vi.mock("@/lib/db/slack-signals", () => ({
  usersForSlack: deps.users,
  saveSlackSignals: deps.save,
  readSlackSignals: deps.read,
}));
vi.mock("@/lib/connections/slack", async () => {
  const actual = await import("../lib/connections/slack");
  return {
    ...actual,
    createSlackApi: () => vi.fn(),
    loadSlackMessages: deps.loadMessages,
  };
});

import { POST as events } from "../app/api/connections/slack/events/route";
import { GET as signals } from "../app/api/connections/slack/signals/route";
import { POST as messages } from "../app/api/connections/slack/messages/route";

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

const messageEvent = {
  type: "event_callback",
  team_id: "T123",
  authorizations: [{ team_id: "T123", user_id: "U1", is_bot: false }],
  event: { type: "message", channel: "C99", user: "U2", text: "비밀 본문", ts: "1700000000.0001" },
};

beforeEach(() => {
  Object.values(deps).forEach((fn) => fn.mockReset());
  deps.users.mockResolvedValue(["user-1"]);
  deps.save.mockResolvedValue(undefined);
});

describe("TC-S67 슬랙 이벤트 수신", () => {
  it("서명이 맞는 메시지 이벤트를 본문 없는 신호로 저장한다", async () => {
    const response = await events(signed(messageEvent));
    expect(response.status).toBe(200);
    expect(deps.users).toHaveBeenCalledWith("T123", ["U1"]);
    expect(deps.save).toHaveBeenCalledWith(["user-1"], "C99", undefined);
    expect(JSON.stringify(deps.save.mock.calls)).not.toContain("비밀 본문");
  });

  it("신호를 저장하지 못해도 슬랙에는 200으로 답한다", async () => {
    deps.save.mockRejectedValue(new Error("db down"));
    expect((await events(signed(messageEvent))).status).toBe(200);
  });

  it("메시지가 아닌 이벤트와 url_verification은 신호를 만들지 않는다", async () => {
    expect(
      (await events(signed({ ...messageEvent, event: { type: "reaction_added" } }))).status,
    ).toBe(200);
    const challenge = await events(signed({ type: "url_verification", challenge: "abc" }));
    expect(await challenge.json()).toEqual({ challenge: "abc" });
    expect(deps.save).not.toHaveBeenCalled();
  });
});

describe("TC-F09 위조된 슬랙 메시지 이벤트", () => {
  it("서명이 틀리면 거절하고 신호를 만들지 않는다", async () => {
    const response = await events(signed(messageEvent, "wrong-secret"));
    expect(response.status).toBe(401);
    expect(deps.users).not.toHaveBeenCalled();
    expect(deps.save).not.toHaveBeenCalled();
  });
});

describe("TC-S68 신호 조회 API", () => {
  const request = (query = "") =>
    new NextRequest(`http://localhost/api/connections/slack/signals${query}`);

  it("로그인하지 않으면 401, 슬랙이 연결되지 않았으면 404다", async () => {
    deps.session.mockResolvedValue(null);
    expect((await signals(request())).status).toBe(401);
    deps.session.mockResolvedValue({ user: { id: "user-1" } });
    deps.connection.mockResolvedValue(undefined);
    expect((await signals(request())).status).toBe(404);
    expect(deps.read).not.toHaveBeenCalled();
  });

  it("로그인한 사용자의 신호만 읽고 after를 숫자로만 받는다", async () => {
    deps.session.mockResolvedValue({ user: { id: "user-1" } });
    deps.connection.mockResolvedValue({ teamId: "T123", userId: "U1", token: "x" });
    deps.read.mockResolvedValue({ last: 9, targets: [{ channel: "C99" }] });
    const response = await signals(request("?after=8"));
    expect(await response.json()).toEqual({ last: 9, targets: [{ channel: "C99" }] });
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(deps.read).toHaveBeenLastCalledWith("user-1", 8);
    await signals(request("?after=abc"));
    expect(deps.read).toHaveBeenLastCalledWith("user-1", undefined);
    await signals(request());
    expect(deps.read).toHaveBeenLastCalledWith("user-1", undefined);
  });
});

describe("TC-S69 대화 지정 불러오기 요청", () => {
  const post = (body: unknown) =>
    new NextRequest("http://localhost/api/connections/slack/messages", {
      method: "POST",
      body: JSON.stringify(body),
    });
  const emptyResult = {
    batch: { identities: [], conversations: [], messages: [] },
    progress: { doneConversations: 0, totalConversations: 0 },
  };

  beforeEach(() => {
    deps.session.mockResolvedValue({ user: { id: "user-1" } });
    deps.connection.mockResolvedValue({ teamId: "T123", userId: "U1", token: "x" });
    deps.loadMessages.mockResolvedValue(emptyResult);
  });

  it("올바른 대화 목록은 불러오기에 넘긴다", async () => {
    const refresh = [{ channel: "C99" }, { channel: "C98", threadTs: "1700000000.0001" }];
    expect((await messages(post({ refresh }))).status).toBe(200);
    expect(deps.loadMessages.mock.calls[0]?.[0]).toMatchObject({ refresh });
  });

  it("잘못된 대화 ID·시각·너무 많은 목록은 400으로 거절한다", async () => {
    for (const refresh of [
      [{ channel: "../x" }],
      [{ channel: "C99", threadTs: "abc" }],
      [],
      Array.from({ length: 11 }, () => ({ channel: "C99" })),
      "C99",
    ]) {
      expect((await messages(post({ refresh }))).status).toBe(400);
    }
    expect(deps.loadMessages).not.toHaveBeenCalled();
  });

  it("refresh가 없으면 기존처럼 전체를 불러온다", async () => {
    await messages(post({}));
    expect(deps.loadMessages.mock.calls[0]?.[0]).not.toHaveProperty("refresh", expect.anything());
  });
});
