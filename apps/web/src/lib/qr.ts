/**
 * A QR code for a short link, drawn on this device, so no other website learns the link. It covers what we
 * need: bytes, error correction level M (15% may be hidden), and versions 1 to 6, which hold 106 bytes.
 */

/** For each version: error correction bytes in a block, how many blocks, and data bytes in a block. */
const BLOCKS = [
  [10, 1, 16],
  [16, 1, 28],
  [26, 1, 44],
  [18, 2, 32],
  [24, 2, 43],
  [16, 4, 27],
] as const;

type Grid = (boolean | null)[][];

/** Rows of modules, where true is dark. The quiet border around it is up to the caller. */
export function qrCode(text: string): boolean[][] {
  const bytes = new TextEncoder().encode(text);
  // 12 bits say that these are bytes, and how many.
  const version = BLOCKS.findIndex(([, blocks, size]) => bytes.length + 2 <= blocks * size) + 1;
  if (version === 0) throw new RangeError("Too long for a QR code of this size");
  const codewords = addCorrection(toCodewords(bytes, version), version);
  const base = drawPatterns(version);
  const candidates = MASKS.map((mask, index) => {
    const grid = fill(base, codewords, mask);
    drawFormat(grid, index);
    return grid as boolean[][];
  });
  return candidates.reduce((best, each) => (penalty(each) < penalty(best) ? each : best));
}

function toCodewords(bytes: Uint8Array, version: number): number[] {
  const [, blocks, size] = BLOCKS[version - 1]!;
  const capacity = blocks * size;
  const bits = [
    ...toBits(0b0100, 4),
    ...toBits(bytes.length, 8),
    ...[...bytes].flatMap((byte) => toBits(byte, 8)),
  ];
  bits.push(...toBits(0, Math.min(4, capacity * 8 - bits.length)));
  while (bits.length % 8 > 0) bits.push(0);
  const words: number[] = [];
  for (let at = 0; at < bits.length; at += 8) words.push(Number.parseInt(bits.slice(at, at + 8).join(""), 2));
  for (let index = 0; words.length < capacity; index++) words.push(index % 2 === 0 ? 0xec : 0x11);
  return words;
}

const toBits = (value: number, count: number) =>
  Array.from({ length: count }, (_, index) => (value >> (count - 1 - index)) & 1);

/** Splits the data into blocks, corrects each, and shuffles them, so that one stain damages a little of each. */
function addCorrection(words: number[], version: number): number[] {
  const [extra, blocks, size] = BLOCKS[version - 1]!;
  const data = Array.from({ length: blocks }, (_, index) => words.slice(index * size, (index + 1) * size));
  const corrections = data.map((block) => correctionOf(block, extra));
  const shuffle = (lists: number[][]) => lists[0]!.flatMap((_, index) => lists.map((list) => list[index]!));
  return [...shuffle(data), ...shuffle(corrections)];
}

/** Multiplies in the field of 256 elements that QR codes use. */
function multiply(a: number, b: number): number {
  let product = 0;
  for (let bit = 7; bit >= 0; bit--) {
    product = (product << 1) ^ ((product >> 7) * 0x11d);
    if ((b >> bit) & 1) product ^= a;
  }
  return product;
}

/** The remainder of a Reed-Solomon division. */
function correctionOf(block: number[], length: number): number[] {
  let divisor = [1];
  for (let index = 0, root = 1; index < length; index++, root = multiply(root, 2)) {
    const next = [...divisor, 0];
    divisor.forEach((value, at) => (next[at + 1]! ^= multiply(value, root)));
    divisor = next;
  }
  const rest = Array<number>(length).fill(0);
  for (const word of block) {
    const factor = word ^ rest.shift()!;
    rest.push(0);
    for (let at = 0; at < length; at++) rest[at]! ^= multiply(divisor[at + 1]!, factor);
  }
  return rest;
}

