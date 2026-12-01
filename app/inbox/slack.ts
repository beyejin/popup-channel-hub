// 받은편지함을 열 때 슬랙 메시지를 불러온다. 슬랙 메시지는 서버에 저장하지 않으므로(ADR 0005)
// 화면이 열려 있는 동안만 브라우저 메모리에 둔다. 한도에 걸리면 기다렸다가 이어서 불러온다(TC-S31).
import { useEffect, useEffectEvent, useState } from "react";
import type { SlackLoadResult, SlackRefreshTarget } from "../../lib/connections/slack";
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

/** 실패 응답 본문에서 원인을 읽는다. 로그인 만료나 연결 삭제 시 다시 연결해야 한다. */
export function failureReasonFromResponse(status: number, body: unknown): SlackFailureReason {
  if (status === 401 || status === 404) return "reconnect";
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

export async function isSlackConnected(): Promise<boolean> {
  const response = await fetch("/api/connections/slack", { cache: "no-store" });
  if (!response.ok) {
    const body: unknown = await response.json().catch(() => undefined);
    throw new SlackLoadError(failureReasonFromResponse(response.status, body));
  }
  const body: unknown = await response.json();
  if (!isRecord(body) || typeof body.connected !== "boolean")
    throw new Error("슬랙 연결 상태 응답 형식이 올바르지 않습니다");
  return body.connected;
}

async function loadPage(
  resume: SlackLoadResult["resume"],
  refresh?: SlackRefreshTarget[],
): Promise<SlackLoadResult> {
  const response = await fetch("/api/connections/slack/messages", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...(resume ? { resume } : {}), ...(refresh ? { refresh } : {}) }),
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

/** 새 메시지 신호를 확인하는 간격. 화면이 보이는 동안만 확인한다(ADR 0018) */
export const SIGNAL_POLL_MS = 15_000;
/** 이 시간 넘게 확인하지 못했으면 신호가 지워졌을 수 있어 처음부터 다시 불러온다 */
export const SIGNAL_STALE_MS = 8 * 60 * 1000;

/** 신호 조회 응답을 읽는다. 형식이 다르면 오류다. */
export function parseSignals(body: unknown): { last: number; targets: SlackRefreshTarget[] } {
  if (!isRecord(body) || typeof body.last !== "number" || !Array.isArray(body.targets)) {
    throw new Error("슬랙 신호 응답 형식이 올바르지 않습니다");
  }
  const targets = body.targets.filter(isRecord).flatMap((item): SlackRefreshTarget[] =>
    typeof item.channel === "string"
      ? [
          {
            channel: item.channel,
            ...(typeof item.threadTs === "string" ? { threadTs: item.threadTs } : {}),
          },
        ]
      : [],
  );
  return { last: body.last, targets };
}

async function fetchSignals(after?: number) {
  const query = after === undefined ? "" : `?after=${String(after)}`;
  const response = await fetch(`/api/connections/slack/signals${query}`, { cache: "no-store" });
  if (!response.ok) {
    const body: unknown = await response.json().catch(() => undefined);
    throw new SlackLoadError(failureReasonFromResponse(response.status, body));
  }
  return parseSignals(await response.json());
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
    let pollTimer: ReturnType<typeof setTimeout> | undefined;
    let after: number | undefined;
    let lastChecked = Date.now();
    let polling = false;
    // 정리 함수가 바꾸는 값이라 await 뒤에도 최신 값을 읽도록 함수로 확인한다.
    const stopped = () => !isActive;

    // 새 메시지가 온 대화만 다시 불러온다. 한도에 걸리면 기다렸다가 이어서 받는다(TC-S69).
    async function refresh(targets: SlackRefreshTarget[]): Promise<void> {
      let result = await loadPage(undefined, targets);
      for (;;) {
        if (!isActive) return;
        if (result.batch.messages.length > 0 || result.batch.identities.length > 0) {
          handleBatch(result.batch);
        }
        if (result.resume === undefined) return;
        await new Promise((resolve) => {
          pollTimer = setTimeout(resolve, (result.rateLimited?.retryAfterSeconds ?? 1) * 1000);
        });
        if (stopped()) return;
        result = await loadPage(result.resume);
      }
    }

    function scheduleCheck(delay = SIGNAL_POLL_MS) {
      clearTimeout(pollTimer);
      pollTimer = setTimeout(() => {
        void check();
      }, delay);
    }

    // 화면이 보일 때만 신호를 확인한다. 오래 숨어 있었으면 신호가 지워졌을 수 있어 처음부터 다시 불러온다.
    async function check(): Promise<void> {
      if (!isActive || polling) return;
      if (document.hidden) {
        scheduleCheck();
        return;
      }
      if (Date.now() - lastChecked > SIGNAL_STALE_MS) {
        setState({ status: "checking" });
        setAttempt((count) => count + 1);
        return;
      }
      polling = true;
      try {
        const signals = await fetchSignals(after);
        if (signals.targets.length > 0) await refresh(signals.targets);
        after = signals.last;
        lastChecked = Date.now();
      } catch (error) {
        // 일시 오류는 다음 확인 때 다시 시도한다. 연결이 끊겼으면 안내하고 멈춘다.
        if (!stopped() && failureReasonOf(error) === "reconnect") {
          setState({ status: "failed", reason: "reconnect" });
          polling = false;
          return;
        }
      }
      polling = false;
      if (!stopped()) scheduleCheck();
    }

    function onVisible() {
      if (!document.hidden && isActive) scheduleCheck(0);
    }
    document.addEventListener("visibilitychange", onVisible);

    async function run(resume?: SlackLoadResult["resume"]): Promise<void> {
      const result = await loadPage(resume);
      if (!isActive) return;
      if (result.batch.messages.length > 0 || result.batch.identities.length > 0) {
        handleBatch(result.batch);
      }
      const next = result.resume;
      if (next === undefined) {
        setState({ status: "done", progress: result.progress });
        lastChecked = Date.now();
        scheduleCheck();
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
        // 처음 불러오는 동안 온 메시지도 놓치지 않도록, 불러오기 전에 신호의 현재 위치를 기억한다.
        after = await fetchSignals().then(
          (signals) => signals.last,
          () => undefined,
        );
        await run();
      })
      .catch((error: unknown) => {
        if (isActive) setState({ status: "failed", reason: failureReasonOf(error) });
      });

    return () => {
      isActive = false;
      clearTimeout(timer);
      clearTimeout(pollTimer);
      document.removeEventListener("visibilitychange", onVisible);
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
