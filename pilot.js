import {
  directory,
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
} from './pilot_search.js';
import { arsenal } from './pilot_missiles.js';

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
const craft = i => db.crafts[i]?.[0] || '—';
const aircraft = i => (db.crafts[i] ? flag(db.crafts[i][1]) + ' ' + esc(craft(i)) : '—');
const result = x => `<b class="pd-outcome r${x}">${['失败', '平局', '胜利'][x]}</b>`;
const hasTss = hist => Boolean(hist && ((hist.honors & 1) || hist.history.some(r => r.era === 0)));

const ERA_NAMES = { '-1': '全版本合并', '263': '2.63 现役', '261': '2.61 历史封存', '0': 'TSS 赛事' };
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

function dateSpan(ts) {
  return `<span data-epoch="${Number(ts)}">${esc(date(ts))}</span>`;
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
    snap.textContent = `${num(m.players)} 名飞行员 · ${num(m.games)} 场 · ${date(m.asof)}`;
  }
  const wan = (m.players / 10000).toFixed(1);
  window.KobeSiteChrome?.setStatus({
    state: 'sync',
    text: `云端同步 · 全库 ${num(m.games)} 场 · ${wan} 万飞行员`,
    title: `2.63 + 2.61 + TSS 全库累计 ${num(m.games)} 场对局 · ${num(m.players)} 名飞行员 · ${num(m.sorties)} 架次`,
    footerEpoch: m.asof,
    footerPrefix: '档案快照 ',
  });
}

function refreshVisibleTimestamps() {
  if (!m) return;
  document.querySelectorAll('span[data-epoch]').forEach(el => {
    const ts = Number(el.dataset.epoch);
    if (Number.isFinite(ts) && ts > 0) el.textContent = date(ts);
  });
  document.querySelectorAll('button[data-epoch][data-tip-rest]').forEach(btn => {
    const ts = Number(btn.dataset.epoch);
    if (Number.isFinite(ts) && ts > 0) btn.title = `${date(ts)} · ${btn.dataset.tipRest}`;
  });
}

function readRows(data, at, n) {
  return Array.from({ length: n }, (_, i) => data.map(column => column[at + i]));
}

async function loadHistory(pid) {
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
  const { data, extra, n } = await packet(m, 'games', 0, 'WTPI');
  const catalog = JSON.parse(text(extra));
  const games = Array.from({ length: n }, (_, i) => {
    const [hi, lo, ts, duration, map, era, room, winner, tag, hall, other] = data.map(col => col[i]);
    const hex = x => x.toString(16).padStart(8, '0');
    return { sid: hex(hi) + hex(lo), ts, duration, map: catalog.maps[map], era, room, winner, tag, hall, other };
  });
  return { ...catalog, games };
}

