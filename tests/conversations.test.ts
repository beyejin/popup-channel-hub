import { describe, expect, it } from "vitest";
import {
  contactMessages,
  defaultContacts,
  listConversations,
  contactIdentities,
  foldNames,
  assignRoom,
  mergeContacts,
  roomMessages,
  roomsOfContact,
  roomParticipants,
  splitContact,
  unassignRoom,
  withoutAssignedRooms,
} from "../lib/conversations";
import { conversation, email, identities as i, slack, store } from "./fixtures/mvp";

const sender = (identityId: string) => ({ identityId, role: "sender" as const });
const to = (identityId: string) => ({ identityId, role: "to" as const });
const cc = (identityId: string) => ({ identityId, role: "cc" as const });

function contactOf(identityId: string) {
  return `contact:${identityId}`;
}

describe("상대 목록", () => {
  it("TC-S04 마지막 메시지가 최신인 상대부터 정렬한다", () => {
    const data = store([
      email({
        id: "a1",
        conversationId: "t-a",
        sentAt: "2026-11-29T09:00:00+09:00",
        participants: [sender(i.gmailA.id), to(i.gmailMe.id)],
      }),
      email({
        id: "b1",
        conversationId: "t-b",
        sentAt: "2026-11-30T09:00:00+09:00",
        participants: [sender(i.gmailB.id), to(i.gmailMe.id)],
      }),
    ]);

    const items = listConversations(data, defaultContacts(data));

    expect(items.map((item) => item.id)).toEqual([contactOf(i.gmailB.id), contactOf(i.gmailA.id)]);
  });

  it("목록 항목은 마지막 메시지 미리보기와 대화한 채널을 알려 준다", () => {
    const data = store([
      email({
        id: "a1",
        conversationId: "t-a",
        sentAt: "2026-11-29T00:00:00Z",
        subject: "견적 문의",
        bodyText: "본문",
        participants: [sender(i.gmailA.id), to(i.gmailMe.id)],
      }),
      slack({
        id: "a2",
        conversationId: "dm-a",
        sentAt: "2026-11-30T00:00:00Z",
        bodyText: "  색상은\n화이트로  ",
        participants: [sender(i.slackA.id), to(i.slackMe.id)],
      }),
    ]);
    const contacts = mergeContacts(
      defaultContacts(data),
      contactOf(i.gmailA.id),
      contactOf(i.slackA.id),
    );

    const item = listConversations(data, contacts).at(0);

    expect(item?.preview).toBe("색상은 화이트로");
    expect(item?.channels).toEqual(["gmail", "slack"]);
  });

  it("TC-S28 목록 미리보기에는 답장 메일의 인용 부분을 넣지 않는다", () => {
    const data = store([
      email({
        id: "r1",
        conversationId: "t-a",
        direction: "sent",
        sentAt: "2026-11-30T00:00:00Z",
        bodyText:
          "진행하겠습니다.\n\nOn Tue, Nov 25, 2026 at 10:30 AM A <a@example.com> wrote:\n> 견적입니다.",
        participants: [sender(i.gmailMe.id), to(i.gmailA.id)],
      }),
    ]);

    expect(listConversations(data, defaultContacts(data)).at(0)?.preview).toBe("진행하겠습니다.");
  });

  it("TC-S05 참조인은 상대 목록에 넣지 않고 메일의 참조인으로 보여 준다", () => {
    const data = store([
      email({
        id: "m1",
        conversationId: "t1",
        direction: "sent",
        sentAt: "2026-11-30T00:00:00Z",
        participants: [sender(i.gmailMe.id), to(i.gmailA.id), cc(i.gmailC.id)],
      }),
    ]);
    const contacts = defaultContacts(data);

    const items = listConversations(data, contacts);
    const message = contactMessages(data, contacts, contactOf(i.gmailA.id)).at(0);

    expect(items.map((item) => item.id)).toEqual([contactOf(i.gmailA.id)]);
    expect(message?.ccNames).toEqual(["참조인 C"]);
  });

  it("TC-S09 슬랙 채널은 대화방 항목 하나로 나오고 상대 A의 DM에 섞이지 않는다", () => {
    const data = store(
      [
        slack({
          id: "dm1",
          conversationId: "dm-a",
          sentAt: "2026-11-29T00:00:00Z",
          participants: [sender(i.slackA.id), to(i.slackMe.id)],
        }),
        slack({
          id: "ch1",
          conversationId: "ch-popup",
          sentAt: "2026-11-30T00:00:00Z",
          participants: [sender(i.slackA.id)],
        }),
        slack({
          id: "ch2",
          conversationId: "ch-popup",
          sentAt: "2026-11-30T01:00:00Z",
          participants: [sender(i.slackD.id)],
        }),
      ],
      [
        conversation("dm-a", "direct", "slack"),
        { ...conversation("ch-popup", "channel", "slack"), title: "#popup" },
      ],
    );
    const contacts = defaultContacts(data);

    const items = listConversations(data, contacts);

    expect(items.map((item) => [item.kind, item.id, item.title])).toEqual([
      ["room", "ch-popup", "#popup"],
      ["contact", contactOf(i.slackA.id), "상대 A"],
    ]);
    expect(contactMessages(data, contacts, contactOf(i.slackA.id)).map((m) => m.id)).toEqual([
      "dm1",
    ]);
  });
});

