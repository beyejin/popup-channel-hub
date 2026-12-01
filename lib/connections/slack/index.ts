// 슬랙 연결의 공개 진입점. ADR 0005, TSD 슬랙.
export {
  SlackApiError,
  SlackRateLimitError,
  createSlackApi,
  isDeadSlackToken,
  slackFailureReason,
  type SlackApi,
} from "./api";
export {
  SLACK_LOOKBACK_DAYS,
  SLACK_REFRESH_WINDOW_SECONDS,
  loadSlackMessages,
  type SlackLoadResult,
  type SlackRefreshTarget,
  type SlackResume,
} from "./load";
export {
  SLACK_USER_SCOPES,
  buildSlackAuthorizeUrl,
  exchangeSlackCode,
  type SlackConnection,
} from "./oauth";
export {
  describeEvent,
  revocationFromEvent,
  signalFromEvent,
  type SlackRevocation,
  type SlackSignalInput,
} from "./events";
export { verifySlackSignature } from "./signature";
