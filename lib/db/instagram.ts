import type { InstagramConnection } from "../connections/instagram/oauth";
import { pool } from "./index";
import { decryptToken, encryptToken } from "./tokens";

/** 1차 화면은 Instagram 계정 하나만 다루므로 다른 계정 연결을 덮어쓰지 않는다. 메시지 본문은 저장하지 않는다(ADR 0019). */
export async function saveInstagramForUser(
  userId: string,
  connection: InstagramConnection,
): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query("begin");
    await client.query("select pg_advisory_xact_lock(hashtextextended($1, 0))", [
      `instagram:${userId}`,
    ]);
    const rows = await client.query<{ external_account_id: string | null }>(
      `select external_account_id from connections where user_id = $1 and channel = 'instagram'`,
      [userId],
    );
    if (rows.rows.some((row) => row.external_account_id !== connection.userId))
      throw new Error("이미 다른 Instagram 연결이 있습니다");
    await client.query(
      `insert into connections (user_id, channel, external_account_id, status, encrypted_credentials)
       values ($1, 'instagram', $2, 'connected', $3)
       on conflict (user_id, channel, external_account_id) do update
       set encrypted_credentials = excluded.encrypted_credentials, status = 'connected', updated_at = now()`,
      [
        userId,
        connection.userId,
        encryptToken(
          JSON.stringify({
            userId: connection.userId,
            ...(connection.businessId ? { businessId: connection.businessId } : {}),
            ...(connection.configId ? { configId: connection.configId } : {}),
            token: connection.token,
            ...(connection.username ? { username: connection.username } : {}),
            ...(connection.expiresAt ? { expiresAt: connection.expiresAt } : {}),
          }),
        ),
      ],
    );
    await client.query("commit");
  } catch (error) {
    await client.query("rollback");
    throw error;
  } finally {
    client.release();
  }
}

/** 토큰은 서버에서 복호화하고, 다른 사용자의 연결은 반환하지 않는다. */
export async function getInstagramForUser(
  userId: string,
): Promise<InstagramConnection | undefined> {
  const result = await pool.query<{ encrypted_credentials: string }>(
    `select encrypted_credentials from connections where user_id = $1 and channel = 'instagram' and encrypted_credentials is not null order by created_at limit 1`,
    [userId],
  );
  const stored = result.rows[0]?.encrypted_credentials;
  if (!stored) return undefined;
  const value: unknown = JSON.parse(decryptToken(stored));
  if (
    typeof value !== "object" ||
    value === null ||
    !("userId" in value) ||
    typeof value.userId !== "string" ||
    !("token" in value) ||
    typeof value.token !== "string"
  )
    throw new Error("Instagram 연결 데이터가 올바르지 않습니다");
  return {
    userId: value.userId,
    token: value.token,
    ...("businessId" in value && typeof value.businessId === "string"
      ? { businessId: value.businessId }
      : {}),
    ...("configId" in value && typeof value.configId === "string"
      ? { configId: value.configId }
      : {}),
    ...("username" in value && typeof value.username === "string"
      ? { username: value.username }
      : {}),
    ...("expiresAt" in value && typeof value.expiresAt === "string"
      ? { expiresAt: value.expiresAt }
      : {}),
  };
}

/** 연결 정보를 지운다. 서버에는 메시지 본문이 없으므로 지울 메시지는 없다. */
export async function deleteInstagramForUser(userId: string): Promise<void> {
  await pool.query(`delete from connections where user_id = $1 and channel = 'instagram'`, [
    userId,
  ]);
}
