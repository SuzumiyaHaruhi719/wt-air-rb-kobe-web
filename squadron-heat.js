// 联队战热力图：九张图说清大多数人在干什么。Same picture, words and controls as the air battle map (tactical-simple.js
// draws, finds the patches and names the places); the counts, the nine questions and the sentences here are the ground ones.
import { GRID, HeatMap, LUT, Painter, blur, centre, direction, heart, hotspots, outline, partOf, place, say } from './tactical-simple.js?v=ia-2';

// `n` is the number in the address. It stays the same on both maps, so switching maps keeps the question.
export const KINDS = [
  { id: 'opening', n: 1, name: '开局往哪走', note: '开局前 1 分半走过的路，越亮走的人越多。', whole: true },
  { id: 'where', n: 2, name: '大家在哪', note: '虚线圈里人最多，发白的地方两边混在一起。' },
  { id: 'shoot', n: 3, name: '在哪开火', note: '亮的是开火的位置，不是打中的位置。', whole: true },
  { id: 'die', n: 4, name: '死在哪', note: '越亮死得越多。', whole: true },
  { id: 'cap', n: 5, name: '在哪抢点', note: '越亮抢得越凶。', whole: true },
  { id: 'win', n: 7, name: '赢的人去哪', note: '亮的地方，赢的人比输的人更常去。', whole: true, versus: 'loss' },
  { id: 'loss', n: 8, name: '输的人去哪', note: '亮的地方，输的人比赢的人更常去。', whole: true, versus: 'win' },
  { id: 'clash', n: 9, name: '在哪撞上', note: '两边离得很近的地方。', whole: true },
];
export const AIR_KINDS = [
  { id: 'where', n: 2, name: '飞机在哪', note: '飞机和直升机都算。发白的地方两边混在一起。' },
  { id: 'enter', n: 6, name: '飞机从哪来', note: '每次起飞后头 30 秒的位置。', whole: true },
  { id: 'win', n: 7, name: '赢的飞机去哪', note: '亮的地方，赢的一方飞机更常去。', whole: true, versus: 'loss' },
  { id: 'loss', n: 8, name: '输的飞机去哪', note: '亮的地方，输的一方飞机更常去。', whole: true, versus: 'win' },
];
const LAYERS = ['opening', 'where', 'shoot', 'die', 'cap', 'win', 'loss', 'clash', 'enter'];
const kindsOf = plane => (plane === 'air' ? AIR_KINDS : KINDS);
export const OPENING = 90;
const clip = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v)), CELLS = GRID * GRID;
const total = a => { let s = 0; for (const v of a) s += v; return s; }, peak = a => { let s = 0; for (const v of a) if (v > s) s = v; return s; };
// One hue from clear to bright, like the others: what losers do is red.
LUT.loss = (() => { const t = new Float32Array(768), ramp = [[96, 20, 30], [220, 62, 70], [255, 206, 200]]; for (let i = 0; i < 256; i++) { const x = i / 255, k = x < .6 ? x / .6 : (x - .6) / .4, [p, q] = x < .6 ? ramp : ramp.slice(1); for (let c = 0; c < 3; c++) t[i * 3 + c] = p[c] + (q[c] - p[c]) * k; } return t; })();

