// 새 MVP 화면용 가짜 데이터. 실명·실제 연락처를 넣지 않고 메일 주소는 example.com을 쓴다.
import type { MessageStore } from "../messages";

export const sampleMessageStore: MessageStore = {
  identities: [
    { id: "i-me-gmail", channel: "gmail", externalId: "me@example.com", displayName: "나" },
    { id: "i-me-slack", channel: "slack", externalId: "U_ME", displayName: "나" },
    {
      id: "i-a-gmail",
      channel: "gmail",
      externalId: "pm-a@example.com",
      displayName: "가나 스튜디오",
    },
    { id: "i-a-slack", channel: "slack", externalId: "U_A", displayName: "가나 PM" },
    {
      id: "i-b-gmail",
      channel: "gmail",
      externalId: "artist-b@example.com",
      displayName: "작가 B",
    },
    { id: "i-c-gmail", channel: "gmail", externalId: "cc-c@example.com", displayName: "시공팀 C" },
    { id: "i-d-slack", channel: "slack", externalId: "U_D", displayName: "디자이너 D" },
  ],
  conversations: [
    { id: "t-quote", channel: "gmail", externalId: "thread-quote", kind: "email_thread" },
    { id: "t-artwork", channel: "gmail", externalId: "thread-artwork", kind: "email_thread" },
    { id: "dm-a", channel: "slack", externalId: "D_A", kind: "direct" },
    {
      id: "ch-popup",
      channel: "slack",
      externalId: "C_POPUP",
      kind: "channel",
      title: "#팝업-설치",
    },
  ],
  messages: [
    {
      id: "m-quote-1",
      channel: "gmail",
      externalId: "gmail-1",
      conversationId: "t-quote",
      direction: "received",
      participants: [
        { identityId: "i-a-gmail", role: "sender" },
        { identityId: "i-me-gmail", role: "to" },
        { identityId: "i-c-gmail", role: "cc" },
      ],
      subject: "가벽 견적 문의",
      bodyText:
        "가벽 3개 기준 견적은 120만 원입니다.\n단가 조정이 필요하면 이번 주 안에 알려 주세요.",
      attachments: [{ name: "가벽_견적서.pdf" }],
      sentAt: "2026-11-25T01:30:00Z",
    },
    {
      id: "m-quote-2",
      channel: "gmail",
      externalId: "gmail-2",
      conversationId: "t-quote",
      direction: "sent",
      participants: [
        { identityId: "i-me-gmail", role: "sender" },
        { identityId: "i-a-gmail", role: "to" },
        { identityId: "i-b-gmail", role: "to" },
      ],
      subject: "Re: 가벽 견적 문의",
      bodyText:
        "가벽 3개로 진행하겠습니다. 작가님도 설치 일정 확인 부탁드립니다.\n\n2026년 11월 25일 (수) 오전 10:30, 가나 스튜디오 <pm-a@example.com>님이 작성:\n> 가벽 3개 기준 견적은 120만 원입니다.\n> 단가 조정이 필요하면 이번 주 안에 알려 주세요.",
      sentAt: "2026-11-26T05:00:00Z",
    },
    {
      id: "m-artwork-1",
      channel: "gmail",
      externalId: "gmail-3",
      conversationId: "t-artwork",
      direction: "received",
      participants: [
        { identityId: "i-b-gmail", role: "sender" },
        { identityId: "i-me-gmail", role: "to" },
      ],
      subject: "작품 반입 일정",
      bodyText: "작품은 12월 3일 오전에 반입할게요. POPUP 오픈 전날입니다.",
      sentAt: "2026-11-28T08:10:00Z",
    },
    {
      id: "m-dm-1",
      channel: "slack",
      externalId: "1764470000.000100",
      conversationId: "dm-a",
      direction: "received",
      participants: [
        { identityId: "i-a-slack", role: "sender" },
        { identityId: "i-me-slack", role: "to" },
      ],
      bodyText: "가벽 색상은 화이트로 확정할까요?",
      sentAt: "2026-11-29T02:00:00Z",
    },
    {
      id: "m-dm-2",
      channel: "slack",
      externalId: "1764471000.000200",
      conversationId: "dm-a",
      direction: "sent",
      participants: [
        { identityId: "i-me-slack", role: "sender" },
        { identityId: "i-a-slack", role: "to" },
      ],
      bodyText: "네, 화이트로 확정해 주세요.",
      sentAt: "2026-11-29T02:20:00Z",
    },
    {
      id: "m-ch-1",
      channel: "slack",
      externalId: "1764500000.000300",
      conversationId: "ch-popup",
      direction: "received",
      participants: [{ identityId: "i-d-slack", role: "sender" }],
      bodyText: "가벽 도면 최종본 공유합니다. popup 입구 쪽 치수 확인 부탁드려요.",
      attachments: [{ name: "가벽_도면_최종.png" }, { name: "입구_치수.JPG" }],
      sentAt: "2026-11-30T01:00:00Z",
    },
  ],
};
