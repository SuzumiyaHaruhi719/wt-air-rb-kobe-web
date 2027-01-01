// Replay → what the match share image needs: every aircraft's track, my own at a finer step, and who was
// destroyed when. Pure functions, no page access: the page runs them in a worker together with the site's own
// launch / kill engine (KobeWtcbToolbar.fireLogEngine), so one decode feeds both and the verdicts cannot differ.

export const M = 111320; // metres per degree of latitude; longitude is scaled by cos(reference latitude)

const unesc = s => s.replace(/\\(.)/g, '$1');
const field = (s, k) => {
  const m = new RegExp(',' + k + '=((?:\\\\.|[^,\\\\])*)').exec(s);
  return m ? unesc(m[1]) : null;
};

/** Streaming parser for decoded ACMI bytes. `mine` picks the aircraft that get the finer step. */
export function trackParser(mine = () => false) {
  const utf = new TextDecoder(), latin = new TextDecoder('latin1');
  const objs = new Map(), byNum = new Map(), air = [], kills = []; // objects by id, and by id as a number
  let carry = new Uint8Array(0), t = 0, tick = 0, kx = M;
  const head = { level: '', mission: '', lat: 0 };
  const STEP = 0.5; // seconds between samples of my own aircraft; the others are kept every 2 s

  const PLAIN = /^[1-9a-f][0-9a-f]{0,11}$/, TEN = Array.from({ length: 16 }, (_, i) => 10 ** i);

  /** Number() of plain decimal digits; anything longer or unusual goes through Number() itself. */
  function number(buf, a, b) {
    const minus = buf[a] === 45;
    let n = 0, digits = 0, dot = -1;
    for (let i = minus ? a + 1 : a; i < b; i++) {
      const c = buf[i] - 48;
      if (c >= 0 && c <= 9) { n = n * 10 + c; digits++; } else if (c === -2 && dot < 0) dot = i;
      else return +latin.decode(buf.subarray(a, b));
    }
    if (!digits || digits > 15) return +latin.decode(buf.subarray(a, b));
    if (dot >= 0) n /= TEN[b - dot - 1];
    return minus ? -n : n;
  }

  function snap(at) {
    const coarse = Math.round(at / STEP) % 4 === 0;
    for (const o of objs.values()) {
      if (!o.air || o.dead || o.x === undefined || !(o.me || coarse)) continue;
      o.tr.push(at, Math.round(o.x), Math.round(o.z), Math.round(o.y), Math.round(o.v || 0));
    }
  }

  function line(buf, a, b) {
    const c = buf[a];
    if (c === 35) { // #<time>
      t = parseFloat(latin.decode(buf.subarray(a + 1, b)));
      while (t >= tick) { snap(tick); tick += STEP; }
      return;
    }
    if (c === 45) { // -<id> removed
      const id = latin.decode(buf.subarray(a + 1, b));
      objs.delete(id);
      if (PLAIN.test(id)) byNum.delete(parseInt(id, 16));
      return;
    }
    let comma = a, num = c === 48 ? -1 : 0; // most lines are positions of objects nobody asked for: leave early
    for (; num >= 0 && buf[comma] !== 44; comma++) {
      const x = buf[comma], h = x >= 48 && x <= 57 ? x - 48 : x >= 97 && x <= 102 ? x - 87 : -1;
      num = h < 0 || comma >= b || comma - a > 11 ? -1 : num * 16 + h;
    }
    let o = num < 0 ? undefined : byNum.get(num);
    if (o && (o.skip || (!o.air && o.x !== undefined))) return;
    if (num < 0) comma = buf.indexOf(44, a);
    if (comma < 0 || comma >= b) return;
    const id = o ? o.id : latin.decode(buf.subarray(a, comma));
    if (id === '0') {
      const s = utf.decode(buf.subarray(comma, b));
      let m;
      if ((m = /^,ReferenceLatitude=([-\d.]+)/.exec(s))) { head.lat = +m[1]; kx = M * Math.cos(head.lat * Math.PI / 180); }
      else if ((m = /^,Title=(.+)/.exec(s))) head.mission = unesc(m[1]);
      else if ((m = /^,Comments=.*?levels\/([\w-]+)\.bin/.exec(s))) head.level = m[1];
      else if ((m = /^,Event=Message\|([0-9a-f]+)\|Destroyed by (.+) \(([^()]*)\) \((.+)\)$/.exec(s))) {
        const o = objs.get(m[1]);
        const by = unesc(m[2]), killer = air.find(k => k.pilot === by && !k.dead);
        kills.push({
          t, by, w: unesc(m[4]), id: m[1], victim: o?.pilot || '', name: o?.name || '',
          at: o?.x === undefined ? null : [Math.round(o.x), Math.round(o.z), Math.round(o.y)],
          from: killer?.x === undefined ? null : [Math.round(killer.x), Math.round(killer.z), Math.round(killer.y)],
        });
        if (o?.air && !o.dead) { snapLast(o); o.dead = true; }
      } else if ((m = /^,Event=Destroyed\|([0-9a-f]+)/.exec(s))) {
        const o = objs.get(m[1]);
        if (o?.air && !o.dead) { snapLast(o); o.dead = true; }
      }
      return;
    }
    o ||= objs.get(id);
    if (!o) {
      const s = utf.decode(buf.subarray(comma, b)), type = field(s, 'Type') || '';
      o = { id, name: field(s, 'Name') || '' };
      if (/^Air\+/.test(type)) {
        o.pilot = field(s, 'Pilot') || '';
        if (o.pilot) { o.air = true; o.me = mine(o.pilot); o.color = field(s, 'Color') || ''; o.t0 = t; o.tr = []; air.push(o); }
      } else if (!/^(Ground|Sea)\+/.test(type)) o.skip = true;
      objs.set(id, o);
      if (PLAIN.test(id)) byNum.set(parseInt(id, 16), o);
    }
    if (o.skip || (!o.air && o.x !== undefined)) return;
    // T=lon|lat|alt|… comes first on a position line; an empty part is unchanged.
    if (buf[comma + 1] !== 84 || buf[comma + 2] !== 61) return;
    let end = buf.indexOf(44, comma + 1);
    if (end < 0 || end > b) end = b;
    const fell = o.air && o.dead && o.x !== undefined ? [o.x, o.z, o.y] : null;
    for (let part = 0, i = comma + 3; part < 3 && i <= end; part++) {
      const from = i;
      while (i < end && buf[i] !== 124) i++;
      if (i > from) {
        const v = number(buf, from, i);
        if (part === 0) o.x = v * kx; else if (part === 1) o.z = v * M; else o.y = v;
      }
      i++;
    }
    if (!o.air) return;
    // Arcade and tournament rooms give a pilot a new aircraft under the old number: a wreck that is suddenly
    // far away or high up again is the next life, with a track of its own.
    if (fell && (Math.hypot(o.x - fell[0], o.z - fell[1]) > 1000 || o.y - fell[2] > 300)) {
      o = { id: o.id, name: o.name, air: true, pilot: o.pilot, me: o.me, color: o.color, t0: t, tr: [], x: o.x, z: o.z, y: o.y };
      air.push(o);
      objs.set(o.id, o);
      if (PLAIN.test(o.id)) byNum.set(parseInt(o.id, 16), o);
    }
    for (let i = end, stop = Math.min(b, end + 420) - 5; i < stop; i++) { // ,TAS=<m/s>
      if (buf[i] !== 44 || buf[i + 1] !== 84 || buf[i + 2] !== 65 || buf[i + 3] !== 83 || buf[i + 4] !== 61) continue;
      let e = i + 5;
      while (e < b && ((buf[e] >= 48 && buf[e] <= 57) || buf[e] === 46)) e++;
      if (e > i + 5) { o.v = number(buf, i + 5, e); break; }
    }
  }
  const snapLast = o => { if (o.x !== undefined) o.tr.push(Math.round(t * 10) / 10, Math.round(o.x), Math.round(o.z), Math.round(o.y), Math.round(o.v || 0)); };

  return {
    push(view) {
      let buf = view;
      if (carry.length) { buf = new Uint8Array(carry.length + view.length); buf.set(carry); buf.set(view, carry.length); }
      let a = 0, e;
      while ((e = buf.indexOf(10, a)) >= 0) {
        const b = e > a && buf[e - 1] === 13 ? e - 1 : e;
        if (b > a) line(buf, a, b);
        a = e + 1;
      }
      carry = buf.slice(a); // the decoder reuses its memory: keep a copy
    },
    result() {
      if (carry.length) line(carry, 0, carry.length);
      return {
        ...head, dur: Math.round(t), kills,
        air: air.filter(o => o.tr.length >= 15).map(o => ({ pilot: o.pilot, name: o.name, me: o.me, color: o.color, t0: o.t0, dead: !!o.dead, tr: o.tr })),
      };
    },
  };
}

