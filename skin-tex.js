// Skins as visitors have them: .blk settings (text or binary), DDS and TGA pictures, zip archives.
// All of it is untrusted: every length, size and offset is checked before it is used, and a bad file only throws.
export class SkinError extends Error {}
const bad = text => { throw new SkinError(text); };
export const SIDE = 8192;                    // longest side of a picture
const FILE = 400 << 20, BLK = 4 << 20;       // bytes
export const baseName = s => String(s).split(/[\\/]/).pop();
/** Names in settings may end in "*" and a hash or quality mark. */
export const clean = s => String(s ?? '').toLowerCase().replace(/[*$?].*$/, '').trim();

/** The only files the page ever opens below the game folder. */
export const wanted = path => /^(patch\/)?content\/base\/res\/(aircrafts\/[^/]+|(aces|units|pilots|aircrafts|heliaircrafts)(-hq)?|tanks\/(gm|gm-hq|tanks))\.(grp|dxp\.bin)$|^(patch\/)?content\/base\/res\/dynmodeldesc\.bin$|^(patch\/)?content\.hq\/(hq_tex\/res\/(hq_tex_aircrafts\/[^/]+|hq_tex_(pilots|aircrafts|aces)|hq_tex_tanks\/gm)|uhq_aircraft\/res\/[^/]+)\.dxp\.bin$|^aces\.vromfs\.bin$|^ui\/tex\.vromfs\.bin$|^userskins\/[^/]+\/.+/.test(path) && !/_(xray|logic)\.grp$/.test(path);

/** Folders to look into, with how many levels below each. Everything else in the game folder is left alone. */
export const FOLDERS = [['', 0], ['ui', 0], ['content/base/res', 0], ['content/base/res/aircrafts', 0], ['content/base/res/tanks', 0], ['patch/content/base/res', 0], ['patch/content/base/res/aircrafts', 0], ['content.hq/hq_tex/res', 0],
  ['content.hq/hq_tex/res/hq_tex_aircrafts', 0], ['content.hq/hq_tex/res/hq_tex_tanks', 0], ['content.hq/uhq_aircraft/res', 0], ['patch/content.hq/hq_tex/res', 0], ['patch/content.hq/hq_tex/res/hq_tex_aircrafts', 0], ['patch/content.hq/uhq_aircraft/res', 0], ['UserSkins', 3]];

// ── .blk ────────────────────────────────────────────────────────────────────────────────────────
const decode = b => { try { return new TextDecoder('utf-8', { fatal: true }).decode(b); } catch { return new TextDecoder('gb18030').decode(b); } };

function textBlk(b, name) {
  const s = decode(b), root = { name: '', p: {}, b: [] }, stack = [root];
  let i = 0;
  const line = () => s.slice(0, i).split('\n').length;
  const space = () => {
    for (;;) {
      while (i < s.length && /[\s;,\ufeff]/.test(s[i])) i++;
      if (s.startsWith('//', i)) { while (i < s.length && s[i] !== '\n') i++; } else if (s.startsWith('/*', i)) { const e = s.indexOf('*/', i + 2); i = e < 0 ? s.length : e + 2; } else return;
    }
  };
  const word = stop => {
    const q = s[i];
    if (q === '"' || q === "'") {
      let out = '';
      for (i++; i < s.length && s[i] !== q; i++) { if (s[i] === '\n') bad(`${name} 第 ${line()} 行少了引号`); out += s[i] === '~' && i + 1 < s.length ? s[++i] : s[i]; }
      if (i++ >= s.length) bad(`${name} 最后少了引号`);
      return out;
    }
    const from = i;
    while (i < s.length && !stop.test(s[i])) i++;
    return s.slice(from, i).trim();
  };
  for (let n = 0; ; n++) {
    space();
    if (i >= s.length) break;
    if (n > 200000) bad(`${name} 内容太多`);
    const top = stack[stack.length - 1];
    if (s[i] === '}') { if (stack.length === 1) bad(`${name} 第 ${line()} 行多了一个 }`); stack.pop(); i++; continue; }
    const at = i, key = word(/[\s:={};]/);
    space();
    if (s[i] === '{') {
      if (stack.length > 32) bad(`${name} 套得太深`);
      const x = { name: key.toLowerCase(), p: {}, b: [] };
      top.b.push(x); stack.push(x); i++;
      continue;
    }
    if (s[i] === ':') { i++; word(/[\s=]/); space(); }
    if (s[i] === '=') { i++; while (s[i] === ' ' || s[i] === '\t') i++; const v = word(/[;\n{}]/); top.p[key.toLowerCase()] ??= v; }
    if (i === at) bad(`${name} 第 ${line()} 行读不懂`);
  }
  if (stack.length > 1) bad(`${name} 少了 }`);
  return root;
}

