// 陆战赛事 page: tournaments (tanks, mixed, naval), their brackets, teams, pilots, vehicles, records and heat maps.
// Data, figures and words come from squadron-data.js, the look from tss.css and squadron.css, the heat maps from
// squadron-heat.js; what is new here is the tournaments themselves (ground-tss-data.js).
import * as D from './squadron-data.js?v=ia-7';
import * as G from './ground-tss-data.js?v=ia-7';

const chrome = globalThis.KobeSiteChrome, { ui } = chrome, { esc, int, pct, two, value } = D;
const root = document.getElementById('tss'), $ = q => root.querySelector(q);
const phone = () => matchMedia('(max-width: 680px)').matches;
const ICON = { find: '<circle cx="7" cy="7" r="4.8"/><path d="m10.6 10.6 3.4 3.4"/>', x: '<path d="m4 4 8 8M12 4l-8 8"/>', play: '<rect x="1.75" y="2.5" width="12.5" height="9" rx="1.5"/><path d="M5.5 14h5M8 11.5V14"/><path d="M6.75 5.25v3.5L9.75 7Z"/>' };
const svg = (name, cls = 'ui-icon') => '<svg class="' + cls + '" viewBox="0 0 16 16" aria-hidden="true">' + ICON[name] + '</svg>';
const art = (id, cls = '') => globalThis.KobeArt?.html('unit', id, cls) || '';
const when = (ts, more = {}) => chrome.formatTime(ts, { withZone: false, withYear: false, ...more });
const href = more => G.writeUrl({ ...G.readUrl(''), kind: st.kind, ...more }) || G.PAGE;
const link = (text, more, cls = 'tss-pilot') => '<a class="' + cls + '" data-go href="' + esc(href(more)) + '">' + esc(text) + '</a>';
const isTeam = id => /^[\da-z]{8,16}$/.test(id || '');
const teamLink = (name, id, cls) => (isTeam(id) ? link(name || '无名队', { view: 'teams', team: id }, cls) : '<span>' + esc(name || '无名队') + '</span>');
const pilotLink = p => link(p.nick || '没有昵称', { view: 'pilots', key: p.player_key });
const pill = (name, v, on, text) => '<button type="button" data-' + name + '="' + esc(v) + '" aria-pressed="' + on + '">' + esc(text) + '</button>';
const options = (list, now) => list.map(([v, t]) => '<option value="' + esc(v) + '"' + (String(v) === String(now) ? ' selected' : '') + '>' + esc(t) + '</option>').join('');
const blank = text => '<div class="empty">' + esc(text) + '</div>';
const shareButton = (kind, text = '导出长图') => '<button type="button" class="share-btn" data-share="' + kind + '">' + text + '</button>';
const section = (title, html) => '<section class="sq-block"><h2>' + title + '</h2>' + html + '</section>';
const two_ = (a, b) => '<div class="sb-two">' + a + b + '</div>';
const tableOf = (heads, rows, cls = '') => '<div class="scroll"><table class="sb-table ' + cls + '"><thead><tr>' + heads.map(([t, c]) => '<th scope="col"' + (c ? ' class="' + c + '"' : '') + '>' + t + '</th>').join('') + '</tr></thead><tbody>' + rows + '</tbody></table></div>';

// ── Data of the kind on show ────────────────────────────────────────────────────────────────────
const stores = new Map();
const store = kind => stores.get(kind) || stores.set(kind, { data: G.openData(kind), have: {}, known: new Map() }).get(kind);
let st = G.readUrl(location.search), data, have, known;
const use = () => ({ data, have, known } = store(st.kind));
use();
async function load(name) {
  const to = store(st.kind);
  return (to.have[name] ??= name === 'names' ? (await D.unitNames(), true) : await to.data[name]());
}
const events = () => have.events || [];
const eventOf = tid => events().find(e => e.tid === tid);
const models = new WeakMap();
const modelOf = e => models.get(e) || models.set(e, G.model(e)).get(e);

// ── Small pictures of a figure ──────────────────────────────────────────────────────────────────
const bar = v => (v == null ? '' : '<i class="sb-bar" aria-hidden="true" style="--w:' + (100 * v).toFixed(1) + '%"></i>');
const rate = v => '<span class="sb-rate"><b>' + pct(v) + '</b>' + bar(v) + '</span>';
const form = recent => '<span class="sb-form" role="img" aria-label="最近 ' + (recent || '').length + ' 局：' + D.streak(recent) + '">' + [...(recent || '')].map(r => '<i data-r="' + r + '"></i>').join('') + '</span>';
const unitTag = (id, n = 0) => { const u = D.unit(id); return '<span class="plane">' + art(id) + esc(u.name) + (n > 1 ? ' <small>× ' + n + '</small>' : '') + '</span>'; };
const cups = n => (n ? '<b class="gt-cups">' + n + ' 次</b>' : '—');

// ── Tables ──────────────────────────────────────────────────────────────────────────────────────
let middle = null;
const COLS = {
  teams: {
    titles: ['夺冠', r => cups(r.titles)], games: ['局数', r => int(r.games)], wr: ['胜率', r => rate(r.wr)], kpg: ['每局击毁'], dpg: ['每局损失'], sos: ['对手强弱', r => (r.sos == null ? '—' : '<span title="对手平均胜率 ' + pct(r.sos) + '">' + D.foes(r.sos, middle) + '</span>')],
    recent: ['最近十局', r => (r.recent ? form(r.recent) : '—')], kd: ['击毁 / 损失'], wins: ['赢了', r => int(r.wins)], apg: ['每局助攻'], cpg: ['每局占点'],
  },
  pilots: { titles: ['夺冠', r => cups(r.titles)], games: ['局数', r => int(r.games)], wr: ['胜率', r => rate(r.wr)], kpg: ['每局击毁'], dpg: ['每局阵亡'], kd: ['击毁 / 阵亡'], kills: ['总击毁', r => int(r.kills)], deaths: ['总阵亡', r => int(r.deaths)], apg: ['每局助攻'], cpg: ['每局占点'] },
  // A player may take several vehicles in one battle: kills and deaths belong to the player, not to one of them.
  units: { pick: ['出场率', r => rate(r.pick)], wr: ['胜率', r => rate(r.wr)], games: ['人次', r => int(r.games)] },
};
const USUAL = { teams: ['titles', 'games', 'wr', 'kpg', 'dpg', 'recent'], pilots: ['titles', 'games', 'wr', 'kpg', 'kd', 'kills'], units: ['pick', 'wr', 'games'] };
const SMALL = { teams: ['titles', 'games', 'wr'], pilots: ['titles', 'games', 'wr'], units: ['pick', 'wr'] };
const MIDDLE = { ...USUAL, units: ['pick', 'wr', 'games'] };
const WHO = { teams: '队伍', pilots: '选手', units: '载具' };
const COUNT = { teams: '支队伍', pilots: '名选手', units: '种载具' };
const KEEP = 'kobe.gtss.cols';
const picks = (() => { try { const v = JSON.parse(localStorage.getItem(KEEP)); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; } catch { return {}; } })();
const shown = id => { const own = Array.isArray(picks[id]) ? picks[id].filter(k => Object.hasOwn(COLS[id], k)) : null; return own?.length ? Object.keys(COLS[id]).filter(k => own.includes(k)) : phone() ? SMALL[id] : matchMedia('(max-width: 900px)').matches ? MIDDLE[id] : USUAL[id]; };
const order = id => ({ key: Object.hasOwn(COLS[id], st.sort) ? st.sort : id === 'units' ? 'pick' : 'titles', asc: st.dir === 'asc' });
const figure = (id, key, r) => (COLS[id][key][1] ? COLS[id][key][1](r) : two(value(r, key)));
const PAGE = 25;
const whole = {};
/** Cups are counted however few the battles; every other column ranks only those with enough of them. */
const sorted = (rows, key, asc) => D.ordered(key === 'titles' ? rows.map(r => (r.small ? { ...r, small: false } : r)) : rows, key, asc);

