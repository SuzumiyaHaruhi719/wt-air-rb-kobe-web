import {
  directory,
  split,
  dropSplit,
  pagesMeta,
  pilotManifest,
  attachPilotSearch,
  suggestions,
  verified,
  packet,
  columns,
  text,
  frame,
  escapeHTML as esc,
  keyLink,
  clanLink,
  extractSid,
  plainTag,
  isBracketedClanQuery,
} from './pilot_search.js?v=ia-2';
import { arsenal } from './pilot_missiles.js';

const ui = window.KobeSiteChrome.ui;
const MIN_N = 30; // below this a rate gets no colour, no ranking and no conclusion
const $ = selector => document.querySelector(selector);
const { flag, cbWeapon: weapon, combatScore, wtcbShardUrl } = window.KobeStaticAPI;
const root = $('#profile');
const input = $('#pilot-input');
const matchDialog = $('#match');

const num = n => Number(n).toLocaleString('zh-CN');
const pct = n => (100 * n).toFixed(1) + '%';
const clampPct = n => Math.max(0, Math.min(100, 100 * n)).toFixed(1) + '%';
const kd = (k, d) => (k / Math.max(1, d)).toFixed(2);
const ratio = (x, y) => (y ? x / y : 0);
const clock = ms => (ms == null ? '—' : Math.floor(ms / 60000) + ':' + String(Math.floor(ms / 1000) % 60).padStart(2, '0'));
const br = n => (1 + Math.floor(n / 3) + [0, 0.3, 0.7][n % 3]).toFixed(1);
const eraLabel = e => (e ? '2.' + String(e).slice(1) : 'TSS');
const choices = (list, current) => list
  .map(([val, label]) => `<option value="${esc(val)}" ${String(current) === String(val) ? 'selected' : ''}>${esc(label)}</option>`)
  .join('');
const ranges = Array.from({ length: 44 }, (_, i) => [i, br(i)]);
const foldNorm = s => String(s ?? '').trim().normalize('NFKC').toLowerCase();

const DEFAULT_STATE = () => ({
  era: -1,
  days: 0,
  lo: 0,
  hi: 43,
  air: '',
  result: '',
  highlight: '',
  map: '',
  page: 0,
  minimum: '1',
  robust: true,
});
const DEFAULT_SORTS = () => ({
  plane: ['n', -1],
  clan: ['n', -1],
  arms: ['hit', -1],
  detail: ['n', -1],
});

let dir, m, db, portraits;
let validAvatars = new Set();
let dataPromise = null;
let selected = -1;
let h = null;
let active = [];
let cube = null;
let planeCube = null;
let crew = null;
let matchView = null;
let modalGame = null;
let routeSeq = 0;

const state = DEFAULT_STATE();
const sorts = DEFAULT_SORTS();
const hidden = new Set();
const openBoardSet = new Set();
const historyCache = new Map();
const boards = new Map();

const tier = n => (n >= 75 ? 'S+' : n >= 65 ? 'S' : n >= 55 ? 'A' : n >= 45 ? 'B' : 'C');
const key = i => dir?.keys?.[i];
const name = i => dir?.names?.[i] || '';
const badge = tag => (tag ? `<a class="pd-clan" href="${clanLink(tag)}">${esc(tag)}</a>` : '');
const pilot = i => badge(dir.tags[i]) + `<a class="pd-name" href="${keyLink(key(i))}">${esc(name(i))}</a>`;
const art = (kind, id, cls) => window.KobeArt?.html(kind, id, cls) || ''; // unit-art.js; the page is complete without it
const unitArt = (i, cls) => (db.crafts[i] ? art('unit', db.crafts[i][2], cls) : '');
const craft = i => db.crafts[i]?.[0] || '—';
const aircraft = i => (db.crafts[i] ? flag(db.crafts[i][1]) + ' ' + esc(craft(i)) : '—');
const result = x => `<b class="pd-outcome r${x}">${['失败', '平局', '胜利'][x]}</b>`;
const hasTss = hist => Boolean(hist && ((hist.honors & 1) || hist.history.some(r => r.era === 0)));

const ERA_NAMES = { '-1': '全版本合并', '263': '2.63 现役', '261': '2.61 历史封存', '0': 'TSS 赛事' };
// 官方生涯战绩: address of the player-stats service without a trailing slash, e.g. 'https://kobe-player-stats.<name>.workers.dev'.
// Empty: the section does not exist and nothing is requested.
const OFFICIAL_STATS = window.KOBE_STATS_BASE ?? 'https://kobe-player-stats.kobe-airrb.workers.dev';
const official = OFFICIAL_STATS && import('./pilot_official.js?v=ia-2').then(x => x.openOfficial({
  base: OFFICIAL_STATS, ui, art: window.KobeArt, esc, num, pct, onChange: syncTabs,
}), () => null);
let career = null; // the section, once its script is here
if (official) official.then(x => { career = x; });
// 陆战 and air battles below 12.0 (pilot_kd.js), asked for with the first dossier.
const onGround = () => window.KobeSiteChrome.side() === 'ground';
let ground = null, low = null, groundJob = null;
const loadGround = () => (groundJob ||= import('./pilot_kd.js?v=ia-2').then(x => {
  low = x.openKdPilot({ mode: 'air', onChange: syncTabs });
  return (ground = x.openKdPilot({ mode: 'ground', onChange: syncTabs, asked: onGround }));
}, () => (groundJob = null)));
// 联队战: a section of its own when this pilot has squadron battles (squadron.html has the rest).
let squad = null;
const squadron = import('./pilot_squadron.js?v=ia-7').then(x => (squad = x.openSquadron({ art: window.KobeArt, onChange: syncTabs })), () => null);
// 陆战赛事 (tank, mixed, naval tournaments), the same way (ground-tss.html has the rest).
let events = null;
const gtss = import('./pilot_gtss.js?v=ia-7').then(x => (events = x.openGtss({ art: window.KobeArt, onChange: syncTabs })), () => null);

const DAYS_NAMES = { '0': '永久', '30': '近30天', '7': '近7天', '1': '近24小时' };
const activeScopeLabel = () => `${ERA_NAMES[String(state.era)] || '全版本合并'} · ${DAYS_NAMES[String(state.days)] || '永久'}`;

function date(ts) {
  if (window.KobeSiteChrome?.formatTime) {
    return window.KobeSiteChrome.formatTime(ts, { separator: '/' });
  }
  return new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(ts * 1000) + ' 北京时间';
}

function shortDate(ts) {
  return window.KobeSiteChrome?.formatTime
    ? window.KobeSiteChrome.formatTime(ts, { separator: '/', withYear: false, withZone: false })
    : date(ts);
}

function dateSpan(ts, short = false) {
  return `<span data-epoch="${Number(ts)}"${short ? ` data-short title="${esc(date(ts))}"` : ''}>${esc(short ? shortDate(ts) : date(ts))}</span>`;
}

function toast(msg) {
  if (window.KobeSiteChrome?.toast) {
    window.KobeSiteChrome.toast(msg, 3200);
  }
}

function updateSnapshotStatus() {
  if (!m) return;
  const snap = $('#snapshot');
  if (snap) {
    snap.textContent = `${num(m.players)} 名飞行员 · ${num(m.games)} 局 · ${date(m.asof)}`;
  }
  const wan = (m.players / 10000).toFixed(1);
  window.KobeSiteChrome?.setStatus({
    state: 'sync',
    text: `云端同步 · 全库 ${num(m.games)} 局 · ${wan} 万飞行员`,
    title: `2.63 + 2.61 + TSS 全库累计 ${num(m.games)} 局 · ${num(m.players)} 名飞行员 · ${num(m.sorties)} 人次`,
    footerEpoch: m.asof,
    footerPrefix: '档案快照 ',
  });
}

function refreshVisibleTimestamps() {
  if (!m) return;
  document.querySelectorAll('span[data-epoch]').forEach(el => {
    const ts = Number(el.dataset.epoch);
    if (!Number.isFinite(ts) || ts <= 0) return;
    const short = el.dataset.short !== undefined;
    el.textContent = short ? shortDate(ts) : date(ts);
    if (short) el.title = date(ts);
  });
  document.querySelectorAll('button[data-epoch][data-tip-rest]').forEach(btn => {
    const ts = Number(btn.dataset.epoch);
    if (!Number.isFinite(ts) || ts <= 0) return;
    btn.title = `${date(ts)} · ${btn.dataset.tipRest}`;
    const spoken = btn.querySelector('.pd-sr');
    if (spoken) spoken.textContent = ' ' + btn.title;
  });
}

function readRows(data, at, n) {
  return Array.from({ length: n }, (_, i) => data.map(column => column[at + i]));
}

async function loadHistory(pid) {
  if (dir.history) return dir.history(pid);
  if (historyCache.has(pid)) return historyCache.get(pid);
  const req = (async () => {
    const i = m.edges.findIndex(edge => edge > pid) - 1;
    const offset = pid - m.edges[i];
    const { data, extra } = await packet(m, 'history', i, 'WTPD');
    let pos = 16;
    const lens = new DataView(extra.buffer, extra.byteOffset, 16);
    const blocks = ['WTPS', 'WTPW', 'WTPA', 'WTPR'].map((magic, k) => {
      const len = lens.getUint32(4 * k, true);
      const block = frame(extra.subarray(pos, pos + len), magic, i);
      pos += len;
      let start = 0;
      for (let j = 0; j < offset; j++) start += data[k][j];
      if (start + data[k][offset] > block.n) throw Error('档案席位越界');
      return readRows(block.data, start, data[k][offset]);
    });
    const signed = n => (n % 2 ? -(n + 1) / 2 : n / 2);
    let game = 0;
    const history = blocks[0].map(([delta, cid, rank, k, ground, ai, sea, d, score, ms, f, e, dp, outcome, mk, bvr]) => {
      game += delta;
      dp = d - dp;
      mk = k - signed(mk);
      rank = db.crafts[cid][3] + signed(rank);
      return { ...db.games[game], game, cid, rank, k, ground, ai, sea, d, score, ms, f, e, dp, outcome, mk, bvr };
    });
    const bucket = r => [263, 261, 0].indexOf(r.era) * 4 + [1, 7, 30].filter(days => r.ts < m.asof - days * 86400).length;
    const ammo = blocks[2].map(([idx, kind, n, hits, k, launch, ln, hit, hn, travel, tn]) => {
      const r = history[idx];
      hits += k;
      return [bucket(r), r.rank, r.cid, kind, n, hits, k, launch + hit, ln + hits - hn, hit, hits - hn, travel, n - tn];
    });
    const records = blocks[3].map(([idx, mid, victim, cid, rank, launch, path, time]) => {
      const r = history[idx];
      const travel = launch + signed(path);
      return [bucket(r), r.rank, r.cid, mid, r.game, victim, cid, db.crafts[cid][3] + signed(rank), launch, travel, travel + signed(time)];
    });
    return { history, wings: blocks[1], ammo, records, honors: data[4][offset] };
  })();
  historyCache.set(pid, req);
  req.catch(() => historyCache.delete(pid));
  if (historyCache.size > 12) historyCache.delete(historyCache.keys().next().value);
  return req;
}

async function loadGames() {
  const parts = await Promise.all(m.packets.games.map((_, i) => packet(m, 'games', i, 'WTPI')));
  const catalog = JSON.parse(text(parts[0].extra));
  const hex = x => x.toString(16).padStart(8, '0');
  const games = [];
  for (const { data, n } of parts) {
    const [hi, lo, ts, duration, map, era, room, winner, tag, hall, other] = data;
    for (let i = 0; i < n; i++) {
      games.push({
        sid: hex(hi[i]) + hex(lo[i]), ts: ts[i], duration: duration[i], map: catalog.maps[map[i]],
        era: era[i], room: room[i], winner: winner[i], tag: tag[i], hall: hall[i], other: other[i],
      });
    }
  }
  return { ...catalog, games };
}

async function loadBoard(g) {
  if (dir.board) return dir.board(g);
  const slot = g.hall ? g.hall - 1 : g.other;
  const i = Math.floor(slot / 768);
  const local = slot % 768;
  const id = (g.hall ? g.era : 0) + '/' + i;
  if (!boards.has(id)) {
    const request = (async () => {
      if (!g.hall) {
        const { extra, data } = await packet(m, 'matches', i, 'WTPM');
        return { sizes: extra, data };
      }
      const [file, count, bytes, sha, len, rawHash] = dir.meta.combat_boards[g.era][i];
      if (file !== 'combat_boards_' + g.era + '_' + String(i).padStart(4, '0') + '.bin.gz') throw Error('录像分片名错误');
      const raw = await verified(file, len, rawHash, [bytes, sha], m.base);
      if (text(raw.subarray(0, 4)) !== 'WTB2') throw Error('未知战绩格式');
      const stop = 8 + new DataView(raw.buffer).getUint32(4, true);
      const [ids, , ghosts] = JSON.parse(text(raw.subarray(8, stop)));
      const sizes = raw.subarray(stop, stop + count);
      const data = columns(raw, sizes.reduce((a, b) => a + b, 0), stop + count, 13);
      return { sizes, data, ids, ghosts };
    })();
    boards.set(id, request);
    request.catch(() => boards.delete(id));
    if (boards.size > 10) boards.delete(boards.keys().next().value);
  }
  const { sizes, data, ids, ghosts } = await boards.get(id);
  if (!sizes[local] || (ids && ids[local] !== g.sid)) throw Error('录像与战绩版本不一致');
  const at = sizes.subarray(0, local).reduce((x, y) => x + y, 0);
  const rows = readRows(data, at, sizes[local]);
  if (ids) {
    const lookup = db.ranks[g.era];
    for (const row of rows) {
      row[0] = lookup[row[0]] ?? ghosts[row[0] - lookup.length];
      if (db.hallCrafts) row[1] = db.hallCrafts[row[1]];
    }
  }
  if (rows.some(row => !key(row[0]) || !db.crafts[row[1]])) throw Error('计分板字典不完整');
  return rows;
}

async function ensureData() {
  if (dir && db && portraits) return;
  if (!dataPromise) {
    dataPromise = (async () => {
      let pictures;
      const readPictures = ({ avatars }) => {
        pictures = verified('avatars/manifest.json', ...avatars);
        pictures.catch(() => {});
      };
      const part = await split(readPictures);
      if (part) {
        if (!pictures) readPictures(part);
        const catalog = JSON.parse(text(await pictures));
        [dir, m, db, portraits] = [part, part.m, part.db, catalog];
        for (const [era, list] of Object.entries(part.siteMissiles)) siteMissiles.set(Number(era), Promise.resolve(list));
        validAvatars = new Set(Object.values(portraits?.avatars || {}).flat());
        updateSnapshotStatus();
        return;
      }
      // Games shard, avatar catalog and search index download in parallel
      // once the small manifest is known.
      m = (await pilotManifest()).m;
      for (const [path, size] of [...m.packets.search, ...m.packets.games]) packetSizes.set(path, size);
      showFullIndexWait();
      loadSiteMissiles(263);
      const settle = p => p.then(v => ({ v }), e => ({ e }));
      const catalog = () => verified('avatars/manifest.json', ...m.assets['avatars/manifest.json']).then(r => JSON.parse(text(r)));
      const gamesReq = settle(loadGames());
      const catalogReq = settle(catalog());
      const dirReq = directory().then(d => {
        dir = d;
        m = d.m;
        updateSnapshotStatus();
        return d;
      });
      const early = m;
      const [, games, avatars] = await Promise.all([dirReq, gamesReq, catalogReq]);
      // A stale cached snapshot index made the directory reload a newer
      // manifest: fetch the matching games shard and catalog again.
      const stale = dir.m !== early;
      if (!stale && games.e) throw games.e;
      if (!stale && avatars.e) throw avatars.e;
      [db, portraits] = stale ? await Promise.all([loadGames(), catalog()]) : [games.v, avatars.v];
      validAvatars = new Set(Object.values(portraits?.avatars || {}).flat());
    })().catch(err => {
      dataPromise = null;
      throw err;
    });
  }
  return dataPromise;
}

function publicFiles(g) {
  const t = db.tss[g.sid];
  const url = t?.[1] || (g.tag > 100000 ? wtcbShardUrl(g.sid, g.tag - 100000) : '');
  const legacy = t?.[2] || (g.tag > 0 && g.tag <= 100000
    ? `https://github.com/SuzumiyaHaruhi719/wt-air-rb-kobe-web/releases/download/tacview-acmi-v${g.tag}/${g.sid}.zip.acmi`
    : '');
  return { url, legacy };
}

// One primary action (网页回放) and a 更多 menu per match. Without a public .wtcb the official replay page
// is the primary action, so a row never shows a dead button.
function actions(g, { page = true, showOfficial = !page } = {}) {
  const { url, legacy } = publicFiles(g);
  const official = `<a class="pd-official" href="https://warthunder.com/en/tournament/replay/${g.sid}" target="_blank" rel="noopener noreferrer">官方录像</a>`;
  const rest = `${page ? `${url && !showOfficial ? official : ''}<a href="./pilot.html?q=${g.sid}">打开对局页</a>` : ''}
      <button type="button" data-copy="${g.sid}">复制录像 ID <code>${g.sid}</code></button></div></details></div>`;
  const summary = `<summary aria-label="更多录像操作${g.map ? '：' + esc(mapParts(g.map).name) : ''}">更多</summary>`;
  if (url) {
    return `<div class="pd-actions">${window.KobeWtcbToolbar?.viewerLinkHtml?.(url, g.sid) || ''}${showOfficial ? ui.officialReplayHtml(g.sid) : ''}
      <details class="pd-more"><summary aria-label="更多录像操作">更多</summary><div class="pd-more__menu">
      <button type="button" data-wtcb-online="${esc(url)}" data-sid="${g.sid}">在线转 Tacview</button>
      <a href="${esc(url)}" data-raw="${g.sid}" data-wtcb-dl="${esc(url)}" data-sid="${g.sid}" download="${g.sid}.wtcb" rel="noopener noreferrer">下载 .wtcb</a>
      ${rest}`;
  }
  return `<div class="pd-actions">${official}<details class="pd-more">${summary}<div class="pd-more__menu">
      ${legacy ? `<a href="${esc(legacy)}" download rel="noopener noreferrer">下载 .zip.acmi</a>` : '<p>这局的 .wtcb 录像还没有公开，暂时不能在网页回放。</p>'}
      ${rest}`;
}

// 发射与击杀明细: only matches with a public .wtcb can be unfolded (the replay is decoded in the browser).
function fireSource(g) {
  const { url, legacy } = publicFiles(g);
  if (url) return { url };
  return { reason: legacy ? '这局只有旧版 .zip.acmi 录像，存放在 GitHub Release，浏览器不能直接读取' : '这局的 .wtcb 录像还在云端准备中' };
}

// The pilot to highlight: the open dossier, or on a match page the dossier viewed last in this tab.
const LAST_PILOT = 'kobe.pilot.last';
function focusPilot() {
  if (selected >= 0) return selected;
  try { return dir.keys.indexOf(sessionStorage.getItem(LAST_PILOT) || ''); } catch { return -1; }
}

const cell = x => `<td${x === 0 ? ' class="pd-zero"' : ''}>${typeof x === 'number' ? num(x) : x}</td>`;

function teamTotals(people, side) {
  const rows = people.filter(p => p[3] === side);
  const sum = i => rows.reduce((a, p) => a + p[i], 0);
  return { n: rows.length, k: sum(4), ground: sum(5), ai: sum(6), sea: sum(7), d: sum(8), score: sum(9), f: sum(11), e: sum(12) };
}

// 战术阶段 (tactics-ui.js, tactics.js): one line until the reader asks, then the final height at once. Nothing is
// downloaded before that; a match analysed earlier opens from the browser cache, at full height from the start.
const phasePanels = new WeakMap();
const phaseIdle = `<div class="tp-wait"><p><span>看每个人这局什么时候在高空对射、什么时候在低空急转、在哪一步被击落。在你的浏览器里算，录像不上传；电脑上几秒，手机上可能要十几秒。</span></p>
  <button type="button" class="ui-btn" data-tp="start">分析这局</button></div>`;
