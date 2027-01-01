// Everything heavy of the skin changer: reads the visitor's own game files, builds the aircraft or missile, dresses
// it and draws it. Nothing leaves this worker but pictures and names; it opens no network address of its own.
import { Buffer, bytesOf, files, pread, ready as codecs, unpack } from './skin-buf.js?v=skin-2';
import { CLASS, blk, dxp, fourcc, grp, sharedNames, top, vromfs } from './skin-wt.js?v=skin-2';
import { ready as clips } from './skin-anim.js?v=skin-2';
import { builder, pose, turnBy } from './skin-scene.js?v=skin-2';
import { LIGHT, renderer } from './skin-render.js?v=skin-2';
import { match, reference } from './skin-fit.js?v=skin-2';
import { FOLDERS, SkinError, baseName, clean, openZip, readBlk, readPicture, wanted } from './skin-tex.js?v=skin-2';

const fail = text => { throw new SkinError(text); };
let tell = () => {};

// ── Small store shared with the page (IndexedDB "kobe-skins") ───────────────────────────────────
const db = () => new Promise((ok, no) => {
  const r = indexedDB.open('kobe-skins', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('kv');
  r.onsuccess = () => ok(r.result);
  r.onerror = () => no(r.error);
});
const kv = async (mode, fn) => {
  let d;
  try {
    d = await db();
    return await new Promise((ok, no) => { const t = d.transaction('kv', mode), q = fn(t.objectStore('kv')); t.oncomplete = () => ok(q.result); t.onerror = t.onabort = () => no(t.error); });
  } catch { return undefined; } finally { d?.close(); } // private windows may refuse storage: work without it
};
const load = key => kv('readonly', s => s.get(key)), save = (key, value) => kv('readwrite', s => s.put(value, key));

// ── The game folder ─────────────────────────────────────────────────────────────────────────────
let A = null, stamp = '', skins = [];

/** Files of a folder handle, only below the folders that matter. */
async function walk(root) {
  const out = [];
  const step = async (dir, path, deep) => {
    for await (const [name, h] of dir.entries()) {
      const p = path + name.toLowerCase();
      if (h.kind === 'file') { if (wanted(p)) out.push([p, h, path + name]); } else if (deep) await step(h, p + '/', deep - 1);
    }
  };
  const at = async (path, deep) => {
    let d = root;
    try { for (const s of path.split('/').filter(Boolean)) d = await d.getDirectoryHandle(s); } catch (e) { if (e.name === 'NotFoundError' || e.name === 'TypeMismatchError') return; throw e; }
    await step(d, path ? path.toLowerCase() + '/' : '', deep);
  };
  await Promise.all(FOLDERS.map(([p, deep]) => at(p, deep)));
  return out;
}

async function pool(list, n, fn) {
  let i = 0;
  await Promise.all(Array.from({ length: n }, async () => { while (i < list.length) await fn(list[i++]); }));
}
const HEAD = 16384;
/** Read the start of a pack, all of its directory included. */
async function head(path) {
  const f = files.get(path);
  let b = Buffer.from(await f.file.slice(0, HEAD).arrayBuffer());
  const need = b.length < 16 ? 0 : 16 + b.readUInt32LE(path.endsWith('.grp') ? 8 : 12);
  if (need > 16 << 20) return;
  if (need > b.length) b = Buffer.from(await f.file.slice(0, need).arrayBuffer());
  f.head = b;
}

const rankOf = path => (/uhq_aircraft\//.test(path) ? 3 : /content\.hq\//.test(path) ? 2 : 1);
async function scan(paths) {
  const models = new Map(), skeletons = new Map(), anims = new Map(), tex = new Map();
  let done = 0, told = 0;
  await pool(paths, 32, async p => { await head(p); if (++done - told > 60) { told = done; tell({ text: '第一次要认一遍游戏文件', at: done / paths.length }); } });
  // A patch pack replaces the same name in the base pack, so patches come first.
  const order = paths.filter(p => p.startsWith('patch/')).concat(paths.filter(p => !p.startsWith('patch/')));
  for (const p of order) {
    let list;
    try { list = p.endsWith('.grp') ? grp(p) : dxp(p); } catch { continue; }
    files.get(p).head = null;
    if (p.endsWith('.grp')) for (const { name, cls, start, size } of list) {
      const m = cls === CLASS.model ? models : cls === CLASS.skeleton ? skeletons : cls === CLASS.clip ? anims : null, k = name.toLowerCase();
      if (m && !m.has(k)) m.set(k, { name, start, size, file: p, fd: p });
    } else for (const t of list) {
      const k = t.name.replace(/[*$?].*$/, ''), rank = /\$uhq/.test(t.name) ? 3 : /\$hq/.test(t.name) ? 2 : rankOf(p);
      if (!tex.has(k)) tex.set(k, []);
      const l = tex.get(k);
      if (!l.some(x => x.rank === rank)) l.push({ ...t, rank });
    }
  }
  return { stamp, models, skeletons, clips: anims, tex };
}

/** source: a folder handle, or [[path, File], ...] from a file input or a drop. */
async function open({ root, list }) {
  tell({ text: '打开文件夹' });
  await Promise.all([codecs(), clips(), published('')]); // from here on the page can be offline
  let found;
  try { found = root ? await walk(root) : list.map(([p, f]) => [p.toLowerCase(), f, p]); } catch (e) { fail(e.name === 'NotAllowedError' ? '没有拿到读取这个文件夹的许可' : '文件夹读不到了，请重新选'); }
  files.clear();
  A = null;
  const own = [];
  await pool(found, 32, async ([p, h, real]) => {
    let f;
    try { f = h.getFile ? await h.getFile() : h; } catch { return; } // vanished meanwhile
    if (p.startsWith('userskins/')) own.push([real, f]); else files.set(p, { file: f });
  });
  if (!files.has('aces.vromfs.bin')) fail('这里没有战雷的游戏文件，要选装着 aces.vromfs.bin 的那个 War Thunder 文件夹');
  const main = files.get('aces.vromfs.bin').file, packs = [...files.keys()].filter(p => /\.(grp|dxp\.bin)$/.test(p)).sort();
  if (!packs.some(p => p.includes('/aircrafts/'))) fail('游戏文件不全，请在启动器里检查一次文件');
  stamp = [2, main.size, main.lastModified, packs.length].join('|');
  let ix = await load('index');
  if (ix?.stamp !== stamp) { ix = await scan(packs); save('index', ix); }
  tell({ text: '读取载具资料' });
  const aces = vromfs(Buffer.from(await main.arrayBuffer())), shared = sharedNames(aces), desc = new Map();
  for (const p of ['patch/content/base/res/dynmodeldesc.bin', 'content/base/res/dynmodeldesc.bin']) {
    const f = files.get(p);
    if (f) for (const b of blk(Buffer.from(await f.file.arrayBuffer())).b) { const k = b.name.toLowerCase(); if (!desc.has(k)) desc.set(k, b); }
  }
  A = { ...ix, desc, aces, blk: name => { const b = aces.get(name.toLowerCase()); return b ? blk(b, shared) : null; } };
  skins = [];
  await addSkins(own.map(([path, f]) => ({ name: path.slice(10), size: f.size, read: async () => new Uint8Array(await f.arrayBuffer()) })), 'own');
  return { stamp };
}

/** The best level of a game texture that fits, ready for the graphics card. */
function gameTexture(name, limit = 4096) {
  const parts = A.tex.get(clean(name));
  if (!parts) return null;
  const t = [...parts].filter(x => x.w <= limit && x.h <= limit).sort((a, b) => b.w * b.h - a.w * a.h)[0] || parts[0], m = top(t);
  const fmt = { DXT1: 'DXT1', DXT5: 'DXT5', 540492610: 'BC7', 21: 'BGRA', 50: 'L8' }[fourcc(t.fmt)];
  if (!fmt) return null;
  if (fmt !== 'BGRA' && fmt !== 'L8') return { fmt, ...m };
  const n = m.w * m.h, d = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) { if (fmt === 'L8') d.fill(m.data[i], i * 4, i * 4 + 4); else { d[i * 4] = m.data[i * 4 + 2]; d[i * 4 + 1] = m.data[i * 4 + 1]; d[i * 4 + 2] = m.data[i * 4]; d[i * 4 + 3] = m.data[i * 4 + 3]; } }
  return { fmt: 'RGBA', ...m, data: d };
}

// ── Skins ───────────────────────────────────────────────────────────────────────────────────────
let serial = 0;
/** Sort loose files into skins: every folder with a .blk is one. Returns the new ones. */
async function addSkins(list, from) {
  const dirs = new Map(), fresh = [];
  for (const f of list) {
    const parts = f.name.split('/'), file = parts.pop(), dir = parts.join('/');
    if (!dirs.has(dir)) dirs.set(dir, new Map());
    dirs.get(dir).set(file.toLowerCase(), { ...f, name: file });
  }
  for (const [dir, map] of dirs) {
    const units = [...map.keys()].filter(n => n.endsWith('.blk'));
    if (!units.length) continue;
    const s = { key: (from === 'own' ? 'own:' + dir : 'new:' + ++serial), label: baseName(dir) || '拖进来的涂装', files: new Map(map), blks: [], broken: '' };
    // Pictures may sit in a folder below the settings.
    for (const [d, m] of dirs) if (d !== dir && d.startsWith(dir ? dir + '/' : '')) for (const [k, f] of m) if (!s.files.has(k)) s.files.set(k, f);
    for (const n of units.slice(0, 60)) {
      try { s.blks.push({ unit: n.slice(0, -4), name: map.get(n).name, ...readBlk(await map.get(n).read(), map.get(n).name, unpack) }); } catch (e) { s.broken ||= e instanceof SkinError ? e.message : `${n} 读不了`; }
    }
    fresh.push(s);
  }
  if (from === 'own') skins = fresh.concat(skins); else skins = skins.concat(fresh);
  return fresh;
}

/** The rules of a skin that touch the current subject. */
function rulesFor(s) {
  const hit = b => b.rules.filter(r => S.names.has(r.from));
  const named = s.blks.find(b => S.kind === 'unit' && b.unit === S.file.toLowerCase());
  if (named && hit(named).length) return hit(named);
  let best = [];
  if (S.kind === 'unit' && !S.main.size) S.tex.forEach(t => S.main.add(t.name));
  for (const b of s.blks) { const h = hit(b); if (h.length > best.length) best = h; }
  return best;
}
/** A skin made for another aircraft may still share a tank or a missile: it has to repaint the airframe itself. */
const fits = s => { const r = rulesFor(s); return r.length > 0 && (S.kind === 'weapon' || s.blks.some(b => b.unit === S.file.toLowerCase()) || r.some(x => S.main.has(x.from))); };
function whose(s) {
  const b = s.blks[0];
  return b ? `${s.label} 是给 ${b.unit.replace(/^template_/, '')} 用的，不是${S.kind === 'unit' ? '这架飞机' : '这种弹'}` : s.broken || `${s.label} 里没有能用的设置`;
}
const card = s => ({ key: s.key, label: s.title || s.label, note: s.broken });
const listing = () => ({
  skins: skins.filter(fits).map(card),
  broken: skins.filter(s => s.broken && !s.blks.length).map(s => s.label + '：' + s.broken).slice(0, 4),
});

/** A dropped folder, zip or single picture. */
async function drop({ list }) {
  let loose = list.map(([path, f]) => ({ name: path, size: f.size, file: f, read: async () => new Uint8Array(await f.arrayBuffer()) }));
  if (loose.length > 5000) fail('文件太多，只拖一套涂装进来');
  for (const z of loose.filter(f => /\.zip$/i.test(f.name))) loose = loose.filter(f => f !== z).concat((await openZip(z.file)).map(f => ({ ...f, name: baseName(z.name).replace(/\.zip$/i, '') + '/' + f.name })));
  if (loose.some(f => /\.(rar|7z)$/i.test(f.name))) fail('rar 和 7z 打不开，请先解压再拖');
  const settings = loose.some(f => /\.blk$/i.test(f.name)), pics = loose.filter(f => /\.(dds|tga|png|jpe?g|webp)$/i.test(f.name));
  let fresh;
  if (settings) fresh = await addSkins(loose, 'new');
  else if (S.kind === 'weapon' && pics.length) fresh = [ownPicture(pics)];
  else fail(pics.length ? '这里没有 .blk，要拖整个涂装文件夹' : '没有找到涂装，要拖带 .blk 的文件夹或 zip');
  const use = fresh.find(fits);
  if (!use) { skins = skins.filter(s => !fresh.includes(s)); fail(fresh.find(s => s.broken && !s.blks.length)?.broken || whose(fresh[0])); }
  return { ...listing(), pick: use.key };
}
/** Put the visitor's own picture on this missile: *_n is the relief, anything else the paint. */
function ownPicture(pics) {
  const s = { key: 'new:' + ++serial, label: baseName(pics[0].name), files: new Map(), blks: [{ unit: S.file, name: '', title: '', rules: [] }], broken: '' };
  for (const f of pics.slice(0, 2)) {
    const n = baseName(f.name), relief = /_n\.\w+$/i.test(n) && pics.length > 1;
    s.files.set(n.toLowerCase(), { ...f, name: n });
    for (const name of relief ? S.relief : S.paint) s.blks[0].rules.push({ from: name, to: n, param: '' });
  }
  skins.push(s);
  return s;
}

// ── Subject: one aircraft or missile on the graphics card ───────────────────────────────────────
let gl = null, R = null, S = null;
function card3d() {
  if (R && !gl.isContextLost()) return;
  relief = null;
  const c = new OffscreenCanvas(4, 4);
  gl = c.getContext('webgl2', { antialias: false, alpha: true, powerPreference: 'high-performance' });
  if (!gl) fail('这个浏览器没有开启显卡加速，画不了');
  try { R = renderer(gl); } catch { fail('这块显卡缺少需要的功能，画不了'); }
  gl.getExtension('EXT_texture_compression_rgtc');
}
const FIX = { il_pyton_3: 'il_python_3' };
function fileOf(kind, id) {
  id = id.toLowerCase();
  const dir = kind === 'unit' ? 'gamedata/flightmodels/' : 'gamedata/weapons/rocketguns/';
  if (A.aces.has(dir + (FIX[id] || id) + '.blk')) return FIX[id] || id;
  const flat = s => s.replace(/[^a-z0-9]/g, ''), names = [...A.aces.keys()].filter(k => k.startsWith(dir) && k.endsWith('.blk') && !k.slice(dir.length).includes('/')).map(k => k.slice(dir.length, -4));
  return names.find(n => flat(n) === flat(id)) || (kind === 'weapon' && names.find(n => n.startsWith(id + '_') && !/_default$/.test(n))) || null;
}

/** A compressed or plain picture on the card, with its smaller levels. A two-channel relief is spread to where the shader looks. */
let relief = null;
function upload(img, srgb) {
  const { G } = R;
  if (img.fmt !== 'BC4' && img.fmt !== 'BC5' && img.fmt !== 'DXT3' && img.w <= 4096 && img.h <= 4096) {
    const t = R.texture({ fmt: img.fmt, srgb, mips: [{ w: img.w, h: img.h, at: 0, n: img.data.length }] }, img.data);
    if (G.getError()) { G.deleteTexture(t); return null; }
    return t;
  }
  const s3 = G.getExtension('WEBGL_compressed_texture_s3tc'), s3s = G.getExtension('WEBGL_compressed_texture_s3tc_srgb'), bp = G.getExtension('EXT_texture_compression_bptc'), rg = G.getExtension('EXT_texture_compression_rgtc');
  const code = { DXT1: srgb ? s3s.COMPRESSED_SRGB_ALPHA_S3TC_DXT1_EXT : s3.COMPRESSED_RGBA_S3TC_DXT1_EXT, DXT3: srgb ? s3s.COMPRESSED_SRGB_ALPHA_S3TC_DXT3_EXT : s3.COMPRESSED_RGBA_S3TC_DXT3_EXT, DXT5: srgb ? s3s.COMPRESSED_SRGB_ALPHA_S3TC_DXT5_EXT : s3.COMPRESSED_RGBA_S3TC_DXT5_EXT,
    BC7: srgb ? bp?.COMPRESSED_SRGB_ALPHA_BPTC_UNORM_EXT : bp?.COMPRESSED_RGBA_BPTC_UNORM_EXT, BC4: rg?.COMPRESSED_RED_RGTC1_EXT, BC5: rg?.COMPRESSED_RED_GREEN_RGTC2_EXT }[img.fmt];
  if (!code && img.fmt !== 'RGBA') return null;
  relief ||= R.program(R.quad, 'in vec2 q;uniform sampler2D t0;uniform int uMode;out vec4 o;void main(){vec4 c=texture(t0,q);o=uMode==1?vec4(.35,c.g,0.,c.r):uMode==2?vec4(c.rrr,1.):c;}');
  const src = G.createTexture(), out = G.createTexture(), fb = G.createFramebuffer(), k = Math.max(1, Math.ceil(Math.max(img.w, img.h) / 4096)), w = Math.ceil(img.w / k), h = Math.ceil(img.h / k), inner = srgb ? G.SRGB8_ALPHA8 : G.RGBA8;
  G.activeTexture(G.TEXTURE0); G.bindTexture(G.TEXTURE_2D, src);
  for (const p of [G.TEXTURE_MIN_FILTER, G.TEXTURE_MAG_FILTER]) G.texParameteri(G.TEXTURE_2D, p, G.LINEAR);
  if (code) G.compressedTexImage2D(G.TEXTURE_2D, 0, code, img.w, img.h, 0, img.data); else G.texImage2D(G.TEXTURE_2D, 0, inner, img.w, img.h, 0, G.RGBA, G.UNSIGNED_BYTE, img.data);
  G.bindTexture(G.TEXTURE_2D, out); G.texStorage2D(G.TEXTURE_2D, Math.floor(Math.log2(Math.max(w, h))) + 1, inner, w, h);
  G.bindFramebuffer(G.FRAMEBUFFER, fb); G.framebufferTexture2D(G.FRAMEBUFFER, G.COLOR_ATTACHMENT0, G.TEXTURE_2D, out, 0); G.viewport(0, 0, w, h);
  for (const x of [G.BLEND, G.DEPTH_TEST, G.CULL_FACE]) G.disable(x);
  G.useProgram(relief.p); G.bindTexture(G.TEXTURE_2D, src); G.uniform1i(relief.u.t0, 0); G.uniform1i(relief.u.uMode, img.fmt === 'BC5' && !srgb ? 1 : img.fmt === 'BC4' ? 2 : 0); G.drawArrays(G.TRIANGLES, 0, 3);
  G.bindFramebuffer(G.FRAMEBUFFER, null); G.deleteFramebuffer(fb); G.deleteTexture(src); G.bindTexture(G.TEXTURE_2D, out); G.generateMipmap(G.TEXTURE_2D);
  G.texParameteri(G.TEXTURE_2D, G.TEXTURE_MIN_FILTER, G.LINEAR_MIPMAP_LINEAR); G.texParameteri(G.TEXTURE_2D, G.TEXTURE_MAG_FILTER, G.LINEAR);
  const an = G.getExtension('EXT_texture_filter_anisotropic');
  if (an) G.texParameterf(G.TEXTURE_2D, an.TEXTURE_MAX_ANISOTROPY_EXT, 16);
  if (G.getError()) { G.deleteTexture(out); return null; }
  return out;
}

/** The game's own picture of an aircraft, from the visitor's files: the view to match. */
async function officialView(id) {
  const f = files.get('ui/tex.vromfs.bin')?.file;
  if (!f) return null;
  const read = async (a, n) => Buffer.from(await f.slice(a, a + n).arrayBuffer()), h = await read(0, 64);
  if (h.toString('latin1', 0, 3) !== 'VRF' || h.readUInt32LE(12) & 0x3fffffff) return null; // only the plain layout
  const base = 16 + (h[3] === 0x78 ? h.readUInt16LE(16) : 0), d = await read(base, 32), names = d.readUInt32LE(0), n = d.readUInt32LE(4), recs = d.readUInt32LE(16);
  if (n > 1e5 || recs > 64 << 20 || recs < names) return null;
  const dir = await read(base, recs + n * 16);
  for (let i = 0; i < n; i++) {
    const at = dir.readUInt32LE(names + i * 8), e = dir.indexOf(0, at);
    if (dir.toString('latin1', at, e).toLowerCase() !== 'aircrafts/' + id + '.avif') continue;
    const o = dir.readUInt32LE(recs + i * 16), len = dir.readUInt32LE(recs + i * 16 + 4);
    const bmp = await createImageBitmap(new Blob([f.slice(base + o, base + o + len)], { type: 'image/avif' }));
    const c = new OffscreenCanvas(512, 256).getContext('2d', { willReadFrequently: true });
    c.drawImage(bmp, 0, 0, 512, 256);
    bmp.close();
    return Buffer.from(c.getImageData(0, 0, 512, 256).data.buffer);
  }
  return null;
}

const small = name => (/pilot|gunner|helmet|seat|interior|_inside_/.test(name) ? 1024 : 4096);
async function subject({ kind, id }) {
  release();
  const file = fileOf(kind, id);
  if (!file) fail('游戏文件里没有找到它，可能是新加的，更新游戏后再试');
  tell({ text: '搭模型' });
  const b = builder(A), u = kind === 'unit' ? b.unit(file) : b.weapon(file);
  if (!u?.ok) fail('游戏文件里没有它的模型，请在启动器里检查一次文件');
  const p = kind === 'unit' ? b.rest(u.st) : pose(b.points(u.st, /./));
  const blank = Buffer.alloc(4, 255), packed = u.st.pack({ turn: kind === 'unit' ? turnBy(p.angle, p.floor ?? 0) : p.turn, texture: name => (A.tex.has(name) ? { name, fmt: 'RGBA', w: 1, h: 1, data: blank } : null) });
  card3d();
  R.load(packed.bytes);
  const { h } = R.scene, orig = new Map([...u.swap || []].map(([a, z]) => [z, a]));
  S = { kind, id, file, h, orig, tex: h.tex.map(t => ({ name: t.name, srgb: t.srgb, game: null })), names: new Set(), paint: [], relief: [], main: new Set(), skin: null, sets: new Map() };
  // The game lists under user_skin what a skin of this aircraft may replace.
  for (const x of kind === 'unit' ? A.blk('gamedata/flightmodels/' + file + '.blk').blocks('user_skin') : []) for (const r of x.blocks('replace_tex')) S.main.add(clean(r.get('from')));
  for (const t of S.tex) { S.names.add(t.name); if (orig.has(t.name)) S.names.add(orig.get(t.name)); (t.srgb ? S.paint : S.relief).push(t.name); }
  for (const [i, t] of S.tex.entries()) {
    tell({ text: '读贴图', at: i / S.tex.length });
    const img = gameTexture(t.name, small(t.name));
    if (img) t.game = upload(img, t.srgb);
    if (t.game) { R.G.deleteTexture(R.scene.tex[i]); R.scene.tex[i] = t.game; } else t.game = R.scene.tex[i];
    if (i % 4 === 3) await breathe();
  }
  const x = h.bbox, mid = [0, 1, 2].map(i => (x[i] + x[i + 3]) / 2), size = Math.hypot(x[3] - x[0], x[4] - x[1], x[5] - x[2]);
  if (kind === 'weapon') S.cam = R.frame({ cam: { yaw: 180, pitch: 0, fov: 14, dist: size / Math.tan(7 * Math.PI / 180) / 1.6, at: mid, ox: 0, oy: 0 }, aspect: 1, margin: 0.12 });
  else {
    const key = 'view:' + file;
    let fit = await load(key);
    if (fit?.stamp === stamp) wear(h, fit);
    else {
      const ref = await officialView(file).catch(() => null), known = await published(file);
      fit = null;
      if (ref && known) {
        const r = reference(ref);
        wear(h, known);
        R.target({ ref: r.toString('base64'), w: 512, h: 256 });
        if (R.score(known.cam) > known.score - 0.02) fit = { stamp, ...known }; else { reload(packed.bytes); }
      }
      if (ref && !fit) {
        tell({ text: '对准官方图的角度' });
        fit = { stamp, ...await match({ call: async (fn, arg) => R[fn](arg) }, R.scene.h, reference(ref)) };
        if (fit.score < 0.7) { reload(packed.bytes); fit = null; }
      }
      if (fit) save(key, fit);
    }
    S.cam = fit?.cam || R.frame({ cam: { yaw: 29, pitch: 4, fov: 16, dist: size * 4, at: mid, ox: 0, oy: 0 }, aspect: 2, margin: 0.04 });
  }
  S.edge = outline();
  return { ...listing(), file };
}
/** Start over with the geometry; the pictures stay. */
function reload(bytes) {
  const tex = R.scene.tex.splice(0);
  R.load(bytes);
  R.scene.tex.forEach(t => R.G.deleteTexture(t));
  R.scene.tex = tex;
  S.h = R.scene.h;
}
let table = null;
/** The view of the published picture, if the site knows it: [score, camera, tilt, propeller angles, hidden loads]. */
async function published(file) {
  table ||= bytesOf('skin-views.json').then(b => JSON.parse(new TextDecoder().decode(b))).catch(() => ({}));
  const r = (await table)[file];
  if (!r) return null;
  const [yaw, pitch, fov, dist, ox, oy, ...at] = r[1];
  return { score: r[0], cam: { yaw, pitch, fov, dist, ox, oy, at }, tilt: r[2], phase: r[3] || [0, 0], off: r[4] || [] };
}
/** Bring a freshly loaded aircraft into the state the match left it in. */
function wear(h, { off, phase, tilt }) {
  R.toggle(off);
  if (tilt) R.lean(tilt);
  if (h.draws.some(d => d.prop)) R.spin(phase);
}
const breathe = () => new Promise(r => setTimeout(r));

/** Outermost points in many directions: enough to keep the whole thing in the picture while it turns. */
function outline() {
  const { pos, h } = R.scene, out = [], dirs = Array.from({ length: 96 }, (_, i) => { const y = 1 - (2 * i + 1) / 96, r = Math.sqrt(1 - y * y), a = i * 2.39996; return [r * Math.cos(a), y, r * Math.sin(a), -1e9, 0]; });
  for (const d of h.draws) if (!d.off) for (let i = d.v0; i < d.v1; i += 5) for (const q of dirs) { const v = pos[i * 3] * q[0] + pos[i * 3 + 1] * q[1] + pos[i * 3 + 2] * q[2]; if (v > q[3]) { q[3] = v; q[4] = i; } }
  for (const q of dirs) out.push([pos[q[4] * 3], pos[q[4] * 3 + 1], pos[q[4] * 3 + 2]]);
  return out;
}
/** Move the picture only as far as needed to keep everything inside it. */
function contain(cam, aspect) {
  const c = { ...cam }, lim = 0.97;
  for (let k = 0; k < 6; k++) {
    const m = R.camera(c, aspect).vp, b = [1e9, 1e9, -1e9, -1e9];
    for (const [x, y, z] of S.edge) { const w = m[3] * x + m[7] * y + m[11] * z + m[15], X = (m[0] * x + m[4] * y + m[8] * z + m[12]) / w, Y = (m[1] * x + m[5] * y + m[9] * z + m[13]) / w; b[0] = Math.min(b[0], X); b[1] = Math.min(b[1], Y); b[2] = Math.max(b[2], X); b[3] = Math.max(b[3], Y); }
    const big = Math.max(b[2] - b[0], b[3] - b[1]) / 2 / lim;
    if (big > 1) { c.dist *= big; c.ox -= (b[0] + b[2]) / 2 * aspect; c.oy -= (b[1] + b[3]) / 2; continue; }
    const dx = Math.max(b[2] - lim, 0) + Math.min(b[0] + lim, 0), dy = Math.max(b[3] - lim, 0) + Math.min(b[1] + lim, 0);
    if (Math.abs(dx) + Math.abs(dy) < 1e-4) break;
    c.ox -= dx * aspect; c.oy -= dy;
  }
  return c;
}

/** Dress the subject. key: a skin of the list, or null for the official look. Returns what is wrong with the skin, if anything. */
async function dress({ key }) {
  const s = key ? skins.find(x => x.key === key) : null, notes = [], next = new Map();
  if (key && !s) fail('这套涂装不在了');
  if (s && !S.sets.has(key)) {
    const rules = rulesFor(s);
    let used = 0;
    for (const [i, t] of S.tex.entries()) {
      const r = rules.find(x => !x.param && x.from === t.name) || rules.find(x => !x.param && x.from === S.orig.get(t.name));
      if (!r) continue;
      try {
        const img = await pictureOf(s, r), was = A.tex.get(t.name)?.[0];
        if (was && Math.abs(Math.log2(img.w / img.h / (was.w / was.h))) > 0.01) notes.push(`${baseName(r.to)} 的长宽比（${img.w} × ${img.h}）和原贴图不一样，可能对不齐`);
        const x = upload(img, t.srgb);
        if (!x) fail(`${baseName(r.to)} 这块显卡读不了，请存成 BC1 或 BC3`);
        next.set(i, x); used++;
      } catch (e) { if (!(e instanceof SkinError)) { e = new SkinError(`${baseName(r.to)} 读不了`); } notes.push(e.message); }
      await breathe();
    }
    if (rules.some(r => r.param)) notes.push('这套涂装有一层叠加迷彩（set_tex），图里只画了基础贴图');
    if (!used && notes.length) fail(notes[0]);
    // The last few skins stay on the card, so going back and forth is instant.
    S.sets.set(key, { tex: next, notes: [...new Set(notes)] });
    for (const [k, old] of S.sets) { if (S.sets.size <= 3) break; if (k !== S.skin && k !== key) { old.tex.forEach(x => R.G.deleteTexture(x)); S.sets.delete(k); } }
  }
  const set = S.sets.get(key);
  S.tex.forEach((t, i) => { R.scene.tex[i] = set?.tex.get(i) || t.game; });
  S.skin = key;
  return { notes: set?.notes || [] };
}
async function pictureOf(s, r) {
  const name = baseName(r.to).toLowerCase(), f = s.files.get(name);
  if (f) return readPicture(f);
  const inGame = /[*$]/.test(r.to) || !/\.\w{3,4}$/.test(name) ? gameTexture(r.to) : null;
  if (inGame) return inGame;
  const stem = name.replace(/\.\w+$/, ''), near = [...s.files.values()].find(x => x.name.toLowerCase().replace(/\.\w+$/, '') === stem);
  fail(near ? `缺 ${baseName(r.to)}，文件夹里有的是 ${near.name}，改一下 .blk 里的名字就行` : `缺贴图 ${baseName(r.to)}`);
}

// ── Drawing ─────────────────────────────────────────────────────────────────────────────────────
const poll = new MessageChannel(), waiting = [];
poll.port1.onmessage = () => waiting.shift()?.();
const tick = () => new Promise(r => { waiting.push(r); poll.port2.postMessage(0); });
/** Wait until the card has finished: the queue stays short, so the page's own drawing is never far behind. */
async function idle() {
  const { G } = R, f = G.fenceSync(G.SYNC_GPU_COMMANDS_COMPLETE, 0);
  G.flush();
  for (let i = 0; i < 20000; i++) { const s = G.getSyncParameter(f, G.SYNC_STATUS); if (s === G.SIGNALED || G.isContextLost()) break; await (i < 40 ? tick() : breathe()); }
  G.deleteSync(f);
  if (G.isContextLost()) { R = null; S = null; fail('显卡中断了，请再点一次「换涂装」'); }
}
/** The official view, turned by the visitor. Zoom applies last, about the middle of the picture. */
function aim({ yaw = 0, pitch = 0, zoom = 1 } = {}, aspect) {
  const low = S.kind === 'unit' ? -8 : -85, c = { ...S.cam, yaw: S.cam.yaw + yaw, pitch: Math.max(low, Math.min(85, S.cam.pitch + pitch)) }, o = yaw || pitch ? contain(c, aspect) : c;
  return { ...o, dist: o.dist / zoom, ox: o.ox * zoom, oy: o.oy * zoom };
}
let speed = 0; // milliseconds per pass at full size
async function draw({ w, h, turn, n }, alive = () => true) {
  const every = Math.max(1, Math.min(8, Math.round(24 / Math.max(speed, 3))));
  const done = await R.render({ w, h, cam: aim(turn, w / h), n, groundY: S.kind === 'unit' ? 0 : null, light: LIGHT[S.kind], pause: async i => { if (i % every === 0 && i) await idle(); return alive(); } });
  return done ? R.pixels : null;
}

let wish = 0, latest = 0;
/** A picture for the screen. A newer request makes this one stop, or not start at all. */
async function view({ w, h, turn, n }, id) {
  if (id < latest) return null;
  const mine = ++wish, px = await draw({ w, h, turn, n }, () => mine === wish);
  return px && mine === wish ? { w, h, px: px.buffer } : null;
}
/** The final picture as a PNG file. */
async function shot({ turn }) {
  wish++;
  const [w, h] = S.kind === 'unit' ? [2048, 1024] : [1024, 1024], full = S.kind === 'unit' ? LIGHT.unit.n || 160 : 256;
  await idle();
  const t0 = performance.now();
  if (!speed) { await draw({ w, h, turn, n: 4 }); await idle(); const t = performance.now(); await draw({ w, h, turn, n: 8 }); speed = (performance.now() - t) / 8; } // the first passes only warm up
  // Slow cards take fewer passes; below 64 the soft shadows would start to show bands.
  const n = Math.max(64, Math.min(full, Math.round(4200 / speed))), t1 = performance.now(), px = await draw({ w, h, turn, n });
  speed = (performance.now() - t1) / n;
  const c = new OffscreenCanvas(w, h);
  c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(px.buffer), w, h), 0, 0);
  return { blob: await c.convertToBlob({ type: 'image/png' }), ms: Math.round(performance.now() - t0), n };
}
/** Small pictures for the list, in the official view; the current look is put back afterwards. */
async function thumb({ key }) {
  const back = S.skin, w = S.kind === 'unit' ? 320 : 200, h = S.kind === 'unit' ? 160 : 200;
  try { await dress({ key }); return { w, h, px: (await draw({ w, h, n: 14 })).buffer }; } finally { await dress({ key: back }); }
}
/** Give the card's memory back; `all` also gives up the card itself. */
function release(all = false) {
  wish++;
  if (S && R) { for (const set of S.sets.values()) set.tex.forEach(x => R.G.deleteTexture(x)); S.tex.forEach((t, i) => { R.scene.tex[i] = t.game; }); }
  S = null;
  R?.dispose();
  if (all && R) { gl.getExtension('WEBGL_lose_context')?.loseContext(); R = relief = null; }
}

// ── Messages: { id, op, arg } → { id, ok } | { id, error } | { id, progress } ───────────────────
const OPS = { halt: async () => null, open, subject, drop, dress, view, shot, thumb, release: async () => release(true), list: async () => listing() };
let chain = Promise.resolve();
self.onmessage = ({ data: { id, op, arg } }) => {
  if (op !== 'thumb' && op !== 'list') { wish++; latest = id; } // what is being drawn for the screen gives way
  chain = chain.then(async () => {
    tell = progress => self.postMessage({ id, progress });
    try {
      if (!A && !['open', 'release', 'halt'].includes(op)) fail('还没有选游戏文件夹');
      if (!['open', 'subject', 'release', 'list', 'halt'].includes(op) && !S) fail('显卡中断了，请再点一次「换涂装」');
      const ok = (await OPS[op](arg || {}, id)) ?? null;
      self.postMessage({ id, ok }, ok?.px ? [ok.px] : []);
    } catch (e) { self.postMessage({ id, error: e instanceof SkinError ? e.message : '出错了：' + (e?.message || e), known: e instanceof SkinError }); }
  });
};
self.postMessage({ up: 1 });
