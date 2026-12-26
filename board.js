// 「科比排行榜」 of 吃肉, air and ground: the squads (in the air also the solo aircraft) of the chosen BRs, ranked.
// Air: the rows of write_leaders (sync/home_results.py). Ground: the squads_ files and the figures of ground-queue.js.
// app.js imports this file when a visitor first asks for the ranking. Styles: leaders.css.
import { NATIONS, brText, brOf, rankOf, num, when } from './kd-data.js?v=ia-2';

export const GOALS = { air: { kobe: '科比率', m0: '大班长率' }, ground: { top: '科比率', free: '不被拉满' } };
const SIZES = ['', '单排', '双排', '三排', '四排'];
const ENOUGH = 100, FIRST = 15, STEP = 20, MOST = 100;
const pct = p => (100 * p).toFixed(1) + '%';

// ── Figures ── no page needed.
export const goalOf = (side, goal) => (Object.hasOwn(GOALS[side], goal) ? goal : Object.keys(GOALS[side])[0]);
/** The highest BR a goal is ranked at; above it the rate is 100 % by rule. cap: the highest BR of all. */
export const highest = (goal, cap) => (goal === 'kobe' ? cap : goal === 'free' ? cap - 3 : cap - 1);
/** Rows of the air file for one goal. A squad is its seats' countries; an aircraft also has its id. */
export function airRows(data, goal) {
  const row = ([who, rank, rate, lo, hi, n, solo]) => ({ ...(typeof who === 'string' ? { id: who } : { nations: who.map(i => NATIONS[i - 1]) }), rank, rate, lo, hi, n, solo });
  return { team: data[goal].team.map(row).map(r => ({ ...r, k: r.nations.length })), craft: data[goal].craft.map(row).map(r => ({ ...r, k: 1 })) };
}
/** Squads of the ground files. files: [[BR rank, squads_ file]]; names: index.nations; engine: predict and figures of ground-queue.js. */
export function groundRows(files, names, goal, engine, wilson) {
  const rows = [];
  for (const [rank, squads] of files) {
    if (!squads) continue;
    const solo = goal === 'free' ? 1 - engine.predict(squads.hours, 0, 2) : engine.predict(squads.hours, 0, 1);
    for (const line of squads.squads) {
      if (line[1] + line[2] + line[3] + line[4] < ENOUGH) continue;
      const f = engine.figures(squads, line, goal, null, wilson);
      rows.push({ nations: f.nations.map(i => names[i - 1]), k: f.k, rank, rate: f.model, lo: f.wilson[0], hi: f.wilson[1], n: f.n, solo });
    }
  }
  return rows;
}
/** Squads below 12.0 (sync/air_squads.py): lines of the ground files with [battles with 科比率, its lift, ...] behind them. */
export function lowRows(files, names, goal, engine, wilson) {
  if (goal !== 'kobe') return groundRows(files, names, 'top', engine, wilson);
  const rows = [];
  for (const [rank, squads] of files) for (const line of squads?.squads || []) {
    const n = line[1] + line[2] + line[3] + line[4], range = n >= ENOUGH && wilson(line[13], n), nations = engine.decode(line[0]).map(i => names[i - 1]);
    if (range) rows.push({ nations, k: nations.length, rank, rate: engine.predict(squads.hours, line[14], 3), lo: range.lo, hi: range.hi, n, solo: engine.predict(squads.hours, 0, 3) });
  }
  return rows;
}
/** Aircraft below 12.0 (kd/craft-all.json): whoever flew them, alone or not. table: the same for all aircraft of a BR. */
export function lowCrafts(crafts, table, goal, wilson) {
  const got = r => (goal === 'kobe' ? r.hits : r.gaps[0]), all = new Map(table.filter(r => r.br && !r.nation).map(r => [r.br, got(r) / r.n]));
  return crafts.filter(r => r.br && r.br < 12 && r.n >= ENOUGH && all.has(r.br)).map(r => {
    const { lo, hi } = wilson(got(r), r.n);
    return { id: r.id, land: r.nation, nations: [r.nation], k: 1, rank: rankOf(r.br), rate: got(r) / r.n, lo, hi, n: r.n, solo: all.get(r.br) };
  });
}
const who = r => r.id || r.nations.join('+');
/** The rows the conditions leave, best first, with their places. A row shares the place of the one above it that opened
 *  the place when their ranges overlap. o: { lo, hi: BR ranks, size: 0 = any, land: '' = any, gain: rank by rate - solo } */
