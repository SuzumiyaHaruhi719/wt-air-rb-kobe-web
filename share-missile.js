// 导出图片 for one missile: a large picture of it, what it does, where it stands among missiles of its kind, its longest
// shots and the aircraft that fire it. With one aircraft chosen (发射飞机) every figure is that aircraft's own. The rankings page (cbMissileSource in app.js) and the pilot page (missileSource
// in pilot.js) bring the numbers, each figure exactly as the page writes it; this file only decides where they go.
import { esc, openShare, gallery, partsOf, pick, picture as load, seg, settle, SITE } from './share-card.js?v=ia-7';
import { W, PAD, INNER, WIDE, drawable, nameFace } from './share-sheet.js?v=ia-2';
import { footer, identity, method, picture, plate, section, splitCraft, toneOf, topline, twin } from './share-views.js?v=ia-2';
import { address, chosen, forget, header, lined, MISSILE, oops, rankedBy, read, table, uneven, where } from './share-rank.js?v=ia-10';

const RIGHT = W - PAD, COLS = 'carriers', HIDDEN = '匿名飞行员';
const KIND = { ir: ['红外弹', '红外制导'], sarh: ['半主动雷达弹', '半主动雷达制导'], arh: ['主动雷达弹', '主动雷达制导'] };
const kindOf = cls => KIND[cls] || ['导弹', ''];
const flat = head => head.replace(/(\w)\|/, '$1 ').replace('|', ''), nick = s => drawable(String(s || '').replace(/^\[[^\]]*\] */, ''));
/** Distances share one unit in the head, so that five columns still stand on one line. */
const short = { hitKm: '打中|射距 km', launchKm: '平均|射距 km', travelKm: '平均|路程 km', maxLaunchKm: '最远|一次 km', maxTravelKm: '最远|路程 km' };
/** What the image can hold: key, name in the dialog, part of the usual image. */
const PARTS = [['spread', '飞机差别', 1], ['hundred', '每 100 发', 1], ['compare', '和别的比', 1], ['record', '最远一次', 1], ['carriers', '飞机表', 1], ['method', '怎么算的', 1]];
/** The same for one aircraft: it is compared with the others, so the table of all of them stays out until asked for. */
const ONE = PARTS.slice(1).map(([key, name, on]) => [key, key === 'compare' ? '和其他飞机比' : name, key === 'carriers' ? 0 : on]);

// ── What the rankings page knows about a missile ────────────────────────────────────────────────
/** Its own row and every missile of the same kind under the page's filters, all of one snapshot. */
export async function fromBoard(src, say) {
  const state = { ...src.state('missiles'), q: '', page: 0, sort: 'kill', direction: 'desc' }, got = await read(src, state, 999, say), r = got.rows.find(x => x.id === src.mid);
  if (!r) throw oops('这个范围里没有这枚导弹的记录，换个范围再试');
  const same = got.rows.filter(x => x.cls === r.cls), rival = key => same.filter(x => src.score(x, key) > src.score(r, key)).length + 1;
  const name = src.weapon(r.id), full = address(src, { ...src.state('missiles'), q: name }, false), side = (id, rank, who) => ({ id, name: src.craft(id), br: src.br(rank), who });
  return {
    id: r.id, name, cls: r.cls, v: r.v, sure: shots(r.v) - r.v[3] < 0.5 ? 1 : r.v[3] / shots(r.v), figs: src.figures(r, 'missiles'), meta: where(src, state), scopeLabel: '数据截至 ' + src.stamp(got.asof),
    place: Object.fromEntries(['n', 'hit', 'kill', 'maxLaunchKm'].map(key => [key, rival(key)])), of: same.length,
    peers: same.map((x, i) => ({ id: x.id, place: i + 1, name: src.weapon(x.id), rate: rateOf(x.v), fig: src.figures(x, 'missiles').kill, thin: x.v[0] < src.THIN, mine: x === r })), uneven: uneven(src, state, same),
    best: r.best.map(b => b && { km: b.launch_distance_km, fly: b.missile_travel_km, sec: b.flight_time_s, map: src.map(b.map_name), when: src.when(b.start_time),
      by: side(b.launcher_craft, b.launcher_rank, b.launcher_game_id), to: side(b.victim_craft, b.victim_rank, b.victim_game_id) }),
    carriers: (key, direction) => src.carriers(r, key, direction).map(x => ({ ...x, key: x.id, size: x.score, name: src.craft(x.id), br: src.span(x.id), far: x.peaks[0], figs: src.figures({ v: x.v, maxLaunchKm: x.peaks[0], maxTravelKm: x.peaks[1] }, 'missiles') })),
    link: full, linkText: full.includes('q=') ? '扫码看这枚导弹' : '扫码看完整榜单', source: '数据来自这个范围里的 ' + src.num(got.room[0]) + ' 局公开录像。',
  };
}
const shots = v => v[10] ?? v[0], rateOf = v => v[2] / Math.max(1, shots(v)), hitOf = v => (v[11] ?? v[1]) / Math.max(1, shots(v));

