import {uv,xz} from './tactical-model.js';
const cyan='#58e4ff',coral='#ff8276',gold='#ffc86b',white='#e8f4ff';
const colors=[[37,210,255],[255,92,80]], neg=[249,103,91],pos=[79,239,175];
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
function heat(view,o) {
  const g=view.g, k=4,n=g*k,canvas=surface(n),c=canvas.getContext('2d',{willReadFrequently:true});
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
    const x=(i%g+.5)*k,y=(Math.floor(i/g)+.5)*k;
    for(let r=Math.max(-radius,-y);r<=Math.min(n-1-y,radius);r++){
      const from=(y+r)*n+x,s=bell[r+radius];
      for(let l=Math.max(-radius,-x);l<=Math.min(n-1-x,radius);l++){
        const coeff=s*bell[l+radius],id=from+l;
        a[id]+=u*coeff;b[id]+=v*coeff;mass[id]+=w*coeff;
        peak=Math.max(peak,mass[id]);
      }
    }
  }
  const img=c.createImageData(n,n);
  if(peak)for(let i=0;i<n*n;i++){
    const u=a[i],v=b[i],m=mass[i];
    if(m<.001*peak)continue;
    let intensity=Math.pow(clip(m/peak),.42),color;
    if(o.layer===2){
      const t=clip(Math.log1p(u/Math.max(1e-9,v)/60)/5.2);
      color=t<.5?mix([21,217,211],[104,157,248],t*2):mix([104,157,248],[255,200,104],2*t-1);
    }else if(o.layer===3&&o.mode===2||o.layer===6){
      color=mix(neg,pos,clip(u/Math.max(v,1e-10)));
    }else if(o.layer===7){
      color=u>0?pos:neg;
      intensity*=Math.pow(clip(Math.abs(u)/m),.45);
    }else{
      color=mix(...colors,v/Math.max(1e-10,u+v));
      if(o.layer===5){
        const band=Math.sqrt(m/peak)*5;
        if(Math.abs(band-Math.round(band))<.075&&band>.8){intensity=1;color=mix(color,[255,255,255],.62);}
        else intensity*=.75;
      }
    }
    const j=i*4;
    for(let k=0;k<3;k++)img.data[j+k]=color[k]+Math.max(0,intensity-.76)*138;
    img.data[j+3]=clip(intensity*1.32)*221;
  }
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

