// 导出长图 on the squadron page: the boards, one clan, one pilot, one battle. The dialog is share-card.js, the boards are
// drawn by share-rank.js with the same choice of 10 to 100 places and of columns; the figures come from squadron-data.js.
import { openShare, esc, gallery, pick, seg, SITE } from './share-card.js?v=ia-7';
import { W, PAD, INNER, WIDE, drawable, nameFace } from './share-sheet.js?v=ia-2';
import { footer, picture, plate, section, topline } from './share-views.js?v=ia-2';
import { chosen, COUNTS, header, HEADS, lined, rank, rankedBy } from './share-rank.js?v=ia-10';

const RIGHT = W - PAD, KINDS = { board: '榜单', team: '联队', pilot: '选手', game: '单局' };
const BOARDS = { teams: '联队', pilots: '选手', units: '载具', records: '纪录' };
const oops = text => Object.assign(Error(text), { quiet: true });
// What this page calls things; ground-tss passes its own as src.words.
const WORDS = { what: '联队战', page: 'squadron.html', team: '联队', key: 'clan' };
const words = src => ({ ...WORDS, ...src.words });
const said = name => drawable(name) || '未命名';
export const PARTS = { team: [['maps', '各地图', 1], ['lineups', '常用阵容', 1], ['last', '最近几局', 1]], pilot: [['crafts', '常用载具', 1], ['last', '最近几局', 1]] };

// ── Boards ──────────────────────────────────────────────────────────────────────────────────────
const col = (key, head, more = {}) => ({ key, head, page: head.replace('|', ''), ...more });
const COMMON = [col('games', '局数'), col('wr', HEADS.wr), col('kpg', '每局击毁')];
export const COLS = {
  teams: [...COMMON, col('dpg', '每局损失'), col('sos', '对手强弱', { text: true }), col('recent', '最近十局', { text: true }), col('kd', '击毁|比损失'), col('wins', '赢了'), col('apg', '每局助攻'), col('cpg', '每局占点')],
  pilots: [...COMMON, col('dpg', '每局阵亡'), col('kd', '击毁|比阵亡'), col('kills', '总击毁'), col('deaths', '总阵亡'), col('apg', '每局助攻'), col('cpg', '每局占点'), col('clan', '联队', { sub: true })],
  units: [col('pick', '出场率'), ...COMMON.slice(1), col('games', '人次'), col('dpg', '每局阵亡'), col('kd', '击毁|比阵亡'), col('kills', '总击毁'), col('apg', '每局助攻'), col('cpg', '每局占点')],
  records: [col('value', '成绩'), col('result', '胜负', { text: true }), col('map', '地图', { text: true, max: 190 }), col('kills', '击毁'), col('deaths', '阵亡'), col('score', '得分'), col('when', '开局'), col('clan', '联队', { sub: true })],
};
const USUAL = { teams: ['games', 'wr', 'kpg', 'dpg'], pilots: ['games', 'wr', 'kpg', 'kd', 'clan'], units: ['pick', 'wr', 'kpg', 'games'], records: ['value', 'result', 'map', 'when', 'clan'] };
const NAMES = { teams: '联队榜', pilots: '选手榜', units: '榜', records: '单局' };
export const sortOf = (src, id) => { const by = id === src.st.view ? src.order(id) : { key: id === 'units' ? 'pick' : 'games', asc: false }; return COLS[id].some(f => f.key === by.key) ? by : { key: COLS[id][0].key, asc: false }; };
function figure(src, key, r) {
  const { D } = src, v = D.value(r, key);
  if (key === 'sos') return D.foes(v, src.middle()) || '—';
  if (key === 'recent') return D.streak(r.recent);
  if (key === 'wr' || key === 'pick') return D.pct(v);
  return ['kpg', 'dpg', 'apg', 'cpg', 'kd'].includes(key) ? D.two(v) : D.int(v);
}
const period = src => src.when(src.data.index.start, { dateOnly: true }) + ' 至 ' + src.when(src.data.index.end, { dateOnly: true });
/** "本赛季 权重 5.7 " in front of a title; empty while the data is not split. */
const lead0 = src => (src.label ? src.label + ' ' : '');

