// 导出长图 on the tournament page: which images there are, their options, and the data each one needs.
// The dialog, the pictures and the replay decoding are share-card.js; the numbers come from tss_ui.js (`src`).
import { openShare, esc, gallery, ground, pick, portion, replay, seg, stage, SITE } from './share-card.js?v=ia-7';
import { drawable } from './share-sheet.js?v=ia-2';
import { mmss, splitCraft } from './share-views.js?v=ia-2';
import { event, game, series, PARTS } from './share-tss-views.js?v=ia-2';
import { team, TEAM_PARTS } from './share-tss-team.js?v=ia-2';
import { chosen, COUNTS, header, HEADS, lined, rank, rankedBy, swap } from './share-rank.js?v=ia-10';
import { chronicle, flew, highlights, profiles, totals, weaponId } from './share-tss-story.js?v=ia-2';
import { craftName } from './share-names.js?v=ia-1';

const KINDS = { event: '赛事', series: '比赛', game: '单局', team: '队伍', board: '榜单' };
const BOARDS = { aircraft: '飞机', missiles: '导弹', players: '选手', titles: '夺冠次数' };
let squads = null; // the team list, once it has been read
const loaded = new Map(); // events already read: their matches can be listed
const oops = text => Object.assign(Error(text), { quiet: true });
const ready = m => m.team_a && m.team_b && (m.series_winner || m.games.length);
const FINALS = ['Final', 'GrandFinal'];

/** Name of a team or a pilot, or its number when names are hidden. The number stays the same within an event. */
const numbered = new WeakMap(); // event → its numbers, one set for the image and the dialog
function names(ev, hide) {
  if (!numbered.has(ev)) numbered.set(ev, new Map());
  const no = numbered.get(ev), solo = ev.format === '1v1', say = name => drawable(name) || '未命名';
  const number = key => { if (!no.has(key)) no.set(key, no.size + 1); return '选手 ' + no.get(key); };
  const own = new Map(); // in 1v1 the team is the pilot
  if (solo) for (const m of ev.series) for (const g of m.games) for (const p of g.board) if (flew(p)) own.set(p.player_key, p.team);
  return {
    team: name => (hide && solo ? number('t:' + name) : say(name)),
    pilot: p => { const key = p.player_key || p.key; return !hide ? say(p.nick) : number(own.has(key) ? 't:' + own.get(key) : 'p:' + key); },
  };
}

function placesOf(src, ev) {
  const table = ev.standings.at(-1), { champion } = ev;
  if (!champion) return [];
  if (ev.champion_source === 'standings') return (table?.teams || []).filter(r => r.team !== champion).slice(0, 2).map((r, i) => [['亚军', '季军'][i], r.team, r.points + ' 分，' + r.wins + ' 胜 ' + r.losses + ' 负']);
  const other = m => (m && m.series_winner ? (m.series_winner === m.team_a ? m.team_b : m.team_a) : ''), of = st => ev.series.filter(m => st.includes(m.stage));
  const final = of(FINALS).sort((a, b) => a.pair - b.pair).at(-1), out = [['亚军', other(final) === champion ? '' : other(final)]];
  const bronze = of(['Bronze'])[0], low = of(['LoserFinal']).length > 0;
  if (bronze?.series_winner) out.push(['季军', bronze.series_winner]);
  else if (low) out.push(['季军', other(of(['Semifinal'])[0])]);
  else {
    const last = Math.max(0, ...of(['Winner', 'Bracket']).map(m => m.round)), semis = of(['Winner', 'Bracket']).filter(m => m.round === last).map(other).filter(Boolean);
    if (semis.length) out.push([semis.length > 1 ? '并列第三' : '季军', ...[semis]]);
  }
  return out.filter(x => x[1]);
}

/** The page opens on RB; the address of any other event has to name its mode, or the page drops the event. */
const mode = t => (t.game_mode === 'RB' ? '' : '&mode=' + t.game_mode);

/** The page's round name, without the R: 胜者组 R5 → 胜者组第 5 轮. */
const plainRound = (src, m, double) => (['Swiss', 'Group'].includes(m.stage) ? (src.stages[m.stage] || m.stage) + '第 ' + m.round + ' 轮' : src.roundLabel(m, double).replace(/ R(\d+)$/, '第 $1 轮'));

