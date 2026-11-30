import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { disconnectGmail } from "@/lib/connections/gmail/disconnect";
import { revokeToken } from "@/lib/connections/gmail/oauth";
import {
  deleteConnections,
  refreshTokensFor,
  retryGmailImport,
  updateGmailImportPeriod,
} from "@/lib/db/connections";

const MIN_IMPORT_PERIOD_MONTHS = 1;
const MAX_IMPORT_PERIOD_MONTHS = 120;

async function getUserId(request: Request): Promise<string | null> {
  const session = await auth.api.getSession({ headers: request.headers });
  return session?.user.id ?? null;
}

export async function PATCH(request: Request) {
  const userId = await getUserId(request);
  if (userId === null) return NextResponse.json({ error: "로그인이 필요합니다" }, { status: 401 });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "잘못된 요청입니다", code: "INVALID_REQUEST" },
      { status: 400 },
    );
  }
  if (body === null || typeof body !== "object") {
    return NextResponse.json(
      { error: "잘못된 요청입니다", code: "INVALID_REQUEST" },
      { status: 400 },
    );
  }
  const { connectionId, periodMonths } = body as { connectionId?: unknown; periodMonths?: unknown };
  if (
    typeof connectionId !== "string" ||
    connectionId.length === 0 ||
    typeof periodMonths !== "number" ||
    !Number.isInteger(periodMonths) ||
    periodMonths < MIN_IMPORT_PERIOD_MONTHS ||
    periodMonths > MAX_IMPORT_PERIOD_MONTHS
  ) {
    return NextResponse.json(
      { error: "잘못된 요청입니다", code: "INVALID_REQUEST" },
      { status: 400 },
    );
  }

  const result = await updateGmailImportPeriod(userId, connectionId, periodMonths);
  if (result === "not_found") {
    return NextResponse.json(
      { error: "연결을 찾을 수 없습니다", code: "NOT_FOUND" },
      { status: 404 },
    );
  }
  if (result === "importing") {
    return NextResponse.json(
      { error: "가져오기가 끝난 뒤 기간을 바꿔 주세요", code: "IMPORT_IN_PROGRESS" },
      { status: 409 },
    );
  }
  if (result === "reauth_required") {
    return NextResponse.json(
      { error: "Gmail을 다시 연결한 뒤 기간을 바꿔 주세요", code: "REAUTH_REQUIRED" },
      { status: 409 },
    );
  }
  return NextResponse.json({ periodMonths, status: result });
}

export async function POST(request: Request) {
  const userId = await getUserId(request);
  if (userId === null) return NextResponse.json({ error: "로그인이 필요합니다" }, { status: 401 });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "잘못된 요청입니다", code: "INVALID_REQUEST" },
      { status: 400 },
    );
  }
  const connectionId =
    body !== null && typeof body === "object"
      ? (body as { connectionId?: unknown }).connectionId
      : undefined;
  if (typeof connectionId !== "string" || connectionId.length === 0) {
    return NextResponse.json(
      { error: "잘못된 요청입니다", code: "INVALID_REQUEST" },
      { status: 400 },
    );
  }

  const result = await retryGmailImport(userId, connectionId);
  if (result === "not_found") {
    return NextResponse.json(
      { error: "연결을 찾을 수 없습니다", code: "NOT_FOUND" },
      { status: 404 },
    );
  }
  if (result === "reauth_required") {
    return NextResponse.json(
      { error: "Gmail을 다시 연결해 권한을 갱신해 주세요", code: "REAUTH_REQUIRED" },
      { status: 409 },
    );
  }
  if (result === "not_failed") {
    return NextResponse.json(
      { error: "실패한 가져오기만 다시 시도할 수 있습니다", code: "NOT_FAILED" },
      { status: 409 },
    );
  }
  return NextResponse.json({ status: "connected" }, { status: 202 });
}

// Gmail 연결 해제와 Gmail 데이터 삭제(TC-S18, TC-S23). 다른 채널은 남는다.
export async function DELETE(request: Request) {
  const userId = await getUserId(request);
  if (userId === null) return NextResponse.json({ error: "로그인이 필요합니다" }, { status: 401 });
  await disconnectGmail({
    refreshTokens: await refreshTokensFor(userId, "gmail"),
    revoke: revokeToken,
    deleteConnections: () => deleteConnections(userId, "gmail"),
  });
  return new NextResponse(null, { status: 204 });
}