const nick = s => String(s || '').normalize('NFC').replace(/^\[[^\]]*\]\s*/, '').trim().toLowerCase();

/** A weapon as the replay writes it, in the words players use. Shell types are all the cannon; an unsure label is no label. */
export function arm(w) {
  w = String(w || '').trim();
  if (/\?|未确认/.test(w)) return '';
  if (/^(HE|AP|FRAG|SAPI?|API|HEI|I|T|IT|BALL|MINE|HVAP|APDS|APCR)([-_ ]|$)/i.test(w) || w === '机炮') return '机炮';
  w = w.replace(/^SW[DS][-_ ]/i, '').replace(/[-_ ](ejection|block[-_ ]?\d+|sidewinder|sparrow)(?=[-_ ]|$)/gi, '');
  return /^AIM-?9X$/i.test(w) ? 'AIM-9X Block II' : w; // the only 9X in the game; the log writes "AIM-9X", the kill message the full name
}
const letters = w => arm(w).toUpperCase().replace(/[^A-Z0-9]/g, '');
/** The message about a kill and the launch log write one weapon in two ways. */
export const alike = (a, b) => { if (arm(a) === arm(b)) return true; a = letters(a); b = letters(b); return !!a && !!b && (a.startsWith(b) || b.startsWith(a)); };

