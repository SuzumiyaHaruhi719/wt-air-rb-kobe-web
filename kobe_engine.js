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

  // WTL1 seat vectors carry integer milliseconds. Missile vectors retain
  // fractional posterior counts until final display rounding.
  // Same game families as quantizer/aam-rules.json, tested against the full catalog.
  const aamRules={"allow":"^(?:us_aim_?[0-9]|su_(?:r_[0-9]|rvv_|pl[0-9])|(?:de|uk)_aim[0-9]|jp_aam[0-9]|fr_(?:mica_|r_[0-9]|matra_super_)|il_(?:pyth?on_|derby|shafrir_)|swd_rb(?:24|27|28|71|74|98|99)|cn_(?:pl[0-9]|sd10|ty_90)|uk_(?:firestreak|skyflash|sraam|redtop)|ir_(?:fakour_|sedjil)|it_aspide_|br_maa_|atam_mistral|r_darter|sws_flz_lwf_|(?:de_x4_ruhrstahl|fr_aa20|uk_fireflash|ro_a91|su_9m336|su_9m39|us_starstreak)$)","deny":"(?:^|_)(?:agm|gbu|kab|kh|asm|atgm|arm|brimstone|aasm|as_?30|pgm|rb_?(?:75|04|05|15)|vikhr|ataka|hellfire|spike|pars_3|kormoran|sea_eagle|exocet|martel|bullpup|walleye|spice|popeye|upab|grom|yj|kd|akd|ls_|bomb|rocket|torpedo|atgw|lmur|apkws|as37|ss_|ld10|cm_|hj_)","only":{"f_15ex":["us_aim_120b","us_aim_120c_5","us_aim_120d","us_aim9m_sidewinder","us_aim9x_block_2_sidewinder"]}};
  const aamAllowed=new RegExp(aamRules.allow), aamDenied=new RegExp(aamRules.deny);
  function isAirToAirMissile(id,craft) {
    return typeof id==='string' && /^[a-z0-9_]+$/.test(id) && aamAllowed.test(id) && !aamDenied.test(id)
      && (!Object.hasOwn(aamRules.only,craft) || aamRules.only[craft].includes(id));
  }
  const checkedCubes=new WeakSet();
  function checkCube(table,crafts) {
    if (checkedCubes.has(table)) return;
    for (const cube of table.missiles) for (const r of cube) {
      // Backward compatibility while a previous Pages snapshot remains cached.
      if (r.length===14) r.push(r[4],r[5]);
      if (r.length!==16 || !isAirToAirMissile(r[2],crafts[r[1]]) ||
          !(r[6]>=0 && r[6]<=r[5]+1e-8 && r[5]<=r[4]+1e-8 &&
            r[6]<=r[15]+1e-8 && r[15]<=r[14]+1e-8))
        throw new Error('无效空对空统计');
    }
    for (const r of table.records)
      if (!isAirToAirMissile(r[9],crafts[r[6]])) throw new Error('无效空对空记录');
    checkedCubes.add(table);
  }
  const combatWindows = ['1d','7d','30d','all'];
  const zero = n => Array(n).fill(0);
  const cmpId = (a,b) => a < b ? -1 : a > b ? 1 : 0;
  function accumulate(dest,src,offset=0) {
    for (let k=0;k<dest.length;k++) dest[k]+=src[k+offset];
  }
  const playerEras=['263','261'];
  const boardDictionaries=new WeakMap(), boardCaches=new WeakMap();
  function decodePlayers(combat,bytes,eras=playerEras) {
    let cursor=0;
    function read() {
      let n=0, f=1, b;
      do {
        if (cursor>=bytes.length || f>2**49) throw new Error('战绩数据列损坏');
        b=bytes[cursor++]; n+=(b&127)*f; f*=128;
      } while (b>=128);
      if (!Number.isSafeInteger(n)) throw new Error('战绩数值越界');
      return n;
    }
    for (const era of eras) {
      const table=combat.eras[era], names=table.playerCount?table.players.split('\n'):[];
      if (names.length!==table.playerCount) throw new Error('玩家字典不完整');
      for (let i=1;i<4;i++) table.missiles[i]??=table.missiles[i-1];
      let count=0;
      const lengths=names.map(()=>{const len=read(); count+=len; return len;});
      if (count*15>bytes.length-cursor) throw new Error('战绩列过长');
      const rows=Array.from({length:count},()=>zero(12));
      for (const i of [0,2,3]) for (const r of rows) r[i]=read();
      for (const r of rows.slice().sort((a,b)=>a[2]-b[2])) r[1]=read()+(table.playerRankBase??33);
      const byCount=rows.slice().sort((a,b)=>a[3]-b[3]);
      for (let i=4;i<11;i++) for (const r of byCount) r[i]=read();
      for (const factor of [1,256,65536]) for (const r of byCount) r[11]+=bytes[cursor++]*factor;
      for (const r of byCount) {
        r[11]+=read()*16777216;
        r[5]=r[3]+(r[5]%2?(r[5]+1)/2:-r[5]/2);
        r[6]=r[5]-r[6];
        r[8]=r[3]-r[7]-r[8];
      }
      let offset=0;
      table.players=names.map((name,i)=>[i,name,rows.slice(offset,offset+=lengths[i])]);
      const h=table.hall;
      if (h.boardEncoding!==undefined) {
        if(h.boardEncoding!=='WTB2' || !h.shards) throw new Error('未知计分板格式');
        boardDictionaries.set(h,names);
      }
      const labels=names.concat(h.otherCount?h.otherNames.split('\n'):[]);
      if (labels.length!==names.length+h.otherCount || h.ids.length!==h.games.length ||
          h.tags.length!==h.games.length) throw new Error('战绩表字典不完整');
      const scores=[], tags={};
      let sizes,starts;
      if(h.shards) {
        if(h.chunk!==768 || !Array.isArray(h.shards) || h.shards.length!==Math.ceil(h.ids.length/h.chunk) ||
           h.shards.some(([file,n,bytes,sig,size,hash],i)=>file!=='combat_boards_'+era+'_'+String(i).padStart(4,'0')+'.bin.gz' ||
            n!==Math.min(h.chunk,h.ids.length-i*h.chunk) || !(bytes>0 && bytes<10000000) ||
            !(size>0 && size<64000000) || !/^[0-9a-f]{64}$/.test(hash) || !/^[0-9a-f]{64}$/.test(sig)))
          throw new Error('战绩分片清单错误');
        h.ranked=h.rowCounts.map(n=>{
          if(!Number.isInteger(n) || n<0 || n>64*h.ids.length) throw new Error('榜单行数错误');
          const group=new Uint32Array(n);
          for(let i=0;i<n;i++)group[i]=read();
          return group;
        });
        sizes=h.ids.map(()=>read());
        starts=cursor; cursor+=sizes.reduce((a,b)=>a+b,0);
      }
      h.games.forEach((game,i)=>{
        const slots=game[4], n=sizes?sizes[i]:slots;
        if (!Number.isInteger(slots) || slots<1 || slots>64 || !n || n>slots) throw new Error('战绩表人数错误');
        if (h.tags[i]) tags[h.ids[i]]=h.tags[i];
        game[4]=new Array(slots);
        for(let j=0;j<n;j++){
          const index=sizes?bytes[starts++]:j, name=labels[read()];
          if (name==null || index>=slots || game[4][index]) throw new Error('战绩表玩家字典损坏');
          const p=[name]; scores.push(p); game[4][index]=p;
        }
      });
      if (![11,13].includes(h.scoreColumns??11)) throw new Error('战绩表列数错误');
      for (let j=1;j<(h.scoreColumns??11);j++) for (const p of scores) p.push(read());
      if(h.ranked) indexHall(h,combat.asof);
      h.tags=tags;
      delete h.otherNames; delete h.otherCount;
      indexPlayers(table);
    }
    if (cursor!==bytes.length) throw new Error('战绩列长度不一致');
  }
  function lowerBound(success,n) {
    if (!n) return 0;
    const p=Math.min(1,success/n), sq=Z95*Z95;
    return Math.max(0,(success+sq/2-Z95*Math.sqrt(Math.max(0,success*(1-p)+sq/4)))/(n+sq));
  }
  function combatScore(v,total,sort,robust,missile) {
    const n=v[0];
    if (sort==='n') return n;
    if (missile) {
      if (sort==='hits' || sort==='kills') return v[sort==='hits'?1:2];
      const distance={launchKm:4,hitKm:6,travelKm:8}[sort];
      if (distance) return v[distance+1]?v[distance]/v[distance+1]/1000:null;
      const mass=v[10]??n, k=sort==='hit'?(v[11]??v[1]):v[2];
      return robust?lowerBound(k,mass):mass?k/mass:0;
    }
    if (sort==='wr') return robust?lowerBound(v[4],v[4]+v[5]):v[4]/Math.max(1,v[4]+v[5]);
    const pace={fire:6,evade:7,alive:8}[sort];
    if (pace) return v[pace]/n;
    const denom={kr:0,pvp:3,kd:2}[sort];
    return robust?(v[1]+20*total[1]/Math.max(1,total[denom]))/(v[denom]+20):v[1]/Math.max(1,v[denom]);
  }
  const recordGames=new WeakMap();
  function decodeBoardColumns(buf,h,block,count) {
    const bytes=new Uint8Array(buf), view=new DataView(buf);
    if(bytes.length<8 || view.getUint32(0)!==0x57544232) throw new Error('计分板分片格式错误');
    const end=8+view.getUint32(4,true);
    if(end+count>bytes.length) throw new Error('计分板目录不完整');
    const [ids,other]=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes.subarray(8,end)));
    const names=boardDictionaries.get(h);
    if(!names || !Array.isArray(ids) || ids.length!==count ||
       ids.some((id,i)=>id!==h.ids[block*h.chunk+i]) ||
       !Array.isArray(other) || other.some(label=>typeof label!=='string'))
      throw new Error('计分板字典不一致');
    const rows=[];
    const pages=ids.map((id,i)=>{
      const n=bytes[end+i];
      if(n<1 || n>64 || n!==h.games[block*h.chunk+i][4].length) throw new Error('计分板席位不一致');
      const game=Array.from({length:n},()=>zero(13));
      rows.push(...game);
      return [id,game];
    });
    let cursor=end+count;
    for(let col=0;col<13;col++){
      const width=bytes[cursor++];
      if(!(width<=4) || cursor+width*rows.length>bytes.length) throw new Error('计分板数据列不完整');
      for(let j=0;j<width;j++){
        const multiplier=256**j;
        for(const row of rows) row[col]+=bytes[cursor++]*multiplier;
      }
    }
    if(cursor!==bytes.length) throw new Error('计分板数据长度错误');
    for(const row of rows){
      const i=row[0];
      row[0]=i<names.length?names[i]:other[i-names.length];
      if(typeof row[0]!=='string') throw new Error('计分板玩家字典缺失');
    }
    return pages;
  }
  async function scoreboard(h,g,crafts) {
    // Numeric display-name indices only have meaning within this snapshot.
    let boardCache=boardCaches.get(h);
    if(!boardCache) boardCaches.set(h,boardCache=new Map());
    const block=Math.floor(g/h.chunk), [file,count,packed,sig,size,sha]=h.shards[block];
    let task=boardCache.get(sha);
    if(!task){
      task=(async()=>{
        const response=await readSnapshot('./'+file+'?sha='+String(sha).slice(0,12),30000);
        if(!response.ok) throw new Error('计分板暂不可用');
        const buf=await decompressGzip(response,h.boardEncoding?[packed,sig]:null);
        if(buf.byteLength!==size) throw new Error('计分板无法校验');
        await verifyDigest(buf,sha);
        const pages=h.boardEncoding==='WTB2'?decodeBoardColumns(buf,h,block,count):
          JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(buf));
        if(pages.length!==count) throw new Error('计分板分片不完整');
        return pages;
      })();
      boardCache.set(sha,task);
      if(boardCache.size>5) boardCache.delete(boardCache.keys().next().value);
      task.catch(()=>{if(boardCache.get(sha)===task)boardCache.delete(sha);});
    }
    const [id,rows]=(await task)[g%h.chunk], preview=h.games[g][4];
    if(id!==h.ids[g] || !Array.isArray(rows) || rows.length!==preview.length ||
        rows.some((p,j)=>!Array.isArray(p)||p.length!==13 || typeof p[0]!=='string' ||
          !crafts[p[1]] || ![1,2].includes(p[3]) || !p.slice(1).every(Number.isSafeInteger) ||
          (preview[j] && p.some((v,k)=>preview[j][k]!==v)))) throw new Error('计分板与榜单版本不一致');
    return rows.map(p=>[p[0],crafts[p[1]],...p.slice(2)]);
  }
  function hallRow(h,crafts,g,index,whole=false) {
    const [ts,duration,map,winner,roster,ceiling,counts]=h.games[g], id=h.ids[g];
    const players=roster.map(p=>[p[0],crafts[p[1]],...p.slice(2)]);
    const row={id,index,ts,duration,map,winner,players,rank:whole?ceiling:players[index][2],tag:h.tags?.[id]||0};
    if(whole) Object.assign(row,{total_launches:counts[0],total_kills:counts[1],team_launches:counts.slice(2)});
    if(h.shards) row.loadPlayers=async()=>{
      row.players=await scoreboard(h,g,crafts);
      delete row.loadPlayers;
      return row;
    };
    return row;
  }
  function recordGame(hall,crafts,id,launcher,cid) {
    let games=recordGames.get(hall);
    if (!games) recordGames.set(hall,games=new Map());
    const key=id+'|'+cid+'|'+launcher;
    if (games.has(key)) return games.get(key);
    const g=hall.byId?.get(id)??hall.ids.indexOf(id);
    const index=Math.max(0,hall.games[g][4].findIndex(p=>p && p[0]===launcher && p[1]===cid));
    const result=hallRow(hall,crafts,g,index);
    games.set(key,result);
    return result;
  }
  // Keep one range cache per snapshot. The selector, both leader cards and
  // both missile columns refer to the same event and scoreboard object.
  const rangeRecords=new WeakMap(), recordDescriptions=new WeakMap();
  function combatRecords(table,crafts,include,key) {
    const cached=rangeRecords.get(table);
    if (cached?.key===key) return cached.result;
    function describe(row) {
      let r=recordDescriptions.get(row);
      if (!r) {
        const [,rank,a,d,t,nick,cid,v,vr,mid,map,ts,sid,target]=row;
        r={launch_distance_km:a/1000,missile_travel_km:d/1000,flight_time_s:t/1000,
          launcher_game_id:nick,launcher_craft:crafts[cid],launcher_rank:rank,
          victim_game_id:target,victim_craft:crafts[v],victim_rank:vr,missile_id:mid,
          map_name:map,start_time:ts,session_id:sid,
          get game(){return recordGame(table.hall,crafts,sid,nick,cid);}};
        recordDescriptions.set(row,r);
      }
      return r;
    }
    const top=[[],[]], by_missile=Object.create(null);
    for (const r of table.records) if (include(r)) {
      const pair=by_missile[r[9]]??=[null,null];
      for (let i=0;i<2;i++) {
        const col=2+i, leaders=top[i];
        if (!pair[i] || r[col]>pair[i][col]) pair[i]=r;
        if (leaders.length===5 && leaders[4][col]>=r[col]) continue;
        let pos=leaders.length;
        while (pos && r[col]>leaders[pos-1][col]) pos--;
        leaders.splice(pos,0,r);
        if (leaders.length>5) leaders.pop();
      }
    }
    for (const mid of Object.keys(by_missile)) by_missile[mid]=by_missile[mid].map(describe);
    const result={records:top.map(list=>list.map(describe)),by_missile};
    rangeRecords.set(table,{key,result});
    return result;
  }
  function breakdownMaxima(table,crafts,include,missile,merge) {
    const result=new Map();
    for (const r of table.pairMax||[]) if (include(r)) {
      const [,rank,cid,mid,a,d]=r;
      const key=crafts[cid]+'|'+(missile||merge?0:rank)+'|'+mid;
      const pair=part(result,key,2);
      pair[0]=Math.max(pair[0],a/1000);
      pair[1]=Math.max(pair[1],d/1000);
    }
    return result;
  }
  function part(map,k,n) {
    let x=map.get(k);
    if (!x) {x=zero(n); map.set(k,x);}
    return x;
  }
  const compareCombat=(a,b,asc)=>(a.score==null)-(b.score==null) ||
    (asc?a.score-b.score:b.score-a.score) || b.v[0]-a.v[0] || cmpId(a.id,b.id) || a.rank-b.rank;

  const playerIndexes=new WeakMap();
  function indexPlayers(table) {
    // Sparse rank/age rows, arranged by player. No objects are allocated per
    // candidate when the user changes a filter. Only the visible 25 get details.
    const players=table.players, count=players.length;
    let length=0;
    const offset=new Uint32Array(count+1);
    for (let i=0;i<count;i++) offset[i+1]=length+=players[i][2].length;
    const dims=new Uint8Array(length);
    const columns=Array.from({length:9},(_,k)=>k===8?new Float64Array(length):new Uint32Array(length));
    let j=0;
    for (const person of players) for (const r of person[2]) {
      dims[j]=r[0]*64+r[1];
      for (let k=0;k<9;k++) columns[k][j]=r[3+k];
      j++;
    }
    const index={offset,dims,columns,n:new Uint32Array(count),score:new Float64Array(count),
      order:new Uint32Array(count)};
    playerIndexes.set(table,index);
    return index;
  }
  function playerPage(table,seat,window,lo,hi,sort,robust,minimum,p) {
    const players=table.players;
    const {offset,dims,columns,n,score,order}=playerIndexes.get(table)||indexPlayers(table);
    const end=(window+1)*64;
    const wins=sort==='wr', bySorties=sort==='n';
    const numerator=({kd:1,pvp:1,kr:1,wr:4,n:0,fire:6,evade:7,alive:8})[sort];
    const denominator=({kd:2,pvp:3,wr:5})[sort]||0;
    const times=columns[0], nums=columns[numerator], dens=columns[denominator];
    const shrink=robust && numerator===1;
    const prior=20*seat[1]/Math.max(1,seat[denominator]);
    let peak=0;
    for (let i=0;i<players.length;i++) {
      let sample=0,u=0,v=0;
      for (let k=offset[i],last=offset[i+1];k<last;k++) {
        const code=dims[k];
        if (code>=end) break;
        if ((code&63)<lo || (code&63)>hi) continue;
        sample+=times[k]; u+=nums[k]; v+=dens[k];
      }
      n[i]=sample;
      if (!sample) continue;
      if (sample>peak) peak=sample;
      score[i]=bySorties?sample:wins?(robust?lowerBound(u,u+v):u/Math.max(1,u+v)):
        shrink?(u+prior)/(v+20):u/Math.max(1,v);
    }
    const threshold=minimum==='auto'?Math.max(5,Math.min([8,15,25,30][window],peak)):Math.max(1,+minimum);
    let total=0;
    for (let i=0;i<players.length;i++) if (n[i]>=threshold) order[total++]=i;
    const compare=(i,j)=>(p.direction==="asc"?score[i]-score[j]:score[j]-score[i]) || n[j]-n[i] || i-j;
    let page=Math.max(0,Math.min(+p.page||0,Math.floor((total-1)/25)));
    if (p.focus) {
      const i=/^\d+@0$/.test(p.focus)?Number(p.focus.slice(0,-2)):-1;
      if (i>=0 && i<players.length && n[i]>=threshold) {
        let ahead=0;
        for (let k=0;k<total;k++) if (compare(order[k],i)<0) ahead++;
        page=Math.floor(ahead/25);
      }
    }
    // Select just the requested order-statistic interval in linear expected time.
    function select(from,to,k) {
      while (from<to) {
        const pivot=order[(from+to)>>>1];
        let i=from,j=to;
        while (i<=j) {
          while (compare(order[i],pivot)<0) i++;
          while (compare(order[j],pivot)>0) j--;
          if (i<=j) {
            const temp=order[i]; order[i++]=order[j]; order[j--]=temp;
          }
        }
        if (k<=j) to=j;
        else if (k>=i) from=i;
        else break;
      }
    }
    const start=page*25,stop=Math.min(total,start+25);
    if (start>0) select(0,total-1,start);
    if (stop<total) select(start,total-1,stop-1);
    const rows=[];
    for (const i of order.subarray(start,stop).sort(compare)) {
      const [key,name,detail]=players[i], v=zero(9);
      for (const r of detail) if (r[0]<=window && r[1]>=lo && r[1]<=hi) accumulate(v,r,3);
      rows.push({id:String(key),name,v,rank:0,cls:'',score:score[i],detail});
    }
    return {rows,threshold,total,page};
  }


  function indexHall(h,now) {
    h.byId=new Map(h.ids.map((id,i)=>[id,i]));
    if(!h.ranked){
      const list=[[],[],[]];
      for(const [g,i,metric] of h.rows)list[metric].push(g*64+i);
      if(!h.ordered) list.forEach((a,k)=>a.sort((x,y)=>{
        const i=x&63,j=y&63, u=x>>>6,v=y>>>6, a=h.games[u],b=h.games[v],p=a[4][i],q=b[4][j];
        return (k===2?b[6][0]-a[6][0]||b[6][1]-a[6][1]||a[1]-b[1]:
          q[k?6:4]-p[k?6:4]||p[8]-q[8]||q[9]-p[9]||q[10]-p[10]) ||
          b[0]-a[0]||cmpId(h.ids[v],h.ids[u])||j-i;
      }));
      h.ranked=list.map(a=>Uint32Array.from(a));
    }
    h.filters=h.ranked.map((list,k)=>{
      const filter=new Uint8Array(list.length);
      for(let j=0;j<list.length;j++){
        const key=list[j], g=h.games[key>>>6], p=g?.[4][key&63], age=now-g?.[0];
        const rank=k===2?g?.[5]:p?.[2];
        if(!p || !(rank>=0 && rank<=45) || age<0) throw new Error('无效榜单索引');
        filter[j]=rank+64*((age>86400)+(age>604800)+(age>2592000));
      }
      return filter;
    });
  }
  function singleMatchRows(h,crafts,now,window,lo,hi,board,p) {
    if(!h.filters) indexHall(h,now);
    const code=board==='launches'?2:Number(board==='ai');
    const keys=h.ranked[code], filter=h.filters[code], found=new Uint32Array(h.limit);
    let total=0, page=Math.trunc(Number(p.page)||0);
    const [id,i]=String(p.focus||'').split('@');
    const target=id && h.byId.has(id)?h.byId.get(id)*64+Number(i):-1;
    for(let j=0;j<keys.length && total<h.limit;j++) {
      const f=filter[j], rank=f&63;
      if(f>>>6>window || rank<lo || rank>hi)continue;
      if(keys[j]===target) page=Math.floor(total/25);
      found[total++]=keys[j];
    }
    page=total?Math.max(0,Math.min(page,Math.floor((total-1)/25))):0;
    const rows=[];
    for(let j=page*25;j<Math.min(total,(page+1)*25);j++){
      const k=found[j];
      rows.push(hallRow(h,crafts,k>>>6,k&63,code===2));
    }
    return {rows,page,total};
  }

  function queryCombat(data,p={}) {
    if (!data) throw new Error('战绩快照尚未就绪');
    const era=String(p.era||'263'), board=p.board||'aircraft', missile=board==='missiles';
    const window=combatWindows.indexOf(p.window||'all'), lo=Number(p.lo??0), hi=Number(p.hi??45);
    const merge=String(p.merge)==='1', sort=p.sort||(missile?'kill':'kd'), robust=(p.style||'robust')==='robust';
    const minimum=p.minimum??'1', table=data.eras[era], crafts=data.crafts;
    if (!table || window<0 || !Number.isInteger(lo) || !Number.isInteger(hi) || lo<0 || hi>45 || lo>hi ||
        !['aircraft','missiles','players','pvp','ai','launches'].includes(board)) throw new Error('无效排行榜参数');
    if (!(missile?['hit','kill','n','hits','kills','launchKm','hitKm','travelKm','maxLaunchKm','maxTravelKm']:['kd','kr','pvp','wr','n','fire','evade','alive']).includes(sort))
      throw new Error('无效排序');
    checkCube(table,crafts);
    const room=zero(6), seat=zero(9), planes=new Map(), stats=new Map();
    const include=r=>r[0]<=window && r[1]>=lo && r[1]<=hi;
    let pending=0;
    for (const row of table.pending||[]) if (include(row)) pending+=row[2];
    const leaders=combatRecords(table,crafts,include,(window*64+lo)*64+hi);
    for (const r of table.rooms) if (include(r)) accumulate(room,r,2);
    for (const r of table.aircraft) if (include(r)) {
      accumulate(seat,r,3);
      if (board==='aircraft') accumulate(part(planes,r[2]*64+(merge?0:r[1]),9),r,3);
    }
    if (board==='ai' || board==='pvp' || board==='launches') {
      const slice=singleMatchRows(table.hall,crafts,data.asof,window,lo,hi,board,p);
      return {era,count:table.count,pending,asof:data.asof,room,seat,threshold:1,...slice,
              ...leaders};
    }
    if (board!=="players") for (const r of table.missiles[window]) {
      if (r[0]<lo || r[0]>hi) continue;
      if (!stats.has(r[2])) stats.set(r[2],[r[3],zero(12)]);
      accumulate(stats.get(r[2])[1],r,4);
    }
    let rows=[], peak=0;
    function append(id,v,rank=0,name='',cls='',detail=null) {
      peak=Math.max(peak,v[0]);
      const row={id,v,rank,name,cls,detail};
      if (missile) {
        row.best=leaders.by_missile[id]||[null,null];
        row.maxLaunchKm=row.best[0]?.launch_distance_km??null;
        row.maxTravelKm=row.best[1]?.missile_travel_km??null;
      }
      row.score=sort==='maxLaunchKm'||sort==='maxTravelKm'?row[sort]:combatScore(v,seat,sort,robust,missile);
      rows.push(row);
    }
    if (missile) {
      for (const [id,[cls,v]] of stats) append(id,v,0,'',cls);
    } else if (board==='aircraft') {
      for (const [code,v] of planes) append(crafts[Math.floor(code/64)],v,code%64);
    }
    let threshold,total,page;
    if (board==='players') {
      ({threshold,total,page,rows}=playerPage(table,seat,window,lo,hi,sort,robust,minimum,p));
    } else {
      threshold=minimum==='auto'?Math.min(missile?200:100,Math.max(1,Math.floor(peak/10))):Math.max(1,Number(minimum));
      rows=rows.filter(r=>r.v[0]>=threshold).sort((a,b)=>compareCombat(a,b,p.direction==='asc'));
      total=rows.length;
      page=Math.max(0,Math.min(+p.page||0,Math.floor((total-1)/25)));
      if (p.focus) {
        const at=rows.findIndex(r=>r.id+'@'+r.rank===p.focus);
        if (at>=0) page=Math.floor(at/25);
      }
      rows=rows.slice(page*25,(page+1)*25);
    }
    const peaks=board==='players'?null:breakdownMaxima(table,crafts,include,missile,merge);
    for (const row of rows) {
      const per=new Map();
      if (board==='players') {
        for (const r of row.detail) if (include(r)) accumulate(part(per,crafts[r[2]],9),r,3);
      } else {
        for (const r of table.missiles[window]) {
          if (r[0]<lo || r[0]>hi) continue;
          if (missile && r[2]===row.id) accumulate(part(per,crafts[r[1]],12),r,4);
          if (!missile && crafts[r[1]]===row.id && (merge || row.rank===r[0]))
            accumulate(part(per,r[2],12),r,4);
        }
      }
      delete row.detail;
      row.parts=[...per].sort((a,b)=>b[1][0]-a[1][0] || cmpId(a[0],b[0])).map(([k,v])=>board==='players'?[k,...v]:[k,...v,missile?row.cls:stats.get(k)[0]]);
      if (peaks) row.partMax=row.parts.map(([k])=>peaks.get(missile?k+'|0|'+row.id:row.id+'|'+row.rank+'|'+k)||[null,null]);
    }
    return {era,count:table.count,pending,asof:data.asof,room,seat,threshold,rows,page,total,
            ...leaders};
  }


  const playerFrame=24, playerChunk=7500000;
  function playerManifest(meta) {
    if(meta.combat_players===undefined) return [];
    const manifest=meta.combat_players;
    if(!meta.combat_bundle_file || !manifest || Object.keys(manifest).length!==2)
      throw new Error('玩家分片目录错误');
    const parts=[];
    for(const era of playerEras){
      const shards=manifest[era];
      if(!Array.isArray(shards) || !shards.length || shards.length>32) throw new Error('玩家分片数量错误');
      shards.forEach((item,i)=>{
        if(!Array.isArray(item) || item.length!==5) throw new Error('玩家分片目录损坏');
        const [file,packed,sig,size,sha]=item;
        if(file!=='combat_players_'+era+'_'+String(i).padStart(4,'0')+'.bin.gz' ||
           !Number.isInteger(packed) || packed<1 || packed>=8000000 ||
           !Number.isInteger(size) || size<playerFrame || size>playerFrame+playerChunk ||
           (i+1<shards.length && size!==playerFrame+playerChunk) ||
           ![sig,sha].every(s=>typeof s==='string' && /^[a-f0-9]{64}$/.test(s)))
          throw new Error('玩家分片名称或校验信息错误');
        parts.push(item);
      });
    }
    return parts;
  }

  function decodePlayerParts(combat,meta,buffers) {
    if(!Array.isArray(buffers) || !buffers.length || buffers.length!==playerManifest(meta).length)
      throw new Error('玩家分片不完整');
    let offset=0, total=0;
    for(const era of playerEras){
      const shards=meta.combat_players[era], table=combat.eras[era];
      const length=shards.reduce((n,part)=>n+part[3]-playerFrame,0);
      const body=new Uint8Array(length);
      let dictionary,position=0;
      for(let i=0;i<shards.length;i++){
        const buf=buffers[offset++];
        if(!buf || buf.byteLength!==shards[i][3]) throw new Error('玩家分片长度错误');
        const v=new DataView(buf);
        if(!i) dictionary=v.getUint32(16,true);
        if(v.getUint32(0)!==0x57545032 || v.getUint32(4,true)!==Number(era) ||
           v.getUint32(8,true)!==i || v.getUint32(12,true)!==shards.length ||
           v.getUint32(16,true)!==dictionary || v.getUint32(20,true)+dictionary!==length)
          throw new Error('玩家分片与当前版本不一致');
        body.set(new Uint8Array(buf,playerFrame),position);
        position+=buf.byteLength-playerFrame;
      }
      if(table.players!==undefined || position!==length) throw new Error('玩家字典重复或缺失');
      table.players=new TextDecoder('utf-8',{fatal:true}).decode(body.subarray(0,dictionary));
      total+=length-dictionary;
      decodePlayers(combat,body.subarray(dictionary),[era]);
    }
    if(total!==combat.playerBytes) throw new Error('玩家分片总长度错误');
  }

  function decodeCombat(buffer, meta, playerBuffers) {
    if (meta.combat_bundle_file!=='combat_bundle.bin.gz' || !buffer || buffer.byteLength<12 ||
        buffer.byteLength!==meta.combat_raw_bytes) throw new Error('战绩数据包长度不一致');
    const view=new DataView(buffer);
    const version=view.getUint32(4,true);
    if (view.getUint32(0)!==0x57545043 || ![1,2].includes(version)) throw new Error('战绩数据包版本无效');
    const end=12+view.getUint32(8,true);
    if (end>buffer.byteLength) throw new Error('战绩数据包目录超长');
    const combat=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(new Uint8Array(buffer,12,end-12)));
    if (combat.asof!==meta.combat_asof ||
        ['261','263'].some(era=>combat.eras[era].count!==meta.combat[era])) throw new Error('战绩数据包目录不一致');
    if(version===2){
      if(end!==buffer.byteLength) throw new Error('战绩数据包尾部错误');
      decodePlayerParts(combat,meta,playerBuffers);
    }else{
      if(meta.combat_players!==undefined || playerBuffers.length || combat.playerBytes!==buffer.byteLength-end)
        throw new Error('战绩数据包长度错误');
      decodePlayers(combat,new Uint8Array(buffer,end));
    }
    return combat;
  }

  function parseBundle(arrayBuffer, combatBuffer=null, playerBuffers=[]) {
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
    if (!M || pos + pad4(S) + (header.combat?.playerBytes || 0) !== arrayBuffer.byteLength || M !== meta.clean || S !== meta.seats ||
        !header.config.vehicles.length) throw new Error('快照长度或目录不一致');
    if (meta.combat_bundle_file) {
      if (header.combat) throw new Error('战绩数据包重复');
      header.combat=decodeCombat(combatBuffer,meta,playerBuffers);
    } else if (combatBuffer || playerBuffers.length || meta.combat_players!==undefined) throw new Error('多余的战绩数据包');
    else if (header.combat) decodePlayers(header.combat,new Uint8Array(arrayBuffer,pos+pad4(S)));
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
      combat: header.combat,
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
      if (mode === "combat") return queryCombat(this.data.combat,rawParams);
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

  async function verifyDigest(buffer,expected) {
    if(!globalThis.crypto?.subtle) throw new Error('当前环境无法安全校验数据分片');
    const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',buffer));
    if(Array.from(hash,v=>v.toString(16).padStart(2,'0')).join('')!==expected)
      throw new Error('数据包校验失败，请稍后重试');
  }
  async function decompressGzip(response,compressed=null) {
    const buf = await response.arrayBuffer();
    const bytes = new Uint8Array(buf);
    if (bytes.length >= 2 && bytes[0] === 0x1f && bytes[1] === 0x8b) {
      if(compressed) {
        if(buf.byteLength!==compressed[0]) throw new Error('压缩分片长度不一致');
        await verifyDigest(buf,compressed[1]);
      }
      if (typeof DecompressionStream === 'undefined') throw new Error('当前浏览器不支持 Gzip 解压，请升级浏览器');
      const ds = new DecompressionStream('gzip');
      const stream = new Blob([bytes]).stream().pipeThrough(ds);
      return await new Response(stream).arrayBuffer();
    }
    return buf;
  }

  // A Pages rebuild can briefly return a gateway error. Retry only the
  // idempotent snapshot reads, without replacing the last verified engine.
  async function readSnapshot(url, timeout, uncached = false) {
    for (let attempt=0;attempt<3;attempt++) {
      try {
        const init = globalThis.AbortSignal?.timeout ? {signal:AbortSignal.timeout(timeout)} : {};
        if (uncached) init.cache = 'no-store';
        const response = await fetch(uncached ? url+Date.now() : url, init);
        if (attempt===2 || ![502,503,504].includes(response.status)) return response;
        await response.body?.cancel();
      } catch (error) {
        if (attempt===2 || !['TimeoutError','TypeError'].includes(error.name)) throw error;
      }
      await new Promise(resolve=>setTimeout(resolve,300*(attempt+1)));
    }
  }

  async function fetchRemoteMeta() {
    const resp = await readSnapshot('./pages_meta.json?t=',10000,true);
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
      async function readPart(file, bytes, sha, compressed=null) {
        const response=await readSnapshot('./'+file+'?g='+encodeURIComponent(meta.generation),45000);
        if (!response.ok) throw new Error('云端数据包加载失败 ('+response.status+')');
        const raw=await decompressGzip(response,compressed);
        if (raw.byteLength!==bytes || !/^[a-f0-9]{64}$/.test(sha)) throw new Error('数据包长度或校验信息错误');
        if(meta.combat_players || globalThis.crypto?.subtle) await verifyDigest(raw,sha);
        return raw;
      }
      if (meta.bundle_file!=='pages_bundle.bin.gz' ||
          (meta.combat_bundle_file!=null && meta.combat_bundle_file!=='combat_bundle.bin.gz'))
        throw new Error('快照文件名无效');
      const parts=playerManifest(meta);
      const [rawBuf,combatBuf,...playerBuffers]=await Promise.all([
        readPart(meta.bundle_file,meta.raw_bytes,meta.raw_sha256),
        meta.combat_bundle_file?readPart(meta.combat_bundle_file,meta.combat_raw_bytes,meta.combat_raw_sha256):null,
        ...parts.map(([file,packed,sig,size,sha])=>readPart(file,size,sha,[packed,sig]))
      ]);
      const parsed=parseBundle(rawBuf,combatBuf,playerBuffers);
      if(JSON.stringify(meta.combat_players)!==JSON.stringify(parsed.config.meta.combat_players))
        throw new Error('玩家分片清单与当前版本不匹配');
      if(parsed.combat) for(const [era,table] of Object.entries(parsed.combat.eras))
        if(JSON.stringify(table.hall.shards)!==JSON.stringify(meta.combat_boards?.[era]))
          throw new Error('计分板清单与当前版本不匹配');
      if (meta.combat_raw_sha256!==parsed.config.meta.combat_raw_sha256)
        throw new Error('战绩索引和数据包版本不一致，请稍后重试');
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
    if (route === 'combat') return eng.query('combat', params);
    if (route === 'avoid') return eng.query('avoid', params);
    throw new Error('未知接口: ' + route);
  }

  return {parseBundle, isAirToAirMissile, combatScore, queryCombat, LocalEngine, isStaticMode, request, ensureBrowserEngine};
});
