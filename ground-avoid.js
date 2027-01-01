// 陆战「避开天敌」: how often the other team brings a vehicle, by your nation and highest BR (data: avoid/, written by
// sync/ground_avoid.py). Drawn with the parts of 陆战 吃肉 (kd-all.css); app.js imports this file when a visitor first asks
// for the page and passes in the helpers it draws with (kdContext there).
import { NATIONS, MIN, open as openKd, summary, table, num, pct, brText, rankOf, brOf, when } from './kd-data.js?v=ia-2';
import { unitPicker, unitList, frequency, games as of10 } from './ground-queue.js?v=ia-10';

const WINDOWS = { '7d': '7 天', all: '全部' };
const KINDS = { '': '全部', tank: '坦克', spaa: '防空', plane: '飞机', heli: '直升机' };

const FIRST = 20, COMBOS = 10;
const RARE = .045; // below this a vehicle is as good as never met
const NOTE = '对面有人带了这辆车就算，不一定开出来。';
const swap = value => '<span data-swap>' + value + '</span>';
const tenth = p => (p < .095 ? '不到 1 局' : '约 ' + Math.min(9, Math.round(10 * p)) + ' 局');

let styled = null; // the stylesheet of 吃肉, which these views are drawn with
const style = () => (styled ||= new Promise(done => {
  if (document.querySelector('link[href*="kd-all.css"]')) return done();
  const link = Object.assign(document.createElement('link'), { rel: 'stylesheet', href: new URL('kd-all.css?v=ia-9', import.meta.url).href });
  link.onload = link.onerror = done;
  document.head.append(link);
}));

