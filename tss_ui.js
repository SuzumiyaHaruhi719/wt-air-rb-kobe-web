// Embeddable TSS Tournament Hub with URL router, timezone sync & shared .wtcb toolbar.
(function(global){
'use strict';
const E=global.TSS;
const esc=x=>String(x??'').replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
const isKey=key=>/^[A-Za-z0-9_-]{16}$/.test(String(key||''));
const pilot=(name,key)=>isKey(key)?'<a class="tss-pilot" href="./pilot.html?key='+key+'">'+esc(name)+'</a>':esc(name);
const pilotBadge=(key,name='飞行员')=>isKey(key)?' <a class="tss-pilot tss-pilot-badge" href="./pilot.html?key='+key+'" title="查看 '+esc(name)+' 的飞行员档案">档案</a>':'';
const ui=global.KobeSiteChrome.ui;
const em=x=>'<em>'+x+'</em>';
// Map ids in the replays, named as on the tactical map page.
const MAPS={mysterious_valley:'神秘山谷',vietnam:'越南',spain:'西班牙',afghan:'阿富汗',smolensk:'斯摩棱斯克',kamchatka:'堪察加',
  south_eastern_city:'东南都市',northern_india:'印度北部',israel:'戈兰高地',falklands:'福克兰群岛',egypt_sinai:'西奈半岛',moscow:'莫斯科',
  southeastern_cliffs:'东南悬崖',pyrenees:'比利牛斯山',skyscraper_city:'摩天都市',denmark:'丹麦',grand_canyon:'大峡谷',
  kursk:'库尔斯克',eastern_europe:'东欧',peleliu:'贝里琉',korea:'朝鲜',norway:'挪威',norway_islands:'挪威群岛',equatorial_island:'赤道岛屿',japan:'日本',red_desert:'红色沙漠'};
const mapName=m=>m?MAPS[String(m).replace(/^(air|avg|avn|arcade)_/,'')]||String(m).replace(/^(air|avg|avn|arcade)_/,'').replace(/_/g,' '):'地图待归档';
const intNum=n=>Math.round(Number(n)||0).toLocaleString('en-US');

const fmt={all:'全部','1v1':'1v1','2v2':'2v2','4v4':'4v4'};
const modes={RB:'历史 RB',AB:'街机 AB',SB:'全真 SB',all:'全部模式'};
const windows=[[1,'1 天'],[7,'1 周'],[30,'1 月'],[0,'全部时间']];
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
const boards={aircraft:'飞机',missiles:'空空导弹',players:'选手',titles:'夺冠次数',pvp:'单局击杀',ai:'单局 AI 击杀',launches:'单局发射'};
const BOARD_TO_TAB={aircraft:'aircraft',missiles:'missiles',players:'pilots',titles:'titles',pvp:'records',ai:'ai',launches:'launches'};
const TAB_TO_BOARD={aircraft:'aircraft',missiles:'missiles',pilots:'players',players:'players',titles:'titles',records:'pvp',pvp:'pvp',ai:'ai',launches:'launches'};
const URL_KEYS=['team','vs','sq','ss','tab','view','board','tid','tournament','mode','format','size','days','lo','hi','unarchived','min','minimum','split','q','search','focus','round','byes','page','sort','sid','game','series'];

const common={kd:'K/D',pure:'纯对位 K/D',kr:'每局击杀',wr:'胜率',fire:'每局发射',evade:'每局规避',alive:'人均存活',n:'出击局数'};
const aircraft={name:'飞机',rank:'权重',...common};
const missiles={name:'空对空导弹',kill:'玩家击毁率',hit:'物理命中率',hitKm:'平均命中发射距离',launchKm:'平均发射距离',travelKm:'平均 Travel 路程',maxLaunchKm:'最远发射击杀',maxTravelKm:'最远 Travel 击杀',n:'总发射数',hits:'物理命中数',kills:'玩家击毁数'};
const hall={name:'选手',team:'战队',k:'玩家击杀',d:'死亡',craft:'飞机',rank:'权重',map:'地图',tournament:'赛事',match:'对阵',date:'比赛日期'};
const cols={aircraft,missiles,players:{name:'选手',team:'战队',...common},
  titles:{name:'选手',titles:'夺冠',f4:'4v4',f2:'2v2',f1:'1v1',used:'夺冠时的队名',last:'最近一次'},pvp:hall,ai:{...hall,k:'对空 AI'},
  launches:{k:'全场发射',side1:'队伍 1',side2:'队伍 2',kills:'对空玩家',name:'发射最多',craft:'机型',most:'个人发射',rank:'房间 BR',map:'地图',date:'比赛日期'}};
const clipCols=new Set(['tournament','match','map','used','last']);
const textCols=new Set(['name','team','craft','map','tournament','match','side1','side2','used','last']);

// Averages and rates: rows under 30 sorties go below the line and take no part in the ranking.
const rated=new Set(['kd','pure','kr','wr','fire','evade','alive','kill','hit','hitKm','launchKm','travelKm']);
const THIN=30;
const P=global.TSSTeams;
const TEAM_ID=/^[124][0-9a-z]{11}$/;
const SQUAD_SORTS={n:'出战最多',wr:'胜率最有把握',last:'最近出战',names:'改名最多'};
// Phases before contact, and a lone survivor: they say nothing about how a team fights.
const QUIET=new Set(['密集编队','贴身编队','横向压上','只剩一人']);
const SNAPSHOT='./tss-playstyle.json?v=1',TITLES='./tss-titles.json?v=1',TACTICS_MODEL='./tss-tactics-model.json?v=1',TACTICS_WORKER='./tss-tactics.js?v=1';
// 95 % interval of a rate. Team mates share a result, so an aircraft's win rate counts one result per side.
// K/D is a ratio of two counts: the interval of k/(k+d), turned back into a ratio.
function interval(x,field,mates=1){
  const w=(k,n)=>ui.wilson(k,n),odds=v=>v&&{lo:v.lo/(1-v.lo),hi:v.hi>=1?Infinity:v.hi/(1-v.hi)};
  if(field==='kill'||field==='hit')return w(x[field]*x.n,x.n);
  if(field==='wr')return x.wr==null?null:w(x.wins/mates,(x.wins+x.losses)/mates);
  if(field==='kd')return odds(w(x.k,x.k+x.d));
  if(field==='pure')return odds(w(x.k,x.k+x.dp));
  return null;
}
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
const art=(kind,id,cls)=>global.KobeArt?.html(kind,id,cls)||''; // unit-art.js; the page is complete without it
const plane=x=>'<span class="plane">'+(x?art('unit',x):'')+esc(craft(x))+'</span>';
const withArt=(html,kind,id)=>html.replace('<div class="ui-insight__main">',tag=>tag+art(kind,id,'art-lead'));
const label=(k,v)=>k==='rank'?num(v,1):['wr','kill','hit'].includes(k)?percent(v):k.endsWith('Km')?v==null?'—':num(v)+' km':
  k==='alive'?time(v):k==='date'?date(v):k==='craft'?craft(v):k==='used'?v.join('、'):k==='last'?date(v.start).slice(5)+' '+v.name:typeof v==='number'?num(v,Number.isInteger(v)?0:2):v||'—';
const options=(pairs,v)=>pairs.map(([key,name,attrs=''])=>'<option value="'+esc(key)+'" '+attrs+(String(v)===String(key)?' selected':'')+'>'+esc(name)+'</option>').join('');
const pill=(name,value,active,title)=>'<button type="button" data-'+name+'="'+esc(value)+'" aria-pressed="'+active+'">'+esc(title)+'</button>';
const badge=(text,cls='')=>'<span class="tag '+cls+'">'+esc(text)+'</span>';
const blank=text=>'<div class="empty">'+esc(text)+'</div>';
const hint=t=>(t.stages.includes('Swiss')?'瑞士轮':t.stages.includes('Group')?'小组赛':'')+
  (t.stages.some(x=>x==='Winner'||x==='Bracket')?(t.stages.some(x=>['Swiss','Group'].includes(x))?' + ':'')+
  (t.stages.includes('Loser')?'双败淘汰':'单败淘汰'):'') || (/swiss/i.test(t.type_tournament)?'瑞士轮':/double/i.test(t.type_tournament)?'双败淘汰':'单败淘汰');
// TSS leaves the winner of some games blank, which arrives as a literal "&nbsp".
const winnerOf=g=>/^(&nbsp;?|\s*)$/.test(g.winner||'')?'':g.winner;
const outcomeLabel=g=>!winnerOf(g)?'胜方未记录':g.winner==='draw'?'平局':g.winner+' 胜';
const wtcbOf=g=>{
  const sid=g.session_id_hex,wtcb=g.wtcb||'';
  return /^[0-9a-f]{16}$/.test(sid)&&/^https:\/\/raw\.githubusercontent\.com\/SuzumiyaHaruhi719\/wt-air-rb-kobe-web\/wtcb-tss(?:-\d{2})?\/[a-f0-9]{16}\.wtcb$/.test(wtcb)&&wtcb.endsWith('/'+sid+'.wtcb')?wtcb:'';
};
// 发射与击杀明细: only games with a public .wtcb can be unfolded (the replay is decoded in the browser).
const fireOf=g=>{
  if(!global.KobeWtcbToolbar?.fireToggleHtml)return {};
  const url=wtcbOf(g);
  if(url)return {url};
  return {reason:g.acmi?'这局只有旧版 .zip.acmi 录像，浏览器不能直接读取':'这局回放尚未归档'};
};
// The main action is watching the game; converting, downloading and copying sit in the 更多 menu.
const legacyAcmi=g=>{
  const sid=g.session_id_hex,href=g.acmi||'';
  return href==='./acmi_zip/'+sid+'.zip.acmi' ||
    /^https:\/\/github\.com\/SuzumiyaHaruhi719\/wt-air-rb-kobe-web\/releases\/download\/tss-acmi-b\d{2,}\/[a-f0-9]{16}\.zip\.acmi$/.test(href) && href.endsWith('/'+sid+'.zip.acmi')?href:'';
};
function replayActions(g){
  const sid=g.session_id_hex,wtcb=wtcbOf(g),old=!wtcb&&legacyAcmi(g);
  const main=wtcb?(global.KobeWtcbToolbar?.viewerLinkHtml?.(wtcb,sid,'is-main')||''):old?'<a class="download is-main" download href="'+esc(old)+'">下载 .zip.acmi</a>':'<span class="muted">回放待归档</span>';
  const more=(wtcb?'<button type="button" class="download wtcb-online" data-wtcb-online="'+esc(wtcb)+'" data-sid="'+sid+'">在线转 Tacview</button>'+
      '<a class="wtcb-raw" href="'+esc(wtcb)+'" data-wtcb-dl="'+esc(wtcb)+'" data-sid="'+sid+'" download="'+sid+'.wtcb" rel="noopener noreferrer">下载 .wtcb</a>':'')+
    (sid?'<button type="button" class="copy-sid-btn" data-copy-sid="'+esc(sid)+'">复制录像 ID</button>':'');
  return main+(ui.officialReplayHtml?.(sid)||'')+(more?'<details class="more-menu"><summary>更多</summary><div class="more-menu__list">'+more+'</div></details>':'');
}

// Five or more players shot down by one pilot in one game. Not marked when every row on the board qualifies.
const MULTI=5;
const multiHtml=k=>'<span class="multi"><small>多杀</small><b>'+esc(k)+'</b></span>';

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

async function mount(root,source=root.dataset.source) {
  const url=new URL(source,document.baseURI),data=await loadJSON(url);
  if(data.schema!=='TSS1')throw Error('不兼容的赛事数据');
  root.classList.add('tss');

  const q={...E.defaults};
  const hidden=readHiddenColumns(),sort={},cache=new Map(),details=new Map();
  const validBrSet=new Set(Array.from({length:44},(_,i)=>E.br(i)));
  let view='events',board='aircraft',page=0,liveQuery=null,serial=0,round=null,moreOpen=false,focusTeam='',search='',showByes=false;
  let teamId='',vsId='',squadQuery='',squadSort='n',squadShown=40,squadData=null;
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
    '<header class="ui-head page-head">'+ui.headParts+'<h1></h1><p class="ui-head__meta"></p><div class="ui-head__actions tss-subnav-slot"></div></header>'+
    '<div class="tss-answer-slot"><div class="tss-answer"></div></div>'+
    '<div class="tss-filters-slot"></div>'+
    '<section class="body" aria-label="赛事内容"></section>'+
    '<div class="tss-wtcb-slot"></div>'+
    '<p class="sr-only" role="status"></p>'+
    '<dialog class="tss-modal"></dialog>';

  const headSlot=root.querySelector('.ui-head');
  const answerSlot=root.querySelector('.tss-answer');
  function setAnswer(html){
    answerSlot.innerHTML=html;
  }
  const say=root.querySelector('[role=status]');
  const months=new Map(); // month → open, once the reader has toggled it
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
  const defaultOrder=id=>({field:['pvp','ai','launches'].includes(id)?'k':id==='missiles'?'kill':id==='titles'?'titles':'kd',asc:false});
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

    let nextView=tid?'bracket':'events';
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
      nextView=tid?'bracket':'events';
    }else if(rawTab==='squads'&&!tid){
      nextView='squads';
    }
    if(TAB_TO_BOARD[rawBoard]&&nextView==='stats')nextBoard=TAB_TO_BOARD[rawBoard];

    const nextSearch=p.get('q')??p.get('search')??'';
    const nextFocus=p.get('focus')||'';
    const rawRound=Number(p.get('round')??-1);
    const nextRound=Number.isInteger(rawRound)&&rawRound>=0?rawRound:null;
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
      team:TEAM_ID.test(p.get('team')||'')?p.get('team'):'',vs:TEAM_ID.test(p.get('vs')||'')?p.get('vs'):'',
      squadQuery:p.get('sq')||'',squadSort:Object.hasOwn(SQUAD_SORTS,p.get('ss')||'')?p.get('ss'):'n',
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
    teamId=st.team;vsId=st.vs;squadQuery=st.squadQuery;squadSort=st.squadSort;
    for(const k of Object.keys(sort))if(!k.startsWith('sub-'))delete sort[k];
    if(st.sortSpec)sort[st.sortSpec.board]={field:st.sortSpec.field,asc:st.sortSpec.asc};
  }

  function currentPageKey(){
    const curSort=order(board);
    return JSON.stringify([
      q.tournament,q.format,q.mode,q.days,q.lo,q.hi,q.unarchived,q.minimum,q.split,
      view,board,search,focusTeam,round,showByes,page,curSort.field,curSort.asc,teamId,vsId,squadQuery,squadSort,
    ]);
  }

  function buildUrlString(){
    const params=new URLSearchParams(location.search);
    for(const k of URL_KEYS)params.delete(k);

    const tabName=view==='events'?'events'
      :view==='teams'?'teams'
      :view==='bracket'?'brackets'
      :view==='squads'?'squads'
      :(BOARD_TO_TAB[board]||'aircraft');

    if(q.tournament>0)params.set('tid',String(q.tournament));
    if(!(view==='events'&&q.tournament===0))params.set('tab',tabName);
    const squads=view==='squads'; // teams use the size filter only; the event filters stay out of their links
    if(!squads&&q.mode!=='RB')params.set('mode',q.mode);
    if(q.format!=='all'&&!(squads&&teamId))params.set('format',q.format);
    if(!squads&&q.days>0)params.set('days',String(q.days));
    if(!squads&&q.lo!==1)params.set('lo',String(q.lo));
    if(!squads&&q.hi!==E.defaults.hi)params.set('hi',String(q.hi));
    if(!squads&&q.unarchived&&(q.lo>1||q.hi<E.defaults.hi))params.set('unarchived','1');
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
    if(view==='squads'){
      if(teamId)params.set('team',teamId);
      if(teamId&&vsId)params.set('vs',vsId);
      if(!teamId&&squadQuery.trim())params.set('sq',squadQuery.trim());
      if(!teamId&&squadSort!=='n')params.set('ss',squadSort);
    }
    if(view==='bracket'){
      if(focusTeam)params.set('focus',focusTeam);
      if(round!=null)params.set('round',String(round));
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

  const brOf=t=>Array.isArray(t.br_range)&&t.br_range.length>=2&&t.br_range[1]>0
    ?(t.br_range[0]===t.br_range[1]?num(t.br_range[0],1):num(t.br_range[0],1)+'–'+num(t.br_range[1],1)):'';
  const upcoming=t=>t.start>data.generated;

  function renderHead(list){
    if(view==='squads')return squadHead();
    const t=selected();
    headSlot.querySelector('h1').textContent=t?t.name:'TSS 空战锦标赛';
    const fact=(v,k)=>'<span><b>'+v+'</b> '+k+'</span>';
    const meta=headSlot.querySelector('.ui-head__meta');
    const counts=[intNum(list.length),intNum(list.reduce((n,x)=>n+x.downloaded,0))];
    ui.pageHead(headSlot,t?{label:t.starting_teams?'参赛队伍':'已报名队伍',text:String(t.starting_teams||t.registered_teams||0),note:t.games?t.downloaded+' / '+t.games+' 局有回放':'还没有对局',art:ui.planeAt(t.br_range?.[1])}
      :{label:'赛事',text:counts[0],note:counts[1]+' 局有回放',art:ui.planeAt()});
    meta.innerHTML=t
      ?'<span>'+esc(dateTime(t.start))+'</span><span>'+esc(t.format+' '+(modes[t.game_mode]||t.game_mode))+'</span><span>'+esc(hint(t))+'</span>'+
        (brOf(t)?'<span>权重 <b>'+brOf(t)+'</b></span>':'')
      :'<span>数据到 <b>'+esc(dateTime(data.generated))+'</b></span>';
    document.title=(t?t.name+' · ':'')+'TSS 空战赛事 · KOBE Air RB';
  }

  // The short names of the site's missile board (cbWeapon in kobe_engine.js, which this page does not load).
  const weapons={us_aim9x_block_2_sidewinder:'AIM-9X Block II',de_aim2000_iris_t:'IRIS-T',fr_r_550_magic_2:'Magic 2',fr_mica_em:'MICA EM',fr_mica_ir:'MICA IR',
    uk_aim132_asraam:'ASRAAM',r_darter:'R-Darter',il_derby:'Derby',su_rvv_ae:'RVV-AE',su_rvv_sd:'RVV-SD'};
  const weapon=id=>weapons[id]||String(id).replace(/^(us|su|cn|fr|il|de|ir|jp|swd|uk|it)_/,'').replace(/_(sidewinder|sparrow|dogfight|bol_pod|switzerland).*$/,'')
    .replace(/^(aim|pl|sd|rb|aam)_?(\d)/,'$1-$2').replaceAll('_','-').toUpperCase()+(String(id).endsWith('_switzerland')?' · 瑞士':'');

  // ── 导出长图 ── share-tss.js is loaded on first use and draws from the functions of this page.
  const shareButton=(kind,text)=>'<button type="button" class="share-btn" data-share="'+kind+'">'+text+'</button>';
  const shareSource=()=>({
    events:data.tournaments,generated:data.generated,modes,stages,event,upcoming,hint,brOf,date,dateTime,mapName,winnerOf,wtcbOf,roundLabel,winners:P.winners,
    num,percent,label,cols,boards,THIN,weapon,
    now:{format:q.format,mode:q.mode,days:q.days,lo:q.lo,hi:q.hi,tid:q.tournament,board,team:teamId},
    // The board as the page would list it under its present filters, in the page's order.
    async board(id,step){
      const t=selected(),list=currentCatalogList(),by=order(id),scope=(t?[t.name]:[fmt[q.format]==='全部'?'所有人数':fmt[q.format],modes[q.mode]]).concat(
        windows.find(w=>w[0]===q.days)[1],q.lo>1||q.hi<E.defaults.hi?'权重 '+num(q.lo,1)+'–'+num(q.hi,1):[]).join(' · ');
      if(id==='titles'){
        await loadTitles();
        const won=titleRows(t?[t]:list),rows=E.sorted(won.rows,by.field,by.asc);
        return {rows,by,scope,events:won.events,unclear:won.unclear,rank:x=>String(1+rows.findIndex(y=>y.titles===x.titles)),best:rows[0]};
      }
      const targets=(t?[t]:list).filter(x=>x.archives),loaded=[];
      for(let i=0;i<targets.length;i+=6){loaded.push(...await Promise.all(targets.slice(i,i+6).map(event)));step(loaded.length/targets.length);}
      const r=E.query({...data,tournaments:loaded},q),rows=orderRows(r[id],id,by),places=placeRanges(rows,by,id);
      return {rows,by,scope,games:r.pace.games,rank:x=>rated.has(by.field)&&!(x.n>=THIN)?'—':places?places.get(x)||'—':String(1+rows.indexOf(x)),ranged:!!places,best:surest(rows,id)};
    },
    boardLink:id=>{const keep=board;try{board=id;const u=buildUrlString().replace(/^[^?]*/,'').replace(/([?&])(page|sid|series)=[^&]*/g,'$1').replace(/&&+/g,'&').replace(/[?&]$/,'');return view==='stats'?u:'?tab='+(BOARD_TO_TAB[id]||id);}finally{board=keep;}},
    async squads(){await Promise.all([loadSquads(),loadTitles().catch(()=>null)]);return squadData;},
    squad:r=>({gauges:gauges(r),top:standout(r),trait,show,titles:titleBook?titlesOf(r):null,need:refOf(r)?needText(refOf(r)):'',ref:refOf(r)}),ownGames,
    async titles(){await loadTitles();return new Map(titleRows(data.tournaments).rows.map(x=>[x.player_key,x.titles]));},
  });
  let shareLoad=null;
  async function openShare(from){
    const kind=from.dataset.share,at=dialog.contains(from)&&currentDrawerCtx,id=at?{tid:at.t.tournament_id,series:at.s.series_id,game:at.g?.session_id_hex}:{tid:q.tournament};
    from.setAttribute('aria-busy','true');
    try{(await(shareLoad||=import('./share-tss.js?v=ia-10'))).openTss(shareSource(),{kind,id,from});}
    catch{shareLoad=null;global.KobeSiteChrome?.toast?.('长图功能没能载入，检查网络后再点一次');}
    finally{from.removeAttribute('aria-busy');}
  }

  function renderSubnav(){
    const t=selected();
    const tabMap=t?{bracket:'赛果与对阵',teams:'参赛阵容',stats:'数据榜单'}:{events:'赛事目录',squads:'队伍',stats:'数据榜单'};
    subnavSlot.innerHTML=(view==='squads'&&teamId?'<button type="button" class="back" data-squad="">全部队伍</button>':t?'<button type="button" class="back" data-event="0">全部赛事</button>':'')+
      '<nav class="seg tss-tabs" aria-label="赛事视图">'+Object.entries(tabMap).map(([v,n])=>pill('view',v,view===v,n)).join('')+'</nav>'+
      (view==='stats'?shareButton('board','导出长图'):view==='squads'?(teamId&&!vsId?shareButton('team','导出长图'):''):t&&!upcoming(t)?shareButton('event','导出长图'):'');
  }

  // ── Championships, counted per pilot (player_key), never per team name ──────
  // The snapshot names the winners of past events; an event that finished later is read from its own file.
  let titleBook=null,titleLoad=null;
  function loadTitles(){
    return titleLoad||=(async()=>{
      const snap=await loadJSON(new URL(TITLES,document.baseURI)),names=new Map(snap.pilots),won=new Map();
      const known=new Map(snap.wins.map(([tid,champion,how,...at])=>[tid,{champion,how,keys:at.map(i=>snap.pilots[i][0])}]));
      await Promise.all(data.tournaments.filter(t=>t.champion).map(async t=>{
        let w=known.get(t.tournament_id);
        if(w?.champion!==t.champion){
          const ev=await event(t);
          w=P.winners(ev);
          for(const [k,line] of P.nicknames([ev]))names.set(k,line.at(-1)[0]);
        }
        won.set(t.tournament_id,w);
      }));
      return titleBook={won,names};
    })().catch(e=>{titleLoad=null;throw e;});
  }
  // rows: pilots with a title in these events; unclear: events whose winning crew is not known.
  function titleRows(list){
    const done=list.filter(t=>t.champion&&titleBook.won.has(t.tournament_id)).map(t=>({t,...titleBook.won.get(t.tournament_id)}));
    return {rows:P.titles(done,k=>titleBook.names.get(k)||'未知选手'),events:done.length,unclear:done.filter(x=>x.how==='unclear').length};
  }
  const andMore=rows=>rows.slice(0,4).map(x=>esc(x.name)).join('、')+(rows.length>4?' 等 '+rows.length+' 人':'');
  function titlesAnswer({rows,events,unclear}){
    if(!rows.length)return ui.insightHtml({title:'这组条件下还没有冠军',body:'放宽赛制、权重或时间范围。',tone:'warn'});
    const top=rows.filter(x=>x.titles===rows[0].titles),again=rows.filter(x=>x.titles>1).length;
    return ui.insightHtml({title:(top.length>1?andMore(top)+' 夺冠最多，各 ':'夺冠最多的是 '+em(esc(top[0].name))+'，')+em(top[0].titles)+' 次',
      body:events+' 项赛事里有 '+rows.length+' 人拿过冠军，其中 '+again+' 人不止一次。按选手本人算，换队名、改昵称都不影响。'+(unclear?'另有 '+unclear+' 项分不清是谁上场，没有计入。':'')});
  }

  // Directory answer: who won last, who wins most, what is still to come.
  function catalogAnswer(list){
    if(!list.length)return ui.insightHtml({title:'这组条件下没有赛事',body:'放宽赛制、权重或时间范围。',tone:'warn'});
    const done=list.filter(t=>t.champion).sort((a,b)=>b.start-a.start),last=done[0],soon=list.filter(upcoming).length;
    if(!last)return ui.insightHtml({title:'这组条件下还没有出结果的赛事',body:soon?soon+' 项未开赛，列在目录末尾。':''});
    const recent=done.filter(t=>t.start>=data.generated-30*86400),rows=titleBook?titleRows(recent).rows:[];
    const most=rows[0]?.titles||0,top=rows.filter(x=>x.titles===most);
    return ui.insightHtml({
      title:'最近一项有结果的是 '+esc(last.name)+'，'+em(esc(last.champion))+(last.champion_source==='standings'?' 积分第一':' 夺冠'),
      body:(most>1?'近 30 天夺冠最多的选手：'+andMore(top)+'，'+(top.length>1?'各 ':'')+most+' 次。':recent.length?'近 30 天 '+recent.length+' 项有结果。':'')+(soon?'另有 '+soon+' 项未开赛。':'')});
  }

  function renderFilters(){
    if(view==='squads'){filtersSlot.innerHTML=teamId?'':squadFilters();return;}
    if(selected()&&view!=='stats'){filtersSlot.innerHTML='';return;}
    const selectedPreset=presets.findIndex(([a,b])=>a===q.lo&&b===q.hi);
    const r=Array.from({length:44},(_,i)=>E.br(i)).map(n=>[n,n.toFixed(1)]);
    const narrowedBr=q.lo>1||q.hi<E.defaults.hi;
    const unarchN=narrowedBr?countUnarchivedMatching():0;
    const unarchToggle=narrowedBr&&unarchN>0
      ?'<label class="check-pill" title="没有归档录像，因此没有实测权重的赛事"><input type="checkbox" data-q="unarchived"'+(q.unarchived?' checked':'')+'>含权重未知的 '+unarchN+' 项</label>'
      :'';
    const used=[q.mode!=='RB',q.days>0,matchMedia('(max-width: 680px)').matches?selectedPreset!==0:selectedPreset<0].filter(Boolean).length;
    const phone=matchMedia('(max-width: 680px)').matches;
    const preset='<label class="preset"><span>权重</span><select data-q="preset">'+
      options([[-1,'自定义','disabled hidden'],...presets.map((p,i)=>[i,p[2]])],selectedPreset)+'</select></label>';
    filtersSlot.innerHTML=
      '<section class="filters" aria-label="筛选">'+
        '<div class="line">'+
          '<div class="seg" role="group" aria-label="赛制">'+categories()+'</div>'+
          (phone?'':preset)+
          '<button type="button" class="more-toggle" data-more aria-expanded="'+moreOpen+'" aria-controls="tssMore">更多筛选'+(used?' · '+used:'')+'</button>'+
          (view==='events'?'<div class="tss-search-box"><svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="7" cy="7" r="4.8"/><path d="m10.6 10.6 3.4 3.4"/></svg>'+
            '<input type="text" aria-label="搜索赛事、冠军或 TID" placeholder="搜索赛事、冠军或 TID" data-search value="'+esc(search)+'">'+
            '<button type="button" class="search-clear" data-clear-search aria-label="清空搜索"'+(search?'':' hidden')+'><svg viewBox="0 0 16 16" aria-hidden="true"><path d="m4 4 8 8M12 4l-8 8"/></svg></button></div>':'')+
        '</div>'+
        '<div class="line" id="tssMore"'+(moreOpen?'':' hidden')+'>'+(phone?preset:'')+
          '<div class="seg" role="group" aria-label="模式">'+modeBar()+'</div><div class="seg" role="group" aria-label="时间">'+timeBar()+'</div>'+
          '<span class="br-range"><label>权重从<select data-q="lo">'+options(r,q.lo)+'</select></label><label>到<select data-q="hi">'+options(r,q.hi)+'</select></label></span>'+
          unarchToggle+
        '</div>'+
      '</section>';
  }

  // One row per event: what it was, who won, how complete its replays are.
  function eventRow(t){
    const [,m,d]=eventDate(t).split('-'),br=brOf(t);
    const result=t.champion?'<span class="ev-result has"><b>'+esc(t.champion)+'</b>'+(t.champion_source==='standings'?'<small>积分第一</small>':'')+'</span>'
      :'<span class="ev-result">'+(upcoming(t)?'未开赛':'尚无结果')+'</span>';
    const teams=t.starting_teams||t.registered_teams;
    return '<button type="button" class="event" data-event="'+t.tournament_id+'" data-name="'+esc((t.name+' '+t.tournament_id+' '+(t.champion||'')).toLowerCase())+'">'+
      '<span class="ev-date">'+(d?m+'-'+d:'—')+'</span><strong class="ev-name">'+esc(t.name)+'</strong>'+
      '<span class="ev-format">'+badge(t.format,'mint')+(t.game_mode==='RB'?'':badge(t.game_mode))+'</span>'+
      '<span class="ev-br">'+(br||'—')+'</span><span class="ev-rule">'+esc(hint(t))+(t.best_of?.length?' '+esc(t.best_of.join('/')):'')+'</span>'+
      result+'<span class="ev-teams">'+(teams?teams+' 队':'—')+'</span>'+
      '<span class="ev-replay">'+(t.games?'<i style="--w:'+(100*t.downloaded/t.games).toFixed(0)+'%"></i>'+t.downloaded+'/'+t.games+' 局':'—')+'</span><b class="go" aria-hidden="true"></b></button>';
  }

  function catalog(list) {
    if(!list.length)return '';
    const past=list.filter(t=>!upcoming(t)).sort((a,b)=>b.start-a.start),soon=list.filter(upcoming).sort((a,b)=>a.start-b.start);
    const groups=new Map();
    for(const t of past){const k=eventDate(t).slice(0,7);if(!groups.has(k))groups.set(k,[]);groups.get(k).push(t);}
    const phone=matchMedia('(max-width: 680px)').matches;
    const block=(key,title,rows,open)=>'<details class="month" data-month="'+esc(key)+'"'+((months.get(key)??open)?' open':'')+'><summary><h2>'+title+'</h2><span data-month-count>'+rows.length+' 项</span></summary>'+
      '<div class="event-list">'+rows.map(eventRow).join('')+'</div></details>';
    const narrowedBr=q.lo>1||q.hi<E.defaults.hi;
    return '<div class="event-cols" aria-hidden="true"><span>日期</span><span>赛事</span><span>人数</span><span>权重</span><span>赛制</span><span>冠军</span><span>队伍</span><span>回放</span></div>'+
      [...groups].map(([k,rows],i)=>block(k,/^\d{4}-\d{2}$/.test(k)?k.slice(0,4)+' 年 '+Number(k.slice(5))+' 月':'日期未定',rows,!i||!phone)).join('')+
      (soon.length?block('soon','未开赛',soon,!past.length):'')+
      '<div class="empty search-empty" hidden></div>'+
      '<p class="muted foot-note">'+(narrowedBr&&!q.unarchived?'权重取自回放，还没有回放的赛事不在这个范围里。':'权重取自回放，没有回放的赛事显示为“—”。')+'</p>';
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
    const limit=matchMedia('(max-width: 680px)').matches?12:Infinity;
    return '<div class="heading"><h2>'+t.teams.length+' 支队伍</h2><span class="muted">胜负按系列赛算，不计轮空。局数按有回放的算。</span></div>'+
      '<div class="cards">'+[...t.teams].sort((a,b)=>b.wins-a.wins||b.games_played-a.games_played).map((team,i)=>
      '<article class="roster"'+(i>=limit?' hidden':'')+'><div class="line"><strong>'+esc(team.real_name)+'</strong>'+badge(team.wins+' 胜 '+team.losses+' 负','mint')+'</div>'+
      '<p>'+team.games_played+' 局出战　'+esc(team.confirmed?'已确认':'已注册')+'</p>'+
      team.players.map(p=>'<div class="person"><div><b>'+pilot(p.nick,p.player_key)+'</b> '+(p.role==='captain'?badge('队长'):p.reserve||p.role==='reserve'?badge('替补'):p.role==='observed'?badge('回放选手'):'')+' <small>'+p.games_played+' 局</small></div>'+
      '<span>'+(p.aircraft.map(plane).join('')||'尚无出战记录')+'</span></div>').join('')+
      '<button type="button" data-track="'+esc(team.real_name)+'">晋级路线</button><span data-archive="'+esc(team.real_name)+'"></span></article>').join('')+'</div>'+
      (t.teams.length>limit?'<button type="button" class="show-all" data-rosters>显示其余 '+(t.teams.length-limit)+' 队</button>':'');
  }

  const isByeOrEmpty=s=>!s.games.length&&(!s.team_a||!s.team_b);
  const inFocus=s=>focusTeam&&[s.team_a,s.team_b].includes(focusTeam);

  function match(s,qualifiers) {
    const featured=focusTeam && [s.team_a,s.team_b].includes(focusTeam);
    const side=k=>{
      const n=s['team_'+k],qualified=qualifiers instanceof Map?qualifiers.get(n):null;
      const next=s.next?.[k]||(qualified&&qualified!=='pending'?{kind:qualified}:null),won=!!n&&n===s.series_winner;
      return '<div class="side '+(won?'won':'')+'" data-team="'+esc(n)+'"><span>'+esc(n||(!s.series_winner?'待定':'轮空'))+'</span>'+
        (next?.to?'<button type="button" data-goto="'+esc(next.to)+'">'+esc(outcomes[next.kind])+'</button>':next?'<small>'+esc(outcomes[next.kind])+'</small>':'')+
        '<b>'+s['score_'+k]+'</b></div>';
    };
    return '<article class="match '+(featured?'featured':focusTeam?'dim':'')+'" tabindex="-1" '+(isByeOrEmpty(s)?'data-bye ':'')+'data-series="'+esc(s.series_id)+'">'+
      '<button type="button" class="match-id" data-inspect="'+esc(s.series_id)+'"><span>'+esc(s.bo)+(String(s.bo_source).startsWith('observed')?' · 推断':'')+(s.games.length>1&&s.game_order!=='start_time'?' · 顺序待核':'')+'</span><span>M'+s.match_id+'</span><span class="sr-only">'+esc((s.team_a||'待定')+' 对 '+(s.team_b||'待定'))+'，对局详情</span></button>'+
      side('a')+side('b')+'<div class="strip">'+s.games.map(g=>'<button type="button" data-game="'+g.session_id_hex+'" class="'+(g.winner===s.team_b?'bwin':g.winner===s.team_a?'awin':'nowin')+'">G'+g.game_index+' · '+
      esc(outcomeLabel(g))+(g.map?' · '+esc(mapName(g.map)):'')+'</button>').join('')+
      (!s.games.length?'<small>'+(s.team_a&&s.team_b?'无回放编号':'轮空或待定')+'</small>':'')+'</div></article>';
  }

  // The name of an elimination round, on the page and in the exported image.
  function roundLabel(s,double) {
    if((s.stage==='Final'||s.stage==='GrandFinal'))return /reset/i.test(s.round_label)?'总决赛 · 重赛':'总决赛';
    if(s.stage==='WinnerFinal'||double&&s.round_label==='Upper Final')return '胜者组决赛';
    if(s.stage==='Winner'||s.stage==='Bracket'){
      if(!double&&s.round_label==='Semifinal')return '半决赛';
      return (double?'胜者组':'淘汰赛')+' R'+s.round;
    }
    return s.stage==='Loser'?'败者组 R'+s.round:stages[s.stage]||s.round_label;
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
        return '<section class="round" data-stage="'+esc(s.stage)+'"><h4>'+esc(roundLabel(s,double))+
          '<small>'+group.length+' 组</small></h4><div class="pairs">'+group.map(x=>match(x)).join('')+'</div></section>';
      });
      return '<section class="rail" data-rail="'+id+'"><div class="rail-head"><h3>'+title+
        '</h3><div class="rail-controls"><button type="button" data-pan="-1" aria-label="上一轮" disabled><svg class="ui-icon" viewBox="0 0 16 16" aria-hidden="true"><path d="m10 4-4 4 4 4"/></svg></button>'+
        '<button type="button" data-pan="1" aria-label="下一轮"><svg class="ui-icon" viewBox="0 0 16 16" aria-hidden="true"><path d="m6 4 4 4-4 4"/></svg></button></div></div>'+
        '<div class="rail-scroll" tabindex="0" role="region" aria-label="'+title+'"><div class="rounds">'+
        columns.join('')+terminal+'</div></div></section>';
    }
    const champion=t.champion?'<section class="round terminal"><h4>冠军</h4><div class="champion"><strong>'+
      esc(t.champion)+'</strong></div></section>':'';
    const onward=final&&finalist?'<section class="round terminal"><h4>晋级总决赛</h4><button type="button" class="advance-final" data-goto="'+
      esc(final.series_id)+'"><strong>'+esc(finalist)+'</strong></button></section>':'';
    const jump=(s,name)=>s?'<button type="button" data-goto="'+esc(s.series_id)+'">'+name+'</button>':'';
    return '<div class="tree"><div class="heading"><h2>对阵图</h2><div class="line jumps">'+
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

  const tracker=t=>'<label>追踪战队<select data-q="focus">'+options([['','全部战队'],...t.teams.map(x=>[x.real_name,x.real_name])],focusTeam)+'</select></label>';

  function eventAnswer(t){
    if(!t.champion)return ui.insightHtml({title:upcoming(t)?'还没开赛，'+esc(dateTime(t.start))+' 开始':t.status===0?'比赛打完了，决赛结果还没同步到':'还没有结果',
      body:upcoming(t)?(t.registered_teams?'已有 '+t.registered_teams+' 队报名。':'报名信息尚未公布。'):'冠军产生后会显示在这里。'});
    const run=t.series.filter(s=>[s.team_a,s.team_b].includes(t.champion)&&s.team_a&&s.team_b);
    const won=run.filter(s=>s.series_winner===t.champion).length,lost=run.filter(s=>s.series_winner&&s.series_winner!==t.champion).length;
    const record=run.length?'系列赛 '+won+' 胜 '+lost+' 负':'';
    if(t.champion_source==='standings'){
      const rows=(t.standings.at(-1)?.teams||[]),me=rows.find(x=>x.team===t.champion),next=rows.find(x=>x.team!==t.champion);
      return ui.insightHtml({title:em(esc(t.champion))+' 积分第一'+(me?.points!=null?'，'+me.points+' 分':''),
        body:t.starting_teams+' 队，'+esc(hint(t))+'。'+(record?record+'。':'')+(next?.points==null?'':next.points===me?.points?'和第二名 '+esc(next.team)+' 同分，靠对手分领先。':'第二名 '+esc(next.team)+' '+next.points+' 分。')});
    }
    if(t.champion_source==='walkover'){
      const tie=t.series.filter(s=>s.team_a&&s.team_b&&!s.series_winner&&s.games.some(g=>g.winner==='draw')).sort((a,b)=>b.round-a.round)[0];
      return ui.insightHtml({title:em(esc(t.champion))+' 夺冠，决赛没有对手',
        body:(tie?'另一场半决赛 '+esc(tie.team_a)+' 对 '+esc(tie.team_b)+' 打平，没人晋级。':'')+t.starting_teams+' 队，'+esc(hint(t))+'。'+(record?record+'。':'')});
    }
    const final=run.filter(s=>['Final','GrandFinal'].includes(s.stage)).at(-1);
    const a=final&&final.team_a===t.champion;
    return ui.insightHtml({title:em(esc(t.champion))+' 夺冠'+(final?'，总决赛 '+(a?final.score_a+' : '+final.score_b:final.score_b+' : '+final.score_a)+' 胜 '+esc(a?final.team_b:final.team_a):''),
      body:t.starting_teams+' 队，'+esc(hint(t))+'。'+(record?record+'。':'')});
  }

  function bracket(t) {
    if(!t.series.length)return blank('赛程尚未公布或仍在采集');
    const st=t.standings;
    const soloMap=soloPilotMap(t);
    let html='';
    const projection=focusTeam || t.champion;
    if(projection){
      const run=t.series.filter(s=>[s.team_a,s.team_b].includes(projection));
      html+='<div class="heading"><h2>'+esc(projection)+' 的'+(t.champion_source==='standings'&&!focusTeam?'逐轮战绩':focusTeam?'晋级路线':'夺冠路线')+pilotBadge(soloMap.get(projection),projection)+'</h2>'+tracker(t)+'</div>';
      if(run.length)html+='<div class="trail" tabindex="0" role="region" aria-label="逐轮结果">'+run.map(s=>{
        const won=s.series_winner===projection,opponent=s.team_a===projection?s.team_b:s.team_a;
        const status=!opponent?'轮空':!s.series_winner?(s.games.some(g=>g.winner==='draw')?'平':'待定'):won?'胜':'负';
        return '<button type="button" class="'+(won?'success':status==='负'?'fail':'')+'" data-inspect="'+esc(s.series_id)+'"><small>'+
          esc(stages[s.stage]||s.stage)+' R'+s.round+' · '+esc(s.bo)+'</small><b>'+status+'　'+
          (s.team_a===projection?s.score_a+' : '+s.score_b:s.score_b+' : '+s.score_a)+'</b><span>'+esc(opponent||'—')+'</span></button>';
      }).join('')+'</div>';
    }
    else html+='<div class="heading"><h2>赛程</h2>'+tracker(t)+'</div>';
    if(st.length) {
      // Without a chosen round, show the table that decided the event: the last round of the first group.
      const safeRound=round!=null&&st[round]?round:st.findLastIndex(x=>x.stage===st[0].stage&&x.group===st[0].group);
      const entry=st[safeRound]||st[0],final=st.filter(x=>x.stage===entry.stage&&x.group===entry.group).at(-1);
      const quali=new Map(final.teams.map(x=>[x.team,x.qualification]));
      html+='<div class="heading"><h2>'+esc(stages[entry.stage])+'积分榜，到第 '+entry.round+' 轮</h2></div><div class="seg wrap" role="group" aria-label="轮次">'+st.map((r,i)=>pill('round',i,i===safeRound,
        (r.stage==='Group'?'小组 '+String.fromCharCode(64+r.group)+' ':'瑞士轮 ')+'R'+r.round)).join('')+'</div>'+
        '<div class="standings"><div class="scroll"><table><thead><tr><th>战队</th><th>胜</th><th>负</th><th>平</th><th>积分</th><th>晋级</th></tr></thead><tbody>'+
        entry.teams.map(x=>'<tr><td>'+esc(x.team)+pilotBadge(soloMap.get(x.team),x.team)+'</td><td>'+x.wins+'</td><td>'+x.losses+'</td><td>'+x.draws+'</td><td>'+(x.points??'—')+'</td><td>'+
        ({advanced:'晋级淘汰赛',eliminated:'淘汰'}[quali.get(x.team)]||'—')+'</td></tr>').join('')+'</tbody></table></div><div class="swiss">'+
        t.series.filter(s=>s.stage===entry.stage&&s.round===entry.round&&(s.group||1)===entry.group).map(s=>match(s,quali)).join('')+'</div></div>';
    }
    return html+tree(t);
  }

  // ── 队伍: teams recognised by the pilots who flew ────────────────────────────
  let squadTimer=0,closeQuietly=false,squadLoad=null;
  function loadSquads(){
    return squadLoad||=(async()=>{
      const snap=P.unpack(await loadJSON(new URL(SNAPSHOT,document.baseURI)));
      snap.byId=new Map(snap.teams.map(r=>[r.id,r]));
      for(const r of snap.teams){r.decided=r.wins+r.losses;r.ci=ui.wilson(r.wins,r.decided);}
      return squadData=snap;
    })().catch(e=>{squadLoad=null;throw e;});
  }
  const rateOf=r=>r.decided?percent(r.wins/r.decided):'—';
  const rangeOf=r=>r.ci?num(100*r.ci.lo,0)+'–'+num(100*r.ci.hi,0)+'%':'';
  const days=(a,b)=>date(a)===date(b)?date(a).slice(5):date(a).slice(5)+' 至 '+date(b).slice(5);
  const coreOf=r=>r.people.filter(p=>p[2]);
  const snapNote=()=>'截至 '+date(squadData.asof)+'，'+intNum(squadData.games)+' 局';
  const squadLink=(r,text)=>'<button type="button" class="squad-link" data-squad="'+r.id+'">'+esc(text||r.name)+'</button>';

  // A title belongs to the team whose core pilots won it.
  const titlesOf=r=>titleBook?[...titleBook.won].filter(([tid,w])=>w.keys.length&&data.tournaments.find(t=>t.tournament_id===tid)?.format===r.format&&P.resolve(squadData.teams,r.format,w.keys)===r).length:0;
  function squadHead(){
    const me=teamId&&squadData?.byId.get(teamId),other=me&&vsId&&squadData.byId.get(vsId),meta=headSlot.querySelector('.ui-head__meta');
    const fact=(v,k)=>'<span><b>'+v+'</b> '+k+'</span>';
    headSlot.querySelector('h1').textContent=me?me.name+(other?' 对比 '+other.name:''):'TSS 队伍';
    ui.pageHead(headSlot,!squadData?{label:'队伍',note:'正在载入',art:ui.planeAt()}:me&&!other?{label:'出战',text:intNum(me.games),note:'局，'+me.tids.length+' 项赛事',art:ui.planeAt()}
      :{label:'队伍',text:intNum(squadData.teams.length),note:intNum(squadData.games)+' 局',art:ui.planeAt()});
    meta.innerHTML=!squadData?'<span>正在载入队伍</span>':me
      ?'<span>'+me.format+'</span>'+(other?'':'<span>'+days(me.from,me.to)+'</span>'+(titlesOf(me)?fact(titlesOf(me),'次夺冠'):''))+'<span>'+snapNote()+'</span>'
      :'<span>按出战选手认队，改队名、改昵称都算同一支</span><span>'+snapNote()+'</span>';
    document.title=(me?me.name+' · ':'')+'TSS 队伍 · KOBE Air RB';
  }

  function squadFilters(){
    return '<section class="filters" aria-label="筛选队伍"><div class="line"><div class="seg" role="group" aria-label="赛制">'+categories()+'</div>'+
      '<label class="squad-sort"><span>排序</span><select data-ss aria-label="排序">'+options(Object.entries(SQUAD_SORTS),squadSort)+'</select></label>'+
      '<div class="tss-search-box"><svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="7" cy="7" r="4.8"/><path d="m10.6 10.6 3.4 3.4"/></svg>'+
      '<input type="text" aria-label="搜索队伍或选手，旧名也可以" placeholder="队名或选手，旧名也行" data-sq value="'+esc(squadQuery)+'"></div></div></section>';
  }

  // Without a search, 全部 lists real teams; a 1v1 entry is one person and has its own tab.
  function squadHits(){
    const pool=squadData.teams.filter(r=>q.format==='all'?squadQuery.trim()||r.format!=='1v1':r.format===q.format);
    const by={n:r=>r.games,wr:r=>r.ci&&r.decided?r.ci.lo:-1,last:r=>r.to,names:r=>new Set(r.names.map(n=>n[0])).size}[squadSort];
    return P.search(pool,squadQuery).sort((a,b)=>by(b.row)-by(a.row)||b.row.games-a.row.games||b.row.to-a.row.to);
  }

  function squadRow({row:r,via}){
    const names=new Set(r.names.map(n=>n[0])),core=coreOf(r).map(p=>p[3][0]).join('、');
    const alias=via?'<small class="via">'+(via.kind==='team'?'曾用队名 '+esc(via.name):esc(via.now)+' 曾用名 '+esc(via.name))+'</small>'
      :names.size>1&&r.format!=='1v1'?'<small>用过 '+names.size+' 个队名</small>':'';
    return '<button type="button" class="squad" data-squad="'+r.id+'"><span class="sq-name"><strong>'+esc(r.name)+'</strong>'+alias+'</span>'+
      '<span class="sq-format">'+badge(r.format)+'</span><span class="sq-core">'+(r.format==='1v1'?'单人':esc(core))+'</span>'+
      '<span class="sq-when">'+days(r.from,r.to)+'</span>'+
      '<span class="sq-record"><b>'+r.wins+' 胜 '+r.losses+' 负</b><small>'+(r.decided>=THIN?rateOf(r)+'，区间 '+rangeOf(r):'样本不足')+'</small></span>'+
      '<span class="sq-style">'+styleLine(r)+'</span><b class="go" aria-hidden="true"></b></button>';
  }

  function squadList(){
    const hits=squadHits();
    if(!hits.length)return blank('没有找到“'+squadQuery.trim()+'”。只收录有回放的出战阵容，报名但没上场的不在这里。');
    return '<div class="squad-cols" aria-hidden="true"><span>队伍</span><span>人数</span><span>核心队员</span><span>出战日期</span><span>战绩</span><span>打法</span></div>'+
      '<div class="squad-list">'+hits.slice(0,squadShown).map(squadRow).join('')+'</div>'+
      (hits.length>squadShown?'<button type="button" class="show-all" data-squad-more>再显示 '+Math.min(40,hits.length-squadShown)+' 支，共 '+hits.length+' 支</button>':'')+
      '<details class="method ui-fold"><summary>怎么认队</summary><p>只看真正起飞的选手。4v4 至少 3 名核心队员相同，2v2 两人都相同，才算同一支队。'+
      '核心队员是出战过半的人，不够时按出战次数补。同一项赛事报了两队，就算两支。认的是选手编号，改名不影响。</p></details>';
  }

  function squadAnswer(){
    const pool=squadData.teams.filter(r=>q.format==='all'?r.format!=='1v1':r.format===q.format),solo=q.format==='1v1',unit=solo?'人':'支';
    const solid=pool.filter(r=>r.decided>=THIN).sort((a,b)=>b.ci.lo-a.ci.lo),top=solid[0],renamed=pool.filter(r=>new Set(r.names.map(n=>n[0])).size>1).length;
    const about=pool.length+' '+unit+(solo?'选手':'队伍')+'出战过，'+renamed+' '+unit+'换过队名。';
    if(!top)return ui.insightHtml({title:'还没有队伍打满 '+THIN+' 局，胜率先不排名',body:about,tone:'warn'});
    const tie=solid.filter(r=>r!==top&&r.ci.hi>=top.ci.lo).length;
    return ui.insightHtml({title:'战绩最好的是 '+em(esc(top.name))+'，'+top.wins+' 胜 '+top.losses+' 负',
      body:'胜率 '+rateOf(top)+'，只比满 '+THIN+' 局的。'+(tie?'另有 '+tie+' '+unit+'可能一样强。':'')});
  }

  function crewHtml(r){
    return '<section class="sq-block"><h2>队员</h2><div class="crew">'+r.people.map(([key,n,core,nicks])=>'<div class="crew-row"><span class="crew-name"><b>'+pilot(nicks[0],key)+'</b>'+
      (core?'':badge('替补'))+(nicks.length>1?'<small>曾用名 '+esc(nicks.slice(1).join('、'))+'</small>':'')+'</span>'+
      '<span class="crew-share"><i style="--w:'+(100*n/r.games).toFixed(1)+'%"></i><span>'+n+' / '+r.games+' 局</span></span>'+roleHtml(r,key)+'</div>').join('')+'</div></section>';
  }
  function namesHtml(r){
    if(r.format==='1v1'&&new Set(r.names.map(n=>n[0])).size<2)return '';
    return '<section class="sq-block"><h2>队名</h2><ol class="names">'+r.names.map(([n,a,b,ev,g])=>'<li><time>'+days(a,b)+'</time><b>'+esc(n)+'</b><small>'+ev+' 项赛事，'+g+' 局</small></li>').reverse().join('')+'</ol></section>';
  }
  function squadPage(r){
    return styleHtml(r)+'<div class="sq-two">'+crewHtml(r)+namesHtml(r)+'</div>'+
      '<section class="sq-block sq-games"><h2>近期对局</h2><div class="sq-games-list" data-games>'+ui.skeletonHtml(6,{height:52,label:'正在载入近期对局'})+'</div></section>';
  }

  // The games of a team in one loaded event, newest first, and the name it used there.
  const crewed=(g,side)=>g.board.filter(p=>p.side===side&&P.flew(p));
  function ownGames(r,t){
    const keys=new Set(r.people.map(p=>p[0])),mine=(g,side)=>crewed(g,side).filter(p=>keys.has(p.player_key)).length;
    const found=t.series.flatMap(s=>s.games.filter(g=>g.board.length).map(g=>{const a=mine(g,1),b=mine(g,2);return {s,g,side:a>=b?1:2,n:Math.max(a,b)};})).filter(x=>x.n>=P.NEED[r.format]||x.n&&crewed(x.g,x.side).length<P.NEED[r.format]);
    // One event holds this team under one name; other line-ups with shared pilots are other teams.
    const tally=new Map();for(const x of found){const n=crewed(x.g,x.side)[0].team;tally.set(n,(tally.get(n)||0)+x.n);}
    const own=[...tally].sort((a,b)=>b[1]-a[1])[0]?.[0];
    return {own,games:found.filter(x=>crewed(x.g,x.side)[0].team===own).sort((a,b)=>b.g.start_time-a.g.start_time)};
  }

  // The games of this team, newest event first. Rows come from the event files, so results and links are current.
  async function squadGames(r,id,limit){
    const list=r.tids.map(tid=>data.tournaments.find(t=>t.tournament_id===tid)).filter(Boolean).sort((a,b)=>b.start-a.start);
    const got=await Promise.allSettled(list.slice(0,limit).map(event)),loaded=got.filter(x=>x.status==='fulfilled').map(x=>x.value),failed=got.length-loaded.length;
    if(id!==serial)return;
    // A failed file is asked for again next time.
    got.forEach((x,i)=>{if(x.status==='rejected')cache.delete(list[i].tournament_id);});
    const html=loaded.map(t=>{
      const {own,games}=ownGames(r,t);
      return '<div class="sq-event"><h3>'+date(t.start).slice(5)+'　'+esc(t.name)+(own&&own!==r.name?'<small>当时叫 '+esc(own)+'</small>':'')+'</h3>'+games.map(({s,g,side})=>{
        const foes=crewed(g,3-side),foe=P.resolve(squadData.teams,r.format,foes.map(p=>p.player_key)),label=foes[0]?.team||'对手未出战',win=winnerOf(g)===own;
        return '<div class="sq-game"><span class="res '+(win?'pos':winnerOf(g)==='draw'?'':'neg')+'">'+(win?'胜':winnerOf(g)==='draw'?'平':'负')+'</span>'+
          '<span class="foe">对 '+(foe&&foe!==r?squadLink(foe,label):esc(label))+'</span><span class="map">'+esc(mapName(g.map))+'</span>'+
          '<span class="acts"><button type="button" data-game="'+esc(g.session_id_hex)+'">对局详情</button>'+(wtcbOf(g)?global.KobeWtcbToolbar?.viewerLinkHtml?.(wtcbOf(g),g.session_id_hex)||'':'')+(ui.officialReplayHtml?.(g.session_id_hex)||'')+'</span></div>';
      }).join('')+'</div>';
    }).join('');
    const slot=body.querySelector('[data-games]');
    if(slot)slot.innerHTML=(failed?'<div class="empty" role="alert">有 '+failed+' 项赛事没载入成功。<button type="button" data-games-more>重试</button></div>':'')+(html||(failed?'':blank('没有可显示的对局')))+(list.length>limit?'<button type="button" class="show-all" data-games-more>显示更早的 '+(list.length-limit)+' 项赛事</button>':'');
  }

  function versusPicker(r){
    const pool=squadData.teams.filter(x=>x.format===r.format&&x!==r&&x.style).sort((a,b)=>b.games-a.games);
    return pool.length?'<label class="versus">和另一支队对比<select data-vs aria-label="和另一支队对比">'+options([['','选择队伍'],...pool.map(x=>[x.id,x.name+'（'+x.games+' 局）'])],vsId)+'</select></label>':'';
  }
/*STYLE-BEGIN*/
  const refOf=r=>squadData.ref?.[r.format];
  const needText=ref=>'打法画像至少要 '+ref.min+' 局有录像的对局，而且来自 '+ref.minEvents+' 项以上赛事';
  // One measure of a team against all teams of its size. sure: the 99 % interval stays clear of the average
  // (99, not 95, because a page shows several measures at once).
  function gauge(r,i){
    const ax=refOf(r).axes[i],v=r.style?.a[i];
    if(!v)return null;
    const [mean,se,win,loss,strong,weak]=v,d=mean-ax.mean;
    return {ax,mean,se,d,sure:Math.abs(d)>2.58*se,z:d/ax.sd,win,loss,strong,weak};
  }
  const show=(ax,v)=>v==null?'—':num(v,ax.digits)+(/^[%°]$/.test(ax.unit)?ax.unit:' '+ax.unit);
  const gauges=r=>r.style?refOf(r).axes.map((_,i)=>gauge(r,i)).filter(Boolean):[];
  const standout=r=>gauges(r).filter(g=>g.sure).sort((a,b)=>Math.abs(b.z)-Math.abs(a.z));
  const trait=g=>g.d>0?g.ax.more:g.ax.less;
  function styleLine(r){
    const ref=refOf(r);
    if(!ref)return '<small>'+(r.format==='1v1'?'—':'—')+'</small>';
    if(!r.style)return '<small>样本不足</small>';
    const top=standout(r).slice(0,2);
    return top.length?esc(top.map(trait).join('，')):'<small>没有突出项</small>';
  }

  // Record first, then the way of flying. Never "because": the two are measured side by side.
  function squadVerdict(r){
    const old=[...new Set(r.names.slice(0,-1).map(n=>n[0]))].filter(n=>n!==r.names.at(-1)[0]);
    const record=r.wins+' 胜 '+r.losses+' 负'+(r.draws?' '+r.draws+' 平':'')+(r.decided>=THIN?'，胜率 '+rateOf(r)+'，实际可能在 '+rangeOf(r):'，不足 '+THIN+' 局，胜率只能参考');
    const top=standout(r).slice(0,2),ref=refOf(r);
    const title=!ref||!r.style?em(esc(r.name))+' '+r.wins+' 胜 '+r.losses+' 负'
      :top.length?em(esc(r.name))+' '+esc(top.map(trait).join('，')):em(esc(r.name))+' 没有特别突出的打法';
    const facts=top.map(g=>g.ax.name+' '+show(g.ax,g.mean)+'，全体平均 '+show(g.ax,g.ax.mean)).join('；');
    return ui.insightHtml({title,body:(facts?esc(facts)+'。':'')+record+'。'+(ref&&!r.style?needText(ref)+'，这支队是 '+r.tids.length+' 项赛事 '+r.games+' 局。':'')+(old.length?'以前叫 '+esc(old.join('、'))+'。':'')});
  }

  // Dot = this team, bar = its 95 % interval, middle line = the average team. Scale: ±3 spreads between teams.
  function bar(g,cls=''){
    const x=v=>(100*Math.min(1,Math.max(0,.5+(v-g.ax.mean)/g.ax.sd/6))).toFixed(1)+'%',lo=g.mean-1.96*g.se,hi=g.mean+1.96*g.se;
    const text=show(g.ax,g.mean)+'，95% 区间 '+num(lo,g.ax.digits)+' 至 '+num(hi,g.ax.digits)+'，全体平均 '+num(g.ax.mean,g.ax.digits);
    return '<span class="ui-ci '+cls+(g.sure?'':' is-thin')+'" role="img" aria-label="'+esc(text)+'" title="'+esc(text)+'"><i class="ui-ci__base" style="left:50%"></i>'+
      '<i class="ui-ci__range" style="left:'+x(lo)+';right:calc(100% - '+x(hi)+')"></i><i class="ui-ci__dot" style="left:'+x(g.mean)+'"></i></span>';
  }
  function styleHtml(r){
    const ref=refOf(r);
    if(!ref)return '';
    const head='<section class="sq-block"><div class="heading sq-heading"><h2>打法画像</h2>'+(r.style?versusPicker(r):'')+'</div>';
    if(!r.style)return head+blank('样本不足。'+needText(ref)+'。')+'</section>';
    const list=gauges(r);
    const split=(g,a,b)=>a==null||b==null?'<span class="muted">—</span>':num(a,g.ax.digits)+' / '+num(b,g.ax.digits);
    const wl=list.some(g=>g.win!=null&&g.loss!=null),sw=list.some(g=>g.strong!=null&&g.weak!=null);
    return head+'<div class="scroll" tabindex="0" role="region" aria-label="打法画像"><table class="style"><thead><tr><th scope="col">指标</th><th scope="col">这支队</th><th scope="col">全体平均</th><th scope="col" class="t">和全体比</th><th scope="col" class="t">判断</th>'+
      (wl?'<th scope="col">赢 / 输</th>':'')+(sw?'<th scope="col">对强队 / 弱队</th>':'')+'</tr></thead><tbody>'+list.map(g=>'<tr><th scope="row" title="'+esc(g.ax.what)+'">'+esc(g.ax.name)+'</th><td class="me">'+show(g.ax,g.mean)+'</td><td data-k="平均">'+show(g.ax,g.ax.mean)+'</td><td class="t bar">'+bar(g)+'</td>'+
      '<td class="t say'+(g.sure?' sure':'')+'">'+(g.sure?esc(trait(g)):'差不多')+'</td>'+(wl?'<td data-k="赢 / 输">'+split(g,g.win,g.loss)+'</td>':'')+(sw?'<td data-k="强 / 弱">'+split(g,g.strong,g.weak)+'</td>':'')+'</tr>').join('')+'</tbody></table></div>'+
      '<details class="method ui-fold"><summary>怎么算的</summary><p>用 '+r.style.n+' 局录像，和 '+ref.n+' 支同赛制的队比，已扣掉机型、地图、版本和出生方的影响。'+esc(ref.note)+
      '赢输、对强弱队各满 3 局才列出，只作参考。强队是其余对局胜率 55% 以上，弱队是 45% 以下，都要满 6 局。</p><p>'+ref.axes.map(a=>esc(a.name)+'：'+esc(a.what)).join('<br>')+'</p></details></section>';
  }

  // Where a pilot flies compared with the team mates in the same second.
  function roleHtml(r,key){
    const c=r.style?.crew?.[key],min=refOf(r)?.min;
    if(!c||r.format==='1v1')return '';
    const [n,front,fse,alt,ase]=c,out=[];
    if(n>=min){
      if(Math.abs(front)>2.58*fse&&Math.abs(front)>=1)out.push((front>0?'比队友靠前 ':'比队友靠后 ')+num(Math.abs(front),1)+' km');
      if(Math.abs(alt)>2.58*ase&&Math.abs(alt)>=.2)out.push((alt>0?'高 ':'低 ')+num(Math.abs(alt),1)+' km');
    }
    return '<span class="crew-role">'+(n<min?'<small>样本不足</small>':out.length?out.join('，'):'<small>没有固定站位</small>')+'</span>';
  }

  const gapSure=(a,b)=>Math.abs(a.mean-b.mean)>2.58*Math.hypot(a.se,b.se);
  function duelRows(a,b){return refOf(a).axes.map((_,i)=>[gauge(a,i),gauge(b,i)]).filter(x=>x[0]&&x[1]);}
  function duelAnswer(a,b){
    if(!a.style||!b.style)return ui.insightHtml({title:'样本不足，比不出打法',body:esc((a.style?b:a).name)+' 的局数不够。',tone:'warn'});
    const diff=duelRows(a,b).filter(([x,y])=>gapSure(x,y)).sort((x,y)=>Math.abs(y[0].z-y[1].z)-Math.abs(x[0].z-x[1].z)),d=diff[0];
    const wins=ui.rateDiff(a.wins,a.decided,b.wins,b.decided),solid=Math.min(a.decided,b.decided)>=THIN;
    return ui.insightHtml({title:d?em(esc(a.name))+' 的'+esc(d[0].ax.name)+'是 '+show(d[0].ax,d[0].mean)+'，'+em(esc(b.name))+' 是 '+show(d[1].ax,d[1].mean):'两支队的打法差不多',
      body:(d?'共 '+diff.length+' 项明显不同。':'')+(solid&&wins?.significant?'胜率也明显不同：'+rateOf(a)+' 对 '+rateOf(b)+'。':'胜率差不多。')});
  }
  function duel(a,b){
    const head=r=>'<div><button type="button" class="squad-link" data-squad="'+r.id+'">'+esc(r.name)+'</button><small>'+r.wins+' 胜 '+r.losses+' 负，'+r.games+' 局</small></div>';
    const top='<div class="duel-head">'+head(a)+head(b)+'</div>';
    if(!a.style||!b.style)return top;
    return top+'<div class="duel">'+duelRows(a,b).map(([x,y])=>{const sure=gapSure(x,y);return '<div class="duel-row'+(sure?' sure':'')+'"><span class="duel-v">'+show(x.ax,x.mean)+'</span>'+bar(x,'is-a')+'<span class="duel-k"><b>'+esc(x.ax.name)+'</b><small>'+(sure?'明显不同':'差不多')+'</small></span>'+bar(y,'is-b')+'<span class="duel-v">'+show(y.ax,y.mean)+'</span></div>';}).join('')+'</div>'+
      '<p class="muted foot-note">中线是全体平均，细条是 95% 区间。明显不同的项目才着色。</p>';
  }
/*STYLE-END*/
  // ── 这局怎么打的: decoded and inferred in the visitor's browser, in a worker ──
  let tactics=null,tacticsJob=0;
  const flownCache=new Map();
  async function analyzeGame(g,size,onStep){
    const sid=g.session_id_hex;
    if(flownCache.has(sid))return flownCache.get(sid);
    const model=await(tactics??=loadJSON(new URL(TACTICS_MODEL,document.baseURI)).catch(e=>{tactics=null;throw e;}));
    const worker=new Worker(new URL(TACTICS_WORKER,document.baseURI),{type:'module'}),id=++tacticsJob;
    try{
      const out=await new Promise((ok,bad)=>{
        worker.onmessage=e=>{const m=e.data;if(m.id!==id)return;if(m.step)onStep?.(m.step);else if(m.error)bad(Error(m.error));else ok(m);};
        worker.onerror=e=>bad(Error(e.message||'浏览器没能启动推算'));
        worker.postMessage({id,url:wtcbOf(g),size,board:g.board.map(p=>[p.player_key,p.nick,p.side]),models:{pilot:model.pilot,team:model[size+'v'+size]||null}});
      });
      const result={...out.result,ms:out.ms,model,size};
      flownCache.set(sid,result);
      return result;
    }finally{worker.terminate();}
  }
  // State per second → runs [state, from, to] in seconds. Runs under 3 s are joined to the one before.
  function runs(start,state){
    const out=[];
    state.forEach((k,i)=>{const last=out.at(-1);if(last&&last[0]===k)last[2]=start+i+1;else out.push([k,start+i,start+i+1]);});
    const joined=[];
    for(const r of out){const last=joined.at(-1);if(last&&(r[2]-r[1]<3||last[0]===r[0]))last[2]=r[2];else joined.push(r.slice());}
    return joined;
  }
  const clock=t=>Math.floor(t/60)+':'+String(Math.round(t%60)).padStart(2,'0');
  function track(list,states,t0,t1,label){
    const x=t=>(100*(t-t0)/(t1-t0)).toFixed(2)+'%',w=(a,b)=>(100*(b-a)/(t1-t0)).toFixed(2)+'%';
    return '<div class="fl-track" role="img" aria-label="'+esc(label)+'">'+list.filter(r=>r[2]>t0).map(([k,a,b])=>{
      const st=states[k],from=Math.max(a,t0);
      return '<i style="left:'+x(from)+';width:'+w(from,b)+';--c:'+(st?st.color:'transparent')+'" title="'+esc(clock(from)+' 至 '+clock(b)+'　'+(st?st.name:'在地面'))+'"></i>';
    }).join('');
  }
  const shareOf=(state,k)=>{const on=state.filter(x=>x>=0);return on.length?on.filter(x=>x===k).length/on.length:0;};
  function flownHtml(g,r){
    const teamModel=r.model[r.size+'v'+r.size],states=r.model.pilot.states,t1=r.dur,t0=Math.min(...r.pilots.map(p=>p.start));
    const dead=new Map(r.deaths.map(([t,n])=>[n,t])),name=k=>g.board.find(p=>p.side===k)?.team||'队伍 '+k;
    const legend=(list,used)=>'<ul class="flown-legend">'+list.map((s,k)=>used.has(k)?'<li><i style="--c:'+s.color+'"></i><b>'+esc(s.name)+'</b><span>'+esc(s.what)+'</span></li>':'').join('')+'</ul>';
    const ticks=[];for(let t=Math.ceil(t0/60)*60;t<t1;t+=60)ticks.push(t);
    const axis='<div class="flown-row flown-axis" aria-hidden="true"><span></span><div>'+ticks.map(t=>'<span style="left:'+(100*(t-t0)/(t1-t0)).toFixed(2)+'%">'+t/60+' 分</span>').join('')+'</div></div>';
    const mark=t=>'<b class="fl-dead" style="left:'+(100*(t-t0)/(t1-t0)).toFixed(2)+'%" title="'+clock(t)+' 阵亡"></b>';
    const sides=[1,2].map(k=>{
      const q=r.teams.find(x=>x.side===k),crew=r.pilots.filter(p=>p.side===k);
      const lead=q&&teamModel?teamModel.states.map((s,i)=>[s.name,shareOf(q.state,i)]).sort((a,b)=>b[1]-a[1]).filter(x=>x[1]>=.15).slice(0,2):null;
      return '<section class="flown-side"><h4><span class="team t-'+(k===1?'a':'b')+'">'+esc(name(k))+'</span>'+(lead?'<small>'+lead.map(([n,v])=>esc(n)+' '+num(100*v,0)+'%').join('，')+'</small>':'')+'</h4>'+
        (q&&teamModel?'<div class="flown-row is-team"><span>全队</span>'+track(runs(q.start,q.state),teamModel.states,t0,t1,name(k)+' 全队打法时间轴')+'</div></div>':'')+
        crew.map(p=>'<div class="flown-row"><span>'+esc(g.board[p.n].nick)+'</span>'+track(runs(p.start,p.state),states,t0,t1,g.board[p.n].nick+' 的飞行状态时间轴')+(dead.has(p.n)?mark(dead.get(p.n)):'')+'</div></div>').join('')+'</section>';
    }).join('');
    const usedT=new Set(r.teams.flatMap(q=>q.state)),usedP=new Set(r.pilots.flatMap(p=>p.state));
    // One sentence first: what each team did most, then who fell first.
    const most=[1,2].map(k=>{const q=r.teams.find(x=>x.side===k);if(!q||!teamModel)return null;const on=q.state.filter(x=>x>=0&&!QUIET.has(teamModel.states[x].name));return on.length?teamModel.states.map((s,i)=>[s.name,on.filter(x=>x===i).length/on.length]).sort((a,b)=>b[1]-a[1])[0]:null;});
    const first=r.deaths[0],who=first&&g.board[first[1]];
    const lead=(most[0]&&most[1]?(most[0][0]===most[1][0]?'接战后两队都以'+most[0][0]+'为主。':'接战后 '+name(1)+' 以'+most[0][0]+'为主，'+name(2)+' 以'+most[1][0]+'为主。'):'')+
      (who?clock(first[0])+' '+who.nick+'（'+name(who.side)+'）最先阵亡。':'这局没有人阵亡。');
    return '<p class="flown-lead">'+esc(lead)+'</p>'+sides+axis+(teamModel?'<h4>全队打法</h4>'+legend(teamModel.states,usedT):'')+'<h4>单人状态</h4>'+legend(states,usedP)+
      '<p class="muted">在你的浏览器里推算，录像不上传。状态是把每秒的位置、速度和导弹归类得到的，只描述发生了什么，不预测胜负。</p>';
  }
  // 参赛阵容: a card links to the team its pilots belong to, whatever it was called that day.
  async function archiveLinks(t,id){
    try{await loadSquads();}catch{return;}
    if(id!==serial)return;
    for(const e of P.entriesOf([{tid:t.tournament_id,format:t.format,mode:t.game_mode,series:t.series}])){
      const r=P.resolve(squadData.teams,t.format,[...e.flown.keys()]),slot=r&&body.querySelector('[data-archive="'+CSS.escape(e.name)+'"]');
      if(slot)slot.innerHTML='<button type="button" class="to-squad" data-squad="'+r.id+'">'+(t.format==='1v1'?'选手战绩':'队伍档案')+'</button>';
    }
  }
  // Which teams flew this game, by pilots. The snapshot loads after the dialog is up.
  async function teamLinks(t,g){
    try{await loadSquads();}catch{return;}
    const slot=dialog.querySelector('[data-teams]');
    if(!slot||currentDrawerCtx?.g!==g)return;
    const found=[1,2].map(k=>P.resolve(squadData.teams,t.format,g.board.filter(p=>p.side===k&&P.flew(p)).map(p=>p.player_key)));
    const links=found.filter(Boolean);
    slot.innerHTML=links.length?(t.format==='1v1'?'选手战绩：':'队伍档案：')+links.map(r=>squadLink(r)).join('　')+
      (found[0]?.style&&found[1]?.style?'　<button type="button" class="squad-link" data-squad="'+found[0].id+'" data-rival="'+found[1].id+'">两队对比</button>':''):'';
  }
  async function howFlown(el){
    const g=details.get(el.dataset.how)?.g,slot=el.closest('.flown');
    if(!g||!slot)return;
    const size=Number(details.get(el.dataset.how).t.format[0]);
    el.disabled=true;el.textContent='正在下载录像';slot.setAttribute('aria-busy','true');
    try{
      const r=await analyzeGame(g,size,step=>{el.textContent=step==='decode'?'正在解码':'正在推算';});
      if(!slot.isConnected)return;
      const was=dialog.getBoundingClientRect();
      slot.innerHTML='<h3>这局怎么打的</h3>'+flownHtml(g,r);
      const now=dialog.getBoundingClientRect(),grown=now.height-was.height;
      // The centred dialog gets taller: it opens up from where it was instead of jumping to its new place.
      if(ui.canMove?.()&&grown>0)dialog.animate([{transform:'translateY('+(was.top-now.top)+'px)',clipPath:'inset(-80px -80px '+grown+'px)'},{transform:'none',clipPath:'inset(-80px -80px 0px)'}],{duration:320,easing:'cubic-bezier(.2,.8,.2,1)'});
      // The time axis unrolls from take-off, in the direction time runs.
      if(ui.canMove?.())slot.querySelectorAll('.fl-track').forEach((el,i)=>{el.style.transformOrigin='0 50%';el.animate([{transform:'scaleX(0)'},{transform:'none'}],{duration:420,delay:20*i,easing:'cubic-bezier(.2,.8,.2,1)',fill:'backwards'});});
    }catch(e){
      if(slot.isConnected){el.disabled=false;el.textContent='重试';slot.querySelector('.flown-note').textContent='没能推算：'+e.message;}
    }finally{slot.removeAttribute('aria-busy');}
  }
  const flownSlot=g=>wtcbOf(g)&&global.Worker?'<section class="flown"><h3>这局怎么打的</h3><p class="flown-note muted">按时间看两队什么时候压上、拉开、后撤。在浏览器里推算，要几秒。</p><button type="button" class="flown-go" data-how="'+esc(g.session_id_hex)+'">推算这局</button></section>':'';

  let currentDrawerCtx=null;
  function drawer({t,s,g},opts={}) {
    const wasOpen=dialog.open;
    const games=s.games,one=g||games[0];
    currentDrawerCtx={t,s,g:one};
    activeModalSid=one?.session_id_hex||'';
    activeModalSeries=!activeModalSid?(s?.series_id||''):'';

    const fire=one?fireOf(one):{},tools=global.KobeWtcbToolbar;
    const side=(n,k)=>'<span class="team t-'+k+(n&&n===s.series_winner?' won':'')+'">'+esc(n||'待定')+'</span>';
    const count=v=>'<td'+(Number(v)?'':' class="zero"')+'>'+esc(v??'—')+'</td>';
    const facts=[['br','BR'],['air','对空'],['deaths','死亡'],['ai','对空 AI'],['ground','对地'],['sea','对海'],['fired','发射'],['evaded','规避']];
    dialog.setAttribute('aria-label',(s.team_a||'待定')+' 对 '+(s.team_b||'待定'));
    dialog.innerHTML=
      '<div class="modal-box">'+
        '<div class="modal-head">'+
          '<div class="score"><h2>'+side(s.team_a,'a')+' <b>'+s.score_a+' : '+s.score_b+'</b> '+side(s.team_b,'b')+'</h2>'+
          '<button type="button" class="close" aria-label="关闭" data-close><svg class="ui-icon" viewBox="0 0 16 16" aria-hidden="true"><path d="m4 4 8 8M12 4l-8 8"/></svg></button></div>'+
          (one?'<div class="game-bar"><h3>'+esc(mapName(one.map))+'<small>第 '+one.game_index+' 局，'+esc(outcomeLabel(one))+'</small></h3><div class="game-actions">'+replayActions(one)+shareButton('series','导出这场')+(one.board.length?shareButton('game','导出这局'):'')+'</div></div>'
            :s.team_a&&s.team_b&&s.series_winner?'<div class="game-bar"><h3></h3><div class="game-actions">'+shareButton('series','导出这场')+'</div></div>':'')+
        '</div>'+
        '<p class="modal-meta">'+esc(t.name)+'　'+esc(stages[s.stage]||s.stage)+' 第 '+s.round+' 轮　'+esc(s.bo)+(one?.combat?.ts?'　'+esc(dateTime(one.combat.ts)):'')+'</p>'+
        (games.length>1?'<div class="seg wrap games" role="group" aria-label="选择对局">'+games.map(x=>pill('game',x.session_id_hex,x===one,'第 '+x.game_index+' 局　'+outcomeLabel(x)+'　'+mapName(x.map))).join('')+'</div>'
          :one?'<span hidden data-game="'+esc(one.session_id_hex)+'" aria-pressed="true"></span>':'')+
        (!one?blank('本场没有可用回放'):
          (one.board.length&&fire.reason?tools.fireOffHtml(fire.reason):'')+
          (one.board.length?'<div class="scroll"'+(fire.url?tools.fireScopeAttrs(fire.url,one.session_id_hex):'')+'><table class="board"><thead><tr><th scope="col">选手</th>'+facts.map(([,n])=>'<th scope="col">'+n+'</th>').join('')+'</tr></thead><tbody>'+
            one.board.slice().sort((a,b)=>a.side-b.side||b.air-a.air).map((p,i,all)=>'<tr'+(i&&all[i-1].side!==p.side?' class="side-start"':'')+'><td'+(fire.url?' class="fl-host"':'')+'>'+pilot(p.nick,p.player_key)+(fire.url?tools.fireToggleHtml(p.nick):'')+
              '<span class="seat"><i class="t-'+(p.side===1?'a':'b')+'"></i><span>'+esc(p.team||'队伍 '+p.side)+'</span><span>'+(p.flown||[p.aircraft]).map(plane).join('')+'</span></span></td>'+
              facts.map(([k])=>k==='br'?'<td>'+num(p.br,1)+'</td>':k==='air'&&p.air>=MULTI&&!all.every(x=>x.air>=MULTI)?'<td>'+multiHtml(p.air)+'</td>':count(p[k])).join('')+'</tr>').join('')+
            '</tbody></table></div>':blank('该场回放尚未归档'))+
          (!one.combat&&one.board.length?'<p class="muted foot-note">这局只有回放尾部的战绩，不计入数据榜单。</p>':'')+(one.board.length?flownSlot(one)+'<p class="modal-teams muted" data-teams></p>':''))+
      '</div>';

    if(!dialog.open)dialog.showModal();
    if(one?.board.length)teamLinks(t,one);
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
    if(applyingPopstate||closeQuietly){
      modalHistoryPushed=false;closeQuietly=false;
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
    return '<h2 class="section-title">单局纪录与节奏</h2><div class="kpis">'+result.records.map((r,i)=>'<button type="button" class="kpi record" '+(r?'data-game="'+r.g.session_id_hex+'"':'disabled')+'><small>'+
      (i?'飞得最远的击杀':'发射最远的击杀')+'</small><strong>'+(r?num(r.metres/1000)+' km':'—')+'</strong><span>'+
      (r?esc(r.player)+' · '+esc(weapon(r.id)):'暂无可验证击杀')+'</span></button>').join('')+
      card('每局发射',num(p.launchGame,1),'人均 '+num(p.launchSeat,1)+' 枚')+
      card('每局规避',num(p.evadeGame,1),'人均 '+num(p.evadeSeat,1)+' 次')+
      card('每局累计存活',time(p.aliveGame),'人均 '+time(p.aliveSeat)+' · 对局 '+time(p.durationGame))+'</div>';
  }

  function cell(item,key) {
    const text=esc(label(key,item[key]));
    const record=key==='maxLaunchKm'?item.maxLaunchGame:key==='maxTravelKm'?item.maxTravelGame:null;
    if (!record) return text;
    const title=esc(record.player+' · '+craft(record.craft)+' → '+record.victim+' · '+(record.g.map||record.t.name));
    return '<button type="button" class="type-record" data-game="'+esc(record.g.session_id_hex)+'" title="'+title+
      '" aria-label="'+esc(missiles[key])+' '+text+' · '+title+' · 当局战绩表">'+text+'</button>';
  }

  // Team mates in one aircraft win or lose together; a pilot flies one seat per game.
  const matesOf=id=>id!=='aircraft'?1:selected()?.team_size||({'1v1':1,'2v2':2}[q.format]||4);

  // Order on screen. For averages and rates, rows under 30 sorties sink below the line.
  function orderRows(rows,id,by){
    const all=E.sorted(rows,by.field,by.asc);
    if(!rated.has(by.field)||!all.some(x=>x.n>=THIN))return all;
    return [...all.filter(x=>x.n>=THIN),...all.filter(x=>!(x.n>=THIN))];
  }

  // Which places a row could hold: rows whose interval lies entirely above or below its own are the only sure ones.
  function placeRanges(all,by,id){
    const solid=all.filter(x=>x.n>=THIN),iv=solid.map(x=>interval(x,by.field,matesOf(id)));
    if(!solid.length||!iv.every(Boolean))return null;
    const better=(a,b)=>by.asc?a.hi<b.lo:a.lo>b.hi;
    return new Map(solid.map((x,i)=>{
      const from=1+iv.filter(o=>better(o,iv[i])).length,to=solid.length-iv.filter(o=>better(iv[i],o)).length;
      return [x,from===to?String(from):from+'–'+to];
    }));
  }

  function itemRowKey(item,id){
    return id+':'+(item.player_key||item.name||'')+':'+(item.rank??'');
  }

  function table(rows,id,sub=false,expandedSet=null) {
    const names=cols[id],key=(sub?'sub-':'')+id,by=sort[key]||order(id);
    const heads=Object.keys(names).filter(x=>sub||!hidden[id]?.has(x));
    const all=sub?E.sorted(rows,by.field,by.asc):orderRows(rows,id,by),portion=sub?all:all.slice(page*25,(page+1)*25);
    if(!all.length)return blank(sub?'没有可核验的空空导弹发射或出战记录':'没有符合条件的记录。放宽筛选，或把最低出击次数调低。');
    const multi=id==='pvp'&&!all.every(x=>x.k>=MULTI);
    const places=sub?null:placeRanges(all,by,id),split=!sub&&rated.has(by.field)?all.findIndex(x=>!(x.n>=THIN)):-1;
    const th=x=>'<th scope="col"'+(textCols.has(x)?' class="t"':'')+(by.field===x?' aria-sort="'+(by.asc?'ascending':'descending')+'"':'')+'><button type="button" data-sort="'+key+'|'+x+'">'+names[x]+'<i aria-hidden="true"></i></button></th>';
    return '<div class="scroll'+(sub?'':' stats-main-scroll')+'"'+(sub?'':' tabindex="0" role="region" aria-label="'+boards[id]+'榜单"')+'><table><thead><tr>'+(sub?'':'<th scope="col" class="rank">'+(places?'可能名次':'名次')+'</th>')+heads.map(th).join('')+'</tr></thead><tbody>'+
      portion.map((item,i)=>{
        const at=page*25+i,rKey=itemRowKey(item,id),thin=rated.has(by.field)&&!sub&&!(item.n>=THIN);
        const isOpen=Boolean(!sub&&item.parts&&expandedSet?.has(rKey));
        const act=sub?'':item.g?' data-game="'+item.g.session_id_hex+'" tabindex="0"':item.parts?' data-expand="'+i+'" data-row-key="'+esc(rKey)+'"'+(isOpen?' data-open':''):'';
        const name=id==='aircraft'?craft(item.name):id==='missiles'?weapon(item.name):item.name,pic=id==='aircraft'?art('unit',item.name):id==='missiles'?art('weapon',item.name):'';
        const renderNameCell=()=>{
          if(item.parts&&!sub){
            return '<button type="button" class="row-toggle" data-toggle aria-expanded="'+isOpen+'"><span class="expand-caret" aria-hidden="true"></span>'+pic+esc(name)+'</button>'+
              (item.player_key?pilotBadge(item.player_key,name):'');
          }
          return item.player_key?pilot(name,item.player_key):pic?'<span class="plane">'+pic+esc(name)+'</span>':esc(name);
        };
        const line=at===split?'<tr class="thin-line"><td colspan="'+(heads.length+1)+'"><span>'+(split?'以下 ':'')+(all.length-split)+' 项不足 '+THIN+' 次出击，不参与比较</span></td></tr>':'';
        const rank=sub?'':'<td class="rank">'+(thin?'—':places?places.get(item)||'—':id==='titles'&&by.field==='titles'&&!by.asc?1+all.findIndex(x=>x.titles===item.titles):at+1)+'</td>';
        return line+'<tr'+(sub?'':' data-key="'+esc(item.g?item.g.session_id_hex+(item.player_key||''):rKey)+'"')+act+(thin?' class="thin"':'')+'>'+rank+heads.map(x=>{
          const kind=(textCols.has(x)?'t ':'')+(clipCols.has(x)?'cell-clip':'');
          const cls=kind?' class="'+kind.trim()+'"'+(clipCols.has(x)?' title="'+esc(label(x,item[x]))+'"':''):'';
          return '<td'+cls+'>'+(x==='name'?renderNameCell():x==='team'?badge(item[x]||'—','blue'):x==='map'?esc(mapName(item[x])):x==='craft'?plane(item[x]):x==='last'&&item.last?.tournament_id?'<button type="button" class="squad-link" data-event="'+item.last.tournament_id+'">'+esc(label(x,item[x]))+'</button>':x==='k'&&multi&&item.k>=MULTI?multiHtml(item.k):cell(item,x)+range(item,x,id,sub))+'</td>';
        }).join('')+'</tr>'+
          (!sub && item.parts?'<tr class="detail"'+(isOpen?'':' hidden')+'><td colspan="'+(heads.length+1)+'">'+table(item.parts,id==='players'?'aircraft':'missiles',true)+'</td></tr>':'');
      }).join('')+'</tbody></table></div>'+(!sub&&all.length>25?'<div class="pager"><button type="button" data-page="-1" '+(!page?'disabled':'')+'>上一页</button> '+(page+1)+' / '+Math.ceil(all.length/25)+' <button type="button" data-page="1" '+((page+1)*25>=all.length?'disabled':'')+'>下一页</button></div>':'');
  }

  function range(item,field,id,sub){
    if(!['wr','kill','hit','kd','pure'].includes(field)||item.n==null)return '';
    if(!(item.n>=THIN))return sub?'':'<small class="ci">样本不足</small>';
    const v=interval(item,field,matesOf(sub&&id==='aircraft'?'players':id));
    if(!v)return '';
    const show=x=>field==='kd'||field==='pure'?num(x,1):num(100*x,0);
    return '<small class="ci">'+show(v.lo)+'–'+show(v.hi)+(field==='kd'||field==='pure'?'':'%')+'</small>';
  }

  const surest=(rows,id)=>{const field=id==='missiles'?'kill':'kd',lo=x=>interval(x,field,matesOf(id)).lo,solid=rows.filter(x=>x.n>=THIN);return solid.length?solid.reduce((a,b)=>lo(b)>lo(a)?b:a):null;};

  // The leader, and whether the lead is real.
  function boardAnswer(r){
    const rows=r[board]||[];
    if(!rows.length)return ui.insightHtml({title:'没有符合条件的记录',body:'放宽赛制、权重或时间范围。',tone:'warn'});
    const showName=x=>esc(board==='aircraft'?craft(x.name)+(x.rank!=null?'（'+num(x.rank,1)+'）':''):board==='missiles'?weapon(x.name):x.name);
    if(['pvp','ai','launches'].includes(board)){
      const x=E.sorted(rows,'k',false)[0],same=rows.filter(y=>y.k===x.k).length,where='，'+esc(mapName(x.map))+'，'+esc(x.tournament);
      const said=ui.insightHtml(board==='launches'
        ?{title:'发射最多的一局打了 '+em(x.k)+' 枚导弹',body:esc(x.match)+where+'。个人最多的是 '+esc(x.name)+'，'+x.most+' 枚。'}
        :{title:'单局最多击落 '+em(x.k)+(board==='ai'?' 架 AI':' 名玩家')+(same>1?'，出现过 '+same+' 次':'，'+esc(x.name)),body:(same>1?'其中一次是 '+esc(x.name)+'，':'')+'驾驶 '+esc(craft(x.craft))+where+'。这是单局纪录，不代表平均水平。'});
      return board==='launches'?said:withArt(said,'unit',x.craft);
    }
    const [field,what,unit]=board==='missiles'?['kill','击毁率','次发射']:['kd','K/D','次出击'],solid=rows.filter(x=>x.n>=THIN);
    if(!solid.length)return ui.insightHtml({title:'每一项都不足 '+THIN+' 次，先不排名',body:'放宽赛制、权重或时间范围后再比较。',tone:'warn'});
    // The headline goes to the row we are surest about (highest lower bound), not to the luckiest small sample.
    const iv=x=>interval(x,field,matesOf(board)),say=n=>field==='kill'?percent(n):num(n);
    const all=E.sorted(solid,field,false),top=all[0],best=surest(rows,board),v=iv(best);
    const tie=all.filter(y=>y!==best&&iv(y).hi>=v.lo).length;
    const said=ui.insightHtml({title:'最稳的是 '+showName(best)+'，'+what+' '+em(say(best[field])),
      body:intNum(best.n)+' '+unit+'。'+
        (top!==best?(showName(top)+' 更高，').replace('） 更','）更')+say(top[field])+(top.n<best.n?'，但只有 '+intNum(top.n)+' '+unit:'，但起伏大')+'。':'')+
        (tie?'另有 '+tie+' 项可能一样好。':'明显高于其余各项。')});
    return board==='players'?said:withArt(said,board==='missiles'?'weapon':'unit',best.name);
  }

  function stats(r,expandedSet=null) {
    const minimum=board==='players'?'<label>至少出击<select data-q="minimum">'+options([1,3,5,10,25].map(x=>[x,x+' 次']),q.minimum)+'</select></label>':'';
    return '<div class="board-bar"><div class="seg" role="group" aria-label="榜单">'+Object.entries(boards).map(([id,name])=>pill('board',id,id===board,name)).join('')+'</div>'+
      '<div class="line tools">'+minimum+(['aircraft','players','missiles'].includes(board)?'<label class="check-pill"><input type="checkbox" data-q="split" '+(q.split?'checked':'')+'>按权重拆开</label>':'')+
      '<details class="col-picker"><summary>显示列</summary><div class="choices">'+Object.entries(cols[board]).filter(([k])=>k!=='name').map(([k,n])=>
        '<label><input data-field="'+k+'" type="checkbox" '+(hidden[board]?.has(k)?'':'checked')+'>'+n+'</label>').join('')+'</div></details></div></div>'+
      '<div class="stats-table-slot">'+table(r[board],board,false,expandedSet)+'</div>'+(board==='titles'?'<details class="method ui-fold"><summary>怎么算的</summary><p>同一个选手编号算一个人，改名、换队都不影响。冠军队里上过场的人各记 1 次。没有录像的赛事看报名名单，分不清谁上场的不计。积分赛第一名也算夺冠。</p></details>':kpis(r)+
      '<details class="method ui-fold"><summary>怎么算的</summary><p>共 '+intNum(r.pace.games)+' 局完整录像，'+intNum(r.pace.n)+' 人次。K/D 是击杀除以总死亡，纯对位只算死在对手手里的。小字是 95% 区间，区间重叠时名次写成范围。'+
      '队友胜负相同，所以飞机的胜率每队只算一次。导弹只算空空弹。'+(r.pending?
        '有 '+intNum(r.pending)+' 发旧录像查不到型号，按同版本、模式、机型和权重的发射比例分摊。':'')+
      '单局发射按房间最高权重筛选。</p></details>');
  }

  function currentCatalogList(){
    return E.catalog(data.tournaments,q,data.generated)
      .sort((a,b)=>Number(!!b.downloaded)-Number(!!a.downloaded)||Number(b.start<=data.generated)-Number(a.start<=data.generated));
  }

  // Re-rendering replaces the controls; put the focus back on the one that was used.
  function focusMark(){
    const el=document.activeElement;
    if(!el||!root.contains(el)||dialog.contains(el))return '';
    const key=['ss','sq','vs','squad','format','mode','days','board','view','sort','page','round','q','field','more'].find(k=>k in el.dataset);
    return key?'[data-'+key+(el.dataset[key]?'="'+CSS.escape(el.dataset[key])+'"':'')+']':'';
  }
  const ROWS='.event:not([hidden]), .squad, .stats-table-slot > .scroll > table > tbody > tr[data-key]';
  const rowKey=el=>el.dataset.event||el.dataset.squad||el.dataset.key;
  const viewOrder=['events','squads','bracket','teams','stats'];
  let place='',morphs=0;
  // Between the team list, a team and a comparison the team's name stays on screen: the row's name travels to the
  // title, and on the way back returns to its row. The answer and the tabs keep their place (tss.css, .is-morph).
  function morph(from){
    const rowName=id=>id&&body.querySelector('.squad[data-squad="'+CSS.escape(id)+'"] strong'),title=()=>headSlot.querySelector('h1');
    const near=el=>{const r=el?.getBoundingClientRect();return r&&r.bottom>0&&r.top<innerHeight?el:null;};
    const turn=++morphs,mark=el=>{root.querySelector('.is-traveller')?.classList.remove('is-traveller');el?.classList.add('is-traveller');};
    root.classList.add('is-morph');
    mark(from?title():near(rowName(teamId)));
    return {arrive:()=>mark(teamId?title():near(rowName(from))),done:()=>setTimeout(()=>{if(turn===morphs){mark(null);root.classList.remove('is-morph');}},600)};
  }
  async function render() {
    const mark=focusMark(),was=place;
    place=q.tournament+'|'+view+'|'+teamId+'|'+vsId;
    if(!was)await draw();
    else if(was===place)await ui.flip(()=>body,draw,{items:ROWS,key:rowKey});
    else{
      // Hand over to the new view at once (data still loading shows as its placeholder), never wait inside it.
      const [tid,old]=was.split('|'),dir=Number(tid)===q.tournament?Math.sign(viewOrder.indexOf(view)-viewOrder.indexOf(old)):0;
      const undo=was.split('|')[1]==='squads'&&view==='squads'&&squadData?morph(was.split('|')[2]):null;
      let drawn;
      await ui.transition(undo?async()=>{drawn=draw();await loadSquads();await null;undo.arrive();}:()=>{drawn=draw();},dir);
      undo?.done();
      await drawn;
    }
    if(mark&&(document.activeElement===document.body||!document.activeElement))root.querySelector(mark)?.focus({preventScroll:true});
  }
  async function draw() {
    const id=++serial;
    observer?.disconnect();
    const list=currentCatalogList(),t=selected();
    root.dataset.view=view;
    renderHead(list);
    renderFilters();
    renderSubnav();
    // Same event and view: keep the old sentence until the new one is ready. Otherwise hold its place.
    const place=q.tournament+view+teamId+vsId;
    if(view==='events'){
      setAnswer(catalogAnswer(list));
      if(!titleBook)loadTitles().then(()=>{if(id===serial&&view==='events')setAnswer(catalogAnswer(list));},()=>{});
    }
    else if(answerSlot.dataset.place!==place)setAnswer(ui.skeletonHtml(1,{height:view==='squads'?112:88,label:'正在载入结论'}));
    answerSlot.dataset.place=place;
    if(t)ui.remember(t.name+(t.format?' · '+t.format:'')+'，'+eventDate(t),'./tss.html?tid='+t.tournament_id,'TSS 赛事');

    try {
      if(view==='events') {
        body.innerHTML=catalog(list);
        filterCards();
        return;
      }
      if(view==='squads'){
        if(!squadData)body.innerHTML=ui.skeletonHtml(12,{height:56,label:'正在载入队伍'});
        await Promise.all([loadSquads(),teamId?loadTitles().catch(()=>null):null]);
        if(id!==serial)return;
        squadHead();renderSubnav();
        const me=teamId&&squadData.byId.get(teamId),other=me&&vsId&&squadData.byId.get(vsId);
        if(teamId&&!me){setAnswer(ui.insightHtml({title:'没有这支队伍',body:'链接里的队伍编号不在当前快照里。',tone:'warn'}));body.innerHTML='';return;}
        if(!me){setAnswer(squadAnswer());body.innerHTML=squadList();return;}
        if(other&&other!==me){setAnswer(duelAnswer(me,other));body.innerHTML=duel(me,other);return;}
        setAnswer(squadVerdict(me));body.innerHTML=squadPage(me);
        ui.remember(me.name+' · '+me.format+' 队伍','./tss.html?tab=squads&team='+me.id,'TSS 队伍');
        await squadGames(me,id,3);
        return;
      }
      body.innerHTML=ui.skeletonHtml(20,{height:48,label:'正在载入赛事数据'});
      if(view==='stats'&&board==='titles'){
        await loadTitles();
        if(id!==serial)return;
        const won=titleRows(t?[t]:list);
        liveQuery={titles:won.rows};
        page=Math.min(page,Math.max(0,Math.ceil(won.rows.length/25)-1));
        setAnswer(titlesAnswer(won));
        body.innerHTML=stats(liveQuery);
      } else if(view==='stats') {
        const targets=(t?[t]:list).filter(x=>x.archives);
        const loaded=[];
        for(let i=0;i<targets.length;i+=6) {
          loaded.push(...await Promise.all(targets.slice(i,i+6).map(event)));
          if(id!==serial)return;
        }
        liveQuery=E.query({...data,tournaments:loaded},q);
        const maxPage=Math.max(0,Math.ceil((liveQuery[board]?.length||0)/25)-1);
        if(page>maxPage)page=maxPage;
        setAnswer(boardAnswer(liveQuery));
        body.innerHTML=stats(liveQuery);
      } else if(t) {
        const item=await event(t);
        if(id!==serial)return;
        setAnswer(eventAnswer(item));
        body.innerHTML=view==='teams'?teams(item):bracket(item);
        if(view==='bracket')activateRails();
        else archiveLinks(item,id);
      } else {
        view='events';
        renderSubnav();
        body.innerHTML=catalog(list);
        filterCards();
      }
    } catch(error) {
      if(id===serial){setAnswer('');body.innerHTML='<div class="empty" role="alert">'+esc(error.message)+' <button type="button" data-retry>重试</button></div>';}
    }
  }

  function filterCards(move=false) {
    if(move)return ui.flip(()=>body,()=>{filterCards();},{items:ROWS,key:rowKey});
    const term=search.trim().toLowerCase();
    let shown=0,total=0;
    for(const m of body.querySelectorAll('.month')){
      const rows=[...m.querySelectorAll('.event')];
      let hit=0;
      for(const c of rows){c.hidden=!!term&&!c.dataset.name.includes(term);hit+=!c.hidden;}
      shown+=hit;total+=rows.length;
      m.hidden=!hit;
      m.querySelector('[data-month-count]').textContent=term?hit+' / '+rows.length+' 项':rows.length+' 项';
      // A search opens every month with a hit; clearing it restores what the reader had.
      if(term){m.dataset.was??=String(m.open);m.open=true;}
      else if(m.dataset.was){m.open=m.dataset.was==='true';delete m.dataset.was;}
    }
    const clearBtn=filtersSlot.querySelector('[data-clear-search]');
    if(clearBtn)clearBtn.hidden=!search;
    say.textContent=term?'找到 '+shown+' 项':'';
    const emptyEl=body.querySelector('.search-empty');
    if(emptyEl){
      emptyEl.hidden=!(term&&!shown&&total);
      emptyEl.textContent='没有找到“'+search.trim()+'”。试试冠军名、赛事名的一部分，或清掉赛制筛选。';
    }
  }

  // After moving to another event the reader starts at its title.
  function focusHead(){
    const h=headSlot.querySelector('h1');
    h.tabIndex=-1;h.focus({preventScroll:true});
  }

  function selectEvent(id) {
    q.tournament=+id;focusTeam='';showByes=false;round=null;page=0;view=q.tournament?'bracket':'events';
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
    if(view==='events'){
      body.innerHTML=catalog(list);
      filterCards();
    }else if(view==='stats'&&liveQuery){
      const expandedSet=new Set(
        [...body.querySelectorAll('tr[data-expand][data-open]')]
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
    for(const det of root.querySelectorAll('.col-picker[open],.more-menu[open]')){
      if(!det.contains(e.target))det.open=false;
    }
  });
  document.addEventListener('keydown',e=>{
    if(e.key==='Escape'&&!dialog.open){
      for(const det of root.querySelectorAll('.col-picker[open],.more-menu[open]')){
        det.open=false;
      }
    }
  });

  root.addEventListener('input',e=>{
    if(e.target.hasAttribute('data-sq')){
      squadQuery=e.target.value;squadShown=40;
      syncUrl(false);
      clearTimeout(squadTimer);squadTimer=setTimeout(()=>{if(view==='squads'&&!teamId&&squadData)ui.flip(()=>body,()=>{body.innerHTML=squadList();say.textContent='找到 '+squadHits().length+' 支队伍';},{items:ROWS,key:rowKey});},120);
      return;
    }
    if(e.target.hasAttribute('data-search')){
      search=e.target.value;
      filterCards(true);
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
        [...body.querySelectorAll('tr[data-expand][data-open]')]
          .map(tr=>tr.dataset.rowKey).filter(Boolean)
      );
      const slot=body.querySelector('.stats-table-slot');
      if(slot&&liveQuery)slot.innerHTML=table(liveQuery[board],board,false,expandedSet);
      return;
    }
    if('ss' in d){squadSort=el.value;squadShown=40;syncUrl(false);await render();return;}
    if('vs' in d){if(el.value){vsId=el.value;syncUrl(true,0);await render();window.scrollTo(0,0);}return;}
    if(!d.q)return;
    if(d.q==='focus')focusTeam=el.value;
    else if(d.q==='split')q.split=el.checked;
    else if(d.q==='unarchived')q.unarchived=el.checked;
    else if(d.q==='preset'){if(+el.value>=0)[q.lo,q.hi]=presets[+el.value]}
    else {
      q[d.q]=+el.value;
      if(q.lo>q.hi)q[d.q==='lo'?'hi':'lo']=+el.value;
    }
    scope();
    syncUrl(false);
    await render();
  });

  root.addEventListener('toggle',e=>{
    const m=e.target;
    if(m.classList?.contains('month')&&!search.trim())months.set(m.dataset.month,m.open);
  },true);

  root.addEventListener('keydown',e=>{
    if((e.key==='Enter'||e.key===' ') && e.target.matches('[data-series],tr[data-game]')){
      e.preventDefault();
      e.target.click();
    }
  });

  root.addEventListener('click',async e=>{
    if(e.target.closest?.('.tss-pilot'))return;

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
      const inp=filtersSlot.querySelector('[data-search]');
      if(inp){inp.value='';inp.focus();}
      filterCards(true);
      syncUrl(false);
      return;
    }

    const el=e.target.closest('button,[data-squad],[data-expand],[data-game],[data-series]');
    if(!el||!root.contains(el)||el.closest('.wtcb-bar'))return;
    const d=el.dataset;

    if('close' in d){dialog.close();return;}
    if(d.share){await openShare(el);return;}
    if('rosters' in d){
      const next=root.querySelector('.roster[hidden]');
      for(const card of root.querySelectorAll('.roster[hidden]'))card.hidden=false;
      el.remove();next?.querySelector('a,button')?.focus({preventScroll:true});
      return;
    }
    if('retry' in d){cache.clear();await render();return;}
    if('more' in d){
      moreOpen=!moreOpen;
      el.setAttribute('aria-expanded',String(moreOpen));
      filtersSlot.querySelector('#tssMore').hidden=!moreOpen;
      return;
    }
    if(d.how){await howFlown(el);return;}
    if('squadMore' in d){squadShown+=40;body.innerHTML=squadList();body.querySelectorAll('.squad')[squadShown-40]?.focus({preventScroll:true});return;}
    if('gamesMore' in d){const me=squadData.byId.get(teamId);el.disabled=true;await squadGames(me,serial,99);return;}
    if(d.squad!=null&&'squad' in d){
      if(dialog.open){modalHistoryPushed=false;closeQuietly=true;dialog.close();}
      q.tournament=0;view='squads';teamId=d.squad;vsId=d.rival||'';page=0;
      syncUrl(true,0);await render();window.scrollTo(0,0);focusHead();
      return;
    }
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
    if(d.expand!==undefined||'toggle' in d) {
      const row=el.closest('[data-expand]'),tr=row.nextElementSibling;
      if(!tr)return;
      tr.hidden=!tr.hidden;
      row.toggleAttribute('data-open',!tr.hidden);
      row.querySelector('[data-toggle]')?.setAttribute('aria-expanded',String(!tr.hidden));
      return;
    }

    let pushNav=false;
    if(d.event!=null){selectEvent(d.event);pushNav=true;}
    else if(d.view){if(view!==d.view||teamId){view=d.view;teamId=vsId='';page=0;pushNav=true;}else return;}
    else if(d.track){focusTeam=d.track;view='bracket';pushNav=true;}
    else if(d.round!=null)round=+d.round;
    else if(d.sort){
      const [k,field]=d.sort.split('|'),current=sort[k]||order(k.replace('sub-',''));
      sort[k]={field,asc:current.field===field?!current.asc:false};
      if(k.startsWith('sub-')){
        const parent=el.closest('.detail'),idx=+parent.previousElementSibling.dataset.expand,by=order(board);
        const item=orderRows(liveQuery[board],board,by)[page*25+idx];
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

    const shouldScrollTop=d.event!=null||d.track,pager=d.page;
    syncUrl(pushNav,shouldScrollTop?0:null);
    await render();
    if(shouldScrollTop){window.scrollTo(0,0);if(d.event!=null)focusHead();}
    else if(pager)root.querySelector('.board-bar')?.scrollIntoView({block:'start'});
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
  ui.enter([answerSlot.firstElementChild,...body.querySelectorAll('.month[open] .event, .match, .stats-table-slot tbody > tr')].filter(Boolean));
  if(initSt.sid||initSt.series){
    await openModalByRef(initSt.sid,initSt.series,true);
  }
}

global.TSSMount=mount;
const host=document.getElementById('tss');
if(host)mount(host).catch(e=>{
  host.dataset.state='error';
  host.textContent=e.message;
  global.KobeSiteChrome?.setStatus?.({state:'offline',text:'赛事数据载入异常'});
});
})(globalThis);
