'use strict';

const $ = selector => document.querySelector(selector);
const $$ = selector => Array.from(document.querySelectorAll(selector));
const byId = id => document.getElementById(id);
const hasWindow = typeof window !== 'undefined';
const getChrome = () => (hasWindow && window.KobeSiteChrome) ? window.KobeSiteChrome : null;
const getWtcb = () => (hasWindow && window.KobeWtcbToolbar) ? window.KobeWtcbToolbar : null;

const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
})[char]);
const art = (kind, id, cls) => (hasWindow && window.KobeArt?.html(kind, id, cls)) || ''; // unit-art.js; the page is complete without it
const icon = name => `<svg class="icon" aria-hidden="true"><use href="#${name}"/></svg>`;
const num = value => Number(value).toLocaleString('en-US');
const br = rank => (1 + Math.floor(rank / 3) + [0, .3, .7][rank % 3]).toFixed(1);
const pct = rate => rate == null ? '—' : rate > 0 && rate < .0005 ? '<0.1%' :
  rate < 1 && rate > .9995 ? '>99.9%' : (rate * 100).toFixed(1) + '%';
const signed = value => (value > 0 ? '+' : '') + value.toFixed(1);
const hourName = hour => String(hour).padStart(2, '0') + ':00';

const TZ_OPTIONS_LIST = [
  ['Asia/Shanghai', '北京时间 (UTC+8)', '北京时间'],
  ['America/New_York', '美东时间 (ET)', '美东时间'],
  ['Europe/Berlin', '中欧时间 (CET)', '中欧时间'],
  ['UTC', 'UTC (标准时)', 'UTC'],
  ['local', '本地时区', '本地时间'],
];
const zones = Object.fromEntries(TZ_OPTIONS_LIST.map(([k, , short]) => [k, short]));
const SERVER_ZONES = new Set(['Asia/Shanghai', 'America/New_York', 'UTC']);

function tzIana(tz = state.tz) {
  const chrome = getChrome();
  if (chrome) return chrome.ianaTz(tz);
  if (tz === 'local') {
    try {
      const resolved = Intl.DateTimeFormat().resolvedOptions().timeZone;
      if (resolved && typeof resolved === 'string') return resolved;
    } catch {}
    return 'UTC';
  }
  return Object.hasOwn(zones, tz) ? tz : 'Asia/Shanghai';
}

function tzLabel(tz = state.tz) {
  const chrome = getChrome();
  if (chrome) return chrome.shortLabel(tz);
  return zones[tz] || '北京时间';
}

function dateIn(stamp, zone = state.tz) {
  const chrome = getChrome();
  if (chrome) {
    return chrome.formatTime(stamp, { tz: zone, style: 'short', separator: '/', withZone: false });
  }
  return new Intl.DateTimeFormat('zh-CN', {
    month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: tzIana(zone)
  }).format(new Date(stamp * 1000));
}

function formatStamp(stamp, withZone = true) {
  const chrome = getChrome();
  if (chrome) {
    return chrome.formatTime(stamp, { tz: state.tz, style: 'short', separator: '/', withZone });
  }
  const core = dateIn(stamp, state.tz);
  return withZone ? `${core} ${tzLabel(state.tz)}` : core;
}

const sizeNames = ['', '单排', '双排', '三排', '四排'];
const titles = {
  combat: '空战强度榜',
  kobe: '怎么组队最容易吃肉',
  avoid: '怎么躲开天敌',
  data: '分房是怎么算出来的'
};
const pageTitles = {
  combat: '强度排行榜 · KOBE Air RB',
  kobe: '分房分析 · KOBE Air RB',
  avoid: '避开天敌 · KOBE Air RB',
  data: '机制与样本 · KOBE Air RB'
};
const eventNames = {
  kobe: '科比率', wild: '野生科比率', physical: '含拖带科比率', comfy: '不坐牢舒适率', m0: '大班长率',
  whole: '整局遭遇率', enemy: '对面遭遇率', friend: '路人队友遭遇率'
};
const primary = ['f_15ex', 'su_35s', 'mig_35', 'su_30sm', 'fa_18e_block_2', 'j_10c', 'rafale_c_f3', 'su_27sm', 'j_11a'];
const codes = {
  usa: 'USA', germany: 'GER', ussr: 'USSR', britain: 'GBR', japan: 'JPN', china: 'CHN',
  italy: 'ITA', france: 'FRA', sweden: 'SWE', israel: 'ISR'
};
// Enough to draw the picker and the title before the data arrives; replaced by config.vehicles.
const bootNations = {
  usa: { name: '美国', short: '美' }, germany: { name: '德国', short: '德' }, ussr: { name: '苏联', short: '苏' }, britain: { name: '英国', short: '英' },
  japan: { name: '日本', short: '日' }, china: { name: '中国', short: '中' }, italy: { name: '意大利', short: '意' }, france: { name: '法国', short: '法' },
  sweden: { name: '瑞典', short: '瑞' }, israel: { name: '以色列', short: '以' }
};
const bootCraft = Object.fromEntries([
  ['f_15ex', 'F-15EX 鹰 II', 'usa', 43], ['su_35s', 'Su-35S 苏-35S', 'ussr', 43], ['mig_35', 'MiG-35 米格-35', 'ussr', 40],
  ['su_30sm', 'Su-30SM 苏-30SM', 'ussr', 43], ['fa_18e_block_2', 'F/A-18E Block 2 超级大黄蜂', 'usa', 43], ['j_10c', 'J-10C 歼-10C 猛龙', 'china', 43],
  ['rafale_c_f3', 'Rafale C F3 阵风', 'france', 43], ['su_27sm', 'Su-27SM 苏-27SM 侧卫', 'ussr', 39], ['j_11a', 'J-11A 歼-11A 侧卫', 'china', 38]
].map(([id, name, nation, rank]) => [id, { id, name, nation, tiers: [rank], counts: {} }]));
const craftOf = id => (config ? vehicles : bootCraft)[id];
const nationInfo = tag => (config?.nations || bootNations)[tag];
const initialTz = () => getChrome()?.getTz() || 'Asia/Shanghai';
const defaults = () => ({
  vehicle: 'f_15ex', rank: config?.meta?.cap || 43, any: false, target: 'su_35s', target_rank: 'all', scope: 'whole',
  size: 'all', pool: 'set', mate: 'any', nations: [], tz: initialTz(), hour: 'all',
  objective: 'kobe', sort: 'model', showDecoy: true, min_sessions: 'smart', s: 'self', offset: 0,
  battle: 'air', at: '', land: '', win: 'all', foe: '', cls: '', // foe, cls: 陆战「避开天敌」 (the address says target)
  unit: '', goal: '', // 陆战: what you drive; goal 'free': not 1.0 below the top (else: top of the room)
  view: '', btab: '', bfrom: '', bto: '', bsize: '', bland: '', bgoal: '', border: '' // view 'board': 科比排行榜 (board.js) and its conditions
});
let config, vehicles, dynamic, result, clockStatus;
const state = defaults();
const modeStateCache = { kobe: null, avoid: null, ground: null, gavoid: null }; // ground and gavoid: 吃肉 and 避开天敌 of 陆战
let mode = 'kobe', requestId = 0, versionId = 0;
let online = true, pollFailures = 0;
let lastRenderedMode = '', lastRenderedBoard = '', shownBattle = '';
let pilotQuickValue = '';
let cbFilterComposing = false;
let pendingCombatRestore = true;

const isAny = () => mode === 'kobe' && state.any;
const isAvoid = () => mode === 'avoid';
// 陆战, and air battles below 12.0 (kd-all.js): two views of 吃肉 with their own controls and figures. For the visitor
// 空战 is one list of BRs; state.battle only says which source answers.
const BATTLES = { air: '空战', low: '空战', ground: '陆战' };
const LOW = 33; // rank of 12.0
const topOn = () => mode === 'kobe' && state.view === 'board'; // 科比排行榜 (board.js)
const kdOn = () => mode === 'kobe' && state.view !== 'board' && state.battle !== 'air';
const gaOn = () => mode === 'avoid' && state.battle === 'ground'; // 避开天敌 of 陆战 (ground-avoid.js)
const gqOn = () => mode === 'kobe' && state.view !== 'board' && state.battle === 'ground'; // 陆战科比队列 (ground-queue.js)
const lqOn = () => mode === 'kobe' && state.view !== 'board' && state.battle === 'low'; // 科比队列 below 12.0 (ground-queue.js)
/** A view with figures of its own, not from the air replays' engine; viewKey says which one. */
const boardOn = () => kdOn() || gaOn() || topOn();
const viewKey = () => (topOn() ? 'board-' + state.battle : gaOn() ? 'gavoid' : state.battle);
/** 'air' or 'ground': the side of the site this visitor is on (site-nav.js). */
const side = () => getChrome()?.side?.() || 'air';
const keptAs = m => (side() !== 'ground' ? m : m === 'kobe' ? 'ground' : m === 'avoid' ? 'gavoid' : m);
const maxBR = () => config?.meta?.cap || Math.max(42, ...(config?.ranks || [43]));

function isStaticRuntime() {
  return Boolean(hasWindow && window.KobeStaticAPI && window.KobeStaticAPI.isStaticMode());
}

function syncRuntimeButtons() {
  if (typeof document === 'undefined' || !document.getElementById) return;
  const syncBtn = byId('syncBtn');
  if (syncBtn) syncBtn.hidden = isStaticRuntime();
}

function flag(tag) { return window.KobeStaticAPI.flag(tag); }
function country(tag, full = false) {
  const nation = nationInfo(tag);
  return `<span class="country" title="${nation.name} · ${codes[tag]}">${flag(tag)}${full ? nation.short + ' ' + codes[tag] : nation.short}</span>`;
}
function control(key, value, label, extra = '') {
  const active = String(state[key]) === String(value);
  return `<button type="button" data-set="${key}" data-value="${esc(value)}" aria-pressed="${active}" ${extra}>${label}</button>`;
}
function segments(key, options, label, cls = '') {
  return `<div class="segments ${cls}" role="group" aria-label="${label}">${Object.entries(options).map(
    ([value, content]) => control(key, value, content)).join('')}</div>`;
}
function select(key, options, label) {
  return `<select id="sel-${key}" data-choice="${key}" aria-label="${label}">${options.map(([value, text, disabled]) =>
    `<option value="${esc(value)}" ${String(state[key]) === String(value) ? 'selected' : ''} ${disabled ? 'disabled' : ''}>${esc(text)}</option>`).join('')}</select>`;
}
function toggle(key, label) {
  return `<label class="toggle"><input type="checkbox" data-switch="${key}" ${state[key] ? 'checked' : ''}><span></span>${label}</label>`;
}
function toast(text) {
  const chrome = getChrome();
  if (chrome) {
    chrome.toast(text, 3200);
    return;
  }
  const el = typeof document !== 'undefined' && document.getElementById ? byId('toast') : null;
  if (el) {
    el.textContent = text;
    el.hidden = false;
  }
}
function error(text = '') {
  const el = byId('error');
  if (!el) return;
  el.hidden = !text;
  el.textContent = text;
}

async function api(path, options) {
  if (isStaticRuntime()) {
    syncRuntimeButtons();
    return window.KobeStaticAPI.request(path, options);
  }
  const isGet = !options || !options.method || options.method === 'GET';
  const selected = hasWindow && new URLSearchParams(window.location?.search).get('br_pool');
  const suffix = selected && !path.startsWith('combat') ?
    (path.includes('?') ? '&' : '?') + 'br_pool=' + encodeURIComponent(selected) : '';
  let response;
  try {
    response = await fetch('api/' + path + suffix, { cache: 'no-store', ...options });
  } catch (netErr) {
    if (isGet && hasWindow && window.KobeStaticAPI) {
      window.KOBE_FORCE_STATIC = true;
      syncRuntimeButtons();
      return window.KobeStaticAPI.request(path, options);
    }
    throw netErr;
  }
  const ct = response.headers?.get?.('content-type') || '';
  if (!ct.includes('application/json')) {
    if (isGet && hasWindow && window.KobeStaticAPI) {
      window.KOBE_FORCE_STATIC = true;
      syncRuntimeButtons();
      return window.KobeStaticAPI.request(path, options);
    }
    throw new Error('服务未返回有效 JSON (' + response.status + ')');
  }
  const json = await response.json();
  if (!response.ok) throw new Error(json.error || '服务未响应');
  syncRuntimeButtons();
  return json;
}

function hoursInZone(tz = state.tz) {
  if (!config?.meta?.hours) return new Array(24).fill(0);
  const iana = tzIana(tz);
  if (config.meta.hours[iana]) return config.meta.hours[iana];
  if (hasWindow && window.KobeStaticAPI?.hourCountsForZone) {
    return window.KobeStaticAPI.hourCountsForZone(config.meta, iana);
  }
  const utcCounts = config.meta.hours.UTC || new Array(24).fill(0);
  const baseDay = Math.floor((config.meta.midpoint || config.meta.end || 1797420000) / 86400) * 86400;
  let fmt;
  try {
    fmt = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hourCycle: 'h23', timeZone: iana });
  } catch {
    return utcCounts;
  }
  const counts = new Array(24).fill(0);
  for (let u = 0; u < 24; u++) {
    const h = (Number(fmt.format(new Date((baseDay + u * 3600) * 1000))) || 0) % 24;
    counts[h] += utcCounts[u] || 0;
  }
  return counts;
}

function shiftHourBetweenZones(hourVal, fromTz, toTz) {
  if (!Number.isInteger(hourVal)) return hourVal;
  const stamp = config?.meta?.midpoint || config?.meta?.end || Math.floor(Date.now() / 1000);
  const hourAt = z => {
    try {
      return Number(new Intl.DateTimeFormat('en-GB', {
        hour: '2-digit', hourCycle: 'h23', timeZone: tzIana(z)
      }).format(new Date(stamp * 1000))) || 0;
    } catch {
      return 0;
    }
  };
  return ((hourVal + hourAt(toTz) - hourAt(fromTz)) % 24 + 24) % 24;
}

function normalize(text) {
  return String(text ?? '').toLowerCase().normalize('NFKC').replace(/[\s_./·-]/g, '');
}
function tokens(entry) {
  const slug = entry.id.replace(/^su[_-]/, 'su').replace(/^j_/, 'jian').replace(/^mig[_-]/, 'mige');
  const pinyin = [['阵风','zhenfeng'],['台风','taifeng'],['大黄蜂','dahuangfeng'],['侧卫','cewei'],
    ['鹰狮','yingshi'],['雄猫','xiongmao'],['闪电','shandian'],['战隼','zhansun'],
    ['幻影','huanying'],['猛龙','menglong'],['鬼怪','guiguai'],['台风','typhoon']];
  return [entry.id, entry.name, slug, codes[entry.nation], config.nations[entry.nation].name,
    entry.id === 'f_35i_adir' ? 'F35A' : '', entry.id === 'ef_2000_aesa' ? '德台风AESA' : '',
    ...entry.tiers.map(br), ...pinyin.filter(([cn]) => entry.name.includes(cn)).map(([,en]) => en)
  ].map(normalize);
}
function shortName(id) {
  if (id === 'fa_18e_block_2') return 'F/A-18E';
  if (id === 'ef_2000_block_10') return '台风 B10';
  if (id === 'f_2a_adtw') return 'F-2A ADTW';
  if (id.startsWith('ef_2000')) return craftOf(id).name.split(' ').slice(-1)[0] + (id.includes('aesa') ? ' AESA' : '');
  return craftOf(id).name.split(' ')[0];
}
/** 「我开什么」 and 「不想遇到谁」: the card of picker.js. One card per aircraft and BR; to avoid, one per aircraft. */
/** low: the aircraft chosen on the page below 12.0 (ground-queue.js); its card is this one, so the panel is the same. */
function aircraft(field, low) {
  const isTarget = field === 'target', every = !isTarget && !low && isAny();
  const both = field === 'vehicle' && mode === 'kobe'; // every aircraft from 1.0, on whichever side of 12.0 the page is
  if (both && config && !lowList && hasWindow && isStaticRuntime()) readLowCard();
  const under = () => (both && lowList) || [];
  const id = every || low ? '' : state[field], entry = craftOf(id);
  const rank = state[isTarget ? 'target_rank' : 'rank'];
  const at = entry && (rank === 'all' ? Math.max(...entry.tiers) : rank);
  const brs = list => [...list].sort((a, b) => a - b).map(br).join(' / ');
  const shown = low ? { id: low.id, name: low.name, land: low.land, rank: low.rank, br: br(low.rank) }
    : entry && { id, name: entry.name, land: entry.nation, rank: at, br: rank === 'all' && entry.tiers.length > 1 ? '全部档位' : br(at) };
  const any = isTarget && !entry;
  const items = () => (config ? Object.values(vehicles) : []).flatMap(e => (isTarget ? [Math.max(...e.tiers)] : e.tiers).map(tier => ({
    id: e.id, name: e.name, short: shortName(e.id), land: e.nation, rank: tier, br: isTarget ? brs(e.tiers) : br(tier), groupBr: br(tier), key: e.id, tokens: e.tokens })))
    .filter(u => u.rank >= LOW || !under().length) // below 12.0 the list of kd/ is the whole one
    .concat(under().map(u => ({ id: u.id, name: u.name, short: u.short, land: u.land, rank: u.rank, br: br(u.rank), groupBr: br(u.rank), key: u.id, tokens: u.tokens })));
  return `<div class="air-pick">${window.KobePicker.card({
    field, side: 'air', label: isTarget ? '不想遇到谁' : '我开什么', recent: !isTarget, off: !config,
    chosen: shown || (any ? { id: 'any15', name: `任意 ${br(maxBR())} 顶喷`, br: br(maxBR()), bare: true } : null),
    empty: { title: every ? '全部飞机' : '数据载入中', sub: every ? br(state.rank) : '' },
    action: isTarget ? '<button type="button" class="text-btn" data-pick="target" data-id="any15">任意 ' + br(maxBR()) + '</button>' : '',
    nothing: mode === 'kobe' && !isTarget ? '<button type="button" data-set="battle" data-value="low">看 12.0 以下的空战</button>' : '',
    none: isTarget ? { title: `任意 ${br(maxBR())} 顶喷`, attrs: 'data-pick="target" data-id="any15"' } : null,
    rank: low?.rank ?? at ?? state.rank, items,
    met: r => new Map(both && r < LOW && lowList ? under().filter(u => u.rank === r).map(u => [u.id, u.n]) : Object.values(vehicles || {}).map(e => [e.id, isTarget ? e.usage : e.counts[r] || 0])),
    nations: Object.entries(config?.nations || bootNations).map(([tag, nation]) => [tag, nation.short.length > 1 ? nation.short : nation.name]),
    attrs: u => `data-pick="${field}" data-id="${esc(u.id)}"` + (isTarget ? '' : ` data-rank="${u.rank}"`) + (both && u.rank < LOW ? ` data-land="${u.land}"` : ''),
  })}${entry ? tiers(entry, isTarget) : ''}</div>`;
}
function tiers(entry, isTarget) {
  if (!config || entry.tiers.length < 2) return '';
  const ref = dynamic[entry.id];
  const field = isTarget ? 'target_rank' : 'rank';
  const pinned = config.meta.epoch_id === 1 && ref && !entry.drift;
  const options = entry.tiers.map(rank => {
    let text = '';
    if (pinned) {
      const triggers = ref.mods.filter(mod => mod.delta === rank - ref.base);
      const removed = ref.mods.filter(mod => mod.delta > rank - ref.base);
      if (ref.steps) text = ref.steps[rank] || '';
      else if (triggers.length) text = '挂载 ' + triggers.map(mod => mod.name).join(' / ');
      else if (removed.length === 1) text = '卸下 ' + removed[0].name + (removed[0].remain ? '，保留 ' + removed[0].remain : '');
      else text = '不启用加权改装';
      if (!ref.steps && triggers.length && removed.length) text += '，不含更高档';
    }
    return control(field, rank, `<b>${br(rank)}</b> ${esc(text)}`, `title="mrank ${rank} · ${num(entry.counts[rank] || 0)} 人次"`);
  });
  if (isTarget) options.unshift(control(field, 'all', '任意挂载档位'));
  return `<div class="tiers"><div class="label">${pinned ? '动态挂载权重' : '已观测权重'}${pinned ?
    '<button type="button" class="text-btn" data-action="modHelp" data-id="' + esc(entry.id) + '">档位原理 ' + icon('info') + '</button>' : ''}</div>
    <div role="group" aria-label="动态权重">${options.join('')}</div>
    ${!isTarget && !isAvoid() ? '<button type="button" class="text-btn compare-btn" data-action="compare">' + icon('compare') + '对比该机高低挂载档位收益</button>' : ''}</div>`;
}
function timeOptions() {
  const counts = hoursInZone(state.tz);
  return [['all','全时段综合'], ['auto','自动推荐最佳时段'], ...counts.map((count, hour) =>
    [hour, hourName(hour) + ' – ' + hourName((hour + 1) % 24) + (count ? ' · ' + num(count) + ' 局' : ' · 待采样入库'), !count])];
}
// Filters outside the always-visible three (aircraft, party size, metric). Each entry can be removed alone.
function moreFilters() {
  const def = defaults(), out = [], low = state.battle === 'low'; // below 12.0 only teammates, hour and minimum apply
  if (isAny() && !low) out.push(['any', '不限机型，只按权重']);
  state.nations.forEach((tag, index) => out.push(['nation:' + index, '队友含 ' + nationInfo(tag).name]));
  if (state.pool !== def.pool && !low) out.push(['pool', '区分重复国家']);
  if (state.mate !== def.mate && !low) out.push(['mate', { full: '全员同权', decoy: '带低权重队友', one: '只带低一档诱饵' }[state.mate]]);
  if (state.hour !== def.hour) out.push(['hour', state.hour === 'auto' ? '自动选最佳时段' : tzLabel(state.tz) + ' ' + hourName(state.hour)]);
  if (state.min_sessions !== def.min_sessions) out.push(['min_sessions', state.min_sessions === '1' ? '不限局数' : '至少 ' + state.min_sessions + ' 局']);
  if (!isAvoid() && !low && state.showDecoy !== def.showDecoy) out.push(['showDecoy', '不显示诱饵对比']);
  return out;
}
function clearFilter(key) {
  if (key === '*') { for (const [name] of moreFilters().reverse()) clearFilter(name); return; }
  if (key.startsWith('nation:')) state.nations.splice(Number(key.slice(7)), 1);
  else state[key] = defaults()[key];
}
function filterToggleLabel() {
  const count = moreFilters().length, opened = byId('sidebar')?.classList.contains('expanded');
  return `<span>${opened ? '收起筛选' : '更多筛选'}${count ? ` <b class="filter-count">${count}<span class="sr-only"> 项已改</span></b>` : ''}</span>${icon('down')}`;
}
function renderFilterState() {
  const toggleBtn = byId('filters'), chips = byId('activeFilters');
  if (toggleBtn) toggleBtn.innerHTML = filterToggleLabel();
  if (!chips) return;
  const list = boardOn() && !gqOn() && !lqOn() ? [] : moreFilters();
  chips.hidden = !list.length;
  chips.innerHTML = list.length ? `<span class="chips__label">已筛选</span>${list.map(([key, label]) =>
    `<button type="button" class="chip" data-clear="${key}" aria-label="移除筛选：${esc(label)}">${esc(label)}${icon('close')}</button>`).join('')}
    ${list.length > 1 ? '<button type="button" class="text-btn chips__all" data-clear="*">全部清除</button>' : ''}` : '';
}
/** The one list of BRs at the top of 吃肉. now: the text of the chosen one, or null while the page is still finding it. */
function brSelect(label, options, now) {
  return `<div class="br-pick"><label class="label" for="sel-at">${label}</label><select id="sel-at" data-choice="at">${now ? '' : '<option value="" selected>选权重</option>'}${options.map(([value, text]) =>
    `<option value="${value}"${value === now ? ' selected' : ''}>${text}</option>`).join('')}</select></div>`;
}
/** Every BR of 空战: all of them below 12.0, from there on those the replays have. */
const airBRs = () => Array.from({ length: maxBR() + 1 }, (_, rank) => rank).filter(rank => rank < LOW || !config || config.ranks.includes(rank)).map(rank => +br(rank));
/** The aircraft stays when it is flown at the chosen BR, otherwise the list is about every aircraft there. */
function chooseBR(text) {
  const rank = Array.from({ length: maxBR() + 1 }, (_, i) => i).find(i => br(i) === text);
  if (rank == null) return;
  if (rank < LOW) return Object.assign(state, { battle: 'low', at: text });
  const vehicle = state.battle === 'low' && craftOf(state.unit)?.tiers.includes(rank) ? state.unit : state.vehicle;
  Object.assign(state, { battle: 'air', vehicle, rank, s: 'self', any: state.any || !craftOf(vehicle)?.tiers.includes(rank) });
}
function renderControls() {
  const avoid = isAvoid();
  if (boardOn()) {
    $('#controls').innerHTML = topOn() ? '' : (gaOn() ? ga : gqOn() ? gq : lqOn() ? lq : kd)?.controls(state) || ''; // the ranking has its own, above its rows
    renderFilterState();
    return;
  }
  const rank = state.rank;
  const teamRank = avoid && state.s !== 'self' ? state.s : rank;
  const nationTable = config?.nations || bootNations;
  const nationChips = Object.entries(nationTable).map(([tag, nation]) =>
    `<button type="button" data-nation="${tag}" title="${nation.name}" aria-pressed="${state.nations.includes(tag)}"
      ${state.nations.length === 3 ? 'disabled' : ''}>${country(tag)}</button>`).join('');
  const selected = state.nations.map((tag, index) =>
    `<button type="button" data-remove="${index}" aria-label="移除${nationInfo(tag).name}">${country(tag)} ${icon('close')}</button>`).join('');
  const squadRanks = Array.from({length:Math.max(0, maxBR() - rank)}, (_,index) => rank + index + 1);
  const band = meatBand(rank);
  const comfortHint = rank + 1 < maxBR()
    ? `舒适房包括 ${br(rank)} ${term('m0')}和 ${br(rank + 1)} 上一档。`
    : `舒适房只计 ${br(rank)} ${term('m0')}，${br(maxBR())} 撞顶算${term('m3')}。`;
  const goal = `<div class="label">看哪个指标</div>${rank < maxBR()
    ? segments('objective',{kobe:'科比率', wild:'野生科比率', comfy:'舒适房率', m0:'大班长率'},'看哪个指标','objectives')
    : segments('objective',{kobe:'科比率', wild:'野生科比率'},'看哪个指标','objectives')}
    <p class="hint">${state.objective === 'comfy' ? comfortHint : state.objective === 'm0' && rank < maxBR()
      ? `按房间最高 = ${br(rank)} 排序，也就是当${term('m0')}的比例。`
      : `${term(state.objective === 'wild' ? 'wild' : 'kobe')}：对面至少 4 架 ${band.range}${state.objective === 'wild' ? '，不算高权重队友带进来的' : ''}。${band.minus1Text} 只低一档，不算。`}</p>`;
  const scope = { whole: '整局', enemy: '对面', friend: '路人队友' };
  $('#controls').innerHTML = `<section class="fields">${avoid ? '' : brSelect('你飞的权重', airBRs().map(at => [at.toFixed(1), at.toFixed(1)]), br(rank))}${aircraft('vehicle')}
    ${avoid ? aircraft('target') : ''}</section>
    <section class="fields primary-fields">
      ${avoid ? `<div class="label">不想在哪里遇到</div>${segments('scope', scope, '不想在哪里遇到')}` : ''}
      <div class="label">组队人数</div><div class="segments sizes" role="group" aria-label="组队人数">
        ${control('size','all','不限') + [1,2,3,4].map(value => control('size',value,sizeNames[value],`aria-label="${sizeNames[value]} ${value} 人"`)).join('')}
      </div>
      <div class="upper-limit">${control('size','max2','最多 2 人')}${control('size','max3','最多 3 人')}</div>
      ${avoid ? `<div class="label${state.s === 'self' ? ' squad-default' : ''}">小队最高权重</div>${select('s',[['self', '队友不高于我 · ' + br(rank)], ...squadRanks.map(value =>
        [value,'队友最高 ' + br(value)])], '小队最高权重')}` : goal}
    </section>
    <button type="button" id="filters" class="more-filters" aria-expanded="${$('#sidebar').classList.contains('expanded')}" aria-controls="filterBody">${filterToggleLabel()}</button>
    <div id="filterBody"><section class="fields">
      <div class="label">指定队友国家<small>可重复 · ${state.nations.length} / 3</small></div>
      <div class="country-grid">${nationChips}</div>
      ${selected ? '<div class="chosen">' + selected + '</div>' : ''}
      ${segments('pool',{set:'合并重复国家',exact:'区分重复国家'},'重复国家怎么算')}
      <p class="hint">${state.pool === 'set' ? '美美德和美德德算同一组，样本更多、更稳。' : '美美德和美德德分开计算，样本更少。'}</p>
      <div class="label">队友权重</div>
      ${select('mate',[['any','不限'],['full','全员同权 · ' + br(teamRank),teamRank !== rank],['decoy','含低权重队员 · 至少一人 ≤' + br(Math.max(0, teamRank - 1))],
        ['one','只带低一档诱饵 · 最低 ' + br(Math.max(0, teamRank - 1)),teamRank > rank + 1]],'队友权重')}
      ${avoid ? '' : toggle('showDecoy','展开时显示诱饵对比') + toggle('any','不限机型，只按国家和权重查')}
    </section>
    <section class="fields">
      <div class="label"><label for="sel-hour">游玩时段</label></div>
      ${select('hour', timeOptions(), '游玩时段')}
      ${select('tz', TZ_OPTIONS_LIST.map(([val, label]) => [val, label]), '显示与游玩时区')}
      <div class="label"><label for="sel-min_sessions">最低局数</label></div>
      ${select('min_sessions', [['smart','优先 15 局以上'],['1','全部样本'],['15','≥15 局'],['30','≥30 局'],['100','≥100 局']], '最低局数')}
    </section></div>`;
  renderFilterState();
}

// ── 分房分析 / 避开天敌: evidence rules ──────────────────────────────────────
// Under 30 matches a row never leads a conclusion and never takes a colour. Two rows whose observed 95 %
// intervals overlap share a tier: their order is the model's guess, not a finding.
const CREDIBLE = 30;
const PAGE_ROWS = 12, BLOCK_ROWS = 60;
const uiKit = () => getChrome()?.ui || null;
function setNumber(el, text) {
  uiKit()?.sizeNumber?.(el.parentNode, text);
  if (!uiKit()?.swapText) { el.textContent = text; return; }
  uiKit().swapText(el, text);
}
const credible = row => row.sessions >= CREDIBLE;
// Newcombe difference on the effective sample size: seats in one match are not independent.
function effDiff(a, b) {
  const kit = uiKit();
  if (!kit || !a || !b) return null;
  const diff = kit.rateDiff(a.actual * a.n_eff, a.n_eff, b.actual * b.n_eff, b.n_eff);
  return diff && { ...diff, minN: Math.min(a.sessions, b.sessions) };
}
// '' = not established; 'good' / 'bad' = the observed rate differs from solo beyond error.
function versusSolo(row, r = result) {
  const diff = row.k === 1 ? null : effDiff(row, r?.soloRow);
  if (!diff || !diff.significant || diff.minN < CREDIBLE) return '';
  return (isAvoid() ? diff.d < 0 : diff.d > 0) ? 'good' : 'bad';
}
function assignTiers(rows) {
  let tier = 1, lead = null;
  for (const row of rows) {
    if (lead && credible(row) && (isAvoid() ? row.wilson[0] > lead.wilson[1] : row.wilson[1] < lead.wilson[0])) {
      tier++;
      lead = row;
    } else if (!lead && credible(row)) lead = row;
    row.tier = tier;
  }
}
function soloRate(r = result) {
  if (r.soloRow) return r.soloRow.model;
  return r.rows.find(row => row.solo)?.solo[r.event] ?? null;
}

const TERMS = {
  kobe: ['科比率', '一局里对面至少有 4 架比你低两到三档（约低 0.7 到 1.0）的飞机，这样的对局所占的比例。只低一档的不算。'],
  wild: ['野生科比率', '和科比率一样，但只数自己权重就低的敌机，不算被高权重队友带进来的那些。'],
  jail: ['坐牢', '这一局没得吃。顶格机按“对面没有一架低两到三档的飞机”计算，其余机型按被排进高两档以上的房间计算。'],
  m0: ['大班长', '你们小队的最高权重就是整个房间的最高权重，对面没有比你更高的。'],
  m2: ['小壮丁', '房间最高权重比你们高两档，而且没有撞到顶格。'],
  m3: ['大壮丁', '房间最高权重比你们高三档，或者一路高到了当前版本的顶格（撞顶）。'],
  bait: ['诱饵', '小队里故意开低权重的队友。分房只看小队里最高的权重，所以带诱饵不会让房间变低；有没有用，看“同阵营实测”。'],
};
function term(key, label = TERMS[key][0]) {
  return `<button type="button" class="term" data-term="${key}" aria-haspopup="dialog">${label}</button>`;
}
let termClosed = { key: '', at: 0 };
function showTerm(button) {
  const box = byId('termPop'), key = button.dataset.term;
  if (!box?.showPopover || (termClosed.key === key && performance.now() - termClosed.at < 250)) return;
  box.dataset.key = key;
  box.innerHTML = `<strong>${TERMS[key][0]}</strong><p>${TERMS[key][1]}</p><a href="#data">全部口径说明</a>`;
  box.showPopover();
  const at = button.getBoundingClientRect(), own = box.getBoundingClientRect();
  const below = at.bottom + 8 + own.height < window.innerHeight - 72;
  box.style.left = Math.max(12, Math.min(at.left, window.innerWidth - own.width - 12)) + 'px';
  box.style.top = (below ? at.bottom + 8 : Math.max(12, at.top - own.height - 8)) + 'px';
}

