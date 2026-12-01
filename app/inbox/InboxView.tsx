"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useHotkeys } from "@astryxdesign/core/hooks";
import Link from "next/link";
import Image from "next/image";
import danjiMark from "./danji-mark.png";
import "./inbox.css";
import type {
  ChatMessage as ChatMessageData,
  Contact,
  ConversationLocation,
  RoomAssignment,
} from "@/lib/conversations";
import {
  CHANNEL_LABELS,
  contactIdentities,
  contactMessages,
  defaultContacts,
  listConversations,
  mergeContacts,
  roomMessages,
  roomParticipants,
  roomsOfContact,
  slackNameOf,
  splitContact,
  withoutAssignedRooms,
} from "@/lib/conversations";
import { sampleMessageStore } from "@/lib/fixtures/messages";
import {
  mergeImport,
  type ImportBatch,
  type MessageStore,
  type SourceChannel,
} from "@/lib/messages";
import { parseSearchQuery, searchMessages } from "@/lib/search";
import { instagramStatusText, useInstagramImport } from "./instagram";
import { kakaoStatusText, useKakaoImport } from "./kakao";
import { KakaoExportImport } from "./KakaoExportImport";
import { clearKakaoStore } from "./kakaoStore";
import { useRoomAssignments } from "./rooms";
import {
  addNewContacts,
  migrateSlackContactLinks,
  recentSlackTargets,
  restoreSlackContactLinks,
  saveSlackContactLinks,
  slackStatusText,
  useSlackImport,
} from "./slack";
import { gmailStatusLine, useGmailStatus, type GmailConnectionState } from "./gmail";
import { useFullBodies, useServerSearchIds, withFullBodies } from "./lazy-bodies";
import { Avatar } from "./Avatar";
import { ChannelLogo } from "./ChannelLogo";
import { MailThread } from "./MailThread";
import { MessageBody } from "./MessageBody";
import { AttachmentList } from "./AttachmentList";
import { MergeCandidates } from "./MergeCandidates";
import { suggestPeople } from "./person-suggestions";
import { recentPeople } from "./recent-people";
import { currentInboxTheme, subscribeInboxTheme, setInboxTheme } from "./theme";
import { RoomParticipants } from "./RoomParticipants";
import { groupMailThreads } from "./mail-thread";
import { tidyPreview } from "./text";
import {
  fullTimeLabel,
  groupChatTimeline,
  listTimeLabel,
  messageTimeLabel,
  toChatOrder,
} from "./time";

// 서버 렌더와 하이드레이션 중에는 null을 돌려 상대 표기("오늘" 등)를 쓰지 않고,
// 하이드레이션이 끝나면 브라우저의 현재 시각으로 다시 그린다.
const pageOpenedAt = Date.now();
const subscribeNothing = () => () => undefined;
function useNow(): number | null {
  return useSyncExternalStore(
    subscribeNothing,
    () => pageOpenedAt,
    () => null,
  );
}

function withoutBulk(store: MessageStore): MessageStore {
  return { ...store, messages: store.messages.filter((message) => message.isBulk !== true) };
}

const ALL_CHANNELS = "all";
const DISPLAY_CHANNELS: SourceChannel[] = ["gmail", "slack", "kakao", "instagram"];
const UPCOMING_CHANNELS: SourceChannel[] = ["kakao"];
/** 서버에 저장하지 않는 채널의 신원. 상대 연결은 DB에 저장하지 않고 화면에만 둔다 */
const UNSTORED_IDENTITY_PREFIXES = ["slack:", "instagram:", "kakao:"];
function isUnstoredIdentity(identityId: string): boolean {
  return UNSTORED_IDENTITY_PREFIXES.some((prefix) => identityId.startsWith(prefix));
}
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

interface InboxData {
  store: MessageStore;
  contacts: Contact[];
  roomAssignments?: RoomAssignment[];
}

interface ContactResponse {
  id: string;
  displayName: string;
  identities: { id: string; channel: SourceChannel; displayName: string }[];
}

function toContact(contact: ContactResponse): Contact {
  return {
    id: contact.id,
    displayName: contact.displayName,
    identityIds: contact.identities.map((identity) => identity.id),
  };
}

function preserveSlackLinks(
  contact: Contact,
  currentContacts: Contact[],
  ...contactIds: string[]
): Contact {
  const slackIds = new Set(
    contactIds.flatMap(
      (contactId) =>
        currentContacts
          .find((current) => current.id === contactId)
          ?.identityIds.filter(isUnstoredIdentity) ?? [],
    ),
  );
  return {
    ...contact,
    identityIds: [
      ...contact.identityIds,
      ...[...slackIds].filter((id) => !contact.identityIds.includes(id)),
    ],
  };
}

