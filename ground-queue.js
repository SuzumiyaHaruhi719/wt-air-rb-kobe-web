// 「科比队列」 of 陆战 and of 空战 below 12.0: choose a vehicle and see every squad of its nation at a BR (data: avoid/,
// written by sync/ground_avoid.py and sync/ground_squads.py, for 空战 by sync/air_squads.py). One page for both: openQueue,
// and what differs is said once per mode (GROUND, LOW: files, vehicles, picker, metrics, words). The table, its rows and
// the open row are those of 空战 吃肉 (comboRow in app.js); 会进什么房 and the ranking of countries below it are kd-all.js.
// app.js imports this file for 陆战 吃肉 and for 空战 below 12.0, and ground-avoid.js takes the vehicle picker from it.
// Without the data the page stays what kd-all.js draws.
import { NATIONS, MIN, pct, brText, rankOf, brOf, when } from './kd-data.js?v=ia-2';

const PAGE = 12;
export const KINDS = { '': '全部', tank: '坦克', spaa: '防空', plane: '飞机', heli: '直升机' };
const SIZES = ['', '单排', '双排', '三排', '四排'];
const clip = p => Math.min(.995, Math.max(.005, p));
const share = x => 1 / (1 + Math.exp(-x));
const logit = p => Math.log(p / (1 - p));
/** 0.31 → 10 局约 3 局. */
export const games = p => {
  const t = Math.round(20 * p) / 2;
  return p < .025 ? '10 局不到半局' : t >= 10 ? '几乎每局' : '10 局' + (t < 1 ? '约半局' : '约 ' + Math.floor(t) + ' 局' + (t % 1 ? '半' : ''));
};

// ── Engine ── no page needed. squads: one squads_ file; code: a squad's nations (1..10), one base 11 digit each.
export const decode = code => { const out = []; for (; code; code = Math.floor(code / 11)) out.push(code % 11); return out; };
/** The chance of a squad with this lift: the solo chance of each hour moved by it, weighted by how many squads that hour had. */
export function predict(hours, lift, column, hour = null) {
  let sum = 0, weight = 0;
  for (const [h, row] of hours.entries()) {
    if (hour != null && h !== hour) continue;
    const w = hour != null ? 1 : row[0];
    sum += w * share(logit(clip(row[column])) + lift);
    weight += w;
  }
  return weight ? sum / weight : 0;
}
/** 前后两段: the rules of 空战 (kobe_engine.js). */
function stability(halves, n, width, solo) {
  const [a, b] = halves;
  if (n < 15) return ['thin', '样本偏浅'];
  if (Math.min(a.n, b.n) < 8) return ['risk', '半段样本不足'];
  if (Math.abs(a.rate - b.rate) > .2) return ['risk', '前后段波动 > 20 pp'];
  if (!solo && (a.rate - a.baseline) * (b.rate - b.baseline) < 0) return ['risk', '相对基线反向'];
  if (n < MIN) return ['risk', '有效样本偏浅'];
  if (width > .35) return ['risk', '置信区间较宽'];
  return ['stable', '跨时段稳定'];
}
/** One line of the file as a row of the table (also used by board.js). goal: 'top' (nobody above you), 'free' (nobody 1.0
 *  above you) or 'kobe' (空战 科比率: the lines of sync/air_squads.py carry it behind the figures of the ground files). */
export function figures(squads, line, goal, hour, wilson) {
  const [code, top, , , full, liftTop, liftFull] = line, nations = decode(code), n = line[1] + line[2] + line[3] + line[4];
  const free = goal === 'free', kobe = goal === 'kobe', hits = free ? n - full : kobe ? line[13] : top, range = wilson(hits, n);
  const model = free ? 1 - predict(squads.hours, liftFull, 2, hour) : kobe ? predict(squads.hours, line[14], 3, hour) : predict(squads.hours, liftTop, 1, hour);
  const [n1, k1, e1, n2, k2, e2] = line.slice(kobe ? 15 : 7);
  const halves = [[n1, k1, e1], [n2, k2, e2]].map(([count, got, expected]) => ({ n: count, hits: got, rate: count ? got / count : 0, baseline: count ? expected / count : 0 }));
  const [stable, reason] = stability(halves, n, range.hi - range.lo, nations.length === 1);
  return { code, nations, k: nations.length, model, actual: n ? hits / n : 0, wilson: [range.lo, range.hi], n, sessions: n, n_eff: n, hits, halves, stability: stable, reason,
    top: top / Math.max(1, n), free: 1 - full / Math.max(1, n), meat: (line[13] || 0) / Math.max(1, n), rooms: [line[1], line[2], line[3], line[4]] };
}
const eventOf = goal => (goal === 'top' ? 'm0' : goal); // as app.js names it (versusSolo, comboRow)
/** Every squad you can be part of, best first; those with few battles after the others.
 *  o: { nation: 1..10, size: 'all'|'1'..'4'|'max2'|'max3', mates: [1..10], hour: UTC hour or null, goal, min, sort, wilson } */
