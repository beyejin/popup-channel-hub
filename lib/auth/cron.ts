import { timingSafeEqual } from "node:crypto";

/** Vercel Cron이 보내는 `Authorization: Bearer <CRON_SECRET>`인지 확인한다(TC-F14). 비밀값이 없으면 막는다 */
export function isCronRequest(
  authorization: string | null,
  secret = process.env.CRON_SECRET ?? "",
): boolean {
  if (secret === "" || authorization === null) return false;
  const expected = Buffer.from(`Bearer ${secret}`);
  const actual = Buffer.from(authorization);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}
