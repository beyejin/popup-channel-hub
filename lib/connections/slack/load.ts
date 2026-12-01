// 슬랙 메시지를 조회할 때만 가져와 공통 형식으로 바꾼다. 서버에 저장하지 않는다.
// 슬랙 Web API 데이터의 보관 조건을 확인하는 동안 사용자가 화면을 열 때만 부르고,
// 결과는 응답으로만 넘긴다(ADR 0005).
import type { Conversation, Identity, ImportBatch, Message } from "../../messages";
import { SlackApiError, SlackRateLimitError, type SlackApi } from "./api";
import type { SlackConnection } from "./oauth";

/** 처음 보여 줄 기간(PRD 슬랙 연결) */
export const SLACK_LOOKBACK_DAYS = 60;
const PAGE_LIMIT = "200";
/** 신호를 받은 대화만 다시 조회할 때 되짚는 시간(초). 신호 보관 시간보다 길게 잡는다(ADR 0018) */
export const SLACK_REFRESH_WINDOW_SECONDS = 30 * 60;

// 화면에 보여 줄 메시지만 남긴다. 입장·퇴장·수정·삭제 알림 같은 시스템 메시지는 뺀다.
const SHOWN_SUBTYPES = new Set([undefined, "thread_broadcast", "file_share", "me_message"]);

type RoomKind = Conversation["kind"];

interface RoomInfo {
  channel: string;
  kind: RoomKind;
  title?: string;
  /** DM 상대 */
  peerUserId?: string;
}

/** 남은 일. 이어서 가져올 때 그대로 돌려받는다. 슬랙 커서와 대화방 ID만 담는다 */
type Task =
  | { type: "list"; types: string; cursor?: string }
  | { type: "info"; channel: string; threadTs?: string }
  | { type: "history"; room: RoomInfo; cursor?: string }
  | { type: "replies"; room: RoomInfo; threadTs: string; cursor?: string };

/** 신호를 받은 대화. 스레드 답글이면 원글의 시각이 있다 */
export interface SlackRefreshTarget {
  channel: string;
  threadTs?: string;
}

export interface SlackResume {
  /** 대화를 지정해 조회할 때 되짚는 시간(초). 이어받을 때도 같은 범위를 쓴다 */
  lookbackSeconds?: number;
  tasks: Task[];
  doneConversations: number;
  totalConversations: number;
  /** 앞 응답에서 알아낸 이름·사진. 이어받을 때 `users.info`를 다시 부르지 않는다. 브라우저 메모리에만 있다 */
  profiles?: Record<string, SlackProfile>;
}

export interface SlackProfile {
  name: string;
  avatarUrl?: string;
}

export interface SlackLoadResult {
  batch: ImportBatch;
  /** 끝까지 가져오지 못했으면 다음 요청에 넘길 값 */
  resume?: SlackResume;
  rateLimited?: { retryAfterSeconds: number };
  progress: { doneConversations: number; totalConversations: number };
}

export interface LoadOptions {
  api: SlackApi;
  connection: Pick<SlackConnection, "teamId" | "userId">;
  now?: number;
  resume?: SlackResume;
  /** 있으면 전체 목록 대신 이 대화들만 최근 `SLACK_REFRESH_WINDOW_SECONDS` 동안 다시 조회한다 */
  refresh?: SlackRefreshTarget[];
  /** 있으면 전체 목록을 다시 훑되 이 초 만큼만 되짚는다. 브라우저에 저장된 대화 뒤의 새 메시지만 받는다 */
  lookbackSeconds?: number;
  /** 이 시간(밀리초)이 지나면 받은 데까지 먼저 돌려주고 `resume`으로 이어받게 한다(TC-S85) */
  timeBudgetMs?: number;
  /** 시험용 시계 */
  clock?: () => number;
}

/** 이어받기 값의 이름·사진 중 형식이 맞는 것만 남긴다. 사진은 https 주소만 받는다 */
function cleanProfiles(value: unknown): Map<string, SlackProfile> {
  const profiles = new Map<string, SlackProfile>();
  if (!isRecord(value)) return profiles;
  for (const [userId, item] of Object.entries(value)) {
    if (!isRecord(item) || typeof item.name !== "string") continue;
    const avatarUrl =
      typeof item.avatarUrl === "string" && item.avatarUrl.startsWith("https://")
        ? item.avatarUrl
        : undefined;
    profiles.set(userId, { name: item.name, ...(avatarUrl !== undefined && { avatarUrl }) });
  }
  return profiles;
}

