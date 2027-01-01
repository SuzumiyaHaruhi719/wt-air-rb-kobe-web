/**
 * tactics.js — 战术阶段 (tactical phases) of every pilot in one match, worked out in the visitor's browser.
 *
 *   const { analyzeMatch } = await import('./tactics.js');
 *   const res = await analyzeMatch(bytes, { signal });   // bytes: ArrayBuffer of a .wtcb
 *
 * On a page the work runs in tactics-worker.js; inside a Worker or in Node it runs in place. The replay is
 * decoded by wtcb_wasm.js and read as a byte stream, 64 KB at a time: the ACMI text never exists as a whole.
 * The same code extracted the training features, so the model and the browser see the same numbers.
 */

export const TACTICS_VERSION = 2;

// ── Byte helpers ───────────────────────────────────────────────────────────────────────────────────
const bytesOf = s => Uint8Array.from(s, c => c.charCodeAt(0)), TRACK = bytesOf('track'), INERTIAL = bytesOf('inertial'), PAUSE = bytesOf('pause');
const utf8 = new TextDecoder('utf-8');
const D2R = Math.PI / 180;
// Same series as the decoder (wtcb-core/src/geo.rs), so metres come back as they went in.
const latMetres = lat => 111132.92 - 559.82 * Math.cos(2 * lat * D2R) + 1.175 * Math.cos(4 * lat * D2R) - 0.0023 * Math.cos(6 * lat * D2R);
const lonMetres = lat => 111412.84 * Math.cos(lat * D2R) - 93.5 * Math.cos(3 * lat * D2R) + 0.118 * Math.cos(5 * lat * D2R);

let numEnd = 0;
// Plain decimal at u8[i..end); numEnd is left on the first byte after it. NaN when the field is empty.
function readNumber(u8, i, end) {
  let sign = 1, v = 0, any = false;
  if (u8[i] === 45) { sign = -1; i++; }
  for (; i < end; i++) {
    const c = u8[i] - 48;
    if (c < 0 || c > 9) break;
    v = v * 10 + c;
    any = true;
  }
  if (i < end && u8[i] === 46) {
    let p = 0.1;
    for (i++; i < end; i++) {
      const c = u8[i] - 48;
      if (c < 0 || c > 9) break;
      v += c * p;
      p /= 10;
      any = true;
    }
  }
  numEnd = i;
  return any ? sign * v : NaN;
}

function readHex(u8, i, end) {
  let v = 0;
  for (; i < end; i++) {
    let c = u8[i];
    if (c >= 48 && c <= 57) c -= 48;
    else if (c >= 97 && c <= 102) c -= 87;
    else break;
    v = v * 16 + c;
  }
  numEnd = i;
  return v;
}

// ── ACMI stream → positions on a 1 s grid ──────────────────────────────────────────────────────────
const PILOT = 1, MISSILE = 2, POINT = 3, OTHER = 0;
const MAX_GAP = 5; // seconds without a sample that are still bridged by interpolation
const KILLED = /^Destroyed by (.+) \(([^()]*)\) \((.+)\)$/;

