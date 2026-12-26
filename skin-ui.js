// 换涂装: a second sheet inside the export dialog. The visitor's own game files dress the aircraft or missile, all in
// skin-worker.js on this computer. This file is loaded on the first press of 换涂装.
import { FOLDERS, wanted } from './skin-tex.js?v=skin-2';

const HERE = new URL('./', import.meta.url), WORKER = 'skin-worker.js?v=skin-2';
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const EASE = 'cubic-bezier(0.16, 1, 0.3, 1)';

// ── Worker ──────────────────────────────────────────────────────────────────────────────────────
let worker = null, serial = 0, opened = false;
const calls = new Map();
let onProgress = () => {};
function start() {
  if (worker) return;
  worker = new Worker(new URL(WORKER, HERE), { type: 'module' });
  const dead = text => { const all = [...calls.values()]; calls.clear(); stop(); all.forEach(c => c.no(Object.assign(Error(text), { dead: true }))); };
  worker.onerror = e => { e.preventDefault?.(); dead('换涂装的程序没能启动，请刷新页面再试'); };
  worker.onmessage = ({ data }) => {
    const c = calls.get(data.id);
    if (!c) return;
    if (data.progress) { onProgress(data.progress); return; }
    calls.delete(data.id);
    if (data.error) c.no(Object.assign(Error(data.error), { known: data.known })); else c.ok(data.ok);
  };
}
const ask = (op, arg) => new Promise((ok, no) => { start(); calls.set(++serial, { ok, no }); worker.postMessage({ id: serial, op, arg }); });
/** Ends the worker with everything it holds, the graphics memory included. */
export function stop() {
  worker?.terminate();
  worker = null;
  opened = false;
  const left = [...calls.values()];
  calls.clear();
  left.forEach(c => c.no(Object.assign(Error('已停止'), { stopped: true })));
}
let current = null;
/** Close the open sheet. False when there is none. */
export function leave() { current?.(); return !!current; }

// ── The game folder ─────────────────────────────────────────────────────────────────────────────
let picked = null; // [[path, File], ...] when the browser cannot keep a handle; good until the page is closed
const fromInput = files => [...files].map(f => [f.webkitRelativePath.split('/').slice(1).join('/'), f]);
const game = list => list.filter(([p]) => wanted(p.toLowerCase()));
const entries = async dir => { const r = dir.createReader(), out = []; for (;;) { const part = await new Promise((ok, no) => r.readEntries(ok, no)); if (!part.length) return out; out.push(...part); } };
const child = (dir, path) => new Promise(ok => dir.getDirectory(path, {}, ok, () => ok(null)));
const fileOf = e => new Promise((ok, no) => e.file(ok, no));
async function walk(dir, path, deep, keep, out) {
  for (const e of await entries(dir)) {
    const p = path + e.name;
    if (e.isFile) { if (keep(p)) out.push([p, await fileOf(e)]); } else if (deep) await walk(e, p + '/', deep - 1, keep, out);
    if (out.length > 60000) throw Error('文件太多');
  }
}
const isGame = dir => new Promise(ok => dir.getFile('aces.vromfs.bin', {}, () => ok(true), () => ok(false)));
async function fromEntry(root) {
  const out = [];
  await Promise.all(FOLDERS.map(async ([p, deep]) => { const d = p ? await child(root, p) : root; if (d) await walk(d, p ? p + '/' : '', deep, q => wanted(q.toLowerCase()), out); }));
  return out;
}

