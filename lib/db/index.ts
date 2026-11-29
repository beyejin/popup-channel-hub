import { Pool } from "pg";
import { SUPABASE_CA } from "./supabase-ca";

// Supabase PostgreSQL(ADR 0007). 서버 코드에서만 쓴다.
export const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { ca: SUPABASE_CA },
});