function badge(row) {
  const good = row.stability === 'stable';
  const text = good ? '前后一致' : row.stability === 'thin' ? '样本较少' : '前后不一致或样本浅';
  return `<span class="badge ${row.stability}" title="${esc(row.reason)} · ${num(row.sessions)} 局">${icon(good ? 'check' : 'info')}${text}</span>`;
}
function stabilityText(row) {
  const [first, second] = row.halves;
  switch (row.reason) {
    case '跨时段稳定': return '前后两段时间结果一致';
    case '样本偏浅': return '局数太少，结果随时会变';
    case '半段样本不足': return '分成前后两段后样本不够';
    case '前后段波动 > 20 pp': return `前半段 ${pct(first.rate)}，后半段 ${pct(second.rate)}`;
    case '相对基线反向': return first.rate > first.baseline ? '前半段高于同类，后半段低于' : '前半段低于同类，后半段高于';
    case '有效样本偏浅': return '有效样本偏少';
    case '置信区间较宽': return '误差范围偏大';
    default: return esc(row.reason);
  }
}
function metric(label, value, change = '', tone = '') {
  return `<div class="metric ${tone}"><span>${label}</span><strong>${value}</strong>${change}</div>`;
}
// Model-minus-model difference. Only the ranked metric has an observed test against solo, so only it may be coloured.
function delta(row, key, count = false) {
  if (!row.solo) return '';
  const diff = row.prediction[key] - row.solo[key];
  const tone = key === result.event && uiKit() ? versusSolo(row) : '';
  return `<small class="${tone}">较单排 ${signed(diff * (count ? 1 : 100))}${count ? ' 架' : '<span class="long-unit"> 个百分点</span><span class="short-unit"> pt</span>'}</small>`;
}
// Your own seat first; `focal` is -1 when no aircraft is chosen.
function orderedSeats(row) {
  const seats = row.recipe.seats.slice();
  const focal = isAny() ? -1 : seats.findIndex(seat => seat.nation === craftOf(state.vehicle).nation && seat.rank === result.rank);
  if (focal > 0) seats.unshift(seats.splice(focal, 1)[0]);
  return { seats, focal };
}
function recipe(row) {
  const { seats, focal } = orderedSeats(row);
  const same = seats.every(seat => seat.rank === seats[0].rank);
  return seats.map((seat, index) =>
    `<span class="ticket">${country(seat.nation)}${focal !== -1 && index === 0 ? '<em>你</em>' : ''}${same ? '' : `<b>${br(seat.rank)}</b>`}</span>`
  ).join('<span class="plus">+</span>');
}
function recipeNote(row) {
  const ranks = row.recipe.seats.map(seat => seat.rank);
  const same = ranks.every(rank => rank === ranks[0]);
  return sizeNames[row.k] + (row.hour == null ? '' : ' · ' + hourName(row.hour)) + (row.k === 1 ? ' · ' : same ? ' · 都是 ' : ' · 最高 ') + br(Math.max(...ranks));
}
const comboName = row => row.k === 1 ? '单排' : orderedSeats(row).seats.map(seat => nationInfo(seat.nation).short).join('+');
// `known` lists the segments whose value already stands beside the bar, so no number is printed twice.
function stacked(values, labels, colors, known = []) {
  return `<div class="stacked" role="img" aria-label="${esc(labels.map((label,index)=>label + pct(values[index])).join('，'))}">${values.map((value,index) =>
    `<span style="width:${Math.max(0, value * 100)}%;background:var(--${colors[index]})"></span>`).join('')}</div>
    <div class="legend">${labels.map((label,index) =>
    `<span><i style="background:var(--${colors[index]})"></i>${label}${known.includes(index) ? '' : ` <b>${pct(values[index])}</b>`}</span>`).join('')}</div>`;
}
function meatBand(s) {
  const low = Math.max(0, s - 3), high = Math.max(0, s - 2), minus1 = Math.max(0, s - 1);
  const range = low === high ? br(high) : `${br(low)}–${br(high)}`;
  return {low, high, minus1, range, minus1Text: br(minus1)};
}
function meatBar(row, known = []) {
  const pred = row.prediction, band = meatBand(result.s);
  const hitKey = result.event === 'wild' ? 'wild' : result.event === 'physical' ? 'physical' : 'kobe';
  const zeroKey = result.event === 'wild' ? 'wild_zero' : 'zero';
  const hit = pred[hitKey], empty = pred[zeroKey];
  const mid = Math.max(0, 1 - hit - empty);
  return stacked([hit, mid, empty],
    [`对面 ≥4 架 ${band.range}`, `1–3 架`, `0 架`],
    ['green','blue','red'], known);
}
function uptierMeta(s) {
  const cap = maxBR();
  const maxStep = Math.max(0, Math.min(3, cap - s));
  const ceilingRank = s + maxStep;
  const key = 'm' + maxStep;
  const label = `${br(ceilingRank)} ${maxStep < 3 ? '撞顶' : ''}大壮丁率`;
  return {maxStep, ceilingRank, key, label};
}
function regime(row) {
  const s = result.s;
  const {maxStep, ceilingRank} = uptierMeta(s);
  const labels = [`${br(s)} 大班长`];
  const colors = ['green'];
  for (let step = 1; step <= maxStep; step++) {
    const capped = step < 3 && s + step === ceilingRank;
    const name = capped ? '大壮丁（撞顶）' : ['', '上一档', '小壮丁（上二档）', '大壮丁（上三档）'][step];
    labels.push(`${br(s + step)} ${name}`);
    colors.push(capped ? 'red' : ['', 'blue', 'amber', 'red'][step]);
  }
  return stacked(labels.map((_, i) => row.prediction['m' + i]), labels, colors);
}
function topMetrics(row) {
  const pred = row.prediction;
  const event = result.event;
  if (isAvoid()) {
    const others = ['whole','enemy','friend'].filter(key => key !== event);
    return metric(eventNames[event], pct(row.model), '<small>越低越好</small>', row.model === 1 ? 'prison' : 'main-number') +
      others.map(key => metric(eventNames[key], pct(pred[key]))).join('');
  }
  const band = meatBand(result.s);
  const countKey = event === 'wild' ? 'wild_mean' : event === 'physical' ? 'deep' : 'enemy';
  const zeroKey = event === 'wild' ? 'wild_zero' : 'zero';
  const food = `对面 ${band.range}${event === 'wild' ? ' 野生' : ''} / 局`;
  if (result.s < maxBR()) {
    const up = uptierMeta(result.s);
    const comfort = metric(eventNames.comfy, pct(pred.comfy), delta(row, 'comfy'), 'main-number');
    const kobe = metric(`科比率 (${band.range})`, pct(pred.kobe), delta(row, 'kobe'));
    if (event === 'comfy') return comfort + kobe +
      metric(up.label, pct(pred[up.key]), delta(row, up.key), 'prison');
    if (event === 'm0') return metric(`${br(result.s)} 大班长率`, pct(row.model), delta(row, 'm0'), 'main-number') +
      comfort + kobe;
    return metric(`${eventNames[event]} (${band.range})`, pct(row.model), delta(row, event), 'main-number') +
      metric(food, pred[countKey].toFixed(2) + '<em>架</em>', delta(row, countKey, true)) + comfort;
  }
  return metric(`${eventNames[event]} (${band.range})`, pct(row.model), delta(row, event), 'main-number') +
    metric(food, pred[countKey].toFixed(2) + '<em>架</em>', delta(row, countKey, true)) +
    metric('0 架肉坐牢率', pct(pred[zeroKey]), delta(row, zeroKey), 'prison');
}
function decoy(row) {
  if (isAvoid() || !state.showDecoy || row.k === 1) return '';
  const {full, one, decoy} = row.compare;
  const exact = result.s === maxBR() || state.mate === 'one';
  const other = exact ? one : decoy;
  const unit = result.unit === 'seats' ? '人次' : '队';
  const title = '带 ' + (exact ? '' : '≤') + br(result.s - 1) + ' ' + term('bait');
  // Below 30 a percentage would only look precise: print the counts instead.
  const sample = entry => !entry.n ? '<span>无样本</span>' : entry.n < CREDIBLE ? `<span>${num(entry.hits)} / ${num(entry.n)} ${unit}</span>` :
    `<span>${pct(entry.rate)} <small>(${num(entry.n)} ${unit})</small></span>`;
  const diff = uiKit()?.rateDiff(other.hits, other.n, full.hits, full.n);
  const range = diff ? `<small>95% 区间 ${signed(diff.lo * 100)} 到 ${signed(diff.hi * 100)} 个百分点</small>` : '';
  const verdict = !other.n || !full.n || !diff ? '<b>缺对照样本</b>' :
    diff.minN < CREDIBLE ? `<b>样本不足（${num(diff.minN)} ${unit}）</b>` :
    !diff.significant ? `<b>差异不显著</b>${range}` :
    `<b class="${diff.d > 0 ? 'good' : 'bad'}">带诱饵${diff.d > 0 ? '高' : '低'} ${Math.abs(diff.d * 100).toFixed(1)} 个百分点</b>${range}`;
  return `<div class="decoy"><span>${icon('compare')}同阵营实测</span>
    <span>全 ${br(result.s)} ${sample(full)}</span><span>${title} ${sample(other)}</span>
    <span class="decoy__verdict">${verdict}</span></div>`;
}
function detailStats(row) {
  const pred = row.prediction;
  const band = meatBand(result.s);
  const wildEvent = result.event === 'wild';
  const feastKey = wildEvent ? 'wild_feast' : 'feast';
  const unit = result.unit === 'seats' ? '人次' : '队';
  const [left, right] = row.halves;
  const half = (label, value) => `<div class="split"><span>${label}</span><div><i style="width:${(value.rate || 0)*100}%"></i></div><strong>${pct(value.rate)}</strong>
    <small>${num(value.hits)} / ${num(value.n)} · 同类基线 ${pct(value.baseline)}</small></div>`;
  const metrics = isAvoid() ? '' : `<div class="detail-metrics">
    ${metric('大肉率 · ≥7 架', pct(pred[feastKey]))}${wildEvent ? metric(band.range + ' 敌机', pred.enemy.toFixed(2)) : metric('野生 ' + band.range, pred.wild_mean.toFixed(2))}
    ${metric('减一档 ' + band.minus1Text + '（不算肉）', pred.minus1.toFixed(2))}${metric('己方 ' + band.range + ' 路人', pred.friend.toFixed(2))}
    ${metric('敌我肉架净差', signed(pred.enemy - pred.friend))}${metric('两侧肉占比差', signed(pred.net * 100) + ' pp')}
    ${wildEvent ? metric('在场科比率', pct(pred.kobe)) : metric('野生科比率', pct(pred.wild))}
    </div>`;
  const route = row.templates.length ? '可进非混战模板 ' + row.templates.map(id => '#' + id).join('、') + ' 或混战' :
    '不符合 8 个非混战模板，历史上倾向混战';
  const share = state.pool === 'set' ? '相同人数与国家集合合并统计' : '区分国家重复次数';
  const off = row.model < row.wilson[0] || row.model > row.wilson[1];
  return `<div class="detail">
      ${metrics}
      <div class="audit">
        <div><h3>实测 ${num(row.hits)} / ${num(row.n)} ${unit} · ${pct(row.actual)}</h3>
        <p>Wilson 95% 区间 <b>${pct(row.wilson[0])} – ${pct(row.wilson[1])}</b></p>
        <p>${num(row.sessions)} 局独立录像 · 有效样本 n_eff ${row.n_eff.toFixed(1)}</p>
        ${off ? '<p>模型值在实测区间外：模型会把单个组合往同类组合的平均值拉。</p>' : ''}
        ${state.sort === 'lower' ? '<p>保守排序分 ' + pct(row.score) + '</p>' : ''}</div>
        <div><h3>跨时段检验 · ${esc(row.reason)}</h3>${half('前半 H1', left)}${half('后半 H2', right)}</div>
      </div>
      <p>${share}。图示为最常见的具体配置（${num(row.recipe.n)} / ${num(row.n)} ${unit}），概率对应整组筛选样本。${route}。</p>
      ${!isAvoid() && row.compare.decoy.n ? `<p>全员同权 ${row.compare.full.hits}/${row.compare.full.n}；含 ≤${br(result.s-1)} 诱饵 ${row.compare.decoy.hits}/${row.compare.decoy.n}；仅低一档 ${row.compare.one.hits}/${row.compare.one.n}。同阵营对比不是因果增益。</p>` : ''}
      <p>${isAvoid() ? '整局包括自己及固定队友，路人队友已剔除小队。经验 0 次不是隔离证明。' :
      `科比率仅统计对面减二档与减三档（${band.range}）≥ 4 架，减一档（${band.minus1Text}）不计入肉。野生口径按敌方小队最高权重排除高权拖带。`} <a href="#data">查看分房原理</a></p>
    </div>`;
}
function keyFor(row) {
  return [mode,state.vehicle,result.rank,result.event,row.k,row.nations.join('-'),row.hour].join('_');
}
// One shared scale for every interval in the list, so bars can be compared down the column.
function axisMax(rows, solo = soloRate()) {
  const top = Math.max(.01, solo || 0, ...rows.map(row => row.wilson[1]));
  return [.02, .05, .1, .2, .3, .4, .5, .6, .8, 1].find(step => top <= step) || 1;
}
function comboDetails(row) {
  const capped = result.s >= maxBR();
  return `<div class="combo__body"><div class="metrics">${topMetrics(row)}</div>
    ${isAvoid() ? '' : `<div class="rooms">${capped ? '' : `<h3>会进什么房间</h3>${regime(row)}`}<h3>对面有几架肉</h3>${meatBar(row, capped ? [0, 2] : [0])}</div>`}
    ${decoy(row)}${detailStats(row)}</div>`;
}
/** What comboRow asks for beyond the figures of a row. ground-queue.js gives its own for 陆战. */
const airView = () => ({ result, key: keyFor, dataKey: row => [state.vehicle, row.k, row.nations.join('-'), row.hour].join('_'), who: recipe, note: recipeNote, stability: stabilityText, details: comboDetails });
function comboRow(row, max, tiered, order, view = airView()) {
  const thin = !credible(row), base = row.k === 1 ? null : row.solo?.[view.result.event] ?? soloRate(view.result);
  const tone = versusSolo(row, view.result);
  const change = base == null ? (row.k === 1 ? '单排本身' : '') : signed((row.model - base) * 100) + ' pp';
  const bar = uiKit() ? uiKit().intervalHtml({ value: row.actual, lo: row.wilson[0], hi: row.wilson[1], base, max, tone: thin ? 'thin' : '', label: '实测' }) : '';
  const place = tiered ? (thin ? '–' : row.tier) : order;
  return `<details class="combo${thin ? ' is-thin' : ''}" data-details="${view.key(row)}" data-key="${view.dataKey(row)}"><summary class="combo__grid">
    <span class="place"><span class="sr-only">${tiered ? (thin ? '样本不足，不排档' : '第 ') : '第 '}</span>${thin && tiered ? '<span aria-hidden="true">–</span>' : place}<span class="sr-only">${tiered ? (thin ? '' : ' 档') : ' 名'}</span></span>
    <span class="combo__who"><span class="tickets">${view.who(row)}</span><small>${view.note(row)}</small></span>
    <span class="combo__model"><span class="sr-only">模型预测 </span><b>${pct(row.model)}</b><small class="${tone}">${change ? '<span class="sr-only">较单排 </span>' + change : ''}</small></span>
    <span class="combo__actual"><b aria-hidden="true">${pct(row.actual)}</b>${bar}</span>
    <span class="combo__sure">${uiKit()?.evidenceHtml(row.sessions) || num(row.sessions) + ' 局'}<small>${view.stability(row)}</small></span>
    ${icon('down')}</summary>${view.details(row)}</details>`;
}
function comboHead(max, tiered, base = soloRate(), alone = state.size === '1') {
  const digits = max < .1 ? (max * 50 % 1 ? 1 : 0) : 0;
  const tick = value => (value * 100).toFixed(digits) + '%';
  return `<div class="combo-head combo__grid"><span>${tiered ? '档' : '序'}</span><span>组合</span>
    <span>模型预测<small>${alone || base == null ? '' : '较单排'}</small></span>
    <span class="combo__axis"><span>实测 95% 区间${base == null || alone ? '' : `<small><i></i>单排 ${pct(base)}</small>`}</span>
      <span class="combo__ticks" aria-hidden="true"><i>0</i><i>${tick(max / 2)}</i><i>${tick(max)}</i></span></span>
    <span>样本与稳定性</span><span></span></div>`;
}

// ── Page head answer and the one-sentence conclusion ─────────────────────────
const verbs = { kobe: '吃肉', wild: '吃到野生肉', physical: '吃肉', comfy: '不坐牢', m0: '当大班长' };
const targetName = () => state.target === 'any15' ? `${br(maxBR())} 顶格机` : craftOf(state.target) ? shortName(state.target) : '天敌';
function pageTitle(m = mode) {
  if (m === 'combat' && onGroundBoard()) return '陆战强度榜';
  if (m === 'combat' || m === 'data') return titles[m];
  if (m === 'kobe' && state.view === 'board') return (state.battle === 'ground' ? '陆战' : '空战') + '科比排行榜';
  if (m === 'kobe' && state.battle !== 'air') return kdView?.battle === state.battle ? kdView.title : state.battle === 'ground' ? '陆战会进什么房' : '空战好不好吃肉';
  if (m === 'avoid' && state.battle === 'ground') return kdView?.battle === 'gavoid' ? kdView.title : '陆战怎么躲开天敌';
  const own = m === 'kobe' && state.any ? 'BR ' + br(state.rank) : craftOf(state.vehicle) ? shortName(state.vehicle) : '这架飞机';
  return m === 'avoid' ? `${own} 怎么躲开 ${targetName()}` : `${own} 怎么组队最容易${verbs[state.objective] || '吃肉'}`;
}
// Rankings: the first place (picture) and how much was counted (number). undefined: the board is still on its way.
let boardLead, boardSum = null;
/** The large number of a ranking is what its first place reached, the vehicle in the picture; how much was counted goes below it. No clear first place: the count. */
function boardNumber(html, sum) {
  const title = /ui-insight__title"[^>]*>([\s\S]*?)<\/h2>/.exec(html || '')?.[1] || '', won = /<em[^>]*>([\d.,]+%?)<\/em>/.exec(title)?.[1], what = /K\/D|KR|胜率|击毁率|命中率/.exec(title)?.[0];
  if (!sum || !won || !what || / 的 K\/D$/.test(sum[0])) return sum;
  const who = /里\s*([^，]{2,16}?)\s*（/.exec(title.replace(/<[^>]*>/g, ''))?.[1]; // the name, when the sentence starts with it
  return [who ? who + ' 的 ' + what : what + ' 第一', won, sum[1] + (sum[0] === '玩家' ? ' 名玩家 · ' : ' 局 · ') + sum[2]];
}
// The one large picture of the page, on the edge of the head's wedge: what the visitor drives, or who leads the ranking.
function renderHeadArt() {
  const box = byId('headArt'), kit = uiKit(), ground = side() === 'ground';
  if (!box || !kit?.planeAt || mode === 'combat' && boardLead === undefined) return;
  const some = at => (ground ? kit.tankAt(at, state.land) : kit.planeAt(at));
  const { kind, id } = mode === 'combat' && boardLead || { kind: 'unit', id: mode === 'combat' ? some() : mode === 'data' ? kit.planeAt() : boardOn() ? kdView?.unit || some(Number(kdView?.br || state.at)) : isAny() ? some(Number(br(state.rank))) : state.vehicle };
  kit.headPicture(box, kind, id);
}
// Best = first row by the chosen order that has at least 30 matches.
const bestRow = () => (result?.block || result?.rows || []).find(credible) || null;
function renderHeadAnswer() {
  if (staging) return;
  const box = byId('headAnswer');
  if (!box) return;
  if (mode === 'combat' || mode === 'data') {
    const [label, text, note] = mode === 'data' ? ['出场', config ? num(Math.round(config.meta.seats / 10000)) + ' 万' : '—', '人次'] : boardSum || ['当前筛选', '—', '正在载入'];
    box.querySelector('.head-answer__label').textContent = label;
    box.querySelector('.head-answer__note').textContent = note;
    return setNumber(box.querySelector('data'), text);
  }
  if (boardOn()) return kdHeadAnswer(box);
  const ready = result && result.mode === (isAvoid() ? 'avoid' : 'kobe');
  const best = ready ? bestRow() : null, row = best || (ready ? result.block?.[0] : null);
  const safe = ready && isAvoid() && result.rule?.isolated;
  const label = isAvoid() ? (safe ? '规则保证' : '最低' + eventNames[state.scope]) : (state.size === '1' ? '单排' : '最优组合') + eventNames[ready ? result.event : state.objective];
  const solo = ready && row && row.k > 1 ? soloRate() : null;
  const note = !ready ? '正在载入样本' : !row ? '没有符合条件的样本' : safe ? '不会排进同一间房' :
    [best ? '模型预测' : '模型预测，样本不足', solo == null ? '' : '单排 ' + pct(solo), num(row.sessions) + ' 局'].filter(Boolean).join(' · ');
  const data = box.querySelector('data'), text = row ? safe ? '0%' : pct(row.model) : '—';
  box.querySelector('.head-answer__label').textContent = label;
  box.querySelector('.head-answer__note').textContent = note;
  data.value = row ? row.model : '';
  setNumber(data, text);
}
function insightKobe() {
  const kit = uiKit(), rows = result.block, best = bestRow();
  const verb = verbs[result.event];
  const at = result.rank >= maxBR() ? `${br(result.rank)} 顶格` : `${br(result.rank)}`;
  if (!best) return kit.insightHtml({ title: '符合条件的组合都不到 30 局，还排不出高低',
    body: '下面的数字只能当参考。放宽国家、人数或时段，样本会多一些。', tone: 'warn' });
  const tied = rows.filter(row => row.tier === best.tier && credible(row));
  const more = tied.length === rows.filter(credible).length && result.total > rows.length;
  const most = tied.reduce((a, b) => b.sessions > a.sessions ? b : a, best);
  const solo = soloRate(), tone = versusSolo(best);
  const low = ['kobe', 'wild'].includes(result.event) && best.model < .05;
  const tie = state.sort === 'count' ? '' : tied.length > 1 ? `${more ? '至少' : ''}前 ${tied.length} 个组合差距都在误差内，按队友好找的来` : '';
  // The leader also has by far the most matches: name it instead of calling it a draw.
  const clear = tied.length > 1 && best.k > 1 && tied.every(row => row === best || row.sessions * 4 < best.sessions);
  const title = state.size === '1' ? `${at}单排，约 <em>${pct(best.model)}</em> 的对局能${verb}` :
    low ? `${at}，最好的组合也只有约 <em>${pct(best.model)}</em> 的对局能${verb}` :
    best.k === 1 ? `单排就排在最前，约 <em>${pct(best.model)}</em> 的对局能${verb}` :
    (!clear && tie) || `首选${sizeNames[best.k]} ${comboName(best)}，约 <em>${pct(best.model)}</em> 的对局能${verb}`;
  const parts = [];
  if (low && tie) parts.push(tie + '。');
  if (clear && !low) parts.push(`另有 ${tied.length - 1} 个组合和它的差距在误差内，但样本少得多。`);
  else if (tied.length > 1 && most.k > 1 && state.size !== '1') parts.push(`${sizeNames[most.k]} ${comboName(most)} 样本最多（${num(most.sessions)} 局，${pct(most.model)}）。`);
  if (best.k > 1 && result.soloRow && tone !== 'good') parts.push(tone === 'bad' ? '实测反而低于单排。' : '和单排的差距还在误差内。');
  if (tied.length === 1 && rows.some(row => row.tier > best.tier)) parts.push('下一档的领头组合实测明显更低。');
  if (state.size === '1') parts.push('想看组队能提高多少，把人数改成“不限”。');
  const facts = [];
  if (best.k > 1 && solo != null) facts.push(['较单排', `<span data-swap="gain" class="${tone}"${tone ? ' title="实测差异的 95% 区间不包含 0"' : ''}>${signed((best.model - solo) * 100)}</span>`, '个百分点']);
  facts.push(['首选样本', `<span data-swap="size">${num(best.sessions)}</span>`, '局']);
  facts.push([state.hour === 'all' ? '最佳时段' : '所选时段', `<span id="bestHour">${state.hour === 'all' ? '…' : best.hour == null ? hourName(state.hour) : hourName(best.hour)}</span>`]);
  const html = kit.insightHtml({ title, body: parts.join(''), facts });
  return html.replace('</p></div>', `</p><p class="insight-next" id="insightNext">${low && !isAny() ? '正在比较别的机型…' : ''}</p></div>`);
}
// BR ruler: which tiers can share a room with this squad, and where the target sits.
function brRuler(squad, rule) {
  const cap = maxBR(), reachLow = Math.max(0, squad - 3), reachHigh = Math.min(squad + 3, cap);
  const low = Math.min(reachLow, rule.b_min) - (rule.b_min < reachLow ? 0 : 1), high = Math.min(cap, Math.max(reachHigh, rule.b_max) + 1);
  const steps = high - low + 1, col = (from, to) => `grid-column:${from - low + 1} / ${to - low + 2}`;
  const every = steps > 14 ? 3 : steps > 9 ? 2 : 1;
  const ticks = Array.from({ length: steps }, (_, i) => low + i);
  return `<div class="br-ruler${rule.isolated ? ' is-safe' : ''}" role="img" style="--steps:${steps}" aria-label="小队最高 ${br(squad)}，同房可能出现 ${br(reachLow)} 到 ${br(reachHigh)}；${esc(targetName())} 在 ${br(rule.b_min)}${rule.b_max === rule.b_min ? '' : ' 到 ' + br(rule.b_max)}">
    <span class="br-ruler__bar is-room" style="${col(reachLow, reachHigh)}"><b>同房范围</b></span>
    <span class="br-ruler__you" style="${col(squad, squad)}">你</span>
    <span class="br-ruler__bar is-target" style="${col(rule.b_min, rule.b_max)}"><b>${esc(targetName())}</b></span>
    ${ticks.map((rank, i) => `<i style="grid-column:${i + 1}">${i % every && rank !== squad && rank !== rule.b_min ? '' : br(rank)}</i>`).join('')}</div>`;
}
function exclusion() {
  const rule = result.rule, squad = result.s, ceiling = Math.min(squad + 3, maxBR());
  const name = esc(targetName()), best = bestRow(), safe = rule.isolated;
  const span = rule.b_min === rule.b_max ? br(rule.b_min) : `最低 ${br(rule.b_min)}`;
  const p = best?.model;
  const title = safe ? `躲得掉：按分房规则，不会和 ${name} 排进同一间房` :
    rule.own_target && state.scope === 'whole' ? `躲不掉：你们队里就有 ${name} 这一档` :
    p == null ? `规则挡不住 ${name}，样本也不够估算` :
    p >= .5 ? `躲不掉，最好的组合也有约 <em>${pct(p)}</em> 的对局会碰到` :
    p >= .1 ? `能少遇，躲不干净：最低约 <em>${pct(p)}</em> 的对局会碰到` :
    `很少碰到，但规则不保证：最低约 <em>${pct(p)}</em>`;
  const why = safe ? `房间最高只比你们队的最高权重高 1.0，也就是 ${br(ceiling)}；${name} ${span}，进不来。` :
    rule.own_target ? '己方小队已包含目标，整局必遇，这里只能减少在别处再遇到。' :
    squad > rule.b_max + 3 ? `${name} 比你们低 1.0 以上，正常排不到一起，但它可能被高权重队友带进来。` :
    `${rule.b_max < squad ? '同一间房里会有低 1.0 以内的飞机' : `房间最高能到 ${br(ceiling)}`}，${name}（${span}）就在范围里。样本里 0 次也不等于遇不到。`;
  // Only tiers and aircraft that exist in this pool are suggested.
  const own = rule.safe_tiers.filter(tier => !safe && (tier !== state.rank || state.s !== 'self'));
  const options = own.map(tier => `<button type="button" class="outline" data-action="safe" data-rank="${tier}">${tier === state.rank ? `队友不高于 ${br(tier)}` : `改挂 ${br(tier)}`}</button>`);
  if (!safe && !own.length) {
    const nation = craftOf(state.vehicle).nation;
    const fit = Object.values(vehicles).map(entry => ({ entry, tier: Math.max(...entry.tiers.filter(t => t <= rule.safe_max), -1) }))
      .filter(({ entry, tier }) => tier >= rule.safe_max - 3 && tier >= 0 && entry.id !== state.target).sort((a, b) => b.entry.usage - a.entry.usage);
    const picks = [...new Set([fit.find(({ entry }) => entry.nation === nation), fit[0]])].filter(Boolean);
    options.push(...picks.map(({ entry, tier }) => `<button type="button" class="outline" data-pick="vehicle" data-id="${esc(entry.id)}" data-rank="${tier}">${art('unit', entry.id)}换 ${esc(shortName(entry.id))} ${br(tier)}</button>`));
  }
  const advice = safe ? `前提是全队最高不超过 ${br(rule.safe_max)}。` : options.length ? `要保证遇不到，全队都降到 ${br(rule.safe_max)} 或更低：` : '';
  const html = uiKit().insightHtml({ title, body: why, tone: '' });
  return html.replace('</p></div></section>', `</p><p class="insight-next">${advice}${options.join('')}</p></div>
    <div class="insight-side">${brRuler(squad, rule)}
    <details class="how ui-fold" data-details="how"><summary>怎么算的${icon('down')}</summary><p>BR 每 0.3 或 0.4 算一档，房间最高权重不超过小队最高权重加 3 档。只有加 3 档后仍低于目标最低档，才能保证隔离：</p>
      <code>${squad} + 3 = ${squad + 3} ${safe ? '&lt;' : '≥'} ${rule.b_min}</code><p>${squad} 是 ${br(squad)} 的内部档位号，${rule.b_min} 是 ${br(rule.b_min)}。</p></details></div></section>`);
}
function renderInsight() {
  const box = byId('insight');
  if (!box || !uiKit()) return;
  if (!result.rows.length) {
    box.innerHTML = isAvoid() && result.rule ? exclusion() : uiKit().insightHtml({ title: esc(result.empty || '没有符合条件的样本'), body: '没有直接观测时不推断概率。放宽国家、人数或时段再试。', tone: 'warn' });
    return;
  }
  // The strip is rebuilt; the numbers that changed still hand over from old to new.
  const old = Object.fromEntries([...box.querySelectorAll('[data-swap]')].map(el => [el.dataset.swap, el.textContent]));
  box.innerHTML = isAvoid() ? exclusion() : insightKobe();
  for (const el of box.querySelectorAll('[data-swap]')) {
    const was = old[el.dataset.swap], now = el.textContent;
    if (!was || was === now) continue;
    el.textContent = was;
    setNumber(el, now);
  }
}
// Follow-up answers that need extra queries: another aircraft worth switching to, and the best hour.
// They wait until the new view has settled and then only use idle time: they must never cost a frame.
const pause = (settle = 0) => new Promise(resolve => setTimeout(() => (window.requestIdleCallback ? requestIdleCallback(() => resolve(), { timeout: 1200 }) : resolve()), settle));
async function followUps(ticket) {
  const current = result, best = bestRow();
  if (isAvoid() || !best) return;
  await pause(450);
  const stale = () => ticket !== requestId || result !== current;
  if (stale()) return;
  if (state.hour === 'all' && byId('bestHour')) {
    const nations = best.recipe.seats.map(seat => seat.nation);
    if (!isAny()) nations.splice(nations.indexOf(craftOf(state.vehicle).nation), 1);
    const key = best.nations.join();
    const data = await queryRecommendApi('recommend', { hour: 'auto', size: best.k, nations: nations.slice(0, 3).join(','), min_sessions: CREDIBLE, limit: BLOCK_ROWS, offset: 0, sort: 'model' }).catch(() => null);
    if (stale()) return;
    // 24 hours are compared at once, so each hour needs a 99.8 % interval (0.05 / 24) clear of the all-day one.
    const hit = (data?.rows || []).filter(row => row.k === best.k && row.nations.join() === key && credible(row) &&
      uiKit().wilson(row.actual * row.n_eff, row.n_eff, 3.08).lo > best.wilson[1]).sort((a, b) => b.wilson[0] - a.wilson[0])[0];
    byId('bestHour').textContent = hit ? hourName(hit.hour) : '看不出差别';
    byId('bestHour').classList.toggle('is-words', !hit);
    byId('bestHour').title = hit ? `${tzLabel()} ${hourName(hit.hour)} 实测 ${pct(hit.actual)}，${num(hit.sessions)} 局` : '24 个小时逐一比较，没有哪个小时明显高于全天';
  }
  const next = byId('insightNext');
  if (!next || !next.textContent) return;
  const nation = craftOf(state.vehicle).nation, found = [];
  const ids = [...new Set([...primary, ...config.quick.filter(id => vehicles[id].nation === nation)])].filter(id => vehicles[id] && id !== state.vehicle);
  for (const id of ids) {
    for (const rank of vehicles[id].tiers) {
      const data = await queryRecommendApi('recommend', { vehicle: id, rank, nations: '', mate: 'any', min_sessions: CREDIBLE, limit: 1, offset: 0, sort: 'model' }).catch(() => null);
      if (stale()) return;
      const row = data?.rows?.[0];
      if (row && data.event === current.event && effDiff(row, best)?.lo > 0 && row.model > best.model * 2) found.push({ id, rank, row });
    }
    await pause();
    if (stale()) return;
  }
  found.sort((a, b) => b.row.model - a.row.model);
  const picks = [...new Set([found[0], found.find(entry => vehicles[entry.id].nation === nation)])].filter(Boolean);
  next.innerHTML = picks.length ? '想吃肉就换低一点的：' + picks.map(({ id, rank, row }) =>
    `<button type="button" class="outline" data-pick="vehicle" data-id="${esc(id)}" data-rank="${rank}">${art('unit', id)}${esc(shortName(id))} ${br(rank)} · ${pct(row.model)}</button>`).join('') : '常用机型里没有明显更好的选择。';
}

// ── 现在适合排吗 (queue.js) ── a small table of its own, read after the list is on screen. Without it the strip stays away.
let pendingDoc = ''; // section of 机制与样本 to open at, set by a link from another view
const hourOf = stamp => dateIn(stamp).slice(-5);
const queueContext = () => ({ br, esc, icon, ui: uiKit(), hourOf });
function queueShell(waiting = false) {
  const host = byId('queue');
  if (!host || !hasWindow || !window.KobeQueue) return null;
  const pools = config?.meta.br_pools || [];
  // A past pool has no "now", and the local server keeps its data in Python.
  // At the highest BR there is nothing to say either: no room is above it, and the answer above says so.
  const live = mode === 'kobe' && !kdOn() && !topOn() && state.rank < maxBR() && isStaticRuntime() && (!pools.length || pools[0].id === config.meta.br_pool);
  host.hidden = !live;
  if (live && waiting && !host.children.length) host.innerHTML = '<div class="queue is-waiting" aria-hidden="true"></div>';
  return live ? host : null;
}
async function drawQueue() {
  const host = queueShell(true), current = result;
  if (!host || !uiKit() || current?.mode === 'avoid' || !current) return;
  const table = window.KobeQueue.build(await window.KobeStaticAPI.queue());
  if (result !== current || !queueShell()) return;
  const at = host.contains(document.activeElement) ? document.activeElement : null;
  const focused = !at ? '' : at.dataset.pop ? `[data-pop="${at.dataset.pop}"]` : at.closest('.queue__table') ? '.queue__table summary' : at.matches('a') ? 'a' : 'summary';
  window.KobeQueue.mount(host, table, current.s, Date.now() / 1000, queueContext());
  if (focused) host.querySelector(focused)?.focus({ preventScroll: true });
}

// ── Phones: result summary docked above the tab bar while the result itself is off screen ──
let resultBarArmed = false, resultWatch = null;
function updateResultBar(visible) {
  const bar = byId('resultBar');
  if (!bar) return;
  if (visible) resultBarArmed = false;
  const best = result && bestRow();
  bar.hidden = !(resultBarArmed && result && (mode === 'kobe' || mode === 'avoid'));
  if (bar.hidden) return;
  if (boardOn()) {
    bar.innerHTML = `<span><small>${esc(kdView?.bar || '')} · ${esc(kdView?.label || '')}</small><strong>${kdView?.text || '—'}</strong></span><span class="result-bar__go">看结果${icon('down')}</span>`;
    return;
  }
  const own = isAny() ? 'BR ' + br(state.rank) : shortName(state.vehicle);
  bar.innerHTML = `<span><small>${esc(own)} · ${isAvoid() ? '最低遭遇率' : eventNames[result.event]}</small><strong>${isAvoid() && result.rule?.isolated ? '按规则遇不到' : best ? `${esc(comboName(best))} ${pct(best.model)}` : '样本不足'}</strong></span><span class="result-bar__go">看结果${icon('down')}</span>`;
}
function armResultBar() {
  const target = byId('insight');
  if (!hasWindow || !target || !window.IntersectionObserver || !window.matchMedia('(max-width: 1023px)').matches) return;
  if (!resultWatch) {
    resultWatch = new IntersectionObserver(entries => updateResultBar(entries.some(entry => entry.isIntersecting)), { rootMargin: '-56px 0px -150px 0px' });
    resultWatch.observe(target);
    resultWatch.observe(byId('results'));
  }
  const seen = ['insight', 'results'].some(id => { const r = byId(id).getBoundingClientRect(); return r.bottom > 56 && r.top < window.innerHeight - 150; });
  resultBarArmed = !seen;
  updateResultBar(seen);
}