export async function board(src, o, d, say) {
  const { D } = src, w = words(src), id = o.board, by = id === 'records' ? { key: 'value', asc: false } : sortOf(src, id), where = [];
  say('读取榜单');
  let rows, thin = 0;
  if (id === 'records') {
    const all = await src.data.records(), list = all.filter(r => r.metric === o.metric), games = new Map((await src.data.games(list)).map(g => [g.sid, g]));
    rows = list.map(r => { const g = games.get(r.sid), p = g?.board.find(x => x.player_key === r.player_key) || {}; return { ...r, kills: p.kills, deaths: p.deaths, score: p.score, pic: p.vehicles?.[0], result: g ? D.WORD[D.outcome(g, p.team)] : '—', map: g ? D.mapName(g.map) : '—', when: g ? src.when(g.start) : '—' }; });
    where.push('一样多时，最近打出来的在前。');
  } else {
    let list = await src.rows(id, o);
    if (by.key === 'titles') list = list.map(r => ({ ...r, small: false })); // every cup counts
    const all = D.ordered(list, by.key, by.asc);
    rows = all.solid ? all.rows.slice(0, all.solid) : all.rows; thin = all.solid ? 0 : all.thin;
    if (id === 'teams' && o.map) where.push('只算' + D.mapName(o.map) + '。');
    if (id === 'units' && w.key !== 'clan') where.push(o.br ? '只算权重 ' + Number(o.br).toFixed(1) + '。' : '各个权重合在一起算。');
    if (all.solid && by.key !== 'titles') where.push('只排满 ' + src.data.index.minGames + ' 局的。');
  }
  rows = rows.slice(0, Number(o.count));
  if (!rows.length) throw oops('这个范围里没有记录，换个条件再试');
  rankedBy('sqb-' + id, by.key);
  const picked = chosen('sqb-' + id), heads = picked.filter(f => !f.sub), has = k => picked.some(f => f.key === k), main = heads.findIndex(f => f.key === by.key), metric = D.METRICS.find(m => m[0] === o.metric);
  const pic = r => (id === 'units' ? r.id : r.pic), ids = rows.map(pic).filter(Boolean), number = v => (Number.isFinite(v) ? v : 0);
  say('载入图片');
  await src.load('names');
  d.art = await gallery(ids, [], 'sm');
  d.shown = [...new Set(ids)].filter(x => d.art.unit.get(x)).slice(0, 3).map(x => ({ kind: 'unit', id: x, name: D.unit(x).name }));
  Object.assign(d, {
    what: w.what, who: id === 'records' ? '选手' : id === 'teams' ? w.team : BOARDS[id], square: false, heads, main, asc: by.asc, podium: !by.asc && !thin,
    name: lead0(src) + (id === 'units' ? D.TYPES[o.type] : id === 'records' ? NAMES.records + metric[1] : '') + (id === 'records' ? '最多' : id === 'teams' ? w.team + '榜' : NAMES[id]) + '　前 ' + rows.length,
    meta: period(src) + '，' + D.int(src.data.index.games) + ' 局' + w.what + '。' + where.join('') + (id === 'records' ? '' : '按' + COLS[id].find(f => f.key === by.key).page + (by.asc ? '从低到高排。' : '从高到低排。')),
    foot: [thin ? '每一个都不到 ' + src.data.index.minGames + ' 局，顺序只能参考。' : ''].filter(Boolean),
    rows: rows.map((r, i) => lined({
      rank: String(i + 1), place: String(i + 1), img: d.art.unit.get(pic(r)), thin: !!thin, size: by.key === 'recent' || by.key === 'sos' ? null : number(D.value(r, by.key)),
      name: id === 'units' ? said(D.unit(r.id).name) : id === 'teams' ? said(r.clan) : o.hide ? '选手 ' + (i + 1) : said(r.nick), sub: id === 'units' ? D.unit(r.id).nation : has('clan') && !o.hide && r.clan ? drawable(r.clan) : '',
      figs: heads.map(f => (id === 'records' && ['result', 'map', 'when'].includes(f.key) ? r[f.key] : figure(src, f.key, r))),
    }, heads, main)),
  });
  d.link = d.at(id === 'records' ? { view: 'records' } : { view: id, sort: by.key, dir: by.asc ? 'asc' : '', ...(id === 'teams' ? { map: o.map } : id === 'units' ? { type: o.type } : {}) });
  d.linkText = '扫码看完整榜单';
  if (rows.length < Number(o.count)) d.notes.push(id === 'records' ? '每项纪录只留前 10' : '这个范围里只有 ' + rows.length + ' 个');
}

