// What the game-file modules (skin-wt / -model / -scene / -anim / -fit) expect from Node, for a worker: a byte
// buffer with little-endian readers, the decompressors, and synchronous reads of the visitor's own files.
const scratch = new DataView(new ArrayBuffer(8)), TEXT = new TextDecoder('utf-8'), LATIN = new TextDecoder('latin1');

export class Buffer extends Uint8Array {
  static from(a, enc) {
    if (typeof a === 'string') { const b = new TextEncoder().encode(a); return new Buffer(b.buffer, b.byteOffset, b.length); }
    if (a instanceof ArrayBuffer) return new Buffer(a);
    const b = new Buffer(a.length);
    b.set(a);
    return b;
  }
  static alloc(n, v = 0) { const b = new Buffer(n); if (v) b.fill(v); return b; }
  static concat(list) {
    const b = new Buffer(list.reduce((n, x) => n + x.length, 0));
    let at = 0;
    for (const x of list) { b.set(x, at); at += x.length; }
    return b;
  }
  readUInt16LE(a) { return this[a] | this[a + 1] << 8; }
  readInt16LE(a) { return (this[a] | this[a + 1] << 8) << 16 >> 16; }
  readInt32LE(a) { return this[a] | this[a + 1] << 8 | this[a + 2] << 16 | this[a + 3] << 24; }
  readUInt32LE(a) { return (this[a] | this[a + 1] << 8 | this[a + 2] << 16 | this[a + 3] << 24) >>> 0; }
  readUIntLE(a, n) { let v = 0; for (let i = n; i--;) v = v * 256 + this[a + i]; return v; }
  readBigUInt64LE(a) { return this.readUInt32LE(a) + this.readUInt32LE(a + 4) * 4294967296; } // always inside 2^53 here
  readFloatLE(a) { scratch.setInt32(0, this.readInt32LE(a), true); return scratch.getFloat32(0, true); }
  writeUInt32LE(v, a = 0) { this[a] = v; this[a + 1] = v >>> 8; this[a + 2] = v >>> 16; this[a + 3] = v >>> 24; return a + 4; }
  toString(enc = 'utf8', a = 0, b = this.length) {
    const s = this.subarray(a, b < 0 ? this.length : b);
    if (enc === 'hex') return Array.from(s, v => v.toString(16).padStart(2, '0')).join('');
    if (enc === 'base64') { let t = ''; for (let i = 0; i < s.length; i += 8192) t += String.fromCharCode(...s.subarray(i, i + 8192)); return btoa(t); }
    return (enc === 'latin1' ? LATIN : TEXT).decode(s);
  }
}

// ── Decompressors ───────────────────────────────────────────────────────────────────────────────
let codec = null, dictionary = null;
export async function ready() {
  codec ||= (await WebAssembly.instantiate(await bytesOf('skin_codec.wasm'), {})).instance.exports;
}
export const bytesOf = async name => {
  const r = await fetch(new URL(name + new URL(import.meta.url).search, import.meta.url));
  if (!r.ok) throw Error(name + ' 没能载入');
  return r.arrayBuffer();
};
function put(src) {
  const at = codec.reserve(src.length);
  new Uint8Array(codec.memory.buffer).set(src, at);
  return at;
}
/** kind 1 = zstd, 2 = zlib, 3 = Oodle, 4 = zstd with a dictionary. size 0 = not known. */
export function unpack(kind, src, size) {
  const n = codec.decode(kind, put(src), src.length, size), out = Buffer.from(new Uint8Array(codec.memory.buffer, codec.result(), Math.abs(n)));
  if (n < 0) throw Error('unpack: ' + out);
  return out;
}
export const inflateSync = src => unpack(2, src, 0);
export function zstdDecompressSync(src, { dictionary: d } = {}) {
  if (!d) return unpack(1, src, 0);
  if (d !== dictionary) { codec.dictionary(put(d), d.length); dictionary = d; }
  return unpack(4, src, 0);
}

// ── Files ───────────────────────────────────────────────────────────────────────────────────────
/** path below the game folder → { file, head }. head: the first bytes, when they were read in advance. */
export const files = new Map();
export function pread(path, at, n) {
  const f = files.get(path);
  if (!f) throw Error('缺文件 ' + path);
  if (f.head && at + n <= f.head.length) return f.head.subarray(at, at + n);
  if (at < 0 || n < 0 || at + n > f.file.size) throw Error('short read');
  const b = new Buffer(new FileReaderSync().readAsArrayBuffer(f.file.slice(at, at + n)));
  if (b.length !== n) throw Error('short read');
  return b;
}
