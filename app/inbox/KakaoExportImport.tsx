"use client";
// KakaoTalk '대화 내보내기' 텍스트 파일 가져오기. 파일은 이 브라우저에서만 읽고 서버로 보내지 않는다(ADR 0019).
import { useState } from "react";

const FILE_NAME_PREFIX = /^(?:KakaoTalk_Chat_|Talk_|카카오톡 대화\s*-\s*|KakaoTalk Chats with )/;

function roomTitleFromFileName(name: string): string {
  return name
    .replace(/\.txt$/i, "")
    .replace(FILE_NAME_PREFIX, "")
    .replace(/_?\d{4}[-.]\d{2}[-.]\d{2}.*$/, "")
    .trim();
}

export function KakaoExportImport({
  onImport,
}: {
  onImport: (raw: string, roomTitle: string, myName: string) => void;
}) {
  const [raw, setRaw] = useState<string>();
  const [roomTitle, setRoomTitle] = useState("");
  const [myName, setMyName] = useState("");
  const [error, setError] = useState<string>();

  const ready = raw !== undefined && roomTitle.trim() !== "" && myName.trim() !== "";
  return (
    <form
      className="kakao-export"
      onSubmit={(event) => {
        event.preventDefault();
        if (!ready) return;
        onImport(raw, roomTitle, myName);
        setRaw(undefined);
      }}
    >
      <label>
        내보내기 파일(.txt)
        <input
          type="file"
          accept=".txt,text/plain"
          onChange={(event) => {
            const file = event.target.files?.[0];
            setError(undefined);
            if (!file) return;
            setRoomTitle((current) => current || roomTitleFromFileName(file.name));
            file.text().then(setRaw, () => {
              setRaw(undefined);
              setError("파일을 읽지 못했습니다.");
            });
          }}
        />
      </label>
      <label>
        대화방 이름
        <input
          value={roomTitle}
          onChange={(event) => {
            setRoomTitle(event.target.value);
          }}
        />
      </label>
      <label>
        내 이름(파일에 적힌 이름)
        <input
          value={myName}
          onChange={(event) => {
            setMyName(event.target.value);
          }}
        />
      </label>
      {error && <p role="alert">{error}</p>}
      <button className="sync-action" type="submit" disabled={!ready}>
        가져오기
      </button>
    </form>
  );
}
