import { pool } from "./index";

// 사용자 소유 표를 외래 키 순서대로 지운다. 로그인 표(sessions, accounts)는 users 삭제 때 함께 지워진다.
const USER_TABLES = [
  "slack_signals",
  "message_contacts",
  "merge_rejections",
  "messages",
  "conversations",
  "identities",
  "contacts",
  "connections",
] as const;

/**
 * 계정 탈퇴(TC-S77). 한 트랜잭션에서 사용자의 모든 데이터와 로그인 세션을 지운다.
 * 중간에 실패하면 아무것도 지우지 않는다. 다른 사용자의 행은 건드리지 않는다.
 */
export async function deleteUserAccount(userId: string): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query("begin");
    // 로그인 중 만든 일회용 확인 값은 이메일에 묶여 있어 users 삭제로는 지워지지 않는다.
    await client.query(
      `delete from "verifications" where "identifier" in (select "email" from "users" where "id" = $1)`,
      [userId],
    );
    for (const table of USER_TABLES) {
      await client.query(`delete from "${table}" where "user_id" = $1`, [userId]);
    }
    await client.query(`delete from "users" where "id" = $1`, [userId]);
    await client.query("commit");
  } catch (error) {
    await client.query("rollback");
    throw error;
  } finally {
    client.release();
  }
}
