// 战术地图的 3D。tactical-simple.js 在玩家第一次按「3D」时才载入这个文件和播放器的引擎。
// Draws nothing by itself: terrain, camera, columns, layers and tubes are the replay viewer's engine (crates
// kv-render and kv-tac3d, built into kv-tac3d.js/.wasm). This file fetches the terrain, hands over the very
// pictures and values the flat map draws, and keeps words and controls in place.

export const VIEWER = 'https://suzumiyaharuhi719.github.io/kobe-viewer/'; // terrain list; window.KOBE_VIEWER_BASE overrides it
export const FORMS = { drape: '铺在地上', columns: '柱子', layers: '按高度分层', routes: '飞行路线' };
const LAYERED = ['where', 'height', 'shoot', 'die', 'locked'], ROUTED = ['where', 'ace'];
const BEST = { where: 'columns', height: 'layers', shoot: 'columns', die: 'drape', locked: 'layers', survive: 'drape', win: 'drape', sidegap: 'columns', ace: 'routes' };
export const formsOf = kind => Object.keys(FORMS).filter(f => f === 'layers' ? LAYERED.includes(kind) : f === 'routes' ? ROUTED.includes(kind) : true);
export const formOf = (kind, wish) => (formsOf(kind).includes(wish) ? wish : BEST[kind]);
const TALL = { where: '柱子越高，人越多', height: '柱子多高，人就飞多高', shoot: '柱子越高，开火越多', die: '柱子越高，死得越多', locked: '柱子越高，被锁得越多', survive: '柱子越高，越容易活', win: '柱子越高，赢的人越常去', sidegap: '柱子越高，便宜越大', ace: '柱子越高，高手越多' };
export const legendOf = (kind, form) => ({ drape: '', columns: TALL[kind], layers: '拖滑块，一层一层看', routes: '线多高，人就飞多高' })[form];
// How much of the flat picture stays on the ground under each form.
const UNDER = { drape: 1, columns: .3, layers: .22, routes: .5 };
const N = 96, CELLS = N * N, TILE = 259 * 259 * 2, TOP_PITCH = 1.54, HOME = { u: .5, v: .49, yaw: 0, pitch: .86, far: 1.13 };
const clip = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v)), mix = (a, b, t) => a + (b - a) * t, smooth = t => t * t * (3 - 2 * t);
/** Heights are drawn this many times too tall, or a 130 km map would look like a plate. */
export const exaggeration = width => 2.5 * width / 131072;

// ---- Four height bands of a question, in one common unit: they add up to the flat picture. ---------------
export function bandsOf(src, kind, span, side, blur) {
  const real = kind === 'height' ? 'where' : kind, sharp = src.coarse ? 9 : real === 'where' ? 2 : 2.6;
  return [0, 1, 2, 3].map(alt => blur(src.P ? src.P.heat({ ...src.o, kind: real, time: span, side, alt, parts: true }) : src.field(real, span, side, alt)[0], sharp));
}
/** Adds weight · a, moved by (dx, dy) cells, to out: between() of the flat map for eight fields a frame. */
export function carry(out, a, dx, dy, weight) {
  const X = Math.floor(-dx), Y = Math.floor(-dy), p = -dx - X, q = -dy - Y, w00 = weight * (1 - p) * (1 - q), w10 = weight * p * (1 - q), w01 = weight * (1 - p) * q, w11 = weight * p * q;
  const x0 = Math.max(0, -X), x1 = Math.min(N - 1, N - 1 - X - (p ? 1 : 0)), y0 = Math.max(0, -Y), y1 = Math.min(N - 1, N - 1 - Y - (q ? 1 : 0)), r = p ? 1 : 0, d = q ? N : 0;
  for (let y = y0; y <= y1; y++) for (let x = x0, i = (y + Y) * N + x0 + X, o = y * N + x0; x <= x1; x++, i++, o++) out[o] += w00 * a[i] + w10 * a[i + r] + w01 * a[i + d] + w11 * a[i + d + r];
}
const sum = a => { let s = 0; for (const v of a) s += v; return s; }, peak = a => { let s = 0; for (const v of a) if (v > s) s = v; return s; };
export const edgesOf = src => (src.P?.altitudes?.length === 3 ? src.P.altitudes : [60, 500, 5000]);

