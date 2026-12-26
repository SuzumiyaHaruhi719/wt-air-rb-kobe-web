// 科比率 and K/D of every air battle and of ground battles: reads kd/ (schema KD1), and says the figures in plain words.
// Used by kd-all.js (home page and rankings), pilot_kd.js and share-kd.js. Nothing here is asked for before a visitor needs it.
export const WINDOWS = [['24h', '24 小时'], ['7d', '7 天'], ['all', '全部']];
export const NATIONS = ['usa', 'germany', 'ussr', 'britain', 'japan', 'china', 'italy', 'france', 'sweden', 'israel'];
export const MIN = 30; // fewer than this: said so, never ranked
export const RULE = '补位的机器人算击杀，地图上的 AI 单位不算。';

const net = () => window.KobeSiteChrome.net;
const chrome = () => window.KobeSiteChrome;

// ── Files ───────────────────────────────────────────────────────────────────────────────────────
let index = null, readAt = 0, asking = null;
const files = new Map();
/** The list of what is there. Read again after ten minutes, when the next hourly update may be out. */
export function open(fresh = false) {
  if (index && !fresh && Date.now() - readAt < 600000) return Promise.resolve(index);
  return asking ||= net().fetchJson('./kd/index.json?t=' + Math.floor(Date.now() / 60000), { init: { cache: 'no-store' } }).then(got => {
    if (got?.schema !== 'KD1') throw Error('数据格式不认识');
    if (got.asof !== index?.asof) files.clear();
    readAt = Date.now();
    return (index = got);
  }).catch(problem => {
    if (index) return index; // an old answer is better than none
    throw problem.kobeFatal ? Object.assign(Error('这部分数据还没有放上来，过一会儿再看。'), { missing: true }) : problem;
  }).finally(() => { asking = null; });
}
/** One line of figures. */
export const stat = ([n, games, hits, lo, hi, kdN, k, d, gaps, , , , rateOK, kdOK]) => ({ n, games, hits, lo, hi, kdN, k, d, gaps, rateOK, kdOK });
async function file(name) {
  const { asof } = await open();
  if (!files.has(name)) {
    const job = net().fetchJson('./kd/' + name + '.json?v=' + asof);
    files.set(name, job);
    job.catch(() => files.delete(name));
  }
  const got = await files.get(name);
  if (got.asof === asof || index.asof !== asof) return got;
  files.delete(name); // published while we were reading: ask for the list again, once
  await open(true);
  return net().fetchJson('./kd/' + name + '.json?v=' + index.asof);
}
/** mode: 'air' | 'ground'. Rows { br (0 = all), nation ('' = all), ...figures }. */
export async function table(mode, window) {
  const got = await file(mode + '-' + window);
  return { asof: got.asof, rows: got.rows.map(([br, nation, ...v]) => ({ br, nation, ...stat(v) })) };
}
export async function crafts(window) {
  const got = await file('craft-' + window);
  return { asof: got.asof, rows: got.rows.map(([id, br, nation, ...v]) => ({ id, br, nation, ...stat(v) })) };
}
/** 陆战单车: every vehicle from the players' official records (kd/units-ground.json, schema KD1-UNITS). null when it has
 *  not been published. Rows carry the file's own columns; nation: its country. */
export async function units() {
  const idx = await open();
  if (!idx.unitsGround) return null;
  const name = 'units-ground';
  if (!files.has(name)) {
    const job = net().fetchJson('./kd/' + name + '.json?v=' + idx.asof).then(got => {
      if (got?.schema !== 'KD1-UNITS') throw Error('数据格式不认识');
      return { asof: got.asof, players: got.players, rows: got.rows.map(v => { const r = Object.fromEntries(got.cols.map((key, i) => [key, v[i]])); r.nation = r.country; return r; }) };
    });
    files.set(name, job);
    job.catch(() => files.delete(name));
  }
  return files.get(name).catch(problem => { if (problem.kobeFatal) return null; throw problem; });
}
export const summary = (idx, mode, window) => { const row = idx.summary.find(r => r[0] === mode && r[1] === window); return row ? stat(row.slice(2)) : null; };