function binaryBlk(b, name, unpack) {
  const broken = () => bad(`${name} 已损坏`), fmt = b[0];
  let src = b.subarray(1);
  try {
    if (fmt === 2) { const n = src[0] | src[1] << 8 | src[2] << 16; if (n + 3 > src.length) broken(); src = unpack(1, src.subarray(3, 3 + n), 0).subarray(1); }
  } catch (e) { if (e instanceof SkinError) throw e; broken(); }
  if (fmt > 2 && fmt < 6) bad(`${name} 是游戏内部格式，请用文本格式`);
  let p = 0;
  const num = () => { let v = 0, m = 1, c; do { if (p >= src.length || m > 2 ** 35) broken(); c = src[p++]; v += (c & 127) * m; m *= 128; } while (c > 127); return v; };
  const take = n => { if (n > src.length - p) broken(); p += n; return src.subarray(p - n, p); };
  const count = num(), names = [];
  if (count > src.length) broken();
  if (count) {
    const t = take(num());
    for (let i = 0, at = 0; i < count; i++) { const e = t.indexOf(0, at); if (e < 0) broken(); names.push(decode(t.subarray(at, e))); at = e + 1; }
  }
  const nb = num(), np = num(), blob = take(num());
  if (np * 8 > src.length || nb > src.length) broken();
  const par = take(np * 8), list = [], kids = [];
  let run = 0;
  for (let i = 0; i < nb; i++) {
    const id = num(), n = num(), k = num(), first = k ? num() : 0;
    let start = run;
    if (fmt === 6) start = n ? num() : 0; else run += n;
    // Children always follow their parent; anything else would make a loop.
    if (start + n > np || (k && (first <= i || first + k > nb))) broken();
    const x = { name: (names[id - 1] || '').toLowerCase(), p: {}, b: [] };
    for (let j = start; j < start + n; j++) {
      const o = j * 8, key = names[par[o] | par[o + 1] << 8 | par[o + 2] << 16], v = (par[o + 4] | par[o + 5] << 8 | par[o + 6] << 16 | par[o + 7] << 24) >>> 0;
      if (key === undefined) broken();
      if (par[o + 3] !== 1) continue; // only text matters here
      let t;
      if (v >>> 31) t = names[v & 0x7fffffff]; else { const e = blob.indexOf(0, v); if (v >= blob.length || e < 0) broken(); t = decode(blob.subarray(v, e)); }
      if (t === undefined) broken();
      x.p[key.toLowerCase()] ??= t;
    }
    list.push(x); kids.push([first, k]);
  }
  kids.forEach(([first, k], i) => { list[i].b = list.slice(first, first + k); });
  return list[0] || { name: '', p: {}, b: [] };
}

/** { title, rules: [{ from, to, param }] } — param is set for set_tex, which fills one texture slot of the material. */
export function readBlk(bytes, name, unpack) {
  if (bytes.length > BLK) bad(`${name} 太大，不像涂装设置`);
  if (!bytes.length) bad(`${name} 是空的`);
  const root = bytes[0] >= 1 && bytes[0] <= 6 ? binaryBlk(bytes, name, unpack) : textBlk(bytes, name), rules = [];
  (function walk(x, depth) {
    if (depth > 40 || rules.length > 2000) return;
    if ((x.name === 'replace_tex' || x.name === 'set_tex') && x.p.from) rules.push({ from: clean(x.p.from), to: x.p.to || '', param: x.name === 'set_tex' ? (x.p.param || '').toLowerCase() : '' });
    for (const c of x.b) walk(c, depth + 1);
  })(root, 0);
  return { title: root.p.name || '', rules: rules.filter(r => r.to) };
}

