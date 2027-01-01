/**
 * tactics-ui.js — 战术阶段: one pilot's match as a step chart over seven rows, plus all 32 pilots on the same
 * clock. Loaded by pilot.js only after the reader asks for it. The numbers come from tactics.js.
 */
import { analyzeMatch, packResult, unpackResult, TACTICS_VERSION, NONE, MODEL_FILE } from './tactics.js?v=2';

const chrome = window.KobeSiteChrome, ui = chrome.ui;
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clock = s => Math.floor(s / 60) + ':' + String(Math.floor(s) % 60).padStart(2, '0');
const num = n => Number(n).toLocaleString('zh-CN');
const pct = v => (100 * v).toFixed(1) + '%';
const spell = s => (s < 60 ? `${s} 秒` : `${Math.floor(s / 60)} 分${s % 60 ? ` ${s % 60} 秒` : '钟'}`);
// A share as players say it: "每 7 次约有 1 次". The exact figure, its interval and the sample are in 怎么算的.
const oneIn = p => { const n = Math.round(1 / p); return n <= 1 ? '几乎每次' : `每 ${n} 次约有 1 次`; };
const ink = hex => { const [r, g, b] = [1, 3, 5].map(i => (parseInt(hex.slice(i, i + 2), 16) / 255) ** 2.2); return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.2 ? '#0d0d0d' : '#ffffff'; };
const LAST = 20;         // seconds before death that the summary looks at
const CACHE_TAG = `${TACTICS_VERSION}-${MODEL_FILE.split('=').pop()}`;
const cacheName = sid => 'tactics/' + sid;

// ── Loading: cache, download, analysis. One match at a time, so a phone never holds two decoders. ──
let line = Promise.resolve(), ahead = 0;
export async function cached(sid) {
  const buf = await chrome.cache.get(cacheName(sid), CACHE_TAG, 'tactics');
  if (!buf) return null;
  try { return unpackResult(buf); } catch { chrome.cache.del(cacheName(sid), CACHE_TAG, 'tactics'); return null; }
}
async function download(url, signal, progress) {
  progress({ phase: 'download', got: 0, total: 0 });
  const resp = await fetch(url, { signal });
  if (!resp.ok) throw new Error(resp.status === 404 ? '这局的录像文件不在了（HTTP 404）' : `录像下载失败（HTTP ${resp.status}）`);
  const total = Number(resp.headers.get('content-length')) || 0, parts = [];
  let got = 0;
  if (!resp.body?.getReader) return new Uint8Array(await resp.arrayBuffer());
  for (const reader = resp.body.getReader(); ;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value); got += value.length;
    progress({ phase: 'download', got, total });
  }
  const out = new Uint8Array(got);
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}
async function analyse(url, sid, signal, progress) {
  const turn = line;
  let release;
  line = new Promise(done => { release = done; });
  try {
    if (ahead++) progress({ phase: 'queue' });
    await turn;
    signal.throwIfAborted();
    const hit = await cached(sid);
    if (hit) return hit;
    let bytes;
    try { bytes = await download(url, signal, progress); } catch (err) {
      if (signal.aborted || /HTTP/.test(err.message)) throw err;
      throw new Error('录像下载中断，请检查网络后重试');
    }
    const res = await analyzeMatch(bytes, { signal, progress });
    chrome.cache.put(cacheName(sid), CACHE_TAG, packResult(res), 'tactics');
    // pilot.js reads this list, so opening a match never has to load this module just to look in the cache.
    try {
      const seen = JSON.parse(localStorage.getItem('kobe.tactics.done') || '[]').filter(s => s !== sid);
      localStorage.setItem('kobe.tactics.done', JSON.stringify([sid, ...seen].slice(0, 12)));
    } catch {}
    return res;
  } finally { ahead--; release(); }
}

