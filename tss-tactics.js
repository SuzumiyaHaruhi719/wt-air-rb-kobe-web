// How a TSS game was flown: replay → 1 Hz tracks → numbers per pilot and per team → hidden Markov states.
// ES module. In a page it is started as a module worker (see bottom); the offline run in hmm-lab-tss imports
// the same functions, so the states on the page and in the snapshot cannot drift apart. Nothing is uploaded.
export const PF=['speed','climb','alt','turn','enemy','nose','msl','own','dalt'];
export const TF=['alive','gap','altSpread','depth','width','range','push','pushSpread','firing','defend','focus','altAdv','pincer'];
const M=111320; // metres per degree of latitude; longitude is scaled by cos(reference latitude)
const lg=(v,lo)=>Math.log10(Math.max(lo,v)),cl=(v,a,b)=>v<a?a:v>b?b:v;
const unesc=s=>s.replace(/\\(.)/g,'$1');

// board: [[player_key, nick, …]] of the game. Pilots are matched by the nickname inside this one replay only.
export function parse(buf,board){
  const n=buf.length,objs=new Map(),air=[],msl=[],deaths=[],zones=[];
  const latin=new TextDecoder('latin1'),utf=new TextDecoder();
  const text=(a,b)=>latin.decode(buf.subarray(a,b)),wide=(a,b)=>utf.decode(buf.subarray(a,b));
  const byNick=new Map(board.map((p,k)=>[p[1],k]));
  const field=(s,k)=>{const m=new RegExp(','+k+'=((?:\\\\.|[^,\\\\])*)').exec(s);return m&&unesc(m[1]);};
  let i=0,t=0,next=0,lat0=0,kx=M;
  const snap=()=>{for(const o of objs.values()){
    if(o.x===undefined||o.skip)continue;
    if(o.a){if(o.dead)continue;if(o.t0<0)o.t0=t;o.tr.push(Math.round(o.x),Math.round(o.y),Math.round(o.z));o.sel.push(o.sen||o.foc||0);}
    else if(o.m)o.tr.push(Math.round(o.x),Math.round(o.y),Math.round(o.z));
  }};
  while(i<n){
    let e=buf.indexOf(10,i);if(e<0)e=n;
    const c=buf[i];
    if(c===35){t=parseFloat(text(i+1,e));while(t>=next){snap();next+=1;}}
    else if(c===45){
      const id=parseInt(text(i+1,e),16),o=objs.get(id);
      if(o){if(o.m&&!o.tr.length&&o.x!==undefined)o.tr.push(Math.round(o.x),Math.round(o.y),Math.round(o.z));objs.delete(id);}
    }else if(e-i>3){
      let id=0,p=i;
      for(;p<e&&buf[p]!==44;p++){const h=buf[p];id=id*16+(h<58?h-48:(h|32)-87);}
      if(id===0){
        const s=wide(i,e);let m;
        if((m=/ReferenceLatitude=([-\d.]+)/.exec(s))){lat0=+m[1];kx=M*Math.cos(lat0*Math.PI/180);}
        else if((m=/Event=Destroyed\|([0-9a-f]+)/.exec(s))){const o=objs.get(parseInt(m[1],16));if(o&&o.a&&!o.dead){o.dead=true;deaths.push([Math.round(t),o.n,o.by??-1]);}}
        else if((m=/Event=Message\|([0-9a-f]+)\|Destroyed by (.*?) \(/.exec(s))){const o=objs.get(parseInt(m[1],16));if(o&&o.a)o.by=byNick.get(unesc(m[2]))??-1;}
      }else{
        let o=objs.get(id);
        if(!o){
          const s=wide(i,e),type=field(s,'Type')||'';o={id};
          if(/Air\+(FixedWing|Rotorcraft)/.test(type)){
            const who=field(s,'Pilot');
            if(who&&byNick.has(who)){o.a=true;o.n=byNick.get(who);o.t0=-1;o.tr=[];o.sel=[];o.name=field(s,'Name');air.push(o);}else o.skip=true;
          }else if(/Weapon\+Missile/.test(type)){
            o.m=true;o.par=parseInt(field(s,'Parent'),16);o.name=field(s,'Name');o.t0=Math.round(t*10)/10;o.tr=[];
            const l=objs.get(o.par);o.f0=l&&l.a?(l.sen||l.foc||0):0;msl.push(o);
          }else{
            if(/Capture zone/.test(s)){const q=field(s,'T').split('|');zones.push([Math.round(q[0]*kx),Math.round(q[1]*M),+(field(s,'Radius')||0)]);}
            o.skip=true;
          }
          objs.set(id,o);
        }
        if(!o.skip){
          const s=text(p,Math.min(e,p+700)),T=/,T=([^,]*)/.exec(s);
          if(T){const q=T[1].split('|');if(q[0])o.x=+q[0]*kx;if(q[1])o.y=+q[1]*M;if(q[2])o.z=+q[2];}
          let m;
          if(o.a){
            if((m=/,LockedTarget=([0-9a-f]+)/.exec(s)))o.sen=parseInt(m[1],16)||0;
            if(s.includes('LockedTargetMode=0'))o.sen=0;
            if((m=/,FocusedTarget=([0-9a-f]+)/.exec(s)))o.foc=parseInt(m[1],16)||0;
          }else if((m=/,LockedTarget=([0-9a-f]+)/.exec(s)))o.lt=parseInt(m[1],16);
        }
      }
    }
    i=e+1;
  }
  const num=new Map(air.map(o=>[o.id,o.n])),who=v=>v&&num.has(v)?num.get(v):-1;
  return {lat:lat0,dur:Math.round(t),zones,deaths,
    air:air.filter(o=>o.tr.length>=3).map(o=>({n:o.n,name:o.name,t0:Math.ceil(o.t0),tr:o.tr,f:o.sel.map(who)})),
    msl:msl.map(o=>({p:who(o.par),name:o.name,t0:o.t0,s:Math.ceil(o.t0),lt:who(o.lt),f0:who(o.f0),tr:o.tr}))};
}

// side: board index → 1 | 2. T: team size. Rows are null while a pilot is on the ground.
export function rows(raw,side,T){
  const dur=raw.dur,A=raw.air.map(a=>({n:a.n,s:side[a.n],t0:a.t0,len:a.tr.length/3,tr:a.tr}));
  for(const a of A){
    a.st=new Array(a.len).fill(null);
    for(let k=1;k<a.len-1;k++){
      const p=3*k,q=a.tr,v=[(q[p+3]-q[p-3])/2,(q[p+4]-q[p-2])/2,(q[p+5]-q[p-1])/2],sp=Math.hypot(v[0],v[1],v[2]);
      const u=[q[p]-q[p-3],q[p+1]-q[p-2],q[p+2]-q[p-1]],w=[q[p+3]-q[p],q[p+4]-q[p+1],q[p+5]-q[p+2]];
      const c=(u[0]*w[0]+u[1]*w[1]+u[2]*w[2])/(Math.hypot(...u)*Math.hypot(...w)||1);
      a.st[k]={x:q[p],y:q[p+1],z:q[p+2],v,sp,g:Math.min(12,Math.acos(cl(c,-1,1))*sp/9.81)};
    }
  }
  const at=(a,t)=>{const k=t-a.t0;return k<0||k>=a.len?null:k;};
  // Who a missile went for: the enemy it came closest to (within 3 km), else what the launcher had selected.
  const ms0=raw.msl.filter(m=>m.p>=0&&m.tr.length).map(m=>{
    const s=side[m.p],len=m.tr.length/3;let tgt=m.lt>=0?m.lt:-1;
    if(tgt<0){
      let b=3000;
      for(const a of A)if(a.s!==s)for(let k=0;k<len;k++){
        const j=at(a,m.s+k);if(j===null)continue;
        const d=Math.hypot(a.tr[3*j]-m.tr[3*k],a.tr[3*j+1]-m.tr[3*k+1],a.tr[3*j+2]-m.tr[3*k+2]);
        if(d<b){b=d;tgt=a.n;}
      }
    }
    if(tgt<0&&m.f0>=0&&side[m.f0]!==s)tgt=m.f0;
    return {p:m.p,s,s0:m.s,n:len,tr:m.tr,tgt,t0:m.t0,name:m.name};
  });
  const P=A.map(a=>({n:a.n,s:a.s,t0:-1,rows:[]})),team=[1,2].map(s=>({s,t0:-1,rows:[]}));
  for(let t=1;t<dur;t++){
    const now=[];
    A.forEach((a,i)=>{const s=a.st[t-a.t0];if(s)now.push({i,n:a.n,s:a.s,...s});});
    const fly=now.filter(a=>a.sp>40&&a.sp<1500),ms=[];
    for(const m of ms0)if(t>=m.s0&&t<m.s0+m.n){const k=t-m.s0,j=Math.max(0,k-1);ms.push({p:m.p,s:m.s,tgt:m.tgt,x:m.tr[3*k],y:m.tr[3*k+1],z:m.tr[3*k+2],px:m.tr[3*j],py:m.tr[3*j+1],pz:m.tr[3*j+2],first:k===0});}
    for(const a of fly){
      let de=80000,nose=0,e0=null,dm=40000,own=0;
      for(const b of now)if(b.s!==a.s){
        const d=Math.hypot(b.x-a.x,b.y-a.y,b.z-a.z);
        if(d<de){de=d;e0=b;nose=((b.x-a.x)*a.v[0]+(b.y-a.y)*a.v[1]+(b.z-a.z)*a.v[2])/(d*a.sp||1);}
      }
      for(const m of ms){
        if(m.s===a.s){if(m.p===a.n)own++;continue;}
        const d=Math.hypot(m.x-a.x,m.y-a.y,m.z-a.z);if(d>=dm)continue;
        const d0=Math.hypot(m.px-a.x+a.v[0],m.py-a.y+a.v[1],m.pz-a.z+a.v[2]);
        if(m.first?m.tgt===a.n:d0>d+150)dm=d;
      }
      a.own=own;a.dm=dm;a.e0=e0;
      const R=P[a.i];if(R.t0<0)R.t0=t;while(R.rows.length<t-R.t0)R.rows.push(null);
      R.rows.push([a.sp/300,a.v[2]/100,a.z/1000,a.g,lg(de,300),nose,lg(dm,200),Math.min(4,own),e0?cl((a.z-e0.z)/1000,-6,6):0]);
    }
    for(const s of [1,2]){
      const me=fly.filter(a=>a.s===s),en=now.filter(a=>a.s!==s),k=me.length;
      if(!k||!en.length)continue;
      const mid=q=>{let x=0,y=0,z=0;for(const a of q){x+=a.x;y+=a.y;z+=a.z;}return [x/q.length,y/q.length,z/q.length];};
      const C=mid(me),E=mid(en),R=Math.hypot(E[0]-C[0],E[1]-C[1]),ux=(E[0]-C[0])/(R||1),uy=(E[1]-C[1])/(R||1);
      let gap=0,np=0,ne=en[0],nd=1e9,pin=0;
      for(const e of en){const d=Math.hypot(e.x-C[0],e.y-C[1]);if(d<nd){nd=d;ne=e;}}
      for(let i=0;i<k;i++)for(let j=i+1;j<k;j++){
        const a=me[i],b=me[j];gap+=Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);np++;
        const u=[a.x-ne.x,a.y-ne.y],w=[b.x-ne.x,b.y-ne.y];
        pin=Math.max(pin,Math.acos(cl((u[0]*w[0]+u[1]*w[1])/(Math.hypot(...u)*Math.hypot(...w)||1),-1,1))*180/Math.PI);
      }
      const span=q=>Math.max(...q)-Math.min(...q);
      const depth=me.map(a=>(a.x-C[0])*ux+(a.y-C[1])*uy),width=me.map(a=>-(a.x-C[0])*uy+(a.y-C[1])*ux);
      const push=me.map(a=>{const e=a.e0||en[0],x=e.x-a.x,y=e.y-a.y,z=e.z-a.z;return (a.v[0]*x+a.v[1]*y+a.v[2]*z)/(Math.hypot(x,y,z)||1)/300;});
      const on=new Map();let focus=0;
      for(const m of ms)if(m.s===s&&m.tgt>=0){if(!on.has(m.tgt))on.set(m.tgt,m.p);else if(on.get(m.tgt)!==m.p)focus=1;}
      const Q=team[s-1];if(Q.t0<0)Q.t0=t;while(Q.rows.length<t-Q.t0)Q.rows.push(null);
      Q.rows.push([k/T,np?lg(gap/np,300):0,span(me.map(a=>a.z))/1000,span(depth)/1000,span(width)/1000,lg(R,300),
        push.reduce((x,y)=>x+y,0)/k,span(push),me.filter(a=>a.own).length/k,me.filter(a=>a.dm<15000).length/k,focus,cl((C[2]-E[2])/1000,-6,6),pin/180]);
    }
  }
  return {P:P.filter(p=>p.rows.length>=20),team:team.filter(q=>q.rows.length>=20),launch:ms0.map(m=>[Math.round(m.t0),m.p,m.tgt])};
}

