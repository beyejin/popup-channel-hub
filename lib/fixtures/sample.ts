// 가짜 샘플 데이터입니다. 실명·연락처를 넣지 않습니다.
// 2·3·4번은 1번이 끝나기 전에도 이 데이터로 개발합니다.
import type { ContactSummary, ContactThread, DashboardConfig, Me } from "../types";

/** 5번 온보딩이 끝나기 전까지 4번 화면이 쓰는 대시보드 구성 */
export const sampleDashboardConfig: DashboardConfig = {
  blocks: ["openQuestions", "myPromises", "decided", "deadlines"],
};

export const sampleMe: Me = {
  aliases: [
    { channel: "kakao", senderName: "나" },
    { channel: "slack", senderName: "나", senderId: "U000ME" },
  ],
};

export const sampleThreads: ContactThread[] = [
  {
    contact: {
      id: "c-agency",
      displayName: "가나다 대행사 PM",
      aliases: [
        { channel: "kakao", senderName: "가나다 PM" },
        { channel: "slack", senderName: "ganada-pm", senderId: "U000PM" },
      ],
    },
    messages: [
      {
        id: "kakao:popup-room:1",
        channel: "kakao",
        conversationId: "popup-room",
        senderName: "가나다 PM",
        text: "가벽 3개로 확정할게요. 견적은 120만 원입니다.",
        sentAt: "2026-11-20T10:00:00+09:00",
      },
      {
        id: "kakao:popup-room:2",
        channel: "kakao",
        conversationId: "popup-room",
        senderName: "나",
        text: "좋아요. 금요일까지 시안 최종본 보내드릴게요.",
        sentAt: "2026-11-20T10:05:00+09:00",
      },
      {
        id: "slack:C000POP:1700000000.000100",
        channel: "slack",
        conversationId: "C000POP",
        senderName: "ganada-pm",
        senderId: "U000PM",
        text: "반입 시간은 오픈 전날 밤 10시 괜찮으세요?",
        sentAt: "2026-11-25T18:30:00+09:00",
      },
    ],
  },
];

export const sampleSummary: ContactSummary = {
  contactId: "c-agency",
  decided: [{ text: "가벽 3개, 견적 120만 원", messageIds: ["kakao:popup-room:1"] }],
  myPromises: [{ text: "금요일까지 시안 최종본 전달", messageIds: ["kakao:popup-room:2"] }],
  openQuestions: [
    {
      text: "반입 시간: 오픈 전날 밤 10시 가능 여부",
      messageIds: ["slack:C000POP:1700000000.000100"],
    },
  ],
  deadlines: [
    {
      text: "시안 최종본 전달",
      dueAt: "2026-11-21T23:59:00+09:00",
      messageIds: ["kakao:popup-room:2"],
    },
  ],
  generatedAt: "2026-11-28T00:00:00+09:00",
};