export function openGroundAvoid(ctx) {
  const { esc, icon, ui, art, flag, nation, segments } = ctx;
  const chrome = () => window.KobeSiteChrome;
  const cars = unitPicker(ctx); // 我开什么: fills your BR and country
  const landName = tag => nation(tag)?.name || '国家不明';

  // ── Files ─────────────────────────────────────────────────────────────────────────────────────
  let index = null, readAt = 0, asking = null, D = null;
  const files = new Map();
  const gone = () => Object.assign(Error('陆战的「避开天敌」数据还没放上来。'), { missing: true });
  /** The list of what is there, read again after ten minutes. A snapshot without this data asks for nothing. */
  function open(fresh = false) {
    if (index && !fresh && Date.now() - readAt < 600000) return Promise.resolve(index);
    return asking ||= (async () => {
      const got = await chrome().readPagesMeta(fresh ? { forceFresh: true } : {});
      if (!got?.meta?.gavoid) throw gone();
      const next = await chrome().net.fetchJson('./avoid/index.json?t=' + Math.floor(Date.now() / 60000), { init: { cache: 'no-store' } });
      if (next?.v !== 1 || next.kind !== 'avoid') throw Error('数据格式比网页新，刷新页面再试。');
      if (next.asof !== index?.asof) files.clear();
      readAt = Date.now();
      return (index = next);
    })().catch(problem => {
      if (index) return index; // an old answer is better than none
      throw problem.kobeFatal ? gone() : problem;
    }).finally(() => { asking = null; });
  }
  /** The figures of one BR, or null when nobody has been seen at it. */
  async function file(rank, again = true) {
    const name = index.ranks[rank];
    if (!name) return null;
    if (!files.has(name)) {
      const job = chrome().net.fetchJson('./avoid/' + name).then(got => ({ seen: got.seen, hits: Object.fromEntries(Object.entries(got.hits).map(([win, rows]) => [win, new Map(rows.map(([id, ...n]) => [id, n]))])) }));
      files.set(name, job);
      job.catch(() => files.delete(name));
    }
    try { return await files.get(name); } catch (problem) {
      if (!again || !problem.kobeFatal) throw problem;
      await open(true); // published while we were reading: the names have changed
      return file(rank, false);
    }
  }
  const names = () => import('./squadron-data.js?v=ia-7').then(async x => { await x.unitNames(); D = x; });

  // ── Figures ───────────────────────────────────────────────────────────────────────────────────
  const at = land => (land ? index.nations.indexOf(land) : -1);
  const sum = list => list.reduce((a, b) => a + b, 0);
  /** Battles seen (n) and those with vehicle u across from them (k). listed: the vehicle is in this BR's file at all. */
  function stat(got, win, u, land) {
    const i = at(land), seen = got?.seen[win], row = got?.hits[win]?.get(u);
    const n = seen ? (i < 0 ? sum(seen) : seen[i]) : 0, k = row ? (i < 0 ? sum(row) : row[i]) : 0;
    const ok = n >= MIN, range = ok && ui.wilson(k, n);
    return { n, k, ok, p: n ? k / n : 0, lo: range ? range.lo : 0, hi: range ? range.hi : 1, listed: Boolean(got?.hits.all?.has(u)) };
  }
  const unit = ([u, id, rank, kind, land]) => ({ u, id, rank, br: brOf(rank), name: D.unit(id).name, kind, land: NATIONS.includes(land) ? land : '' });
  let units = [], unitsOf = null;
  function allUnits() {
    if (unitsOf !== index) { units = index.units.map(unit); unitsOf = index; }
    return units;
  }
  /** The BR most people play, the same one 陆战 吃肉 opens with. */
  async function usual(win, ranks) {
    let want = 33; // 12.0
    try {
      const rows = (await table('ground', win)).rows.filter(r => r.br && !r.nation);
      if (rows.length) want = rankOf(rows.reduce((a, b) => (b.n > a.n ? b : a)).br);
    } catch { /* 吃肉 has no data: keep 12.0 */ }
    return closest(ranks, want);
  }
  const closest = (list, want) => list.reduce((a, b) => (Math.abs(b - want) < Math.abs(a - want) ? b : a));

  // ── Parts of the page ─────────────────────────────────────────────────────────────────────────
  let missing = false; // nothing published
  let shown = null; // what is on screen: { br, rank, ranks, land, win, foe, got }
  let more = { key: '', count: FIRST };
  const pressed = (state, tag) => 'data-set="land" data-value="' + tag + '" aria-pressed="' + (state.land === tag) + '"';
  const mark = tag => (tag ? flag(tag) : '');
  const found = state => (state.foe && index ? allUnits().find(x => x.id === state.foe) : null) || null;

  /** 「不想遇到」: a card over all vehicles; nothing chosen is a choice too (data-foe=""). */
  function picker(state) {
    const foe = found(state);
    return window.KobePicker.card({
      field: 'foe', side: 'ground', label: '不想遇到', rank: foe?.rank ?? shown.rank,
      action: foe ? '<button type="button" class="text-btn" data-foe="">不选了</button>' : '',
      chosen: foe && { ...foe, br: brText(foe.br) }, empty: { title: '挑一辆想躲的车' }, none: foe ? { title: '不选了', attrs: 'data-foe=""' } : null,
      items: () => allUnits().map(x => ({ ...x, br: brText(x.br), groupBr: brText(x.br), key: x.u })), met: metAt,
      nations: NATIONS.map(tag => [tag, landName(tag)]), kinds: KINDS, attrs: x => 'data-foe="' + esc(x.id) + '"',
    });
  }
  const metAt = r => file(r).then(got => (got ? frequency(got) : new Map()));
  function controls(state) {
    if (!shown) return missing ? '<i class="ga-absent" hidden></i>' : '';
    const units = unitList(index, id => D.unit(id).name);
    const mine = units.find(x => x.id === state.unit && x.land === state.land && x.rank <= shown.rank) || null;
    const met = frequency(shown.got);
    return `<section class="fields kd-fields ga-fields">${ctx.brSelect('你带的最高权重', shown.ranks.map(r => [brText(brOf(r)), brText(brOf(r))]), brText(shown.br))}${picker(state)}</section><section class="fields">${cars(units, shown.rank, mine, r => (r === shown.rank ? met : metAt(r)))}</section><section class="fields kd-fields ga-fields">
      <div class="label">国家</div>
      <div class="country-grid kd-lands" role="group" aria-label="国家"><button type="button" ${pressed(state, '')}>全部</button>${NATIONS.map(tag => `<button type="button" ${pressed(state, tag)} title="${landName(tag)}">${flag(tag)}${nation(tag).short}</button>`).join('')}</div>
      <div class="label">时间</div>${segments('win', WINDOWS, '时间')}</section>`;
  }

  const heading = (title, small) => `<div class="ranking-title kd-title"><div><h2>${title}</h2>${small ? '<p>' + small + '</p>' : ''}</div></div>`;
  const rateText = r => (!r.ok ? '<span class="kd-few">局数太少</span>' : r.k ? '<b>' + swap(pct(r.p)) + '</b>' : '<span class="ga-none">' + (r.listed ? '没遇到过' : '几乎遇不到') + '</span>'); // not <small>: kd-all.css keeps that for screen readers
  const track = (r, range) => `<span class="kd-track" role="img" aria-label="${r.ok ? pct(r.p) : '局数太少'}">${r.ok ? `<i style="width:${(100 * r.p).toFixed(2)}%"></i>${range ? `<u style="left:${(100 * r.lo).toFixed(2)}%;right:${(100 - 100 * r.hi).toFixed(2)}%"></u>` : ''}` : ''}</span>`;
  /** One line: who, how often (a bar, its likely range, the figure) and from how many battles. go: what a click does. */
  const line = ({ key, name, r, go, here = false, place = '', range = true, games = true }) => `<li data-key="${esc(key)}" class="${here ? 'is-here' : ''}${r.ok ? '' : ' is-thin'}">${go ? '<button type="button" class="kd-line" ' + go : '<div class="kd-line"'}${here ? ' aria-current="true"' : ''}>${place ? '<span class="kd-line__place">' + place + '</span>' : ''}
    <span class="kd-line__name">${name}</span>${track(r, range)}<span class="kd-line__rate">${rateText(r)}</span>${games ? `<span class="kd-line__games">${num(r.n)}<small> 局</small></span>` : ''}${go ? '</button>' : '</div>'}</li>`;
  const lines = (heads, rows, cls = '') => `<div class="panel kd-lines ga-lines ${cls}"><p class="kd-lines__head" aria-hidden="true">${heads.map(x => '<span>' + x + '</span>').join('')}</p><ol>${rows.join('')}</ol></div>`;
  const named = (tag, text, br, you = false) => mark(tag) + '<b>' + esc(text) + '</b>' + (br ? '<i>' + brText(br) + '</i>' : '') + (you ? '<em class="ga-you">你</em>' : '');

  // ── No vehicle chosen: what you meet most ─────────────────────────────────────────────────────
  function met(state, got) {
    return allUnits().map(x => ({ ...x, r: stat(got, shown.win, x.u, shown.land) })).filter(x => x.r.k).sort((a, b) => b.r.k - a.r.k || a.name.localeCompare(b.name, 'zh'));
  }
  function listHtml(state) {
    const all = met(state, shown.got).filter(x => !state.cls || x.kind === state.cls), some = all.slice(0, more.count), rest = all.length - some.length;
    if (!some.length) return '<p class="panel empty">这个条件下没遇到过。</p>';
    return lines(['对面带的车', '对面有它的对局', '占比'], some.map((x, i) => line({ key: x.id, r: x.r, range: false, games: false, place: String(i + 1), go: 'data-foe="' + esc(x.id) + '"', name: art('unit', x.id) + named(x.land, x.name, x.br) })), 'has-place ga-list')
      + (rest > 0 ? `<button type="button" class="outline kd-q__more" data-ga-more>再看 ${Math.min(FIRST, rest)} 个</button>` : '');
  }
  /** All countries together: each side counts once for every country in it, more than there were battles, so no number. */
  const counted = r => (shown.land ? [['对局', swap(num(r.n)), '局']] : []);
  function common(state, total, place) {
    const top = met(state, shown.got)[0];
    if (total.n < MIN || !top) {
      return { insight: ui.insightHtml({ title: place + ' 局数太少', body: '换个权重、国家或时间看看。', tone: 'warn' }), results: '', label: '对面有它', value: null, text: '—', note: place + ' · 局数太少' };
    }
    return {
      insight: ui.insightHtml({ title: `${place}，对面最常带${/^[\x00-\x7f]/.test(top.name) ? ' ' : ''}${esc(top.name)}：<em data-swap>10 局${tenth(top.r.p)}</em>`, body: '点一行，看怎么躲开它。' + NOTE, tone: '', facts: counted(total) }),
      results: heading('对面最常带的车', place) + segments('cls', KINDS, '看哪种载具', 'ga-kinds') + '<div class="ga-list-box">' + listHtml(state) + '</div>',
      unit: top.id, label: '最常遇到 ' + top.name, value: top.r.p, text: pct(top.r.p), note: place,
    };
  }

  // ── A vehicle chosen: how often, and what to change ───────────────────────────────────────────
  function answer(r) {
    if (!r.k) return r.listed ? '对面没遇到过它' : '对面几乎遇不到它';
    if (r.p < RARE) return '对面几乎遇不到它';
    if (r.p >= .95) return '几乎每局对面都有它';
    return '10 局' + tenth(r.p) + '对面有它';
  }
  /** Squads with your country in them: how often each meets the vehicle (avoid/foes_, all time, mixed squads only). */
  async function partners(foe, land) {
    const head = heading('和谁组队最不容易遇到', land ? brText(shown.br) + '，从低到高' : '');
    if (!land) return head + '<p class="panel empty">先选国家，或在「我开什么」里选一辆车。</p>';
    const name = index.foes?.[shown.rank], got = name ? await chrome().net.fetchJson('./avoid/' + name).catch(() => null) : null;
    const col = got ? got.units.indexOf(foe.u) : -1, me = at(land) + 1;
    const rows = col < 0 ? [] : got.sets.map(([code, n, ...hits]) => {
      const set = [];
      for (let c = code; c; c = Math.floor(c / 11)) set.push(c % 11);
      const range = n >= MIN && ui.wilson(hits[col], n);
      return { set, r: { n, k: hits[col], ok: n >= MIN, p: n ? hits[col] / n : 0, lo: range ? range.lo : 0, hi: range ? range.hi : 1, listed: true } };
    }).filter(x => x.r.ok && x.set.includes(me)).sort((a, b) => a.r.p - b.r.p || b.r.n - a.r.n).slice(0, COMBOS);
    if (!rows.length) return head + '<p class="panel empty">对面很少带它，按队友分不出高低。</p>';
    const alone = stat(shown.got, 'all', foe.u, land);
    return heading('和谁组队最不容易遇到', brText(shown.br) + (alone.ok ? '，不挑队友是 ' + pct(alone.p) + '（' + of10(alone.p) + '）' : ''))
      + lines(['队伍', '对面有它的对局', '占比', '对局'], rows.map((x, i) => {
        const others = x.set.filter(n => n !== me).map(n => index.nations[n - 1]);
        return line({ key: x.set.join('-'), r: x.r, place: String(i + 1), go: '', name: named(land, nation(land).short, 0, true) + others.map(tag => '<span>+</span>' + named(tag, nation(tag).short)).join('') });
      }), 'has-place');
  }
  async function dodge(state, foe, place) {
    const { rank, land, win, got, ranks } = shown, here = stat(got, win, foe.u, land);
    const near = await Promise.all(ranks.filter(r => Math.abs(r - rank) <= 3).map(async r => ({ rank: r, br: brOf(r), got: await file(r) })));
    const lands = NATIONS.map(tag => ({ tag, r: stat(got, win, foe.u, tag) })).sort((a, b) => b.r.ok - a.r.ok || (a.r.ok ? a.r.p - b.r.p : 0) || b.r.n - a.r.n);
    const best = lands.find(x => x.r.ok && x.tag !== land);
    let words = '', move = null;
    if (here.ok && best) {
      const gain = here.p - best.r.p, how = best.r.p < RARE ? '几乎遇不到' : '10 局' + tenth(best.r.p);
      if (gain >= .1 || best.r.p < RARE && here.p >= 2 * RARE) { words = (land ? '换成' : '开') + landName(best.tag) + (best.r.p < RARE ? how : '，' + how) + '。'; move = best.tag; }
      else if (land && here.p >= RARE) words = gain > 0 ? '换国家差别不大。' : '同权重里，这国最不容易遇到它。';
    }
    const own = land && land === foe.land && here.ok && here.p < RARE ? '同国很少当对手。' : '';
    const insight = ui.insightHtml(here.ok
      ? { title: `${place}，<em data-swap>${answer(here)}</em>。${words}`, body: own + NOTE, tone: '', facts: counted(here) }
      : { title: place + ' 局数太少，说不准', body: '换个权重或时间看看。', tone: 'warn' });
    const combos = near.filter(x => Math.abs(x.rank - rank) <= 2).flatMap(x => NATIONS.map(tag => ({ ...x, tag, r: stat(x.got, win, foe.u, tag) }))).filter(x => x.r.ok)
      .sort((a, b) => a.r.hi - b.r.hi || b.r.n - a.r.n).slice(0, COMBOS); // by the upper end of the range: a few battles do not win
    const heads = (who, games = true) => [who, '对面有它的对局', '占比', ...(games ? ['对局'] : [])];
    const go = (br, tag) => 'data-queue="' + brText(br) + '|' + tag + '"';
    const results = await partners(foe, land) + heading('换个国家', brText(shown.br) + '，从最不容易遇到排起')
      + lines(heads('国家'), lands.map(x => line({ key: x.tag, r: x.r, here: x.tag === land, go: go(shown.br, x.tag), name: named(x.tag, landName(x.tag), 0, x.tag === land) })))
      + heading('换个权重', land ? landName(land) : '全部国家')
      + lines(heads('权重', Boolean(land)), near.map(x => line({ key: brText(x.br), games: Boolean(land), r: stat(x.got, win, foe.u, land), here: x.rank === rank, go: go(x.br, land), name: named('', brText(x.br), 0, x.rank === rank) })))
      + heading('最不容易遇到的排法', brText(brOf(Math.max(ranks[0], rank - 2))) + ' 到 ' + brText(brOf(Math.min(ranks.at(-1), rank + 2))) + '，点一行换过去')
      + (combos.length ? lines(heads('国家和权重'), combos.map((x, i) => line({ key: x.tag + x.rank, r: x.r, place: String(i + 1), here: x.tag === land && x.rank === rank, go: go(x.br, x.tag), name: named(x.tag, landName(x.tag), x.br) })), 'has-place')
        : '<p class="panel empty">附近几个权重局数都太少。</p>');
    return { insight: move ? insight.replace('</div><dl', `<p class="insight-next"><button type="button" class="outline" data-queue="${brText(shown.br)}|${move}">改看${landName(move)}</button></p></div><dl`) : insight,
      results, label: '对面有它', value: here.ok ? here.p : null, text: here.ok ? pct(here.p) : '—', note: here.ok ? place + (land ? ' · ' + num(here.n) + ' 局' : '') : place + ' · 局数太少' };
  }

  const how = `<details class="how kd-how" data-details="ga-how"><summary>怎么算的${icon('down')}</summary>
    <p>看你这队最高权重的那辆车。一局里对面只要有人带了某辆车，就算遇到，不一定开出来。载具包括坦克、防空、飞机和直升机。</p>
    <p>占比 = 带了它的对局 ÷ 全部对局。横条上的细线是真实数字最可能落在的范围。不到 ${MIN} 局不给百分比。</p><p>局数按队算：一场对战两边各算一次，队里有几个国家就各算一局。</p></details>`;

  /** What app.js puts on the page. Without the data: one sentence and the way to 吃肉. */
  async function home(state) {
    const known = names(); // asked for together: none of these waits for another
    known.catch(() => {});
    table('ground', state.win === '7d' ? '7d' : 'all').catch(() => {});
    try { await open(); missing = false; } catch (problem) {
      if (!problem.missing) throw problem;
      missing = true;
      shown = null; // controls() then only marks the page, and kd-all.css puts the empty panel away
      await style();
      return { title: '陆战怎么躲开天敌', meta: '', label: '', value: null, text: '—', note: '还没有数据', bar: '陆战', extra: '',
        insight: ui.insightHtml({ title: problem.message, body: '先去「吃肉」看会进什么房。', tone: 'warn' }),
        results: '<div class="panel empty"><a class="outline" href="#kobe?battle=ground">去看陆战吃肉' + icon('right') + '</a></div>' };
    }
    await Promise.all([known, style()]);
    const ranks = Object.keys(index.ranks).map(Number).sort((a, b) => a - b), win = state.win === '7d' ? '7d' : 'all';
    const rank = Number(state.at) ? closest(ranks, rankOf(Number(state.at))) : await usual(win, ranks);
    shown = { rank, br: brOf(rank), ranks, land: state.land, win, got: await file(rank) };
    const foe = found(state), place = (state.land ? landName(state.land) + ' ' : '') + brText(shown.br);
    const key = [rank, state.land, win, state.cls].join();
    if (more.key !== key) more = { key, count: FIRST };
    const body = foe ? await dodge(state, foe, place) : common(state, stat(shown.got, win, -1, state.land), place);
    shown.state = { cls: state.cls };
    return { ...body, br: shown.br, unit: foe?.id || body.unit, title: foe ? `${brText(shown.br)} 怎么躲开 ${foe.name}` : `陆战 ${brText(shown.br)} 最常遇到什么`, bar: place, extra: how,
      meta: `<span><b>${num(index.games[win])}</b> 局陆战</span><span>2.63</span><span>数据到 ${esc(when(index.asof))}</span>` };
  }

  document.addEventListener('click', e => {
    if (e.target.closest?.('[data-ga-more]')) {
      const box = () => document.querySelector('#results .ga-list-box'), count = more.count;
      if (!box() || !shown) return;
      more.count += FIRST;
      ui.flip(box, () => { box().innerHTML = listHtml(shown.state); }, { items: 'li' });
      box().querySelectorAll('.kd-line')[count]?.focus({ preventScroll: true });
    }
  });

  /** For the header: how much there is and how new it is. */
  const info = async () => {
    try { const idx = await open(); return { games: idx.games.all, asof: idx.asof }; } catch { // not published: 吃肉's figures, so the header does not wait for ever
      const idx = await openKd();
      return { games: summary(idx, 'ground', 'all')?.games || 0, asof: idx.asof };
    }
  };
  return { controls, home, info };
}
