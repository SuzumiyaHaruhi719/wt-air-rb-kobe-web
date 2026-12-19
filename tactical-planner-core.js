// War Thunder offline replay planner. The lattice, shot game and two Bellman
// sweeps mirror algorithm/bvr_kdr_planner. No roster data or runtime hooks.
const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;
const G0 = 9.80665;
const TIME_STAGES = [0, 30, 60, 90, 120, 150, 180, 240, 300, 360, 420, 510];
const STATIONS = [0, 0.05, 0.115, 0.19, 0.25, 0.33, 0.40, 0.47, 0.54, 0.60];
const LANES = [-0.42, -0.33, -0.24, -0.155, -0.072, 0, 0.072, 0.155, 0.24, 0.33, 0.42];
const BANDS = [1400, 3350, 5550, 7900, 9500];
const SPEEDS = [0.88, 1.06, 1.23, 1.40, 1.55, 1.70, 1.84, 1.92];
const ALIVE = [0, 5, 16, 16, 16, 15, 11.5, 7.5, 5, 3.4, 2.2, 1.4];
const BLEED = [0.035, 0.19, 0.22, 0.025, 0.14];
const DRAG = 0, NOTCH = 1, MASK = 2, CRANK = 3, DECK = 4;
const ALPHA = 0.92, E_MIN = 2, PRIOR_K = 120;
const XY = STATIONS.length * LANES.length, NV = SPEEDS.length * BANDS.length;
const N = (NV + 1) * XY, START = NV * XY + LANES.indexOf(0);
const MIN_SAFE_AGL = 180;

export const MCM_LABELS = {
  ENERGY_DRAG: '高空斜向俯冲能量拖带',
  DOPPLER_NOTCH: '三九下视凹口 + 箔条 + 正交破 INS',
  RIDGE_MASK: '高/中空山脊地形视线遮蔽',
  FPOLE_CRANK: '偏置导引 F-Pole + 预置脱离角',
  LOW_MULTIPATH: '贴地 <60m 多路径规避 [高打低击穿劣势]',
};

export const PROFILE_ORDER = [
  'f15ex_120c',
  'ef2000_amraam',
  'rafale_mica',
  'su30sm_r77_1',
  'j10_pl12',
  'f14_fakour',
  'sarh_127',
];

const clip = (x, lo, hi) => (x < lo ? lo : x > hi ? hi : x);
const normDeg = a => ((a % 360) + 360) % 360;
const roundDeg = a => Math.round(normDeg(a)) % 360;
const angDiff = (a, b) => Math.abs((((a - b + 180) % 360) + 360) % 360 - 180);
const bearingDeg = (x0, z0, x1, z1) => normDeg(Math.atan2(x1 - x0, z1 - z0) * RAD2DEG);
const ACTIONS = Object.keys(MCM_LABELS);
const sound = h => Math.sqrt(1.4 * 287.053 * (288.15 - 0.0065 * Math.min(11000, h)));
function cruiseLimit(prof, h) {
  const f = clip(h / 9000, 0, 1);
  const level = prof.mach_sl_max + (prof.mach_alt_max - prof.mach_sl_max) * f ** 0.85;
  return (0.93 - 0.08 * f) * level * Math.max(0.75, 1 - 0.04 * Math.max(0, h - 9500) / 1000);
}

export function parseRoutesPack(bytes) {
  if (bytes.length < 12 || String.fromCharCode(...bytes.subarray(0, 4)) !== 'WTRK') {
    throw Error('WTRK 物理核格式不匹配');
  }
  const hlen = new DataView(bytes.buffer, bytes.byteOffset).getUint32(4, true);
  const bodyStart = 8 + hlen;
  if (bodyStart > bytes.length) throw Error('WTRK 清单长度异常');
  const header = JSON.parse(new TextDecoder().decode(bytes.subarray(8, bodyStart)));
  const blob = bytes.subarray(bodyStart);
  const maps = {};
  for (const [id, m] of Object.entries(header.maps)) {
    const n2 = m.n * m.n;
    const base = m.offset;
    const meanBytes = blob.slice(base, base + m.mean_bytes);
    const peakBytes = blob.slice(base + m.mean_bytes, base + m.mean_bytes + m.peak_bytes);
    const roughU8 = blob.slice(base + m.mean_bytes + m.peak_bytes, base + m.mean_bytes + m.peak_bytes + m.rough_bytes);
    const meanU16 = new Uint16Array(meanBytes.buffer, meanBytes.byteOffset, n2);
    const peakU16 = new Uint16Array(peakBytes.buffer, peakBytes.byteOffset, n2);
    maps[id] = { ...m, meanU16, peakU16, roughU8 };
  }
  return { header, maps };
}

const terrainCache = new WeakMap();
function makeTerrainSampler(m) {
  if (terrainCache.has(m)) return terrainCache.get(m);
  const [x0, z0, x1, z1] = m.bounds;
  const invX = 1 / (x1 - x0), invZ = 1 / (z1 - z0);
  const n = m.n, lo = m.lo, span = Math.max(1, m.hi - m.lo), water = m.water;
  const peak = new Float64Array(n*n), mean = new Float64Array(n*n);
  for (let k = 0; k < n*n; k++) {
    peak[k] = Math.max(water, lo + m.peakU16[k] / 65535 * span);
    mean[k] = Math.max(water, lo + m.meanU16[k] / 65535 * span);
  }
  const colScale = n * invX, rowScale = n * invZ;
  const idx = (x, z) => {
    const u = (x - x0) * invX;
    const v = (z1 - z) * invZ;
    const r = clip(Math.floor(v * n), 0, n - 1);
    const c = clip(Math.floor(u * n), 0, n - 1);
    return r * n + c;
  };
  const elev = (x, z, high = true) => (high ? peak : mean)[idx(x, z)];
  const rough = (x, z) => m.roughU8[idx(x, z)];
  const segmentClearanceOk = (ax, az, ah, bx, bz, bh, minAgl = MIN_SAFE_AGL, steps = 12) => {
    if (Math.min(ah, bh) >= m.hi + minAgl) return true;
    // Walk all intersected peak cells as well as the 12 stations. Linear
    // altitude attains its minimum at one end of each cell interval.
    const u = (ax-x0)/(x1-x0)*n, v = (z1-az)/(z1-z0)*n;
    const du = (bx-ax)/(x1-x0)*n, dv = (az-bz)/(z1-z0)*n, dh = bh-ah;
    let col = clip(Math.floor(u), 0, n-1), row = clip(Math.floor(v), 0, n-1);
    const dc = du > 0 ? 1 : -1, dr = dv > 0 ? 1 : -1;
    let tx = du ? (col + (du > 0) - u)/du : Infinity;
    let tz = dv ? (row + (dv > 0) - v)/dv : Infinity;
    const sx = 1/Math.abs(du), sz = 1/Math.abs(dv);
    let k = 1, prev = 0;
    for (;;) {
      const station = k / steps, end = Math.min(station, tx, tz);
      const low = ah + dh * (dh >= 0 ? prev : end);
      if (low < peak[row*n+col] + minAgl) return false;
      if (end >= 1) return bh >= elev(bx, bz) + minAgl;
      if (Math.abs(tx-tz) < 1e-12 && end === Math.min(tx,tz) &&
          col+dc >= 0 && col+dc < n && row+dr >= 0 && row+dr < n &&
          low < Math.max(peak[row*n+col+dc], peak[(row+dr)*n+col]) + minAgl) return false;
      if (end === tx) { col = clip(col+dc, 0, n-1); tx += sx; }
      if (end === tz) { row = clip(row+dr, 0, n-1); tz += sz; }
      if (end === station) k++;
      prev = end;
    }
  };
  // Both ends are inside the convex map. Indices stay nonnegative.
  // No interpolated object per ray sample on the terrain-limited maps.
  const raycastBlocked = (tx, ty, tz, ox, oy, oz, steps = 20, clearance = 20, any = false) => {
    let maxRidge = water, blocked = false;
    const dx = ox - tx, dy = oy - ty, dz = oz - tz;
    for (let i = 1; i < steps; i++) {
      const f = i / steps;
      const col = Math.min(n - 1, ((tx + dx*f - x0)*colScale) | 0);
      const row = Math.min(n - 1, ((z1 - (tz + dz*f))*rowScale) | 0);
      const g = peak[row * n + col];
      if (g > maxRidge) maxRidge = g;
      if (g + clearance > ty + dy * f) {
        if (any) return true;
        blocked = true;
      }
    }
    return any ? false : { blocked, maxRidge };
  };
  const ridgeSites = (ox, oz, oAlt, tx, tz, tAlt) => {
    if (m.hi - water < 950) return null;
    const brgT = Math.atan2(tx - ox, tz - oz);
    let sites = null;
    for (const off of [-125, -105, -85, -65, 65, 85, 105, 125]) {
      const ang = brgT + off * DEG2RAD;
      for (const d of [3500, 6000, 9500]) {
        const ex = ox + Math.sin(ang) * d, ez = oz + Math.cos(ang) * d;
        if (ex <= x0 + 2500 || ex >= x1 - 2500 || ez <= z0 + 2500 || ez >= z1 - 2500) continue;
        const gEnd = elev(ex, ez, true);
        const maskAlt = Math.max(gEnd + 450, Math.min(oAlt - 650, m.hi - 150));
        if (maskAlt < water + 1000 || Math.abs(oAlt - maskAlt) > d * 0.55) continue;
        const required = Math.max(water + 1050, gEnd + 250);
        if (m.hi < required || Math.min(tAlt, maskAlt) >= m.hi + 20) continue;
        const rc = raycastBlocked(tx, tAlt, tz, ex, maskAlt, ez, 20, 20);
        if (rc.blocked && rc.maxRidge >= required && segmentClearanceOk(ox, oz, oAlt, ex, ez, maskAlt, 181)) {
          if (!sites) sites = [];
          sites.push({
            distance: Math.hypot(d, oAlt - maskAlt),
            ridge_peak_m: Math.round(rc.maxRidge),
            ridge_dist_km: +(d / 1000).toFixed(1),
            escape_bearing_deg: roundDeg(ang * RAD2DEG),
            mask_u: +((Math.round(ex) - x0) * invX).toFixed(4),
            mask_v: +((z1 - Math.round(ez)) * invZ).toFixed(4),
            mask_alt_m: Math.round(maskAlt),
          });
          break;
        }
      }
    }
    return sites;
  };
  const sampler = { elev, rough, segmentClearanceOk, raycastBlocked, ridgeSites, water, ridgeScore: m.ridge_score, hi: m.hi };
  terrainCache.set(m, sampler);
  return sampler;
}

