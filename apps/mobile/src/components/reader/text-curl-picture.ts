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

const PRINT_COLUMNS = 48;
const PRINT_ROWS = 72;
/** How far apart two samples are before they count as different: past what a picture of the same
 *  page taken twice, or of the same page in another web view, is off by. */
const PRINT_APART = 24;

/**
 * What a picture looks like, small enough to keep and to compare: the brightness of a few thousand
 * of its pixels, on a grid that is the same for every picture of one size. Two pictures of one page
 * have one print; a picture of another page has another, since its lines end elsewhere.
 */
export function printOf(pixels: Uint8Array, width: number, height: number): Uint8Array {
  const print = new Uint8Array(PRINT_COLUMNS * PRINT_ROWS);
  for (let r = 0; r < PRINT_ROWS; r++) {
    const y = Math.min(height - 1, Math.floor(((r + 0.5) * height) / PRINT_ROWS));
    for (let c = 0; c < PRINT_COLUMNS; c++) {
      // Each row a step across from the last, as `isBlank` looks: no column of type falls between.
      const x = (Math.floor(((c + 0.5) * width) / PRINT_COLUMNS) + r * 3) % width;
      const i = (y * width + x) * 4;
      print[r * PRINT_COLUMNS + c] = (pixels[i]! * 3 + pixels[i + 1]! * 6 + pixels[i + 2]!) / 10;
    }
  }
  return print;
}

/** The share of two prints that differs, 0 to 1. */
export function printsApart(a: Uint8Array, b: Uint8Array): number {
  if (a.length !== b.length || a.length === 0) return 1;
  let apart = 0;
  for (let i = 0; i < a.length; i++) if (Math.abs(a[i]! - b[i]!) > PRINT_APART) apart += 1;
  return apart / a.length;
}

/** A print as one short number, to tell prints apart by eye in a trace. */
export function printSum(print: Uint8Array): number {
  let sum = 0;
  for (let i = 0; i < print.length; i++) sum = (sum * 31 + print[i]!) % 99991;
  return sum;
}
