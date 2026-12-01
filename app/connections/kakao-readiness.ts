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
}

/**
 * tools/kakao-reader/extension/manifest.json의 matches와 같아야 한다.
 * 운영 도메인은 카카오 서면 확인(#37) 전까지 넣지 않는다(ADR 0021).
 */
const SUPPORTED_ORIGINS = ["http://localhost:3000", "https://localhost:3000"];

export const KAKAO_SETUP_STEPS = [
  "chrome://extensions에서 개발자 모드를 켜고 tools/kakao-reader/extension 폴더를 압축해제된 확장 프로그램으로 불러옵니다. 표시되는 확장 ID를 복사합니다.",
  "tools/kakao-reader에서 ./install.sh <확장 ID>를 실행해 Chrome의 Native Messaging 호스트로 등록합니다.",
  "시스템 설정 > 개인정보 보호 및 보안 > 손쉬운 사용에서 kakao-reader를 허용합니다. Chrome에도 필요할 수 있으며 확인이 필요합니다. 시험이 끝나면 권한을 철회합니다.",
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

export function kakaoReadiness({ bridgeInstalled, isMac }: ReadinessInput): ReadinessItem[] {
  return [
    {
      id: "extension",
      label: "브라우저 확장",
      status: statusOf(bridgeInstalled),
      text:
        bridgeInstalled === undefined
          ? "확인하는 중입니다."
          : bridgeInstalled
            ? "설치되어 있습니다."
            : "이 페이지에서 확장이 감지되지 않았습니다. 아래 절차로 설치한 뒤 새로고침하세요.",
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
    { id: "running", label: "KakaoTalk 실행", status: "unchecked", text: NOT_CHECKED },
    { id: "accessibility", label: "손쉬운 사용 권한", status: "unchecked", text: NOT_CHECKED },
  ];
}

/** 확장은 localhost:3000(http·https)에서만 동작한다. 다른 출처면 manifest.json에 그 주소를 추가하라고 안내한다 */
export function kakaoOriginNote(origin: string): string | undefined {
  if (SUPPORTED_ORIGINS.includes(origin)) return undefined;
  return `확장은 ${SUPPORTED_ORIGINS.join("·")}에서만 동작합니다. 지금 주소(${origin})에서 쓰려면 extension/manifest.json의 matches에 이 주소를 추가하고 확장을 다시 불러옵니다.`;
}