function evalMultipath(ownAgl, shooterAlt, horizRange, roughM, proxR = 12, irccmThreat = 0.35) {
  const agl = Math.max(5, ownAgl);
  const dh = Math.max(0, shooterAlt - agl);
  const geomDive = Math.atan2(dh, Math.max(800, horizRange)) * RAD2DEG;
  const loftBoost = 18 * Math.min(1, dh / 6000) * Math.min(1, horizRange / 22000);
  const thetaDive = Math.min(72, geomDive + loftBoost);
  const mpActive = agl >= 65 ? 0 : agl <= 45 ? 1 : (65 - agl) / 20;
  const mpMiss = agl * 0.85 * Math.cos(thetaDive * DEG2RAD) * mpActive;
  const effSplash = proxR * 1.45 + 6;
  const pTopdown = 1 / (1 + Math.exp((mpMiss - effSplash) / 6.5));
  const bumpRisk = Math.min(0.55, Math.max(0, (roughM - 6) / 52)) * mpActive;
  const roofHaz = Math.min(0.42, 0.10 + 0.30 * irccmThreat + 0.14 * (dh / 8000));
  const pKillR = Math.min(0.92, (0.14 + 0.68 * pTopdown) * (1 - 0.50 * mpActive * (1 - pTopdown)) + 0.42 * bumpRisk);
  const pSurv = clip((1 - pKillR) * (1 - 0.55 * roofHaz), 0.18, 0.86);
  const upwardMult = dh >= 5000 ? 0.48 : 0.55 + 0.45 * Math.max(0, 1 - dh / 5000);
  return { thetaDive, mpMiss, pTopdown, bumpRisk, roofHaz, pSurv, upwardMult };
}

function interpThreat(threatGrid, hEn, hOwn) {
  let r0 = 0;
  while (r0 < threatGrid.length - 2 && threatGrid[r0 + 1][0].h_en < hEn) r0++;
  const r1 = Math.min(threatGrid.length - 1, r0 + 1);
  const e0 = threatGrid[r0][0].h_en, e1 = threatGrid[r1][0].h_en;
  const fr = e1 <= e0 ? 0 : clip((hEn - e0) / (e1 - e0), 0, 1);

  const interpRow = row => {
    let c0 = 0;
    while (c0 < row.length - 2 && row[c0 + 1].h_own < hOwn) c0++;
    const c1 = Math.min(row.length - 1, c0 + 1);
    const a0 = row[c0], a1 = row[c1];
    const fc = a1.h_own <= a0.h_own ? 0 : clip((hOwn - a0.h_own) / (a1.h_own - a0.h_own), 0, 1);
    return {
      r_max: a0.r_max + (a1.r_max - a0.r_max) * fc,
      r_mar: a0.r_mar + (a1.r_mar - a0.r_mar) * fc,
      r_nez: a0.r_nez + (a1.r_nez - a0.r_nez) * fc,
      dive_deg: a0.dive_deg + (a1.dive_deg - a0.dive_deg) * fc,
      tti_28k: a0.tti_28k + (a1.tti_28k - a0.tti_28k) * fc,
    };
  };
  const v0 = interpRow(threatGrid[r0]), v1 = interpRow(threatGrid[r1]);
  return {
    r_max: v0.r_max + (v1.r_max - v0.r_max) * fr,
    r_mar: v0.r_mar + (v1.r_mar - v0.r_mar) * fr,
    r_nez: v0.r_nez + (v1.r_nez - v0.r_nez) * fr,
    dive_deg: v0.dive_deg + (v1.dive_deg - v0.dive_deg) * fr,
    tti_28k: v0.tti_28k + (v1.tti_28k - v0.tti_28k) * fr,
  };
}

function interpOffEnv(prof, hOwn, hEn) {
  const interpTbl = tbl => {
    let i0 = 0;
    while (i0 < tbl.length - 2 && tbl[i0 + 1].alt < hOwn) i0++;
    const i1 = Math.min(tbl.length - 1, i0 + 1);
    const a0 = tbl[i0], a1 = tbl[i1];
    const f = a1.alt <= a0.alt ? 0 : clip((hOwn - a0.alt) / (a1.alt - a0.alt), 0, 1);
    return {
      r_max: a0.r_max + (a1.r_max - a0.r_max) * f,
      r_mar: a0.r_mar + (a1.r_mar - a0.r_mar) * f,
      r_nez: a0.r_nez + (a1.r_nez - a0.r_nez) * f,
      hold_force_s: a0.hold_force_s + (a1.hold_force_s - a0.hold_force_s) * f,
      m_launch: a0.m_launch + (a1.m_launch - a0.m_launch) * f,
      m_fast: a0.m_fast + (a1.m_fast - a0.m_fast) * f,
      r_mar_fast: a0.r_mar_fast + (a1.r_mar_fast - a0.r_mar_fast) * f,
      r_fast: a0.r_fast + (a1.r_fast - a0.r_fast) * f,
      hold_fast_s: a0.hold_fast_s + (a1.hold_fast_s - a0.hold_fast_s) * f,
      tti_32k: a0.tti_32k + (a1.tti_32k - a0.tti_32k) * f,
    };
  };
  const hi = interpTbl(prof.off_vs_high), lo = interpTbl(prof.off_vs_low);
  const wHi = clip((hEn - 500) / 7000, 0, 1);
  return {
    r_max: lo.r_max + (hi.r_max - lo.r_max) * wHi,
    r_mar: lo.r_mar + (hi.r_mar - lo.r_mar) * wHi,
    r_nez: lo.r_nez + (hi.r_nez - lo.r_nez) * wHi,
    hold_force_s: lo.hold_force_s + (hi.hold_force_s - lo.hold_force_s) * wHi,
    m_launch: lo.m_launch + (hi.m_launch - lo.m_launch) * wHi,
    m_fast: lo.m_fast + (hi.m_fast - lo.m_fast) * wHi,
    r_mar_fast: lo.r_mar_fast + (hi.r_mar_fast - lo.r_mar_fast) * wHi,
    r_fast: lo.r_fast + (hi.r_fast - lo.r_fast) * wHi,
    hold_fast_s: lo.hold_fast_s + (hi.hold_fast_s - lo.hold_fast_s) * wHi,
    tti_32k: lo.tti_32k + (hi.tti_32k - lo.tti_32k) * wHi,
  };
}

function interpPs(prof, tableKey, altM, mach) {
  const alts = prof.alt_grid, machs = prof.mach_grid, tbl = prof[tableKey];
  let r0 = 0;
  while (r0 < alts.length - 2 && alts[r0 + 1] < altM) r0++;
  const r1 = Math.min(alts.length - 1, r0 + 1);
  const fr = alts[r1] <= alts[r0] ? 0 : clip((altM - alts[r0]) / (alts[r1] - alts[r0]), 0, 1);
  let c0 = 0;
  while (c0 < machs.length - 2 && machs[c0 + 1] < mach) c0++;
  const c1 = Math.min(machs.length - 1, c0 + 1);
  const fc = machs[c1] <= machs[c0] ? 0 : clip((mach - machs[c0]) / (machs[c1] - machs[c0]), 0, 1);
  const v0 = tbl[r0][c0] + (tbl[r0][c1] - tbl[r0][c0]) * fc;
  const v1 = tbl[r1][c0] + (tbl[r1][c1] - tbl[r1][c0]) * fc;
  return v0 + (v1 - v0) * fr;
}

function applies(grp, opt, scope, era) {
  if (grp.scene !== opt.scene) return false;
  if (opt.br === 'top' ? grp.br === 0 : opt.br !== 'all' && grp.br !== Number(opt.br)) return false;
  return scope === 4 || (scope === 3 ? (era === '2.61' ? grp.age === 4 : grp.age <= 3) : grp.age <= scope);
}

function selectionKey(meta, opt) {
  // During the first day of a game version all four scopes can contain
  // exactly the same replay groups. Reuse geometry only for identical data.
  const ids = meta.groups.filter(g => applies(g, opt, opt.scope, opt.era)).map(g => g.i);
  return [opt.scene, opt.team, opt.br, ids.join(',')].join('|');
}

export function extractDynamicWeights(wtm2Pack, opt) {
  const { meta, data } = wtm2Pack;
  const { g, fields, offsets } = data;
  const slots = g * g;
  const [keys, nn, mm, , , , unresolved] = fields;
  const enemyT = opt.team === 1 ? 1 : 0;
  const ownT = 1 - enemyT;

  const agg = (scope, era) => {
    const groups = meta.groups.filter(grp => applies(grp, opt, scope, era));
    const matches = groups.reduce((s, h) => s + h.sides[0][0], 0);
    const enPos = new Float32Array(12 * slots);
    const enHigh = new Float32Array(12 * slots);
    const enLaunch = new Float32Array(12 * slots);
    const ownDeath = new Float32Array(12 * slots);
    const winOwn = new Float32Array(slots);
    const totOwn = new Float32Array(slots);
    const altEarly = [0, 0, 0, 0];
    let flSum = 0, flN = 0, lnSum = 0, lnN = 0;
    const tsMid = [15, 45, 75, 105, 135, 165, 210, 270, 330, 390, 480, 560];

    for (const grp of groups) {
      const idx0 = grp.i * 10;
      for (let j = offsets[idx0]; j < offsets[idx0 + 1]; j++) {
        const k = keys[j], a = Math.floor(k / slots), t = a % 2, cell = k % slots;
        const alt = (a >> 1) & 3, slRaw = (a >> 3) % 13, sl = slRaw > 7 ? slRaw - 1 : slRaw;
        const n = nn[j], m = mm[j];
        if (t === enemyT) {
          enPos[sl * slots + cell] += n;
          if (alt === 3) enHigh[sl * slots + cell] += n;
          if (sl >= 1 && sl <= 4) altEarly[alt] += n;
        } else {
          winOwn[cell] += m;
          totOwn[cell] += n - unresolved[j]; // Only resolved games inform WR.
        }
      }
      for (let kind = 1; kind <= 3; kind++) {
        const idx = grp.i * 10 + kind;
        for (let j = offsets[idx]; j < offsets[idx + 1]; j++) {
          const k = keys[j], a = Math.floor(k / slots);
          if ((a % 2) !== enemyT) continue;
          const cell = k % slots, slRaw = (a >> 3) % 13, sl = slRaw > 7 ? slRaw - 1 : slRaw;
          const n = nn[j];
          enLaunch[sl * slots + cell] += n;
          if (sl >= 1 && sl <= 5) { lnSum += tsMid[sl] * n; lnN += n; }
        }
      }
      for (let kind = 4; kind <= 7; kind++) {
        const idx = grp.i * 10 + kind;
        for (let j = offsets[idx]; j < offsets[idx + 1]; j++) {
          const k = keys[j], a = Math.floor(k / slots);
          if ((a % 2) !== ownT) continue;
          const cell = k % slots, slRaw = (a >> 3) % 13, sl = slRaw > 7 ? slRaw - 1 : slRaw;
          ownDeath[sl * slots + cell] += nn[j];
        }
      }
      const idx8 = grp.i * 10 + 8;
      for (let j = offsets[idx8]; j < offsets[idx8 + 1]; j++) {
        const k = keys[j], a = Math.floor(k / slots);
        if ((a % 2) !== ownT) continue;
        flSum += mm[j]; flN += nn[j];
      }
    }

    const totE = Math.max(1, altEarly[0] + altEarly[1] + altEarly[2] + altEarly[3]);
    const highAltShare = altEarly[3] / totE;
    const wave1Eta = clip(flN >= 5 ? flSum / flN : (lnN >= 5 ? lnSum / lnN : 82), 48, 145);

    let wAll = 0, tAll = 0;
    for (let i = 0; i < slots; i++) { wAll += winOwn[i]; tAll += totOwn[i]; }
    const baseWr = tAll ? wAll / tAll : 0.5;
    const winDelta = new Float32Array(slots);
    for (let i = 0; i < slots; i++) winDelta[i] = (winOwn[i] + 15 * baseWr) / (totOwn[i] + 15) - baseWr;

    return { matches, enPos, enHigh, enLaunch, ownDeath, winDelta, highAltShare, wave1Eta };
  };

  let active = agg(opt.scope, opt.era);
  const baseline = opt.scope === 3 && opt.era === '2.63' ? active : agg(3, '2.63');
  if (active.matches === 0 && baseline.matches > 0) active = { ...baseline, matches: 0 };

  return {
    g,
    bounds: meta.bounds,
    layout: meta.layouts[Math.min(opt.scene, meta.layouts.length - 1)],
    active,
    baseline,
  };
}