async function collectEvent(src, o, d, say) {
  const { ev, t } = d, name = d.team;
  if (!ev.series.length) throw oops(src.upcoming(t) ? '还没开赛，赛程没有公布' : '赛程还没有公布');
  d.meta = [src.dateTime(t.start), t.format + ' ' + (src.modes[t.game_mode] || t.game_mode), src.hint(t), src.brOf(t) && '权重 ' + src.brOf(t), (t.starting_teams || t.registered_teams) + (t.format === '1v1' ? ' 人参赛' : ' 队参赛')].filter(Boolean).join(' · ');
  d.places = placesOf(src, ev).map(([label, who, note]) => [label, Array.isArray(who) ? who.map(name).join('、') : name(who), note]);
  d.crew = [];
  const live = ev.series.filter(m => m.team_a && m.team_b), done = m => m.series_winner || m.games.some(g => g.winner === 'draw');
  // Without a result, but the round after it has been played: nobody is waiting for that match any more
  const later = m => ev.series.some(x => x.series_winner && (x.stage === m.stage && (x.group || 1) === (m.group || 1) && x.round > m.round || FINALS.includes(x.stage) && !FINALS.includes(m.stage)));
  const waiting = live.filter(m => !done(m) && !later(m)).length;
  if (t.champion) {
    say('核对冠军阵容');
    const { keys } = src.winners(ev), rows = totals(ev.series.flatMap(m => m.games), t.champion), counts = await src.titles().catch(() => new Map());
    d.crew = keys.map(key => rows.find(r => r.key === key) || { key, nick: ev.teams.flatMap(x => x.players).find(p => p.player_key === key)?.nick || '', n: 0, k: 0, d: 0, craft: [] })
      .sort((a, b) => b.n - a.n || b.k - a.k).map(r => ({ ...r, titles: counts.get(r.key) || 0 }));
    const run = live.filter(m => [m.team_a, m.team_b].includes(t.champion)), won = run.filter(m => m.series_winner === t.champion).length, lost = run.filter(m => m.series_winner && m.series_winner !== t.champion).length;
    const final = ev.series.filter(m => FINALS.includes(m.stage) && [m.team_a, m.team_b].includes(t.champion) && m.team_a && m.team_b).at(-1), first = final?.team_a === t.champion;
    d.crown = { label: t.champion_source === 'standings' ? '积分第一' : '冠军', name: name(t.champion), lines: run.length ? ['打了 ' + (won + lost) + ' 场', won + ' 胜 ' + lost + ' 负'] : [] };
    const second = ev.standings.at(-1)?.teams.find(r => r.team !== t.champion), me = ev.standings.at(-1)?.teams.find(r => r.team === t.champion);
    d.headline = t.champion_source === 'standings'
      ? (me?.points != null ? me.points + ' 分拿到第一' : '积分第一') + (second?.points == null ? '' : second.points === me?.points ? '，和 ' + name(second.team) + ' 同分，靠对手分领先' : '，比 ' + name(second.team) + ' 多 ' + (me.points - second.points) + ' 分')
      : final ? '总决赛 ' + (first ? final.score_a + ':' + final.score_b : final.score_b + ':' + final.score_a) + ' 胜 ' + name(first ? final.team_b : final.team_a) : t.champion_source === 'walkover' ? '夺冠，决赛没有对手' : '夺冠';
    d.recorded = '只算有录像的 ' + rows.reduce((n, r) => Math.max(n, r.n), 0) + ' 局';
  } else {
    const over = src.generated > Math.max(t.end || 0, t.start) + 86400;
    d.crown = { label: '赛事状态', name: over && !waiting ? '没有冠军' : '进行中', lines: ['已打完 ' + live.filter(done).length + ' 场', ...(waiting ? ['还有 ' + waiting + ' 场没有结果'] : [])] };
    const final = ev.series.find(m => FINALS.includes(m.stage) && m.team_a && m.team_b);
    d.headline = final ? name(final.team_a) + ' 和 ' + name(final.team_b) + ' 争冠军' : over && !waiting ? '比赛已经停了，官方没有公布冠军' : '冠军还没有产生';
  }
  // The event's best scorers and most flown aircraft, from every scoreboard there is
  const boards = ev.series.flatMap(m => m.games).filter(g => g.board.some(flew)), stars = new Map(), flown = new Map();
  for (const g of boards) for (const p of g.board.filter(flew)) {
    const r = stars.get(p.player_key) || { key: p.player_key, nick: p.nick, team: p.team, n: 0, k: 0, d: 0 }, list = p.flown || [p.aircraft];
    r.n++; r.k += p.air || 0; r.d += p.deaths || 0;
    stars.set(p.player_key, r);
    for (const id of list) { const c = flown.get(id) || { n: 0, k: 0 }; c.n++; flown.set(id, c); }
    flown.get(list.at(-1)).k += p.air || 0;
  }
  d.filmed = boards.length;
  d.stars = [...stars.values()].filter(r => r.k).sort((a, b) => b.k - a.k || a.d - b.d || a.n - b.n).slice(0, 5);
  d.crafts = [...flown].sort((a, b) => b[1].n - a[1].n || b[1].k - a[1].k).slice(0, 6);
  say('载入图片');
  const units = o.parts.crew ? d.crew.map(p => p.craft[0]).filter(Boolean) : [], more = o.parts.crafts ? d.crafts.map(x => x[0]) : [];
  d.want = units.length + more.length > 0;
  const [lead, rest] = await Promise.all([gallery(units, [], units.length > 1 ? 'sm' : 'hd'), gallery(more.filter(id => !units.includes(id)), [], 'sm')]);
  for (const [id, img] of rest.unit) lead.unit.set(id, img);
  d.art = lead;
  if (units[0]) d.crown.img = d.art.unit.get(units[0]);
  d.shown = [...new Set(units)].map(id => ({ kind: 'unit', id, name: craftName(id) }));
  d.source = '赛程和比分取自 TSS 公开赛果。' + (!t.games ? '' : t.downloaded === t.games ? t.games + ' 局都有录像。' : t.games + ' 局里 ' + t.downloaded + ' 局有录像。');
  if (live.some(m => !done(m)) && (t.champion || !waiting)) d.source += '没写比分的场次，官方没有结果。';
  d.link = d.home + '?tid=' + t.tournament_id + mode(t);
}

