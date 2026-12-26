// 陆战赛事（坦克、混合、海战 TSS）：地址、读数据、赛事的轮次/积分榜/冠军。No page code here: ground-tss.js,
// share-ground-tss.js, pilot_gtss.js and the tests use it. Battles, teams, pilots and heat maps have the squadron
// files' format, so squadron-data.js reads them; only `events` is new (ground-tss/FORMAT.md).
import * as S from './squadron-data.js?v=ia-7';

export const KINDS = { tank: { name: '坦克' }, mixed: { name: '混合' }, ship: { name: '海战' } };
export const VIEWS = { home: '赛事', teams: '队伍', pilots: '选手', units: '载具', records: '纪录', heat: '热力图' };
export const TYPES = { ...S.TYPES, ship: '舰艇' };
export const METRICS = [...S.METRICS.slice(0, 3), ['naval_kills', '击沉舰艇', '艘'], ...S.METRICS.slice(3)];
export const PAGE = './ground-tss.html';

// ── Address ─────────────────────────────────────────────────────────────────────────────────────
const TEXT = ['team', 'key', 'q', 'map', 'type', 'br', 'sort', 'dir', 'fmt', 'sid', 'layer', 'look', 't', 'all', 'plane'];
export function readUrl(search) {
  const p = new URLSearchParams(search), st = Object.fromEntries(TEXT.map(k => [k, (p.get(k) || '').slice(0, 120)]));
  st.kind = Object.hasOwn(KINDS, p.get('kind')) ? p.get('kind') : 'tank';
  st.ev = /^\d{1,12}$/.test(p.get('ev') || '') ? Number(p.get('ev')) : 0;
  if (st.plane !== 'air') st.plane = '';
  if (!/^[\w-]{16}$/.test(st.key)) st.key = '';
  if (!/^[\w-]{1,24}$/.test(st.team)) st.team = '';
  st.view = Object.hasOwn(VIEWS, p.get('view')) ? p.get('view') : st.team ? 'teams' : st.key ? 'pilots' : 'home';
  if (!/^[0-9a-f]{16}$/.test(st.sid)) st.sid = '';
  st.at = Math.max(0, Math.floor(Number(p.get('at')) || 0));
  st.page = Math.max(0, Math.floor(Number(p.get('page')) || 0));
  st.home = p.get('home') === '2' ? 2 : 1;
  return st;
}
const OWN = { home: ['q', 'all'], teams: ['team', 'q', 'fmt', 'sort', 'dir', 'page'], pilots: ['key', 'q', 'sort', 'dir', 'page'], units: ['type', 'br', 'sort', 'dir', 'q'], records: [], heat: ['map', 'plane', 'layer', 'look', 'home', 't'] };
export function writeUrl(st) {
  const p = new URLSearchParams();
  if (st.kind !== 'tank') p.set('kind', st.kind);
  if (st.view !== 'home') p.set('view', st.view);
  if (st.view === 'home' && st.ev) p.set('ev', String(st.ev));
  for (const k of OWN[st.view]) if (st[k] && !(k === 'home' && st.home === 1)) p.set(k, String(st[k]));
  if (st.sid) { p.set('sid', st.sid); if (st.at) p.set('at', String(st.at)); }
  const s = p.toString();
  return s ? '?' + s : '';
}

// ── Files ───────────────────────────────────────────────────────────────────────────────────────
export const indexPath = kind => './sqb/' + kind + '/public/index.json';
/** The squadron reader on this kind's folder, plus the events list. */
export function openData(kind, more = {}) {
  const data = S.openData(kind, { base: indexPath(kind), ...more });
  data.events = async () => (await Promise.all([].concat(data.index.events || []).map(f => data.file(f)))).flat();
  return data;
}

