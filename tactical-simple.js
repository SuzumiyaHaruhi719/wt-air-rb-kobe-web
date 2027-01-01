// 战术地图：九张按时间流动的热力图，回答「这一整局大部分人在干什么」。
// One big heat map, one timeline of the whole match, nine questions. Data comes from tactical-people.js
// (every player counts once). When that is missing the page falls back to the WTM2 packs, which count time
// spent, and every sentence then says so. The previous charts stay reachable (?pro=1) and are untouched.
import { unpack, selection } from './tactical-model.js';

export const GRID = 96;
export const KINDS = [
  { id: 'where', name: '大家往哪飞', note: '虚线圈里人最多，发白的地方两边混在一起。' },
  { id: 'height', name: '大家飞多高', note: '越亮飞得越高。' },
  { id: 'shoot', name: '大家在哪开火', note: '亮的是开火的位置，不是打中的位置。', whole: true },
  { id: 'die', name: '大家死在哪', note: '越亮死得越多。', whole: true },
  { id: 'locked', name: '从哪开始被锁', note: '被雷达锁上，导弹随时会来。', whole: true, still: true },
  { id: 'survive', name: '被锁后哪里能活', note: '亮的好活，暗红的难活，只能看个大概。', whole: true },
  { id: 'win', name: '赢的人去哪', note: '亮的地方，赢的人比输的人更常去。', whole: true },
  { id: 'sidegap', name: '谁在哪占便宜', note: '蓝：你家击落多。橙：敌人击落多。', whole: true },
  { id: 'ace', name: '高手怎么飞', note: '白线是高手，灰虚线是大多数人，都是前 3 分钟。' },
];
export const ACTIONS = [
  ['climb', '爬升', '#9085e9'], ['push', '往前压', '#199e70'], ['shoot', '开火', '#c98500'], ['dodge', '躲导弹', '#d55181'],
  ['turnback', '掉头', '#1a9bb5'], ['low', '贴地飞', '#a08a3a'], ['other', '横向机动', '#8c8c8c'], ['base', '在机场', '#565656'], ['dead', '已被击落', '#262626'],
];
const ALT_SERIES = [['high', '高空', '#9085e9'], ['mid', '中等高度', '#199e70'], ['low', '低空', '#c98500'], ['dead', '已被击落', '#262626']];
const BANDS = [['top', '顶级喷气机', '13.7–15.3'], ['2', '最顶级', '14.7–15.3'], ['1', '次一级', '13.7–14.3'], ['0', '早一代喷气机', '12.0–13.3'], ['all', '全部', '12.0–15.3']];
const WINDOWS = [['3:2.63', '本版本'], ['2:2.63', '最近一个月'], ['1:2.63', '最近一周'], ['0:2.63', '最近一天'], ['3:2.61', '上个版本 2.61'], ['4:2.63', '全部']];
const ALTS = [[-1, '所有高度'], [3, '5000 米以上'], [2, '500 到 5000 米'], [1, '60 到 500 米'], [0, '60 米以下']];

// ---- Words ------------------------------------------------------------------
export function say(sec) {
  const s = Math.round(sec / 15) * 15, m = Math.floor(s / 60), r = s % 60;
  if (!m) return r + ' 秒';
  return r === 0 ? m + ' 分钟' : r === 30 ? m + ' 分半' : m + ' 分 ' + r + ' 秒';
}
export function place(u, v) {
  const near = a => (a < .3 ? -2 : a < .43 ? -1 : a <= .57 ? 0 : a <= .7 ? 1 : 2), p = near(u), q = near(v), side = (p < 0 ? '左' : p > 0 ? '右' : '') + (q < 0 ? '上' : q > 0 ? '下' : '');
  if (Math.abs(p) < 2 && Math.abs(q) < 2) return '地图中间' + (side ? '偏' + side : '');
  const x = p === -2 ? 0 : p === 2 ? 2 : 1, y = q === -2 ? 0 : q === 2 ? 2 : 1;
  return [['地图左上角', '地图上方', '地图右上角'], ['地图左侧', '地图中间', '地图右侧'], ['地图左下角', '地图下方', '地图右下角']][y][x];
}
export function direction(dx, dy) { // screen axes, y down
  return ['右', '右下', '下', '左下', '左', '左上', '上', '右上'][(Math.round(Math.atan2(dy, dx) * 4 / Math.PI) + 8) % 8];
}
// "10 个人里 4 个". Shares under one in twenty are not worth a sentence.
export function ofTen(share, noun = '个人', one = '个') {
  if (!(share >= .05)) return '';
  const k = Math.max(1, Math.round(share * 10));
  return k >= 10 ? '几乎全部' : '10 ' + noun + '里 ' + k + ' ' + one;
}
// Two sides on one map: words, not counts, or readers add "4 of 10" and "5 of 10" together.
export const partOf = s => (s >= .75 ? '大多数' : s >= .55 ? '一多半' : s >= .45 ? '一半左右' : s >= .35 ? '小一半' : s >= .25 ? '三成左右' : '一小部分');
const metres = h => Math.round(h / 100) * 100 + ' 米';
export const TOP = 8000; // metres at full brightness, the same on every map and at every moment
const hundred = p => Math.round(p * 100);
// Two-proportion test at 95 %, so a difference is only claimed when it is there.
export function differs(k1, n1, k2, n2) {
  if (n1 < 30 || n2 < 30) return false;
  const a = k1 / n1, b = k2 / n2;
  return Math.abs(a - b) > 1.96 * Math.sqrt(a * (1 - a) / n1 + b * (1 - b) / n2);
}

// ---- Fields: GRID × GRID arrays, row 0 at the top of the map -------------------
const clip = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
export function toGrid(src, g, n = GRID) {
  if (g === n) return Float32Array.from(src);
  const out = new Float32Array(n * n), k = g / n;
  for (let y = 0; y < n; y++) {
    const fy = clip((y + .5) * k - .5, 0, g - 1), y0 = Math.floor(fy), y1 = Math.min(g - 1, y0 + 1), b = fy - y0;
    for (let x = 0; x < n; x++) {
      const fx = clip((x + .5) * k - .5, 0, g - 1), x0 = Math.floor(fx), x1 = Math.min(g - 1, x0 + 1), a = fx - x0;
      out[y * n + x] = ((1 - b) * ((1 - a) * src[y0 * g + x0] + a * src[y0 * g + x1]) + b * ((1 - a) * src[y1 * g + x0] + a * src[y1 * g + x1])) * k * k;
    }
  }
  return out;
}
export function blur(src, sigma, n = GRID) {
  const r = Math.ceil(sigma * 2.6), w = Array.from({ length: 2 * r + 1 }, (_, i) => Math.exp(-.5 * ((i - r) / sigma) ** 2));
  const sum = w.reduce((a, b) => a + b), mid = new Float32Array(n * n), out = new Float32Array(n * n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const v = src[y * n + x];
    if (v) for (let d = Math.max(-r, -x); d <= Math.min(r, n - 1 - x); d++) mid[y * n + x + d] += v * w[d + r] / sum;
  }
  for (let y = 0; y < n; y++) for (let d = Math.max(-r, -y); d <= Math.min(r, n - 1 - y); d++) {
    const c = w[d + r] / sum;
    for (let x = 0; x < n; x++) out[(y + d) * n + x] += mid[y * n + x] * c;
  }
  return out;
}
const total = a => { let s = 0; for (const v of a) s += v; return s; };
const peak = a => { let s = 0; for (const v of a) if (v > s) s = v; return s; };
export function centre(a, n = GRID) {
  let s = 0, u = 0, v = 0;
  for (let i = 0; i < a.length; i++) if (a[i]) { s += a[i]; u += a[i] * (i % n + .5); v += a[i] * (Math.floor(i / n) + .5); }
  return s ? [u / s / n, v / s / n] : [.5, .5];
}
// The brightest patches. A patch is what surrounds a peak down to 40 % of it, and "share" is the part of the
// whole map inside that outline, so the number on the map and the drawn outline mean the same area.
export function hotspots(field, max = 3, least = .08, soft = 0, n = GRID) {
  const a = soft ? blur(field, soft) : field;
  const sum = total(a), left = Float32Array.from(a), out = [], top = peak(a);
  if (!sum) return out;
  const tops = []; // real local peaks only: the rim left around a patch is not another patch
  for (let y = 1; y < n - 1; y++) for (let x = 1; x < n - 1; x++) { const i = y * n + x, v = a[i]; if (v >= top * .28 && [1, -1, n, -n, n + 1, n - 1, 1 - n, -n - 1].every(d => a[i + d] <= v)) tops.push(i); }
  for (const at of tops.sort((i, j) => a[j] - a[i]).slice(0, 12)) {
    if (!left[at]) continue;
    const cut = left[at] * .4;
    const mask = new Uint8Array(n * n), stack = [at];
    let s = 0, u = 0, v = 0;
    mask[at] = 1;
    while (stack.length) {
      const i = stack.pop(), x = i % n, y = (i - x) / n;
      s += left[i]; u += left[i] * (x + .5); v += left[i] * (y + .5);
      for (const [j, ok] of [[i - 1, x > 0], [i + 1, x < n - 1], [i - n, y > 0], [i + n, y < n - 1]]) if (ok && !mask[j] && left[j] > cut) { mask[j] = 1; stack.push(j); }
    }
    // What is left around a patch already taken is its rim, not a second crowd: it wraps around half of that patch's edge.
    const rim = out.some(o => {
      let edge = 0, wrapped = 0;
      for (let i = n; i < mask.length - n; i++) if (o.mask[i]) for (const d of [1, -1, n, -n]) if (!o.mask[i + d]) { edge++; wrapped += mask[i + d]; }
      return wrapped > edge * .5;
    });
    if (!rim && s / sum >= least) out.push({ u: u / s / n, v: v / s / n, share: s / sum, mask });
    for (let i = 0; i < mask.length; i++) if (mask[i]) left[i] = 0;
  }
  return out.sort((p, q) => q.share - p.share).slice(0, max); // the patch with most of them comes first, not the sharpest peak
}
// Where most of them are, seen from afar: a small dense knot (aircraft waiting at a base) does not win over the battle.
export function heart(a, n = GRID) { const f = blur(a, 7); let at = 0; for (let i = 1; i < f.length; i++) if (f[i] > f[at]) at = i; return f[at] ? { u: (at % n + .5) / n, v: (Math.floor(at / n) + .5) / n } : null; }
const sample = (a, x, y, n = GRID) => {
  if (x < 0 || y < 0 || x > n - 1 || y > n - 1) return 0;
  const x0 = Math.floor(x), y0 = Math.floor(y), x1 = Math.min(n - 1, x0 + 1), y1 = Math.min(n - 1, y0 + 1), p = x - x0, q = y - y0;
  return (1 - q) * ((1 - p) * a[y0 * n + x0] + p * a[y0 * n + x1]) + q * ((1 - p) * a[y1 * n + x0] + p * a[y1 * n + x1]);
};
// Between two moments the crowd travels: the earlier picture is carried forward, the later one is carried back,
// and the two are blended. "move" is the crowd's step in cells over the whole interval.
export function between(a, b, t, move, n = GRID) {
  if (t <= 0) return a;
  if (t >= 1) return b;
  const out = new Float32Array(n * n), [dx, dy] = move;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++)
    out[y * n + x] = (1 - t) * sample(a, x - dx * t, y - dy * t, n) + t * sample(b, x + dx * (1 - t), y + dy * (1 - t), n);
  return out;
}

