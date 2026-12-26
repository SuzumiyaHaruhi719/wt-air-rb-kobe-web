// 联队战 page: clans, pilots, vehicles, single battles, records and the ground heat maps.
// Look and controls are the tournament page's (tss.css), movement is site-nav.js. The first screen reads index.json
// only; every other list is read when its view is opened. The heat maps and the images are separate files.
import * as D from './squadron-data.js?v=ia-7';

const chrome = globalThis.KobeSiteChrome, { ui } = chrome, { esc, int, pct, two, value } = D;
const root = document.getElementById('tss'), $ = q => root.querySelector(q);
const phone = () => matchMedia('(max-width: 680px)').matches;
const ICON = { find: '<circle cx="7" cy="7" r="4.8"/><path d="m10.6 10.6 3.4 3.4"/>', x: '<path d="m4 4 8 8M12 4l-8 8"/>', play: '<rect x="1.75" y="2.5" width="12.5" height="9" rx="1.5"/><path d="M5.5 14h5M8 11.5V14"/><path d="M6.75 5.25v3.5L9.75 7Z"/>' };
const svg = (name, cls = 'ui-icon') => '<svg class="' + cls + '" viewBox="0 0 16 16" aria-hidden="true">' + ICON[name] + '</svg>';
const art = (id, cls = '') => globalThis.KobeArt?.html('unit', id, cls) || '';
const when = (ts, more = {}) => chrome.formatTime(ts, { withZone: false, withYear: false, ...more });
/** The season and bracket stay with every link and tab. */
const fresh = () => ({ ...D.readUrl(''), kind: st.kind, season: st.season, br: st.br });
const href = more => D.writeUrl({ ...fresh(), ...more }) || './squadron.html';
const link = (text, more, cls = 'tss-pilot') => '<a class="' + cls + '" data-go href="' + esc(href(more)) + '">' + esc(text) + '</a>';
const clanLink = (name, cls) => link(name || '没有联队', { view: 'teams', clan: name }, cls);
const pilotLink = p => link(p.nick || '没有昵称', { view: 'pilots', key: p.player_key });
const pill = (name, v, on, text) => '<button type="button" data-' + name + '="' + esc(v) + '" aria-pressed="' + on + '">' + esc(text) + '</button>';
const options = (list, now) => list.map(([v, t]) => '<option value="' + esc(v) + '"' + (String(v) === String(now) ? ' selected' : '') + '>' + esc(t) + '</option>').join('');
const blank = text => '<div class="empty">' + esc(text) + '</div>';
const shareButton = (kind, text = '导出长图') => '<button type="button" class="share-btn" data-share="' + kind + '">' + text + '</button>';

let st = D.readUrl(location.search), data = D.openData(st.kind);
let have = {}; // lists of the set on show that have arrived, by name
const load = async name => (have[name] ??= name === 'names' ? (await D.unitNames(), true) : name === 'pilot' ? null : await data[name]());
const wanted = () => st.season + '/' + st.br;
/** The season and bracket the address names. Its lists replace the ones of the set shown before. */
async function pick() {
  if (data.asked === wanted()) return;
  const before = data.index, mine = wanted();
  await data.use(st.season, st.br);
  if (mine !== wanted()) return;
  if (before !== data.index) { have = { names: have.names, heatPage: have.heatPage }; person = null; middle = null; feed = null; }
}
const chosen = () => D.choose(data.root || {}, st.season, st.br);
/** "本赛季 权重 5.7"; empty while the data is not split. */
const setName = () => { const c = data.root && chosen(); return c?.season ? D.seasonName(data.root, c.id) + ' ' + D.bracketName(c.br) : ''; };
const day = ts => when(ts, { dateOnly: true }).replace(/^\d{4}[-/年]/, '');
/** "12-21 起" for the bracket still being played, else "12-16 至 12-21". */
const span = (p, open) => (open ? day(p.start) + ' 起' : day(p.start) === day(p.end) ? day(p.start) : day(p.start) + ' 至 ' + day(p.end));

// ── Small pictures of a figure ──────────────────────────────────────────────────────────────────
const bar = v => (v == null ? '' : '<i class="sb-bar" aria-hidden="true" style="--w:' + (100 * v).toFixed(1) + '%"></i>');
const rate = v => '<span class="sb-rate"><b>' + pct(v) + '</b>' + bar(v) + '</span>';
/** The last ten, oldest first: up is a win, down a loss. */
const form = recent => '<span class="sb-form" role="img" aria-label="最近 ' + (recent || '').length + ' 局：' + D.streak(recent) + '">' + [...(recent || '')].map(r => '<i data-r="' + r + '"></i>').join('') + '</span>';
const unitTag = (id, n = 0) => { const u = D.unit(id); return '<span class="plane">' + art(id) + esc(u.name) + (n > 1 ? ' <small>× ' + n + '</small>' : '') + '</span>'; };

// ── Tables ──────────────────────────────────────────────────────────────────────────────────────
let middle = null; // the usual strength of opponents
const COLS = {
  teams: {
    games: ['局数', r => int(r.games)], wr: ['胜率', r => rate(r.wr)], kpg: ['每局击毁'], dpg: ['每局损失'], sos: ['对手强弱', r => (r.sos == null ? '—' : '<span title="对手平均胜率 ' + pct(r.sos) + '">' + D.foes(r.sos, middle) + '</span>')],
    recent: ['最近十局', r => (r.recent ? form(r.recent) : '—')], kd: ['击毁 / 损失'], wins: ['赢了', r => int(r.wins)], apg: ['每局助攻'], cpg: ['每局占点'],
  },
  pilots: { games: ['局数', r => int(r.games)], wr: ['胜率', r => rate(r.wr)], kpg: ['每局击毁'], dpg: ['每局阵亡'], kd: ['击毁 / 阵亡'], kills: ['总击毁', r => int(r.kills)], deaths: ['总阵亡', r => int(r.deaths)], apg: ['每局助攻'], cpg: ['每局占点'] },
  units: { pick: ['出场率', r => rate(r.pick)], wr: ['胜率', r => rate(r.wr)], kpg: ['每局击毁'], dpg: ['每局阵亡'], kd: ['击毁 / 阵亡'], games: ['人次', r => int(r.games)], kills: ['总击毁', r => int(r.kills)], apg: ['每局助攻'], cpg: ['每局占点'] },
};
const USUAL = { teams: ['games', 'wr', 'kpg', 'dpg', 'sos', 'recent'], pilots: ['games', 'wr', 'kpg', 'dpg', 'kd', 'kills'], units: ['pick', 'wr', 'kpg', 'dpg', 'kd', 'games'] };
const SMALL = { teams: ['games', 'wr', 'kpg'], pilots: ['games', 'wr', 'kpg'], units: ['pick', 'wr'] };
const MIDDLE = { ...USUAL, units: ['pick', 'wr', 'kpg', 'games'] };
const WHO = { teams: '联队', pilots: '选手', units: '载具' };
const KEEP = 'kobe.sqb.cols';
const picks = (() => { try { const v = JSON.parse(localStorage.getItem(KEEP)); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; } catch { return {}; } })();
const shown = id => { const own = Array.isArray(picks[id]) ? picks[id].filter(k => Object.hasOwn(COLS[id], k)) : null; return own?.length ? Object.keys(COLS[id]).filter(k => own.includes(k)) : phone() ? SMALL[id] : matchMedia('(max-width: 900px)').matches ? MIDDLE[id] : USUAL[id]; };
const order = id => ({ key: Object.hasOwn(COLS[id], st.sort) ? st.sort : id === 'units' ? 'pick' : 'games', asc: st.dir === 'asc' });
const figure = (id, key, r) => (COLS[id][key][1] ? COLS[id][key][1](r) : two(value(r, key)));
const PAGE = 25;

