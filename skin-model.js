// Copied from kv-art by web/tools/sync_userskin.mjs. Change it there, then run the script again.
// Dagor dynamic models with materials, texture coordinates and skins, plus the bind pose of a skeleton.
// The layout follows prog/engine/shaders/{matVdataLoad,dynSceneRes,shSkinnedMesh}.cpp of the public DagorEngine source.
import * as zlib from './skin-buf.js?v=skin-2';
import { pread, unpack } from './skin-wt.js?v=skin-2';

export const USAGE = ['pos', 'norm', 'color', 'tc', 'light', 'extra'];
const HALF = new Float32Array(65536);
for (let i = 0; i < 65536; i++) {
  const s = i >> 15 ? -1 : 1, e = (i >> 10) & 31, m = i & 1023;
  HALF[i] = s * (e === 0 ? m * 2 ** -24 : e === 31 ? (m ? NaN : Infinity) : (1 + m / 1024) * 2 ** (e - 15));
}
// type >> 16 -> [bytes, components, read(buffer, at, component)]
const f32 = (b, a, i) => b.readFloatLE(a + 4 * i), s16 = (b, a, i) => b.readInt16LE(a + 2 * i);
const u16 = (b, a, i) => b.readUInt16LE(a + 2 * i), sn = (v, n) => Math.max((v << (32 - n) >> (32 - n)) / (2 ** (n - 1) - 1), -1);
export const TYPES = {
  0: [4, 1, f32], 1: [8, 2, f32], 2: [12, 3, f32], 3: [16, 4, f32],
  4: [4, 4, (b, a, i) => b[a + [2, 1, 0, 3][i]] / 255], 5: [4, 4, (b, a, i) => b[a + i]],
  6: [4, 2, s16], 7: [8, 4, s16], 9: [4, 2, (b, a, i) => s16(b, a, i) / 32767], 10: [8, 4, (b, a, i) => s16(b, a, i) / 32767],
  11: [4, 2, (b, a, i) => u16(b, a, i) / 65535], 12: [8, 4, (b, a, i) => u16(b, a, i) / 65535],
  13: [4, 3, (b, a, i) => (b.readUInt32LE(a) >>> (10 * i)) & 1023], 14: [4, 3, (b, a, i) => sn((b.readUInt32LE(a) >>> (10 * i)) & 1023, 10)],
  15: [4, 2, (b, a, i) => HALF[u16(b, a, i)]], 16: [8, 4, (b, a, i) => HALF[u16(b, a, i)]],
};

class Cursor {
  constructor(b) { this.b = b; this.p = 0; }
  take(n) { if (n < 0 || this.p + n > this.b.length) throw Error('model: short data'); this.p += n; return this.b.subarray(this.p - n, this.p); }
  u32() { return this.take(4).readUInt32LE(0); }
}
const u32 = (b, at) => b.readUInt32LE(at);
const text = (b, at) => b.toString('utf8', at, b.indexOf(0, at));
const tab = (b, at) => [u32(b, at), u32(b, at + 4)];