// ── One clan, one pilot ─────────────────────────────────────────────────────────────────────────
export function title(s, y, name, line) {
  s.text(name, PAD - 2, y + 66, { size: 68, min: 34, weight: 700, face: nameFace(name), max: INNER });
  s.text(line, PAD, y + 112, { size: 24, min: 19, color: s.t.body, max: INNER });
  return y + 146;
}
/** A sentence on the left, the accent block with the record on the right. */
export function lead(s, d, y, { say, label, value, lines, img }) {
  const h = 300, x = 420, tx = x + 110, { on } = s.t;
  plate(s, x, y, h, d.seed);
  s.text(label, tx - 40, y + 54, { size: 26, weight: 600, color: on });
  s.text(value, tx - 26, y + 130, { size: 76, min: 36, weight: 700, face: nameFace(value), color: on, max: RIGHT - tx + 30 });
  if (img) { const [w, ih] = s.fit(img, 330, 165, 1.7); s.image(img, W - 20 - w, y + 134 + (165 - ih) / 2, w, ih); }
  lines.filter(Boolean).forEach((t, i) => s.text(t, tx + 26 + i * 12, y + 180 + i * 36, { size: 24, min: 19, weight: 500, color: on, max: img ? W - 372 - tx : RIGHT - tx - 40 }));
  const o = { size: 40, lh: 1.36, weight: 700, lines: 5, balance: true }, dry = Object.create(s, { op: { value() {} }, words: { value: [] } }), last = dry.para(say, 0, 0, 370, o);
  s.para(say, PAD, y + (h - last) / 2 + 14, 370, { ...o, color: s.t.text });
  return y + h;
}
export function cells(s, y, list) {
  const cw = INNER / list.length;
  s.rect(PAD, y, INNER, 130, s.t.surface);
  list.forEach(([label, v], i) => {
    if (i) s.hair(PAD + cw * i, y + 22, PAD + cw * i, y + 108, s.t.edge, 2);
    s.text(label, PAD + cw * i + 22, y + 40, { size: 22, color: s.t.body });
    s.text(v, PAD + cw * i + 21, y + 98, { size: 46, min: 28, weight: 700, face: WIDE, max: cw - 36 });
  });
  return y + 130;
}
/** Pictures in two columns with one line of text and a bar each. rows: [{ img, name, note, part }] */
function grid(s, y, rows) {
  const cw = (INNER - 40) / 2;
  rows.forEach((r, i) => {
    const x = PAD + (i % 2) * (cw + 40), at = y + Math.floor(i / 2) * 104;
    picture(s, r.img, x, at, 172, 86);
    s.text(r.name, x + 188, at + 32, { size: 25, min: 17, weight: 700, max: cw - 188 });
    s.rect(x + 188, at + 46, Math.max(3, (cw - 188) * r.part), 9, s.t.plate);
    s.text(r.note, x + 188, at + 82, { size: 20, color: s.t.body, max: cw - 188 });
  });
  return y + Math.ceil(rows.length / 2) * 104;
}
export function battles(s, y, list) {
  for (const g of list) {
    s.rect(PAD, y + 6, 36, 36, { 胜: s.t.pos, 负: s.t.neg }[g.res] || s.t.muted);
    s.text(g.res, PAD + 18, y + 33, { size: 22, weight: 700, color: s.t.bg, align: 'center' });
    s.text('对 ' + g.foe, PAD + 54, y + 34, { size: 25, min: 18, weight: 600, max: 330 });
    s.text(g.map, 460, y + 33, { size: 22, min: 17, color: s.t.body, max: 210 });
    if (g.note) s.text(g.note, 690, y + 33, { size: 22, min: 17, color: s.t.body, max: 190 });
    s.text(g.day, RIGHT, y + 33, { size: 22, color: s.t.muted, align: 'right' });
    y += 54;
  }
  return y;
}
export const profile = d => s => {
  topline(s, d, d.kindName);
  let y = title(s, 116, d.name, d.meta) + 16;
  y = cells(s, lead(s, d, y, d.lead) + 32, d.cells);
  if (d.roster && d.on('roster')) y = s.para(d.roster, PAD, section(s, y + 44, '队员') + 26, INNER, { size: 24, lh: 1.6, color: s.t.text }) + 8;
  if (d.cups?.length && d.on('cups')) {
    y = section(s, y + 44, '夺冠的赛事');
    for (const c of d.cups) { s.text(c.name, PAD, y + 34, { size: 25, min: 17, weight: 600, max: 760 }); s.text(c.day, RIGHT, y + 34, { size: 22, color: s.t.muted, align: 'right' }); y += 52; }
  }
  if (d.crafts?.length && d.on('crafts')) y = grid(s, section(s, y + 44, '常用载具', '条越长，开得越多'), d.crafts);
  if (d.maps?.length && d.on('maps')) {
    y = section(s, y + 44, '打得最多的地图', '绿色是赢的');
    const most = d.maps[0].games;
    for (const m of d.maps) {
      const w = 420 * m.games / most;
      s.text(m.name, PAD, y + 30, { size: 25, weight: 500, max: 300, min: 19 });
      s.rect(380, y + 12, w, 20, s.t.edge);
      s.rect(380, y + 12, w * m.wins / m.games, 20, s.t.pos);
      s.text(m.games + ' 局赢 ' + m.wins, RIGHT, y + 30, { size: 23, color: s.t.body, align: 'right' });
      y += 52;
    }
  }
  if (d.lineups?.length && d.on('lineups')) for (const l of d.lineups) y = grid(s, section(s, y + 36, l === d.lineups[0] ? '最常用的阵容' : '另一套阵容', l.games + ' 局赢 ' + l.wins), l.rows);
  if (d.last.length && d.on('last')) y = battles(s, section(s, y + 32, '最近 ' + d.last.length + ' 局'), d.last);
  return footer(s, d, y - 10);
};

