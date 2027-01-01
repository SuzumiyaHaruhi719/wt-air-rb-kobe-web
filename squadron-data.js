// 联队战：读数据、算比例、把编号变成名字。No page code here: squadron.js, squadron-heat.js, share-squadron.js,
// pilot_squadron.js and the tests all use this file. Format of the files: index.json plus gzipped lists named by content.

/** Where each kind of battle publishes its index. Ground, mixed and naval leagues and random ground battles use the
 *  same files; adding one here gives it this page (squadron.html?kind=…). */
export const KINDS = {
  clan: { name: '联队战', index: './sqb/index.json', side: '联队' },
};
const chrome = () => globalThis.KobeSiteChrome;

// ── Address ─────────────────────────────────────────────────────────────────────────────────────
export const VIEWS = { home: '总览', teams: '联队', pilots: '选手', units: '载具', records: '纪录', heat: '热力图' };
const TEXT = ['season', 'br', 'clan', 'key', 'q', 'map', 'type', 'sort', 'dir', 'sid', 'layer', 'look', 't', 'plane'];
export function readUrl(search) {
  const p = new URLSearchParams(search), st = Object.fromEntries(TEXT.map(k => [k, (p.get(k) || '').slice(0, 120)]));
  st.kind = Object.hasOwn(KINDS, p.get('kind')) ? p.get('kind') : 'clan';
  if (!/^[\w-]{16}$/.test(st.key)) st.key = '';
  // Which season (counted from the first one recorded; empty: the current one) and which bracket of it (empty: its
  // latest; 'all': the whole season).
  if (!/^\d{1,3}$/.test(st.season)) st.season = '';
  if (st.br !== 'all' && !(Number(st.br) > 0)) st.br = '';
  if (st.plane !== 'air') st.plane = '';
  st.view = Object.hasOwn(VIEWS, p.get('view')) ? p.get('view') : st.clan ? 'teams' : st.key ? 'pilots' : 'home';
  if (!/^[0-9a-f]{16}$/.test(st.sid)) st.sid = '';
  st.at = Math.max(0, Math.floor(Number(p.get('at')) || 0));
  st.page = Math.max(0, Math.floor(Number(p.get('page')) || 0));
  st.home = p.get('home') === '2' ? 2 : 1;
  return st;
}
export function writeUrl(st) {
  const p = new URLSearchParams(), own = { home: ['q'], teams: ['clan', 'q', 'map', 'sort', 'dir', 'page'], pilots: ['key', 'q', 'sort', 'dir', 'page'], units: ['type', 'sort', 'dir', 'q'], records: [], heat: ['map', 'plane', 'layer', 'look', 'home', 't'] }[st.view];
  if (st.kind !== 'clan') p.set('kind', st.kind);
  if (st.view !== 'home') p.set('view', st.view);
  for (const k of ['season', 'br']) if (st[k]) p.set(k, st[k]);
  for (const k of own) if (st[k] && !(k === 'home' && st.home === 1)) p.set(k, String(st[k]));
  if (st.sid) { p.set('sid', st.sid); if (st.at) p.set('at', String(st.at)); }
  const s = p.toString();
  return s ? '?' + s : '';
}

// ── Seasons and rating brackets ─────────────────────────────────────────────────────────────────
/** The set of battles an address asks for. A season runs from the highest official cap down to the lowest; the index
 *  lists seasons and their brackets newest first. `file` is null when the publisher has not split the data yet. */
export function choose(root, season = '', br = '') {
  const list = root.seasons || [];
  if (!list.length) return { id: 0, season: null, period: null, br: '', file: null, current: true };
  const at = season === '' ? 0 : Math.max(0, list.length - 1 - Number(season)), s = list[at] || list[0], i = list.indexOf(s);
  const period = br === 'all' ? null : s.periods.find(p => String(p.br) === String(br)) || s.periods[0];
  return { id: list.length - 1 - i, season: s, period, br: period ? String(period.br) : 'all', file: (period || s).index, current: i === 0 };
}
export const seasonName = (root, id) => { const n = root.seasons?.length || 1; return id === n - 1 ? '本赛季' : id === n - 2 ? '上赛季' : '第 ' + (id + 1) + ' 个赛季'; };
export const bracketName = br => (br === 'all' ? '整个赛季' : '权重 ' + Number(br).toFixed(1));

