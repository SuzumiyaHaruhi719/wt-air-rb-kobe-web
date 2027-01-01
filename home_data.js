'use strict';
/* Small precomputed files behind the home page and the rankings (sync/home_results.py writes them).
   home_root.json names every file and holds the offset, length and hash of the first blocks; those blocks hold
   the same for the rest. Each view reads only the blocks it shows and checks every one before decoding it.
   kobe_engine.js runs its own formulas on the counts and falls back to the full snapshot without these files. */
(function (factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof window !== 'undefined') window.KobeHomeData = api;
})(function () {
  const DATA_BASE = /^https:\/\/raw\.githubusercontent\.com\/[\w.-]+\/[\w.-]+\/[\w.-]+\/$/;
  const FILE = /^home_[a-z]+_[a-f0-9]{16}\.bin$/;
  const WINDOWS = ['1d', '7d', '30d', 'all'], PAGE = 25;
  const CARD = [1, 1, 2, 3, 3, 3, 3, 3, 3, 3, 3, 5];   // CARD_SPEC: band, BR, aircraft and the nine sums
  const HALL = [4, 4, 4, 4, 1, 1, 4, 1, 1, 1, 1, 2, 2, 2, 2, 2, 4, 4, 2, 2, 2, 2, 2, 2];   // HALL_SPEC
  const text = raw => new TextDecoder('utf-8', { fatal: true }).decode(raw);
  const json = raw => JSON.parse(text(raw));
  const tag = raw => String.fromCharCode(raw[0], raw[1], raw[2], raw[3]);
  const words = (raw, n) => { const v = new DataView(raw.buffer, raw.byteOffset); return Array.from({ length: n }, (_, i) => v.getUint32(4 + 4 * i, true)); };
  // home 'stale': the files moved on, read the root again. 'off': unusable here, the engine reads the full snapshot.
  const problem = (home, message) => Object.assign(new Error(message), { home });
  const damaged = () => problem('stale', '数据校验失败，请刷新后重试');

  function fixed(widths, raw, n, at) {
    if (at + n * widths.reduce((a, b) => a + b, 0) > raw.length) throw damaged();
    const cols = widths.map(width => {
      const col = width > 4 ? new Float64Array(n) : new Uint32Array(n);
      for (let j = 0, f = 1; j < width; j++, f *= 256) for (let i = 0; i < n; i++) col[i] += raw[at++] * f;
      return col;
    });
    return { cols, at };
  }
  /** planes() of the generator: one width per column, then the columns. */
  const planes = (raw, at, count, n) => fixed(Array.from(raw.subarray(at, at + count)), raw, n, at + count);

  // ---- Verified ranges ----
  const CACHE = 'kobe-home-v1', CACHE_LIMIT = 400;
  let opened = null, trimmed = false;
  const cache = () => (opened ??= globalThis.caches?.open ? caches.open(CACHE).catch(() => null) : Promise.resolve(null));
  const cacheKey = hash => new URL('./__kobe_home__/' + hash, location.href).href;
  async function keep(store, hash, raw) {
    await store.put(cacheKey(hash), new Response(raw));
    if (trimmed) return;
    trimmed = true;
    const keys = await store.keys();
    if (keys.length > CACHE_LIMIT) await Promise.all(keys.slice(0, keys.length - CACHE_LIMIT / 2).map(k => store.delete(k)));
  }
  async function check(raw, hash) {
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', raw));
    return Array.from(digest.subarray(0, 8), x => x.toString(16).padStart(2, '0')).join('') === hash;
  }
  const inflate = async raw => new Uint8Array(await new Response(
    new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer());

  async function download(url, init) {
    const net = globalThis.KobeSiteChrome?.net;
    try {
      if (net?.fetchBytes) return new Uint8Array(await net.fetchBytes(url, { init }));
      const res = await fetch(url, init);
      if (!res.ok) throw new Error('数据下载失败 (' + res.status + ')');
      return new Uint8Array(await res.arrayBuffer());
    } catch (err) {
      const status = Number(/\((\d{3})\)/.exec(err?.message || '')?.[1] || 0);
      if (status === 404 || status === 416) throw problem('stale', '数据已更新，请刷新后重试');
      if (status) throw problem('off', '数据分片暂不可用 · ' + status);
      // A browser that asks permission for the Range header is refused by the data host. If the same file
      // answers without it, the network is fine and only ranges are out of reach.
      if (/^https:/.test(url)) {
        const stop = new AbortController();
        const plain = await fetch(url, { signal: stop.signal, cache: 'no-store' }).then(r => r.ok, () => false);
        stop.abort();
        if (plain) throw problem('off', '当前浏览器不能分段读取数据');
      }
      throw err;
    }
  }

  class Reader {
    constructor(root) {
      this.files = root.files;
      this.base = DATA_BASE.test(root.data_base) ? root.data_base : './';
      this.memo = new Map();
      this.queue = [];
    }

    /** One block. Blocks asked for in the same moment that lie next to each other travel in one request. */
    read(loc) {
      const hash = loc[3];
      let task = this.memo.get(hash);
      if (!task) {
        task = new Promise((done, fail) => {
          if (!this.queue.length) Promise.resolve().then(() => this.flush());
          this.queue.push({ loc, done, fail });
        });
        this.memo.set(hash, task);
        task.catch(() => { if (this.memo.get(hash) === task) this.memo.delete(hash); });
        if (this.memo.size > 500) this.memo.delete(this.memo.keys().next().value);
      }
      return task;
    }

    async flush() {
      const asked = this.queue.splice(0), store = await cache(), missing = [];
      await Promise.all(asked.map(async item => {
        const [file, , len, hash] = item.loc;
        if (!FILE.test(this.files[file]?.[0]) || !(len > 0) || !/^[a-f0-9]{16}$/.test(hash)) return item.fail(damaged());
        try {
          const hit = await store?.match(cacheKey(hash));
          if (hit) {
            const raw = new Uint8Array(await hit.arrayBuffer());
            if (raw.length === len && await check(raw, hash)) return item.done(await inflate(raw));
          }
        } catch {}
        missing.push(item);
      }));
      missing.sort((a, b) => a.loc[0] - b.loc[0] || a.loc[1] - b.loc[1]);
      const runs = [];
      for (const item of missing) {
        const [file, off, len] = item.loc, last = runs.at(-1);
        if (last && last.file === file && off - last.end <= 2048 && off + len - last.start <= 1000000) {
          last.end = Math.max(last.end, off + len);
          last.items.push(item);
        } else runs.push({ file, start: off, end: off + len, items: [item] });
      }
      await Promise.all(runs.map(async ({ file, start, end, items }) => {
        try {
          const [name, size] = this.files[file];
          const body = await download(this.base + name, { cache: 'no-store', headers: { Range: 'bytes=' + start + '-' + (end - 1) } });
          // A server may ignore the range and send the whole file.
          const from = body.length === end - start ? start : body.length === size ? 0 : NaN;
          await Promise.all(items.map(async ({ loc: [, off, len, hash], done }) => {
            const raw = body.slice(off - from, off - from + len);
            if (raw.length !== len || !await check(raw, hash)) throw damaged();
            done(await inflate(raw));
            if (store) keep(store, hash, raw).catch(() => {});
          }));
        } catch (err) { items.forEach(item => item.fail(err)); }
      }));
    }
  }

  // ---- Home page ----
  function readProfile(raw, k) {
    if (tag(raw) !== 'KHP1') throw damaged();
    const [C, groups, members, kinds, ...sizes] = words(raw, 6);
    let { cols, at } = planes(raw, 28, 25, C);
    const [line, kind, times, half, n, sessions, squares, ...sums] = cols;
    const net = new Uint8Array(C * 8);
    for (let j = 0; j < 8; j++) for (let i = 0; i < C; i++) net[i * 8 + j] = raw[at++];
    const view = new DataView(net.buffer);
    sums.splice(12, 0, Float64Array.from({ length: C }, (_, i) => view.getFloat64(i * 8, true)));
    let weight, size, together;
    ({ cols: [weight, size], at } = planes(raw, at, 2, groups));
    ({ cols: [together], at } = planes(raw, at, 1, members));
    const usual = [];
    for (let i = 0; i < kinds; i++) {
      const part = planes(raw, at, 8, sizes[i]);
      usual.push(part.cols);
      at = part.at;
    }
    if (at !== raw.length) throw damaged();
    const pk = Uint8Array.from(line, x => k[x]);
    const hourOf = [t => t % 24, t => (((t % 24) - 5 + Math.trunc(t / 24)) % 24 + 24) % 24];
    const places = usual.map((_, i) => {
      const map = new Map();
      for (let c = 0; c < C; c++) map.set((line[c] * 3 + kind[c]) * 24 + hourOf[i](times[c]), c);
      return map;
    });
    return {
      C, line, kind, half, times, k: pk, n: Float64Array.from(n), metrics: sums.map(col => Float64Array.from(col)),
      /** Same totals as counting each squad: only squads that met in one match need a correction. */
      *clusters(keys, selected, length) {
        const sess = new Float64Array(length), sq = new Float64Array(length);
        for (let c = 0; c < C; c++) if (selected[c]) {
          sess[keys[c]] += pk[c] > 1 ? n[c] : sessions[c];
          sq[keys[c]] += pk[c] > 1 ? n[c] : squares[c];
        }
        for (let g = 0, i = 0; g < groups; g++) {
          const seen = new Map();
          for (const stop = i + size[g]; i < stop; i++) if (selected[together[i]]) {
            const label = keys[together[i]];
            seen.set(label, (seen.get(label) || 0) + 1);
          }
          for (const [label, f] of seen) {
            sess[label] -= weight[g] * (f - 1);
            sq[label] += weight[g] * f * (f - 1);
          }
        }
        return [sess, sq];
      },
      /** [label, count, code] of the most frequent exact squads, from which buildRecipes() keeps the best. */
      *recipes(codes, eligible, zone) {
        const i = zone === 'America/New_York' && usual[1] ? 1 : 0, [l, s, h, count, ...seats] = usual[i];
        for (let j = 0; j < l.length; j++) {
          const c = places[i].get((l[j] * 3 + s[j]) * 24 + h[j]);
          if (eligible[c]) yield [codes[c], count[j], seats[0][j] + 2048 * (seats[1][j] + 2048 * (seats[2][j] + 2048 * seats[3][j]))];
        }
      },
    };
  }

  const makeEngine = lib => class extends lib.LocalEngine {
    constructor(data, reader, { ranks, first }) {
      super(data);
      Object.assign(this, { reader, ranks, first, decoded: new Map() });
      this.calibrated = [new Map(), new Map()];
    }
    async profile(loc) {
      if (!this.decoded.has(loc[3])) {
        const task = this.reader.read(loc).then(raw => readProfile(raw, this.data.k));
        this.decoded.set(loc[3], task);
        task.catch(() => this.decoded.delete(loc[3]));
        if (this.decoded.size > 120) this.decoded.delete(this.decoded.keys().next().value);
      }
      return this.decoded.get(loc[3]);
    }
    /** Read what query() will ask for. Wrong parameters are left for query() to report. */
    async prepare(mode, p) {
      const d = this.data, avoid = mode === 'avoid', name = p.vehicle || 'f_15ex', any = name === 'any' && !avoid;
      const ready = { hourly: Number((p.hour ?? 'all') !== 'all'), profiles: new Map(), risks: new Map() };
      if (!any && !d.vehicles[name]) return ready;
      const rank = Number(any ? p.rank ?? d.maxCeiling : p.rank || Math.max(...d.vehicles[name].tiers));
      const squad = avoid ? Number(p.s ?? rank) : rank, pages = this.ranks[squad];
      if (!pages) return ready;
      const wants = [[0, squad], ...(any ? [] : [[d.names[name], rank]])];
      const target = p.target || 'any15', all = target === 'any15' || (p.target_rank || 'all') === 'all', f = this.first;
      // The first view needs no index: the root names its blocks.
      const direct = f && !ready.hourly && name === f.craft && rank === d.maxCeiling && squad === rank && (!avoid || (target === f.target && all));
      const index = avoid && !direct && this.reader.read(pages[ready.hourly ? 2 : 1]);
      if (index) index.catch(() => {}); // awaited below; travels with the list
      const list = direct ? wants.map((x, i) => [...x, f.day[i]]) : json(await this.reader.read(pages[0]));
      const at = wants.map(([cid, r]) => list.findIndex(x => x[0] === cid && x[1] === r)).filter(i => i >= 0);
      const jobs = at.map(async i => {
        const [cid, r, day, hour] = list[i];
        ready.profiles.set(cid + '_' + r, await this.profile(ready.hourly ? hour : day));
      });
      if (avoid) {
        const number = d.targets.get(target + '_' + (all ? 0 : Number(p.target_rank))) ?? d.targets.get(target + '_0');
        if (number !== undefined) jobs.push((async () => {
          const risks = direct ? f.risk : json(await index);
          await Promise.all(at.map(async i => {
            const [cid, r, day, hour] = list[i], [step, blocks] = risks[i], block = Math.floor(number / step);
            const [raw, profile] = await Promise.all([this.reader.read(direct ? blocks : blocks[block]), this.profile(ready.hourly ? hour : day)]);
            const C = profile.C, size = Math.min(step, d.targets.size - block * step) * 3 * C, { cols: [flat], at: end } = planes(raw, 0, 1, size);
            if (end !== raw.length) throw damaged();
            const from = (number % step) * 3 * C;
            ready.risks.set(cid + '_' + r, [0, 1, 2].map(j => Float64Array.from(flat.subarray(from + j * C, from + (j + 1) * C))));
          }));
        })());
      }
      await Promise.all(jobs);
      return ready;
    }
    async ask(mode, params) {
      const ready = await this.prepare(mode, params);
      // The page draws frames while a question is answered: each one keeps its own blocks.
      return Object.assign(Object.create(this), { ready, calCache: this.calibrated[ready.hourly] }).querySliced(mode, params);
    }
    // The steps of LocalEngine that count seats, answered from the blocks.
    *profileSteps(squad, cid, rank) { return this.ready.profiles.get(cid + '_' + rank) || null; }
    *riskSteps(squad, cid, rank) { return this.ready.risks.get(cid + '_' + rank); }
  };

  // ---- Rankings ----
  class Rankings {
    constructor(lib, reader, root) {
      Object.assign(this, { lib, reader, root, cores: new Map(), orders: new Map() });
    }
    json(loc) { return this.reader.read(loc).then(json); }

    core(era) {
      if (!this.cores.has(era)) {
        const task = this.json(this.root.eras[era].core).then(({ asof, crafts, table }) => {
          if (asof !== this.root.asof) throw damaged();
          const cubes = this.root.eras[era].cubes;
          table.missiles = Array(4).fill(null);
          table.periodMissiles = cubes.slice(1).map(() => Array(4).fill(null));
          table.pairMax = [];
          table.loadGame = row => this.game(era, crafts, { id: row[12], tag: table.recordTags[row[12]] || 0, ts: row[11], map: row[10], name: row[5], craft: crafts[row[6]] });
          return { asof, crafts, eras: { [era]: table } };
        });
        this.cores.set(era, task);
        task.catch(() => this.cores.delete(era));
      }
      return this.cores.get(era);
    }

    async query(p, main) {
      const era = String(p.era || '263'), board = p.board || 'aircraft', at = this.root.eras[era];
      if (!at) throw new Error('无效排行榜参数');
      const data = await this.core(era), table = data.eras[era];
      const periods = table.periods || [], window = WINDOWS.indexOf(p.window || 'all');
      const choice = p.period === 'latest' ? periods.at(-1)?.since ?? 'all' : p.period ?? 'all', compare = choice === 'compare' && board === 'aircraft';
      const period = choice === 'all' || compare ? null : periods.findIndex(x => String(x.since) === String(choice));
      const lo = Number(p.lo ?? 0), hi = Number(p.hi ?? 45);
      let ready = null;
      if (window >= 0 && period !== -1 && lo >= 0 && hi <= 45 && lo <= hi) {
        const filter = { window, period, lo, hi, limits: [era, window, period, lo, hi].join() };
        if (board === 'aircraft' || board === 'missiles') {
          const cube = period === null ? table.missiles : table.periodMissiles[period];
          await Promise.all([
            (async () => { if (!table.most) { const list = await this.json(at.most); table.pairMax = list; table.most = true; } })(),
            (async () => { if (!compare) cube[window] ??= await this.json(at.cubes[period === null ? 0 : period + 1][window]); })(),
          ]);
        } else if (board === 'players') ready = await this.players(era, table, filter, p);
        else if (['pvp', 'ai', 'launches'].includes(board)) ready = await this.hall(era, data.crafts, filter, board, p);
      }
      return this.lib.queryCombat(data, p, main, ready);
    }

    // Players: finished first pages for the usual orders, otherwise the columns the order needs.
    async players(era, table, { window, period, lo, hi, limits }, p) {
      const at = await this.json(this.root.eras[era].players), set = at.sets[period === null ? 0 : period + 1];
      const sort = p.sort || 'kd', robust = (p.style || 'robust') === 'robust', minimum = p.minimum ?? '1', asc = p.direction === 'asc';
      const columns = { kd: [1, 2], kr: [1, 0], pvp: [1, 3], wr: [4, 5], n: [0, 0], fire: [6, 0], evade: [7, 0], alive: [8, 0] }[sort];
      if (!columns) return null; // queryCombat() names the wrong parameter
      const named = this.lib.buildCombatFilter('players', p.q, null, false);
      const full = window === 3 && lo <= at.ranks[0] && hi >= at.ranks[1];
      const focus = /^\d+@0$/.test(p.focus || '') ? Number(p.focus.slice(0, -2)) : -1;
      const include = r => (r[0] & 3) <= window && r[1] >= lo && r[1] <= hi && (period === null || r[0] >>> 2 === period);
      const seat = Array(9).fill(0);
      for (const r of table.aircraft) if (include(r)) for (let k = 0; k < 9; k++) seat[k] += r[3 + k];
      const finish = (cards, threshold, total, page) => ({ threshold, total, page, rows: cards.map(([key, name, detail]) => {
        const v = Array(9).fill(0);
        for (const r of detail) if (include(r)) for (let k = 0; k < 9; k++) v[k] += r[3 + k];
        return { id: String(key), name, v, rank: 0, cls: '', score: this.lib.combatScore(v, seat, sort, robust, false), detail };
      }) });
      const fit = total => Math.max(0, Math.min(+p.page || 0, Math.floor((total - 1) / PAGE)));
      const ready = !asc && !named && (full ? set.ready[minimum] : window === 3 && minimum === 'auto' && set.ready[lo + '-' + hi]);
      if (ready) {
        const [threshold, total, orders] = ready, blocks = orders[sort + (robust ? '.robust' : '.raw')] || orders[sort + '.robust'];
        const pages = focus >= 0 ? blocks.map((_, i) => i) : [fit(total)];
        if (!total) return finish([], threshold, 0, 0);
        for (const page of pages) {
          if (!blocks[page]) break;
          const cards = this.cards(await this.reader.read(blocks[page]));
          if (focus < 0 || cards.some(c => c[0] === focus)) return finish(cards, threshold, total, page);
        }
      }
      const { order, threshold } = await this.order(at, set, { window, period, lo, hi, limits }, { full, columns, sort, robust, minimum, asc, named, q: named ? p.q : '', seat });
      const total = order.length, found = focus < 0 ? -1 : order.indexOf(focus);
      const page = found < 0 ? fit(total) : Math.floor(found / PAGE), ids = Array.from(order.subarray(page * PAGE, (page + 1) * PAGE));
      const pages = await Promise.all(ids.map(i => this.json(at.cards[Math.floor(i / at.card / at.page)])));
      const blocks = await Promise.all(ids.map((i, j) => this.reader.read(pages[j][Math.floor(i / at.card) % at.page])));
      return finish(ids.map((i, j) => this.cards(blocks[j])[i % at.card]), threshold, total, page);
    }

    cards(raw) {
      if (tag(raw) !== 'KHC1') throw damaged();
      const [n, rows, size] = words(raw, 3), names = json(raw.subarray(16, 16 + size));
      const { cols: [ids, counts], at } = planes(raw, 16 + size, 2, n), { cols, at: end } = fixed(CARD, raw, rows, at);
      if (end !== raw.length) throw damaged();
      let from = 0;
      return names.map((name, i) => [ids[i], name, Array.from({ length: counts[i] }, () => { const j = from++; return cols.map(col => col[j]); })]);
    }

    /** Player numbers in display order. The same order serves every page of a filter. */
    async order(at, set, { window, period, lo, hi, limits }, { full, columns, sort, robust, minimum, asc, named, q, seat }) {
      const id = [limits, sort, robust, minimum, asc, q].join();
      if (this.orders.has(id)) return this.orders.get(id);
      const [num, den] = columns, need = [...new Set([0, num, den])], tiers = full ? set.tiers : at.people;
      const index = new Map(), sums = need.map(() => []), done = new Set(), ids = [];
      const column = async (loc, n, count = 1) => planes(await this.reader.read(loc), 0, count, n).cols;
      const load = least => Promise.all(tiers.map(async ([n, most, rows, locs], t) => {
        if (most < least || done.has(t)) return;
        done.add(t);
        const [[gap], ...parts] = await Promise.all([column(locs[0], n), ...(full ? need.map(k => column(locs[1 + k], n))
          : [column(locs[2], n), column(locs[3], rows, 2), ...need.map(k => column(locs[4 + k], rows))])]);
        let who = -1;
        const numbers = Array.from(gap, x => (who += x + 1));
        if (full) { for (let i = 0; i < n; i++) { ids.push(numbers[i]); need.forEach((_, j) => sums[j].push(parts[j][0][i])); } return; }
        const [[count], [band, rank], ...cols] = parts;
        for (let i = 0, r = 0; i < n; i++) {
          const v = need.map(() => 0);
          for (const stop = r + count[i]; r < stop; r++) {
            if ((band[r] & 3) > window || (period !== null && band[r] >>> 2 !== period) || rank[r] < lo || rank[r] > hi) continue;
            for (let j = 0; j < v.length; j++) v[j] += cols[j][0][r];
          }
          if (v[0]) { ids.push(numbers[i]); v.forEach((x, j) => sums[j].push(x)); }
        }
      }));
      let threshold = Math.max(1, +minimum);
      if (minimum === 'auto') {
        const base = [8, 15, 25, 30][window];
        await load(base);
        const peak = sums[0].reduce((a, b) => Math.max(a, b), 0);
        // Players in the tiers that were not read have fewer sorties than the base.
        threshold = peak >= base ? base : null;
        if (threshold === null) { await load(5); threshold = Math.max(5, Math.min(base, sums[0].reduce((a, b) => Math.max(a, b), 0))); }
      } else await load(threshold);
      if (named) await Promise.all(at.people.map(async ([n, most, , locs]) => {
        if (most < threshold) return;
        const [[gap], names] = await Promise.all([column(locs[0], n), this.json(locs[1])]);
        let who = -1;
        gap.forEach((x, i) => { who += x + 1; if (named(names[i])) index.set(who, true); });
      }));
      const n = sums[0], u = sums[need.indexOf(num)], v = sums[need.indexOf(den)], score = new Float64Array(ids.length), pick = [];
      const prior = 20 * seat[1] / Math.max(1, seat[den]);
      for (let i = 0; i < ids.length; i++) {
        if (n[i] < threshold || (named && !index.has(ids[i]))) continue;
        score[i] = sort === 'n' ? n[i] : sort === 'wr' ? (robust ? this.lib.lowerBound(u[i], u[i] + v[i]) : u[i] / Math.max(1, u[i] + v[i]))
          : robust && num === 1 ? (u[i] + prior) / (v[i] + 20) : u[i] / Math.max(1, v[i]);
        pick.push(i);
      }
      const order = Uint32Array.from(Uint32Array.from(pick).sort((a, b) => (asc ? score[a] - score[b] : score[b] - score[a]) || n[b] - n[a] || ids[a] - ids[b]), i => ids[i]);
      const result = { order, threshold };
      this.orders.set(id, result);
      if (this.orders.size > 6) this.orders.delete(this.orders.keys().next().value);
      return result;
    }

    // Single matches: a filter page tells which rows stay, then only the blocks with those rows are read.
    async hall(era, crafts, { window, period, lo, hi }, board, p) {
      const at = await this.json(this.root.eras[era].hall), whole = board === 'launches', list = at.boards[whole ? 2 : Number(board === 'ai')];
      const total = Math.min(at.limit, list.amounts.reduce((sum, [when, age, rank, n]) =>
        sum + (age <= window && rank >= lo && rank <= hi && (period === null || when === period) ? n : 0), 0));
      const last = Math.max(0, Math.floor((total - 1) / PAGE)), asked = total ? Math.max(0, Math.min(Math.trunc(Number(p.page) || 0), last)) : 0;
      const kept = [], pages = [];
      let next = 0, batch = 1;
      const reach = async stop => {
        while (kept.length < stop && next < list.pages.length) {
          const raws = await Promise.all(list.pages.slice(next, next + batch).map(loc => this.reader.read(loc)));
          for (const raw of raws) {
            if (tag(raw) !== 'KHF1') throw damaged();
            const [n, size] = words(raw, 2), { cols: [rank, age, when] } = planes(raw, 12 + size, 3, n), base = next * at.page;
            pages[next++] = json(raw.subarray(12, 12 + size));
            for (let i = 0; i < n; i++) if (age[i] <= window && rank[i] >= lo && rank[i] <= hi && (period === null || when[i] === period)) kept.push(base + i);
          }
          batch = Math.min(8, batch * 2);
        }
      };
      const show = async page => {
        await reach(Math.min(total, (page + 1) * PAGE));
        return Promise.all(kept.slice(page * PAGE, Math.min(total, (page + 1) * PAGE)).map(async i => {
          const raw = await this.reader.read(pages[Math.floor(i / at.page)][Math.floor(i % at.page / at.block)]);
          return this.match(era, raw, i % at.block, whole);
        }));
      };
      // An opened match can move a little when a new snapshot arrives.
      const near = p.focus ? [0, 1, -1, 2, -2].map(x => asked + x).filter(x => x >= 0 && x <= last) : [];
      for (const page of near) {
        const rows = await show(page);
        if (rows.some(r => r.id + '@' + r.index === p.focus)) return { rows, page, total };
      }
      return { rows: await show(asked), page: asked, total };
    }

    match(era, raw, i, whole) {
      if (tag(raw) !== 'KHH1') throw damaged();
      const [n, size] = words(raw, 2), [names, maps, crafts] = json(raw.subarray(12, 12 + size));
      const { cols, at } = fixed(HALL, raw, n, 12 + size);
      if (at !== raw.length) throw damaged();
      const [high, low, ts, duration, winner, room, link, index, seats, ...p] = cols.map(col => col[i]);
      const id = [high, low].map(x => x.toString(16).padStart(8, '0')).join(''), players = new Array(seats);
      players[index] = [names[i], crafts[i], ...p.slice(0, 11)];
      const row = { id, index, ts, duration, map: maps[i], winner, players, rank: whole ? room : p[0], tag: link };
      if (whole) Object.assign(row, { total_launches: p[11], total_kills: p[12], team_launches: p.slice(13) });
      row.loadPlayers = async () => {
        row.players = (await this.lib.board(era, { id, seats, index, player: players[index] })).players;
        delete row.loadPlayers;
        return row;
      };
      return row;
    }

    /** The match behind a distance record. */
    async game(era, crafts, { id, tag: link, ts, map, name, craft }) {
      const { players, duration, winner } = await this.lib.board(era, { id });
      // The per-pilot files write a squadron tag without its ornaments: compare the nickname, show the record's spelling.
      const nick = label => label.replace(/^\[[^\]]+\]\s*/, ''), found = players.findIndex(x => nick(x[0]) === nick(name) && x[1] === craft);
      if (found >= 0) players[found][0] = name;
      const index = Math.max(0, found);
      return { id, index, ts, duration, map, winner, players, rank: players[index][2], tag: link };
    }
  }

  /** [root, reader], or null when the files are not published or cannot be used here. */
  async function readRoot() {
    if (!globalThis.crypto?.subtle || typeof DecompressionStream === 'undefined') return null;
    let root;
    try {
      const raw = await globalThis.KOBE_HOME_ROOT; // index.html asks for it first
      globalThis.KOBE_HOME_ROOT = null;
      root = json(raw ? new Uint8Array(raw) : await download('./home_root.json?t=' + Date.now(), { cache: 'no-store' }));
    } catch (err) {
      if (err?.kobeNetwork) throw err;
      return null;
    }
    if (root?.format !== 'KHR' || root.version !== 1 || !root.meta?.generation || !Array.isArray(root.files)) return null;
    return [root, new Reader(root)];
  }

  // On the live site the first blocks are on their way before the other scripts have arrived.
  let early = null;
  if (typeof window !== 'undefined' && (window.KOBE_FORCE_STATIC || !/^(127\.0\.0\.1|localhost)$/.test(location.hostname))) {
    early = readRoot();
    early.then(found => {
      if (!found) return;
      const [root, reader] = found, view = /^#(avoid|combat|data)/.exec(location.hash)?.[1], top = root.roster.ranks[root.meta.cap];
      const era = view === 'combat' && root.combat?.eras['263'];
      const pool = new URLSearchParams(location.search).get('br_pool');
      if (pool && root.pools?.[pool]) return reader.read(root.pools[pool]).catch(() => {});
      const first = /^(#(kobe|avoid))?$/.test(location.hash) && root.roster.first;
      const shown = first ? [...first.day, ...(view === 'avoid' ? first.risk.map(x => x[1]) : [])] : era ? [era.core] : top ? top.slice(0, view === 'avoid' ? 2 : 1) : [];
      [root.config, root.roster.lines, ...shown].forEach(loc => reader.read(loc).catch(() => {}));
    }).catch(() => {});
  }

  /** lib: the formulas of kobe_engine.js. pool: an older BR pool, or nothing. Resolves null like readRoot(). */
  async function open(lib, pool) {
    const first = early;
    early = null;
    const found = await (first || readRoot());
    if (!found) return null;
    const [main, files] = found;
    let root = main, reader = files;
    if (pool && pool !== main.meta.br_pool) { // it has files of its own; the rankings are the same for every pool
      if (!main.pools?.[pool]) return null;
      const old = json(await files.read(main.pools[pool])), now = main.meta;
      root = { ...old, meta: { ...old.meta, br_pools: now.br_pools, generation: now.generation, dataset_generation: now.dataset_generation,
        checked: now.checked, synced: now.synced, wtcb_exe_bytes: now.wtcb_exe_bytes } };
      reader = new Reader({ files: old.files, data_base: main.data_base });
    }
    let engine = null;
    const start = () => {
      if (!engine) {
        engine = (async () => {
          const [config, lines] = (await Promise.all([reader.read(root.config), reader.read(root.roster.lines)])).map(json);
          config.meta = { ...root.meta };
          const data = {
            ...lib.lineTables(lines.members.flat()), config, vehicles: Object.assign(Object.create(null), Object.fromEntries(config.vehicles.map(v => [v.id, v]))),
            names: lines.names, trees: Object.fromEntries(Object.entries(lines.names).map(([id, cid]) => [cid, lines.trees[id]])),
            targets: new Map(lines.targets.map(([name, rank], i) => [name + '_' + rank, i])),
            maxCeiling: lines.cap, population: lines.population, ranksByCid: new Map(Object.entries(lines.ranks).map(([id, counts]) => [lines.names[id], counts])),
          };
          return new (makeEngine(lib))(data, reader, root.roster);
        })();
        engine.catch(() => { engine = null; });
      }
      return engine;
    };
    const rankings = main.combat && new Rankings(lib, files, main.combat);
    return {
      meta: root.meta,
      /** Hourly squad counts of the current BR pool for queue.js. */
      queue: () => (root.queue ? reader.read(root.queue).then(json) : Promise.resolve(null)),
      /** Most frequent class leaders of this BR pool. */
      leaders: pool => (root.leaders && pool === root.meta.br_pool ? reader.read(root.leaders).then(json) : Promise.resolve(null)),
      async request(route, params) {
        if (route === 'combat') {
          if (!rankings) throw problem('off', '排行榜数据还没有发布');
          return rankings.query(params, (await start()).data);
        }
        const eng = await start();
        return route === 'config' ? eng.data.config : eng.ask(route, params);
      },
    };
  }

  return { open };
});
