import {unpack,cells,viewTime,compass} from './tactical-model.js';
import {MapView,ProfileChart} from './tactical-draw.js';
import {parseRoutesPack,solveDynamicRoute,PROFILE_ORDER} from './tactical-planner-core.js';

const $=id=>document.getElementById(id), N=n=>Math.round(n).toLocaleString('en-US');
const pct=(n,d)=>d?(100*n/d).toFixed(1)+'%':'—',ratio=(n,d)=>d?(n/d).toFixed(2):n?N(n)+' / 0':'—';
const fmtSec=s=>{const t=Math.max(0,Math.round(s));return Math.floor(t/60)+':'+String(t%60).padStart(2,'0');};
const settings={scene:0,scope:3,era:'2.63',br:'top',layer:1,team:0,alt:-1,time:-2,mode:0,cls:0,cause:0};
let savedSingleEra='2.63';
const routeState={
  profile:'f15ex_120c',side:1,showAce:false,selectedMs:2,simTime:88,speed:5,
  userTimePinned:false,plan:null,solving:false,raf:0,lastFrame:0,lastSlice:-1,solveSeq:0,
};
const layers=[
  ['双方走位','M3 17q3-9 9-6t9-6m-6 0h6v6M3 21q3-7 9-5t9-3','双方走位与航向','每 5 秒采样一次，颜色表示双方停留密度。箭头为邻域平均地速方向。'],
  ['高度分布','M3 17l9 5 9-5M3 12l9 5 9-5M3 7l9 5 9-5-9-5z','高度分布','颜色表示平均估算离地高度，亮度表示样本量。低空分层只描述已记录的飞行高度。'],
  ['空空发射','M4 20l14-14m-8-1 10-1-1 10M4 8h4m8 12v-4','空空发射位置','仅计有空空类别证据的玩家发射。一次发射至多关联一次玩家击落。无名发射可能因缺少击杀证据而被排除，转化率可能偏高。'],
  ['死亡分布','M3 12h5l3-8 3 16 3-8h4M4 5h2m12 14h2','死亡分布与来向','轻触或悬停查格。金色箭头从关联发射的平均位置指向死亡格中心。无归因事件可能包括坠毁、退出等情况。'],
  ['首次被锁','M12 2a10 10 0 1 0 10 10M12 7a5 5 0 1 0 5 5M12 12 21 3','首次被锁分布','按每侧出战人数归一化，等值线表示首次可核验被锁的分布。无目标编号或位置不符的记录已排除，空白处不代表安全。'],
  ['规避存活','M12 2 3 6v5q0 7 9 11 9-4 9-11V6zM8 12l3 3 5-6','干扰后存活','被对手锁定后 5 秒内记录干扰投放，3 秒去重，观察后续 15 秒。只统计结局可见的窗口。规避记分属于整场，无法归因于单次操作。'],
  ['胜负走廊','M5 21V9m0 0 4 4M5 9 1 13m17-10v12m0 0 4-4m-4 4-4-4','胜负走位差值','按胜负双方各自总采样点归一化，经验贝叶斯收缩低样本差值。路线按开局 0:30–2:00 平均侧偏分组，高度优先。'],
  ['出生边对比','M4 5h16M12 3v18M3 14l3-8 3 8zm12 0 3-8 3 8zM8 21h8','出生边对比','按本布局双方出生点的相对方位统计。首轮为前 150 秒的玩家互相击落。K/D 为总击落数除以总死亡数。推荐按对局样本胜率排序。'],
  ['最优走线','M3 19c4-11 8-3 11-11s5-4 7-4m-3-2 3 2-2 3','最优 KDR 走线 · BVR+MCM','融合 wt-em-calc 48Hz 物理、54I88 Shot-Hold/MCM 博弈、16-bit 真实地形 DEM、5.9 万场 WTM2 动态权重与 756 场高玩实测轨迹，在 Web Worker 中毫秒级实时规划存活优先且 KR/胜率兼得的高空最优走线。']
];
const routeNames=['左翼','中路','右翼','高空'];
const profileLabels={
  f15ex_120c:'F-15EX · AIM-120C',
  ef2000_amraam:'EF-2000 / JAS39 · AMRAAM',
  rafale_mica:'Rafale · MICA-EM',
  su30sm_r77_1:'Su-30SM · R-77-1',
  j10_pl12:'J-10A/C · PL-12',
  f14_fakour:'F-14 · AIM-54/Fakour',
  sarh_127:'12.7 SARH · R-27ER/AIM-7M',
};
const URL_STATE_KEYS=[
  'map','level','layout','scene','br','window','scope','era','layer',
  'side','team','alt','timeBin','time','fine','detail','profile',
  'ace','ms','sim','mode','cls','cause',
];

let manifest,pack,view,bitmap,item,coarse,detail=false,version=0,timer;
let pagesMeta=null,applyingPopstate=false;
let plannerReady=null,plannerWorker=null,localRoutesPack=null,workerReqId=0,workerMapKey='';
const workerPending=new Map();

function formatProfileHud(sec,isPreview=false){
  const plan=routeState.plan;
  if(!plan?.profile?.length)return '';
  const clamped=Math.max(0,Math.min(540,sec));
  const idx=Math.min(plan.profile.length-1,Math.max(0,Math.floor(clamped/10)));
  const pt=plan.profile[idx];
  return (isPreview?'预览 ':'')+'T+'+fmtSec(clamped)+' · 高度 '+N(pt.alt_m)+' m (地形 '+N(pt.terrain_peak_m)+' m) · M '+pt.mach.toFixed(2)+' · HDG '+String(pt.heading_deg).padStart(3,'0')+'°';
}

