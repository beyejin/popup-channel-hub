import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

// 채널 토큰 암호화(DATABASE.md 5장). 키는 DB와 분리해 TOKEN_ENCRYPTION_KEY(32바이트 base64)에 둔다.
// 저장 형식: v1.<iv>.<tag>.<암호문> (각각 base64url)

function keyFrom(base64Key: string): Buffer {
  const key = Buffer.from(base64Key, "base64");
  if (key.length !== 32) throw new Error("TOKEN_ENCRYPTION_KEY는 32바이트여야 합니다");
  return key;
}

export function encryptToken(plain: string, base64Key = process.env.TOKEN_ENCRYPTION_KEY ?? "") {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", keyFrom(base64Key), iv);
  const data = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return ["v1", iv, cipher.getAuthTag(), data]
    .map((p) => (typeof p === "string" ? p : p.toString("base64url")))
    .join(".");
}

/** 키가 다르거나 값이 바뀌었으면 예외를 던진다 */
export function decryptToken(stored: string, base64Key = process.env.TOKEN_ENCRYPTION_KEY ?? "") {
  const parts = stored.split(".");
  if (parts.length !== 4 || parts[0] !== "v1") throw new Error("알 수 없는 토큰 형식입니다");
  const [, iv = "", tag = "", data = ""] = parts;
  const decipher = createDecipheriv(
    "aes-256-gcm",
    keyFrom(base64Key),
    Buffer.from(iv, "base64url"),
  );
  decipher.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([
    decipher.update(Buffer.from(data, "base64url")),
    decipher.final(),
  ]).toString("utf8");
}