// ---- Files -------------------------------------------------------------------------------------------
let listed = null;
export const traffic = { bytes: 0 }; // for tests and the report
async function range(url, from, to, signal) {
  const stop = new AbortController(), quit = () => stop.abort();
  signal?.addEventListener('abort', quit);
  try {
    // A server that ignores the range would send the whole file, up to 70 MB: hang up before the body.
    const r = await fetch(url, { headers: { Range: 'bytes=' + from + '-' + (to - 1) }, cache: 'no-store', signal: stop.signal });
    if (r.status !== 206) { stop.abort(); throw Error('地形下载失败 ' + r.status); }
    const b = new Uint8Array(await r.arrayBuffer());
    if (b.length !== to - from) throw Error('地形不完整');
    traffic.bytes += b.length;
    return b;
  } finally { signal?.removeEventListener('abort', quit); }
}

export class Deep {
  /** x: { stage, map, ui, cache, state(), wake(), onForm(form), onAlt(alt), onTime(seconds), onLost(), tools: { blur, LUT, TOP } } */
  static async open(x, id) {
    const canvas = document.createElement('canvas');
    canvas.className = 'hm-3d'; canvas.tabIndex = 0; canvas.setAttribute('role', 'application');
    canvas.setAttribute('aria-label', '3D 地图。方向键转，加减号缩放，W A S D 移动。');
    const me = new Deep(x, canvas);
    const css = new Promise((ok, no) => { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = new URL('./tactical-3d.css?v=1', import.meta.url); l.onload = ok; l.onerror = no; document.head.append(l); });
    const engine = async () => {
      const m = await import('./kv-tac3d.js?v=1');
      await m.default({ module_or_path: new URL('./kv-tac3d_bg.wasm?v=1', import.meta.url) });
      me.size(); // the engine takes the canvas in its real size
      return m.Tac3d.open(canvas, 24);
    };
    const [e, land] = await Promise.all([engine(), me.prepare(id), css]);
    me.e = e; canvas.deep = me; e.animate(x.ui.canMove()); me.commit(land);
    return me;
  }
  constructor(x, canvas) {
    this.x = x; this.canvas = canvas; this.on = false; this.keys = new Set(); this.touches = new Map(); this.busy = 0; this.width = 0;
    this.ink = document.createElement('canvas'); this.ink.width = this.ink.height = innerWidth < 700 ? 768 : 1280; this.pen = this.ink.getContext('2d');
    this.values = new Float32Array(CELLS * 4); this.volume = new Uint8Array(CELLS * 16); this.colors = new Uint8Array(256 * 8 * 4).fill(255);
    const s = (value, omega = 9) => x.ui.spring({ value, omega, epsilon: .002 });
    this.s = { veil: s(1, 14), relief: s(0, 5), drape: s(0), columns: s(0), layers: s(0), routes: s(0), frame: s(0), slice: s(4, 14) };
    this.build();
  }
  size() {
    const w = this.x.stage.clientWidth, px = Math.max(2, Math.round(w * Math.min(2, devicePixelRatio || 1)));
    if (this.canvas.width !== px) { this.canvas.width = this.canvas.height = px; this.e?.resize(px, px); this.x.wake(); }
    this.w = w; this.boxes = null;
  }

  // ---- terrain: the viewer's published files, heights only (the ground wears the page's own map)
  async prepare(id) {
    const base = new URL(globalThis.KOBE_VIEWER_BASE ?? VIEWER, location.href);
    listed ??= fetch(new URL('assets/manifest.json', base)).then(r => { if (!r.ok) throw Error('地形清单读取失败'); return r.json(); }).catch(e => { listed = null; throw e; });
    const spec = (await listed).terrain.find(t => t.key === id);
    if (!spec?.url || !spec.indexBytes) throw Error('这张地图没有地形');
    const url = new URL(spec.url, new URL('assets/', base)).href, get = (a, b, signal) => this.piece(id, url, spec.sha256, a, b, signal);
    const prefix = await get(0, spec.indexBytes), view = new DataView(prefix.buffer, prefix.byteOffset);
    // One tile holds the whole map, coarsely; the view asks for finer ones once it is there. The engine checks every byte.
    const at = Number(view.getBigUint64(192 + 24, true));
    return { id, prefix, get, width: spec.boundsM[1] - spec.boundsM[0], root: await get(at, at + TILE) };
  }
  async piece(id, url, sha, a, b, signal) {
    const name = 'kvt-' + id + '-' + a, kept = await this.x.cache?.get(name, sha, 'tactical').catch(() => null);
    if (kept?.byteLength === b - a) return new Uint8Array(kept);
    const got = await range(url, a, b, signal);
    this.x.cache?.put(name, sha, got.slice().buffer, 'tactical')?.catch?.(() => {});
    return got;
  }
  commit(land) {
    const was = this.land && this.e.camera(), old = this.width;
    this.stop?.abort(); this.stop = new AbortController(); this.busy = 0; this.land = land; this.width = land.width;
    this.e.set_terrain(land.prefix, land.id, exaggeration(land.width));
    this.e.put_tile(0, 0, 0, land.root);
    if (was) this.e.view(was[0], was[1], was[2], was[3], was[4] * land.width / old); else this.top();
    this.stale = true;
  }
  pump() {
    const { get } = this.land, signal = this.stop.signal, list = this.busy < 4 ? this.e.wanted(4 - this.busy) : [];
    for (let i = 0; i < list.length; i += 5) {
      const [level, x, y, a, b] = list.slice(i, i + 5);
      this.busy++;
      get(a, b, signal).then(bytes => { if (!signal.aborted) this.e.put_tile(level, x, y, bytes); }).catch(() => { if (!signal.aborted) this.e.tile_failed(level, x, y); }).finally(() => { if (!signal.aborted) { this.busy--; this.x.wake(); } });
    }
  }

