// The tournament images: a whole event, and one match with its highlights. Numbers and wording rules come from the
// tournament page (tss_ui.js) and from share-tss-story.js; this file only decides where they go.
import { W, PAD, INNER, WIDE, nameFace, rgb, strokeContours, contourBand } from './share-sheet.js?v=ia-2';
import { topline, section, footer, picture, plate, splitCraft, km, mmss, spoken, cross, separate, shade, flightLines, nameEnds, strength, pips } from './share-views.js?v=ia-2';
import { bracket, standings } from './share-tss-bracket.js?v=ia-2';
import { craftName } from './share-names.js?v=ia-1';
import { weaponId } from './share-tss-story.js?v=ia-2';

/** What each image can hold: key, name in the dialog, part of the usual image. */
export const PARTS = {
  event: [['crew', '冠军阵容', 1], ['stars', '击杀榜', 1], ['crafts', '常见飞机', 1], ['table', '积分榜', 1], ['bracket', '对阵图', 1]],
  series: [['crew', '每名选手', 1], ['best', '高光', 1], ['games', '每一局', 1]],
  game: [['best', '高光', 1], ['map', '飞行路线', 1], ['kills', '击杀经过', 1], ['strength', '两队人数', 1], ['crew', '每名选手', 1], ['board', '计分板', 1]],
};

const RIGHT = W - PAD;
const short = id => splitCraft(craftName(id))[0];

function heading(s, d, y, title, line) {
  let size = 60;
  while (size > 40 && s.width(title, size, { weight: 700, face: nameFace(title) }) > INNER) size -= 2;
  const end = s.para(title, PAD - 2, y + size, INNER, { size, lh: 1.16, weight: 700, face: nameFace(title), color: s.t.text, lines: 2 });
  s.text(line, PAD, end + 46, { size: 24, min: 20, color: s.t.body, max: INNER });
  return end + 66;
}

// ── A whole event ───────────────────────────────────────────────────────────────────────────────
function champion(s, d, y) {
  const h = 320, x = 420, tx = x + 116, { on } = s.t, c = d.crown;
  plate(s, x, y, h, d.seed);
  s.text(c.label, tx - 40, y + 56, { size: 26, weight: 600, color: on });
  s.text(c.name, tx - 26, y + 136, { size: 82, min: 44, weight: 700, face: nameFace(c.name), color: on, max: RIGHT - tx + 40 });
  if (c.img) { const [w, ih] = s.fit(c.img, 340, 170, 1.7); s.image(c.img, W - 20 - w, y + 146 + (170 - ih) / 2, w, ih); }
  c.lines.forEach((t, i) => s.text(t, tx + 28 + i * 12, y + 190 + i * 38, { size: 24, weight: 500, color: on, max: c.img ? W - 380 - tx : RIGHT - tx - 40 }));
  const size = 40, dry = Object.create(s, { op: { value() {} }, words: { value: [] } });
  const last = dry.para(d.headline, 0, 0, 370, { size, lh: 1.36, weight: 700, lines: 5, balance: true });
  s.para(d.headline, PAD, y + (h - last) / 2 + 14, 370, { size, lh: 1.36, weight: 700, lines: 5, color: s.t.text, balance: true });
  return y + h;
}

function places(s, d, y) {
  const cells = d.places, cw = INNER / cells.length;
  s.rect(PAD, y, INNER, 128, s.t.surface);
  cells.forEach(([label, name, note], i) => {
    const x = PAD + cw * i;
    if (i) s.hair(x, y + 24, x, y + 104, s.t.edge, 2);
    s.text(label, x + 24, y + 42, { size: 22, color: s.t.body });
    s.text(name, x + 23, y + 86, { size: 36, min: 20, weight: 700, face: nameFace(name), max: cw - 44 });
    if (note) s.text(note, x + 24, y + 114, { size: 20, color: s.t.muted, max: cw - 44 });
  });
  return y + 128;
}

function crewRows(s, d, y, rows) {
  for (const p of rows) {
    picture(s, d.art.unit.get(p.craft[0]), PAD, y, 200, 100);
    s.text(d.pilot(p), PAD + 228, y + 44, { size: 32, min: 22, weight: 700, face: nameFace(d.pilot(p)), max: 400 });
    s.text(p.craft.slice(0, 2).map(short).join('、') || '没有出战记录', PAD + 228, y + 80, { size: 22, color: s.t.body, max: 400 });
    [['出战', p.n + ' 局'], ['打下', String(p.k)], ['被打下', String(p.d)]].forEach(([label, v], i) => {
      const x = RIGHT - 112 * (2 - i);
      s.text(label, x, y + 34, { size: 20, color: s.t.muted, align: 'right' });
      s.text(v, x, y + 74, { size: 30, weight: 700, face: WIDE, align: 'right' });
    });
    if (p.titles > 1) s.text('累计夺冠 ' + p.titles + ' 次', PAD + 228, y + 108, { size: 20, color: s.t.mark });
    y += p.titles > 1 ? 134 : 116;
  }
  return y;
}

