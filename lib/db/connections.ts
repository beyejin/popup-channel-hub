import { pool } from "./index";
import { decryptToken, encryptToken } from "./tokens";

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

export interface ConnectionSummary {
  id: string;
  channel: ConnectionChannel;
  account: string | null;
  status: string;
  lastSyncedAt: string | null;
}

/** 화면에 보여 줄 연결 목록. 토큰은 넣지 않는다 */
export async function listConnections(userId: string): Promise<ConnectionSummary[]> {
  const result = await pool.query<ConnectionSummary>(
    `select "id", "channel", "external_account_id" as "account", "status",
            "last_synced_at" as "lastSyncedAt"
     from "connections" where "user_id" = $1 order by "created_at"`,
    [userId],
  );
  return result.rows;
}

export async function refreshTokensFor(userId: string, channel: ConnectionChannel) {
  const result = await pool.query<{ encrypted_credentials: string | null }>(
    `select "encrypted_credentials" from "connections" where "user_id" = $1 and "channel" = $2`,
    [userId, channel],
  );
  return result.rows.flatMap((row) =>
    row.encrypted_credentials === null ? [] : [decryptToken(row.encrypted_credentials)],
  );
}

/** 이 사용자의 이 채널 연결만 지운다. 메시지·신원·대화방은 외래 키로 함께 지워진다(TC-S23) */
export async function deleteConnections(userId: string, channel: ConnectionChannel) {
  await pool.query(`delete from "connections" where "user_id" = $1 and "channel" = $2`, [
    userId,
    channel,
  ]);
  await pool.query(
    `delete from "contacts" c where c."user_id" = $1
     and not exists (select 1 from "identities" i where i."user_id" = c."user_id" and i."contact_id" = c."id")`,
    [userId],
  );
}

export interface SyncTarget {
  id: string;
  userId: string;
  account: string;
  status: string;
  cursor: string | null;
  refreshToken: string;
}

/**
 * 크론이 처리할 Gmail 연결. 끝난 연결은 새 메일을, 가져오다 멈춘 연결(15분 넘게 `importing`)은
 * 저장된 페이지부터 다시 가져온다. 아직 가져오지 않은 연결은 처음 가져오고, 실패한 연결은 제외한다.
 */
export async function gmailSyncTargets(): Promise<SyncTarget[]> {
  const result = await pool.query<Omit<SyncTarget, "refreshToken"> & { credentials: string }>(
    `select "id", "user_id" as "userId", "external_account_id" as "account", "status",
            "sync_cursor" as "cursor", "encrypted_credentials" as "credentials"
     from "connections"
     where "channel" = 'gmail' and "encrypted_credentials" is not null
       and ("status" in ('done', 'connected')
            or ("status" = 'importing' and "updated_at" < now() - interval '15 minutes'))`,
  );
  return result.rows.map(({ credentials, ...row }) => ({
    ...row,
    refreshToken: decryptToken(credentials),
  }));
}