// ---- Source A: the WTM2 packs. They count time spent (one mark every 5 s), launches and drops. --------------
// Recordings start about 28 s before the aircraft appear. The page counts from that moment, so slot 0 of the
// packs (0:00–0:30, almost empty) joins the first one and every time here is 30 s less than in the old charts.
const CUTS = [0, 30, 60, 90, 120, 150, 180, 240, 270, 300, 360, 420, 540, 600], EARLY = 30;
const LEGACY_KINDS = { where: [0], height: [0], win: [0], shoot: [1, 2, 3], die: [4, 5, 6, 7], locked: [8], survive: [9] };
export class StaySource {
  constructor(pack, aces) {
    this.pack = pack; this.aces = aces; this.unit = 'stay'; this.g = pack.meta.g; this.bounds = pack.meta.bounds;
    this.times = CUTS.slice(1, -1).map((from, i) => ({ from: from - EARLY, to: CUTS[i + 2] - EARLY }));
    this.layouts = pack.meta.layouts; this.cubes = new Map();
    this.coarse = this.g < 24;
    this.pick({});
  }
  pick({ band = 'top', window = '3:2.63', scene = 0 }) {
    const [scope, era] = window.split(':'), key = [band, window, scene].join();
    if (key === this.key) return;
    this.key = key; this.cubes.clear();
    this.scene = Math.min(scene, this.layouts.length - 1);
    this.stats = selection(this.pack.meta, { scene: this.scene, scope: Number(scope), era, br: band });
    this.matches = this.stats.matches;
  }
  get layout() { return this.layouts[this.scene]; }
  cube(kind) {
    if (this.cubes.has(kind)) return this.cubes.get(kind);
    const { fields: [keys, nn, mm, xx, zz, hh, qq], offsets } = this.pack.data, slots = this.g * this.g, size = 104 * slots;
    const c = { n: new Float32Array(size), m: new Float32Array(size), q: new Float32Array(size), h: new Float32Array(size), x: new Float32Array(size), z: new Float32Array(size) };
    for (const { i } of this.stats.groups) {
      const at = i * 10 + kind;
      for (let j = offsets[at]; j < offsets[at + 1]; j++) {
        const o = keys[j] - at * 104 * slots, n = nn[j];
        c.n[o] += n; c.m[o] += mm[j]; c.q[o] += kind < 4 ? n - qq[j] : qq[j]; c.h[o] += n * (hh[j] / 1.5) ** 2;
        if (!kind) { c.x[o] += xx[j] * n * 5; c.z[o] += zz[j] * n * 5; }
      }
    }
    this.cubes.set(kind, c);
    return c;
  }
  // Sum over [from, to] slots, one side (0 = both) and one height band (-1 = all).
  sum(kinds, [from, to], side, alt, names) {
    const slots = this.g * this.g, out = names.map(() => new Float32Array(slots));
    for (const kind of kinds) {
      const c = this.cube(kind);
      for (let s = from ? from + 1 : 0; s <= to + 1; s++) for (let h = 0; h < 4; h++) if (alt < 0 || h === alt) for (let t = 0; t < 2; t++) if (!side || side === t + 1) {
        const o = (s * 8 + h * 2 + t) * slots;
        names.forEach((name, k) => { const src = c[name], dst = out[k]; for (let i = 0; i < slots; i++) dst[i] += src[o + i]; });
      }
    }
    return out;
  }
  amount(kind, span, side = 0, alt = -1) {
    const [n, m] = this.sum(LEGACY_KINDS[kind], span, side, alt, ['n', 'm']);
    return { n: total(n), k: total(m) };
  }
  height(span, side = 0) {
    const [n, h] = this.sum([0], span, side, -1, ['n', 'h']), s = total(n);
    return s ? total(h) / s : 0;
  }
  // [values, weights?] on the common grid
  field(kind, span, side, alt = -1) {
    const up = a => toGrid(a, this.g);
    if (kind === 'ace') return [this.aceField(span, side)];
    if (kind === 'sidegap') {
      const [a] = this.sum([4, 5], span, 1, alt, ['n']), [b] = this.sum([4, 5], span, 2, alt, ['n']);
      const n = up(a), m = up(b);
      return [m.map((v, i) => v - n[i]), m.map((v, i) => v + n[i])];
    }
    if (kind === 'height') { const [n, h] = this.sum([0], span, side, alt, ['n', 'h']); return [up(h), up(n)]; }
    if (kind === 'survive') { const [n, m] = this.sum([9], span, side, alt, ['n', 'm']); return [up(m), up(n)]; }
    if (kind === 'win') {
      const [m, q] = this.sum([0], span, side, alt, ['m', 'q']), won = total(m) || 1, lost = total(q) - total(m) || 1;
      return [up(m.map((v, i) => v / won - (q[i] - v) / lost)), up(q)];
    }
    return [up(this.sum(LEGACY_KINDS[kind], span, side, alt, ['n'])[0])];
  }
  // Mean step of one side, in grid cells per second, for the whole crowd or inside a patch.
  flow(span, side, mask) {
    const [n, x, z] = this.sum([0], span, side, -1, ['n', 'x', 'z']), W = this.bounds[2] - this.bounds[0], g = this.g;
    let s = 0, u = 0, v = 0;
    for (let i = 0; i < n.length; i++) {
      if (!n[i]) continue;
      if (mask) { const cx = Math.floor((i % g + .5) * GRID / g), cy = Math.floor((Math.floor(i / g) + .5) * GRID / g); if (!mask[cy * GRID + cx]) continue; }
      s += n[i]; u += x[i]; v -= z[i];
    }
    return s ? [u / s / W * GRID, v / s / W * GRID] : [0, 0];
  }
  seats(side) { const s = this.stats.sides; return side ? s[side - 1][3] : s[0][3] + s[1][3]; }
  // What the timeline shows: time in the air by height, and how many aircraft are already lost.
  series(side) {
    const seats = this.seats(side) || 1, rows = ALT_SERIES.map(([id, name, color]) => ({ id, name, color, values: [] }));
    let dead = 0;
    this.times.forEach((_, i) => {
      dead += this.amount('die', [i, i], side).n / seats;
      const by = [3, 2, 1, 0].map(a => this.amount('where', [i, i], side, a).n), s = by[0] + by[1] + by[2] + by[3] || 1, up = Math.max(0, 1 - dead);
      [by[0] / s * up, by[1] / s * up, (by[2] + by[3]) / s * up, Math.min(1, dead)].forEach((v, k) => rows[k].values.push(v));
    });
    return rows;
  }
  // The fallback only has where three well-known pilots were on average and how widely they spread.
  aceNodes() {
    const by = Object.values(this.aces?.node_samples?.by_ace || {});
    return (by[0]?.rows || []).map((r, i) => {
      const rows = by.map(a => a.rows[i]?.trajectory).filter(x => x?.n > 0), n = rows.reduce((s, x) => s + x.n, 0);
      const mean = k => rows.reduce((s, x) => s + x[k] * x.n, 0) / (n || 1);
      return { t: Math.max(0, r.t - EARLY), n, prog: mean('prog'), lat: mean('lat'), rprog: mean('rprog'), rlat: mean('rlat'), alt: mean('alt_p50') };
    }).filter(x => x.n >= 30);
  }
  acePath(side) {
    const at = t => spawnOf(this.layout, t, this.bounds), a = at(side), b = at(3 - side);
    if (!a || !b) return [];
    const dx = b[0] - a[0], dy = b[1] - a[1];
    // "lat" is positive to the left of the way to the enemy (map_telemetry.mjs route()).
    return this.aceNodes().map(p => ({ ...p, u: a[0] + dx * p.prog + dy * p.lat, v: a[1] + dy * p.prog - dx * p.lat, ang: Math.atan2(dy, dx), span: Math.hypot(dx, dy) }));
  }
  aceField([from, to], side) {
    const out = new Float32Array(GRID * GRID), path = this.acePath(side || 1), t0 = this.times[from].from, t1 = this.times[to].to;
    const near = path.filter(p => p.t >= t0 && p.t < t1), use = near.length ? near : path.slice(-1);
    for (const p of use) {
      const c = Math.cos(p.ang), s = Math.sin(p.ang), a = Math.max(.03, p.rprog * p.span), b = Math.max(.03, p.rlat * p.span);
      for (let y = 0; y < GRID; y++) for (let x = 0; x < GRID; x++) {
        const du = (x + .5) / GRID - p.u, dv = (y + .5) / GRID - p.v, i = (du * c + dv * s) / a, j = (-du * s + dv * c) / b;
        out[y * GRID + x] += Math.exp(-.5 * (i * i + j * j)) / (a * b) * p.n;
      }
    }
    return out;
  }
}
// ---- Source B: one vote per player and match at 96 × 96 (tactical-people.js). Counts, win rates and the experts'
// height still come from the small pack underneath ("base"), which holds every match.
const PEOPLE_BAND = { top: 'top', 0: 'high' }, PEOPLE_WINDOW = { '3:2.63': 'patch', '3:2.61': 'prev' };
export class PeopleSource {
  constructor(P, base) {
    this.P = P; this.base = base; this.unit = 'people'; this.g = P.grid; this.coarse = false; this.bounds = P.bounds; this.layouts = base.layouts;
    this.times = P.times.map(t => ({ from: t.from, to: Math.min(t.to, 570) }));
  }
  // Which part of the new data answers this selection, or null when only the old data has it.
  static covers(P, st, layouts) {
    const band = PEOPLE_BAND[st.band], window = PEOPLE_WINDOW[st.window], plain = m => String(m).replace(/_norespawn$/i, ''), mission = plain(layouts[st.scene]?.mission);
    if (!P || !band || !window) return null;
    const at = (P.layouts || []).findIndex(l => plain(l.mission ?? l) === mission), layout = at < 0 ? (st.scene ? -1 : 0) : at;
    const ok = (list, id) => !list?.length || list.some(x => x.id === id);
    return layout < 0 || !ok(P.bands, band) || !ok(P.windows, window) ? null : { band, window, layout };
  }
  use(o) { this.o = o; }
  pick(o) { this.base.pick(o); this.scene = this.base.scene; this.matches = this.base.matches; this.stats = this.base.stats; }
  get layout() { return this.base.layout; }
  heat(kind, time, side, alt) { return this.P.heat({ ...this.o, kind, time, side, ...(alt >= 0 ? { alt } : {}) }); }
  field(kind, time, side, alt = -1) {
    const v = this.heat(kind, time, side, alt), w = v.weight;
    return w ? [v.map((x, i) => x * w[i]), Float32Array.from(w)] : [v];
  }
  flow(time, side, mask) {
    const key = [time, side].join('/'), f = (this.flows ??= new Map()).get(this.o.band + this.o.window + this.o.layout + key) || this.P.flow({ ...this.o, time, side });
    this.flows.set(this.o.band + this.o.window + this.o.layout + key, f);
    let s = 0, u = 0, v = 0;
    for (let i = 0; i < f.weight.length; i++) {
      const w = f.weight[i];
      if (!w || (mask && !mask[Math.floor((Math.floor(i / f.g) + .5) * GRID / f.g) * GRID + Math.floor((i % f.g + .5) * GRID / f.g)])) continue;
      s += w; u += w * f.x[i] * f.strength[i]; v += w * f.y[i] * f.strength[i];
    }
    const pace = 300 / (this.bounds[2] - this.bounds[0]) * GRID; // jets cruise near 300 m/s; "strength" is how many agree on the way
    return s ? [u / s * pace, v / s * pace] : [0, 0];
  }
  // Counts by 30 s steps (the finest the events come in), all on this source's own clock. Shares by height and win
  // rates have no clock and come from the small pack, which holds every match.
  get numbers() {
    const P = this.P, me = this, steps = this.times.map((t, i) => [t, i]).filter(([t, i]) => t.to - t.from > 15 || i % 2 === 0).map(([t, i]) => ({ from: t.from, to: t.to - t.from > 15 ? t.to : t.to + 15, span: t.to - t.from > 15 ? [i, i] : [i, i + 1] }));
    const whole = [0, this.base.times.length - 1], field = { shoot: ['shoot', 'hit'], die: ['die'], locked: ['locked'], survive: ['tries', 'saved'] };
    return {
      times: steps, bounds: this.bounds, get layout() { return me.layout; }, get stats() { return me.stats; }, get matches() { return me.matches; }, seats: side => me.base.seats(side),
      height: ([a, b], side) => me.height([steps[a].span[0], steps[b].span[1]], side),
      amount(kind, [a, b], side = 0, alt = -1) {
        if (alt >= 0 || !field[kind]) return me.base.amount(kind, whole, side, alt);
        const e = P.facts({ ...me.o, time: [steps[a].span[0], steps[b].span[1]], side }).events, [n, k] = field[kind];
        return { n: e[n], k: k ? e[k] : 0 };
      },
    };
  }
  height(time, side) { const h = this.heat('height', time, side, -1); return h.reduce((s, x, i) => s + x * h.weight[i], 0); }
  series(side) {
    const by = this.times.map((_, i) => this.P.actions({ ...this.o, time: i, side }));
    return ACTIONS.map(([id, name, color]) => ({ id, name, color, values: by.map(a => a[id] || 0) }));
  }
  // The experts' way: the middle of their main group, step by step, over the first three minutes.
  acePath(side) {
    const out = [];
    for (let i = 0; i < this.times.length && this.times[i].from < 180; i += 2) {
      const h = hotspots(blur(this.heat('ace', [i, i + 1], side, -1), 1.5), 1, .08, 1.5)[0];
      if (h) out.push({ t: this.times[i].from, u: h.u, v: h.v });
    }
    return out;
  }
}
export function spawnOf(layout, side, [x0, z0, x1, z1]) {
  const s = layout.spawn?.find(a => a[0] === side && !a[5]), f = layout.af?.find(a => a[0] === side);
  const p = s ? [s[1], s[2]] : f && [(f[1] + f[3]) / 2, (f[2] + f[4]) / 2];
  return p ? [(p[0] - x0) / (x1 - x0), (z1 - p[1]) / (z1 - z0)] : null;
}

// A route ends where its crowd stops moving away from home: after that, late arrivals would drag the line back.
export function trail(points, home) {
  let far = 0;
  const end = points.findIndex(p => { const d = Math.hypot(p.u - home[0], p.v - home[1]); far = Math.max(far, d); return d < far * .75; });
  return end < 0 ? points : points.slice(0, end);
}