function table(id, rows, nameCell, keyOf, open) {
  const by = order(id), cols = shown(id), { rows: all, solid, thin } = D.ordered(rows, by.key, by.asc), last = Math.max(0, Math.ceil(all.length / PAGE) - 1), page = Math.min(st.page, last);
  if (!all.length) return blank(st.q ? '没有找到“' + st.q.trim() + '”' : '这个范围里没有记录');
  const th = k => '<th scope="col"' + (by.key === k ? ' aria-sort="' + (by.asc ? 'ascending' : 'descending') + '"' : '') + '><button type="button" data-sort="' + k + '">' + COLS[id][k][0] + '<i aria-hidden="true"></i></button></th>';
  // In a search the place is still the one in the whole list.
  const places = st.q ? new Map(D.ordered(whole[id], by.key, by.asc).rows.map((r, i) => [r, i + 1])) : null;
  return '<div class="scroll stats-main-scroll" tabindex="0" role="region" aria-label="' + WHO[id] + '榜"><table class="sb-table"><thead><tr><th scope="col" class="rank">名次</th><th scope="col" class="t">' + WHO[id] + '</th>' + cols.map(th).join('') + '</tr></thead><tbody>' +
    all.slice(page * PAGE, (page + 1) * PAGE).map((r, i) => {
      const at = page * PAGE + i, to = open?.(r);
      return (at === solid && thin ? '<tr class="thin-line"><td colspan="' + (cols.length + 2) + '"><span>' + (solid ? '以下 ' : '') + int(thin) + ' ' + ({ teams: '个联队', pilots: '名选手', units: '种载具' })[id] + '不到 ' + data.index.minGames + ' 局，不排名次</span></td></tr>' : '') +
        '<tr data-key="' + esc(keyOf(r)) + '"' + (to ? ' data-href="' + esc(to) + '"' : '') + (r.small ? ' class="thin"' : '') + '><td class="rank">' + (r.small ? '—' : places ? places.get(r) : at + 1) + '</td><td class="t sb-who">' + nameCell(r) + '</td>' + cols.map(k => '<td>' + figure(id, k, r) + '</td>').join('') + '</tr>';
    }).join('') + '</tbody></table></div>' + (last ? '<div class="pager"><button type="button" data-page="' + (page - 1) + '"' + (page ? '' : ' disabled') + '>上一页</button> ' + (page + 1) + ' / ' + (last + 1) + ' <button type="button" data-page="' + (page + 1) + '"' + (page < last ? '' : ' disabled') + '>下一页</button></div>' : '');
}
const whole = {}; // the rows of a list under its filters, before the search
const columnPicker = id => '<details class="col-picker"><summary>显示列</summary><div class="choices">' + Object.entries(COLS[id]).map(([k, [name]]) => '<label><input type="checkbox" data-col="' + k + '"' + (shown(id).includes(k) ? ' checked' : '') + '>' + name + '</label>').join('') + '</div></details>';
const searchBox = text => '<div class="tss-search-box">' + svg('find', '') + '<input type="text" aria-label="' + text + '" placeholder="' + text + '" data-search autocomplete="off" spellcheck="false" enterkeyhint="search" value="' + esc(st.q) + '"><button type="button" class="search-clear" data-clear aria-label="清空搜索"' + (st.q ? '' : ' hidden') + '>' + svg('x', '') + '</button></div>';
const filterRow = html => '<section class="filters" aria-label="筛选"><div class="line">' + html + '</div></section>';
const search = (rows, name) => { const q = D.fold(st.q); return q ? rows.filter(r => D.fold(name(r)).includes(q)) : rows; };

