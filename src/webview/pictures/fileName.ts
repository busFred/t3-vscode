// Ported from T3 Code (MIT); see vendor/LICENSE.t3code.
/** Attachment contracts cap names at 255 characters. */
const MAX_ATTACHMENT_NAME_LENGTH = 255;

export function fileNameForMimeType(name: string, mimeType: string): string {
  const extension = mimeType === "image/webp" ? ".webp" : ".jpg";
  const dotIndex = name.lastIndexOf(".");
  const base = (dotIndex > 0 ? name.slice(0, dotIndex) : name).slice(
    0,
    MAX_ATTACHMENT_NAME_LENGTH - extension.length,
  );
  // Don't leave half of a surrogate pair where the name was cut.
  return `${/[\uD800-\uDBFF]$/.test(base) ? base.slice(0, -1) : base}${extension}`;
}
