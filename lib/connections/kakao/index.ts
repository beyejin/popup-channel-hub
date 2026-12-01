// KakaoTalk Mac 읽기의 공개 진입점. ADR 0019, ADR 0021, TSD 4-3.
export { convertKakaoRead, type KakaoLoadResult } from "./convert";
export {
  KAKAO_HOST_FAILURES,
  kakaoFailureText,
  parseKakaoReadResponse,
  type KakaoFailureReason,
  type KakaoHostFailure,
  type KakaoRawRead,
  type KakaoRawRow,
  type KakaoReadResponse,
} from "./protocol";
