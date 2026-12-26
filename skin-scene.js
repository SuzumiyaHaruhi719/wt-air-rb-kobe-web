// Copied from kv-art by web/tools/sync_userskin.mjs. Change it there, then run the script again.
// Turn a unit or weapon id into one flat scene for render.html: positions in metres, nose at -Z, up +Y, right +X.
import { Buffer } from './skin-buf.js?v=skin-2';
import { clip } from './skin-anim.js?v=skin-2';
import { dynModel, geometry, load, skeleton } from './skin-model.js?v=skin-2';

const SKIP_CLASS = /^(dynamic_null|aces_weapon_fire|propeller_|water_cut_mask|dynamic_distortion)/;
const GLASS = /glass/;
const propOf = p => /^(prop0?1_\d+|propeller|spinner)/.test(p.node) && !p.glass ? p.node : '';
/** Pivot and axis of a propeller node. Aircraft propellers turn about the fuselage axis, rotors about the axis their disc is thin along. */
function spinAxis(list, heli, turn) {
  const M = list[0].tm, axes = [0, 3, 6].map(i => unit3([-M[i + 2], M[i + 1], -M[i]])), size = [0, 0, 0];
  for (const p of list) { const P = p.g.pos0; for (let k = 0; k < p.g.n; k++) for (let j = 0; j < 3; j++) size[j] = Math.max(size[j], Math.abs(P.a[k * P.comps + j])); }
  const along = c => [0, 1, 2].sort((i, j) => Math.abs(axes[j][c]) - Math.abs(axes[i][c]))[0], big = Math.max(...size);
  const flat = size[along(1)] < big * .35, i = !heli ? along(2) : flat ? along(1) : along(0);
  let o = [-M[11], M[10], -M[9]], a = axes[i]; if (turn) { o = turn(o, 1); a = turn(a, 0); }
  return { o, a, set: heli && !flat ? 1 : 0 };
}
const SKIP_NODE = /^(passive_)?(prop|fan)0?[23]_\d|(^|_)(dmg|dm|xray|shadow|chute|broken|wreck|cut|debris|plume|emtr)(_|\d|$)|jet_flame|_flame|muzzle|^flare\d|blur/i;
const ID = [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0];
// Mean colours of the game's canopy films (golden_coating, rainbow_coating), linear.
const GOLD = [.85, .46, .08], RAINBOW = [.17, .155, .18];
const linear = c => c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4;
export const mul = (a, b) => { const o = Array(12); for (let c = 0; c < 4; c++) for (let r = 0; r < 3; r++) o[c * 3 + r] = a[r] * b[c * 3] + a[3 + r] * b[c * 3 + 1] + a[6 + r] * b[c * 3 + 2] + (c === 3 ? a[9 + r] : 0); return o; };

