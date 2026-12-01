import { describe, expect, it } from "vitest";
import {
  convertKakaoRead,
  kakaoFailureText,
  parseKakaoReadResponse,
  type KakaoRawRead,
} from "../lib/connections/kakao";
import { mergeImport, type MessageStore } from "../lib/messages";
import { kakaoStatusText } from "../app/inbox/kakao";

const EMPTY_STORE: MessageStore = { identities: [], conversations: [], messages: [] };

// 합성 데이터. 실명·실제 대화를 쓰지 않는다. 왼쪽 말풍선은 상대, 오른쪽 말풍선은 나다.
const LEFT = { x: 16, width: 240 };
const RIGHT = { x: 340, width: 240 };

function directRead(): KakaoRawRead {
  return {
    roomTitle: "가나 스튜디오",
    areaWidth: 600,
    rows: [
      { texts: ["2026년 11월 25일 수요일"] },
      { texts: ["단가 조정 건 확인 부탁드립니다", "오전 9:05"], ...LEFT },
      { texts: ["네 확인해 보겠습니다", "오전 9:07"], ...RIGHT },
      { texts: ["2026년 11월 26일 목요일"] },
      { texts: ["점심 이후에 연락드릴게요", "오후 12:30"], ...LEFT },
    ],
  };
}