export function createTrackReader() {
  const objects = new Map(); // live id → object
  const points = new Map(); // live missile id → the point it is flying to, metres
  const pilots = [], missiles = [], deaths = [], kills = [];
  let t = 0, refLat = 0, latM = latMetres(0), level = '', carry = new Uint8Array(4096), carryLen = 0;

  // Position at every whole second between two samples; seconds inside a long gap stay NaN.
  function sample(o, x, y, z, flag) {
    if (o.first < 0) { o.first = o.next = Math.ceil(t); }
    while (o.next <= t) {
      const s = o.next++;
      const span = t - o.pt;
      if (o.pt >= 0 && span <= MAX_GAP) {
        const f = span > 0 ? (s - o.pt) / span : 1;
        o.x.push(o.px + (x - o.px) * f); o.y.push(o.py + (y - o.py) * f); o.z.push(o.pz + (z - o.pz) * f);
      } else if (s === t) { o.x.push(x); o.y.push(y); o.z.push(z); }
      else { o.x.push(NaN); o.y.push(NaN); o.z.push(NaN); }
      if (o.flag) o.flag.push(flag);
    }
    o.pt = t; o.px = x; o.py = y; o.pz = z;
  }

  function describe(o, text) {
    const get = key => {
      const m = new RegExp(',' + key + '=((?:\\\\,|[^,])*)').exec(text);
      return m ? m[1].replace(/\\,/g, ',') : '';
    };
    const type = get('Type');
    if (!type) return;
    o.typed = true;
    const pilot = get('Pilot'), parent = get('Parent');
    if (type.startsWith('Air') && pilot) {
      o.kind = PILOT;
      o.pilot = pilot; o.plane = get('Name'); o.side = get('Coalition') || get('Color');
      pilots.push(o);
    } else if (type.startsWith('Weapon') && type.includes('Missile')) {
      o.kind = MISSILE;
      o.name = get('Name'); o.side = get('Coalition') || get('Color');
      o.parent = objects.get(parseInt(parent, 16)) || null;
      const lock = get('LockedTarget');
      o.lock = lock ? objects.get(parseInt(lock, 16)) || null : null;
      o.flag = []; o.aim = []; o.born = t;
      missiles.push(o);
    } else if (type.startsWith('Navaid') && parent) {
      // The point the missile is flying to: its inertial (datalink) target. Written just before the missile itself.
      o.kind = POINT;
      o.owner = parseInt(parent, 16);
    }
  }

  // Seeker/guidance words in a missile's label: 1 = datalink or inertial midcourse, 2 = seeker tracking.
  const word = (u8, k, w) => { // the bytes of w at k, then no letter or digit
    for (let i = 0; i < w.length; i++) if (u8[k + i] !== w[i]) return false;
    const c = u8[k + w.length] | 32;
    return !(c >= 97 && c <= 122 || c >= 48 && c <= 57 || c === 127);
  };
  /** How the missile is guided, from ",Label=" in the rest of a line; -1 when the line has none, as it is
      written only when it changes. Bytes only: decoding every label costs a quarter of the whole run. */
  function guidance(u8, s, e) {
    let k = s, flag = 0;
    while (k < e && !(u8[k] === 44 && u8[k + 1] === 76 && u8[k + 2] === 97 && u8[k + 3] === 98)) k++;
    if (k >= e) return -1;
    for (; k < e - 5; k++) {
      if (u8[k] !== 32) continue;
      const c = u8[k + 1];
      if (c === 116 && word(u8, k + 1, TRACK)) return 2;
      if (c === 105 && word(u8, k + 1, INERTIAL) || c === 112 && word(u8, k + 1, PAUSE)) flag = 1;
    }
    return flag;
  }

  function line(u8, s, e) {
    if (e > s && u8[e - 1] === 13) e--;
    if (e <= s) return;
    const c0 = u8[s];
    if (c0 === 35) { t = readNumber(u8, s + 1, e); return; }
    if (c0 === 45) {
      const id = readHex(u8, s + 1, e), o = objects.get(id);
      if (o) {
        o.end = t;
        objects.delete(id);
        if (o.kind === POINT) points.delete(o.owner);
      }
      return;
    }
    const id = readHex(u8, s, e);
    let i = numEnd;
    if (u8[i] !== 44) return;
    i++;
    if (id === 0) {
      const c = u8[i];
      if (c !== 69 && c !== 82 && c !== 67) return; // Event, ReferenceLatitude, Comments
      const text = utf8.decode(u8.subarray(i, e));
      if (text.startsWith('ReferenceLatitude=')) { refLat = +text.slice(18) || 0; latM = latMetres(refLat); }
      else if (text.startsWith('Comments=')) level = /levels\/([\w-]+)\.bin/.exec(text)?.[1] || '';
      else if (text.startsWith('Event=Destroyed|')) {
        const o = objects.get(parseInt(text.slice(16), 16));
        if (o && o.kind === PILOT && o.death == null) o.death = t;
      } else if (text.startsWith('Event=Message|')) {
        const p = text.indexOf('|', 14), m = KILLED.exec(text.slice(p + 1).replace(/\\,/g, ','));
        const v = m && objects.get(parseInt(text.slice(14, p), 16));
        if (v && v.kind === PILOT) kills.push({ t, victim: v, by: m[1], plane: m[2], weapon: m[3] });
      }
      return;
    }
    let o = objects.get(id);
    if (!o) {
      o = { id, kind: OTHER, typed: false, first: -1, next: 0, pt: -1, px: NaN, py: NaN, pz: NaN, x: [], y: [], z: [], flag: null, guided: 0, death: null, end: null, lat: 0, lon: 0, alt: 0 };
      objects.set(id, o);
    }
    if (!o.typed) describe(o, ',' + utf8.decode(u8.subarray(i, e)));
    if (o.kind === OTHER || u8[i] !== 84 || u8[i + 1] !== 61) return;
    let v = readNumber(u8, i + 2, e); // T=lon|lat|alt|…, an empty field is unchanged
    if (v === v) o.lon = v;
    if (u8[numEnd] !== 124) return;
    v = readNumber(u8, numEnd + 1, e);
    if (v === v) o.lat = v;
    if (u8[numEnd] !== 124) return;
    v = readNumber(u8, numEnd + 1, e);
    if (v === v) o.alt = v;
    const x = o.lon * lonMetres(refLat + o.lat), y = o.lat * latM;
    if (o.kind === POINT) {
      points.set(o.owner, [x, y, o.alt]);
      return;
    }
    let flag = 0;
    if (o.kind === MISSILE) { const g = guidance(u8, numEnd, e); if (g >= 0) o.guided = g; }
    if (o.kind === MISSILE && (o.first < 0 || o.next <= t)) {
      flag = o.guided;
      const n = o.first < 0 ? 1 : Math.floor(t) - o.next + 1;
      for (let k = 0; k < n; k++) o.aim.push(points.get(id) || null);
      if (o.first < 0 && Math.ceil(t) !== t) o.aim.length = 0;
    }
    sample(o, x, y, o.alt, flag);
  }

  function push(view) {
    let i = 0;
    const n = view.length;
    if (carryLen) {
      const e = view.indexOf(10), take = e < 0 ? n : e;
      if (carryLen + take > carry.length) { const b = new Uint8Array(2 * (carryLen + take)); b.set(carry.subarray(0, carryLen)); carry = b; }
      carry.set(view.subarray(0, take), carryLen);
      carryLen += take;
      if (e < 0) return;
      const len = carryLen;
      carryLen = 0;
      line(carry, 0, len);
      i = e + 1;
    }
    while (i < n) {
      const e = view.indexOf(10, i);
      if (e < 0) {
        if (n - i > carry.length) carry = new Uint8Array(2 * (n - i));
        carry.set(view.subarray(i, n));
        carryLen = n - i;
        return;
      }
      line(view, i, e);
      i = e + 1;
    }
  }

  function finish() {
    if (carryLen) { line(carry, 0, carryLen); carryLen = 0; }
    // One lane per player. A second aircraft of the same player only counts when the first left without dying.
    const lanes = new Map();
    for (const o of pilots) {
      const had = lanes.get(o.pilot);
      if (!had) { lanes.set(o.pilot, { pilot: o.pilot, plane: o.plane, side: o.side, parts: [o], death: o.death, end: o.end }); continue; }
      if (had.death != null || o.first < 0) continue;
      had.parts.push(o); had.death = o.death; had.end = o.end;
    }
    return { duration: t, level, lanes: [...lanes.values()], missiles, kills };
  }

  return { push, finish, time: () => t };
}