// ---- Pictures: tone fields in 0–1 ready to colour -----------------------------
// mode duo: a = your side, b = the enemy. mode one: a = brightness of a single colour, b = how solid it is.
const slotAt = (times, t) => { let i = times.length - 1; while (i > 0 && t < times[i].from) i--; return i; };
export class Pictures {
  constructor(source, state) { this.s = source; this.st = state; this.cache = new Map(); }
  sides() { const { look, home } = this.st; return look === 0 ? [home, 3 - home] : [look === 1 ? home : 3 - home]; }
  raw(kind, span, side) {
    const key = [kind, span, side, this.st.alt].join('/');
    if (!this.cache.has(key)) {
      const sharp = this.s.coarse ? 9 : kind === 'survive' ? 7 : kind === 'where' ? 2 : kind === 'ace' ? 1.2 : 2.6;
      this.cache.set(key, this.s.field(kind, span, side, this.st.alt).map(a => blur(a, sharp)));
    }
    return this.cache.get(key);
  }
  // One still picture for a span of slots.
  still(kind, span) {
    const key = ['still', kind, span, this.st.look, this.st.home, this.st.alt].join('/');
    if (this.cache.has(key)) return this.cache.get(key);
    const { home, look } = this.st, side = look === 0 ? 0 : look === 1 ? home : 3 - home;
    let pic;
    if (kind === 'height' || kind === 'survive') {
      const [v, w] = this.raw(kind, span, side), top = peak(w) || 1, solid = w.map(x => clip((x / top - .035) / .3) ** .8);
      const val = v.map((x, i) => w[i] > top * .02 ? x / w[i] : 0);
      const seen = [...val].filter((_, i) => solid[i] > .15).sort((a, b) => a - b);
      const lo = seen[Math.floor(seen.length * .04)] ?? 0, hi = seen[Math.floor(seen.length * .97)] ?? 1;
      pic = { mode: kind, a: kind === 'height' ? val.map(x => clip(x / TOP)) : val.map(x => clip((x - lo) / (hi - lo || 1))), b: solid, val, w, top };
    } else if (kind === 'win') {
      const [d, w] = this.raw(kind, span, side), up = d.map(v => Math.max(0, v)), top = peak(up) || 1, a = up.map(v => clip(v / top / .92));
      pic = { mode: 'win', a, b: a.map(v => clip((v - .1) / .35)), val: up, less: d.map(v => Math.max(0, -v)), w };
    } else if (kind === 'sidegap') {
      // positive: the enemy of side 1 loses more aircraft here
      const [d, w] = this.raw(kind, span, 0), sign = home === 1 ? 1 : -1, top = peak(d.map(Math.abs)) || 1;
      const mine = d.map(v => Math.max(0, v * sign)), them = d.map(v => Math.max(0, -v * sign));
      pic = { mode: 'duo', a: look === 2 ? new Float32Array(d.length) : mine.map(v => clip(v / top)), b: look === 1 ? new Float32Array(d.length) : them.map(v => clip(v / top)), mine, them, w };
    } else {
      const f = this.sides().map(s => { const [v] = this.raw(kind, span, s), n = total(v) || 1; return v.map(x => x / n); });
      const top = Math.max(...f.map(peak)) || 1, tone = v => v.map(x => clip(x / top / .94)), none = new Float32Array(GRID * GRID);
      const mine = look === 2 ? none : f[0], them = look === 0 ? f[1] : look === 2 ? f[0] : none;
      pic = { mode: 'duo', a: tone(mine), b: tone(them), mine, them };
    }
    this.cache.set(key, pic);
    return pic;
  }
  // The picture at second t: both neighbouring slots, carried along with the crowd.
  at(kind, t) {
    const times = this.s.times, mid = i => (times[i].from + times[i].to) / 2;
    let i = slotAt(times, t);
    if (t < mid(i) && i > 0) i--;
    const j = Math.min(times.length - 1, i + 1), f = j === i ? 0 : clip((t - mid(i)) / (mid(j) - mid(i)));
    const A = this.still(kind, [i, i]);
    if (!f) return A;
    const B = this.still(kind, [j, j]), dt = mid(j) - mid(i), [p, q] = this.sides().length > 1 ? this.sides() : [this.st.home, 3 - this.st.home];
    const move = side => this.step(i, side).map(v => v * dt);
    // The raw fields come along on demand, so words and outlines describe exactly what is drawn.
    const pic = { mode: A.mode }, blend = (k, m) => Object.defineProperty(pic, k, { get() { const v = A[k] && between(A[k], B[k], f, m); Object.defineProperty(pic, k, { value: v }); return v; }, configurable: true });
    if (A.mode === 'duo') { blend('a', move(p)); blend('b', move(q)); blend('mine', move(p)); blend('them', move(q)); }
    else for (const k of ['a', 'b', 'val', 'w']) blend(k, [0, 0]);
    return pic;
  }
  step(i, side) {
    const key = ['step', i, side].join('/');
    if (!this.cache.has(key)) this.cache.set(key, this.s.flow([i, i], side));
    return this.cache.get(key);
  }
}

