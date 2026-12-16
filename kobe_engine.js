'use strict';
/* Pure-browser & Node.js zero-backend Kobe & Nemesis Avoidance Engine (exact port of kobe_data.py + kobe_model.py). */
(function (rootFactory) {
  const api = rootFactory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof window !== 'undefined') window.KobeStaticAPI = api;
})(function () {
  const Z95 = 1.959963984540054;
  const MIN_RANK = 30;
  const TREES = ['unknown', 'usa', 'germany', 'ussr', 'britain', 'japan', 'china', 'italy', 'france', 'sweden', 'israel'];
  const ZONES = ['Asia/Shanghai', 'America/New_York', 'UTC'];
  const SIZES = {all:[1,2,3,4], max2:[1,2], max3:[1,2,3], '1':[1], '2':[2], '3':[3], '4':[4]};
  const MATES = {any:[0,1,2], full:[0], decoy:[1,2], one:[1]};
  const OBJECTIVES = new Set(['kobe', 'wild', 'physical', 'm0', 'comfy']);
  const SCOPES = ['enemy', 'friend', 'whole'];
  const FEATURES = [
    'kobe', 'wild', 'physical', 'feast', 'wild_feast', 'zero', 'wild_zero',
    'enemy', 'wild_mean', 'deep', 'minus1', 'friend', 'net',
    'm0', 'm1', 'm2', 'm3', 'avoid15', 'comfy'
  ];
  const TEMPLATES = [
    ['usa','ussr','italy'], ['germany','ussr','china'], ['usa','britain','sweden'], ['usa','ussr','sweden'],
    ['usa','germany','italy'], ['germany','ussr','britain','italy','sweden'], ['usa','britain','france'], ['usa','italy','sweden']
  ].map(list => new Set(list));

  function templates(nations) {
    const squad = new Set(nations);
    const out = [];
    for (let i = 0; i < TEMPLATES.length; i++) {
      const side = TEMPLATES[i];
      let sub = true, disj = true;
      for (const n of squad) {
        if (!side.has(n)) sub = false;
        if (side.has(n)) disj = false;
      }
      if (sub || disj) out.push(i + 1);
    }
    return out;
  }

  function hoursFor(timeArr, zone) {
    const out = new Int32Array(timeArr.length);
    if (zone === 'UTC') {
      for (let i = 0; i < timeArr.length; i++) out[i] = timeArr[i] % 24;
    } else if (zone === 'America/New_York') {
      for (let i = 0; i < timeArr.length; i++) {
        const t = timeArr[i];
        out[i] = (((t % 24) - 5 + Math.trunc(t / 24)) % 24 + 24) % 24;
      }
    } else {
      for (let i = 0; i < timeArr.length; i++) out[i] = (timeArr[i] + 8) % 24;
    }
    return out;
  }

  function wilsonBounds(rates, effective) {
    const sq = Z95 * Z95;
    const n = effective.length;
    const lower = new Float64Array(n);
    const upper = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const r = rates[i], eff = effective[i];
      const center = r * eff + sq / 2;
      const margin = Z95 * Math.sqrt(Math.max(0, r * (1 - r) * eff + sq / 4));
      const denom = eff + sq;
      lower[i] = Math.max(0, (center - margin) / denom);
      upper[i] = Math.min(1, (center + margin) / denom);
    }
    return [lower, upper];
  }

  function stability(halfHits, halfCount, baseline, sessions, effective, width) {
    if (sessions < 15 || effective < 12) return ['thin', '样本偏浅'];
    if (Math.min(halfCount[0], halfCount[1]) < 8) return ['risk', '半段样本不足'];
    const obs0 = halfHits[0] / halfCount[0], obs1 = halfHits[1] / halfCount[1];
    if (Math.abs(obs0 - obs1) > 0.20) return ['risk', '前后段波动 > 20 pp'];
    if ((obs0 - baseline[0]) * (obs1 - baseline[1]) < 0) return ['risk', '相对基线反向'];
    if (sessions < 30 || effective < 25) return ['risk', '有效样本偏浅'];
    if (width > 0.35) return ['risk', '置信区间较宽'];
    return ['stable', '跨时段稳定'];
  }

  function sort4Asc(a) {
    let t;
    if (a[0] > a[1]) { t = a[0]; a[0] = a[1]; a[1] = t; }
    if (a[2] > a[3]) { t = a[2]; a[2] = a[3]; a[3] = t; }
    if (a[0] > a[2]) { t = a[0]; a[0] = a[2]; a[2] = t; }
    if (a[1] > a[3]) { t = a[1]; a[1] = a[3]; a[3] = t; }
    if (a[1] > a[2]) { t = a[1]; a[1] = a[2]; a[2] = t; }
  }

  function parseBundle(arrayBuffer) {
    const view = new DataView(arrayBuffer);
    const magic = String.fromCharCode(view.getUint8(0), view.getUint8(1), view.getUint8(2), view.getUint8(3));
    if (magic !== 'WTPB') throw new Error('数据包格式无效');
    const ver = view.getUint32(4, true);
    if (ver !== 1) throw new Error('不支持的数据包版本: ' + ver);
    const M = view.getUint32(8, true);
    const S = view.getUint32(12, true);
    const J = view.getUint32(16, true);
    let pos = 20;
    const headerText = new TextDecoder('utf-8').decode(new Uint8Array(arrayBuffer, pos, J));
    const header = JSON.parse(headerText);
    pos += J;

    const pad4 = n => (n + 3) & ~3;
    const count = new Uint8Array(arrayBuffer, pos, M); pos += pad4(M);
    const ceiling = new Uint8Array(arrayBuffer, pos, M); pos += pad4(M);
    const time48 = new Uint8Array(arrayBuffer, pos, M); pos += pad4(M);
    const cid = new Uint16Array(arrayBuffer, pos, S); pos += pad4(S * 2);
    const rank = new Uint8Array(arrayBuffer, pos, S); pos += pad4(S);
    const flags = new Uint8Array(arrayBuffer, pos, S); pos += pad4(S);
    const group = new Uint8Array(arrayBuffer, pos, S);

    const trees = Int32Array.from(header.trees);
    const meta = header.config.meta;
    if (!M || pos + pad4(S) !== arrayBuffer.byteLength || M !== meta.clean || S !== meta.seats ||
        !header.config.vehicles.length) throw new Error('快照长度或目录不一致');
    let total = 0;
    for (let m = 0; m < M; m++) {
      if (count[m] < 6 || count[m] > 32 || count[m] % 2 || time48[m] > 47) throw new Error('无效对局');
      total += count[m];
    }
    if (total !== S) throw new Error('席位总数不一致');
    for (let i = 0; i < S; i++) {
      if (!trees[cid[i]] || trees[cid[i]] > 10 || rank[i] > 127) throw new Error('未知载具或权重');
    }
    const team = new Uint8Array(M);
    for (let m = 0; m < M; m++) team[m] = count[m] >> 1;

    // 1. Reconstruct exact Python parties(matches, seats) numbering:
    // grouped parties 0..G-1 (sorted by match*1024 + (flags&3)*256 + group), solos G..P-1
    const side = new Int32Array(S);
    const party = new Int32Array(S);
    let groupedSeats = 0;
    for (let i = 0; i < S; i++) if ((flags[i] & 4) !== 0) groupedSeats++;
    const soloSeats = S - groupedSeats;

    let nextGroupParty = 0;
    const localKeys = new Int32Array(32);
    const localPartyId = new Int32Array(32);
    let seatIdx = 0;
    for (let m = 0; m < M; m++) {
      const c = count[m];
      let kLen = 0;
      for (let j = 0; j < c; j++) {
        const s = seatIdx + j;
        const f = flags[s];
        side[s] = m * 2 + (f & 3) - 1;
        if ((f & 4) !== 0) {
          const key = (f & 3) * 256 + group[s];
          let found = false;
          for (let u = 0; u < kLen; u++) {
            if (localKeys[u] === key) { found = true; break; }
          }
          if (!found) localKeys[kLen++] = key;
        }
      }
      if (kLen > 1) {
        for (let a = 1; a < kLen; a++) {
          const kv = localKeys[a];
          let b = a - 1;
          while (b >= 0 && localKeys[b] > kv) { localKeys[b + 1] = localKeys[b]; b--; }
          localKeys[b + 1] = kv;
        }
      }
      for (let u = 0; u < kLen; u++) localPartyId[u] = nextGroupParty++;
      for (let j = 0; j < c; j++) {
        const s = seatIdx + j;
        const f = flags[s];
        if ((f & 4) !== 0) {
          const key = (f & 3) * 256 + group[s];
          for (let u = 0; u < kLen; u++) {
            if (localKeys[u] === key) { party[s] = localPartyId[u]; break; }
          }
        }
      }
      seatIdx += c;
    }

    const G = nextGroupParty;
    const P = G + soloSeats;
    let soloCursor = G;
    for (let i = 0; i < S; i++) {
      if ((flags[i] & 4) === 0) party[i] = soloCursor++;
    }

    const size = new Uint8Array(P);
    const high = new Uint8Array(P);
    const low = new Uint8Array(P);
    low.fill(255);
    const pside = new Int32Array(P);
    for (let i = 0; i < S; i++) {
      const p = party[i];
      const r = rank[i];
      size[p]++;
      pside[p] = side[i];
      if (r > high[p]) high[p] = r;
      if (r < low[p]) low[p] = r;
    }
    const mate = new Uint8Array(P);
    const pmatch = new Int32Array(P);
    const phalf = new Uint8Array(P);
    const midMatch = M >> 1;
    for (let p = 0; p < P; p++) {
      const d = high[p] - low[p];
      mate[p] = d > 2 ? 2 : d;
      const m = pside[p] >> 1;
      pmatch[p] = m;
      phalf[p] = m >= midMatch ? 1 : 0;
    }

    // 2. Lineups & recipes
    const pFill = new Uint8Array(P);
    const pMem = new Uint8Array(P * 4);
    const pRec = new Uint16Array(P * 4);
    for (let i = 0; i < S; i++) {
      const p = party[i];
      const slot = pFill[p]++;
      const nat = trees[cid[i]] || 0;
      pMem[p * 4 + slot] = nat;
      pRec[p * 4 + slot] = (nat << 7) + rank[i];
    }

    // Four 11-bit fields fit exactly in a Number, even without BigInt support.
    const recipe = new Float64Array(P);
    const rawLineCode = new Int32Array(P);
    const seenLine = new Int32Array(14641);
    seenLine.fill(-1);
    const tmp4 = [0, 0, 0, 0];
    for (let p = 0; p < P; p++) {
      const base = p * 4;
      tmp4[0] = pMem[base]; tmp4[1] = pMem[base + 1]; tmp4[2] = pMem[base + 2]; tmp4[3] = pMem[base + 3];
      sort4Asc(tmp4);
      const lc = tmp4[0] + tmp4[1] * 11 + tmp4[2] * 121 + tmp4[3] * 1331;
      rawLineCode[p] = lc;
      seenLine[lc] = 1;

      tmp4[0] = pRec[base]; tmp4[1] = pRec[base + 1]; tmp4[2] = pRec[base + 2]; tmp4[3] = pRec[base + 3];
      sort4Asc(tmp4);
      recipe[p] = tmp4[0] + 2048 * (tmp4[1] + 2048 * (tmp4[2] + 2048 * tmp4[3]));
    }

    const uniqueLineCodes = [];
    for (let c = 0; c < 14641; c++) {
      if (seenLine[c] === 1) {
        seenLine[c] = uniqueLineCodes.length;
        uniqueLineCodes.push(c);
      }
    }
    const L = uniqueLineCodes.length;
    const line = new Int32Array(P);
    for (let p = 0; p < P; p++) line[p] = seenLine[rawLineCode[p]];

    const members = new Uint8Array(L * 4);
    const counts = new Uint8Array(L * 11);
    const k = new Uint8Array(L);
    const maskKArr = new Int32Array(L);
    const seenPool = new Int32Array(10245);
    seenPool.fill(-1);
    for (let l = 0; l < L; l++) {
      const code = uniqueLineCodes[l];
      const m0 = Math.trunc(code / 1331) % 11;
      const m1 = Math.trunc(code / 121) % 11;
      const m2 = Math.trunc(code / 11) % 11;
      const m3 = code % 11;
      members[l * 4] = m0; members[l * 4 + 1] = m1; members[l * 4 + 2] = m2; members[l * 4 + 3] = m3;
      if (m0) counts[l * 11 + m0]++;
      if (m1) counts[l * 11 + m1]++;
      if (m2) counts[l * 11 + m2]++;
      if (m3) counts[l * 11 + m3]++;
      let sumK = 0, mask = 0;
      for (let t = 1; t < 11; t++) {
        const ct = counts[l * 11 + t];
        if (ct > 0) { sumK += ct; mask |= (1 << t); }
      }
      k[l] = sumK;
      const mk = mask * 5 + sumK;
      maskKArr[l] = mk;
      seenPool[mk] = 1;
    }
    let poolCount = 0;
    for (let mk = 0; mk < seenPool.length; mk++) {
      if (seenPool[mk] === 1) seenPool[mk] = poolCount++;
    }
    const pool = new Int32Array(L);
    const exact = new Int32Array(L);
    for (let l = 0; l < L; l++) {
      pool[l] = seenPool[maskKArr[l]];
      exact[l] = l;
    }

    // 3. Outcomes (minus-2 & minus-3 BR Kobe rate; minus-1 NEVER counted as meat!)
    let maxRank = 42;
    for (let i = 0; i < S; i++) if (rank[i] > maxRank) maxRank = rank[i];
    const W = maxRank + 1;
    const nside = M * 2;
    const rawActual = new Int16Array(nside * W);
    const rawEffective = new Int16Array(nside * W);
    const pulled = new Int16Array(P);
    for (let i = 0; i < S; i++) {
      const sd = side[i], r = rank[i], p = party[i], hp = high[p];
      rawActual[sd * W + r]++;
      rawEffective[sd * W + hp]++;
      const gap = hp - r;
      if (gap === 2 || gap === 3) pulled[p]++;
    }
    const cumActual = new Int16Array(nside * W);
    for (let sd = 0; sd < nside; sd++) {
      const base = sd * W;
      let acc = 0;
      for (let r = 0; r < W; r++) {
        acc += rawActual[base + r];
        cumActual[base + r] = acc;
      }
    }

    const valCols = FEATURES.map(key => key === 'net' ? new Float32Array(P) : new Uint8Array(P));
    let maxCeiling = 42;
    for (let m = 0; m < M; m++) if (ceiling[m] > maxCeiling) maxCeiling = ceiling[m];

    for (let p = 0; p < P; p++) {
      const own = pside[p], en = own ^ 1, h = high[p];
      const m = pmatch[p], ceil = ceiling[m];
      const m1 = h >= 1 ? h - 1 : 0;
      const m2 = h >= 2 ? h - 2 : 0;
      const m3 = h >= 3 ? h - 3 : 0;
      const enBase = en * W, ownBase = own * W;
      const kobeEn = (h >= 2 ? rawActual[enBase + m2] : 0) + (h >= 3 ? rawActual[enBase + m3] : 0);
      const wildEn = (h >= 2 ? rawEffective[enBase + m2] : 0) + (h >= 3 ? rawEffective[enBase + m3] : 0);
      const physEn = h >= 2 ? cumActual[enBase + m2] : 0;
      const min1En = h >= 1 ? rawActual[enBase + m1] : 0;
      const frKobe = (h >= 2 ? rawActual[ownBase + m2] : 0) + (h >= 3 ? rawActual[ownBase + m3] : 0) - pulled[p];
      const delta = ceil - h;
      const tm = team[m];
      const rem = tm - size[p];
      const net = kobeEn / tm - frKobe / (rem > 1 ? rem : 1);

      valCols[0][p] = kobeEn >= 4 ? 1 : 0;
      valCols[1][p] = wildEn >= 4 ? 1 : 0;
      valCols[2][p] = physEn >= 4 ? 1 : 0;
      valCols[3][p] = kobeEn >= 7 ? 1 : 0;
      valCols[4][p] = wildEn >= 7 ? 1 : 0;
      valCols[5][p] = kobeEn === 0 ? 1 : 0;
      valCols[6][p] = wildEn === 0 ? 1 : 0;
      valCols[7][p] = kobeEn;
      valCols[8][p] = wildEn;
      valCols[9][p] = physEn;
      valCols[10][p] = min1En;
      valCols[11][p] = frKobe;
      valCols[12][p] = net;
      valCols[13][p] = delta === 0 ? 1 : 0;
      valCols[14][p] = delta === 1 ? 1 : 0;
      valCols[15][p] = delta === 2 ? 1 : 0;
      valCols[16][p] = delta === 3 ? 1 : 0;
      valCols[17][p] = ceil < 42 ? 1 : 0;
      valCols[18][p] = delta === 0 || (delta === 1 && ceil < maxCeiling) ? 1 : 0;
    }

    // 4. Vehicle & high-rank indexes (preserving exact stable seat/party order)
    const highBuckets = new Map();
    for (let p = 0; p < P; p++) {
      const h = high[p];
      if (h >= MIN_RANK) {
        let arr = highBuckets.get(h);
        if (!arr) { arr = []; highBuckets.set(h, arr); }
        arr.push(p);
      }
    }
    const byHigh = new Map();
    for (const [h, arr] of highBuckets) byHigh.set(h, Int32Array.from(arr));

    const vehBuckets = new Map();
    const cidBuckets = new Map();
    const rank42Seats = [];
    const population = new Int32Array(W);
    const ranksByCid = new Map();
    for (let i = 0; i < S; i++) {
      const c = cid[i], r = rank[i];
      population[r]++;
      if (r === 42) rank42Seats.push(i);
      let cArr = cidBuckets.get(c);
      if (!cArr) { cArr = []; cidBuckets.set(c, cArr); }
      cArr.push(i);

      const code = c * 128 + r;
      let vArr = vehBuckets.get(code);
      if (!vArr) { vArr = []; vehBuckets.set(code, vArr); }
      vArr.push(i);
    }
    const byVehicle = new Map();
    for (const [code, arr] of vehBuckets) {
      byVehicle.set(code, Int32Array.from(arr));
      const c = Math.trunc(code / 128), r = code % 128;
      let rm = ranksByCid.get(c);
      if (!rm) { rm = {}; ranksByCid.set(c, rm); }
      rm[r] = arr.length;
    }
    const byCid = new Map();
    for (const [c, arr] of cidBuckets) byCid.set(c, Int32Array.from(arr));

    const vehiclesMap = Object.create(null);
    for (const v of header.config.vehicles) vehiclesMap[v.id] = v;

    return {
      M, P, S, L, poolCount, maxCeiling,
      config: header.config,
      vehicles: vehiclesMap,
      names: header.names,
      trees, time48, side, party, size, high, mate, pside, pmatch, phalf,
      line, members, counts, k, pool, exact, recipe,
      valCols, byHigh, byVehicle, byCid, rank42Seats: Int32Array.from(rank42Seats),
      population, ranksByCid
    };
  }

  function buildProfile(data, ids) {
    const N = ids.length;
    const maxKey = data.L * 288;
    const keyMap = new Int32Array(maxKey);
    keyMap.fill(-1);
    const rawKeys = new Int32Array(N);
    const matchArr = new Int32Array(N);
    let pmCount = 0;
    for (let i = 0; i < N; i++) {
      const p = ids[i];
      const m = data.pmatch[p];
      matchArr[i] = m;
      const key = (data.line[p] * 3 + data.mate[p]) * 96 + data.time48[m] * 2 + data.phalf[p];
      rawKeys[i] = key;
      keyMap[key] = 1;
      if (data.size[p] > 1) pmCount++;
    }
    const values = [];
    for (let k = 0; k < maxKey; k++) {
      if (keyMap[k] === 1) {
        keyMap[k] = values.length;
        values.push(k);
      }
    }
    const C = values.length;
    const inverse = new Int32Array(N);
    const n = new Float64Array(C);
    const pm = new Int32Array(pmCount);
    const soloCount = N - pmCount;
    const soloIdx = new Int32Array(soloCount);
    let pmPos = 0, soloPos = 0;
    for (let i = 0; i < N; i++) {
      const cell = keyMap[rawKeys[i]];
      inverse[i] = cell;
      n[cell] += 1;
      if (data.size[ids[i]] > 1) pm[pmPos++] = i;
      else soloIdx[soloPos++] = i;
    }

    const pLine = new Int32Array(C);
    const kind = new Uint8Array(C);
    const half = new Uint8Array(C);
    const times = new Uint8Array(C);
    const pk = new Uint8Array(C);
    for (let c = 0; c < C; c++) {
      const v = values[c];
      const ln = Math.trunc(v / 288);
      pLine[c] = ln;
      kind[c] = Math.trunc(v / 96) % 3;
      half[c] = v % 2;
      times[c] = Math.trunc(v / 2) % 48;
      pk[c] = data.k[ln];
    }

    // Aggregate default outcome features: shape [numFeat][C]
    const metrics = data.valCols.map(col => {
      const out = new Float64Array(C);
      for (let i = 0; i < N; i++) out[inverse[i]] += col[ids[i]];
      return out;
    });

    // Solo cluster sessions & squares (matchArr[soloIdx] is monotonically non-decreasing!)
    const sessions = new Float64Array(C);
    const squares = new Float64Array(C);
    let idx = 0;
    const seenLines = new Int32Array(32);
    const seenCells = new Int32Array(32);
    const seenFreqs = new Int32Array(32);
    while (idx < soloCount) {
      const s0 = soloIdx[idx];
      const curMatch = matchArr[s0];
      let dLen = 0;
      while (idx < soloCount && matchArr[soloIdx[idx]] === curMatch) {
        const si = soloIdx[idx];
        const ln = data.line[ids[si]];
        let pos = -1;
        for (let u = 0; u < dLen; u++) if (seenLines[u] === ln) { pos = u; break; }
        if (pos === -1) {
          seenLines[dLen] = ln;
          seenCells[dLen] = inverse[si];
          seenFreqs[dLen] = 1;
          dLen++;
        } else {
          seenFreqs[pos]++;
        }
        idx++;
      }
      for (let u = 0; u < dLen; u++) {
        const cell = seenCells[u], f = seenFreqs[u];
        sessions[cell] += 1;
        squares[cell] += f * f;
      }
    }

    return {
      ids, match: matchArr, inverse, line: pLine, kind, half, times, k: pk,
      n, metrics, pm, sessions, squares, C,
      aggregate(outcomesCols) {
        return outcomesCols.map(col => {
          const out = new Float64Array(C);
          for (let i = 0; i < N; i++) out[inverse[i]] += col[ids[i]];
          return out;
        });
      },
      clusters(keys, selected, length) {
        const sess = new Float64Array(length);
        const sq = new Float64Array(length);
        for (let c = 0; c < C; c++) {
          if (selected[c]) {
            const lb = keys[c];
            sess[lb] += sessions[c];
            sq[lb] += squares[c];
          }
        }
        const pmLen = pm.length;
        let pIdx = 0;
        const mLabels = new Int32Array(32);
        const mFreqs = new Int32Array(32);
        while (pIdx < pmLen) {
          const i0 = pm[pIdx];
          const curMatch = matchArr[i0];
          let dLen = 0;
          while (pIdx < pmLen && matchArr[pm[pIdx]] === curMatch) {
            const ii = pm[pIdx++];
            const cell = inverse[ii];
            if (!selected[cell]) continue;
            const lb = keys[cell];
            let pos = -1;
            for (let u = 0; u < dLen; u++) if (mLabels[u] === lb) { pos = u; break; }
            if (pos === -1) { mLabels[dLen] = lb; mFreqs[dLen] = 1; dLen++; }
            else mFreqs[pos]++;
          }
          for (let u = 0; u < dLen; u++) {
            const lb = mLabels[u], f = mFreqs[u];
            sess[lb] += 1;
            sq[lb] += f * f;
          }
        }
        return [sess, sq];
      }
    };
  }

  function buildTable(profile, metricsCols, keys, take, length, eventCol) {
    const numCols = metricsCols.length;
    const n = new Float64Array(length);
    const colSums = Array.from({length: numCols}, () => new Float64Array(length));
    const half = new Float64Array(length * 2);
    const hits = new Float64Array(length * 2);
    const evVec = metricsCols[eventCol];

    for (let c = 0; c < profile.C; c++) {
      if (!take[c]) continue;
      const code = keys[c];
      const cnt = profile.n[c];
      n[code] += cnt;
      for (let m = 0; m < numCols; m++) colSums[m][code] += metricsCols[m][c];
      const sp = code * 2 + profile.half[c];
      half[sp] += cnt;
      hits[sp] += evVec[c];
    }
    const usedList = [];
    for (let i = 0; i < length; i++) if (n[i] > 0) usedList.push(i);
    const used = Int32Array.from(usedList);
    const mean = colSums.map(sums => {
      const mArr = new Float64Array(length);
      for (let i = 0; i < length; i++) mArr[i] = sums[i] / (n[i] > 0 ? n[i] : 1);
      return mArr;
    });
    return {n, used, mean, half, hits};
  }

  function calibration(profile, metricsCols, pooled, poolCount) {
    const count = poolCount;
    const sample = new Float64Array(count * 2);
    const priorN = new Float64Array(5);
    const sizes = new Int32Array(count);
    for (let c = 0; c < profile.C; c++) {
      const pl = pooled[profile.line[c]];
      sizes[pl] = profile.k[c];
      sample[pl * 2 + profile.half[c]] += profile.n[c];
      if (profile.half[c] === 0) priorN[profile.k[c]] += profile.n[c];
    }
    const validIdx = [];
    for (let pl = 0; pl < count; pl++) {
      if (sample[pl * 2] >= 5 && sample[pl * 2 + 1] >= 5 && sizes[pl] > 1) validIdx.push(pl);
    }
    const strengths = [12, 24, 48, 96, 192, 384];
    return metricsCols.map(vec => {
      if (validIdx.length < 4) return 96;
      const priorSum = new Float64Array(5);
      const hits = new Float64Array(count * 2);
      for (let c = 0; c < profile.C; c++) {
        const pl = pooled[profile.line[c]];
        hits[pl * 2 + profile.half[c]] += vec[c];
        if (profile.half[c] === 0) priorSum[profile.k[c]] += vec[c];
      }
      const prior = new Float64Array(5);
      for (let s = 0; s < 5; s++) prior[s] = (priorSum[s] + 0.5) / (priorN[s] + 1);
      let bestTau = strengths[0], bestErr = Infinity;
      for (const tau of strengths) {
        let err = 0;
        for (const pl of validIdx) {
          const s0 = sample[pl * 2], s1 = sample[pl * 2 + 1];
          const h0 = hits[pl * 2], h1 = hits[pl * 2 + 1];
          const pred = (h0 + prior[sizes[pl]] * tau) / (s0 + tau);
          err += s1 * pred * pred - 2 * h1 * pred;
        }
        if (err < bestErr) { bestErr = err; bestTau = tau; }
      }
      return bestTau;
    });
  }

  function buildRecipes(data, profile, codes, eligible, selectedLabels) {
    const wanted = new Set(selectedLabels);
    const freqMap = new Map();
    const pm = profile.pm;
    for (let i = 0; i < pm.length; i++) {
      const idx = pm[i];
      const cell = profile.inverse[idx];
      if (!eligible[cell]) continue;
      const label = codes[cell];
      if (!wanted.has(label)) continue;
      const rec = data.recipe[profile.ids[idx]];
      let sub = freqMap.get(label);
      if (!sub) { sub = new Map(); freqMap.set(label, sub); }
      sub.set(rec, (sub.get(rec) || 0) + 1);
    }
    const result = {};
    for (const [label, sub] of freqMap) {
      let bestCount = -1, bestRec = 0;
      for (const [rec, cnt] of sub) {
        if (cnt > bestCount || (cnt === bestCount && rec < bestRec)) {
          bestCount = cnt;
          bestRec = rec;
        }
      }
      const seats = [];
      for (let n = bestRec; n > 0; n = Math.trunc(n / 2048)) {
        const seat = n % 2048;
        if (seat) seats.push({nation: TREES[seat >> 7], rank: seat & 127});
      }
      result[label] = {n: bestCount, seats};
    }
    return result;
  }

  class LocalEngine {
    constructor(data) {
      this.data = data;
      this.profiles = new Map();
      this.targetCache = new Map();
      this.riskCache = new Map();
      this.calCache = new Map();
    }

    getProfile(squad, cid, rank) {
      const key = `${squad}_${cid}_${rank}`;
      let prof = this.profiles.get(key);
      if (prof) return prof;
      const data = this.data;
      if (cid === 0) {
        if (squad !== rank) return null;
        const ids = data.byHigh.get(rank);
        if (!ids || !ids.length) return null;
        prof = buildProfile(data, ids);
      } else {
        const seats = data.byVehicle.get(cid * 128 + rank);
        if (!seats || !seats.length) return null;
        const matched = [];
        for (let i = 0; i < seats.length; i++) {
          const p = data.party[seats[i]];
          if (data.high[p] === squad) matched.push(p);
        }
        if (!matched.length) return null;
        prof = buildProfile(data, Int32Array.from(matched));
      }
      this.profiles.set(key, prof);
      return prof;
    }

    getTargetOutcomes(name, targetRank) {
      const key = `${name}_${targetRank ?? 'all'}`;
      let res = this.targetCache.get(key);
      if (res) return res;
      const data = this.data;
      let indexes;
      if (name === 'any15') indexes = data.rank42Seats;
      else if (targetRank == null) indexes = data.byCid.get(data.names[name]) || new Int32Array(0);
      else indexes = data.byVehicle.get(data.names[name] * 128 + targetRank) || new Int32Array(0);

      const sides = new Int32Array(data.M * 2);
      const squad = new Int32Array(data.P);
      for (let i = 0; i < indexes.length; i++) {
        const s = indexes[i];
        sides[data.side[s]]++;
        squad[data.party[s]]++;
      }
      const enemy = new Uint8Array(data.P);
      const friend = new Uint8Array(data.P);
      const whole = new Uint8Array(data.P);
      for (let p = 0; p < data.P; p++) {
        const ps = data.pside[p];
        const e = sides[ps ^ 1] > 0 ? 1 : 0;
        const f = sides[ps] > squad[p] ? 1 : 0;
        enemy[p] = e;
        friend[p] = f;
        whole[p] = (e || sides[ps] > 0) ? 1 : 0;
      }
      res = [enemy, friend, whole];
      if (this.targetCache.size >= 6) this.targetCache.delete(this.targetCache.keys().next().value);
      this.targetCache.set(key, res);
      return res;
    }

    getRiskStats(squad, cid, rank, targetName, targetRank) {
      const key = `${squad}_${cid}_${rank}_${targetName}_${targetRank ?? 'all'}`;
      let res = this.riskCache.get(key);
      if (res) return res;
      const prof = this.getProfile(squad, cid, rank);
      res = prof.aggregate(this.getTargetOutcomes(targetName, targetRank));
      if (this.riskCache.size >= 72) this.riskCache.delete(this.riskCache.keys().next().value);
      this.riskCache.set(key, res);
      return res;
    }

    getCalibrate(squad, targetName, targetRank) {
      const key = `${squad}_${targetName}_${targetRank ?? 'all'}`;
      let res = this.calCache.get(key);
      if (res) return res;
      const base = this.getProfile(squad, 0, squad);
      const risk = this.getRiskStats(squad, 0, squad, targetName, targetRank);
      res = calibration(base, risk, this.data.pool, this.data.poolCount);
      if (this.calCache.size >= 48) this.calCache.delete(this.calCache.keys().next().value);
      this.calCache.set(key, res);
      return res;
    }

    integer(val, key, low, high) {
      const n = Number(val);
      if (!Number.isInteger(n) || String(val).trim() === '') throw new Error(`${key} 必须是整数`);
      if (n < low || n > high) throw new Error(`${key} 超出范围 ${low}–${high}`);
      return n;
    }

    choice(params, key, defVal, allowed) {
      const v = params[key] !== undefined ? params[key] : defVal;
      const ok = Array.isArray(allowed) ? allowed.includes(v) : (allowed instanceof Set ? allowed.has(v) : Object.prototype.hasOwnProperty.call(allowed, v));
      if (!ok) throw new Error('无效选项: ' + key);
      return v;
    }

    resolveVehicle(name, num) {
      const entry = this.data.vehicles[name];
      if (!entry) throw new Error('当前 epoch 未观测到该载具');
      const maxTier = Math.max(...entry.tiers);
      const rank = this.integer(num || maxTier, 'mrank', MIN_RANK, 127);
      if (!entry.tiers.includes(rank)) throw new Error('该载具没有此权重档位');
      return [this.data.names[name], rank];
    }

    exclusion(params, name, rank, squad) {
      const target = params.target || 'any15';
      const selected = params.target_rank || 'all';
      let bounded, exact, observed;
      if (target === 'any15') {
        if (selected !== 'all' && selected !== '42') throw new Error('任意 15.0 的 mrank 必须为 42');
        bounded = [42]; exact = 42; observed = this.data.population[42] || 0;
      } else {
        const [tCid, tRank] = this.resolveVehicle(target, selected === 'all' ? null : selected);
        exact = selected === 'all' ? null : tRank;
        bounded = exact === null ? this.data.vehicles[target].tiers : [exact];
        const rMap = this.data.ranksByCid.get(tCid) || {};
        observed = bounded.reduce((acc, t) => acc + (rMap[t] || 0), 0);
      }
      const minimum = Math.min(...bounded), maximum = Math.max(...bounded);
      const isolated = squad + 3 < minimum;
      const known = ((name === target && bounded.includes(rank)) || (target === 'any15' && (rank === 42 || squad === 42)));
      const tiers = this.data.vehicles[name].tiers;
      return {
        target, target_rank: exact, b_min: minimum, b_max: maximum,
        safe_max: minimum - 4, isolated, observed,
        lower_passenger: squad > maximum + 3, own_target: known,
        safe_tiers: tiers.filter(t => t + 3 < minimum)
      };
    }

    query(mode, rawParams) {
      if (mode !== 'kobe' && mode !== 'avoid') throw new Error('未知模式');
      const params = {...rawParams};
      const data = this.data;
      const avoid = mode === 'avoid';
      const name = params.vehicle || 'f_15ex';
      let cid, rank;
      if (name === 'any' && !avoid) {
        cid = 0;
        rank = this.integer(params.rank !== undefined ? params.rank : 42, 'mrank', MIN_RANK, 127);
      } else {
        [cid, rank] = this.resolveVehicle(name, params.rank);
      }
      const squad = avoid ? this.integer(params.s !== undefined ? params.s : rank, 's', rank, Math.max(42, data.maxCeiling)) : rank;
      const size = this.choice(params, 'size', 'all', SIZES);
      const mate = this.choice(params, 'mate', 'any', MATES);
      const pool = this.choice(params, 'pool', 'set', ['set', 'exact']);
      const zone = this.choice(params, 'tz', ZONES[0], ZONES);
      let hour = params.hour !== undefined ? params.hour : 'all';
      if (hour !== 'all' && hour !== 'auto') {
        hour = this.integer(hour, 'hour', 0, 23);
        if (data.config.meta.hours[zone][hour] === 0) throw new Error('该时段待采样入库');
      }
      if (!avoid && params.objective === 'loose') params.objective = 'kobe';
      let target = avoid ? this.choice(params, 'scope', 'whole', SCOPES) : this.choice(params, 'objective', 'kobe', OBJECTIVES);
      if (!avoid && rank >= data.maxCeiling && (target === 'm0' || target === 'comfy')) target = 'kobe';
      const columns = avoid ? SCOPES : FEATURES;
      const metric = columns.indexOf(target);
      const sort = this.choice(params, 'sort', 'model', avoid ? ['model', 'lower'] : ['model', 'lower', 'count']);
      const minSessions = this.integer(params.min_sessions !== undefined ? params.min_sessions : 1, 'min_sessions', 1, 10000000);
      const limit = this.integer(params.limit !== undefined ? params.limit : 15, 'limit', 1, 60);
      const offset = this.integer(params.offset !== undefined ? params.offset : 0, 'offset', 0, 1000000);
      const nations = (params.nations || '').split(',').filter(Boolean);
      if (nations.length > 3 || nations.some(t => !data.config.nations[t])) throw new Error('至多选择 3 个队友国家');

      const required = new Int32Array(11);
      for (const tag of nations) required[TREES.indexOf(tag)]++;
      if (cid) required[data.trees[cid]]++;

      const allowedSizes = new Set(SIZES[size]);
      const allowed = new Uint8Array(data.L);
      for (let l = 0; l < data.L; l++) {
        if (!allowedSizes.has(data.k[l])) continue;
        let ok = true;
        for (let t = 0; t < 11; t++) if (data.counts[l * 11 + t] < required[t]) { ok = false; break; }
        if (ok) allowed[l] = 1;
      }

      const rules = avoid ? this.exclusion(params, name, rank, squad) : null;
      const response = {
        mode, vehicle: name, rank, s: squad, event: target,
        epoch_id: data.config.meta.epoch_id,
        unit: cid ? 'seats' : 'parties',
        rule: rules, total: 0, offset, rows: [],
        generation: data.config.meta.generation,
        dataset_generation: data.config.meta.generation,
        matches_count: data.config.meta.clean
      };

      const profile = this.getProfile(squad, cid, rank);
      const base = this.getProfile(squad, 0, squad);
      if (!profile || !base) {
        response.empty = '此档位与小队最高权重组合暂无直接样本';
        return response;
      }
      if (avoid && !rules.observed && !rules.isolated) {
        response.empty = '指定死敌档位尚无样本，不能估算遭遇率';
        return response;
      }

      const width = hour === 'all' ? 1 : 24;
      const labels = pool === 'set' ? data.pool : data.exact;
      const maxLabel = pool === 'set' ? data.poolCount - 1 : data.L - 1;
      const length = (maxLabel + 1) * width;
      const slots = width === 24 ? hoursFor(profile.times, zone) : new Int32Array(profile.C);
      const times = width === 24 ? hoursFor(base.times, zone) : new Int32Array(base.C);

      const codes = new Int32Array(profile.C);
      const permitted = new Uint8Array(profile.C);
      const eligible = new Uint8Array(profile.C);
      const allowedMates = new Set(MATES[mate]);
      let anyEligible = false;
      for (let c = 0; c < profile.C; c++) {
        codes[c] = labels[profile.line[c]] * width + slots[c];
        let perm = allowed[profile.line[c]] === 1;
        if (typeof hour === 'number') perm = perm && (slots[c] === hour);
        permitted[c] = perm ? 1 : 0;
        if (perm && allowedMates.has(profile.kind[c])) {
          eligible[c] = 1;
          anyEligible = true;
        }
      }
      if (!anyEligible) {
        response.empty = '没有符合全部条件的小队，请放宽人数、国家或时段';
        return response;
      }

      let metricsCols, priorMetricsCols, strengths = null;
      if (avoid) {
        metricsCols = this.getRiskStats(squad, cid, rank, rules.target, rules.target_rank);
        priorMetricsCols = this.getRiskStats(squad, 0, squad, rules.target, rules.target_rank);
        strengths = this.getCalibrate(squad, rules.target, rules.target_rank);
        response.calibration_tau = strengths[metric];
      } else {
        metricsCols = profile.metrics;
        priorMetricsCols = base.metrics;
      }

      const direct = buildTable(profile, metricsCols, codes, eligible, length, metric);
      const [sessions, squares] = profile.clusters(codes, eligible, length);
      const usedMask = [];
      for (let i = 0; i < direct.used.length; i++) {
        const lb = direct.used[i];
        if (sessions[lb] >= minSessions) usedMask.push(lb);
      }
      if (!usedMask.length) {
        response.empty = '没有阵容达到最低独立场次';
        return response;
      }
      const used = Int32Array.from(usedMask);
      const U = used.length;

      // Map first eligible cell per unique code (exact equivalent of np.unique(codes[eligible], return_index=True))
      const firstLineByCode = new Int32Array(length);
      firstLineByCode.fill(-1);
      for (let c = 0; c < profile.C; c++) {
        if (eligible[c] && firstLineByCode[codes[c]] === -1) {
          firstLineByCode[codes[c]] = profile.line[c];
        }
      }
      const lineU = new Int32Array(U);
      const sizesU = new Int32Array(U);
      const clockU = new Int32Array(U);
      for (let u = 0; u < U; u++) {
        const lb = used[u];
        const ln = firstLineByCode[lb];
        lineU[u] = ln;
        sizesU[u] = data.k[ln];
        clockU[u] = sizesU[u] * width + (lb % width);
      }

      const broad = new Uint8Array(base.C);
      const baseKeys = new Int32Array(base.C);
      const cohortKeys = new Int32Array(base.C);
      const exactKeys = new Int32Array(base.C);
      for (let c = 0; c < base.C; c++) {
        if (allowedMates.has(base.kind[c])) broad[c] = 1;
        baseKeys[c] = base.k[c] * width + times[c];
        cohortKeys[c] = data.pool[base.line[c]] * width + times[c];
        exactKeys[c] = base.line[c] * width + times[c];
      }

      const numCols = columns.length;
      const baseline = buildTable(base, priorMetricsCols, baseKeys, broad, 5 * width, metric);
      const globalSize = width === 24 ? buildTable(base, priorMetricsCols, base.k, broad, 5, metric) : null;
      const cohort = buildTable(base, priorMetricsCols, cohortKeys, broad, data.poolCount * width, metric);
      const exactTbl = pool === 'exact' ? buildTable(base, priorMetricsCols, exactKeys, broad, data.L * width, metric) : null;

      // Build model[U][numCols] and observed[U][numCols]
      const model = Array.from({length: U}, () => new Float64Array(numCols));
      const observed = Array.from({length: U}, () => new Float64Array(numCols));
      const amount = new Float64Array(U);
      const effective = new Float64Array(U);

      for (let u = 0; u < U; u++) {
        const lb = used[u], sz = sizesU[u], ck = clockU[u], ln = lineU[u];
        const ctx = data.pool[ln] * width + (lb % width);
        const vol = cohort.n[ctx];
        amount[u] = direct.n[lb];
        effective[u] = (amount[u] * amount[u]) / squares[lb];

        for (let m = 0; m < numCols; m++) {
          observed[u][m] = direct.mean[m][lb];
          let parent = baseline.mean[m][ck];
          if (width === 24) {
            const gMean = globalSize.mean[m][sz];
            const bCnt = baseline.n[ck];
            const tau = sz === 1 ? 1800 : 320;
            parent = gMean + (parent - gMean) * (bCnt / (bCnt + tau));
          }
          const pooledVal = cohort.mean[m][ctx];
          let val;
          if (avoid) {
            const bCnt = baseline.n[ck];
            const pAdj = (parent * bCnt + 0.5) / (bCnt + 1);
            val = pAdj + (pooledVal - pAdj) * (vol / (vol + strengths[m]));
          } else {
            const wt = (squad === 42 && sz > 1) ? 0.20 : 0.40;
            val = parent + (pooledVal - parent) * (wt * vol / (vol + 52));
          }
          if (pool === 'exact') {
            let distinctTrees = 0;
            for (let t = 1; t < 11; t++) if (data.counts[ln * 11 + t] > 0) distinctTrees++;
            const repeat = (sz >= 3 && distinctTrees < sz) ? 1 : 0;
            const exCnt = exactTbl.n[lb] * repeat;
            val = val + (exactTbl.mean[m][lb] - val) * (0.40 * exCnt / (exCnt + 165));
          }
          if (cid || nations.length > 0) {
            const tau = sz === 1 ? 600 : 120;
            const wt = avoid ? 0.6 : 0.25;
            val = val + (observed[u][m] - val) * (wt * effective[u] / (effective[u] + tau));
          }
          model[u][m] = val;
        }

        if (avoid && rules.isolated) {
          model[u].fill(0);
        } else if (avoid && rules.own_target) {
          model[u][2] = 1.0;
        }
        if (avoid) {
          model[u][2] = Math.max(model[u][2], Math.max(model[u][0], model[u][1]));
        }
      }

      const eventArr = new Float64Array(U);
      const obsMetric = new Float64Array(U);
      for (let u = 0; u < U; u++) {
        eventArr[u] = model[u][metric];
        obsMetric[u] = observed[u][metric];
      }
      const [lower, upper] = wilsonBounds(obsMetric, effective);
      const criterion = new Float64Array(U);
      const countColIdx = !avoid ? columns.indexOf(target === 'physical' ? 'deep' : target === 'wild' ? 'wild_mean' : 'enemy') : 0;
      for (let u = 0; u < U; u++) {
        if (sort === 'count') criterion[u] = model[u][countColIdx];
        else if (sort === 'lower') criterion[u] = avoid ? Math.max(eventArr[u], upper[u]) : Math.min(eventArr[u], lower[u]);
        else criterion[u] = eventArr[u];
      }

      const order = Array.from({length: U}, (_, i) => i);
      order.sort((a, b) => {
        const ca = avoid ? criterion[a] : -criterion[a];
        const cb = avoid ? criterion[b] : -criterion[b];
        if (ca !== cb) return ca - cb;
        const sa = sessions[used[a]], sb = sessions[used[b]];
        if (sa !== sb) return sb - sa;
        if (effective[a] !== effective[b]) return effective[b] - effective[a];
        return a - b;
      });

      response.total = order.length;
      const page = order.slice(offset, offset + limit);
      const examples = buildRecipes(data, profile, codes, eligible, page.map(p => used[p]));

      let soloValues = {};
      const compare = {};
      if (!avoid) {
        if (cid && size !== '1') {
          const soloRes = this.query('kobe', {
            vehicle: name, rank: String(rank), size: '1', tz: zone,
            hour: String(hour), limit: '24', objective: target
          });
          for (const r of soloRes.rows) soloValues[r.hour] = r.prediction;
        } else if (!cid) {
          const soloMask = new Uint8Array(base.C);
          for (let c = 0; c < base.C; c++) if (base.k[c] === 1) soloMask[c] = 1;
          const solos = buildTable(base, priorMetricsCols, times, soloMask, width, metric);
          for (let i = 0; i < solos.used.length; i++) {
            const sl = solos.used[i];
            const key = width > 1 ? sl : null;
            const predObj = {};
            for (let m = 0; m < numCols; m++) predObj[columns[m]] = solos.mean[m][sl];
            soloValues[key] = predObj;
          }
        }
        for (const kindName of ['full', 'one', 'decoy']) {
          const ks = new Set(MATES[kindName]);
          const cntArr = new Float64Array(length);
          const hitArr = new Float64Array(length);
          const evCol = metricsCols[metric];
          for (let c = 0; c < profile.C; c++) {
            if (permitted[c] && profile.k[c] > 1 && ks.has(profile.kind[c])) {
              const cd = codes[c];
              cntArr[cd] += profile.n[c];
              hitArr[cd] += evCol[c];
            }
          }
          compare[kindName] = [cntArr, hitArr];
        }
      }

      for (const pos of page) {
        const label = used[pos];
        const ln = lineU[pos];
        let memList = [
          data.members[ln * 4], data.members[ln * 4 + 1],
          data.members[ln * 4 + 2], data.members[ln * 4 + 3]
        ].filter(Boolean).sort((a, b) => a - b);
        if (pool === 'set') memList = Array.from(new Set(memList));
        const rowNations = memList.map(t => TREES[t]);

        const halfHits = [direct.hits[label * 2], direct.hits[label * 2 + 1]];
        const halfCount = [direct.half[label * 2], direct.half[label * 2 + 1]];
        const ck = clockU[pos];
        const ref0 = baseline.hits[ck * 2] / Math.max(1, baseline.half[ck * 2]);
        const ref1 = baseline.hits[ck * 2 + 1] / Math.max(1, baseline.half[ck * 2 + 1]);
        const [stStatus, stReason] = stability(halfHits, halfCount, [ref0, ref1], sessions[label], effective[pos], upper[pos] - lower[pos]);

        const predDict = {}, obsDict = {};
        for (let m = 0; m < numCols; m++) {
          predDict[columns[m]] = model[pos][m];
          obsDict[columns[m]] = observed[pos][m];
        }

        const rowHour = width === 24 ? (label % width) : null;
        const row = {
          nations: rowNations,
          k: sizesU[pos],
          hour: rowHour,
          model: eventArr[pos],
          score: criterion[pos],
          actual: obsMetric[pos],
          hits: Math.round(halfHits[0] + halfHits[1]),
          n: Math.round(amount[pos]),
          sessions: Math.round(sessions[label]),
          n_eff: Number(effective[pos].toFixed(3)),
          wilson: [lower[pos], upper[pos]],
          stability: stStatus,
          reason: stReason,
          halves: [0, 1].map(idx => ({
            n: Math.round(halfCount[idx]),
            hits: Math.round(halfHits[idx]),
            rate: halfCount[idx] ? halfHits[idx] / halfCount[idx] : null,
            baseline: halfCount[idx] ? (idx === 0 ? ref0 : ref1) : null
          })),
          prediction: predDict,
          observed: obsDict,
          templates: templates(rowNations),
          recipe: examples[label] || {n: Math.round(amount[pos]), seats: [{nation: rowNations[0], rank}]}
        };
        if (!avoid) {
          row.solo = row.k > 1 ? (soloValues[rowHour] || null) : null;
          row.compare = {};
          for (const kindName of ['full', 'one', 'decoy']) {
            const [cntA, hitA] = compare[kindName];
            const cVal = Math.round(cntA[label]), hVal = Math.round(hitA[label]);
            row.compare[kindName] = {hits: hVal, n: cVal, rate: cVal ? hVal / cVal : null};
          }
        }
        response.rows.push(row);
      }
      return response;
    }
  }

  // Browser runtime controller (lazy bundle loader + 30s lightweight pages_meta.json poll)
  let currentEngine = null;
  let currentMeta = null;
  let loadingPromise = null;

  async function decompressGzip(response) {
    const buf = await response.arrayBuffer();
    const bytes = new Uint8Array(buf);
    if (bytes.length >= 2 && bytes[0] === 0x1f && bytes[1] === 0x8b) {
      if (typeof DecompressionStream === 'undefined') throw new Error('当前浏览器不支持 Gzip 解压，请升级浏览器');
      const ds = new DecompressionStream('gzip');
      const stream = new Blob([bytes]).stream().pipeThrough(ds);
      return await new Response(stream).arrayBuffer();
    }
    return buf;
  }

  async function fetchRemoteMeta() {
    const resp = await fetch('./pages_meta.json?t=' + Date.now(), {cache: 'no-store'});
    if (!resp.ok) throw new Error('云端快照索引未就绪 (' + resp.status + ')');
    return await resp.json();
  }

  async function ensureBrowserEngine(forceCheck = false) {
    if (!forceCheck && currentEngine) return currentEngine;
    if (loadingPromise) return loadingPromise;
    loadingPromise = (async () => {
      const t0 = performance.now();
      const meta = await fetchRemoteMeta();
      if (currentEngine && currentMeta && currentMeta.generation === meta.generation) {
        currentMeta.checked = meta.checked || currentMeta.checked;
        return currentEngine;
      }
      const bundleResp = await fetch('./' + (meta.bundle_file || 'pages_bundle.bin.gz') + '?g=' + meta.generation + '&t=' + Date.now(), {cache: 'no-store'});
      if (!bundleResp.ok) throw new Error('云端对局数据包加载失败 (' + bundleResp.status + ')');
      const rawBuf = await decompressGzip(bundleResp);
      if (meta.raw_sha256 && globalThis.crypto?.subtle) {
        const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', rawBuf));
        if (Array.from(digest, v => v.toString(16).padStart(2, '0')).join('') !== meta.raw_sha256)
          throw new Error('数据包校验失败，请稍后重试');
      }
      const parsed = parseBundle(rawBuf);
      if (meta.generation !== parsed.config.meta.generation || meta.epoch_id !== parsed.config.meta.epoch_id ||
          meta.clean !== parsed.M || meta.seats !== parsed.S)
        throw new Error('云端索引和数据包版本不一致，请稍后重试');
      parsed.config.meta.load_ms = Number((performance.now() - t0).toFixed(1));
      currentEngine = new LocalEngine(parsed);
      currentMeta = parsed.config.meta;
      return currentEngine;
    })();
    try {
      return await loadingPromise;
    } finally {
      loadingPromise = null;
    }
  }

  function isStaticMode() {
    if (typeof window === 'undefined') return false;
    if (window.KOBE_FORCE_STATIC) return true;
    const host = location.hostname;
    return host !== '127.0.0.1' && host !== 'localhost';
  }

  async function request(path) {
    const [route, qs] = path.split('?');
    if (route === 'health' || route === 'reload') {
      // Coalesce concurrent callers. Only report a generation after a verified swap.
      await ensureBrowserEngine(true);
      return {...currentMeta, ok: true, app: 'wt-kobe-web'};
    }
    const eng = await ensureBrowserEngine(false);
    if (route === 'config') return eng.data.config;
    const params = Object.fromEntries(new URLSearchParams(qs || ''));
    if (route === 'recommend' || route === 'kobe') return eng.query('kobe', params);
    if (route === 'avoid') return eng.query('avoid', params);
    throw new Error('未知接口: ' + route);
  }

  return {parseBundle, LocalEngine, isStaticMode, request, ensureBrowserEngine};
});