// ── Features: what one pilot's situation looks like in one second ──────────────────────────────────
export const CONT = ['speed', 'climb', 'height', 'turn', 'enemy', 'nose'];
// Semi-active missiles: the launcher's radar has to light the target all the way in.
const SARH = /^(AIM-7|AIM-9C|R-2[347]E?R|R-3R|R-40RD|(MATRA-)?SUPER.?530|R.?530(?!.*IR)|Skyflash|Aspide|Sedjil|RB.?71|PL-11)/i;
const AIM_RADIUS = 3000; // an aircraft this close to the missile's own target point is its target

/**
 * tracks → per-second rows. ground(x, y) gives terrain height in metres (or null when the map is unknown).
 * Continuous (NaN = unknown): speed m/s, climb m/s, height = log10(metres above ground + 100),
 * turn = log2(1 + sideways g), enemy = log10(metres to the nearest living enemy), nose = cosine between own
 * velocity and that enemy. Discrete: threat 0 none / 1 a missile is flying at me / 2 it arrives within 12 s;
 * own 0 none / 1 own missile in flight, on its own seeker / 2 own missile still needs my radar.
 */
export function buildFeatures(tracks, ground) {
  const T = Math.floor(tracks.duration) + 1;
  const pilots = tracks.lanes.map(lane => {
    const x = new Float32Array(T).fill(NaN), y = new Float32Array(T).fill(NaN), z = new Float32Array(T).fill(NaN);
    for (const o of lane.parts) for (let k = 0; k < o.x.length; k++) {
      const s = o.first + k;
      if (s < T && (lane.death == null || s <= lane.death)) { x[s] = o.x[k]; y[s] = o.y[k]; z[s] = o.z[k]; }
    }
    let start = 0, stop = T - 1;
    while (start < T && x[start] !== x[start]) start++;
    while (stop > start && x[stop] !== x[stop]) stop--;
    return { ...lane, x, y, z, start, stop, threat: new Uint8Array(T), own: new Uint8Array(T), tti: new Float32Array(T).fill(NaN) };
  }).filter(p => p.start < T);
  const laneOf = new Map();
  for (const p of pilots) for (const o of p.parts) laneOf.set(o, p);
  const alive = (p, s) => p.x[s] === p.x[s];

  for (const m of tracks.missiles) {
    const shooter = laneOf.get(m.parent), sarh = SARH.test(m.name);
    m.targets = [];
    for (let k = 0; k < m.x.length; k++) {
      const s = m.first + k;
      if (s >= T || m.x[k] !== m.x[k]) { m.targets.push(null); continue; }
      const state = m.flag[k], j = k + 1 < m.x.length ? k + 1 : k, i = j - 1;
      if (shooter && s <= shooter.stop) shooter.own[s] = Math.max(shooter.own[s], state === 1 || (sarh && state === 2) ? 2 : 1);
      if (i < 0) { m.targets.push(null); continue; }
      const vx = m.x[j] - m.x[i], vy = m.y[j] - m.y[i], vz = m.z[j] - m.z[i];
      const aim = m.aim?.[k];
      let hit = null, how = '', best = Infinity;
      if (aim) {
        for (const p of pilots) {
          if (p.side === m.side || !alive(p, s)) continue;
          const d = Math.hypot(p.x[s] - aim[0], p.y[s] - aim[1], p.z[s] - aim[2]);
          if (d < best && d < AIM_RADIUS) { best = d; hit = p; how = 'point'; }
        }
      }
      if (!hit) {
        // No target point: the aircraft the present course passes closest to, within a narrow cone.
        for (const p of pilots) {
          if (p.side === m.side || !alive(p, s)) continue;
          const q = s > 0 && alive(p, s - 1) ? s - 1 : s;
          const rx = p.x[s] - m.x[k], ry = p.y[s] - m.y[k], rz = p.z[s] - m.z[k];
          const wx = vx - (p.x[s] - p.x[q]), wy = vy - (p.y[s] - p.y[q]), wz = vz - (p.z[s] - p.z[q]);
          const w2 = wx * wx + wy * wy + wz * wz || 1, tc = (rx * wx + ry * wy + rz * wz) / w2;
          if (tc <= 0 || tc > 40) continue;
          const miss = Math.hypot(rx - wx * tc, ry - wy * tc, rz - wz * tc), range = Math.hypot(rx, ry, rz);
          if (miss < 150 + 0.12 * range && miss < best) { best = miss; hit = p; how = 'course'; }
        }
      }
      if (!hit && m.lock && k < 5) { hit = laneOf.get(m.lock); how = 'lock'; if (hit && !alive(hit, s)) hit = null; }
      m.targets.push(hit ? [hit, how] : null);
      if (!hit) continue;
      const rx = hit.x[s] - m.x[k], ry = hit.y[s] - m.y[k], rz = hit.z[s] - m.z[k], range = Math.hypot(rx, ry, rz) || 1;
      const q = s > 0 && alive(hit, s - 1) ? s - 1 : s;
      const closing = (rx * (vx - hit.x[s] + hit.x[q]) + ry * (vy - hit.y[s] + hit.y[q]) + rz * (vz - hit.z[s] + hit.z[q])) / range;
      if (closing < 50) continue; // already past, or falling behind
      const tti = range / closing;
      hit.threat[s] = Math.max(hit.threat[s], tti <= 12 ? 2 : 1);
      if (!(hit.tti[s] <= tti)) hit.tti[s] = tti;
    }
  }

  const D = CONT.length;
  for (const p of pilots) {
    const f = p.f = new Float32Array(T * D).fill(NaN);
    p.speed = new Float32Array(T).fill(NaN); p.agl = new Float32Array(T).fill(NaN); p.enemy = new Float32Array(T).fill(NaN);
    for (let s = p.start; s <= p.stop; s++) {
      if (!alive(p, s)) continue;
      const a = s > p.start && alive(p, s - 1) ? s - 1 : s, b = s < p.stop && alive(p, s + 1) ? s + 1 : s;
      if (a === b) continue;
      const h = b - a, vx = (p.x[b] - p.x[a]) / h, vy = (p.y[b] - p.y[a]) / h, vz = (p.z[b] - p.z[a]) / h, v = Math.hypot(vx, vy, vz);
      p.speed[s] = v;
      const gr = ground ? ground(p.x[s], p.y[s]) : NaN;
      if (gr === gr) p.agl[s] = Math.max(0, p.z[s] - gr);
      let near = Infinity, nose = NaN;
      for (const q of pilots) {
        if (q.side === p.side || !alive(q, s)) continue;
        const rx = q.x[s] - p.x[s], ry = q.y[s] - p.y[s], rz = q.z[s] - p.z[s], d = Math.hypot(rx, ry, rz);
        if (d < near) { near = d; nose = (rx * vx + ry * vy + rz * vz) / (d * v || 1); }
      }
      if (near < Infinity) p.enemy[s] = near;
      if (v < 60) continue; // standing on an airfield or falling as a wreck: no phase of flight
      const k = s * D;
      f[k] = v; f[k + 1] = vz;
      if (gr === gr) f[k + 2] = Math.log10(p.agl[s] + 100);
      if (h === 2) {
        const ax = p.x[s] - p.x[a], ay = p.y[s] - p.y[a], az = p.z[s] - p.z[a], bx = p.x[b] - p.x[s], by = p.y[b] - p.y[s], bz = p.z[b] - p.z[s];
        const c = (ax * bx + ay * by + az * bz) / (Math.hypot(ax, ay, az) * Math.hypot(bx, by, bz) || 1);
        f[k + 3] = Math.log2(1 + Math.min(20, Math.acos(Math.max(-1, Math.min(1, c))) * v / 9.81));
      }
      if (near < Infinity) { f[k + 4] = Math.log10(Math.max(200, near)); f[k + 5] = nose; }
    }
  }
  return { T, pilots };
}