export function rank(squads, o) {
  const fits = k => o.size === 'all' || (o.size.startsWith('max') ? k <= +o.size.slice(3) : k === +o.size);
  const line = squads.squads.find(r => r[0] === o.nation), solo = line ? figures(squads, line, o.goal, o.hour, o.wilson) : null;
  const rows = squads.squads.filter(r => {
    const rest = decode(r[0]), at = rest.indexOf(o.nation);
    if (at < 0 || !fits(rest.length)) return false;
    rest.splice(at, 1);
    return o.mates.every(mate => { const i = rest.indexOf(mate); if (i >= 0) rest.splice(i, 1); return i >= 0; });
  }).map(r => figures(squads, r, o.goal, o.hour, o.wilson)).filter(r => r.n >= (o.min || 1));
  for (const r of rows) {
    r.solo = solo && { [eventOf(o.goal)]: solo.model };
    r.score = o.sort === 'lower' ? Math.min(r.model, r.wilson[0]) : r.model;
  }
  rows.sort((a, b) => (b.n >= MIN) - (a.n >= MIN) || b.score - a.score || b.n - a.n);
  return { rows, solo };
}

// ── The vehicles ── index.units: [number, name in the game, BR rank, tank|spaa|plane|heli, nation]
export const unitList = (index, name) => index.units.filter(u => NATIONS.includes(u[4])).map(([u, id, r, kind, land]) => ({ u, id, rank: r, br: brOf(r), kind, land, name: name(id) }));
/** How often each vehicle was across the table at one BR, all nations: an avoid_ file. */
export const frequency = file => new Map([...(file?.hits.all || [])].map(([u, ...n]) => [u, n.flat().reduce((a, b) => a + b, 0)])); // rows of the file, or the Map ground-avoid.js keeps
const driven = u => !u.name.includes('雷达车'); // comes along with a launcher: never the one offered
const closest = (list, want) => list.reduce((a, b) => (Math.abs(b - want) < Math.abs(a - want) ? b : a));

/** 「我开什么」: the card of picker.js over every ground vehicle. Choosing one is data-pick="unit" (app.js). */
export function unitPicker(ctx) {
  const { esc, nation } = ctx;
  return (units, rank, chosen, met) => window.KobePicker.card({
    field: 'unit', side: 'ground', label: '我开什么', recent: true, rank, met, empty: { title: '选你开的载具' },
    chosen: chosen && { ...chosen, br: brText(chosen.br) },
    items: () => units.map(u => ({ ...u, br: brText(u.br), groupBr: brText(u.br), key: u.u })),
    nations: NATIONS.map(tag => [tag, nation(tag)?.name || '国家不明']), kinds: KINDS,
    attrs: u => `data-pick="unit" data-id="${esc(u.id)}" data-rank="${u.rank}" data-land="${u.land}"`,
  });
}
// ── The two modes ── what openQueue asks for that differs between 陆战 and 空战 below 12.0.
/** A metric, under the value state.goal holds for it; '' is the one chosen first. goal: as figures() counts it. */
const metric = (goal, name, done, phrase, rate, verb, alone, hint) => ({ goal, name, done, phrase, rate, verb, alone, hint });
const BOTTOM = '全场没人比你们权重高。';

