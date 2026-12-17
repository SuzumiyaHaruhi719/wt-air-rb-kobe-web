'use strict';

const $ = selector => document.querySelector(selector);
const $$ = selector => Array.from(document.querySelectorAll(selector));
const byId = id => document.getElementById(id);
const esc = value => String(value).replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
})[char]);
const icon = name => `<svg class="icon" aria-hidden="true"><use href="#${name}"/></svg>`;
const num = value => Number(value).toLocaleString('en-US');
const br = rank => (1 + Math.floor(rank / 3) + [0, .3, .7][rank % 3]).toFixed(1);
const pct = rate => rate == null ? '—' : rate > 0 && rate < .0005 ? '<0.1%' :
  rate < 1 && rate > .9995 ? '>99.9%' : (rate * 100).toFixed(1) + '%';
const signed = value => (value > 0 ? '+' : '') + value.toFixed(1);
const hourName = hour => String(hour).padStart(2, '0') + ':00';
const dateIn = (stamp, zone = state.tz) => new Intl.DateTimeFormat('zh-CN', {
  month:'2-digit', day:'2-digit', hour:'2-digit', minute:'2-digit', hourCycle:'h23', timeZone:zone
}).format(new Date(stamp * 1000));
const zones = {'Asia/Shanghai':'北京时间', 'America/New_York':'美东时间', UTC:'UTC'};
const sizeNames = ['', '单排', '双排', '三排', '四排'];
const titles = {combat:'空战历史 · 强度排行榜', kobe:'空战历史 · 科学分房', avoid:'空战历史 · 死敌规避', data:'分房机制与样本'};
const eventNames = {kobe:'科比率', wild:'野生科比率', physical:'含拖带科比率', comfy:'不坐牢舒适率', m0:'大班长率',
  whole:'整局遭遇率', enemy:'对面遭遇率', friend:'路人队友遭遇率'};
const primary = ['f_15ex', 'su_35s', 'mig_35', 'su_30sm', 'fa_18e_block_2', 'j_10c', 'rafale_c_f3', 'su_27sm', 'j_11a'];
const codes = {usa:'USA', germany:'GER', ussr:'USSR', britain:'GBR', japan:'JPN', china:'CHN',
  italy:'ITA', france:'FRA', sweden:'SWE', israel:'ISR'};
const defaults = () => ({
  vehicle:'f_15ex', rank:42, any:false, target:'su_35s', target_rank:'all', scope:'whole',
  size:'all', pool:'set', mate:'any', nations:[], tz:'Asia/Shanghai', hour:'all',
  objective:'kobe', sort:'model', showDecoy:true, min_sessions:'smart', s:'self', offset:0
});
const state = defaults();
let config, vehicles, dynamic, result, clockStatus, messageTimer;
let mode = 'kobe', requestId = 0, versionId = 0, searchIndex = 0;
let nationFilter = '', online = true;
const isAny = () => mode === 'kobe' && state.any;
const isAvoid = () => mode === 'avoid';
const maxBR = () => Math.max(42, ...config.ranks);

const flagShapes = {
  usa: '<path fill="#b23b49" d="M0 0h30v20H0z"/><path stroke="#fff" stroke-width="1.55" d="M0 2.3h30M0 5.4h30M0 8.5h30M0 11.6h30M0 14.7h30M0 17.8h30"/><path fill="#314674" d="M0 0h14v11H0z"/><path stroke="#fff" stroke-width="1.2" stroke-dasharray="1.3 1.7" d="M2 2h11M2 5h11M2 8h11"/>',
  germany:'<path d="M0 0h30v7H0z" fill="#171819"/><path d="M0 7h30v7H0z" fill="#d6413d"/><path d="M0 14h30v6H0z" fill="#f5c742"/>',
  ussr:'<path fill="#cf3437" d="M0 0h30v20H0z"/><path stroke="#ffd959" stroke-width="1.6" fill="none" d="m5 6 7 7M4 8l5-5m2 1C19 9 11 16 5 11l-2 3"/>',
  china:'<path fill="#d83a32" d="M0 0h30v20H0z"/><path fill="#ffe35d" d="m6 2 1.2 3.3H11L8 7.5 9 11 6 9l-3 2 1-3.5L1 5.3h3.8z"/><g fill="#ffe35d"><circle cx="13" cy="2" r="1"/><circle cx="16" cy="5" r="1"/><circle cx="16" cy="9" r="1"/><circle cx="13" cy="12" r="1"/></g>',
  france:'<path fill="#f8f8f5" d="M0 0h30v20H0z"/><path fill="#284890" d="M0 0h10v20H0z"/><path fill="#da3e45" d="M20 0h10v20H20z"/>',
  italy:'<path fill="#f8f8f5" d="M0 0h30v20H0z"/><path fill="#209456" d="M0 0h10v20H0z"/><path fill="#d64047" d="M20 0h10v20H20z"/>',
  japan:'<path fill="#fff" d="M0 0h30v20H0z"/><circle fill="#c62844" cx="15" cy="10" r="6"/>',
  sweden:'<path fill="#2064a0" d="M0 0h30v20H0z"/><path stroke="#ffcf3d" stroke-width="4" d="M11 0v20M0 10h30"/>',
  britain:'<path fill="#243f7d" d="M0 0h30v20H0z"/><path stroke="white" stroke-width="4" d="M0 0l30 20M0 20 30 0"/><path stroke="#cf3849" stroke-width="1.6" d="M0 0l30 20M0 20 30 0"/><path stroke="#fff" stroke-width="7" d="M0 10h30M15 0v20"/><path stroke="#cf3849" stroke-width="4" d="M0 10h30M15 0v20"/>',
  israel:'<path fill="white" d="M0 0h30v20H0z"/><path stroke="#254aa3" stroke-width="2.4" d="M0 3h30M0 17h30"/><path fill="none" stroke="#254aa3" d="m15 5 4 8h-8zM15 15l-4-8h8z"/>'
};
function flag(tag) {
  return `<svg viewBox="0 0 30 20" class="flag" aria-hidden="true">${flagShapes[tag] || ''}</svg>`;
}
function country(tag, full = false) {
  const nation = config.nations[tag];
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
  clearTimeout(messageTimer);
  $('#toast').textContent = text;
  $('#toast').hidden = false;
  messageTimer = setTimeout(() => { $('#toast').hidden = true; }, 3200);
}
function error(text = '') {
  $('#error').hidden = !text;
  $('#error').textContent = text;
}
async function api(path, options) {
  if (typeof window !== 'undefined' && window.KobeStaticAPI && window.KobeStaticAPI.isStaticMode()) {
    return window.KobeStaticAPI.request(path, options);
  }
  const response = await fetch('api/' + path, {cache:'no-store', ...options});
  const json = await response.json();
  if (!response.ok) throw new Error(json.error || '服务未响应');
  return json;
}

