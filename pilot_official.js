// 官方生涯战绩 on a dossier: one lookup per pilot at the player-stats service (services/player-stats/README.md).
// pilot.js loads this file only when it has the service's address. Only the public 16-character key is sent.
// The section appears once the service says it is switched on, and stays out of the page otherwise.
import { craftName } from './share-names.js?v=ia-1';

const MODES = [['arcade', '街机'], ['realistic', '历史'], ['simulator', '全真']];
const AIR = new Set(['plane', 'heli', 'unknown']); // the service counts vehicles it does not know yet as aircraft
const KIND = { tank: '坦克', ship: '舰船', infantry: '步兵', heli: '直升机' };
const COLUMNS = [['name', '载具'], ['sorties', '出击'], ['rate', '胜率'], ['deaths', '死亡'], ['airKills', '对空击杀', '含 AI'], ['groundKills', '对地击毁', '含 AI'], ['navalKills', '对海击沉', '含 AI']];
const STEPS = [10, 60, 260, 760, 1760, Infinity]; // rows on show; each press of the button goes one step further
const MIN_N = 30; // same rule as the tables above: fewer results never lead a ranking by win rate
const WAIT = 30000;

// ── Names: the site's own list, otherwise the game's id written the way the vehicle is spelled ──────
const NATION = { us: '美国', ussr: '苏联', germ: '德国', uk: '英国', jp: '日本', cn: '中国', it: '意大利', fr: '法国', sw: '瑞典', il: '以色列' };
const nationOf = (id, cls) => (AIR.has(cls) ? '' : NATION[id.split('_')[0]] || ''); // tanks and ships carry it in front
const LANDS = { usa: '美国', ussr: '苏联', germany: '德国', german: '德国', luftwaffe: '德国', britain: '英国', uk: '英国', japan: '日本', china: '中国', italy: '意大利', france: '法国', sweden: '瑞典', iaf: '以色列', israel: '以色列', finland: '芬兰', hungary: '匈牙利', netherlands: '荷兰', belgium: '比利时', norway: '挪威', switzerland: '瑞士', spain: '西班牙', greece: '希腊', thailand: '泰国', indonesia: '印尼', malaysia: '马来西亚', india: '印度', pakistan: '巴基斯坦', canada: '加拿大', egypt: '埃及', venezuela: '委内瑞拉', killstreak: '连杀奖励', event: '活动' };
const SPELL = { mig: 'MiG', lagg: 'LaGG', mk: 'Mk', ausf: 'Ausf', pzkpfw: 'Pz.Kpfw.', sdkfz: 'Sd.Kfz.', kv: 'KV', usmc: 'USMC', ...Object.fromEntries('chi ha ho ni ke ri nu to ro he von der jet kal al typ mod gay'.split(' ').map(w => [w, w[0].toUpperCase() + w.slice(1)])) };
const TITLE = /^(?:yak|tu|il|su|la|pe|ba|bf|fw|ju|he|me|hs|ta|do|ki|ka|mi|an|ar|be|po|pr|no|re)$/;
export function vehicleName(id, cls) {
  const listed = craftName(id);
  if (listed !== String(id).replace(/_/g, ' ').toUpperCase()) return listed;
  const words = String(id).split('_').filter(Boolean), notes = [];
  if (nationOf(id, cls) && words.length > 1) words.shift();
  while (words.length > 1 && LANDS[words.at(-1).toLowerCase()]) notes.unshift(LANDS[words.pop().toLowerCase()]);
  const spell = w => w.split('-').map(part => part.replace(/^[a-z]+/i, (head, _, all) => {
    const low = head.toLowerCase();
    if (SPELL[low]) return SPELL[low];
    if (TITLE.test(low)) return low[0].toUpperCase() + low.slice(1);
    return head.length > 3 ? low[0].toUpperCase() + low.slice(1) : head.toUpperCase();
  }).replace(/(\d)([a-z]+)/g, (_, d, tail) => d + tail.toUpperCase())).join('-');
  let out = '';
  words.forEach((w, i) => {
    const before = words[i - 1];
    // "su_27" is Su-27, "t_34_85" is T-34-85, "leopard_2a7v" is Leopard 2A7V, "i-15_1935" is I-15 1935
    const dash = (i === 1 && /^[a-z]{1,3}$/i.test(before) && /^\d/.test(w) && !/^\d{4}$/.test(w)) || (i === 2 && /^\d+$/.test(before) && /^\d{1,3}$/.test(w));
    const glue = !i ? '' : dash ? '-' : ' ';
    out += glue + spell(w);
  });
  return [out, ...notes].join('·');
}
const fold = s => String(s).normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

