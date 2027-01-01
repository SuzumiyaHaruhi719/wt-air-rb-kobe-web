// 陆战 and air battles below 12.0 (data: kd-data.js). 吃肉 answers "which room will I get": rates only, with 科比队列, the
// queues that are most often the highest of their room. 强度榜 answers "who is stronger": K/D only. Neither shows the other's.
// app.js imports this file when a visitor first asks for one of them and passes in the helpers it draws with (kdContext there).
import { WINDOWS, NATIONS, MIN, RULE, STEPS, open, table, units, crafts, craftNames, ceiling, summary, num, pct, whole, brText, rankOf, brOf, rate, ratio, kdText, kdStat, when, levels, differs, tenths, above } from './kd-data.js?v=ia-2';

const LOW = 33; // rank of 12.0
const COLORS = ['green', 'blue', 'amber', 'red'];
const swap = (value, cls = '') => '<span data-swap' + (cls ? ' class="' + cls + '"' : '') + '>' + value + '</span>';
// ── 陆战单车 ──
const CLASSES = { tank: '坦克', heavy: '重坦', td: '坦歼', spaa: '防空' };
const PERIODS = [['1d', '24h', '天'], ['7d', '7d', '周'], ['30d', '30d', '月'], ['all', 'all', '全部']]; // [address, file, button]
const FEW_PEOPLE = 300; // fewer drivers than this: the figure says more about them than about the vehicle, so no place
const UNIT_COLUMNS = { kd: 'K/D', kps: '每次出击击毁', wr: '胜率', sorties: '出击次数', players: '玩家数' }, UNIT_SHORT = { ...UNIT_COLUMNS, kps: '每次击毁', sorties: '出击', players: '玩家' };
const RANKED_BY = { kd: 'kd', kps: 'kps', wr: 'wr', sorties: 'sorties', players: 'players' }; // by the figure on screen: a place needs FEW_PEOPLE players anyway
const OFFICIAL = '官方战绩，每名玩家历来的累计。';
const unitFigure = (key, r) => (key === 'sorties' || key === 'players' ? num(r[key]) : r[key] == null ? '—' : key === 'wr' ? pct(r.wr) : r[key].toFixed(2));
let namesJob = null; // the Chinese names of ground vehicles, the same list as on 联队战
const vehicleNames = () => (namesJob ||= import('./squadron-data.js?v=ia-7').then(async D => { await D.unitNames(); return D; }, problem => { namesJob = null; throw problem; }));

const span = r => (whole(r.lo) === whole(r.hi) ? whole(r.lo) : whole(r.lo) + '–' + whole(r.hi));
const few = '<small class="kd-few">局数太少</small>';

/** The stylesheet comes with the first view, not with every page. */
const style = new Promise(done => {
  const link = Object.assign(document.createElement('link'), { rel: 'stylesheet', href: new URL('kd-all.css?v=ia-9', import.meta.url).href });
  link.onload = link.onerror = done;
  document.head.append(link);
});

