import { NextResponse } from "next/server";
import { isCronRequest } from "@/lib/auth/cron";
import { syncAllGmail } from "@/lib/connections/gmail/run";

// 새 메일 동기화(TSD 4-1). 크론 일정과 요금제는 아직 정하지 않았다(README 남은 문제).
export async function GET(request: Request) {
  if (!isCronRequest(request.headers.get("authorization"))) {
    return NextResponse.json({ error: "권한이 없습니다" }, { status: 401 });
  }
  return NextResponse.json(await syncAllGmail());
}