/** One decompressed ShaderMatVdata: vertex and index buffers with their declarations. */
function vdata(c) {
  const h = c.take(16), nv = u32(h, 8), hdr = u32(h, 12);
  if (u32(h, 0) !== 0xffffffff) c.take(u32(c.b, c.p) + 4);
  let raw;
  if (((hdr & 0xe0000000) >>> 0) === 0xc0000000) {
    const tag = c.u32(), body = c.take(tag & 0xffffff);
    raw = tag >>> 24 === 0x40 ? unpack(1, body, 0) : tag >>> 24 === 0x60 ? unpack(2, body, 0) : unpack(3, body.subarray(4), u32(body, 0));
  } else if (hdr < 0x1000000) {
    // Small models keep the header and the buffers as they are.
    const head = c.b.subarray(c.p, c.p + hdr), [at, k] = tab(head, 16);
    let n = hdr;
    for (let i = 0; i < k; i++) { const d = at + i * 32, f = u32(head, d + 12); n += u32(head, d) * head[d + 4] + (f & 0x200 ? (u32(head, d + 4) >>> 8) | ((head[d + 11] >> 4) << 24) : u32(head, d + 8) & 0xfffffff); }
    raw = c.take(n);
  } else throw Error('model: vertex data compression ' + (hdr >>> 0).toString(16));
  const size = hdr & 0x1fffffff, [vd, n] = tab(raw, 16), out = [];
  if (n !== nv) throw Error('model: vertex buffer count');
  let p = size;
  for (let i = 0; i < n; i++) {
    const d = vd + i * 32, vertices = u32(raw, d), stride = raw[d + 4], flags = u32(raw, d + 12), idx = u32(raw, d + 8) & 0xfffffff;
    const packed = flags & 0x200 ? (u32(raw, d + 4) >>> 8) | ((raw[d + 11] >> 4) << 24) : 0;
    const [at, m] = tab(raw, d + 16), decl = {};
    let o = 0;
    for (let k = 0; k < m; k++) {
      const t = u32(raw, at + k * 12) >>> 16, use = USAGE[u32(raw, at + k * 12 + 4)] + raw.readInt16LE(at + k * 12 + 8);
      if (!TYPES[t]) throw Error('model: vertex type ' + t);
      decl[use] = { t, at: o }; o += TYPES[t][0];
    }
    if (o !== stride) throw Error('model: stride ' + stride + ' for ' + JSON.stringify(decl));
    const vb = raw.subarray(p, p += vertices * stride), ib = raw.subarray(p, p += packed || idx);
    out.push({ vertices, stride, flags, decl, vb, ib, packed, idx });
  }
  return out;
}
/** Triangle list of a buffer (meshoptimizer index sequence when packed). */
function indices(v) {
  if (v.index) return v.index;
  const wide = v.flags & 1, n = v.idx / (wide ? 4 : 2), out = new Uint32Array(n);
  if (!v.packed) { for (let i = 0; i < n; i++) out[i] = wide ? v.ib.readUInt32LE(i * 4) : v.ib.readUInt16LE(i * 2); return v.index = out; }
  const b = v.ib, last = [0, 0], end = b.length - 4;
  let p = 1, i = 0;
  while (p < end && i < n) {
    let x = 0, s = 0, c;
    do { c = b[p++]; x += (c & 127) * 2 ** s; s += 7; } while (c > 127);
    const k = x & 1, d = Math.floor(x / 4), delta = x & 2 ? ~d : d;
    last[k] = (last[k] + delta) >>> 0;
    out[i++] = last[k];
  }
  if (i !== n) throw Error('model: index count ' + i + '/' + n);
  return v.index = out;
}
function shaderMesh(b, at = 0) {
  const [e, n] = tab(b, at), stage = [...Array(8)].map((_, i) => b.readUInt16LE(at + 16 + i * 2)), modern = u32(b, at + 32) >>> 31;
  const count = modern ? Math.max(n, ...stage) : n + u32(b, at + 20), out = [];
  for (let i = 0; i < count; i++) {
    const o = e + i * 48;
    out.push({ mat: u32(b, o + 8), buf: u32(b, o + 16), sv: u32(b, o + 28), numv: u32(b, o + 32), si: u32(b, o + 36), numf: u32(b, o + 40), base: u32(b, o + 44),
      stage: modern ? stage.findIndex(s => i < s) : i < n ? 0 : 4 });
  }
  return out;
}

export function parse(res) {
  const c = new Cursor(res), size = c.u32();
  void size;
  return c;
}

/** { lods: [{ rigids: [{ node, name, elems }], skins: [...] }], rigid, skin, names } */
export function dynModel(res) {
  // Resources start with the size of the LOD table, then tex/mat/vdata/header counts.
  const c = new Cursor(res), size = c.u32(), rigid = vdata(c), info = c.take(size);
  const [lo, nl] = tab(info, 0);
  let bbox = [0, 4, 8, 12, 16, 20].map(k => info.readFloatLE(16 + k)), bias = [0, 0, 0], scale = [1, 1, 1];
  if (bbox[0] > bbox[3] || bbox[1] > bbox[4] || bbox[2] > bbox[5]) {
    bbox = [...bbox.slice(3), ...bbox.slice(0, 3)];
    bias = [40, 44, 48].map(k => info.readFloatLE(k)); scale = [56, 60, 64].map(k => info.readFloatLE(k));
  }
  const nameRes = c.take(c.u32()), [np, nn] = tab(nameRes, 0), [ip, ni] = tab(nameRes, 16), names = [];
  for (let i = 0; i < Math.min(nn, ni); i++) names[nameRes.readUInt16LE(ip + i * 2)] = text(nameRes, Number(nameRes.readBigUInt64LE(np + i * 8)));
  const lods = [];
  for (let l = 0; l < nl; l++) {
    const head = c.take(u32(info, lo + l * 16)), [ro, nr] = tab(head, 0), [so, ns] = tab(head, 16), rigids = [];
    for (let i = 0; i < nr; i++) {
      const o = ro + i * 32, mesh = c.take(u32(head, o)), node = head.readInt32LE(o + 24);
      rigids.push({ node, name: names[node], elems: shaderMesh(mesh) });
    }
    lods.push({ rigids, skinSizes: [...Array(ns)].map((_, i) => u32(head, so + i * 8)), skins: [], range: info.readFloatLE(lo + l * 16 + 8) });
  }
  let skin = [];
  if (lods.some(l => l.skinSizes.length)) {
    const count = c.u32(); c.u32();
    if (count) { c.u32(); c.take(c.u32()); }
    skin = vdata(c);
    const z = new Cursor(zlib.inflateSync(c.b.subarray(c.p)));
    for (const l of lods) {
      const n = l.skinSizes.length, nodes = [...Array(n)].map(() => z.u32()), sizes = [...Array(n)].map(() => { const v = z.u32(); z.u32(); return v & 0x3fffffff; });
      for (let i = 0; i < n; i++) {
        if (!sizes[i]) continue;
        const b = z.take(sizes[i]), [bt, nb] = tab(b, 0), [mt, nm] = tab(b, 16), bn = u32(b, 32), sm = u32(b, 40);
        const bones = [...Array(nb)].map((_, k) => ({ node: b.readInt16LE(bn + k * 2), name: names[b.readInt16LE(bn + k * 2)], tm: [...Array(12)].map((_, j) => b.readFloatLE(bt + k * 48 + j * 4)) }));
        const mats = [...Array(nm)].map((_, k) => { const [x, m] = tab(b, mt + k * 16); return { mat: u32(b, sm + k * 8), map: [...Array(m)].map((_, j) => b.readInt16LE(x + j * 2)) }; });
        l.skins.push({ node: nodes[i], name: names[nodes[i]], bones, mats, elems: shaderMesh(b, 56) });
      }
    }
  }
  return { lods, rigid, skin, names, bbox, bias, scale };
}