// ── Terrain: mean elevation of 64 × 64 cells per map, from the planner pack the 战术地图 page already ships ──
export function groundSampler(pack, level) {
  const head = JSON.parse(utf8.decode(pack.subarray(8, 8 + new DataView(pack.buffer, pack.byteOffset).getUint32(4, true))));
  const m = head.maps[level];
  if (!m) return null;
  const at = 8 + new DataView(pack.buffer, pack.byteOffset).getUint32(4, true) + m.offset;
  const raw = pack.slice(at, at + m.mean_bytes), cells = new Uint16Array(raw.buffer);
  const [x0, z0, x1, z1] = m.bounds, n = m.n, k = (m.hi - m.lo) / 65535;
  const cell = (r, c) => cells[Math.max(0, Math.min(n - 1, r)) * n + Math.max(0, Math.min(n - 1, c))];
  return (x, y) => {
    const u = (x - x0) / (x1 - x0) * n - 0.5, v = (z1 - y) / (z1 - z0) * n - 0.5;
    if (!(u > -4 && v > -4 && u < n + 3 && v < n + 3)) return NaN; // off the map
    const c = Math.floor(u), r = Math.floor(v), a = u - c, b = v - r;
    return Math.max(m.water, m.lo + k * ((cell(r, c) * (1 - a) + cell(r, c + 1) * a) * (1 - b) + (cell(r + 1, c) * (1 - a) + cell(r + 1, c + 1) * a) * b));
  };
}