async function loadBoard(g) {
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
      const raw = await verified(file, len, rawHash, [bytes, sha]);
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
      dir = await directory();
      m = dir.m;
      updateSnapshotStatus();
      const catalogReq = verified('avatars/manifest.json', ...m.assets['avatars/manifest.json']).then(r => JSON.parse(text(r)));
      [db, portraits] = await Promise.all([loadGames(), catalogReq]);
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

function actions(g) {
  const { url, legacy } = publicFiles(g);
  const direct = url
    ? `<button type="button" data-wtcb-online="${esc(url)}" data-sid="${g.sid}">⚡ 在线转 Tacview</button>
       <a href="${esc(url)}" data-raw="${g.sid}" data-wtcb-dl="${esc(url)}" data-sid="${g.sid}" download="${g.sid}.wtcb" rel="noopener noreferrer">↓ .wtcb</a>`
    : legacy
      ? `<a href="${esc(legacy)}" download rel="noopener noreferrer">↓ .zip.acmi</a>`
      : '';
  return `<div class="pd-actions">${direct}<a href="https://warthunder.com/en/tournament/replay/${g.sid}" target="_blank" rel="noopener noreferrer">官方录像</a>
    <button type="button" data-copy="${g.sid}" aria-label="复制录像 ID ${g.sid}"><code>${g.sid}</code> 复制</button></div>`;
}

async function scoreboard(g, target) {
  target.innerHTML = '<small>正在校验当局战绩…</small>';
  try {
    const people = await loadBoard(g);
    target.innerHTML = [1, 2].map(side => {
      const rows = people.filter(p => p[3] === side).sort((a, b) => b[9] - a[9]);
      return `<h3>队伍 ${side}　${result(!g.winner ? 1 : side === g.winner ? 2 : 0)}　<small>${rows.length} 人</small></h3>
        <div class="pd-scroll"><table class="pd-board"><thead><tr>${['玩家', '飞机', 'BR', '真人', '对地', 'AI', '对海', '死亡', '发射', '规避', '存活', '得分'].map(x => '<th>' + x + '</th>').join('')}</tr></thead>
        <tbody>${rows.map(([pid, cid, rank, , k, ground, ai, sea, d, score, ms, f, e]) =>
          `<tr class="${pid === selected ? 'pd-me' : ''}"><td>${pilot(pid)}</td><td>${aircraft(cid)}</td><td>${br(rank)}</td>${[k, ground, ai, sea, d, f, e, clock(ms), score].map(x => '<td>' + x + '</td>').join('')}</tr>`
        ).join('')}</tbody></table></div>`;
    }).join('');
  } catch (e) {
    target.innerHTML = `<p>${esc(e.message)} <button type="button" data-retry="${g.sid}">重试</button></p>`;
  }
}

function matchTitle(g) {
  const t = db.tss[g.sid];
  return `<div><b>${esc(g.map || '地图未记录')}</b> <span class="pd-era">${eraLabel(g.era)}</span>
    <small>${dateSpan(g.ts)} · 房间 ${br(g.room)} · ${clock(g.duration)}${t ? ' · ' + esc(t[0]) : ''}</small></div>`;
}

function openGame(g, element) {
  element.innerHTML = `<div class="pd-game-title">${matchTitle(g)}${actions(g)}</div><div class="pd-scores"></div>`;
  return scoreboard(g, element.querySelector('.pd-scores'));
}

function openMatchModal(g) {
  if (!g || !matchDialog) return;
  modalGame = g;
  const headEl = $('#match-head');
  const bodyEl = $('#match-body');
  if (headEl && bodyEl) {
    headEl.innerHTML = `<div class="pd-game-title">${matchTitle(g)}${actions(g)}</div>`;
    bodyEl.innerHTML = `<div class="pd-scores"></div>`;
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
  const axes = ['对位杀伤', '场均收割', '胜场统治', '战场生存', '超视距火力', '机动规避'];
  const [med, p90, scale] = c?.curves ?? Array.from({ length: 3 }, () => Array(6).fill(0));
  const values = [a.pure, a.kr, a.wr, a.survive, ratio(a.bvr, a.n), a.evade];
  const point = (i, r) => [190 + r * Math.sin(i * Math.PI / 3), 126 - r * Math.cos(i * Math.PI / 3)];
  const norm = (x, i) => Math.min(1, x / Math.max(scale[i], 0.01));
  const shape = (list, cls) => `<polygon class="${cls}" points="${list.map((x, i) => point(i, 90 * x).join(',')).join(' ')}"/>`;
  return `<article class="panel pd-radar"><h2>战术能力 <small>同版本与时段 · P99 为外沿</small></h2>
    <svg viewBox="0 0 380 252" role="img" aria-label="六轴战术能力图">${[0.25, 0.5, 0.75, 1].map(n => shape(axes.map(() => n), 'grid')).join('')}
      ${axes.map((label, i) => {
        const [x, y] = point(i, 90);
        const [tx, ty] = point(i, 113);
        return `<line x1="190" y1="126" x2="${x}" y2="${y}"/><text x="${tx}" y="${ty + 4}" text-anchor="${i === 0 || i === 3 ? 'middle' : i < 3 ? 'start' : 'end'}">${label}</text>`;
      }).join('')}
      ${shape(p90.map(norm), 'p90')}${shape(med.map(norm), 'median')}${shape(values.map(norm), 'self')}
      ${values.map((v, i) => {
        const [x, y] = point(i, 90 * norm(v, i));
        return `<circle cx="${x}" cy="${y}" r="3.2"><title>${axes[i]} ${v.toFixed(2)}</title></circle>`;
      }).join('')}</svg>
    <div class="pd-legend"><b>本人</b><span>中位数</span><em>P90</em><small title="录像中发射间距至少 20 km 的真人击毁次数 / 出击场次">超视距 ≥20 km</small></div></article>`;
}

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
  return `<article class="panel pd-recent"><h2>近期状态 <small>最近 ${s.n} 场 · 从左至右</small></h2>
    <div class="pd-numbers">${[['对位 K/D', s.pure.toFixed(2)], ['胜率', pct(s.wr)], ['最长连胜', longest], ['连续有击杀', run]].map(([label, n]) => `<div><small>${label}</small><b>${n}</b></div>`).join('')}</div>
    ${recent.length
      ? `<div class="pd-strip">${recent.map(r => {
          const rest = `${r.map || '地图未记录'} · ${r.k} 击杀`;
          return `<button type="button" data-show="${r.game}" data-epoch="${r.ts}" data-tip-rest="${esc(rest)}" class="r${r.outcome}" style="--h:${6 + 52 * r.k / Math.max(1, s.max)}px" title="${esc(date(r.ts) + ' · ' + rest)}">${r.k}</button>`;
        }).join('')}</div>`
      : '<p class="pd-empty">当前筛选下暂无近期出击。</p>'}
    <small>柱高代表真人击杀 · <span class="r2">胜</span> / <span class="r0">负</span> / 平　点击查看计分板</small></article>`;
}

const formula = '按同版本、同时间窗的全服样本均值补入 20 架次先验。评分 = 20×存活率 + 25×K/(K+对位死亡) + 25×K/(K+架次) + 20×胜率 + 10×min(1,4×导弹击毁/发射)。全服指本站已收录像样本，同分并列计算。';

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
  if (career.max >= 10) earn('marks_10_fighters', '单场至少 10 次真人击杀');
  if (career.max >= 8) earn('heroic_fighter', '单场至少 8 次真人击杀');
  if (h.history.some(r => !r.d && r.k >= 5)) earn('heroic_survivor', '单场至少 5 次真人击杀且零死');
  if (career.n >= 20 && career.pure >= 3) earn('title_flying_ace', '出击至少 20 次，对位 K/D ≥3');
  if (career.n >= 20 && career.survive >= 0.6 && career.wr >= 0.6) earn('title_wings_of_victory', '至少 20 架次，胜率和存活率均 ≥60%');
  if (career.max >= 5) earn('marks_5_fighters', '单场至少 5 次真人击杀');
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
    ? `<span class="pd-equipped-title" title="游戏内当前装备头衔">✦ ${esc(equippedText)}</span><small class="pd-main-craft">${mainCraftInner}</small>`
    : `<span class="pd-main-craft">${mainCraftInner}</span>`;

  const former = [...new Set((dir.aliases[i] || []).map(x => x.match(/^\[([^\]]+)\] /)?.[1]).filter(x => x && x !== dir.tags[i]))];
  const aliases = [...new Set((dir.aliases[i] || []).map(x => x.replace(/^\[[^\]]+\] /, '')).filter(x => x !== name(i)))];

  return `<section class="panel pd-head" data-tier="${hasCohort ? grade : 'C'}">
    <div class="pd-portrait">${avatarImgHtml(i, 110)}</div>
    <div class="pd-identity"><div class="pd-eyebrow">飞行员档案　/　PILOT RECORD ${hasTss(h) ? '<b>TSS 赛事</b>' : ''}</div>
      <h1>${badge(dir.tags[i])}${esc(name(i))}</h1>
      <div class="pd-title">${titleHtml}</div>
      ${former.length ? '<small class="pd-former">曾属　' + former.map(badge).join('') + '</small>' : ''}
      ${aliases.length ? `<details class="pd-alias"><summary>曾用名与录像昵称 · ${aliases.length} 个 ▾</summary><small>${aliases.map(esc).join(' / ')}</small></details>` : ''}
      ${honors.length ? `<div class="pd-ribbons" role="group" aria-label="本站录像实测勋表"><small class="pd-ribbons__tag">本站录像实测勋表</small>${honors.map(([hid, why], j) => {
        const label = catalog[hid][0];
        return `<button type="button" class="pd-ribbon" data-ribbon-why="${esc(label + '：' + why)}" title="${esc(why)}" style="--i:${j}">${esc(label)}</button>`;
      }).join('')}</div>` : ''}
    </div>
    <div class="pd-rating">
      <div class="pd-rating__top">
        <details><summary>综合战力评分 ⓘ</summary><p>${formula}</p></details>
        <span class="pd-scope-badge" title="当前评分与数据统计范围">${esc(activeScopeLabel())}</span>
      </div>
      <strong>${hasCohort ? score.toFixed(1) : '—'}</strong> ${hasCohort ? '<b>' + grade + '</b>' : ''}
      <small>${top === null ? '暂无可比样本' : '全服前 ' + (top < 0.01 ? '0.01' : top.toFixed(2)) + '% · ' + num(c.count) + ' 人'}</small>
    </div>
  </section>
  <div class="pd-note"><span>已同步档案展示游戏内当前装备头像与头衔（未装备头衔则不显示）；下方勋表按本站已收录录像实测战绩评定，点击或悬停勋表可查看依据。</span></div>`;
}

