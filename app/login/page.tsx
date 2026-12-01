"use client";

import Link from "next/link";
import Image from "next/image";
import danjiMark from "../inbox/danji-mark.png";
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

export default function LoginPage() {
  return (
    <main className="login-page">
      <header className="login-top">
        <div className="login-brand">
          <Image src={danjiMark} alt="" width={36} height={36} />
          <strong>단지</strong>
        </div>
        <Link href="/preview">
          미리 둘러보기 <span aria-hidden="true">↗</span>
        </Link>
      </header>
      <div className="login-content">
        <section className="login-copy">
          <h1>
            대화는 여러 곳에,
            <br />
            <em>확인은 한곳에서.</em>
          </h1>
          <p>
            메일부터 카카오톡, 슬랙과 인스타그램까지.
            <br />
            여러 채널의 대화를 사람별로 모아 확인하세요.
          </p>
          <button
            className="google-button"
            onClick={() => {
              void authClient.signIn.social({ provider: "google", callbackURL: "/start" });
            }}
          >
            <span className="google-g">G</span> Google로 계속하기
          </button>
          <p className="login-caption">로그인 후 필요한 채널을 직접 연결할 수 있어요.</p>
        </section>
        <section className="login-visual" aria-label="통합 대화 예시">
          <div className="visual-heading">
            <strong>가나 스튜디오</strong>
            <small>3개 채널의 대화</small>
          </div>
          <div className="visual-cards">
            {examples.map((item) => (
              <article className="visual-card" key={item.channel}>
                <span className="visual-avatar" aria-hidden="true">
                  {item.name.slice(0, 1)}
                  <ChannelLogo channel={item.style} size={18} className="visual-badge" />
                </span>
                <div className="visual-bubble">
                  <strong>{item.name}</strong>
                  <p>{item.text}</p>
                  <time>
                    {item.channel} · {item.time}
                  </time>
                </div>
              </article>
            ))}
          </div>
          <div className="visual-footer">
            <span>✳</span> 채널이 달라도 대화는 이어서
          </div>
        </section>
      </div>
      <footer className="login-footer">
        <span>팝업을 만드는 사람들을 위한 대화 공간</span>
        <nav aria-label="서비스 안내">
          <Link href="/guide#use">서비스 이용 안내</Link>
          <Link href="/guide#privacy">개인정보 처리 안내</Link>
        </nav>
      </footer>
    </main>
  );
}
