import {unpack,cells,viewTime,compass,timeNames,inTime} from './tactical-model.js';
import {MapView,ProfileChart,terrainContours,readCell,readGrid,squareName} from './tactical-draw.js?v=turn-1';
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
  ['双方走位','M3 17q3-9 9-6t9-6m-6 0h6v6M3 21q3-7 9-5t9-3','开局往哪飞','每 5 秒记一次位置，颜色越实停留越多。实线圈和虚线圈各圈住蓝方、红方一半的停留。箭头是这一片的平均飞行方向。'],
  ['高度分布','M3 17l9 5 9-5M3 12l9 5 9-5M3 7l9 5 9-5-9-5z','该爬多高','颜色是平均离地高度，深浅是样本多少。高度按地形网格估算。'],
  ['空空发射','M4 20l14-14m-8-1 10-1-1 10M4 8h4m8 12v-4','在哪开火最管用','只算能确认是空空导弹的玩家发射，一次发射最多对应一次击落。查不到型号的发射没有计入，实际击落率可能比这里低。'],
  ['死亡分布','M3 12h5l3-8 3 16 3-8h4M4 5h2m12 14h2','哪里容易死','点按格子会画出金色箭头，从击落你的那枚导弹的平均发射位置指过来。“无归因”包括坠毁、退出等。'],
  ['首次被锁','M12 2a10 10 0 1 0 10 10M12 7a5 5 0 1 0 5 5M12 12 21 3','多久会被锁','只记每个人第一次能核验的被锁。按双方出战人数折算。空白处不代表安全。'],
  ['规避存活','M12 2 3 6v5q0 7 9 11 9-4 9-11V6zM8 12l3 3 5-6','投干扰有没有用','被锁后 5 秒内投了干扰才计入，3 秒内的重复投放算一次，看之后 15 秒是否还活着。规避记分是整场的，不能算到某一次投放头上。'],
  ['胜负走廊','M5 21V9m0 0 4 4M5 9 1 13m17-10v12m0 0 4-4m-4 4-4-4','赢家走哪边','比较胜方和败方各自的停留分布，样本少的格子已向零收缩。实线圈是胜方更常出现的地方，虚线圈是败方。路线按 0:30–2:00 的平均位置分组，平均高度过 5,000 米的归为高空。'],
  ['出生边对比','M4 5h16M12 3v18M3 14l3-8 3 8zm12 0 3-8 3 8zM8 21h8','哪边占便宜','按出生点的相对方位统计。前 2:30 的玩家互相击落单独计。K/D 是总击落除以总死亡。'],
  ['最优走线','M3 19c4-11 8-3 11-11s5-4 7-4m-3-2 3 2-2 3','模型给的路线','路线由模型算出，不是实测胜率。输入是飞行与导弹物理、地形高程、当前筛选下的对局分布，以及 756 局高玩轨迹。'],
];
const routeNames=['左翼','中路','右翼','高空'];
const sideNames=['蓝方','红方'],bandNames=['60 米以下','60–500 米','500–5,000 米','5,000 米以上'];
const ui=globalThis.KobeSiteChrome.ui;
const esc=v=>String(v??'').replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
const sideTag=t=>'<span class="t'+(t+1)+'">'+sideNames[t]+'</span>';
const em=v=>'<em>'+v+'</em>';
const profileLabels={
  f15ex_120c:'F-15EX · AIM-120C',
  ef2000_amraam:'EF-2000 / JAS39 · AMRAAM',
  rafale_mica:'Rafale · MICA-EM',
  su30sm_r77_1:'Su-30SM · R-77-1',
  j10_pl12:'J-10A/C · PL-12',
  f14_fakour:'F-14 · AIM-54/Fakour',
  sarh_127:'12.7 SARH · R-27ER/AIM-7M',
};
// Aircraft and missile pictures beside the picker (unit-art.js); a profile that stands for several types shows the first.
const profileArt={
  f15ex_120c:['f_15ex','us_aim_120c_5'],ef2000_amraam:['ef_2000_block_10','us_aim_120b'],rafale_mica:['rafale_c_f3','fr_mica_em'],
  su30sm_r77_1:['su_30sm','su_r_77_1'],j10_pl12:['j_10a','cn_pl12'],f14_fakour:['f_14b','us_aim_54c_plus'],sarh_127:['su_27sm','su_r_27er'],
};
function drawRouteArt(){
  const [unit,weapon]=profileArt[routeState.profile]||[],box=$('routeArt');
  if(!box||!unit||!window.KobeArt||box.dataset.of===routeState.profile)return;
  box.dataset.of=routeState.profile;
  box.innerHTML=KobeArt.html('unit',unit)+KobeArt.html('weapon',weapon);
}
const URL_STATE_KEYS=[
  'map','level','layout','scene','br','window','scope','era','layer',
  'side','team','alt','timeBin','time','fine','detail','profile',
  'ace','ms','sim','mode','cls','cause',
];

