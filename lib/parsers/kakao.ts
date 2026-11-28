// 담당: 1번 파서 (카톡)
import type { Message } from "../types";

/**
 * 카톡 대화 내보내기 .txt 내용을 Message[]로 바꿉니다.
 * - 여러 줄 메시지는 한 메시지로 합칩니다.
 * - 날짜 구분선·입장/퇴장 안내 같은 시스템 줄은 버립니다.
 * - 결과는 sentAt 오름차순입니다.
 */
export function parseKakaoExport(raw: string, conversationId: string): Message[] {
  void raw;
  void conversationId;
  throw new Error("TODO(1번 파서): parseKakaoExport 구현");
}
