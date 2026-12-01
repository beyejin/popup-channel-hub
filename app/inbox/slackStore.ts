// 불러온 슬랙 메시지를 이 브라우저의 IndexedDB에만 남긴다. 서버로 보내지 않는다(ADR 0005).
// 다시 열 때 저장된 대화를 먼저 보여 주고, 마지막으로 받은 시각 이후의 새 메시지만 받아 합친다.
import { mergeImport, type ImportBatch, type MessageStore } from "../../lib/messages";

const DB_NAME = "popup-slack";
const STORE = "kv";
const EMPTY: MessageStore = { identities: [], conversations: [], messages: [] };

interface Saved {
  store: MessageStore;
  /** 마지막으로 빠짐없이 불러오기 시작한 시각(밀리초). 없으면 아직 한 번도 끝까지 받지 못했다 */
  loadedAt?: number;
}

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(STORE);
    };
    request.onsuccess = () => {
      resolve(request.result);
    };
    request.onerror = () => {
      reject(request.error ?? new Error("indexedDB"));
    };
  });
}

async function run<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>) {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const request = work(db.transaction(STORE, mode).objectStore(STORE));
      request.onsuccess = () => {
        resolve(request.result);
      };
      request.onerror = () => {
        reject(request.error ?? new Error("indexedDB"));
      };
    });
  } finally {
    db.close();
  }
}

const keyOf = (userId: string) => `store:${userId}`;

/** 저장된 슬랙 메시지. 저장소를 쓸 수 없거나 비어 있으면 undefined */
export async function loadSlackStore(
  userId: string,
): Promise<{ batch: ImportBatch; loadedAt?: number } | undefined> {
  try {
    const saved = await run<Saved | undefined>(
      "readonly",
      (s) => s.get(keyOf(userId)) as IDBRequest<Saved | undefined>,
    );
    return saved && saved.store.messages.length > 0
      ? { batch: saved.store, loadedAt: saved.loadedAt }
      : undefined;
  } catch {
    return undefined;
  }
}

// 받은 묶음이 연달아 오므로 읽고 쓰는 순서를 지켜 서로 덮어쓰지 않게 한다.
let queue: Promise<void> = Promise.resolve();

/** 새로 받은 묶음을 저장된 것과 합쳐 남긴다. `loadedAt`을 주면 끝까지 받은 시각도 갱신한다. 실패해도 화면에는 영향이 없다 */
export function saveSlackBatch(
  userId: string,
  batch: ImportBatch,
  loadedAt?: number,
): Promise<void> {
  queue = queue.then(async () => {
    try {
      const saved = await run<Saved | undefined>(
        "readonly",
        (s) => s.get(keyOf(userId)) as IDBRequest<Saved | undefined>,
      );
      const next: Saved = {
        store: mergeImport(saved?.store ?? EMPTY, batch),
        loadedAt: loadedAt ?? saved?.loadedAt,
      };
      await run("readwrite", (s) => s.put(next, keyOf(userId)));
    } catch {
      // 저장하지 못하면 이 화면에서만 유지된다.
    }
  });
  return queue;
}

export async function clearSlackStore(userId: string): Promise<void> {
  queue = queue.then(async () => {
    try {
      await run("readwrite", (s) => s.delete(keyOf(userId)));
    } catch {
      // 지울 것이 없거나 저장소를 쓸 수 없다.
    }
  });
  await queue;
}