// DM → 그룹 DM → 채널 순으로 가져온다(ADR 0005 중요한 것부터)
const LIST_ORDER = ["im", "mpim", "public_channel,private_channel"];

interface SlackMessage {
  ts: string;
  user?: string;
  text?: string;
  subtype?: string;
  thread_ts?: string;
  reply_count?: number;
  files?: { name?: string }[];
  attachments?: unknown[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object";
}

export function slackLinkPreviews(
  attachments: unknown[],
): { url: string; title?: string; description?: string }[] {
  return attachments.flatMap((item) => {
    if (!isRecord(item)) return [];
    const raw = item.title_link ?? item.original_url ?? item.from_url;
    if (typeof raw !== "string") return [];
    try {
      const url = new URL(raw);
      if (url.protocol !== "https:" && url.protocol !== "http:") return [];
      const title = typeof item.title === "string" ? item.title : undefined;
      const description = typeof item.text === "string" ? item.text : undefined;
      if (!title && !description) return [];
      return [
        { url: url.href, ...(title ? { title } : {}), ...(description ? { description } : {}) },
      ];
    } catch {
      return [];
    }
  });
}

function ensureOk(response: unknown): Record<string, unknown> {
  if (!isRecord(response)) throw new SlackApiError("invalid_response");
  if (response.ok !== true) {
    throw new SlackApiError(typeof response.error === "string" ? response.error : "unknown_error");
  }
  return response;
}

function nextCursor(response: Record<string, unknown>): string | undefined {
  const meta = response.response_metadata;
  const cursor = isRecord(meta) ? meta.next_cursor : undefined;
  return typeof cursor === "string" && cursor !== "" ? cursor : undefined;
}

function asMessages(value: unknown): SlackMessage[] {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (item): item is SlackMessage => isRecord(item) && typeof item.ts === "string",
  );
}

// mpdm-a--b--c-1 → a, b, c
function groupTitle(name: string | undefined): string | undefined {
  const match = name?.match(/^mpdm-(.+)-\d+$/);
  return match ? match[1].split("--").join(", ") : name;
}

function toRoom(channel: Record<string, unknown>): RoomInfo | undefined {
  if (typeof channel.id !== "string") return undefined;
  const name = typeof channel.name === "string" ? channel.name : undefined;
  if (channel.is_im === true) {
    return {
      channel: channel.id,
      kind: "direct",
      peerUserId: typeof channel.user === "string" ? channel.user : undefined,
    };
  }
  if (channel.is_mpim === true)
    return { channel: channel.id, kind: "group", title: groupTitle(name) };
  return { channel: channel.id, kind: "channel", title: name ? `#${name}` : undefined };
}

/** users.list 한 번에 1000명. 이 쪽수까지만 받고, 넘는 사용자는 users.info로 묻는다 */
const PRELOAD_MAX_PAGES = 3;

function profileOf(user: unknown, userId: string): SlackProfile {
  const profile = isRecord(user) && isRecord(user.profile) ? user.profile : {};
  const candidates = [
    profile.display_name,
    profile.real_name,
    isRecord(user) ? user.real_name : undefined,
  ];
  const name = candidates.find(
    (value): value is string => typeof value === "string" && value !== "",
  );
  // 프로필 사진은 https 주소만 받는다. 화면에서도 한 번 더 걸러 쓴다.
  const image = profile.image_72;
  const avatarUrl = typeof image === "string" && image.startsWith("https://") ? image : undefined;
  return { name: name ?? userId, ...(avatarUrl !== undefined && { avatarUrl }) };
}

class Collector {
  readonly identities = new Map<string, Identity>();
  readonly conversations = new Map<string, Conversation>();
  readonly messages = new Map<string, Message>();
  // 동시에 여러 대화방을 불러오므로, 묻는 중인 이름은 같은 요청을 함께 기다린다.
  private readonly pendingProfiles = new Map<string, Promise<SlackProfile>>();

  constructor(
    private readonly api: SlackApi,
    private readonly teamId: string,
    private readonly meId: string,
    readonly profiles = new Map<string, SlackProfile>(),
  ) {}

