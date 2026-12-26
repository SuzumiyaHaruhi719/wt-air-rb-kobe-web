// The single-match image: where I flew, what I hit and when. Tracks come from the public replay (share-track.js);
// launches, hits and distances are the page's own 发射与击杀明细 verdicts.
import { W, PAD, INNER, WIDE, nameFace, mix, rgb } from './share-sheet.js?v=ia-2';
import { alike, arm, arsenal, paced } from './share-track.js?v=ia-1';
import { topline, identity, hero, section, footer, picture, splitCraft, km, mmss, spoken, cross, pointsOf, separate, shade, flightLines, nameEnds, strength, pips } from './share-views.js?v=ia-2';

const RIGHT = W - PAD;
const brief = label => splitCraft(label)[0].replace(' Golden Eagle', ' GE');
export const nick = s => String(s || '').normalize('NFC').replace(/^\[[^\]]*\]\s*/, '').trim().toLowerCase();

/** Join track, launch log and scoreboard into one list of events. */
export function story(d) {
  const { track, me, people } = d, own = nick(d.replayName);
  if (!track) return null;
  const lives = track.air.filter(a => a.me).map(a => ({ ...a, tr: paced(a.tr) }));
  if (!lives.length) return null;
  const log = track.fires.players.find(p => nick(p.name) === own) || { fires: [], kills: [], deaths: [] };
  const person = name => people.find(p => nick(p.name) === nick(name)) || null;
  const used = new Set();
  const take = (list, name, t) => {
    const hit = list.find(f => !used.has(f) && f.v && !f.v[2] && nick(f.v[0]) === nick(name) && f.t <= t + 0.3);
    if (hit) used.add(hit);
    return hit;
  };
  const mine = track.kills.filter(k => nick(k.by) === own && nick(k.victim) !== own);
  const kills = mine.filter(k => k.victim).sort((a, b) => a.t - b.t).map((k, i) => {
    const shot = take(log.fires, k.victim, k.t), gun = shot ? null : take(log.kills, k.victim, k.t);
    return { no: i + 1, t: k.t, w: arm(shot?.w || gun?.w || k.w), km: shot?.km ?? gun?.km ?? null, shot: !!shot, victim: k.victim, craft: k.name, who: person(k.victim), at: k.at, from: k.from };
  });
  const end = track.kills.filter(k => nick(k.victim) === own).at(-1);
  const last = lives.at(-1), tail = last.tr.slice(-5);
  const death = end ? { t: end.t, by: end.by, w: arm(end.w), km: log.deaths.at(-1)?.km ?? null, who: person(end.by), at: end.at || [tail[1], tail[2], tail[3]] }
    : last.dead || me.d ? { t: tail[0], by: '', at: [tail[1], tail[2], tail[3]] } : null;

  const arms = arsenal(log.fires, kills, track.kills);
  for (const k of kills) k.w = arms.find(x => x.w === k.w)?.w || arms.find(x => alike(x.w, k.w))?.w || k.w; // one label for one weapon

  // Rounds the other side launched while their radar had picked me, except the one that got me.
  const color = lives[0].color, aimed = track.fires.players.filter(p => p.side && p.side !== color)
    .flatMap(p => p.fires.filter(f => !f.v && f.tg && !f.tg[2] && nick(f.tg[0]) === own).map(f => ({ t: f.t, w: arm(f.w), cm: f.cm, by: p.name, craft: p.crafts[0] || '' })));
  if (end && !track.fires.players.some(p => nick(p.name) === nick(end.by) && p.fires.some(f => f.v && nick(f.v[0]) === own))) {
    const fatal = aimed.filter(f => nick(f.by) === nick(end.by) && alike(f.w, end.w) && f.t < end.t).sort((a, b) => (a.cm ?? 1e9) - (b.cm ?? 1e9))[0];
    if (fatal) aimed.splice(aimed.indexOf(fatal), 1);
  }
  const threats = [];
  for (const f of aimed) {
    let row = threats.find(x => nick(x.by) === nick(f.by));
    if (!row) threats.push(row = { by: f.by, craft: f.craft, who: person(f.by), n: 0, near: null, arms: new Map() });
    row.n++;
    row.arms.set(f.w, (row.arms.get(f.w) || 0) + 1);
    if (f.cm != null && (row.near == null || f.cm < row.near)) row.near = f.cm;
  }
  threats.sort((a, b) => b.n - a.n || (a.near ?? 1e9) - (b.near ?? 1e9));

  // Who went down when, on both sides: the kill messages, and aircraft that were lost without one.
  const fell = [];
  for (const k of track.kills) {
    const a = k.victim && track.air.find(x => nick(x.pilot) === nick(k.victim));
    if (a) fell.push({ t: k.t, foe: a.color !== color, mine: nick(k.by) === own && nick(k.victim) !== own, by: k.by, name: nick(k.victim) });
  }
  for (const a of track.air) if (a.dead && !fell.some(x => x.name === nick(a.pilot) && Math.abs(x.t - a.tr.at(-5)) < 1.5)) fell.push({ t: a.tr.at(-5), foe: a.color !== color, mine: false, by: '', name: nick(a.pilot) });
  fell.sort((a, b) => a.t - b.t);
  const [us, them] = me.side === 1 ? d.totals : [d.totals[1], d.totals[0]];
  // Counting heads needs one life each and the same losses in the replay and on the scoreboard.
  const counted = people.every(p => p.d <= 1) && fell.filter(x => !x.foe).length === us.d && fell.filter(x => x.foe).length === them.d;
  return { lives, kills, ai: mine.length - kills.length, arms, fired: log.fires.length, death, t0: lives[0].tr[0], t1: tail[0], color, threats, aimed, fell, counted, us, them };
}

export function matchHeadline(d, st) {
  const { me, people } = d, k = me.k;
  const alive = !me.d;
  if (!k) return `这局没有打下人：${me.f ? '发射 ' + me.f + ' 发' : '没有发射导弹'}${me.e ? '，躲开 ' + me.e + ' 发' : ''}，${alive ? '活到最后' : '存活 ' + d.clock(me.ms)}`;
  const most = Math.max(...people.map(p => p.k)), ties = people.filter(p => p.k === most).length;
  const span = st?.kills.length === k && k > 1 ? st.kills.at(-1).t - st.kills[0].t : null;
  const far = Math.max(0, ...(st?.kills || []).filter(x => x.shot && x.km != null).map(x => x.km));
  const parts = [span == null ? `打下 ${k} 架` : `${spoken(span)}内打下 ${k} 架`];
  if (k === most) parts.push(ties > 1 ? '全场并列最多' : '全场最多');
  if (far >= 1000) parts.push(`最远隔着 ${km(far)}`);
  if (alive) parts.push('活到最后');
  const place = people.filter(p => p.side === me.side && p.score > me.score).length + 1;
  if (parts.length < 3 && place <= 3) parts.push(`得分本队第 ${place}`);
  return parts.join('，');
}