/** The pilots with the most kills of the event. */
function starRows(s, d, y) {
  const top = d.stars[0].k, H = 64;
  d.stars.forEach((r, i) => {
    const mid = y + H / 2 - 4, solo = d.t.format === '1v1';
    s.text(String(i + 1), PAD + 30, mid + 10, { size: 26, weight: 700, face: WIDE, align: 'right', color: i ? s.t.body : s.t.mark });
    const w = s.text(d.pilot(r), PAD + 50, mid + 9, { size: 26, min: 18, weight: 700, max: solo ? 400 : 260 });
    if (!solo) s.text(d.team(r.team), PAD + 50 + w + 14, mid + 8, { size: 20, min: 16, color: s.t.muted, max: 440 - 50 - w });
    s.rect(500, mid - 8, 200, 14, s.t.line);
    s.rect(500, mid - 8, Math.max(3, 200 * r.k / top), 14, i ? s.t.plate : s.t.mark);
    s.text('打下 ' + r.k, 718, mid + 9, { size: 26, weight: 700 });
    s.text(r.n + ' 局，被打下 ' + r.d, RIGHT, mid + 8, { size: 21, color: s.t.body, align: 'right', max: 186, min: 16 });
    y += H;
  });
  return y;
}
/** Aircraft by how often they flew: used by the event and the team image. */
export function craftGrid(s, d, y) {
  const top = d.crafts[0][1].n, cw = (INNER - 40) / 2;
  d.crafts.forEach(([id, c], i) => {
    const x = PAD + (i % 2) * (cw + 40), at = y + Math.floor(i / 2) * 110;
    picture(s, d.art.unit.get(id), x, at, 180, 90);
    const [head, tail] = splitCraft(craftName(id)), w = s.text(head, x + 196, at + 34, { size: 26, min: 18, weight: 700, max: cw - 196 });
    if (tail && s.width(tail, 18) <= cw - 206 - w) s.text(tail, x + 206 + w, at + 33, { size: 18, color: s.t.muted });
    s.rect(x + 196, at + 50, Math.max(3, (cw - 196) * c.n / top), 10, s.t.plate);
    s.text(c.n + ' 次，打下 ' + c.k + ' 架', x + 196, at + 88, { size: 20, color: s.t.body, max: cw - 196 });
  });
  return y + Math.ceil(d.crafts.length / 2) * 110;
}

export const event = d => s => {
  topline(s, d, '赛事结果');
  let y = heading(s, d, 116, d.t.name, d.meta) + 34;
  y = champion(s, d, y);
  if (d.places.length) y = places(s, d, y + 36);
  if (d.crew.length && d.on('crew')) {
    y = section(s, y + 48, d.t.format === '1v1' ? '冠军' : '冠军阵容', d.recorded);
    y = crewRows(s, d, y + 6, d.crew);
  }
  if (d.stars.length && d.on('stars')) y = starRows(s, d, section(s, y + 40, '打下最多的选手', '只算有录像的 ' + d.filmed + ' 局'));
  if (d.crafts.length && d.on('crafts')) y = craftGrid(s, d, section(s, y + 40, '用得最多的飞机', '一人一局算一次'));
  if (d.on('table')) y = standings(s, d, y);
  if (d.on('bracket')) y = bracket(s, d, y);
  return footer(s, d, y - 16);
};

// ── Flight map of a whole game ──────────────────────────────────────────────────────────────────
/** The part of the world where something happened, with a margin; at least 2 km, never beyond the map. */
function frame(air, kills, base, aspect) {
  const xs = kills.map(k => k.at[0]), zs = kills.map(k => k.at[1]);
  for (const a of air) for (let i = 0; i < a.tr.length; i += 5) { xs.push(a.tr[i + 1]); zs.push(a.tr[i + 2]); }
  const [x0, z0, x1, z1] = [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)], full = base ? base.bounds[2] - base.bounds[0] : 0;
  let w = Math.max((x1 - x0) * 1.2, (z1 - z0) * 1.2 * aspect, 2000);
  if (full) w = Math.min(w, full * Math.max(1, aspect));
  return { x0: (x0 + x1 - w) / 2, z1: (z0 + z1 + w / aspect) / 2, w };
}
/** The lines the visitor asked for (everybody, one team, one pilot), each in its own shade with the name where it ends.
 *  Numbers stand where somebody was shot down, as in the list of kills. */