// ── Numbers for one pilot ──────────────────────────────────────────────────────────────────────────
export function segments(p) {
  const out = [];
  for (let s = p.start, from = s; s <= p.end; s++) {
    if (s < p.end && p.state[s + 1] === p.state[s]) continue;
    if (p.state[s] !== NONE) out.push({ from, to: s + 1, state: p.state[s] });
    from = s + 1;
  }
  return out;
}
// The stretches without a phase after take-off: on the ground (position known, hardly moving) or not in the replay.
export function gaps(p) {
  const segs = segments(p), out = [], stop = p.death != null ? 0 : p.end + 1;
  segs.forEach((g, i) => {
    const to = segs[i + 1]?.from ?? stop;
    if (to - g.to < 3) return;
    const mid = (g.to + to) >> 1;
    out.push({ from: g.to, to, ground: p.num.speed[mid] !== 65535 });
  });
  return out;
}
export function summary(p, states) {
  const time = states.map(() => 0);
  let total = 0;
  for (let s = p.start; s <= p.end; s++) if (p.state[s] !== NONE) { time[p.state[s]]++; total++; }
  const order = states.map((_, i) => i).filter(i => time[i]).sort((a, b) => time[b] - time[a]);
  const last = states.map(() => 0);
  let lastN = 0;
  if (p.death != null) for (let s = Math.max(p.start, Math.ceil(p.death) - LAST); s <= p.end; s++) if (p.state[s] !== NONE) { last[p.state[s]]++; lastN++; }
  return { time, total, order, last, lastN, lastOrder: states.map((_, i) => i).filter(i => last[i]).sort((a, b) => last[b] - last[a]) };
}
// Entries into the phases whose training-set share of deaths within 10 s is clearly above the average entry.
export function riskyEntries(p, res) {
  const out = [], segs = segments(p);
  segs.forEach((g, i) => {
    const prev = i && segs[i - 1].to === g.from ? segs[i - 1].state : -1;
    if (!res.states[g.state].high) return;
    const pair = prev >= 0 ? res.pairs[prev][g.state] : null;
    const s = res.states[g.state];
    out.push({ t: g.from, prev, state: g.state, n: pair?.[0] >= 200 ? pair[0] : s.entries, k: pair?.[0] >= 200 ? pair[1] : s.died, pair: pair?.[0] >= 200 });
  });
  return out;
}

const ICON = { launch: '发射', kill: '击落', death: '被击落' };
const swatch = i => `<i class="tp-sw" style="--c:var(--tp-${i})" aria-hidden="true"></i>`;

const MOVE = { duration: 420, easing: 'cubic-bezier(.2, .8, .2, 1)' };

class Panel {
  constructor(host, opts) {
    this.host = host; this.o = opts; this.res = null; this.who = null; this.t = 0; this.focus = -1; this.open = false;
    this.h = host.previousElementSibling?.tagName === 'H2' ? 'h3' : 'h4'; // one level below the block's own title
  }

  // Every change keeps what is on screen: the block grows or shrinks from its present height, and the marks move
  // from where they are now (also mid-flight) to their new place. The progress bar is what the first marks come from.
  marksNow() {
    const box = el => { const r = el.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; };
    return { bar: this.host.querySelector('.tp-bar'), segs: [...this.host.querySelectorAll('.tp-seg')].map(box), evs: [...this.host.querySelectorAll('.tp-plot .tp-ev')].map(box) };
  }
  change(render) {
    const { host } = this;
    if (!ui.canMove()) { render(); return; }
    const h0 = host.getBoundingClientRect().height, old = this.marksNow(), bar = old.bar?.getBoundingClientRect();
    this.grow?.cancel();
    render();
    const h1 = host.getBoundingClientRect().height;
    if (Math.abs(h1 - h0) > 1) this.grow = host.animate([{ height: h0 + 'px', overflow: 'clip' }, { height: h1 + 'px', overflow: 'clip' }], MOVE);
    const T = this.T - this.T0;
    const move = (el, from, i) => {
      const r = el.getBoundingClientRect();
      if (!r.width || !from) return;
      el.animate([{ transform: `translate(${from.x - r.left}px, ${from.y - r.top}px) scale(${from.w / r.width}, ${from.h / r.height})`, transformOrigin: '0 0' }, { transform: 'none', transformOrigin: '0 0' }],
        { ...MOVE, delay: Math.min(i, 12) * 12, fill: 'backwards' });
    };
    const segs = [...host.querySelectorAll('.tp-seg')].slice(0, 48);
    if (bar && segs.length) {
      for (const [i, el] of segs.entries()) move(el, { x: bar.left + bar.width * (el.offsetLeft / el.parentElement.clientWidth), y: bar.top, w: bar.width * el.offsetWidth / el.parentElement.clientWidth, h: bar.height }, i);
    } else if (old.segs.length && T) {
      const order = (a, b) => a.x - b.x;
      const was = old.segs.sort(order), now = segs.map(el => [el, el.getBoundingClientRect().left]).sort((a, b) => a[1] - b[1]);
      if (this.moved) now.forEach(([el], i) => move(el, was[Math.min(was.length - 1, Math.round(i * was.length / now.length))], i));
    }
    if (this.moved && old.evs.length) [...host.querySelectorAll('.tp-plot .tp-ev')].slice(0, 40).forEach((el, i) => move(el, old.evs[Math.min(i, old.evs.length - 1)], i));
  }