function table(id, rows, nameCell, keyOf, open) {
  const by = order(id), cols = shown(id), { rows: all, solid, thin } = sorted(rows, by.key, by.asc), last = Math.max(0, Math.ceil(all.length / PAGE) - 1), page = Math.min(st.page, last);
  if (!all.length) return blank(st.q ? '没有找到“' + st.q.trim() + '”' : '这个范围里没有记录');
  const th = k => '<th scope="col"' + (by.key === k ? ' aria-sort="' + (by.asc ? 'ascending' : 'descending') + '"' : '') + '><button type="button" data-sort="' + k + '">' + COLS[id][k][0] + '<i aria-hidden="true"></i></button></th>';
  const places = st.q ? new Map(sorted(whole[id], by.key, by.asc).rows.map((r, i) => [keyOf(r), i + 1])) : null;
  return '<div class="scroll stats-main-scroll" tabindex="0" role="region" aria-label="' + WHO[id] + '榜"><table class="sb-table"><thead><tr><th scope="col" class="rank">名次</th><th scope="col" class="t">' + WHO[id] + '</th>' + cols.map(th).join('') + '</tr></thead><tbody>' +
    all.slice(page * PAGE, (page + 1) * PAGE).map((r, i) => {
      const at = page * PAGE + i, to = open?.(r);
      return (at === solid && thin ? '<tr class="thin-line"><td colspan="' + (cols.length + 2) + '"><span>' + (solid ? '以下 ' : '') + int(thin) + ' ' + COUNT[id] + '不到 ' + data.index.minGames + ' 局，不排名次</span></td></tr>' : '') +
        '<tr data-key="' + esc(keyOf(r)) + '"' + (to ? ' data-href="' + esc(to) + '"' : '') + (r.small ? ' class="thin"' : '') + '><td class="rank">' + (r.small ? '—' : places ? places.get(keyOf(r)) : at + 1) + '</td><td class="t sb-who">' + nameCell(r) + '</td>' + cols.map(k => '<td>' + figure(id, k, r) + '</td>').join('') + '</tr>';
    }).join('') + '</tbody></table></div>' + (last ? '<div class="pager"><button type="button" data-page="' + (page - 1) + '"' + (page ? '' : ' disabled') + '>上一页</button> ' + (page + 1) + ' / ' + (last + 1) + ' <button type="button" data-page="' + (page + 1) + '"' + (page < last ? '' : ' disabled') + '>下一页</button></div>' : '');
}
const columnPicker = id => '<details class="col-picker"><summary>显示列</summary><div class="choices">' + Object.entries(COLS[id]).map(([k, [name]]) => '<label><input type="checkbox" data-col="' + k + '"' + (shown(id).includes(k) ? ' checked' : '') + '>' + name + '</label>').join('') + '</div></details>';
const searchBox = text => '<div class="tss-search-box">' + svg('find', '') + '<input type="text" aria-label="' + text + '" placeholder="' + text + '" data-search autocomplete="off" spellcheck="false" enterkeyhint="search" value="' + esc(st.q) + '"><button type="button" class="search-clear" data-clear aria-label="清空搜索"' + (st.q ? '' : ' hidden') + '>' + svg('x', '') + '</button></div>';
const filterRow = html => '<section class="filters" aria-label="筛选"><div class="line">' + html + '</div></section>';
const search = (rows, name) => { const q = D.fold(st.q); return q ? rows.filter(r => D.fold(name(r)).includes(q)) : rows; };

// ── Single battles in a list ────────────────────────────────────────────────────────────────────
const gameHref = g => href({ ...st, sid: g.sid, at: g.start });
/** me: { team } or { key }, the side the reader is following. */
function battle(g, me = null) {
  known.set(g.sid, g);
  const p = me?.key && g.board.find(x => x.player_key === me.key), own = me && (me.key ? p?.team : g.teamIds.indexOf(me.team) + 1), res = own ? D.outcome(g, own) : '';
  const who = own ? '<b class="sb-res" data-r="' + res + '">' + D.WORD[res] + '</b><span class="sb-foe">' + (me.key ? esc(g.teams[own - 1]) + ' <small>对</small> ' : '<small>对</small> ') + esc(g.teams[2 - own]) + '</span>'
    : '<span class="sb-foe">' + g.teams.map((t, i) => '<span class="' + (g.winner === i + 1 ? 'won' : '') + '">' + esc(t) + (g.winner === i + 1 ? ' <em>胜</em>' : '') + '</span>').join(' <small>对</small> ') + '</span>';
  return '<a class="sb-battle' + (own ? ' has-res' : '') + '" data-game="' + g.sid + '" data-key="' + g.sid + '" href="' + esc(gameHref(g)) + '"><time>' + when(g.start) + '</time>' + who +
    (p ? '<span class="sb-mine">' + (p.vehicles[0] ? art(p.vehicles[0]) : '') + '<span>击毁 <b>' + p.kills + '</b>' + (p.deaths ? '，阵亡 ' + p.deaths : '，活到最后') + '</span></span>' : '') +
    '<span class="sb-where">' + esc(D.mapName(g.map)) + (g.br ? ' <small>权重 ' + g.br.toFixed(1) + '</small>' : '') + '</span><span class="sb-film">' + (g.replay ? svg('play') + '<span class="sr-only">有回放</span>' : '') + '</span></a>';
}
let feed = null;
function battles(total, source, me, first) {
  feed = { total, source, me, shown: 0 };
  return '<div class="sb-battles" data-battles>' + ui.skeletonHtml(Math.min(first, total), { height: phone() ? 64 : 46, label: '正在载入对局' }) + '</div><button type="button" class="show-all" data-more hidden></button>';
}
async function moreBattles(count) {
  const mine = feed, host = $('[data-battles]'), btn = $('[data-more]');
  if (!mine || !host) return;
  btn?.setAttribute('aria-busy', 'true');
  try {
    const list = await mine.source(mine.shown, count);
    if (mine !== feed || !host.isConnected) return;
    if (!mine.shown) host.innerHTML = '';
    host.insertAdjacentHTML('beforeend', list.map(g => battle(g, mine.me)).join(''));
    ui.enter([...host.children].slice(mine.shown));
    mine.shown += list.length;
    if (btn) { btn.hidden = mine.shown >= mine.total || !list.length; btn.textContent = '再看 ' + Math.min(count, mine.total - mine.shown) + ' 局，共 ' + int(mine.total) + ' 局'; }
  } catch { if (mine === feed && host.isConnected) { if (!mine.shown) host.innerHTML = blank('对局没有载入成功'); if (btn) { btn.hidden = false; btn.textContent = '再试一次'; } } } finally { btn?.removeAttribute('aria-busy'); }
}
async function newest(from, count) {
  const out = [], d = data;
  let skip = from;
  for (const p of d.index.pages) {
    if (skip >= p.n) { skip -= p.n; continue; }
    for (const g of (await d.file(p.file)).slice(skip, skip + count - out.length)) out.push({ ...g, file: p.file });
    skip = 0;
    if (out.length >= count) break;
  }
  return out;
}

// ── Events in a list ────────────────────────────────────────────────────────────────────────────
const knockout = e => e.stages.some(s => s !== 'Swiss' && s !== 'Group');
/** An event of the list, full or the short one in index.json. */
function eventCard(e, mine = '') {
  const champ = e.champion ? (mine && e.champion.id === mine ? '<b class="gt-won">夺冠</b>' : '<span class="gt-champ">冠军 <b>' + esc(e.champion.name) + '</b></span>') : '<span class="gt-open">' + G.STATE_WORD[knockout(e) ? 'pending' : 'open'] + '</span>';
  return '<a class="gt-event" data-go data-key="ev' + e.tid + '" href="' + esc(href({ ev: e.tid })) + '"><span class="gt-event__top"><time>' + when(e.start, { dateOnly: true }) + '</time><b>' + esc(e.format || '') + '</b></span><strong>' + esc(e.title) + '</strong><small>' + esc([G.stagesWord(e), int(Array.isArray(e.teams) ? e.teams.length : e.teams) + ' 队', int(e.games) + ' 局'].filter(Boolean).join(' · ')) + '</small>' + champ + '</a>';
}

