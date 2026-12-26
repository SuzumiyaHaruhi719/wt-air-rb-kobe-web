// Pure TSS1 query. A series can have different team orders in every game.
(function(global){
'use strict';
const br=r=>Math.round((1+r/3)*10)/10;
const ratio=(n,d)=>d?n/d:n?Infinity:null;
const add=(map,key,init)=>{if(!map.has(key))map.set(key,init());return map.get(key)};
const range=(r,q)=>br(r)>=q.lo && br(r)<=q.hi;
const defaults={format:'all',mode:'RB',tournament:0,lo:1,hi:15.3,days:0,minimum:3,split:true,unarchived:false};
function qualifies(t,q) {
  return (!q.tournament || t.tournament_id===+q.tournament) && (q.format==='all'||q.format===t.format) &&
    (q.mode==='all'||q.mode===t.game_mode);
}
function hasVerifiedBr(t) {
  return Array.isArray(t.br_range) && t.br_range.length>=2 && Number(t.br_range[1])>0;
}
function isJetNamed(t) {
  return /\b(jet|jetstorm)\b/i.test(String(t?.name||''));
}
function catalog(events,filters,now) {
  const q={...defaults,...filters,tournament:0};
  const fullBr=q.lo<=1 && q.hi>=defaults.hi;
  return events.filter(t=>{
    if(!qualifies(t,q))return false;
    if(q.days && !(t.start<=now && Math.max(t.end,t.start)>=now-q.days*86400))return false;
    if(hasVerifiedBr(t))return t.br_range[0]<=q.hi && t.br_range[1]>=q.lo;
    if(fullBr)return true;
    if(!q.unarchived)return false;
    if(q.hi<8 && isJetNamed(t))return false;
    return true;
  });
}
function checkAam(rules) {
  if(!rules) throw Error('AAM rules missing');
  const allow=new RegExp(rules.allow),deny=new RegExp(rules.deny);
  return (id,craft)=>typeof id==='string' && /^[a-z0-9_]+$/.test(id) && allow.test(id) && !deny.test(id)
    && (!Object.hasOwn(rules.only,craft)||rules.only[craft].includes(id));
}
function summary(name,rank=null) {
  return {name,rank,n:0,k:0,d:0,dp:0,wins:0,losses:0,shots:0,evades:0,ms:0,teams:new Set(),parts:new Map()};
}
function accumulate(x,s,team) {
  x.n++;x.k+=s[4];x.d+=s[5];x.dp+=s[6];x.wins+=+(s[7]===1);x.losses+=+(s[7]===-1);
  x.shots+=s[8];x.evades+=s[9];x.ms+=s[10];if(team)x.teams.add(team);
}
function profile(x) {
  const {teams,parts,...base}=x;
  return {...base,team:[...teams].join(' / '),kd:ratio(x.k,x.d),pure:ratio(x.k,x.dp),kr:x.k/x.n,
    wr:ratio(x.wins,x.wins+x.losses),fire:x.shots/x.n,evade:x.evades/x.n,alive:x.ms/x.n/1000};
}
function missileRow(map,id,totals,weight,known) {
  const x=add(map,id,()=>({name:id,exact:0,sum:Array(9).fill(0)}));
  totals.forEach((v,i)=>x.sum[i]+=v*weight);
  if(known)x.exact+=totals[0]*weight;
}
// Rates use the unrounded cohort weights. Allocate each disjoint outcome
// within the aircraft, then sum the same cells for the overall leaderboard.
function counts(planes,totals) {
  for(const plane of planes.values()) {
    const rows=[...plane.parts.values()];
    for(let col=2;col>=0;col--) {
      const parts=rows.map(r=>{
        const x=Math.max(0,r.sum[col]-(col<2?r.sum[col+1]:0));
        const floor=Math.floor(x+1e-9);
        return {r,x,floor,fraction:Math.round((x-floor)*1e10)};
      });
      const count=Math.round(parts.reduce((s,x)=>s+x.x-x.floor,0));
      parts.sort((a,b)=>b.fraction-a.fraction||(a.r.name<b.r.name?-1:a.r.name>b.r.name?1:0));
      parts.forEach(({r,floor},i)=>{
        const total=totals.get(r.name);
        r.display??=[0,0,0];
        total.display??=[0,0,0];
        r.display[col]=floor+Number(i<count)+(r.display[col+1]||0);
        total.display[col]+=r.display[col];
      });
    }
  }
}
function missileTable(rows) {
  return [...rows.values()].map(({name,exact,sum,display,best=[]})=>{
    const [n,hits,kills,m,a,hm,h,travel,t]=sum;
    return {name,exact,n:display[0],hits:display[1],kills:display[2],mass:n,hitMass:hits,kill:kills/n,hit:hits/n,launchKm:a?m/a/1000:null,
      maxLaunchKm:best[0]?best[0].metres/1000:null,maxLaunchGame:best[0]||null,
      maxTravelKm:best[1]?best[1].metres/1000:null,maxTravelGame:best[1]||null,
      hitKm:h?hm/h/1000:null,travelKm:t?travel/t/1000:null,launchSamples:a,hitSamples:h,travelSamples:t};
  });
}
function sorted(rows,field='n',asc=false) {
  return rows.slice().sort((a,b)=>{
    const x=a[field], y=b[field];
    if(x==null||y==null)return +(x==null)- +(y==null);
    const delta=typeof x==='number'?(x===y?0:x-y):String(x).localeCompare(String(y),'zh-CN',{numeric:true});
    if(field==='k'&&a.most!=null&&b.most!=null&&delta===0)return 0;
    return (asc?delta:-delta)|| (b.n||0)-(a.n||0) || String(a.name).localeCompare(String(b.name));
  });
}
function query(data,filters={}) {
  const q={...defaults,...filters},now=filters.now??data.generated;
  if(!(q.lo>=1 && q.hi<=defaults.hi && q.lo<=q.hi))throw RangeError('BR range');
  const aam=checkAam(data.rules),planes=new Map(),players=new Map(),missiles=new Map();
  const known=new Map(),unassigned=[],seen=new Set(),records=[null,null],pvp=[],ai=[],matchRows=[];
  const pace={games:0,n:0,shots:0,evades:0,ms:0,duration:0};
  for(const t of data.tournaments) {
    if(!qualifies(t,q))continue;
    for(const s of t.series||[])for(const g of s.games) {
      const c=g.combat,sid=g.session_id_hex;
      if(!c || seen.has(sid) || c.ts>now || q.days && c.ts<now-86400*q.days)continue;
      const board=new Map(g.board.map(p=>[p.player_key,p])),selected=new Map(),context={t,s,g};
      const accepted=[];
      for(const [i,sig,id,options,...totals] of c.groups) {
        const seat=c.seats[i];
        if(!seat)continue;
        const ids=id?[id]:[...new Set(options)];
        const candidates=ids.filter(mid=>aam(mid,seat[2]));
        if(!candidates.length)continue;
        accepted.push({i,sig,id,candidates,totals});
      }
      const launches=new Map();
      for(const r of accepted)launches.set(r.i,(launches.get(r.i)||0)+r.totals[0]);
      const ceiling=c.rank??Math.max(...c.seats.map(s=>s[3]));
      if(range(ceiling,q) && launches.size) {
        const byTeam=[0,0];
        let most=-1,top,kills=0;
        c.seats.forEach((seat,i)=>{
          const shots=launches.get(i)||0;
          const p=board.get(seat[0]);
          if(p?.side) byTeam[p.side-1]+=shots;
          if(shots>most) {most=shots;top=seat;}
          kills+=seat[4];
        });
        matchRows.push({...context,k:[...launches.values()].reduce((x,y)=>x+y,0),
          kills,player_key:top[0],side1:byTeam[0],side2:byTeam[1],name:top[1],craft:top[2],most,rank:br(ceiling),
          duration:c.duration,date:c.ts,map:g.map||'',tournament:t.name,match:s.team_a+' vs '+s.team_b});
      }
      c.seats.forEach((raw,i)=>{
        if(!range(raw[3],q))return;
        const seat=raw.slice(),[key,name,craft,rank,k,d]=seat,p=board.get(key);
        seat[8]=launches.get(i)||0;
        const team=p?.team||'', label=q.split?craft+'@'+rank:craft;
        const plane=add(planes,label,()=>summary(craft,q.split?br(rank):null));
        const player=add(players,key,()=>({...summary(name),player_key:key}));
        accumulate(plane,seat);accumulate(player,seat,team);
        accumulate(add(player.parts,label,()=>summary(craft,q.split?br(rank):null)),seat);
        selected.set(i,plane);
        pace.n++;pace.shots+=seat[8];pace.evades+=seat[9];pace.ms+=seat[10];
        const base={...context,name,player_key:key,team,craft,rank:br(rank),d,score:p?.score||0,date:c.ts,
          tournament:t.name,map:g.map||'',match:s.team_a+' vs '+s.team_b};
        if(k>0)pvp.push({...base,k});
        if(p?.ai>0)ai.push({...base,k:p.ai});
      });
      if(!selected.size)continue;
      seen.add(sid);pace.games++;pace.duration+=c.duration;
      for(const r of accepted) {
        const seat=c.seats[r.i],plane=selected.get(r.i);
        if(!plane)continue;
        // Estimate mixtures within this filtered cohort using LAUNCH COUNTS
        // only. Split every numerator, distance sum and denominator together.
        const key=[c.era,t.game_mode,seat[2],seat[3],r.sig].join('|');
        if(r.id) {
          const counts=add(known,key,()=>new Map());
          counts.set(r.id,(counts.get(r.id)||0)+r.totals[0]);
          missileRow(missiles,r.id,r.totals,1,true);missileRow(plane.parts,r.id,r.totals,1,true);
        } else unassigned.push({...r,key,plane});
      }
      for(const [i,j,id,launch,travel] of c.records) {
        if(!selected.has(i)||!c.seats[j]||!aam(id,c.seats[i][2]))continue;
        [launch,travel].forEach((m,n)=>{
          if (!(m>0 && Number.isFinite(m))) return;
          const record={...context,metres:m,id,player:c.seats[i][1],victim:c.seats[j][1],craft:c.seats[i][2]};
          if (m>(records[n]?.metres||0)) records[n]=record;
          for (const map of [missiles,selected.get(i).parts]) {
            const row=map.get(id);
            if (!row) continue;
            const best=row.best??=[];
            if (m>(best[n]?.metres||0)) best[n]=record;
          }
        });
      }
    }
  }
  for(const r of unassigned) {
    const counts=known.get(r.key),weights=r.candidates.map(id=>(counts?.get(id)||0)+.5),sum=weights.reduce((a,b)=>a+b,0);
    r.candidates.forEach((id,i)=>{
      missileRow(missiles,id,r.totals,weights[i]/sum,false);
      missileRow(r.plane.parts,id,r.totals,weights[i]/sum,false);
    });
  }
  matchRows.sort((a,b)=>b.k-a.k||b.kills-a.kills||a.duration-b.duration||b.date-a.date||
    b.g.session_id_hex.localeCompare(a.g.session_id_hex));
  if (unassigned.length) counts(planes,missiles);
  else {
    for (const x of missiles.values()) x.display=x.sum;
    for (const p of planes.values()) for (const x of p.parts.values()) x.display=x.sum;
  }
  const pending=unassigned.reduce((n,r)=>n+r.totals[0],0);
  return {pending,aircraft:[...planes.values()].map(x=>({...profile(x),parts:missileTable(x.parts)})),
    missiles:missileTable(missiles),players:[...players.values()].filter(x=>x.n>=q.minimum)
      .map(x=>({...profile(x),parts:[...x.parts.values()].map(profile)})),pvp,ai,records,launches:matchRows.slice(0,15),
    pace:{...pace,launchGame:ratio(pace.shots,pace.games),launchSeat:ratio(pace.shots,pace.n),
      evadeGame:ratio(pace.evades,pace.games),evadeSeat:ratio(pace.evades,pace.n),
      durationGame:ratio(pace.duration/1000,pace.games),aliveGame:ratio(pace.ms/1000,pace.games),aliveSeat:ratio(pace.ms/1000,pace.n)}};
}
const api={query,sorted,br,defaults,catalog,checkAam};
if(typeof module!=='undefined')module.exports=api;
global.TSS=api;
})(globalThis);
