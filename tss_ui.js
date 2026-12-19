// Embeddable TSS Tournament Hub with URL router, timezone sync & shared .wtcb toolbar.
(function(global){
'use strict';
const E=global.TSS;
const esc=x=>String(x??'').replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
const isKey=key=>/^[A-Za-z0-9_-]{16}$/.test(String(key||''));
const pilot=(name,key)=>isKey(key)?'<a class="tss-pilot" href="./pilot.html?key='+key+'">'+esc(name)+'</a>':esc(name);
const pilotBadge=(key,name='飞行员')=>isKey(key)?' <a class="tss-pilot tss-pilot-badge" href="./pilot.html?key='+key+'" title="查看 '+esc(name)+' 的飞行员档案">档案 ↗</a>':'';
const intNum=n=>Math.round(Number(n)||0).toLocaleString('en-US');

const fmt={all:'全部赛制','1v1':'1v1 单挑赛','2v2':'2v2 双人赛','4v4':'4v4 战队赛'};
const modes={RB:'RB 历史',AB:'AB 街机',SB:'SB 全真',all:'全部模式'};
const windows=[[1,'1天'],[7,'1周'],[30,'1月'],[0,'永久']];
const stages={Swiss:'瑞士轮',Group:'小组赛',Winner:'胜者组',Bracket:'淘汰赛',Loser:'败者组',LoserFinal:'败者组决赛',
  Final:'总决赛',GrandFinal:'总决赛',Semifinal:'半决赛',Bronze:'季军赛'};
const outcomes={advanced:'晋级淘汰赛',advance:'晋级',drop:'落入败者组',rematch:'再战',champion:'冠军',eliminated:'淘汰'};
const presets=[
  [1,E.defaults.hi,'全部权重'],
  [13,E.defaults.hi,'顶喷 Jetstorm 13.0–15.3'],
  [8,12.7,'喷气 8.0–12.7'],
  [1,7.7,'螺旋桨/初喷 1.0–7.7'],
  [1,6.7,'纯螺旋桨 ≤6.7'],
  [7,9.7,'早期喷气 7.0–9.7'],
];
const boards={aircraft:'飞机强度榜',missiles:'空对空导弹命中榜',players:'选手战神榜',pvp:'单局玩家击杀榜',ai:'单局对空 AI 击杀榜',launches:'导弹发射对局榜'};
const BOARD_TO_TAB={aircraft:'aircraft',missiles:'missiles',players:'pilots',pvp:'records',ai:'ai',launches:'launches'};
const TAB_TO_BOARD={aircraft:'aircraft',missiles:'missiles',pilots:'players',players:'players',records:'pvp',pvp:'pvp',ai:'ai',launches:'launches'};
const URL_KEYS=['tab','view','board','tid','tournament','mode','format','size','days','lo','hi','unarchived','min','minimum','split','q','search','focus','round','byes','page','sort','sid','game','series'];

const common={kd:'KD',pure:'纯对位 KD',kr:'KR',wr:'胜率',fire:'场均发射',evade:'场均规避',alive:'人均存活',n:'出击场次'};
const aircraft={name:'飞机',rank:'权重',...common};
const missiles={name:'空对空导弹',kill:'玩家击毁率',hit:'物理命中率',hitKm:'平均命中发射距离',launchKm:'平均发射距离',travelKm:'平均 Travel 路程',maxLaunchKm:'最远发射击杀',maxTravelKm:'最远 Travel 击杀',n:'总发射数',hits:'物理命中数',kills:'玩家击毁数'};
const hall={name:'选手',team:'战队',k:'玩家击杀',d:'死亡',craft:'飞机',rank:'权重',map:'地图',tournament:'赛事',match:'对阵',date:'比赛日期'};
const cols={aircraft,missiles,players:{name:'选手',team:'战队',...common},pvp:hall,ai:{...hall,k:'对空 AI'},
  launches:{k:'全场发射',side1:'队伍 1',side2:'队伍 2',kills:'对空玩家',name:'发射最多',craft:'机型',most:'个人发射',rank:'房间 BR',map:'地图',date:'比赛日期'}};
const clipCols=new Set(['tournament','match','map']);

const num=(n,d=2)=>n==null?'—':n===Infinity?'∞':Number(n).toFixed(d);
const percent=n=>n==null?'—':num(n*100,1)+'%';
const time=v=>v==null?'—':Math.floor(Math.round(v)/60)+'分'+String(Math.round(v)%60).padStart(2,'0')+'秒';
const date=ts=>{
  if(ts==null||!Number.isFinite(Number(ts))||Number(ts)<=0)return '—';
  if(global.KobeSiteChrome?.formatTime)return global.KobeSiteChrome.formatTime(ts,{dateOnly:true,withZone:false});
  return new Date(Number(ts)*1000).toISOString().slice(0,10);
};
const dateTime=ts=>{
  if(ts==null||!Number.isFinite(Number(ts))||Number(ts)<=0)return '—';
  if(global.KobeSiteChrome?.formatTime)return global.KobeSiteChrome.formatTime(ts);
  return new Date(Number(ts)*1000).toISOString().slice(0,16).replace('T',' ')+' UTC';
};
const eventDate=t=>(t?.start?date(t.start):t?.tournament_date_utc||'—');

const craft=x=>String(x||'—').replace(/^f_15ex$/,'F-15EX').replace(/^ef_2000/,'EF-2000').replace(/^rafale/,'Rafale').replace(/_/g,' ');
const label=(k,v)=>k==='rank'?num(v,1):['wr','kill','hit'].includes(k)?percent(v):k.endsWith('Km')?v==null?'—':num(v)+' km':
  k==='alive'?time(v):k==='date'?date(v):k==='craft'?craft(v):typeof v==='number'?num(v,Number.isInteger(v)?0:2):v||'—';
const options=(pairs,v)=>pairs.map(([key,name,attrs=''])=>'<option value="'+esc(key)+'" '+attrs+(String(v)===String(key)?' selected':'')+'>'+esc(name)+'</option>').join('');
const pill=(name,value,active,title)=>'<button type="button" data-'+name+'="'+esc(value)+'" aria-pressed="'+active+'">'+esc(title)+'</button>';
const badge=(text,cls='')=>'<span class="tag '+cls+'">'+esc(text)+'</span>';
const blank=text=>'<div class="empty">'+esc(text)+'</div>';
const hint=t=>(t.stages.includes('Swiss')?'瑞士轮':t.stages.includes('Group')?'小组赛':'')+
  (t.stages.some(x=>x==='Winner'||x==='Bracket')?(t.stages.some(x=>['Swiss','Group'].includes(x))?' + ':'')+
  (t.stages.includes('Loser')?'双败淘汰':'单败淘汰'):'') || (/swiss/i.test(t.type_tournament)?'瑞士轮':/double/i.test(t.type_tournament)?'双败淘汰':'单败淘汰');
const outcomeLabel=g=>!g.winner?'结果待定':g.winner==='draw'?'平局':g.winner+' 胜';
const link=g=>{
  const sid=g.session_id_hex;
  if(!/^[0-9a-f]{16}$/.test(sid))return '';
  const wtcb=g.wtcb||'';
  if(/^https:\/\/raw\.githubusercontent\.com\/SuzumiyaHaruhi719\/wt-air-rb-kobe-web\/wtcb-tss(?:-\d{2})?\/[a-f0-9]{16}\.wtcb$/.test(wtcb)&&wtcb.endsWith('/'+sid+'.wtcb')) {
    return '<span class="dl-group"><button type="button" class="download wtcb-online" data-wtcb-online="'+esc(wtcb)+'" data-sid="'+sid+'">⚡ 在线转 Tacview</button>'+
      '<a class="wtcb-raw" href="'+esc(wtcb)+'" data-wtcb-dl="'+esc(wtcb)+'" data-sid="'+sid+'" download="'+sid+'.wtcb" rel="noopener noreferrer">↓ .wtcb</a></span>';
  }
  const href=g.acmi||'';
  return href==='./acmi_zip/'+sid+'.zip.acmi' ||
    /^https:\/\/github\.com\/SuzumiyaHaruhi719\/wt-air-rb-kobe-web\/releases\/download\/tss-acmi-b\d{2,}\/[a-f0-9]{16}\.zip\.acmi$/.test(href) && href.endsWith('/'+sid+'.zip.acmi')
    ?'<a class="download" download href="'+esc(href)+'">↓ .zip.acmi</a>':badge('回放待归档');
};

function readHiddenColumns(){
  const map={};
  for(const b of Object.keys(cols)){
    try{
      const raw=typeof localStorage!=='undefined'?localStorage.getItem('tss.columns.v1.'+b):null;
      if(raw){
        const arr=JSON.parse(raw);
        if(Array.isArray(arr)){
          const valid=arr.filter(k=>k!=='name'&&Object.hasOwn(cols[b],k));
          if(valid.length)map[b]=new Set(valid);
        }
      }
    }catch{}
  }
  return map;
}

function saveHiddenColumns(b,set){
  try{
    if(typeof localStorage!=='undefined'){
      if(set?.size)localStorage.setItem('tss.columns.v1.'+b,JSON.stringify([...set]));
      else localStorage.removeItem('tss.columns.v1.'+b);
    }
  }catch{}
}

async function loadJSON(path,hash,size) {
  const response=await fetch(path);
  if(!response.ok)throw Error('赛事数据暂不可用 · HTTP '+response.status);
  let raw=await response.arrayBuffer();
  const prefix=new Uint8Array(raw,0,Math.min(2,raw.byteLength));
  if(prefix[0]===31 && prefix[1]===139) {
    if(!globalThis.DecompressionStream)throw Error('浏览器不支持赛事压缩包，请升级后再试');
    const stream=new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'));
    raw=await new Response(stream).arrayBuffer();
  }
  if(hash) {
    if(raw.byteLength!==size)throw Error('赛事数据长度不匹配');
    const digest=await crypto.subtle.digest('SHA-256',raw);
    if(Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,'0')).join('')!==hash)throw Error('赛事数据校验失败');
  }
  return JSON.parse(new TextDecoder().decode(raw));
}

