// A QR code as rows of booleans. Byte mode, error correction M, versions 1 to 10: enough for any address of this site.
const EC = [0, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26]; // error correction codewords per block
const BLOCKS = [[], [16], [28], [44], [32, 32], [43, 43], [27, 27, 27, 27], [31, 31, 31, 31], [38, 38, 39, 39], [36, 36, 36, 37, 37], [43, 43, 43, 43, 44]];
const ALIGN = [[], [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]];

const EXP = new Uint8Array(512), LOG = new Uint8Array(256);
for (let i = 0, x = 1; i < 255; i++) { EXP[i] = EXP[i + 255] = x; LOG[x] = i; x = x << 1 ^ (x & 128 ? 285 : 0); }
const mul = (a, b) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);

function remainder(data, n) {
  let gen = [1];
  for (let i = 0; i < n; i++) gen = [...gen, 0].map((v, k) => v ^ (k ? mul(gen[k - 1], EXP[i]) : 0));
  const out = Array(n).fill(0);
  for (const byte of data) {
    const f = byte ^ out.shift();
    out.push(0);
    for (let k = 0; k < n; k++) out[k] ^= mul(gen[k + 1], f);
  }
  return out;
}

const MASKS = [(r, c) => (r + c) % 2, r => r % 2, (r, c) => c % 3, (r, c) => (r + c) % 3, (r, c) => ((r >> 1) + Math.floor(c / 3)) % 2,
  (r, c) => r * c % 2 + r * c % 3, (r, c) => (r * c % 2 + r * c % 3) % 2, (r, c) => ((r + c) % 2 + r * c % 3) % 2];

function penalty(m) {
  const n = m.length;
  let score = 0, dark = 0;
  for (const at of [(i, j) => m[i][j], (i, j) => m[j][i]]) for (let i = 0; i < n; i++) {
    let run = 0, line = '';
    for (let j = 0; j < n; j++) {
      run = j && at(i, j) === at(i, j - 1) ? run + 1 : 1;
      if (run === 5) score += 3; else if (run > 5) score++;
      line += at(i, j) ? 1 : 0;
    }
    for (const pat of ['10111010000', '00001011101']) for (let k = line.indexOf(pat); k >= 0; k = line.indexOf(pat, k + 1)) score += 40;
  }
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    if (m[i][j]) dark++;
    if (i && j && m[i][j] === m[i - 1][j] && m[i][j] === m[i][j - 1] && m[i][j] === m[i - 1][j - 1]) score += 3;
  }
  return score + 10 * Math.floor(Math.abs(20 * dark / (n * n) - 10));
}

export function qr(text) {
  const bytes = new TextEncoder().encode(text);
  const size = v => BLOCKS[v].reduce((a, b) => a + b, 0), head = v => (v < 10 ? 12 : 20);
  let v = 1;
  while (v <= 10 && 8 * size(v) < head(v) + 8 * bytes.length) v++;
  if (v > 10) throw Error('网址太长，放不进二维码');
  // Data bits, padding, blocks with their correction codewords, interleaved
  let bits = '0100' + bytes.length.toString(2).padStart(head(v) - 4, '0') + [...bytes].map(b => b.toString(2).padStart(8, '0')).join('');
  bits += '0'.repeat(Math.min(4, 8 * size(v) - bits.length));
  bits += '0'.repeat((8 - bits.length % 8) % 8);
  const data = bits.match(/.{8}/g).map(b => parseInt(b, 2));
  for (let i = 0; data.length < size(v); i++) data.push(i % 2 ? 17 : 236);
  let from = 0;
  const parts = BLOCKS[v].map(len => data.slice(from, from += len)), fix = parts.map(p => remainder(p, EC[v])), all = [];
  for (let i = 0; i < Math.max(...BLOCKS[v]); i++) for (const p of parts) if (i < p.length) all.push(p[i]);
  for (let i = 0; i < EC[v]; i++) for (const p of fix) all.push(p[i]);

  const n = 17 + 4 * v, grid = Array.from({ length: n }, () => Array(n).fill(false)), fixed = grid.map(r => r.map(() => false));
  const put = (r, c, on) => { if (r >= 0 && c >= 0 && r < n && c < n) { grid[r][c] = !!on; fixed[r][c] = true; } };
  for (let i = 0; i < n; i++) { put(6, i, i % 2 === 0); put(i, 6, i % 2 === 0); }
  for (const [r, c] of [[3, 3], [3, n - 4], [n - 4, 3]]) for (let y = -4; y <= 4; y++) for (let x = -4; x <= 4; x++) {
    const d = Math.max(Math.abs(x), Math.abs(y));
    put(r + y, c + x, d !== 2 && d !== 4);
  }
  for (const r of ALIGN[v]) for (const c of ALIGN[v]) {
    if (r === 6 && c === 6 || r === 6 && c === n - 7 || r === n - 7 && c === 6) continue;
    for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) put(r + y, c + x, Math.max(Math.abs(x), Math.abs(y)) !== 1);
  }
  const format = mask => {
    let rem = mask; // level M is 00
    for (let i = 0; i < 10; i++) rem = rem << 1 ^ (rem >> 9 ? 1335 : 0);
    const f = (mask << 10 | rem) ^ 21522, bit = i => f >> i & 1;
    for (let i = 0; i <= 5; i++) put(i, 8, bit(i));
    put(7, 8, bit(6)); put(8, 8, bit(7)); put(8, 7, bit(8));
    for (let i = 9; i < 15; i++) put(8, 14 - i, bit(i));
    for (let i = 0; i < 8; i++) put(8, n - 1 - i, bit(i));
    for (let i = 8; i < 15; i++) put(n - 15 + i, 8, bit(i));
    put(n - 8, 8, 1);
  };
  format(0);
  if (v >= 7) {
    let rem = v;
    for (let i = 0; i < 12; i++) rem = rem << 1 ^ (rem >> 11 ? 7973 : 0);
    const f = v << 12 | rem;
    for (let i = 0; i < 18; i++) { const a = n - 11 + i % 3, b = Math.floor(i / 3); put(a, b, f >> i & 1); put(b, a, f >> i & 1); }
  }
  // Codewords run up and down in columns two modules wide, right to left
  let k = 0;
  for (let right = n - 1; right > 0; right -= 2) {
    if (right === 6) right = 5;
    for (let step = 0; step < n; step++) for (const c of [right, right - 1]) {
      const r = (right + 1 & 2) === 0 ? n - 1 - step : step;
      if (fixed[r][c]) continue;
      grid[r][c] = k < 8 * all.length && !!(all[k >> 3] >> 7 - (k & 7) & 1);
      k++;
    }
  }
  const free = fixed.map(r => r.slice());
  let best = null, least = Infinity;
  MASKS.forEach((mask, i) => {
    format(i);
    const m = grid.map((row, r) => row.map((on, c) => (free[r][c] ? on : on !== (mask(r, c) === 0))));
    const score = penalty(m);
    if (score < least) { least = score; best = m; }
  });
  return best;
}
