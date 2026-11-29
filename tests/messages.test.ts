import { describe, expect, it } from "vitest";
import { addMessages, mergeImport } from "../lib/messages";
import type { Conversation, Identity } from "../lib/messages";
import { email, store } from "./fixtures/mvp";

describe("메시지 저장", () => {
  it("TC-S02 같은 원본 메일 ID를 다시 가져와도 한 번만 저장한다", () => {
    const first = email({
      id: "m1",
      externalId: "gmail-1",
      conversationId: "t1",
      sentAt: "2026-11-01T00:00:00Z",
    });
    const again = { ...first, id: "m1-again", bodyText: "다시 가져온 본문" };

    const result = addMessages(store([first]), [again]);

    expect(result.messages).toHaveLength(1);
    expect(result.messages[0]?.bodyText).toBe("다시 가져온 본문");
  });

  it("원본 ID가 같아도 다른 채널이나 다른 대화방의 메시지는 따로 저장한다", () => {
    const gmail = email({
      id: "m1",
      externalId: "1",
      conversationId: "t1",
      sentAt: "2026-11-01T00:00:00Z",
    });
    const otherRoom = { ...gmail, id: "m2", conversationId: "t2" };
    const otherChannel = { ...gmail, id: "m3", channel: "slack" as const };

    const result = addMessages(store([]), [gmail, otherRoom, otherChannel]);

    expect(result.messages).toHaveLength(3);
  });
});

describe("가져온 결과 합치기", () => {
  it("TC-S34 다시 가져오면서 새 내부 ID가 붙어도 신원·대화방·메시지를 하나로 합친다", () => {
    const identity = (id: string): Identity => ({
      id,
      channel: "slack",
      connectionId: "ws-1",
      externalId: "U_A",
      displayName: "상대 A",
    });
    const room = (id: string): Conversation => ({
      id,
      channel: "slack",
      connectionId: "ws-1",
      externalId: "D_A",
      kind: "direct",
      memberIdentityIds: [id === "dm-1" ? "i-1" : "i-2"],
    });
    const message = (id: string, conversationId: string, identityId: string) => ({
      id,
      channel: "slack" as const,
      externalId: "1700000000.000100",
      conversationId,
      direction: "received" as const,
      participants: [{ identityId, role: "sender" as const }],
      sentAt: "2026-11-01T00:00:00Z",
    });
    const empty = { identities: [], conversations: [], messages: [] };

    const first = mergeImport(empty, {
      identities: [identity("i-1")],
      conversations: [room("dm-1")],
      messages: [message("m-1", "dm-1", "i-1")],
    });
    const again = mergeImport(first, {
      identities: [identity("i-2")],
      conversations: [room("dm-2")],
      messages: [message("m-2", "dm-2", "i-2")],
    });

    expect(again.identities.map((item) => item.id)).toEqual(["i-1"]);
    expect(again.conversations.map((item) => item.id)).toEqual(["dm-1"]);
    expect(again.conversations[0]?.memberIdentityIds).toEqual(["i-1"]);
    expect(again.messages).toHaveLength(1);
    expect(again.messages[0]).toMatchObject({
      id: "m-1",
      conversationId: "dm-1",
      participants: [{ identityId: "i-1", role: "sender" }],
    });
  });

  it("외부 ID가 같아도 연결(워크스페이스)이 다르면 다른 신원이다", () => {
    const base = { channel: "slack" as const, externalId: "U_A", displayName: "상대 A" };

    const result = mergeImport(
      { identities: [], conversations: [], messages: [] },
      {
        identities: [
          { ...base, id: "i-1", connectionId: "ws-1" },
          { ...base, id: "i-2", connectionId: "ws-2" },
        ],
        conversations: [],
        messages: [],
      },
    );

    expect(result.identities).toHaveLength(2);
  });
});
