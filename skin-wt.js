// Copied from kv-art by web/tools/sync_userskin.mjs. Change it there, then run the script again.
// Read-only access to the installed game's open resource packs (vromfs, BLK, GRP2, DxP2, DDSx).
import * as zlib from './skin-buf.js?v=skin-2';
import { pread, unpack } from './skin-buf.js?v=skin-2';

export { pread, unpack };
const cstr = (b, at) => b.toString('utf8', at, b.indexOf(0, at));

// ---- vromfs ----
export function vromfs(raw) {
  const { Buffer } = zlib;
  const magic = raw.toString('latin1', 0, 4), size = raw.readUInt32LE(8), flags = raw.readUInt32LE(12);
  const packed = flags & 0x3fffffff, base = 16 + (magic === 'VRFx' ? raw.readUInt16LE(16) : 0);
  let body = raw.subarray(base, base + (packed || size));
  if (packed) {
    if (flags & 0x40000000) {
      body = Buffer.from(body);
      const mask = [0xaa55aa55, 0xf00ff00f, 0xaa55aa55, 0x12481248], n = body.length >> 2;
      for (let i = 0; i < 4; i++) for (const w of [i, n - 1 - i])
        body.writeUInt32LE((body.readUInt32LE(w * 4) ^ mask[i]) >>> 0, w * 4);
      body = zlib.zstdDecompressSync(body);
    } else body = zlib.inflateSync(body);
  }
  const names = body.readUInt32LE(0), n = body.readUInt32LE(4), recs = body.readUInt32LE(16);
  const dir = new Map();
  for (let i = 0; i < n; i++) {
    const at = Number(body.readBigUInt64LE(names + i * 8));
    // The shared name table is the only entry whose name is not text.
    const name = body[at] === 0xff ? '\xff?nm' : cstr(body, at).toLowerCase();
    const off = body.readUInt32LE(recs + i * 16), len = body.readUInt32LE(recs + i * 16 + 4);
    dir.set(name, body.subarray(off, off + len));
  }
  return dir;
}

// ---- binary BLK ----
function reader(b) {
  let p = 0;
  return {
    var() { let v = 0, s = 0, c; do { c = b[p++]; v += (c & 127) * 2 ** s; s += 7; } while (c > 127); return v; },
    take(n) { p += n; return b.subarray(p - n, p); },
  };
}
function nameTable(r) {
  const n = r.var();
  if (!n) return [];
  const t = r.take(r.var()), out = [];
  for (let i = 0, at = 0; i < n; i++) { const e = t.indexOf(0, at); out.push(t.toString('utf8', at, e)); at = e + 1; }
  return out;
}
/** Decoded block: { name, p: [[key, value]...], b: [blocks...] }. */
export class Blk {
  constructor(name) { this.name = name; this.p = []; this.b = []; }
  get(key) { return this.p.find(([k]) => k.toLowerCase() === key.toLowerCase())?.[1]; }
  all(key) { return this.p.filter(([k]) => k.toLowerCase() === key.toLowerCase()).map(([, v]) => v); }
  block(name) { return this.b.find(x => x.name.toLowerCase() === name.toLowerCase()); }
  blocks(name) { return this.b.filter(x => x.name.toLowerCase() === name.toLowerCase()); }
  *walk() { yield this; for (const x of this.b) yield* x.walk(); }
  text(ind = '') {
    return this.p.map(([k, v]) => ind + k + '=' + JSON.stringify(v) + '\n').join('')
      + this.b.map(x => ind + x.name + '{\n' + x.text(ind + '  ') + ind + '}\n').join('');
  }
}
export function sharedNames(dir) {
  const e = dir.get('\xff?nm');
  if (!e) return { pool: [], dict: undefined };
  const dict = dir.get(e.toString('hex', 8, 40) + '.dict');
  return { pool: nameTable(reader(zlib.zstdDecompressSync(e.subarray(40)))), dict };
}
export function blk(data, shared = { pool: [] }) {
  const fmt = data[0];
  let src = data.subarray(1);
  if (fmt === 2) src = zlib.zstdDecompressSync(src.subarray(3, 3 + (data.readUInt32LE(0) >>> 8))).subarray(1);
  if (fmt === 4) src = zlib.zstdDecompressSync(src);
  if (fmt === 5) src = zlib.zstdDecompressSync(src, { dictionary: shared.dict });
  if (!(fmt >= 1 && fmt <= 6)) throw Error('BLK format ' + fmt);
  const pool = fmt >= 3 && fmt <= 5 ? shared.pool : [], dedup = fmt === 6;
  const r = reader(src), local = nameTable(r), nm = i => i < pool.length ? pool[i] : local[i - pool.length];
  const nb = r.var(), np = r.var(), blob = r.take(r.var()), par = r.take(np * 8);
  const f = (at, n) => Array.from({ length: n }, (_, i) => blob.readFloatLE(at + i * 4));
  const val = i => {
    const t = par[i * 8 + 3], v = par.readUInt32LE(i * 8 + 4);
    switch (t) {
      case 1: return v >>> 31 ? nm(v & 0x7fffffff) : cstr(blob, v);
      case 2: return v | 0;
      case 3: return par.readFloatLE(i * 8 + 4);
      case 4: return f(v, 2);
      case 5: return f(v, 3);
      case 6: return f(v, 4);
      case 7: return [blob.readInt32LE(v), blob.readInt32LE(v + 4)];
      case 8: return [0, 4, 8].map(k => blob.readInt32LE(v + k));
      case 9: return !!v;
      case 10: return '#' + v.toString(16).padStart(8, '0');
      case 11: return f(v, 12);
      default: return null;
    }
  };
  const list = [], info = [];
  let run = 0;
  for (let i = 0; i < nb; i++) {
    const id = r.var(), n = r.var(), kids = r.var(), first = kids ? r.var() : 0;
    let start = run;
    if (dedup) start = n ? r.var() : 0; else run += n;
    const b = new Blk(id ? nm(id - 1) : '');
    for (let k = 0; k < n; k++) b.p.push([nm(par.readUIntLE((start + k) * 8, 3)), val(start + k)]);
    list.push(b); info.push([first, kids]);
  }
  info.forEach(([first, kids], i) => { list[i].b = list.slice(first, first + kids); });
  return list[0] || new Blk('');
}