const count = v => (Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);
const rateOf = r => (r.wins + r.losses ? r.wins / (r.wins + r.losses) : null);

// The answer as rows with names. Columns are found by name, so the service may add or move some.
function read(body) {
  const at = Object.fromEntries((body.cols || []).map((c, i) => [c, i])), modes = {};
  for (const [mode] of MODES) {
    const m = body.modes?.[mode];
    if (!Array.isArray(m?.rows)) continue;
    const rows = m.rows.filter(r => typeof r[at.id] === 'string').map(r => {
      const cls = String(r[at.cls] ?? 'unknown'), id = r[at.id], name = vehicleName(id, cls), kind = KIND[cls] ? nationOf(id, cls) + KIND[cls] : '';
      const row = { id, cls, air: AIR.has(cls), name, kind, hay: [name, id, kind].map(fold).join(' ') };
      for (const k of ['sorties', 'deaths', 'wins', 'losses', 'airKills', 'groundKills', 'navalKills']) row[k] = count(r[at[k]]);
      return row;
    });
    if (rows.length) modes[mode] = { rows, air: m.airTotals || null };
  }
  return { fetchedAt: count(body.fetchedAt), stale: body.stale === true, modes };
}

function span(seconds) {
  const s = Math.max(0, seconds);
  return s < 3600 ? Math.max(1, Math.round(s / 60)) + ' 分钟' : s < 172800 ? Math.round(s / 3600) + ' 小时' : Math.round(s / 86400) + ' 天';
}
const ago = ts => { const s = Date.now() / 1000 - ts; return s < 60 ? '刚刚' : span(s) + '前'; };