function sortFields() {
  return `<div class="sorting">${select('sort', [['model', isAvoid() ? '按最低遭遇率' : '按模型预测'],['lower',isAvoid() ? '按保守上界' : '按保守下界'],
        ...(!isAvoid() ? [['count','按每局肉架']] : [])], '排序方式')}</div>`;
}
const glossary = () => `<p class="glossary"><span>名词</span>${(isAvoid() ? ['bait','m0'] : ['kobe','wild','jail','m0','m2','m3','bait']).map(key => term(key)).join('')}</p>`;
function updateResults() {
  const rows = result.rows;
  const name = isAny() ? '全部载具' : vehicles[state.vehicle].name;
  const zShort = tzLabel(state.tz);
  const sub = state.hour === 'all' ? '全时段' : state.hour === 'auto' ? '最佳时段 · ' + zShort : zShort + ' ' + hourName(state.hour);
  const header = `<div class="ranking-title"><div><h2>${isAvoid() ? '遭遇率从低到高' : '推荐组队'} <span>${esc(name)} · ${br(result.rank)}</span></h2>
    <p>${sub} · ${num(result.total)} 个组合${isAvoid() ? ' · 越低越好' : ''}${result.relaxed ? ' · 不足 15 局，已显示全部' : ''}</p></div>${sortFields()}</div>`;
  const page = `<div class="pages"><span>${result.offset + 1}–${result.offset + rows.length} / ${num(result.total)}</span>
      <button type="button" class="outline" data-page="-1" ${!result.offset ? 'disabled' : ''}>上一页</button>
      <button type="button" class="outline" data-page="1" ${result.offset + rows.length >= result.total ? 'disabled' : ''}>下一页</button></div>`;
  const tiered = state.sort !== 'count' && rows.every(row => row.tier);
  const max = axisMax(rows);
  let tier = rows[0]?.tier;
  const list = rows.map((row, index) => {
    const split = tiered && row.tier !== tier ? `<h3 class="tier-split">第 ${row.tier} 档<span>实测明显${isAvoid() ? '高' : '低'}于上一档的领头组合</span></h3>` : '';
    tier = row.tier;
    return split + comboRow(row, max, tiered, result.offset + index + 1);
  }).join('');
  $('#results').innerHTML = header + (rows.length ? `<div class="panel combos">${comboHead(max, tiered)}${list}</div>
    ${result.total > PAGE_ROWS ? page : ''}` :
    `<div class="panel empty"><h3>${esc(result.empty || '暂无样本')}</h3><p>没有直接观测时不推断概率。</p>
      <button type="button" class="outline" data-action="loosen">放宽筛选，保留机型</button></div>`);
  $('#extra').innerHTML = `${state.rank < 33 ? '<p class="method">这个档位低于本库常规覆盖的 12.0，数字只反映已入库的高权重房间，不代表完整的分房概率。</p>' : ''}
    <p class="method">同一档里的组合，实测区间都和本档领头的重叠，先后顺序不能当真。少于 ${CREDIBLE} 局的组合不排档。区间画的是实测值，模型预测没有区间。
    按真实小队入队统计，不把同队路人当作组队。${state.pool === 'set' ? '相同人数和国家集合合并，展示最常见搭配。' : ''}预测反映已观测分房，不等于胜率。${state.sort === 'lower' ? (isAvoid() ? '排序取模型与 Wilson 上界的较大值。' : '排序取模型与 Wilson 下界的较小值。') : ''}</p>${rows.length ? glossary() : ''}`;
  renderInsight();
  renderHeadAnswer();
  renderFilterState();
}

// ── 科比排行榜 ──
let topBoard = null, topJob = null;
const loadTop = () => topJob ||= import('./board.js?v=ia-9').then(x => (topBoard = x.openBoard(topContext())), () => { topJob = null; throw Error('页面没能载入完整，检查网络后再试一次。'); });
/** 空战 below 12.0 for the ranking: the squads of sync/air_squads.py and the aircraft of kd/. null while they are not published. */
let lowJob = null;
const lowAir = fresh => (!fresh && lowJob) || (lowJob = (async () => {
  const net = window.KobeSiteChrome.net, got = await window.KobeSiteChrome.readPagesMeta(fresh ? { forceFresh: true } : {});
  if (!got?.meta?.gair) return null;
  const [index, engine] = await Promise.all([net.fetchJson('./avoid/air.json?t=' + Math.floor(Date.now() / 60000), { init: { cache: 'no-store' } }), import('./ground-queue.js?v=ia-10')]);
  if (index?.v !== 1 || index.kind !== 'air') return null;
  const files = new Map(), once = (key, load) => { if (!files.has(key)) { const job = load(); files.set(key, job); job.catch(() => files.delete(key)); } return files.get(key); };
  return { index, engine, file: name => once(name, () => net.fetchJson('./avoid/' + name)), crafts: () => once('', async () => {
    const kdData = await import('./kd-data.js?v=ia-2'), [crafts, table, names] = await Promise.all([kdData.crafts('all'), kdData.table('air', 'all'), kdData.craftNames()]);
    return [crafts.rows, table.rows, names];
  }) };
})().then(low => { if (!low) lowJob = null; return low; }, problem => { lowJob = null; throw problem; }));
/** The aircraft below 12.0, one line per aircraft and BR, for the card of 空战 and the page below 12.0. */
let lowList = null, lowListOf = null, lowListJob = null;
async function lowPlanes() {
  const low = await lowAir();
  if (!low) return null;
  if (lowListOf !== low) {
    lowListOf = low;
    lowListJob = low.crafts().then(([crafts,, names]) => (lowList = crafts.filter(r => r.br && r.br < 12 && Object.hasOwn(codes, r.nation)).map(r => {
      const id = r.id, name = vehicles[id]?.name || names[id] || cbCraft(id), rank = Array.from({ length: LOW }, (_, i) => i).find(i => +br(i) === r.br);
      return { u: id, id, name, short: name.split(' ')[0], land: r.nation, rank, br: r.br, n: r.n, tokens: tokens({ id, name, nation: r.nation, tiers: [rank] }) };
    })), problem => { lowListOf = null; throw problem; });
  }
  return lowListJob;
}
/** The card of 空战 drawn before they were here: its panel and recent ones get them now. */
function readLowCard() {
  lowPlanes().then(list => {
    const box = list && shownBattle === 'air' && $('#controls [data-pk="vehicle"]')?.closest('.air-pick');
    if (box && !box.contains(document.activeElement)) box.outerHTML = aircraft('vehicle');
    if (list) window.KobePicker.refresh();
  }).catch(problem => console.warn('[kobe] 12.0 以下的飞机没有载入：' + problem.message));
}
const topContext = () => ({
  esc, icon, art, flag, segments, select, ui: uiKit(), nation: nationInfo, craft: id => vehicles[id], short: id => (vehicles[id] ? shortName(id) : id),
  usual: (land, r) => Object.values(vehicles || {}).filter(e => e.nation === land && e.counts?.[r]).sort((a, b) => b.counts[r] - a.counts[r])[0]?.id, // the aircraft of a country flown most at this BR
  leaders: () => window.KobeStaticAPI?.leaders?.(config.meta.br_pool),
  low: lowAir,
  airMeta: () => ({ games: config.meta.clean, stamp: formatStamp(config.meta.end, true), asof: config.meta.end }),
  ground: loadGq, hash: () => location.hash,
});
/** A row of the ranking: 我的载具 with the conditions the row was counted with. */
async function pickTop(row) {
  state.view = '';
  if (row.side === 'ground') {
    const [land, ...mates] = row.nations; // the vehicle: the one of the first country that is met most (ground-queue.js)
    Object.assign(state, { battle: 'ground', at: row.br, unit: '', land, size: String(row.k), nations: mates, goal: row.goal === 'free' ? 'free' : '', hour: 'all', sort: 'model', min_sessions: 'smart' });
  } else if (row.rank < LOW) { // below 12.0: that squad, with an aircraft of its first country (or the one of the row)
    const [land = '', ...mates] = row.nations;
    Object.assign(state, { battle: 'low', at: row.br, unit: row.id || '', land, size: row.id ? 'all' : String(row.k), nations: mates, goal: row.goal === 'm0' ? 'top' : '', hour: 'all', sort: 'model', min_sessions: 'smart' });
  } else {
    state.battle = 'air';
    if (row.id) pick('vehicle', row.id, row.rank);
    else Object.assign(state, { any: true, rank: row.rank, s: 'self' });
    Object.assign(state, { size: String(row.k), objective: row.goal, nations: [], pool: 'set', mate: 'any', hour: 'all', sort: 'model' });
  }
  await changed('view');
  byId('insight').scrollIntoView({ block: 'center' });
  byId('insight').focus({ preventScroll: true });
  byId('insight').scrollIntoView({ block: 'center' });
  byId('insight').focus({ preventScroll: true });
}

/** A row of 科比队列 (kd-all.js): its BR and country become the conditions above. */
async function pickQueue(value) {
  [state.at, state.land, state.unit = ''] = value.split('|'); // without an aircraft: the country's own vehicle of that BR
  await changed();
  byId('insight').scrollIntoView({ block: 'center', behavior: uiKit()?.canMove() ? 'smooth' : 'auto' });
  byId('insight').focus({ preventScroll: true });
}
function modHelp(entry) {
  const mods = entry.mods.map(mod => `<li><b>+${mod.delta} · ${esc(mod.name)}</b> <code>${esc(mod.id)}</code>
    ${mod.remain ? '低档仍可保留 ' + esc(mod.remain) : ''}</li>`).join('');
  return `<p>基础权重 ${br(entry.base)}。启用多个加权改装时只取最大增量，不叠加。已购买改装后，在游戏的可选权重中锁定相应档位。</p>
    <code>mrank = ${entry.base} + max(0, addMrank)</code><ul>${mods}</ul>
    <p class="hint">2.63 游戏资料 · 只计空战历史当前出战位，不计机库其他槽位。</p>`;
}
function showModal(title, content) {
  $('#modal-title').textContent = title;
  $('#modal-body').innerHTML = content;
  if (!$('#modal').open) $('#modal').showModal();
}

function buildApiQuery(overrides = {}) {
  const merged = {
    vehicle: isAny() ? 'any' : state.vehicle,
    rank: state.rank,
    size: state.size,
    pool: state.pool,
    mate: state.mate,
    nations: state.nations.join(','),
    tz: state.tz,
    hour: state.hour,
    sort: state.sort,
    min_sessions: state.min_sessions === 'smart' ? 15 : state.min_sessions,
    offset: state.offset,
    limit: 12,
  };
  if (isAvoid()) {
    Object.assign(merged, {
      target: state.target,
      target_rank: state.target_rank,
      scope: state.scope,
      s: state.s === 'self' ? state.rank : state.s,
    });
  } else {
    merged.objective = state.objective;
  }
  Object.assign(merged, overrides);

  let remapHourFromUtc = false;
  if (!isStaticRuntime()) {
    const iana = tzIana(merged.tz);
    if (SERVER_ZONES.has(iana)) {
      merged.tz = iana;
    } else {
      if (Number.isInteger(merged.hour)) {
        merged.hour = shiftHourBetweenZones(merged.hour, merged.tz, 'UTC');
      }
      remapHourFromUtc = merged.hour !== 'all';
      merged.tz = 'UTC';
    }
  }
  return { searchParams: new URLSearchParams(merged), remapHourFromUtc };
}

function paramsFor(overrides = {}) {
  return buildApiQuery(overrides).searchParams;
}

async function queryRecommendApi(apiMode, overrides = {}) {
  const { searchParams, remapHourFromUtc } = buildApiQuery(overrides);
  const data = await api(apiMode + '?' + searchParams);
  if (remapHourFromUtc && Array.isArray(data?.rows)) {
    for (const row of data.rows) {
      if (Number.isInteger(row.hour)) {
        row.hour = shiftHourBetweenZones(row.hour, 'UTC', state.tz);
      }
    }
  }
  return data;
}

async function compareTiers() {
  const vehicle = vehicles[state.vehicle];
  const focused = result?.rows?.[0];
  const seeds = focused ? focused.recipe.seats.map(seat => seat.nation) : [];
  if (seeds.includes(vehicle.nation)) seeds.splice(seeds.indexOf(vehicle.nation),1);
  const pair = focused ? {size:focused.k, nations:seeds.join(','), hour:focused.hour ?? 'all'} : {};
  showModal('挂载档位对比 · ' + vehicle.name, '正在对比…');
  const compareObj = state.objective === 'wild' ? 'wild' : 'kobe';
  const countField = compareObj === 'wild' ? 'wild_mean' : 'enemy';
  const zeroField = compareObj === 'wild' ? 'wild_zero' : 'zero';
  const page = await Promise.all(vehicle.tiers.map(rank => queryRecommendApi('recommend', {
    ...pair, rank, limit:1, offset:0, min_sessions:1, objective:compareObj
  })));
  if (!$('#modal').open || page.some(r=>r.generation !== config.meta.generation)) return;
  const content = page.map(data => {
    const row = data.rows[0];
    const band = meatBand(data.rank);
    const up = data.rank < maxBR() ? uptierMeta(data.rank) : null;
    const worstCell = !row ? '' : up
      ? `${up.label} ${pct(row.prediction[up.key])}`
      : `0 架肉坐牢 ${pct(row.prediction[zeroField])}`;
    return `<tr><td><button type="button" class="outline" data-use="${data.rank}">${br(data.rank)}</button></td>${row ?
      `<td>${data.rank < maxBR() ? pct(row.prediction.m0) : '—'}</td><td>${up ? pct(row.prediction.comfy) : '—'}</td><td>${worstCell}</td><td>${pct(row.prediction[compareObj])} <small>(${band.range})</small></td>
      <td>${row.prediction[countField].toFixed(2)}</td><td>${num(row.sessions)}</td>` : '<td colspan="6">相同阵容暂无直接样本</td>'}</tr>`;
  }).join('');
  showModal('挂载档位对比 · ' + vehicle.name, `<p>${focused ? '固定当前首选的人数与国家搭配：' + focused.recipe.seats.map(seat=>config.nations[seat.nation].short).join(' + ') : '按当前筛选分别展示各档最佳组合'}。点击权重直接切换。</p>
    <div class="table-wrap"><table><thead><tr><th>档位</th><th>大班长率</th><th>不坐牢舒适率</th><th>大壮丁率 / 坐牢率</th><th>${eventNames[compareObj]}（减二/三档）</th><th>每局肉架</th><th>局数</th></tr></thead><tbody>${content}</tbody></table></div>
    <p class="hint">各档科比率统一按该档位减二档与减三档敌机 ≥ 4 架计算，减一档不计入肉；舒适房计大班长和未撞顶的上一档。上三档、上一档或上二档撞顶均算大壮丁。</p>
    ${config.meta.epoch_id === 1 && !vehicle.drift && dynamic[vehicle.id] ? modHelp(dynamic[vehicle.id]) : ''}`);
}
function population(type = 'seats') {
  const rows = config.dashboard.population;
  const highest = Math.max(...rows.map(row => row[type]));
  return rows.map(row => `<button type="button" class="pop" data-pop="${row.rank}" title="按 ${br(row.rank)} 查全阵营">
    <b>${br(row.rank)}</b><span><i style="width:${row[type]*100/highest}%"></i></span><strong>${num(row[type])}</strong></button>`).join('');
}
// Room ladder: for one squad BR, what each possible room top means for who sits opposite.
let ladderRank = 0;
function ladderHtml(s) {
  const cap = maxBR(), low = Math.max(0, s - 3), high = Math.min(cap, s + 3), steps = high - low + 1;
  const { maxStep } = uptierMeta(s);
  const names = ['大班长', '上一档', '小壮丁', '大壮丁'];
  const keys = ['m0', '', 'm2', 'm3'];
  const rows = Array.from({ length: maxStep + 1 }, (_, step) => {
    const top = s + step, capped = step && step < 3 && top === cap;
    const label = capped ? term('m3', '大壮丁（撞顶）') : keys[step] ? term(keys[step], names[step]) : names[step];
    const from = Math.max(low, top - 3), meat = s - 2 - from + 1;
    const cells = Array.from({ length: steps }, (_, i) => {
      const rank = low + i, inside = rank >= from && rank <= top;
      const kind = !inside ? '' : rank === s ? 'is-you' : rank <= s - 2 ? 'is-meat' : rank < s ? 'is-near' : 'is-above';
      return `<i class="${kind}">${!inside ? '' : rank === s ? '你' : br(rank)}</i>`;
    }).join('');
    return `<div class="ladder__row"><div class="ladder__name"><b>${label}</b><small>房间最高 ${br(top)}</small></div>
      <div class="ladder__cells" style="--steps:${steps}" role="img" aria-label="房间里会有 ${br(from)} 到 ${br(top)}">${cells}</div>
      <div class="ladder__share"><b data-ladder-share="${step}">…</b><small>${meat > 0 ? `有 ${meat} 档肉` : '没有肉'}</small></div></div>`;
  }).join('');
  return `<div class="ladder__head"><span>你被排进</span><span class="ladder__key"><i class="is-meat"></i>肉（低两到三档）<i class="is-near"></i>只低一档<i class="is-above"></i>比你高</span><span>单排实际占比</span></div>${rows}`;
}
async function drawLadder(rank) {
  ladderRank = rank;
  const box = byId('ladder');
  if (!box) return;
  box.innerHTML = ladderHtml(rank);
  for (const item of $$('[data-ladder]')) item.setAttribute('aria-pressed', Number(item.dataset.ladder) === rank);
  const data = await api('recommend?' + new URLSearchParams({ vehicle: 'any', rank, size: '1', limit: 1 })).catch(() => null);
  const row = data?.rows?.[0];
  if (ladderRank !== rank) return;
  for (const cell of box.querySelectorAll('[data-ladder-share]')) cell.textContent = row ? pct(row.prediction['m' + cell.dataset.ladderShare]) : '—';
}
function intervalGuide() {
  const kit = uiKit();
  if (!kit) return '';
  return [[2, 3], [20, 30], [200, 300], [2000, 3000]].map(([hits, n]) => {
    const w = kit.wilson(hits, n);
    return `<div class="ci-guide__row"><span><b>${num(hits)} / ${num(n)}</b> 局</span>${kit.intervalHtml({ value: w.p, lo: w.lo, hi: w.hi, max: 1, tone: n < CREDIBLE ? 'thin' : '' })}
      <span class="ci-guide__range">${kit.pct(w.lo, 0)} – ${kit.pct(w.hi, 0)}</span>${kit.evidenceHtml(n)}</div>`;
  }).join('');
}
function renderDashboard() {
  const {meta, dashboard} = config;
  const counts = hoursInZone(state.tz);
  const maxCount = Math.max(1, ...counts);
  const cap = maxBR();
  const qmm = dashboard.qmm.map(row => `<details class="quota" data-details="qmm-${row.delta}"><summary>
    <b>Δ${row.delta}</b><span>${row.quota === 16 ? '无额外配额' : row.quota + ' 队锁'}</span>
    <strong>${pct(row.matches / meta.clean)}</strong><small>${num(row.matches)} 局</small>${icon('down')}</summary>
    <p>16 对 16：${num(row.within)} / ${num(row.sides)} 个队侧满足顶权小队数 ≤${row.quota}。按每侧分别计算，不代表两边顶权人数相同。</p></details>`).join('');
  const hours = counts.map((amount,hour) => `<button type="button" data-time="${hour}" aria-label="${hourName(hour)}，${amount ? num(amount)+' 局' : '待采样入库'}" title="${hourName(hour)} · ${amount ? num(amount)+' 局' : '待采样入库'}" ${!amount ? 'disabled' : ''}>
    <span style="height:${Math.max(1, amount / maxCount * 100)}%"></span><small>${hourName(hour).slice(0,2)}</small></button>`).join('');
  const refs = config.dynamic.map(entry => `<tr>
    <td>${country(entry.nation)}</td><td>${esc(entry.name)}<small>${esc(entry.id)}</small></td>
    <td>${entry.tiers.map(tier=>vehicles[entry.id]?.tiers.includes(tier) ? `<button type="button" class="outline" data-ref="${esc(entry.id)}" data-rank="${tier}">${br(tier)}</button>` : br(tier)).join(' / ')}</td>
    <td>${entry.mods.map(mod=>`<code>${esc(mod.id)} +${mod.delta}</code>`).join(' · ')}</td></tr>`).join('');
  const routing = config.templates.map(side => `<li>${side.map(tag=>config.nations[tag].short).join(' + ')} <span>对</span> ${Object.keys(config.nations).filter(tag=>!side.includes(tag)).map(tag=>config.nations[tag].short).join(' + ')}</li>`).join('');
  const widest = dashboard.qmm.find(row => row.delta === 3);
  const conflicts = meta.anomalies?.br_conflict || 0;
  const days = Math.max(1, Math.round((meta.end - meta.start) / 86400));
  const steps = config.ranks.slice().sort((a, b) => b - a).filter(rank => rank >= 3).slice(0, 4);
  if (!steps.includes(ladderRank)) ladderRank = steps.find(rank => rank <= cap - 3) ?? steps.at(-1);
  const vacant = dashboard.population.filter(row => row.rank > cap - 4 && !row.seats).map(row => br(row.rank));
  const jumps = [['rules','分房规则'],['terms','名词口径'],['reading','怎么读区间'],['scope','数据范围'],['charts','人口与时段'],['memory','系统会针对我吗'],['checks','稳定性检验'],['mounts','挂载档位']];
  const def = (key, note = '') => `<div><dt>${TERMS[key][0]}</dt><dd>${TERMS[key][1]}${note}</dd></div>`;
  const insight = uiKit()?.insightHtml({
    title: `同一间房里，最高和最低的小队最多差 1.0，<em>${widest ? pct(widest.matches / meta.clean) : '—'}</em> 的对局差满了 1.0`,
    body: '所以吃不吃得到肉，主要看你们队在这 1.0 的上端还是下端。组队能改变的是和谁排、排进哪间房，改变不了这个跨度。',
    facts: [['时间跨度', String(days), '天']],
  }) || '';
  renderHeadAnswer();
  $('#dashboard').innerHTML = `${insight}
    <nav class="jumps" aria-label="本页目录">${jumps.map(([id, label]) => `<button type="button" class="outline" data-jump="${id}">${label}</button>`).join('')}</nav>
    <section class="panel" id="doc-rules" tabindex="-1"><h2>分房规则：你被排进哪种房间</h2>
      <p>分房只看小队里最高的权重。房间最高权重可能等于它，也可能比它高一到三档（0.3 到 1.0）。同一间房里最低的小队，最多比房间最高低三档。</p>
      <div class="ladder__pick"><span id="ladderLabel">你们队最高</span><div class="segments" role="group" aria-labelledby="ladderLabel">${steps.map(rank => `<button type="button" data-ladder="${rank}" aria-pressed="${rank === ladderRank}">${br(rank)}</button>`).join('')}</div></div>
      <div id="ladder" class="ladder">${ladderHtml(ladderRank)}</div>
      <p class="hint">占比来自本库里这个权重的单排，已按模型平滑。${br(cap)} 是当前顶格，再往上没有房间，所以顶格机只有一种房间，对面大多也是顶格。${vacant.length ? vacant.join('、') + ' 目前没有出场的飞机，所以占比是 0。' : ''}</p></section>
    <section class="panel" id="doc-terms" tabindex="-1"><h2>名词口径</h2><dl class="terms">
      ${def('kobe')}${def('wild')}
      <div><dt>不坐牢舒适率</dt><dd>排成大班长，或者只比房间最高低一档且没有撞顶的比例。</dd></div>
      ${def('jail')}${def('m0')}${def('m2')}${def('m3')}${def('bait')}
      <div><dt>遭遇率</dt><dd>一局里碰到指定天敌的比例。整局包括两边，对面只算敌方，路人队友不算你自己的小队。</dd></div>
      <div><dt>模型预测</dt><dd>先看同人数、同时段的平均，再用这个阵营和机型的实测往回修正。样本越少，越靠近平均值。</dd></div></dl></section>
    <section class="panel" id="doc-reading" tabindex="-1"><h2>置信区间怎么读</h2>
      <p>下面四行都是 67%，但把握完全不同。色带是 95% 区间：真实比例大概率在这个范围里，局数越多带子越窄。这四行是算出来的示例，不是本库数据。</p>
      <div class="ci-guide">${intervalGuide()}</div>
      <ul class="plain"><li>两条色带重叠，就当它们一样好，列表里归为同一档。</li><li>少于 30 局标“样本不足”，不排档，也不用红绿色。30 到 199 局是“样本有限”，200 局以上才算“样本充分”。</li><li>只有差异的 95% 区间不包含 0，页面才会写“高于”或“低于”。</li></ul></section>
    <section class="panel" id="doc-scope" tabindex="-1"><h2>数据范围</h2>
      <dl class="scope"><div><dt>参与统计</dt><dd>${num(meta.clean)}<small>局</small></dd></div>
      <div><dt>权重对不上，没算</dt><dd>${num(conflicts)}<small>局</small></dd></div><div><dt>记录不完整，没算</dt><dd>${num(meta.skipped - conflicts)}<small>局</small></dd></div></dl>
      <p>${formatStamp(meta.start, false)} 到 ${formatStamp(meta.end, true)}，${meta.total > meta.clean ? `一共 ${num(meta.total)} 局，这次只读到最近的 ${num(meta.clean)} 局。刷新页面可以再试一次。` : '其余对局全部算进来，新的会自动加上。'}</p>
      <details class="explain ui-fold"><summary>${icon('down')}游戏版本</summary><p>${Object.entries(meta.versions).map(([version,count])=>esc(version)+' · '+num(count)+' 局').join('，')}。按开局时间分到各个分房池。</p></details>
      <details class="explain ui-fold"><summary>${icon('down')}wtmm 的 8 个非混战阵营模板</summary><p>下列模板覆盖离线 2.63 研究样本中 17,519 / 17,521 局无镜像对局（99.989%）。小队国家必须全部落在同一侧，否则 8 个模板均不匹配。另有对称混战，模板不是保证。</p><ol>${routing}</ol></details>
      <details class="explain ui-fold"><summary>${icon('down')}中央匹配与亚服选项</summary><p>2.63 离线分析中，wtmm 中央匹配器分配全局会话（高位 0x0928cb88），客户端经 match.enqueue 提交 clusters: [US, EU, CIS, SA]，北美也记作 NA。SA 不在手动列表中。Auto 并入延迟中位数 ≤100 ms 的节点；若全部超出，取最低延迟 +25 ms 范围。不会强制进入 SA。</p></details>
    </section>
    <div class="analytics" id="doc-charts" tabindex="-1">
    <section class="panel"><h2>权重人口分布</h2><div class="segments" role="group" aria-label="人口统计方式"><button type="button" data-chart="seats" aria-pressed="true">实战出场席位</button>
      <button type="button" data-chart="matches" aria-pressed="false">按房间最高权重</button></div><div id="pyramid">${population()}</div>
      <p class="hint">点击权重直接查全阵营。出场次数不是同时在线人数。</p></section>
    <section class="panel"><h2>房间跨度占比</h2><p>Δ 是房间最高权重减去房间里最低那支小队的最高权重，按档计。展开查看 16v16 样本。</p>
      ${stacked(dashboard.qmm.map(row=>row.matches / meta.clean),['Δ0','Δ1','Δ2','Δ3'],['edge-strong','muted','blue','plate'],[0,1,2,3])}${qmm}
      <h3>覆盖时段 · ${esc(tzLabel(state.tz))}</h3><p>点柱条，按当前筛选切到那个小时。</p><div class="hours">${hours}</div></section></div>
    ${hasWindow && window.KobeQueue ? `<section class="panel" id="doc-memory" tabindex="-1">${window.KobeQueue.memoryHtml({ icon })}</section>` : ''}
    <section class="panel" id="doc-checks" tabindex="-1"><h2>同一阵容，前后两半对得上吗</h2>
      <p>按开局时间在 ${formatStamp(meta.midpoint)} 切分，整局不拆开。前半 ${num(Math.floor(meta.clean / 2))} 局，后半 ${num(Math.ceil(meta.clean / 2))} 局。同权重、人数、时段和僚机策略的全部小队是基线。</p>
      <div id="cases" class="table-wrap" tabindex="0" role="region" aria-label="前后两半对照表"><div class="cases-wait">正在计算…</div></div>
      <details class="explain ui-fold"><summary>${icon('down')}如何判断稳定，为什么不只看命中率？</summary>
        <p>至少 30 局、n_eff ≥25、两半各至少 8 个观测、相对同类基线方向一致、两半相差 ≤20 个百分点、Wilson 区间宽度 ≤35 个百分点才标稳定。四排具体重复阵营常因样本不足而反转。</p>
        <p>指定飞机统计本机席位，仅按权重时每个实际入队小队计一次。n_eff = 总观测数² / 各局观测数平方和。模型先按人数与时段，再用阵营和机型收缩修正；规避模型用前半拟合并按后半 Brier 分选择平滑强度。前后半不是独立测试集，稳定也不是因果证明。</p></details>
    </section>
    <section class="panel" id="doc-mounts" tabindex="-1"><h2>动态挂载权重 · ${config.dynamic.length} 款</h2>
      <p>2.63 资料表含空战未采样机型及直升机。基础 mrank + max(0, addMrank)，不叠加；可点击的档位可直接查询。以后续 epoch 的实际样本为准。</p>
      <details class="explain" data-details="mounts"><summary>${icon('down')}展开全部 ${config.dynamic.length} 款载具</summary><div class="table-wrap" tabindex="0" role="region" aria-label="动态挂载权重表"><table><thead><tr><th>阵营</th><th>载具</th><th>可选权重</th><th>游戏改装触发项</th></tr></thead><tbody>${refs}</tbody></table></div></details>
    </section>`;
  drawLadder(ladderRank);
}
async function auditCases(ticket) {
  const cases = [
    ['美 + 德','any',maxBR(),'usa,germany',2],['美 + 美 + 德','any',maxBR(),'usa,usa,germany',3],
    ['美 + 苏 + 中','any',maxBR(),'usa,ussr,china',3],['美 + 美 + 苏 + 中','any',maxBR(),'usa,usa,ussr',4],
    ['美 + 苏 + 苏 + 中','any',maxBR(),'usa,ussr,ussr',4],
    ['米格-35 + 美','mig_35',40,'usa',2],['苏-27SM + 美','su_27sm',39,'usa',2],
    ['美德 · 全 ' + br(maxBR()),'any',maxBR(),'usa,germany',2,'full'],['美德 · 带 ' + br(maxBR() - 1),'any',maxBR(),'usa,germany',2,'one']
  ];
  const lines = await Promise.all(cases.map(async ([name,vehicle,rank,nations,size,mate='any']) => {
    if (vehicle !== 'any' && !vehicles[vehicle]?.tiers.includes(rank)) return '';
    const response = await api('recommend?' + new URLSearchParams({vehicle,rank,nations,size,pool:'exact',mate,limit:60}));
    const row = response.rows.find(entry=>size !== 4 || entry.nations.includes('china'));
    if (!row) return '';
    return `<tr><td>${name}</td><td>${eventNames[response.event]}</td>${row.halves.map(half=>
      `<td>${pct(half.rate)} <small>${num(half.hits)} / ${num(half.n)}</small></td>`).join('')}<td>${num(row.sessions)}</td><td>${badge(row)}</td></tr>`;
  }));
  if (ticket === requestId && $('#cases')) $('#cases').innerHTML =
    `<table><thead><tr><th>具体阵容</th><th>口径</th><th>前半 H1</th><th>后半 H2</th><th>独立局数</th><th>检验</th></tr></thead><tbody>${lines.join('')}</tbody></table>`;
}

function netNote() {
  const stats = getChrome()?.net?.stats?.();
  return stats?.failures ? ` · 本次访问 ${stats.failures} 次下载失败已重试${stats.lastError ? '（最近：' + stats.lastError + '）' : ''}` : '';
}

function statusLine() {
  const chrome = getChrome();
  if (!clockStatus && !cbLast) return;
  const live = clockStatus?.source === 'live';
  const old = Boolean(clockStatus?.stale || !online);
  const cloud = isStaticRuntime();
  const prefix = !online ? '连接中断' : clockStatus?.stale ? '沿用快照' : (cloud || live) ? '云端同步' : '本地快照';
  const statusState = (!online || old) ? 'offline' : 'sync';
  if (side() === 'ground') { // the figures of the air replays say nothing here
    (gaOn() ? ga : kd)?.info().then(now => { if (side() === 'ground') chrome?.setStatus({ state: online ? 'sync' : 'offline', text: `${online ? '云端同步' : '连接中断'} · ${num(now.games)} 局陆战`, title: `2.63 陆战 ${num(now.games)} 局 · 数据到 ${formatStamp(now.asof)}`, footerEpoch: now.asof, footerPrefix: '数据到 ' }); }, () => {});
    return;
  }

  if (mode === 'combat' && cbLast) {
    const eraText = `2.${String(combatState.era).slice(1)}`;
    const text = `${prefix} · ${eraText} 战绩 ${num(cbLast.count)} 局`;
    const title = `${eraText} 已量化空战录像 ${num(cbLast.count)} 局 · 快照 ${formatStamp(cbLast.asof)}${netNote()}`;
    chrome?.setStatus({
      state: statusState,
      text,
      title,
      footerEpoch: cbLast.asof || clockStatus?.synced,
      footerPrefix: '数据快照 ',
    });
    return;
  }

  if (!clockStatus) return;
  const version = Object.keys(clockStatus.versions || {}).at(-1) || '';
  const text = `${prefix} · ${num(clockStatus.clean)} 局`;
  const title = `Epoch ${clockStatus.epoch_id}${version ? ' · v' + version : ''} · 最近更新 ${formatStamp(clockStatus.synced)}${netNote()}`;
  chrome?.setStatus({
    state: statusState,
    text,
    title,
    footerEpoch: clockStatus.synced,
    footerPrefix: '最近同步 ',
  });
  const wtcb = getWtcb();
  if (wtcb && Number(clockStatus.wtcb_exe_bytes) > 0) {
    wtcb.setExeBytes(clockStatus.wtcb_exe_bytes);
  }
}

function updateMeta() {
  if (!config) return;
  const meta = config.meta;
  $('#title').textContent = pageTitle();
  renderHeadArt();
  const picker = byId('br-pool');
  const pools = meta.br_pools || [];
  if (picker) {
    picker.disabled = false;
    picker.parentElement.hidden = mode === 'combat' || boardOn() || pools.length < 2;
    picker.parentElement.classList.toggle('history', pools[0]?.id !== meta.br_pool);
    picker.innerHTML = pools.map((p, i) =>
      `<option value="${esc(p.id)}"${p.id === meta.br_pool ? ' selected' : ''}>${i ? '历史' : '最新'} · ${esc(p.label)}</option>`).join('');
  }
  if (boardOn()) $('#meta').innerHTML = kdView?.meta || '';
  else if (mode !== 'combat') {
    $('#meta').innerHTML = `<span title="${num(meta.seats)} 人次出场${meta.total > meta.clean ? '，一共 ' + num(meta.total) + ' 局' : ''}"><b>${num(meta.clean)}</b> 局</span><span title="Epoch ${meta.epoch_id}">${Object.keys(meta.versions).map(esc).join(' / ')}</span>
      <span>${formatStamp(meta.start, false)} – ${formatStamp(meta.end, true)}</span>`;
  } else if (cbLast && !kdBoard()) {
    updateCombatMeta(cbLast);
  }
  statusLine();
}

function validateState() {
  const first = vehicles.f_15ex || Object.values(vehicles)[0];
  if (!first) throw new Error('本轮尚无高权重载具，请等待入库。');
  if (!vehicles[state.vehicle]) state.vehicle = first.id;
  if (!vehicles[state.target]) state.target = 'any15';
  const tiers = isAny() ? config.ranks : vehicles[state.vehicle].tiers;
  if (!tiers.includes(state.rank)) state.rank = Math.max(...tiers);
  if (!vehicles[state.target]?.tiers.includes(state.target_rank)) state.target_rank = 'all';
  if (state.s !== 'self' && (state.s <= state.rank || state.s > maxBR())) state.s = 'self';
  if (state.rank >= maxBR() && ['m0','comfy'].includes(state.objective)) state.objective = 'kobe';
  if (isAvoid() && state.sort === 'count') state.sort = 'model';
  const counts = hoursInZone(state.tz);
  if (state.battle === 'air' && Number.isInteger(state.hour) && !counts[state.hour]) state.hour = 'all';
}

// Mode URL Hash Serialization for #kobe and #avoid (D2-M05)
const MODE_HASH_KEYS = {
  kobe: ['vehicle', 'rank', 'any', 'size', 'pool', 'mate', 'nations', 'hour', 'objective', 'sort', 'showDecoy', 'min_sessions', 'offset', 'battle', 'at', 'land', 'win'],
  avoid: ['vehicle', 'rank', 'target', 'target_rank', 'scope', 's', 'size', 'pool', 'mate', 'nations', 'hour', 'sort', 'min_sessions', 'offset'],
};