// ── Map ─────────────────────────────────────────────────────────────────────────────────────────
function badge(s, x, y, no, r = 21) {
  s.disc(x, y, r, s.t.plate, s.t.bg, 4);
  const size = r * (no > 9 ? 0.96 : 1.2); // two digits have to stay inside the disc
  s.text(String(no), x, y + size * 0.35, { size, weight: 700, face: WIDE, color: s.t.onPlate, align: 'center' });
}
/** World rectangle around some points: with a margin, never wider than the map, never closer than `least` of it. */
function around(xs, zs, base, aspect, least, room = 1.24) {
  const lo = [Math.min(...xs), Math.min(...zs)], hi = [Math.max(...xs), Math.max(...zs)];
  const full = base ? base.bounds[2] - base.bounds[0] : 0;
  let w = Math.max((hi[0] - lo[0]) * room, (hi[1] - lo[1]) * room * aspect, full ? full * least : 20000);
  if (full) w = Math.min(w, full * Math.max(1, aspect)); // the whole height of the map always fits
  const h = w / aspect, mid = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2];
  if (base) {
    const [x0, z0, x1, z1] = base.bounds, keep = (m, a, b, len) => (len >= b - a ? (a + b) / 2 : Math.min(b - len / 2, Math.max(a + len / 2, m)));
    mid[0] = keep(mid[0], x0, x1, w);
    mid[1] = keep(mid[1], z0, z1, h);
  }
  return { x0: mid[0] - w / 2, z1: mid[1] + h / 2, w, h };
}
/** The ground of a map, its grid and runways, and the helpers that find room for marks and words on it. */
function terrainMap(s, st, base, y, H, view) {
  const k = W / view.w, X = x => (x - view.x0) * k, Y = z => y + (view.z1 - z) * k, taken = [];
  const free = (l, t, w, h) => l >= 14 && l + w <= W - 14 && t >= y + 14 && t + h <= y + H - 14 && !taken.some(b => l < b[0] + b[2] && l + w > b[0] && t < b[1] + b[3] && t + h > b[1]);
  const inMap = fn => s.op(c => { c.save(); c.beginPath(); c.rect(0, y, W, H); c.clip(); fn(c); c.restore(); });

  // The tactical map's picture, drained of colour and evened out in brightness, under our own grid
  inMap(c => {
    c.fillStyle = rgb(s.t.surface);
    c.fillRect(0, y, W, H);
    if (!base) return;
    const [x0, z0, x1, z1] = base.bounds;
    c.imageSmoothingQuality = 'high';
    c.drawImage(base.image, X(x0), Y(z1), (x1 - x0) * k, (z1 - z0) * k);
    c.globalCompositeOperation = 'saturation';
    c.fillStyle = 'rgb(128,128,128)';
    c.globalAlpha = 0.72;
    c.fillRect(0, y, W, H);
    c.globalCompositeOperation = 'source-over';
    c.globalAlpha = Math.min(0.8, Math.max(0.3, 1 - 42 / (base.lum || 78)));
    c.fillStyle = rgb(s.t.bg);
    c.fillRect(0, y, W, H);
  });
  const step = view.w > 90000 ? 20000 : 10000;
  inMap(c => {
    c.strokeStyle = rgb(s.t.text, 0.1);
    c.lineWidth = 1;
    c.beginPath();
    for (let x = Math.ceil(view.x0 / step) * step; x < view.x0 + view.w; x += step) { c.moveTo(X(x), y); c.lineTo(X(x), y + H); }
    for (let z = Math.ceil((view.z1 - view.h) / step) * step; z < view.z1; z += step) { c.moveTo(0, Y(z)); c.lineTo(W, Y(z)); }
    c.stroke();
  });
  // Runways, in the colour of the side that starts there
  const side = st.color === 'Red' ? 2 : 1;
  if (base?.layout) inMap(c => {
    for (const [t, x1, z1, x2, z2] of base.layout.af) {
      for (const [ink, w] of [[s.t.bg, 13], [t === side ? s.t.ally : s.t.enemy, 7]]) {
        c.strokeStyle = rgb(ink); c.lineWidth = w; c.beginPath(); c.moveTo(X(x1), Y(z1)); c.lineTo(X(x2), Y(z2)); c.stroke();
      }
    }
  });
  /** One grid square as the scale, at the right end of the strip under the map. */
  const scale = ky => {
    const bar = step * k;
    s.op(c => { c.strokeStyle = rgb(s.t.text); c.lineWidth = 2.5; c.beginPath(); c.moveTo(RIGHT - bar, ky - 14); c.lineTo(RIGHT - bar, ky - 2); c.lineTo(RIGHT, ky - 2); c.lineTo(RIGHT, ky - 14); c.stroke(); });
    s.text(step / 1000 + ' km', RIGHT - bar - 12, ky, { size: 21, color: s.t.body, align: 'right' });
  };
  return { X, Y, taken, free, inMap, scale };
}