const viewer=new MapView($('map'),read);
const profileChart=new ProfileChart(
  $('profileCanvas'),
  (tSec,fromDrag)=>{
    if(settings.layer!==9||!routeState.plan)return;
    if(fromDrag)stop();
    routeState.userTimePinned=true;
    setSimTime(tSec,true);
  },
  hoverSec=>{
    if(settings.layer!==9||!routeState.plan)return;
    $('profileReadout').textContent=hoverSec===null
      ?formatProfileHud(routeState.simTime,false)
      :formatProfileHud(hoverSec,true);
  },
  ()=>syncUrl(false)
);

function updateChromeStatus(){
  if(!manifest)return;
  const totalMatches=manifest.levels.reduce((s,m)=>s+m.count,0);
  const mapCount=manifest.levels.length;
  const asofSec=manifest.generated_at||manifest.asof;
  if($('corpus')){
    $('corpus').textContent='顶喷轨迹样本 (BR 12.0–15.3) · '+N(totalMatches)+' 场 · 2.61+2.63';
  }
  const chrome=globalThis.KobeSiteChrome;
  if(chrome){
    const snapStr=chrome.formatTime(asofSec);
    const syncedNote=pagesMeta?.synced?' · 全站同步 '+chrome.formatTime(pagesMeta.synced):'';
    chrome.setStatus({
      state:'sync',
      text:'云端同步 · '+N(mapCount)+' 张地图 · '+N(totalMatches)+' 场顶喷样本',
      title:'BR 12.0–15.3 顶喷校准地图轨迹样本 ('+N(mapCount)+' 张地图 · 2.61+2.63) · 地图快照 '+snapStr+syncedNote,
      footerEpoch:asofSec,
      footerPrefix:'战术地图快照 ',
    });
  }
}

