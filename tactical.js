import {unpack,cells,viewTime,compass} from './tactical-model.js';
import {MapView} from './tactical-draw.js';

const $=id=>document.getElementById(id), N=n=>Math.round(n).toLocaleString('en-US');
const pct=(n,d)=>d?(100*n/d).toFixed(1)+'%':'—',ratio=(n,d)=>d?(n/d).toFixed(2):n?N(n)+' / 0':'—';
const settings={scene:0,scope:3,era:'2.63',br:'top',layer:1,team:0,alt:-1,time:-2,mode:0,cls:0,cause:0};
const layers=[
  ['双方走位','M3 17q3-9 9-6t9-6m-6 0h6v6M3 21q3-7 9-5t9-3','双方走位与航向','每 5 秒采样一次，颜色表示双方停留密度。箭头为邻域平均地速方向。'],
  ['高度分布','M3 17l9 5 9-5M3 12l9 5 9-5M3 7l9 5 9-5-9-5z','高度分布','颜色表示平均估算离地高度，亮度表示样本量。低空分层只描述已记录的飞行高度。'],
  ['空空发射','M4 20l14-14m-8-1 10-1-1 10M4 8h4m8 12v-4','空空发射位置','仅计有空空类别证据的玩家发射。一次发射至多关联一次玩家击落。无名发射可能因缺少击杀证据而被排除，转化率可能偏高。'],
  ['死亡分布','M3 12h5l3-8 3 16 3-8h4M4 5h2m12 14h2','死亡分布与来向','轻触或悬停查格。金色箭头从关联发射的平均位置指向死亡格中心。无归因事件可能包括坠毁、退出等情况。'],
  ['首次被锁','M12 2a10 10 0 1 0 10 10M12 7a5 5 0 1 0 5 5M12 12 21 3','首次被锁分布','按每侧出战人数归一化，等值线表示首次可核验被锁的分布。无目标编号或位置不符的记录已排除，空白处不代表安全。'],
  ['规避存活','M12 2 3 6v5q0 7 9 11 9-4 9-11V6zM8 12l3 3 5-6','干扰后存活','被对手锁定后 5 秒内记录干扰投放，3 秒去重，观察后续 15 秒。只统计结局可见的窗口。规避记分属于整场，无法归因于单次操作。'],
  ['胜负走廊','M5 21V9m0 0 4 4M5 9 1 13m17-10v12m0 0 4-4m-4 4-4-4','胜负走位差值','按胜负双方各自总采样点归一化，经验贝叶斯收缩低样本差值。路线按开局 0:30–2:00 平均侧偏分组，高度优先。'],
  ['出生边对比','M4 5h16M12 3v18M3 14l3-8 3 8zm12 0 3-8 3 8zM8 21h8','出生边对比','按本布局双方出生点的相对方位统计。首轮为前 150 秒的玩家互相击落。K/D 为总击落数除以总死亡数。推荐按对局样本胜率排序。']
];
const routeNames=['左翼','中路','右翼','高空'];
let manifest,pack,view,bitmap,item,coarse,detail=false,version=0,timer;
const viewer=new MapView($('map'),read);
function tabs(id,items,key){
  const el=$(id);
  el.replaceChildren();
  for(const [code,name] of items){
    const btn=document.createElement('button');btn.textContent=name;
    btn.setAttribute('aria-pressed',String(settings[key]===code));btn.dataset.code=code;
    btn.onclick=()=>{
      if(key==='time')stop();
      settings[key]=code;
      if(key==='scope'&&code!==3){settings.era='2.63';$('era').value=settings.era;}
      update();
    };
    el.append(btn);
  }
}
function controls(){
  tabs('scope',[[0,'1天'],[1,'1周'],[2,'1月'],[3,'1版本'],[4,'全部']],'scope');
  $('era').disabled=settings.scope!==3;
  tabs('team',[[0,'双方'],[1,'T1 蓝方'],[2,'T2 红方']],'team');
  tabs('alt',[[-1,'全高度'],[0,'<60'],[1,'60–500'],[2,'500–5k'],[3,'>5k']],'alt');
  tabs('segments',[[-2,'开局'],[-1,'中段'],[-3,'全场']],'time');
  $('time').textContent=viewTime(settings.time);
  $('slider').value=Math.max(0,settings.time);
  $('slider').setAttribute('aria-valuetext',viewTime(settings.time));
  $('subFilters').replaceChildren();
  const extra=(items,key='mode')=>{
    const a=document.createElement('div');a.id=key;a.className='tabs';$('subFilters').append(a);tabs(key,items,key);
  };
  switch(settings.layer){
    case 3:
      extra([[0,'全部发射'],[1,'致死发射'],[2,'击杀转化率']]);
      extra([[0,'全部'],[1,'ARH'],[2,'SARH'],[3,'IR']],'cls');break;
    case 4:extra([[0,'全部'],[4,'雷达弹'],[5,'红外 / 炮'],[6,'无归因']],'cause');break;
    case 6:extra([[0,'15 秒存活'],[1,'存活且有规避记分']]);break;
    case 8:extra([[0,'死亡热点'],[1,'首轮死亡']]);break;
  }
  const l=settings.layer;
  for(const b of $('layers').children)b.setAttribute('aria-pressed',String(+b.dataset.layer===l));
  $('layerName').textContent=layers[l-1][2];
  $('layerNo').textContent='0'+l+' / 08';
  $('help').textContent=layers[l-1][3];
  const legend=l===2?['低空','高空','altitude']:l===7?['败方偏多','胜方偏多','diverge']:
    l===6||l===3&&settings.mode===2?['低比例','高比例','diverge']:['T1 蓝方','T2 红方',''];
  $('legend').innerHTML='<span>'+legend[0]+'</span><i class="'+legend[2]+'"></i><span>'+legend[1]+'</span>';
}
function read(hit) {
  if(!view)return;
  const g=view.g,layer=settings.layer;
  if(!hit){
    $('readout').innerHTML='<span>轻触 / 悬停查格</span><span>'+N(view.total)+' 样本</span><span>'+g+' × '+g+' 网格</span>';
    return;
  }
  const [x,z]=hit.xy,c=hit.cell;
  let label='X '+N(x)+' · Z '+N(z)+' m';
  let msg=c?'n '+N(c.n)+'　AGL ≈ '+N(c.h/c.n)+' m':'该格无样本';
  let more='';
  if(c){
    if(layer===3)more='击杀 '+N(c.m)+' · '+pct(c.m,c.n);
    if(layer===4)more=c.m?'来向源 '+N(c.x/c.m)+' / '+N(c.z/c.m)+' m · n '+N(c.m):'无关联来向';
    if(layer===5)more='均值 '+N(c.m/c.n)+' s · '+hit.teams.map((p,t)=>pct(p.n,view.stats.sides[t][3])).join(' / ');
    if(layer===6)more='窗口占比 '+pct(settings.mode?c.q:c.m,c.n);
    if(layer===7)more='胜负差 '+(view.eb.diff(c)*100).toFixed(3)+' pp';
    if(layer===8)more='首轮 '+N(c.q);
    if(layer===1||layer===2)more='T1 '+N(hit.teams[0].n)+' / T2 '+N(hit.teams[1].n);
  }
  $('readout').innerHTML='<b>'+label+'</b><span>'+msg+'</span><span class="gold">'+more+'</span>';
}
function results(){
  const l=settings.layer,m=settings.mode,{stats,totals}=view,{sides,routes,matches}=stats;
  const layout=pack.meta.layouts[settings.scene];
  $('match').innerHTML='<b>'+N(matches)+'</b> 场 · '+N(sides[0][3]+sides[1][3])+' 人次';
  const captions=['','采样点','平均 AGL','发射记录','死亡记录','首次被锁','窗口占比','胜方采样点','出生边胜率'];
  let title=captions[l];
  if(l===3)title=['发射记录','致死发射','击杀转化率'][m];
  const cards=totals.map((c,t)=>{
    const a=sides[t],value=[null,N(c.n),c.n?N(c.h/c.n)+' m':'—',[N(c.n),N(c.m),pct(c.m,c.n)][m],N(c.n),pct(c.n,a[3]),pct(m?c.q:c.m,c.n),N(c.m),pct(a[1],a[2])][l];
    const sub=[null,'采样占比 '+pct(c.n,view.total),N(c.n)+' 点','击杀 '+N(c.m)+' / '+N(c.n),'来向 '+N(c.m)+' / '+N(c.n),
      N(c.n)+' / '+N(a[3]),N(m?c.q:c.m)+' / '+N(c.n),'败方 '+N(c.q-c.m),'胜 '+N(a[1])+' / '+N(a[2])][l];
    return '<div class="metric"><small class="t'+(t+1)+'">T'+(t+1)+' · '+compass(layout,t+1)+'侧</small><strong>'+value+'</strong><span>'+sub+'</span></div>';
  }).join('');
  const line=(a,b)=>'<div class="summary"><span>'+a+'</span><b>'+b+'</b></div>';
  let html='<h3>'+title+'</h3><div class="metrics">'+cards+'</div>';
  if(l===3)html+=line('已核验发射 / 引导轨迹',N(stats.guided-stats.excluded)+' / '+N(stats.guided));
  if(l===5)html+=line('平均首锁时刻',totals.map(c=>c.n?N(c.m/c.n)+' s':'—').join(' / '));
  if(l===6)html+=line('存活且有规避记分',totals.map(c=>N(c.q)).join(' / '));
  if(l===7||l===8){
    const rates=sides.map(s=>s[2]?s[1]/s[2]:NaN);
    const weaker=rates[0]<rates[1]?0:rates[1]<rates[0]?1:-1;
    if(l===8){
      html+=line('首轮击落 / 被击落',sides.map(s=>s[6]+' / '+s[7]).join('　·　'));
      html+=line('玩家击落比',sides.map(s=>ratio(s[4],s[5])).join('　·　'));
      if(weaker>=0) {
        const best=routes.slice(4*weaker,4*weaker+4).map((r,i)=>({r,i})).filter(v=>v.r[2]>0)
          .sort((a,b)=>b.r[1]/b.r[2]-a.r[1]/a.r[2])[0];
        if(best)html+='<div class="insight">T'+(weaker+1)+' 历史胜率最高的路线为'+routeNames[best.i]+'，胜率 '+pct(best.r[1],best.r[2])+'（'+N(best.r[2])+' 人次）。'+(best.r[2]<30?'样本偏少。':'')+'</div>';
      }
    }else html+=line('收缩先验样本量',view.eb.prior.toFixed(1));
    const t=settings.team||(l===8&&weaker>=0?weaker+1:0);
    const r=routeNames.map((name,i)=>{
      const a=routes[i].map((x,j)=>t===1?x:t===2?routes[i+4][j]:x+routes[i+4][j]);
      return '<tr><td>'+name+'</td><td>'+N(a[0])+'</td><td>'+pct(a[1],a[2])+'</td><td>'+ratio(a[3],a[4])+'</td><td>'+pct(a[5],a[0])+'</td></tr>';
    });
    html+='<h3 style="margin-top:12px">'+(t?'T'+t:'双方')+' · 开局路线</h3><table><thead><tr><th>路线</th><th>人次</th><th>胜率</th><th>K/D</th><th>存活</th></tr></thead><tbody>'+r.join('')+'</tbody></table>';
  }else {
    html+=line('双方出战',sides.map(a=>N(a[3])).join(' / '));
    html+=line('双方胜率',sides.map(a=>pct(a[1],a[2])).join(' / '));
  }
  $('results').innerHTML=html;
  $('source').textContent=(pack.meta.source==='HM2'?'HM2 高度图':'地形网格')+' · '+pack.meta.step+' m 采样。机场、建筑和水面存在偏差。胜率与路线卡按布局、房间 BR 和时期统计。';
}
function update(){
  if(!pack)return;
  view=cells(pack,settings);
  const t0=performance.now();
  controls();
  const t1=performance.now();
  viewer.setBase(bitmap,pack.meta.bounds,pack.meta.layouts[settings.scene],item.lum);
  const t2=performance.now();
  viewer.update(view,settings);
  const t3=performance.now();
  results();
  $('map').dataset.phases=[t1-t0,t2-t1,t3-t2,performance.now()-t3].map(Math.round).join(',');
  $('quality').textContent=detail?'精细 '+pack.meta.g+'² / 返回':item.detail?'精细 '+item.detail.g+'² ↗':'网格 '+view.g+'²';
  $('quality').disabled=!item.detail;
  const empty=view.total===0||settings.layer===3&&settings.mode===1&&!view.totals.some(c=>c.m)||
    settings.layer===8&&settings.mode===1&&!view.totals.some(c=>c.q);
  $('loading').hidden=!empty;
  if(empty)$('loading').textContent=view.stats.matches?'该筛选下暂无事件':'此布局在所选范围内没有对局';
}
function stop(){
  clearInterval(timer);timer=null;$('play').textContent='▶';$('play').setAttribute('aria-label','播放时间轴');
}
function tick(){settings.time=settings.time<0?0:(settings.time+1)%12;update();}
function problem(e){
  $('loading').hidden=false;$('loading').textContent=e.message;
  $('status').textContent='载入失败';console.error(e);
}
async function load(id,full=false) {
  stop();
  const seq=++version,stamp=performance.now(),choice=manifest.levels.find(v=>v.id===id);
  const desc=full?choice.detail:choice;
  if(!desc||!/^[a-z0-9_-]+$/.test(id))throw Error('地图不存在');
  $('loading').hidden=false;$('loading').textContent='正在载入地图…';$('quality').disabled=true;
  const same=item?.id===id;
  const picture=same?bitmap:fetch('tm-'+id+'.webp').then(r=>{if(!r.ok)throw Error('底图读取失败');return r.blob();}).then(b=>createImageBitmap(b));
  const source=!full&&same?coarse:fetch((full?'tmd-':'tm-')+id+'.bin.gz?v='+desc.sha256.slice(0,12)).then(r=>unpack(r,desc));
  const [next,photo]=await Promise.all([source,picture]);
  const decodeMs=performance.now()-stamp;
  if(seq!==version){if(!same)photo.close();return;}
  if(next.meta.id!==id||next.meta.asof!==manifest.asof)throw Error('地图快照已更新，请刷新');
  if(!same){
    bitmap?.close();bitmap=photo;settings.scene=0;
    $('scene').replaceChildren(...next.meta.layouts.map((l,i)=>{
      const label=/spaceport/i.test(l.mission)?'航天港':/_ec_/i.test(l.mission)?'大型战场':/_alt_/i.test(l.mission)?'替代布局':'标准布局';
      const o=new Option(label,i);o.title=l.mission;return o;
    }));
    $('scene').disabled=next.meta.layouts.length<2;
  }
  pack=next;item=choice;detail=full;
  if(!full)coarse=next;
  update();
  const ms=performance.now()-stamp;
  $('status').textContent='离线快照 · '+N(manifest.levels.length)+' 张地图';
  $('map').dataset.loadMs=ms.toFixed(2);
  $('map').dataset.decodeMs=decodeMs.toFixed(2);
  $('map').dataset.level=id;
  $('map').dataset.quality=full?'detail':'base';
  performance.mark('map-ready-'+id);
}
async function boot(){
  manifest=await fetch('./tactical-manifest.json',{cache:'no-cache'}).then(r=>r.json());
  if(manifest.format!=='WTM2'||!manifest.levels.length)throw Error('没有有效快照');
  $('corpus').textContent=N(manifest.levels.reduce((s,m)=>s+m.count,0))+' 场 · 2.61 + 2.63';
  $('asof').textContent='快照 '+new Date(manifest.asof*1000).toISOString().slice(0,16).replace('T',' ')+' UTC';
  for(const m of manifest.levels)$('level').append(new Option(m.label+' · '+N(m.count),m.id));
  layers.forEach(([name,path],i)=>{
    const b=document.createElement('button');
    b.dataset.layer=i+1;
    b.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+path+'"/></svg><span>'+name+'</span><small>0'+(i+1)+'</small>';
    b.onclick=()=>{
      settings.layer=i+1;settings.cause=settings.cls=settings.mode=0;
      update();
    };
    $('layers').append(b);
  });
  for(const k of ['scene','br','era'])$(k).onchange=()=>{
    settings[k]=k==='scene'?Number($(k).value):$(k).value;
    update();
  };
  $('level').onchange=()=>load($('level').value).catch(problem);
  $('quality').onclick=()=>load(item.id,!detail).catch(problem);
  $('slider').oninput=e=>{stop();settings.time=+e.target.value;update();};
  $('play').onclick=()=>{
    if(timer){stop();return;}
    $('play').textContent='Ⅱ';$('play').setAttribute('aria-label','暂停时间轴');tick();timer=setInterval(tick,1100);
  };
  document.addEventListener('visibilitychange',()=>{if(document.hidden)stop();});
  for(const b of document.querySelectorAll('[data-act]'))b.onclick=()=>{
    const action=b.dataset.act;
    if(action==='marks'){viewer.mark=!viewer.mark;b.setAttribute('aria-pressed',String(viewer.mark));viewer.draw();}
    else if(action==='reset')viewer.reset();
    else viewer.scale(action==='in'?1.5:1/1.5);
  };
  await load($('level').value);
}
boot().catch(problem);