/** My line: dark casing, then colour by height, with chevrons for the direction. Returns the height ramp. */
function ownTrack(s, st, { X, Y, inMap }) {
  let top = 1000;
  for (const a of st.lives) for (let i = 3; i < a.tr.length; i += 5) top = Math.max(top, a.tr[i]);
  top = Math.ceil(top / 1000) * 1000;
  const low = mix(s.t.mark, [96, 96, 96], 0.78), tint = v => mix(low, s.t.mark, Math.round(10 * Math.max(0, Math.min(1, v / top))) / 10);
  inMap(c => {
    c.lineJoin = c.lineCap = 'round';
    c.strokeStyle = rgb(s.t.bg, 0.85); c.lineWidth = 12;
    c.beginPath();
    for (const a of st.lives) for (let i = 0; i < a.tr.length; i += 5) (i ? c.lineTo(X(a.tr[i + 1]), Y(a.tr[i + 2])) : c.moveTo(X(a.tr[1]), Y(a.tr[2])));
    c.stroke();
    c.lineWidth = 6;
    for (const a of st.lives) {
      const q = a.tr;
      for (let i = 0; i + 5 < q.length;) {
        const ink = rgb(tint(q[i + 3]));
        c.strokeStyle = ink;
        c.beginPath(); c.moveTo(X(q[i + 1]), Y(q[i + 2]));
        do { i += 5; c.lineTo(X(q[i + 1]), Y(q[i + 2])); } while (i + 5 < q.length && rgb(tint(q[i + 3])) === ink);
        c.stroke();
      }
    }
    c.lineCap = 'butt';
  });
  // Heading chevrons every 120 px of path
  inMap(c => {
    c.strokeStyle = rgb(s.t.bg); c.lineWidth = 3; c.lineCap = c.lineJoin = 'round';
    for (const a of st.lives) {
      let run = 60;
      for (let i = 5; i < a.tr.length; i += 5) {
        const x0 = X(a.tr[i - 4]), y0 = Y(a.tr[i - 3]), x1 = X(a.tr[i + 1]), y1 = Y(a.tr[i + 2]), l = Math.hypot(x1 - x0, y1 - y0);
        run += l;
        if (run < 120 || l < 0.4 || Math.hypot(x1 - X(a.tr.at(-4)), y1 - Y(a.tr.at(-3))) < 44) continue;
        run = 0;
        c.save(); c.translate(x1, y1); c.rotate(Math.atan2(y1 - y0, x1 - x0));
        c.beginPath(); c.moveTo(-13, -10); c.lineTo(0, 0); c.lineTo(-13, 10);
        c.strokeStyle = rgb(s.t.bg); c.lineWidth = 9; c.stroke(); c.strokeStyle = rgb(s.t.text); c.lineWidth = 3.5; c.stroke();
        c.restore();
      }
    }
    c.lineCap = 'butt';
  });
  return { top, tint };
}
/** Where I was at a time, in map pixels. */
const placeAt = (st, { X, Y }) => t => {
  for (const a of st.lives) for (let i = 0; i < a.tr.length; i += 5) if (a.tr[i] >= t - 0.01) return [X(a.tr[i + 1]), Y(a.tr[i + 2])];
  const q = st.lives.at(-1).tr;
  return [X(q.at(-4)), Y(q.at(-3))];
};
const KEY = 58; // the legend stands under the map, so it never hides the end of a line

/** 只看本人: my line with everything I hit, minute by minute. */
function flightMap(s, d, st, y) {
  const H = 920, { base } = d, [xs, zs] = pointsOf(st.lives);
  for (const k of st.kills) if (k.at) { xs.push(k.at[0]); zs.push(k.at[1]); }
  const map = terrainMap(s, st, base, y, H, around(xs, zs, base, W / H, 0.4)), { X, Y, taken, free, inMap } = map, place = placeAt(st, map);
  const { top, tint } = ownTrack(s, st, map);
  const tag = (words, x, y0, color, gap = 16) => {
    const w = s.width(words, 21, { weight: 600 }) + 18, h = 32;
    const spots = [[gap, -h / 2], [-gap - w, -h / 2], [-w / 2, -gap - h], [-w / 2, gap], [gap, -gap - h], [-gap - w, -gap - h], [gap, gap], [-gap - w, gap], [gap * 2.4, -h / 2], [-gap * 2.4 - w, -h / 2]];
    for (const [dx, dy] of spots) {
      if (!free(x + dx, y0 + dy, w, h)) continue;
      taken.push([x + dx, y0 + dy, w, h]);
      s.rect(x + dx, y0 + dy, w, h, s.t.bg, 0.82);
      s.text(words, x + dx + 9, y0 + dy + 23, { size: 21, weight: 600, color });
      return true;
    }
    return false;
  };

  // Kills: number on my aircraft, dashed line to where the victim went down
  const spots = st.kills.map(kill => { const [x, z] = place(kill.t); return { kill, x, z, bx: x, bz: z }; });
  if (st.death) spots.push({ kill: null, x: X(st.death.at[0]), z: Y(st.death.at[1]), bx: X(st.death.at[0]), bz: Y(st.death.at[1]), fixed: true });
  separate(spots, 50, 0, y, W, H); // a thin leader keeps the true place
  for (const p of spots) taken.push([p.bx - 24, p.bz - 24, 48, 48]);
  const downed = [];
  for (const p of spots) {
    if (!p.kill?.at) continue;
    const vx = X(p.kill.at[0]), vy = Y(p.kill.at[1]);
    inMap(c => { c.strokeStyle = rgb(s.t.text, 0.75); c.lineWidth = 2; c.setLineDash([7, 7]); c.beginPath(); c.moveTo(p.x, p.z); c.lineTo(vx, vy); c.stroke(); c.setLineDash([]); });
    cross(s, vx, vy, 8, s.t.enemy);
    taken.push([vx - 10, vy - 10, 20, 20]);
    downed.push([p.kill, vx, vy]);
  }
  for (const p of spots) {
    if (!p.kill) continue;
    if (Math.hypot(p.bx - p.x, p.bz - p.z) > 6) { s.hair(p.x, p.z, p.bx, p.bz, s.t.plate, 2.5); s.disc(p.x, p.z, 5, s.t.plate, s.t.bg, 2); }
    badge(s, p.bx, p.bz, p.kill.no);
  }
  st.lives.forEach((a, i) => {
    const x = X(a.tr[1]), z = Y(a.tr[2]);
    s.disc(x, z, 9, s.t.bg, s.t.text, 4);
    tag((i ? (a.tr[4] > 60 ? '再次出场' : '落地后再起飞') : a.tr[4] > 60 ? '开局' : '起飞') + ' ' + mmss(a.tr[0]), x, z, s.t.text);
  });
  if (st.death) {
    const x = X(st.death.at[0]), z = Y(st.death.at[1]);
    cross(s, x, z, 13, s.t.neg, 6);
    tag('阵亡 ' + mmss(st.death.t), x, z, s.t.neg, 22);
  } else {
    const [x, z] = place(st.t1);
    s.disc(x, z, 9, s.t.text, s.t.bg, 4);
    tag('结束 ' + mmss(st.t1), x, z, s.t.text);
  }
  // Who went down where, written next to the cross
  for (const [kill, x, z] of downed) tag(splitCraft(kill.who?.craftName || kill.craft || '敌机')[0], x, z, s.t.enemy, 14);
  // Minutes along the track
  const every = st.t1 - st.t0 > 840 ? 120 : 60;
  for (let t = Math.ceil(st.t0 / every) * every; t < st.t1; t += every) {
    if (!st.lives.some(a => a.tr[0] <= t && a.tr.at(-5) >= t)) continue;
    const [x, z] = place(t);
    if (!free(x - 6, z - 6, 12, 12) || !tag(mmss(t), x, z, s.t.body, 14)) continue;
    s.disc(x, z, 6, s.t.text, s.t.bg, 3);
  }

  // Key: height ramp left, scale right
  const ky = y + H + 38;
  s.text('高度', PAD, ky, { size: 21, color: s.t.body });
  s.text('0', PAD + 62, ky, { size: 21, color: s.t.body });
  s.op(c => { for (let i = 0; i <= 10; i++) { c.fillStyle = rgb(tint(top * i / 10)); c.fillRect(PAD + 86 + i * 16, ky - 15, 16.5, 14); } });
  s.text(d.num(top) + ' 米', PAD + 274, ky, { size: 21, color: s.t.body });
  map.scale(ky);
  return y + H + KEY;
}

