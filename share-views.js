// The three long images. Each view draws on a Sheet and returns its height. Numbers come in ready-made from the
// pilot page's own functions; this file only decides where they go and says how sure they are.
import { W, PAD, INNER, SANS, WIDE, nameFace, mix, rgb, strokeContours, contourBand } from './share-sheet.js?v=ia-2';
import { qr } from './share-qr.js?v=ia-1';

const RIGHT = W - PAD;
const plain = html => { const t = document.createElement('template'); t.innerHTML = html; return t.content.textContent; };
/** The page's insight markup as text runs: <em> parts keep the brightest ink. */
const runsOf = (html, strong, soft) => {
  const t = document.createElement('template');
  t.innerHTML = html;
  return [...t.content.childNodes].filter(n => n.textContent).map(n => ({ t: say(n.textContent), color: n.nodeName === 'EM' ? strong : soft }));
};
/** "F-35A 闪电 II·德国" → ["F-35A", "闪电 II·德国"], so the type number can be set large. */
export function splitCraft(label) {
  const at = label.search(/[\u2e80-\u9fff]/);
  const head = at > 0 ? label.slice(0, at).trim() : '';
  return head.length >= 2 ? [head, label.slice(at).trim()] : [label, ''];
}
export const km = m => (m == null || !Number.isFinite(m) ? '—' : m < 1000 ? Math.round(m) + ' m' : (m / 1000).toFixed(1) + ' km');
export const mmss = t => { t = Math.max(0, Math.floor(t)); return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0'); };
export const spoken = t => (t < 60 ? Math.round(t) + ' 秒' : Math.floor(t / 60) + ' 分' + (Math.round(t % 60) ? ' ' + Math.round(t % 60) + ' 秒' : '钟'));

// ── Shared pieces ───────────────────────────────────────────────────────────────────────────────
function brand(s, x, y, size) {
  const k = size / 44;
  s.op(c => {
    c.save(); c.translate(x, y); c.scale(k, k); c.fillStyle = rgb(s.t.plate);
    c.fill(new Path2D('M1 9h15l6 10 6-10h15L22 37zm9 5 12 16 12-16h-3L22 26l-9-12z'), 'evenodd');
    c.fill(new Path2D('M22 3l3 5-3 5-3-5z'));
    c.restore();
  });
}

export function topline(s, d, what) {
  brand(s, PAD - 2, 40, 40);
  const w = s.text('KOBE', PAD + 48, 70, { size: 26, weight: 700, face: WIDE });
  s.text(what, PAD + 48 + w + 20, 70, { size: 24, color: s.t.body });
  s.text(d.scopeLabel, RIGHT, 70, { size: 22, color: s.t.muted, align: 'right', max: 520 });
}

export function identity(s, d, y, big) {
  const size = big ? 140 : 76, x = PAD + size + (big ? 32 : 22);
  if (d.avatar) s.image(d.avatar, PAD, y, size, size, { round: true });
  s.disc(PAD + size / 2, y + size / 2, size / 2, d.avatar ? null : s.t.raised, s.t.edge, 2);
  const { name, tag } = d.person;
  if (big) {
    let at = x;
    if (tag) {
      const w = s.width(tag, 26, { weight: 600 });
      s.rect(x, y + 4, w + 28, 42, s.t.surface === s.t.bg ? s.t.raised : s.t.line);
      s.text(tag, x + 14, y + 34, { size: 26, weight: 600, color: s.t.body });
      at += w + 44;
    }
    if (d.person.title) s.text(d.person.title, at, y + 34, { size: 24, color: s.t.muted, max: RIGHT - at });
    const lone = !tag && !d.person.title;
    s.text(name, x - 2, y + (lone ? 94 : 124), { size: 80, min: 40, weight: 700, face: nameFace(name), max: RIGHT - x });
  } else {
    const w = s.text(name, x, y + 50, { size: 38, min: 26, weight: 700, face: nameFace(name), max: 620 });
    if (tag) s.text(tag, x + w + 18, y + 49, { size: 24, color: s.t.muted, max: RIGHT - x - w - 18 });
  }
  return y + size;
}

/** The one block in the accent colour: slanted, with survey lines. Its left edge runs from x to x + slant. */
export function plate(s, x, y, h, seed, slant = 104) {
  const { accent, on } = s.t, edge = [[x, y], [W, y], [W, y + h], [x + slant, y + h]];
  s.poly([[x - 38, y], [x - 16, y], [x - 16 + slant, y + h], [x - 38 + slant, y + h]], accent);
  s.poly(edge, accent);
  s.op(c => {
    c.save();
    c.beginPath(); edge.forEach(([a, b], i) => (i ? c.lineTo(a, b) : c.moveTo(a, b))); c.closePath(); c.clip();
    strokeContours(c, contourBand(seed + 40, x, y, W - x, h), on, 0.16, 1.1);
    c.restore();
  });
}

function heroNumber(s, y, h, seed, { label, value, badge, sub, img }) {
  const x = img ? 540 : 630, tx = x + 112;
  plate(s, x, y, h, seed);
  const on = s.t.on;
  s.text(label, tx - 44, y + 58, { size: 26, weight: 600, color: on });
  if (badge) {
    const w = s.width(badge, 28, { weight: 700, face: WIDE });
    s.rect(RIGHT - w - 28, y + 26, w + 28, 46, on);
    s.text(badge, RIGHT - w - 14, y + 59, { size: 28, weight: 700, face: nameFace(badge), color: s.t.accent });
  }
  let room = RIGHT - tx + 22;
  if (img) { // my aircraft beside a one- or two-digit number
    const [w, ih] = s.fit(img, value.length > 2 ? 215 : 300, 170, 1.7);
    s.image(img, W - 22 - w, y + 88 + (170 - ih) / 2, w, ih);
    room -= w - 6;
  }
  s.text(value, tx - 22, y + 190, { size: 136, min: 52, weight: 700, face: WIDE, color: on, max: room });
  if (sub) s.text(sub, tx + 4, y + h - 42, { size: 24, min: 20, weight: 500, color: on, max: RIGHT - tx - 4 });
}

export function hero(s, d, y, headline, number) {
  const h = 300;
  heroNumber(s, y, h, d.seed, number);
  const size = 44, lines = [], room = number.img ? 440 : 510;
  // Set once to count the lines, then centre the block on the plate.
  const dry = Object.create(s, { op: { value() {} }, words: { value: lines } });
  const last = dry.para(headline, 0, 0, room, { size, lh: 1.36, weight: 700, lines: 4, color: s.t.text, balance: true });
  s.para(headline, PAD, y + (h - last) / 2 + 14, room, { size, lh: 1.36, weight: 700, lines: 4, color: s.t.text, balance: true });
  return y + h;
}

export function section(s, y, title, note = '') {
  s.sections.push([title, y]);
  s.hair(PAD, y, RIGHT, y, s.t.edge, 1.5);
  const w = s.text(title, PAD, y + 50, { size: 32, weight: 700 });
  if (note) s.text(note, RIGHT, y + 48, { size: 21, min: 18, color: s.t.muted, align: 'right', max: INNER - w - 28 });
  return y + 82;
}

/** The page's terms in words any player knows. The figures themselves are never touched. */
const PLAIN = [['对位 K/D', 'K/D'], ['偏远距发射', '爱打远距离'], ['偏近距发射', '爱打近距离'], ['以命换机', '敢打也常被打下'], ['比多数人能活', '比多数人活得久'],
  ['高于中位数', '比一半玩家高'], ['低于中位数', '比一半玩家低'], ['等于中位数', '正好在中间']];
export const say = text => PLAIN.reduce((t, [a, b]) => t.split(a).join(b), text);

/** Mine above, everyone's below, both labelled on the bar itself. */
export function twin(s, x, y, w, { value, base, max, show, tone = null, thin = false }) {
  const len = v => Math.max(3, (w - 150) * Math.min(1, v / max));
  s.rect(x, y, len(value), 24, thin ? s.t.edge : tone || s.t.plate);
  s.text('本人 ' + show(value), x + len(value) + 12, y + 20, { size: 22, weight: 700, color: thin ? s.t.body : s.t.text });
  if (base == null) return;
  s.rect(x, y + 32, len(base), 14, s.t.edge);
  s.text('大家 ' + show(base), x + len(base) + 12, y + 47, { size: 21, color: s.t.body });
}

/** Everything a statistician asks for, in one place at the end. */
export function method(s, y, lines) {
  y += 26;
  s.text('怎么算的', PAD, y + 26, { size: 24, weight: 700, color: s.t.body });
  y += 60;
  for (const line of lines.filter(Boolean)) y = s.para(line, PAD, y, INNER, { size: 20, lh: 1.6, color: s.t.muted }) + 34;
  return y;
}
const about = (label, show, value, q) => (q ? `${label} ${show(q.lo).replace('%', '')}–${show(q.hi)}` : `${label} ${show(value)}`);

export const toneOf = (s, diff, n, min) => (diff?.significant && n >= min ? (diff.d > 0 ? s.t.pos : s.t.neg) : null);

export function picture(s, img, x, y, w, h) {
  if (!img) return;
  const [iw, ih] = s.fit(img, w, h);
  s.image(img, x + (w - iw) / 2, y + (h - ih) / 2, iw, ih);
}

// The site's address as a QR code: rows of modules, base 36. Fixed, because the address is.
const QR = '33:3x60f3z,20a7j9d,2vb3om5,2vbbq71,2vh8l7h,20i1001,3xbl6yn,8s074,2brwiao,1xr54o3,3fgfhv9,incw9m,2cc2022,pihdof,23efs9i,1vc3juq,3so3mtu,2s7386i,1j12gjp,2ypy3s1,1w5e5r4,1szzumf,3m8pdrt,1ou8lq8,2ipzoxf,hnjtl,3x1wi8u,20ido28,2vgze2h,2vpjdy4,2vgpp5l,20c8sao,3xi540i';
function code(s, x, y, size, link) {
  const [fixed, packed] = QR.split(':');
  const rows = link ? qr(link).map(row => row.map(Number).join(''))
    : packed.split(',').map(row => [...row].reduce((v, c) => v * 36n + BigInt(parseInt(c, 36)), 0n).toString(2).padStart(+fixed, '0'));
  const n = rows.length, m = Math.floor(2 * size / (n + 6)) / 2, at = Math.round((size - m * n) / 2);
  s.rect(x, y, size, size, [255, 255, 255]);
  rows.forEach((bits, r) => {
    for (const run of bits.matchAll(/1+/g)) s.rect(x + at + m * run.index, y + at + m * r, m * run[0].length, m, [17, 17, 17]);
  });
}

export function footer(s, d, y) {
  if (d.promo === false) return y + 72;
  y += 56;
  s.hair(PAD, y, RIGHT, y, s.t.edge, 1.5);
  brand(s, PAD - 2, y + 34, 60);
  const w = s.text('KOBE', PAD + 74, y + 76, { size: 38, weight: 700, face: WIDE });
  s.text(d.side || 'Air RB', PAD + 74 + w + 14, y + 76, { size: 24, color: s.t.muted });
  const q = d.link ? 184 : 156; // the code of a deep link has more modules
  code(s, RIGHT - q, y + 30, q, d.link);
  s.text(d.site, PAD, y + 134, { size: 22, weight: 500, color: s.t.text, max: INNER - q - 34 });
  const end = s.para(d.source, PAD, y + 170, INNER - q - 34, { size: 21, lh: 1.6, color: s.t.muted });
  if (d.linkText) s.text(d.linkText, RIGHT - q / 2, y + 30 + q + 28, { size: 20, color: s.t.muted, align: 'center' });
  return Math.max(end, y + 30 + q + (d.linkText ? 28 : 0)) + 48;
}

// ── Flight lines, shared by the match and the tournament maps ───────────────────────────────────
export function cross(s, x, y, r, color, w = 4) {
  s.op(c => {
    for (const [ink, lw] of [[s.t.bg, w + 5], [color, w]]) {
      c.strokeStyle = rgb(ink); c.lineWidth = lw; c.lineCap = 'round';
      c.beginPath(); c.moveTo(x - r, y - r); c.lineTo(x + r, y + r); c.moveTo(x + r, y - r); c.lineTo(x - r, y + r); c.stroke();
    }
    c.lineCap = 'butt';
  });
}

export const pointsOf = tracks => { const xs = [], zs = []; for (const a of tracks) for (let i = 0; i < a.tr.length; i += 5) { xs.push(a.tr[i + 1]); zs.push(a.tr[i + 2]); } return [xs, zs]; };

/** Push crowded marks apart inside a box; those with `fixed` keep their place. */
export function separate(spots, want, x, y, w, h, edge = 30) {
  for (let n = 0; n < 240; n++) {
    for (let i = 0; i < spots.length; i++) for (let j = i + 1; j < spots.length; j++) {
      const a = spots[i], b = spots[j], dx = b.bx - a.bx, dz = b.bz - a.bz, l = Math.hypot(dx, dz);
      if (l >= want) continue;
      const ux = l > 0.1 ? dx / l : Math.cos(i * 2.4), uz = l > 0.1 ? dz / l : Math.sin(i * 2.4), move = (want - l) / 4 + 0.2;
      if (!a.fixed) { a.bx -= ux * move; a.bz -= uz * move; }
      if (!b.fixed) { b.bx += ux * move; b.bz += uz * move; }
    }
    for (const p of spots) if (!p.fixed) { p.bx = Math.max(x + edge, Math.min(x + w - edge, p.bx)); p.bz = Math.max(y + edge, Math.min(y + h - edge, p.bz)); }
  }
}

// Six shades per side, none outside the side's own family. Neighbours on the map take turns, so they never look alike.
const SHADES = { ally: [null, [92, 158, 255], [126, 240, 200], [150, 146, 255], [60, 190, 160], [172, 226, 255]], enemy: [null, [255, 178, 92], [255, 112, 164], [240, 84, 70], [214, 128, 72], [255, 200, 172]] };
/** Gives every pilot `ink`. list: [{ foe, end: [x, z] }] with the place where each line ends. */
export function shade(t, list) {
  const cx = list.reduce((n, p) => n + p.end[0], 0) / (list.length || 1), cz = list.reduce((n, p) => n + p.end[1], 0) / (list.length || 1), turn = { ally: 0, enemy: 0 }, at = p => Math.atan2(p.end[1] - cz, p.end[0] - cx);
  for (const p of [...list].sort((a, b) => at(a) - at(b))) { const f = p.foe ? 'enemy' : 'ally'; p.ink = SHADES[f][turn[f]++ % 6] || t[f]; }
}
/** One line for each pilot, brighter and wider the later it is. list: [{ ink, lives: [{ tr }] }] */
export function flightLines(s, { X, Y, inMap }, list, width = 1) {
  inMap(c => {
    c.lineJoin = c.lineCap = 'round';
    c.strokeStyle = rgb(s.t.bg, 0.5); c.lineWidth = 6 * width;
    c.beginPath();
    for (const p of list) for (const { tr } of p.lives) for (let i = 0; i < tr.length; i += 5) (i ? c.lineTo(X(tr[i + 1]), Y(tr[i + 2])) : c.moveTo(X(tr[1]), Y(tr[2])));
    c.stroke();
    c.lineCap = 'butt';
    const PARTS = 8;
    for (const p of list) {
      const n = p.lives.reduce((m, a) => m + a.tr.length / 5 - 1, 0);
      let done = 0;
      for (const { tr } of p.lives) {
        const last = tr.length / 5 - 1;
        for (let i = 0; i < last;) {
          const part = Math.min(PARTS - 1, Math.floor(PARTS * (done + i) / n)), stop = Math.min(last, Math.max(i + 1, Math.ceil(n * (part + 1) / PARTS) - done));
          c.strokeStyle = rgb(p.ink, 0.3 + 0.7 * part / (PARTS - 1)); c.lineWidth = (2 + 1.4 * part / (PARTS - 1)) * width;
          c.beginPath(); c.moveTo(X(tr[5 * i + 1]), Y(tr[5 * i + 2]));
          while (i < stop) { i++; c.lineTo(X(tr[5 * i + 1]), Y(tr[5 * i + 2])); }
          c.stroke();
        }
        done += last;
      }
    }
  });
}
/** Names where the lines end: the nearest free place, with a leader when it is not right beside the mark.
 *  ends: [{ x, y, r, ink, words, more, hot }]; taken: boxes that are in use already. */
export function nameEnds(s, { x: x0, y: y0, w: bw, h: bh }, taken, ends, { size = 20, max = 176, edge = 14 } = {}) {
  const h = size + 10, free = (l, t, w) => l >= x0 + edge && l + w <= x0 + bw - edge && t >= y0 + edge && t + h <= y0 + bh - edge && !taken.some(b => l - 2 < b[0] + b[2] && l + w + 2 > b[0] && t - 2 < b[1] + b[3] && t + h + 2 > b[1]);
  for (const e of ends) taken.push([e.x - e.r, e.y - e.r, 2 * e.r, 2 * e.r]);
  for (const e of [...ends].sort((a, b) => (b.hot ? 1 : 0) - (a.hot ? 1 : 0) || a.y - b.y)) {
    const weight = e.hot ? 700 : 600, nw = Math.min(s.width(e.words, size, { weight }), max), mw = e.more ? s.width(e.more, size, { weight: 700 }) : 0, w = nw + mw + size * 0.8, from = e.r + 3;
    place: for (const r of [0, 14, 30, 48, 70, 94, 120, 148, 178, 210, 244, 280, 318].map(v => from + v)) for (let a = 0; a < 24; a++) {
      const v = (a % 2 ? -1 : 1) * Math.ceil(a / 2) * Math.PI / 12 + (e.x > x0 + bw * 0.72 ? Math.PI : 0), l = e.x + Math.cos(v) * r - w * (1 - Math.cos(v)) / 2, t = e.y + Math.sin(v) * r - h * (1 - Math.sin(v)) / 2;
      if (!free(l, t, w)) continue;
      taken.push([l, t, w, h]);
      if (r > from + 14) s.hair(e.x, e.y, Math.max(l, Math.min(l + w, e.x)), Math.max(t, Math.min(t + h, e.y)), e.hot ? s.t.mark : e.ink, 1.5, 0.8);
      s.rect(l, t, w, h, e.hot ? s.t.accent : s.t.bg, e.hot ? 1 : 0.84);
      const end = s.text(e.words, l + size * 0.4, t + size * 1.1, { size, weight, color: e.hot ? s.t.on : e.ink, max: nw + 1, min: size * 0.75 });
      if (e.more) s.text(e.more, l + size * 0.4 + end, t + size * 1.1, { size, weight: 700, color: e.hot ? s.t.on : s.t.text });
      break place;
    }
  }
}

/** How many of each side were still up: the first grows upwards, the second downwards, a dot for each loss with `mine`.
 *  fell: [{ t, foe, mine }] in order; sides: [[name, how many started], …]. */
export function strength(s, y, { fell, sides, t0, end }) {
  const x0 = PAD + 46, x1 = RIGHT - 130, h = 118, X = t => x0 + (x1 - x0) * (t - t0) / Math.max(1, end - t0), top = Math.max(...sides.map(x => x[1])), zero = y + 14 + h, dots = [];
  sides.forEach(([name, start], i) => {
    const foe = i === 1, ink = foe ? s.t.enemy : s.t.ally, Y = n => zero + (foe ? 1 : -1) * (3 + h * n / top), path = [[X(t0), Y(start)]];
    let n = start;
    for (const at of [...new Set([Math.round(top / 2), top])]) { s.hair(x0, Y(at), x1, Y(at), s.t.line, 1.5); s.text(String(at), x0 - 12, Y(at) + 7, { size: 20, color: s.t.muted, align: 'right' }); }
    for (const x of fell) if (x.foe === foe) { path.push([X(x.t), Y(n)]); n--; path.push([X(x.t), Y(n)]); if (x.mine) dots.push([X(x.t), Y(n + 0.5)]); }
    path.push([X(end), Y(n)]);
    s.poly([...path, [X(end), Y(0)], [X(t0), Y(0)]], ink, 0.2);
    s.op(c => { c.lineJoin = 'round'; c.strokeStyle = rgb(ink); c.lineWidth = 4; c.beginPath(); path.forEach(([x, z], j) => (j ? c.lineTo(x, z) : c.moveTo(x, z))); c.stroke(); });
    s.text(name, x0 + 16, zero + (foe ? 40 : -20), { size: 24, weight: 700, color: ink, max: 300 });
    s.text(`剩 ${n} 人`, RIGHT, zero + (foe ? 44 : -22), { size: 30, weight: 700, color: ink, align: 'right' });
  });
  for (const [x, z] of dots) s.disc(x, z, 7, s.t.plate, s.t.bg, 2.5);
  const span = end - t0, every = [30, 60, 120, 180, 300].find(v => span / v <= 9) || 600;
  for (let t = Math.ceil(t0 / every) * every; t <= end; t += every) s.text(mmss(t), X(t), zero + h + 36, { size: 20, color: s.t.muted, align: 'center' });
  return zero + h + 58;
}
/** One mark for each launch in the order they left: filled when it brought somebody down. */
export function pips(s, shots, x, y, per, step = 26, r = 9) {
  shots.forEach((shot, i) => s.disc(x + r + 3 + step * (i % per), y + step * Math.floor(i / per), shot.hit ? r : r - 1, shot.hit ? s.t.mark : null, shot.hit ? null : s.t.edge, 2.5));
}

// ── Missile rows, shared by the career and the aircraft image ───────────────────────────────────
function missiles(s, d, y, list, baseOf) {
  const any = list.some(x => d.art.weapon.get(x.mid)), tx = any ? PAD + 112 : PAD, bx = any ? 540 : 470;
  const rate = x => x.v[2] / x.v[10], avg = x => { const b = baseOf(x); return b && b[0] ? b[2] / b[0] : null; };
  const solid = list.filter(x => x.v[0] >= d.MIN_N), max = Math.max(0.05, ...(solid.length ? solid : list).flatMap(x => [rate(x), avg(x) || 0]));
  for (const x of list) {
    const n = x.v[0], b = baseOf(x), thin = n < d.MIN_N, diff = b && b[0] ? d.ui.rateDiff(x.v[2], x.v[10], b[2], b[0]) : null;
    if (any) picture(s, d.art.weapon.get(x.mid), PAD - 4, y - 4, 96, 96);
    s.text(x.name, tx, y + 32, { size: 28, weight: 700, max: bx - tx - 16, min: 22 });
    s.text(`${d.num(n)} 发打下 ${d.num(x.v[2])} 架`, tx, y + 66, { size: 22, color: s.t.body, max: bx - tx - 16, min: 18 });
    twin(s, bx, y + 14, 350 + (any ? 0 : 70), { value: rate(x), base: avg(x), max, show: d.pct, thin, tone: toneOf(s, diff, Math.min(n, b?.[0] || 0), d.MIN_N) });
    s.text(thin ? '发数太少' : !diff ? '' : !diff.significant ? '差不多' : diff.d > 0 ? '比大家准' : '不如大家', RIGHT, y + 46, { size: 24, weight: 700, align: 'right',
      color: thin ? s.t.muted : toneOf(s, diff, Math.min(n, b?.[0] || 0), d.MIN_N) || s.t.body });
    y += 98;
  }
  return y;
}
const missileNote = (d, list) => `导弹 ${list.map(x => about(x.name, d.pct, x.v[2] / x.v[10], d.ui.wilson(x.v[2], x.v[10]))).join('，')}。`;

function bestRows(s, d, y, rows, withCraft) {
  for (const r of rows) {
    const map = d.mapParts(r.map).name;
    s.text(String(r.k), PAD + 92, y + 62, { size: 64, weight: 700, face: WIDE, align: 'right' });
    s.text('杀', PAD + 102, y + 60, { size: 24, color: s.t.body });
    let w = s.text(map, PAD + 176, y + 34, { size: 28, weight: 700, max: 430 });
    if (r.k >= d.MULTI_KILL) {
      s.rect(PAD + 176 + w + 14, y + 8, 82, 34, s.t.plate);
      s.text('多杀局', PAD + 176 + w + 55, y + 32, { size: 21, weight: 700, color: s.t.onPlate, align: 'center' });
    }
    s.text(`${d.shortDate(r.ts)}${withCraft ? ' · ' + d.planeInfo(r.cid).name : ''}`, PAD + 176, y + 68, { size: 22, color: s.t.body, max: withCraft ? 350 : 560 });
    if (withCraft) picture(s, d.art.unit.get(d.planeInfo(r.cid).id), 590, y - 2, 176, 88);
    s.text(['失败', '平局', '胜利'][r.outcome], RIGHT, y + 34, { size: 26, weight: 700, align: 'right', color: [s.t.neg, s.t.muted, s.t.pos][r.outcome] });
    s.text(`${r.d ? '被打下 ' + r.d + ' 次' : '没有阵亡'} · 得分 ${d.num(r.score)}`, RIGHT, y + 68, { size: 22, color: s.t.body, align: 'right' });
    y += 100;
  }
  return y;
}

// ── 1 生涯概览 ──────────────────────────────────────────────────────────────────────────────────
const f2 = v => v.toFixed(2);
/** Interval of a rate, a ratio or a per-match mean; the same error terms as the page's version comparison. */
export function spread(d, field, a, rows) {
  if (!a.n) return null;
  if (field === 'wr') return d.ui.wilson(a.w, a.w + a.l);
  if (field === 'survive') return d.ui.wilson(Math.max(0, a.n - a.d), a.n);
  if (field === 'pure') {
    const e = 1.96 * Math.sqrt(1 / Math.max(0.5, a.k) + 1 / Math.max(0.5, a.dp));
    return { p: a.pure, lo: a.pure * Math.exp(-e), hi: a.pure * Math.exp(e) };
  }
  if (rows.length < 2) return null;
  const e = 1.96 * Math.sqrt(rows.reduce((x, r) => x + (r.k - a.kr) ** 2, 0) / (rows.length - 1) / rows.length);
  return { p: a.kr, lo: Math.max(0, a.kr - e), hi: a.kr + e };
}

/** What these two images can hold: key, name in the dialog, part of the usual image. */
export const PARTS = {
  career: [['record', '战绩', 1], ['totals', '累计', 1], ['planes', '飞机', 1], ['arms', '导弹', 1], ['maps', '地图', 1], ['recent', '最近几局', 1], ['best', '最佳一局', 1], ['method', '怎么算的', 1]],
  plane: [['versus', '和大家比', 1], ['totals', '累计', 1], ['arms', '导弹', 1], ['maps', '地图', 1], ['best', '最好的几局', 1], ['method', '怎么算的', 1]],
};

/** Sums and bests over the matches, all from the scoreboards. */
function totals(s, d, y, rows) {
  const sum = k => rows.reduce((n, r) => n + (r[k] || 0), 0), hours = sum('ms') / 3600000, most = k => Math.max(0, ...rows.map(r => r[k] || 0));
  let run = 0, wins = 0; // matches won one after the other, oldest first
  for (const r of [...rows].sort((a, b) => a.ts - b.ts)) { run = r.outcome === 2 ? run + 1 : 0; wins = Math.max(wins, run); }
  const cells = [['打下真人', d.num(sum('k')) + ' 架'], ['存活时间', hours < 1 ? Math.round(hours * 60) + ' 分钟' : hours < 10 ? hours.toFixed(1) + ' 小时' : d.num(Math.round(hours)) + ' 小时'], ['发射导弹', d.num(sum('f')) + ' 发'], ['躲开导弹', d.num(sum('e')) + ' 发'],
    ['最长连胜', wins + ' 局'], ['一局最高分', d.num(most('score'))], ['没有阵亡', d.num(rows.filter(r => !r.d).length) + ' 局'], ['打掉 AI 和地面', d.num(sum('ai') + sum('ground') + sum('sea'))]], cw = INNER / 4;
  cells.forEach(([label, v], i) => {
    const x = PAD + cw * (i % 4), at = y + 104 * Math.floor(i / 4);
    s.text(label, x, at + 24, { size: 22, color: s.t.muted });
    s.text(v, x - 1, at + 70, { size: 36, min: 24, weight: 700, face: /[\u4e00-\u9fff]/.test(v) ? SANS : WIDE, max: cw - 16 });
  });
  return y + 204;
}
/** Where the matches were flown, and how often they were won. */
function mapRows(s, d, y, all, a) {
  const by = new Map();
  for (const r of all) { const k = d.mapParts(r.map).name; if (!by.has(k)) by.set(k, []); by.get(k).push(r); }
  const maps = [...by].map(([name, rows]) => ({ name, ...d.aggregate(rows) })).sort((x, z) => z.n - x.n).slice(0, 5);
  const good = maps.filter(m => { const rest = [a.w - m.w, a.w + a.l - m.w - m.l], q = d.ui.rateDiff(m.w, m.w + m.l, ...rest); return m.n >= d.MIN_N && q?.significant && q.d > 0 && q.minN >= d.MIN_N; });
  y = section(s, y + 12, good.length ? '擅长的地图' : '常飞的地图', good.length ? good.map(m => m.name).join('、') + '赢得明显更多' : maps.some(m => m.n < d.MIN_N) ? '灰色的局数还少，先当参考' : '');
  for (const m of maps) {
    const q = d.ui.wilson(m.w, m.w + m.l), few = m.n < d.MIN_N, win = good.includes(m);
    s.text(m.name, PAD, y + 32, { size: 26, weight: 500, max: 330, min: 21 });
    s.rect(420, y + 12, 330, 22, s.t.surface);
    if (q) s.rect(420, y + 12, Math.max(3, 330 * q.p), 22, few ? s.t.edge : win ? s.t.pos : s.t.plate);
    s.text(q ? `赢 ${d.pct(q.p)}` : '—', 772, y + 32, { size: 26, weight: 700, color: few ? s.t.muted : s.t.text });
    s.text(`${m.w} 胜 ${m.l} 负`, RIGHT, y + 32, { size: 24, color: s.t.body, align: 'right' });
    y += 62;
  }
  return y;
}

export const topMatch = rows => [...rows].sort((p, q) => q.k - p.k || q.score - p.score)[0];

export const career = d => s => {
  const { a, c } = d;
  topline(s, d, '生涯概览');
  let y = identity(s, d, 124, true) + 44;
  const n = d.rating;
  y = hero(s, d, y, runsOf(d.title, s.t.text, s.t.text), a.n < d.MIN_N || !n
    ? { label: '收录的局数', value: d.num(a.n), sub: '局数太少，先不打分' }
    : { label: '综合战力评分', value: n.score.toFixed(1), badge: n.grade, sub: n.top > 50 ? `比${d.who === '全服' ? d.who : ' TSS 里'} ${(100 - n.top).toFixed(2)}% 的人高` : `${d.num(n.of)} 人里排前 ${n.top < 0.01 ? '0.01' : n.top.toFixed(2)}%` });

  // Record
  const notes = [];
  y += 40; // each block starts with its own rule; this is the room under the headline
  if (d.on('record')) {
    y = section(s, y + 12, '战绩', `越靠右，${d.who}排得越前`);
    const draws = a.n - a.w - a.l;
    const w0 = s.text(d.num(a.n), PAD, y + 56, { size: 68, weight: 700, face: WIDE });
    s.text('局', PAD + w0 + 10, y + 54, { size: 28, color: s.t.body });
    s.text(`${d.num(a.w)} 胜  ${d.num(a.l)} 负${draws ? '  ' + d.num(draws) + ' 平' : ''}`, RIGHT, y + 54, { size: 28, weight: 500, align: 'right' });
    let x = PAD;
    const parts = [[a.w, s.t.pos], [draws, s.t.edge], [a.l, s.t.neg]].filter(p => p[0]), free = INNER - 4 * (parts.length - 1);
    for (const [v, color] of parts) { const w = free * v / a.n; s.rect(x, y + 80, w, 14, color); x += w + 4; }
    y += 138;

    const RX = 452, RW = RIGHT - RX, thin = a.n < d.MIN_N;
    // The ruler gives the top tenth more room than its share: median at 45 %, top 10 % at 76 %, top 1 % at 95 %.
    const rung = p => RX + RW * (p <= 50 ? p * 0.9 : p <= 90 ? 45 + (p - 50) * 0.775 : p <= 99 ? 76 + (p - 90) * 19 / 9 : 95 + (p - 99) * 5) / 100;
    if (c) [['普通玩家', 50], ['前 10%', 90], ['前 1%', 99]].forEach(([label, p]) => s.text(label, rung(p), y + 4, { size: 20, color: s.t.muted, align: 'center' }));
    y += 14;
    const metric = (label, field, show, sub) => {
      const st = d.standing(c, field, a[field], a.n), q = spread(d, field, a, d.rows);
      s.text(label, PAD, y + 38, { size: 26, weight: 500, color: s.t.body });
      s.text(sub, PAD, y + 72, { size: 21, min: 19, color: s.t.muted, max: 236 });
      s.text(show(a[field]), RX - 36, y + 56, { size: 50, weight: 700, face: WIDE, align: 'right', color: thin ? s.t.muted : s.t.text });
      if (st) {
        const pos = v => rung(d.standing(c, field, v, a.n).pos), at = y + 16;
        for (const p of [50, 90, 99]) s.hair(rung(p), y + 8, rung(p), y + 40, s.t.edge, 2);
        s.hair(RX, y + 24, RIGHT, y + 24, s.t.edge, 2);
        const ink = thin ? s.t.muted : s.t.text, dot = pos(a[field]);
        s.op(k => { k.strokeStyle = rgb(ink); k.lineWidth = 8; k.beginPath(); k.moveTo(RX, at + 8); k.lineTo(dot, at + 8); k.stroke(); });
        s.disc(dot, y + 24, 11, ink, s.t.bg, 3);
        s.text(thin ? '局数太少，先当参考' : say(st.label), RX, y + 72, { size: 23, weight: 700, color: ink });
        s.text('普通玩家 ' + show(st.med), RIGHT, y + 72, { size: 22, color: s.t.body, align: 'right' });
      }
      notes.push(about(label, show, a[field], q));
      y += 104;
    };
    const tenth = v => `10 局里大约 ${Math.round(10 * v)} 局`;
    metric('胜率', 'wr', d.pct, tenth(a.wr));
    metric('K/D', 'pure', f2, a.dp ? `被打下 1 次换 ${a.pure.toFixed(1)} 架` : `打下 ${d.num(a.k)} 架`);
    metric('每局击杀', 'kr', f2, `一局最多 ${a.max} 杀`);
    metric('活到最后', 'survive', d.pct, tenth(a.survive));
  }
  if (d.on('totals')) y = totals(s, d, section(s, y + 12, '累计'), d.rows) + 12;

  // Aircraft
  const planes = d.on('planes') ? d.planes.slice(0, 4) : [];
  if (planes.length) y = section(s, y + 12, '最常开的飞机', `一共开过 ${d.planes.length} 种`);
  const pics = planes.some(p => d.art.unit.get(p.id)), lead = d.art.unit.get(planes[0]?.id);
  planes.forEach((p, i) => {
    const wide = i === 0 && lead?.naturalWidth > 1000, h = wide ? 264 : 124;
    const pw = !pics ? 0 : wide ? 500 : 236, tx = PAD + (pics ? pw + 28 : 0), mid = y + h / 2 - 8;
    if (pics) picture(s, d.art.unit.get(p.id), PAD, y, pw, h - 8);
    const [head, tail] = splitCraft(p.name), low = p.n < d.MIN_N;
    const col = wide ? RIGHT : 640;
    s.text(head, tx, wide ? y + 58 : mid - 8, { size: wide ? 46 : 32, min: 20, weight: 700, face: nameFace(head), max: col - tx - 16 });
    s.text([tail, `${d.num(p.n)} 局`].filter(Boolean).join(' · '), tx, wide ? y + 96 : mid + 28, { size: 22, color: s.t.body, max: col - tx - 16 });
    const wx = wide ? tx : 640, wy = wide ? y + 150 : mid - 14, cw = (RIGHT - wx) / 3;
    if (low) s.text('局数少，先当参考', RIGHT, wy + 74, { size: 19, color: s.t.muted, align: 'right' });
    [['胜率', d.pct(p.wr)], ['K/D', f2(p.pure)], ['每局击杀', f2(p.kr)]].forEach(([label, value], j) => {
      const at = RIGHT - cw * (2 - j);
      s.text(label, at, wy, { size: 21, color: s.t.muted, align: 'right' });
      s.text(value, at, wy + 40, { size: 30, weight: 700, face: WIDE, color: low ? s.t.muted : s.t.text, align: 'right', max: cw - 8, min: 22 });
    });
    y += h;
  });

  // Missiles
  const arms = d.on('arms') ? d.arms.filter(x => x.v[0] >= 1).slice(0, 4) : [];
  if (arms.length) {
    y = section(s, y + 24, '导弹打得准不准', '每发打下一个真人的机会');
    y = missiles(s, d, y, arms, x => d.siteStats?.by.get(x.mid));
  }
  if (d.on('maps')) y = mapRows(s, d, y, d.rows, a) + 12;

  // Recent form
  const recent = d.rows.slice(0, 20).reverse();
  if (recent.length > 1 && d.on('recent')) {
    y = section(s, y + 12, `最近 ${recent.length} 局`, '越往右越新，数字是打下的真人');
    const top = Math.max(4, ...recent.map(r => r.k)), bh = 150, step = INNER / recent.length, bw = Math.min(36, step - 12);
    s.hair(PAD, y + bh + 24, RIGHT, y + bh + 24, s.t.edge, 2);
    recent.forEach((r, i) => {
      const cx = PAD + step * (i + 0.5), hh = bh * r.k / top, color = [s.t.neg, s.t.muted, s.t.pos][r.outcome];
      if (r.k) s.rect(cx - bw / 2, y + 22 + bh - hh, bw, hh, r.outcome === 2 ? s.t.plate : s.t.edge);
      s.text(String(r.k), cx, y + 14 + bh - hh, { size: 22, weight: 600, align: 'center', color: r.k ? s.t.text : s.t.muted });
      s.text(['负', '平', '胜'][r.outcome], cx, y + bh + 58, { size: 22, weight: 700, align: 'center', color });
    });
    y += bh + 84;
  }

  // Best match
  const best = topMatch(d.rows), multi = d.rows.filter(r => r.k >= d.MULTI_KILL).length;
  if (best && d.on('best')) {
    y = section(s, y + 12, '最佳一局', multi ? `一局打下 ${d.MULTI_KILL} 个以上的有 ${d.num(multi)} 局` : '');
    y = bestRows(s, d, y, [best], true);
  }
  if (!d.on('method')) return footer(s, d, y);
  y = method(s, y, [
    notes.length || arms.length ? '95% 区间：' + (notes.length ? notes.join('，') + '。' : '') + (arms.length ? missileNote(d, arms) : '') : '',
    'K/D 只算真人。' + (n && a.n >= d.MIN_N ? '评分：存活 20、K/D 25、每局击杀 25、胜率 20、导弹 10。' : '') + (c ? `普通玩家 = ${d.who.trim()} ${d.num(c.count)} 人的中位数。` : ''),
  ]);
  return footer(s, d, y - 40);
};

// ── 2 单个载具 ──────────────────────────────────────────────────────────────────────────────────
/** Mine against the site's mean for the same aircraft. site: [n, k, d, dp, w, l, fired, evaded, ms]. */
export function versus(d, p, b) {
  const mine = [
    ['胜率', 'wr', d.pct, p.wr, b && b[4] / Math.max(1, b[4] + b[5])],
    ['K/D', 'pure', f2, p.pure, b && b[1] / Math.max(1, b[3])],
    ['每局击杀', 'kr', f2, p.kr, b && b[1] / b[0]],
    ['活到最后', 'survive', d.pct, p.survive, b && Math.max(0, 1 - b[2] / b[0])],
  ];
  return mine.map(([label, field, show, value, base]) => {
    const q = spread(d, field, p, p.rows), minN = Math.min(p.n, b?.[0] || 0);
    let diff = null;
    if (b && q) {
      const sure = field === 'wr' ? d.ui.rateDiff(p.w, p.w + p.l, b[4], b[4] + b[5])
        : field === 'survive' ? d.ui.rateDiff(Math.max(0, p.n - p.d), p.n, Math.max(0, b[0] - b[2]), b[0])
          : { significant: base < q.lo || base > q.hi };
      diff = { d: value - base, significant: !!sure?.significant };
    }
    return { label, field, show, value, base, q, diff, ok: minN >= d.MIN_N };
  });
}

export function planeHeadline(d, p, list) {
  const [head] = splitCraft(p.name);
  if (p.n < d.MIN_N) return `${head} 只收录到 ${p.n} 局，成绩先当参考`;
  if (!list[0].diff) return `${head} 飞了 ${d.num(p.n)} 局，一局最多 ${p.max} 杀`;
  const names = way => list.filter(x => x.ok && x.diff?.significant && Math.sign(x.diff.d) === way).map(x => x.label);
  const up = names(1), down = names(-1);
  if (up.length === list.length) return '四项成绩都比开同款的玩家高';
  if (up.length && down.length) return `${up.join('、')}比开同款的玩家高，${down.join('、')}低一些`;
  if (up.length) return `${up.join('、')}比开同款的玩家高`;
  if (down.length) return `${down.join('、')}比开同款的玩家低`;
  return '和开同款的玩家差不多';
}

export const plane = d => s => {
  const { p } = d, img = d.art.unit.get(p.id), hd = img?.naturalWidth > 1000, low = p.n < d.MIN_N;
  topline(s, d, '载具战绩');
  let y = identity(s, d, 112, false) + 40;
  const [head, tail] = splitCraft(p.name), list = versus(d, p, d.base);
  const br = p.ranks.length > 1 ? d.br(p.ranks[0]) + '–' + d.br(p.ranks.at(-1)) : d.br(p.ranks[0]);
  s.text(head, PAD - 4, y + 96, { size: 112, min: 60, weight: 700, face: nameFace(head), max: INNER });
  s.text([tail, 'BR ' + br].filter(Boolean).join(' · '), PAD, y + 146, { size: 30, weight: 500, color: s.t.body, max: INNER });
  y += 176;
  const line = planeHeadline(d, p, list);
  if (hd) {
    // The aircraft itself is the picture: full width, nose over the accent block.
    plate(s, 470, y + 34, 400, d.seed, 140);
    s.image(img, 0, y - 30, W, W * img.naturalHeight / img.naturalWidth);
    y += 34 + 400 + 76;
    y = s.para(line, PAD, y + 34, INNER, { size: 44, lh: 1.36, weight: 700, color: s.t.text, lines: 2 }) + 30;
  } else {
    const h = 260;
    plate(s, 600, y, h, d.seed, 90);
    if (img) { const [w, ih] = s.fit(img, 340, 200, 1.5); s.image(img, 700 + (W - 24 - 700 - w) / 2, y + (h - ih) / 2, w, ih); }
    else {
      s.text('一局最多击杀', 672, y + 62, { size: 26, weight: 600, color: s.t.on });
      s.text(String(p.max), 696, y + 196, { size: 136, weight: 700, face: WIDE, color: s.t.on });
    }
    s.para(line, PAD, y + 80, 500, { size: 44, lh: 1.36, weight: 700, color: s.t.text, lines: 4, balance: true });
    y += h + 20;
  }
  // Four figures that survive a thumbnail
  const cells = [['飞了几局', d.num(p.n)], ['胜率', d.pct(p.wr)], ['K/D', f2(p.pure)], ['每局击杀', f2(p.kr)]], cw = INNER / 4;
  s.rect(PAD, y + 20, INNER, 150, s.t.surface);
  let big = 60;
  while (big > 36 && cells.some(([, v]) => s.width(v, big, { weight: 700, face: WIDE }) > cw - 40)) big--;
  cells.forEach(([label, v], i) => {
    s.text(label, PAD + cw * i + 24, y + 62, { size: 24, color: s.t.body });
    s.text(v, PAD + cw * i + 23, y + 130, { size: big, weight: 700, face: WIDE, max: cw - 40, color: low && i ? s.t.muted : s.t.text });
    if (i) s.hair(PAD + cw * i, y + 44, PAD + cw * i, y + 146, s.t.edge, 2);
  });
  y += 170;

  y += 32;
  if (d.on('versus')) y = section(s, y + 12, `和开 ${head} 的玩家比`, d.base ? `大家 = ${d.siteLabel}里 ${d.num(d.base[0])} 次出击的平均` : `${d.siteLabel}还没有这架飞机的平均`);
  if (d.on('versus')) for (const x of list) {
    const max = x.field === 'wr' || x.field === 'survive' ? 1 : Math.max(x.value, x.base || 0) || 1;
    const tone = toneOf(s, x.diff, x.ok ? d.MIN_N : 0, d.MIN_N);
    s.text(x.label, PAD, y + 40, { size: 28, weight: 700 });
    twin(s, 230, y + 10, 640, { value: x.value, base: x.base, max, show: x.show, tone, thin: low });
    s.text(low ? '先当参考' : x.base == null ? '' : !x.diff?.significant ? '差不多' : x.diff.d > 0 ? '更高' : '更低', RIGHT, y + 42, { size: 28, weight: 700, align: 'right', color: low ? s.t.muted : tone || s.t.body });
    y += 82;
  }
  y += 14;
  if (d.on('totals')) y = totals(s, d, section(s, y + 12, '累计'), p.rows) + 12;

  const arms = d.on('arms') ? d.arms.filter(x => x.v[0] >= 1).slice(0, 4) : [];
  if (arms.length) {
    y = section(s, y + 12, '用它打的导弹准不准', '每发打下一个真人的机会');
    y = missiles(s, d, y, arms, x => d.siteStats?.pair?.get(p.id + '|' + x.mid));
  }

  if (d.on('maps')) y = mapRows(s, d, y, p.rows, p);

  const best = [...p.rows].sort((x, z) => z.k - x.k || z.score - x.score).slice(0, 3);
  if (d.on('best')) y = bestRows(s, d, section(s, y + 24, best.length > 1 ? '最好的几局' : '最好的一局'), best, false);
  if (!d.on('method')) return footer(s, d, y);
  y = method(s, y, [
    '95% 区间：' + list.map(x => about(x.label, x.show, x.value, x.q)).join('，') + '。' + (arms.length ? missileNote(d, arms) : ''),
    'K/D 只算真人。',
  ]);
  return footer(s, d, y - 40);
};
