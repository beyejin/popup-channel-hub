// 슬랙 이벤트 요청 서명 검증. https://docs.slack.dev/authentication/verifying-requests-from-slack
import { createHmac, timingSafeEqual } from "node:crypto";

/** 슬랙이 허용하는 요청 시각 차이. 이보다 오래된 요청은 재전송 공격으로 보고 거절한다 */
const MAX_AGE_SECONDS = 5 * 60;

export interface SignedRequest {
  secret: string;
  /** `X-Slack-Request-Timestamp` 헤더 */
  timestamp: string | null;
  /** `X-Slack-Signature` 헤더 */
  signature: string | null;
  /** JSON으로 읽기 전의 원본 본문 */
  body: string;
  now?: number;
}

export function verifySlackSignature(request: SignedRequest): boolean {
  const { secret, timestamp, signature, body, now = Date.now() } = request;
  if (!secret || !timestamp || !signature) return false;
  const seconds = Number(timestamp);
  if (!Number.isInteger(seconds) || Math.abs(now / 1000 - seconds) > MAX_AGE_SECONDS) return false;

  const expected = `v0=${createHmac("sha256", secret).update(`v0:${timestamp}:${body}`).digest("hex")}`;
  const given = Buffer.from(signature);
  const wanted = Buffer.from(expected);
  return given.length === wanted.length && timingSafeEqual(given, wanted);
}