  async start() {
    this.stop = new AbortController();
    this.change(() => {
      this.host.classList.add('is-on'); // full height from the click on, so the result lands without moving the page
      this.busy();
    });
    try {
      this.res = await analyse(this.o.url, this.o.sid, this.stop.signal, p => this.progress(p));
      await this.show();
    } catch (err) {
      if (this.stop.signal.aborted) { this.o.reset(); return; }
      this.host.innerHTML = `<div class="tp-wait" role="alert"><p><b>这局没能分析出来</b><span>${esc(err?.message || err)}</span></p><button type="button" class="ui-btn" data-tp="start">重试</button></div>`;
    }
  }
  async fromCache() {
    this.res = await cached(this.o.sid);
    if (this.res) await this.show();
    return !!this.res;
  }
  busy() {
    this.host.innerHTML = `<div class="tp-wait"><p><b role="status">正在下载录像</b><span class="tp-detail">&nbsp;</span></p>
      <div class="tp-bar" role="progressbar" aria-label="分析进度" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><i></i></div>
      <button type="button" class="ui-btn" data-tp="cancel">取消</button></div>`;
    this.host.querySelector('[data-tp="cancel"]').focus({ preventScroll: true });
  }
  progress(p) {
    const bar = this.host.querySelector('.tp-bar');
    if (!bar) return;
    const mb = n => (n / 1048576).toFixed(2);
    const long = Math.max(60, (this.o.seconds || 600));
    const [title, detail, done] = {
      queue: ['正在排队', '前一局分析完就开始', 0],
      download: ['正在下载录像', p.total ? `${mb(p.got)} / ${mb(p.total)} MB` : p.got ? `${mb(p.got)} MB` : '正在连接', p.total ? 0.3 * p.got / p.total : 0.02],
      decode: ['正在读取飞行轨迹', `读到 ${clock(p.at || 0)}`, 0.3 + 0.6 * Math.min(1, (p.at || 0) / long)],
      phases: ['正在划分阶段', '32 名玩家', 0.95],
    }[p.phase];
    const h = this.host.querySelector('[role="status"]');
    if (h.textContent !== title) h.textContent = title;
    this.host.querySelector('.tp-detail').textContent = detail;
    bar.setAttribute('aria-valuenow', Math.round(100 * done));
    bar.firstElementChild.style.transform = `scaleX(${done})`;
  }

  async show() {
    const { res } = this;
    this.T = res.duration;
    this.T0 = Math.max(0, Math.min(...res.pilots.map(p => p.start)) - 2); // the clock on screen starts with the first aircraft
    res.states.forEach((s, i) => this.host.style.setProperty('--tp-' + i, s.color));
    // Scoreboard seats give the team numbers, the order and the name spelling used on the rest of the page.
    const seats = await Promise.resolve(this.o.people).catch(() => null);
    const find = window.KobeWtcbToolbar?.findFirePlayer;
    this.rows = [];
    for (const s of seats || []) {
      const p = find?.({ players: res.pilots }, s.name);
      if (p && !this.rows.some(r => r.p === p)) this.rows.push({ p, name: s.name, team: s.team, me: s.me });
    }
    const self = !seats && this.o.self && find?.({ players: res.pilots }, this.o.self); // no scoreboard: the pilot is still known by name
    for (const p of res.pilots) if (!this.rows.some(r => r.p === p)) {
      const mate = this.rows.find(r => r.p.team === p.team);
      this.rows.push({ p, name: p.name, team: mate ? mate.team : p.team, me: p === self });
    }
    this.pick(this.rows.find(r => r.me) || this.rows[0], false);
  }