/** Every kind of round one pilot launched: [{ w, shots: [{ t, hit }], k, other, km, art }]. kills: { t, w, km, shot, victim } of that pilot.
 *  The kill message names the weapon even where the log could not tell which round it was. Kills by cannon get a row without shots. */
export function arsenal(fires, kills, messages = []) {
  const rows = [], add = w => { const row = { w, shots: [], k: 0, other: 0, km: [], art: [] }; rows.push(row); return row; };
  for (const f of fires) {
    const row = rows.find(x => x.w === arm(f.w)) || add(arm(f.w));
    if (!row.art.includes(f.w)) row.art.push(f.w);
    row.shots.push({ t: f.t, f, hit: !!f.v });
    if (f.v?.[2]) row.other++;
  }
  for (const k of kills) {
    const row = rows.find(x => x.w === arm(k.w)) || rows.find(x => alike(x.w, k.w)) || add(arm(k.w));
    row.k++;
    if (k.shot && k.km != null) row.km.push(k.km);
    if (k.shot) continue;
    const open = row.shots.filter(x => !x.hit && x.t < k.t), sure = open.filter(x => nick(x.f.tg?.[0]) === nick(k.victim)).sort((a, b) => (a.f.cm ?? 1e9) - (b.f.cm ?? 1e9));
    const x = sure[0] || open.at(-1);
    if (x) x.hit = true;
  }
  // Pictures are filed under the full name, which only the kill messages carry ("AIM-9X-BLOCK-2-SIDEWINDER")
  for (const x of rows) if (x.w && x.w !== '机炮') x.art.push(...new Set(messages.map(k => k.w).filter(w => arm(w) === x.w && !x.art.includes(w))));
  return rows.sort((a, b) => b.shots.length - a.shots.length || b.k - a.k);
}

/** Speed for one life. The replay's own figure stops at 500 m/s; above that the distance between positions is used. */
export function paced(tr) {
  const q = tr.slice(), n = q.length;
  for (let i = 0; i < n; i += 5) {
    if (tr[i + 4] < 495) continue;
    let a = i, b = i;
    while (a >= 5 && tr[i] - tr[a] < 1) a -= 5;
    while (b + 5 < n && tr[b] - tr[i] < 1) b += 5;
    if (tr[b] - tr[a] >= 1) q[i + 4] = Math.max(tr[i + 4], Math.hypot(tr[b + 1] - tr[a + 1], tr[b + 2] - tr[a + 2], tr[b + 3] - tr[a + 3]) / (tr[b] - tr[a]));
  }
  return q;
}

/** The track parser and the site's launch / kill parser over the same text. */
function reader(names, engine) {
  const own = new Set(names.map(nick)), tracks = trackParser(p => own.has(nick(p))), fires = engine.createParser();
  return {
    push(view) { fires.push(view); tracks.push(view); },
    time: () => fires.time(),
    result: () => ({ ...tracks.result(), fires: fires.result() }),
  };
}