// ── The counts of one map ───────────────────────────────────────────────────────────────────────
export class Crowd {
  constructor(file) {
    if (file.size !== GRID) throw Error('热力图格式比网页新，刷新页面再试');
    this.n = file.n; this.step = file.step; this.layers = {};
    this.air = 'enter' in file.layers;
    let last = 0;
    for (const id of LAYERS) {
      const rows = file.layers[id] || [], bySide = [null, [], []];
      for (const [t, team, cell, n] of rows) if (bySide[team] && cell >= 0 && cell < CELLS && t >= 0) { const slot = Math.floor(t / file.step); (bySide[team][slot] ||= []).push(cell, n); if (slot > last) last = slot; }
      this.layers[id] = bySide;
    }
    // The clock ends when all but the last hundredth of the match time is over: a few very long battles would stretch it.
    const alive = this.curve('where', 0, last + 1), sum = total(alive);
    let acc = 0, end = 0;
    while (end < last && (acc += alive[end]) < sum * .99) end++;
    this.slots = Math.min(last + 1, Math.max(Math.ceil(300 / this.step), end + 1));
    this.end = this.slots * this.step;
    this.memo = new Map();
  }
  /** People per time step. side 0: both. */
  curve(kind, side = 0, slots = this.slots) {
    return Array.from({ length: slots }, (_, i) => [1, 2].reduce((s, t) => { if (side && side !== t) return s; const a = this.layers[kind][t][i]; if (a) for (let k = 1; k < a.length; k += 2) s += a[k]; return s; }, 0));
  }
  sum(kind, [a, b], side) {
    const out = new Float32Array(CELLS);
    for (const t of side ? [side] : [1, 2]) for (let i = Math.max(0, a); i <= Math.min(b, this.slots - 1); i++) { const c = this.layers[kind][t][i]; if (c) for (let k = 0; k < c.length; k += 2) out[c[k]] += c[k + 1]; }
    return out;
  }
  /** Softened field of one side, as shares of that side. */
  field(kind, span, side) {
    const key = [kind, ...span, side].join('/');
    if (!this.memo.has(key)) { if (this.memo.size > 700) this.memo.clear(); const f = blur(this.sum(kind, span, side), 1.7), n = total(f) || 1; this.memo.set(key, f.map(v => v / n)); }
    return this.memo.get(key);
  }
  amount(kind, span, side = 0) { return total(this.sum(kind, span, side)); }
  get all() { return [0, this.slots - 1]; }
  get opening() { return [0, Math.ceil(OPENING / this.step) - 1]; }
  /** Where a side starts: its main group in the first seconds. Null when it starts in several places. */
  spawn(side) {
    if (this.air) { // aircraft arrive whenever they like: their start is where their flights begin
      const h = this.amount('enter', this.all, side) && hotspots(this.field('enter', this.all, side), 1, .1)[0];
      return h && h.share >= .3 ? [h.u, h.v] : null;
    }
    let i = 0;
    while (i < 5 && !this.amount('where', [i, i], side)) i++;
    const h = i < 5 && hotspots(this.field('where', [i, i], side), 1, .1)[0];
    return h && h.share >= .3 ? [h.u, h.v] : null;
  }
  /** Step of a side's crowd around a moment, in cells per second. */
  flow(side, i) {
    const a = Math.max(0, i - 1), b = Math.min(this.slots - 1, i + 1);
    if (a === b || !this.amount('where', [a, a], side) || !this.amount('where', [b, b], side)) return [0, 0];
    const p = centre(this.field('where', [a, a], side)), q = centre(this.field('where', [b, b], side)), dt = (b - a) * this.step;
    return [(q[0] - p[0]) * GRID / dt, (q[1] - p[1]) * GRID / dt];
  }
}

