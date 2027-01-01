/**
 * A picture from `modules/web-view-picture`, read: twelve bytes of width, height and the time it
 * took, then the pixels. Null for one that is short, or has nothing on it — a page of text has ink
 * on it, and a web view that was not drawing gives its background: turned as a page, that is a
 * blank sheet over the text, where a slide would have shown the page.
 */
export function readPicture(bytes: Uint8Array | null): { width: number; height: number; pixels: Uint8Array } | null {
  if (!bytes || bytes.byteLength <= 12) return null;
  const header = new DataView(bytes.buffer, bytes.byteOffset, 12);
  const width = header.getInt32(0, true);
  const height = header.getInt32(4, true);
  const pixels = bytes.subarray(12);
  if (width <= 0 || height <= 0 || pixels.byteLength < width * height * 4) return null;
  return isBlank(pixels, width, height) ? null : { width, height, pixels };
}

/** Whether every pixel looked at is the first one's colour: a few thousand of them, each row of
 *  them a step across from the last, so that no column of type can fall between them all. */
export function isBlank(pixels: Uint8Array, width: number, height: number): boolean {
  const rows = Math.min(height, 48);
  const columns = Math.min(width, 64);
  for (let r = 0; r < rows; r++) {
    const y = Math.floor(((r + 0.5) * height) / rows);
    for (let c = 0; c < columns; c++) {
      const x = (Math.floor(((c + 0.5) * width) / columns) + r) % width;
      const i = (y * width + x) * 4;
      if (pixels[i] !== pixels[0] || pixels[i + 1] !== pixels[1] || pixels[i + 2] !== pixels[2]) return false;
    }
  }
  return true;
}