export function teamMap(s, d, c, base, x, y, w, h, { big = false } = {}) {
  const air = c.air.filter(a => d.sees(a.p)), kills = c.kills.filter(k => k.at && (d.sees(k.by) || d.sees(k.victim)));
  if (!air.length) { s.rect(x, y, w, h, s.t.surface); s.text(d.watched + ' 没有打这一局', x + w / 2, y + h / 2 + 8, { size: big ? 26 : 20, color: s.t.body, align: 'center', max: w - 30, min: 15 }); return y + h; }
  const view = frame(air, kills, base, w / h), k = w / view.w, X = v => x + (v - view.x0) * k, Y = v => y + (view.z1 - v) * k;
  const tone = p => (p.side === d.sideA(c.g) ? s.t.ally : s.t.enemy), inside = fn => s.op(q => { q.save(); q.beginPath(); q.rect(x, y, w, h); q.clip(); fn(q); q.restore(); });
  inside(q => {
    q.fillStyle = rgb(s.t.surface); q.fillRect(x, y, w, h);
    if (!base) return;
    const [x0, z0, x1, z1] = base.bounds;
    q.imageSmoothingQuality = 'high';
    q.drawImage(base.image, X(x0), Y(z1), (x1 - x0) * k, (z1 - z0) * k);
    q.globalCompositeOperation = 'saturation'; q.globalAlpha = 0.72; q.fillStyle = 'rgb(128,128,128)'; q.fillRect(x, y, w, h);
    q.globalCompositeOperation = 'source-over'; q.globalAlpha = Math.min(0.8, Math.max(0.3, 1 - 42 / (base.lum || 78))); q.fillStyle = rgb(s.t.bg); q.fillRect(x, y, w, h);
  });
  const grid = [500, 1000, 2000, 5000, 10000, 20000, 50000].find(v => view.w / v <= 7) || 100000;
  inside(q => {
    q.strokeStyle = rgb(s.t.text, base ? 0.08 : 0.1); q.lineWidth = 1; q.beginPath();
    for (let v = Math.ceil(view.x0 / grid) * grid; v < view.x0 + view.w; v += grid) { q.moveTo(X(v), y); q.lineTo(X(v), y + h); }
    for (let v = Math.ceil((view.z1 - h / k) / grid) * grid; v < view.z1; v += grid) { q.moveTo(x, Y(v)); q.lineTo(x + w, Y(v)); }
    q.stroke();
  });
  const list = [];
  for (const a of air) {
    let p = list.find(z => z.p === a.p);
    if (!p) list.push(p = { p: a.p, foe: a.p.side !== d.sideA(c.g), lives: [] });
    p.lives.push(a);
  }
  for (const p of list) p.end = p.lives.at(-1).tr.slice(-4, -2);
  shade(s.t, list);
  flightLines(s, { X, Y, inMap: inside }, list, big ? 1.25 : 0.8);
  // Numbered marks where each victim went down; crowded ones, and those on the end of somebody else's line, are pushed aside
  const r = big ? 20 : 14, size = big ? 22 : 16, marks = kills.map(z => ({ z, x: X(z.at[0]), y: Y(z.at[1]), bx: X(z.at[0]), bz: Y(z.at[1]) })), ends = list.map(p => {
    const at = p.lives.at(-1).tr.at(-5), x1 = X(p.end[0]), y1 = Y(p.end[1]), mark = marks.filter(m => m.z.victim === p.p && Math.abs(m.z.t - at) < 3).at(-1);
    return { p, mark, x: x1, y: y1, bx: x1, bz: y1, fixed: true, out: c.fell.some(f => f.p === p.p && Math.abs(f.t - at) < 3), r: big ? 10 : 7, ink: p.ink, words: d.pilot(p.p) };
  });
  separate([...marks, ...ends.filter(e => !e.mark)], 2 * r + 5, x, y, w, h, r + 4);
  const taken = [[x + w - (big ? 350 : 190), y + h - 42, 350, 42], ...marks.filter(m => !ends.some(e => e.mark === m)).map(m => [m.bx - r, m.bz - r, 2 * r, 2 * r])];
  for (const e of ends) if (e.mark) Object.assign(e, { x: e.mark.bx, y: e.mark.bz, r: r + 1 });
  for (const m of marks) if (Math.hypot(m.bx - m.x, m.bz - m.y) > 5) s.hair(m.x, m.y, m.bx, m.bz, s.t.plate, 2);
  nameEnds(s, { x, y, w, h }, taken, ends, { size, max: big ? 230 : 130, edge: big ? 12 : 5 });
  for (const m of marks) {
    s.disc(m.bx, m.bz, r, tone(m.z.by), s.t.bg, 3);
    s.text(String(m.z.no), m.bx, m.bz + r * 0.42, { size: r * 1.15, weight: 700, face: WIDE, color: [10, 10, 10], align: 'center' });
  }
  for (const e of ends) if (!e.mark) { if (e.out) cross(s, e.x, e.y, big ? 8 : 5, e.ink, big ? 4 : 3); else s.disc(e.x, e.y, big ? 8 : 5, e.ink, s.t.bg, big ? 3 : 2); }
  // Scale: one square of the grid
  const bar = grid * k, ls = big ? 21 : 18, label = grid < 1000 ? grid + ' m' : grid / 1000 + ' km', lw = s.width(label, ls);
  s.rect(x + w - bar - lw - 34, y + h - ls - 16, bar + lw + 34, ls + 16, s.t.bg, 0.72);
  s.text(label, x + w - bar - 20, y + h - 13, { size: ls, color: s.t.body, align: 'right' });
  s.op(q => { q.strokeStyle = rgb(s.t.text); q.lineWidth = 2; q.beginPath(); q.moveTo(x + w - bar - 10, y + h - 22); q.lineTo(x + w - bar - 10, y + h - 13); q.lineTo(x + w - 10, y + h - 13); q.lineTo(x + w - 10, y + h - 22); q.stroke(); });
  return y + h;
}

