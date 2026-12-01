// Mac 보조 프로그램(kakao-reader)이 KakaoTalk 접근성 트리에서 읽어 브라우저 확장을 거쳐 주는 응답 형식.
// 본문은 서버로 보내지 않으므로 이 모듈은 브라우저에서만 쓰인다(ADR 0019, ADR 0021).

/** 보조 프로그램이 읽기 전에 확인하는 조건. TC-F10 */
export const KAKAO_HOST_FAILURES = [
  "not_macos",
  "not_running",
  "no_permission",
  "no_chat_window",
] as const;
export type KakaoHostFailure = (typeof KAKAO_HOST_FAILURES)[number];

/** 화면에서 구분하는 실패 사유. 확장이 없거나 응답이 없는 경우를 더한다 */
export type KakaoFailureReason = KakaoHostFailure | "no_extension" | "timeout" | "bad_response";

/**
 * 접근성 트리의 메시지 행 하나. `texts`는 행 안의 텍스트를 화면 순서대로 담는다.
 * 발신자·본문·시각은 이름 있는 필드가 아니라 텍스트 순서로만 구분할 수 있다.
 */
export interface KakaoRawRow {
  texts: string[];
  /** 행 안 텍스트 영역의 가로 위치와 너비(대화 영역 왼쪽 기준, px). 방향 추정에만 쓴다 */
  x?: number;
  width?: number;
}

export interface KakaoRawRead {
  /** 대화방 창의 제목 */
  roomTitle: string;
  /** 메시지 목록 영역의 너비(px) */
  areaWidth?: number;
  rows: KakaoRawRow[];
}

export type KakaoReadResponse =
  { ok: true; read: KakaoRawRead } | { ok: false; reason: KakaoHostFailure | "no_extension" };

const MAX_ROWS = 2000;

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object";
}

function optionalNumber(value: unknown): { ok: boolean; value?: number } {
  if (value === undefined) return { ok: true };
  return typeof value === "number" && Number.isFinite(value) ? { ok: true, value } : { ok: false };
}

function parseRow(value: unknown): KakaoRawRow | undefined {
  if (!isRecord(value) || !Array.isArray(value.texts)) return undefined;
  if (!value.texts.every((text): text is string => typeof text === "string")) return undefined;
  const x = optionalNumber(value.x);
  const width = optionalNumber(value.width);
  if (!x.ok || !width.ok) return undefined;
  return {
    texts: value.texts,
    ...(x.value !== undefined ? { x: x.value } : {}),
    ...(width.value !== undefined ? { width: width.value } : {}),
  };
}

// "no_extension"은 확장이 보조 프로그램에 연결하지 못했을 때 확장이 직접 돌려준다.
function isFailureReason(value: unknown): value is KakaoHostFailure | "no_extension" {
  return value === "no_extension" || KAKAO_HOST_FAILURES.some((reason) => reason === value);
}

/** 확장이 준 값을 검사해 올바른 응답만 돌려준다. 형식이 다르면 undefined */
export function parseKakaoReadResponse(value: unknown): KakaoReadResponse | undefined {
  if (!isRecord(value)) return undefined;
  if (value.ok === false) {
    return isFailureReason(value.reason) ? { ok: false, reason: value.reason } : undefined;
  }
  if (value.ok !== true || !isRecord(value.read)) return undefined;
  const { roomTitle, areaWidth, rows } = value.read;
  const area = optionalNumber(areaWidth);
  if (typeof roomTitle !== "string" || !area.ok || !Array.isArray(rows) || rows.length > MAX_ROWS) {
    return undefined;
  }
  const parsed = rows.map(parseRow);
  if (parsed.some((row) => row === undefined)) return undefined;
  return {
    ok: true,
    read: {
      roomTitle,
      ...(area.value !== undefined ? { areaWidth: area.value } : {}),
      rows: parsed.flatMap((row) => row ?? []),
    },
  };
}

/** 사용자에게 보여 줄 실패 안내. 필요한 조건과 다음 행동을 알려 준다 */
export function kakaoFailureText(reason: KakaoFailureReason): string {
  switch (reason) {
    case "not_macos":
      return "KakaoTalk 읽기는 Mac에서만 쓸 수 있습니다.";
    case "not_running":
      return "KakaoTalk 앱이 실행 중이 아닙니다. 앱을 열고 대화방을 연 뒤 다시 시도해 주세요.";
    case "no_permission":
      return "손쉬운 사용 권한이 없습니다. 시스템 설정 > 개인정보 보호 및 보안 > 손쉬운 사용에서 kakao-reader를 허용한 뒤 다시 시도해 주세요.";
    case "no_chat_window":
      return "열려 있는 대화방 창을 찾지 못했습니다. KakaoTalk에서 읽을 대화방을 연 뒤 다시 시도해 주세요.";
    case "no_extension":
      return "브라우저 확장이 연결되지 않았습니다. 확장과 보조 프로그램을 설치했는지 확인해 주세요.";
    case "timeout":
      return "KakaoTalk에서 응답이 없습니다. 잠시 뒤 다시 시도해 주세요.";
    case "bad_response":
      return "보조 프로그램의 응답을 이해하지 못했습니다. 확장과 보조 프로그램을 최신으로 설치했는지 확인해 주세요.";
  }
}
