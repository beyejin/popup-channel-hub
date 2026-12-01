import { Pool } from "pg";
import { SUPABASE_CA } from "./supabase-ca";

// Supabase PostgreSQL(ADR 0007). 서버 코드에서만 쓴다.
// 세션 풀러는 전체 연결이 15개뿐이라 서버리스 인스턴스마다 연결을 적게 잡고 빨리 놓는다.
export const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { ca: SUPABASE_CA },
  max: 3,
  idleTimeoutMillis: 10_000,
});