/** env: { base, ui, art, esc, num, pct, onChange(visible) }. Returns { host, show(key), hide() }. */
export function openOfficial({ base, ui, art, esc, num, pct, onChange }) {
  const host = document.createElement('section');
  host.className = 'panel pd-part po';
  host.id = 'official';
  host.hidden = true;
  host.setAttribute('aria-labelledby', 'official-title');
  const $ = s => host.querySelector(s);

  // ── The service ──────────────────────────────────────────────────────────────────────────────
  // A light question first. Switched off, it answers "disabled" whatever the path; no answer counts as off, too.
  let on = null;
  const probe = fetch(base + '/v1/status', { signal: AbortSignal.timeout(8000) }).then(r => r.json())
    .then(b => Boolean(b) && b.enabled !== false && !['disabled', 'origin_not_allowed'].includes(b.status), () => false)
    .then(v => (on = v));

  async function once(key) {
    try {
      const res = await fetch(base + '/v1/player/' + encodeURIComponent(key) + '?scope=all', { signal: AbortSignal.timeout(WAIT) });
      const body = await res.json();
      if (typeof body?.status !== 'string') throw Error('unreadable');
      return body.status === 'ok' ? { status: 'ok', data: read(body) } : { status: body.status, retryAfter: count(body.retryAfter) };
    } catch { return { status: 'failed', retryAfter: 0 }; }
  }
  // One entry per pilot for as long as the page is open. A failure may be asked again once its waiting time is over.
  const answers = new Map();
  function ask(key, again = false) {
    const old = answers.get(key);
    if (old && !again && !(old.result && old.until <= Date.now())) return old;
    const entry = { result: null, busy: 0, until: Infinity };
    answers.set(key, entry);
    (async () => {
      let result = await once(key);
      if (result.status === 'busy') { // the one status worth a second try by itself
        const wait = Math.min(30, result.retryAfter || 10);
        entry.busy = wait;
        if (now === key) paint();
        await new Promise(done => setTimeout(done, wait * 1000));
        entry.busy = 0;
        if (now === key) result = await once(key);
      }
      const settled = ['ok', 'no_profile', 'not_indexed'].includes(result.status);
      if (!settled) entry.until = Date.now() + 1000 * Math.min(300, result.retryAfter || 0);
      entry.result = result;
      if (now === key) steady(paint);
    })();
    return entry;
  }

  // ── What is on show ──────────────────────────────────────────────────────────────────────────
  let now = null, view = null, mode = 'realistic', scope = 'air', query = '', step = 0, sort = ['sorties', -1], ticking = 0;

  // The answer may be shorter than the placeholder. While that is on screen the box keeps its height, so nothing
  // under it jumps; the height is let go as soon as the section is out of sight.
  const release = new IntersectionObserver(([e]) => {
    if (e.isIntersecting) return;
    release.disconnect();
    host.style.minHeight = '';
  });
  function steady(change) {
    const box = host.getBoundingClientRect();
    host.style.minHeight = '';
    change();
    if (!host.hidden && box.bottom > 0 && box.top < innerHeight && host.offsetHeight < box.height) {
      host.style.minHeight = box.height + 'px';
      release.observe(host);
    }
  }

  const button = (name, value, label, pressed, off = false) => '<button type="button" data-po-' + name + '="' + value + '" aria-pressed="' + pressed + '"' + (off ? ' disabled title="没玩过"' : '') + '>' + label + '</button>';
  const TOTALS = [['sorties', '出击'], ['rate', '胜率'], ['deaths', '死亡'], ['airKills', '对空击杀'], ['groundKills', '对地击毁'], ['navalKills', '对海击沉']];

  function frame(modes) {
    return '<div class="po-tools"><div class="pd-switch" role="group" aria-label="难度">'
      + MODES.map(([k, label]) => button('mode', k, label, k === mode, modes && !modes[k])).join('')
      + '</div><div class="pd-switch" role="group" aria-label="载具范围">' + button('scope', 'air', '只看飞机', scope === 'air') + button('scope', 'all', '全部载具', scope === 'all')
      + '</div><input type="search" id="po-find" aria-label="搜载具名" placeholder="搜载具名" autocomplete="off" maxlength="40" value="' + esc(query) + '"></div>'
      + '<dl class="po-totals">' + TOTALS.map(([k, label]) => '<div><dt>' + label + '</dt><dd data-po-total="' + k + '">—</dd></div>').join('') + '</dl><p class="po-air"></p>'
      + '<div class="pd-scroll" tabindex="0" role="region" aria-label="每架载具的官方战绩"><table class="pd-sortable"><thead><tr>'
      + COLUMNS.map(([k, label, unit]) => '<th scope="col" data-col="' + k + '" aria-sort="none"><button type="button" data-po-sort="' + k + '"><span>' + label + (unit ? '<small>' + unit + '</small>' : '') + '</span></button></th>').join('')
      + '</tr></thead><tbody></tbody></table></div><div class="po-more"></div>';
  }
  const say = (text, extra = '') => '<div class="po-say"><p>' + text + '</p>' + extra + '</div>';

  function paint() {
    const entry = answers.get(now), r = entry?.result, ok = r?.status === 'ok';
    clearInterval(ticking);
    if (r?.status === 'disabled') { on = false; return hide(); }
    if ($('.po-body')?.dataset.key !== now) {
      host.innerHTML = '<div class="pd-section"><h2 id="official-title">官方生涯战绩</h2><small class="po-when" role="status"></small></div>'
        + '<p class="po-note">官方算的是整个生涯，击杀里有 AI；本站只算收录到的回放，只算真人。两边的数不能放在一起比。</p><div class="po-body"></div>';
      $('.po-body').dataset.key = now;
      view = null;
    }
    const body = $('.po-body'), when = $('.po-when');
    when.classList.toggle('is-stale', Boolean(ok && r.data.stale));
    body.toggleAttribute('aria-busy', !r);
    $('.po-note').hidden = Boolean(r) && !(ok && Object.keys(r.data.modes).length); // nothing to compare
    if (!r) {
      when.textContent = entry.busy ? '查的人有点多，' + entry.busy + ' 秒后自动再查一次' : '正在向官方查询…';
      if (body.dataset.state !== 'wait') {
        body.innerHTML = frame(null);
        // Empty rows of the real table: the answer fills the same space on every screen.
        $('tbody').innerHTML = '<tr class="po-ghost"><td colspan="7"><span class="ui-skel"><i></i></span></td></tr>'.repeat(STEPS[0]);
        body.querySelectorAll('.po-tools :is(button, input)').forEach(el => { el.disabled = true; });
      }
      body.dataset.state = 'wait';
      return;
    }
    if (ok && Object.keys(r.data.modes).length) {
      when.textContent = r.data.stale ? '官方暂时查不到，这是 ' + ago(r.data.fetchedAt) + '的数据' : ago(r.data.fetchedAt) + '查的';
      if (!r.data.modes[mode]) mode = ['realistic', 'arcade', 'simulator'].find(k => r.data.modes[k]);
      view = r.data;
      step = 0;
      body.dataset.state = 'ok';
      body.innerHTML = frame(view.modes);
      totals(false);
      rows();
      return;
    }
    when.textContent = '';
    body.dataset.state = r.status;
    const retry = '<button type="button" class="pd-reset-btn" data-po-retry>再查一次</button>';
    if (ok) body.innerHTML = say('官方没有这名选手的出击记录。');
    else if (r.status === 'no_profile') body.innerHTML = say('官方没有这名选手的资料。');
    else if (r.status === 'not_indexed') body.innerHTML = say('这名选手的官方战绩还查不了。');
    else if (r.status === 'daily_cap') body.innerHTML = say('今天的查询次数用完了，约 ' + span(r.retryAfter || 3600) + '后恢复。');
    else if (r.status === 'visitor_limit') {
      body.innerHTML = say('你查得太快了，歇一下再查。', retry);
      const tick = () => {
        const left = Math.ceil((entry.until - Date.now()) / 1000), btn = $('[data-po-retry]');
        btn.disabled = left > 0;
        btn.textContent = left > 0 ? left + ' 秒后可以再查' : '再查一次';
        if (left <= 0) clearInterval(ticking);
      };
      tick();
      ticking = setInterval(tick, 1000);
    } else body.innerHTML = say(r.status === 'failed' ? '没连上，官方战绩这次没查到。' : '官方战绩暂时查不到，过一会儿再来看。', retry);
  }

  const inScope = () => view.modes[mode].rows.filter(r => scope === 'all' || r.air);

  function totals(swap = true) {
    const t = { sorties: 0, deaths: 0, wins: 0, losses: 0, airKills: 0, groundKills: 0, navalKills: 0 };
    for (const r of inScope()) for (const k in t) t[k] += r[k];
    for (const [k] of TOTALS) {
      const el = $('[data-po-total="' + k + '"]'), rate = rateOf(t), text = k === 'rate' ? (rate == null ? '—' : pct(rate)) : num(t[k]);
      if (swap) ui.swapText(el, text); else el.textContent = text;
    }
    const a = view.modes[mode].air;
    $('.po-air').textContent = a && count(a.sorties)
      ? '只算空战（不含陆战里开的飞机）：出击 ' + num(count(a.sorties)) + ' 次，击落玩家 ' + num(count(a.playerKills)) + ' 架、AI ' + num(count(a.aiKills) + count(a.botKills)) + ' 架。' : '';
  }

  const few = r => r.wins + r.losses < MIN_N;
  function rows() {
    const all = inScope(), want = fold(query), [by, dir] = sort, value = r => (by === 'rate' ? rateOf(r) : r[by]);
    const list = all.filter(r => !want || r.hay.includes(want)).sort((a, b) => {
      if (by === 'name') return dir * a.name.localeCompare(b.name, 'zh-CN', { numeric: true });
      if (by === 'rate' && few(a) !== few(b)) return few(a) - few(b);
      return dir * ((value(a) ?? -1) - (value(b) ?? -1)) || b.sorties - a.sorties || (a.id < b.id ? -1 : 1);
    });
    const cell = n => '<td' + (n ? '' : ' class="pd-zero"') + '>' + num(n) + '</td>';
    let cut = by !== 'rate';
    const html = list.slice(0, STEPS[step]).map(r => {
      const line = !cut && few(r) ? '<tr class="pd-divider"><td colspan="7">胜负不到 ' + MIN_N + ' 局，胜率不排名</td></tr>' : '';
      if (line) cut = true;
      const rate = rateOf(r), pic = r.air ? art?.html('unit', r.id) || '' : '<i class="po-kind is-' + (KIND[r.cls] ? r.cls : 'tank') + '" aria-hidden="true"></i>';
      return line + '<tr data-unit="' + esc(r.id) + '"><td><span class="po-unit">' + pic + '<span>' + esc(r.name) + (r.kind ? ' <small>' + r.kind + '</small>' : '') + '</span></span></td>'
        + cell(r.sorties) + '<td' + (few(r) ? ' class="po-few"' : '') + '>' + (rate == null ? '—' : pct(rate)) + '</td>' + cell(r.deaths) + cell(r.airKills) + cell(r.groundKills) + cell(r.navalKills) + '</tr>';
    }).join('');
    const none = !all.length ? '这个难度没开过飞机。' : '没有名字带「' + esc(query.trim()) + '」的载具。';
    // A picture measures itself when it enters the page, which lays out the whole table again: 1,500 of them took minutes.
    // They enter in a table that is not displayed, then the finished rows move over together.
    const stage = document.createElement('table');
    stage.hidden = true;
    host.append(stage);
    stage.innerHTML = '<tbody>' + (html || '<tr class="po-none"><td colspan="7">' + none + '</td></tr>') + '</tbody>';
    $('.pd-sortable tbody').replaceChildren(...stage.tBodies[0].rows);
    stage.remove();
    for (const th of host.querySelectorAll('th[data-col]')) th.setAttribute('aria-sort', th.dataset.col !== by ? 'none' : dir === 1 ? 'ascending' : 'descending');
    const left = list.length - STEPS[step], next = STEPS[step + 1] - STEPS[step];
    $('.po-more').innerHTML = (left > 0 ? '<button type="button" class="pd-reset-btn" data-po-more>' + (left <= next ? '显示剩下的 ' + num(left) + ' 行' : '再显示 ' + next + ' 行') + '</button>' : '')
      + (list.length ? '<small>' + (want ? '找到 ' : '共 ') + num(list.length) + ' 种载具</small>' : '');
  }
  const move = change => ui.flip(() => host, change, { items: 'tr[data-unit]', key: el => el.dataset.unit });

  // ── Controls ─────────────────────────────────────────────────────────────────────────────────
  host.addEventListener('click', e => {
    const el = e.target.closest('button'), d = el?.dataset;
    if (!d) return;
    if (d.poRetry !== undefined) { ask(now, true); steady(paint); return; }
    if (!view) return;
    if (d.poMode || d.poScope) {
      if (d.poMode) mode = d.poMode; else scope = d.poScope;
      for (const b of el.parentElement.children) b.setAttribute('aria-pressed', String(b === el));
      step = 0;
      totals();
      move(rows);
    } else if (d.poSort) {
      const first = d.poSort === 'name' ? 1 : -1;
      sort = [d.poSort, sort[0] === d.poSort ? -sort[1] : first];
      step = Math.min(step, 2); // the new top is what was asked for; thousands of rows would make it wait
      move(rows);
    } else if (d.poMore !== undefined) {
      const had = host.querySelectorAll('tr[data-unit]').length;
      step++;
      rows();
      const next = host.querySelectorAll('tr[data-unit]')[had]; // the button moved: the keyboard goes on from the first new row
      if (next) { next.tabIndex = -1; next.focus({ preventScroll: true }); }
    }
  });
  host.addEventListener('input', e => {
    if (e.target.id !== 'po-find' || !view) return;
    query = e.target.value;
    step = 0;
    rows();
  });

  function hide() {
    now = null;
    clearInterval(ticking);
    release.disconnect();
    host.style.minHeight = '';
    if (!host.hidden) { host.hidden = true; onChange(false); }
  }
  function open(key) {
    if (now !== key) { query = ''; step = 0; }
    now = key;
    ask(key);
    paint();
    if (host.hidden && now) { host.hidden = false; onChange(true); }
  }
  let turn = 0;
  return {
    host,
    hide() { turn++; hide(); },
    /** Shows a pilot at once when the service is known to be on, otherwise as soon as it says so. */
    show(key) {
      const mine = ++turn;
      if (on) open(key);
      else if (on === null) probe.then(yes => { if (yes && mine === turn) open(key); });
    },
  };
}
