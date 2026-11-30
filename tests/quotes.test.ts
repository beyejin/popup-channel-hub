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

  // 공개 예시의 머리글 형식만 참고하고 날짜, 이름, 제목, 본문은 합성했다.
  const outlookQuote = [
    "________________________________",
    "",
    "From: 테스트 발신자",
    "Sent: Monday, November 30, 2026 9:00 AM",
    "To: 테스트 수신자",
    "Cc: 테스트 참조인",
    "Subject: 전시 일정",
    "",
    "설치는 오후에 시작합니다.",
  ].join("\n");

  const naverQuote = [
    "-----Original Message-----",
    "보낸사람: 테스트 발신자",
    "받는사람: 테스트 수신자",
    "참조: 테스트 참조인",
    "날짜:2026.11.30 오전 9:00:00 (GMT+09:00)",
    "제목: 전시 일정",
    "",
    "설치는 오후에 시작합니다.",
  ].join("\n");

  it("Outlook 답장에서는 구분선 뒤에 빈 줄이 있어도 구분선부터 접는다", () => {
    const body = "안내 감사합니다.\n오후에 뵙겠습니다.";
    const text = `${body}\n\n${outlookQuote}`;

    expect(splitQuotedText(text, { subject: "RE: 전시 일정" })).toEqual({
      body,
      quoted: outlookQuote,
    });
  });

  it("네이버 메일 앱의 한국어 머리 블록은 날짜 뒤 공백이 없어도 접는다", () => {
    const body = "안내 감사합니다.\r\n오후에 뵙겠습니다.";
    const quoted = naverQuote.replaceAll("\n", "\r\n");
    const text = `${body}\r\n\r\n${quoted}`;

    expect(splitQuotedText(text, { subject: "RE: 전시 일정" })).toEqual({
      body,
      quoted,
    });
  });

  it("Outlook 전달 메일의 머리글과 그 안의 Gmail 답장 이력을 그대로 둔다", () => {
    const text = `참고 부탁드립니다.\n\n${outlookQuote}\n\nOn Mon, Nov 30, 2026, Test Sender wrote:\n> 오전은 어렵습니다.`;

    expect(splitQuotedText(text, { subject: "FW: RE: 전시 일정" })).toEqual({ body: text });
  });

  it("네이버 전달 메일 끝에 > 인용이 포함되어도 전달 본문 전체를 그대로 둔다", () => {
    const text = `참고 부탁드립니다.\n\n${naverQuote}\n\n> 오전은 어렵습니다.`;

    expect(splitQuotedText(text, { subject: "Fwd: 전시 일정" })).toEqual({ body: text });
  });

  it("네이버 답장의 이전 메일에 Gmail 전달 이력이 있어도 바깥 답장 경계에서 접는다", () => {
    const body = "안내 감사합니다.";
    const quoted = `${naverQuote}\n\n---------- Forwarded message ---------\nFrom: 테스트 발신자\n오전은 어렵습니다.`;

    expect(splitQuotedText(`${body}\n\n${quoted}`, { subject: "RE: Fwd: 전시 일정" })).toEqual({
      body,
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

  // TC-S28 Outlook·네이버 전달 경계 대조. 형식만 참고하고 모든 값은 합성했다.
  it("Outlook 영어 머리 블록에 Importance 줄이 이어져도 구분선부터 접는다", () => {
    const quoted = [
      "________________________________",
      "From: Test Sender",
      "Sent: Monday, November 30, 2026 9:00 AM",
      "To: Test Receiver",
      "Subject: 전시 일정",
      "Importance: High",
      "",
      "설치는 오후에 시작합니다.",
    ].join("\n");

    expect(splitQuotedText(`확인했습니다.\n\n${quoted}`, { subject: "RE: 전시 일정" })).toEqual({
      body: "확인했습니다.",
      quoted,
    });
  });

  it("Outlook 한국어 머리 블록이 CRLF이고 필드 순서가 달라도 구분선부터 접는다", () => {
    const quoted = [
      "________________________________",
      "보낸 사람: 테스트 발신자",
      "받는 사람: 테스트 수신자",
      "참조: 테스트 참조인",
      "보낸 날짜: 2026년 11월 30일 월요일 오전 9:00",
      "제목: 전시 일정",
      "",
      "설치는 오후에 시작합니다.",
    ].join("\r\n");

    expect(splitQuotedText(`확인했습니다.\r\n\r\n${quoted}`)).toEqual({
      body: "확인했습니다.",
      quoted,
    });
  });

  it("네이버 머리 블록의 구분선 공백과 콜론 앞 공백, 날짜 앞 NBSP도 접는다", () => {
    const quoted = [
      "------- Original Message -------",
      "보낸사람 : 테스트 발신자",
      "받는사람 : 테스트 수신자",
      "날짜:\u00a02026.11.30 오전 9:00:00 (GMT+09:00)",
      "제목 : 전시 일정",
      "",
      "설치는 오후에 시작합니다.",
    ].join("\n");

    expect(splitQuotedText(`확인했습니다.\n\n${quoted}`, { subject: "RE: 전시 일정" })).toEqual({
      body: "확인했습니다.",
      quoted,
    });
  });

  it("네이버 전달 메일은 제목이 Fw:·전달:이어도 머리 블록 전체를 펼친다", () => {
    const text = `참고 부탁드립니다.\n\n${naverQuote}`;

    for (const subject of [
      "Fw: 전시 일정",
      "전달: 전시 일정",
      "[FWD] 전시 일정",
      " FW: 전시 일정",
    ]) {
      expect(splitQuotedText(text, { subject })).toEqual({ body: text });
    }
  });

  it("Outlook 전달 메일에 답장하면(RE: FW:) 새 본문만 펼치고 전달 머리글부터 접는다", () => {
    const body = "확인했습니다.";

    expect(splitQuotedText(`${body}\n\n${outlookQuote}`, { subject: "RE: FW: 전시 일정" })).toEqual(
      {
        body,
        quoted: outlookQuote,
      },
    );
  });

  it("줄바꿈으로 wrote:만 다음 줄에 남은 Gmail 머리줄도 On 줄부터 접는다", () => {
    const quoted =
      "On Mon, Nov 30, 2026 at 9:00 AM Test Sender <sender@example.com>\nwrote:\n> 오전은 어렵습니다.";

    expect(splitQuotedText(`확인했습니다.\n\n${quoted}`)).toEqual({
      body: "확인했습니다.",
      quoted,
    });
  });
});