/** Which of two aircraft is better by one figure, as the boards place their rows: the lower end of a rate counts, so few
 *  launches stand further down, and fewer than `least` stand last. 0: they share the place. */
function ahead(key, least) {
  const rate = key === 'kill' || key === 'hit', few = c => (rate && c.v[0] < least ? 1 : 0);
  const value = c => (key === 'maxLaunchKm' ? c.far ?? -1 : Math.round(1e9 * window.KobeStaticAPI.combatScore(c.v, [], key, true, true)));
  return (a, b) => few(a) - few(b) || value(b) - value(a);
}
export function placed(list, key, least) {
  const by = ahead(key, least);
  return [...list].sort((a, b) => by(a, b) || b.v[0] - a.v[0]);
}
/** The same number for equals: one more than the aircraft that are better. */
const placeOf = (list, c, key, least) => 1 + list.filter(x => ahead(key, least)(x, c) < 0).length;
/** The first three, one aircraft of each type: the F-35A of eight countries would fill the list otherwise. */
function leading(list) {
  const type = c => splitCraft(c.name)[0], out = list.filter((c, i) => list.findIndex(x => type(x) === type(c)) === i).slice(0, 3);
  return { list: out, note: [list.indexOf(out.at(-1)) >= out.length && '同型号只列一个'] };
}
const mixed = list => list.some((c, i) => i && rateOf(c.v) > rateOf(list[i - 1].v) + 1e-9);
/** Everything about the missile, seen from one of its aircraft. */
async function only(x, c, all, src) {
  const list = placed(all, 'kill', src.THIN), n = shots(c.v);
  return {
    ...x, craft: c, v: c.v, figs: c.figs, sure: n - c.v[3] < 0.5 ? 1 : c.v[3] / n, best: await c.best?.() || x.best.map(b => (b?.by.id === c.id ? b : null)), base: await x.baseOf?.(c) || null,
    place: Object.fromEntries(['n', 'hit', 'kill', 'maxLaunchKm'].map(key => [key, placeOf(all, c, key, src.THIN)])), of: all.length, uneven: mixed(list),
    peers: list.map(p => ({ id: p.id, place: placeOf(all, p, 'kill', src.THIN), name: p.name, rate: rateOf(p.v), fig: p.figs.kill, thin: p.v[0] < src.THIN, mine: p === c })), mean: { rate: rateOf(x.v), fig: x.figs.kill },
  };
}

async function collect(src, o, say, show) {
  say('读取数据');
  const whole = await src.missile(src, say), crafts = whole.carriers('n', 'desc'), one = o.craft && crafts.find(c => c.key === o.craft);
  src.crafts = crafts;
  src.total = whole.figs.n;
  if (document.querySelector('#shareCard [data-sm-open]')?.disabled) show({}); // the list of aircraft is known now
  if (o.craft && !one) throw oops('这个范围里没有这种飞机的记录，换一种再试');
  const x = one ? await only(whole, one, crafts, src) : whole, [group, guide] = kindOf(x.cls), person = x.person && (o.hide ? { name: HIDDEN, tag: '', title: '' } : { ...x.person, name: drawable(x.person.name) || '未命名', tag: drawable(x.person.tag) });
  const all = x.carriers(o.by, o.dir), shown = o.count === 'all' ? all : all.slice(0, Number(o.count)), heads = chosen(COLS), main = heads.findIndex(f => f.key === o.by);
  const close = x.peers ? near(x.peers) : [], solid = placed(crafts, 'kill', src.THIN).filter(c => c.v[0] >= src.THIN);
  // Up to three aircraft fit into one list; with more, the best and the busiest stand side by side
  const few = crafts.length <= 3, spread = one ? null : few || !solid.length ? { most: { list: few ? placed(crafts, 'kill', src.THIN) : crafts.slice(0, 3) }, title: crafts.length === 1 ? (whole.person ? '只用过这一种飞机' : '只有这一种飞机在打') : solid.length ? '哪种飞机打得好' : few ? '哪些飞机在打' : '发射最多' }
    : { best: leading(solid), most: leading(crafts) };
  say('载入图片');
  const units = [...(o.parts.carriers ? shown.map(c => c.id) : []), ...(one ? (o.parts.compare ? close.filter(Boolean).map(p => p.id) : []) : o.parts.spread ? [...(spread.best?.list || []), ...spread.most.list].map(c => c.id) : []), ...(o.parts.record ? x.best.filter(Boolean).flatMap(b => [b.by.id, b.to.id]) : [])];
  const [hero, small, avatar] = await Promise.all([gallery(one ? [one.id] : [], [x.id]), gallery(units, o.parts.compare && !one ? close.filter(Boolean).map(p => p.id) : [], 'sm'), person ? load(o.hide ? './avatars/cardicon_default.webp' : x.person.avatar) : null]);
  const d = {
    ...x, person, avatar, group, guide, hide: o.hide, notes: [], seed: 71, site: SITE, what: person ? '导弹战绩' : '导弹数据', small: small.weapon, img: hero.weapon.get(x.id), plane: one && hero.unit.get(one.id), close, spread,
    art: { unit: small.unit, weapon: hero.weapon }, thin: x.v[0] < src.THIN, num: src.num, pct: src.pct, ui: src.ui, MIN_N: src.THIN,
    shown: [...(one && hero.unit.get(one.id) ? [{ kind: 'unit', id: one.id, name: one.name }] : []), { kind: 'weapon', id: x.id, name: x.name }, ...(o.parts.carriers ? shown.slice(0, 2).filter(c => small.unit.get(c.id)).filter(c => c !== one).map(c => ({ kind: 'unit', id: c.id, name: c.name })) : [])],
  };
  const list = shown.map((c, i) => {
    const [head, tail] = splitCraft(c.name);
    return lined({ rank: String(i + 1), place: String(i + 1), name: head, sub: tail, img: small.unit.get(c.id), thin: c.v[0] < src.THIN, size: c.size, figs: heads.map(f => (c.figs[f.key] ?? '—').replace(' km', '')) }, heads, main);
  });
  d.planes = { rows: list, heads: heads.map(f => (short[f.key] ? { ...f, head: short[f.key] } : f)), main, slim: true, asc: o.dir === 'asc', podium: false, who: '飞机', seed: d.seed, notes: d.notes, total: all.length };
  const by = flat(MISSILE.find(f => f.key === o.by).head);
  d.order = '按' + (/^\w/.test(by) ? ' ' : '') + by + (o.dir === 'asc' ? '从低到高排' : '从高到低排');
  if (hero.offline) d.notes.push('图库没有连上，这张图不带图片');
  return d;
}