describe("상대별 대화", () => {
  it("TC-S07 최신순으로 내가 보냈는지, 채널, 시각, 원문과 이름 옆 채널을 보여 준다", () => {
    const data = store([
      email({
        id: "r1",
        conversationId: "t1",
        sentAt: "2026-11-28T00:00:00Z",
        bodyText: "첫 문의",
        participants: [sender(i.gmailA.id), to(i.gmailMe.id)],
      }),
      email({
        id: "s1",
        conversationId: "t1",
        direction: "sent",
        sentAt: "2026-11-29T00:00:00Z",
        bodyText: "답장",
        participants: [sender(i.gmailMe.id), to(i.gmailA.id)],
      }),
      email({
        id: "r2",
        conversationId: "t1",
        sentAt: "2026-11-30T00:00:00Z",
        bodyText: "  단가 조정\n원문 그대로  ",
        participants: [sender(i.gmailA.id), to(i.gmailMe.id)],
      }),
    ]);

    const messages = contactMessages(data, defaultContacts(data), contactOf(i.gmailA.id));

    expect(messages.map((m) => [m.id, m.isMine, m.channel, m.sentAt, m.senderLabel])).toEqual([
      ["r2", false, "gmail", "2026-11-30T00:00:00Z", "가나 스튜디오 (Gmail)"],
      ["s1", true, "gmail", "2026-11-29T00:00:00Z", "나"],
      ["r1", false, "gmail", "2026-11-28T00:00:00Z", "가나 스튜디오 (Gmail)"],
    ]);
    expect(messages[0]?.bodyText).toBe("  단가 조정\n원문 그대로  ");
  });

  it("TC-S06 TC-S21 받는 사람이 여럿인 메일은 두 상대에 모두 나오고 원문은 하나다", () => {
    const data = store([
      email({
        id: "m1",
        conversationId: "t1",
        direction: "sent",
        sentAt: "2026-11-30T00:00:00Z",
        participants: [sender(i.gmailMe.id), to(i.gmailA.id), to(i.gmailB.id), cc(i.gmailC.id)],
      }),
    ]);
    const contacts = defaultContacts(data);

    const forA = contactMessages(data, contacts, contactOf(i.gmailA.id));
    const forB = contactMessages(data, contacts, contactOf(i.gmailB.id));

    expect(forA.map((m) => m.id)).toEqual(["m1"]);
    expect(forB.map((m) => m.id)).toEqual(["m1"]);
    expect(data.messages).toHaveLength(1);
    expect(forA[0]?.ccNames).toEqual(["참조인 C"]);
  });

  it("TC-S35 받는 사람이 없는 내 슬랙 DM은 대화방 구성원으로 상대 대화에 넣는다", () => {
    const data = store(
      [
        slack({
          id: "dm-sent",
          conversationId: "dm-a",
          direction: "sent",
          sentAt: "2026-11-30T00:00:00Z",
          bodyText: "확인했습니다",
          participants: [sender(i.slackMe.id)],
        }),
      ],
      [
        {
          ...conversation("dm-a", "direct", "slack"),
          memberIdentityIds: [i.slackMe.id, i.slackA.id],
        },
      ],
    );
    const contacts = defaultContacts(data);

    expect(contacts.map((contact) => contact.id)).toEqual([contactOf(i.slackA.id)]);
    expect(contactMessages(data, contacts, contactOf(i.slackA.id)).map((m) => m.id)).toEqual([
      "dm-sent",
    ]);
  });

  it("TC-S57 나와의 슬랙 DM은 나를 상대로 목록과 대화에 나온다", () => {
    const data = store(
      [
        slack({
          id: "dm-self",
          conversationId: "dm-me",
          direction: "sent",
          sentAt: "2026-11-30T00:00:00Z",
          bodyText: "메모",
          participants: [sender(i.slackMe.id)],
        }),
      ],
      [
        {
          ...conversation("dm-me", "direct", "slack"),
          // 슬랙은 나와의 DM 상대도 나로 알려 주므로 같은 신원이 두 번 들어온다.
          memberIdentityIds: [i.slackMe.id, i.slackMe.id],
        },
      ],
    );
    const contacts = defaultContacts(data);

    expect(contacts.map((contact) => contact.id)).toEqual([contactOf(i.slackMe.id)]);
    expect(listConversations(data, contacts).map((item) => item.title)).toEqual(["나"]);
    expect(contactMessages(data, contacts, contactOf(i.slackMe.id)).map((m) => m.id)).toEqual([
      "dm-self",
    ]);
  });

  it("TC-S36 받는 사람(To) 없이 숨은 참조만 있는 보낸 메일은 숨은 참조 상대의 대화에 넣는다", () => {
    const data = store([
      email({
        id: "bcc1",
        conversationId: "t-bcc",
        direction: "sent",
        sentAt: "2026-11-30T00:00:00Z",
        participants: [sender(i.gmailMe.id), { identityId: i.gmailB.id, role: "bcc" }],
      }),
    ]);
    const contacts = defaultContacts(data);

    expect(contactMessages(data, contacts, contactOf(i.gmailB.id)).map((m) => m.id)).toEqual([
      "bcc1",
    ]);
  });

  it("없는 상대를 조회하면 빈 대화를 돌려준다", () => {
    const data = store([]);
    expect(contactMessages(data, defaultContacts(data), "contact:없음")).toEqual([]);
  });
});

