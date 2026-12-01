"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import {
  kakaoStatusText,
  pingKakaoHelper,
  requestKakaoRead,
  type KakaoImportState,
} from "../inbox/kakao";
import { saveKakaoBatch } from "../inbox/kakaoStore";
import { convertKakaoRead } from "../../lib/connections/kakao";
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

function lastReadOf(state: KakaoImportState) {
  if (state.status === "done") return "done";
  if (state.status !== "failed") return undefined;
  if (state.reason === "not_running" || state.reason === "no_permission") return state.reason;
  return "other_failure";
}

/** `canRead`가 true면 이 창에서 KakaoTalk을 한 번 읽어 이 브라우저에 저장하고 받은편지함으로 이동한다 */
export function KakaoReadiness({ canRead = false }: { canRead?: boolean }) {
  const router = useRouter();
  const { bridgeInstalled, isMac, origin } = useBrowserReadiness();
  const [read, setRead] = useState<KakaoImportState>({ status: "idle" });
  const items = kakaoReadiness({ bridgeInstalled, isMac, lastRead: lastReadOf(read) });
  const readStatus = kakaoStatusText(read, false);
  const readNow = async () => {
    setRead({ status: "loading" });
    const outcome = await requestKakaoRead();
    if (!outcome.ok) {
      setRead({ status: "failed", reason: outcome.reason });
      return;
    }
    const { batch, skipped, assumedToday } = convertKakaoRead(outcome.read);
    if (batch.messages.length > 0) await saveKakaoBatch(batch);
    setRead({
      status: "done",
      roomTitle: outcome.read.roomTitle,
      count: batch.messages.length,
      skipped,
      ...(assumedToday ? { assumedToday } : {}),
    });
    if (batch.messages.length > 0) router.push("/inbox");
  };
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
      {canRead && (
        <>
          <button
            className="sync-action"
            type="button"
            disabled={read.status === "loading"}
            onClick={() => {
              void readNow();
            }}
          >
            {read.status === "loading" ? "읽는 중" : "열려 있는 KakaoTalk 대화방 읽기"}
          </button>
          {readStatus && (
            <p className="sheet-note" role={read.status === "failed" ? "alert" : "status"}>
              {readStatus}
            </p>
          )}
        </>
      )}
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
