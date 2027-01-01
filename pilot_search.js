const decoder = new TextDecoder('utf-8', {fatal:true});
export const text = raw => decoder.decode(raw);
export const escapeHTML = x => String(x??'').replace(/[&<>"']/g, s=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[s]));
export const keyLink = key => './pilot.html?key='+encodeURIComponent(key);
export const clanLink = tag => './pilot.html?clan='+encodeURIComponent(tag);
export const replay = s => /^[a-f0-9]{16}$/i.test(String(s??'').trim());

export function extractSid(s) {
  const raw = String(s ?? '').trim();
  if (!raw) return '';
  const urlMatch = raw.match(
    /^(?:https?:\/\/)?(?:www\.)?warthunder\.com\/(?:[a-z]{2,3}(?:-[a-z]{2})?\/)?tournament\/replay\/(?:type\/)?#?([a-f0-9]{16})(?:[/?#].*)?$/i
  );
  if (urlMatch) return urlMatch[1].toLowerCase();
  const fileUrlMatch = raw.match(
    /^(?:https?:\/\/[^\s?#]+\/)?([a-f0-9]{16})\.(?:wtcb|zip\.acmi|acmi|wrpl)(?:[?#].*)?$/i
  );
  if (fileUrlMatch) return fileUrlMatch[1].toLowerCase();
  const direct = raw.match(/^#?([a-f0-9](?:\s*[a-f0-9]){15})(?:\.(?:wtcb|zip\.acmi|acmi|wrpl))?$/i);
  if (direct) return direct[1].replace(/\s+/g, '').toLowerCase();
  return '';
}

const DELIM_CP = /^[^\p{L}\p{N}_\s]$/u;

export function plainTag(s) {
  let t = String(s ?? '').trim();
  if (!t) return '';
  for (;;) {
    const cps = Array.from(t);
    if (cps.length < 2) break;
    const first = cps[0], last = cps[cps.length - 1];
    if (!DELIM_CP.test(first) || !DELIM_CP.test(last)) break;
    if (last === '*' && first !== '*') break;
    t = cps.slice(1, -1).join('').trim();
  }
  const stripped = t.replace(/^[^\p{L}\p{N}_]+|[^\p{L}\p{N}_*]+$/gu, '').trim();
  return stripped || String(s ?? '').trim();
}

export function isBracketedClanQuery(s) {
  const raw = String(s ?? '').trim();
  if (!raw) return false;
  const cps = Array.from(raw);
  if (cps.length < 3) return false;
  const first = cps[0], last = cps[cps.length - 1];
  if (!DELIM_CP.test(first) || !DELIM_CP.test(last)) return false;
  if (last === '*' && first !== '*') return false;
  const inner = plainTag(raw);
  const innerLen = Array.from(inner).length;
  return innerLen >= 1 && innerLen <= 10 && !/\s/u.test(inner) && /[\p{L}\p{N}]/u.test(inner);
}

const failure = () => { throw Error('飞行员数据校验失败，请刷新后重试'); };
// pages_meta.data_base names the public data branch (raw.githubusercontent.com) that holds the
// on-demand shards; sync/sync_push.py REMOTE_DATA moves the same prefixes off Pages.
const DATA_BASE = /^https:\/\/raw\.githubusercontent\.com\/[\w.-]+\/[\w.-]+\/[\w.-]+\/$/;
const REMOTE_DATA = /^(pilot_history_|pilot_matches_|combat_boards_|tmd-)/;
function pilotBucket(path) {
  if (path.startsWith('pilot_history_')) return 'pilot_history';
  if (path.startsWith('pilot_matches_')) return 'pilot_matches';
  return '';
}
async function decodeAndVerify(wireBuf, size, hash, packed = null) {
  let raw = new Uint8Array(wireBuf);
  async function check(n, h) {
    if (n !== raw.length || !crypto.subtle) failure();
    const actual = new Uint8Array(await crypto.subtle.digest('SHA-256', raw));
    if (Array.from(actual, x => x.toString(16).padStart(2, '0')).join('') !== h) failure();
  }
  if (packed && raw[0] === 31 && raw[1] === 139) {
    await check(...packed);
    raw = new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
  }
  await check(size, hash);
  return raw;
}
export async function verified(path, size, hash, packed = null, base = './') {
  const shardCache = globalThis.KobeSiteChrome?.cache;
  const bucket = pilotBucket(path);
  if (shardCache && /^[a-f0-9]{64}$/.test(hash)) {
    const cachedWire = await shardCache.get(path, hash, bucket);
    if (cachedWire) {
      try {
        return await decodeAndVerify(cachedWire, size, hash, packed);
      } catch {
        await shardCache.del(path, hash, bucket);
      }
    }
  }
  const url = (REMOTE_DATA.test(path) ? base : './') + path + '?sha=' + hash.slice(0, 12);
  const net = globalThis.KobeSiteChrome?.net;
  let wireBuf;
  if (net?.fetchBytes) {
    // Stall-based timeout with retries, shared failure count and progress.
    try {
      wireBuf = await net.fetchBytes(url);
    } catch (err) {
      const status = /\((\d{3})\)/.exec(err?.message || '')?.[1];
      throw status ? Error('数据分片暂不可用 · ' + status) : err;
    }
  } else {
    const res = await fetch(url);
    if (!res.ok) throw Error('数据分片暂不可用 · ' + res.status);
    wireBuf = await res.arrayBuffer();
  }
  const raw = await decodeAndVerify(wireBuf, size, hash, packed);
  if (shardCache) shardCache.put(path, hash, wireBuf, bucket).catch(() => {});
  return raw;
}
export function columns(bytes,n,pos,num) {
  const data=[];
  for(let j=0;j<num;j++) {
    const width=bytes[pos++];
    if(!(width<=4)||pos+width*n>bytes.length) failure();
    const row=new Uint32Array(n);
    for(let k=0;k<width;k++) for(let i=0;i<n;i++) row[i]|=bytes[pos++]<<(8*k);
    data.push(row);
  }
  if(pos!==bytes.length) failure();
  return data;
}
export function frame(bytes,magic,index) {
  const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.length);
  const n=v.getUint32(8,true), num=v.getUint32(12,true), end=20+v.getUint32(16,true);
  if(text(bytes.subarray(0,4))!==magic||v.getUint32(4,true)!==index||n>5000000||num>32||end>bytes.length) failure();
  return {n,extra:bytes.subarray(20,end),data:columns(bytes,n,end,num)};
}
export async function packet(m,kind,i,magic) {
  const [path,size,hash,len,sha]=m.packets[kind][i];
  if(path!=='pilot_'+kind+'_'+String(i).padStart(4,'0')+'.bin.gz'||size>=10000000||len>=64000000) failure();
  return frame(await verified(path,len,sha,[size,hash],m.base),magic,i);
}
export function queryLabel(s) {
  const found=s.match(/^\[([^\]]+)\]\s*(.*)$/u);
  return found?[found[2],found[1]]:[s,''];
}
export const fold=s=>String(s??'').trim().normalize('NFKC').toLowerCase();
const pair=(s,i)=>((s.charCodeAt(i)*257)^s.charCodeAt(i+1))&65535;

// "=TAG= name", "【TAG】" and similar spellings search like "[TAG] name"; tag is the squadron part.
export function parseQuery(raw) {
  let q = fold(raw), tag;
  if(!q) return {q, tag};
  if(isBracketedClanQuery(q)) {
    tag = plainTag(q);
    q = '[' + tag + ']';
  } else {
    const prefixed = q.match(/^\[([^\]]+)\]\s*(.+)$/u)
      || q.match(/^([^\p{L}\p{N}_\s]+\s*[\p{L}\p{N}_*]{1,8}\s*[^\p{L}\p{N}_\s]+)\s+(.+)$/u);
    if(prefixed) {
      const cleanClan = plainTag(prefixed[1]);
      if(cleanClan && cleanClan.length <= 8 && !/\s/u.test(cleanClan)) {
        q = '[' + cleanClan + '] ' + prefixed[2].trim();
      }
    }
    tag = plainTag(q);
  }
  return {q, tag};
}

// Two-character postings bound substring work even for a frequent nickname.
// Hash collisions are always checked against the full normalized spelling.
export function searchIndex(names,tags,aliases,counts) {
  const labels=[],owners=[],clans=new Map(),runs=new Uint32Array(65537);
  // Four bytes per pilot reject non-matching single-letter searches
  // without rescanning the entire multilingual string table.
  const letters=new Uint32Array(names.length),prefixes=new Uint32Array(names.length);
  function index(label,pid) {
    const value=fold(label);
    owners.push(pid);
    labels.push(value);
    for(let j=0;j<value.length;j++) {
      const c=value.charCodeAt(j)-97;
      if(c>=0&&c<26) {
        letters[pid]|=1<<c;
        if(!j) prefixes[pid]|=1<<c;
      }
      if(j+1<value.length) runs[pair(value,j)+1]++;
    }
  }
  for(let i=0;i<names.length;i++) {
    index(names[i],i);
    if(tags[i]) {
      const k=fold(tags[i]);
      if(!clans.has(k)) clans.set(k,{tag:tags[i],members:[]});
      clans.get(k).members.push(i);
      index('['+tags[i]+'] '+names[i],i);
    }
    if(aliases[i]) for(const label of aliases[i]) index(label,i);
  }
  for(const group of clans.values()) group.members.sort((a,b)=>counts[b]-counts[a]);
  for(let i=1;i<runs.length;i++) runs[i]+=runs[i-1];
  const offsets=runs.slice(),positions=new Uint32Array(runs[65536]);
  for(let i=0;i<labels.length;i++) {
    const s=labels[i];
    for(let j=0;j<s.length-1;j++) positions[offsets[pair(s,j)]++]=i;
  }
  const stamp=new Uint32Array(names.length),quality=new Uint8Array(names.length);
  const scores=new Uint32Array(names.length);
  let tick=0;
  function search(raw,limit=10) {
    const {q, tag} = parseQuery(raw);
    if(!q) return {pilots:[],squadrons:[],total:0};
    tick++;
    let total=0;
    const squadrons=[];
    function add(id,level) {
      if(stamp[id]!==tick) {
        stamp[id]=tick; quality[id]=level; scores[total++]=id;
      } else if(quality[id]<level) quality[id]=level;
    }
    if(tag && tag.length<=8) {
      for(const [id,group] of clans) if(id.includes(tag)) {
        squadrons.push({group,score:id===tag?3:id.startsWith(tag)?2:1});
      }
      squadrons.sort((a,b)=>b.score-a.score||b.group.members.length-a.group.members.length);
      for(const {group,score} of squadrons.slice(0,3)) for(const pid of group.members.slice(0,limit)) add(pid,score===3?4:1);
    }
    let start=0,end=labels.length;
    for(let j=0;j<q.length-1;j++) {
      const id=pair(q,j);
      if(!j || runs[id+1]-runs[id]<end-start) {start=runs[id];end=runs[id+1];}
    }
    if(/^[a-z]$/.test(q)) {
      const mask=1<<(q.charCodeAt(0)-97);
      for(let i=0;i<names.length;i++) if(letters[i]&mask) add(i,prefixes[i]&mask?names[i].length===1?5:3:2);
      end=0;
    }
    for(let i=start;i<end;i++) {
      const k=q.length===1?i:positions[i],s=labels[k],pos=s.indexOf(q);
      if(pos!==-1) add(owners[k],s===q?5:!pos?3:2);
    }
    const pilots=[];
    for(let i=0;i<total;i++) {
      const pid=scores[i];
      let j=pilots.length;
      while(j>0) {
        const prev=pilots[j-1];
        if(quality[prev]>quality[pid]||quality[prev]===quality[pid]&&counts[prev]>=counts[pid]) break;
        j--;
      }
      if(j<limit) {
        pilots.splice(j,0,pid);
        if(pilots.length>limit) pilots.pop();
      }
    }
    return {pilots,squadrons:squadrons.slice(0,4).map(s=>s.group),total};
  }
  return {search,clans};
}

// The split directory (pilot_split.js) downloads only what is searched or opened. The full index below
// remains the fallback: snapshots without the split files, and browsers that cannot read ranges.
let splitting = null;
export function split(onRoot) {
  const key = globalThis.location ? new URLSearchParams(location.search).get('key') : '';
  splitting ??= import('./pilot_split.js?v=split-1').then(x => x.openSplit({queryLabel, fold, parseQuery, key, onRoot}))
    .catch(e => { splitting = null; if(e?.kobeNetwork) throw e; return null; });
  return splitting;
}
/** After a split read failed: 'unsupported' keeps the full index for this visit, anything else reads a fresh root. */
export function dropSplit(kind) {
  splitting = kind === 'unsupported' ? Promise.resolve(null) : null;
}
/** Run a job on the split directory. One newer snapshot or a missing feature is handled here, once. */
export async function withDirectory(job) {
  for(let attempt = 0;; attempt++) {
    const dir = await split() || await directory();
    try {
      return await job(dir);
    } catch(e) {
      if(!dir.need || !e?.split || attempt > 1) throw e;
      dropSplit(attempt ? 'unsupported' : e.split);
    }
  }
}

let loading = null;
let readyDir = null;
export function directory() {
  if(readyDir) return Promise.resolve(readyDir);
  if(!loading) {
    loading = load().then(d => {
      readyDir = d;
      return d;
    }).catch(e => {
      loading = null;
      throw e;
    });
  }
  return loading;
}
// The manifest is loaded once and shared, so the pilot page can start its
// games shard in parallel with the search index instead of after it.
let manifestLoading = null;
export function pilotManifest(forceFresh = false) {
  if (forceFresh || !manifestLoading) {
    const job = readManifest(forceFresh);
    manifestLoading = job;
    job.catch(() => { if (manifestLoading === job) manifestLoading = null; });
  }
  return manifestLoading;
}
export async function pagesMeta(forceFresh = false) {
  const chrome = globalThis.KobeSiteChrome;
  if (chrome?.readPagesMeta) return chrome.readPagesMeta({ forceFresh });
  return { meta: await (await fetch('./pages_meta.json', { cache: 'no-cache' })).json(), fromCache: false };
}
async function readManifest(forceFresh) {
  const chrome = globalThis.KobeSiteChrome;
  const { meta, fromCache = false } = await pagesMeta(forceFresh);
  if (!meta.pilot) throw Error('飞行员档案尚未同步');
  try {
    const m = JSON.parse(text(await verified('pilot_manifest.json', ...meta.pilot)));
    if (m.format !== 'WTPD' || m.version !== 1) failure();
    m.base = DATA_BASE.test(meta.data_base) ? meta.data_base : './';
    return { m, meta, fromCache };
  } catch (err) {
    if (fromCache && !forceFresh) {
      chrome?.invalidatePagesMeta?.();
      return await readManifest(true);
    }
    throw err;
  }
}
async function load(forceFresh = false) {
  const chrome = globalThis.KobeSiteChrome;
  const { m, meta, fromCache } = await pilotManifest(forceFresh);
  try {
    const keys = [], names = [], tags = [], aliases = {}, info = Array.from({ length: 6 }, () => new Uint32Array(m.players));
    const parts = await Promise.all(m.packets.search.map((_, i) => packet(m, 'search', i, 'WTPK')));
    for (const { n, extra, data } of parts) {
      const [ids, list, other] = JSON.parse(text(extra)), start = keys.length, labels = list.split('\n');
      if (ids.length !== n * 16 || labels.length !== n) failure();
      for (let j = 0; j < n; j++) {
        const [nick, tag] = queryLabel(labels[j]);
        keys.push(ids.slice(j * 16, j * 16 + 16)); names.push(nick); tags.push(tag);
      }
      for (const [k, v] of Object.entries(other)) aliases[start + Number(k)] = v;
      data.forEach((a, i) => info[i].set(a, start));
    }
    if (keys.length !== m.players) failure();
    const index = searchIndex(names, tags, aliases, info[0]);
    return { keys, names, tags, aliases, info, m, meta, ...index };
  } catch (err) {
    if (fromCache && !forceFresh) {
      chrome?.invalidatePagesMeta?.();
      return await load(true);
    }
    throw err;
  }
}

export function suggestions(dir,q,optPrefix='') {
  const esc=escapeHTML;
  let idx=0;
  const optAttrs=()=>{
    const idAttr=optPrefix?` id="${esc(optPrefix+idx)}"`:'';
    idx++;
    return `${idAttr} role="option" aria-selected="false"`;
  };
  const sid=extractSid(q);
  if(sid) return `<a${optAttrs()} href="./pilot.html?q=${sid}">查看录像战绩表　<code>${sid}</code></a>`;
  if(!dir) return '';
  const {pilots,squadrons}=dir.search(q);
  return squadrons.map(g=>`<a${optAttrs()} href="${clanLink(g.tag)}"><b>联队　[${esc(g.tag)}]</b><small>${g.members.length} 人</small></a>`).join('')+
    pilots.map(i=>`<a${optAttrs()} href="${keyLink(dir.keys[i])}"><span>${dir.tags[i]?'<em>['+esc(dir.tags[i])+']</em> ':''}${esc(dir.names[i])}</span><small>${dir.info[0][i]} 局</small></a>`).join('')||'<small>没有匹配的飞行员或联队，按回车看相近的名字</small>';
}

let searchSeq = 0;

export function attachPilotSearch(form, opts = {}) {
  if(!form) return;
  form._kobeSearchOpts = opts || {};
  if(form.dataset.mounted) return;
  form.dataset.mounted = '1';

  const input = form.querySelector('input');
  const list = form.querySelector('.pilot-options');
  if(!input || !list) return;

  if(!list.id) {
    searchSeq++;
    list.id = `pilot-options-${searchSeq}`;
  }
  const optPrefix = `${list.id}-opt-`;

  input.setAttribute('role', 'combobox');
  input.setAttribute('aria-autocomplete', 'list');
  input.setAttribute('aria-controls', list.id);
  input.setAttribute('aria-expanded', 'false');
  list.setAttribute('role', 'listbox');

  let active = -1;
  let composing = false;
  let typed = 0;

  const isIme = event => composing || Boolean(event?.isComposing) || event?.keyCode === 229;

  function syncActiveOption(links) {
    links.forEach((a, i) => {
      const selected = i === active;
      if(!a.id) a.id = optPrefix + i;
      a.setAttribute('role', 'option');
      a.setAttribute('aria-selected', selected ? 'true' : 'false');
      a.classList.toggle('selected', selected);
    });
    if(active >= 0 && links[active]) {
      input.setAttribute('aria-activedescendant', links[active].id);
      links[active].scrollIntoView({block: 'nearest'});
    } else {
      input.removeAttribute('aria-activedescendant');
    }
  }

  function hide() {
    list.hidden = true;
    input.setAttribute('aria-expanded', 'false');
    input.removeAttribute('aria-activedescendant');
    active = -1;
  }

  function renderHtml(html) {
    active = -1;
    list.innerHTML = html;
    list.hidden = false;
    input.setAttribute('aria-expanded', 'true');
    input.removeAttribute('aria-activedescendant');
  }

  async function update() {
    const q = input.value.trim();
    if(!q) {
      hide();
      return;
    }
    if(extractSid(q)) {
      renderHtml(suggestions(null, q, optPrefix));
      return;
    }
    if(readyDir) {
      renderHtml(suggestions(readyDir, q, optPrefix));
      return;
    }
    active = -1;
    list.hidden = false;
    input.setAttribute('aria-expanded', 'true');
    input.removeAttribute('aria-activedescendant');
    if(!list.children.length) {
      list.innerHTML = '<small class="ui-loading">正在搜索，可以先按回车</small>';
    }
    const turn = ++typed;
    try {
      // Previous suggestions stay up while the next ones load; a pause in typing starts the download.
      await new Promise(done => setTimeout(done, 120));
      if(turn !== typed) return;
      await withDirectory(async d => {
        await d.need?.query(q);
        if(turn === typed && input.value.trim() === q && !list.hidden) renderHtml(suggestions(d, q, optPrefix));
      });
    } catch(e) {
      if(turn === typed) list.textContent = e.message;
    }
  }

  input.addEventListener('compositionstart', () => {
    composing = true;
  });
  input.addEventListener('compositionend', () => {
    composing = false;
    update();
  });
  input.addEventListener('input', event => {
    if(!isIme(event)) update();
  });
  input.addEventListener('focus', () => {
    if(!composing) update();
  });

  input.addEventListener('keydown', event => {
    if(isIme(event)) return;
    if(event.key === 'Escape') {
      if(!list.hidden) {
        event.preventDefault();
        event.stopPropagation();
        hide();
      }
      return;
    }
    const links = list.querySelectorAll('a');
    if(!links.length || list.hidden) return;
    if(event.key === 'Enter' && active >= 0) {
      event.preventDefault();
      links[active].click();
      return;
    }
    if(event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    event.preventDefault();
    if(active < 0) {
      active = event.key === 'ArrowDown' ? 0 : links.length - 1;
    } else {
      active = (active + (event.key === 'ArrowDown' ? 1 : -1) + links.length) % links.length;
    }
    syncActiveOption(links);
  });

  list.addEventListener('mousedown', event => {
    if(!event.target.closest?.('a')) {
      event.preventDefault();
    }
  });

  list.addEventListener('click', event => {
    const link = event.target.closest?.('a[href]');
    if(!link) return;
    if(event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
      return;
    }
    hide();
    const onNavigate = form._kobeSearchOpts?.onNavigate;
    if(typeof onNavigate === 'function') {
      event.preventDefault();
      onNavigate(link.getAttribute('href'), {type: 'suggestion', link, event, form});
    }
  });

  form.addEventListener('submit', event => {
    const q = input.value.trim();
    if(!q) {
      event.preventDefault();
      hide();
      input.focus();
      return;
    }
    hide();
    const sid = extractSid(q);
    const onNavigate = form._kobeSearchOpts?.onNavigate;
    if(typeof onNavigate === 'function') {
      event.preventDefault();
      const targetHref = './pilot.html?q=' + encodeURIComponent(sid || q);
      onNavigate(targetHref, {type: 'submit', query: q, sid, event, form});
      return;
    }
    if(sid) input.value = sid;
  });

  function cleanupIfDetached() {
    if(form.isConnected) return false;
    document.removeEventListener('pointerdown', onDocPointerDown);
    document.removeEventListener('focusin', onDocFocusIn);
    return true;
  }

  function onDocPointerDown(event) {
    if(cleanupIfDetached()) return;
    if(!form.contains(event.target)) hide();
  }

  function onDocFocusIn(event) {
    if(cleanupIfDetached()) return;
    if(!form.contains(event.target)) hide();
  }

  document.addEventListener('pointerdown', onDocPointerDown);
  document.addEventListener('focusin', onDocFocusIn);

  if(typeof document === 'undefined' || document.activeElement === input) {
    update();
  } else {
    hide();
  }
}

export function bindSearch(form, opts) {
  return attachPilotSearch(form, opts);
}
