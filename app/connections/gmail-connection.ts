// `GET /api/connections` 응답에서 Gmail 연결 정보를 읽고, 기간 변경 API 응답을 안내 문구로 바꾼다. TC-S52.

export const PERIOD_OPTIONS = [1, 3, 6, 12, 24, 36, 60, 120] as const;
export const DEFAULT_PERIOD_MONTHS = 3;

export interface GmailConnection {
  id: string;
  account?: string;
  /** `connected`·`importing`·`done`·`failed`. 가져오기가 끝나면 `done`이다 */
  status: string;
  periodMonths: number;
  failureKind?: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object";
}

/** 연결 목록에서 Gmail 연결 하나를 찾는다. 가져오는 중·끝남·실패도 연결된 상태다. 없으면 undefined */
export function findGmailConnection(body: unknown): GmailConnection | undefined {
  if (!isRecord(body) || !Array.isArray(body.connections)) throw new Error("연결 목록 형식 오류");
  const item = body.connections
    .filter(isRecord)
    .find((connection) => connection.channel === "gmail" && typeof connection.id === "string");
  if (item === undefined || typeof item.id !== "string") return undefined;
  const months = item.importPeriodMonths;
  return {
    id: item.id,
    account: typeof item.account === "string" ? item.account : undefined,
    status: typeof item.status === "string" ? item.status : "connected",
    periodMonths:
      typeof months === "number" && Number.isInteger(months) ? months : DEFAULT_PERIOD_MONTHS,
    failureKind: typeof item.importFailureKind === "string" ? item.importFailureKind : undefined,
  };
}

/** 선택 목록에 쓸 기간. 저장된 값이 기본 목록에 없으면 함께 보여 준다 */
export function periodChoices(current: number): number[] {
  const choices: number[] = [...PERIOD_OPTIONS];
  if (!choices.includes(current)) choices.push(current);
  return choices.sort((a, b) => a - b);
}

export function periodLabel(months: number): string {
  if (months % 12 === 0) return `${String(months / 12)}년`;
  return `${String(months)}개월`;
}

/**
 * 연결은 있지만 사용자가 조치해야 하는 상태(TC-S82).
 * `reauth`는 다시 연결, `retry`는 자동 재시도를 모두 써 다시 시도해야 한다. 자동 재시도 중이면 undefined
 */
export function gmailAttention(connection: GmailConnection): "reauth" | "retry" | undefined {
  if (connection.failureKind === "reauth_required") return "reauth";
  if (connection.status === "failed" && connection.failureKind === "retry_exhausted") {
    return "retry";
  }
  return undefined;
}

/** 가져오는 상태에 대한 안내. 안내할 것이 없으면 undefined */
export function importNotice(connection: GmailConnection): string | undefined {
  if (connection.failureKind === "reauth_required") {
    return "권한이 만료되었습니다. 연결을 해제한 뒤 다시 연결해 주세요.";
  }
  if (connection.status === "importing") return "메일을 가져오는 중입니다.";
  if (connection.status === "failed") {
    return connection.failureKind === "retry_exhausted"
      ? "메일을 가져오지 못했습니다. 잠시 뒤 다시 시도해 주세요."
      : "메일을 가져오지 못해 자동으로 다시 시도합니다.";
  }
  return undefined;
}

export type PeriodSaveResult = { ok: true; message: string } | { ok: false; message: string };

/** 기간 변경 API(`PATCH /api/connections/gmail`)의 응답을 화면 문구로 바꾼다 */
export function periodSaveResult(status: number, code: unknown): PeriodSaveResult {
  if (status === 200) {
    return {
      ok: true,
      message: "기간을 저장했습니다. 이미 가져온 메일은 그대로 두고 새 기간으로 이어서 가져옵니다.",
    };
  }
  if (status === 409 && code === "IMPORT_IN_PROGRESS") {
    return { ok: false, message: "메일을 가져오는 중입니다. 끝난 뒤에 기간을 바꿔 주세요." };
  }
  if (status === 409 && code === "REAUTH_REQUIRED") {
    return { ok: false, message: "Gmail을 다시 연결한 뒤 기간을 바꿔 주세요." };
  }
  if (status === 401) return { ok: false, message: "로그인이 필요합니다. 다시 로그인해 주세요." };
  if (status === 404) return { ok: false, message: "연결을 찾을 수 없습니다. 새로고침해 주세요." };
  return { ok: false, message: "기간을 저장하지 못했습니다. 다시 시도해 주세요." };
}
