"use client";

import { useEffect, useState } from "react";
import { AppShell, Heading } from "@astryxdesign/core";
import {
  sampleDashboardConfig,
  sampleMe,
  sampleSummary,
  sampleThreads,
} from "@/lib/fixtures/sample";
import { parseKakaoExport } from "@/lib/parsers/kakao";
import { parseSlackExport } from "@/lib/parsers/slack";
import { groupByContact } from "@/lib/grouping";
import type { BlockId, ContactSummary, ContactThread, Message } from "@/lib/types";
import "./dashboard.css";

const labels: Record<BlockId, string> = {
  decided: "정한 것",
  myPromises: "내 약속",
  openQuestions: "답하지 않은 질문",
  deadlines: "일정과 마감",
  recentMessages: "최근 메시지",
};
const validBlocks = Object.keys(labels) as BlockId[];

export default function Home() {
  const [threads, setThreads] = useState<ContactThread[]>(sampleThreads);
  const [selected, setSelected] = useState(sampleThreads[0].contact.id);
  const [blocks, setBlocks] = useState<BlockId[]>(sampleDashboardConfig.blocks);
  const [summaries, setSummaries] = useState<Record<string, ContactSummary>>({
    [sampleSummary.contactId]: sampleSummary,
  });
  const [name, setName] = useState("나");
  const [highlight, setHighlight] = useState<string[]>([]);
  const [status, setStatus] = useState("");
  const [loading, setLoading] = useState(false);
  const thread = threads.find((item) => item.contact.id === selected);
  const summary = thread && summaries[thread.contact.id];

  useEffect(() => {
    try {
      const saved: unknown = JSON.parse(localStorage.getItem("dashboardConfig") ?? "null");
      if (saved && typeof saved === "object" && "blocks" in saved && Array.isArray(saved.blocks)) {
        const savedBlocks: unknown[] = saved.blocks;
        if (
          savedBlocks.every(
            (block): block is BlockId =>
              typeof block === "string" && validBlocks.some((valid) => valid === block),
          )
        ) {
          // 브라우저 저장소는 서버 렌더링 이후에만 읽을 수 있습니다.
          // eslint-disable-next-line react-hooks/set-state-in-effect
          setBlocks(savedBlocks);
        }
      }
    } catch {
      /* Use the default when storage is unavailable or invalid. */
    }
  }, []);

  async function upload(files: FileList | null) {
    if (!files?.length) return;
    try {
      const messages: Message[] = [];
      for (const file of Array.from(files)) {
        const raw = await file.text();
        const id = file.name;
        if (file.name.toLowerCase().endsWith(".txt")) messages.push(...parseKakaoExport(raw, id));
        else if (file.name.toLowerCase().endsWith(".json"))
          messages.push(...parseSlackExport(JSON.parse(raw), id));
        else throw new Error(`${file.name}: txt 또는 json 파일을 선택해 주세요.`);
      }
      const me = {
        aliases: [
          { channel: "kakao" as const, senderName: name },
          { channel: "slack" as const, senderName: name },
        ],
      };
      const grouped = groupByContact(messages, me);
      if (!grouped.length)
        throw new Error("상대의 메시지를 찾지 못했습니다. 내 이름과 파일 내용을 확인해 주세요.");
      setThreads(grouped);
      setSelected(grouped[0].contact.id);
      setSummaries({});
      setHighlight([]);
      setStatus(`${String(messages.length)}개 메시지를 불러왔습니다.`);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "파일을 읽지 못했습니다.");
    }
  }

  async function summarize() {
    if (!thread) return;
    setLoading(true);
    setStatus("");
    try {
      const me =
        thread.contact.id === sampleThreads[0].contact.id
          ? sampleMe
          : {
              aliases: [
                { channel: "kakao", senderName: name },
                { channel: "slack", senderName: name },
              ],
            };
      const response = await fetch("/api/summary", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ thread, me }),
      });
      if (!response.ok)
        throw new Error("요약을 만들지 못했습니다. API 설정과 대화를 확인해 주세요.");
      const result = (await response.json()) as ContactSummary;
      setSummaries((current) => ({ ...current, [thread.contact.id]: result }));
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "요약을 만들지 못했습니다.");
    } finally {
      setLoading(false);
    }
  }

  function showEvidence(ids: string[]) {
    setHighlight(ids);
    document
      .getElementById(`message-${ids[0]}`)
      ?.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  return (
    <AppShell>
      <main className="dashboard">
        <header className="top">
          <div>
            <Heading level={1}>팝업 채널 허브</Heading>
            <p>대화의 맥락을 확인하고 답장을 준비하세요.</p>
          </div>
          <a href="/onboarding">대시보드 설정</a>
        </header>
        <section className="upload">
          <label>
            내 이름 또는 슬랙 ID{" "}
            <input
              value={name}
              onChange={(event) => {
                setName(event.target.value);
              }}
            />
          </label>
          <label className="uploadButton">
            대화 파일 올리기
            <input
              type="file"
              accept=".txt,.json"
              multiple
              onChange={(event) => {
                void upload(event.target.files);
                event.target.value = "";
              }}
            />
          </label>
          <span>카카오톡 TXT · 슬랙 JSON</span>
        </section>
        {status && <p role="status">{status}</p>}
        <div className="columns">
          <aside className="panel">
            <h2>상대 목록</h2>
            {threads.map((item) => (
              <button
                key={item.contact.id}
                className={`contact ${selected === item.contact.id ? "active" : ""}`}
                onClick={() => {
                  setSelected(item.contact.id);
                  setHighlight([]);
                }}
              >
                <strong>{item.contact.displayName}</strong>
                <small>메시지 {item.messages.length}개</small>
              </button>
            ))}
          </aside>
          {thread && (
            <>
              <section className="panel conversation">
                <h2>{thread.contact.displayName}와의 대화</h2>
                <div className="messages">
                  {thread.messages.map((message) => (
                    <article
                      id={`message-${message.id}`}
                      className={`message ${highlight.includes(message.id) ? "highlight" : ""}`}
                      key={message.id}
                    >
                      <div>
                        <strong>{message.senderName}</strong>
                        <small>
                          {message.channel === "kakao" ? "카카오톡" : "슬랙"} ·{" "}
                          {new Date(message.sentAt).toLocaleString("ko-KR")}
                        </small>
                      </div>
                      <p>{message.text}</p>
                    </article>
                  ))}
                </div>
              </section>
              <section className="panel">
                <div className="summaryHeader">
                  <h2>답장 전 요약</h2>
                  <button onClick={() => void summarize()} disabled={loading}>
                    {loading ? "요약 중…" : "요약 만들기"}
                  </button>
                </div>
                {blocks.map((block) => (
                  <div className="block" key={block}>
                    <h3>{labels[block]}</h3>
                    {block === "recentMessages"
                      ? thread.messages
                          .slice(-5)
                          .reverse()
                          .map((message) => (
                            <button
                              className="item"
                              key={message.id}
                              onClick={() => {
                                showEvidence([message.id]);
                              }}
                            >
                              {message.text}
                            </button>
                          ))
                      : (summary?.[block] ?? []).map((item, index) => (
                          <button
                            className="item"
                            key={`${block}-${String(index)}`}
                            onClick={() => {
                              showEvidence(item.messageIds);
                            }}
                          >
                            {item.text}
                          </button>
                        ))}
                    {block !== "recentMessages" && !summary?.[block]?.length && (
                      <p className="muted">표시할 항목이 없습니다.</p>
                    )}
                  </div>
                ))}
              </section>
            </>
          )}
        </div>
      </main>
    </AppShell>
  );
}
