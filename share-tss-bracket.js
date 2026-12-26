// Elimination rounds and points tables as drawings that stay legible at any size: the last rounds as one tree,
// the earlier ones as plain lists round by round, every match with both names and its score.
import { W, PAD, INNER, WIDE, rgb } from './share-sheet.js?v=ia-2';
import { section } from './share-views.js?v=ia-2';

const BOX = 64, SLOT = 80, RIGHT = W - PAD;
const lower = s => ['Loser', 'LoserFinal', 'Semifinal'].includes(s.stage), finals = s => s.stage === 'Final' || s.stage === 'GrandFinal';
const tabled = s => s.stage === 'Swiss' || s.stage === 'Group';
/** A match nobody could play: a free pass, or a slot that stayed empty in a finished event. */
const hollow = (s, open) => !s.games.length && (!s.team_a || !s.team_b) && !(open && !s.series_winner);
const played = s => !!s.series_winner || s.games.some(g => g.winner === 'draw');

/** One match. In a list (list: true) the winner stands on top; in a tree the place says who comes from where. */
export function box(s, d, m, x, y, w, { list = false } = {}) {
  const star = n => n && n === d.t.champion, void_ = !m.team_a && !m.team_b, open = list && !m.series_winner;
  if (void_) s.op(c => { c.strokeStyle = rgb(s.t.edge); c.lineWidth = 1.5; c.setLineDash([5, 5]); c.strokeRect(x + 1, y + 1, w - 2, BOX - 2); c.setLineDash([]); });
  else s.rect(x, y, w, BOX, s.t.raised);
  (list && m.series_winner && m.series_winner === m.team_b ? ['b', 'a'] : ['a', 'b']).forEach((k, i) => {
    const name = m['team_' + k], won = !!name && name === m.series_winner, top = y + i * BOX / 2, over = played(m);
    const color = won ? s.t.text : over && m.series_winner ? s.t.muted : name ? s.t.body : s.t.muted;
    if (star(name)) s.rect(x, top, 5, BOX / 2, s.t.accent);
    s.text(name ? d.team(name) : m.series_winner ? '轮空' : '待定', x + 14, top + 23, { size: 20, min: 15, weight: won ? 700 : 400, color, max: w - 14 - (open ? 78 : over ? 38 : 12) });
    if (over && name && !open) s.text(String(m['score_' + k]), x + w - 11, top + 23, { size: 20, weight: 700, face: WIDE, color: won ? s.t.text : s.t.muted, align: 'right' });
  });
  if (!void_) s.hair(x + 5, y + BOX / 2, x + w - (open ? 74 : 0), y + BOX / 2, s.t.bg, 1.5);
  if (open && !void_) s.text(played(m) ? '平局' : '没结果', x + w - 11, y + BOX / 2 + 7, { size: 19, color: s.t.muted, align: 'right' });
}

/** Rounds as plain lists, four matches to a row: who won stands on top, who had no opponent is named below. */
function lists(s, d, y, rounds, passes) {
  const gap = 16, bw = (INNER - 3 * gap) / 4;
  for (const r of rounds) {
    const w = s.text(r.label, PAD, y + 26, { size: 26, weight: 700 }), free = passes(r.list[0]);
    s.text(r.list.length + ' ' + (d.unit || '场'), PAD + w + 14, y + 25, { size: 21, color: s.t.muted });
    y += 44;
    r.list.forEach((m, i) => box(s, d, m, PAD + (i % 4) * (bw + gap), y + Math.floor(i / 4) * (BOX + 14), bw, { list: true }));
    y += Math.ceil(r.list.length / 4) * (BOX + 14);
    if (free.length) y = s.para('没有对手，直接进下一轮：' + free.map(d.team).join('、'), PAD, y + 22, INNER, { size: 21, lh: 1.55, color: s.t.body }) + 16;
    y += 24;
  }
  return y;
}