// ── Sheet ───────────────────────────────────────────────────────────────────────────────────────
/** o: { box, kv, kind, id, name, picture, from, chosen, done(result), cleared() }. Resolves when the sheet has gone. */
export async function openSkins(o) {
  if (!document.querySelector('link[data-skin]')) {
    const link = Object.assign(document.createElement('link'), { rel: 'stylesheet', href: new URL('skin.css?v=skin-2', HERE).href });
    link.dataset.skin = '';
    await new Promise(r => { link.onload = link.onerror = r; document.head.append(link); });
  }
  const wide = o.kind === 'unit', el = document.createElement('section');
  el.className = 'sk';
  el.setAttribute('aria-labelledby', 'sk-title');
  el.innerHTML = `<div class="sk-stage"><div class="sk-view" data-kind="${o.kind}">${o.picture ? `<img src="${esc(o.picture)}" alt="">` : ''}</div>
      <p class="sk-hint" hidden>拖动转角度，滚轮缩放<button type="button" data-sk="reset" hidden>回到默认角度</button></p></div>
    <div class="sk-side">
      <div class="sk-head"><button type="button" class="sk-back" data-sk="back" aria-label="返回长图"><svg class="ui-icon" viewBox="0 0 16 16" aria-hidden="true"><path d="M10 3 5 8l5 5"/></svg></button><h2 id="sk-title" tabindex="-1">${esc(o.name)}</h2></div>
      <div class="sk-body"></div>
      <p class="sk-note" role="status"></p>
      <div class="sk-foot"><div class="sc-progress" role="progressbar" aria-label="进度" aria-valuemin="0" aria-valuemax="100"><i></i></div><button type="button" class="sc-main" data-sk="use" disabled>用这张图</button></div>
    </div><input type="file" data-sk-file hidden multiple>`;
  const $ = q => el.querySelector(q), stage = $('.sk-view'), others = [...o.box.children];
  let alive = true, list = [], key = null, turn = { yaw: 0, pitch: 0, zoom: 1 }, ready = false, busy = 0, left;
  const gone = new Promise(r => { left = r; });

  const note = (text, tone = '') => { const n = $('.sk-note'); if (n.textContent !== text) n.textContent = text; n.dataset.tone = tone; };
  const bar = at => { const b = $('.sc-progress'); b.classList.toggle('is-on', at != null); if (at != null) { b.firstElementChild.style.transform = `scaleX(${at})`; b.setAttribute('aria-valuenow', Math.round(at * 100)); } };
  const lock = on => { busy += on ? 1 : -1; $('[data-sk="use"]').disabled = busy > 0 || !ready; };
  onProgress = p => { if (alive) { note(p.text + (p.at ? ` ${Math.round(p.at * 100)}%` : '')); bar(p.at ?? 0.03); } };
  /** Run a job: errors become the one line below the list. */
  async function work(job) {
    lock(true);
    try { return await job(); } catch (e) {
      if (!alive || e.stopped) return undefined;
      note(e.message, 'bad');
      if (e.dead) { ready = false; choose(e.message); }
      return undefined;
    } finally { if (alive) { bar(null); lock(false); } }
  }

  // ── Picture ──
  let drawing = false, level = 3; // 0 = quick picture due, 1 and 2 = cleaner ones due, 3 = nothing to draw
  const canvas = Object.assign(document.createElement('canvas'), { tabIndex: 0 });
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', `${o.name}，方向键转角度，加减键缩放，0 键回到默认`);
  function paint(c, { w, h, px }) {
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(px), w, h), 0, 0);
  }
  const size = share => { const w = Math.round(Math.min(wide ? 1600 : 1024, stage.clientWidth * Math.min(devicePixelRatio, 2)) * share / 2) * 2; return { w, h: wide ? w / 2 : w }; };
  /** Quick pictures while something moves, clean ones as soon as it rests, then the previews of the list. */
  async function pump() {
    if (drawing || !ready) return;
    drawing = true;
    try {
      while (alive && ready && level < 3) {
        const l = level, got = await ask('view', { ...size(l ? 1 : 0.6), turn: { ...turn }, n: [7, 24, 96][l] });
        if (!alive) break;
        if (level !== l) { if (got && !l) paint(canvas, got); continue; }
        if (!got) break;
        paint(canvas, got);
        level++;
      }
    } catch (e) { if (alive && !e.stopped) note(e.message, 'bad'); }
    drawing = false;
    if (level > 2) thumbs();
  }
  /** Change of clothes: the new look is uncovered from the nose backwards while the old one still covers the rest. */
  async function reveal() {
    level = 3;
    while (drawing) await new Promise(r => setTimeout(r, 15));
    drawing = true;
    try {
      const got = await ask('view', { ...size(1), turn: { ...turn }, n: 40 });
      if (!got || !alive) return;
      const old = document.createElement('canvas'), first = stage.querySelector('img');
      if (canvas.isConnected) {
        old.width = canvas.width; old.height = canvas.height; old.className = 'sk-old';
        old.getContext('2d').drawImage(canvas, 0, 0);
        stage.append(old);
      }
      paint(canvas, got);
      stage.append(canvas);
      const drop = () => { old.remove(); first?.remove(); };
      if (calm()) drop();
      else {
        const slip = { duration: 420, easing: 'cubic-bezier(0.4, 0, 0.1, 1)' };
        canvas.animate([{ clipPath: 'inset(0 0 0 100%)' }, { clipPath: 'inset(0 0 0 0)' }], slip).finished.catch(() => {}).then(drop);
        for (const x of [old, first]) x?.animate([{ clipPath: 'inset(0 0 0 0)' }, { clipPath: 'inset(0 100% 0 0)' }], { ...slip, fill: 'forwards' });
      }
      $('.sk-hint').hidden = false;
      level = 2;
    } finally { drawing = false; }
  }
  function moved() {
    $('[data-sk="reset"]').hidden = !(turn.yaw || turn.pitch || turn.zoom !== 1);
    if (drawing && level > 0) ask('halt').catch(() => {});
    level = 0;
    pump();
  }
  const rotate = (x, y) => { turn.yaw = (turn.yaw + x + 540) % 360 - 180; turn.pitch = Math.max(-95, Math.min(95, turn.pitch + y)); moved(); };
  const zoom = k => { turn.zoom = Math.max(0.5, Math.min(6, turn.zoom * k)); if (Math.abs(turn.zoom - 1) < 0.02) turn.zoom = 1; moved(); };
  const reset = () => { turn = { yaw: 0, pitch: 0, zoom: 1 }; canvas.focus({ preventScroll: true }); moved(); };
  let hold = null;
  canvas.addEventListener('pointerdown', e => { if (e.button) return; hold = [e.clientX, e.clientY]; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', e => { if (!hold) return; rotate((hold[0] - e.clientX) * 0.3, (e.clientY - hold[1]) * 0.25); hold = [e.clientX, e.clientY]; });
  for (const t of ['pointerup', 'pointercancel']) canvas.addEventListener(t, () => { hold = null; });
  canvas.addEventListener('wheel', e => { e.preventDefault(); zoom(Math.exp(-Math.max(-120, Math.min(120, e.deltaY)) * 0.0015)); }, { passive: false });
  canvas.addEventListener('keydown', e => {
    const f = { ArrowLeft: () => rotate(8, 0), ArrowRight: () => rotate(-8, 0), ArrowUp: () => rotate(0, 5), ArrowDown: () => rotate(0, -5), '+': () => zoom(1.12), '=': () => zoom(1.12), '-': () => zoom(1 / 1.12), 0: reset }[e.key];
    if (f) { e.preventDefault(); f(); }
  });

  // ── List ──
  const shots = new Map();
  let shooting = false;
  async function thumbs() {
    if (shooting) return;
    shooting = true;
    for (const k of [null, ...list.map(s => s.key)]) {
      if (!alive || !ready || drawing || busy) break;
      if (shots.has(k)) continue;
      try { shots.set(k, await ask('thumb', { key: k })); } catch (e) { if (e.stopped) break; shots.set(k, { bad: e.message }); }
      if (alive) face(k);
    }
    shooting = false;
  }
  function face(k) {
    const card = [...el.querySelectorAll('.sk-card')].find(c => c.dataset.key === String(k ?? '')), t = shots.get(k);
    if (!card || !t) return;
    const small = card.querySelector('small');
    if (t.bad) { small.textContent = t.bad; small.hidden = false; } else paint(card.querySelector('canvas'), t);
  }
  function cards(broken = []) {
    const row = (k, label, text) => `<label class="sk-card" data-key="${esc(k)}"><input type="radio" name="sk-skin" value="${esc(k)}"${(key ?? '') === k ? ' checked' : ''}><canvas width="${wide ? 320 : 200}" height="${wide ? 160 : 200}" aria-hidden="true"></canvas><span>${esc(label)}</span><small${text ? '' : ' hidden'}>${esc(text)}</small></label>`;
    $('.sk-body').innerHTML = `<div class="sk-list" data-kind="${o.kind}" role="radiogroup" aria-label="涂装">${row('', '官方涂装', '')}${list.map(s => row(s.key, s.label, s.note)).join('')}</div>
      ${list.length ? '' : `<p class="sk-text">UserSkins 里没有${wide ? '这架飞机' : '这种弹'}的涂装。</p>`}
      <div class="sk-drop"><p>${wide ? '把涂装文件夹或 zip 拖到这里' : '把涂装、zip 或一张贴图拖到这里'}</p><button type="button" data-sk="folder">选文件夹</button><button type="button" data-sk="file">${wide ? '选 zip' : '选贴图或 zip'}</button></div>
      ${broken.map(b => `<p class="sk-text">${esc(b)}</p>`).join('')}
      <p class="sk-text"><button type="button" class="sk-link" data-sk="other">换游戏文件夹</button><button type="button" class="sk-link" data-sk="clear">清除记录</button></p>`;
    shots.forEach((_, k) => face(k));
  }
  async function wear(k) {
    const before = key;
    key = k;
    const r = await work(async () => { note('换上涂装'); bar(0.4); const x = await ask('dress', { key: k }); await reveal(); return x; });
    if (!alive) return;
    if (r) note(r.notes.join('。'), r.notes.length ? 'warn' : '');
    else { key = before; for (const i of el.querySelectorAll('[name="sk-skin"]')) i.checked = i.value === (before ?? ''); }
    pump();
  }

  // ── First step: which folder ──
  const canPick = 'showDirectoryPicker' in window;
  async function choose(text = '') {
    ready = false;
    $('[data-sk="use"]').disabled = true;
    const saved = canPick ? await o.kv('get', 'folder') : null;
    if (!alive) return;
    $('.sk-body').innerHTML = `<div class="sk-drop is-big"><p>把 War Thunder 文件夹拖到这里</p>
        ${saved ? '<button type="button" class="is-main" data-sk="again">用上次的文件夹</button>' : ''}<button type="button"${saved ? '' : ' class="is-main"'} data-sk="game">选文件夹</button></div>
      <p class="sk-text">只在这台电脑上读，不会上传。</p>
      ${canPick ? '<p class="sk-text">装在 C 盘默认位置时，浏览器不让用按钮选，直接拖进来就行。<button type="button" class="sk-link" data-sk="input">拖不了？换个方式选</button></p>' : ''}
      <p class="sk-text">找不到的话：Steam 里右键游戏 → 管理 → 浏览本地文件。</p>`;
    note(text, text ? 'bad' : '');
  }
  async function enter(source) {
    const r = await work(async () => { await ask('open', source); opened = true; return true; });
    if (r) await begin();
    else if (alive) { if (source.list) picked = null; await choose($('.sk-note').textContent); }
    return r;
  }
  async function begin() {
    const r = await work(() => ask('subject', { kind: o.kind, id: o.id }));
    if (!alive || !r) return;
    ready = true;
    list = r.skins;
    key = list.some(s => s.key === o.chosen?.key) ? o.chosen.key : null;
    if (o.chosen?.turn) turn = { ...o.chosen.turn };
    cards(r.broken);
    await wear(key);
    if (alive) $('[data-sk="reset"]').hidden = !(turn.yaw || turn.pitch || turn.zoom !== 1);
  }
  async function remembered(click) {
    const h = await o.kv('get', 'folder');
    if (!h?.queryPermission) return false;
    let p;
    try { p = await h.queryPermission({ mode: 'read' }); if (p !== 'granted' && click) p = await h.requestPermission({ mode: 'read' }); } catch { p = 'gone'; }
    if (p !== 'granted') { if (click) note(p === 'gone' ? '上次的文件夹不在了，请重新选' : '没有拿到读取这个文件夹的许可，可以再点一次', 'bad'); return false; }
    await enter({ root: h });
    return true;
  }
  async function pickGame() {
    if (!canPick) { useInput('game'); return; }
    let h;
    try { h = await window.showDirectoryPicker({ id: 'war-thunder', mode: 'read' }); } catch (e) {
      if (alive) note(e.name === 'AbortError' ? '没有选文件夹。如果浏览器说不能打开，把文件夹拖进来就行' : '浏览器打不开这个文件夹，把它拖进来就行', 'warn');
      return;
    }
    if (await enter({ root: h })) o.kv('put', 'folder', h);
  }
  const input = $('[data-sk-file]');
  let use = '';
  function useInput(what) {
    use = what;
    input.value = '';
    input.toggleAttribute('webkitdirectory', what !== 'file');
    input.accept = what === 'file' ? (wide ? '.zip' : '.zip,.dds,.tga,.png,.jpg,.jpeg,.webp') : '';
    input.click();
  }
  input.addEventListener('change', () => {
    if (!input.files.length) return;
    if (use === 'game') { picked = game(fromInput(input.files)); enter({ list: picked }); } else bring([...input.files].map(f => [f.webkitRelativePath || f.name, f]));
  });
  async function bring(files) {
    const r = await work(() => { note('打开涂装'); return ask('drop', { list: files }); });
    if (!alive || !r) return;
    list = r.skins;
    cards(r.broken);
    await wear(r.pick);
    for (const i of el.querySelectorAll('[name="sk-skin"]')) i.checked = i.value === (key ?? '');
  }
  async function dropped(items) {
    // The items are only readable during the event, so take them all before the first wait.
    const got = [...items].filter(i => i.kind === 'file').map(i => i.webkitGetAsEntry?.()).filter(Boolean), root = got.find(e => e.isDirectory);
    if (!got.length || busy) return;
    if (root && await isGame(root)) {
      const l = await work(() => { note('找游戏文件'); bar(0.03); return fromEntry(root); });
      if (l) { picked = l; await enter({ list: l }); }
      return;
    }
    if (!ready) { note('这里要先拖 War Thunder 文件夹，再拖涂装', 'bad'); return; }
    const l = await work(async () => {
      const out = [];
      for (const e of got) if (e.isFile) out.push([e.name, await fileOf(e)]); else await walk(e, e.name + '/', 4, () => true, out);
      return out;
    });
    if (l) await bring(l);
  }
  const over = on => el.classList.toggle('is-over', on);
  // The page itself takes dropped replays; what lands on this sheet is not for it.
  for (const t of ['dragenter', 'dragover', 'dragleave', 'drop']) el.addEventListener(t, e => e.stopPropagation());
  el.addEventListener('dragover', e => { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; over(true); });
  el.addEventListener('dragleave', e => { if (!el.contains(e.relatedTarget)) over(false); });
  el.addEventListener('drop', e => { e.preventDefault(); over(false); dropped(e.dataTransfer.items).catch(x => note(x.message, 'bad')); });

  // ── Leaving ──
  async function finish(result) {
    if (!alive) return;
    alive = ready = false;
    current = null;
    onProgress = () => {};
    if (worker) ask('release').catch(() => {});
    if (result) o.done(result);
    document.removeEventListener('keydown', escape, true);
    await travel(true);
    others.forEach(x => { x.inert = false; });
    el.remove();
    left();
  }
  async function take() {
    const plain = !turn.yaw && !turn.pitch && turn.zoom === 1;
    if (key === null && plain) { await finish({ official: true }); return; }
    const r = await work(async () => {
      note('画高清图');
      bar(0.6);
      level = 3;
      while (drawing) await new Promise(q => setTimeout(q, 15));
      return ask('shot', { turn });
    });
    if (!r || !alive) return;
    window.KobeSkin = { ms: r.ms, passes: r.n };
    await finish({ blob: r.blob, key, turn: plain ? null : { ...turn } });
  }
  el.addEventListener('change', e => { if (e.target.name === 'sk-skin') wear(e.target.value || null); });
  el.addEventListener('click', async e => {
    const what = e.target.closest('[data-sk]')?.dataset.sk;
    if (!what) return;
    if (what === 'back') finish();
    else if (what === 'reset') reset();
    else if (what === 'clear') {
      stop();
      picked = null; key = null; list = [];
      shots.clear();
      await o.kv('clear');
      o.cleared();
      await choose();
      note('记住的文件夹、涂装和图片都清掉了');
    } else if (busy) return;
    else if (what === 'use') take();
    else if (what === 'game') pickGame();
    else if (what === 'input') useInput('game');
    else if (what === 'folder' || what === 'file') useInput(what);
    else if (what === 'again') remembered(true);
    else if (what === 'other') choose();
  });
  const escape = e => { if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); finish(); } };
  document.addEventListener('keydown', escape, true);
  current = () => { finish(); };

  /** The small picture that was pressed grows into the stage, and goes back the same way. */
  async function travel(back) {
    const pic = stage.querySelector('canvas:not(.sk-old), img'), from = o.from?.isConnected && (o.from.querySelector('img') || o.from), a = from && from.getBoundingClientRect(), b = pic?.getBoundingClientRect();
    if (calm() || !a?.width || !b?.width) return;
    const small = { transformOrigin: '0 0', transform: `translate(${a.left - b.left}px, ${a.top - b.top}px) scale(${a.width / b.width}, ${a.height / b.height})` }, full = { transformOrigin: '0 0', transform: 'none' };
    const time = { duration: back ? 280 : 420, easing: back ? 'cubic-bezier(0.4, 0, 0.2, 1)' : EASE, fill: back ? 'forwards' : 'none' }, short = { ...time, duration: 200 }, solid = getComputedStyle(el).backgroundColor;
    el.classList.add('is-moving');
    const jobs = [pic.animate(back ? [full, small] : [small, full], time), el.animate(back ? [{ backgroundColor: solid }, { backgroundColor: 'transparent' }] : [{ backgroundColor: 'transparent' }, { backgroundColor: solid }], short)];
    for (const x of [$('.sk-side'), $('.sk-hint')]) jobs.push(x.animate(back ? [{ opacity: 1 }, { opacity: 0 }] : [{ opacity: 0 }, { opacity: 1 }], short));
    await Promise.all(jobs.map(j => j.finished.catch(() => {})));
    el.classList.remove('is-moving');
  }

  await stage.querySelector('img')?.decode().catch(() => {}); // never an empty first frame
  o.box.append(el);
  others.forEach(x => { x.inert = true; });
  travel(false);
  $('#sk-title').focus({ preventScroll: true });
  if (opened) begin();
  else if (picked) enter({ list: picked });
  else if (!await remembered(false) && alive) choose();
  return gone;
}
