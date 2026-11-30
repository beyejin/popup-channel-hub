// 프로필 사진 주소는 연동 서비스가 준 값이라 그대로 믿지 않고 https 주소만 화면에 쓴다. TC-S63.

/** 사용자 정보(`user:pass@`)가 없는 https 주소만 돌려준다. 그 밖에는 undefined */
export function safeAvatarUrl(url: string | undefined): string | undefined {
  if (url === undefined) return undefined;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:" || parsed.username !== "" || parsed.password !== "") {
      return undefined;
    }
    return parsed.href;
  } catch {
    return undefined;
  }
}

/** 사진이 없을 때 아바타에 쓰는 첫 글자 */
export function avatarInitial(name: string): string {
  return Array.from(name.replace(/^[#@\s]+/, "")).at(0) ?? "·";
}