/** Skeleton: Map lower-case node name -> { name, parent, tm, wtm } with column-major 3x4 matrices (12 floats). */
export function skeleton(res) {
  const n0 = u32(res, 4), n = n0 & 0x7fffffff, out = new Map();
  let b = res.subarray(8);
  if (n0 >>> 31) {
    const tag = u32(b, 0), body = b.subarray(4, 4 + (tag & 0xffffff));
    b = tag >>> 24 === 0x40 ? unpack(1, body, 0) : unpack(3, body.subarray(4), u32(body, 0));
  }
  const mat = at => [0, 1, 2, 3].flatMap(k => [0, 1, 2].map(j => b.readFloatLE(at + k * 16 + j * 4)));
  const list = [];
  for (let i = 0; i < n; i++) {
    const o = i * 160, p = u32(b, o + 144);
    list.push({ name: text(b, Number(b.readBigUInt64LE(o + 152))), tm: mat(o), wtm: mat(o + 64), parent: p === 0xffffffff ? -1 : p / 160 });
  }
  for (const x of list) out.set(x.name.toLowerCase(), { ...x, parent: list[x.parent] && x.parent !== list.indexOf(x) ? list[x.parent].name.toLowerCase() : null });
  return out;
}
export const load = e => pread(e.fd, e.start, e.size);

/** Vertices used by one draw: { n, index, pos0, norm0, tc0, ... } in model space. */
export function geometry(m, bufs, e) {
  const v = bufs[e.buf], idx = indices(v), first = e.si, count = e.numf * 3, index = new Uint32Array(count);
  let lo = 0xffffffff, hi = 0;
  for (let i = 0; i < count; i++) { const k = idx[first + i]; if (k < lo) lo = k; if (k > hi) hi = k; }
  const n = hi - lo + 1, from = lo + e.base, out = { index, n };
  if (from + n > v.vertices) throw Error('model: vertex range');
  const used = new Uint8Array(n);
  for (let i = 0; i < count; i++) used[index[i] = idx[first + i] - lo] = 1;
  const b = v.vb, view = new DataView(b.buffer, b.byteOffset, b.length), S = v.stride;
  for (const [key, { t, at }] of Object.entries(v.decl)) {
    const [, comps, read] = TYPES[t], a = new Float32Array(n * comps);
    let o = from * S + at;
    if (t === 10) for (let i = 0; i < n; i++, o += S) { a[i * 4] = view.getInt16(o, true) / 32767; a[i * 4 + 1] = view.getInt16(o + 2, true) / 32767; a[i * 4 + 2] = view.getInt16(o + 4, true) / 32767; a[i * 4 + 3] = view.getInt16(o + 6, true) / 32767; }
    else if (t === 4) for (let i = 0; i < n; i++, o += S) { a[i * 4] = b[o + 2] / 255; a[i * 4 + 1] = b[o + 1] / 255; a[i * 4 + 2] = b[o] / 255; a[i * 4 + 3] = b[o + 3] / 255; }
    else if (t === 6) for (let i = 0; i < n; i++, o += S) { a[i * 2] = view.getInt16(o, true); a[i * 2 + 1] = view.getInt16(o + 2, true); }
    else for (let i = 0; i < n; i++, o += S) for (let j = 0; j < comps; j++) a[i * comps + j] = read(b, o, j);
    out[key] = { a, comps, t };
  }
  // Other draws own the unused vertices in between; park them so that they do not count for sizes.
  for (let i = 0, k = index[0] * out.pos0.comps, a = out.pos0.a, c = out.pos0.comps; i < n; i++) if (!used[i]) for (let j = 0; j < c; j++) a[i * c + j] = a[k + j];
  const p = out.pos0;
  if (p.t === 10 || p.t === 7) {
    const s = p.t === 7 ? 1 / 32767 : 1, a = p.a;
    for (let i = 0; i < n; i++) for (let j = 0; j < 3; j++) a[i * p.comps + j] = a[i * p.comps + j] * s * m.scale[j] + m.bias[j];
  }
  return out;
}