export const shardOf = key => (key.charCodeAt(0) ^ (key.charCodeAt(1) << 3) & 255).toString(16).padStart(2, '0');
/** One pilot: { ground: { all, 7d, 24h }, air: {…} } or null when no battle of theirs is there. */
export async function pilot(key) {
  if (!/^[A-Za-z0-9_-]{16}$/.test(key || '')) return null;
  const idx = await open(), part = shardOf(key), name = 'p' + part;
  if (!idx.players.includes(part)) return null;
  if (!files.has(name)) {
    const job = net().fetchBytes('./kd/' + name + '.json.gz?v=' + idx.asof).then(async raw => {
      const zipped = new Uint8Array(raw, 0, 2);
      const text = zipped[0] === 31 && zipped[1] === 139 ? await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'))).text() : new TextDecoder().decode(raw);
      return JSON.parse(text);
    });
    files.set(name, job);
    job.catch(() => files.delete(name));
  }
  const all = await files.get(name), rows = Object.hasOwn(all, key) ? all[key] : null;
  if (!rows?.length) return null;
  const out = {};
  for (const [mode, window, ...v] of rows) (out[mode] ||= {})[window] = stat(v);
  return out;
}

let names = null;
/** What the game calls the older aircraft. Without the list an id is spelled out. */
export function craftNames() {
  return names ||= net().fetchJson('./craft-names.json?v=ia-1').catch(() => { names = null; return {}; });
}

// ── Figures ─────────────────────────────────────────────────────────────────────────────────────
export const num = n => Number(n).toLocaleString('en-US');
export const pct = p => (p > 0 && p < .0005 ? '<0.1%' : p < 1 && p > .9995 ? '>99.9%' : (100 * p).toFixed(1) + '%');
export const whole = p => (p > 0 && p < .01 ? '<1%' : p < 1 && p > .99 ? '>99%' : Math.round(100 * p) + '%');
export const brText = br => (br ? br.toFixed(1) : '全部权重');
export const rankOf = br => (Math.floor(br + .001) - 1) * 3 + { 0: 0, 3: 1, 7: 2 }[Math.round(br * 10) % 10];
export const brOf = rank => +(1 + Math.floor(rank / 3) + [0, .3, .7][rank % 3]).toFixed(1);
export const rate = s => (s.n ? s.hits / s.n : 0);
export const ratio = s => s.k / Math.max(1, s.d);
export const kdText = s => (s.kdN ? ratio(s).toFixed(2) : '—');
export const kdStat = s => ({ k: s.k, den: Math.max(1, s.d) });
export const when = stamp => chrome().formatTime(stamp, { style: 'short', separator: '/' });

const Z = 1.959964;
/** People in one match share a room, so n seats say less than n matches. The files give the range of one rate;
 *  this finds the sample size behind it, so the other rates of the same row get a range of the same kind. */
export function effective(s) {
  if (!s.n) return 0;
  const p = rate(s), z2 = Z * Z, width = m => 2 * Z * Math.sqrt(p * (1 - p) / m + z2 / (4 * m * m)) / (1 + z2 / m), want = s.hi - s.lo;
  let few = .5, many = s.n;
  if (width(many) >= want) return many;
  for (let i = 0; i < 48; i++) { const mid = (few + many) / 2; if (width(mid) > want) few = mid; else many = mid; }
  return many;
}
/** The four kinds of room: nobody above you, 0.3, 0.7 and 1.0 above. */
export function levels(s) {
  const m = effective(s);
  return s.gaps.map((count, step) => {
    const p = s.n ? count / s.n : 0, range = (m && chrome().ui.wilson(p * m, m)) || { lo: 0, hi: 1 };
    return { step, count, p, lo: range.lo, hi: range.hi };
  });
}
/** The highest room anybody was in, over the whole time: the last day alone may not have reached it. */
export async function ceiling(mode) {
  const { rows } = await table(mode, 'all');
  return Math.max(...rows.filter(r => r.br && !r.nation).map(r => rankOf(r.br) + r.gaps.findLastIndex(Boolean)));
}
/** Is one rate surely higher than the other? */
export const differs = (a, b) => chrome().ui.rateDiff(rate(a) * effective(a), effective(a), rate(b) * effective(b), effective(b));

/** 0.31 → 约 3 成, 0.34 → 约 3 成半. */
export function tenths(p) {
  if (p <= 0) return '没有';
  if (p < .04) return '不到半成';
  if (p >= .95) return p === 1 ? '全部' : '几乎全部';
  const t = Math.round(20 * p) / 2;
  return t === 5 ? '约一半' : t < 1 ? '约半成' : '约 ' + Math.floor(t) + ' 成' + (t % 1 ? '半' : '');
}
export const STEPS = ['你是顶', '高 0.3', '高 0.7', '高 1.0，被拉满'];
/** The BR of a room n steps above yours. */
export const above = (br, step) => brOf(rankOf(br) + step);