  pick(row, focus) {
    this.moved = this.who && this.who !== row; // another pilot: the marks travel
    this.who = row;
    if (!this.t) this.t = row.p.death != null ? Math.floor(row.p.death) - 1 : row.p.start; // open just before the loss
    this.t = Math.min(Math.max(this.t, row.p.start), row.p.end);
    this.change(() => this.paint());
    this.moved = false;
    if (focus) this.host.querySelector('.tp-cursor')?.focus({ preventScroll: true });
  }

  sentence(p, S) {
    const { states } = this.res;
    if (!S.total) return '录像里没有这名玩家的空中轨迹。';
    const part = i => `<span class="tp-say">${swatch(i)}<b>${esc(states[i].name)}</b></span>`;
    const [a, b] = S.order;
    let out = `这局飞了 <b>${spell(S.total)}</b>，最多的是${part(a)}，共 <b>${spell(S.time[a])}</b>${b != null ? `；其次是${part(b)}，共 <b>${spell(S.time[b])}</b>` : ''}。`;
    if (p.death != null && S.lastN) {
      const [x, y] = S.lastOrder, end = segments(p).at(-1);
      out += S.last[x] === S.lastN ? `被击落时正在${part(x)}，已经持续了 <b>${spell(end.to - end.from)}</b>。` : `被击落前 ${S.lastN} 秒，${part(x)}占了 ${S.last[x]} 秒${y != null ? `，${part(y)} ${S.last[y]} 秒` : ''}。`;
    } else if (p.death == null) out += '一直活到最后。';
    return out;
  }

  /** The replay player, at this second and following this pilot (viewer contract v0.36, section 2). */
  link(s) { return `${this.o.viewer}&t=${Math.floor(s)}&sel=${encodeURIComponent(this.who.p.name)}`; }
  x(s) { return (100 * (Math.min(Math.max(s, this.T0), this.T) - this.T0) / (this.T - this.T0)).toFixed(3); }
  marks(p, kinds) {
    return p.events.filter(e => kinds.includes(e.kind)).map(e => `<i class="tp-ev is-${e.kind}" style="left:${this.x(e.t)}%"></i>`).join('');
  }
  axis() {
    const span = this.T - this.T0, most = this.host.clientWidth < 600 ? 4 : 7, step = [30, 60, 120, 180, 300, 600].find(s => span / s <= most) || 900, out = [`<span style="left:0">${clock(this.T0)}</span>`];
    for (let s = Math.ceil((this.T0 + step * 0.45) / step) * step; s < this.T - step * 0.45; s += step) out.push(`<span style="left:${this.x(s)}%">${clock(s)}</span>`);
    return `<div class="tp-axis" aria-hidden="true">${out.join('')}<span class="is-end">${clock(this.T)}</span></div>`;
  }
  strip(p) {
    const { states } = this.res, stops = [];
    let at = this.T0;
    const pc = s => this.x(s) + '%';
    for (const g of segments(p)) {
      const c = this.focus < 0 || this.focus === g.state ? `var(--tp-${g.state})` : 'var(--surface-3)';
      if (g.from > at) stops.push(`transparent ${pc(at)} ${pc(g.from)}`);
      stops.push(`${c} ${pc(g.from)} ${pc(g.to)}`);
      at = g.to;
    }
    stops.push(`transparent ${pc(at)} 100%`);
    return states.length ? `linear-gradient(90deg,${stops.join(',')})` : 'none';
  }