/** Everybody in the replay, one entry per pilot with all their lives. */
export function crowd(d, st) {
  const by = new Map();
  for (const a of d.track.air) {
    const key = nick(a.pilot) + '|' + a.color;
    if (!by.has(key)) by.set(key, { me: a.me, foe: a.color !== st.color, pilot: a.pilot, craft: a.name, lives: [], who: d.people.find(p => nick(p.name) === nick(a.pilot)) || null });
    by.get(key).lives.push(a);
  }
  return [...by.values()].map(p => {
    const q = p.lives.at(-1), out = q.dead || st.fell.some(x => x.name === nick(p.pilot) && x.foe === p.foe);
    return { ...p, end: q.tr.slice(-4, -2), out, kill: p.foe ? st.kills.find(k => nick(k.victim) === nick(p.pilot)) || null : null };
  });
}
/** What stands beside a line: the nickname, or the aircraft when names are off. Platform endings only cost room here. */
const called = (d, p) => (p.me ? d.person.name : d.veil ? splitCraft(p.who?.craftName || p.craft || '未知机型')[0] : d.clean(p.pilot.replace(/^\[[^\]]*\]\s*/, '').replace(/@(live|psn)$/i, '')) || '未命名');

/** 本队 / 全部: a line for each pilot with the name where it ends. */
function crowdMap(s, d, st, y, H, list, view, title) {
  const map = terrainMap(s, st, d.base, y, H, view), { X, Y } = map, others = list.filter(p => !p.me), me = list.find(p => p.me), taken = [[PAD - 16, y + 14, 260, 60]];
  shade(s.t, others);
  flightLines(s, map, others);
  if (me) ownTrack(s, st, map);

  const ends = list.map(p => { const x = X(p.end[0]), z = Y(p.end[1]), k = p.who?.k || 0; return { p, x, y: z, bx: x, bz: z, r: p.kill ? 18 : 11, ink: p.ink, hot: p.me, words: called(d, p), more: k ? ' ' + k + ' 杀' : '' }; });
  separate(ends.filter(e => e.p.kill), 40, 0, y, W, H);
  for (const e of ends) { if (Math.hypot(e.bx - e.x, e.bz - e.y) > 5) s.hair(e.x, e.y, e.bx, e.bz, s.t.plate, 2); e.x = e.bx; e.y = e.bz; }
  nameEnds(s, { x: 0, y, w: W, h: H }, taken, ends);
  for (const { p, x, y: y0 } of ends) {
    if (p.kill) badge(s, x, y0, p.kill.no, 17);
    else if (p.out) cross(s, x, y0, 7, p.me ? s.t.neg : p.ink, 3.5);
    else s.disc(x, y0, 7, p.me ? s.t.mark : p.ink, s.t.bg, 3);
  }
  s.rect(PAD - 16, y + 20, s.width(title, 26, { weight: 700 }) + 32, 48, s.t.bg, 0.84);
  s.text(title, PAD, y + 53, { size: 26, weight: 700, color: list.every(p => p.foe) ? s.t.enemy : list.some(p => p.foe) ? s.t.text : s.t.ally });

  const ky = y + H + 38;
  let kx = PAD;
  const key = (draw, words) => { draw(kx + 10, ky - 8); kx += 28 + s.text(words, kx + 28, ky, { size: 21, color: s.t.body }) + 32; };
  key((x, y0) => cross(s, x, y0, 7, s.t.body, 3.5), '被打下');
  key((x, y0) => s.disc(x, y0, 7, s.t.body, s.t.bg, 3), '没被打下');
  if (ends.some(e => e.p.kill)) key((x, y0) => badge(s, x, y0, 1, 14), '我打下的第几架');
  map.scale(ky);
  return y + H + KEY;
}

/** The flight section for the chosen choice of lines. */
function routes(s, d, st, y) {
  const { trace } = d;
  if (trace !== 'team' && trace !== 'all') return flightMap(s, d, st, section(s, y, '飞行历程', '线越亮飞得越高，箭头是飞行方向'));
  const all = crowd(d, st), us = all.filter(p => !p.foe), them = all.filter(p => p.foe), seen = trace === 'team' ? us : all;
  y = section(s, y, '飞行历程', `线越亮越靠后，${d.veil ? '机型' : '名字'}写在最后的位置`);
  // Everybody on one map stops being readable at about ten lines: then each side gets its own, over the same ground
  const split = trace === 'all' && all.length > (globalThis.KOBE_SPLIT ?? 10), [xs, zs] = pointsOf(seen.flatMap(p => p.lives)), ROOM = 1.16;
  // As tall as the flying needs, so everybody fits without empty bands beside the map
  const wide = Math.max(...xs) - Math.min(...xs), tall = Math.max(...zs) - Math.min(...zs), full = d.base ? d.base.bounds[2] - d.base.bounds[0] : 0;
  const H = Math.round(Math.max(split ? 640 : 760, Math.min(W, W * Math.max(tall / Math.max(wide, tall * 0.8, 1), full && tall * ROOM / full)))), view = around(xs, zs, d.base, W / H, 0.25, ROOM);
  if (!split) return crowdMap(s, d, st, y, H, seen, view, trace === 'team' ? `我方 ${us.length} 人` : `全部 ${all.length} 人`);
  y = crowdMap(s, d, st, y, H, us, view, `我方 ${us.length} 人`);
  return crowdMap(s, d, st, y + 14, H, them, view, `敌方 ${them.length} 人`);
}