describe("같은 사람 합치기", () => {
  const data = store([
    email({
      id: "mail",
      conversationId: "t1",
      sentAt: "2026-11-29T00:00:00Z",
      participants: [sender(i.gmailA.id), to(i.gmailMe.id)],
    }),
    slack({
      id: "dm",
      conversationId: "dm-a",
      sentAt: "2026-11-30T00:00:00Z",
      participants: [sender(i.slackA.id), to(i.slackMe.id)],
    }),
  ]);

  it("TC-S08 Gmail A와 슬랙 A를 합치면 목록에 하나만 있고 두 채널 메시지가 섞여 나온다", () => {
    const contacts = mergeContacts(
      defaultContacts(data),
      contactOf(i.gmailA.id),
      contactOf(i.slackA.id),
    );

    const items = listConversations(data, contacts);
    const messages = contactMessages(data, contacts, contactOf(i.gmailA.id));

    expect(items.map((item) => item.id)).toEqual([contactOf(i.gmailA.id)]);
    expect(messages.map((m) => [m.id, m.senderLabel])).toEqual([
      ["dm", "상대 A (슬랙)"],
      ["mail", "가나 스튜디오 (Gmail)"],
    ]);
  });

  it("TC-S22 합친 결과를 다시 써도 연결이 유지된다", () => {
    const merged = mergeContacts(
      defaultContacts(data),
      contactOf(i.gmailA.id),
      contactOf(i.slackA.id),
    );
    const reopened = structuredClone(merged);

    expect(contactMessages(data, reopened, contactOf(i.gmailA.id)).map((m) => m.id)).toEqual([
      "dm",
      "mail",
    ]);
  });

  it("자기 자신이나 없는 상대와는 합치지 않는다", () => {
    const contacts = defaultContacts(data);
    expect(mergeContacts(contacts, contactOf(i.gmailA.id), contactOf(i.gmailA.id))).toEqual(
      contacts,
    );
    expect(mergeContacts(contacts, contactOf(i.gmailA.id), "contact:없음")).toEqual(contacts);
  });

  const merged = () =>
    mergeContacts(defaultContacts(data), contactOf(i.gmailA.id), contactOf(i.slackA.id));

  it("합친 상대의 채널별 신원을 이름과 채널로 알려 준다", () => {
    expect(contactIdentities(data, merged(), contactOf(i.gmailA.id))).toEqual([
      { identityId: i.gmailA.id, label: "가나 스튜디오 (Gmail)" },
      { identityId: i.slackA.id, label: "상대 A (슬랙)" },
    ]);
    expect(contactIdentities(data, merged(), "contact:없음")).toEqual([]);
  });

  it("TC-S29 합치기를 되돌리면 두 상대로 나뉘고 각자 자기 채널 메시지만 보인다", () => {
    const contacts = splitContact(data, merged(), contactOf(i.gmailA.id), i.slackA.id);

    expect(listConversations(data, contacts).map((item) => [item.id, item.title])).toEqual([
      [contactOf(i.slackA.id), "상대 A"],
      [contactOf(i.gmailA.id), "가나 스튜디오"],
    ]);
    expect(contactMessages(data, contacts, contactOf(i.gmailA.id)).map((m) => m.id)).toEqual([
      "mail",
    ]);
    expect(contactMessages(data, contacts, contactOf(i.slackA.id)).map((m) => m.id)).toEqual([
      "dm",
    ]);
  });

  it("TC-F12 신원이 하나뿐이거나 없는 상대·신원이면 그대로 둔다", () => {
    const single = defaultContacts(data);
    expect(splitContact(data, single, contactOf(i.gmailA.id), i.gmailA.id)).toEqual(single);
    expect(splitContact(data, merged(), "contact:없음", i.slackA.id)).toEqual(merged());
    expect(splitContact(data, merged(), contactOf(i.gmailA.id), i.gmailB.id)).toEqual(merged());
  });
});