function spawnAxis(layout, bounds, team) {
  const center = t => {
    const s = layout.spawn?.find(a => a[0] === t && !a[5]);
    if (s) return [s[1], s[2]];
    const f = layout.af?.find(a => a[0] === t);
    return f ? [(f[1] + f[3]) / 2, (f[2] + f[4]) / 2] : null;
  };
  const [x0, z0, x1, z1] = bounds;
  let a = center(team), b = center(3 - team);
  if (!a || !b) {
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, sp = 0.65 * (x1 - x0);
    a = team === 1 ? [cx - sp / 2, cz] : [cx + sp / 2, cz];
    b = team === 1 ? [cx + sp / 2, cz] : [cx - sp / 2, cz];
  }
  const dx = b[0] - a[0], dz = b[1] - a[1], d = Math.max(10000, Math.hypot(dx, dz));
  return { sx: a[0], sz: a[1], ex: b[0], ez: b[1], ux: dx / d, uz: dz / d, span: d };
}

function projectAceCorridor(aceRaw, sx, sz, ux, uz, lx, lz, span, bounds) {
  if (!aceRaw?.corridor) return null;
  const [x0, z0, x1, z1] = bounds;
  const corridor = aceRaw.corridor.map(sl => {
    if (!sl) return null;
    if (sl.prog != null && sl.lat != null) {
      const ax = sx + ux * (span * sl.prog) + lx * (span * sl.lat);
      const az = sz + uz * (span * sl.prog) + lz * (span * sl.lat);
      const u = clip((ax - x0) / (x1 - x0), 0.01, 0.99);
      const v = clip((z1 - az) / (z1 - z0), 0.01, 0.99);
      return { ...sl, u: +u.toFixed(4), v: +v.toFixed(4), x: Math.round(ax), z: Math.round(az) };
    }
    return { ...sl };
  });
  return { ...aceRaw, corridor };
}

function clustersForSlice(w, ti, axis, terrain, confidence) {
  const { g, bounds, active } = w, { ux, uz, span, ex, ez } = axis;
  const [x0, z0, x1, z1] = bounds;
  const { enPos, enHigh, enLaunch, highAltShare } = active;
  ti = Math.min(ti, 10); // 540+ is outside the control horizon.
  const slots = g * g, off = ti * slots;
  let mx = 0, mz = 0, total = 0;
  const groups = new Float64Array(6 * 6);
  for (let j = 0; j < slots; j++) {
    const mass = enPos[off+j] + 1.5 * enLaunch[off+j];
    if (!mass) continue;
    mx += mass * ((j % g + 0.5) / g);
    mz += mass * ((Math.floor(j / g) + 0.5) / g);
    total += mass;
  }
  if (total) {
    mx /= total;
    mz /= total;
    for (let j = 0; j < slots; j++) {
      const n = enPos[off+j], launch = enLaunch[off+j], mass = n + 1.5 * launch;
      if (!mass) continue;
      const u = (j % g + 0.5) / g, v = (Math.floor(j / g) + 0.5) / g;
      const dx = Math.round((u-mx) * 1e6), dv = Math.round((v-mz) * 1e6);
      const sector = Math.abs(dx) >= 1.73205 * Math.abs(dv) ? (dx >= 0 ? 0 : 3) :
        dv >= 0 ? (dx >= 0 ? 1 : 2) : (dx >= 0 ? 5 : 4);
      const k = 6 * sector;
      groups[k] += mass;
      groups[k+1] += mass * u;
      groups[k+2] += mass * v;
      groups[k+3] += Math.min(n, enHigh[off+j]);
      groups[k+4] += n;
      groups[k+5] += launch;
    }
  } else {
    const advance = Math.min(0.57 * span, TIME_STAGES[ti] * 310);
    mx = (ex - ux * advance - x0) / (x1 - x0);
    mz = (z1 - ez + uz * advance) / (z1 - z0);
    confidence = 0;
  }
  const out = [];
  function add(u, v, weight, hi, launch, prior) {
    u = clip(u, 0.002, 0.998);
    v = clip(v, 0.002, 0.998);
    const x = x0 + u * (x1 - x0), z = z1 - v * (z1 - z0);
    const alt = Math.max(terrain.elev(x, z) + 500, 2200 + 6300 * hi);
    // Keep world coordinates at full precision for geometry. Normalized
    // display coordinates have millimetre precision on the replay maps.
    out.push({ x, z, u: +u.toFixed(8), v: +v.toFixed(8), alt, mach: 1.05 + 0.27 * hi, weight, launch, prior });
  }
  let share = 0.5, rate = 0;
  for (let i = 0; i < groups.length; i += 6) {
    const mass = groups[i];
    if (!mass) continue;
    share = (groups[i+3] + 2 * highAltShare) / (groups[i+4] + 2);
    rate = Math.min(1, 5 * groups[i+5] / Math.max(1, groups[i+4]));
    add(groups[i+1] / mass, groups[i+2] / mass, confidence * mass / total, share, rate, false);
  }
  if (out.length < 2) {
    out.length = 0;
    const d = Math.min(0.22 / g, 0.022);
    for (const sign of [-1, 1]) add(mx + sign * uz * d, mz + sign * ux * d, 0.5 * confidence, share, rate, false);
  }
  for (const sign of [-1, 1]) {
    add(mx + sign * uz * 0.15 * span / (x1-x0), mz + sign * ux * 0.15 * span / (z1-z0),
        (1-confidence) * 0.5, 0.72, 1, true);
  }
  return out.sort((a, b) => b.weight - a.weight);
}

function acePrior(aces, level, layout, team) {
  const lv = aces?.by_level?.[level];
  const mission = lv?.missions?.[layout.mission || '']?.sides?.[team];
  const side = mission?.matches >= 3 ? mission : lv?.sides?.[team];
  let total = 0, sum = 0;
  for (const ace of Object.values(aces?.by_ace || {})) {
    total += ace.mcm_events;
    sum += ace.mcm_events * ace.mcm_split.drag_pct;
  }
  const n = side?.mcm_events || 0;
  const base = (12 * (total ? sum/total : 0.5) + (n ? n * side.mcm_split.drag_pct : 0)) / (12 + n);
  const drag = TIME_STAGES.map((t, i) => {
    let d = 0, notch = 0, low = 0;
    const byAce = {};
    for (const [key,a] of Object.entries(aces?.node_samples?.by_ace || {})) {
      const actions = a.rows[i].actions;
      const n = actions.drag + actions.notch_ridge + actions.low_deck;
      byAce[key] = { label: a.label, events: n, drag_pct: n ? actions.drag/n : null,
        notch_ridge_pct: n ? actions.notch_ridge/n : null, low_deck_pct: n ? actions.low_deck/n : null };
      d += actions.drag;
      notch += actions.notch_ridge;
      low += actions.low_deck;
    }
    const events = d + notch + low;
    return { t, events, by_ace: byAce, drag_pct: events ? d/events : null, notch_ridge_pct: events ? notch/events : null,
      low_deck_pct: events ? low/events : null, prior: (d + 24 * base) / (events + 24) };
  });
  return { side, drag };
}

function alignment(row, prog, lat, h, m) {
  if (!row) return 0;
  const d2 = ((prog - row.prog) / Math.max(0.058, row.rprog)) ** 2 +
    ((lat - row.lat) / Math.max(0.08, row.rlat)) ** 2 +
    ((h - row.alt_p50) / 2350) ** 2 + ((m - row.mach_p50) / 0.38) ** 2;
  return row.n / (row.n + 18) / (1 + 0.5 * d2);
}

// Each field owns a fixed scratch array. No arrays or objects in the
// contact/action loop. Only the four UI milestones materialize options.
function fieldBuffer() {
  const v = n => new Float64Array(n);
  return {
    r: v(8), nx: v(8), nz: v(8), lambda: v(8), pressure: v(8), inside: v(8),
    visible: v(8), wvr: v(8), cost: v(8), first: v(8), index: v(5), bonus: v(5),
    valid: v(5), hazard: v(5), primaryHazard: v(5), pay: v(5), regret: v(5),
    matrix: v(15), mix: v(3), opt: v(3), p: 0, load: 0, tti: 0, best: 0, kr: 0, wr: 0, cw: 0,
  };
}

function contactField(f, x, z, h, cells, incoming, terrain, alive) {
  let biggest = -1, primary = 0;
  for (let i = 0; i < cells.length; i++) {
    const c = cells[i], env = incoming[i];
    const dx = c.x-x, dz = c.z-z, dh = c.alt-h;
    const r = Math.max(1, Math.sqrt(dx*dx + dz*dz + dh*dh));
    const mar = env.r_mar, nez = env.r_nez;
    const pressure = clip((env.r_max - r) / Math.max(1000, env.r_max - mar), 0, 1);
    const inside = clip((Math.max(mar, nez) * 1.19 - r) / Math.max(1000, mar * 0.50), 0, 1);
    const visible = Math.min(c.alt, h) > terrain.hi + 20 ||
      !terrain.raycastBlocked(c.x, c.alt, c.z, x, h, z, 12, 20, true);
    const rate = 0.064 * pressure ** 3 + 0.46 * inside + 0.18 * clip(1 - r / Math.max(1, nez), 0, 1);
    const load = alive == null ? Math.max(1, c.weight) :
      visible ? alive * c.weight * rate * (0.90 + 0.30 * c.launch) : 0;
    f.wvr[i] = r >= 11000 ? 0 :
      clip((Math.min(11000, 0.72 * nez) - r) / Math.max(1000, 0.45 * nez), 0, 1);
    f.r[i] = r;
    f.nx[i] = dx / r;
    f.nz[i] = dz / r;
    f.pressure[i] = pressure;
    f.inside[i] = inside;
    f.visible[i] = +visible;
    f.lambda[i] = load;
    const score = load + 0.001 * c.weight;
    if (score > biggest && alive != null) { biggest = score; primary = i; }
  }
  f.p = primary;
  let sum = 0;
  for (let i = 0; i < cells.length; i++) sum += f.lambda[i === 0 ? primary : i === primary ? 0 : i];
  f.load = sum;
}