// ── One event ───────────────────────────────────────────────────────────────────────────────────
const tabled = s => s === 'Swiss' || s === 'Group';
const ORDER = ['Group', 'Swiss', 'Bracket', 'Winner', 'WinnerFinal', 'Looser', 'Loser', 'LoserFinal', 'Semifinal', 'Bronze', 'Final', 'GrandFinal'];
const RENAME = { Looser: 'Loser', LoserFinal: 'Loser', WinnerFinal: 'Winner' };
const finals = s => s === 'Final' || s === 'GrandFinal';
const idOf = (s, i) => s.teamIds?.[i] || s.teams?.[i] || '';
const inOrder = (a, b) => ORDER.indexOf(a.from) - ORDER.indexOf(b.from) || a.start - b.start || a.mid - b.mid;

/** Rounds are not in the files: they follow from who met whom. Elimination rounds are counted back from the last match,
 *  so a free pass leaves a gap instead of moving a match into an earlier round. */
function place(list, lower) {
  const last = new Map();
  for (const m of list) {
    m.kids = [m.team_a, m.team_b].map(t => t && last.get(t)).filter(Boolean);
    m.kids = m.kids.filter((k, i) => m.kids.indexOf(k) === i);
    m.round = 1 + Math.max(0, ...m.kids.map(k => k.round));
    for (const k of m.kids) k.parent = m;
    // who goes on: the winner; when nobody is named, either side. Who lost is out of this bracket.
    last.delete(m.team_a); last.delete(m.team_b);
    for (const t of m.series_winner ? [m.series_winner] : [m.team_a, m.team_b]) if (t) last.set(t, m);
  }
  for (let i = list.length - 1; i >= 0; i--) if (list[i].parent) list[i].round = list[i].parent.round - 1;
  const used = new Set(), put = (m, pair) => {
    m.pair = pair; used.add(m.round + '/' + pair);
    m.kids.forEach((k, i) => put(k, lower && m.kids.length === 1 ? pair : 2 * pair - 1 + i));
  };
  for (const m of list.filter(x => !x.parent).sort((a, b) => b.round - a.round)) {
    let pair = 1;
    while (used.has(m.round + '/' + pair)) pair++;
    put(m, pair);
  }
  for (const m of list) { delete m.kids; delete m.parent; }
}
/** Swiss and groups: a team's k-th match is round k. Groups are the teams that play each other. */
function rounds(list) {
  const played = new Map(), root = new Map();
  const top = t => { while (root.get(t) && root.get(t) !== t) t = root.get(t); return t; };
  for (const m of list) {
    m.round = 1 + Math.max(0, ...[m.team_a, m.team_b].filter(Boolean).map(t => played.get(t) || 0));
    for (const t of [m.team_a, m.team_b]) if (t) { played.set(t, m.round); if (!root.has(t)) root.set(t, t); }
    if (m.team_a && m.team_b) root.set(top(m.team_b), top(m.team_a));
    m.group = 1;
  }
  if (list.some(m => m.from === 'Group')) {
    const no = new Map();
    for (const m of list) { const g = top(m.team_a || m.team_b); if (!no.has(g)) no.set(g, no.size + 1); m.group = no.get(g); }
  }
}
function table(list) {
  const rows = new Map(), row = t => rows.get(t) || rows.set(t, { team: t, wins: 0, losses: 0, draws: 0, met: [] }).get(t);
  for (const m of list) {
    for (const [t, other] of [[m.team_a, m.team_b], [m.team_b, m.team_a]]) {
      if (!t) continue;
      const r = row(t);
      if (other) r.met.push(other);
      if (m.series_winner === t) r.wins++; else if (m.series_winner) r.losses++; else if (m.draw) r.draws++;
    }
  }
  const strength = r => r.met.reduce((n, t) => n + (rows.get(t)?.wins || 0), 0);
  return [...rows.values()].sort((a, b) => b.wins - a.wins || a.losses - b.losses || strength(b) - strength(a))
    .map(({ met, ...r }) => ({ ...r, points: r.wins }));
}
/** { series, standings, names, champion, state, double, rounds } of one event.
 *  series: team_a / team_b are team ids (names: id → shown name); round, pair, group as share-tss-bracket.js draws them. */