// ── Pictures and sentences ──────────────────────────────────────────────────────────────────────
/** st: { look: 0 both, 1 you, 2 the enemy; home: the side the reader is on }. */
export class Told {
  constructor(crowd, st) { this.c = crowd; this.st = st; this.pics = new Map(); this.memo = new Map(); }
  who(side) { return side === this.st.home ? '你家' : '敌人'; }
  /** 0 = both sides together. */
  get side() { return this.st.look === 0 ? 0 : this.st.look === 1 ? this.st.home : 3 - this.st.home; }
  picture(kind, span) {
    const key = kind + '/' + span;
    if (this.pics.has(key)) return this.pics.get(key);
    const { home, look } = this.st, other = kind === 'win' ? 'loss' : kind === 'loss' ? 'win' : '', none = new Float32Array(CELLS);
    let pic;
    if (other) {
      // Each side against itself, winners against losers; so a side that wins more often does not colour the map.
      const d = new Float32Array(CELLS), sides = this.side ? [this.side] : [1, 2];
      for (const s of sides) { const a = this.c.field(kind, span, s), b = this.c.field(other, span, s); for (let i = 0; i < CELLS; i++) d[i] += (a[i] - b[i]) / sides.length; }
      const up = d.map(v => Math.max(0, v)), top = peak(up) || 1, a = up.map(v => clip(v / top / .92));
      pic = { mode: kind, a, b: a.map(v => clip((v - .1) / .35)), val: up, gap: total(up) };
    } else {
      const f = s => this.c.field(kind, span, s), mine = look === 2 ? none : f(home), them = look === 1 ? none : f(3 - home), top = Math.max(peak(mine), peak(them)) || 1, tone = v => v.map(x => clip(x / top / .94));
      pic = { mode: 'duo', a: tone(mine), b: tone(them), mine, them };
    }
    if (this.pics.size > 400) this.pics.clear();
    this.pics.set(key, pic);
    return pic;
  }
  /** The picture at second t: about 45 s of match, sliding. */
  at(kind, t) {
    const x = clip(t / this.c.step - .5, 0, this.c.slots - 1), i = Math.floor(x), f = x - i, A = this.picture(kind, [i - 1, i + 1]);
    if (!f || i + 1 >= this.c.slots) return A;
    const B = this.picture(kind, [i, i + 2]), mix = (p, q) => { const out = new Float32Array(CELLS); for (let k = 0; k < CELLS; k++) out[k] = p[k] * (1 - f) + q[k] * f; return out; };
    const pic = { mode: A.mode, a: mix(A.a, B.a), b: mix(A.b, B.b), gap: A.gap };
    for (const k of ['mine', 'them', 'val']) Object.defineProperty(pic, k, { configurable: true, get() { const v = A[k] && mix(A[k], B[k]); Object.defineProperty(pic, k, { value: v }); return v; } });
    return pic;
  }
  both(kind, span) { const p = this.picture(kind, span); return p.val || p.mine.map((v, i) => v + p.them[i]); }
  main(kind, span = this.c.all) { return hotspots(this.both(kind, span), 1, .05)[0] || null; }
  spot(kind, side, span = this.c.all) { const h = this.c.amount(kind, span, side) ? heart(this.c.field(kind, span, side)) : null; return h && place(h.u, h.v); }
  /** Which side of the fighting a side's aircraft come in from: where most of their flights begin, seen from the middle of
   *  all flying. Not from the middle of the picture, which follows the far flights. Null when there is no clear side. */
  entry(side) {
    if (!this.c.amount('enter', this.c.all, side)) return null;
    const from = heart(this.c.field('enter', this.c.all, side)), [u, v] = centre(this.c.sum('where', this.c.all, 0)), way = direction(from.u - u, from.v - v);
    return Math.hypot(from.u - u, from.v - v) < .08 ? null : way + (way.length > 1 ? '角' : '边');
  }
  busiest(kind) { const c = this.c.curve(kind, this.side), sm = c.map((v, i) => v + (c[i - 1] || 0) + (c[i + 1] || 0)); return sm.reduce((b, v, i) => (v > sm[b] ? i : b), 0) * this.c.step; }
  /** The one sentence of a picture, and what else is worth knowing. */
  tell(kind) {
    const { home } = this.st, me = this.side || home, foe = 3 - me, two = !this.side, c = this.c, air = c.air;
    if (!c.amount(kind, c.all, this.side)) return { title: '这张图还没有' + (air ? '飞机的' : { cap: '抢点的', clash: '近距离遭遇的' }[kind] || '') + '记录', body: '' };
    if (kind === 'opening') {
      const from = c.spawn(me), late = [c.opening[1] - 1, c.opening[1]], to = heart(c.field('opening', late, me)), way = from && Math.hypot(to.u - from[0], to.v - from[1]) > .05 ? direction(to.u - from[0], to.v - from[1]) : '';
      const mine = place(to.u, to.v), other = two && this.spot('opening', foe, late);
      if (!from) return mine === other ? { title: '两边开局都往' + mine + '走', body: '' } : { title: this.who(me) + '开局多往' + mine + '走', body: other ? this.who(foe) + '多往' + other + '走。' : '' };
      return { title: this.who(me) + '从' + place(...from) + '出来，' + (way ? '先往' + way + '走' : '先在附近散开'), body: '1 分半时，' + (mine === other ? '两边都多在' + mine : this.who(me) + '多在' + mine + (other ? '，' + this.who(foe) + '多在' + other : '')) + '。' };
    }
    if (kind === 'where') { const h = heart(this.both(kind, c.all)); return { title: '大多数' + (air ? '飞机' : '人') + '都在' + place(h.u, h.v), body: !two || this.spot(kind, home) === this.spot(kind, 3 - home) ? '' : '你家多在' + this.spot(kind, home) + '，敌人多在' + this.spot(kind, 3 - home) + '。' }; }
    if (kind === 'win' || kind === 'loss') {
      const p = this.picture(kind, c.all), h = hotspots(p.val, 1, .05)[0], noun = air ? '飞机' : '人', who = (kind === 'win' ? '赢的' : '输的') + noun;
      if (!h || p.gap < .08) return { title: '赢的和输的，去的地方差不多', body: '' };
      const o = hotspots(this.picture(kind === 'win' ? 'loss' : 'win', c.all).val, 1, .05)[0], a = place(h.u, h.v), b = o && place(o.u, o.v);
      return { title: who + '更常在' + a, body: b && b !== a ? (kind === 'win' ? '输的' : '赢的') + noun + '更常在' + b + '。' : '' };
    }
    const h = this.main(kind), at = h && place(h.u, h.v), t = say(Math.max(15, this.busiest(kind)));
    if (!h) return { title: '到处都有，没有特别集中的地方', body: '' };
    if (kind === 'enter') {
      const from = [me, foe].slice(0, two ? 2 : 1).map(s => [this.who(s), this.entry(s)]).filter(x => x[1]);
      if (!from.length) return { title: '飞机从哪边来的都有', body: '' };
      return { title: from.length > 1 && from[0][1] === from[1][1] ? '两边的飞机都从' + from[0][1] + '来' : from.map(([who, spot], i) => who + (i ? '的' : '飞机') + '多从' + spot + '来').join('，'), body: '' };
    }
    if (kind === 'cap') { const cum = c.curve(kind, this.side), sum = total(cum); let acc = 0, i = 0; while (i < cum.length - 1 && (acc += cum[i]) < sum * .05) i++; return { title: at + '的点抢得最凶', body: say(Math.max(15, i * c.step)) + '左右开始有人抢点。' }; }
    return { shoot: { title: at + '开火最多', body: t + '左右打得最密。' }, die: { title: at + '最危险', body: t + '左右死得最多。' }, clash: { title: at + '最容易撞上敌人', body: t + '左右最多。' } }[kind];
  }
  caption(kind, t) {
    const i = Math.min(this.c.slots - 1, Math.floor(t / this.c.step)), span = [i - 1, i + 1], head = '开局 ' + say(t) + '：', two = !this.side, me = this.side || this.st.home, on = s => this.c.amount(kind, span, s) > 0, air = this.c.air;
    if (!on(this.side)) return head + (air ? '没有飞机' : { opening: '都已经散开了', where: '没有人了', shoot: '没有人开火', die: '没有人死', cap: '没有人抢点', win: '没有记录', loss: '没有记录', clash: '还没有撞上' }[kind]);
    const at = s => this.spot(kind, s, span), a = on(me) && at(me), b = two && on(3 - me) && at(3 - me), verb = air ? (kind === 'enter' ? '飞机刚到' : '飞机多在') : { opening: '多在', where: '多在', shoot: '多在', die: '多死在', cap: '多在', clash: '多在' }[kind], tail = { shoot: '开火', cap: '抢点', clash: '遇到敌人' }[kind] || '';
    if (kind === 'win' || kind === 'loss') { const h = this.main(kind, span); return head + (h ? (kind === 'win' ? '赢的' : '输的') + (air ? '飞机' : '人') + '更常在' + place(h.u, h.v) : '差别不大'); }
    if (a && b && a === b) return head + (air ? '两边的' : '两边都') + verb + a + tail;
    return head + [a && this.who(me) + verb + a + tail, b && this.who(3 - me) + verb + b + tail].filter(Boolean).join('，');
  }
  /** Words on the map: at most two, each with the outline it speaks of. */
  marks(kind, span, pic = this.picture(kind, span)) {
    const out = [], { home, look } = this.st, soft = kind === 'where' || kind === 'opening' ? 1.4 : .6, film = span[1] - span[0] < 4;
    const push = (side, h, text, more = {}) => out.push({ key: kind + side + out.length, side, u: h.u, v: h.v, mask: h.mask, r: Math.sqrt(total(h.mask) / Math.PI) / GRID, text, ...more });
    const air = this.c.air;
    if (pic.val) { const h = pic.gap >= .08 || film ? hotspots(pic.val, 1, .05)[0] : null; if (h) push(0, h, (kind === 'win' ? '赢的' : '输的') + (air ? '飞机' : '人') + '更常在这'); return out; }
    const move = side => { const f = this.c.flow(side, Math.round((span[0] + span[1]) / 2)); return film && kind === 'where' && Math.hypot(...f) > .03 ? f : null; };
    const [a, b] = [pic.mine, pic.them].map(f => (peak(f) ? hotspots(f, 1, .05, soft)[0] : null));
    if (kind === 'opening') { // the arrow shows where the first minute and a half leads
      for (const [side, on] of [[home, look !== 2], [3 - home, look !== 1]]) {
        const h = on && hotspots(this.c.field(kind, [this.c.opening[1] - 1, this.c.opening[1]], side), 1, .05, 1.4)[0], from = this.c.spawn(side);
        if (!h) continue;
        const dx = from ? h.u - from[0] : 0, dy = from ? h.v - from[1] : 0, d = Math.hypot(dx, dy);
        push(side, h, this.who(side) + '多往这走', d > .05 ? { move: [dx / d * .2, dy / d * .2] } : {});
      }
      if (out.length > 1 && Math.hypot(out[0].u - out[1].u, out[0].v - out[1].v) < .06) return [{ ...out[0], side: 0, key: kind + '0', text: '两边都往这走', move: null }];
      return out;
    }
    const same = a && b && Math.hypot(a.u - b.u, a.v - b.v) < .1, joint = same && hotspots(pic.mine.map((v, i) => v + pic.them[i]), 1, .05, soft)[0];
    if (joint) { push(0, joint, { where: '两边混在这一块打', shoot: '两边都多在这开火', die: '最危险，两边都多死在这', cap: '这个点抢得最凶', enter: '两边的飞机都从这进', clash: '最容易在这撞上' }[kind], kind === 'where' && !air ? { sub: partOf(joint.share) + '人在圈里' } : {}); return out; }
    for (const [side, h] of [[home, a], [3 - home, b]]) if (h) push(side, h, this.who(side) + (air ? (kind === 'enter' ? '飞机从这进' : '飞机多在这') : kind === 'where' ? (h.share >= .25 ? partOf(h.share) + '在这圈里' : '散在各处') : { shoot: '多在这开火', die: '多死在这', cap: '多在这抢点', clash: '多在这撞上敌人' }[kind]), { move: move(side) });
    return out;
  }
}