// ── One event ───────────────────────────────────────────────────────────────────────────────────
function side(m, k, ev) {
  const id = m['team_' + k], won = !!id && id === m.series_winner;
  return '<div class="side ' + (won ? 'won' : '') + '"><span>' + (id ? teamLink(ev.names.get(id), id, 'gt-team') : m.series_winner ? '轮空' : '待定') + (won ? '<span class="sr-only">（胜）</span>' : '') + '</span><b>' + (id ? m['score_' + k] : '') + '</b></div>';
}
function card(m, ev, label) {
  const many = m.games.length > 1;
  return '<article class="match" data-key="m' + m.mid + '" aria-label="' + esc(label) + '"><div class="match-id"><span>' + (many ? m.games.length + ' 局' : m.games[0]?.map ? esc(D.mapName(m.games[0].map)) : '') + '</span></div>' + side(m, 'a', ev) + side(m, 'b', ev) +
    '<div class="strip">' + m.games.map((g, i) => {
      const text = (many ? ['第 ' + (i + 1) + ' 局', g.map && D.mapName(g.map)].filter(Boolean).join(' · ') : '') + (g.file ? (many ? ' · ' : '') + '看这一局' : '');
      return (g.file ? '<button type="button" data-game="' + g.sid + '" data-file="' + esc(g.file) + '" data-at="' + g.start + '">' + esc(text) + '</button>' : text ? '<small>' + esc(text) + '</small>' : '') +
        (D.replayHref(g) ? '<a class="gt-replay" href="' + esc(D.replayHref(g)) + '" target="_blank" rel="noopener">回放</a>' : '');
    }).join('') + '</div></article>';
}
function tree(ev) {
  const knock = ev.series.filter(m => m.from !== 'Swiss' && m.from !== 'Group');
  if (!knock.length) return '';
  const rail = (title, list, end = '') => {
    if (!list.length) return '';
    const cols = new Map();
    for (const m of [...list].sort((a, b) => a.round - b.round || a.pair - b.pair)) { const k = G.roundLabel(m, ev); (cols.get(k) || cols.set(k, []).get(k)).push(m); }
    return '<section class="rail"><div class="rail-head"><h3>' + title + '</h3></div><div class="rail-scroll" tabindex="0" role="region" aria-label="' + title + '"><div class="rounds">' +
      [...cols].map(([name, ms]) => '<section class="round"><h4>' + esc(name) + '<small>' + ms.length + ' 组</small></h4><div class="pairs">' + ms.map(m => card(m, ev, name)).join('') + '</div></section>').join('') + end + '</div></div></section>';
  };
  const champ = ev.champion ? '<section class="round terminal"><h4>冠军</h4><div class="champion"><strong>' + esc(ev.champion.name) + '</strong></div></section>' : '<section class="round terminal"><h4>冠军</h4><p class="gt-open">' + G.STATE_WORD.pending + '</p></section>';
  return '<div class="tree"><div class="heading"><h2>对阵图</h2></div>' + rail(ev.double ? '胜者组到冠军' : '淘汰赛', knock.filter(m => m.stage !== 'Loser' && m.stage !== 'Bronze'), champ) + rail('败者组', knock.filter(m => m.stage === 'Loser')) + rail('季军赛', knock.filter(m => m.stage === 'Bronze')) + '</div>';
}
function standings(ev) {
  const many = ev.standings.filter(s => s.stage === 'Group').length > 1;
  return ev.standings.map(s => {
    const name = s.stage === 'Group' ? (many ? String.fromCharCode(64 + s.group) + ' 组' : '小组赛') : '瑞士轮', list = ev.series.filter(m => m.from === s.stage && m.group === s.group);
    const rows = s.teams.map((r, i) => '<tr data-key="' + esc(name + r.team) + '"><td class="rank">' + (i + 1) + '</td><td class="t sb-who">' + teamLink(ev.names.get(r.team), r.team) + '</td><td>' + r.wins + '</td><td>' + r.losses + '</td><td>' + r.draws + '</td></tr>');
    return '<section class="sq-block"><h2>' + name + '积分榜</h2>' + tableOf([['名次', 'rank'], ['队伍', 't'], ['胜'], ['负'], ['平']], rows.slice(0, 8).join('') + rows.slice(8).map(x => x.replace('<tr ', '<tr hidden ')).join('')) +
      (rows.length > 8 ? '<button type="button" class="show-all" data-rest>看全部 ' + rows.length + ' 支队伍</button>' : '') +
      '<h2>' + name + '赛程</h2>' + Array.from({ length: s.round }, (_, i) => i + 1).map(n => {
        const ms = list.filter(m => m.round === n);
        return '<details class="ui-fold gt-round"' + (n === s.round ? ' open' : '') + '><summary>第 ' + n + ' 轮<small>' + ms.length + ' 组</small></summary><div class="swiss">' + ms.map(m => card(m, ev, '第 ' + n + ' 轮')).join('') + '</div></details>';
      }).join('') + '</section>';
  }).join('');
}
function eventBody(e) {
  const ev = modelOf(e), champ = ev.champion && e.teams.find(t => t.id === ev.champion.id);
  const rows = e.teams.map((t, i) => '<tr data-key="' + esc(t.id || t.name) + '"' + (i < 16 ? '' : ' hidden') + '><td class="t sb-who">' + teamLink(t.name, t.id) + (t.entryName && t.entryName !== t.name ? '<small class="sb-tag">报名叫 ' + esc(t.entryName) + '</small>' : '') + '</td><td>' + t.wins + '</td><td>' + t.losses + '</td><td class="t gt-roster">' + t.players.map(pilotLink).join('') + '</td></tr>').join('');
  return (champ ? section('冠军队员', '<p class="gt-roster">' + champ.players.filter(p => p.games).map(pilotLink).join('') + '</p>') : '') + standings(ev) + tree(ev) +
    section('参赛队伍', tableOf([['队伍', 't'], ['胜局'], ['负局'], ['队员', 't']], rows, 'gt-teams') + (e.teams.length > 16 ? '<button type="button" class="show-all" data-rest>看全部 ' + e.teams.length + ' 支队伍</button>' : ''));
}

// ── Views ───────────────────────────────────────────────────────────────────────────────────────
const best = rows => rows.filter(r => !r.small).reduce((a, b) => (!a || D.sure(b.wins, b.games) > D.sure(a.wins, a.games) ? b : a), null);
const teamRows = () => (st.fmt ? have.teams.filter(t => t.format === st.fmt) : have.teams);
const theTeam = () => have.teams?.find(t => t.id === st.team);
const roomsOf = type => [...new Set(have.units.filter(u => u.type === type && u.br != null).map(u => u.br))].sort((a, b) => b - a);
const typesNow = () => Object.keys(G.TYPES).filter(t => have.units.some(u => u.type === t));
const typeNow = () => (typesNow().includes(st.type) ? st.type : typesNow()[0]), roomNow = () => (roomsOf(typeNow()).includes(Number(st.br)) ? Number(st.br) : null);
const unitRows = () => have.units.filter(u => u.type === typeNow() && u.br === roomNow());
let person = null; // the pilot on show
const thinKind = () => (st.kind === 'ship' ? '海战打得少，一共只有 ' + int(data.index.games) + ' 局，数字先当参考。' : '');
const titlesOf = list => list.filter(e => e).map(e => eventCard(e)).join('');

