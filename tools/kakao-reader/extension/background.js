// 페이지의 읽기 요청을 받아 Mac 보조 프로그램(kakao-reader)을 한 번 실행하고 결과를 돌려준다(ADR 0021).
/* global chrome */

const HOST_NAME = "com.popup_channel_hub.kakao_reader";

async function readKakao() {
  const platform = await chrome.runtime.getPlatformInfo();
  if (platform.os !== "mac") return { ok: false, reason: "not_macos" };
  try {
    return await chrome.runtime.sendNativeMessage(HOST_NAME, { type: "read" });
  } catch {
    // 호스트가 등록되지 않았거나 실행되지 않음
    return { ok: false, reason: "no_extension" };
  }
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  // 이 확장의 content script가 보낸 요청만 받는다.
  if (sender.id !== chrome.runtime.id || message?.type !== "kakao.read") return false;
  void readKakao().then(sendResponse);
  return true;
});
