// 导出长图 for the ranking boards: the first 10 to 100 places, with the columns the visitor picks.
// The rows and every figure in them come from the page (cbRankSource in app.js, board() in tss_ui.js); this file
// asks for enough pages, keeps the choice of columns and draws. The tournament page uses the same view and controls.
import { openShare, redraw, esc, gallery, pick, seg, SITE } from './share-card.js?v=ia-7';
import { W, PAD, INNER, SANS, WIDE, drawable, nameFace } from './share-sheet.js?v=ia-2';
import { topline, footer, picture, plate, splitCraft } from './share-views.js?v=ia-2';

const RIGHT = W - PAD, PAGE = 25;
export const oops = text => Object.assign(Error(text), { quiet: true });

// ── Columns ─────────────────────────────────────────────────────────────────────────────────────
/** Heads in everyday words; | is where a long one breaks. The page's own term stands beside it in the list. */
export const HEADS = {
  kd: 'K/D', wr: '胜率', kr: '每局击杀', n: '人次', alive: '每局存活', pvp: 'K/D|只算玩家', pure: 'K/D|只算玩家', fire: '每局发弹', evade: '每局躲弹',
  kill: '击落率', hit: '命中率', kills: '击落数', hits: '命中数', maxLaunchKm: '最远击杀', hitKm: '命中弹|平均射距', launchKm: '平均射距', travelKm: '导弹平均|飞行路程', maxTravelKm: '飞得最远|的击杀',
};
/** [key, head, the page's term, options]. sub: written under the name instead of in a column. */
const field = (key, page, more) => ({ key, head: HEADS[key], page, ...more });
const AIR = [field('kd', 'K/D'), field('wr', '胜率'), field('kr', 'KR'), field('n', '出击人次'), field('alive', '人均存活'), field('pvp', '纯对位 K/D'), field('fire', '每局发射'), field('evade', '每局规避')];
const own = (key, head, page = head, more = {}) => ({ key, head, page, ...more });
const WHERE = [own('result', '胜负', '结果', { text: true }), own('map', '地图', '地图', { text: true, max: 170 }), own('time', '时长'), own('when', '开局', '开局')];
const SOLO = [own('d', '阵亡', '死亡'), own('score', '得分'), ...WHERE, own('ground', '打地面', '对地'), own('sea', '打船', '对海')];
const BOARDS = {
  aircraft: { name: '飞机强度榜', short: '飞机', who: '飞机', seed: 43, usual: ['kd', 'wr', 'kr', 'n'], list: AIR },
  missiles: { name: '导弹命中榜', short: '导弹', who: '导弹', seed: 47, usual: ['kill', 'hit', 'n', 'maxLaunchKm', 'guide'],
    list: [field('kill', '玩家击毁率'), field('hit', '命中率'), own('n', '发射数'), field('kills', '玩家击毁数'), field('hits', '命中数'), field('maxLaunchKm', '最远发射击杀'), field('hitKm', '平均命中发射距离'), field('launchKm', '平均发射距离'), field('travelKm', '平均飞行路程'), field('maxTravelKm', '飞得最远的击杀'), own('guide', '制导方式', '制导类型', { sub: true })] },
  players: { name: '玩家战神榜', short: '玩家', who: '玩家', seed: 53, named: true, usual: ['kd', 'wr', 'kr', 'n', 'craft'], list: [...AIR.map(f => (f.key === 'n' ? own('n', '局数', '出击局数') : f)), own('craft', '常用飞机', '主力机型', { sub: true })] },
  pvp: { name: '单局最高击杀榜', short: '单局击杀', who: '玩家', seed: 59, named: true, hall: 'k', usual: ['k', 'score', 'result', 'map'], list: [own('k', '击杀', '对空玩家'), own('ai', '打下 AI', '对空 AI'), ...SOLO],
    rule: '只算打下的真人玩家。一样多时，死得少、得分高的在前。' },
  ai: { name: '单局对空 AI 榜', short: '单局打 AI', who: '玩家', seed: 61, named: true, hall: 'ai', usual: ['ai', 'score', 'result', 'map'], list: [own('ai', '打下 AI', '对空 AI'), own('k', '击杀', '对空玩家'), ...SOLO],
    rule: '只算打下的 AI 飞机。一样多时，死得少、得分高的在前。' },
  launches: { name: '导弹发射对局榜', short: '单局发射', who: '这局发射最多的玩家', seed: 67, named: true, hall: 'total', usual: ['total', 't1', 't2', 'kills'],
    list: [own('total', '全场发射', '发射合计'), own('t1', '队伍 1'), own('t2', '队伍 2'), own('kills', '全场击杀', '对空玩家'), own('room', '房间权重'), ...WHERE.slice(1)], rule: '两队真人发射的导弹加在一起算。一样多时，击杀多的在前。' },
};
/** Every figure of one missile, also for the aircraft that fire it (share-missile.js). */
export const MISSILE = BOARDS.missiles.list.filter(f => !f.sub);
export const COUNTS = [10, 20, 50, 100].map(n => [String(n), '前 ' + n]);

