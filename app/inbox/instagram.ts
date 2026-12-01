// 받은편지함을 열 때 Instagram DM을 불러온다. 메시지는 서버에 저장하지 않으므로(ADR 0019)
// 화면이 열려 있는 동안만 브라우저 메모리에 둔다. 대화별 최신 20개만 있고 배경 동기화는 없다.
import { useEffect, useEffectEvent, useState } from "react";
import type { InstagramLoadResult } from "../../lib/connections/instagram";
import type { ImportBatch } from "../../lib/messages";
import { failureReasonFromResponse, type SlackFailureReason } from "./slack";

export type InstagramImportState =
  | { status: "off" }
  | { status: "checking" }
  | { status: "loading" }
  | { status: "done"; progress: InstagramLoadResult["progress"]; truncated: boolean }
  | { status: "failed"; reason: InstagramFailureReason };

export type InstagramFailureReason = SlackFailureReason | "messages_disabled";

class InstagramLoadError extends Error {
  constructor(readonly reason: InstagramFailureReason) {
    super(`Instagram 불러오기 실패: ${reason}`);
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object";
}

function isLoadResult(value: unknown): value is InstagramLoadResult {
  if (!isRecord(value) || !isRecord(value.batch) || !isRecord(value.progress)) return false;
  const { batch } = value;
  return (
    Array.isArray(batch.identities) &&
    Array.isArray(batch.conversations) &&
    Array.isArray(batch.messages) &&
    typeof value.truncated === "boolean"
  );
}

/** 실패 원인을 고른다. 응답을 받지 못한 네트워크 오류는 다시 시도할 수 있다. */
export function instagramFailureReasonOf(error: unknown): InstagramFailureReason {
  return error instanceof InstagramLoadError ? error.reason : "retry";
}

function instagramFailureReasonFromResponse(status: number, body: unknown): InstagramFailureReason {
  if (isRecord(body) && body.reason === "messages_disabled") return "messages_disabled";
  return failureReasonFromResponse(status, body);
}

export async function isInstagramConnected(): Promise<boolean> {
  const response = await fetch("/api/connections/instagram", { cache: "no-store" });
  if (!response.ok) {
    const body: unknown = await response.json().catch(() => undefined);
    throw new InstagramLoadError(instagramFailureReasonFromResponse(response.status, body));
  }
  const body: unknown = await response.json();
  if (!isRecord(body) || typeof body.connected !== "boolean")
    throw new Error("Instagram 연결 상태 응답 형식이 올바르지 않습니다");
  return body.connected;
}

async function loadMessages(): Promise<InstagramLoadResult> {
  const response = await fetch("/api/connections/instagram/messages", {
    method: "POST",
    cache: "no-store",
  });
  if (!response.ok) {
    const body: unknown = await response.json().catch(() => undefined);
    throw new InstagramLoadError(instagramFailureReasonFromResponse(response.status, body));
  }
  const body: unknown = await response.json();
  if (!isLoadResult(body)) throw new Error("Instagram 응답 형식이 올바르지 않습니다");
  return body;
}

/** Instagram이 연결되어 있으면 대화별 최신 20개를 불러와 `onBatch`로 넘긴다. `retry`는 처음부터 다시 불러온다. */
export function useInstagramImport(
  onBatch: (batch: ImportBatch) => void,
  enabled = true,
): { state: InstagramImportState; retry: () => void } {
  const [state, setState] = useState<InstagramImportState>(
    enabled ? { status: "checking" } : { status: "off" },
  );
  const [attempt, setAttempt] = useState(0);
  const handleBatch = useEffectEvent(onBatch);

  useEffect(() => {
    if (!enabled) return;
    let isActive = true;
    // 정리 함수가 바꾸는 값이라 await 뒤에도 최신 값을 읽도록 함수로 확인한다.
    const stopped = () => !isActive;
    isInstagramConnected()
      .then(async (connected) => {
        if (stopped()) return;
        if (!connected) {
          setState({ status: "off" });
          return;
        }
        setState({ status: "loading" });
        const result = await loadMessages();
        if (stopped()) return;
        if (result.batch.messages.length > 0 || result.batch.identities.length > 0) {
          handleBatch(result.batch);
        }
        setState({ status: "done", progress: result.progress, truncated: result.truncated });
      })
      .catch((error: unknown) => {
        if (isActive) setState({ status: "failed", reason: instagramFailureReasonOf(error) });
      });
    return () => {
      isActive = false;
    };
  }, [enabled, attempt]);

  return {
    state,
    retry: () => {
      setState({ status: "checking" });
      setAttempt((count) => count + 1);
    },
  };
}

/** 받은편지함 위에 보여 줄 한 줄 상태. Instagram을 연결하지 않았으면 없다 */
export function instagramStatusText(state: InstagramImportState): string | undefined {
  switch (state.status) {
    case "off":
      return undefined;
    case "checking":
      return "Instagram 연결 확인 중";
    case "loading":
      return "Instagram 불러오는 중";
    case "done": {
      const count =
        state.progress.totalConversations > 0
          ? ` (${String(state.progress.doneConversations)}/${String(state.progress.totalConversations)} 대화)`
          : "";
      return state.truncated
        ? `Instagram 사용량 한도로 일부 대화만 불러왔습니다${count} · 잠시 뒤 다시 시도해 주세요`
        : `Instagram 대화별 최신 20개 불러옴${count} · 현재 화면에서만 확인할 수 있습니다`;
    }
    case "failed":
      if (state.reason === "messages_disabled")
        return "Instagram 앱에서 설정 및 활동 > 메시지 및 스토리 답장 > 메시지 관리 > 연결된 도구 > 메시지 접근 허용을 켠 뒤 받은편지함을 새로고침해 주세요.";
      return state.reason === "reconnect"
        ? "Instagram 연결이 끊겼거나 만료되어 메시지를 불러오지 못했습니다. 계정 연동에서 다시 연결해 주세요."
        : "Instagram 메시지를 불러오지 못했습니다. 네트워크를 확인하고 다시 시도해 주세요.";
  }
}