// ── One match ───────────────────────────────────────────────────────────────────────────────────
/** Two names, two large figures; the winner stands on the accent colour. */
function versus(s, d, y, m = d.m, label = '') {
  const h = 300, { accent, on } = s.t, left = m.series_winner && m.series_winner === m.team_a, right = m.series_winner && m.series_winner === m.team_b;
  if (left) {
    const edge = [[0, y], [596, y], [492, y + h], [0, y + h]];
    s.poly([[612, y], [634, y], [530, y + h], [508, y + h]], accent);
    s.poly(edge, accent);
    s.op(c => { c.save(); c.beginPath(); edge.forEach(([a, b], i) => (i ? c.lineTo(a, b) : c.moveTo(a, b))); c.closePath(); c.clip(); strokeContours(c, contourBand(d.seed + 40, 0, y, 600, h), on, 0.16, 1.1); c.restore(); });
  } else s.rect(0, y, 480, h, s.t.surface);
  if (right) plate(s, 484, y, h, d.seed); else if (!left) s.rect(484, y, W - 484, h, s.t.surface);
  for (const [side, won, x, align] of [['a', left, PAD, 'left'], ['b', right, RIGHT, 'right']]) {
    const name = m['team_' + side] ? d.team(m['team_' + side]) : '待定', ink = won ? on : s.t.text;
    s.text(name, x, y + 72, { size: 50, min: 28, weight: 700, face: nameFace(name), color: ink, max: 400, align });
    if (label) s.text(label, x, y + 104, { size: 22, color: won ? on : s.t.body, align });
    s.text(String(m['score_' + side]), align === 'left' ? x - 8 : x + 4, y + (label ? 262 : 252), { size: 184, weight: 700, face: WIDE, color: won ? on : m.series_winner ? s.t.muted : s.t.text, align });
    const img = d.art.unit.get(d.lineup[side][0]?.craft[0]);
    if (img) { const [w, ih] = s.fit(img, 262, 140, 1.7), near = 40 + s.width(String(m['score_' + side]), 184, { weight: 700, face: WIDE }), at = align === 'left' ? PAD + near - 24 : RIGHT - near + 24 - w; s.image(img, at, y + 118 + (140 - ih) / 2, w, ih, { alpha: won || !m.series_winner ? 1 : 0.55 }); }
  }
  return y + h;
}

export function lineups(s, d, y) {
  const cw = (INNER - 40) / 2, ends = [y, y];
  ['a', 'b'].forEach((side, i) => {
    const x = PAD + i * (cw + 40);
    s.rect(x, y, cw, 4, i ? s.t.enemy : s.t.ally);
    let at = y + 20;
    for (const p of d.lineup[side]) {
      picture(s, d.art.unit.get(p.craft[0]), x, at, 132, 66);
      s.text(d.pilot(p), x + 146, at + 28, { size: 25, min: 18, weight: 700, max: cw - 146 - 112 });
      s.text(p.craft.slice(0, 2).map(short).join('、'), x + 146, at + 58, { size: 20, color: s.t.body, max: cw - 146 - 112 });
      s.text('打下 ' + p.k, x + cw, at + 28, { size: 22, weight: 700, align: 'right', color: p.k ? s.t.text : s.t.muted });
      s.text(p.d ? '被打下 ' + p.d : '零阵亡', x + cw, at + 58, { size: 20, align: 'right', color: p.d ? s.t.muted : s.t.pos });
      at += 84;
    }
    if (!d.lineup[side].length) s.text('没有录像，看不到阵容', x, at + 28, { size: 22, color: s.t.muted });
    ends[i] = Math.max(at, y + 60);
  });
  return Math.max(...ends);
}

const whole = tens => (Math.round(tens) * 10).toLocaleString('en-US');
/** Everybody on their own: result, what they launched and what it did, how far, how high, how fast. */
function profileCards(s, d, y) {
  const cw = (INNER - 40) / 2, ends = [y, y];
  ['a', 'b'].forEach((side, i) => {
    const x = PAD + i * (cw + 40), list = d.profiles.filter(r => r.team === d.m['team_' + side]);
    s.rect(x, y, cw, 4, i ? s.t.enemy : s.t.ally);
    let at = y + 20;
    for (const r of list) {
      picture(s, d.art.unit.get(r.crafts.at(-1)), x, at, 124, 62);
      s.text(d.pilot(r.p), x + 138, at + 27, { size: 25, min: 17, weight: 700, max: cw - 138 - 112 });
      s.text(r.crafts.slice(0, 2).map(short).join('、'), x + 138, at + 55, { size: 20, min: 16, color: s.t.body, max: cw - 138 - 112 });
      s.text('打下 ' + r.k, x + cw, at + 27, { size: 24, weight: 700, align: 'right', color: r.k ? s.t.text : s.t.muted });
      s.text(r.d ? '被打下 ' + r.d : '零阵亡', x + cw, at + 55, { size: 20, align: 'right', color: r.d ? s.t.muted : s.t.pos });
      at += 72;
      for (const a of r.arms.slice(0, 4)) {
        const n = a.shots.length, per = 13, lines = Math.max(1, Math.ceil(Math.min(n, 2 * per) / per));
        s.text(a.w || '武器不明', x, at + 20, { size: 20, min: 15, weight: 600, max: 140 });
        pips(s, a.shots.slice(0, 2 * per), x + 144, at + 13, per, 14.6, 5.4);
        s.text(n ? n + ' 发中 ' + a.k : '打下 ' + a.k + ' 架', x + cw, at + 20, { size: 20, color: s.t.body, align: 'right', max: 126, min: 16 });
        at += 15 + 15 * lines;
      }
      const facts = [r.far && '最远打到 ' + km(r.far.km), r.evaded && '躲开 ' + r.evaded + ' 发', r.top && '最高 ' + whole(r.top / 10) + ' 米', r.fast && '最快 ' + whole(r.fast * 0.36) + ' km/h'].filter(Boolean);
      if (facts.length) { s.text(facts.join('，'), x, at + 21, { size: 19, min: 15, color: s.t.muted, max: cw }); at += 32; }
      at += 20;
    }
    if (!list.length) s.text('没有录像，看不到阵容', x, at + 28, { size: 22, color: s.t.muted });
    ends[i] = Math.max(at, y + 60);
  });
  return Math.max(...ends);
}

