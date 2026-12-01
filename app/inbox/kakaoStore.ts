// 읽은 KakaoTalk 메시지를 이 브라우저의 IndexedDB에만 남긴다. 서버로 보내지 않는다(ADR 0019).
import { mergeImport, type ImportBatch, type MessageStore } from "../../lib/messages";

const DB_NAME = "popup-kakao";
const STORE = "kv";
const KEY = "store";
const EMPTY: MessageStore = { identities: [], conversations: [], messages: [] };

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

/** 저장된 KakaoTalk 메시지. 저장소를 쓸 수 없거나 비어 있으면 undefined */
export async function loadKakaoStore(): Promise<ImportBatch | undefined> {
  try {
    const saved = await run<MessageStore | undefined>(
      "readonly",
      (s) => s.get(KEY) as IDBRequest<MessageStore | undefined>,
    );
    return saved && saved.messages.length > 0 ? saved : undefined;
  } catch {
    return undefined;
  }
}

/** 새로 읽은 묶음을 저장된 것과 합쳐 남긴다. 실패해도 화면 동작에는 영향이 없다 */
export async function saveKakaoBatch(batch: ImportBatch): Promise<void> {
  try {
    const saved = await run<MessageStore | undefined>(
      "readonly",
      (s) => s.get(KEY) as IDBRequest<MessageStore | undefined>,
    );
    await run("readwrite", (s) => s.put(mergeImport(saved ?? EMPTY, batch), KEY));
  } catch {
    // 저장하지 못하면 이 화면에서만 유지된다.
  }
}

export async function clearKakaoStore(): Promise<void> {
  try {
    await run("readwrite", (s) => s.delete(KEY));
  } catch {
    // 지울 것이 없거나 저장소를 쓸 수 없다.
  }
}