// Slant geometry, visibility and load depend only on this window and map.
// One flat row per (stage, altitude, xy), with room for eight bearings.
// Share this immutable field across speeds and aircraft. Never cache paths.
const FIELD_WIDTH = 2 + 8 * 5;
function prepareFields(points, clusters, terrain, physics) {
  const grid = physics.threat_grid;
  const modes = [], offsets = {};
  for (const prof of Object.values(physics.profiles)) {
    const mode = crankMode(prof, modes.length ? 6 + 2*modes.length : 4);
    const same = modes.find(m => m.angle === mode.angle && m.penalty === mode.penalty);
    offsets[prof.id] = (same || mode).offset;
    if (!same) modes.push(mode);
  }
  const width = 6 + 2 * modes.length;
  const costs = new Float64Array(TIME_STAGES.length * BANDS.length * XY * width);
  const fields = new Float64Array(TIME_STAGES.length * BANDS.length * XY * FIELD_WIDTH);
  const ridges = new Array(TIME_STAGES.length * BANDS.length * XY);
  const incoming = [], f = fieldBuffer();
  for (let ti = 1; ti < TIME_STAGES.length; ti++) {
    const cells = clusters[ti];
    incoming[ti] = BANDS.map(h => cells.map(c => interpThreat(grid, c.alt, h)));
    const limit = progressLimit(ti);
    for (let ai = 0; ai < BANDS.length; ai++) {
      const h = BANDS[ai];
      for (let j = 0; j < XY; j++) {
        const { x, z, peak, prog, valid } = points[j];
        if (!valid || prog > limit || h < peak + 181 || ((ti === 3 || ti === 4) && h - peak < 6200)) continue;
        contactField(f, x, z, h, cells, incoming[ti][ai], terrain, ALIVE[ti]);
        const row = (ti * BANDS.length + ai) * XY + j;
        // The coarse grid cannot resolve a merge with an active formation.
        // Reject such cells irrespective of the favored defense or terrain LOS.
        let merge = false;
        for (let i = 0; i < cells.length; i++) {
          if (ALIVE[ti] >= 1.5 && cells[i].weight >= 0.15 && f.r[i] < 6500) merge = true;
        }
        if (!merge && f.load < 2.5) {
          ridges[row] = ridgeSites(terrain, f, cells, incoming[ti][ai], x, z, h);
          bearingCosts(f, cells, h, peak, 0.49, modes, costs, row*width);
        }
        let pos = row * FIELD_WIDTH;
        fields[pos++] = f.p;
        fields[pos++] = merge ? Infinity : f.load;
        for (let i = 0; i < cells.length; i++) {
          fields[pos++] = f.r[i];
          fields[pos++] = f.nx[i];
          fields[pos++] = f.nz[i];
          fields[pos++] = f.lambda[i];
          fields[pos++] = f.visible[i];
        }
      }
    }
  }
  return { fields, incoming, ridges, costs, width, offsets };
}

function loadField(f, fields, row, n) {
  let pos = row * FIELD_WIDTH;
  f.p = fields[pos++];
  f.load = fields[pos++];
  for (let i = 0; i < n; i++) {
    f.r[i] = fields[pos++];
    f.nx[i] = fields[pos++];
    f.nz[i] = fields[pos++];
    f.lambda[i] = fields[pos++];
    f.visible[i] = fields[pos++];
  }
}

function progressLimit(ti) {
  return ti === 1 ? 0.14 : ti === 2 ? 0.24 : ti === 3 ? 0.35 : 1;
}

function engagement(f, cells, off, h, mach, axis, prof, ti) {
  f.cw = 0;
  if (ti < 2) return 0;
  const center = clip(0.48 + 0.006 * (prof.radar_gimbal_deg - 70)
    - 0.22 * (prof.missile.tvc_agility - 1), 0.22, 0.65);
  let mass = 0;
  for (let k = 0; k < cells.length; k++) {
    const i = k === 0 ? f.p : k === f.p ? 0 : k;
    if (!f.visible[i] || f.lambda[i] <= 0) continue;
    const c = cells[i], o = off[i], r = f.r[i];
    const blend = clip((mach - o.m_launch) / Math.max(0.05, o.m_fast - o.m_launch), 0, 1);
    const look = clip((h - c.alt) / 6500, -1, 1);
    // A straight flyout bounds range against a non-maneuvering target.
    // Award shots only inside both sides' maneuvering combat envelopes.
    const coast = (o.r_max + (o.r_fast - o.r_max) * blend) * (1 + 0.075 * look);
    const mar = o.r_mar + (o.r_mar_fast - o.r_mar) * blend;
    const reach = Math.min(coast, 2.25 * mar, o.enemyWez, 2.25 * o.enemyMar);
    const minimum = Math.max(10000, 1.04 * o.enemyMar);
    if (r <= minimum || r >= reach) continue;
    let hold = o.hold_force_s + (o.hold_fast_s - o.hold_force_s) * blend;
    const safeHold = Math.max(0, Math.min(r / 28000 * o.enemyTti - 2, (r - o.enemyMar) / 620));
    if (prof.missile.semi_active) {
      const duration = Math.max(6, r / 32000 * o.tti_32k);
      if (ti + 1 === TIME_STAGES.length || duration > TIME_STAGES[ti+1] - TIME_STAGES[ti] ||
          (f.lambda[i] > 0.04 && duration > safeHold)) continue;
      f.cw = Math.max(f.cw, duration);
      hold = duration;
    } else hold = Math.min(hold, safeHold);
    const pos = (r - minimum) / (reach - minimum);
    const decay = Math.exp(-6 * Math.max(0, r / mar - 1.65));
    const pk = decay * Math.min(1, 7 * pos, 6 * (1 - pos)) / (1 + 9 * (pos - center) ** 2);
    const aspect = Math.abs(axis.ux * f.nz[i] - axis.uz * f.nx[i]);
    const value = pk * (0.65 + 0.008 * Math.min(70, hold)) * (0.78 + 0.62 * aspect);
    mass += c.weight * value / (1 + 0.075 * ALIVE[ti] * c.weight);
  }
  return mass * Math.min(1, ALIVE[ti] / 4) / (1 + f.load + 2 * Math.max(0, f.load - 1));
}

const TACTICS = [0.87, 0.98, 1.15, 1.06, 1.22, 0.83, 0.82, 1.24, 1.04, 1.08, 1.18, 0.83, 1.32, 1.24, 1.05];

function crankMode(prof, offset = 4) {
  const angle = clip(prof.radar_gimbal_deg - 6, 48, 82) * DEG2RAD;
  return { angle, ca: Math.cos(angle), sa: Math.sin(angle), penalty: prof.missile.semi_active ? 0.042 : 0, offset };
}

// The two turn signs for each defense depend only on bearing, not speed.
// Share the first eight slots between types with identical crank geometry.
function bearingCosts(f, cells, h, ground, deckQ, modes, cost, base) {
  const p = f.p, saturation = clip((f.load - 2) / 0.5, 0, 1);
  const norm = Math.sqrt(f.nx[p] ** 2 + f.nz[p] ** 2);
  const px = norm > 1e-8 ? f.nx[p] / norm : 0, pz = norm > 1e-8 ? f.nz[p] / norm : 1;
  for (let k = 0; k < cells.length; k++) {
    const i = k === 0 ? p : k === p ? 0 : k;
    const cs = f.nx[i] * px + f.nz[i] * pz;
    const sn = f.nx[i] * pz - f.nz[i] * px;
    const a = f.lambda[i] * (1 - saturation), b = f.lambda[i] * saturation * 0.63;
    const drag = 0.029 + 0.50 * f.inside[i] + 0.085 * clip((3000 - (h - ground)) / 3000, 0, 1);
    // A short-TTI beam still leaves proximity, IRCCM and gun exposure.
    const beam = 0.055 + 0.072 * clip((h - cells[i].alt + 400) / 2200, 0, 1) +
      (f.wvr[i] ? 0.62 * f.wvr[i] ** 1.4 : 0) +
      0.75 * clip((Math.abs(sn) - 0.21) / 0.54, 0, 1);
    const cr = 0.067 + 0.23 * f.pressure[i] ** 2 + 0.35 * f.inside[i];
    cost[base+0] += a * Math.min(0.98, drag + 0.69 * Math.max(0, -0.8660254 * cs - 0.5 * sn + 0.08)) + b;
    cost[base+1] += a * Math.min(0.98, drag + 0.69 * Math.max(0, -0.8660254 * cs + 0.5 * sn + 0.08)) + b;
    cost[base+2] += a * Math.min(0.98, beam + 0.14 * Math.max(0, -sn)) + b;
    cost[base+3] += a * Math.min(0.98, beam + 0.14 * Math.max(0, sn)) + b;
    for (let v = 0; v < modes.length; v++) {
      const mode = modes[v], ix = base + mode.offset;
      const cr0 = cr + mode.penalty;
      cost[ix] += a * Math.min(0.98, cr0 + 0.45 * Math.max(0, mode.ca * cs - mode.sa * sn - 0.47)) + b;
      cost[ix+1] += a * Math.min(0.98, cr0 + 0.45 * Math.max(0, mode.ca * cs + mode.sa * sn - 0.47)) + b;
    }
    cost[base+6] += a * (k === 0 ? 0.012 : 0.28 + 0.26 * f.inside[i]) + b;
    cost[base+7] += a * deckQ + b;
    if (!k && cost === f.cost) for (let j = 0; j < 8; j++) f.first[j] = cost[j];
  }
}

function response(f, incoming, h, mach, ground, prof, supporting, confidence, highShare, dragPrior, ridge) {
  const p = f.p, env = incoming[p], load = f.load, cross = load - f.lambda[p];
  const close = f.r[p] / Math.max(1, env.r_mar);
  f.tti = Math.max(4, f.r[p] / 28000 * env.tti_28k);
  const mask = ridge?.available && ridge.mask_time_s < f.tti - 2.5 &&
    ridge.ridge_peak_m >= Math.max(1100, ground + 450);
  const sarh = prof.missile.semi_active, cost = f.cost;
  const crank = (close > 1.15 && h - ground >= 1750) || (sarh && supporting);
  f.index[DRAG] = cost[1] < cost[0] - 1e-10 ? 1 : 0;
  f.index[NOTCH] = cost[3] < cost[2] - 1e-10 ? 3 : 2;
  f.index[MASK] = 6;
  f.index[CRANK] = cost[5] < cost[4] - 1e-10 ? 5 : 4;
  f.index[DECK] = 7;
  f.mix[0] = 0.22 + 0.48 * highShare;
  f.mix[1] = (1 - f.mix[0]) * (0.23 + 0.58 * cross / Math.max(0.01, load));
  f.mix[2] = 1 - f.mix[0] - f.mix[1];
  f.bonus[0] = 0.003 + 0.012 * (dragPrior - 0.5);
  f.bonus[1] = -0.018 - 0.012 * (dragPrior - 0.5);
  f.bonus[2] = 0.005;
  f.bonus[3] = supporting ? 0.077 : load > 0.01 ? 0.005 : 0.012;
  f.bonus[4] = -0.12;
  const lock = sarh && supporting;
  f.valid[0] = f.valid[1] = +!lock;
  f.valid[2] = +(!!mask && !lock);
  f.valid[3] = +crank;
  f.valid[4] = 0; // A 42 m comparison cannot enter the +180 m feasible route.
  f.opt.fill(-1e6);
  for (let j = 0; j < 5; j++) {
    const ix = f.index[j];
    const adj = clip(1 - (mach - 1.2) * (j === DRAG ? 0.31 : 0.12), 0.76, 1.16);
    f.hazard[j] = cost[ix] * adj;
    f.primaryHazard[j] = f.first[ix] * adj;
    for (let k = 0; k < 3; k++) {
      const col = j * 3 + k;
      const utility = f.bonus[j] - f.hazard[j] * TACTICS[col];
      f.matrix[col] = utility;
      if (f.valid[j]) f.opt[k] = Math.max(f.opt[k], utility);
    }
  }
  f.best = 0;
  for (let j = 0; j < 5; j++) {
    let worst = -1e6, value = 0;
    for (let k = 0; k < 3; k++) {
      const u = f.matrix[j*3+k];
      worst = Math.max(worst, f.opt[k] - u);
      value += u * f.mix[k];
    }
    f.regret[j] = Math.max(0, worst);
    f.pay[j] = f.valid[j] ? value - (0.07 + 0.48 * (1 - confidence)) * worst : -1e6;
    if (f.pay[j] > f.pay[f.best]) f.best = j;
  }
}