  identityId(userId: string): string {
    return `slack:${this.teamId}:user:${userId}`;
  }

  conversationId(channel: string): string {
    return `slack:${this.teamId}:conv:${channel}`;
  }

  // 이름을 모르면 users.info로 한 번만 묻는다. 실패하면 사용자 ID를 이름으로 쓴다.
  async addIdentity(userId: string): Promise<string> {
    const id = this.identityId(userId);
    if (this.identities.has(id)) return id;
    let profileInfo = this.profiles.get(userId);
    if (profileInfo === undefined) {
      let pending = this.pendingProfiles.get(userId);
      if (pending === undefined) {
        pending = this.fetchProfile(userId);
        this.pendingProfiles.set(userId, pending);
      }
      try {
        profileInfo = await pending;
      } finally {
        this.pendingProfiles.delete(userId);
      }
      this.profiles.set(userId, profileInfo);
    }
    this.identities.set(id, {
      id,
      channel: "slack",
      connectionId: `slack:${this.teamId}`,
      externalId: userId,
      displayName: userId === this.meId ? "나" : profileInfo.name,
      ...(profileInfo.avatarUrl !== undefined && { avatarUrl: profileInfo.avatarUrl }),
    });
    return id;
  }

  private async fetchProfile(userId: string): Promise<SlackProfile> {
    try {
      const response = await this.api("users.info", { user: userId });
      return profileOf(
        isRecord(response) && response.ok === true ? response.user : undefined,
        userId,
      );
    } catch (error) {
      if (error instanceof SlackRateLimitError) throw error;
      return { name: userId };
    }
  }

  /**
   * 워크스페이스 사용자를 users.list로 한 번에 받아 이름·사진을 채운다. 사용자마다 users.info를 부르는 것보다
   * 호출이 훨씬 적다. 실패하거나 목록에 없는 사용자는 users.info로 이어서 묻는다.
   */
  async preloadProfiles(): Promise<void> {
    let cursor: string | undefined;
    try {
      for (let page = 0; page < PRELOAD_MAX_PAGES; page += 1) {
        const response = await this.api("users.list", {
          limit: "1000",
          ...(cursor ? { cursor } : {}),
        });
        if (!isRecord(response) || response.ok !== true) return;
        for (const member of Array.isArray(response.members) ? response.members : []) {
          if (!isRecord(member) || typeof member.id !== "string") continue;
          if (!this.profiles.has(member.id))
            this.profiles.set(member.id, profileOf(member, member.id));
        }
        const next = isRecord(response.response_metadata)
          ? response.response_metadata.next_cursor
          : "";
        if (typeof next !== "string" || next === "") return;
        cursor = next;
      }
    } catch {
      // 한도에 걸리거나 실패해도 users.info로 하나씩 묻는다.
    }
  }

  async addRoom(room: RoomInfo): Promise<string> {
    const id = this.conversationId(room.channel);
    if (this.conversations.has(id)) return id;
    const conversation: Conversation = {
      id,
      channel: "slack",
      connectionId: `slack:${this.teamId}`,
      externalId: room.channel,
      kind: room.kind,
      title: room.title,
    };
    if (room.kind === "direct") {
      const members = [await this.addIdentity(this.meId)];
      if (room.peerUserId) members.push(await this.addIdentity(room.peerUserId));
      conversation.memberIdentityIds = members;
      conversation.title ??= this.identities.get(members[1] ?? "")?.displayName;
    }
    this.conversations.set(id, conversation);
    return id;
  }

  async addMessage(room: RoomInfo, message: SlackMessage): Promise<void> {
    if (!message.user || !SHOWN_SUBTYPES.has(message.subtype)) return;
    const conversationId = await this.addRoom(room);
    const id = `${conversationId}:${message.ts}`;
    if (this.messages.has(id)) return;
    const sender = await this.addIdentity(message.user);
    const attachments = (message.files ?? [])
      .map((file) => file.name)
      .filter((name): name is string => typeof name === "string")
      .map((name) => ({ name }));
    this.messages.set(id, {
      id,
      channel: "slack",
      externalId: message.ts,
      conversationId,
      sourceThreadId: message.thread_ts,
      direction: message.user === this.meId ? "sent" : "received",
      participants: [{ identityId: sender, role: "sender" }],
      bodyText: message.text ?? "",
      linkPreviews: slackLinkPreviews(message.attachments ?? []),
      ...(attachments.length > 0 ? { attachments } : {}),
      sourceUrl: `https://app.slack.com/client/${this.teamId}/${room.channel}`,
      sentAt: new Date(Number(message.ts) * 1000).toISOString(),
    });
  }