const view = {
  home: {
    needs: [], title: () => G.KINDS[st.kind].name + '赛事',
    answer() {
      const x = data.index, e = (have.events || x.recentEvents).find(z => z.champion);
      return { plate: !!e, title: e ? '最近夺冠的是 <em>' + esc(e.champion.name) + '</em>' : '最近的赛事还没定出冠军', body: (e ? esc(e.title) + '。' : '') + thinKind(), facts: [['赛事', int(x.eventCount)], ['对局', int(x.games) + ' 局'], ['选手', int(x.players)]] };
    },
    filters: () => '<div class="sb-find"><div class="tss-search-box">' + svg('find', '') + '<input id="sqFind" type="text" role="combobox" aria-label="搜队伍或选手" aria-expanded="false" aria-controls="sqHits" aria-autocomplete="list" placeholder="搜队伍或选手" autocomplete="off" spellcheck="false" enterkeyhint="go" value="' + esc(st.q) + '"><button type="button" class="search-clear" data-clear aria-label="清空搜索"' + (st.q ? '' : ' hidden') + '>' + svg('x', '') + '</button></div><ul class="sb-hits" id="sqHits" role="listbox" aria-label="搜索结果" hidden></ul></div>',
    body() {
      const x = data.index, all = st.all && have.events, list = all ? have.events : x.recentEvents;
      return two_(section(all ? '全部赛事' : '最近的赛事', '<div class="gt-events">' + list.map(e => eventCard(e)).join('') + '</div>' + (!all && x.eventCount > list.length ? '<button type="button" class="show-all" data-all>看全部 ' + int(x.eventCount) + ' 个赛事</button>' : '')),
        section('最新对局', '<div class="sb-battles" data-battles>' + x.latest.map(g => battle(g)).join('') + '</div>' + (x.games > x.latest.length ? '<button type="button" class="show-all" data-more>看更早的对局</button>' : '')));
    },
    after() { feed = { total: data.index.games, source: newest, me: null, shown: data.index.latest.length }; if (st.q) hits(st.q); },
  },
  event: {
    needs: ['events', 'names'], title: () => eventOf(st.ev)?.title || '赛事', back: ['home', '全部赛事'], share: 'event',
    answer() {
      const e = eventOf(st.ev);
      if (!e) return { title: '没有找到这个赛事', body: '可能链接旧了。', tone: 'warn' };
      const ev = modelOf(e), me = ev.champion && e.teams.find(t => t.id === ev.champion.id);
      return { plate: !!ev.champion, tone: ev.champion ? '' : 'warn', title: ev.champion ? '<em>' + esc(ev.champion.name) + '</em> 夺冠' + (ev.state === 'walkover' ? '，决赛没有对手' : '') : G.STATE_WORD[ev.state],
        body: (me ? '赢了 ' + me.wins + ' 局，输了 ' + me.losses + ' 局。' : '') , facts: [['队伍', int(e.teams.length)], ['对局', int(e.games) + ' 局'], ['赛制', e.format + ' ' + (G.modeWord[e.mode] || '')]] };
    },
    body: () => (eventOf(st.ev) ? eventBody(eventOf(st.ev)) : ''),
    after() { const e = eventOf(st.ev); if (e) ui.remember?.(e.title, G.PAGE + href({ ev: e.tid }), G.KINDS[st.kind].name + '赛事'); },
  },
  teams: {
    needs: ['teams'], title: () => '队伍榜',
    answer() {
      const rows = teamRows(), cup = rows.reduce((a, b) => (!a || b.titles > a.titles || b.titles === a.titles && b.games > a.games ? b : a), null);
      if (!cup) return { title: '还没有队伍', tone: 'warn' };
      return cup.titles ? { title: '夺冠最多的是 <em>' + esc(cup.name) + '</em>，' + cup.titles + ' 次', body: thinKind() || '按队员认队，改了名还算同一队。' } : { title: '还没有队伍夺冠', body: thinKind() };
    },
    filters() {
      const list = [...new Set(have.teams.map(t => t.format))].sort();
      return filterRow((list.length > 1 ? '<label>几人赛<select data-pick="fmt">' + options([['', '全部'], ...list.map(f => [f, f])], st.fmt) + '</select></label>' : '') + columnPicker('teams') + searchBox('搜队伍'));
    },
    body() { whole.teams = teamRows(); return table('teams', search(whole.teams, r => r.name + ' ' + r.names.map(n => n.name).join(' ')), r => teamLink(r.name, r.id) + '<small class="sb-tag">' + r.format + '</small>', r => r.id, r => href({ view: 'teams', team: r.id })) + method('队员换了大半就算另一支队。'); },
  },
  team: {
    needs: ['teams', 'events', 'names'], title: () => theTeam()?.name || '队伍', back: ['teams', '全部队伍'], share: 'team',
    answer() {
      const t = theTeam();
      if (!t) return { title: '没有找到这支队伍', body: '队员可能换过，链接旧了。', tone: 'warn' };
      const old = [...new Set(t.names.map(n => n.name))].filter(n => n !== t.name);
      return { title: (t.titles ? '夺冠 ' + t.titles + ' 次，' : '') + '打了 ' + int(t.games) + ' 局，赢了 ' + int(t.wins) + ' 局', body: (old.length ? '以前叫 ' + esc(old.slice(-3).join('、')) + '。' : '') + (t.small ? '局数还少，胜率先当参考。' : ''), facts: [['胜率', pct(t.wr)], ['每局击毁', two(value(t, 'kpg'))], ['几人赛', t.format]] };
    },
    body() {
      const t = theTeam();
      if (!t) return '';
      const most = Math.max(1, ...t.maps.map(m => m.games)), list = t.tids.map(eventOf);
      return two_(section('队员', '<ul class="sb-shares">' + t.players.slice(0, 12).map(p => '<li>' + pilotLink(p) + '<span class="sb-of"><i style="--w:' + (100 * p.games / t.players[0].games).toFixed(1) + '%"></i>' + p.games + ' 局</span></li>').join('') + '</ul>'),
        section('常用阵容', '<ol class="sb-lineups">' + t.lineups.map(l => '<li><p><b>' + l.games + ' 局</b>，赢 ' + l.wins + ' 局</p><div>' + D.grouped(l.vehicles, id => D.unit(id).name).map(([id, n]) => unitTag(id, n)).join('') + '</div></li>').join('') + '</ol>')) +
        two_(section('各地图', tableOf([['地图', 't'], ['局数'], ['胜率']], t.maps.slice(0, 8).map(m => '<tr data-key="' + esc(m.map) + '"><td class="t"><span class="sb-share" style="--w:' + (100 * m.games / most).toFixed(1) + '%">' + esc(D.mapName(m.map)) + '</span></td><td>' + m.games + '</td><td>' + rate(m.wr) + '</td></tr>').join(''))),
          section('参加过的赛事', '<div class="gt-events">' + list.filter(Boolean).slice(0, 8).map(e => eventCard(e, t.id)).join('') + '</div>')) +
        section('最近对局', battles(t.matches.length, (a, n) => data.games(t.matches.slice(a, a + n)), { team: t.id }, 8));
    },
    after() { const t = theTeam(); if (t) { moreBattles(8); ui.remember?.(t.name, G.PAGE + href({ view: 'teams', team: t.id }), G.KINDS[st.kind].name + '队伍'); } },
  },
  pilots: {
    needs: ['pilots'], title: () => '选手榜',
    answer() {
      const rows = have.pilots, cup = rows.reduce((a, b) => (!a || b.titles > a.titles || b.titles === a.titles && b.games > a.games ? b : a), null);
      if (!cup) return { title: '还没有选手', tone: 'warn' };
      return { title: cup.titles ? '夺冠最多的是 <em>' + esc(cup.nick) + '</em>，' + cup.titles + ' 次' : '打得最多的是 <em>' + esc(rows[0].nick) + '</em>', body: thinKind() || '夺冠按账号算，改了名也算同一个人。' };
    },
    filters: () => filterRow(columnPicker('pilots') + searchBox('搜选手')),
    body() { whole.pilots = have.pilots; return table('pilots', search(whole.pilots, r => r.nick), r => pilotLink(r) + (r.clan ? '<small class="sb-tag">' + esc(r.clan) + '</small>' : ''), r => r.player_key, r => href({ view: 'pilots', key: r.player_key })) + method(); },
  },
  pilot: {
    needs: ['pilot', 'events', 'names'], title: () => person?.nick || '选手', back: ['pilots', '全部选手'], share: 'pilot',
    answer() {
      const p = person;
      if (!p) return { title: '没有找到这名选手', body: '还没打过这类赛事，或者链接旧了。', tone: 'warn' };
      const old = p.nicks.slice(1, 4);
      return { title: (p.titles ? '夺冠 ' + p.titles + ' 次，' : '') + '打了 ' + int(p.games) + ' 局，赢了 ' + int(p.wins) + ' 局', body: '共击毁 ' + int(p.kills) + ' 个，阵亡 ' + int(p.deaths) + ' 次。' + (old.length ? '以前叫 ' + esc(old.join('、')) + '。' : ''), lead: p.vehicles[0]?.id, facts: [['胜率', pct(p.wr)], ['每局击毁', two(value(p, 'kpg'))], ['每局阵亡', two(value(p, 'dpg'))]] };
    },
    body() {
      const p = person;
      if (!p) return '';
      const line = (rows, name) => '<ul class="sb-shares">' + rows.slice(0, 8).map(r => '<li>' + name(r) + '<span class="sb-of"><i style="--w:' + (100 * r.games / p.games).toFixed(1) + '%"></i>' + r.games + ' 局</span></li>').join('') + '</ul>';
      const won = p.titleTids.map(eventOf).filter(Boolean);
      return (won.length ? section('夺冠的赛事', '<div class="gt-events">' + titlesOf(won) + '</div>') : '') +
        two_(section('常用载具', line(p.vehicles, v => unitTag(v.id))), section('效力过的队伍', line(p.teams, t => '<span>' + teamLink(t.name, t.id) + ' <small>' + t.format + '</small></span>') + '<p class="sb-dossier"><a class="sb-out" href="./pilot.html?key=' + p.player_key + '">看飞行员档案</a></p>')) +
        section('全部对局', battles(p.matches.length, (a, n) => data.games(p.matches.slice(a, a + n)), { key: p.player_key }, 10));
    },
    after() { if (person) { moreBattles(10); ui.remember?.(person.nick, G.PAGE + href({ view: 'pilots', key: person.player_key }), G.KINDS[st.kind].name + '赛事选手'); } },
  },
  units: {
    needs: ['units', 'names'], title: () => '载具榜',
    answer() {
      const rows = unitRows(), top = rows.reduce((a, b) => (!a || b.pick > a.pick ? b : a), null), win = best(rows), kind = G.TYPES[typeNow()];
      if (!top) return { title: '这个权重没有' + kind + '出场', tone: 'warn' };
      return { title: '开得最多的' + kind + '是 <em>' + esc(D.unit(top.id).name) + '</em>', body: D.tenths(top.pick) + '开它。' + (win ? (win === top ? '它也是胜率最稳的，' + pct(win.wr) + '。' : '胜率最稳的是 ' + esc(D.unit(win.id).name) + '，' + pct(win.wr) + '。') : '') + thinKind(), lead: top.id };
    },
    filters() {
      const types = typesNow(), rooms = roomsOf(typeNow());
      return filterRow((types.length > 1 ? '<div class="seg" role="group" aria-label="类型">' + types.map(t => pill('type', t, t === typeNow(), G.TYPES[t])).join('') + '</div>' : '') + (rooms.length > 1 ? '<label>权重<select data-pick="br">' + options([['', '全部权重'], ...rooms.map(b => [b, b.toFixed(1)])], roomNow() ?? '') + '</select></label>' : '') + columnPicker('units') + searchBox('搜载具'));
    },
    body() { whole.units = unitRows(); return table('units', search(whole.units, r => D.unit(r.id).name + ' ' + r.id), r => { const u = D.unit(r.id); return '<span class="plane sb-unit">' + art(r.id) + '<span><b>' + esc(u.name) + '</b>' + (u.nation ? '<small>' + u.nation + '</small>' : '') + '</span></span>'; }, r => r.id) + method('一局里能换几辆车，击毁和阵亡分不清是哪辆的，所以不列。出场率是出战的人里开它的比例，一人一局算一次。'); },
  },
  records: {
    needs: ['records'], title: () => '单局纪录',
    answer() { const r = have.records.find(x => x.metric === 'kills'); return r ? { title: '一局最多击毁 <em>' + r.value + '</em> 个，' + esc(r.nick), body: '点一条纪录看那一局。' } : { title: '还没有纪录', tone: 'warn' }; },
    body: () => '<div class="sb-records">' + G.METRICS.map(([metric, name, noun]) => {
      const rows = have.records.filter(r => r.metric === metric), attr = r => ' data-game="' + r.sid + '" data-file="' + esc(r.file) + '" href="' + esc(href({ view: 'records', sid: r.sid })) + '"';
      const row = r => '<li data-key="' + metric + r.sid + r.player_key + '"><a' + attr(r) + '><span class="sb-no">' + (1 + rows.findIndex(x => x.value === r.value)) + '</span><span class="sb-name">' + esc(r.nick) + (r.clan ? ' <small>' + esc(r.clan) + '</small>' : '') + '</span><b>' + int(r.value) + '</b></a></li>';
      return !rows.length ? '' : '<section class="sb-record"><h2>' + name + '</h2><a class="sb-first"' + attr(rows[0]) + '><strong>' + int(rows[0].value) + '<small>' + noun + '</small></strong><span>' + esc(rows[0].nick) + (rows[0].clan ? ' <small>' + esc(rows[0].clan) + '</small>' : '') + '</span></a><ol>' + rows.slice(1, 5).map(row).join('') + '</ol>' +
        (rows.length > 5 ? '<details class="ui-fold"><summary>看前 ' + rows.length + '</summary><ol>' + rows.slice(5).map(row).join('') + '</ol></details>' : '') + '</section>';
    }).join('') + '</div>',
  },
  heat: { needs: ['heatPage'], title: () => heatPage?.title(st) || '热力图', body: () => '<div class="sb-heat"></div>', after: () => { heatPage.mount($('.sb-heat'), heatHost); }, leave: () => heatPage?.unmount() },
};
const method = (more = '') => '<details class="method ui-fold"><summary>怎么算的</summary><p>胜率是赢的局数除以总局数，平局算没赢。击毁包括地面和空中。' + more + '</p></details>';
const nameOf = s => (s.view === 'home' && s.ev ? 'event' : s.view === 'teams' && s.team ? 'team' : s.view === 'pilots' && s.key ? 'pilot' : s.view);
const name = () => nameOf(st), now = () => view[name()];