function ridgeSites(terrain, f, cells, incoming, x, z, h) {
  const p = f.p;
  if (h >= terrain.hi + 1650 || (f.lambda[p] <= 0.09 && f.r[p] >= 1.4 * incoming[p].r_mar)) return null;
  return terrain.ridgeSites(x, z, h, cells[p].x, cells[p].z, cells[p].alt);
}

// Site visibility and clearance are independent of aircraft speed. Apply
// the actual time-to-cover test for the current energy label at solve time.
function timedRidge(sites, mach) {
  if (!sites) return null;
  const speed = Math.max(240, mach * 310);
  let best = null, time = Infinity;
  for (const s of sites) {
    const t = +(s.distance / speed + 1.8).toFixed(1);
    if (t < time) { time = t; best = s; }
  }
  return { ...best, mask_time_s: time, available: true };
}

function milestoneGame(pt, prof, threatGrid, cells, terrain, alive, supporting, conf, highShare, drag, cwLeft) {
  const { x, z, alt_m: h, mach, terrain_peak_m: ground } = pt;
  const incoming = cells.map(c => interpThreat(threatGrid, c.alt, h));
  const f = fieldBuffer();
  contactField(f, x, z, h, cells, incoming, terrain, alive);
  const i = f.p, p = cells[i], env = incoming[i];
  const brg = bearingDeg(x, z, p.x, p.z);
  const ridge = timedRidge(ridgeSites(terrain, f, cells, incoming, x, z, h), mach) || {};
  const sarh = prof.missile.semi_active;
  const mp = evalMultipath(42, Math.max(p.alt - ground, 500), Math.hypot(p.x - x, p.z - z), pt.rough_m);
  bearingCosts(f, cells, h, ground, 1 - +mp.pSurv.toFixed(3), [crankMode(prof)], f.cost, 0);
  response(f, incoming, h, mach, ground, prof, supporting, conf, highShare, drag, ridge);
  const words = [
    '沿斜后方浅俯冲，拖至来弹失能后检查侧向再回身。',
    '切三九线进入下视杂波并投箔条，脱锁后正交变向 8°，避开 INS 复锁锥。',
    f.valid[MASK] ? '按掩护线切至背坡，确认视线中断再回身。' : '预计命中前无可达山脊遮挡。',
    sarh ? 'CW 持续照射直至命中 Splash，保持天线跟踪后再回身。' : '维持偏置导引至主动接管，检查侧翼后脱离。',
    '仅作 42 m 贴地对照，地形起伏或俯冲来弹会削弱多路径。',
  ];
  if (!supporting) words[CRANK] = sarh ? '保持偏置，等待完整照射窗口。发射后 CW 持续照射直至命中 Splash。' :
    '保持偏置和能量，确认目标进入安全射击环再开火。';
  const angles = [150, 90, 0, clip(prof.radar_gimbal_deg - 6, 48, 82), 0];
  const bank = [53, 79, 61, 40, 20];
  const crankTime = sarh && supporting ? (cwLeft || Math.max(6, f.r[i] / 32000 * interpOffEnv(prof, h, p.alt).tti_32k))
    : clip(f.tti * 0.38, 6, 15);
  const duration = [12, 9, ridge.mask_time_s || 0, crankTime, 12];
  const targets = [Math.max(ground + 240, h - Math.min(950, Math.max(0, h - ground - 450))),
    h, ridge.mask_alt_m || h, h, ground + 42];
  const weights = Array.from(f.pay, u => Math.exp((u - f.pay[f.best]) / 0.025));
  const total = weights.reduce((a, b) => a+b, 0);
  const options = ACTIONS.map((action, j) => {
    let turn = f.index[j] % 2 ? 1 : -1;
    if (cells.length === 1 || f.load <= 1e-8) turn = normDeg(pt.heading_deg - brg) < 180 ? 1 : -1;
    const hdg = roundDeg(j === MASK ? (ridge.escape_bearing_deg ?? brg) : brg + turn * angles[j]);
    const alt = targets[j], post = j === DECK ? 1 : Math.max(0.65, mach - BLEED[j]);
    const pitch = Math.asin(clip((alt - h) / Math.max(1, duration[j] * mach * 310), -0.65, 0.65));
    const rx = {
      heading_deg: hdg, vector_bearing_deg: hdg, bank_deg: bank[j],
      pitch_deg: j === DECK ? 0 : +(pitch * RAD2DEG).toFixed(1), alt_from_m: j === DECK ? alt : h,
      alt_to_m: Math.round(alt), target_mach: +post.toFixed(2), duration_s: +duration[j].toFixed(1),
      chaff_jink: words[j],
    };
    if (j === MASK && f.valid[MASK]) Object.assign(rx, { ridge_peak_m: ridge.ridge_peak_m, mask_u: ridge.mask_u, mask_v: ridge.mask_v });
    const risk = f.hazard[j], first = f.primaryHazard[j], cross = Math.exp(first - risk);
    const label = j === CRANK && sarh ? '偏置持续照射 (SARH)' : MCM_LABELS[action];
    return {
      action, label_zh: label, feasible: Boolean(f.valid[j]) || j === DECK, benchmark: j === DECK,
      survival_prob: +Math.exp(-risk).toFixed(5), primary_surv: +Math.exp(-first).toFixed(5),
      crossfire_surv: +cross.toFixed(5), post_mach: rx.target_mach, post_alt_m: rx.alt_to_m,
      range_loss_km: +(duration[j] * mach * 0.31 * Math.max(0, -Math.cos(angles[j] * DEG2RAD))).toFixed(1),
      recommit_ready: !!f.valid[j] && post > 1 && alt - ground > 1200,
      payoff: f.valid[j] ? +(100 * f.pay[j]).toFixed(4) : -999,
      regret: +f.regret[j].toFixed(5), response_weight: +(weights[j]/total).toFixed(6), prescription: rx,
      why_zh: '预计来弹 ' + f.load.toFixed(2) + ' 枚，交叉方向存活 ' + (100 * cross).toFixed(1) +
        '%，策略权重 ' + (100 * weights[j]/total).toFixed(1) + '%。',
    };
  });
  let sc = -1, sec = -1;
  for (let k = 0; k < cells.length; k++) {
    if (k === i) continue;
    const score = (f.lambda[k] + 0.001 * cells[k].weight) * (1 - f.nx[k] * f.nx[i] - f.nz[k] * f.nz[i]);
    if (score > sc) { sc = score; sec = k; }
  }
  const cb = sec >= 0 ? bearingDeg(x, z, cells[sec].x, cells[sec].z) : brg;
  return {
    best_action: ACTIONS[f.best], best_label_zh: options[f.best].label_zh, best: options[f.best], options,
    opponent_mix: { loft: +f.mix[0].toFixed(10), bracket: +f.mix[1].toFixed(10), popup: +f.mix[2].toFixed(10) },
    ambiguity: 1 - conf, cw_remaining_s: +cwLeft.toFixed(1),
    geometry: {
      primary_range_km: +(f.r[i] / 1000).toFixed(1), primary_bearing_deg: roundDeg(brg), primary_alt_m: Math.round(p.alt),
      primary_u: p.u, primary_v: p.v, r_mar_km: +(env.r_mar / 1000).toFixed(1), r_nez_km: +(env.r_nez / 1000).toFixed(1),
      tti_s: +f.tti.toFixed(1), dive_angle_deg: +env.dive_deg.toFixed(1), salvo_load: +f.load.toFixed(4),
      crossfire_load: +(f.load - f.lambda[i]).toFixed(4), crossfire_sep_deg: Math.round(angDiff(cb, brg)),
      crossfire_bearing_deg: roundDeg(cb), crossfire_dist_km: sec >= 0 ? +(f.r[sec] / 1000).toFixed(1) : 0,
      crossfire_u: cells[sec]?.u, crossfire_v: cells[sec]?.v,
    },
  };
}

// Mirrored eight-sector motion primitives in the spawn frame. A label
// encodes its incoming sector and how far around the current hook it has
// turned. Both flanks can start outward, diagonally or straight ahead.
// Unwrapped sectors then pass through forward, inward, cold and forward
// again. Each axis can change sign at most twice, even across straight legs.
const SECTORS = 11, MODES = 2 * SECTORS;
const TURN_COST = [0, 0.018, 0.075];

// Low five bits of an edge are (direction << 2 | maxTurn). Precompute
// legal turns for departure, the climb through 90 s, and the rest of play.
// A diagonal-to-diagonal turn can exceed 115° on nonuniform lanes.
function steering(departure, climb) {
  const table = new Int8Array(MODES * 32).fill(-1);
  for (let mode = 0; mode < MODES; mode++) {
    const phase = mode % SECTORS, side = mode - phase;
    for (let k = phase; k <= Math.min(phase + 2, SECTORS - 1); k++) {
      const direction = side ? (12 - k) % 8 : k % 8;
      const turn = departure ? 0 : k - phase;
      if (climb && turn === 2 && phase % 2) continue;
      for (let allowed = turn; allowed <= 2; allowed++) {
        table[mode*32 + direction*4 + allowed] = (side+k)*4 + turn;
      }
    }
  }
  const masks = new Int32Array(MODES);
  for (let m = 0; m < MODES; m++) {
    for (let k = 0; k < 32; k++) if (table[m*32+k] >= 0) masks[m] |= 1 << k;
  }
  return { table, masks };
}
const DEPART = steering(true, true), CLIMB = steering(false, true), SWEEP = steering(false, false);

function horizontal(axis, bounds, terrain) {
  const { sx, sz, ux, uz, span } = axis, [x0, z0, x1, z1] = bounds;
  const points = [], neighbors = [];
  const dx = new Float64Array(XY * XY), dz = new Float64Array(XY * XY);
  for (const prog of STATIONS) for (const lat of LANES) {
    const x = Math.round(sx + span * (ux * prog - uz * lat));
    const z = Math.round(sz + span * (uz * prog + ux * lat));
    const valid = x >= x0 && x <= x1 && z >= z0 && z <= z1;
    points.push({ x, z, peak: terrain.elev(x, z), prog, lat, valid });
  }
  for (let i = 0; i < XY; i++) {
    const near = [], far = [];
    for (let j = 0; j < XY; j++) {
      const dp = Math.abs(Math.floor(i / LANES.length) - Math.floor(j / LANES.length));
      const dl = Math.abs(i % LANES.length - j % LANES.length);
      if (!points[j].valid || i === j || Math.max(dp, dl) > 4 || (dp && dl && dp !== dl)) continue;
      const direction = !dp ? (j > i ? 0 : 4) : !dl ? (j > i ? 2 : 6) :
        (j % LANES.length > i % LANES.length ? (j > i ? 1 : 7) : (j > i ? 3 : 5));
      const d2 = (points[i].x - points[j].x) ** 2 + (points[i].z - points[j].z) ** 2;
      const inv = 1 / Math.sqrt(d2);
      dx[i*XY+j] = (points[j].x - points[i].x) * inv;
      dz[i*XY+j] = (points[j].z - points[i].z) * inv;
      if (Math.max(dp, dl) <= 2 && d2 <= 19000 ** 2) near.push(j, d2, direction);
      if (Math.max(dp, dl) >= 2) far.push(j, d2, direction);
    }
    neighbors.push([near, far]);
  }
  return { points, neighbors, dx, dz };
}