function snapshotModeState(m = mode) {
  if (m !== 'kobe' && m !== 'avoid') return;
  const snap = {}, gavoid = m === 'avoid' && state.battle === 'ground';
  const low = m === 'kobe' && state.battle === 'low'; // below 12.0 the conditions of 科比队列 as well
  for (const k of gavoid ? GAVOID_KEYS : m === 'kobe' && state.battle === 'ground' ? GROUND_KEYS : low ? [...MODE_HASH_KEYS.kobe, 'unit', 'goal'] : MODE_HASH_KEYS[m]) {
    snap[k] = k === 'nations' ? [...state.nations] : state[k];
  }
  modeStateCache[gavoid ? 'gavoid' : m === 'kobe' && state.battle === 'ground' ? 'ground' : m] = snap;
}
const GAVOID_KEYS = ['battle', 'at', 'unit', 'land', 'foe', 'win', 'cls'];
const GROUND_KEYS = ['battle', 'at', 'unit', 'land', 'win', 'size', 'goal', 'nations', 'hour', 'sort', 'min_sessions', 'offset']; // 科比队列: 陆战, and 空战 below 12.0
/** The address of 陆战「避开天敌」. It always says the time, so it is never taken for "only the side" when gone back to. */
function gavoidHash(s) {
  const params = new URLSearchParams({ battle: 'ground' });
  for (const [name, key] of [['at', 'at'], ['unit', 'unit'], ['land', 'land'], ['target', 'foe'], ['cls', 'cls']]) if (s[key]) params.set(name, s[key]);
  params.set('win', s.win === '7d' ? '7d' : 'all');
  return '#avoid?' + params;
}
function readGavoidHash(rawQuery) {
  const bare = !rawQuery || rawQuery === 'battle=ground', chosen = modeStateCache.ground;
  const kept = bare ? modeStateCache.gavoid || chosen && { at: chosen.at, unit: chosen.unit, land: chosen.land, win: chosen.win } : null;
  Object.assign(state, defaults(), kept, { battle: 'ground', tz: state.tz });
  if (!bare) {
    const params = new URLSearchParams(rawQuery), str = k => params.get(k) || '';
    if (/^\d{1,2}\.[037]$/.test(str('at'))) state.at = str('at');
    if (Object.hasOwn(codes, str('land'))) state.land = str('land');
    if (/^[a-z0-9_-]{1,64}$/i.test(str('unit'))) state.unit = str('unit');
    if (/^[a-z0-9_-]{1,64}$/i.test(str('target'))) state.foe = str('target');
    if (['tank', 'spaa', 'plane', 'heli'].includes(str('cls'))) state.cls = str('cls');
    state.win = str('win');
  }
  if (state.win !== '7d') state.win = 'all';
  snapshotModeState('avoid');
}

/** The conditions of 科比排行榜 in the address: [its name there, the key of the state, what it may be]. */
const TOP_KEYS = [['tab', 'btab', /^craft$/], ['from', 'bfrom', /^\d{1,2}\.[037]$/], ['to', 'bto', /^\d{1,2}\.[037]$/], ['size', 'bsize', /^[1-4]$/], ['land', 'bland', /^[a-z]+$/], ['goal', 'bgoal', /^(m0|free)$/], ['order', 'border', /^gain$/]];
function buildModeHash(m = mode, s = state) {
  if (m !== 'kobe' && m !== 'avoid') return '#' + m;
  if (m === 'kobe' && s.view === 'board') {
    const q = new URLSearchParams({ battle: s.battle === 'ground' ? 'ground' : 'air', view: 'board' });
    for (const [name, key] of TOP_KEYS) if (s[key]) q.set(name, s[key]);
    return '#kobe?' + q;
  }
  if (m === 'avoid' && s.battle === 'ground') return gavoidHash(s);
  const def = defaults();
  const params = new URLSearchParams(), own = ['battle', 'at', 'land', 'win'];
  if (m === 'kobe' && s.battle === 'air') params.set('battle', 'air'); // the address always says the side
  const queue = m === 'kobe' && (s.battle === 'ground' || s.battle === 'low');
  for (const k of queue ? GROUND_KEYS : MODE_HASH_KEYS[m]) {
    if (!queue && own.includes(k) !== (m === 'kobe' && s.battle !== 'air')) continue;
    if (k === 'nations') {
      if (s.nations.length) params.set('nations', s.nations.join(','));
      continue;
    }
    if (k === 'any' || k === 'showDecoy') {
      if (Boolean(s[k]) !== Boolean(def[k])) params.set(k, s[k] ? '1' : '0');
      continue;
    }
    if (String(s[k]) !== String(def[k])) {
      params.set(k, String(s[k]));
    }
  }
  const qs = params.toString();
  return '#' + m + (qs ? '?' + qs : '');
}

/** push: a step the visitor can go back over. */
function syncModeHash(push = false) {
  if (!hasWindow || (mode !== 'kobe' && mode !== 'avoid')) return;
  snapshotModeState(mode);
  const next = buildModeHash(mode);
  if (location.hash !== next) {
    history[push ? 'pushState' : 'replaceState'](history.state, '', next);
  }
}

function readModeHash(m, rawQuery) {
  if (m === 'avoid' && (/(^|&)battle=ground(&|$)/.test(rawQuery) || !/(^|&)battle=/.test(rawQuery) && side() === 'ground')) return readGavoidHash(rawQuery);
  // An address that names only the side brings back what was chosen there.
  const hasQuery = Boolean(rawQuery), board = m === 'kobe' && /(^|&)view=board(&|$)/.test(rawQuery); // the ranking leaves 我的载具 as it was
  const kept = !hasQuery || board || /^battle=(air|ground)$/.test(rawQuery) ? modeStateCache[keptAs(m)] : null;
  const base = { ...defaults(), ...(keptAs(m) === 'ground' && { battle: 'ground' }), ...kept, nations: [...(kept?.nations || [])], tz: state.tz };
  if (hasQuery) {
    const params = new URLSearchParams(rawQuery);
    const str = k => params.get(k);
    if (str('vehicle') && /^[a-z0-9_-]{1,64}$/i.test(str('vehicle'))) base.vehicle = str('vehicle');
    if (str('rank') && /^\d{1,3}$/.test(str('rank'))) base.rank = Number(str('rank'));
    if (m === 'kobe' && (str('any') === '1' || str('any') === '0')) base.any = str('any') === '1';
    if (m === 'kobe' && ['kobe', 'wild', 'comfy', 'm0'].includes(str('objective'))) base.objective = str('objective');
    if (m === 'kobe' && (str('showDecoy') === '1' || str('showDecoy') === '0')) base.showDecoy = str('showDecoy') === '1';
    if (m === 'kobe' && Object.hasOwn(BATTLES, str('battle') || '')) {
      base.battle = str('battle');
      if (/^\d{1,2}\.[037]$/.test(str('at'))) base.at = str('at');
      if (Object.hasOwn(codes, str('land') || '')) base.land = str('land');
      if (['24h', '7d'].includes(str('win'))) base.win = str('win');
      if (/^[a-z0-9_-]{1,64}$/i.test(str('unit') || '')) base.unit = str('unit');
      if (str('goal') === 'free' || str('goal') === 'top' && base.battle === 'low') base.goal = str('goal');
    }
    if (m === 'avoid' && str('target') && /^[a-z0-9_-]{1,64}$/i.test(str('target'))) base.target = str('target');
    if (m === 'avoid' && str('target_rank')) {
      base.target_rank = /^\d{1,3}$/.test(str('target_rank')) ? Number(str('target_rank')) : 'all';
    }
    if (m === 'avoid' && ['whole', 'enemy', 'friend'].includes(str('scope'))) base.scope = str('scope');
    if (m === 'avoid' && str('s')) {
      base.s = /^\d{1,3}$/.test(str('s')) ? Number(str('s')) : 'self';
    }
    if (['all', 'max2', 'max3', '1', '2', '3', '4'].includes(str('size'))) base.size = str('size');
    if (['set', 'exact'].includes(str('pool'))) base.pool = str('pool');
    if (['any', 'full', 'decoy', 'one'].includes(str('mate'))) base.mate = str('mate');
    if (str('nations')) {
      const parsedNations = str('nations').split(',').filter(n => Object.hasOwn(codes, n)).slice(0, 3);
      base.nations = parsedNations;
    }
    if (str('hour')) {
      if (str('hour') === 'all' || str('hour') === 'auto') base.hour = str('hour');
      else if (/^\d{1,2}$/.test(str('hour')) && Number(str('hour')) <= 23) base.hour = Number(str('hour'));
    }
    const validSorts = m === 'avoid' ? ['model', 'lower'] : ['model', 'lower', 'count'];
    if (validSorts.includes(str('sort'))) base.sort = str('sort');
    if (['smart', '1', '15', '30', '100'].includes(str('min_sessions'))) base.min_sessions = str('min_sessions');
    if (str('offset') && /^\d{1,6}$/.test(str('offset'))) base.offset = Number(str('offset'));
  }
  if (board) {
    const params = new URLSearchParams(rawQuery);
    Object.assign(base, { view: 'board', battle: params.get('battle') === 'ground' || !params.get('battle') && side() === 'ground' ? 'ground' : 'air' });
    for (const [name, key, fits] of TOP_KEYS) base[key] = fits.test(params.get(name) || '') && (key !== 'bland' || Object.hasOwn(codes, params.get(name))) ? params.get(name) : '';
  } else {
    // 我的载具 keeps the conditions of the ranking for the next visit there.
    for (const [, key] of TOP_KEYS) base[key] = state[key];
  }
  Object.assign(state, base);
  if (!board) snapshotModeState(m);
}

// Rankings (#combat-view)
const cbFull = { window: 'all', period: 'all', lo: 0, hi: 43, minimum: '1', q: '' };
const cbDefaults = { ...cbFull, period: 'latest', minimum: 'auto', record: 'all', board: 'aircraft', era: '263', merge: '0', land: '', cls: '', style: 'robust', sort: 'kd', direction: 'desc', page: 0 };
const combatState = { ...cbDefaults };
const cbBoards = {
  aircraft: '飞机强度榜',
  missiles: '导弹命中榜',
  players: '玩家战神榜',
  pvp: '单局最高击杀榜',
  ai: '单局对空 AI 榜',
  launches: '导弹发射对局榜'
};
const onGroundBoard = (s = combatState) => !evState.ev && s.board === 'ground'; // 陆战 has one board, split in its own ways (kd-all.js)
const cbHalls = ['pvp', 'ai', 'launches'];
/** What the size of a sample is counted in: a missile in shots, a player in battles, an aircraft in players and battles. */
const cbUnit = board => ({ missiles: '发', players: '局' })[board] || '人次';
const cbWindows = { '1d': '1天', '7d': '1周', '30d': '1月', all: '永久' };
// Column order: the sample size stands next to the name, so every rate is read with its evidence.
const cbMetrics = { n: '出击人次', kd: 'K/D', kr: 'KR', wr: '胜率', alive: '人均存活', pvp: '纯对位 K/D', fire: '每局发射', evade: '每局规避' }; // 人次: one player in one battle
const cbMissiles = { n: '发射数', kill: '玩家击毁率', hit: '命中率', hitKm: '平均命中发射距离', maxLaunchKm: '最远发射击杀', hits: '命中数', kills: '玩家击毁数', launchKm: '平均发射距离', travelKm: '平均飞行路程', maxTravelKm: '飞得最远的击杀' };
const cbFields = { aircraft: cbMetrics, players: { craft: '主力机型', ...cbMetrics, n: '出击局数' }, missiles: { guide: '制导类型', ...cbMissiles } };
const cbCommon = { aircraft: ['n', 'kd', 'kr', 'wr', 'alive'], players: ['craft', 'n', 'kd', 'kr', 'wr', 'alive'], missiles: ['guide', 'n', 'kill', 'hit', 'hitKm', 'maxLaunchKm'] };
const cbShort = { n: '人次', wr: '胜率', alive: '存活', pvp: '对位', fire: '发射', evade: '规避', kill: '击毁', hit: '命中', hitKm: '命中距离', maxLaunchKm: '最远', hits: '命中数', kills: '击毁数', launchKm: '发射距离', travelKm: '路程', maxTravelKm: '最远路程' };
const SERVER_COMBAT_FIELDS = ['board', 'era', 'window', 'period', 'lo', 'hi', 'merge', 'sort', 'minimum', 'style', 'page', 'direction'];
let cbLast, cbInsightHtml = '', cbInsightKey = '', cbMoreOpen = false, cbEntered = false;
const cbSub = { sort: 'n', direction: 'desc' };
const cbHidden = {};
const cbCommonHidden = board => Object.keys(cbFields[board]).filter(k => !cbCommon[board].includes(k));
for (const board of Object.keys(cbFields)) {
  let saved = null;
  try {
    if (typeof localStorage !== 'undefined') saved = JSON.parse(localStorage.getItem('combat.columns.v1.' + board) || 'null');
  } catch {}
  cbHidden[board] = new Set(Array.isArray(saved) ? saved : cbCommonHidden(board));
  const metricKeys = Object.keys(board === 'missiles' ? cbMissiles : cbMetrics);
  if (metricKeys.every(k => cbHidden[board].has(k))) {
    cbHidden[board].delete(metricKeys[0]);
  }
}

function buildCombatHash(s = combatState) {
  const p = new URLSearchParams({ battle: cbSideOf(s) });
  for (const [k, v] of Object.entries(s)) {
    if (['q', 'land', 'cls'].includes(k) && !String(v || '').trim()) continue;
    p.set(k, String(v));
  }
  return '#combat?' + p.toString();
}

// The BR range and time chosen in this visit come back, each side its own; what the address says wins.
const CB_KEPT_KEY = 'kobe.combat.range', CB_KEPT = ['lo', 'hi', 'window'];
const cbSideOf = s => (s.board === 'ground' ? 'ground' : 'air');
function cbKept() { try { return JSON.parse(sessionStorage.getItem(CB_KEPT_KEY)) || {}; } catch { return {}; } }
function cbKeep(s) { try { sessionStorage.setItem(CB_KEPT_KEY, JSON.stringify({ ...cbKept(), [cbSideOf(s)]: { lo: s.lo, hi: s.hi, window: s.window } })); } catch {} }

// ── Event modes inside the rankings (#combat?ev=<id>) ─────────────────────────────────────────
// Limited-time events are a data source of the same board, rendered with the same components.
// URL: #combat?ev=<id>&board=players|aircraft|pvp&mode=all|rb|sb&sort=&direction=&page=&q=
const evDefaults = { ev: '', mode: 'all', board: 'players', sort: '', direction: 'desc', page: 0, q: '' };
const evState = { ...evDefaults };
const EV_PAGE = 25;
const getEvents = () => (hasWindow ? window.KobeEvents : null) || null;

function buildEventHash(s = evState) {
  const p = new URLSearchParams({ ev: s.ev });
  if (s.board !== evDefaults.board) p.set('board', s.board);
  if (s.mode !== 'all') p.set('mode', s.mode);
  if (s.sort) { p.set('sort', s.sort); p.set('direction', s.direction); }
  if (s.page) p.set('page', String(s.page));
  if (String(s.q || '').trim()) p.set('q', String(s.q).trim());
  return '#combat?' + p.toString();
}

function readEventParams(params) {
  const E = getEvents();
  Object.assign(evState, evDefaults);
  const id = params.get('ev') || '';
  if (!E || !E.isEvent(id)) return false;
  evState.ev = id;
  const board = params.get('board');
  if (board && Object.hasOwn(E.BOARDS, board)) evState.board = board;
  const m = params.get('mode');
  if (['all', 'rb', 'sb'].includes(m)) evState.mode = m;
  const sortKey = params.get('sort');
  if (sortKey && (sortKey === 'name' || E.COLUMNS[evState.board].some(([k]) => k === sortKey))) evState.sort = sortKey;
  const d = params.get('direction');
  if (d === 'asc' || d === 'desc') evState.direction = d;
  const pg = params.get('page');
  if (/^\d{1,5}$/.test(pg || '')) evState.page = +pg;
  const q = params.get('q');
  if (q != null) evState.q = String(q).slice(0, 80);
  return true;
}

// Data-source switch shown on the normal board and in event mode: 常规 · <event> · <event>
function cbSourceSwitch() {
  const E = getEvents();
  if (!E) return '';
  return `<div class="segments cb-source" role="group" aria-label="数据来源">
    <button type="button" data-ev="source" data-val="" aria-pressed="${!evState.ev}">常规</button>
    ${E.EVENTS.map(e => `<button type="button" data-ev="source" data-val="${e.id}" aria-pressed="${evState.ev === e.id}">${esc(E.label(e.id))}</button>`).join('')}
  </div>`;
}

function evModeSwitch(summary) {
  const E = getEvents();
  return `<div class="segments cb-evmode" role="group" aria-label="活动模式">${E.MODES.map(([k, name]) => {
    const n = E.count(summary, k), off = k !== 'all' && !n;
    return `<button type="button" data-ev="mode" data-val="${k}" aria-pressed="${evState.mode === k}"${off ? ` disabled title="该活动暂无 ${name} 对局"` : ''}>${name} <span>${num(n)}</span></button>`;
  }).join('')}</div>`;
}

function evBoardTabs() {
  const E = getEvents();
  const enabled = Object.keys(E.BOARDS);
  return `<div class="segments cb-board" role="group" aria-label="子榜切换">${Object.keys(cbBoards).filter(id => id !== 'ground').map(id => enabled.includes(id)
    ? `<button type="button" data-ev="board" data-val="${id}" aria-pressed="${evState.board === id}">${E.BOARDS[id]}</button>`
    : `<button type="button" disabled title="${esc(E.DISABLED_REASON)}">${cbBoards[id]}</button>`).join('')}</div>`;
}

function evCell(board, key, r) {
  if (key === 'kd' || key === 'kr') return r[key].toFixed(2);
  if (key === 'avg') return num(Math.round(r[key]));
  if (key === 'br') return r.br.toFixed(1);
  if (key === 'duration') return cbTime(r.duration * 1000); // summary.json stores seconds
  if (key === 'start') return esc(formatStamp(r.start, false));
  if (key === 'players') return num(r.players) + (r.bots ? `<small class="ev-bots"> +${num(r.bots)} AI</small>` : '');
  if (key === 'mode' || key === 'mission') return esc(r[key] || '—');
  return num(r[key]);
}

const evThin = r => (r.seats ?? r.matches ?? 30) < 30;
function evRowsHtml(summary) {
  const E = getEvents(), s = evState;
  const sortKey = s.sort || E.DEFAULT_SORT[s.board];
  const list = E.sort(E.filter(E.rows(summary, s.mode, s.board), s.q), sortKey, s.sort ? s.direction : 'desc');
  const pages = Math.max(1, Math.ceil(list.length / EV_PAGE));
  s.page = Math.min(s.page, pages - 1);
  const cols = E.COLUMNS[s.board];
  const rowsHtml = list.slice(s.page * EV_PAGE, (s.page + 1) * EV_PAGE).map((r, i) => {
    const place = s.page * EV_PAGE + i + 1;
    const vehicle = s.board === 'aircraft' ? vehicles?.[r.craft] : null;
    const who = s.board === 'aircraft'
      ? `${art('unit', r.craft)}${vehicle ? flag(vehicle.nation) : ''}<b>${cbCraftLink(r.craft, null, r.name)}</b>`
      : `<b>${r.name ? cbPilot(r.name, {}) : '—'}</b>${r.clan ? `<small>${esc(r.clan)}</small>` : ''}`;
    return `<tr role="row" data-key="${esc(r.sid || r.craft || r.name)}" class="ev-row${evThin(r) ? ' is-few' : ''}"><td role="cell" class="cb-place"${place <= 3 ? ' data-top' : ''}>${place}</td><th role="rowheader" scope="row" class="cb-name"><span>${who}</span></th>
      ${cols.map(([k, name]) => `<td role="cell" data-col="${k}"${k === sortKey ? ' class="cb-active"' : ''}><small>${name}</small>${evCell(s.board, k, r)}</td>`).join('')}${s.board === 'pvp' ? `<td role="cell" class="cb-act">${cbOfficial(r.sid)}</td>` : ''}</tr>`;
  }).join('');
  const empty = String(s.q || '').trim() ? `未找到匹配「${esc(s.q.trim())}」的记录。` : '当前模式下暂无记录。';
  const btn = (dest, name) => `<button class="outline" type="button" data-ev="page" data-val="${dest}" ${dest === s.page ? 'disabled' : ''}>${name}</button>`;
  const pager = pages > 1 ? `<div class="cb-pager ev-pager" role="navigation" aria-label="排行榜分页">${btn(0, '首页')}${btn(Math.max(0, s.page - 1), '上一页')}
    <span>${s.page + 1} / ${pages}</span>${btn(Math.min(pages - 1, s.page + 1), '下一页')}${btn(pages - 1, '末页')}</div>` : '';
  return { count: list.length, pager, html: rowsHtml || `<tr role="row"><td role="cell" colspan="${cols.length + 3}"><div class="empty">${empty}</div></td></tr>` };
}

function evTableHtml(summary) {
  const E = getEvents(), s = evState, v = E.view(summary, s.mode);
  const sortKey = s.sort || E.DEFAULT_SORT[s.board], dir = s.sort && s.direction === 'asc' ? 'asc' : 'desc';
  const cols = E.COLUMNS[s.board];
  const body = evRowsHtml(summary);
  const cap = s.board === 'players' && v.pilotCount > v.pilots.length
    ? ` · 按总分公开前 ${num(v.pilots.length)} 名（共 ${num(v.pilotCount)} 名飞行员）` : '';
  const head = (k, name) => cbHeadCell(k, name, sortKey === k ? dir : '', `data-ev="sort" data-val="${k}"`, k === 'name' ? 'cb-name' : '');
  return `<section class="panel cb-table ev-table" id="cb-table" aria-label="${E.BOARDS[s.board]}">
    <div class="cb-table-head"><h2>${E.BOARDS[s.board]} <small id="ev-count"><span data-swap>${num(body.count)}</span> 项${cap}</small></h2>
      <div class="cb-tools"><input type="search" id="ev-filter" class="cb-filter" value="${esc(s.q)}" placeholder="${s.board === 'aircraft' ? '筛选机型' : s.board === 'pvp' ? '筛选玩家、地图' : '筛选飞行员、联队'}" aria-label="筛选当前活动榜单" autocomplete="off" spellcheck="false">
      <span class="cb-m-sort"><select id="ev-sort" aria-label="排序指标">${[['name', E.FIRST_COLUMN[s.board]], ...cols].map(([k, name]) => `<option value="${k}" ${sortKey === k ? 'selected' : ''}>${name}</option>`).join('')}</select><button type="button" class="cb-order" data-ev="sort" data-val="${sortKey}" aria-label="切换排序方向">${dir === 'asc' ? '↑' : '↓'}</button></span></div></div>
    <div class="cb-scroll"><table class="cb-tbl" role="table" aria-label="${E.BOARDS[s.board]}"><thead role="rowgroup"><tr role="row" class="cb-columns"><th role="columnheader" scope="col" class="cb-place">#</th>${head('name', E.FIRST_COLUMN[s.board])}
      ${cols.map(([k, name]) => head(k, name)).join('')}${s.board === 'pvp' ? '<th role="columnheader" scope="col" class="cb-act">录像</th>' : ''}</tr></thead>
    <tbody role="rowgroup" id="ev-rows">${body.html}</tbody></table></div><div id="ev-pager">${body.pager}</div></section>`;
}

// A conclusion with the large picture of the aircraft or missile it is about.
/** The answer above a ranking. The picture of its first place stands in the page head; a board of people has none. */
const withArt = (kind, id, said) => { boardLead = kind && id ? { kind, id } : null; return getChrome().ui.insightHtml(said); };

// One sentence computed from the event summary. K/D claims need 30 sorties (same rule as the main board).
function evInsightHtml(summary) {
  const E = getEvents(), s = evState, ui = getChrome()?.ui;
  if (!ui) return '';
  const rows = E.rows(summary, s.mode, s.board), v = E.view(summary, s.mode);
  if (!rows.length) return '';
  if (s.board === 'players') {
    const [a, b] = E.sort(rows, 'score', 'desc');
    return ui.insightHtml({ id: 'cb-insight', title: `${esc(a.name)} 总分最高，<em data-swap>${num(a.score)}</em> 分${b ? `，比第二名 ${esc(b.name)} 多 ${num(a.score - b.score)} 分` : ''}`,
      body: `${num(a.matches)} 局击落 ${num(a.kills)}、阵亡 ${num(a.deaths)}。总分随局数累计，想比单局水平请按每局分排序。` });
  }
  if (s.board === 'aircraft') {
    const most = E.sort(rows, 'seats', 'desc')[0], fit = E.sort(rows.filter(r => r.seats >= 30 && r.kills > 0), 'kd', 'desc');
    const most1 = `出场最多的是 ${esc(most.name)}，${num(most.seats)} 人次，K/D ${most.kd.toFixed(2)}。`;
    if (!fit.length) return withArt('unit', most.craft, { id: 'cb-insight', title: '各机型出场都不足 30 人次，K/D 还比不出高低', body: most1 });
    const stat = r => ({ k: r.kills, den: Math.max(1, r.deaths) });
    const ties = fit.slice(1).filter(r => cbSame(stat(fit[0]), stat(r)));
    return withArt('unit', fit[0].craft, { id: 'cb-insight', title: `${esc(fit[0].name)} 的 K/D 最高，<em data-swap>${fit[0].kd.toFixed(2)}</em>${cbTieText(ties.map(r => esc(r.name)), fit[1] && `${esc(fit[1].name)} ${fit[1].kd.toFixed(2)}`)}`, body: most1 });
  }
  const top = new Map();
  for (const r of rows) if (r.name) top.set(r.name, (top.get(r.name) || 0) + 1);
  const lead = [...top].sort((a, b) => b[1] - a[1])[0];
  return ui.insightHtml({ id: 'cb-insight', title: lead && lead[1] > 1 ? `${esc(lead[0])} 拿下最多次全场最佳，<em data-swap>${num(lead[1])}</em> 局` : `已收录 <em data-swap>${num(v.count)}</em> 局，全场最佳没有重复的人`,
    body: `列表里共有 ${num(rows.length)} 局、${num(top.size)} 名全场最佳玩家。` });
}

function eventViewHtml(summary) {
  const E = getEvents(), s = evState, name = E.label(s.ev);
  const has = Boolean(summary && E.count(summary, 'all') > 0);
  const controls = `<div class="cb-top">${has ? evBoardTabs() : ''}${cbSourceSwitch()}</div>`;
  if (!has) {
    return controls + `<div class="panel empty ev-empty"><h2>${esc(name)} · 暂无数据</h2>
      <p>当前数据快照里还没有这个活动的对局，同步到对局后会显示在这里。</p>
      <button type="button" class="outline" data-ev="source" data-val="">返回常规榜单</button></div>${pilotSearchHtml()}`;
  }
  const v = E.view(summary, s.mode);
  const skipped = summary.counts.skipped ? ` · ${num(summary.counts.skipped)} 局录像不完整，未计入` : '';
  return controls + `<div class="cb-controls"><div class="cb-bar"><div class="cb-f"><span>模式</span>${evModeSwitch(summary)}</div>
      <p class="cb-bar-note">整场活动累计，不按时期、版本和权重拆分${skipped}</p></div></div>
    ${evInsightHtml(summary)}${evTableHtml(summary)}
    <h2 class="cb-h2">活动规模</h2>
    <div class="panel cb-pace">
      <article><h3>单局</h3><strong>${num(v.count)}</strong> <span>局</span></article>
      <article><h3>飞行员</h3><strong>${num(v.pilotCount)}</strong> <span>名</span></article>
      <article><h3>机型</h3><strong>${num(v.aircraft.length)}</strong> <span>种</span></article>
    </div>
    <p class="cb-ev-note" id="ev-board-note">${Object.keys(cbBoards).filter(k => k !== 'ground' && !Object.hasOwn(E.BOARDS, k)).map(k => cbBoards[k]).join('、')}在活动模式下停用：${E.DISABLED_REASON}。</p>
    ${pilotSearchHtml()}`;
}

function updateEventMeta(summary) {
  const E = getEvents(), name = E.label(evState.ev);
  const latest = summary?.matches?.[0];
  $('#title').textContent = pageTitle();
  boardSum = [name, num(E.count(summary, 'all')), '局 · ' + num(summary?.pilot_count || 0) + ' 名飞行员'];
  renderHeadAnswer(); renderHeadArt();
  $('#meta').innerHTML = `<span>${esc(name)}</span>`
    + (latest ? `<span>最新一局 ${esc(formatStamp(latest.start))}</span>` : '');
}

async function renderEventBoard(opts = {}) {
  const E = getEvents(), container = byId('combat-view');
  if (!E || !container) return;
  const ticket = ++requestId;
  let summary = E.peek(evState.ev);
  if (summary === undefined) {
    const progress = byId('board-loading');
    if (!container.querySelector('.cb-controls')) container.innerHTML = cbSkeleton();
    if (progress) {
      progress.textContent = '正在载入' + E.label(evState.ev) + '活动数据…';
      progress.hidden = false;
    }
    container.setAttribute('aria-busy', 'true');
    summary = await E.load(evState.ev);
    if (ticket !== requestId) return;
    if (progress) progress.hidden = true;
  }
  container.removeAttribute('aria-busy');
  const prevPilotInput = byId('pilot-quick');
  if (prevPilotInput) pilotQuickValue = prevPilotInput.value;
  const livePilotForm = container.querySelector('.pilot-search');
  const paint = () => {
    cbPaint(container, eventViewHtml(summary));
    const nextPilotForm = container.querySelector('.pilot-search');
    if (livePilotForm && nextPilotForm) nextPilotForm.replaceWith(livePilotForm);
    else if (nextPilotForm) mountPilotSearchForm(nextPilotForm, false);
    cbRevealTab();
  };
  const view = 'ev:' + evState.ev + ':' + evState.board;
  await commit(turning => cbShow(view, () => (opts.keepScroll === false ? paint() : preserveView(paint, { keepScroll: true })), { still: turning }));
  if (ticket !== requestId) return;
  updateEventMeta(summary);
  lastRenderedMode = 'combat';
  lastRenderedBoard = view;
  pendingCombatRestore = false;
}

function evChange(key, value) {
  const s = evState;
  if (key === 'source') {
    if (!value) {
      Object.assign(s, evDefaults);
      if (hasWindow) history.pushState(null, '', buildCombatHash(combatState));
      return calculate({ keepScroll: true });
    }
    const board = s.ev ? s.board : (Object.hasOwn(getEvents().BOARDS, combatState.board) ? combatState.board : 'players');
    Object.assign(s, evDefaults, { ev: value, board });
    if (hasWindow) history.pushState(null, '', buildEventHash());
    return renderEventBoard();
  }
  if (key === 'mode') {
    if (s.mode === value) return Promise.resolve();
    s.mode = value;
    s.page = 0;
    if (hasWindow) history.pushState(null, '', buildEventHash());
    return renderEventBoard();
  }
  if (key === 'board') {
    if (s.board === value) return Promise.resolve();
    Object.assign(s, { board: value, sort: '', direction: 'desc', page: 0, q: '' });
  } else if (key === 'sort') {
    s.direction = s.sort === value && s.direction === 'desc' ? 'asc' : 'desc';
    s.sort = value;
    s.page = 0;
  } else if (key === 'page') {
    s.page = Math.max(0, +value || 0);
  }
  if (hasWindow) history.replaceState(history.state, '', buildEventHash());
  return renderEventBoard().then(() => {
    if (key === 'page') byId('cb-table')?.scrollIntoView({ block: 'start' });
  });
}

function evFilter(value) {
  const E = getEvents(), summary = E?.peek(evState.ev);
  evState.q = String(value || '').slice(0, 80);
  evState.page = 0;
  if (hasWindow) history.replaceState(history.state, '', buildEventHash());
  const rowsEl = byId('ev-rows');
  if (!summary || !rowsEl) return;
  const body = evRowsHtml(summary);
  cbShow(lastRenderedBoard, () => { rowsEl.innerHTML = body.html; });
  const pagerEl = byId('ev-pager');
  if (pagerEl) pagerEl.innerHTML = body.pager;
  const countEl = byId('ev-count');
  if (countEl) getChrome()?.ui?.swapText(countEl.firstElementChild, num(body.count));
}

// Columns the user keeps, plus the column the board is sorted by (a ranking always shows its reason).
const cbShown = board => Object.entries(board === 'missiles' ? cbMissiles : cbMetrics).filter(([key]) => !cbHidden[board]?.has(key));
function cbVisible(board, sub = false) {
  const sorted = sub ? cbSub.sort : board === combatState.board ? combatState.sort : '';
  return Object.entries(board === 'missiles' ? cbMissiles : cbMetrics).filter(([key]) => key === sorted || !cbHidden[board]?.has(key));
}
function cbColsMode(board) {
  const hidden = cbHidden[board], common = cbCommonHidden(board);
  return !hidden.size ? 'all' : hidden.size === common.length && common.every(k => hidden.has(k)) ? 'common' : 'custom';
}
function cbSaveColumns(board) {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem('combat.columns.v1.' + board, JSON.stringify([...cbHidden[board]]));
  } catch {}
}
function cbSetColumns(board, columnMode) {
  cbHidden[board] = new Set(columnMode === 'all' ? [] : cbCommonHidden(board));
  cbSaveColumns(board);
  preserveView(() => renderCombat(cbLast));
  return Promise.resolve();
}

function cbToggleColumn(board, key) {
  if (!key) return cbSetColumns(board, 'common');
  const hidden = cbHidden[board];
  if (hidden.has(key)) {
    hidden.delete(key);
  } else {
    const shown = cbShown(board);
    if (shown.length <= 1 && shown.some(([k]) => k === key)) return Promise.resolve();
    hidden.add(key);
  }
  cbSaveColumns(board);
  const fallback = cbShown(board).find(([k]) => k !== 'n')?.[0] || cbShown(board)[0]?.[0];
  if (board === 'missiles' && key === cbSub.sort && hidden.has(key) && fallback) cbSub.sort = fallback;
  if (board === combatState.board && key === combatState.sort && hidden.has(key) && fallback) {
    combatState.sort = fallback;
    combatState.page = 0;
    if (hasWindow) history.replaceState(history.state, '', buildCombatHash());
    return calculate();
  }
  preserveView(() => renderCombat(cbLast));
  return Promise.resolve();
}

function cbPicker(board, key) {
  const shown = cbShown(board);
  const lockedKey = shown.length === 1 ? shown[0][0] : '';
  return `<details class="cb-picker" data-details="cols-${esc(key)}"><summary>选列 ${icon('down')}</summary>
    <div>${Object.entries(cbFields[board]).map(([k, v]) => {
      const checked = !cbHidden[board].has(k);
      const locked = checked && k === lockedKey;
      const inputId = `col-${esc(key)}-${esc(board)}-${esc(k)}`;
      return `<label class="${locked ? 'is-disabled' : ''}"><input type="checkbox" id="${inputId}" data-field="${k}" data-list="${board}" ${checked ? 'checked' : ''} ${locked ? 'disabled title="至少保留一项指标"' : ''}>${v}</label>`;
    }).join('')}
    <button type="button" data-reset-cols="${board}">恢复常用列</button></div></details>`;
}