  // ---- camera
  top() { this.e.view(.5, .5, 0, TOP_PITCH, this.e.fit); }
  fly(to, seconds = 1.15) {
    const [u, v, yaw, pitch, far] = this.e.camera(), turn = Math.round((yaw - to.yaw) / 2 / Math.PI) * 2 * Math.PI, end = { ...to, yaw: to.yaw + turn, far: to.far * this.e.fit };
    this.e.halt();
    if (!this.x.ui.canMove()) { this.e.view(end.u, end.v, end.yaw, end.pitch, end.far); this.flight = null; return; }
    this.flight = { from: { u, v, yaw, pitch, far }, end, t: 0, seconds };
  }
  enter() {
    this.on = true; this.leaving = false; this.x.map.deep = this; this.stale = true;
    if (!this.canvas.isConnected) this.x.stage.prepend(this.canvas);
    this.x.stage.dataset.deep = ''; this.panel.hidden = false; this.size(); this.x.map.cv.style.pointerEvents = 'none';
    this.keep(); this.refresh(); this.top(); this.fly(HOME);
    this.go('veil', 0); this.go('relief', 1); this.x.wake();
  }
  // Back to the flat map: up, everything lies down, and only then the flat picture is there again.
  leave(now = false) {
    this.keep(); this.leaving = true; this.panel.hidden = true; this.keys.clear(); this.touches.clear();
    for (const k of ['columns', 'layers', 'routes', 'frame']) this.go(k, 0);
    this.go('drape', 1); this.go('relief', 0);
    if (now || !this.x.ui.canMove()) return this.gone();
    this.fly({ u: .5, v: .5, yaw: 0, pitch: TOP_PITCH, far: 1 }, .8); this.x.wake();
  }
  gone() {
    const { map, stage } = this.x;
    this.on = false; this.leaving = false; this.flight = null; map.deep = null; this.s.veil.jump(1); map.cv.style.opacity = ''; map.cv.style.pointerEvents = '';
    delete stage.dataset.deep; this.panel.hidden = true;
    for (const p of map.words.children) { p.style.removeProperty('opacity'); p.style.removeProperty('--stem'); }
    for (const e of map.words.querySelectorAll('.hm-base')) if (e.flat) e.style.transform = 'translate(' + e.flat[0] + 'px,' + e.flat[1] + 'px)';
    map.lay(); map.draw();
  }
  go(name, v) { const s = this.s[name]; if (this.x.ui.canMove()) s.set(v); else s.jump(v); }
  // Where the words stood on the flat map, so that they walk from there and back.
  keep() { for (const n of this.x.map.notes.values()) n.flat = n.box && { x: n.box.x, y: n.box.y }; }