// ── Single battles in a list ────────────────────────────────────────────────────────────────────
const gameHref = g => href({ ...st, sid: g.sid, at: g.start });
const known = new Map(); // sid → what the page already knows about a battle
/** me: { clan } or { key } — the side the reader is following. Without it both clans are named. */
function battle(g, me = null) {
  known.set(g.sid, g);
  const own = me && (me.key ? g.board.find(p => p.player_key === me.key)?.team : g.teams.indexOf(me.clan) + 1), p = me?.key && g.board.find(x => x.player_key === me.key), res = own ? D.outcome(g, own) : '';
  const who = own ? '<b class="sb-res" data-r="' + res + '">' + D.WORD[res] + '</b><span class="sb-foe">' + (me.key ? esc(g.teams[own - 1]) + ' <small>对</small> ' : '<small>对</small> ') + esc(g.teams[2 - own]) + '</span>'
    : '<span class="sb-foe">' + g.teams.map((t, i) => '<span class="' + (g.winner === i + 1 ? 'won' : '') + '">' + esc(t) + (g.winner === i + 1 ? ' <em>胜</em>' : '') + '</span>').join(' <small>对</small> ') + '</span>';
  return '<a class="sb-battle' + (own ? ' has-res' : '') + '" data-game="' + g.sid + '" data-key="' + g.sid + '" href="' + esc(gameHref(g)) + '"><time>' + when(g.start) + '</time>' + who +
    (p ? '<span class="sb-mine">' + (p.vehicles[0] ? art(p.vehicles[0]) : '') + '<span>击毁 <b>' + p.kills + '</b>' + (p.deaths ? '，阵亡 ' + p.deaths : '，活到最后') + '</span></span>' : '') +
    '<span class="sb-where">' + esc(D.mapName(g.map)) + (g.br ? ' <small>权重 ' + g.br.toFixed(1) + '</small>' : '') + '</span><span class="sb-film">' + (g.replay ? svg('play') + '<span class="sr-only">有回放</span>' : '') + '</span></a>';
}
/** A list that reads further battles when asked. source(from, count) → battles. */
let feed = null;
function battles(total, source, me, first) {
  feed = { total, source, me, shown: 0 };
  return '<div class="sb-battles" data-battles>' + ui.skeletonHtml(Math.min(first, total), { height: phone() ? 64 : 46, label: '正在载入对局' }) + '</div><button type="button" class="show-all" data-more hidden></button>';
}
async function moreBattles(count) {
  const mine = feed, host = $('[data-battles]'), btn = $('[data-more]');
  if (!mine || !host) return;
  btn.setAttribute('aria-busy', 'true');
  try {
    const list = await mine.source(mine.shown, count);
    if (mine !== feed || !host.isConnected) return;
    if (!mine.shown) host.innerHTML = '';
    host.insertAdjacentHTML('beforeend', list.map(g => battle(g, mine.me)).join(''));
    ui.enter([...host.children].slice(mine.shown));
    mine.shown += list.length;
    btn.hidden = mine.shown >= mine.total || !list.length;
    btn.textContent = '再看 ' + Math.min(count, mine.total - mine.shown) + ' 局，共 ' + int(mine.total) + ' 局';
  } catch { if (mine === feed && host.isConnected) { if (!mine.shown) host.innerHTML = blank('对局没有载入成功'); btn.hidden = false; btn.textContent = '再试一次'; } } finally { btn.removeAttribute('aria-busy'); }
}
/** Battles of all pages, newest first; reads only the pages it needs. */
async function newest(from, count) {
  const out = [];
  let skip = from;
  for (const p of data.index.pages) {
    if (skip >= p.n) { skip -= p.n; continue; }
    for (const g of (await data.file(p.file)).slice(skip, skip + count - out.length)) out.push({ ...g, file: p.file });
    skip = 0;
    if (out.length >= count) break;
  }
  return out;
}

// ── Views ───────────────────────────────────────────────────────────────────────────────────────
// Each: needs (lists to read first), title, answer (one sentence), filters, body, after (work once it is on the page).
const facts = list => list.map(([k, v]) => [k, v]);
const theTeam = () => have.teams?.find(t => t.clan === st.clan), minimum = () => data.index.minGames;
const best = rows => rows.filter(r => !r.small).reduce((a, b) => (!a || D.sure(b.wins, b.games) > D.sure(a.wins, a.games) ? b : a), null);
const teamRows = () => (st.map ? have.teams.map(t => { const m = t.maps.find(x => x.map === st.map); return m && { ...m, clan: t.clan, recent: '', sos: null, small: m.games < minimum() }; }).filter(Boolean) : have.teams);
const typeNow = () => (Object.hasOwn(D.TYPES, st.type) ? st.type : 'tank');
// The header picks the bracket, so these are its rows with every battle of the set in them.
const unitRows = () => have.units.filter(u => u.type === typeNow() && u.br == null);
/** "权重 5.7", or every cap of a whole season. */
const weights = () => { const c = data.root && chosen(); return c?.period ? D.bracketName(c.br) : c?.season ? '整个赛季（权重 ' + c.season.periods.map(p => p.br.toFixed(1)).join('、') + '）' : ''; };
let person = null; // the pilot on show

