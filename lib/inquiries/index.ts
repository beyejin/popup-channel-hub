// 상대별 답변 여부. PRD 가정 A-16의 1차 규칙이며 문의 단위와 후속 단계 관리는 아직 정하지 않았다.
import type { Contact } from "../conversations";
import { messageLocations } from "../conversations";
import type { Message, MessageStore } from "../messages";
import { compareLatestFirst } from "../messages";

/** `awaitingReply`: 마지막 메시지를 상대가 보냄. `replied`: 내가 보냄. `needsCheck`: 누가 보냈는지 모름 */
export type ReplyStatus = "awaitingReply" | "replied" | "needsCheck";

export const REPLY_STATUS_LABELS: Record<ReplyStatus, string> = {
  awaitingReply: "답변 대기",
  replied: "답함",
  needsCheck: "확인 필요",
};

function statusOf(message: Message): ReplyStatus {
  if (message.direction === "sent") return "replied";
  if (message.direction === "received") return "awaitingReply";
  return "needsCheck";
}

/**
 * 상대 ID → 답변 여부. 상대와의 대화에서 가장 최근 메시지로 정한다.
 * 받는 사람이 여럿인 메일은 각 상대의 대화에 따로 반영된다.
 * 그룹 DM·채널 대화방은 여러 사람의 잡담이 섞여 있어 1차에서는 판단하지 않는다.
 */
export function replyStatuses(store: MessageStore, contacts: Contact[]): Map<string, ReplyStatus> {
  const statuses = new Map<string, ReplyStatus>();
  for (const message of [...store.messages].sort(compareLatestFirst)) {
    for (const location of messageLocations(store, contacts, message)) {
      if (location.kind === "contact" && !statuses.has(location.id)) {
        statuses.set(location.id, statusOf(message));
      }
    }
  }
  return statuses;
}