  // ---- what is shown
  get form() { const { st, kind } = this.x.state(); return formOf(kind, st.form); }
  refresh() {
    if (!this.on) return;
    const { st, kind, src } = this.x.state(), form = this.form;
    for (const f of Object.keys(FORMS)) this.go(f, f === form ? 1 : 0);
    this.edges = edgesOf(src); this.ready = false; this.shown = this.fielded = null; this.stale = true;
    const mine = this.turn = (this.turn || 0) + 1;
    if (LAYERED.includes(kind)) (src.P ? src.P.ensure({ ...src.o, alt: 0 }) : Promise.resolve()).then(() => { if (mine !== this.turn) return; this.ready = true; this.stale = true; this.x.wake(); this.warm(mine); }).catch(() => { if (mine === this.turn && this.form === 'layers') this.x.onForm('columns'); });
    this.e.set_routes(this.routes()); this.controls(kind, form, st);
    if (!this.dragging) this.go('slice', st.alt < 0 ? 4 : st.alt);
    this.x.wake();
  }
  moment() { this.shown = null; }
  // Seconds, place and height of every point of the routes. Heights: what everybody flew at there, unless the source knows better.
  routes() {
    this.tips = {};
    const { st, kind, src, story, pics } = this.x.state(), rows = [], me = st.look === 2 ? 3 - st.home : st.home;
    if (!ROUTED.includes(kind) || src.matches < 30) return new Float32Array(0);
    const height = (p, side) => {
      let i = src.times.length - 1; while (i > 0 && p.t < src.times[i].from) i--;
      const [v, w] = pics.raw('height', [i, i], side), o = Math.min(N - 1, Math.floor(p.v * N)) * N + Math.min(N - 1, Math.floor(p.u * N));
      return w[o] > 0 ? v[o] / w[o] : src.height([i, i], side);
    };
    const add = (tag, side, way) => { for (const p of way) rows.push(tag, p.t, p.u, p.v, this.tips[tag] = Number.isFinite(p.alt) ? p.alt : height(p, side)); };
    if (kind === 'ace') { add(3, me, story.way(me)); add(2, me, story.best(me)); }
    else for (const side of [st.home, 3 - st.home]) if (st.look === 0 || (st.look === 1) === (side === st.home)) add(side === st.home ? 0 : 1, side, story.way(side));
    return new Float32Array(rows);
  }
  slot(span) {
    const { st, kind, src, pics } = this.x.state(), key = ['bands', kind, span, st.look, st.home].join('/');
    if (!pics.cache.has(key)) {
      const one = kind === 'height' ? [st.look === 0 ? 0 : st.look === 1 ? st.home : 3 - st.home] : pics.sides();
      const list = one.map(side => { const b = bandsOf(src, kind, span, side, this.x.tools.blur), n = b.reduce((s, a) => s + sum(a), 0) || 1; return b.map(a => a.map(v => v / n)); });
      const top = Math.max(...list.flat().map(peak)) || 1, tone = b => b.map(a => a.map(v => clip(v / top / .94)));
      const them = kind !== 'height' && st.look === 2;
      pics.cache.set(key, { a: them ? null : tone(list[0]), b: them ? tone(list[0]) : list[1] ? tone(list[1]) : null, sides: one });
    }
    return pics.cache.get(key);
  }
  layers() {
    const { st, src, pics, span, film } = this.x.state(), out = this.volume, mixed = this.mixed ??= new Float32Array(CELLS), times = src.times;
    let A, B = null, f = 0, dt = 0, i = 0;
    if (!film) A = this.slot(span);
    else {
      const mid = k => (times[k].from + times[k].to) / 2;
      i = times.length - 1; while (i > 0 && st.t < times[i].from) i--;
      if (st.t < mid(i) && i > 0) i--;
      const j = Math.min(times.length - 1, i + 1);
      dt = mid(j) - mid(i); f = dt ? clip((st.t - mid(i)) / dt) : 0; A = this.slot([i, i]); if (f) B = this.slot([j, j]);
    }
    [A.a, A.b].forEach((bands, c) => {
      const next = B && (c ? B.b : B.a), side = A.sides[bands && A.sides[1] ? c : 0], move = B && side ? pics.step(i, side).map(v => v * dt) : [0, 0];
      for (let z = 0; z < 4; z++) {
        let a = bands?.[z];
        if (next) { mixed.fill(0); carry(mixed, a, move[0] * f, move[1] * f, 1 - f); carry(mixed, next[z], -move[0] * (1 - f), -move[1] * (1 - f), f); a = mixed; }
        for (let k = 0, o = z * CELLS * 4 + c; k < CELLS; k++, o += 4) out[o] = a ? a[k] * 255 : 0;
      }
    });
    this.e.set_layers(out, this.edges[0], this.edges[1], this.edges[2], this.x.state().kind === 'height');
  }
  // The coming moments, one per idle spell, so that the film does not wait for them.
  warm(mine) {
    const idle = globalThis.requestIdleCallback || (f => setTimeout(f, 40)), n = this.x.state().src.times.length;
    let i = 0;
    const next = () => { if (mine !== this.turn || !this.on || i >= n || this.form !== 'layers') return; this.slot([i, i]); i++; idle(next, { timeout: 400 }); };
    idle(next, { timeout: 400 });
  }

