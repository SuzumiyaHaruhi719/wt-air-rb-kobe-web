// Heat maps counted per player and match (WTP1). One player in one match is one vote.
// Format and counting rules: tactical/tools/people_compile.mjs.
export const ACTIONS=['climb','push','shoot','dodge','turnback','low','base','dead','other'];
export const KINDS=['where','height','shoot','hit','die','locked','survive','win','sidegap','ace'];
export const actionNames={climb:'爬升',push:'往前压',shoot:'开火',dodge:'躲导弹',turnback:'掉头',low:'贴地飞',base:'在机场',dead:'已阵亡',other:'横向机动'};

/** One downloaded pack. Planes stay bytes until a view asks for them. */
export function parse(bytes){
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  if(bytes.length<8||String.fromCharCode(...bytes.subarray(0,4))!=='WTP1')throw Error('文件格式不匹配');
  let pos=8+view.getUint32(4,true);
  if(pos>bytes.length||pos>4e6)throw Error('清单长度错误');
  const head=JSON.parse(new TextDecoder().decode(bytes.subarray(8,pos))),planes={};
  for(const p of head.planes){
    const size=p.g*p.g,len=size*p.n;
    if(!(p.g>0&&p.g<=256&&p.n>0&&p.n<=1000)||p.max.length!==p.n||pos+len>bytes.length)throw Error('数据不完整');
    const b=bytes.slice(pos,pos+len);pos+=len;
    if(p.mode===1)for(let i=size;i<len;i++)b[i]+=b[i-size];
    else if(p.mode===2)for(let i=0;i<len;i++){
      const j=i%size,x=j%p.g,l=x?b[i-1]:0,u=j>=p.g?b[i-p.g]:0,c=x&&j>=p.g?b[i-p.g-1]:0;
      b[i]+=Math.max(0,Math.min(255,l+u-c));
    }else if(p.mode)throw Error('未知编码');
    planes[p.name]={g:p.g,n:p.n,max:p.max,b,top:head.levels-1};
  }
  if(pos!==bytes.length)throw Error('多余数据');
  return {head,planes};
}
async function inflate(bytes){
  if(bytes[0]!==31||bytes[1]!==139)return bytes;
  return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
}
async function get(url,spec,fetcher){
  const r=await fetcher(url);
  if(!r.ok)throw Error('地图请求失败 '+r.status);
  const bytes=new Uint8Array(await r.arrayBuffer());
  if(spec?.sha256&&bytes[0]===31&&globalThis.crypto?.subtle){
    const h=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
    if(Array.from(h,b=>b.toString(16).padStart(2,'0')).join('')!==spec.sha256)throw Error('地图与清单不同步，请刷新');
  }
  return parse(await inflate(bytes));
}
/** Weighted sum of planes on their own grid. list: [plane, weight] */
function gather(p,list,out=new Float32Array(p.g*p.g)){
  const {b,top}=p,n=p.g*p.g;
  for(const [i,w] of list){
    const k=w*p.max[i]/(top*top);if(!k)continue;
    for(let j=0,o=i*n;j<n;j++,o++){const v=b[o];if(v)out[j]+=k*v*v;}
  }
  return out;
}
const ramps=new Map();
/** Bilinear resize. keep: the total of the map stays the same (shares); otherwise the values do. */
function resize(a,g,size,keep=true){
  if(g===size)return a;
  const id=g+'/'+size;
  if(!ramps.has(id))ramps.set(id,Array.from({length:size},(_,x)=>{const u=Math.max(0,Math.min(g-1,(x+.5)*g/size-.5)),i=Math.floor(u);return [i,Math.min(g-1,i+1),u-i];}));
  const r=ramps.get(id),f=keep?(g/size)**2:1,out=new Float32Array(size*size),row=new Float32Array(g);let i=0;
  for(const [y0,y1,v] of r){
    for(let x=0;x<g;x++)row[x]=f*((1-v)*a[y0*g+x]+v*a[y1*g+x]);
    for(const [x0,x1,u] of r)out[i++]=(1-u)*row[x0]+u*row[x1];
  }
  return out;
}
const total=a=>{let s=0;for(const v of a)s+=v;return s;};
const scale=(a,k)=>{for(let i=0;i<a.length;i++)a[i]*=k;return a;};