// ---- Sentences ----------------------------------------------------------------
// Everything said on the page is computed here. "stay" sources never claim a number of people.
const slotName = x => x.from >= 510 ? '9 分钟以后' : say(x.from) + '到 ' + say(x.to);
const rateOf = (rows, times) => rows.map((v, i) => v / (times[i].to - times[i].from));
const maxAt = a => a.reduce((b, v, i) => v > a[b] ? i : b, 0);
export class Story {
  constructor(source, state, pictures) { this.n = source.numbers || source; this.s = source; this.st = state; this.p = pictures; this.all = [0, source.times.length - 1]; }
  get people() { return this.s.unit === 'people'; } // the action timeline is available
  who(side) { return side === this.st.home ? '你家' : '敌人'; }
  focus() { return this.st.look === 2 ? 3 - this.st.home : this.st.home; }
  lost(i) { return (this.dead ??= this.s.series(0).find(x => x.id === 'dead').values)[i]; }
  curve(kind, side = 0) { return this.n.times.map((_, i) => this.n.amount(kind, [i, i], side).n); }
  // Missiles are flying in numbers: at least half of the busiest rate of launches.
  firing(i) { this.shots ??= rateOf(this.curve('shoot'), this.s.times); return this.shots[i] >= Math.max(...this.shots) * .5; }
  // The middle of the main crowd, step by step, over the first three minutes.
  way(side) { const t = this.s.times; return trail(t.map((x, i) => ({ ...x, i })).filter(x => x.from < 180 && (x.to - x.from > 15 || x.i % 2 === 0)).map(x => { const h = hotspots(this.p.raw('where', [x.i, x.i], side)[0], 1, .08, 2)[0]; return h && { t: x.from, u: h.u, v: h.v }; }).filter(Boolean), spawnOf(this.s.layout, side, this.s.bounds)); }
  best(side) { return trail((this.s.acePath?.(side) || []).filter(p => p.t <= 180), spawnOf(this.s.layout, side, this.s.bounds)); }
  // Is this patch also where most aircraft fall?
  risky(h) { const p = new Pictures(this.s, { ...this.st, look: 0 }); p.cache = this.p.cache; const d = p.still('die', this.all), x = hotspots(d.mine.map((v, i) => v + d.them[i]), 1)[0]; return !!x && Math.hypot(h.u - x.u, h.v - x.v) < .14; }
  // First moment both sides share a good part of the same ground.
  meet() {
    const { times } = this.s;
    let best = null;
    for (let i = slotAt(times, 30); i < times.length - 2; i++) {
      const pic = new Pictures(this.s, { ...this.st, look: 0, alt: -1 });
      pic.cache = this.p.cache;
      const { mine, them } = pic.still('where', [i, i]), both = mine.map((v, k) => Math.min(v, them[k])), share = total(both);
      if (!best || share > best.share) best = { i, share, both };
      if (share >= .3) { best = { i, share, both }; break; }
    }
    return { t: times[best.i].from, share: best.share, at: centre(best.both), mask: best.both };
  }
  tell(kind) {
    // Pictures come from the drawn source. Counts and times come from the same source, so its clock is the only one used.
    const s = this.n, { times } = s, side = this.st.look === 0 ? 0 : this.focus(), all = this.all, every = [0, times.length - 1], cut = (a, b) => [slotAt(times, a), slotAt(times, b - 1)], spots = (k, n = 1) => {
      const pic = this.p.still(k, all), a = pic.mine && this.st.look !== 2 ? pic.mine : pic.them || pic.val;
      const both = this.st.look === 0 && pic.mine ? pic.mine.map((v, i) => v + pic.them[i]) : a;
      return hotspots(both, n)[0];
    };
    if (kind === 'where') {
      const me = this.focus(), at = t => { const i = slotAt(this.s.times, t); return centre(this.p.raw('where', [i, i], me)[0]); }, a = at(10), b = at(95), m = this.meet();
      return { title: this.who(me) + '从' + place(...a) + '往' + direction(b[0] - a[0], b[1] - a[1]) + '压，' + say(m.t) + '左右和' + this.who(3 - me) + '混战', body: (from => from < m.t - 20 ? say(from || 15) + '起，两边就隔着老远打导弹。' : '')(times[times.findIndex((_, i) => this.firing(i))].from) };
    }
    if (kind === 'height') {
      const h = times.map((_, i) => s.height([i, i], side)), i = maxAt(h.slice(0, slotAt(times, 240))), later = slotAt(times, 240);
      return { title: (h[i] > h[0] * 1.3 ? '开局先爬，' : '') + (i ? say(times[i].from) + '左右最高' : '一出生就最高'), body: '最高时平均离地 ' + metres(h[i]) + '，' + say(times[later].from) + '时只剩 ' + metres(h[later]) + '。' };
    }
    if (kind === 'shoot') {
      const c = this.curve('shoot', side), i = maxAt(rateOf(c, times)), early = s.amount('shoot', cut(0, 90), side), late = s.amount('shoot', cut(120, 240), side), a = early.k / early.n, b = late.k / late.n;
      return { title: slotName(times[i]) + '开火最密', body: differs(early.k, early.n, late.k, late.n) && b > a ? '别打太早：1 分半以前 100 枚中 ' + hundred(a) + ' 枚，2 分钟以后中 ' + hundred(b) + ' 枚。' : '早打晚打，命中差不多。' };
    }
    if (kind === 'die') {
      const c = this.curve('die', side), sum = c.reduce((a, b) => a + b, 0) || 1, i = maxAt(rateOf(c, times)), at = spots('die');
      let acc = 0, on = 0;
      while (on < c.length - 1 && (acc += c[on]) / sum < .05) on++;
      return { title: (at ? place(at.u, at.v) + '最危险，' : '') + slotName(times[i]) + '死得最多', body: on < i ? say(times[on].from) + '起就开始大量被击落。' : '' };
    }
    if (kind === 'locked') {
      const c = this.curve('locked', side), sum = c.reduce((a, b) => a + b, 0) || 1;
      let acc = 0, i = 0;
      while (i < c.length - 1 && (acc += c[i]) < sum / 2) i++;
      return { title: '一半人在 ' + say(times[i].to) + '以前就被敌人的雷达锁上', body: '进亮的地方前，先想好往哪掉头。' };
    }
    if (kind === 'survive') {
      // By height only the old packs know; no clock is involved.
      const b = this.s.base || s, span = [0, b.times.length - 1], [low, high] = [0, 3].map(a => b.amount('survive', span, side, a)), r = x => x.k / x.n;
      if (low.n < 30 || high.n < 30) return { title: '记录太少，高低先不比', body: '' };
      return { title: differs(high.k, high.n, low.k, low.n) && r(high) > r(low) ? '被锁后别往地面钻' : '被锁后，飞高飞低差不多', body: '投了干扰，60 米以下 100 次活 ' + hundred(r(low)) + ' 次，5000 米以上活 ' + hundred(r(high)) + ' 次。' };
    }
    if (kind === 'win') {
      const at = spots('win'), r = this.routes(side), best = r[0], rest = r.filter(x => x.id !== 3).reduce((a, x) => [a[0] + x.k, a[1] + x.n], [0, 0]), M = s.matches, p = best && best.k / best.n, q = rest[0] / (rest[1] || 1);
      const high = best?.id === 3 && differs(p * Math.min(M, best.n), Math.min(M, best.n), q * Math.min(M, rest[1]), Math.min(M, rest[1]));
      return { title: at ? '赢的人更常在' + place(at.u, at.v) + (high ? '，飞得也更高' : '') : '赢的和输的，去的地方差不多', body: high ? '开局爬到 5000 米以上，100 局赢 ' + hundred(p) + ' 局，没爬高的赢 ' + hundred(q) + ' 局' + (p - q < .08 ? '，差得不多。' : '。') : '' };
    }
    if (kind === 'sidegap') {
      const a = s.stats.sides[0], p = a[1] / a[2], t = p >= .5 ? 1 : 2, w = Math.max(p, 1 - p), M = Math.min(a[2], s.matches), sure = Math.abs(p - .5) > 1.96 * Math.sqrt(.25 / M), home = place(...spawnOf(s.layout, t, s.bounds)), wins = '100 局赢 ' + hundred(w) + ' 局';
      return !sure || w < .52 ? { title: '出生在哪边，赢面差不多', body: '' } : { title: (t === this.st.home ? '你家' : '敌人') + '出生的' + home + (w < .55 ? '略占便宜，' : '占便宜，') + wins, body: '' };
    }
    if (this.people) {
      const me = this.focus(), i = slotAt(this.s.times, 90), a = centre(this.p.raw('ace', [i, i], me)[0]), b = centre(this.p.raw('where', [i, i], me)[0]), p = spawnOf(s.layout, me, s.bounds), q = spawnOf(s.layout, 3 - me, s.bounds);
      const L = Math.hypot(q[0] - p[0], q[1] - p[1]) ** 2, off = c => Math.abs((c[0] - p[0]) * (q[1] - p[1]) - (c[1] - p[1]) * (q[0] - p[0])) / L, ahead = ((a[0] - b[0]) * (q[0] - p[0]) + (a[1] - b[1]) * (q[1] - p[1])) / L;
      const bits = [off(a) - off(b) > .04 ? '更靠' + direction(a[0] - b[0], a[1] - b[1]) : '', ahead > .04 ? '更靠前' : ahead < -.04 ? '更靠后' : ''].filter(Boolean);
      return { title: bits.length ? '高手比大多数人' + bits.join('，也') : '高手和大多数人走的路差不多', body: '高手：全站战绩前 5% 的玩家。' };
    }
    const path = s.acePath?.(this.focus()) || [], p2 = path.find(x => x.t === 90), top = path.reduce((a, b) => b.alt > (a?.alt || 0) ? b : a, null);
    return top ? { title: '高手先爬到 ' + Math.floor(top.alt / 1000) + '000 多米，' + (Math.abs(p2?.lat || 0) > .1 ? '再从侧面绕' : '再正面压'), body: '这是所有地图合起来的打法。' } : { title: '这张地图还没有高手的记录', body: '' };
  }
  routes(side) {
    const r = this.n.stats.routes;
    return [0, 1, 2, 3].map(i => {
      const v = side ? r[(side - 1) * 4 + i] : r[i].map((x, j) => x + r[i + 4][j]);
      return { id: i, k: v[1], n: v[2] };
    }).filter(x => x.n >= 30).sort((a, b) => b.k / b.n - a.k / a.n);
  }
  // Under the map: what most of them are doing right now. The dead are counted out of everyone, actions out of the living.
  caption(kind, t, series) {
    const { times } = this.s, i = slotAt(times, t), me = this.focus(), head = t >= 540 ? '9 分钟以后：' : '开局 ' + say(t) + '：', dead = series.find(x => x.id === 'dead').values[i], gone = ofTen(dead), lead = head + (gone ? gone + '已被击落，' : '');
    if (this.people) {
      const live = 1 - dead || 1, now = series.filter(x => !['dead', 'other'].includes(x.id)).map(x => ({ ...x, v: x.values[i] / live })).sort((a, b) => b.v - a.v), [a, b] = now;
      if (!gone) return head + ofTen(a.v) + '在' + a.name + (a.v < .75 && b.v >= .15 ? '，' + Math.round(b.v * 10) + ' 个在' + b.name : '');
      if (a.v - b.v < .05) return lead + '活着的有的' + a.name + '，有的' + b.name; // too close to call a winner
      return lead + '活着的里' + (a.v >= .5 ? '一多半在' + a.name : a.name + '的最多');
    }
    if (kind === 'ace') {
      const path = this.s.acePath(me), k = path.findIndex(p => p.t > t), a = path[k < 0 ? path.length - 1 : Math.max(0, k - 1)], b = path[k < 0 ? path.length - 1 : k], f = a && b && b.t > a.t ? clip((t - a.t) / (b.t - a.t)) : 0;
      if (a) return head + '高手多在' + place(a.u + (b.u - a.u) * f, a.v + (b.v - a.v) * f) + '，离地 ' + metres(a.alt + (b.alt - a.alt) * f);
    }
    const both = this.st.look === 0, mine = this.p.raw('where', [i, i], me)[0], them = both && this.p.raw('where', [i, i], 3 - me)[0], spot = heart(both ? mine.map((v, k) => v + them[k]) : mine), [dx, dy] = this.s.flow([i, i], me);
    if (both && t < (this.met ??= this.meet()).t) return lead + (this.firing(i) ? '两边隔着老远打导弹' : '两边都在往对面飞');
    return lead + (gone ? '活着的' : both ? '两边' : this.who(me)) + (spot ? '多在' + place(spot.u, spot.v) : '散在各处') + (both || Math.hypot(dx, dy) * 1000 < 60 ? '缠斗' : '，正往' + direction(dx, dy) + '飞');
  }
  sum(series) {
    const d = series.find(x => x.id === 'dead')?.values.at(-1), me = this.focus(), a = this.p.raw('die', this.all, me)[0], b = this.st.look === 0 && this.p.raw('die', this.all, 3 - me)[0], h = heart(b ? a.map((v, i) => v + b[i]) : a);
    return (h ? '仗主要在' + place(h.u, h.v) + '打' : '到处都在打') + (d >= .05 ? '，' + ofTen(d) + '最后被击落' : '');
  }
  // Words written on the map itself: at most three.
  marks(kind, span, pic = this.p.still(kind, span)) {
    const out = [], { home, look } = this.st, p = this.people, whole = span[1] > span[0], thin = !whole && this.lost(span[0]) >= .1;
    const push = (side, h, text, extra = {}) => out.push({ key: kind + side + out.filter(o => o.side === side).length, side, u: h.u, v: h.v, mask: h.mask, r: Math.sqrt(h.mask.reduce((s, x) => s + x, 0) / Math.PI) / GRID, text, ...extra });
    const near = (side, mask) => { const f = this.p.raw('where', span, side)[0], n = total(f) || 1; let s = 0; mask.forEach((on, i) => { if (on) s += f[i]; }); return s / n; };
    if (kind === 'die' && look === 0) {
      // Both sides mostly fall in the same place: one danger zone, one outline, one sentence.
      const [a, b] = [pic.mine, pic.them].map(f => hotspots(f, 1, .05)[0]);
      if (a && b && Math.hypot(a.u - b.u, a.v - b.v) < .13) {
        const h = hotspots(pic.mine.map((v, i) => v + pic.them[i]), 1, .05)[0];
        push(0, h, '最危险，两边都多死在这', { sub: this.s.coarse ? '' : '被击落的人，' + ofTen(h.share, '个', '个') + '在圈里' });
        return out;
      }
    }
    if (kind === 'where' && look === 0 && !this.s.coarse) {
      const [a, b] = [pic.mine, pic.them].map(f => hotspots(f, 1, .05, 2.5)[0]);
      if (a && b && Math.hypot(a.u - b.u, a.v - b.v) < .09) {
        const h = hotspots(pic.mine.map((v, i) => v + pic.them[i]), 1, .05, 2.5)[0];
        push(0, h, '两边混在这一块打', { sub: (thin ? '活着的人，' : '') + partOf(h.share) + '在圈里' });
        return out;
      }
    }
    if (kind === 'ace' && look !== 2 && !this.s.coarse) {
      // The two routes carry their own names, so nobody has to look up which line is which.
      const ends = [[this.best(home).at(-1), '高手的路线'], [this.way(home).at(-1), '大多数人的路线']];
      ends.forEach(([p, text]) => p && out.push({ key: 'way' + text, side: 0, u: p.u, v: p.v, r: .02, text }));
    }
    if (pic.mode === 'duo' && kind !== 'sidegap') {
      const one = look !== 0;
      for (const [side, a] of [[home, pic.mine], [3 - home, pic.them]]) {
        if (!total(a) || (kind === 'ace' && side === home && !this.s.coarse)) continue;
        hotspots(a, one ? 3 : kind === 'where' || kind === 'ace' ? 1 : 1, one ? .08 : .05, kind === 'where' ? 2.5 : 0).forEach((h, n) => {
          const who = this.who(side), q = {
            where: who + ofTen(h.share) + '在这', shoot: who + '在这开火', die: who + '多死在这', locked: who + '多在这被锁', ace: side === home ? '高手常在这' : '敌方高手常在这',
          }[kind];
          let text = q;
          const k = kind === 'shoot' ? one ? ofTen(h.share, '枚导弹', '枚') + '从圈里打出' : partOf(h.share) + '导弹从圈里打出' : kind === 'die' ? one ? '被击落的人，' + ofTen(h.share, '个', '个') + '在圈里' : '被击落的' + partOf(h.share) + '在圈里' : one ? ofTen(h.share) + '在圈里' : partOf(h.share) + '人在圈里';
          if (kind === 'where') text = whole || this.s.coarse ? who + '大多在这一带' : one ? who + (thin ? '活着的，' : '，') + ofTen(h.share) + '在圈里' : who + (thin ? '活着的' : '') + partOf(h.share) + '在这圈里';
          if (n && kind !== 'where') text = '这里也不少';
          if (kind === 'where' && !one && !this.s.coarse && h.share < .25) { text = who + (thin ? '活着的' : '') + '散在各处'; h.mask.loose = true; }
          let move = null;
          if (kind === 'where' || kind === 'ace') { const f = kind === 'where' ? this.s.flow(span, side, h.mask) : [0, 0]; if (Math.hypot(...f) * 1000 > 30 && span[1] - span[0] < 2) move = f; }
          if (this.s.coarse) h.mask.loose = true;
          push(side, h, text, { sub: this.s.coarse || kind !== 'die' && !one || kind === 'where' || kind === 'ace' ? '' : k, move });
        });
      }
    } else if (pic.mode === 'height') {
      hotspots(pic.w, 2, .1).forEach(h => { let s = 0, w = 0; h.mask.forEach((on, i) => { if (on) { s += pic.val[i] * pic.w[i]; w += pic.w[i]; } }); const mine = near(home, h.mask), them = near(3 - home, h.mask), who = look ? '' : mine > 2 * them ? '你家' : them > 2 * mine ? '敌人' : ''; push(0, h, (who || '这里') + '多半离地 ' + metres(s / w)); });
    } else if (pic.mode === 'survive') {
      // The worst ground: where most of the shortfall against the average sits.
      let s = 0, w = 0; pic.w.forEach((v, i) => { w += v; s += v * pic.val[i]; });
      const mean = s / w, sort = sign => hotspots(blur(pic.w.map((v, i) => v * Math.max(0, sign * (pic.val[i] - mean))), 1.2), 1, .1)[0];
      // Too few cases per place for numbers or for comparing neighbours: name the bad ground and leave it at that.
      const h = sort(-1);
      if (h) { h.mask.loose = true; push(0, h, '这一带难活', { on: true }); }
    } else if (kind === 'win') {
      hotspots(pic.val, 2, .1).forEach((h, n) => push(0, h, n ? '这里也是' : '赢的人更常在这', { sub: !n && this.risky(h) ? '但也最危险' : '' }));
    } else {
      for (const [side, a, w] of (p ? [[home, pic.mine, '你家在这不容易死'], [3 - home, pic.them, '敌人在这不容易死']] : [[home, pic.mine, '你家在这击落多'], [3 - home, pic.them, '敌人在这击落多']])) if (look === 0 || (look === 1) === (side === home)) { const h = hotspots(a, 1, .1)[0]; if (h) push(side, h, w); }
    }
    return out;
  }
  // Short answer for the spot under the pointer: the neighbourhood is about 10 km across.
  point(kind, span, u, v) {
    const pic = this.p.still(kind, span), r = 4, cx = u * GRID, cy = v * GRID, near = a => { let s = 0; for (let y = Math.max(0, Math.floor(cy - r)); y < Math.min(GRID, cy + r); y++) for (let x = Math.max(0, Math.floor(cx - r)); x < Math.min(GRID, cx + r); x++) if (Math.hypot(x + .5 - cx, y + .5 - cy) <= r) s += a[y * GRID + x]; return s; };
    if (pic.mode === 'survive') return '';
    if (pic.mode === 'height') {
      const w = near(pic.w), x = near(pic.val.map((q, i) => q * pic.w[i])) / (w || 1);
      if (w < total(pic.w) * .002) return '这附近很少有记录';
      return '这附近平均离地 ' + metres(x);
    }
    if (kind === 'win' || kind === 'sidegap') return '';
    const noun = kind === 'shoot' ? '枚导弹' : '个人', part = (a, who) => { const s = near(a) / (total(a) || 1), n = Math.round(s * 100); return !total(a) ? '' : who + (n ? '每 100 ' + noun + '有 ' + n + ' ' + noun.charAt(0) + '在这附近' : '很少到这附近'); };
    return [part(pic.mine, '你家'), part(pic.them, '敌人')].filter(Boolean).join('；');
  }
  // Numbers behind the sentence, shown only inside 怎么算的.
  rows(kind) {
    const s = this.n, all = [0, s.times.length - 1], N = n => Math.round(n).toLocaleString('en-US'), side = this.st.look === 0 ? 0 : this.focus(), out = [['对局', N(s.matches) + ' 局', '']];
    const iv = (k, n) => { if (n < 30) return '记录太少'; const p = k / n, z = 1.96, d = 1 + z * z / n, m = (p + z * z / 2 / n) / d, h = z * Math.sqrt(p * (1 - p) / n + z * z / 4 / n / n) / d; return ((m - h) * 100).toFixed(1) + '%–' + ((m + h) * 100).toFixed(1) + '%'; };
    if (this.people) out.push(['画图用的对局', N(this.s.P.facts(this.s.o).matches) + ' 局', '抽样']);
    out.push(['上场的人', N(s.seats(side)) + ' 人次', '']);
    const pc = (k, n) => (n ? (100 * k / n).toFixed(1) + '%' : '无');
    if (kind === 'where' || kind === 'height') for (const [a, name] of ALTS.slice(1)) out.push([name, pc(s.amount('where', all, side, a).n, s.amount('where', all, side).n) + ' 的时间', '']);
    if (kind === 'shoot') { const x = s.amount('shoot', all, side); out.push(['导弹', N(x.n) + ' 枚', ''], ['打中', pc(x.k, x.n), iv(x.k, x.n)]); }
    if (kind === 'die') out.push(['被击落或坠毁', N(s.amount('die', all, side).n) + ' 人次', '']);
    if (kind === 'locked') out.push(['第一次被锁', N(s.amount('locked', all, side).n) + ' 次', '']);
    if (kind === 'survive') for (const [a, name] of ALTS) { const x = s.amount('survive', all, side, a); out.push([name, pc(x.k, x.n) + '，' + N(x.n) + ' 次', iv(x.k, x.n)]); }
    if (kind === 'win') for (const r of this.routes(side)) { const m = Math.min(s.matches, r.n); out.push(['开局' + ['走左边', '走中间', '走右边', '爬到 5000 米以上'][r.id], pc(r.k, r.n), iv(r.k / r.n * m, m)]); }
    if (kind === 'sidegap') s.stats.sides.forEach((a, i) => out.push(['出生在' + place(...spawnOf(s.layout, i + 1, s.bounds)), pc(a[1], a[2]), iv(a[1], a[2])]));
    if (kind === 'ace') out.push(['高手', '3 位', '756 局录像里的平均位置，不是这张地图单独的记录']);
    return out;
  }
}