describe("TC-S71 KakaoTalk 접근성 행을 공통 메시지로 바꾼다", () => {
  it("TC-S71 날짜 구분선과 시각으로 한국 시간 기준 sentAt을 만든다", () => {
    const { batch } = convertKakaoRead(directRead());
    expect(batch.messages.map((message) => message.sentAt.slice(0, 19))).toEqual([
      "2026-11-25T09:05:00",
      "2026-11-25T09:07:00",
      "2026-11-26T12:30:00",
    ]);
    expect(batch.messages.every((message) => message.sentAt.endsWith("+09:00"))).toBe(true);
  });

  it("TC-S71 오전 12시는 0시, 오후 12시는 12시로 읽는다", () => {
    const { batch } = convertKakaoRead({
      roomTitle: "가나 스튜디오",
      areaWidth: 600,
      rows: [
        { texts: ["2026년 11월 25일 수요일"] },
        { texts: ["자정 메시지", "오전 12:01"], ...LEFT },
        { texts: ["정오 메시지", "오후 12:00"], ...LEFT },
        { texts: ["저녁 메시지", "오후 11:59"], ...LEFT },
      ],
    });
    expect(batch.messages.map((message) => message.sentAt.slice(11, 19))).toEqual([
      "00:01:00",
      "12:00:00",
      "23:59:00",
    ]);
  });

  it("TC-S71 말풍선 위치로 보낸/받은 방향을 추정하고 위치가 없으면 unknown이다", () => {
    const { batch } = convertKakaoRead({
      roomTitle: "가나 스튜디오",
      areaWidth: 600,
      rows: [
        { texts: ["2026년 11월 25일 수요일"] },
        { texts: ["왼쪽", "오전 9:00"], ...LEFT },
        { texts: ["오른쪽", "오전 9:01"], ...RIGHT },
        { texts: ["거의 가운데인 긴 말풍선", "오전 9:02"], x: 40, width: 520 },
        { texts: ["위치 없음", "오전 9:03"] },
      ],
    });
    expect(batch.messages.map((message) => message.direction)).toEqual([
      "received",
      "sent",
      "unknown",
      "unknown",
    ]);
  });

  it("TC-S71 받은 쪽에 이름이 없는 1:1 대화는 direct이고 상대 이름을 방 이름으로 쓴다", () => {
    const { batch } = convertKakaoRead(directRead());
    const conversation = batch.conversations.at(0);
    expect(batch.conversations).toHaveLength(1);
    expect(conversation).toMatchObject({
      channel: "kakao",
      kind: "direct",
      title: "가나 스튜디오",
    });
    const names = batch.identities.map((identity) => identity.displayName).sort();
    expect(names).toEqual(["가나 스튜디오", "나"]);
    expect(conversation?.memberIdentityIds).toHaveLength(2);
    const received = batch.messages.find((message) => message.direction === "received");
    const sender = received?.participants.find((p) => p.role === "sender");
    expect(
      batch.identities.find((identity) => identity.id === sender?.identityId)?.displayName,
    ).toBe("가나 스튜디오");
  });

  it("TC-S71 받은 쪽 이름이 둘 이상이면 group이고 이름 없는 연속 말풍선은 앞 사람으로 본다", () => {
    const { batch } = convertKakaoRead({
      roomTitle: "팝업 준비방",
      areaWidth: 600,
      rows: [
        { texts: ["2026년 11월 25일 수요일"] },
        { texts: ["작가 A", "일정 공유드립니다", "오전 10:00"], ...LEFT },
        { texts: ["추가로 자료도 올릴게요", "오전 10:00"], ...LEFT },
        { texts: ["PM B", "확인했습니다", "오전 10:02"], ...LEFT },
      ],
    });
    expect(batch.conversations[0]?.kind).toBe("group");
    const senderNames = batch.messages.map((message) => {
      const id = message.participants.find((p) => p.role === "sender")?.identityId;
      return batch.identities.find((identity) => identity.id === id)?.displayName;
    });
    expect(senderNames).toEqual(["작가 A", "작가 A", "PM B"]);
    expect(batch.messages.map((message) => message.bodyText)).toEqual([
      "일정 공유드립니다",
      "추가로 자료도 올릴게요",
      "확인했습니다",
    ]);
  });

  it("TC-S71 방향을 모르는 메시지는 발신자 미확인으로 두고 받은 메시지로 단정하지 않는다", () => {
    const { batch } = convertKakaoRead({
      roomTitle: "가나 스튜디오",
      rows: [
        { texts: ["2026년 11월 25일 수요일"] },
        { texts: ["누가 보냈는지 모름", "오전 9:00"] },
      ],
    });
    const message = batch.messages.at(0);
    expect(message?.direction).toBe("unknown");
    const sender = message?.participants.find((p) => p.role === "sender");
    expect(
      batch.identities.find((identity) => identity.id === sender?.identityId)?.displayName,
    ).toBe("발신자 미확인");
  });

  it("TC-S71 시각이 없는 행은 같은 날 다음 같은 방향 행의 시각을 쓰고, 알 수 없으면 제외한다", () => {
    const { batch, skipped } = convertKakaoRead({
      roomTitle: "가나 스튜디오",
      areaWidth: 600,
      rows: [
        { texts: ["이전 날짜를 모르는 행", "오전 8:00"], ...LEFT },
        { texts: ["2026년 11월 25일 수요일"] },
        { texts: ["같은 분에 보낸 첫 말풍선"], ...LEFT },
        { texts: ["같은 분에 보낸 끝 말풍선", "오전 9:05"], ...LEFT },
        { texts: ["시각을 알 수 없는 내 말풍선"], ...RIGHT },
      ],
    });
    expect(
      batch.messages.map((message) => [message.bodyText, message.sentAt.slice(11, 16)]),
    ).toEqual([
      ["같은 분에 보낸 첫 말풍선", "09:05"],
      ["같은 분에 보낸 끝 말풍선", "09:05"],
    ]);
    expect(skipped).toBe(2);
  });

  it("TC-S71 같은 분의 메시지는 화면 순서를 유지한다", () => {
    const { batch } = convertKakaoRead({
      roomTitle: "가나 스튜디오",
      areaWidth: 600,
      rows: [
        { texts: ["2026년 11월 25일 수요일"] },
        { texts: ["첫째"], ...LEFT },
        { texts: ["둘째", "오전 9:05"], ...LEFT },
      ],
    });
    const times = batch.messages.map((message) => Date.parse(message.sentAt));
    expect(times[0]).toBeLessThan(times[1] ?? 0);
  });

  it("TC-S71 같은 화면을 다시 읽어도 메시지가 한 번만 저장되고 같은 문구의 반복은 구분한다", () => {
    const read = directRead();
    read.rows.push(
      { texts: ["네", "오후 12:31"], ...RIGHT },
      { texts: ["네", "오후 12:31"], ...RIGHT },
    );
    const first = convertKakaoRead(read).batch;
    const again = convertKakaoRead(read).batch;
    const store = mergeImport(mergeImport(EMPTY_STORE, first), again);
    expect(first.messages).toHaveLength(5);
    expect(store.messages).toHaveLength(5);
    expect(store.identities).toHaveLength(first.identities.length);
    expect(store.conversations).toHaveLength(1);
  });

  it("TC-S71 일부만 겹치게 스크롤해 다시 읽어도 겹치는 메시지는 합쳐진다", () => {
    const full = directRead();
    const scrolled: KakaoRawRead = { ...full, rows: full.rows.slice(3) };
    const store = mergeImport(
      mergeImport(EMPTY_STORE, convertKakaoRead(scrolled).batch),
      convertKakaoRead(full).batch,
    );
    expect(store.messages).toHaveLength(3);
  });

  it("TC-S71 첨부 표시는 지원하지 않아 attachments를 만들지 않는다", () => {
    const { batch } = convertKakaoRead(directRead());
    expect(batch.messages.every((message) => message.attachments === undefined)).toBe(true);
  });
});