// ── Decoding: the streaming half of wtcb_wasm.js, 512 KB of text per step ─────────────────────────
const STEP_BYTES = 512 * 1024;
const PUBLIC_MODE = 1 << 3; // same names as the site's scoreboards

function* decodeSteps(inst, bytes, reader) {
  const ex = inst.exports, sink = inst._sinkState;
  const fail = rc => {
    const n = ex.wtcb_error_len();
    const why = n > 0 ? utf8.decode(new Uint8Array(inst.memory.buffer, ex.wtcb_error_ptr(), n)) : '错误码 ' + rc;
    return new Error('录像解码失败：' + why);
  };
  sink.onChunk = reader.push;
  try {
    const ptr = ex.wtcb_alloc(bytes.length);
    if (!ptr) throw new Error('内存不足，无法解析这局录像');
    new Uint8Array(inst.memory.buffer, ptr, bytes.length).set(bytes);
    let rc = ex.wtcb_compile_begin(ptr, bytes.length, PUBLIC_MODE, 0, 0);
    ex.wtcb_free(ptr, bytes.length);
    if (rc !== 0) throw fail(rc);
    do {
      rc = ex.wtcb_compile_step(STEP_BYTES);
      if (rc < 0) throw fail(rc);
      yield reader.time();
    } while (rc !== 0);
  } finally {
    sink.onChunk = null;
    ex.wtcb_reset();
  }
}