// model: {cols, mu, sd, m:{pi, A, mu, v}} from the lab; cols are the row numbers the model reads. Returns one state per row, -1 on the ground.
export function decode(list,model){
  const {cols,mu,sd,m}=model,K=m.pi.length,D=mu.length,out=new Array(list.length).fill(-1);
  const c=m.v.map(v=>v.reduce((s,x)=>s-.5*Math.log(2*Math.PI*x),0)),lA=m.A.map(r=>r.map(Math.log));
  const emit=(r,e)=>{for(let k=0;k<K;k++){let l=c[k];for(let d=0;d<D;d++){const x=cl((r[cols[d]]-mu[d])/sd[d],-5,5)-m.mu[k][d];l-=x*x/(2*m.v[k][d]);}e[k]=l;}return e;};
  for(let a=0;a<list.length;){
    if(!list[a]){a++;continue;}
    let b=a;while(b<list.length&&list[b])b++;
    let p=emit(list[a],Array(K)).map((v,k)=>v+Math.log(m.pi[k]));const back=[],e=Array(K);
    for(let t=a+1;t<b;t++){
      emit(list[t],e);const q=Array(K),w=Array(K);
      for(let j=0;j<K;j++){let best=-Infinity;for(let i=0;i<K;i++){const v=p[i]+lA[i][j];if(v>best){best=v;w[j]=i;}}q[j]=best+e[j];}
      back.push(w);p=q;
    }
    let s=p.indexOf(Math.max(...p));
    for(let t=b-1;t>=a;t--){out[t]=s;if(t>a)s=back[t-a-1][s];}
    a=b;
  }
  return out;
}