const pipNote = d => (d.profiles.some(r => r.arms.some(a => a.shots.length)) ? '一个圆点是一发，亮的打下了人' : '');

/** Title, the figure to print large, the unit under it, the sentence. */
function tell(d, h) {
  const p = h.p && d.pilot(h.p), plane = q => short((q.flown || [q.aircraft]).at(-1)), foe = q => (d.hide && d.t.format !== '1v1' ? '' : d.pilot(q) + ' 的 ') + plane(q);
  const shot = k => (k.w ? '用 ' + k.w + ' ' : '') + '打掉 ' + foe(k.victim);
  switch (h.kind) {
    case 'multi': return ['多杀', h.n + ' 架', '一局打下', [p + ' 开 ' + plane(h.p), h.kills.length > 1 && '从 ' + mmss(h.kills[0].t) + ' 到 ' + mmss(h.kills.at(-1).t)]];
    case 'sweep': return ['一人打下对面全队', h.n + ' 架', '一局打下', [p + ' 开 ' + plane(h.p), '从 ' + mmss(h.kills[0].t) + ' 到 ' + mmss(h.kills.at(-1).t)]];
    case 'blow': return ['决胜一击' + (h.far ? '，也是最远击杀' : ''), h.k.km == null ? mmss(h.k.t) : km(h.k.km), h.k.km == null ? '时间' : h.k.shot ? '开火时相距' : '打下时相距', [p + ' 开 ' + plane(h.p), d.t.format === '1v1' ? shot(h.k) : (h.k.w ? '用 ' + h.k.w + ' ' : '') + '打掉 ' + d.pilot(h.k.victim) + '，对面没人了']];
    case 'odds': return ['以少打多', h.us.length + ' 打 ' + h.them, '当时还在飞的', [h.us.map(q => d.pilot(q)).join('、') + (h.us.length === 1 ? ' 开 ' + plane(h.p) : ''), (h.after.length ? h.after.map(k => mmss(k.t) + ' 打掉 ' + d.pilot(k.victim)).join('，') : h.held ? '没有被打下' : '没再打下人') + '，这局赢了']];
    case 'far': return ['最远击杀', km(h.k.km), '开火时相距', [p + ' 开 ' + plane(h.p), shot(h.k)]];
    case 'pair': return ['连下两架', h.gap < 1 ? '不到 1 秒' : Math.round(h.gap) + ' 秒', '间隔', [p + ' 开 ' + plane(h.p), '先打掉 ' + d.pilot(h.a.victim) + '，再打掉 ' + d.pilot(h.b.victim)]];
    case 'clean': return ['全队零阵亡', h.n + ' 架', '全部活着', [d.team(h.team) + (h.count > 1 ? ' 有 ' + h.count + ' 局一架没丢' : ' 这局一架没丢')]];
    default: return ['最会躲', h.n + ' 发', '躲开导弹', [p + ' 开 ' + plane(h.p), '一局里躲得最多']];
  }
}
const when = h => (h.k ? h.k.t : h.kind === 'odds' ? h.t : h.kind === 'pair' ? h.a.t : null);

function stories(s, d, y) {
  for (const h of d.best) {
    const [title, value, unit, lines] = tell(d, h), craft = h.p && (h.p.flown || [h.p.aircraft]).at(-1), img = craft && d.art.unit.get(craft), x = PAD + 220, at = when(h), n = lines.filter(Boolean);
    if (img) picture(s, img, PAD, y + 4, 196, 100);
    else if (h.kind === 'clean') s.text(String(h.n), PAD + 98, y + 82, { size: 76, weight: 700, face: WIDE, align: 'center', color: s.t.pos });
    const w = s.text(title, x, y + 34, { size: 28, weight: 700, color: s.t.mark });
    s.text((d.m.games.length > 1 ? '第 ' + h.g.game_index + ' 局' : '') + (at == null ? '' : (d.m.games.length > 1 ? ' ' : '') + mmss(at)), x + w + 16, y + 33, { size: 21, color: s.t.muted });
    s.text(value, RIGHT, y + 46, { size: 38, min: 24, weight: 700, face: nameFace(value), align: 'right', max: 230 });
    s.text(unit, RIGHT, y + 78, { size: 20, color: s.t.muted, align: 'right' });
    // The missile stands in front of its sentence. A cannon shell drawn this small looks like one too, so guns get no picture.
    const arms = h.k && h.k.w !== '机炮' && d.art.weapon.get(weaponId(h.g, h.k.w));
    if (arms) picture(s, arms, x - 4, y + 78, 40, 40);
    n.forEach((t, i) => s.text(t, x + (i && arms ? 42 : 0), y + 68 + i * 34, { size: 23, min: 18, color: i ? s.t.body : s.t.text, weight: i ? 400 : 500, max: i && arms ? 498 : 540 }));
    y += 122;
  }
  return y;
}