/** The pilots of a match in a fixed order: the dialog and the image mean the same one by its place. */
const roster = m => [...totals(m.games, m.team_a), ...totals(m.games, m.team_b)];
/** Whose lines the maps show: everybody, one team, or one pilot. */
function watch(d, m, trace) {
  const team = { a: m.team_a, b: m.team_b }[trace], one = /^p\d+$/.test(trace) ? roster(m)[+trace.slice(1)] : null;
  d.sees = p => (team ? p.team === team : one ? p.player_key === one.key : true);
  d.watched = team ? d.team(team) : one ? d.pilot(one) : '';
}
function traceOption(m, say, now, g) {
  const own = (v, text) => '<option value="' + v + '"' + (v === now ? ' selected' : '') + '>' + esc(text) + '</option>', teams = own('a', say.team(m.team_a)) + own('b', say.team(m.team_b)), list = roster(m);
  if (!list.length) return '';
  const crew = list.map((p, i) => (!g || g.board.some(q => q.player_key === p.key && flew(q)) ? own('p' + i, say.pilot(p)) : '')).join('');
  return pick('trace', '飞行路线', own('all', '全部') + (list.length > 2 ? '<optgroup label="一支队伍">' + teams + '</optgroup><optgroup label="一名选手">' + crew + '</optgroup>' : teams));
}

/** Which side of a game the match's first team flew on. */
const sideA = m => g => { const p = g.board.find(x => x.team === m.team_a); return p ? p.side : 3 - (g.board.find(x => x.team === m.team_b)?.side || 2); };

/** One game with its replay read: { g, c, base, why }. c is null when there is nothing to read, and why says so. */
async function readGame(src, d, g, say, label = '') {
  const row = { g, c: null, base: null, why: '没有录像，看不到过程' }, url = src.wtcbOf(g);
  if (!url || !g.board.length) return row;
  try {
    const track = await replay(url, g.session_id_hex, g.board.map(p => p.nick), p => say(label + stage(p), portion(p, g.combat && g.combat.duration / 1000)));
    row.c = chronicle(g, track);
    if (!row.c.air.length) return { ...row, c: null, why: '录像里的昵称和计分板对不上' };
    row.base = await ground(track.level, track.mission).catch(() => null);
  } catch (err) {
    row.why = '录像没能读出来（' + err.message + '）';
    d.notes.push(label + row.why);
  }
  return row;
}

/** Pictures of the aircraft in the image and of the missiles its highlights name. */
async function pictures(d, crafts, size = 'sm') {
  const units = [...new Set(crafts.filter(Boolean))], shots = (d.best || []).filter(h => h.k), arms = [...new Set(shots.filter(h => h.k.w !== '机炮').map(h => weaponId(h.g, h.k.w)))];
  d.want = units.length > 0;
  d.art = await gallery(units, arms, size);
  d.shown = units.map(id => ({ kind: 'unit', id, name: craftName(id) })).concat(arms.filter(id => d.art.weapon.get(id) && id.includes('_')).map(id => ({ kind: 'weapon', id, name: shots.find(h => weaponId(h.g, h.k.w) === id).k.w })));
}