// ── Height and speed: two charts on one time axis ───────────────────────────────────────────────
function profile(s, d, st, y) {
  const x0 = PAD + 92, w = RIGHT - x0, X = t => x0 + w * (t - st.t0) / Math.max(1, st.t1 - st.t0), h = 150;
  const marks = st.kills.map(k => { const x = X(Math.min(k.t, st.t1)); return { x, b: x, no: k.no }; });
  for (let n = 0; n < 200; n++) for (let i = 0; i + 1 < marks.length; i++) {
    const gap = 42 - (marks[i + 1].b - marks[i].b);
    if (gap > 0) { marks[i].b -= gap / 2; marks[i + 1].b += gap / 2; }
    marks[i].b = Math.max(x0 + 18 + i * 42, marks[i].b);
    marks[i + 1].b = Math.min(RIGHT - 18 - (marks.length - 2 - i) * 42, marks[i + 1].b);
  }
  if (marks.length) y += 48;
  const panels = [['高度', '米', 3, 1], ['速度', 'km/h', 4, 3.6]], bottom = y + 2 * h + 44;
  for (const m of marks) s.op(c => { c.strokeStyle = rgb(s.t.plate, 0.6); c.lineWidth = 1.5; c.beginPath(); c.moveTo(m.b, y - 24); c.lineTo(m.x, y - 4); c.lineTo(m.x, bottom); c.stroke(); });
  panels.forEach(([label, unit, col, mul], i) => {
    const py = y + i * (h + 44);
    let top = 0;
    for (const a of st.lives) for (let j = col; j < a.tr.length; j += 5) top = Math.max(top, a.tr[j] * mul);
    const step = i ? (top > 2000 ? 1000 : 500) : top > 8000 ? 4000 : top > 3000 ? 2000 : 1000;
    top = Math.ceil(top / step) * step || step;
    const Y = v => py + h - h * v / top;
    for (let v = 0; v <= top; v += step) {
      s.hair(x0, Y(v), RIGHT, Y(v), v ? s.t.line : s.t.edge, v ? 1.5 : 2);
      if (v === top || v === 0 || top / step <= 3) s.text(d.num(v), x0 - 12, Y(v) + 7, { size: 20, color: s.t.muted, align: 'right' });
    }
    s.op(c => {
      for (const a of st.lives) {
        c.beginPath();
        for (let j = 0; j < a.tr.length; j += 5) (j ? c.lineTo(X(a.tr[j]), Y(a.tr[j + col] * mul)) : c.moveTo(X(a.tr[0]), Y(a.tr[col] * mul)));
        c.strokeStyle = rgb(s.t.mark); c.lineWidth = 3; c.lineJoin = 'round'; c.stroke();
        c.lineTo(X(a.tr.at(-5)), py + h); c.lineTo(X(a.tr[0]), py + h); c.closePath();
        c.fillStyle = rgb(s.t.mark, 0.1); c.fill();
      }
    });
    const name = label + ' ' + unit, nw = s.width(name, 22, { weight: 600 });
    s.rect(x0 + 8, py + 6, nw + 16, 32, s.t.bg, 0.8);
    s.text(name, x0 + 16, py + 30, { size: 22, weight: 600, color: s.t.body });
  });
  for (const m of marks) badge(s, m.b, y - 34, m.no, 18);
  if (st.death) cross(s, X(st.death.t), bottom, 9, s.t.neg, 4);
  const span = st.t1 - st.t0, every = [60, 120, 180, 300].find(v => span / v <= 9) || 600;
  for (let t = Math.ceil(st.t0 / every) * every; t <= st.t1; t += every) s.text(mmss(t), X(t), bottom + 32, { size: 20, color: s.t.muted, align: 'center' });
  return bottom + 44;
}

/** Who it was, then with what: the nickname stands out, the weapon follows. */
function whom(s, d, name, w, x, y, max) {
  const what = w || '武器不明', room = Math.max(110, s.width(what, 16) + 18); // the weapon is never cut, a long nickname gets smaller instead
  const who = d.veil ? '' : d.clean(name || '') || '未命名', used = who ? s.text(who, x, y, { size: 25, min: 16, weight: 600, max: max - room }) + 16 : 0;
  s.text(what, x + used, y, { size: 22, min: 16, color: s.t.body, max: max - used });
}

// ── Timeline ────────────────────────────────────────────────────────────────────────────────────
/** What killed me, in the words of the row title. */
const fate = dead => (dead.by ? (dead.who ? `被 ${brief(dead.who.craftName)} 击落` : '被击落') : '坠毁');

/** Up to six events one under the other with pictures; more of them in two columns, read downwards. */
function timeline(s, d, st, y) {
  const rows = [...st.kills.map(k => ({ t: k.t, k })), ...(st.death ? [{ t: st.death.t, dead: st.death }] : [])].sort((a, b) => a.t - b.t); // a missile may still hit after its shooter is gone
  y = rows.length > 6 ? pairs(s, d, rows, y) : single(s, d, st, rows, y);
  const notes = [], flown = st.arms.filter(x => x.shots.length), miss = x => Math.max(0, x.shots.length - x.k - x.other), lost = flown.reduce((n, x) => n + miss(x), 0);
  if (!d.on('arms')) {
    if (lost) notes.push(`${st.kills.length ? '另外 ' : ''}${lost} 发没有打下敌机：${flown.filter(miss).sort((a, b) => miss(b) - miss(a)).map(x => x.w + ' ' + miss(x) + ' 发').join('、')}`);
    else notes.push(st.fired ? '每一发都打下了敌机' : '这局没有发射导弹');
  } else if (!rows.length) notes.push('没有打下人，也没有被打下');
  if (st.kills.length !== d.me.k) notes.push(`计分板记 ${d.me.k} 架，录像里能对上 ${st.kills.length} 架`);
  return notes.length ? s.para(notes.join('；') + '。', PAD, y + 28, INNER, { size: 24, color: s.t.body }) + 20 : y;
}

