import type { FigureColors } from "./figure.ts";

/** Even steps from the lowest to the highest value. */
const STEPS: Readonly<Record<FigureColors, ReadonlyArray<string>>> = {
  blue: ["f4f9ff", "cce3fd", "9dc8f7", "6aabf1", "338ced", "2370cd", "1757ac", "0e3d7e"],
  viridis: [
    "440154",
    "482878",
    "3e4989",
    "31688e",
    "26828e",
    "1f9e89",
    "35b779",
    "6ece58",
    "b5de2b",
    "fde725",
  ],
  gray: ["ffffff", "d9d9d9", "b0b0b0", "878787", "5e5e5e", "363636", "111111"],
  "blue to red": ["0f4a96", "257de0", "84b9f3", "efefef", "f3a09b", "dc3c3d", "8f1f22"],
};

export type Rgb = readonly [red: number, green: number, blue: number];

/** The color at a share from 0 to 1. */
export function figureColor(colors: FigureColors, share: number): Rgb {
  const steps = STEPS[colors];
  const at = Math.max(0, Math.min(1, share)) * (steps.length - 1);
  const index = Math.min(steps.length - 2, Math.floor(at));
  const part = (offset: number) => {
    const [from, to] = [steps[index]!, steps[index + 1]!].map((step) =>
      Number.parseInt(step.slice(offset, offset + 2), 16),
    );
    return Math.round(from! + (to! - from!) * (at - index));
  };
  return [part(0), part(2), part(4)];
}

/** Whether black letters are easier to read on it than white ones. */
export const isLight = ([red, green, blue]: Rgb) =>
  0.299 * red + 0.587 * green + 0.114 * blue > 140;

const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

function toBase64(bytes: Uint8Array): string {
  const parts: string[] = [];
  for (let start = 0; start < bytes.length; start += 3) {
    const [a, b, c] = [bytes[start]!, bytes[start + 1], bytes[start + 2]];
    parts.push(
      LETTERS[a >> 2]! +
        LETTERS[((a & 3) << 4) | ((b ?? 0) >> 4)]! +
        (b === undefined ? "=" : LETTERS[((b & 15) << 2) | ((c ?? 0) >> 6)]!) +
        (c === undefined ? "=" : LETTERS[c & 63]!),
    );
  }
  return parts.join("");
}

/** One color for each cell as a small picture without loss (BMP), white where there is no value. */
export function gridPicture(
  values: Float64Array,
  columns: number,
  rows: number,
  shareOf: (value: number) => number,
  colors: FigureColors,
): string {
  const head = 54 + 256 * 4;
  const stride = Math.ceil(columns / 4) * 4;
  const bytes = new Uint8Array(head + stride * rows);
  const view = new DataView(bytes.buffer);
  bytes[0] = 0x42;
  bytes[1] = 0x4d;
  view.setUint32(2, bytes.length, true);
  view.setUint32(10, head, true);
  view.setUint32(14, 40, true);
  view.setInt32(18, columns, true);
  view.setInt32(22, rows, true);
  view.setUint16(26, 1, true);
  view.setUint16(28, 8, true);
  view.setUint32(46, 256, true);
  // The last of the 256 colors is the white of a missing value.
  for (let index = 0; index < 256; index += 1) {
    const [red, green, blue] = index === 255 ? [255, 255, 255] : figureColor(colors, index / 254);
    bytes.set([blue, green, red, 0], 54 + index * 4);
  }
  for (let row = 0; row < rows; row += 1)
    for (let column = 0; column < columns; column += 1) {
      const value = values[row * columns + column]!;
      // Lines stand from the bottom up in this kind of picture.
      bytes[head + (rows - 1 - row) * stride + column] = Number.isNaN(value)
        ? 255
        : Math.round(Math.max(0, Math.min(1, shareOf(value))) * 254);
    }
  return `data:image/bmp;base64,${toBase64(bytes)}`;
}
