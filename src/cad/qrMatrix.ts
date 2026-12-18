/**
 * Standards-compliant ISO/IEC 18004 QR Code Matrix Generator (Byte mode, ECC Level L, Versions 1–4).
 * Produces real phone-scannable 2D boolean modules for 3D-printed QR plaques with zero external deps.
 */

// Galois Field GF(256) with primitive polynomial 0x11D
const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255];
})();

function gfMul(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGeneratorPoly(degree: number): Uint8Array {
  let poly = new Uint8Array([1]);
  for (let i = 0; i < degree; i++) {
    const next = new Uint8Array(poly.length + 1);
    const factor = GF_EXP[i];
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], factor);
    }
    poly = next;
  }
  return poly;
}

function rsComputeEcc(data: Uint8Array, eccLen: number): Uint8Array {
  const gen = rsGeneratorPoly(eccLen);
  const res = new Uint8Array(eccLen);
  for (let i = 0; i < data.length; i++) {
    const factor = data[i] ^ res[0];
    for (let j = 0; j < eccLen - 1; j++) res[j] = res[j + 1];
    res[eccLen - 1] = 0;
    for (let j = 0; j < eccLen; j++) {
      res[j] ^= gfMul(gen[j + 1], factor);
    }
  }
  return res;
}

interface QrVersionSpec {
  version: number;
  size: number;
  dataCodewords: number;
  eccCodewords: number;
  alignPos: number[];
}

// Single-block ECC-L specs for Versions 1–4 (holds up to 78 UTF-8 bytes cleanly)
const QR_SPECS: QrVersionSpec[] = [
  { version: 1, size: 21, dataCodewords: 19, eccCodewords: 7, alignPos: [] },
  { version: 2, size: 25, dataCodewords: 34, eccCodewords: 10, alignPos: [6, 18] },
  { version: 3, size: 29, dataCodewords: 55, eccCodewords: 15, alignPos: [6, 22] },
  { version: 4, size: 33, dataCodewords: 80, eccCodewords: 20, alignPos: [6, 26] },
];

