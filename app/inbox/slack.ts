// 받은편지함을 열 때 슬랙 메시지를 불러온다. 슬랙 메시지는 서버에 저장하지 않으므로(ADR 0005)
// 화면이 열려 있는 동안만 브라우저 메모리에 둔다. 한도에 걸리면 기다렸다가 이어서 불러온다(TC-S31).
import { useEffect, useEffectEvent, useRef, useState } from "react";
import type { SlackLoadResult, SlackRefreshTarget } from "../../lib/connections/slack";
import {
  SLACK_LOOKBACK_DAYS,
  SLACK_REFRESH_WINDOW_SECONDS,
} from "../../lib/connections/slack/load";
import { defaultContacts, mergeContacts, type Contact } from "../../lib/conversations";
import type { ImportBatch, MessageStore } from "../../lib/messages";
import { clearSlackStore, loadSlackStore, saveSlackBatch } from "./slackStore";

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

type LinkStorage = Pick<Storage, "getItem" | "setItem">;
const linkKey = (userId: string) => `popup-slack-contact-links:${userId}`;

export function migrateSlackContactLinks(
  browser: LinkStorage,
  tab: LinkStorage & Pick<Storage, "removeItem">,
  userId: string,
) {
  const key = linkKey(userId);
  if (tab.getItem(key) === null) return;
  if (browser.getItem(key) === null) {
    browser.setItem(key, JSON.stringify(readLinks(tab, userId)));
  }
  tab.removeItem(key);
}

function readLinks(storage: LinkStorage, userId: string): string[][] {
  try {
    const value: unknown = JSON.parse(storage.getItem(linkKey(userId)) ?? "[]");
    if (!Array.isArray(value)) return [];
    return value.filter(
      (group): group is string[] =>
        Array.isArray(group) && group.length > 1 && group.every((id) => typeof id === "string"),
    );
  } catch {
    return [];
  }
}

/** 메시지 없이 신원 연결만 브라우저 저장소에 남긴다. */
export function saveSlackContactLinks(
  storage: LinkStorage,
  userId: string,
  contacts: Contact[],
  changedIds = contacts.flatMap((contact) => contact.identityIds),
) {
  const known = new Set(changedIds);
  const unloaded = readLinks(storage, userId).filter((group) =>
    group.every((id) => !known.has(id)),
  );
  const groups = contacts
    .map((contact) => contact.identityIds)
    .filter(
      (ids) =>
        ids.some((id) => known.has(id)) &&
        ids.length > 1 &&
        ids.some((id) => id.startsWith("slack:")),
    );
  storage.setItem(linkKey(userId), JSON.stringify([...unloaded, ...groups]));
}

export function restoreSlackContactLinks(
  storage: LinkStorage,
  userId: string,
  contacts: Contact[],
) {
  let result = contacts;
  for (const group of readLinks(storage, userId)) {
    const target = result.find((contact) => contact.identityIds.includes(group[0]));
    if (!target) continue;
    for (const id of group.slice(1)) {
      const source = result.find((contact) => contact.identityIds.includes(id));
      if (source && source.id !== target.id) result = mergeContacts(result, target.id, source.id);
    }
  }
  return result;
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
  since?: number,
): Promise<SlackLoadResult> {
  const response = await fetch("/api/connections/slack/messages", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      ...(resume ? { resume } : {}),
      ...(refresh ? { refresh } : {}),
      ...(since !== undefined ? { since } : {}),
    }),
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

/** 수동 새로고침 한 번에 다시 불러올 대화방 수. 서버의 `refresh` 최대값과 같다(TC-S80) */
export const MANUAL_REFRESH_TARGETS = 10;
/** 재조회 창 끝에 걸치지 않도록 남겨 두는 여유(밀리초) */
const REFRESH_MARGIN_MS = 5 * 60 * 1000;
const CHANNEL_ID = /^[A-Z0-9]{2,32}$/;

/**
 * 가장 최근 메시지가 온 슬랙 대화방부터 최대 10개를 고른다(TC-S80).
 * 배포 슬랙 앱에는 이벤트 구독이 없어 새 메시지 신호가 오지 않으므로, 사용자가 누를 때 이 방들만 다시 불러온다.
 */