async function collectSeries(src, o, d, say, show) {
  const { ev, t } = d, list = ev.series.filter(ready);
  if (!list.length) throw oops('这项赛事还没有打完的比赛');
  const m = d.m = list.find(x => x.series_id === o.series) || [...list].reverse().find(x => FINALS.includes(x.stage)) || list.at(-1);
  show({ series: m.series_id });
  const games = m.games, first = games.find(g => g.combat?.ts || g.start_time);
  d.meta = [d.roundLabel(m), m.bo, first && src.dateTime(first.combat?.ts || first.start_time), t.format + ' ' + (src.modes[t.game_mode] || t.game_mode)].filter(Boolean).join(' · ');
  d.sideA = sideA(m);
  d.lineup = { a: totals(games, m.team_a), b: totals(games, m.team_b) };
  d.games = [];
  for (const [i, g] of games.entries()) d.games.push(await readGame(src, d, g, (text, part) => say(text, (i + part) / games.length), games.length > 1 ? '第 ' + g.game_index + ' 局：' : ''));
  d.best = highlights(m, d.games, src.winnerOf);
  d.num = src.num;
  d.profiles = profiles(d.games);
  watch(d, m, o.trace);
  d.told = d.games.some(x => x.c);
  d.lineNote = games.length > 1 ? '按 ' + games.filter(g => g.board.length).length + ' 局合计' : '';
  say('载入图片');
  await pictures(d, [...d.lineup.a, ...d.lineup.b].map(p => p.craft[0]).concat(d.best.map(h => h.p && (h.p.flown || [h.p.aircraft]).at(-1))));
  d.source = '比分和计分板取自 TSS 公开赛果' + (d.told ? '，路线、时间和距离取自同一局的公开录像' : '') + '。';
  d.link = d.home + '?tid=' + t.tournament_id + mode(t) + '&series=' + encodeURIComponent(m.series_id);
}

/** One game: the same facts as in the match, larger. */
async function collectGame(src, o, d, say, show) {
  const { ev, t } = d, list = ev.series.filter(m => ready(m) && m.games.some(g => g.board.length));
  if (!list.length) throw oops('这项赛事没有录像，做不了单局图');
  const m = list.find(x => x.series_id === o.series) || [...list].reverse().find(x => FINALS.includes(x.stage)) || list.at(-1), games = m.games.filter(g => g.board.length), g = games.find(x => x.session_id_hex === o.game) || games.at(-1);
  d.m = { ...m, games: [g] };
  show({ series: m.series_id, game: g.session_id_hex });
  d.sideA = sideA(m);
  const row = d.row = await readGame(src, d, g, (text, part) => say(text, part));
  const a = d.sideA(g), sum = side => g.board.filter(p => p.side === side).reduce((n, p) => n + (p.air || 0), 0), win = src.winnerOf(g), ts = g.combat?.ts || g.start_time, time = g.combat ? g.combat.duration / 1000 : row.c?.end;
  d.meta = [t.name, d.roundLabel(m), m.games.length > 1 && '第 ' + g.game_index + ' 局', ts && src.dateTime(ts), time && '时长 ' + mmss(time)].filter(Boolean).join(' · ');
  d.tally = { team_a: m.team_a, team_b: m.team_b, score_a: sum(a), score_b: sum(3 - a), series_winner: win === 'draw' ? '' : win };
  d.lineup = { a: totals([g], m.team_a), b: totals([g], m.team_b) };
  d.best = highlights({ games: [g], series_winner: d.tally.series_winner }, [row], src.winnerOf);
  d.num = src.num;
  d.profiles = profiles([row]);
  watch(d, m, o.trace);
  await pictures(d, g.board.flatMap(p => (p.flown || [p.aircraft]).at(-1)));
  d.source = '计分板取自 TSS 公开赛果' + (row.c ? '，路线、时间和距离取自同一局的公开录像' : '') + '。';
  d.link = d.home + '?tid=' + t.tournament_id + mode(t) + '&sid=' + g.session_id_hex;
}