// ── Pictures ────────────────────────────────────────────────────────────────────────────────────
const BLOCK = { DXT1: 8, DXT3: 16, DXT5: 16, BC4: 8, BC5: 16, BC7: 16 };
const FOURCC = { DXT1: 'DXT1', DXT2: 'DXT3', DXT3: 'DXT3', DXT4: 'DXT5', DXT5: 'DXT5', ATI1: 'BC4', BC4U: 'BC4', ATI2: 'BC5', BC5U: 'BC5' };
const DXGI = { 70: 'DXT1', 71: 'DXT1', 72: 'DXT1', 73: 'DXT3', 74: 'DXT3', 75: 'DXT3', 76: 'DXT5', 77: 'DXT5', 78: 'DXT5', 79: 'BC4', 80: 'BC4', 82: 'BC5', 83: 'BC5', 97: 'BC7', 98: 'BC7', 99: 'BC7',
  27: 'RGBA', 28: 'RGBA', 29: 'RGBA', 87: 'BGRA', 88: 'BGRX', 90: 'BGRA', 91: 'BGRA', 92: 'BGRX', 93: 'BGRX', 61: 'L8' };
const MASKS = { BGRA: [0xff0000, 0xff00, 0xff, 0xff000000], BGRX: [0xff0000, 0xff00, 0xff, 0], RGBA: [0xff, 0xff00, 0xff0000, 0xff000000], L8: [0xff, 0xff, 0xff, 0] };

function sides(w, h, name, block) {
  if (!w || !h) bad(`${name} 尺寸是 0`);
  if (w > SIDE || h > SIDE) bad(`${name} 太大（${w} × ${h}），最大 ${SIDE} × ${SIDE}`);
  if (block && (w % 4 || h % 4)) bad(`${name} 尺寸不对（${w} × ${h}），宽高要是 4 的倍数`);
}
function unmask(src, n, bytes, masks) {
  const out = new Uint8Array(n * 4), spec = masks.map(m => { if (!m) return null; const s = 31 - Math.clz32(m & -m); return [m >>> 0, s, (m >>> s) >>> 0]; });
  const [r, g, b, a] = spec;
  for (let i = 0, p = 0, o = 0; i < n; i++, p += bytes, o += 4) {
    let v = src[p];
    if (bytes > 1) v |= src[p + 1] << 8;
    if (bytes > 2) v |= src[p + 2] << 16;
    if (bytes > 3) v |= src[p + 3] << 24;
    const f = c => ((v & c[0]) >>> c[1]) * 255 / c[2];
    out[o] = r ? f(r) : 0; out[o + 1] = g ? f(g) : 0; out[o + 2] = b ? f(b) : 0; out[o + 3] = a ? f(a) : 255;
  }
  return out;
}