export function recentSlackTargets(
  store: MessageStore,
  limit = MANUAL_REFRESH_TARGETS,
): SlackRefreshTarget[] {
  const latest = new Map<string, number>();
  for (const message of store.messages) {
    if (message.channel !== "slack") continue;
    const time = Date.parse(message.sentAt);
    if (time > (latest.get(message.conversationId) ?? -Infinity)) {
      latest.set(message.conversationId, time);
    }
  }
  return store.conversations
    .filter(
      (conversation) =>
        conversation.channel === "slack" &&
        latest.has(conversation.id) &&
        CHANNEL_ID.test(conversation.externalId),
    )
    .sort((a, b) => (latest.get(b.id) ?? 0) - (latest.get(a.id) ?? 0))
    .slice(0, limit)
    .map((conversation) => ({ channel: conversation.externalId }));
}

/**
 * 서버의 대화별 재조회는 최근 30분만 되짚는다. 마지막으로 불러온 지 그보다 오래되면(여유 5분)
 * 사이에 온 메시지를 놓치므로 전체를 다시 불러온다(TC-S80).
 */
export function needsFullReload(lastLoadedAt: number | undefined, now = Date.now()): boolean {
  if (lastLoadedAt === undefined) return true;
  return now - lastLoadedAt > SLACK_REFRESH_WINDOW_SECONDS * 1000 - REFRESH_MARGIN_MS;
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
  userId?: string,
): {
  state: SlackImportState;
  retry: () => void;
  refreshing: boolean;
  refreshRecent: (targets: SlackRefreshTarget[]) => void;
} {
  const [state, setState] = useState<SlackImportState>(
    enabled ? { status: "checking" } : { status: "off" },
  );
  const [attempt, setAttempt] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  // 효과 안의 재조회 함수를 화면의 새로고침 버튼에서 부를 수 있게 담아 둔다.
  const manualRefresh = useRef<((targets: SlackRefreshTarget[]) => Promise<void>) | undefined>(
    undefined,
  );
  const handleBatch = useEffectEvent(onBatch);
  const currentUser = useEffectEvent(() => userId);

  useEffect(() => {
    if (!enabled) return;
    let isActive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let pollTimer: ReturnType<typeof setTimeout> | undefined;
    let after: number | undefined;
    let lastChecked = Date.now();
    // 마지막으로 빠짐없이 불러온 시점. 요청을 보내기 전 시각으로 잡아 그사이 온 메시지를 놓치지 않는다.
    let lastLoaded: number | undefined;
    let polling = false;
    // 정리 함수가 바꾸는 값이라 await 뒤에도 최신 값을 읽도록 함수로 확인한다.
    const stopped = () => !isActive;
    // 받은 묶음을 화면에 넣고, 이 브라우저에도 남겨 다음에 바로 보여 준다(ADR 0005).
    const emit = (batch: ImportBatch) => {
      handleBatch(batch);
      const user = currentUser();
      if (user) void saveSlackBatch(user, batch);
    };

    // 새 메시지가 온 대화만 다시 불러온다. 한도에 걸리면 기다렸다가 이어서 받는다(TC-S69).
    async function refresh(targets: SlackRefreshTarget[], since?: number): Promise<void> {
      let result = await loadPage(undefined, targets, since);
      for (;;) {
        if (!isActive) return;
        if (result.batch.messages.length > 0 || result.batch.identities.length > 0) {
          emit(result.batch);
        }
        if (result.resume === undefined) return;
        await new Promise((resolve) => {
          // 한도에 걸렸으면 알려 준 만큼 기다리고, 시간이 다 돼 끊긴 것이면 바로 이어받는다(TC-S85).
          pollTimer = setTimeout(resolve, (result.rateLimited?.retryAfterSeconds ?? 0) * 1000);
        });
        if (stopped()) return;
        result = await loadPage(result.resume);
      }
    }

    // 사용자가 누른 새로고침. 최근 대화방만 다시 불러오고, 오래됐으면 전체를 다시 불러온다(TC-S80).
    manualRefresh.current = async (targets) => {
      if (!isActive || polling) return;
      if (targets.length === 0 || needsFullReload(lastLoaded)) {
        setState({ status: "checking" });
        setAttempt((count) => count + 1);
        return;
      }
      polling = true;
      const startedAt = Date.now();
      try {
        await refresh(targets);
        if (!stopped()) lastLoaded = startedAt;
      } catch (error) {
        if (!stopped()) setState({ status: "failed", reason: failureReasonOf(error) });
      } finally {
        polling = false;
      }
    };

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

    const loadStartedAt = Date.now();
    async function run(resume?: SlackLoadResult["resume"], since?: number): Promise<void> {
      const result = await loadPage(resume, undefined, since);
      if (!isActive) return;
      if (result.batch.messages.length > 0 || result.batch.identities.length > 0) {
        emit(result.batch);
      }
      const next = result.resume;
      if (next === undefined) {
        setState({ status: "done", progress: result.progress });
        lastLoaded = loadStartedAt;
        const user = currentUser();
        if (user)
          void saveSlackBatch(
            user,
            { identities: [], conversations: [], messages: [] },
            loadStartedAt,
          );
        lastChecked = Date.now();
        scheduleCheck();
        return;
      }
      // 서버가 정해 둔 시간이 다 돼 받은 데까지 먼저 보냈으면 기다리지 않고 바로 이어받는다(TC-S85).
      const seconds = result.rateLimited?.retryAfterSeconds ?? 0;
      if (seconds > 0) setState({ status: "waiting", seconds, progress: result.progress });
      else setState({ status: "loading", progress: result.progress });
      timer = setTimeout(() => {
        setState({ status: "loading", progress: result.progress });
        run(next).catch((error: unknown) => {
          if (isActive) setState({ status: "failed", reason: failureReasonOf(error) });
        });
      }, seconds * 1000);
    }

    const savedStore = currentUser()
      ? loadSlackStore(currentUser() ?? "")
      : Promise.resolve(undefined);
    isSlackConnected()
      .then(async (connected) => {
        if (!isActive) return;
        if (!connected) {
          const user = currentUser();
          if (user) void clearSlackStore(user);
          setState({ status: "off" });
          return;
        }
        // 저장된 대화가 있으면 먼저 보여 주고, 그 뒤에 생긴 메시지만 받아 합친다.
        const saved = await savedStore;
        if (stopped()) return;
        let since: number | undefined;
        if (saved) {
          handleBatch(saved.batch);
          if (saved.loadedAt !== undefined) {
            // 마지막으로 받은 시각부터 지금까지에 여유 5분을 더해 되짚는다. 60일을 넘으면 전체를 받는다.
            const seconds = Math.ceil((Date.now() - saved.loadedAt) / 1000) + 300;
            if (seconds < SLACK_LOOKBACK_DAYS * 24 * 60 * 60) since = Math.max(seconds, 60);
          }
        }
        setState({ status: "loading" });
        // 처음 불러오는 동안 온 메시지도 놓치지 않도록, 불러오기 전에 신호의 현재 위치를 기억한다.
        after = await fetchSignals().then(
          (signals) => signals.last,
          () => undefined,
        );
        // 전체를 훑기 전에, 가장 최근에 메시지가 온 대화방 10개를 저장된 시점 뒤로 먼저 갱신한다.
        // 전체 조회는 한도에 걸리기 쉬워 오래 걸리므로 자주 오가는 대화를 먼저 최신으로 맞춘다.
        if (saved && since !== undefined) {
          const targets = recentSlackTargets(saved.batch);
          if (targets.length > 0) {
            await refresh(targets, since).catch((error: unknown) => {
              if (error instanceof SlackLoadError && error.reason === "reconnect") throw error;
            });
            if (stopped()) return;
          }
        }
        await run(undefined, since);
      })
      .catch((error: unknown) => {
        if (isActive) setState({ status: "failed", reason: failureReasonOf(error) });
      });

    return () => {
      isActive = false;
      manualRefresh.current = undefined;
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
    refreshing,
    refreshRecent: (targets) => {
      const run = manualRefresh.current;
      if (!run || refreshing) return;
      setRefreshing(true);
      void run(targets).finally(() => {
        setRefreshing(false);
      });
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
      return `슬랙 사용량 한도로 ${String(state.seconds)}초 뒤 이어서 불러옵니다${count(state.progress)} · 불러온 메시지는 이 브라우저에만 남습니다`;
    case "done":
      return `슬랙 최근 60일 불러옴${count(state.progress)} · 이 브라우저에만 남습니다`;
    case "failed":
      return state.reason === "reconnect"
        ? "슬랙 연결이 끊겼거나 권한이 부족해 메시지를 불러오지 못했습니다. 계정 연동에서 다시 연결해 주세요."
        : "슬랙 메시지를 불러오지 못했습니다. 네트워크를 확인하고 다시 시도해 주세요.";
  }
}
