import {uv} from './tactical-model.js';
const cyan='#58e4ff',coral='#ff8276',gold='#ffc86b',white='#e8f4ff',mint='#55f0b2',violet='#c599ff';
const phaseColors={climb:cyan,shot_hold:gold,mcm_evade:coral,recommit:violet,harvest:mint};
const colors=[[37,210,255],[255,92,80]], neg=[249,103,91],pos=[79,239,175];
// Low → high of a ratio. Blue to amber: neither end reads as good or bad, and it survives colour blindness.
const ratioRamp=[[66,98,190],[150,140,150],[255,206,96]];
const clip=(a,lo=0,hi=1)=>Math.max(lo,Math.min(hi,a));
const mix=(a,b,t)=>a.map((v,i)=>v*(1-t)+b[i]*t);
const surface=(size)=>{
  const c=document.createElement('canvas');c.width=c.height=size;return c;
};
function arrow(c,x,y,dx,dy,len,color,lw=1.6){
  const th=Math.atan2(dy,dx),a=Math.min(len*.31,8);
  c.save();c.translate(x,y);c.rotate(th);c.strokeStyle=color;c.fillStyle=color;c.lineWidth=lw;
  c.beginPath();c.moveTo(0,0);c.lineTo(len-a*.62,0);c.stroke();
  c.beginPath();c.moveTo(len,0);c.lineTo(len-a,-a*.56);c.lineTo(len-a*.62,0);c.lineTo(len-a,a*.56);c.closePath();c.fill();c.restore();
}
// ---- Reading squares ----------------------------------------------------------
// The map is labelled A–H × 1–8. Packs come at 96² down to 2², so the unit a person reads is a labelled
// square when the data is fine enough, and the data cell itself (named by the squares it covers) when not.
const letter=i=>String.fromCharCode(65+i);
export const readGrid=(g,zoom=1)=>g%8?g:zoom>=2&&g%16===0?16:8;
export function squareName(col,row,R){
  if(R===8)return letter(row)+(col+1);
  if(R===16)return letter(row>>1)+((col>>1)+1)+(row&1?(col&1?' 右下':' 左下'):(col&1?' 右上':' 左上'));
  const a=[Math.floor(row*8/R),Math.floor(col*8/R)],b=[Math.ceil((row+1)*8/R)-1,Math.ceil((col+1)*8/R)-1];
  const from=letter(a[0])+(a[1]+1),to=letter(b[0])+(b[1]+1);
  return from===to?from:from+'–'+to;
}
const FIELDS=['n','m','x','z','h','q'];
export function readCell(view,col,row,R){
  const k=view.g/R,teams=[0,1].map(()=>({n:0,m:0,x:0,z:0,h:0,q:0}));
  for(let v=row*k;v<(row+1)*k;v++)for(let u=col*k;u<(col+1)*k;u++){
    const p=view.points[v*view.g+u];
    if(p)for(let t=0;t<2;t++)for(const f of FIELDS)teams[t][f]+=p[t][f];
  }
  const cell={};
  for(const f of FIELDS)cell[f]=teams[0][f]+teams[1][f];
  return {col,row,R,teams,cell};
}
// ---- Contour lines ------------------------------------------------------------
// Marching squares over an n × n raster, returned as smooth vector paths in 0–1 map coordinates, so the
// canvas strokes them at the display's own resolution at any zoom. `closed` treats the outside as empty.
function isoLines(values,n,cut,closed){
  const at=(x,y)=>x<0||y<0||x>=n||y>=n?0:values[y*n+x],next=new Map(),entered=new Set();
  // Crossings are keyed by the raster edge they sit on, so neighbouring segments join exactly.
  const point=(x,y,down)=>{
    const p=at(x,y),q=down?at(x,y+1):at(x+1,y),t=(cut-p)/((q-p)||1);
    return {key:(y+1)*(n+2)*2+(x+1)*2+(down?1:0),x:(x+.5+(down?0:t))/n,y:(y+.5+(down?t:0))/n};
  };
  const from=closed?-1:0,to=closed?n:n-1;
  for(let y=from;y<to;y++)for(let x=from;x<to;x++){
    const code=(at(x,y)>=cut?8:0)|(at(x+1,y)>=cut?4:0)|(at(x+1,y+1)>=cut?2:0)|(at(x,y+1)>=cut?1:0);
    if(!code||code===15)continue;
    const T=()=>point(x,y,false),B=()=>point(x,y+1,false),L=()=>point(x,y,true),R=()=>point(x+1,y,true);
    // The filled side stays on one hand, so every crossing has a single successor.
    const join=(a,c)=>{next.set(a.key,{a,c});entered.add(c.key);};
    if(code===1)join(L(),B());else if(code===2)join(B(),R());else if(code===3)join(L(),R());
    else if(code===4)join(R(),T());else if(code===6)join(B(),T());else if(code===7)join(L(),T());
    else if(code===8)join(T(),L());else if(code===9)join(T(),B());else if(code===11)join(T(),R());
    else if(code===12)join(R(),L());else if(code===13)join(R(),B());else if(code===14)join(B(),L());
    else if(code===5){join(L(),T());join(R(),B());}else{join(T(),R());join(B(),L());}
  }
  const lines=[],walk=key=>{
    let step=next.get(key);
    const line=[step.a];
    while(step){line.push(step.c);next.delete(key);key=step.c.key;step=next.get(key);}
    if(line.length>8)lines.push(line);
  };
  for(const key of [...next.keys()])if(!entered.has(key))walk(key); // open lines from their real start
  while(next.size)walk(next.keys().next().value);
  return lines;
}
function smoothPath(lines,path=new Path2D()){
  for(const l of lines){
    const ring=l[0].key===l.at(-1).key,mid=(a,b)=>[(a.x+b.x)/2,(a.y+b.y)/2];
    if(ring){
      const p=l.slice(1);
      path.moveTo(...mid(p.at(-1),p[0]));
      for(let i=0;i<p.length;i++)path.quadraticCurveTo(p[i].x,p[i].y,...mid(p[i],p[(i+1)%p.length]));
      path.closePath();
    }else{
      path.moveTo(l[0].x,l[0].y);
      for(let i=1;i<l.length-1;i++)path.quadraticCurveTo(l[i].x,l[i].y,...mid(l[i],l[i+1]));
      path.lineTo(l.at(-1).x,l.at(-1).y);
    }
  }
  return path;
}
// The smallest area that holds half of the sample.
function halfPath(values,n){
  let peak=0,sum=0;
  for(const v of values){sum+=v;if(v>peak)peak=v;}
  if(!sum)return null;
  const bins=new Float64Array(1024);
  for(const v of values)bins[Math.min(1023,Math.floor(v/peak*1023))]+=v;
  let acc=0,b=1023;
  while(b>0&&(acc+=bins[b])<sum/2)b--;
  return smoothPath(isoLines(values,n,Math.max(1e-12,b/1023*peak),true));
}
// Terrain contours from the game's own elevation (the planner's 64 × 64 mean heights per map), resampled
// with a cubic B-spline. Returns {step, minor, major}: metres between lines, and every fifth line apart.
export function terrainContours(dem){
  const n=dem.n,m=n*3,span=dem.hi-dem.lo,src=dem.meanU16,rows=new Float32Array(m*n),out=new Float32Array(m*m);
  const w=t=>[(1-t)**3/6,(3*t**3-6*t*t+4)/6,(-3*t**3+3*t*t+3*t+1)/6,t**3/6];
  const pass=(read,write,count)=>{
    for(let i=0;i<m;i++){
      const u=(i+.5)/m*n-.5,k=Math.floor(u),c=w(u-k);
      for(let j=0;j<count;j++){
        let v=0;
        for(let d=0;d<4;d++)v+=c[d]*read(clip(k-1+d,0,n-1),j);
        write(i,j,v);
      }
    }
  };
  pass((i,j)=>src[j*n+i],(i,j,v)=>{rows[j*m+i]=v;},n);
  pass((i,j)=>rows[i*m+j],(i,j,v)=>{out[i*m+j]=v;},m);
  let lo=Infinity,hi=-Infinity;
  for(let i=0;i<out.length;i++){const v=out[i]=dem.lo+out[i]/65535*span;lo=Math.min(lo,v);hi=Math.max(hi,v);}
  const step=[25,50,100,200,250,500,1000].find(d=>(hi-lo)/d<=12)||1000,minor=new Path2D(),major=new Path2D();
  for(let k=Math.floor(Math.max(lo,dem.water+1)/step)+1;k*step<hi;k++)smoothPath(isoLines(out,m,k*step,false),k%5?minor:major);
  return {step,minor,major};
}
function heat(view,o) {
  const g=view.g, k=g>=96?4:g>=48?4:Math.ceil(192/g),n=g*k,canvas=surface(n),c=canvas.getContext('2d',{willReadFrequently:true});
  const a=new Float32Array(n*n),b=new Float32Array(n*n),mass=new Float32Array(n*n);
  const sm=g>=48?.91:g>=24?.70:.55, radius=Math.ceil(k*sm*2.9);
  const bell=Array.from({length:radius*2+1},(_,d)=>Math.exp(-.5*((d-radius+.5)/(k*sm))**2));
  let peak=0;
  for(let i=0;i<g*g;i++) {
    const p=view.points[i],q=view.combined[i];
    if(!q)continue;
    let u=p[0].n,v=p[1].n,w=q.n;
    if(o.layer===2){u=q.h;v=q.n;}
    if(o.layer===3&&o.mode===1){u=p[0].m;v=p[1].m;w=u+v;}
    if(o.layer===3&&o.mode===2){u=q.m;v=q.n;}
    if(o.layer===5){u/=view.stats.sides[0][3]||1;v/=view.stats.sides[1][3]||1;w=u+v;}
    if(o.layer===6){u=o.mode===1?q.q:q.m;v=q.n;}
    if(o.layer===7){u=view.eb.diff(q);v=0;w=Math.abs(u);}
    if(o.layer===8){u=o.mode===1?p[0].q:p[0].n;v=o.mode===1?p[1].q:p[1].n;w=u+v;}
    if(!w)continue;
    const x=Math.floor((i%g+.5)*k),y=Math.floor((Math.floor(i/g)+.5)*k);
    for(let r=Math.max(-radius,-y);r<=Math.min(n-1-y,radius);r++){
      const from=(y+r)*n+x,s=bell[r+radius];
      for(let l=Math.max(-radius,-x);l<=Math.min(n-1-x,radius);l++){
        const coeff=s*bell[l+radius],id=from+l;
        a[id]+=u*coeff;b[id]+=v*coeff;mass[id]+=w*coeff;
        peak=Math.max(peak,mass[id]);
      }
    }
  }
  const img=c.createImageData(n,n),d=img.data;
  const ratio=o.layer===3&&o.mode===2||o.layer===6,sides=!ratio&&o.layer!==2&&o.layer!==7;
  const [lo,hi]=view.ratioScale||[0,1];
  if(peak)for(let i=0;i<n*n;i++){
    const u=a[i],v=b[i],m=mass[i];
    if(m<.001*peak)continue;
    let intensity=Math.pow(clip(m/peak),.42),color;
    if(o.layer===2){
      const t=clip(Math.log1p(u/Math.max(1e-9,v)/60)/5.2);
      color=t<.5?mix([21,217,211],[104,157,248],t*2):mix([104,157,248],[255,200,104],2*t-1);
    }else if(ratio){
      const t=clip((u/Math.max(v,1e-10)-lo)/Math.max(1e-6,hi-lo));
      color=t<.5?mix(ratioRamp[0],ratioRamp[1],t*2):mix(ratioRamp[1],ratioRamp[2],2*t-1);
    }else if(o.layer===7){
      color=u>0?pos:neg;
      intensity*=Math.pow(clip(Math.abs(u)/m),.45);
    }else color=mix(...colors,v/Math.max(1e-10,u+v));
    const j=i*4;
    for(let k=0;k<3;k++)d[j+k]=color[k];
    // Fill stays below 50 % so rivers, ridges and airfields read through the densest area.
    d[j+3]=255*(sides?.46:.54)*clip(intensity*1.08-.06);
  }
  // A 2²–6² pack has no shape to outline: half-of-the-sample lines need a real grid.
  canvas.lines=(g<16?[]:sides?[[halfPath(a,n),'#aaf0ff',false],[halfPath(b,n),'#ffc4ba',true]]
    :o.layer===7?[[halfPath(a.map(v=>Math.max(0,v)),n),'#beffe2',false],[halfPath(a.map(v=>Math.max(0,-v)),n),'#ffc4ba',true]]:[]).filter(x=>x[0]);
  c.putImageData(img,0,0);
  return canvas;
}
function heads(c,view,o,S) {
  if(o.layer!==1&&o.layer!==3)return;
  if(o.layer===3&&o.mode!==0)return;
  const g=view.g,q=Math.max(1,Math.round(39*g/S));
  const bins=[];
  let peak=0;
  for(let y=0;y<g;y+=q)for(let x=0;x<g;x+=q){
    const team=[[0,0,0,0,0],[0,0,0,0,0]];
    for(let v=y;v<Math.min(y+q,g);v++)for(let u=x;u<Math.min(x+q,g);u++){
      const p=view.points[v*g+u];
      if(!p)continue;
      for(let t=0;t<2;t++){
        const r=team[t],s=p[t],count=o.layer===1?s.n:s.q;
        r[0]+=count;r[1]+=s.x;r[2]+=s.z;r[3]+=count*(u+.5);r[4]+=count*(v+.5);
      }
    }
    for(let t=0;t<2;t++)if(team[t][0]){
      peak=Math.max(peak,team[t][0]);bins.push([...team[t],t]);
    }
  }
  c.save();c.shadowColor='#051018';c.shadowBlur=3;c.lineCap='round';
  for(const [n,x,z,u,v,t] of bins){
    const speed=Math.hypot(x,z)/n;
    if(n<.024*peak||speed<(o.layer===1?30:130))continue;
    const len=9+11*Math.min(speed/(o.layer===1?420:1000),1);
    const d=Math.hypot(x,z);
    c.globalAlpha=clip(.58+.62*Math.sqrt(n/peak));
    arrow(c,u/n*S/g-x/d*len/2,v/n*S/g+z/d*len/2,x,-z,len,t?'#ffe4d5':'#e0fbff',1.7);
  }
  c.restore();
}