/** At most eight of the same kind: the first three, then this one with its neighbours. null: some are left out here. */
function near(list) {
  if (list.length <= 8) return list;
  const at = list.findIndex(x => x.mine), keep = new Set([0, 1, 2, at - 1, at, at + 1].filter(i => i >= 0 && i < list.length));
  for (let i = 3; keep.size < 7; i++) keep.add(i);
  return [...keep].sort((a, b) => a - b).flatMap((i, j, ids) => (j && i > ids[j - 1] + 1 ? [null, list[i]] : [list[i]]));
}

// ── The image ───────────────────────────────────────────────────────────────────────────────────
/** Six figures in two lines: [label, figure, unit, line below]. */
function board(s, y, cells) {
  const cw = INNER / 3, h = 158;
  s.rect(PAD, y, INNER, 2 * h, s.t.surface);
  let size = 50;
  while (size > 30 && cells.some(([, v, u]) => s.width(v, size, { weight: 700, face: WIDE }) + (u ? 40 : 0) > cw - 44)) size--;
  cells.forEach(([label, v, u, sub, hot], i) => {
    const x = PAD + cw * (i % 3) + 24, at = y + h * Math.floor(i / 3);
    s.text(label, x, at + 42, { size: 23, color: s.t.body, max: cw - 40, min: 18 });
    const w = s.text(v, x - 1, at + 97, { size, weight: 700, face: WIDE });
    if (u) s.text(u, x + w + 8, at + 96, { size: 23, color: s.t.body });
    if (sub) s.text(sub, x, at + 130, { size: 20, min: 16, color: hot ? s.t.mark : s.t.muted, weight: hot ? 700 : 400, max: cw - 40 });
    if (i % 3) s.hair(PAD + cw * (i % 3), at + 24, PAD + cw * (i % 3), at + h - 24, s.t.edge, 2);
  });
  s.hair(PAD + 24, y + h, RIGHT - 24, y + h, s.t.line, 2);
  return y + 2 * h;
}

/** 100 marks: brought somebody down, hit without that, missed. */
export const hundred = v => { const hit = Math.round(100 * hitOf(v)), kill = Math.min(hit, Math.round(100 * rateOf(v))); return [kill, hit - kill, 100 - hit]; };
function marks(s, y, v) {
  const [kill, hurt, miss] = hundred(v), step = INNER / 25, r = 12.5, { t } = s;
  for (let i = 0; i < 100; i++) {
    const x = PAD + step * (i % 25 + 0.5), at = y + r + 4 + step * Math.floor(i / 25);
    if (i < kill) s.disc(x, at, r, t.mark); else if (i < kill + hurt) s.disc(x, at, r, t.plate); else s.disc(x, at, r - 1.5, null, t.edge, 3);
  }
  y += 4 * step + 34;
  let x = PAD;
  for (const [n, text, fill, ring] of [[kill, '发打下敌机', t.mark], [hurt, '发打伤没打下', t.plate], [miss, '发没打中', null, t.edge]]) {
    s.disc(x + 11, y - 8, fill ? 10 : 9, fill, ring || null, 3);
    x += 32;
    x += s.text(String(n), x, y, { size: 30, weight: 700, face: WIDE }) + 8;
    x += s.text(text, x, y - 1, { size: 23, color: t.body }) + 44;
  }
  return y + 34;
}