/** The parts that help a camera to find the code. Null is still free for data. */
function drawPatterns(version: number): Grid {
  const size = 17 + 4 * version;
  const grid: Grid = Array.from({ length: size }, () => Array<boolean | null>(size).fill(null));
  for (let at = 8; at < size - 8; at++) grid[6]![at] = grid[at]![6] = at % 2 === 0;
  for (const [top, left] of [
    [0, 0],
    [0, size - 7],
    [size - 7, 0],
  ] as const) {
    for (let y = -1; y <= 7; y++) {
      for (let x = -1; x <= 7; x++) {
        if (grid[top + y]?.[left + x] === undefined) continue;
        const ring = Math.max(Math.abs(y - 3), Math.abs(x - 3));
        grid[top + y]![left + x] = ring !== 2 && ring !== 4;
      }
    }
  }
  if (version > 1) {
    const middle = size - 7;
    for (let y = -2; y <= 2; y++) {
      for (let x = -2; x <= 2; x++) {
        grid[middle + y]![middle + x] = Math.max(Math.abs(y), Math.abs(x)) !== 1;
      }
    }
  }
  // Keeps the places of the format free. The right values come with the mask.
  drawFormat(grid, 0);
  return grid;
}

/** Says which mask was used, twice, with its own error correction. Level M is 00. */
function drawFormat(grid: Grid, mask: number): void {
  let rest = mask;
  for (let index = 0; index < 10; index++) rest = (rest << 1) ^ ((rest >> 9) * 0x537);
  const bits = ((mask << 10) | rest) ^ 0x5412;
  const bit = (index: number) => ((bits >> index) & 1) === 1;
  const size = grid.length;
  for (let index = 0; index <= 5; index++) grid[index]![8] = bit(index);
  grid[7]![8] = bit(6);
  grid[8]![8] = bit(7);
  grid[8]![7] = bit(8);
  for (let index = 9; index < 15; index++) grid[8]![14 - index] = bit(index);
  for (let index = 0; index < 8; index++) grid[8]![size - 1 - index] = bit(index);
  for (let index = 8; index < 15; index++) grid[size - 15 + index]![8] = bit(index);
  grid[size - 8]![8] = true;
}

const MASKS: ((x: number, y: number) => boolean)[] = [
  (x, y) => (x + y) % 2 === 0,
  (_, y) => y % 2 === 0,
  (x) => x % 3 === 0,
  (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
  (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
  (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
];

/** In columns of two, from the lower right corner, up and down. */
function fill(base: Grid, words: number[], mask: (typeof MASKS)[number]): Grid {
  const grid = base.map((row) => [...row]);
  const size = grid.length;
  let next = 0;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    const isUp = ((right + 1) & 2) === 0;
    for (let step = 0; step < size; step++) {
      const y = isUp ? size - 1 - step : step;
      for (const x of [right, right - 1]) {
        if (base[y]![x] !== null) continue;
        const isDark = (((words[next >> 3] ?? 0) >> (7 - (next & 7))) & 1) === 1;
        grid[y]![x] = isDark !== mask(x, y);
        next += 1;
      }
    }
  }
  return grid;
}

/** The lower, the easier for a camera: no long runs, no blocks, nothing like a corner, half of it dark. */
function penalty(grid: boolean[][]): number {
  const size = grid.length;
  const lines = [...grid, ...grid.map((_, x) => grid.map((row) => row[x]!))].map((line) =>
    line.map((isDark) => (isDark ? "1" : "0")).join(""),
  );
  let sum = 0;
  for (const line of lines) {
    for (const [run] of line.matchAll(/0{5,}|1{5,}/g)) sum += run.length - 2;
    sum += 40 * [...line.matchAll(/(?=10111010000|00001011101)/g)].length;
  }
  for (let y = 1; y < size; y++) {
    for (let x = 1; x < size; x++) {
      const isDark = grid[y]![x];
      if (grid[y - 1]![x] === isDark && grid[y]![x - 1] === isDark && grid[y - 1]![x - 1] === isDark)
        sum += 3;
    }
  }
  const dark = lines.slice(0, size).join("").split("1").length - 1;
  return sum + 10 * Math.floor(Math.abs((dark / size ** 2) * 20 - 10));
}