export function generateQrMatrix(rawText: string): boolean[][] {
  const clean = (rawText || 'https://benchcraft.cloud').trim().slice(0, 76);
  const bytes = new TextEncoder().encode(clean);
  const spec =
    QR_SPECS.find((s) => bytes.length + 2 <= s.dataCodewords) || QR_SPECS[QR_SPECS.length - 1];
  const payload = bytes.slice(0, spec.dataCodewords - 2);

  // 1. Encode bit stream: Mode 0100 (Byte), 8-bit length, payload, terminator, pad
  const bits: number[] = [];
  const pushBits = (val: number, len: number) => {
    for (let i = len - 1; i >= 0; i--) bits.push((val >> i) & 1);
  };
  pushBits(0b0100, 4);
  pushBits(payload.length, 8);
  for (const b of payload) pushBits(b, 8);
  const maxBits = spec.dataCodewords * 8;
  pushBits(0, Math.min(4, maxBits - bits.length));
  while (bits.length % 8 !== 0) bits.push(0);
  const data = new Uint8Array(spec.dataCodewords);
  for (let i = 0; i < bits.length / 8; i++) {
    let v = 0;
    for (let b = 0; b < 8; b++) v = (v << 1) | bits[i * 8 + b];
    data[i] = v;
  }
  let padIdx = bits.length / 8;
  let toggle = true;
  while (padIdx < spec.dataCodewords) {
    data[padIdx++] = toggle ? 0xec : 0x11;
    toggle = !toggle;
  }

  const ecc = rsComputeEcc(data, spec.eccCodewords);
  const codewords = new Uint8Array(data.length + ecc.length);
  codewords.set(data, 0);
  codewords.set(ecc, data.length);

  // 2. Build module matrix & function-module mask
  const n = spec.size;
  const mat: boolean[][] = Array.from({ length: n }, () => Array(n).fill(false));
  const isFunc: boolean[][] = Array.from({ length: n }, () => Array(n).fill(false));

  const setFunc = (r: number, c: number, val: boolean) => {
    if (r < 0 || c < 0 || r >= n || c >= n) return;
    mat[r][c] = val;
    isFunc[r][c] = true;
  };

  // Finder patterns + separators
  const drawFinder = (tr: number, tc: number) => {
    for (let dr = -1; dr <= 7; dr++) {
      for (let dc = -1; dc <= 7; dc++) {
        const r = tr + dr;
        const c = tc + dc;
        if (r < 0 || c < 0 || r >= n || c >= n) continue;
        const inBorder = dr === 0 || dr === 6 || dc === 0 || dc === 6;
        const inCenter = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
        const outside = dr === -1 || dr === 7 || dc === -1 || dc === 7;
        setFunc(r, c, !outside && (inBorder || inCenter));
      }
    }
  };
  drawFinder(0, 0);
  drawFinder(0, n - 7);
  drawFinder(n - 7, 0);

  // Timing patterns
  for (let i = 8; i < n - 8; i++) {
    setFunc(6, i, i % 2 === 0);
    setFunc(i, 6, i % 2 === 0);
  }

  // Alignment patterns
  if (spec.alignPos.length > 0) {
    const pos = spec.alignPos;
    for (const r0 of pos) {
      for (const c0 of pos) {
        if ((r0 === 6 && c0 === 6) || (r0 === 6 && c0 === n - 7) || (r0 === n - 7 && c0 === 6)) {
          continue;
        }
        for (let dr = -2; dr <= 2; dr++) {
          for (let dc = -2; dc <= 2; dc++) {
            const dist = Math.max(Math.abs(dr), Math.abs(dc));
            setFunc(r0 + dr, c0 + dc, dist !== 1);
          }
        }
      }
    }
  }

  // Dark module & reserve format info strips
  setFunc(n - 8, 8, true);
  for (let i = 0; i <= 8; i++) {
    if (!isFunc[8][i]) setFunc(8, i, false);
    if (!isFunc[i][8]) setFunc(i, 8, false);
  }
  for (let i = n - 8; i < n; i++) {
    if (!isFunc[8][i]) setFunc(8, i, false);
    if (!isFunc[i][8]) setFunc(i, 8, false);
  }

  // 3. Place data + ECC bits in standard upward/downward zigzag
  let bitIdx = 0;
  const totalBits = codewords.length * 8;
  for (let right = n - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    const upward = ((n - 1 - right) / 2) % 2 === 0;
    for (let vert = 0; vert < n; vert++) {
      const r = upward ? n - 1 - vert : vert;
      for (let j = 0; j < 2; j++) {
        const c = right - j;
        if (isFunc[r][c]) continue;
        let bit = false;
        if (bitIdx < totalBits) {
          bit = ((codewords[bitIdx >> 3] >> (7 - (bitIdx & 7))) & 1) === 1;
        }
        bitIdx++;
        // Apply Mask Pattern 0: (r + c) % 2 === 0
        mat[r][c] = (r + c) % 2 === 0 ? !bit : bit;
      }
    }
  }

  // 4. Write Format Bits for ECC-L (01) + Mask 0 (000) -> BCH(15,5) XOR 0x5412 = 0x77C4
  const fmtBits = 0x77c4;
  for (let i = 0; i <= 5; i++) mat[8][i] = ((fmtBits >> (14 - i)) & 1) === 1;
  mat[8][7] = ((fmtBits >> 8) & 1) === 1;
  mat[8][8] = ((fmtBits >> 7) & 1) === 1;
  mat[7][8] = ((fmtBits >> 6) & 1) === 1;
  for (let i = 9; i < 15; i++) mat[14 - i][8] = ((fmtBits >> (14 - i)) & 1) === 1;
  for (let i = 0; i < 8; i++) mat[8][n - 1 - i] = ((fmtBits >> i) & 1) === 1;
  for (let i = 8; i < 15; i++) mat[n - 15 + i][8] = ((fmtBits >> i) & 1) === 1;

  return mat;
}
