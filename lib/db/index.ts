import { Pool } from "pg";

// Supabase PostgreSQL(ADR 0007). 서버 코드에서만 쓴다.
// TODO: Supabase CA 인증서를 받아 인증서 검증을 켠다. 지금은 TLS 암호화만 한다.
export const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
});
