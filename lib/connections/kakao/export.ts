// KakaoTalk '대화 내보내기' 텍스트 파일을 공통 메시지 형식으로 바꾼다. 파일은 서버로 보내지 않는다(ADR 0019).
// 접근성 읽기와 같은 변환을 거치므로 같은 메시지는 같은 ID가 되어 두 경로를 함께 써도 겹치지 않는다.
import { parseKakaoExport } from "../../parsers/kakao";
import { convertDrafts, type KakaoLoadResult } from "./convert";

/** `myName`과 같은 이름의 발신자는 내가 보낸 메시지로 본다. 내보내기 파일에는 내 이름이 따로 표시되지 않는다. */
export function convertKakaoExport(
  raw: string,
  roomTitle: string,
  myName: string,
): KakaoLoadResult {
  const me = myName.trim();
  const drafts = parseKakaoExport(raw, roomTitle).map((message) => {
    const hours = Number(message.sentAt.slice(11, 13));
    const minutes = Number(message.sentAt.slice(14, 16));
    return {
      date: message.sentAt.slice(0, 10),
      minutes: hours * 60 + minutes,
      senderName: message.senderName,
      body: message.text,
      direction: message.senderName === me ? ("sent" as const) : ("received" as const),
    };
  });
  return convertDrafts(drafts, roomTitle.trim());
}