function energyEdges(ctx, vi, action, dt) {
  const hi = Math.floor(vi / SPEEDS.length), h = ctx.heights[hi], m = ctx.machs[vi];
  const entry = m - (action >= 0 ? BLEED[action] : 0);
  const a = sound(h);
  const ps = interpPs(ctx.prof, 'ps_1g', h, entry);
  const ps5 = interpPs(ctx.prof, 'ps_5g', h, entry);
  const energy = (entry * a) ** 2 + 2 * G0 * dt * (ps - (ps - ps5) * 0.08);
  const out = [];
  for (let j = 0; j < BANDS.length; j++) {
    const dh = BANDS[j] - h;
    if (dh > dt * 175 || dh < -dt * 185 || (hi < BANDS.length && Math.abs(hi - j) > 2)) continue;
    const snd = sound(BANDS[j]), maxV2 = energy - 2 * G0 * dh;
    let k = j * SPEEDS.length;
    if (maxV2 < (snd * ctx.machs[k]) ** 2) continue;
    const end = k + SPEEDS.length;
    while (k + 1 < end && ctx.machs[k+1] > ctx.machs[k] && (snd * ctx.machs[k+1]) ** 2 <= maxV2) k++;
    const reach = dt * (m * a + ctx.machs[k] * snd) * 0.5;
    out.push(k, j, (1.03 * reach) ** 2 - dh * dh, (0.35 * reach) ** 2);
  }
  return out;
}

// Compact label ids keep storage proportional to reachable states. Only
// the current stage needs a dense (energy, xy, credits, heading) index.
function grow(array) {
  const larger = new array.constructor(2 * array.length);
  larger.set(array);
  return larger;
}

let scratch;
function workspace() {
  const count = TIME_STAGES.length * N, labels = 65536;
  const v = n => new Float64Array(n), ints = n => new Int32Array(n);
  if (!scratch) {
    scratch = {
      risk: v(count), value: v(count), action: new Int8Array(count), credit: new Uint8Array(count),
      kr: v(count), wr: v(count), load: v(count), range: v(count), mar: v(count),
      aimX: v(count), aimZ: v(count), support: new Uint8Array(count), cw: v(count),
      mask: ints(count), start: ints(count), end: ints(count), edges: ints(131072), used: 0, clear: null,
      step: v(labels), minRisk: v(labels), minValue: v(labels), parent: ints(labels),
      looseRisk: v(labels), looseValue: v(labels), looseParent: ints(labels),
      index: ints(N * 3 * MODES), key: ints(labels), offset: ints(labels), arcs: ints(262144),
      gain: v(131072), reward: v(262144),
      cuts: ints(TIME_STAGES.length + 1), field: fieldBuffer(),
    };
  }
  const a = scratch;
  a.risk.fill(-1);
  a.start.fill(-1);
  a.mask.fill(0);
  a.index.fill(0);
  a.used = 0;
  return a;
}

function growLabels(a) {
  for (const key of ['step', 'minRisk', 'minValue', 'parent', 'looseRisk', 'looseValue', 'looseParent', 'key', 'offset']) {
    a[key] = grow(a[key]);
  }
}

function envelopes(cells, h, grid, prof, incoming = cells.map(c => interpThreat(grid, c.alt, h))) {
  const outgoing = cells.map((c, k) => {
    const o = interpOffEnv(prof, h, c.alt);
    o.enemyMar = incoming[k].r_mar;
    o.enemyWez = incoming[k].r_max;
    o.enemyTti = incoming[k].tti_28k;
    return o;
  });
  return { incoming, outgoing };
}

function contribution(f, ring, ti, prof, m, prog, lat, win, action) {
  const t = TIME_STAGES[ti];
  if (prof.missile.semi_active && (action !== CRANK || ring < 0.065)) {
    f.kr = f.wr = 0;
    return;
  }
  const reserve = clip((m - 0.8) / 0.9, 0, 1);
  const flank = Math.abs(lat) * 4;
  const support = action === NOTCH || action === MASK ? 0.7 : 1;
  // Ring mass already includes alive-team dilution. Convert nine modeled
  // acquisition opportunities into a probability of at least one release.
  const opportunity = 1 - Math.exp(-9 * ring);
  const kr = opportunity * support * (0.30 + 0.018 * prof.missile_count) * (0.72 + 0.42 * reserve);
  let wr = opportunity * (t <= 240 ? 0.064 : 0.036) * (1 + 2.4 * win) * (1.15 - 0.32 * Math.abs(1 - flank));
  const control = clip(1 - 2.5 * Math.max(0, Math.abs(lat) - 0.20) - 1.6 * Math.max(0, Math.abs(prog - 0.38) - 0.13), 0.12, 1);
  const objective = t < 180 ? 1 : clip(1 - 3.5 * Math.max(0, 0.345 - prog), 0.12, 1);
  wr *= (control * objective) ** 2;
  f.kr = kr;
  f.wr = wr;
}

function assess(ctx, ti, dest, vj, aj, xy) {
  const { a, terrain, prof, axis, cells, w } = ctx, f = a.field;
  const { x, z, peak, prog, lat } = ctx.points[xy];
  const h = BANDS[aj], m = ctx.machs[vj], t = TIME_STAGES[ti];
  const { incoming, outgoing } = ctx.env[aj];
  const row = (ti * BANDS.length + aj) * XY + xy;
  loadField(f, ctx.fields, row, cells.length);
  if (f.load >= 2.5) { a.risk[dest] = Infinity; return; }
  const p = f.p, mar = incoming[p].r_mar;
  const ridge = timedRidge(ctx.ridges[row], m);
  const ring = engagement(f, cells, outgoing, h, m, axis, prof, ti);
  const supporting = ring > 0.08 && f.load < 0.16 && f.r[p] > 1.25 * mar && Math.abs(t-w.active.wave1Eta) > 15;
  const base = ctx.width * row, turn = base + ctx.offset;
  for (let i = 0; i < 8; i++) f.cost[i] = ctx.costs[base+i];
  f.cost[4] = ctx.costs[turn];
  f.cost[5] = ctx.costs[turn+1];
  response(f, incoming, h, m, peak, prof, supporting, ctx.conf, w.active.highAltShare, ctx.drag[ti].prior, ridge);
  const action = f.best;
  const cell = ctx.cell[xy];
  const risk = ctx.residual[ti] + f.hazard[action] + 0.06 * w.active.ownDeath[Math.min(ti, 10) * w.g * w.g + cell] / ctx.peakLoss;
  if (risk > -Math.log(0.35)) { a.risk[dest] = Infinity; return; }
  const win = clip(w.active.winDelta[cell], -0.18, 0.18);
  const reserve = clip((m - 0.8) / 0.9, 0, 1);
  contribution(f, ring, ti, prof, m, prog, lat, win, action);
  const kr = f.kr, wr = f.wr;
  const contest = prog >= 0.10 && prog <= 0.54 && Math.abs(lat) <= 0.33;
  const credit = t >= 90 && t <= 360 && contest && f.load > 0 && ring >= 0.065 && kr > 0 && wr > 0;
  const joint = Math.sqrt(kr * wr * 16);
  const prior = alignment(ctx.side?.corridor?.[Math.min(ti, 10)], prog, lat, h, m);
  const wing = Math.min(1, Math.abs(lat) / 0.12);
  const gap = Math.max(0, 0.28 - prog, prog - 0.50);
  const stationCost = t <= 150 ? (t >= 60 ? 0.10 * (1-wing) : 0) :
    (0.90 + 20 * gap) * gap + 0.5 * Math.max(0, Math.abs(lat) - 0.29);
  const value = joint + 0.125 * prior + 0.026 * reserve - 0.65 * risk -
    0.016 * Math.abs(h - prof.opt_cruise_alt_m) / 1500 - stationCost;
  // Feed the selected L/R escape or tracking vector into the outbound
  // control cost. The prescription covers only part of the next leg.
  a.support[dest] = +supporting;
  a.cw[dest] = kr > 0 ? f.cw : 0;
  const dir = f.index[action] % 2 ? 1 : -1;
  let heading = Math.atan2(f.nx[p], f.nz[p]);
  if (action === MASK) heading = ridge.escape_bearing_deg * DEG2RAD;
  else heading += dir * DEG2RAD * (action === DRAG ? 150 : action === NOTCH ? 90 : clip(prof.radar_gimbal_deg-6, 48, 82));
  const strength = t < 60 ? 0 : 0.065 * Math.min(1, 6 * f.load + (supporting ? 0.45 : 0));
  a.aimX[dest] = strength * Math.sin(heading);
  a.aimZ[dest] = strength * Math.cos(heading);
  a.risk[dest] = risk;
  a.value[dest] = value;
  a.credit[dest] = +credit;
  a.action[dest] = action;
  a.kr[dest] = kr;
  a.wr[dest] = wr;
  a.load[dest] = f.load;
  a.range[dest] = f.r[p];
  a.mar[dest] = mar;
}

function connect(ctx, ti, state, dt, limit) {
  const { a, points, terrain, dx, dz } = ctx;
  const vi = Math.floor(state % N / XY), xy = state % XY, ai = Math.floor(vi / SPEEDS.length);
  const src = points[xy], action = a.action[state], mask = a.mask[state];
  const code = (dt * 6 + action + 1) * (NV + 1) + vi;
  const vertical = ctx.energy[code] ??= energyEdges(ctx, vi, action, dt);
  const neighbors = ctx.neighbors[xy][+(dt > 30)];
  a.start[state] = a.used;
  for (let e = 0; e < vertical.length; e += 4) {
    const vj = vertical[e], aj = vertical[e+1], maxDist = vertical[e+2], minDist = vertical[e+3];
    const h = BANDS[aj];
    if ((ti === 3 || ti === 4) && (h < 6200 || ctx.machs[vj] < 1.2)) continue;
    if (ti >= 5 && (ctx.machs[vj] < 1.2 || Math.abs(aj-ai) > 1)) continue;
    const checkGround = Math.min(h, ctx.heights[ai]) < terrain.hi + 181;
    for (let k = 0; k < neighbors.length; k += 3) {
      const j = neighbors[k], d2 = neighbors[k+1];
      if (d2 < minDist || d2 > maxDist) continue;
      // Only visit edges reachable by at least one heading at this state.
      // The per-label lookup in pass 1 still checks its own exact heading.
      const maxTurn = d2 <= 0.81 * maxDist ? 2 : d2 <= 0.94 * maxDist ? 1 : 0;
      const code = neighbors[k+2] * 4 + maxTurn;
      if (!(mask & (1 << code))) continue;
      const destPoint = points[j];
      if (destPoint.prog > limit || h < destPoint.peak + 181 || ((ti === 3 || ti === 4) && h - destPoint.peak < 6200)) continue;
      if (checkGround) {
        const pair = ((ai * XY + xy) * BANDS.length + aj) * XY + j;
        if (!a.clear[pair]) {
          a.clear[pair] = terrain.segmentClearanceOk(src.x, src.z, ctx.heights[ai],
            destPoint.x, destPoint.z, h, 181, 12) ? 1 : -1;
        }
        if (a.clear[pair] < 0) continue;
      }
      const dest = ti*N + vj*XY + j;
      if (a.risk[dest] < 0) assess(ctx, ti, dest, vj, aj, j);
      if (a.risk[dest] === Infinity) continue;
      if (a.used === a.edges.length) {
        a.edges = grow(a.edges);
        a.gain = grow(a.gain);
      }
      const edge = xy*XY + j;
      const aim = dx[edge] * a.aimX[state] + dz[edge] * a.aimZ[state];
      a.gain[a.used] = a.value[dest] + aim;
      a.edges[a.used++] = dest * 32 + code;
    }
  }
  a.end[state] = a.used;
}