export function decodeTracks(inst, bytes) {
  const reader = createTrackReader();
  for (const _ of decodeSteps(inst, bytes, reader));
  return reader.finish();
}

// ── Inference: the most likely sequence of phases ─────────────────────────────────────────────────
export const NONE = 255; // no phase: not in the air, or not in the match

/**
 * Viterbi with a minimum stay: a phase lasts at least model.min seconds, so a one-second flicker in the
 * numbers never becomes a phase of its own. A field that is unknown (NaN) simply carries no weight.
 * The model has K inner states; model.phase says which of model.states (the phases shown) each belongs to.
 */
export function phasesOf(model, f, threat, own, from, to) {
  const { K, min } = model, D = CONT.length, S = K * min, n = to - from + 1;
  const out = new Uint8Array(threat.length).fill(NONE);
  if (n < 1) return out;
  const base = new Float64Array(K * D), inv = new Float64Array(K * D);
  for (let k = 0; k < K; k++) for (let d = 0; d < D; d++) { base[k * D + d] = -0.5 * Math.log(2 * Math.PI * model.var[k][d]); inv[k * D + d] = 0.5 / model.var[k][d]; }
  const log = rows => rows.map(r => r.map(Math.log));
  const A = log(model.A), TH = log(model.threat), OW = log(model.own), PI = model.pi.map(Math.log);
  const l = new Float64Array(K), z = new Float64Array(D), back = new Uint8Array(n * S);
  const flying = s => f[s * D] === f[s * D];
  const emit = s => {
    if (!flying(s)) { l.fill(0); return; }
    for (let d = 0; d < D; d++) z[d] = Math.max(-6, Math.min(6, (f[s * D + d] - model.mean[d]) / model.sd[d]));
    for (let k = 0; k < K; k++) {
      let v = TH[k][threat[s]] + OW[k][own[s]];
      for (let d = 0; d < D; d++) if (z[d] === z[d]) { const e = z[d] - model.mu[k][d], q = k * D + d; v += base[q] - e * e * inv[q]; }
      l[k] = v;
    }
  };
  let p = new Float64Array(S).fill(-1e300), q = new Float64Array(S);
  emit(from);
  for (let k = 0; k < K; k++) p[k * min] = PI[k] + l[k];
  for (let t = 1; t < n; t++) {
    emit(from + t);
    for (let j = 0; j < K; j++) {
      let best = -1e300, at = 0;
      for (let i = 0; i < K; i++) {
        if (i === j && min > 1) continue;
        const v = p[i * min + min - 1] + A[i][j];
        if (v > best) { best = v; at = i * min + min - 1; }
      }
      q[j * min] = best + l[j]; back[t * S + j * min] = at;
      for (let a = 1; a < min; a++) {
        let v = p[j * min + a - 1] + A[j][j];
        at = j * min + a - 1;
        if (a === min - 1 && p[j * min + a] + A[j][j] > v) { v = p[j * min + a] + A[j][j]; at++; }
        q[j * min + a] = v + l[j]; back[t * S + j * min + a] = at;
      }
    }
    [p, q] = [q, p];
  }
  let s = 0;
  for (let k = 1; k < S; k++) if (p[k] > p[s]) s = k;
  for (let t = n - 1; t >= 0; t--) {
    if (flying(from + t)) out[from + t] = model.phase[(s / min) | 0]; // several inner states can be one shown phase
    if (t) s = back[t * S + s];
  }
  // A hop of a few seconds between two stands on the ground (taxiing, a jump to the airfield) is no flight.
  for (let a = from, b; a <= to; a = b) {
    for (b = a; b <= to && (out[b] === NONE) === (out[a] === NONE);) b++;
    if (out[a] !== NONE && b - a < 5 && a > from && b <= to) out.fill(NONE, a, b);
  }
  return out;
}