const sets = new Map(), kept = new Map(); // board → its columns; board → the choice, when the browser stores nothing
const KEY = 'kobe.share.cols.';
function saved(id) {
  if (kept.has(id)) return kept.get(id);
  if (sets.get(id)?.page) return null;
  try { const list = JSON.parse(localStorage.getItem(KEY + id)); return Array.isArray(list) ? list : null; } catch { return null; }
}
function save(id, list) {
  kept.set(id, list);
  if (sets.get(id)?.page) return;
  try { if (list) localStorage.setItem(KEY + id, JSON.stringify(list)); else localStorage.removeItem(KEY + id); } catch { /* only for this visit */ }
}
/** Back to the columns of the page, for a list that follows it. */
export const forget = id => kept.delete(id);
/** The columns of a board in drawing order. The one it is ranked by is always among them, as on the page. */
export function chosen(id) {
  const { list, usual, lock, page } = sets.get(id), mine = saved(id), known = k => list.some(f => f.key === k);
  let keys = [...new Set((mine || usual).filter(known))];
  if (lock && (!mine && !page || !keys.includes(lock))) keys = [lock, ...keys.filter(k => k !== lock)];
  if (!keys.some(k => !list.find(f => f.key === k).sub)) keys.unshift(list.find(f => !f.sub).key);
  return keys.map(k => list.find(f => f.key === k));
}

const flat = head => head.replace(/(\w)\|/, '$1 ').replace('|', '');
const arrow = (key, name, step, off) => `<button type="button" data-sr-move="${step}" data-key="${key}" aria-label="${esc(name)}${step < 0 ? '往前' : '往后'}"${off ? ' disabled' : ''}><svg class="ui-icon" viewBox="0 0 16 16" aria-hidden="true"><path d="${step < 0 ? 'm4 10 4-4 4 4' : 'm4 6 4 4 4-4'}"/></svg></button>`;
function rowsHtml(id) {
  const { list, lock } = sets.get(id), on = chosen(id), cols = on.filter(f => !f.sub), rest = list.filter(f => !f.sub && !on.includes(f));
  return [...cols, ...rest, ...list.filter(f => f.sub)].map(f => {
    const name = flat(f.head), at = cols.indexOf(f), note = f.key === lock ? '按它排名' : f.sub ? '写在名字下面' : f.page !== name ? f.page : '';
    return `<li data-key="${f.key}"><label class="sc-check"><input type="checkbox" data-sr-col="${f.key}"${on.includes(f) ? ' checked' : ''}${f.key === lock ? ' disabled' : ''}><span>${esc(name)}${note ? ` <small>${esc(note)}</small>` : ''}</span></label>${at < 0 || cols.length < 2 ? '' : arrow(f.key, name, -1, !at) + arrow(f.key, name, 1, at === cols.length - 1)}</li>`;
  }).join('');
}
const told = id => chosen(id).map(f => flat(f.head)).join('、');
const inner = id => `<summary><span class="sc-label">表头</span><b>${esc(told(id))}</b></summary><ul>${rowsHtml(id)}</ul><button type="button" class="sr-reset" data-sr-reset>恢复默认</button>`;

/** The list of columns for the dialog. list: the board's columns; usual: what is ticked at first; lock: the ranked one;
 *  page: usual is what the page shows now, in its order, so nothing is remembered for the next time. */