describe("TC-F10 KakaoTalk 읽기 실패", () => {
  it("TC-F10 보조 프로그램의 실패 사유와 정상 응답만 받아들인다", () => {
    for (const reason of ["not_macos", "not_running", "no_permission", "no_chat_window"] as const) {
      expect(parseKakaoReadResponse({ ok: false, reason })).toEqual({ ok: false, reason });
    }
    expect(parseKakaoReadResponse({ ok: false, reason: "other" })).toBeUndefined();
    expect(parseKakaoReadResponse({ ok: true, read: { roomTitle: "방", rows: [] } })).toEqual({
      ok: true,
      read: { roomTitle: "방", rows: [] },
    });
    expect(parseKakaoReadResponse(null)).toBeUndefined();
    expect(parseKakaoReadResponse({ ok: true })).toBeUndefined();
    expect(
      parseKakaoReadResponse({ ok: true, read: { roomTitle: "방", rows: [{ texts: [1] }] } }),
    ).toBeUndefined();
    expect(
      parseKakaoReadResponse({
        ok: true,
        read: { roomTitle: "방", rows: [{ texts: ["a"], x: Number.NaN }] },
      }),
    ).toBeUndefined();
  });

  it("TC-F10 조건마다 필요한 조치를 안내한다", () => {
    expect(kakaoFailureText("not_macos")).toContain("Mac");
    expect(kakaoFailureText("not_running")).toContain("실행");
    expect(kakaoFailureText("no_permission")).toContain("손쉬운 사용");
    expect(kakaoFailureText("no_chat_window")).toContain("대화방");
    expect(kakaoFailureText("no_extension")).toContain("보조 프로그램");
    expect(kakaoFailureText("timeout")).toContain("다시");
  });

  it("TC-F10 실패해도 이전에 읽은 메시지가 남아 있다는 문구를 함께 보여 준다", () => {
    expect(kakaoStatusText({ status: "failed", reason: "no_permission" }, true)).toContain(
      "이미 읽은 메시지는 그대로",
    );
    expect(kakaoStatusText({ status: "failed", reason: "no_permission" }, false)).not.toContain(
      "이미 읽은 메시지는 그대로",
    );
  });
});

describe("TC-S71 받은편지함의 KakaoTalk 상태 문구", () => {
  it("TC-S71 아직 읽지 않았으면 문구가 없다", () => {
    expect(kakaoStatusText({ status: "idle" }, false)).toBeUndefined();
  });

  it("TC-S71 읽는 중과 완료 상태를 알려 주고 본문이 서버로 가지 않음을 밝힌다", () => {
    expect(kakaoStatusText({ status: "loading" }, false)).toBe("KakaoTalk 읽는 중");
    const done = kakaoStatusText(
      { status: "done", roomTitle: "가나 스튜디오", count: 3, skipped: 0 },
      true,
    );
    expect(done).toContain("가나 스튜디오");
    expect(done).toContain("3개");
    expect(done).toContain("이 브라우저에만 저장");
  });

  it("TC-S71 제외한 메시지가 있으면 개수와 이유를 알려 준다", () => {
    const text = kakaoStatusText(
      { status: "done", roomTitle: "가나 스튜디오", count: 3, skipped: 2 },
      true,
    );
    expect(text).toContain("2개");
    expect(text).toContain("날짜");
  });
});

describe("TC-S71 날짜 구분선이 없는 화면", () => {
  const rows = [
    { texts: ["오전 9:00", "상대", "안녕하세요"], x: 16, width: 240 },
    { texts: ["오전 9:01", "답장"], x: 340, width: 240 },
  ];
  const now = new Date("2026-12-02T03:00:00Z");

  it("TC-S71 날짜 구분선이 하나도 없으면 오늘 날짜로 추정하고 알린다", () => {
    const { batch, assumedToday } = convertKakaoRead(
      { roomTitle: "상대", areaWidth: 600, rows },
      now,
    );
    expect(batch.messages).toHaveLength(2);
    expect(batch.messages.every((message) => message.sentAt.startsWith("2026-12-02"))).toBe(true);
    expect(assumedToday).toBe(true);
    expect(
      kakaoStatusText(
        { status: "done", roomTitle: "상대", count: 2, skipped: 0, assumedToday: true },
        true,
      ),
    ).toContain("오늘 대화");
  });

  it("TC-S71 날짜 구분선이 있으면 추정하지 않는다", () => {
    const dated = [{ texts: ["2026년 11월 30일 월요일"], x: 200, width: 200 }, ...rows];
    const { batch, assumedToday } = convertKakaoRead(
      { roomTitle: "상대", areaWidth: 600, rows: dated },
      now,
    );
    expect(assumedToday).toBeUndefined();
    expect(batch.messages.every((message) => message.sentAt.startsWith("2026-11-30"))).toBe(true);
  });
});