// ── Evidence ── every ratio on the board comes with an approximate 95 % interval.
// rate: k successes in n (Wilson, via KobeSiteChrome.ui). ratio: k events per `den`; `poisson` marks a
// denominator that is itself a count (deaths). Counts are treated as Poisson on the log scale.
const CB_THIN = 30;
function cbStat(v, key) {
  const shots = v[10] ?? v[0];
  switch (key) {
    case 'wr': return { rate: true, k: v[4], n: v[4] + v[5] };
    case 'hit': return { rate: true, k: v[11] ?? v[1], n: shots };
    case 'kill': return { rate: true, k: v[2], n: shots };
    case 'kd': return { k: v[1], den: Math.max(1, v[2]) };
    case 'pvp': return { k: v[1], den: Math.max(1, v[3]) };
    case 'kr': return { k: v[1], den: v[0], fixed: true };
    default: return null;
  }
}
const cbVar = s => 1 / Math.max(1, s.k) + (s.fixed ? 0 : 1 / s.den);
function cbInterval(s) {
  if (s.rate) return getChrome()?.ui?.wilson(s.k, s.n) || null;
  if (!(s.den > 0)) return null;
  const p = s.k / s.den, f = Math.exp(1.96 * Math.sqrt(cbVar(s)));
  return s.k ? { p, lo: p / f, hi: p * f } : { p: 0, lo: 0, hi: 3.7 / s.den };
}
// True when the difference between two rows is within the error of the samples.
function cbSame(a, b) {
  if (a.rate) return !getChrome()?.ui?.rateDiff(a.k, a.n, b.k, b.n)?.significant;
  if (!a.k || !b.k) return true;
  return Math.abs(Math.log(a.k / a.den) - Math.log(b.k / b.den)) < 1.96 * Math.sqrt(cbVar(a) + cbVar(b));
}
function cbBase(d, key) {
  const [n, k, deaths, dp, w, l] = d.seat;
  return { kd: k / Math.max(1, deaths), pvp: k / Math.max(1, dp), kr: k / Math.max(1, n), wr: w / Math.max(1, w + l) }[key] ?? null;
}
// One axis per column for the whole page, so bar lengths compare between rows.
function cbScale(rows, keys, key) {
  if (key === 'wr') return 1;
  const top = Math.max(0, ...rows.flatMap(v => keys.map(k => { const s = cbStat(v, k); const iv = s && cbInterval(s); return iv ? (s.rate ? iv.hi : iv.p) : 0; })));
  const steps = cbStat(rows[0] || [0], key)?.rate ? [.05, .1, .2, .3, .4, .5, .6, .8, 1] : [.5, 1, 1.5, 2, 3, 4, 5, 8, 10, 15, 20, 30, 50, 100];
  return steps.find(x => x >= top) || steps.at(-1);
}
function cbContext(rows, board, d) {
  const scale = {};
  const keys = board === 'missiles' ? ['kill', 'hit'] : ['kd', 'pvp', 'kr', 'wr'];
  for (const k of keys) scale[k] = cbScale(rows, board === 'missiles' ? keys : [k], k);
  return { scale, base: Object.fromEntries(keys.map(k => [k, board === 'missiles' || !d ? null : cbBase(d, k)])) };
}
const cbScaleText = (key, max) => ['wr', 'hit', 'kill'].includes(key) ? '0–' + Math.round(max * 100) + '%' : '0–' + max;
function cbBar(s, key, ctx, thin) {
  const iv = cbInterval(s), ui = getChrome()?.ui, max = ctx.scale[key], base = ctx.base[key];
  if (!iv || !ui) return '';
  const tone = thin ? 'thin' : '';
  if (s.rate) return ui.intervalHtml({ value: iv.p, lo: iv.lo, hi: iv.hi, base, max, tone, label: cbMetrics[key] || cbMissiles[key] });
  const x = n => (100 * Math.min(1, Math.max(0, n / max))).toFixed(2) + '%';
  const text = `${cbMetrics[key]}：${iv.p.toFixed(2)}，95% 近似区间 ${iv.lo.toFixed(2)} 至 ${iv.hi.toFixed(2)}` + (base == null ? '' : `，当前筛选平均 ${base.toFixed(2)}`);
  return `<span class="ui-ci${tone ? ' is-' + tone : ''}" role="img" aria-label="${text}" title="${text}">${base == null ? '' : `<i class="ui-ci__base" style="left:${x(base)}"></i>`}<i class="ui-ci__range" style="left:${x(iv.lo)};right:calc(100% - ${x(iv.hi)})"></i><i class="ui-ci__dot" style="left:${x(iv.p)}"></i></span>`;
}

function cbHeadCell(key, label, dir, attrs, cls = '', scale = '') {
  return `<th role="columnheader" scope="col" class="${cls}${dir ? ' is-sorted' : ''}" data-key="${key}" aria-sort="${dir ? dir + 'ending' : 'none'}"><button type="button" ${attrs}><i aria-hidden="true">${dir === 'asc' ? '↑' : dir ? '↓' : ''}</i>${label}${scale ? ` <small>${scale}</small>` : ''}</button></th>`;
}
function cbHeaders(board, sub = false, ctx = null) {
  const s = sub ? cbSub : combatState;
  const name = sub ? (combatState.board === 'missiles' ? '发射载机' : '导弹型号') : board === 'missiles' ? '导弹型号' : board === 'players' ? '玩家游戏 ID' : '机型 / 权重';
  return `<thead role="rowgroup"><tr role="row" class="cb-columns"><th role="columnheader" scope="col" class="cb-place">#</th><th role="columnheader" scope="col" class="cb-name">${name}</th>${cbVisible(board, sub).map(([key, label]) =>
    cbHeadCell(key, label, s.sort === key ? s.direction : '', `${sub ? 'data-subsort' : 'data-header'}="${key}"`, cbHasBar(key, s) ? 'has-bar' : '', cbHasBar(key, s) && ctx ? cbScaleText(key, ctx.scale[key]) : '')).join('')}
    ${sub && combatState.board !== 'missiles' ? '' : `<th role="columnheader" scope="col" class="cb-end"><span class="cb-sr">${sub ? '导出图片' : '明细'}</span></th>`}</tr></thead>`;
}
// KD and the proportions always carry their interval; KR and 纯对位 KD only while they rank the board.
const cbHasBar = (key, s) => ['kd', 'wr', 'kill', 'hit'].includes(key) || (key === s.sort && ['pvp', 'kr'].includes(key));
// Every figure of one entry as the board writes it; the exported image uses the same ones.
function cbFigures(v, m, peaks = []) {
  const [n, k, d, dp, w, l, f, e, t] = v, rate = w / Math.max(1, w + l);
  const peak = i => peaks[i] == null ? '—' : peaks[i].toFixed(2) + ' km';
  const dist = i => v[i + 1] ? (v[i] / v[i + 1] / 1000).toFixed(2) + ' km' : '—';
  const shots = v[10] ?? n, hitMass = v[11] ?? k;
  return m ? {
    kill: pct(d / shots), hit: pct(hitMass / shots), n: cbCount(n), hits: cbCount(k), kills: cbCount(d),
    launchKm: dist(4), hitKm: dist(6), travelKm: dist(8), maxLaunchKm: peak(0), maxTravelKm: peak(1)
  } : {
    kd: cbRate(k, Math.max(1, d)), pvp: cbRate(k, Math.max(1, dp)), kr: cbRate(k, n), wr: pct(rate),
    fire: cbRate(f, n), evade: cbRate(e, n), alive: cbTime(t / n), n: num(n)
  };
}
function cbValues(v, board, sub = false, peaks = [], best = [], ctx = null) {
  const m = board === 'missiles', s = sub ? cbSub : combatState, thin = v[0] < CB_THIN, metrics = cbFigures(v, m, peaks);
  return cbVisible(board, sub).map(([key, label]) => {
    const index = { launchKm: 5, hitKm: 7, travelKm: 9 }[key];
    const record = best[{ maxLaunchKm: 0, maxTravelKm: 1 }[key]];
    const tooltip = record ? ` title="${esc([record.launcher_game_id, cbCraft(record.launcher_craft), record.map_name].join(' · '))}"` :
      index ? ' title="有效样本 ' + cbCount(v[index]) + ' 发"' : '';
    const bar = ctx && cbHasBar(key, s) ? cbBar(cbStat(v, key), key, ctx, thin) : '';
    const name = `<small>${m && key === 'n' ? '发射' : cbShort[key] || label}</small>`;
    return `<td role="cell" data-col="${key}"${tooltip} class="${s.sort === key ? 'cb-active' : ''}${bar ? ' has-bar' : ''}">${name}${bar ? `<span class="cb-v">${bar}<b>${metrics[key]}</b></span>` : metrics[key]}</td>`;
  }).join('');
}
function cbGuide(cls) {
  if (cbHidden.missiles.has('guide')) return '';
  const guide = { arh: '主动雷达 ARH', sarh: '半主动 SARH', ir: '红外 IR' }[cls];
  return guide ? `<small class="cb-guide ${cls}">${guide}</small>` : '';
}
// The lines of an opened entry in the order asked for; the exported image of a missile uses the same ones.
function cbParts(r, key, direction) {
  const items = r.parts.map((part, index) => {
    const v = part.slice(1, -1), peaks = r.partMax?.[index] || [null, null];
    const score = key === 'maxLaunchKm' ? peaks[0] : key === 'maxTravelKm' ? peaks[1] :
      window.KobeStaticAPI.combatScore(v, [], key, false, true);
    return { id: part[0], v, cls: part.at(-1), peaks, score };
  }).filter(item => item.v[0] > 0);
  items.sort((a, b) => (a.score == null) - (b.score == null) || (direction === 'asc' ? a.score - b.score : b.score - a.score));
  return items;
}
function cbSubtable(r, carrier) {
  const key = cbSub.sort, items = cbParts(r, key, cbSub.direction);
  if (!items.length) return '<p class="cb-hint">暂无空对空导弹发射记录</p>';
  const ctx = cbContext(items.map(i => i.v), 'missiles');
  return `<section class="cb-sub" aria-label="${carrier ? '发射载机' : '导弹构成'}">
    <header><h3>${carrier ? '主要发射载机' : '导弹构成'}</h3>${cbPicker('missiles', r.id + '-' + r.rank)}
    <span class="cb-m-sort"><select aria-label="明细排序" data-inner-sort>${Object.entries(cbMissiles).map(([k, label]) => `<option value="${k}" ${key === k ? 'selected' : ''}>${label}</option>`).join('')}</select>
    <button type="button" class="cb-order" data-subsort="${key}" aria-label="切换明细排序方向">${cbSub.direction === 'asc' ? '↑' : '↓'}</button></span></header>
    <div class="cb-sub-scroll" tabindex="0" role="group" aria-label="${carrier ? '发射载机' : '导弹构成'}表格"><table class="cb-tbl" role="table" aria-label="${carrier ? '发射载机' : '导弹构成'}">${cbHeaders('missiles', true, ctx)}
    <tbody role="rowgroup">${items.map(({ id, v, cls, peaks }, i) => `<tr role="row" data-key="${esc(id)}" class="cb-item${v[0] < CB_THIN ? ' is-thin' : ''}"><td role="cell" class="cb-place">${i + 1}</td><th role="rowheader" scope="row" class="cb-name"><span>${art(carrier ? 'unit' : 'weapon', id)}<b>${esc(carrier ? cbCraft(id) : cbWeapon(id))}</b>${carrier ? '' : cbGuide(cls)}${cbThinTag(v[0])}</span></th>
      ${cbValues(v, 'missiles', true, peaks, [], ctx)}${carrier ? `<td role="cell" class="cb-end"><button type="button" class="cb-out" data-cb-missile="${esc(r.id)}" data-cb-craft="${esc(id)}" aria-label="导出 ${esc(cbCraft(id))} 用 ${esc(cbWeapon(r.id))} 的图片" title="导出这种飞机的图片"></button></td>` : ''}</tr>`).join('')}</tbody></table></div></section>`;
}
const cbThinTag = n => n < CB_THIN ? '<small class="cb-thin">样本不足</small>' : '';
function cbSubsort(key, header = true) {
  cbSub.direction = header && key === cbSub.sort && cbSub.direction === 'desc' ? 'asc' : 'desc';
  cbSub.sort = key;
  cbShow(combatState.board, () => preserveView(() => renderCombat(cbLast)), { items: '.cb-item' });
}
const cbPresets = [['全量', cbFull.lo, cbFull.hi], ['顶喷', 41, 43], ['次顶', 38, 40], ['中段', 33, 37], ['12.0–15.3', 33, 43], ['12.0 以下', 0, 32]];
const cbRate = (a, n, d = 2) => n ? (a / n).toFixed(d) : '—';
const cbTime = ms => {
  if (!Number.isFinite(ms)) return '—';
  const s = Math.round(ms / 1000);
  return Math.floor(s / 60) + '分' + String(s % 60).padStart(2, '0') + '秒';
};
const cbCount = n => num(Math.round(n));
function cbCraft(id) {
  return vehicles[id]?.name || (id || '—').replaceAll('_', ' ').toUpperCase();
}
// An aircraft name leads to 怎么排这架飞机 on the home page.
function cbCraftHref(id, rank) {
  const v = vehicles?.[id];
  return v ? '#kobe?vehicle=' + encodeURIComponent(id) + (v.tiers?.includes(rank) ? '&rank=' + rank : '') : '';
}
function cbCraftLink(id, rank, label) {
  const href = cbCraftHref(id, rank);
  return href ? `<a class="cb-pilot cb-craft" href="${esc(href)}" title="怎么排 ${esc(label)}">${esc(label)}</a>` : esc(label);
}
function cbWeapon(id) { return window.KobeStaticAPI.cbWeapon(id); }
function cbSegments(key, items, label) {
  return `<div class="segments cb-${key}" role="group" aria-label="${label}">${Object.entries(items).map(([k, text]) =>
    `<button type="button" data-cb="${key}" data-val="${k}" aria-pressed="${String(combatState[key]) === k}">${text}</button>`).join('')}</div>`;
}
function cbSelect(key, options, label) {
  return `<select id="cb-${key}" aria-label="${label}" data-cb="${key}">${options.map(([k, text]) =>
    `<option value="${k}" ${String(combatState[key]) === String(k) ? 'selected' : ''}>${esc(text)}</option>`).join('')}</select>`;
}
function cbPilot(label, reference) {
  const params = new URLSearchParams({ q: label || '', ...reference });
  return `<a class="cb-pilot" href="./pilot.html?${esc(params)}">${esc(label || '—')}</a>`;
}
function pilotSearchHtml() {
  return `<form class="pilot-search" action="./pilot.html" role="search">
      <label for="pilot-quick">${icon('search')} 查飞行员档案</label>
      <input type="search" id="pilot-quick" name="q" value="${esc(pilotQuickValue)}" maxlength="128" autocomplete="off" placeholder="玩家昵称、联队标签或录像 ID" aria-expanded="false" aria-controls="pilot-options">
      <button type="submit">查询</button><div id="pilot-options" hidden class="pilot-options"></div>
    </form>`;
}

const cbIsHall = (board = combatState.board) => cbHalls.includes(board);
const cbRangeText = (s = combatState) => s.lo === 0 && s.hi === 43 ? '全部权重' : s.lo === s.hi ? br(s.lo) : br(s.lo) + '–' + br(s.hi);
function cbPeriodText(s = combatState) {
  if (s.period === 'all') return '全部时期';
  if (s.period === 'compare') return '同机跨期对比';
  const p = s.period === 'latest' ? cbLast?.periods?.at(-1) : cbLast?.periods?.find(x => String(x.since) === String(s.period));
  return p?.label || '最新时期';
}
// Conditions that differ from the default board: [state key, label]. Shown as removable chips.
function cbActive(s = combatState) {
  const list = [], hall = cbIsHall(s.board), unit = ' ' + cbUnit(s.board);
  if (String(s.era) !== cbDefaults.era) list.push(['era', '2.61 历史封存']);
  else if (s.period !== 'latest') list.push(['period', cbPeriodText(s)]);
  if (s.lo !== cbFull.lo || s.hi !== cbFull.hi) list.push(['range', '权重 ' + cbRangeText(s)]);
  if (s.window !== 'all') list.push(['window', '最近' + cbWindows[s.window]]);
  if (s.merge === '1' && s.board === 'aircraft') list.push(['merge', '合并同机体']);
  if (!hall && s.minimum !== 'auto') list.push(['minimum', s.minimum === '1' ? '不限样本' : '≥' + s.minimum + unit]);
  if (!hall && s.style === 'raw') list.push(['style', '按实测原值排序']);
  if (!hall && String(s.q || '').trim()) list.push(['q', '「' + s.q.trim() + '」']);
  return list;
}
function cbChips() {
  const s = combatState, list = cbActive(s);
  return list.map(([key, label]) => `<button type="button" class="cb-chip" data-cb="unset" data-val="${key}" aria-label="移除条件：${esc(label)}">${esc(label)}${icon('close')}</button>`).join('') +
    (list.length > 1 ? '<button type="button" class="cb-restore" data-cb="unset" data-val="">清除全部条件</button>' : '') +
    (isCombatNarrowed(s) ? '<button type="button" class="cb-restore" data-cb="restore" data-val="all" title="不限时期、权重、时间窗口和样本门槛">恢复全量</button>' : '');
}

const cbPresetsHtml = (s = combatState) => `<div class="cb-presets" role="group" aria-label="常用权重区间">${cbPresets.map(([name, lo, hi], i) => `<button type="button" data-cb="preset" data-val="${i}" aria-pressed="${s.lo === lo && s.hi === hi}" title="${br(lo)}–${br(hi)}">${name}</button>`).join('')}</div>`;
/** The tabs of 空战, with the events. The one board of 陆战 needs none. */
const cbTop = () => (onGroundBoard() ? '' : `<div class="cb-top">${cbSegments('board', cbBoards, '子榜切换')}${cbSourceSwitch()}</div>`);
function cbControls() {
  const s = combatState, ranks = Array.from({ length: 44 }, (_, i) => [i, br(i)]);
  const hall = cbIsHall(), unit = cbUnit(s.board);
  const periods = cbLast?.periods || [];
  const choices = periods.length ? [['latest', '最新 · ' + periods.at(-1)?.label],
    ...periods.slice(0, -1).reverse().map(p => [String(p.since), p.label]), ['all', '全部时期']]
    .concat(s.board === 'aircraft' ? [['compare', '同机跨期对比']] : []) : [[s.period, String(s.era) === '261' ? '全部时期' : '最新时期']];
  const options = s.board === 'missiles' ? [5, 10, 50, 100, 200, 500, 2000] : s.board === 'players' ? [5, 10, 20, 50, 100] : [5, 10, 30, 50, 100, 300, 1000];
  const folded = cbActive(s).filter(([k]) => ['window', 'merge', 'minimum', 'style'].includes(k)).length;
  const field = (name, body, cls = '') => `<div class="cb-f ${cls}"><span>${name}</span>${body}</div>`;
  return `${cbTop()}
    <div class="cb-controls" data-open="${cbMoreOpen}"><div class="cb-bar">
      ${field('时期', cbSelect('period', choices, '按权重变化'), 'cb-f-period')}
      ${field('版本', cbSelect('era', [[263, '2.63 现役'], [261, '2.61 封存']], '游戏版本'), 'cb-f-era')}
      ${field('权重', `${cbSelect('lo', ranks, '最低权重')}<span>至</span>${cbSelect('hi', ranks, '最高权重')}`, 'cb-f-range')}
      ${cbPresetsHtml()}
      <button type="button" class="cb-more-btn" data-cb-more aria-expanded="${cbMoreOpen}" aria-controls="cb-more">${icon('filter')}更多筛选${folded ? ` <b>${folded}</b>` : ''}</button>
    </div>
    <div class="cb-morebox" id="cb-more"${cbMoreOpen ? '' : ' hidden'}>
      ${field('时间窗口', cbSegments('window', cbWindows, '统计窗口'))}
      ${hall ? '' : field('最低样本', cbSelect('minimum', [['auto', s.minimum === 'auto' && cbLast?.threshold ? '自动 ≥' + cbLast.threshold + unit : '自动适应'], ['1', '不限门槛'], ...options.map(n => [n, '≥' + n + unit])], '最低样本门槛'))}
      ${hall || s.period === 'compare' ? '' : field('排序依据', cbSegments('style', { robust: '稳健排序', raw: '实测原值' }, '排序方式'))}
      ${s.board === 'aircraft' && s.period !== 'compare' ? field('同机不同权重', cbSegments('merge', { '0': '分开算', '1': '合并' }, '实际权重')) : ''}
      ${s.board === 'aircraft' && periods.length ? `<button type="button" class="outline" data-cb="period" data-val="${s.period === 'compare' ? 'latest' : 'compare'}" aria-pressed="${s.period === 'compare'}">同机跨期对比</button>` : ''}
      <small>分期统计排除权重冲突的局，全部时期保留原始样本。稳健排序让小样本向平均值靠拢，表中显示的仍是实测值。</small>
    </div></div>`;
}

function cbPace(d) {
  const [matches, spawned, fired, evaded, duration, alive] = d.room;
  const [n, , , , , , f, e, ms] = d.seat;
  const card = (title, val, unit, bottom, extra) => `<article><h3>${title}</h3><strong>${val}</strong> <span>${unit}</span>
    <div>${bottom}</div><small>${extra}</small></article>`;
  return `<h2 class="cb-h2">每局平均 <small>${esc(cbRangeText())} · ${num(matches)} 局</small></h2><div class="panel cb-pace">
    ${card('导弹发射', cbRate(fired, matches, 1), '发 / 局', `房间人均 <b>${cbRate(fired, spawned)}</b> 发`, `区间机型人均 ${cbRate(f, n)} 发`)}
    ${card('导弹规避', cbRate(evaded, matches, 1), '次 / 局', `房间人均 <b>${cbRate(evaded, spawned)}</b> 次`, `区间机型人均 ${cbRate(e, n)} 次`)}
    ${card('存活时长', cbTime(ms / n), '人均', `整局 <b>${cbTime(duration / matches)}</b><span class="room-life"> · 房间人均 ${cbTime(alive / spawned)}</span>`, `全员累计 <span>${cbTime(alive / matches)}</span>`)}
    </div>`;
}
function cbRecordStrip(d) {
  const ids = Object.keys(d.by_missile || {}).sort((a, b) => cbWeapon(a).localeCompare(cbWeapon(b), 'zh-CN', { numeric: true }));
  if (!ids.includes(combatState.record)) combatState.record = 'all';
  const pair = d.by_missile?.[combatState.record];
  const options = [['all', '全部导弹'], ...ids.map(id => [id, cbWeapon(id)])];
  return `<div class="cb-record-head"><h2 class="cb-h2">最远击杀纪录</h2>
    <label>导弹型号 ${cbSelect('record', options, '最远击杀记录导弹型号')}</label></div>
    <div class="cb-records">${[0, 1].map(path => cbRecord(pair ? [pair[path]] : d.records[path], path, pair ? combatState.record : '')).join('')}</div>`;
}
function cbRecord(list, path, mid = '', inline = false) {
  const title = path ? '导弹飞行路程最远' : '发射距离最远', H = inline ? 'h4' : 'h3';
  const distance = r => (path ? r.missile_travel_km : r.launch_distance_km).toFixed(2);
  const other = r => `${path ? '发射距离' : '飞行路程'} ${(path ? r.launch_distance_km : r.missile_travel_km).toFixed(2)} km · 飞行 ${r.flight_time_s.toFixed(1)} 秒`;
  const leg = (kind, id, text) => `<span class="cb-leg">${art(kind, id)}${text}</span>`;
  const route = r => `${leg('unit', r.launcher_craft, `${esc(cbCraft(r.launcher_craft))} (${br(r.launcher_rank)})`)} <i>→</i> ${leg('weapon', r.missile_id, esc(cbWeapon(r.missile_id)))} <i>→</i> ${leg('unit', r.victim_craft, `${esc(cbCraft(r.victim_craft))} (${br(r.victim_rank)})`)}`;
  const pilots = r => '<span class="cb-duel"><span>发射 <b>' + cbPilot(r.launcher_game_id, { sid: r.session_id, craft: r.launcher_craft }) + '</b></span><span>被击落 <b>' + cbPilot(r.victim_game_id, { sid: r.session_id, craft: r.victim_craft }) + '</b></span></span>';
  const place = r => `${esc(cbMap(r.map_name))} · ${esc(formatStamp(r.start_time))}`;
  const top = list[0];
  if (!top) return `<article class="panel cb-record${inline ? ' cb-type-card' : ''}"><${H}>${title}</${H}><p>当前区间暂无通过轨迹校验的记录</p></article>`;
  const link = (v, i) => `<span class="cb-replay"><button type="button" data-view-record="${path}-${i}" data-record-type="${esc(mid)}">当局战绩表</button>${cbDownload(v.game)}</span>`;
  const item = (r, i) => `<div class="cb-distance"><strong>${distance(r)} <em data-swap>km</em></strong>${pilots(r)}</div>
    <p>${route(r)}</p><div class="cb-where"><small>${other(r)}</small><small>${place(r)}</small></div>
    <div class="cb-record-foot"><small>录像 ID <code>${esc(r.session_id)}</code></small>${link(r, i)}</div>`;
  return `<article class="panel cb-record${inline ? ' cb-type-card' : ''}"><${H}>${title}</${H}>${item(top, 0)}
    ${!inline && list.length > 1 ? `<details data-details="record-${path}"><summary>第 2–${list.length} 名 ${icon('down')}</summary>
    <ol>${list.slice(1).map((v, i) => `<li>${item(v, i + 1)}</li>`).join('')}</ol></details>` : ''}</article>`;
}
const cbMap = name => String(name || '').replace(/^\[[^\]]*\] */, '') || '未知地图';

function cbBreakdown(r, board) {
  const [n, k, d, dp, w, l, f, e, t] = r.v, m = board === 'missiles', player = board === 'players';
  const mass = r.v[10] ?? n;
  // v[3]: launches whose replay names the missile; v[5] / v[7] / v[9]: launches, hits and flights with a known distance.
  const sure = mass - dp < .5 ? '型号都由录像直接写明。' : `录像直接写明型号的占 ${pct(dp / mass)}，其余 ${pct(1 - dp / mass)} 按飞机能挂什么推算。`;
  const summary = m ? `<div class="cb-fact-text"><p><span>发射 <b>${cbCount(n)}</b> 发</span><span>打中 <b>${cbCount(k)}</b> 发</span><span>打下 <b>${cbCount(d)}</b> 架</span></p>
    <small>${sure}距离只算测得到的：发射 ${cbCount(r.v[5] || 0)} 发，打中 ${cbCount(r.v[7] || 0)} 发，飞行路程 ${cbCount(r.v[9] || 0)} 发。</small></div>
    <button type="button" class="cb-share" data-cb-missile="${esc(r.id)}" aria-label="导出 ${esc(cbWeapon(r.id))} 的图片">导出图片</button>` :
    `<span>纯对位 K/D <b>${cbRate(k, Math.max(1, dp))}</b> (${num(k)} / ${num(dp)})</span>
    <span>玩家击杀 / 总死亡 <b>${num(k)} / ${num(d)}</b></span><span>胜 / 负 / 平 <b>${num(w)} / ${num(l)} / ${num(n - w - l)}</b></span>
    <span>每局发射 <b>${cbRate(f, n)}</b> 发</span><span>每局规避 <b>${cbRate(e, n)}</b> 次</span><span>平均存活 <b>${cbTime(t / n)}</b></span>`;
  const href = board === 'aircraft' ? cbCraftHref(r.id, r.rank) : '';
  const lead = href ? `<a class="outline cb-go" href="${esc(href)}">怎么排 ${esc(cbCraft(r.id))}${icon('right')}</a>` :
    player && r.name ? `<a class="outline cb-go" href="./pilot.html?${esc(new URLSearchParams({ q: r.name, era: combatState.era, slot: r.id }))}">飞行员档案${icon('right')}</a>` : '';
  const crafts = player ? `<table class="cb-mini"><thead><tr><th scope="col">机型</th><th scope="col">局数</th><th scope="col">K/D</th><th scope="col">KR</th><th scope="col">胜率</th></tr></thead><tbody>${r.parts.map(([id, a, b, c, , wins, losses]) =>
    `<tr${a < CB_THIN ? ' class="is-thin"' : ''}><th scope="row">${art('unit', id)}${cbCraftLink(id, null, cbCraft(id))}${cbThinTag(a)}</th><td>${num(a)}</td><td>${cbRate(b, Math.max(1, c))}</td><td>${cbRate(b, a)}</td><td>${pct(wins / Math.max(1, wins + losses))}</td></tr>`).join('')}</tbody></table>` : '';
  const records = m ? `<h3>${esc(cbWeapon(r.id))} 最远击杀纪录</h3><section class="cb-records cb-type-records" aria-label="该型导弹最远击杀纪录">
    ${[0, 1].map(i => cbRecord(r.best?.[i] ? [r.best[i]] : [], i, r.id, true)).join('')}</section>` : '';
  return `<div class="cb-detail"><div class="cb-facts">${player ? '' : art(m ? 'weapon' : 'unit', r.id, 'art-lead')}${summary}${lead}</div>${player ? '<h3>使用机型</h3>' + crafts : cbSubtable(r, m)}${records}</div>`;
}