function phaseHtml(g, tag = 'h3') {
  const src = fireSource(g), title = `<${tag}>战术阶段 <small>每个人这局什么时候在干什么</small></${tag}>`;
  return src.url
    ? `<section class="pd-phase" data-phase="${g.sid}" aria-label="战术阶段">${title}<div class="tp">${phaseIdle}</div></section>`
    : `<section class="pd-phase is-off" aria-label="战术阶段">${title}<p>${esc(src.reason)}，不能分析。</p></section>`;
}
function phasePanel(section) {
  if (!phasePanels.has(section)) {
    const g = db.games.find(x => x.sid === section.dataset.phase), host = section.querySelector('.tp'), { url } = fireSource(g);
    phasePanels.set(section, import('./tactics-ui.js?v=2').then(mod => mod.mount(host, {
      sid: g.sid,
      url,
      viewer: window.KobeWtcbToolbar.viewerHref(url, g.sid),
      seconds: g.duration / 1000,
      get self() { const me = focusPilot(); return me >= 0 ? name(me) : ''; },
      get people() {
        const me = focusPilot();
        return loadBoard(g).then(rows => [...rows].sort((a, b) => b[9] - a[9]).map(r => ({ name: name(r[0]), team: r[3], me: r[0] === me })));
      },
      reset() { host.classList.remove('is-on'); host.innerHTML = phaseIdle; host.querySelector('button').focus({ preventScroll: true }); },
    })));
  }
  return phasePanels.get(section);
}
function reopenPhases(box) {
  const section = box.querySelector('.pd-phase[data-phase]');
  if (!section) return;
  let done = [];
  try { done = JSON.parse(localStorage.getItem('kobe.tactics.done') || '[]'); } catch {}
  if (!done.includes(section.dataset.phase)) return;
  const host = section.querySelector('.tp'), shut = () => host.classList.remove('is-on');
  host.classList.add('is-on');
  phasePanel(section).then(p => p.fromCache()).then(hit => { if (!hit) shut(); }, shut);
}

async function scoreboard(g, target) {
  // Same height as a full 16 v 16 board, so the tables replace the placeholder without moving the page.
  target.innerHTML = ui.skeletonHtml(34, { height: 40, label: '正在载入当局战绩' });
  const tools = window.KobeWtcbToolbar;
  const fire = tools?.fireToggleHtml ? fireSource(g) : {};
  if (fire.url) {
    target.dataset.fireSrc = fire.url;
    target.dataset.fireSid = g.sid;
  } else {
    delete target.dataset.fireSrc;
    delete target.dataset.fireSid;
  }
  try {
    const people = await loadBoard(g);
    const me = focusPilot();
    target.innerHTML = (fire.reason ? tools.fireOffHtml(fire.reason) : '') + [1, 2].map(side => {
      const rows = people.filter(p => p[3] === side).sort((a, b) => b[9] - a[9]);
      const t = teamTotals(people, side);
      return `<h3>队伍 ${side} ${result(!g.winner ? 1 : side === g.winner ? 2 : 0)} <small>${t.n} 人 · 真人击杀 ${num(t.k)} · 死亡 ${num(t.d)} · 发射 ${num(t.f)}</small></h3>
        <div class="pd-scroll" tabindex="0" role="region" aria-label="队伍 ${side} 战绩表"><table class="pd-board"><thead><tr>${['玩家', '飞机', 'BR', '真人', '对地', 'AI', '对海', '死亡', '发射', '规避', '存活', '得分'].map(x => '<th scope="col">' + x + '</th>').join('')}</tr></thead>
        <tbody>${rows.map(([pid, cid, rank, , k, ground, ai, sea, d, score, ms, f, e]) =>
          `<tr class="${pid === me ? 'pd-me' : ''}"><td${fire.url ? ' class="fl-host"' : ''}>${pilot(pid)}${fire.url ? tools.fireToggleHtml(name(pid)) : ''}</td><td>${unitArt(cid)}${aircraft(cid)}</td><td>${br(rank)}</td>${[k, ground, ai, sea, d, f, e, clock(ms), score].map(cell).join('')}</tr>`
        ).join('')}</tbody></table></div>`;
    }).join('');
  } catch (e) {
    target.innerHTML = `<p class="pd-empty" role="alert"><span>${esc(e.message)}</span><button type="button" class="pd-reset-btn" data-retry="${g.sid}">重试</button></p>`;
  }
}

// "[Operation] Denmark" → mode "Operation", name "Denmark".
function mapParts(map) {
  const hit = /^\[([^\]]+)\]\s*(.+)$/.exec(map || '');
  return hit ? { mode: hit[1], name: hit[2] } : { mode: '', name: map || '地图未记录' };
}

function matchMeta(g) {
  const t = db.tss[g.sid];
  return `<span class="pd-era">${eraLabel(g.era)}</span> ${mapParts(g.map).mode ? `<span>${esc(mapParts(g.map).mode)}</span>` : ''}
    <span>房间 <b>${br(g.room)}</b></span><span>时长 <b>${clock(g.duration)}</b></span>${t ? `<span>${esc(t[0])}</span>` : ''}`;
}

/** The head of a page that is not about one pilot: the stage every page has. onStage() fills in its number and picture. */
const stageHead = (h1, more = '', cls = '') => `<header class="ui-head page-head ${cls}">${ui.headParts}<h1>${h1}</h1>${more}</header>`;
const onStage = facts => { const head = root.querySelector('.page-head'); ui.contourPlate(head?.querySelector('.ef-stage')); ui.pageHead(head, facts); ui.fitStage(); };

const VERSUS = [['真人击杀', 'k'], ['死亡', 'd'], ['导弹发射', 'f'], ['规避导弹', 'e'], ['击毁 AI', 'ai'], ['对地与对海', 'gs'], ['总得分', 'score']];

function versusHtml(g, people) {
  const [a, b] = [1, 2].map(side => {
    const t = teamTotals(people, side);
    return { ...t, gs: t.ground + t.sea };
  });
  const win = g.winner;
  const [w, l] = win === 2 ? [b, a] : [a, b];
  const title = !win
    ? `双方打平，真人击杀 <em>${a.k} 比 ${b.k}</em>`
    : w.k >= l.k
      ? `队伍 ${win} 获胜，真人击杀 <em>${w.k} 比 ${l.k}</em>`
      : `队伍 ${win} 获胜，但真人击杀更少：<em>${w.k} 比 ${l.k}</em>`;
  const best = [...people].sort((x, y) => y[4] - x[4] || y[9] - x[9])[0];
  const me = people.find(p => p[0] === focusPilot());
  const say = p => `${esc(name(p[0]))}（队伍 ${p[3]}，${esc(craft(p[1]))}）击杀 ${p[4]}、死亡 ${p[8]}、得分 ${num(p[9])}`;
  const body = `击杀最多：${say(best)}。${me && me !== best ? `表中高亮：${say(me)}。` : me ? '表中已高亮。' : ''}`;
  return ui.insightHtml({ title, body, id: 'verdict' }) + `<table class="pd-versus"><caption class="pd-sr">双方总计对比</caption>
    <thead><tr><th scope="col">总计</th><th scope="col">队伍 1</th><td></td><th scope="col">队伍 2</th></tr></thead><tbody>${VERSUS
    .filter(([, k]) => a[k] || b[k])
    .map(([label, k]) => `<tr><th scope="row">${label}</th><td>${num(a[k])}</td><td aria-hidden="true"><i style="--a:${a[k]};--b:${b[k]}"></i></td><td>${num(b[k])}</td></tr>`).join('')}</tbody></table>`;
}

const boardShare = g => `<button type="button" class="pd-share-btn" data-share="board" data-share-id="${g.sid}">导出长图</button>`;
async function openGame(g, element) {
  const { name: map } = mapParts(g.map);
  element.innerHTML = `${stageHead(`${esc(map)} <span>${dateSpan(g.ts)}</span>`, `<div class="ui-head__meta">${matchMeta(g)}<span>录像 ID <code>${g.sid}</code></span></div>
      <div class="ui-head__actions">${boardShare(g)}${actions(g, { page: false })}</div>`, 'pd-match-head')}
    <div class="panel pd-verdict">${ui.skeletonHtml(1, { height: 188, label: '正在载入比赛结果' })}</div>
    <div class="panel pd-phase-panel">${phaseHtml(g, 'h2')}</div>
    <section class="panel pd-match-tables"><h2>两队战绩 <small>按得分排列 · 点玩家名左侧的箭头看发射与击杀明细</small></h2><div class="pd-scores"></div></section>`;
  ui.remember(`${map} · ${shortDate(g.ts)}`, './pilot.html?q=' + g.sid, '对局');
  reopenPhases(element);
  const slot = element.querySelector('.pd-verdict');
  onStage({ label: '真人击杀', text: '—', note: '正在载入' });
  const filled = loadBoard(g).then(people => {
    slot.innerHTML = versusHtml(g, people);
    const [a, b] = [1, 2].map(side => teamTotals(people, side).k), best = [...people].sort((x, y) => y[4] - x[4] || y[9] - x[9])[0];
    onStage({ label: '真人击杀', text: `${a} : ${b}`, note: g.winner ? `队伍 ${g.winner} 获胜` : '双方打平', art: db.crafts[best?.[1]]?.[2] || '' });
  }, () => { slot.remove(); onStage({ note: '' }); });
  await Promise.all([filled, scoreboard(g, element.querySelector('.pd-scores'))]);
}

function openMatchModal(g) {
  if (!g || !matchDialog) return;
  modalGame = g;
  const headEl = $('#match-head');
  const bodyEl = $('#match-body');
  if (headEl && bodyEl) {
    headEl.innerHTML = `<div class="pd-game-title"><div><h2>${esc(mapParts(g.map).name)} <small>${dateSpan(g.ts)}</small></h2><div class="ui-head__meta">${matchMeta(g)}</div></div>${boardShare(g)}${actions(g, { showOfficial: true })}</div>`;
    bodyEl.innerHTML = phaseHtml(g) + `<div class="pd-scores"></div>`;
    reopenPhases(bodyEl);
    scoreboard(g, bodyEl.querySelector('.pd-scores'));
  }
  if (!matchDialog.open) matchDialog.showModal();
  matchDialog.scrollTop = 0;
}

function aggregate(rows) {
  const a = { n: rows.length, k: 0, d: 0, dp: 0, w: 0, l: 0, f: 0, e: 0, ms: 0, score: 0, mk: 0, bvr: 0, max: 0 };
  for (const r of rows) {
    for (const k of ['k', 'd', 'dp', 'f', 'e', 'ms', 'score', 'mk', 'bvr']) a[k] += r[k];
    a.w += +(r.outcome === 2);
    a.l += +(r.outcome === 0);
    a.max = Math.max(a.max, r.k);
  }
  return {
    ...a,
    wr: ratio(a.w, a.w + a.l),
    pure: a.k / Math.max(1, a.dp),
    kd: a.k / Math.max(1, a.d),
    kr: ratio(a.k, a.n),
    survive: a.n ? Math.max(0, 1 - a.d / a.n) : 0,
    fire: ratio(a.f, a.n),
    evade: ratio(a.e, a.n),
    time: ratio(a.ms, a.n),
    avg: ratio(a.score, a.n),
  };
}

function rating(a, c) {
  if (!c || !a.n) return 0;
  const [k, d, dp, w, l, f, mk] = [a.k, a.d, a.dp, a.w, a.l, a.f, a.mk].map((x, j) => x + 20 * c.prior[j]);
  return Math.round(10 * (
    20 * Math.max(0, 1 - d / (a.n + 20)) +
    25 * k / Math.max(1, k + dp) +
    25 * k / (a.n + 20 + k) +
    20 * w / Math.max(1, w + l) +
    10 * Math.min(1, 4 * mk / Math.max(1, f))
  )) / 10;
}

function radar(a, c) {
  const axes = ['对位杀伤', '每局收割', '胜场统治', '战场生存', '超视距火力', '机动规避'];
  const [med, p90, scale] = c?.curves ?? Array.from({ length: 3 }, () => Array(6).fill(0));
  const values = [a.pure, a.kr, a.wr, a.survive, ratio(a.bvr, a.n), a.evade];
  const point = (i, r) => [190 + r * Math.sin(i * Math.PI / 3), 126 - r * Math.cos(i * Math.PI / 3)];
  const norm = (x, i) => Math.min(1, x / Math.max(scale[i], 0.01));
  const shape = (list, cls) => `<polygon class="${cls}" points="${list.map((x, i) => point(i, 90 * x).join(',')).join(' ')}"/>`;
  const show = (x, i) => (i === 2 || i === 3 ? pct(x) : x.toFixed(2));
  const spoken = axes.map((label, i) => `${label} ${show(values[i], i)}，中位数 ${show(med[i], i)}`).join('；');
  return `<article class="panel pd-radar"><h2>战术能力 <small>最外圈 = ${everyone()}前 1%</small></h2>
    <svg viewBox="0 0 380 252" role="img" aria-label="六轴战术能力图。${spoken}">${[0.25, 0.5, 0.75, 1].map(n => shape(axes.map(() => n), 'grid')).join('')}
      ${axes.map((label, i) => {
        const [x, y] = point(i, 90);
        const [tx, ty] = point(i, 113);
        return `<line x1="190" y1="126" x2="${x}" y2="${y}"/><text x="${tx}" y="${ty + 4}" text-anchor="${i === 0 || i === 3 ? 'middle' : i < 3 ? 'start' : 'end'}">${label}</text>`;
      }).join('')}
      ${shape(p90.map(norm), 'p90')}${shape(med.map(norm), 'median')}${shape(values.map(norm), 'self')}
      ${values.map((v, i) => {
        const [x, y] = point(i, 90 * norm(v, i));
        return `<circle cx="${x}" cy="${y}" r="3.2"><title>${axes[i]} ${show(v, i)} · 中位数 ${show(med[i], i)} · 前 10% ${show(p90[i], i)}</title></circle>`;
      }).join('')}</svg>
    <div class="pd-legend"><b>本人</b><span>中位数</span><em>前 10%</em></div>
    <small class="pd-foot">超视距火力：发射时相距 20 km 以上的真人击毁，按每局平均。</small></article>`;
}

// Last 20 matches, oldest to newest: bar = kills, letter + pattern = result, line = mean of the 5 matches up to that one.
function formStrip(rows) {
  const recent = rows.slice(0, 20).reverse();
  const s = aggregate(recent);
  let seq = 0, kseq = 0, longest = 0, run = 0;
  for (const r of recent) {
    seq = r.outcome === 2 ? seq + 1 : 0;
    kseq = r.k ? kseq + 1 : 0;
    longest = Math.max(seq, longest);
    run = Math.max(kseq, run);
  }
  const head = `<article class="panel pd-recent"><h2>近期状态 <small>最近 ${s.n} 局 · 左旧右新</small></h2>`;
  if (!recent.length) return head + '<p class="pd-empty">当前筛选下暂无近期出击。</p></article>';
  const top = Math.max(4, Math.ceil(s.max / 2) * 2);
  const mean = recent.map((_, i) => {
    const at = recent.length - 1 - i;
    const five = rows.slice(at, at + 5);
    return five.length === 5 ? five.reduce((x, r) => x + r.k, 0) / 5 : null;
  });
  const line = mean.map((v, i) => (v == null ? '' : `${i + 0.5},${top - v}`)).filter(Boolean).join(' ');
  const read = (r, i) => `${mapParts(r.map).name} · ${craft(r.cid)} · ${['失败', '平局', '胜利'][r.outcome]} · ${r.k} 击杀${mean[i] == null ? '' : ` · 5 局平均 ${mean[i].toFixed(1)}`}`;
  const last = recent.length - 1;
  return head + `<div class="pd-numbers">${[['对位 K/D', s.pure.toFixed(2)], ['胜率', pct(s.wr)], ['最长连胜', longest], ['连续有击杀', run]].map(([label, n]) => `<div><small>${label}</small><b>${n}</b></div>`).join('')}</div>
    <p class="pd-readout" id="form-readout">${dateSpan(recent[last].ts, true)} <span>${esc(read(recent[last], last))}</span></p>
    <div class="pd-plot"><div class="pd-axis" aria-hidden="true"><span>${top}</span><span>${top / 2}</span><span>0</span></div>
      <div class="pd-plot__scroll"><div class="pd-strip" style="--n:${recent.length}">
      ${recent.map((r, i) => {
        const rest = read(r, i);
        return `<button type="button" data-show="${r.game}" data-epoch="${r.ts}" data-tip-rest="${esc(rest)}" class="r${r.outcome}" style="--h:${(100 * r.k / top).toFixed(1)}%" title="${esc(date(r.ts) + ' · ' + rest)}"><span class="pd-strip__bar"><b>${r.k}</b><i></i></span><span class="pd-strip__out">${['负', '平', '胜'][r.outcome]}</span><span class="pd-sr"> ${esc(date(r.ts) + ' · ' + rest)}</span></button>`;
      }).join('')}
      ${line ? `<svg viewBox="0 0 ${recent.length} ${top}" preserveAspectRatio="none" aria-hidden="true"><polyline points="${line}"/></svg>` : ''}
    </div><div class="pd-ends"><span>${dateSpan(recent[0].ts, true)}</span><span>${dateSpan(recent[last].ts, true)}</span></div></div></div>
    <small class="pd-foot pd-form-key"><span><i class="is-win"></i>胜</span><span><i class="is-loss"></i>负</span><span><i class="is-mean"></i>5 局平均击杀</span><span>柱高 = 真人击杀，点柱子看计分板</span></small></article>`;
}

const formula = '按同版本、同时间窗的全服样本均值补入 20 局先验。评分 = 20×存活率 + 25×K/(K+对位死亡) + 25×K/(K+局数) + 20×胜率 + 10×min(1,4×导弹击毁/发射)。全服指本站已收录像样本，同分并列计算。';

// Authentic War Thunder avatar resolution ONLY — never guess a nation face!
function portrait(pid) {
  const custom = db?.overrides?.[key(pid)]?.avatar;
  if (custom && validAvatars.has(custom)) return custom;
  if (validAvatars.has('cardicon_default')) return 'cardicon_default';
  if (validAvatars.has('pilot_default')) return 'pilot_default';
  return 'usa_modern_01';
}

function avatarImgHtml(pid, size) {
  const iconId = portrait(pid);
  return `<img src="./avatars/${esc(iconId)}.webp" width="${size}" height="${size}" loading="lazy" onerror="this.onerror=null;this.src='./logo.svg'" alt="飞行员游戏头像">`;
}

