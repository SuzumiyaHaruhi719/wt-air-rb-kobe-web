// 导出长图: the dialog, the data each image needs, and saving / copying / sharing the finished file.
// Everything happens in this browser: the replay, the pictures and the base map are only downloaded.
// The dialog is shared. What can be exported on a page is described by a `book` (see pilotBook below; the
// tournament page brings its own, share-tss.js).
import { compose, paint, toBlob, theme, drawable } from './share-sheet.js?v=ia-2';
import { career, plane, splitCraft, topMatch, PARTS as OWN_PARTS } from './share-views.js?v=ia-2';
import { match, story, nick, PARTS } from './share-match.js?v=ia-2';

const HERE = new URL('./', import.meta.url);
const VERSION = '?v=ia-1', SKIN = '?v=skin-2';
export const SITE = 'suzumiyaharuhi719.github.io/wt-air-rb-kobe-web';
const KINDS = { career: '生涯概览', plane: '单个载具', match: '单局战绩' };
const FILE_KIND = { career: '生涯概览', plane: '载具', match: '单局' };
const HIDDEN = '匿名飞行员';
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');

export const picture = src => new Promise(done => {
  const img = new Image();
  img.onload = () => done(img);
  img.onerror = () => done(null);
  img.src = src;
});
const keep = (map, key, make, size) => {
  if (!map.has(key)) {
    const job = make();
    map.set(key, job);
    job.catch(() => map.delete(key));
    if (map.size > size) map.delete(map.keys().next().value);
  }
  return map.get(key);
};

/** 换涂装 needs the game's files, so only a computer with a mouse and WebGL in workers gets the entry. */
const skinnable = !/Android|iP(hone|ad|od)|Mobile/i.test(navigator.userAgent) && !(/Mac/.test(navigator.platform || '') && navigator.maxTouchPoints > 1)
  && matchMedia('(any-pointer: fine)').matches && 'webkitdirectory' in HTMLInputElement.prototype && !!window.OffscreenCanvas && !!window.Worker && !!window.WebGL2RenderingContext;