export function readDds(b, name) {
  if (b.length < 128) bad(`${name} 不完整`);
  const v = new DataView(b.buffer, b.byteOffset, b.length), u = at => v.getUint32(at, true);
  if (u(0) !== 0x20534444 || u(4) !== 124 || u(76) !== 32) bad(`${name} 不是有效的 DDS`);
  const h = u(12), w = u(16), flags = u(80), code = String.fromCharCode(b[84], b[85], b[86], b[87]);
  if (u(112) & 0x20fe00) bad(`${name} 是立体贴图，这里用不了`);
  let at = 128, fmt, masks, bits = u(88);
  if (flags & 4) {
    if (code === 'DX10') {
      if (b.length < 148) bad(`${name} 不完整`);
      if (u(132) !== 3 || u(140) > 1) bad(`${name} 不是普通贴图`);
      at = 148; fmt = DXGI[u(128)];
      if (!fmt) bad(`${name} 的格式不认识（DXGI ${u(128)}），请存成 BC1、BC3 或 BC7`);
      if (MASKS[fmt]) { masks = MASKS[fmt]; bits = fmt === 'L8' ? 8 : 32; }
    } else if (!(fmt = FOURCC[code])) bad(`${name} 的格式不认识（${code.replace(/[^\x20-\x7e]/g, '?')}），请存成 BC1、BC3 或 BC7`);
  } else {
    if (![8, 16, 24, 32].includes(bits)) bad(`${name} 的格式不认识（${bits} 位）`);
    const [r, g, bl, a] = [92, 96, 100, 104].map(u);
    masks = flags & 0x20000 ? [r || 0xff, r || 0xff, r || 0xff, flags & 1 ? a : 0] : flags & 0x40 ? [r, g, bl, flags & 1 ? a : 0] : bad(`${name} 的格式不认识`);
  }
  const block = BLOCK[fmt];
  sides(w, h, name, block);
  const need = block ? w / 4 * (h / 4) * block : w * h * bits / 8;
  if (b.length - at < need) bad(`${name} 不完整：应有 ${Math.ceil((need + at) / 1024)} KB，只有 ${Math.ceil(b.length / 1024)} KB`);
  const data = b.subarray(at, at + need);
  return block ? { fmt, w, h, data } : { fmt: 'RGBA', w, h, data: unmask(data, w * h, bits / 8, masks) };
}

export function readTga(b, name) {
  if (b.length < 18) bad(`${name} 不完整`);
  const type = b[2], w = b[12] | b[13] << 8, h = b[14] | b[15] << 8, bits = b[16], desc = b[17], rle = type >= 9, grey = (type & 7) === 3;
  if (![2, 3, 10, 11].includes(type) || b[1] > 1 || !(grey ? [8] : [16, 24, 32]).includes(bits)) bad(`${name} 不是能用的 TGA，请存成 24 或 32 位`);
  sides(w, h, name);
  const step = bits / 8, n = w * h, map = b[1] ? (b[5] | b[6] << 8) * Math.ceil(b[7] / 8) : 0;
  let p = 18 + b[0] + map, raw;
  if (!rle) raw = b.subarray(p, p + n * step);
  else {
    // A packet covers at most 128 pixels, so a tiny file cannot ask for a huge picture.
    if ((b.length - p) * 128 < n) bad(`${name} 不完整`);
    raw = new Uint8Array(n * step);
    for (let o = 0; o < raw.length;) {
      if (p >= b.length) bad(`${name} 不完整`);
      const c = b[p++], len = Math.min(((c & 127) + 1) * step, raw.length - o), take = c & 128 ? step : len;
      if (p + take > b.length) bad(`${name} 不完整`);
      if (c & 128) for (let k = 0; k < len; k++) raw[o + k] = b[p + k % step]; else raw.set(b.subarray(p, p + len), o);
      p += take; o += len;
    }
  }
  if (raw.length < n * step) bad(`${name} 不完整：应有 ${Math.ceil(n * step / 1024)} KB`);
  const out = unmask(raw, n, step, grey ? MASKS.L8 : bits === 16 ? [0x7c00, 0x3e0, 0x1f, 0] : bits === 24 ? MASKS.BGRX : MASKS.BGRA);
  // Rows run upwards unless bit 5 says otherwise; bit 4 mirrors them.
  if (!(desc & 32)) for (let y = 0, r = w * 4, t = new Uint8Array(r); y < h >> 1; y++) { const a = y * r, z = (h - 1 - y) * r; t.set(out.subarray(a, a + r)); out.copyWithin(a, z, z + r); out.set(t, z); }
  if (desc & 16) { const px = new Uint32Array(out.buffer); for (let y = 0; y < h; y++) px.subarray(y * w, (y + 1) * w).reverse(); }
  return { fmt: 'RGBA', w, h, data: out };
}