// One game, everything the page shows. models: {pilot, team:{'2v2','4v4'}} (team models are absent in 1v1).
export function analyze(bytes,board,size,models){
  const raw=parse(bytes,board),side=board.map(p=>p[2]),r=rows(raw,side,size);
  return {dur:raw.dur,deaths:raw.deaths,launch:r.launch,
    pilots:r.P.map(p=>({n:p.n,side:p.s,start:p.t0,state:decode(p.rows,models.pilot)})),
    teams:models.team?r.team.map(q=>({side:q.s,start:q.t0,state:decode(q.rows,models.team),rows:q.rows.map(x=>x&&x.map(v=>+v.toFixed(3)))})):[]};
}

if(typeof WorkerGlobalScope!=='undefined'&&self instanceof WorkerGlobalScope){
  self.onmessage=async e=>{
    const {id,url,board,size,models}=e.data;
    try{
      const t0=performance.now(),{initWtcbWasm}=await import('./wtcb_wasm.js');
      const [wasm,file]=await Promise.all([initWtcbWasm(new URL('./wtcb_wasm_bg.wasm',import.meta.url)),fetch(url).then(r=>{if(!r.ok)throw Error('录像下载失败 · HTTP '+r.status);return r.arrayBuffer();})]);
      const t1=performance.now();self.postMessage({id,step:'decode'});
      const out=await wasm.compile(new Uint8Array(file),{zip:false,publicMode:false,resetAfter:true});
      const t2=performance.now();self.postMessage({id,step:'infer'});
      const result=analyze(out.bytes,board,size,models);
      self.postMessage({id,result,ms:{load:t1-t0,decode:t2-t1,infer:performance.now()-t2}});
    }catch(err){self.postMessage({id,error:String(err?.message||err)});}
  };
}
