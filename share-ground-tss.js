// 导出长图 on the 陆战赛事 page. Boards, one team, one pilot and one battle are the squadron page's drawings
// (share-squadron.js) with this page's words; a whole tournament is drawn here, its tables and bracket by
// share-tss-bracket.js (the air tournaments' drawing).
import { openShare, pick } from './share-card.js?v=ia-7';
import { PAD, INNER, drawable } from './share-sheet.js?v=ia-2';
import { footer, section, topline } from './share-views.js?v=ia-2';
import { rank } from './share-rank.js?v=ia-10';
import { battle, board, cells, COLS, game, lead, options as baseOptions, PARTS, pilot, profile, sortOf, team, title } from './share-squadron.js?v=ia-10';
import { bracket, standings } from './share-tss-bracket.js?v=ia-2';

const SITE = 'suzumiyaharuhi719.github.io/wt-air-rb-kobe-web';
const KINDS = { event: '赛事', board: '榜单', team: '队伍', pilot: '选手', game: '单局' };
const PARTS_OF = {
  event: [['roster', '冠军队员', 1], ['table', '积分榜和轮次', 1], ['bracket', '对阵图', 1], ['games', '每局结果', 1], ['teams', '参赛队伍', 1]],
  team: [['roster', '队员', 1], ['cups', '夺冠的赛事', 1], ...PARTS.team], pilot: [['cups', '夺冠的赛事', 1], ...PARTS.pilot],
};
const cup = { key: 'titles', head: '夺冠', page: '夺冠' };
for (const id of ['teams', 'pilots']) if (!COLS[id].some(c => c.key === 'titles')) COLS[id].unshift(cup);
// Kills and deaths belong to the player, who may take several vehicles in one battle.
COLS.units = COLS.units.filter(c => ['pick', 'wr', 'games'].includes(c.key)).map(c => (c.key === 'games' ? { ...c, head: '人次', page: '人次' } : c));
const said = name => drawable(name) || '未命名';
const oops = text => Object.assign(Error(text), { quiet: true });
const words = src => ({ what: src.G.KINDS[src.st.kind].name + '赛事', page: 'ground-tss.html', team: '队伍', key: 'id' });
const day = (src, ts) => src.when(ts, { dateOnly: true, withYear: true });
const cupList = (src, list) => list.slice(0, 12).map(e => ({ name: said(e.title), day: day(src, e.start) }));

// ── One tournament ──────────────────────────────────────────────────────────────────────────────
/** What share-tss-bracket.js draws, and the rest of the image's figures. */
export function eventSheet(src, e) {
  const { G } = src, ev = src.modelOf(e), team = id => said(ev.names.get(id)), champ = ev.champion && e.teams.find(t => t.id === ev.champion.id);
  return { e, ev, t: { champion: ev.champion?.id || '' }, open: !ev.champion, team, unit: '组', points: '胜', roundLabel: m => G.roundLabel(m, ev), champ,
    many: ev.series.filter(m => m.games.length > 1),
    lead: { label: '冠军', value: ev.champion ? said(ev.champion.name) : '待定', say: ev.champion ? (ev.state === 'walkover' ? '决赛没有对手' : '这个赛事打完了') : G.STATE_WORD[ev.state],
      lines: champ ? ['赢了 ' + champ.wins + ' 局，输了 ' + champ.losses + ' 局'] : [] },
    cells: [['队伍', String(e.teams.length)], ['对局', e.games + ' 局'], ['赛制', e.format + ' ' + (G.modeWord[e.mode] || '')]] };
}
const tourney = d => s => {
  topline(s, d, d.what);
  let y = title(s, 116, d.name, d.meta) + 16;
  y = cells(s, lead(s, d, y, d.lead) + 32, d.cells);
  if (d.champ && d.on('roster')) y = s.para(d.champ.players.filter(p => p.games).map(d.pilot).join('、'), PAD, section(s, y + 44, '冠军队员') + 26, INNER, { size: 24, lh: 1.6, color: s.t.text }) + 8;
  if (d.ev.standings.length && d.on('table')) y = standings(s, d, y);
  if (d.on('bracket')) y = bracket(s, d, y);
  if (d.many.length && d.on('games')) {
    y = section(s, y + 44, '每局结果', '只列打了不止一局的对阵');
    for (const m of d.many) {
      s.text(d.team(m.team_a) + ' 对 ' + d.team(m.team_b) + '　' + m.score_a + ' : ' + m.score_b, PAD, y + 34, { size: 24, weight: 700, max: INNER });
      y = s.para(m.games.map((g, i) => '第 ' + (i + 1) + ' 局 ' + d.map(g.map) + '，' + (g.game === 1 ? d.team(m.team_a) + ' 胜' : g.game === 2 ? d.team(m.team_b) + ' 胜' : g.game === 0 ? '平' : '胜负不明')).join('；'), PAD, y + 66, INNER, { size: 21, lh: 1.55, color: s.t.body }) + 12;
    }
  }
  if (d.on('teams')) {
    y = section(s, y + 44, '参赛队伍', '按赢的局数排');
    for (const t of d.e.teams) {
      s.text(said(t.name), PAD, y + 32, { size: 24, min: 17, weight: 700, max: 300 });
      s.text(t.players.map(d.pilot).join('、'), PAD + 320, y + 32, { size: 20, min: 14, color: s.t.body, max: INNER - 450 });
      s.text(t.wins + ' 胜 ' + t.losses + ' 负', PAD + INNER, y + 32, { size: 22, color: s.t.body, align: 'right' });
      y += 46;
    }
  }
  return footer(s, d, y - 4);
};
async function event(src, o, d, say, show) {
  say('读取赛事');
  await src.load('events');
  const e = src.have.events.find(x => String(x.tid) === String(o.ev)) || src.have.events[0];
  if (!e) throw oops('还没有赛事');
  show({ ev: String(e.tid) });
  await src.load('names');
  let n = 0;
  const no = new Map();
  Object.assign(d, eventSheet(src, e), {
    what: words(src).what, map: src.D.mapName,
    pilot: p => (o.hide ? '选手 ' + (no.get(p.player_key) || no.set(p.player_key, ++n).get(p.player_key)) : said(p.nick)),
    name: said(e.title), meta: [day(src, e.start), src.G.stagesWord(e)].filter(Boolean).join(' · '),
    link: d.at({ view: 'home', ev: e.tid }), linkText: '扫码看这个赛事',
  });
}

