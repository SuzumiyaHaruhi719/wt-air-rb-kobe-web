// What happened in a tournament match, told only from what its replays and scoreboards prove. Pure functions.
import { arm, arsenal, paced } from './share-track.js?v=ia-1';

export const MULTI = 5; // shooting down this many players in one game is a multi kill
const nick = s => String(s || '').normalize('NFC').replace(/^\[[^\]]*\]\s*/, '').trim().toLowerCase();
/** The site's id of a weapon the replay names by its label, from the launch records of that game. */
export function weaponId(g, w) {
  const plain = x => String(x).toLowerCase().replace(/^(us|su|cn|fr|il|de|ir|jp|swd|uk|it)_/, '').replace(/[_ ](sidewinder|sparrow|switzerland|block[_ ](?:2|ii)|iris_t).*$/, '').replace(/[^a-z0-9]/g, '');
  return (g.combat?.groups || []).flatMap(q => [q[2], ...(q[3] || [])]).find(id => id && plain(id) === plain(w)) || w;
}
export { arm };
export const flew = p => p.fired != null || p.score > 0 || p.air > 0 || p.deaths > 0; // as in tss-teams.js

/** One game: every kill between the teams with its shot, and who was still flying when. */
export function chronicle(g, track) {
  const crew = g.board.filter(flew), find = name => crew.find(p => nick(p.nick) === nick(name)) || null;
  const used = new Set(), kills = [], fell = [];
  const take = (list, name, t) => {
    const hit = list.find(f => !used.has(f) && f.v && !f.v[2] && nick(f.v[0]) === nick(name) && f.t <= t + 0.3);
    if (hit) used.add(hit);
    return hit;
  };
  for (const k of [...track.kills].sort((a, b) => a.t - b.t)) {
    const by = find(k.by), victim = find(k.victim);
    if (!victim) continue;
    fell.push({ t: k.t, p: victim });
    if (!by || by.side === victim.side) continue;
    const log = track.fires.players.find(p => nick(p.name) === nick(k.by)) || { fires: [], kills: [] };
    // The game's own message decides between cannon and missile; the launch log adds the distance at launch
    const said = arm(k.w), shot = said === '机炮' ? null : take(log.fires, k.victim, k.t), gun = shot ? null : take(log.kills, k.victim, k.t);
    const apart = k.at && k.from ? Math.hypot(...k.at.map((v, i) => v - k.from[i])) : null;
    kills.push({ no: kills.length + 1, t: k.t, by, victim, w: arm(shot?.w || gun?.w) || said, km: shot?.km ?? gun?.km ?? apart, shot: !!shot, at: k.at, from: k.from, g });
  }
  const air = track.air.map(a => ({ ...a, p: find(a.pilot) })).filter(a => a.p);
  // The message and the launch log write one weapon in two ways; keep the log's
  const plain = w => w.toLowerCase().replace(/[^a-z0-9]/g, ''), label = new Map(track.fires.players.flatMap(p => p.fires).map(f => [plain(arm(f.w)), arm(f.w)]).filter(x => x[0]));
  for (const k of kills) {
    k.w = label.get(plain(k.w)) || k.w;
    // Hit earlier, down later: where the shooter is by then says nothing about the shot
    if (k.w === '机炮' && k.km > 3000) k.km = null;
  }
  for (const a of air) if (a.dead && !fell.some(x => x.p === a.p && Math.abs(x.t - a.tr.at(-5)) < 1.5)) fell.push({ t: a.tr.at(-5), p: a.p });
  fell.sort((a, b) => a.t - b.t);
  // Counting heads only works when nobody takes off a second time and everybody is in the replay.
  const single = crew.every(p => p.deaths <= 1 && air.filter(a => a.p === p).length === 1) && crew.every(p => fell.filter(x => x.p === p).length === (p.deaths ? 1 : 0));
  // What each pilot launched, with the launches that brought somebody down
  const log = p => track.fires.players.find(x => nick(x.name) === nick(p.nick)), arms = new Map(crew.map(p => [p, arsenal(log(p)?.fires || [], kills.filter(k => k.by === p).map(k => ({ ...k, victim: k.victim.nick })), track.kills)]));
  const c = { g, crew, air, kills, fell, single, arms, end: Math.max(0, ...air.map(a => a.tr.at(-5))) };
  return { ...c, rounds: roundsOf(c) };
}

/** Duels are fought in rounds: one side is wiped out, and some 25 seconds later everybody is back at the start.
 *  Each round with its own tracks and kills, or null when the game was a single fight. */