  paint() {
    const { res, who } = this, { p } = who, { states } = res, S = summary(p, states), segs = segments(p), risky = riskyEntries(p, res);
    const from = (g, tag, inner, cls = '') => `<${tag} class="${cls}" href="${esc(this.link(g.from))}" target="_blank" rel="noopener" data-seg="${g.from}"`
      + ` aria-label="${clock(g.from)} 到 ${clock(g.to)}，${esc(states[g.state].name)}，${g.to - g.from} 秒，打开网页回放">${inner}</${tag}>`;
    const rows = states.map((s, i) => `<div class="tp-row"><span class="tp-name" title="${esc(s.desc)}">${swatch(i)}<span>${esc(s.name)}</span><small>${S.time[i] ? clock(S.time[i]) : '—'}</small></span>
        <div class="tp-lane">${segs.filter(g => g.state === i).map(g => `<a tabindex="-1" class="tp-seg" style="left:${this.x(g.from)}%;width:${(this.x(g.to) - this.x(g.from)).toFixed(3)}%;--c:var(--tp-${i})" href="${esc(this.link(g.from))}" target="_blank" rel="noopener" data-seg="${g.from}" aria-label="${clock(g.from)} 到 ${clock(g.to)}，${esc(s.name)}，打开网页回放"></a>`).join('')}</div></div>`).join('');
    const riskHtml = r => `<li><button type="button" data-tp="at" data-t="${r.t}">${clock(r.t)}</button><span>${r.prev >= 0 ? `<em>${esc(states[r.prev].name)} →</em>` : ''}${swatch(r.state)}<b>${esc(states[r.state].name)}</b>
        <small>约是平时的 ${(r.k / r.n / res.trained.entryRisk).toFixed(1).replace('.0', '')} 倍（${oneIn(r.k / r.n)}）</small></span></li>`;
    const tr = res.trained, high = states.filter(s => s.high), died = p.death != null ? this.x(p.death) : null;
    const exact = (k, n) => { const w = ui.wilson(k, n); return `<td>${num(n)}</td><td>${pct(w.p)}</td><td>${pct(w.lo)}–${pct(w.hi)}</td>`; };
    const pairs = [...new Map(risky.filter(r => r.pair).map(r => [r.prev + '>' + r.state, r])).values()];
    const keep = this.host.querySelector('.tp-all-body')?.scrollTop || 0;
    this.host.innerHTML = `<div class="tp-top"><div class="tp-id"><b>${esc(who.name)}</b><span>${esc(p.plane)} · 队伍 ${who.team}</span></div><p class="tp-sum">${this.sentence(p, S)}</p></div>
      <div class="tp-grid"><div class="tp-main">
        <div class="tp-plot" data-plot>${rows}<div class="tp-row is-events"><span class="tp-name"><span>发射导弹</span><small>${p.events.filter(e => e.kind === 'launch').length} 发</small></span><div class="tp-lane">${this.marks(p, ['launch'])}</div></div>
          <div class="tp-row is-events"><span class="tp-name"><span>击落敌机</span><small>${p.events.filter(e => e.kind === 'kill').length} 架</small></span><div class="tp-lane">${this.marks(p, ['kill'])}</div></div><div class="tp-row is-axis"><span></span>${this.axis()}</div>
          ${gaps(p).map(g => `<i class="tp-away" style="--l:${this.x(g.from) / 100};--w:${(this.x(g.to) - this.x(g.from)) / 100}"><span>${g.ground ? '停在地面' : '没有记录'}</span></i>`).join('')}
          <div class="tp-over">${died != null ? `<i class="tp-died${died > 80 ? ' is-left' : ''}" style="left:${died}%"><span>被击落</span></i>` : ''}<div class="tp-cursor" role="slider" tabindex="0" aria-label="时刻，左右键移动 1 秒，按住 Shift 移动 10 秒，回车打开网页回放" aria-valuemin="${p.start}" aria-valuemax="${p.end}"><b aria-hidden="true"></b></div></div></div>
        <div class="tp-read" aria-live="off"></div>
      </div>
      <section class="tp-risk" aria-label="大家最常在这时被击落"><${this.h} class="tp-h">大家最常在这时被击落</${this.h}>
        ${risky.length ? `<p>这局有 ${risky.length} 次这样的转换。按 ${num(tr.matches)} 局里所有玩家算，之后 10 秒内被击落的比平时多；平时是${oneIn(tr.entryRisk)}。两件事常一起出现，不说明谁造成谁。</p><ol tabindex="0" aria-label="这样的转换">${risky.map(riskHtml).join('')}</ol>` : `<p>这局没有进入过大家最常被击落的阶段${high.length ? `（${high.map(s => esc(s.name)).join('、')}）` : ''}。</p>`}</section></div>
      <div class="tp-foot"><button type="button" class="ui-btn" data-tp="all" aria-expanded="${this.open}">${this.open ? '收起全部玩家' : `看全部 ${this.rows.length} 人`}</button>
        <details class="ui-fold tp-more"><summary>每一段的时间</summary><div class="tp-table" tabindex="0" role="region" aria-label="每一段的时间"><table><thead><tr><th scope="col">开始</th><th scope="col">阶段</th><th scope="col">时长</th></tr></thead><tbody>${segs.map(g => `<tr><td>${from(g, 'a', clock(g.from))}</td><td>${swatch(g.state)}${esc(states[g.state].name)}</td><td>${g.to - g.from} 秒</td></tr>`).join('')}</tbody></table></div></details>
        <details class="ui-fold tp-more"><summary>怎么算的</summary><div class="tp-how"><p>阶段按飞行数据自动划分。每秒看 8 个量：速度、爬升率、离地高度、转弯过载、最近敌机的距离和方位、有没有导弹冲着自己、自己的导弹还要不要引导。统计模型把相似的时刻归成一类，阶段名是人起的，说的是那段时间最明显的动作，不是每一秒都在做。模型用 ${num(tr.matches)} 局 ${tr.version} 空战（${esc(tr.from)} 至 ${esc(tr.to)}）训练，一个阶段至少持续 ${tr.min} 秒。</p>
          <dl>${states.map((s, i) => `<div><dt>${swatch(i)}${esc(s.name)}</dt><dd>${esc(s.desc)}</dd></div>`).join('')}</dl>
          <div class="tp-table" tabindex="0" role="region" aria-label="进入各阶段后 10 秒内被击落的比例"><table><caption>进入阶段后 10 秒内被击落的比例（${tr.version}，${num(tr.matches)} 局）</caption><thead><tr><th scope="col">阶段</th><th scope="col">次数</th><th scope="col">比例</th><th scope="col">95% 区间</th></tr></thead><tbody>${states.map((s, i) => `<tr><td>${swatch(i)}${esc(s.name)}</td>${exact(s.died, s.entries)}</tr>`).join('')}${pairs.map(r => `<tr><td>${esc(states[r.prev].name)} → ${esc(states[r.state].name)}</td>${exact(r.k, r.n)}</tr>`).join('')}</tbody></table></div>
          <p>全部阶段平均是 ${pct(tr.entryRisk)}。区间下限也明显高于平均的，才列在「大家最常在这时被击落」。平时指进入任意阶段后的平均。</p><p>${res.ground ? '离地高度按 2 公里一格的平均地形算，山区会有一两百米误差。' : '这张地图没有地形数据，离地高度按未知处理。'}百分比是历史上同类时刻的比例，不是对这局的预测。</p></div></details></div>
      ${this.open ? this.allHtml() : ''}`;
    const body = this.host.querySelector('.tp-all-body');
    if (body) body.scrollTop = keep;
    this.move(this.t);
  }

