// Who is a TSS team? Decided by the people who actually flew, never by the team name or the sign-up sheet.
// Pure functions: the offline snapshot (hmm-lab-tss), the page and the tests all run this same file.
(function(global){
'use strict';
const SIZE={'1v1':1,'2v2':2,'4v4':4};
// How many core pilots a line-up must share with a team to be that team. With fewer it is another team.
const NEED={'1v1':1,'2v2':2,'4v4':3};
const CORE_SHARE=.5;   // core pilot: flew at least half of the team's games
const MAIN_SHARE=1/3;  // main pilot of one event entry: flew at least a third of that entry's games

// A pilot on the board who never took off has no launch record and no score. Signing up or loading in is not flying.
const flew=p=>p.fired!=null||p.score>0||p.air>0||p.deaths>0;
const noWinner=w=>/^(&nbsp;?|\s*)$/.test(w||'');

// 53-bit string hash, base 36. Only has to be stable and unlikely to collide among a few thousand teams.
function hash(text){
  let a=0xdeadbeef,b=0x41c6ce57;
  for(let i=0;i<text.length;i++){const c=text.charCodeAt(i);a=Math.imul(a^c,2654435761);b=Math.imul(b^c,1597334677);}
  a=Math.imul(a^(a>>>16),2246822507)^Math.imul(b^(b>>>13),3266489909);
  b=Math.imul(b^(b>>>16),2246822507)^Math.imul(a^(a>>>13),3266489909);
  return (4294967296*(2097151&b)+(a>>>0)).toString(36).padStart(11,'0');
}

// One entry = the people who flew together inside one event: sides that share a pilot belong to one entry.
// Names never decide this; the entry only shows the one it used most.
// events: [{tid, format, mode, series:[{team_a, team_b, games:[{board, start_time, winner, …}]}]}]
function entriesOf(events){
  const out=new Map(),parent=new Map(),names=new Map();
  const root=k=>{let p=parent.get(k)??k;while(p!==(parent.get(p)??p))p=parent.get(p);parent.set(k,p);return p;};
  const sides=ev=>(ev.series||[]).flatMap(s=>s.games||[]).filter(g=>g.board?.length&&g.start_time)
    .flatMap(g=>[1,2].map(side=>g.board.filter(p=>p.side===side&&flew(p)).map(p=>ev.tid+'|'+p.player_key)));
  for(const ev of events)for(const crew of sides(ev))for(const k of crew)parent.set(root(k),root(crew[0]));
  for(const ev of events)for(const s of ev.series||[])for(const g of s.games||[]){
    if(!g.board?.length||!g.start_time)continue;
    for(const side of [1,2]){
      const crew=g.board.filter(p=>p.side===side&&flew(p));
      if(!crew.length)continue;
      const name=crew[0].team,id=root(ev.tid+'|'+crew[0].player_key);
      let e=out.get(id);
      if(!e)out.set(id,e={tid:ev.tid,format:ev.format,mode:ev.mode,name,start:g.start_time,end:g.start_time,games:0,wins:0,losses:0,draws:0,flown:new Map(),nicks:new Map()});
      const used=names.get(id)||names.set(id,new Map()).get(id);
      used.set(name,(used.get(name)||0)+1);
      e.name=[...used].sort(byGames)[0][0];
      e.start=Math.min(e.start,g.start_time);e.end=Math.max(e.end,g.start_time);e.games++;
      if(g.winner===name)e.wins++;else if(noWinner(g.winner)||g.winner==='draw')e.draws++;else e.losses++;
      for(const p of crew){
        e.flown.set(p.player_key,(e.flown.get(p.player_key)||0)+1);
        const old=e.nicks.get(p.player_key);
        if(!old||old[1]<g.start_time)e.nicks.set(p.player_key,[p.nick,g.start_time]);
      }
    }
  }
  return [...out.values()].sort((a,b)=>a.start-b.start||a.tid-b.tid||(a.name<b.name?-1:1));
}

const byGames=(a,b)=>b[1]-a[1]||(a[0]<b[0]?-1:1);
function coreOf(flown,games,format,share=CORE_SHARE){
  const all=[...flown].sort(byGames),core=all.filter(([,n])=>n>=share*games);
  return (core.length>=SIZE[format]?core:all.slice(0,SIZE[format])).map(([k])=>k);
}
const mainOf=e=>[...e.flown].filter(([,n])=>n>=MAIN_SHARE*e.games).map(([k])=>k);
const common=(a,b)=>a.filter(k=>b.includes(k)).length;

function teamOf(entries,format,share){
  const t={format,entries:entries.slice().sort((a,b)=>a.start-b.start),events:new Set(entries.map(e=>e.tid)),flown:new Map(),games:0,wins:0,losses:0,draws:0};
  for(const e of t.entries){
    for(const k of ['games','wins','losses','draws'])t[k]+=e[k];
    for(const [k,n] of e.flown)t.flown.set(k,(t.flown.get(k)||0)+n);
  }
  t.start=t.entries[0].start;t.end=Math.max(...t.entries.map(e=>e.end));
  t.core=coreOf(t.flown,t.games,format,share);
  // The id comes from the core of the first event only, so later substitutes never change it.
  const first=t.entries[0];
  t.id=format[0]+hash(format+':'+coreOf(first.flown,first.games,format,share).sort().join(','));
  return t;
}

// 1. Entries join, in time order, the team whose core they share NEED pilots with. The core is taken over all of
//    the team's games, not from its last line-up, so a chain of single swaps (ABCD, ABCE, ABEF, …) breaks off.
// 2. Two teams whose final cores still share NEED pilots are one team (never when both flew in the same event).
// 3. An entry that no longer shares NEED pilots with the final core was only a bridge and becomes its own team.
function build(entries,opts={}){
  const need={...NEED,...opts.need},share=opts.coreShare??CORE_SHARE,loose=[],teams=[];
  for(const format of Object.keys(SIZE)){
    const min=need[format],list=new Set();
    const best=(keys,events,self)=>{
      let hit=null,top=0;
      for(const t of list){
        if(t===self)continue;
        const n=common(keys,t.core);
        if(n<min||n<top||n===top&&hit&&t.end<=hit.end)continue;
        if([...events].some(x=>t.events.has(x)))continue; // two entries of one event are two teams by definition
        hit=t;top=n;
      }
      return hit;
    };
    for(const e of entries)if(e.format===format){
      const main=mainOf(e);
      if(main.length<min){loose.push(e);continue;}
      const t=best(main,[e.tid]);
      if(t)list.delete(t);
      list.add(teamOf(t?[...t.entries,e]:[e],format,share));
    }
    for(let again=true;again;){
      again=false;
      for(const t of list){
        const other=best(t.core,t.events,t);
        if(!other)continue;
        list.delete(t);list.delete(other);
        list.add(teamOf([...other.entries,...t.entries],format,share));
        again=true;break;
      }
    }
    for(const t of [...list]){
      const bridge=t.entries.filter(e=>common([...e.flown.keys()],t.core)<min);
      if(!bridge.length||bridge.length===t.entries.length)continue;
      list.delete(t);
      list.add(teamOf(t.entries.filter(e=>!bridge.includes(e)),format,share));
      for(const e of bridge)list.add(teamOf([e],format,share));
    }
    teams.push(...list);
  }
  teams.sort((a,b)=>a.start-b.start||(a.id<b.id?-1:1));
  return {teams,loose};
}

// player_key → every nickname seen, oldest first: [[nick, first, last]]. Sign-up sheets count here: they only
// add names a pilot used, never membership of a team.
function nicknames(events){
  const seen=new Map();
  const note=(key,nick,at)=>{
    if(!key||!nick||!at)return;
    if(!seen.has(key))seen.set(key,new Map());
    const m=seen.get(key),x=m.get(nick);
    if(!x)m.set(nick,[at,at]);
    else{x[0]=Math.min(x[0],at);x[1]=Math.max(x[1],at);}
  };
  for(const ev of events){
    for(const s of ev.series||[])for(const g of s.games||[])for(const p of g.board||[])note(p.player_key,p.nick,g.start_time);
    for(const t of ev.teams||[])for(const p of t.players||[])note(p.player_key,p.nick,ev.start);
  }
  return new Map([...seen].map(([k,m])=>[k,[...m].map(([nick,[a,b]])=>[nick,a,b]).sort((x,y)=>x[2]-y[2]||x[1]-y[1])]));
}
const current=(nicks,key)=>nicks.get(key)?.at(-1)?.[0]||'未知选手';

// Name changes over time: consecutive events under one name become one line.
function nameLine(team){
  const out=[];
  for(const e of team.entries){
    const last=out.at(-1);
    if(last&&last.name===e.name){last.to=e.end;last.events++;last.games+=e.games;}
    else out.push({name:e.name,from:e.start,to:e.end,events:1,games:e.games});
  }
  return out;
}

// The latest team name. A solo entry is a person, so it shows the nickname. A team that never used a name
// twice across three or more events has no name of its own and shows its core pilots instead.
function displayName(team,nicks){
  const people=()=>team.core.slice(0,SIZE[team.format]).map(k=>current(nicks,k)).join(' + ');
  if(team.format==='1v1')return current(nicks,team.core[0]);
  const names=team.entries.map(e=>e.name);
  if(names.length>=3&&new Set(names).size===names.length)return people();
  return names.at(-1);
}

const fold=x=>String(x??'').normalize('NFKC').toLowerCase().trim();
// Rows of the snapshot: {name, names:[[name, from, to, events]], people:[[key, share, core, [nick, …old nicks]]]}
// Returns the rows that match, each with the old name or nickname that matched (null when a current name did).
function search(rows,text){
  const q=fold(text);
  if(!q)return rows.map(row=>({row,via:null}));
  const out=[];
  for(const row of rows){
    const now=[row.name,row.names.at(-1)[0],...row.people.map(p=>p[3][0])];
    if(now.some(x=>fold(x).includes(q))){out.push({row,via:null});continue;}
    const team=row.names.find(n=>fold(n[0]).includes(q));
    if(team){out.push({row,via:{kind:'team',name:team[0]}});continue;}
    const who=row.people.find(p=>p[3].some(x=>fold(x).includes(q)));
    if(who)out.push({row,via:{kind:'nick',name:who[3].find(x=>fold(x).includes(q)),now:who[3][0]}});
  }
  return out;
}

// Which known team flew this line-up? Same rule as build(), for games newer than the snapshot too.
function resolve(rows,format,keys){
  let best=null,score=0;
  for(const row of rows){
    if(row.format!==format)continue;
    const shared=row.people.filter(p=>p[2]&&keys.includes(p[0])).length;
    if(shared>=NEED[format]&&(shared>score||shared===score&&row.to>best.to)){best=row;score=shared;}
  }
  return best;
}

// Who won an event, as pilots. {keys, how}: 'flown' = took off for the champion; 'roster' = no recording, but the
// sign-up sheet holds exactly one crew; 'unclear' = no recording and more names than seats, so nobody is credited.
function winners(ev){
  if(!ev.champion)return null;
  const keys=new Set();
  for(const s of ev.series||[])for(const g of s.games||[])for(const p of g.board||[])if(p.team===ev.champion&&flew(p))keys.add(p.player_key);
  if(keys.size)return {keys:[...keys],how:'flown'};
  const sheet=(ev.teams||[]).filter(x=>x.real_name===ev.champion||x.team_name===ev.champion);
  const listed=sheet.length===1?sheet[0].players.map(p=>p.player_key).filter(Boolean):[];
  return listed.length===SIZE[ev.format]?{keys:listed,how:'roster'}:{keys:[],how:'unclear'};
}
// Championships per pilot. wins: [{t (the event), keys}] → rows, most first.
function titles(wins,nickOf){
  const rows=new Map();
  for(const {t,keys} of wins)for(const key of keys){
    let r=rows.get(key);
    if(!r)rows.set(key,r={player_key:key,name:nickOf(key),titles:0,f1:0,f2:0,f4:0,used:[],last:null});
    r.titles++;r['f'+t.format[0]]++;
    if(!r.used.includes(t.champion))r.used.push(t.champion);
    if(!r.last||t.start>r.last.start)r.last=t;
  }
  return [...rows.values()].sort((a,b)=>b.titles-a.titles||b.last.start-a.last.start||(a.player_key<b.player_key?-1:1));
}

// The snapshot file stores each pilot once and times as minutes after its first game.
function pack(snap){
  const at=new Map(),pilots=[],min=t=>Math.round((t-snap.from)/60);
  const teams=snap.teams.map(r=>[r.id,r.name,r.names.map(([n,a,b,e,g])=>[n,min(a),min(b),e,g]),r.people.map(([k,n,core,nicks])=>{
    if(!at.has(k)){at.set(k,pilots.length);pilots.push([k,...nicks]);}
    return [at.get(k),n,core];
  }).flat(),r.tids,r.wins,r.losses,r.draws,...(r.style?[r.style]:[])]);
  return {...snap,pilots,teams};
}
function unpack(file){
  const sec=m=>file.from+m*60;
  return {...file,teams:file.teams.map(([id,name,names,crew,tids,wins,losses,draws,style])=>{
    const people=[];
    for(let i=0;i<crew.length;i+=3){const [key,...nicks]=file.pilots[crew[i]];people.push([key,crew[i+1],crew[i+2],nicks]);}
    const line=names.map(([n,a,b,e,g])=>[n,sec(a),sec(b),e,g]);
    return {id,format:id[0]+'v'+id[0],name,names:line,people,tids,wins,losses,draws,games:wins+losses+draws,from:line[0][1],to:Math.max(...line.map(x=>x[2])),style:style||null};
  })};
}

const api={SIZE,NEED,CORE_SHARE,flew,hash,entriesOf,build,coreOf,nicknames,current,nameLine,displayName,search,resolve,fold,winners,titles,pack,unpack};
if(typeof module!=='undefined')module.exports=api;
global.TSSTeams=api;
})(globalThis);