export const GROUND = ctx => {
  const chrome = () => window.KobeSiteChrome, picker = unitPicker(ctx), files = new Map();
  let D = null;
  const names = () => import('./squadron-data.js?v=ia-7').then(async x => { await x.unitNames(); return x; });
  return {
    label: '你带的最高权重', top: ranks => ranks.at(-1), brs: ranks => ranks.map(brOf), button: m => m.name,
    metrics: {
      '': metric('top', '当班长', '当班长', '容易当班长', '当班长率', '你们最大', '你最大', BOTTOM),
      free: metric('free', '不被拉满', '不被拉满', '不容易被拉满', '不被拉满率', '不被拉满', '不被拉满', '全场最高比你们高不到 1.0。'),
    },
    async ask(fresh, known) {
      const got = await chrome().readPagesMeta(fresh ? { forceFresh: true } : {});
      if (!got?.meta?.gavoid) return null;
      const next = await chrome().net.fetchJson('./avoid/index.json?t=' + Math.floor(Date.now() / 60000), { init: { cache: 'no-store' } });
      if (next?.v !== 1 || next.kind !== 'avoid' || !next.squads) return null;
      if (next.asof !== known?.asof) files.clear();
      return next;
    },
    read(at) {
      if (!files.has(at)) {
        const job = chrome().net.fetchJson('./avoid/' + at);
        files.set(at, job);
        job.catch(() => files.delete(at));
      }
      return files.get(at);
    },
    /** Everything that does not wait for another answer, asked for at once. */
    prepare() {
      const known = D || names();
      if (known !== D) known.catch(() => {});
      ctx.table('ground', 'all').catch(() => {});
      return known;
    },
    units: (index, found) => { D = found; return unitList(index, id => D.unit(id).name); },
    met: (r, { index, file }) => (index.ranks[r] ? file(() => index.ranks[r]).then(frequency) : Promise.resolve(new Map())),
    async usual(ranks) {
      try {
        const rows = (await ctx.table('ground', 'all')).rows.filter(r => r.br && !r.nation);
        return closest(ranks, rankOf(rows.reduce((a, b) => (b.n > a.n ? b : a)).br));
      } catch { return closest(ranks, 33); } // 吃肉 has no figures: 12.0
    },
    picker: (shown, metAt) => picker(shown.units, shown.r, shown.unit, metAt),
    games: index => index.games.all, side: '陆战',
    facts: row => [['当班长（实测）', row.top], ['不被拉满（实测）', row.free]],
    first: ' 你们是班长', halves: () => '前后两段当班长',
    how: '看队里最高权重的那辆车，飞机、直升机也按陆战权重。全场没人比你们高，就是班长。',
    share: { side: '陆战', what: '陆战分房', battle: 'ground' }, foot: () => '全场没人比你们权重高，就是班长。',
  };
};

/** 空战 below 12.0: the squads of sync/air_squads.py, the aircraft of kd/ and the card of 空战 (both in app.js). */
export const LOW = ctx => ({
  label: '小队最高权重', top: () => 43, brs: () => ctx.airBRs(), button: m => m.rate, // one list of BRs up to the top
  metrics: {
    '': metric('kobe', '科比', '吃肉', '容易吃肉', '科比率', '有肉吃', '有肉吃', '对面 4 架以上低 0.7 到 1.0。'),
    top: metric('top', '大班长', '当大班长', '容易当大班长', '大班长率', '你们最大', '你最大', BOTTOM),
  },
  ask: async (fresh, known) => (await ctx.low(fresh || Boolean(known)))?.index || null,
  read: async at => (await ctx.low()).file(at),
  prepare() { const job = ctx.lowPlanes(); job.catch(() => {}); return job; },
  units: (index, planes) => planes || [],
  met: (r, { units }) => Promise.resolve(new Map(units.filter(u => u.rank === r).map(u => [u.u, u.n]))),
  async usual(ranks) {
    try {
      const rows = (await ctx.table('air', 'all')).rows.filter(r => r.br && r.br < 12 && !r.nation);
      return closest(ranks, rankOf(rows.reduce((a, b) => (b.n > a.n ? b : a)).br));
    } catch { return ranks.at(-1); }
  },
  picker: shown => ctx.aircraftCard(shown.unit),
  games: index => index.games, side: '空战',
  facts: row => [['科比率（实测）', row.meat], ['大班长率（实测）', row.top]],
  first: ' 你们最大', halves: m => '前后两段' + m.rate,
  how: '对面 4 架以上比你们低 0.7 到 1.0，就有肉吃。没人比你们高，就是大班长。',
  share: { side: '空战', what: '分房分析', battle: 'low' },
  foot: m => (m.goal === 'kobe' ? '对面 4 架以上比你们低 0.7 到 1.0，就有肉吃。' : '全场没人比你们权重高，就是大班长。'),
});