/** Whose round it was, at the right end of its heading. */
const roundWon = (s, d, r, a) => (r.win ? [d.team(r.win === a ? d.m.team_a : d.m.team_b) + ' 胜', r.win === a ? s.t.ally : s.t.enemy] : ['没分胜负', s.t.muted]);

/** The rounds of a duel, each with its own map and what decided it: up to three over the full width, more in two columns. */
function roundCards(s, d, y, c, base, a) {
  const n = c.rounds.length, big = n <= 3, cols = big ? 1 : 2, gap = 20, w = (INNER - gap * (cols - 1)) / cols, h = big ? 600 : 420, two = big ? 2 : 1, kw = (w - 28 * (two - 1)) / two;
  for (let i = 0; i < n; i += cols) {
    const ends = c.rounds.slice(i, i + cols).map((r, j) => {
      const x = PAD + j * (w + gap), [won, ink] = roundWon(s, d, r, a), tw = s.text('第 ' + r.no + ' 回合', x, y + 26, { size: big ? 28 : 24, weight: 700 });
      s.text(won, x + w, y + 26, { size: big ? 26 : 21, min: 15, weight: 700, align: 'right', color: ink, max: w - tw - 14 });
      const top = teamMap(s, d, { ...c, air: r.air, kills: r.kills }, base, x, y + 40, w, h, { big }) + 12;
      r.kills.forEach((k, i) => {
        const kx = x + (i % two) * (kw + 28), at = top + Math.floor(i / two) * 66;
        const own = k.by.side === a ? s.t.ally : s.t.enemy, foe = k.by.side === a ? s.t.enemy : s.t.ally, nw = (kw - 26) / 2;
        const bw = s.text(d.pilot(k.by), kx, at + 24, { size: 21, min: 14, weight: 600, color: own, max: nw });
        s.op(q => { q.fillStyle = rgb(s.t.muted); q.beginPath(); q.moveTo(kx + bw + 8, at + 11); q.lineTo(kx + bw + 19, at + 17); q.lineTo(kx + bw + 8, at + 23); q.fill(); });
        s.text(d.pilot(k.victim), kx + bw + 28, at + 24, { size: 21, min: 14, weight: 600, color: foe, max: kw - bw - 28 });
        s.text([mmss(k.t), k.w, k.km == null ? '' : km(k.km)].filter(Boolean).join('　'), kx, at + 52, { size: 20, min: 16, color: s.t.body, max: kw });
      });
      if (r.kills.length) return top + Math.ceil(r.kills.length / two) * 66;
      s.text(r.win ? '对手自己坠毁' : '没有人被打下', x, top + 24, { size: 21, color: s.t.body, max: w });
      return top + 40;
    });
    y = Math.max(...ends) + 18;
  }
  return y - 6;
}

