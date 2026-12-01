import { pool } from "./index";

export const MAX_BODY_IDS = 100;

/** 로그인 사용자 소유 Gmail 메시지의 전체 본문만 읽는다. 소유하지 않은 ID는 결과에 나오지 않는다 */
export async function readMessageBodies(
  userId: string,
  ids: string[],
): Promise<{ id: string; bodyText: string | null }[]> {
  const result = await pool.query<{ id: string; bodyText: string | null }>(
    `select m."id", m."body_text" as "bodyText"
     from "messages" m join "connections" c on c."id" = m."connection_id" and c."user_id" = m."user_id"
     where m."user_id" = $1 and c."channel" = 'gmail' and m."id" = any($2::uuid[])`,
    [userId, ids],
  );
  return result.rows;
}