const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit3 = v => { const l = Math.hypot(...v) || 1; return v.map(x => x / l); };
/** Seat nodes have X forward, Z up and the hip near the origin. Figures sit upright (+Y) and face where their feet are. */
function seatFigure(at, bones) {
  const p = n => bones?.get(n)?.wtm.slice(9), hip = p('bip01 pelvis'), l = p('bip01 l foot'), r = p('bip01 r foot');
  if (!hip || !l || !r) return null;
  const up = [0, 1, 0], f = unit3([(l[0] + r[0]) / 2 - hip[0], 0, (l[2] + r[2]) / 2 - hip[2]]), s = cross(f, up), U = unit3(at.slice(6, 9)), F = unit3(at.slice(0, 3)), S = cross(F, U);
  const R = [0, 1, 2].flatMap(c => [0, 1, 2].map(i => F[i] * f[c] + U[i] * up[c] + S[i] * s[c]));
  return [...R, ...[0, 1, 2].map(i => at[9 + i] + U[i] * .1 - (R[i] * hip[0] + R[3 + i] * hip[1] + R[6 + i] * hip[2]))];
}
/** Skinned vertices in the skeleton's rest pose. */
function bend(g, skin, mat, bones) {
  const map = skin.mats.find(x => x.mat === mat)?.map || [], I = g.tc4, W = g.tc5;
  if (!I || !W) return g;
  const tms = skin.bones.map(b => { const n = bones.get((b.name || '').toLowerCase()); return n ? mul(n.wtm, b.tm) : null; });
  const P = g.pos0, N = g.norm0, pos = new Float32Array(g.n * 3), norm = new Float32Array(g.n * 3);
  for (let v = 0; v < g.n; v++) {
    const p = [0, 1, 2].map(j => P.a[v * P.comps + j]), q = N ? [0, 1, 2].map(j => N.a[v * N.comps + j] * 2 - 1) : [0, 1, 0];
    let sum = 0;
    for (let k = 0; k < 4; k++) {
      const w = W.a[v * 4 + k]; if (w <= 0) continue;
      const id = Math.round(I.a[v * 4 + k] * (I.t === 4 ? 255 : 1)), M = tms[map.length ? map[id] : id]; if (!M) continue;
      sum += w;
      for (let r = 0; r < 3; r++) { pos[v * 3 + r] += w * (M[r] * p[0] + M[3 + r] * p[1] + M[6 + r] * p[2] + M[9 + r]); norm[v * 3 + r] += w * (M[r] * q[0] + M[3 + r] * q[1] + M[6 + r] * q[2]); }
    }
    if (sum > 0) for (let r = 0; r < 3; r++) pos[v * 3 + r] /= sum; else for (let r = 0; r < 3; r++) { pos[v * 3 + r] = p[r]; norm[v * 3 + r] = q[r]; }
  }
  return { ...g, pos0: { a: pos, comps: 3, t: 2 }, norm0: { a: norm, comps: 3, t: 2 } };
}

