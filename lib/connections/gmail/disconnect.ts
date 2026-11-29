/**
 * Gmail 연결 해제(TC-S18). Google에 토큰 취소를 요청한 뒤 연결을 지운다.
 * 취소가 실패해도(이미 취소된 토큰 등) 우리 쪽 데이터는 지운다. 연결을 지우면 그 연결의 메시지도 함께 지워진다.
 */
export async function disconnectGmail(input: {
  refreshTokens: string[];
  revoke: (token: string) => Promise<void>;
  deleteConnections: () => Promise<void>;
}): Promise<void> {
  const results = await Promise.allSettled(input.refreshTokens.map((token) => input.revoke(token)));
  if (results.some((result) => result.status === "rejected")) {
    console.error("Gmail 토큰 취소 실패: 연결 데이터는 지웁니다");
  }
  await input.deleteConnections();
}