// ---- Colour ---------------------------------------------------------------------
// Fixed colours: they mean "your side", "the enemy", "height"… and never follow the site accent.
// Each ramp runs from clear to bright in one hue; blue/orange stay apart for colour-blind readers.
const RAMPS = {
  mine: [[16, 60, 140], [59, 158, 255], [186, 226, 255]], them: [[140, 52, 10], [232, 119, 46], [255, 214, 170]],
  height: [[54, 72, 16], [146, 186, 52], [240, 255, 190]], survive: [[166, 36, 58], [92, 124, 120], [176, 255, 228]], win: [[10, 84, 66], [20, 176, 138], [206, 255, 236]],
};
export const LUT = {};
for (const [name, [lo, mid, hi]] of Object.entries(RAMPS)) {
  const t = LUT[name] = new Float32Array(256 * 3);
  for (let i = 0; i < 256; i++) { const x = i / 255, k = x < .6 ? x / .6 : (x - .6) / .4, [p, q] = x < .6 ? [lo, mid] : [mid, hi]; for (let c = 0; c < 3; c++) t[i * 3 + c] = p[c] + (q[c] - p[c]) * k; }
}
const solidOf = v => v <= .07 ? 0 : v >= .5 ? .94 : .94 * (1 - (1 - (v - .07) / .43) ** 2);
const SOLID = Float32Array.from({ length: 256 }, (_, i) => solidOf(i / 255));
// Writes premixed colour for one pixel into c: [r, g, b, alpha]
function shade(mode, a, b, c) {
  const i = Math.min(255, Math.max(0, a * 255 | 0)), j = Math.min(255, Math.max(0, b * 255 | 0));
  if (mode === 'duo') {
    const p = SOLID[i], q = SOLID[j], s = p + q;
    if (!s) { c[3] = 0; return; }
    const mix = Math.min(p, q) / Math.max(p, q), w = mix * mix * .55, m = LUT.mine, t = LUT.them;
    for (let k = 0; k < 3; k++) { const v = (m[i * 3 + k] * p + t[j * 3 + k] * q) / s; c[k] = v + (k === 1 ? 226 - v : 244 - v) * w; }
    c[3] = Math.max(p, q);
    return;
  }
  const t = LUT[mode];
  for (let k = 0; k < 3; k++) c[k] = t[i * 3 + k];
  c[3] = .92 * b;
}
// Cubic B-spline from the 96 grid to the drawing grid, so patches have round edges at any size.
const splines = new Map();
function spline(m, n = GRID) {
  if (!splines.has(m)) {
    const at = new Int16Array(m * 4), w = new Float32Array(m * 4);
    for (let i = 0; i < m; i++) {
      const u = (i + .5) / m * n - .5, k = Math.floor(u), t = u - k;
      [(1 - t) ** 3 / 6, (3 * t ** 3 - 6 * t * t + 4) / 6, (-3 * t ** 3 + 3 * t * t + 3 * t + 1) / 6, t ** 3 / 6].forEach((x, d) => { at[i * 4 + d] = clip(k - 1 + d, 0, n - 1); w[i * 4 + d] = x; });
    }
    splines.set(m, { at, w, mid: new Float32Array(m * n) });
  }
  return splines.get(m);
}
function enlarge(a, m, out, n = GRID) {
  const { at, w, mid } = spline(m);
  for (let y = 0; y < n; y++) for (let x = 0; x < m; x++) { const o = y * n, i = x * 4; mid[y * m + x] = a[o + at[i]] * w[i] + a[o + at[i + 1]] * w[i + 1] + a[o + at[i + 2]] * w[i + 2] + a[o + at[i + 3]] * w[i + 3]; }
  for (let y = 0; y < m; y++) {
    const i = y * 4, p = at[i] * m, q = at[i + 1] * m, r = at[i + 2] * m, s = at[i + 3] * m, [a0, a1, a2, a3] = [w[i], w[i + 1], w[i + 2], w[i + 3]];
    for (let x = 0; x < m; x++) out[y * m + x] = mid[p + x] * a0 + mid[q + x] * a1 + mid[r + x] * a2 + mid[s + x] * a3;
  }
  return out;
}
export class Painter {
  constructor(m) { this.m = m; this.cv = document.createElement('canvas'); this.cv.width = this.cv.height = m; this.c = this.cv.getContext('2d'); this.img = this.c.createImageData(m, m); this.f = [0, 1].map(() => new Float32Array(m * m)); }
  // pic now, and while two questions hand over also the colours of the previous one
  paint(pic, from, e = 1) {
    const { m, img: { data }, f: [a, b] } = this, c = [0, 0, 0, 0], d = [0, 0, 0, 0];
    enlarge(pic.a, m, a); enlarge(pic.b, m, b);
    for (let i = 0, o = 0; i < m * m; i++, o += 4) {
      shade(pic.mode, a[i], b[i], c);
      if (from && from !== pic.mode && e < 1) {
        shade(from, a[i], b[i], d);
        const s = c[3] * e + d[3] * (1 - e);
        if (s) for (let k = 0; k < 3; k++) c[k] = (c[k] * c[3] * e + d[k] * d[3] * (1 - e)) / s;
        c[3] = s;
      }
      data[o] = c[0]; data[o + 1] = c[1]; data[o + 2] = c[2]; data[o + 3] = c[3] * 255;
    }
    this.c.putImageData(this.img, 0, 0);
    return this.cv;
  }
}
// The game map, darkened and without colour, so only the crowd shines.
function quietBase(bitmap, size = 1024) {
  const cv = document.createElement('canvas'); cv.width = cv.height = size;
  const c = cv.getContext('2d', { willReadFrequently: true });
  c.imageSmoothingQuality = 'high'; c.drawImage(bitmap, 0, 0, size, size);
  const img = c.getImageData(0, 0, size, size), d = img.data, lum = i => .3 * d[i] + .59 * d[i + 1] + .11 * d[i + 2];
  let mean = 0;
  for (let i = 0; i < d.length; i += 64) mean += lum(i);
  mean /= d.length / 64;
  for (let i = 0; i < d.length; i += 4) { const v = clip(44 + (lum(i) - mean) * .42, 16, 104); d[i] = v; d[i + 1] = v; d[i + 2] = v + 2; }
  c.putImageData(img, 0, 0);
  return cv;
}

export class HeatMap {
  constructor(host, ui) {
    this.host = host; this.ui = ui; this.cv = host.querySelector('canvas'); this.c = this.cv.getContext('2d'); this.words = host.querySelector('.hm-words');
    this.painter = new Painter(globalThis.innerWidth < 700 ? 208 : 320); this.fade = 1; this.notes = new Map(); this.overlay = {};
    try { this.ro = new ResizeObserver(() => this.fit()); this.ro.observe(host); } catch { /* old browser: sized once */ }
    this.fit();
  }
  fit() {
    const w = this.host.clientWidth;
    if (!w) return;
    const dpr = Math.min(3, devicePixelRatio || 1), px = Math.round(w * dpr);
    this.w = w; this.dpr = px / w;
    if (this.cv.width !== px) { this.cv.width = this.cv.height = px; }
    this.lay(); this.draw();
  }
  setBase(bitmap) { this.lastBase = this.base; this.base = quietBase(bitmap); this.baseFade = this.lastBase && this.ui.canMove() ? 0 : 1; }
  // A new question or filter: the patches move from where they are now to where they belong.
  morph() {
    if (!this.pic || !this.ui.canMove()) { this.fade = 1; return; }
    this.from = this.shown || this.pic; this.fade = 0; this.gap = null;
  }
  // Nothing on the picture moves by itself (3D repaints its ground only when something does).
  get still() { return this.fade === 1 && (this.baseFade ?? 1) === 1 && [...this.notes.values()].every(n => n.x.resting && n.y.resting && n.dx.resting && n.dy.resting); }
  set(pic, marks) { this.pic = pic; if (marks) this.setMarks(marks); }
  setMarks(marks) {
    this.marks = marks;
    const keep = new Set(marks.map(m => m.key));
    for (const [k, n] of this.notes) if (!keep.has(k)) { this.notes.delete(k); n.el.dataset.gone = ''; n.el.style.opacity = 0; setTimeout(() => n.el.remove(), this.ui.canMove() ? 200 : 0); }
    for (const m of marks) {
      let n = this.notes.get(m.key);
      if (!n) {
        const el = document.createElement('p');
        el.className = 'hm-word'; el.innerHTML = '<b></b><small></small>';
        this.words.append(el);
        const s = v => this.ui.spring({ value: v, omega: 11, epsilon: .002 });
        n = { el, x: s(m.u), y: s(m.v), dx: s(m.move?.[0] || 0), dy: s(m.move?.[1] || 0) };
        this.notes.set(m.key, n);
      }
      n.m = m;
      n.el.dataset.side = m.tone;
      n.el.firstChild.textContent = m.text; n.el.lastChild.textContent = m.sub || ''; n.el.lastChild.hidden = !m.sub;
      for (const [s, v] of [[n.x, m.u], [n.y, m.v], [n.dx, m.move?.[0] || 0], [n.dy, m.move?.[1] || 0]]) if (this.ui.canMove()) s.set(v); else s.jump(v);
    }
    this.lay();
  }
  get resting() { return this.still && (!this.deep || this.deep.resting); }
  step(dt) {
    this.fade = Math.min(1, this.fade + dt / .52); this.baseFade = Math.min(1, (this.baseFade ?? 1) + dt / .4);
    if (this.fade === 1) this.from = null;
    if (this.baseFade === 1) this.lastBase = null;
    for (const n of this.notes.values()) for (const s of [n.x, n.y, n.dx, n.dy]) s.step(dt);
    this.deep?.step(dt);
    this.place();
  }
  // Word boxes: beside their patch, inside the map, never on top of each other or of the home labels.
  lay() {
    if (!this.w) return;
    for (const n of this.notes.values()) { n.bw = n.el.offsetWidth; n.bh = n.el.offsetHeight; }
    this.place();
  }
  place() {
    if (this.deep) return this.deep.place();
    const W = this.w, pad = 8, boxes = (this.fixed || []).map(f => ({ ...f, k: 4 }));
    for (const n of this.notes.values()) { const t = this.tip(n); if (t) boxes.push({ x: t.X - 16, y: t.Y - 16, w: 32, h: 32, k: 3 }); }
    for (const n of this.notes.values()) {
      if (!n.bw) continue;
      const x = n.x.value * W, y = n.y.value * W, r = Math.max(22, (n.m.r || 0) * W * .92);
      // Eight directions, three distances. Bright ground under the box, other boxes, arrow heads and home labels all cost.
      const tries = n.m.on ? [[x - n.bw / 2, y - n.bh / 2, -1e6]] : []; // these words sit on their patch
      for (const far of [0, 26, 64]) for (const [a, b] of [[0, -1], [0, 1], [1, 0], [-1, 0], [.72, -.72], [-.72, -.72], [.72, .72], [-.72, .72]]) {
        const px = x + a * (r + far), py = y + b * (r + far);
        tries.push([px - n.bw / 2 + Math.sign(a) * n.bw / 2, py - n.bh / 2 + Math.sign(b) * n.bh / 2, far * 9]);
      }
      let best = null;
      for (const [a, b, cost] of tries) {
        const l = clip(a, pad, W - n.bw - pad), t = clip(b, pad, W - n.bh - pad);
        const cx = l + n.bw / 2, cy = t + n.bh / 2, own = Math.hypot(cx - x, cy - y);
        // Words nearer to another patch than to their own would be read as belonging there.
        const stray = [...this.notes.values()].some(o => o !== n && Math.hypot(cx - o.x.value * W, cy - o.y.value * W) < own * 1.1) ? 900 : 0;
        let light = 0;
        if (this.pic) for (let i = 0; i <= 6; i++) for (let j = 0; j <= 2; j++) { const at = clip(Math.floor((t + n.bh * j / 2) / W * GRID), 0, GRID - 1) * GRID + clip(Math.floor((l + n.bw * i / 6) / W * GRID), 0, GRID - 1); light += Math.max(this.pic.mode === 'duo' ? this.pic.a[at] : 0, this.pic.b[at]); }
        const same = n.box && Math.hypot(l - n.box.x, t - n.box.y) < 14 ? -500 : 0; // stay put unless another place is clearly better
        const hit = stray + same + cost + light / 21 * n.bw * n.bh * .5 + boxes.reduce((s, o) => s + (o.k || 1) * Math.max(0, Math.min(l + n.bw, o.x + o.w) - Math.max(l, o.x) + 4) * Math.max(0, Math.min(t + n.bh, o.y + o.h) - Math.max(t, o.y) + 4), 0) + (Math.abs(a - l) + Math.abs(b - t)) * 8;
        if (!best || hit < best.hit - 1) best = { x: l, y: t, w: n.bw, h: n.bh, hit };
      }
      boxes.push(best);
      n.box = best;
      const ex = clip(x, best.x, best.x + n.bw), ey = clip(y, best.y, best.y + n.bh);
      n.lead = Math.hypot(ex - x, ey - y) > r + 12 ? [ex, ey] : null;
      n.el.style.transform = 'translate(' + best.x.toFixed(1) + 'px,' + best.y.toFixed(1) + 'px)';
    }
  }
  tip(n) {
    const dx = n.dx.value, dy = n.dy.value, v = Math.hypot(dx, dy), W = this.w;
    if (v * 1000 < 20) return null;
    const len = W * clip(.05 + v * .42, .08, .17), a = Math.atan2(dy, dx), x = n.x.value * W, y = n.y.value * W;
    return { a, x, y, X: x + Math.cos(a) * len, Y: y + Math.sin(a) * len };
  }
  draw() {
    if (!this.base || !this.w) return;
    const e = 1 - (1 - this.fade) ** 3;
    let pic = this.pic;
    if (pic && this.from && this.fade < 1) {
      this.gap ??= ['a', 'b'].map(k => { const p = centre(this.from[k]), q = centre(this.pic[k]), some = total(this.from[k]) && total(this.pic[k]); return some ? [(q[0] - p[0]) * GRID, (q[1] - p[1]) * GRID] : [0, 0]; });
      pic = { mode: this.pic.mode, a: between(this.from.a, this.pic.a, e, this.gap[0]), b: between(this.from.b, this.pic.b, e, this.gap[1]) };
    }
    this.shown = pic;
    if (this.deep) this.deep.draw(pic, e); else this.flat(pic, e);
  }
  flat(pic, e) { this.c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0); this.paint(this.c, this.w, pic, e); }
  // Map, colours and lines on any canvas, W units wide. 3D lays the same picture on the ground, with less heat and fainter routes under what stands on it.
  paint(c, W, pic, e, heat = 1, ways = 1) {
    c.imageSmoothingQuality = 'high'; c.globalAlpha = 1;
    if (this.lastBase) c.drawImage(this.lastBase, 0, 0, W, W);
    c.globalAlpha = this.baseFade ?? 1; c.drawImage(this.base, 0, 0, W, W); c.globalAlpha = 1;
    if (!pic) return;
    c.globalAlpha = heat; c.drawImage(this.painter.paint(pic, this.from?.mode, e), 0, 0, W, W); c.globalAlpha = 1;
    this.lines(c, W, ways);
  }
  lines(c, W, ways = 1) {
    c.lineCap = c.lineJoin = 'round';
    if (!this.moving) for (const m of this.marks || []) if (m.outline) {
      c.save(); c.scale(W, W); c.globalAlpha = .9 * this.fade; c.lineWidth = 1.8 / W; c.strokeStyle = m.tone === 'mine' ? '#cfe7ff' : m.tone === 'them' ? '#ffd9b8' : '#fff'; c.setLineDash([5 / W, 5 / W]); c.stroke(m.outline); c.restore();
    }
    for (const [way, dash, wide, ink] of [[this.overlay.crowd, [2, 7], 3, '#bdbdbd'], [this.overlay.path, [], 3.5, '#fff']]) if (way?.length > 1) {
      const p = way.map(q => [q.u * W, q.v * W]), route = () => { c.beginPath(); c.moveTo(...p[0]); for (let i = 1; i < p.length - 1; i++) c.quadraticCurveTo(...p[i], (p[i][0] + p[i + 1][0]) / 2, (p[i][1] + p[i + 1][1]) / 2); c.lineTo(...p.at(-1)); };
      c.globalAlpha = this.fade * ways; route(); c.lineWidth = 7; c.strokeStyle = 'rgba(8,8,8,.7)'; c.stroke(); route(); c.setLineDash(dash); c.lineWidth = wide; c.strokeStyle = ink; c.stroke(); c.setLineDash([]);
      this.head(c, ...p.at(-1), Math.atan2(p.at(-1)[1] - p.at(-2)[1], p.at(-1)[0] - p.at(-2)[0]), 13, ink); c.globalAlpha = 1;
    }
    if (c === this.c) for (const n of this.notes.values()) if (n.lead) { // words in 3D have their own stems
      const x = n.x.value * W, y = n.y.value * W, r = (n.m.r || 0) * W * .8, d = Math.hypot(n.lead[0] - x, n.lead[1] - y), k = Math.min(1, r / d);
      for (const [w, s] of [[4, 'rgba(8,8,8,.7)'], [1.5, '#fff']]) { c.beginPath(); c.moveTo(...n.lead); c.lineTo(x + (n.lead[0] - x) * k, y + (n.lead[1] - y) * k); c.lineWidth = w; c.strokeStyle = s; c.stroke(); }
    }
    for (const n of this.notes.values()) {
      const t = this.tip(n);
      if (!t) continue;
      const { a, x, y, X, Y } = t, ink = n.m.tone === 'mine' ? '#cfe7ff' : n.m.tone === 'them' ? '#ffd9b8' : '#fff';
      for (const [w, s] of [[10, 'rgba(8,8,8,.85)'], [5, ink]]) { c.beginPath(); c.moveTo(x, y); c.lineTo(X - Math.cos(a) * 9, Y - Math.sin(a) * 9); c.lineWidth = w; c.strokeStyle = s; c.stroke(); }
      this.head(c, X, Y, a, 18, ink);
    }
    for (const f of this.overlay.homes || []) {
      c.save(); c.translate(f.u * W, f.v * W); c.rotate(f.ang); c.beginPath(); c.moveTo(11, 0); c.lineTo(-8, -8); c.lineTo(-4, 0); c.lineTo(-8, 8); c.closePath();
      c.lineWidth = 4; c.strokeStyle = 'rgba(8,8,8,.85)'; c.stroke(); c.fillStyle = f.color; c.fill(); c.restore();
    }
  }
  head(c, x, y, a, s, color) {
    c.save(); c.translate(x, y); c.rotate(a); c.beginPath(); c.moveTo(s * .5, 0); c.lineTo(-s * .55, -s * .58); c.lineTo(-s * .25, 0); c.lineTo(-s * .55, s * .58); c.closePath();
    c.lineWidth = 3; c.strokeStyle = 'rgba(8,8,8,.75)'; c.stroke(); c.fillStyle = color; c.fill(); c.restore();
  }
}
// Outline of a patch as a smooth closed path in 0–1 map units.
export function outline(mask, n = GRID) {
  const f = blur(Float32Array.from(mask), 1.4), next = new Map(), at = (x, y) => x < 0 || y < 0 || x >= n || y >= n ? 0 : f[y * n + x], cut = .5;
  const P = (x, y, down) => { const p = at(x, y), q = down ? at(x, y + 1) : at(x + 1, y), t = (cut - p) / ((q - p) || 1); return { k: ((y + 1) * (n + 2) + x + 1) * 2 + (down ? 1 : 0), x: (x + .5 + (down ? 0 : t)) / n, y: (y + .5 + (down ? t : 0)) / n }; };
  for (let y = -1; y < n; y++) for (let x = -1; x < n; x++) {
    const code = (at(x, y) >= cut ? 8 : 0) | (at(x + 1, y) >= cut ? 4 : 0) | (at(x + 1, y + 1) >= cut ? 2 : 0) | (at(x, y + 1) >= cut ? 1 : 0);
    if (!code || code === 15) continue;
    const T = () => P(x, y, false), B = () => P(x, y + 1, false), L = () => P(x, y, true), R = () => P(x + 1, y, true), join = (a, b) => next.set(a.k, { a, b });
    ({ 1: () => join(L(), B()), 2: () => join(B(), R()), 3: () => join(L(), R()), 4: () => join(R(), T()), 5: () => { join(L(), T()); join(R(), B()); }, 6: () => join(B(), T()), 7: () => join(L(), T()), 8: () => join(T(), L()), 9: () => join(T(), B()), 10: () => { join(T(), R()); join(B(), L()); }, 11: () => join(T(), R()), 12: () => join(R(), L()), 13: () => join(R(), B()), 14: () => join(B(), L()) })[code]();
  }
  const path = new Path2D(), half = (a, b) => [(a.x + b.x) / 2, (a.y + b.y) / 2];
  while (next.size) {
    let k = next.keys().next().value;
    const line = [];
    while (next.has(k)) { const s = next.get(k); next.delete(k); line.push(s.b); k = s.b.k; }
    if (line.length < 8) continue;
    path.moveTo(...half(line.at(-1), line[0]));
    line.forEach((p, i) => path.quadraticCurveTo(p.x, p.y, ...half(p, line[(i + 1) % line.length])));
    path.closePath();
  }
  return path;
}

