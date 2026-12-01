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
     do update set "status" = 'connected', "encrypted_credentials" = excluded."encrypted_credentials",
                   "import_failure_kind" = null, "import_failure_count" = 0, "updated_at" = now()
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
  importPeriodMonths: number | null;
  importFailureKind: "retryable" | "reauth_required" | "retry_exhausted" | null;
  importFailureCount: number | null;
}

/** 화면에 보여 줄 연결 목록. 토큰은 넣지 않는다 */
export async function listConnections(userId: string): Promise<ConnectionSummary[]> {
  const result = await pool.query<ConnectionSummary>(
    `select "id", "channel", "external_account_id" as "account", "status",
            "last_synced_at" as "lastSyncedAt",
            case when "channel" = 'gmail' then "import_period_months" end as "importPeriodMonths",
            case when "channel" = 'gmail' then "import_failure_kind" end as "importFailureKind",
            case when "channel" = 'gmail' then "import_failure_count" end as "importFailureCount"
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

/** 한 사용자의 특정 Gmail 연결에 저장한 refresh token만 돌려준다. */
export async function getGmailRefreshToken(
  userId: string,
  connectionId: string,
): Promise<string | null> {
  const result = await pool.query<{ encrypted_credentials: string | null }>(
    `select "encrypted_credentials" from "connections"
     where "id" = $1 and "user_id" = $2 and "channel" = 'gmail'`,
    [connectionId, userId],
  );
  const encryptedCredentials = result.rows.at(0)?.encrypted_credentials;
  return encryptedCredentials === null || encryptedCredentials === undefined
    ? null
    : decryptToken(encryptedCredentials);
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

export type GmailPeriodUpdateResult =
  "updated" | "unchanged" | "not_found" | "importing" | "reauth_required";

/** 기간 변경은 체크포인트만 초기화한다. 이미 가져온 메시지는 삭제하지 않는다(TC-S52). */
export async function updateGmailImportPeriod(
  userId: string,
  connectionId: string,
  months: number,
): Promise<GmailPeriodUpdateResult> {
  const result = await pool.query<{ outcome: GmailPeriodUpdateResult }>(
    `with changed as (
       update "connections"
       set "import_period_months" = $3, "status" = 'connected',
           "sync_cursor" = null, "import_since" = null, "import_cursor" = null,
           "import_failure_kind" = null, "import_failure_count" = 0, "updated_at" = now()
       where "id" = $1 and "user_id" = $2 and "channel" = 'gmail'
         and "status" <> 'importing'
         and coalesce("import_failure_kind", '') <> 'reauth_required'
         and "import_period_months" <> $3
       returning "id"
     )
     select case
       when exists (select 1 from changed) then 'updated'
       when not exists (select 1 from "connections" where "id" = $1 and "user_id" = $2 and "channel" = 'gmail') then 'not_found'
       when exists (select 1 from "connections" where "id" = $1 and "user_id" = $2 and "channel" = 'gmail' and "status" = 'importing') then 'importing'
       when exists (select 1 from "connections" where "id" = $1 and "user_id" = $2 and "channel" = 'gmail' and "import_failure_kind" = 'reauth_required') then 'reauth_required'
       else 'unchanged'
     end as "outcome"`,
    [connectionId, userId, months],
  );
  const outcome = result.rows.at(0)?.outcome;
  if (outcome === undefined) throw new Error("Gmail 가져오기 기간을 저장하지 못했습니다");
  return outcome;
}

export type GmailRetryResult = "queued" | "not_found" | "not_failed" | "reauth_required";

/** 실패한 가져오기를 다음 크론에서 다시 처리하도록 예약한다(TC-S54). */
export async function retryGmailImport(
  userId: string,
  connectionId: string,
): Promise<GmailRetryResult> {
  const result = await pool.query<{ outcome: GmailRetryResult }>(
    `with changed as (
       update "connections"
       set "status" = 'connected', "import_failure_kind" = null,
           "import_failure_count" = 0, "updated_at" = now()
       where "id" = $1 and "user_id" = $2 and "channel" = 'gmail'
         and "status" = 'failed'
         and coalesce("import_failure_kind", '') <> 'reauth_required'
       returning "id"
     )
     select case
       when exists (select 1 from changed) then 'queued'
       when not exists (select 1 from "connections" where "id" = $1 and "user_id" = $2 and "channel" = 'gmail') then 'not_found'
       when exists (select 1 from "connections" where "id" = $1 and "user_id" = $2 and "channel" = 'gmail' and "import_failure_kind" = 'reauth_required') then 'reauth_required'
       else 'not_failed'
     end as "outcome"`,
    [connectionId, userId],
  );
  const outcome = result.rows.at(0)?.outcome;
  if (outcome === undefined) throw new Error("Gmail 다시 시도를 예약하지 못했습니다");
  return outcome;
}

/**
 * 크론이 처리할 Gmail 연결. 끝난 연결은 새 메일을, 중단된 가져오기는 저장 위치부터 재개한다.
 * 일시 실패는 5분 뒤부터 세 번의 총 시도 안에서 재시도한다. 재인증 실패는 제외한다.
 */
export async function gmailSyncTargets(): Promise<SyncTarget[]> {
  const result = await pool.query<Omit<SyncTarget, "refreshToken"> & { credentials: string }>(
    `select "id", "user_id" as "userId", "external_account_id" as "account", "status",
            "sync_cursor" as "cursor", "encrypted_credentials" as "credentials"
     from "connections"
     where "channel" = 'gmail' and "encrypted_credentials" is not null
       and ("status" in ('done', 'connected')
            or ("status" = 'importing' and "updated_at" < now() - interval '3 minutes')
            or ("status" = 'failed' and "import_failure_kind" = 'retryable'
                and "import_failure_count" < 3 and "updated_at" < now() - interval '5 minutes'))`,
  );
  return result.rows.map(({ credentials, ...row }) => ({
    ...row,
    refreshToken: decryptToken(credentials),
  }));
}
