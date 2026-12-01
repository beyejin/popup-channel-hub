/**
 * 계정 탈퇴(TC-S77). 채널 토큰 취소를 모두 시도한 뒤 데이터를 지운다.
 * 취소가 실패해도(이미 취소된 토큰 등) 우리 쪽 데이터는 지운다.
 */
export async function deleteAccount(input: {
  revokers: (() => Promise<void>)[];
  deleteData: () => Promise<void>;
}): Promise<void> {
  const results = await Promise.allSettled(input.revokers.map((revoke) => revoke()));
  if (results.some((result) => result.status === "rejected")) {
    console.error("채널 토큰 취소 실패: 계정 데이터는 지웁니다");
  }
  await input.deleteData();
}
