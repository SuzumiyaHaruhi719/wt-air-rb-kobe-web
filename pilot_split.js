// Per-pilot data: every view downloads only the records it shows.
// sync/pilot_split.py writes these files and describes them. pilot_split.json (the root) holds a
// length and a hash for every index page, index pages hold them for every record, and each
// downloaded range is checked before it is decoded. The returned directory has the same dir / db / m
// shapes as the full index in pilot_search.js, filled in as records arrive.

const DATA_BASE = /^https:\/\/raw\.githubusercontent\.com\/[\w.-]+\/[\w.-]+\/[\w.-]+\/$/;
const FILE = /^pilot_(?:rec|who|text|ix_[a-z0-9]+)_[a-f0-9]{16}\.bin$/;
const REMOTE = /^pilot_(?:rec|text)_/; // sync/sync_push.py SPLIT_DATA publishes the same prefixes on a data branch
const WHO = 64, DIR = 128, SIGS = 256, GROUP = 64, SLOTS = 4096, DEPTH = 12;
const LOC = [['pack', 2], ['off', 3], ['len', 3]];
const SORTIE = [['ts', 4], ['lo', 4], ['hi', 1], ['duration', 4], ['map', 1], ['flags', 1], ['room', 1], ['tag', 1],
  ['cid', 2], ['rank', 1], ['k', 2], ['ground', 2], ['ai', 2], ['sea', 2], ['d', 2], ['score', 4], ['ms', 4],
  ['f', 2], ['e', 2], ['nd', 1], ['outcome', 1], ['mk', 2], ['bvr', 1]];
const AMMO = [['idx', 2], ['kind', 2], ['n', 2], ['hits', 2], ['k', 2], ['launch', 4], ['ln', 2], ['hit', 4], ['hn', 2],
  ['travel', 4], ['tn', 2]];
const PEAK = [['idx', 2], ['mid', 1], ['victim', 3], ['cid', 2], ['rank', 1], ['launch', 4], ['path', 4], ['time', 4]];
const GAME = [['ts', 4], ['lo', 4], ['hi', 1], ['duration', 4], ['map', 1], ['flags', 1], ['room', 1], ['tag', 1], ['size', 1]];
const SEAT = [['pid', 3], ['cid', 2], ['rank', 1], ['team', 1], ['k', 2], ['ground', 2], ['ai', 2], ['sea', 2], ['d', 2],
  ['score', 4], ['ms', 4], ['f', 2], ['e', 2]];

const decoder = new TextDecoder('utf-8', { fatal: true });
const text = raw => decoder.decode(raw);
const json = raw => JSON.parse(text(raw));
const base64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const hex = raw => Array.from(raw, x => x.toString(16).padStart(2, '0')).join('');
const word = x => x.toString(16).padStart(8, '0');
const signed = n => (n % 2 ? -(n + 1) / 2 : n / 2);
const own = (map, key) => (Object.prototype.hasOwnProperty.call(map, key) ? map[key] : undefined);

// kind 'stale': the files moved on, read the root again. 'unsupported': this browser or network cannot
// read ranges, use the full index.
function problem(kind, message) {
  const err = Error(message);
  err.split = kind;
  return err;
}
const damaged = () => problem('stale', '飞行员数据校验失败，请刷新后重试');

function columns(spec, bytes, n, at) {
  const cols = spec.map(() => new Uint32Array(n));
  const names = Object.fromEntries(spec.map(([name], i) => [name, cols[i]]));
  if (at + n * spec.reduce((a, [, width]) => a + width, 0) > bytes.length) throw damaged();
  for (let level = 0; level < 4; level++) {
    spec.forEach(([, width], i) => {
      if (level >= width) return;
      const col = cols[i];
      for (let j = 0; j < n; j++) col[j] |= bytes[at++] << (8 * level);
    });
  }
  return { names, cols, at };
}

const view = raw => new DataView(raw.buffer, raw.byteOffset, raw.length);

export function bucket(key, count) {
  let value = 0x811c9dc5;
  for (const byte of new TextEncoder().encode(key)) value = Math.imul(value ^ byte, 0x01000193) >>> 0;
  return value % count;
}

