import { pool } from "./index";
import { getGmailRefreshToken } from "./connections";
import { refreshAccessToken } from "../connections/gmail/oauth";
import { createGmailApi } from "../connections/gmail/api";
import { bodyText } from "../connections/gmail/convert";

export const MAX_BODY_IDS = 100;

/** 로그인 사용자 소유 Gmail 메시지의 전체 본문만 읽는다. 소유하지 않은 ID는 결과에 나오지 않는다 */
export async function readMessageBodies(
  userId: string,
  ids: string[],
): Promise<{ id: string; bodyText: string | null }[]> {
  const result = await pool.query<{
    id: string;
    bodyText: string | null;
    connectionId: string;
    externalId: string;
  }>(
    `select m."id", m."body_text" as "bodyText", m."connection_id" as "connectionId", m."external_id" as "externalId"
     from "messages" m join "connections" c on c."id" = m."connection_id" and c."user_id" = m."user_id"
     where m."user_id" = $1 and c."channel" = 'gmail' and m."id" = any($2::uuid[])`,
    [userId, ids],
  );
  return Promise.all(
    result.rows.map(async (row) => {
      if (row.bodyText !== "") return { id: row.id, bodyText: row.bodyText };
      try {
        const token = await getGmailRefreshToken(userId, row.connectionId);
        if (!token) return { id: row.id, bodyText: row.bodyText };
        const gmail = createGmailApi(await refreshAccessToken(token));
        const message = await gmail.getMessage(row.externalId);
        const recovered = bodyText(message.payload) ?? null;
        await pool.query(
          `update "messages" set "body_text" = $3, "updated_at" = now()
         where "user_id" = $1 and "id" = $2 and "body_text" = ''`,
          [userId, row.id, recovered],
        );
        return { id: row.id, bodyText: recovered ?? "" };
      } catch {
        return { id: row.id, bodyText: row.bodyText };
      }
    }),
  );
}