function peers(s, d, y) {
  const { t } = s, craft = !!d.craft, top = Math.max(...d.peers.filter(x => !(craft && x.thin)).map(x => x.rate), d.mean?.rate || 0) || 1, x0 = craft ? 560 : 500, w = RIGHT - 130 - x0, h = craft ? 66 : 56, nx = craft ? PAD + 196 : PAD + 144, from = y;
  const bar = (mid, rate, fig, fill, ink) => {
    s.rect(x0, mid - 9, Math.max(3, w * Math.min(1, rate / top)), 18, fill); // a few launches may run past the scale: cut at its end
    s.text(fig, RIGHT - 14, mid + 9, { size: 25, weight: 700, face: WIDE, color: ink, align: 'right' });
  };
  for (const p of d.close) {
    if (!p) { for (const i of [-1, 0, 1]) s.disc(PAD + 47 + 12 * i, y + 12, 2.5, t.muted); y += 26; continue; }
    const mid = y + h / 2, ink = p.mine ? t.text : p.thin ? t.muted : t.body, [head, tail] = craft ? splitCraft(p.name) : [p.name, ''];
    if (p.mine) { s.rect(PAD, y, INNER, h, t.raised); s.rect(PAD, y, 5, h, t.mark); }
    s.text(p.place, PAD + 62, mid + 9, { size: 25, weight: 700, face: WIDE, color: p.mine ? t.mark : t.muted, align: 'right', max: 50, min: 16 });
    picture(s, craft ? d.art.unit.get(p.id) : d.small.get(p.id), PAD + 78, y + 2, craft ? 104 : 52, h - 4);
    s.text(head, nx, mid + (tail ? 0 : 9), { size: 26, min: 15, weight: p.mine ? 700 : 500, face: nameFace(head), color: ink, max: x0 - nx - 20 });
    if (tail) s.text(tail, nx, mid + 23, { size: 18, min: 14, color: p.mine ? t.body : t.muted, max: x0 - nx - 20 });
    bar(mid, p.rate, p.fig, craft && p.thin ? (p.mine ? t.muted : t.edge) : p.mine ? t.mark : t.edge, ink);
    y += h + 2;
  }
  if (!d.mean) return y + 14;
  // Everybody together: one line through all the bars, named at its end
  s.hair(PAD, y + 6, RIGHT, y + 6, t.line, 2);
  s.text('所有飞机平均', nx, y + 46, { size: 24, weight: 700, color: t.text });
  bar(y + 37, d.mean.rate, d.mean.fig, t.plate, t.text);
  s.hair(x0 + w * d.mean.rate / top, from, x0 + w * d.mean.rate / top, y + 28, t.plate, 2);
  return y + 78;
}

/** Which aircraft get the most out of it, and which fire it most: right below the main figure. */
function spread(s, d, y) {
  const { t } = s, { best, most, title } = d.spread, h = 86;
  const column = (x, w, title, note, list, hot) => {
    const tw = s.text(title, x, y + 34, { size: 28, weight: 700 });
    if (note) s.text(note, x + tw + 14, y + 33, { size: 19, color: t.muted, max: w - tw - 90, min: 15 });
    s.text('击落率', x + w, y + 33, { size: 19, color: t.muted, align: 'right' });
    list.forEach((c, i) => {
      const at = y + 52 + h * i, mid = at + h / 2, [head, tail] = splitCraft(c.name), img = d.art.unit.get(c.id), nx = x + (img ? 136 : 0), room = x + w - nx - 14, thin = c.v[0] < d.MIN_N;
      s.hair(x, at, x + w, at, t.edge, 1.5);
      picture(s, img, x, at + 8, 124, h - 16);
      const rate = s.text(c.figs.kill, x + w, mid - 1, { size: 31, weight: 700, face: WIDE, color: thin ? t.muted : hot && !i ? t.mark : t.text, align: 'right' }), shot = s.text(c.figs.n + ' 发', x + w, mid + 26, { size: 19, weight: 600, color: t.body, align: 'right' });
      s.text(head, nx, mid - 3, { size: 27, min: 16, weight: 700, face: nameFace(head), color: thin ? t.body : t.text, max: room - rate });
      if (tail) s.text(tail, nx, mid + 26, { size: 19, min: 13, color: t.muted, max: room - shot });
    });
  };
  s.sections.push(['飞机差别', y]);
  if (best) { const w = (INNER - 48) / 2; column(PAD, w, '打得最好', [...best.note, mixed(best.list) && '发射少的往后放'].filter(Boolean).join('，'), best.list, true); column(RIGHT - w, w, '发射最多', most.note[0] || '', most.list, false); }
  else column(PAD, INNER, title, '', most.list, most.list.length > 1 && most.list[0].v[0] >= d.MIN_N);
  return y + 52 + h * Math.max(best?.list.length || 0, most.list.length) + 34;
}