// ---- Verified ranges -----------------------------------------------------------------------------
const CACHE = 'kobe-split-v1', CACHE_LIMIT = 900;
let cacheOpen = null;
const cache = () => (cacheOpen ??= (globalThis.caches?.open ? caches.open(CACHE).catch(() => null) : Promise.resolve(null)));
const cacheKey = id => new URL('./__kobe_split__/' + id, location.href).href;
let trimmed = false;
async function trim(store) {
  if (trimmed) return;
  trimmed = true;
  const keys = await store.keys();
  if (keys.length > CACHE_LIMIT) await Promise.all(keys.slice(0, keys.length - CACHE_LIMIT * 0.7).map(k => store.delete(k)));
}

async function matches(raw, hash) {
  const actual = new Uint8Array(await crypto.subtle.digest('SHA-256', raw));
  return hash.every((x, i) => actual[i] === x);
}

async function inflate(raw) {
  return new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer());
}

async function download(url, range, remote) {
  const init = { cache: 'no-store', headers: { Range: range } };
  const net = globalThis.KobeSiteChrome?.net;
  try {
    if (net?.fetchBytes) return await net.fetchBytes(url, { init });
    const res = await fetch(url, init);
    if (!res.ok) throw Error('数据下载失败 (' + res.status + ')');
    return await res.arrayBuffer();
  } catch (err) {
    const status = Number(/\((\d{3})\)/.exec(err?.message || '')?.[1] || 0);
    if (status === 404 || status === 416) throw problem('stale', '飞行员数据已更新，请刷新后重试');
    if (status) throw problem('unsupported', '数据分片暂不可用 · ' + status);
    // A browser that asks permission for the Range header is refused by the data host. If the same file
    // answers without it, the network is fine and only ranges are out of reach.
    if (remote) {
      const stop = new AbortController();
      const plain = await fetch(url, { signal: stop.signal, cache: 'no-store' }).then(r => r.ok, () => false);
      stop.abort();
      if (plain) throw problem('unsupported', '当前浏览器不能分段读取数据');
    }
    throw err;
  }
}

class Reader {
  constructor(base) {
    this.base = base;
    this.whole = new Map();
  }

  /** wants: {file, off, len, hash}. Neighbouring ranges travel in one request. */
  async read(wants) {
    const out = new Array(wants.length), missing = [];
    const store = await cache();
    await Promise.all(wants.map(async (want, i) => {
      if (!FILE.test(want.file) || !(want.len > 0)) throw damaged();
      want.id = hex(want.hash);
      const hit = await store?.match(cacheKey(want.id)).catch(() => null);
      if (hit) {
        const raw = new Uint8Array(await hit.arrayBuffer());
        if (raw.length === want.len && await matches(raw, want.hash)) { out[i] = raw; return; }
        store.delete(cacheKey(want.id)).catch(() => {});
      }
      missing.push(i);
    }));
    missing.sort((a, b) => (wants[a].file < wants[b].file ? -1 : wants[a].file > wants[b].file ? 1 : wants[a].off - wants[b].off));
    const runs = [];
    for (const i of missing) {
      const { file, off, len } = wants[i], last = runs.at(-1);
      if (last?.file === file && off - last.end <= 4096 && off + len - last.start <= 1000000) {
        last.end = Math.max(last.end, off + len);
        last.items.push(i);
      } else runs.push({ file, start: off, end: off + len, items: [i] });
    }
    await Promise.all(runs.map(async ({ file, start, end, items }) => {
      let body = this.whole.get(file), at = body ? 0 : start;
      if (!body) {
        const remote = REMOTE.test(file) && this.base !== './';
        body = new Uint8Array(await download((remote ? this.base : './') + file, 'bytes=' + start + '-' + (end - 1), remote));
        if (body.length !== end - start) {
          // The server ignored the range and sent the whole file: use it for later reads too.
          if (body.length < end) throw damaged();
          at = 0;
          this.whole.set(file, body);
          if (this.whole.size > 4) this.whole.delete(this.whole.keys().next().value);
        }
      }
      for (const i of items) {
        const { off, len, hash, id } = wants[i];
        const raw = body.slice(off - at, off - at + len);
        if (raw.length !== len || !await matches(raw, hash)) throw damaged();
        out[i] = raw;
        store?.put(cacheKey(id), new Response(raw)).then(() => trim(store)).catch(() => {});
      }
    }));
    return Promise.all(out.map(inflate));
  }
}

