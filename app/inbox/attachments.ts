// 첨부는 파일 이름만 보여 주고 내용은 읽지 않는다(PRD 가정 A-11). 이름의 확장자로 종류만 나눈다. TC-S43.
const IMAGE_EXTENSIONS = new Set([
  "png",
  "jpg",
  "jpeg",
  "gif",
  "webp",
  "heic",
  "heif",
  "bmp",
  "svg",
]);

export type AttachmentKind = "image" | "pdf" | "file";

export function attachmentKind(name: string): AttachmentKind {
  const dot = name.lastIndexOf(".");
  if (dot <= 0) return "file";
  const extension = name.slice(dot + 1).toLowerCase();
  if (extension === "pdf") return "pdf";
  return IMAGE_EXTENSIONS.has(extension) ? "image" : "file";
}

export const ATTACHMENT_KIND_LABELS: Record<AttachmentKind, string> = {
  image: "이미지",
  pdf: "PDF",
  file: "파일",
};

const PREVIEW_EXTENSIONS = new Set(["pdf", "png", "jpg", "jpeg", "gif", "webp"]);

export function gmailAttachmentPreviewUrl(
  channel: string,
  messageId: string,
  index: number,
  name: string,
): string | undefined {
  const dot = name.lastIndexOf(".");
  if (dot <= 0) return undefined;
  const extension = name.slice(dot + 1).toLowerCase();
  if (channel !== "gmail" || !PREVIEW_EXTENSIONS.has(extension)) return undefined;
  const params = new URLSearchParams({ messageId, index: String(index) });
  return `/api/connections/gmail?${params.toString()}`;
}