/** One pilot against everyone: the same bars as in the career image. */
function everyone(s, d, y) {
  const b = d.base, rows = [['命中率', hitOf(d.v), b[1] / b[0], d.v[11] ?? d.v[1], b[1]], ['击落率', rateOf(d.v), b[2] / b[0], d.v[2], b[2]]], max = Math.max(...rows.flatMap(r => [r[1], r[2]])) || 1;
  for (const [label, mine, all, got, theirs] of rows) {
    const diff = d.ui.rateDiff(got, shots(d.v), theirs, b[0]), tone = toneOf(s, diff, Math.min(d.v[0], b[0]), d.MIN_N);
    s.text(label, PAD, y + 40, { size: 28, weight: 700 });
    twin(s, 230, y + 10, 610, { value: mine, base: all, max, show: d.pct, tone, thin: d.thin });
    s.text(d.thin ? '发数太少' : !diff?.significant ? '差不多' : diff.d > 0 ? '比大家准' : '不如大家', RIGHT, y + 42, { size: 26, weight: 700, align: 'right', color: d.thin ? s.t.muted : tone || s.t.body });
    y += 82;
  }
  return y + 8;
}

/** One kill: how far, from which aircraft at which. */
function shot(s, d, y, b, value, label, other) {
  const { t } = s, ax = 356, w = 292, bx = RIGHT - w, w0 = s.text(value.toFixed(2), PAD - 2, y + 66, { size: 62, min: 40, weight: 700, face: WIDE, max: 226 });
  s.text('km', PAD + w0 + 6, y + 65, { size: 24, color: t.body });
  s.text(label, PAD, y + 104, { size: 22, color: t.body, max: ax - PAD - 16, min: 18 });
  s.text(other, PAD, y + 136, { size: 20, color: t.muted, max: ax - PAD - 16, min: 16 });
  const pics = [b.by, b.to].some(p => d.art.unit.get(p.id)), at = pics ? 136 : 58; // without pictures the names stand at the arrow
  [[b.by, ax, '发射'], [b.to, bx, '被打下']].forEach(([p, x, role]) => {
    const [head] = splitCraft(p.name), who = d.hide ? '' : nick(p.who);
    picture(s, d.art.unit.get(p.id), x, y - 2, w, 112);
    s.text(head + ' (' + p.br + ')', x + w / 2, y + at, { size: 25, min: 17, weight: 700, align: 'center', max: w });
    s.text(who ? role + '　' + who : role, x + w / 2, y + at + 30, { size: 20, min: 16, align: 'center', color: t.muted, max: w });
  });
  const m = (ax + w + bx) / 2, line = y + 60;
  s.hair(ax + w + 12, line, bx - 24, line, t.mark, 4);
  s.poly([[m + 28, line - 9], [m + 44, line], [m + 28, line + 9]], t.mark);
  s.text(b.map + '　' + b.when, PAD, y + 166, { size: 20, min: 16, color: t.muted, max: ax - PAD - 16 });
  return y + 204;
}

const terms = d => d.meta.replace(/。$/, '').split('，').slice(0, 5);
const among = (d, sep) => (d.craft ? d.of + ' 种飞机里第 ' : d.group + sep + '第 ');
/** The missile runs from the lower left to the upper right: its range of numbers stands above it, its best figure below. */
function alone(s, d, y) {
  const { t } = s, size = d.img ? 700 : 330;
  s.text(d.name, PAD - 4, y + 104, { size: 116, min: 54, weight: 700, face: nameFace(d.name), max: INNER + 8 });
  y += 128;
  headline(s, d, d.img ? 590 : 420, y + size - 300);
  if (d.img) s.image(d.img, 210, y - 6, size, size);
  if (d.guide) s.text(d.guide, PAD, y + 44, { size: 32, weight: 700, color: t.mark });
  terms(d).forEach((text, i) => s.text(text, PAD, y + (d.guide ? 90 : 40) + 38 * i, { size: 25, min: 20, color: t.body, max: 430 - 38 * i }));
  return y + size + 26;
}
/** One aircraft and this missile: the aircraft over the whole width, the missile below it beside the figure. */
function pair(s, d, y) {
  const { t } = s, [head, tail] = splitCraft(d.craft.name), { br } = d.craft;
  s.text(head, PAD - 4, y + 104, { size: 116, min: 54, weight: 700, face: nameFace(head), max: INNER + 8 });
  const w = s.text('用', PAD, y + 184, { size: 40, weight: 700, color: t.body });
  s.text(d.name, PAD + w + 16, y + 186, { size: 64, min: 36, weight: 700, face: nameFace(d.name), color: t.mark, max: INNER - w - 16 });
  s.text([tail, br && '权重 ' + br, d.guide].filter(Boolean).join('　'), PAD, y + 240, { size: 27, min: 20, max: INNER });
  // The aircraft's own ratings say more than the range that was asked for
  s.text(terms(d).filter(x => !br || !/^(全部权重|权重 )/.test(x)).join('　'), PAD, y + 278, { size: 23, min: 18, color: t.muted, max: INNER });
  y += 300;
  if (d.plane) { picture(s, d.plane, PAD - 10, y, INNER + 20, 460); y += 420; }
  headline(s, d, d.img ? 590 : 420, y);
  if (d.img) s.image(d.img, PAD + 66, y - 14, 330, 330);
  return y + 326;
}