export function model(e) {
  const names = new Map(), known = new Map(e.teams.map(t => [t.id, t.name]));
  const series = e.series.map(s => {
    const [a, b] = [0, 1].map(i => { const id = idOf(s, i); if (id) names.set(id, known.get(id) || s.teams[i] || s.entryTeams?.[i] || '无名队'); return id; });
    return { ...s, from: s.stage, stage: RENAME[s.stage] || s.stage, team_a: a, team_b: b, series_winner: s.winner === 1 ? a : s.winner === 2 ? b : '', draw: s.winner === 0, score_a: s.score?.[0] ?? 0, score_b: s.score?.[1] ?? 0, games: s.games.map(g => ({ ...g, game: g.winner, winner: g.winner === 0 ? 'draw' : g.winner })) };
  });
  const knock = series.filter(m => !tabled(m.from)), double = knock.some(m => m.stage === 'Loser');
  if (double) for (const m of knock) if (m.from === 'Semifinal') m.stage = 'Loser';
  if (!double) for (const m of knock) if (m.from === 'Semifinal') m.stage = 'Winner';
  place(knock.filter(m => m.stage !== 'Loser' && m.stage !== 'Bronze').sort(inOrder), false);
  place(knock.filter(m => m.stage === 'Loser').sort(inOrder), true);
  for (const m of knock) if (m.stage === 'Bronze') { m.round = 1; m.pair = 1; }
  for (const m of knock) m.group = 1;
  const standings = [];
  for (const stage of ['Group', 'Swiss']) {
    const list = series.filter(m => m.from === stage).sort(inOrder);
    if (!list.length) continue;
    rounds(list);
    for (const group of [...new Set(list.map(m => m.group))]) {
      const own = list.filter(m => m.group === group);
      standings.push({ stage, group, round: Math.max(...own.map(m => m.round)), teams: table(own) });
    }
  }
  const last = knock.filter(m => finals(m.from)).sort(inOrder).at(-1), alone = last && !(last.team_a && last.team_b) ? last.team_a || last.team_b : '';
  const champion = e.champion ? { id: e.champion.id || '', name: e.champion.name } : alone ? { id: alone, name: names.get(alone) } : null;
  // The final's winner is known but the files name no champion: not a case the files have; nothing to invent.
  const state = champion ? (alone ? 'walkover' : 'champion') : knock.length ? 'pending' : 'open';
  return { series, standings, names, champion, state, double, rounds: Math.max(0, ...knock.filter(m => m.stage !== 'Loser' && m.stage !== 'Bronze').map(m => m.round)) };
}
/** The round's name, on the page and in the image. */
export function roundLabel(m, ev) {
  if (tabled(m.from)) return (m.from === 'Group' ? String.fromCharCode(64 + m.group) + ' 组' : '') + '第 ' + m.round + ' 轮';
  if (finals(m.from)) return ev.double ? '总决赛' : '决赛';
  if (m.stage === 'Bronze') return '季军赛';
  if (m.stage === 'Loser') return '败者组第 ' + m.round + ' 轮';
  const done = ev.series.some(x => finals(x.from)), left = ev.rounds - m.round;
  if (done && left === 1) return ev.double ? '胜者组决赛' : '半决赛';
  if (done && left === 2 && !ev.double) return '八进四';
  return (ev.double ? '胜者组' : '') + '第 ' + m.round + ' 轮';
}
export const STATE_WORD = { pending: '决赛结果还没同步到', open: '还没定出冠军' };
export const championLine = ev => (ev.champion ? ev.champion.name + ' 夺冠' : STATE_WORD[ev.state]);
export const modeWord = { AB: '街机', RB: '历史', SB: '全真' };
export const stagesWord = e => [e.stages.includes('Group') && '小组赛', e.stages.includes('Swiss') && '瑞士轮', e.stages.some(x => x === 'Winner' || x === 'Bracket' || x === 'Final') && (e.stages.some(x => x === 'Looser' || x === 'Loser') ? '双败淘汰' : '单败淘汰')].filter(Boolean).join(' + ');