const bytes16 = (a, k, top = 65534) => Uint16Array.from(a, v => (v === v ? Math.min(top, Math.max(0, Math.round(v * k))) : 65535));

/** Tracks → the public result. `num` holds what the reader sees at the cursor; 65535 = unknown. */
export function describeMatch(tracks, ground, model) {
  const { T, pilots } = buildFeatures(tracks, ground);
  const sides = [...new Set(pilots.map(p => p.side))].sort();
  const lane = new Map(pilots.map(p => [p.pilot, p]));
  const out = pilots.map(p => {
    const events = [];
    for (const m of tracks.missiles) if (m.parent && p.parts.includes(m.parent)) events.push({ t: m.born, kind: 'launch', w: m.name });
    for (const k of tracks.kills) if (lane.get(k.by) === p) events.push({ t: k.t, kind: 'kill', w: k.weapon, to: k.victim.pilot });
    if (p.death != null) {
      const k = tracks.kills.find(x => p.parts.includes(x.victim) && Math.abs(x.t - p.death) < 3);
      events.push({ t: p.death, kind: 'death', w: k?.weapon || '', to: k?.by || '' });
    }
    for (const e of events) e.t = Math.round(e.t * 10) / 10;
    return {
      name: p.pilot, plane: p.plane, team: sides.indexOf(p.side) + 1, start: p.start, end: p.stop, death: p.death,
      state: phasesOf(model, p.f, p.threat, p.own, p.start, p.stop),
      events: events.sort((a, b) => a.t - b.t),
      num: { speed: bytes16(p.speed, 3.6), alt: bytes16(p.z, 1), agl: bytes16(p.agl, 1), enemy: bytes16(p.enemy, 0.01), threat: p.threat },
    };
  });
  return { v: TACTICS_VERSION, model: model.id, duration: T, ground: !!ground, trained: model.trained, states: model.states, pairs: model.pairs, pilots: out };
}

// ── Running it ────────────────────────────────────────────────────────────────────────────────────
const asset = async (name, kind) => {
  const url = new URL('./' + name, import.meta.url);
  if (url.protocol === 'file:') {
    const { readFile } = await import('node:fs/promises');
    const buf = await readFile(url);
    return kind === 'json' ? JSON.parse(buf.toString()) : new Uint8Array(buf);
  }
  const resp = await fetch(url);
  if (!resp.ok) throw new Error(`${name} 载入失败（HTTP ${resp.status}）`);
  return kind === 'json' ? resp.json() : new Uint8Array(await resp.arrayBuffer());
};
async function gunzip(raw) {
  if (raw[0] !== 31 || raw[1] !== 139) return raw;
  return new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
}
const aborted = signal => { if (signal?.aborted) throw signal.reason ?? new DOMException('已取消', 'AbortError'); };
export const MODEL_FILE = 'tactics-model.json?v=1';
export const TERRAIN_FILE = 'tm-routes-phys.bin.gz';