// ── Files ───────────────────────────────────────────────────────────────────────────────────────
async function plain(buf) {
  const b = new Uint8Array(buf);
  return b[0] === 31 && b[1] === 139 ? new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).json() : JSON.parse(new TextDecoder().decode(b));
}
/** One kind's data. Every file is read once, when somebody needs it; a failed read may be tried again. */
export function openData(kind = 'clan', { base = KINDS[kind].index, fetcher = null } = {}) {
  const at = typeof document === 'undefined' ? base : new URL(base, document.baseURI).href, kept = new Map();
  const bytes = async (name, init) => (fetcher ? fetcher(name) : chrome().net.fetchBytes(new URL(name, at).href, { init }));
  const once = (key, make) => { if (!kept.has(key)) { const job = make(); kept.set(key, job); job.catch(() => kept.delete(key)); } return kept.get(key); };
  // Names carry the hash of the content, so a stored copy is never out of date.
  const file = name => once(name, async () => {
    const sha = /_([0-9a-f]{16})\.bin$/.exec(name)?.[1], cache = !fetcher && sha && chrome().cache, had = cache && await cache.get('sqb/' + name, sha, 'squadron');
    if (had) try { return await plain(had); } catch { cache.del?.('sqb/' + name, sha, 'squadron'); }
    const got = await bytes(name);
    if (cache) cache.put('sqb/' + name, sha, got, 'squadron').catch(() => {});
    return plain(got);
  });
  const data = {
    /** `root` is the entry (every battle); `index` is the set on show, the root until `use` picks a season or bracket. */
    kind, root: null, index: null, asked: null, file,
    open: () => once('index', async () => { const x = await plain(await bytes('index.json', { cache: 'no-cache' })); if (x?.v !== 1) throw Error('数据格式比网页新，刷新页面再试'); data.index ||= x; return (data.root = x); }),
    async use(season = '', br = '') {
      const root = await data.open(), want = choose(root, season, br), index = want.file ? await file(want.file) : root;
      data.index = index; data.asked = season + '/' + br;
      return want;
    },
    /** Where a clan or a pilot did play: [{ id, br, start, end, games, name }], newest first. */
    async played(kind, key) {
      const root = await data.open(), out = [];
      for (const [i, season] of (root.seasons || []).entries()) for (const p of season.periods) {
        const part = await file(p.index);
        const hit = kind === 'team' ? (await file(part.teams)).find(t => t.clan === key) : part.lookup[String(key)[0]] && (await file(part.lookup[String(key)[0]]))[key];
        if (hit) out.push({ id: root.seasons.length - 1 - i, br: String(p.br), start: p.start, end: p.end, games: hit.games, name: hit.nick || hit.clan, latest: !out.length && i === 0 && p === season.periods[0] });
      }
      return out;
    },
    teams: () => file(data.index.teams), units: () => file(data.index.units), pilots: () => file(data.index.pilots), records: () => file(data.index.records),
    /** Everything about one pilot, or null when this pilot has no battle here. */
    pilot: async key => { const shard = data.index.lookup[String(key)[0]]; return shard ? (await file(shard))[key] || null : null; },
    /** One battle with its scoreboard. `file` when a list gave it, else `at` (start time) finds the page: file names change
     *  with every update, start times do not. Without either, pages are read from the newest back. */
    async game(sid, { file: page = '', at: start = 0 } = {}) {
      const all = (data.root || data.index).pages, near = all.filter(p => start >= p.start && start <= p.end), rest = start ? [] : all;
      for (const p of [...(all.some(q => q.file === page) ? [{ file: page }] : []), ...near, ...rest]) {
        const hit = (await file(p.file)).find(g => g.sid === sid);
        if (hit) return { ...hit, file: p.file };
      }
      return null;
    },
    /** Battles of a list [{ sid, file }], in its order; the pages they are on are read side by side. */
    async games(list) {
      const pages = new Map(await Promise.all([...new Set(list.map(m => m.file))].map(async f => [f, new Map((await file(f)).map(g => [g.sid, g]))])));
      return list.map(m => { const g = pages.get(m.file).get(m.sid); return g && { ...g, file: m.file }; }).filter(Boolean);
    },
  };
  return data;
}