// ── Rows ── one <tbody class="cb-row"> per entry: the data row plus, once opened, its detail row.
const cbRowKey = (r, board = combatState.board) => cbIsHall(board) ? r.id + '@' + r.index : r.id + '@' + r.rank;
const cbOpenButton = label => `<td role="cell" class="cb-end"><button type="button" class="cb-open" data-cb-open aria-expanded="false" aria-label="${esc(label)} 的明细">${icon('down')}</button></td>`;
function cbRow(r, i, board, ctx, above) {
  const m = board === 'missiles', player = board === 'players', s = combatState;
  const vehicle = vehicles[r.id], title = m ? cbWeapon(r.id) : player ? (r.name || '—') : cbCraft(r.id);
  const split = s.merge === '0', dynamicBr = split && dynamic[r.id] && vehicle && r.rank < Math.max(...vehicle.tiers);
  const badgeHtml = m ? cbGuide(r.cls) : player ? cbHidden.players.has('craft') ? '' :
    `<small>${r.parts.slice(0, 2).map(x => esc(cbCraft(x[0]).split(' ')[0])).join(' · ')}</small>` :
    `<small class="cb-rank ${dynamicBr ? 'dynamic' : ''}">${split ? br(r.rank) + (dynamicBr ? ' 动态' : '') : '合并'}</small>`;
  const mine = cbStat(r.v, s.sort), other = above && cbStat(above.v, s.sort);
  const tie = mine && other && cbSame(mine, other);
  const thin = r.v[0] < CB_THIN;
  return `<tbody role="rowgroup" class="cb-row${thin ? ' is-thin' : ''}" data-details="${esc(cbRowKey(r, board))}"><tr role="row">
      <td role="cell" class="cb-place">${i}${tie ? '<i class="cb-tie" title="与上一名的差距在误差内" aria-hidden="true">≈</i><span class="cb-sr">，与上一名的差距在误差内</span>' : ''}</td>
      <th role="rowheader" scope="row" class="cb-name"><span>${player ? art('unit', r.parts[0]?.[0]) : art(m ? 'weapon' : 'unit', r.id)}${!m && !player && vehicle ? flag(vehicle.nation) : ''}<b>${player ? cbPilot(title, { era: s.era, slot: r.id }) : m ? esc(title) : cbCraftLink(r.id, split ? r.rank : null, title)}</b>${badgeHtml}${cbThinTag(r.v[0])}</span></th>
      ${cbValues(r.v, board, false, [r.maxLaunchKm, r.maxTravelKm], r.best, ctx)}${cbOpenButton(title)}</tr></tbody>`;
}
function cbResult(team, winner) {
  return !winner ? '平局' : team === winner ? '胜利' : '失败';
}
const WTCB_TAG_BASE = 100000;
function wtcbShardUrl(sid, shard) { return window.KobeStaticAPI.wtcbShardUrl(sid, shard); }
// One primary action per match (网页回放); the rest sits in the 更多 menu.
function cbDownload(r) {
  if (!r || !r.tag || !Number.isInteger(r.tag) || r.tag <= 0 || !/^[a-f0-9]{16}$/.test(r.id)) {
    return '<small class="cb-pending">云端准备中</small>';
  }
  if (r.tag > WTCB_TAG_BASE) {
    const wtcbUrl = wtcbShardUrl(r.id, r.tag - WTCB_TAG_BASE);
    return `<span class="cb-dl-group">${getWtcb()?.viewerLinkHtml?.(wtcbUrl, r.id) || ''}<details class="cb-more"><summary aria-label="更多录像操作">更多</summary><div><button type="button" class="cb-download cb-wtcb-online" data-wtcb-online="${esc(wtcbUrl)}" data-sid="${r.id}">在线转 Tacview</button><a class="cb-wtcb-raw" href="${esc(wtcbUrl)}" data-wtcb-dl="${esc(wtcbUrl)}" data-sid="${r.id}" download="${r.id}.wtcb" rel="noopener noreferrer">下载 .wtcb</a><button type="button" class="ui-mi" data-copy-sid="${r.id}">复制录像 ID</button></div></details></span>`;
  }
  return `<a class="cb-download cb-legacy-acmi" href="https://github.com/SuzumiyaHaruhi719/wt-air-rb-kobe-web/releases/download/tacview-acmi-v${r.tag}/${r.id}.zip.acmi" download rel="noopener noreferrer">.zip.acmi</a>`;
}
// 发射与击杀明细: only matches with a public .wtcb can be unfolded (the replay is decoded in the browser).
function cbFireSource(r) {
  const ok = /^[a-f0-9]{16}$/.test(r?.id || '') && Number.isInteger(r?.tag);
  if (ok && r.tag > WTCB_TAG_BASE) return { url: wtcbShardUrl(r.id, r.tag - WTCB_TAG_BASE) };
  if (ok && r.tag > 0) return { reason: '这局只有旧版 .zip.acmi 录像，存放在 GitHub Release，浏览器不能直接读取' };
  return { reason: '这局的 .wtcb 录像还在云端准备中' };
}
// The first line of every opened match: what it is and the way to War Thunder's own replay page.
const cbOfficial = sid => getChrome()?.ui?.officialReplayHtml?.(sid) || '';
const cbHeads = new Map(); // the match behind each 导出长图 button
const cbBoardHead = r => {
  const key = r.id + '@' + (r.index ?? '');
  cbHeads.set(key, r);
  return `<div class="cb-board-head"><h3>当局战绩 <small>录像 ID <code>${esc(r.id)}</code></small></h3><div><button type="button" class="cb-share" data-cb-share="${esc(key)}">导出长图</button>${cbOfficial(r.id)}</div></div>`;
};
// 导出长图 for an opened match: share-card.js draws it, with the row's pilot first; the dialog offers everybody else.
let cbShareCard = null;
async function cbShare(button) {
  const r = cbHeads.get(button.dataset.cbShare);
  if (!r || button.getAttribute('aria-busy')) return;
  button.setAttribute('aria-busy', 'true');
  try {
    cbShareCard ||= import('./share-card.js?v=ia-7');
    const card = await cbShareCard.catch(() => { cbShareCard = null; throw Error('长图功能没能载入，检查网络后再点一次'); });
    if (r.loadPlayers) await r.loadPlayers();
    card.openShare(cbShareSource(r, card.boardBook), { kind: 'match', id: r.index || 0, from: button });
  } catch (err) {
    toast(err.message);
  } finally {
    button.removeAttribute('aria-busy');
  }
}
function cbShareSource(r, book) {
  const stamp = (ts, more) => getChrome().formatTime(ts, { tz: state.tz, separator: '/', ...more });
  const people = r.players.map(([label, id, rank, side, k, ground, ai, sea, d, score, ms, f, e]) => (
    { name: label.replace(/^\[[^\]]*\] */, ''), tag: /^\[([^\]]*)\]/.exec(label)?.[1] || '', id, craftName: cbCraft(id), rank, side, k, ground, ai, sea, d, score, ms, f, e }));
  // Portrait and earlier nicknames are in the pilot's own file. The image does without them if it cannot be read.
  const profile = async seat => {
    const dir = await (await loadPilotSearchModule()).split?.(), game = dir && await dir.need.sid(r.id);
    if (!game) return {};
    const uid = (await dir.board(game)).find(p => dir.names[p[0]] === people[seat].name)?.[0];
    if (uid === undefined) return {};
    await dir.need.pilot(dir.keys[uid]);
    // Players shot down per match in the pilot's other matches of that version: [matches, mean]
    const usual = Promise.resolve(dir.history?.(uid)).then(past => { const list = past.history.filter(x => x.era === Number(combatState.era) && x.sid !== r.id); return [list.length, list.reduce((n, x) => n + x.k, 0) / (list.length || 1)]; }).catch(() => null);
    return { avatar: dir.db.overrides[dir.keys[uid]]?.avatar, names: dir.aliases[uid], usual };
  };
  return {
    book, people, br, num, MULTI_KILL: CB_MULTI, source: cbFireSource(r), g: { sid: r.id, map: r.map, ts: r.ts, duration: r.duration, winner: r.winner, era: Number(combatState.era) },
    clock: ms => (ms == null ? '—' : Math.floor(ms / 60000) + ':' + String(Math.floor(ms / 1000) % 60).padStart(2, '0')),
    date: ts => stamp(ts), shortDate: ts => stamp(ts, { withYear: false, withZone: false }), mapParts: map => ({ name: cbMap(map) }), eraLabel: era => '2.' + String(era).slice(1),
    async person(seat) {
      const { avatar, usual, names = [] } = await profile(seat).catch(() => ({})), { name, tag } = people[seat];
      return { name, tag, usual, names: [name, ...names], avatar: `./avatars/${/^[\w-]+$/.test(avatar || '') ? avatar : 'cardicon_default'}.webp`, title: '' };
    },
  };
}
// 导出长图 for the board on screen: share-rank.js asks for as many pages as the image needs and draws them.
let cbRankCard = null, cbMissileCard = null;
async function cbRank(button) {
  if (button.getAttribute('aria-busy')) return;
  button.setAttribute('aria-busy', 'true');
  try {
    const kind = 'topShare' in button.dataset ? 'top' : 'gqShare' in button.dataset ? 'gq' : mode === 'kobe' ? 'queue' : kdBoard();
    if (kind) return await (await import('./share-kd.js?v=ia-10').catch(() => { throw Error('长图功能没能载入，检查网络后再点一次'); })).openKdRank(kdRankSource(kind), button);
    cbRankCard ||= import('./share-rank.js?v=ia-10');
    const card = await cbRankCard.catch(() => { cbRankCard = null; throw Error('长图功能没能载入，检查网络后再点一次'); });
    await card.openRank(cbRankSource(), button);
  } catch (err) {
    toast(err.message);
  } finally {
    button.removeAttribute('aria-busy');
  }
}
/** The battle ratings an aircraft is flown at inside the chosen range. */
const cbSpan = ({ lo, hi }) => id => {
  const all = (vehicles[id]?.tiers || []).filter(rank => rank >= Number(lo) && rank <= Number(hi));
  return all.length ? [...new Set([Math.min(...all), Math.max(...all)])].map(br).join('–') : '';
};
// 导出图片 for one opened missile: the same filters, columns and order as the page has now (share-missile.js).
async function cbMissile(button) {
  if (button.getAttribute('aria-busy')) return;
  button.setAttribute('aria-busy', 'true');
  try {
    cbMissileCard ||= import('./share-missile.js?v=ia-10');
    const card = await cbMissileCard.catch(() => { cbMissileCard = null; throw Error('长图功能没能载入，检查网络后再点一次'); });
    await card.openMissile({ ...cbRankSource(), mid: button.dataset.cbMissile, missile: card.fromBoard, pct, ui: getChrome()?.ui, carriers: cbParts,
      only: button.dataset.cbCraft, span: cbSpan(combatState),
      columns: { keys: cbVisible('missiles', true).map(([key]) => key), sort: cbSub.sort, direction: cbSub.direction } }, button);
  } catch (err) {
    toast(err.message);
  } finally {
    button.removeAttribute('aria-busy');
  }
}
const kdRankSource = kind => ({ kind, queue: kind === 'queue' ? kd.queueNow() : kind === 'gq' ? (lqOn() ? lq : gq).queueNow() : kind === 'top' ? topBoard.exportNow() : null, state: { ...combatState }, kd, defaults: cbDefaults, nation: nationInfo, flag, range: cbRangeText, stamp: ts => formatStamp(ts) });
function cbRankSource() {
  const now = { ...combatState }, text = html => html.replace('&lt;', '<');
  return {
    board: now.board, defaults: cbDefaults, presets: cbPresets.filter(([, , hi]) => hi >= 33), top: cbFull.hi, THIN: CB_THIN, num, br, craft: cbCraft, weapon: cbWeapon, map: cbMap, result: cbResult, time: cbTime,
    stamp: ts => formatStamp(ts), when: ts => formatStamp(ts, false), range: cbRangeText, period: cbPeriodText,
    state: board => cbOnBoard(now, board),
    load: s => api('combat?' + cbParams(s)),
    figures: (r, board) => Object.fromEntries(Object.entries(cbFigures(r.v, board === 'missiles', [r.maxLaunchKm, r.maxTravelKm])).map(([k, v]) => [k, text(String(v))])),
    score: (r, key) => key in r ? r[key] ?? 0 : window.KobeStaticAPI.combatScore(r.v, [], key, now.style === 'robust', true) ?? 0,
    size: (r, key) => key in r ? r[key] ?? 0 : window.KobeStaticAPI.combatScore(r.v, [], key, false, r.v.length > 9) ?? 0,
    same: (a, b, key) => { const x = cbStat(a, key), y = cbStat(b, key); return !!x && !!y && cbSame(x, y); },
  };
}
// 多杀: five or more real players shot down by one pilot in one match. Marked only among rows that differ.
const CB_MULTI = 5;
// The slot takes the height of the finished scoreboard (--seats rows) before anything is loaded.
const cbSlot = r => {
  const seats = r.players?.length || 32; // record matches carry no roster until it is loaded
  return `<div class="cb-detail cb-board-slot" style="--team:${Math.ceil(seats / 2)};--seats:${seats}">${cbBoardHead(r)}<p role="status">正在载入当局战绩…</p><i class="cb-board-wait" aria-hidden="true"></i></div>`;
};
function cbScoreboard(r) {
  if (r.loadPlayers) return cbSlot(r);
  const fire = getWtcb()?.fireToggleHtml ? cbFireSource(r) : {};
  // Key columns (对空 / 死亡 / 发射 / 规避 / 得分) keep full ink; the rest is quiet, and zeros quieter.
  const cols = [['对空', 4, 1], ['对地', 5], ['对空 AI', 6], ['对海', 7], ['死亡', 8, 1], ['发射', 11, 1], ['规避', 12, 1], ['得分', 9, 1]];
  const team = id => {
    const rows = r.players.map((person, k) => [person, k]).filter(([s]) => s[3] === id).sort(([a], [b]) => b[9] - a[9]);
    return `<section class="cb-team" aria-label="队伍 ${id}"><h4>队伍 ${id} <span>${cbResult(id, r.winner)} · ${rows.length} 人</span></h4>
      <table><thead><tr><th scope="col">玩家 ID / 机型</th>${cols.map(([name, , key]) => `<th scope="col"${key ? '' : ' class="cb-minor"'}>${name}</th>`).join('')}</tr></thead>
      <tbody>${rows.map(([s, k]) => {
        const extra = cols.filter(([, i, key]) => !key && s[i]).map(([name, i]) => name + ' ' + s[i]).join(' · ');
        return `<tr ${k === r.index ? 'class="cb-star"' : ''}><td${fire.url ? ' class="fl-host"' : ''}>${cbPilot(s[0], { sid: r.id, seat: k })}<small>${esc(cbCraft(s[1]))} · ${s[2] ? br(s[2]) : '—'}${s[4] >= CB_MULTI ? ' · <b class="cb-multi-word">多杀</b>' : ''}</small>${extra ? `<small class="cb-extra">${extra}</small>` : ''}${fire.url ? getWtcb().fireToggleHtml(s[0]) : ''}${art('unit', s[1])}</td>
        ${cols.map(([, i, key]) => `<td class="${key ? 'cb-key' : 'cb-minor'}${s[i] ? '' : ' cb-zero'}">${i === 4 && s[4] >= CB_MULTI ? `<b class="cb-multi">${s[4]}</b>` : s[i] ?? '—'}</td>`).join('')}</tr>`;
      }).join('')}</tbody></table></section>`;
  };
  return `<div class="cb-detail">${cbBoardHead(r)}
    ${fire.reason ? getWtcb().fireOffHtml(fire.reason) : ''}
    <div class="cb-scores"${fire.url ? getWtcb().fireScopeAttrs(fire.url, r.id) : ''}>${team(1)}${team(2)}</div></div>`;
}
function cbLoadBoard(slot, r) {
  if (!slot || !r) return Promise.resolve();
  if (slot._loadPromise) return slot._loadPromise;
  slot.dataset.loading = '1';
  const task = (async () => {
    try {
      if (r.loadPlayers) await r.loadPlayers();
      const cell = slot.closest('td'), fill = () => { slot.outerHTML = cbScoreboard(r); };
      if (!slot.isConnected) return;
      if (cell && uiKit()?.grow) uiKit().grow(cell, fill);
      else fill();
    } catch (e) {
      delete slot.dataset.loading;
      delete slot._loadPromise;
      if (slot.isConnected) {
        slot.innerHTML = `${cbBoardHead(r)}${esc(e.message)} <button type="button" class="outline" data-retry-board>重新加载</button>`;
        slot.querySelector('[data-retry-board]')?.addEventListener('click', () => cbLoadBoard(slot, r), { once: true });
      }
    }
  })();
  slot._loadPromise = task;
  return task;
}
// Open or close one entry. The detail row is built on first use, so a closed board stays light.
function cbSetOpen(row, open) {
  const btn = row?.querySelector('[data-cb-open]'), data = row?.querySelector(':scope > tr');
  const r = cbLast?.rows.find(x => cbRowKey(x) === row?.dataset.details);
  if (!btn || !r) return Promise.resolve();
  row.classList.toggle('is-open', open);
  btn.setAttribute('aria-expanded', String(open));
  let detail = row.querySelector(':scope > .cb-detail-row');
  if (detail) detail.hidden = !open;
  if (!open || detail) return Promise.resolve();
  const hall = cbIsHall();
  data.insertAdjacentHTML('afterend', `<tr role="row" class="cb-detail-row"><td role="cell" colspan="${data.cells.length}">${hall ? cbScoreboard(r) : cbBreakdown(r, combatState.board)}</td></tr>`);
  detail = data.nextElementSibling;
  return hall ? cbLoadBoard(detail.querySelector('.cb-board-slot'), r) : Promise.resolve();
}
const cbOpenKeys = () => [...(byId('combat-view')?.querySelectorAll('.cb-row.is-open') || [])].map(row => row.dataset.details);
function cbRemember(r) {
  const p = r?.players?.[r.index];
  if (p) getChrome()?.ui?.remember(`${cbMap(r.map)} · ${p[0]}`, './pilot.html?q=' + r.id, '对局');
}

function cbHallHead(board) {
  const ai = board === 'ai', main = board === 'launches' ? '发射合计' : ai ? '对空 AI' : '对空玩家';
  const cols = board === 'launches' ? [['队伍 1'], ['队伍 2'], ['对空玩家'], ['房间权重']] : [['死亡'], [ai ? '对空玩家' : '对空 AI'], ['对地'], ['对海'], ['得分']];
  return `<thead role="rowgroup"><tr role="row" class="cb-columns"><th role="columnheader" scope="col" class="cb-place">#</th><th role="columnheader" scope="col" class="cb-name">${board === 'launches' ? '发射最多的玩家' : '玩家 / 机型'}</th>
    <th role="columnheader" scope="col" class="is-sorted" aria-sort="descending"><i aria-hidden="true">↓</i> ${main}</th>${cols.map(([name]) => `<th role="columnheader" scope="col">${name}</th>`).join('')}
    <th role="columnheader" scope="col" class="cb-location">${board === 'launches' ? '地图 / 时长' : '结果 / 地图'}</th><th role="columnheader" scope="col" class="cb-when" title="${esc(tzLabel())}">开局</th><th role="columnheader" scope="col" class="cb-act">录像</th><th role="columnheader" scope="col" class="cb-end"><span class="cb-sr">当局战绩</span></th></tr></thead>`;
}
const cbMulti = n => `<b class="cb-multi">${n}</b> <span class="cb-multi-word">多杀</span>`;
function cbHallRow(r, i, { cls = '', person, main, unit, cells, where }) {
  const p = r.players[r.index];
  return `<tbody role="rowgroup" class="cb-row cb-match ${cls}" data-details="${esc(cbRowKey(r))}"><tr role="row"><td role="cell" class="cb-place">${i}</td>
      <th role="rowheader" scope="row" class="cb-person">${art('unit', p[1])}<b>${cbPilot(p[0], { sid: r.id, seat: r.index })}</b><small>${person}</small></th>
      <td role="cell" class="cb-kills">${/^</.test(main) ? main : `<b>${main}</b>`}<small>${unit}</small></td>
      ${cells.map(([name, v]) => `<td role="cell" class="cb-other${v === 0 ? ' cb-zero' : ''}"><small>${name}</small>${v}</td>`).join('')}
      <td role="cell" class="cb-location">${where}<small>${cbTime(r.duration)}</small></td>
      <td role="cell" class="cb-when">${esc(formatStamp(r.ts, false))}</td>
      <td role="cell" class="cb-act">${cbDownload(r)}</td>${cbOpenButton(p[0] + ' 这局')}</tr></tbody>`;
}
function cbLaunchMatch(r, i) {
  const p = r.players[r.index];
  return cbHallRow(r, i, { cls: 'cb-launch-match', person: `${esc(cbCraft(p[1]))} · ${p[11]} 发`, main: num(r.total_launches), unit: '发',
    cells: [['队伍 1', r.team_launches[0]], ['队伍 2', r.team_launches[1]], ['对空玩家', r.total_kills], ['房间', br(r.rank)]], where: esc(cbMap(r.map)) });
}
function cbMatch(r, i, ai, mark) {
  const p = r.players[r.index], kills = mark && p[4] >= CB_MULTI ? cbMulti(p[4]) : p[4];
  return cbHallRow(r, i, { person: `${esc(cbCraft(p[1]))} · ${br(p[2])}`, main: ai ? p[6] : kills, unit: ai ? '架 AI' : '架',
    cells: [['死亡', p[8]], [ai ? '对空' : 'AI', ai ? kills : p[6]], ['对地', p[5]], ['对海', p[7]], ['得分', num(p[9])]],
    where: `${cbResult(p[3], r.winner)} · ${esc(cbMap(r.map))}` });
}
function cbPager(page, pages, at = '') {
  const btn = (dest, name, code) => `<button class="outline" type="button" data-cb="page" data-val="${dest}" data-pager="${code}" ${dest === page ? 'disabled' : ''}>${name}</button>`;
  return `<form class="cb-pager" aria-label="排行榜分页${at}">${btn(0, '首页', 'first')}${btn(Math.max(0, page - 1), '上一页', 'prev')}
    <label><input aria-label="跳转页码" type="number" inputmode="numeric" min="1" max="${pages}" required value="${page + 1}"><span> / ${pages}</span></label>
    <button class="outline" type="submit">跳转</button>
    ${btn(Math.min(pages - 1, page + 1), '下一页', 'next')}${btn(pages - 1, '末页', 'last')}</form>`;
}
function cbTableTitleCount(d) {
  const s = combatState, m = s.board === 'missiles';
  const unit = cbUnit(combatState.board);
  return `${cbBoards[s.board]} <small><span data-swap>${num(d.total)}</span> 项${cbIsHall() || s.minimum === '1' ? '' : ' · ≥' + d.threshold + ' ' + unit}</small>`;
}
function cbTableRowsHtml(d) {
  const s = combatState, whole = s.board === 'launches', hall = cbIsHall();
  const page = d.page, pages = Math.ceil(d.total / 25);
  const empty = whole ? '当前区间暂无空空导弹发射记录' : hall ? '当前区间暂无单局击杀记录'
    : String(s.q || '').trim() ? `未找到匹配「${esc(s.q.trim())}」的记录。可清空筛选词或降低样本门槛。`
    : '当前筛选下没有达到门槛的记录。可降低最低样本或扩大统计窗口。';
  if (s.period === 'compare') {
    return `<p class="hint cb-hint">按机型合计排序和筛选，每行单独计算。未采样的档位不展示。</p>
      <div class="table-wrap"><table class="br-comparison"><thead><tr><th>机型</th><th>分房时期</th><th>实际 BR</th><th>人次</th><th>胜率</th><th>K/D</th><th>KR</th><th>击杀 / 死亡</th><th>每局发射</th><th>平均存活</th></tr></thead>
      ${d.rows.map(r=>`<tbody>${r.breakdown.map(([i,rank,n,k,deaths,dp,w,l,f,e,t],j)=>
        `<tr>${j ? '' : '<th rowspan="'+r.breakdown.length+'">'+art('unit', r.id)+esc(cbCraft(r.id))+'</th>'}
        <td>${esc(d.periods[i].label)}</td><td><b>${br(rank)}</b></td><td>${num(n)}</td><td>${w+l?pct(w/(w+l)):'—'}</td>
        <td>${cbRate(k,Math.max(1,deaths))}</td><td>${cbRate(k,n)}</td><td>${num(k)} / ${num(deaths)}</td><td>${cbRate(f,n)}</td><td>${cbTime(t/n)}</td></tr>`).join('')}</tbody>`).join('')}</table></div>
      ${d.rows.length ? '' : '<div class="empty">'+empty+'</div>'}${pages > 1 ? cbPager(page, pages) : ''}`;
  }
  if (!d.rows.length) return `<div class="empty">${empty}</div>`;
  const ctx = hall ? null : cbContext(d.rows.map(r => r.v), s.board, d);
  const wide = !hall && cbVisible(s.board).length > 6;
  const note = hall ? '' : cbLegend(d);
  const multi = hall && !whole ? d.rows.filter(r => r.players[r.index][4] >= CB_MULTI).length : 0, mixed = multi > 0 && multi < d.rows.length;
  return `<div class="cb-scroll${wide ? ' is-wide' : ''}"${wide ? ' tabindex="0" role="region" aria-label="排名表，可横向滚动"' : ''}><table class="cb-tbl cb-${hall ? 'hall' : s.board}" role="table" aria-label="${cbBoards[s.board]}">
    ${hall ? cbHallHead(s.board) : cbHeaders(s.board, false, ctx)}
    ${d.rows.map((r, i) => whole ? cbLaunchMatch(r, page * 25 + i + 1) : hall ? cbMatch(r, page * 25 + i + 1, s.board === 'ai', mixed) : cbRow(r, page * 25 + i + 1, s.board, ctx, d.rows[i - 1])).join('')}</table></div>
    ${pages > 1 ? cbPager(page, pages) : ''}${note}`;
}
function cbLegend(d) {
  const base = combatState.board === 'missiles' ? '' : `，竖线是当前筛选的平均值（K/D ${cbBase(d, 'kd').toFixed(2)}，胜率 ${pct(cbBase(d, 'wr'))}）`;
  return `<p class="cb-legend">横条是 95% 区间${base}。≈ 表示与上一名的差距在误差内，名次可视为并列。</p>`;
}
function cbTable(d) {
  const s = combatState, hall = cbIsHall(), metric = s.board === 'missiles' ? cbMissiles : cbMetrics;
  const mode2 = hall ? '' : cbColsMode(s.board);
  const tools = hall ? `<small class="cb-rule">${s.board === 'launches' ? '两队真人发射合计，同数先比对空玩家击杀，再比用时短' : s.board === 'pvp' ? '只计敌方真人，同数先比死亡少，再比得分高、存活久' : '只计敌方 AI 飞机，同数先比死亡少，再比得分高、存活久'}</small>` : `
      <input type="search" id="cb-filter" class="cb-filter" value="${esc(s.q)}" placeholder="${{ aircraft: '筛选机型、国家', missiles: '筛选导弹', players: '筛选玩家' }[s.board]}" aria-label="筛选当前排行榜" autocomplete="off" spellcheck="false">
      ${s.period === 'compare' ? '' : `<div class="segments cb-cols" role="group" aria-label="显示列"><button type="button" data-cb-cols="common" aria-pressed="${mode2 === 'common'}">常用</button><button type="button" data-cb-cols="all" aria-pressed="${mode2 === 'all'}">全部</button></div>${cbPicker(s.board, 'main')}`}
      <span class="cb-m-sort">${cbSelect('sort', Object.entries(metric), '排序指标')}<button type="button" class="cb-order" data-header="${s.sort}" aria-label="切换排序方向">${s.direction === 'asc' ? '↑' : '↓'}</button></span>`;
  return `<section class="panel cb-table ${s.board === 'missiles' ? 'cb-ammo' : ''} ${s.board === 'players' ? 'cb-pilots' : ''}" id="cb-table" aria-label="${cbBoards[s.board]}">
    <div class="cb-table-head"><h2>${cbTableTitleCount(d)}</h2>${s.period === 'compare' ? '' : '<button type="button" class="cb-share" data-cb-rank>导出长图</button>'}<div class="cb-chips">${cbChips()}</div><div class="cb-tools">${tools}</div></div>
    ${cbTableRowsHtml(d)}
    </section>`;
}
function cbTacviewBar() {
  const wtcb = getWtcb();
  if (wtcb) {
    return wtcb.html({ exeBytes: config?.meta?.wtcb_exe_bytes });
  }
  return '';
}

// ── The answer before the table ── one sentence computed from the current board and filters.
// It always describes the head of the unsearched, descending ranking, whatever page is on screen.
function cbParams(overrides = {}) {
  const s = { ...combatState, ...overrides }, params = new URLSearchParams();
  for (const k of SERVER_COMBAT_FIELDS) params.set(k, String(s[k]));
  if (String(s.q || '').trim()) params.set('q', isStaticRuntime() ? String(s.q) : String(s.q).trim());
  return params;
}
const cbTieText = (names, next, open = false) => names.length
  ? `，但和 ${names.slice(0, 2).join('、')}${names.length > 2 ? ` 等${open ? '至少' : ''} ${names.length} 个的` : ' 的'}差距在误差内`
  : next ? `，领先第二名 ${next}，差距超出误差` : '';
async function cbInsight(d) {
  const s = combatState, m = s.board === 'missiles', hall = cbIsHall();
  const metric = cbStat(d.rows[0]?.v || Array(12).fill(0), s.sort) ? s.sort : m ? 'kill' : 'kd';
  const keyNow = () => JSON.stringify([s.board, s.era, s.window, s.period, s.lo, s.hi, s.merge, s.minimum, s.style, hall ? '' : metric, d.asof]);
  const key = keyNow();
  if (key === cbInsightKey) return cbInsightHtml;
  const head = { sort: metric, direction: 'desc', page: 0, q: '' };
  const isHead = d.page === 0 && !String(s.q || '').trim() && (hall || (s.sort === metric && s.direction === 'desc'));
  const [top, most] = await Promise.all([isHead ? d : api('combat?' + cbParams(s.period === 'compare' ? { page: 0, q: '', sort: 'n', direction: 'desc' } : head)),
    hall || s.period === 'compare' ? null : api('combat?' + cbParams({ ...head, sort: 'n' }))]);
  if (key !== keyNow()) return ''; // the filters moved on while this was loading
  cbInsightHtml = cbInsightText(top, most?.rows[0], metric);
  cbInsightKey = key;
  return cbInsightHtml;
}
function cbInsightText(d, most, metric) {
  const ui = getChrome()?.ui, s = combatState, rows = d.rows, scope = (String(s.era) === '261' ? '2.61 ' : '') + cbRangeText() + (s.lo === cbFull.lo && s.hi === cbFull.hi ? '' : ' ');
  if (!ui) return '';
  const say = (o, kind, id) => withArt(id && kind, id, { id: 'cb-insight', ...o });
  if (!rows.length) return say({ title: `${scope}里没有达到样本门槛的记录`, body: '降低最低样本，或换一个时期、权重区间再看。' });
  if (cbIsHall()) {
    const r = rows[0], p = r.players[r.index], map = esc(cbMap(r.map));
    if (s.board === 'launches') {
      const avg = d.room[2] / Math.max(1, d.room[0]);
      return say({ title: `一局最多打出 <em data-swap>${num(r.total_launches)}</em> 发空空弹，地图 ${map}`,
        body: `队伍 1 发射 ${num(r.team_launches[0])} 发，队伍 2 发射 ${num(r.team_launches[1])} 发。${scope}平均每局 ${avg.toFixed(1)} 发，这一局是平均的 ${(r.total_launches / avg).toFixed(1)} 倍。` });
    }
    const i = s.board === 'ai' ? 6 : 4, ties = rows.filter(x => x.players[x.index][i] === p[i]).length, used = new Map();
    for (const x of rows) { const id = x.players[x.index][1]; used.set(id, (used.get(id) || 0) + 1); }
    const [[id, n]] = [...used].sort((a, b) => b[1] - a[1]);
    return say({ title: `单局最多击落 <em data-swap>${p[i]}</em> 架${s.board === 'ai' ? ' AI' : ''}，${esc(p[0])} 用 ${esc(cbCraft(p[1]))} 在 ${map} 打出${ties > 1 ? `，同数共 ${ties === rows.length ? '至少 ' : ''}${ties} 局` : ''}`,
      body: `前 ${rows.length} 局里 ${esc(cbCraft(id))} 占 ${n} 局。出场多的机型上榜机会也多，不等于单机更强。` }, 'unit', p[1]);
  }
  const name = r => s.board === 'missiles' ? esc(cbWeapon(r.id)) : s.board === 'players' ? esc(r.name || '—') : esc(cbCraft(r.id)) + (s.merge === '0' && s.period !== 'compare' && s.lo !== s.hi ? `（${br(r.rank)}）` : '');
  if (s.period === 'compare') {
    const r = rows[0], by = new Map();
    for (const [i, , , , , , w, l] of r.breakdown) { const x = by.get(i) || [0, 0]; by.set(i, [x[0] + w, x[1] + w + l]); }
    const [a, b] = [...by].sort((x, y) => x[0] - y[0]).slice(-2);
    if (!b || !a[1][1] || !b[1][1]) return say({ title: `${name(r)} 只在一个分房时期有样本，暂时没有可比的对象` });
    const diff = ui.rateDiff(b[1][0], b[1][1], a[1][0], a[1][1]), sure = diff.significant && diff.minN >= CB_THIN;
    return say({ title: `出场最多的 ${name(r)}，胜率从 ${pct(a[1][0] / a[1][1])} 变为 <em data-swap>${pct(b[1][0] / b[1][1])}</em>，${sure ? `${diff.d > 0 ? '上升' : '下降'} ${Math.abs(100 * diff.d).toFixed(1)} 个百分点` : '差异不显著'}`,
      body: `对比「${esc(d.periods[a[0]].label)}」和「${esc(d.periods[b[0]].label)}」，95% 区间 ${signed(100 * diff.lo)} 至 ${signed(100 * diff.hi)} 个百分点。权重调整、对手和玩家构成同时在变，不能只归因于飞机本身。` }, 'unit', r.id);
  }
  const word = { ...cbMetrics, ...cbMissiles }[metric], label = /^[A-Z]/.test(word) ? ' ' + word + ' ' : word, unit = cbUnit(s.board);
  const show = r => { const x = cbStat(r.v, metric); return x.rate ? pct(x.k / x.n) : (x.k / x.den).toFixed(2); };
  const value = r => cbInterval(cbStat(r.v, metric))?.p ?? 0;
  const fit = rows.filter(r => r.v[0] >= CB_THIN), lead = fit[0];
  const mostText = most ? `样本最多的是 ${name(most)}：${cbCount(most.v[0])} ${unit}，${word} ${show(most)}。` : '';
  const base = s.board === 'missiles' ? null : cbBase(d, metric);
  const baseText = base == null ? '' : `当前筛选平均 ${metric === 'wr' ? pct(base) : base.toFixed(2)}。`;
  if (!lead) return say({ title: `${scope}里没有样本达到 ${CB_THIN} ${unit}的条目，${word} 还比不出高低`, body: mostText });
  const stat = cbStat(lead.v, metric), iv = cbInterval(stat), next = fit[1];
  const ties = fit.slice(1).filter(r => cbSame(stat, cbStat(r.v, metric)));
  const higher = fit.slice(1).filter(r => value(r) > value(lead)).sort((a, b) => value(b) - value(a))[0];
  const range = x => stat.rate ? pct(x) : x.toFixed(2);
  return say({
    title: `${scope}里 ${name(lead)} 的${label}${higher ? '稳健排序第一' : '最高'}，<em data-swap>${show(lead)}</em>${cbTieText(ties.map(name), next && `${name(next)} ${show(next)}`, ties.length > 1 && ties.at(-1) === rows.at(-1))}`,
    body: (higher ? `${name(higher)} 的实测值更高（${show(higher)}），但只有 ${cbCount(higher.v[0])} ${unit}，稳健排序把它放在后面。` : '') + mostText + baseText,
    facts: iv ? [['95% 区间', `<span data-swap>${range(iv.lo)}–${range(iv.hi)}</span>`], ['样本', `<span data-swap>${cbCount(lead.v[0])}</span>`, unit]] : [] }, s.board === 'missiles' ? 'weapon' : 'unit', s.board === 'players' ? '' : lead.id);
}

// ── 空战 12.0 以下 and 陆战 (kd-all.js) ── loaded when a visitor first asks for one of them.
let kd = null, kdJob = null, kdView = null;
let kdMissing = false; // nothing published yet: the aircraft board keeps what the replays say
function loadKd() {
  return kdJob ||= import('./kd-all.js?v=ia-10').then(x => (kd = x.openKd(kdContext())), () => { kdJob = null; throw Error('页面没能载入完整，检查网络后再试一次。'); });
}
const kdContext = () => ({
  esc, icon, art, flag, segments, withArt, ui: uiKit(), nation: nationInfo, craft: (id, names) => vehicles[id]?.name || names[id] || cbCraft(id),
  brSelect, airBRs, cbTop, cbSegments, cbSelect, cbPresetsHtml, cbRangeText, cbHeadCell, cbScale, cbBar, cbPager, cbSame,
});
let gq = null, gqJob = null; // 陆战 吃肉 (ground-queue.js): kd-all.js under it, and the table of 空战
const groundContext = () => ({
  ...kdContext(), kd, state, country, control, select, filterToggleLabel, showModal, redraw: renderControls, sync: () => syncModeHash(),
  comboRow, comboHead, axisMax, assignTiers, versusSolo, stabilityText, stacked, metric, pct, signed, hourName, tzOptions: TZ_OPTIONS_LIST.map(([value, label]) => [value, label]),
  toUtc: hour => shiftHourBetweenZones(hour, state.tz, 'UTC'), toLocal: hour => shiftHourBetweenZones(hour, 'UTC', state.tz),
  table: async (...of) => (await import('./kd-data.js?v=ia-2')).table(...of),
});
const loadGq = () => gqJob ||= Promise.all([loadKd(), import('./ground-queue.js?v=ia-10')]).then(([, x]) => (gq = x.openGroundQueue(groundContext())), () => { gqJob = null; throw Error('页面没能载入完整，检查网络后再试一次。'); });
let lq = null, lqJob = null; // 空战 吃肉 below 12.0: the same page with its own files and words
const loadLq = () => lqJob ||= Promise.all([loadKd(), import('./ground-queue.js?v=ia-10')]).then(([, x]) => (lq = x.openLowQueue({ ...groundContext(), low: lowAir, lowPlanes, aircraftCard: unit => aircraft('vehicle', unit) })), () => { lqJob = null; throw Error('页面没能载入完整，检查网络后再试一次。'); });
/** Which board of kd-all.js the rankings show now: one of 陆战, 'air' (only aircraft below 12.0) or ''. */
function kdBoard(s = combatState) {
  if (mode !== 'combat' || evState.ev) return '';
  return onGroundBoard(s) ? 'ground' : s.board === 'aircraft' && s.hi < 33 && String(s.era) === '263' && !kdMissing ? 'air' : '';
}
function kdHeadAnswer(box) {
  const v = kdView?.battle === viewKey() ? kdView : null, data = box.querySelector('data');
  box.querySelector('.head-answer__label').textContent = v?.label ?? (topOn() ? '第一名' : gaOn() ? '对面有它' : state.battle === 'ground' ? '你是顶的房间' : '科比率');
  box.querySelector('.head-answer__note').textContent = v?.note || '正在载入';
  data.value = v?.value ?? '';
  setNumber(data, v?.text || '—');
}
let ga = null, gaJob = null; // 避开天敌 of 陆战, loaded the same way
function loadGa() {
  return gaJob ||= import('./ground-avoid.js?v=ia-10').then(x => (ga = x.openGroundAvoid(groundContext())), () => { gaJob = null; throw Error('页面没能载入完整，检查网络后再试一次。'); });
}
/** A vehicle to stay away from has been chosen, or given up (''). */
async function pickFoe(id) {
  state.foe = id;
  await changed();
  byId('insight').scrollIntoView({ block: 'nearest', behavior: uiKit()?.canMove() ? 'smooth' : 'auto' });
  byId('insight').focus({ preventScroll: true });
}
/** The home page with one of these views. */
async function calcKd(ticket, background) {
  const box = byId('results'), page = mode, battle = viewKey(), other = kdView?.battle !== battle || lastRenderedMode !== page || shownBattle !== battle;
  box.setAttribute('aria-busy', 'true');
  // An answer usually comes at once; after a moment the old list makes room instead of standing for the wrong battle.
  const late = other && !handover ? setTimeout(() => {
    byId('insight').innerHTML = '<div class="ui-insight is-waiting" aria-hidden="true"></div>';
    byId('extra').innerHTML = '';
    box.innerHTML = bootHtml(8, 56, '正在载入' + BATTLES[state.battle]);
  }, 250) : 0;
  let view = null, problem = null;
  try { view = await (await (topOn() ? loadTop() : gaOn() ? loadGa() : gqOn() ? loadGq() : lqOn() ? loadLq() : loadKd())).home(state); } catch (err) { problem = err; }
  clearTimeout(late);
  if (ticket !== requestId) return;
  if (problem && background && kdView) { box.setAttribute('aria-busy', 'false'); return; }
  const draw = () => {
    kdView = { ...(view || { label: '', text: '—', note: '没有数据', meta: '', title: pageTitle() }), battle };
    if (!staging) { renderControls(); updateMeta(); renderHeadAnswer(); renderHeadArt(); queueShell(); } // otherwise the change of view does it
    byId('activeFilters').hidden = true;
    kobeSwitch();
    const fail = problem && (kd ? kd.fail(problem) : `<div class="panel empty" role="alert"><h3>没能载入</h3><p>${esc(problem.message)}</p><button type="button" class="outline" data-kd-again>再试一次</button></div>`);
    for (const [id, html] of [['insight', view?.insight || ''], ['results', view?.results || fail], ['extra', view?.extra || '']]) {
      const next = document.createElement('div');
      next.innerHTML = html;
      if (other) byId(id).replaceChildren(...next.childNodes); else cbMorph(byId(id), next);
    }
  };
  const held = document.activeElement?.closest?.('#controls, #results, #insight') ? [document.activeElement.id, document.activeElement.dataset.set, document.activeElement.dataset.value] : null;
  if (handover) await commit(draw);
  else {
    if (other || !uiKit()?.flip) draw();
    else uiKit().flip(() => byId('results'), draw, { items: '.kd-lines li, .leaders__list li' }); // a BR or a country keeps its line and travels with it
    if (other) uiKit()?.enter([...byId('insight').children, ...box.children]);
  }
  if (ticket !== requestId) return;
  lastRenderedMode = page;
  lastRenderedBoard = '';
  shownBattle = battle;
  const now = byId('results');
  now.setAttribute('aria-busy', 'false');
  const at = document.activeElement;
  if (held && !(at.dataset?.set === held[1] && at.dataset?.value === held[2])) (held[0] ? byId(held[0]) : $(`#controls [data-set="${held[1]}"][data-value="${held[2]}"], #results [data-set="${held[1]}"][data-value="${held[2]}"]`))?.focus({ preventScroll: true });
  if (view && page === 'kobe' && !topOn()) kd.planes(state).catch(err => console.warn('[kd] 飞机列表没有载入：' + err.message));
}
/** The rankings with one of the two boards. Below 12.0 it is the same aircraft board with fewer columns. */
async function renderKdBoard(kind, { keepScroll = true, background = false } = {}) {
  const ticket = requestId, container = byId('combat-view'), s = combatState;
  if (!background) container.setAttribute('aria-busy', 'true');
  let view = null, problem = null;
  try { view = await (await loadKd()).board(kind, s); } catch (err) { problem = err; }
  if (ticket !== requestId) return;
  container.removeAttribute('aria-busy');
  if (problem?.missing && kind === 'air') { kdMissing = true; return calculate({ keepScroll }); }
  if (problem && !kd) throw problem;
  if (view) s.page = view.page;
  const html = view ? view.html : cbTop() + kd.fail(problem);
  const paint = () => {
    const form = container.querySelector('.pilot-search');
    cbPaint(container, html + (kind === 'ground' ? `<h2 class="cb-h2">查人</h2>${pilotSearchHtml()}` : `<h2 class="cb-h2">查人和看录像</h2>${pilotSearchHtml()}${cbTacviewBar()}`)); // the converter reads air replays
    const next = container.querySelector('.pilot-search');
    if (form && next && form !== next) next.replaceWith(form);
    else if (!form && next) mountPilotSearchForm(next, false);
    cbRevealTab();
  };
  await commit(turning => cbShow(s.board, () => preserveView(paint, { keepScroll: background || keepScroll }), { still: turning || background }));
  if (ticket !== requestId) return;
  $('#title').textContent = pageTitle();
  $('#meta').innerHTML = view?.meta || '';
  boardSum = boardNumber(view?.html, view?.sum || null);
  renderHeadAnswer(); renderHeadArt();
  statusLine();
  if (!background) await restoreCombatViewState({ page: s.page });
}

