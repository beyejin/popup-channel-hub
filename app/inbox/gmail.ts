// 받은편지함 위에 Gmail 가져오기 상태를 보여 준다. 메일은 서버가 DB에 저장하므로(TSD Gmail)
// 화면은 연결 상태만 확인하고, 가져오기가 끝나면 새로고침으로 저장된 메일을 다시 읽는다.
import { useEffect, useState } from "react";

/** 화면에 필요한 Gmail 연결 상태. `GET /api/connections`의 Gmail 항목에서 고른다 */
export interface GmailConnectionState {
  id: string;
  status: string;
  importFailureKind: "retryable" | "reauth_required" | "retry_exhausted" | null;
  lastSyncedAt: string | null;
}

/** 아직 한 번도 다 가져오지 않았거나 다시 시도를 예약해 크론을 기다리는 상태 */
function isQueued(state: GmailConnectionState): boolean {
  return state.status === "connected" && state.lastSyncedAt === null;
}

/** 상태를 계속 확인해야 하는지. 가져오는 중, 시작 대기, 자동 재시도 대기다 */
export function isGmailWaiting(state: GmailConnectionState | undefined): boolean {
  if (!state) return false;
  return (
    state.status === "importing" ||
    isQueued(state) ||
    (state.status === "failed" && state.importFailureKind === "retryable")
  );
}

export interface GmailStatusLine {
  text: string;
  /** reconnect: 계정 연동으로 안내, retry: 다시 시도 버튼, reload: 목록 새로고침 버튼 */
  action?: "reconnect" | "retry" | "reload";
}

/** 연결이 없거나 정상이면 보여 줄 줄이 없다(TC-S59) */
export function gmailStatusLine(
  state: GmailConnectionState | undefined,
  finishedWhileOpen = false,
): GmailStatusLine | undefined {
  if (!state) return undefined;
  if (state.status === "importing")
    return { text: "Gmail 메일을 가져오는 중입니다. 끝나면 여기서 알려 드립니다." };
  if (isQueued(state)) return { text: "Gmail 메일 가져오기를 곧 시작합니다." };
  if (state.status === "failed") {
    if (state.importFailureKind === "reauth_required")
      return {
        text: "Gmail 권한이 만료되어 메일을 가져오지 못했습니다. 계정 연동에서 다시 연결해 주세요.",
        action: "reconnect",
      };
    if (state.importFailureKind === "retry_exhausted")
      return { text: "Gmail 메일을 가져오지 못했습니다.", action: "retry" };
    return { text: "Gmail 메일을 가져오지 못해 잠시 뒤 자동으로 다시 시도합니다." };
  }
  if (finishedWhileOpen) return { text: "Gmail 메일을 모두 가져왔습니다.", action: "reload" };
  return undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object";
}

/** 연결 목록 응답에서 Gmail 연결 하나를 고른다. 형식이 다르면 없는 것으로 본다 */
export function gmailConnectionFrom(body: unknown): GmailConnectionState | undefined {
  if (!isRecord(body) || !Array.isArray(body.connections)) return undefined;
  const found: unknown = body.connections.find(
    (item: unknown) => isRecord(item) && item.channel === "gmail",
  );
  if (!isRecord(found) || typeof found.id !== "string" || typeof found.status !== "string")
    return undefined;
  const kind = found.importFailureKind;
  return {
    id: found.id,
    status: found.status,
    lastSyncedAt: typeof found.lastSyncedAt === "string" ? found.lastSyncedAt : null,
    importFailureKind:
      kind === "retryable" || kind === "reauth_required" || kind === "retry_exhausted"
        ? kind
        : null,
  };
}

const POLL_MS = 10_000;

/**
 * 가져오는 중이거나 자동 재시도를 기다리는 동안 10초마다 상태를 다시 확인한다.
 * 화면을 연 뒤 가져오기가 끝나면 `finishedWhileOpen`이 true가 된다.
 */
export function useGmailStatus(initial: GmailConnectionState | undefined): {
  state: GmailConnectionState | undefined;
  finishedWhileOpen: boolean;
  retry: () => Promise<void>;
} {
  const [state, setState] = useState(initial);
  const [finishedWhileOpen, setFinishedWhileOpen] = useState(false);
  const waiting = isGmailWaiting(state);

  useEffect(() => {
    if (!waiting) return;
    let isActive = true;
    const timer = setInterval(() => {
      fetch("/api/connections", { cache: "no-store" })
        .then((response) => (response.ok ? response.json() : undefined))
        .then((body: unknown) => {
          if (!isActive || body === undefined) return;
          const next = gmailConnectionFrom(body);
          setState(next);
          // 기다리던 중에 실패 없이 끝났으면 저장된 메일을 다시 읽도록 알린다.
          if (next && !isGmailWaiting(next) && next.status !== "failed") setFinishedWhileOpen(true);
        })
        .catch(() => {
          // 네트워크가 잠시 끊겨도 다음 확인에서 다시 시도한다.
        });
    }, POLL_MS);
    return () => {
      isActive = false;
      clearInterval(timer);
    };
  }, [waiting]);

  async function retry(): Promise<void> {
    if (!state) return;
    const response = await fetch("/api/connections/gmail", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ connectionId: state.id }),
    });
    // 다시 시도는 다음 크론에서 처리되도록 예약만 한다(TC-S54).
    if (response.ok)
      setState({ ...state, status: "connected", importFailureKind: null, lastSyncedAt: null });
  }

  return { state, finishedWhileOpen, retry };
}
