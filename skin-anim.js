// Copied from kv-art by web/tools/sync_userskin.mjs. Change it there, then run the script again.
// Animation clips (a2d) and animation trees, used to lower the landing gear.
import { Buffer, bytesOf, pread, unpack } from './skin-buf.js?v=skin-2';
import { Blk } from './skin-wt.js?v=skin-2';

/* skin_acl.wasm is the decoder of the Animation Compression Library (@nfrechette/acl 1.1.0), called directly. Its licence:
MIT License

Copyright (c) 2019 Nicholas Frechette

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
*/
let acl = null;
export async function ready() {
  acl ||= (await WebAssembly.instantiate(await bytesOf('skin_acl.wasm'), { env: { emscripten_notify_memory_growth() {} },
    wasi_snapshot_preview1: { fd_close: () => 0, fd_seek: () => 0, fd_write: () => 0, proc_exit() {} } })).instance.exports;
  acl._initialize?.();
}

const cstr = (b, a) => b.toString('utf8', a, b.indexOf(0, a));

/** The settings block inside an animation tree resource ('ac2'). */
export function tree(res) {
  if (res.toString('latin1', 0, 4) !== '\0ac2') throw Error('animation tree version');
  const b = res.subarray(8), u = a => b.readUInt32LE(a), nm = u(32), names = [];
  for (let i = 0, at = u(nm), n = u(nm + 4); i < n; i++) names.push(cstr(b, Number(b.readBigUInt64LE(at + i * 8))));
  const f = (a, n) => Array.from({ length: n }, (_, i) => b.readFloatLE(nm + a + i * 4));
  const read = at => {
    const id = b.readInt32LE(at + 40), o = new Blk(names[id] || '');
    for (let i = 0, p = u(at), n = u(at + 4); i < n; i++) {
      const q = p + i * 8, t = b.readUInt16LE(q + 6), v = b.readInt32LE(q);
      o.p.push([names[b.readUInt16LE(q + 4)], t === 1 ? cstr(b, nm + v) : t === 2 ? v : t === 3 ? b.readFloatLE(q) : t === 9 ? !!b[q] : t === 4 ? f(v, 2) : t === 5 ? f(v, 3) : t === 6 ? f(v, 4) : v]);
    }
    for (let i = 0, p = u(at + 16), n = u(at + 20); i < n; i++) o.b.push(read(p + i * 48));
    return o;
  };
  return read(0);
}

/** A clip: names of its nodes, note labels (ticks, 15360 per second) and a sampler of local transforms. */
export function clip(e) {
  const res = pread(e.file, e.start, e.size), tag = res.readUInt32LE(0), body = res.subarray(4, 4 + (tag & 0xffffff));
  const o = tag >>> 24 === 0x40 ? unpack(1, body, 0) : tag >>> 24 === 0x80 ? unpack(3, body.subarray(4), body.readUInt32LE(0)) : body;
  if (o.toString('latin1', 0, 4) !== 'ANIM' || o.readUInt32LE(4) !== 0x300) throw Error('clip version');
  const n = o.readUInt32LE(12), d = o.subarray(16, 16 + n), h = o.subarray(16 + n), q = a => Number(d.readBigUInt64LE(a));
  const labels = {}, tracks = new Map();
  for (let i = 0, a = h.readUInt32LE(48), k = h.readUInt32LE(52); i < k; i++) labels[cstr(d, q(a + i * 16)).toLowerCase()] = d.readInt32LE(a + i * 16 + 8);
  if (!h.readUInt32LE(20)) throw Error('clip without rotations');
  const c = h.readUInt32LE(16), at = q(c), ids = q(c + 8), count = d.readUInt32LE(c + 16), nm = q(c + 32);
  for (let i = 0; i < count; i++) tracks.set(cstr(d, q(nm + i * 8)).toLowerCase(), d.readUInt16LE(ids + i * 2));
  const bytes = Buffer.from(d.subarray(at, at + d.readUInt32LE(at)));
  const sample = ticks => {
    const size = bytes.readUInt32LE(16) * 48, raw = acl.malloc(bytes.length + size + 64), from = (raw + 15) & ~15, to = (from + bytes.length + 15) & ~15;
    try {
      new Uint8Array(acl.memory.buffer).set(bytes, from);
      if (acl.decompress_tracks(from, bytes.length, ticks / 15360, 0, to, size)) throw Error('clip data');
      const a = new Float32Array(acl.memory.buffer, to, size / 4).slice();
      return name => {
        const t = tracks.get(name);
        if (t === undefined) return null;
        const [x, y, z, w, tx, ty, tz, , sx, sy, sz] = a.subarray(t * 12, t * 12 + 12);
        return [(1 - 2 * (y * y + z * z)) * sx, 2 * (x * y + z * w) * sx, 2 * (x * z - y * w) * sx,
          2 * (x * y - z * w) * sy, (1 - 2 * (x * x + z * z)) * sy, 2 * (y * z + x * w) * sy,
          2 * (x * z + y * w) * sz, 2 * (y * z - x * w) * sz, (1 - 2 * (x * x + y * y)) * sz, tx, ty, tz];
      };
    } finally { acl.free(raw); }
  };
  return { tracks, labels, sample };
}
