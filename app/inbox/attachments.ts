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

export type AttachmentKind = "image" | "file";

export function attachmentKind(name: string): AttachmentKind {
  const dot = name.lastIndexOf(".");
  if (dot <= 0) return "file";
  return IMAGE_EXTENSIONS.has(name.slice(dot + 1).toLowerCase()) ? "image" : "file";
}

export const ATTACHMENT_KIND_LABELS: Record<AttachmentKind, string> = {
  image: "이미지",
  file: "파일",
};
