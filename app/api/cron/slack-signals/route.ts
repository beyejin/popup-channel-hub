import { NextResponse } from "next/server";
import { isCronRequest } from "@/lib/auth/cron";
import { deleteExpiredSlackSignals } from "@/lib/db/slack-signals";

// Supabase Cron이 5분마다 호출해 만료된 슬랙 새 메시지 신호를 지운다(TSD 4-2, ADR 0005).
export async function GET(request: Request) {
  if (!isCronRequest(request.headers.get("authorization"))) {
    return NextResponse.json({ error: "권한이 없습니다" }, { status: 401 });
  }
  const deleted = await deleteExpiredSlackSignals();
  console.info(`슬랙 신호 만료 삭제: ${String(deleted)}건`);
  return NextResponse.json({ deleted });
}