// The original snapshot stays available while the first weekly update is being built.
export const HEAT_BASE = 'https://suzumiyaharuhi719.github.io/kobe-viewer/heat/';

// ---- Page -------------------------------------------------------------------------
const PICKS = { band: BANDS, window: WINDOWS, alt: ALTS };
const PRO_KEYS = ['profile', 'ace', 'ms', 'sim', 'mode', 'cls', 'cause', 'fine', 'detail'];
export function readUrl(search, levels) {
  const p = new URLSearchParams(search), pickOf = (v, ok, or) => (ok.includes(v) ? v : or), num = (k, ok, or) => { const v = p.get(k); return v !== null && ok.includes(Number(v)) ? Number(v) : or; };
  const ids = levels.map(l => l.id), map = pickOf(p.get('map') || p.get('level'), ids, ids[0]), layer = num('layer', [1, 2, 3, 4, 5, 6, 7, 8, 9], 1), kind = layer - 1;
  const era = p.get('era'), scope = era === 'all' ? 4 : num('window', [0, 1, 2, 3, 4], num('scope', [0, 1, 2, 3, 4], 3)), window = scope === 3 && era === '2.61' ? '3:2.61' : scope + ':2.63';
  // Old links carry a time slot (timeBin); new ones carry seconds (t), or t=all for the whole match.
  const bin = p.get('timeBin') ?? p.get('time'), old = { '-3': 'all', '-2': 90, '-1': 180 }[bin] ?? (bin !== null && CUTS[Number(bin) + (Number(bin) > 7 ? 1 : 0)] !== undefined && bin >= 0 ? Math.max(5, CUTS[Number(bin) + (Number(bin) > 7 ? 1 : 0)] - EARLY + 15) : null);
  const own = p.get('t'), t = own === 'all' ? 'all' : own !== null && own !== '' && Number.isFinite(Number(own)) ? clip(Number(own), 0, 570) : old ?? (KINDS[kind].whole ? 'all' : 90);
  const side = num('side', [0, 1, 2], num('team', [0, 1, 2], 0)), home = num('home', [1, 2], 1);
  return { map, kind, home, look: side === 0 ? 0 : side === home ? 1 : 2, band: pickOf(p.get('br'), BANDS.map(b => b[0]), 'top'), window, alt: num('alt', [-1, 0, 1, 2, 3], -1),
    deep: p.get('view') === '3d', form: pickOf(p.get('form'), ['drape', 'columns', 'layers', 'routes'], ''),
    scene: Math.max(0, Math.floor(Number(p.get('layout') ?? p.get('scene')) || 0)), t: t === 'all' ? 90 : t, whole: t === 'all', pro: p.get('pro') === '1' || (layer === 9 && PRO_KEYS.slice(0, 4).some(k => p.has(k))) };
}
export function writeUrl(st, levels) {
  const p = new URLSearchParams(), kind = KINDS[st.kind], put = (k, v, or) => { if (v !== or) p.set(k, String(v)); }, [scope, era] = st.window.split(':');
  put('map', st.map, levels[0].id); put('layer', st.kind + 1, 1); put('br', st.band, 'top'); put('window', Number(scope), 3); put('era', era, '2.63'); put('layout', st.scene, 0); put('alt', st.alt, -1);
  put('home', st.home, 1); put('side', st.look === 0 ? 0 : st.look === 1 ? st.home : 3 - st.home, 0);
  put('t', st.whole ? 'all' : Math.round(st.t), kind.whole ? 'all' : 90);
  if (st.deep) { p.set('view', '3d'); put('form', st.form || '', ''); }
  const s = p.toString();
  return s ? '?' + s : '';
}

