import { Pool } from "pg";
import { SUPABASE_CA } from "./supabase-ca";

// Supabase PostgreSQL(ADR 0007). 서버 코드에서만 쓴다.
// 세션 풀러는 전체 연결이 15개뿐이라 서버리스 인스턴스마다 연결을 적게 잡고 빨리 놓는다.
export const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  // 로컬 시험용 DB(DATABASE_SSL=off)만 SSL을 끈다. 그 밖에는 항상 Supabase 인증서로 검증한다.
  ssl: process.env.DATABASE_SSL === "off" ? false : { ca: SUPABASE_CA },
  max: 3,
  idleTimeoutMillis: 10_000,
  // 풀이 가득 차도 무한정 기다리지 않고 빨리 실패시켜 함수 제한 시간까지 걸리지 않게 한다.
  connectionTimeoutMillis: 5_000,
});

// 놀고 있는 연결이 서버 쪽에서 끊기면 pg가 오류를 던져 프로세스가 종료된다. 로그만 남기고 풀이 새 연결을 열게 둔다.
pool.on("error", (error) => {
  console.error("DB 풀 연결 오류:", error.message);
});