const view = {
  home: {
    title: () => D.KINDS[st.kind].name,
    answer() {
      const t = data.index.top[0];
      return t ? { plate: true, title: '打得最多的是 <em>' + esc(t.clan) + '</em>', body: int(t.games) + ' 局，胜率 ' + pct(t.wr) + (t.recent ? '。最近 ' + t.recent.length + ' 局 ' + D.streak(t.recent) + '。' : '。'), facts: facts([['对局', int(data.index.games)], ['联队', int(data.index.clans)], ['选手', int(data.index.players)]]) }
        : { title: '还没有对局', tone: 'warn' };
    },
    filters: () => '<div class="sb-find"><div class="tss-search-box">' + svg('find', '') + '<input id="sqFind" type="text" role="combobox" aria-label="搜联队或选手" aria-expanded="false" aria-controls="sqHits" aria-autocomplete="list" placeholder="搜联队或选手" autocomplete="off" spellcheck="false" enterkeyhint="go" value="' + esc(st.q) + '"><button type="button" class="search-clear" data-clear aria-label="清空搜索"' + (st.q ? '' : ' hidden') + '>' + svg('x', '') + '</button></div><ul class="sb-hits" id="sqHits" role="listbox" aria-label="搜索结果" hidden></ul></div>',
    body: () => '<div class="sb-two"><section class="sq-block"><h2>打得最多的联队</h2><div class="scroll"><table class="sb-table sb-top"><thead><tr><th scope="col" class="rank">名次</th><th scope="col" class="t">联队</th><th scope="col">局数</th><th scope="col">胜率</th><th scope="col">最近十局</th></tr></thead><tbody>' +
      data.index.top.map((t, i) => '<tr data-key="' + esc(t.clan) + '" data-href="' + esc(href({ view: 'teams', clan: t.clan })) + '"' + (t.small ? ' class="thin"' : '') + '><td class="rank">' + (i + 1) + '</td><td class="t sb-who">' + clanLink(t.clan) + '</td><td>' + int(t.games) + '</td><td>' + rate(t.wr) + '</td><td>' + form(t.recent) + '</td></tr>').join('') +
      '</tbody></table></div><button type="button" class="show-all" data-view="teams">看全部 ' + int(data.index.clans) + ' 个联队</button></section>' +
      '<section class="sq-block"><h2>最新对局</h2><div class="sb-battles" data-battles>' + data.index.latest.map(g => battle(g)).join('') + '</div>' + (data.index.games > data.index.latest.length ? '<button type="button" class="show-all" data-more>看更早的对局</button>' : '') + '</section></div>',
    after() { feed = { total: data.index.games, source: newest, me: null, shown: data.index.latest.length }; if (st.q) hits(st.q); },
  },
  teams: {
    needs: ['teams'], title: () => '联队榜',
    answer() {
      const rows = teamRows(), top = best(rows), most = rows.filter(r => !r.small).sort((a, b) => b.wr - a.wr)[0], where = st.map ? '在' + D.mapName(st.map) + '，' : '';
      return top ? { title: where + '胜率最稳的是 <em>' + esc(top.clan) + '</em>，' + int(top.games) + ' 局' + (top.wins === top.games ? '全赢' : '赢了 ' + int(top.wins) + ' 局'), body: '只比满 ' + minimum() + ' 局的联队。' + (most !== top ? esc(most.clan) + ' 的胜率更高（' + pct(most.wr) + '），但只打了 ' + int(most.games) + ' 局。' : '') }
        : { title: where + '还没有联队打满 ' + minimum() + ' 局，先不排名次', tone: 'warn' };
    },
    filters: () => filterRow('<label>地图<select data-pick="map">' + options([['', '全部地图'], ...data.index.maps.map(m => [m.map, D.mapName(m.map, m.name)])], st.map) + '</select></label>' + columnPicker('teams') + searchBox('搜联队')),
    body() { whole.teams = teamRows(); return table('teams', search(whole.teams, r => r.clan), r => clanLink(r.clan), r => r.clan, r => href({ view: 'teams', clan: r.clan })) + method(); },
  },
  team: {
    needs: ['teams', 'names'], title: () => st.clan, back: ['teams', '全部联队'], share: 'team',
    answer() {
      const t = theTeam();
      if (!t) return { title: '这一段没打过', tone: 'warn' };
      const good = t.maps.filter(m => m.games >= 5).reduce((a, b) => (!a || D.sure(b.wins, b.games) > D.sure(a.wins, a.games) ? b : a), null), soft = D.foes(t.sos, middle);
      return { title: '打了 ' + int(t.games) + ' 局，赢了 ' + int(t.wins) + ' 局' + (t.small ? '。局数还少，胜率先当参考' : ''), body: (good && good.wr > t.wr ? D.mapName(good.map) + '打得最好，' + good.games + ' 局赢 ' + good.wins + ' 局。' : '') + (soft && soft !== '一般' ? '遇到的对手' + soft + '。' : ''), facts: facts([['胜率', pct(t.wr)], ['每局击毁', two(value(t, 'kpg'))], ['每局损失', two(value(t, 'dpg'))]]) };
    },
    body() {
      const t = theTeam();
      if (!t) return '<section class="sq-block sb-elsewhere"></section>';
      const most = Math.max(...t.maps.map(m => m.games)), some = t.maps.length > 10 ? 8 : t.maps.length;
      return '<div class="sb-two"><section class="sq-block"><h2>各地图</h2><div class="scroll"><table class="sb-table"><thead><tr><th scope="col" class="t">地图</th><th scope="col">局数</th><th scope="col">胜率</th><th scope="col">每局击毁</th><th scope="col">每局损失</th></tr></thead><tbody>' +
        t.maps.map((m, i) => '<tr data-key="' + esc(m.map) + '"' + (m.games < 5 ? ' class="thin"' : '') + (i < some ? '' : ' hidden') + '><td class="t"><span class="sb-share" style="--w:' + (100 * m.games / most).toFixed(1) + '%">' + esc(D.mapName(m.map)) + '</span></td><td>' + m.games + '</td><td>' + rate(m.wr) + '</td><td>' + two(value(m, 'kpg')) + '</td><td>' + two(value(m, 'dpg')) + '</td></tr>').join('') + '</tbody></table></div>' + (some < t.maps.length ? '<button type="button" class="show-all" data-rest>看全部 ' + t.maps.length + ' 张地图</button>' : '') + '</section>' +
        '<section class="sq-block"><h2>常用阵容</h2><ol class="sb-lineups">' + t.lineups.map(l => '<li><p><b>' + l.games + ' 局</b>，赢 ' + l.wins + ' 局</p><div>' + D.grouped(l.vehicles, id => D.unit(id).name).map(([id, n]) => unitTag(id, n)).join('') + '</div></li>').join('') + '</ol></section></div>' +
        '<section class="sq-block"><h2>最近对局</h2>' + battles(t.matches.length, (a, n) => data.games(t.matches.slice(a, a + n)), { clan: t.clan }, 8) + '</section>';
    },
    after() { if (theTeam()) { moreBattles(8); ui.remember?.(st.clan, './squadron.html' + href({ view: 'teams', clan: st.clan }), '联队战'); } else elsewhere(); },
  },
  pilots: {
    needs: ['pilots'], title: () => '选手榜',
    answer() {
      const rows = have.pilots, top = rows[0], ace = rows.filter(r => !r.small).reduce((a, b) => (!a || value(b, 'kpg') > value(a, 'kpg') ? b : a), null);
      if (!top) return { title: '还没有选手', tone: 'warn' };
      return ace ? { title: '每局击毁最多的是 <em>' + esc(ace.nick) + '</em>，平均 ' + two(value(ace, 'kpg')) + ' 个', body: '只比满 ' + minimum() + ' 局的。打得最多的是 ' + esc(top.nick) + '，' + int(top.games) + ' 局。' } : { title: '打得最多的是 <em>' + esc(top.nick) + '</em>，' + int(top.games) + ' 局', body: '还没有人打满 ' + minimum() + ' 局，先不排名次。' };
    },
    filters: () => filterRow(columnPicker('pilots') + searchBox('搜选手')),
    body() { whole.pilots = have.pilots; return table('pilots', search(whole.pilots, r => r.nick), r => pilotLink(r) + (r.clan ? '<small class="sb-tag">' + esc(r.clan) + '</small>' : ''), r => r.player_key, r => href({ view: 'pilots', key: r.player_key })) + method(); },
  },
  pilot: {
    needs: ['pilot', 'names'], title: () => person?.nick || '选手', back: ['pilots', '全部选手'], share: 'pilot',
    answer() {
      const p = person;
      if (!p) return { title: '这一段没打过', tone: 'warn' };
      return { title: '打了 ' + int(p.games) + ' 局，赢了 ' + int(p.wins) + ' 局' + (p.small ? '。局数还少，先当参考' : ''), body: '共击毁 ' + int(p.kills) + ' 个，阵亡 ' + int(p.deaths) + ' 次' + (p.vehicles[0] ? '，最常开 ' + esc(D.unit(p.vehicles[0].id).name) : '') + '。', lead: p.vehicles[0]?.id, facts: facts([['胜率', pct(p.wr)], ['每局击毁', two(value(p, 'kpg'))], ['每局阵亡', two(value(p, 'dpg'))]]) };
    },
    body() {
      const p = person;
      if (!p) return '<section class="sq-block sb-elsewhere"></section>';
      const line = (rows, name) => '<ul class="sb-shares">' + rows.slice(0, 8).map(r => '<li>' + name(r) + '<span class="sb-of"><i style="--w:' + (100 * r.games / p.games).toFixed(1) + '%"></i>' + r.games + ' 局</span></li>').join('') + '</ul>';
      return '<div class="sb-two"><section class="sq-block"><h2>常用载具</h2>' + line(p.vehicles, v => unitTag(v.id)) + '</section><section class="sq-block"><h2>打过的联队</h2>' + line(p.clans, c => (c.clan ? clanLink(c.clan) : '<span>没有联队</span>')) + '<p class="sb-dossier"><a class="sb-out" href="./pilot.html?key=' + p.player_key + '">看空战档案</a></p></section></div>' +
        '<section class="sq-block"><h2>全部对局</h2>' + battles(p.matches.length, (a, n) => data.games(p.matches.slice(a, a + n)), { key: p.player_key }, 10) + '</section>';
    },
    after() { if (person) { moreBattles(10); ui.remember?.(person.nick, './squadron.html' + href({ view: 'pilots', key: person.player_key }), '联队战选手'); } else elsewhere(); },
  },
  units: {
    needs: ['units', 'names'], title: () => '载具榜',
    answer() {
      const rows = unitRows(), top = rows.reduce((a, b) => (!a || b.pick > a.pick ? b : a), null), win = best(rows), kind = D.TYPES[typeNow()];
      const where = weights() ? weights() + '，' : '';
      if (!top) return { title: where + '没有' + kind + '出场', tone: 'warn' };
      return { title: where + '开得最多的' + kind + '是 <em>' + esc(D.unit(top.id).name) + '</em>', body: D.tenths(top.pick) + '开它。' + (win ? (win === top ? '它也是胜率最稳的，' + pct(win.wr) + '。' : '胜率最稳的是 ' + esc(D.unit(win.id).name) + '，' + pct(win.wr) + '。') : ''), lead: top.id };
    },
    filters() {
      const types = Object.keys(D.TYPES).filter(t => t !== 'unknown' && have.units.some(u => u.type === t));
      return filterRow('<div class="seg" role="group" aria-label="类型">' + types.map(t => pill('type', t, t === typeNow(), D.TYPES[t])).join('') + '</div>' + columnPicker('units') + searchBox('搜载具'));
    },
    body() { whole.units = unitRows(); return table('units', search(whole.units, r => D.unit(r.id).name + ' ' + r.id), r => { const u = D.unit(r.id); return '<span class="plane sb-unit">' + art(r.id) + '<span><b>' + esc(u.name) + '</b>' + (u.nation ? '<small>' + u.nation + '</small>' : '') + '</span></span>'; }, r => r.id) + method('同一局开了几种载具的人，击毁和阵亡分不清是哪辆的，只算局数和胜负。出场率是出战的人里开它的比例。'); },
  },
  records: {
    needs: ['records'], title: () => '单局纪录',
    answer() { const r = have.records.find(x => x.metric === 'kills'); return r ? { title: '一局最多击毁 <em>' + r.value + '</em> 个，' + esc(r.nick) + (r.clan ? '（' + esc(r.clan) + '）' : ''), body: '点一条纪录看那一局。' } : { title: '还没有纪录', tone: 'warn' }; },
    body: () => '<div class="sb-records">' + D.METRICS.map(([metric, name, noun]) => {
      const rows = have.records.filter(r => r.metric === metric), row = (r, i) => '<li data-key="' + metric + r.sid + r.player_key + '"><a data-game="' + r.sid + '" data-file="' + esc(r.file) + '" href="' + esc(href({ view: 'records', sid: r.sid })) + '"><span class="sb-no">' + (1 + rows.findIndex(x => x.value === r.value)) + '</span><span class="sb-name">' + esc(r.nick) + (r.clan ? ' <small>' + esc(r.clan) + '</small>' : '') + '</span><b>' + int(r.value) + '</b></a></li>';
      return !rows.length ? '' : '<section class="sb-record"><h2>' + name + '</h2><a class="sb-first" data-game="' + rows[0].sid + '" data-file="' + esc(rows[0].file) + '" href="' + esc(href({ view: 'records', sid: rows[0].sid })) + '"><strong>' + int(rows[0].value) + '<small>' + noun + '</small></strong><span>' + esc(rows[0].nick) + (rows[0].clan ? ' <small>' + esc(rows[0].clan) + '</small>' : '') + '</span></a><ol>' + rows.slice(1, 5).map(row).join('') + '</ol>' +
        (rows.length > 5 ? '<details class="ui-fold"><summary>看前 ' + rows.length + '</summary><ol>' + rows.slice(5).map(row).join('') + '</ol></details>' : '') + '</section>';
    }).join('') + '</div>',
  },
  heat: { needs: ['heatPage'], title: () => have.heatPage?.title(st) || '热力图', body: () => '<div class="sb-heat"></div>', after: () => { have.heatPage.mount($('.sb-heat'), heatHost); }, leave: () => have.heatPage?.unmount() },
};
const method = (more = '') => '<details class="method ui-fold"><summary>怎么算的</summary><p>胜率是赢的局数除以总局数，平局算没赢。击毁包括地面和空中。对手强弱看对手自己的胜率。' + more + '</p></details>';
const name = () => (st.view === 'teams' && st.clan ? 'team' : st.view === 'pilots' && st.key ? 'pilot' : st.view);
/** One clan or pilot that did not play in the set on show. */
const missing = () => (name() === 'team' ? !!have.teams && !theTeam() : name() === 'pilot' ? data.asked === wanted() && !!data.index && !person : false);
const now = () => view[name()];

