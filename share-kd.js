// 导出长图 for kd-all.js: 科比队列 and 科比排行榜 (board.js) of 吃肉, and the two K/D boards (aircraft below 12.0, ground battles by country and BR).
// Order and figures are the page's own (openKd().ranked, queueRanked); the image is drawn by the rank view of share-rank.js.
import { openShare, gallery, picture, pick, seg, SITE } from './share-card.js?v=ia-7';
import { rank, chosen, header, lined, address, oops, COUNTS } from './share-rank.js?v=ia-10';
import { splitCraft } from './share-views.js?v=ia-2';
import { WINDOWS, NATIONS, MIN, RULE, num, brText, brOf, ratio, rate } from './kd-data.js?v=ia-2';

const own = (key, head, page = head) => ({ key, head, page });
const KD = own('kd', 'K/D'), N = own('n', '人次'), KR = own('kr', '每局击杀'), DR = own('dr', '每局阵亡');
const KPS = own('kps', '击毁/次', '每次出击击毁'), WR = own('wr', '胜率'), SORTIES = own('sorties', '出击次数'), DRIVERS = own('players', '玩家数');
const BOARDS = {
  air: { name: '飞机 K/D 榜', who: '飞机', seed: 43, lo: 0, hi: 32, list: [KD, KR, DR, N], each: '每架至少 ' + MIN + ' 局' },
  ground: { name: '陆战 K/D 榜', who: '国家', seed: 71, lo: 0, hi: 43, list: [KD, KR, DR, N], each: '每项至少 100 局' },
  units: { name: '陆战单车榜', who: '载具', seed: 97, lo: 0, hi: 43, list: [KD, KPS, WR, SORTIES, DRIVERS], each: '不到 300 人开过的不排' },
};
/** 陆战 split by single vehicles is a list of its own. */
const kindOf = src => (src.kind === 'ground' && src.state.merge === 'u' ? 'units' : src.kind);
const cols = kind => 'kd-' + kind;
/** The board of a source. 科比队列 has its own figures: rates, no K/D. */
const boardOf = src => (src.kind === 'top' ? { seed: 89, lo: 0, hi: 0, list: [own('rate', src.queue.goal), own('games', '局数')] } : src.kind === 'gq' ? { seed: 89, lo: 0, hi: 0, list: [own('rate', src.queue.rate), own('games', '局数')] } : kindOf(src) === 'units' ? { ...BOARDS.units, hi: src.kd.unitTop() || 43 } : src.kind !== 'queue' ? BOARDS[src.kind] : { seed: 83, lo: 0, hi: src.queue.top, list: [own('rate', src.queue.ground ? '你是顶' : '科比率'), own('full', '被拉满'), own('games', '局数')] });
const TIME = { '24h': '1d', '7d': '7d', all: 'all' };
const stateOf = (src, o) => ({ ...src.state, lo: Number(o.lo), hi: Number(o.hi), window: TIME[o.win] || '30d', page: 0 });

