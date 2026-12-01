import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { convertKakaoExport } from "../lib/connections/kakao/export";
import { mergeImport, type MessageStore } from "../lib/messages";

const EMPTY: MessageStore = { identities: [], conversations: [], messages: [] };
// 합성 데이터. 실제 대화가 아니다.
const raw = readFileSync("lib/parsers/__fixtures__/kakao.txt", "utf8");

describe("TC-S87 KakaoTalk 내보내기 파일 가져오기", () => {
  it("TC-S87 내 이름의 발신자는 보낸 메시지, 나머지는 받은 메시지가 된다", () => {
    const { batch } = convertKakaoExport(raw, "상대", "나");
    expect(batch.messages.map((message) => message.direction)).toEqual(["sent", "received"]);
    expect(batch.messages[1]?.bodyText).toBe("첫 줄\n두 번째 줄");
    expect(batch.conversations[0]?.title).toBe("상대");
  });

  it("TC-S87 내 이름을 다르게 주면 방향이 바뀐다", () => {
    const { batch } = convertKakaoExport(raw, "상대", "상대");
    expect(batch.messages.map((message) => message.direction)).toEqual(["received", "sent"]);
  });

  it("TC-S87 같은 파일을 다시 가져와도 메시지가 겹치지 않는다", () => {
    const once = mergeImport(EMPTY, convertKakaoExport(raw, "상대", "나").batch);
    const twice = mergeImport(once, convertKakaoExport(raw, "상대", "나").batch);
    expect(twice.messages).toHaveLength(once.messages.length);
  });

  it("TC-S87 메시지가 없는 파일은 빈 묶음이다", () => {
    expect(convertKakaoExport("대화 없음", "상대", "나").batch.messages).toEqual([]);
  });
});
