import { describe, expect, it } from "vitest";
import { splitQuotedText } from "../lib/quotes";

describe("TC-S28 답장 메일의 인용문 접기", () => {
  it("본문 끝의 > 인용 블록을 떼어 낸다", () => {
    const text =
      "네, 3개로 진행하겠습니다.\n\n> 가벽 3개 기준 견적은 120만 원입니다.\n> 알려 주세요.\n";

    expect(splitQuotedText(text)).toEqual({
      body: "네, 3개로 진행하겠습니다.",
      quoted: "> 가벽 3개 기준 견적은 120만 원입니다.\n> 알려 주세요.",
    });
  });

  it("Gmail 한국어 인용 머리줄 이후를 모두 떼어 낸다", () => {
    const header = "2026년 11월 25일 (수) 오전 10:30, 가나 스튜디오 <pm-a@example.com>님이 작성:";
    const text = `확인했습니다.\n\n${header}\n\n> 견적은 120만 원입니다.`;

    expect(splitQuotedText(text)).toEqual({
      body: "확인했습니다.",
      quoted: `${header}\n\n> 견적은 120만 원입니다.`,
    });
  });

  it("Gmail 영어 인용 머리줄 이후를 모두 떼어 낸다", () => {
    const header = "On Tue, Nov 25, 2026 at 10:30 AM Gana Studio <pm-a@example.com> wrote:";
    const text = `Thanks.\n\n${header}\n> quote`;

    expect(splitQuotedText(text)).toEqual({ body: "Thanks.", quoted: `${header}\n> quote` });
  });

  it("인용이 없으면 원문 그대로 돌려주고 끝 공백만 지운다", () => {
    expect(splitQuotedText("설치는 금요일입니다.\n\n")).toEqual({ body: "설치는 금요일입니다." });
  });

  it("본문 중간의 > 줄은 인용으로 보지 않는다", () => {
    const text = "순서는 다음과 같습니다.\n> 반입 → 설치\n그다음 점검합니다.";

    expect(splitQuotedText(text)).toEqual({ body: text });
  });

  it("전달 메일은 접지 않는다", () => {
    const text = "참고하세요.\n\n---------- Forwarded message ---------\nFrom: 작가 B\n> 원문";

    expect(splitQuotedText(text)).toEqual({ body: text });
  });

  it("본문 없이 인용만 있으면 접지 않는다", () => {
    expect(splitQuotedText("> 인용만 있음")).toEqual({ body: "> 인용만 있음" });
  });
});