// Phones: the tab strip scrolls sideways; keep the selected board in view.
function cbRevealTab() {
  if (staging) return;
  const tab = $('#combat-view .cb-board [aria-pressed="true"]'), strip = tab?.parentElement;
  if (strip && strip.scrollWidth > strip.clientWidth) strip.scrollLeft = tab.offsetLeft - strip.offsetLeft - (strip.clientWidth - tab.offsetWidth) / 2;
}

// ── Redraw in place ── the new markup is laid over the old one: controls keep their element (so focus,
// an open menu and a sliding selection survive), only the ranking itself is exchanged.
const CB_KEEP = '.pilot-search, .wtcb-bar', CB_SWAP_OUT = '.cb-scroll, .cb-records, .table-wrap, .kd-lines';
const cbNodes = el => [...el.childNodes].filter(n => n.nodeType === 1 || (n.nodeType === 3 && n.data.trim()));
const cbKind = n => n.nodeType === 3 ? '#text' : n.nodeName + '#' + n.id + '.' + (n.classList[0] || '');
function cbMorph(old, next) {
  const a = cbNodes(old), b = cbNodes(next);
  let same = 0;
  while (same < a.length && same < b.length && cbKind(a[same]) === cbKind(b[same])) same++;
  for (let i = 0; i < same; i++) {
    const n = a[i], m = b[i];
    if (n.nodeType === 3) { if (n.data !== m.data) n.data = m.data; continue; }
    if (n.matches(CB_KEEP)) continue;
    if (n.matches(CB_SWAP_OUT)) { n.replaceWith(m); continue; }
    if (n.matches('[data-swap]')) { getChrome()?.ui?.swapText(n, m.textContent); continue; }
    for (const { name } of [...n.attributes]) if (!m.hasAttribute(name) && !(name === 'open' && n.localName === 'details')) n.removeAttribute(name);
    for (const { name, value } of m.attributes) if (n.getAttribute(name) !== value) n.setAttribute(name, value);
    cbMorph(n, m);
    if (/^(select|input)$/.test(n.localName) && n.type !== 'checkbox' && n !== document.activeElement && n.value !== m.value) n.value = m.value;
    if (n.localName === 'select' && n.value !== m.value) n.value = m.value;
    if (n.type === 'checkbox') Object.assign(n, { checked: m.checked, disabled: m.disabled });
  }
  for (const n of a.slice(same)) n.remove();
  old.append(...b.slice(same));
}
function cbPaint(container, html) {
  const next = document.createElement('div');
  next.innerHTML = html;
  if (container.querySelector(':scope > .cb-boot') || !container.firstElementChild) container.replaceChildren(...next.childNodes);
  else cbMorph(container, next);
}
// Motion: another board hands over sideways, the same board lets its rows travel to their new places,
// the very first board settles in once. Every path ends in the same static page.
const cbViews = () => [...Object.keys(cbBoards), 'ground', ...(getEvents()?.EVENTS || []).flatMap(e => Object.keys(cbBoards).map(b => 'ev:' + e.id + ':' + b))];
async function cbShow(view, render, { still = false, items = '.cb-row, .ev-row' } = {}) {
  const ui = getChrome()?.ui, first = !cbEntered, moved = lastRenderedMode === 'combat' && lastRenderedBoard !== view;
  const ticket = requestId;
  // A transition draws one frame later; by then a newer request may own the board.
  const draw = () => {
    if (ticket !== requestId) return;
    render();
    lastRenderedMode = 'combat';
    lastRenderedBoard = view;
  };
  cbEntered = true;
  if (!ui?.flip || still || (!first && lastRenderedMode !== 'combat')) draw();
  else if (first) {
    draw();
    const table = $('#cb-table .cb-tbl');
    ui.enter([$('#cb-insight'), ...$$('#cb-table :is(.cb-row, .ev-row)')].filter(Boolean));
    table?.classList.add('ui-grow');
    setTimeout(() => table?.classList.remove('ui-grow'), 900);
  } else if (moved) {
    const order = cbViews(); // tab order gives the direction
    // The page head and the tabs stay put; only what belongs to the board is handed over.
    const root = document.documentElement;
    root.classList.add('cb-switching');
    setTimeout(() => root.classList.remove('cb-switching'), 600);
    await ui.transition(draw, Math.sign(order.indexOf(view) - order.indexOf(lastRenderedBoard)));
  } else ui.flip(() => byId('cb-table'), draw, { items, key: cbMoveKey });
}
const cbMoveKey = el => (el.closest('.cb-row')?.dataset.details || '') + '|' + (el.dataset.key || '');

// First paint: the real tabs and filter bar, then placeholders with the height of the finished page.
function cbSkeleton() {
  const ui = getChrome()?.ui, on = mode === 'combat' && evState.ev;
  return `<div class="cb-boot" inert>${on ? `<div class="cb-top"><div class="cb-board"></div>${cbSourceSwitch()}</div><div class="cb-controls"><div class="cb-bar"></div></div>` : onGroundBoard() ? cbTop() + '<div class="cb-controls"><div class="cb-bar"></div></div>' : cbControls()}
    <div class="ui-insight cb-insight-boot"></div>
    <div class="panel cb-table"><div class="cb-table-head"><h2>${on ? '活动榜单' : onGroundBoard() ? '陆战 K/D 榜' : cbBoards[combatState.board]} <small class="ui-loading">正在载入</small></h2></div>${ui ? ui.skeletonHtml(18, { height: 49, label: '正在载入强度排行榜数据' }) : ''}</div></div>`;
}

let pilotSearchModPromise = null;
function loadPilotSearchModule() {
  if (!pilotSearchModPromise) {
    pilotSearchModPromise = import('./pilot_search.js?v=ia-2').catch(err => {
      pilotSearchModPromise = null;
      throw err;
    });
  }
  return pilotSearchModPromise;
}

// An opened match reads its scoreboard from the per-pilot files when they are published.
if (hasWindow) window.KobeStaticAPI?.setBoardSource?.(async sid => {
  const dir = await (await loadPilotSearchModule()).split?.();
  const game = dir && await dir.need.sid(sid);
  if (!game) return null;
  const rows = await dir.board(game);
  return { duration: game.duration, winner: game.winner, players: rows.map(([uid, cid, ...rest]) =>
    [(dir.tags[uid] ? '[' + dir.tags[uid] + '] ' : '') + dir.names[uid], dir.db.crafts[cid][2], ...rest]) };
});
async function mountPilotSearchForm(form, preload = false) {
  if (!form) return;
  try {
    const { attachPilotSearch, withDirectory } = await loadPilotSearchModule();
    attachPilotSearch(form);
    if (preload) await withDirectory(() => {});
  } catch (err) {
    const list = form.querySelector('.pilot-options');
    if (list && preload) {
      list.hidden = false;
      list.textContent = err.message;
    }
  }
}

function isCombatNarrowed(s = combatState) {
  return s.period !== 'all' || s.window !== 'all' || s.lo !== 0 || s.hi !== 43 || (!['pvp', 'ai', 'launches'].includes(s.board) && (s.minimum !== '1' || Boolean(String(s.q || '').trim())));
}

function updateCombatMeta(d) {
  if (staging) return;
  $('#title').textContent = pageTitle();
  const s = combatState;
  const full = s.window === 'all' && d.room[0] === d.count && d.seat[0] === d.room[1];
  boardSum = boardNumber(cbInsightHtml, [full ? '全部对局' : '当前筛选的对局', num(d.room[0]), num(d.seat[0]) + ' 人次']);
  $('#meta').innerHTML = `<span>2.${String(s.era).slice(1)}${full ? '' : ' · 已收录 ' + num(d.count) + ' 局'}</span><span>数据到 ${esc(formatStamp(d.asof))}</span>`;
  renderHeadAnswer(); renderHeadArt();
  statusLine();
}

function renderCombatTableBodyOnly(d) {
  cbLast = d;
  combatState.page = d.page;
  updateCombatMeta(d);
  const tableEl = byId('cb-table');
  const head = tableEl?.querySelector(':scope > .cb-table-head');
  if (!tableEl || !head) {
    renderCombat(d);
    return;
  }
  const h2 = head.querySelector('h2');
  if (h2) h2.innerHTML = cbTableTitleCount(d);
  while (head.nextSibling) head.nextSibling.remove();
  head.insertAdjacentHTML('afterend', cbTableRowsHtml(d));
  const chips = head.querySelector('.cb-chips');
  if (chips) chips.innerHTML = cbChips();
}

const COMBAT_VIEW_STATE_KEY = 'kobe.combatViewState';
function saveCombatViewState() {
  if (!hasWindow || mode !== 'combat' || evState.ev) return;
  const container = byId('combat-view');
  if (!container || container.hidden) return;
  const openDetails = [...container.querySelectorAll('details[open]')]
    .map(el => el.dataset.details)
    .filter(Boolean).concat(cbOpenKeys());
  const payload = {
    hash: location.hash || '#combat',
    board: combatState.board,
    era: String(combatState.era),
    window: combatState.window,
    lo: combatState.lo,
    hi: combatState.hi,
    page: combatState.page,
    q: combatState.q || '',
    scrollY: Math.round(window.scrollY || 0),
    openDetails,
  };
  try {
    sessionStorage.setItem(COMBAT_VIEW_STATE_KEY, JSON.stringify(payload));
  } catch {}
}

async function restoreCombatViewState(d) {
  if (!pendingCombatRestore || !hasWindow || mode !== 'combat') return;
  pendingCombatRestore = false;
  let saved = null;
  try {
    const raw = sessionStorage.getItem(COMBAT_VIEW_STATE_KEY);
    if (raw) saved = JSON.parse(raw);
  } catch {}
  if (!saved) return;
  const curHash = location.hash || '#combat';
  const sameRoute = saved.hash === curHash || (
    saved.board === combatState.board &&
    String(saved.era) === String(combatState.era) &&
    saved.window === combatState.window &&
    Number(saved.lo) === Number(combatState.lo) &&
    Number(saved.hi) === Number(combatState.hi) &&
    Number(saved.page) === Number(d.page) &&
    String(saved.q || '') === String(combatState.q || '')
  );
  if (!sameRoute) return;
  const container = byId('combat-view');
  if (!container) return;
  const wanted = new Set(Array.isArray(saved.openDetails) ? saved.openDetails : []);
  const boardLoads = [];
  if (wanted.size) {
    for (const row of container.querySelectorAll('.cb-row[data-details]')) if (wanted.has(row.dataset.details)) boardLoads.push(cbSetOpen(row, true));
    for (const det of container.querySelectorAll('details[data-details]')) if (wanted.has(det.dataset.details)) det.open = true;
  }
  if (boardLoads.length) {
    await Promise.allSettled(boardLoads);
  }
  if (Number.isFinite(saved.scrollY) && saved.scrollY > 0) {
    window.scrollTo({ top: saved.scrollY, behavior: 'instant' });
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => {
        window.scrollTo({ top: saved.scrollY, behavior: 'instant' });
      });
    }
  }
}

function renderCombat(d) {
  cbLast = d;
  const s = combatState;
  s.page = d.page;
  const container = byId('combat-view');
  if (!container) return;

  const prevPilotInput = byId('pilot-quick');
  if (prevPilotInput) pilotQuickValue = prevPilotInput.value;
  const livePilotForm = container.querySelector('.pilot-search');

  updateCombatMeta(d);
  container.removeAttribute('aria-busy');
  cbPaint(container, `${cbControls()}
    ${cbInsightHtml}
    ${cbTable(d)}
    ${s.period === 'compare' ? '' : cbPace(d)+cbRecordStrip(d)}
    <h2 class="cb-h2">查人和看录像</h2>
    ${pilotSearchHtml()}
    ${cbTacviewBar()}
    <details class="cb-notes" data-details="methods"><summary>${icon('info')} 统计口径与样本说明 ${icon('down')}</summary>
      <p>只统计实际出击的真人。单局对空 AI 榜仅统计敌方 AI 飞机，独立列出。其余榜单的击杀和命中限敌方真人飞机，排除 AI、友军、自毁及拦截弹体。K/D 用全部死亡，纯对位 K/D 只用被玩家击落数，分母最少取 1。KR 为每局玩家击杀。胜率按胜场除以胜负场，平局单列。</p>
      <p>导弹每发最多计一次击毁和一次命中。命中包括击毁、重创及临界伤害。已补齐挂载和发射记录的对局逐架核对发射总数，整局通过后更新。${d.pending ?
        `当前机型权重区间内，${num(d.seat[6])} 发中有 ${num(d.pending)} 发旧录像待核实型号。命中和未命中均保留，按同版本、机型、实际权重和制导特征的携带比例分配，缺少样本时均分。计数用最大余数法取整，比率和距离使用取整前权重。` :
        d.seat[6] ? '当前筛选范围内的发射均有唯一型号。' : ''}</p>
      <p>对局按房间最高权重筛选，飞机、玩家和导弹按出击机型的实际权重筛选。胜率、命中率和击毁率的区间是 95% Wilson 区间；K/D 和 KR 的区间把击杀和死亡当作泊松计数近似，同一人次内的连续击杀会让真实误差比图上略大。相邻两名的差距小于这个误差时标 ≈。样本不足 30 的条目变淡，不参与结论。</p>
      <p>稳健排序对 K/D 和 KR 加入 20 个区间平均样本，对胜率和命中、击毁率使用 95% Wilson 下界。表中展示实测值。时间窗口以录像开局时间为准，1天、1周、1月分别回溯 24、168、720 小时。默认按当前区间自动适应样本门槛，点击「恢复全量」可一键查看不限门槛全量样本。仅代表已量化录像，回填中样本分布会变化。</p>
      <p>平均发射距离只计能确定敌方真人目标的发射，取发射瞬间双方的三维直线距离。平均命中发射距离只计可定位的命中。平均飞行路程取有效弹道至命中或飞行结束的弧长。展开导弹明细或悬停距离可查看有效测距样本数。最远记录另需通过两端位置和轨迹连续性校验。</p></details>`);

  cbRevealTab();
  const nextPilotForm = container.querySelector('.pilot-search');
  if (livePilotForm && nextPilotForm) {
    nextPilotForm.replaceWith(livePilotForm);
    const liveInput = livePilotForm.querySelector('#pilot-quick');
    if (liveInput && liveInput.value !== pilotQuickValue) liveInput.value = pilotQuickValue;
  } else if (nextPilotForm) {
    mountPilotSearchForm(nextPilotForm, false);
  }
}

// The state another board opens with: the shared conditions stay, its own order starts afresh.
const cbOnBoard = (s, board) => board === s.board ? { ...s } : { ...s, ...([board, s.board].includes('ground') && { lo: cbFull.lo, hi: cbFull.hi, merge: board === 'ground' ? 'u' : '0', land: '', cls: '', window: 'all' }), board, page: 0, q: '', direction: 'desc', sort: board === 'missiles' ? 'kill' : 'kd',
  minimum: cbIsHall(board) ? '1' : 'auto', period: s.period === 'compare' ? 'latest' : s.period };
function cbChange(key, value) {
  const s = combatState;
  if (key === 'unset') return cbUnset(value);
  if (key === 'record') {
    s.record = Object.hasOwn(cbLast.by_missile || {}, value) ? value : 'all';
    if (hasWindow) history.replaceState(history.state, '', buildCombatHash(s));
    preserveView(() => renderCombat(cbLast));
    return Promise.resolve();
  }
  s.page = 0;
  if (key === 'board') {
    Object.assign(s, cbOnBoard(s, value));
  } else if (key === 'era') {
    s.era = value;
    s.period = value === '263' ? 'latest' : 'all';
  } else if (key === 'period' && value === 'compare') {
    s.period = value;
    s.minimum = '1';
    s.sort = 'n';
    s.direction = 'desc';
  } else if (key === 'header' || key === 'sort') {
    s.direction = key === 'header' && s.sort === value && s.direction === 'desc' ? 'asc' : 'desc';
    s.sort = value;
  } else if (key === 'restore') {
    Object.assign(s, cbFull);
  } else if (key === 'preset') {
    [, s.lo, s.hi] = cbPresets[+value];
  } else if (key === 'lo' || key === 'hi') {
    s[key] = +value;
    if (s.lo > s.hi) [s.lo, s.hi] = [s.hi, s.lo];
  } else {
    s[key] = key === 'page' ? +value : value;
  }
  cbFit(s);
  if (['lo', 'hi', 'window', 'preset', 'restore'].includes(key)) cbKeep(s);
  if (hasWindow) history.replaceState(history.state, '', buildCombatHash(s));
  // Answer the click at once; the table follows when its data is here.
  for (const b of $$('#combat-view .segments [data-cb="' + key + '"]')) b.setAttribute('aria-pressed', String(b.dataset.val === String(s[key])));
  const isPageNav = key === 'page';
  return calculate({ keepScroll: !isPageNav, filterOnly: key === 'q' }).then(() => {
    if (isPageNav) byId('cb-table')?.scrollIntoView({ block: 'start' });
  });
}

// Some figures can only be ranked on the boards of kd-all.js, and of these only single vehicles know 30 days.
const CB_KD_SORTS = ['dr', 'kps', 'sorties', 'players'];
function cbFit(s) {
  if (!kdBoard(s) && CB_KD_SORTS.includes(s.sort)) s.sort = 'kd';
  if (kdBoard(s) && s.window === '30d' && !(s.board === 'ground' && s.merge === 'u')) s.window = 'all';
}

// Remove one condition chip ('' = all of them) and return it to the default board.
function cbUnset(key) {
  const s = combatState, all = !key, d = cbDefaults, hall = cbIsHall(s.board);
  if (all || key === 'era') Object.assign(s, { era: d.era, period: d.period });
  if (all || key === 'period') s.period = d.period;
  if (all || key === 'range') Object.assign(s, { lo: d.lo, hi: d.hi });
  for (const k of ['window', 'merge', 'land', 'cls', 'style', 'q']) if (all || key === k) s[k] = d[k];
  if (all || key === 'minimum') s.minimum = hall ? '1' : d.minimum;
  s.page = 0;
  if (all || key === 'range' || key === 'window') cbKeep(s);
  if (hasWindow) history.replaceState(history.state, '', buildCombatHash(s));
  return calculate({ keepScroll: true }).then(() => $('#combat-view .cb-chips button, #combat-view .cb-more-btn')?.focus({ preventScroll: true }));
}

function readCombatHash() {
  const params = new URLSearchParams((hasWindow ? location.hash : '').split('?')[1] || '');
  if (readEventParams(params)) return;
  const s = Object.assign(combatState, cbDefaults, side() === 'ground' && { board: 'ground' });
  const hallBoards = ['pvp', 'ai', 'launches'];
  const boardParam = params.get('board');
  if (boardParam && (Object.hasOwn(cbBoards, boardParam) || boardParam === 'ground')) {
    s.board = boardParam;
    if (hallBoards.includes(s.board)) s.minimum = '1';
  }
  for (const key of ['window', 'era', 'merge', 'minimum', 'style', 'sort', 'direction', 'lo', 'hi', 'page']) {
    const v = params.get(key);
    if (v == null) continue;
    const choices = {
      window: Object.keys(cbWindows), era: ['261', '263'], merge: s.board === 'ground' ? ['0', '1', 'u'] : ['0', '1'],
      direction: ['asc', 'desc'], style: ['raw', 'robust'],
      sort: Object.keys(s.board === 'missiles' ? cbMissiles : cbMetrics),
      minimum: ['1', 'auto', '5', '10', '20', '30', '50', '100', '200', '300', '500', '1000', '2000']
    };
    if (choices[key]?.includes(v)) s[key] = v;
    if (['lo', 'hi'].includes(key) && /^\d+$/.test(v) && +v >= 0 && +v <= 45) s[key] = Math.min(43, +v);
    if (key === 'page' && /^\d{1,6}$/.test(v)) s.page = +v;
  }
  if (s.board === 'ground') {
    // 陆战 opens with single vehicles; kd-all.js goes back to the countries while these are not published.
    if (!params.has('merge')) s.merge = 'u';
    if (Object.hasOwn(config?.nations || {}, params.get('land') || '')) s.land = params.get('land');
    if (['tank', 'heavy', 'td', 'spaa'].includes(params.get('cls'))) s.cls = params.get('cls');
  }
  const mid = params.get('record');
  const period = params.get('period');
  if (s.era === '261') s.period = 'all';
  else if (period === 'all' || /^\d+$/.test(period) || (period === 'compare' && s.board === 'aircraft')) s.period = period;
  if (mid && /^[a-z0-9_]{1,96}$/.test(mid)) s.record = mid;
  const qVal = params.get('q');
  if (qVal != null) s.q = String(qVal).slice(0, 80);
  const kept = cbKept()[cbSideOf(s)] || {}, carried = CB_KEPT.filter(k => !params.has(k) && kept[k] != null && kept[k] !== s[k]);
  for (const k of carried) s[k] = kept[k];
  if (s.lo > s.hi) [s.lo, s.hi] = [s.hi, s.lo];
  if (!Object.hasOwn(s.board === 'missiles' ? cbMissiles : cbMetrics, s.sort)) s.sort = s.board === 'missiles' ? 'kill' : 'kd';
  if (kdBoard(s) && CB_KD_SORTS.includes(params.get('sort'))) s.sort = params.get('sort');
  cbFit(s);
  return carried;
}

// Selector that finds the same control again after the board is redrawn.
function cbFocusPath(el) {
  if (!el?.closest?.('#combat-view') || el.id) return '';
  const own = [...el.attributes].filter(a => /^data-(cb|val|pager|header|subsort|ev|cb-open|cb-cols|cb-more)$/.test(a.name) && !(a.name === 'data-val' && el.dataset.pager));
  if (!own.length) return '';
  const row = el.closest('.cb-row')?.dataset.details;
  return (row ? `.cb-row[data-details="${CSS.escape(row)}"] ` : '') + el.tagName.toLowerCase() + own.map(a => `[${a.name}="${CSS.escape(a.value)}"]`).join('');
}

function preserveView(render, opts = {}) {
  const keepScroll = opts.keepScroll !== undefined ? Boolean(opts.keepScroll) : true;
  const container = mode === 'combat' ? $('#combat-view') : mode === 'data' ? $('#dashboard') : $('#results');
  if (!container) {
    render();
    return;
  }
  const open = [...container.querySelectorAll('details[open]:not(.cb-more)')].map(details => details.dataset.details || details.querySelector('summary')?.textContent);
  const focused = document.activeElement;
  const focusedId = focused?.id || '';
  const key = focused?.closest?.('details')?.dataset.details;
  const openRows = mode === 'combat' ? cbOpenKeys() : [], focusPath = mode === 'combat' ? cbFocusPath(focused) : '';
  const top = hasWindow ? window.scrollY : 0;
  const chart = $('[data-chart][aria-pressed=true]')?.dataset.chart;
  render();
  if (openRows.length) for (const row of container.querySelectorAll('.cb-row[data-details]')) if (openRows.includes(row.dataset.details)) cbSetOpen(row, true);
  for (const details of container.querySelectorAll('details:not(.cb-more)')) {
    if (open.includes(details.dataset.details || details.querySelector('summary')?.textContent)) details.open = true;
  }
  if (chart && byId('pyramid')) showChart(chart);
  const nextFocused = focusedId ? byId(focusedId) : null;
  if (nextFocused && document.activeElement !== nextFocused) nextFocused.focus({ preventScroll: true });
  else if (key && !focused?.isConnected) [...container.querySelectorAll('details')].find(d => d.dataset.details === key)?.querySelector('summary')?.focus({ preventScroll: true });
  else if (focusPath && !focused.isConnected) [...container.querySelectorAll(focusPath)].find(el => el.getClientRects().length)?.focus({ preventScroll: true });
  if (keepScroll && hasWindow && Math.abs(window.scrollY - top) > 1) window.scrollTo({ top, behavior: 'instant' });
}

function filterCombatClientFallback(resp, qRaw) {
  const q = String(qRaw || '').trim().normalize('NFKC').toLowerCase();
  if (!q || !Array.isArray(resp?.rows)) return resp;
  const terms = q.split(/\s+/).filter(Boolean);
  const filtered = resp.rows.filter(r => {
    const label = combatState.board === 'missiles'
      ? `${r.id} ${cbWeapon(r.id)} ${r.cls || ''}`
      : combatState.board === 'players'
      ? `${r.name || ''}`
      : `${r.id} ${cbCraft(r.id)} ${vehicles?.[r.id]?.nation || ''} ${codes[vehicles?.[r.id]?.nation] || ''} ${config?.nations?.[vehicles?.[r.id]?.nation]?.name || ''} ${br(r.rank)}`;
    const low = label.normalize('NFKC').toLowerCase();
    return terms.every(t => low.includes(t));
  });
  return { ...resp, rows: filtered, total: filtered.length, page: 0 };
}

// Rows come in blocks of 60 so that ties can be judged across pages; a page still shows 12.
async function queryRanked(apiMode, overrides = {}) {
  const at = state.offset, first = Math.floor(at / BLOCK_ROWS) * BLOCK_ROWS;
  const data = await queryRecommendApi(apiMode, { ...overrides, offset: first, limit: BLOCK_ROWS });
  const deep = first > 5 * BLOCK_ROWS;
  let before = [];
  for (let from = 0; from < first && !deep; from += BLOCK_ROWS)
    before = before.concat((await queryRecommendApi(apiMode, { ...overrides, offset: from, limit: BLOCK_ROWS })).rows);
  if (!deep) assignTiers(before.concat(data.rows));
  data.rows = (data.block = before.concat(data.rows)).slice(at - (deep ? first : 0)).slice(0, PAGE_ROWS);
  data.offset = at;
  return data;
}
// Solo under the same hour: the baseline drawn on every interval.
async function querySolo(apiMode) {
  if (state.size === '1' || state.hour === 'auto') return null;
  const extra = isAvoid() ? { s: state.rank } : {};
  const solo = await queryRecommendApi(apiMode, { ...extra, size: 1, nations: '', mate: 'any', pool: 'set', min_sessions: 1, offset: 0, limit: 1, sort: 'model' }).catch(() => null);
  return solo?.rows?.[0] || null;
}

async function calculate(arg = false) {
  const background = typeof arg === 'boolean' ? arg : Boolean(arg?.background);
  const keepScroll = typeof arg === 'object' && arg !== null && arg.keepScroll !== undefined ? Boolean(arg.keepScroll) : true;
  const filterOnly = typeof arg === 'object' && arg !== null && Boolean(arg.filterOnly);

  const ticket = ++requestId;
  error();
  const progress = byId('board-loading');
  if (progress) progress.hidden = true;
  if (mode !== 'combat') byId('combat-view')?.removeAttribute('aria-busy');
  if (mode !== 'kobe' && mode !== 'avoid' && handover) {
    await firstFrame();
    if (ticket !== requestId) return;
  }
  if (mode === 'combat' && evState.ev) return renderEventBoard({ keepScroll });
  if (kdBoard()) return renderKdBoard(kdBoard(), { keepScroll, background });
  if (boardOn()) return calcKd(ticket, background);
  if (mode === 'combat') {
    const params = cbParams(), view = byId('combat-view');
    const active = $('#combat-view .cb-row.is-open');
    if (background && active) params.set('focus', active.dataset.details);
    let late = 0;
    if (!background) {
      // Most answers arrive within one round trip: a note that came and went would only move the page.
      if (progress) late = setTimeout(() => {
        progress.textContent = '正在载入' + cbBoards[combatState.board] + '…';
        progress.hidden = !cbLast;
      }, 400);
      view?.setAttribute('aria-busy', 'true');
    }
    let response;
    try {
      response = await api('combat?' + params);
      // The answer line is drawn together with its table, never after it.
      if (!filterOnly && ticket === requestId) await cbInsight(response).catch(problem => { cbInsightHtml = ''; cbInsightKey = ''; console.warn('[combat] 结论没有算出来：' + problem.message); });
    } catch (err) {
      if (ticket !== requestId) return;
      throw err;
    } finally {
      clearTimeout(late);
      if (ticket === requestId) {
        if (progress) progress.hidden = true;
        view?.removeAttribute('aria-busy');
      }
    }
    if (ticket !== requestId) return;
    if (filterOnly && byId('cb-table') && lastRenderedMode === 'combat' && lastRenderedBoard === combatState.board) {
      await cbShow(combatState.board, () => preserveView(() => renderCombatTableBodyOnly(response), { keepScroll: true }));
    } else if (!handover && (background || (lastRenderedMode === 'combat' && lastRenderedBoard === combatState.board))) {
      await cbShow(combatState.board, () => preserveView(() => renderCombat(response), { keepScroll: background || keepScroll }), { still: background });
    } else {
      await commit(turning => cbShow(combatState.board, () => preserveView(() => renderCombat(response), { keepScroll: lastRenderedMode === 'combat' && keepScroll }), { still: turning }));
      if (ticket !== requestId) return;
      await restoreCombatViewState(response);
    }
    return;
  }
  if (mode === 'data') {
    if (!handover && (background || lastRenderedMode === 'data')) preserveView(renderDashboard, { keepScroll: true });
    else await commit(renderDashboard);
    if (ticket !== requestId) return;
    lastRenderedMode = 'data';
    lastRenderedBoard = '';
    if (pendingDoc) {
      const id = 'doc-' + pendingDoc;
      pendingDoc = '';
      setTimeout(() => { byId(id)?.scrollIntoView(); byId(id)?.focus({ preventScroll: true }); }, handover ? 450 : 0);
    }
    await auditCases(ticket);
    return;
  }
  const apiMode = isAvoid() ? 'avoid' : 'recommend';
  $('#results').setAttribute('aria-busy', 'true');
  if (warming) await warming; // the same work, already under way
  await firstFrame();
  if (ticket !== requestId) return;
  let data = await queryRanked(apiMode);
  if (ticket !== requestId) return;
  if (!data.total && state.min_sessions === 'smart') {
    data = await queryRanked(apiMode, { min_sessions: 1 });
    data.relaxed = true;
  }
  if (ticket !== requestId) return;
  if (!data.rows.length && state.offset > 0) {
    state.offset = 0;
    return calculate(arg);
  }
  if (data.generation !== config.meta.generation) return load(true);
  data.soloRow = await querySolo(apiMode);
  if (ticket !== requestId) return;
  result = data;
  const render = () => !handover && (background || lastRenderedMode === mode)
    ? preserveView(updateResults, { keepScroll: background || keepScroll }) : updateResults();
  const first = lastRenderedMode !== mode, kit = uiKit();
  // Same line-ups travel to their new rank; the very first list settles in once.
  const turned = Boolean(handover);
  if (turned) {
    await commit(() => { if (byId('workspace').hidden) renderControls(); updateResults(); });
    if (ticket !== requestId) return;
  }
  else if (kit?.flip && !first) kit.flip(() => $('#results .combos'), render, { items: '.combo' });
  else render();
  if (first && !turned && hasWindow) { ownScroll(); returnScroll(); }
  if (kit?.enter && first && !turned) {
    const list = $('#results .combos');
    kit.enter([byId('insight').firstElementChild, ...(list?.querySelectorAll('.combo') || [])].filter(Boolean));
    list?.classList.add('ui-grow');
    setTimeout(() => list?.classList.remove('ui-grow'), 700);
  }
  lastRenderedMode = mode;
  lastRenderedBoard = '';
  shownBattle = 'air';
  $('#results').setAttribute('aria-busy', 'false');
  if (resultBarArmed) updateResultBar(false);
  drawQueue().catch(problem => { byId('queue').hidden = true; console.warn('[queue] ' + (problem?.message || problem)); });
  followUps(ticket).catch(problem => console.warn('[kobe] follow-up query failed: ' + (problem?.message || problem)));
  warmUp();
}

// ── One section turns into the next ── the view on screen stays until the next one is ready; then head,
// filters and content change in one go and ui.turn (site-nav.js) carries over what both have.
let handover = null;
const shownMode = () => (hasWindow && lastRenderedMode ? document.documentElement.dataset.view : '');
let chosenAt = -1000, hurried = false;
const VIEW_ID = { kobe: 'workspace', avoid: 'workspace', combat: 'combat-view', data: 'dashboard' };
let staged = null; // takes the prepared view away again when the visitor chooses something else
let staging = false; // drawing a view nobody sees yet: the page head still belongs to the old one
async function commit(render) {
  const next = handover;
  if (!next) return render(false);
  // Fill the next view and lay it out beside the screen first, a few rows per frame. The visible change is then cheap.
  const view = byId(VIEW_ID[mode]), swap = VIEW_ID[next.from] === VIEW_ID[mode], old = swap ? view.querySelector(':scope > .workspace') : null;
  const stage = swap ? old.cloneNode(false) : view;
  if (swap) {
    // Two lists share the frame, not the column: the new column comes first, so every id finds it.
    for (const part of old.children) stage.append(part.cloneNode(false));
    stage.hidden = true;
    old.before(stage);
  }
  const width = (old || byId(VIEW_ID[next.from])).offsetWidth; // exactly the final width, or everything is laid out again
  staging = true;
  let out;
  try { out = render(true); } finally { staging = false; }
  const settle = () => { stage.classList.remove('is-staged'); stage.style.width = ''; }, drop = () => { if (staged !== drop) return; staged = null; for (const unit of units) unit.classList.remove('is-cold', 'is-warm'); if (swap) stage.remove(); else settle(); };
  let units = [];
  staged = drop;
  const tall = Math.max(6, Math.ceil((window.innerHeight - 280) / 50)), rows = [...stage.querySelectorAll('.combo, .cb-row'), ...(mode === 'data' ? stage.children : [])];
  units = rows;
  for (const unit of units) unit.classList.add('is-cold');
  stage.style.width = width + 'px';
  if (swap) stage.hidden = false;
  stage.classList.add('is-staged');
  await firstFrame();
  const late = [];
  let since = performance.now();
  for (const [i, unit] of units.entries()) {
    if (handover !== next) return drop();
    if (i >= tall && (mode === 'combat' ? !scrollFor(mode) : true)) { // below the screen: once the change is over
      if (mode === 'combat') late.push(unit); else unit.classList.remove('is-cold');
      continue;
    }
    unit.classList.replace('is-cold', 'is-warm');
    void unit.offsetHeight;
    if (performance.now() - since > 14) { await firstFrame(); since = performance.now(); }
  }
  await firstFrame();
  // Several sections clicked in a row: wait until the visitor has made up their mind, then change once.
  while (handover === next && hurried && performance.now() - chosenAt < 180) await firstFrame();
  if (handover !== next) return drop();
  staged = null;
  next.column = old;
  handOver(next, () => {
    settle();
    if (mode === 'combat') cbRevealTab();
    else if (mode !== 'data') renderHeadAnswer();
  });
  setTimeout(() => { for (const unit of late) unit.classList.remove('is-cold'); }, 480);
  if (swap && resultWatch) { resultWatch.disconnect(); resultWatch = null; } // it watched the column that left
  return out;
}
function handOver(next, render) {
  handover = null;
  let out;
  uiKit().turn(() => { next.shell(); out = render(true); }, { from: next.from, to: mode, dir: next.dir, y: next.stay ? null : scrollFor(mode), column: next.column });
  return out;
}
const firstFrame = () => (handover ? new Promise(done => requestAnimationFrame(() => setTimeout(done, 0))) : null);
// Where a section opens: at the top when chosen, where it was left when the visitor goes back to it.
const leftAt = {};
let goingBack = false;
if (hasWindow) window.navigation?.addEventListener?.('navigate', event => { if (event.navigationType !== 'replace') goingBack = event.navigationType === 'traverse'; });
const scrollFor = m => (goingBack && leftAt[m]) || 0;
// From here on the page keeps its own positions: the browser would move the old view before the new one is there.
const SCROLL_KEY = 'kobe.scroll';
function ownScroll() {
  if (!hasWindow || history.scrollRestoration === 'manual') return;
  history.scrollRestoration = 'manual';
}
function returnScroll() {
  let was = null;
  try { was = JSON.parse(sessionStorage.getItem(SCROLL_KEY) || 'null'); sessionStorage.removeItem(SCROLL_KEY); } catch {}
  if (was?.mode === mode && /reload|back_forward/.test(performance.getEntriesByType?.('navigation')[0]?.type || '')) window.scrollTo(0, was.y);
}