// ── Drawing ─────────────────────────────────────────────────────────────────────────────────────
root.innerHTML = '<header class="ui-head page-head">' + ui.headParts + '<h1 tabindex="-1"></h1><p class="ui-head__meta"></p><div class="ui-head__actions"></div></header><div class="tss-answer-slot"><div class="tss-answer"></div></div><div class="tss-filters-slot"></div><section class="body" aria-label="赛事内容"></section><p class="sr-only" role="status"></p><dialog class="tss-modal"></dialog>';
const head = $('.ui-head'), answer = $('.tss-answer'), plate = answer.parentElement, filters = $('.tss-filters-slot'), body = $('.body'), dialog = $('dialog'), said = $('[role=status]');
const ROWS = 'tbody tr[data-key], .sb-battle[data-key], .gt-event, .match[data-key], .sb-record';

/** The number at the right end of the head: what the answer below says first, else how many battles there are. */
function headNumber(loaded = true) {
  const x = data.index, a = loaded && x && now().answer?.(), first = a?.facts?.[0];
  ui.pageHead(head, { ...(first ? { label: first[0], text: String(first[1]).replace(/<[^>]*>/g, ''), note: name() === 'home' ? '从 ' + when(x.start, { dateOnly: true }) + ' 起' : '' } : { label: '对局', text: x ? int(x.games) : '—', note: x ? '从 ' + when(x.start, { dateOnly: true }) + ' 起' : '正在载入' }), art: a?.lead || { tank: 'us_m1a2_sep2_abrams', ship: 'germ_battleship_bismarck' }[st.kind] || 'ka_52' });
}
function drawHead(loaded) {
  const v = now(), x = data.index;
  $('h1').textContent = v.title();
  const e = name() === 'event' && eventOf(st.ev);
  head.querySelector('.ui-head__meta').innerHTML = e ? '<span>' + G.KINDS[st.kind].name + '赛事 <b>' + when(e.start, { withYear: true }) + '</b> ' + chrome.shortLabel() + '</span>' : x ? '<span>最近一局 <b>' + when(x.end) + '</b> ' + chrome.shortLabel() + '</span>' : '<span>陆战赛事</span>';
  head.querySelector('.ui-head__actions').innerHTML = (v.back ? '<button type="button" class="back" data-view="' + v.back[0] + '">' + v.back[1] + '</button>' : '') +
    '<div class="seg gt-kinds" role="group" aria-label="比赛类型">' + Object.entries(G.KINDS).map(([k, d]) => pill('kind', k, k === st.kind, d.name)).join('') + '</div>' +
    (x ? '<nav class="seg tss-tabs" aria-label="赛事分区">' + Object.entries(G.VIEWS).map(([k, t]) => pill('view', k, k === st.view, t)).join('') + '</nav>' + (st.view !== 'heat' && !(name() === 'home') ? shareButton(v.share || 'board') : '') : '');
  headNumber(loaded);
  document.title = (name() === 'home' ? '' : v.title() + ' · ') + G.KINDS[st.kind].name + '赛事 · KOBE';
}
function drawAnswer() {
  const a = now().answer?.();
  plate.hidden = !a;
  if (!a) { answer.innerHTML = ''; return; }
  answer.innerHTML = ui.insightHtml({ tone: '', body: '', ...a, facts: a.facts?.slice(1) }); // the first one stands in the head
}
function drawBody() { const mark = held(); body.innerHTML = now().body(); mark(); }
function draw() {
  root.dataset.view = st.view;
  root.dataset.page = name();
  const mark = held();
  drawHead(); drawAnswer(); filters.innerHTML = now().filters?.() || ''; body.innerHTML = now().body();
  mark();
}
/** Redrawing replaces the control that was used; the keyboard goes back to its successor. */
function held() {
  const el = document.activeElement, key = root.contains(el) && !dialog.contains(el) && ['sort', 'page', 'type', 'kind', 'pick', 'col', 'view', 'more', 'all', 'search'].find(k => k in el.dataset);
  const at = key && '[data-' + key + (el.dataset[key] ? '="' + CSS.escape(el.dataset[key]) + '"' : '') + ']', caret = key === 'search' ? el.selectionStart : null;
  return () => { if (!at || document.activeElement !== document.body) return; const next = $(at) || (key === 'page' && $('.pager button:not(:disabled)')); next?.focus({ preventScroll: true }); if (caret != null) next?.setSelectionRange(caret, caret); };
}
function wait() {
  root.dataset.view = st.view; root.dataset.page = name();
  drawHead(false);
  plate.hidden = st.view === 'heat';
  answer.innerHTML = '<div class="ui-insight" aria-hidden="true"></div>';
  filters.innerHTML = '';
  body.innerHTML = ui.skeletonHtml(12, { height: 46, label: '正在载入' });
}
function broken(err) {
  // A kind that is not published yet is normal: one sentence, the other kinds stay one press away.
  const none = /404/.test(String(err?.message));
  if (!none) console.error(err);
  plate.hidden = true; filters.innerHTML = '';
  drawHead();
  body.innerHTML = '<div class="empty"><p>' + (none ? G.KINDS[st.kind].name + '赛事数据还没有上线' : '数据没有载入成功，检查网络后再试') + '</p>' + (none ? '' : '<button type="button" data-retry>再试一次</button>') + '</div>';
  chrome.setStatus({ state: 'offline', text: none ? '还没有数据' : '载入失败' });
}
let heatPage = null;
async function get(key) {
  if (key === 'heatPage') { if (!heatPage) { const [m] = await Promise.all([import('./squadron-heat.js?v=ia-2'), sheet('./tactical-simple.css')]); heatPage = m; } return; }
  if (key === 'pilot') { const want = st.key, d = data, p = await d.pilot(want); if (want === st.key && d === data) person = p; return; }
  await load(key);
  if (key === 'teams') middle = D.median(have.teams.filter(t => !t.small).map(t => t.sos)) ?? .5;
}
const ready = key => (key === 'pilot' ? person?.player_key === st.key : key === 'heatPage' ? !!heatPage : !!have[key]);
const needsNow = () => [...(now().needs || []), ...(name() === 'home' && st.all ? ['events'] : [])];
const sheet = file => new Promise((ok, no) => { if (document.querySelector('link[data-heat]')) return ok(); const l = Object.assign(document.createElement('link'), { rel: 'stylesheet', href: file, onload: ok, onerror: () => { l.remove(); no(Error('样式没有载入')); } }); l.dataset.heat = ''; document.querySelector('link[href*="squadron.css"]').before(l); });