function trees(s, d, y, rounds, feeds) {
  const cols = rounds.length, gap = cols > 4 ? 26 : 34, bw = Math.min(300, (INNER - gap * (cols - 1)) / cols), step = bw + gap;
  const col = new Map(rounds.flatMap((r, c) => r.list.map(m => [m, c])));
  // A free pass is not drawn: the line goes on to the match before it
  const through = x => (col.has(x) || !hollow(x, d.open) ? [x] : feeds(x).flatMap(through));
  const kids = m => feeds(m).flatMap(through).filter(x => col.has(x) && col.get(x) < col.get(m));
  const roots = rounds.flatMap(r => r.list).filter(m => ![...col.keys()].some(p => kids(p).includes(m)));
  const height = m => Math.max(SLOT, kids(m).reduce((n, x) => n + height(x), 0));
  // Bracket order, whatever round a tree ends in: neighbours here meet in the next round
  const place = m => (m.pair - 0.5) * 2 ** (m.stage === 'Loser' ? Math.ceil(m.round / 2) : m.round);
  roots.sort((a, b) => place(a) - place(b));
  rounds.forEach((r, c) => s.text(r.label, PAD + c * step, y + 20, { size: 20, weight: 600, color: s.t.body, max: bw }));
  y += 38;
  const put = (m, x0, top) => {
    const h = height(m), c = col.get(m), x = x0 + c * step;
    let at = top;
    const mids = kids(m).map(k => { const mid = put(k, x0, at); at += height(k); return [k, mid]; });
    const mid = mids.length ? mids.reduce((n, q) => n + q[1], 0) / mids.length : top + h / 2;
    for (const [k, from] of mids) {
      const win = k.series_winner, to = mid + (win && win === m.team_a ? -BOX / 4 : win && win === m.team_b ? BOX / 4 : 0), hot = win && win === d.t.champion;
      const x1 = x0 + col.get(k) * step + bw, xm = x - gap / 2;
      s.op(q => { q.strokeStyle = rgb(hot ? s.t.mark : s.t.edge); q.lineWidth = hot ? 3 : 2; q.beginPath(); q.moveTo(x1, from); q.lineTo(xm, from); q.lineTo(xm, to); q.lineTo(x, to); q.stroke(); });
    }
    if (c && !mids.length && feeds(m).some(f => hollow(f, d.open) && (f.team_a || f.team_b))) { // why there is nothing to the left
      s.hair(x - gap / 2 - 6, mid, x, mid, s.t.edge, 2);
      s.text('轮空', x - gap / 2 - 14, mid + 7, { size: 20, color: s.t.muted, align: 'right' });
    }
    box(s, d, m, x, mid - BOX / 2, bw);
    return mid;
  };
  for (const m of roots) { put(m, PAD, y); y += height(m); }
  return y;
}

/** Rounds in playing order, each with the matches worth drawing. */
function roundsOf(list, d) {
  const by = new Map();
  for (const m of list) {
    const key = m.stage + m.round + (finals(m) ? '/' + m.pair : '');
    if (!by.has(key)) by.set(key, { label: d.roundLabel(m).replace(/^(胜者组|败者组|淘汰赛)第/, '第'), list: [] });
    by.get(key).list.push(m);
  }
  return [...by.values()].map(r => ({ ...r, list: r.list.filter(m => !hollow(m, d.open)) })).filter(r => r.list.length);
}

