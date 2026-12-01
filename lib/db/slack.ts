import type { SlackConnection } from "../connections/slack/oauth";
import { pool } from "./index";
import { decryptToken, encryptToken } from "./tokens";

/** 1차 화면은 한 워크스페이스만 다루므로 다른 연결을 덮어쓰지 않는다. */
export async function saveSlackForUser(userId: string, connection: SlackConnection): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query("begin");
    await client.query("select pg_advisory_xact_lock(hashtextextended($1, 0))", [
      `slack:${userId}`,
    ]);
    const rows = await client.query<{ external_account_id: string | null }>(
      `select external_account_id from connections where user_id = $1 and channel = 'slack'`,
      [userId],
    );
    const account = `${connection.teamId}:${connection.userId}`;
    if (rows.rows.some((row) => row.external_account_id !== account))
      throw new Error("이미 다른 슬랙 연결이 있습니다");
    await client.query(
      `insert into connections (user_id, channel, external_account_id, status, encrypted_credentials)
       values ($1, 'slack', $2, 'connected', $3)
       on conflict (user_id, channel, external_account_id) do update
       set encrypted_credentials = excluded.encrypted_credentials, status = 'connected', updated_at = now()`,
      [
        userId,
        account,
        encryptToken(
          JSON.stringify({
            teamId: connection.teamId,
            userId: connection.userId,
            token: connection.token,
            // 연결 화면에 워크스페이스 이름을 보여 주려고 함께 저장한다.
            ...(connection.teamName ? { teamName: connection.teamName } : {}),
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
export async function getSlackForUser(userId: string): Promise<SlackConnection | undefined> {
  const result = await pool.query<{ encrypted_credentials: string }>(
    `select encrypted_credentials from connections where user_id = $1 and channel = 'slack' and encrypted_credentials is not null order by created_at limit 1`,
    [userId],
  );
  const stored = result.rows[0]?.encrypted_credentials;
  if (!stored) return undefined;
  const value: unknown = JSON.parse(decryptToken(stored));
  if (
    typeof value !== "object" ||
    value === null ||
    !("teamId" in value) ||
    typeof value.teamId !== "string" ||
    !("userId" in value) ||
    typeof value.userId !== "string" ||
    !("token" in value) ||
    typeof value.token !== "string"
  )
    throw new Error("슬랙 연결 데이터가 올바르지 않습니다");
  return {
    teamId: value.teamId,
    userId: value.userId,
    token: value.token,
    ...("teamName" in value && typeof value.teamName === "string"
      ? { teamName: value.teamName }
      : {}),
  };
}

export async function deleteSlackForUser(userId: string, expected: SlackConnection): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query("begin");
    await client.query("select pg_advisory_xact_lock(hashtextextended($1, 0))", [
      `slack:${userId}`,
    ]);
    const result = await client.query<{ id: string; encrypted_credentials: string }>(
      `select id, encrypted_credentials from connections where user_id = $1 and channel = 'slack' and encrypted_credentials is not null`,
      [userId],
    );
    for (const row of result.rows) {
      const value: unknown = JSON.parse(decryptToken(row.encrypted_credentials));
      if (
        typeof value === "object" &&
        value !== null &&
        "teamId" in value &&
        value.teamId === expected.teamId &&
        "userId" in value &&
        value.userId === expected.userId &&
        "token" in value &&
        value.token === expected.token
      ) {
        await client.query(`delete from connections where id = $1 and user_id = $2`, [
          row.id,
          userId,
        ]);
      }
    }
    // 연결이 없으면 새 메시지 신호도 필요 없다(ADR 0018). 같은 트랜잭션에서 지우므로 실패하면 연결도 남아 다시 해제할 수 있다.
    await client.query(`delete from slack_signals where user_id = $1`, [userId]);
    await client.query("commit");
  } catch (error) {
    await client.query("rollback");
    throw error;
  } finally {
    client.release();
  }
}

/**
 * 슬랙이 알려 준 외부 토큰 철회·앱 삭제로 연결 행과 그 사용자의 신호를 한 문장으로 함께 지운다.
 * `slackUserIds`가 있으면 그 `워크스페이스:사용자` 연결만, 없으면 워크스페이스의 모든 연결을 지운다. 지운 건수만 돌려준다.
 */
export async function deleteSlackByRevocation(
  teamId: string,
  slackUserIds?: string[],
): Promise<{ connections: number; signals: number }> {
  if (slackUserIds?.length === 0) return { connections: 0, signals: 0 };
  const result = await pool.query<{ connections: string; signals: string }>(
    `with gone as (
       delete from connections
       where channel = 'slack' and ${slackUserIds ? "external_account_id = any($1::text[])" : "external_account_id like $1"}
       returning user_id
     ), sig as (
       delete from slack_signals where user_id in (select user_id from gone) returning 1
     )
     select (select count(*) from gone) as connections, (select count(*) from sig) as signals`,
    [slackUserIds ? slackUserIds.map((id) => `${teamId}:${id}`) : `${teamId}:%`],
  );
  return {
    connections: Number(result.rows[0]?.connections ?? 0),
    signals: Number(result.rows[0]?.signals ?? 0),
  };
}