describe("대화방", () => {
  it("TC-S09 대화방을 열면 그 방의 메시지만 최신순으로 보여 준다", () => {
    const data = store(
      [
        slack({
          id: "dm1",
          conversationId: "dm-a",
          sentAt: "2026-11-29T00:00:00Z",
          participants: [sender(i.slackA.id), to(i.slackMe.id)],
        }),
        slack({
          id: "ch1",
          conversationId: "ch-popup",
          sentAt: "2026-11-30T00:00:00Z",
          participants: [sender(i.slackA.id)],
        }),
        slack({
          id: "ch2",
          conversationId: "ch-popup",
          direction: "sent",
          sentAt: "2026-11-30T01:00:00Z",
          participants: [sender(i.slackMe.id)],
        }),
      ],
      [conversation("dm-a", "direct", "slack"), conversation("ch-popup", "channel", "slack")],
    );

    expect(roomMessages(data, "ch-popup").map((m) => [m.id, m.senderLabel])).toEqual([
      ["ch2", "나"],
      ["ch1", "상대 A (슬랙)"],
    ]);
    expect(roomMessages(data, "dm-a")).toEqual([]);
  });

  it("TC-S58 슬랙 스레드 답글만 답글로 표시하고 원글과 일반 메시지는 그대로 둔다", () => {
    const data = store(
      [
        slack({
          id: "root",
          externalId: "100.000001",
          sourceThreadId: "100.000001",
          conversationId: "ch-popup",
          sentAt: "2026-11-30T00:00:00Z",
          participants: [sender(i.slackA.id)],
        }),
        slack({
          id: "reply",
          externalId: "101.000001",
          sourceThreadId: "100.000001",
          conversationId: "ch-popup",
          sentAt: "2026-11-30T00:01:00Z",
          participants: [sender(i.slackA.id)],
        }),
        slack({
          id: "plain",
          externalId: "102.000001",
          conversationId: "ch-popup",
          sentAt: "2026-11-30T00:02:00Z",
          participants: [sender(i.slackA.id)],
        }),
      ],
      [conversation("ch-popup", "channel", "slack")],
    );

    expect(roomMessages(data, "ch-popup").map((m) => [m.id, m.isThreadReply])).toEqual([
      ["plain", false],
      ["reply", true],
      ["root", false],
    ]);
  });
});