let serial = 0, place = null;
const turnOf = p => Object.keys(G.VIEWS).indexOf(p.view) * 10 + Object.keys(G.KINDS).indexOf(p.kind) * 100 + (p.sub ? 1 : 0);
const rowName = key => key && [...body.querySelectorAll('[data-key]')].find(el => el.dataset.key === key)?.querySelector('.sb-who a, strong');
function traveller(el) { $('.is-traveller')?.classList.remove('is-traveller'); const r = el?.getBoundingClientRect(); if (r && r.bottom > 0 && r.top < innerHeight) el.classList.add('is-traveller'); }
async function show({ y = null } = {}) {
  use();
  const id = ++serial, v = now(), was = place, sub = st.ev && st.view === 'home' ? 'ev' + st.ev : st.team || st.key;
  const here = { kind: st.kind, view: st.view, sub, page: name() }, moved = !was || was.kind !== here.kind || was.view !== here.view || was.sub !== here.sub;
  place = here;
  const needs = needsNow(), full = () => data.index && needs.every(ready);
  if (!moved && full()) { await ui.flip(() => body, draw, { items: ROWS, key: el => el.dataset.key || el.querySelector('h2')?.textContent }); v.after?.(); return; }
  let had = full();
  const put = () => { if (had) draw(); else wait(); if (moved && was) scrollTo(0, y ?? 0); };
  if (!was) put();
  else {
    const near = was.view === here.view && was.kind === here.kind, dir = near ? 0 : Math.sign(turnOf(here) - turnOf(was));
    view[was.page].leave?.();
    if (near) { root.classList.add('is-morph'); traveller(was.sub ? $('h1') : rowName(here.sub)); }
    if (!had) { await Promise.race([(data.index ? Promise.resolve() : data.open()).then(() => Promise.all(needsNow().map(get))).catch(() => {}), new Promise(r => setTimeout(r, 120))]); if (id !== serial) return; had = full(); }
    await ui.transition(() => { if (id !== serial) return; put(); if (near) traveller(here.sub ? $('h1') : rowName(was.sub)); }, dir);
    setTimeout(() => { if (id === serial) { traveller(null); root.classList.remove('is-morph'); } }, 600);
    if (id !== serial) return;
    if (root.contains(document.activeElement) && !document.activeElement.closest('.ui-head__actions') || document.activeElement === document.body) $('h1').focus({ preventScroll: true });
  }
  if (!had) {
    try { if (!data.index) await data.open(); await Promise.all(needsNow().map(get)); } catch (err) { if (id === serial) broken(err); return; }
    if (id !== serial) return;
    draw();
    if (y) scrollTo(0, y);
    ui.enter(body.querySelectorAll(ROWS), { max: 24 });
  }
  status();
  v.after?.();
}
function status() {
  const x = data.index;
  chrome.setStatus({ state: 'sync', text: '云端同步 · ' + int(x.games) + ' 局 · ' + int(x.eventCount) + ' 个赛事', title: G.KINDS[st.kind].name + '赛事：' + int(x.games) + ' 局，' + int(x.replays) + ' 局能看回放', footerEpoch: x.end, footerPrefix: '最近一局 ' });
}