// ── Drawing ─────────────────────────────────────────────────────────────────────────────────────
root.innerHTML = '<header class="ui-head page-head">' + ui.headParts + '<h1 tabindex="-1"></h1><p class="ui-head__meta"></p><div class="ui-head__actions"></div></header><div class="tss-answer-slot"><div class="tss-answer"></div></div><div class="sb-line"><div class="sb-set" hidden></div><div class="tss-filters-slot"></div></div><section class="body" aria-label="联队战内容"></section><p class="sr-only" role="status"></p><dialog class="tss-modal"></dialog>';
const head = $('.ui-head'), answer = $('.tss-answer'), plate = answer.parentElement, filters = $('.tss-filters-slot'), body = $('.body'), dialog = $('dialog'), said = $('[role=status]');
const ROWS = 'tbody tr[data-key], .sb-battle[data-key], .sb-record';

/** Season first, then its rating brackets. One season needs no season switch. */
function drawSet() {
  const host = $('.sb-set'), r = data.root;
  host.hidden = !r?.seasons?.length;
  if (host.hidden) return;
  const c = chosen(), n = r.seasons.length, s = c.season, current = c.id === n - 1;
  const two = (attr, v, on, big, small) => '<button type="button" data-' + attr + '="' + v + '" aria-pressed="' + on + '"><b>' + big + '</b>' + (small ? '<small>' + small + '</small>' : '') + '</button>';
  const html = (n > 1 ? '<div class="seg sb-seasons" role="group" aria-label="赛季">' + r.seasons.map((x, i) => two('season', n - 1 - i, x === s, D.seasonName(r, n - 1 - i), span(x, i === 0))).join('') + '</div>' : '') +
    '<div class="seg sb-brackets" role="group" aria-label="权重区间">' + s.periods.map((p, i) => two('bracket', p.br, c.period === p, '权重 ' + p.br.toFixed(1), span(p, current && i === 0))).join('') + (s.periods.length > 1 ? two('bracket', 'all', !c.period, '整个赛季', '') : '') + '</div>' +
    (s.partial ? '<p class="sb-since">' + (current ? '本赛季' : '这个赛季') + '从 ' + day(s.start) + ' 开始收录</p>' : '');
  // Only the choice within one season changes: the buttons stay, so the pressed marker can slide between them.
  const same = html.replace(/ aria-pressed="\w+"/g, '');
  if (host._same === same) for (const b of host.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.season !== undefined ? Number(b.dataset.season) === c.id : b.dataset.bracket === c.br));
  else { host._same = same; host.innerHTML = html; }
}
/** The number at the right end of the head: what the answer below says first, else how many battles there are. */
function headNumber(loaded = true) {
  const x = data.index, a = loaded && x && now().answer?.(), first = a?.facts?.[0];
  ui.pageHead(head, { ...(first ? { label: first[0], text: String(first[1]).replace(/<[^>]*>/g, ''), note: name() === 'home' ? '从 ' + when(x.start, { dateOnly: true }) + ' 起' : '' } : { label: '对局', text: x ? int(x.games) : '—', note: x ? '从 ' + when(x.start, { dateOnly: true }) + ' 起' : '正在载入' }), art: a?.lead || ui.tankAt(data.root ? Number(chosen().br) : 0) });
}
function drawHead(loaded) {
  const v = now(), x = data.index;
  $('h1').textContent = v.title();
  head.querySelector('.ui-head__meta').innerHTML = x ? '<span>最近一局 <b>' + when(x.end) + '</b> ' + chrome.shortLabel() + '</span>' : '<span>正在载入</span>';
  const kinds = Object.entries(D.KINDS); // one kind today; more get a switch here
  head.querySelector('.ui-head__actions').innerHTML = (v.back ? '<button type="button" class="back" data-view="' + v.back[0] + '">' + v.back[1] + '</button>' : '') + (kinds.length > 1 ? '<div class="seg" role="group" aria-label="对局类型">' + kinds.map(([k, d]) => pill('kind', k, k === st.kind, d.name)).join('') + '</div>' : '') +
    '<nav class="seg tss-tabs" aria-label="联队战分区">' + Object.entries(D.VIEWS).map(([k, t]) => pill('view', k, k === st.view, t)).join('') + '</nav>' + (x && st.view !== 'heat' && !missing() ? shareButton(v.share || 'board') : '');
  headNumber(loaded);
  drawSet();
  document.title = (name() === 'home' ? '' : v.title() + ' · ') + D.KINDS[st.kind].name + ' · KOBE';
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
  const el = document.activeElement, key = root.contains(el) && !dialog.contains(el) && ['sort', 'page', 'type', 'pick', 'col', 'view', 'season', 'bracket', 'more', 'search'].find(k => k in el.dataset);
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
  console.error(err);
  const none = /404/.test(String(err?.message));
  plate.hidden = true; filters.innerHTML = '';
  body.innerHTML = '<div class="empty"><p>' + (none ? '联队战数据还没有上线' : '数据没有载入成功，检查网络后再试') + '</p><button type="button" data-retry>再试一次</button></div>';
  chrome.setStatus({ state: 'offline', text: none ? '还没有数据' : '载入失败' });
}
async function get(key) {
  if (key === 'heatPage') { if (!have.heatPage) { const [m] = await Promise.all([import('./squadron-heat.js?v=ia-2'), sheet('./tactical-simple.css')]); have.heatPage = m; } return; }
  await pick();
  if (key === 'pilot') { const want = st.key, mine = data.asked, p = await data.pilot(want); if (want === st.key && mine === data.asked) person = p; return; }
  await load(key);
  if (key === 'teams') middle = D.median(have.teams.filter(t => !t.small).map(t => t.sos)) ?? .5;
}
const ready = key => (key === 'pilot' ? person?.player_key === st.key : !!have[key]);
/** Fill "this one did not play here" with the brackets where they did. */
async function elsewhere() {
  const kind = name(), key = kind === 'team' ? st.clan : st.key, mine = wanted(), host = $('.sb-elsewhere');
  if (!host) return;
  let list = [];
  try { list = await data.played(kind, key); } catch { host.innerHTML = blank('没有载入成功，刷新再试'); return; }
  if (mine !== wanted() || !host.isConnected) return;
  const title = answer.querySelector('.ui-insight__title');
  if (!list.length) { if (title) title.textContent = kind === 'team' ? '没有找到这个联队' : '没有找到这名选手'; host.innerHTML = ''; return; }
  if (kind === 'pilot') $('h1').textContent = list[0].name;
  host.innerHTML = '<h2>打过的区间</h2><div class="sb-there">' + list.map(p => '<button type="button" data-there="' + p.id + '" data-cap="' + p.br + '"><b>' + D.seasonName(data.root, p.id) + ' 权重 ' + Number(p.br).toFixed(1) + '</b><small>' + span(p, p.latest) + '，' + int(p.games) + ' 局</small></button>').join('') + '</div>';
  ui.enter(host.querySelectorAll('button'));
}
/** Address values of a season and bracket: empty stands for the current season and its latest bracket. */
function toSet(id, br) {
  const r = data.root, newest = r.seasons.length - 1, c = D.choose(r, String(id), br);
  return { season: c.id === newest ? '' : String(c.id), br: c.br === String(c.season.periods[0].br) ? '' : c.br };
}
const sheet = file => new Promise((ok, no) => { const old = document.querySelector('link[data-heat]'); if (old) return ok(); const l = Object.assign(document.createElement('link'), { rel: 'stylesheet', href: file, onload: ok, onerror: () => { l.remove(); no(Error('样式没有载入')); } }); l.dataset.heat = ''; document.querySelector('link[href*="squadron.css"]').before(l); });