function controls() {
  const group = (field, options) => `<div class="pd-switch">${options
    .map(([k, v]) => `<button type="button" data-filter="${field}" data-val="${k}" aria-pressed="${state[field] === k}">${v}</button>`)
    .join('')}</div>`;
  const eras = [[-1, '全版本合并'], [263, '2.63 现役'], [261, '2.61 历史封存'], ...(hasTss(h) ? [[0, 'TSS 赛事']] : [])];
  return `<div class="pd-controls">${group('era', eras)}
    ${group('days', [[0, '永久'], [30, '近30天'], [7, '近7天'], [1, '近24小时']])}</div>`;
}

function kpis(a, rows) {
  const showCrossEra = state.era === -1;
  const left = showCrossEra ? aggregate(rows.filter(r => r.era === 263)) : null;
  const right = showCrossEra ? aggregate(rows.filter(r => r.era === 261)) : null;

  function card(label, val, sub, field, percentage = false) {
    let compare = '';
    if (showCrossEra && left.n && right.n) {
      const rawDelta = (left[field] - right[field]) * (percentage ? 100 : 1);
      const decimals = field === 'n' || field === 'avg' ? 0 : 2;
      const rounded = Number(rawDelta.toFixed(decimals));
      const cls = Math.abs(rounded) < 1e-9 ? 'r1' : rounded > 0 ? 'r2' : 'r0';
      const sign = rounded > 0 ? '+' : '';
      compare = `<span title="同一时间窗，2.63 对比 2.61" class="${cls}">${sign}${rawDelta.toFixed(decimals)}${percentage ? ' pp' : ''}</span>`;
    }
    return `<article class="panel"><small>${label}</small><div><b>${val}</b>${compare}</div><small>${sub}</small></article>`;
  }

  return `<div class="pd-kpis">
    ${card('出击场次', num(a.n), a.w + ' 胜 / ' + a.l + ' 负 / ' + (a.n - a.w - a.l) + ' 平', 'n')}
    ${card('胜率', pct(a.wr), '胜场 / 有胜负对局', 'wr', true)}
    ${card('纯对位 PvP K/D', a.pure.toFixed(2), a.k + ' 击杀 / ' + a.dp + ' 对位死亡', 'pure')}
    ${card('总 K/D', a.kd.toFixed(2), a.k + ' 击杀 / ' + a.d + ' 总死亡', 'kd')}
    ${card('场均真人击杀 KR', a.kr.toFixed(2), '单场最高 ' + a.max + ' 杀', 'kr')}
    ${card('战场存活率', pct(a.survive), '平均存活 ' + clock(a.time), 'survive', true)}
    ${card('场均导弹发射', a.fire.toFixed(2), '场均规避 ' + a.evade.toFixed(2) + ' 发', 'fire')}
    ${card('场均得分', num(Math.round(a.avg)), '累计 ' + num(a.score) + ' 分', 'avg')}
  </div>`;
}

function sorted(rows, id, score) {
  const [field, direction] = sorts[id];
  return [...rows].sort((a, b) => {
    const x = score(a, field);
    const y = score(b, field);
    if (x == null || y == null) return +(x == null) - +(y == null);
    return direction * (typeof x === 'string' ? x.localeCompare(y, 'zh-CN', { numeric: true }) : x - y);
  });
}