function normalize(text) {
  return text.toLowerCase().normalize('NFKC').replace(/[\s_./·-]/g, '');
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
  if (id.startsWith('ef_2000')) return vehicles[id].name.split(' ').slice(-1)[0] + (id.includes('aesa') ? ' AESA' : '');
  return vehicles[id].name.split(' ')[0];
}
function quick(id, target = 'vehicle', long = false) {
  const entry = vehicles[id];
  return `<button data-pick="${target}" data-id="${esc(id)}" aria-pressed="${state[target] === id}" title="${esc(entry.name)} · ${esc(id)}">${flag(entry.nation)}${esc(long ? entry.name : shortName(id))}</button>`;
}
function combobox(field) {
  const id = state[field], entry = vehicles[id];
  const isTarget = field === 'target';
  const label = isTarget ? '不想遇到的载具 B' : isAvoid() ? '我的载具 A' : '我的载具';
  const text = entry ? entry.name : '任意 15.0 顶喷';
  const prompt = isTarget ? '搜索天敌名称或编号' : '搜索载具、拼音或编号';
  const rank = state[isTarget ? 'target_rank' : 'rank'];
  return `<div class="picker">
    <div class="label"><label for="${field}">${label}</label>${isTarget ?
      '<button class="text-btn" data-pick="target" data-id="any15">任意 15.0</button>' :
      '<button class="text-btn" data-action="allJets">更多机型 ' + icon('right') + '</button>'}</div>
    <div class="search">${icon('search')}<input id="${field}" aria-label="${label}" value="${esc(text)}"
      data-lookup="${field}" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="${field}-options"
      placeholder="${prompt}" autocomplete="off" spellcheck="false">${isTarget ? '' : '<kbd>/</kbd>'}</div>
    <div class="suggest" id="${field}-options" hidden></div>
    ${entry ? `<div class="identity">${country(entry.nation, true)} <code>${esc(id)}</code>
      <strong>${rank === 'all' && entry.tiers.length > 1 ? '全部档位' : 'BR ' + br(rank === 'all' ? entry.tiers[0] : rank)}</strong></div>` : ''}
    ${entry ? tiers(entry, isTarget) : ''}
  </div>`;
}
function tiers(entry, isTarget) {
  const ref = dynamic[entry.id];
  if (entry.tiers.length < 2) return '';
  const field = isTarget ? 'target_rank' : 'rank';
  const pinned = config.meta.epoch_id === 1 && ref && !entry.drift;
  const options = entry.tiers.map(rank => {
    let text = '';
    if (pinned) {
      const triggers = ref.mods.filter(mod => mod.delta === rank - ref.base);
      const removed = ref.mods.filter(mod => mod.delta > rank - ref.base);
      if (triggers.length) text = '挂载 ' + triggers.map(mod => mod.name).join(' / ');
      else if (removed.length === 1) text = '卸下 ' + removed[0].name + (removed[0].remain ? '，保留 ' + removed[0].remain : '');
      else text = '不启用加权改装';
      if (triggers.length && removed.length) text += '，不含更高档';
    }
    return control(field, rank, `<b>${br(rank)}</b> ${esc(text)}`, `title="mrank ${rank} · ${num(entry.counts[rank] || 0)} 席"`);
  });
  if (isTarget) options.unshift(control(field, 'all', '任意挂载档位'));
  return `<div class="tiers"><div class="label">${pinned ? '动态挂载权重' : '已观测权重'}${pinned ?
    '<button class="text-btn" data-action="modHelp" data-id="' + esc(entry.id) + '">档位原理 ' + icon('info') + '</button>' : ''}</div>
    <div role="group" aria-label="动态权重">${options.join('')}</div>
    ${!isTarget && !isAvoid() ? '<button class="text-btn compare-btn" data-action="compare">' + icon('compare') + '对比该机高低挂载档位收益</button>' : ''}</div>`;
}
function search(field, keep = false) {
  const input = byId(field), container = byId(field + '-options');
  if (!input) return;
  const query = normalize(input.value);
  const options = Object.values(vehicles).filter(entry => (!nationFilter || entry.nation === nationFilter)
    && (!query || entry.tokens.some(term => term.includes(query))));
  options.sort((left, right) => Number(right.tokens.includes(query)) - Number(left.tokens.includes(query)) ||
    right.usage - left.usage);
  const filters = [''].concat(Object.keys(config.nations)).map(tag => `<button data-country="${tag}"
    data-field="${field}" aria-pressed="${nationFilter === tag}" title="${tag ? config.nations[tag].name : '全部国家'}">${tag ? config.nations[tag].short : '全部'}</button>`).join('');
  container.innerHTML = `<div class="countries">${filters}</div><div role="listbox" aria-label="搜索结果">${options.map((entry,index) =>
    `<button id="${field}-opt-${index}" role="option" tabindex="-1" data-pick="${field}" data-id="${esc(entry.id)}">
    ${flag(entry.nation)}<span>${esc(entry.name)}<small>${esc(entry.id)} · ${codes[entry.nation]}</small></span><b>${entry.tiers.map(br).join(' / ')}</b></button>`).join('')
    || '<p class="subtle">没有匹配载具，请试试其他编号或国家。</p>'}</div>`;
  input.setAttribute('aria-expanded', 'true');
  container.hidden = false;
  if (!keep) searchIndex = 0;
  markOption(input, false);
}
function markOption(input, scroll) {
  const items = byId(input.id + '-options').querySelectorAll('[role="option"]');
  if (!items.length) return;
  searchIndex = (searchIndex + items.length) % items.length;
  items.forEach((item, index) => item.setAttribute('aria-selected', index === searchIndex));
  input.setAttribute('aria-activedescendant', items[searchIndex].id);
  if (scroll) {
    const item = items[searchIndex], list = item.parentElement;
    if (item.offsetTop < list.scrollTop) list.scrollTop = item.offsetTop;
    if (item.offsetTop + item.offsetHeight > list.scrollTop + list.clientHeight)
      list.scrollTop = item.offsetTop + item.offsetHeight - list.clientHeight;
  }
}
function closeSearch() {
  for (const input of $$('[data-lookup]')) {
    const field = input.id;
    input.value = vehicles[state[field]]?.name || '任意 15.0 顶喷';
    input.setAttribute('aria-expanded', 'false');
    input.removeAttribute('aria-activedescendant');
    byId(field + '-options').hidden = true;
  }
}
function timeOptions() {
  const counts = config.meta.hours[state.tz];
  return [['all','全时段综合'], ['auto','自动推荐最佳时段'], ...counts.map((count, hour) =>
    [hour, hourName(hour) + ' – ' + hourName((hour + 1) % 24) + (count ? ' · ' + num(count) + ' 场' : ' · 待采样入库'), !count])];
}
function renderControls() {
  const avoid = isAvoid();
  const rank = state.rank;
  const teamRank = avoid && state.s !== 'self' ? state.s : rank;
  const primaryPicks = primary.filter(id => vehicles[id]).map(id => quick(id)).join('');
  const nationChips = Object.entries(config.nations).map(([tag, nation]) =>
    `<button data-nation="${tag}" title="${nation.name}" aria-pressed="${state.nations.includes(tag)}"
      ${state.nations.length === 3 ? 'disabled' : ''}>${country(tag)}</button>`).join('');
  const selected = state.nations.map((tag, index) =>
    `<button data-remove="${index}" aria-label="移除${config.nations[tag].name}">${country(tag)} ${icon('close')}</button>`).join('');
  const agnostic = `<div class="label">小队最高权重</div>${select('rank', config.ranks.map(value => [value, 'BR ' + br(value)]), '小队最高权重')}`;
  const aircraft = `${combobox('vehicle')}<div class="quick">${primaryPicks}</div>`;
  const squadRanks = Array.from({length:maxBR() - rank}, (_,index) => rank + index + 1);
  const band = meatBand(rank);
  const comfortHint = rank + 1 < maxBR()
    ? `舒适房包括 ${br(rank)} 大班长和 ${br(rank + 1)} 上一档。`
    : `舒适房只计 ${br(rank)} 大班长，${br(maxBR())} 撞顶算大壮丁。`;
  const goal = `<div class="label">科比口径</div>${rank < maxBR()
    ? segments('objective',{kobe:'科比率 · 推荐', wild:'野生科比率', comfy:'舒适房率', m0:'大班长率'},'科比口径','objectives')
    : segments('objective',{kobe:'科比率 · 推荐', wild:'野生科比率'},'科比口径','objectives')}
    <p class="hint">${state.objective === 'comfy' ? comfortHint : state.objective === 'm0' && rank < maxBR()
      ? `按房间最高 = ${br(rank)} 排序。肉架仅计对面 ${band.range}（减二/三档），${band.minus1Text} 减一档不算肉。`
      : `对面 ${band.range}（减二/三档）至少 4 架；${band.minus1Text} 减一档不算肉${state.objective === 'wild' ? '，剔除高权拖带' : ''}。`}</p>`;
  $('#controls').innerHTML = `<section class="fields">${isAny() ? agnostic : aircraft}
    ${avoid ? combobox('target') + segments('scope',{whole:'整局不遇',enemy:'对面不遇',friend:'路人队友不遇'},'规避范围') :
      toggle('any','不看具体飞机，仅按国家 / 权重查询')}</section>
    <section class="fields primary-fields">
      <div class="label">组队人数</div><div class="segments sizes" role="group" aria-label="组队人数">
        ${control('size','all','全部推荐') + [1,2,3,4].map(value => control('size',value,sizeNames[value],`aria-label="${sizeNames[value]} ${value} 人"`)).join('')}
      </div>
      <div class="upper-limit">${control('size','max2','最多 2 人')}${control('size','max3','最多 3 人')}</div>
      ${avoid ? `<div class="label">小队最高权重</div>${select('s',[['self', '队友不高于我 · ' + br(rank)], ...squadRanks.map(value =>
        [value,'队友最高 ' + br(value)])], '小队最高权重')}` : goal}
    </section>
    <div id="filterBody"><section class="fields">
      <div class="label">${isAny() ? '必须包含的国家' : '指定队友国家'}<small>可重复 · ${state.nations.length} / 3</small></div>
      <div class="country-grid">${nationChips}</div>
      ${selected ? '<div class="chosen">' + selected + '</div>' : ''}
      ${segments('pool',{set:'去重阵营池化',exact:'区分重复国家'},'阵容池化')}
      <p class="hint">${state.pool === 'set' ? '同人数合并美美德与美德德，降低小样本噪声。' : '美美德与美德德分开计算。'}</p>
      <div class="label">队友权重策略</div>
      ${select('mate',[['any','不限'],['full','全员同权 · ' + br(teamRank),teamRank !== rank],['decoy','含低权重队员 · 至少一人 ≤' + br(teamRank - 1)],
        ['one','仅低一档诱饵 · 最低 ' + br(teamRank - 1),teamRank > rank + 1]],'队友权重策略')}
      ${avoid ? '' : toggle('showDecoy','同时显示低权重诱饵僚机的加成对比')}
    </section>
    <section class="fields">
      <div class="label">游玩时段</div>${segments('tz',zones,'时区')}
      ${select('hour',timeOptions(),'游玩时段')}
      <small class="hint">北京时间 UTC+8 · 美东按当地夏令时换算。</small>
    </section></div>`;
}

