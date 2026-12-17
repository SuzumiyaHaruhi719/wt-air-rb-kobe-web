// Pure ES-module 3D Spatiotemporal BVR + Game-Theoretic MCM Live Dynamic DP Solver.
// Exact 1-to-1 mathematical parity with algorithm/bvr_kdr_planner/{terrain_dem,mcm_game,dp_solver}.py.
// Runs in < 40 ms inside Web Worker or Node.js using prebaked WTRK + live WTM2.

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;
const G0 = 9.80665;
const TIME_STAGES = [0, 30, 60, 90, 120, 150, 180, 240, 300, 360, 420, 510];
const LATERAL_LANES = [-0.42, -0.33, -0.24, -0.15, -0.07, 0.0, 0.07, 0.15, 0.24, 0.33, 0.42];
const ALT_BANDS = [450, 4100, 5800, 7800, 9400];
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
const sigmoid = z => 1 / (1 + Math.exp(-clip(z, -20, 20)));
const calSurv = s => 0.16 + 0.76 * sigmoid((s - 0.44) * 3.8);
const calKr = k => 0.35 + 3.95 * sigmoid((k - 2.15) * 0.68);
const calWr = w => 0.38 + 0.56 * sigmoid((w - 0.54) * 4.0);

function isaAtmo(altM) {
  const h = clip(altM, 0, 22000);
  const T = h < 11000 ? 288.15 - 0.0065 * h : 216.65;
  const p = h < 11000
    ? 101325 * Math.pow(T / 288.15, 5.25588)
    : 22632.06 * Math.exp(-(h - 11000) * G0 / (287.053 * T));
  const rho = p / (287.053 * T);
  return { T, p, rho, a: Math.sqrt(1.4 * 287.053 * T) };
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

function makeTerrainSampler(m) {
  const [x0, z0, x1, z1] = m.bounds;
  const invX = 1 / (x1 - x0), invZ = 1 / (z1 - z0);
  const n = m.n, lo = m.lo, span = Math.max(1, m.hi - m.lo), water = m.water;
  const scaleU16 = span / 65535;
  const idx = (x, z) => {
    const u = (x - x0) * invX;
    const v = (z1 - z) * invZ;
    const r = clip(Math.floor(v * n), 0, n - 1);
    const c = clip(Math.floor(u * n), 0, n - 1);
    return r * n + c;
  };
  const elev = (x, z, peak = true) => {
    const arr = peak ? m.peakU16 : m.meanU16;
    const val = lo + arr[idx(x, z)] * scaleU16;
    return val > water ? val : water;
  };
  const rough = (x, z) => m.roughU8[idx(x, z)];
  const segmentClearanceOk = (ax, az, ah, bx, bz, bh, minAgl = MIN_SAFE_AGL, steps = 12) => {
    const dx = bx - ax, dz = bz - az, dh = bh - ah;
    for (let k = 1; k <= steps; k++) {
      const f = k / steps;
      const g = elev(ax + dx * f, az + dz * f, true);
      if (ah + dh * f < g + minAgl) return false;
    }
    return true;
  };
  const raycastBlocked = (tx, ty, tz, ox, oy, oz, steps = 20, clearance = 20) => {
    let maxRidge = water, blocked = false;
    const dx = ox - tx, dy = oy - ty, dz = oz - tz;
    for (let i = 1; i < steps; i++) {
      const f = i / steps;
      const g = elev(tx + dx * f, tz + dz * f, true);
      if (g > maxRidge) maxRidge = g;
      if (g + clearance > ty + dy * f) blocked = true;
    }
    return { blocked, maxRidge };
  };
  const findRidgeMask = (ox, oz, oAlt, oMach, tx, tz, tAlt) => {
    if (m.hi - water < 950) return { available: false };
    const brgT = Math.atan2(tx - ox, tz - oz);
    const spd = Math.max(240, oMach * 310);
    let best = null;
    for (const off of [-125, -105, -85, -65, 65, 85, 105, 125]) {
      const ang = brgT + off * DEG2RAD;
      for (const d of [3500, 6000, 9500]) {
        const ex = ox + Math.sin(ang) * d, ez = oz + Math.cos(ang) * d;
        if (ex <= x0 + 2500 || ex >= x1 - 2500 || ez <= z0 + 2500 || ez >= z1 - 2500) continue;
        const gEnd = elev(ex, ez, true);
        const maskAlt = Math.max(gEnd + 450, Math.min(oAlt - 650, m.hi - 150));
        if (maskAlt < water + 1000) continue;
        const rc = raycastBlocked(tx, tAlt, tz, ex, maskAlt, ez, 20, 20);
        if (rc.blocked && rc.maxRidge >= Math.max(water + 1050, gEnd + 250)) {
          const tMask = +(d / spd + 1.8).toFixed(1);
          if (!best || tMask < best.mask_time_s) {
            best = {
              available: true,
              mask_time_s: tMask,
              ridge_peak_m: Math.round(rc.maxRidge),
              ridge_dist_km: +(d / 1000).toFixed(1),
              escape_bearing_deg: roundDeg(ang * RAD2DEG),
              mask_u: +((ex - x0) * invX).toFixed(4),
              mask_v: +((z1 - ez) * invZ).toFixed(4),
              mask_alt_m: Math.round(maskAlt),
            };
          }
          break;
        }
      }
    }
    return best || { available: false };
  };
  return { elev, rough, segmentClearanceOk, raycastBlocked, findRidgeMask, water, ridgeScore: m.ridge_score, hi: m.hi };
}

function aircraftPs(prof, altM, mach, loadG = 1) {
  const h = clip(altM, 0, 14000), m = clip(mach, 0.35, 2.4);
  const { rho, a } = isaAtmo(h);
  const rhoR = rho / 1.225;
  const hFrac = Math.min(1, h / 9000);
  let mMax = prof.mach_sl_max + (prof.mach_alt_max - prof.mach_sl_max) * Math.pow(hFrac, 0.85);
  if (h > 9500) mMax *= Math.max(0.75, 1 - 0.04 * (h - 9500) / 1000);
  const blend = Math.min(1, h / 8000);
  const psPeak = 0.55 * (prof.ps_sl_m095 * (1 - blend) + prof.ps_8km_m125 * blend) + 0.45 * (prof.ps_sl_m095 * Math.pow(rhoR, 0.68));
  const waveDip = 1 - 0.14 * Math.exp(-Math.pow((m - 1.05) / 0.10, 2));
  let ps1;
  if (m <= mMax) {
    const r = m / Math.max(0.5, mMax);
    ps1 = psPeak * waveDip * Math.min(1, Math.pow(m / 0.72, 1.15)) * Math.max(0, 1 - Math.pow(Math.max(0, (r - 0.52) / 0.48), 2.2));
  } else {
    ps1 = -120 * (m - mMax) * (1 + 1.5 * rhoR);
  }
  const v = m * a;
  const qDyn = 0.5 * rho * v * v;
  const kEff = prof.k_ind_base * Math.pow(62720 / Math.max(qDyn, 8000), 0.72);
  const n = clip(loadG, 1, prof.max_g);
  return ps1 - kEff * (n * n - 1);
}

function climbStep(prof, altM, mach, dt, targetAlt, targetMach, loadG = 1) {
  const { a } = isaAtmo(altM);
  const v = Math.max(120, mach * a);
  const ps = aircraftPs(prof, altM, mach, loadG);
  const dhWant = clip((targetAlt - altM) / Math.max(dt, 1), -180, 220);
  let dhAct, dvDt;
  if (dhWant < 0) {
    dhAct = Math.max(-220, dhWant);
    dvDt = G0 * (ps - dhAct) / v;
  } else {
    const dvNeed = clip((targetMach * a - v) / Math.max(dt, 1), -25, 35);
    const eAcc = (v / G0) * Math.max(0, dvNeed);
    if (ps > eAcc) {
      dhAct = Math.min(dhWant, ps - eAcc);
      dvDt = G0 * (ps - dhAct) / v;
    } else {
      dhAct = Math.max(0, Math.min(dhWant, ps * (mach >= 0.95 ? 0.72 : 0.40)));
      dvDt = G0 * (ps - dhAct) / v;
    }
  }
  const newAlt = clip(altM + dhAct * dt, 25, 12500);
  const { a: aNew } = isaAtmo(newAlt);
  const hFrac = Math.min(1, newAlt / 9000);
  const mCap = Math.min(1.48, (prof.mach_sl_max + (prof.mach_alt_max - prof.mach_sl_max) * Math.pow(hFrac, 0.85)) * 0.90);
  const newV = clip(v + dvDt * dt, 130, mCap * aNew);
  return [newAlt, newV / aNew];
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

function evalSecondaryGeometry(wx, wz, brg1, secondaries) {
  const secInfo = [];
  let maxSep = 0, crossBrg = normDeg(brg1 + 45), crossDistKm = 38, rawLoad = 0, crossU = null, crossV = null;
  for (const st of secondaries) {
    const rs = Math.max(2000, Math.hypot(st.x - wx, st.z - wz));
    const brgs = bearingDeg(wx, wz, st.x, st.z);
    const sep = angDiff(brg1, brgs);
    if (sep >= 25 && rs < 52000) {
      const rf = clip((52000 - rs) / 32000, 0, 1);
      if (rf > 0) {
        secInfo.push({ rs, brgs, sep, weight: st.weight, rf });
        rawLoad += st.weight * 2.0 * rf;
        if (sep > maxSep) {
          maxSep = sep; crossBrg = brgs; crossDistKm = rs / 1000; crossU = st.u; crossV = st.v;
        }
      }
    }
  }
  return { secInfo, maxSep, crossBrg, crossDistKm, rawLoad, crossU, crossV };
}

function evalDragSign(brg1, secInfo, prefSign) {
  if (!secInfo.length) return { q: prefSign, pCross: 1.0, pincerHaz: 0, minTh: 180 };
  let bestQ = prefSign, bestP = -1, bestPincer = 0, bestMinTh = 180;
  for (const q of [prefSign, -prefSign]) {
    const hdg = normDeg(brg1 + q * 150);
    let pincerHaz = 0, coldLoad = 0, minTh = 180;
    for (const s of secInfo) {
      const th = angDiff(hdg, s.brgs);
      if (th < minTh) minTh = th;
      if (th < 95) {
        const closeF = Math.max(0, Math.cos(th * DEG2RAD));
        pincerHaz += s.weight * 2.4 * s.rf * (0.25 + 0.75 * closeF);
      } else {
        coldLoad += s.weight * 1.6 * s.rf;
      }
    }
    const pCross = clip(1 - 0.14 * Math.min(1.5, coldLoad) - 0.58 * Math.min(1.20, pincerHaz), 0.26, 0.995);
    if (pCross > bestP + 1e-6) {
      bestP = pCross; bestQ = q; bestPincer = pincerHaz; bestMinTh = minTh;
    }
  }
  return { q: bestQ, pCross: bestP, pincerHaz: bestPincer, minTh: bestMinTh };
}

function evalNotchSign(brg1, secInfo, prefSign) {
  let bestQ = prefSign, bestP = -1, bestHaz = 0;
  for (const q of [prefSign, -prefSign]) {
    const hdg = normDeg(brg1 + q * 90);
    let haz = 0;
    for (const s of secInfo) {
      const th = angDiff(hdg, s.brgs);
      const absCos = Math.abs(Math.cos(th * DEG2RAD));
      const expS = th < 75 ? 1.25 * absCos : th > 105 ? 0.95 * absCos : 0.30 * absCos;
      haz += s.weight * 2.4 * s.rf * expS;
    }
    const pCross = clip(1 - 0.62 * Math.min(1.25, haz), 0.28, 0.99);
    if (pCross > bestP + 1e-6) {
      bestP = pCross; bestQ = q; bestHaz = haz;
    }
  }
  return { q: bestQ, pCross: bestP, haz: bestHaz };
}

function evalCrankSign(brg1, crankAng, secInfo, prefSign, isSarh) {
  let bestQ = prefSign, bestP = -1;
  for (const q of [prefSign, -prefSign]) {
    const hdg = normDeg(brg1 + q * crankAng);
    let haz = 0;
    for (const s of secInfo) {
      const th = angDiff(hdg, s.brgs);
      if (th < 85) haz += s.weight * 2.0 * s.rf * (0.35 + 0.65 * Math.cos(th * DEG2RAD));
      else haz += s.weight * 0.7 * s.rf;
    }
    const mult = isSarh ? 0.34 : 0.25;
    const pCross = clip(1 - mult * Math.min(1.25, haz), isSarh ? 0.45 : 0.62, 0.99);
    if (pCross > bestP + 1e-6) { bestP = pCross; bestQ = q; }
  }
  return { q: bestQ, pCross: bestP };
}

function evalMcmFast(wx, wz, altM, mach, prof, isSarh, threatGrid, primary, secondaries, groundPeak, roughM, losBlocked, nearRidgePeak, isLowBand) {
  const agl = Math.max(20, altM - groundPeak);
  const r1 = Math.max(1500, Math.hypot(primary.x - wx, primary.z - wz));
  const brg1 = bearingDeg(wx, wz, primary.x, primary.z);
  const tg = interpThreat(threatGrid, primary.alt, altM);
  const rMar = Math.max(7000, tg.r_mar);
  const rNez = Math.max(5500, tg.r_nez);
  const tti = Math.max(4.5, (r1 / 28000) * tg.tti_28k);

  const { secInfo, crossBrg, rawLoad } = evalSecondaryGeometry(wx, wz, brg1, secondaries);
  let prefSign = 1;
  if (secInfo.length) {
    const sSep = (((crossBrg - brg1 + 180) % 360) + 360) % 360 - 180;
    prefSign = sSep >= 0 ? -1 : 1;
  }

  const marRatio = r1 / rMar;
  if (isLowBand) {
    const mp = evalMultipath(42, Math.max(primary.alt, 5500), r1, roughM, 12, Math.min(1, 0.30 + 0.35 * rawLoad));
    const pMp = mp.pSurv * Math.max(0.68, 1 - 0.24 * Math.min(1.2, rawLoad));
    return { best_surv: pMp, best_action: 'LOW_MULTIPATH', cross_load: rawLoad, r_mar: rMar, r_nez: rNez, tti, r1 };
  }

  const hasBank = agl >= 1800;
  let pDrag1;
  if (marRatio >= 1.05 && hasBank) pDrag1 = Math.min(0.975, 0.90 + 0.075 * Math.min(1, (marRatio - 1) / 0.35));
  else if (marRatio >= 0.85 && hasBank) pDrag1 = 0.72 + 0.18 * ((marRatio - 0.85) / 0.20);
  else if (hasBank) pDrag1 = Math.max(0.28, 0.72 * Math.pow(marRatio / 0.85, 1.4));
  else pDrag1 = clip(0.56 * marRatio, 0.22, 0.74);
  const dragRes = evalDragSign(brg1, secInfo, prefSign);
  const pDrag = pDrag1 * dragRes.pCross;
  const dragEff = pDrag;

  const dhAbove = (primary.alt + 1200) - altM;
  const lookDown = dhAbove >= 400 ? 1 : Math.max(0.42, 0.78 + dhAbove / 3200);
  const pNotch1 = clip((0.79 * lookDown + (prof.cm_chaff_count >= 60 ? 0.06 : 0.02)) * (tti >= 5.5 ? 1 : 0.80), 0.35, 0.92);
  const notchRes = evalNotchSign(brg1, secInfo, prefSign);
  const pNotch = pNotch1 * notchRes.pCross;

  let pRidge = 0;
  if (losBlocked || (nearRidgePeak >= Math.max(1100, groundPeak + 450) && altM <= nearRidgePeak + 900)) {
    pRidge = (losBlocked ? 0.96 : 0.925) * Math.max(0.84, 1 - 0.14 * Math.min(1, rawLoad));
  }

  const crankAng = Math.min(Math.max(48, prof.radar_gimbal_deg - 6), 82);
  let pCrank = 0;
  if (r1 >= rMar * 1.18 && agl >= 2500) {
    let pCrank1 = Math.min(0.95, 0.85 + 0.10 * Math.min(1, (marRatio - 1.18) / 0.45));
    if (isSarh) pCrank1 *= 0.92;
    const crankRes = evalCrankSign(brg1, crankAng, secInfo, prefSign, isSarh);
    pCrank = pCrank1 * crankRes.pCross;
  }

  let bestSurv = dragEff, bestAct = 'ENERGY_DRAG';
  if (pNotch > bestSurv) { bestSurv = pNotch; bestAct = 'DOPPLER_NOTCH'; }
  if (pRidge > bestSurv) { bestSurv = pRidge; bestAct = 'RIDGE_MASK'; }
  if (pCrank > bestSurv) { bestSurv = pCrank; bestAct = 'FPOLE_CRANK'; }

  if (isSarh && r1 < rMar * 1.25) {
    bestSurv *= Math.max(0.86, 1 - 0.08 * Math.min(1.2, rawLoad + Math.max(0, 1.25 - marRatio)));
  }

  return { best_surv: clip(bestSurv, 0.25, 0.985), best_action: bestAct, cross_load: rawLoad, r_mar: rMar, r_nez: rNez, tti, r1 };
}

function evalMcmSubgame(wx, wz, altM, mach, hdgDeg, prof, threatGrid, primary, secondaries, groundPeak, roughM, ridgeInfo, hasOwnMsl) {
  const agl = Math.max(20, altM - groundPeak);
  const isSarh = Boolean(prof.missile?.semi_active);
  const r1 = Math.max(1500, Math.hypot(primary.x - wx, primary.z - wz));
  const brg1 = bearingDeg(wx, wz, primary.x, primary.z);
  const tg = interpThreat(threatGrid, primary.alt, altM);
  const rMar = Math.max(7000, tg.r_mar || 20000);
  const rNez = Math.max(5500, tg.r_nez || 18000);
  const tti = Math.max(4.5, (r1 / 28000) * (tg.tti_28k || 23));

  const { secInfo, maxSep, crossBrg, crossDistKm, rawLoad: crossLoad, crossU, crossV } = evalSecondaryGeometry(wx, wz, brg1, secondaries);

  let prefSign = 1;
  if (secInfo.length) {
    const sSep = (((crossBrg - brg1 + 180) % 360) + 360) % 360 - 180;
    prefSign = sSep >= 0 ? -1 : 1;
  } else {
    const sOwn = (((hdgDeg - brg1 + 180) % 360) + 360) % 360 - 180;
    prefSign = sOwn >= 0 ? 1 : -1;
  }

  const marRatio = r1 / rMar;
  const options = [];

  // 1. ENERGY_DRAG (both L/R signs evaluated)
  const dragRes = evalDragSign(brg1, secInfo, prefSign);
  const hasBank = agl >= 1800;
  const altDrop = hasBank ? Math.min(1750, Math.max(0, agl - 1400) * 0.34) : 0;
  const dragPitch = hasBank ? -+clip(altDrop / 145, 5, 12).toFixed(1) : -1;
  const dragHdg = roundDeg(brg1 + dragRes.q * 150);
  const dragDur = +clip(9.5 + (rMar - r1) / 4500 + (hasBank ? 0 : 3), 8, 15).toFixed(1);
  const dragPostAlt = Math.round(Math.max(groundPeak + 1200, altM - altDrop));
  const dragPostMach = +clip(mach + (0.14 * (altDrop / 1200) + (prof.ps_8km_m125 >= 165 ? 0.05 : 0.01) - 0.06), 0.88, 1.42).toFixed(2);
  let pDrag1;
  if (marRatio >= 1.05 && hasBank) pDrag1 = Math.min(0.975, 0.90 + 0.075 * Math.min(1, (marRatio - 1) / 0.35));
  else if (marRatio >= 0.85 && hasBank) pDrag1 = 0.72 + 0.18 * ((marRatio - 0.85) / 0.20);
  else if (hasBank) pDrag1 = Math.max(0.28, 0.72 * Math.pow(marRatio / 0.85, 1.4));
  else pDrag1 = clip(0.56 * marRatio, 0.22, 0.74);
  const pDragCross = dragRes.pCross;
  const pDrag = +(pDrag1 * pDragCross).toFixed(4);
  const dragRangeLoss = +(dragDur * dragPostMach * 310 * 0.85 / 1000).toFixed(1);
  const dragRecommit = dragPostAlt >= groundPeak + 2200 && dragPostMach >= 1.08 && dragRes.pincerHaz < 0.25;
  const dragWhy = dragRes.pincerHaz > 0.20
    ? `当前距主威胁 ${(r1 / 1000).toFixed(1)} km（MAR ≈ ${(rMar / 1000).toFixed(1)} km），但后方存在 ${Math.round(maxSep)}° 夹击次威胁（拖带航向距次威胁仅 ${Math.round(dragRes.minTh)}°），纯冷向俯冲拖带会逼近次威胁火力圈（交叉存活降至 ${Math.round(pDragCross * 100)}%），建议改切三九正交凹口或借山脊脱出。`
    : `当前距主威胁 ${(r1 / 1000).toFixed(1)} km（MAR ≈ ${(rMar / 1000).toFixed(1)} km），` +
      (crossLoad > 0.25 ? `且存在 ${Math.round(maxSep)}° 侧向交叉火力；` : '高空势能储备充足；') +
      `向远离次威胁一侧斜向俯冲 ${Math.abs(dragPitch).toFixed(0)}° 换速至 M ${dragPostMach.toFixed(2)}，可同时拉开主/次威胁距离，规避后零掉速即可回身反打。`;
  options.push({
    action: 'ENERGY_DRAG',
    label_zh: MCM_LABELS.ENERGY_DRAG,
    feasible: hasBank || marRatio >= 1.15,
    survival_prob: pDrag,
    primary_surv: +pDrag1.toFixed(4),
    crossfire_surv: +pDragCross.toFixed(4),
    post_mach: dragPostMach,
    post_alt_m: dragPostAlt,
    range_loss_km: dragRangeLoss,
    recommit_ready: dragRecommit,
    payoff: +(pDrag * 100 + 12 * (dragPostMach - 0.90) + (dragRecommit ? 6.5 : -4) - 0.45 * dragRangeLoss).toFixed(2),
    prescription: {
      heading_deg: dragHdg, bank_deg: 55, pitch_deg: dragPitch,
      alt_from_m: Math.round(altM), alt_to_m: dragPostAlt, target_mach: dragPostMach,
      duration_s: dragDur, vector_bearing_deg: dragHdg,
      chaff_jink: '脱离段保加力无需盲目泼箔条；末段导弹减速后立即拉升 15° 回身反打 (Recommit)',
    },
    why_zh: dragWhy,
  });

  // 2. DOPPLER_NOTCH (both L/R signs evaluated)
  const notchRes = evalNotchSign(brg1, secInfo, prefSign);
  const notchHdg = roundDeg(brg1 + notchRes.q * 90);
  const dhAbove = (primary.alt + 1200) - altM;
  const lookDown = dhAbove >= 400 ? 1 : Math.max(0.42, 0.78 + dhAbove / 3200);
  const pNotch1 = clip((0.79 * lookDown + (prof.cm_chaff_count >= 60 ? 0.06 : 0.02)) * (tti >= 5.5 ? 1 : 0.80), 0.35, 0.92);
  const pNotchCross = notchRes.pCross;
  const pNotch = +(pNotch1 * pNotchCross).toFixed(4);
  const notchDur = +clip(tti * 0.55, 6.5, 11).toFixed(1);
  const notchPostMach = +Math.max(0.76, mach - (prof.k_ind_base <= 2.0 ? 0.16 : 0.22)).toFixed(2);
  const notchPostAlt = Math.round(Math.max(groundPeak + 600, altM - 650));
  const notchRecommit = notchPostMach >= 0.92 && notchRes.haz < 0.35;
  const notchWhy = maxSep >= 145 && pNotchCross >= 0.80
    ? `面对 ${Math.round(maxSep)}° 前后夹击，切 ${String(notchHdg).padStart(3, '0')}° 三九线可同时接近主/次威胁的双重零多普勒波束（交叉存活高达 ${Math.round(pNotchCross * 100)}%），避免冷向拖带迎头撞入后方敌弹。`
    : notchRes.haz > 0.30
      ? (marRatio < 0.95 ? '已逼近 MAR 内压迫，切三九配正交变向可破主威胁 INS；' : '虽能守住前压战线，') +
        `但侧向 ${Math.round(maxSep)}° 交叉火力仍对你形成强径向速度暴露（交叉存活骤降至 ${Math.round(pNotchCross * 100)}%）！`
      : (marRatio < 0.95 ? '已进入 MAR 内单轴压迫，必须切三九线配正交变向破 INS 复锁；' : '可守住前压距离，') +
        `但会损失约 ΔM=${(mach - notchPostMach).toFixed(2)} 速度能量（下视杂波系数 ${lookDown.toFixed(2)}）。`;
  options.push({
    action: 'DOPPLER_NOTCH',
    label_zh: MCM_LABELS.DOPPLER_NOTCH,
    feasible: true,
    survival_prob: pNotch,
    primary_surv: +pNotch1.toFixed(4),
    crossfire_surv: +pNotchCross.toFixed(4),
    post_mach: notchPostMach,
    post_alt_m: notchPostAlt,
    range_loss_km: 1.2,
    recommit_ready: notchRecommit,
    payoff: +(pNotch * 100 + 10 * (notchPostMach - 0.90) + (notchRecommit ? 4.5 : -5) - 0.54 + (marRatio < 0.92 ? 6 : 0)).toFixed(2),
    prescription: {
      heading_deg: notchHdg, bank_deg: 75, pitch_deg: -4,
      alt_from_m: Math.round(altM), alt_to_m: notchPostAlt, target_mach: notchPostMach,
      duration_s: notchDur, vector_bearing_deg: notchHdg,
      chaff_jink: '精准切 88°–92° 三九线同时 0.8s 节拍抛洒箔条，脱锁后立刻做 >8° 正交俯冲/拉起脱离 5.7° INS 复锁锥',
    },
    why_zh: notchWhy,
  });

  // 3. RIDGE_MASK
  const ridgeOk = Boolean(ridgeInfo?.available && ridgeInfo.mask_time_s < tti - 2.5 && ridgeInfo.ridge_peak_m >= Math.max(1100, groundPeak + 450));
  const pRidge1 = ridgeOk ? Math.min(0.965, 0.91 + 0.055 * Math.min(1, (tti - ridgeInfo.mask_time_s - 2.5) / 6)) : 0;
  const pRidgeCross = ridgeOk ? Math.max(0.84, 1 - 0.14 * Math.min(1, crossLoad)) : 0;
  const pRidge = +(pRidge1 * pRidgeCross).toFixed(4);
  const ridgePostMach = +Math.max(0.96, mach - 0.04).toFixed(2);
  const ridgePostAlt = ridgeOk ? Math.round(Math.max(ridgeInfo.ridge_peak_m - 120, groundPeak + 900)) : Math.round(altM);
  const ridgeHdg = ridgeOk ? roundDeg(ridgeInfo.escape_bearing_deg) : dragHdg;
  options.push({
    action: 'RIDGE_MASK',
    label_zh: MCM_LABELS.RIDGE_MASK,
    feasible: ridgeOk,
    survival_prob: pRidge,
    primary_surv: +pRidge1.toFixed(4),
    crossfire_surv: +pRidgeCross.toFixed(4),
    post_mach: ridgePostMach,
    post_alt_m: ridgePostAlt,
    range_loss_km: ridgeOk ? +(ridgeInfo.ridge_dist_km * 0.45).toFixed(1) : 0,
    recommit_ready: ridgeOk && ridgePostMach >= 0.95,
    payoff: ridgeOk ? +(pRidge * 100 + 13 * (ridgePostMach - 0.90) + 8).toFixed(2) : -999,
    prescription: {
      heading_deg: ridgeHdg, bank_deg: 45, pitch_deg: -5,
      alt_from_m: Math.round(altM), alt_to_m: ridgePostAlt, target_mach: ridgePostMach,
      duration_s: ridgeOk ? ridgeInfo.mask_time_s : 0,
      vector_bearing_deg: ridgeHdg,
      ridge_peak_m: ridgeOk ? ridgeInfo.ridge_peak_m : 0,
      mask_u: ridgeOk ? ridgeInfo.mask_u : null,
      mask_v: ridgeOk ? ridgeInfo.mask_v : null,
      chaff_jink: ridgeOk
        ? `切入 ${ridgeInfo.ridge_peak_m}m 山脊背坡实现 3D 地形 LOS 断锁（${ridgeInfo.mask_time_s}s < TTI ${tti.toFixed(1)}s），零掉速保位反打`
        : '当前航段附近无足够高度山脊（需 >1,100m ASL 且 T_mask < TTI - 2.5s），不可用',
    },
    why_zh: ridgeOk
      ? `真实 16-bit DEM 射线验证：${ridgeInfo.ridge_dist_km} km 处存在 ${ridgeInfo.ridge_peak_m}m 高山脊，${ridgeInfo.mask_time_s}s 内硬切断导引头视线，零掉速保中场。`
      : '本区域地形较平缓或山脊高度不足以在高空提供有效 LOS 遮蔽。',
  });

  // 4. FPOLE_CRANK (SARH = continuous CW illumination to Splash, NEVER Pitbull!)
  const crankAng = Math.min(Math.max(48, prof.radar_gimbal_deg - 6), 82);
  const crankRes = evalCrankSign(brg1, crankAng, secInfo, prefSign, isSarh);
  const crankHdg = roundDeg(brg1 + crankRes.q * crankAng);
  const crankOk = r1 >= rMar * 1.18 && agl >= 2500;
  let pCrank1 = crankOk ? Math.min(0.95, 0.85 + 0.10 * Math.min(1, (marRatio - 1.18) / 0.45)) : 0.45;
  if (isSarh && crankOk) pCrank1 *= 0.92;
  const pCrankCross = crankRes.pCross;
  const pCrank = +(pCrank1 * pCrankCross).toFixed(4);
  const crankPostMach = +Math.max(0.98, mach - 0.03).toFixed(2);
  const crankDur = +clip(tti * (isSarh ? 0.72 : 0.35) + 2.5, 6, isSarh ? 18 : 13).toFixed(1);
  const mslLabel = prof.missile?.label || 'SARH';
  const crankJink = isSarh
    ? `压住 ${prof.radar_name} ±${Math.round(crankAng)}° 雷达天线极限偏置，保持连续波半主动持续照射直至导弹命中 Splash（不可提前冷转断锁），命中后再转斜向拖带或三九凹口`
    : `压住 ${prof.radar_name} ±${Math.round(crankAng)}° 扫描极限偏置导引我方首轮压制弹至 Pitbull，随后立即转入斜向能量拖带`;
  const crankWhy = isSarh
    ? (crankOk
        ? `半主动弹（${mslLabel}）无主动导引头，须在 MAR 外（${(r1 / 1000).toFixed(1)} km > ${(rMar / 1000).toFixed(1)} km）压住 ${prof.radar_name} ±${prof.radar_gimbal_deg}° 天线极限偏置持续照射直至命中（Splash）；持续照射期间须规避多轴交叉火力。`
        : `距离 ${(r1 / 1000).toFixed(1)} km 已逼近 MAR (${(rMar / 1000).toFixed(1)} km)，继续持续半主动照射将跌入不可脱离区。`)
    : (crankOk
        ? `距离仍在 MAR 外（${(r1 / 1000).toFixed(1)} km > ${(rMar / 1000).toFixed(1)} km），利用 ${prof.radar_name} ±${prof.radar_gimbal_deg}° 偏置角将接近率减半并完成 Shot-Hold 压制，迫使敌机先防卫后再无伤脱离。`
        : `距离 ${(r1 / 1000).toFixed(1)} km 已逼近 MAR (${(rMar / 1000).toFixed(1)} km)，继续偏置维持将跌入不可拖带区。`);
  options.push({
    action: 'FPOLE_CRANK',
    label_zh: isSarh ? '极限偏置持续半主动照射 (SARH)' : MCM_LABELS.FPOLE_CRANK,
    feasible: crankOk,
    survival_prob: pCrank,
    primary_surv: +pCrank1.toFixed(4),
    crossfire_surv: +pCrankCross.toFixed(4),
    post_mach: crankPostMach,
    post_alt_m: Math.round(altM),
    range_loss_km: +(crankDur * 0.12).toFixed(1),
    recommit_ready: true,
    payoff: crankOk ? +(pCrank * 100 + 10 * (crankPostMach - 0.90) + (hasOwnMsl ? (isSarh ? 8.5 : 11) : 2)).toFixed(2) : -50,
    prescription: {
      heading_deg: crankHdg, bank_deg: 40, pitch_deg: 0,
      alt_from_m: Math.round(altM), alt_to_m: Math.round(altM), target_mach: crankPostMach,
      duration_s: crankDur, vector_bearing_deg: crankHdg,
      chaff_jink: crankJink,
    },
    why_zh: crankWhy,
  });

  // 5. LOW_MULTIPATH benchmark
  const mp = evalMultipath(42, Math.max(primary.alt, 5500), r1, roughM, 12, Math.min(1, 0.30 + 0.45 * crossLoad));
  const pMpCross = Math.max(0.70, 1 - 0.25 * Math.min(1.2, crossLoad));
  const pMp = +(mp.pSurv * pMpCross).toFixed(4);
  const mpPostMach = +clip(mach - 0.14, 0.82, 1.04).toFixed(2);
  const mpHdg = roundDeg(brg1);
  options.push({
    action: 'LOW_MULTIPATH',
    label_zh: MCM_LABELS.LOW_MULTIPATH,
    feasible: true,
    survival_prob: pMp,
    primary_surv: +mp.pSurv.toFixed(4),
    crossfire_surv: +pMpCross.toFixed(4),
    post_mach: mpPostMach,
    post_alt_m: Math.round(groundPeak + 45),
    range_loss_km: 0,
    recommit_ready: false,
    payoff: +(pMp * 100 - 18).toFixed(2),
    prescription: {
      heading_deg: mpHdg, bank_deg: 20, pitch_deg: 0,
      alt_from_m: Math.round(groundPeak + 45), alt_to_m: Math.round(groundPeak + 45),
      target_mach: mpPostMach, duration_s: 12, vector_bearing_deg: mpHdg,
      chaff_jink: '不推荐：高空来袭弹俯冲角过陡，贴地多路径极易被近炸溅射与地形起伏击穿，且仰射射程腰斩',
    },
    why_zh: `高空敌弹末段俯冲角 θ≈${Math.round(mp.thetaDive)}°（镜像偏移缩至 ${Math.round(mp.mpMiss)}m 落入近炸溅射区），` +
      `叠加地形起伏破 55m 风险 ${Math.round(mp.bumpRisk * 100)}% 与仰射射程折损 ${Math.round((1 - mp.upwardMult) * 100)}%，存活率与 KR/WR 全面落后。`,
  });

  const cands = options.filter(o => o.feasible && o.action !== 'LOW_MULTIPATH');
  const best = (cands.length ? cands : options.filter(o => o.feasible)).reduce((a, b) => b.payoff > a.payoff ? b : a);

  return {
    best_action: best.action,
    best_label_zh: best.label_zh,
    best,
    options,
    geometry: {
      primary_range_km: +(r1 / 1000).toFixed(1),
      primary_bearing_deg: roundDeg(brg1),
      primary_alt_m: Math.round(primary.alt),
      primary_u: primary.u,
      primary_v: primary.v,
      r_mar_km: +(rMar / 1000).toFixed(1),
      r_nez_km: +(rNez / 1000).toFixed(1),
      tti_s: +tti.toFixed(1),
      dive_angle_deg: +tg.dive_deg.toFixed(1),
      crossfire_load: +crossLoad.toFixed(3),
      crossfire_sep_deg: Math.round(maxSep),
      crossfire_bearing_deg: roundDeg(crossBrg),
      crossfire_dist_km: +crossDistKm.toFixed(1),
      crossfire_u: crossU,
      crossfire_v: crossV,
    },
  };
}

export function extractDynamicWeights(wtm2Pack, opt) {
  const { meta, data } = wtm2Pack;
  const { g, fields, offsets } = data;
  const slots = g * g;
  const [keys, nn, mm] = fields;
  const enemyT = opt.team === 1 ? 1 : 0;
  const ownT = 1 - enemyT;

  const applies = (grp, scope, era) => {
    if (grp.scene !== opt.scene) return false;
    if (opt.br === 'top' ? grp.br === 0 : opt.br !== 'all' && grp.br !== Number(opt.br)) return false;
    return scope === 4 || (scope === 3 ? (era === '2.61' ? grp.age === 4 : grp.age <= 3) : grp.age <= scope);
  };

  const agg = (scope, era) => {
    const groups = meta.groups.filter(grp => applies(grp, scope, era));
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
          totOwn[cell] += n;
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
  const baseline = agg(3, '2.63');
  if (active.matches === 0 && baseline.matches > 0) active = baseline;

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

function buildProgSchedule(span, prof, isSarh) {
  const hiEnv = prof.off_vs_high[Math.min(3, prof.off_vs_high.length - 1)];
  const rMaxHi = hiEnv.r_max;
  const standoffM = isSarh ? Math.min(34000, rMaxHi * 0.48) : clip(rMaxHi * 0.44, 18000, 44000);
  const engageProg = clip(0.54 - (standoffM - 24000) / Math.max(45000, span * 1.45), 0.28, 0.56);
  const dragDrop = isSarh ? 0.02 : (rMaxHi >= 75000 ? 0.06 : 0.04);

  const raw = [
    0.0,
    engageProg * 0.30,
    engageProg * 0.64,
    engageProg * 0.92,
    engageProg * 1.02,
    Math.max(0.18, engageProg * 1.02 - dragDrop),
    engageProg * 1.08,
    Math.min(0.76, engageProg + 0.16),
    Math.min(0.80, engageProg + 0.22),
    Math.min(0.83, engageProg + 0.26),
    Math.min(0.85, engageProg + 0.29),
    Math.min(0.86, engageProg + 0.31),
  ];
  const prog = [0.0];
  for (let ti = 1; ti < TIME_STAGES.length; ti++) {
    const dt = TIME_STAGES[ti] - TIME_STAGES[ti - 1];
    const vNom = ti === 1
      ? 265 + 0.22 * (prof.ps_sl_m095 - 260)
      : ti === 2
        ? (0.78 * prof.opt_climb_mach + 0.16) * 305
        : Math.min(1.26, prof.opt_climb_mach + 0.08) * 300;
    const maxDp = (vNom * dt * 0.78) / Math.max(10000, span);
    prog.push(clip(clip(raw[ti], prog[ti - 1] - maxDp, prog[ti - 1] + maxDp), 0, 0.88));
  }
  return prog;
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

function extractClusters(enPos, enHigh, enLaunch, g, sl, bounds, fx, fz) {
  const slots = g * g, off = sl * slots, [x0, z0, x1, z1] = bounds;
  const w = new Float32Array(slots);
  let tot = 0;
  for (let i = 0; i < slots; i++) {
    const v = enPos[off + i] + 4.5 * enLaunch[off + i];
    w[i] = v; tot += v;
  }
  if (tot < 1e-3) {
    return [{ x: fx, z: fz, u: (fx - x0) / (x1 - x0), v: (z1 - fz) / (z1 - z0), alt: 7200, mach: 1.25, weight: 1 }];
  }
  const order = [];
  for (let i = 0; i < slots; i++) if (w[i] > 0) order.push(i);
  order.sort((a, b) => (w[b] - w[a]) || (a - b));
  const minSep = Math.max(2, Math.floor(g * 0.22 + 0.5));
  const picked = [], clusters = [];
  for (const fi of order) {
    const r = Math.floor(fi / g), c = fi % g;
    if (picked.some(([pr, pc]) => Math.hypot(r - pr, c - pc) < minSep)) continue;
    picked.push([r, c]);
    let pSum = 0, hiSum = 0, posSum = 0, rSum = 0, cSum = 0;
    for (let rr = Math.max(0, r - 1); rr <= Math.min(g - 1, r + 1); rr++) {
      for (let cc = Math.max(0, c - 1); cc <= Math.min(g - 1, c + 1); cc++) {
        const k = rr * g + cc, wk = w[k];
        pSum += wk; rSum += rr * wk; cSum += cc * wk;
        hiSum += enHigh[off + k]; posSum += enPos[off + k];
      }
    }
    const rm = rSum / Math.max(1e-6, pSum), cm = cSum / Math.max(1e-6, pSum);
    const u = (cm + 0.5) / g, v = (rm + 0.5) / g;
    const tx = x0 + u * (x1 - x0), tz = z1 - v * (z1 - z0);
    const hiFrac = Math.min(1, hiSum / Math.max(1e-3, posSum));
    clusters.push({ x: tx, z: tz, u: +u.toFixed(4), v: +v.toFixed(4), alt: 3200 + 5200 * hiFrac, mach: 1.05 + 0.28 * hiFrac, weight: pSum / tot });
    if (clusters.length >= 3) break;
  }
  return clusters.length ? clusters : [{ x: fx, z: fz, u: (fx - x0) / (x1 - x0), v: (z1 - fz) / (z1 - z0), alt: 7200, mach: 1.25, weight: 1 }];
}

function interpTrajectoryAt(waypoints, terrain, clustersByT, bounds, tSec) {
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

  const th = clustersByT[Math.min(nT - 1, seg)][0];
  const threatLevel = tSec < 50 ? 0.1 : clip(1.15 - Math.hypot(th.x - wx, th.z - wz) / 48000, 0.12, 1.0);
  const phase = tSec < 60 ? 'climb' : tSec < 95 ? 'shot_hold' : tSec < 155 ? 'mcm_evade' : tSec < 210 ? 'recommit' : 'harvest';
  return {
    t: Math.round(tSec),
    u: +((wx - x0) / (x1 - x0)).toFixed(4),
    v: +((z1 - wz) / (z1 - z0)).toFixed(4),
    x: Math.round(wx),
    z: Math.round(wz),
    alt_m: Math.round(Math.max(gPeak + MIN_SAFE_AGL, alt)),
    terrain_m: Math.round(gMean),
    terrain_peak_m: Math.round(gPeak),
    agl_m: Math.round(Math.max(MIN_SAFE_AGL, alt - gPeak)),
    mach: +mach.toFixed(2),
    heading_deg: roundDeg(hdg),
    phase,
    threat: +threatLevel.toFixed(2),
    rough_m: Math.round(roughM),
    seg,
    primary_u: th.u,
    primary_v: th.v,
  };
}

export function solveDynamicRoute(routesPack, wtm2Pack, opt) {
  const t0 = performance.now();
  const level = wtm2Pack.meta.id;
  const team = opt.team === 2 ? 2 : 1;
  const profileId = routesPack.header.physics.profiles[opt.profile] ? opt.profile : 'f15ex_120c';
  const prof = routesPack.header.physics.profiles[profileId];
  const isSarh = Boolean(prof.missile?.semi_active);
  const threatGrid = routesPack.header.physics.threat_grid;
  const mapDem = routesPack.maps[level];
  if (!mapDem) throw Error('缺少地形物理核: ' + level);

  const terrain = makeTerrainSampler(mapDem);
  const w = extractDynamicWeights(wtm2Pack, { ...opt, team });
  const { g, bounds, layout, active: act, baseline: base } = w;
  const [x0, z0, x1, z1] = bounds;
  const slots = g * g;
  const { sx, sz, ex, ez, ux, uz, span } = spawnAxis(layout, bounds, team);
  const lx = -uz, lz = ux;
  const latScale = Math.min(span * 0.62, (x1 - x0) * 0.36, 32000);
  const progSchedule = buildProgSchedule(span, prof, isSarh);
  const nT = TIME_STAGES.length, nL = LATERAL_LANES.length, nA = ALT_BANDS.length;

  // Resolve spawn-canonical Ace corridor (mission-exact if >=3 matches, else level-pooled)
  let aceRaw = null;
  const lvAce = routesPack.header.aces?.by_level?.[level];
  if (lvAce) {
    const mSide = lvAce.missions?.[layout.mission || '']?.sides?.[String(team)];
    aceRaw = (mSide && mSide.matches >= 3) ? mSide : (lvAce.sides?.[String(team)] || null);
  }
  const aceSide = projectAceCorridor(aceRaw, sx, sz, ux, uz, lx, lz, span, bounds);

  const clustersByT = Array.from({ length: nT }, (_, ti) =>
    extractClusters(act.enPos, act.enHigh, act.enLaunch, g, ti, bounds, ex, ez));

  let enPosMax = 1, enLaunchMax = 1, ownDeathMax = 1;
  for (let i = 0; i < act.enPos.length; i++) {
    if (act.enPos[i] > enPosMax) enPosMax = act.enPos[i];
    if (act.enLaunch[i] > enLaunchMax) enLaunchMax = act.enLaunch[i];
    if (act.ownDeath[i] > ownDeathMax) ownDeathMax = act.ownDeath[i];
  }

  const invX = 1 / (x1 - x0), invZ = 1 / (z1 - z0);
  const sample2d = (arr, off, wx, wz) => {
    const ri = clip(Math.floor(((z1 - wz) * invZ) * g), 0, g - 1);
    const ci = clip(Math.floor(((wx - x0) * invX) * g), 0, g - 1);
    return arr[off + ri * g + ci];
  };

  // Ideal flank offset from aircraft physical envelope
  const hiEnvRef = prof.off_vs_high[Math.min(3, prof.off_vs_high.length - 1)];
  const idealLat = isSarh ? 0.29
    : hiEnvRef.r_max >= 85000 ? 0.26
    : (prof.missile?.tvc_agility || 1) >= 1.25 ? 0.11
    : prof.radar_gimbal_deg >= 78 ? 0.22
    : 0.17;

  const totalStates = nT * nL * nA;
  const S = (ti, li, ai) => (ti * nL + li) * nA + ai;
  const nx = new Float64Array(totalStates), nz = new Float64Array(totalStates), nh = new Float64Array(totalStates);
  const dp = new Float64Array(totalStates).fill(-1e12);
  const parL = new Int16Array(totalStates).fill(-1), parA = new Int16Array(totalStates).fill(-1);
  const stMach = new Float64Array(totalStates).fill(0.72);
  const stSurv = new Float64Array(totalStates).fill(1.0);
  const stKr = new Float64Array(totalStates), stWr = new Float64Array(totalStates);

  for (let ti = 0; ti < nT; ti++) {
    const pr = progSchedule[ti];
    for (let li = 0; li < nL; li++) {
      const lat = LATERAL_LANES[li];
      const wx = clip(sx + ux * span * pr + lx * latScale * lat, x0 + 3000, x1 - 3000);
      const wz = clip(sz + uz * span * pr + lz * latScale * lat, z0 + 3000, z1 - 3000);
      const peakG = terrain.elev(wx, wz, true);
      for (let ai = 0; ai < nA; ai++) {
        const targetH = ai === 4 ? Math.min(prof.opt_cruise_alt_m + 650, 9800)
          : ai === 3 ? Math.min(prof.opt_cruise_alt_m - 400, 8200) : ALT_BANDS[ai];
        const id = S(ti, li, ai);
        nx[id] = wx; nz[id] = wz; nh[id] = Math.max(peakG + MIN_SAFE_AGL, targetH);
      }
    }
  }

  const midL = Math.floor(nL / 2);
  const g0 = terrain.elev(sx, sz, true);
  const initA = g0 < 1400 ? 0 : 1;
  const i0 = S(0, midL, initA);
  dp[i0] = 0; stMach[i0] = 0.72; nx[i0] = sx; nz[i0] = sz; nh[i0] = Math.max(g0 + 600, 900);

  const maxHorizMachCap = Math.min(1.48, prof.mach_alt_max * 0.90);
  const targetCruiseMach = Math.min(prof.mach_alt_max * 0.72, prof.opt_climb_mach + 0.16);

  for (let ti = 1; ti < nT; ti++) {
    const dt = TIME_STAGES[ti] - TIME_STAGES[ti - 1];
    const tSec = TIME_STAGES[ti];
    const thList = clustersByT[ti];
    const prim = thList[0];
    const secs = thList.slice(1);
    const ac = aceSide?.corridor?.[ti];
    const hasAce = Boolean(ac && ac.n >= 6 && ac.u != null && ac.v != null && ac.alt_p50 != null);
    const slOff = ti * slots;
    const nomMach = ti <= 1 ? 1.05 : Math.min(1.36, prof.opt_climb_mach + 0.12);

    for (let li = 0; li < nL; li++) {
      const latAbs = Math.abs(LATERAL_LANES[li]);
      const flankEng = 1 - 0.70 * Math.max(0, (latAbs - 0.30) / 0.14);
      const flankSw = 1 + 0.22 * Math.exp(-0.5 * Math.pow((latAbs - idealLat) / 0.085, 2));

      for (let ai = 0; ai < nA; ai++) {
        const id = S(ti, li, ai);
        const wx = nx[id], wz = nz[id], wh = nh[id];
        const gPeak = terrain.elev(wx, wz, true);
        const roughM = terrain.rough(wx, wz);
        const dEn = sample2d(act.enPos, slOff, wx, wz) / enPosMax;
        const lEn = sample2d(act.enLaunch, slOff, wx, wz) / enLaunchMax;
        const kDeath = sample2d(act.ownDeath, slOff, wx, wz) / ownDeathMax;
        const wDiff = sample2d(act.winDelta, 0, wx, wz);

        // Authentic 3D DEM LOS occlusion inside DP
        let losBlocked = false, nearRidgePk = terrain.water;
        if (tSec >= 60 && ai >= 1 && (terrain.hi - terrain.water) >= 950 && wh <= terrain.hi + 1200) {
          const rc = terrain.raycastBlocked(prim.x, prim.alt, prim.z, wx, wh, wz, 14, 20);
          losBlocked = rc.blocked; nearRidgePk = rc.maxRidge;
        }

        // Coupled multi-shooter MCM + aircraft prebaked offensive envelope
        const mcmFast = evalMcmFast(wx, wz, wh, nomMach, prof, isSarh, threatGrid, prim, secs, gPeak, roughM, losBlocked, nearRidgePk, ai === 0);
        const ownEnv = interpOffEnv(prof, wh, prim.alt);
        const ps5gVal = interpPs(prof, 'ps_5g', wh, 1.15);

        const rEn = mcmFast.r1;
        const earlyOptR = clip(ownEnv.r_max * 0.44, 15000, isSarh ? 30000 : 42000);
        const lateOptR = clip(ownEnv.r_nez * 0.85 + ownEnv.r_mar * 0.25, 11000, 26000);
        const optR = tSec <= 150 ? earlyOptR : lateOptR;
        const rangeSigma = isSarh ? 9500 : clip(ownEnv.r_max * 0.20, 8500, 15500);
        const rngFit = Math.exp(-0.5 * Math.pow((rEn - optR) / rangeSigma, 2));

        let inWezMass = 0;
        for (const cl of thList) {
          const rc = Math.max(2500, Math.hypot(cl.x - wx, cl.z - wz));
          inWezMass += cl.weight * Math.exp(-0.5 * Math.pow((rc - optR) / (rangeSigma * 1.15), 2));
        }
        const tgtAv = 0.22 + 0.48 * clip(inWezMass, 0, 1) + 0.30 * clip(dEn * 1.15 + lEn * 0.65, 0, 1);

        const reachRatio = clip((ownEnv.r_max - mcmFast.r_mar) / 38000, 0.15, 1.55);
        const holdAdv = clip(ownEnv.hold_force_s / 18, 0.15, 1.25);
        const agilityAdv = clip(ps5gVal / 95, -0.35, 0.55) * (tSec >= 180 ? 0.35 : 0.12);

        let rMinTh = rEn;
        for (const st of secs) {
          const rsC = Math.max(2500, Math.hypot(st.x - wx, st.z - wz));
          if (rsC < rMinTh) rMinTh = rsC;
        }
        let nodePk = 0.006;
        if (tSec >= 60 && (rMinTh < 56000 || mcmFast.cross_load > 0.05)) {
          const thInt = clip((56000 - rMinTh) / 36000, 0.12, 1) *
            (0.45 + 0.55 * clip(dEn * 1.8 + lEn * 1.6 + mcmFast.cross_load * 0.65, 0.15, 1));
          nodePk = (1 - mcmFast.best_surv) * (0.14 + 0.26 * thInt) + 0.06 * kDeath + 0.045 * lEn;
          if (ai === 0) nodePk += 0.065 * clip((roughM - 4) / 40, 0, 1.2);
        }

        let aceBonus = 0;
        if (hasAce) {
          const un = (wx - x0) * invX, vn = (z1 - wz) * invZ;
          aceBonus = 0.55 * Math.exp(-Math.hypot(un - ac.u, vn - ac.v) * 5) + 0.45 * Math.exp(-Math.abs(wh - ac.alt_p50) / 4000 * 1.5);
        }

        const aEnd = isaAtmo(wh).a;
        let bestVal = -1e12, bpl = -1, bpa = -1, bm = 0.95, bs = 0.85, bkr = 0, bwr = 0;
        const plLo = Math.max(0, li - 2), plHi = Math.min(nL - 1, li + 2);
        for (let pl = plLo; pl <= plHi; pl++) {
          for (let pa = 0; pa < nA; pa++) {
            const pid = S(ti - 1, pl, pa);
            if (dp[pid] < -1e9) continue;
            const px = nx[pid], pz = nz[pid], ph = nh[pid], pm = stMach[pid];
            const [hReach, mReach] = climbStep(prof, ph, pm, dt, wh, targetCruiseMach, pl === li ? 1.2 : 2.2);
            if (wh > hReach + 1050 && ai > pa) continue;

            // Strict 3D physical speed bound at EVERY ti >= 1 (zero supersonic teleports!)
            const dxS = wx - px, dzS = wz - pz, dhS = wh - ph;
            const horizD = Math.hypot(dxS, dzS);
            const seg3d = Math.hypot(horizD, dhS);
            const aStart = isaAtmo(ph).a;
            const aAvg = 0.5 * (aStart + aEnd);
            const vAvg = 0.5 * (pm * aStart + mReach * aEnd);
            if (seg3d > Math.max(240, vAvg) * dt * 1.03 || horizD > maxHorizMachCap * aAvg * dt) continue;

            // Strict continuous segment DEM clearance (zero mountain tunneling!)
            if (!terrain.segmentClearanceOk(px, pz, ph, wx, wz, wh, MIN_SAFE_AGL, 12)) continue;

            const machPkMult = 1 - 0.14 * clip((mReach - 1.0) / 0.40, -0.4, 1.0);
            const stepSurv = clip(1 - nodePk * machPkMult, 0.42, 0.996);
            const cumSurv = stSurv[pid] * stepSurv;

            const offMult = ai === 0
              ? 0.42 * reachRatio
              : (0.58 + 0.44 * reachRatio + 0.18 * holdAdv + 0.16 * Math.max(0, mReach - 0.95) + agilityAdv);
            let stepKr = 0, stepWr = 0;
            if (tSec >= 60) {
              const earlyW = tSec <= 150 ? 1.55 : 0.70;
              stepKr = 0.42 * offMult * rngFit * flankEng * flankSw * tgtAv;
              stepWr = 0.024 * earlyW * offMult * rngFit * flankEng * tgtAv + 0.28 * wDiff;
            }

            const dlAbs = Math.abs(li - pl);
            const smoothPen = 0.55 * dlAbs + 0.08 * dlAbs * dlAbs + 0.45 * Math.abs(ai - pa);
            let survBar = 88 * Math.log(Math.max(0.15, stepSurv));
            if (cumSurv < 0.70) survBar -= 24 * (0.70 - cumSurv);
            const cand = dp[pid] + survBar + 17 * stepKr + 120 * stepWr + 2.8 * (mReach - 0.90) + aceBonus - smoothPen;
            if (cand > bestVal + 1e-9) {
              bestVal = cand; bpl = pl; bpa = pa; bm = mReach; bs = cumSurv;
              bkr = stKr[pid] + stepKr; bwr = stWr[pid] + stepWr;
            }
          }
        }
        dp[id] = bestVal; parL[id] = bpl; parA[id] = bpa;
        stMach[id] = bm; stSurv[id] = bs; stKr[id] = bkr; stWr[id] = bwr;
      }
    }
  }

  let bestEnd = [midL, 3], bestScore = -1e12;
  for (let li = 0; li < nL; li++) {
    for (let ai = 0; ai < nA; ai++) {
      const id = S(nT - 1, li, ai);
      if (dp[id] < -1e9) continue;
      const sf = stSurv[id], krf = Math.max(0.25, stKr[id]), wrf = clip(0.50 + stWr[id], 0.42, 0.95);
      const kdrf = krf / Math.max(0.05, 1 - sf);
      let u = dp[id] + 18 * (0.40 * Math.log(krf) + 0.35 * Math.log(wrf) + 0.25 * Math.log(Math.max(0.5, kdrf)));
      if (sf < 0.72) u -= 40 * (0.72 - sf);
      if (u > bestScore + 1e-9) { bestScore = u; bestEnd = [li, ai]; }
    }
  }

  const path = new Array(nT);
  let [cl, ca] = bestEnd;
  for (let ti = nT - 1; ti >= 0; ti--) {
    path[ti] = [cl, ca];
    if (ti > 0) { const id = S(ti, cl, ca); cl = parL[id]; ca = parA[id]; }
  }

  const waypoints = path.map(([li, ai], ti) => {
    const id = S(ti, li, ai);
    const wx = nx[id], wz = nz[id], wh = nh[id];
    const gPeak = terrain.elev(wx, wz, true), gMean = terrain.elev(wx, wz, false), rM = terrain.rough(wx, wz);
    const [nl, na] = ti < nT - 1 ? path[ti + 1] : path[ti];
    const nid = S(Math.min(nT - 1, ti + 1), nl, na);
    const hdg = ti < nT - 1 ? bearingDeg(wx, wz, nx[nid], nz[nid]) : bearingDeg(wx, wz, ex, ez);
    const tSec = TIME_STAGES[ti];
    const phase = tSec < 60 ? 'climb' : tSec < 95 ? 'shot_hold' : tSec < 155 ? 'mcm_evade' : tSec < 210 ? 'recommit' : 'harvest';
    return {
      t: tSec, x: Math.round(wx), z: Math.round(wz),
      u: +((wx - x0) * invX).toFixed(4), v: +((z1 - wz) * invZ).toFixed(4),
      alt_m: Math.round(wh), terrain_m: Math.round(gMean), terrain_peak_m: Math.round(gPeak),
      agl_m: Math.round(wh - gPeak), mach: +stMach[id].toFixed(2), heading_deg: roundDeg(hdg),
      phase, cum_surv: +stSurv[id].toFixed(4), rough_m: Math.round(rM),
    };
  });

  // Dense 0..540s (every 10s) profile with smooth segment-tangent heading
  const profile = [];
  for (let t = 0; t <= 540; t += 10) {
    profile.push(interpTrajectoryAt(waypoints, terrain, clustersByT, bounds, t));
  }

  // 4 Crisp Tactical Milestones anchored strictly on the interpolated trajectory at exact timestamps!
  const t2 = Math.round(act.wave1Eta);
  const t1 = Math.max(30, Math.min(60, t2 - 26));
  const t3 = Math.max(t2 + 45, 150);
  const t4 = Math.max(t3 + 75, 240);
  const mDefs = [
    [1, t1, '①', '高空蓄能与首轮压制开火', 'shot_hold', true],
    [2, t2, '②', '第一波敌方压制弹来袭 & 规避起点', 'mcm_evade', false],
    [3, t3, '③', '规避脱锁完成 & 回身反打 Recommit', 'recommit', true],
    [4, t4, '④', '转入中残局高 KR 连续收割', 'harvest', true],
  ];
  const milestones = mDefs.map(([id, tMs, badge, title, phase, hasMsl]) => {
    const pt = interpTrajectoryAt(waypoints, terrain, clustersByT, bounds, tMs);
    const thTi = Math.min(nT - 1, pt.seg + (tMs >= waypoints[Math.min(nT - 1, pt.seg + 1)].t - 10 ? 1 : 0));
    const ths = clustersByT[thTi];
    const ridgeInfo = terrain.findRidgeMask(pt.x, pt.z, pt.alt_m, pt.mach, ths[0].x, ths[0].z, ths[0].alt);
    const mcm = evalMcmSubgame(pt.x, pt.z, pt.alt_m, pt.mach, pt.heading_deg, prof, threatGrid, ths[0], ths.slice(1), pt.terrain_peak_m, pt.rough_m, ridgeInfo, hasMsl);
    return {
      id, badge, title, phase, t: tMs, wp_index: thTi,
      u: pt.u, v: pt.v, x: pt.x, z: pt.z, alt_m: pt.alt_m, mach: pt.mach, mcm,
    };
  });

  // Real simulated < 60 m deck-hugging benchmark rollout on THIS exact map's DEM & live WTM2!
  let mpCumSurv = 1.0, mpCumKr = 0.0, mpCumWr = 0.0;
  for (let ti = 2; ti < nT; ti++) {
    const tSec = TIME_STAGES[ti];
    const slOff = ti * slots;
    const lowId = S(ti, path[ti][0], 0);
    const wxL = nx[lowId], wzL = nz[lowId];
    const roughL = terrain.rough(wxL, wzL);
    const dEnL = sample2d(act.enPos, slOff, wxL, wzL) / enPosMax;
    const lEnL = sample2d(act.enLaunch, slOff, wxL, wzL) / enLaunchMax;
    const kDeathL = sample2d(act.ownDeath, slOff, wxL, wzL) / ownDeathMax;
    const wDiffL = sample2d(act.winDelta, 0, wxL, wzL);
    const thL = clustersByT[ti], primL = thL[0];
    const rL = Math.max(2500, Math.hypot(primL.x - wxL, primL.z - wzL));
    let crossL = 0;
    for (let j = 1; j < thL.length; j++) {
      crossL += thL[j].weight * clip((52000 - Math.hypot(thL[j].x - wxL, thL[j].z - wzL)) / 32000, 0, 1);
    }
    const mpEv = evalMultipath(42, Math.max(primL.alt, 5500), rL, roughL, 12, clip(0.28 + 0.55 * dEnL + 0.35 * crossL, 0.2, 1));
    const thIntL = clip((56000 - rL) / 36000, 0.12, 1) * (0.45 + 0.55 * clip(dEnL * 1.6 + lEnL * 1.5 + crossL, 0.15, 1));
    const pkL = (1 - mpEv.pSurv) * (0.14 + 0.26 * thIntL) + 0.06 * kDeathL + 0.045 * lEnL + 0.065 * clip((roughL - 4) / 40, 0, 1.2);
    mpCumSurv *= clip(1 - pkL, 0.42, 0.985);

    const ownEnvL = interpOffEnv(prof, 450, primL.alt);
    const rngFitL = Math.exp(-0.5 * Math.pow((rL - 17000) / 11000, 2));
    const earlyWL = tSec <= 150 ? 1.40 : 0.70;
    const reachL = clip(ownEnvL.r_max / 48000, 0.20, 0.85) * mpEv.upwardMult;
    mpCumKr += 0.36 * reachL * rngFitL * (0.35 + 0.65 * clip(dEnL * 1.2 + 0.35, 0, 1));
    mpCumWr += 0.014 * earlyWL * reachL * rngFitL + 0.12 * wDiffL;
  }

  const endId = S(nT - 1, bestEnd[0], bestEnd[1]);
  const sRaw = stSurv[endId], krRaw = stKr[endId], wrRaw = 0.50 + stWr[endId];
  const predSurv = +calSurv(sRaw).toFixed(4);
  const predKr = +calKr(krRaw).toFixed(2);
  const predWr = +calWr(wrRaw).toFixed(4);
  const predKdr = +(predKr / Math.max(0.08, 1 - predSurv)).toFixed(2);

  const mpSurv = +calSurv(mpCumSurv).toFixed(4);
  const mpKr = +calKr(mpCumKr).toFixed(2);
  const mpWr = +calWr(0.46 + mpCumWr).toFixed(4);
  const mpKdr = +(mpKr / Math.max(0.08, 1 - mpSurv)).toFixed(2);

  const dHiPp = +((act.highAltShare - base.highAltShare) * 100).toFixed(1);
  const etaNow = Math.round(act.wave1Eta), etaBase = Math.round(base.wave1Eta), dEta = etaNow - etaBase;
  const cruiseAlt = Math.max(...waypoints.slice(2, 6).map(p => p.alt_m));
  const avgLatDeg = Math.round(Math.abs(LATERAL_LANES[path[2][0]]) * 65);
  const driftBanner = `动态权重已随最新对局更新（当前窗口 ${act.matches.toLocaleString('en-US')} 场）：敌方高空 (>5km) 首波推进占比 ${Math.round(act.highAltShare * 100)}%（较基线 ${dHiPp >= 0 ? '+' : ''}${dHiPp} pp），第一波压制弹预计 T+${etaNow}s 来袭（${dEta === 0 ? '与基线持平' : (dEta < 0 ? '提前 ' + Math.abs(dEta) + 's' : '延后 ' + dEta + 's')}），最优路线已自适应设定巡航高度 ${cruiseAlt.toLocaleString('en-US')} m · 侧翼偏置 ±${avgLatDeg}° 并优选 ${milestones[1].mcm.best_label_zh}。`;

  const solveMs = +(performance.now() - t0).toFixed(2);
  return {
    level, team, profile_id: profileId, profile_label: prof.label,
    radar_name: prof.radar_name, radar_gimbal_deg: prof.radar_gimbal_deg,
    solve_ms: solveMs,
    metrics: {
      survival: predSurv, kr: predKr, wr: predWr, kdr: predKdr,
      multipath_bench: { survival: mpSurv, kr: mpKr, wr: mpWr, kdr: mpKdr },
    },
    drift: {
      matches: act.matches, baseline_matches: base.matches,
      high_alt_share: +act.highAltShare.toFixed(4), high_alt_delta_pp: dHiPp,
      wave1_eta_s: etaNow, wave1_eta_delta_s: dEta, cruise_alt_m: cruiseAlt,
      flank_deg: avgLatDeg, banner_zh: driftBanner,
    },
    waypoints,
    profile,
    milestones,
    clusters: clustersByT.map(list => list.map(c => ({ u: c.u, v: c.v, alt: Math.round(c.alt), w: +c.weight.toFixed(2) }))),
    ace_corridor: aceSide,
    ace_global: routesPack.header.aces?.by_ace || null,
    empirical_59k: routesPack.header.empirical_59k || null,
    wave_bands: {
      wave1: [Math.max(30, t1), Math.min(175, t2 + 24)],
      mcm: [Math.max(45, t2), Math.min(195, t3)],
      recommit: [Math.min(205, t3), Math.min(265, t4)],
      harvest: [Math.min(240, t4), 510],
    },
  };
}