  batch(): ImportBatch {
    return {
      identities: [...this.identities.values()],
      conversations: [...this.conversations.values()],
      messages: [...this.messages.values()],
    };
  }
}

/**
 * 최근 60일의 DM·그룹 DM·채널과 스레드 답글을 가져온다. 한도에 걸리면 받은 데까지 돌려주고,
 * `resume`을 다음 요청에 넘기면 그 위치부터 이어서 가져온다. 같은 메시지는 두 번 돌려주지 않는다.
 */
export async function loadSlackMessages(options: LoadOptions): Promise<SlackLoadResult> {
  const { api, connection, now = Date.now() } = options;
  const lookbackSeconds =
    options.resume?.lookbackSeconds ??
    options.lookbackSeconds ??
    (options.refresh ? SLACK_REFRESH_WINDOW_SECONDS : undefined);
  const oldest = String(
    Math.floor(now / 1000) - (lookbackSeconds ?? SLACK_LOOKBACK_DAYS * 24 * 60 * 60),
  );
  const tasks: Task[] = options.resume
    ? [...options.resume.tasks]
    : options.refresh
      ? options.refresh.map((target): Task => ({ type: "info", ...target }))
      : LIST_ORDER.map((types) => ({ type: "list", types }));
  let done = options.resume?.doneConversations ?? 0;
  let total = options.resume?.totalConversations ?? options.refresh?.length ?? 0;
  const collector = new Collector(
    api,
    connection.teamId,
    connection.userId,
    cleanProfiles(options.resume?.profiles),
  );
  const clock = options.clock ?? Date.now;
  const startedAt = clock();

  const result = (rateLimited?: SlackRateLimitError): SlackLoadResult => ({
    batch: collector.batch(),
    ...(tasks.length > 0
      ? {
          resume: {
            ...(lookbackSeconds !== undefined ? { lookbackSeconds } : {}),
            tasks,
            doneConversations: done,
            totalConversations: total,
            profiles: Object.fromEntries(collector.profiles),
          },
        }
      : {}),
    ...(rateLimited ? { rateLimited: { retryAfterSeconds: rateLimited.retryAfterSeconds } } : {}),
    progress: { doneConversations: done, totalConversations: total },
  });

  // 처음 불러올 때만 사용자 목록을 한 번에 받는다. 이어받기에는 앞에서 알아낸 이름이 들어 있다.
  if (!options.resume && !options.refresh) await collector.preloadProfiles();

  while (tasks.length > 0) {
    // 대화 목록은 하나씩, 그 뒤의 대화방 조회는 앞에서부터 몇 개씩 묶어 동시에 부른다.
    const batchSize = tasks[0].type === "list" ? 1 : countLeadingFetches(tasks);
    const batch = tasks.slice(0, batchSize);
    const settled = await Promise.allSettled(
      batch.map((task) => runTask(api, collector, task, oldest)),
    );

    // 일을 끝낸 뒤에만 큐에서 빼서, 중간에 한도에 걸리면 같은 일을 다음에 다시 한다.
    const followUps: Task[] = [];
    const retry: Task[] = [];
    const newRooms: Task[] = [];
    const finished: Exclude<Task, { type: "list" }>[] = [];
    let rateLimited: SlackRateLimitError | undefined;
    let failure: Error | undefined;
    for (const [index, outcome] of settled.entries()) {
      const task = batch[index];
      if (outcome.status === "rejected") {
        retry.push(task);
        const reason: unknown = outcome.reason;
        if (reason instanceof SlackRateLimitError) {
          if (!rateLimited || reason.retryAfterSeconds > rateLimited.retryAfterSeconds) {
            rateLimited = reason;
          }
        } else {
          failure ??= reason instanceof Error ? reason : new Error(String(reason));
        }
        continue;
      }
      const follow = outcome.value;
      if (task.type === "list") {
        if (follow.cursor) followUps.push({ ...task, cursor: follow.cursor });
        total += follow.rooms.length;
        newRooms.push(...follow.rooms.map((room): Task => ({ type: "history", room })));
      } else {
        followUps.push(...follow.next);
        finished.push(task);
      }
    }
    if (failure) throw failure;

    // 다음 쪽과 스레드 답글을 앞에 넣어 한 대화방을 끝낸 뒤 다음 대화방으로 간다.
    tasks.splice(0, batch.length, ...followUps, ...retry);
    tasks.push(...newRooms);
    for (const channel of new Set(finished.map(channelOf))) {
      if (!tasks.some((next) => next.type !== "list" && channelOf(next) === channel)) done += 1;
    }
    if (rateLimited) return result(rateLimited);
    // 한 응답이 너무 오래 걸리지 않게, 정해 둔 시간이 지나면 받은 대화방부터 화면에 보이게 한다.
    if (options.timeBudgetMs !== undefined && clock() - startedAt >= options.timeBudgetMs) {
      return result();
    }
  }
  return result();
}