  // ---- one frame, driven by the page's own loop
  get resting() { return !this.flight && !this.moving && !this.keys.size && !this.stale && Object.values(this.s).every(s => s.resting); }
  step(dt) {
    if (this.e.lost) { this.gone(); this.x.onLost(); return; }
    for (const s of Object.values(this.s)) s.step(dt);
    if (this.flight) {
      const { from: a, end: b, seconds } = this.flight, t = smooth(clip((this.flight.t += dt) / seconds));
      this.e.view(mix(a.u, b.u, t), mix(a.v, b.v, t), mix(a.yaw, b.yaw, t), mix(a.pitch, b.pitch, t), mix(a.far, b.far, t));
      if (t >= 1) { this.flight = null; if (this.leaving) this.go('veil', 1); }
    } else if (this.keys.size && !this.leaving) {
      const k = c => (this.keys.has(c) ? 1 : 0);
      this.e.fly(k('KeyD') - k('KeyA'), k('KeyW') - k('KeyS'), k('KeyE') - Math.max(k('KeyC'), k('KeyQ')), this.fast, dt);
    }
    this.moving = !this.flight && this.e.step(dt);
    if (this.leaving && !this.flight && this.s.veil.value > .995) this.gone();
  }
  draw(pic, e) {
    const { map, tools } = this.x, { st, whole, film } = this.x.state(), s = this.s, k = clip(s.relief.value);
    if (!pic) return;
    // Ground: the flat picture itself. Under columns, layers and tubes it steps back.
    const all = Object.keys(FORMS).reduce((n, f) => n + s[f].value, 0) || 1, heat = mix(1, Object.keys(FORMS).reduce((n, f) => n + UNDER[f] * s[f].value, 0) / all, k), ways = 1 - s.routes.value * .8, sig = heat.toFixed(2) + ways.toFixed(2);
    // While the film runs, the ground under columns, layers and tubes is only their backdrop: every other frame will do.
    const rest = map.moving && !this.stale && map.still && sig === this.sig && this.form !== 'drape' && (this.odd = !this.odd);
    if (!rest && (this.stale || !map.still || pic !== this.inked || sig !== this.sig)) {
      const W = 640, px = this.ink.width / W;
      this.pen.setTransform(px, 0, 0, px, 0, 0); map.paint(this.pen, W, pic, e, heat, ways);
      this.e.set_ink(this.ink); this.inked = pic; this.sig = sig;
    }
    if (this.stale || pic !== this.fielded || map.fade < 1) { this.field(pic, e); this.fielded = pic; }
    if (s.layers.value > .004 && this.ready && !this.shown) { this.layers(); this.shown = true; }
    this.stale = false;
    // The slice: 0–3 is a band, 4 is all of them.
    const at = s.slice.value, open = clip(at - 3), focus = [0, 1, 2, 3].map(z => mix(Math.max(.05, 1 - Math.abs(Math.min(at, 3) - z)), 1, open)), m = this.middles(), i = Math.min(2, Math.floor(at));
    const layers = s.layers.value * (this.ready ? 1 : 0), height = mix(m[i], m[i + 1], clip(at - i));
    this.e.set_look(new Float32Array([k, clip(s.columns.value) * k, layers * k, s.routes.value * k, ...focus, height, layers * (1 - open) * k, whole || !film ? 1e4 : st.t, film ? 1 : 0]));
    this.e.render(); this.pump();
    const veil = clip(s.veil.value);
    if (veil > .004) map.flat(pic, e);
    map.cv.style.opacity = veil > .004 ? veil.toFixed(3) : 0;
  }
  middles() { const [a, b, c] = this.edges; return [a / 2, (a + b) / 2, (b + c) / 2, (c + 10000) / 2]; }
  field(pic, e) {
    const { LUT, TOP } = this.x.tools, v = this.values, { a, b, val } = pic, duo = pic.mode === 'duo', tall = pic.mode === 'height', was = this.x.map.from?.mode, rows = m => (m === 'duo' ? [LUT.mine, LUT.them] : [LUT[m], LUT[m]]);
    for (let i = 0, o = 0; i < CELLS; i++, o += 4) { v[o] = a[i]; v[o + 1] = b[i]; v[o + 2] = tall ? (val ? val[i] : a[i] * TOP) : 0; }
    this.e.set_field(v, duo ? 0 : tall ? 2 : 1, 0, 1);
    // While one question turns into the next, so do its colours.
    const now = rows(pic.mode), old = was && was !== pic.mode ? rows(was) : now, key = pic.mode + (old === now ? '' : was + e.toFixed(2));
    if (key === this.painted) return;
    this.painted = key;
    for (let r = 0; r < 2; r++) for (let i = 0; i < 256; i++) for (let c = 0; c < 3; c++) this.colors[(r * 256 + i) * 4 + c] = mix(old[r][i * 3 + c], now[r][i * 3 + c], old === now ? 1 : e);
    this.e.set_ramps(this.colors);
  }

