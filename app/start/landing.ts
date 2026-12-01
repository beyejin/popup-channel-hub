/** 로그인 뒤 첫 화면. 이미 채널을 연결했으면 받은편지함, 아니면 계정 연동 화면이다(TC-S90). */
export function landingPath(connectionCount: number): "/inbox" | "/connections" {
  return connectionCount > 0 ? "/inbox" : "/connections";
}
