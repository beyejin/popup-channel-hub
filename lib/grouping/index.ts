// 담당: 2번 상대 묶기
import type { ContactThread, Me, Message } from "../types";

/**
 * 여러 채널의 메시지를 상대별 대화 흐름으로 묶습니다.
 * - 내 메시지는 me.aliases로 판별하고, 그 대화방의 상대 흐름에 포함합니다.
 * - 같은 사람의 채널별 신원을 어떻게 합칠지(이름 일치, 수동 연결 등)는 이 모듈이 정합니다.
 * - 결과는 마지막 메시지가 최근인 상대부터 정렬합니다.
 */
export function groupByContact(messages: Message[], me: Me): ContactThread[] {
  void messages;
  void me;
  throw new Error("TODO(2번 묶기): groupByContact 구현");
}