function identity(a, c) {
  const i = selected;
  const career = aggregate(h.history);
  const home = dir.info[4][i];
  const main = h.history.filter(r => r.cid === home);
  const hasCohort = Boolean(c && a.n);
  const score = rating(a, c);
  const grade = tier(score);
  const top = hasCohort ? (100 * c.bins[Math.round(score * 10)] / c.count) : null;

  const catalog = portraits?.titles || {};
  const honors = [];
  const earn = (id, condition) => {
    if (catalog[id]) honors.push([id, condition]);
  };
  if (h.honors & 4) earn('title_champion', '在冠军队伍中有 TSS 实战记录');
  if (h.honors & 2) earn('title_wings_of_victory', 'TSS 总决赛出击');
  if (h.honors & 8) earn('heroic_sniper', '版本最远发射或飞行距离击杀记录保持者');
  if (career.max >= 10) earn('marks_10_fighters', '单局至少 10 次真人击杀');
  if (career.max >= 8) earn('heroic_fighter', '单局至少 8 次真人击杀');
  if (h.history.some(r => !r.d && r.k >= 5)) earn('heroic_survivor', '单局至少 5 次真人击杀且零死');
  if (career.n >= 20 && career.pure >= 3) earn('title_flying_ace', '出击至少 20 次，对位 K/D ≥3');
  if (career.n >= 20 && career.survive >= 0.6 && career.wr >= 0.6) earn('title_wings_of_victory', '至少 20 局，胜率和存活率均 ≥60%');
  if (career.max >= 5) earn('marks_5_fighters', '单局至少 5 次真人击杀');
  if (main.length >= 20) earn('title_experienced_pilot', craft(home) + ' · 累计出击 ' + main.length + ' 次');
  if (h.history.some(r => r.rank >= 30)) earn('title_jet_powered', '有 BR 11.0 及以上空战出击记录');
  if (h.honors & 1) earn('title_promising_pilot', 'TSS 参赛选手');

  // Authentic War Thunder equipped title ONLY — never fabricate a title from replay stats!
  const equippedTitleId = db?.overrides?.[key(i)]?.title;
  const equippedTitle = equippedTitleId && catalog[equippedTitleId] ? catalog[equippedTitleId] : null;
  const equippedText = equippedTitle
    ? (equippedTitle[0] && equippedTitle[1] && equippedTitle[0] !== equippedTitle[1]
        ? `${equippedTitle[0]} · ${equippedTitle[1]}`
        : (equippedTitle[0] || equippedTitle[1] || ''))
    : '';

  const mainCraftInner = career.n ? `主力机型　${aircraft(home)}` : '暂无出击记录';
  const titleHtml = equippedText
    ? `<span class="pd-equipped-title" title="游戏内当前装备头衔">${esc(equippedText)}</span><small class="pd-main-craft">${mainCraftInner}</small>`
    : `<span class="pd-main-craft">${mainCraftInner}</span>`;

  const former = [...new Set((dir.aliases[i] || []).map(x => x.match(/^\[([^\]]+)\] /)?.[1]).filter(x => x && x !== dir.tags[i]))];
  const aliases = [...new Set((dir.aliases[i] || []).map(x => x.replace(/^\[[^\]]+\] /, '')).filter(x => x !== name(i)))];

  return `<section class="panel pd-head" data-tier="${hasCohort ? grade : 'C'}">
    <div class="ef-stage" aria-hidden="true"><i class="ef-wedge"></i><i class="ef-slash"></i></div><k-art class="head-art" aria-hidden="true" data-main="${career.n && db.crafts[home] ? esc(db.crafts[home][2]) : ''}" hidden></k-art>
    <div class="pd-portrait">${avatarImgHtml(i, 110)}</div>
    <div class="pd-identity"><div class="pd-eyebrow"><span class="pd-crumb"><span aria-hidden="true">//</span> 飞行员查询 <span aria-hidden="true">/</span> 档案</span> ${hasTss(h) ? '<b>TSS 赛事</b>' : ''}</div>
      <h1>${badge(dir.tags[i])}${esc(name(i))}</h1>
      <div class="pd-title">${titleHtml}${career.n ? '<button type="button" class="pd-share-btn" data-share="career">导出长图</button>' : ''}</div>
      ${former.length ? '<small class="pd-former">曾属　' + former.map(badge).join('') + '</small>' : ''}
      ${aliases.length ? `<details class="pd-alias ui-fold"><summary>曾用名与录像昵称 · ${aliases.length} 个</summary><small>${aliases.map(esc).join(' / ')}</small></details>` : ''}
      ${honors.length ? `<div class="pd-ribbons" role="group" aria-label="本站录像实测勋表"><small class="pd-ribbons__tag" title="按本站已收录录像的实测战绩评定，点勋表看依据">实测勋表</small>${honors.map(([hid, why], j) => {
        const label = catalog[hid][0];
        return `<button type="button" class="pd-ribbon" data-ribbon-why="${esc(label + '：' + why)}" title="${esc(why)}" style="--i:${j}">${esc(label)}</button>`;
      }).join('')}</div>` : ''}
    </div>
    <div class="pd-rating">
      <div class="pd-rating__top">
        <details><summary>综合战力评分</summary><p>${formula}</p></details>
        <span class="pd-scope-badge" title="当前评分与数据统计范围">${esc(activeScopeLabel())}</span>
      </div>
      <strong>${hasCohort ? score.toFixed(1) : '—'}</strong> ${hasCohort ? '<b>' + grade + '</b>' : ''}
      <small>${top === null ? '暂无可比样本' : everyone() + '前 ' + (top < 0.01 ? '0.01' : top.toFixed(2)) + '% · ' + num(c.count) + ' 人'}</small>
    </div>
  </section>`;
}

function controls() {
  const group = (field, label, options) => `<div class="pd-switch" role="group" aria-label="${label}">${options
    .map(([k, v]) => `<button type="button" data-filter="${field}" data-val="${k}" aria-pressed="${state[field] === k}">${v}</button>`)
    .join('')}</div>`;
  const eras = [[-1, '全版本'], [263, '2.63'], [261, '2.61'], ...(hasTss(h) ? [[0, 'TSS']] : [])];
  return `<div class="pd-controls">${group('era', '游戏版本', eras)}
    ${group('days', '时间窗', [[0, '永久'], [30, '30 天'], [7, '7 天'], [1, '24 小时']])}</div>`;
}

const SECTIONS = [['overview', '概览'], ['planes', '机型'], ['arms', '导弹'], ['log', '对局']];
// One page for both sides of the site: the sections of the side the visitor is on come first.
function sections() {
  const own = (x, id, label) => (x && !x.host.hidden ? [[id, label]] : []);
  const on = onGround(), kd = own(ground, 'ground', '陆战'), sq = own(squad, 'squadron', '联队战'), cup = own(events, 'gtss', '赛事'), older = own(low, 'low', '12.0 以下'), last = own(career, 'official', '官方');
  const land = on ? [...sq, ...cup, ...kd] : [...kd, ...sq, ...cup];
  return on && land.length ? [...land, ['overview', '空战'], ...SECTIONS.slice(1), ...older, ...last] : [...SECTIONS, ...older, ...land, ...last];
}
const tabs = () => sections()
  .map(([id, label], i) => `<a href="#${id}" data-jump="${id}"${i ? '' : ' aria-current="true"'}>${label}</a>`).join('') + '<i aria-hidden="true"></i>';
const sectionBar = () => `<div class="pd-bar"><nav class="pd-nav" aria-label="档案分区" style="--tabs:${sections().length}">${tabs()}</nav>${controls()}</div>`;
// The squadron or the official section came or went after the bar was drawn.
function syncTabs() {
  const nav = $('.pd-nav');
  if (!nav) return;
  nav.style.setProperty('--tabs', sections().length);
  nav.innerHTML = tabs();
  spySections();
}

// ── Standing against the whole site ─────────────────────────────────────────────────────────────
// m.cohorts['<era>/<days>'].curves = [median, P90, P99] over every pilot with a match in that scope, one
// column per axis. Only these three points are published, so the page names bands, never an exact percentile.
const AXIS = { pure: 0, kr: 1, wr: 2, survive: 3, evade: 5 };
function standing(c, field, x, n) {
  const axis = AXIS[field];
  if (!c || axis == null) return null;
  const [med, p90, p99] = c.curves.map(row => row[axis]);
  const span = (a, b) => (b > a ? (x - a) / (b - a) : 1);
  const pos = x <= med ? 50 * ratio(x, med) : x <= p90 ? 50 + 40 * span(med, p90) : x < p99 ? 90 + 9 * span(p90, p99) : 100;
  const label = n < MIN_N ? '样本不足，不评分位' : x >= p99 ? everyone() + '前 1%' : x >= p90 ? everyone() + '前 10%' : x > med ? '高于中位数' : x === med ? '等于中位数' : '低于中位数';
  return { med, pos: Math.max(0, Math.min(100, pos)), label };
}

// Change between two versions with its uncertainty: Newcombe for shares, log ratio for K/D, Welch for per-match means.
function versionChange(field, now, before) {
  const A = aggregate(now), B = aggregate(before);
  const minN = Math.min(A.n, B.n);
  if (!minN) return null;
  if (field === 'wr') return { ...ui.rateDiff(A.w, A.w + A.l, B.w, B.w + B.l), minN };
  if (field === 'survive') return { ...ui.rateDiff(Math.max(0, A.n - A.d), A.n, Math.max(0, B.n - B.d), B.n), minN };
  if (field === 'pure' || field === 'kd') {
    const den = field === 'pure' ? 'dp' : 'd';
    const se = Math.sqrt([A.k, A[den], B.k, B[den]].reduce((x, v) => x + 1 / Math.max(0.5, v), 0));
    return { d: A[field] - B[field], significant: Math.abs(Math.log(Math.max(1e-6, A[field]) / Math.max(1e-6, B[field]))) > 1.96 * se, minN };
  }
  const col = { kr: 'k', fire: 'f', avg: 'score' }[field];
  const stat = rows => {
    const mean = rows.reduce((x, r) => x + r[col], 0) / rows.length;
    return [mean, rows.reduce((x, r) => x + (r[col] - mean) ** 2, 0) / Math.max(1, rows.length - 1) / rows.length];
  };
  const [ma, va] = stat(now), [mb, vb] = stat(before);
  return { d: ma - mb, significant: Math.abs(ma - mb) > 1.96 * Math.sqrt(va + vb), minN };
}

function kpis(a, rows, c) {
  const era = e => rows.filter(r => r.era === e);
  const [now, before] = state.era === -1 ? [era(263), era(261)] : [[], []];

  function change(field, share, digits = 2) {
    if (!now.length || !before.length) return '';
    const x = versionChange(field, now, before);
    if (!x) return '';
    const size = share ? (100 * Math.abs(x.d)).toFixed(1) + ' 个百分点' : digits ? Math.abs(x.d).toFixed(digits) : num(Math.round(Math.abs(x.d)));
    const tip = `同一时间窗内 2.63（${now.length} 局）减 2.61（${before.length} 局）：${x.d < 0 ? '−' : '+'}${size}`;
    if (x.minN < MIN_N) return `<span class="pd-delta" title="${tip}">与 2.61 相比样本不足</span>`;
    if (!x.significant) return `<span class="pd-delta" title="${tip}，95% 区间包含 0">与 2.61 差异不显著</span>`;
    const tone = field === 'fire' ? '' : x.d > 0 ? ' r2' : ' r0';
    return `<span class="pd-delta${tone}" title="${tip}">2.63 比 2.61 ${x.d > 0 ? '高' : '低'} ${size}</span>`;
  }

  function gauge(label, field, show) {
    const s = standing(c, field, a[field], a.n);
    if (!s) return '';
    return `<span class="pd-gauge${a.n < MIN_N ? ' is-thin' : ''}" role="img" aria-label="${label}：${s.label}，${everyone()}中位数 ${show(s.med)}" title="刻度：中位数、前 10%、前 1%"><i style="width:${s.pos.toFixed(1)}%"></i></span>
      <small class="pd-standing"><b>${s.label}</b> <span>中位 ${show(s.med)}</span></small>`;
  }

  const f2 = x => x.toFixed(2);
  const range = (k, n) => {
    const w = ui.wilson(k, n);
    return w ? `95% 区间 ${(100 * w.lo).toFixed(0)}–${pct(w.hi).replace(/\.\d/, '')}` : '';
  };
  const big = (label, val, extra, sub, delta) => `<article class="panel"><small>${label}</small><div><b>${val}</b></div>${extra}<small>${sub}</small>${delta}</article>`;
  const row = (label, val, sub, delta) => `<article class="panel is-minor"><small>${label}</small><div><b>${val}</b></div><small>${sub}</small>${delta}</article>`;
  const draws = a.n - a.w - a.l;
  const e = ui.evidence(a.n);
  const outcome = `<span class="pd-wld" role="img" aria-label="${a.w} 胜，${a.l} 负，${draws} 平"><i style="flex:${a.w}"></i><i style="flex:${draws}"></i><i style="flex:${a.l}"></i></span>
      <small class="pd-standing"><b>${e.label}</b></small>`;

  return `<div class="pd-kpis">
    ${big('出击局数', num(a.n), outcome, `${a.w} 胜 / ${a.l} 负 / ${draws} 平`, '')}
    ${big('胜率', pct(a.wr), gauge('胜率', 'wr', pct), range(a.w, a.w + a.l), change('wr', true))}
    ${big('对位 K/D', f2(a.pure), gauge('对位 K/D', 'pure', f2), `${num(a.k)} 击杀 / ${num(a.dp)} 次被真人击落`, change('pure'))}
    ${big('每局击杀 KR', f2(a.kr), gauge('每局击杀', 'kr', f2), `单局最高 ${a.max} 杀`, change('kr'))}
    ${big('存活率', pct(a.survive), gauge('存活率', 'survive', pct), range(Math.max(0, a.n - a.d), a.n), change('survive', true))}
    ${row('总 K/D', f2(a.kd), `含撞地等，共死亡 ${num(a.d)} 次`, change('kd'))}
    ${row('每局发射', f2(a.fire), `每局规避 ${f2(a.evade)} 发 · 平均存活 ${clock(a.time)}`, change('fire'))}
    ${row('每局得分', num(Math.round(a.avg)), `累计 ${num(a.score)} 分`, change('avg', false, 0))}
  </div>
  <p class="pd-note">${c ? `<span>分位和中位数取自同版本、同时间窗的 ${num(c.count)} 名飞行员；刻度条上的三道刻度是中位数、前 10%、前 1%。</span>` : ''}</p>`;
}

// ── Site-wide missile averages ──────────────────────────────────────────────────────────────────
// Read from the ranking overview (combat_overview_<era>, ~0.6 MB) that the 强度排行榜 page already publishes.
// Rows: [rank, craft, missile, guidance, n, hits, kills, exact, Σlaunch m, launches with a distance, …];
// one list per window (1 / 7 / 30 days / all), null = same as the shorter window. Any failure → no baseline.
// Era 0 holds the TSS matches. The split directory brings the sums per missile along (all, by), which is all the
// page needs; the exported images also compare per aircraft (pair, planes) and read the file.
const siteMissiles = new Map(), siteTables = new Map();
function loadSiteMissiles(era) {
  if (!siteMissiles.has(era)) {
    const job = loadSiteTables(era);
    siteMissiles.set(era, job);
    job.then(list => { if (!list && siteMissiles.get(era) === job) siteMissiles.delete(era); });
  }
  return siteMissiles.get(era);
}
function loadSiteTables(era) {
  if (!siteTables.has(era)) {
    siteTables.set(era, (async () => {
      const entry = (await pagesMeta()).meta?.combat_overviews?.[era];
      if (!entry) return null;
      const [packed, sig, size, sha] = entry;
      const { eras, crafts: catalog } = JSON.parse(text(await verified(`combat_overview_${era}.bin.gz`, size, sha, [packed, sig])));
      const table = eras[era];
      let rows = [];
      return [0, 1, 2, 3].map(i => {
        rows = table.missiles[i] ?? rows;
        const all = Array(6).fill(0), by = new Map(), pair = new Map(), planes = new Map();
        const slot = (map, id, n) => map.get(id) || map.set(id, Array(n).fill(0)).get(id);
        for (const r of rows) {
          const v = slot(by, r[2], 6), p = slot(pair, catalog[r[1]] + '|' + r[2], 6);
          [r[4], r[5], r[6], r[7], r[8], r[9]].forEach((x, j) => { v[j] += x; p[j] += x; all[j] += x; });
        }
        // Per aircraft: [n, k, d, dp, w, l, fired, evaded, ms]; the low two bits of r[0] are the age band.
        for (const r of table.aircraft) {
          if ((r[0] & 3) > i) continue;
          const v = slot(planes, catalog[r[2]], 9);
          for (let j = 0; j < 9; j++) v[j] += r[3 + j];
        }
        return { all, by, pair, planes };
      });
    })().catch(() => { siteTables.delete(era); return null; }));
  }
  return siteTables.get(era);
}
const siteEra = () => (state.era === -1 ? 263 : state.era);
const everyone = (gap = '') => (state.era === 0 ? gap + 'TSS ' : '全服'); // who the averages are about
const everyoneSite = () => (state.era === -1 ? '全服 2.63 ' : everyone());
const siteReady = new Map();
let site = null;
// Set `site` for the current scope if its file is here already; otherwise fill the verdict and the table in when it lands.
function useSiteMissiles() {
  const era = siteEra(), pid = selected;
  const pick = list => list?.[{ 1: 0, 7: 1, 30: 2, 0: 3 }[state.days]] ?? null;
  site = pick(siteReady.get(era));
  if (siteReady.has(era)) return;
  loadSiteMissiles(era).then(list => {
    if (list) siteReady.set(era, list);
    if (!list || selected !== pid || siteEra() !== era || !$('#verdict')) return;
    site = pick(list);
    $('#verdict').outerHTML = verdict();
    refreshArmsTable();
  });
}

// ── The answer: how this pilot flies, computed from the tables below ─────────────────────────────
function verdict() {
  const a = aggregate(active);
  const c = m.cohorts[state.era + '/' + state.days];
  const byCraft = new Map();
  for (const r of active) byCraft.set(r.cid, (byCraft.get(r.cid) || 0) + 1);
  const crafts = [...byCraft].sort((x, y) => y[1] - x[1]);
  const line = (id, label, html) => `<span class="pd-say"><a href="#${id}" data-jump="${id}">${label}</a><span>${html}</span></span>`;
  const lines = [];
  const traits = [];
  const skill = a.n >= MIN_N && a.dp + a.k >= MIN_N ? standing(c, 'pure', a.pure, a.n) : null;
  if (skill?.pos >= 90) traits.push(`对位 K/D ${skill.label}`);

  if (crafts.length) {
    const [cid, n] = crafts[0];
    lines.push(line('planes', '机型', `${esc(craft(cid))} 飞了 ${num(n)} 局，占 ${pct(n / a.n)}` +
      (crafts[1] ? `；其次是 ${esc(craft(crafts[1][0]))}，${num(crafts[1][1])} 局。` : '，只飞这一种。')));
  }

  const arms = [...planeCube.items.values()];
  const sum = i => arms.reduce((x, item) => x + item.v[i], 0);
  if (sum(5) >= MIN_N) {
    const mine = sum(4) / sum(5) / 1000;
    const base = site?.all[5] ? site.all[4] / site.all[5] / 1000 : null;
    if (base) {
      const gap = mine / base - 1;
      if (gap >= 0.15) traits.push('偏远距发射');
      else if (gap <= -0.15) traits.push('偏近距发射');
      lines.push(line('arms', '射程', `平均在 ${mine.toFixed(1)} km 发射，${everyoneSite()}平均 ${base.toFixed(1)} km，` +
        (Math.abs(gap) < 0.15 ? '差不多。' : `${gap > 0 ? '远' : '近'} ${Math.abs(100 * gap).toFixed(0)}%。`)));
    } else {
      lines.push(line('arms', '射程', `平均在 ${mine.toFixed(1)} km 发射；20 km 以外的击杀每局 ${ratio(a.bvr, a.n).toFixed(2)} 次${c ? `，${everyone()}中位 ${c.curves[0][4].toFixed(2)} 次` : ''}。`));
    }
  }

  const alive = Math.max(0, a.n - a.d);
  const w = ui.wilson(alive, a.n);
  if (w && a.n >= MIN_N) {
    // Mean deaths per match over the whole scope; most matches end in one death, so 1 − mean is the site's survival rate.
    const base = c ? Math.max(0, 1 - c.prior[1]) : null;
    const higher = base != null && w.lo > base, lower = base != null && w.hi < base;
    if (higher) traits.push(a.survive >= 0.5 ? '活得久' : '比多数人能活');
    // Trades well but rarely flies home: K/D against people above 1 beyond chance.
    else if (a.pure >= 1.2 && Math.log(a.pure) > 1.96 * Math.sqrt(1 / Math.max(1, a.k) + 1 / Math.max(1, a.dp))) traits.push('以命换机');
    lines.push(line('overview', '存活', `${pct(a.survive)} 的局活到最后` +
      (base == null ? '' : `，${everyone()}平均 ${pct(base)}，${higher ? '明显更高' : lower ? '明显更低' : '差异不显著'}`) +
      `；${a.dp ? `每被真人击落 1 次，换 ${a.pure.toFixed(1)} 架` : '没有被真人击落过'}。`));
  }

  const recent = active.slice(0, 20), older = active.slice(20);
  if (recent.length === 20 && older.length >= MIN_N) {
    const R = aggregate(recent), O = aggregate(older);
    const kills = versionChange('kr', recent, older), wins = versionChange('wr', recent, older);
    const say = [
      kills.significant ? `每局击杀${kills.d > 0 ? '升到' : '降到'} ${R.kr.toFixed(2)}（此前 ${O.kr.toFixed(2)}）` : '',
      wins.significant ? `胜率${wins.d > 0 ? '升到' : '降到'} ${pct(R.wr)}（此前 ${pct(O.wr)}）` : '',
    ].filter(Boolean);
    lines.push(line('overview', '走势', say.length
      ? `近 20 局${say.join('，')}。`
      : `近 20 局平均每局 ${R.kr.toFixed(2)} 杀、胜率 ${pct(R.wr)}，和此前 ${num(older.length)} 局的水平差不多。`));
  }

  const solid = arms.filter(x => x.v[0] >= MIN_N).sort((x, y) => y.v[0] - x.v[0]);
  if (solid.length) {
    const top = solid[0], rate = top.v[2] / top.v[10];
    const b = site?.by.get(top.mid);
    const diff = b ? ui.rateDiff(top.v[2], top.v[10], b[2], b[0]) : null;
    const best = solid.slice(1).filter(x => {
      const d = ui.rateDiff(x.v[2], x.v[10], top.v[2], top.v[10]);
      return d?.significant && d.d > 0;
    }).sort((x, y) => ui.wilson(y.v[2], y.v[10]).lo - ui.wilson(x.v[2], x.v[10]).lo)[0];
    lines.push(line('arms', '导弹', `${esc(weapon(top.mid))} 打得最多：${num(top.v[0])} 发，击毁率 ${pct(rate)}` +
      (diff ? `，${diff.significant ? `${diff.d > 0 ? '高于' : '低于'}${everyone(' ')}同型的 ${pct(b[2] / b[0])}` : `和${everyone(' ')}同型的 ${pct(b[2] / b[0])} 差不多`}` : '') +
      (best ? `；击毁率更高的是 ${esc(weapon(best.mid))}（${num(best.v[0])} 发，${pct(best.v[2] / best.v[10])}）。` : '。')));
  }

  const main = crafts.length ? `<em>${esc(craft(crafts[0][0]))}</em>` : '';
  const title = !a.n ? '当前范围内没有出击记录'
    : a.n < MIN_N ? `只收录到 <em>${a.n} 局</em>，还看不出稳定的打法`
      : `${traits.length ? traits.join('、') : `各项都接近${everyone(' ')}平均`}，主要开 ${main}`;
  return ui.insightHtml({ title, body: lines.join(''), id: 'verdict' });
}