  // ---- words: above their patch, joined to it by a thin stem, never on top of each other
  spot(u, v, h) { const p = this.e.project(u, v, h); return p.length ? [p[0] * this.w, p[1] * this.w] : null; }
  place() {
    const { map } = this.x, W = this.w, k = smooth(clip(this.s.relief.value)), tall = W < 700 ? 22 : 34, pic = map.pic, ui = W < 700 ? 60 : 56, taken = [{ x: 0, y: 0, w: W, h: ui }];
    // Sizes are read once per change, not per frame: reading them after moving words makes the browser lay out the page again.
    const c = (this.boxes ??= { legend: this.legend.hidden ? 0 : this.legend.offsetWidth, slice: this.slice.hidden ? 0 : this.slice.offsetWidth, top: this.slice.offsetTop, height: this.slice.offsetHeight });
    if (c.legend) taken.push({ x: 0, y: W - 40, w: c.legend + 16, h: 40 });
    const right = c.slice ? W - c.slice - 8 : W, beside = (y, h) => (y + h > c.top && y < c.top + c.height ? right : W);
    const show = (e, x, y, seen) => { e.style.transform = 'translate(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px)'; e.style.opacity = seen ? 1 : 0; };
    for (const e of map.words.querySelectorAll('.hm-base')) {
      const p = e.at && this.spot(e.at[0], e.at[1], 0);
      if (!p) { e.style.opacity = 0; continue; }
      const [w, h] = e.size, x = clip(p[0] - w / 2, 6, W - w - 6), y = p[1] - h - 12, seen = p[0] > 0 && p[0] < W && p[1] > 0 && p[1] < W;
      show(e, mix(e.flat[0], x, k), mix(e.flat[1], y, k), seen);
      if (seen) taken.push({ x, y, w, h });
    }
    const list = [...map.notes.values()].filter(n => n.bw).map(n => {
      const u = n.x.value, v = n.y.value, i = clip(Math.floor(v * N), 0, N - 1) * N + clip(Math.floor(u * N), 0, N - 1), tone = pic ? (pic.mode === 'duo' ? pic.a[i] + pic.b[i] : pic.a[i]) : 0;
      // On top of the column, in the cloud or at the end of the route it names, whichever stands there.
      const metres = pic?.mode === 'height' ? pic.val?.[i] ?? 0 : 0, way = n.m.key.startsWith('way') ? this.tips[n.m.text.startsWith('高手') ? 2 : 3] ?? 0 : 0;
      const lift = this.s.columns.value * (metres || tone * this.width * .115 / exaggeration(this.width)) + this.s.layers.value * metres + this.s.routes.value * way;
      return { n, p: this.spot(u, v, lift) };
    }).filter(o => { if (!o.p) o.n.el.style.opacity = 0; return o.p; }).sort((a, b) => a.p[1] - b.p[1]);
    // The two routes are named beside their heads, one to each side, so that the names do not lie on the lines.
    const heads = list.filter(o => o.n.m.key.startsWith('way')).sort((a, b) => a.p[0] - b.p[0]), named = this.s.routes.value > .5;
    for (const { n, p } of list) {
      const w = n.bw, h = n.bh, at = named ? heads.findIndex(o => o.n === n) : -1;
      // Names of patches make way for the lines: they stand below their spot then.
      let y = at >= 0 ? p[1] - h / 2 : named ? p[1] + tall : p[1] - tall - h, x = at < 0 ? p[0] - w / 2 : at || heads.length < 2 ? p[0] + 16 : p[0] - 16 - w;
      x = clip(x, 8, Math.max(8, beside(y, h) - w - 8));
      for (let t = 0; t < 6; t++) { const hit = taken.find(o => x < o.x + o.w + 4 && x + w + 4 > o.x && y < o.y + o.h + 4 && y + h + 4 > o.y); if (!hit) break; y = hit.y + hit.h / 2 > y + h / 2 && hit.y - h - 6 > ui ? hit.y - h - 6 : hit.y + hit.h + 6; }
      y = clip(y, ui, W - h - 44);
      // Making room is a walk, not a jump.
      const off = y - p[1]; n.off = n.off === undefined || !this.x.ui.canMove() ? off : n.off + (off - n.off) * .25; y = p[1] + n.off;
      if (Math.abs(off - n.off) > .5) this.moving = true;
      const seen = p[0] > -20 && p[0] < W + 20 && p[1] > 0 && p[1] < W + 20;
      taken.push({ x, y, w, h });
      show(n.el, mix(n.flat?.x ?? x, x, k), mix(n.flat?.y ?? y, y, k), seen);
      n.el.style.setProperty('--at', clip(p[0] - x, 6, w - 6).toFixed(1) + 'px'); n.el.style.setProperty('--stem', Math.max(0, (p[1] - y - h) * k).toFixed(1) + 'px');
    }
  }
  /** Map position under a point of the stage, both in 0..1. */
  pick(x, y) { const p = this.drag || this.flight ? [] : this.e.pick(x, y); return p.length ? [p[0], p[1]] : null; }