export async function loadPeople(mapId,{base='',fetcher=(...a)=>fetch(...a),manifest}={}){
  if(!manifest){
    const r=await fetcher(base+'tactical-people.json');
    if(!r.ok)throw Error('没有按玩家统计的数据');
    manifest=await r.json();
  }
  const level=manifest.maps?.find(m=>m.id===mapId);
  if(manifest.format!=='WTP1'||!level)throw Error('没有这张地图的数据');
  const packs=new Map(),pending=new Map(),keyOf=o=>[o.layout??0,o.band??level.default.band,o.window??level.default.window].join('/');
  const find=key=>{const s=level.sets.find(s=>[s.layout,s.band,s.window].join('/')===key);if(!s)throw Error('没有这个组合的数据');return s;};
  const fetchPart=(key,part)=>{
    const id=key+'#'+part,spec=find(key)[part];
    if(packs.has(id))return Promise.resolve(packs.get(id));
    if(!pending.has(id))pending.set(id,get(base+spec.file,spec,fetcher).then(p=>{packs.set(id,p);return p;}).finally(()=>pending.delete(id)));
    return pending.get(id);
  };
  const need=(o,part='main')=>{const p=packs.get(keyOf(o)+'#'+part);if(!p)throw Error('数据还没载入，先 await P.ensure(…)');return p;};
  await fetchPart(keyOf({}),'main');
  const {grid,times,bins}=manifest,T=times.length,C=bins.length;
  const sides=s=>s==null||s===0||s==='both'||s==='all'?[0,1]:s===1||s==='blue'?[0]:s===2||s==='red'?[1]:[0,1];
  const range=t=>{const [a,b]=Array.isArray(t)?t:t==null||t<0?[0,T-1]:[t,t];return [Math.max(0,Math.min(a,b)),Math.min(T-1,Math.max(a,b))];};
  // A time step that covers half of a 30 s bin takes half of its events.
  const binWeights=t=>{const [a,b]=range(t),out=[];bins.forEach(([x,y],i)=>{const n=Math.min(b,y)-Math.max(a,x)+1;if(n>0)out.push([i,n/(y-x+1)]);});return out;};
  const span=t=>Math.min(times[t].to,times[t].from+120)-times[t].from;
  const share=(f,d,t)=>f.alive[d*T+t]*span(t);
  const weights=(f,side,time)=>{                     // planes of "where": weight = players alive x seconds
    const [a,b]=range(time),out=[];let s=0;
    for(const d of sides(side))for(let t=a;t<=b;t++){const w=share(f,d,t);if(w){out.push([d*T+t,w]);s+=w;}}
    return out.map(([i,w])=>[i,w/s]);
  };
  const persons=(f,side)=>sides(side).map(d=>[d,f.persons[d]]);
  const P={
    id:mapId,label:level.label,asof:manifest.asof,seats:level.seats,matches:level.matches,
    bands:level.bands,windows:level.windows,layouts:level.layouts,default:level.default,
    times,grid,bounds:level.bounds,altitudes:manifest.altitudes,rules:manifest.rules,
    /** Loads another band, window or layout (and the altitude split when alt is given). */
    async ensure(o={}){const key=keyOf(o);await Promise.all([fetchPart(key,'main'),o.alt!=null&&o.alt>=0?fetchPart(key,'alt'):0]);return P;},
    has(o={}){const k=keyOf(o);return packs.has(k+'#main')&&(o.alt==null||o.alt<0||packs.has(k+'#alt'));},
    heat({kind='where',time,side,band,window,layout,alt,parts}={}){
      const o={band,window,layout},pack=need(o),f=pack.head.facts,pl=pack.planes,N=grid*grid;
      let out=new Float32Array(N),weight=null;
      const bw=binWeights(time),pick=(ds,w=()=>1)=>ds.flatMap(d=>bw.map(([c,k])=>[d*C+c,k*w(d,c)]));
      const sum=(name,w,ds=sides(side))=>resize(gather(pl[name],pick(ds,w)),pl[name].g,grid);
      const present=(d,c)=>{let live=0;for(let t=bins[c][0];t<=bins[c][1];t++)live+=share(f,d,t);return live;};
      const altitude=(name,a)=>{
        if(alt==null||alt<0)return a;
        const q=need(o,'alt').planes['alt-'+name],z=n=>pick(sides(side)).map(([i,k])=>[i*4+n,k]);
        const part=resize(gather(q,z(alt)),q.g,grid),every=resize(gather(q,[0,1,2,3].flatMap(z)),q.g,grid);
        const s=total(every),mean=s?total(part)/s:0,eps=s/N*.02;   // cells without own data take the map average
        for(let i=0;i<N;i++)a[i]=s?a[i]*(part[i]+eps*mean)/(every[i]+eps):0;
        return a;
      };
      if(kind==='where'){
        gather(pl.where,weights(f,side,time),out);
        const s=total(out);if(s)scale(out,1/s);
        altitude('where',out);
        if(alt>=0&&!parts){const z=total(out);if(z)scale(out,1/z);}   // parts: the four bands add up to the whole
      }else if(kind==='height'){
        const g=pl.height.g,w=new Float32Array(g*g),v=new Float32Array(g*g);
        for(const [i,k] of pick(sides(side),present)){
          const a=gather(pl.heightW,[[i,k]]),b=gather(pl.height,[[i,1]]);
          for(let j=0;j<w.length;j++){w[j]+=a[j];v[j]+=a[j]*b[j];}
        }
        weight=resize(w,g,grid);out=resize(v,g,grid);
        for(let i=0;i<N;i++)out[i]=weight[i]>0?out[i]/weight[i]:0;
        const s=total(weight);if(s)scale(weight,1/s);
      }else if(kind==='shoot'||kind==='die'||kind==='locked'){
        const all=persons(f,side).reduce((s,[,n])=>s+n,0)||1;
        out=altitude(kind,sum(kind,d=>f.persons[d]/all));
      }else if(kind==='hit'||kind==='survive'){
        const [n,d]=kind==='hit'?['hitN','hitD']:['liveN','liveD'],a=sum(n);weight=sum(d);
        const p=total(weight)?total(a)/total(weight):0,prior=.5;   // half an attempt of the map average steadies thin cells
        for(let i=0;i<N;i++)out[i]=Math.max(0,Math.min(1,(a[i]+prior*p*.25)/(weight[i]+prior*.25)));   // bytes round apart
      }else if(kind==='win'){
        // Winners against losers of the same spawn side, so a stronger side does not colour the map.
        const a=sum('won',present),b=sum('lost',present);
        const s=total(a)||1,z=total(b)||1;weight=new Float32Array(N);
        for(let i=0;i<N;i++){const x=a[i]/s,y=b[i]/z;weight[i]=(x+y)/2;out[i]=(x-y)/(x+y+.5/N);}
      }else if(kind==='sidegap'){
        // Risk of being shot down here, per player present: positive = the first side (blue) is better off.
        const risk=[0,1].map(d=>{
          const dead=sum('die',()=>f.persons[d],[d]),there=sum('heightW',present,[d]);
          return [dead,there,total(dead)/(total(there)||1)];
        });
        const mean=(risk[0][2]+risk[1][2])/2,most=Math.max(...risk[0][1],...risk[1][1])*.02||1;weight=new Float32Array(N);
        for(let i=0;i<N;i++){
          const [b,r]=risk.map(([x,y])=>(x[i]+mean*most)/(y[i]+most));
          out[i]=r+b>0?(r-b)/(r+b):0;weight[i]=Math.min(1,(risk[0][1][i]+risk[1][1][i])/(most*50));
        }
      }else if(kind==='ace'){
        out=sum('ace',present);
        const s=total(out);if(s)scale(out,1/s);
      }else throw Error('未知的图 '+kind);
      out.weight=weight;
      return out;
    },
    actions({time,side,band,window,layout}={}){
      const f=need({band,window,layout}).head.facts,[a,b]=range(time),v=Array(9).fill(0);let s=0;
      for(const d of sides(side))for(let t=a;t<=b;t++){const w=f.all[d*T+t]*span(t);s+=w;f.act[d*T+t].forEach((x,i)=>{v[i]+=w*x;});}
      const z=total(v)||1;
      return Object.fromEntries(ACTIONS.map((k,i)=>[k,s?v[i]/z:0]));
    },
    /** Mean direction per cell (x right, y down) and agreement 0..1, on a coarser grid. */
    flow({time,side,band,window,layout}={}){
      const {planes:pl,head}=need({band,window,layout}),f=head.facts,g=pl.dir.g,N=g*g,x=new Float32Array(N),y=new Float32Array(N),w=new Float32Array(N);
      for(const d of sides(side))for(const [c,k] of binWeights(time)){
        const i=d*C+c,q=(p,j)=>p.max[i]*(p.b[i*N+j]/p.top)**2;let live=0;
        for(let t=bins[c][0];t<=bins[c][1];t++)live+=share(f,d,t);
        const here=resize(gather(pl.heightW,[[i,k*live]]),pl.heightW.g,g);
        for(let j=0;j<N;j++){const a=(q(pl.dir,j)*2-1)*Math.PI,m=q(pl.con,j)*here[j];x[j]+=m*Math.cos(a);y[j]+=m*Math.sin(a);w[j]+=here[j];}
      }
      const s=total(w)||1,strength=new Float32Array(N);
      for(let j=0;j<N;j++){const m=Math.hypot(x[j],y[j]);strength[j]=w[j]?Math.min(1,m/w[j]):0;if(m){x[j]/=m;y[j]/=m;}w[j]/=s;}
      return {g,x,y,strength,weight:w};
    },
    /** Counts, [value, low, high] rates with 95 % ranges (matches are the units) for a selection.
     *  shoot/die/locked/struck: share of players; hit: hits per missile; survive: alive 15 s after a countermeasure. */
    facts({time,side,band,window,layout}={}){
      const pack=need({band,window,layout}),h=pack.head,f=h.facts,[a,b]=range(time),act=ACTIONS.map(()=>[0,0]);let s=0,most=0;
      const parts=binWeights(time),ds=sides(side),seats=ds.reduce((n,d)=>n+f.persons[d],0);
      for(let t=a;t<=b;t++)most=Math.max(most,ds.reduce((n,d)=>n+f.alive[d*T+t],0));
      for(const d of ds)for(let t=a;t<=b;t++){
        const w=f.all[d*T+t]*span(t);s+=w;f.ci.act[(d*T+t)*9]&&ACTIONS.forEach((_,i)=>{const r=f.ci.act[(d*T+t)*9+i];act[i][0]+=w*r[0];act[i][1]+=w*r[1];});
      }
      const counts={shoot:0,die:0,locked:0,tries:0,hit:0,saved:0},rates={};
      for(const d of ds)for(const [c,p] of parts){const e=f.ev[d*C+c];Object.keys(counts).forEach((k,i)=>{counts[k]+=p*e[4+i];});}
      for(const k in counts)counts[k]=Math.round(counts[k]);
      // Share of players who did it at least once in the 30 s bins touched by the selection.
      const x=parts[0][0],y=parts.at(-1)[0],per=C*(C+1)/2,at=x*C-x*(x-1)/2+y-x;
      ['shoot','die','locked','struck'].forEach((k,q)=>{
        let v=0,e=0;for(const d of ds){const i=2*((d*4+q)*per+at),w=f.persons[d]/(seats||1);v+=w*f.ever[i]/1e4;e+=w*f.ever[i+1]/1e4;}
        rates[k]=[v,Math.max(0,v-e),Math.min(1,v+e)];
      });
      ['hit','survive'].forEach((k,q)=>{
        let v=0,lo=0,hi=0,n=0;
        for(const d of ds)for(const [c,p] of parts){const e=f.ev[d*C+c],r=f.ci.ev[d*C+c][q],w=p*e[2+q];v+=w*e[q];lo+=w*r[0];hi+=w*r[1];n+=w;}
        rates[k]=n?[v/n,lo/n,hi/n]:[0,0,0];
      });
      return {seats,matches:h.matches,alive:most,events:counts,rates,
        actions:Object.fromEntries(ACTIONS.map((k,i)=>[k,s?act[i].map(x=>x/s):[0,0]]))};
    },
  };
  return P;
}
