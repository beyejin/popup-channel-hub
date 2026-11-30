import { ContactConflictError, ContactNotFoundError } from "@/lib/db/contacts";

export function response(data: unknown, status = 200): Response {
  return Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
}

export function isUuid(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
  );
}

export function contactError(error: unknown): Response {
  if (error instanceof ContactNotFoundError)
    return response({ error: { code: "NOT_FOUND", message: "상대를 찾을 수 없습니다" } }, 404);
  if (error instanceof ContactConflictError)
    return response(
      { error: { code: "CONFLICT", message: "현재 상태에서는 변경할 수 없습니다" } },
      409,
    );
  console.error("상대 변경 실패:", error instanceof Error ? error.name : "알 수 없는 오류");
  return response(
    { error: { code: "INTERNAL_ERROR", message: "상대 정보를 변경하지 못했습니다" } },
    500,
  );
}
