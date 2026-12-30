import { readdirSync, readFileSync, writeFileSync } from "node:fs";

// Last-Line Deduper: keep each distinct line's last occurrence, in the
// order those last occurrences appear. Byte-exact, LF is the only break.
// Scan backwards: the first sighting from the end is the last occurrence.
// Open-addressing table of (offset,length); FNV-1a over every byte, and a
// full byte compare on every candidate, so hash collisions (the examples
// plant 32-bit ones) can never merge distinct lines.
const argIn = process.argv[2];
const argOut = process.argv[3];
const name = argIn ? "" : readdirSync("/input")[0];
const buf = readFileSync(argIn ?? `/input/${name}`);

let cap = 1024;
while (cap < buf.length / 8) cap <<= 1;
let off = new Int32Array(cap).fill(-1);
let len = new Int32Array(cap);
let mask = cap - 1;
let keptOff = new Int32Array(cap);
let keptLen = new Int32Array(cap);
let nk = 0;

function hash(start: number, end: number): number {
  let h = 2166136261;
  for (let p = start; p < end; p++) {
    h ^= buf[p];
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function grow(): void {
  const oldOff = off, oldLen = len;
  cap <<= 1;
  mask = cap - 1;
  off = new Int32Array(cap).fill(-1);
  len = new Int32Array(cap);
  const nOff = new Int32Array(cap), nLen = new Int32Array(cap);
  nOff.set(keptOff.subarray(0, nk));
  nLen.set(keptLen.subarray(0, nk));
  keptOff = nOff; keptLen = nLen;
  for (let i = 0; i < oldOff.length; i++) {
    const o = oldOff[i];
    if (o === -1) continue;
    const l = oldLen[i];
    let idx = hash(o, o + l) & mask;
    while (off[idx] !== -1) idx = (idx + 1) & mask;
    off[idx] = o; len[idx] = l;
  }
}

// Position of the LF ending the current line; a missing final LF is
// treated as a virtual one past the end, an empty file has no lines.
let end = buf.length === 0 ? -1 : buf[buf.length - 1] === 10 ? buf.length - 1 : buf.length;
while (end >= 0) {
  // end === 0 is a leading (or sole) empty line: start is 0, not a search
  // (lastIndexOf with byteOffset -1 would wrap to the end of the buffer).
  const start = end === 0 ? 0 : buf.lastIndexOf(10, end - 1) + 1;
  const l = end - start;
  let idx = hash(start, end) & mask;
  for (;;) {
    const o = off[idx];
    if (o === -1) {
      off[idx] = start; len[idx] = l;
      keptOff[nk] = start; keptLen[nk] = l; nk++;
      if (nk * 10 > cap * 7) grow();
      break;
    }
    if (len[idx] === l) {
      let eq = true;
      for (let i = 0; i < l; i++) if (buf[o + i] !== buf[start + i]) { eq = false; break; }
      if (eq) break;
    }
    idx = (idx + 1) & mask;
  }
  end = start - 1;
}

let total = 0;
for (let i = 0; i < nk; i++) total += keptLen[i] + 1;
const out = Buffer.allocUnsafe(total);
let w = 0;
for (let i = nk - 1; i >= 0; i--) {
  buf.copy(out, w, keptOff[i], keptOff[i] + keptLen[i]);
  w += keptLen[i];
  out[w++] = 10;
}
writeFileSync(argOut ?? `/output/${name.replace(/\.in$/, ".out")}`, out);