const flags = new Map();
const flagOf = (src, tag) => flags.get(tag) || flags.set(tag, picture('data:image/svg+xml,' + encodeURIComponent(src.flag(tag).replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" width="360" height="240" ').replace('</svg>', '<path fill="none" stroke="#888" stroke-opacity=".6" stroke-width=".3" d="M.15.15h29.7v19.700H.15z"/></svg>')))).get(tag);

/** 科比队列 (ground-queue.js), 陆战 and 空战 below 12.0: the squads exactly as the page has them. */
async function squads(src, o, say) {
  const q = src.queue, b = boardOf(src), rows = q.rows.slice(0, Number(o.count));
  if (!rows.length) throw oops('没有这样的组合，把条件放宽一点');
  say('载入图片');
  const [art, flagged] = await Promise.all([gallery([q.unit.id], []), Promise.all(rows.map(r => Promise.all([q.land, ...r.mates].map(tag => flagOf(src, tag)))))]), heads = chosen(cols('gq')), main = Math.max(0, heads.findIndex(f => f.key === 'rate'));
  const pct = p => (100 * p).toFixed(1) + '%';
  return {
    id: 'gq', state: q, hero: art.unit.get(q.unit.id) || null, notes: [...(rows.length < Number(o.count) ? ['只有 ' + rows.length + ' 个组合'] : []), ...(art.offline ? ['图库没有连上，这张图不带载具图'] : [])], seed: b.seed, site: SITE, side: q.side, what: q.what,
    scopeLabel: '数据截至 ' + src.stamp(q.asof), who: '队列', heads, main, asc: false, podium: true, art: null, total: q.rows.length, name: '科比队列　前 ' + rows.length,
    meta: q.title + ' 怎么组队最容易' + q.goal + '。2.63 版本' + (q.solo == null ? '' : '，单排 ' + pct(q.solo)) + '。',
    foot: [q.foot + '预测 = 和同一小时单排的人比出来的。不到 ' + MIN + ' 局的排在后面。'],
    rows: rows.map((r, i) => lined({ rank: String(i + 1), place: String(i + 1), name: [q.land, ...r.mates].map(tag => src.nation(tag).short).join('+'), img: flagged[i][0] || null, imgs: flagged[i], thin: r.thin, sub: r.k === 1 ? '单排' : '', size: r.model, figs: heads.map(f => (f.key === 'games' ? num(r.n) : pct(r.model))) }, heads, main)),
    shown: [], link: 'https://' + SITE + '/#kobe?battle=' + q.battle + '&at=' + q.br + '&unit=' + q.unit.id, linkText: '扫码查你的组合', source: '数据来自 ' + num(q.games) + ' 局公开' + q.side + '。',
  };
}
/** 科比排行榜 (board.js), air and ground: the rows exactly as the page has them, the chosen BRs in the title. */
async function ranking(src, o, say) {
  const q = src.queue, b = boardOf(src), rows = q.rows.slice(0, Number(o.count));
  if (!rows.length) throw oops('没有这样的组合，把条件放宽一点');
  say('载入图片');
  const art = q.craft ? await gallery(rows.map(r => r.id), [], 'sm') : null, pics = await Promise.all(rows.map(r => (q.craft ? [art.unit.get(r.id)] : Promise.all(r.lands.map(tag => flagOf(src, tag))))));
  const heads = chosen(cols('top')), main = Math.max(0, heads.findIndex(f => f.key === 'rate')), side = q.side === 'ground' ? '陆战' : '空战';
  const pct = p => (100 * p).toFixed(1) + '%', who = q.craft ? '飞机' : '队列';
  return {
    id: 'top', state: q, notes: rows.length < Number(o.count) ? ['只有 ' + rows.length + ' 个'] : [], seed: b.seed, site: SITE, side, what: '科比排行榜',
    scopeLabel: '数据截至 ' + src.stamp(q.asof), who, heads, main, asc: false, podium: true, art, total: q.total, name: side + q.goal + '榜　' + q.span + '　前 ' + rows.length,
    meta: '2.63 版本，' + q.span + '，每' + (q.craft ? '架飞机' : '个队列') + '至少 100 局。',
    foot: [q.side === 'ground' ? '科比率：全场没人比你们权重高。不被拉满：全场最高比你们高不到 1.0。' : '科比率：对面至少有 4 架比你们低 0.7 到 1.0。大班长率：全场没人比你们权重高。'],
    rows: rows.map((r, i) => {
      const [head, tail] = q.craft ? splitCraft(r.name) : [r.name, ''];
      return lined({ rank: String(i + 1), place: String(r.place), name: head, img: pics[i][0] || null, imgs: pics[i], thin: false, sub: [(q.craft ? '' : ['', '单排', '双排', '三排', '四排'][r.k] + ' · ') + '权重 ' + r.br, tail, '单排 ' + pct(r.solo)].filter(Boolean).join(' · '), size: r.rate, figs: heads.map(f => (f.key === 'games' ? num(r.n) : pct(r.rate))) }, heads, main);
    }),
    shown: q.craft ? rows.slice(0, 3).filter((_, i) => pics[i]).map(r => ({ kind: 'unit', id: r.id, name: r.name })) : [],
    link: 'https://' + SITE + '/' + q.hash, linkText: '扫码看排行榜', source: '数据来自 ' + num(q.games) + ' 局公开' + side + '。',
  };
}
async function queue(src, o, say) {
  const b = boardOf(src), land = src.queue.ground, state = { ...src.queue, lo: Number(o.lo), hi: Number(o.hi), win: o.win, land: o.land, by: o.by }, craft = state.by === 'craft';
  say('读取队列');
  const got = await src.kd.queueRanked(state), rows = got.rows.slice(0, Number(o.count));
  if (!rows.length) throw oops('这个范围里没有够 100 局的队列，把范围放宽一点');
  say('载入图片');
  const art = craft ? await gallery(rows.map(r => r.id), [], 'sm') : null, pics = await Promise.all(rows.map(r => (craft ? art.unit.get(r.id) : flagOf(src, r.nation))));
  const heads = chosen(cols('queue')), main = heads.findIndex(f => f.key === 'rate'), uneven = rows.some((r, i) => i && rate(r) - rate(rows[i - 1]) > 1e-9);
  const range = state.lo <= b.lo && state.hi >= b.hi ? '' : '权重 ' + brText(brOf(state.lo)) + (state.lo === state.hi ? '' : '–' + brText(brOf(state.hi))) + '，', time = { all: '', '7d': '最近 7 天，', '24h': '最近 24 小时，' }[o.win];
  return {
    id: 'queue', state, notes: rows.length < Number(o.count) ? ['这个范围里只有 ' + rows.length + ' 个'] : [], seed: b.seed, site: SITE, side: land ? '陆战' : '', what: land ? '陆战分房' : '分房分析',
    scopeLabel: '数据截至 ' + src.stamp(got.asof), who: craft ? '飞机' : '队列', heads, main, asc: false, podium: true, art, total: got.rows.length, name: (state.title || '科比队列') + '　前 ' + rows.length,
    meta: '哪种队列最容易' + (land ? '当顶' : '吃到肉') + '。2.63 版本，' + time + range + (o.land ? '只看' + src.nation(o.land).name + '，' : '') + '至少 100 局' + (uneven ? '，局数少的往后放。' : '。'),
    foot: [land ? '你是顶：全场没人比你权重高。被拉满：全场最高比你高 1.0。权重看带的最高的那辆车，组队看全队最高的。' + brText(brOf(b.hi + 1)) + ' 是顶格，永远是顶，不列。' : '科比率：对面至少有 4 架比你们低 0.7 到 1.0 的对局占多少。被拉满：全场最高比你高 1.0。'].concat(rows.some(r => r.near) ? ['挨着的名次很多差距很小，可以看成并列。'] : []),
    rows: rows.map((r, i) => {
      const [head, tail] = craft ? splitCraft(r.name) : [r.name + ' ' + brText(r.br), ''];
      return lined({ rank: String(i + 1), place: String(r.place), name: head, img: pics[i] || null, thin: false, sub: craft ? ['权重 ' + brText(r.br), tail].filter(Boolean).join(' · ') : '', size: rate(r), figs: heads.map(f => src.kd.figure(f.key, r)) }, heads, main);
    }),
    shown: craft ? rows.slice(0, 3).filter((_, i) => pics[i]).map(r => ({ kind: 'unit', id: r.id, name: r.name })) : [],
    link: 'https://' + SITE + '/#kobe?battle=' + (land ? 'ground' : 'low'), linkText: '扫码查你的权重', source: '数据来自 ' + num(got.total?.games || 0) + ' 局公开' + (land ? '陆战' : '空战') + '。',
  };
}
/** Single vehicles of ground battles: the page's order and figures, with the pictures and names of the page. */
async function vehicles(src, o, say) {
  const b = boardOf(src), state = { ...stateOf(src, o), land: o.land, cls: o.cls, hi: Number(o.hi) >= b.hi ? 43 : Number(o.hi) };
  say('读取榜单');
  const got = await src.kd.ranked('ground', state), fit = got.rows.filter(r => r.sure), rows = fit.slice(0, Number(o.count)), q = String(state.q || '').trim();
  if (!rows.length) throw oops('这个范围里没有出击够多的车，把范围放宽一点');
  say('载入图片');
  const art = await gallery(rows.map(r => r.id), [], 'sm');
  const heads = chosen(cols('units')), main = heads.findIndex(f => f.key === got.sort), asc = state.direction === 'asc', by = b.list.find(f => f.key === got.sort).head;
  const range = state.lo <= b.lo && state.hi >= b.hi ? '全部权重' : '权重 ' + brText(brOf(state.lo)) + (state.lo === Math.min(state.hi, b.hi) ? '' : '–' + brText(brOf(Math.min(state.hi, b.hi))));
  const only = (o.land ? src.nation(o.land).name : '') + (o.cls ? src.kd.classes[o.cls] : '');
  return {
    id: 'units', state, notes: rows.length < Number(o.count) ? ['这个范围里只有 ' + rows.length + ' 辆够数'] : art.offline ? ['图库没有连上，这张图不带图片'] : [], seed: b.seed, site: SITE, side: '陆战', what: '强度排行榜',
    scopeLabel: '数据截至 ' + src.stamp(got.asof), who: b.who, heads, main, asc, podium: !asc, art, total: fit.length,
    name: b.name + '　前 ' + rows.length,
    meta: '官方战绩，每名玩家历来的累计。' + range + (only ? '，只看' + only : '') + (q ? '，只看搜索「' + q + '」' : '') + '，按' + (/^\w/.test(by) ? ' ' + by + ' ' : by) + (asc ? '从低到高排。' : '从高到低排。'),
    foot: ['K/D 是击毁除以阵亡。比率按大概范围的低端排，打得少的车占不到便宜。' + b.each + '。'],
    rows: rows.map((r, i) => lined({ rank: String(i + 1), place: String(i + 1), name: r.name, img: art.unit.get(r.id) || null, thin: false, sub: ['权重 ' + brText(r.br), src.nation(r.nation).name, r.players < 300 ? '开的人少' : ''].filter(Boolean).join(' · '), size: r[got.sort], figs: heads.map(f => src.kd.figure(f.key, r)) }, heads, main)),
    shown: rows.slice(0, 3).filter(r => art.unit.get(r.id)).map(r => ({ kind: 'unit', id: r.id, name: r.name })),
    link: address({ ...src, defaults: { ...src.defaults, merge: null } }, state, false), linkText: '扫码看完整榜单', source: '数据来自 ' + num(got.total.players) + ' 名玩家的官方战绩。',
  };
}
async function collect(src, o, say) {
  if (src.kind === 'gq') return squads(src, o, say);
  if (src.kind === 'top') return ranking(src, o, say);
  if (src.kind === 'queue') return queue(src, o, say);
  if (kindOf(src) === 'units') return vehicles(src, o, say);
  const b = BOARDS[src.kind], state = stateOf(src, o), land = src.kind === 'ground';
  say('读取榜单');
  const got = await src.kd.ranked(src.kind, state), fit = got.rows.filter(r => r.sure), rows = fit.slice(0, Number(o.count)), q = String(state.q || '').trim();
  if (!rows.length) throw oops('这个范围里没有够局数的记录，把范围放宽一点');
  say('载入图片');
  const art = land ? null : await gallery(rows.map(r => r.id), [], 'sm');
  const pics = await Promise.all(rows.map(r => (land ? flagOf(src, r.nation) : art.unit.get(r.id))));
  const heads = chosen(cols(src.kind)), main = heads.findIndex(f => f.key === got.sort), asc = state.direction === 'asc';
  const size = r => ({ n: r.n, kd: ratio(r), kr: r.k / Math.max(1, r.kdN), dr: r.d / Math.max(1, r.kdN) })[got.sort], uneven = rows.some((r, i) => i && (asc ? -1 : 1) * (size(r) - size(rows[i - 1])) > 1e-9);
  const by = b.list.find(f => f.key === got.sort).head, whole = land && state.merge === '1';
  const range = state.lo <= b.lo && state.hi >= b.hi ? (land ? '全部权重' : '12.0 以下') : '权重 ' + brText(brOf(Math.max(b.lo, state.lo))) + (state.lo === state.hi ? '' : '–' + brText(brOf(state.hi)));
  const time = { all: '', '7d': '最近 7 天，', '24h': '最近 24 小时，' }[o.win];
  return {
    id: src.kind, state, notes: rows.length < Number(o.count) ? ['这个范围里只有 ' + rows.length + ' 个够局数'] : art?.offline ? ['图库没有连上，这张图不带图片'] : [], seed: b.seed, site: SITE, side: land ? '陆战' : '', what: '强度排行榜',
    scopeLabel: '数据截至 ' + src.stamp(got.asof), who: b.who, heads, main, asc, podium: !asc, art, total: fit.length,
    name: b.name + '　前 ' + rows.length,
    meta: '2.63 版本，' + time + range + '。' + (q ? '只看搜索「' + q + '」的结果，' : '') + b.each + '，按' + (/^\w/.test(by) ? ' ' + by + ' ' : by) + (asc ? '从低到高排' : '从高到低排') + (uneven ? '，人次少的往后放。' : '。'),
    foot: [RULE, ...(land ? ['权重看带的最高的那辆车。'] : [])],
    rows: rows.map((r, i) => {
      const [head, tail] = land ? [r.name + (r.br ? ' ' + brText(r.br) : ''), ''] : splitCraft(r.name);
      return lined({ rank: String(i + 1), place: String(i + 1), name: head, img: pics[i] || null, thin: false, sub: land ? (whole ? '各权重合计' : '') : ['权重 ' + brText(r.br), tail].filter(Boolean).join(' · '), size: size(r), figs: heads.map(f => src.kd.figure(f.key, r)) }, heads, main);
    }),
    shown: land ? [] : rows.slice(0, 3).filter((_, i) => pics[i]).map(r => ({ kind: 'unit', id: r.id, name: r.name })),
    link: address(land ? { ...src, defaults: { ...src.defaults, merge: null } } : src, state, false), linkText: '扫码看完整榜单', source: '数据来自 ' + num(got.total?.games || 0) + ' 局公开' + (land ? '陆战' : '空战') + '的结算。',
  };
}

function ranges(o, b) {
  const list = now => Array.from({ length: b.hi - b.lo + 1 }, (_, i) => b.lo + i).map(i => '<option value="' + i + '"' + (String(i) === now ? ' selected' : '') + '>' + brText(brOf(i)) + '</option>').join('');
  return '<div class="sr-range"><div>' + pick('lo', '从', list(o.lo)) + pick('hi', '到', list(o.hi)) + '</div></div>';
}
const lockOf = src => (['queue', 'gq', 'top'].includes(src.kind) ? 'rate' : BOARDS[kindOf(src)].list.some(f => f.key === src.state.sort) ? src.state.sort : 'kd');
const book = {
  kinds: { rank: '榜单' }, first: '读取榜单', cast: String, collect, view: (o, d) => rank(d), nameless: () => true,
  options(o, src) {
    const b = boardOf(src), own = src.kind === 'queue', lands = [['', '全部国家'], ...NATIONS.map(tag => [tag, src.nation(tag).name])];
    const chooser = (key, label, options) => pick(key, label, options.map(([value, name]) => '<option value="' + value + '"' + (value === o[key] ? ' selected' : '') + '>' + name + '</option>').join(''));
    if (src.kind === 'gq' || src.kind === 'top') return seg('count', '数量', COUNTS, o.count) + header(cols(src.kind), b.list, b.list.map(f => f.key), 'rate');
    if (kindOf(src) === 'units') {
      const periods = src.kd.unitPeriods();
      return seg('count', '数量', COUNTS, o.count) + (periods.length > 1 ? seg('win', '时间', periods, o.win) : '') + ranges(o, b) + chooser('land', '国家', lands) + chooser('cls', '类型', [['', '全部类型'], ...Object.entries(src.kd.classes)]) + header(cols('units'), b.list, b.list.map(f => f.key), lockOf(src));
    }
    return (own && !src.queue.ground ? seg('by', '按什么排', [['land', '国家'], ['craft', '飞机']], o.by) : '') + seg('count', '数量', COUNTS, o.count) + seg('win', '时间', WINDOWS, o.win) + (src.state.merge === '1' && src.kind === 'ground' ? '' : ranges(o, b))
      + (own ? chooser('land', '国家', lands) : '') + header(cols(src.kind), b.list, b.list.map(f => f.key), lockOf(src));
  },
  picked(o, key) {
    if (['lo', 'hi'].includes(key) && Number(o.lo) > Number(o.hi)) { o[key === 'lo' ? 'hi' : 'lo'] = o[key]; return true; } // the other end comes along
    return false;
  },
  title: (o, d) => '榜单长图：' + d.name,
  fileName: (o, d) => ['KOBE', d.name.replace('　', '_').replaceAll(' ', '').replaceAll('/', ''), new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Shanghai' }).format(Date.now()).replaceAll('-', '')].join('_') + '.png',
  start(src) {
    const b = boardOf(src), s = src.state, q = src.queue;
    if (src.kind === 'gq' || src.kind === 'top') return { kind: 'rank', count: '10' };
    if (q) return { kind: 'rank', count: q.show === 'top' ? '10' : '20', win: q.win, by: q.by, land: q.land, lo: String(Math.max(b.lo, q.lo)), hi: String(Math.min(b.hi, q.hi)) };
    const win = { '1d': '24h', '7d': '7d', '30d': '30d' }[s.window] || 'all';
    return { kind: 'rank', count: '10', win, lo: String(Math.min(b.hi, Math.max(b.lo, s.lo))), hi: String(Math.min(b.hi, s.hi)), ...(kindOf(src) === 'units' && { land: s.land, cls: s.cls }) };
  },
};
export const openKdRank = (source, from) => openShare({ ...source, book }, { kind: 'rank', from });