describe("대화방 참여자 표시", () => {
  const room = (kind: "group" | "channel", memberIdentityIds?: string[]) => ({
    ...conversation("room-1", kind, "slack"),
    memberIdentityIds,
  });
  const said = (id: string, identityId: string, sentAt: string) =>
    slack({ id, conversationId: "room-1", sentAt, participants: [sender(identityId)] });

  it("TC-S78 구성원이 있는 그룹·채널은 구성원 이름을 전체 구성원으로 돌려준다", () => {
    for (const kind of ["group", "channel"] as const) {
      const data = store(
        [said("m1", i.slackA.id, "2026-11-29T09:00:00+09:00")],
        [room(kind, [i.slackMe.id, i.slackA.id, i.slackD.id])],
      );
      expect(roomParticipants(data, "room-1")).toEqual({
        names: ["나", "상대 A", "다른 사람 D"],
        isComplete: true,
      });
    }
  });

  it("TC-S78 구성원 정보가 없으면 보이는 발신자만 최신 발언 순으로 중복 없이 돌려주고 전체가 아니라고 표시한다", () => {
    const data = store(
      [
        said("m1", i.slackA.id, "2026-11-29T09:00:00+09:00"),
        said("m2", i.slackD.id, "2026-11-29T10:00:00+09:00"),
        said("m3", i.slackA.id, "2026-11-29T11:00:00+09:00"),
      ],
      [room("group")],
    );
    expect(roomParticipants(data, "room-1")).toEqual({
      names: ["상대 A", "다른 사람 D"],
      isComplete: false,
    });
  });

  it("TC-S78 카카오톡은 memberIdentityIds가 있어도 보이는 발신자만 돌려주고 전체가 아니라고 표시한다", () => {
    const data = store(
      [{ ...said("m1", i.slackA.id, "2026-11-29T09:00:00+09:00"), channel: "kakao" }],
      [
        {
          ...conversation("room-1", "group", "kakao"),
          memberIdentityIds: [i.slackA.id, i.slackD.id],
        },
      ],
    );
    expect(roomParticipants(data, "room-1")).toEqual({ names: ["상대 A"], isComplete: false });
  });

  it("TC-S78 이름을 알 수 없는 구성원은 건너뛰고, 모두 모르면 발신자로 대신한다", () => {
    const partial = store(
      [said("m1", i.slackA.id, "2026-11-29T09:00:00+09:00")],
      [room("channel", ["i-unknown", i.slackD.id])],
    );
    expect(roomParticipants(partial, "room-1")).toEqual({
      names: ["다른 사람 D"],
      isComplete: true,
    });
    const none = store(
      [said("m1", i.slackA.id, "2026-11-29T09:00:00+09:00")],
      [room("channel", ["i-unknown"])],
    );
    expect(roomParticipants(none, "room-1")).toEqual({ names: ["상대 A"], isComplete: false });
  });

  it("TC-S78 그룹·채널이 아니거나 보여 줄 이름이 없으면 표시하지 않는다", () => {
    const direct = store(
      [said("m1", i.slackA.id, "2026-11-29T09:00:00+09:00")],
      [{ ...conversation("room-1", "direct", "slack"), memberIdentityIds: [i.slackA.id] }],
    );
    expect(roomParticipants(direct, "room-1")).toBeUndefined();
    expect(roomParticipants(store([], [room("group")]), "room-1")).toBeUndefined();
    expect(roomParticipants(store([], []), "missing")).toBeUndefined();
  });

  it("TC-S78 이름이 많으면 앞의 일부만 보이고 나머지는 접는다", () => {
    const names = ["가", "나", "다", "라", "마", "바", "사"];
    expect(foldNames(names, 5)).toEqual({ shown: names.slice(0, 5), hiddenCount: 2 });
    expect(foldNames(names.slice(0, 5), 5)).toEqual({ shown: names.slice(0, 5), hiddenCount: 0 });
    expect(foldNames(names, 5, true)).toEqual({ shown: names, hiddenCount: 0 });
  });
});

