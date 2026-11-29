import { describe, expect, it } from "vitest";
import { parseKakaoExport } from "../lib/parsers/kakao";
import { parseSlackExport } from "../lib/parsers/slack";

describe("대화 파일 파서", () => {
  it("TC-S03 슬랙 메시지 원문을 읽고 채널 입장 이벤트와 잘못된 항목을 제외한다", () => {
    const result = parseSlackExport(
      [
        { user: "U1", text: "안녕하세요", ts: "1795838400.000001" },
        { user: "U2", text: "joined", subtype: "channel_join", ts: "1795838300.000001" },
        null,
        { user: "U3", text: "잘못된 시각", ts: "invalid" },
      ],
      "room",
    );
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({ senderId: "U1", text: "안녕하세요", conversationId: "room" });
    expect(() => parseSlackExport({}, "room")).toThrow(TypeError);
  });

  it("TC-S20 카카오톡 내보내기의 여러 줄 메시지와 시간을 보존한다", () => {
    const result = parseKakaoExport(
      "--------------- 2026년 11월 28일 토요일 ---------------\n[상대] [오후 1:05] 첫 줄\n두 번째 줄",
      "room",
    );
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({
      senderName: "상대",
      text: "첫 줄\n두 번째 줄",
      sentAt: "2026-11-28T13:05:00+09:00",
    });
  });
});