// Rates from fewer than 30 matches or launches never take part in a ranking: they go below the solid rows.
const RATE_FIELDS = new Set(['wr', 'pure', 'kd', 'kr', 'fire', 'evade', 'time', 'avg', 'kill', 'hit', 'hitKm', 'launchKm', 'travelKm']);
function sorted(rows, id, score, sample = () => MIN_N, order = sorts[id]) {
  const [field, direction] = order;
  const split = RATE_FIELDS.has(field);
  return [...rows].sort((a, b) => {
    if (split) {
      const thin = +(sample(a) < MIN_N) - +(sample(b) < MIN_N);
      if (thin) return thin;
    }
    const x = score(a, field);
    const y = score(b, field);
    if (x == null || y == null) return +(x == null) - +(y == null);
    return direction * (typeof x === 'string' ? x.localeCompare(y, 'zh-CN', { numeric: true }) : x - y);
  });
}

// Divider in front of the first thin row, only while the table is ranked by a rate.
function withDivider(rows, id, sample, columns, what, draw) {
  const split = RATE_FIELDS.has(sorts[id][0]);
  let open = false;
  return rows.map(row => {
    const first = split && !open && sample(row) < MIN_N;
    if (first) open = true;
    return (first ? `<tr class="pd-divider"><td colspan="${columns}">${what}少于 ${MIN_N}，区间太宽，不参与排名</td></tr>` : '') + draw(row);
  }).join('');
}

function headings(id, fields) {
  const [by, d] = sorts[id];
  return Object.entries(fields).map(([k, f]) => {
    const { label, full = '', unit = '' } = typeof f === 'string' ? { label: f } : f;
    return `<th scope="col" data-col="${k}" aria-sort="${by === k ? (d === 1 ? 'ascending' : 'descending') : 'none'}"><button type="button" data-sort="${id}" data-by="${k}"${full ? ` title="${full}"` : ''}><span>${label}${unit ? `<small>${unit}</small>` : ''}</span></button></th>`;
  }).join('');
}

function rateCell(k, n, { base = null, max = 1, label = '', tone = n < MIN_N ? 'thin' : '' } = {}) {
  const w = ui.wilson(k, n);
  if (!w) return '<span class="pd-rate"><b>—</b></span>';
  return `<span class="pd-rate"><b>${pct(w.p)}</b>${ui.intervalHtml({ value: w.p, lo: w.lo, hi: w.hi, base, max, label, tone })}</span>`;
}

function planes() {
  const groups = new Map();
  for (const row of active) {
    if (!groups.has(row.cid)) groups.set(row.cid, []);
    groups.get(row.cid).push(row);
  }
  const rows = [...groups].map(([cid, g]) => ({
    cid,
    name: craft(cid),
    ranks: [...new Set(g.map(x => x.rank))].sort((a, b) => a - b),
    ...aggregate(g),
  }));
  const fields = {
    name: '飞机',
    rank: { label: 'BR', full: '出击时的实际 BR' },
    n: '出击',
    wr: '胜率',
    pure: { label: '对位 K/D', full: '真人击杀 / 被真人击落' },
    kd: { label: '总 K/D', full: '真人击杀 / 全部死亡' },
    kr: { label: 'KR', full: '每局真人击杀' },
    fire: { label: '发射', full: '每局导弹发射', unit: '每局' },
    evade: { label: '规避', full: '每局规避导弹', unit: '每局' },
    time: { label: '存活', full: '平均存活时间' },
    avg: { label: '得分', full: '每局得分', unit: '每局' },
  };
  const all = aggregate(active);
  const thin = rows.filter(r => r.n < MIN_N).length;
  const headHtml = `<div class="pd-section"><h2>出战机型 <small>${rows.length} 种</small></h2><small>点机型筛选下方对局，点左侧箭头看导弹构成</small></div>`;
  if (!rows.length) {
    return headHtml + `<p class="pd-empty"><span>当前筛选范围内暂无出战机型记录。</span><button type="button" class="pd-reset-btn" data-reset-scope>重置筛选</button></p>`;
  }
  return headHtml + `<div class="pd-scroll"><table class="pd-sortable"><thead><tr><th class="pd-col-expand" scope="col"><span class="pd-sr">展开</span></th>${headings('plane', fields)}</tr></thead><tbody>${withDivider(
    sorted(rows, 'plane', (a, k) => (k === 'rank' ? a.ranks.at(-1) : a[k]), a => a.n), 'plane', a => a.n, 12, '出击局数', a => {
      const isSel = state.air !== '' && Number(state.air) === a.cid;
      const f2 = k => a[k].toFixed(2);
      const ranks = a.ranks.length > 1 ? br(a.ranks[0]) + '–' + br(a.ranks.at(-1)) : br(a.ranks[0]);
      return `<tr data-aircraft="${a.cid}" class="${isSel ? 'is-selected' : ''}${a.n < MIN_N ? ' is-thin' : ''}">
      <td class="pd-col-expand"><button type="button" class="pd-expand-btn" data-expand="${a.cid}" aria-label="展开 ${esc(a.name)} 导弹构成" aria-expanded="false"></button></td>
      <td><button type="button" class="pd-plane-btn" data-plane="${a.cid}">${unitArt(a.cid)}${aircraft(a.cid)}</button><button type="button" class="pd-share-mini" data-share="plane" data-share-id="${a.cid}" aria-label="导出 ${esc(a.name)} 长图">导出</button></td>
      <td data-col="rank" title="${a.ranks.map(br).join(' / ')}">${ranks}</td>
      <td>${num(a.n)}</td><td>${rateCell(a.w, a.w + a.l, { base: all.wr, label: a.name + ' 胜率' })}</td>
      ${['pure', 'kd', 'kr', 'fire', 'evade'].map(k => `<td data-col="${k}">${f2(k)}</td>`).join('')}
      <td data-col="time">${clock(a.time)}</td><td data-col="avg">${num(Math.round(a.avg))}</td></tr>
      <tr hidden><td colspan="12"><dl class="pd-extra"><div><dt>BR</dt><dd>${ranks}</dd></div><div><dt>总 K/D</dt><dd>${f2('kd')}</dd></div><div><dt>每局发射</dt><dd>${f2('fire')}</dd></div><div><dt>每局规避</dt><dd>${f2('evade')}</dd></div><div><dt>平均存活</dt><dd>${clock(a.time)}</dd></div><div><dt>每局得分</dt><dd>${num(Math.round(a.avg))}</dd></div></dl>
        <button type="button" class="pd-share-btn pd-share-phone" data-share="plane" data-share-id="${a.cid}">导出这架飞机的长图</button>
        <h3>导弹构成 <small>${esc(activeScopeLabel())}</small></h3><div class="pd-breakdown" data-carrier="${a.cid}"></div></td></tr>`;
    })}</tbody></table></div>
    <p class="pd-note"><span>胜率横条是 95% 区间，细竖线是本人总胜率 ${pct(all.wr)}${thin ? `；出击不到 ${MIN_N} 局的 ${thin} 种机型已变淡` : ''}。</span></p>`;
}

function wingmen() {
  const isFiltered = state.era !== -1 || state.days !== 0;
  return `<article class="panel pd-wing"><h2>常见同队战友 <small>生涯最近 20 局</small></h2>
    ${h.wings.map(([id, n, w]) => `<div><span>${pilot(id)}</span><small>同队 ${n} 局 · ${w} 胜</small></div>`).join('') || '<p>最近 20 局里没有同队两次以上的战友。</p>'}
    ${isFiltered ? '<small class="pd-foot">这里固定统计生涯最近 20 局，不随版本和时间窗变化。</small>' : ''}</article>`;
}

const missileFields = {
  n: { label: '发射', full: '发射数' },
  kill: { label: '击毁率', full: '玩家击毁率：击毁真人 / 发射' },
  hit: { label: '命中率', full: '命中率：命中 / 发射' },
  launchKm: { label: '发射距离', full: '平均发射距离', unit: 'km' },
  hitKm: { label: '命中弹距离', full: '命中的弹平均在多远发射', unit: 'km' },
  travelKm: { label: '飞行路程', full: '导弹平均飞行路程', unit: 'km' },
  maxLaunchKm: { label: '最远发射', full: '最远发射距离击杀', unit: 'km' },
  maxTravelKm: { label: '最远路程', full: '最远飞行路程击杀', unit: 'km' },
  hits: { label: '命中', full: '命中数' },
  kills: { label: '击毁', full: '玩家击毁数' },
};
const METRIC_KEYS = Object.keys(missileFields);
const guidance = { arh: '主动雷达 ARH', sarh: '半主动 SARH', ir: '红外 IR', other: '其他' };

function visibleMetricEntries() {
  const entries = Object.entries(missileFields).filter(([k]) => !hidden.has(k));
  if (entries.length > 0) return entries;
  // Defensive guarantee: keep at least 1 metric column so --cols >= 1 always holds!
  hidden.delete(METRIC_KEYS[0]);
  return [[METRIC_KEYS[0], missileFields[METRIC_KEYS[0]]]];
}

function syncColumnCheckboxes() {
  const entries = visibleMetricEntries();
  const lastOnlyKey = entries.length === 1 ? entries[0][0] : null;
  document.querySelectorAll('.pd-fields input[data-hide]').forEach(cb => {
    const k = cb.dataset.hide;
    cb.checked = !hidden.has(k);
    if (METRIC_KEYS.includes(k)) {
      cb.disabled = k === lastOnlyKey;
      cb.title = k === lastOnlyKey ? '至少保留 1 项指标列' : '';
    }
  });
}

function value(item, k, robust = false) {
  if (k === 'maxLaunchKm' || k === 'maxTravelKm') {
    const n = k === 'maxLaunchKm' ? item.best[0]?.launch : item.best[1]?.travel;
    return n == null ? null : n / 1000;
  }
  return combatScore(item.v, [], k, robust, true);
}

function ammoTable(all, kind = 'arms') {
  const main = kind === 'arms';
  const id = main ? 'arms' : 'detail';
  const fields = Object.fromEntries(visibleMetricEntries());
  const columns = Object.keys(fields).length + 1 + +main;
  const threshold = !main
    ? 1
    : state.minimum === 'auto'
      ? Math.min(200, Math.max(1, Math.floor(Math.max(0, ...all.map(x => x.v[0])) / 10)))
      : +state.minimum;
  const shots = x => x.v[0];
  const rows = sorted(all.filter(x => x.v[0] >= threshold), id, (a, k) => value(a, k, main && state.robust), shots);
  if (!rows.length) return '<p class="pd-empty">当前范围内没有符合门槛的空空导弹发射。</p>';
  // One shared axis per table, wide enough for every row that counts (thin rows may be clipped at the edge).
  const edge = Math.max(0.3, ...rows.filter(x => shots(x) >= MIN_N).map(x => ui.wilson(x.v[11], x.v[10])?.hi || 0));
  const max = Math.min(1, Math.ceil(edge * 10) / 10);
  const rate = (item, k) => {
    // v[10] / v[11] keep the fractional weights of estimated launches; the 30-launch rule counts whole ones.
    const got = item.v[k === 'kill' ? 2 : 11], n = item.v[10], enough = shots(item) >= MIN_N;
    const b = kind !== 'carrier' && site?.by.get(item.mid);
    const at = k === 'kill' ? 2 : 1;
    const diff = b && enough ? ui.rateDiff(got, n, b[at], b[0]) : null;
    const tone = !enough ? 'thin' : diff?.significant && b[0] >= MIN_N ? (diff.d > 0 ? 'pos' : 'neg') : '';
    return rateCell(got, n, { base: b ? b[at] / b[0] : null, max, tone, label: missileFields[k].label });
  };
  const show = (item, k) => {
    if (k === 'kill' || k === 'hit') return rate(item, k);
    const x = value(item, k);
    return x == null ? '—' : k.endsWith('Km') ? x.toFixed(2) : num(x);
  };
  const body = withDivider(rows, id, shots, columns, '发射数', item => {
    const label = kind === 'carrier' ? craft(item.cid) : weapon(item.mid);
    const cells = `<td class="pd-weapon"><span class="pd-thing">${kind === 'carrier' ? unitArt(item.cid) : art('weapon', item.mid)}<span>${kind === 'carrier' ? aircraft(item.cid) : esc(label)}${hidden.has('guide') ? '' : '<small>' + esc(guidance[item.cls] || '其他') + '</small>'}</span></span></td>
        ${Object.keys(fields).map(k => `<td data-col="${k}" class="${sorts[id][0] === k ? 'pd-active' : ''}">${show(item, k)}</td>`).join('')}`;
    const thin = shots(item) < MIN_N ? ' is-thin' : '';
    return main
      ? `<tr data-mid="${esc(item.mid)}" class="${thin}"><td class="pd-col-expand"><button type="button" class="pd-expand-btn" data-ammo="${esc(item.mid)}" aria-expanded="false" aria-label="展开 ${esc(label)} 载机与最远击杀"></button></td>${cells}</tr>
        <tr class="pd-ammo-row" hidden><td colspan="${columns}"><div class="pd-ammo-detail"></div></td></tr>`
      : `<tr class="${thin}">${cells}</tr>`;
  });
  return `<table class="pd-ammo pd-sortable"><thead><tr>${main ? '<th class="pd-col-expand" scope="col"><span class="pd-sr">展开</span></th>' : ''}<th scope="col">${kind === 'carrier' ? '发射载机' : '导弹型号'}</th>${headings(id, fields)}</tr></thead>
    <tbody>${body}</tbody></table>${main ? `<p class="pd-note pd-ammo-note">${ammoNote(max)}</p>` : ''}`;
}

const ammoNote = max => `<span>横条是 95% 区间，横轴 0–${(100 * max).toFixed(0)}%。${site
  ? `细竖线是${everyone(' ')}同型平均${state.era === -1 ? '（2.63）' : ''}；绿色明显高于它，红色明显低于它，蓝色差异不显著。`
  : ''}发射不到 ${MIN_N} 发的变淡。只统计本人发射，部分历史发射的型号按载机挂载估算。</span>`;

function openAmmoRow(tr, open) {
  const detail = tr?.nextElementSibling;
  if (!detail?.classList.contains('pd-ammo-row')) return;
  detail.hidden = !open;
  tr.querySelector('.pd-expand-btn')?.setAttribute('aria-expanded', String(open));
  if (!open) return;
  const slot = detail.querySelector('.pd-ammo-detail');
  const item = cube.items.get(tr.dataset.mid);
  const victims = (item?.best || []).filter(Boolean).map(r => r.victim);
  if (!dir.need || dir.need.known(victims)) {
    slot.innerHTML = breakdown(item);
    return;
  }
  slot.innerHTML = ui.skeletonHtml(2, { height: 96, label: '正在载入最远击杀' });
  dir.need.names(victims).then(() => { if (slot.isConnected) slot.innerHTML = breakdown(item); },
    err => { if (slot.isConnected) slot.innerHTML = `<p class="pd-empty" role="alert">${esc(err?.message || String(err))}</p>`; });
}
const openMissiles = () => [...document.querySelectorAll('#missile-table [data-ammo][aria-expanded="true"]')].map(b => b.dataset.ammo);

function ammoSection() {
  const entries = visibleMetricEntries();
  const lastOnlyKey = entries.length === 1 ? entries[0][0] : null;
  return `<div class="pd-section"><h2>导弹战绩 <small>本人发射</small></h2>
    <div class="pd-picker">
      <select id="robust" aria-label="排序方式">${choices([[1, '按区间下限排序'], [0, '按实测值排序']], +state.robust)}</select>
      <select id="minimum" aria-label="最低发射数门槛">${choices([[1, '不限发射数'], ['auto', '自动门槛'], ...[5, 10, 50, 100].map(x => [x, '≥' + x + ' 发'])], state.minimum)}</select>
      <label>BR <select id="lo" aria-label="最低 BR">${choices(ranges, state.lo)}</select> 至 <select id="hi" aria-label="最高 BR">${choices(ranges, state.hi)}</select></label>
      <details class="pd-fields"><summary>选择列</summary><div>
        <div class="pd-fields__head"><span>显示的列</span><button type="button" data-reset-cols>恢复默认</button></div>
        ${Object.entries({ guide: { full: '制导类型' }, ...missileFields }).map(([k, f]) => {
          const isChecked = !hidden.has(k);
          const isDisabled = k === lastOnlyKey;
          return `<label><input type="checkbox" data-hide="${k}" ${isChecked ? 'checked' : ''} ${isDisabled ? 'disabled title="至少保留 1 项指标列"' : ''}> ${(f.full || f.label).split('：')[0]}</label>`;
        }).join('')}
      </div></details>
    </div></div>
    <div class="pd-scroll" id="missile-table" tabindex="0" role="region" aria-label="导弹战绩表">${ammoTable([...cube.items.values()])}</div>`;
}