// Backing store at the display's pixels (exact box on fractional scales), capped at 6 megapixels.
function fitCanvas(el,entry){
  const w=el.clientWidth,h=el.clientHeight,ratio=Math.min(3,window.devicePixelRatio||1,Math.sqrt(6e6/(w*h)));
  const box=entry?.devicePixelContentBoxSize?.[0],px=(seen,len)=>seen&&Math.abs(seen-len*ratio)<2?seen:Math.round(len*ratio);
  const W=px(box?.inlineSize,w),H=px(box?.blockSize,h);
  if(el.width!==W)el.width=W;
  if(el.height!==H)el.height=H;
  return W/w;
}

export class MapView {
  constructor(canvas,inspect){
    this.el=canvas;this.ctx=canvas.getContext('2d',{willReadFrequently:true});this.inspect=inspect;
    this.center=[.5,.5];this.zoom=1;this.mark=true;this.pointers=new Map();
    // Zoom eases on a spring around a fixed point; a new heat layer replaces the old one in 220 ms. Both
    // share one frame loop that stops when they are done.
    this.motion=globalThis.KobeSiteChrome?.ui;
    this.zoomTo=this.motion?.spring({value:0,omega:16,epsilon:.0004});
    this.fade=1;this.raf=0;
    this.pin=null; // map position of a tapped or keyboard-selected square; the mouse cursor wins while it is over the map
    this.touchMode();
    this.ro=new ResizeObserver(e=>this.resize(e.at(-1)));
    try{this.ro.observe(canvas,{box:'device-pixel-content-box'});}catch{this.ro.observe(canvas);}
    canvas.addEventListener('wheel',e=>{
      e.preventDefault();this.scale(Math.exp(clip(-e.deltaY*.0016,-.6,.6)),this.local(e));
    },{passive:false});
    canvas.addEventListener('pointerdown',e=>{
      const pt=this.local(e);
      if(this.opt?.layer===9&&this.plan&&this.routeUi?.onPickMilestone&&this.milestoneHits?.length){
        let best=null,bestD=22;
        for(const h of this.milestoneHits){
          const d=Math.hypot(h.x-pt[0],h.y-pt[1]);
          if(d<=bestD){bestD=d;best=h;}
        }
        if(best){this.routeUi.onPickMilestone(best.id);return;}
      }
      canvas.setPointerCapture(e.pointerId);
      this.press=this.pointers.size?null:pt;
      this.pointers.set(e.pointerId,pt);
      if(e.pointerType==='mouse')this.move(pt);
    });
    canvas.addEventListener('pointermove',e=>{
      const point=this.local(e),last=this.pointers.get(e.pointerId);
      if(last){
        if(this.pointers.size===2) {
          const other=[...this.pointers.entries()].find(([id])=>id!==e.pointerId)[1];
          const d=p=>Math.max(3,Math.hypot(p[0]-other[0],p[1]-other[1]));
          this.scale(d(point)/d(last),point.map((x,i)=>(x+other[i])/2));
        }else this.pan(last[0]-point[0],last[1]-point[1]);
        this.pointers.set(e.pointerId,point);
      }
      if(this.press&&Math.hypot(point[0]-this.press[0],point[1]-this.press[1])>8)this.press=null;
      if(e.pointerType==='mouse')this.move(point);
    });
    canvas.addEventListener('pointerup',e=>{
      if(!this.press)return;
      const uv=this.toMap(this.press),was=this.pinned();
      this.press=null;
      if(uv.some(v=>v<0||v>=1))return;
      this.pin=uv;
      const now=this.pinned();
      if(was&&now&&was.col===now.col&&was.row===now.row&&was.R===now.R)this.pin=null;
      this.move(e.pointerType==='mouse'?this.cursor:null);
    });
    for(const k of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(k,e=>{this.pointers.delete(e.pointerId);if(k==='pointercancel')this.press=null;});
    canvas.addEventListener('pointerleave',e=>{if(e.pointerType==='mouse'&&!this.pointers.size)this.move(null);});
    canvas.addEventListener('dblclick',e=>this.scale(this.zoom>3?.25:2,this.local(e)));
    canvas.addEventListener('keydown',e=>{
      const p={ArrowLeft:[-1,0],ArrowUp:[0,-1],ArrowRight:[1,0],ArrowDown:[0,1]}[e.key];
      if(p&&e.shiftKey)this.pan(p[0]*32,p[1]*32);
      else if(p)this.step(...p);
      else if(e.key==='Escape'&&this.pin){this.pin=null;this.draw();}
      else if(['+','=','-'].includes(e.key))this.scale(e.key==='-'?.8:1.25);
      else if(e.key==='Home')this.reset();else return;
      e.preventDefault();
    });
    this.resize();
  }
  local(e){const b=this.el.getBoundingClientRect();return[e.clientX-b.left,e.clientY-b.top];}
  resize(entry){
    const w=this.el.clientWidth,h=this.el.clientHeight;
    if(!w||!h)return;
    this.w=w;this.h=h;this.dpr=fitCanvas(this.el,entry);
    this.draw();
  }
  get S(){return this.zoom*Math.min(this.w,this.h);}
  get origin(){return [this.w/2-this.center[0]*this.S,this.h/2-this.center[1]*this.S];}
  toMap(p){const o=this.origin;return p.map((v,i)=>(v-o[i])/this.S);}
  pinned(){
    if(!this.pin||!this.view)return null;
    const R=readGrid(this.view.g,this.zoom);
    return {col:Math.floor(this.pin[0]*R),row:Math.floor(this.pin[1]*R),R};
  }
  step(dx,dy){
    if(!this.view)return;
    const R=readGrid(this.view.g,this.zoom),at=this.pinned()||{col:Math.floor(this.center[0]*R)-dx,row:Math.floor(this.center[1]*R)-dy};
    this.pin=[clip(at.col+dx,0,R-1),clip(at.row+dy,0,R-1)].map(v=>(v+.5)/R);
    this.cursor=null;this.spoken=true;
    const o=this.origin,edge=this.S/R;
    const out=this.pin.map((v,i)=>{const p=v*this.S+o[i],size=[this.w,this.h][i];return p<edge?p-edge:p>size-edge?p-size+edge:0;});
    this.pan(...out);
  }
  // One finger scrolls the page past the map until the map is zoomed in; then it pans the map.
  touchMode(){this.el.style.touchAction=this.zoom>1?'none':'pan-y';}
  reset(){this.pin=null;this.cursor=null;this.scale(1/8);if(this.zoom===1)this.draw();}
  scale(factor,p=[this.w/2,this.h/2]) {
    const target=clip((this.zoomTo?Math.exp(this.zoomTo.target):this.zoom)*factor,1,8);
    this.anchor={p,uv:this.toMap(p)};
    if(!this.zoomTo||!this.motion.canMove()){this.zoomTo?.jump(Math.log(target));this.zoomed(target);this.draw();return;}
    this.zoomTo.set(Math.log(target));
    this.loop();
  }
  // Set the zoom so that the anchored map point stays under its screen point.
  zoomed(z){
    this.zoom=z;this.touchMode();
    const {p,uv}=this.anchor;
    this.center=uv.map((v,i)=>{
      const size=[this.w,this.h][i],margin=Math.min(.5,size/this.S/2);
      return clip(v-(p[i]-size/2)/this.S,margin,1-margin);
    });
  }
  loop(){
    if(this.raf)return;
    let last=0;
    const tick=now=>{
      const dt=last?Math.min(.05,(now-last)/1000):1/60;
      last=now;this.raf=0;
      if(this.zoomTo&&!this.zoomTo.resting)this.zoomed(Math.exp(this.zoomTo.step(dt)));
      this.fade=Math.min(1,this.fade+dt/.22);
      if(this.fade===1)this.old=null;
      this.draw();
      if(this.fade<1||this.zoomTo&&!this.zoomTo.resting)this.raf=requestAnimationFrame(tick);
    };
    this.raf=requestAnimationFrame(tick);
  }
  pan(dx,dy){
    if(this.zoomTo&&!this.zoomTo.resting)this.zoomTo.jump(Math.log(this.zoom)); // a drag takes over from the zoom
    this.center=this.center.map((v,i)=>{
      const margin=Math.min(.5,[this.w,this.h][i]/this.S/2);
      return clip(v+[dx,dy][i]/this.S,margin,1-margin);
    });
    this.draw();
  }
  move(p){
    this.cursor=p;
    if(!this.frame)this.frame=requestAnimationFrame(()=>{this.frame=0;this.draw();});
  }
  setBase(bitmap,bounds,layout,lum=78){
    this.bounds=bounds;this.layout=layout;
    if(bitmap!==this.bitmap){
      this.bitmap=bitmap;

      this.base=surface(1024);
      const bc=this.base.getContext('2d',{willReadFrequently:true});
      bc.drawImage(bitmap,0,0,1024,1024);
      if(lum<78){
        bc.globalCompositeOperation='screen';
        bc.globalAlpha=clip(78/lum-1);
        bc.drawImage(bitmap,0,0,1024,1024);
        bc.globalCompositeOperation='source-over';
      }
      bc.globalAlpha=1-.71*clip(78/lum,.57,1);
      bc.fillStyle='#051521';bc.fillRect(0,0,1024,1024);
      this.center=[.5,.5];this.zoom=1;this.pin=null;this.zoomTo?.jump(0);this.touchMode();
      this.overlay=this.old=this.terrain=null;
    }
  }
  setTerrain(terrain){this.terrain=terrain;this.draw();}
  update(data,opts) {
    this.view=data;this.opt={...opts};
    this.old=this.overlay&&this.motion?.canMove()?this.overlay:null;
    this.overlay=heat(data,opts);
    this.fade=this.old?0:1;
    this.draw();
    if(this.old)this.loop();
  }
  setPlan(plan,routeUi){
    this.plan=plan;this.routeUi=routeUi||{};
    this.draw();
  }
  drawRouteLayer(c,S,ox,oy){
    const plan=this.plan,ui=this.routeUi||{};
    this.milestoneHits=[];
    if(!plan?.waypoints?.length){this.el.__routeLayout=null;return;}

    const overlapArea=(a,b,pad=2)=>{
      const ix=Math.max(0,Math.min(a.x+a.w+pad,b.x+b.w+pad)-Math.max(a.x-pad,b.x-pad));
      const iy=Math.max(0,Math.min(a.y+a.h+pad,b.y+b.h+pad)-Math.max(a.y-pad,b.y-pad));
      return ix*iy;
    };
    const clampRect=(x,y,w,h,vis=false)=>{
      let minX=4,maxX=Math.max(4,S-w-4),minY=4,maxY=Math.max(4,S-h-4);
      if(vis&&this.w&&this.h){
        const vx0=Math.max(4,-ox+4),vx1=Math.min(maxX,this.w-ox-w-4);
        const vy0=Math.max(4,-oy+4),vy1=Math.min(maxY,this.h-oy-h-4);
        if(vx1>=vx0){minX=vx0;maxX=vx1;}
        if(vy1>=vy0){minY=vy0;maxY=vy1;}
      }
      return {x:clip(x,minX,maxX),y:clip(y,minY,maxY),w,h};
    };
    const placePill=(cands,w,h,occupied,prefX,prefY,anchorX=prefX,anchorY=prefY)=>{
      const vis=Boolean(this.zoom>1.01&&this.w&&this.h&&anchorX+ox>=0&&anchorX+ox<=this.w&&anchorY+oy>=0&&anchorY+oy<=this.h);
      let best=null,bestScore=Infinity;
      for(const [cx,cy] of cands){
        const r=clampRect(cx,cy,w,h,vis);
        let ov=0;
        for(const o of occupied)ov+=overlapArea(r,o,2);
        const dist=Math.hypot(r.x-prefX,r.y-prefY);
        const score=ov*1000+dist;
        if(score<bestScore){bestScore=score;best=r;}
        if(ov===0&&dist<24)break;
      }
      occupied.push(best);
      return best;
    };

    // Pre-separate milestone bubble centers deterministically so circles never collide (>= 28 px apart)
    const bubbles=(plan.milestones||[]).map(ms=>({
      ms,
      ax:ms.u*S,ay:ms.v*S,
      x:clip(ms.u*S,14,Math.max(14,S-14)),
      y:clip(ms.v*S,14,Math.max(14,S-14)),
    }));
    const minBubDist=Math.min(30,Math.max(24,S*0.065));
    for(let iter=0;iter<28;iter++){
      let moved=false;
      for(let i=0;i<bubbles.length;i++){
        for(let j=i+1;j<bubbles.length;j++){
          const a=bubbles[i],b=bubbles[j];
          let dx=b.x-a.x,dy=b.y-a.y,d=Math.hypot(dx,dy);
          if(d<minBubDist){
            if(d<0.01){const ang=(i*2.1+j*1.3);dx=Math.cos(ang);dy=Math.sin(ang);d=1;}
            const push=(minBubDist-d)*0.55;
            const nx=dx/d*push,ny=dy/d*push;
            a.x=clip(a.x-nx,14,Math.max(14,S-14));
            a.y=clip(a.y-ny,14,Math.max(14,S-14));
            b.x=clip(b.x+nx,14,Math.max(14,S-14));
            b.y=clip(b.y+ny,14,Math.max(14,S-14));
            moved=true;
          }
        }
      }
      if(!moved)break;
    }

    const occupied=bubbles.map(b=>({x:b.x-13,y:b.y-13,w:26,h:26}));
    const layoutPills=[];
    const selMs=plan.milestones?.find(m=>m.id===ui.selectedMilestone)||plan.milestones?.[1];

    // 1. Optional Distilled Ace Corridor Ribbon (Back in Black · Hotaru · ShizuRin)
    let aceTagData=null;
    if(ui.showAce&&plan.ace_corridor?.corridor){
      const pts=plan.ace_corridor.corridor.filter(p=>p&&p.n>=3&&p.u!=null&&p.v!=null);
      if(pts.length>=2){
        c.save();
        c.lineCap='round';c.lineJoin='round';
        c.beginPath();
        pts.forEach((p,i)=>i?c.lineTo(p.u*S,p.v*S):c.moveTo(p.u*S,p.v*S));
        c.strokeStyle='rgba(255, 208, 102, 0.24)';
        c.lineWidth=Math.max(14,S*0.055);
        c.stroke();
        c.beginPath();
        pts.forEach((p,i)=>i?c.lineTo(p.u*S,p.v*S):c.moveTo(p.u*S,p.v*S));
        c.setLineDash([6,4]);c.strokeStyle='#ffd97d';c.lineWidth=2.2;c.stroke();
        c.setLineDash([]);
        const mid=pts[Math.min(pts.length-1,Math.max(1,Math.floor(pts.length*0.25)))];
        c.font='bold 10.5px "Segoe UI", sans-serif';
        const lbl='高玩走廊 · '+(mid.alt_p50/1000).toFixed(1)+'km';
        const lw=Math.ceil(c.measureText(lbl).width+10);
        aceTagData={mid,lbl,lw};
        c.restore();
      }
    }

    // 2. Selected Milestone Threat Sectors, Cross-Fire Sector, Ridge Cover & Maneuver Vector
    let hdgTagData=null;
    if(selMs?.mcm){
      const mx=selMs.u*S,my=selMs.v*S,g=selMs.mcm.geometry,rx=selMs.mcm.best?.prescription;
      const drawCone=(brgDeg,halfDeg,lenPx,fill,stroke)=>{
        const rad=(brgDeg-90)*Math.PI/180,h=halfDeg*Math.PI/180;
        c.save();c.beginPath();c.moveTo(mx,my);
        c.arc(mx,my,lenPx,rad-h,rad+h);c.closePath();
        c.fillStyle=fill;c.fill();
        c.strokeStyle=stroke;c.lineWidth=1.2;c.setLineDash([4,3]);c.stroke();
        c.restore();
      };
      const pLen=clip(g.primary_range_km*S/125,44,S*0.36);
      drawCone(g.primary_bearing_deg,14,pLen,'rgba(255,105,92,0.22)','rgba(255,130,118,0.85)');
      if(g.crossfire_sep_deg>=25&&g.crossfire_load>0.12){
        const cLen=clip(g.crossfire_dist_km*S/130,38,S*0.30);
        drawCone(g.crossfire_bearing_deg,12,cLen,'rgba(255,200,107,0.18)','rgba(255,200,107,0.8)');
      }
      const ridgeOpt=selMs.mcm.options?.find(o=>o.action==='RIDGE_MASK'&&o.feasible);
      if(ridgeOpt?.prescription?.mask_u!=null){
        const ru=ridgeOpt.prescription.mask_u*S,rv=ridgeOpt.prescription.mask_v*S;
        c.save();c.setLineDash([5,4]);c.strokeStyle='#ffd97d';c.lineWidth=2;
        c.beginPath();c.moveTo(mx,my);c.lineTo(ru,rv);c.stroke();
        c.setLineDash([]);c.fillStyle='#ffd97d';
        c.beginPath();c.moveTo(ru,rv-6);c.lineTo(ru+6,rv+5);c.lineTo(ru-6,rv+5);c.closePath();c.fill();
        c.restore();
      }
      if(rx){
        const vRad=(rx.vector_bearing_deg-90)*Math.PI/180,vLen=Math.min(72,S*0.14);
        const vx=Math.cos(vRad),vy=Math.sin(vRad);
        arrow(c,mx,my,vx,vy,vLen,mint,2.8);
        c.save();c.font='bold 10px Consolas, monospace';
        const lbl='HDG '+String(rx.heading_deg).padStart(3,'0')+'°';
        const hw=Math.ceil(c.measureText(lbl).width+10);
        hdgTagData={lx:mx+vx*(vLen+10),ly:my+vy*(vLen+10),lbl,hw};
        c.restore();
      }
    }

    // 3. Phase-Colored Optimal 3D Route Spline
    const wps=plan.waypoints;
    c.save();c.lineCap='round';c.lineJoin='round';
    for(let i=0;i<wps.length-1;i++){
      const a=wps[i],b=wps[i+1],col=phaseColors[b.phase]||cyan;
      c.beginPath();c.moveTo(a.u*S,a.v*S);c.lineTo(b.u*S,b.v*S);
      c.strokeStyle='#051018cc';c.lineWidth=6.5;c.stroke();
      c.strokeStyle=col;c.lineWidth=3.2;c.stroke();
      const mx=(a.u+b.u)*S/2,my=(a.v+b.v)*S/2,dx=(b.u-a.u)*S,dy=(b.v-a.v)*S,d=Math.hypot(dx,dy);
      if(d>18)arrow(c,mx-dx/d*5,my-dy/d*5,dx,dy,11,col,1.8);
    }
    c.restore();

    // 4. 4 Crisp Clickable Tactical Milestone Bubbles + Collision-Free Clamped Pill Tags
    for(const b of bubbles){
      const ms=b.ms,x=b.x,y=b.y,active=ms.id===selMs?.id;
      const col=phaseColors[ms.phase]||cyan;
      this.milestoneHits.push({id:ms.id,x:ox+x,y:oy+y});
      c.save();
      if(Math.hypot(x-b.ax,y-b.ay)>3){
        c.strokeStyle=col+'aa';c.lineWidth=1.2;c.setLineDash([2,2]);
        c.beginPath();c.moveTo(b.ax,b.ay);c.lineTo(x,y);c.stroke();c.setLineDash([]);
      }
      if(active){
        c.beginPath();c.arc(x,y,15.5,0,2*Math.PI);
        c.fillStyle=col+'33';c.fill();
        c.strokeStyle=col;c.lineWidth=2;c.stroke();
      }
      c.beginPath();c.arc(x,y,10.5,0,2*Math.PI);
      c.fillStyle=active?col:'#0c1a27f0';c.fill();
      c.strokeStyle=active?'#ffffff':col;c.lineWidth=2;c.stroke();
      c.font='bold 12px "Segoe UI", sans-serif';c.textAlign='center';c.textBaseline='middle';
      c.fillStyle=active?'#06141d':col;
      c.fillText(String(ms.id),x,y+0.5);

      c.textAlign='left';c.textBaseline='alphabetic';
      const tag=ms.badge+' T+'+ms.t+'s · '+(ms.alt_m/1000).toFixed(1)+'km';
      c.font='bold 10.5px Consolas, monospace';
      const tw=Math.ceil(c.measureText(tag).width+10),th=16;
      const preferLeft=ms.id%2===0;
      const pRx=x+15,pLx=x-15-tw;
      const prefX=preferLeft?pLx:pRx,prefY=y-8;
      const cands=[
        [prefX,y-8],[preferLeft?pRx:pLx,y-8],
        [prefX,y-26],[preferLeft?pRx:pLx,y-26],
        [prefX,y+12],[preferLeft?pRx:pLx,y+12],
        [x-tw/2,y-30],[x-tw/2,y+16],
        [prefX,y-44],[prefX,y+30],
        [preferLeft?pRx:pLx,y-44],[preferLeft?pRx:pLx,y+30],
        [x-tw/2,y-48],[x-tw/2,y+34],
        [x-tw/2,y-66],[x-tw/2,y+52],
        [4,y-8],[S-tw-4,y-8],[4,y+24],[S-tw-4,y+24],
      ];
      const box=placePill(cands,tw,th,occupied,prefX,prefY,x,y);
      layoutPills.push({kind:'milestone',id:ms.id,...box});
      c.fillStyle='#08131ee6';c.fillRect(box.x,box.y,box.w,box.h);
      c.strokeStyle=active?col:'#335066';c.lineWidth=1;c.strokeRect(box.x,box.y,box.w,box.h);
      c.fillStyle=active?'#ffffff':'#d6eaf7';c.fillText(tag,box.x+5,box.y+12);
      c.restore();
    }

    // Draw clamped HDG pill (zero overlap & zero clipping)
    if(hdgTagData){
      const {lx,ly,lbl,hw}=hdgTagData,hh=15;
      const cands=[
        [lx-hw/2,ly-8],[lx+8,ly-8],[lx-hw-8,ly-8],
        [lx-hw/2,ly-26],[lx-hw/2,ly+10],
        [lx-hw/2,ly-44],[lx-hw/2,ly+28],
      ];
      const box=placePill(cands,hw,hh,occupied,lx-hw/2,ly-8);
      layoutPills.push({kind:'hdg',id:0,...box});
      c.save();c.font='bold 10px Consolas, monospace';
      c.fillStyle='#081c18e6';c.fillRect(box.x,box.y,box.w,box.h);
      c.strokeStyle='#2f7f67';c.lineWidth=1;c.strokeRect(box.x,box.y,box.w,box.h);
      c.fillStyle=mint;c.fillText(lbl,box.x+5,box.y+11);
      c.restore();
    }

    // Draw clamped Ace Corridor pill (zero off-canvas clipping!)
    if(aceTagData){
      const {mid,lbl,lw}=aceTagData,lh=16;
      const ax=mid.u*S,ay=mid.v*S;
      const cands=[
        [ax-lw-10,ay-8],[ax+10,ay-8],
        [ax-lw/2,ay-26],[ax-lw/2,ay+12],
        [ax-lw/2,ay-44],[ax-lw/2,ay+30],
        [4,ay-8],[S-lw-4,ay-8],
      ];
      const box=placePill(cands,lw,lh,occupied,ax-lw-10,ay-8);
      layoutPills.push({kind:'ace',id:0,...box});
      c.save();c.font='bold 10.5px "Segoe UI", sans-serif';
      c.fillStyle='#1b180fe6';c.fillRect(box.x,box.y,box.w,box.h);
      c.strokeStyle='#d2a148';c.lineWidth=1;c.strokeRect(box.x,box.y,box.w,box.h);
      c.fillStyle='#ffe29c';c.fillText(lbl,box.x+5,box.y+12);
      c.restore();
    }

    // 5. Animated Ownship Marker + Live Sweeping Threat Wave Cone during Scrub / Playback
    const tSim=ui.simTime;
    if(tSim!=null&&plan.profile?.length){
      const prof=plan.profile;
      const idx=clip(Math.floor(tSim/10),0,prof.length-1);
      const p0=prof[idx],p1=prof[Math.min(prof.length-1,idx+1)];
      const f=p1.t>p0.t?clip((tSim-p0.t)/(p1.t-p0.t),0,1):0;
      const pu=(p0.u+(p1.u-p0.u)*f)*S, pv=(p0.v+(p1.v-p0.v)*f)*S;
      const alt=Math.round(p0.alt_m+(p1.alt_m-p0.alt_m)*f);
      const mach=(p0.mach+(p1.mach-p0.mach)*f).toFixed(2);
      const hdg=(p0.heading_deg-90)*Math.PI/180;

      const w1=plan.wave_bands?.wave1||[60,120];
      if(tSim>=w1[0]&&tSim<=w1[1]+75){
        const ex=p0.primary_u*S, ey=p0.primary_v*S;
        const pulse=0.5+0.5*Math.sin(tSim*0.6);
        c.save();
        c.strokeStyle=`rgba(255,112,96,${0.45+0.35*pulse})`;c.lineWidth=2;c.setLineDash([6,5]);
        c.beginPath();c.moveTo(ex,ey);c.lineTo(pu,pv);c.stroke();c.setLineDash([]);
        const frac=clip((tSim-w1[0])/Math.max(18,w1[1]-w1[0]),0.08,0.92);
        const mx=ex+(pu-ex)*frac, my=ey+(pv-ey)*frac;
        c.fillStyle='#ff6e5e';c.beginPath();c.arc(mx,my,4.2,0,2*Math.PI);c.fill();
        c.restore();
      }

      c.save();c.translate(pu,pv);c.rotate(hdg);
      c.shadowColor='#00e5ff';c.shadowBlur=10;
      c.fillStyle='#ffffff';c.strokeStyle='#05131d';c.lineWidth=1.4;
      c.beginPath();c.moveTo(11,0);c.lineTo(-7,-8);c.lineTo(-3,0);c.lineTo(-7,8);c.closePath();
      c.fill();c.stroke();c.restore();

      c.save();c.font='bold 10.5px Consolas, monospace';
      const hud='M'+mach+' · '+(alt/1000).toFixed(1)+'km';
      const hw=Math.ceil(c.measureText(hud).width+10),hh=15;
      const box=placePill([[pu-hw/2,pv+14],[pu-hw/2,pv-28],[pu+14,pv-8],[pu-hw-14,pv-8]],hw,hh,occupied,pu-hw/2,pv+14,pu,pv);
      layoutPills.push({kind:'hud',id:0,...box});
      c.fillStyle='#061522eb';c.fillRect(box.x,box.y,box.w,box.h);
      c.strokeStyle=cyan;c.lineWidth=1;c.strokeRect(box.x,box.y,box.w,box.h);
      c.fillStyle='#e8fbff';c.fillText(hud,box.x+5,box.y+11);
      c.restore();
    }

    this.el.__routeLayout={
      S,ox,oy,
      bubbles:bubbles.map(b=>({id:b.ms.id,x:b.x,y:b.y,clientX:ox+b.x,clientY:oy+b.y})),
      pills:layoutPills,
    };
  }
  draw(){
    if(!this.view||!this.w||!this.overlay)return;
    const c=this.ctx,S=this.S,[ox,oy]=this.origin,view=this.view,g=view.g;
    c.setTransform(this.dpr,0,0,this.dpr,0,0);c.clearRect(0,0,this.w,this.h);
    c.save();c.translate(ox,oy);c.beginPath();c.rect(0,0,S,S);c.clip();
    c.imageSmoothingQuality='high';c.drawImage(this.base,0,0,S,S);
    if(this.terrain){
      c.save();c.scale(S,S);c.strokeStyle='#ffffff';
      c.globalAlpha=.10*clip((S-250)/400,.4,1);c.lineWidth=1/S;c.stroke(this.terrain.minor);
      c.globalAlpha=.21;c.lineWidth=1.4/S;c.stroke(this.terrain.major);
      c.restore();
    }
    const layer=(img,part)=>{
      if(part<=0)return;
      c.save();c.globalAlpha=part*(this.opt?.layer===9?.48:1);c.imageSmoothingQuality='high';c.drawImage(img,0,0,S,S);
      if(this.opt?.layer!==9)for(const [path,color,dashed] of img.lines){
        c.save();c.scale(S,S);c.lineJoin=c.lineCap='round';c.lineWidth=1.75/S;c.strokeStyle=color;
        c.setLineDash(dashed?[7/S,6/S]:[]);c.stroke(path);c.restore();
      }
      c.restore();
    };
    const f=1-(1-this.fade)**2;
    if(this.old)layer(this.old,1-f);
    layer(this.overlay,this.old?f:1);
    // Hairlines sit on device pixels, so they stay one even line at any zoom and display scale.
    const snap=(v,o)=>(Math.round((v+o)*this.dpr)+.5)/this.dpr-o;
    c.lineWidth=1/this.dpr;c.strokeStyle='#d4ecff40';
    c.beginPath();
    for(let i=0;i<=8;i++){
      const x=snap(i*S/8,ox),y=snap(i*S/8,oy);c.moveTo(0,y);c.lineTo(S,y);c.moveTo(x,0);c.lineTo(x,S);
    }
    c.stroke();
    c.font='500 12px "Space Grotesk Web", Consolas, monospace';c.fillStyle='#f2f6f7c8';
    c.shadowColor='#071623';c.shadowBlur=3;
    for(let i=0;i<8;i++){
      c.fillText(String.fromCharCode(65+i),5,(i+.5)*S/8+3);
      c.fillText(String(i+1),(i+.5)*S/8-4,13);
    }
    heads(c,view,this.opt,S);
    const screen=(x,z)=>uv([x,z],this.bounds).map(v=>v*S);
    if(this.mark){
      for(const [t,x,z] of this.layout.bomb){
        const [u,v]=screen(x,z);
        c.save();c.translate(u,v);c.rotate(Math.PI/4);
        c.fillStyle='#111b26b8';c.strokeStyle=t===1?cyan:coral;
        c.lineWidth=1.5;c.fillRect(-3,-3,6,6);c.strokeRect(-3,-3,6,6);c.restore();
      }
      for(const [t,x,z,p,q] of this.layout.af){
        const [u,v]=screen(x,z),[a,b]=screen(p,q);
        c.lineCap='square';
        c.beginPath();c.moveTo(u,v);c.lineTo(a,b);
        c.lineWidth=7;c.strokeStyle='#08131e';c.stroke();c.lineWidth=4;c.strokeStyle=t===1?cyan:coral;c.stroke();
        c.setLineDash([2.5,3]);c.lineWidth=1;c.strokeStyle='#081e2c';c.stroke();c.setLineDash([]);
      }
      for(const [t,x,z,dx,dz,bomber] of this.layout.spawn){
        if(bomber&&this.zoom<2)continue;
        const [u,v]=screen(x,z),[a,b]=screen(x-dx/2,z-dz/2),[h,j]=screen(x+dx/2,z+dz/2);
        c.strokeStyle=t===1?cyan:coral;c.fillStyle='#0c1a27';c.lineWidth=1.5;
        c.setLineDash([3,4]);c.beginPath();c.moveTo(a,b);c.lineTo(h,j);c.stroke();c.setLineDash([]);
        c.save();c.translate(u,v);c.rotate(Math.atan2(S/2-v,S/2-u));
        c.beginPath();c.moveTo(8,0);c.lineTo(-6,-6);c.lineTo(-3,0);c.lineTo(-6,6);c.closePath();c.fill();c.stroke();c.restore();
        if(!bomber){
          c.font='bold 12px Consolas, monospace';c.fillStyle='#07131ad9';c.fillRect(u-13,v-27,26,15);
          c.fillStyle=c.strokeStyle;c.fillText('T'+t,u-7,v-16);
        }
      }
    }
    if(this.opt?.layer===9)this.drawRouteLayer(c,S,ox,oy);
    const pointer=this.cursor?this.toMap(this.cursor):this.pin;
    let read;
    if(pointer&&pointer.every(v=>v>=0&&v<1)){
      const R=readGrid(g,this.zoom),[col,row]=pointer.map(v=>Math.floor(v*R)),size=S/R,u=col*size,v=row*size;
      read=readCell(view,col,row,R);
      c.lineWidth=3.5;c.strokeStyle='#05131dcc';c.strokeRect(u,v,size,size);
      c.lineWidth=1.5;c.strokeStyle='#ffffff';c.strokeRect(u,v,size,size);
      const cell=read.cell;
      if(cell.m&&this.opt.layer===4){
        const [a,b]=screen(cell.x/cell.m,cell.z/cell.m),dx=u+size/2-a,dy=v+size/2-b;
        c.fillStyle=gold;c.beginPath();c.arc(a,b,4,0,2*Math.PI);c.fill();
        arrow(c,a,b,dx,dy,Math.hypot(dx,dy),gold,2.6);
      }
      read.name=squareName(col,row,R);read.box=[ox+u,oy+v,size];
      read.pinned=!this.cursor;read.spoken=this.spoken;
    }
    this.spoken=false;
    c.restore();
    this.inspect(read);
    c.save();c.font='bold 11px Consolas, monospace';c.fillStyle=white;
    const span=this.bounds[2]-this.bounds[0],px=S*1000/span;
    const km=[.5,1,2,5,10,20,40,80].filter(d=>px*d<Math.min(this.w*.23,104)).at(-1)||.5;
    const l=Math.max(0,ox)+17,h=this.h-18;
    c.shadowColor='#08121b';c.shadowBlur=4;
    c.fillText(km+' km',l,h-7);
    c.lineWidth=2;c.strokeStyle=white;c.beginPath();c.moveTo(l,h-4);c.lineTo(l,h);c.lineTo(l+km*px,h);c.lineTo(l+km*px,h-4);c.stroke();
    const x=Math.max(0,ox)+34;
    c.fillText('N',x-3,35);arrow(c,x,61,0,-1,21,'white');
    c.restore();
  }
}


export class ProfileChart {
  constructor(canvas,onScrub,onHover,onScrubEnd){
    this.el=canvas;this.ctx=canvas.getContext('2d');this.onScrub=onScrub;this.onHover=onHover;this.onScrubEnd=onScrubEnd;
    this.plan=null;this.simTime=0;this.hoverTime=null;this.dragging=false;
    this.ro=new ResizeObserver(e=>this.resize(e.at(-1)));
    try{this.ro.observe(canvas,{box:'device-pixel-content-box'});}catch{this.ro.observe(canvas);}
    const toTime=e=>{
      const b=canvas.getBoundingClientRect(),padL=34,padR=30;
      const f=clip((e.clientX-b.left-padL)/Math.max(10,b.width-padL-padR),0,1);
      return Math.round(f*540);
    };
    canvas.addEventListener('pointerdown',e=>{
      if(e.pointerType==='mouse'&&e.button!==0)return;
      this.dragging=true;this.hoverTime=null;
      canvas.setPointerCapture(e.pointerId);
      this.onScrub(toTime(e),true);
    });
    canvas.addEventListener('pointermove',e=>{
      if(this.dragging){
        this.onScrub(toTime(e),true);
      }else if(e.pointerType==='mouse'){
        this.hoverTime=toTime(e);
        this.draw();
        if(this.onHover)this.onHover(this.hoverTime);
      }
    });
    canvas.addEventListener('pointerleave',()=>{
      if(!this.dragging&&this.hoverTime!==null){
        this.hoverTime=null;
        this.draw();
        if(this.onHover)this.onHover(null);
      }
    });
    for(const ev of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(ev,()=>{
      if(this.dragging){
        this.dragging=false;
        if(this.onScrubEnd)this.onScrubEnd();
      }
    });
    canvas.addEventListener('keydown',e=>{
      if(!this.plan)return;
      let next=null;
      if(e.key==='ArrowLeft')next=clip(this.simTime-10,0,540);
      else if(e.key==='ArrowRight')next=clip(this.simTime+10,0,540);
      else if(e.key==='Home')next=0;
      else if(e.key==='End')next=540;
      if(next===null)return;
      e.preventDefault();
      this.onScrub(next,true);
      if(this.onScrubEnd)this.onScrubEnd();
    });
    this.resize();
  }
  resize(entry){
    const w=this.el.clientWidth,h=this.el.clientHeight;
    if(!w||!h)return;
    this.w=w;this.h=h;this.dpr=fitCanvas(this.el,entry);
    this.draw();
  }
  setData(plan,simTime){
    this.plan=plan;this.simTime=simTime??0;this.draw();
  }
  draw(){
    if(!this.w||!this.h||!this.plan?.profile?.length)return;
    const c=this.ctx,w=this.w,h=this.h,pL=34,pR=30,pT=10,pB=18;
    const pw=w-pL-pR,ph=h-pT-pB,prof=this.plan.profile;
    const maxAlt=Math.max(10000,...prof.map(p=>p.alt_m+600));
    const tx=t=>pL+(t/540)*pw;
    const ay=a=>pT+ph*(1-clip(a/maxAlt,0,1));
    const my=m=>pT+ph*(1-clip((m-0.4)/1.25,0,1));

    c.setTransform(this.dpr,0,0,this.dpr,0,0);
    c.clearRect(0,0,w,h);

    // Wave / MCM Regime Shaded Bands
    const wb=this.plan.wave_bands||{wave1:[65,115],mcm:[80,145],recommit:[145,210],harvest:[210,510]};
    let labelEnd=0;
    const band=(a,b,col,lbl)=>{
      const x0=tx(a),x1=tx(b);
      c.fillStyle=col;c.fillRect(x0,pT,Math.max(2,x1-x0),ph);
      c.font='11px "Noto Sans SC Web", sans-serif';c.fillStyle='#a8c3d8a0';
      const w=c.measureText(lbl).width;
      if(x0+3>labelEnd&&x1-x0>w+6){c.fillText(lbl,x0+3,pT+11);labelEnd=x0+w+9;}
    };
    band(wb.wave1[0],wb.wave1[1],'rgba(255,200,107,0.11)','首波压制');
    band(wb.mcm[0],wb.mcm[1],'rgba(255,110,96,0.14)','MCM 规避');
    band(wb.recommit[0],wb.recommit[1],'rgba(197,153,255,0.10)','回身反打');
    band(wb.harvest[0],wb.harvest[1],'rgba(85,240,178,0.07)','残局收割');

    // Horizontal grid lines
    c.strokeStyle='#243546';c.lineWidth=0.7;c.font='11px "Space Grotesk Web", Consolas, monospace';c.fillStyle='#7e97ad';
    for(const km of [0,3,6,9]){
      const y=ay(km*1000);
      c.beginPath();c.moveTo(pL,y);c.lineTo(pL+pw,y);c.stroke();
      c.fillText(km+'k',4,y+3);
    }
    // Right Mach ticks
    c.fillStyle='#d9b266';
    for(const m of [0.8,1.2,1.5]){
      const y=my(m);c.fillText('M'+m.toFixed(1),pL+pw+3,y+3);
    }

    // Shaded Authentic Terrain Cross-Section (mean + peak ridge)
    c.beginPath();c.moveTo(tx(prof[0].t),pT+ph);
    for(const p of prof)c.lineTo(tx(p.t),ay(p.terrain_peak_m));
    c.lineTo(tx(prof.at(-1).t),pT+ph);c.closePath();
    c.fillStyle='rgba(128,150,168,0.28)';c.fill();
    c.beginPath();
    prof.forEach((p,i)=>i?c.lineTo(tx(p.t),ay(p.terrain_peak_m)):c.moveTo(tx(p.t),ay(p.terrain_peak_m)));
    c.strokeStyle='#7a95ab';c.lineWidth=1.1;c.stroke();

    // Mach curve (gold dashed)
    c.save();c.setLineDash([4,3]);c.beginPath();
    prof.forEach((p,i)=>i?c.lineTo(tx(p.t),my(p.mach)):c.moveTo(tx(p.t),my(p.mach)));
    c.strokeStyle=gold;c.lineWidth=1.5;c.stroke();c.restore();

    // Ownship Altitude ASL curve (cyan)
    c.beginPath();
    prof.forEach((p,i)=>i?c.lineTo(tx(p.t),ay(p.alt_m)):c.moveTo(tx(p.t),ay(p.alt_m)));
    c.strokeStyle=cyan;c.lineWidth=2.3;c.stroke();

    // Milestone markers
    for(const ms of this.plan.milestones||[]){
      const x=tx(ms.t),y=ay(ms.alt_m);
      c.beginPath();c.arc(x,y,4,0,2*Math.PI);
      c.fillStyle=phaseColors[ms.phase]||cyan;c.fill();
      c.strokeStyle='#09131d';c.lineWidth=1.2;c.stroke();
    }

    // Hover preview hairline (does not mutate active simTime)
    if(this.hoverTime!==null&&!this.dragging){
      const hx=tx(clip(this.hoverTime,0,540));
      c.save();
      c.setLineDash([3,3]);
      c.strokeStyle=getComputedStyle(document.documentElement).getPropertyValue('--accent').trim()||'#fff100'; // hover hairline in the visitor's accent
      c.globalAlpha=.6;
      c.lineWidth=1.1;
      c.beginPath();c.moveTo(hx,pT);c.lineTo(hx,pT+ph);c.stroke();
      c.restore();
    }

    // Active scrub cursor
    const cx=tx(clip(this.simTime,0,540));
    c.strokeStyle='#ffffffcc';c.lineWidth=1.2;
    c.beginPath();c.moveTo(cx,pT);c.lineTo(cx,pT+ph);c.stroke();

    // Bottom time labels
    c.fillStyle='#89a1b6';c.font='11px "Space Grotesk Web", Consolas, monospace';
    for(const [t,lbl] of [[0,'0:00'],[90,'1:30'],[180,'3:00'],[300,'5:00'],[420,'7:00'],[540,'9:00']]){
      c.fillText(lbl,tx(t)-(t===540?22:t===0?0:10),h-4);
    }
  }
}