export class MapView {
  constructor(canvas,inspect){
    this.el=canvas;this.ctx=canvas.getContext('2d',{willReadFrequently:true});this.inspect=inspect;
    this.center=[.5,.5];this.zoom=1;this.mark=true;this.pointers=new Map();
    this.ro=new ResizeObserver(()=>this.resize());this.ro.observe(canvas);
    canvas.addEventListener('wheel',e=>{
      e.preventDefault();this.scale(Math.exp(clip(-e.deltaY*.0016,-.6,.6)),this.local(e));
    },{passive:false});
    canvas.addEventListener('pointerdown',e=>{
      canvas.setPointerCapture(e.pointerId);
      this.pointers.set(e.pointerId,this.local(e));this.move(this.local(e));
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
      this.move(point);
    });
    for(const k of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(k,e=>this.pointers.delete(e.pointerId));
    canvas.addEventListener('pointerleave',e=>{if(e.pointerType==='mouse'&&!this.pointers.size)this.move(null);});
    canvas.addEventListener('dblclick',e=>this.scale(this.zoom>3?.25:2,this.local(e)));
    canvas.addEventListener('keydown',e=>{
      const p={ArrowLeft:[-32,0],ArrowUp:[0,-32],ArrowRight:[32,0],ArrowDown:[0,32]}[e.key];
      if(p)this.pan(...p);else if(['+','=','-'].includes(e.key))this.scale(e.key==='-'?.8:1.25);
      else if(e.key==='Home')this.reset();else return;
      e.preventDefault();
    });
    this.resize();
  }
  local(e){const b=this.el.getBoundingClientRect();return[e.clientX-b.left,e.clientY-b.top];}
  resize(){
    const w=this.el.clientWidth,h=this.el.clientHeight;
    if(!w||!h)return;
    this.w=w;this.h=h;this.dpr=Math.min(2,window.devicePixelRatio||1);
    this.el.width=Math.round(w*this.dpr);this.el.height=Math.round(h*this.dpr);
    this.draw();
  }
  get S(){return this.zoom*Math.min(this.w,this.h);}
  get origin(){return [this.w/2-this.center[0]*this.S,this.h/2-this.center[1]*this.S];}
  reset(){this.zoom=1;this.center=[.5,.5];this.move(null);}
  scale(factor,p=[this.w/2,this.h/2]) {
    const start=this.S;this.zoom=clip(this.zoom*factor,1,8);
    this.center=this.center.map((v,i)=>v+(p[i]-[this.w,this.h][i]/2)*(1/start-1/this.S));
    this.pan(0,0);
  }
  pan(dx,dy){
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
      this.center=[.5,.5];this.zoom=1;
    }
  }
  update(data,opts) {
    this.view=data;this.opt={...opts};this.overlay=heat(data,opts);
    this.draw();
  }
  draw(){
    if(!this.view||!this.w)return;
    const c=this.ctx,S=this.S,[ox,oy]=this.origin,view=this.view,g=view.g;
    c.setTransform(this.dpr,0,0,this.dpr,0,0);c.clearRect(0,0,this.w,this.h);
    c.save();c.translate(ox,oy);c.beginPath();c.rect(0,0,S,S);c.clip();
    c.drawImage(this.base,0,0,S,S);
    c.drawImage(this.overlay,0,0,S,S);
    c.lineWidth=.65;c.strokeStyle='#d4ecff32';
    c.beginPath();
    for(let i=0;i<=8;i++){
      const f=i*S/8;c.moveTo(0,f);c.lineTo(S,f);c.moveTo(f,0);c.lineTo(f,S);
    }
    c.stroke();
    c.font='10px Consolas, monospace';c.fillStyle='#e6f2f3a0';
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
    const pointer=this.cursor?.map((p,i)=>(p-[ox,oy][i])/S);
    let read;
    if(pointer&&pointer.every(v=>v>=0&&v<1)){
      const [x,y]=pointer.map(v=>Math.floor(v*g)),i=y*g+x,cell=view.combined[i];
      const u=x*S/g,v=y*S/g;
      c.lineWidth=1;c.strokeStyle='#f5faffb3';c.strokeRect(u,v,S/g,S/g);
      if(cell&&cell.m&&this.opt.layer===4){
        const [a,b]=screen(cell.x/cell.m,cell.z/cell.m),dx=u+S/g/2-a,dy=v+S/g/2-b;
        c.fillStyle=gold;c.beginPath();c.arc(a,b,4,0,2*Math.PI);c.fill();
        arrow(c,a,b,dx,dy,Math.hypot(dx,dy),gold,2.6);
      }
      read={xy:xz(pointer,this.bounds),cell,teams:view.points[i],i};
    }
    c.restore();
    this.inspect(read);
    c.save();c.font='bold 11px Consolas, monospace';c.fillStyle=white;
    const span=this.bounds[2]-this.bounds[0],px=S*1000/span;
    const km=[.5,1,2,5,10,20,40,80].filter(d=>px*d<Math.min(this.w*.23,104)).at(-1)||.5;
    const l=Math.max(0,ox)+17,h=this.h-18;
    c.shadowColor='#08121b';c.shadowBlur=4;
    c.fillText(km+' km',l,h-7);
    c.lineWidth=2;c.strokeStyle=white;c.beginPath();c.moveTo(l,h-4);c.lineTo(l,h);c.lineTo(l+km*px,h);c.lineTo(l+km*px,h-4);c.stroke();
    const x=Math.max(0,ox)+20;
    c.fillText('N',x-3,23);arrow(c,x,49,0,-1,21,'white');
    c.restore();
  }
}