function breakdown(item) {
  if (!item) return '';
  const [n, hits, kills, exact] = item.v;
  const sure = exact === n ? '型号都由录像直接写明。' : `录像直接写明型号的占 ${pct(exact / n)}，其余 ${pct(1 - exact / n)} 按飞机能挂什么推算。`;
  return `<div class="pd-ammo-top"><p>发射 <b>${num(n)}</b> 发 · 打中 <b>${num(hits)}</b> 发 · 打下 <b>${num(kills)}</b> 架<small>${sure}</small></p><button type="button" class="pd-share-btn" data-share="missile" data-share-id="${esc(item.mid)}" aria-label="导出 ${esc(weapon(item.mid))} 的图片">导出图片</button></div>
    <h3 class="pd-weapon-head">${art('weapon', item.mid, 'art-lead')}${esc(weapon(item.mid))} 个人最远击杀</h3><div class="pd-pair">${item.best.map((r, i) => {
      const label = i ? '飞行路程最远' : '发射距离最远';
      if (!r) return `<article><small>${label}</small><p>暂无已校验的击杀轨迹</p></article>`;
      const g = db.games[r.game];
      return `<article><small>${label}</small><strong>${((i ? r.travel : r.launch) / 1000).toFixed(2)} km</strong>
        <p>${unitArt(r.cid)}${aircraft(r.cid)} (${br(r.rank)}) 击落 ${pilot(r.victim)} · ${unitArt(r.vcid)}${aircraft(r.vcid)} (${br(r.vrank)})</p>
        <small>发射 ${(r.launch / 1000).toFixed(2)} km · 路程 ${(r.travel / 1000).toFixed(2)} km · ${(r.flight / 1000).toFixed(2)} 秒</small>
        <p>${esc(mapParts(g.map).name)} · ${dateSpan(g.ts, true)} <button type="button" data-show="${r.game}">当局战绩</button></p>${actions(g)}</article>`;
    }).join('')}</div><h3>主要发射载机</h3>
    <div class="pd-breakdown" data-source="${esc(item.mid)}">${ammoTable([...item.parts.values()], 'carrier')}</div>`;
}

function airFilterPillHtml() {
  if (state.air === '' || !db?.crafts?.[+state.air]) return '';
  return `<button type="button" class="pd-filter-pill" data-clear-air title="点击清除机型筛选" aria-label="清除机型筛选：${esc(craft(+state.air))}">筛选机型：${esc(craft(+state.air))}</button>`;
}

function replayFilters() {
  const aircraftPool = [...new Set((active.length ? active : h.history).map(r => r.cid))];
  if (state.air !== '' && !aircraftPool.includes(+state.air) && db.crafts[+state.air]) {
    aircraftPool.push(+state.air);
  }
  const aircraftIds = aircraftPool.sort((a, b) => craft(a).localeCompare(craft(b)));
  const eras = [[-1, '全部版本'], [263, '2.63'], [261, '2.61'], ...(hasTss(h) ? [[0, 'TSS']] : [])];
  return `<div class="pd-section"><h2>对局 <small id="shown" role="status"></small></h2><span class="pd-log-pills"><span id="multi-pill">${multiPillHtml()}</span><span id="air-pill">${airFilterPillHtml()}</span></span></div>
    <div class="pd-picker pd-log-filters" role="group" aria-label="筛选对局">
      <select data-replay="era" aria-label="录像版本">${choices(eras, state.era)}</select>
      <select data-replay="air" aria-label="录像飞机">${choices([['', '全部飞机'], ...aircraftIds.map(i => [i, craft(i)])], state.air)}</select>
      <select data-replay="result" aria-label="录像胜负">${choices([['', '全部胜负'], [2, '胜利'], [0, '失败'], [1, '平局']], state.result)}</select>
      <select data-replay="highlight" aria-label="录像高光">${choices([['', '全部高光'], [3, '≥3 杀'], [MULTI_KILL, `多杀（≥${MULTI_KILL} 杀）`], [0, '零死']], state.highlight)}</select>
      <input id="map" type="search" placeholder="搜索地图" aria-label="搜索地图" value="${esc(state.map)}">
    </div>
    <div class="pd-match-head-row" aria-hidden="true"><span>结果</span><span>地图</span><span>机型</span><span>击杀</span><span>死亡</span><span>发射</span><span>规避</span><span>得分</span></div>
    <div id="replays"></div>`;
}

// Five or more human kills in one match: marked in the list, counted in its heading, one click to filter.
const MULTI_KILL = 5;
function multiPillHtml() {
  const n = active.reduce((sum, r) => sum + (r.k >= MULTI_KILL), 0);
  if (!n) return '';
  const on = +state.highlight === MULTI_KILL && state.highlight !== '';
  return `<button type="button" class="pd-multi-pill" data-multi aria-pressed="${on}" title="单局真人击杀 ${MULTI_KILL} 架及以上">多杀 <b>${num(n)}</b> 局</button>`;
}

function matchRow(r) {
  const { mode, name: map } = mapParts(r.map);
  const n = (label, x, cls = '') => `<div class="pd-n ${cls}${x === 0 ? ' pd-zero' : ''}"><b>${num(x)}</b><small>${label}</small></div>`;
  const multi = r.k >= MULTI_KILL;
  return `<article class="pd-match${multi ? ' is-multi' : ''}" data-ts="${r.ts}" data-hall="${+!!r.hall}" data-sid="${r.sid}">
      <div class="pd-match-line">${result(r.outcome)}
        <div class="pd-m-map"><b title="${esc(r.map || '')}">${esc(map)}${multi ? '<em class="pd-multi">多杀</em>' : ''}</b><small>${dateSpan(r.ts, true)}${mode ? ' · ' + esc(mode) : ''} <span class="pd-era">${eraLabel(r.era)}</span></small></div>
        <div class="pd-m-craft">${unitArt(r.cid)}<span>${aircraft(r.cid)}</span><small>BR ${br(r.rank)} · 存活 ${clock(r.ms)}</small></div>
        <div class="pd-nums">${n('击杀', r.k, 'pd-kill')}${n('死亡', r.d)}${n('发射', r.f)}${n('规避', r.e)}${n('得分', r.score, 'pd-score')}</div>
        ${actions(r)}
        <button type="button" class="pd-expand-btn" data-board="${r.game}" aria-expanded="false" aria-label="当局战绩：${esc(map)}，${esc(shortDate(r.ts))}"></button></div>
      <div class="pd-detail" hidden><div class="pd-detail-top"><p class="pd-mine">本场另有：击毁 AI ${r.ai} · 对地 ${r.ground} · 对海 ${r.sea} · 房间 BR ${br(r.room)}</p><button type="button" class="pd-share-btn" data-share="match" data-share-id="${r.game}">导出本局</button>${ui.officialReplayHtml(r.sid)}</div><div class="pd-scores"></div></div></article>`;
}

function toggleBoard(btn, open) {
  const article = btn.closest('article');
  const detail = article?.querySelector('.pd-detail');
  if (!detail) return null;
  const gid = Number(btn.dataset.board);
  detail.hidden = !open;
  btn.setAttribute('aria-expanded', String(open));
  article.classList.toggle('is-open', open);
  if (open) openBoardSet.add(gid);
  else openBoardSet.delete(gid);
  const target = detail.querySelector('.pd-scores');
  if (open && !detail.querySelector('.pd-phase')) {
    target.insertAdjacentHTML('beforebegin', phaseHtml(db.games[gid]));
    reopenPhases(detail);
  }
  return open && !target.children.length ? scoreboard(db.games[gid], target) : null;
}

function renderReplays(openBoardIds = null) {
  const replaysEl = $('#replays');
  if (!replaysEl) return Promise.resolve();
  if (openBoardIds) {
    openBoardSet.clear();
    for (const gid of openBoardIds) openBoardSet.add(Number(gid));
  }
  const preservedBoards = openBoardSet;
  const pillSlot = $('#air-pill');
  if (pillSlot) pillSlot.innerHTML = airFilterPillHtml();
  const multiSlot = $('#multi-pill');
  if (multiSlot) multiSlot.innerHTML = multiPillHtml();

  const rows = active.filter(r =>
    (state.air === '' || +state.air === r.cid) &&
    (state.result === '' || +state.result === r.outcome) &&
    (state.highlight === '' || (+state.highlight === 0 ? !r.d : r.k >= +state.highlight)) &&
    (r.map || '').toLowerCase().includes(state.map.trim().toLowerCase())
  );
  const shownEl = $('#shown');
  if (shownEl) ui.swapText(shownEl, rows.length === active.length ? num(rows.length) + ' 局，最新在前' : `符合筛选 ${num(rows.length)} 局，共 ${num(active.length)} 局`);
  const pages = Math.max(1, Math.ceil(rows.length / 25));
  state.page = Math.max(0, Math.min(state.page, pages - 1));
  const pager = `<div class="pd-pager">
    <button type="button" data-page="0" ${state.page === 0 ? 'disabled' : ''}>首页</button>
    <button type="button" data-page="${state.page - 1}" ${state.page === 0 ? 'disabled' : ''}>上一页</button> ${state.page + 1} / ${pages}
    <button type="button" data-page="${state.page + 1}" ${state.page + 1 >= pages ? 'disabled' : ''}>下一页</button>
    <button type="button" data-page="${pages - 1}" ${state.page + 1 >= pages ? 'disabled' : ''}>末页</button>
  </div>`;

  if (!rows.length) {
    const hasFilter = state.era !== -1 || state.days !== 0 || state.air !== '' || state.result !== '' || state.highlight !== '' || state.map.trim() !== '';
    replaysEl.innerHTML = `<p class="pd-empty"><span>没有符合当前筛选条件的对局。</span>${hasFilter ? '<button type="button" class="pd-reset-btn" data-reset-replays>重置筛选</button>' : ''}</p>`;
    return Promise.resolve();
  }

  replaysEl.innerHTML = rows.slice(state.page * 25, state.page * 25 + 25).map(matchRow).join('') + (pages > 1 ? pager : '');

  const pendingBoards = [];
  if (preservedBoards.size > 0) {
    replaysEl.querySelectorAll('button[data-board]').forEach(btn => {
      if (preservedBoards.has(Number(btn.dataset.board))) pendingBoards.push(toggleBoard(btn, true));
    });
  }
  return Promise.all(pendingBoards);
}

function prepareScopeCubes() {
  const bandLimit = ({ 0: 3, 30: 2, 7: 1, 1: 0 })[state.days] ?? 3;
  const inScope = band => (state.era === -1 || [263, 261, 0][band >> 2] === state.era) && band % 4 <= bandLimit;
  planeCube = arsenal(h, db, band => inScope(band));
  cube = (state.lo === 0 && state.hi === 43)
    ? planeCube
    : arsenal(h, db, (band, rank) => inScope(band) && rank >= state.lo && rank <= state.hi);
}

function prepareArmsCubeOnly() {
  const bandLimit = ({ 0: 3, 30: 2, 7: 1, 1: 0 })[state.days] ?? 3;
  const inScope = band => (state.era === -1 || [263, 261, 0][band >> 2] === state.era) && band % 4 <= bandLimit;
  if (!planeCube) planeCube = arsenal(h, db, band => inScope(band));
  cube = (state.lo === 0 && state.hi === 43)
    ? planeCube
    : arsenal(h, db, (band, rank) => inScope(band) && rank >= state.lo && rank <= state.hi);
}

function renderInner(el) {
  if (!el) return;
  if (el.dataset.source) {
    const item = cube?.items.get(el.dataset.source);
    el.innerHTML = item ? ammoTable([...item.parts.values()], 'carrier') : '';
  } else if (el.dataset.carrier) {
    const srcCube = planeCube || cube;
    el.innerHTML = ammoTable([...(srcCube?.planes.get(+el.dataset.carrier)?.values() || [])], 'aircraft');
  }
}

// Non-destructive #missile-table update preserving <select> focus, open .pd-fields, and open missile rows (D3-13)
function refreshArmsTable(explicitOpenMids = null) {
  const container = $('#missile-table');
  if (!container || !cube) return;
  const openMids = explicitOpenMids || new Set(
    openMissiles()
  );
  container.innerHTML = ammoTable([...cube.items.values()]);
  syncColumnCheckboxes();
  if (openMids.size > 0) {
    container.querySelectorAll('tr[data-mid]').forEach(tr => {
      if (openMids.has(tr.dataset.mid) && cube.items.has(tr.dataset.mid)) openAmmoRow(tr, true);
    });
  }
}

function refreshPlanesTable(explicitOpenPlanes = null) {
  const section = $('#planes');
  if (!section) return;
  const openCids = explicitOpenPlanes || new Set(
    [...section.querySelectorAll('button[data-expand][aria-expanded="true"]')].map(b => Number(b.dataset.expand))
  );
  section.innerHTML = planes();
  if (openCids.size > 0) {
    section.querySelectorAll('button[data-expand]').forEach(btn => {
      const cid = Number(btn.dataset.expand);
      if (openCids.has(cid)) {
        const detailRow = btn.closest('tr')?.nextElementSibling;
        if (detailRow) {
          detailRow.hidden = false;
          btn.textContent = '';
          btn.setAttribute('aria-expanded', 'true');
          renderInner(detailRow.querySelector('.pd-breakdown'));
        }
      }
    });
  }
}

function syncPlaneRowSelection() {
  document.querySelectorAll('#planes tr[data-aircraft]').forEach(tr => {
    const isSel = state.air !== '' && Number(tr.dataset.aircraft) === Number(state.air);
    tr.classList.toggle('is-selected', isSel);
  });
  const airSelect = $('[data-replay="air"]');
  if (airSelect && airSelect.value !== String(state.air)) {
    airSelect.value = String(state.air);
  }
}

// ── Limited-time events (data/events/<id>/summary.json, shared loader in event.js) ──────────────
// summary.pilots only publishes the top pilots by score and has no player key, so a dossier is
// matched by its in-game nickname and a miss is reported as "outside the published list".
const eventsSection = () => '<section class="panel pd-events" id="events" hidden></section>';

function eventsHtml(nick, entries) {
  const E = window.KobeEvents;
  const rowHtml = ([id, s, r]) => {
    const href = './#combat?ev=' + encodeURIComponent(id) + (r ? '&q=' + encodeURIComponent(nick) : '');
    const title = `<td><a href="${href}">${esc(E.label(id))}</a></td>`;
    if (!r) {
      return `<tr class="pd-ev-miss">${title}<td colspan="8">未进入公开榜单：活动数据只公开总分前 ${num(s.pilots.length)} 名（共 ${num(s.pilot_count || 0)} 名飞行员参与）</td></tr>`;
    }
    const modes = [['RB', r.rb], ['SB', r.sb]].filter(([, n]) => n).map(([k, n]) => k + ' ' + num(n)).join(' · ') || '—';
    return `<tr>${title}<td>${modes}</td><td>${num(r.matches)}</td><td>${num(r.kills)}</td><td>${num(r.deaths)}</td><td>${r.kd.toFixed(2)}</td><td>${num(r.score)}</td><td>${num(Math.round(r.avg))}</td><td>第 ${num(r.rank)} / ${num(r.of)}</td></tr>`;
  };
  return `<div class="pd-section"><h2>活动战绩 <small>限时活动 · 整场累计</small></h2></div>
    <div class="pd-scroll"><table><thead><tr><th>活动</th><th>模式局数</th><th>局数</th><th>击落</th><th>阵亡</th><th>K/D</th><th>总分</th><th>每局分</th><th>总分排名</th></tr></thead>
    <tbody>${entries.map(rowHtml).join('')}</tbody></table></div>
    <p class="pd-note">按游戏昵称匹配。活动结算没有按飞行员记录用过的机型，这一项暂缺。</p>`;
}

async function fillEvents(pid) {
  const E = window.KobeEvents;
  if (!E || !document.getElementById('events')) return;
  const nick = name(pid);
  const loaded = await Promise.all(E.EVENTS.map(e => E.load(e.id).then(s => [e.id, s])));
  const el = document.getElementById('events');
  if (!el || selected !== pid || !nick) return;
  const entries = loaded.filter(([, s]) => s && E.count(s, 'all') > 0).map(([id, s]) => [id, s, E.pilotRecord(s, nick)]);
  if (!entries.length) return;
  el.innerHTML = eventsHtml(nick, entries);
  el.hidden = false;
}

function render(restored = null) {
  if (!hasTss(h) && state.era === 0) {
    state.era = -1;
  }
  const windowed = h.history.filter(r => !state.days || r.ts >= m.asof - state.days * 86400);
  active = windowed.filter(r => state.era === -1 || state.era === r.era);
  const a = aggregate(active);
  const c = m.cohorts[state.era + '/' + state.days];
  prepareScopeCubes();

  root.innerHTML = identity(a, c) + (h.history.length ? verdict() : '') + (h.history.length ? sectionBar() : '');
  keepStage();
  if (!h.history.length) {
    root.insertAdjacentHTML('beforeend', '<p class="panel pd-empty"><span>目前仅有名录或报名记录，尚无可验证的出击战绩。</span></p>' + eventsSection());
    keepCareer();
    fillEvents(selected);
    return Promise.resolve();
  }

  const emptyBanner = !active.length
    ? `<div class="panel pd-empty" role="status"><span>当前筛选范围（${esc(activeScopeLabel())}）内暂无出击记录。</span><button type="button" class="pd-reset-btn" data-reset-scope>重置筛选</button></div>`
    : '';

  root.insertAdjacentHTML(
    'beforeend',
    emptyBanner +
      `<section id="overview" class="pd-part" aria-label="概览">${kpis(a, windowed, c)}
         <div class="pd-analysis">${formStrip(active)}${radar(a, c)}${wingmen()}</div></section>
       <section class="panel pd-part" id="planes">${planes()}</section>
       <section class="panel pd-part" id="arms">${ammoSection()}</section>
       <section class="panel pd-part" id="log">${replayFilters()}</section>
       ${eventsSection()}`
  );
  keepCareer();

  if (restored?.openPlanes?.length) {
    refreshPlanesTable(new Set(restored.openPlanes.map(Number)));
  }
  if (restored?.openMissiles?.length) {
    refreshArmsTable(new Set(restored.openMissiles));
  }
  const boardSet = restored?.openBoards?.length ? new Set(restored.openBoards.map(Number)) : null;
  fillEvents(selected);
  const strip = $('.pd-plot__scroll');
  if (strip) strip.scrollLeft = strip.scrollWidth; // phones: newest matches first in view
  spySections();
  return renderReplays(boardSet);
}

// These sections outlive redraws: changing version or time window never asks again.
function keepCareer() {
  const end = $('#events'), first = onGround() && $('#overview') || end, say = $('#verdict');
  const land = onGround() ? [squad, events, ground] : [ground, squad, events]; // on 陆战 what has battles leads, the K/D note last
  for (const x of [low, ...(first === end ? land : []), career]) if (x) end.before(x.host);
  if (first !== end) for (const x of land) if (x) first.before(x.host);
  const rating = $('.pd-rating summary');
  if (rating) rating.textContent = onGround() ? '空战战力评分' : '综合战力评分'; // it is worked out from air battles
  if (say) (first === end ? $('.pd-bar') : first).before(say); // what the air battles say about this pilot stays with them
}
window.KobeSiteChrome.onSideChosen((next, show) => {
  show();
  history.replaceState(history.state, '', withSide(location.href));
  landingHead();
  ground?.refresh();
  if ($('.pd-landing')) landing('', !(dir && db));
  if (!$('#events')) return;
  // The tabs look where the sections are: before these start to travel, not on their way.
  ui.flip(() => $('#profile'), () => { keepCareer(); syncTabs(); }, { items: ':scope > *', key: el => el.id || el.className });
});