// ── One battle ──────────────────────────────────────────────────────────────────────────────────
const FACTS = [['score', '得分'], ['kills', '击毁'], ['ground_kills', '地面'], ['air_kills', '空中'], ['naval_kills', '舰艇'], ['assists', '助攻'], ['captures', '占点'], ['deaths', '阵亡']];
let open = null;
function gameHtml(g) {
  const side = i => '<span class="team t-' + 'ab'[i] + (g.winner === i + 1 ? ' won' : '') + '">' + esc(g.teams?.[i] || '无名队') + '</span>', replay = D.replayHref(g);
  const score = g.tickets ? int(g.tickets[0]) + ' : ' + int(g.tickets[1]) : g.winner == null ? '对' : g.winner === 0 ? '平' : g.winner === 1 ? '胜 : 负' : '负 : 胜';
  const facts = g.board ? FACTS.filter(([k]) => ['score', 'kills', 'deaths'].includes(k) || g.board.some(p => p[k])) : [];
  const cells = (p, strong) => facts.map(([k]) => '<td' + (p[k] ? '' : ' class="zero"') + '>' + (strong ? '<b>' + int(p[k]) + '</b>' : int(p[k])) + '</td>').join('');
  const e = g.tid && eventOf(g.tid);
  return '<div class="modal-box"><div class="modal-head"><div class="score"><h2>' + side(0) + ' <b>' + score + '</b> ' + side(1) + '</h2><button type="button" class="close" aria-label="关闭" data-close>' + svg('x') + '</button></div>' +
    '<div class="game-bar"><h3>' + esc(D.mapName(g.map)) + '<small>' + (g.winner == null ? '胜负没有记录' : g.winner === 0 ? '平局' : esc(g.teams[g.winner - 1]) + ' 胜') + '</small></h3><div class="game-actions">' + (replay ? '<a class="wtcb-view is-main" data-wtcb-view="' + g.sid + '" href="' + esc(replay) + '" target="_blank" rel="noopener" aria-label="网页回放（新标签页打开）">网页回放</a>' : '') + ui.officialReplayHtml(g.sid) + (g.board ? shareButton('game', '导出这局') : '') + '</div></div></div>' +
    '<p class="modal-meta">' + [when(g.start, { withYear: true, withZone: true }), g.duration && '打了 ' + D.clock(g.duration), g.br && '权重 ' + g.br.toFixed(1), g.tickets && '比分是两队剩下的票数'].filter(Boolean).map(esc).join('　') + (g.tid ? '　' + link(e?.title || '看这个赛事', { ev: g.tid }) : '') + '</p>' +
    (!g.board ? ui.skeletonHtml(16, { height: 58, label: '正在载入计分板' }) : '<div class="scroll" tabindex="0" role="region" aria-label="计分板"><table class="board"><thead><tr><th scope="col">选手</th>' + facts.map(([, n]) => '<th scope="col">' + n + '</th>').join('') + '</tr></thead>' + D.sides(g).map(s =>
      '<tbody><tr class="sb-side"><th scope="rowgroup"><span class="team t-' + 'ab'[s.side - 1] + '">' + teamLink(s.clan, g.teamIds?.[s.side - 1]) + '</span><small>' + s.result + (s.drove < s.seats.length ? '，' + s.drove + ' 人出战' : '') + '</small></th>' + cells({ ...s.total, naval_kills: s.seats.reduce((n, p) => n + (p.naval_kills || 0), 0) }, true) + '</tr>' +
      s.seats.map(p => '<tr' + (p.vehicles.length ? '' : ' class="thin"') + '><td>' + pilotLink(p) + '<span class="seat"><i class="t-' + 'ab'[s.side - 1] + '"></i><span>' + (p.vehicles.length ? p.vehicles.map(id => unitTag(id)).join('') : '没有上场') + '</span></span></td>' + (p.vehicles.length ? cells(p) : '<td colspan="' + facts.length + '"></td>') + '</tr>').join('') + '</tbody>').join('') + '</table></div>') + '</div>';
}
async function openGame(sid, { file = '', at = 0 } = {}) {
  use();
  const mine = open = { sid, g: null }, first = known.get(sid);
  dialog.setAttribute('aria-label', first ? first.teams.join(' 对 ') : '单局');
  const quick = first?.board && have.names;
  dialog.innerHTML = first ? gameHtml(quick ? first : { ...first, board: null }) : '<div class="modal-box"><div class="modal-head"><div class="score"><h2>正在载入这一局</h2><button type="button" class="close" aria-label="关闭" data-close>' + svg('x') + '</button></div></div>' + ui.skeletonHtml(16, { height: 58, label: '正在载入计分板' }) + '</div>';
  if (!dialog.open) dialog.showModal();
  if (quick) { mine.g = first; return; }
  try {
    if (!data.index) await data.open();
    const [g] = await Promise.all([first?.board ? first : data.game(sid, { file: file || first?.file, at: at || first?.start }), load('names')]);
    if (open !== mine) return;
    if (!g) { dialog.querySelector('.ui-skel').outerHTML = blank('没有找到这一局，数据可能已经更新'); return; }
    known.set(sid, g); mine.g = g;
    if (!st.at) { st.at = g.start; address(false); }
    dialog.setAttribute('aria-label', g.teams.join(' 对 '));
    const focused = document.activeElement?.closest?.('[data-close]');
    dialog.innerHTML = gameHtml(g);
    if (focused) dialog.querySelector('[data-close]').focus({ preventScroll: true });
    ui.enter(dialog.querySelectorAll('tbody tr'), { max: 16, y: 6 });
  } catch (err) { console.error(err); if (open === mine) { const s = dialog.querySelector('.ui-skel'); if (s) s.outerHTML = '<div class="empty"><p>计分板没有载入成功</p><button type="button" data-again>再试一次</button></div>'; } }
}
dialog.addEventListener('close', () => {
  open = null;
  if (!st.sid) return;
  st.sid = ''; st.at = 0;
  if (history.state?.battle) history.back(); else address(false);
});

// ── Address and history ─────────────────────────────────────────────────────────────────────────
function address(push, state = null) {
  const url = location.pathname + G.writeUrl(st);
  if (push) { history.replaceState({ ...history.state, y: scrollY }, ''); history.pushState(state, '', url); } else history.replaceState(state ?? history.state, '', url);
}
function go(next, push = true) { st = next; address(push); show(); }
const visit = search => { const next = G.readUrl(search); if (dialog.open) { st.sid = ''; dialog.close(); } go(next); };
addEventListener('popstate', () => {
  const next = G.readUrl(location.search), y = history.state?.y ?? 0, same = G.writeUrl({ ...next, sid: '' }) === G.writeUrl({ ...st, sid: '' });
  st = next;
  if (st.sid) { if (open?.sid !== st.sid) openGame(st.sid, { at: st.at }); } else if (dialog.open) dialog.close();
  if (!same) { if (st.view === 'heat' && place?.view === 'heat' && place.kind === st.kind) heatPage?.sync(); else show({ y }); }
});

// ── Search on the first screen ──────────────────────────────────────────────────────────────────
let asked = 0, choice = -1;
async function hits(text) {
  const id = ++asked, list = $('#sqHits'), input = $('#sqFind'), q = text.trim();
  if (!list) return;
  const shut = () => { list.hidden = true; input.setAttribute('aria-expanded', 'false'); input.removeAttribute('aria-activedescendant'); };
  if (!q) return shut();
  const unfold = html => { const was = list.hidden; list.innerHTML = html; list.hidden = false; input.setAttribute('aria-expanded', 'true'); if (was) ui.enter(list, { y: -4 }); };
  if (!have.teams || !have.pilots) unfold('<li class="ui-find__group" role="presentation">正在找…</li>');
  try { await Promise.all([get('teams'), get('pilots')]); } catch { if (id === asked) unfold('<li class="ui-find__group" role="presentation">名单没有载入成功，改一个字再试</li>'); return; }
  if (id !== asked || !list.isConnected) return;
  const teams = D.find(have.teams, q, t => t.name, 5), pilots = D.find(have.pilots, q, p => p.nick, 7);
  choice = teams.length || pilots.length ? 0 : -1;
  let i = 0;
  const row = (r, text, more, extra) => '<li role="option" id="sqHit' + i + '" aria-selected="' + (i++ === choice) + '"><a data-go tabindex="-1" href="' + esc(href(more)) + '"><b>' + esc(text) + '</b><small>' + extra + int(r.games) + ' 局，胜率 ' + pct(r.wr, 0) + '</small></a></li>';
  unfold((teams.length ? '<li class="ui-find__group" role="presentation">队伍</li>' + teams.map(t => row(t, t.name, { view: 'teams', team: t.id }, t.format + ' · ')).join('') : '') +
    (pilots.length ? '<li class="ui-find__group" role="presentation">选手</li>' + pilots.map(p => row(p, p.nick, { view: 'pilots', key: p.player_key }, p.clan ? esc(p.clan) + ' · ' : '')).join('') : '') || '<li class="ui-find__group" role="presentation">没有找到“' + esc(q) + '”</li>');
  if (choice >= 0) input.setAttribute('aria-activedescendant', 'sqHit0');
}
function pickHit(step) {
  const list = [...root.querySelectorAll('#sqHits [role="option"]')];
  if (!list.length) return;
  choice = (choice + step + list.length) % list.length;
  list.forEach((el, i) => el.setAttribute('aria-selected', String(i === choice)));
  list[choice].scrollIntoView({ block: 'nearest' });
  $('#sqFind').setAttribute('aria-activedescendant', list[choice].id);
}