export function openKd(ctx) {
  const { esc, icon, ui, art, flag, nation, segments } = ctx;
  const landName = tag => nation(tag)?.name || '国家不明';

  // ── Home page ─────────────────────────────────────────────────────────────────────────────────
  let shown = null; // the figures on screen: { mode, all, list, br, land, top }
  const modeOf = state => (state.battle === 'ground' ? 'ground' : 'air');
  /** Every BR from 1.0 up, also one nobody has been seen at yet. row: the figures of all countries, or null. */
  const scale = (rows, last) => Array.from({ length: last + 1 }, (_, i) => ({ br: brOf(i), row: rows.find(r => r.br === brOf(i) && !r.nation) || null }));

  function controls(state) {
    const ground = state.battle === 'ground', ready = shown?.mode === modeOf(state) ? shown : null;
    const now = ready ? brText(ready.br) : state.at || null, known = br => !ready || br >= 12 && !ground || ready.list.some(r => r.br === br && r.row);
    const list = ground ? scale([], ready ? ready.top : 39).map(r => r.br) : ctx.airBRs();
    const pressed = tag => 'data-set="land" data-value="' + tag + '" aria-pressed="' + (state.land === tag) + '"';
    return `<section class="fields kd-fields">
      ${ctx.brSelect(ground ? '你带的最高权重' : '你飞的权重', list.map(br => [brText(br), brText(br) + (known(br) ? '' : '（还没采到）')]), now)}
      ${ground ? '<p class="hint kd-hint">低权重的初始车不影响。组队看全队最高的那辆。</p>' : ''}
      <div class="label">国家</div>
      <div class="country-grid kd-lands" role="group" aria-label="国家"><button type="button" ${pressed('')}>全部</button>${NATIONS.map(tag => `<button type="button" ${pressed(tag)} title="${landName(tag)}">${flag(tag)}${nation(tag).short}</button>`).join('')}</div>
      <div class="label">时间</div>${segments('win', Object.fromEntries(WINDOWS), '时间')}
      ${ground ? '' : '<p class="hint kd-hint">组队推荐从 12.0 开始有。</p>'}
    </section>`;
  }

  /** How far up a room can be from this BR: 1.0, or less just below the highest one. */
  const roomOf = (v, br) => Math.max(0, Math.min(3, v.top - rankOf(br)));
  const who = v => (v.land ? '开' + landName(v.land) + '排 ' : '你排 ') + brText(v.br);
  /** Another BR within 1.0 where the good rooms are clearly more frequent. The highest BR is left out: nobody is ever above it. */
  function better(v) {
    const near = v.list.map(r => v.at(r.br)).filter(r => r?.rateOK && r.br !== v.br && Math.abs(rankOf(r.br) - rankOf(v.br)) <= 3 && !(v.ground && rankOf(r.br) === v.top));
    const best = near.sort((a, b) => rate(b) - rate(a))[0];
    if (!best || !v.row.rateOK) return ['', null];
    const gap = differs(best, v.row);
    if (gap?.significant && gap.d > 0) return ['', best];
    return [gap?.significant && near.length > 1 ? '前后 1.0 里，这个权重' + (v.ground ? '最容易当顶。' : '最好吃肉。') : '附近几个权重差不多。', null];
  }
  function say(v) {
    const { row, ground } = v, room = roomOf(v, v.br), rooms = levels(row), worst = rooms[room];
    const bad = room === 3 ? '被拉满' : '被拉到 ' + brText(brOf(v.top));
    const title = ground && !room ? `${who(v)}，已经到顶，房间里没人比你高`
      : ground ? `${who(v)}，${rooms[0].count ? '<em>' + tenths(rooms[0].p) + '</em>房间你是顶' : '还没碰到过你是顶的房间'}，${worst.count ? tenths(worst.p) + bad : '没有' + bad + '过'}`
      : `${who(v)}，${row.hits ? '<em>' + tenths(rate(row)) + '</em>的对局有肉吃' : '还没碰到过有肉吃的对局'}${room === 3 && worst.count ? '，' + tenths(worst.p) + '被拉满' : ''}`;
    const [words, best] = ground && !room ? ['', null] : better(v);
    const body = [row.rateOK ? '' : '只采到 ' + num(row.games) + ' 局，先当参考。', words].join('');
    const html = ui.insightHtml({ title, body, tone: '', facts: [...(room === 3 ? [['被拉满', swap(pct(worst.p))]] : []), ['对局', swap(num(row.games)), '局']] });
    const move = best ? `<p class="insight-next">附近 ${brText(best.br)} 更${ground ? '容易当顶' : '好吃肉'}，${tenths(rate(best))}：<button type="button" class="outline" data-set="at" data-value="${brText(best.br)}">改看 ${brText(best.br)}</button></p>` : '';
    return html.replace('</div><dl', move + '</div><dl');
  }
  const heading = (title, note, small = '') => `<div class="ranking-title kd-title"><div><h2>${title}${note ? ' <span>' + note + '</span>' : ''}</h2>${small ? '<p>' + small + '</p>' : ''}</div></div>`;
  /** One line per kind of room: how often, and how sure that is. */
  function roomsHtml(v) {
    const room = roomOf(v, v.br);
    return `<ol class="panel kd-rooms">${levels(v.row).slice(0, room + 1).map(r => `<li data-key="${r.step}" style="--c:var(--${COLORS[r.step]})">
      <span class="kd-rooms__name"><b>${brText(above(v.br, r.step))} 的房</b><small>${r.step ? '比你' : ''}${STEPS[r.step]}</small></span>
      <span class="kd-track" role="img" aria-label="${pct(r.p)}，大概 ${span(r)}"><i style="width:${(100 * r.p).toFixed(2)}%"></i><u style="left:${(100 * r.lo).toFixed(2)}%;right:${(100 - 100 * r.hi).toFixed(2)}%"></u></span>
      <b class="kd-rooms__rate">${swap(pct(r.p))}</b>
      <span class="kd-rooms__sure"><span>大概 ${swap(span(r))}</span><small>${swap(num(r.count))} 人次</small></span></li>`).join('')}</ol>`;
  }
  const stack = (r, room) => `<span class="kd-stack" aria-hidden="true">${levels(r).slice(0, room + 1).map(x => `<i style="flex-grow:${x.p.toFixed(4)};--c:var(--${COLORS[x.step]})"></i>`).join('')}</span>`;
  /** One line of 吃肉: who, which rooms, the rate, 1.0 below the top, how much was seen. The same line for a queue, another BR,
   *  another country and an aircraft. go: attributes of the button; without them the line leads nowhere. */
  function line(v, { key, name, r, here = false, place = '', go = '' }) {
    const room = roomOf(v, r.br), tag = go ? 'button' : 'div', cell = (cls, label, text) => `<span class="kd-line__${cls}"><small>${label}</small> ${text}</span>`;
    return `<li data-key="${esc(key)}" class="${here ? 'is-here' : ''}${r.rateOK ? '' : ' is-thin'}"><${tag} class="kd-line"${go ? ' type="button" ' + go : ''}${here ? ' aria-current="true"' : ''}>${place}
      <span class="kd-line__name">${name}${r.rateOK ? '' : few}</span>${stack(r, room)}${cell('rate', v.ground ? '你是顶' : '科比率', '<b>' + pct(rate(r)) + '</b>')}${cell('full', '被拉满', room === 3 ? pct(r.gaps[3] / Math.max(1, r.n)) : '—')}<span class="kd-line__games">${num(r.games)}<small> 局</small></span></${tag}></li>`;
  }
  const lines = (v, head, rows, cls = '') => `<div class="panel kd-lines ${cls}"><p class="kd-lines__head" aria-hidden="true"><span>${head}</span><span>会进什么房</span><span>${v.ground ? '你是顶' : '科比率'}</span><span>被拉满</span><span>局数</span></p><ol>${rows.join('')}</ol></div>`;
  const flagged = (r, name) => flag(r.nation) + '<b>' + esc(name) + '</b>';
  /** Other BRs, or other countries at this BR. Each line leads to its own view. */
  const compare = (v, rows, kind) => lines(v, kind === 'at' ? '权重' : '国家', rows.map(r => {
    const value = kind === 'at' ? brText(r.br) : r.nation;
    return line(v, { key: value, r, here: kind === 'at' ? r.br === v.br : r.nation === v.land, name: kind === 'at' ? '<b>' + value + '</b>' : flagged(r, landName(r.nation)), go: `data-set="${kind}" data-value="${value}"` });
  }));

  // ── 科比队列 ── a queue is a BR and a country, for older aircraft also one aircraft. Ranked by the lower end of the range.
  const ENOUGH = 100, FIRST = 10, STEP = 20;
  const look = { by: 'land', show: 'top', land: '', shown: STEP };
  /** Every queue with enough matches, best first. s: { by, land, lo, hi }. The highest BR is left out: nobody is ever above it. */
  function queues(v, s) {
    const list = (s.by === 'craft' ? v.crafts || [] : v.rows).filter(r => r.br && r.games >= ENOUGH && NATIONS.includes(r.nation) && rankOf(r.br) < (v.ground ? v.top : LOW) && (!s.land || r.nation === s.land) && rankOf(r.br) >= s.lo && rankOf(r.br) <= s.hi).sort((a, b) => b.lo - a.lo || b.n - a.n);
    for (const [i, r] of list.entries()) { r.place = i + 1; r.near = i > 0 && !differs(r, list[i - 1])?.significant; }
    return list;
  }
  const reach = v => (look.show === 'near' ? { lo: Math.max(0, rankOf(v.br) - 3), hi: rankOf(v.br) + 3 } : { lo: 0, hi: 43 });
  let olderNames = {}; // what the game calls the aircraft below 12.0, once they are here
  const craftName = r => (r.id ? ctx.craft(r.id, olderNames) : landName(r.nation));
  const queueRow = (v, r) => line(v, { key: (r.id || '') + r.nation + '@' + brText(r.br), r, here: r.br === v.br && r.nation === v.land && !r.id, go: `data-queue="${brText(r.br)}|${r.nation}${r.id ? '|' + r.id : ''}"`,
    place: `<span class="kd-line__place">${r.place}${r.near ? '<i class="cb-tie" aria-hidden="true">≈</i><span class="cb-sr">，和上一名差不多</span>' : ''}</span>`,
    name: (r.id ? art('unit', r.id) : '') + flagged(r, craftName(r)) + '<i>' + brText(r.br) + '</i>' });
  function queueList(v) {
    const all = queues(v, { ...look, ...reach(v) }), some = all.slice(0, look.show === 'top' ? FIRST : look.shown), rest = look.show === 'top' ? 0 : all.length - some.length;
    if (!all.length) return `<p class="panel empty kd-q__none">${look.by === 'craft' && !v.crafts ? '正在读取飞机…' : '这里还没有够 ' + ENOUGH + ' 局的队列，换个范围或时间。'}</p>`;
    return lines(v, look.by === 'craft' ? '飞机和权重' : '国家和权重', some.map(r => queueRow(v, r)), 'has-place') + (rest > 0 ? `<button type="button" class="outline kd-q__more" data-look="shown" data-value="${look.shown + STEP}">再看 ${Math.min(STEP, rest)} 个</button>` : '');
  }
  const looks = (key, options, label) => `<div class="segments" role="group" aria-label="${label}">${Object.entries(options).map(([value, text]) => `<button type="button" data-look="${key}" data-value="${value}" aria-pressed="${look[key] === value}">${text}</button>`).join('')}</div>`;
  function queueHtml(v) {
    if (v.ground) look.by = 'land';
    return `<section class="kd-q" id="kd-queue" aria-labelledby="kd-queue-title"><div class="kd-q__top"><h2 id="kd-queue-title">${v.title || '科比队列'}</h2>
      ${v.ground ? '' : looks('by', { land: '国家', craft: '飞机' }, '按国家还是按飞机')}${looks('show', { top: '前 ' + FIRST, near: '我附近', all: '全部' }, '看哪些队列')}
      <select data-look="land" aria-label="只看一个国家"><option value="">全部国家</option>${NATIONS.map(tag => `<option value="${tag}"${look.land === tag ? ' selected' : ''}>${landName(tag)}</option>`).join('')}</select>
      <button type="button" class="outline kd-q__share" data-queue-share>导出长图</button></div>
      <p class="kd-q__note">${v.ground ? '全场没人比你权重高，就是顶。点一行，上面就换成它。' : '对面至少 4 架比你们低 0.7 到 1.0，就有肉吃。点一行，上面就换成它。'}</p>
      <div class="kd-q__list" aria-live="polite">${queueList(v)}</div>
      <p class="kd-q__note">${v.ground ? brText(brOf(v.top)) + ' 是顶格，永远是顶，不列。' : ''}不到 ${ENOUGH} 局的不列。≈ 表示和上一名差不多。</p></section>`;
  }
  /** Rows that stay travel to their new place; the pressed control keeps the focus. */
  async function changeLook(key, value) {
    const v = shown, box = () => document.querySelector('#kd-queue .kd-q__list'), count = look.shown;
    if (!v || !box()) return;
    Object.assign(look, { shown: STEP }, { [key]: key === 'shown' ? Number(value) : value });
    for (const b of document.querySelectorAll('#kd-queue button[data-look="' + key + '"]')) if (key !== 'shown') b.setAttribute('aria-pressed', String(b.dataset.value === value));
    const draw = () => ui.flip(box, () => { box().innerHTML = queueList(v); }, { items: 'li' });
    if (look.by === 'craft' && !v.crafts) { draw(); await planesOf(v); if (shown !== v || !box()) return; }
    draw();
    if (key === 'shown') box().querySelectorAll('.kd-line')[count]?.focus({ preventScroll: true });
  }
  document.addEventListener('click', e => { const b = e.target.closest?.('#kd-queue button[data-look]'); if (b) changeLook(b.dataset.look, b.dataset.value); });
  document.addEventListener('change', e => { if (e.target.matches?.('#kd-queue select[data-look]')) changeLook('land', e.target.value); });
  /** The aircraft figures of a view: a larger file, read when something asks for it. */
  const planesOf = v => (v.reading ||= Promise.all([crafts(v.win), craftNames()]).then(([got, names]) => { olderNames = names; v.crafts = got.rows; }, problem => { v.reading = null; throw problem; }));

  const how = ground => `<details class="how kd-how" data-details="kd-how"><summary>怎么算的${icon('down')}</summary>
    ${ground ? '<p>看你带的最高权重的车，低权重的初始车不影响。组队看全队最高的那辆。房间权重就是全场最高的那辆，最多比你高 1.0，这叫被拉满。</p><p>科比率：你就是全场最高的对局占多少。</p>'
      : '<p>有肉吃：对面至少有 4 架比你们队最高权重低 0.7 到 1.0 的飞机。这样的对局占多少，就是科比率。</p>'}
    <p>“大概”后面是真实数字最可能落在的范围，局数越多越窄。同一局里的人进的是同一间房，算范围时已经打了折扣。不到 ${MIN} 局的只当参考。</p><p>科比队列按这个范围的低端排，局数少的占不到便宜。</p></details>`;

  /** Reads what the view needs. The first BR shown is the one most people play.
   *  below: only what stands under 陆战科比队列 (ground-queue.js): your rooms and the ranking of countries. */
  async function home(state, below = false) {
    const mode = modeOf(state), ground = mode === 'ground', [idx, got] = [await open(), await table(mode, state.win), await style];
    const top = ground ? await ceiling(mode) : 43, list = scale(got.rows, ground ? top : LOW - 1), find = (br, land) => got.rows.find(r => r.br === br && r.nation === land) || null;
    const seen = list.filter(r => r.row);
    if (!seen.length) throw Object.assign(Error('这段时间还没有采到' + (ground ? '陆战' : '12.0 以下的空战') + '，换个时间看看。'), { empty: true });
    const want = Number(state.at) || 0, closest = (some, br) => some.reduce((a, b) => (Math.abs(b.br - br) < Math.abs(a.br - br) ? b : a));
    const near = want ? closest(list, want) : seen.reduce((a, b) => (b.row.n > a.row.n ? b : a)), v = { mode, ground, win: state.win, rows: got.rows, list, br: near.br, land: state.land, top, asof: got.asof, at: br => find(br, state.land), row: find(near.br, state.land), lands: NATIONS.map(tag => find(near.br, tag)).filter(Boolean) };
    shown = v;
    if (below) v.title = ground ? '哪国哪个权重最容易当班长' : '哪国哪个权重最好吃肉';
    const total = summary(idx, mode, state.win), place = (v.land ? landName(v.land) + ' ' : '') + brText(v.br);
    const out = { br: v.br, title: ground ? `陆战 ${brText(v.br)} 会进什么房` : `空战 ${brText(v.br)} 好不好吃肉`,
      meta: `<span><b>${num(total?.games || 0)}</b> 局${ground ? '陆战' : '空战'}</span><span>2.63</span><span>数据到 ${esc(when(got.asof))}</span>`,
      label: ground ? '你是顶的房间' : '科比率', value: v.row ? rate(v.row) : null, text: v.row ? pct(rate(v.row)) : '—', note: v.row ? place + ' · ' + num(v.row.n) + ' 人次' + (v.row.rateOK ? '' : '，太少') : '没有采到', bar: place };
    if (below) {
      return `<div class="ranking-title kd-title"><div><h2>会进什么房 <span>${place}</span></h2>${v.row ? '<p>' + num(v.row.games) + ' 局，' + num(v.row.n) + ' 人次，含组队的人</p>' : ''}</div>${segments('win', Object.fromEntries(WINDOWS), '时间')}</div>`
        + (v.row ? roomsHtml(v) : '<p class="panel empty">这段时间还没采到这个权重。</p>') + queueHtml(v);
    }
    if (!v.row) {
      const all = v.land && near.row, next = all ? ['land', '', '看全部国家'] : ['at', brText(closest(seen, v.br).br), '改看 ' + brText(closest(seen, v.br).br)];
      return { ...out, insight: ui.insightHtml({ title: `还没采到${all ? landName(v.land) + '在' : ''} ${brText(v.br)} 的${ground ? '陆战' : '空战'}`, body: all ? '别的国家有，先看全部国家的。' : '先看最近的权重。', tone: 'warn' }),
        results: `<div class="panel empty"><button type="button" class="outline" data-set="${next[0]}" data-value="${next[1]}">${next[2]}</button></div>` + queueHtml(v), extra: how(ground) };
    }
    const rank = rankOf(v.br), nearby = list.filter(r => Math.abs(rankOf(r.br) - rank) <= 3).map(r => v.at(r.br)).filter(Boolean);
    if (look.by === 'craft' && !ground) await planesOf(v).catch(() => { look.by = 'land'; });
    const lands = [...v.lands].sort((a, b) => b.rateOK - a.rateOK || (a.rateOK ? b.lo - a.lo : b.n - a.n)); // few battles: last, and in no order
    const free = roomOf(v, v.br) > 0; // at the highest BR every country is the top, there is nothing to compare
    return { ...out, insight: say(v),
      results: heading('会进什么房', place, num(v.row.games) + ' 局，' + num(v.row.n) + ' 人次') + roomsHtml(v) + queueHtml(v) + heading('换个权重会怎样', v.land ? landName(v.land) : '') + compare(v, nearby, 'at') + (free ? heading('各国的科比率', brText(v.br), '从高到低') + compare(v, lands, 'land') : '')
        + (ground ? `<a class="outline kd-more" href="#combat?board=ground&lo=${rank}&hi=${rank >= v.top ? 43 : rank}">${brText(v.br)} ${idx.unitsGround ? '哪辆车' : '哪个国家'}更强，看强度榜${icon('right')}</a>` : ''),
      extra: (ground ? '' : '<div id="kd-planes"></div>') + how(ground) };
  }
  /** The aircraft of the chosen BR, once the view is on screen: this list comes from a larger file. */
  async function planes(state) {
    const v = shown, box = document.getElementById('kd-planes');
    if (!box || !v || v.ground) return;
    await planesOf(v);
    if (shown !== v || !box.isConnected) return;
    const rows = v.crafts.filter(r => r.br === v.br && (!v.land || r.nation === v.land)).sort((a, b) => b.n - a.n);
    if (!rows.length) return;
    const rank = rankOf(v.br), some = rows.slice(0, 12);
    box.innerHTML = heading(brText(v.br) + ' 的飞机', v.land ? landName(v.land) : '', '出场最多的 ' + some.length + ' 架') + `${lines(v, '飞机', some.map(r => line(v, { key: r.id, r, name: art('unit', r.id) + flagged(r, craftName(r)) })))}
      <a class="outline kd-more" href="#combat?board=aircraft&lo=${rank}&hi=${rank}">${brText(v.br)} 哪架飞机更强，看强度榜${icon('right')}</a>`;
    ui.enter(box.querySelectorAll('li'));
  }

  // ── Rankings ──────────────────────────────────────────────────────────────────────────────────
  // One description per board.
  const COLUMNS = { n: '人次', kd: 'K/D', kr: '每局击杀', dr: '每局阵亡' }, SHORT = { ...COLUMNS, kr: '击杀', dr: '阵亡' }; // SHORT: beside the figure on phones
  const BOARDS = {
    air: {
      title: '飞机强度榜', what: '飞机', cols: ['n', 'kd', 'kr', 'dr'], least: MIN, hint: '12.0 以下只有击杀和阵亡。', search: '筛选机型、国家',
      async rows(s) {
        const [got, names] = await Promise.all([crafts(windowOf(s)), craftNames()]);
        return { asof: got.asof, rows: got.rows.filter(r => r.br && rankOf(r.br) >= s.lo && rankOf(r.br) <= s.hi && rankOf(r.br) < LOW).map(r => ({ ...r, key: r.id + '@' + r.br, name: ctx.craft(r.id, names) })) };
      },
      home: r => '#kobe?battle=low&at=' + brText(r.br) + '&land=' + r.nation, ask: '有肉吃吗',
    },
    ground: {
      title: '陆战 K/D 榜', what: '国家', cols: ['n', 'kd', 'kr', 'dr'], least: ENOUGH, hint: '', search: '筛选国家、权重',
      async rows(s) {
        const got = await table('ground', windowOf(s)), whole = s.merge === '1';
        return { asof: got.asof, rows: got.rows.filter(r => NATIONS.includes(r.nation) && (whole ? !r.br : r.br && rankOf(r.br) >= s.lo && rankOf(r.br) <= s.hi)).map(r => ({ ...r, key: r.nation + '@' + r.br, name: landName(r.nation) })) };
      },
      home: r => '#kobe?battle=ground' + (r.br ? '&at=' + brText(r.br) : '') + '&land=' + r.nation, ask: '会进什么房',
    },
  };
  const UNITS = { title: '陆战单车榜', what: '载具', search: '搜载具、国家', cols: Object.keys(UNIT_COLUMNS) };
  const windowOf = s => PERIODS.find(p => p[0] === s.window)?.[1] || 'all';
  const words = text => String(text || '').normalize('NFKC').toLowerCase().trim().split(/\s+/).filter(Boolean);
  const byUnits = (kind, s) => kind === 'ground' && s.merge === 'u';
  let unitTop = 0, unitPeriods = [], unitShown = new Map(); // what the unit view on screen holds
  /** Every single vehicle that fits the conditions, in order; the ones with too few sorties come last and get no place. */
  async function rankedUnits(s) {
    const [data, D] = [await units(), await vehicleNames(), await style];
    if (!data) throw Object.assign(Error('单车数据还没有放上来，过一会儿再看。'), { missing: true });
    unitPeriods = PERIODS.filter(p => data.rows.some(r => r.window === p[1]));
    unitTop = Math.max(0, ...data.rows.map(r => rankOf(r.br)));
    const win = unitPeriods.some(p => p[1] === windowOf(s)) ? windowOf(s) : 'all', sort = UNITS.cols.includes(s.sort) ? s.sort : 'kd', dir = s.direction === 'asc' ? 1 : -1, q = words(s.q), by = RANKED_BY[sort];
    const all = data.rows.filter(r => r.window === win && rankOf(r.br) >= s.lo && rankOf(r.br) <= s.hi && (!s.land || r.nation === s.land) && (!s.cls || r.cls === s.cls))
      .map(r => ({ ...r, key: r.id, name: D.unit(r.id).name, sure: r.ok && r.players >= FEW_PEOPLE })).sort((a, b) => b.sure - a.sure || dir * (a[by] - b[by]) || b.sorties - a.sorties);
    all.filter(r => r.sure).forEach((r, i) => { r.place = i + 1; });
    const text = r => [r.name, r.id, landName(r.nation), r.nation, brText(r.br), CLASSES[r.cls]].join(' ').normalize('NFKC').toLowerCase();
    const sum = all.reduce((t, r) => (r.sure ? { k: t.k + r.groundKills + r.airKills + r.navalKills, d: t.d + r.deaths } : t), { k: 0, d: 0 });
    return { kind: 'ground', units: true, board: UNITS, sort, base: { kd: sum.k / Math.max(1, sum.d) }, all, rows: q.length ? all.filter(r => q.every(t => text(r).includes(t))) : all, asof: data.asof, total: { players: data.players[win] } };
  }
  const per = (r, key) => r[key] / Math.max(1, r.kdN);
  /** All rows of a board in order; the small ones come last and get no place. */
  async function ranked(kind, s) {
    if (byUnits(kind, s)) return rankedUnits(s);
    const board = BOARDS[kind], [idx, got] = [await open(), await board.rows(s), await style], sort = board.cols.includes(s.sort) ? s.sort : 'kd', q = String(s.q || '').normalize('NFKC').toLowerCase().trim().split(/\s+/).filter(Boolean);
    const sum = got.rows.reduce((t, r) => ({ k: t.k + r.k, d: t.d + r.d, kdN: t.kdN + r.kdN }), { k: 0, d: 0, kdN: 0 }), raw = s.style === 'raw';
    const base = { kd: sum.k / Math.max(1, sum.d), kr: per(sum, 'k'), dr: per(sum, 'd') };
    // Few battles pull a figure towards the average before it is ranked, as on the replay boards. The table shows the plain figure.
    const even = (key, mean) => r => (raw ? per(r, key) : (r[key] + 20 * mean) / (r.kdN + 20));
    const score = { n: r => r.n, kd: r => (raw ? ratio(r) : (r.k + 20 * base.kd) / (r.d + 20)), kr: even('k', base.kr), dr: even('d', base.dr) }[sort], dir = s.direction === 'asc' ? 1 : -1;
    const all = got.rows.map(r => ({ ...r, sure: r.kdOK && r.games >= board.least, score: score(r) })).sort((a, b) => b.sure - a.sure || dir * (a.score - b.score) || b.n - a.n);
    all.filter(r => r.sure).forEach((r, i) => { r.place = i + 1; });
    const text = r => [r.name, r.id, landName(r.nation), r.nation, brText(r.br)].join(' ').normalize('NFKC').toLowerCase();
    return { kind, board, sort, base, all, rows: q.length ? all.filter(r => q.every(t => text(r).includes(t))) : all, asof: got.asof, total: summary(idx, kind, windowOf(s)) };
  }
  const counts = (r, key) => ({ k: r[key], den: Math.max(1, r.kdN), fixed: true }); // battles are given, only the kills or deaths scatter
  const same = (sort, a, b) => (sort === 'kd' ? ctx.cbSame(kdStat(a), kdStat(b)) : sort === 'n' ? false : ctx.cbSame(counts(a, sort[0]), counts(b, sort[0])));
  const figure = (key, r) => (r.cls ? unitFigure(key, r) : key === 'n' ? num(r.n) : key === 'games' ? num(r.games) : key === 'kd' ? kdText(r) : key === 'rate' ? pct(rate(r)) : key === 'full' ? (r.room < 3 ? '—' : pct(r.gaps[3] / r.n)) : r.kdN ? per(r, key[0]).toFixed(2) : '—');
  const label = (d, r) => (d.kind === 'air' ? r.name : r.name + (r.br ? ' ' + brText(r.br) : ''));

  const segmented = (key, now, options, label) => `<div class="segments cb-${key}" role="group" aria-label="${label}">${options.map(([value, text, off]) => `<button type="button" data-cb="${key}" data-val="${value}" aria-pressed="${now === value}"${off ? ' disabled title="攒够数据就开"' : ''}>${text}</button>`).join('')}</div>`;
  /** has: single vehicles are published, so the ground board can be split by them. */
  function filters(kind, s, top, has) {
    const ground = kind === 'ground', one = byUnits(kind, s), field = (name, body, cls = '') => `<div class="cb-f ${cls}"><span>${name}</span>${body}</div>`;
    const ranks = Array.from({ length: top + 1 }, (_, i) => [i === top ? 43 : i, brText(brOf(i))]); // the last one stands for everything above it, too
    const splits = [...(has ? [['u', '单车']] : []), ['0', '国家和权重'], ['1', '只看国家']];
    const periods = PERIODS.map(([value, name, text]) => [value, text, !unitPeriods.some(p => p[1] === name)]), waiting = periods.filter(p => p[2]).map(p => p[1]);
    return `${ctx.cbTop()}
      <div class="cb-controls" data-open="true"><div class="cb-bar">
      ${ground && s.merge === '1' ? '' : field('权重', `${ctx.cbSelect('lo', ranks, '最低权重')}<span>至</span>${ctx.cbSelect('hi', ranks, '最高权重')}`, 'cb-f-range')}
      ${ground ? field('怎么分', segmented('merge', s.merge, splits, '怎么分'), 'kd-f') : ctx.cbPresetsHtml()}
      ${one ? field('国家', ctx.cbSelect('land', [['', '全部国家'], ...NATIONS.map(tag => [tag, landName(tag)])], '只看一个国家'), 'kd-land') + field('类型', segmented('cls', s.cls, [['', '全部'], ...Object.entries(CLASSES)], '车种'), 'kd-f') : ''}
      ${one ? field('时间', segmented('window', s.window, periods, '时间') + (waiting.length ? '<small class="cb-bar-note">' + waiting.join('、') + '：攒够数据就开</small>' : ''), 'kd-f kd-time')
        : field('时间', ctx.cbSegments('window', { '1d': '1天', '7d': '1周', all: '永久' }, '时间'), 'kd-f')}</div></div>`;
  }
  /** 43 stands for the highest BR there is and everything above it: on 陆战 that is not 15.3. */
  const rangeText = (s, top) => (s.lo === s.hi || s.lo >= top ? brText(brOf(Math.min(s.lo, top))) : brText(brOf(s.lo)) + '–' + brText(brOf(Math.min(s.hi, top))));
  function chips(s, one, top) {
    const list = [...(s.lo > 0 || s.hi < 43 ? [['range', '权重 ' + rangeText(s, top)]] : []), ...(one && s.land ? [['land', landName(s.land)]] : []), ...(one && s.cls ? [['cls', CLASSES[s.cls]]] : []),
      ...(windowOf(s) === 'all' ? [] : [['window', '最近' + { '1d': '1天', '7d': '1周', '30d': '1月' }[s.window]]]), ...(String(s.q || '').trim() ? [['q', '「' + s.q.trim() + '」']] : [])];
    return list.map(([key, text]) => `<button type="button" class="cb-chip" data-cb="unset" data-val="${key}" aria-label="移除条件：${esc(text)}">${esc(text)}${icon('close')}</button>`).join('');
  }
  /** The head shows the vehicle that leads, so its number is that vehicle's K/D. */
  function headUnit(d) {
    const lead = d.rows.filter(r => r.sure).sort((a, b) => b.kdLo - a.kdLo)[0], all = num(d.total.players) + ' 名玩家';
    return lead ? [lead.name + ' 的 K/D', lead.kd.toFixed(2), '官方战绩 · ' + all] : ['玩家', num(d.total.players), '官方战绩'];
  }
  /** One sentence for the vehicles the conditions leave: who is first. */
  function sayUnits(d, s) {
    const fit = d.rows.filter(r => r.sure).sort((a, b) => b.kd - a.kd), [lead, next] = fit;
    if (!lead) return ui.insightHtml({ id: 'cb-insight', title: '这个范围里没有出击够多的车', body: '把权重、国家或类型放宽再看。' });
    const range = s.lo > 0 || s.hi < 43 ? rangeText(s, d.top) : '', who = (s.land ? landName(s.land) : '') + (s.cls ? CLASSES[s.cls] : '');
    let scope = range && who ? range + ' 的' + who : range || who || '全部载具';
    if (words(s.q).length) scope = (scope === '全部载具' ? '' : scope + '里') + '搜到的车';
    scope += /[\d.]$/.test(scope) ? ' 里' : '里';
    const name = r => esc(r.name) + '（' + landName(r.nation) + '）', top = fit.reduce((a, b) => (b.kd > a.kd ? b : a));
    return ctx.withArt('unit', lead.id, { id: 'cb-insight', title: top === lead ? `${scope} K/D 最高的是 ${name(lead)}，${swapEm(lead.kd.toFixed(2))}` : `${scope} K/D 排第一的是 ${name(lead)}，${swapEm(lead.kd.toFixed(2))}`,
      body: top !== lead ? `${name(top)}数字更高（${top.kd.toFixed(2)}），但打得少、没那么准，排在后面。` : next ? `第二名 ${name(next)}，${next.kd.toFixed(2)}。` : '', facts: [['这个范围平均 K/D', swap(d.base.kd.toFixed(2))]] });
  }
  // A line of the unit table opens in place: what was destroyed, deaths, the ranges.
  const opened = new Set();
  function more(r) {
    const fact = (name, value) => `<div><dt>${name}</dt><dd>${value}</dd></div>`, range = (lo, hi, as) => (r.ok ? as(lo) + '–' + as(hi) : '—');
    return `<dl class="kd-unit__more">${fact('击毁地面', num(r.groundKills))}${fact('击毁空中', num(r.airKills))}${r.navalKills ? fact('击毁舰船', num(r.navalKills)) : ''}${fact('每次出击阵亡', (r.deaths / Math.max(1, r.sorties)).toFixed(2))}${fact('胜率大概', range(r.wrLo, r.wrHi, pct))}${fact('K/D 大概', range(r.kdLo, r.kdHi, v => v.toFixed(2)))}</dl>`;
  }
  const moreRow = (body, hidden) => `<tr role="row" class="cb-detail-row"${hidden ? ' hidden' : ''}><td role="cell" colspan="${UNITS.cols.length + 2}">${body}</td></tr>`;
  function toggle(row) {
    const id = row.dataset.details, open = !opened.has(id), unit = unitShown.get(id);
    if (!unit) return;
    opened[open ? 'add' : 'delete'](id);
    row.classList.toggle('is-open', open);
    row.querySelector('[data-kd-unit]').setAttribute('aria-expanded', String(open));
    if (!row.querySelector('.cb-detail-row')) row.insertAdjacentHTML('beforeend', moreRow('', true));
    const line = row.querySelector('.cb-detail-row'), cell = line.firstElementChild;
    if (!open) return ui.grow(cell, () => { line.hidden = true; });
    line.hidden = false;
    cell.innerHTML = '';
    ui.grow(cell, () => { cell.innerHTML = more(unit); });
  }
  document.addEventListener('click', e => {
    const line = e.target.closest?.('.kd-units .cb-row > tr:not(.cb-detail-row)');
    if (line && (e.target.closest('[data-kd-unit]') || !String(getSelection?.() || ''))) toggle(line.parentElement);
  });
  function unitRowsHtml(d, page) {
    const list = d.rows.slice(25 * page, 25 * page + 25);
    if (!list.length) return '<div class="empty">没有符合的载具，换个词或者把范围放宽。</div>';
    unitShown = new Map(list.map(r => [r.id, r]));
    const head = key => ctx.cbHeadCell(key, UNIT_COLUMNS[key], d.sort === key ? d.direction : '', 'data-header="' + key + '"');
    const cell = (key, r) => `<td role="cell" data-col="${key}" class="${d.sort === key ? 'cb-active' : ''}"><small>${UNIT_SHORT[key]}</small>${unitFigure(key, r)}</td>`;
    return `<div class="cb-scroll"><table class="cb-tbl kd-board kd-units" role="table" aria-label="${d.board.title}"><thead role="rowgroup"><tr role="row" class="cb-columns"><th role="columnheader" scope="col" class="cb-place">#</th><th role="columnheader" scope="col" class="cb-name">载具 / 权重</th>${d.board.cols.map(head).join('')}</tr></thead>
      ${list.map(r => {
        const open = opened.has(r.id), tags = r.sure ? '' : '<small class="cb-thin">' + (r.ok ? '开的人太少' : '出击太少') + '</small>';
        return `<tbody role="rowgroup" class="cb-row${r.sure ? '' : ' is-thin'}${open ? ' is-open' : ''}" data-details="${esc(r.id)}"><tr role="row"><td role="cell" class="cb-place">${r.place || '–'}</td>
        <th role="rowheader" scope="row" class="cb-name"><button type="button" class="kd-unit" data-kd-unit="${esc(r.id)}" aria-expanded="${open}">${art('unit', r.id)}<span class="kd-unit__text">${flag(r.nation)}<b>${esc(r.name)}</b><small class="cb-rank">${brText(r.br)}</small>${tags}</span>${icon('down')}</button></th>${d.board.cols.map(key => cell(key, r)).join('')}</tr>${open ? moreRow(more(r)) : ''}</tbody>`;
      }).join('')}</table></div>`;
  }
  function sayBoard(d, s) {
    const fit = d.all.filter(r => r.sure).sort((a, b) => (b.k + 20 * d.base.kd) / (b.d + 20) - (a.k + 20 * d.base.kd) / (a.d + 20)), [lead, next] = fit, most = d.all.reduce((a, b) => (!a || b.n > a.n ? b : a), null);
    const name = r => esc(r.name) + (r.br && (d.kind === 'ground' || s.lo !== s.hi) ? (d.kind === 'ground' ? ' ' + brText(r.br) : '（' + brText(r.br) + '）') : '');
    if (!lead) return ui.insightHtml({ id: 'cb-insight', title: '这个范围里局数都不够，还排不出先后', body: '把权重或时间放宽再看。' });
    const text = { id: 'cb-insight', title: `${name(lead)} 的 K/D 最高，${swapEm(kdText(lead))}${next ? `；第二名${/^\w/.test(next.name) ? ' ' : ''}${name(next)}，${kdText(next)}` : ''}`,
      body: `人次最多的是${/^\w/.test(most.name) ? ' ' : ''}${name(most)}：${num(most.n)} 人次，K/D ${kdText(most)}。`, facts: [['这个范围平均 K/D', swap(d.base.kd.toFixed(2))]] };
    return ctx.withArt(d.kind === 'air' ? 'unit' : '', lead.id, text);
  }
  const swapEm = value => '<em data-swap>' + value + '</em>';
  function rowsHtml(d, page) {
    const list = d.rows.slice(25 * page, 25 * page + 25), before = d.rows[25 * page - 1];
    const max = { kd: ctx.cbScale(list.map(r => [r.n, r.k, r.d]), ['kd'], 'kd') };
    const head = (key, i) => ctx.cbHeadCell(key, COLUMNS[key], d.sort === key ? d.direction : '', 'data-header="' + key + '"', key === 'kd' ? 'has-bar' : '', key === 'kd' ? '0–' + max.kd : '');
    const cell = (key, r) => {
      const bar = key === 'kd' && r.kdN ? ctx.cbBar(kdStat(r), 'kd', { scale: max, base: d.base }, !r.kdOK) : '';
      return `<td role="cell" data-col="${key}" class="${d.sort === key ? 'cb-active' : ''}${bar ? ' has-bar' : ''}"><small>${SHORT[key]}</small>${bar ? '<span class="cb-v">' + bar + '<b>' + figure(key, r) + '</b></span>' : figure(key, r)}</td>`;
    };
    if (!list.length) return '<div class="empty">没有符合的记录，换个词或者把范围放宽。</div>';
    return `<div class="cb-scroll"><table class="cb-tbl kd-board is-${d.kind}" role="table" aria-label="${d.board.title}"><thead role="rowgroup"><tr role="row" class="cb-columns"><th role="columnheader" scope="col" class="cb-place">#</th><th role="columnheader" scope="col" class="cb-name">${d.board.what}${d.whole ? '' : ' / 权重'}</th>${d.board.cols.map(head).join('')}</tr></thead>
      ${list.map((r, i) => {
        const last = i ? list[i - 1] : before, tie = r.sure && last?.sure && same(d.sort, r, last);
        return `<tbody role="rowgroup" class="cb-row${r.sure ? '' : ' is-thin'}" data-details="${esc(r.key)}"><tr role="row"><td role="cell" class="cb-place">${r.place || '–'}${tie ? '<i class="cb-tie" title="和上一名差不多" aria-hidden="true">≈</i><span class="cb-sr">，和上一名差不多</span>' : ''}</td>
        <th role="rowheader" scope="row" class="cb-name"><span>${d.kind === 'air' ? art('unit', r.id) : ''}${flag(r.nation)}<b><a class="cb-pilot cb-craft" href="${esc(d.board.home(r))}" title="${esc(label(d, r))} ${d.board.ask}">${esc(r.name)}</a></b>${r.br ? '<small class="cb-rank">' + brText(r.br) + '</small>' : ''}${r.sure ? '' : '<small class="cb-thin">局数太少</small>'}</span></th>${d.board.cols.map(key => cell(key, r)).join('')}</tr></tbody>`;
      }).join('')}</table></div>`;
  }
  /** The whole ranking view for app.js. s: its state of the rankings. */
  async function board(kind, s) {
    const data = kind === 'ground' ? await units() : null;
    if (byUnits(kind, s) && !data) s.merge = '0'; // not published: the country boards, as before
    const d = await ranked(kind, s), one = !!d.units, top = kind === 'ground' ? Math.max(await ceiling('ground'), one ? unitTop : 0) : 43, pages = Math.ceil(d.rows.length / 25), page = Math.max(0, Math.min(s.page, pages - 1));
    Object.assign(d, { direction: s.direction, whole: kind === 'ground' && s.merge === '1', top });    if (one && !unitPeriods.some(p => p[0] === s.window)) s.window = 'all';
    const names = one ? UNIT_COLUMNS : COLUMNS;
    const left = d.all.filter(r => !r.sure).length;
    return { page, asof: d.asof, title: kind === 'ground' ? '陆战强度榜' : '', sum: one ? headUnit(d) : [kind === 'ground' ? '陆战对局' : '空战对局', num(d.total?.games || 0), '版本 2.63'], meta: `<span>数据到 ${esc(when(d.asof))}</span>`,
      html: `${filters(kind, s, top, !!data)}${one ? sayUnits(d, s) : sayBoard(d, s)}
      <section class="panel cb-table kd-table" id="cb-table" aria-label="${d.board.title}">
        <div class="cb-table-head"><h2>${d.board.title} <small>${swap(num(d.rows.length))} ${one ? '辆' : '项'}</small></h2><button type="button" class="cb-share" data-cb-rank>导出长图</button><div class="cb-chips">${chips(s, one, top)}</div>
          <div class="cb-tools"><input type="search" id="cb-filter" class="cb-filter" value="${esc(s.q)}" placeholder="${d.board.search}" aria-label="筛选当前排行榜" autocomplete="off" spellcheck="false">
          <span class="cb-m-sort"><select id="cb-sort" aria-label="排序指标" data-cb="sort">${d.board.cols.map(k => `<option value="${k}"${k === d.sort ? ' selected' : ''}>${names[k]}</option>`).join('')}</select><button type="button" class="cb-order" data-header="${d.sort}" aria-label="切换排序方向">${s.direction === 'asc' ? '↑' : '↓'}</button></span></div></div>
        ${one || d.board.hint ? '<p class="hint cb-hint">' + (one ? OFFICIAL : d.board.hint) + '</p>' : ''}
        ${one ? unitRowsHtml(d, page) : rowsHtml(d, page)}${pages > 1 ? ctx.cbPager(page, pages) : ''}
        <p class="cb-legend">${one ? '比率按大概范围的低端排，打得少的车占不到便宜。点一行看击毁明细。' + (left ? '不到 ' + FEW_PEOPLE + ' 人开过的 ' + num(left) + ' 辆不排名，放在最后。' : '') : '横条是大概的范围，竖线是平均（' + d.base.kd.toFixed(2) + '）。≈ 表示和上一名差不多。' + (left ? '不到 ' + d.board.least + ' 局的 ' + num(left) + ' 项不排名，放在最后。' : '')}</p>
      </section>
      <details class="cb-notes" data-details="kd-methods"><summary>${icon('info')} 怎么算的 ${icon('down')}</summary>
        ${one ? '<p>K/D 是击毁（地面、空中、舰船）除以阵亡。胜率是赢的次数除以分出胜负的次数。“全部”里也有以前版本打的。</p><p>权重按现在的算。开过的人不到 ' + FEW_PEOPLE + ' 的标“开的人少”；出击不到 100 次或开过的人不到 30 个的不排名。</p>'
          : `<p>K/D 是击杀除以阵亡。${RULE}${kind === 'ground' ? '打掉的坦克、飞机、船都算。' : ''}</p>
        ${kind === 'ground' ? '<p>权重看你带的最高的那辆车，低权重的初始车不影响，组队看全队最高的。</p>' : '<p>12.0 以上的榜单从录像里数，两边的数不要直接比。</p>'}
        <p>人次少的会先往平均值靠一点再排，表里写的还是原来的数。</p>`}</details>` };
  }
  /** What 导出长图 of 科比队列 starts from, and its rows for the conditions chosen there. */
  const queueNow = () => ({ ...look, ...reach(shown), title: shown.title, ground: shown.ground, top: shown.ground ? shown.top - 1 : LOW - 1, win: shown.win });
  async function queueRanked(s) {
    const mode = s.ground ? 'ground' : 'air', [idx, got] = [await open(), await table(mode, s.win)], v = { ground: s.ground, rows: got.rows, top: s.ground ? await ceiling(mode) : 43, win: s.win };
    if (s.by === 'craft') await planesOf(v);
    return { sort: 'rate', asof: got.asof, total: summary(idx, mode, s.win), rows: queues(v, s).map(r => ({ ...r, sure: true, room: roomOf(v, r.br), name: craftName(r) })) };
  }
  /** For the header of a ground page: how much there is and how new it is. null before the list of files is here. */
  const info = async () => { const idx = await open(); return { games: summary(idx, 'ground', 'all')?.games || 0, asof: idx.asof }; };
  return { controls, home, lower: state => home(state, true), planes, board, queueNow, queueRanked, info, ranked: (kind, s) => ranked(kind, s), figure, label, COLUMNS, unitTop: () => unitTop, unitPeriods: () => unitPeriods.map(p => [p[1], p[2]]), classes: CLASSES, fail: problem => `<div class="panel empty" role="alert"><h3>${problem.empty || problem.missing ? '暂时没有数据' : '没能载入'}</h3><p>${esc(problem.message)}</p>${problem.empty ? '' : '<button type="button" class="outline" data-kd-again>再试一次</button>'}</div>` };
}