// ── The page ──────────────────────────────────────────────────────────────────────────────────
export const openGroundQueue = ctx => openQueue(ctx, GROUND(ctx));
export const openLowQueue = ctx => openQueue(ctx, LOW(ctx));
function openQueue(ctx, mode) {
  const { esc, icon, ui, art, flag, nation, country, segments, control, select, state, kd } = ctx;
  const chrome = () => window.KobeSiteChrome;
  const landName = tag => nation(tag)?.name || '国家不明', shortLand = tag => nation(tag).short;
  let index = null, readAt = 0, shown = null, missing = false;

  let asking = null; // the page and warm() share one question
  const open = fresh => (index && !fresh && Date.now() - readAt < 600000 ? Promise.resolve(index) : (asking ||= ask(fresh).finally(() => { asking = null; })));
  async function ask(fresh) {
    try {
      const next = await mode.ask(fresh, index);
      if (!next) return null;
      readAt = Date.now();
      return (index = next);
    } catch (problem) {
      if (index) return index; // an old answer is better than none
      if (problem.kobeFatal) return null;
      throw problem;
    }
  }
  /** One file of the index, or null when nobody has been seen there. Published anew while reading: once more. */
  async function file(name, again = true) {
    if (!name()) return null;
    try { return await mode.read(name()); } catch (problem) {
      if (!again || !problem.kobeFatal) throw problem;
      await open(true);
      return file(name, false);
    }
  }

  /** The vehicle of one nation (or any) most met at this BR, or the nearest below it. A tank before the rest. */
  function commonest(units, freq, r, land, kind = 'tank') {
    const list = units.filter(u => u.rank <= r && (!land || u.land === land) && driven(u)), rate = u => freq.get(u.u) || 0;
    return list.sort((a, b) => (b.rank === r) - (a.rank === r) || (b.kind === kind) - (a.kind === kind) || b.rank - a.rank || rate(b) - rate(a))[0]
      || units.filter(u => !land || u.land === land)[0] || units[0];
  }
  /** The vehicle the address names; an aircraft flown at several BRs: the one of this BR, or the nearest below. */
  function named(units, r) {
    const same = units.filter(u => u.id === state.unit).sort((a, b) => b.rank - a.rank);
    return (r == null ? null : same.find(u => u.rank <= r)) || same.at(r == null ? 0 : -1) || null;
  }

  // ── Parts ─────────────────────────────────────────────────────────────────────────────────
  const chosen = () => (Object.hasOwn(mode.metrics, state.goal) ? state.goal : '');
  const words = () => mode.metrics[chosen()];
  /** The metric a result was counted with: above the BR where it says nothing, 不被拉满 is not the one asked for. */
  const counted = event => Object.values(mode.metrics).find(m => eventOf(m.goal) === event);
  const size = () => state.size;
  const conditions = () => ({ nation: 0, size: size(), mates: state.nations.map(tag => index.nations.indexOf(tag) + 1),
    hour: Number.isInteger(state.hour) ? ctx.toUtc(state.hour) : null, goal: (chosen() === 'free' && shown.r >= shown.top - 2 ? mode.metrics[''] : words()).goal,
    min: state.min_sessions === 'smart' ? 15 : +state.min_sessions, sort: state.sort === 'lower' ? 'lower' : 'model', wilson: ui.wilson });
  /** rank() with 「优先 15 局以上」: when nothing is that big, everything. */
  function ranked(squads, o) {
    const got = rank(squads, o);
    if (got.rows.length || state.min_sessions !== 'smart') return got;
    return { ...rank(squads, { ...o, min: 1 }), relaxed: true };
  }
  const mates = row => { const rest = row.nations.slice(); rest.splice(rest.indexOf(shown.mine), 1); return rest.map(i => index.nations[i - 1]); };
  const tag = (land, you) => `<span class="ticket">${country(land)}${you ? '<em>你</em>' : ''}</span>`;
  const comboName = row => (row.k === 1 ? '单排' : [shown.unit.land, ...mates(row)].map(shortLand).join('+'));

  /** What comboRow of app.js asks for beyond the figures. */
  const shape = result => ({
    result,
    key: row => ['gq', shown.r, result.event, row.code].join('_'),
    dataKey: row => 'gq-' + row.code,
    who: row => [tag(shown.unit.land, true), ...mates(row).map(land => tag(land))].join('<span class="plus">+</span>'),
    note: row => SIZES[row.k] + (Number.isInteger(state.hour) ? ' · ' + ctx.hourName(state.hour) : '') + ' · ' + brText(brOf(shown.r)),
    stability: row => (result.event === 'free' ? '' : ctx.stabilityText(row)),
    details,
  });
  function details(row) {
    const steps = row.rooms.slice(0, Math.min(3, shown.top - shown.r) + 1), labels = steps.map((_, i) => brText(brOf(shown.r + i)) + (i === 0 ? mode.first : i === 3 ? ' 被拉满' : ''));
    const half = (label, x) => `<div class="split"><span>${label}</span><div><i style="width:${x.rate * 100}%"></i></div><strong>${ctx.pct(x.n ? x.rate : null)}</strong><small>${x.hits} / ${x.n} · 同时段单排 ${ctx.pct(x.n ? x.baseline : null)}</small></div>`;
    const [first, second] = mode.facts(row);
    return `<div class="combo__body"><div class="metrics">${ctx.metric(first[0], ctx.pct(first[1]), '', 'main-number')}${ctx.metric(second[0], ctx.pct(second[1]))}${ctx.metric('对局', row.n.toLocaleString('en-US'))}</div>
      <div class="rooms"><h3>会进什么房间</h3>${ctx.stacked(steps.map(n => n / Math.max(1, row.n)), labels, ['green', 'blue', 'amber', 'red'])}</div>
      <div class="detail"><div class="audit"><div><h3>实测 ${row.hits.toLocaleString('en-US')} / ${row.n.toLocaleString('en-US')} 局 · ${ctx.pct(row.actual)}</h3><p>大概在 <b>${ctx.pct(row.wilson[0])} – ${ctx.pct(row.wilson[1])}</b></p></div>
        <div><h3>${mode.halves(words())} · ${ctx.stabilityText(row)}</h3>${half('前半段', row.halves[0])}${half('后半段', row.halves[1])}</div></div></div></div>`;
  }

  function fields() {
    const sizes = [control('size', 'all', '不限'), ...[1, 2, 3, 4].map(n => control('size', n, SIZES[n], 'aria-label="' + SIZES[n] + ' ' + n + ' 人"'))].join('');
    const chips = NATIONS.map(land => `<button type="button" data-nation="${land}" title="${landName(land)}" aria-pressed="${state.nations.includes(land)}" ${state.nations.length === 3 ? 'disabled' : ''}>${country(land)}</button>`).join('');
    const picked = state.nations.map((land, i) => `<button type="button" data-remove="${i}" aria-label="移除${landName(land)}">${country(land)} ${icon('close')}</button>`).join('');
    const hours = [['all', '全天'], ...Array.from({ length: 24 }, (_, h) => [h, ctx.hourName(h) + ' – ' + ctx.hourName((h + 1) % 24)])];
    const filling = shown.r >= shown.top - 2;
    const metrics = Object.fromEntries(Object.entries(mode.metrics).filter(([key]) => !(filling && key === 'free')).map(([key, m]) => [key, mode.button(m)]));
    return `<section class="fields">${ctx.brSelect(mode.label, mode.brs(shown.ranks).map(br => [brText(br), brText(br)]), brText(brOf(shown.r)))}${mode.picker(shown, metAt)}</section>
      <section class="fields primary-fields"><div class="label">组队人数</div><div class="segments sizes" role="group" aria-label="组队人数">${sizes}</div>
        <div class="upper-limit">${control('size', 'max2', '最多 2 人')}${control('size', 'max3', '最多 3 人')}</div>
        <div class="label">看哪个指标</div>${segments('goal', metrics, '看哪个指标', filling ? '' : 'objectives')}
        <p class="hint">${(filling ? mode.metrics[''] : words()).hint}</p></section>
      <button type="button" id="filters" class="more-filters" aria-expanded="${document.getElementById('sidebar').classList.contains('expanded')}" aria-controls="filterBody">${ctx.filterToggleLabel()}</button>
      <div id="filterBody"><section class="fields">
        <div class="label">要有哪国队友<small>可重复 · ${state.nations.length} / 3</small></div><div class="country-grid">${chips}</div>${picked ? '<div class="chosen">' + picked + '</div>' : ''}</section>
      <section class="fields"><div class="label"><label for="sel-hour">游玩时段</label></div>${select('hour', hours, '游玩时段')}${select('tz', ctx.tzOptions, '显示与游玩时区')}
        <div class="label"><label for="sel-min_sessions">至少多少局</label></div>${select('min_sessions', [['smart', '优先 15 局以上'], ['1', '全部样本'], ['15', '≥15 局'], ['30', '≥30 局'], ['100', '≥100 局']], '最低局数')}</section></div>`;
  }
  /** How often each vehicle was met at one BR: what the panel sorts by. */
  const metAt = r => (r === shown.r ? shown.freq : mode.met(r, { index, file, units: shown.units }));
  const controls = () => (missing ? kd.controls(state) : shown ? fields() : '');

  // ── Another BR worth bringing ─────────────────────────────────────────────────────────────
  async function others(best, o, freq) { // freq: the vehicles met at this BR, whose rooms hold the neighbouring ones too
    const found = [];
    await Promise.all(shown.ranks.filter(r => r !== shown.r && r < shown.top && Math.abs(r - shown.r) <= 3).map(async r => {
      const squads = await file(() => index.squads[r]), unit = shown.units.filter(u => u.rank === r && u.land === shown.unit.land);
      if (!squads || !unit.length) return;
      const got = ranked(squads, { ...o, goal: r < shown.top - 2 ? o.goal : 'top' }), row = got.rows.find(x => x.n >= MIN);
      if (!row || (o.goal === 'free' && r >= shown.top - 2) || !(row.model > best.model) || !(ui.rateDiff(row.hits, row.n, best.hits, best.n)?.lo > 0)) return;
      found.push({ row, unit: commonest(unit, freq, r, shown.unit.land, shown.unit.kind) });
    }));
    return found.sort((a, b) => b.row.model - a.row.model).slice(0, 2);
  }
  function say(result, best, picks) {
    const { verb, alone, done } = counted(result.event), solo = result.soloRow;
    if (!best) return ui.insightHtml({ title: '符合条件的组合都不到 ' + MIN + ' 局，还排不出高低', body: '放宽队友国家或人数。', tone: 'warn' });
    const who = land => (land === shown.unit.land ? landName(land) + '队友' : landName(land)), partners = () => [...new Set(mates(best))].map(who).join('、');
    const beyond = best.k > 1 && ctx.versusSolo(best, result) === 'good';
    const title = best.k === 1
      ? (size() === '1' ? '单排，<em>' + games(best.model) + '</em>' + alone + '。' : '单排就最好，<em>' + games(best.model) + '</em>' + alone + '。')
      : `和${partners()}组${SIZES[best.k]}${beyond || !solo ? '' : '最高'}，<em>${games(best.model)}</em>${verb}；${!solo ? '' : beyond ? '单排' + games(solo.model).replace('10 局', '') + '。' : '和单排差别在误差内。'}`;
    const facts = [];
    if (best.k > 1 && solo) facts.push(['较单排', `<span data-swap class="${beyond ? 'good' : ''}">${ctx.signed((best.model - solo.model) * 100)}</span>`, '个百分点']);
    facts.push(['首选样本', `<span data-swap>${best.n.toLocaleString('en-US')}</span>`, '局']);
    if (Number.isInteger(state.hour)) facts.push(['所选时段', ctx.hourName(state.hour)]);
    else {
      const column = { free: 2, kobe: 3 }[result.event] || 1, sign = column === 2 ? -1 : 1;
      const at = shown.squads.hours.map((h, i) => [h[0] ? sign * h[column] : -2, i]).sort((a, b) => b[0] - a[0])[0][1];
      facts.push(['最佳时段', ctx.hourName(ctx.toLocal(at))]);
    }
    const html = ui.insightHtml({ title, body: '', tone: '', facts });
    if (!picks.length) return html;
    const next = `<p class="insight-next">想${done}就换：${picks.map(({ row, unit }) => `<button type="button" class="outline" data-pick="unit" data-id="${esc(unit.id)}" data-rank="${unit.rank}" data-land="${unit.land}">${art('unit', unit.id)}${esc(unit.name)} ${brText(unit.br)} · ${ctx.pct(row.model)}</button>`).join('')}</p>`;
    return html.replace('</div><dl', next + '</div><dl');
  }
  function table(result) {
    const view = shape(result), offset = result.offset, rows = result.block.slice(offset, offset + PAGE), total = result.block.length;
    const tiered = rows.every(r => r.tier), max = ctx.axisMax(rows, result.soloRow?.model ?? 0), base = result.soloRow?.model ?? null;
    let tier = rows[0]?.tier;
    const list = rows.map((row, i) => {
      const split = tiered && row.tier !== tier ? `<h3 class="tier-split">第 ${row.tier} 档<span>实测明显低于上一档的领头组合</span></h3>` : '';
      tier = row.tier;
      return split + ctx.comboRow(row, max, tiered, offset + i + 1, view);
    }).join('');
    const head = `<div class="ranking-title"><div><h2>科比队列 <span>${esc(shown.unit.name)} · ${brText(brOf(shown.r))}</span></h2>
      <p>${Number.isInteger(state.hour) ? ctx.hourName(state.hour) + ' · 实测是全天' : '全天'} · ${total} 个组合${result.relaxed ? ' · 都不到 15 局，已全部显示' : ''}</p></div>
      <div class="sorting">${select('sort', [['model', '按模型预测'], ['lower', '按保守下界']], '排序方式')}<button type="button" class="outline" data-gq-share>导出长图</button></div></div>`;
    if (!rows.length) return head + '<div class="panel empty"><h3>没有这样的组合</h3><button type="button" class="outline" data-action="loosen">放宽筛选，保留载具</button></div>';
    const pages = total > PAGE ? `<div class="pages"><span>${offset + 1}–${offset + rows.length} / ${total}</span><button type="button" class="outline" data-page="-1" ${offset ? '' : 'disabled'}>上一页</button><button type="button" class="outline" data-page="1" ${offset + PAGE < total ? '' : 'disabled'}>下一页</button></div>` : '';
    return head + `<div class="panel combos">${ctx.comboHead(max, tiered, base, size() === '1')}${list}</div>${pages}`;
  }
  const how = check => `<details class="how kd-how" data-details="gq-how"><summary>怎么算的${icon('down')}</summary>
    <p>${mode.how}</p>
    <p>和同一小时单排的人比：每个组合比单排高多少记下来，再按各小时的对局数算出预测。</p>
    ${check?.told ? '<p>拿最近几天检验：预测 ' + Math.round(100 * check.told) + '%，实际 ' + Math.round(100 * check.got) + '%，单排 ' + Math.round(100 * check.solo) + '%。</p>' : ''}
    <p>实测区间越窄越准。不到 ${MIN} 局的灰掉排后面，同一档里先后顺序不能当真。</p></details>`;

  // ── What app.js puts on the page ──────────────────────────────────────────────────────────
  async function home() {
    const job = mode.prepare();
    if (!await open()) { missing = true; shown = null; return kd.home(state); }
    missing = false;
    const found = await job;
    const ranks = Object.keys(index.squads).map(Number).sort((a, b) => a - b), top = mode.top(ranks), win = state.win === '7d' || state.win === '24h' ? state.win : 'all';
    const units = mode.units(index, found);
    const wanted = Number(state.at) ? closest(ranks, rankOf(Number(state.at))) : null;
    let picked = named(units, wanted);
    let r = wanted ?? (picked ? closest(ranks, picked.rank) : await mode.usual(ranks));
    // A lower BR chosen than the vehicle's: the same nation's vehicle of that BR.
    if (picked && picked.rank > r) { state.land = picked.land; picked = null; state.unit = ''; ctx.sync(); }
    if (chosen() !== state.goal) { state.goal = ''; ctx.sync(); }
    const [freq, squads] = await Promise.all([mode.met(r, { index, file, units }), ...near(ranks, r, top).map(x => file(() => index.squads[x]))]);
    const unit = picked || commonest(units, freq, r, state.land);
    const mine = index.nations.indexOf(unit.land) + 1;
    shown = { r, top, ranks, units, unit, squads, mine, freq };
    const capped = r >= top, br = brText(brOf(r)), m = words();
    const lower = await kd.lower({ ...state, at: br, land: unit.land, win }).catch(() => '');
    const base = { br: brOf(r), unit: unit.id, meta: `<span><b>${mode.games(index).toLocaleString('en-US')}</b> 局${mode.side}</span><span>2.63</span><span>数据到 ${esc(when(index.asof))}</span>`, extra: how(index.check) };
    if (capped) {
      return { ...base, title: unit.name + ' 带 ' + br + '，永远是班长', label: '当班长', value: 1, text: '100%', note: br + ' 是最高权重', bar: br, extra: '',
        insight: ui.insightHtml({ title: br + ' 是最高权重，全场没人能比你高。', body: '怎么组队都是班长。', tone: '' }), results: lower };
    }
    const o = { ...conditions(), nation: mine }, got = ranked(squads, o), event = eventOf(o.goal);
    ctx.assignTiers(got.rows);
    const offset = state.offset < got.rows.length ? state.offset : 0;
    const result = { event, rows: got.rows.slice(offset, offset + PAGE), block: got.rows, offset, relaxed: got.relaxed, soloRow: got.solo };
    shown.result = result;
    const best = got.rows.find(x => x.n >= MIN);
    const picks = best ? await others(best, o, freq) : [];
    const title = `${unit.name} 怎么组队最${counted(event).phrase}`;
    const row = best || got.rows[0];
    const note = !row ? '没有符合条件的样本' : [best ? '' : '样本不足', row.k > 1 && got.solo ? '单排 ' + ctx.pct(got.solo.model) : '', row.n.toLocaleString('en-US') + ' 局'].filter(Boolean).join(' · ');
    return { ...base, title, label: (size() === '1' ? '单排' : '最优组合') + m.rate, value: row ? row.model : null, text: row ? ctx.pct(row.model) : '—', note, bar: unit.name + ' ' + br,
      insight: say(result, best, picks), results: table(result) + lower };
  }
  /** This BR first, then those others() compares it with. */
  const near = (ranks, r, top) => [r, ...ranks.filter(x => x !== r && x < top && Math.abs(x - r) <= 3)];
  /** Before the visitor is here. deep: they are about to be, so the figures of the BR they will see as well. */
  async function warm(deep) {
    const got = await Promise.all([open(), mode.prepare()]).then(x => x[0]).catch(() => null);
    if (!got || !deep) return;
    const ranks = Object.keys(got.squads).map(Number).sort((a, b) => a - b), r = Number(state.at) ? closest(ranks, rankOf(Number(state.at))) : await mode.usual(ranks);
    await Promise.all([file(() => got.ranks?.[r]), ...near(ranks, r, mode.top(ranks)).map(x => file(() => got.squads[x]))]).catch(() => {});
  }
  /** What 导出长图 starts from: the rows on the page, in the page's order. */
  function queueNow() {
    const { result, unit, r } = shown;
    const m = words();
    return { goal: m.done, rate: m.rate, ...mode.share, foot: mode.foot(m), title: unit.name + ' ' + brText(brOf(r)), land: unit.land, br: brText(brOf(r)), size: size(), asof: index.asof, games: mode.games(index),
      solo: result.soloRow?.model ?? null, unit: { id: unit.id, name: unit.name },
      rows: result.block.map(row => ({ name: comboName(row), mates: mates(row), model: row.model, actual: row.actual, n: row.n, thin: row.n < MIN, tier: row.tier, k: row.k })) };
  }
  return { controls, home, warm, queueNow, info: kd.info, open, file, predict, figures }; // the last four: board.js
}