// 陆战 has its own code, names and list of files. They are here before the visitor changes over; with the pointer on the
// switch the figures come as well.
const warmGround = deep => { if (hasWindow && isStaticRuntime() && side() !== 'ground') loadGq().then(() => gq.warm(deep)).catch(() => {}); };
if (hasWindow) for (const type of ['pointerover', 'pointerdown', 'focusin']) document.addEventListener(type, e => { if (e.target.closest?.('[data-side-set="ground"]')) warmGround(true); }, { passive: true });

// Do the slow part of the other list early, in idle slices: its aircraft profiles stay cached in the engine.
let warming = null;
async function warmUp() {
  if (!isStaticRuntime() || !window.requestIdleCallback || warming || !lastRenderedMode) return;
  await pause(1200);
  if (!document.hidden && !navigator.connection?.saveData) warmGround();
  // The font comes in parts, and a part that arrives late lays the whole page out again. One character from each
  // part the other sections need (found by comparing document.fonts before and after visiting them).
  document.fonts?.load?.('400 14px "Noto Sans SC Web"', '竖躲坤碰横靠论').catch(() => {});
  const other = mode === 'kobe' ? 'avoid' : mode === 'avoid' ? 'kobe' : '';
  if (!other || handover || warming || document.hidden) return;
  const now = mode, keep = { ...state };
  let job;
  try {
    mode = other;
    readModeHash(other, '');
    validateState();
    job = queryRecommendApi(isAvoid() ? 'avoid' : 'recommend', { offset: 0, limit: 1 });
  } finally {
    mode = now;
    Object.assign(state, keep);
  }
  warming = job.catch(() => {}).then(() => { warming = null; });
}

/** 我的载具 · 科比排行榜 at the top of 吃肉. The ranking takes the whole width: its conditions stand above its rows. */
function kobeSwitch(pressedOnly = false) {
  const box = byId('kobeSwitch');
  if (!box) return;
  box.hidden = mode !== 'kobe';
  for (const button of box.querySelectorAll('button')) button.setAttribute('aria-pressed', button.dataset.value === state.view);
  if (!pressedOnly) document.documentElement.toggleAttribute?.('data-board', topOn()); // the layout changes with the content, not before
}

function syncRouteShell() {
  if (typeof document === 'undefined' || !document.querySelector) return;
  kobeSwitch();
  const ground = side() === 'ground';
  document.title = ground ? ({ combat: '陆战强度榜', avoid: '陆战避开天敌' }[mode] || '陆战会进什么房') + ' · KOBE' : pageTitles[mode] || pageTitles.kobe;
  const foot = $('.site-footer__note');
  if (foot) foot.textContent = ground ? '只统计已采集的陆战对局，不是在线人数，也不预测胜率' : '仅统计已入库的空战录像 · 非在线人数或未来胜率预测';
  if (document.documentElement?.dataset) document.documentElement.dataset.view = mode;
  const headline = $('.headline');
  if (headline?.dataset) headline.dataset.head = mode;
  const titleEl = byId('title');
  if (titleEl) titleEl.textContent = pageTitle();
  renderHeadArt();
  renderHeadAnswer();
  queueShell();
  const crumbEl = byId('crumb');
  if (crumbEl) crumbEl.textContent = { kobe: ground ? '陆战分房' : '分房分析', avoid: '避开天敌', data: '机制与样本' }[mode] || '';
  const poolEl = byId('br-pool');
  if (poolEl && !config) poolEl.parentElement.hidden = mode === 'combat';
  updateResultBar(false);
  const workspaceEl = byId('workspace');
  if (workspaceEl) workspaceEl.hidden = mode === 'data' || mode === 'combat';
  const serverNoteEl = $('.server-note');
  if (serverNoteEl) serverNoteEl.hidden = mode === 'combat';
  const viewerEntryEl = byId('viewerEntry');
  if (viewerEntryEl) viewerEntryEl.hidden = mode !== 'kobe';
  const combatEl = byId('combat-view');
  if (combatEl) {
    combatEl.hidden = mode !== 'combat';
    if (mode === 'combat' && !cbLast && !combatEl.children.length) {
      combatEl.innerHTML = cbSkeleton();
    }
  }
  const dashEl = byId('dashboard');
  if (dashEl) {
    dashEl.hidden = mode !== 'data';
  }
  const chrome = getChrome();
  chrome?.setActive(mode === 'data' ? 'none' : mode === 'avoid' ? 'avoid' : mode === 'combat' ? 'combat' : 'kobe');
  for (const item of $$('[data-mode]')) {
    const active = mode === item.dataset.mode;
    item.classList.toggle('is-active', active);
    if (active) item.setAttribute('aria-current', 'page');
    else item.removeAttribute('aria-current');
  }
  renderBoot();
}

// ── Before the data arrives: controls, title and a placeholder with the final height ──
function bootHtml(rows, height, label) {
  return `<div class="boot"><div class="boot__line"><span class="ui-loading">${label}</span><progress id="bootProgress" max="1" aria-label="下载进度"></progress></div>${
    uiKit()?.skeletonHtml(rows, { height, label }) || ''}</div>`;
}
function renderBoot() {
  if (config || typeof document === 'undefined') return;
  if (mode === 'kobe' || mode === 'avoid') {
    renderControls();
    renderHeadAnswer();
    if (!byId('results').querySelector('.boot')) byId('results').innerHTML = bootHtml(PAGE_ROWS, 60, '正在下载分房样本');
    queueShell(true);
    if (!byId('insight').children.length) byId('insight').innerHTML = '<div class="ui-insight is-waiting" aria-hidden="true"></div>';
  } else if (mode === 'data' && !byId('dashboard').children.length) {
    byId('dashboard').innerHTML = bootHtml(12, 96, '正在下载分房样本');
  }
}
function watchDownload() {
  getChrome()?.net?.on?.((type, detail, net) => {
    const bar = byId('bootProgress');
    if (!bar || config) return;
    if (net.received && net.expected > net.received) bar.value = net.received / net.expected;
    else if (net.received) bar.value = 1;
  });
}

/** 吃肉 shows one source and the visitor has asked for another: 陆战, or the other side of 12.0. */
const kobeOther = () => (mode === 'kobe' || mode === 'avoid') && shownMode() === mode && Boolean(shownBattle) && shownBattle !== viewKey();
/** stay: the page keeps its place, only a condition has changed. */
function draw({ stay = false } = {}) {
  const lists = mode !== 'data' && mode !== 'combat', from = shownMode();
  const shell = () => {
    const held = document.activeElement?.closest?.('#controls') ? document.activeElement.id : '';
    syncRouteShell();
    updateMeta();
    if (lists && VIEW_ID[from] === VIEW_ID[mode] || !from) renderControls();
    if (held) byId(held)?.focus({ preventScroll: true });
  };
  validateState();
  staged?.();
  hurried = performance.now() - chosenAt < 450;
  chosenAt = performance.now();
  if (from && (from !== mode || kobeOther()) && uiKit()?.turn) {
    const order = ['kobe', 'avoid', 'combat', 'data'];
    if (!handover && from !== mode) leftAt[from] = window.scrollY;
    lastRenderedMode = from; // a view that was prepared but never shown does not count
    const mine = handover = { from, shell, stay, dir: Math.sign(order.indexOf(mode) - order.indexOf(from)) };
    // Rankings that still have to be downloaded: show their frame instead of holding the old page.
    if (mode === 'combat' && !(evState.ev ? getEvents()?.peek(evState.ev) : cbLast)) setTimeout(() => {
      if (handover === mine) handOver(mine, () => { if (!byId('combat-view').children.length) byId('combat-view').innerHTML = cbSkeleton(); });
    }, 350);
  } else {
    handover = null;
    shell();
  }
  if (lists) syncModeHash();
  return calculate();
}

async function load(background = false) {
  const id = ++versionId;
  const incoming = await api('config');
  if (id !== versionId) return;
  const prior = { ...state };
  const previousCap = config && maxBR();
  const priorEpoch = config?.meta.epoch_id;
  const priorPool = config?.meta.br_pool;
  config = incoming;
  clockStatus = config.meta;
  online = true;
  vehicles = Object.fromEntries(config.vehicles.map(entry => [entry.id, entry]));
  dynamic = Object.fromEntries(config.dynamic.map(entry => [entry.id, entry]));
  for (const entry of config.vehicles) {
    entry.tokens = tokens(entry);
    entry.usage = Object.values(entry.counts).reduce((sum, count) => sum + count, 0);
  }
  validateState();
  if (!background) return draw();
  updateMeta();
  if (mode !== 'data' && mode !== 'combat') {
    const reset = ['vehicle', 'target', 'rank', 's', 'target_rank', 'hour', 'objective'].some(key => prior[key] !== state[key]);
    if (reset || previousCap !== maxBR() || priorEpoch !== config.meta.epoch_id || priorPool !== config.meta.br_pool) {
      renderControls();
      if (reset) toast('新样本不再覆盖原筛选，已调整至可用档位。');
    } else {
      const hours = $('#sel-hour');
      if (hours && document.activeElement !== hours) hours.outerHTML = select('hour', timeOptions(), '游玩时段');
      const ranks = $('#sel-rank');
      if (ranks && document.activeElement !== ranks) ranks.outerHTML = select('rank', config.ranks.map(rank => [rank, 'BR ' + br(rank)]), '小队最高权重');
      for (const field of ['vehicle', 'target']) {
        const box = $(`#controls [data-pk="${field}"]`)?.closest('.air-pick');
        if (box && !box.contains(document.activeElement)) box.outerHTML = aircraft(field);
      }
    }
  }
  await calculate(true);
  if ($('#modal')?.open && $('#modal [data-use]')) {
    if (prior.vehicle === state.vehicle && mode === 'kobe' && !isAny()) await compareTiers();
    else $('#modal').close();
  }
}

async function sync(manual) {
  const syncBtn = byId('syncBtn');
  try {
    if (manual && syncBtn) {
      syncBtn.disabled = true;
      const span = syncBtn.querySelector('span');
      if (span) span.textContent = '同步中…';
    }
    const status = await api(manual ? 'reload' : 'health', manual ? { method: 'POST' } : {});
    online = true;
    pollFailures = 0;
    if (!config || status.generation !== config.meta.generation ||
        status.clean !== config.meta.clean || status.synced !== config.meta.synced)
      await load(Boolean(config));
    else { clockStatus = status; statusLine(); }
    if (manual) error();
    if (manual) toast('已同步 ' + num(status.clean) + ' 场有效录像 · ' + (status.load_ms / 1000).toFixed(1) + ' 秒');
  } catch (problem) {
    // 连接中断 only on a real failure: the browser is offline, or two polls
    // in a row failed while no other download was making progress. A poll
    // that lost a race with a large download says nothing about the link.
    const busy = getChrome()?.net?.busy?.();
    if (!busy) pollFailures++;
    online = !(globalThis.navigator?.onLine === false || pollFailures >= 2);
    console.warn('[kobe-net] 状态轮询失败' + (busy ? '（下载进行中，暂不判定离线）' : '') + ': ' + (problem?.message || problem));
    statusLine();
    if (manual || !config) handleProblem(problem);
  } finally {
    if (manual && syncBtn) {
      syncBtn.disabled = false;
      const span = syncBtn.querySelector('span');
      if (span) span.textContent = '立即同步';
    }
  }
}

function pick(field, id, rank, land) {
  if (field === 'unit') { // a ground vehicle brings its BR and country along
    Object.assign(state, { unit: id, at: br(rank), land });
  } else if (field === 'target') {
    state.target = id;
    state.target_rank = 'all';
  } else if (mode === 'kobe' && rank < LOW && lowList) { // an aircraft below 12.0: its 科比队列
    Object.assign(state, { battle: 'low', unit: id, at: br(rank), land });
  } else {
    if (mode === 'kobe') state.battle = 'air';
    state.vehicle = id;
    const tiers = craftOf(id).tiers;
    state.rank = tiers.includes(rank) ? rank : Math.max(...tiers);
    state.any = false;
    state.s = 'self';
  }
}

function applyTzChange(nextTz, syncChrome = false) {
  if (!nextTz || nextTz === state.tz) return false;
  if (Number.isInteger(state.hour)) {
    state.hour = shiftHourBetweenZones(state.hour, state.tz, nextTz);
  }
  state.tz = nextTz;
  const sidebarTz = typeof document !== 'undefined' && document.getElementById ? byId('sel-tz') : null;
  if (sidebarTz && sidebarTz.value !== nextTz) sidebarTz.value = nextTz;
  if (syncChrome) getChrome()?.setTz(nextTz);
  return true;
}

function change(key, value) {
  if (key === 'at' && state.battle !== 'ground') return chooseBR(value);
  if (key === 'view' && value && state.battle !== 'ground') state.battle = 'air'; // the air ranking is one list, also from below 12.0
  if (key === 'bfrom' && value && state.bto && +value > +state.bto) state.bto = value; // the other end comes along
  if (key === 'bto' && value && state.bfrom && +value < +state.bfrom) state.bfrom = value;
  if (key === 'tz') {
    applyTzChange(value, true);
    return;
  }
  if (['rank', 'target_rank', 's', 'hour'].includes(key) && /^\d+$/.test(value)) value = Number(value);
  state[key] = value;
  if (key === 'rank') state.s = 'self';
  if (key === 'objective' && value === 'comfy' && state.sort === 'count') state.sort = 'model';
  if (key === 's' && value !== 'self') {
    if (state.size === '1') state.size = 'all';
    if (state.mate === 'full' || (state.mate === 'one' && value > state.rank + 1)) state.mate = 'any';
  }
  if (key === 'size' && value === '1' && state.mate !== 'any') state.mate = 'any';
  if (key === 'size' && value === '1' && !isAny()) {
    state.nations = [];
    state.s = 'self';
  }
}

async function changed(restore) {
  state.offset = 0;
  if (!config) {
    syncRouteShell();
    syncModeHash();
    return;
  }
  validateState();
  if (restore === 'view') { kobeSwitch(true); syncModeHash(true); } // a step the visitor can go back over
  if (kobeOther()) { await draw({ stay: true }); return armResultBar(); }
  updateMeta();
  const needsRender = !['sort', 'min_sessions', 'showDecoy', 'hour', 'mate'].includes(restore);
  if (needsRender) renderControls();
  if (restore && needsRender && !document.activeElement?.closest?.('#results, #insight')) {
    const button = [...document.querySelectorAll('[data-set]')].find(item => item.dataset.set === restore && item.getAttribute('aria-pressed') === 'true');
    (button || byId('sel-' + restore) || document.querySelector('[data-switch="' + restore + '"]'))?.focus({ preventScroll: true });
  }
  renderFilterState();
  syncModeHash(gaOn());
  await calculate({ keepScroll: true });
  armResultBar();
}

function showChart(type) {
  for (const item of $$('[data-chart]')) item.setAttribute('aria-pressed', item.dataset.chart === type);
  $('#pyramid').innerHTML = population(type);
}

function openKobe() {
  state.offset = 0;
  snapshotModeState('kobe');
  const nextHash = buildModeHash('kobe');
  if (mode !== 'kobe') location.hash = nextHash;
  else return draw();
}

function cbToggleRow(row) {
  const open = !row.classList.contains('is-open');
  if (open && row.matches('.cb-match')) cbRemember(cbLast?.rows.find(r => cbRowKey(r) === row.dataset.details));
  return cbSetOpen(row, open);
}
// The whole data row is a mouse shortcut for its 明细 button; links, buttons and text selection keep working.
function cbRowClick(event) {
  const line = event.target.closest('.cb-row > tr:not(.cb-detail-row)');
  if (!line || event.target.closest('a, button, summary, details, input') || String(getSelection?.() || '')) return false;
  cbToggleRow(line.parentElement);
  return true;
}
function cbToggleMore(button) {
  cbMoreOpen = !cbMoreOpen;
  button.setAttribute('aria-expanded', String(cbMoreOpen));
  button.closest('.cb-controls').dataset.open = String(cbMoreOpen);
  byId('cb-more').hidden = !cbMoreOpen;
}
async function cbCopySid(button) {
  try {
    await navigator.clipboard.writeText(button.dataset.copySid);
    toast('已复制录像 ID ' + button.dataset.copySid);
  } catch {
    toast('浏览器不允许复制，录像 ID：' + button.dataset.copySid);
  }
  const menu = button.closest('.cb-more');
  if (menu) {
    menu.open = false;
    menu.querySelector('summary').focus({ preventScroll: true });
  }
}

async function click(event) {
  if (handover && event.target.closest('main')) return; // this view is on its way out
  document.querySelectorAll('.cb-picker[open], .cb-more[open]').forEach(p => { if (!p.contains(event.target)) p.open = false; });
  if (cbRowClick(event)) return;
  const item = event.target.closest('button');
  if (!item || item.disabled) return;
  const data = item.dataset;
  if (item.hasAttribute('data-retry-download')) {
    error();
    getChrome()?.invalidatePagesMeta?.();
    if (!config) {
      getChrome()?.setStatus({state:'loading',text:'正在重试…'});
      syncRouteShell();
      return load();
    }
    return draw();
  }
  if (data.viewRecord) {
    const [path, n] = data.viewRecord.split('-').map(Number);
    const record = data.recordType ? cbLast.by_missile[data.recordType]?.[path] : cbLast.records[path][n];
    if (!record) return;
    const game = record.game;
    showModal('录像战绩 · ' + record.map_name, cbDownload(game) + cbScoreboard(game));
    return cbLoadBoard($('#modal-body .cb-board-slot'), game);
  }
  if ('cbOpen' in data) return cbToggleRow(item.closest('.cb-row'));
  if ('cbMore' in data) return cbToggleMore(item);
  if (data.cbCols) return cbSetColumns(combatState.board, data.cbCols);
  if (data.copySid) return cbCopySid(item);
  if (data.cbShare) return cbShare(item);
  if ('kdAgain' in data) return calculate();
  if (data.queue) return pickQueue(data.queue);
  if ('topRow' in data) { const row = topBoard?.pick(Number(data.topRow)); return row && pickTop(row); }
  if ('topBr' in data) { Object.assign(state, { bfrom: data.topBr, bto: data.topBr }); return changed('view'); }
  if ('topMore' in data) { topBoard.more(); return calculate(); }
  if ('topShare' in data) return cbRank(item);
  if ('foe' in data) return pickFoe(data.foe).then(() => data.pkField && window.KobePicker.done(data.pkField));
  if ('queueShare' in data || 'gqShare' in data) return cbRank(item);
  if ('cbRank' in data) return cbRank(item);
  if (data.cbMissile) return cbMissile(item);
  if (data.header) return cbChange('header', data.header);
  if (data.subsort) return cbSubsort(data.subsort);
  if (data.resetCols) {
    const picker = item.closest('.cb-picker');
    const pickerKey = picker?.dataset.details || '';
    if (picker) picker.open = false;
    await cbToggleColumn(data.resetCols, '');
    if (pickerKey) {
      const nextPicker = [...document.querySelectorAll('#combat-view .cb-picker')].find(d => d.dataset.details === pickerKey);
      if (nextPicker) {
        nextPicker.open = false;
        nextPicker.querySelector('summary')?.focus({ preventScroll: true });
      }
    }
    return;
  }
  if (data.ev) return evChange(data.ev, data.val || '');
  if (data.cb) return cbChange(data.cb, data.val);
  if (item.id === 'syncBtn' || item.id === 'sync') return sync(true);
  if (item.id === 'dismiss') return $('#modal').close();
  if (item.id === 'filters') {
    const opened = $('#sidebar').classList.toggle('expanded');
    item.setAttribute('aria-expanded', opened);
    item.innerHTML = filterToggleLabel();
    return;
  }
  if (item.id === 'resultBar') {
    const target = byId('insight');
    target.scrollIntoView({ block: 'start', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    target.focus({ preventScroll: true });
    return;
  }
  if (data.term) return showTerm(item);
  if (data.jump) {
    const section = byId('doc-' + data.jump);
    section?.scrollIntoView({ block: 'start' });
    section?.focus({ preventScroll: true });
    return;
  }
  if (data.ladder) return drawLadder(Number(data.ladder));
  if (item.id === 'reset') {
    Object.assign(state, defaults(), boardOn() && { battle: state.battle });
    modeStateCache[keptAs(mode)] = null;
    if (!config) return changed();
    return draw();
  }
  if (data.page) {
    state.offset = Math.max(0, state.offset + Number(data.page) * 12);
    syncModeHash();
    await calculate({ keepScroll: false });
    $('#results').scrollIntoView({ block: 'start' });
    return;
  }
  if (data.chart) return showChart(data.chart);
  if (data.time) {
    state.hour = Number(data.time);
    return openKobe();
  }
  if (data.pop || data.ref) {
    Object.assign(state, defaults(), { tz: state.tz });
    if (data.ref) {
      pick('vehicle', data.ref);
      state.rank = Number(data.rank);
    }
    if (data.pop) {
      state.any = true;
      state.rank = Number(data.pop);
    }
    return openKobe();
  }
  if (data.action === 'modHelp') return showModal(vehicles[data.id].name, modHelp(dynamic[data.id]));
  if (data.action === 'compare') return compareTiers();
  if (data.action === 'safe') {
    state.s = 'self';
    state.rank = Number(data.rank);
  } else if (data.action === 'loosen') {
    Object.assign(state, { size: 'all', mate: 'any', nations: [], hour: 'all', min_sessions: '1', s: 'self' });
  } else if (data.use) {
    $('#modal').close();
    change('rank', data.use);
  } else if (data.pick) {
    if ($('#modal').open) $('#modal').close();
    pick(data.pick, data.id, Number(data.rank), data.land);
    if (config && data.pick === 'vehicle' && craftOf(data.id) && !(mode === 'kobe' && state.battle === 'low')) getChrome()?.ui?.remember(shortName(data.id) + (isAvoid() ? ' 避开天敌' : ' 分房'), './#' + mode + '?vehicle=' + data.id + '&rank=' + state.rank, '分房分析');
  } else if (data.nation && state.nations.length < 3) state.nations.push(data.nation);
  else if ('remove' in data) state.nations.splice(Number(data.remove), 1);
  else if (data.clear) clearFilter(data.clear);
  else if (data.set) change(data.set, data.value);
  else return;
  await changed(data.set);
  // The controls were redrawn: give the keyboard its place back.
  const again = data.nation ? $(`#controls [data-nation="${data.nation}"]`) : null;
  if (data.pkField) window.KobePicker.done(data.pkField); // chosen on a card: the keyboard goes back to the card that says it
  else if (again) again.focus({ preventScroll: true });
  else if (data.pick) byId('insight')?.focus({ preventScroll: true });
  if (data.clear) (document.querySelector('#activeFilters button') || byId('filters'))?.focus({ preventScroll: true });
}

function handleProblem(problem) {
  if (handover) handOver(handover, () => {});
  error(problem.message || '无法获取本地数据，请稍后重试。');
  $('#results')?.setAttribute('aria-busy', 'false');
  if (isStaticRuntime()) {
    byId('error')?.insertAdjacentHTML('beforeend', ' <button class="outline" type="button" data-retry-download>重新加载</button>');
    if (!config) {
      byId('results')?.replaceChildren();
      byId('insight')?.replaceChildren();
      byId('dashboard')?.replaceChildren();
    }
    if (!cbLast) byId('combat-view')?.replaceChildren();
  }
  if (!config && !cbLast) {
    getChrome()?.setStatus({ state: 'offline', text: '快照载入异常', title: problem?.message || '数据载入失败' });
  }
}

document.addEventListener('click', event => {
  const modalEl = byId('modal');
  if (modalEl?.open && event.target === modalEl) {
    modalEl.close();
    return;
  }
  // 机制与样本 can be asked to open at the queue notes; the section change itself is handled by the header.
  const guide = event.target.closest?.('a[href="#data"]');
  if (guide && 'queueDoc' in guide.dataset) pendingDoc = 'memory';
  const pilotLink = event.target.closest?.('a.cb-pilot, .pilot-options a[href]');
  if (pilotLink && !event.defaultPrevented && event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
    saveCombatViewState();
    if (pilotLink.closest('#combat-view, #modal') && /pilot\.html/.test(pilotLink.getAttribute('href') || '')) {
      const name = new URL(pilotLink.href).searchParams.get('q');
      if (name) getChrome()?.ui?.remember(name, './pilot.html?q=' + encodeURIComponent(name), '飞行员');
    }
  }
  const viewed = event.target.closest?.('#combat-view .cb-match [data-wtcb-view]');
  if (viewed) cbRemember(cbLast?.rows.find(r => r.id === viewed.dataset.wtcbView));
  const onlineBtn = event.target.closest?.('[data-wtcb-online]');
  if (onlineBtn) {
    event.preventDefault();
    event.stopPropagation();
    getWtcb()?.convertRemoteButton(onlineBtn);
    return;
  }
  const dlLink = event.target.closest?.('[data-wtcb-dl]');
  if (dlLink) {
    event.preventDefault();
    event.stopPropagation();
    getWtcb()?.downloadRawLink(dlLink);
    return;
  }
  click(event).catch(handleProblem);
});

document.addEventListener('submit', event => {
  if (event.target.matches?.('.pilot-search')) {
    saveCombatViewState();
    return;
  }
  if (!event.target.matches?.('.cb-pager')) return;
  event.preventDefault();
  cbChange('page', event.target.querySelector('input').valueAsNumber - 1).catch(handleProblem);
});

document.addEventListener('change', event => {
  const input = event.target;
  if (handover && input.closest('main')) return;
  if (input.id === 'br-pool') {
    const url = new URL(location.href);
    if (input.value === config.meta.br_pools[0].id) url.searchParams.delete('br_pool');
    else url.searchParams.set('br_pool', input.value);
    // A full navigation also clears profiles, modal results and query caches.
    location.assign(url.href);
    return;
  }
  if (input.id === 'cb-filter' || input.id === 'ev-filter') return;
  if (input.dataset.field) {
    cbToggleColumn(input.dataset.list, input.dataset.field).catch(handleProblem);
    return;
  }
  if (input.id === 'ev-sort') return evChange('sort', input.value).catch(handleProblem);
  if (input.hasAttribute('data-inner-sort')) return cbSubsort(input.value, false);
  if (input.dataset.cb) return cbChange(input.dataset.cb, input.value).catch(handleProblem);
  if (input.dataset.choice || input.dataset.switch) {
    const key = input.dataset.choice || input.dataset.switch;
    change(key, input.dataset.switch ? input.checked : input.value);
    changed(key).catch(handleProblem);
  }
});

document.addEventListener('compositionstart', event => {
  if (event.target.id === 'cb-filter') cbFilterComposing = true;
});

document.addEventListener('compositionend', event => {
  if (event.target.id === 'cb-filter') {
    cbFilterComposing = false;
    cbChange('q', event.target.value).catch(handleProblem);
  }
  if (event.target.id === 'ev-filter') evFilter(event.target.value);
});

document.addEventListener('focusin', event => {
  const input = event.target;
  const pilotForm = input.closest?.('.pilot-search');
  if (pilotForm) {
    mountPilotSearchForm(pilotForm, true);
    return;
  }
});

document.addEventListener('input', event => {
  const target = event.target;
  if (target.id === 'pilot-quick') {
    pilotQuickValue = target.value;
    mountPilotSearchForm(target.closest('.pilot-search'), true);
    return;
  }
  if (target.id === 'cb-filter') {
    if (cbFilterComposing || event.isComposing) return;
    cbChange('q', target.value).catch(handleProblem);
    return;
  }
  if (target.id === 'ev-filter') {
    if (!event.isComposing) evFilter(target.value);
    return;
  }
});

document.addEventListener('keydown', event => {
  if (byId('modal')?.open || event.ctrlKey || event.metaKey || event.altKey) return;
  const input = event.target;

  if (event.key === 'Escape') {
    const openPickers = $$('.cb-picker[open], .cb-more[open]');
    if (openPickers.length) {
      event.preventDefault();
      event.stopPropagation();
      const activePicker = input.closest?.('.cb-picker[open], .cb-more[open]') || openPickers[0];
      openPickers.forEach(p => { p.open = false; });
      activePicker?.querySelector('summary')?.focus({ preventScroll: true });
      return;
    }
  }

  if (mode === 'combat') {
    if (event.key === '/' && !input.matches?.('input,textarea,select')) {
      event.preventDefault();
      (byId('cb-filter') || byId('ev-filter') || byId('pilot-quick'))?.focus();
    } else if (event.key === 'Escape' && input.id === 'ev-filter') {
      if (input.value) {
        event.preventDefault();
        input.value = '';
        evFilter('');
      } else {
        input.blur();
      }
    } else if (event.key === 'Escape' && input.id === 'cb-filter') {
      if (input.value) {
        event.preventDefault();
        input.value = '';
        cbChange('q', '').catch(handleProblem);
      } else {
        input.blur();
      }
    }
    return;
  }

  if (mode === 'data') return;

  if (event.key === '/' && !input.matches?.('input,textarea,select')) {
    if (window.KobePicker.slash()) event.preventDefault();
  }
});

/** The address always says the side (kobeSide() in the page head reads it), so a copied link opens the same for everyone.
 *  carried: conditions of this visit that the address did not have; it says them too. */
function stampSide(carried = []) {
  const [base, query = ''] = location.hash.split('?');
  if (!['', '#', '#kobe', '#combat'].includes(base)) return;
  const p = new URLSearchParams(query);
  if (p.has('ev') || p.has('battle') && !carried.length) return;
  for (const k of carried) p.set(k, String(combatState[k]));
  const rest = p.toString(), named = p.has('battle') ? rest : 'battle=' + side() + (rest ? '&' + rest : '');
  history.replaceState(history.state, '', (base.length > 1 ? base : '#kobe') + '?' + named);
}

let popped = '';
function route(event) {
  // Browsers announce one step twice (popstate, then hashchange): the second is the same step.
  if (event?.type === 'popstate') popped = location.href;
  else if (event?.newURL && event.newURL === popped) { popped = ''; return; }
  const modalEl = byId('modal');
  if (modalEl?.open) modalEl.close();
  const prevMode = mode;
  if (prevMode === 'combat') saveCombatViewState();
  else if (prevMode === 'kobe' || prevMode === 'avoid') snapshotModeState(prevMode);
  // The address says the side; this step of the history remembers it, so that going back never changes it.
  const now = getChrome()?.readSide?.();
  if (now && history.state?.side !== now) history.replaceState({ ...history.state, side: now }, '');
  const rawHash = hasWindow ? location.hash : '';
  const [hashBase, rawQuery = ''] = rawHash.split('?');
  mode = ['#avoid', '#data', '#combat'].includes(hashBase) ? hashBase.slice(1) : 'kobe';
  let carried;
  if (mode === 'combat') {
    if (prevMode !== 'combat') pendingCombatRestore = true;
    carried = readCombatHash();
  } else if (mode === 'kobe' || mode === 'avoid') {
    readModeHash(mode, rawQuery);
  }
  if (hasWindow) stampSide(carried);
  if (!config || !shownMode()) syncRouteShell();
  if (config) draw().catch(handleProblem);
}

if (hasWindow) {
  try {
    if ((location.hash || '').startsWith('#combat') && sessionStorage.getItem(COMBAT_VIEW_STATE_KEY) && 'scrollRestoration' in history) {
      history.scrollRestoration = 'manual';
    }
  } catch {}

  getChrome()?.onTzChange(({ tz }) => {
    if (!applyTzChange(tz, false)) return;
    if (!config) return;
    if (mode === 'combat' && evState.ev) {
      renderEventBoard();
    } else if (kdBoard()) {
      calculate();
    } else if (mode === 'combat') {
      if (cbLast) preserveView(() => renderCombat(cbLast), { keepScroll: true });
      else updateMeta();
    } else if (mode === 'data') {
      updateMeta();
      preserveView(renderDashboard, { keepScroll: true });
    } else {
      changed('tz').catch(handleProblem);
    }
  });

  try {
    const entry = new URL(location.href), evParam = entry.searchParams.get('ev');
    if (evParam && getEvents()?.isEvent(evParam)) {
      entry.searchParams.delete('ev');
      const extra = new URLSearchParams(entry.hash.startsWith('#combat?') ? entry.hash.split('?')[1] : '');
      extra.delete('ev');
      const tail = extra.toString();
      history.replaceState(history.state, '', entry.pathname + entry.search + '#combat?ev=' + encodeURIComponent(evParam) + (tail ? '&' + tail : ''));
    }
  } catch {}

  // 空战 | 陆战 in the header: the same kind of page on the other side, as this visitor left it.
  getChrome()?.onSideChosen?.(next => {
    const kept = modeStateCache[next === 'ground' ? 'ground' : 'kobe'];
    const board = topOn() && { view: 'board', ...Object.fromEntries(TOP_KEYS.map(([, key]) => [key, key === 'bgoal' ? '' : state[key]])) }; // the ranking stays the ranking
    location.hash = mode === 'combat' ? (next === 'ground' ? '#combat?battle=ground&board=ground' : '#combat?battle=air&board=aircraft') : buildModeHash('kobe', { ...defaults(), ...kept, ...board, battle: next === 'ground' ? 'ground' : kept?.battle || 'air' });
  });
  window.addEventListener('hashchange', route);
  window.addEventListener('popstate', route);
  window.addEventListener('pagehide', saveCombatViewState);
  window.addEventListener('pagehide', () => { try { sessionStorage.setItem(SCROLL_KEY, JSON.stringify({ mode, y: Math.round(window.scrollY) })); } catch {} });
  syncRuntimeButtons();
  watchDownload();
  byId('termPop')?.addEventListener('toggle', event => {
    if (event.newState === 'closed') termClosed = { key: event.target.dataset.key, at: performance.now() };
  });
  window.addEventListener('scroll', () => { if (byId('termPop')?.matches(':popover-open')) byId('termPop').hidePopover(); }, { passive: true });
  // The conditions stay in sight beside a long page. A rail taller than the window scrolls until its end shows, then stays.
  if (window.ResizeObserver && byId('sidebar')) new ResizeObserver(([rail]) => byId('sidebar').style.setProperty('--rail-h', Math.ceil(rail.target.offsetHeight) + 'px')).observe(byId('sidebar'));
  route();
  // Unpacking the sample blocks the page for a second or two: let it appear, and finish arriving, first.
  const shown = typeof requestAnimationFrame !== 'function' || document.hidden ? Promise.resolve()
    : Promise.race([new Promise(done => requestAnimationFrame(() => setTimeout(done, 0))), new Promise(done => setTimeout(done, 1500))]).then(() => document.documentElement.kobeArrival);
  shown.catch(() => {}).then(() => load()).catch(handleProblem);
  // Skip the poll while a data download is in flight: its request would queue
  // behind the large transfer and could time out although the link is fine.
  setInterval(() => {
    if (!document.hidden && config && !getChrome()?.net?.busy?.()) sync(false);
  }, 30000);
  window.addEventListener('online', () => { if (!online) { pollFailures = 0; if (config) sync(false); } });
  window.addEventListener('offline', () => { online = false; statusLine(); });
  setInterval(statusLine, 5000);
  // The estimate ages with the clock, not only with new data.
  setInterval(() => { if (!document.hidden && result) drawQueue().catch(() => {}); }, 60000);
}
