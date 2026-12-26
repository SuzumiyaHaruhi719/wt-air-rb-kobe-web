'use strict';
/* 现在适合排吗: the state of the matchmaking queue per battle rating, computed in the visitor's browser from the
   hourly counts that kobe_engine.js reads (KobeStaticAPI.queue). No download of its own.
   Method (chosen on held-out hours, see _review/hmm/REPORT.md): the average of the same hour on earlier days, moved by
   how far the latest hours are from their own average. A hidden Markov model was tested and forecast worse. */
(function (factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof window !== 'undefined') window.KobeQueue = api;
})(function () {
  const LOW = 33;            // 12.0. Rooms below 12.0 are not collected, so a lower BR would only show its bad rooms.
  const HOUR = 3600, DAY = 24, MIN_ROOMS = 30, MIN_TESTS = 20;
  const STALE = 4 * HOUR;    // by then the latest reading adds next to nothing to the same-hour average
  const EPS = 1e-4;
  const sum = a => { let s = 0; for (const v of a) s += v; return s; };
  const norm = a => { const s = sum(a); return a.map(v => v / s); };
  const logit = p => Math.log(p / (1 - p));
  const expit = x => 1 / (1 + Math.exp(-x));
  const clip = p => Math.min(1 - .002, Math.max(.002, p));

  // counts: write_queue() of sync/home_results.py. For every BR from 12.0 to the cap, by hour: squads 0, 1, 2 and 3 steps
  // below the room top, Σ(squads per room)² for the design effect, rooms.
  function build(counts) {
    if (!counts) return null;
    const { cap, t0, end, cells } = counts, T = cells[0][0].length;
    const table = { cap, t0, T, end, series: new Map(), pool: new Map() };
    cells.forEach((cell, r) => {
      const list = Array.from({ length: T }, (_, t) => {
        const n = cell[0][t] + cell[1][t] + cell[2][t] + cell[3][t];
        // Squads in one room share its top, so counts are scaled to the effective sample size.
        return n ? { x: [0, 1, 2, 3].map(j => cell[j][t] * n / cell[4][t]), n: n * n / cell[4][t], rooms: cell[5][t], w: n } : null;
      });
      // Running totals up to each hour: the forecast is replayed for every known hour, so they are looked up, not re-added.
      const run = [EPS, EPS, EPS, EPS];
      list.upTo = list.map(o => { if (o) o.x.forEach((v, j) => { run[j] += v; }); return run.slice(); });
      const all = [0, 0, 0, 0];
      for (const o of list) if (o) o.x.forEach((v, j) => { all[j] += v / o.n * o.w; });
      if (sum(all)) { table.series.set(LOW + r, list); table.pool.set(LOW + r, norm(all)); }
    });
    return table;
  }

  // Forecast for hour tn + lead from hours <= tn (the last one or two hours are the "latest" reading).
  // `keep`: share of the latest deviation that survives one hour. `same`, `last`: rooms of the wider average mixed in.
  const TUNE = { keep: .8, same: 400, last: 150 };
  const WIDE = 2.1;          // 1.96 covered 91-94 % of held-out hours; the errors come from about 48 replays
  function project(list, tn, lead, recent = [tn]) {
    const mean = norm(list.upTo[tn]);
    const usual = t => {
      const x = mean.map(v => v * TUNE.same);
      for (let u = t - DAY; u >= 0; u -= DAY) if (u <= tn && list[u]) list[u].x.forEach((v, j) => { x[j] += v; });
      return norm(x);
    };
    const now = [0, 0, 0, 0], ref = [0, 0, 0, 0];
    let n = 0;
    for (const t of recent) if (list[t]) { const u = usual(t); list[t].x.forEach((v, j) => { now[j] += v; ref[j] += u[j] * list[t].n; }); n += list[t].n; }
    const later = usual(tn + lead);
    if (!n) return later;
    const base = norm(ref), seen = norm(now.map((v, j) => v + TUNE.last * base[j])), w = TUNE.keep ** lead;
    const l = later.map((v, j) => Math.log(Math.max(EPS, v)) + w * (Math.log(Math.max(EPS, seen[j])) - Math.log(Math.max(EPS, base[j]))));
    const m = Math.max(...l);
    return norm(l.map(v => Math.exp(v - m)));
  }
  // The same forecast replayed on hours that are already known: its real error is the width of the interval.
  function replay(list, lead, share, last) {
    const err = [];
    for (let t = DAY - 1; t + lead <= last; t++) {
      const o = list[t + lead];
      if (o && list[t] && o.rooms >= MIN_ROOMS) err.push(logit(clip(share(norm(o.x)))) - logit(clip(share(project(list, t, lead)))));
    }
    return { n: err.length, rmse: err.length ? Math.sqrt(sum(err.map(e => e * e)) / err.length) : Infinity };
  }
  function range(p, rmse) {
    const l = logit(clip(p));
    return { p, lo: p <= .002 ? 0 : expit(l - WIDE * rmse), hi: expit(l + WIDE * rmse) };
  }

  // Highest step this BR really gets in this pool. 14.7 for example has no aircraft now, so 13.7 cannot be pulled a full 1.0.
  function worstStep(table, rank) {
    const pool = table.pool.get(rank);
    for (let step = Math.min(3, table.cap - rank); step > 0; step--) if (pool?.[step] >= .01) return step;
    return 0;
  }
  // 不坐牢, the site's own definition: top of the room, or one step below a top that is not the cap.
  const comfy = (table, rank) => mix => mix[0] + (rank + 1 < table.cap ? mix[1] : 0);

  function clock(table, nowSec) {
    const now = Math.max(nowSec, table.end), age = now - table.end, tn = table.T - 2; // the last hour is still filling
    return { now, age, tn, lead: Math.max(1, Math.floor(now / HOUR) - table.t0 - tn), recent: [tn, tn + 1] };
  }
  function estimate(table, rank, at, share) {
    const list = table.series.get(rank), test = replay(list, at.lead, share, at.tn);
    return { ...range(share(project(list, at.tn, at.lead, at.recent)), test.rmse), tests: test.n };
  }

  function read(table, rank, nowSec) {
    if (!table) return { status: 'none' };
    if (rank < LOW) return { status: 'low', rank };
    const at = clock(table, nowSec), list = table.series.get(rank), base = { rank, age: at.age, end: table.end, cap: table.cap };
    if (rank >= table.cap) return { ...base, status: 'cap' };
    if (table.T < DAY + MIN_TESTS + 4) return { ...base, status: 'young', hours: table.T };
    if (!list) return { ...base, status: 'thin', rooms: 0 };
    const step = worstStep(table, rank), share = mix => sum(mix.slice(step)), usual = share(table.pool.get(rank));
    const rooms = sum(at.recent.map(t => list[t]?.rooms || 0));
    const past = [];
    for (let t = Math.max(0, table.T - DAY); t < table.T; t++) {
      const o = list[t];
      past.push({ hour: table.t0 + t, rooms: o?.rooms || 0, n: o?.n || 0, p: o ? share(norm(o.x)) : null });
    }
    const tn = at.tn, first = at.lead, next = [];
    for (let k = first; k < first + 7; k++) {
      const test = replay(list, Math.min(k, DAY - 1), share, tn);
      if (test.n >= MIN_TESTS) next.push({ hour: table.t0 + tn + k, ...range(share(project(list, tn, k, at.recent)), test.rmse) });
    }
    const out = { ...base, step, room: rank + step, full: step === 3 || rank + step === table.cap, usual, rooms, past, next, from: (table.t0 + tn) * HOUR,
      mix: project(list, tn, at.lead, at.recent), lead: at.lead };
    if (at.age > STALE) return { ...out, status: 'stale' };
    if (rooms < MIN_ROOMS || !next.length) return { ...out, status: 'thin' };
    const now = estimate(table, rank, at, share);
    const verdict = now.lo > usual ? 'worse' : now.hi < usual ? 'better' : 'same';
    return { ...out, status: 'ok', now, verdict };
  }

  // Neighbouring BRs on one common measure. Compared with the reader's own BR: "better" needs an interval of the difference clear of 0.
  function nearby(table, rank, nowSec) {
    if (!table || rank < LOW) return [];
    const at = clock(table, nowSec);
    if (at.age > STALE || table.T < DAY + 4) return [];
    const rows = [];
    for (let r = rank - 3; r <= rank + 3; r++) {
      const list = table.series.get(r);
      if (r < LOW || r >= table.cap || !list) continue;
      const rooms = sum(at.recent.map(t => list[t]?.rooms || 0)), est = estimate(table, r, at, comfy(table, r));
      if (rooms >= MIN_ROOMS && est.tests >= MIN_TESTS) rows.push({ rank: r, rooms, ...est });
    }
    const own = rows.find(row => row.rank === rank), half = row => (row.hi - row.lo) / 2;
    for (const row of rows) {
      const d = own ? row.p - own.p : 0, error = own ? Math.hypot(half(row), half(own)) : 0;
      row.versus = !own ? '' : row === own ? 'own' : Math.abs(d) <= error ? 'same' : d > 0 ? 'better' : 'worse';
    }
    const best = rows.reduce((a, b) => (!a || b.p > a.p ? b : a), null);
    if (best) for (const row of rows) row.lead = row === best || best.p - row.p <= Math.hypot(half(row), half(best));
    return rows;
  }

  // ── View ── ctx: { br, ui, esc, icon, hourOf(sec) -> 'HH:00', term(key,label), active }
  const pct = v => v > 0 && v < .005 ? '<1%' : Math.round(v * 100) + '%';
  const span = r => pct(r.lo) === pct(r.hi) ? pct(r.p) : pct(r.lo) + '–' + pct(r.hi);
  const ago = sec => {
    const m = Math.max(1, Math.round(sec / 60)), h = Math.floor(m / 60);
    return h >= 48 ? Math.floor(h / 24) + ' 天' : h ? h + ' 小时' + (m % 60 ? ' ' + m % 60 + ' 分钟' : '') : m + ' 分钟';
  };
  const num = v => Number(v).toLocaleString('en-US');
  const WORD = { better: '比平时好', worse: '比平时差', same: '和平时差不多' };
  const chance = (q, br) => q.full ? '被拉满' : `进 ${br(q.room)} 房`;

  function headline(q, ctx) {
    const { br } = ctx, own = br(q.rank);
    if (q.status === 'ok') return {
      title: `现在排 ${own}：约 <em>${pct(q.now.p)}</em> ${chance(q, br)}，<span class="is-${q.verdict}">${WORD[q.verdict]}</span>`,
      note: `估计区间 ${span(q.now)}，平时 ${pct(q.usual)}。依据 ${ago(q.age)}前为止的 ${num(q.rooms)} 局`,
    };
    if (q.status === 'stale') return {
      title: `现在排 ${own}：数据太旧，不知道`,
      note: `最新一局是 ${ago(q.age)}前开的。${q.next.length ? `往常这个时段约 ${pct(q.next[0].p)} ${chance(q, br)}` : ''}`,
    };
    if (q.status === 'low') return { title: `${own} 现在适不适合排，不知道`, note: '采集只收最高 12.0 以上的房间，低房没有入库，算出来会偏高' };
    if (q.status === 'young') return { title: `现在排 ${own}：这个分房池刚开始，不知道`, note: `才有 ${q.hours} 小时的对局，满两天后才有“平时”可以比` };
    if (q.status === 'thin') return { title: `现在排 ${own}：最近不到 ${MIN_ROOMS} 局，不知道`, note: `最近一两个小时只有 ${num(q.rooms)} 局，不下结论` };
    return null;
  }

  // One observed line for the past day, one dashed estimate, the BR's usual level as a rule. Drawn at real pixel width.
  function chart(q, ctx, W, H, mini) {
    const past = q.past.filter(d => d.p != null && d.rooms >= MIN_ROOMS), next = q.next, all = [...past, ...next];
    if (past.length < 3) return '';
    const left = mini ? 1 : 38, right = mini ? 4 : 12, top = mini ? 4 : 18, bottom = mini ? 4 : 24;
    const x0 = q.past[0].hour, x1 = Math.max(...all.map(d => d.hour));
    const peak = Math.max(q.usual, ...past.map(d => d.p), ...next.map(d => mini ? d.p : d.hi)), dip = Math.min(q.usual, ...past.map(d => d.p), ...next.map(d => mini ? d.p : d.lo));
    // Few rooms get their own scale from 0; a high share is drawn on a cut axis whose ends are labelled.
    const step = [.02, .05, .1, .2].find(v => (peak - (dip < .5 ? 0 : dip)) / v <= 4) || .25;
    const hi = Math.min(1, Math.ceil((peak + 1e-9) / step) * step), lo = dip < .5 ? 0 : Math.floor(dip / step) * step;
    const x = h => left + (h - x0) / (x1 - x0) * (W - left - right), y = v => top + (hi - v) / (hi - lo || 1) * (H - top - bottom);
    const path = list => list.map((d, i) => (i && list[i - 1].hour >= d.hour - 1 ? 'L' : 'M') + x(d.hour).toFixed(1) + ' ' + y(d.p).toFixed(1)).join('');
    const area = next.length > 1 ? 'M' + next.map(d => x(d.hour).toFixed(1) + ' ' + y(Math.min(hi, d.hi)).toFixed(1)).join('L') + 'L' + next.slice().reverse().map(d => x(d.hour).toFixed(1) + ' ' + y(Math.max(lo, d.lo)).toFixed(1)).join('L') + 'Z' : '';
    const usual = `<line class="q-usual" x1="${left}" x2="${W - right}" y1="${y(q.usual).toFixed(1)}" y2="${y(q.usual).toFixed(1)}"/>`;
    const marks = `${area ? `<path class="q-band" d="${area}"/>` : ''}${usual}<path class="q-line" d="${path(past)}"/><path class="q-next" d="${path(next)}"/>${next.length && q.status === 'ok' ? `<circle class="q-now" cx="${x(next[0].hour).toFixed(1)}" cy="${y(next[0].p).toFixed(1)}" r="${mini ? 3 : 4.5}"/>` : ''}`;
    if (mini) return `<svg class="q-chart is-mini" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" aria-hidden="true">${marks}</svg>`;
    const ticks = []; for (let v = lo; v <= hi + 1e-9; v += step) ticks.push(v);
    const every = W < 420 ? 6 : W < 640 ? 4 : 3, hours = []; for (let h = x0; h <= x1; h++) if ((h - x0) % every === 0) hours.push(h);
    return `<svg class="q-chart" data-x0="${x0}" data-x1="${x1}" data-lo="${lo}" data-hi="${hi}" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${ctx.esc(`最近 24 小时每小时${chance(q, ctx.br)}的比例，和接下来几小时的估计。数值见下面的逐小时表`)}">
      ${ticks.map(v => `<line class="q-grid" x1="${left}" x2="${W - right}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}"/><text x="${left - 6}" y="${(y(v) + 4).toFixed(1)}" text-anchor="end">${Math.round(v * 100)}%</text>`).join('')}
      ${hours.map(h => `<text x="${x(h).toFixed(1)}" y="${H - 6}" text-anchor="${h === x0 ? 'start' : 'middle'}">${ctx.hourOf(h * HOUR).slice(0, 2)}</text>`).join('')}
      ${marks}${q.status === 'ok' ? `<text class="q-here" x="${x(next[0].hour).toFixed(1)}" y="${(y(Math.min(hi, next[0].hi)) - 5).toFixed(1)}" text-anchor="middle">现在</text>` : ''}<g class="q-cursor" hidden><line y1="${top}" y2="${H - bottom}"/><circle r="4"/></g></svg>`;
  }
  function hoursTable(q, ctx, open) {
    const row = (d, tail) => `<tr><td>${ctx.hourOf(d.hour * HOUR)}</td><td>${pct(d.p)}</td><td>${tail}</td></tr>`;
    return `<details class="queue__table ui-fold"${open ? ' open' : ''}><summary>逐小时数字${ctx.icon('down')}</summary><table><thead><tr><th>时段</th><th>${chance(q, ctx.br)}</th><th>依据</th></tr></thead><tbody>${
      q.past.filter(d => d.p != null && d.rooms >= MIN_ROOMS).map(d => row(d, num(d.rooms) + ' 局')).join('')}${q.next.map(d => row(d, '估计 ' + span(d))).join('')}</tbody></table></details>`;
  }

  function nearbyTitle(q, rows, ctx) {
    const { br } = ctx, lead = rows.filter(r => r.lead).sort((a, b) => b.p - a.p), own = rows.find(r => r.rank === q.rank);
    const names = lead.map(r => br(r.rank)).join('、');
    if (own?.lead) return lead.length === 1 ? `${br(q.rank)} 就是附近最不容易坐牢的` : `${names} 差不多，都是附近最好排的`;
    if (!own) return `附近最不容易坐牢的是 ${names}`;
    const low = pct(lead.at(-1).p), high = pct(lead[0].p);
    return `${names} ${lead.length > 1 ? '都' : ''}更好排：${low === high ? '约 ' + high : low + '–' + high} 不坐牢，${br(q.rank)} 约 ${pct(own.p)}`;
  }
  function nearbyHtml(q, rows, ctx) {
    if (rows.length < 2) return '';
    const TEXT = { own: '你选的', same: '差不多', better: '更好排', worse: '更难排', '': '' };
    return `<section class="queue__near"><h3>${nearbyTitle(q, rows, ctx)}</h3><div class="queue__rows">${rows.slice().reverse().map(r =>
      `<button type="button" class="queue__row${r.versus === 'own' ? ' is-own' : ''}" data-pop="${r.rank}" title="按 ${ctx.br(r.rank)} 查全阵营"><b>${ctx.br(r.rank)}</b><span>${ctx.ui.intervalHtml({ value: r.p, lo: r.lo, hi: r.hi, max: 1, tone: r.versus === 'better' ? 'pos' : r.versus === 'worse' ? 'neg' : '', label: '现在不坐牢，估计' })}</span><strong>${pct(r.p)}</strong><small class="is-${r.versus || 'none'}">${TEXT[r.versus]}</small></button>`).join('')}</div>
      <p class="hint">不坐牢：当大班长，或只高一档又没撞顶。点一行查这个权重的组合。</p></section>`;
  }

  // mount(host, …) redraws in place. Whatever the state, the closed strip keeps the same height.
  function mount(host, table, rank, now, ctx) {
    const q = read(table, rank, now), text = headline(q, ctx);
    if (!text) { host.hidden = true; host.innerHTML = ''; return q; }
    const rows = nearby(table, rank, now), open = Boolean(host.querySelector('.queue')?.open), hours = Boolean(host.querySelector('.queue__table')?.open), series = Boolean(q.past);
    const body = series || rows.length > 1, mini = series ? chart(q, ctx, 216, 40, true) : '';
    const head = `<span class="queue__say"><b>${text.title}</b><small>${text.note}</small></span>${mini ? `<span class="queue__spark">${mini}</span>` : ''}`;
    host.hidden = false;
    if (!body) { host.innerHTML = `<div class="queue"><div class="queue__head">${head}</div></div>`; return q; }
    const why = q.step && !q.full ? `${ctx.br(rank)} 现在不会被拉满：${ctx.br(rank + 3)} 没有出场的飞机，最高进 ${ctx.br(q.room)} 房。` : '';
    host.innerHTML = `<details class="queue ui-fold"${open ? ' open' : ''}><summary class="queue__head">${head}<span class="queue__more">${[series && '走势', rows.length > 1 && '别的权重'].filter(Boolean).join('和')}${ctx.icon('down')}</span></summary>
      <div class="queue__body">${series ? `<section class="queue__trend"><h3>${q.full ? `被拉满（进 ${ctx.br(q.room)} 房）` : chance(q, ctx.br)}的比例，最近一天和接下来几小时</h3>
        <p class="queue__key"><span><i class="q-key-line"></i>每小时实测</span><span><i class="q-key-next"></i>估计和区间</span><span><i class="q-key-usual"></i>平时 ${pct(q.usual)}</span><span data-cut hidden>纵轴不从 0 开始</span></p>
        <div class="queue__plot"></div>${hoursTable(q, ctx, hours)}</section>` : ''}${nearbyHtml(q, rows, ctx)}
        <p class="hint queue__how">${why}平时是这个分房池里 ${ctx.br(rank)} 的平均。估计看往日同一时段和最近一小时，不分国家、机型和人数。<a href="#data" data-queue-doc>系统会针对我吗</a></p></div></details>`;
    const plot = host.querySelector('.queue__plot');
    if (plot) {
      let width = 0;
      const draw = () => {
        const W = Math.round(plot.clientWidth);
        if (!W || W === width) return;
        width = W;
        plot.innerHTML = chart(q, ctx, W, W < 420 ? 180 : 208, false) + '<output class="queue__tip" hidden></output>';
        host.querySelector('[data-cut]').hidden = !(Number(plot.querySelector('svg')?.dataset.lo) > 0);
      };
      draw();
      if (typeof ResizeObserver !== 'undefined') { mount.watch?.disconnect(); (mount.watch = new ResizeObserver(draw)).observe(plot); }
      hover(plot, q, ctx);
    }
    return q;
  }
  function hover(plot, q, ctx) {
    const points = [...q.past.filter(d => d.p != null && d.rooms >= MIN_ROOMS), ...q.next];
    const hide = () => { const c = plot.querySelector('.q-cursor'), t = plot.querySelector('.queue__tip'); if (c) c.setAttribute('hidden', ''); if (t) t.hidden = true; };
    plot.addEventListener('pointermove', event => {
      const svg = plot.querySelector('svg'), tip = plot.querySelector('.queue__tip'), cursor = plot.querySelector('.q-cursor');
      if (!svg || !cursor) return;
      const box = svg.getBoundingClientRect(), W = box.width, H = box.height;
      const [x0, x1, lo, hi] = ['x0', 'x1', 'lo', 'hi'].map(key => Number(svg.dataset[key]));
      const at = x0 + (event.clientX - box.left - 38) / (W - 50) * (x1 - x0);
      // Where the filling hour and the estimate share a place, the measured point wins.
      const d = points.reduce((a, b) => Math.abs(b.hour - at) < Math.abs(a.hour - at) ? b : a), px = 38 + (d.hour - x0) / (x1 - x0) * (W - 50);
      cursor.removeAttribute('hidden');
      cursor.querySelector('line').setAttribute('x1', px); cursor.querySelector('line').setAttribute('x2', px);
      cursor.querySelector('circle').setAttribute('cx', px); cursor.querySelector('circle').setAttribute('cy', 18 + (hi - d.p) / (hi - lo || 1) * (H - 42));
      tip.hidden = false;
      tip.innerHTML = `<b>${pct(d.p)}</b> ${ctx.hourOf(d.hour * HOUR)}<small>${d.lo == null ? '实测 ' + num(d.rooms) + ' 局' : '估计，区间 ' + span(d)}</small>`;
      tip.style.left = Math.max(0, Math.min(W - tip.offsetWidth, px - tip.offsetWidth / 2)) + 'px';
    });
    plot.addEventListener('pointerleave', hide);
  }

  // ── 系统会针对我吗 ── a finished study, not live data: every number is from _review/hmm/REPORT.md (2.63, 2026-12-16 to 12-21).
  // [claim, difference in points, low, high, matches after the event, verdict]
  const STUDY = {
    pilots: 61919, pairs: 985755, floor: .3,
    rows: [
      ['刚被拉满，下一局又被拉满', .60, .40, .81, 276614, '高一点点'],
      ['连着两局拉满，第三局还拉满', .41, -.03, .85, 35257, '看不出差别'],
      ['连胜 3 局以上，更容易被拉满', .12, -.11, .35, 133548, '看不出差别'],
      ['连败 3 局以上，更容易当大班长', -.04, -.24, .15, 123374, '看不出差别'],
      ['拉满后换架飞机，下一局就不拉满', -.01, -1.63, 1.61, 2860, '看不出，样本少'],
    ],
  };
  function memoryHtml(ctx) {
    const max = 2, at = v => (50 + v / max * 50).toFixed(2), sign = v => (v >= .05 ? '+' : v <= -.05 ? '−' : '') + Math.abs(v).toFixed(1);
    return `<h2>系统会针对我吗</h2>
      <p>没看出来。上一局的结果几乎不影响下一局进什么房。换个时段差几个百分点，换个权重能差几十个。</p>
      <div class="memory" role="table" aria-label="几种常见说法的检验，单位是百分点">
        <div class="memory__head" role="row"><span role="columnheader">常见说法</span><span class="memory__axis" role="columnheader"><i>−2</i><i>和队列平均一样</i><i>+2 百分点</i></span><span role="columnheader">实测差多少</span></div>
        ${STUDY.rows.map(([claim, d, lo, hi, n, verdict]) => `<div class="memory__row" role="row"><span role="cell">${claim}<small>${num(n)} 局</small></span>
          <span class="memory__plot" role="cell" aria-label="95% 区间 ${sign(lo)} 到 ${sign(hi)}"><i class="memory__zero"></i><i class="memory__range" style="left:${at(lo)}%;width:${((hi - lo) / max * 50).toFixed(2)}%"></i><i class="memory__dot" style="left:${at(d)}%"></i></span>
          <span role="cell"><b>${sign(d)}</b><small>${verdict}</small></span></div>`).join('')}
      </div>
      <p class="hint">和同一时刻、同权重、同国家的其他单排玩家比。2.63，12/16 到 12/21，${num(STUDY.pairs)} 对连续对局。</p>
      <ul class="plain"><li><b>那 0.6 也不像在针对你。</b>往后数到第六局都差不多高，更像服务器之类的固定差异。</li>
        <li><b>连着被拉满本来就常见。</b>13.3 大约三局有一局拉满，打 20 局约有 41% 的机会碰上三连。</li>
        <li><b>改规则的影响大得多。</b>12/18 调整后，14.0 被拉满从 30% 降到 8%，13.7 从 28% 降到 0。</li></ul>
      <details class="explain ui-fold queue__method"><summary>${ctx.icon('down')}怎么检验的</summary>
        <p>色带是 95% 区间。连续两局指同一人、同权重、开局相隔 40 分钟以内；对照是前后 30 分钟内同权重的其他单排，按国家修正。用了公开档案的四分之一，${num(STUDY.pilots)} 名飞行员。前四项能测出 0.3 到 0.6 个百分点的差别，换机型只能测出 2.3 以上。把同一段游玩的先后顺序打乱再比，“连着拉满”是预期的 1.001 倍（0.997 到 1.005）。</p>
        <p>组队高出 4.4 个百分点，但队友和国家没变，不能当成系统记仇；打乱后是 0.995 倍（0.973 到 1.017）。公开数据没有服务器和排队时长。地图、队友和对手的水平没有检验。</p>
        <p>“现在适合排吗”试过五种算法，都提前两小时估计。现在用的平均差 2.9 个百分点，最准；隐马尔可夫模型差 3.3，没有采用。</p></details>`;
  }

  return { mount, memoryHtml, STUDY, headline, chart, ago, LOW, HOUR, STALE, MIN_ROOMS, build, project, replay, worstStep, comfy, read, nearby, clock };
});