function badge(row) {
  const good = row.stability === 'stable';
  const text = good ? '跨时段稳定' : row.stability === 'thin' ? '样本较少 · 仅供参考' : '波动风险';
  return `<span class="badge ${row.stability}" title="${row.reason} · ${num(row.sessions)} 场">${icon(good ? 'check' : 'warn')}${text}</span>`;
}
function metric(label, value, change = '', tone = '') {
  return `<div class="metric ${tone}"><span>${label}</span><strong>${value}</strong>${change}</div>`;
}
function delta(row, key, count = false, negative = false) {
  if (!row.solo) return '';
  const diff = row.prediction[key] - row.solo[key];
  const tone = Math.abs(diff) < .0005 ? '' : (negative ? diff < 0 : diff > 0) ? 'good' : 'bad';
  return `<small class="${tone}">较单排 ${signed(diff * (count ? 1 : 100))}${count ? ' 架' : '<span class="long-unit"> 个百分点</span><span class="short-unit"> pt</span>'}</small>`;
}
function recipe(row) {
  const seats = row.recipe.seats.slice();
  const focal = isAny() ? -1 : seats.findIndex(seat => seat.nation === vehicles[state.vehicle].nation && seat.rank === result.rank);
  if (focal > 0) seats.unshift(seats.splice(focal, 1)[0]);
  return seats.map((seat, index) =>
    `<span class="ticket ${seat.rank < result.s ? 'bait' : ''}">${country(seat.nation)}${focal !== -1 && index === 0 ? '<em>你</em>' : ''}<b>${br(seat.rank)}</b></span>`
  ).join('<span class="plus">+</span>');
}
function stacked(values, labels, colors) {
  return `<div class="stacked" role="img" aria-label="${esc(labels.map((label,index)=>label + pct(values[index])).join('，'))}">${values.map((value,index) =>
    `<span style="width:${Math.max(0, value * 100)}%;background:var(--${colors[index]})"></span>`).join('')}</div>
    <div class="legend">${labels.map((label,index) =>
    `<span><i style="background:var(--${colors[index]})"></i>${label} <b>${pct(values[index])}</b></span>`).join('')}</div>`;
}
function meatBand(s) {
  const low = Math.max(0, s - 3), high = Math.max(0, s - 2), minus1 = Math.max(0, s - 1);
  const range = low === high ? br(high) : `${br(low)}–${br(high)}`;
  return {low, high, minus1, range, minus1Text: br(minus1)};
}
function meatBar(row) {
  const pred = row.prediction, band = meatBand(result.s);
  const hitKey = result.event === 'wild' ? 'wild' : result.event === 'physical' ? 'physical' : 'kobe';
  const zeroKey = result.event === 'wild' ? 'wild_zero' : 'zero';
  const hit = pred[hitKey], empty = pred[zeroKey];
  const mid = Math.max(0, 1 - hit - empty);
  return stacked([hit, mid, empty],
    [`≥4 架 ${band.range} 科比`, `1–3 架 ${band.range}`, `0 架 ${band.range} 科比`],
    ['green','blue','red']);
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
      metric(up.label, pct(pred[up.key]), delta(row, up.key, false, true), 'prison');
    if (event === 'm0') return metric(`${br(result.s)} 大班长率`, pct(row.model), delta(row, 'm0'), 'main-number') +
      comfort + kobe;
    return metric(`${eventNames[event]} (${band.range})`, pct(row.model), delta(row, event), 'main-number') +
      metric(food, pred[countKey].toFixed(2) + '<em>架</em>', delta(row, countKey, true)) + comfort;
  }
  return metric(`${eventNames[event]} (${band.range})`, pct(row.model), delta(row, event), 'main-number') +
    metric(food, pred[countKey].toFixed(2) + '<em>架</em>', delta(row, countKey, true)) +
    metric('0 架肉坐牢率', pct(pred[zeroKey]), delta(row, zeroKey, false, true), 'prison');
}
function decoy(row) {
  if (isAvoid() || !state.showDecoy || row.k === 1) return '';
  const {full, one, decoy} = row.compare;
  const exact = result.s === maxBR() || state.mate === 'one';
  const other = exact ? one : decoy;
  const gain = other.rate - full.rate;
  const available = other.n && full.n;
  const title = '带 ' + (exact ? '' : '≤') + br(result.s - 1) + ' 诱饵';
  const sample = entry => `<span>${pct(entry.rate)} <small>(${num(entry.n)})</small></span>`;
  return `<div class="decoy"><span>${icon('compare')}同阵营实测</span>
    <span>全 ${br(result.s)} ${sample(full)}</span><span>${title} ${sample(other)}</span>
    <b class="${!available ? '' : gain < 0 ? 'bad' : 'good'}">${available ? signed(gain * 100) + ' 个百分点' : '缺对照样本'}</b>
    ${available && Math.min(full.n, other.n) < 15 ? '<small class="caution">样本偏浅</small>' : ''}</div>`;
}
function detailStats(row) {
  const pred = row.prediction;
  const band = meatBand(result.s);
  const feastKey = result.event === 'wild' ? 'wild_feast' : 'feast';
  const unit = result.unit === 'seats' ? '席' : '队';
  const [left, right] = row.halves;
  const half = (label, value) => `<div class="split"><span>${label}</span><div><i style="width:${(value.rate || 0)*100}%"></i></div><strong>${pct(value.rate)}</strong>
    <small>${num(value.hits)} / ${num(value.n)} · 基线 ${pct(value.baseline)}</small></div>`;
  const metrics = isAvoid() ? '' : `<div class="detail-metrics">
    ${metric('大肉率 · ≥7 架', pct(pred[feastKey]))}${metric(band.range + ' 敌机', pred.enemy.toFixed(2))}
    ${metric('野生 ' + band.range, pred.wild_mean.toFixed(2))}${metric('减一档 ' + band.minus1Text + '（不算肉）', pred.minus1.toFixed(2))}
    ${metric('己方 ' + band.range + ' 路人', pred.friend.toFixed(2))}${metric('敌我肉架净差', signed(pred.enemy - pred.friend))}
    ${metric('两侧肉占比差', signed(pred.net * 100) + ' pp')}${metric('在场 / 野生 ≥4', pct(pred.kobe) + ' / ' + pct(pred.wild))}
    </div>`;
  const route = row.templates.length ? '可进非混战模板 ' + row.templates.map(id => '#' + id).join('、') + ' 或混战' :
    '不符合 8 个非混战模板，历史上倾向混战';
  const share = state.pool === 'set' ? '相同人数与国家集合池化' : '区分国家重复次数';
  return `<div class="detail">
      ${metrics}
      <div class="audit">
        <div><h3>实测 ${num(row.hits)} / ${num(row.n)} ${unit} · ${pct(row.actual)}</h3>
        <p>Wilson 95% 区间 <b>${pct(row.wilson[0])} – ${pct(row.wilson[1])}</b></p>
        <p>${num(row.sessions)} 场独立录像 · 有效样本 n_eff ${row.n_eff.toFixed(1)}</p>
        ${state.sort === 'lower' ? '<p>保守排序分 ' + pct(row.score) + '</p>' : ''}</div>
        <div><h3>跨时段检验 · ${row.reason}</h3>${half('前半 H1', left)}${half('后半 H2', right)}</div>
      </div>
      <p>${share}。图示为最常见的具体配置（${num(row.recipe.n)} / ${num(row.n)} ${unit}），概率对应整组筛选样本。${route}。</p>
      ${!isAvoid() && row.compare.decoy.n ? `<p>全员同权 ${row.compare.full.hits}/${row.compare.full.n}；含 ≤${br(result.s-1)} 诱饵 ${row.compare.decoy.hits}/${row.compare.decoy.n}；仅低一档 ${row.compare.one.hits}/${row.compare.one.n}。同阵营对比不是因果增益。</p>` : ''}
      ${!isAvoid() && result.s < maxBR() ? meatBar(row) : ''}
      <p>${isAvoid() ? '整局包括自己及固定队友，路人队友已剔除小队。经验 0 次不是隔离证明。' :
      `科比率仅统计对面减二档与减三档（${band.range}）≥ 4 架，减一档（${band.minus1Text}）不计入肉。野生口径按敌方小队最高权重排除高权拖带。`} <a href="#data">查看分房原理</a></p>
    </div>`;
}
function keyFor(row) {
  return [mode,state.vehicle,result.rank,result.event,row.k,row.nations.join('-'),row.hour].join('_');
}
function card(row, index) {
  const number = result.offset + index + 1;
  const first = number === 1;
  const time = row.hour == null ? '' : `<span class="time">${icon('clock')}${hourName(row.hour)}</span>`;
  return `<article class="rec ${first ? 'best' : ''}" data-row="${keyFor(row)}">
    <div class="recipe"><span class="place">${String(number).padStart(2,'0')}</span>
      <strong>${sizeNames[row.k]}</strong>${time}<div class="tickets">${recipe(row)}</div>${badge(row)}</div>
    <div class="metrics">${topMetrics(row)}</div>
    ${!isAvoid() ? '<div class="rooms">' + (result.s < maxBR() ? regime(row) : meatBar(row)) + '</div>' : ''}
    ${decoy(row)}
    <details data-details="${keyFor(row)}"><summary>${icon('down')}<span class="disclosure"><span>展开</span><span>收起</span>详细数据与分房原理</span>
      <span>${num(row.sessions)} 场 · 实测 ${pct(row.actual)}</span></summary>${detailStats(row)}</details>
  </article>`;
}
function compact(row, index) {
  const pred = row.prediction;
  const count = pred[{physical:'deep',wild:'wild_mean'}[result.event] || 'enemy'];
  const up = !isAvoid() && result.s < maxBR() ? uptierMeta(result.s) : null;
  const info = isAvoid() ? '实测 ' + pct(row.actual) : up ?
    (result.event === 'comfy' ? up.label + ' ' + pct(pred[up.key]) : '舒适房率 ' + pct(pred.comfy)) : '场均 ' + count.toFixed(2) + ' 架';
  return `<details data-details="${keyFor(row)}" class="compact"><summary>
    <span class="place">${String(result.offset + index + 1).padStart(2,'0')}</span>
    <span>${sizeNames[row.k]}${row.hour != null ? ' · ' + hourName(row.hour) : ''}</span>
    <span class="tickets">${recipe(row)}</span><strong>${pct(row.model)}</strong><span>${info}</span>
    <small>${num(row.sessions)} 场</small>${badge(row)}${icon('down')}</summary>
    <div class="metrics">${topMetrics(row)}</div>${!isAvoid() ? (result.s < maxBR() ? regime(row) : meatBar(row)) : ''}${decoy(row)}${detailStats(row)}</details>`;
}
function exclusion() {
  if (!isAvoid()) return '';
  const rule = result.rule, squad = result.s;
  const ceiling = Math.min(squad + 3, maxBR());
  const low = Math.min(squad, rule.b_min, rule.safe_max) - 1;
  const high = Math.max(ceiling, rule.b_max) + 1;
  const position = rank => ((rank - low) * 100 / (high - low)).toFixed(2);
  const safe = rule.isolated;
  const options = rule.safe_tiers.filter(tier => !safe && (tier !== state.rank || state.s !== 'self')).map(tier =>
    `<button data-action="safe" data-rank="${tier}">切换到 ${br(tier)}，队友不高于我</button>`).join('');
  const target = state.target === 'any15' ? '任意 15.0 顶喷' : vehicles[state.target].name;
  const warning = rule.own_target ? '己方小队已包含目标，整局必遇。' :
    squad > rule.b_min + 3 ? '死敌最低档虽低于你超过 1.0，仍可能被高权重队友带入。' :
    '双方分房范围重叠。即使样本为 0 次，也不代表绝对遇不到。';
  return `<section class="rule panel ${safe ? 'safe' : ''}">
    <h2>${icon(safe ? 'shield' : 'warn')} ${safe ? '100% 物理规则绝对遇不到' : '不能保证避开'} <span>· ${esc(target)}</span></h2>
    <p>${safe ? '标准 Air RB 规则下，全队最高权重不超过 ' + br(rule.safe_max) + ' 即可隔离。' : warning}
    小队最高 ${br(squad)}，房间上限 ${br(ceiling)}，目标最低 ${br(rule.b_min)}。</p>
    <div class="ruler" aria-label="分房窗口">
      <div style="left:${position(squad)}%;width:${position(ceiling)-position(squad)}%"></div>
      <b style="left:${position(rule.b_min)}%"></b>
      <span style="left:clamp(58px,${position((squad + ceiling) / 2)}%,100% - 58px)">我方 ${br(squad)}${ceiling === squad ? '' : ' – ' + br(ceiling)}</span>
      <span style="left:clamp(33px,${position(rule.b_min)}%,100% - 33px)">目标 ${br(rule.b_min)}</span>
    </div>
    <div class="rule-foot"><code>s + 3 = ${squad} + 3 = ${squad + 3} ${safe ? '&lt;' : '≥'} ${rule.b_min} (b_min)</code>
      ${options}</div></section>`;
}
function sortFields() {
  return `<div class="sorting">${select('min_sessions', [['smart','优先 15 场以上'],['1','全部样本'],['15','≥15 场'],['30','≥30 场'],['100','≥100 场']], '最低样本数')}
    ${select('sort', [['model', isAvoid() ? '最低遭遇率' : '模型稳健排序'],['lower',isAvoid() ? '保守上界排序' : '保守下界排序'],
        ...(!isAvoid() ? [['count','场均敌菜排序']] : [])], '排序策略')}</div>`;
}
function updateResults() {
  const rows = result.rows;
  const name = isAny() ? '全部载具' : vehicles[state.vehicle].name;
  const sub = state.hour === 'all' ? '全时段' : state.hour === 'auto' ? '最佳时段 · ' + zones[state.tz] : zones[state.tz] + ' ' + hourName(state.hour);
  const header = `<div class="ranking-title"><div><h2>${isAvoid() ? '最低遭遇排行' : '推荐组队'} <span>${esc(name)} · ${br(result.rank)}</span></h2>
    <p>${sub} · ${result.total} 个组合 · ${state.pool === 'set' ? '同人数阵营池化' : '区分重复国家'}，展示常见搭配${result.relaxed ? ' · 不足 15 场，已显示全部' : ''}</p></div>${sortFields()}</div>`;
  const page = `<div class="pages"><span>${result.offset + 1}–${result.offset + rows.length} / ${num(result.total)}</span>
      <button class="outline" data-page="-1" ${!result.offset ? 'disabled' : ''}>上一页</button>
      <button class="outline" data-page="1" ${result.offset + rows.length >= result.total ? 'disabled' : ''}>下一页</button></div>`;
  $('#rule').innerHTML = exclusion() + (state.rank < 33 ? '<p class="coverage">该档位低于本库常规覆盖的 12.0。推演只反映已入库的高权重房，不代表完整分房概率。</p>' : '');
  $('#results').innerHTML = header + (rows.length ? `<div class="panel podium">${rows.slice(0,3).map(card).join('')}</div>
    ${rows.length > 3 ? `<div class="panel more"><h3>更多组合 · ${eventNames[result.event]}</h3>${rows.slice(3).map((row,index)=>compact(row,index+3)).join('')}</div>` : ''}
    ${result.total > 12 ? page : ''}` :
    `<div class="panel empty"><h3>${esc(result.empty || '暂无样本')}</h3><p>没有直接观测时不推断概率。</p>
      <button class="outline" data-action="loosen">放宽筛选，保留机型</button></div>`);
  $('#extra').innerHTML = `<p class="method">按真实小队入队统计，不把同队路人当作组队。${state.pool === 'set' ? '相同人数和国家集合合并，展示最常见搭配。' : ''}
    预测反映已观测分房，不等于胜率。${state.sort === 'lower' ? (isAvoid() ? '排序取模型与 Wilson 上界的较大值。' : '排序取模型与 Wilson 下界的较小值。') : ''}</p>`;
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
function paramsFor(overrides = {}) {
  const params = {vehicle:isAny() ? 'any' : state.vehicle, rank:state.rank, size:state.size, pool:state.pool,
    mate:state.mate, nations:state.nations.join(','), tz:state.tz, hour:state.hour, sort:state.sort,
    min_sessions:state.min_sessions === 'smart' ? 15 : state.min_sessions, offset:state.offset, limit:12};
  if (isAvoid()) Object.assign(params,{target:state.target, target_rank:state.target_rank, scope:state.scope, s:state.s === 'self' ? state.rank : state.s});
  else params.objective = state.objective;
  return new URLSearchParams({...params,...overrides});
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
  const page = await Promise.all(vehicle.tiers.map(rank => api('recommend?' + paramsFor({
    ...pair, rank, limit:1, offset:0, min_sessions:1, objective:compareObj
  }))));
  if (!$('#modal').open || page.some(r=>r.generation !== config.meta.generation)) return;
  const content = page.map(data => {
    const row = data.rows[0];
    const band = meatBand(data.rank);
    const up = data.rank < maxBR() ? uptierMeta(data.rank) : null;
    const worstCell = !row ? '' : up
      ? `${up.label} ${pct(row.prediction[up.key])}`
      : `0 架肉坐牢 ${pct(row.prediction[zeroField])}`;
    return `<tr><td><button class="outline" data-use="${data.rank}">${br(data.rank)}</button></td>${row ?
      `<td>${data.rank < maxBR() ? pct(row.prediction.m0) : '—'}</td><td>${up ? pct(row.prediction.comfy) : '—'}</td><td>${worstCell}</td><td>${pct(row.prediction[compareObj])} <small>(${band.range})</small></td>
      <td>${row.prediction[countField].toFixed(2)}</td><td>${num(row.sessions)}</td>` : '<td colspan="6">相同阵容暂无直接样本</td>'}</tr>`;
  }).join('');
  showModal('挂载档位对比 · ' + vehicle.name, `<p>${focused ? '固定当前首选的人数与国家搭配：' + focused.recipe.seats.map(seat=>config.nations[seat.nation].short).join(' + ') : '按当前筛选分别展示各档最佳组合'}。点击权重直接切换。</p>
    <div class="table-wrap"><table><thead><tr><th>档位</th><th>大班长率</th><th>不坐牢舒适率</th><th>大壮丁率 / 坐牢率</th><th>${eventNames[compareObj]}（减二/三档）</th><th>场均肉架</th><th>场次</th></tr></thead><tbody>${content}</tbody></table></div>
    <p class="hint">各档科比率统一按该档位减二档与减三档敌机 ≥ 4 架计算，减一档不计入肉；舒适房计大班长和未撞顶的上一档。上三档、上一档或上二档撞顶均算大壮丁。</p>
    ${config.meta.epoch_id === 1 && !vehicle.drift && dynamic[vehicle.id] ? modHelp(dynamic[vehicle.id]) : ''}`);
}
function population(type = 'seats') {
  const rows = config.dashboard.population;
  const highest = Math.max(...rows.map(row => row[type]));
  return rows.map(row => `<button class="pop" data-pop="${row.rank}" title="按 ${br(row.rank)} 查全阵营">
    <b>${br(row.rank)}</b><span><i style="width:${row[type]*100/highest}%"></i></span><strong>${num(row[type])}</strong></button>`).join('');
}
function renderDashboard() {
  const {meta, dashboard} = config;
  const counts = meta.hours[state.tz];
  const qmm = dashboard.qmm.map(row => `<details class="quota" data-details="qmm-${row.delta}"><summary>
    <b>Δ${row.delta}</b><span>${row.quota === 16 ? '无额外配额' : row.quota + ' 队锁'}</span>
    <strong>${pct(row.matches / meta.clean)}</strong><small>${num(row.matches)} 场</small>${icon('down')}</summary>
    <p>16 对 16：${num(row.within)} / ${num(row.sides)} 个队侧满足顶权小队数 ≤${row.quota}。按每侧分别计算，不代表两边顶权人数相同。</p></details>`).join('');
  const hours = counts.map((amount,hour) => `<button data-time="${hour}" title="${hourName(hour)} · ${amount ? num(amount)+' 场' : '待采样入库'}" ${!amount ? 'disabled' : ''}>
    <span style="height:${Math.max(1, amount / Math.max(...counts)*100)}%"></span><small>${hourName(hour).slice(0,2)}</small></button>`).join('');
  const refs = config.dynamic.map(entry => `<tr>
    <td>${country(entry.nation)}</td><td>${esc(entry.name)}<small>${esc(entry.id)}</small></td>
    <td>${entry.tiers.map(tier=>vehicles[entry.id]?.tiers.includes(tier) ? `<button class="outline" data-ref="${esc(entry.id)}" data-rank="${tier}">${br(tier)}</button>` : br(tier)).join(' / ')}</td>
    <td>${entry.mods.map(mod=>`<code>${esc(mod.id)} +${mod.delta}</code>`).join(' · ')}</td></tr>`).join('');
  const routing = config.templates.map((side,index) => `<li>${side.map(tag=>config.nations[tag].short).join(' + ')} <span>对</span> ${Object.keys(config.nations).filter(tag=>!side.includes(tag)).map(tag=>config.nations[tag].short).join(' + ')}</li>`).join('');
  $('#dashboard').innerHTML = `<div class="analytics">
    <section class="panel"><h2>权重人口分布</h2><div class="segments"><button data-chart="seats" aria-pressed="true">实战出场席位</button>
      <button data-chart="matches" aria-pressed="false">按房间最高权重</button></div><div id="pyramid">${population()}</div>
      <p class="hint">点击权重直接查全阵营。出场次数不是同时在线人数。</p></section>
    <section class="panel"><h2>QMM 分房跨度</h2><p>房间最高权重减去入队小队最高权重的最小值。展开查看 16v16 样本。</p>
      ${stacked(dashboard.qmm.map(row=>row.matches / meta.clean),['Δ0','Δ1','Δ2','Δ3'],['green','blue','amber','red'])}${qmm}
      <h3>覆盖时段 · ${zones[state.tz]}</h3><div class="hours">${hours}</div></section></div>
    <section class="panel"><h2>反幻觉检验 · 同一阵容，前后两半</h2>
      <p>按开局时间在 ${dateIn(meta.midpoint)} 切分，完整场次不拆开。前半 ${num(Math.floor(meta.clean / 2))} 场，后半 ${num(Math.ceil(meta.clean / 2))} 场。同权重、人数、时段和僚机策略的全部小队是基线。</p>
      <div id="cases" class="table-wrap"></div>
      <details class="explain"><summary>${icon('down')}如何判断稳定，为什么不只看命中率？</summary>
        <p>至少 30 场、n_eff ≥25、两半各至少 8 个观测、相对同类基线方向一致、两半相差 ≤20 个百分点、Wilson 区间宽度 ≤35 个百分点才标稳定。四排具体重复阵营常因样本不足而反转。</p>
        <p>指定飞机统计本机席位，仅按权重时每个实际入队小队计一次。n_eff = 总观测数² / 各局观测数平方和。模型先按人数与时段，再用阵营和机型收缩修正；规避模型用前半拟合并按后半 Brier 分选择平滑强度。前后半不是独立测试集，稳定也不是因果证明。</p></details>
    </section>
    <section class="panel"><h2>分房规则与数据来源</h2>
      <p>当前 epoch ${meta.epoch_id}，索引 ${num(meta.indexed)} 场，剔除不对称或未通过校验 ${num(meta.skipped)} 场。${meta.trimmed ? "仅展示最近 " + num(meta.clean) + " 场，另有 " + num(meta.trimmed) + " 场早期样本未展示。" : ""}${Object.entries(meta.versions).map(([version,count])=>esc(version)+' · '+num(count)+' 场').join('，')}。每 30 秒检查新入库录像。</p>
      <details class="explain"><summary>${icon('down')}wtmm 的 8 个非混战阵营模板</summary><p>下列模板覆盖离线 2.63 研究样本中 17,519 / 17,521 场无镜像对局（99.989%）。小队国家必须全部落在同一侧，否则 8 个模板均不匹配。另有对称混战，模板不是保证。</p><ol>${routing}</ol></details>
      <details class="explain"><summary>${icon('down')}中央匹配与亚服选项</summary><p>2.63 离线分析中，wtmm 中央匹配器分配全局会话（高位 0x0928cb88），客户端经 match.enqueue 提交 clusters: [US, EU, CIS, SA]，北美也记作 NA。SA 不在手动列表中。Auto 并入延迟中位数 ≤100 ms 的节点；若全部超出，取最低延迟 +25 ms 范围。不会强制进入 SA。</p></details>
    </section>
    <section class="panel"><h2>动态挂载权重 · ${config.dynamic.length} 款</h2>
      <p>2.63 资料表含空战未采样机型及直升机。基础 mrank + max(0, addMrank)，不叠加；可点击的档位可直接查询。以后续 epoch 的实际样本为准。</p>
      <div class="table-wrap"><table><thead><tr><th>阵营</th><th>载具</th><th>可选权重</th><th>游戏改装触发项</th></tr></thead><tbody>${refs}</tbody></table></div>
    </section>`;
}
async function auditCases(ticket) {
  const cases = [
    ['美 + 德','any',42,'usa,germany',2],['美 + 美 + 德','any',42,'usa,usa,germany',3],
    ['美 + 苏 + 中','any',42,'usa,ussr,china',3],['美 + 美 + 苏 + 中','any',42,'usa,usa,ussr',4],
    ['美 + 苏 + 苏 + 中','any',42,'usa,ussr,ussr',4],
    ['米格-35 + 美','mig_35',40,'usa',2],['苏-27SM + 美','su_27sm',39,'usa',2],
    ['美德 · 全 15.0','any',42,'usa,germany',2,'full'],['美德 · 带 14.7','any',42,'usa,germany',2,'one']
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
    `<table><thead><tr><th>具体阵容</th><th>口径</th><th>前半 H1</th><th>后半 H2</th><th>独立场次</th><th>检验</th></tr></thead><tbody>${lines.join('')}</tbody></table>`;
}

function statusLine() {
  if (!clockStatus) return;
  const live = clockStatus.source === 'live';
  const age = Math.max(0,Math.round(Date.now()/1000 - clockStatus.synced));
  const old = clockStatus.stale || !online;
  const cloud = typeof window !== 'undefined' && window.KobeStaticAPI && window.KobeStaticAPI.isStaticMode();
  const title = !online ? '连接中断' : clockStatus.stale ? '沿用上次快照' : cloud ? '云端同步' : live ? '实时同步' : '离线快照';
  const version = Object.keys(clockStatus.versions).at(-1);
  const time = age < 60 ? age + ' 秒前' : Math.floor(age / 60) + ' 分钟前';
  $('#source').className = 'source' + (live && !old ? '' : ' offline');
  $('#source').innerHTML = `<i></i><b>${title} · </b>${num(clockStatus.clean)} 场 <span>v${esc(version)} · ${time}</span>`;
  $('#source').title = '最近更新 ' + dateIn(clockStatus.synced) + ' · 每 30 秒检查一次';
}
function updateMeta() {
  const meta = config.meta;
  $('#title').textContent = titles[mode];
  $('#meta').innerHTML = `<span>Epoch ${meta.epoch_id}</span><span>${Object.keys(meta.versions).map(esc).join(' / ')}</span>
    <span>${num(meta.clean)} 场有效对局</span><span>${num(meta.seats)} 席</span>
    <span>${dateIn(meta.start)} – ${dateIn(meta.end)} · ${zones[state.tz]}</span>`;
  $('#lastSync').textContent = '自动检查间隔 30 秒 · 最近同步 ' + dateIn(meta.synced) + ' ' + zones[state.tz];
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
  if (Number.isInteger(state.hour) && !config.meta.hours[state.tz][state.hour]) state.hour = 'all';
}
// Rankings share the same generation as the matchmaking tools.
const cbFull={window:'all',lo:0,hi:45,minimum:'1'};
const cbDefaults={...cbFull,record:'all',board:'aircraft',era:'263',merge:'0',style:'robust',sort:'kd',direction:'desc',page:0};
const combatState={...cbDefaults};
const cbBoards={aircraft:'飞机强度榜',missiles:'导弹命中榜',players:'玩家战神榜',pvp:'最多杀局',ai:'单局对空 AI 榜',launches:'导弹发射对局榜'};
const cbWindows={'1d':'1天','7d':'1周','30d':'1月',all:'永久'};
const cbMetrics={kd:'KD',pvp:'纯对位 KD',kr:'KR',wr:'胜率',fire:'场均发射',evade:'场均规避',alive:'人均存活',n:'出击场次'};
const cbMissiles={kill:'玩家击毁率',hit:'物理命中率',hitKm:'平均命中发射距离',launchKm:'平均发射距离',travelKm:'平均 Travel 路程',maxLaunchKm:'最远发射击杀',maxTravelKm:'最远 Travel 击杀',n:'发射数',hits:'物理命中数',kills:'玩家击毁数'};
const cbFields={aircraft:cbMetrics,players:{craft:'主力机型',...cbMetrics},missiles:{guide:'制导类型',...cbMissiles}};
let cbLast;
const cbSub={sort:'n',direction:'desc'};
const cbHidden={};
for(const board of Object.keys(cbFields)) {
  let saved=[];
  try {saved=JSON.parse(localStorage.getItem('combat.columns.v1.'+board)||'[]');} catch {}
  cbHidden[board]=new Set(Array.isArray(saved)?saved:[]);
}
function cbToggleColumn(board,key) {
  const hidden=cbHidden[board];
  if (!key) hidden.clear();
  else if (hidden.has(key)) hidden.delete(key);
  else hidden.add(key);
  try {localStorage.setItem('combat.columns.v1.'+board,JSON.stringify([...hidden]));} catch {}
  preserveView(()=>renderCombat(cbLast));
}
function cbPicker(board,key) {
  return `<details class="cb-picker" data-details="cols-${esc(key)}"><summary>筛选表头 ${icon('down')}</summary>
    <div>${Object.entries(cbFields[board]).map(([k,v])=>`<label><input type="checkbox" data-field="${k}" data-list="${board}" ${cbHidden[board].has(k)?'':'checked'}>${v}</label>`).join('')}
    <button data-reset-cols="${board}">恢复默认列</button></div></details>`;
}
function cbVisible(board) {
  return Object.entries(board==='missiles'?cbMissiles:cbMetrics).filter(([key])=>!cbHidden[board]?.has(key));
}
function cbLayout(board) {
  const cols=cbVisible(board).map(([key])=>key.endsWith('Km')?'1.16fr':key==='alive'?'1.1fr':'.84fr');
  return `style="--stats:${cols.join(' ')||' '}"`;
}
function cbHeaders(board,sub=false) {
  const s=sub?cbSub:combatState;
  const name=sub?(combatState.board==='missiles'?'发射载机':'导弹型号'):board==='missiles'?'导弹型号':board==='players'?'玩家游戏 ID':'机型 / 权重';
  return `<div class="cb-grid cb-columns"><span>#</span><span>${name}</span>${cbVisible(board).map(([key,label])=>
    `<button ${sub?'data-subsort':'data-header'}="${key}" aria-pressed="${s.sort===key}">${label}${s.sort===key?(s.direction==='asc'?' ↑':' ↓'):''}</button>`).join('')}
    <span class="cb-bar-title">${board==='missiles'?'击毁 / 命中':'胜率分布'}</span><span></span></div>`;
}
function cbValues(v,board,sub=false,peaks=[],best=[]) {
  const [n,k,d,dp,w,l,f,e,t]=v,m=board==='missiles',s=sub?cbSub:combatState;
  const rate=w/Math.max(1,w+l);
  const peak=i=>peaks[i]==null?'—':peaks[i].toFixed(2)+' km';
  const dist=i=>v[i+1]?(v[i]/v[i+1]/1000).toFixed(2)+' km':'—';
  const shots=v[10]??n, hitMass=v[11]??k;
  const metrics=m?{kill:pct(d/shots),hit:pct(hitMass/shots),n:cbCount(n),hits:cbCount(k),kills:cbCount(d),
    launchKm:dist(4),hitKm:dist(6),travelKm:dist(8),maxLaunchKm:peak(0),maxTravelKm:peak(1)}:
    {kd:cbRate(k,Math.max(1,d)),pvp:cbRate(k,Math.max(1,dp)),kr:cbRate(k,n),wr:pct(rate),
    fire:cbRate(f,n),evade:cbRate(e,n),alive:cbTime(t/n),n:num(n)};
  return cbVisible(board).map(([key,label])=>{
    const index={launchKm:5,hitKm:7,travelKm:9}[key];
    const record=best[{maxLaunchKm:0,maxTravelKm:1}[key]];
    const tooltip=record?` title="${esc([record.launcher_game_id,cbCraft(record.launcher_craft),record.map_name].join(' · '))}"`:
      index?' title="有效样本 '+cbCount(v[index])+' 发"':'';
    return `<span data-col="${key}"${tooltip} class="${s.sort===key?'cb-active':''}"><small>${label}</small>${metrics[key]}</span>`;
  }).join('')+(m?cbBars(d/shots,hitMass/shots):cbBars(rate));
}
function cbGuide(cls) {
  if (cbHidden.missiles.has('guide')) return '';
  const guide={arh:'主动雷达 ARH',sarh:'半主动 SARH',ir:'红外 IR'}[cls];
  return guide?`<small class="cb-guide ${cls}">${guide}</small>`:'';
}
function cbSubtable(r,carrier) {
  const key=cbSub.sort;
  const items=r.parts.map((part,index)=>{
    const v=part.slice(1,-1),peaks=r.partMax?.[index]||[null,null];
    const score=key==='maxLaunchKm'?peaks[0]:key==='maxTravelKm'?peaks[1]:
      window.KobeStaticAPI.combatScore(v,[],key,false,true);
    return {id:part[0],v,cls:part.at(-1),peaks,score};
  }).filter(item=>item.v[0]>0);
  items.sort((a,b)=>(a.score==null)-(b.score==null)||(cbSub.direction==='asc'?a.score-b.score:b.score-a.score));
  if (!items.length) return '<small>暂无空对空导弹发射记录</small>';
  return `<section class="cb-sub" ${cbLayout('missiles')}>
    <header>${cbPicker('missiles',r.id+'-'+r.rank)}
    <select aria-label="明细排序" data-inner-sort>${Object.entries(cbMissiles).map(([k,label])=>`<option value="${k}" ${key===k?'selected':''}>${label}</option>`).join('')}</select>
    <button data-subsort="${key}" aria-label="切换明细排序方向">${cbSub.direction==='asc'?'↑':'↓'}</button></header>
    ${cbHeaders('missiles',true)}
    ${items.map(({id,v,cls,peaks},i)=>`<div class="cb-grid cb-item"><span class="cb-place">${i+1}</span><span class="cb-name"><b>${esc(carrier?cbCraft(id):cbWeapon(id))}</b>${cbGuide(cls)}</span>
      ${cbValues(v,'missiles',true,peaks)}<span class="cb-end"></span></div>`).join('')}</section>`;
}
function cbSubsort(key,header=true) {
  cbSub.direction=header&&key===cbSub.sort&&cbSub.direction==='desc'?'asc':'desc';
  cbSub.sort=key;
  preserveView(()=>renderCombat(cbLast));
}
const cbPresets=[['全量',0,45],['顶喷',41,42],['次顶',38,40],['中段',33,37],['12.0–15.0',33,42]];
const cbRate=(a,n,d=2)=>n?(a/n).toFixed(d):'—';
const cbTime=ms=>{
  if(!Number.isFinite(ms)) return '—';
  const s=Math.round(ms/1000);
  return Math.floor(s/60)+'分'+String(s%60).padStart(2,'0')+'秒';
};
const cbCount=n=>num(Math.round(n));
function cbCraft(id) {
  return vehicles[id]?.name || (id||'—').replaceAll('_',' ').toUpperCase();
}
function cbWeapon(id) {
  const names={us_aim9x_block_2_sidewinder:'AIM-9X',de_aim2000_iris_t:'IRIS-T',fr_r_550_magic_2:'Magic 2',fr_mica_em:'MICA EM',fr_mica_ir:'MICA IR',
    uk_aim132_asraam:'ASRAAM',r_darter:'R-Darter',il_derby:'Derby',su_rvv_ae:'RVV-AE',su_rvv_sd:'RVV-SD'};
  let label=names[id]||id.replace(/^(us|su|cn|fr|il|de|ir|jp|swd|uk|it)_/,'')
    .replace(/_(sidewinder|sparrow|dogfight|bol_pod|switzerland).*$/,'')
    .replace(/^(aim|pl|sd|rb|aam)_?(\d)/,'$1-$2').replaceAll('_','-').toUpperCase();
  if(id.endsWith('_switzerland')) label+=' · 瑞士';
  return label;
}
function cbSegments(key,items,label) {
  return `<div class="segments cb-${key}" role="group" aria-label="${label}">${Object.entries(items).map(([k,text])=>
    `<button data-cb="${key}" data-val="${k}" aria-pressed="${String(combatState[key])===k}">${text}</button>`).join('')}</div>`;
}
function cbSelect(key,options,label) {
  return `<select id="cb-${key}" aria-label="${label}" data-cb="${key}">${options.map(([k,text])=>
    `<option value="${k}" ${String(combatState[key])===String(k)?'selected':''}>${esc(text)}</option>`).join('')}</select>`;
}
function cbControls() {
  const s=combatState, ranks=Array.from({length:46},(_,i)=>[i,br(i)]);
  return `<div class="cb-controls panel"><div class="cb-line">
    ${cbSegments('board',cbBoards,'子榜切换')}
    <div class="cb-period">${cbSegments('window',cbWindows,'统计窗口')}
    ${cbSelect('era',[[263,'2.63 现役版本'],[261,'2.61 历史封存']],'游戏版本')}</div></div>
    <div class="cb-line cb-br"><div class="cb-range"><label for="cb-lo">权重区间</label>
    ${cbSelect('lo',ranks,'最低权重')}<span>至</span>${cbSelect('hi',ranks,'最高权重')}</div>
    <div class="cb-presets">${cbPresets.map(([name,lo,hi],i)=>`<button data-cb="preset" data-val="${i}" aria-pressed="${s.lo===lo&&s.hi===hi}">${name}${i>0&&i<4?`<span> ${br(lo)}–${br(hi)}</span>`:''}</button>`).join('')}</div>
    ${s.board==='aircraft'?cbSegments('merge',{'0':'拆分动态权重','1':'合并同机体'},'动态权重'):''}</div>
    </div>`;
}
function cbPace(d) {
  const [matches,spawned,fired,evaded,duration,alive]=d.room;
  const [n,,,,,,f,e,ms]=d.seat;
  const card=(title,val,unit,bottom,extra)=>`<article><h3>${title}</h3><strong>${val}</strong> <span>${unit}</span>
    <div>${bottom}</div><small>${extra}</small></article>`;
  return `<div class="panel cb-pace">
    ${card('导弹发射强度',cbRate(fired,matches,1),'发 / 局',`房间人均 <b>${cbRate(fired,spawned)}</b> 发`,`区间机型人均 ${cbRate(f,n)} 发`)}
    ${card('导弹规避强度',cbRate(evaded,matches,1),'次 / 局',`房间人均 <b>${cbRate(evaded,spawned)}</b> 次`,`区间机型人均 ${cbRate(e,n)} 次`)}
    ${card('战场存活时长',cbTime(ms/n),'人均',`整场 <b>${cbTime(duration/matches)}</b><span class="room-life"> · 房间人均 ${cbTime(alive/spawned)}</span>`,`全员累计 <span>${cbTime(alive/matches)}</span>`)}
    </div>`;
}
function cbRecordStrip(d) {
  const ids=Object.keys(d.by_missile||{}).sort((a,b)=>cbWeapon(a).localeCompare(cbWeapon(b),'zh-CN',{numeric:true}));
  if (!ids.includes(combatState.record)) combatState.record='all';
  const pair=d.by_missile?.[combatState.record];
  const options=[['all','全部导弹'],...ids.map(id=>[id,cbWeapon(id)])];
  return `<div class="cb-record-head"><h2>最远击杀记录</h2>
    <label>导弹型号 ${cbSelect('record',options,'最远击杀记录导弹型号')}</label></div>
    <div class="cb-records">${[0,1].map(path=>cbRecord(pair?[pair[path]]:d.records[path],path,pair?combatState.record:'')).join('')}</div>`;
}
function cbRecord(list,path,mid='',inline=false) {
  const title=path?'最远导弹飞行路程击杀记录':'最远发射距离击杀记录';
  const distance=r=>(path?r.missile_travel_km:r.launch_distance_km).toFixed(2);
  const other=r=>`${path?'发射距离':'飞行路程'} ${(path?r.launch_distance_km:r.missile_travel_km).toFixed(2)} km · ${r.flight_time_s.toFixed(2)} 秒`;
  const route=r=>`${esc(cbCraft(r.launcher_craft))} (${br(r.launcher_rank)}) <i>→</i> ${esc(cbWeapon(r.missile_id))} <i>→</i> ${esc(cbCraft(r.victim_craft))} (${br(r.victim_rank)})`;
  const pilots=r=>'<span class="cb-duel"><span>发射者 <b>'+esc(r.launcher_game_id||'—')+'</b></span><span>被击杀者 <b>'+esc(r.victim_game_id||'—')+'</b></span></span>';
  const place=r=>`${esc(r.map_name.replace(/^\[[^\]]*\] */,'')||'未知地图')} · ${new Date(r.start_time*1000).toISOString().slice(0,16).replace('T',' ')} UTC`;
  const r=list[0];
  if (!r) return `<div class="panel cb-record"><h3>${title}</h3><p>当前区间暂无通过轨迹校验的记录</p></div>`;
  const link=(v,i)=>`<span class="cb-replay"><button data-view-record="${path}-${i}" data-record-type="${esc(mid)}">当局战绩表</button>${cbDownload(v.game)}</span>`;
  if (inline) return `<article class="panel cb-record cb-type-card"><h3>${title}</h3>
    <div class="cb-distance"><strong>${distance(r)} <em>km</em></strong>${pilots(r)}</div>
    <p>${route(r)}</p><div class="cb-where"><small>${other(r)}</small><small>${place(r)}</small></div>
    <small>录像 ID <code>${esc(r.session_id)}</code></small>${link(r,0)}</article>`;
  return `<details class="panel cb-record" data-details="record-${path}">
    <summary><h3>${title}<span>Top ${list.length} ${icon('down')}</span></h3>
      <div class="cb-distance"><strong>${distance(r)} <em>km</em></strong>${pilots(r)}</div>
      <p>${route(r)}</p><div class="cb-where"><small>${other(r)}</small><small>${place(r)}</small></div>
    </summary>
    <ol>${list.map((v,i)=>`<li><div><b>${i+1}. ${distance(v)} km</b> ${pilots(v)}</div>${route(v)}
      <small>${other(v)} · ${place(v)}</small><small>录像 ID <code>${esc(v.session_id)}</code></small>
      ${link(v,i)}</li>`).join('')}</ol></details>`;
}
function cbBars(first,second) {
  const bar=(v,tone)=>`<i style="width:${Math.max(0,Math.min(100,v*100))}%;background:var(--${tone})"></i>`;
  return `<span class="cb-bars">${bar(first,'green')}${second==null?'':bar(second,'blue')}</span>`;
}
function cbBreakdown(r,board) {
  const [n,k,d,dp,w,l,f,e,t]=r.v, m=board==='missiles', player=board==='players';
  const mass=r.v[10]??n;
  const attribution=dp===mass?'<span>精确归属 <b>100%</b></span>':
    `<span>精确归属 <b>${pct(dp/mass)}</b></span><span>历史估算归属 <b>${pct(1-dp/mass)}</b></span>`;
  const summary=m?`${attribution}
    <span>发射 ${cbCount(n)} 发</span><span>物理命中 ${cbCount(k)} 发</span><span>击毁 ${cbCount(d)} 架</span>`:
    `<span>纯对位 KD <b>${cbRate(k,Math.max(1,dp))}</b> (${num(k)} / ${num(dp)})</span>
    <span>玩家击杀 / 总死亡 <b>${num(k)} / ${num(d)}</b></span><span>胜 / 负 / 平 ${num(w)} / ${num(l)} / ${num(n-w-l)}</span>
    <span>场均发射 ${cbRate(f,n)} 发</span><span>场均规避 ${cbRate(e,n)} 次</span><span>平均存活 ${cbTime(t/n)}</span>`;
  const body=player?r.parts.map(([id,a,b,c,,wins,losses])=>
    `<li><b>${esc(cbCraft(id))}</b><span>${num(a)} 场</span><span>KD ${cbRate(b,Math.max(1,c))}</span><span>KR ${cbRate(b,a)}</span><span>胜率 ${pct(wins/Math.max(1,wins+losses))}</span></li>`).join(''):'';
  const records=m?`<h3>${esc(cbWeapon(r.id))} · 该型导弹最远击杀纪录</h3><section class="cb-records cb-type-records">
    ${[0,1].map(i=>cbRecord(r.best?.[i]?[r.best[i]]:[],i,r.id,true)).join('')}</section>`:'';
  return `<div class="cb-detail"><div>${summary}</div>${records}<h3>${player?'主力使用机型明细':m?'主要发射载机':'主力导弹构成'}</h3>
    ${player?`<ul>${body}</ul>`:cbSubtable(r,m)}</div>`;
}
function cbRow(r,i,board) {
  const m=board==='missiles', player=board==='players';
  const vehicle=vehicles[r.id], title=m?cbWeapon(r.id):player?(r.name||'—'):cbCraft(r.id);
  const split=combatState.merge==='0', dynamicBr=split && vehicle && r.rank<Math.max(...vehicle.tiers);
  const badge=m?cbGuide(r.cls):player?cbHidden.players.has('craft')?'':
    `<small>${r.parts.slice(0,2).map(x=>esc(cbCraft(x[0]).split(' ')[0])).join(' · ')}</small>`:
    `<small class="cb-rank ${dynamicBr?'dynamic':''}">${split?br(r.rank)+(dynamicBr?' 动态':''):'合并'}</small>`;
  const values=cbValues(r.v,board,false,[r.maxLaunchKm,r.maxTravelKm],r.best);
  return `<details class="cb-row" data-details="${esc(r.id)}@${r.rank}">
    <summary class="cb-grid"><span class="cb-place">${i}</span>
      <span class="cb-name">${!m&&!player&&vehicle?flag(vehicle.nation):''}<b>${esc(title)}</b>${badge}</span>
      ${values}${icon('down')}</summary>${cbBreakdown(r,board)}</details>`;
}
function cbResult(team,winner) {
  return !winner?'平局':team===winner?'胜利':'失败';
}
function cbDownload(r) {
  if (!r.tag || !Number.isInteger(r.tag) || !/^[a-f0-9]{16}$/.test(r.id)) return '<small class="cb-pending">云端准备中</small>';
  return `<a class="cb-download" href="https://github.com/SuzumiyaHaruhi719/wt-air-rb-kobe-web/releases/download/tacview-acmi-v${r.tag}/${r.id}.zip.acmi" download rel="noopener noreferrer">↓ Tacview <small>.zip.acmi</small></a>`;
}
function cbScoreboard(r) {
  if(r.loadPlayers) return '<div class="cb-board-slot" role="status">正在载入当局战绩…</div>';
  const team=id=>{
    const rows=r.players.map((person,k)=>[person,k]).filter(([s])=>s[3]===id).sort(([a],[b])=>b[9]-a[9]);
    return `<section class="cb-team"><h3>队伍 ${id}　<span>${cbResult(id,r.winner)}</span> · ${rows.length} 人</h3>
      <table><thead><tr><th>玩家 ID / 机型</th><th>对空</th><th>对地</th><th>对空 AI</th><th>对海</th><th>死亡</th><th>发射</th><th>规避</th><th>得分</th></tr></thead>
      <tbody>${rows.map(([s,k])=>`<tr ${k===r.index?'class="cb-star"':''}><td>${esc(s[0]||'—')}<small>${esc(cbCraft(s[1]))} · ${s[2]?br(s[2]):'—'}</small></td>
        ${[...s.slice(4,9),s[11]??'—',s[12]??'—',s[9]].map(v=>`<td>${v}</td>`).join('')}</tr>`).join('')}</tbody></table></section>`;
  };
  return `<div class="cb-detail"><h3>当局玩家数据统计　<small>录像 ID　<code>${esc(r.id)}</code></small></h3>
    <div class="cb-scores">${team(1)}${team(2)}</div></div>`;
}
async function cbLoadBoard(slot,r) {
  if (!slot || !r || slot.dataset.loading) return;
  slot.dataset.loading='1';
  try {
    if (r.loadPlayers) await r.loadPlayers();
    if (slot.isConnected) slot.outerHTML=cbScoreboard(r);
  } catch(e) {
    delete slot.dataset.loading;
    slot.innerHTML=`${esc(e.message)} <button class="outline" data-retry-board>重新加载</button>`;
    slot.querySelector('button').addEventListener('click',()=>cbLoadBoard(slot,r),{once:true});
  }
}
document.addEventListener('toggle',event=>{
  const el=event.target;
  if(!el.open || !el.matches('.cb-match')) return;
  const r=cbLast?.rows.find(r=>r.id+'@'+r.index===el.dataset.details);
  cbLoadBoard(el.querySelector('.cb-board-slot'),r);
},true);
function cbLaunchMatch(r,i) {
  const p=r.players[r.index];
  return `<details class="cb-row cb-match cb-launch-match" data-details="${r.id}@${r.index}">
    <summary><span class="cb-place">${i}</span>
      <span class="cb-person"><b>${esc(p[0]||'—')}</b><small>发射最多 · ${esc(cbCraft(p[1]))} · ${p[11]} 发</small></span>
      <span class="cb-kills"><b>${r.total_launches}</b> 发空空弹</span>
      <span class="cb-other">队伍 1　${r.team_launches[0]} 发 · 队伍 2　${r.team_launches[1]} 发<small>对空玩家 ${r.total_kills} 架 · 房间 ${br(r.rank)}</small></span>
      <span class="cb-location">${esc(r.map.replace(/^\[[^\]]*\] */,'')||'未知地图')}<small>${cbTime(r.duration)}　${dateIn(r.ts)} ${esc(zones[state.tz])}</small></span>
      ${cbDownload(r)}${icon('down')}</summary>
    ${cbScoreboard(r)}</details>`;
}
function cbMatch(r,i,ai) {
  const p=r.players[r.index];
  return `<details class="cb-row cb-match" data-details="${r.id}@${r.index}">
    <summary><span class="cb-place">${i}</span>
      <span class="cb-person"><b>${esc(p[0]||'—')}</b><small>${esc(cbCraft(p[1]))} · ${br(p[2])}</small></span>
      <span class="cb-kills"><b>${p[ai?6:4]}</b> ${ai?'对空 AI':'对空玩家'}</span>
      <span class="cb-other">${ai?'对空 '+p[4]:'对空 AI '+p[6]} · 对地 ${p[5]} · 对海 ${p[7]} · 死亡 ${p[8]}</span>
      <span class="cb-location">${cbResult(p[3],r.winner)} · ${esc(r.map.replace(/^\[[^\]]*\] */,'')||'未知地图')}<small>${cbTime(r.duration)}　${dateIn(r.ts)}</small></span>
      ${cbDownload(r)}${icon('down')}</summary>
    ${cbScoreboard(r)}</details>`;
}
function cbPager(page,pages) {
  const btn=(dest,name,code)=>`<button class="outline" type="button" data-cb="page" data-val="${dest}" data-pager="${code}" ${dest===page?'disabled':''}>${name}</button>`;
  return `<form class="cb-pager" aria-label="排行榜分页">${btn(0,'首页','first')}${btn(Math.max(0,page-1),'上一页','prev')}
    <label><input aria-label="跳转页码" type="number" inputmode="numeric" min="1" max="${pages}" required value="${page+1}"><span> / ${pages}</span></label>
    <button class="outline" type="submit">跳转</button>
    ${btn(Math.min(pages-1,page+1),'下一页','next')}${btn(pages-1,'末页','last')}</form>`;
}
document.addEventListener('submit',event=>{
  if(!event.target.matches('.cb-pager'))return;
  event.preventDefault();
  cbChange('page',event.target.querySelector('input').valueAsNumber-1).catch(handleProblem);
});
function cbTable(d) {
  const s=combatState, m=s.board==='missiles', player=s.board==='players';
  const whole=s.board==='launches', hall=whole||['pvp','ai'].includes(s.board);
  const metric=m?cbMissiles:cbMetrics;
  const options=m?[5,10,50,100,200,500,2000]:player?[5,10,20,50,100]:[5,10,30,50,100,300,1000];
  const unit=m?'发':'场', page=d.page, pages=Math.ceil(d.total/25);
  const title=s.board==='pvp'?'单局最高击杀榜':s.board==='ai'?'最高单局对空 AI 击杀榜':cbBoards[s.board];
  const empty=whole?'当前区间暂无空空导弹发射记录':hall?'当前区间暂无单局击杀记录':'当前筛选下没有达到门槛的记录。可降低最低样本或扩大统计窗口。';
  const controls=whole?'<small>按房间最高权重筛选 · 两队真人发射合计 · 同发数先比对空玩家击杀数，再比用时短</small>':s.board==='pvp'?'<small>仅计对敌方真人玩家的空战击杀 · 同分先看死亡少，再看得分高、存活久</small>':hall?'<small>同击杀数优先死亡少、得分高、存活久的玩家</small>':`
    <div class="cb-sort">${cbPicker(s.board,'main')}
    ${cbSelect('minimum',[['1','不限门槛 · 全量'],['auto',s.minimum==='auto'?'自动 ≥'+d.threshold+unit:'自动适应'],...options.map(n=>[n,'≥'+n+unit])],'最低样本门槛')}
    ${cbSelect('sort',Object.entries(metric),'排序指标')}
    <button class="cb-order" data-header="${s.sort}" aria-label="切换排序方向">${s.direction==='asc'?'↑':'↓'}</button>
    ${cbSegments('style',{robust:'稳健置信排序',raw:'实测原值排序'},'排序方式')}</div>`;
  return `<section class="panel cb-table ${m?'cb-ammo':''} ${player?'cb-pilots':''}" id="cb-table" ${cbLayout(s.board)}>
    <div class="cb-table-head"><h2>${title} <small>${num(d.total)} 项${hall||s.minimum==='1'?'':' · ≥'+d.threshold+unit}</small></h2>${controls}</div>
    ${hall&&pages>10?cbPager(page,pages):''}
    ${hall?'':cbHeaders(s.board)}
    ${d.rows.map((r,i)=>whole?cbLaunchMatch(r,page*25+i+1):hall?cbMatch(r,page*25+i+1,s.board==='ai'):cbRow(r,page*25+i+1,s.board)).join('')||`<div class="empty">${empty}</div>`}
    ${pages>1?cbPager(page,pages):''}
    </section>`;
}
function renderCombat(d) {
  cbLast=d;
  const s=combatState;
  s.page=d.page;
  const full=s.window==='all' && d.room[0]===d.count && d.seat[0]===d.room[1];
  const narrowed=Object.keys(cbFull).some(k=>s[k]!==cbFull[k]);
  const summary=full?`全量 ${num(d.count)} 场 · ${num(d.seat[0])} 架次`:
    `已收录 ${num(d.count)} 场</span><span>当前筛选 ${num(d.room[0])} 场 · ${num(d.seat[0])} 架次`;
  $('#meta').innerHTML=`<span>2.${s.era.slice(1)} · ${summary}</span><span>${dateIn(d.asof)} ${zones[state.tz]}</span>`;
  $('#combat').innerHTML=`${cbControls()}
    <div class="cb-caption"><span>${full?'全部已收录对局 · 统计实际出击的真人玩家':'对局按房间最高权重 · 飞机、玩家和导弹按出击机型实际权重'}</span>
      ${narrowed?'<button class="outline cb-restore" data-cb="restore" data-val="all">恢复全量</button>':''}</div>
    ${cbPace(d)}${cbRecordStrip(d)}
    ${cbTable(d)}
    <details class="cb-notes" data-details="methods"><summary>${icon('info')} 统计口径与样本说明 ${icon('down')}</summary>
      <p>只统计实际出击的真人。单局对空 AI 榜仅统计敌方 AI 飞机，独立列出。其余榜单的击杀和命中限敌方真人飞机，排除 AI、友军、自毁及拦截弹体。KD 用全部死亡，纯对位 KD 只用被玩家击落数，分母最少取 1。KR 为场均玩家击杀。胜率按胜场除以胜负场，平局单列。</p>
      <p>导弹每发最多计一次击毁和一次命中。物理命中包括击毁、重创及临界伤害。已补齐挂载和发射记录的对局逐架核对发射总数，整局通过后更新。${d.pending?
        `当前机型权重区间内，${num(d.seat[6])} 发中有 ${num(d.pending)} 发旧录像待核实型号。命中和未命中均保留，按同版本、机型、实际权重和制导特征的携带比例分配，缺少样本时均分。计数用最大余数法取整，比率和距离使用取整前权重。`:
        d.seat[6]?'当前筛选范围内的发射均有唯一型号。':''}</p>
      <p>稳健排序对 KD 和 KR 加入 20 个区间平均样本，对胜率和命中、击毁率使用 95% Wilson 下界。表中展示实测值。时间窗口以录像开局时间为准，1天、1周、1月分别回溯 24、168、720 小时。默认展示全部样本，可按出击场次或发射数设置门槛。仅代表已量化录像，回填中样本分布会变化。</p>
      <p>平均发射距离只计能确定敌方真人目标的发射，取发射瞬间双方的三维直线距离。平均命中发射距离只计可定位的命中。平均 Travel 路程取有效弹道至命中或飞行结束的弧长。悬停距离可查看有效样本。最远记录另需通过两端位置和轨迹连续性校验。</p></details>`;
}
function cbChange(key,value) {
  const s=combatState;
  if (key==='record') {
    s.record=Object.hasOwn(cbLast.by_missile||{},value)?value:'all';
    history.replaceState(null,'','#combat?'+new URLSearchParams(s));
    preserveView(()=>renderCombat(cbLast));
    return Promise.resolve();
  }
  s.page=0;
  if (key==='board') {
    if (s.board!==value) { s.sort=value==='missiles'?'kill':'kd'; s.minimum='1'; s.direction='desc'; }
    s.board=value;
  } else if (key==='header'||key==='sort') {
    s.direction=key==='header'&&s.sort===value&&s.direction==='desc'?'asc':'desc';
    s.sort=value;
  } else if (key==='restore') Object.assign(s,cbFull);
  else if (key==='preset') [,s.lo,s.hi]=cbPresets[+value];
  else if (key==='lo' || key==='hi') {
    s[key]=+value;
    if (s.lo>s.hi) s[key==='lo'?'hi':'lo']=+value;
  } else s[key]=key==='page'?+value:value;
  history.replaceState(null,'','#combat?'+new URLSearchParams(s));
  return calculate().then(()=>{ if (key==='page') $('#cb-table').scrollIntoView({block:'start'}); });
}
function readCombatHash() {
  const params=new URLSearchParams(location.hash.split('?')[1]||'');
  const s=Object.assign(combatState,cbDefaults);
  for (const key of ['board','window','era','merge','minimum','style','sort','direction','lo','hi','page']) {
    const v=params.get(key);
    if (v==null) continue;
    const choices={board:Object.keys(cbBoards),window:Object.keys(cbWindows),era:['261','263'],merge:['0','1'],
      direction:['asc','desc'],style:['raw','robust'],sort:Object.keys(s.board==='missiles'?cbMissiles:cbMetrics),
      minimum:['1','auto','5','10','20','30','50','100','200','300','500','1000','2000']};
    if (choices[key]?.includes(v)) s[key]=v;
    if (['lo','hi'].includes(key) && /^\d+$/.test(v) && +v>=0 && +v<=45) s[key]=+v;
    if (key==='page' && /^\d{1,6}$/.test(v)) s.page=+v;
  }
  const mid=params.get('record');
  if (mid && /^[a-z0-9_]{1,96}$/.test(mid)) s.record=mid;
  if (s.lo>s.hi) [s.lo,s.hi]=[s.hi,s.lo];
  if (!Object.hasOwn(s.board==='missiles'?cbMissiles:cbMetrics,s.sort)) s.sort=s.board==='missiles'?'kill':'kd';
}


function preserveView(render) {
  const container = mode === 'combat' ? $('#combat') : mode === 'data' ? $('#dashboard') : $('#results');
  const open = [...container.querySelectorAll('details[open]')].map(details => details.dataset.details || details.querySelector('summary').textContent);
  const focused = document.activeElement;
  const focusedId = focused.id;
  const key = focused.closest('details')?.dataset.details;
  const top = window.scrollY;
  const chart = $('[data-chart][aria-pressed=true]')?.dataset.chart;
  render();
  for (const details of container.querySelectorAll('details')) {
    if (open.includes(details.dataset.details || details.querySelector('summary').textContent)) details.open = true;
  }
  if (chart && byId('pyramid')) showChart(chart);
  if (focusedId && !focused.isConnected) byId(focusedId)?.focus({preventScroll:true});
  if (key && !focused.isConnected) [...container.querySelectorAll('details')].find(d=>d.dataset.details===key)?.querySelector('summary')?.focus({preventScroll:true});
  if (Math.abs(window.scrollY - top) > 1) window.scrollTo({top,behavior:'instant'});
}
async function calculate(background = false) {
  const ticket = ++requestId;
  error();
  if (mode === 'combat') {
    const params = new URLSearchParams(combatState);
    const active = $('#combat .cb-row[open]');
    if (background && active) params.set('focus', active.dataset.details);
    const response = await api('combat?' + params);
    if (ticket !== requestId) return;
    if (background) preserveView(() => renderCombat(response));
    else renderCombat(response);
    return;
  }
  if (mode === 'data') {
    if (background) preserveView(renderDashboard);
    else renderDashboard();
    await auditCases(ticket);
    return;
  }
  const apiMode = isAvoid() ? 'avoid' : 'recommend';
  $('#results').setAttribute('aria-busy','true');
  let data = await api(apiMode + '?' + paramsFor());
  if (ticket !== requestId) return;
  if (!data.total && state.min_sessions === 'smart') {
    data = await api(apiMode + '?' + paramsFor({min_sessions:1}));
    data.relaxed = true;
  }
  if (ticket !== requestId) return;
  if (!data.rows.length && state.offset > 0) {
    state.offset = 0;
    return calculate(background);
  }
  if (data.generation !== config.meta.generation) return load(true);
  result = data;
  if (background) preserveView(updateResults);
  else updateResults();
  $('#results').setAttribute('aria-busy','false');
}
function draw() {
  validateState();
  updateMeta();
  $('#workspace').hidden = mode === 'data' || mode === 'combat';
  $('.server-note').hidden = mode === 'combat';
  $('#combat').hidden = mode !== 'combat';
  $('#dashboard').hidden = mode !== 'data';
  for (const item of $$('[data-mode]')) {
    if (mode === item.dataset.mode) item.setAttribute('aria-current','page');
    else item.removeAttribute('aria-current');
  }
  if (mode !== 'data' && mode !== 'combat') renderControls();
  return calculate();
}
async function load(background = false) {
  const id = ++versionId;
  const incoming = await api('config');
  if (id !== versionId) return;
  const prior = {...state};
  const previousCap = config && maxBR();
  const priorEpoch = config?.meta.epoch_id;
  config = incoming;
  clockStatus = config.meta;
  online = true;
  vehicles = Object.fromEntries(config.vehicles.map(entry => [entry.id,entry]));
  dynamic = Object.fromEntries(config.dynamic.map(entry => [entry.id,entry]));
  for (const entry of config.vehicles) {
    entry.tokens = tokens(entry);
    entry.usage = Object.values(entry.counts).reduce((sum,count) => sum + count,0);
  }
  validateState();
  if (!background) return draw();
  updateMeta();
  if (mode !== 'data' && mode !== 'combat') {
    const reset = ['vehicle','target','rank','s','target_rank','hour','objective'].some(key=>prior[key] !== state[key]);
    if (reset || previousCap !== maxBR() || priorEpoch !== config.meta.epoch_id) {
      renderControls();
      if (reset) toast('新样本不再覆盖原筛选，已调整至可用档位。');
    } else {
      const hours = $('#sel-hour');
      if (hours && document.activeElement !== hours) hours.outerHTML = select('hour', timeOptions(), '游玩时段');
      const ranks = $('#sel-rank');
      if (ranks && document.activeElement !== ranks) ranks.outerHTML = select('rank',config.ranks.map(rank=>[rank,'BR ' + br(rank)]),'小队最高权重');
      for (const input of $$('[data-lookup]')) {
        const entry = vehicles[state[input.id]];
        if (entry && input.getAttribute('aria-expanded') !== 'true' && input !== document.activeElement)
          input.closest('.picker').outerHTML = combobox(input.id);
      }
    }
  }
  await calculate(true);
  if ($('#modal').open && $('#modal [data-use]')) {
    if (prior.vehicle === state.vehicle && mode === 'kobe' && !isAny()) await compareTiers();
    else $('#modal').close();
  }
}
async function sync(manual) {
  try {
    if (manual) {
      $('#sync').disabled = true;
      $('#sync span').textContent = '同步中…';
    }
    const status = await api(manual ? 'reload' : 'health', manual ? {method:'POST'} : {});
    online = true;
    if (!config || status.generation !== config.meta.generation ||
        status.clean !== config.meta.clean || status.synced !== config.meta.synced)
      await load(Boolean(config));
    else { clockStatus = status; statusLine(); }
    if (manual) error();
    if (manual) toast('已同步 ' + num(status.clean) + ' 场有效录像 · ' + (status.load_ms / 1000).toFixed(1) + ' 秒');
  } catch (problem) {
    online = false;
    statusLine();
    if (manual || !config) error(problem.message);
  } finally {
    if (manual) {
      $('#sync').disabled = false;
      $('#sync span').textContent = '立即同步';
    }
  }
}
function pick(field, id) {
  if (field === 'target') {
    state.target = id;
    state.target_rank = 'all';
  } else {
    state.vehicle = id;
    state.rank = Math.max(...vehicles[id].tiers);
    state.any = false;
    state.s = 'self';
  }
}
function change(key, value) {
  if (key === 'tz' && Number.isInteger(state.hour)) {
    const stamp = config.meta.end;
    const hour = zone => Number(new Intl.DateTimeFormat('en-GB', {hour:'2-digit', hourCycle:'h23', timeZone:zone}).format(new Date(stamp * 1000)));
    state.hour = (state.hour + hour(value) - hour(state.tz) + 24) % 24;
  }
  if (['rank','target_rank','s','hour'].includes(key) && /^\d+$/.test(value)) value = Number(value);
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
  validateState();
  updateMeta();
  const needsRender = !['sort','min_sessions','showDecoy','hour','mate'].includes(restore);
  if (needsRender) renderControls();
  if (restore && needsRender) {
    const button = [...document.querySelectorAll('[data-set]')].find(item=>item.dataset.set === restore && item.getAttribute('aria-pressed') === 'true');
    (button || byId('sel-' + restore) || document.querySelector('[data-switch="' + restore + '"]'))?.focus({preventScroll:true});
  }
  await calculate();
}
function showChart(type) {
  for (const item of $$('[data-chart]')) item.setAttribute('aria-pressed',item.dataset.chart === type);
  $('#pyramid').innerHTML = population(type);
}
function openKobe() {
  state.offset = 0;
  if (mode !== 'kobe') location.hash = 'kobe';
  else return draw();
}
function listJets() {
  const tags = Object.keys(config.nations);
  showModal('热门载具 · 全阵营', tags.map(tag => {
    const ids = config.quick.filter(id=>vehicles[id].nation === tag);
    return ids.length ? `<h3>${country(tag,true)} · ${config.nations[tag].name}</h3><div class="quick expanded">${ids.map(id=>quick(id,'vehicle',true)).join('')}</div>` : '';
  }).join(''));
}
async function click(event) {
  document.querySelectorAll('.cb-picker[open]').forEach(p=>{if(!p.contains(event.target)) p.open=false;});
  const item = event.target.closest('button');
  if (!event.target.closest('.picker')) closeSearch();
  if (!item || item.disabled) return;
  const data = item.dataset;
  if (data.viewRecord) {
    const [path,n]=data.viewRecord.split('-').map(Number);
    const record=data.recordType?cbLast.by_missile[data.recordType]?.[path]:cbLast.records[path][n];
    if (!record) return;
    showModal('录像战绩 · '+record.map_name,cbDownload(record.game)+cbScoreboard(record.game));
    return cbLoadBoard($('#modal-body .cb-board-slot'),record.game);
  }
  if (data.header) return cbChange('header',data.header);
  if (data.subsort) return cbSubsort(data.subsort);
  if (data.resetCols) return cbToggleColumn(data.resetCols);
  if (data.cb) return cbChange(data.cb,data.val);
  if (item.id === 'sync') return sync(true);
  if (item.id === 'dismiss') return $('#modal').close();
  if (item.id === 'filters') {
    const opened = $('#sidebar').classList.toggle('expanded');
    item.setAttribute('aria-expanded', opened);
    item.innerHTML = (opened ? '收起筛选' : '更多筛选') + icon('down');
    return;
  }
  if (item.id === 'reset') {
    Object.assign(state,defaults());
    return draw();
  }
  if (data.page) {
    state.offset = Math.max(0,state.offset + Number(data.page) * 12);
    await calculate();
    $('#results').scrollIntoView({block:'start'});
    return;
  }
  if (data.chart) return showChart(data.chart);
  if (data.pop || data.ref || data.time) {
    Object.assign(state,defaults(),{tz:state.tz});
    if (data.ref) {
      pick('vehicle',data.ref);
      state.rank = Number(data.rank);
    }
    if (data.pop) {
      state.any = true;
      state.rank = Number(data.pop);
    }
    if (data.time) state.hour = Number(data.time);
    return openKobe();
  }
  if ('country' in data) {
    nationFilter = data.country;
    search(data.field);
    return;
  }
  if (data.action === 'allJets') return listJets();
  if (data.action === 'modHelp') return showModal(vehicles[data.id].name,modHelp(dynamic[data.id]));
  if (data.action === 'compare') return compareTiers();
  if (data.action === 'safe') {
    state.s = 'self';
    state.rank = Number(data.rank);
  } else if (data.action === 'loosen') {
    Object.assign(state,{size:'all',mate:'any',nations:[],hour:'all',min_sessions:'1',s:'self'});
  } else if (data.use) {
    $('#modal').close();
    change('rank',data.use);
  } else if (data.pick) {
    if ($('#modal').open) $('#modal').close();
    pick(data.pick,data.id);
  } else if (data.nation && state.nations.length < 3) state.nations.push(data.nation);
  else if ('remove' in data) state.nations.splice(Number(data.remove),1);
  else if (data.set) change(data.set,data.value);
  else return;
  await changed(data.set);
}
function handleProblem(problem) {
  error(problem.message || '无法获取本地数据，请稍后重试。');
  $('#results').setAttribute('aria-busy','false');
}
document.addEventListener('click',event=>click(event).catch(handleProblem));
document.addEventListener('change',event=>{
  const input = event.target;
  if (input.dataset.field) return cbToggleColumn(input.dataset.list,input.dataset.field);
  if (input.hasAttribute('data-inner-sort')) return cbSubsort(input.value,false);
  if (input.dataset.cb) return cbChange(input.dataset.cb,input.value).catch(handleProblem);
  if (input.dataset.choice || input.dataset.switch) {
    const key = input.dataset.choice || input.dataset.switch;
    change(key,input.dataset.switch ? input.checked : input.value);
    changed(key).catch(handleProblem);
  }
});
document.addEventListener('focusin',event=>{
  const input = event.target;
  if (input.dataset.lookup) {
    closeSearch();
    input.value = '';
    nationFilter = '';
    search(input.id);
  } else if (!input.closest('.suggest')) closeSearch();
});
document.addEventListener('pointerdown',event=>{
  if (event.target.closest('.suggest')) event.preventDefault();
});
document.addEventListener('input',event=>{
  if (event.target.dataset.lookup) search(event.target.id);
});
document.addEventListener('keydown',event=>{
  if ($('#modal').open || mode === 'data' || mode === 'combat' || event.ctrlKey || event.metaKey || event.altKey) return;
  const input = event.target;
  if (event.key === 'Escape' && input.closest('.suggest')) {
    const field = input.closest('.picker').querySelector('input');
    field.focus();
    closeSearch();
    field.blur();
  } else if (event.key === '/' && !input.matches('input,textarea,select')) {
    event.preventDefault();
    $('#vehicle')?.focus();
  } else if (input.dataset.lookup) {
    if (event.key === 'Escape') {
      closeSearch();
      input.blur();
    }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      searchIndex += event.key === 'ArrowUp' ? -1 : 1;
      markOption(input,true);
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      const option = byId(input.id + '-options').querySelector('[aria-selected="true"]');
      if (option) option.click();
    }
  }
});
function route() {
  const hash = location.hash.split('?')[0];
  mode = ['#avoid','#data','#combat'].includes(hash) ? hash.slice(1) : 'kobe';
  if (mode === 'combat') readCombatHash();
  state.offset = 0;
  if (config) draw().catch(handleProblem);
}
window.addEventListener('hashchange',route);
route();
load().catch(handleProblem);
setInterval(()=>sync(false),30000);
setInterval(statusLine,5000);