  // Opens downwards from the button and closes the same way back; pressing again mid-way turns around in place.
  toggleAll() {
    const { host } = this, list = host.querySelector('.tp-all'), again = () => host.querySelector('[data-tp="all"]').focus({ preventScroll: true });
    this.open = !this.open;
    if (this.open || !list || !ui.canMove()) {
      const running = this.closing;
      this.closing = null;
      if (running && this.open) { running.reverse(); running.onfinish = null; const b = host.querySelector('[data-tp="all"]'); b.textContent = '收起全部玩家'; b.setAttribute('aria-expanded', 'true'); return; }
      this.change(() => this.paint());
      again();
      return;
    }
    const now = host.getBoundingClientRect().height, b = host.querySelector('[data-tp="all"]');
    const rest = list.offsetTop - parseFloat(getComputedStyle(list).marginTop);
    this.grow?.cancel();
    b.textContent = `看全部 ${this.rows.length} 人`; b.setAttribute('aria-expanded', 'false');
    const anim = this.closing = host.animate([{ height: now + 'px', overflow: 'clip' }, { height: rest + 'px', overflow: 'clip' }], { ...MOVE, duration: 320 });
    anim.onfinish = () => { if (this.closing !== anim) return; this.closing = null; this.paint(); if (document.activeElement === document.body) again(); };
  }