export function ranking(rows, o) {
  const shift = r => (o.gain ? r.solo : 0), score = r => r.rate - shift(r);
  const list = rows.filter(r => r.n >= ENOUGH && r.rank >= o.lo && r.rank <= o.hi && (!o.size || r.k === o.size) && (!o.land || r.nations?.includes(o.land) || r.land === o.land))
    .sort((a, b) => score(b) - score(a) || b.n - a.n || b.rank - a.rank || who(a).localeCompare(who(b)));
  let place = 0, low = 0;
  const places = list.map((r, i) => {
    if (!i || r.hi - shift(r) < low) { place = i + 1; low = r.lo - shift(r); }
    return place;
  });
  const shared = new Set(places.filter((p, i) => p === places[i - 1]));
  return list.map((r, i) => ({ ...r, place: places[i], tied: shared.has(places[i]) }));
}
/** The first of every BR of a ranking, lowest BR first. */
export function firsts(list) {
  const best = new Map();
  for (const r of list) if (!best.has(r.rank)) best.set(r.rank, r);
  return [...best.values()].sort((a, b) => a.rank - b.rank);
}

// ── The page ──────────────────────────────────────────────────────────────────────────────────
export function openBoard(ctx) {
  const { esc, icon, ui, art, flag, nation, segments, select } = ctx;
  let now = null, shown = FIRST, asked = ''; // the ranking on screen, and how far it is unfolded

  const br = rank => brText(brOf(rank));
  const short = tag => nation(tag)?.short || '国家不明';
  let names = {}; // of aircraft only flown below 12.0
  const nameOf = r => (r.id ? ctx.craft(r.id)?.name || names[r.id] || r.id : r.nations.map(short).join(' + '));
  const flags = r => (r.id ? flag(r.land) : r.nations.map(flag).join(''));

  async function source(state, side, goal) {
    if (side === 'air') {
      const data = await ctx.leaders();
      if (!data?.kobe) return null;
      const rows = airRows(data, goal);
      for (const r of rows.craft) { r.land = ctx.craft(r.id)?.nation; r.nations = [r.land]; }
      const meta = ctx.airMeta(), low = await ctx.low().catch(() => null);
      if (!low) return { cap: data.cap, ranks: data.ranks, rows, ...meta };
      const under = Object.keys(low.index.squads).map(Number).filter(r => r < data.ranks[0] || !data.ranks.includes(r)), ranks = [...under, ...data.ranks], [lo, hi] = range(state, ranks);
      let usual;
      if (lo < 33) {
        const [[crafts, table, known], ...files] = await Promise.all([low.crafts(), ...(state.btab === 'craft' ? [] : under.filter(r => r >= lo && r <= hi).map(async r => [r, await low.file(low.index.squads[r])]))]);
        names = known;
        if (state.btab === 'craft') rows.craft.push(...lowCrafts(crafts, table, goal, ui.wilson));
        rows.team.push(...lowRows(files, low.index.nations, goal, low.engine, ui.wilson));
        usual = (land, rank) => crafts.filter(r => r.nation === land && r.br === brOf(rank)).sort((a, b) => b.n - a.n)[0]?.id;
      }
      return { cap: data.cap, ranks, rows, ...meta, usual, games: meta.games + low.index.games };
    }
    const gq = await ctx.ground(), index = await gq.open();
    if (!index) return null;
    const ranks = Object.keys(index.squads).map(Number), cap = Math.max(...ranks);
    const [lo, hi] = range(state, ranks.filter(r => r <= highest(goal, cap)));
    // Only the BRs of the range; ground-queue.js keeps what it has read.
    const files = await Promise.all(ranks.filter(r => r >= lo && r <= Math.min(hi, highest(goal, cap))).map(async r => [r, await gq.file(() => index.squads[r])]));
    return { cap, ranks, rows: { team: groundRows(files, index.nations, goal, gq, ui.wilson), craft: [] }, games: index.games.all, asof: index.asof };
  }
  const range = (state, ranks) => [state.bfrom ? rankOf(Number(state.bfrom)) : Math.min(...ranks), state.bto ? rankOf(Number(state.bto)) : Math.max(...ranks)];

  async function home(state) {
    const side = state.battle === 'ground' ? 'ground' : 'air', goal = goalOf(side, state.bgoal), goalName = GOALS[side][goal], sideName = side === 'ground' ? '陆战' : '空战';
    const title = sideName + '科比排行榜';
    const got = await source(state, side, goal);
    if (!got) {
      now = null;
      return { title, meta: '', label: goalName, value: null, text: '—', note: '还没有数据', bar: title, extra: '',
        insight: ui.insightHtml({ title: '暂时没有数据', body: '排行榜还没有放上来，过一会儿再看。', tone: 'warn' }), results: '' };
    }
    const top = highest(goal, got.cap), ranks = got.ranks.filter(r => r <= top).sort((a, b) => a - b);
    const tab = side === 'air' && state.btab === 'craft' ? 'craft' : 'team', [lo, hi] = range(state, ranks);
    const list = ranking(got.rows[tab], { lo, hi, size: tab === 'team' ? Number(state.bsize) || 0 : 0, land: state.bland, gain: state.border === 'gain' });
    const span = !state.bfrom && !state.bto ? '全部权重' : lo === hi ? br(lo) : br(lo) + '–' + br(hi);
    const signature = [side, goal, tab, state.bfrom, state.bto, state.bsize, state.bland, state.border].join('|');
    if (signature !== asked) { asked = signature; shown = FIRST; }
    now = { side, goal, goalName, tab, list, span, asof: got.asof, games: got.games };

    const lead = list[0], words = tab === 'craft' ? '飞机' : '队列';
    const bounds = (key, any, label) => {
      const options = ranks.map(r => [br(r), br(r)]);
      if (state[key] && !options.some(o => o[0] === state[key])) options.push([state[key], state[key]]);
      return `<label class="top__field"><span>${label}</span>${select(key, [['', any], ...options], '权重' + label)}</label>`;
    };
    const field = (label, html) => `<div class="top__field"><span>${label}</span>${html}</div>`;
    const lands = [['', '全部'], ...NATIONS.map(tag => [tag, short(tag)])];
    const bar = `<div class="panel top__bar">
      ${side === 'air' ? field('看什么', segments('btab', { '': '队列', craft: '飞机' }, '看队列还是飞机')) : ''}
      <div class="top__range">${bounds('bfrom', '最低', '从')}${bounds('bto', '最高', '到')}</div>
      ${tab === 'team' ? field('人数', select('bsize', [['', '不限'], ...[1, 2, 3, 4].map(n => [String(n), SIZES[n]])], '组队人数')) : ''}
      ${field('国家', select('bland', lands, '国家'))}
      ${field('指标', segments('bgoal', Object.fromEntries(Object.entries(GOALS[side]).map(([key, name], i) => [i ? key : '', name])), '指标'))}
      ${field('排序', segments('border', { '': '最高', gain: '比单排多' }, '排序'))}</div>`;
    const left = tab === 'craft' && lo < 33 ? '<p class="leaders__note">12.0 以下的飞机，组队的也算在内。</p>' : goal === 'kobe' ? '' : `<p class="leaders__note">${goal === 'free' ? br(got.cap - 2) + ' 起房间到顶' : br(got.cap) + ' 是顶格'}，${goalName}永远是 100%，不列。</p>`;
    const cell = r => `<li data-key="${r.rank}"><button type="button" data-top-br="${br(r.rank)}" title="只看 ${br(r.rank)}"><b>${br(r.rank)}</b><span class="top__flags">${flags(r)}</span><small>${esc(tab === 'craft' ? (ctx.craft(r.id) ? ctx.short(r.id) : names[r.id] || r.id) : r.nations.map(short).join('+'))}</small><strong>${pct(r.rate)}</strong></button></li>`;
    const line = (r, i) => `<li data-key="${esc(who(r))}@${r.rank}"><button type="button" class="leaders__row" data-top-row="${i}">
      <span class="leaders__place">${r.tied ? '<small>并列</small>' : ''}${r.place}</span>${r.id ? art('unit', r.id, 'leaders__art') : ''}
      <span class="leaders__name"><b>${esc(nameOf(r))}</b><small>${flags(r)}<span>${r.id ? '' : SIZES[r.k] + ' · '}${br(r.rank)}</span></small></span>
      <span class="leaders__rate"><b>${pct(r.rate)}</b><small><span>同权重单排 ${pct(r.solo)}</span><span>${num(r.n)} 局</span></small></span></button></li>`;
    const all = Math.min(list.length, MOST), some = list.slice(0, Math.min(shown, all));
    const whole = state.bfrom || state.bto ? '<button type="button" class="text-btn" data-top-br="">看全部权重</button>' : '';
    const head = `<div class="ranking-title"><div><h2>${goalName}排行榜 <span>${span}</span></h2><p>${num(list.length)} ${tab === 'craft' ? '架' : '个'}${words}，都至少 ${ENOUGH} 局</p></div>
      <div class="sorting">${list.length ? '<button type="button" class="outline" data-top-share>导出长图</button>' : ''}</div></div>`;
    const body = list.length
      ? `<div class="top__pair"><section>${head}<ol class="panel leaders__list">${some.map(line).join('')}</ol>
        ${all > some.length ? `<button type="button" class="outline leaders__more" data-top-more>再看 ${Math.min(STEP, all - some.length)} 名</button>` : ''}</section>
        <section><div class="ranking-title"><div><h2>每个权重第一名</h2></div>${whole}</div><ol class="top__firsts">${firsts(list).map(cell).join('')}</ol></section></div>`
      : `<div class="panel empty"><h3>没有够 ${ENOUGH} 局的${words}</h3><p>把权重、人数或国家放宽一点。</p>${whole}</div>`;
    return {
      br: lead ? brOf(lead.rank) : null, unit: lead?.id || (lead && side === 'air' ? (lead.rank < 33 ? got.usual : ctx.usual)?.(lead.nations[0], lead.rank) : undefined), title,
      meta: `<span><b>${num(got.games)}</b> 局${sideName}</span><span>2.63</span><span>数据到 ${esc(got.stamp || when(got.asof))}</span>`,
      label: '第一名' + goalName, value: lead ? lead.rate : null, text: lead ? pct(lead.rate) : '—', note: lead ? nameOf(lead) + ' · ' + br(lead.rank) : '没有符合条件的', bar: title,
      insight: lead ? ui.insightHtml({ title: `${span === '全部权重' ? '全部权重里' : span + ' '}${goalName}${state.border === 'gain' ? '比单排多得最多' : '最高'}的是 <em>${esc(nameOf(lead))}</em>`,
        body: (!lead.id ? SIZES[lead.k] + '，' : lead.rank < 33 ? '' : '单排，') + '权重 ' + br(lead.rank) + '。', facts: [[goalName, `<span data-swap>${pct(lead.rate)}</span>`], ['同权重单排', `<span data-swap>${pct(lead.solo)}</span>`], ['样本', `<span data-swap>${num(lead.n)}</span>`, '局']] })
        : ui.insightHtml({ title: '没有够 ' + ENOUGH + ' 局的' + words, body: '把权重、人数或国家放宽一点。', tone: 'warn' }),
      extra: '', results: `<div class="top">${bar}${left}${body}</div>`,
    };
  }
  /** What a click on row i asks 我的载具 for. */
  const pick = i => now?.list[i] && { ...now.list[i], side: now.side, goal: now.goal, br: br(now.list[i].rank) };
  const more = () => { shown = Math.min(MOST, shown + STEP); };
  /** What 导出长图 starts from: the rows on the page, in the page's order. */
  const exportNow = () => ({ side: now.side, goal: now.goalName, span: now.span, craft: now.tab === 'craft', asof: now.asof, games: now.games, total: now.list.length, hash: ctx.hash(),
    rows: now.list.slice(0, MOST).map(r => ({ id: r.id, place: r.place, name: nameOf(r), land: r.land, lands: r.nations, br: br(r.rank), k: r.k, rate: r.rate, solo: r.solo, n: r.n })) });
  return { home, pick, more, exportNow };
}
