import Link from "next/link";
import "./guide.css";

export default function GuidePage() {
  return (
    <main className="guide-page">
      <div className="guide-content">
        <Link className="guide-back" href="/login">
          로그인 화면으로
        </Link>
        <h1>서비스 안내</h1>

        <section id="use" className="guide-section">
          <h2>서비스 이용 안내</h2>
          <ul>
            <li>여러 채널의 문의 대화를 모아 상대별로 확인할 수 있습니다.</li>
            <li>
              Google 로그인은 서비스 이용을 위한 계정 인증이며 Gmail 연결은 별도로 진행합니다.
            </li>
            <li>
              Gmail을 연결하면 최근 3개월의 받은 메일과 보낸 메일을 가져와 대화로 보여 줍니다.
            </li>
            <li>
              슬랙은 최근 60일의 메시지를 받은편지함을 열 때 불러오며 서버에 저장하지 않습니다.
            </li>
            <li>현재 서비스에서 답장을 보내는 기능은 제공하지 않습니다.</li>
            <li>카카오톡과 인스타그램 연결은 준비 중입니다.</li>
          </ul>
        </section>

        <section id="privacy" className="guide-section">
          <h2>개인정보 처리 안내</h2>
          <ul>
            <li>Google 로그인에서는 기본 프로필 정보인 이름과 이메일을 사용합니다.</li>
            <li>로그인 세션은 Supabase PostgreSQL 데이터베이스에 저장합니다.</li>
            <li>
              Gmail 연결을 선택하면 메일 읽기 권한에 따로 동의하며, 최근 3개월의 메일과 대화 정보는
              서버에 저장합니다.
            </li>
            <li>
              슬랙 연결 정보는 암호화해 저장하고, 슬랙 메시지 본문은 서버에 저장하지 않습니다.
            </li>
            <li>
              채널 연결을 해제하면 해당 연결 정보와 서비스에 저장된 그 채널의 데이터를 삭제합니다.
            </li>
            <li>로그아웃은 서비스 세션을 종료하며 채널 연결과 저장된 대화는 유지됩니다.</li>
            <li>서버 백업에는 삭제된 데이터가 일정 기간 남아 있을 수 있습니다.</li>
          </ul>
        </section>
      </div>
    </main>
  );
}
