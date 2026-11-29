import { describe, expect, it } from "vitest";
import { addMessages } from "../lib/messages";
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