export function builder(A) {
  const seen = new Map();
  const model = name => {
    const k = name.toLowerCase();
    if (!A.models.has(k)) return null;
    if (!seen.has(k)) {
      if (seen.size > 24) seen.delete(seen.keys().next().value);
      const m = dynModel(load(A.models.get(k))), s = A.skeletons.get(k + '_skeleton');
      m.name = k; m.desc = A.desc.get(k); m.bones = s ? skeleton(load(s)) : null;
      seen.set(k, m);
    }
    return seen.get(k);
  };

  /** Collects draws of any number of models. */
  function stage() {
    const parts = [], notes = [];
    return {
      parts, notes,
      add(name, { at = ID, group = 'base', swap = new Map(), hidden = new Set(), lod = 0, crew = false } = {}) {
        const m = model(name);
        if (!m) { notes.push('no model ' + name); return null; }
        const texs = m.desc?.block('tex')?.p.map(([, v]) => v) || [], mats = { R: m.desc?.block('matR')?.b || [], S: m.desc?.block('matS')?.b || [] };
        const L = m.lods[Math.min(lod, m.lods.length - 1)];
        if (mats.R.some(b => /helicopter/.test(b.get('cls') || ''))) parts.heli = true;
        const put = (elems, bufs, mat, tm, node, skin) => {
          for (const e of elems) {
            const b = mat[e.mat], cls = b?.get('cls') || '';
            if (!b) { notes.push('no material ' + name + ' ' + e.mat); continue; }
            if (SKIP_CLASS.test(cls) || !e.numf) continue;
            const t = i => { const v = b.get('t' + i); if (v === undefined || v < 0) return null; const n = String(texs[v] || '').toLowerCase().replace(/[*$?].*$/, ''); return swap.get(n) || n; };
            const par = b.get('par') || '', glass = GLASS.test(cls), blend = cls === 'dynamic_alpha_blend', diff = b.get('diff');
            let g = geometry(m, bufs, e);
            if (skin && m.bones) g = bend(g, skin, e.mat, m.bones);
            const cut = /atest=(\d+)/.exec(par);
            const film = glass ? t(3) : null, tint = /golden/.test(film || '') ? GOLD : /rainbow/.test(film || '') ? RAINBOW : null;
            parts.push({ g, tm, group, node, cls, glass, blend, stage: e.stage, alb: glass ? null : t(0), nrm: glass ? null : t(2), cut: cut ? Math.max(+cut[1] / 255, .02) : 0,
              diff: tint || (glass ? (diff ? diff.slice(0, 3).map(linear) : [.6, .6, .6]) : [1, 1, 1]), film: tint ? 1 : 0, opacity: glass ? +(/opacity=([\d.]+)/.exec(par)?.[1] ?? .2) : 1 });
          }
        };
        const drawn = [];
        for (const r of L.rigids) {
          const n = (r.name || '').toLowerCase();
          if (hidden.has(n) || SKIP_NODE.test(n)) continue;
          drawn.push(n);
          put(r.elems, m.rigid, mats.R, mul(at, m.bones?.get(n)?.wtm || ID), n, null);
        }
        for (const s of L.skins) { const n = (s.name || '').toLowerCase(); if (!hidden.has(n) && (crew || !SKIP_NODE.test(n))) put(s.elems, m.skin, mats.S, at, n, s); }
        return { m, drawn };
      },
      node(m, name) { return m.bones?.get(name.toLowerCase())?.wtm; },
      /** Merge the parts. turn(x, y, z) optionally moves every point (attitude on the ground). */
      pack({ turn = null, texture, limit = () => 4096 } = {}) {
        // Glass on a propeller or rotor is a lamp cover of a few pixels that would stay behind when the blades turn.
        for (let i = parts.length - 1; i >= 0; i--) if (parts[i].glass && propOf({ node: parts[i].node })) parts.splice(i, 1);
        const tex = [], index = new Map(), missing = new Set();
        const useTex = (name, srgb) => {
          if (!name) return -1;
          const k = name + (srgb ? '|s' : '');
          if (!index.has(k)) { const t = texture(name, limit(name)); if (!t) missing.add(name); index.set(k, t ? tex.push({ ...t, srgb }) - 1 : -1); }
          return index.get(k);
        };
        const groups = new Map();
        for (const p of parts) {
          const alb = useTex(p.alb, true), nrm = useTex(p.nrm, false);
          const key = JSON.stringify([p.group, p.glass, p.blend, p.stage, alb, nrm, p.cut, p.diff, p.opacity, p.film, propOf(p)]);
          if (!groups.has(key)) groups.set(key, { p, alb, nrm, list: [] });
          groups.get(key).list.push(p);
        }
        let nv = 0, ni = 0;
        for (const { list } of groups.values()) for (const p of list) { nv += p.g.n; ni += p.g.index.length; }
        const pos = new Float32Array(nv * 3), norm = new Float32Array(nv * 3), uv = new Float32Array(nv * 2), idx = new Uint32Array(ni), draws = [];
        // Blades turn about the node axis that points along the fuselage.
        const box = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
        let v = 0, i = 0;
        const wheels = [];
        for (const { p: q, alb, nrm, list } of groups.values()) {
          const d = { group: q.group, glass: q.glass, blend: q.blend, decal: q.stage === 2 || q.stage === 3, alb, nrm, cut: q.cut, diff: [...q.diff, 1], opacity: q.opacity, film: q.film, first: i, v0: v };
          if (propOf(q)) d.prop = spinAxis(parts.filter(p => p.node === q.node && p.group === q.group), parts.heli, turn);
          for (const p of list) {
            const P = p.g.pos0, N = p.g.norm0, U = p.g.tc0, M = p.tm, us = U?.t === 6 ? 1 / 4096 : 1;
            let sag = null;
            // Everything on a rotor node bends with the blades: tip lamps are separate parts of another material.
            const blades = parts.heli ? parts.filter(b => b.cls === 'helicopter_rotor' && b.node === p.node && b.group === p.group) : [];
            if (blades.length) { let big = 1; for (const b of blades) for (let k = 0; k < b.g.n; k++) for (const j of [0, 2]) big = Math.max(big, Math.abs(b.g.pos0.a[k * b.g.pos0.comps + j])); sag = [-M[11], 0, -M[9], big]; }
            for (let k = 0; k < p.g.n; k++) {
              const x = P.a[k * P.comps], y = P.a[k * P.comps + 1], z = P.a[k * P.comps + 2];
              let a = M[0] * x + M[3] * y + M[6] * z + M[9], b = M[1] * x + M[4] * y + M[7] * z + M[10], c = M[2] * x + M[5] * y + M[8] * z + M[11];
              let o = [-c, b, -a];
              // Parked rotor blades hang down towards the tip.
              if (sag) { const r = Math.hypot(o[0] - sag[0], o[2] - sag[2]); o[1] -= .055 * r * r / sag[3]; }
              if (turn) o = turn(o, 1);
              const w = (v + k) * 3; pos[w] = o[0]; pos[w + 1] = o[1]; pos[w + 2] = o[2];
              for (let j = 0; j < 3; j++) { if (o[j] < box[j]) box[j] = o[j]; if (o[j] > box[j + 3]) box[j + 3] = o[j]; }
              if (N) {
                const n = [0, 1, 2].map(j => N.t === 4 ? N.a[k * N.comps + j] * 2 - 1 : N.a[k * N.comps + j]);
                a = M[0] * n[0] + M[3] * n[1] + M[6] * n[2]; b = M[1] * n[0] + M[4] * n[1] + M[7] * n[2]; c = M[2] * n[0] + M[5] * n[1] + M[8] * n[2];
                o = [-c, b, -a]; if (turn) o = turn(o, 0);
                norm[w] = o[0]; norm[w + 1] = o[1]; norm[w + 2] = o[2];
              }
              if (U) { uv[(v + k) * 2] = U.a[k * U.comps] * us; uv[(v + k) * 2 + 1] = U.a[k * U.comps + 1] * us; }
            }
            for (const t of p.g.index) idx[i++] = v + t;
            if (/wheel|gear|tyre|tire|skid|ski(_|\d|$)|float/i.test(p.node)) wheels.push([v, v + p.g.n]);
            v += p.g.n;
          }
          d.count = i - d.first; d.v1 = v; draws.push(d);
        }
        const blobs = [pos, norm, uv, idx].map(a => Buffer.from(a.buffer)), head = { draws, vertices: nv, indices: ni, bbox: box, wheels, heli: !!parts.heli, tex: [] };
        let at = 0;
        ['pos', 'norm', 'uv', 'index'].forEach((k, j) => { head[k] = at; at += blobs[j].length; });
        for (const t of tex) { const pad = (4 - at % 4) % 4; if (pad) { blobs.push(Buffer.alloc(pad)); at += pad; } head.tex.push({ name: t.name, fmt: t.fmt, srgb: t.srgb, mips: [{ w: t.w, h: t.h, at, n: t.data.length }] }); blobs.push(t.data); at += t.data.length; }
        const h = Buffer.from(JSON.stringify(head)), padded = Buffer.concat([h, Buffer.alloc((8 - (4 + h.length) % 8) % 8 + 0, 32)]), n = Buffer.alloc(4);
        n.writeUInt32LE(padded.length);
        return { bytes: Buffer.concat([n, padded, ...blobs]), head, missing: [...missing] };
      },
    };
  }

  /** Pose for a parked aircraft: gear at the end of the clip that puts the wheels lower (some clips run on past their "finish" label), control surfaces in line with the wing. */
  function park(m, notes) {
    const e = A.clips.get(m.name + '_anim');
    if (!m.bones || m.parked) return;
    m.parked = { gear: 0, surfaces: 0, reversed: false };
    if (!e) return;
    try {
      const c = clip(e), t0 = c.labels.start ?? 0, t1 = c.labels.finish ?? Math.max(...Object.values(c.labels)), ends = [c.sample(t1), c.sample(t0), ...[1.25, 1.5, 2, 3].map(k => c.sample(t1 * k))];
      const rest = new Map([...m.bones].map(([k, b]) => [k, b.tm]));
      const place = tm => { const moved = new Set(); for (const [k, b] of m.bones) { const t = tm(k); b.tm = t || rest.get(k); if (t || moved.has(b.parent)) moved.add(k); const p = b.parent !== null && m.bones.get(b.parent); b.wtm = p ? mul(p.wtm, b.tm) : b.wtm; } };
      const gear = s => k => /^(gear_|landing_light)/.test(k) ? s(k) : null, wheels = () => { let y = 0; for (const [k, b] of m.bones) if (/^wheel/.test(k)) y += b.wtm[10]; return y; };
      const low = ends.map(s => { place(gear(s)); return wheels(); }), pick = low.reduce((p, y, i) => y < low[p] - .05 ? i : p, 0);
      m.parked.reversed = pick === 1;
      // A surface in line with its parent has its chord along one of the parent's axes.
      const flat = new Map(), steps = [0, 1, 2, 3, 4, 5, 6, 7, 8].map(i => c.sample(t0 + (t1 - t0) * (.25 + i * .05)));
      for (const k of c.tracks.keys()) {
        if (!/^(aileron|flaperon|elevon|elevator|rudder)/.test(k) || !m.bones.has(k)) continue;
        const a = ends[0](k), z = ends[1](k); if (!a.some((v, i) => i < 9 && Math.abs(v - z[i]) > .03)) continue;
        let best = null, top = -1; for (const s of steps) { const t = s(k), v = Math.max(Math.abs(t[0]), Math.abs(t[1]), Math.abs(t[2])); if (v > top) { top = v; best = t; } }
        flat.set(k, best); m.parked.surfaces++;
      }
      const g = gear(ends[pick]);
      place(k => { const t = g(k); if (t) m.parked.gear++; return t || flat.get(k) || null; });
    } catch (x) { notes.push('pose: ' + x.message); }
  }

  /** Points of the parts whose node matches, in the final axes. */
  const points = (st, re, group = 'base') => {
    const out = [];
    for (const p of st.parts) {
      if (p.group !== group || p.glass || !re.test(p.node)) continue;
      const P = p.g.pos0, M = p.tm;
      for (let k = 0; k < p.g.n; k++) { const x = P.a[k * P.comps], y = P.a[k * P.comps + 1], z = P.a[k * P.comps + 2]; out.push([-(M[2] * x + M[5] * y + M[8] * z + M[11]), M[1] * x + M[4] * y + M[7] * z + M[10], -(M[0] * x + M[3] * y + M[6] * z + M[9])]); }
    }
    return out;
  };
  /** Pitch that puts the aircraft on its wheels: the edge of the lower hull (side view) that spans the origin. */
  function rest(st) {
    const span = a => { let lo = 1e9, hi = -1e9; for (const q of a) { if (q[2] < lo) lo = q[2]; if (q[2] > hi) hi = q[2]; } return hi - lo; };
    const lie = (p, limit) => {
      const s = p.map(q => [q[2], q[1]]).sort((a, b) => a[0] - b[0] || a[1] - b[1]), hull = [];
      for (const q of s) { while (hull.length > 1) { const [a, b] = hull.slice(-2); if ((b[0] - a[0]) * (q[1] - a[1]) - (b[1] - a[1]) * (q[0] - a[0]) <= 0) hull.pop(); else break; } hull.push(q); }
      const low = Math.min(...hull.map(q => q[1])), mid = (s[0][0] + s.at(-1)[0]) / 2, c = s[0][0] < 0 && s.at(-1)[0] > 0 ? 0 : mid;
      let e = null;
      for (let i = 1; i < hull.length; i++) if (hull[i - 1][0] <= c && hull[i][0] >= c) e = [hull[i - 1], hull[i]];
      // A wheel right under the origin gives a short edge: take the nearest long one, from that wheel to the other end.
      if (!e || e[1][0] - e[0][0] < 1) {
        const far = q => Math.max(q[0][0] - c, c - q[1][0]);
        e = hull.slice(1).map((q, i) => [hull[i], q]).filter(([a, b]) => b[0] - a[0] >= 1 && Math.abs(Math.atan2(b[1] - a[1], b[0] - a[0])) <= limit).sort((a, b) => far(a) - far(b))[0];
      }
      if (!e) return { angle: 0, floor: low };
      const angle = Math.atan2(e[1][1] - e[0][1], e[1][0] - e[0][0]);
      return Math.abs(angle) > limit ? { angle: 0, floor: low } : { angle, floor: Math.cos(angle) * e[0][1] - Math.sin(angle) * e[0][0] };
    };
    let p = points(st, /wheel|tyre|tire/i);
    if (p.length < 20 || span(p) < 1.6) p = points(st, /wheel|gear|tyre|tire|skid|ski(_|\d|$)|float/i);
    if (p.length >= 20 && span(p) >= 1.6) return lie(p, .45);
    // Fixed gear is part of the fuselage on old aircraft: let the whole airframe settle.
    const all = points(st, /^(?!prop|pilot|bip)/);
    return all.length ? lie(all, .32) : { angle: 0, floor: null };
  }

  const names = b => (b?.p || []).filter(([k]) => /node/i.test(k)).map(([, v]) => String(v).toLowerCase());
  const meshOf = path => { const w = A.blk(path); if (!w) return null; for (const b of w.walk()) { const v = b.get('mesh') || b.get('model'); if (typeof v === 'string' && v && A.models.has(v.toLowerCase())) return v.toLowerCase(); } return null; };

  /** Stage of an aircraft: 'base' (airframe and crew), 'tank' (fuel tanks and pylons), 'arms' (other default loads). */
  function unit(id) {
    const u = A.blk('gamedata/flightmodels/' + id + '.blk');
    if (!u) return null;
    const st = stage(), name = String(u.get('model') || '').toLowerCase();
    if (!A.models.has(name)) { st.notes.push('no model ' + name); return { st, name, ok: false }; }
    const swap = new Map();
    for (const k of ['skin', 'default_skin']) for (const s of u.blocks(k)) for (const r of s.blocks('replace_tex')) { const c = v => String(v || '').toLowerCase().replace(/[*$?].*$/, ''); if (r.get('to')) swap.set(c(r.get('from')), c(r.get('to'))); }
    const hidden = new Set(), slots = u.block('WeaponSlots'), loads = [], groupOf = new Map();
    for (const b of [u, u.block('commonWeapons'), slots]) for (const n of names(b?.block('HideNodes'))) hidden.add(n);
    const common = u.block('commonWeapons');
    const useSlot = (slot, preset, dflt) => {
      for (const s of slots?.blocks('WeaponSlot') || []) if (s.get('index') === slot) for (const p of s.blocks('WeaponPreset')) if (p.get('name') === preset) {
        const w = p.blocks('Weapon'), tank = w.some(x => /fuel/i.test(x.get('trigger') || '')) || /ptb|tank/i.test(p.get('iconType') + preset), group = dflt ? 'base' : tank ? 'tank' : 'arms';
        for (const n of names(p.block('HideNodes'))) hidden.add(n);
        for (const n of names(p.block('ShowNodes'))) { hidden.delete(n); if (group !== 'base') groupOf.set(n, group + ':' + slot); }
        for (const x of w) loads.push({ x, group: group === 'base' ? 'arms:0' : group + ':' + slot });
      }
    };
    for (const w of common?.blocks('Weapon') || []) if (w.get('preset')) useSlot(w.get('slot'), w.get('preset'), true);
    const preset = u.block('weapon_presets')?.blocks('preset').find(p => /default$/i.test(p.get('name') || '')) || u.block('weapon_presets')?.blocks('preset')[0];
    const def = preset && A.blk(String(preset.get('blk') || ''));
    for (const n of names(def?.block('HideNodes'))) hidden.add(n);
    for (const w of def?.blocks('Weapon') || []) if (w.get('preset')) useSlot(w.get('slot'), w.get('preset'), false); else loads.push({ x: w, group: (/fuel/i.test(w.get('trigger') || '') ? 'tank' : 'arms') + ':0' });
    park(model(name), st.notes);
    const main = st.add(name, { swap, hidden });
    for (const p of st.parts) if (groupOf.has(p.node)) p.group = groupOf.get(p.node);
      // Old aircraft have bomb and rocket racks that the game shows only with a load on them.
      else if (/^pylon_(bomb|rocket)/.test(p.node)) p.group = 'arms:' + p.node.replace(/\d+$/, '');
    for (const { x, group } of loads) {
      const path = String(x.get('blk') || ''), node = x.get('emitter');
      if (!node || !x.get('external') && !/rocketguns|bombguns|drop_tank|containers|torpedoes/i.test(path) || /countermeasure|dummy|\/(gun|cannon)/i.test(path)) continue;
      const mesh = meshOf(path), at = main.m.bones?.get(String(node).toLowerCase())?.wtm;
      if (mesh && at) st.add(mesh, { at, group, swap });
    }
    // Crew: the detailed figure takes the seat of the simple attached one.
    const seats = [], ik = u.b.filter(b => /^ik/i.test(b.name) && b.get('model')).map(b => String(b.get('model')).toLowerCase().replace(/_char$/, '')), where = new Set();
    for (const [k, v] of u.block('attach')?.p || []) {
      const at = /pilot|gunner/i.test(k) && main.m.bones?.get(k.toLowerCase())?.wtm;
      if (!at) continue;
      const plain = String(v).toLowerCase(), fig = [/pilot|^gunner1$/i.test(k) ? ik[0] : null, plain.replace(/_\d+$/, '')].find(f => f && A.skeletons.has(f + '_skeleton') && A.models.has(f));
      const at2 = fig && seatFigure(at, model(fig).bones);
      if (at2) { st.add(fig, { at: at2, crew: true }); seats.push(fig); } else if (A.models.has(plain)) { st.add(plain, { at }); where.add(k); }
    }
    st.crew = seats.length + '+' + where.size;
    return { st, name, ok: true, swap, hidden, parked: main.m.parked };
  }

  function weapon(id) {
    const path = 'gamedata/weapons/rocketguns/' + id + '.blk', w = A.blk(path), mesh = w && (w.get('mesh') ? String(w.get('mesh')).toLowerCase() : meshOf(path));
    if (!mesh) return null;
    const st = stage(), r = w.block('rocket') || w.b.find(b => b.get('caliber'));
    const deployed = [w.get('meshDeployed'), w.get('mesh_deployed'), r?.get('meshDeployed'), mesh + '_deployed'].find(v => v && A.models.has(String(v).toLowerCase()));
    const name = deployed ? String(deployed).toLowerCase() : mesh, ok = !!st.add(name);
    return { st, name, ok, roll: w.get('rollForDemonstration'), length: r?.get('length'), caliber: r?.get('caliber'), blk: w };
  }
  return { model, stage, rest, unit, weapon, points };
}
export const turnBy = (angle, floor) => { const c = Math.cos(angle), s = Math.sin(angle); return ([x, y, z], w) => [x, c * y - s * z - (w ? floor || 0 : 0), s * y + c * z]; };