async function collectTeam(src, o, say, show) {
  say('读取队伍');
  squads = await src.squads();
  const r = squads.byId.get(o.team) || [...squads.teams].filter(x => x.format === '4v4').sort((a, b) => b.games - a.games)[0], solo = r.format === '1v1';
  show({ team: r.id });
  const info = src.squad(r), said = name => drawable(name) || '未命名', no = new Map(r.people.map(([key], i) => [key, '选手 ' + (i + 1)]));
  const d = { r, info, solo, hide: o.hide, notes: [], seed: 37, site: SITE, scopeLabel: 'TSS 空战赛事', linkText: '扫码看' + (solo ? '这名选手' : '这支队伍'), pilot: p => (o.hide ? no.get(p.key) : said(p.nick)) };
  const events = r.tids.map(id => src.events.find(t => t.tournament_id === id)).filter(Boolean).sort((a, b) => b.start - a.start), games = [];
  let read = 0;
  await Promise.all(events.map(async t => {
    try { const ev = await src.event(t), own = src.ownGames(r, ev); for (const x of own.games) games.push({ ...x, t, own: own.own }); } catch { d.missing = (d.missing || 0) + 1; }
    say('读取比赛 ' + ++read + ' / ' + events.length, read / events.length);
  }));
  games.sort((a, b) => b.g.start_time - a.g.start_time);
  const who = new Map(r.people.map(([key, n, core, nicks]) => [key, { key, n, core, nick: nicks[0], k: 0, d: 0, craft: new Map() }])), crafts = new Map();
  for (const { g, side } of games) for (const p of g.board) {
    const x = p.side === side && flew(p) && who.get(p.player_key);
    if (!x) continue;
    x.k += p.air || 0; x.d += p.deaths || 0;
    const list = p.flown || [p.aircraft];
    for (const id of list) { x.craft.set(id, (x.craft.get(id) || 0) + 1); const c = crafts.get(id) || { n: 0, k: 0 }; c.n++; crafts.set(id, c); }
    crafts.get(list.at(-1)).k += p.air || 0;
  }
  d.people = [...who.values()].map(x => ({ ...x, craft: [...x.craft].sort((a, b) => b[1] - a[1]).map(q => q[0]) }));
  d.crafts = [...crafts].sort((a, b) => b[1].n - a[1].n || b[1].k - a[1].k).slice(0, 6);
  d.name = o.hide && solo ? '选手 1' : said(r.name);
  const old = [...new Set(r.names.map(n => n[0]))].filter(n => n !== r.names.at(-1)[0]);
  d.meta = [r.format, src.date(r.from) + (src.date(r.from) === src.date(r.to) ? '' : ' 至 ' + src.date(r.to)), !o.hide && old.length ? '以前叫 ' + old.slice(-3).map(said).join('、') : ''].filter(Boolean).join(' · ');
  const decided = r.wins + r.losses, thin = decided < src.THIN;
  d.cells = [['出战', r.games + ' 局'], ['参加', r.tids.length + ' 项'], ['胜率', decided ? src.percent(r.wins / decided) : '—'], ['夺冠', info.titles == null ? '—' : info.titles + ' 次']];
  await pictures(d, d.people.map(p => p.craft[0]).concat(d.crafts.map(c => c[0])), 'sm');
  d.lead = { label: '战绩', value: r.wins + ' 胜 ' + r.losses + ' 负', lines: [r.draws ? r.draws + ' 平' : '', d.crafts[0] ? '最常开 ' + splitCraft(craftName(d.crafts[0][0]))[0] : ''], img: d.crafts[0] && d.art.unit.get(d.crafts[0][0]),
    say: info.top.length ? info.top.slice(0, 2).map(info.trait).join('，') : thin ? '局数还少，胜率先当参考' : info.gauges.length ? '打法均衡，没有特别突出的地方' : '10 局里大约赢 ' + Math.round(10 * r.wins / decided) + ' 局' };
  const maps = new Map();
  for (const { g, own } of games) { const win = src.winnerOf(g), name = src.mapName(g.map), x = maps.get(name) || { name, n: 0, w: 0, l: 0 }; x.n++; if (win === own) x.w++; else if (win && win !== 'draw') x.l++; maps.set(name, x); }
  d.maps = [...maps.values()].sort((a, b) => b.n - a.n || b.w - a.w).slice(0, 5);
  d.last = games.slice(0, 8).map(({ g, side, t, own }) => {
    const foe = g.board.find(p => p.side === 3 - side && flew(p)), win = src.winnerOf(g);
    return { res: win === own ? '胜' : win === 'draw' ? '平' : win ? '负' : '—', foe: !foe ? '对手没上场' : o.hide && solo ? '对手' : said(foe.team), map: src.mapName(g.map), event: t.name, day: src.date(g.start_time).slice(5) };
  });
  d.how = info.gauges.length ? ['打法用 ' + r.style.n + ' 局录像，和 ' + info.ref.n + ' 支同人数的队比，已扣掉机型、地图、版本和出生方的影响。差距明显的才写结论。'] : [];
  d.source = (solo ? '按选手编号认人，改名也算同一个。' : '按出战选手认队，改队名也算同一支。') + '战绩截至 ' + src.date(squads.asof) + '。打下和机型按收录的 ' + games.length + ' 局计分板。' + (d.missing ? '有 ' + d.missing + ' 项赛事没读到。' : '');
  if (d.missing) d.notes.push('有 ' + d.missing + ' 项赛事没读到，打下和机型不全');
  d.link = 'https://' + SITE + '/tss.html?tab=squads&team=' + r.id;
  return d;
}