function headings(id, fields, mode = 'th') {
  const [by, d] = sorts[id];
  return Object.entries(fields)
    .map(([k, label]) => `<${mode}><button type="button" data-sort="${id}" data-by="${k}" aria-pressed="${by === k}">${label}${by === k ? (d === 1 ? ' ↑' : ' ↓') : ''}</button></${mode}>`)
    .join('');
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
    rank: '实际 BR',
    n: '出击',
    wr: '胜率',
    pure: '对位 K/D',
    kd: '总 K/D',
    kr: 'KR',
    fire: '发射 / 场',
    evade: '规避 / 场',
    time: '平均存活',
    avg: '场均得分',
  };
  const headHtml = `<div class="pd-section"><h2>全部出战机型明细 <small>${rows.length} 种</small></h2><small>点击机型筛选下方对局录像 · 点击左侧 ▸ 展开主力导弹构成</small></div>`;
  if (!rows.length) {
    return headHtml + `<p class="pd-empty"><span>当前筛选范围内暂无出战机型记录。</span><button type="button" class="pd-reset-btn" data-reset-scope>重置筛选</button></p>`;
  }
  return headHtml + `<div class="pd-scroll"><table><thead><tr><th class="pd-col-expand" aria-label="展开"></th>${headings('plane', fields)}</tr></thead><tbody>${sorted(rows, 'plane', (a, k) => (k === 'rank' ? a.ranks.at(-1) : a[k])).map(a => {
    const isSel = state.air !== '' && Number(state.air) === a.cid;
    return `<tr data-aircraft="${a.cid}" class="${isSel ? 'is-selected' : ''}">
      <td class="pd-col-expand"><button type="button" class="pd-expand-btn" data-expand="${a.cid}" aria-label="展开 ${esc(a.name)} 主力导弹构成" aria-expanded="false">▸</button></td>
      <td><button type="button" class="pd-plane-btn" data-plane="${a.cid}">${aircraft(a.cid)}</button></td>
      <td>${a.ranks.map(br).join(' / ')}${a.ranks.length > 1 ? ' 多档' : ''}</td>
      <td>${a.n}</td><td>${pct(a.wr)}</td>${['pure', 'kd', 'kr', 'fire', 'evade'].map(k => '<td>' + a[k].toFixed(2) + '</td>').join('')}
      <td>${clock(a.time)}</td><td>${Math.round(a.avg)}</td></tr>
      <tr hidden><td colspan="12"><h3>主力导弹构成 <small>${esc(activeScopeLabel())} · 全权重</small></h3><div class="pd-breakdown" data-carrier="${a.cid}"></div></td></tr>`;
  }).join('')}</tbody></table></div>`;
}

function wingmen() {
  const isFiltered = state.era !== -1 || state.days !== 0;
  return `<article class="panel pd-wing"><h2>常见同队战友 <small>生涯最近 20 场 · 固定范围</small></h2>
    ${h.wings.map(([id, n, w]) => `<div><span>${pilot(id)}</span><small>${n} 场 · 胜率 ${pct(w / n)}</small></div>`).join('') || '<p>未发现同队出击至少两次的战友。</p>'}
    <small>${isFiltered ? '<span class="pd-scope-hint">固定统计生涯最近 20 场同队记录，不随上方版本/时间窗筛选变化。</span>' : '最多列出 5 人，仅表示同队出击。'}</small></article>`;
}

const missileFields = {
  kill: '玩家击毁率',
  hit: '物理命中率',
  hitKm: '平均命中发射距离',
  launchKm: '平均发射距离',
  travelKm: '平均 Travel 路程',
  maxLaunchKm: '最远发射击杀',
  maxTravelKm: '最远 Travel 击杀',
  n: '发射数',
  hits: '物理命中数',
  kills: '玩家击毁数',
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
  const colCount = Math.max(1, Object.keys(fields).length);
  const threshold = !main
    ? 1
    : state.minimum === 'auto'
      ? Math.min(200, Math.max(1, Math.floor(Math.max(0, ...all.map(x => x.v[0])) / 10)))
      : +state.minimum;
  const rows = sorted(all.filter(x => x.v[0] >= threshold), id, (a, k) => value(a, k, main && state.robust));
  if (!rows.length) return '<p class="pd-empty">当前范围内没有符合门槛的空空导弹发射。</p>';
  return `<div class="pd-ammo" style="--cols:${colCount}">
    <div class="pd-grid pd-headers"><span>${kind === 'carrier' ? '发射载机' : '导弹型号'}</span>${headings(id, fields, 'span')}<span class="pd-bars-head" title="上绿：玩家击毁率 · 下蓝：物理命中率"><b class="is-kill">击毁</b> / <b class="is-hit">命中</b></span></div>
    ${rows.map(item => {
      const mid = item.mid;
      const v = item.v;
      const killW = clampPct(ratio(v[2], v[10]));
      const hitW = clampPct(ratio(v[11], v[10]));
      const body = `<span class="pd-weapon">${kind === 'carrier' ? aircraft(item.cid) : esc(weapon(mid))}${hidden.has('guide') ? '' : '<small>' + esc(guidance[item.cls] || '其他') + '</small>'}</span>
        ${Object.keys(fields).map(k => {
          const x = value(item, k);
          return `<span data-col="${k}" class="${sorts[id][0] === k ? 'pd-active' : ''}">${x == null ? '—' : k === 'kill' || k === 'hit' ? pct(x) : k.endsWith('Km') ? x.toFixed(2) + ' km' : num(x)}</span>`;
        }).join('')}
        <span class="pd-bars" title="玩家击毁率 ${killW} · 物理命中率 ${hitW}"><i style="width:${killW}"></i><i style="width:${hitW}"></i></span>`;
      return main
        ? `<details data-mid="${esc(mid)}"><summary class="pd-grid">${body}</summary><div class="pd-ammo-detail"></div></details>`
        : `<div class="pd-grid">${body}</div>`;
    }).join('')}</div>`;
}