// ── Images ──────────────────────────────────────────────────────────────────────────────────────
let shareLoad = null;
const shareSource = () => ({
  D: { ...D, METRICS: G.METRICS, TYPES: G.TYPES, readUrl: G.readUrl, writeUrl: G.writeUrl }, G, data, load: get, have, when, order, whole, modelOf,
  board: ['teams', 'pilots', 'units'].includes(st.view) ? st.view : 'teams', st: { ...st, type: have.units ? typeNow() : st.type, br: have.units ? roomNow() : null }, names: chrome.shortLabel(),
  async rows(id, { type, br, fmt }) { await get(id); if (id === 'units') { await get('names'); return have.units.filter(u => u.type === type && String(u.br ?? '') === String(br)); } return id === 'teams' ? have.teams.filter(t => !fmt || t.format === fmt) : have.pilots; },
  middle: () => middle, team: st.team, key: st.key, ev: st.ev, game: open?.g || null,
});
async function openShare(from) {
  from.setAttribute('aria-busy', 'true');
  try { (await (shareLoad ||= import('./share-ground-tss.js?v=ia-10'))).openGroundTss(shareSource(), { kind: from.dataset.share, from }); } catch (err) { console.error(err); shareLoad = null; chrome.toast('长图功能没能载入，检查网络后再点一次'); } finally { from.removeAttribute('aria-busy'); }
}

// ── Heat maps ───────────────────────────────────────────────────────────────────────────────────
// The one place this page reads a heat map: squadron-heat.js through env.data.file (ground and air layers land there).
const heatHost = { get data() { return data; }, get st() { return st; }, get what() { return G.KINDS[st.kind].name + '赛事'; }, get page() { return G.PAGE + '?' + (st.kind === 'tank' ? '' : 'kind=' + st.kind + '&'); }, ui, chrome, address, mapName: D.mapName, esc };

// ── Input ───────────────────────────────────────────────────────────────────────────────────────
root.addEventListener('click', e => {
  const t = e.target, el = q => t.closest(q);
  if (e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
  if (t === dialog || el('[data-close]')) { dialog.close(); return; }
  const share = el('[data-share]');
  if (share) { openShare(share); return; }
  if (el('[data-retry]')) { place = null; show(); return; }
  if (el('[data-again]')) { openGame(st.sid, { at: st.at }); return; }
  const game = el('[data-game]');
  if (game) { e.preventDefault(); const sid = game.dataset.game; st.sid = sid; st.at = known.get(sid)?.start || Number(game.dataset.at) || 0; address(true, { battle: true }); openGame(sid, { file: game.dataset.file, at: st.at }); return; }
  const to = el('a[data-go]');
  if (to) { e.preventDefault(); visit(new URL(to.href).search); return; }
  const b = el('button');
  if (b) {
    const d = b.dataset;
    if (d.view !== undefined) { if (d.view !== st.view || st.team || st.key || st.ev) go({ ...G.readUrl(''), kind: st.kind, view: d.view }); }
    else if (d.kind !== undefined) { if (d.kind !== st.kind) go({ ...G.readUrl(''), kind: d.kind, view: st.view }); }
    else if (d.sort !== undefined) { const by = order(st.view); st.dir = by.key === d.sort && !by.asc ? 'asc' : ''; st.sort = d.sort; st.page = 0; address(false); show(); }
    else if (d.page !== undefined) { st.page = Number(d.page); address(true); show(); const top = body.getBoundingClientRect().top; if (top < 0) scrollBy({ top: top - 120, behavior: ui.canMove() ? 'smooth' : 'auto' }); }
    else if (d.type !== undefined) { st.type = d.type; st.br = have.units.some(u => u.type === d.type && String(u.br) === st.br) ? st.br : ''; address(false); show(); }
    else if (d.all !== undefined) { st.all = '1'; address(false); b.setAttribute('aria-busy', 'true'); get('events').then(() => show(), () => { b.removeAttribute('aria-busy'); chrome.toast('赛事列表没有载入成功，再点一次'); }); }
    else if (d.more !== undefined) moreBattles(10);
    else if (d.rest !== undefined) { const block = b.previousElementSibling, rows = [...block.querySelectorAll('tr[hidden]')]; for (const r of rows) r.hidden = false; b.remove(); ui.enter(rows); block.setAttribute('tabindex', '-1'); block.focus({ preventScroll: true }); }
    else if (d.clear !== undefined) { const input = b.parentElement.querySelector('input'); input.value = ''; input.focus(); typed(input); }
    return;
  }
  const row = el('tr[data-href]');
  if (row && !getSelection()?.toString()) visit(new URL(row.dataset.href, location.href).search);
});
let typing = 0;
function typed(input) {
  st.q = input.value.slice(0, 120); st.page = 0;
  input.parentElement.querySelector('[data-clear]').hidden = !st.q;
  if (input.id === 'sqFind') { address(false); hits(st.q); return; }
  clearTimeout(typing);
  typing = setTimeout(() => { address(false); ui.flip(() => body, drawBody, { items: ROWS, key: el => el.dataset.key }); said.textContent = $('.empty') ? '没有找到' : ''; }, 90);
}
root.addEventListener('input', e => { if (e.target.matches('[data-search], #sqFind')) typed(e.target); });
root.addEventListener('focusin', e => { if (e.target.id === 'sqFind' && e.target.value) hits(e.target.value); });
root.addEventListener('focusout', e => { if (e.target.id === 'sqFind') setTimeout(() => { if (document.activeElement?.id !== 'sqFind' && $('#sqHits')) { $('#sqHits').hidden = true; $('#sqFind').setAttribute('aria-expanded', 'false'); } }, 150); });
root.addEventListener('keydown', e => {
  if (e.target.id !== 'sqFind' || e.isComposing) return;
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); pickHit(e.key === 'ArrowDown' ? 1 : -1); }
  else if (e.key === 'Enter') { const a = $('#sqHits [aria-selected="true"] a'); if (a) { e.preventDefault(); visit(new URL(a.href).search); } }
  else if (e.key === 'Escape' && !$('#sqHits').hidden) { e.preventDefault(); $('#sqHits').hidden = true; e.target.setAttribute('aria-expanded', 'false'); }
});
root.addEventListener('change', e => {
  const { pick, col } = e.target.dataset;
  if (pick) { st[pick] = e.target.value; st.page = 0; address(false); show(); }
  if (col) {
    const list = Object.keys(COLS[st.view]).filter(k => (k === col ? e.target.checked : shown(st.view).includes(k)));
    if (!list.length) { e.target.checked = true; return; }
    picks[st.view] = list;
    try { localStorage.setItem(KEEP, JSON.stringify(picks)); } catch { /* only for this visit */ }
    drawBody();
  }
});
document.addEventListener('click', e => { for (const d of root.querySelectorAll('.col-picker[open]')) if (!d.contains(e.target)) d.open = false; });
document.addEventListener('keydown', e => { const d = e.key === 'Escape' && root.querySelector('.col-picker[open]'); if (d) { d.open = false; d.querySelector('summary').focus(); } });
chrome.onTzChange(() => { if (!data.index || st.view === 'heat') { drawHead(); return; } show(); });

// ── Start ───────────────────────────────────────────────────────────────────────────────────────
show().then(() => { root.dataset.ready = ''; });
if (st.sid) openGame(st.sid, { at: st.at });
