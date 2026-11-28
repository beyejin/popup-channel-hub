// 담당: 3번 맥락 요약
// 서버에서만 실행합니다. ANTHROPIC_API_KEY를 브라우저로 보내지 않습니다.
import "server-only";
import type { ContactSummary, ContactThread, Me } from "../types";

/**
 * 상대 한 명과의 대화를 읽고 답장 전에 볼 맥락을 요약합니다.
 * - Claude API(@anthropic-ai/sdk, 모델 claude-opus-5-5) 한 번 호출, 구조화 출력(output_config.format) 사용
 * - 모든 항목에 근거 messageIds를 넣고, 대화에 없는 ID는 결과에서 버립니다.
 */
export async function summarizeThread(thread: ContactThread, me: Me): Promise<ContactSummary> {
  void thread;
  void me;
  throw new Error("TODO(3번 요약): summarizeThread 구현");
}
