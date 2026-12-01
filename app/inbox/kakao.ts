// 받은편지함에서 KakaoTalk을 읽는다. 사용자가 누를 때만 읽고, 본문은 서버로 보내지 않으며(ADR 0019)
// 이 브라우저의 IndexedDB에만 남긴다(새로고침해도 유지). 읽기는 브라우저 확장과 Mac 보조 프로그램이 맡는다(ADR 0021).
import { useEffect, useState } from "react";
import {
  convertKakaoRead,
  kakaoFailureText,
  parseKakaoReadResponse,
  type KakaoFailureReason,
} from "../../lib/connections/kakao";
import type { ImportBatch } from "../../lib/messages";
import { convertKakaoExport } from "../../lib/connections/kakao/export";
import { loadKakaoStore, saveKakaoBatch } from "./kakaoStore";

export type KakaoImportState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "done"; roomTitle: string; count: number; skipped: number; assumedToday?: boolean }
  | { status: "failed"; reason: KakaoFailureReason };

/** 보조 프로그램(kakao-reader --serve)이 이 Mac의 127.0.0.1에서만 받는 주소. 브라우저 확장은 쓰지 않는다(ADR 0021) */
const HELPER_URL = "http://127.0.0.1:47831";
const HELPER_HEADERS = { "X-Popup-Read": "1" };
// 단체방처럼 행이 많으면 읽는 데 10초를 넘는다(행 98개에 13초). 여유를 둔다.
const READ_TIMEOUT_MS = 60_000;

type ReadOutcome =
  | { ok: true; read: Parameters<typeof convertKakaoRead>[0] }
  | { ok: false; reason: KakaoFailureReason };

async function callHelper(path: string, init: RequestInit, timeoutMs: number): Promise<Response> {
  return fetch(`${HELPER_URL}${path}`, {
    ...init,
    headers: HELPER_HEADERS,
    cache: "no-store",
    signal: AbortSignal.timeout(timeoutMs),
  });
}

/** 보조 프로그램이 실행 중인지. 읽기를 요청하지 않고 응답 여부만 확인한다 */
export async function pingKakaoHelper(): Promise<boolean> {
  try {
    return (await callHelper("/ping", { method: "GET" }, 2_000)).ok;
  } catch {
    return false;
  }
}

/** 보조 프로그램에 읽기를 요청한다. 연결하지 못하거나 응답이 없으면 사유와 함께 실패한다 */
export async function requestKakaoRead(timeoutMs = READ_TIMEOUT_MS): Promise<ReadOutcome> {
  let response: Response;
  try {
    response = await callHelper("/read", { method: "POST" }, timeoutMs);
  } catch (error) {
    const timedOut = error instanceof DOMException && error.name === "TimeoutError";
    return { ok: false, reason: timedOut ? "timeout" : "no_extension" };
  }
  if (!response.ok) return { ok: false, reason: "no_extension" };
  const parsed = parseKakaoReadResponse(await response.json().catch(() => undefined));
  return parsed ?? { ok: false, reason: "bad_response" };
}

/** `read`를 부르면 열려 있는 KakaoTalk 대화방을 한 번 읽어 `onBatch`로 넘긴다. 실패해도 이미 읽은 메시지는 그대로 둔다. */
export function useKakaoImport(
  onBatch: (batch: ImportBatch) => void,
  persist = false,
): {
  state: KakaoImportState;
  read: () => void;
  /** KakaoTalk '대화 내보내기' 텍스트를 가져온다. 확장 없이 쓸 수 있다 */
  importExport: (raw: string, roomTitle: string, myName: string) => void;
} {
  const [state, setState] = useState<KakaoImportState>({ status: "idle" });

  // 미리보기가 아니면 이 브라우저에 남겨 둔 메시지를 처음 한 번 불러온다.
  useEffect(() => {
    if (!persist) return;
    void loadKakaoStore().then((saved) => {
      if (saved) onBatch(saved);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [persist]);

  const read = () => {
    if (state.status === "loading") return;
    setState({ status: "loading" });
    void requestKakaoRead().then((outcome) => {
      if (!outcome.ok) {
        setState({ status: "failed", reason: outcome.reason });
        return;
      }
      const { batch, skipped, assumedToday } = convertKakaoRead(outcome.read);
      if (batch.messages.length > 0) {
        onBatch(batch);
        if (persist) void saveKakaoBatch(batch);
      }
      setState({
        status: "done",
        roomTitle: outcome.read.roomTitle,
        count: batch.messages.length,
        skipped,
        ...(assumedToday ? { assumedToday } : {}),
      });
    });
  };

  const importExport = (raw: string, roomTitle: string, myName: string) => {
    const { batch, skipped } = convertKakaoExport(raw, roomTitle, myName);
    if (batch.messages.length > 0) {
      onBatch(batch);
      if (persist) void saveKakaoBatch(batch);
    }
    setState({
      status: "done",
      roomTitle: roomTitle.trim(),
      count: batch.messages.length,
      skipped,
    });
  };

  return { state, read, importExport };
}

/** 받은편지함 위에 보여 줄 한 줄 상태. `hasMessages`는 이미 읽은 KakaoTalk 메시지가 화면에 있는지 */
export function kakaoStatusText(state: KakaoImportState, hasMessages: boolean): string | undefined {
  switch (state.status) {
    case "idle":
      return undefined;
    case "loading":
      return "KakaoTalk 읽는 중";
    case "done": {
      if (state.count === 0) {
        return `KakaoTalk '${state.roomTitle}' 대화에서 읽을 수 있는 메시지를 찾지 못했습니다.`;
      }
      const skipped =
        state.skipped > 0
          ? ` 날짜나 시각을 알 수 없는 ${String(state.skipped)}개는 제외했습니다.`
          : "";
      const assumed = state.assumedToday
        ? " 화면에 날짜 구분선이 없어 오늘 대화로 표시했습니다."
        : "";
      return `KakaoTalk '${state.roomTitle}' 대화 ${String(state.count)}개를 읽었습니다.${skipped}${assumed} 서버로 보내지 않고 이 브라우저에만 저장합니다.`;
    }
    case "failed":
      return `${kakaoFailureText(state.reason)}${hasMessages ? " 이미 읽은 메시지는 그대로 볼 수 있습니다." : ""}`;
  }
}