function headline(s, d, px, py) {
  const { t } = s, { figs, v } = d, ph = 300, tx = px + 112;
  plate(s, px, py, ph, d.seed);
  const few = d.craft && d.thin; // too few launches for a percentage: say what happened instead
  if (!few) s.text('击落率', tx - 44, py + 58, { size: 27, weight: 600, color: t.on });
  if (d.place && d.of > 1) {
    const text = among(d, '') + d.place.kill, w = s.width(text, 26, { weight: 700 });
    s.rect(RIGHT - w - 28, py + 26, w + 28, 46, t.on);
    s.text(text, RIGHT - w - 14, py + 58, { size: 26, weight: 700, color: t.accent });
  }
  if (few) {
    s.text(figs.n + ' 发打下 ' + figs.kills + ' 架', tx - 24, py + 170, { size: 72, min: 40, weight: 700, color: t.on, max: RIGHT - tx + 6 });
    s.text('发射太少，先当参考', tx - 20, py + 226, { size: 28, min: 20, weight: 700, color: t.on, max: RIGHT - tx });
    return;
  }
  s.text(figs.kill, tx - 24, py + 184, { size: 124, min: 52, weight: 700, face: WIDE, color: t.on, max: RIGHT - tx + 24 });
  s.text(v[2] ? '平均 ' + (shots(v) / v[2]).toFixed(1) + ' 发打下 1 架' : '还没有打下过敌机', tx + 6, py + ph - 42, { size: 25, min: 18, weight: 600, color: t.on, max: RIGHT - tx - 6 });
}

export const missile = d => s => {
  const { t } = s, { figs, v } = d;
  topline(s, d, d.what);
  let y = 100;
  if (d.person) y = identity(s, d, 112, false) + 26;
  y = d.craft ? pair(s, d, y) : alone(s, d, y);
  if (d.spread && d.on('spread') && d.spread.most.list.length) y = spread(s, d, y);

  const rank = key => (d.place && d.of > 1 ? [among(d, '里') + d.place[key], d.place[key] <= 3] : ['', false]), far = d.best[0];
  y = board(s, y, [
    ['发射', figs.n, '发', ...rank('n')], ['打中', figs.hits, '发', '打下和打伤都算'], ['打下', figs.kills, '架', '只算真人'],
    ['命中率', figs.hit, '', ...rank('hit')], ['打中的平均射距', figs.hitKm, '', '发射时离敌机多远'], ['最远一次', figs.maxLaunchKm, '', ...(d.place ? rank('maxLaunchKm') : [far ? splitCraft(far.by.name)[0] + ' 打的' : '', false])],
  ]) + 34;

  if (d.on('hundred') && !(d.craft && d.thin)) y = d.thin ? s.para('只发射了 ' + figs.n + ' 发，成绩先当参考。', PAD, y + 26, INNER, { size: 26, color: t.body }) + 40 : marks(s, section(s, y, '每 100 发', '按命中率和击落率取整') + 4, v);
  if (d.on('compare') && d.peers?.length > 1) y = peers(s, d, section(s, y, '和其他' + (d.craft ? '飞机' : d.group) + '比', '一共 ' + d.of + ' 种，按击落率排' + (d.uneven ? '，发射少的往后放' : '')));
  if (d.on('compare') && d.base) y = everyone(s, d, section(s, y, '和大家比', '大家 = ' + d.baseLabel + (d.craft ? ' 开这种飞机打的 ' : ' 的 ') + d.num(d.base[0]) + ' 发'));
  if (d.on('record') && (d.best[0] || d.best[1])) {
    const [a, b] = d.best, one = !a || !b || a.fly === b.fly && a.km === b.km;
    y = section(s, y + 6, !one ? '最远的两次击杀' : a || !d.craft ? '最远的一次击杀' : '飞得最远的一次击杀') + 10;
    if (a) y = shot(s, d, y, a, a.km, '发射时离敌机', '飞了 ' + a.fly.toFixed(2) + ' km，' + a.sec.toFixed(1) + ' 秒');
    if (b && (!one || !a)) y = shot(s, d, y + (a ? 14 : 0), b, b.fly, '导弹飞过的路程', b.km.toFixed(2) + ' km 外发射，飞 ' + b.sec.toFixed(1) + ' 秒');
  }
  if (d.on('carriers') && d.planes.rows.length) {
    const { rows, total } = d.planes;
    y = section(s, y + 6, d.person ? '我用它的飞机' : '哪些飞机在打', (rows.length < total ? total + ' 种里的前 ' + rows.length + ' 种' : '一共 ' + total + ' 种') + (total > 1 ? '，' + d.order : ''));
    y = table(s, d.planes, y - 14) + 24;
  }
  if (!d.on('method')) return footer(s, d, y - 20);
  y = method(s, y - 6, [
    '打中包括打下、重创和临界伤害。只算敌方真人飞机，每发最多算一次。', d.sure < 1 ? '录像直接写明型号的占 ' + d.pct(d.sure) + '，其余按飞机能挂什么推算。' : '',
    d.craft && d.of > 1 ? '名次按击落率排，发射少的往后放，不到 ' + d.MIN_N + ' 发的排在最后。' : '',
    v[7] ? '平均射距用了测得到距离的 ' + d.num(Math.round(v[7])) + ' 发。' : '', d.planes.rows.some(r => r.thin) && d.on('carriers') || d.craft && d.on('compare') && d.close.some(p => p?.thin) ? '名字偏灰的飞机发射不到 ' + d.MIN_N + ' 发，先当参考。' : '',
  ]);
  return footer(s, d, y - 40);
};