/** 한 번에 동시에 부르는 슬랙 조회 수. 속도 제한(429)에 걸리면 이어받기로 처리한다 */
const FETCH_CONCURRENCY = 4;

function countLeadingFetches(tasks: Task[]): number {
  let count = 0;
  while (count < tasks.length && count < FETCH_CONCURRENCY && tasks[count].type !== "list") count++;
  return count;
}

function channelOf(task: Exclude<Task, { type: "list" }>): string {
  return task.type === "info" ? task.channel : task.room.channel;
}

// 이 사용자가 볼 수 없는 대화(나간 채널 등)는 건너뛴다. 그 밖의 오류(권한·토큰)는 그대로 알린다.
const SKIPPED_ERRORS = new Set(["channel_not_found", "not_in_channel"]);

async function runTask(
  api: SlackApi,
  collector: Collector,
  task: Task,
  oldest: string,
): Promise<{ rooms: RoomInfo[]; cursor?: string; next: Task[] }> {
  if (task.type === "list") {
    const response = ensureOk(
      await api("conversations.list", {
        types: task.types,
        exclude_archived: "true",
        limit: PAGE_LIMIT,
        cursor: task.cursor,
      }),
    );
    const channels = Array.isArray(response.channels) ? response.channels : [];
    const rooms = channels
      .filter(isRecord)
      .map(toRoom)
      .filter((room) => room !== undefined);
    return { rooms, cursor: nextCursor(response), next: [] };
  }

  if (task.type === "info") {
    try {
      const response = ensureOk(await api("conversations.info", { channel: task.channel }));
      const room = isRecord(response.channel) ? toRoom(response.channel) : undefined;
      if (!room) return { rooms: [], next: [] };
      const next: Task[] = task.threadTs
        ? [{ type: "replies", room, threadTs: task.threadTs }]
        : [{ type: "history", room }];
      return { rooms: [], next };
    } catch (error) {
      if (error instanceof SlackApiError && SKIPPED_ERRORS.has(error.code)) {
        return { rooms: [], next: [] };
      }
      throw error;
    }
  }

  if (task.type === "history") {
    const response = ensureOk(
      await api("conversations.history", {
        channel: task.room.channel,
        oldest,
        limit: PAGE_LIMIT,
        cursor: task.cursor,
      }),
    );
    const next: Task[] = [];
    const cursor = nextCursor(response);
    if (cursor) next.push({ type: "history", room: task.room, cursor });
    for (const message of asMessages(response.messages)) {
      if (Number(message.ts) < Number(oldest)) continue;
      await collector.addMessage(task.room, message);
      if ((message.reply_count ?? 0) > 0 && message.thread_ts === message.ts) {
        next.push({ type: "replies", room: task.room, threadTs: message.ts });
      }
    }
    return { rooms: [], next };
  }

  const response = ensureOk(
    await api("conversations.replies", {
      channel: task.room.channel,
      ts: task.threadTs,
      oldest,
      limit: PAGE_LIMIT,
      cursor: task.cursor,
    }),
  );
  for (const message of asMessages(response.messages)) {
    if (Number(message.ts) < Number(oldest)) continue;
    await collector.addMessage(task.room, message);
  }
  const cursor = nextCursor(response);
  return { rooms: [], next: cursor ? [{ ...task, cursor }] : [] };
}