export function header(id, list, usual, lock = '', page = false) {
  sets.set(id, { list, usual, lock, page });
  return `<details class="sr-cols" data-sr-set="${id}"${matchMedia('(min-width: 861px)').matches ? ' open' : ''}>${inner(id)}</details>`;
}
const host = () => document.querySelector('#shareCard .sr-cols');
/** Another board: the same block with other columns, open or closed as it was. */
export function swap(id, list, usual, lock = '') {
  sets.set(id, { list, usual, lock });
  const el = host();
  if (!el) return;
  el.dataset.srSet = id;
  el.innerHTML = inner(id);
}
/** The page has said which column ranks the board. */
export function rankedBy(id, lock) {
  const set = sets.get(id);
  if (!set || set.lock === lock) return;
  set.lock = lock;
  if (host()?.dataset.srSet === id) list(id);
}
/** Lines change places instead of being replaced; the keyboard stays on the control it used. */
function list(id) {
  const el = host(), at = el.contains(document.activeElement) ? document.activeElement : null, { srMove, srCol } = at?.dataset || {}, key = at?.closest('li')?.dataset.key;
  const draw = () => { el.querySelector('ul').innerHTML = rowsHtml(id); };
  if (window.KobeSiteChrome?.ui?.flip) window.KobeSiteChrome.ui.flip(() => el.querySelector('ul'), draw, { items: 'li', key: x => x.dataset.key }); else draw();
  el.querySelector('summary b').textContent = told(id);
  const line = key && el.querySelector(`li[data-key="${key}"]`);
  if (line) (srCol ? line.querySelector('input') : line.querySelector(`[data-sr-move="${srMove}"]:not(:disabled)`) || line.querySelector('button:not(:disabled)'))?.focus({ preventScroll: true });
}
document.addEventListener('change', e => {
  const key = e.target.dataset?.srCol, id = key && host()?.dataset.srSet;
  if (!id) return;
  const now = chosen(id).map(f => f.key).filter(k => k !== key);
  save(id, e.target.checked ? [...now, key] : now);
  list(id);
  redraw();
});
document.addEventListener('click', e => {
  const b = e.target.closest?.('[data-sr-move], [data-sr-reset]'), id = b && host()?.dataset.srSet;
  if (!id) return;
  if (b.dataset.srReset !== undefined) save(id, null);
  else {
    const all = chosen(id), cols = all.filter(f => !f.sub).map(f => f.key), at = cols.indexOf(b.dataset.key), to = at + Number(b.dataset.srMove);
    if (at < 0 || to < 0 || to >= cols.length) return;
    [cols[at], cols[to]] = [cols[to], cols[at]];
    save(id, [...cols, ...all.filter(f => f.sub).map(f => f.key)]);
  }
  list(id);
  redraw();
});

// ── The image ───────────────────────────────────────────────────────────────────────────────────
const LIFT = [1.2, 1.1, 1.1], SHIFT = 28; // the first three are set larger, with a wider picture
/** Columns side by side when they fit beside a readable name; otherwise each entry takes two or three lines of figures. */
function grid(s, d, tx, right) {
  const cols = d.heads, n = d.rows.length, REF = 24;
  const wide = cols.map((f, j) => Math.max(...d.rows.map((r, i) => (f.text ? 0.86 * s.width(r.figs[j], REF, { weight: 500 }) : s.width(r.figs[j], REF, { weight: 700, face: WIDE }) * (d.podium ? LIFT[i] || 1 : 1)))) / REF);
  const headW = (f, size) => Math.max(...f.head.split('|').map(t => s.width(t, size, { weight: 500 })));
  // Room for the name and the line under it; the second and the third start further right. First with names of a good
  // size, then with smaller ones: only after that does an entry take several lines.
  const room = (name, sub) => Math.min(310, Math.max(150, ...d.rows.map((r, i) => Math.max(name > 16 ? s.width(r.name, name, { weight: 700, face: nameFace(r.name) }) : Math.min(s.width(r.name, 16, { weight: 700, face: nameFace(r.name) }), s.width(r.name, 14, { weight: 700 })), Math.min(250, s.width(r.sub, sub))) + (d.podium && (i === 1 || i === 2) ? SHIFT : 0) + 6)));
  const need = room(20, 17);
  const cell = (f, j, size, h) => Math.max(Math.min(f.max || 999, wide[j] * size), headW(f, h));
  for (const least of [need, room(16, 16)]) for (let size = n > 50 ? 25 : 27; size >= 21; size--) {
    const w = cols.map((f, j) => cell(f, j, size, 19)), gap = Math.round(size * 0.95), total = w.reduce((a, b) => a + b + gap, 0);
    if (right - total - tx < least) continue;
    // Few narrow columns: spread them over the room no name needs
    const names = Math.max(...d.rows.map(r => Math.max(s.width(r.name, 31, { weight: 700, face: nameFace(r.name) }), s.width(r.sub, 19)))) + SHIFT + 30, more = Math.max(0, Math.min(46, (right - total - tx - names) / cols.length));
    let x = right;
    const at = Array(cols.length);
    for (let j = cols.length - 1; j >= 0; j--) { at[j] = x; x -= w[j] + gap + more; }
    return { tiers: 1, size, w, at, line: cols.map(() => 0), from: x + gap + more - 14 };
  }
  // Beside the name in two lines, or else under it over the whole width (stack)
  const tight = room(16, 16), plans = [[2, false, need], [2, false, tight], [2, true], [3, false, tight], [3, true], [4, true], [6, true]];
  for (const [tiers, stack, least] of plans) {
    const per = Math.ceil(cols.length / tiers), gap = 24;
    for (let size = 25; size >= 21; size--) {
      const w = Array.from({ length: per }, (_, c) => Math.max(...cols.map((f, j) => (j % per === c ? Math.max(cell(f, j, size, 17), s.width(flat(f.head), 14, { weight: 500 }) - 12) : 0)))), total = w.reduce((a, b) => a + b + gap, 0);
      if (stack ? right - total + gap < tx + SHIFT && tiers < 6 : right - total - tx < least) continue;
      const edge = [];
      let x = right;
      for (let c = per - 1; c >= 0; c--) { edge[c] = x; x -= w[c] + gap; }
      return { tiers: Math.ceil(cols.length / per), stack, step: stack && n > 20 ? 54 : 62, size, w: cols.map((_, j) => w[j % per]), at: cols.map((_, j) => edge[j % per]), line: cols.map((_, j) => Math.floor(j / per)), from: right - total };
    }
  }
}