// ── Names ───────────────────────────────────────────────────────────────────────────────────────
const MAPS = new Map(`
avg_abandoned_factory 废弃工厂
avg_abandoned_town 山野荒城
avg_africa_desert 阿拉曼
avg_alaska_town 阿拉斯加 • 都市丛林
avg_american_valley 美国 • 沙漠之城
avg_aral_sea 咸海
avg_arctic 极北之地
avg_ardennes 突出部
avg_ardennes_snow 突出部（雪）
avg_berlin 柏林
avg_breslau 布雷斯劳
avg_container_port 货运港口
avg_eastern_europe 东欧
avg_egypt_sinai 西奈半岛
avg_european_fortress 白石要塞
avg_falklands 福克兰群岛
avg_finland 芬兰
avg_forgotten_land 失落之地
avg_fulda 富尔达缺口
avg_greece 阿提卡
avg_guadalcanal 瓜达尔卡纳尔岛
avg_hurtgen 许特根森林
avg_iberian_castle 伊比利亚古堡
avg_ireland 爱尔兰 • 灰烬之川
avg_israel 日耀之城
avg_japan 日本 • 皇家庭园
avg_karantan 卡朗唐
avg_karelia_forest_a 卡累利阿
avg_karpaty_passage 喀尔巴阡山
avg_korea_lake 朝鲜 • 三八线
avg_krymsk 库班
avg_kursk 库尔斯克
avg_kursk_villages 库尔斯克
avg_lazzaro_italy 意大利
avg_lazzaro_italy_new_city 坎帕尼亚
avg_maginot_rework 马其诺防线（旧）
avg_mozdok 莫兹多克
avg_netherlands 北荷兰省
avg_normandy 诺曼底
avg_northern_india 山麓之邦
avg_northern_valley 黄金矿场
avg_nuclear_incident 阿拉斯加 • 核爆原点
avg_poland 波兰
avg_poland_snow 波兰（雪）
avg_port_novorossiysk 新罗西斯克
avg_red_desert 红色沙漠
avg_rheinland 莱茵河畔
avg_rheinland_snow 莱茵河畔（雪）
avg_sector_montmedy 马其诺防线
avg_sector_montmedy_snow 马其诺防线（雪）
avg_snow_alps 阿尔卑斯 • 冰风谷
avg_soviet_range 2271 号测试基地
avg_soviet_suburban 谢韦尔斯克-13
avg_soviet_suburban_snow 谢韦尔斯克-13（雪）
avg_stalingrad_factory 斯大林格勒
avg_sweden 瑞典
avg_syria 中东
avg_training_ground 靶场
avg_tunisia_desert 突尼斯
avg_vietnam_hills 越南 • 高地
avg_vlaanderen 佛兰德斯
avg_volokolamsk 沃洛科拉姆斯克
avg_western_europe 航天港
avn_africa_gulf 非洲海湾
avn_aleutian_islands 阿留申群岛
avn_alps_fjord 苍翠山湾
avn_bering_sea 白令海
avn_coral_islands 珊瑚群岛
avn_fiji 斐济
avn_finland_islands 南克瓦尔肯海峡
avn_franz_josef_land 法兰士约瑟夫地群岛
avn_ireland_bay 爱尔兰海湾
avn_japan 日本 • 横滨港
avn_new_zeland_cape 新西兰 • 纷争海角
avn_northwestern_islands 维堡湾
avn_norway_islands 挪威群岛
avn_peleliu 帕劳群岛
avn_san_francisco 黄金海湾
avn_south_africa 南非
avn_sunken_city 沉没之城
avn_volcanic_island 火山岛
`.trim().split('\n').map(l => [l.slice(0, l.indexOf(' ')), l.slice(l.indexOf(' ') + 1)]));
export const mapName = (id, given = '') => MAPS.get(id) || given || String(id || '地图不明').replace(/^(avg|avn|air|arcade)_/, '').replace(/_/g, ' ');
const NATIONS = { us: '美国', ru: '苏联', de: '德国', gb: '英国', jp: '日本', cn: '中国', it: '意大利', fr: '法国', se: '瑞典', il: '以色列' };
export const TYPES = { tank: '坦克', spaa: '防空', plane: '飞机', heli: '直升机', unknown: '其他' };
let units = null, job = null;
/** The list of vehicle names (about 40 KB), read when the first vehicle is about to be shown. */
export const unitNames = (load = () => chrome().net.fetchJson('./squadron-names.json?v=ia-1')) => (job ||= load().then(j => { units = new Map(Object.entries(j.units).flatMap(([id, v]) => [[id, v], [id.toLowerCase(), v]])); }).catch(() => { job = null; }));
/** { name, nation }: the game's Chinese name, or the id spelled out when the list does not have it. */
export function unit(id) {
  const [name, land] = (units?.get(id) || units?.get(String(id).toLowerCase()) || '').split('|');
  if (name) return { name, nation: NATIONS[land] || '' };
  return { name: String(id || '载具不明').replace(/^(us|ussr|germ|uk|jp|cn|it|fr|sw|il)_/, '').replace(/_/g, ' ').toUpperCase(), nation: '' };
}