function single(s, d, st, rows, y) {
  const lx = PAD + 24, tx = PAD + 74, art = st.kills.some(k => d.art.unit.get(k.who?.id)), nx = art ? 424 : 236, H = 112;
  if (rows.length > 1) s.hair(lx, y + 40, lx, y + 40 + H * (rows.length - 1), s.t.edge, 3);
  for (const { t, k, dead } of rows) {
    const mid = y + 40;
    s.text(mmss(t), tx, mid + 9, { size: 26, weight: 600, color: s.t.body });
    if (dead) {
      s.disc(lx, mid, 21, s.t.bg, s.t.neg, 3);
      cross(s, lx, mid, 7, s.t.neg, 4);
      s.text(fate(dead), nx, mid, { size: 30, weight: 700, color: s.t.neg, max: 560 });
      if (dead.by) whom(s, d, dead.by, dead.w, nx, mid + 36, 520); else s.text('没有击落者记录', nx, mid + 34, { size: 22, color: s.t.body, max: 520 });
      if (dead.km != null) {
        s.text(km(dead.km), RIGHT, mid + 4, { size: 36, weight: 700, face: WIDE, align: 'right' });
        s.text('对手开火时相距', RIGHT, mid + 36, { size: 20, color: s.t.muted, align: 'right' });
      }
    } else {
      badge(s, lx, mid, k.no, 22);
      if (art) picture(s, d.art.unit.get(k.who?.id), 212, y - 8, 196, 100);
      const [head, tail] = splitCraft(k.who?.craftName || k.craft || '未知机型');
      const w = s.text(head, nx, mid, { size: 32, min: 22, weight: 700, face: nameFace(head), max: 780 - nx });
      if (tail && 780 - nx - w - 12 > Math.min(66, s.width(tail, 22))) s.text(tail, nx + w + 12, mid, { size: 22, color: s.t.body, max: 780 - nx - w - 12 });
      whom(s, d, k.victim, k.w, nx, mid + 36, 430);
      s.text(km(k.km), RIGHT, mid + 4, { size: 40, weight: 700, face: WIDE, align: 'right' });
      s.text(k.km == null ? '没有距离记录' : k.shot ? '开火时相距' : '打下时相距', RIGHT, mid + 36, { size: 20, color: s.t.muted, align: 'right' });
    }
    y += H;
  }
  return y;
}

function pairs(s, d, rows, y) {
  const cw = (INNER - 40) / 2, half = Math.ceil(rows.length / 2), H = 100;
  rows.forEach(({ t, k, dead }, i) => {
    const x = PAD + (i < half ? 0 : cw + 40), row = i % half, mid = y + 34 + H * row, tx = x + 58, end = x + cw;
    if (row) s.hair(x + 22, mid - H + 24, x + 22, mid - 24, s.t.edge, 3);
    if (dead) { s.disc(x + 22, mid, 20, s.t.bg, s.t.neg, 3); cross(s, x + 22, mid, 7, s.t.neg, 4); } else badge(s, x + 22, mid, k.no, 21);
    const far = dead ? dead.km : k.km, fw = far == null ? 0 : s.text(km(far), end, mid + 2, { size: 30, weight: 700, face: WIDE, align: 'right' });
    const at = s.text(mmss(t), tx, mid, { size: 22, weight: 600, color: s.t.body }) + 12, head = dead ? fate(dead) : brief(k.who?.craftName || k.craft || '未知机型');
    s.text(head, tx + at, mid, { size: 26, min: 18, weight: 700, face: nameFace(head), color: dead ? s.t.neg : s.t.text, max: cw - 58 - at - fw - 14 });
    const note = far == null ? '' : dead ? '对手开火时' : k.shot ? '开火时' : '打下时', nw = note ? s.text(note, end, mid + 32, { size: 20, color: s.t.muted, align: 'right' }) : 0;
    if (!dead || dead.by) whom(s, d, dead ? dead.by : k.victim, dead ? dead.w : k.w, tx, mid + 33, cw - 58 - nw - 14);
  });
  return y + H * half - 10;
}

// ── 本局亮点 ────────────────────────────────────────────────────────────────────────────────────
/** Most players shot down within a minute; the shorter time wins a tie. */
export function streak(kills, window = 60) {
  let best = null;
  kills.forEach((a, i) => { for (let j = i + 1; j < kills.length && kills[j].t - a.t <= window; j++) { const n = j - i + 1, span = kills[j].t - a.t; if (!best || n > best.n || n === best.n && span < best.span) best = { n, span, from: a.t, to: kills[j].t }; } });
  return best;
}
/** [label, value, line under it], the ones worth telling first. Each figure is in the replay or on the scoreboard. */
export function feats(d, st) {
  const { me, people } = d, out = [], add = (...x) => out.push(x), who = (name, p, craft) => (d.veil ? splitCraft(p?.craftName || craft || '敌机')[0] : d.clean(name) || '未命名');
  const run = streak(st.kills), shots = st.kills.filter(k => k.shot && k.km != null), far = [...shots].sort((a, b) => b.km - a.km)[0], close = [...shots].sort((a, b) => a.km - b.km)[0];
  if (run) add('连杀最快', `${run.span < 1 ? '1 秒内' : Math.round(run.span) + ' 秒'} ${run.n} 架`, run.span < 1 ? '在 ' + mmss(run.from) : `${mmss(run.from)} 到 ${mmss(run.to)}`);
  if (far) add('最远一架', km(far.km), `${far.w} 打下 ${who(far.victim, far.who, far.craft)}`);
  if (st.kills.length) {
    const order = st.fell.filter(x => x.by).findIndex(x => x.mine) + 1;
    if (order) add(order === 1 ? '全场第一杀' : '第一架', mmss(st.kills[0].t), order === 1 ? `打下 ${who(st.kills[0].victim, st.kills[0].who, st.kills[0].craft)}` : `全场第 ${order} 个被打下的`);
  }
  const mates = people.filter(p => p.side === me.side), sum = mates.reduce((n, p) => n + p.k, 0), next = Math.max(0, ...mates.filter(p => !p.me).map(p => p.k));
  if (me.k && mates.length > 1) add('本队击杀我占', `${me.k} / ${sum}`, next ? `队友最多 ${next} 架` : '队友都没打下人');
  const diff = d.usual?.[0] >= 30 ? me.k - d.usual[1] : 0;
  if (diff >= 0.5) add('比平时多打', `${diff.toFixed(1)} 架`, `平时每局 ${d.usual[1].toFixed(1)} 架`);
  const near = st.aimed.filter(f => f.cm != null).sort((a, b) => a.cm - b.cm)[0];
  if (near?.cm <= 100) add('最险一次', near.cm + ' m', `${near.w} 从身边擦过`);
  let top = [-1, 0], fast = [0, 0], way = 0;
  for (const { tr } of st.lives) for (let i = 0; i < tr.length; i += 5) {
    if (tr[i + 3] > top[0]) top = [tr[i + 3], tr[i]];
    if (tr[i + 4] > fast[0]) fast = [tr[i + 4], tr[i]];
    if (i) way += Math.hypot(tr[i + 1] - tr[i - 4], tr[i + 2] - tr[i - 3], tr[i + 3] - tr[i - 2]);
  }
  if (fast[0]) add('最快', d.num(Math.round(fast[0] * 3.6 / 10) * 10) + ' km/h', '在 ' + mmss(fast[1]));
  add('最高', d.num(Math.round(top[0] / 10) * 10) + ' 米', '在 ' + mmss(top[1]));
  add('一共飞了', Math.round(way / 1000) + ' km', `${mmss(st.t0)} 到 ${mmss(st.t1)}`);
  if (close && close !== far) add('最近一架', km(close.km), `${close.w} 打下 ${who(close.victim, close.who, close.craft)}`);
  // Whole rows of three only
  return out.slice(0, Math.min(9, out.length - out.length % 3));
}
function highlights(s, d, st, y) {
  const list = feats(d, st), cw = INNER / 3;
  list.forEach(([label, value, line], i) => {
    const x = PAD + cw * (i % 3), at = y + 124 * Math.floor(i / 3);
    s.text(label, x, at + 24, { size: 22, color: s.t.muted });
    s.text(value, x - 1, at + 70, { size: 38, min: 26, weight: 700, face: /[\u4e00-\u9fff]/.test(value) ? undefined : WIDE, color: i < 3 && st.kills.length ? s.t.mark : s.t.text, max: cw - 18 });
    s.text(line, x, at + 100, { size: 20, min: 17, color: s.t.body, max: cw - 18 });
  });
  return y + 124 * Math.ceil(list.length / 3) - 8;
}