function table({ files, len, hash }) {
  const sizes = base64(len), hashes = base64(hash), n = sizes.length / 3, rows = [];
  let i = 0;
  for (const [file, , count] of files) {
    let off = 0;
    for (const stop = i + count; i < stop; i++) {
      const size = sizes[i] | sizes[n + i] << 8 | sizes[2 * n + i] << 16;
      rows.push({ file, off, len: size, hash: hashes.subarray(8 * i, 8 * i + 8) });
      off += size;
    }
  }
  if (rows.length !== n || hashes.length !== 8 * n) throw damaged();
  return rows;
}

function locators(raw, leadSpec, tables = 1) {
  const v = view(raw), n = v.getUint32(0, true), size = v.getUint32(4, true);
  const lead = leadSpec ? columns(leadSpec, raw, n, 8).cols[0] : null, lists = [];
  let pos = 8 + size;
  for (let t = 0; t < tables; t++) {
    const { names, at } = columns(LOC, raw, n, pos);
    pos = at + 8 * n;
    lists.push((i, files) => (names.len[i]
      ? { file: files[names.pack[i]], off: names.off[i], len: names.len[i], hash: raw.subarray(at + 8 * i, at + 8 * i + 8) } : null));
  }
  if (pos !== raw.length) throw damaged();
  return { n, lead, at: lists[0], older: lists[1] };
}

const isKey = key => /^[\w-]{16}$/.test(key || '');
const lastBelow = (list, test) => {
  let lo = 0, hi = list.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (test(list[mid])) lo = mid + 1;
    else hi = mid;
  }
  return lo - 1;
};

// ---- The directory -------------------------------------------------------------------------------
/**
 * lib: queryLabel, fold and parseQuery from pilot_search.js, so both indexes read text the same way.
 * lib.key: the pilot this page is about to show; its index page is requested along with the catalog.
 * lib.onRoot: called with the root, so the page can start its own downloads.
 */