export async function team(src, o, d, say, show) {
  const { D } = src, w = words(src);
  say('读取' + w.team);
  await Promise.all([src.load('teams'), src.load('names')]);
  const t = src.have.teams.find(x => x[w.key] === o.clan) || src.have.teams[0];
  if (!t) throw oops('还没有' + w.team);
  show({ clan: t[w.key] });
  const last = await src.data.games(t.matches.slice(0, 8)), used = t.lineups[0] ? D.grouped(t.lineups[0].vehicles, id => D.unit(id).name) : [], some = t.lineups.slice(0, 2), good = t.maps.filter(m => m.games >= 5).reduce((a, b) => (!a || D.sure(b.wins, b.games) > D.sure(a.wins, a.games) ? b : a), null);
  await pictures(src, d, some.flatMap(l => l.vehicles));
  const foes = D.foes(t.sos, src.middle());
  Object.assign(d, {
    kindName: w.team + '战绩', name: said(t.clan), meta: lead0(src) + (src.label ? '· ' : '') + period(src) + ' · ' + w.what + ' ' + D.int(t.games) + ' 局',
    lead: { label: '战绩', value: D.int(t.wins) + ' 胜', lines: [D.int(t.games - t.wins) + ' 局没赢', foes && foes !== '一般' ? '对手' + foes : ''], img: d.art.unit.get(used[0]?.[0]), say: t.small ? '局数还少，胜率先当参考' : good && good.wr > t.wr ? D.mapName(good.map) + '打得最好，' + good.games + ' 局赢 ' + good.wins + ' 局' : '10 局里大约赢 ' + Math.round(10 * t.wr) + ' 局' },
    cells: [t.titles == null ? ['局数', D.int(t.games)] : ['夺冠', t.titles + ' 次'], ['胜率', D.pct(t.wr)], ['每局击毁', D.two(D.value(t, 'kpg'))], ['每局损失', D.two(D.value(t, 'dpg'))]],
    maps: t.maps.slice(0, 8).map(m => ({ name: D.mapName(m.map), games: m.games, wins: m.wins })),
    lineups: some.map(l => { const list = D.grouped(l.vehicles, id => D.unit(id).name); return { games: l.games, wins: l.wins, rows: list.map(([id, n]) => ({ img: d.art.unit.get(id), name: said(D.unit(id).name), note: n + ' 人开', part: n / list[0][1] })) }; }),
    last: last.map(g => { const side = (w.key === 'id' ? g.teamIds.indexOf(t.id) : g.teams.indexOf(t.clan)) + 1; return { res: D.WORD[D.outcome(g, side)], foe: said(g.teams[2 - side]), map: D.mapName(g.map), day: src.when(g.start) }; }),
    link: d.at({ view: 'teams', [w.key === 'id' ? 'team' : 'clan']: t[w.key] }), linkText: '扫码看这个' + w.team,
  });
}
export async function pilot(src, o, d, say, show) {
  const { D } = src, w = words(src);
  say('读取选手');
  await Promise.all([src.load('pilots'), src.load('names')]);
  const p = await src.data.pilot(o.key || src.have.pilots[0]?.player_key);
  if (!p) throw oops('没有找到这名选手');
  show({ key: p.player_key });
  const last = await src.data.games(p.matches.slice(0, 10)), top = p.vehicles.slice(0, 6);
  await pictures(src, d, top.map(v => v.id));
  Object.assign(d, {
    kindName: '选手战绩', name: o.hide ? '匿名选手' : said(p.nick), meta: [src.label, !o.hide && p.clan ? drawable(p.clan) : '', period(src), w.what + ' ' + D.int(p.games) + ' 局'].filter(Boolean).join(' · '),
    lead: { label: '战绩', value: D.int(p.wins) + ' 胜', lines: [D.int(p.games - p.wins) + ' 局没赢', top[0] ? '最常开 ' + said(D.unit(top[0].id).name) : ''], img: d.art.unit.get(top[0]?.id), say: p.small ? '局数还少，先当参考' : '每 10 局大约击毁 ' + Math.round(10 * D.value(p, 'kpg')) + ' 个，赢 ' + Math.round(10 * p.wr) + ' 局' },
    cells: [p.titles == null ? ['局数', D.int(p.games)] : ['夺冠', p.titles + ' 次'], ['胜率', D.pct(p.wr)], ['每局击毁', D.two(D.value(p, 'kpg'))], ['每局阵亡', D.two(D.value(p, 'dpg'))]],
    crafts: top.map(v => ({ img: d.art.unit.get(v.id), name: said(D.unit(v.id).name), note: v.games + ' 局', part: v.games / top[0].games })),
    last: last.map(g => { const me = g.board.find(x => x.player_key === p.player_key); return { res: D.WORD[D.outcome(g, me.team)], foe: said(g.teams[2 - me.team]), map: D.mapName(g.map), note: '击毁 ' + me.kills + '，阵亡 ' + me.deaths, day: src.when(g.start) }; }),
    link: d.at({ view: 'pilots', key: p.player_key }), linkText: '扫码看这名选手',
  });
}