  allHtml() {
    const { states } = this.res, teams = [...new Set(this.rows.map(r => r.team))].sort();
    // The name is written into the pilot's longest stretch of each phase, where it fits.
    const wide = (this.host.querySelector('.tp-lane')?.clientWidth || this.host.clientWidth - 220), words = p => {
      const top = new Map();
      for (const g of segments(p)) if (!top.has(g.state) || g.to - g.from > top.get(g.state).to - top.get(g.state).from) top.set(g.state, g);
      const need = g => (10 + 12 * states[g.state].name.length) / wide * (this.T - this.T0), clear = g => !p.events.some(e => e.kind !== 'launch' && e.t > g.from - 4 && e.t < g.from + need(g) + 4);
      return wide < 600 ? '' : [...top.values()].filter(g => g.to - g.from > need(g) + 8 && clear(g) && (this.focus < 0 || this.focus === g.state))
        .map(g => `<span class="tp-word" style="left:${this.x(g.from)}%;color:${ink(states[g.state].color)}">${esc(states[g.state].name)}</span>`).join('');
    };
    const away = p => gaps(p).map(g => `<span class="tp-gap" style="left:${this.x(g.from)}%;width:${(this.x(g.to) - this.x(g.from)).toFixed(3)}%">${(g.to - g.from) / (this.T - this.T0) * wide > 64 ? `<b>${g.ground ? '停在地面' : '没有记录'}</b>` : ''}</span>`).join('')
      + (p.death == null && p.end < this.T - 6 ? `<span class="tp-left" style="left:${this.x(p.end + 1)}%">离开</span>` : '');
    const late = this.rows.some(r => r.p.death != null && r.p.events.some(e => e.kind === 'kill' && e.t > r.p.death + 1));
    const row = r => `<div class="tp-row${r === this.who ? ' is-on' : ''}" data-row="${this.rows.indexOf(r)}"><button type="button" class="tp-name" data-tp="pick" data-i="${this.rows.indexOf(r)}" aria-pressed="${r === this.who}"><span>${esc(r.name)}</span><small>${esc(r.p.plane)}</small></button>
        <div class="tp-lane" style="background-image:${this.strip(r.p)}">${words(r.p)}${away(r.p)}${this.marks(r.p, ['kill', 'death'])}</div></div>`;
    return `<section class="tp-all" aria-label="全部玩家的战术阶段"><div class="tp-legend" role="group" aria-label="只突出一个阶段"><span>只看</span>${states.map((s, i) => `<button type="button" data-tp="focus" data-i="${i}" aria-pressed="${this.focus === i}">${swatch(i)}${esc(s.name)}</button>`).join('')}</div>
      <p class="tp-key"><span><i class="tp-ev is-kill"></i>击落敌机</span><span><i class="tp-ev is-death"></i>被击落</span>${late ? '<span>被击落以后还有菱形，是先前发射的导弹后来才命中</span>' : ''}</p>
      <div class="tp-all-body" data-plot><div class="tp-row is-axis"><span></span>${this.axis()}</div>${teams.map(t => `<${this.h} class="tp-h">队伍 ${t}</${this.h}>${this.rows.filter(r => r.team === t).map(row).join('')}`).join('')}<div class="tp-over"><i class="tp-hair"></i></div></div></section>`;
  }

  // Cursor and readout. `row` is the pilot under the pointer in the 32-pilot view.
  move(t, row = this.who) {
    const { p } = row, { states } = this.res;
    t = Math.round(Math.min(Math.max(t, this.T0), this.T - 1));
    if (row === this.who) this.t = t;
    const k = p.state[t], n = p.num, on = k !== NONE && t >= p.start && t <= p.end;
    const cur = this.host.querySelector('.tp-cursor');
    for (const el of this.host.querySelectorAll('.tp-over')) el.style.setProperty('--at', this.x(t) / 100);
    const read = [];
    if (on) {
      if (n.speed[t] !== 65535) read.push(`时速 ${num(n.speed[t])} 公里`);
      if (n.agl[t] !== 65535) read.push(`离地约 ${num(Math.round(n.agl[t] / 10) * 10)} 米`);
      else if (n.alt[t] !== 65535) read.push(`海拔 ${num(Math.round(n.alt[t] / 10) * 10)} 米`);
      if (n.enemy[t] !== 65535) read.push(`最近的敌人 ${(n.enemy[t] / 10).toFixed(1)} 公里`);
      if (n.threat[t]) read.push(n.threat[t] === 2 ? '有导弹追着，12 秒内到' : '有导弹追着');
    }
    const near = p.events.filter(e => Math.abs(e.t - t) <= 1.5).map(e => ICON[e.kind] + (e.kind === 'launch' ? ' ' + e.w : e.kind === 'kill' ? ' ' + e.to : e.to ? '（' + e.to + '）' : ''));
    const text = on ? states[k].name : p.death != null && t >= p.death ? '已被击落' : t > p.end ? '已离开' : t < p.start ? '还没进场' : n.speed[t] !== 65535 ? '停在地面' : '没有记录';
    this.host.querySelector('.tp-read').innerHTML = `<b>${clock(t)}</b>${on ? swatch(k) : ''}<strong>${esc(text)}</strong>${row !== this.who ? `<em>${esc(row.name)}</em>` : ''}<span>${read.join(' · ')}${near.length ? `<q>${esc(near.slice(0, 2).join('；'))}</q>` : ''}</span>`;
    if (cur) {
      cur.firstElementChild.textContent = clock(t);
      cur.setAttribute('aria-valuenow', this.t);
      if (row === this.who) cur.setAttribute('aria-valuetext', `${clock(t)}，${text}${read.length ? '，' + read.join('，') : ''}${near.length ? '，' + near.join('，') : ''}`);
    }
  }

