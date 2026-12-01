import { defaultContacts } from "@/lib/conversations";
import { sampleMessageStore } from "@/lib/fixtures/messages";
import type { MessageStore } from "@/lib/messages";
import { InboxView } from "../inbox/InboxView";

// 연결된 여러 채널을 확인하기 위한 미리보기 전용 가상 상대입니다.
const previewStore: MessageStore = {
  identities: [
    ...sampleMessageStore.identities,
    {
      id: "preview-person-gmail",
      channel: "gmail",
      externalId: "preview@example.com",
      displayName: "한별",
    },
    {
      id: "preview-person-slack",
      channel: "slack",
      externalId: "PREVIEW_PERSON",
      displayName: "한별 디자이너",
    },
    {
      id: "preview-person-instagram",
      channel: "instagram",
      externalId: "preview_person",
      displayName: "hanbyeol.design",
    },
  ],
  conversations: [
    ...sampleMessageStore.conversations,
    { id: "preview-mail", channel: "gmail", externalId: "preview-mail", kind: "email_thread" },
    { id: "preview-slack", channel: "slack", externalId: "preview-slack", kind: "direct" },
    {
      id: "preview-instagram",
      channel: "instagram",
      externalId: "preview-instagram",
      kind: "direct",
    },
  ],
  messages: [
    ...sampleMessageStore.messages,
    {
      id: "preview-message-mail",
      channel: "gmail",
      externalId: "preview-message-mail",
      conversationId: "preview-mail",
      direction: "received",
      participants: [{ identityId: "preview-person-gmail", role: "sender" }],
      subject: "팝업 디자인 시안",
      bodyText: "디자인 시안을 메일로 보내드렸어요. 편하실 때 확인해 주세요!",
      sentAt: "2026-12-01T01:00:00Z",
    },
    {
      id: "preview-message-slack",
      channel: "slack",
      externalId: "preview-message-slack",
      conversationId: "preview-slack",
      direction: "received",
      participants: [{ identityId: "preview-person-slack", role: "sender" }],
      bodyText: "시안 관련 의견은 슬랙으로 남겨주셔도 좋아요.",
      sentAt: "2026-12-01T02:00:00Z",
    },
    {
      id: "preview-message-instagram",
      channel: "instagram",
      externalId: "preview-message-instagram",
      conversationId: "preview-instagram",
      direction: "received",
      participants: [{ identityId: "preview-person-instagram", role: "sender" }],
      bodyText: "오늘 공유한 이미지도 확인 부탁드려요 😊",
      sentAt: "2026-12-01T03:00:00Z",
    },
  ],
};
const previewContacts = [
  ...defaultContacts(previewStore).filter(
    (contact) => !contact.id.startsWith("contact:preview-person-"),
  ),
  {
    id: "preview-person",
    displayName: "한별 (가상)",
    identityIds: ["preview-person-gmail", "preview-person-slack", "preview-person-instagram"],
  },
];

export default function PreviewPage() {
  return <InboxView preview initialData={{ store: previewStore, contacts: previewContacts }} />;
}
