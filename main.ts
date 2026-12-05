// Dec 5 news image entry (Node 22, standard library only): the image is the
// entry.png beside this file, drawn in code by draw.py from the day's verified
// news reports. The program copies it to /output/entry.png and checks it is a
// whole, in-limits PNG before it exits: the gate refuses a picture past 1 MiB
// or 1024x1024, or one whose bytes stop short of its IEND chunk.
//
// Outside the grader's container, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { copyFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const SRC = new URL('./entry.png', import.meta.url);
const OUT_DIR = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
const OUT = join(OUT_DIR, 'entry.png');

const buf = readFileSync(SRC);
checkPng(buf);
copyFileSync(SRC, OUT);
// The copy must be byte for byte the file that was checked.
const copied = readFileSync(OUT);
if (!copied.equals(buf)) throw new Error('main.ts: copied entry.png differs from the checked bytes');
console.log(`main.ts: entry.png ${buf.length} bytes, 1024x1024, IEND complete`);

/** Refuse a buffer that is not a whole in-limits PNG: bad signature, wrong
 *  size, over the 1 MiB cap, or a chunk walk that never reaches a CRC-valid
 *  IEND chunk (a truncated or corrupted file fails here, not at the gate). */
function checkPng(b: Buffer): void {
  const PNG_SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  if (b.length < 8 || !b.subarray(0, 8).equals(PNG_SIG)) {
    throw new Error('main.ts: entry.png is not a PNG (bad signature)');
  }
  if (b.length > 1048576) {
    throw new Error(`main.ts: entry.png is ${b.length} bytes (max 1048576)`);
  }
  const width = b.readUInt32BE(16);
  const height = b.readUInt32BE(20);
  if (width !== 1024 || height !== 1024) {
    throw new Error(`main.ts: entry.png is ${width}x${height} (expected 1024x1024)`);
  }
  // Walk every chunk; each must fit inside the buffer, and the walk must end
  // exactly at a zero-length IEND chunk whose CRC matches its type bytes.
  let at = 8;
  let sawIend = false;
  while (at + 8 <= b.length) {
    const len = b.readUInt32BE(at);
    const type = b.toString('ascii', at + 4, at + 8);
    if (at + 12 + len > b.length) {
      throw new Error(`main.ts: entry.png is truncated inside its ${type} chunk`);
    }
    const storedCrc = b.readUInt32BE(at + 8 + len);
    if (crc32(b.subarray(at + 4, at + 8 + len)) !== storedCrc) {
      throw new Error(`main.ts: entry.png has a bad CRC in its ${type} chunk`);
    }
    at += 12 + len;
    if (type === 'IEND') {
      if (len !== 0) throw new Error('main.ts: entry.png has a non-empty IEND chunk');
      sawIend = true;
      break;
    }
  }
  if (!sawIend) throw new Error('main.ts: entry.png is truncated (no IEND chunk)');
  if (at !== b.length) throw new Error('main.ts: entry.png has trailing bytes after IEND');
}

/** CRC-32 (IEEE) over a buffer, the checksum PNG chunks carry. */
function crc32(b: Buffer): number {
  let table = (crc32 as unknown as { table?: Int32Array }).table;
  if (!table) {
    table = new Int32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      table[n] = c;
    }
    (crc32 as unknown as { table: Int32Array }).table = table;
  }
  let c = 0xffffffff;
  for (const byte of b) c = table[(c ^ byte) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