  // ---- controls
  build() {
    const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; if (tag === 'button') e.type = 'button'; return e; }, { stage, ui, wake } = this.x;
    this.panel = el('div', 'hm-deep'); this.panel.hidden = true;
    const bar = this.bar = el('div', 'hm-deep-bar'), pick = this.pickBtn = el('button', 'hm-btn hm-form'), menu = this.menu = el('div', 'hm-forms'), home = el('button', 'hm-btn hm-reset', '回正');
    pick.setAttribute('aria-expanded', 'false'); pick.setAttribute('aria-controls', 'hmForms'); menu.id = 'hmForms'; menu.hidden = true; menu.setAttribute('role', 'group'); menu.setAttribute('aria-label', '换个画法');
    const open = on => { menu.hidden = !on; pick.setAttribute('aria-expanded', String(on)); if (on) ui.enter(menu, { y: -6 }); };
    pick.onclick = () => open(menu.hidden);
    menu.addEventListener('keydown', e => { if (e.key === 'Escape') { open(false); pick.focus(); } });
    document.addEventListener('pointerdown', e => { if (!menu.hidden && !bar.contains(e.target)) open(false); });
    for (const [id, name] of Object.entries(FORMS)) { const b = el('button', '', name); b.dataset.form = id; b.onclick = () => { open(false); pick.focus(); this.x.onForm(id); }; menu.append(b); }
    home.onclick = () => { this.fly(HOME, .7); wake(); };
    bar.append(home, pick, menu);
    this.legend = el('p', 'hm-legend');
    // The slice: a real slider, so the keyboard and screen readers have it too.
    const box = this.slice = el('div', 'hm-slice'), input = this.input = el('input'), names = this.names = el('div', 'hm-slice-names');
    Object.assign(input, { type: 'range', min: 0, max: 4, step: .02, value: 4 }); input.setAttribute('aria-label', '看哪一层高度'); input.setAttribute('orient', 'vertical');
    const settle = v => { this.dragging = false; this.boxes = null; delete box.dataset.drag; const z = Math.round(v); input.value = z; this.go('slice', z); this.say(z); this.x.onAlt(z === 4 ? -1 : z); wake(); };
    input.addEventListener('input', () => { this.dragging = true; box.dataset.drag = ''; this.s.slice.jump(Number(input.value)); this.say(Math.round(input.value)); wake(); });
    input.addEventListener('change', () => settle(Number(input.value)));
    input.addEventListener('keydown', e => { const d = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1 }[e.key]; if (d) { e.preventDefault(); settle(clip(Math.round(input.value) + d, 0, 4)); } });
    for (let z = 4; z >= 0; z--) { const b = el('button'); b.dataset.z = z; b.onclick = () => settle(z); names.append(b); }
    box.append(names, input);
    this.panel.append(bar, this.legend, box); stage.append(this.panel);
    this.listen();
  }
  say(z) { this.boxes = null; if (this.form === 'layers') this.legend.textContent = (z === 4 ? '全部高度' : '只看 ' + this.names.querySelector('[data-z="' + z + '"]').textContent) + '，拖滑块换一层'; for (const b of this.names.children) b.setAttribute('aria-pressed', String(Number(b.dataset.z) === z)); this.input.setAttribute('aria-valuetext', this.names.querySelector('[data-z="' + z + '"]').textContent); }
  controls(kind, form, st) {
    this.pickBtn.textContent = FORMS[form];
    for (const b of this.menu.children) { b.hidden = !formsOf(kind).includes(b.dataset.form); b.setAttribute('aria-pressed', String(b.dataset.form === form)); }
    const words = legendOf(kind, form); this.legend.textContent = words; this.legend.hidden = !words;
    this.slice.hidden = form !== 'layers'; this.boxes = null;
    const [a, b, c] = this.edges;
    for (const e of this.names.children) e.textContent = [a + ' 米以下', a + '–' + b + ' 米', b + '–' + c + ' 米', c + ' 米以上', '全部高度'][e.dataset.z];
    if (!this.dragging) { const z = st.alt < 0 ? 4 : st.alt; this.input.value = z; this.say(z); }
  }
  // Same hands as in the replay viewer (its contract, 「鼠标」): left drag turns, right drag and wheel zoom, Shift and
  // drag moves, wheel button or both buttons drag time, W A S D E C fly and Shift makes them faster. One finger
  // turns, two fingers move and zoom.
  listen() {
    const { stage, wake } = this.x, c = stage, live = e => this.on && !this.leaving && !e.target.closest('.hm-deep, .hm-view, button, input');
    const cut = () => { if (this.flight) { this.flight = null; } this.e.halt(); };
    c.addEventListener('contextmenu', e => { if (live(e)) e.preventDefault(); });
    c.addEventListener('pointerdown', e => {
      if (!live(e)) return;
      cut(); this.canvas.focus({ preventScroll: true }); c.setPointerCapture(e.pointerId); e.preventDefault();
      const touch = e.pointerType === 'touch', act = touch ? 'turn' : e.button === 1 ? 'time' : e.shiftKey ? 'pan' : e.button === 2 ? 'zoom' : 'turn';
      this.touches.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, touch, act, slop: !touch }); this.drag = true; this.speed = [0, 0, 0]; this.last = e.timeStamp; c.dataset.drag = '';
    });
    c.addEventListener('pointermove', e => {
      const p = this.touches.get(e.pointerId);
      if (!p) return;
      if (!p.touch && (e.buttons & 3) === 3) p.act = 'time'; // the second button joins without a new pointerdown
      if (p.slop) { if (Math.hypot(e.clientX - p.x0, e.clientY - p.y0) < 4) return; p.slop = false; p.x = e.clientX; p.y = e.clientY; return; }
      const all = [...this.touches.values()], dx = e.clientX - p.x, dy = e.clientY - p.y, dt = Math.max(1, e.timeStamp - this.last) / 1000, ease = (i, v) => { this.speed[i] = mix(this.speed[i], v / dt, .35); };
      if (all.length > 1) {
        const [a, b] = all, gap = Math.hypot(a.x - b.x, a.y - b.y);
        p.x = e.clientX; p.y = e.clientY;
        const scale = Math.hypot(a.x - b.x, a.y - b.y) / (gap || 1);
        this.e.pan(dx / 2, dy / 2, this.w); if (scale > .2 && scale < 5) this.e.touch_zoom(scale);
        ease(0, dx / 2); ease(1, dy / 2); ease(2, Math.log(scale || 1));
      } else {
        p.x = e.clientX; p.y = e.clientY;
        if (p.touch) { this.e.touch_orbit(dx, dy); ease(0, dx); ease(1, dy); } else if (p.act === 'pan') this.e.pan(dx, dy, this.w); else if (p.act === 'zoom') this.e.zoom(-dy / 26, -1, -1); else if (p.act === 'time') this.x.onTime(dx * .08); else this.e.turn(dx, dy);
      }
      this.last = e.timeStamp; wake();
    });
    const up = e => {
      const p = this.touches.get(e.pointerId);
      if (!p) return;
      const two = this.touches.size > 1; this.touches.delete(e.pointerId);
      if (p.touch && e.timeStamp - this.last < 60 && e.type === 'pointerup') { if (two) this.e.fling_pan(...this.speed); else if (Math.hypot(this.speed[0], this.speed[1]) > 60) this.e.fling_orbit(this.speed[0], this.speed[1]); }
      if (two) this.touches.clear(); // the finger that stays behind does not start turning the map
      if (!this.touches.size) { this.drag = false; delete c.dataset.drag; }
      wake();
    };
    c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up);
    c.addEventListener('wheel', e => {
      if (!live(e)) return;
      e.preventDefault(); this.flight = null;
      if (e.ctrlKey) this.e.touch_zoom(Math.exp(-e.deltaY * .01)); else { const r = stage.getBoundingClientRect(); this.e.zoom(-e.deltaY * (e.deltaMode === 1 ? 30 : e.deltaMode === 2 ? 200 : 1) / 90, (e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height); }
      wake();
    }, { passive: false });
    this.canvas.addEventListener('keydown', e => {
      const turn = { ArrowLeft: [-40, 0], ArrowRight: [40, 0], ArrowUp: [0, 30], ArrowDown: [0, -30] }[e.key], zoom = { '+': 1.5, '=': 1.5, '-': -1.5 }[e.key];
      if (!turn && !zoom) return;
      e.preventDefault(); cut(); if (turn) this.e.turn(...turn); else this.e.zoom(zoom, -1, -1); wake();
    });
    // Letters by place on the keyboard, so an input method does not swallow them.
    const codes = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyE', 'KeyC', 'KeyQ'];
    addEventListener('keydown', e => {
      this.fast = e.shiftKey;
      if (e.ctrlKey || e.altKey || e.metaKey || !this.on || this.leaving || /^(SELECT|TEXTAREA)$/.test(e.target.tagName) || (e.target.tagName === 'INPUT' && e.target.type !== 'range')) { this.keys.clear(); return; }
      if (codes.includes(e.code) && stage.getClientRects().length) { this.flight = null; this.keys.add(e.code); wake(); }
    });
    addEventListener('keyup', e => { this.fast = e.shiftKey; this.keys.delete(e.code); });
    addEventListener('blur', () => this.keys.clear());
  }
}