function clanView() {
  const members = crew.members.map(pid => {
    const [n, w, k, dp, cid, l] = dir.info.map(v => v[pid]);
    return { pid, name: name(pid), n, w, k, dp, cid, l, wr: ratio(w, w + l), pure: k / Math.max(1, dp), kr: ratio(k, n), craft: n ? craft(cid) : '—' };
  });
  const signature = m.squadrons[crew.tag.toLowerCase()];
  const [n, w, k, dp, l] = ['n', 'w', 'k', 'dp', 'l'].map(field => members.reduce((s, r) => s + r[field], 0));
  const wr = ratio(w, w + l);
  ui.remember('[' + crew.tag + '] 联队', clanLink(crew.tag), '联队');
  root.innerHTML = `${stageHead(`${badge(crew.tag)} ${num(members.length)} 名成员`, `<p class="ui-head__meta">按最近一次观测到的联队归属，合计成员在 2.63、2.61 和 TSS 的全部战绩。</p>
    <div class="pd-numbers">${[['胜率', pct(wr)], ['对位 K/D', kd(k, dp)], ['KR', ratio(k, n).toFixed(2)], ['主力机型', signature == null ? '—' : unitArt(signature) + aircraft(signature)]].map(([label, v]) => `<div><small>${label}</small><b>${v}</b></div>`).join('')}</div>`, 'pd-squad')}
    <section class="panel pd-roster"><div class="pd-section"><h2>联队成员</h2><small>胜率横条是 95% 区间，细竖线是联队总胜率；不到 ${MIN_N} 局的已变淡</small></div><div class="pd-scroll" tabindex="0" role="region" aria-label="联队成员表"><table class="pd-sortable"><thead><tr>${headings('clan', { name: '飞行员', n: '出击', wr: '胜率', pure: { label: '对位 K/D', full: '真人击杀 / 被真人击落' }, kr: { label: 'KR', full: '每局真人击杀' }, k: '真人击杀', craft: '主力机型' })}</tr></thead>
    <tbody>${withDivider(sorted(members, 'clan', (a, field) => a[field], a => a.n), 'clan', a => a.n, 7, '出击局数', a => `<tr data-pid="${a.pid}" class="${a.n < MIN_N ? 'is-thin' : ''}"><td>${pilot(a.pid)}</td><td>${num(a.n)}</td><td>${rateCell(a.w, a.w + a.l, { base: wr, label: a.name + ' 胜率' })}</td><td>${a.pure.toFixed(2)}</td><td>${a.kr.toFixed(2)}</td><td>${num(a.k)}</td><td>${a.n ? unitArt(a.cid) + aircraft(a.cid) : '—'}</td></tr>`)}</tbody></table></div></section>`;
  onStage({ label: '出击', text: num(n), note: '局', art: db.crafts[signature]?.[2] || '' });
}

// ── Search page ─────────────────────────────────────────────────────────────────────────────────
function editDistance(a, b) {
  let row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] !== b[j - 1]));
    row = next;
  }
  return row[b.length];
}

// Closest names for a query with no substring match: collect pilots sharing a short piece of it, rank by edit distance.
function nearPieces(raw) {
  const q = foldNorm(splitQueryClanAndNick(raw).nick);
  if (q.length < 3) return [];
  const size = Math.max(2, Math.min(4, Math.ceil(q.length / 2)));
  const step = Math.max(1, Math.floor((q.length - size) / 7));
  const pieces = [];
  for (let i = 0; i + size <= q.length; i += step) pieces.push(q.slice(i, i + size));
  return pieces;
}

function nearNames(raw) {
  const q = foldNorm(splitQueryClanAndNick(raw).nick);
  const seen = new Set(dir.need ? nearby : []);
  if (!dir.need) for (const piece of nearPieces(raw)) for (const pid of dir.search(piece, 200).pilots) seen.add(pid);
  return [...seen].map(pid => [pid, editDistance(q, foldNorm(name(pid)))])
    .filter(([, d]) => d <= Math.max(2, Math.floor(q.length / 2)))
    .sort((a, b) => a[1] - b[1] || dir.info[0][b[0]] - dir.info[0][a[0]])
    .slice(0, 8).map(([pid]) => pid);
}

function recentVisits() {
  try {
    return JSON.parse(localStorage.getItem('kobe.recent.v1') || '[]')
      .filter(r => typeof r?.label === 'string' && /^\.\/pilot\.html\?/.test(r.href || '')).slice(0, 6);
  } catch { return []; }
}

const progressHtml = () => '<div class="pd-progress"><div role="progressbar" aria-label="索引载入进度" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><i></i></div><span></span></div>';

function results(q) {
  const { pilots, squadrons } = dir.search(q);
  const found = pilots.length + squadrons.length;
  if (found) {
    return `<div class="pd-results">${stageHead(`「${esc(q)}」的搜索结果`, '<p class="ui-head__meta">有多个匹配，按出击局数排列，选一个打开。</p>')}<section class="panel"><div class="pilot-options">${suggestions(dir, q)}</div></section></div>`;
  }
  const near = nearNames(q);
  return `<div class="pd-results">${stageHead(`没有找到「${esc(q)}」`)}<section class="panel">
    ${near.length ? `<h2>拼写相近的飞行员</h2><ul class="pd-near">${near.map(pid => `<li><span>${pilot(pid)}</span><small>${num(dir.info[0][pid])} 局</small></li>`).join('')}</ul>` : ''}
    <h2>可以再试试</h2><ul class="pd-tips">
      <li>只输昵称中间的几个字，不用输全，也不分大小写。</li>
      <li>用联队标签查，例如 <a href="./pilot.html?q=%5BTHP%5D">[THP]</a>，再从成员表里找。</li>
      <li>改过名的话，用旧昵称也能查到。</li>
      <li>本站只收录 2.61、2.63 和 TSS 里已同步录像的对局，没同步到的飞行员查不到。</li>
    </ul><a class="pd-reset-btn" href="./pilot.html">返回飞行员查询</a></section></div>`;
}

// People of squadron battles and ground tournaments, also those without an air battle: the directory above has only these.
let groundLists = null;
const groundNames = () => (groundLists ||= (async () => {
  const chrome = window.KobeSiteChrome, [sqb, cups] = await Promise.all([chrome.hasSquadron?.(), chrome.hasGtss?.()]);
  const [D, G] = await Promise.all([import('./squadron-data.js?v=ia-7'), import('./ground-tss-data.js?v=ia-7')]);
  const read = async (what, page, data) => { await data.open(); return (await data.pilots()).map(p => ({ what, page, key: p.player_key, nick: p.nick || '', clan: p.clan || '', games: p.games })); };
  const jobs = [...(sqb === false ? [] : [read('联队战', './squadron.html?view=pilots', D.openData('clan'))]),
    ...(cups === false ? [] : Object.keys(G.KINDS).map(kind => read(G.KINDS[kind].name + '赛事', G.PAGE + '?kind=' + kind + '&view=pilots', G.openData(kind))))];
  return (await Promise.allSettled(jobs)).flatMap(x => x.value || []);
})().catch(() => { groundLists = null; return []; }));
async function groundPeople(q, host) {
  const want = q.trim().toLowerCase().replace(/@(psn|live|steam|epic)$/, '');
  if (!host || want.length < 2) return;
  const all = (await groundNames()).filter(p => p.nick.toLowerCase().includes(want)).sort((a, b) => (b.nick.toLowerCase() === want) - (a.nick.toLowerCase() === want) || b.games - a.games).slice(0, 12);
  if (!host.isConnected || !all.length) return;
  const none = host.querySelector('.pd-tips'), block = document.createElement('div');
  block.className = 'pd-ground';
  block.innerHTML = `<h2>陆战里的选手</h2><ul class="pd-near">${all.map(p => `<li><span><a class="pd-name" href="${esc(p.page + '&key=' + encodeURIComponent(p.key))}">${esc(p.nick)}</a>${p.clan ? ' <small>' + esc(p.clan) + '</small>' : ''}</span><small>${p.what} ${num(p.games)} 局</small></li>`).join('')}</ul>`;
  if (none) { // nobody in the air: what was found on the ground is the answer
    host.querySelector('h1').textContent = '空战里没有「' + q + '」，陆战里有';
    host.querySelector('.panel').prepend(block);
    onStage({ label: '陆战里找到', text: num(all.length), note: '名选手' });
  } else host.querySelector('.panel').append(block);
}

/** The head of the first screen; a pilot, a squadron and a match have their own. */
function landingHead() {
  const g = window.KobeSiteChrome.side() === 'ground';
  ui.pageHead($('#pilotHead'), { label: '飞行员', text: m ? num(m.players) : '—', note: m ? num(m.games) + ' 局空战' : '正在载入', art: g ? ui.tankAt() : ui.planeAt() });
}
function landing(q, loading = false) {
  if (q) {
    root.innerHTML = results(q);
    const { pilots, squadrons } = dir.search(q), found = pilots.length + squadrons.length;
    onStage({ label: '找到', text: num(found), note: found ? '个匹配' : '个名字' });
    groundPeople(q, $('.pd-results'));
    return;
  }
  const recent = recentVisits();
  const examples = [
    ['飞行员', '昵称的一部分就行，曾用名也能查', 'ShizuRin', './pilot.html?q=ShizuRin'],
    ['联队', '输入联队标签，看全部成员的战绩', '[THP]', './pilot.html?q=%5BTHP%5D'],
    ['一局比赛', '粘贴 16 位录像 ID 或官方录像链接', '0928cb880011c917', './pilot.html?q=0928cb880011c917'],
  ];
  let list = ui.skeletonHtml(10, { height: 52, label: '正在载入飞行员索引' });
  if (!loading) {
    const picks = dir.top ? [...dir.top] : [];
    for (let i = 0; !dir.top && i < m.players; i++) {
      if (dir.info[0][i] < 100 || (picks.length === 10 && dir.info[2][i] <= dir.info[2][picks[9]])) continue;
      picks.push(i);
      picks.sort((a, b) => dir.info[2][b] - dir.info[2][a]);
      picks.length = Math.min(10, picks.length);
    }
    list = `<ol>${picks.map((pid, i) => `<li><i>${i + 1}</i>${unitArt(dir.info[4][pid])}<div>${pilot(pid)}<small>${aircraft(dir.info[4][pid])}</small></div><span><b>${num(dir.info[2][pid])}</b><small>击杀</small></span><span><b>${num(dir.info[0][pid])}</b><small>局</small></span></li>`).join('')}</ol>`;
  }
  landingHead();
  root.innerHTML = `<div class="pd-landing">
    <section class="pd-ask">
      <ul class="pd-kinds">${examples.map(([kind, hint, sample, href]) => `<li><div><b>${kind}</b><small>${hint}</small></div><a href="${href}">${esc(sample)}</a></li>`).join('')}</ul>
      ${loading && packetSizes.size ? `<div class="pd-loading pd-loading--inline"><b>正在载入飞行员索引</b><span>可以先输入、先按回车，载完自动打开。</span>${progressHtml()}</div>` : ''}
      ${recent.length ? `<h2>最近查看</h2><ul class="pd-recent-list">${recent.map(r => `<li><a href="${esc(r.href)}">${esc(r.label)}</a><small>${esc(r.kind || '')}</small></li>`).join('')}</ul>` : ''}
    </section>
    ${onGround() ? '<section class="panel pd-examples" data-board="ground" hidden></section>'
      : `<section class="panel pd-examples"><div class="pd-section"><h2>真人击杀最多 <small>至少 100 局</small></h2><a href="./#combat?battle=air&amp;board=players">完整排行榜</a></div>${list}</section>`}</div>`;
  if (onGround()) squadBoard($('.pd-examples'));
}

// 陆战: the first screen lists squadron battle pilots, in the order of squadron.html. Without that data there is no block.
let squadTop = null;
const loadSquadTop = () => (squadTop ||= (async () => {
  if ((await window.KobeSiteChrome.hasSquadron?.()) === false) return null;
  const D = await import('./squadron-data.js?v=ia-7'), data = D.openData('clan'), set = await data.use();
  const rows = D.ordered(await data.pilots(), 'games').rows.slice(0, 10);
  return rows.length ? { rows, name: set.season ? D.seasonName(data.root, set.id) + D.bracketName(set.br) : '' } : null;
})().catch(() => { squadTop = null; return null; }));
async function squadBoard(host) {
  if (document.documentElement.classList.contains('has-sqb')) { // known to be there: keep its place while it loads
    host.innerHTML = ui.skeletonHtml(10, { height: 52, label: '正在载入联队战选手榜' });
    host.hidden = false;
  }
  const got = await loadSquadTop();
  if (!host.isConnected) return;
  host.hidden = !got;
  if (!got) return;
  host.innerHTML = `<div class="pd-section"><h2>联队战打得最多${got.name ? ` <small>${esc(got.name)}</small>` : ''}</h2><a href="./squadron.html?view=pilots">完整排行榜</a></div><ol>${got.rows.map((r, i) =>
    `<li><i>${i + 1}</i><div><a class="pd-name" href="./squadron.html?view=pilots&amp;key=${encodeURIComponent(r.player_key)}">${esc(r.nick || '没有昵称')}</a><small>${esc(r.clan || '')}</small></div><span><b>${r.wr == null ? '—' : Math.round(100 * r.wr) + '%'}</b><small>胜</small></span><span><b>${num(r.games)}</b><small>局</small></span></li>`).join('')}</ol>`;
}

// Index download progress. The manifest lists every packet's size, so the bar shows bytes of the whole index.
const packetSizes = new Map(), packetsDone = new Set();
let progressDue = 0;
function paintIndexProgress() {
  progressDue = 0;
  const bar = $('.pd-progress');
  if (!bar || !packetSizes.size) return;
  const total = [...packetSizes.values()].reduce((a, b) => a + b, 0);
  const got = Math.min(total, [...packetsDone].reduce((a, p) => a + packetSizes.get(p), 0) + (window.KobeSiteChrome.net.stats().received || 0));
  const pcent = Math.round(100 * got / total);
  bar.firstElementChild.setAttribute('aria-valuenow', pcent);
  bar.querySelector('i').style.width = pcent + '%';
  bar.querySelector('span').textContent = `${(got / 1048576).toFixed(1)} / ${(total / 1048576).toFixed(1)} MB`;
}
window.KobeSiteChrome.net.on((type, detail) => {
  if (dir && db) return;
  if (type === 'end') for (const path of packetSizes.keys()) if (detail?.url?.includes(path)) packetsDone.add(path);
  if (!progressDue) progressDue = setTimeout(paintIndexProgress, 150);
});

// --- SPA History State Machine & Sequential Direct Pilot Resolution (D3-01, D3-04, D3-11, D3-12, D3-22) ---

if ('scrollRestoration' in history) {
  history.scrollRestoration = 'manual';
}

function captureViewState() {
  return {
    state: { ...state },
    sorts: {
      plane: [...sorts.plane],
      clan: [...sorts.clan],
      arms: [...sorts.arms],
      detail: [...sorts.detail],
    },
    hidden: [...hidden],
    scrollY: Math.round(window.scrollY || 0),
    openBoards: [...openBoardSet],
    openMissiles: openMissiles(),
    openPlanes: [...document.querySelectorAll('#planes button[data-expand][aria-expanded="true"]')]
      .map(b => Number(b.dataset.expand)),
  };
}

function buildDossierUrl(pilotKey) {
  const p = new URLSearchParams();
  p.set('key', pilotKey);
  if (state.era !== -1) p.set('era', String(state.era));
  if (state.days !== 0) p.set('days', String(state.days));
  if (state.air !== '') p.set('air', String(state.air));
  if (state.page > 0) p.set('page', String(state.page));
  return './pilot.html?' + p.toString();
}

/** The address always says the side (kobeSide() in the page head reads it), so a copied link opens the same for everyone. */
function withSide(href) {
  const u = new URL(href, location.href);
  u.search = u.search.slice(1).split('&').filter(x => x && !x.startsWith('battle=')).concat('battle=' + window.KobeSiteChrome.side()).join('&');
  return u.pathname + u.search + u.hash;
}

function syncUrl(targetHref) {
  history.replaceState(captureViewState(), '', withSide(targetHref));
}

function syncDossierUrl() {
  if (selected >= 0 && key(selected)) {
    syncUrl(buildDossierUrl(key(selected)));
  }
}

function resetDossierStateFromParams(params, restoredState) {
  Object.assign(state, DEFAULT_STATE());
  Object.assign(sorts, DEFAULT_SORTS());
  hidden.clear();
  openBoardSet.clear();
  if (restoredState) {
    if (Array.isArray(restoredState.openBoards)) {
      restoredState.openBoards.forEach(gid => openBoardSet.add(Number(gid)));
    }
    if (restoredState.state) Object.assign(state, restoredState.state);
    if (restoredState.sorts) {
      for (const k of ['plane', 'clan', 'arms', 'detail']) {
        if (Array.isArray(restoredState.sorts[k])) sorts[k] = [...restoredState.sorts[k]];
      }
    }
    if (Array.isArray(restoredState.hidden)) {
      restoredState.hidden.forEach(col => hidden.add(col));
      visibleMetricEntries();
    }
    return;
  }
  // Apply bookmarkable URL filters when opening a dossier directly (ignoring dictionary shard era when slot is set)
  if (params.has('era') && !params.has('slot')) {
    const e = Number(params.get('era'));
    if ([-1, 263, 261, 0].includes(e)) state.era = e;
  }
  if (params.has('days')) {
    const d = Number(params.get('days'));
    if ([0, 30, 7, 1].includes(d)) state.days = d;
  }
  if (params.has('air') && /^\d+$/.test(params.get('air'))) {
    state.air = params.get('air');
  }
  if (params.has('page') && /^\d+$/.test(params.get('page'))) {
    state.page = Math.max(0, Number(params.get('page')));
  }
}

function splitQueryClanAndNick(raw) {
  const s = String(raw ?? '').trim().normalize('NFKC');
  const m1 = s.match(/^\[([^\]]+)\]\s*(.+)$/u);
  if (m1 && m1[2].trim()) return { clan: plainTag(m1[1]), nick: m1[2].trim() };
  const m2 = s.match(/^([^\p{L}\p{N}_\s]+\s*[\p{L}\p{N}_*]{1,10}\s*[^\p{L}\p{N}_\s]+)\s+(.+)$/u);
  if (m2 && m2[2].trim()) return { clan: plainTag(m2[1]), nick: m2[2].trim() };
  return { clan: '', nick: s };
}

function pilotFormerClans(pid) {
  const out = new Set();
  for (const a of dir.aliases[pid] || []) {
    const p = splitQueryClanAndNick(a);
    if (p.clan) out.add(foldNorm(p.clan));
  }
  return out;
}

function pilotMatchesQuery(pid, rawQ) {
  if (pid < 0 || !key(pid)) return false;
  const fq = foldNorm(rawQ);
  if (!fq) return true;
  const parsed = splitQueryClanAndNick(rawQ);
  const fqClan = foldNorm(parsed.clan);
  const fqNick = foldNorm(parsed.nick);
  const fqCanonical = fqClan && fqNick ? `[${fqClan}] ${fqNick}` : fq;

  const pName = foldNorm(name(pid));
  const pTag = foldNorm(dir.tags[pid]);
  if (pName === fq || (fqNick && pName === fqNick)) return true;
  if (pTag && `[${pTag}] ${pName}` === fqCanonical) return true;
  for (const alias of dir.aliases[pid] || []) {
    const fa = foldNorm(alias);
    if (fa === fq || fa === fqCanonical) return true;
    if (fqNick && foldNorm(splitQueryClanAndNick(alias).nick) === fqNick) return true;
  }
  return false;
}