function ammoSection() {
  const entries = visibleMetricEntries();
  const lastOnlyKey = entries.length === 1 ? entries[0][0] : null;
  return `<div class="pd-section"><h2>该玩家导弹命中榜</h2>
    <div class="pd-picker">
      <select id="robust" aria-label="排序方式">${choices([[1, '稳健置信排序'], [0, '实测原值排序']], +state.robust)}</select>
      <select id="minimum" aria-label="最低发射数门槛">${choices([[1, '不限门槛 · 全量'], ['auto', '自动'], ...[5, 10, 50, 100].map(x => [x, '≥' + x + ' 发'])], state.minimum)}</select>
      <label>BR <select id="lo" aria-label="最低 BR">${choices(ranges, state.lo)}</select> 至 <select id="hi" aria-label="最高 BR">${choices(ranges, state.hi)}</select></label>
      <details class="pd-fields"><summary>筛选表头 ▾</summary><div>
        <div class="pd-fields__head"><span>显示表头列</span><button type="button" data-reset-cols>恢复默认列</button></div>
        ${Object.entries({ guide: '制导类型', ...missileFields }).map(([k, label]) => {
          const isChecked = !hidden.has(k);
          const isDisabled = k === lastOnlyKey;
          return `<label><input type="checkbox" data-hide="${k}" ${isChecked ? 'checked' : ''} ${isDisabled ? 'disabled title="至少保留 1 项指标列"' : ''}> ${label}</label>`;
        }).join('')}
      </div></details>
    </div></div>
    <div class="pd-note">
      <span>仅统计本人发射 · 稳健排序使用 95% Wilson 下限 · 比率保留估算权重 · 点击型号查看载机与最远击杀</span>
      <span class="pd-bars-legend" aria-label="进度条图例"><span><i></i>绿: 玩家击毁率</span><span><i class="is-hit"></i>蓝: 物理命中率</span></span>
    </div>
    <div class="pd-scroll" id="missile-table">${ammoTable([...cube.items.values()])}</div>`;
}

function breakdown(item) {
  if (!item) return '';
  const [n, hits, kills, exact] = item.v;
  return `<p>精确归属 ${pct(exact / n)}　历史估算归属 ${pct(1 - exact / n)}　·　发射 ${n} 发 · 物理命中 ${hits} 发 · 击毁 ${kills} 架</p>
    <h3>${esc(weapon(item.mid))} · 该玩家个人最远击杀纪录</h3><div class="pd-pair">${item.best.map((r, i) => {
      const label = i ? '最远导弹飞行路程击杀记录' : '最远发射距离击杀记录';
      if (!r) return `<article>${label}<p>暂无已校验的击杀轨迹</p></article>`;
      const g = db.games[r.game];
      return `<article><small>${label}</small><strong>${((i ? r.travel : r.launch) / 1000).toFixed(2)} km</strong>
        <p>${aircraft(r.cid)} (${br(r.rank)}) → ${pilot(r.victim)} · ${aircraft(r.vcid)} (${br(r.vrank)})</p>
        <small>发射 ${(r.launch / 1000).toFixed(2)} km · 路程 ${(r.travel / 1000).toFixed(2)} km · ${(r.flight / 1000).toFixed(2)} 秒</small>
        <p>${esc(g.map)} · ${dateSpan(g.ts)} <button type="button" data-show="${r.game}">当局战绩表</button></p>${actions(g)}</article>`;
    }).join('')}</div><h3>主要发射载机</h3>
    <div class="pd-breakdown" data-source="${esc(item.mid)}">${ammoTable([...item.parts.values()], 'carrier')}</div>`;
}

function airFilterPillHtml() {
  if (state.air === '' || !db?.crafts?.[+state.air]) return '';
  return `<button type="button" class="pd-filter-pill" data-clear-air title="点击清除机型筛选">筛选机型: ${esc(craft(+state.air))} ×</button>`;
}

