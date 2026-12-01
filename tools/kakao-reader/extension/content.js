// 받은편지함 페이지와 확장 사이의 다리. 같은 출처의 페이지가 보낸 읽기 요청만 전달한다(ADR 0021).
/* global chrome */

const REQUEST_SOURCE = "popup-channel-hub";
const RESPONSE_SOURCE = "popup-channel-hub-extension";

// 확장이 설치되어 있다는 표시. 페이지가 이 값으로 설치 여부를 확인한다.
document.documentElement.dataset.popupKakaoBridge = "1";

let busy = false;

window.addEventListener("message", (event) => {
  const data = event.data;
  if (event.source !== window || event.origin !== window.location.origin) return;
  if (!data || data.source !== REQUEST_SOURCE || data.type !== "kakao.read") return;
  if (typeof data.requestId !== "string" || busy) return;

  busy = true;
  const reply = (response) => {
    busy = false;
    window.postMessage(
      { source: RESPONSE_SOURCE, requestId: data.requestId, response },
      window.location.origin,
    );
  };
  chrome.runtime.sendMessage({ type: "kakao.read" }, (response) => {
    // 확장이 다시 로드되는 등 서비스 워커에 닿지 못한 경우
    if (chrome.runtime.lastError) reply({ ok: false, reason: "no_extension" });
    else reply(response);
  });
});
