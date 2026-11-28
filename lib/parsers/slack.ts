// 담당: 1번 파서 (슬랙)
import type { Message } from "../types";

/**
 * 슬랙 내보내기의 채널 하루치 .json(메시지 배열)을 Message[]로 바꿉니다.
 * - subtype이 있는 시스템 메시지(입장 등)는 버립니다.
 * - senderId에 슬랙 user ID를, senderName에 표시 이름을 넣습니다.
 * - 결과는 sentAt 오름차순입니다.
 */
export function parseSlackExport(json: unknown, conversationId: string): Message[] {
  void json;
  void conversationId;
  throw new Error("TODO(1번 파서): parseSlackExport 구현");
}