export function bracket(s, d, y) {
  const all = d.ev.series.filter(m => !tabled(m)), order = ['Winner', 'Bracket', 'WinnerFinal', 'Loser', 'LoserFinal', 'Semifinal', 'Bronze', 'Final', 'GrandFinal'];
  if (!all.length) return y;
  all.sort((a, b) => order.indexOf(a.stage) - order.indexOf(b.stage) || a.round - b.round || a.pair - b.pair);
  const double = all.some(m => m.stage === 'Loser' || m.stage === 'LoserFinal'), low = m => double && lower(m);
  const at = (stage, round, pair) => all.find(m => m.stage === stage && m.round === round && m.pair === pair);
  // Which matches feed this one; tournaments always pair 1+2, 3+4, …
  const feeds = m => {
    const last = stage => Math.max(0, ...all.filter(x => x.stage === stage).map(x => x.round));
    if (finals(m)) return m.pair > 1 ? [at(m.stage, m.round, m.pair - 1)].filter(Boolean) : ['WinnerFinal', 'Winner', 'Bracket'].map(st => all.filter(x => x.stage === st && x.round === last(st))).find(x => x.length) || [];
    if (m.stage === 'LoserFinal') return all.filter(x => x.stage === 'Loser' && x.round === last('Loser'));
    if (m.stage === 'Semifinal' && double) return all.filter(x => x.stage === 'LoserFinal');
    if (m.stage === 'Loser' && m.round % 2 === 0) return [at('Loser', m.round - 1, m.pair)].filter(Boolean);
    if (m.stage === 'Bronze') return [];
    return [at(m.stage, m.round - 1, 2 * m.pair - 1), at(m.stage, m.round - 1, 2 * m.pair)].filter(Boolean);
  };
  const upper = roundsOf(all.filter(m => !low(m) && m.stage !== 'Bronze'), d), under = roundsOf(all.filter(low), d), bronze = roundsOf(all.filter(m => m.stage === 'Bronze'), d);
  const passes = m => all.filter(x => x.stage === m.stage && x.round === m.round && hollow(x, d.open)).map(x => x.series_winner || x.team_a || x.team_b).filter(Boolean);
  const part = (title, note, rounds) => {
    const tail = rounds.length <= 5 ? rounds.length : 4, end = rounds.slice(-tail), rest = rounds.slice(0, -tail);
    y = section(s, y + 44, title, note) + 8;
    y = end.length === 1 && end[0].list.length > 2 ? lists(s, d, y, end, passes) : trees(s, d, y, end, feeds) + 12;
    if (rest.length) y = lists(s, d, section(s, y + 32, (title === '对阵图' ? '' : title) + '更早的比赛', '每格上面是赢的一方') + 8, rest, passes);
  };
  if (upper.length) part(double ? '胜者组' : '对阵图', d.t.champion ? '亮线是冠军走的路' : upper.some(r => r.list.some(m => !m.team_a && !m.team_b)) ? '虚线框还没有人' : '', upper);
  if (bronze.length) { y = section(s, y + 44, '季军赛') + 8; y = trees(s, d, y, bronze, feeds) + 12; }
  if (under.length) part('败者组', '输一场掉到这里，再输淘汰', under);
  return y;
}

// ── Points ──────────────────────────────────────────────────────────────────────────────────────
const TONE = { 胜: 'pos', 负: 'neg', 平: 'muted' };
export function outcome(m, team) {
  if (!m) return '';
  if (!m.team_a || !m.team_b) return '空';
  return m.series_winner ? (m.series_winner === team ? '胜' : '负') : m.games.some(g => g.winner === 'draw') ? '平' : '';
}

