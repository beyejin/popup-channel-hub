import { NextResponse } from "next/server";
import { isCronRequest } from "@/lib/auth/cron";
import { syncAllGmail } from "@/lib/connections/gmail/run";

export const maxDuration = 60;

// Supabase Cron이 5분마다 호출하는 새 메일 동기화(TSD 4-1).
export async function GET(request: Request) {
  if (!isCronRequest(request.headers.get("authorization"))) {
    return NextResponse.json({ error: "권한이 없습니다" }, { status: 401 });
  }
  return NextResponse.json(await syncAllGmail());
}
