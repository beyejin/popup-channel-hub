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

  // Outlook·네이버 메일 형식은 알려진 형식 기준이며 실제 메일 대조 전이다.
  it("Outlook 영어 머리 블록(밑줄 구분선 + From/Sent/To/Subject) 이후를 떼어 낸다", () => {
    const quoted = [
      "________________________________",
      "From: Gana Studio <pm-a@example.com>",
      "Sent: Tuesday, November 25, 2026 10:30 AM",
      "To: me@example.com",
      "Subject: 가벽 견적",
      "",
      "견적은 120만 원입니다.",
    ].join("\n");

    expect(splitQuotedText(`3개로 진행할게요.\n\n${quoted}`)).toEqual({
      body: "3개로 진행할게요.",
      quoted,
    });
  });

  it("Outlook 한국어 머리 블록은 구분선이 없어도 떼어 낸다", () => {
    const quoted = [
      "보낸 사람: 가나 스튜디오 <pm-a@example.com>",
      "보낸 날짜: 2026년 11월 25일 화요일 오전 10:30",
      "받는 사람: me@example.com",
      "제목: 가벽 견적",
      "",
      "견적은 120만 원입니다.",
    ].join("\n");

    expect(splitQuotedText(`확인했습니다.\n\n${quoted}`)).toEqual({
      body: "확인했습니다.",
      quoted,
    });
  });

  it("네이버 메일의 Original Message 머리 블록 이후를 떼어 낸다", () => {
    const quoted = [
      "-----Original Message-----",
      'From: "작가 B"<artist-b@example.com>',
      "To: me@example.com",
      "Cc: ",
      "Sent: 2026-11-25 (수) 10:30:00 (GMT+09:00)",
      "Subject: 작품 반입 일정",
      "",
      "금요일 오전에 반입할게요.",
    ].join("\n");

    expect(splitQuotedText(`네, 금요일 좋습니다.\n\n${quoted}`)).toEqual({
      body: "네, 금요일 좋습니다.",
      quoted,
    });
  });

  it("제목이 전달(FW:, Fwd:, 전달:)이면 Outlook·네이버 머리 블록도 접지 않는다", () => {
    const text =
      "참고하세요.\n\n-----Original Message-----\nFrom: 작가 B\nSent: 어제\nSubject: 일정";

    for (const subject of ["FW: 일정", "Fwd: 일정", "[전달] 일정", "전달: 일정"]) {
      expect(splitQuotedText(text, { subject })).toEqual({ body: text });
    }
    expect(splitQuotedText(text, { subject: "RE: 일정" }).quoted).toBeDefined();
  });

  it("본문 중간에 From:으로 시작하는 줄 하나만 있으면 머리 블록으로 보지 않는다", () => {
    const text = "주소는 아래와 같습니다.\nFrom: 성수역 3번 출구\n도보 5분입니다.";

    expect(splitQuotedText(text)).toEqual({ body: text });
  });
});