export function roundsOf(c) {
  if (!c.air.length) return null;
  const t0 = Math.min(...c.air.map(a => a.tr[0])), back = [...new Set(c.air.map(a => a.tr[0]).filter(t => t > t0 + 5))].sort((a, b) => a - b), cuts = [];
  let from = t0;
  for (const t of back) {
    if (t < from + 5) continue; // the others of the same start
    const wiped = [1, 2].find(side => { const crew = c.crew.filter(p => p.side === side); return crew.length && crew.every(p => c.fell.some(x => x.p === p && x.t > from && x.t < t)); });
    if (!wiped) continue; // somebody rejoined a fight that went on
    cuts.push({ from, next: t });
    from = t;
  }
  if (!cuts.length) return null;
  return [...cuts, { from, next: Infinity }].map(({ from, next }, i) => {
    const inside = x => x.t > from && x.t < next, fell = c.fell.filter(inside), kills = c.kills.filter(inside);
    const out = [1, 2].map(side => { const crew = c.crew.filter(p => p.side === side), last = crew.map(p => fell.find(x => x.p === p)?.t ?? Infinity); return crew.length ? Math.max(...last) : Infinity; });
    const over = Math.min(...out), stop = Math.min(next - 1, over + 4, c.end); // the way home and the wait are not part of it
    const air = c.air.map(a => {
      const q = a.tr;
      let first = 0, last = q.length;
      while (first < q.length && q[first] < from) first += 5;
      // The survivor is put back to the start too, up to a moment after the others
      for (let j = first + 5; j < q.length && q[j] < from + 4; j += 5) if (i && Math.hypot(q[j + 1] - q[j - 4], q[j + 2] - q[j - 3], q[j + 3] - q[j - 2]) > 800) first = j;
      while (last > first && q[last - 5] > stop) last -= 5;
      return { ...a, tr: q.slice(first, last) };
    }).filter(a => a.tr.length >= 10);
    return { no: i + 1, from, over: over === Infinity ? null : over, time: (over === Infinity ? c.end : over) - from, win: out[0] === out[1] ? 0 : out[0] < out[1] ? 2 : 1, air, kills };
  });
}

const sideOf = (g, team) => g.board.find(p => p.team === team)?.side || 0;

/** The longest odds the winner of a game faced for at least five seconds. */
export function outnumbered(c, winner) {
  const side = sideOf(c.g, winner);
  if (!side || !c.single) return null;
  let best = null;
  c.fell.forEach((x, i) => {
    const down = new Set(c.fell.slice(0, i + 1).map(y => y.p)), up = c.crew.filter(p => !down.has(p));
    const us = up.filter(p => p.side === side), them = up.filter(p => p.side !== side).length;
    if (!us.length || them <= us.length || (c.fell[i + 1]?.t ?? c.end) - x.t < 5) return;
    if (!best || them - us.length > best.them - best.us.length || them - us.length === best.them - best.us.length && us.length < best.us.length) best = { t: x.t, us, them };
  });
  return best && { ...best, after: c.kills.filter(k => k.t > best.t && best.us.includes(k.by)), held: best.us.some(p => !c.fell.some(x => x.p === p)) };
}

/** The kill that left nobody of the losing team in the air. */
export function lastBlow(c, winner) {
  const side = sideOf(c.g, winner), end = c.rounds?.at(-1);
  if (end) return side && end.win === side ? end.kills.filter(k => k.by.side === side && Math.abs(k.t - end.over) < 1).at(-1) || null : null;
  if (!side || !c.single) return null;
  const foes = c.crew.filter(p => p.side !== side), down = c.fell.filter(x => x.p.side !== side);
  if (!foes.length || down.length < foes.length) return null;
  return c.kills.find(k => k.victim === down.at(-1).p && k.by.side === side) || null;
}