// The boards are drawn like the strength boards (share-rank.js): same places, same choice of columns.
const USUAL = { aircraft: ['kd', 'wr', 'kr', 'n', 'rank'], missiles: ['kill', 'n', 'kills', 'maxLaunchKm'], players: ['kd', 'wr', 'kr', 'n', 'team'], titles: ['titles', 'f4', 'f2', 'f1', 'used'] };
const fields = (src, id) => Object.entries(src.cols[id]).filter(([k]) => k !== 'name').map(([key, page]) => ({ key, page, head: key === 'n' && id === 'missiles' ? '发射数' : HEADS[key] || page, sub: ['rank', 'team', 'used'].includes(key), ...(key === 'last' && { text: true, max: 210 }) }));
const headerOf = (make, src, id) => make('tss-' + id, fields(src, id), USUAL[id]);
/** The page's figure; ratios always with two digits, so a column lines up. */
const figure = (src, k, v) => (['kd', 'pure', 'kr'].includes(k) ? src.num(v) : src.label(k, v));
async function collectBoard(src, o, say) {
  const got = await src.board(o.board, part => say('读取比赛 ' + Math.round(100 * part) + '%', part)), { cols } = src, id = o.board;
  // A board sorted by a word has no length to draw: the figure it opens with is used instead
  const usual = USUAL[id][0], field = got.rows.some(x => Number.isFinite(x[got.by.field])) ? got.by.field : usual;
  const solid = got.rows.filter(x => got.rank(x) !== '—'), rows = (solid.length ? solid : got.rows).slice(0, Number(o.count)), n = rows.length;
  if (!n) throw oops('这组筛选下没有记录，回页面放宽筛选再导出');
  rankedBy('tss-' + id, field);
  const picked = chosen('tss-' + id), heads = picked.filter(f => !f.sub), has = k => picked.some(f => f.key === k), main = heads.findIndex(f => f.key === field);
  const no = new Map(got.rows.map((x, i) => [x, i + 1])), name = x => (id === 'aircraft' ? splitCraft(craftName(x.name))[0] : id === 'missiles' ? src.weapon(x.name) : o.hide ? '选手 ' + no.get(x) : drawable(x.name) || '未命名');
  const d = { hide: o.hide, notes: [], seed: 41, site: SITE, what: '数据榜单', scopeLabel: 'TSS 空战赛事', linkText: '扫码看完整榜单', who: id === 'titles' ? '选手' : BOARDS[id], square: id === 'missiles', heads, main, asc: got.by.field === field && !!got.by.asc };
  d.name = BOARDS[id] + '榜　前 ' + n;
  d.meta = got.scope + (id === 'titles' ? ' · ' + got.events + ' 项赛事' : ' · ' + got.games + ' 局录像');
  d.podium = !d.asc && solid.length > 0;
  say('载入图片');
  const kind = id === 'missiles' ? 'weapon' : 'unit', pic = x => (['aircraft', 'missiles'].includes(id) ? x.name : x.parts ? [...x.parts].sort((a, b) => b.n - a.n)[0]?.name : ''), ids = rows.map(pic).filter(Boolean);
  d.art = await (kind === 'unit' ? gallery(ids, [], 'sm') : gallery([], ids, 'sm'));
  d.want = ids.length > 0;
  d.shown = [...new Set(ids)].filter(x => d.art[kind].get(x)).slice(0, 3).map(x => ({ kind, id: x, name: kind === 'unit' ? craftName(x) : src.weapon(x) }));
  const most = Math.max(0, ...rows.map(x => x[field]).filter(Number.isFinite));
  d.rows = rows.map((x, i) => lined({ rank: got.rank(x), place: got.ranged && got.rank(x) !== '—' ? String(i + 1) : got.rank(x), name: name(x), img: d.art[kind].get(pic(x)), thin: got.rank(x) === '—', size: x[field] === Infinity ? most || 1 : x[field] ?? 0,
    sub: (id === 'aircraft' ? [has('rank') && x.rank != null && '权重 ' + src.num(x.rank, 1), splitCraft(craftName(x.name))[1]] : o.hide ? [] : id === 'titles' ? [has('used') && '队名 ' + x.used.slice(0, 3).map(q => drawable(q) || '—').join('、')] : id === 'players' ? [has('team') && x.team] : []).filter(Boolean).join(' · '),
    figs: heads.map(f => figure(src, f.key, x[f.key])) }, heads, main));
  const { best } = got;
  d.foot = [id === 'titles' ? '按选手编号算，改名换队不影响。上过场的冠军队员各记 1 次，积分赛第一名也算。' + (got.unclear ? '有 ' + got.unclear + ' 项分不清谁上场，没有计入。' : '')
    : (got.ranged ? '名次按当前数据排，差距小的随时会互换。' : '') + (solid.length ? '不足 ' + src.THIN + ' 次的不排名。' : '每一项都不足 ' + src.THIN + ' 次，顺序只能参考。'),
  id !== 'titles' && best && best !== rows[0] ? '成绩最稳的是 ' + name(best) + '：' + cols[id][usual] + ' ' + figure(src, usual, best[usual]) + '，' + src.num(best.n, 0) + (id === 'missiles' ? ' 发。' : ' 次出击。') : ''].filter(Boolean);
  d.source = '数据取自 TSS 公开' + (id === 'titles' ? '赛果' : '录像') + '。';
  d.link = 'https://' + SITE + '/tss.html' + src.boardLink(id);
  if (n < Number(o.count)) d.notes.push('这组筛选下只有 ' + n + ' 个');
  return d;
}
async function collect(src, o, say, show) {
  const stamp = d => { d.source += '生成于 ' + src.dateTime(Date.now() / 1000) + '。'; if (d.art.offline && !d.art.unit.size && !d.art.weapon.size && (d.shown.length || d.want)) d.notes.push('载具图库没有连上，这张图不带飞机图片'); return d; };
  if (o.kind === 'team') return stamp(await collectTeam(src, o, say, show));
  if (o.kind === 'board') return stamp(await collectBoard(src, o, say));
  const t = src.events.find(x => String(x.tournament_id) === o.tid);
  if (!t) throw oops('先选一项赛事');
  const ev = await src.event(t);
  loaded.set(o.tid, ev);
  const d = {
    t, ev, hide: o.hide, notes: [], seed: { event: 17, series: 29, game: 31 }[o.kind], site: SITE, home: 'https://' + SITE + '/tss.html', linkText: { event: '扫码看这项赛事', series: '扫码看这场比赛', game: '扫码看这一局' }[o.kind],
    open: !t.champion, winnerOf: src.winnerOf, mapName: src.mapName, scopeLabel: 'TSS 空战赛事', art: null, ...names(ev, o.hide),
  };
  const double = ev.series.some(m => m.stage === 'Loser' || m.stage === 'LoserFinal');
  d.roundLabel = m => plainRound(src, m, double);
  await ({ event: collectEvent, series: collectSeries, game: collectGame })[o.kind](src, o, d, say, show);
  return stamp(d);
}