function gameCard(s, d, y, { g, c, why, base }) {
  const win = d.winnerOf(g), a = d.sideA(g), sum = (side, k) => g.board.filter(p => p.side === side).reduce((n, p) => n + (p[k] || 0), 0);
  y = section(s, y + 40, '第 ' + g.game_index + ' 局　' + d.mapName(g.map));
  s.text(win === 'draw' ? '平局' : win ? d.team(win) + ' 胜' : '胜方未记录', RIGHT, y - 34, { size: 28, weight: 700, align: 'right', color: win === d.m.team_a ? s.t.ally : win === d.m.team_b ? s.t.enemy : s.t.muted, max: 420 });
  if (!g.board.length) { s.text('没有录像', PAD, y + 26, { size: 24, color: s.t.body }); return y + 48; }
  const time = g.combat ? g.combat.duration / 1000 : c?.end;
  const facts = [['时长', time ? mmss(time) : '—'], ...(c?.rounds ? [['回合', [a, 3 - a].map(z => c.rounds.filter(r => r.win === z).length).join(' : ')]] : []), ['击杀', sum(a, 'air') + ' : ' + sum(3 - a, 'air')], ['发射', sum(a, 'fired') + ' : ' + sum(3 - a, 'fired')], ['躲开导弹', sum(a, 'evaded') + ' : ' + sum(3 - a, 'evaded')]].filter(([label]) => !['发射', '躲开导弹'].includes(label) || sum(1, 'fired') + sum(2, 'fired') + sum(1, 'evaded') + sum(2, 'evaded') > 0), fw0 = INNER / Math.max(4, facts.length);
  facts.forEach(([label, v], i) => {
    const x = PAD + i * fw0;
    s.text(label, x, y + 20, { size: 20, color: s.t.muted });
    s.text(v, x, y + 58, { size: 32, weight: 700, face: WIDE, max: fw0 - 14, min: 22 });
  });
  y += 84;
  if (!c) { s.text(why, PAD, y + 24, { size: 22, color: s.t.body, max: INNER }); return y + 44; }
  if (c.rounds) return roundCards(s, d, y, c, base, a);
  const rows = c.kills, fw = 452, mw = INNER - fw - 28, rh = 60, h = Math.max(c.crew.length > 4 ? 440 : rows.length > 3 ? 340 : 280, rows.length * rh);
  teamMap(s, d, c, base, PAD, y, mw, Math.min(h, 560));
  const x = PAD + mw + 28;
  rows.forEach((k, i) => {
    const at = y + i * rh, own = k.by.side === a ? s.t.ally : s.t.enemy, foe = k.by.side === a ? s.t.enemy : s.t.ally;
    s.disc(x + 14, at + 20, 14, own);
    s.text(String(k.no), x + 14, at + 26, { size: 16, weight: 700, face: WIDE, color: [10, 10, 10], align: 'center' });
    const nw = (fw - 40 - 40) / 2, w = s.text(d.pilot(k.by), x + 40, at + 20, { size: 21, min: 16, weight: 600, color: own, max: nw });
    s.op(q => { q.fillStyle = rgb(s.t.muted); q.beginPath(); q.moveTo(x + 52 + w, at + 7); q.lineTo(x + 64 + w, at + 13); q.lineTo(x + 52 + w, at + 19); q.fill(); });
    s.text(d.pilot(k.victim), x + 76 + w, at + 20, { size: 21, min: 16, weight: 600, color: foe, max: fw - 76 - w });
    s.text([mmss(k.t), k.w, k.km == null ? '' : km(k.km)].filter(Boolean).join('　'), x + 40, at + 45, { size: 20, min: 15, color: s.t.body, max: fw - 40 });
  });
  if (!rows.length) s.text('这局没有人被对面打下', x, y + 26, { size: 22, color: s.t.body });
  y += h;
  const seen = [a, 3 - a].map(z => rows.filter(k => k.by.side === z).length), board = [a, 3 - a].map(z => sum(z, 'air'));
  if (seen[0] !== board[0] || seen[1] !== board[1]) { s.text('计分板记 ' + board.join(' : ') + '，录像里能对上 ' + seen.join(' : '), PAD, y + 34, { size: 20, color: s.t.muted }); y += 40; }
  return y;
}

export const series = d => s => {
  topline(s, d, '比赛结果');
  let y = heading(s, d, 116, d.t.name, d.meta) + 34;
  y = versus(s, d, y);
  if (d.on('crew') && d.lineup.a.length + d.lineup.b.length) {
    y = section(s, y + 44, d.told ? '每名选手' : '阵容', d.told ? [d.lineNote, pipNote(d)].filter(Boolean).join('，') : d.lineNote);
    y = d.told ? profileCards(s, d, y) : lineups(s, d, y);
  }
  if (d.best.length && d.on('best')) { y = section(s, y + 32, '高光', d.told ? '时间从录像开始算' : ''); y = stories(s, d, y + 4); }
  if (d.on('games')) for (const x of d.games) y = gameCard(s, d, y, x);
  if (!d.games.length) { s.text('没有录像，看不到阵容和过程', PAD, y + 62, { size: 24, color: s.t.body }); y += 72; }
  return footer(s, d, y - 10);
};

// ── One game ────────────────────────────────────────────────────────────────────────────────────
function killRows(s, d, y, c, a) {
  const H = 104, lx = PAD + 24;
  if (c.kills.length > 1) s.hair(lx, y + 40, lx, y + 40 + H * (c.kills.length - 1), s.t.edge, 3);
  for (const k of c.kills) {
    const own = k.by.side === a ? s.t.ally : s.t.enemy, foe = k.by.side === a ? s.t.enemy : s.t.ally, mid = y + 40, craft = p => (p.flown || [p.aircraft]).at(-1);
    s.disc(lx, mid, 22, own, s.t.bg, 4);
    s.text(String(k.no), lx, mid + 9, { size: 25, weight: 700, face: WIDE, color: [10, 10, 10], align: 'center' });
    s.text(mmss(k.t), PAD + 66, mid + 9, { size: 25, weight: 600, color: s.t.body });
    picture(s, d.art.unit.get(craft(k.by)), PAD + 142, y, 160, 80);
    s.text(d.pilot(k.by), PAD + 318, mid - 4, { size: 25, min: 18, weight: 700, color: own, max: 210 });
    s.text(short(craft(k.by)), PAD + 318, mid + 28, { size: 20, min: 17, color: s.t.body, max: 210 });
    s.poly([[PAD + 538, mid - 8], [PAD + 552, mid], [PAD + 538, mid + 8]], s.t.muted);
    s.text(d.pilot(k.victim), PAD + 572, mid - 4, { size: 25, min: 18, weight: 700, color: foe, max: 200 });
    s.text(short(craft(k.victim)), PAD + 572, mid + 28, { size: 20, min: 17, color: s.t.body, max: 200 });
    s.text(k.km == null ? k.w || '武器不明' : km(k.km), RIGHT, mid - 2, { size: 28, min: 16, weight: 700, face: WIDE, align: 'right', max: 180 });
    if (k.km != null) s.text(k.w || '武器不明', RIGHT, mid + 28, { size: 20, min: 16, color: s.t.body, align: 'right', max: 180 });
    y += H;
  }
  return y;
}

