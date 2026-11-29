import { pool } from "./index";
import { encryptToken } from "./tokens";

export type ConnectionChannel = "gmail" | "slack" | "kakao" | "instagram";

/** 같은 사용자·채널·계정이면 토큰과 상태를 새로 바꾼다. 토큰은 암호화해 저장한다 */
export async function saveConnection(input: {
  userId: string;
  channel: ConnectionChannel;
  externalAccountId: string;
  credentials: string;
}): Promise<string> {
  const result = await pool.query<{ id: string }>(
    `insert into "connections" ("user_id", "channel", "external_account_id", "status", "encrypted_credentials")
     values ($1, $2, $3, 'connected', $4)
     on conflict ("user_id", "channel", "external_account_id")
     do update set "status" = 'connected', "encrypted_credentials" = excluded."encrypted_credentials", "updated_at" = now()
     returning "id"`,
    [input.userId, input.channel, input.externalAccountId, encryptToken(input.credentials)],
  );
  const id = result.rows.at(0)?.id;
  if (id === undefined) throw new Error("연결을 저장하지 못했습니다");
  return id;
}