let serial = 0, place = null;
const turnOf = p => Object.keys(D.VIEWS).indexOf(p.split('|')[0]);
/** The name in a row becomes the title of its page, and back (tss.css, .is-morph). */
function traveller(el) { $('.is-traveller')?.classList.remove('is-traveller'); const r = el?.getBoundingClientRect(); if (r && r.bottom > 0 && r.top < innerHeight) el.classList.add('is-traveller'); }
const rowName = key => key && [...body.querySelectorAll('tr[data-key]')].find(tr => tr.dataset.key === key)?.querySelector('.sb-who a');
async function show({ y = null } = {}) {
  const id = ++serial, v = now(), was = place, here = [st.view, st.clan, st.key].join('|'), moved = was !== here;
  place = here;
  const needs = v.needs || [], full = () => data.asked === wanted() && needs.every(ready);
  if (!moved && !full() && data.asked !== null && data.asked !== wanted()) {
    // Another season or bracket: the old page stays until the new numbers are here, then the rows move to their places.
    drawSet();
    try { await pick(); await Promise.all(needs.map(get)); } catch (err) { if (id === serial) broken(err); return; }
    if (id !== serial) return;
    status();
    if (st.view === 'heat') { v.leave(); await ui.transition(() => { if (id === serial) { draw(); v.after(); } }); return; }
    await ui.flip(() => body, draw, { items: ROWS, key: el => el.dataset.key || el.querySelector('h2')?.textContent });
    v.after?.();
    return;
  }
  if (!moved && full()) { await ui.flip(() => body, draw, { items: ROWS, key: el => el.dataset.key || el.querySelector('h2')?.textContent }); v.after?.(); return; }
  let had = full();
  const put = () => { if (had) draw(); else wait(); if (moved && was) scrollTo(0, y ?? 0); };
  if (!was) put();
  else {
    const [view0, clan0, key0] = was.split('|'), near = view0 === st.view, dir = near ? 0 : Math.sign(turnOf(here) - turnOf(was));
    view[clan0 ? 'team' : key0 ? 'pilot' : view0].leave?.();
    if (near) { root.classList.add('is-morph'); traveller(clan0 || key0 ? $('h1') : rowName(st.clan || st.key)); }
    // Files in the browser's store arrive within a frame or two: then the new view comes at once, without its placeholder.
    if (!had) { await Promise.race([Promise.all(needs.map(get)).catch(() => {}), new Promise(r => setTimeout(r, 120))]); if (id !== serial) return; had = full(); }
    await ui.transition(() => { if (id !== serial) return; put(); if (near) traveller(st.clan || st.key ? $('h1') : rowName(clan0 || key0)); }, dir);
    setTimeout(() => { if (id === serial) { traveller(null); root.classList.remove('is-morph'); } }, 600);
    if (id !== serial) return;
    if (root.contains(document.activeElement) || document.activeElement === document.body) $('h1').focus({ preventScroll: true });
  }
  if (!had) {
    try { await pick(); await Promise.all(needs.map(get)); } catch (err) { if (id === serial) broken(err); return; }
    if (id !== serial) return;
    status();
    draw();
    if (y) scrollTo(0, y);
    ui.enter(body.querySelectorAll(ROWS));
  }
  v.after?.();
}
function status() {
  const x = data.root;
  chrome.setStatus({ state: 'sync', text: '云端同步 · ' + int(x.games) + ' 局 · ' + int(x.clans) + ' 个联队', title: D.KINDS[st.kind].name + '：' + int(x.games) + ' 局，' + int(x.replays) + ' 局能看回放', footerEpoch: x.end, footerPrefix: '最近一局 ' });
}