export async function openSplit(lib) {
  if (!globalThis.crypto?.subtle || typeof DecompressionStream === 'undefined') return null;
  const net = globalThis.KobeSiteChrome?.net;
  let root;
  try {
    const url = './pilot_split.json?t=' + Date.now(), init = { cache: 'no-store' };
    if (net?.fetchBytes) root = json(await net.fetchBytes(url, { init }));
    else {
      const res = await fetch(url, init);
      if (!res.ok) throw Error('(' + res.status + ')');
      root = await res.json();
    }
  } catch (err) {
    if (err?.kobeNetwork) throw err;
    return null; // not published yet, or unreadable
  }
  if (root?.format !== 'KSP' || root.version !== 1) return null;

  const reader = new Reader(DATA_BASE.test(root.data_base) ? root.data_base : './');
  const memo = new Map();
  const once = (id, job, keep = 400) => {
    let task = memo.get(id);
    if (!task) {
      memo.set(id, task = job());
      task.catch(() => { if (memo.get(id) === task) memo.delete(id); });
      if (memo.size > keep) for (const old of memo.keys()) { if (/^(?:text|cell|who|key):/.test(old)) { memo.delete(old); break; } }
    }
    return task;
  };
  const one = want => reader.read([want]).then(r => r[0]);
  const keyTable = table(root.key), baseTable = table(root.base), sigTable = table(root.sig), lateTable = table(root.late);
  const more = () => once('more', async () => {
    const data = json(await one(table(root.more)[0]));
    data.tables = Object.fromEntries(Object.entries(data.families).map(([name, fam]) => [name, table(fam)]));
    return data;
  });
  const page = (name, i) => once(name + '.' + i, async () => one((await more()).tables[name][i]));

  const keyPage = key => {
    const raw = base64(key.replace(/-/g, '+').replace(/_/g, '/')), slot = raw[0] << 2 | raw[1] >> 6;
    return [once('key.' + slot, () => one(keyTable[slot])), ((raw[2] << 24) | (raw[3] << 16) | (raw[4] << 8) | raw[5]) >>> 0];
  };
  const lateRaw = () => once('lateraw', () => one(lateTable[0]));
  /** Stored records that may belong to a key: one, or none, except for the rare equal key marks. */
  const stored = key => once('key:' + key, async () => {
    const [job, mark] = keyPage(key), list = locators(await job, [['mark', 4]], 2), found = [];
    for (let i = lastBelow(list.lead, x => x < mark) + 1; i < list.n && list.lead[i] === mark; i++) {
      found.push(reader.read([list.at(i, [...root.who, ...root.rec]), list.older(i, root.rec)].filter(Boolean)));
    }
    return Promise.all(found);
  });
  lib.onRoot?.(root);
  if (isKey(lib.key)) for (const early of [stored(lib.key), lateRaw()]) early.catch(() => {});
  const [catalog, stats] = (await reader.read(baseTable)).map(json);
  const m = { format: 'KSP', asof: root.asof, players: root.players, games: root.games, sorties: root.sorties, cohorts: stats.cohorts, squadrons: {} };
  const numberOf = new Map();
  const keys = [], names = [], tags = [], aliases = {}, info = Array.from({ length: 6 }, () => []);
  keys.indexOf = key => numberOf.get(key) ?? -1;
  const games = {};
  Object.defineProperty(games, 'find', { value: test => Object.values(games).find(test) });
  const db = { crafts: catalog.crafts, weapons: catalog.weapons, guidance: catalog.guidance, signatures: [], overrides: {}, tss: {}, ranks: {}, games };

  function learn(uid, key, label, other) {
    if (key.trim()) { keys[uid] = key; numberOf.set(key, uid); }
    [names[uid], tags[uid]] = lib.queryLabel(label);
    if (other) { aliases[uid] = other; complete.add(uid); }
  }

  // ---- Names by pilot number
  const cellsReady = new Set(), complete = new Set(); // complete: former names are here too
  function readNames(raw) {
    if (text(raw.subarray(0, 4)) !== 'KSW1') throw damaged();
    const [cell, ids, labels, other] = json(raw.subarray(4));
    labels.split('\n').forEach((label, i) => { if (ids[16 * i] !== ' ') learn(cell * WHO + i, ids.slice(16 * i, 16 * i + 16), label, other[i] || []); });
    cellsReady.add(cell);
  }
  const known = uid => names[uid] !== undefined;
  async function who(uids, former = false) {
    const cells = [...new Set(uids.filter(uid => uid >= 0 && !(former ? complete.has(uid) : known(uid))).map(uid => Math.floor(uid / WHO)))].filter(c => !cellsReady.has(c));
    if (!cells.length) return;
    const { tables } = await more();
    const pages = [...new Set(cells.map(c => Math.floor(c / DIR)))];
    const missing = pages.filter(p => !memo.has('who.' + p));
    if (missing.length) {
      const job = reader.read(missing.map(p => tables.who[p]));
      missing.forEach((p, i) => once('who.' + p, () => job.then(r => r[i])));
    }
    const dirs = new Map(await Promise.all(pages.map(async p => [p, locators(await memo.get('who.' + p))])));
    (await reader.read(cells.map(c => dirs.get(Math.floor(c / DIR)).at(c % DIR, root.who)))).forEach(readNames);
  }

  // ---- One pilot
  const people = new Map();
  // Replay links published after a match was first written live in one small table, not in the records.
  const lateLinks = new Map();
  const links = () => once('late', async () => {
    const raw = await lateRaw(), { names: c } = columns([['lo', 4], ['hi', 1], ['tag', 1]], raw, raw.length / 6, 0);
    for (let i = 0; i < raw.length / 6; i++) lateLinks.set(word(catalog.hi[c.hi[i]]) + word(c.lo[i]), catalog.tags[c.tag[i]]);
  });
  function game(hi, lo, ts, duration, map, flags, room, tag) {
    const sid = word(catalog.hi[hi]) + word(lo), id = (catalog.hi[hi] % 2097152) * 4294967296 + lo;
    return games[id] ??= { id, sid, ts, duration, map: catalog.maps[map], era: [263, 261, 0][flags & 3], room, winner: flags >> 2 & 3,
      tag: lateLinks.get(sid) ?? catalog.tags[tag] };
  }

  // A long history is two records: older sorties that no longer change, and one with everything else.
  function readPilot(raw, older) {
    const v = view(raw), [uid, size, nNew, nAmmo, nPeak, nOld] = [4, 8, 12, 16, 20, 24].map(at => v.getUint32(at, true)), n = nNew + nOld;
    const [key, label, other, home, honors, profile, wings, tss] = json(raw.subarray(28, 28 + size));
    learn(uid, key, label, other);
    if (profile) db.overrides[key] = profile;
    const s = columns(SORTIE, raw, nNew, 28 + size), a = columns(AMMO, raw, nAmmo, s.at), p = columns(PEAK, raw, nPeak, a.at);
    if (p.at !== raw.length || !!older !== nOld > 0) throw damaged();
    let c = s.names;
    if (older) {
      const o = view(older), rest = columns(SORTIE, older, nOld, 12);
      if (text(older.subarray(0, 4)) !== 'KSO1' || o.getUint32(4, true) !== uid || o.getUint32(8, true) !== nOld || rest.at !== older.length) throw damaged();
      c = Object.fromEntries(SORTIE.map(([name]) => {
        const col = new Uint32Array(n);
        col.set(s.names[name]);
        col.set(rest.names[name], nNew);
        return [name, col];
      }));
    }
    let ts = 0;
    const history = Array.from({ length: n }, (_, i) => {
      ts = i && i !== nNew ? ts - c.ts[i] : c.ts[i];
      const g = game(c.hi[i], c.lo[i], ts, c.duration[i], c.map[i], c.flags[i], c.room[i], c.tag[i]);
      if (tss && own(tss, i)) db.tss[g.sid] = tss[i];
      const cid = c.cid[i], k = c.k[i], d = c.d[i];
      return { ...g, game: g.id, cid, rank: db.crafts[cid][3] + signed(c.rank[i]), k, ground: c.ground[i], ai: c.ai[i], sea: c.sea[i], d,
        score: c.score[i], ms: c.ms[i], f: c.f[i], e: c.e[i], dp: d - c.nd[i], outcome: c.outcome[i], mk: k - signed(c.mk[i]), bvr: c.bvr[i] };
    });
    const bucketOf = r => [263, 261, 0].indexOf(r.era) * 4 + [1, 7, 30].filter(days => r.ts < m.asof - days * 86400).length;
    const x = a.names, y = p.names;
    const ammo = Array.from({ length: nAmmo }, (_, i) => {
      const r = history[x.idx[i]], hits = x.hits[i] + x.k[i];
      return [bucketOf(r), r.rank, r.cid, x.kind[i], x.n[i], hits, x.k[i], x.launch[i] + x.hit[i], x.ln[i] + hits - x.hn[i],
        x.hit[i], hits - x.hn[i], x.travel[i], x.n[i] - x.tn[i]];
    });
    const records = Array.from({ length: nPeak }, (_, i) => {
      const r = history[y.idx[i]], cid = y.cid[i], travel = y.launch[i] + signed(y.path[i]);
      return [bucketOf(r), r.rank, r.cid, y.mid[i], r.game, y.victim[i], cid, db.crafts[cid][3] + signed(y.rank[i]), y.launch[i], travel, travel + signed(y.time[i])];
    });
    for (const [pal, palKey, palLabel] of wings) if (!known(pal)) learn(pal, palKey, palLabel);
    const sum = pick => history.reduce((total, r) => total + pick(r), 0);
    [n, sum(r => r.outcome === 2), sum(r => r.k), sum(r => r.dp), home, sum(r => r.outcome === 0)].forEach((value, i) => { info[i][uid] = value; });
    people.set(uid, { history, wings: wings.map(([pal, , , count, won]) => [pal, count, won]), ammo, records, honors });
    if (people.size > 12) people.delete(people.keys().next().value);
    return uid;
  }

  /** The launch signatures behind some ammunition rows; the whole list is long and mostly not needed. */
  const signatures = async ammo => {
    const wanted = [...new Set(ammo.map(row => row[3]).filter(kind => !db.signatures[kind]).map(kind => Math.floor(kind / SIGS)))];
    if (wanted.some(i => !sigTable[i])) throw damaged();
    (await reader.read(wanted.map(i => sigTable[i]))).forEach((raw, i) => json(raw).forEach((row, j) => { db.signatures[wanted[i] * SIGS + j] = row; }));
  };

  /** Read a pilot by public key; -1 when the snapshot has no such pilot. */
  async function pilot(key) {
    if (!isKey(key)) return -1;
    const [records] = await Promise.all([stored(key), links()]);
    for (const [found, older] of records) {
      if (text(found.subarray(0, 4)) === 'KSW1') {
        readNames(found);
        const uid = numberOf.get(key);
        if (uid !== undefined) {
          info.forEach(col => { col[uid] = 0; });
          people.set(uid, { history: [], wings: [], ammo: [], records: [], honors: 0 });
          return uid;
        }
      } else if (readPilot(found, older) === numberOf.get(key)) return numberOf.get(key);
    }
    return -1;
  }

  async function history(uid) {
    if (!people.has(uid)) {
      await who([uid]);
      if (await pilot(keys[uid]) !== uid) throw damaged();
    }
    const found = people.get(uid);
    await signatures(found.ammo);
    return found;
  }

  // ---- One match
  const cell = index => once('cell:' + index, async () => {
    const [page_] = await Promise.all([page('cell', Math.floor(index / DIR)), links()]);
    const list = locators(page_, [['ts', 4]]);
    const raw = await one(list.at(index % DIR, root.rec));
    const v = view(raw), [size, n, seats] = [4, 8, 12].map(at => v.getUint32(at, true));
    if (text(raw.subarray(0, 4)) !== 'KSG1') throw damaged();
    const tss = json(raw.subarray(16, 16 + size)), g = columns(GAME, raw, n, 16 + size), s = columns(SEAT, raw, seats, g.at);
    if (s.at !== raw.length) throw damaged();
    const c = g.names, found = new Map();
    let ts = 0, at = 0;
    for (let i = 0; i < n; i++) {
      ts += c.ts[i];
      const row = game(c.hi[i], c.lo[i], ts, c.duration[i], c.map[i], c.flags[i], c.room[i], c.tag[i]);
      if (tss && own(tss, i)) db.tss[row.sid] = tss[i];
      const start = at;
      at += c.size[i];
      found.set(row.sid, { game: row, start, stop: at });
    }
    const rows = (start, stop) => Array.from({ length: stop - start }, (_, j) => {
      const row = s.cols.map(col => col[start + j]);
      row[2] = db.crafts[row[1]][3] + signed(row[2]);
      return row;
    });
    return { ts: list.lead[index % DIR], found, rows };
  });

  async function board(g) {
    const { cells } = await more();
    // Cells are sorted by time; matches that start in the same second may sit in the cell before.
    let p = Math.max(0, lastBelow(cells, x => x <= g.ts));
    let i = p * DIR + lastBelow(locators(await page('cell', p), [['ts', 4]]).lead, x => x <= g.ts);
    for (; i >= 0; i--) {
      const { ts, found, rows } = await cell(i);
      const hit = found.get(g.sid);
      if (hit) {
        const people_ = rows(hit.start, hit.stop);
        await who(people_.map(row => row[0]));
        if (people_.some(row => !keys[row[0]] || !db.crafts[row[1]])) throw damaged();
        return people_;
      }
      if (ts < g.ts) break;
    }
    throw damaged();
  }

  /** Match by replay id; also fills db.tss for tournament matches without a scoreboard. */
  async function sid(id) {
    const hi = parseInt(id.slice(0, 8), 16), lo = parseInt(id.slice(8), 16);
    const { tables } = await more();
    const raw = await page('sid', lo % tables.sid.length);
    const v = view(raw), n = v.getUint32(0, true), size = v.getUint32(4, true);
    const absent = json(raw.subarray(8, 8 + size));
    const { names: c } = columns([['lo', 4], ['hi', 1], ['cell', 3]], raw, n, 8 + size);
    for (let i = lastBelow(c.lo, x => x < lo) + 1; i < n && c.lo[i] === lo; i++) {
      if (catalog.hi[c.hi[i]] === hi) return (await cell(c.cell[i])).found.get(id)?.game;
    }
    if (absent && own(absent, id)) db.tss[id] = absent[id];
    return undefined;
  }

  async function slot(era, index) {
    const { ranks } = await more(), [start, size] = own(ranks, era) || [0, 0];
    if (!(index >= 0 && index < size)) return -1;
    const at = Math.floor(index / SLOTS), raw = await page('slot', start + at);
    const uid = columns([['uid', 3]], raw, Math.min(SLOTS, size - at * SLOTS), 0).cols[0][index % SLOTS];
    (db.ranks[era] ??= {})[index] = uid;
    await who([uid]);
    return uid;
  }

  // ---- Squadrons
  const clans = new Map();
  async function clan(tag) {
    const id = lib.fold(tag);
    if (!id || clans.has(id)) return clans.get(id);
    const { tables } = await more();
    const row = own(json(await page('clan', bucket(id, tables.clan.length))), id);
    if (!row) return undefined;
    const [label, craft, members, ids, nicks, spelled, numbers] = row;
    const nick = nicks.split('\n'), tagged = spelled.split('\n');
    members.forEach((uid, i) => {
      const key = ids.slice(16 * i, 16 * i + 16);
      keys[uid] = key;
      numberOf.set(key, uid);
      names[uid] = nick[i];
      tags[uid] = tagged[i];
      numbers.forEach((col, j) => { info[j][uid] = col[i]; });
    });
    if (craft != null) m.squadrons[label.toLowerCase()] = craft;
    clans.set(id, { tag: label, members });
    return clans.get(id);
  }

  // ---- Search: the same rules, order and totals as searchIndex() in pilot_search.js
  const answers = new Map();
  const span = (fences, q) => {
    const head = q.slice(0, DEPTH);
    const start = Math.max(0, lastBelow(fences, f => f < head));
    return [start, lastBelow(fences, f => f < head || f.startsWith(head))];
  };
  const group = (name, i) => page(name, Math.floor(i / GROUP)).then(raw => ({ rows: json(raw), i: i % GROUP }));
  const listed = ({ rows: [files, offs, lens, hashes], i }, named) =>
    ({ file: named[files[i]], off: offs[i], len: lens[i], hash: base64(hashes).subarray(8 * i, 8 * i + 8) });

  function scan(raw, q, counts, skip, hits, tail) {
    const v = view(raw), n = v.getUint32(0, true), size = v.getUint32(4, true), tails = text(raw.subarray(8, 8 + size)).split('\n');
    const { names: c, at } = columns([['shared', 1], ['head', 1], ['uid', 3]], raw, n, 8 + size);
    const count = columns([['n', 2]], counts || raw, n, counts ? 0 : at).cols[0];
    if (tails.length !== n) throw damaged();
    let now = '';
    for (let i = 0; i < n; i++) {
      now = now.slice(0, c.shared[i]) + tails[i];
      if (!now.startsWith(q) || skip?.has(c.uid[i])) continue;
      tail?.(c.uid[i], now, c.head[i], count[i]);
      const level = c.head[i] ? (now.length === q.length ? 5 : 3) : 2, old = hits.get(c.uid[i]);
      if (!old) hits.set(c.uid[i], [level, count[i]]);
      else if (old[0] < level) old[0] = level;
    }
  }

  async function match(q, tail) {
    const data = await more(), hits = new Map();
    const from = lastBelow(data.fences, f => f < q) + 1;
    if (/^[a-z]$/.test(q) || (data.fences[from]?.startsWith(q) && data.fences[from + 1]?.startsWith(q))) {
      const row = own(json(await page('hot', bucket(q, data.tables.hot.length))), q);
      if (row) row[1].forEach((uid, i) => hits.set(uid, [Number(row[3][i]), row[2][i]]));
      if (row && tail) row[4].split('\n').forEach((name, i) => tail(row[1][i], name, 2, row[2][i]));
      return { hits, total: row ? row[0] : 0, partial: true };
    }
    const wants = [], jobs = [];
    const plan = async ([start, stop], fresh) => {
      const list = [];
      for (let i = start; i <= stop; i++) list.push(i);
      await Promise.all(list.map(async i => {
        if (fresh) {
          const at = wants.push(listed(await group('newdir', i), data.new)) - 1;
          jobs.push(parts => scan(parts[at], q, null, null, hits, tail));
        } else {
          const [body, count] = await Promise.all([group('find', i), group('countdir', i)]);
          const at = wants.push(listed(body, data.text), listed(count, data.count)) - 2;
          jobs.push(parts => scan(parts[at], q, parts[at + 1], masked, hits, tail));
        }
      }));
    };
    const masked = new Set(data.masked);
    await Promise.all([data.fences.length && plan(span(data.fences, q)), data.fresh.length && plan(span(data.fresh, q), true)]);
    const parts = await reader.read(wants);
    jobs.forEach(job => job(parts));
    return { hits, total: hits.size, partial: false };
  }

  async function answer(raw) {
    const { q, tag } = lib.parseQuery(raw);
    if (!q) return { list: [], squadrons: [], total: 0 };
    const squads = tag && tag.length <= 8
      ? more().then(({ tables }) => page('tag', bucket(tag, tables.tag.length))).then(raw_ => own(json(raw_), tag) || []) : [];
    const [found, rows] = await Promise.all([match(q), squads]);
    const { hits, partial } = found;
    let { total } = found;
    const lead = [];
    for (const [, , score, uids, counts] of rows.slice(0, 3)) {
      if (partial && q !== tag) await who(uids, true);
      uids.forEach((uid, i) => {
        const level = score === 3 ? 4 : 1, old = hits.get(uid);
        if (old) {
          old[0] = Math.max(old[0], level);
        } else if (partial && q === tag && level === 1) {
          return; // it matches by its tag, below the first 200
        } else {
          hits.set(uid, [level, counts[i]]);
          if (!partial) total++;
          else if (q !== tag && ![names[uid], '[' + tags[uid] + '] ' + names[uid], ...(aliases[uid] || [])].some(x => lib.fold(x).includes(q))) total++;
        }
        if (!lead.includes(uid)) lead.push(uid);
      });
    }
    const place = new Map(lead.map((uid, i) => [uid, i - lead.length]));
    const list = [...hits].sort(([a, [qa, na]], [b, [qb, nb]]) => qb - qa || nb - na || (place.get(a) ?? a) - (place.get(b) ?? b)).slice(0, 200);
    for (const [uid, [, count]] of list) info[0][uid] = count;
    return { list: list.map(([uid]) => uid), squadrons: rows.map(([label, size]) => ({ tag: label, members: { length: size } })), total };
  }

  const query = async (raw, depth = 10) => {
    const id = String(raw ?? '');
    if (!answers.has(id)) {
      const task = answer(id);
      answers.set(id, { task });
      try { answers.set(id, { task, done: await task }); } catch (err) { answers.delete(id); throw err; }
      if (answers.size > 60) answers.delete(answers.keys().next().value);
    }
    const { list } = await answers.get(id).task;
    await who(list.slice(0, depth), true);
  };

  const dir = {
    keys, names, tags, aliases, info, clans, m, db, avatars: root.avatars,
    top: root.top.map(([uid, key, label, ...numbers]) => {
      learn(uid, key, label);
      numbers.forEach((value, i) => { info[i][uid] = value; });
      return uid;
    }),
    siteMissiles: Object.fromEntries(Object.entries(stats.missiles).map(([era, list]) =>
      [era, list.map(([all, by]) => ({ all, by: new Map(Object.entries(by)) }))])),
    history,
    board,
    search(raw, limit = 10) {
      const done = answers.get(String(raw ?? ''))?.done;
      if (!done) return { pilots: [], squadrons: [], total: 0 };
      return { pilots: done.list.filter(known).slice(0, limit), squadrons: done.squadrons, total: done.total };
    },
    // Each view states what it is about to show; the calls resolve once that data is in dir / db.
    need: {
      query,
      /** Fetch the search index before the first letter is typed. */
      search: () => more().then(() => {}),
      pilot: key => (numberOf.has(key) && people.has(numberOf.get(key)) ? Promise.resolve(numberOf.get(key)) : pilot(key)),
      names: who,
      known: uids => uids.every(known),
      clan,
      sid,
      slot,
      /**
       * Pilots spelled like q, which matches nobody. A shard shows each label from the shared piece on; that
       * part is compared with the same part of q, and only the best few names are read in full.
       */
      async near(q, pieces, distance) {
        // Two rankings: a label known from its first letter has its true distance; for the others only the
        // part after the shared piece is known, and many unrelated names end alike.
        const best = [new Map(), new Map()];
        await Promise.all(pieces.map(piece => {
          const at = q.indexOf(piece), rest = q.slice(at), seen = new Map();
          return match(piece, (uid, label, head, count) => {
            // head: 0 = more letters before it, 1 = the label starts here, 2 = a whole nickname
            if (Math.abs(label.length - (head === 2 ? q : rest).length) > q.length / 2 + 1) return;
            const memo = (head === 2 ? '' : head + '|') + label;
            let score = seen.get(memo);
            if (score === undefined) {
              score = head ? distance(q, label) : distance(rest, label) + at / 4;
              seen.set(memo, score);
            }
            const list = best[head ? 0 : 1], old = list.get(uid);
            if (!old || score < old[0]) list.set(uid, [score, count]);
          });
        }));
        const list = best.flatMap((map, i) => [...map].sort((a, b) => a[1][0] - b[1][0] || b[1][1] - a[1][1]).slice(0, i ? 40 : 12));
        for (const [uid, [, count]] of list) info[0][uid] = count;
        const uids = [...new Set(list.map(([uid]) => uid))];
        await who(uids, true);
        return uids;
      },
    },
  };
  return dir;
}