// ── On the page ─────────────────────────────────────────────────────────────────────────────────
const PLAY = 30; // seconds for a whole match
let live = null;
const pickKind = (plane, n) => { const list = kindsOf(plane); return list.find(k => k.n === Number(n || 2)) || list.find(k => k.id === 'where'); };
export const title = st => pickKind(st.plane, st.layer).name;
export function unmount() { live?.stop(); live = null; }
export const sync = () => live?.sync();

export function mount(host, env) {
  unmount();
  // The map with the most replays opens first: a picture of two battles says little about most people.
  const { ui, chrome, esc, mapName } = env, what = env.what || '联队战', page = env.page || './squadron.html?';
  if (!env.data.index.maps.some(m => m.heat)) { host.innerHTML = '<div class="empty">热力图还没有生成</div>'; return; }
  const air = env.data.index.maps.some(m => m.airHeat);
  /** The maps of one kind of vehicle, the best recorded first. */
  const listOf = plane => env.data.index.maps.map(m => (plane === 'air' ? { ...m, heat: m.airHeat, n: m.airN || 0 } : m)).sort((a, b) => !!b.heat - !!a.heat || b.n - a.n || b.games - a.games);
  let maps = listOf(''), drawn = maps.filter(m => m.heat), kinds = KINDS;
  const mapOptions = () => maps.map(m => '<option value="' + esc(m.map) + '"' + (m.heat ? '' : ' disabled') + '>' + esc(mapName(m.map, m.name)) + (m.heat ? '，' + m.n + ' 局录像' : '，还没有热力图') + '</option>').join('');
  const look = ['双方', '你家', '敌人'];
  host.innerHTML = '<div class="hm"><div class="hm-top">' + (air ? '<div class="seg hm-plane" role="group" aria-label="看哪种载具">' + [['', '地面'], ['air', '空中']].map(([v, t]) => '<button type="button" data-plane="' + v + '" aria-pressed="false">' + t + '</button>').join('') + '</div>' : '') + '<select class="hm-map" data-hm="map" aria-label="地图"></select><p class="hm-br"></p></div>' +
    '<nav class="hm-rail" aria-label="想看什么"></nav>' +
    '<p class="hm-lead" aria-hidden="true"></p><section class="hm-stage" aria-label="热力图"><canvas aria-hidden="true"></canvas><div class="hm-words"></div><p class="hm-load" role="status">正在载入地图…</p></section>' +
    '<aside class="hm-side" aria-label="这张图说明什么"><p class="hm-kick">整局</p><h2></h2><p id="hmWhy"></p><p class="hm-note"></p><div class="hm-look"><span id="hmLookName">看哪边</span><div class="seg-ctrl" role="group" aria-labelledby="hmLookName">' + look.map((t, i) => '<button type="button" data-look="' + i + '" aria-pressed="false">' + t + '</button>').join('') + '</div></div>' +
    '<p class="hm-home"><span></span><button type="button" class="hm-link" data-swap>换边</button></p><details class="hm-how ui-fold"><summary>怎么算的</summary><p></p></details></aside>' +
    '<section class="hm-time" aria-label="整局时间轴"><p class="hm-say"><span></span></p><button type="button" class="hm-play" aria-label="播放整局"></button><div class="hm-track"><div class="hm-band"><svg aria-hidden="true" preserveAspectRatio="none"></svg><i class="hm-head"></i><input type="range" min="0" step="5" aria-label="对局时间"></div><div class="hm-marks" aria-hidden="true"></div><div class="hm-key"></div></div><div class="hm-clock"><strong></strong><button type="button" class="hm-btn" data-whole aria-pressed="false">看整局</button></div></section></div>';
  const $ = q => host.querySelector(q), map = new HeatMap($('.hm-stage'), ui), small = new Painter(132), slide = $('.hm-band input'), offs = [];
  let crowd = null, told = null, playing = false, raf = 0, last = 0, spot = -1, token = 0, thumbs = 0, shown = '', asked = null;
  const st = { map: '', plane: '', kind: KINDS[1], look: 0, home: 1, t: 120, whole: false };
  /** The list of questions and maps of the plane on show. */
  function setPlane(plane) {
    st.plane = plane; kinds = kindsOf(plane); maps = listOf(plane); drawn = maps.filter(m => m.heat);
    $('[data-hm="map"]').innerHTML = mapOptions();
    $('.hm-rail').innerHTML = kinds.map(k => '<button type="button" data-layer="' + k.n + '" aria-pressed="false"><canvas width="132" height="132" aria-hidden="true"></canvas><span>' + k.name + '</span></button>').join('');
    for (const b of host.querySelectorAll('[data-plane]')) b.setAttribute('aria-pressed', String(b.dataset.plane === plane));
  }
  const read = () => {
    const u = env.st, old = u.layer === '6', plane = air && (u.plane === 'air' || old) ? 'air' : '';
    setPlane(plane);
    st.map = drawn.some(m => m.map === u.map) ? u.map : drawn[0].map;
    asked = u.map && u.map !== st.map ? maps.find(m => m.map === u.map) : null; // a link to a map that has none yet
    st.kind = pickKind(plane, u.layer); st.look = ['1', '2'].includes(String(u.look)) ? Number(u.look) : 0; st.home = u.home === 2 ? 2 : 1;
    st.whole = u.t === 'all' || (!u.t && !!st.kind.whole); st.t = Number(u.t) > 0 ? Number(u.t) : 120;
  };
  const write = (push = false) => { Object.assign(env.st, { map: st.map === drawn[0].map ? '' : st.map, plane: st.plane, layer: st.kind.n === 2 ? '' : String(st.kind.n), look: st.look ? String(st.look) : '', home: st.home, t: st.whole === !!st.kind.whole && (st.whole || Math.round(st.t) === 120) ? '' : st.whole ? 'all' : String(Math.round(st.t)) }); env.address(push); };
  const kind = () => st.kind.id, span = () => (st.whole ? (kind() === 'opening' ? crowd.opening : crowd.all) : (i => [i - 1, i + 1])(Math.min(crowd.slots - 1, Math.floor(st.t / crowd.step))));
  const wake = () => { if (!raf) { last = 0; raf = requestAnimationFrame(tick); } };
  function tick(now) {
    raf = 0;
    const dt = last ? Math.min(.05, (now - last) / 1000) : 1 / 60;
    last = now;
    if (playing) { st.t = Math.min(crowd.end, st.t + dt * crowd.end / PLAY); moment(); if (st.t >= crowd.end) pause(); }
    map.step(dt); map.draw();
    if (playing || !map.resting) raf = requestAnimationFrame(tick);
  }
  function caption(text) { const e = $('.hm-say span'); if (e.textContent === text) return; e.textContent = text; if (ui.canMove()) e.animate([{ opacity: .15, transform: 'translateY(4px)' }, { opacity: 1, transform: 'none' }], { duration: 220, easing: 'cubic-bezier(.16,1,.3,1)' }); }
  function moment() {
    const i = Math.min(crowd.slots - 1, Math.floor(st.t / crowd.step));
    map.set(st.whole ? told.picture(kind(), span()) : told.at(kind(), st.t));
    if (i !== spot || !playing) {
      spot = i;
      const list = told.marks(kind(), span());
      for (const m of list) { m.tone = m.side === 0 ? 'none' : m.side === st.home ? 'mine' : 'them'; if (!playing) m.outline = outline(m.mask); }
      map.setMarks(list);
      if (!playing || i % 2 === 0) caption(st.whole ? '整局合在一起看，拖动时间轴看每一刻' : told.caption(kind(), st.t));
    }
    $('.hm-head').style.transform = 'translateX(' + ($('.hm-band').clientWidth * (st.whole ? 0 : clip(st.t / crowd.end))).toFixed(1) + 'px)';
    $('.hm-time').dataset.whole = st.whole;
    if (document.activeElement !== slide || playing) slide.value = st.t;
    slide.setAttribute('aria-valuetext', st.whole ? '整局' : '开局 ' + say(st.t));
    $('.hm-clock strong').textContent = st.whole ? '整局' : say(st.t);
    const b = $('.hm-clock button'); b.setAttribute('aria-pressed', String(st.whole)); b.textContent = st.whole ? '正看整局' : '看整局';
  }
  function play() {
    if (!ui.canMove()) { st.whole = false; st.t = st.t >= crowd.end - crowd.step ? crowd.step : st.t + crowd.step * 2; moment(); map.fade = 1; wake(); write(); return; } // one step per press
    if (st.whole || st.t >= crowd.end - 5) st.t = 0;
    map.morph(); st.whole = false; playing = true; map.moving = true; spot = -1; $('.hm-play').dataset.on = ''; $('.hm-play').setAttribute('aria-label', '暂停'); wake();
  }
  function pause() { if (!playing) return; playing = false; map.moving = false; delete $('.hm-play').dataset.on; $('.hm-play').setAttribute('aria-label', '播放整局'); moment(); wake(); write(); }
  // How busy the match is over time: your side above the line, the enemy below it.
  function band() {
    const box = $('.hm-band'), W = box.clientWidth, H = box.clientHeight, n = crowd.slots;
    if (!W) return;
    const k = kind(), duo = !st.kind.versus, soft = c => c.map((v, i) => (v * 2 + (c[i - 1] ?? v) + (c[i + 1] ?? v)) / 4), a = soft(crowd.curve(k, duo ? st.home : told.side)), b = duo ? soft(crowd.curve(k, 3 - st.home)) : null;
    const top = Math.max(1, ...(st.look === 2 && duo ? [] : a), ...(b && st.look !== 1 ? b : [])), mid = duo ? H / 2 : H - 2, room = duo ? H / 2 - 4 : H - 8, x = i => (i + .5) / n * W;
    const shape = (c, up, color, name) => { const y = v => mid - up * room * v / top, best = c.reduce((m, v, i) => (v > c[m] ? i : m), 0), tx = clip(x(best), 24, W - 24); return '<path fill="' + color + '" d="M0 ' + mid + 'L0 ' + y(c[0]).toFixed(1) + c.map((v, i) => 'L' + x(i).toFixed(1) + ' ' + y(v).toFixed(1)).join('') + 'L' + W + ' ' + y(c.at(-1)).toFixed(1) + 'L' + W + ' ' + mid + 'Z"/>' + (name && room > 20 ? '<text x="' + tx.toFixed(1) + '" y="' + (mid - up * Math.max(8, room * c[best] / top / 2) + 4.5).toFixed(1) + '">' + name + '</text>' : ''); };
    const svg = $('.hm-band svg');
    svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
    svg.innerHTML = duo ? (st.look !== 2 ? shape(a, 1, '#2f7fcf', '你家') : '') + (st.look !== 1 ? shape(b, -1, '#c8652a', '敌人') : '') : shape(a, 1, k === 'win' ? '#149474' : '#b8464e', '');
    const every = crowd.end > 900 ? (W > 560 ? 2 : 4) : W > 560 ? 1 : 2;
    $('.hm-marks').innerHTML = Array.from({ length: Math.floor(crowd.end / 60) }, (_, i) => i + 1).filter(m => m % every === 0 && m * 60 < crowd.end - 20).map(m => '<i style="left:' + (m * 6000 / crowd.end).toFixed(2) + '%">' + m + ' 分</i>').join('');
    $('.hm-key').innerHTML = '<em>' + ({ shoot: '越厚开火越多', die: '越厚死得越多', cap: '越厚抢点越多', clash: '越厚撞上越多' }[k] || (st.plane ? '越厚飞机越多' : '越厚人越多')) + '</em>';
  }
  function miniatures() {
    const run = ++thumbs, idle = globalThis.requestIdleCallback || (f => setTimeout(f, 60)), list = [kinds.indexOf(st.kind), ...kinds.keys()].filter((k, i, a) => a.indexOf(k) === i), mine = told, asks = kinds;
    const next = () => {
      if (run !== thumbs || !list.length || !host.isConnected) return;
      if (playing) { setTimeout(() => idle(next), 700); return; }
      const k = list.shift(), cv = host.querySelectorAll('.hm-rail canvas')[k], c = cv.getContext('2d');
      c.imageSmoothingQuality = 'high'; if (map.base) c.drawImage(map.base, 0, 0, 132, 132); c.drawImage(small.paint(mine.picture(asks[k].id, asks[k].id === 'opening' ? crowd.opening : crowd.all)), 0, 0, 132, 132);
      idle(next);
    };
    idle(next);
  }
  function refresh({ morph = true } = {}) {
    told = new Told(crowd, st);
    if (morph) map.morph();
    const k = st.kind, item = maps.find(m => m.map === st.map), t = told.tell(k.id);
    ui.swapText(document.querySelector('.ui-head h1'), k.name);
    document.title = mapName(st.map, item.name) + '：' + k.name + ' · ' + what + ' · KOBE';
    $('.hm-side h2').textContent = $('.hm-lead').textContent = t.title; $('#hmWhy').textContent = t.body; $('.hm-note').textContent = k.note;
    $('.hm-br').textContent = asked ? mapName(asked.map, asked.name) + '还没有热力图，先看这张' : crowd.n < 30 ? '录像还不多，先当参考' : '';
    $('[data-hm="map"]').value = st.map;
    for (const b of host.querySelectorAll('[data-layer]')) { const on = Number(b.dataset.layer) === st.kind.n; b.setAttribute('aria-pressed', String(on)); const rail = b.parentElement; if (on && rail.scrollWidth > rail.clientWidth) rail.scrollTo({ left: b.offsetLeft - (rail.clientWidth - b.offsetWidth) / 2, behavior: ui.canMove() ? 'smooth' : 'auto' }); }
    for (const b of host.querySelectorAll('[data-look]')) b.setAttribute('aria-pressed', String(Number(b.dataset.look) === st.look));
    const homes = [1, 2].map(s => ({ s, at: crowd.spawn(s) })).filter(h => h.at), mine = homes.find(h => h.s === st.home);
    const way = st.plane && told.entry(st.home);
    $('.hm-home span').innerHTML = st.plane ? (way ? '你家飞机从<b>' + way + '</b>进场' : '进场方向不止一个') : mine ? '你家在<b>' + place(...mine.at) + '</b>' : '出生点不止一处';
    $('.hm-how p').textContent = '每局每个人每 15 秒算一次，停在同一格不重复算。同一张地图的不同任务画在一起，出生点可能不止一处。' + (k.versus ? '每边先和自己比，再合起来。' : '');
    map.overlay = { homes: homes.map(h => { const o = homes.find(x => x !== h), aim = o ? o.at : [.5, .5]; return { u: h.at[0], v: h.at[1], ang: Math.atan2(aim[1] - h.at[1], aim[0] - h.at[0]), color: h.s === st.home ? '#6db8ff' : '#ff9a55' }; }) };
    map.words.querySelectorAll('.hm-base').forEach(e => e.remove());
    map.fixed = homes.map(h => {
      const e = document.createElement('p'), W = map.w; e.className = 'hm-base'; e.textContent = (h.s === st.home ? '你家' : '敌人') + (st.plane ? '进场' : '出生'); e.dataset.side = h.s === st.home ? 'mine' : 'them'; map.words.append(e);
      const w = e.offsetWidth, H = e.offsetHeight, x = clip(h.at[0] * W - w / 2, 6, W - w - 6), y = clip(h.at[1] < .12 ? h.at[1] * W + 14 : h.at[1] * W - 14 - H, 6, W - H - 6);
      e.style.transform = 'translate(' + x + 'px,' + y + 'px)';
      return { x: Math.min(x, h.at[0] * W - 12), y: Math.min(y, h.at[1] * W - 12), w: Math.max(w, 24), h: H + 26 };
    });
    if (map.w < 700) map.fixed.push({ x: map.w - 100, y: map.w - 60, w: 100, h: 60 }); // 看整局 stands there on phones
    slide.max = crowd.end; st.t = Math.min(st.t, crowd.end); spot = -1;
    band(); moment(); wake(); miniatures();
  }
  /** The part of the base map the counts cover; a plain ground when there is no picture. */
  async function ground(file) {
    const S = 1024, cv = Object.assign(document.createElement('canvas'), { width: S, height: S }), c = cv.getContext('2d');
    c.fillStyle = '#777'; c.fillRect(0, 0, S, S);
    try {
      if (!file.image || !file.b) throw Error('no picture');
      const r = await fetch(file.image); if (!r.ok) throw Error('HTTP ' + r.status);
      const img = await createImageBitmap(await r.blob()), [x0, z0, x1, z1] = file.b, [a, b, d, e] = file.view, sx = img.width / (x1 - x0), sy = img.height / (z1 - z0);
      c.imageSmoothingQuality = 'high'; c.drawImage(img, (a - x0) * sx, (z1 - e) * sy, (d - a) * sx, (e - b) * sy, 0, 0, S, S); img.close?.();
    } catch { c.strokeStyle = '#8b8b8b'; for (let i = 1; i < 8; i++) { c.beginPath(); c.moveTo(i * S / 8, 0); c.lineTo(i * S / 8, S); c.moveTo(0, i * S / 8); c.lineTo(S, i * S / 8); c.stroke(); } }
    return cv;
  }
  const note = text => { const e = $('.hm-load'); e.hidden = !text; e.textContent = text; };
  async function load() {
    const me = ++token, plane = st.plane, item = maps.find(m => m.map === st.map);
    pause(); note('正在载入' + mapName(item.map, item.name) + '…');
    try {
      const file = await env.data.file(item.heat), base = await ground(file);
      if (me !== token) return;
      crowd = new Crowd(file); shown = plane + st.map; map.setBase(base); note(''); refresh();
      host.dataset.map = st.map;
      ui.remember?.(mapName(item.map, item.name) + ' ' + what + '热力图', page + 'view=heat&map=' + encodeURIComponent(st.map) + (plane ? '&plane=' + plane : ''), '热力图');
    } catch (err) { console.error(err); if (me === token) note('这张图没有载入成功，换一张或刷新再试'); }
  }
  const on = (el, type, fn) => { el.addEventListener(type, fn); offs.push(() => el.removeEventListener(type, fn)); };
  on(host, 'click', e => {
    const b = e.target.closest('button');
    if (!b || !crowd) return;
    const d = b.dataset;
    if (d.layer) { if (Number(d.layer) === st.kind.n) return; const keep = !st.whole && !st.kind.whole; pause(); st.kind = pickKind(st.plane, d.layer); if (st.kind.whole) st.whole = true; else if (!keep) { st.whole = false; st.t = 120; } refresh(); write(true); }
    else if (d.plane !== undefined) {
      if (d.plane === st.plane) return;
      pause(); setPlane(d.plane); st.kind = pickKind(d.plane, st.kind.n); st.whole = !!st.kind.whole; st.t = 120; asked = null;
      if (!drawn.some(m => m.map === st.map)) st.map = drawn[0].map;
      load(); write(true);
    }
    else if (d.look) { st.look = Number(d.look); refresh(); write(); }
    else if (d.swap !== undefined) { st.home = 3 - st.home; refresh(); write(); }
    else if (d.whole !== undefined) { pause(); map.morph(); st.whole = !st.whole; moment(); wake(); write(); }
    else if (b.classList.contains('hm-play')) { if (playing) pause(); else play(); }
  });
  on(host, 'change', e => { if (e.target.dataset.hm === 'map') { asked = null; st.map = e.target.value; load(); write(true); } else if (e.target === slide) write(); });
  on(slide, 'input', () => { if (!crowd) return; const jump = st.whole; pause(); st.whole = false; st.t = Number(slide.value); if (jump) map.morph(); moment(); wake(); });
  on(document, 'visibilitychange', () => { if (document.hidden) pause(); });
  const size = new ResizeObserver(() => { if (crowd) refresh({ morph: false }); });
  size.observe($('.hm-band'));
  read(); load();
  live = { stop() { token++; thumbs++; playing = false; cancelAnimationFrame(raf); raf = 0; size.disconnect(); map.ro?.disconnect(); offs.forEach(f => f()); }, sync() { pause(); read(); if (st.plane + st.map !== shown) load(); else refresh(); }, map, get told() { return told; }, get st() { return st; } };
}
export const current = () => live; // for the tests