export function InboxView({
  preview = false,
  initialData,
  initialLoadError,
  initialGmail,
  persistContactChanges = false,
  sessionUserId,
}: {
  preview?: boolean;
  initialData?: InboxData;
  initialLoadError?: string;
  initialGmail?: GmailConnectionState;
  persistContactChanges?: boolean;
  sessionUserId?: string;
}) {
  const now = useNow();
  // 가짜 데이터에 슬랙에서 불러온 메시지를 더한다. 상대 목록은 사용자의 합치기를 지키며 새 상대만 더한다.
  const [data, setData] = useState(() => ({
    store: initialData?.store ?? sampleMessageStore,
    contacts: initialData?.contacts ?? defaultContacts(sampleMessageStore),
  }));
  const [contactChangePending, setContactChangePending] = useState(false);
  const [mergeChoice, setMergeChoice] = useState<{ id: string; label: string }>();
  const [contactChangeError, setContactChangeError] = useState<string>();
  const [transientLinkNotice, setTransientLinkNotice] = useState<string>();
  const { contacts } = data;
  // 광고·알림 메일은 기본으로 숨긴다. 저장된 데이터는 지우지 않고 화면에서만 거른다.
  const [hideBulk, setHideBulk] = useState(true);
  const bulkCount = data.store.messages.filter((message) => message.isBulk === true).length;
  const store = hideBulk ? withoutBulk(data.store) : data.store;
  const restoreLinks = (contacts: Contact[]) => {
    if (!sessionUserId) return contacts;
    try {
      migrateSlackContactLinks(localStorage, sessionStorage, sessionUserId);
      return restoreSlackContactLinks(localStorage, sessionUserId, contacts);
    } catch {
      return contacts;
    }
  };
  const saveLinks = (contacts: Contact[], changedIds: string[]) => {
    if (!sessionUserId) return false;
    try {
      migrateSlackContactLinks(localStorage, sessionStorage, sessionUserId);
      saveSlackContactLinks(localStorage, sessionUserId, contacts, changedIds);
      return true;
    } catch {
      return false;
    }
  };
  const importBatch = (batch: ImportBatch) => {
    setData((current) => {
      const next = mergeImport(current.store, batch);
      return { store: next, contacts: restoreLinks(addNewContacts(current.contacts, next)) };
    });
  };
  const {
    state: slackState,
    retry: retrySlack,
    refreshing: slackRefreshing,
    refreshRecent: refreshSlack,
  } = useSlackImport(importBatch, !preview, sessionUserId);
  const slackStatus = slackStatusText(slackState);
  const { state: instagramState, retry: retryInstagram } = useInstagramImport(
    importBatch,
    !preview,
  );
  const instagramStatus = instagramStatusText(instagramState);
  const {
    state: kakaoState,
    read: readKakao,
    importExport: importKakaoExport,
  } = useKakaoImport(importBatch, !preview);
  const gmail = useGmailStatus(initialGmail);
  const gmailStatus = gmailStatusLine(gmail.state, gmail.finishedWhileOpen);
  const storeChannels = [...new Set(store.messages.map((message) => message.channel))].sort();
  // 카카오톡은 미리보기에서만 준비 중이다. 로그인한 화면에서는 사용자가 눌러 읽는다.
  const upcomingChannels = preview ? UPCOMING_CHANNELS : [];
  const kakaoStatus = kakaoStatusText(kakaoState, storeChannels.includes("kakao"));
  // 저장해 둔 카카오톡 대화가 있으면 읽은 직후가 아니어도 상태 줄과 지우기 버튼을 보여 준다.
  const kakaoStored = !preview && storeChannels.includes("kakao");
  const {
    assignments: roomAssignments,
    pending: roomPending,
    error: roomError,
    assign: assignRoomTo,
    remove: removeRoomFrom,
  } = useRoomAssignments(initialData?.roomAssignments ?? [], persistContactChanges);
  // 상대 안에 넣은 방은 목록에 따로 나오지 않지만, 그 상대 안에서 열 수 있어야 하므로 전체 목록도 둔다.
  const allItems = listConversations(store, contacts);
  const items = withoutAssignedRooms(allItems, roomAssignments);
  const [selected, setSelected] = useState<ConversationLocation | undefined>(() => {
    const first = items.at(0);
    return first && { kind: first.kind, id: first.id };
  });
  const [query, setQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [infoOpen, setInfoOpen] = useState(false);
  const theme = useSyncExternalStore(subscribeInboxTheme, currentInboxTheme, () => "dark");
  function changeTheme() {
    setInboxTheme(theme === "dark" ? "light" : "dark");
  }
  const [personSearch, setPersonSearch] = useState("");
  const [showAllPeople, setShowAllPeople] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (searchOpen) searchRef.current?.focus();
  }, [searchOpen]);
  const [highlightId, setHighlightId] = useState<string>();
  const [channelFilter, setChannelFilter] = useState<string>(ALL_CHANNELS);
  const [folders, setFolders] = useState<{ id: string; name: string; members: string[] }[]>(() =>
    preview
      ? [
          {
            id: "preview-project",
            name: "팝업 프로젝트",
            members: ["contact:preview-person", "room:ch-popup", "contact:i-a-slack"],
          },
        ]
      : [],
  );
  const [folderId, setFolderId] = useState<string>();
  const [folderEditor, setFolderEditor] = useState(false);
  const [folderName, setFolderName] = useState("");
  const folder = folders.find((entry) => entry.id === folderId);
  const itemKey = (item: ConversationLocation) => `${item.kind}:${item.id}`;
  // 반응형 약속: 768px 이하에서는 목록과 대화를 한 화면씩 보여 준다. 더 넓으면 나란히 둔다.
  const [isListShown, setIsListShown] = useState(true);
  const scrollRef = useRef<HTMLDivElement>(null);
  const [awayFromLatest, setAwayFromLatest] = useState(false);
  const visibleItems = items.filter(
    (item) =>
      (channelFilter === ALL_CHANNELS || item.channels.includes(channelFilter as SourceChannel)) &&
      (!folder || folder.members.includes(itemKey(item))),
  );

  const upcomingChannel = upcomingChannels.find(
    (channel) => channel === channelFilter && !storeChannels.includes(channel),
  );
  const slackNotConnected =
    !preview &&
    channelFilter === "slack" &&
    slackState.status === "off" &&
    !storeChannels.includes("slack");
  const gmailNotConnected =
    !preview &&
    !initialLoadError &&
    channelFilter === "gmail" &&
    !gmail.state &&
    !storeChannels.includes("gmail");
  const instagramNotConnected =
    !preview &&
    channelFilter === "instagram" &&
    instagramState.status === "off" &&
    !storeChannels.includes("instagram");
  const kakaoNotLoaded = !preview && channelFilter === "kakao" && !storeChannels.includes("kakao");
  const parsed = parseSearchQuery(query);
  // 본문 앞부분만 가진 Gmail 메일은 서버가 전체 본문에서 찾은 결과를 더한다.
  const serverMatches = useServerSearchIds(parsed.ok ? parsed.query : undefined);
  const results = parsed.ok ? searchMessages(store, contacts, parsed.query, serverMatches) : [];
  const current = allItems.find((item) => item.kind === selected?.kind && item.id === selected.id);
  const assignedTo = roomAssignments.find((item) => item.roomId === selected?.id)?.contactId;
  // 방을 넣을 수 있는 상대. 저장되지 않은 슬랙 상대는 서버에 저장할 수 없어 제외한다.
  const roomTargets = items.filter(
    (item) => item.kind === "contact" && (!persistContactChanges || UUID_PATTERN.test(item.id)),
  );
  const contactRooms =
    selected?.kind === "contact" ? roomsOfContact(allItems, roomAssignments, selected.id) : [];
  const selectedConversation = store.conversations.find((item) => item.id === selected?.id);
  async function putRoomIn(contactId: string) {
    if (selected?.kind !== "room" || !current) return;
    const kind = selectedConversation?.kind === "channel" ? "channel" : "group";
    if (await assignRoomTo({ id: selected.id, title: current.title, kind }, contactId)) {
      setSelected({ kind: "contact", id: contactId });
    }
  }
  async function takeRoomOut(roomId: string, contactId: string) {
    if (await removeRoomFrom(roomId, contactId)) setSelected({ kind: "room", id: roomId });
  }
  const isSlackOnlyContact = (contactId: string) =>
    contacts.find((contact) => contact.id === contactId)?.identityIds.every(isUnstoredIdentity) ??
    false;
  const messages: ChatMessageData[] =
    selected?.kind === "contact"
      ? contactMessages(store, contacts, selected.id)
      : selected
        ? roomMessages(store, selected.id)
        : [];
  const participants = selected?.kind === "room" ? roomParticipants(store, selected.id) : undefined;
  const identityById = new Map(store.identities.map((identity) => [identity.id, identity]));
  const messageById = new Map(store.messages.map((message) => [message.id, message]));
  // 슬랙 본문의 `<@U1>` 멘션을 이름으로 보이게 한다(TC-S84).
  const slackNameFor = (messageId: string) => {
    const message = messageById.get(messageId);
    return message ? slackNameOf(store, message) : undefined;
  };
  // 열려 있는 대화에서 본문이 잘린 메일은 전체 본문을 받아 채운다.
  useFullBodies(
    messages
      .filter((chat) => messageById.get(chat.id)?.bodyTruncated === true)
      .map((chat) => chat.id),
    (bodies) => {
      setData((current) => ({ ...current, store: withFullBodies(current.store, bodies) }));
    },
  );
  const avatarOfMessage = (chat: ChatMessageData) => {
    const senderId = messageById.get(chat.id)?.participants.find((p) => p.role === "sender");
    return senderId && identityById.get(senderId.identityId)?.avatarUrl;
  };
  const avatarOfItem = (item: { kind: string; id: string }) => {
    if (item.kind === "contact") {
      return contacts
        .find((contact) => contact.id === item.id)
        ?.identityIds.map((identityId) => identityById.get(identityId)?.avatarUrl);
    }
    // 대화방 이미지를 제공하지 않는 경우 최근 상대 발신자의 사진을 사용한다.
    return roomMessages(store, item.id)
      .filter((message) => !message.isMine)
      .map(avatarOfMessage);
  };
  // Gmail 메일은 스레드 카드로 묶고, 슬랙 등은 말풍선으로 보여 준다.
  const timelineSource = groupMailThreads(
    messages,
    (message) => messageById.get(message.id)?.conversationId,
  );
  // 채팅은 아래가 최신이다. 대화를 열면 맨 아래로 가고, 검색 결과로 열 때는 그 메시지로 간다.
  useEffect(() => {
    const scroller = scrollRef.current;
    if (scroller && highlightId === undefined) scroller.scrollTop = scroller.scrollHeight;
  }, [selected?.kind, selected?.id, messages.length, highlightId, isListShown]);
  const mergeOptions = items
    .filter(
      (item) =>
        item.kind === "contact" &&
        item.id !== selected?.id &&
        (!persistContactChanges ||
          (selected?.kind === "contact" &&
            (UUID_PATTERN.test(selected.id)
              ? UUID_PATTERN.test(item.id) || isSlackOnlyContact(item.id)
              : UUID_PATTERN.test(item.id) || isSlackOnlyContact(item.id)))),
    )
    .map((item) => ({ value: item.id, label: item.title }));
  const recentContacts = recentPeople(
    items,
    mergeOptions.map((item) => item.value),
    personSearch,
  );
  const selectedIdentities =
    selected?.kind === "contact" ? contactIdentities(store, contacts, selected.id) : [];
  // 신원 하나로 된 상대는 나눌 수 없고, 임시 묶음의 원래 신원은 유지한다.
  const splitOptions =
    selectedIdentities.length > 1
      ? selectedIdentities
          .filter((identity) => `contact:${identity.identityId}` !== selected?.id)
          .filter(
            (identity) =>
              !persistContactChanges ||
              UUID_PATTERN.test(identity.identityId) ||
              isUnstoredIdentity(identity.identityId),
          )
          .map((identity) => ({ value: identity.identityId, label: identity.label }))
      : [];

  const suggestions =
    selected?.kind === "contact"
      ? suggestPeople(
          contacts,
          data.store.identities,
          selected.id,
          mergeOptions.map((item) => item.value),
        ).filter(
          (item) =>
            !persistContactChanges ||
            !UUID_PATTERN.test(selected.id) ||
            !UUID_PATTERN.test(item.id),
        )
      : [];

  function open(location: ConversationLocation, messageId?: string) {
    setPersonSearch("");
    setShowAllPeople(false);
    setMergeChoice(undefined);
    setInfoOpen(false);
    setSelected(location);
    setHighlightId(messageId);
    setIsListShown(false);
    if (messageId) {
      requestAnimationFrame(() => {
        document
          .getElementById(`message-${messageId}`)
          ?.scrollIntoView({ behavior: "smooth", block: "center" });
      });
    }
  }

  function toggleBulk(hide: boolean) {
    setHideBulk(hide);
    setHighlightId(undefined);
    if (!hide) return;
    // 숨기면 지금 대화가 사라질 수 있어, 남은 대화가 없으면 첫 대화를 연다.
    const remaining = listConversations(withoutBulk(data.store), contacts);
    if (remaining.some((item) => item.kind === selected?.kind && item.id === selected.id)) return;
    const first = remaining.at(0);
    setSelected(first && { kind: first.kind, id: first.id });
  }

  function selectChannel(channel: string) {
    setMergeChoice(undefined);
    setFolderId(undefined);
    setChannelFilter(channel);
    setQuery("");
    setIsListShown(true);
    const matches = items.filter(
      (item) => channel === ALL_CHANNELS || item.channels.includes(channel as SourceChannel),
    );
    const next =
      matches.find((item) => item.kind === selected?.kind && item.id === selected.id) ??
      matches.at(0);
    setSelected(next ? { kind: next.kind, id: next.id } : undefined);
    setHighlightId(undefined);
  }

  // 목록에서 위아래 대화로 이동한다. 지금 대화가 목록에 없으면 첫 대화를 연다.
  function moveSelection(step: number) {
    const index = visibleItems.findIndex(
      (item) => item.kind === selected?.kind && item.id === selected.id,
    );
    const next = visibleItems.at(index === -1 ? 0 : Math.max(0, index + step));
    if (next) open({ kind: next.kind, id: next.id });
  }

  useHotkeys([
    {
      keys: "mod+k",
      allowInInputs: true,
      onPress: () => {
        setSearchOpen(true);
        requestAnimationFrame(() => searchRef.current?.focus());
      },
    },
    {
      keys: "alt+ArrowUp",
      onPress: () => {
        moveSelection(-1);
      },
    },
    {
      keys: "alt+ArrowDown",
      onPress: () => {
        moveSelection(1);
      },
    },
  ]);

  async function merge(sourceId: string | null) {
    if (!sourceId || selected?.kind !== "contact" || contactChangePending) return false;
    setContactChangeError(undefined);
    setTransientLinkNotice(undefined);
    const transientLink = !UUID_PATTERN.test(selected.id) || !UUID_PATTERN.test(sourceId);
    if (!persistContactChanges || transientLink) {
      const targetId =
        UUID_PATTERN.test(sourceId) && !UUID_PATTERN.test(selected.id) ? sourceId : selected.id;
      const otherId = targetId === selected.id ? sourceId : selected.id;
      const contacts = mergeContacts(data.contacts, targetId, otherId);
      if (targetId !== selected.id) setSelected({ kind: "contact", id: targetId });
      setData((current) => ({ ...current, contacts }));
      if (persistContactChanges && transientLink) {
        const hasSlack = contacts
          .find((contact) => contact.id === targetId)
          ?.identityIds.some((id) => id.startsWith("slack:"));
        setTransientLinkNotice(
          hasSlack &&
            saveLinks(
              contacts,
              contacts.find((contact) => contact.id === targetId)?.identityIds ?? [],
            )
            ? "Slack 연결은 이 브라우저에서 유지됩니다."
            : "상대 연결은 화면을 닫으면 사라집니다.",
        );
      }
      return true;
    }

    setContactChangePending(true);
    try {
      const response = await fetch(`/api/contacts/${selected.id}/merge`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ contactId: sourceId }),
      });
      const result = (await response.json()) as
        { contact: ContactResponse } | { error?: { message?: string } };
      if (!response.ok || !("contact" in result)) {
        setContactChangeError(
          ("error" in result ? result.error?.message : undefined) ?? "사람을 합치지 못했습니다.",
        );
        return false;
      }
      setData((current) => ({
        ...current,
        contacts: [
          ...current.contacts.filter(
            (contact) => contact.id !== selected.id && contact.id !== sourceId,
          ),
          preserveSlackLinks(toContact(result.contact), current.contacts, selected.id, sourceId),
        ],
      }));
      return true;
    } catch {
      setContactChangeError("사람을 합치지 못했습니다. 다시 시도해 주세요.");
      return false;
    } finally {
      setContactChangePending(false);
    }
  }

  async function split(identityId: string | null) {
    if (!identityId || selected?.kind !== "contact" || contactChangePending) return;
    setContactChangeError(undefined);
    setTransientLinkNotice(undefined);
    const transientLink = !UUID_PATTERN.test(selected.id) || !UUID_PATTERN.test(identityId);
    if (!persistContactChanges || transientLink) {
      const contacts = splitContact(data.store, data.contacts, selected.id, identityId);
      setData((current) => ({ ...current, contacts }));
      if (persistContactChanges && transientLink) {
        const saved = saveLinks(
          contacts,
          data.contacts.find((contact) => contact.id === selected.id)?.identityIds ?? [],
        );
        setTransientLinkNotice(
          saved
            ? "상대 연결을 분리했습니다."
            : "분리 상태를 저장하지 못했습니다. 새로고침하면 이전 연결이 복원될 수 있습니다.",
        );
      }
      return;
    }

    setContactChangePending(true);
    try {
      const response = await fetch(`/api/contacts/${selected.id}/split`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identityId }),
      });
      const result = (await response.json()) as
        | { contact: ContactResponse; splitContact: ContactResponse }
        | { error?: { message?: string } };
      if (!response.ok || !("contact" in result) || !("splitContact" in result)) {
        setContactChangeError(
          ("error" in result ? result.error?.message : undefined) ?? "사람을 나누지 못했습니다.",
        );
        return;
      }
      const remaining = toContact(result.contact);
      const splitOff = toContact(result.splitContact);
      setData((current) => ({
        ...current,
        contacts: [
          ...current.contacts.filter((contact) => contact.id !== selected.id),
          preserveSlackLinks(remaining, current.contacts, selected.id),
          splitOff,
        ],
      }));
    } catch {
      setContactChangeError("사람을 나누지 못했습니다. 다시 시도해 주세요.");
    } finally {
      setContactChangePending(false);
    }
  }

  return (
    <main className={`hub-shell ${theme === "light" ? "theme-light" : ""}`}>
      <aside className="hub-nav" aria-label="주 메뉴">
        <div className="hub-brand" title="단지">
          <Image src={danjiMark} alt="단지" width={44} height={44} />
        </div>
        <button
          className={`nav-item ${channelFilter === ALL_CHANNELS ? "channel-selected" : ""}`}
          title={`전체 채널 (${String(items.length)})`}
          aria-label="전체 채널"
          aria-pressed={channelFilter === ALL_CHANNELS}
          onClick={() => {
            selectChannel(ALL_CHANNELS);
          }}
        >
          <span className="all-channel">
            <svg
              viewBox="0 0 24 24"
              width="24"
              height="24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M4 12 6.5 5h11L20 12v6a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-6Z" />
              <path d="M4 12h5l1.5 2h3L15 12h5" />
            </svg>
          </span>
        </button>
        <div className="rail-divider" aria-hidden="true" />
        {DISPLAY_CHANNELS.map((channel) => {
          const upcoming = upcomingChannels.includes(channel) && !storeChannels.includes(channel);
          return (
            <button
              key={channel}
              className={`nav-item ${channelFilter === channel ? "channel-selected" : ""}`}
              title={`${CHANNEL_LABELS[channel]}${upcoming ? " (준비 중)" : ""}`}
              aria-label={`${CHANNEL_LABELS[channel]}${upcoming ? " 준비 중" : ""}`}
              aria-pressed={channelFilter === channel}
              onClick={() => {
                selectChannel(channel);
              }}
            >
              <ChannelLogo
                channel={channel}
                size={40}
                className={`rail-logo ${upcoming ? "upcoming" : ""}`}
              />
            </button>
          );
        })}
        <div className="nav-bottom">
          <Link
            href={preview ? "/preview/channels" : "/connections"}
            className="connect-link"
            title="채널 연결 관리"
            aria-label="채널 연결 관리"
          >
            ＋
          </Link>
        </div>
      </aside>
      <section className={`hub-list ${!isListShown ? "mobile-hidden" : ""}`} aria-label="대화 목록">
        <div className="list-head">
          <button
            type="button"
            className="theme-toggle"
            aria-label={theme === "dark" ? "화이트 모드로 전환" : "다크 모드로 전환"}
            onClick={changeTheme}
          >
            {theme === "dark" ? "☀" : "☾"}
          </button>
          {folder && (
            <button
              type="button"
              className="folder-back"
              aria-label="전체 대화로 돌아가기"
              onClick={() => {
                setFolderId(undefined);
                setFolderEditor(false);
              }}
            >
              ‹
            </button>
          )}
          <h1>
            {folder
              ? folder.name
              : channelFilter === ALL_CHANNELS
                ? "받은편지함"
                : CHANNEL_LABELS[channelFilter as SourceChannel]}
          </h1>
          <div className="list-tools">
            <button
              type="button"
              className="icon-button"
              aria-label={folder ? "폴더 편집" : "폴더 만들기"}
              onClick={() => {
                setFolderEditor((value) => !value);
              }}
            >
              <svg
                width="22"
                height="22"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M3 6a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
                <path d="M12 10v6m-3-3h6" />
              </svg>
            </button>
            <button
              className="icon-button"
              type="button"
              aria-label="대화 검색"
              onClick={() => {
                setSearchOpen(true);
              }}
            >
              <svg
                width="22"
                height="22"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                aria-hidden="true"
              >
                <circle cx="11" cy="11" r="7" />
                <path d="m16 16 5 5" />
              </svg>
            </button>
            <Link
              className="list-add"
              href={preview ? "/preview/channels" : "/connections"}
              aria-label="채널 연결"
            >
              ＋
            </Link>
          </div>
        </div>
        {folderEditor && (
          <section className="project-editor" aria-label="대화 폴더 관리">
            <div className="project-editor-head">
              <strong>대화 폴더</strong>
              <button
                type="button"
                onClick={() => {
                  setFolderEditor(false);
                }}
                aria-label="폴더 관리 닫기"
              >
                ×
              </button>
            </div>
            <form
              onSubmit={(event) => {
                event.preventDefault();
                const name = folderName.trim();
                if (!name) return;
                const id = crypto.randomUUID();
                setFolders((current) => [...current, { id, name, members: [] }]);
                setFolderId(id);
                setChannelFilter(ALL_CHANNELS);
                setSelected(undefined);
                setFolderName("");
              }}
            >
              <input
                value={folderName}
                onChange={(event) => {
                  setFolderName(event.target.value);
                }}
                maxLength={40}
                placeholder="폴더 이름"
                aria-label="폴더 이름"
              />
              <button type="submit" disabled={!folderName.trim()}>
                만들기
              </button>
            </form>
            {folder && (
              <>
                <div className="project-editor-title">
                  <strong>{folder.name}</strong>
                  <button
                    type="button"
                    onClick={() => {
                      setFolders((current) => current.filter((entry) => entry.id !== folder.id));
                      setFolderId(undefined);
                    }}
                  >
                    폴더 삭제
                  </button>
                </div>
                <p>이 폴더에 함께 볼 대화를 선택하세요.</p>
                <div className="project-members">
                  {items.map((item) => (
                    <label key={itemKey(item)}>
                      <input
                        type="checkbox"
                        checked={folder.members.includes(itemKey(item))}
                        onChange={(event) => {
                          const key = itemKey(item);
                          const checked = event.target.checked;
                          setFolders((current) =>
                            current.map((entry) =>
                              entry.id === folder.id
                                ? {
                                    ...entry,
                                    members: checked
                                      ? [...entry.members, key]
                                      : entry.members.filter((member) => member !== key),
                                  }
                                : entry,
                            ),
                          );
                        }}
                      />
                      <span>{item.title}</span>
                      <small>
                        {item.channels.map((channel) => CHANNEL_LABELS[channel]).join(" · ")}
                      </small>
                    </label>
                  ))}
                </div>
              </>
            )}
            <p className="project-notice">폴더는 현재 열린 화면에서만 유지됩니다.</p>
          </section>
        )}
        {searchOpen && (
          <div className="search-panel" role="search">
            <label className="hub-search">
              <span aria-hidden="true">⌕</span>
              <input
                ref={searchRef}
                type="search"
                aria-label="대화 검색"
                onKeyDown={(event) => {
                  if (event.key === "Escape") {
                    setSearchOpen(false);
                    setQuery("");
                  }
                }}
                placeholder="이름, 메시지 검색"
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                }}
              />
              <kbd>⌘ K</kbd>
            </label>
            <button
              type="button"
              className="search-close"
              onClick={() => {
                setSearchOpen(false);
                setQuery("");
              }}
              aria-label="검색 닫기"
            >
              취소
            </button>
          </div>
        )}
        <div className="mobile-channels" aria-label="채널 필터" hidden={parsed.ok}>
          <button
            className={channelFilter === ALL_CHANNELS ? "active" : ""}
            aria-pressed={channelFilter === ALL_CHANNELS}
            onClick={() => {
              selectChannel(ALL_CHANNELS);
            }}
          >
            전체 채널
          </button>
          {DISPLAY_CHANNELS.map((channel) => (
            <button
              key={channel}
              className={channelFilter === channel ? "active" : ""}
              aria-pressed={channelFilter === channel}
              onClick={() => {
                selectChannel(channel);
              }}
            >
              <ChannelLogo channel={channel} size={19} className="filter-channel-logo" />
              {CHANNEL_LABELS[channel]}
              {upcomingChannels.includes(channel) && !storeChannels.includes(channel) && (
                <span className="mobile-upcoming"> 준비 중</span>
              )}
            </button>
          ))}
        </div>
        {preview && <div className="mobile-sample-note">샘플 데이터 미리보기</div>}
        <div className="list-meta">
          <span>
            {parsed.ok
              ? "전체 채널 검색 결과"
              : channelFilter === ALL_CHANNELS
                ? "전체 대화"
                : CHANNEL_LABELS[channelFilter as SourceChannel]}
          </span>
          <span>{parsed.ok ? results.length : visibleItems.length}</span>
        </div>
        {bulkCount > 0 && (
          <label className="bulk-toggle">
            <input
              type="checkbox"
              checked={hideBulk}
              onChange={(event) => {
                toggleBulk(event.target.checked);
              }}
            />
            광고·알림 메일 숨기기
            <span>{bulkCount}</span>
          </label>
        )}
        {(gmailStatus !== undefined ||
          gmail.retryError !== undefined ||
          slackStatus !== undefined ||
          instagramStatus !== undefined ||
          kakaoStatus !== undefined ||
          kakaoStored) && (
          <div className="sync-status-list" aria-label="채널 가져오기 상태">
            {gmailStatus && (
              <p className="sync-status" role="status">
                <ChannelLogo channel="gmail" size={20} className="sync-channel-logo" />
                <span>
                  {gmailStatus.text}
                  {gmailStatus.action === "reconnect" && (
                    <Link className="sync-action" href="/connections">
                      계정 연동으로 이동
                    </Link>
                  )}
                  {gmailStatus.action === "retry" && (
                    <button
                      className="sync-action"
                      type="button"
                      disabled={gmail.retryPending}
                      onClick={() => {
                        void gmail.retry();
                      }}
                    >
                      {gmail.retryPending ? "요청 중…" : "다시 시도"}
                    </button>
                  )}
                  {gmailStatus.action === "reload" && (
                    <button
                      className="sync-action"
                      type="button"
                      onClick={() => {
                        window.location.reload();
                      }}
                    >
                      목록 새로고침
                    </button>
                  )}
                </span>
              </p>
            )}
            {gmail.retryError && (
              <p className="sync-status" role="alert">
                <ChannelLogo channel="gmail" size={20} className="sync-channel-logo" />
                {gmail.retryError}
              </p>
            )}
            {slackStatus && (
              <p className="sync-status" role="status">
                <ChannelLogo channel="slack" size={20} className="sync-channel-logo" />
                <span>
                  {slackStatus}
                  {slackState.status === "done" && (
                    <button
                      className="sync-action"
                      type="button"
                      disabled={slackRefreshing}
                      onClick={() => {
                        refreshSlack(recentSlackTargets(data.store));
                      }}
                    >
                      {slackRefreshing ? "새로고침 중" : "새로고침"}
                    </button>
                  )}
                  {slackState.status === "failed" &&
                    (slackState.reason === "reconnect" ? (
                      <Link className="sync-action" href="/connections">
                        계정 연동으로 이동
                      </Link>
                    ) : (
                      <button className="sync-action" type="button" onClick={retrySlack}>
                        다시 시도
                      </button>
                    ))}
                </span>
              </p>
            )}
            {instagramStatus && (
              <p className="sync-status" role="status">
                <ChannelLogo channel="instagram" size={20} className="sync-channel-logo" />
                <span>
                  {instagramStatus}
                  {instagramState.status === "failed" &&
                    (instagramState.reason === "reconnect" ? (
                      <Link className="sync-action" href="/connections">
                        계정 연동으로 이동
                      </Link>
                    ) : (
                      <button className="sync-action" type="button" onClick={retryInstagram}>
                        다시 시도
                      </button>
                    ))}
                  {instagramState.status === "done" && instagramState.truncated && (
                    <button className="sync-action" type="button" onClick={retryInstagram}>
                      다시 시도
                    </button>
                  )}
                </span>
              </p>
            )}
            {(kakaoStatus !== undefined || kakaoStored) && (
              <p className="sync-status" role={kakaoState.status === "failed" ? "alert" : "status"}>
                <ChannelLogo channel="kakao" size={20} className="sync-channel-logo" />
                <span>
                  {kakaoStatus ?? "이 브라우저에 저장된 KakaoTalk 대화를 불러왔습니다."}
                  {(kakaoState.status === "failed" ||
                    kakaoState.status === "done" ||
                    kakaoState.status === "idle") && (
                    <button className="sync-action" type="button" onClick={readKakao}>
                      {kakaoState.status === "failed" ? "다시 시도" : "다시 읽기"}
                    </button>
                  )}
                  {kakaoStored && (
                    <button
                      className="sync-action"
                      type="button"
                      onClick={() => {
                        void clearKakaoStore().then(() => {
                          window.location.reload();
                        });
                      }}
                    >
                      저장된 카카오톡 대화 지우기
                    </button>
                  )}
                </span>
              </p>
            )}
          </div>
        )}
        <div className="conversation-list">
          {!folder &&
            !parsed.ok &&
            channelFilter === ALL_CHANNELS &&
            folders.map((entry) => (
              <button
                type="button"
                className="folder-row"
                key={entry.id}
                onClick={() => {
                  setFolderId(entry.id);
                  setFolderEditor(false);
                  setQuery("");
                  const first = items.find((item) => entry.members.includes(itemKey(item)));
                  setSelected(first ? { kind: first.kind, id: first.id } : undefined);
                }}
              >
                <span className="folder-icon" aria-hidden="true">
                  <svg
                    width="25"
                    height="25"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.7"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M3 6a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
                  </svg>
                </span>
                <span className="folder-copy">
                  <strong>{entry.name}</strong>
                  <span>
                    대화 {items.filter((item) => entry.members.includes(itemKey(item))).length}개
                  </span>
                </span>
                <span className="folder-chevron" aria-hidden="true">
                  ›
                </span>
              </button>
            ))}
          {parsed.ok ? (
            results.length ? (
              results.map((result) => (
                <button
                  className="result-row"
                  key={result.messageId}
                  onClick={() => {
                    const location = result.locations.at(0);
                    if (location) open(location, result.messageId);
                  }}
                >
                  <strong>{result.subject ?? result.bodyText ?? "(본문 없음)"}</strong>
                  <span>
                    {CHANNEL_LABELS[result.channel]} · {fullTimeLabel(result.sentAt)}
                  </span>
                </button>
              ))
            ) : (
              <p className="empty-list">검색 결과가 없습니다.</p>
            )
          ) : upcomingChannel ? (
            <div className="channel-placeholder" role="status">
              <ChannelLogo
                channel={upcomingChannel}
                size={46}
                className="channel-placeholder-icon"
              />
              <strong>{CHANNEL_LABELS[upcomingChannel]} 연결 준비 중</strong>
              <p>연결 기능을 준비하고 있어요. 준비가 끝나면 이곳에서 대화를 볼 수 있어요.</p>
              <Link href={preview ? "/preview/channels" : "/connections"}>채널 연결 관리</Link>
            </div>
          ) : gmailNotConnected ? (
            <div className="channel-placeholder" role="status">
              <ChannelLogo channel="gmail" size={46} className="channel-placeholder-icon" />
              <strong>Gmail 연결이 필요해요</strong>
              <p>Gmail을 연결하면 받은 메일과 보낸 메일을 이곳에서 볼 수 있어요.</p>
              <Link href="/connections">Gmail 연결 관리</Link>
            </div>
          ) : slackNotConnected ? (
            <div className="channel-placeholder" role="status">
              <ChannelLogo channel="slack" size={46} className="channel-placeholder-icon" />
              <strong>Slack 연결이 필요해요</strong>
              <p>Slack을 연결하면 최근 60일 대화를 이곳에서 확인할 수 있어요.</p>
              <Link href="/connections">Slack 연결 관리</Link>
            </div>
          ) : instagramNotConnected ? (
            <div className="channel-placeholder" role="status">
              <ChannelLogo channel="instagram" size={46} className="channel-placeholder-icon" />
              <strong>Instagram 연결이 필요해요</strong>
              <p>프로페셔널 계정을 연결하면 1:1 DM의 대화별 최신 20개를 이곳에서 볼 수 있어요.</p>
              <Link href="/connections">Instagram 연결 관리</Link>
            </div>
          ) : kakaoNotLoaded ? (
            <div className="channel-placeholder" role="status">
              <ChannelLogo channel="kakao" size={46} className="channel-placeholder-icon" />
              <strong>KakaoTalk 대화를 읽어 올 수 있어요</strong>
              <p>
                Mac에서 KakaoTalk의 대화방을 열고 읽기를 누르면 화면에 보이는 메시지를 가져와요.
                서버로 보내지 않아요.
              </p>
              <button
                className="sync-action"
                type="button"
                disabled={kakaoState.status === "loading"}
                onClick={readKakao}
              >
                KakaoTalk 읽기
              </button>
              <p>확장 프로그램 없이 KakaoTalk의 “대화 내보내기” 파일로도 가져올 수 있어요.</p>
              <KakaoExportImport onImport={importKakaoExport} />
            </div>
          ) : visibleItems.length ? (
            visibleItems.map((item, index) => (
              <button
                className={`conversation-row ${item.kind === selected?.kind && item.id === selected.id ? "current" : ""}`}
                key={item.id}
                onClick={() => {
                  open({ kind: item.kind, id: item.id });
                }}
              >
                <span className="avatar-wrap">
                  <Avatar
                    className={`person-avatar avatar-${String(index % 4)}`}
                    name={item.title}
                    url={avatarOfItem(item)}
                  />
                  <span className="avatar-channel-badges" aria-hidden="true">
                    {item.channels.map((channel) => (
                      <ChannelLogo
                        key={channel}
                        channel={channel}
                        size={22}
                        className="avatar-channel-badge"
                      />
                    ))}
                  </span>
                </span>
                <span className="row-content">
                  <span className="row-top">
                    <strong>{item.title}</strong>
                    {item.kind === "contact" && item.channels.length > 1 && (
                      <span
                        className="linked-indicator"
                        aria-label={`${item.channels.map((channel) => CHANNEL_LABELS[channel]).join(", ")} 대화가 함께 표시됨`}
                      >
                        {item.channels.length}개 채널
                      </span>
                    )}
                    <time>{listTimeLabel(item.lastMessageAt, now)}</time>
                  </span>
                  <span className="row-preview">{tidyPreview(item.preview)}</span>
                </span>
              </button>
            ))
          ) : (
            <p className="empty-list">
              {folder ? "폴더 관리에서 대화를 추가해 주세요." : "해당하는 대화가 없습니다."}
            </p>
          )}
        </div>
      </section>
      {!parsed.ok && upcomingChannel ? (
        <section
          className="hub-conversation upcoming-conversation"
          aria-label={`${CHANNEL_LABELS[upcomingChannel]} 안내`}
        >
          <div className="channel-placeholder channel-placeholder-large">
            <ChannelLogo channel={upcomingChannel} size={46} className="channel-placeholder-icon" />
            <strong>{CHANNEL_LABELS[upcomingChannel]} 대화를 한곳에서</strong>
            <p>연결 기능을 준비하고 있어요.</p>
          </div>
        </section>
      ) : (
        <section
          className={`hub-conversation ${isListShown ? "mobile-hidden" : ""} ${infoOpen ? "person-panel-open" : ""}`}
          aria-label="대화 내용"
        >
          <header className="conversation-head">
            <button
              className="back-button"
              onClick={() => {
                setIsListShown(true);
              }}
              aria-label="대화 목록으로"
            >
              ‹
            </button>
            <button
              className="conversation-card"
              type="button"
              disabled={!current}
              aria-expanded={infoOpen}
              aria-controls="conversation-info"
              onClick={() => {
                setInfoOpen((value) => !value);
              }}
            >
              <Avatar
                className="person-avatar header-avatar"
                name={current?.title ?? "·"}
                url={current && avatarOfItem(current)}
              />
              <div className="conversation-title">
                <h2>
                  {current?.title ?? "대화를 선택해 주세요"} <span aria-hidden="true">›</span>
                </h2>
                <p>
                  {current
                    ? `${current.channels.map((channel) => CHANNEL_LABELS[channel]).join(" · ")} · ${selected?.kind === "contact" ? "사람 관리" : "대화 정보"}`
                    : ""}
                </p>
              </div>
            </button>
            <div className="conversation-actions">
              {selected?.kind === "room" && !assignedTo && roomTargets.length > 0 && (
                <select
                  aria-label="대화방을 상대 안에 넣기"
                  value=""
                  disabled={roomPending}
                  onChange={(event) => {
                    if (event.target.value) void putRoomIn(event.target.value);
                  }}
                >
                  <option value="">상대 안에 넣기</option>
                  {roomTargets.map((target) => (
                    <option key={target.id} value={target.id}>
                      {target.title}
                    </option>
                  ))}
                </select>
              )}
              {selected?.kind === "room" && assignedTo && (
                <button
                  className="sync-action"
                  type="button"
                  disabled={roomPending}
                  onClick={() => {
                    void takeRoomOut(selected.id, assignedTo);
                  }}
                >
                  상대 목록으로 빼기
                </button>
              )}
            </div>
          </header>
          {infoOpen && current && (
            <aside className="conversation-info" id="conversation-info" aria-label="대화 정보">
              <div className="info-heading">
                <strong>{selected?.kind === "contact" ? "사람 관리" : "대화 정보"}</strong>
                <button
                  type="button"
                  aria-label="대화 정보 닫기"
                  onClick={() => {
                    setInfoOpen(false);
                  }}
                >
                  ×
                </button>
              </div>
              <Avatar
                className="person-avatar info-avatar"
                name={current.title}
                url={avatarOfItem(current)}
              />
              <h2>{current.title}</h2>
              <p className="info-caption">
                {current.channels.map((channel) => CHANNEL_LABELS[channel]).join(" · ")}
              </p>
              <h3>연결된 계정</h3>
              {current.channels.map((channel) => (
                <div className="info-channel" key={channel}>
                  <ChannelLogo channel={channel} size={28} /> <span>{CHANNEL_LABELS[channel]}</span>
                </div>
              ))}
              {selected?.kind === "contact" && (
                <>
                  {selectedIdentities.map((identity) => (
                    <div className="person-identity" key={identity.identityId}>
                      <span>{identity.label}</span>
                      {splitOptions.some((option) => option.value === identity.identityId) && (
                        <button
                          type="button"
                          disabled={contactChangePending}
                          onClick={() => void split(identity.identityId)}
                        >
                          연결 해제
                        </button>
                      )}
                    </div>
                  ))}
                  <MergeCandidates
                    key={selected.id}
                    contactId={selected.id}
                    serverEnabled={persistContactChanges && UUID_PATTERN.test(selected.id)}
                    localCandidates={suggestions}
                    disabled={contactChangePending}
                    onMerge={merge}
                  />
                  <h3>사람 추가</h3>
                  <input
                    className="person-search"
                    placeholder="이름으로 검색"
                    aria-label="연결할 사람 검색"
                    value={personSearch}
                    onChange={(event) => {
                      setPersonSearch(event.target.value);
                      setShowAllPeople(false);
                    }}
                  />
                  <div className="person-recent-heading">
                    <strong>{personSearch.trim() ? "검색 결과" : "최근 대화 상대"}</strong>
                    {!showAllPeople && recentContacts.length > 5 && (
                      <button
                        type="button"
                        onClick={() => {
                          setShowAllPeople(true);
                        }}
                      >
                        더 보기
                      </button>
                    )}
                  </div>
                  <div className="person-search-results">
                    {recentContacts.slice(0, showAllPeople ? undefined : 5).map((option) => (
                      <button
                        type="button"
                        key={option.id}
                        disabled={contactChangePending}
                        onClick={() => {
                          setMergeChoice({ id: option.id, label: option.title });
                        }}
                        aria-label={`${option.title} 연결`}
                      >
                        <Avatar
                          className="person-avatar person-recent-avatar"
                          name={option.title}
                          url={avatarOfItem(option)}
                        />
                        <span className="person-recent-info">
                          <strong>{option.title}</strong>
                          <span>
                            {option.channels.map((channel) => (
                              <span className="person-recent-channel" key={channel}>
                                <ChannelLogo channel={channel} size={14} />{" "}
                                {CHANNEL_LABELS[channel]}
                              </span>
                            ))}
                          </span>
                        </span>
                        <span className="person-recent-add" aria-hidden="true">
                          <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
                            <path d="M7 2v10M2 7h10" stroke="currentColor" strokeWidth="1.5" />
                          </svg>
                        </span>
                      </button>
                    ))}
                    {recentContacts.length === 0 && (
                      <p>
                        {personSearch.trim()
                          ? "검색 결과가 없습니다."
                          : "추가할 최근 대화 상대가 없습니다."}
                      </p>
                    )}
                  </div>
                </>
              )}
              {participants && selected && (
                <RoomParticipants
                  key={selected.id}
                  names={participants.names}
                  isComplete={participants.isComplete}
                />
              )}
              {contactRooms.length > 0 && selected?.kind === "contact" && (
                <>
                  <h3>대화방</h3>
                  {contactRooms.map((room) => (
                    <p className="info-identity" key={room.id}>
                      <button
                        type="button"
                        className="info-room-link"
                        onClick={() => {
                          setSelected({ kind: "room", id: room.id });
                          setInfoOpen(false);
                        }}
                      >
                        {room.title}
                      </button>{" "}
                      <button
                        type="button"
                        className="info-room-link"
                        disabled={roomPending}
                        onClick={() => {
                          void takeRoomOut(room.id, selected.id);
                        }}
                      >
                        빼기
                      </button>
                    </p>
                  ))}
                </>
              )}
              {roomError && <p role="alert">{roomError}</p>}
            </aside>
          )}
          {mergeChoice && (
            <div className="merge-confirm" role="group" aria-label="사람 합치기 확인">
              <p>
                <strong>{mergeChoice.label}</strong>님과 같은 사람인가요?
              </p>
              <span>
                {persistContactChanges &&
                (!UUID_PATTERN.test(selected?.id ?? "") || !UUID_PATTERN.test(mergeChoice.id))
                  ? "Slack 연결은 이 브라우저에서 유지됩니다. Instagram 연결은 화면에서만 유지됩니다."
                  : "두 사람의 대화가 한곳에 표시됩니다."}
              </span>
              <div>
                <button
                  type="button"
                  onClick={() => {
                    setMergeChoice(undefined);
                  }}
                >
                  취소
                </button>
                <button
                  type="button"
                  disabled={contactChangePending}
                  onClick={() => {
                    void merge(mergeChoice.id);
                    setMergeChoice(undefined);
                  }}
                >
                  합치기
                </button>
              </div>
            </div>
          )}
          {(initialLoadError ?? contactChangeError) && (
            <p className="contact-mutation-error" role="alert">
              {contactChangeError ?? initialLoadError}
            </p>
          )}
          {transientLinkNotice && (
            <p className="sync-status conversation-notice" role="status">
              {transientLinkNotice}
            </p>
          )}
          <div
            className="conversation-scroll"
            ref={scrollRef}
            onScroll={(event) => {
              const el = event.currentTarget;
              setAwayFromLatest(el.scrollHeight - el.scrollTop - el.clientHeight > 100);
            }}
          >
            {messages.length === 0 ? (
              <div className="empty-conversation">
                <strong>대화를 선택해 주세요</strong>
                <p>여러 채널의 메시지를 한곳에서 확인할 수 있어요.</p>
              </div>
            ) : (
              <div className="timeline">
                {toChatOrder(groupChatTimeline(timelineSource, now)).map((message) =>
                  message.type === "day" ? (
                    <div className="date-divider" key={message.key}>
                      <span>{message.label}</span>
                    </div>
                  ) : "thread" in message ? (
                    <MailThread
                      key={message.id}
                      subject={message.thread.subject}
                      mails={message.thread.mails}
                      highlightId={highlightId}
                      avatarOf={avatarOfMessage}
                    />
                  ) : (
                    <article
                      className={`timeline-message ${message.isMine ? "mine" : ""} ${message.showName ? "group-start" : ""} ${message.isThreadReply ? "thread-reply" : ""} ${message.id === highlightId ? "highlighted" : ""}`}
                      key={message.id}
                      id={`message-${message.id}`}
                    >
                      {!message.isMine && (
                        <Avatar
                          className={`msg-avatar ${message.showTime ? "" : "ghost"}`}
                          name={message.senderLabel}
                          url={avatarOfMessage(message)}
                        >
                          <ChannelLogo
                            channel={message.channel}
                            size={16}
                            className="avatar-badge"
                          />
                        </Avatar>
                      )}
                      <div className="msg-col">
                        <div className="message-card">
                          {(!message.isMine || message.isThreadReply) && (
                            <div className="message-meta">
                              {!message.isMine && message.showName && (
                                <strong>{message.senderLabel}</strong>
                              )}
                              {message.isThreadReply && (
                                <span className="thread-tag">↳ 스레드 답글</span>
                              )}
                            </div>
                          )}
                          {message.subject && (
                            <strong className="message-subject">{message.subject}</strong>
                          )}
                          <MessageBody
                            bodyText={message.bodyText}
                            subject={message.subject}
                            showLinks={message.channel === "gmail"}
                            slackPreviews={
                              message.channel === "slack" ? message.linkPreviews : undefined
                            }
                            isSlack={message.channel === "slack"}
                            slackNameOf={
                              message.channel === "slack" ? slackNameFor(message.id) : undefined
                            }
                          />
                          <AttachmentList
                            channel={message.channel}
                            messageId={message.id}
                            names={message.attachmentNames}
                          />
                          {message.ccNames.length > 0 && (
                            <details className="quoted">
                              <summary>참조된 사람 보기</summary>
                              <p>{message.ccNames.join(", ")}</p>
                            </details>
                          )}
                          {message.showTime && (
                            <time className="message-time">
                              {message.isMine ? `${CHANNEL_LABELS[message.channel]} · ` : ""}
                              {messageTimeLabel(message.sentAt)}
                            </time>
                          )}
                        </div>
                      </div>
                    </article>
                  ),
                )}
              </div>
            )}
          </div>
          {awayFromLatest && (
            <button
              className="jump-latest"
              type="button"
              aria-label="최신 메시지로 이동"
              onClick={() =>
                scrollRef.current?.scrollTo({
                  top: scrollRef.current.scrollHeight,
                  behavior: "smooth",
                })
              }
            >
              ⌄
            </button>
          )}
          <footer className="conversation-footer">
            <div className="composer-bar">대화는 각 채널에서 이어갈 수 있어요.</div>
          </footer>
        </section>
      )}
    </main>
  );
}
