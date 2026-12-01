"use client";

import { useEffect, useRef, useState } from "react";
import "./merge-candidates.css";

interface Candidate {
  contact: {
    id: string;
    displayName: string;
    identities: { id: string; channel: string; displayName: string }[];
  };
  matchedBy: ("email" | "displayName")[];
}

interface Props {
  contactId: string;
  disabled?: boolean;
  serverEnabled: boolean;
  localCandidates: { id: string; label: string; channels: string[]; reason: string }[];
  onMerge: (candidateId: string) => Promise<boolean>;
}

const CHANNEL_NAMES: Record<string, string> = {
  gmail: "Gmail",
  slack: "Slack",
  instagram: "Instagram",
  kakao: "카카오톡",
};

/** 선택된 상대가 바뀌면 이전 상대의 요청과 화면 상태를 분리한다. */
export function MergeCandidates(props: Props) {
  return <CandidatePanel key={props.contactId} {...props} />;
}

function CandidatePanel({
  contactId,
  disabled = false,
  serverEnabled,
  localCandidates,
  onMerge,
}: Props) {
  const [hiddenLocal, setHiddenLocal] = useState<string[]>([]);
  const [items, setItems] = useState<Candidate[]>([]);
  const [offset, setOffset] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [confirmId, setConfirmId] = useState<string>();
  const [pendingId, setPendingId] = useState<string>();
  const request = useRef<AbortController | null>(null);

  useEffect(() => {
    if (serverEnabled) void load();
    return () => request.current?.abort();
    // 패널은 contactId로 재생성한다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [serverEnabled]);

  async function load(nextOffset = 0) {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setLoading(true);
    setError("");
    try {
      const response = await fetch(
        `/api/contacts/${encodeURIComponent(contactId)}/merge-candidates?limit=20&offset=${String(nextOffset)}`,
        { cache: "no-store", signal: controller.signal },
      );
      if (!response.ok) throw new Error();
      const data: unknown = await response.json();
      if (
        !data ||
        typeof data !== "object" ||
        !("items" in data) ||
        !Array.isArray(data.items) ||
        !("hasMore" in data) ||
        typeof data.hasMore !== "boolean"
      )
        throw new Error();
      if (controller.signal.aborted) return;
      const candidates = data.items as Candidate[];
      setItems((current) => (nextOffset === 0 ? candidates : [...current, ...candidates]));
      setOffset(nextOffset + candidates.length);
      setHasMore(data.hasMore);
    } catch {
      if (!controller.signal.aborted) setError("추천을 불러오지 못했습니다. 다시 시도해 주세요.");
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }

  async function reject(candidateId: string) {
    setPendingId(candidateId);
    setError("");
    try {
      const response = await fetch(
        `/api/contacts/${encodeURIComponent(contactId)}/merge-candidates/${encodeURIComponent(candidateId)}/reject`,
        { method: "POST" },
      );
      if (!response.ok) throw new Error();
      // 거절 후 서버 목록이 줄어드므로 페이지 경계를 처음부터 다시 계산한다.
      setConfirmId(undefined);
      await load();
    } catch {
      setError("추천을 숨기지 못했습니다. 다시 시도해 주세요.");
    } finally {
      setPendingId(undefined);
    }
  }

  async function confirmMerge(candidateId: string) {
    setPendingId(candidateId);
    try {
      if (!(await onMerge(candidateId))) return;
      setConfirmId(undefined);
      if (serverEnabled) await load();
    } catch {
      setError("상대를 합치지 못했습니다. 다시 시도해 주세요.");
    } finally {
      setPendingId(undefined);
    }
  }

  const busy = disabled || loading || pendingId !== undefined;
  return (
    <section className="merge-candidates" aria-label="같은 사람 추천">
      <h3>같은 사람 추천</h3>
      <div className="merge-candidates-content">
        <p>이름이나 이메일이 비슷한 상대예요. 같은 사람인지 확인해 주세요.</p>
        {localCandidates
          .filter((item) => !hiddenLocal.includes(item.id))
          .map((item) => (
            <div className="person-suggestion" key={item.id}>
              <div>
                <strong>{item.label}</strong>
                <small>
                  {item.channels.map((channel) => CHANNEL_NAMES[channel] ?? channel).join(" · ")} ·{" "}
                  {item.reason}
                </small>
              </div>
              {confirmId === item.id ? (
                <div className="merge-candidate-confirm">
                  <p>같은 사람으로 합칠까요?</p>
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmId(undefined);
                    }}
                  >
                    취소
                  </button>
                  <button type="button" disabled={busy} onClick={() => void confirmMerge(item.id)}>
                    합치기
                  </button>
                </div>
              ) : (
                <div className="merge-candidate-actions">
                  <button
                    type="button"
                    onClick={() => {
                      setHiddenLocal((current) => [...current, item.id]);
                    }}
                  >
                    다른 사람
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      setConfirmId(item.id);
                    }}
                  >
                    확인
                  </button>
                </div>
              )}
            </div>
          ))}
        {loading && <p role="status">추천을 불러오는 중…</p>}
        {error && (
          <p className="merge-candidates-error" role="alert">
            {error}{" "}
            <button type="button" onClick={() => void load()} disabled={busy}>
              다시 시도
            </button>
          </p>
        )}
        {!loading &&
          !error &&
          items.length === 0 &&
          localCandidates.every((item) => hiddenLocal.includes(item.id)) && (
            <p>현재 추천할 상대가 없습니다.</p>
          )}
        {items.length > 0 && (
          <ul>
            {items.map(({ contact, matchedBy }) => (
              <li key={contact.id}>
                <div className="merge-candidate-info">
                  <strong>{contact.displayName}</strong>
                  <span>
                    {[
                      ...new Set(
                        contact.identities.map(
                          (item) => CHANNEL_NAMES[item.channel] ?? item.channel,
                        ),
                      ),
                    ].join(" · ")}
                  </span>
                  <small>{matchedBy.includes("email") ? "이메일 일치" : "이름 일치"}</small>
                </div>
                {confirmId === contact.id ? (
                  <div className="merge-candidate-confirm">
                    <p>같은 사람으로 합칠까요?</p>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        setConfirmId(undefined);
                      }}
                    >
                      취소
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void confirmMerge(contact.id)}
                    >
                      합치기
                    </button>
                  </div>
                ) : (
                  <div className="merge-candidate-actions">
                    <button type="button" disabled={busy} onClick={() => void reject(contact.id)}>
                      다른 사람
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        setConfirmId(contact.id);
                      }}
                    >
                      확인
                    </button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
        {hasMore && (
          <button
            className="merge-candidates-more"
            type="button"
            disabled={busy}
            onClick={() => void load(offset)}
          >
            더 보기
          </button>
        )}
      </div>
    </section>
  );
}