// ── One battle ──────────────────────────────────────────────────────────────────────────────────
const FACTS = [['score', '得分'], ['kills', '击毁'], ['ground_kills', '地面'], ['air_kills', '空中'], ['assists', '助攻'], ['captures', '占点'], ['deaths', '阵亡']];
export const battle = d => s => {
  const { g, sides } = d, ink = [s.t.ally, s.t.enemy];
  topline(s, d, d.what + '单局');
  let y = title(s, 116, d.name, d.meta) + 8;
  s.rect(PAD, y, INNER, 178, s.t.surface); // both clans, the winner in full strength, the tickets between them
  sides.forEach((t, i) => {
    const x = i ? RIGHT - 28 : PAD + 28, align = i ? 'right' : 'left', half = INNER / 2 - 150;
    s.rect(i ? RIGHT - 6 : PAD, y, 6, 178, ink[i]);
    s.text(t.result === '—' ? '胜负没有记录' : t.result, x, y + 46, { size: 26, weight: 700, color: t.won ? s.t.pos : s.t.muted, align });
    s.text(said(t.clan), x, y + 100, { size: 44, min: 20, weight: 700, face: nameFace(said(t.clan)), color: t.won || !g.winner ? s.t.text : s.t.body, align, max: half });
    s.text('击毁 ' + t.total.kills + '，损失 ' + t.total.deaths, x, y + 144, { size: 23, color: s.t.body, align, max: half });
  });
  if (g.tickets) { s.text('剩下的票数', W / 2, y + 56, { size: 20, color: s.t.muted, align: 'center' }); s.text(g.tickets.map(src => d.int(src)).join(' : '), W / 2, y + 104, { size: 38, min: 24, weight: 700, face: WIDE, align: 'center', max: 270 }); }
  y += 178;
  if (d.best?.length) {
    y = section(s, y + 40, '本局高光');
    for (const b of d.best) { s.text(b.what, PAD, y + 34, { size: 23, color: s.t.body }); s.text(b.who, PAD + 200, y + 34, { size: 27, min: 17, weight: 700, max: 560 }); s.text(b.n, RIGHT, y + 34, { size: 27, weight: 700, color: s.t.text, align: 'right' }); y += 50; }
  }
  const cols = FACTS.filter(([k]) => ['score', 'kills', 'deaths'].includes(k) || g.board.some(p => p[k])), cw = Math.min(88, 520 / cols.length), at = j => RIGHT - 14 - cw * (cols.length - 1 - j);
  sides.forEach((t, i) => {
    y = section(s, y + 40, said(t.clan), t.drove < t.seats.length ? t.drove + ' 人出战' : '');
    cols.forEach(([, label], j) => s.text(label, at(j), y + 16, { size: 20, color: s.t.muted, align: 'right' }));
    y += 30;
    for (const p of t.seats.filter(x => x.vehicles.length)) {
      s.rect(PAD, y, INNER, 72, s.t.surface); s.rect(PAD, y, 5, 72, ink[i]);
      picture(s, d.art.unit.get(p.vehicles[0]), PAD + 14, y + 4, 128, 64);
      s.text(d.pilot(p), PAD + 154, y + 32, { size: 25, min: 17, weight: 700, max: at(0) - cw - PAD - 160 });
      s.text(p.vehicles.map(d.craft).join('、'), PAD + 154, y + 59, { size: 20, min: 15, color: s.t.body, max: at(0) - cw - PAD - 160 });
      cols.forEach(([k], j) => s.text(d.int(p[k]), at(j), y + 46, { size: 26, min: 18, weight: 700, face: WIDE, align: 'right', color: p[k] ? s.t.text : s.t.muted, max: cw - 6 }));
      y += 78;
    }
  });
  return footer(s, d, y - 6);
};
export async function game(src, o, d, say, show) {
  const { D } = src;
  say('读取计分板');
  const list = src.data.index.latest, first = src.game?.sid === o.sid ? src.game : list.find(g => g.sid === o.sid) || src.game || list[0];
  if (!first) throw oops('还没有对局');
  const g = first.board ? first : await src.data.game(first.sid, { file: first.file, at: first.start });
  if (!g) throw oops('没有找到这一局，数据可能已经更新');
  show({ sid: g.sid });
  await src.load('names');
  await pictures(src, d, g.board.flatMap(p => p.vehicles.slice(0, 1)));
  const no = new Map(g.board.map((p, i) => [p.player_key, i + 1]));
  Object.assign(d, { g, sides: D.sides(g), int: D.int, what: words(src).what, name: D.mapName(g.map), meta: [src.when(g.start, { withYear: true }), g.duration && '打了 ' + D.clock(g.duration), g.br && '权重 ' + g.br.toFixed(1)].filter(Boolean).join(' · '),
    pilot: p => (o.hide ? '选手 ' + no.get(p.player_key) : said(p.nick)), craft: id => said(D.unit(id).name), link: d.at({ view: 'home', sid: g.sid, at: g.start }), linkText: '扫码看这一局' });
}