function options(o, src) {
  if (o.kind === 'team') {
    if (!squads) return pick('team', '队伍', '<option>正在载入</option>');
    const solo = t => t.format === '1v1' && o.hide;
    return pick('team', '队伍', ['4v4', '2v2', '1v1'].map(f => {
      const all = squads.teams.filter(t => t.format === f).sort((a, b) => b.games - a.games), few = all.slice(0, 80), own = all.find(t => t.id === o.team);
      if (own && !few.includes(own)) few.unshift(own);
      return '<optgroup label="' + f + (all.length > few.length ? '，出战最多的 ' + few.length : '') + '">' + few.map((t, i) => '<option value="' + t.id + '"' + (t.id === o.team ? ' selected' : '') + '>' + esc(solo(t) ? '选手 ' + (i + 1) : t.name) + '（' + t.games + ' 局）</option>').join('') + '</optgroup>';
    }).join(''));
  }
  if (o.kind === 'board') return seg('board', '榜单', Object.entries({ ...BOARDS, titles: '夺冠' }), o.board) + seg('count', '数量', COUNTS, o.count) + headerOf(header, src, o.board) + '<p class="sc-hint">按页面上现在的筛选导出</p>';
  const list = src.events.filter(t => !src.upcoming(t)).sort((a, b) => b.start - a.start), months = new Map();
  for (const t of list) { const k = src.date(t.start).slice(0, 7); months.set(k, [...(months.get(k) || []), t]); }
  let html = pick('tid', '赛事', [...months].map(([k, rows]) => '<optgroup label="' + esc(k) + '">' + rows.map(t => '<option value="' + t.tournament_id + '"' + (String(t.tournament_id) === o.tid ? ' selected' : '') + '>' + esc(src.date(t.start).slice(5) + ' ' + t.name + '（' + t.format + '）' + (t.champion ? '' : ' 未结束')) + '</option>').join('') + '</optgroup>').join(''));
  if (o.kind === 'series' || o.kind === 'game') {
    const ev = loaded.get(o.tid), hidden = o.hide && ev?.format === '1v1' ? names(ev, true) : null;
    if (!ev) return html + pick('series', '比赛', '<option>正在载入</option>');
    const double = ev.series.some(m => m.stage === 'Loser' || m.stage === 'LoserFinal'), rounds = new Map();
    for (const m of ev.series.filter(x => ready(x) && (o.kind === 'series' || x.games.some(g => g.board.length)))) { const k = plainRound(src, m, double); rounds.set(k, [...(rounds.get(k) || []), m]); }
    const show = n => (hidden ? hidden.team(n) : n);
    html += pick('series', '比赛', [...rounds].reverse().map(([k, rows]) => '<optgroup label="' + esc(k) + '">' + rows.map(m => '<option value="' + esc(m.series_id) + '"' + (m.series_id === o.series ? ' selected' : '') + '>' + esc(show(m.team_a) + ' ' + m.score_a + ' : ' + m.score_b + ' ' + show(m.team_b) + (m.games.some(g => src.wtcbOf(g)) ? '' : '（没有录像）')) + '</option>').join('') + '</optgroup>').join(''));
    const games = o.kind === 'game' ? ev.series.find(m => m.series_id === o.series)?.games.filter(g => g.board.length) || [] : [];
    if (games.length > 1) html += seg('game', '哪一局', games.map(g => [g.session_id_hex, '第 ' + g.game_index + ' 局']), o.game);
    const m = ev.series.find(x => x.series_id === o.series);
    if (m) html += traceOption(m, names(ev, o.hide), o.trace, games.find(g => g.session_id_hex === o.game));
  }
  return html;
}

