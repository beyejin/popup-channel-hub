// 슬랙 연결(사용자 토큰)을 서버 메모리에 둔다.
// TODO(예진 A작업): 토큰 암호화 저장 함수(TOKEN_ENCRYPTION_KEY)와 로그인 사용자 ID가 생기면 그쪽으로 바꾼다.
// 그 전에는 브라우저 쿠키의 무작위 연결 키로만 찾는다. 서버를 다시 켜면 연결이 사라진다.
import type { SlackConnection } from "./oauth";

const globalStore = globalThis as typeof globalThis & {
  slackConnections?: Map<string, SlackConnection>;
};
// 개발 서버가 모듈을 다시 읽어도 연결이 남도록 globalThis에 둔다.
const connections = (globalStore.slackConnections ??= new Map<string, SlackConnection>());

export function saveSlackConnection(key: string, connection: SlackConnection): void {
  connections.set(key, connection);
}

export function getSlackConnection(key: string | undefined): SlackConnection | undefined {
  return key ? connections.get(key) : undefined;
}

export function forgetSlackConnection(key: string | undefined): SlackConnection | undefined {
  if (!key) return undefined;
  const connection = connections.get(key);
  connections.delete(key);
  return connection;
}
