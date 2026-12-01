"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { pingKakaoHelper } from "../inbox/kakao";
import {
  KAKAO_SETUP_STEPS,
  isMacUserAgent,
  kakaoOriginNote,
  kakaoReadiness,
  type ReadinessStatus,
} from "./kakao-readiness";

const STATUS_LABEL: Record<ReadinessStatus, string> = {
  ready: "준비됨",
  missing: "필요",
  unchecked: "확인 전",
};

const noSubscribe = () => () => undefined;

/** 서버 렌더에서는 undefined, 브라우저에서는 확장·Mac 여부. 읽기를 요청하지 않고 연결 상태도 바꾸지 않는다 */
function useBrowserReadiness() {
  const [bridgeInstalled, setBridgeInstalled] = useState<boolean>();
  useEffect(() => {
    void pingKakaoHelper().then(setBridgeInstalled);
  }, []);
  const isMac = useSyncExternalStore(
    noSubscribe,
    () => isMacUserAgent(navigator.userAgent),
    () => undefined,
  );
  const origin = useSyncExternalStore(
    noSubscribe,
    () => window.location.origin,
    () => undefined,
  );
  return { bridgeInstalled, isMac, origin };
}

export function KakaoReadiness() {
  const { bridgeInstalled, isMac, origin } = useBrowserReadiness();
  const items = kakaoReadiness({ bridgeInstalled, isMac });
  const originNote = origin === undefined ? undefined : kakaoOriginNote(origin);
  return (
    <div className="kakao-readiness">
      <dl className="sheet-details" aria-label="카카오톡 준비 상태">
        {items.map((item) => (
          <div className="sheet-detail kakao-check" key={item.id}>
            <dt>{item.label}</dt>
            <dd>
              <strong className={`kakao-check-${item.status}`}>{STATUS_LABEL[item.status]}</strong>{" "}
              {item.text}
            </dd>
          </div>
        ))}
      </dl>
      {originNote && <p className="sheet-note is-warning">{originNote}</p>}
      <details className="kakao-setup">
        <summary>설치 절차</summary>
        <ol>
          {KAKAO_SETUP_STEPS.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
      </details>
    </div>
  );
}