  // Pointer x → second, measured on the lane so the row names never shift the clock.
  at(e) {
    const lane = e.target.closest?.('[data-plot]')?.querySelector('.tp-lane, .tp-axis');
    if (!lane) return null;
    const r = lane.getBoundingClientRect();
    return e.clientX < r.left - 6 || e.clientX > r.right + 6 ? null : this.T0 + (e.clientX - r.left) / r.width * (this.T - this.T0);
  }
  bind() {
    const { host } = this;
    host.addEventListener('pointermove', e => {
      if (!this.res) return;
      const t = this.at(e), row = e.target.closest?.('[data-row]');
      if (t != null) this.move(t, row ? this.rows[+row.dataset.row] : this.who);
    });
    host.addEventListener('pointerdown', e => { this.touch = e.pointerType !== 'mouse'; });
    host.addEventListener('click', e => {
      const seg = e.target.closest?.('.tp-seg');
      // By touch the first tap on a segment reads it; the time in 每一段的时间 and Enter on the cursor open the replay.
      if (seg && this.touch) {
        const t = this.at(e);
        if (!seg.classList.contains('is-armed')) { e.preventDefault(); host.querySelector('.is-armed')?.classList.remove('is-armed'); seg.classList.add('is-armed'); if (t != null) this.move(t); }
        return;
      }
      const b = e.target.closest?.('[data-tp]');
      if (!b) { const t = this.res && this.at(e); if (t != null && !e.target.closest('a')) this.move(t); return; }
      e.stopPropagation();
      const act = b.dataset.tp;
      if (act === 'start') this.start();
      else if (act === 'cancel') this.stop?.abort();
      else if (act === 'at') { this.move(+b.dataset.t); host.querySelector('.tp-cursor').focus({ preventScroll: true }); }
      else if (act === 'pick') { this.pick(this.rows[+b.dataset.i], false); host.querySelector(`[data-tp="pick"][data-i="${b.dataset.i}"]`)?.focus({ preventScroll: true }); }
      else if (act === 'all' || act === 'focus') {
        if (act === 'all') { this.toggleAll(); return; }
        this.focus = this.focus === +b.dataset.i ? -1 : +b.dataset.i;
        this.paint();
        host.querySelector(act === 'all' ? '[data-tp="all"]' : `[data-tp="focus"][data-i="${b.dataset.i}"]`).focus({ preventScroll: true });
      }
    });
    host.addEventListener('keydown', e => {
      if (!e.target.classList?.contains('tp-cursor')) return;
      const { p } = this.who, by = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, PageDown: -10, PageUp: 10 }[e.key];
      let t = null;
      if (by) t = this.t + by * (e.shiftKey && Math.abs(by) === 1 ? 10 : 1);
      else if (e.key === 'Home') t = p.start;
      else if (e.key === 'End') t = p.end;
      else if (e.key === 'Enter') { window.open(this.link(this.t), '_blank', 'noopener'); return; }
      else return;
      e.preventDefault();
      this.move(Math.min(Math.max(t, p.start), p.end));
    });
  }
}

/**
 * host: the element to fill. opts: { sid, url, viewer, seconds, people: Promise<[{ name, team, me }]>, self: name, reset() }
 * Returns { start(), fromCache() }.
 */
export function mount(host, opts) {
  const panel = new Panel(host, opts);
  panel.bind();
  return panel;
}