export const rank = d => s => {
  const { t } = s;
  topline(s, d, d.what);
  const [board, count] = d.name.split('　'), wide = s.text(board, PAD - 2, 182, { size: 68, min: 40, weight: 700, max: INNER - 260 });
  s.text(count, PAD + 26 + wide, 182, { size: 68, weight: 700, color: t.mark });
  if (d.hero) { // the vehicle the picture is about, on one slanted band
    const x = RIGHT - 330, top = 84, foot = 296, lean = (foot - top) * 0.424;
    s.poly([[x + 84, top], [x + 196, top], [x + 196 + lean, foot], [x + 84 + lean, foot]], t.mark);
    s.poly([[x + 64, top], [x + 74, top], [x + 74 + lean, foot], [x + 64 + lean, foot]], t.mark);
    picture(s, d.hero, x - 40, top + 6, 370, foot - top - 6);
  }
  let y = Math.max(d.hero ? 296 : 0, s.para(d.meta, PAD, 236, d.hero ? INNER - 390 : INNER, { size: 25, lh: 1.5, color: t.body, lines: 4, balance: true })) + 34;
  y = table(s, d, y) + 14;
  for (const line of d.foot) y = s.para(line, PAD, y + 20, INNER, { size: 20, lh: 1.5, color: t.muted }) + 14;
  return footer(s, d, y - 14);
};

/** The picture of an entry, or the flags of a squad: up to three in one line, four in two. */
function pictures(s, r, x, y, w, h) {
  const n = r.imgs?.length || 0, gap = 6, wide = n === 4 ? 2 : n;
  if (n < 2) return picture(s, r.img, x, y, w, h);
  const lines = n / wide, fh = Math.min((w - gap * (wide - 1)) / wide / 1.5, (h - gap * (lines - 1)) / lines), fw = fh * 1.5;
  const x0 = x + (w - wide * fw - gap * (wide - 1)) / 2, y0 = y + (h - lines * fh - gap * (lines - 1)) / 2;
  r.imgs.forEach((img, i) => picture(s, img, x0 + (i % wide) * (fw + gap), y0 + Math.floor(i / wide) * (fh + gap), fw, fh));
}

