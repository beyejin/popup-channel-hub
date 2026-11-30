// 받은편지함을 열 때 슬랙 메시지를 불러온다. 슬랙 메시지는 서버에 저장하지 않으므로(ADR 0005)
// 화면이 열려 있는 동안만 브라우저 메모리에 둔다. 한도에 걸리면 기다렸다가 이어서 불러온다(TC-S31).
import { useEffect, useEffectEvent, useState } from "react";
import type { SlackLoadResult } from "../../lib/connections/slack";
import { defaultContacts, type Contact } from "../../lib/conversations";
import type { ImportBatch, MessageStore } from "../../lib/messages";

export type SlackImportState =
  | { status: "off" }
  | { status: "checking" }
  | { status: "loading"; progress?: SlackLoadResult["progress"] }
  | { status: "waiting"; seconds: number; progress: SlackLoadResult["progress"] }
  | { status: "done"; progress: SlackLoadResult["progress"] }
  | { status: "failed"; reason: SlackFailureReason };

/** reconnect: 토큰 취소·만료·권한 부족이라 다시 연결해야 한다. retry: 네트워크·서버 오류라 다시 시도하면 된다. */
export type SlackFailureReason = "reconnect" | "retry";

/** 불러오기 실패. 서버가 알려 준 원인을 담는다. */
class SlackLoadError extends Error {
  constructor(readonly reason: SlackFailureReason) {
    super(`슬랙 불러오기 실패: ${reason}`);
  }
}

/** 실패 원인을 고른다. 응답을 받지 못한 네트워크 오류는 다시 시도할 수 있다. */
export function failureReasonOf(error: unknown): SlackFailureReason {
  return error instanceof SlackLoadError ? error.reason : "retry";
}

/** 실패 응답 본문에서 원인을 읽는다. 404는 연결이 사라진 경우라 다시 연결해야 한다. */
export function failureReasonFromResponse(status: number, body: unknown): SlackFailureReason {
  if (status === 404) return "reconnect";
  return isRecord(body) && body.reason === "reconnect" ? "reconnect" : "retry";
}

/** 새로 가져온 신원 중 아직 어느 상대에도 없는 것만 상대로 더한다. 사용자가 합친 상대는 그대로 둔다. */
export function addNewContacts(contacts: Contact[], store: MessageStore): Contact[] {
  const known = new Set(contacts.flatMap((contact) => contact.identityIds));
  const added = defaultContacts(store).filter((contact) =>
    contact.identityIds.every((identityId) => !known.has(identityId)),
  );
  return added.length === 0 ? contacts : [...contacts, ...added];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object";
}

function isLoadResult(value: unknown): value is SlackLoadResult {
  if (!isRecord(value) || !isRecord(value.batch) || !isRecord(value.progress)) return false;
  const { batch } = value;
  return (
    Array.isArray(batch.identities) &&
    Array.isArray(batch.conversations) &&
    Array.isArray(batch.messages)
  );
}

async function isSlackConnected(): Promise<boolean> {
  const response = await fetch("/api/connections/slack", { cache: "no-store" });
  if (!response.ok) return false;
  const body: unknown = await response.json();
  return isRecord(body) && body.connected === true;
}

async function loadPage(resume: SlackLoadResult["resume"]): Promise<SlackLoadResult> {
  const response = await fetch("/api/connections/slack/messages", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(resume ? { resume } : {}),
    cache: "no-store",
  });
  if (!response.ok) {
    const body: unknown = await response.json().catch(() => undefined);
    throw new SlackLoadError(failureReasonFromResponse(response.status, body));
  }
  const body: unknown = await response.json();
  if (!isLoadResult(body)) throw new Error("슬랙 응답 형식이 올바르지 않습니다");
  return body;
}

/** 슬랙이 연결되어 있으면 최근 60일을 불러와 배치마다 `onBatch`로 넘긴다. `retry`는 실패 뒤 처음부터 다시 불러온다. */
export function useSlackImport(
  onBatch: (batch: ImportBatch) => void,
  enabled = true,
): { state: SlackImportState; retry: () => void } {
  const [state, setState] = useState<SlackImportState>(
    enabled ? { status: "checking" } : { status: "off" },
  );
  const [attempt, setAttempt] = useState(0);
  const handleBatch = useEffectEvent(onBatch);

  useEffect(() => {
    if (!enabled) return;
    let isActive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;

    async function run(resume?: SlackLoadResult["resume"]): Promise<void> {
      const result = await loadPage(resume);
      if (!isActive) return;
      if (result.batch.messages.length > 0 || result.batch.identities.length > 0) {
        handleBatch(result.batch);
      }
      const next = result.resume;
      if (next === undefined) {
        setState({ status: "done", progress: result.progress });
        return;
      }
      const seconds = result.rateLimited?.retryAfterSeconds ?? 1;
      setState({ status: "waiting", seconds, progress: result.progress });
      timer = setTimeout(() => {
        setState({ status: "loading", progress: result.progress });
        run(next).catch((error: unknown) => {
          if (isActive) setState({ status: "failed", reason: failureReasonOf(error) });
        });
      }, seconds * 1000);
    }

    isSlackConnected()
      .then(async (connected) => {
        if (!isActive) return;
        if (!connected) {
          setState({ status: "off" });
          return;
        }
        setState({ status: "loading" });
        await run();
      })
      .catch((error: unknown) => {
        if (isActive) setState({ status: "failed", reason: failureReasonOf(error) });
      });

    return () => {
      isActive = false;
      clearTimeout(timer);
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

/** 받은편지함 위에 보여 줄 한 줄 상태. 슬랙을 연결하지 않았으면 없다 */
export function slackStatusText(state: SlackImportState): string | undefined {
  const count = (progress?: SlackLoadResult["progress"]) =>
    progress && progress.totalConversations > 0
      ? ` (${String(progress.doneConversations)}/${String(progress.totalConversations)} 대화방)`
      : "";
  switch (state.status) {
    case "off":
      return undefined;
    case "checking":
      return "슬랙 연결 확인 중";
    case "loading":
      return `슬랙 불러오는 중${count(state.progress)}`;
    case "waiting":
      return `슬랙 사용량 한도로 ${String(state.seconds)}초 뒤 이어서 불러옵니다${count(state.progress)} · 불러온 메시지는 현재 화면에만 표시됩니다`;
    case "done":
      return `슬랙 최근 60일 불러옴${count(state.progress)} · 현재 화면에서만 확인할 수 있습니다`;
    case "failed":
      return state.reason === "reconnect"
        ? "슬랙 연결이 끊겼거나 권한이 부족해 메시지를 불러오지 못했습니다. 계정 연동에서 다시 연결해 주세요."
        : "슬랙 메시지를 불러오지 못했습니다. 네트워크를 확인하고 다시 시도해 주세요.";
  }
}