/** Turn a weapon so that its nose points to the upper right and towards the viewer (+Z), with its fins well visible. */
export function pose(points, lean = 24) {
  const s = Math.sin(lean * Math.PI / 180), c = Math.cos(lean * Math.PI / 180), d = [c * Math.SQRT1_2, c * Math.SQRT1_2, s];
  // Fin tips: how the outline repeats round the body, four times or twice.
  const mid = [0, 1].map(i => { let lo = 1e9, hi = -1e9; for (const p of points) { if (p[i] < lo) lo = p[i]; if (p[i] > hi) hi = p[i]; } return (lo + hi) / 2; });
  const r = points.map(p => Math.hypot(p[0] - mid[0], p[1] - mid[1])), top = r.reduce((a, b) => Math.max(a, b), 0), sum = { 2: [0, 0], 4: [0, 0] };
  let n = 0;
  points.forEach((p, i) => { if (r[i] < top * .82) return; const a = Math.atan2(p[1] - mid[1], p[0] - mid[0]); n++; for (const k of [2, 4]) { sum[k][0] += Math.cos(k * a); sum[k][1] += Math.sin(k * a); } });
  const power = k => Math.hypot(...sum[k]) / Math.max(n, 1), k = power(4) > .5 ? 4 : power(2) > .5 ? 2 : 0;
  // One pair of fins lies 24 degrees off the picture plane, so that no fin is seen edge-on.
  const step = 360 / (k || 1), fin = k ? Math.atan2(sum[k][1], sum[k][0]) / k * 180 / Math.PI : 0, want = 24;
  let roll = k ? want - fin : 0; if (k) roll -= Math.round(roll / step) * step;
  const a = roll * Math.PI / 180, ca = Math.cos(a), sa = Math.sin(a);
  // Right-handed frame: side lies in the picture plane, up leans back.
  const side = [Math.SQRT1_2, -Math.SQRT1_2, 0], up = [side[1] * d[2] - side[2] * d[1], side[2] * d[0] - side[0] * d[2], side[0] * d[1] - side[1] * d[0]];
  const turn = ([x, y, z], w) => { const X = x - (w ? mid[0] : 0), Y = y - (w ? mid[1] : 0), u = ca * X - sa * Y, v = sa * X + ca * Y; return [0, 1, 2].map(i => side[i] * u + up[i] * v - d[i] * z); };
  return { turn, fins: k, roll };
}
