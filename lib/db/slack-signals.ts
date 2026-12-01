// 슬랙 새 메시지 신호의 저장·조회. 본문은 다루지 않는다(ADR 0018).
import { pool } from "./index";

/** 신호를 보관하는 시간(분). 지나면 읽을 때와 저장할 때 지운다 */
export const SIGNAL_TTL_MINUTES = 10;
/** 한 번에 돌려줄 대화 수. 슬랙 조회 한도를 지키려고 제한한다 */
export const MAX_SIGNAL_TARGETS = 10;

export interface SignalTarget {
  channel: string;
  threadTs?: string;
}

/** 슬랙 사용자(워크스페이스:사용자)에 연결된 우리 사용자 ID */
export async function usersForSlack(teamId: string, slackUserIds: string[]): Promise<string[]> {
  const result = await pool.query<{ user_id: string }>(
    `select distinct "user_id" from "connections"
     where "channel" = 'slack' and "external_account_id" = any($1::text[])`,
    [slackUserIds.map((id) => `${teamId}:${id}`)],
  );
  return result.rows.map((row) => row.user_id);
}

export async function saveSlackSignals(
  userIds: string[],
  channel: string,
  threadTs?: string,
): Promise<void> {
  if (userIds.length === 0) return;
  await pool.query(
    `delete from "slack_signals" where "created_at" < now() - make_interval(mins => $1)`,
    [SIGNAL_TTL_MINUTES],
  );
  await pool.query(
    `insert into "slack_signals" ("user_id", "channel_id", "thread_ts")
     select unnest($1::text[]), $2, $3`,
    [userIds, channel, threadTs ?? null],
  );
}

/**
 * `after` 뒤에 쌓인 신호를 대화별로 합쳐 돌려준다. `after`가 없으면 지금 위치(`last`)만 알려 주고
 * 다음 확인부터 그 뒤의 신호를 준다. 다른 사용자의 신호는 읽지 않는다.
 */
export async function readSlackSignals(
  userId: string,
  after?: number,
): Promise<{ last: number; targets: SignalTarget[] }> {
  await pool.query(
    `delete from "slack_signals" where "user_id" = $1 and "created_at" < now() - make_interval(mins => $2)`,
    [userId, SIGNAL_TTL_MINUTES],
  );
  if (after === undefined) {
    const result = await pool.query<{ last: string | null }>(
      `select max("id") as "last" from "slack_signals" where "user_id" = $1`,
      [userId],
    );
    return { last: Number(result.rows[0]?.last ?? 0), targets: [] };
  }
  const result = await pool.query<{ id: string; channel_id: string; thread_ts: string | null }>(
    `select "id", "channel_id", "thread_ts" from "slack_signals"
     where "user_id" = $1 and "id" > $2 order by "id"`,
    [userId, after],
  );
  const targets = new Map<string, SignalTarget>();
  for (const row of result.rows) {
    const key = `${row.channel_id}:${row.thread_ts ?? ""}`;
    targets.set(key, {
      channel: row.channel_id,
      ...(row.thread_ts !== null ? { threadTs: row.thread_ts } : {}),
    });
  }
  const last = result.rows.reduce((max, row) => Math.max(max, Number(row.id)), after);
  return { last, targets: [...targets.values()].slice(0, MAX_SIGNAL_TARGETS) };
}

/** 보관 시간이 지난 신호를 요청과 무관하게 지운다(예약 호출용). 지운 건수를 돌려준다 */
export async function deleteExpiredSlackSignals(): Promise<number> {
  const result = await pool.query(
    `delete from "slack_signals" where "created_at" < now() - make_interval(mins => $1)`,
    [SIGNAL_TTL_MINUTES],
  );
  return result.rowCount ?? 0;
}

export async function deleteSlackSignals(userId: string): Promise<void> {
  await pool.query(`delete from "slack_signals" where "user_id" = $1`, [userId]);
}