/** The entries with their heads, from y down. Returns where they end. */
export function table(s, d, y) {
  const { t } = s, n = d.rows.length, dense = n > 50 ? 2 : n > 20 || d.slim ? 1 : 0, pics = d.rows.some(r => r.img), right = RIGHT - 16;
  const base = [80, 70, 62][dense], px = PAD + (d.slim ? 62 : 82), pw = !pics ? 0 : d.square ? base - 4 : 2 * base - 18, tx = px + pw + (pics ? 14 : 4);
  const g = grid(s, d, tx, right), tall = g.tiers > 1, NAME = g.stack ? 36 : 0, H = tall ? Math.max(base, NAME + g.step * g.tiers + (g.stack ? 10 : 18)) : base;
  if (tall && !s.draft) d.notes.push('表头选得多，每名的数据分成 ' + g.tiers + ' 行');

  const heads = (top, again) => {
    const two = d.heads.some(f => f.head.includes('|')), h = two ? 58 : 36;
    if (again) s.rect(PAD, top, INNER, h, t.bg);
    if (!again) s.text(d.who, tx, top + h - 12, { size: 19, color: t.muted, max: g.from - tx });
    d.heads.forEach((f, j) => {
      const lines = f.head.split('|'), main = j === d.main;
      lines.forEach((text, i) => s.text(text, g.at[j], top + h - 12 - 23 * (lines.length - 1 - i), { size: 19, weight: 500, color: main ? t.text : t.muted, align: 'right' }));
      if (main) { const x = g.at[j] + 8, m = top + h - 19, u = d.asc ? -4 : 4; s.poly([[x - 1, m - u], [x + 9, m - u], [x + 4, m + u]], t.mark); }
    });
    return top + h;
  };
  if (!tall) y = heads(y, false); else y += 4;

  // Bars only where they follow the order: with small samples moved down, a longer bar would stand below a shorter one.
  const top = Math.max(...d.rows.map(r => r.size || 0)) || 1, bars = d.asc || top <= 1.25 * (d.rows[0].size || 0);
  // Figures of one entry. up: how much larger than in a plain row.
  const figures = (r, y0, h, up, ink, soft, bar) => d.heads.forEach((f, j) => {
    const main = j === d.main, x = g.at[j], line = main && bars && !tall && r.size != null;
    const look = { size: g.size * (f.text ? 0.86 : tall ? Math.min(up, g.step < 60 ? 1 : 1.1) : up), min: f.text ? 12 : 15, weight: main ? 700 : f.text ? 500 : 600, face: f.text ? SANS : WIDE, color: main || soft !== t.muted ? ink : t.body, align: 'right', max: g.w[j] + 6 };
    if (tall) {
      const b = y0 + (h - g.step * g.tiers) / 2 + g.step * g.line[j];
      s.text(flat(f.head), x, b + g.step * 0.34, { size: 17, weight: 500, color: soft, align: 'right', max: g.w[j] + 14, min: 14 });
      s.text(r.figs[j], x, b + g.step * 0.81, look);
      return;
    }
    const b = y0 + h / 2 + g.size * up * 0.36 - (line ? 5 : 0);
    s.text(r.figs[j], x, b, look);
    if (!line) return;
    s.rect(x - g.w[j], b + 10, g.w[j], 5, bar[0], bar[2] || 1);
    s.rect(x - g.w[j], b + 10, Math.max(3, g.w[j] * Math.min(1, r.size / top)), 5, bar[1]);
  });

  d.rows.forEach((r, i) => {
    if (i && i % PAGE === 0 && n - i > 4 && !tall) y = heads(y + 6, true);
    const level = d.podium ? Math.min(i, 3) : 3;
    if (!level) { // the first place: the one block in the accent colour, with room for a long name
      const h = tall ? 92 + g.step * g.tiers + (g.stack ? 8 : 0) : 172, ph = g.stack ? 76 : Math.min(d.square ? 128 : 116, h - 36), box = !r.img ? 0 : d.square ? ph + 10 : 2 * ph, x = PAD + 128 + box, on = t.on;
      s.text(r.place, PAD - 4, y + h / 2 + 33, { size: 92, min: 40, weight: 700, face: WIDE, color: t.mark, max: 62 });
      plate(s, PAD + 98, y, h, d.seed, 40);
      if (r.img) pictures(s, r, PAD + (r.imgs?.length > 1 ? 142 : 112), y + (g.stack ? 8 : (h - ph) / 2), box - (r.imgs?.length > 1 ? 30 : 0), ph); // beside the slanted edge
      // The line about the entry stands beside the name, which makes room for it as long as it stays the largest text
      const font = { weight: 700, face: nameFace(r.name) }, free = right - x - 20 - s.width(r.sub, 17, { weight: 500 }), beside = s.width(r.name, 34, font) <= free;
      const inline = !tall && !r.sub && r.imgs?.length; // a squad: flags, name and figures on one line
      const w = s.text(r.name, x, inline ? y + h / 2 + 18 : y + 64, { size: 50, min: beside ? 34 : 28, ...font, color: on, max: inline ? g.from - x - 10 : beside ? free : right - x });
      const y1 = y + (tall ? 82 : 78) + (g.stack ? 6 : 0), h1 = h - (tall ? 90 : 88) - (g.stack ? 6 : 0);
      if (r.sub) s.text(r.sub, beside ? x + w + 20 : x, beside ? y + 62 : y1 + h1 / 2 + 8, { size: 22, min: 16, weight: 500, color: on, max: beside ? right - x - w - 20 : Math.max(120, g.from - x) });
      figures(r, inline ? y : y1, inline ? h : h1, LIFT[0], on, on, [on, on, 0.22]);
      y += h + 8;
      return;
    }
    const second = level < 3, h = second ? H + 30 : H, mid = y + (h - 6) / 2, bw = second && pics ? pw + SHIFT : pw, nx = tx + bw - pw;
    if (second) s.rect(PAD, y, INNER, h - 6, t.raised);
    else if (i % 2) s.rect(PAD, y, INNER, h - 6, t.surface);
    if (second) s.rect(PAD, y, 5, h - 6, t.mark);
    s.text(r.place, PAD + (d.slim ? 52 : 68), mid + (second ? 16 : 10), { size: second ? 44 : 27, min: 17, weight: 700, face: WIDE, color: second ? t.mark : t.body, align: 'right', max: 58 });
    pictures(s, r, px, y + 3, bw, h - 12);
    const size = second ? 31 : dense ? 25 : 27, room = (g.stack ? right : g.from) - nx - 4, name = r.thin ? t.body : t.text, slim = s.width(r.name, 16, { weight: 700, face: nameFace(r.name) }) > room; // one very long name takes the narrower face
    const wn = s.text(r.name, nx, g.stack ? y + (second ? 40 : 30) : r.sub ? mid - 1 : mid + size * 0.36, { size, min: slim ? 14 : 16, weight: 700, face: slim ? SANS : nameFace(r.name), color: name, max: room });
    if (r.sub) s.text(r.sub, g.stack ? nx + wn + 16 : nx, g.stack ? y + (second ? 39 : 29) : mid + (second ? 28 : 24), { size: 19, min: 16, color: t.muted, max: g.stack ? room - wn - 16 : room });
    figures(r, y + NAME, h - 6 - NAME, second ? LIFT[1] : 1, r.thin ? t.body : t.text, t.muted, [t.line, second ? t.mark : t.plate]);
    y += h;
  });
  return y;
}

