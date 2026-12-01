import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { createGmailApi, type GmailPart } from "@/lib/connections/gmail/api";
import { disconnectGmail } from "@/lib/connections/gmail/disconnect";
import { refreshAccessToken, revokeToken } from "@/lib/connections/gmail/oauth";
import {
  deleteConnections,
  getGmailRefreshToken,
  refreshTokensFor,
  retryGmailImport,
  updateGmailImportPeriod,
} from "@/lib/db/connections";
import { getGmailAttachmentReference } from "@/lib/db/messages";

const MIN_IMPORT_PERIOD_MONTHS = 1;
const MAX_IMPORT_PERIOD_MONTHS = 120;
const MAX_PREVIEW_BYTES = 10 * 1024 * 1024;
const MAX_BASE64URL_LENGTH = Math.ceil(MAX_PREVIEW_BYTES / 3) * 4;
const MESSAGE_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const PREVIEW_TYPES: Record<string, string> = {
  pdf: "application/pdf",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
};

function allParts(part: GmailPart): GmailPart[] {
  return [part, ...(part.parts ?? []).flatMap(allParts)];
}

function encodedFilename(name: string): string {
  return encodeURIComponent(name).replace(
    /['()*]/g,
    (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}

function previewResponse(status: number, error: string): Response {
  return Response.json({ error }, { status, headers: { "Cache-Control": "no-store" } });
}

async function getUserId(request: Request): Promise<string | null> {
  const session = await auth.api.getSession({ headers: request.headers });
  return session?.user.id ?? null;
}

export async function GET(request: Request) {
  const userId = await getUserId(request);
  if (userId === null) return previewResponse(401, "로그인이 필요합니다");

  const params = new URL(request.url).searchParams;
  const messageId = params.get("messageId");
  const rawIndex = params.get("index");
  const index = rawIndex !== null && /^\d+$/.test(rawIndex) ? Number(rawIndex) : NaN;
  if (
    messageId === null ||
    !MESSAGE_ID_PATTERN.test(messageId) ||
    !Number.isSafeInteger(index) ||
    index < 0
  ) {
    return previewResponse(400, "잘못된 요청입니다");
  }

  try {
    const reference = await getGmailAttachmentReference(userId, messageId);
    const filename = reference?.attachmentNames[index];
    if (!reference || !filename) return previewResponse(404, "첨부 파일을 찾을 수 없습니다");

    const extension = filename.slice(filename.lastIndexOf(".") + 1).toLowerCase();
    const contentType = PREVIEW_TYPES[extension];
    if (!contentType) return previewResponse(404, "미리보기를 지원하지 않는 파일입니다");

    const refreshToken = await getGmailRefreshToken(userId, reference.connectionId);
    if (!refreshToken) return previewResponse(404, "첨부 파일을 찾을 수 없습니다");

    const accessToken = await refreshAccessToken(refreshToken);
    const gmail = createGmailApi(accessToken);
    const message = await gmail.getMessage(reference.externalMessageId);
    const part = allParts(message.payload)
      .filter((item) => item.filename)
      .at(index);
    if (part?.filename !== filename || !part.body) {
      return previewResponse(404, "첨부 파일을 찾을 수 없습니다");
    }
    if (part.body.size !== undefined && part.body.size > MAX_PREVIEW_BYTES) {
      return previewResponse(413, "첨부 파일이 너무 큽니다");
    }

    let data = part.body.data;
    let size = part.body.size;
    if (data === undefined && part.body.attachmentId !== undefined) {
      const attachment = await gmail.getAttachment(
        reference.externalMessageId,
        part.body.attachmentId,
      );
      data = attachment.data;
      size = attachment.size ?? size;
    }
    if (size !== undefined && size > MAX_PREVIEW_BYTES) {
      return previewResponse(413, "첨부 파일이 너무 큽니다");
    }
    if (!data) return previewResponse(404, "첨부 파일을 찾을 수 없습니다");
    if (data.length > MAX_BASE64URL_LENGTH) {
      return previewResponse(413, "첨부 파일이 너무 큽니다");
    }

    const bytes = Buffer.from(data, "base64url");
    if (bytes.byteLength > MAX_PREVIEW_BYTES) {
      return previewResponse(413, "첨부 파일이 너무 큽니다");
    }

    return new Response(bytes, {
      headers: {
        "Content-Type": contentType,
        "Content-Disposition": `inline; filename*=UTF-8''${encodedFilename(filename)}`,
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
        "Referrer-Policy": "no-referrer",
      },
    });
  } catch {
    return previewResponse(502, "Gmail 첨부 파일을 불러오지 못했습니다");
  }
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