// ── Data ────────────────────────────────────────────────────────────────────────────────────────
/** What the visitor chose under 换涂装: 'folder' (their game folder) and 'pic:<kind>:<id>' ({ blob, key, turn }). Only in this browser. */
async function kv(op, key, value) {
  let d;
  try {
    d = await new Promise((ok, no) => { const r = indexedDB.open('kobe-skins', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
    return await new Promise((ok, no) => {
      const t = d.transaction('kv', op === 'get' ? 'readonly' : 'readwrite'), s = t.objectStore('kv'), q = op === 'put' ? s.put(value, key) : op === 'clear' ? s.clear() : op === 'delete' ? s.delete(key) : s.get(key);
      t.oncomplete = () => ok(q.result);
      t.onerror = t.onabort = () => no(t.error);
    });
  } catch { return undefined; } finally { d?.close(); } // no storage in this window: nothing is remembered
}
const own = new Map(); // the same choices for this visit, as decoded pictures
async function mine(kind, id) {
  const key = kind + ':' + id;
  if (own.has(key)) return own.get(key);
  const saved = await kv('get', 'pic:' + key);
  if (!saved?.blob) return null;
  const img = await picture(URL.createObjectURL(saved.blob));
  if (img) own.set(key, { ...saved, img });
  return own.get(key) || null;
}

/** Pictures of the listed aircraft and missiles; a missing one is simply absent from the map. */
export async function gallery(units, weapons, size = 'hd') {
  const chosen = async (kind, list) => (skinnable ? (await Promise.all([...new Set(list.filter(Boolean))].map(async id => [id, (await mine(kind, id))?.img]))).filter(x => x[1]) : []);
  const [u, w] = await Promise.all([chosen('unit', units), chosen('weapon', weapons)]), rest = (list, has) => list.filter(id => !has.some(x => x[0] === id));
  const art = await official(rest(units, u), rest(weapons, w), size);
  u.forEach(([id, img]) => art.unit.set(id, img));
  w.forEach(([id, img]) => art.weapon.set(id, img));
  return art;
}
async function official(units, weapons, size = 'hd') {
  const art = { unit: new Map(), weapon: new Map(), offline: false };
  if (!window.KobeArt) await import('./unit-art.js?v=ia-7').catch(() => null);
  if (!window.KobeArt || !await window.KobeArt.ready()) return { ...art, offline: true };
  const load = (kind, list) => Promise.all([...new Set(list.filter(Boolean))].map(async id => {
    const img = await window.KobeArt.image(kind, id, size).catch(() => null);
    if (img) art[kind].set(id, img);
  }));
  await Promise.all([load('unit', units), load('weapon', weapons)]);
  return art;
}

const grounds = new Map();
/** Every other level: the game's own map picture, next to the aircraft pictures. index.json: { level: { b: bounds, lum } }. */
async function atlas(level) {
  const at = (window.KOBE_ART_BASE || 'https://suzumiyaharuhi719.github.io/kobe-viewer/art/') + 'maps/';
  const list = await keep(grounds, 'atlas', () => fetch(at + 'index.json').then(r => { if (!r.ok) throw Error('底图清单读取失败'); return r.json(); })).catch(() => ({}));
  const id = [level, 'air_' + level].find(x => Object.hasOwn(list, x));
  if (!id) return null;
  const file = await fetch(at + id + '.webp'); // read as a file: a picture from another address would lock the canvas
  if (!file.ok) throw Error('底图读取失败');
  const url = URL.createObjectURL(await file.blob()), image = await picture(url);
  URL.revokeObjectURL(url);
  return image && { image, bounds: list[id].b, lum: list[id].lum, label: '', layout: null };
}
/** Base map of a replay's level: picture, world bounds, runways where the tactical page knows them. Null when there is none. */
export const ground = (level, mission) => keep(grounds, level + '|' + mission, async () => {
  const list = await fetch(new URL('tactical-manifest.json', HERE)).then(r => { if (!r.ok) throw Error('底图清单读取失败'); return r.json(); });
  const item = list.levels.find(l => l.id === level);
  if (!item) return atlas(level);
  const [image, raw] = await Promise.all([
    picture(new URL(`tm-${level}.webp`, HERE).href),
    fetch(new URL(`tm-${level}.bin.gz`, HERE)).then(r => { if (!r.ok) throw Error('底图坐标读取失败'); return r.arrayBuffer(); }),
  ]);
  if (!image) throw Error('底图读取失败');
  let bytes = new Uint8Array(raw);
  if (bytes[0] === 31 && bytes[1] === 139) bytes = new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
  const end = 8 + new DataView(bytes.buffer).getUint32(4, true);
  const meta = JSON.parse(new TextDecoder().decode(bytes.subarray(8, end)));
  return { image, bounds: meta.bounds, lum: item.lum, label: item.label, layout: meta.layouts.find(l => l.mission === mission) || null };
}, 6);

const replays = new Map(), decoding = new Set();
let workerUrl = '';
/** Tracks and launch log of one replay, decoded once in a worker (on the page when module workers are missing). */
export const replay = (url, sid, names, progress) => keep(replays, sid, () => {
  const engine = window.KobeWtcbToolbar.fireLogEngine, module = new URL('share-track.js' + VERSION, HERE).href;
  const opts = { url: new URL(url, location.href).href, names, wasmModule: new URL('wtcb_wasm.js', HERE).href, wasmUrl: new URL('wtcb_wasm_bg.wasm', HERE).href };
  const onPage = async () => (await import(module)).run({ ...opts, engine: engine(), pause: true }, progress);
  return new Promise((ok, no) => {
    let worker, alive = false;
    try {
      workerUrl ||= URL.createObjectURL(new Blob([`const engine=(${engine})();
self.onmessage=async e=>{try{const {run}=await import(e.data.module);self.postMessage({up:1});
const res=await run({...e.data,engine},p=>self.postMessage({p}));self.postMessage({res});}catch(err){self.postMessage({error:String(err&&err.message||err)});}};`], { type: 'text/javascript' }));
      worker = new Worker(workerUrl, { type: 'module' });
    } catch { onPage().then(ok, no); return; }
    const stop = () => { worker.terminate(); no(Error('已取消')); };
    decoding.add(stop);
    const end = () => { decoding.delete(stop); worker.terminate(); };
    const fall = () => { end(); onPage().then(ok, no); };
    worker.onerror = e => { e.preventDefault?.(); if (alive) { end(); no(Error('解析录像时出错')); } else fall(); };
    worker.onmessage = ({ data }) => {
      if (data.up) alive = true;
      else if (data.p) progress(data.p);
      else if (data.res) { end(); ok(data.res); }
      else if (!alive) fall();
      else { end(); no(Error(data.error)); }
    };
    worker.postMessage({ ...opts, module });
  });
}, 6);
const stopReplays = () => { for (const stop of [...decoding]) { decoding.delete(stop); stop(); } };

/** Which of the pilot's names this replay uses: the current one, else a single former one. */
function nameIn(track, names) {
  const here = new Set(track.air.map(a => nick(a.pilot)));
  if (here.has(nick(names[0]))) return names[0];
  const old = names.filter(n => here.has(nick(n)));
  return new Set(old.map(nick)).size === 1 ? old[0] : '';
}

export const stage = p => (p.phase === 'download' ? '下载录像' + (p.total ? ' ' + Math.round(100 * p.got / p.total) + '%' : '')
  : '解析录像' + (p.at ? ' 已到 ' + Math.floor(p.at / 60) + ':' + String(Math.floor(p.at % 60)).padStart(2, '0') : ''));

/** How far a replay is, 0 to 1: the download, then the decoding up to the length of the match. */
export const portion = (p, length) => (p.phase === 'download' ? 0.3 * (p.total ? p.got / p.total : 0) : 0.3 + 0.7 * Math.min(1, (p.at || 0) / (length || 900)));

/** Everything a view needs. `say` reports what is being waited for. */
async function collect(src, o, say, show = () => {}) {
  const { person } = src;
  const d = {
    ...src, hide: o.hide, trace: o.trace, veil: o.hide || !o.foes, clean: drawable, site: SITE, notes: [],
    seed: { career: 3, plane: 11, match: 23 }[o.kind],
    person: o.hide ? { name: HIDDEN, tag: '', title: '' } : { ...person, name: drawable(person.name) || '未命名', tag: drawable(person.tag) },
  };
  const avatar = picture(o.hide ? './avatars/cardicon_default.webp' : person.avatar);
  const made = '生成于 ' + src.date(Date.now() / 1000);
  const span = rows => (rows.length ? `${src.shortDay(rows.at(-1).ts)} 至 ${src.shortDay(rows[0].ts)}` : '');

  if (o.kind !== 'match') {
    say('读取战绩');
    let res;
    const read = async cid => { res = await src.dossier(o.era, o.days, cid); Object.assign(d, res, { siteStats: res.site, site: SITE, scopeLabel: res.label }); };
    await read(o.kind === 'plane' ? o.cid : null);
    if (!res.rows.length) throw Object.assign(Error('这个范围内没有出击记录，换个版本或时间窗'), { quiet: true });
    if (o.kind === 'plane') {
      d.p = res.planes.find(p => p.cid === o.cid);
      if (!d.p) { // not flown in this version or time window: take the one flown most there, and say so
        const [p] = res.planes;
        d.notes.push(`这个范围里没开过 ${splitCraft(src.planeInfo(o.cid).name)[0]}，换成开得最多的 ${splitCraft(p.name)[0]}`);
        await read(p.cid);
        d.p = res.planes.find(x => x.cid === p.cid);
        show({ cid: p.cid });
      }
      d.base = res.site?.planes?.get(d.p.id) || null;
    }
    const rows = o.kind === 'plane' ? d.p.rows : res.rows;
    d.source = `数据来自本站收录的 ${src.num(rows.length)} 局公开回放（${span(rows)}）。${made}。`;
    say('载入图片');
    const units = o.kind === 'plane' ? [d.p.id] : [...res.planes.slice(0, 4).map(p => p.id), src.planeInfo(topMatch(res.rows).cid).id];
    const arms = res.arms.filter(x => x.v[0] >= 1).slice(0, 4);
    [d.art, d.avatar] = await Promise.all([gallery(units, arms.map(x => x.mid)), avatar]);
    d.shown = [...new Set(units)].filter(Boolean).map(id => ({ kind: 'unit', id, name: res.planes.find(p => p.id === id)?.name || id })).concat(arms.map(x => ({ kind: 'weapon', id: x.mid, name: x.name })));
  } else {
    say('读取计分板');
    Object.assign(d, await src.match(o.gid));
    d.me = d.people.find(p => p.me);
    if (!d.me) throw Error('计分板里没有找到这名飞行员');
    d.scopeLabel = src.eraLabel(d.g.era) + ' · ' + src.shortDate(d.g.ts);
    d.track = d.base = d.story = null;
    d.reason = d.source.reason || '';
    if (d.source.url) {
      try {
        const track = await replay(d.source.url, d.g.sid, person.names, p => say(stage(p), portion(p, d.g.duration)));
        d.replayName = nameIn(track, person.names);
        if (d.replayName) {
          d.track = { ...track, air: track.air.map(a => ({ ...a, me: nick(a.pilot) === nick(d.replayName) })) };
          d.story = story(d);
        }
        if (d.story) d.base = await ground(track.level, track.mission).catch(err => { d.notes.push(err.message + '，轨迹画在网格上'); return null; });
        else d.reason = '录像里的昵称和档案对不上，不能确定哪条轨迹是本人';
      } catch (err) {
        d.reason = '录像没能读出来（' + err.message + '）';
        d.notes.push(d.reason + '。成绩部分仍可导出');
        d.retry = true;
      }
    }
    d.source = `成绩取自本站收录的计分板${d.story ? '，轨迹和击杀取自同一局的公开录像' : ''}。${made}。`;
    say('载入图片');
    // My own skin belongs on my aircraft only, not on an opponent who flew the same type.
    const st = d.story, small = [...(st && o.parts.kills && st.kills.length <= 6 ? st.kills : []), ...(st && o.parts.threats ? st.threats : [])].map(x => x.who?.id), rounds = st && o.parts.arms ? st.arms.flatMap(x => x.art) : [];
    let rest;
    [d.art, rest, d.mine, d.avatar, d.usual] = await Promise.all([official([d.me.id], []), official(small, rounds, 'sm'), skinnable ? mine('unit', d.me.id) : null, avatar, d.usual || person.usual]);
    for (const [id, img] of rest.unit) if (!d.art.unit.has(id)) d.art.unit.set(id, img);
    d.art.weapon = rest.weapon;
    d.shown = [{ kind: 'unit', id: d.me.id, name: d.me.craftName }];
  }
  if (d.art.offline && !d.art.unit.size && !d.mine) d.notes.push('载具图库没有连上，这张图不带飞机图片');
  return d;
}

function fileName(o, d) {
  const what = o.kind === 'plane' ? splitCraft(d.p.name)[0] : o.kind === 'match' ? d.mapParts(d.g.map).name + '_' + d.me.k + '杀' : '';
  const day = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Shanghai' }).format(o.kind === 'match' ? d.g.ts * 1000 : Date.now()).replaceAll('-', '');
  return ['KOBE', o.hide ? '' : d.person.name, FILE_KIND[o.kind], what, day].filter(Boolean).join('_').replace(/[\\/:*?"<>|\s\u0000-\u001f]+/g, '-').slice(0, 120) + '.png';
}

// ── Dialog ──────────────────────────────────────────────────────────────────────────────────────
let box, src, opt, book, from = null, job = 0, out = null, slow = 0;
let look = '', blocks = []; // what the preview should show next ('lines', 'added'), and the blocks of the last image
const $ = q => box.querySelector(q);
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches || !box.animate;

export const seg = (name, label, list, now) => `<div class="sc-field"><span class="sc-label" id="sc-${name}">${label}</span><div class="pd-switch" role="group" aria-labelledby="sc-${name}">${list
  .map(([v, t]) => `<button type="button" data-sc="${name}" data-sc-val="${v}" aria-pressed="${String(v) === String(now)}">${t}</button>`).join('')}</div></div>`;
export const pick = (name, label, html) => `<div class="sc-field"><label class="sc-label" for="sc-${name}">${label}</label><select class="ui-select" id="sc-${name}" data-sc-pick="${name}">${html}</select></div>`;

function planeOptions() {
  const count = new Map();
  for (const r of src.history) count.set(r.cid, (count.get(r.cid) || 0) + 1);
  return [...count].sort((a, b) => b[1] - a[1]).map(([cid, n]) => `<option value="${cid}"${cid === opt.cid ? ' selected' : ''}>${esc(src.planeInfo(cid).name)}（${n} 局）</option>`).join('');
}
function matchOptions() {
  const row = r => `<option value="${r.game}"${r.game === opt.gid ? ' selected' : ''}>${esc(`${src.shortDate(r.ts)} ${src.mapParts(r.map).name} · ${r.k} 杀 · ${['负', '平', '胜'][r.outcome]}`)}</option>`;
  const latest = src.history.slice(0, 100), shown = new Set(latest.map(r => r.game));
  const best = src.history.filter(r => r.k >= src.MULTI_KILL && !shown.has(r.game)).sort((a, b) => b.k - a.k).slice(0, 30);
  best.forEach(r => shown.add(r.game));
  const chosen = shown.has(opt.gid) ? [] : src.history.filter(r => r.game === opt.gid);
  const group = (label, list) => (list.length ? `<optgroup label="${label}">${list.map(row).join('')}</optgroup>` : '');
  return group('当前选中', chosen) + group('最近 ' + latest.length + ' 局', latest) + group('更早的多杀局', best);
}

// Whose lines the map shows. The choice stays for the next image.
const TRACES = [['me', '只看本人'], ['team', '本队'], ['all', '全部']];
const recall = (key, or) => { try { return localStorage.getItem('kobe.share.' + key) ?? or; } catch { return or; } };
const remember = (key, value) => { try { localStorage.setItem('kobe.share.' + key, value); } catch { /* only for this visit */ } };
const traceOption = () => seg('trace', '飞行路线', TRACES, opt.trace);

/** 内容: which blocks the image holds, per kind of image. Only what differs from the usual image is kept. */
const chosen = () => { try { return JSON.parse(recall('parts', '')) || {}; } catch { return {}; } };
export const partsOf = kind => { const own = chosen()[kind] || {}; return Object.fromEntries((book.parts?.(kind) || []).map(([key, , usual]) => [key, !!(own[key] ?? usual)])); };
function partOptions() {
  const list = book.parts?.(opt.kind) || [];
  return !list.length ? '' : `<div class="sc-field sc-parts"><span class="sc-label" id="sc-parts">内容</span><div role="group" aria-labelledby="sc-parts">${list
    .map(([key, label]) => `<button type="button" data-sc-part="${key}" aria-pressed="${opt.parts[key]}">${label}</button>`).join('')}</div></div>`;
}
function togglePart(b) {
  const key = b.dataset.scPart, all = chosen(), usual = !!book.parts(opt.kind).find(x => x[0] === key)[2], own = { ...all[opt.kind] };
  opt.parts = { ...opt.parts, [key]: !opt.parts[key] };
  if (opt.parts[key] === usual) delete own[key]; else own[key] = opt.parts[key] ? 1 : 0;
  remember('parts', JSON.stringify({ ...all, [opt.kind]: own }));
  b.setAttribute('aria-pressed', String(opt.parts[key]));
  look = opt.parts[key] ? 'added' : '';
  if (key === book.tied) { options(); $(`[data-sc-part="${key}"]`).focus({ preventScroll: true }); } // controls that belong to this block come and go with it
  make();
}

function pilotOptions() {
  const scope = opt.kind !== 'match';
  return (scope ? '' : pick('gid', '对局', matchOptions()) + traceOption() + `<label class="sc-check"><input type="checkbox" data-sc-foes ${opt.foes ? 'checked' : ''}><span>显示其他玩家的昵称</span></label>`)
    + (opt.kind === 'plane' ? pick('cid', '载具', planeOptions()) : '')
    + (scope ? seg('era', '游戏版本', src.eras, opt.era) + seg('days', '时间范围', [[0, '永久'], [30, '30 天'], [7, '7 天'], [1, '24 小时']], opt.days) : '');
}
const options = () => { // a rebuilt list gives the keyboard its place back
  const held = document.activeElement?.dataset?.scPick;
  $('.sc-options').innerHTML = book.options(opt, src) + partOptions();
  $('[data-sc-hide]').closest('label').hidden = !!book.nameless?.(opt); // no names on this image: nothing to hide
  if (held) $(`[data-sc-pick="${held}"]`)?.focus({ preventScroll: true });
};

/** The block at the foot of every image (name, address, code). The choice stays for the next image. */
const promo = () => recall('promo', '1') !== '0';

function shell() {
  if (!document.querySelector('link[data-share-card]')) { // pages normally link it, so opening costs no restyle
    const link = Object.assign(document.createElement('link'), { rel: 'stylesheet', href: new URL('share-card.css' + VERSION, HERE).href });
    link.dataset.shareCard = '';
    document.head.append(link);
    link.ready = new Promise(done => { link.onload = link.onerror = done; });
  }
  box = document.createElement('dialog');
  box.id = 'shareCard';
  box.setAttribute('aria-labelledby', 'sc-title');
  box.innerHTML = `<div class="sc-head"><h2 id="sc-title">导出长图</h2>
      <button type="button" class="pd-modal-close" data-sc-close aria-label="关闭"><svg class="ui-icon" viewBox="0 0 16 16" aria-hidden="true"><path d="m4 4 8 8M12 4l-8 8"/></svg></button></div>
    <div class="sc-stage" tabindex="0" role="region" aria-label="长图预览"><div class="sc-paper"></div></div>
    <button type="button" class="sc-zoom" data-sc-zoom aria-pressed="false" hidden>放大看细节</button>
    <div class="sc-side">
      ${Object.keys(book.kinds).length > 1 ? seg('kind', '类型', Object.entries(book.kinds), '') : ''}
      <div class="sc-options"></div>
      <div class="sc-skins" role="group" aria-label="图片" hidden></div>
      <label class="sc-check"><input type="checkbox" data-sc-hide><span>隐藏昵称</span></label>
      <label class="sc-check"><input type="checkbox" data-sc-promo${promo() ? ' checked' : ''}><span>底部带网站信息和二维码</span></label>
      <p class="sc-note" role="status"></p>
    </div>
    <div class="sc-save"><div class="sc-progress" role="progressbar" aria-label="生成进度" aria-valuemin="0" aria-valuemax="100"><i></i></div>
      <button type="button" class="sc-main" data-sc-save>保存 PNG</button>
      <button type="button" class="sc-main sc-stop" data-sc-stop>取消</button>
      <button type="button" class="sc-alt" data-sc-copy>复制图片</button>
      <button type="button" class="sc-alt" data-sc-send>转发</button></div>`;
  document.body.append(box);
  $('[data-sc-copy]').hidden = !(navigator.clipboard?.write && window.ClipboardItem);
  let canSend = false;
  try { canSend = !!navigator.canShare?.({ files: [new File([''], 'a.png', { type: 'image/png' })] }); } catch { /* no file sharing */ }
  $('[data-sc-send]').hidden = !canSend;
  box.addEventListener('click', click);
  box.addEventListener('change', change);
  box.addEventListener('cancel', e => { e.preventDefault(); shut(); });
  window.addEventListener('kobe:accent-change', () => { if (box.open) make(); });
}

function status(text, share = null, tone = '') {
  const note = $('.sc-note'), bar = $('.sc-progress');
  if (note.textContent !== text) note.textContent = text;
  note.dataset.tone = tone;
  bar.classList.toggle('is-on', share != null);
  if (share != null) {
    bar.firstElementChild.style.transform = `scaleX(${share})`;
    bar.setAttribute('aria-valuenow', Math.round(100 * share));
  }
}
function ready(on) {
  for (const b of box.querySelectorAll('.sc-save button:not(.sc-stop)')) b.disabled = !on;
  box.dataset.state = on ? 'ready' : 'busy';
  // Most images are ready at once; the way out appears when this one takes longer.
  clearTimeout(slow);
  delete box.dataset.slow;
  if (!on) slow = setTimeout(() => { if (box.dataset.state === 'busy') box.dataset.slow = ''; }, 700);
}

/** One line for each picture in the finished image. */
function skinRows(d) {
  const at = $('.sc-skins'), seen = document.activeElement?.closest?.('.sc-skins') ? document.activeElement.dataset.scSkin : null;
  at.hidden = !skinnable || !d.shown.length;
  if (at.hidden) return;
  at.innerHTML = d.shown.map(({ kind, id, name }) => {
    const img = kind === 'unit' && d.mine || d.art[kind].get(id), src = (img?.img || img)?.src;
    return `<button type="button" data-sc-skin="${kind}:${esc(id)}">${src ? `<img src="${esc(src)}" alt="" crossorigin="anonymous">` : '<i></i>'}<span>${esc(splitCraft(name)[0])}</span><em>换涂装</em></button>`;
  }).join('');
  if (seen) [...at.children].find(b => b.dataset.scSkin === seen)?.focus({ preventScroll: true });
}
let skins = null;
async function changeSkin(b) {
  const [kind, ...rest] = b.dataset.scSkin.split(':'), id = rest.join(':'), key = kind + ':' + id, who = out?.data.shown.find(x => x.kind === kind && x.id === id);
  if (b.getAttribute('aria-busy')) return;
  b.setAttribute('aria-busy', 'true');
  try { skins ||= await import('./skin-ui.js' + SKIN); } catch { toast('换涂装没能载入，检查网络后再点一次'); return; } finally { b.removeAttribute('aria-busy'); }
  await skins.openSkins({ box, kv, kind, id, name: who?.name || id, picture: b.querySelector('img')?.src || '', from: b, chosen: await mine(kind, id),
    async done({ blob, key: skin, turn, official: plain }) {
      if (plain) { own.delete(key); await kv('delete', 'pic:' + key); } else {
        const img = await picture(URL.createObjectURL(blob));
        own.set(key, { blob, key: skin, turn, img });
        kv('put', 'pic:' + key, { blob, key: skin, turn });
        if (b.isConnected && b.querySelector('img')) b.querySelector('img').src = img.src;
      }
      make();
    },
    cleared() { own.clear(); make(); } });
  ([...$('.sc-skins').children].find(x => x.dataset.scSkin === key) || $('[data-sc-save]')).focus({ preventScroll: true });
}

/** Put the new picture over the old one and uncover it from the top; the old one stays until it is covered. */
function present(canvas, label) {
  const paper = $('.sc-paper'), old = [...paper.children], wrap = document.createElement('div');
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', label);
  wrap.className = 'sc-sheet';
  wrap.append(canvas);
  paper.append(wrap);
  const drop = () => old.forEach(el => { el.querySelector('canvas')?.setAttribute('width', 0); el.remove(); });
  if (!old.length || calm()) { drop(); return; }
  const h = $('.sc-stage').clientHeight + $('.sc-stage').scrollTop, full = wrap.offsetHeight || 1;
  const cut = Math.max(0, 100 - 100 * h / full).toFixed(2);
  wrap.classList.add('is-over');
  wrap.animate([{ clipPath: 'inset(0 0 100% 0)' }, { clipPath: `inset(0 0 ${cut}% 0)` }], { duration: 460, easing: 'cubic-bezier(0.4, 0, 0.1, 1)' })
    .finished.catch(() => {}).then(() => { wrap.classList.remove('is-over'); drop(); });
}

/** A change further down would go unseen: bring the maps, or the block that was just added, into the preview. */
function reveal(canvas, now) {
  const at = look === 'lines' ? now.find(([title]) => /^(飞行|第 \d+ (回合|局))/.test(title)) : look === 'added' ? now.find(([title]) => !blocks.includes(title)) : null, area = $('.sc-stage');
  look = '';
  blocks = now.map(x => x[0]);
  if (at) area.scrollTo({ top: area.scrollTop + canvas.getBoundingClientRect().top - area.getBoundingClientRect().top + at[1] * canvas.offsetWidth / 1080 - 12, behavior: calm() ? 'auto' : 'smooth' });
}

async function make() {
  const mine = ++job, o = { ...opt }, stale = () => mine !== job || !box.open, t0 = performance.now();
  ready(false);
  out = null;
  const wait = $('.sc-paper').childElementCount === 0;
  if (wait) $('.sc-paper').innerHTML = '<div class="sc-wait"></div>';
  status(book.first, 0);
  try {
    let far = 0.05; // how much of the bar the download took
    const d = await book.collect(src, o, (text, part = 0) => { if (!stale()) status(text, far = Math.max(far, 0.05 + 0.65 * part)); },
      picked => { if (!stale()) { Object.assign(opt, picked); options(); } }); // what the book chose where nothing was chosen yet
    if (stale()) return;
    d.promo = o.promo;
    d.on = key => o.parts[key] !== false;
    const t1 = performance.now();
    status('排版', far + 0.03);
    const view = book.view(o, d);
    const sheet = await compose(view, theme());
    if (stale()) return;
    const t2 = performance.now();
    const shot = await paint(sheet, { seed: d.seed, limit: window.KOBE_SHARE_LIMIT, cancelled: stale, onProgress: p => status('绘制', far + 0.03 + (0.82 - far) * p) });
    if (!shot || stale()) return;
    const name = book.fileName(o, d), t3 = performance.now();
    present(shot.canvas, book.title(o, d) + '。' + sheet.words.slice(0, 60).join('，'));
    $('.sc-zoom').hidden = false;
    reveal(shot.canvas, sheet.sections);
    status('编码 PNG', 0.9);
    const blob = await toBlob(shot.canvas);
    if (stale()) return;
    out = { kind: o.kind, blob, name, width: shot.canvas.width, height: shot.canvas.height, scale: shot.scale, words: sheet.words, data: d,
      ms: { data: t1 - t0, layout: t2 - t1, paint: t3 - t2, encode: performance.now() - t3, total: performance.now() - t0 } };
    window.KobeShare = { last: out };
    skinRows(d);
    status([`${shot.canvas.width} × ${shot.canvas.height} · ${(blob.size / 1048576).toFixed(1)} MB`, ...d.notes].join('。'), null, d.notes.length ? 'warn' : '');
    ready(true);
  } catch (err) {
    if (stale()) return;
    window.KobeShare = { last: null, error: err };
    if (wait || !$('.sc-sheet')) $('.sc-paper').innerHTML = '';
    status('没能生成：' + (err?.message || err), null, 'bad');
    box.dataset.state = 'error';
    if (!err?.quiet) $('.sc-note').insertAdjacentHTML('beforeend', ' <button type="button" class="sc-retry" data-sc-retry>重试</button>');
  }
}

function save() {
  const url = URL.createObjectURL(out.blob), a = Object.assign(document.createElement('a'), { href: url, download: out.name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
const toast = text => window.KobeSiteChrome?.toast?.(text);

async function click(e) {
  if (e.target === box) { shut(); return; }
  const sheet = e.target.closest('.sc-sheet');
  if (sheet) { zoom(e); return; }
  const b = e.target.closest('button');
  if (!b) return;
  const s = b.dataset;
  if (s.scSkin) changeSkin(b);
  else if (s.scClose !== undefined) shut();
  else if (s.scZoom !== undefined) zoom();
  else if (s.scRetry !== undefined) make();
  else if (s.scStop !== undefined) cancel();
  else if (s.scSave !== undefined && out) save();
  else if (s.scCopy !== undefined && out) {
    try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': out.blob })]); toast('图片已复制，可以直接粘贴'); } catch { toast('浏览器不允许复制图片，请改用保存'); }
  } else if (s.scSend !== undefined && out) {
    try { await navigator.share({ files: [new File([out.blob], out.name, { type: 'image/png' })] }); } catch (err) { if (err?.name !== 'AbortError') toast('没能打开系统转发，请改用保存'); }
  } else if (s.scPart) togglePart(b);
  else if (s.sc) {
    const v = s.sc === 'kind' ? s.scVal : book.cast(s.scVal);
    if (opt[s.sc] === v) return;
    opt[s.sc] = v;
    for (const x of b.parentElement.children) x.setAttribute('aria-pressed', String(x === b));
    if (s.sc === 'trace') { remember('trace', v); look = 'lines'; }
    if (s.sc === 'kind') { opt.parts = partsOf(v); options(); $('.sc-stage').scrollTo({ top: 0, behavior: calm() ? 'auto' : 'smooth' }); }
    else if (book.picked?.(opt, s.sc, src)) options();
    make();
  }
}
function change(e) {
  const s = e.target.dataset;
  if (s.scHide !== undefined) { opt.hide = e.target.checked; if (book !== pilotBook) options(); }
  else if (s.scFoes !== undefined) opt.foes = e.target.checked;
  else if (s.scPromo !== undefined) {
    opt.promo = e.target.checked;
    remember('promo', opt.promo ? '1' : '0');
  }
  else if (s.scPick) { if (s.scPick === 'trace') look = 'lines'; opt[s.scPick] = book.cast(e.target.value); if (book.picked?.(opt, s.scPick, src)) options(); }
  else return;
  make();
}

/** Whole width ⇄ one image pixel per screen pixel, around the point that was clicked. */
function zoom(e) {
  const area = $('.sc-stage'), c = area.querySelector('.sc-sheet:last-child canvas'), on = !box.classList.contains('is-zoomed');
  if (!c) return;
  const r = c.getBoundingClientRect(), a = area.getBoundingClientRect();
  const x = e ? e.clientX : a.left + a.width / 2, y = e ? e.clientY : a.top + a.height / 3;
  const u = (x - r.left) / r.width, v = (y - r.top) / r.height;
  box.style.setProperty('--sc-full', c.width / Math.max(1, devicePixelRatio) + 'px');
  box.classList.toggle('is-zoomed', on);
  $('.sc-zoom').textContent = on ? '看整张' : '放大看细节';
  $('.sc-zoom').setAttribute('aria-pressed', String(on));
  const n = c.getBoundingClientRect();
  area.scrollLeft += n.left + u * n.width - x;
  area.scrollTop += n.top + v * n.height - y;
  if (!calm()) c.animate([{ transformOrigin: `${u * 100}% ${v * 100}%`, transform: `scale(${r.width / n.width})` }, { transformOrigin: `${u * 100}% ${v * 100}%`, transform: 'none' }], { duration: 320, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' });
}

/** The dialog grows out of the button that opened it and folds back into it. */
function travel(back) {
  const b = from?.isConnected ? from.getBoundingClientRect() : null, r = box.getBoundingClientRect();
  const seen = b && b.width && b.bottom > 0 && b.top < innerHeight;
  const start = seen
    ? { transformOrigin: '0 0', transform: `translate(${b.left - r.left}px, ${b.top - r.top}px) scale(${b.width / r.width}, ${b.height / r.height})`, opacity: 0 }
    : { transformOrigin: '50% 50%', transform: 'scale(0.96)', opacity: 0 };
  const end = { transformOrigin: start.transformOrigin, transform: 'none', opacity: 1 };
  const inner = [...box.children];
  inner.forEach(el => el.animate(back ? [{ opacity: 1 }, { opacity: 0 }] : [{ opacity: 0 }, { opacity: 0, offset: 0.12 }, { opacity: 1 }], { duration: back ? 110 : 420, fill: back ? 'forwards' : 'none' }));
  // Solid almost at once: a see-through sheet over the page is only noise.
  const solid = { ...start, opacity: 1 };
  return box.animate(!seen ? (back ? [end, start] : [start, end]) : back ? [end, { ...solid, offset: 0.8, transform: `${start.transform}` }, start] : [start, { opacity: 1, offset: 0.08 }, end], { duration: back ? 260 : 420, easing: back ? 'cubic-bezier(0.4, 0, 0.2, 1)' : 'cubic-bezier(0.16, 1, 0.3, 1)', fill: back ? 'forwards' : 'none' }).finished.catch(() => {});
}

async function shut() {
  if (!box.open || box.classList.contains('is-leaving') || skins?.leave()) return;
  job++;
  stopReplays();
  box.classList.add('is-leaving');
  if (!calm()) await travel(true);
  box.close();
  box.getAnimations({ subtree: true }).forEach(a => a.cancel());
  box.classList.remove('is-leaving', 'is-zoomed');
  $('.sc-paper').querySelectorAll('canvas').forEach(c => { c.width = 0; });
  $('.sc-paper').innerHTML = '';
  $('.sc-zoom').hidden = true;
  $('.sc-zoom').textContent = '放大看细节';
  $('.sc-skins').hidden = true;
  skins?.stop();
  out = null;
  if (from?.isConnected) from.focus({ preventScroll: true });
}

/** The way out of a long download: what was on show stays, nothing new is made. */
function cancel() {
  job++;
  stopReplays();
  if (!$('.sc-sheet')) $('.sc-paper').innerHTML = '';
  status('已取消。');
  box.dataset.state = 'error';
  $('.sc-note').insertAdjacentHTML('beforeend', ' <button type="button" class="sc-retry" data-sc-retry>重新生成</button>');
  $('.sc-retry').focus({ preventScroll: true });
}

// What the pilot page exports. cast: how an option's text becomes its value.
const pilotBook = {
  kinds: KINDS, first: '读取战绩', cast: v => (Number.isNaN(Number(v)) ? v : Number(v)), parts: kind => ({ ...OWN_PARTS, match: PARTS })[kind], options: pilotOptions, collect, fileName,
  view: (o, d) => ({ career, plane, match })[o.kind](d),
  title: (o, d) => KINDS[o.kind] + '长图：' + (o.hide ? HIDDEN : d.person.name),
  start(src, { kind, id }) {
    const main = new Map();
    for (const r of src.history) main.set(r.cid, (main.get(r.cid) || 0) + 1);
    return {
      kind, era: src.scope.era, days: src.scope.days, foes: true,
      cid: kind === 'plane' && id != null ? id : [...main].sort((a, b) => b[1] - a[1])[0]?.[0],
      gid: kind === 'match' && id != null ? id : src.history[0]?.game,
    };
  },
};

// An opened scoreboard, on any page: the image of that match for one of its pilots, whoever the visitor picks.
// The source brings { g, people, source, person(seat) } and the page's formatters; `id` is the seat to start with.
function boardOptions() {
  const team = side => src.people.map((p, seat) => [p, seat]).filter(([p]) => p.side === side).sort(([a], [b]) => b.score - a.score)
    .map(([p, seat]) => `<option value="${seat}"${seat === opt.seat ? ' selected' : ''}>${esc(`${p.name} · ${splitCraft(p.craftName)[0]} · ${p.k} 杀`)}</option>`).join('');
  return pick('seat', '飞行员', [1, 2].map(side => `<optgroup label="队伍 ${side}">${team(side)}</optgroup>`).join(''))
    + traceOption() + `<label class="sc-check"><input type="checkbox" data-sc-foes ${opt.foes ? 'checked' : ''}><span>显示其他玩家的昵称</span></label>`;
}
export const boardBook = {
  ...pilotBook, kinds: { match: KINDS.match }, first: '读取计分板', options: boardOptions,
  start: (src, { id }) => ({ kind: 'match', seat: id, foes: true }),
  async collect(src, o, say, show) {
    const { g } = src, side = src.people[o.seat].side;
    const totals = [1, 2].map(team => src.people.filter(p => p.side === team)
      .reduce((t, p) => ({ n: t.n + 1, k: t.k + p.k, d: t.d + p.d, f: t.f + p.f, score: t.score + p.score }), { n: 0, k: 0, d: 0, f: 0, score: 0 }));
    const board = { g, row: { outcome: !g.winner ? 1 : side === g.winner ? 2 : 0 }, people: src.people.map((p, seat) => ({ ...p, me: seat === o.seat })), source: src.source, totals };
    return collect({ ...src, person: await src.person(o.seat), match: async () => board }, o, say, show);
  },
};

/** For controls a book draws itself: the choice has changed, make the image again. */
export const redraw = () => { if (box?.open) make(); };
export function settle(key, value) {
  if (!box?.open || opt[key] === value) return;
  opt[key] = value;
  if (book.picked?.(opt, key, src)) options();
  $('.sc-stage').scrollTo({ top: 0, behavior: calm() ? 'auto' : 'smooth' });
  make();
}

export async function openShare(source, { kind = 'career', id = null, from: button = null } = {}) {
  book = source.book || pilotBook;
  if (!box) shell();
  await document.querySelector('link[data-share-card]').ready;
  if (box.open) return;
  src = source;
  from = button;
  opt = { trace: recall('trace', 'me'), ...book.start(src, { kind, id }), hide: $('[data-sc-hide]').checked, promo: $('[data-sc-promo]').checked };
  opt.parts = partsOf(opt.kind);
  for (const b of box.querySelectorAll('[data-sc="kind"]')) b.setAttribute('aria-pressed', String(b.dataset.scVal === opt.kind));
  options();
  box.showModal();
  $('.sc-stage').scrollTop = 0;
  if (!calm()) travel(false);
  make();
}