/** Places as whole columns of text; for the image's data and for the tests. */
export const lined = (r, heads, main) => ({ ...r, value: r.figs[main < 0 ? 0 : main], extra: r.figs.filter((_, j) => j !== (main < 0 ? 0 : main)), heads: heads.map(f => f.key) });

// ── The strength boards ─────────────────────────────────────────────────────────────────────────
/** The first places as the page lists them: its own pages of 25, all of one snapshot. */
export async function read(src, state, want, say) {
  const key = JSON.stringify(state);
  let got = src.cache.get(key);
  for (let turn = 0; turn < 2; turn++) {
    if (!got) {
      const first = await src.load({ ...state, page: 0 });
      src.cache.set(key, got = { first, pages: [first.rows] });
    }
    const last = Math.ceil(Math.min(want, got.first.total) / PAGE), miss = [];
    for (let p = 1; p < last; p++) if (!got.pages[p]) miss.push(p);
    let done = 0;
    const more = await Promise.all(miss.map(async p => { const d = await src.load({ ...state, page: p }); say('读取榜单', ++done / miss.length); return [p, d]; }));
    if (more.every(([p, d]) => d.asof === got.first.asof && d.page === p)) {
      for (const [p, d] of more) got.pages[p] = d.rows;
      return { ...got.first, rows: got.pages.slice(0, last).flat().slice(0, want) };
    }
    src.cache.delete(key); // new data arrived in between: start over, never mix two states
    got = null;
  }
  throw Error('榜单刚好在更新，再试一次');
}

const GUIDE = { arh: '主动雷达', sarh: '半主动雷达', ir: '红外' };
/** One entry in the page's figures: { name, tag, sub, pic, figs by key }. */
function entry(src, id, state, r, has) {
  if (id === 'missiles') return { name: src.weapon(r.id), sub: has('guide') ? [GUIDE[r.cls]] : [], pic: r.id, f: src.figures(r, id) };
  if (id === 'aircraft') { const [head, tail] = splitCraft(src.craft(r.id)); return { name: head, sub: [state.merge === '0' ? '权重 ' + src.br(r.rank) : '各权重合计', tail], pic: r.id, f: src.figures(r, id) }; }
  const p = r.players?.[r.index], label = p ? p[0] : r.name || '', tag = /^\[([^\]]*)\]/.exec(label)?.[1] || '', name = label.replace(/^\[[^\]]*\] */, '');
  if (id === 'players') return { name, tag, sub: has('craft') ? [[...new Set(r.parts.slice(0, 2).map(x => src.craft(x[0]).split(' ')[0]))].join('、')] : [], pic: r.parts[0]?.[0], f: src.figures(r, id) };
  const where = { result: src.result(p[3], r.winner), map: src.map(r.map), time: src.time(r.duration), when: src.when(r.ts) };
  return { name, tag, sub: id === 'launches' ? ['自己 ' + p[11] + ' 发', src.craft(p[1])] : [src.craft(p[1]), src.br(p[2])], pic: p[1], size: id === 'launches' ? r.total_launches : p[id === 'ai' ? 6 : 4],
    f: id === 'launches' ? { ...where, total: src.num(r.total_launches), t1: String(r.team_launches[0]), t2: String(r.team_launches[1]), kills: String(r.total_kills), room: src.br(r.rank) }
      : { ...where, k: String(p[4]), ground: String(p[5]), ai: String(p[6]), sea: String(p[7]), d: String(p[8]), score: src.num(p[9]) } };
}