// ---- GRP2 ----
export const CLASS = { model: 0xb4b7d9c4, skeleton: 0x56f81b6d, char: 0xa6f87a9b, tree: 0x8f2a701a, clip: 0x40c586f9 };
function head(file, magic, field) {
  const h = pread(file, 0, 16);
  if (h.toString('latin1', 0, 4) !== magic) throw Error('magic of ' + file);
  return [file, pread(file, 0, 16 + h.readUInt32LE(field))];
}
export function grp(file) {
  const [fd, d] = head(file, 'GRP2', 8);
  const u = at => d.readUInt32LE(at), names = u(16), recs = u(32), n = u(36), out = [];
  let next = u(12) + 16;
  for (let i = n - 1; i >= 0; i--) {
    const r = recs + i * 12, start = u(r + 4);
    out.push({ name: cstr(d, u(names + 4 * d.readUInt16LE(r + 8))), cls: u(r), start, size: next - start, fd, file });
    next = start;
  }
  return out.reverse();
}

// ---- DxP2 / DDSx ----
export function dxp(file) {
  const [fd, all] = head(file, 'DxP2', 12);
  const n = all.readUInt32LE(8), d = all.subarray(16), u = at => d.readUInt32LE(at), out = [];
  const names = u(0), heads = u(16), recs = u(32);
  for (let i = 0; i < n; i++) {
    const h = d.subarray(heads + i * 32, heads + i * 32 + 32);
    const raw = h.readUInt32LE(24), size = u(recs + i * 24 + 16);
    if (!raw || !size) continue;
    out.push({
      name: cstr(d, Number(d.readBigUInt64LE(names + i * 8))).replace(/\*$/, '').toLowerCase(), fd, file,
      at: u(recs + i * 24 + 12), size, raw, packed: h.readUInt32LE(28), fmt: h.readUInt32LE(4), flags: h.readUInt32LE(8),
      w: h.readUInt16LE(12), h: h.readUInt16LE(14), levels: h[16], hqLevels: h[17], depth: h.readUInt16LE(18), bpp: h.readUInt16LE(20),
      shift: h[23] & 15,
    });
  }
  return out;
}
/** The largest level: { w, h, data }. Smaller ones are left to the renderer. */
export function top(t) {
  const src = pread(t.fd, t.at, t.size), c = (t.flags >>> 29) & 7;
  const raw = c === 1 ? unpack(1, src, t.raw) : c === 3 ? unpack(3, src, t.raw) : c === 4 ? unpack(2, src, t.raw)
    : c === 0 ? src : (() => { throw Error('DDSx compression ' + c); })();
  const n = t.shift ? (Math.max(t.w >> 2, 1) * Math.max(t.h >> 2, 1)) << t.shift : t.w * t.h * t.bpp / 8;
  // With reversed order the largest level is the last one, except that packs with generated levels hold only that level.
  const at = t.flags & 0x40000 && !(t.flags & 0x6000) ? raw.length - n : 0;
  return { w: t.w, h: t.h, data: raw.subarray(at, at + n) };
}
export const fourcc = v => { const s = String.fromCharCode(v & 255, (v >> 8) & 255, (v >> 16) & 255, v >>> 24); return /^[\w]{4}$/.test(s) ? s : String(v); };