// ── 导弹 ────────────────────────────────────────────────────────────────────────────────────────
/** One row for each kind of round, one mark for each launch in the order they left. */
function armRows(s, d, st, y) {
  const pic = x => x.art.map(id => d.art.weapon.get(id)).find(Boolean), any = st.arms.some(pic), tx = PAD + (any ? 100 : 0), px = 476, per = 14;
  for (const x of st.arms) {
    const n = x.shots.length, lines = Math.max(1, Math.ceil(n / per)), h = Math.max(88, 40 + 26 * lines);
    if (any) picture(s, pic(x), PAD - 4, y - 2, 84, 76);
    s.text(x.w || '武器不明', tx, y + 32, { size: 28, min: 20, weight: 700, max: px - tx - 20 });
    const far = x.km.length ? `最远 ${km(Math.max(...x.km))}` : '', near = x.km.length > 1 ? `最近 ${km(Math.min(...x.km))}` : '';
    s.text([far, near, x.other ? `另打掉 ${x.other} 个 AI` : ''].filter(Boolean).join('，') || (x.k ? '没有开火时的距离' : '没有打下人'), tx, y + 64, { size: 21, min: 17, color: s.t.body, max: px - tx - 20 });
    pips(s, x.shots, px, y + (lines > 1 ? 22 : 34), per);
    s.text(n ? `${n} 发打下 ${x.k} 架` : `打下 ${x.k} 架`, RIGHT, y + 44, { size: 28, min: 22, weight: 700, align: 'right', max: 200 });
    y += h;
  }
  return y;
}

// ── 冲我来的导弹 ────────────────────────────────────────────────────────────────────────────────
function threatRows(s, d, st, y) {
  const list = st.threats.slice(0, 6), rest = st.threats.slice(6);
  if (!list.length) { s.text('录像里没有认出冲我来的导弹', PAD, y + 26, { size: 24, color: s.t.body }); return y + 44; }
  const art = list.some(x => d.art.unit.get(x.who?.id)), tx = PAD + (art ? 172 : 0);
  for (const x of list) {
    const craft = splitCraft(x.who?.craftName || x.craft || '未知机型')[0], name = d.veil ? craft : d.clean(x.by) || '未命名';
    if (art) picture(s, d.art.unit.get(x.who?.id), PAD, y, 152, 76);
    const w = s.text(name, tx, y + 32, { size: 26, min: 19, weight: 700, max: 330 });
    if (!d.veil) s.text(craft, tx + w + 14, y + 32, { size: 21, min: 17, color: s.t.body, max: 640 - tx - w - 14 });
    s.text([...x.arms].map(([a, n]) => (n > 1 ? `${a} ${n} 发` : a)).join('、'), tx, y + 64, { size: 21, min: 17, color: s.t.body, max: 640 - tx });
    s.text(x.n + ' 发', 790, y + 44, { size: 32, weight: 700, align: 'right' });
    s.text(x.near == null ? '—' : km(x.near), RIGHT, y + 34, { size: 30, weight: 700, face: WIDE, align: 'right' });
    s.text('离我最近时', RIGHT, y + 64, { size: 20, color: s.t.muted, align: 'right' });
    y += 90;
  }
  if (rest.length) { s.text(`还有 ${rest.length} 人打了 ${rest.reduce((n, x) => n + x.n, 0)} 发`, PAD, y + 26, { size: 22, color: s.t.body }); y += 44; }
  s.text(`对手开火时雷达选中我的都算。计分板记躲开 ${d.me.e} 发，录像里认出 ${st.aimed.length} 发`, PAD, y + 26, { size: 21, min: 18, color: s.t.muted, max: INNER });
  return y + 44;
}

// ── Scoreboard part ─────────────────────────────────────────────────────────────────────────────
function result(s, d, y) {
  const { me, people } = d, mates = people.filter(p => p.side === me.side);
  const rank = list => list.filter(p => p.score > me.score).length + 1;
  const cells = [
    ['得分', d.num(me.score)], ['本队排名', `${rank(mates)} / ${mates.length}`], ['全场排名', `${rank(people)} / ${people.length}`], ['存活时间', d.clock(me.ms)],
    ['被打下', d.num(me.d)], ['发射导弹', d.num(me.f)], ['躲开导弹', d.num(me.e)], ['打掉 AI 和地面', d.num(me.ai + me.ground + me.sea)],
  ], cw = INNER / 4;
  cells.forEach(([label, v], i) => {
    const x = PAD + cw * (i % 4), cy = y + 108 * Math.floor(i / 4);
    s.text(label, x, cy + 24, { size: 22, color: s.t.muted });
    s.text(v, x - 1, cy + 72, { size: 42, min: 28, weight: 700, face: WIDE, max: cw - 16 });
  });
  y += 236;
  if (d.on('board')) return y - 26; // the scoreboard carries both teams' totals
  const [us, them] = me.side === 1 ? d.totals : [d.totals[1], d.totals[0]];
  s.text('我方', PAD, y + 22, { size: 24, weight: 700, color: s.t.ally });
  s.text('敌方', RIGHT, y + 22, { size: 24, weight: 700, color: s.t.enemy, align: 'right' });
  y += 34;
  for (const [label, key] of [['真人击杀', 'k'], ['导弹发射', 'f'], ['总得分', 'score']]) {
    const a = us[key], b = them[key], half = 290, m = Math.max(a, b, 1);
    s.text(d.num(a), PAD, y + 34, { size: 32, weight: 700, face: WIDE });
    s.text(d.num(b), RIGHT, y + 34, { size: 32, weight: 700, face: WIDE, align: 'right' });
    s.text(label, W / 2, y + 32, { size: 22, color: s.t.body, align: 'center' });
    s.rect(W / 2 - 62 - (half - 20) * a / m, y + 18, (half - 20) * a / m, 12, s.t.ally);
    s.rect(W / 2 + 62, y + 18, (half - 20) * b / m, 12, s.t.enemy);
    y += 54;
  }
  return y;
}

