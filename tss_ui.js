// Embeddable. Scope all controls to the host and use only TSS1 input fields.
(function(global){
'use strict';
const E=global.TSS;
const esc=x=>String(x??'').replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
const fmt={all:'全部赛制','1v1':'1v1 单挑赛','2v2':'2v2 双人赛','4v4':'4v4 战队赛'};
const modes={RB:'RB 历史',AB:'AB 街机',SB:'SB 全真',all:'全部模式'};
const windows=[[1,'1天'],[7,'1周'],[30,'1月'],[0,'永久']];
const stages={Swiss:'瑞士轮',Group:'小组赛',Winner:'胜者组',Bracket:'淘汰赛',Loser:'败者组',LoserFinal:'败者组决赛',
  Final:'总决赛',GrandFinal:'总决赛',Semifinal:'半决赛',Bronze:'季军赛'};
const outcomes={advanced:'晋级淘汰赛',advance:'晋级',drop:'落入败者组',rematch:'再战',champion:'冠军',eliminated:'淘汰'};
const presets=[[1,15,'全部权重'],[13,15,'顶喷 Jetstorm 13.0–15.0'],[8,12.7,'喷气 8.0–12.7'],[1,7.7,'螺旋桨 1.0–7.7']];
const boards={aircraft:'飞机强度榜',missiles:'空对空导弹命中榜',players:'选手战神榜',pvp:'单局玩家击杀榜',ai:'单局对空 AI 击杀榜',launches:'导弹发射对局榜'};
const common={kd:'KD',pure:'纯对位 KD',kr:'KR',wr:'胜率',fire:'场均发射',evade:'场均规避',alive:'人均存活',n:'出击场次'};
const aircraft={name:'飞机',rank:'权重',...common};
const missiles={name:'空对空导弹',kill:'玩家击毁率',hit:'物理命中率',hitKm:'平均命中发射距离',launchKm:'平均发射距离',travelKm:'平均 Travel 路程',maxLaunchKm:'最远发射击杀',maxTravelKm:'最远 Travel 击杀',n:'总发射数',hits:'物理命中数',kills:'玩家击毁数'};
const hall={name:'选手',team:'战队',k:'玩家击杀',d:'死亡',craft:'飞机',rank:'权重',map:'地图',tournament:'赛事',match:'对阵',date:'比赛日期'};
const cols={aircraft,missiles,players:{name:'选手',team:'战队',...common},pvp:hall,ai:{...hall,k:'对空 AI'},
  launches:{k:'全场发射',side1:'队伍 1',side2:'队伍 2',kills:'对空玩家',name:'发射最多',craft:'机型',most:'个人发射',rank:'房间 BR',map:'地图',date:'比赛日期'}};
const num=(n,d=2)=>n==null?'—':n===Infinity?'∞':Number(n).toFixed(d);
const percent=n=>n==null?'—':num(n*100,1)+'%';
const time=v=>v==null?'—':Math.floor(Math.round(v)/60)+'分'+String(Math.round(v)%60).padStart(2,'0')+'秒';
const date=ts=>new Date(ts*1000).toISOString().slice(0,10);
const craft=x=>String(x||'—').replace(/^f_15ex$/,'F-15EX').replace(/^ef_2000/,'EF-2000').replace(/^rafale/,'Rafale').replace(/_/g,' ');
const label=(k,v)=>k==='rank'?num(v,1):['wr','kill','hit'].includes(k)?percent(v):k.endsWith('Km')?v==null?'—':num(v)+' km':
  k==='alive'?time(v):k==='date'?date(v):k==='craft'?craft(v):typeof v==='number'?num(v,Number.isInteger(v)?0:2):v||'—';
const options=(pairs,v)=>pairs.map(([key,name])=>'<option value="'+esc(key)+'" '+(String(v)===String(key)?'selected':'')+'>'+esc(name)+'</option>').join('');
const pill=(name,value,active,title)=>'<button data-'+name+'="'+esc(value)+'" aria-pressed="'+active+'">'+esc(title)+'</button>';
const badge=(text,cls='')=>'<span class="tag '+cls+'">'+esc(text)+'</span>';
const blank=text=>'<div class="empty">'+esc(text)+'</div>';
const hint=t=>(t.stages.includes('Swiss')?'瑞士轮':t.stages.includes('Group')?'小组赛':'')+
  (t.stages.some(x=>x==='Winner'||x==='Bracket')?(t.stages.some(x=>['Swiss','Group'].includes(x))?' + ':'')+
  (t.stages.includes('Loser')?'双败淘汰':'单败淘汰'):'') || (/swiss/i.test(t.type_tournament)?'瑞士轮':/double/i.test(t.type_tournament)?'双败淘汰':'单败淘汰');
const outcomeLabel=g=>!g.winner?'结果待定':g.winner==='draw'?'平局':g.winner+' 胜';
const link=g=>{
  const sid=g.session_id_hex;
  if(!/^[0-9a-f]{16}$/.test(sid))return '';
  const href=g.acmi||'';
  return href==='./acmi_zip/'+sid+'.zip.acmi' ||
    /^https:\/\/github\.com\/SuzumiyaHaruhi719\/wt-air-rb-kobe-web\/releases\/download\/tss-acmi-b\d{2,}\/[a-f0-9]{16}\.zip\.acmi$/.test(href) && href.endsWith('/'+sid+'.zip.acmi')
    ?'<a class="download" download href="'+esc(href)+'">↓ Tacview .zip.acmi</a>':badge('回放待归档');
};
async function loadJSON(path,hash,size) {
  const response=await fetch(path);
  if(!response.ok)throw Error('赛事数据暂不可用 · HTTP '+response.status);
  let raw=await response.arrayBuffer();
  // GitHub Pages can serve a gzip file as bytes or transparently decode it.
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
  const q={...E.defaults},hidden={},sort={},cache=new Map(),details=new Map();
  let view='events',board='aircraft',page=0,liveQuery,serial=0,round=0,focusTeam='',search='',showByes=false;
  const selected=()=>data.tournaments.find(t=>t.tournament_id===q.tournament);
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
  function top(list) {
    const selectedPreset=presets.findIndex(([a,b])=>a===q.lo&&b===q.hi);
    const r=Array.from({length:43},(_,i)=>E.br(i)).map(n=>[n,n.toFixed(1)]);
    const leagues=[[0,'全部赛事'],...list.map(x=>[x.tournament_id,x.tournament_date_utc+' · '+x.name+' · '+x.format])];
    const t=selected();
    return '<header><div class="brand"><svg viewBox="0 0 48 48" aria-hidden="true"><path fill="currentColor" d="M24 2 46 39 25 30 24 45 23 30 2 39Z"/><path fill="#11222e" d="M24 12 32 30 24 25 16 30Z"/></svg><div><strong>TSS</strong><small>AIR TOURNAMENTS</small></div></div>'+
      '<nav class="site-links" aria-label="其他页面"><a href="./">分房分析</a><a href="./#combat">强度排行榜</a><a href="./tactical.html">战术地图</a></nav>'+
      '<span class="snapshot">数据快照 · '+new Date(data.generated*1000).toISOString().slice(0,16).replace('T',' ')+' UTC</span></header>'+
      '<div class="heading"><div><small>WAR THUNDER　/　赛事档案</small><h1>'+esc(t?t.name:'空战锦标赛')+'</h1></div>'+
      (t?'<button data-event="0">← 返回赛事目录</button>':'<span class="scope">'+list.length+' 项赛事　·　'+list.reduce((n,x)=>n+x.downloaded,0)+' 场回放</span>')+'</div>'+
      '<section class="filters"><div class="line"><div class="seg">'+categories()+'</div><div class="seg">'+modeBar()+'</div><div class="seg">'+timeBar()+'</div></div>'+
      '<div class="line"><label class="selector">具体赛事<select data-q="tournament">'+options(leagues,q.tournament)+'</select></label>'+
      '<label>最低权重<select data-q="lo">'+options(r,q.lo)+'</select></label><span>—</span><label>最高权重<select data-q="hi">'+options(r,q.hi)+'</select></label>'+
      '<label>快速选择<select data-q="preset">'+options([[-1,'自定义'],...presets.map((p,i)=>[i,p[2]])],selectedPreset)+'</select></label></div></section>'+
      (t?'<p class="facts">'+badge(t.format)+badge(t.game_mode)+' '+esc(t.tournament_date_utc)+'　·　'+esc(hint(t))+'　·　'+t.starting_teams+' 支参赛队　·　'+t.downloaded+' 场已归档'+(t.champion?'　🏆 '+esc(t.champion)+(t.champion_source==='standings'?'（积分排名）':''):'')+'</p>':'')+
      '<nav>'+Object.entries(t?{teams:'参赛战队与选手 Roster',bracket:'赛程对阵',stats:'赛事数据榜单'}:{events:'赛事目录',stats:'赛事数据榜单'}).map(([v,n])=>pill('view',v,view===v,n)).join('')+'</nav>';
  }
  function catalog(list) {
    return '<div class="heading"><h2>全部赛事 <em>'+list.length+'</em></h2><input aria-label="搜索赛事" placeholder="搜索赛事名称或 TID" data-search value="'+esc(search)+'"></div>'+
      '<div class="cards">'+list.map(t=>'<button class="event" data-event="'+t.tournament_id+'" data-name="'+esc(t.name.toLowerCase()+' '+t.tournament_id)+'">'+
      '<span class="line">'+badge(t.format,'mint')+badge(t.game_mode)+'<span class="muted">'+esc(t.tournament_date_utc)+'</span></span>'+
      '<strong>'+esc(t.name)+'</strong><span class="muted">'+esc(hint(t))+'　'+esc(t.best_of.join(' / '))+'</span>'+
      '<span class="metrics"><span>'+(t.refreshed?t.registered_teams+' 支注册队':'待采集')+'</span><span>回放 '+t.downloaded+' / '+t.games+'</span><b>↗</b></span></button>').join('')+'</div>'+
      (!list.length?blank('该筛选范围内暂无赛事'):'')+'<p class="muted">回放数按已归档 / 有回放编号的对局统计。尚无权重记录的赛事保留在目录中。</p>';
  }
  function teams(t) {
    if(!t.teams.length)return blank('报名信息尚未公布或仍在采集');
    return '<div class="heading"><h2>参赛阵容 <em>'+t.teams.length+'</em></h2><span class="muted">系列赛胜负不计轮空 · 场次按已归档回放统计</span></div>'+
      '<div class="cards">'+[...t.teams].sort((a,b)=>b.wins-a.wins||b.games_played-a.games_played).map(team=>
      '<article class="roster"><div class="line"><strong>'+esc(team.real_name)+'</strong>'+badge(team.wins+' 胜 '+team.losses+' 负','mint')+'</div>'+
      '<p>'+team.games_played+' 场出战　'+esc(team.confirmed?'已确认':'已注册')+'</p>'+
      team.players.map(p=>'<div class="person"><div><b>'+esc(p.nick)+'</b> '+badge(p.role==='captain'?'队长':p.reserve||p.role==='reserve'?'替补':p.role==='observed'?'回放选手':'队员')+' <small>'+p.games_played+' 场</small></div>'+
      '<span>'+esc(p.aircraft.map(craft).join(' / ')||'尚无出战记录')+'</span></div>').join('')+
      '<button data-track="'+esc(team.real_name)+'">查看晋级路线 →</button></article>').join('')+'</div>';
  }
  function match(s,qualifiers) {
    const featured=focusTeam && [s.team_a,s.team_b].includes(focusTeam);
    const side=k=>{
      const n=s['team_'+k],qualified=qualifiers instanceof Map?qualifiers.get(n):null;
      const next=s.next?.[k]||(qualified&&qualified!=='pending'?{kind:qualified}:null),won=!!n&&n===s.series_winner;
      return '<div class="side '+(won?'won':'')+'" data-team="'+esc(n)+'"><span>'+esc(n||(!s.series_winner?'待定':'轮空'))+'</span>'+
        (next?.to?'<button data-goto="'+esc(next.to)+'">'+esc(outcomes[next.kind])+(next.kind==='drop'?' ↘':' ↗')+'</button>':next?'<small>'+esc(outcomes[next.kind])+'</small>':'')+
        '<b>'+s['score_'+k]+'</b></div>';
    };
    return '<article class="match '+(featured?'featured':focusTeam?'dim':'')+'" tabindex="0" role="button" '+(isByeOrEmpty(s)?'data-bye ':'')+'data-series="'+esc(s.series_id)+'">'+
      '<div class="match-id"><span>'+esc(s.bo)+(String(s.bo_source).startsWith('observed')?' · 推断':'')+(s.games.length>1&&s.game_order!=='start_time'?' · 顺序待核':'')+'</span><span>M'+s.match_id+'</span></div>'+
      side('a')+side('b')+'<div class="strip">'+s.games.map(g=>'<button data-game="'+g.session_id_hex+'" class="'+(g.winner===s.team_b?'bwin':'awin')+'">G'+g.game_index+' · '+
      esc(outcomeLabel(g))+' · '+esc(g.map||'地图待归档')+'</button>').join('')+
      (!s.games.length?'<small>'+(s.team_a&&s.team_b?'无回放编号':'轮空或待定')+'</small>':'')+'</div></article>';
  }
  const isByeOrEmpty=s=>!s.games.length&&(!s.team_a||!s.team_b);
  const inFocus=s=>focusTeam&&[s.team_a,s.team_b].includes(focusTeam);
  function tree(t) {
    const all=t.series.filter(s=>!['Swiss','Group'].includes(s.stage));
    if(!all.length)return '';
    const lower=s=>s.stage==='Loser'||s.stage==='LoserFinal';
    const finals=s=>s.stage==='Final'||s.stage==='GrandFinal';
    const double=all.some(lower);
    const byes=all.filter(isByeOrEmpty).length;
    const list=all.filter(s=>showByes||!isByeOrEmpty(s)||inFocus(s));
    const order=['Winner','Bracket','WinnerFinal','Loser','LoserFinal','Semifinal','Bronze','Final','GrandFinal'];
    list.sort((a,b)=>order.indexOf(a.stage)-order.indexOf(b.stage)||a.round-b.round||a.pair-b.pair);
    const upper=list.filter(s=>!lower(s)),loser=list.filter(lower),final=upper.find(finals);
    const upperLast=upper.filter(s=>['Winner','Bracket','WinnerFinal'].includes(s.stage)).at(-1);
    const lowerWinner=upper.filter(s=>s.stage==='Semifinal').at(-1)?.series_winner||loser.at(-1)?.series_winner;
    const finalist=final&&[final.team_a,final.team_b].includes(lowerWinner)?lowerWinner:
      upperLast?.series_winner&&final?[final.team_a,final.team_b].find(n=>n&&n!==upperLast.series_winner):null;
    function label(s) {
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
        return '<section class="round" data-stage="'+esc(s.stage)+'"><h4>'+esc(label(s))+
          '<small>'+group.length+' 组</small></h4><div class="pairs">'+group.map(x=>match(x)).join('')+'</div></section>';
      });
      return '<section class="rail" data-rail="'+id+'"><div class="rail-head"><h3>'+title+
        '</h3><div class="rail-controls"><button data-pan="-1" aria-label="上一轮" disabled>←</button>'+
        '<button data-pan="1" aria-label="下一轮">→</button></div></div>'+
        '<div class="rail-scroll" tabindex="0" role="region" aria-label="'+title+'"><div class="rounds">'+
        columns.join('')+terminal+'</div></div></section>';
    }
    const champion=t.champion?'<section class="round terminal"><h4>冠军</h4><div class="champion">🏆 <strong>'+
      esc(t.champion)+'</strong></div></section>':'';
    const onward=final&&finalist?'<section class="round terminal"><h4>晋级总决赛</h4><button class="advance-final" data-goto="'+
      esc(final.series_id)+'"><strong>'+esc(finalist)+'</strong> →</button></section>':'';
    const jump=(s,name)=>s?'<button data-goto="'+esc(s.series_id)+'">'+name+'</button>':'';
    return '<div class="tree"><div class="heading"><h2>淘汰赛对阵</h2><div class="line jumps">'+
      jump(upper[0],'主线')+jump(loser[0],'败者组')+jump(final,'总决赛')+
      (byes?'<button data-toggle-byes aria-pressed="'+showByes+'">'+(showByes?'隐藏':'显示')+'轮空/空位 ('+byes+')</button>':'')+
      '</div></div>'+track('main',double?'主线 · 胜者组 → 总决赛 → 冠军':'淘汰赛 → 总决赛 → 冠军',upper,champion)+
      track('lower','败者组晋级线',loser,onward)+'</div>';
  }
  function syncRail(scroller) {
    const rail=scroller.closest('.rail');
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
    for(const match of root.querySelectorAll('.tree .match')) {
      match.classList.toggle('traced',!!team&&!!match.querySelector('.traced'));
    }
  }
  root.addEventListener('pointerover',e=>{if(e.target.closest('.tree .match'))illuminate(e.target)});
  root.addEventListener('pointerout',e=>{if(e.target.closest('.tree .match')&&!e.relatedTarget?.closest?.('.tree .match'))illuminate(null)});

  function bracket(t) {
    if(!t.series.length)return blank('赛程尚未公布或仍在采集');
    const st=t.standings;
    let html='<div class="heading"><h2>'+t.starting_teams+' 支参赛队 → '+(t.champion?'🏆 '+esc(t.champion)+(t.champion_source==='standings'?'（积分排名）':''):'赛事进程')+'</h2><label>追踪战队<select data-q="focus">'+
      options([['','全部战队'],...t.teams.map(x=>[x.real_name,x.real_name])],focusTeam)+'</select></label></div>';
    const projection=focusTeam || t.champion;
    if(projection){
      const run=t.series.filter(s=>[s.team_a,s.team_b].includes(projection));
      if(run.length)html+='<div class="trail-title">'+esc(projection)+' · '+(focusTeam?'晋级路线':'夺冠路线')+'</div><div class="trail">'+run.map(s=>{
        const won=s.series_winner===projection,opponent=s.team_a===projection?s.team_b:s.team_a;
        const status=!opponent?'轮空':!s.series_winner?(s.games.some(g=>g.winner==='draw')?'平':'待定'):won?'胜':'负';
        return '<button class="'+(won?'success':'')+'" data-inspect="'+esc(s.series_id)+'"><small>'+
          esc(stages[s.stage]||s.stage)+' R'+s.round+' · '+esc(s.bo)+'</small><b>'+status+'　'+
          (s.team_a===projection?s.score_a+' : '+s.score_b:s.score_b+' : '+s.score_a)+'</b><span>'+esc(opponent||'—')+'</span></button>';
      }).join('')+'</div>';
    }
    if(st.length) {
      const entry=st[round]||st[0],final=st.filter(x=>x.stage===entry.stage&&x.group===entry.group).at(-1);
      const quali=new Map(final.teams.map(x=>[x.team,x.qualification]));
      html+='<h2>'+esc(stages[entry.stage])+' · 累计战绩</h2><div class="seg wrap">'+st.map((r,i)=>pill('round',i,i===round,
        (r.stage==='Group'?'小组 '+String.fromCharCode(64+r.group)+' ':'瑞士轮 ')+'R'+r.round)).join('')+'</div>'+
        '<div class="standings"><table><thead><tr><th>战队</th><th>胜</th><th>负</th><th>平</th><th>积分</th><th>晋级</th></tr></thead><tbody>'+
        entry.teams.map(x=>'<tr><td>'+esc(x.team)+'</td><td>'+x.wins+'</td><td>'+x.losses+'</td><td>'+x.draws+'</td><td>'+(x.points??'—')+'</td><td>'+
        ({advanced:'晋级淘汰赛',eliminated:'淘汰'}[quali.get(x.team)]||'—')+'</td></tr>').join('')+'</tbody></table><div class="swiss">'+
        t.series.filter(s=>s.stage===entry.stage&&s.round===entry.round&&(s.group||1)===entry.group).map(s=>match(s,quali)).join('')+'</div></div>';
    }
    return html+tree(t);
  }

  function drawer({t,s,g}) {
    const dialog=root.querySelector('dialog');
    const games=s.games,one=g||games[0];
    dialog.innerHTML='<button class="close" aria-label="关闭" data-close>×</button><small>'+esc(t.name)+'　·　'+esc(stages[s.stage]||s.stage)+' R'+s.round+'　·　'+esc(s.bo)+'</small>'+
      '<h2>'+esc(s.team_a||'待定')+'　'+s.score_a+' : '+s.score_b+'　'+esc(s.team_b||'待定')+'</h2><div class="seg wrap">'+
      games.map(x=>pill('game',x.session_id_hex,x===one,'G'+x.game_index+' · '+outcomeLabel(x)+' · '+(x.map||'地图待归档'))).join('')+'</div>'+
      (!one?blank('本场没有可用回放'):('<div class="heading"><h3>G'+one.game_index+' · '+esc(one.map||'地图待归档')+'　'+esc(outcomeLabel(one))+'</h3>'+link(one)+'</div>'+
      (one.board.length?'<div class="scroll"><table><thead><tr><th>战队 / 选手</th><th>出战飞机</th><th>BR</th><th>对空</th><th>对地</th><th>对空 AI</th><th>对海</th><th>死亡</th><th>发射</th><th>规避</th></tr></thead><tbody>'+
        one.board.slice().sort((a,b)=>a.side-b.side||b.air-a.air).map(p=>'<tr><td>'+badge(p.team||'队伍 '+p.side,p.side===1?'mint':'blue')+' '+esc(p.nick)+'</td><td>'+
        esc((p.flown||[p.aircraft]).map(craft).join(' / '))+'</td><td>'+num(p.br,1)+'</td>'+['air','ground','ai','sea','deaths','fired','evaded'].map(k=>'<td>'+esc(p[k]??'—')+'</td>').join('')+'</tr>').join('')+
        '</tbody></table></div>':blank('该场回放尚未归档'))+
        '<p class="muted">'+esc(one.session_id_hex)+'　'+(!one.combat&&one.board.length?'仅回放尾部战绩 · 不计入轨迹榜单':'')+'</p>'));
    if(!dialog.open)dialog.showModal();
  }
  function kpis(result) {
    const p=result.pace;
    const card=(title,v,sub)=>'<article class="kpi"><small>'+title+'</small><strong>'+v+'</strong><span>'+sub+'</span></article>';
    return '<div class="kpis">'+result.records.map((r,i)=>'<button class="kpi record" '+(r?'data-game="'+r.g.session_id_hex+'"':'disabled')+'><small>'+
      (i?'最远导弹 Travel 路程击杀':'最远发射距离击杀')+'</small><strong>'+(r?num(r.metres/1000)+' km':'—')+'</strong><span>'+
      (r?esc(r.player)+' · '+esc(r.id):'暂无可验证击杀')+'</span></button>').join('')+
      card('场均发射',num(p.launchGame,1),'人均 '+num(p.launchSeat,1)+' 枚')+
      card('场均规避',num(p.evadeGame,1),'人均 '+num(p.evadeSeat,1)+' 次')+
      card('场均存活总时长',time(p.aliveGame),'人均 '+time(p.aliveSeat)+' · 对局 '+time(p.durationGame))+'</div>';
  }
  const order=(id)=>sort[id]||{field:['pvp','ai','launches'].includes(id)?'k':id==='missiles'?'kill':'kd',asc:false};
  function cell(item,key) {
    const text=esc(label(key,item[key]));
    const record=key==='maxLaunchKm'?item.maxLaunchGame:key==='maxTravelKm'?item.maxTravelGame:null;
    if (!record) return text;
    const title=esc(record.player+' · '+craft(record.craft)+' → '+record.victim+' · '+(record.g.map||record.t.name));
    return '<button class="type-record" data-game="'+esc(record.g.session_id_hex)+'" title="'+title+
      '" aria-label="'+esc(missiles[key])+' '+text+' · '+title+' · 当局战绩表">'+text+'</button>';
  }
  function table(rows,id,sub=false) {
    const names=cols[id],key=(sub?'sub-':'')+id,by=sort[key]||order(id);
    const heads=Object.keys(names).filter(x=>sub||!hidden[id]?.has(x));
    const all=E.sorted(rows,by.field,by.asc),portion=sub?all:all.slice(page*25,(page+1)*25);
    if(!all.length)return blank(sub?'没有可验证的空对空导弹发射或出战记录':'没有符合条件的记录，可调整筛选条件');
    return '<div class="scroll"><table><thead><tr>'+heads.map(x=>'<th><button data-sort="'+key+'|'+x+'">'+names[x]+(by.field===x?(by.asc?' ↑':' ↓'):'')+'</button></th>').join('')+'</tr></thead><tbody>'+
      portion.map((item,i)=>{
        const act=sub?'':item.g?' data-game="'+item.g.session_id_hex+'" tabindex="0"':item.parts?' data-expand="'+i+'" tabindex="0" aria-expanded="false"':'';
        const name=id==='aircraft'?craft(item.name):item.name;
        return '<tr'+act+'>'+heads.map(x=>'<td>'+(x==='name'?(item.parts&&!sub?'▸ ':'')+esc(name):x==='team'?badge(item[x]||'—','blue'):cell(item,x))+'</td>').join('')+'</tr>'+
          (!sub && item.parts?'<tr class="detail" hidden><td colspan="'+heads.length+'">'+table(item.parts,id==='players'?'aircraft':'missiles',true)+'</td></tr>':'');
      }).join('')+'</tbody></table></div>'+(!sub&&all.length>25?'<div class="pager"><button data-page="-1" '+(!page?'disabled':'')+'>上一页</button> '+(page+1)+' / '+Math.ceil(all.length/25)+' <button data-page="1" '+((page+1)*25>=all.length?'disabled':'')+'>下一页</button></div>':'');
  }
  function stats(r) {
    const minimum=board==='players'?'<label>最低出击<select data-q="minimum">'+options([1,3,5,10,25].map(x=>[x,'≥ '+x+' 场']),q.minimum)+'</select></label>':'';
    return '<div class="heading"><h2>'+esc(selected()?.name||'综合榜单')+'</h2><span class="muted">'+r.pace.games+' 场可验证回放 · '+r.pace.n+' 人次</span></div>'+kpis(r)+
      '<div class="seg wrap tabs">'+Object.entries(boards).map(([id,name])=>pill('board',id,id===board,name)).join('')+'</div>'+
      '<div class="line tools">'+minimum+'<label><input type="checkbox" data-q="split" '+(q.split?'checked':'')+'>按动态权重拆分</label>'+
      '<details><summary>筛选表头</summary><div class="choices">'+Object.entries(cols[board]).filter(([k])=>k!=='name').map(([k,n])=>
        '<label><input data-field="'+k+'" type="checkbox" '+(hidden[board]?.has(k)?'':'checked')+'>'+n+'</label>').join('')+'</div></details></div>'+
      table(r[board],board)+'<p class="muted">KD = 玩家击杀 / 总死亡，纯对位 KD 只计对手造成的死亡。无死亡且有击杀时显示 ∞。'+
      '导弹只统计空空弹。'+(r.pending?
        '其中 '+r.pending+' 发旧录像待核实型号，命中和未命中均保留，按同版本、模式、机型、权重和信号的发射数分配。':
        r.pace.shots?'当前筛选范围内的发射均有唯一型号。':'')+
      '导弹发射对局榜按房间最高权重筛选。距离按各自有效样本计算。</p>';
  }
  let observer;
  async function render() {
    const id=++serial;
    observer?.disconnect();
    const list=E.catalog(data.tournaments,q,data.generated).sort((a,b)=>Number(!!b.downloaded)-Number(!!a.downloaded)||Number(b.start<=data.generated)-Number(a.start<=data.generated)),t=selected();
    root.innerHTML=top(list)+'<section class="body"></section><dialog></dialog>';
    const body=root.querySelector('.body');
    try {
      if(view==='events') {
        body.innerHTML=catalog(list);
        filterCards();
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
        body.innerHTML=stats(liveQuery);
      } else {
        const item=await event(t);
        if(id!==serial)return;
        body.innerHTML=view==='teams'?teams(item):bracket(item);
        if(view==='bracket')activateRails();
      }
    } catch(error) {
      if(id===serial)body.innerHTML=blank(error.message);
    }
  }
  function filterCards() {
    for(const c of root.querySelectorAll('.event'))c.hidden=!c.dataset.name.includes(search.trim().toLowerCase());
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
  root.addEventListener('input',e=>{if(e.target.hasAttribute('data-search')){search=e.target.value;filterCards()}});
  root.addEventListener('change',e=>{
    const el=e.target,d=el.dataset;
    if(d.field){
      const set=hidden[board]??=new Set();
      el.checked?set.delete(d.field):set.add(d.field);
      root.querySelector('.body').innerHTML=stats(liveQuery);
      root.querySelector('details').open=true;
      return;
    }
    if(!d.q)return;
    if(d.q==='tournament')selectEvent(el.value);
    else if(d.q==='focus')focusTeam=el.value;
    else if(d.q==='split')q.split=el.checked;
    else if(d.q==='preset'){if(+el.value>=0)[q.lo,q.hi]=presets[+el.value]}
    else {
      q[d.q]=+el.value;
      if(q.lo>q.hi)q[d.q==='lo'?'hi':'lo']=+el.value;
    }
    scope();render();
  });
  root.addEventListener('keydown',e=>{
    if(e.key==='Enter' && e.target.matches('[data-series],[data-expand],tr[data-game]'))e.target.click();
  });
  root.addEventListener('click',async e=>{
    const el=e.target.closest('button,[data-expand],[data-game],[data-series]');
    if(!el||!root.contains(el))return;
    const d=el.dataset;
    if('close' in d){root.querySelector('dialog').close();return}
    if(d.game){const item=details.get(d.game);if(item)drawer(item);return}
    if(d.series||d.inspect){
      const t=await event(selected()),s=t.series.find(x=>x.series_id===(d.series||d.inspect));
      if(s)drawer({t,s});return;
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
      await render();
      const toggle=root.querySelector('[data-toggle-byes]');
      if(toggle){toggle.focus({preventScroll:true});window.scrollBy(0,toggle.getBoundingClientRect().top-before)}
      return;
    }
    if(d.goto){
      const find=()=>[...root.querySelectorAll('.match')].find(n=>n.dataset.series===d.goto);
      let dest=find();
      if(!dest&&!showByes){showByes=true;await render();dest=find()}
      if(dest){
        dest.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth',block:'nearest',inline:'center'});
        dest.focus({preventScroll:true});
      }
      return;
    }
    if(d.expand!==undefined) {
      const tr=el.nextElementSibling;tr.hidden=!tr.hidden;
      el.setAttribute('aria-expanded',String(!tr.hidden));return;
    }
    if(d.event!=null)selectEvent(d.event);
    else if(d.view){view=d.view;page=0}
    else if(d.track){focusTeam=d.track;view='bracket'}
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
    else if(d.board){board=d.board;page=0}
    else if(d.format||d.mode||d.days){
      if(d.format)q.format=d.format;
      if(d.mode)q.mode=d.mode;
      if(d.days)q.days=+d.days;
      scope();
    } else return;
    await render();
    if(d.event!=null||d.track)root.scrollIntoView({block:'start'});
  });
  await render();
}
global.TSSMount=mount;
const host=document.getElementById('tss');
if(host)mount(host).catch(e=>{host.textContent=e.message});
})(globalThis);