function table(s, d, y, x, w, rows, rounds, from, wide, size) {
  const pip = wide ? 34 : Math.min(22, Math.floor(210 / Math.max(1, rounds.length)) - 3), h = wide ? 54 : 44, tail = wide ? 158 : 58;
  if (wide) s.text('胜–负', x + w - 78, y + 18, { size: 20, color: s.t.muted, align: 'right' });
  s.text(d.points || '积分', x + w - 12, y + 18, { size: 20, color: s.t.muted, align: 'right' });
  s.text('每轮结果', x + w - tail - rounds.length * (pip + 3), y + 18, { size: 20, color: s.t.muted, max: Math.max(84, rounds.length * (pip + 3)) });
  y += 30;
  rows.forEach((r, i) => {
    const top = y + i * h, base = top + h / 2 + 8, first = r.team === d.t.champion, no = from + i + 1;
    if (first) s.rect(x, top + 2, w, h - 4, s.t.accent); else if (i % 2 === 0) s.rect(x, top + 2, w, h - 4, s.t.surface);
    const ink = first ? s.t.on : s.t.text, dim = first ? s.t.on : s.t.body, px = x + w - tail - rounds.length * (pip + 3);
    s.text(String(no), x + 40, base, { size: wide ? 26 : 21, weight: 700, face: WIDE, color: no <= 3 ? ink : dim, align: 'right' });
    s.text(d.team(r.team), x + 54, base, { size: size || (wide ? 26 : 21), min: 15, weight: no <= 3 ? 700 : 400, color: ink, max: px - x - 66 });
    rounds.forEach((n, j) => {
      const res = outcome(d.ev.series.find(m => m.stage === r.stage && m.round === n && (m.group || 1) === r.group && [m.team_a, m.team_b].includes(r.team)), r.team);
      const bx = px + j * (pip + 3), ph = wide ? 34 : 22, by = top + (h - ph) / 2;
      if (first) { s.rect(bx, by, pip, ph, s.t.on, res === '胜' ? 1 : 0.28); }
      else s.rect(bx, by, pip, ph, TONE[res] ? s.t[TONE[res]] : s.t.line, res === '负' ? 0.75 : 1);
      if (wide && TONE[res]) s.text(res, bx + pip / 2, by + 25, { size: 21, weight: 700, color: first ? (res === '胜' ? s.t.accent : s.t.on) : s.t.bg, align: 'center' });
    });
    if (wide) s.text(r.wins + '–' + r.losses + (r.draws ? '–' + r.draws : ''), x + w - 78, base, { size: wide ? 24 : 20, weight: 500, color: dim, align: 'right' });
    s.text(String(r.points ?? '—'), x + w - 12, base, { size: wide ? 26 : 21, weight: 700, face: WIDE, color: ink, align: 'right' });
  });
  return y + rows.length * h;
}

export function standings(s, d, y) {
  const last = new Map();
  for (const x of d.ev.standings) last.set(x.stage + x.group, x);
  const groups = [...last.values()], many = groups.length > 1;
  for (const e of groups) {
    const rounds = [...new Set(d.ev.series.filter(m => m.stage === e.stage && (m.group || 1) === e.group).map(m => m.round))].sort((a, b) => a - b);
    const rows = e.teams.map(r => ({ ...r, stage: e.stage, group: e.group })), two = rows.length > 16;
    y = section(s, y + 44, (many ? String.fromCharCode(64 + e.group) + ' 组' : '') + '积分榜', '绿色赢，红色输' + (rows.some(r => r.draws) ? '，灰色平' : '')) + 4;
    if (two) {
      const half = Math.ceil(rows.length / 2), room = 472 - 66 - 58 - rounds.length * Math.min(25, Math.floor(210 / rounds.length));
      let size = 21;
      while (size > 17 && rows.some((r, i) => s.width(d.team(r.team), size, { weight: i < 3 ? 700 : 400 }) > room)) size--;
      y = Math.max(table(s, d, y, PAD, 472, rows.slice(0, half), rounds, 0, false, size), table(s, d, y, PAD + 496, 472, rows.slice(half), rounds, half, false, size));
    } else y = table(s, d, y, PAD, INNER, rows, rounds, 0, true);
    y = section(s, y + 44, (many ? String.fromCharCode(64 + e.group) + ' 组' : '') + '每一轮') + 4;
    const cw = (INNER - 3 * 20) / 4;
    for (const n of rounds) {
      const list = d.ev.series.filter(m => m.stage === e.stage && m.round === n && (m.group || 1) === e.group && !hollow(m, d.open)).sort((a, b) => a.pair - b.pair);
      s.text('第 ' + n + ' 轮', PAD, y + 22, { size: 24, weight: 700 });
      y += 38;
      list.forEach((m, i) => box(s, d, m, PAD + (i % 4) * (cw + 20), y + Math.floor(i / 4) * (BOX + 12), cw, { list: true }));
      y += Math.ceil(list.length / 4) * (BOX + 12) + 22;
    }
  }
  return y;
}
