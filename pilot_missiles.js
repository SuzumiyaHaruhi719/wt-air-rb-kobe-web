// Refit each pilot's own cumulative window. Unknown groups retain their
// measured totals and use launch counts only for the conditional mixture.
export function missileCube(groups, signatures, filter) {
  const known=new Map(),fallbackKnown=new Map(),pending=[],totals=new Map();
  const add=(a,b)=>b.forEach((v,j)=>a[j]+=v);
  const bucket=(band,rank,cid,mid,cls)=>{
    const key=[band,rank,cid,mid,cls].join('|');
    if(!totals.has(key)) totals.set(key,{band,rank,cid,mid,cls,v:Array(10).fill(0)});
    return totals.get(key).v;
  };
  for(const [band,rank,cid,kind,...v] of groups) {
    const [sig,mid,options,cls]=signatures[kind],era=band>>2;
    const key=[era,rank,cid,sig].join('|');
    if(mid) {
      if(!fallbackKnown.has(key)) fallbackKnown.set(key,new Map());
      const fb=fallbackKnown.get(key);
      fb.set(mid,(fb.get(mid)||0)+v[0]);
    }
    if(!filter(band,rank)) continue;
    if(mid) {
      if(!known.has(key)) known.set(key,new Map());
      const counts=known.get(key);
      counts.set(mid,(counts.get(mid)||0)+v[0]);
      add(bucket(era,rank,cid,mid,cls),[...v.slice(0,3),v[0],...v.slice(3)]);
    } else pending.push({key,era,rank,cid,cls,options,v});
  }
  for(const {key,era,rank,cid,cls,options,v} of pending) {
    const counts=known.get(key)||fallbackKnown.get(key)||new Map();
    const ids=[...new Set(options.length?options:counts.keys())].sort();
    if(!ids.length) throw Error('缺少该载机的空空导弹证据');
    const weights=ids.map(mid=>(counts.get(mid)||0)+.5);
    const sum=weights.reduce((x,y)=>x+y,0),remaining=v.slice();
    ids.forEach((mid,i)=>{
      const part=i===ids.length-1?remaining:v.map(x=>x*weights[i]/sum);
      add(bucket(era,rank,cid,mid,cls),[...part.slice(0,3),0,...part.slice(3)]);
      part.forEach((x,j)=>remaining[j]-=x);
    });
  }
  // Hamilton apportionment for nonlethal hits, then misses. Keep the
  // original posterior mass for rate and Wilson calculations.
  const buckets=new Map();
  for(const r of totals.values()) {
    const key=[r.band,r.rank,r.cid,r.cls].join('|');
    if(!buckets.has(key)) buckets.set(key,[]);
    buckets.get(key).push(r);
    r.v.push(r.v[0],r.v[1]);
  }
  for(const rows of buckets.values()) {
    for(const col of [1,0]) {
      let sum=0,left=0;
      const fractions=rows.map(({v,mid})=>{
        const count=Math.max(0,col?v[11]-v[2]:v[10]-v[11]);
        const floor=Math.floor(count+1e-9);
        v[col]=v[col+1]+floor;
        sum+=count;left-=floor;
        return {mid,v,remainder:Math.round((count-floor)*1e10)};
      });
      left+=Math.round(sum);
      if(left<0||left>rows.length||Math.abs(sum-Math.round(sum))>1e-6) throw Error('导弹计数无法守恒');
      fractions.sort((a,b)=>b.remainder-a.remainder||(a.mid<b.mid?-1:a.mid>b.mid?1:0));
      for(let i=0;i<left;i++) fractions[i].v[col]++;
    }
  }
  return [...totals.values()];
}

export function arsenal(history, catalog, filter) {
  const items=new Map(),planes=new Map();
  const slot=(map,id)=>{
    if(!map.has(id)) map.set(id,{id,v:Array(12).fill(0),best:[null,null],masses:new Map(),parts:new Map()});
    return map.get(id);
  };
  const both=(mid,cid)=>{
    const missile=slot(items,mid),carrier=slot(missile.parts,cid);
    if(!planes.has(cid)) planes.set(cid,new Map());
    planes.get(cid).set(mid,carrier);
    return [missile,carrier];
  };
  for(const {mid,cid,v,cls} of missileCube(history.ammo,catalog.signatures,filter)) {
    for(const item of both(mid,cid)) {
      item.mid=mid;
      item.cid=cid;
      v.forEach((x,j)=>item.v[j]+=x);
      const weights=item.masses;
      const guide=catalog.guidance?.[mid]||cls;
      weights.set(guide,(weights.get(guide)||0)+v[10]);
      if((weights.get(item.cls)||0)<weights.get(guide)) item.cls=guide;
    }
  }
  for(const [band,rank,cid,code,game,victim,vcid,vrank,launch,travel,flight] of history.records) {
    const mid=catalog.weapons[code];
    if(!filter(band,rank)||!items.has(mid)||!items.get(mid).parts.has(cid)) continue;
    const record={mid,cid,rank,game,victim,vcid,vrank,launch,travel,flight};
    for(const item of both(mid,cid)) {
      if(!item.best[0]||item.best[0].launch<launch) item.best[0]=record;
      if(!item.best[1]||item.best[1].travel<travel) item.best[1]=record;
    }
  }
  return {items,planes};
}