function resolvePilotCandidatesFromQuery(rawQ, fromDirectLink = false) {
  const fq = foldNorm(rawQ);
  const parsed = splitQueryClanAndNick(rawQ);
  const fqClan = foldNorm(parsed.clan);
  const fqNick = foldNorm(parsed.nick);
  const fqCanonical = fqClan && fqNick ? `[${fqClan}] ${fqNick}` : fq;

  const seen = new Set();
  const cands = [];
  const collect = queryStr => {
    if (!queryStr) return;
    for (const pid of dir.search(queryStr, 25).pilots) {
      if (!seen.has(pid)) {
        seen.add(pid);
        cands.push(pid);
      }
    }
  };
  collect(rawQ);
  if (parsed.clan && parsed.nick) collect(parsed.nick);

  // Tier 1: Exact current [tag] name (or exact current name when query has no clan tag), or exact name + current/former clan
  const tier1Full = cands.filter(pid => {
    const pName = foldNorm(name(pid));
    const pTag = foldNorm(dir.tags[pid]);
    if (fqClan) {
      if (pName !== fqNick) return false;
      return pTag === fqClan || pilotFormerClans(pid).has(fqClan);
    }
    return pName === fq;
  });

  // Tier 2: Exact current nickname match (even if player joined/changed/left a clan)
  const tier2Nick = cands.filter(pid => {
    const pName = foldNorm(name(pid));
    return pName === fq || (fqNick && pName === fqNick);
  });

  // Tier 3: Exact alias match (first full [clan] nick, then stripped alias nick)
  const tier3FullAlias = cands.filter(pid =>
    (dir.aliases[pid] || []).some(a => {
      const fa = foldNorm(a);
      if (fa === fq || fa === fqCanonical) return true;
      if (fqClan && fqNick) {
        const pa = splitQueryClanAndNick(a);
        return foldNorm(pa.clan) === fqClan && foldNorm(pa.nick) === fqNick;
      }
      return false;
    })
  );
  const tier3NickAlias = cands.filter(pid =>
    (dir.aliases[pid] || []).some(a => {
      const fa = foldNorm(a);
      return fa === fq || (fqNick && foldNorm(splitQueryClanAndNick(a).nick) === fqNick);
    })
  );

  let picked = -1;
  if (tier1Full.length === 1) picked = tier1Full[0];
  else if (!fqClan && tier2Nick.length === 1) picked = tier2Nick[0];
  else if (tier2Nick.length === 1 && !tier3FullAlias.length) picked = tier2Nick[0];
  else if (tier3FullAlias.length === 1) picked = tier3FullAlias[0];
  else if (tier2Nick.length === 1) picked = tier2Nick[0];
  else if (tier3NickAlias.length === 1) picked = tier3NickAlias[0];
  else if (fromDirectLink) {
    // Came from a direct player link (sid/slot) — pick the highest-ranked exact-nick candidate!
    picked = tier1Full[0] ?? tier2Nick[0] ?? tier3FullAlias[0] ?? tier3NickAlias[0] ?? -1;
  }

  const allExact = [...new Set([...tier1Full, ...tier2Nick, ...tier3FullAlias, ...tier3NickAlias])];
  return { picked, exactPilots: allExact };
}

function renderLoadingSkeleton(label) {
  root.classList.remove('panel', 'pd-single');
  const now = !packetSizes.size || (dir && db), who = esc(label || '飞行员');
  root.innerHTML = `<div aria-busy="true">${stageHead(now ? `正在载入 ${who} 的档案` : `索引载入完后自动打开「${who}」`, now ? '' : '<p class="ui-head__meta">第一次打开要下载完整索引，之后会用本机缓存。</p>' + progressHtml())}</div>${ui.skeletonHtml(6, { height: 96, label: '正在载入档案' })}`;
  onStage({});
}

// The full index takes minutes on a slow line: say so, with progress, once it is known to be needed.
let waitingFor = null;
function showFullIndexWait() {
  if (waitingFor == null || (dir && db)) return;
  if (waitingFor) renderLoadingSkeleton(waitingFor);
  else landing('', true);
}

// Sticky section bar: mark the section under the bar.
let spyDue = 0;
function spySections() {
  spyDue = 0;
  const links = document.querySelectorAll('.pd-nav [data-jump]');
  if (!links.length) return;
  const edge = Math.max($('.pd-nav').getBoundingClientRect().bottom, 0) + 80;
  const atEnd = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4;
  const list = sections();
  let current = list[0][0];
  for (const [id] of list) {
    const el = document.getElementById(id);
    if (el && (el.getBoundingClientRect().top <= edge || (atEnd && el.getBoundingClientRect().top < window.innerHeight / 2))) current = id;
  }
  $('.pd-nav').style.setProperty('--at', list.findIndex(([id]) => id === current));
  links.forEach(a => {
    if (a.dataset.jump === current) a.setAttribute('aria-current', 'true');
    else a.removeAttribute('aria-current');
  });
}
window.addEventListener('scroll', () => { if (!spyDue) spyDue = requestAnimationFrame(spySections); }, { passive: true });

// ── Motion: rows travel to their new place, changed numbers swap, the first view settles in once ────
const ROWS = 'tr[data-aircraft], tr[data-mid], tr[data-pid], .pd-match';
const rowKey = el => el.dataset.sid || (el.dataset.mid && 'm' + el.dataset.mid) || (el.dataset.pid && 'p' + el.dataset.pid) || 'a' + el.dataset.aircraft;
const moveRows = change => ui.flip(() => root, change, { items: ROWS, key: rowKey });

// The stage keeps its element (and its one contour canvas) while the dossier is rebuilt around it.
let stage = null;
function moveLog() {
  let boards;
  moveRows(() => { boards = renderReplays(); });
  return boards;
}

function keepStage() {
  const pic = $('.pd-head .head-art'), fresh = $('.pd-head .ef-stage');
  if (pic) ui.headPicture(pic, 'unit', pic.dataset.main);
  if (!fresh) return;
  if (stage) fresh.replaceWith(stage);
  else {
    stage = fresh;
    stage.dataset.contour = 'light';
    ui.contourPlate(stage);
  }
}

const NUMBERS = '.pd-kpis article b, .pd-rating strong';
function firstView() {
  if (!$('#verdict')) {
    ui.enter(root.querySelectorAll('.pd-examples li, .pd-near li, .pilot-options a, .pd-verdict, .pd-match-tables, .pd-squad, .pd-roster, .pd-notice'));
    return;
  }
  ui.enter(root.querySelectorAll('.pd-identity, .pd-say, .pd-bar, #overview'));
  const tables = root.querySelectorAll('#planes tbody, #missile-table tbody');
  tables.forEach(t => t.classList.add('ui-grow'));
  setTimeout(() => tables.forEach(t => t.classList.remove('ui-grow')), 600);
}

function jumpTo(id) {
  const el = document.getElementById(id);
  if (!el) return;
  el.scrollIntoView({ block: 'start' });
  el.tabIndex = -1;
  el.focus({ preventScroll: true });
}

function applyScroll(opts) {
  if (opts?.restoredState && typeof opts.restoredState.scrollY === 'number') {
    const y = opts.restoredState.scrollY;
    window.scrollTo(0, y);
    requestAnimationFrame(() => window.scrollTo(0, y));
  } else if (opts?.isPush) {
    window.scrollTo(0, 0);
  }
  if (!opts?.restoredState) firstView();
}

const notice = (title, body, role = '', extra = '') => (queueMicrotask(() => onStage({})), `<section class="pd-notice"${role ? ` role="${role}"` : ''}>${stageHead(title, `<p>${body}</p><div class="pd-notice__do">${extra}<a class="pd-reset-btn" href="./pilot.html">返回飞行员查询</a></div>`)}</section>`);

const isSid = sid => /^[a-f0-9]{16}$/.test(sid);
const findGame = async sid => (dir.need ? (isSid(sid) ? await dir.need.sid(sid) : undefined) : db.games.find(g => g.sid === sid));

// A results page shows matches or, without any, the closest spellings.
let nearby = [];
async function prepareSearch(q) {
  nearby = [];
  if (!dir.need) return;
  await dir.need.query(q);
  const { pilots, squadrons } = dir.search(q);
  if (!pilots.length && !squadrons.length) nearby = await dir.need.near(foldNorm(splitQueryClanAndNick(q).nick), nearPieces(q), editDistance);
}

async function route(searchStr = location.search, opts = {}) {
  const seq = ++routeSeq;
  // The address says the side, also after a step back.
  window.KobeSiteChrome.readSide?.();
  history.replaceState(history.state, '', withSide(location.href));
  const params = new URLSearchParams(searchStr);
  const q = (params.get('q') || '').trim();
  const tag = (params.get('clan') || '').trim();
  const hasTarget = params.has('key') || params.has('slot') || params.has('sid') || Boolean(tag) || Boolean(q);
  $('#pilotHead').hidden = hasTarget;

  root.classList.remove('panel', 'pd-single');
  selected = -1;
  h = null;
  crew = null;
  matchView = null;
  career?.hide();
  ground?.hide();
  low?.hide();
  squad?.hide();
  events?.hide();

  // Never pre-fill #pilot-input above an unrendered dossier when opening direct links!
  if (input) input.value = opts.isPush && !(dir && db) ? q : '';
  window.KobeSiteChrome?.setActive?.('pilot');

  if (hasTarget) {
    let label = q || tag || '飞行员';
    if (!q && !tag && params.has('key') && dir) {
      const idx = dir.keys.indexOf(params.get('key'));
      if (idx >= 0) label = name(idx);
    }
    waitingFor = label;
    renderLoadingSkeleton(label);
  } else if (!(dir && db)) {
    waitingFor = '';
    landing('', true);
  }

  try {
    await ensureData();
    if (seq !== routeSeq) return;
    waitingFor = null;
    if (input && hasTarget) input.value = '';
    const need = dir.need;

    // 1. Squadron route (?clan=...)
    if (tag) {
      const cleanKey = plainTag(tag).normalize('NFKC').toLowerCase();
      if (need) {
        await need.clan(cleanKey) || await need.clan(tag);
        if (!dir.clans.has(cleanKey) && !dir.clans.has(foldNorm(tag))) await prepareSearch(tag);
        if (seq !== routeSeq) return;
      }
      crew = dir.clans.get(cleanKey) || dir.clans.get(tag.normalize('NFKC').toLowerCase());
      if (!crew) {
        if (input) input.value = tag;
        syncUrl('./pilot.html?q=' + encodeURIComponent(tag));
        document.title = '搜索结果 · ' + tag + ' · KOBE Air RB';
        landing(tag);
        applyScroll(opts);
        return;
      }
      if (opts.restoredState?.sorts?.clan) {
        sorts.clan = [...opts.restoredState.sorts.clan];
      } else {
        sorts.clan = DEFAULT_SORTS().clan;
      }
      syncUrl(clanLink(crew.tag));
      document.title = crew.tag + ' · 联队战绩与成员档案';
      clanView();
      applyScroll(opts);
      return;
    }

    // 2. Direct pilot key (?key=...)
    if (params.has('key')) {
      if (need) await need.pilot(params.get('key'));
      if (seq !== routeSeq) return;
      selected = dir.keys.indexOf(params.get('key'));
      if (selected < 0 && !q && !params.has('slot') && !params.has('sid')) {
        document.title = '未找到飞行员 · KOBE Air RB';
        root.innerHTML = notice('没有这个飞行员', '当前快照里没有这个链接指向的飞行员，可能是名录更新后合并了。用昵称再搜一次。', 'alert');
        applyScroll(opts);
        // Many squadron pilots never fly air battles: say that, and lead to what there is.
        const only = params.get('key'), found = await (await squadron)?.find(only);
        if (found && seq === routeSeq) root.innerHTML = notice(esc(found.nick), '没有空战记录，只打过联队战。', 'alert', `<a class="pd-reset-btn" href="./squadron.html?view=pilots&amp;key=${encodeURIComponent(only)}">看联队战战绩</a>`);
        const cup = !found && await (await gtss)?.find(only);
        if (cup && seq === routeSeq) root.innerHTML = notice(esc(cup.nick), '没有空战记录，打过陆战赛事。', 'alert', `<a class="pd-reset-btn" href="./ground-tss.html?view=pilots&amp;key=${encodeURIComponent(only)}">看赛事战绩</a>`);
        return;
      }
    }

    // 3. Leaderboard dictionary slot (?era=...&slot=...&q=...)
    if (selected < 0 && params.has('slot')) {
      if (need) await need.slot(params.get('era'), Number(params.get('slot')));
      if (seq !== routeSeq) return;
      const cand = db.ranks[params.get('era')]?.[Number(params.get('slot'))] ?? -1;
      if (cand >= 0 && key(cand) && (!q || pilotMatchesQuery(cand, q))) {
        selected = cand;
      }
    }

    // 4. Match scoreboard seat / craft (?sid=...&seat=...&craft=...&q=...)
    if (selected < 0 && params.has('sid')) {
      const targetSid = extractSid(params.get('sid')) || String(params.get('sid') || '').trim().toLowerCase();
      const game = need ? await findGame(targetSid) : db.games.find(g => g.sid === targetSid);
      if (seq !== routeSeq) return;
      if (game) {
        try {
          const rows = await loadBoard(game);
          if (seq !== routeSeq) return;
          const craftParam = params.get('craft');
          let row = null;
          if (params.has('seat')) {
            const seatRow = rows[Number(params.get('seat'))];
            if (seatRow && key(seatRow[0]) && (!q || pilotMatchesQuery(seatRow[0], q))) {
              row = seatRow;
            }
          }
          if (!row) {
            const pool = craftParam ? rows.filter(p => db.crafts[p[1]]?.[2] === craftParam) : rows;
            if (q) {
              row = pool.find(p => pilotMatchesQuery(p[0], q)) || rows.find(p => pilotMatchesQuery(p[0], q)) || null;
            }
            if (!row && craftParam && pool.length === 1) {
              row = pool[0];
            }
          }
          if (row && row[0] >= 0 && key(row[0])) selected = row[0];
        } catch {
          // Board shard mismatch or offline shard — fall through to Step 5 (q)!
        }
      }
    }

    // 5. Sequential fallback on q (NEVER else-if!)
    const fromDirectPlayerLink = params.has('sid') || params.has('slot');
    if (selected < 0 && q) {
      const sid = !fromDirectPlayerLink ? extractSid(q) : '';
      if (sid) {
        const g = await findGame(sid);
        if (seq !== routeSeq) return;
        syncUrl('./pilot.html?q=' + encodeURIComponent(sid));
        if (!g) {
          const missing = db.tss[sid];
          document.title = '录像查询 · ' + sid + ' · KOBE Air RB';
          root.innerHTML = missing
            ? notice(esc(missing[0]), '这场赛事对局还没有可验证的计分板，可以先看官方录像。', '', actions({ sid }, { page: false }))
            : notice('还没有收录这局', `录像 ID <code>${esc(sid)}</code> 不在当前快照里。刚打完的对局要等下一次同步；太早的或非空历对局不收录。`, '', actions({ sid }, { page: false }));
          applyScroll(opts);
          return;
        }
        document.title = (g.map || '对局') + ' · 录像战绩表 · ' + g.sid;
        root.classList.add('pd-single');
        matchView = g;
        await openGame(g, root);
        if (seq !== routeSeq) return;
        applyScroll(opts);
        return;
      }

      const bracketedClan = !fromDirectPlayerLink && isBracketedClanQuery(q);
      if (need) {
        await Promise.all([need.query(q, 25), need.query(splitQueryClanAndNick(q).nick, 25), !fromDirectPlayerLink && need.clan(plainTag(q))]);
        if (seq !== routeSeq) return;
      }
      const exactClan = !fromDirectPlayerLink
        ? dir.clans.get(plainTag(q).normalize('NFKC').toLowerCase())
        : null;

      let exactPilots = [];
      if (!bracketedClan) {
        const resolved = resolvePilotCandidatesFromQuery(q, fromDirectPlayerLink);
        selected = resolved.picked;
        exactPilots = resolved.exactPilots;
      }

      if (selected < 0 && exactClan && (bracketedClan || !exactPilots.length)) {
        crew = exactClan;
        sorts.clan = opts.restoredState?.sorts?.clan ? [...opts.restoredState.sorts.clan] : DEFAULT_SORTS().clan;
        syncUrl(clanLink(crew.tag));
        document.title = crew.tag + ' · 联队战绩与成员档案';
        clanView();
        applyScroll(opts);
        return;
      }
    }

    // 6. Multi-result search fallback or directory landing
    if (selected < 0 || !key(selected)) {
      if (q) {
        await prepareSearch(q);
        if (seq !== routeSeq) return;
        if (input) input.value = q;
        document.title = '搜索结果 · ' + q + ' · KOBE Air RB';
        landing(q);
      } else {
        document.title = '飞行员查询 · KOBE Air RB';
        landing('');
      }
      applyScroll(opts);
      return;
    }

    // 7. Resolved personal pilot dossier!
    resetDossierStateFromParams(params, opts.restoredState || null);
    if (!dir.history && !historyCache.has(selected)) {
      renderLoadingSkeleton(name(selected));
    }
    h = await loadHistory(selected);
    if (seq !== routeSeq) return;

    document.title = name(selected) + ' · 飞行员档案';
    try { sessionStorage.setItem(LAST_PILOT, key(selected)); } catch {}
    ui.remember((dir.tags[selected] ? '[' + dir.tags[selected] + '] ' : '') + name(selected), keyLink(key(selected)), '飞行员');
    // Opening a dossier: wait a moment for the averages, so the verdict does not change under the reader.
    await Promise.race([
      loadSiteMissiles(siteEra()).then(list => { if (list) siteReady.set(siteEra(), list); }),
      new Promise(done => setTimeout(done, 1500)),
    ]);
    if (seq !== routeSeq) return;
    useSiteMissiles();
    const drawn = render(opts.restoredState || null);
    // This site's own numbers are on the page; now the others may join them.
    loadGround().then(x => { if (!x || seq !== routeSeq || !$('#events')) return; keepCareer(); x.show(key(selected)); low.show(key(selected)); });
    squadron.then(x => { if (!x || seq !== routeSeq || !$('#events')) return; keepCareer(); x.show(key(selected)); });
    gtss.then(x => { if (!x || seq !== routeSeq || !$('#events')) return; keepCareer(); x.show(key(selected)); });
    if (career) career.show(key(selected));
    else if (official) official.then(x => {
      if (!x || seq !== routeSeq || !$('#events')) return;
      keepCareer();
      x.show(key(selected));
    });
    await drawn;
    if (seq !== routeSeq) return;

    syncDossierUrl();
    applyScroll(opts);
  } catch (err) {
    if (seq !== routeSeq) return;
    if (err?.split && (opts.renewed || 0) < 2) {
      // The site moved to a newer snapshot, or this browser cannot read ranges: start over once with what works.
      dropSplit(opts.renewed ? 'unsupported' : err.split);
      dir = m = db = portraits = undefined;
      dataPromise = null;
      siteMissiles.clear();
      siteTables.clear();
      siteReady.clear();
      return route(searchStr, { ...opts, renewed: (opts.renewed || 0) + 1 });
    }
    if (!m) {
      window.KobeSiteChrome?.setStatus({ state: 'offline', text: '索引载入异常', title: err?.message || String(err) });
    }
    root.classList.remove('panel', 'pd-single');
    root.innerHTML = notice('没能载入', esc(err?.message || String(err)), 'alert', '<button type="button" class="pd-reset-btn" data-reload>重试</button>');
  }
}

// ── Long image export ───────────────────────────────────────────────────────────────────────────
// share-card.js is loaded on first use. It draws from these functions, i.e. from the same numbers, sentences
// and thresholds as the page: inScope() points the page's own state at another version / time window, runs
// `read` and puts everything back before anything can be painted.
function inScope(era, days, read) {
  const keep = [state.era, state.days, active, planeCube, cube, site];
  try {
    state.era = era;
    state.days = days;
    active = h.history.filter(r => (!days || r.ts >= m.asof - days * 86400) && (era === -1 || r.era === era));
    prepareScopeCubes();
    site = siteReady.get(siteEra())?.[{ 1: 0, 7: 1, 30: 2, 0: 3 }[days]] ?? null;
    return read();
  } finally {
    [state.era, state.days, active, planeCube, cube, site] = keep;
  }
}

const planeInfo = cid => ({ cid, id: db.crafts[cid]?.[2] || '', name: craft(cid) });
const weaponInfo = mid => ({ mid, name: weapon(mid) });