/** Version, time and battle ratings in one sentence. */
export function where(src, s) {
  const era = '2.' + String(s.era).slice(1), when = String(s.era) === '261' ? '' : src.period(s).replace(/^最新 · /, '').replace(/^(\S+) 调整 · .*$/, '$1 权重调整后').replaceAll(' · ', '，');
  const range = src.range(s);
  return [when.startsWith(era) ? '' : era + ' 版本', when, s.window === 'all' ? '' : '最近 ' + { '1d': '1 天', '7d': '7 天', '30d': '30 天' }[s.window], range === '全部权重' ? range : '权重 ' + range].filter(Boolean).join('，') + '。';
}
/** What is on the image, in one or two plain sentences. */
function scope(src, id, s, got, veil) {
  const b = BOARDS[id], q = String(s.q || '').trim(), start = where(src, s);
  if (b.hall) return start;
  const least = got.threshold > 1 ? { aircraft: '每架至少 ' + src.num(got.threshold) + ' 人次', missiles: '每种至少发射 ' + src.num(got.threshold) + ' 发', players: '每人至少飞 ' + src.num(got.threshold) + ' 局' }[id] + '，' : '';
  const by = flat(b.list.find(f => f.key === s.sort).head);
  return start + (q ? (veil ? '只看搜索结果，' : '只看搜索「' + drawable(q) + '」的结果，') : '') + (id === 'aircraft' && s.merge === '1' ? '同一架飞机的各个权重合在一起算，' : '') + least + '按' + (/^\w/.test(by) ? ' ' + by + ' ' : by) + (s.direction === 'asc' ? '从低到高排' : '从高到低排') + (uneven(src, s, got.rows) ? '，' + ({ missiles: '发射', players: '局数' }[id] || '人次') + '少的往后放。' : '。');
}
/** The careful order puts small samples lower, so the figures do not always run in one direction: the image has to say so. */
export const uneven = (src, s, rows) => s.style === 'robust' && rows.some((r, i) => i && (s.direction === 'asc' ? -1 : 1) * (src.size(r, s.sort) - src.size(rows[i - 1], s.sort)) > 1e-9);

/** What a reader has to know about the order, only when it applies to the rows on the image. */
function footnotes(src, id, s, rows) {
  const b = BOARDS[id], thin = rows.filter(r => r.v?.[0] < src.THIN).length, unit = { missiles: '发射', players: '局数' }[id] || '人次';
  if (b.hall) return [b.rule];
  const out = [], near = rows.filter((r, i) => i && src.same(r.v, rows[i - 1].v, s.sort)).length;
  if (near) out.push(near === rows.length - 1 ? '挨着的名次差距都很小，可以看成并列。' : rows.length + ' 名里有 ' + near + ' 名和上一名差距很小，可以看成并列。');
  if (thin) out.push('名字偏灰的' + unit + '不到 ' + src.THIN + '，先当参考。');
  return out;
}

export function address(src, s, veil) {
  const make = skip => { const p = new URLSearchParams(); for (const [k, v] of Object.entries(src.defaults)) if (!['page', 'record', ...skip].includes(k) && String(s[k]).trim() !== String(v)) p.set(k, String(s[k]).trim()); return 'https://' + SITE + '/#combat' + (p.size ? '?' + p : ''); };
  const full = make(veil ? ['q'] : []);
  return full.length > 200 ? make(['q']) : full; // the code holds about 210 characters
}