describe("대화방을 상대 안에 넣고 빼기", () => {
  const data = store(
    [
      slack({
        id: "r1",
        conversationId: "ch-popup",
        sentAt: "2026-11-29T10:00:00+09:00",
        participants: [sender(i.slackA.id)],
        bodyText: "채널 이야기",
      }),
      slack({
        id: "r2",
        conversationId: "ch-other",
        sentAt: "2026-11-29T09:00:00+09:00",
        participants: [sender(i.slackD.id)],
      }),
      email({
        id: "m1",
        conversationId: "t-b",
        sentAt: "2026-11-29T08:00:00+09:00",
        participants: [sender(i.gmailB.id), to(i.gmailMe.id)],
      }),
    ],
    [
      conversation("ch-popup", "channel", "slack"),
      conversation("ch-other", "channel", "slack"),
      conversation("t-b", "email_thread", "gmail"),
    ],
  );
  const contact = contactOf(i.gmailB.id);
  const all = listConversations(data, defaultContacts(data));

  it("TC-S25 넣은 대화방은 상대 목록에 따로 나오지 않고 그 상대 안에서 따로 보인다", () => {
    const assignments = assignRoom([], "ch-popup", contact);
    const list = withoutAssignedRooms(all, assignments);
    expect(list.filter((item) => item.kind === "room").map((item) => item.id)).toEqual([
      "ch-other",
    ]);
    expect(roomsOfContact(all, assignments, contact).map((item) => item.id)).toEqual(["ch-popup"]);
    // 메시지 원본은 그대로다
    expect(roomMessages(data, "ch-popup").map((message) => message.id)).toEqual(["r1"]);
    // 1:1 대화에는 방 메시지가 섞이지 않는다
    expect(contactMessages(data, defaultContacts(data), contact).map((m) => m.id)).toEqual(["m1"]);
  });

  it("TC-S25 방 하나는 한 상대에게만 넣을 수 있다", () => {
    const first = assignRoom([], "ch-popup", contact);
    expect(assignRoom(first, "ch-popup", "contact:다른-상대")).toEqual(first);
  });

  it("TC-S30 빼면 상대 목록에 다시 따로 나오고 그 상대 안에서는 사라진다", () => {
    const assigned = assignRoom([], "ch-popup", contact);
    const removed = unassignRoom(assigned, "ch-popup");
    expect(removed).toEqual([]);
    expect(withoutAssignedRooms(all, removed).map((item) => item.id)).toEqual(
      all.map((item) => item.id),
    );
    expect(roomsOfContact(all, removed, contact)).toEqual([]);
  });
});