let manifest,pack,view,bitmap,item,coarse,detail=false,version=0,timer;
let pagesMeta=null,applyingPopstate=false;
// Detail packs (tmd-) live on the public data branch named by pages_meta.data_base (sync_push.py REMOTE_DATA).
const DATA_BASE=/^https:\/\/raw\.githubusercontent\.com\/[\w.-]+\/[\w.-]+\/[\w.-]+\/$/;
let dataBaseReq=Promise.resolve('./');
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
  $('corpus').textContent='全部样本：BR 12.0–15.3 的 '+N(totalMatches)+' 局，'+mapCount+' 张地图，2.61 与 2.63 两个版本。快照 '+(globalThis.KobeSiteChrome?.formatTime(asofSec)||'')+'。';
  const chrome=globalThis.KobeSiteChrome;
  if(chrome){
    const snapStr=chrome.formatTime(asofSec);
    const syncedNote=pagesMeta?.synced?' · 全站同步 '+chrome.formatTime(pagesMeta.synced):'';
    chrome.setStatus({
      state:'sync',
      text:'云端同步 · '+N(mapCount)+' 张地图 · '+N(totalMatches)+' 局顶喷样本',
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

// The planner pack also carries each map's elevation, which the contour lines are drawn from.
let routesRaw=null;
function loadRoutesPack(){
  return routesRaw??=(async()=>{
    const desc=await fetch('./tm-routes-phys.json',{cache:'no-cache'}).then(r=>{if(!r.ok)throw Error('物理核清单读取失败');return r.json();});
    const resp=await fetch('./tm-routes-phys.bin.gz?v='+desc.sha256.slice(0,12));
    if(!resp.ok)throw Error('物理核读取失败 '+resp.status);
    const gz=new Uint8Array(await resp.arrayBuffer());
    const zipped=gz[0]===31&&gz[1]===139;
    if(zipped&&globalThis.crypto?.subtle){
      const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',gz));
      if(Array.from(hash,b=>b.toString(16).padStart(2,'0')).join('')!==desc.sha256)throw Error('物理核校验失败，请刷新');
    }
    return zipped?new Uint8Array(await new Response(new Blob([gz]).stream()
      .pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()):gz;
  })().catch(e=>{routesRaw=null;throw e;});
}
const contourCache=new Map();
let demPack=null;
async function showTerrain(){
  const id=item.id;
  if(navigator.connection?.saveData&&settings.layer!==9)return;
  try{
    if(!contourCache.has(id)){
      demPack??=parseRoutesPack(await loadRoutesPack());
      if(demPack.maps[id])contourCache.set(id,terrainContours(demPack.maps[id]));
    }
  }catch{return;} // the map is complete without them
  const t=contourCache.get(id);
  if(item.id!==id||!t)return;
  viewer.setTerrain(t);
  $('contourKey').textContent='等高线，每 '+t.step+' 米';
  $('contourKey').parentElement.hidden=false;
}
async function ensurePlanner(){
  if(plannerReady)return plannerReady;
  plannerReady=(async()=>{
    const raw=await loadRoutesPack();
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
  // Model output: neutral ink. Green or red here would claim a measured result.
  const kpi=(title,val,sub)=>'<div class="route-kpi"><small>'+title+'</small><strong>'+val+'</strong><span>'+sub+'</span></div>';
  $('routeMetrics').innerHTML=[
    kpi('存活率',pct(m.survival,1),'贴地 '+pct(mp.survival,1)),
    kpi('胜率',pct(m.wr,1),'贴地 '+pct(mp.wr,1)),
    kpi('每局击杀',m.kr.toFixed(2),'贴地 '+mp.kr.toFixed(2)),
    kpi('K/D',m.kdr.toFixed(2),'贴地 '+mp.kdr.toFixed(2)),
  ].join('');
  $('routeDrift').textContent=plan.drift.banner_zh;
  $('aceToggle').setAttribute('aria-pressed',String(routeState.showAce));
  for(const b of $('routeSide').children)b.setAttribute('aria-pressed',String(+b.dataset.side===routeState.side));
  for(const b of $('simSpeeds').children)b.setAttribute('aria-pressed',String(+b.dataset.spd===routeState.speed));

  const ms=plan.milestones.find(x=>x.id===routeState.selectedMs)||plan.milestones[1];
  const mcm=ms.mcm, rx=mcm.best.prescription, g=mcm.geometry;
  if($('routeMobileRx')){
    $('routeMobileRx').hidden=false;
    routeAnswer(plan,ms);
    $('routeMobileRx').innerHTML='<span>'+ms.badge+' '+ms.title+' · '+mcm.best_label_zh+' · HDG '+String(rx.heading_deg).padStart(3,'0')+'°</span><span>查看处方</span>';
  }
  const msBtns=plan.milestones.map(x=>'<button type="button" data-ms="'+x.id+'" aria-pressed="'+String(x.id===ms.id)+'"><b>'+x.badge+'</b><span>T+'+x.t+'s</span></button>').join('');
  const optRows=mcm.options.map(o=>{
    const cls=o.action===mcm.best_action?'best-row':o.action==='LOW_MULTIPATH'?'warn-row':(!o.feasible?'dim-row':'');
    const shortName={ENERGY_DRAG:'高空斜向拖带',DOPPLER_NOTCH:'三九加惯导偏置',RIDGE_MASK:'山脊遮挡',FPOLE_CRANK:'F-Pole 偏置',LOW_MULTIPATH:'贴地 60 米以下'}[o.action]||o.action;
    return '<tr class="'+cls+'"><td>'+shortName+'</td><td>'+(o.feasible?pct(o.survival_prob,1):'不可用')+'</td><td>'+(o.feasible?pct(o.crossfire_surv,1):'—')+'</td><td>'+(o.feasible?'M'+o.post_mach.toFixed(2):'—')+'</td></tr>';
  }).join('');

  const aceMap=plan.ace_corridor;
  const useMapAce=aceMap&&aceMap.mcm_events>=5;
  const aceDrag=useMapAce?aceMap.mcm_split.drag_pct:0.693;
  const aceNotch=useMapAce?aceMap.mcm_split.notch_ridge_pct:0.307;
  const aceLow=useMapAce?aceMap.mcm_split.low_deck_pct:0.0;
  const aceMatchN=useMapAce?aceMap.matches:756;
  const aceScopeLbl=useMapAce?'本图'+sideNames[routeState.side-1]+' '+aceMatchN+' 局实测'+(aceMatchN<30?'，样本不足':'，K/D '+Number(aceMap.kdr).toFixed(1)):'全部地图 756 局实测，K/D 15.0，胜率 90.5%';

  $('results').innerHTML=
    '<h3>四个节点怎么飞</h3>'+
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
    '<h3>这个节点的规避方案</h3>'+
    '<div class="table-scroll"><table class="mcm-table"><thead><tr><th scope="col">方案</th><th scope="col">存活</th><th scope="col">交叉火力下</th><th scope="col">之后马赫</th></tr></thead><tbody>'+optRows+'</tbody></table></div>'+
    '<div class="ace-card">'+
      '<h3>高玩实际怎么躲</h3><p>Back in Black、Hotaru、ShizuRin，'+
      aceScopeLbl+'</p>'+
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

function shape(){
  const isRoute=settings.layer===9;
  $('deck').classList.toggle('is-route',isRoute);
  $('scrubWrap').hidden=isRoute;
  $('routeTopBar').hidden=!isRoute;
  $('routeProfileBox').hidden=!isRoute;
  if(isRoute)drawRouteArt();
  $('simSpeeds').hidden=!isRoute;
  $('segments').hidden=isRoute;
  document.querySelector('.slices').hidden=isRoute;
}
function controls(){
  tabs('scope',[[0,'1 天'],[1,'1 周'],[2,'1 月'],[3,'本版本'],[4,'全部']],'scope');
  $('era').disabled=false;
  $('era').value=settings.scope===4?'all':settings.era;
  $('br').value=settings.br;
  if($('scene').options.length)$('scene').value=String(settings.scene);
  if($('level').options.length&&item)$('level').value=item.id;
  if($('routeProfile').options.length)$('routeProfile').value=routeState.profile;
  tabs('team',[[0,'双方'],[1,'蓝方 T1'],[2,'红方 T2']],'team');
  tabs('alt',[[-1,'全部'],[0,'60 米下'],[1,'60–500'],[2,'500–5k'],[3,'5k 以上']],'alt');
  tabs('segments',[[-2,'开局'],[-1,'中段'],[-3,'全场']],'time');
  const isRoute=settings.layer===9;
  shape();
  if(!isRoute&&$('routeMobileRx'))$('routeMobileRx').hidden=true;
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
    const row=document.createElement('div'),name=document.createElement('span'),a=document.createElement('div');
    row.className='slice-row';name.className='slice-name';name.textContent={mode:'看什么',cls:'导弹',cause:'死因'}[key];
    a.id=key;a.className='tabs';a.setAttribute('role','group');a.setAttribute('aria-label',name.textContent);
    row.append(name,a);$('subFilters').append(row);tabs(key,items,key);
  };
  switch(settings.layer){
    case 3:
      extra([[0,'全部发射'],[1,'击落的'],[2,'击落率']]);
      extra([[0,'全部'],[1,'主动'],[2,'半主动'],[3,'红外']],'cls');break;
    case 4:extra([[0,'全部'],[4,'雷达弹'],[5,'红外 / 炮'],[6,'无归因']],'cause');break;
    case 6:extra([[0,'撑过 15 秒'],[1,'且整场有规避记分']]);break;
    case 8:extra([[0,'全部死亡'],[1,'前 2:30 的死亡']]);break;
  }
  const l=settings.layer;
  for(const b of $('layers').children){
    const on=+b.dataset.layer===l,was=b.getAttribute('aria-pressed')==='true';
    b.setAttribute('aria-pressed',String(on));
    if(on&&!was)$('layers').scrollLeft=b.offsetLeft-$('layers').offsetLeft-($('layers').clientWidth-b.offsetWidth)/2;
  }
  railPlate();
  $('layerHint').textContent=layers[l-1][0]+'：'+layers[l-1][2]+'。';
  $('help').textContent=layers[l-1][3];
  for(const [i,tick] of [...$('ticks').children].entries())tick.classList.toggle('is-on',settings.time<0?settings.time===-3||(settings.time===-2?i<5:i>=5&&i<8):i===settings.time);
  const active=[settings.br!=='top',settings.scene>0,settings.scope!==3||settings.era!=='2.63'].filter(Boolean).length;
  $('moreFilters').textContent=active?'筛选 · '+active:'筛选';
}

// The colour key prints the real ends of the scale.
function legend(){
  const l=settings.layer,ratio=view.ratioScale;
  const [a,b,cls]=l===2?['0 米','1 万米','altitude']:l===7?['败方更多','胜方更多','diverge']:
    ratio?[pct(ratio[0],1),pct(ratio[1],1),'ratio']:['蓝方 T1','红方 T2',''];
  $('legend').hidden=l===9;
  $('legend').innerHTML=cls?'<span>'+a+'</span><i class="'+cls+'"></i><span>'+b+'</span>'
    :view.g>=16?'<span class="k1">圈内是蓝方一半的样本</span><span class="k2">圈内是红方一半的样本</span>':'<span class="k1 is-fill">蓝方</span><span class="k2 is-fill">红方</span><span>颜色越实越多</span>';
}

// ---- What the current filter says ---------------------------------------------
// One pass over the pack for the selected groups: sums by event kind, time slice, height band and side.
// Every sentence below is read from here, from pack.meta (matches, routes) or from the drawn cells.
const layerKinds=[[],[0],[0],[1,2,3],[4,5,6,7],[8],[9],[0],[4,5,6,7],[0]];
let tallyKey='',tallyData=null;
function tally(){
  const key=[pack.meta.id,pack.data.g,settings.scene,settings.scope,settings.era,settings.br,layerKinds[settings.layer].join()].join('|');
  if(key===tallyKey)return tallyData;
  const {g,fields:[keys,nn,mm,,,hh,qq],offsets}=pack.data,slots=g*g,out=new Float64Array(10*13*4*2*4);
  for(const {i} of view.stats.groups)for(const kind of layerKinds[settings.layer]){
    const at=i*10+kind;
    for(let j=offsets[at];j<offsets[at+1];j++){
      const a=Math.floor(keys[j]/slots),o=((kind*13+(a>>3)%13)*8+(a&7))*4;
      out[o]+=nn[j];out[o+1]+=mm[j];out[o+2]+=kind<4?nn[j]-qq[j]:qq[j];out[o+3]+=nn[j]*(hh[j]/1.5)**2;
    }
  }
  tallyKey=key;
  return tallyData=out;
}
// Sum with the page's own filters unless a dimension is given: {time, alt, team, kinds}.
function sum(by={}){
  const d=tally(),l=settings.layer,time=by.time??settings.time,alt=by.alt??settings.alt,team=by.team??settings.team;
  const kinds=by.kinds??layerKinds[l].filter(k=>!(l===3&&settings.cls&&settings.cls!==k)&&!(l===4&&settings.cause&&settings.cause!==k));
  const r={n:0,m:0,q:0,h:0};
  for(const kind of kinds)for(let sl=0;sl<13;sl++)if(inTime(sl,time))for(let a=0;a<4;a++)if(alt<0||a===alt)for(let t=0;t<2;t++)if(!team||team===t+1){
    const o=((kind*13+sl)*8+a*2+t)*4;
    r.n+=d[o];r.m+=d[o+1];r.q+=d[o+2];r.h+=d[o+3];
  }
  return r;
}
const phase=()=>settings.time===-2?'前 2:30':settings.time===-1?'2:30–4:30':settings.time===-3?'整局':timeNames[settings.time];
// Squares of the reading grid with a value each; the 2 × 2 block (or single coarse cell) that holds most of it.
function squares(value){
  const R=readGrid(view.g),list=[];
  let total=0;
  for(let row=0;row<R;row++)for(let col=0;col<R;col++){
    const c=readCell(view,col,row,R),v=Math.max(0,value(c));
    list.push({...c,v});total+=v;
  }
  return {R,list,total};
}
function hotspot(value){
  const {R,list,total}=squares(value);
  if(!total||R===1)return null;
  let best=null;
  if(R!==8){
    best=list.reduce((a,b)=>b.v>a.v?b:a);
    return {name:squareName(best.col,best.row,R),share:best.v/total,coarse:true};
  }
  for(let row=0;row<7;row++)for(let col=0;col<7;col++){
    const four=[0,1,8,9].map(d=>list[row*8+col+d]),v=four.reduce((s,c)=>s+c.v,0);
    if(!best||v>best.v)best={v,four};
  }
  const top=best.four.reduce((a,b)=>b.v>a.v?b:a);
  if(top.v>=.6*best.v)return {name:squareName(top.col,top.row,8),share:top.v/total};
  return {name:squareName(best.four[0].col,best.four[0].row,8)+'–'+squareName(best.four[3].col,best.four[3].row,8),share:best.v/total};
}
const around=h=>h.name.replace('–','\u2060–\u2060')+(h.coarse?' 一带':''); // word joiners keep a range on one line
const p0=v=>Math.round(100*v)+'%',p1=v=>(100*v).toFixed(1)+'%';
const range=w=>'95% 区间 '+p1(w.lo)+'–'+p1(w.hi);
// Players on one side share the result, so a rate over seats is judged on the number of matches at most.
const seatRate=(k,n)=>{const e=Math.min(n,view.stats.matches);return n?[k/n*e,e]:[0,0];};
const seatDiff=(a,b)=>ui.rateDiff(...seatRate(...a),...seatRate(...b));
const sure=d=>d&&d.significant&&d.minN>=30;
const headings=['东','东北','北','西北','西','西南','南','东南'];
function heading(t){
  let x=0,z=0,n=0;
  for(const p of view.points)if(p){x+=p[t].x;z+=p[t].z;n+=p[t].n;}
  return n&&Math.hypot(x,z)/n>25?headings[(Math.round(Math.atan2(z,x)*4/Math.PI)+8)%8]:'';
}
function routeRows(t){
  const r=view.stats.routes;
  return routeNames.map((name,i)=>({name,v:t===1?r[i]:t===2?r[i+4]:r[i].map((x,j)=>x+r[i+4][j])})).filter(x=>x.v[2]>0);
}
// Best route, and which others cannot be told apart from it.
function rankRoutes(t){
  const rows=routeRows(t).map(r=>({...r,p:r.v[1]/r.v[2],thin:r.v[2]<30})).sort((a,b)=>a.thin-b.thin||b.p-a.p);
  const best=rows[0];
  if(best&&!best.thin)for(const r of rows)r.tie=r!==best&&!r.thin&&!sure(seatDiff([best.v[1],best.v[2]],[r.v[1],r.v[2]]));
  return rows;
}

function conclusion(){
  const l=settings.layer,{stats,totals}=view,{sides,matches}=stats,teams=settings.team?[settings.team-1]:[0,1];
  const both=teams.length===2;
  if(!matches)return {title:'这个布局在所选时间里没有对局',body:'把时间范围放宽到「本版本」或「全部」。',tone:'warn'};
  if(matches<30)return {title:'只有 '+matches+' 局，先不下结论',body:'少于 30 局时比例会大幅跳动。放宽时间范围或房间 BR 再看。',tone:'warn'};
  if(!view.total)return {title:phase()+'没有这类记录',body:'换一个时段或高度层。',tone:'warn'};
  const spots=value=>teams.map(t=>({t,h:hotspot(c=>value(c.teams[t]))})).filter(x=>x.h);
  const places=(list,join)=>list.map(({t,h})=>sideTag(t)+' '+em(p0(h.share))+join+around(h)).join('，');
  if(l===1){
    const at=spots(c=>c.n),meet=both&&hotspot(c=>Math.min(c.teams[0].n/(totals[0].n||1),c.teams[1].n/(totals[1].n||1)));
    if(!at.length)return {title:'这份数据只有一个格子，看不出位置',body:'载入精细网格后再看。',tone:'warn'};
    const dir=teams.map(t=>[t,heading(t)]).filter(x=>x[1]).map(([t,d])=>sideNames[t]+'主要朝'+d+'飞').join('，');
    return {title:phase()+'，'+places(at,' 的飞行时间在 '),body:dir?dir+'。':'',
      advice:meet?'两边重叠最多的是 '+around(meet)+'。进这一片之前把高度和速度准备好。':''};
  }
  if(l===2){
    const all=sum({alt:-1}),hi=sum({alt:settings.alt<0?3:settings.alt}),win=[hi.m,all.m],lose=[hi.q-hi.m,all.q-all.m];
    const band=bandNames[settings.alt<0?3:settings.alt],eff=([k,n])=>n?[k/n*matches,matches]:[0,0];
    const d=win[1]&&lose[1]?ui.rateDiff(...eff(win),...eff(lose)):null;
    const mean=teams.map(t=>sideNames[t]+' '+N(totals[t].h/Math.max(1,totals[t].n))+' 米').join('，');
    const title=!d?phase()+'，'+em(p0(hi.n/all.n))+' 的飞行时间在 '+band
      :sure(d)?phase()+'，胜方 '+em(p0(win[0]/win[1]))+' 的时间在 '+band+'，败方 '+em(p0(lose[0]/lose[1]))
      :phase()+'，胜方和败方待在 '+band+'的时间差不多';
    return {title,body:'平均离地：'+mean+'。'+(d?'胜负差 '+(100*d.d).toFixed(1)+' 个百分点，95% 区间 '+(100*d.lo).toFixed(1)+' 至 '+(100*d.hi).toFixed(1)+'。':''),
      advice:sure(d)?(d.d>0===(band===bandNames[3])?'先把高度爬够再接敌。':'这个高度层和输赢一起变化，留意自己是不是待得太久。')+'高度和胜负只是同时出现，不等于爬上去就会赢。':'高度本身分不出胜负，不用为了爬高放弃位置。'};
  }
  if(l===3){
    const all=sum(),at=hotspot(c=>c.cell.n),w=ui.wilson(all.m,all.n);
    const by=bandNames.map((name,a)=>({name,...sum({alt:a})})).filter(x=>x.n>=30).sort((a,b)=>b.m/b.n-a.m/a.n);
    const top=by[0],low=by.at(-1),d=settings.alt<0&&by.length>1?ui.rateDiff(top.m,top.n,low.m,low.n):null;
    return {title:phase()+'，每 100 枚导弹击落 '+em((100*w.p).toFixed(1))+' 架'+(at?'，开火最多的地方是 '+around(at):''),
      body:d?top.name+'发射，击落率 '+p1(top.m/top.n)+'，'+low.name+' '+p1(low.m/low.n)+(sure(d)?'。':'，差异不显著。'):range(w)+'。',
      advice:sure(d)?'能选的话，在 '+top.name+'开火。'+(top.name===bandNames[0]?'低空发射多半是近距离，击落率高也和距离有关。':''):'发射高度影响不大，先看距离和对方有没有转向。'};
  }
  if(l===4){
    const at=spots(c=>c.n),all=sum(),bins=timeNames.map((name,i)=>({name,i,n:sum({time:i}).n}));
    const inside=bins.filter(b=>settings.time===-3||(settings.time===-2?b.i<5:settings.time===-1?b.i>=5&&b.i<8:b.i===settings.time));
    const peak=inside.reduce((a,b)=>b.n>a.n?b:a),share=peak.n/Math.max(1,all.n);
    const radar=sum({kinds:[4]}).n,cause=settings.cause?'':'雷达弹占 '+p0(radar/all.n)+'。';
    return {title:at.length?phase()+'，'+places(at,' 的死亡在 '):phase()+'共 '+em(N(all.n))+' 次死亡',
      body:N(all.n)+' 次死亡'+(inside.length>1?'，其中 '+p0(share)+' 发生在 '+peak.name:'')+'。'+cause,
      advice:inside.length>1&&share>.4?'第一波导弹在 '+peak.name.split('–')[0]+' 之后到。在那之前就要决定继续压进还是掉头。':at.length?'路过 '+around(at[0].h)+' 时别直飞，先确认告警。':''};
  }
  if(l===5){
    const rate=t=>[sum({team:t+1}).n,sides[t][3]],w=teams.map(t=>ui.wilson(...seatRate(...rate(t))));
    const d=both?seatDiff(rate(0),rate(1)):null;
    let acc=0,mid='';
    const all=sum({time:-3});
    for(let i=0;i<12;i++){acc+=sum({time:i}).n;if(acc>=all.n/2){mid=timeNames[i];break;}}
    const early=squares(c=>c.cell.n).list.filter(c=>c.cell.n>=30).sort((a,b)=>a.cell.m/a.cell.n-b.cell.m/b.cell.n)[0];
    const title=both&&!sure(d)?phase()+'，双方各有约 '+em(p0((w[0].p+w[1].p)/2))+' 的人第一次被锁'
      :phase()+'，'+teams.map((t,i)=>sideTag(t)+' '+em(p0(w[i].p))).join('、')+' 的人第一次被锁';
    return {title,body:'整局看，被锁过的人一半在 '+mid.split('–').at(-1)+' 之前就被锁了。'+(early?'这一段里最早的是 '+squareName(early.col,early.row,early.R)+'，平均 '+fmtSec(early.cell.m/early.cell.n)+'。':''),
      advice:'到 '+mid.split('–')[0]+' 就把转向和干扰准备好，别等告警响了再想。'};
  }
  if(l===6){
    const all=sum(),k=settings.mode?'q':'m',w=ui.wilson(all[k],all.n);
    const by=bandNames.map((name,a)=>({name,...sum({alt:a})})).filter(x=>x.n>=30).sort((a,b)=>b[k]/b.n-a[k]/a.n);
    const top=by[0],low=by.at(-1),d=settings.alt<0&&by.length>1?ui.rateDiff(top[k],top.n,low[k],low.n):null;
    return {title:phase()+'，被锁后投干扰，'+em(p0(w.p))+(settings.mode?' 撑过 15 秒且整场有规避记分':' 的人撑过了 15 秒'),
      body:d?top.name+' '+p1(top[k]/top.n)+'，'+low.name+' '+p1(low[k]/low.n)+(sure(d)?'。':'，差异不显著。'):range(w)+'。',
      advice:(sure(d)?'在 '+low.name+'被锁最危险，别把那里当退路。':'各高度层差不多，关键是投完之后有没有转向。')+'没投干扰的人不在统计里，不能说明干扰本身救了人。'};
  }
  if(l===7){
    const rows=rankRoutes(settings.team),[best]=rows,ties=rows.filter(r=>r.tie),last=rows.filter(r=>!r.thin).at(-1);
    if(!best||best.thin)return {title:'开局路线的样本不足 30 人次，先不比较',tone:'warn'};
    const {list,R}=squares(()=>0),diff=list.map(c=>({c,d:view.eb.diff(c.cell)})).sort((a,b)=>b.d-a.d)[0];
    const flat=ties.length===rows.filter(r=>!r.thin).length-1,who=both?'':sideNames[settings.team-1];
    return {title:flat?who+'几条开局路线的胜率分不出高下':who+'开局走'+[best,...ties].map(r=>em(r.name)).join('或')+'的胜率最高，'+em(p1(best.p)),
      body:flat?'最高的'+best.name+' '+p1(best.p)+'，最低的'+last.name+' '+p1(last.p)+'，差异不显著。':'最低的是'+last.name+'，'+p1(last.p)+'。',
      advice:(diff&&diff.d>0&&R>1?phase()+'，胜方比败方更常出现在 '+squareName(diff.c.col,diff.c.row,R)+'。':'')+(flat?'按队友的位置选路线就行。':'没有更好的理由时选'+best.name+'。')};
  }
  if(l===8){
    const w=sides.map(a=>ui.wilson(a[1],a[2]));
    const better=w[0]&&w[0].lo>.5?0:w[0]&&w[0].hi<.5?1:-1;
    const t=settings.team?settings.team-1:better<0?0:1-better,rows=rankRoutes(t+1),best=rows[0],ties=rows.filter(r=>r.tie);
    return {title:better<0?'两个出生边胜率差不多':sideTag(better)+'（'+compass(pack.meta.layouts[settings.scene],better+1)+'侧出生）胜率 '+em(p1(w[better].p))+'，略占便宜',
      body:'95% 区间 '+p1((w[Math.max(0,better)]).lo)+'–'+p1(w[Math.max(0,better)].hi)+(better<0?'，包含 50%。':'，不包含 50%。'),
      advice:best&&!best.thin?'分到'+sideNames[t]+'时，'+[best,...ties].map(r=>r.name).join('和')+'的胜率最高，'+p1(best.p)+'。':''};
  }
}
let shownLayer=0;
function showAnswer(c){
  const next=shownLayer!==settings.layer;
  shownLayer=settings.layer;
  $('answer').innerHTML=ui.insightHtml({title:c.title,body:c.body,tone:c.tone});
  $('advice').textContent=c.advice||'';
  $('advice').hidden=!c.advice;
  if(next)ui.enter([$('answer').firstElementChild,$('advice')],{y:8});
}
function routeAnswer(plan,ms){
  const at=squareName(Math.min(7,Math.floor(ms.u*8)),Math.min(7,Math.floor(ms.v*8)),8),rx=ms.mcm.best.prescription;
  const m=plan.metrics;
  showAnswer({title:'模型建议：'+fmtSec(ms.t)+' 到 '+em(at)+'，高度 '+em(N(Math.round(ms.alt_m/100)*100))+' 米，'+esc(ms.mcm.best_label_zh),
    body:'整条路线预计存活 '+p0(m.survival)+'，一直贴地飞是 '+p0(m.multipath_bench.survival)+'。这是模型估计，不是实测战绩。',
    advice:'航向 '+String(rx.heading_deg).padStart(3,'0')+'°，目标 M '+rx.target_mach.toFixed(2)+'，保持 '+rx.duration_s+' 秒。'});
}

// Card beside the square under the pointer (or the pinned one): who is there, how much, how sure.
let lastCard='';
function read(hit) {
  const box=$('readout');
  if(!view||!hit){if(!box.hidden)box.hidden=true;lastCard='';return;}
  const l=settings.layer===9?1:settings.layer,{cell:c,teams}=hit,stats=view.stats;
  const rows=[],row=(a,b)=>rows.push('<div><dt>'+a+'</dt><dd>'+b+'</dd></div>');
  // Position samples repeat every 5 s for one pilot, so confidence counts pilots, not samples.
  const seats=stats.sides[0][3]+stats.sides[1][3],perSeat=view.total/Math.max(1,seats);
  const n=[1,2,7].includes(l)?Math.round(c.n/Math.max(1,perSeat)):c.n;
  const what=l===3?'次发射':l===4||l===8?'次死亡':l===5?'人':l===6?'次投放':'人次';
  const grade=ui.evidence(n),thin=n<30;
  if(!c.n)row('没有记录','');
  else{
    const share=t=>l===5?teams[t].n/(stats.sides[t][3]||1):teams[t].n/(view.totals[t].n||1);
    if(!settings.team&&[1,3,4,8,5].includes(l)){
      const a=teams[0].n/c.n;
      rows.push('<div class="split"><dt><span class="t1">蓝 '+p0(a)+'</span><span class="t2">红 '+p0(1-a)+'</span></dt><dd><i style="width:'+(100*a).toFixed(1)+'%"></i></dd></div>');
    }
    if(l===1)row('占全图',(settings.team?p1(share(settings.team-1)):'蓝 '+p1(share(0))+'，红 '+p1(share(1))));
    if(l===2||l===1)row('平均离地',N(c.h/c.n)+' 米');
    if(l===3)row('击落率',thin?'样本不足':(w=>p1(w.p)+' <small>'+p0(w.lo)+'–'+p0(w.hi)+'</small>')(ui.wilson(c.m,c.n)));
    if(l===4)row('能查到来向',N(c.m)+' 次');
    if(l===5)row('平均被锁',fmtSec(c.m/c.n));
    if(l===6)row(settings.mode?'有规避记分':'撑过 15 秒',thin?'样本不足':(w=>p1(w.p)+' <small>'+p0(w.lo)+'–'+p0(w.hi)+'</small>')(ui.wilson(settings.mode?c.q:c.m,c.n)));
    if(l===7){const d=view.eb.diff(c);row(d>0?'胜方更多':'败方更多',thin?'样本不足':(100*Math.abs(d)).toFixed(2)+' 个百分点');}
    if(l===8)row('前 2:30',N(c.q)+' 次');
    row('样本',([1,2,7].includes(l)?'约 ':'')+N(n)+' '+what+' <small class="'+grade.level+'">'+grade.label+'</small>');
  }
  const html='<h3>'+hit.name+'</h3><dl>'+rows.join('')+'</dl>';
  if(html!==lastCard){box.innerHTML=html;lastCard=html;}
  box.hidden=false;
  const [x,y,s]=hit.box,W=viewer.w,H=viewer.h,w=box.offsetWidth,h=box.offsetHeight,gap=10;
  const left=x+s+gap+w<=W-52?x+s+gap:x-gap-w>=8?x-gap-w:Math.max(8,Math.min(W-w-8,x+s/2-w/2));
  const beside=left>=x+s||left+w<=x;
  const top=beside?y+s/2-h/2:y+s+gap+h<=H-8?y+s+gap:y-gap-h;
  box.style.transform='translate('+Math.round(left)+'px,'+Math.round(Math.max(8,Math.min(H-h-8,top)))+'px)';
  if(hit.spoken)$('readoutLive').textContent=box.innerText.replace(/\s+/g,' ');
}

let resultsLayer=0;
function results(){
  const l=settings.layer,m=settings.mode,{stats,totals}=view,{sides,matches}=stats;
  const layout=pack.meta.layouts[settings.scene];
  $('source').textContent=(pack.meta.source==='HM2'?'高度按游戏高度图估算':'高度按地形网格估算')+'，网格 '+pack.meta.step+' 米。机场、建筑和水面会有偏差。当前位置数据是 '+view.g+' × '+view.g+' 格。';
  if(l===9){
    if(routeState.plan)renderRouteUi(false);
    return;
  }
  showAnswer(conclusion());
  const w=(k,n)=>ui.wilson(k,n),iv=x=>x&&x.n>=30?p0(x.lo)+'–'+p0(x.hi):'样本不足';
  const cards=totals.map((c,t)=>{
    if(settings.team&&settings.team!==t+1)return '';
    const a=sides[t],lock=w(...seatRate(c.n,a[3])),win=w(a[1],a[2]),k=m?c.q:c.m;
    const [label,value,sub]=[null,
      ['平均离地',c.n?N(c.h/c.n)+' 米':'—','采样 '+N(c.n)+' 次'],
      ['平均离地',c.n?N(c.h/c.n)+' 米':'—','采样 '+N(c.n)+' 次'],
      m===2?['击落率',pct(c.m,c.n),iv(w(c.m,c.n))]:m===1?['击落',N(c.m),'共发射 '+N(c.n)]:['发射',N(c.n),'击落 '+N(c.m)+'，'+pct(c.m,c.n)],
      ['死亡',N(c.n),'查到来向 '+N(c.m)],
      ['第一次被锁',pct(c.n,a[3]),'区间 '+iv(lock)+'，平均 '+(c.n?fmtSec(c.m/c.n):'—')],
      [m?'有规避记分':'撑过 15 秒',pct(k,c.n),'区间 '+iv(w(k,c.n))+'，'+N(c.n)+' 次'],
      ['胜率',pct(a[1],a[2]),'区间 '+iv(win)],
      ['胜率',pct(a[1],a[2]),'区间 '+iv(win)+'，前 2:30 击落 '+N(a[6])]][l];
    return '<div class="metric"><small><span class="t'+(t+1)+'">'+sideNames[t]+'</span> '+compass(layout,t+1)+'侧</small><strong>'+value+'</strong><span>'+label+'</span><span>'+sub+'</span></div>';
  }).join('');
  let html='<div class="metrics">'+cards+'</div>';
  const table=(head,body)=>'<div class="table-scroll"><table><thead><tr>'+head.map(h=>'<th scope="col">'+h+'</th>').join('')+'</tr></thead><tbody>'+body.join('')+'</tbody></table></div>';
  if(l===2){
    const all=sum({alt:-1});
    html+='<h3>各高度层的停留</h3>'+table(['离地高度','全部','胜方','败方'],bandNames.map((name,a)=>{
      const b=sum({alt:a});
      return '<tr'+(settings.alt===a?' class="is-on"':'')+'><th scope="row">'+name+'</th><td>'+pct(b.n,all.n)+'</td><td>'+pct(b.m,all.m)+'</td><td>'+pct(b.q-b.m,all.q-all.m)+'</td></tr>';
    }));
  }
  if(l===3||l===6){
    const k=l===3?'m':m?'q':'m';
    const row=(name,b)=>{const x=w(b[k],b.n);return '<tr><th scope="row">'+name+'</th><td>'+(b.n>=30?p1(x.p):'—')+'</td><td class="dim">'+(b.n>=30?p1(x.lo)+'–'+p1(x.hi):'样本不足')+'</td><td>'+N(b.n)+'</td></tr>';};
    if(l===3)html+='<h3>按导弹类型</h3>'+table(['类型','击落率','95% 区间','发射'],['主动雷达','半主动雷达','红外'].map((name,i)=>row(name,sum({kinds:[i+1]}))));
    html+='<h3>按离地高度</h3>'+table(['离地高度',l===3?'击落率':'比例','95% 区间',l===3?'发射':'投放'],bandNames.map((name,a)=>row(name,sum({alt:a}))));
  }
  if(l===4||l===5){
    const all=sum({time:-3}),bins=timeNames.map((name,i)=>[name,sum({time:i}).n,i<6?1:i<10?2:4]),peak=Math.max(...bins.slice(0,11).map(b=>b[1]/b[2]));
    html+='<h3>什么时候'+(l===4?'死':'第一次被锁')+'</h3><ol class="bars" aria-label="按时段">'+bins.map(([name,n,slots],i)=>
      '<li'+(settings.time===i||settings.time===-3||(settings.time===-2&&i<5)||(settings.time===-1&&i>=5&&i<8)?' class="is-on"':'')+'><span>'+name+'</span><i style="--w:'+(i>10?0:100*n/slots/Math.max(1,peak)).toFixed(1)+'%"></i><b>'+p0(n/Math.max(1,all.n))+'</b></li>').join('')+'</ol><p class="summary">数字是占整局的比例，条长按每 30 秒折算。</p>';
  }
  if(l===1||l===7||l===8){
    const t=settings.team,rows=rankRoutes(t),best=rows[0];
    html+='<h3>开局路线'+(t?'，'+sideNames[t-1]:'')+'</h3>'+table(['路线','胜率','95% 区间','K/D','全程存活','人次'],rows.map(r=>{
      const a=r.v,x=w(...seatRate(a[1],a[2]));
      const mark=r.thin?'':r===best?(rows.some(q=>q.tie)?'并列最高':rows.length>1?'最高':''):r.tie?'并列最高':'';
      return '<tr><th scope="row">'+r.name+(mark?' <small>'+mark+'</small>':'')+'</th><td>'+(r.thin?'—':p1(r.p))+'</td><td class="dim">'+(r.thin?'样本不足':p1(x.lo)+'–'+p1(x.hi))+'</td><td>'+ratio(a[3],a[4])+'</td><td>'+pct(a[5],a[0])+'</td><td>'+N(a[0])+'</td></tr>';
    }));
  }
  html+='<p class="summary">'+N(matches)+' 局，'+N(sides[0][3]+sides[1][3])+' 人次。'+([1,7,8].includes(l)?'同队胜负相同，路线区间按场数算。':'')+(l===8?'整局 K/D：蓝方 '+ratio(sides[0][4],sides[0][5])+'，红方 '+ratio(sides[1][4],sides[1][5])+'。':'')+'</p>';
  // Same layer, new filter: the big numbers hand over in place.
  const was=resultsLayer===l?[...$('results').querySelectorAll('.metric strong')].map(e=>e.textContent):[];
  resultsLayer=l;
  $('results').innerHTML=html;
  const now=[...$('results').querySelectorAll('.metric strong')];
  if(was.length===now.length)now.forEach((e,i)=>{const v=e.textContent;if(v!==was[i]){e.textContent=was[i];ui.swapText(e,v);}});
}

function update(opts={}){
  if(!pack)return;
  const initSl=sliceForSec(routeState.simTime);
  const cellOpt=settings.layer===9?{...settings,alt:-1,time:initSl,team:3-routeState.side}:settings;
  if(settings.layer===9)routeState.lastSlice=initSl;
  $('map').dataset.heatAlt=String(cellOpt.alt);
  view=cells(pack,cellOpt);
  // Ratios are coloured over the span the readable squares actually cover, not 0–100 %.
  if(settings.layer===6||settings.layer===3&&settings.mode===2){
    const k=settings.layer===6&&settings.mode===1?'q':'m';
    const rates=squares(c=>c.cell.n).list.filter(c=>c.cell.n>=30).map(c=>c.cell[k]/c.cell.n);
    view.ratioScale=rates.length>1?[Math.min(...rates),Math.max(...rates)]:[0,1];
  }
  legend();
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
  const mb=item.detail?(item.detail.bytes/1e6).toFixed(1):'';
  qBtn.textContent=detail?'精细网格 '+pack.meta.g+'²，返回':item.detail?(coarseActive?'位置很粗，载入精细网格 '+mb+' MB':'载入精细网格 '+mb+' MB'):'网格 '+view.g+'²';
  qBtn.disabled=!item.detail;
  const empty=settings.layer!==9&&(view.total===0||settings.layer===3&&settings.mode===1&&!view.totals.some(c=>c.m)||
    settings.layer===8&&settings.mode===1&&!view.totals.some(c=>c.q));
  $('loading').hidden=!empty;
  if(empty)$('loading').dataset.kind='empty';
  if(empty)$('loading').textContent=view.stats.matches?'该筛选下暂无事件':'此布局在所选范围内没有对局';
  if(settings.layer===9)solveActiveRoute(opts);
  else viewer.setPlan(null,null);
}

// The selection plate of the layer list travels like the one in every segmented control.
function railPlate(){
  const host=$('layers'),b=host.querySelector('[aria-pressed="true"]');
  if(!b)return;
  for(const [k,v] of [['x',b.offsetLeft],['y',b.offsetTop],['w',b.offsetWidth],['h',b.offsetHeight]])host.style.setProperty('--plate-'+k,v+'px');
  if(!host.classList.contains('is-ready'))requestAnimationFrame(()=>requestAnimationFrame(()=>host.classList.add('is-ready')));
}
function pageHead(){
  const br=settings.br==='0'?'BR 12.0–13.3 ':settings.br==='all'?'BR 12.0–15.3 ':'顶喷';
  $('pageTitle').textContent=item.label+' · '+br+'怎么飞';
  document.title=item.label+'战术地图 · KOBE Air RB';
}
function stop(){
  clearInterval(timer);timer=null;
  if(routeState.raf){cancelAnimationFrame(routeState.raf);routeState.raf=0;}
  $('play').textContent='▶';$('play').setAttribute('aria-label','播放时间轴');$('play').title='播放时间轴';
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
  $('loading').hidden=false;$('loading').dataset.kind='error';$('loading').textContent=e.message;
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
  $('loading').hidden=false;$('loading').dataset.kind='loading';$('loading').textContent='正在载入地图…';$('quality').disabled=true;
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
    const url=(useFull?await dataBaseReq:'')+fileName+'?v='+desc.sha256.slice(0,12);
    const net=globalThis.KobeSiteChrome?.net;
    let wireBuf;
    // Shared stall-based timeout + retries (also for the raw.githubusercontent.com detail packs).
    if(net?.fetchBytes)wireBuf=await net.fetchBytes(url).catch(e=>{throw /\(\d{3}\)/.test(e?.message||'')?Error('地图数据包读取失败'):e;});
    else{
      const r=await fetch(url);
      if(!r.ok)throw Error('地图数据包读取失败');
      wireBuf=await r.arrayBuffer();
    }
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
  pageHead();
  if(!same||!viewer.terrain)(globalThis.requestIdleCallback||(fn=>setTimeout(fn,200)))(showTerrain,{timeout:1500});
  if(!same)ui.remember(choice.label+' 战术地图','./tactical.html'+(id===manifest.levels[0].id?'':'?map='+id),'战术地图');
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
  // One shared pages_meta.json request per page (site-nav readPagesMeta).
  const chrome=globalThis.KobeSiteChrome;
  const metaReq=(chrome?.readPagesMeta?chrome.readPagesMeta().then(x=>x.meta)
    :fetch('./pages_meta.json',{cache:'no-cache'}).then(r=>(r.ok?r.json():null)))
    .catch(()=>null);
  dataBaseReq=metaReq.then(m=>DATA_BASE.test(m?.data_base)?m.data_base:'./');
  metaReq.then(m=>{if(m){pagesMeta=m;updateChromeStatus();}}).catch(()=>{});

  manifest=await fetch('./tactical-manifest.json',{cache:'no-cache'}).then(r=>r.json());
  if(manifest.format!=='WTM2'||!manifest.levels.length)throw Error('没有有效快照');
  updateChromeStatus();
  for(const m of manifest.levels)$('level').append(new Option(m.label+' · '+N(m.count),m.id));
  for(const pid of PROFILE_ORDER)$('routeProfile').append(new Option(profileLabels[pid]||pid,pid));

  const initSt=parseUrlState();
  applyParsedState(initSt);
  $('level').value=initSt.map;
  $('routeProfile').value=routeState.profile;
  shape();

  $('routeProfile').onchange=e=>{
    routeState.profile=e.target.value;
    drawRouteArt();
    solveActiveRoute({preserveTime:true});
    syncUrl(false);
  };
  for(const [s,lbl] of [[1,'蓝方 T1'],[2,'红方 T2']]){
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
  $('moreFilters').onclick=()=>{
    const open=$('moreFilters').getAttribute('aria-expanded')!=='true';
    $('moreFilters').setAttribute('aria-expanded',String(open));
    $('filterMore').classList.toggle('is-open',open);
  };
  $('ticks').innerHTML=['0:00','0:30','1:00','1:30','2:00','2:30','3:00','4:00','5:00','6:00','7:00','9:00'].map(t=>'<i><span>'+t+'</span></i>').join('');
  layers.forEach(([name,path,use],i)=>{
    const b=document.createElement('button');
    b.type='button';
    b.dataset.layer=i+1;
    b.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+path+'"/></svg><span>'+name+'</span><small>'+use+'</small>';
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

  new ResizeObserver(railPlate).observe($('layers'));
  $('scene').onchange=()=>{
    settings.scene=Number($('scene').value);
    update({preserveTime:true});
    syncUrl(true);
  };
  $('br').onchange=()=>{
    settings.br=$('br').value;
    pageHead();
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
  // While a whole stage is shown the thumb rests at 0:00; Home or ← then picks the first slot.
  $('slider').addEventListener('keydown',e=>{
    if(settings.layer===9||settings.time>=0||!['Home','ArrowLeft','ArrowDown'].includes(e.key))return;
    e.preventDefault();stop();settings.time=0;update();syncUrl(false);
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
    $('play').textContent='Ⅱ';$('play').setAttribute('aria-label','暂停时间轴');$('play').title='暂停时间轴';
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
    if(!manifest||$('legacy')?.hidden)return; // the heat-map page is showing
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