function start() {
  const $ = id => document.getElementById(id), ui = globalThis.KobeSiteChrome.ui, chrome = globalThis.KobeSiteChrome, el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
  const esc = s => String(s).replace(/[&<>"]/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[m]));
  let man, st, item, src, pics, story, series, bitmap, token = 0, raf = 0, last = 0, playing = false, spot = -1, said = 0, thumbs = 0, booted = null, dataBase = './';
  const map = new HeatMap($('hmStage'), ui);
  const still = () => !!KINDS[st.kind].still, START = 120; // a question answered by two pictures instead of a film
  const span = () => (st.whole ? story.all : still() ? [0, slotAt(src.times, START - 1)] : [slotAt(src.times, st.t), slotAt(src.times, st.t)]);
  const end = () => src.times.at(-1).to;
  const kind = () => KINDS[st.kind].id;

  // ---- 3D: the same picture on the replay viewer's terrain. Nothing of it is loaded before somebody asks.
  let deep = null, opening = null;
  const cannot = text => { $('hmCant').hidden = !text; $('hmCant').textContent = text || ''; };
  const flatOnly = '这个浏览器打不开 3D，换新版 Chrome、Edge 或 Safari 试试。';
  const view = () => { for (const b of $('hmView').children) b.setAttribute('aria-pressed', String((b.dataset.view === '3d') === !!st.deep)); };
  const context = {
    stage: $('hmStage'), map, ui, cache: chrome.cache, wake: () => wake(), tools: { blur, LUT, TOP },
    state: () => ({ st, kind: kind(), span: span(), film: !st.whole && !still(), whole: st.whole, pics, src, story }),
    onForm: form => { st.form = form; deep.refresh(); how(); url(); },
    onAlt: alt => { if (alt === st.alt) return; st.alt = alt; reselect().catch(fail); },
    onTime: by => { if (still()) return; pause(); const jump = st.whole; st.whole = false; st.t = clip(st.t + by, 0, end()); if (jump) map.morph(); moment(); wake(); clearTimeout(context.later); context.later = setTimeout(() => url(), 300); },
    onLost: () => { deep = null; st.deep = false; view(); cannot('3D 断开了，再按一次 3D 就好。'); url(); },
  };
  async function dive(on, push = true) {
    st.deep = on; view(); cannot(''); if (push) url(true);
    if (!on) { if (deep?.on) deep.leave(); return; }
    if (!src?.matches || deep?.on && !deep.leaving) return;
    try {
      if (!await navigator.gpu?.requestAdapter()) throw Object.assign(Error('no WebGPU'), { flat: true });
      if (deep && deep.land.id !== st.map) deep.commit(await deep.prepare(st.map));
      if (!deep) {
        status('正在打开 3D…');
        opening ??= import('./tactical-3d.js?v=1').then(m => m.Deep.open(context, st.map)).finally(() => { opening = null; });
        const got = await opening; deep ??= got;
        if (deep.land.id !== st.map) deep.commit(await deep.prepare(st.map));
      }
      status(''); if (st.deep && $('legacy').hidden) deep.enter();
    } catch (e) { console.info('3D: ' + e.message); status(''); st.deep = false; view(); url(); cannot(e.flat ? flatOnly : '3D 没有下载成功，再按一次 3D 试试。'); }
  }

  // ---- one loop for everything that moves; it stops as soon as nothing does
  function wake() { if (!raf) { last = 0; raf = requestAnimationFrame(tick); } }
  function tick(now) {
    raf = 0;
    const dt = last ? Math.min(.05, (now - last) / 1000) : 1 / 60;
    last = now;
    if (playing) {
      st.t = Math.min(end(), st.t + dt * end() / 36);
      moment();
      if (st.t >= end()) pause();
    }
    map.step(dt); map.draw();
    if (playing || !map.resting) raf = requestAnimationFrame(tick);
  }
  // Two lines long, so it hands over in place; the shared text swap would lay the old line out in one row.
  function caption(text) {
    const e = $('hmSay');
    if (e.textContent === text) return;
    e.textContent = text;
    if (ui.canMove()) e.animate([{ opacity: .15, transform: 'translateY(4px)' }, { opacity: 1, transform: 'none' }], { duration: 220, easing: 'cubic-bezier(.16,1,.3,1)' });
  }
  function words(i) {
    const memo = (story.memo ??= new Map()), key = kind() + '/' + i;
    if (!memo.has(key)) memo.set(key, story.marks(kind(), [i, i]));
    return memo.get(key).map(m => ({ ...m }));
  }
  // Gets the coming moments ready while the page is idle, one at a time, so the film does not wait for them.
  let warming = 0;
  function warm() {
    const run = ++warming, mine = story, idle = globalThis.requestIdleCallback || (f => setTimeout(f, 40)), n = src.times.length;
    let i = 0;
    const next = () => {
      if (run !== warming || mine !== story || i >= n) return;
      const from = playing ? Math.max(i, slotAt(src.times, st.t) + 1) : i;
      if (from >= n) return;
      pics.still(kind(), [from, from]); for (const s of pics.sides()) pics.step(from, s); words(from); i = from + 1;
      idle(next, { timeout: 400 });
    };
    if (!still()) idle(next, { timeout: 400 });
  }
  function marksNow() {
    // While the film runs, words describe the slot and are looked up; at rest they describe the exact picture.
    const list = playing ? words(slotAt(src.times, st.t)) : story.marks(kind(), span(), st.whole || still() ? undefined : map.pic);
    for (const m of list) { m.tone = m.side === 0 ? 'none' : m.side === st.home ? 'mine' : 'them'; if (!playing && m.mask && !m.mask.loose) m.outline = outline(m.mask); }
    return list;
  }
  // Something about the moment changed (playing, dragging). The picture follows every frame, words only per slot.
  function moment() {
    const i = slotAt(src.times, st.t);
    map.set(st.whole || still() ? pics.still(kind(), span()) : pics.at(kind(), st.t));
    if (i !== spot || !playing) { spot = i; map.setMarks(marksNow()); }
    if (!playing || Math.abs(st.t - said) >= 40 || st.t >= end()) { said = st.t; caption(st.whole ? story.sum(series) : still() ? '开局前 2 分钟' : story.caption(kind(), st.t, series)); }
    $('hmHead').style.transform = 'translateX(' + ($('hmBand').clientWidth * (st.whole ? 0 : st.t / end())).toFixed(1) + 'px)';
    $('hmTime').dataset.whole = st.whole || still(); $('hmPlay').disabled = $('hmSlide').disabled = still(); $('hmStay').hidden = src.unit === 'people' || !(st.whole && ['where', 'height', 'win', 'ace'].includes(kind()));
    if (document.activeElement !== $('hmSlide') || playing) $('hmSlide').value = st.t;
    $('hmSlide').setAttribute('aria-valuetext', st.whole ? '整局' : '开局 ' + say(st.t));
    $('hmClock').textContent = st.whole ? '整局' : still() ? '前 2 分钟' : say(st.t);
    deep?.moment();
    $('hmWhole').setAttribute('aria-pressed', String(st.whole)); $('hmWhole').textContent = still() ? (st.whole ? '看前 2 分钟' : '看整局') : st.whole ? '正看整局' : '看整局';
  }
  function play() {
    if (still()) return;
    if (!ui.canMove()) { // reduced motion: one step per press instead of a film
      const i = slotAt(src.times, st.t); st.whole = false; st.t = src.times[(i + 1) % src.times.length].from + 10; moment(); map.fade = 1; wake(); url(); return;
    }
    if (st.whole || st.t >= end() - 1) st.t = 0;
    map.morph(); st.whole = false; playing = true; map.moving = true; said = -99; $('hmPlay').dataset.on = ''; $('hmPlay').setAttribute('aria-label', '暂停'); wake();
  }
  function pause() {
    if (!playing) return;
    playing = false; map.moving = false; delete $('hmPlay').dataset.on; $('hmPlay').setAttribute('aria-label', '播放整局');
    moment(); wake(); url();
  }
  function url(push) { const q = location.pathname + writeUrl(st, man.levels); if (q !== location.pathname + location.search) history[push ? 'pushState' : 'replaceState'](null, '', q); }

  // ---- everything that depends on the question or the filters
  function refresh({ morph = true, data = false } = {}) {
    if (!src) return;
    src.pick({ band: st.band, window: st.window, scene: st.scene });
    if (data) pics = null;
    pics ??= new Pictures(src, st); pics.st = st; story = new Story(src, st, pics);
    if (morph) map.morph();
    const k = KINDS[st.kind], ok = src.matches >= 30, title = ok ? story.tell(k.id) : { title: '这个范围只有 ' + src.matches + ' 局，太少了', body: '到「更多」里把时间放宽，再来看。' };
    $('hmTitle').textContent = k.name;
    ui.pageHead(document.querySelector('.hm-top'), { label: '这张图统计了', text: src.matches.toLocaleString('en-US'), note: '局', art: ui.planeAt() });
    document.title = item.label + '：' + k.name + ' · KOBE Air RB';
    $('hmTell').textContent = $('hmLead').textContent = title.title; $('hmWhy').textContent = title.body; $('hmNote').textContent = k.id === 'sidegap' && src.unit === 'people' ? '蓝：你家不容易死。橙：敌人不容易死。' : k.note;
    const asof = src.unit === 'people' ? src.P.asof : man.asof;
    if (asof) $('hmNote').textContent += ' 热力图更新至 ' + chrome.formatTime(asof, { dateOnly: true, withZone: false }) + '。';
    for (const b of $('hmRail').children) { const on = Number(b.dataset.kind) === st.kind; b.setAttribute('aria-pressed', String(on)); if (on && b.parentElement.scrollWidth > b.parentElement.clientWidth) b.parentElement.scrollTo({ left: b.offsetLeft - (b.parentElement.clientWidth - b.offsetWidth) / 2, behavior: ui.canMove() ? 'smooth' : 'auto' }); }
    for (const b of $('hmLook').children) b.setAttribute('aria-pressed', String(Number(b.dataset.look) === st.look));
    const homes = [1, 2].map(t => ({ t, at: spawnOf(src.layout, t, src.bounds) })).filter(h => h.at), mine = homes.find(h => h.t === st.home);
    $('hmHome').innerHTML = mine ? '你家在<b>' + place(...mine.at) + '</b>' : ''; $('hmSwap').hidden = homes.length < 2;
    $('hmSwap').textContent = '换边';
    map.overlay = { homes: homes.map(h => { const o = homes.find(x => x !== h) || h; return { u: h.at[0], v: h.at[1], ang: Math.atan2(o.at[1] - h.at[1], o.at[0] - h.at[0]), color: h.t === st.home ? '#6db8ff' : '#ff9a55' }; }), path: k.id === 'ace' ? story.best(story.focus()) : null, crowd: k.id === 'ace' ? story.way(story.focus()) : null };
    map.words.querySelectorAll('.hm-base').forEach(e => e.remove());
    map.fixed = homes.map(h => {
      const e = el('p', 'hm-base', h.t === st.home ? '你家出生' : '敌人出生'); e.dataset.side = h.t === st.home ? 'mine' : 'them'; map.words.append(e);
      const w = e.offsetWidth, H = e.offsetHeight, W = map.w, x = clip(h.at[0] * W - w / 2, 6, W - w - 6), y = h.at[1] * W + (h.at[1] > .82 ? -14 - H : h.at[1] < .12 ? 14 : -14 - H);
      e.style.transform = 'translate(' + x + 'px,' + clip(y, 6, W - H - 6) + 'px)'; e.at = h.at; e.flat = [x, clip(y, 6, W - H - 6)]; e.size = [w, H];
      return { x: Math.min(x, h.at[0] * W - 12), y: Math.min(clip(y, 6, W - H - 6), h.at[1] * W - 12), w: Math.max(w, 24), h: H + 26 };
    });
    map.fixed.push({ x: map.w - 108, y: 0, w: 108, h: 60 });
    if (map.w < 700 && getComputedStyle($('hmWhole').parentElement).position === 'absolute') map.fixed.push({ x: map.w - 92, y: map.w - 60, w: 92, h: 60 });
    for (const p of [...map.overlay.path || [], ...map.overlay.crowd || []]) map.fixed.push({ x: p.u * map.w - 14, y: p.v * map.w - 14, w: 28, h: 28 });
    if (ok) { series = src.series(st.look === 0 ? 0 : story.focus()); band(); spot = -1; moment(); $('hmTime').hidden = false; }
    else { map.setMarks([]); map.pic = null; if (deep?.on) deep.leave(true); map.draw(); $('hmTime').hidden = true; }
    deep?.refresh();
    more(); how(); wake(); miniatures(); if (ok) warm();
  }

  // ---- timeline: what everyone is doing, second by second
  function band() {
    const host = $('hmBand'), W = host.clientWidth, H = host.clientHeight, T = end(), n = src.times.length;
    if (!W) return;
    const x = i => (i < 0 ? 0 : i >= n ? W : (src.times[i].from + src.times[i].to) / 2 / T * W), acc = new Float32Array(n);
    let svg = '', named = new Set();
    const labels = [];
    for (const s of [...series].reverse()) {
      const lo = Float32Array.from(acc);
      s.values.forEach((v, i) => { acc[i] += v; });
      const y = v => H - v * H, idx = [-1, ...Array.from({ length: n }, (_, i) => i), n], at = (a, i) => y(Math.min(1, a[clip(i, 0, n - 1)]));
      const run = (a, list) => list.map((i, k) => { if (!k) return x(i).toFixed(1) + ' ' + at(a, i).toFixed(1); const p = list[k - 1], m = ((x(p) + x(i)) / 2).toFixed(1); return 'C' + m + ' ' + at(a, p).toFixed(1) + ' ' + m + ' ' + at(a, i).toFixed(1) + ' ' + x(i).toFixed(1) + ' ' + at(a, i).toFixed(1); }).join('');
      svg += '<path fill="' + s.color + '" d="M' + run(acc, idx) + 'L' + run(lo, [...idx].reverse()) + 'Z"/>';
      // The name goes where its band is thickest and wide enough for it.
      const wide = s.name.length * 13 + 8;
      let best = null;
      for (let i = 0; i < n; i++) {
        const c = clip(x(i), wide / 2 + 4, W - wide / 2 - 4), near = src.times.map((_, j) => j).filter(j => Math.abs(x(j) - c) <= wide / 2 + (x(1) - x(0)) / 2);
        const top = Math.max(...near.map(j => at(acc, j))), low = Math.min(...near.map(j => at(lo, j)));
        if (low - top >= 17 && (!best || low - top > best.h)) best = { x: c, y: (low + top) / 2, h: low - top };
      }
      if (best) { labels.push('<text x="' + best.x.toFixed(1) + '" y="' + (best.y + 4.5).toFixed(1) + '">' + esc(s.name) + '</text>'); named.add(s.id); }
    }
    $('hmSvg').setAttribute('viewBox', '0 0 ' + W + ' ' + H); $('hmSvg').innerHTML = svg + labels.join('');
    $('hmMarks').replaceChildren(...[1, 2, 3, 4, 5, 6, 7, 8, 9].filter(m => m * 60 < T - 20 && (W > 560 || m % 2)).map(m => { const e = el('i', '', m + ' 分'); e.style.left = m * 60 / T * 100 + '%'; return e; }));
    const rest = series.filter(s => !named.has(s.id) && Math.max(...s.values) >= .05);
    $('hmKey').replaceChildren(el('em', '', '越厚人越多'), ...rest.map(s => { const e = el('span', '', s.name); e.style.setProperty('--c', s.color); return e; })); 
  }

  // ---- 更多, 怎么算的
  const heights = () => { const a = src.P?.altitudes; return Array.isArray(a) && a.length === 3 && a.every(Number.isFinite) ? [ALTS[0], [3, a[2] + ' 米以上'], [2, a[1] + ' 到 ' + a[2] + ' 米'], [1, a[0] + ' 到 ' + a[1] + ' 米'], [0, a[0] + ' 米以下']] : ALTS; };
  function more() {
    for (const [key, list] of Object.entries(PICKS)) {
      const s = $('hm_' + key), items = key === 'alt' ? heights() : list;
      s.replaceChildren(...items.map(([v, a, b]) => new Option(b ? a + '（' + b + '）' : a, v)));
      s.value = String(st[key]);
    }
    const L = src.layouts, name = m => (/spaceport/i.test(m) ? '航天港' : /_ec_/i.test(m) ? '大型战场' : /_alt_/i.test(m) ? '替代布局' : '标准布局');
    $('hm_scene').replaceChildren(...L.map((l, i) => new Option(name(l.mission), i))); $('hm_scene').value = String(src.scene); $('hmSceneRow').hidden = L.length < 2;
    $('hm_map').value = st.map;
    const b = BANDS.find(x => x[0] === st.band) || BANDS[0], w = WINDOWS.find(x => x[0] === st.window);
    $('hmBr').textContent = b[1] + '（' + b[2] + '）' + (w && st.window !== '3:2.63' ? ' · ' + w[1] : '') + (st.alt >= 0 ? ' · ' + heights().find(a => a[0] === st.alt)[1] : '');
    const n = [st.band !== 'top', st.window !== '3:2.63', st.alt >= 0, st.scene > 0].filter(Boolean).length;
    $('hmMore').textContent = n ? '更多 · ' + n : '更多';
    $('hmTool').hidden = kind() !== 'ace';
  }
  function how() {
    const rows = story.rows(kind()), p = src.unit === 'people';
    $('hmBasis').textContent = p
      ? '每局每个玩家算一份，机器人不算。被击落的占全部人，正在做什么只算活着的。时间从飞机出现在空中算起。'
      : '每 5 秒记一次位置。看整局时，亮的是待得最久的地方。时间比原来的图表早 30 秒。';
    if (st.deep) $('hmBasis').textContent += '3D 里高低放大了' + (deep?.on && deep.width < 1e5 ? '一点' : ' 2.5 倍') + '，好看清楚。' + (kind() === 'ace' && p ? '高手飞多高没有单独记，用的是同一处所有人的平均高度。' : '');
    $('hmRows').innerHTML = rows.map(([a, b, c]) => '<tr><th scope="row">' + esc(a) + '</th><td>' + esc(b) + '</td><td>' + esc(c || '') + '</td></tr>').join('');
  }

  // ---- small pictures on the nine buttons, drawn when the page has nothing better to do
  const small = new Painter(132);
  function miniatures() {
    const run = ++thumbs, idle = globalThis.requestIdleCallback || (f => setTimeout(f, 60)), first = st.kind, order = [first, ...KINDS.keys()].filter((k, i, a) => a.indexOf(k) === i);
    const next = () => {
      if (run !== thumbs || !order.length) return;
      if (playing) { setTimeout(() => idle(next), 700); return; }
      const k = order.shift(), cv = $('hmRail').children[k].querySelector('canvas'), c = cv.getContext('2d'), id = KINDS[k].id, late = slotAt(src.times, 90);
      const pic = pics.still(id, KINDS[k].whole ? story.all : [late, late]);
      c.imageSmoothingQuality = 'high'; if (map.base) c.drawImage(map.base, 0, 0, cv.width, cv.height); c.drawImage(small.paint(pic), 0, 0, cv.width, cv.height);
      idle(next);
    };
    if (src.matches >= 30) idle(next);
  }

  // ---- data
  const status = text => { $('hmLoad').hidden = !text; $('hmLoad').textContent = text || ''; };
  async function bytes(name, spec, base = '') {
    const kept = spec?.sha256 && await chrome.cache?.get(name, spec.sha256, 'tactical');
    if (kept) return kept;
    const got = await chrome.net.fetchBytes(base + name + (spec?.sha256 ? '?v=' + spec.sha256.slice(0, 12) : ''));
    if (spec?.sha256) chrome.cache?.put(name, spec.sha256, got, 'tactical').catch(() => {});
    return got;
  }
  const packOf = async (id, fine) => { const l = man.levels.find(x => x.id === id), spec = fine ? l.detail : l, name = (fine ? 'tmd-' : 'tm-') + id + '.bin.gz'; return unpack(new Response(await bytes(name, spec, fine ? dataBase : '')), spec); };
  let acesReq = null;
  const aces = () => (acesReq ??= (async () => {
    const [{ parseRoutesPack }, desc] = await Promise.all([import('./tactical-planner-core.js'), chrome.net.fetchJson('./tm-routes-phys.json')]);
    const raw = await bytes('tm-routes-phys.bin.gz', desc), plain = new Uint8Array(raw)[0] === 31 ? await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer() : raw;
    return parseRoutesPack(new Uint8Array(plain)).header.aces;
  })().catch(() => { acesReq = null; return null; }));
  // New data where it covers the selection, the old packs for everything else and whenever the new file fails.
  let peopleOf = null, stay = null;
  async function people(id) {
    const bases = globalThis.KOBE_HEAT_BASE == null ? ['./heat/', HEAT_BASE] : [globalThis.KOBE_HEAT_BASE];
    for (const base of bases) {
      try { const { loadPeople } = await import('./tactical-people.js?v=2'); return await loadPeople(id, { base }); }
      catch (e) { console.info('people data unavailable: ' + e.message); }
    }
    return null;
  }
  async function choose(me) {
    const o = PeopleSource.covers(peopleOf, st, stay.layouts);
    if (o) try {
      await peopleOf.ensure({ ...o, ...(st.alt >= 0 ? { alt: st.alt } : {}) });
      if (me !== token) return false;
      const p = src?.P === peopleOf && src.base === stay ? src : new PeopleSource(peopleOf, stay);
      p.use(o); src = p; return true;
    } catch (e) { console.info('people data unavailable: ' + e.message); }
    stay.aces ??= await aces(); // where the three well-known pilots flew: only the old data needs it
    if (me !== token) return false;
    src = stay;
    // The small old pack is a handful of squares. Screens with room get the sharp one by themselves.
    if (stay.coarse && item.detail && !navigator.connection?.saveData && innerWidth > 860) sharpen(me);
    return me === token;
  }
  async function sharpen(me) {
    try { const fine = new StaySource(await packOf(item.id, true), stay.aces); if (me === token && src === stay) { src = stay = fine; refresh({ data: true }); } } catch { /* the soft picture stays */ }
  }
  async function reselect() { const me = ++token; pause(); if (await choose(me)) refresh({ data: true }); url(); }
  async function load(id) {
    const me = ++token;
    pause(); status('正在载入' + man.levels.find(l => l.id === id).label + '…');
    const [pack, crowd, photo, land] = await Promise.all([packOf(id), people(id), fetch('tm-' + id + '.webp').then(r => { if (!r.ok) throw Error('底图没有下载成功'); return r.blob(); }).then(b => createImageBitmap(b)), deep?.on ? deep.prepare(id).catch(() => null) : null]);
    if (me !== token) { photo.close?.(); return; }
    bitmap?.close?.(); bitmap = photo; stay = new StaySource(pack, null); peopleOf = crowd; item = man.levels.find(l => l.id === id); st.map = id; st.scene = Math.min(st.scene, stay.layouts.length - 1);
    if (!await choose(me)) return;
    map.setBase(photo); status('');
    if (deep?.on) { if (land) deep.commit(land); else { deep.leave(true); st.deep = false; cannot('这张地图的 3D 没有下载成功。'); } }
    refresh({ data: true }); view(); if (st.deep && !deep?.on) dive(true, false);
    ui.remember?.(item.label + ' 战术地图', './tactical.html' + writeUrl({ ...st, kind: 0, t: 90, whole: false }, man.levels), '战术地图');
    $('hm').dataset.ready = id;
  }
  const fail = e => { status('没有载入成功：' + e.message + '。请刷新再试。'); console.error(e); };

  // ---- the previous charts, whole and unchanged
  async function pro(on, push = true) {
    $('hm').hidden = on; $('legacy').hidden = !on; $('hmBack').hidden = !on;
    if (on) {
      pause();
      if (push) { const p = new URLSearchParams(writeUrl(st, man.levels)); for (const k of ['t', 'home']) p.delete(k); p.set('pro', '1'); history.pushState(null, '', location.pathname + '?' + p); }
      if (!booted) booted = import('./tactical.js?v=ia-2'); else dispatchEvent(new PopStateEvent('popstate'));
      await booted; scrollTo({ top: 0 });
    } else { map.fit(); if (src) refresh({ morph: false }); }
  }
  function route() {
    const next = readUrl(location.search, man.levels), was = st?.map, dived = st?.deep;
    if (next.pro) { st = next; pro(true, false); return; }
    st = next; if (!$('legacy').hidden) pro(false);
    if (was !== st.map || !src) load(st.map).catch(fail); else reselect().then(() => { if (!!dived !== st.deep) dive(st.deep, false); }).catch(fail);
  }

  async function boot() {
    man = await fetch('./tactical-manifest.json', { cache: 'no-cache' }).then(r => { if (!r.ok) throw Error('地图清单读取失败'); return r.json(); });
    const matches = man.levels.reduce((s, l) => s + l.count, 0);
    chrome.setStatus({ state: 'sync', text: '云端同步 · ' + man.levels.length + ' 张地图 · ' + matches.toLocaleString('en-US') + ' 局', title: '地图快照 ' + chrome.formatTime(man.asof), footerEpoch: man.asof, footerPrefix: '战术地图快照 ' });
    chrome.readPagesMeta?.().then(({ meta }) => { if (/^https:\/\/raw\.githubusercontent\.com\/[\w.-]+\/[\w.-]+\/[\w.-]+\/$/.test(meta?.data_base)) dataBase = meta.data_base; }).catch(() => {});
    $('hm_map').replaceChildren(...man.levels.map(l => new Option(l.label, l.id)));
    KINDS.forEach((k, i) => {
      const b = el('button'); b.type = 'button'; b.dataset.kind = i; b.setAttribute('aria-pressed', 'false');
      const cv = el('canvas'); cv.width = cv.height = 132; cv.setAttribute('aria-hidden', 'true'); b.append(cv, el('span', '', k.name));
      b.onclick = () => { if (st.kind === i) return; const keep = !st.whole && !KINDS[st.kind].whole; pause(); st.kind = i; if (KINDS[i].whole) st.whole = true; else if (!keep) { st.whole = false; st.t = 90; } refresh(); url(true); };
      $('hmRail').append(b);
    });
    for (const b of $('hmView').children) b.onclick = () => dive(b.dataset.view === '3d');
    if (!navigator.gpu) { const b = $('hmView').lastElementChild; b.setAttribute('aria-disabled', 'true'); b.title = flatOnly; b.onclick = () => cannot($('hmCant').hidden ? flatOnly : ''); }
    for (const b of $('hmLook').children) b.onclick = () => { st.look = Number(b.dataset.look); refresh(); url(); };
    $('hmSwap').onclick = () => { st.home = 3 - st.home; refresh(); url(); };
    $('hm_map').onchange = e => { st.scene = 0; load(e.target.value).then(() => url(true)).catch(fail); };
    for (const key of ['band', 'window', 'alt', 'scene']) $('hm_' + key).onchange = e => { st[key] = key === 'alt' || key === 'scene' ? Number(e.target.value) : e.target.value; reselect().catch(fail); };
    $('hmMore').onclick = () => { const on = $('hmPanel').hidden; $('hmPanel').hidden = !on; $('hmMore').setAttribute('aria-expanded', String(on)); if (on) { ui.enter($('hmPanel'), { y: -8 }); $('hm_band').focus(); } };
    $('hmPanel').addEventListener('keydown', e => { if (e.key === 'Escape') { $('hmMore').click(); $('hmMore').focus(); } });
    $('hmPlay').onclick = () => (playing ? pause() : play());
    $('hmWhole').onclick = () => { pause(); map.morph(); st.whole = !st.whole; moment(); wake(); url(); };
    $('hmSlide').addEventListener('input', e => { const jump = st.whole; if (playing) pause(); st.whole = false; st.t = Number(e.target.value); if (jump) map.morph(); moment(); wake(); });
    $('hmSlide').addEventListener('change', () => url());
    for (const id of ['hmTool', 'hmOld']) $(id).onclick = () => pro(true);
    $('hmBack').onclick = () => { const q = new URLSearchParams(location.search); q.delete('pro'); for (const k of PRO_KEYS) q.delete(k); const s = q.toString(); history.pushState(null, '', location.pathname + (s ? '?' + s : '')); route(); };
    addEventListener('popstate', () => { const p = readUrl(location.search, man.levels); if (p.pro && !$('legacy').hidden) return; route(); });
    document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
    new ResizeObserver(() => { if (src && series && !$('hm').hidden) { band(); refresh({ morph: false }); } }).observe($('hmBand'));
    // Touch or point at the map: how busy is this spot, in the same words.
    const tip = $('hmTip'), hide = () => { tip.hidden = true; };
    $('hmStage').addEventListener('pointermove', e => {
      if (e.pointerType !== 'mouse' || playing || !map.pic) return hide();
      const r = $('hmStage').getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height, at = e.target.closest('.hm-deep, .hm-view') ? null : map.deep ? map.deep.pick(x, y) : [x, y], text = at && story.point(kind(), span(), ...at);
      if (!text) return hide();
      tip.hidden = false; tip.textContent = text; const w = tip.offsetWidth; tip.style.transform = 'translate(' + clip(e.clientX - r.left + 16, 4, r.width - w - 4) + 'px,' + clip(e.clientY - r.top + 16, 4, r.height - 36) + 'px)';
    });
    $('hmStage').addEventListener('pointerleave', hide);
    route();
  }
  boot().catch(fail);
}
if (typeof document !== 'undefined' && document.getElementById('hm')) start();