export async function pictures(src, d, ids) {
  const units = [...new Set(ids.filter(Boolean))];
  d.art = await gallery(units, [], units.length === 1 ? 'hd' : 'sm');
  d.shown = units.filter(id => d.art.unit.get(id)).slice(0, 6).map(id => ({ kind: 'unit', id, name: src.D.unit(id).name }));
  if (d.art.offline && units.length && !d.art.unit.size) d.notes.push('载具图库没有连上，这张图不带图片');
}

// ── Dialog ──────────────────────────────────────────────────────────────────────────────────────
const opts = (list, now) => list.map(([v, t]) => '<option value="' + esc(v) + '"' + (String(v) === String(now) ? ' selected' : '') + '>' + esc(t) + '</option>').join('');
/** The most active ones, and the chosen one wherever it stands. */
const few = (all, own, key) => { const list = all.slice(0, 80), me = all.find(x => x[key] === own); return me && !list.includes(me) ? [me, ...list] : list; };
export function options(o, src) {
  const { D, data, have } = src;
  const w = words(src);
  if (o.kind === 'team') return pick('clan', w.team, have.teams ? opts(few(have.teams, o.clan, w.key).map(t => [t[w.key], t.clan + '（' + t.games + ' 局）']), o.clan) : '<option>正在载入</option>');
  if (o.kind === 'pilot') return pick('key', '选手', have.pilots ? opts(few(have.pilots, o.key, 'player_key').map((p, i) => [p.player_key, (o.hide ? '选手 ' + (i + 1) : p.nick) + '（' + p.games + ' 局）']), o.key) : '<option>正在载入</option>');
  if (o.kind === 'game') { const list = [src.game, ...data.index.latest].filter((g, i, a) => g && a.findIndex(x => x?.sid === g.sid) === i); return pick('sid', '对局', opts(list.map(g => [g.sid, src.when(g.start) + ' ' + g.teams.join(' 对 ')]), o.sid)); }
  const id = o.board, rooms = have.units ? [...new Set(have.units.filter(u => u.type === o.type && w.key !== 'clan' && u.br != null).map(u => u.br))].sort((a, b) => b - a) : [];
  return seg('board', '榜单', Object.entries({ ...BOARDS, teams: w.team }), id) + (id === 'records' ? pick('metric', '哪一项', opts(D.METRICS.map(([k, n]) => [k, n]), o.metric)) : seg('count', '数量', COUNTS, o.count)) +
    (id === 'teams' && w.key === 'clan' ? pick('map', '地图', opts([['', '全部地图'], ...data.index.maps.map(m => [m.map, D.mapName(m.map, m.name)])], o.map)) : '') +
    (id === 'units' ? seg('type', '类型', Object.entries(D.TYPES).filter(([t]) => t !== 'unknown' && (!have.units || have.units.some(u => u.type === t))), o.type) + (rooms.length > 1 ? pick('br', '权重', opts([['', '全部权重'], ...rooms.map(b => [b, b.toFixed(1)])], o.br)) : '') : '') +
    header('sqb-' + id, COLS[id], USUAL[id], id === 'records' ? 'value' : sortOf(src, id).key);
}
async function collect(src, o, say, show) {
  const w = words(src), at = more => { const url = 'https://' + SITE + '/' + w.page, full = url + src.D.writeUrl({ ...src.D.readUrl(''), kind: src.st.kind, ...(src.st.season === undefined ? {} : { season: src.st.season, br: src.st.br }), ...more }); return full.length > 200 ? url : full; };
  const d = { hide: o.hide, label: src.label, notes: [], shown: [], site: SITE, seed: { board: 71, team: 73, pilot: 79, game: 83 }[o.kind], scopeLabel: '数据截至 ' + src.when(src.data.index.end) + ' ' + src.names, source: '数据来自公开录像，共 ' + src.D.int(src.data.index.games) + ' 局' + w.what + '。', at };
  await ({ board, team, pilot, game })[o.kind](src, o, d, say, show);
  return d;
}
const book = {
  kinds: KINDS, first: '读取数据', cast: String, options, collect, parts: kind => PARTS[kind],
  nameless: o => o.kind === 'team' || (o.kind === 'board' && ['teams', 'units'].includes(o.board)),
  view: (o, d) => ({ board: rank, team: profile, pilot: profile, game: battle })[o.kind](d),
  picked: (o, key) => ['board', 'type'].includes(key),
  title: (o, d) => KINDS[o.kind] + '长图：' + d.name,
  start: (src, { kind }) => ({ kind, board: src.st.view === 'records' ? 'records' : src.board, count: '10', metric: 'kills', type: src.st.type, br: '', map: src.st.view === 'teams' ? src.st.map : '', clan: src.clan || src.data.index.top[0]?.clan || '', key: src.key || '', sid: src.game?.sid || src.data.index.latest[0]?.sid || '' }),
  fileName: (o, d) => ['KOBE', '联队战', ...(o.kind === 'team' || o.kind === 'pilot' ? [d.label].filter(Boolean) : []), d.name, new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Shanghai' }).format(o.kind === 'game' ? d.g.start * 1000 : Date.now()).replaceAll('-', '')].join('_').replace(/[\\/:*?"<>|\s\u0000-\u001f]+/g, '-').slice(0, 120) + '.png',
};
export const openSquadron = (source, at) => openShare({ ...source, book }, at);