let pilotSearchModPromise=null;
function bindPilotJumpSearch(form){
  if(!form||form.dataset.mounted==='1')return;
  if(!pilotSearchModPromise){
    const base=(typeof document!=='undefined'&&document.baseURI)?document.baseURI:location.href;
    pilotSearchModPromise=import(new URL('./pilot_search.js',base).href).catch(()=>null);
  }
  pilotSearchModPromise.then(mod=>{
    if(mod?.attachPilotSearch&&form.isConnected)mod.attachPilotSearch(form);
  });
}

async function mount(root,source=root.dataset.source) {
  const url=new URL(source,document.baseURI),data=await loadJSON(url);
  if(data.schema!=='TSS1')throw Error('不兼容的赛事数据');
  root.classList.add('tss');

  const q={...E.defaults};
  const hidden=readHiddenColumns(),sort={},cache=new Map(),details=new Map();
  const validBrSet=new Set(Array.from({length:44},(_,i)=>E.br(i)));
  let view='events',board='aircraft',page=0,liveQuery=null,serial=0,round=0,focusTeam='',search='',showByes=false;
  let activeModalSid='',activeModalSeries='',modalHistoryPushed=false,closingModalPopPending=false,applyingPopstate=false,observer=null;

  const totalTournaments=data.tournaments.length;
  const totalGames=data.tournaments.reduce((s,x)=>s+(x.downloaded||0),0);
  const asofEpoch=data.asof||data.generated;

  function updateChromeStatus(){
    const chrome=global.KobeSiteChrome;
    if(!chrome)return;
    chrome.setStatus({
      state:'sync',
      text:'云端同步 · '+intNum(totalTournaments)+' 场赛事 · '+intNum(totalGames)+' 局录像',
      title:'TSS 空战锦标赛归档 · '+intNum(totalTournaments)+' 场赛事 · '+intNum(totalGames)+' 局可验证录像 · 快照 '+chrome.formatTime(asofEpoch),
      footerEpoch:asofEpoch,
      footerPrefix:'赛事数据快照 ',
    });
  }
  updateChromeStatus();

  // Persistent DOM skeleton so .wtcb-bar, pilot search & <dialog> are never destroyed on re-renders
  root.innerHTML=
    '<div class="tss-head-slot"></div>'+
    '<div class="tss-filters-slot"></div>'+
    '<div class="tss-wtcb-slot"></div>'+
    '<div class="tss-subnav-slot"></div>'+
    '<section class="body"></section>'+
    '<dialog class="tss-modal"></dialog>';

  const headSlot=root.querySelector('.tss-head-slot');
  const filtersSlot=root.querySelector('.tss-filters-slot');
  const wtcbSlot=root.querySelector('.tss-wtcb-slot');
  const subnavSlot=root.querySelector('.tss-subnav-slot');
  const body=root.querySelector('.body');
  const dialog=root.querySelector('dialog');

  if(global.KobeWtcbToolbar?.mount){
    global.KobeWtcbToolbar.mount(wtcbSlot);
  }else if(global.KobeWtcbToolbar?.html){
    wtcbSlot.innerHTML=global.KobeWtcbToolbar.html();
  }

  const selected=()=>data.tournaments.find(t=>t.tournament_id===q.tournament);
  const defaultOrder=id=>({field:['pvp','ai','launches'].includes(id)?'k':id==='missiles'?'kill':'kd',asc:false});
  const order=id=>sort[id]||defaultOrder(id);

  function readCombinedParams(){
    const p=new URLSearchParams(location.search);
    const rawHash=String(location.hash||'').replace(/^#/,'');
    if(rawHash.includes('=')){
      const hp=new URLSearchParams(rawHash);
      for(const [k,v] of hp.entries())if(!p.has(k))p.set(k,v);
    }
    return p;
  }

  function parseUrlState(){
    const p=readCombinedParams();
    const rawTid=Number(p.get('tid')??p.get('tournament')??0);
    const tid=data.tournaments.some(t=>t.tournament_id===rawTid)?rawTid:0;

    const rawFmt=p.get('format')||p.get('size')||'all';
    const nextFmt=Object.hasOwn(fmt,rawFmt)?rawFmt:'all';

    const rawMode=p.get('mode')||'RB';
    const nextMode=Object.hasOwn(modes,rawMode)?rawMode:'RB';

    const rawDays=Number(p.get('days')??0);
    const nextDays=[0,1,7,30].includes(rawDays)?rawDays:0;

    let lo=Number(p.get('lo')??1);
    let hi=Number(p.get('hi')??E.defaults.hi);
    if(!validBrSet.has(lo))lo=1;
    if(!validBrSet.has(hi))hi=E.defaults.hi;
    if(lo>hi)[lo,hi]=[hi,lo];

    const unarchived=p.get('unarchived')==='1';
    const rawMin=Number(p.get('min')??p.get('minimum')??3);
    const minimum=[1,3,5,10,25].includes(rawMin)?rawMin:3;
    const split=p.get('split')!=='0';

    const rawTab=(p.get('tab')||'').trim().toLowerCase();
    const rawView=(p.get('view')||'').trim().toLowerCase();
    const rawBoard=(p.get('board')||'').trim().toLowerCase();

    let nextView=tid?'teams':'events';
    let nextBoard='aircraft';

    if(TAB_TO_BOARD[rawTab]){
      nextView='stats';
      nextBoard=TAB_TO_BOARD[rawTab];
    }else if(rawTab==='brackets'||rawTab==='bracket'||rawView==='bracket'||rawView==='brackets'){
      nextView=tid?'bracket':'events';
    }else if(rawTab==='teams'||rawTab==='roster'||rawView==='teams'||rawView==='roster'){
      nextView=tid?'teams':'events';
    }else if(rawTab==='stats'||rawView==='stats'){
      nextView='stats';
      if(TAB_TO_BOARD[rawBoard])nextBoard=TAB_TO_BOARD[rawBoard];
    }else if(rawTab==='events'||rawView==='events'){
      nextView=tid?'teams':'events';
    }
    if(TAB_TO_BOARD[rawBoard]&&nextView==='stats')nextBoard=TAB_TO_BOARD[rawBoard];

    const nextSearch=p.get('q')??p.get('search')??'';
    const nextFocus=p.get('focus')||'';
    const rawRound=Number(p.get('round')??0);
    const nextRound=Number.isInteger(rawRound)&&rawRound>=0?rawRound:0;
    const nextByes=p.get('byes')==='1';
    const rawPage=Number(p.get('page')??0);
    const nextPage=Number.isInteger(rawPage)&&rawPage>=0?rawPage:0;

    let sortSpec=null;
    const rawSort=p.get('sort')||'';
    if(rawSort){
      const [field,dir]=rawSort.split(':');
      if(field&&Object.hasOwn(cols[nextBoard],field)){
        sortSpec={board:nextBoard,field,asc:dir==='asc'};
      }
    }

    const rawSid=(p.get('sid')||p.get('game')||'').trim().toLowerCase();
    const sid=/^[0-9a-f]{16}$/.test(rawSid)?rawSid:'';
    const series=(p.get('series')||'').trim();

    return {
      tid,format:nextFmt,mode:nextMode,days:nextDays,lo,hi,unarchived,minimum,split,
      view:nextView,board:nextBoard,search:nextSearch,focusTeam:nextFocus,
      round:nextRound,showByes:nextByes,page:nextPage,sortSpec,sid,series,
    };
  }

  function applyParsedState(st){
    q.tournament=st.tid;
    q.format=st.format;
    q.mode=st.mode;
    q.days=st.days;
    q.lo=st.lo;
    q.hi=st.hi;
    q.unarchived=st.unarchived;
    q.minimum=st.minimum;
    q.split=st.split;
    view=st.view;
    board=st.board;
    search=st.search;
    focusTeam=st.focusTeam;
    round=st.round;
    showByes=st.showByes;
    page=st.page;
    for(const k of Object.keys(sort))if(!k.startsWith('sub-'))delete sort[k];
    if(st.sortSpec)sort[st.sortSpec.board]={field:st.sortSpec.field,asc:st.sortSpec.asc};
  }

  function currentPageKey(){
    const curSort=order(board);
    return JSON.stringify([
      q.tournament,q.format,q.mode,q.days,q.lo,q.hi,q.unarchived,q.minimum,q.split,
      view,board,search,focusTeam,round,showByes,page,curSort.field,curSort.asc,
    ]);
  }

  function buildUrlString(){
    const params=new URLSearchParams(location.search);
    for(const k of URL_KEYS)params.delete(k);

    const tabName=view==='events'?'events'
      :view==='teams'?'teams'
      :view==='bracket'?'brackets'
      :(BOARD_TO_TAB[board]||'aircraft');

    if(q.tournament>0)params.set('tid',String(q.tournament));
    if(!(view==='events'&&q.tournament===0))params.set('tab',tabName);
    if(q.mode!=='RB')params.set('mode',q.mode);
    if(q.format!=='all')params.set('format',q.format);
    if(q.days>0)params.set('days',String(q.days));
    if(q.lo!==1)params.set('lo',String(q.lo));
    if(q.hi!==E.defaults.hi)params.set('hi',String(q.hi));
    if(q.unarchived&&(q.lo>1||q.hi<E.defaults.hi))params.set('unarchived','1');
    if(view==='stats'){
      if(board==='players'&&q.minimum!==3)params.set('min',String(q.minimum));
      if(!q.split)params.set('split','0');
      const curSort=sort[board];
      const defSort=defaultOrder(board);
      if(curSort&&(curSort.field!==defSort.field||curSort.asc!==defSort.asc)){
        params.set('sort',curSort.field+':'+(curSort.asc?'asc':'desc'));
      }
      if(page>0)params.set('page',String(page));
    }
    if(view==='events'&&search.trim())params.set('q',search.trim());
    if(view==='bracket'){
      if(focusTeam)params.set('focus',focusTeam);
      if(round>0)params.set('round',String(round));
      if(showByes)params.set('byes','1');
    }
    if(activeModalSid)params.set('sid',activeModalSid);
    else if(activeModalSeries)params.set('series',activeModalSeries);

    const qs=params.toString();
    return location.pathname+(qs?'?'+qs:'');
  }

  function syncUrl(push=false,targetScrollY=null,extraState=null){
    if(applyingPopstate||typeof history==='undefined')return;
    const nextUrl=buildUrlString();
    const curUrl=location.pathname+location.search;
    if(push&&nextUrl!==curUrl){
      try{
        history.replaceState({...(history.state||{}),scrollY:window.scrollY},'',curUrl);
        history.pushState({scrollY:targetScrollY??window.scrollY,...(extraState||{})},'',nextUrl);
      }catch{}
    }else{
      try{
        history.replaceState({...(history.state||{}),scrollY:window.scrollY,...(extraState||{})},'',nextUrl);
      }catch{}
    }
  }

  function event(t) {
    if(!cache.has(t.tournament_id))cache.set(t.tournament_id,(async()=>{
      const result={...t,teams:[],series:[],standings:[]};
      for(const shard of t.shards) {
        if(!/^(1v1|2v2|4v4)\/\d+\/[0-9a-f]{64}\.json(?:\.gz)?$/.test(shard.path))throw Error('赛事路径错误');
        for(const [k,v] of await loadJSON(new URL(shard.path,url),shard.sha256,shard.bytes)) {
          if(!['teams','series','standings'].includes(k))throw Error('赛事记录错误');
          result[k].push(v);
          if(k==='series')for(const g of v.games)details.set(g.session_id_hex,{t:result,s:v,g});
        }
      }
      return result;
    })());
    return cache.get(t.tournament_id);
  }

  const categories=()=>Object.entries(fmt).map(([v,n])=>pill('format',v,q.format===v,n)).join('');
  const modeBar=()=>Object.entries(modes).map(([v,n])=>pill('mode',v,q.mode===v,n)).join('');
  const timeBar=()=>windows.map(([v,n])=>pill('days',v,q.days===v,n)).join('');

  function countUnarchivedMatching(){
    return data.tournaments.filter(t=>{
      const hasBr=Array.isArray(t.br_range)&&t.br_range.length>=2&&Number(t.br_range[1])>0;
      if(hasBr)return false;
      if(q.format!=='all'&&q.format!==t.format)return false;
      if(q.mode!=='all'&&q.mode!==t.game_mode)return false;
      if(q.days&&!(t.start<=data.generated&&Math.max(t.end,t.start)>=data.generated-q.days*86400))return false;
      if(q.hi<8&&/\b(jet|jetstorm)\b/i.test(String(t.name||'')))return false;
      return true;
    }).length;
  }

  function renderHead(list){
    const t=selected();
    const existingForm=headSlot.querySelector('.tss-pilot-jump');
    if(!existingForm){
      headSlot.innerHTML=
        '<div class="heading">'+
          '<div class="hero-left"></div>'+
          '<div class="hero-right">'+
            '<span class="hero-meta"></span>'+
            '<form class="tss-pilot-jump" action="./pilot.html" role="search">'+
              '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="7" cy="7" r="4.8"/><path d="m10.6 10.6 3.4 3.4"/></svg>'+
              '<input name="q" type="search" placeholder="查飞行员 / 联队 / 录像 ID…" autocomplete="off" maxlength="128" aria-label="查询飞行员或录像">'+
              '<button type="submit">查询</button>'+
              '<div class="pilot-options" hidden></div>'+
            '</form>'+
          '</div>'+
        '</div>';
      bindPilotJumpSearch(headSlot.querySelector('.tss-pilot-jump'));
    }
    headSlot.querySelector('.hero-left').innerHTML=
      '<small>WAR THUNDER　/　赛事档案</small>'+
      '<h1>'+esc(t?t.name:'TSS 空战锦标赛')+'</h1>';
    headSlot.querySelector('.hero-meta').innerHTML=t
      ?'<button type="button" data-event="0">← 返回赛事目录</button>'
      :'<span class="scope">'+intNum(list.length)+' 项赛事 · '+intNum(list.reduce((n,x)=>n+x.downloaded,0))+' 场回放</span>';
  }

  function renderFilters(list){
    const selectedPreset=presets.findIndex(([a,b])=>a===q.lo&&b===q.hi);
    const r=Array.from({length:44},(_,i)=>E.br(i)).map(n=>[n,n.toFixed(1)]);
    const leagues=[[0,'全部赛事'],...list.map(x=>[x.tournament_id,eventDate(x)+' · '+x.name+' · '+x.format])];
    if(q.tournament&&!leagues.some(([id])=>id===q.tournament)){
      const cur=selected();
      if(cur)leagues.splice(1,0,[cur.tournament_id,eventDate(cur)+' · '+cur.name+' · '+cur.format]);
    }
    const narrowedBr=q.lo>1||q.hi<E.defaults.hi;
    const unarchN=narrowedBr?countUnarchivedMatching():0;
    const unarchToggle=narrowedBr&&unarchN>0
      ?'<label class="check-pill" title="尚未归档录像而无实测权重的待采集赛事"><input type="checkbox" data-q="unarchived"'+(q.unarchived?' checked':'')+'>含未归档权重 ('+unarchN+')</label>'
      :'';
    filtersSlot.innerHTML=
      '<section class="filters">'+
        '<div class="line"><div class="seg">'+categories()+'</div><div class="seg">'+modeBar()+'</div><div class="seg">'+timeBar()+'</div></div>'+
        '<div class="line">'+
          '<label class="selector">具体赛事<select data-q="tournament">'+options(leagues,q.tournament)+'</select></label>'+
          '<label>最低权重<select data-q="lo">'+options(r,q.lo)+'</select></label><span>—</span>'+
          '<label>最高权重<select data-q="hi">'+options(r,q.hi)+'</select></label>'+
          '<label>快速选择<select data-q="preset">'+
            options([[-1,'自定义','disabled hidden'],...presets.map((p,i)=>[i,p[2]])],selectedPreset)+
          '</select></label>'+
          unarchToggle+
        '</div>'+
      '</section>';
  }

  function renderSubnav(){
    const t=selected();
    const facts=t
      ?'<p class="facts">'+badge(t.format,'mint')+' '+badge(t.game_mode)+' '+esc(dateTime(t.start))+'　·　'+
        esc(hint(t))+'　·　'+t.starting_teams+' 支参赛队　·　'+t.downloaded+' 场已归档'+
        (Array.isArray(t.br_range)&&t.br_range.length>=2?'　·　BR '+(t.br_range[0]===t.br_range[1]?num(t.br_range[0],1):num(t.br_range[0],1)+'–'+num(t.br_range[1],1)):'')+
        (t.champion?'　🏆 '+esc(t.champion)+(t.champion_source==='standings'?'（积分排名）':''):'')+'</p>'
      :'';
    const tabMap=t
      ?{teams:'参赛战队与选手 Roster',bracket:'赛程对阵',stats:'赛事数据榜单'}
      :{events:'赛事目录',stats:'赛事数据榜单'};
    subnavSlot.innerHTML=facts+
      '<nav class="tss-tabs" aria-label="赛事视图">'+
      Object.entries(tabMap).map(([v,n])=>pill('view',v,view===v,n)).join('')+
      '</nav>';
  }

  function catalog(list) {
    const narrowedBr=q.lo>1||q.hi<E.defaults.hi;
    const brNote=narrowedBr&&!q.unarchived
      ?'已自动排除尚无实测权重的未归档赛事（切回「全部权重」或勾选「含未归档权重」可查看待采集赛事）。'
      :'回放数按已归档 / 有回放编号的对局统计。';
    return '<div class="heading">'+
      '<h2>全部赛事 <em data-event-count>'+list.length+'</em></h2>'+
      '<div class="tss-search-box">'+
        '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="7" cy="7" r="4.8"/><path d="m10.6 10.6 3.4 3.4"/></svg>'+
        '<input aria-label="搜索赛事" placeholder="搜索赛事名称或 TID" data-search value="'+esc(search)+'">'+
        '<button type="button" class="search-clear" data-clear-search aria-label="清空搜索"'+(search?'':' hidden')+'>×</button>'+
      '</div>'+
    '</div>'+
    '<div class="cards">'+list.map(t=>{
      const brTag=Array.isArray(t.br_range)&&t.br_range.length>=2&&t.br_range[1]>0
        ?' '+badge('BR '+(t.br_range[0]===t.br_range[1]?num(t.br_range[0],1):num(t.br_range[0],1)+'–'+num(t.br_range[1],1)),'blue')
        :'';
      return '<button type="button" class="event" data-event="'+t.tournament_id+'" data-name="'+esc(t.name.toLowerCase()+' '+t.tournament_id)+'">'+
        '<span class="line">'+badge(t.format,'mint')+badge(t.game_mode)+brTag+'<span class="muted">'+esc(eventDate(t))+'</span></span>'+
        '<strong>'+esc(t.name)+'</strong><span class="muted">TID '+t.tournament_id+'　·　'+esc(hint(t))+(t.best_of?.length?'　'+esc(t.best_of.join(' / ')):'')+'</span>'+
        '<span class="metrics"><span>'+(t.refreshed?t.registered_teams+' 支注册队':'待采集')+'</span><span>回放 '+t.downloaded+' / '+t.games+'</span><b>↗</b></span></button>';
    }).join('')+'</div>'+
    '<div class="empty search-empty" hidden></div>'+
    (!list.length?blank('该筛选范围内暂无赛事'):'')+
    '<p class="muted foot-note">'+esc(brNote)+'</p>';
  }

  function soloPilotMap(t){
    const m=new Map();
    for(const team of t.teams||[]){
      if(team.players?.length===1&&isKey(team.players[0].player_key)){
        m.set(team.real_name,team.players[0].player_key);
      }
    }
    return m;
  }

  function teams(t) {
    if(!t.teams.length)return blank('报名信息尚未公布或仍在采集');
    return '<div class="heading"><h2>参赛阵容 <em>'+t.teams.length+'</em></h2><span class="muted">系列赛胜负不计轮空 · 场次按已归档回放统计</span></div>'+
      '<div class="cards">'+[...t.teams].sort((a,b)=>b.wins-a.wins||b.games_played-a.games_played).map(team=>
      '<article class="roster"><div class="line"><strong>'+esc(team.real_name)+'</strong>'+badge(team.wins+' 胜 '+team.losses+' 负','mint')+'</div>'+
      '<p>'+team.games_played+' 场出战　'+esc(team.confirmed?'已确认':'已注册')+'</p>'+
      team.players.map(p=>'<div class="person"><div><b>'+pilot(p.nick,p.player_key)+'</b> '+badge(p.role==='captain'?'队长':p.reserve||p.role==='reserve'?'替补':p.role==='observed'?'回放选手':'队员')+' <small>'+p.games_played+' 场</small></div>'+
      '<span>'+esc(p.aircraft.map(craft).join(' / ')||'尚无出战记录')+'</span></div>').join('')+
      '<button type="button" data-track="'+esc(team.real_name)+'">查看晋级路线 →</button></article>').join('')+'</div>';
  }

  const isByeOrEmpty=s=>!s.games.length&&(!s.team_a||!s.team_b);
  const inFocus=s=>focusTeam&&[s.team_a,s.team_b].includes(focusTeam);

  function match(s,qualifiers) {
    const featured=focusTeam && [s.team_a,s.team_b].includes(focusTeam);
    const side=k=>{
      const n=s['team_'+k],qualified=qualifiers instanceof Map?qualifiers.get(n):null;
      const next=s.next?.[k]||(qualified&&qualified!=='pending'?{kind:qualified}:null),won=!!n&&n===s.series_winner;
      return '<div class="side '+(won?'won':'')+'" data-team="'+esc(n)+'"><span>'+esc(n||(!s.series_winner?'待定':'轮空'))+'</span>'+
        (next?.to?'<button type="button" data-goto="'+esc(next.to)+'">'+esc(outcomes[next.kind])+(next.kind==='drop'?' ↘':' ↗')+'</button>':next?'<small>'+esc(outcomes[next.kind])+'</small>':'')+
        '<b>'+s['score_'+k]+'</b></div>';
    };
    return '<article class="match '+(featured?'featured':focusTeam?'dim':'')+'" tabindex="0" role="button" '+(isByeOrEmpty(s)?'data-bye ':'')+'data-series="'+esc(s.series_id)+'">'+
      '<div class="match-id"><span>'+esc(s.bo)+(String(s.bo_source).startsWith('observed')?' · 推断':'')+(s.games.length>1&&s.game_order!=='start_time'?' · 顺序待核':'')+'</span><span>M'+s.match_id+'</span></div>'+
      side('a')+side('b')+'<div class="strip">'+s.games.map(g=>'<button type="button" data-game="'+g.session_id_hex+'" class="'+(g.winner===s.team_b?'bwin':'awin')+'">G'+g.game_index+' · '+
      esc(outcomeLabel(g))+' · '+esc(g.map||'地图待归档')+'</button>').join('')+
      (!s.games.length?'<small>'+(s.team_a&&s.team_b?'无回放编号':'轮空或待定')+'</small>':'')+'</div></article>';
  }

  function tree(t) {
    const all=t.series.filter(s=>!['Swiss','Group'].includes(s.stage));
    if(!all.length)return '';
    const lower=s=>s.stage==='Loser'||s.stage==='LoserFinal';
    const finals=s=>s.stage==='Final'||s.stage==='GrandFinal';
    const double=all.some(lower);
    const byes=all.filter(isByeOrEmpty).length;
    const list=all.filter(s=>showByes||!isByeOrEmpty(s)||inFocus(s));
    const stageOrder=['Winner','Bracket','WinnerFinal','Loser','LoserFinal','Semifinal','Bronze','Final','GrandFinal'];
    list.sort((a,b)=>stageOrder.indexOf(a.stage)-stageOrder.indexOf(b.stage)||a.round-b.round||a.pair-b.pair);
    const upper=list.filter(s=>!lower(s)),loser=list.filter(lower),final=upper.find(finals);
    const upperLast=upper.filter(s=>['Winner','Bracket','WinnerFinal'].includes(s.stage)).at(-1);
    const lowerWinner=upper.filter(s=>s.stage==='Semifinal').at(-1)?.series_winner||loser.at(-1)?.series_winner;
    const finalist=final&&[final.team_a,final.team_b].includes(lowerWinner)?lowerWinner:
      upperLast?.series_winner&&final?[final.team_a,final.team_b].find(n=>n&&n!==upperLast.series_winner):null;
    function roundLabel(s) {
      if(finals(s))return /reset/i.test(s.round_label)?'总决赛 · 重赛':'总决赛';
      if(s.stage==='WinnerFinal'||double&&s.round_label==='Upper Final')return '胜者组决赛';
      if(s.stage==='Winner'||s.stage==='Bracket'){
        if(!double&&s.round_label==='Semifinal')return '半决赛';
        return (double?'胜者组':'淘汰赛')+' R'+s.round;
      }
      return s.stage==='Loser'?'败者组 R'+s.round:stages[s.stage]||s.round_label;
    }
    function track(id,title,items,terminal) {
      if(!items.length)return '';
      const groups=new Map();
      for(const s of items) {
        const key=s.stage+'-'+s.round+(finals(s)?'-'+s.pair:'');
        if(!groups.has(key))groups.set(key,[]);
        groups.get(key).push(s);
      }
      const columns=[...groups.values()].map(group=>{
        const s=group[0];
        return '<section class="round" data-stage="'+esc(s.stage)+'"><h4>'+esc(roundLabel(s))+
          '<small>'+group.length+' 组</small></h4><div class="pairs">'+group.map(x=>match(x)).join('')+'</div></section>';
      });
      return '<section class="rail" data-rail="'+id+'"><div class="rail-head"><h3>'+title+
        '</h3><div class="rail-controls"><button type="button" data-pan="-1" aria-label="上一轮" disabled>←</button>'+
        '<button type="button" data-pan="1" aria-label="下一轮">→</button></div></div>'+
        '<div class="rail-scroll" tabindex="0" role="region" aria-label="'+title+'"><div class="rounds">'+
        columns.join('')+terminal+'</div></div></section>';
    }
    const champion=t.champion?'<section class="round terminal"><h4>冠军</h4><div class="champion">🏆 <strong>'+
      esc(t.champion)+'</strong></div></section>':'';
    const onward=final&&finalist?'<section class="round terminal"><h4>晋级总决赛</h4><button type="button" class="advance-final" data-goto="'+
      esc(final.series_id)+'"><strong>'+esc(finalist)+'</strong> →</button></section>':'';
    const jump=(s,name)=>s?'<button type="button" data-goto="'+esc(s.series_id)+'">'+name+'</button>':'';
    return '<div class="tree"><div class="heading"><h2>淘汰赛对阵</h2><div class="line jumps">'+
      jump(upper[0],'主线')+jump(loser[0],'败者组')+jump(final,'总决赛')+
      (byes?'<button type="button" data-toggle-byes aria-pressed="'+showByes+'">'+(showByes?'隐藏':'显示')+'轮空/空位 ('+byes+')</button>':'')+
      '</div></div>'+track('main',double?'主线 · 胜者组 → 总决赛 → 冠军':'淘汰赛 → 总决赛 → 冠军',upper,champion)+
      track('lower','败者组晋级线',loser,onward)+'</div>';
  }

  function syncRail(scroller) {
    const rail=scroller.closest('.rail');
    if(!rail)return;
    rail.querySelector('[data-pan="-1"]').disabled=scroller.scrollLeft<1;
    rail.querySelector('[data-pan="1"]').disabled=scroller.scrollWidth-scroller.scrollLeft-scroller.clientWidth<2;
  }

  function activateRails() {
    const rails=root.querySelectorAll('.rail-scroll');
    if(!rails.length)return;
    observer=new ResizeObserver(entries=>entries.forEach(({target})=>syncRail(target)));
    for(const el of rails) {
      observer.observe(el);
      el.addEventListener('scroll',()=>syncRail(el),{passive:true});
      syncRail(el);
      let drag;
      el.addEventListener('pointerdown',e=>{
        if(e.pointerType!=='mouse'||e.button!==0||e.target.closest('button,.match'))return;
        drag={x:e.clientX,left:el.scrollLeft};
        el.setPointerCapture(e.pointerId);
        el.classList.add('panning');
      });
      el.addEventListener('pointermove',e=>{if(drag)el.scrollLeft=drag.left+drag.x-e.clientX});
      el.addEventListener('lostpointercapture',()=>{drag=null;el.classList.remove('panning')});
    }
  }

  function illuminate(node) {
    const card=node?.closest?.('.tree .match');
    const team=card&&(node.closest('.side')||card.querySelector('.won'))?.dataset.team;
    for(const side of root.querySelectorAll('.tree .side')) {
      side.classList.toggle('traced',!!team&&side.dataset.team===team);
    }
    for(const m of root.querySelectorAll('.tree .match')) {
      m.classList.toggle('traced',!!team&&!!m.querySelector('.traced'));
    }
  }
  root.addEventListener('pointerover',e=>{if(e.target.closest('.tree .match'))illuminate(e.target)});
  root.addEventListener('pointerout',e=>{if(e.target.closest('.tree .match')&&!e.relatedTarget?.closest?.('.tree .match'))illuminate(null)});

  function bracket(t) {
    if(!t.series.length)return blank('赛程尚未公布或仍在采集');
    const st=t.standings;
    const soloMap=soloPilotMap(t);
    let html='<div class="heading"><h2>'+t.starting_teams+' 支参赛队 → '+(t.champion?'🏆 '+esc(t.champion)+(t.champion_source==='standings'?'（积分排名）':''):'赛事进程')+'</h2><label>追踪战队<select data-q="focus">'+
      options([['','全部战队'],...t.teams.map(x=>[x.real_name,x.real_name])],focusTeam)+'</select></label></div>';
    const projection=focusTeam || t.champion;
    if(projection){
      const run=t.series.filter(s=>[s.team_a,s.team_b].includes(projection));
      if(run.length)html+='<div class="trail-title">'+esc(projection)+pilotBadge(soloMap.get(projection),projection)+' · '+(focusTeam?'晋级路线':'夺冠路线')+'</div><div class="trail">'+run.map(s=>{
        const won=s.series_winner===projection,opponent=s.team_a===projection?s.team_b:s.team_a;
        const status=!opponent?'轮空':!s.series_winner?(s.games.some(g=>g.winner==='draw')?'平':'待定'):won?'胜':'负';
        return '<button type="button" class="'+(won?'success':'')+'" data-inspect="'+esc(s.series_id)+'"><small>'+
          esc(stages[s.stage]||s.stage)+' R'+s.round+' · '+esc(s.bo)+'</small><b>'+status+'　'+
          (s.team_a===projection?s.score_a+' : '+s.score_b:s.score_b+' : '+s.score_a)+'</b><span>'+esc(opponent||'—')+'</span></button>';
      }).join('')+'</div>';
    }
    if(st.length) {
      const safeRound=st[round]?round:0;
      const entry=st[safeRound]||st[0],final=st.filter(x=>x.stage===entry.stage&&x.group===entry.group).at(-1);
      const quali=new Map(final.teams.map(x=>[x.team,x.qualification]));
      html+='<h2>'+esc(stages[entry.stage])+' · 累计战绩</h2><div class="seg wrap">'+st.map((r,i)=>pill('round',i,i===safeRound,
        (r.stage==='Group'?'小组 '+String.fromCharCode(64+r.group)+' ':'瑞士轮 ')+'R'+r.round)).join('')+'</div>'+
        '<div class="standings"><div class="scroll"><table><thead><tr><th>战队</th><th>胜</th><th>负</th><th>平</th><th>积分</th><th>晋级</th></tr></thead><tbody>'+
        entry.teams.map(x=>'<tr><td>'+esc(x.team)+pilotBadge(soloMap.get(x.team),x.team)+'</td><td>'+x.wins+'</td><td>'+x.losses+'</td><td>'+x.draws+'</td><td>'+(x.points??'—')+'</td><td>'+
        ({advanced:'晋级淘汰赛',eliminated:'淘汰'}[quali.get(x.team)]||'—')+'</td></tr>').join('')+'</tbody></table></div><div class="swiss">'+
        t.series.filter(s=>s.stage===entry.stage&&s.round===entry.round&&(s.group||1)===entry.group).map(s=>match(s,quali)).join('')+'</div></div>';
    }
    return html+tree(t);
  }

  let currentDrawerCtx=null;
  function drawer({t,s,g},opts={}) {
    const wasOpen=dialog.open;
    const games=s.games,one=g||games[0];
    currentDrawerCtx={t,s,g:one};
    activeModalSid=one?.session_id_hex||'';
    activeModalSeries=!activeModalSid?(s?.series_id||''):'';

    const matchTimeStr=one?.combat?.ts?'　·　'+esc(dateTime(one.combat.ts)):'';
    dialog.innerHTML=
      '<div class="modal-box">'+
        '<div class="modal-head">'+
          '<div>'+
            '<small>'+esc(t.name)+'　·　'+esc(stages[s.stage]||s.stage)+' R'+s.round+'　·　'+esc(s.bo)+matchTimeStr+'</small>'+
            '<h2>'+esc(s.team_a||'待定')+'　'+s.score_a+' : '+s.score_b+'　'+esc(s.team_b||'待定')+'</h2>'+
          '</div>'+
          '<button type="button" class="close" aria-label="关闭" data-close>×</button>'+
        '</div>'+
        (games.length?'<div class="seg wrap">'+games.map(x=>pill('game',x.session_id_hex,x===one,'G'+x.game_index+' · '+outcomeLabel(x)+' · '+(x.map||'地图待归档'))).join('')+'</div>':'')+
        (!one?blank('本场没有可用回放'):(
          '<div class="heading"><h3>G'+one.game_index+' · '+esc(one.map||'地图待归档')+'　'+esc(outcomeLabel(one))+'</h3>'+link(one)+'</div>'+
          (one.board.length?'<div class="scroll"><table><thead><tr><th>战队 / 选手</th><th>出战飞机</th><th>BR</th><th>对空</th><th>对地</th><th>对空 AI</th><th>对海</th><th>死亡</th><th>发射</th><th>规避</th></tr></thead><tbody>'+
            one.board.slice().sort((a,b)=>a.side-b.side||b.air-a.air).map(p=>'<tr><td>'+badge(p.team||'队伍 '+p.side,p.side===1?'mint':'blue')+' '+pilot(p.nick,p.player_key)+'</td><td>'+
            esc((p.flown||[p.aircraft]).map(craft).join(' / '))+'</td><td>'+num(p.br,1)+'</td>'+['air','ground','ai','sea','deaths','fired','evaded'].map(k=>'<td>'+esc(p[k]??'—')+'</td>').join('')+'</tr>').join('')+
            '</tbody></table></div>':blank('该场回放尚未归档'))+
          '<div class="modal-foot">'+
            '<p class="muted">'+esc(one.session_id_hex)+(!one.combat&&one.board.length?'　仅回放尾部战绩 · 不计入轨迹榜单':'')+'</p>'+
            (one.session_id_hex?'<button type="button" class="copy-sid-btn" data-copy-sid="'+esc(one.session_id_hex)+'">复制录像 ID</button>':'')+
          '</div>'
        ))+
      '</div>';

    if(!dialog.open)dialog.showModal();
    if(!opts.skipUrl){
      if(closingModalPopPending){
        // Wait for pending history.back() popstate to finish and re-push this modal entry cleanly.
      }else if(!wasOpen){
        modalHistoryPushed=true;
        syncUrl(true,null,{modalEntry:true});
      }else{
        syncUrl(false,null,modalHistoryPushed?{modalEntry:true}:null);
      }
    }else{
      modalHistoryPushed=Boolean(typeof history!=='undefined'&&history.state?.modalEntry);
    }
  }

  dialog.addEventListener('click',e=>{
    if(e.target===dialog&&dialog.open){
      dialog.close();
    }
  });

  dialog.addEventListener('close',()=>{
    currentDrawerCtx=null;
    activeModalSid='';
    activeModalSeries='';
    if(applyingPopstate){
      modalHistoryPushed=false;
      return;
    }
    if(modalHistoryPushed&&history.state?.modalEntry){
      modalHistoryPushed=false;
      closingModalPopPending=true;
      history.back();
    }else{
      modalHistoryPushed=false;
      syncUrl(false);
    }
  });

  function kpis(result) {
    const p=result.pace;
    const card=(title,v,sub)=>'<article class="kpi"><small>'+title+'</small><strong>'+v+'</strong><span>'+sub+'</span></article>';
    return '<div class="kpis">'+result.records.map((r,i)=>'<button type="button" class="kpi record" '+(r?'data-game="'+r.g.session_id_hex+'"':'disabled')+'><small>'+
      (i?'最远导弹 Travel 路程击杀':'最远发射距离击杀')+'</small><strong>'+(r?num(r.metres/1000)+' km':'—')+'</strong><span>'+
      (r?esc(r.player)+' · '+esc(r.id):'暂无可验证击杀')+'</span></button>').join('')+
      card('场均发射',num(p.launchGame,1),'人均 '+num(p.launchSeat,1)+' 枚')+
      card('场均规避',num(p.evadeGame,1),'人均 '+num(p.evadeSeat,1)+' 次')+
      card('场均存活总时长',time(p.aliveGame),'人均 '+time(p.aliveSeat)+' · 对局 '+time(p.durationGame))+'</div>';
  }

  function cell(item,key) {
    const text=esc(label(key,item[key]));
    const record=key==='maxLaunchKm'?item.maxLaunchGame:key==='maxTravelKm'?item.maxTravelGame:null;
    if (!record) return text;
    const title=esc(record.player+' · '+craft(record.craft)+' → '+record.victim+' · '+(record.g.map||record.t.name));
    return '<button type="button" class="type-record" data-game="'+esc(record.g.session_id_hex)+'" title="'+title+
      '" aria-label="'+esc(missiles[key])+' '+text+' · '+title+' · 当局战绩表">'+text+'</button>';
  }

  function itemRowKey(item,id){
    return id+':'+(item.player_key||item.name||'')+':'+(item.rank??'');
  }

  function table(rows,id,sub=false,expandedSet=null) {
    const names=cols[id],key=(sub?'sub-':'')+id,by=sort[key]||order(id);
    const heads=Object.keys(names).filter(x=>sub||!hidden[id]?.has(x));
    const all=E.sorted(rows,by.field,by.asc),portion=sub?all:all.slice(page*25,(page+1)*25);
    if(!all.length)return blank(sub?'没有可验证的空对空导弹发射或出战记录':'没有符合条件的记录，可调整筛选条件');
    const scrollCls=sub?'scroll':'scroll stats-main-scroll';
    return '<div class="'+scrollCls+'"><table><thead><tr>'+heads.map(x=>'<th><button type="button" data-sort="'+key+'|'+x+'">'+names[x]+(by.field===x?(by.asc?' ↑':' ↓'):'')+'</button></th>').join('')+'</tr></thead><tbody>'+
      portion.map((item,i)=>{
        const rKey=itemRowKey(item,id);
        const isOpen=Boolean(!sub&&item.parts&&expandedSet?.has(rKey));
        const act=sub?'':item.g?' data-game="'+item.g.session_id_hex+'" tabindex="0"':item.parts?' data-expand="'+i+'" data-row-key="'+esc(rKey)+'" tabindex="0" aria-expanded="'+String(isOpen)+'"':'';
        const name=id==='aircraft'?craft(item.name):item.name;
        const renderNameCell=()=>{
          if(item.parts&&!sub){
            const caret='<span class="expand-caret" aria-hidden="true">'+(isOpen?'▾':'▸')+'</span> ';
            if(item.player_key){
              return caret+'<span>'+esc(name)+'</span>'+pilotBadge(item.player_key,name);
            }
            return caret+esc(name);
          }
          return item.player_key?pilot(name,item.player_key):esc(name);
        };
        return '<tr'+act+'>'+heads.map(x=>{
          const cls=clipCols.has(x)?' class="cell-clip" title="'+esc(label(x,item[x]))+'"':'';
          return '<td'+cls+'>'+(x==='name'?renderNameCell():x==='team'?badge(item[x]||'—','blue'):cell(item,x))+'</td>';
        }).join('')+'</tr>'+
          (!sub && item.parts?'<tr class="detail"'+(isOpen?'':' hidden')+'><td colspan="'+heads.length+'">'+table(item.parts,id==='players'?'aircraft':'missiles',true)+'</td></tr>':'');
      }).join('')+'</tbody></table></div>'+(!sub&&all.length>25?'<div class="pager"><button type="button" data-page="-1" '+(!page?'disabled':'')+'>上一页</button> '+(page+1)+' / '+Math.ceil(all.length/25)+' <button type="button" data-page="1" '+((page+1)*25>=all.length?'disabled':'')+'>下一页</button></div>':'');
  }

  function stats(r,expandedSet=null) {
    const minimum=board==='players'?'<label>最低出击<select data-q="minimum">'+options([1,3,5,10,25].map(x=>[x,'≥ '+x+' 场']),q.minimum)+'</select></label>':'';
    return '<div class="heading"><h2>'+esc(selected()?.name||'综合榜单')+'</h2><span class="muted">'+r.pace.games+' 场可验证回放 · '+r.pace.n+' 人次</span></div>'+kpis(r)+
      '<div class="seg wrap tabs">'+Object.entries(boards).map(([id,name])=>pill('board',id,id===board,name)).join('')+'</div>'+
      '<div class="line tools">'+minimum+'<label class="check-pill"><input type="checkbox" data-q="split" '+(q.split?'checked':'')+'>按动态权重拆分</label>'+
      '<details class="col-picker"><summary>筛选表头</summary><div class="choices">'+Object.entries(cols[board]).filter(([k])=>k!=='name').map(([k,n])=>
        '<label><input data-field="'+k+'" type="checkbox" '+(hidden[board]?.has(k)?'':'checked')+'>'+n+'</label>').join('')+'</div></details></div>'+
      '<div class="stats-table-slot">'+table(r[board],board,false,expandedSet)+'</div>'+
      '<p class="muted foot-note">KD = 玩家击杀 / 总死亡，纯对位 KD 只计对手造成的死亡。无死亡且有击杀时显示 ∞。'+
      '导弹只统计空空弹。'+(r.pending?
        '其中 '+r.pending+' 发旧录像待核实型号，命中和未命中均保留，按同版本、模式、机型、权重和信号的发射数分配。':
        r.pace.shots?'当前筛选范围内的发射均有唯一型号。':'')+
      '导弹发射对局榜按房间最高权重筛选。距离按各自有效样本计算。</p>';
  }

  function currentCatalogList(){
    return E.catalog(data.tournaments,q,data.generated)
      .sort((a,b)=>Number(!!b.downloaded)-Number(!!a.downloaded)||Number(b.start<=data.generated)-Number(a.start<=data.generated));
  }

  async function render() {
    const id=++serial;
    observer?.disconnect();
    const list=currentCatalogList(),t=selected();
    renderHead(list);
    renderFilters(list);
    renderSubnav();

    try {
      if(view==='events') {
        body.innerHTML=catalog(list);
        filterCards(list.length);
        return;
      }
      body.innerHTML='<p class="muted">正在校验赛事数据…</p>';
      if(view==='stats') {
        const targets=(t?[t]:list).filter(x=>x.archives);
        const loaded=[];
        for(let i=0;i<targets.length;i+=6) {
          loaded.push(...await Promise.all(targets.slice(i,i+6).map(event)));
          if(id!==serial)return;
        }
        liveQuery=E.query({...data,tournaments:loaded},q);
        const maxPage=Math.max(0,Math.ceil((liveQuery[board]?.length||0)/25)-1);
        if(page>maxPage)page=maxPage;
        body.innerHTML=stats(liveQuery);
      } else if(t) {
        const item=await event(t);
        if(id!==serial)return;
        body.innerHTML=view==='teams'?teams(item):bracket(item);
        if(view==='bracket')activateRails();
      } else {
        view='events';
        renderSubnav();
        body.innerHTML=catalog(list);
        filterCards(list.length);
      }
    } catch(error) {
      if(id===serial)body.innerHTML=blank(error.message);
    }
  }

  function filterCards(totalLen=null) {
    const cards=[...body.querySelectorAll('.event')];
    const total=totalLen??cards.length;
    const term=search.trim().toLowerCase();
    let shown=0;
    for(const c of cards){
      const ok=!term||c.dataset.name.includes(term);
      c.hidden=!ok;
      if(ok)shown++;
    }
    const counter=body.querySelector('[data-event-count]');
    if(counter)counter.textContent=term?shown+' / '+total:String(total);
    const clearBtn=body.querySelector('[data-clear-search]');
    if(clearBtn)clearBtn.hidden=!search;
    const emptyEl=body.querySelector('.search-empty');
    if(emptyEl){
      if(total>0&&shown===0&&term){
        emptyEl.textContent='没有找到匹配「'+search.trim()+'」的赛事';
        emptyEl.hidden=false;
      }else{
        emptyEl.hidden=true;
      }
    }
  }

  function selectEvent(id) {
    q.tournament=+id;focusTeam='';showByes=false;round=0;page=0;view=q.tournament?'teams':'events';
  }

  function scope() {
    if(q.tournament && !E.catalog(data.tournaments,q,data.generated).some(t=>t.tournament_id===q.tournament)){
      q.tournament=0;if(view!=='stats')view='events';
    }
    page=0;
  }

  async function openModalByRef(sid,seriesId,skipUrl=true){
    if(!sid&&!seriesId)return;
    if(sid&&details.has(sid)){
      drawer(details.get(sid),{skipUrl});
      return;
    }
    const cur=selected();
    if(cur){
      const loaded=await event(cur);
      if(sid&&details.has(sid)){drawer(details.get(sid),{skipUrl});return;}
      if(seriesId){
        const s=loaded.series.find(x=>x.series_id===seriesId);
        if(s){drawer({t:loaded,s},{skipUrl});return;}
      }
    }
    if(sid){
      const archived=data.tournaments.filter(x=>x.archives);
      for(let i=0;i<archived.length;i+=6){
        await Promise.all(archived.slice(i,i+6).map(event));
        if(details.has(sid)){drawer(details.get(sid),{skipUrl});return;}
      }
    }
  }

  // Live timezone re-render without losing scroll, open details, or open modal
  global.KobeSiteChrome?.onTzChange(()=>{
    updateChromeStatus();
    const list=currentCatalogList();
    renderHead(list);
    renderFilters(list);
    renderSubnav();
    if(view==='events'){
      body.innerHTML=catalog(list);
      filterCards(list.length);
    }else if(view==='stats'&&liveQuery){
      const expandedSet=new Set(
        [...body.querySelectorAll('tr[data-expand][aria-expanded="true"]')]
          .map(tr=>tr.dataset.rowKey).filter(Boolean)
      );
      const slot=body.querySelector('.stats-table-slot');
      if(slot)slot.innerHTML=table(liveQuery[board],board,false,expandedSet);
    }
    if(dialog.open&&currentDrawerCtx){
      drawer(currentDrawerCtx,{skipUrl:true});
    }
  });

  // Dismiss open <details> ("筛选表头") on outside pointerdown or Escape
  document.addEventListener('pointerdown',e=>{
    if(!root.isConnected)return;
    for(const det of root.querySelectorAll('details[open]')){
      if(!det.contains(e.target))det.open=false;
    }
  });
  document.addEventListener('keydown',e=>{
    if(e.key==='Escape'&&!dialog.open){
      for(const det of root.querySelectorAll('details[open]')){
        det.open=false;
      }
    }
  });

  root.addEventListener('input',e=>{
    if(e.target.hasAttribute('data-search')){
      search=e.target.value;
      filterCards();
      syncUrl(false);
    }
  });

  root.addEventListener('change',async e=>{
    const el=e.target,d=el.dataset;
    if(d.field){
      const set=hidden[board]??=new Set();
      el.checked?set.delete(d.field):set.add(d.field);
      saveHiddenColumns(board,set);
      const expandedSet=new Set(
        [...body.querySelectorAll('tr[data-expand][aria-expanded="true"]')]
          .map(tr=>tr.dataset.rowKey).filter(Boolean)
      );
      const slot=body.querySelector('.stats-table-slot');
      if(slot&&liveQuery)slot.innerHTML=table(liveQuery[board],board,false,expandedSet);
      return;
    }
    if(!d.q)return;
    const isNavPush=d.q==='tournament';
    if(d.q==='tournament')selectEvent(el.value);
    else if(d.q==='focus')focusTeam=el.value;
    else if(d.q==='split')q.split=el.checked;
    else if(d.q==='unarchived')q.unarchived=el.checked;
    else if(d.q==='preset'){if(+el.value>=0)[q.lo,q.hi]=presets[+el.value]}
    else {
      q[d.q]=+el.value;
      if(q.lo>q.hi)q[d.q==='lo'?'hi':'lo']=+el.value;
    }
    scope();
    syncUrl(isNavPush,isNavPush?0:null);
    await render();
  });

  root.addEventListener('keydown',e=>{
    if((e.key==='Enter'||e.key===' ') && e.target.matches('[data-series],[data-expand],tr[data-game]')){
      e.preventDefault();
      e.target.click();
    }
  });

  root.addEventListener('click',async e=>{
    if(e.target.closest?.('.tss-pilot'))return;
    if(e.target.closest?.('.tss-pilot-jump'))return;

    const onlineBtn=e.target.closest?.('[data-wtcb-online]');
    if(onlineBtn&&root.contains(onlineBtn)){
      e.preventDefault();e.stopPropagation();
      if(global.KobeWtcbToolbar?.convertRemoteButton){
        await global.KobeWtcbToolbar.convertRemoteButton(onlineBtn);
      }
      return;
    }
    const dlLink=e.target.closest?.('[data-wtcb-dl]');
    if(dlLink&&root.contains(dlLink)){
      e.preventDefault();e.stopPropagation();
      if(global.KobeWtcbToolbar?.downloadRawLink){
        await global.KobeWtcbToolbar.downloadRawLink(dlLink);
      }
      return;
    }

    const copyBtn=e.target.closest?.('[data-copy-sid]');
    if(copyBtn&&root.contains(copyBtn)){
      const sid=copyBtn.dataset.copySid;
      try{await navigator.clipboard?.writeText(sid);}catch{}
      global.KobeSiteChrome?.toast?.('已复制录像 ID：'+sid);
      return;
    }

    const clearSearchBtn=e.target.closest?.('[data-clear-search]');
    if(clearSearchBtn&&root.contains(clearSearchBtn)){
      search='';
      const inp=body.querySelector('[data-search]');
      if(inp){inp.value='';inp.focus();}
      filterCards();
      syncUrl(false);
      return;
    }

    const el=e.target.closest('button,[data-expand],[data-game],[data-series]');
    if(!el||!root.contains(el)||el.closest('.wtcb-bar'))return;
    const d=el.dataset;

    if('close' in d){dialog.close();return;}
    if(d.game){
      const item=details.get(d.game);
      if(item)drawer(item);
      return;
    }
    if(d.series||d.inspect){
      const sel=selected();
      if(!sel)return;
      const t=await event(sel),s=t.series.find(x=>x.series_id===(d.series||d.inspect));
      if(s)drawer({t,s});
      return;
    }
    if(d.pan){
      const rail=el.closest('.rail').querySelector('.rail-scroll');
      const rounds=rail.querySelectorAll('.round');
      if(rounds.length>1)rail.scrollBy({left:+d.pan*(rounds[1].offsetLeft-rounds[0].offsetLeft)});
      return;
    }
    if('toggleByes' in d){
      const before=el.getBoundingClientRect().top;
      showByes=!showByes;
      syncUrl(false);
      await render();
      const toggle=root.querySelector('[data-toggle-byes]');
      if(toggle){toggle.focus({preventScroll:true});window.scrollBy(0,toggle.getBoundingClientRect().top-before)}
      return;
    }
    if(d.goto){
      const find=()=>[...root.querySelectorAll('.match')].find(n=>n.dataset.series===d.goto);
      let dest=find();
      if(!dest&&!showByes){showByes=true;syncUrl(false);await render();dest=find()}
      if(dest){
        dest.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth',block:'nearest',inline:'center'});
        dest.focus({preventScroll:true});
      }
      return;
    }
    if(d.expand!==undefined) {
      const tr=el.nextElementSibling;
      if(!tr)return;
      tr.hidden=!tr.hidden;
      el.setAttribute('aria-expanded',String(!tr.hidden));
      const caret=el.querySelector('.expand-caret');
      if(caret)caret.textContent=tr.hidden?'▸':'▾';
      return;
    }

    let pushNav=false;
    if(d.event!=null){selectEvent(d.event);pushNav=true;}
    else if(d.view){if(view!==d.view){view=d.view;page=0;pushNav=true;}else return;}
    else if(d.track){focusTeam=d.track;view='bracket';pushNav=true;}
    else if(d.round!=null)round=+d.round;
    else if(d.sort){
      const [k,field]=d.sort.split('|'),current=sort[k]||order(k.replace('sub-',''));
      sort[k]={field,asc:current.field===field?!current.asc:false};
      if(k.startsWith('sub-')){
        const parent=el.closest('.detail'),idx=+parent.previousElementSibling.dataset.expand,by=order(board);
        const item=E.sorted(liveQuery[board],by.field,by.asc)[page*25+idx];
        parent.firstElementChild.innerHTML=table(item.parts,k.slice(4),true);return;
      }
      page=0;
    } else if(d.page)page+=+d.page;
    else if(d.board){if(board!==d.board){board=d.board;page=0;pushNav=true;}else return;}
    else if(d.format||d.mode||d.days!==undefined){
      if(d.format)q.format=d.format;
      if(d.mode)q.mode=d.mode;
      if(d.days!==undefined)q.days=+d.days;
      scope();
    } else return;

    const shouldScrollTop=d.event!=null||d.track;
    syncUrl(pushNav,shouldScrollTop?0:null);
    await render();
    if(shouldScrollTop)root.scrollIntoView({block:'start'});
  });

  window.addEventListener('popstate',async ev=>{
    if(closingModalPopPending){
      closingModalPopPending=false;
      if(dialog.open&&(activeModalSid||activeModalSeries)){
        modalHistoryPushed=true;
        syncUrl(true,null,{modalEntry:true});
      }
      return;
    }
    applyingPopstate=true;
    try{
      const prevKey=currentPageKey();
      const next=parseUrlState();
      applyParsedState(next);
      scope();
      const nextKey=currentPageKey();

      if(prevKey===nextKey){
        if(!next.sid&&!next.series){
          if(dialog.open)dialog.close();
        }else{
          await openModalByRef(next.sid,next.series,true);
        }
        return;
      }

      if(dialog.open&&!next.sid&&!next.series)dialog.close();
      await render();
      if(next.sid||next.series){
        await openModalByRef(next.sid,next.series,true);
      }
      const targetY=ev.state?.scrollY;
      if(typeof targetY==='number'&&Number.isFinite(targetY)){
        requestAnimationFrame(()=>window.scrollTo(0,targetY));
      }
    }finally{
      applyingPopstate=false;
    }
  });

  const initSt=parseUrlState();
  applyParsedState(initSt);
  scope();
  await render();
  if(initSt.sid||initSt.series){
    await openModalByRef(initSt.sid,initSt.series,true);
  }
}

global.TSSMount=mount;
const host=document.getElementById('tss');
if(host)mount(host).catch(e=>{
  host.textContent=e.message;
  global.KobeSiteChrome?.setStatus?.({state:'offline',text:'赛事数据载入异常'});
});
})(globalThis);