const FACTS = [['air', '打下'], ['deaths', '被打下'], ['fired', '发射'], ['evaded', '躲开'], ['ai', '打掉 AI'], ['ground', '对地'], ['sea', '对海']];
function scoreboard(s, d, y, g, a) {
  const cols = FACTS.filter(([k], i) => i < 2 || g.board.some(p => p[k])), cw = Math.min(110, 420 / cols.length), rows = [...g.board].sort((p, q) => (p.side === a ? 0 : 1) - (q.side === a ? 0 : 1) || q.air - p.air);
  cols.forEach(([, label], i) => s.text(label, RIGHT - 12 - cw * (cols.length - 1 - i), y + 20, { size: 20, color: s.t.muted, align: 'right' }));
  y += 34;
  rows.forEach((p, i) => {
    if (i && rows[i - 1].side !== p.side) y += 14;
    const tone = p.side === a ? s.t.ally : s.t.enemy;
    s.rect(PAD, y, INNER, 72, s.t.surface);
    s.rect(PAD, y, 5, 72, tone);
    picture(s, d.art.unit.get((p.flown || [p.aircraft]).at(-1)), PAD + 16, y + 3, 132, 66);
    s.text(d.pilot(p), PAD + 162, y + 32, { size: 25, min: 18, weight: 700, max: 330 });
    s.text((p.flown || [p.aircraft]).map(short).join('、') + '　BR ' + d.num(p.br, 1), PAD + 162, y + 59, { size: 20, color: s.t.body, max: 330 });
    cols.forEach(([k], j) => s.text(String(p[k] ?? 0), RIGHT - 12 - cw * (cols.length - 1 - j), y + 46, { size: 28, weight: 700, face: WIDE, align: 'right', color: p[k] ? s.t.text : s.t.muted }));
    y += 78;
  });
  return y;
}

export const game = d => s => {
  topline(s, d, '单局结果');
  const { g, c, base, why } = d.row, a = d.sideA(g);
  let y = heading(s, d, 116, d.mapName(g.map), d.meta) + 34;
  y = versus(s, d, y, d.tally, '击杀');
  if (d.best.length && d.on('best')) { y = section(s, y + 44, '高光', c ? '时间从录像开始算' : ''); y = stories(s, d, y + 4); }
  if (c?.rounds) for (const r of c.rounds) { // a duel: every round with its own map
    if (!d.on('map') && !d.on('kills')) break;
    const part = { ...c, air: r.air, kills: r.kills };
    y = section(s, y + 32, '第 ' + r.no + ' 回合　' + roundWon(s, d, r, a)[0], '打了 ' + spoken(r.time));
    if (d.on('map')) y = teamMap(s, d, part, base, 0, y, W, 660, { big: true }) + 24;
    if (d.on('kills')) y = r.kills.length ? killRows(s, d, y, part, a) : (s.text(r.win ? '对手自己坠毁' : '没有人被打下', PAD, y + 26, { size: 24, color: s.t.body }), y + 44);
  } else if (c) {
    if (d.on('map')) y = teamMap(s, d, c, base, 0, section(s, y + 32, '飞行路线', '线越亮越靠后，数字是第几个被打下的'), W, 860, { big: true });
    if (d.on('kills')) {
      y = section(s, y + 40, '击杀经过', c.kills.length ? '距离是开火时的，机炮是打下时的' : '');
      y = c.kills.length ? killRows(s, d, y, c, a) : (s.text('这局没有人被对面打下', PAD, y + 26, { size: 24, color: s.t.body }), y + 44);
    }
    if (d.on('strength') && c.single && c.crew.length > 2) {
      const start = Math.min(...c.air.map(q => q.tr[0])), up = z => c.crew.filter(p => p.side === z).length;
      y = strength(s, section(s, y + 32, '两队人数', '没被打下的人'), { fell: c.fell.map(x => ({ t: x.t, foe: x.p.side !== a })), sides: [[d.team(d.m.team_a), up(a)], [d.team(d.m.team_b), up(3 - a)]], t0: start, end: c.end });
    }
  } else if (d.on('map')) { y = section(s, y + 32, '飞行路线'); s.text(why, PAD, y + 26, { size: 24, color: s.t.body, max: INNER }); y += 50; }
  if (c && d.on('crew')) y = profileCards(s, d, section(s, y + 32, '每名选手', pipNote(d)));
  if (g.board.length && d.on('board')) { y = section(s, y + 20, '计分板'); y = scoreboard(s, d, y, g, a); }
  return footer(s, d, y - 10);
};