// ── One battle ──────────────────────────────────────────────────────────────────────────────────
const FACTS = [['score', '得分'], ['kills', '击毁'], ['ground_kills', '地面'], ['air_kills', '空中'], ['assists', '助攻'], ['captures', '占点'], ['deaths', '阵亡']];
let open = null; // { sid, g } in the dialog
function gameHtml(g) {
  const side = i => '<span class="team t-' + 'ab'[i] + (g.winner === i + 1 ? ' won' : '') + '">' + esc(g.teams?.[i] || '联队') + '</span>', replay = D.replayHref(g);
  const score = g.tickets ? int(g.tickets[0]) + ' : ' + int(g.tickets[1]) : g.winner == null ? '对' : g.winner === 0 ? '平' : g.winner === 1 ? '胜 : 负' : '负 : 胜';
  const cells = (p, strong) => FACTS.map(([k]) => '<td' + (p[k] ? '' : ' class="zero"') + '>' + (strong ? '<b>' + int(p[k]) + '</b>' : int(p[k])) + '</td>').join('');
  return '<div class="modal-box"><div class="modal-head"><div class="score"><h2>' + side(0) + ' <b>' + score + '</b> ' + side(1) + '</h2><button type="button" class="close" aria-label="关闭" data-close>' + svg('x') + '</button></div>' +
    '<div class="game-bar"><h3>' + esc(D.mapName(g.map)) + '<small>' + (g.winner == null ? '胜负没有记录' : g.winner === 0 ? '平局' : esc(g.teams[g.winner - 1]) + ' 胜') + '</small></h3><div class="game-actions">' + (replay ? '<a class="wtcb-view is-main" data-wtcb-view="' + g.sid + '" href="' + esc(replay) + '" target="_blank" rel="noopener" aria-label="网页回放（新标签页打开）">网页回放</a>' : '') + ui.officialReplayHtml(g.sid) + (g.board ? shareButton('game', '导出这局') : '') + '</div></div></div>' +
    '<p class="modal-meta">' + [when(g.start, { withYear: true, withZone: true }), g.duration && '打了 ' + D.clock(g.duration), g.br && '权重 ' + g.br.toFixed(1), g.tickets && '比分是两队剩下的票数'].filter(Boolean).map(esc).join('　') + '</p>' +
    (!g.board ? ui.skeletonHtml(16, { height: 58, label: '正在载入计分板' }) : '<div class="scroll" tabindex="0" role="region" aria-label="计分板"><table class="board"><thead><tr><th scope="col">选手</th>' + FACTS.map(([, n]) => '<th scope="col">' + n + '</th>').join('') + '</tr></thead>' + D.sides(g).map(s =>
      '<tbody><tr class="sb-side"><th scope="rowgroup"><span class="team t-' + 'ab'[s.side - 1] + '">' + clanLink(s.clan) + '</span><small>' + s.result + (s.drove < s.seats.length ? '，' + s.drove + ' 人出战' : '') + '</small></th>' + cells(s.total, true) + '</tr>' +
      s.seats.map(p => '<tr' + (p.vehicles.length ? '' : ' class="thin"') + '><td>' + pilotLink(p) + '<span class="seat"><i class="t-' + 'ab'[s.side - 1] + '"></i><span>' + (p.vehicles.length ? p.vehicles.map(id => unitTag(id)).join('') : '没有上场') + '</span></span></td>' + (p.vehicles.length ? cells(p) : '<td colspan="' + FACTS.length + '"></td>') + '</tr>').join('') + '</tbody>').join('') + '</table></div>') + '</div>';
}
async function openGame(sid, { file = '', at = 0 } = {}) {
  const mine = open = { sid, g: null }, first = known.get(sid);
  dialog.setAttribute('aria-label', first ? first.teams.join(' 对 ') : '单局');
  // What the list already told stands at once; the scoreboard follows into the space kept for it.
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
  const url = location.pathname + D.writeUrl(st);
  if (push) { history.replaceState({ ...history.state, y: scrollY }, ''); history.pushState(state, '', url); } else history.replaceState(state ?? history.state, '', url);
}
function go(next, push = true) { st = next; address(push); show(); }
const visit = search => { const next = D.readUrl(search); if (dialog.open) { st.sid = ''; dialog.close(); } go(next); };
addEventListener('popstate', () => {
  // Opening or closing a battle must not rebuild the page under it.
  const next = D.readUrl(location.search), y = history.state?.y ?? 0, same = D.writeUrl({ ...next, sid: '' }) === D.writeUrl({ ...st, sid: '' });
  st = next;
  if (st.sid) { if (open?.sid !== st.sid) openGame(st.sid, { at: st.at }); } else if (dialog.open) dialog.close();
  if (!same) { if (st.view === 'heat' && place === 'heat||' && data.asked === wanted()) have.heatPage?.sync(); else show({ y }); }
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
  const teams = D.find(have.teams, q, t => t.clan, 5), pilots = D.find(have.pilots, q, p => p.nick, 7);
  choice = teams.length || pilots.length ? 0 : -1;
  let i = 0;
  const row = (r, text, more, extra) => '<li role="option" id="sqHit' + i + '" aria-selected="' + (i++ === choice) + '"><a data-go tabindex="-1" href="' + esc(href(more)) + '"><b>' + esc(text) + '</b><small>' + extra + int(r.games) + ' 局，胜率 ' + pct(r.wr, 0) + '</small></a></li>';
  unfold((teams.length ? '<li class="ui-find__group" role="presentation">联队</li>' + teams.map(t => row(t, t.clan, { view: 'teams', clan: t.clan }, '')).join('') : '') +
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
  D, data, load: get, have, when, order, whole, label: setName(), board: ['teams', 'pilots', 'units'].includes(st.view) ? st.view : 'teams', st: { ...st, type: typeNow() }, names: chrome.shortLabel(),
  async rows(id, { type, br, map }) { await get(id); if (id === 'units') { await get('names'); return have.units.filter(u => u.type === type && String(u.br ?? '') === String(br)); } const keep = st.map; st.map = map; try { return id === 'teams' ? teamRows() : have.pilots; } finally { st.map = keep; } },
  middle: () => middle, clan: st.clan, key: st.key, game: open?.g || null,
});
async function openShare(from) {
  from.setAttribute('aria-busy', 'true');
  try { await pick(); (await (shareLoad ||= import('./share-squadron.js?v=ia-10'))).openSquadron(shareSource(), { kind: from.dataset.share, from }); } catch (err) { console.error(err); shareLoad = null; chrome.toast('长图功能没能载入，检查网络后再点一次'); } finally { from.removeAttribute('aria-busy'); }
}

// ── Heat maps ───────────────────────────────────────────────────────────────────────────────────
const heatHost = { get data() { return data; }, get st() { return st; }, ui, chrome, address, mapName: D.mapName, esc };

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
  if (game) { e.preventDefault(); const sid = game.dataset.game; st.sid = sid; st.at = known.get(sid)?.start || 0; address(true, { battle: true }); openGame(sid, { file: game.dataset.file }); return; }
  const to = el('a[data-go]');
  if (to) { e.preventDefault(); visit(new URL(to.href).search); return; }
  const b = el('button');
  if (b) {
    const d = b.dataset;
    if (d.view !== undefined) { if (d.view !== st.view || st.clan || st.key) go({ ...fresh(), view: d.view }); }
    else if (d.season !== undefined) { if (Number(d.season) !== chosen().id) go({ ...st, ...toSet(d.season, ''), page: 0, sid: '' }); }
    else if (d.bracket !== undefined) { if (d.bracket !== chosen().br) go({ ...st, ...toSet(chosen().id, d.bracket), page: 0, sid: '' }); }
    else if (d.there !== undefined) go({ ...st, ...toSet(d.there, d.cap), page: 0, sid: '' });
    else if (d.kind !== undefined) { if (d.kind !== st.kind) location.assign(href({ kind: d.kind })); }
    else if (d.sort !== undefined) { const by = order(st.view); st.dir = by.key === d.sort && !by.asc ? 'asc' : ''; st.sort = d.sort; st.page = 0; address(false); show(); }
    else if (d.page !== undefined) { st.page = Number(d.page); address(true); show(); const top = body.getBoundingClientRect().top; if (top < 0) scrollBy({ top: top - 120, behavior: ui.canMove() ? 'smooth' : 'auto' }); }
    else if (d.type !== undefined) { st.type = d.type; address(false); show(); }
    else if (d.more !== undefined) moreBattles(10);
    else if (d.rest !== undefined) { const rows = [...b.parentElement.querySelectorAll('tr[hidden]')]; for (const r of rows) r.hidden = false; b.remove(); ui.enter(rows); rows[0]?.closest('.scroll').setAttribute('tabindex', '-1'); rows[0]?.closest('.scroll').focus({ preventScroll: true }); }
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