async function collect(src, o, say) {
  const id = o.board, b = BOARDS[id], state = stateOf(src, o), veil = o.hide && !!b.named, lock = b.hall || state.sort;
  say('读取榜单');
  const got = await read(src, state, Number(o.count), say), n = got.rows.length;
  if (!n) throw oops('这个范围里没有记录，把权重范围放宽一点');
  const picked = chosen(id), heads = picked.filter(f => !f.sub), has = k => picked.some(f => f.key === k), main = heads.findIndex(f => f.key === lock);
  const list = got.rows.map(r => entry(src, id, state, r, has)), kind = id === 'missiles' ? 'weapon' : 'unit', ids = list.map(x => x.pic).filter(Boolean);
  say('载入图片');
  const art = await (kind === 'unit' ? gallery(ids, [], 'sm') : gallery([], ids, 'sm'));
  const d = {
    id, state, hide: veil, notes: [], seed: b.seed, site: SITE, what: '强度排行榜', scopeLabel: '数据截至 ' + src.stamp(got.asof), who: b.who, square: kind === 'weapon', heads, main, asc: !b.hall && state.direction === 'asc', art,
    name: b.name + '　前 ' + n, meta: scope(src, id, state, got, veil), foot: footnotes(src, id, state, got.rows), total: got.total,
    rows: list.map((x, i) => lined({
      rank: String(i + 1), place: String(i + 1), name: veil ? '玩家 ' + (i + 1) : drawable(x.name) || '未命名', img: art[kind].get(x.pic), thin: !b.hall && got.rows[i].v[0] < src.THIN,
      sub: [veil || !x.tag ? '' : '[' + drawable(x.tag) + ']', ...x.sub].filter(Boolean).join(' · '), size: b.hall ? x.size : src.size(got.rows[i], state.sort), figs: heads.map(f => x.f[f.key] ?? '—'),
    }, heads, main)),
    link: address(src, state, veil && b.named), linkText: '扫码看完整榜单',
    source: '数据来自这个范围里的 ' + src.num(got.room[0]) + ' 局公开录像。',
  };
  d.podium = !d.asc;
  const pics = [...new Set(ids)].filter(x => art[kind].get(x));
  d.shown = pics.slice(0, 3).map(x => ({ kind, id: x, name: kind === 'unit' ? src.craft(x) : src.weapon(x) }));
  if (n < Number(o.count)) d.notes.push('这个范围里只有 ' + n + ' 个');
  if (art.offline && !pics.length) d.notes.push('图库没有连上，这张图不带图片');
  return d;
}

/** The battle ratings to rank: the page's own range at first, then whatever is picked here. */
const stateOf = (src, o) => ({ ...src.state(o.board), lo: Number(o.lo), hi: Number(o.hi) });
function ranges(o, src) {
  const all = Array.from({ length: src.top + 1 }, (_, i) => i), list = now => all.map(i => `<option value="${i}"${String(i) === now ? ' selected' : ''}>${src.br(i)}</option>`).join('');
  return `<div class="sr-range">${seg('band', '权重', src.presets.map(([name, lo, hi]) => [lo + '-' + hi, lo === 0 && hi === src.top ? '全部' : name]), o.lo + '-' + o.hi)}<div>${pick('lo', '从', list(o.lo))}${pick('hi', '到', list(o.hi))}</div></div>`;
}
const lockOf = (src, id) => BOARDS[id].hall || src.state(id).sort;
const book = {
  kinds: { rank: '榜单' }, first: '读取榜单', cast: String, collect, view: (o, d) => rank(d),
  nameless: o => !BOARDS[o.board].named,
  options: (o, src) => `<div class="sr-boards">${seg('board', '榜单', Object.entries(BOARDS).map(([id, b]) => [id, b.short]), o.board)}</div>` + seg('count', '数量', COUNTS, o.count) + ranges(o, src) + header(o.board, BOARDS[o.board].list, BOARDS[o.board].usual, lockOf(src, o.board)),
  picked(o, key, src) {
    if (['band', 'lo', 'hi'].includes(key)) {
      if (key === 'band') [o.lo, o.hi] = o.band.split('-');
      else if (Number(o.lo) > Number(o.hi)) o[key === 'lo' ? 'hi' : 'lo'] = o[key]; // the other end comes along
      for (const end of ['lo', 'hi']) document.querySelector(`#shareCard [data-sc-pick="${end}"]`).value = o[end];
      o.band = o.lo + '-' + o.hi;
      for (const b of document.querySelectorAll('#shareCard [data-sc="band"]')) b.setAttribute('aria-pressed', String(b.dataset.scVal === o.band));
      return false;
    }
    if (key !== 'board') return false;
    swap(o.board, BOARDS[o.board].list, BOARDS[o.board].usual, lockOf(src, o.board));
    document.querySelector('#shareCard [data-sc-hide]').closest('label').hidden = book.nameless(o);
    return false; // the block above is already up to date; the switch keeps its sliding plate
  },
  title: (o, d) => '榜单长图：' + d.name,
  fileName: (o, d) => ['KOBE', d.name.replace('　', '_').replaceAll(' ', ''), new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Shanghai' }).format(Date.now()).replaceAll('-', '')].join('_') + '.png',
  start: src => { const { lo, hi } = src.state(src.board); return { kind: 'rank', board: src.board, count: '10', lo: String(lo), hi: String(hi), band: lo + '-' + hi }; },
};
export const openRank = (source, from) => openShare({ ...source, cache: new Map(), book }, { kind: 'rank', from });
