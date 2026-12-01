const KEY = "danji-inbox-theme";
export type InboxTheme = "light" | "dark";
let fallback: InboxTheme = "dark";

export function readInboxTheme(storage: Pick<Storage, "getItem">): InboxTheme {
  try {
    return storage.getItem(KEY) === "light" ? "light" : "dark";
  } catch {
    return fallback;
  }
}
export function saveInboxTheme(storage: Pick<Storage, "setItem">, theme: InboxTheme): void {
  try {
    storage.setItem(KEY, theme);
  } catch {
    throw new Error("테마를 저장할 수 없습니다");
  }
}

const EVENT = "danji-inbox-theme-change";
export function currentInboxTheme(): InboxTheme {
  try {
    return readInboxTheme(window.localStorage);
  } catch {
    return fallback;
  }
}
export function subscribeInboxTheme(listener: () => void): () => void {
  window.addEventListener(EVENT, listener);
  window.addEventListener("storage", listener);
  return () => {
    window.removeEventListener(EVENT, listener);
    window.removeEventListener("storage", listener);
  };
}
export function setInboxTheme(theme: InboxTheme): void {
  fallback = theme;
  try {
    saveInboxTheme(window.localStorage, theme);
  } catch {
    /* 현재 화면에서만 유지 */
  }
  window.dispatchEvent(new Event(EVENT));
}