function bellman(ctx, clusters) {
  const { a, prof, points } = ctx;
  a.action[START] = -1;
  a.mask[START] = DEPART.masks[0] | DEPART.masks[SECTORS];
  a.cuts[0] = 0;
  a.cuts[1] = 2;
  let size = 2, arcs = 0;
  for (let j = 0; j < size; j++) {
    a.key[j] = START * 3 * MODES + j * SECTORS;
    a.minRisk[j] = a.minValue[j] = 0;
    a.looseValue[j] = -Infinity;
  }
  // Pass 1. Every feasible extension depends only on the full label,
  // never on which path reached it. Record exactly these arcs for pass 2.
  for (let ti = 1; ti < TIME_STAGES.length; ti++) {
    const dt = TIME_STAGES[ti] - TIME_STAGES[ti-1];
    ctx.cells = clusters[ti];
    ctx.env = BANDS.map((h, ai) => envelopes(ctx.cells, h, ctx.grid, prof, ctx.incoming[ti][ai]));
    const limit = progressLimit(ti);
    const remaining = Math.max(0, 9 - ti), base = ti * N * 3 * MODES;
    const lower = a.cuts[ti];
    const steer = (ti === 1 ? DEPART : ti <= 4 ? CLIMB : SWEEP).table;
    const nextMasks = (ti < 4 ? CLIMB : SWEEP).masks;
    for (let j = a.cuts[ti-1]; j < lower; j++) {
      const key = a.key[j], mode = key % MODES, unit = Math.floor(key / MODES);
      const state = Math.floor(unit / 3), credit = unit % 3;
      if (a.start[state] < 0) connect(ctx, ti, state, dt, limit);
      const risk = a.minRisk[j], val = a.minValue[j];
      a.offset[j] = arcs;
      for (let i = a.start[state]; i < a.end[state]; i++) {
        const code = a.edges[i], motion = steer[mode*32 + (code & 31)];
        if (motion < 0) continue;
        const dest = code >>> 5, nextMode = motion >>> 2, turn = motion & 3;
        const e = Math.min(E_MIN, credit + a.credit[dest]);
        if (e + remaining < E_MIN) continue;
        const nk = (dest * 3 + e) * MODES + nextMode;
        let id = a.index[nk - base];
        if (id < lower) {
          if (size === a.key.length) growLabels(a);
          id = size++;
          a.index[nk - base] = id;
          a.key[id] = nk;
          a.mask[dest] |= nextMasks[nextMode];
          a.step[id] = a.risk[dest];
          a.minRisk[id] = Infinity;
          a.looseValue[id] = -Infinity;
        }
        if (arcs === a.arcs.length) {
          a.arcs = grow(a.arcs);
          a.reward = grow(a.reward);
        }
        // Geometry and costs are identical in both sweeps. Keep the successor
        // and increment together so the second sweep needs no decoding.
        const gain = a.gain[i] - TURN_COST[turn];
        a.arcs[arcs] = id;
        a.reward[arcs++] = gain;
        const loss = risk + a.step[id], prev = a.minRisk[id];
        if (loss > prev + 1e-10) continue;
        const value = val + gain;
        if (loss < prev - 1e-10 || value > a.minValue[id] + 1e-10) {
          a.minRisk[id] = loss;
          a.minValue[id] = value;
          a.parent[id] = j;
        }
      }
    }
    if (size === lower) throw Error('没有满足生存和参战约束的航线 · T+' + TIME_STAGES[ti] + 's');
    a.cuts[ti+1] = size;
  }
  const terminal = a.cuts[TIME_STAGES.length-1];
  a.offset[terminal] = arcs;
  let star = Infinity;
  for (let j = terminal; j < size; j++) star = Math.min(star, a.minRisk[j]);
  const budget = star - Math.log(ALPHA);
  // Pass 2. A utility label may spend the remaining survival budget.
  // The minimum-risk prefix at the same heading always remains available.
  let end = -1, bestValue = -Infinity;
  for (let j = 0; j < terminal; j++) {
    if (a.minRisk[j] > budget) continue;
    const preferLoose = a.looseValue[j] > a.minValue[j] + 1e-10;
    for (let i = a.offset[j]; i < a.offset[j+1]; i++) {
      const id = a.arcs[i], step = a.step[id];
      if (a.minRisk[j] + step > budget) continue;
      const useLoose = preferLoose && a.looseRisk[j] + step <= budget;
      const loss = (useLoose ? a.looseRisk[j] : a.minRisk[j]) + step;
      const value = (useLoose ? a.looseValue[j] : a.minValue[j]) + a.reward[i];
      const prev = a.looseValue[id];
      if (value > prev + 1e-10 || (Math.abs(value - prev) <= 1e-10 && loss < a.looseRisk[id] - 1e-10)) {
        a.looseRisk[id] = loss;
        a.looseValue[id] = value;
        a.looseParent[id] = 2 * j + (+useLoose);
        if (id >= terminal && value > bestValue + 1e-10) { end = id; bestValue = value; }
      }
    }
  }
  if (end < 0) throw Error('生存约束回溯失败');
  const path = [];
  let loose = true;
  for (let ti = TIME_STAGES.length - 1; ti >= 0; ti--) {
    const state = Math.floor(a.key[end] / (3*MODES)), vi = Math.floor((state % N) / XY);
    path.push({ point: points[state % XY], h: ctx.heights[Math.floor(vi / SPEEDS.length)], m: ctx.machs[vi],
      state, risk: loose ? a.looseRisk[end] : a.minRisk[end] });
    if (loose) {
      const parent = a.looseParent[end];
      loose = !!(parent % 2);
      end = Math.floor(parent / 2);
    } else end = a.parent[end];
  }
  path.reverse();
  return { path, star };
}

function metricsFor(risk, kr, wr, count) {
  const survival = Math.exp(-risk);
  const kills = count * (1 - Math.exp(-kr / count));
  return {
    survival: +survival.toFixed(5), kr: +kills.toFixed(3), wr: +(1 - 0.5 * Math.exp(-2 * wr)).toFixed(5),
    kdr: +(kills / Math.max(0.0001, 1 - survival)).toFixed(2),
  };
}

function deckBenchmark(ctx, path, clusters) {
  const { axis, prof, terrain, grid } = ctx;
  const f = ctx.a.field;
  let risk = ctx.residual[1], kr = 0, wr = 0;
  for (let ti = 2; ti < path.length; ti++) {
    const { x, z, peak } = path[ti].point;
    const h = peak + 42, cells = clusters[ti];
    const { incoming, outgoing } = envelopes(cells, h, grid, prof);
    contactField(f, x, z, h, cells, incoming, terrain, ALIVE[ti]);
    const rough = terrain.rough(x, z);
    let bump = 0;
    for (let k = 0; k < cells.length; k++) {
      const c = cells[k];
      const mp = evalMultipath(42, Math.max(500, c.alt - peak), Math.hypot(c.x - x, c.z - z), rough);
      risk += f.lambda[k] * (1 - +mp.pSurv.toFixed(3));
      bump = +mp.bumpRisk.toFixed(3);
    }
    risk += ctx.residual[ti] + 0.17 * bump + 0.026 * Math.min(1, ALIVE[ti] / 8);
    const ring = engagement(f, cells, outgoing, h, 1, axis, prof, ti);
    const win = clip(ctx.w.active.winDelta[ctx.cell[path[ti].state % XY]], -0.18, 0.18);
    contribution(f, ring, ti, prof, 1, path[ti].point.prog, path[ti].point.lat, win, CRANK);
    kr += Math.exp(-risk) * f.kr;
    wr += Math.exp(-risk) * f.wr;
  }
  return metricsFor(risk, kr, wr, prof.missile_count);
}

function interpTrajectoryAt(waypoints, terrain, clustersByT, bounds, tSec, grid, field) {
  const [x0, z0, x1, z1] = bounds;
  const nT = waypoints.length;
  let seg = 0;
  while (seg < nT - 2 && waypoints[seg + 1].t < tSec) seg++;
  const a = waypoints[seg], b = waypoints[Math.min(nT - 1, seg + 1)];
  const f = b.t > a.t ? clip((tSec - a.t) / (b.t - a.t), 0, 1) : 0;
  const wx = a.x + (b.x - a.x) * f, wz = a.z + (b.z - a.z) * f;
  const alt = a.alt_m + (b.alt_m - a.alt_m) * f;
  const mach = a.mach + (b.mach - a.mach) * f;
  const gPeak = terrain.elev(wx, wz, true), gMean = terrain.elev(wx, wz, false), roughM = terrain.rough(wx, wz);

  const segDist = Math.hypot(b.x - a.x, b.z - a.z);
  const segHdg = segDist > 50 ? bearingDeg(a.x, a.z, b.x, b.z) : a.heading_deg;
  let hdg = segHdg;
  if (f > 0.85 && seg + 2 < nT) {
    const c = waypoints[seg + 2];
    const nxtDist = Math.hypot(c.x - b.x, c.z - b.z);
    const nxtHdg = nxtDist > 50 ? bearingDeg(b.x, b.z, c.x, c.z) : segHdg;
    const diff = (((nxtHdg - segHdg + 180) % 360) + 360) % 360 - 180;
    hdg = normDeg(segHdg + diff * ((f - 0.85) / 0.15));
  }

  const slot = seg + +(tSec >= b.t);
  const cells = clustersByT[slot];
  const h = Math.round(alt), incoming = cells.map(c => interpThreat(grid, c.alt, h));
  contactField(field, Math.round(wx), Math.round(wz), h, cells, incoming, terrain, ALIVE[slot]);
  const th = cells[field.p], threatLevel = 1 - Math.exp(-field.load);
  const phase = tSec < 60 ? 'climb' : tSec < 95 ? 'shot_hold' : tSec < 155 ? 'mcm_evade' : tSec < 210 ? 'recommit' : 'harvest';
  return {
    t: Math.round(tSec),
    u: +((wx - x0) / (x1 - x0)).toFixed(4),
    v: +((z1 - wz) / (z1 - z0)).toFixed(4),
    x: Math.round(wx),
    z: Math.round(wz),
    alt_m: Math.round(alt),
    terrain_m: Math.round(gMean),
    terrain_peak_m: Math.round(gPeak),
    agl_m: Math.round(alt - gPeak),
    mach: Math.round(mach * 100)/100,
    heading_deg: roundDeg(hdg),
    phase,
    threat: +threatLevel.toFixed(2), salvo_load: +field.load.toFixed(5), field_index: slot,
    rough_m: Math.round(roughM),
    seg,
    primary_u: th.u,
    primary_v: th.v,
  };
}

// Integrate background attrition over the interval ending at each node.
// WTM2 bins start at the corresponding waypoint, with a 420–540 s tail.
// Shrink missing team-loss histories to an 80%/match population prior.
function residualRisk(act, g) {
  const risk = new Float64Array(TIME_STAGES.length), slots = g*g;
  for (let ti = 1; ti < risk.length; ti++) {
    const dt = TIME_STAGES[ti] - TIME_STAGES[ti-1], fraction = dt / 510;
    let losses = 0;
    if (act.matches) {
      for (let i = (ti-1)*slots; i < ti*slots; i++) losses += act.ownDeath[i];
      if (ti === risk.length - 1) losses *= dt / 120;
    }
    const incidence = (losses / 16 + PRIOR_K * 0.80 * fraction) / (act.matches + PRIOR_K);
    risk[ti] = 0.085 * fraction + 0.08 * incidence;
  }
  return risk;
}

