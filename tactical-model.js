// WTM2. The cells are in texture row order, with game +Z at the top.
export const STRIDE=1040;
export const timeNames=['0:00–0:30','0:30–1:00','1:00–1:30','1:30–2:00','2:00–2:30','2:30–3:00','3:00–4:00','4:00–5:00','5:00–6:00','6:00–7:00','7:00–9:00','9:00+'];
export const viewTime=v=>v===-3?'全场总览':v===-2?'开局 0:00–2:30':v===-1?'中段 2:30–4:30':timeNames[v];
export function inTime(slice,v) {
  if(v===-3)return true;
  if(v===-2)return slice<5;
  if(v===-1)return slice>=5&&slice<8;
  return (slice>7?slice-1:slice)===v;
}
export function applies(group,opt) {
  if(group.scene!==opt.scene)return false;
  if(opt.br==='top'?group.br===0:opt.br!=='all'&&group.br!==Number(opt.br))return false;
  return opt.scope===4||(opt.scope===3?(opt.era==='2.61'?group.age===4:group.age<=3):group.age<=opt.scope);
}
export const uv=([x,z],[x0,z0,x1,z1])=>[(x-x0)/(x1-x0),(z1-z)/(z1-z0)];
export const xz=([u,v],[x0,z0,x1,z1])=>[x0+u*(x1-x0),z1-v*(z1-z0)];
export function parse(bytes) {
  if(bytes.length<8||String.fromCharCode(...bytes.subarray(0,4))!=='WTM2')throw Error('文件格式不匹配');
  let pos=8+new DataView(bytes.buffer,bytes.byteOffset).getUint32(4,true);
  if(pos>bytes.length||pos>4000000)throw Error('清单长度错误');
  const meta=JSON.parse(new TextDecoder().decode(bytes.subarray(8,pos)));
  if(![96,48,32,24,16,12,8,6,4,3,2,1].includes(meta.g)||meta.cuts.length!==13||!meta.layouts.length||meta.groups.length>400)throw Error('网格无效');
  function read(n,g,groups) {
    if(!Number.isInteger(n)||n<0||n>10000000||7*n>bytes.length-pos)throw Error('数据长度错误');
    const fields=[];
    for(let col=0;col<7;col++) {
      const a=new Int32Array(n);
      let prev=0;
      for(let i=0;i<n;i++) {
        let value=0,j=0,b;
        do {
          if(pos>=bytes.length||j>28)throw Error('数据不完整');
          b=bytes[pos++];value+=(b&127)*2**j;j+=7;
        }while(b&128);
        if(!col){
          prev+=value;
          if(prev>=groups*STRIDE*g*g||prev>2147483647)throw Error('索引越界');
          a[i]=prev;
        }else if(col===1)a[i]=value+1;
        else if(col===3||col===4)a[i]=value%2?-(value+1)/2:value/2;
        else a[i]=value;
      }
      fields.push(a);
    }
    // Sorted groups and layers allow a timeline step to visit just the selected spans.
    const offsets=new Uint32Array(groups*10+1);
    let j=0;
    for(let i=0;i<offsets.length;i++){
      while(j<n&&fields[0][j]<i*104*g*g)j++;
      offsets[i]=j;
    }
    return {g,fields,offsets};
  }
  const data=read(meta.n,meta.g,meta.groups.length);
  const focus=meta.focus?read(meta.focus,96,meta.layouts.length):null;
  if(pos!==bytes.length)throw Error('多余数据');
  return {meta,data,focus};
}
export async function unpack(response,spec) {
  if(!response.ok)throw Error('地图请求失败 '+response.status);
  const bytes=new Uint8Array(await response.arrayBuffer());
  const zipped=bytes[0]===31&&bytes[1]===139;
  const checked=zipped&&globalThis.crypto?.subtle;
  if(checked) {
    const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
    if(Array.from(hash,b=>b.toString(16).padStart(2,'0')).join('')!==spec.sha256)throw Error('地图与清单不同步，请刷新');
  }
  const raw=zipped?new Uint8Array(await new Response(new Blob([bytes]).stream()
    .pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()):bytes;
  return parse(raw);
}
export function selection(meta,opts){
  const groups=meta.groups.filter(g=>applies(g,opts));
  const sum=k=>Array.from({length:k==='sides'?2:8},(_,i)=>
    Array.from({length:k==='sides'?10:6},(_,j)=>groups.reduce((s,h)=>s+h[k][i][j],0)));
  const sides=sum('sides'),routes=sum('routes');
  return {groups,sides,routes,matches:sides[0][0],guided:groups.reduce((s,g)=>s+g.guided,0),excluded:groups.reduce((s,g)=>s+g.excluded,0)};
}
const kinds=[[],[0],[0],[1,2,3],[4,5,6,7],[8],[9],[0],[4,5,6,7],[0]];
export function cells(pack,opt) {
  const stats=selection(pack.meta,opt);
  const focusEligible=pack.focus&&[1,2,7].includes(opt.layer)&&opt.br==='top'&&opt.alt===-1&&opt.time===-2&&
    (opt.scope===3&&opt.era==='2.63'||opt.scope<3&&stats.groups.length===selection(pack.meta,{...opt,scope:3,era:'2.63'}).groups.length);
  const opening=Boolean(focusEligible);
  const {g,fields,offsets}=opening?pack.focus:pack.data;
  const slots=g*g;
  const [keys,nn,mm,xx,zz,hh,qq]=fields;
  const groups=opening?[opt.scene]:stats.groups.map(h=>h.i);
  const side=()=>({n:0,m:0,x:0,z:0,h:0,q:0});
  const points=new Array(slots);
  const totals=[side(),side()];
  const displayed=kinds[opt.layer].filter(k=>!(opt.layer===3&&opt.cls&&opt.cls!==k)&&!(opt.layer===4&&opt.cause&&opt.cause!==k));
  for(const group of groups)for(const kind of displayed){
    const index=group*10+kind;
    for(let j=offsets[index];j<offsets[index+1];j++){
      const k=keys[j], a=Math.floor(k/slots), t=a%2;
      if((opt.team&&opt.team!==t+1)||(opt.alt>=0&&((a>>1)&3)!==opt.alt)||!opening&&!inTime((a>>3)%13,opt.time))continue;
      const i=k%slots;
      const n=nn[j],m=mm[j],q=kind<4?n-qq[j]:qq[j],h=(hh[j]/1.5)**2;
      const w=kind===0?n*5:kind<=3?q*25:m;
      const c=(points[i]??=[side(),side()])[t];
      c.n+=n;c.m+=m;c.q+=q;c.h+=n*h;
      c.x+=xx[j]*w;c.z+=zz[j]*w;
      totals[t].n+=n;totals[t].m+=m;totals[t].q+=q;totals[t].h+=n*h;
    }
  }
  const combined=points.map(p=>p&&Object.fromEntries(Object.keys(p[0]).map(k=>[k,p[0][k]+p[1][k]])));
  const total=totals[0].n+totals[1].n;
  const eb=opt.layer===7?shrinkage(combined):null;
  return {g,points,totals,combined,total,eb,stats,opening:!!opening};
}
// Estimate beta-binomial prior concentration by factorial moments, using
// cells with at least two resolved observations. Use a weak prior if degenerate.
export function shrinkage(points){
  let w=0,n=0,pairs=0,both=0;
  for(const c of points)if(c){
    w+=c.m;n+=c.q;
    pairs+=c.q*(c.q-1);both+=c.m*(c.m-1);
  }
  const p=n?w/n:0;
  const variance=pairs?both/pairs-p*p:0;
  const prior=variance>0?Math.max(2,Math.min(200,p*(1-p)/variance-1)):30;
  const diff=c=>w&&n>w?(c.m/w-(c.q-c.m)/(n-w))*c.q/(c.q+prior):0;
  return {prior,diff,wins:w,losses:n-w};
}
export function compass(layout,t) {
  const start=team=>{
    const s=layout.spawn.find(a=>a[0]===team&&!a[5]);
    if(s)return s.slice(1,3);
    const f=layout.af.find(a=>a[0]===team);
    return f&&[(f[1]+f[3])/2,(f[2]+f[4])/2];
  };
  const a=start(t),b=start(3-t);
  if(!a||!b)return '未知';
  return ['东','东北','北','西北','西','西南','南','东南'][(Math.round(Math.atan2(a[1]-b[1],a[0]-b[0])*4/Math.PI)+8)%8];
}