function replayFilters() {
  const aircraftPool = [...new Set((active.length ? active : h.history).map(r => r.cid))];
  if (state.air !== '' && !aircraftPool.includes(+state.air) && db.crafts[+state.air]) {
    aircraftPool.push(+state.air);
  }
  const aircraftIds = aircraftPool.sort((a, b) => craft(a).localeCompare(craft(b)));
  const eras = [[-1, '全部版本'], [263, '2.63'], [261, '2.61'], ...(hasTss(h) ? [[0, 'TSS']] : [])];
  return `<div class="pd-section"><h2>最近所有对局录像 <small id="shown"></small></h2>
    <div class="pd-picker">
      <span id="air-pill">${airFilterPillHtml()}</span>
      <select data-replay="era" aria-label="录像版本">${choices(eras, state.era)}</select>
      <select data-replay="air" aria-label="录像飞机">${choices([['', '全部飞机'], ...aircraftIds.map(i => [i, craft(i)])], state.air)}</select>
      <select data-replay="result" aria-label="录像胜负">${choices([['', '全部胜负'], [2, '胜利'], [0, '失败'], [1, '平局']], state.result)}</select>
      <select data-replay="highlight" aria-label="录像高光">${choices([['', '全部高光'], [3, '≥3 杀'], [5, '≥5 杀'], [0, '零死']], state.highlight)}</select>
      <input id="map" type="search" placeholder="搜索地图" aria-label="搜索地图" value="${esc(state.map)}">
    </div></div>
    <div id="replays"></div>`;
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

  const rows = active.filter(r =>
    (state.air === '' || +state.air === r.cid) &&
    (state.result === '' || +state.result === r.outcome) &&
    (state.highlight === '' || (+state.highlight === 0 ? !r.d : r.k >= +state.highlight)) &&
    (r.map || '').toLowerCase().includes(state.map.trim().toLowerCase())
  );
  const shownEl = $('#shown');
  if (shownEl) shownEl.textContent = num(rows.length) + ' 场 · 最新在前';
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

  replaysEl.innerHTML = rows.slice(state.page * 25, state.page * 25 + 25).map(r =>
    `<article class="pd-match" data-ts="${r.ts}" data-hall="${+!!r.hall}" data-sid="${r.sid}">
      <div class="pd-match-line">${result(r.outcome)}${matchTitle(r)}
        <div>${aircraft(r.cid)}<small>BR ${br(r.rank)} · 存活 ${clock(r.ms)}</small></div>
        <div class="pd-kill"><b>${r.k}</b> 真人</div>
        <div>AI ${r.ai} · 对地 ${r.ground} · 对海 ${r.sea} · 死亡 ${r.d}<small>得分 ${num(r.score)} · 发射 ${r.f} · 规避 ${r.e}</small></div>
        <button type="button" data-board="${r.game}" aria-expanded="false">当局战绩表 ▾</button></div>
      ${actions(r)}<div class="pd-scores" hidden></div></article>`
  ).join('') + (pages > 1 ? pager : '');

  const pendingBoards = [];
  if (preservedBoards.size > 0) {
    replaysEl.querySelectorAll('button[data-board]').forEach(btn => {
      const gid = Number(btn.dataset.board);
      if (preservedBoards.has(gid)) {
        const scoresEl = btn.closest('article')?.querySelector('.pd-scores');
        if (scoresEl) {
          scoresEl.hidden = false;
          btn.setAttribute('aria-expanded', 'true');
          btn.textContent = '收起战绩表 ▴';
          pendingBoards.push(scoreboard(db.games[gid], scoresEl));
        }
      }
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

// Non-destructive #missile-table update preserving <select> focus, open .pd-fields, and open <details data-mid> (D3-13)
function refreshArmsTable(explicitOpenMids = null) {
  const container = $('#missile-table');
  if (!container || !cube) return;
  const openMids = explicitOpenMids || new Set(
    [...container.querySelectorAll('details[data-mid][open]')].map(d => d.dataset.mid)
  );
  container.innerHTML = ammoTable([...cube.items.values()]);
  syncColumnCheckboxes();
  if (openMids.size > 0) {
    container.querySelectorAll('details[data-mid]').forEach(d => {
      const mid = d.dataset.mid;
      if (openMids.has(mid) && cube.items.has(mid)) {
        d.open = true;
        const detailEl = d.querySelector('.pd-ammo-detail');
        if (detailEl) detailEl.innerHTML = breakdown(cube.items.get(mid));
      }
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
          btn.textContent = '▾';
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

function render(restored = null) {
  if (!hasTss(h) && state.era === 0) {
    state.era = -1;
  }
  const windowed = h.history.filter(r => !state.days || r.ts >= m.asof - state.days * 86400);
  active = windowed.filter(r => state.era === -1 || state.era === r.era);
  const a = aggregate(active);
  const c = m.cohorts[state.era + '/' + state.days];
  prepareScopeCubes();

  root.innerHTML = identity(a, c) + controls();
  if (!h.history.length) {
    root.insertAdjacentHTML('beforeend', '<p class="panel pd-empty"><span>目前仅有名录或报名记录，尚无可验证的出击战绩。</span></p>');
    return Promise.resolve();
  }

  const emptyBanner = !active.length
    ? `<div class="panel pd-empty" role="status"><span>当前筛选范围（${esc(activeScopeLabel())}）内暂无出击记录。</span><button type="button" class="pd-reset-btn" data-reset-scope>重置筛选</button></div>`
    : '';

  root.insertAdjacentHTML(
    'beforeend',
    emptyBanner +
      kpis(a, windowed) +
      `<div class="pd-analysis">${radar(a, c)}${formStrip(active)}${wingmen()}</div>
       <section class="panel" id="planes">${planes()}</section>
       <section class="panel" id="arms">${ammoSection()}</section>
       <section class="panel" id="log">${replayFilters()}</section>`
  );

  if (restored?.openPlanes?.length) {
    refreshPlanesTable(new Set(restored.openPlanes.map(Number)));
  }
  if (restored?.openMissiles?.length) {
    refreshArmsTable(new Set(restored.openMissiles));
  }
  const boardSet = restored?.openBoards?.length ? new Set(restored.openBoards.map(Number)) : null;
  return renderReplays(boardSet);
}

function clanView() {
  const members = crew.members.map(pid => {
    const [n, w, k, dp, cid, l] = dir.info.map(v => v[pid]);
    return { pid, name: name(pid), n, w, k, dp, cid, l, wr: ratio(w, w + l), pure: k / Math.max(1, dp), kr: ratio(k, n), craft: n ? craft(cid) : '—' };
  });
  const signature = m.squadrons[crew.tag.toLowerCase()];
  const [n, w, k, dp, l] = ['n', 'w', 'k', 'dp', 'l'].map(field => members.reduce((s, r) => s + r[field], 0));
  root.innerHTML = `<div class="panel pd-squad"><div class="pd-eyebrow">联队战绩与成员档案　/　SQUADRON</div>
    <h1>${badge(crew.tag)} ${num(members.length)} 名成员</h1>
    <p>2.63、2.61 及 TSS · 按最近观测到的联队归属合计成员生涯战绩</p>
    <div class="pd-numbers">${[['出击', num(n)], ['胜率', pct(ratio(w, w + l))], ['对位 K/D', kd(k, dp)], ['KR', ratio(k, n).toFixed(2)], ['联队主力机型', signature == null ? '—' : aircraft(signature)]].map(([label, v]) => `<div><small>${label}</small><b>${v}</b></div>`).join('')}</div></div>
    <section class="panel pd-roster"><h2>联队成员</h2><div class="pd-scroll"><table><thead><tr>${headings('clan', { name: '飞行员', n: '出击', wr: '胜率', pure: '对位 K/D', kr: 'KR', k: '真人击杀', craft: '主力机型' })}</tr></thead>
    <tbody>${sorted(members, 'clan', (a, field) => a[field]).map(a => `<tr><td>${pilot(a.pid)}</td><td>${a.n}</td><td>${pct(a.wr)}</td><td>${a.pure.toFixed(2)}</td><td>${a.kr.toFixed(2)}</td><td>${a.k}</td><td>${a.n ? aircraft(a.cid) : '—'}</td></tr>`).join('')}</tbody></table></div></section>`;
}

function landing(q) {
  if (q) {
    root.innerHTML = `<section class="panel pd-results"><h1>搜索结果 · ${esc(q)}</h1><div class="pilot-options" role="list">${suggestions(dir, q)}</div></section>`;
    return;
  }
  const picks = [];
  for (let i = 0; i < m.players; i++) {
    if (dir.info[0][i] < 100 || (picks.length === 6 && dir.info[2][i] <= dir.info[2][picks[5]])) continue;
    picks.push(i);
    picks.sort((a, b) => dir.info[2][b] - dir.info[2][a]);
    picks.length = Math.min(6, picks.length);
  }
  root.innerHTML = `<section class="panel pd-landing"><div class="pd-eyebrow">KOBE　/　AIR RB</div>
    <h1>飞行员档案</h1><p>查找飞行员或联队，回看每一场空战。粘贴 16 位录像 ID 或官方录像链接可直接打开当局战绩表。</p>
    <div class="pd-numbers"><div><small>飞行员名录</small><b>${num(m.players)}</b></div><div><small>可查对局</small><b>${num(m.games)}</b></div><div><small>出击记录</small><b>${num(m.sorties)}</b></div></div></section>
    <h2>累计真人击杀领先 <small>至少 100 架次</small></h2><div class="pd-examples">${picks.map(pid => `<div class="panel"><a href="${keyLink(key(pid))}">${avatarImgHtml(pid, 65)}</a><div>${pilot(pid)}<small>${num(dir.info[2][pid])} 击杀　·　${num(dir.info[0][pid])} 架次</small></div></div>`).join('')}</div>`;
}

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
    openMissiles: [...document.querySelectorAll('#missile-table details[data-mid][open]')]
      .map(d => d.dataset.mid),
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

function syncUrl(targetHref) {
  history.replaceState(captureViewState(), '', targetHref);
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
  root.innerHTML = `<section class="panel pd-loading" aria-busy="true"><b>正在载入 ${esc(label || '飞行员')} 档案数据…</b><small>首次打开需校验飞行员与战绩索引分片</small></section>`;
}

function applyScroll(opts) {
  if (opts?.restoredState && typeof opts.restoredState.scrollY === 'number') {
    const y = opts.restoredState.scrollY;
    window.scrollTo(0, y);
    requestAnimationFrame(() => window.scrollTo(0, y));
  } else if (opts?.isPush) {
    window.scrollTo(0, 0);
  }
}

async function route(searchStr = location.search, opts = {}) {
  const seq = ++routeSeq;
  const params = new URLSearchParams(searchStr);
  const q = (params.get('q') || '').trim();
  const tag = (params.get('clan') || '').trim();
  const hasTarget = params.has('key') || params.has('slot') || params.has('sid') || Boolean(tag) || Boolean(q);

  root.classList.remove('panel', 'pd-single');
  selected = -1;
  h = null;
  crew = null;
  matchView = null;

  // Never pre-fill #pilot-input above an unrendered dossier when opening direct links!
  if (input) input.value = '';
  window.KobeSiteChrome?.setActive?.('pilot');

  if (hasTarget) {
    let label = q || tag || '飞行员';
    if (!q && !tag && params.has('key') && dir) {
      const idx = dir.keys.indexOf(params.get('key'));
      if (idx >= 0) label = name(idx);
    }
    renderLoadingSkeleton(label);
  }

  try {
    await ensureData();
    if (seq !== routeSeq) return;

    // 1. Squadron route (?clan=...)
    if (tag) {
      const cleanKey = plainTag(tag).normalize('NFKC').toLowerCase();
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
      selected = dir.keys.indexOf(params.get('key'));
      if (selected < 0 && !q && !params.has('slot') && !params.has('sid')) {
        document.title = '未找到飞行员 · KOBE Air RB';
        root.innerHTML = `<section class="panel pd-empty" role="alert"><span>当前快照中没有这个飞行员。</span><a class="pd-reset-btn" href="./pilot.html">← 返回飞行员查询首页</a></section>`;
        applyScroll(opts);
        return;
      }
    }

    // 3. Leaderboard dictionary slot (?era=...&slot=...&q=...)
    if (selected < 0 && params.has('slot')) {
      const cand = db.ranks[params.get('era')]?.[Number(params.get('slot'))] ?? -1;
      if (cand >= 0 && key(cand) && (!q || pilotMatchesQuery(cand, q))) {
        selected = cand;
      }
    }

    // 4. Match scoreboard seat / craft (?sid=...&seat=...&craft=...&q=...)
    if (selected < 0 && params.has('sid')) {
      const targetSid = extractSid(params.get('sid')) || String(params.get('sid') || '').trim().toLowerCase();
      const game = db.games.find(g => g.sid === targetSid);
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
        const g = db.games.find(item => item.sid === sid);
        syncUrl('./pilot.html?q=' + encodeURIComponent(sid));
        if (!g) {
          const missing = db.tss[sid];
          document.title = '录像查询 · ' + sid + ' · KOBE Air RB';
          root.innerHTML = missing
            ? `<section class="panel pd-empty"><div><p>${esc(missing[0])} · 尚无可验证的计分板。</p>${actions({ sid })}</div><a class="pd-reset-btn" href="./pilot.html">← 返回飞行员查询首页</a></section>`
            : `<section class="panel pd-empty"><span>未收录该录像 ID（<code>${esc(sid)}</code>）。</span><a class="pd-reset-btn" href="./pilot.html">← 返回飞行员查询首页</a></section>`;
          applyScroll(opts);
          return;
        }
        document.title = (g.map || '对局') + ' · 录像战绩表 · ' + g.sid;
        root.classList.add('panel', 'pd-single');
        matchView = g;
        await openGame(g, root);
        if (seq !== routeSeq) return;
        applyScroll(opts);
        return;
      }

      const bracketedClan = !fromDirectPlayerLink && isBracketedClanQuery(q);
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
    if (!historyCache.has(selected)) {
      renderLoadingSkeleton(name(selected));
    }
    h = await loadHistory(selected);
    if (seq !== routeSeq) return;

    document.title = name(selected) + ' · 飞行员档案';
    await render(opts.restoredState || null);
    if (seq !== routeSeq) return;

    syncDossierUrl();
    applyScroll(opts);
  } catch (err) {
    if (seq !== routeSeq) return;
    if (!m) {
      window.KobeSiteChrome?.setStatus({ state: 'offline', text: '索引载入异常', title: err?.message || String(err) });
    }
    root.classList.remove('panel', 'pd-single');
    root.innerHTML = `<section class="panel pd-empty" role="alert"><span>${esc(err?.message || String(err))}</span><a class="pd-reset-btn" href="./pilot.html">← 返回飞行员查询首页</a></section>`;
  }
}

function navigateTo(targetHref) {
  if (matchDialog?.open) matchDialog.close();
  const url = new URL(targetHref, location.href);
  history.replaceState(captureViewState(), '', location.href);
  const nextRel = url.pathname + url.search + url.hash;
  const curRel = location.pathname + location.search + location.hash;
  if (nextRel !== curRel) {
    history.pushState(null, '', nextRel);
  }
  route(url.search, { isPush: true });
}

// Mount shared .wtcb toolbar, search combobox & global timezone sync
window.KobeWtcbToolbar?.mount('#pilotWtcbBar');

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
  document.querySelectorAll('.pd-fields[open], .pd-rating details[open]').forEach(d => {
    if (!d.contains(e.target)) d.open = false;
  });
});

document.addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    let closed = false;
    document.querySelectorAll('.pd-fields[open], .pd-rating details[open]').forEach(d => {
      d.open = false;
      closed = true;
    });
    if (closed) e.stopPropagation();
  }
});

// Populate missile breakdown on <details data-mid> open & clamp .pd-fields popover inside viewport (D3-20)
document.addEventListener('toggle', e => {
  const el = e.target;
  if (el.matches?.('details[data-mid]') && el.open && cube) {
    const detailEl = el.querySelector('.pd-ammo-detail');
    if (detailEl) detailEl.innerHTML = breakdown(cube.items.get(el.dataset.mid));
    return;
  }
  if (el.matches?.('details.pd-fields') && el.open) {
    const rect = el.getBoundingClientRect();
    // If right-aligned 222px menu would overflow past the left viewport edge, align left!
    el.classList.toggle('is-left', rect.right < 236);
  }
}, true);

document.addEventListener('click', async e => {
  // 1. Same-origin SPA link interception (D3-01, D3-11)
  const anchor = e.target.closest?.('a[href]');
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

  // 2. Prevent aircraft expand cell clicks from triggering aircraft row filter (D3-14)
  const expandBtn = e.target.closest?.('button[data-expand]');
  if (expandBtn) {
    e.stopPropagation();
    const tr = expandBtn.closest('tr')?.nextElementSibling;
    if (tr) {
      tr.hidden = !tr.hidden;
      expandBtn.textContent = tr.hidden ? '▸' : '▾';
      expandBtn.setAttribute('aria-expanded', String(!tr.hidden));
      if (!tr.hidden) renderInner(tr.querySelector('.pd-breakdown'));
    }
    return;
  }
  if (e.target.closest?.('.pd-col-expand')) {
    e.stopPropagation();
    return;
  }

  const el = e.target.closest?.('button, a[data-raw], tr[data-aircraft]');
  if (!el) return;
  const d = el.dataset;

  try {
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
      const target = el.closest('article')?.querySelector('.pd-scores');
      if (!target) return;
      target.hidden = !target.hidden;
      const gid = Number(d.board);
      if (!target.hidden) openBoardSet.add(gid);
      else openBoardSet.delete(gid);
      el.setAttribute('aria-expanded', String(!target.hidden));
      el.textContent = target.hidden ? '当局战绩表 ▾' : '收起战绩表 ▴';
      if (!target.hidden && !target.children.length) await scoreboard(db.games[gid], target);
      syncDossierUrl();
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
      await render();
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
      await render();
      syncDossierUrl();
      $('#log')?.scrollIntoView({ block: 'start' });
      return;
    }
    if (d.clearAir !== undefined) {
      state.air = '';
      state.page = 0;
      syncPlaneRowSelection();
      await renderReplays();
      syncDossierUrl();
      return;
    }
    if (d.filter) {
      state[d.filter] = +d.val;
      state.air = '';
      state.page = 0;
      await render();
      syncDossierUrl();
      return;
    }
    if (d.sort) {
      const [curKey, curDir] = sorts[d.sort];
      sorts[d.sort] = [d.by, curKey === d.by ? -curDir : -1];
      if (d.sort === 'clan') {
        clanView();
        syncUrl(location.href);
        return;
      }
      if (d.sort === 'plane') refreshPlanesTable();
      if (d.sort === 'arms') refreshArmsTable();
      if (d.sort === 'detail') document.querySelectorAll('.pd-breakdown').forEach(renderInner);
      syncDossierUrl();
      return;
    }
    if (d.page !== undefined) {
      state.page = +d.page;
      await renderReplays();
      syncDossierUrl();
      $('#log')?.scrollIntoView({ block: 'start' });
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

document.addEventListener('change', async e => {
  const el = e.target;
  if (!el || !el.dataset) return;
  const d = el.dataset;

  if (d.replay) {
    state.page = 0;
    if (d.replay === 'era') {
      state.era = +el.value;
      state.air = '';
      await render();
      syncDossierUrl();
      $('#log')?.scrollIntoView({ block: 'start' });
      return;
    }
    state[d.replay] = el.value;
    if (d.replay === 'air') syncPlaneRowSelection();
    await renderReplays();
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
    renderReplays();
  }
});

route(location.search, { restoredState: history.state || null });