/** list: [{ g, c }] with c = chronicle or null. winnerOf(g): the recorded winner. Best stories first. */
export function highlights(series, list, winnerOf) {
  const out = [], told = list.filter(x => x.c), all = told.flatMap(x => x.c.kills), solo = !series.games.some(g => g.board.filter(flew).length > 2);
  const add = h => out.push(h);
  // From the scoreboards: these need no replay
  for (const { g, c } of list) for (const p of g.board.filter(flew)) {
    const foes = g.board.filter(x => x.side !== p.side && flew(x)), mine = c?.kills.filter(k => k.by === p) || [];
    if (p.air >= MULTI) add({ kind: 'multi', p, g, n: p.air, kills: mine, rank: 0 });
    else if (foes.length > 1 && mine.length === p.air && new Set(mine.map(k => k.victim)).size === foes.length) add({ kind: 'sweep', p, g, n: foes.length, kills: mine, rank: 1 });
  }
  const last = list.filter(x => series.series_winner && winnerOf(x.g) === series.series_winner).at(-1);
  const blow = last?.c && lastBlow(last.c, series.series_winner);
  if (blow) add({ kind: 'blow', p: blow.by, g: last.g, k: blow, rank: 2 });
  const odds = told.map(x => ({ g: x.g, o: winnerOf(x.g) ? outnumbered(x.c, winnerOf(x.g)) : null })).filter(x => x.o)
    .sort((a, b) => b.o.them - b.o.us.length - (a.o.them - a.o.us.length) || a.o.us.length - b.o.us.length)[0];
  if (odds) add({ kind: 'odds', p: odds.o.us[0], g: odds.g, ...odds.o, rank: 3 });
  const far = all.filter(k => k.shot && k.km != null).sort((a, b) => b.km - a.km)[0];
  if (far) add({ kind: 'far', p: far.by, g: far.g, k: far, rank: 4 });
  let pair = null;
  for (const k of all) {
    const next = all.find(x => x.g === k.g && x.by === k.by && x !== k && x.t >= k.t && x.no > k.no);
    if (next && next.t - k.t <= 15 && (!pair || next.t - k.t < pair.gap)) pair = { gap: next.t - k.t, a: k, b: next };
  }
  if (pair && !out.some(h => h.kind === 'sweep' && h.p === pair.a.by && h.kills.length === 2)) add({ kind: 'pair', p: pair.a.by, g: pair.a.g, ...pair, rank: 5 });
  if (!solo) {
    const clean = list.find(({ g }) => winnerOf(g) && g.board.filter(p => p.team === winnerOf(g) && flew(p)).length > 1 && g.board.every(p => p.team !== winnerOf(g) || !p.deaths));
    if (clean) add({ kind: 'clean', team: winnerOf(clean.g), g: clean.g, n: clean.g.board.filter(p => p.team === winnerOf(clean.g) && flew(p)).length,
      count: list.filter(({ g }) => winnerOf(g) === winnerOf(clean.g) && g.board.every(p => p.team !== winnerOf(g) || !p.deaths)).length, rank: 6 });
  }
  const dodge = list.flatMap(({ g }) => g.board.filter(flew).map(p => ({ g, p }))).sort((a, b) => (b.p.evaded || 0) - (a.p.evaded || 0))[0];
  if (dodge?.p.evaded >= 8) add({ kind: 'dodge', p: dodge.p, g: dodge.g, n: dodge.p.evaded, rank: 7 });
  // The last blow can also be the farthest one: one story, not two.
  const b = out.find(h => h.kind === 'blow'), f = out.find(h => h.kind === 'far');
  if (b && f && b.k === f.k) { b.far = all.length > 1; out.splice(out.indexOf(f), 1); }
  return out.sort((x, y) => x.rank - y.rank).slice(0, 7);
}

/** Totals of each pilot of a team over the games of a match (or an event), from the scoreboards. */
export function totals(games, team) {
  const rows = new Map();
  for (const g of games) for (const p of g.board) {
    if (p.team !== team || !flew(p)) continue;
    const r = rows.get(p.player_key) || { key: p.player_key, nick: p.nick, n: 0, k: 0, d: 0, craft: new Map() };
    r.n++; r.k += p.air || 0; r.d += p.deaths || 0; r.nick = p.nick;
    for (const c of p.flown || [p.aircraft]) r.craft.set(c, (r.craft.get(c) || 0) + 1);
    rows.set(p.player_key, r);
  }
  return [...rows.values()].map(r => ({ ...r, craft: [...r.craft].sort((a, b) => b[1] - a[1]).map(x => x[0]) })).sort((a, b) => b.n - a.n || b.k - a.k);
}

/** Each pilot of the match on their own, over the games that have a replay: [{ key, p, side, crafts, n, k, d, fired, evaded, arms, far, top, fast }].
 *  Height, speed and distances come from the replay; kills, losses, launches and dodges from the scoreboard. */
export function profiles(list) {
  const rows = new Map();
  for (const { g, c } of list) for (const p of g.board.filter(flew)) {
    let r = rows.get(p.player_key);
    if (!r) rows.set(p.player_key, r = { key: p.player_key, p, team: p.team, crafts: [], n: 0, k: 0, d: 0, fired: 0, evaded: 0, arms: [], far: null, top: 0, fast: 0 });
    r.n++; r.k += p.air || 0; r.d += p.deaths || 0; r.fired += p.fired || 0; r.evaded += p.evaded || 0;
    for (const id of p.flown || [p.aircraft]) if (!r.crafts.includes(id)) r.crafts.push(id);
    if (!c) continue;
    for (const x of c.arms.get(p) || []) {
      const row = r.arms.find(y => y.w === x.w);
      if (row) { row.shots.push(...x.shots); row.k += x.k; } else r.arms.push({ w: x.w, shots: [...x.shots], k: x.k });
    }
    for (const k of c.kills) if (k.by === p && k.km != null && (!r.far || k.km > r.far.km)) r.far = k;
    for (const a of c.air) if (a.p === p) { const q = paced(a.tr); for (let i = 0; i < q.length; i += 5) { r.top = Math.max(r.top, q[i + 3]); r.fast = Math.max(r.fast, q[i + 4]); } }
  }
  return [...rows.values()].map(r => ({ ...r, arms: r.arms.sort((a, b) => b.shots.length - a.shots.length || b.k - a.k) })).sort((a, b) => b.k - a.k || a.d - b.d);
}