/** Both teams side by side, best score first; my own row on the accent colour. */
function scoreboard(s, d, y) {
  const cw = (INNER - 28) / 2, H = 42, { me } = d, ends = [];
  [me.side, 3 - me.side].forEach((side, i) => {
    const x = PAD + i * (cw + 28), end = x + cw, ink = i ? s.t.enemy : s.t.ally, t = d.totals[side - 1], cols = [['杀', end - 120], ['亡', end - 82], ['得分', end - 10]];
    s.rect(x, y, cw, 4, ink);
    s.text(i ? '敌方' : '我方', x, y + 40, { size: 26, weight: 700, color: ink });
    s.text(`打下 ${t.k} 架，发射 ${t.f} 发，${d.num(t.score)} 分`, end, y + 39, { size: 20, min: 16, color: s.t.body, align: 'right', max: cw - 70 });
    cols.forEach(([label, at]) => s.text(label, at, y + 74, { size: 20, color: s.t.muted, align: 'right' }));
    const rows = d.people.filter(p => p.side === side).sort((a, b) => b.score - a.score);
    rows.forEach((p, j) => {
      const at = y + 84 + j * H, base = at + 29, on = p.me ? s.t.on : null, craft = brief(p.craftName), name = p.me ? d.person.name : d.veil ? '' : d.clean(p.name) || '未命名';
      if (p.me) s.rect(x, at + 1, cw, H - 2, s.t.accent); else if (j % 2 === 0) s.rect(x, at + 1, cw, H - 2, s.t.surface);
      if (name) s.text(name, x + 10, base, { size: 21, min: 15, weight: p.me ? 700 : 500, color: on || s.t.text, max: 190 });
      s.text(craft, x + (name ? 208 : 10), base, { size: name ? 18 : 21, min: 15, color: on || s.t.body, max: name ? 110 : 300 });
      s.text(String(p.k), cols[0][1], base, { size: 22, weight: 700, align: 'right', color: on || (p.k ? s.t.text : s.t.muted) });
      s.text(String(p.d), cols[1][1], base, { size: 21, align: 'right', color: on || (p.d ? s.t.body : s.t.muted) });
      s.text(d.num(p.score), cols[2][1], base, { size: 21, align: 'right', color: on || s.t.body });
    });
    ends.push(y + 84 + rows.length * H);
  });
  return Math.max(...ends);
}

/** What the image can hold, in its order: key, name in the dialog, part of the usual image. */
export const PARTS = [['feats', '亮点', 1], ['map', '飞行路线', 1], ['profile', '高度速度', 1], ['kills', '击杀历程', 1], ['arms', '导弹', 1], ['threats', '冲我来的导弹', 0], ['strength', '两队人数', 1], ['result', '成绩', 1], ['board', '全场记分板', 1]];

export const match = d => s => {
  const { me, g, row } = d, st = d.story, { name } = d.mapParts(g.map);
  topline(s, d, '单局战绩');
  let y = identity(s, d, 112, false) + 36;
  const won = ['失败', '平局', '胜利'][row.outcome];
  const w = s.text(name, PAD - 2, y + 68, { size: 64, min: 34, weight: 700, face: nameFace(name), max: 700 });
  if (d.base?.label && !/[\u4e00-\u9fff]/.test(name)) s.text(d.base.label, PAD + w + 18, y + 66, { size: 28, color: s.t.body, max: 860 - PAD - w - 18 });
  s.text(won, RIGHT, y + 68, { size: 56, weight: 700, align: 'right', color: [s.t.neg, s.t.muted, s.t.pos][row.outcome] });
  s.text([me.craftName, 'BR ' + d.br(me.rank), d.date(g.ts), '时长 ' + d.clock(g.duration)].join(' · '), PAD, y + 112, { size: 24, color: s.t.body, max: INNER });
  y = hero(s, d, y + 144, matchHeadline(d, st), me.k
    ? { label: '真人击杀', value: String(me.k), badge: me.k >= d.MULTI_KILL ? '多杀局' : '', sub: `得分 ${d.num(me.score)}`, img: d.mine?.img || d.art.unit.get(me.id) }
    : { label: '本局得分', value: d.num(me.score), sub: `存活 ${d.clock(me.ms)}`, img: d.mine?.img || d.art.unit.get(me.id) });

  // Without a replay only the scoreboard can speak, and the image says why.
  if (st) {
    if (d.on('feats') && feats(d, st).length) y = highlights(s, d, st, section(s, y + 48, '本局亮点'));
    if (d.on('map')) y = routes(s, d, st, y + 48) + 24;
    if (d.on('profile')) y = profile(s, d, st, d.on('map') ? y : section(s, y + 40, '高度和速度'));
    if (d.on('kills')) y = timeline(s, d, st, section(s, y + 36, st.kills.length ? '击杀历程' : '这局的经过', '时间从录像开始算'));
    if (d.on('arms') && st.arms.length) y = armRows(s, d, st, section(s, y + 32, '导弹', st.fired ? '一个圆点是一发，亮的打下了人' : ''));
    if (d.on('threats')) y = threatRows(s, d, st, section(s, y + 32, '冲我来的导弹', '只算没打中的'));
    if (d.on('strength') && st.counted) y = strength(s, section(s, y + 32, '两队人数', '没被打下的人，圆点是我打下的'), { fell: st.fell, sides: [['我方', st.us.n], ['敌方', st.them.n]], t0: st.t0, end: Math.max(st.t1, st.fell.at(-1)?.t || 0) });
  } else if (['feats', 'map', 'profile', 'kills'].some(d.on)) {
    y = section(s, y + 48, '飞行历程');
    y = s.para('没有飞行轨迹和击杀历程：' + d.reason, PAD, y + 28, INNER, { size: 26, color: s.t.body }) + 30;
  }
  if (d.on('result')) y = result(s, d, section(s, y + 36, '本局成绩'));
  if (d.on('board')) y = scoreboard(s, d, section(s, y + 36, '全场记分板'));
  return footer(s, d, y);
};