const book = {
  kinds: KINDS, first: '读取赛事', cast: String, options, collect, parts: kind => ({ ...PARTS, team: TEAM_PARTS })[kind],
  view: (o, d) => ({ event, series, game, team, board: rank })[o.kind](d),
  title: (o, d) => KINDS[o.kind] + '长图：' + (d.name || d.t.name) + (d.m ? '，' + d.team(d.m.team_a) + ' 对 ' + d.team(d.m.team_b) : ''),
  picked: (o, key, src) => { if (key === 'board') headerOf(swap, src, o.board); if (key === 'tid') o.series = ''; if (key === 'tid' || key === 'series') { o.game = ''; o.trace = 'all'; } return ['tid', 'series'].includes(key) && o.kind !== 'event'; },
  start: (src, { kind, id }) => ({ kind, trace: 'all', tid: String(id?.tid || src.events.filter(t => t.champion).sort((a, b) => b.start - a.start)[0]?.tournament_id || ''), series: id?.series || '', game: id?.game || '', team: src.now.team || '', board: Object.hasOwn(BOARDS, src.now.board) ? src.now.board : 'aircraft', count: '10' }),
  fileName: (o, d) => ['KOBE', 'TSS', d.name || d.t.name, ...(d.m ? [d.team(d.m.team_a) + '-vs-' + d.team(d.m.team_b), o.kind === 'game' && '第' + d.m.games[0].game_index + '局'].filter(Boolean) : o.kind === 'board' ? [] : [o.kind === 'event' ? '赛程结果' : KINDS[o.kind]]), new Date(d.t ? d.t.start * 1000 : Date.now()).toISOString().slice(0, 10).replaceAll('-', '')]
    .join('_').replace(/[\\/:*?"<>|\s\u0000-\u001f]+/g, '-').slice(0, 120) + '.png',
};

export const openTss = (source, at) => openShare({ ...source, book }, at);