// ── Dialog ──────────────────────────────────────────────────────────────────────────────────────
const ORDER = [['desc', '从高到低'], ['asc', '从低到高']];
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches, box = () => document.querySelector('#shareCard'), art = id => window.KobeArt?.html('unit', id) || '';
const plain = text => String(text).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ''), about = c => [c.br && '权重 ' + c.br, c.figs.n + ' 发'].filter(Boolean).join('　');
let list = null, held = null; // the open list of aircraft, and what it was opened for: { o, src }
const chevron = '<svg class="ui-icon" viewBox="0 0 16 16" aria-hidden="true"><path d="m4 6 4 4 4-4"/></svg>';
/** 发射飞机: a button with the present choice. It opens the list of every aircraft that fired this missile. */
function chooser(o, src) {
  held = { o, src };
  const c = src.crafts?.find(x => x.key === o.craft), name = c ? c.name : o.craft ? src.craft?.(o.craft) || '' : '全部飞机', small = c ? about(c) : src.crafts && !o.craft ? src.crafts.length + ' 种' : '';
  return `<div class="sc-field"><span class="sc-label" id="sm-label">发射飞机</span><button type="button" class="sm-open" data-sm-open aria-haspopup="dialog" aria-expanded="false" aria-labelledby="sm-label sm-now"${src.crafts ? '' : ' disabled'}>${c ? art(c.id) : ''}<span id="sm-now"><b>${esc(name)}</b> <small>${esc(small)}</small></span>${chevron}</button></div>`;
}
/** The button grows into the list, and the list folds back into the button. */
function unfold(el, back) {
  const b = box().querySelector('[data-sm-open]')?.getBoundingClientRect(), p = el.getBoundingClientRect(), side = n => Math.max(0, n) + 'px';
  if (calm() || !b || !el.animate) return Promise.resolve();
  const shut = { clipPath: `inset(${side(b.top - p.top)} ${side(p.right - b.right)} ${side(p.bottom - b.bottom)} ${side(b.left - p.left)} round 22px)` }, open = { clipPath: 'inset(0px 0px 0px 0px round 0px)' };
  return el.animate(back ? [open, shut] : [shut, open], { duration: back ? 200 : 300, easing: back ? 'cubic-bezier(0.4, 0, 0.2, 1)' : 'cubic-bezier(0.16, 1, 0.3, 1)', fill: back ? 'forwards' : 'none' }).finished.catch(() => {});
}
function openList() {
  const { o, src } = held, row = (key, id, name, small, words) => `<li role="option" id="sm-${esc(key || 'all')}" data-key="${esc(key)}" data-words="${esc(words)}" aria-selected="${key === o.craft}">${id ? art(id) : ''}<span><b>${esc(name)}</b><small>${esc(small)}</small></span></li>`;
  list?.remove();
  list = document.createElement('div');
  list.className = 'sm-list';
  list.setAttribute('role', 'dialog');
  list.setAttribute('aria-labelledby', 'sm-title');
  list.innerHTML = `<div class="sm-head"><button type="button" data-sm-close aria-label="返回">${chevron}</button><h3 id="sm-title">发射飞机</h3></div>
    <input type="search" id="sm-find" placeholder="搜飞机" aria-label="搜飞机" role="combobox" aria-expanded="true" aria-autocomplete="list" aria-controls="sm-rows" autocomplete="off" spellcheck="false" enterkeyhint="done">
    <ul id="sm-rows" role="listbox" aria-label="发射飞机" tabindex="-1">${row('', '', '全部飞机', src.total + ' 发', '')}${src.crafts.map(c => row(c.key, c.id, c.name, about(c), plain(c.name) + ' ' + plain(c.id))).join('')}</ul><p role="status"></p>`;
  box().append(list);
  box().querySelector('[data-sm-open]').setAttribute('aria-expanded', 'true');
  const now = list.querySelector('[aria-selected="true"]');
  aim(now);
  now?.scrollIntoView({ block: 'center' });
  // On a touch screen the keyboard would cover half of the list: there it comes when the field is tapped
  list.querySelector(matchMedia('(any-pointer: fine)').matches ? 'input' : 'ul').focus({ preventScroll: true });
  unfold(list, false);
}
async function closeList() {
  const el = list, button = box().querySelector('[data-sm-open]');
  if (!el) return;
  list = null;
  button?.setAttribute('aria-expanded', 'false');
  button?.focus({ preventScroll: true });
  el.inert = true;
  await unfold(el, true);
  el.remove();
}
const rows = () => [...list.querySelectorAll('li:not([hidden])')];
/** The line the Enter key takes. */
function aim(li) {
  list.querySelector('.is-at')?.classList.remove('is-at');
  li?.classList.add('is-at');
  const field = list.querySelector('input');
  if (li) field.setAttribute('aria-activedescendant', li.id); else field.removeAttribute('aria-activedescendant');
}
function take(li) {
  settle('craft', li.dataset.key);
  closeList();
}
document.addEventListener('click', e => {
  const at = e.target.closest?.('[data-sm-open], [data-sm-close], .sm-list li');
  if (!at) return;
  if (at.dataset.smOpen !== undefined) openList(); else if (at.dataset.smClose !== undefined) closeList(); else if (list) take(at);
});
document.addEventListener('input', e => {
  if (e.target.id !== 'sm-find' || !list) return;
  const asked = e.target.value.trim().split(/\s+/).map(plain).filter(Boolean), all = [...list.querySelectorAll('li')];
  for (const li of all) li.hidden = !asked.every(w => li.dataset.words.includes(w));
  const left = rows();
  aim(asked.length ? left[0] : list.querySelector('[aria-selected="true"]'));
  list.querySelector('ul').scrollTop = 0;
  list.querySelector('p').textContent = left.length ? '' : '没有这种飞机';
});
document.addEventListener('keydown', e => {
  if (!list || !box().open) return;
  if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeList(); return; }
  if (!list.contains(e.target) || e.isComposing || e.target.closest('button')) return;
  const all = rows(), at = all.indexOf(list.querySelector('.is-at')), to = { ArrowDown: at + 1, ArrowUp: at - 1 }[e.key];
  if (e.key === 'Enter' && at >= 0) { e.preventDefault(); take(all[at]); }
  if (to === undefined) return;
  e.preventDefault();
  const li = all[Math.max(0, Math.min(all.length - 1, to))];
  aim(li);
  li?.scrollIntoView({ block: 'nearest' });
}, true);
// The back gesture of a phone closes the list first, then the dialog
document.addEventListener('cancel', e => { if (list && e.target === box()) { e.preventDefault(); e.stopImmediatePropagation(); closeList(); } }, true);