function readCombinedUrlParams(){
  const params=new URLSearchParams(location.search);
  const rawHash=String(location.hash||'').replace(/^#/,'');
  if(rawHash.includes('=')){
    const hp=new URLSearchParams(rawHash);
    for(const [k,v] of hp.entries())if(!params.has(k))params.set(k,v);
  }
  return params;
}

function parseUrlState(){
  const p=readCombinedUrlParams();
  const defMap=manifest?.levels?.[0]?.id||'';
  const rawMap=p.get('map')||p.get('level')||'';
  const map=manifest?.levels?.some(x=>x.id===rawMap)?rawMap:defMap;

  const rawLayout=Number(p.get('layout')??p.get('scene')??0);
  const layout=Number.isInteger(rawLayout)&&rawLayout>=0?rawLayout:0;

  const rawBr=p.get('br')||'top';
  const br=['top','2','1','0','all'].includes(rawBr)?rawBr:'top';

  const rawWin=Number(p.get('window')??p.get('scope')??3);
  let scope=[0,1,2,3,4].includes(rawWin)?rawWin:3;

  const rawEra=p.get('era')||'2.63';
  let era='2.63';
  if(rawEra==='all'){
    scope=4;
  }else if(rawEra==='2.61'||rawEra==='2.63'){
    era=rawEra;
  }

  const rawLayer=Number(p.get('layer')??1);
  const layer=Number.isInteger(rawLayer)&&rawLayer>=1&&rawLayer<=9?rawLayer:1;

  const rawSide=p.get('side');
  const rawTeam=p.get('team');
  let team=0,routeSide=1;
  if(rawTeam!==null&&[0,1,2].includes(Number(rawTeam)))team=Number(rawTeam);
  else if(layer!==9&&rawSide!==null&&[0,1,2].includes(Number(rawSide)))team=Number(rawSide);
  if(rawSide!==null&&[1,2].includes(Number(rawSide)))routeSide=Number(rawSide);
  else if(team===1||team===2)routeSide=team;

  const rawAlt=Number(p.get('alt')??-1);
  const alt=[-1,0,1,2,3].includes(rawAlt)?rawAlt:-1;

  const rawTime=Number(p.get('timeBin')??p.get('time')??-2);
  const timeBin=Number.isInteger(rawTime)&&rawTime>=-3&&rawTime<=11?rawTime:-2;

  const fine=p.get('fine')==='1'||p.get('detail')==='1';

  const rawProf=p.get('profile')||'f15ex_120c';
  const profile=PROFILE_ORDER.includes(rawProf)?rawProf:'f15ex_120c';

  const showAce=p.get('ace')==='1';
  const rawMs=Number(p.get('ms')??2);
  const selectedMs=[1,2,3,4].includes(rawMs)?rawMs:2;

  const hasSim=p.has('sim')&&Number.isFinite(Number(p.get('sim')));
  const simTime=hasSim?Math.max(0,Math.min(540,Number(p.get('sim')))):88;

  const rawMode=Number(p.get('mode')??0);
  const mode=[0,1,2].includes(rawMode)?rawMode:0;
  const rawCls=Number(p.get('cls')??0);
  const cls=[0,1,2,3].includes(rawCls)?rawCls:0;
  const rawCause=Number(p.get('cause')??0);
  const cause=[0,4,5,6].includes(rawCause)?rawCause:0;

  return {map,layout,br,scope,era,layer,team,routeSide,alt,timeBin,fine,profile,showAce,selectedMs,hasSim,simTime,mode,cls,cause};
}

function syncUrl(push=false){
  if(applyingPopstate||!manifest||!item)return;
  const params=new URLSearchParams(location.search);
  for(const k of URL_STATE_KEYS)params.delete(k);

  const defMap=manifest.levels[0]?.id||'';
  if(item.id&&item.id!==defMap)params.set('map',item.id);
  if(settings.scene>0)params.set('layout',String(settings.scene));
  if(settings.br!=='top')params.set('br',settings.br);
  if(settings.scope!==3)params.set('window',String(settings.scope));
  if(settings.scope===3&&settings.era!=='2.63')params.set('era',settings.era);
  if(settings.layer!==1)params.set('layer',String(settings.layer));

  if(settings.layer===9){
    if(routeState.side!==1)params.set('side',String(routeState.side));
    if(routeState.profile!=='f15ex_120c')params.set('profile',routeState.profile);
    if(routeState.showAce)params.set('ace','1');
    if(routeState.selectedMs!==2)params.set('ms',String(routeState.selectedMs));
    if(routeState.userTimePinned&&!routeState.raf)params.set('sim',String(Math.round(routeState.simTime)));
  }else{
    if(settings.team!==0)params.set('side',String(settings.team));
    if(settings.alt!==-1)params.set('alt',String(settings.alt));
    if(settings.time!==-2&&!timer)params.set('timeBin',String(settings.time));
    if(settings.mode!==0)params.set('mode',String(settings.mode));
    if(settings.cls!==0)params.set('cls',String(settings.cls));
    if(settings.cause!==0)params.set('cause',String(settings.cause));
  }
  if(detail)params.set('fine','1');

  const qs=params.toString();
  const nextUrl=location.pathname+(qs?'?'+qs:'');
  const curUrl=location.pathname+location.search;
  if(nextUrl===curUrl)return;
  if(push)history.pushState(null,'',nextUrl);
  else history.replaceState(null,'',nextUrl);
}

function sliceForSec(sec){
  const cuts=[0,30,60,90,120,150,180,240,300,360,420,540];
  let idx=0;
  for(let i=cuts.length-1;i>=0;i--)if(sec>=cuts[i]){idx=i;break;}
  return idx;
}

function workerCall(type,payload,transfer){
  return new Promise((resolve,reject)=>{
    const id=++workerReqId;
    workerPending.set(id,{resolve,reject});
    plannerWorker.postMessage({id,type,payload},transfer||[]);
  });
}

async function ensurePlanner(){
  if(plannerReady)return plannerReady;
  plannerReady=(async()=>{
    const desc=await fetch('./tm-routes-phys.json',{cache:'no-cache'}).then(r=>{if(!r.ok)throw Error('物理核清单读取失败');return r.json();});
    const resp=await fetch('./tm-routes-phys.bin.gz?v='+desc.sha256.slice(0,12));
    if(!resp.ok)throw Error('物理核读取失败 '+resp.status);
    const gz=new Uint8Array(await resp.arrayBuffer());
    const zipped=gz[0]===31&&gz[1]===139;
    if(zipped&&globalThis.crypto?.subtle){
      const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',gz));
      if(Array.from(hash,b=>b.toString(16).padStart(2,'0')).join('')!==desc.sha256)throw Error('物理核校验失败，请刷新');
    }
    const raw=zipped?new Uint8Array(await new Response(new Blob([gz]).stream()
      .pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()):gz;
    try{
      const w=new Worker(new URL('./tactical-planner-worker.js',import.meta.url),{type:'module'});
      w.onmessage=e=>{
        const msg=e.data,p=workerPending.get(msg?.id);
        if(!p)return;
        workerPending.delete(msg.id);
        if(msg.ok)p.resolve(msg);else p.reject(Error(msg.error||'Worker 求解失败'));
      };
      w.onerror=err=>{
        for(const p of workerPending.values())p.reject(Error(err.message||'Worker 异常'));
        workerPending.clear();plannerWorker=null;
      };
      plannerWorker=w;
      const copy=raw.slice();
      await workerCall('init',{buffer:copy.buffer},[copy.buffer]);
      localRoutesPack=parseRoutesPack(raw);
    }catch{
      plannerWorker=null;
      localRoutesPack=parseRoutesPack(raw);
    }
    return true;
  })();
  return plannerReady;
}

async function solveActiveRoute(opts={}){
  if(!pack||settings.layer!==9)return;
  const preserveTime=Boolean(opts.preserveTime);
  const seq=++routeState.solveSeq;
  routeState.solving=true;
  try{
    await ensurePlanner();
    if(seq!==routeState.solveSeq)return;
    const opt={
      scene:settings.scene,scope:settings.scope,era:settings.era,br:settings.br,
      team:routeState.side,profile:routeState.profile,
    };
    const mapKey=pack.meta.id+'|'+(detail?'d':'b')+'|'+pack.meta.asof;
    let plan;
    if(plannerWorker){
      try{
        if(workerMapKey!==mapKey){
          await workerCall('setMap',{key:mapKey,pack});
          workerMapKey=mapKey;
        }
        const res=await workerCall('solve',{mapKey,opt});
        plan=res.plan;
      }catch{
        plan=solveDynamicRoute(localRoutesPack,pack,opt);
      }
    }else{
      plan=solveDynamicRoute(localRoutesPack,pack,opt);
    }
    if(seq!==routeState.solveSeq)return;
    routeState.plan=plan;
    const selMs=plan.milestones.find(m=>m.id===routeState.selectedMs)||plan.milestones[1];
    if(!routeState.raf&&!preserveTime&&!routeState.userTimePinned){
      routeState.simTime=selMs?selMs.t:88;
    }
    $('map').dataset.routeMs=String(plan.solve_ms);
    renderRouteUi(preserveTime);
  }catch(e){
    $('routeDrift').textContent='动态路线求解失败：'+e.message;
  }finally{
    routeState.solving=false;
  }
}

function setSimTime(sec,syncHeat=false){
  routeState.simTime=Math.max(0,Math.min(540,sec));
  const plan=routeState.plan;
  if(plan?.profile?.length&&profileChart.hoverTime===null){
    $('profileReadout').textContent=formatProfileHud(routeState.simTime,false);
  }
  $('time').textContent='推演 '+fmtSec(routeState.simTime);
  const sl=sliceForSec(routeState.simTime);
  $('slider').value=String(sl);
  if(syncHeat&&sl!==routeState.lastSlice){
    routeState.lastSlice=sl;
    const simOpt={...settings,alt:-1,time:sl,team:3-routeState.side};
    $('map').dataset.heatAlt=String(simOpt.alt);
    view=cells(pack,simOpt);
    viewer.update(view,settings);
  }
  viewer.setPlan(plan,{
    selectedMilestone:routeState.selectedMs,
    showAce:routeState.showAce,
    simTime:routeState.simTime,
    playing:!!routeState.raf,
    onPickMilestone:pickMilestone,
  });
  profileChart.setData(plan,routeState.simTime);
}

function pickMilestone(id){
  routeState.selectedMs=id;
  routeState.userTimePinned=false;
  const ms=routeState.plan?.milestones?.find(m=>m.id===id);
  if(ms&&!routeState.raf)routeState.simTime=ms.t;
  renderRouteUi(true);
  syncUrl(false);
}

function renderRouteUi(syncHeat=false){
  const plan=routeState.plan;
  if(settings.layer!==9||!plan)return;
  const m=plan.metrics, mp=m.multipath_bench;
  const kpi=(cls,title,val,sub)=>'<div class="route-kpi '+cls+'"><small>'+title+'</small><strong>'+val+'</strong><span>'+sub+'</span></div>';
  const dSurv=100*(m.survival-mp.survival), dWr=100*(m.wr-mp.wr);
  $('routeMetrics').innerHTML=[
    kpi('good','预计存活率',pct(m.survival,1),'较贴地 '+(dSurv>=0?'+':'')+dSurv.toFixed(1)+' pp'),
    kpi('cyan','预计场均击杀 KR',m.kr.toFixed(2),'贴地基准 '+mp.kr.toFixed(2)),
    kpi('','预计胜率 WR',pct(m.wr,1),'较贴地 '+(dWr>=0?'+':'')+dWr.toFixed(1)+' pp'),
    kpi('gold','预计 KDR',m.kdr.toFixed(2),'贴地基准 '+mp.kdr.toFixed(2)),
  ].join('');
  $('routeDrift').innerHTML='<span>'+plan.drift.banner_zh+'</span><span class="solve-pill">⚡ '+plan.solve_ms.toFixed(1)+' ms 动态重算</span>';
  $('aceToggle').setAttribute('aria-pressed',String(routeState.showAce));
  for(const b of $('routeSide').children)b.setAttribute('aria-pressed',String(+b.dataset.side===routeState.side));
  for(const b of $('simSpeeds').children)b.setAttribute('aria-pressed',String(+b.dataset.spd===routeState.speed));

  const ms=plan.milestones.find(x=>x.id===routeState.selectedMs)||plan.milestones[1];
  const mcm=ms.mcm, rx=mcm.best.prescription, g=mcm.geometry;
  if($('routeMobileRx')){
    $('routeMobileRx').hidden=false;
    $('routeMobileRx').innerHTML='<span>'+ms.badge+' '+ms.title+' · '+mcm.best_label_zh+' · HDG '+String(rx.heading_deg).padStart(3,'0')+'°</span><span>查看处方 ↓</span>';
  }
  const msBtns=plan.milestones.map(x=>'<button type="button" data-ms="'+x.id+'" aria-pressed="'+String(x.id===ms.id)+'"><b>'+x.badge+'</b><span>T+'+x.t+'s</span></button>').join('');
  const optRows=mcm.options.map(o=>{
    const cls=o.action===mcm.best_action?'best-row':o.action==='LOW_MULTIPATH'?'warn-row':(!o.feasible?'dim-row':'');
    const shortName={ENERGY_DRAG:'高空斜向拖带',DOPPLER_NOTCH:'三九+正交INS',RIDGE_MASK:'山脊LOS遮蔽',FPOLE_CRANK:'F-Pole 偏置',LOW_MULTIPATH:'贴地<60m [劣势]'}[o.action]||o.action;
    return '<tr class="'+cls+'"><td>'+shortName+'</td><td>'+(o.feasible?pct(o.survival_prob,1):'不可用')+'</td><td>'+(o.feasible?pct(o.crossfire_surv,1):'—')+'</td><td>'+(o.feasible?'M'+o.post_mach.toFixed(2):'—')+'</td></tr>';
  }).join('');

  const aceMap=plan.ace_corridor;
  const useMapAce=aceMap&&aceMap.mcm_events>=5;
  const aceDrag=useMapAce?aceMap.mcm_split.drag_pct:0.693;
  const aceNotch=useMapAce?aceMap.mcm_split.notch_ridge_pct:0.307;
  const aceLow=useMapAce?aceMap.mcm_split.low_deck_pct:0.0;
  const aceMatchN=useMapAce?aceMap.matches:756;
  const aceScopeLbl=useMapAce?'本图 T'+routeState.side+' 实测 ('+aceMatchN+' 场 · KDR '+aceMap.kdr+')':'全图 756 场实测 (KDR 15.0 · WR 90.5%)';

  $('results').innerHTML=
    '<h3>战术节点 & 精确飞行动作处方</h3>'+
    '<div class="ms-tabs" id="msTabs">'+msBtns+'</div>'+
    '<div class="rx-card">'+
      '<div class="rx-head"><span class="rx-title">'+ms.badge+' '+ms.title+'</span><span class="rx-badge">'+mcm.best_label_zh+'</span></div>'+
      '<div class="summary"><span>主威胁 '+g.primary_range_km+' km · MAR '+g.r_mar_km+' km</span><b>交叉火力 '+(g.crossfire_sep_deg>=25?g.crossfire_sep_deg+'°':'单轴')+'</b></div>'+
      '<div class="rx-grid">'+
        '<div class="rx-cell"><small>目标航向</small><b>'+String(rx.heading_deg).padStart(3,'0')+'°</b></div>'+
        '<div class="rx-cell"><small>坡度 / 俯仰</small><b>'+rx.bank_deg+'° / '+rx.pitch_deg+'°</b></div>'+
        '<div class="rx-cell"><small>目标马赫</small><b>M '+rx.target_mach.toFixed(2)+'</b></div>'+
        '<div class="rx-cell"><small>高度变化</small><b>'+(rx.alt_from_m/1000).toFixed(1)+'→'+(rx.alt_to_m/1000).toFixed(1)+'k</b></div>'+
        '<div class="rx-cell"><small>机动时长</small><b>'+rx.duration_s+' s</b></div>'+
        '<div class="rx-cell"><small>节点存活</small><b>'+pct(mcm.best.survival_prob,1)+'</b></div>'+
      '</div>'+
      '<div class="rx-jink">'+rx.chaff_jink+'</div>'+
      '<div class="rx-why">'+mcm.best.why_zh+'</div>'+
    '</div>'+
    '<h3>交叉火力 MCM 博弈对比</h3>'+
    '<table class="mcm-table"><thead><tr><th>规避方案</th><th>总存活</th><th>交叉存活</th><th>后段马赫</th></tr></thead><tbody>'+optRows+'</tbody></table>'+
    '<div class="ace-card">'+
      '<strong>高玩实测分布 · Back in Black / Hotaru / ShizuRin</strong><br>'+
      aceScopeLbl+
      '<div class="ace-bar"><i class="b-drag" style="width:'+(aceDrag*100).toFixed(1)+'%"></i><i class="b-notch" style="width:'+(aceNotch*100).toFixed(1)+'%"></i><i class="b-low" style="width:'+(aceLow*100).toFixed(1)+'%"></i></div>'+
      '<span>高空斜向拖带 <b>'+Math.round(aceDrag*100)+'%</b> · 三九/山脊 <b>'+Math.round(aceNotch*100)+'%</b> · 贴地低空 <b>'+Math.round(aceLow*100)+'%</b></span>'+
    '</div>';

  for(const b of $('msTabs').children)b.onclick=()=>pickMilestone(+b.dataset.ms);
  setSimTime(routeState.simTime,syncHeat);
}

function tabs(id,items,key){
  const el=$(id);
  el.replaceChildren();
  for(const [code,name] of items){
    const btn=document.createElement('button');
    btn.type='button';
    btn.textContent=name;
    btn.setAttribute('aria-pressed',String(settings[key]===code));btn.dataset.code=code;
    btn.onclick=()=>{
      if(key==='time')stop();
      settings[key]=code;
      if(key==='scope'){
        settings.era=code===3?savedSingleEra:'2.63';
      }
      if(key==='team'&&code>0)routeState.side=code;
      update({preserveTime:true});
      syncUrl(key==='mode'||key==='cls'||key==='cause');
    };
    el.append(btn);
  }
}

function controls(){
  tabs('scope',[[0,'1天'],[1,'1周'],[2,'1月'],[3,'1版本'],[4,'全部']],'scope');
  $('era').disabled=false;
  $('era').value=settings.scope===4?'all':settings.era;
  $('br').value=settings.br;
  if($('scene').options.length)$('scene').value=String(settings.scene);
  if($('level').options.length&&item)$('level').value=item.id;
  if($('routeProfile').options.length)$('routeProfile').value=routeState.profile;
  tabs('team',[[0,'双方'],[1,'T1 蓝方'],[2,'T2 红方']],'team');
  tabs('alt',[[-1,'全高度'],[0,'<60'],[1,'60–500'],[2,'500–5k'],[3,'>5k']],'alt');
  tabs('segments',[[-2,'开局'],[-1,'中段'],[-3,'全场']],'time');
  const isRoute=settings.layer===9;
  $('routeTopBar').hidden=!isRoute;
  $('routeProfileBox').hidden=!isRoute;
  $('simSpeeds').hidden=!isRoute;
  $('segments').hidden=isRoute;
  if(!isRoute&&$('routeMobileRx'))$('routeMobileRx').hidden=true;
  document.querySelector('.slices').hidden=isRoute;
  const scrubWrap=$('scrubWrap');
  if(!isRoute){
    $('time').textContent=viewTime(settings.time);
    $('slider').value=Math.max(0,settings.time);
    $('slider').setAttribute('aria-valuetext',viewTime(settings.time));
    if(scrubWrap)scrubWrap.classList.toggle('is-aggregate',settings.time<0);
  }else if(scrubWrap){
    scrubWrap.classList.remove('is-aggregate');
  }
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
  $('layerNo').textContent='0'+l+' / 09';
  $('help').textContent=layers[l-1][3];
  const legend=l===2?['低空','高空','altitude']:l===7?['败方偏多','胜方偏多','diverge']:
    l===6||l===3&&settings.mode===2?['低比例','高比例','diverge']:l===9?['爬升/压制','规避/收割','altitude']:['T1 蓝方','T2 红方',''];
  $('legend').innerHTML='<span>'+legend[0]+'</span><i class="'+legend[2]+'"></i><span>'+legend[1]+'</span>';
}

function read(hit) {
  if(!view)return;
  const g=view.g,layer=settings.layer;
  if(layer===9&&routeState.plan&&!hit){
    const p=routeState.plan;
    $('readout').innerHTML='<span>点击地图节点 ①–④ 查 MCM 处方</span><span>'+p.profile_label+' · '+p.radar_name+'</span><span class="gold">±'+p.radar_gimbal_deg+'° · ⚡'+p.solve_ms.toFixed(1)+'ms</span>';
    return;
  }
  if(!hit){
    $('readout').innerHTML='<span>轻触 / 悬停查格</span><span>'+N(view.total)+' 样本</span><span>'+g+' × '+g+' 网格</span>';
    return;
  }
  const [x,z]=hit.xy,c=hit.cell;
  const label='X '+N(x)+' · Z '+N(z)+' m';
  const msg=c?'n '+N(c.n)+'　AGL ≈ '+N(c.h/c.n)+' m':'该格无样本';
  let more='';
  if(c){
    if(layer===3)more='击杀 '+N(c.m)+' · '+pct(c.m,c.n);
    if(layer===4)more=c.m?'来向源 '+N(c.x/c.m)+' / '+N(c.z/c.m)+' m · n '+N(c.m):'无关联来向';
    if(layer===5)more='均值 '+N(c.m/c.n)+' s · '+hit.teams.map((p,t)=>pct(p.n,view.stats.sides[t][3])).join(' / ');
    if(layer===6)more='窗口占比 '+pct(settings.mode?c.q:c.m,c.n);
    if(layer===7)more='胜负差 '+(view.eb.diff(c)*100).toFixed(3)+' pp';
    if(layer===8)more='首轮 '+N(c.q);
    if(layer===1||layer===2||layer===9)more='T1 '+N(hit.teams[0].n)+' / T2 '+N(hit.teams[1].n);
  }
  $('readout').innerHTML='<b>'+label+'</b><span>'+msg+'</span><span class="gold">'+more+'</span>';
}

function results(){
  const l=settings.layer,m=settings.mode,{stats,totals}=view,{sides,routes,matches}=stats;
  const layout=pack.meta.layouts[settings.scene];
  $('match').innerHTML='<b>'+N(matches)+'</b> 场 · '+N(sides[0][3]+sides[1][3])+' 人次';
  if(l===9){
    $('source').textContent='物理核 WTRK v1（wt-em-calc + 54I88 Shot-Hold/MCM + 16-bit 真实 DEM）× WTM2 实时窗口动态加权 + 756 场高玩轨迹蒸馏。';
    if(routeState.plan)renderRouteUi(false);
    return;
  }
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

function update(opts={}){
  if(!pack)return;
  const initSl=sliceForSec(routeState.simTime);
  const cellOpt=settings.layer===9?{...settings,alt:-1,time:initSl,team:3-routeState.side}:settings;
  if(settings.layer===9)routeState.lastSlice=initSl;
  $('map').dataset.heatAlt=String(cellOpt.alt);
  view=cells(pack,cellOpt);
  const t0=performance.now();
  controls();
  const t1=performance.now();
  viewer.setBase(bitmap,pack.meta.bounds,pack.meta.layouts[settings.scene],item.lum);
  const t2=performance.now();
  viewer.update(view,settings);
  const t3=performance.now();
  results();
  $('map').dataset.phases=[t1-t0,t2-t1,t3-t2,performance.now()-t3].map(Math.round).join(',');
  const qBtn=$('quality');
  const coarseActive=!detail&&!view.opening&&item.detail&&view.g<=12;
  qBtn.textContent=detail
    ?'精细 '+pack.meta.g+'² / 返回'
    :item.detail
      ?(coarseActive?'粗网格 '+view.g+'² · 精细 '+item.detail.g+'² ↗':'精细 '+item.detail.g+'² ↗')
      :'网格 '+view.g+'²';
  qBtn.classList.toggle('is-coarse-hint',Boolean(coarseActive));
  qBtn.disabled=!item.detail;
  const empty=settings.layer!==9&&(view.total===0||settings.layer===3&&settings.mode===1&&!view.totals.some(c=>c.m)||
    settings.layer===8&&settings.mode===1&&!view.totals.some(c=>c.q));
  $('loading').hidden=!empty;
  if(empty)$('loading').textContent=view.stats.matches?'该筛选下暂无事件':'此布局在所选范围内没有对局';
  if(settings.layer===9)solveActiveRoute(opts);
  else viewer.setPlan(null,null);
}

function stop(){
  clearInterval(timer);timer=null;
  if(routeState.raf){cancelAnimationFrame(routeState.raf);routeState.raf=0;}
  $('play').textContent='▶';$('play').setAttribute('aria-label','播放时间轴');
}
function tick(){settings.time=settings.time<0?0:(settings.time+1)%12;update();}
function simLoop(ts){
  if(!routeState.raf)return;
  const dt=routeState.lastFrame?Math.min(0.15,(ts-routeState.lastFrame)/1000):0.016;
  routeState.lastFrame=ts;
  const next=(routeState.simTime+dt*routeState.speed)%540;
  setSimTime(next,true);
  routeState.raf=requestAnimationFrame(simLoop);
}
function problem(e){
  $('loading').hidden=false;$('loading').textContent=e.message;
  globalThis.KobeSiteChrome?.setStatus({state:'offline',text:'地图数据载入异常'});
  console.error(e);
}

async function load(id,full=false,opts={}) {
  const same=item?.id===id;
  const preservePlayback=Boolean(same&&opts.preservePlayback);
  if(!preservePlayback)stop();
  if(!same&&!opts.preserveTime)routeState.userTimePinned=false;
  const seq=++version,stamp=performance.now(),choice=manifest.levels.find(v=>v.id===id);
  const useFull=Boolean(full&&choice?.detail);
  const desc=useFull?choice.detail:choice;
  if(!desc||!/^[a-z0-9_-]+$/.test(id))throw Error('地图不存在');
  $('loading').hidden=false;$('loading').textContent='正在载入地图…';$('quality').disabled=true;
  const picture=same?bitmap:fetch('tm-'+id+'.webp').then(r=>{if(!r.ok)throw Error('底图读取失败');return r.blob();}).then(b=>createImageBitmap(b));
  const fileName=(useFull?'tmd-':'tm-')+id+'.bin.gz';
  const fetchPack=async()=>{
    const shardCache=globalThis.KobeSiteChrome?.cache;
    if(shardCache&&desc.sha256){
      const cachedWire=await shardCache.get(fileName,desc.sha256,'tactical');
      if(cachedWire){
        try{return await unpack(new Response(cachedWire),desc);}
        catch{await shardCache.del(fileName,desc.sha256,'tactical');}
      }
    }
    const r=await fetch(fileName+'?v='+desc.sha256.slice(0,12));
    if(!r.ok)throw Error('地图数据包读取失败');
    const wireBuf=await r.arrayBuffer();
    const parsed=await unpack(new Response(wireBuf),desc);
    if(shardCache&&desc.sha256)shardCache.put(fileName,desc.sha256,wireBuf,'tactical').catch(()=>{});
    return parsed;
  };
  const source=!useFull&&same&&coarse?.meta?.id===id?coarse:fetchPack();
  const [next,photo]=await Promise.all([source,picture]);
  const decodeMs=performance.now()-stamp;
  if(seq!==version){if(!same)photo.close();return;}
  if(next.meta.id!==id||next.meta.asof!==manifest.asof)throw Error('地图快照已更新，请刷新');
  if(!same){
    bitmap?.close();bitmap=photo;
    const maxScene=Math.max(0,next.meta.layouts.length-1);
    settings.scene=Number.isInteger(opts.desiredScene)?Math.min(maxScene,Math.max(0,opts.desiredScene)):0;
    $('scene').replaceChildren(...next.meta.layouts.map((l,i)=>{
      const label=/spaceport/i.test(l.mission)?'航天港':/_ec_/i.test(l.mission)?'大型战场':/_alt_/i.test(l.mission)?'替代布局':'标准布局';
      const o=new Option(label,i);o.title=l.mission;return o;
    }));
    $('scene').value=String(settings.scene);
    $('scene').disabled=next.meta.layouts.length<2;
  }else if(Number.isInteger(opts.desiredScene)){
    settings.scene=Math.min(Math.max(0,next.meta.layouts.length-1),Math.max(0,opts.desiredScene));
    $('scene').value=String(settings.scene);
  }
  pack=next;item=choice;detail=useFull;
  if(!useFull)coarse=next;
  else if(!same)coarse=null;
  routeState.lastSlice=-1;
  update({preserveTime:Boolean(preservePlayback||opts.preserveTime)});
  const ms=performance.now()-stamp;
  updateChromeStatus();
  $('map').dataset.loadMs=ms.toFixed(2);
  $('map').dataset.decodeMs=decodeMs.toFixed(2);
  $('map').dataset.level=id;
  $('map').dataset.quality=useFull?'detail':'base';
  performance.mark('map-ready-'+id);
}

function applyParsedState(st){
  settings.br=st.br;
  settings.scope=st.scope;
  settings.era=st.era;
  savedSingleEra=st.era;
  settings.layer=st.layer;
  settings.team=st.team;
  settings.alt=st.alt;
  settings.time=st.timeBin;
  settings.mode=st.mode;
  settings.cls=st.cls;
  settings.cause=st.cause;
  routeState.profile=st.profile;
  routeState.side=st.routeSide;
  routeState.showAce=st.showAce;
  routeState.selectedMs=st.selectedMs;
  routeState.userTimePinned=st.hasSim;
  if(st.hasSim)routeState.simTime=st.simTime;
}

async function boot(){
  globalThis.KobeSiteChrome?.onTzChange(()=>updateChromeStatus());
  fetch('./pages_meta.json',{cache:'no-cache'})
    .then(r=>(r.ok?r.json():null))
    .then(m=>{if(m){pagesMeta=m;updateChromeStatus();}})
    .catch(()=>{});

  manifest=await fetch('./tactical-manifest.json',{cache:'no-cache'}).then(r=>r.json());
  if(manifest.format!=='WTM2'||!manifest.levels.length)throw Error('没有有效快照');
  updateChromeStatus();
  for(const m of manifest.levels)$('level').append(new Option(m.label+' · '+N(m.count),m.id));
  for(const pid of PROFILE_ORDER)$('routeProfile').append(new Option(profileLabels[pid]||pid,pid));

  const initSt=parseUrlState();
  applyParsedState(initSt);
  $('level').value=initSt.map;
  $('routeProfile').value=routeState.profile;

  $('routeProfile').onchange=e=>{
    routeState.profile=e.target.value;
    solveActiveRoute({preserveTime:true});
    syncUrl(false);
  };
  for(const [s,lbl] of [[1,'T1 蓝方'],[2,'T2 红方']]){
    const b=document.createElement('button');
    b.type='button';
    b.textContent=lbl;b.dataset.side=s;
    b.setAttribute('aria-pressed',String(routeState.side===s));
    b.onclick=()=>{
      routeState.side=s;
      if(settings.team>0)settings.team=s;
      routeState.lastSlice=-1;
      update({preserveTime:true});
      syncUrl(false);
    };
    $('routeSide').append(b);
  }
  $('aceToggle').onclick=()=>{
    routeState.showAce=!routeState.showAce;
    renderRouteUi(false);
    syncUrl(false);
  };
  if($('routeMobileRx')){
    $('routeMobileRx').onclick=()=>{
      $('results')?.scrollIntoView({behavior:'smooth',block:'start'});
    };
  }
  for(const spd of [1,5,15]){
    const b=document.createElement('button');
    b.type='button';
    b.textContent=spd+'x';b.dataset.spd=spd;
    b.setAttribute('aria-pressed',String(routeState.speed===spd));
    b.onclick=()=>{
      routeState.speed=spd;
      for(const x of $('simSpeeds').children)x.setAttribute('aria-pressed',String(+x.dataset.spd===spd));
    };
    $('simSpeeds').append(b);
  }
  layers.forEach(([name,path],i)=>{
    const b=document.createElement('button');
    b.type='button';
    b.dataset.layer=i+1;
    b.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+path+'"/></svg><span>'+name+'</span><small>0'+(i+1)+'</small>';
    b.onclick=()=>{
      const nextLayer=i+1;
      if(settings.layer===nextLayer)return;
      stop();
      settings.layer=nextLayer;settings.cause=settings.cls=settings.mode=0;
      update({preserveTime:false});
      syncUrl(true);
    };
    $('layers').append(b);
  });

  $('scene').onchange=()=>{
    settings.scene=Number($('scene').value);
    update({preserveTime:true});
    syncUrl(true);
  };
  $('br').onchange=()=>{
    settings.br=$('br').value;
    update({preserveTime:true});
    syncUrl(false);
  };
  $('era').onchange=()=>{
    const v=$('era').value;
    if(v==='all'){
      settings.scope=4;
      settings.era='2.63';
    }else{
      savedSingleEra=v;
      settings.era=v;
      if(settings.scope!==3)settings.scope=3;
    }
    update({preserveTime:true});
    syncUrl(false);
  };
  $('level').onchange=()=>load($('level').value,detail).then(()=>syncUrl(true)).catch(problem);
  $('quality').onclick=()=>load(item.id,!detail,{preservePlayback:true}).then(()=>syncUrl(false)).catch(problem);

  $('slider').addEventListener('pointerdown',()=>{
    if(settings.layer!==9&&settings.time<0&&Number($('slider').value)===0){
      stop();
      settings.time=0;
      update();
      syncUrl(false);
    }
  });
  $('slider').oninput=e=>{
    stop();
    const v=+e.target.value;
    if(settings.layer===9){
      const cuts=[0,30,60,90,120,150,180,240,300,360,420,540];
      routeState.userTimePinned=true;
      setSimTime(cuts[Math.min(cuts.length-1,v)]||0,true);
    }else{
      settings.time=v;update();
    }
  };
  $('slider').onchange=()=>syncUrl(false);

  $('play').onclick=()=>{
    if(timer||routeState.raf){
      stop();
      if(settings.layer===9)routeState.userTimePinned=true;
      syncUrl(false);
      return;
    }
    $('play').textContent='Ⅱ';$('play').setAttribute('aria-label','暂停时间轴');
    if(settings.layer===9){
      if(routeState.simTime>=530)routeState.simTime=0;
      routeState.userTimePinned=true;
      routeState.lastFrame=0;
      routeState.raf=requestAnimationFrame(simLoop);
    }else{
      tick();timer=setInterval(tick,1100);
    }
  };

  window.addEventListener('popstate',()=>{
    if(!manifest)return;
    applyingPopstate=true;
    stop();
    const st=parseUrlState();
    applyParsedState(st);
    const done=()=>{applyingPopstate=false;};
    if(!item||item.id!==st.map||detail!==st.fine){
      load(st.map,st.fine,{desiredScene:st.layout,preserveTime:st.hasSim}).then(done).catch(err=>{done();problem(err);});
    }else{
      if(pack)settings.scene=Math.min(Math.max(0,pack.meta.layouts.length-1),st.layout);
      update({preserveTime:st.hasSim});
      done();
    }
  });

  document.addEventListener('visibilitychange',()=>{if(document.hidden)stop();});
  for(const b of document.querySelectorAll('[data-act]'))b.onclick=()=>{
    const action=b.dataset.act;
    if(action==='marks'){viewer.mark=!viewer.mark;b.setAttribute('aria-pressed',String(viewer.mark));viewer.draw();}
    else if(action==='reset')viewer.reset();
    else viewer.scale(action==='in'?1.5:1/1.5);
  };
  await load(initSt.map,initSt.fine,{desiredScene:initSt.layout,preserveTime:initSt.hasSim});
}
boot().catch(problem);