const shareSource = () => {
  const pid = selected;
  return {
    MIN_N, MULTI_KILL, ui, br, clock, pct, num, date, shortDate, shortDay: ts => date(ts).slice(0, 10), mapParts, eraLabel, planeInfo, weaponInfo,
    aggregate, standing, history: h.history, asof: m.asof,
    scope: { era: state.era, days: state.days },
    eras: [[-1, '全版本'], [263, '2.63'], [261, '2.61'], ...(hasTss(h) ? [[0, 'TSS']] : [])],
    person: {
      name: name(pid), names: [name(pid), ...(dir.aliases[pid] || [])], tag: dir.tags[pid] || '', avatar: `./avatars/${portrait(pid)}.webp`,
      title: root.querySelector('.pd-equipped-title')?.textContent || '',
    },
    async dossier(era, days, cid = null) {
      const list = await loadSiteTables(era === -1 ? 263 : era);
      if (list) siteReady.set(era === -1 ? 263 : era, list);
      return inScope(era, days, () => {
        const c = m.cohorts[era + '/' + days];
        const a = aggregate(active);
        const score = rating(a, c);
        const said = document.createElement('template');
        said.innerHTML = verdict();
        const groups = new Map();
        for (const r of active) groups.set(r.cid, [...(groups.get(r.cid) || []), r]);
        const arms = item => ({ ...weaponInfo(item.mid), v: item.v, best: item.best, cls: item.cls });
        return {
          rows: active, a, c, site, label: activeScopeLabel(), siteLabel: everyoneSite(), who: everyone(),
          title: said.content.querySelector('.ui-insight__title')?.innerHTML || '',
          rating: c && a.n ? { score, grade: tier(score), top: 100 * c.bins[Math.round(score * 10)] / c.count, of: c.count } : null,
          planes: [...groups].map(([id, rows]) => ({ ...planeInfo(id), ...aggregate(rows), rows, ranks: [...new Set(rows.map(r => r.rank))].sort((x, y) => x - y) }))
            .sort((x, y) => y.n - x.n),
          arms: [...(cid == null ? planeCube.items : planeCube.planes.get(cid) || new Map()).values()].map(arms).sort((x, y) => y.v[0] - x.v[0]),
        };
      });
    },
    async match(gid) {
      const g = db.games[gid], row = h.history.find(r => r.game === gid);
      const people = (await loadBoard(g)).map(([id, cid, rank, side, k, ground, ai, sea, d, score, ms, f, e]) => (
        { me: id === pid, name: name(id), cid, id: db.crafts[cid]?.[2] || '', craftName: craft(cid), rank, side, k, ground, ai, sea, d, score, ms, f, e }));
      return { g, row, people, usual: usualKills(h.history, g), source: fireSource(g), totals: [1, 2].map(side => people.filter(p => p.side === side)
        .reduce((t, p) => ({ n: t.n + 1, k: t.k + p.k, d: t.d + p.d, f: t.f + p.f, score: t.score + p.score }), { n: 0, k: 0, d: 0, f: 0, score: 0 })) };
    },
  };
};

/** Players shot down per match in the pilot's other matches of that version: [matches, mean]. */
const usualKills = (history, g) => { const list = history.filter(r => r.era === g.era && r.sid !== g.sid); return [list.length, list.reduce((n, r) => n + r.k, 0) / (list.length || 1)]; };

// The same for a match opened on its own: any pilot of the scoreboard, the highlighted one or the best scorer first.
async function boardSource(g, book) {
  const rows = await loadBoard(g), me = focusPilot(), found = rows.findIndex(r => r[0] === me);
  return {
    book, seat: found >= 0 ? found : rows.reduce((best, r, i) => (r[9] > rows[best][9] ? i : best), 0),
    MULTI_KILL, br, clock, num, date, shortDate, mapParts, eraLabel, g, source: fireSource(g),
    people: rows.map(([id, cid, rank, side, k, ground, ai, sea, d, score, ms, f, e]) => ({ ...planeInfo(cid), name: name(id), craftName: craft(cid), rank, side, k, ground, ai, sea, d, score, ms, f, e })),
    async person(seat) {
      const pid = rows[seat][0];
      await dir.need?.pilot(key(pid)).catch(() => {}); // the portrait; without it the default one is drawn
      const usual = loadHistory(pid).then(past => usualKills(past.history, g)).catch(() => null); // not worth waiting for here
      return { usual, name: name(pid), names: [name(pid), ...(dir.aliases[pid] || [])], tag: dir.tags[pid] || '', avatar: `./avatars/${portrait(pid)}.webp`, title: '' };
    },
  };
}

// 导出图片 for one of this pilot's missiles: what its opened row shows, under the filters of the page (share-missile.js).
function missileSource(mid) {
  const item = cube.items.get(mid), all = site?.by.get(mid);
  const figs = x => ({ ...Object.fromEntries(['n', 'hits', 'kills'].map(k => [k, num(value(x, k))])), kill: pct(x.v[2] / x.v[10]), hit: pct(x.v[11] / x.v[10]),
    ...Object.fromEntries(['launchKm', 'hitKm', 'travelKm', 'maxLaunchKm', 'maxTravelKm'].map(k => { const v = value(x, k); return [k, v == null ? '—' : v.toFixed(2) + ' km']; })) });
  const side = (cid, rank, who) => ({ id: db.crafts[cid]?.[2] || '', name: craft(cid), br: br(rank), who }), range = state.lo === 0 && state.hi === 43 ? '全部权重' : '权重 ' + br(state.lo) + (state.hi === state.lo ? '' : '–' + br(state.hi));
  const flown = cid => { const all = active.filter(r => r.cid === cid && r.rank >= state.lo && r.rank <= state.hi).map(r => r.rank); return all.length ? [...new Set([Math.min(...all), Math.max(...all)])].map(br).join('–') : ''; };
  const era = siteEra(), pair = { 1: 0, 7: 1, 30: 2, 0: 3 }[state.days], kills = x => x.best.map(r => r && { km: r.launch / 1000, fly: r.travel / 1000, sec: r.flight / 1000, map: mapParts(db.games[r.game].map).name, when: shortDate(db.games[r.game].ts),
      by: side(r.cid, r.rank, name(selected)), to: side(r.vcid, r.vrank, name(r.victim)) });
  const told = async x => { const victims = x.best.filter(Boolean).map(r => r.victim); if (dir.need && !dir.need.known(victims)) await dir.need.names(victims); return kills(x); };
  const data = {
    id: mid, name: weapon(mid), cls: item.cls, v: item.v, sure: item.v[3] / item.v[0], figs: figs(item), scopeLabel: activeScopeLabel(), meta: activeScopeLabel().replace(' · ', '，').replace('永久', '全部时间') + '，' + range + '。',
    person: shareSource().person, base: all?.[0] ? all : null, baseLabel: everyoneSite().trim(),
    best: kills(item),
    baseOf: async c => { const b = (await loadSiteTables(era))?.[pair]?.pair.get(c.id + '|' + mid); return b?.[0] ? b : null; }, // everyone with the same aircraft and missile
    carriers: (key, direction) => sorted([...item.parts.values()].filter(x => x.v[0] >= 1), 'detail', value, x => x.v[0], [key, direction === 'asc' ? 1 : -1])
      .map(x => ({ key: String(x.cid), id: db.crafts[x.cid]?.[2] || '', name: craft(x.cid), br: flown(x.cid), v: x.v, far: value(x, 'maxLaunchKm'), best: () => told(x), size: value(x, key), figs: figs(x) })),
    source: '数据来自本站收录的公开回放。生成于 ' + date(Date.now() / 1000) + '。',
  };
  const keys = Object.keys(missileFields).filter(k => !hidden.has(k)), [by, d] = sorts.detail;
  return { missile: async () => data, num, pct, ui, THIN: MIN_N, columns: { keys: keys.includes(by) ? keys : [...keys, by], sort: by, direction: d === 1 ? 'asc' : 'desc' } };
}

let shareCard = null, missileCard = null;
async function openShare(from, kind, id) {
  if (!h && kind !== 'board') return;
  try {
    if (kind === 'missile') {
      missileCard ||= import('./share-missile.js?v=ia-10');
      const card = await missileCard.catch(err => { missileCard = null; throw err; });
      card.openMissile(missileSource(id), from);
      return;
    }
    shareCard ||= import('./share-card.js?v=ia-7');
    if (kind === 'board') {
      const card = await shareCard, src = await boardSource(db.games.find(g => g?.sid === id), card.boardBook);
      card.openShare(src, { kind: 'match', id: src.seat, from });
      return;
    }
    (await shareCard).openShare(shareSource(), { kind, id: id == null ? null : Number(id), from });
  } catch (err) {
    shareCard = null;
    throw Error('长图功能没能载入，请检查网络后再点一次');
  }
}

// Re-rendering replaces the control that was used: give the keyboard its place back.
function refocus(selector) {
  if (document.activeElement === document.body) $(selector)?.focus({ preventScroll: true });
}

function rescope() {
  useSiteMissiles();
  const old = [...root.querySelectorAll(NUMBERS)].map(el => el.textContent);
  let log;
  // render() rebuilds everything at once; only the open scoreboards arrive later.
  moveRows(() => { log = render(); });
  root.querySelectorAll(NUMBERS).forEach((el, i) => {
    const next = el.textContent;
    if (old[i] == null || old[i] === next) return;
    el.textContent = old[i];
    ui.swapText(el, next);
  });
  return log;
}

function navigateTo(targetHref) {
  if (matchDialog?.open) matchDialog.close();
  const url = new URL(targetHref, location.href);
  history.replaceState(captureViewState(), '', location.href);
  const nextRel = withSide(url.href);
  const curRel = location.pathname + location.search + location.hash;
  if (nextRel !== curRel) {
    history.pushState(null, '', nextRel);
  }
  route(url.search, { isPush: true });
}

// Mount shared .wtcb toolbar, search combobox & global timezone sync
// The converter's download size comes with pages_meta.json; it can wait until the page shows its data.
window.KobeWtcbToolbar?.mount('#pilotWtcbBar', { probeMeta: false });

if (input?.form) {
  attachPilotSearch(input.form, {
    onNavigate(targetHref) {
      navigateTo(targetHref);
    },
  });
}

window.KobeSiteChrome?.onTzChange(() => {
  if (!m) return;
  updateSnapshotStatus();
  refreshVisibleTimestamps();
});

window.addEventListener('popstate', e => {
  if (matchDialog?.open) matchDialog.close();
  route(location.search, { restoredState: e.state || null });
});

// Close <dialog id="match"> on backdrop click (D3-15)
if (matchDialog) {
  matchDialog.addEventListener('click', e => {
    if (e.target === matchDialog) matchDialog.close();
  });
}

// Close open popovers (.pd-fields, .pd-rating details) on outside click or Escape (D3-08)
document.addEventListener('pointerdown', e => {
  document.querySelectorAll('.pd-fields[open], .pd-more[open], .pd-rating details[open]').forEach(d => {
    if (!d.contains(e.target)) d.open = false;
  });
});

document.addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    let closed = false;
    document.querySelectorAll('.pd-fields[open], .pd-more[open], .pd-rating details[open]').forEach(d => {
      const inside = d.contains(document.activeElement);
      d.open = false;
      if (inside) d.querySelector('summary')?.focus();
      closed = true;
    });
    if (closed) e.stopPropagation();
  }
});

// Clamp .pd-fields popover inside viewport (D3-20)
document.addEventListener('toggle', e => {
  const el = e.target;
  if (el.matches?.('details.pd-fields') && el.open) {
    const rect = el.getBoundingClientRect();
    // If right-aligned 222px menu would overflow past the left viewport edge, align left!
    el.classList.toggle('is-left', rect.right < 236);
  }
}, true);

document.addEventListener('click', async e => {
  // 1. Same-origin SPA link interception (D3-01, D3-11)
  const anchor = e.target.closest?.('a[href]');
  if (anchor?.dataset.jump) {
    e.preventDefault();
    jumpTo(anchor.dataset.jump);
    return;
  }
  if (anchor && !anchor.dataset.raw && !anchor.hasAttribute('download') && anchor.target !== '_blank') {
    if (!e.defaultPrevented && e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
      try {
        const url = new URL(anchor.getAttribute('href'), location.href);
        if (url.origin === location.origin && /\/pilot\.html$/i.test(url.pathname)) {
          e.preventDefault();
          navigateTo(url.pathname + url.search + url.hash);
          return;
        }
      } catch {}
    }
  }

  // Row clicks: a missile row opens its breakdown, a match row its scoreboard.
  if (!e.target.closest?.('a, button, input, select, summary, details') && !getSelection()?.toString()) {
    const missile = e.target.closest?.('tr[data-mid]');
    if (missile) {
      openAmmoRow(missile, missile.nextElementSibling.hidden);
      syncDossierUrl();
      return;
    }
    const line = e.target.closest?.('.pd-match-line');
    if (line) {
      line.querySelector('[data-board]').click();
      return;
    }
  }

  // 2. Prevent aircraft expand cell clicks from triggering aircraft row filter (D3-14)
  const expandBtn = e.target.closest?.('button[data-expand]');
  if (expandBtn) {
    e.stopPropagation();
    const tr = expandBtn.closest('tr')?.nextElementSibling;
    if (tr) {
      tr.hidden = !tr.hidden;
      expandBtn.setAttribute('aria-expanded', String(!tr.hidden));
      if (!tr.hidden) renderInner(tr.querySelector('.pd-breakdown'));
    }
    return;
  }
  if (e.target.closest?.('.pd-col-expand') && !e.target.closest('button')) {
    e.stopPropagation();
    return;
  }

  const el = e.target.closest?.('button, a[data-raw], tr[data-aircraft]');
  if (!el) return;
  const d = el.dataset;

  try {
    if (d.share) {
      await openShare(el, d.share, d.shareId);
      return;
    }
    if (d.tp === 'start') {
      (await phasePanel(el.closest('.pd-phase'))).start();
      return;
    }
    if (d.reload !== undefined) {
      route(location.search);
      return;
    }
    if (d.ammo) {
      openAmmoRow(el.closest('tr'), el.getAttribute('aria-expanded') !== 'true');
      syncDossierUrl();
      return;
    }
    if (d.ribbonWhy) {
      toast(d.ribbonWhy);
      return;
    }
    if (d.raw) {
      e.preventDefault();
      if (window.KobeWtcbToolbar?.downloadRawLink) {
        await window.KobeWtcbToolbar.downloadRawLink(el, el.href, d.raw);
      }
      return;
    }
    if (d.wtcbOnline) {
      if (window.KobeWtcbToolbar?.convertRemoteButton) {
        await window.KobeWtcbToolbar.convertRemoteButton(el, d.wtcbOnline, d.sid);
      }
      return;
    }
    if (d.copy) {
      await navigator.clipboard.writeText(d.copy);
      toast('录像 ID 已复制：' + d.copy);
      return;
    }
    if (d.retry) {
      const g = db.games.find(item => item.sid === d.retry);
      if (g) await scoreboard(g, el.parentElement);
      return;
    }
    if (d.show) {
      openMatchModal(db.games[d.show]);
      return;
    }
    if (d.board) {
      const loading = toggleBoard(el, el.getAttribute('aria-expanded') !== 'true');
      syncDossierUrl();
      await loading;
      return;
    }
    if (d.resetCols !== undefined) {
      hidden.clear();
      refreshArmsTable();
      document.querySelectorAll('.pd-breakdown').forEach(renderInner);
      syncDossierUrl();
      return;
    }
    if (d.resetScope !== undefined) {
      state.era = -1;
      state.days = 0;
      state.air = '';
      state.result = '';
      state.highlight = '';
      state.map = '';
      state.page = 0;
      await rescope();
      syncDossierUrl();
      return;
    }
    if (d.resetReplays !== undefined) {
      state.era = -1;
      state.days = 0;
      state.air = '';
      state.result = '';
      state.highlight = '';
      state.map = '';
      state.page = 0;
      await rescope();
      syncDossierUrl();
      $('#log')?.scrollIntoView({ block: 'start' });
      return;
    }
    if (d.multi !== undefined) {
      state.highlight = +state.highlight === MULTI_KILL ? '' : String(MULTI_KILL);
      state.page = 0;
      const select = $('[data-replay="highlight"]');
      if (select) select.value = state.highlight;
      await moveLog();
      syncDossierUrl();
      $('[data-multi]')?.focus({ preventScroll: true });
      return;
    }
    if (d.clearAir !== undefined) {
      state.air = '';
      state.page = 0;
      syncPlaneRowSelection();
      await moveLog();
      syncDossierUrl();
      return;
    }
    if (d.filter) {
      state[d.filter] = +d.val;
      state.air = '';
      state.page = 0;
      await rescope();
      refocus(`[data-filter="${d.filter}"][data-val="${d.val}"]`);
      syncDossierUrl();
      return;
    }
    if (d.sort) {
      const [curKey, curDir] = sorts[d.sort];
      sorts[d.sort] = [d.by, curKey === d.by ? -curDir : -1];
      if (d.sort === 'clan') {
        moveRows(clanView);
        refocus(`[data-sort="clan"][data-by="${d.by}"]`);
        syncUrl(location.href);
        return;
      }
      if (d.sort === 'plane') moveRows(() => refreshPlanesTable());
      if (d.sort === 'arms') moveRows(() => refreshArmsTable());
      if (d.sort === 'detail') document.querySelectorAll('.pd-breakdown').forEach(renderInner);
      refocus(`[data-sort="${d.sort}"][data-by="${d.by}"]`);
      syncDossierUrl();
      return;
    }
    if (d.page !== undefined) {
      state.page = +d.page;
      await renderReplays();
      syncDossierUrl();
      jumpTo('log');
      return;
    }
    if (d.aircraft !== undefined || d.plane !== undefined) {
      const nextAir = String(d.plane ?? d.aircraft);
      state.air = String(state.air) === nextAir ? '' : nextAir;
      state.page = 0;
      syncPlaneRowSelection();
      await renderReplays();
      syncDossierUrl();
      if (state.air !== '') $('#log')?.scrollIntoView({ block: 'start' });
    }
  } catch (error) {
    toast(error?.message || String(error));
  }
});

// Tabbing out of a 更多 menu closes it.
document.addEventListener('focusin', e => {
  document.querySelectorAll('.pd-more[open]').forEach(d => {
    if (!d.contains(e.target)) d.open = false;
  });
});

// Recent form: hovering or focusing a bar writes its match into the line above the chart.
for (const type of ['pointerover', 'focusin']) {
  document.addEventListener(type, e => {
    const bar = e.target.closest?.('.pd-strip button');
    const out = bar && $('#form-readout');
    if (out) out.innerHTML = `${dateSpan(bar.dataset.epoch, true)} <span>${esc(bar.dataset.tipRest)}</span>`;
  });
}

document.addEventListener('change', async e => {
  const el = e.target;
  if (!el || !el.dataset) return;
  const d = el.dataset;

  if (d.replay) {
    state.page = 0;
    if (d.replay === 'era') {
      state.era = +el.value;
      state.air = '';
      await rescope();
      syncDossierUrl();
      $('#log')?.scrollIntoView({ block: 'start' });
      return;
    }
    state[d.replay] = el.value;
    if (d.replay === 'air') syncPlaneRowSelection();
    await moveLog();
    syncDossierUrl();
    return;
  }

  if (d.hide) {
    const col = d.hide;
    if (!el.checked && METRIC_KEYS.includes(col)) {
      const remaining = METRIC_KEYS.filter(k => k !== col && !hidden.has(k));
      if (remaining.length === 0) {
        el.checked = true;
        toast('至少保留 1 项指标列');
        return;
      }
    }
    if (el.checked) hidden.delete(col);
    else hidden.add(col);
    refreshArmsTable();
    document.querySelectorAll('.pd-breakdown').forEach(renderInner);
    syncDossierUrl();
    return;
  }

  if (['robust', 'minimum', 'hi', 'lo'].includes(el.id)) {
    state[el.id] = el.id === 'robust' ? !!+el.value : el.id === 'minimum' ? el.value : +el.value;
    if (state.lo > state.hi) {
      const partnerId = el.id === 'lo' ? 'hi' : 'lo';
      state[partnerId] = state[el.id];
      const partnerEl = $('#' + partnerId);
      if (partnerEl) partnerEl.value = String(state[partnerId]);
    }
    prepareArmsCubeOnly();
    refreshArmsTable();
    syncDossierUrl();
  }
});

document.addEventListener('input', e => {
  if (e.target?.id === 'map') {
    state.map = e.target.value;
    state.page = 0;
    moveLog();
  }
});

route(location.search, { restoredState: history.state || null })
  .then(() => dir?.need?.search())
  .then(() => window.KobeSiteChrome.readPagesMeta())
  .then(({ meta }) => { if (meta?.wtcb_exe_bytes > 0) window.KobeWtcbToolbar?.setExeBytes?.(meta.wtcb_exe_bytes); })
  .catch(() => {});