// ── Figures ─────────────────────────────────────────────────────────────────────────────────────
export const esc = x => String(x ?? '').replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
export const int = n => Math.round(Number(n) || 0).toLocaleString('en-US');
export const pct = (v, d = 1) => (v == null ? '—' : (100 * v).toFixed(d) + '%');
export const two = v => (v == null || !Number.isFinite(v) ? '—' : v.toFixed(2));
export const clock = s => (s == null ? '—' : Math.floor(Math.round(s) / 60) + ' 分 ' + String(Math.round(s) % 60).padStart(2, '0') + ' 秒');
/** The value behind a column. Vehicles only count kills and losses of seats that used nothing else (solo). */
export function value(r, key) {
  const n = r.solo ?? r.games;
  switch (key) {
    case 'kpg': return n ? r.kills / n : null;
    case 'dpg': return n ? r.deaths / n : null;
    case 'apg': return n ? r.assists / n : null;
    case 'cpg': return n ? r.captures / n : null;
    case 'kd': return r.deaths ? r.kills / r.deaths : null;
    case 'recent': return r.recent ? [...r.recent].filter(x => x === 'W').length / r.recent.length : null;
    default: return r[key] ?? null;
  }
}
/** Rows in table order. Too few battles: below the line, without a place, whatever the column. */
export function ordered(rows, key, asc = false) {
  const v = new Map(rows.map(r => [r, value(r, key)])), sign = asc ? 1 : -1;
  const by = (a, b) => { const x = v.get(a), y = v.get(b); return x === y ? b.games - a.games : x == null ? 1 : y == null ? -1 : typeof x === 'string' ? sign * x.localeCompare(y, 'zh') : sign * (x - y); };
  const solid = rows.filter(r => !r.small).sort(by), thin = rows.filter(r => r.small).sort(by);
  return { rows: [...solid, ...thin], solid: solid.length, thin: thin.length };
}
/** Lower end of what the true win rate may be. The best one here is the one most certain to be good, not the luckiest. */
export function sure(wins, n, z = 1.96) {
  if (!n) return 0;
  const p = wins / n, d = 1 + z * z / n;
  return (p + z * z / 2 / n - z * Math.sqrt(p * (1 - p) / n + z * z / 4 / n / n)) / d;
}
/** Opponents against the usual: their own win rate next to the middle one of all ranked clans. */
export function foes(sos, middle) { return sos == null ? '' : sos > middle + .025 ? '偏强' : sos < middle - .025 ? '偏弱' : '一般'; }
export const median = list => { const a = list.filter(x => x != null).sort((x, y) => x - y); return a.length ? (a[(a.length - 1) >> 1] + a[a.length >> 1]) / 2 : null; };
export const outcome = (g, side) => (g.winner == null ? '' : g.winner === 0 ? 'D' : g.winner === side ? 'W' : 'L');
export const WORD = { W: '胜', L: '负', D: '平', '': '—', '?': '—' };
export const streak = recent => { const n = c => [...(recent || '')].filter(x => x === c).length, w = n('W'), l = n('L'), d = n('D'); return [w && w + ' 胜', l && l + ' 负', d && d + ' 平'].filter(Boolean).join(' ') || '没有记录'; };
/** "10 个人里大约 3 个"; small shares say so instead of rounding up. */
export const tenths = share => { const k = Math.round(share * 10); return share < .02 ? '很少有人' : k < 1 ? '每 ' + Math.round(1 / share) + ' 个人里 1 个' : k >= 10 ? '几乎人人' : '10 个人里大约 ' + k + ' 个'; };
export const fold = s => String(s ?? '').normalize('NFKC').toLowerCase().trim();
/** Clans and pilots whose name holds the text: exact first, then from the start, then the most active. */
export function find(rows, text, name, max = 8) {
  const q = fold(text), hits = [];
  if (!q) return hits;
  for (const r of rows) { const s = fold(name(r)), i = s.indexOf(q); if (i >= 0) hits.push([s === q ? 0 : i === 0 ? 1 : 2, r]); }
  return hits.sort((a, b) => a[0] - b[0] || b[1].games - a[1].games).slice(0, max).map(h => h[1]);
}
/** Vehicles of a line-up with their number: [id, count]. Two nations' versions of one tank share a name; a reader sees one tank. */
export const grouped = (ids, name = id => id) => { const m = new Map(); for (const id of ids) { const k = name(id), had = m.get(k); if (had) had[1]++; else m.set(k, [id, 1]); } return [...m.values()].sort((a, b) => b[1] - a[1]); };
/** Both sides of a battle: seats by score, those who never drove last, and the sums. */
export function sides(g) {
  return [1, 2].map(side => {
    const all = (g.board || []).filter(p => p.team === side), out = all.filter(p => p.vehicles?.length), sum = k => out.reduce((n, p) => n + (p[k] || 0), 0);
    return { side, clan: g.teams[side - 1], won: g.winner === side, result: WORD[outcome(g, side)], seats: [...out.sort((a, b) => b.score - a.score), ...all.filter(p => !p.vehicles?.length)], drove: out.length,
      total: { score: sum('score'), kills: sum('kills'), ground_kills: sum('ground_kills'), air_kills: sum('air_kills'), assists: sum('assists'), captures: sum('captures'), deaths: sum('deaths') } };
  });
}
/** The replay player opens ground replays by their address; only published ones have one. */
export const replayHref = g => (/^https:\/\/[^\s"'<>]+\.wtc2$/.test(g.replay || '') ? 'https://suzumiyaharuhi719.github.io/kobe-viewer/#src=' + encodeURIComponent(g.replay) + '&sid=' + g.sid : '');
export const METRICS = [['kills', '总击毁', '个'], ['ground_kills', '击毁地面', '个'], ['air_kills', '打下飞机', '架'], ['assists', '助攻', '次'], ['captures', '占点', '次'], ['score', '得分', '分']];
