"use client";

import Link from "next/link";
import { DanjiIcon } from "../inbox/DanjiIcon";
import { authClient } from "@/lib/auth/client";
import type { SourceChannel } from "@/lib/messages";
import { ChannelLogo } from "../inbox/ChannelLogo";
import "./login.css";

const examples: {
  channel: string;
  name: string;
  text: string;
  time: string;
  style: SourceChannel;
}[] = [
  {
    channel: "Gmail",
    name: "가나 스튜디오",
    text: "가벽 견적서 전달드립니다.",
    time: "오전 10:30",
    style: "gmail",
  },
  {
    channel: "슬랙",
    name: "가나 스튜디오",
    text: "설치 일정도 함께 확인 부탁드려요.",
    time: "오전 11:00",
    style: "slack",
  },
  {
    channel: "카카오톡",
    name: "가나 스튜디오",
    text: "네, 내일 오전에 뵙겠습니다!",
    time: "오후 2:10",
    style: "kakao",
  },
];

export function LoginView({ signedIn = false }: { signedIn?: boolean }) {
  return (
    <main className="login-page">
      <header className="login-top">
        <div className="login-brand">
          <DanjiIcon kind="brand" size={36} />
          <strong>단지</strong>
        </div>
        <Link href="/preview">
          미리 둘러보기 <span aria-hidden="true">↗</span>
        </Link>
      </header>
      <div className="login-content">
        <section className="login-copy">
          <h1>단지, 이곳에 모아봐</h1>
          <p>여러 채널의 대화를 한곳에서</p>
          {signedIn ? (
            <Link className="google-button" href="/start">
              받은편지함으로 이동
            </Link>
          ) : (
            <button
              className="google-button"
              onClick={() => {
                void authClient.signIn.social({ provider: "google", callbackURL: "/start" });
              }}
            >
              <span className="google-g">G</span> Google로 계속하기
            </button>
          )}
        </section>
        <section className="login-visual" aria-label="통합 대화 예시">
          <div className="visual-window">
            <div className="visual-topbar">
              <DanjiIcon kind="brand" size={26} />
              <strong>단지</strong>
              <span>대화 예시</span>
            </div>
            <div className="visual-layout">
              <div className="visual-list">
                <div className="visual-search">대화 검색</div>
                <div className="visual-contact visual-contact-active">
                  <span className="visual-avatar">가</span>
                  <div>
                    <strong>가나 스튜디오</strong>
                    <small>설치 일정도 함께 확인해 주세요.</small>
                  </div>
                </div>
                <div className="visual-contact">
                  <span className="visual-avatar visual-avatar-alt">나</span>
                  <div>
                    <strong>나래 디자이너</strong>
                    <small>시안 확인했습니다.</small>
                  </div>
                </div>
              </div>
              <div className="visual-conversation">
                <div className="visual-heading">
                  <span className="visual-avatar">가</span>
                  <div>
                    <strong>가나 스튜디오</strong>
                    <small>Gmail · 슬랙 · 카카오톡</small>
                  </div>
                </div>
                <div className="visual-cards">
                  {examples.map((item) => (
                    <article className="visual-card" key={item.channel}>
                      <ChannelLogo channel={item.style} size={24} className="visual-badge" />
                      <div className="visual-message">
                        <div className="visual-meta">
                          <strong>{item.name}</strong>
                          <span>
                            {item.channel} · {item.time}
                          </span>
                        </div>
                        <p className="visual-bubble">{item.text}</p>
                      </div>
                    </article>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </section>
      </div>
      <footer className="login-footer">
        <nav aria-label="서비스 안내">
          <Link href="/guide#use">서비스 이용 안내</Link>
          <Link href="/guide#privacy">개인정보 처리 안내</Link>
        </nav>
      </footer>
    </main>
  );
}