// A packet is immutable for a map revision. Keep a single selection per
// Worker cache entry and discard it when team, scene, era or scope changes.
export function prepareRouteMap(routesPack, wtm2Pack, opt, previous = null) {
  const level = wtm2Pack.meta.id, team = opt.team === 2 ? 2 : 1;
  const { aces } = routesPack.header;
  if (!routesPack.maps[level]) throw Error('缺少地形物理核 ' + level);
  const terrain = makeTerrainSampler(routesPack.maps[level]);
  const w = extractDynamicWeights(wtm2Pack, { ...opt, team });
  const { g, bounds, layout, active: act } = w;
  const [x0, z0, x1, z1] = bounds;
  const axis = spawnAxis(layout, bounds, team);
  const { sx, sz, ex, ez, ux, uz, span } = axis;
  const { side, drag } = acePrior(aces, level, layout, team);
  const overlay = projectAceCorridor(side, sx, sz, ux, uz, -uz, ux, span, bounds);
  const players = {};
  for (const [key, a] of Object.entries(aces?.node_samples?.by_ace || {})) {
    players[key] = projectAceCorridor({ label: a.label, matches: a.matches,
      corridor: a.rows.map(r => r.trajectory), actions: a.rows.map(r => r.actions) },
      sx, sz, ux, uz, -uz, ux, span, bounds);
  }
  const aceOverlay = { ...overlay, by_ace: players, nodes: drag, node_matches: aces?.node_samples?.parsed || 0 };
  const conf = act.matches / (act.matches + PRIOR_K);
  const clusters = TIME_STAGES.map((_, i) => clustersForSlice(w, i, axis, terrain, conf));
  let peakLoss = 1;
  for (let i = 0; i < act.ownDeath.length; i++) peakLoss = Math.max(peakLoss, act.ownDeath[i]);
  // Geometry and segment certificates survive a window change, but never
  // a different packet, terrain revision, layout or spawn side.
  const sameAxis = previous?.packet === wtm2Pack && previous.kernel === routesPack &&
    previous.scene === opt.scene && previous.team === team;
  const { points, neighbors, dx, dz } = sameAxis ? previous : horizontal(axis, bounds, terrain);
  const heights = [...BANDS, Math.ceil(points[START % XY].peak + 1000)];
  const cell = points.map(({ x, z }) => Math.min(g-1, Math.floor((z1-z)/(z1-z0)*g)) * g +
    Math.min(g-1, Math.floor((x-x0)/(x1-x0)*g)));
  const shared = prepareFields(points, clusters, terrain, routesPack.header.physics);
  const clear = sameAxis ? previous.clear : new Int8Array((BANDS.length+1) * BANDS.length * XY * XY);
  if (!scratch) workspace();
  return { level, team, terrain, w, axis, side, drag, overlay, aceOverlay, conf, clusters, peakLoss,
    residual: residualRisk(act, g), points, neighbors, dx, dz, heights, cell, clear, packet: wtm2Pack, kernel: routesPack, scene: opt.scene,
    selection: selectionKey(wtm2Pack.meta, opt), ...shared };
}

export function solveDynamicRoute(routesPack, wtm2Pack, opt, cache = null) {
  const t0 = performance.now();
  const { physics, aces } = routesPack.header;
  const prof = physics.profiles[opt.profile] || physics.profiles.f15ex_120c;
  const key = selectionKey(wtm2Pack.meta, opt);
  const prev = cache?.prepared;
  const map = prev?.packet === wtm2Pack && prev.kernel === routesPack && prev.selection === key ?
    prev : prepareRouteMap(routesPack, wtm2Pack, opt, prev);
  if (cache) cache.prepared = map;
  const { level, team, terrain, w, axis, side, drag, overlay, aceOverlay, conf, clusters, peakLoss,
    points, neighbors, dx, dz, heights, cell } = map;
  const { bounds, active: act, baseline: base } = w;
  const [x0, z0, x1, z1] = bounds;
  const { ex, ez } = axis;
  const machs = BANDS.flatMap(h => SPEEDS.map(m => Math.min(m, Math.floor(cruiseLimit(prof, h) * 100) / 100)));
  machs.push(0.92);
  const a = workspace();
  a.clear = map.clear;
  const ctx = { a, prof, terrain, grid: physics.threat_grid, axis, bounds, w, conf, side, drag,
    fields: map.fields, incoming: map.incoming, ridges: map.ridges,
    width: map.width, costs: map.costs, offset: map.offsets[prof.id],
    cell, peakLoss, residual: map.residual, points, neighbors, dx, dz, heights, machs, energy: {}, env: null, cells: null };
  const { path, star } = bellman(ctx, clusters);
  let kr = 0, wr = 0, engagementCount = 0;
  const waypoints = path.map(({ point, h, m, state, risk }, i) => {
    const { x, z, peak, prog, lat } = point;
    const t = TIME_STAGES[i];
    const next = path[i+1]?.point;
    const phase = t < 60 ? 'climb' : t < 95 ? 'shot_hold' : t < 155 ? 'mcm_evade' : t < 210 ? 'recommit' : 'harvest';
    kr += Math.exp(-risk) * a.kr[state];
    wr += Math.exp(-risk) * a.wr[state];
    engagementCount += a.credit[state];
    return {
      t, x, z, u: Math.round((x-x0)/(x1-x0)*10000)/10000, v: Math.round((z1-z)/(z1-z0)*10000)/10000,
      prog, lat, alt_m: h, mach: m, action: a.action[state] < 0 ? 'CLIMB' : ACTIONS[a.action[state]], phase,
      terrain_m: Math.round(terrain.elev(x, z, false)), terrain_peak_m: Math.round(peak),
      agl_m: Math.round(h - peak), rough_m: terrain.rough(x, z),
      heading_deg: roundDeg(bearingDeg(x, z, next?.x ?? ex, next?.z ?? ez)), cum_surv: +Math.exp(-risk).toFixed(6),
      salvo_load: +a.load[state].toFixed(5), primary_range_m: Math.round(a.range[state]), r_mar_m: Math.round(a.mar[state]),
      cw_support_s: Math.ceil(10 * a.cw[state]) / 10, engagement: a.credit[state], step_kr: +a.kr[state].toFixed(5), step_wr: +a.wr[state].toFixed(5),
    };
  });
  const profile = Array.from({ length: 55 }, (_, i) => interpTrajectoryAt(waypoints, terrain, clusters, bounds, i*10, physics.threat_grid, a.field));
  const eta = Math.round(act.wave1Eta), first = Math.max(30, Math.min(105, eta - 18));
  const third = Math.max(150, eta + 48), fourth = Math.max(240, third + 75);
  const milestones = [
    [first, '①', '首轮开火窗口', 'shot_hold'], [eta, '②', '来袭波规避', 'mcm_evade'],
    [third, '③', '回身再接战', 'recommit'], [fourth, '④', '中残局扫荡', 'harvest'],
  ].map(([t, badge, title, phase], i) => {
    const pt = interpTrajectoryAt(waypoints, terrain, clusters, bounds, t, physics.threat_grid, a.field);
    let j = 0;
    for (let k = 1; k < waypoints.length; k++) if (Math.abs(waypoints[k].t - t) < Math.abs(waypoints[j].t - t)) j = k;
    const previous = pt.field_index;
    const prior = waypoints[previous];
    const cwLeft = Math.max(0, prior.t + prior.cw_support_s - t);
    const split = drag[previous];
    const supporting = prof.missile.semi_active ? cwLeft > 0 : (i !== 1 && !!a.support[path[previous].state]);
    const mcm = milestoneGame(pt, prof, physics.threat_grid, clusters[previous], terrain, ALIVE[previous],
      supporting, conf, act.highAltShare, split.prior, cwLeft);
    mcm.ace_split = split;
    if (split.events) {
      mcm.best.why_zh += ' 高玩同期 ' + split.events + ' 次，拖带 ' +
        Math.round(100 * split.drag_pct) + '%，三九或山脊 ' + Math.round(100 * split.notch_ridge_pct) + '%。';
      const perPlayer = [];
      for (const [id, name] of [['back_in_black','Black'],['hotaru','Hotaru'],['shizurin','ShizuRin']]) {
        const row = split.by_ace[id];
        if (row?.events >= 5) perPlayer.push(name + ' ' + Math.round(100 * row.drag_pct) + '% (' + row.events + ')');
      }
      if (perPlayer.length) mcm.best.why_zh += ' 个人拖带占比与次数 · ' + perPlayer.join(' · ');
    }
    return { id: i+1, badge, title, phase, t, wp_index: j, u: pt.u, v: pt.v, x: pt.x,
      z: pt.z, alt_m: pt.alt_m, mach: pt.mach, mcm };
  });
  const finalRisk = path[path.length-1].risk;
  const metrics = metricsFor(finalRisk, kr, wr, prof.missile_count);
  const bench = deckBenchmark(ctx, path, clusters);
  metrics.multipath_bench = bench;
  const delta = +(100 * (act.highAltShare - base.highAltShare)).toFixed(1);
  const dt = eta - Math.round(base.wave1Eta);
  const cruise = Math.max(...waypoints.slice(2,6).map(p => p.alt_m));
  const flank = Math.round(Math.atan2(Math.abs(waypoints[3].lat), Math.max(0.001, waypoints[3].prog)) * RAD2DEG);
  const alert = Math.abs(delta) >= 5 || Math.abs(dt) >= 10;
  const drift = {
    matches: act.matches, baseline_matches: base.matches, high_alt_share: act.highAltShare, high_alt_delta_pp: delta,
    wave1_eta_s: eta, wave1_eta_delta_s: dt, cruise_alt_m: cruise, flank_deg: flank, alert, confidence: conf,
    banner_zh: (alert ? '趋势变化 · ' : '') + '动态权重 · ' + (act.matches ? act.matches + ' 场' : '样本不足，采用先验') +
      ' · 高空变化 ' + (delta >= 0 ? '+' : '') + delta.toFixed(1) + ' pp · 首波 T+' + eta + 's · 巡航 ' + cruise + ' m',
  };
  return {
    level, team, profile_id: prof.id, profile_label: prof.label, radar_name: prof.radar_name,
    radar_gimbal_deg: prof.radar_gimbal_deg, metrics, drift, meta_drift: drift, waypoints, profile, milestones,
    ace_corridor: overlay, ace_overlay: aceOverlay, ace_global: aces?.by_ace, multipath_bench: bench,
    empirical_59k: routesPack.header.empirical_59k,
    clusters: clusters.map(list => list.map(c => ({ u: c.u, v: c.v, alt: Math.round(c.alt), w: c.weight, prior: c.prior }))),
    constraints: { active_survival_max: +Math.exp(-star).toFixed(12), survival_floor: +(ALPHA * Math.exp(-star)).toFixed(12),
      survival: +Math.exp(-finalRisk).toFixed(12), engagement: engagementCount, engagement_min: E_MIN },
    wave_bands: { wave1: [first, eta+24], mcm: [eta, third], recommit: [third, fourth], harvest: [fourth, 510] },
    solve_ms: +(performance.now() - t0).toFixed(2),
  };
}
