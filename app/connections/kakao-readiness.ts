// 카카오톡 연동 창에 보여 줄 설치·준비 상태. 연결 상태를 바꾸거나 읽기를 시작하지 않는다. TC-S44, ADR 0021.

export type ReadinessStatus = "ready" | "missing" | "unchecked";

export interface ReadinessItem {
  id: "extension" | "mac" | "running" | "accessibility";
  label: string;
  status: ReadinessStatus;
  text: string;
}

/** 브라우저에서 읽은 값. 서버 렌더처럼 알 수 없으면 undefined */
export interface ReadinessInput {
  bridgeInstalled: boolean | undefined;
  isMac: boolean | undefined;
  /** 이 창에서 읽어 본 결과. 읽기 전에는 undefined */
  lastRead?: "done" | "not_running" | "no_permission" | "other_failure";
}

/**
 * 보조 프로그램이 기본으로 허용하는 출처. tools/kakao-reader/Sources/kakao-reader/main.swift의 allowedOrigins와 같아야 한다.
 * 운영 도메인은 카카오 서면 확인(#37) 전까지 넣지 않는다(ADR 0021).
 */
const SUPPORTED_ORIGINS = ["http://localhost:3000", "https://localhost:3000"];

export const KAKAO_SETUP_STEPS = [
  "tools/kakao-reader에서 ./install.sh를 실행합니다. 보조 프로그램을 빌드해 설치하고 로그인할 때마다 자동으로 실행되게 등록합니다. 브라우저 확장은 필요 없습니다.",
  "시스템 설정 > 개인정보 보호 및 보안 > 손쉬운 사용에서 kakao-reader를 허용합니다. 이 허용은 macOS가 사용자에게만 받을 수 있습니다. 시험이 끝나면 권한을 철회합니다.",
];

export function isMacUserAgent(userAgent: string): boolean {
  return userAgent.includes("Macintosh") && !/iPhone|iPad|iPod/.test(userAgent);
}

const NOT_CHECKED =
  "읽기를 시작하지 않으므로 여기서는 확인하지 않습니다. 받은편지함에서 읽을 때 확인합니다.";

function statusOf(value: boolean | undefined): ReadinessStatus {
  if (value === undefined) return "unchecked";
  return value ? "ready" : "missing";
}

export function kakaoReadiness({
  bridgeInstalled,
  isMac,
  lastRead,
}: ReadinessInput): ReadinessItem[] {
  return [
    {
      id: "extension",
      label: "보조 프로그램",
      status: statusOf(bridgeInstalled),
      text:
        bridgeInstalled === undefined
          ? "확인하는 중입니다."
          : bridgeInstalled
            ? "설치되어 있습니다."
            : "보조 프로그램에 연결하지 못했습니다. 아래 절차로 설치하고 실행한 뒤 새로고침하세요.",
    },
    {
      id: "mac",
      label: "Mac",
      status: statusOf(isMac),
      text:
        isMac === undefined
          ? "확인하는 중입니다."
          : isMac
            ? "Mac입니다."
            : "Mac에서만 읽을 수 있습니다.",
    },
    lastRead === undefined || lastRead === "other_failure"
      ? { id: "running", label: "KakaoTalk 실행", status: "unchecked", text: NOT_CHECKED }
      : lastRead === "not_running"
        ? {
            id: "running",
            label: "KakaoTalk 실행",
            status: "missing",
            text: "KakaoTalk이 실행 중이 아닙니다. 실행하고 대화방을 연 뒤 다시 읽어 주세요.",
          }
        : { id: "running", label: "KakaoTalk 실행", status: "ready", text: "실행 중입니다." },
    lastRead === undefined || lastRead === "other_failure" || lastRead === "not_running"
      ? { id: "accessibility", label: "손쉬운 사용 권한", status: "unchecked", text: NOT_CHECKED }
      : lastRead === "no_permission"
        ? {
            id: "accessibility",
            label: "손쉬운 사용 권한",
            status: "missing",
            text: "권한이 없습니다. 시스템 설정 > 손쉬운 사용에서 kakao-reader를 허용해 주세요.",
          }
        : {
            id: "accessibility",
            label: "손쉬운 사용 권한",
            status: "ready",
            text: "허용되어 있습니다.",
          },
  ];
}

/** 보조 프로그램은 localhost:3000(http·https)만 허용한다. 다른 출처면 --origin으로 그 주소를 추가하라고 안내한다 */
export function kakaoOriginNote(origin: string): string | undefined {
  if (SUPPORTED_ORIGINS.includes(origin)) return undefined;
  return `보조 프로그램은 ${SUPPORTED_ORIGINS.join("·")}만 허용합니다. 지금 주소(${origin})에서 쓰려면 보조 프로그램을 --origin ${origin} 옵션으로 실행합니다.`;
}