/** The work itself, on the current thread. opts: { signal, progress, pause } */
export async function analyzeHere(bytes, opts = {}) {
  const { signal, progress = () => {}, pause = false } = opts, t0 = performance.now();
  const { initWtcbWasm } = await import('./wtcb_wasm.js');
  // Without terrain the phases still work: height above ground then counts as unknown.
  const [inst, model, pack] = await Promise.all([
    initWtcbWasm(),
    opts.model || asset(MODEL_FILE, 'json'),
    opts.terrain !== undefined ? opts.terrain : asset(TERRAIN_FILE).then(gunzip).catch(() => null),
  ]);
  aborted(signal);
  const reader = createTrackReader();
  let last = 0;
  for (const at of decodeSteps(inst, bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes), reader)) {
    aborted(signal);
    if (performance.now() - last > 120) { last = performance.now(); progress({ phase: 'decode', at }); }
    if (pause) await new Promise(r => setTimeout(r, 0));
  }
  progress({ phase: 'phases', at: reader.time() });
  if (pause) await new Promise(r => setTimeout(r, 0));
  const tracks = reader.finish();
  if (!tracks.lanes.length) throw new Error('这局录像里没有玩家的飞行轨迹');
  const res = describeMatch(tracks, pack && groundSampler(pack, tracks.level), model);
  res.ms = Math.round(performance.now() - t0);
  res.wasmBytes = inst.getMemoryBytes();
  return res;
}

/**
 * analyzeMatch(bytes, { signal, progress }) → Promise<{ duration, states, pilots, … }>
 * One worker per match, ended as soon as it answers, so its memory goes with it.
 * The caller's ArrayBuffer is copied, not detached.
 */
export function analyzeMatch(bytes, { signal, progress } = {}) {
  const page = typeof document !== 'undefined';
  if (!page || typeof Worker !== 'function') return analyzeHere(bytes, { signal, progress, pause: page });
  return new Promise((resolve, reject) => {
    if (signal?.aborted) { reject(signal.reason); return; }
    let worker, answered = false;
    const stop = () => { worker?.terminate(); signal?.removeEventListener('abort', cancel); };
    const cancel = () => { stop(); reject(signal.reason ?? new DOMException('已取消', 'AbortError')); };
    const onPage = () => { stop(); analyzeHere(bytes, { signal, progress, pause: true }).then(resolve, reject); };
    try { worker = new Worker(new URL('./tactics-worker.js?v=2', import.meta.url), { type: 'module' }); } catch { onPage(); return; }
    signal?.addEventListener('abort', cancel, { once: true });
    worker.onmessage = ({ data }) => {
      answered = true;
      if (data.progress) { progress?.(data.progress); return; }
      stop();
      if (data.res) resolve(data.res); else reject(new Error(data.error || '分析失败'));
    };
    worker.onerror = e => {
      e.preventDefault?.();
      if (!answered) { onPage(); return; } // no module workers here
      stop(); reject(new Error('分析录像时出错：' + (e.message || '未知错误')));
    };
    const copy = bytes instanceof Uint8Array ? bytes.slice() : new Uint8Array(bytes).slice();
    worker.postMessage(copy, [copy.buffer]);
  });
}

// ── Result ⇄ bytes, for the browser cache (about 100 KB a match) ───────────────────────────────────
const ARRAYS = ['speed', 'alt', 'agl', 'enemy'];
export function packResult(res) {
  const head = new TextEncoder().encode(JSON.stringify({ ...res, pilots: res.pilots.map(({ state, num, ...p }) => p) }));
  const T = res.duration, pad = (4 + head.length + 1) & ~1, out = new Uint8Array(pad + res.pilots.length * T * 10);
  new DataView(out.buffer).setUint32(0, head.length, true);
  out.set(head, 4);
  let at = pad;
  for (const p of res.pilots) {
    for (const k of ARRAYS) { new Uint16Array(out.buffer, at, T).set(p.num[k]); at += 2 * T; }
    out.set(p.state, at); at += T;
    out.set(p.num.threat, at); at += T;
  }
  return out;
}
export function unpackResult(buf) {
  const raw = new Uint8Array(buf), len = new DataView(raw.buffer).getUint32(0, true);
  const res = JSON.parse(utf8.decode(raw.subarray(4, 4 + len))), T = res.duration;
  let at = (4 + len + 1) & ~1;
  if (raw.length !== at + res.pilots.length * T * 10) throw new Error('缓存长度不对');
  for (const p of res.pilots) {
    p.num = {};
    for (const k of ARRAYS) { p.num[k] = new Uint16Array(raw.buffer, at, T); at += 2 * T; }
    p.state = raw.subarray(at, at + T); at += T;
    p.num.threat = raw.subarray(at, at + T); at += T;
  }
  return res;
}