// ── Team, pilot, battle: the squadron page's, with cups and highlights added ────────────────────
async function teamSheet(src, o, d, say, show) {
  await team(src, o, d, say, show);
  await src.load('events');
  const t = src.have.teams.find(x => x.id === o.clan) || src.have.teams[0];
  d.roster = t.players.slice(0, 16).map((p, i) => (o.hide ? '选手 ' + (i + 1) : said(p.nick))).join('、');
  d.cups = cupList(src, src.have.events.filter(e => e.champion?.id === t.id));
}
async function pilotSheet(src, o, d, say, show) {
  await pilot(src, o, d, say, show);
  await src.load('events');
  const p = await src.data.pilot(o.key || src.have.pilots[0]?.player_key);
  d.cups = cupList(src, src.have.events.filter(e => p.titleTids.includes(e.tid)));
}
/** The best of one battle: who did the most of each thing. */
export function highlights(board, name) {
  return [['击毁最多', 'kills', '个'], ['打下飞机最多', 'air_kills', '架'], ['击沉最多', 'naval_kills', '艘'], ['助攻最多', 'assists', '次'], ['占点最多', 'captures', '次'], ['得分最高', 'score', '分']].flatMap(([what, k, noun]) => {
    const p = board.reduce((a, b) => (!a || (b[k] || 0) > (a[k] || 0) ? b : a), null);
    return p?.[k] > 0 ? [{ what, who: name(p), n: p[k] + ' ' + noun }] : [];
  });
}
async function gameSheet(src, o, d, say, show) {
  await game(src, o, d, say, show);
  d.best = highlights(d.g.board, d.pilot);
  const e = d.g.tid && (await src.load('events'), src.have.events.find(x => x.tid === d.g.tid));
  if (e) d.meta = said(e.title) + ' · ' + d.meta;
}

// ── Dialog ──────────────────────────────────────────────────────────────────────────────────────
const esc = x => String(x ?? '').replace(/[&<>"']/g, m => '&#' + m.charCodeAt(0) + ';');
function options(o, src) {
  if (o.kind !== 'event') return baseOptions(o, src);
  const list = src.have.events || [];
  return pick('ev', '赛事', list.map(e => '<option value="' + e.tid + '"' + (String(e.tid) === String(o.ev) ? ' selected' : '') + '>' + esc(e.title) + '（' + esc(day(src, e.start)) + '）</option>').join(''));
}
async function collect(src, o, say, show) {
  const w = src.words;
  const at = more => { const url = 'https://' + SITE + '/' + w.page, full = url + src.D.writeUrl({ ...src.D.readUrl(''), kind: src.st.kind, ...more }); return full.length > 200 ? url : full; };
  const d = { hide: o.hide, notes: [], shown: [], site: SITE, seed: { event: 89, board: 71, team: 73, pilot: 79, game: 83 }[o.kind], scopeLabel: '数据截至 ' + src.when(src.data.index.end) + ' ' + src.names, source: '数据来自公开录像，共 ' + src.D.int(src.data.index.games) + ' 局' + w.what + '。', at };
  await ({ event, board, team: teamSheet, pilot: pilotSheet, game: gameSheet })[o.kind](src, o, d, say, show);
  return d;
}
export const book = src => ({
  kinds: KINDS, first: '读取数据', cast: String, options, collect, parts: kind => PARTS_OF[kind],
  nameless: o => o.kind === 'team' || o.kind === 'event' || (o.kind === 'board' && ['teams', 'units'].includes(o.board)),
  view: (o, d) => ({ event: tourney, board: rank, team: profile, pilot: profile, game: battle })[o.kind](d),
  picked: (o, key) => { if (key === 'type') o.br = ''; return ['board', 'type'].includes(key); },
  title: (o, d) => KINDS[o.kind] + '长图：' + d.name,
  start: (from, { kind }) => ({ kind, board: from.st.view === 'records' ? 'records' : from.board, count: '10', metric: 'kills', type: from.st.type, br: String(from.st.br ?? ''), map: '', fmt: from.st.fmt, clan: from.team || '', key: from.key || '', ev: String(from.ev || ''), sid: from.game?.sid || from.data.index.latest[0]?.sid || '' }),
  fileName: (o, d) => ['KOBE', src.G.KINDS[src.st.kind].name + '赛事', d.name, new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Shanghai' }).format(o.kind === 'game' ? d.g.start * 1000 : o.kind === 'event' ? d.e.start * 1000 : Date.now()).replaceAll('-', '')].join('_').replace(/[\\/:*?"<>|\s\u0000-\u001f]+/g, '-').slice(0, 120) + '.png',
});
export const openGroundTss = (source, at) => { const src = { ...source, words: words(source) }; return openShare({ ...src, book: book(src) }, at); };