/** Any picture a visitor may hand in. file: { name, size, read() }. */
export async function readPicture(file) {
  const name = baseName(file.name);
  if (file.size > FILE) bad(`${name} 太大（${Math.round(file.size / 1048576)} MB）`);
  if (!/\.(dds|tga|png|jpe?g|webp)$/i.test(name)) bad(`${name} 不是贴图，能用 DDS、TGA、PNG`);
  const b = await file.read();
  if (/\.dds$/i.test(name)) return readDds(b, name);
  if (/\.tga$/i.test(name)) return readTga(b, name);
  // PNG and JPEG state their size at the start; the browser decodes them itself.
  let bmp;
  try { bmp = await createImageBitmap(new Blob([b]), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }); } catch { bad(`${name} 打不开`); }
  try {
    sides(bmp.width, bmp.height, name);
    const c = new OffscreenCanvas(bmp.width, bmp.height).getContext('2d', { willReadFrequently: true });
    c.drawImage(bmp, 0, 0);
    return { fmt: 'RGBA', w: bmp.width, h: bmp.height, data: new Uint8Array(c.getImageData(0, 0, bmp.width, bmp.height).data.buffer) };
  } finally { bmp.close(); }
}

// ── Zip ─────────────────────────────────────────────────────────────────────────────────────────
/** Files of an archive as { name, size, read() }; nothing is unpacked before read(). */
export async function openZip(blob) {
  const label = blob.name || '压缩包', get = async (a, n) => { if (a < 0 || n < 0 || a + n > blob.size) bad(`${label} 已损坏`); return new DataView(await blob.slice(a, a + n).arrayBuffer()); };
  const n = Math.min(blob.size, 65557), tail = await get(blob.size - n, n);
  let e = n - 22;
  while (e >= 0 && tail.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) bad(`${label} 不是能打开的 zip，rar 和 7z 请先解压`);
  const count = tail.getUint16(e + 10, true), size = tail.getUint32(e + 12, true), start = tail.getUint32(e + 16, true);
  if (count === 65535 || start === 0xffffffff || size > 16 << 20) bad(`${label} 太大，请先解压`);
  const dir = await get(start, size), out = [];
  for (let i = 0, p = 0; i < count; i++) {
    if (p + 46 > size || dir.getUint32(p, true) !== 0x02014b50) bad(`${label} 已损坏`);
    const flags = dir.getUint16(p + 8, true), method = dir.getUint16(p + 10, true), packed = dir.getUint32(p + 20, true), raw = dir.getUint32(p + 24, true), nl = dir.getUint16(p + 28, true), at = dir.getUint32(p + 42, true);
    if (p + 46 + nl > size) bad(`${label} 已损坏`);
    const bytes = new Uint8Array(dir.buffer, p + 46, nl), name = (flags & 2048 ? new TextDecoder().decode(bytes) : decode(bytes)).replaceAll('\\', '/');
    p += 46 + nl + dir.getUint16(p + 30, true) + dir.getUint16(p + 32, true);
    if (name.endsWith('/') || /(^|\/)(__MACOSX|\.\.)(\/|$)/.test(name)) continue;
    out.push({ name, size: raw, async read() {
      if (flags & 1) bad(`${label} 有密码，请先解压`);
      if (raw > FILE) bad(`${baseName(name)} 太大`);
      if (raw > packed * 1032 + 1024) bad(`${label} 已损坏`); // deflate cannot shrink further than that
      const h = await get(at, 30), from = at + 30 + h.getUint16(26, true) + h.getUint16(28, true);
      if (h.getUint32(0, true) !== 0x04034b50 || from + packed > blob.size) bad(`${label} 已损坏`);
      const body = blob.slice(from, from + packed);
      if (method === 0 && packed === raw) return new Uint8Array(await body.arrayBuffer());
      if (method !== 8) bad(`${label} 的压缩方式不支持，请先解压`);
      const buf = new Uint8Array(raw), r = body.stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
      let o = 0;
      try { for (;;) { const { done, value } = await r.read(); if (done) break; if (o + value.length > raw) throw 0; buf.set(value, o); o += value.length; } } catch { r.cancel().catch(() => {}); o = -1; }
      if (o !== raw) bad(`${label} 里的 ${baseName(name)} 已损坏`);
      return buf;
    } });
  }
  return out;
}
