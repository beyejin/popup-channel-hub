// 슬랙 연결의 공개 진입점. ADR 0005, TSD 슬랙.
export { SlackApiError, SlackRateLimitError, createSlackApi, type SlackApi } from "./api";
export {
  SLACK_LOOKBACK_DAYS,
  loadSlackMessages,
  type SlackLoadResult,
  type SlackResume,
} from "./load";
export {
  SLACK_USER_SCOPES,
  buildSlackAuthorizeUrl,
  exchangeSlackCode,
  type SlackConnection,
} from "./oauth";
export { verifySlackSignature } from "./signature";
export { forgetSlackConnection, getSlackConnection, saveSlackConnection } from "./tokens";