const book = {
  kinds: { missile: '单枚导弹' }, first: '读取数据', cast: String, parts: kind => (kind === 'craft' ? ONE : PARTS), tied: 'carriers', collect, view: (o, d) => missile(d),
  options(o, src) {
    const columns = header(COLS, MISSILE, src.columns.keys, o.by, true); // known to the table even while its controls are away
    return chooser(o, src) + (!o.parts.carriers ? '' : seg('count', '飞机表', [['5', '前 5'], ['10', '前 10'], ['all', '全部']], o.count)
      + pick('by', '排序', MISSILE.map(f => '<option value="' + f.key + '"' + (f.key === o.by ? ' selected' : '') + '>' + flat(f.head) + '</option>').join('')) + seg('dir', '顺序', ORDER, o.dir)
      + columns);
  },
  picked(o, key) {
    if (key === 'by') rankedBy(COLS, o.by);
    if (key !== 'craft') return false;
    o.kind = o.craft ? 'craft' : 'missile';
    o.parts = partsOf(o.kind);
    return true;
  },
  title: (o, d) => '导弹长图：' + (d.craft ? d.craft.name + ' 用 ' : '') + d.name,
  fileName: (o, d) => ['KOBE', d.person && !o.hide ? d.person.name : '', d.craft?.name, d.name, new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Shanghai' }).format(Date.now()).replaceAll('-', '')].filter(Boolean).join('_').replace(/[\\/:*?"<>|\s\u0000-\u001f]+/g, '-') + '.png',
  start(src) { forget(COLS); list?.remove(); list = null; return { kind: src.only ? 'craft' : 'missile', craft: src.only || '', count: '10', by: src.columns.sort, dir: src.columns.direction }; },
};
/** source.only: the aircraft to start with. */
export const openMissile = (source, from) => openShare({ ...source, cache: new Map(), book }, { kind: 'missile', from });