const PARCEL = 1 << 20, AHEAD = 4; // bytes per message; parcels the decoder may be ahead of the reader
/** The reader in a second worker, so that decoding and reading run side by side. Null when there is no such worker. */
function secondReader(module, names) {
  let worker;
  try { worker = new Worker(self.location.href, { type: 'module' }); } catch { return null; }
  const { port1: port, port2 } = new MessageChannel();
  let buf = new Uint8Array(PARCEL), used = 0, open = 0, at = 0, bad = null, wake = () => {}, done = () => {}, fail = () => {};
  const broken = err => { bad = err; wake(); fail(err); };
  const ready = new Promise(ok => { worker.onerror = e => { e.preventDefault?.(); ok(false); broken(Error('解析录像时出错')); }; setTimeout(ok, 3000, false); port.onmessage = ({ data }) => {
    if (data.up) ok(true);
    else if (data.error) broken(Error(data.error));
    else if (data.res) done(data.res);
    else { open--; at = data.at; wake(); }
  }; });
  worker.postMessage({ module, names, lane: port2 }, [port2]);
  const send = () => { if (used) { const part = used === PARCEL ? buf : buf.slice(0, used); port.postMessage(part, [part.buffer]); open++; buf = new Uint8Array(PARCEL); used = 0; } };
  return {
    ready,
    push(view) {
      for (let i = 0; i < view.length;) {
        const n = Math.min(PARCEL - used, view.length - i);
        buf.set(view.subarray(i, i + n), used);
        used += n;
        i += n;
        if (used === PARCEL) send();
      }
    },
    time: () => at,
    /** Waits for an answer once a few parcels are unanswered; that is also when answers get in. */
    async room() { while (open >= AHEAD && !bad) await new Promise(r => { wake = r; }); if (bad) throw bad; },
    result: () => new Promise((ok, no) => { if (bad) { no(bad); return; } done = ok; fail = no; send(); port.postMessage(0); }),
    close() { port.close(); worker.terminate(); },
  };
}
/** The other end of secondReader(). */
function serve(port, names, engine) {
  const into = reader(names, engine);
  port.onmessage = ({ data }) => {
    try {
      if (data) { into.push(data); port.postMessage({ at: into.time() }); } else port.postMessage({ res: into.result() });
    } catch (err) { port.postMessage({ error: String((err && err.message) || err) }); }
  };
  port.postMessage({ up: 1 });
}

/** Decode one .wtcb and read the text. In a worker made by share-card.js the reading gets a worker of its own. */
export async function run({ url, names, wasmModule, wasmUrl, engine, pause, module, lane }, progress = () => {}) {
  if (lane) { serve(lane, names, engine); return new Promise(() => {}); }
  progress({ phase: 'download', got: 0, total: 0 });
  let other = module && !pause && typeof Worker === 'function' && typeof document === 'undefined' ? secondReader(module, names) : null;
  let resp;
  try { resp = await fetch(url); } catch { throw Error('录像下载失败，请检查网络后重试'); }
  if (!resp.ok) throw Error(resp.status === 404 ? '录像文件不存在（HTTP 404）' : '录像下载失败（HTTP ' + resp.status + '）');
  const total = Number(resp.headers.get('content-length')) || 0;
  const parts = [];
  let got = 0, last = 0;
  if (resp.body?.getReader) {
    for (const reader = resp.body.getReader(); ;) {
      const { done, value } = await reader.read();
      if (done) break;
      parts.push(value);
      got += value.length;
      if (Date.now() - last > 100) { last = Date.now(); progress({ phase: 'download', got, total }); }
    }
  } else { parts.push(new Uint8Array(await resp.arrayBuffer())); got = parts[0].length; }
  if (!got) throw Error('录像文件是空的');
  const bytes = new Uint8Array(got);
  let off = 0;
  for (const p of parts) { bytes.set(p, off); off += p.length; }

  progress({ phase: 'decode', at: 0 });
  const mod = await import(wasmModule);
  const inst = await mod.initWtcbWasm(wasmUrl);
  const ex = inst.exports, sink = inst._sinkState, steps = sink && typeof ex.wtcb_compile_step === 'function';
  if (other && !(steps && await other.ready)) { other.close(); other = null; }
  const into = other || reader(names, engine), feed = view => into.push(view);
  if (steps) {
    sink.onChunk = feed;
    try {
      const ptr = ex.wtcb_alloc(bytes.length);
      if (!ptr) throw Error('内存不足，无法解析这局录像');
      new Uint8Array(inst.memory.buffer, ptr, bytes.length).set(bytes);
      let rc = ex.wtcb_compile_begin(ptr, bytes.length, mod.FLAG_PUBLIC_MODE, 0, 0);
      ex.wtcb_free(ptr, bytes.length);
      for (last = 0; rc >= 0;) {
        rc = ex.wtcb_compile_step(pause ? 65536 : 524288);
        if (rc === 0) break;
        if (Date.now() - last > 120) { last = Date.now(); progress({ phase: 'decode', at: into.time() }); }
        if (other) await other.room();
        else if (pause) await new Promise(r => setTimeout(r, 0));
      }
      if (rc < 0) throw Error('录像解码失败（错误码 ' + rc + '）');
    } finally {
      sink.onChunk = null;
      ex.wtcb_reset();
    }
  } else {
    feed((await inst.compile(bytes, { zip: false, publicMode: true })).bytes);
  }
  const res = await into.result();
  other?.close();
  return res;
}
