/* Choosing a vehicle (空战 and 陆战): one card in the conditions, one panel to look around in. A card is the only way in.
   The panel only offers; picking is the page's own click handling: every card carries the same data-pick / data-foe
   attributes the pages have always used, so the state and the address stay what they were. */
(function (global) {
  'use strict';
  const doc = global.document;
  const specs = new Map(); // one per field, as last drawn: 'vehicle' | 'target' (空战), 'unit' | 'foe' (陆战)
  const kept = { air: { land: '', kind: '' }, ground: { land: '', kind: '' } }; // nation and kind stay for this visit
  const RECENT = 4, STORED = 12, GAP = 12, TEXT = 40, HEAD = 56; // TEXT: what a card is taller than its picture, HEAD: a group's title (picker.css)
  const plain = text => String(text ?? '').toLowerCase().normalize('NFKC').replace(/[\s_./·-]/g, '');
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
  const flag = tag => (tag && global.KobeStaticAPI?.flag(tag)) || '';
  const art = id => global.KobeArt?.html('unit', id) || '';
  const move = () => Boolean(global.KobeSiteChrome?.ui?.canMove());
  const phone = () => global.matchMedia('(max-width: 759px)').matches;

  // ── What this visitor has chosen before, on this device ──
  const key = side => 'kobe_recent_' + side;
  function recent(side) {
    try { const list = JSON.parse(global.localStorage.getItem(key(side))); return Array.isArray(list) ? list.filter(x => x && typeof x.id === 'string') : []; } catch { return []; }
  }
  function remember(side, id, rank) {
    try { global.localStorage.setItem(key(side), JSON.stringify([{ id, rank }, ...recent(side).filter(x => x.id !== id)].slice(0, STORED))); } catch { /* no storage: nothing to keep */ }
  }

  // ── The card in the conditions ──
  const attrs = (spec, item) => spec.attrs(item);
  function tiles(spec) {
    if (!spec.recent) return '';
    const items = spec.items(), chosen = spec.chosen?.id;
    const seen = recent(spec.side).map(x => items.find(u => u.id === x.id && u.rank === x.rank) || items.find(u => u.id === x.id)).filter(u => u && u.id !== chosen);
    let list = [...new Set(seen)].slice(0, RECENT), label = '最近用过';
    if (!list.length) {
      const met = spec.met(spec.rank);
      if (!(met instanceof Map)) return '';
      list = items.filter(u => u.rank === spec.rank && u.id !== chosen && !u.name.includes('雷达车') && met.get(u.key)).sort((a, b) => met.get(b.key) - met.get(a.key)).slice(0, RECENT);
      label = '这个权重常见';
    }
    return list.length ? `<p class="pk-small">${label}</p><div class="pk-recent">${list.map(u =>
      `<button type="button" ${attrs(spec, u)} data-pk-field="${spec.field}" title="${esc(u.name)} · ${u.br}" aria-label="${esc(u.name)} ${u.br}">${art(u.id)}<span>${esc(u.short || short(u.name))}</span></button>`).join('')}</div>` : '';
  }
  const short = name => name.replace(/\s*[（(][^（）()]*[)）]$/, '') || name;
  /** spec: field, side, label, chosen, items(), met(rank) → Map(key → count) or a promise of it, attrs(item), rank (the BR
   *  now), nations [[tag, name]], kinds (or null), recent, action (a button beside the label), empty ({title, sub}),
   *  none ({title, attrs}: choosing no vehicle), nothing (one more button when nothing is found), off (no data yet). */
  function card(spec) {
    specs.set(spec.field, spec);
    const u = spec.chosen, title = u ? u.name : spec.empty.title, br = u ? u.br : spec.empty.sub || '';
    const pictured = u && !u.bare;
    return `<div class="pk" data-pk="${spec.field}">
      <div class="pk-label"><span>${spec.label}</span>${spec.action || ''}</div>
      <button type="button" class="pk-now${pictured ? '' : ' is-empty'}" data-pk-open="${spec.field}" aria-haspopup="dialog" aria-label="${esc(spec.label + '：' + title + ' ' + br + '，换')}"${spec.off ? ' disabled' : ''}>
        <span class="pk-now__pic">${pictured ? art(u.id) : ''}</span>
        <span class="pk-now__name">${pictured ? flag(u.land) : ''}<strong>${esc(title)}</strong></span>
        <span class="pk-now__br">${br}</span><span class="pk-now__go" aria-hidden="true">${u ? '换' : '选'}</span>
      </button>${tiles(spec)}</div>`;
  }

  // ── The panel ──
  let panel = null, spec = null, shown = null, watch = null, spy = 0, closing = null, after = null;
  let wide = false; // words typed search every nation and kind, until one is chosen after them
  function build() {
    panel = doc.createElement('dialog');
    panel.id = 'pkPanel';
    panel.className = 'pk-panel';
    panel.tabIndex = -1;
    panel.innerHTML = `<div class="pk-head">
        <input id="pkSearch" type="text" role="combobox" aria-label="搜载具" aria-expanded="true" aria-controls="pkList" aria-autocomplete="list" placeholder="搜载具，中文、英文都行" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="go">
        <button type="button" class="pk-close" data-pk-close aria-label="关闭"><svg class="icon" aria-hidden="true"><use href="#close"/></svg></button>
      </div>
      <div class="pk-row pk-lands" role="group" aria-label="国家"></div>
      <div class="pk-row pk-kinds" role="group" aria-label="看哪种载具"></div>
      <div class="pk-row pk-brs" role="group" aria-label="跳到权重"></div>
      <div class="pk-list" id="pkList" role="listbox" aria-label="载具" tabindex="-1"></div>`;
    doc.body.appendChild(panel);
    panel.addEventListener('cancel', e => { e.preventDefault(); close(); });
    panel.addEventListener('keydown', keys);
    panel.addEventListener('input', e => { if (e.target.id === 'pkSearch') { wide = true; pills(); draw(); } });
    panel.addEventListener('click', e => {
      if (e.target === panel) return close(); // the backdrop
      const b = e.target.closest('button');
      if (!b) return;
      if ('pkClose' in b.dataset) return close();
      if ('pkLand' in b.dataset) { kept[spec.side].land = b.dataset.pkLand; wide = false; return filter(); }
      if ('pkKind' in b.dataset) { kept[spec.side].kind = b.dataset.pkKind; wide = false; return filter(); }
      if ('pkBr' in b.dataset) return jump(Number(b.dataset.pkBr), move());
      if ('pkClear' in b.dataset) { Object.assign(kept[spec.side], { land: '', kind: '' }); input().value = ''; filter(); return input().focus({ preventScroll: true }); }
      if ('set' in b.dataset) return close(); // a way out offered when nothing is found: the page's own handler takes it
      if ('pick' in b.dataset || 'foe' in b.dataset) took(b); // the page's own handler reads it on the way up
    });
    panel.querySelector('.pk-list').addEventListener('scroll', () => { spy ||= requestAnimationFrame(follow); }, { passive: true });
    global.addEventListener('resize', () => { if (panel.open) draw(true); });
  }
  const input = () => panel.querySelector('#pkSearch');
  const list = () => panel.querySelector('.pk-list');
  const pill = (name, value, now, text) => `<button type="button" data-pk-${name}="${value}" aria-pressed="${value === now}">${text}</button>`;

  function open(field) {
    if (!specs.has(field) || specs.get(field).off) return;
    if (!panel) build();
    spec = specs.get(field);
    closing = null;
    const want = kept[spec.side];
    input().value = '';
    wide = false;
    panel.setAttribute('aria-label', spec.label);
    panel.dataset.field = field;
    pills();
    if (!panel.open) panel.showModal();
    draw();
    // A phone keeps its keyboard away until the search box is touched.
    (phone() ? panel : input()).focus({ preventScroll: true });
    // Open where the chosen vehicle is, else at the BR the page is on; a filter that hides it shows its neighbours.
    jump(spec.chosen && (!want.land || spec.chosen.land === want.land) ? spec.chosen.rank : spec.rank, false);
    grow(true);
  }
  /** The nation and kind that narrow what is on screen now. */
  const narrow = () => (wide && input().value !== '' ? { land: '', kind: '' } : kept[spec.side]);
  function pills() {
    const want = narrow();
    panel.querySelector('.pk-lands').innerHTML = pill('land', '', want.land, '全部') + spec.nations.map(([tag, name]) => pill('land', tag, want.land, flag(tag) + name)).join('');
    const kinds = panel.querySelector('.pk-kinds');
    kinds.hidden = !spec.kinds;
    kinds.innerHTML = spec.kinds ? Object.entries(spec.kinds).map(([value, text]) => pill('kind', value, want.kind, text)).join('') : '';
  }
  function filter() {
    const rank = shown.at;
    pills();
    draw();
    jump(rank, false);
    panel.querySelector('.pk-lands [aria-pressed="true"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  /** The vehicles that pass the filters and the words typed, one group per BR, the highest first. */
  function groups() {
    const want = narrow(), q = plain(input().value), by = new Map();
    for (const u of spec.items()) {
      if (q) { if (!(u.tokens ? u.tokens.some(t => t.includes(q)) : plain(u.name).includes(q) || plain(u.id).includes(q))) continue; }
      if (want.land && u.land !== want.land || spec.kinds && want.kind && u.kind !== want.kind) continue;
      if (!by.has(u.rank)) by.set(u.rank, []);
      by.get(u.rank).push(u);
    }
    return [...by].sort((a, b) => b[0] - a[0]).map(([rank, items]) => ({ rank, items, br: items[0].groupBr || items[0].br, filled: false, box: null, job: null }));
  }
  /** All cards have one size, so a group knows its height before it is filled and a jump lands where it should. */
  function measure() {
    const box = list(), pad = parseFloat(global.getComputedStyle(box).paddingLeft) * 2, width = box.clientWidth - pad;
    const least = phone() ? 148 : 196, cols = Math.max(2, Math.floor((width + GAP) / (least + GAP))), each = (width - GAP * (cols - 1)) / cols;
    const height = Math.round((each - 2 * 6) / 2 + TEXT);
    box.style.setProperty('--pk-cols', cols);
    box.style.setProperty('--pk-h', height + 'px');
    return { cols, height };
  }
  function draw(keep = false) {
    const box = list(), at = keep ? shown.at : null, searching = input().value !== '';
    watch?.disconnect();
    const all = groups(), { cols, height } = measure();
    shown = { all, cols, mark: 0, walking: false, at: all[0]?.rank };
    const none = spec.none && !searching ? `<button type="button" class="pk-none" ${spec.none.attrs} data-pk-field="${spec.field}" role="option">${spec.none.title}</button>` : '';
    const high = n => Math.ceil(n / cols) * (height + GAP) - GAP;
    box.innerHTML = all.length ? none + all.map((g, i) => `<section data-rank="${g.rank}" aria-labelledby="pk-g${i}" style="contain-intrinsic-height:auto ${HEAD + high(g.items.length)}px"><h3 id="pk-g${i}">${g.br}<small>${g.items.length} ${spec.side === 'air' ? '架' : '辆'}</small></h3>
        <div class="pk-grid" style="min-height:${high(g.items.length)}px"></div></section>`).join('')
      : '<div class="pk-nothing"><p>没有找到载具</p><button type="button" data-pk-clear>清掉筛选</button>' + (spec.nothing || '') + '</div>';
    for (const [i, section] of [...box.querySelectorAll('section')].entries()) all[i].box = section;
    panel.querySelector('.pk-brs').innerHTML = all.map(g => pill('br', g.rank, shown.at, g.br)).join('');
    box.scrollTop = 0;
    input().removeAttribute('aria-activedescendant');
    watch = new IntersectionObserver(seen => { for (const e of seen) if (e.isIntersecting) fill(all.find(g => g.box === e.target)); }, { root: box, rootMargin: '600px 0px' });
    for (const g of all) watch.observe(g.box);
    if (at != null) jump(at, false);
    if (searching && all.length) fill(all[0]).then(() => mark(0));
  }
  /** The cards of one BR, most met first. Ground counts come with a small file per BR, read when the group is near. */
  function fill(g) {
    if (!g) return Promise.resolve();
    return g.job ||= (async () => {
      let met = spec.met(g.rank);
      if (!(met instanceof Map)) met = await met.catch(() => new Map());
      if (!g.box.isConnected) return;
      const items = g.items.slice().sort((a, b) => (met.get(b.key) || 0) - (met.get(a.key) || 0) || a.name.localeCompare(b.name, 'zh'));
      const chosen = u => u.id === spec.chosen?.id && (spec.side !== 'air' || spec.field === 'target' || u.rank === spec.chosen.rank);
      g.box.querySelector('.pk-grid').innerHTML = items.map(u => `<button type="button" class="pk-card" id="pk-${g.rank}-${esc(u.id)}" role="option" ${attrs(spec, u)} data-pk-field="${spec.field}" aria-selected="false"${chosen(u) ? ' aria-current="true"' : ''}>${art(u.id)}<span class="pk-card__name">${flag(u.land)}<b>${esc(u.name)}</b></span></button>`).join('');
      g.box.querySelector('.pk-grid').style.minHeight = '';
      g.filled = true;
    })();
  }
  function jump(rank, smooth) {
    const g = shown.all.find(x => x.rank <= rank) || shown.all.at(-1);
    if (!g) return;
    // Fill what will be on screen first, so nothing is empty on arrival.
    const i = shown.all.indexOf(g);
    fill(g); fill(shown.all[i + 1]);
    const box = list(), top = g.box.offsetTop;
    box.scrollTo({ top: i ? top : 0, behavior: smooth && Math.abs(box.scrollTop - top) < box.clientHeight * 4 ? 'smooth' : 'instant' });
    spot(g.rank);
  }
  /** The strip says where the list is. */
  function spot(rank) {
    shown.at = rank;
    const strip = panel.querySelector('.pk-brs');
    for (const b of strip.children) b.setAttribute('aria-pressed', Number(b.dataset.pkBr) === rank);
    const on = strip.querySelector('[aria-pressed="true"]');
    if (on) strip.scrollLeft = on.offsetLeft - (strip.clientWidth - on.offsetWidth) / 2;
  }
  function follow() {
    spy = 0;
    if (!panel.open || !shown.all.length) return;
    const box = list(), line = box.scrollTop + 24;
    const at = box.scrollTop + box.clientHeight >= box.scrollHeight - 2 && box.scrollTop ? shown.all.at(-1) : shown.all.findLast(g => g.box.offsetTop <= line) || shown.all[0];
    if (at.rank !== shown.at && !(at === shown.all.at(-1) && box.scrollTop === 0)) spot(at.rank);
  }

  // ── Keyboard: the search box keeps it, a mark walks the cards ──
  const cards = () => [...list().querySelectorAll('.pk-none, .pk-card')];
  function mark(index, scroll = false) {
    const all = cards();
    if (!all.length) return;
    shown.mark = Math.max(0, Math.min(index, all.length - 1));
    for (const [i, c] of all.entries()) c.setAttribute('aria-selected', i === shown.mark);
    const on = all[shown.mark];
    input().setAttribute('aria-activedescendant', on.id || '');
    if (scroll) on.scrollIntoView({ block: 'nearest' });
  }
  /** By one card, or by one row: the row above or below in the same group, else the nearest group's. */
  async function walk(dx, dy) {
    await fill(shown.all[0]);
    let all = cards(), at = all.findIndex(c => c.getAttribute('aria-selected') === 'true');
    if (at < 0) { // start where the list is
      await fill(shown.all.find(g => g.rank === shown.at));
      all = cards();
      const top = list().getBoundingClientRect().top - 4;
      return mark(Math.max(0, all.findIndex(c => c.getBoundingClientRect().top >= top)), true);
    }
    const here = all[at].closest('section'), i = shown.all.findIndex(g => g.box === here);
    if (i >= 0) await Promise.all([fill(shown.all[i + 1]), fill(shown.all[i - 1])]);
    all = cards();
    at = all.findIndex(c => c.getAttribute('aria-selected') === 'true');
    if (dx) return mark(at + dx, true);
    const from = all[at].getBoundingClientRect();
    let best = -1, far = Infinity;
    for (let k = at + dy; k >= 0 && k < all.length; k += dy) {
      const r = all[k].getBoundingClientRect(), down = (r.top - from.top) * dy;
      if (down < 4) continue;
      const score = down * 1000 + Math.abs(r.left - from.left);
      if (score < far) { far = score; best = k; }
      if (best >= 0 && down * 1000 > far) break;
    }
    if (best >= 0) mark(best, true);
  }
  function keys(e) {
    e.stopPropagation(); // the page's own keys stay out of the panel
    if (e.key === 'Escape') { e.preventDefault(); return close(); }
    const typing = e.target.id === 'pkSearch';
    if (!typing && !e.target.closest?.('.pk-card, .pk-none') && e.target !== panel) return;
    const step = { ArrowDown: [0, 1], ArrowUp: [0, -1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[e.key];
    if (step) {
      // Left and right belong to the words until the mark has been moved.
      if (typing && step[0] && !shown.walking && input().value) return;
      e.preventDefault();
      shown.walking = true;
      if (!typing) input().focus({ preventScroll: true });
      return walk(...step);
    }
    if (e.key === 'Enter' && typing && !e.isComposing) {
      e.preventDefault();
      fill(shown.all[0]).then(() => { const all = cards(); (all.find(c => c.getAttribute('aria-selected') === 'true') || all[0])?.click(); });
    } else if (typing) shown.walking = false;
  }

  // ── Opening out of the card, closing back into it ──
  const cardOf = field => doc.querySelector(`[data-pk-open="${field}"]`);
  function from(field) {
    const c = cardOf(field)?.getBoundingClientRect(), p = panel.getBoundingClientRect();
    if (!c?.width || c.bottom < 0 || c.top > global.innerHeight) return 'translateY(24px) scale(.98)';
    return `translate(${c.left - p.left}px, ${c.top - p.top}px) scale(${c.width / p.width}, ${c.height / p.height})`;
  }
  function grow(opening) {
    if (!move()) return Promise.resolve();
    const frames = [{ transform: from(spec.field), opacity: 0 }, { opacity: 1, offset: .6 }, { transform: 'none', opacity: 1 }];
    panel.style.transformOrigin = '0 0';
    const run = panel.animate(opening ? frames : [{ transform: 'none', opacity: 1 }, { opacity: .6, offset: .5 }, { transform: from(spec.field), opacity: 0 }],
      { duration: opening ? 320 : 240, easing: 'cubic-bezier(.16,1,.3,1)', fill: opening ? 'none' : 'forwards' });
    return run.finished.then(() => run, () => run);
  }
  /** More vehicles have arrived: an open panel shows them. */
  const refresh = () => { if (panel?.open) draw(true); };
  /** Back into the card. The keyboard returns to the card, redrawn or not. */
  function close() {
    if (!panel?.open || closing) return closing;
    const field = spec.field;
    closing = grow(false).then(run => {
      panel.close();
      run?.cancel?.();
      watch?.disconnect();
      list().replaceChildren();
      closing = null;
      cardOf(field)?.focus({ preventScroll: true });
    });
    return closing;
  }
  /** A card was taken: keep it for next time, then leave. */
  function took(b) {
    const spec_ = specs.get(b.dataset.pkField);
    if (spec_?.recent && b.dataset.id) remember(spec_.side, b.dataset.id, Number(b.dataset.rank));
    after = close();
  }
  /** The page has redrawn after a pick: give the keyboard to the card that now says it. */
  async function done(field) {
    await after;
    after = null;
    cardOf(field)?.focus({ preventScroll: true });
  }

  doc.addEventListener('click', e => {
    const opener = e.target.closest?.('[data-pk-open]');
    if (opener) return open(opener.dataset.pkOpen);
    const tile = e.target.closest?.('.pk-recent button');
    if (tile) took(tile);
  });

  /** '/' on a page with a card: the panel, for the vehicle on top. */
  const slash = () => { const first = doc.querySelector('#controls [data-pk-open]:not(:disabled)'); if (first) open(first.dataset.pkOpen); return Boolean(first); };

  global.KobePicker = Object.freeze({ card, open, done, slash, plain, refresh });
})(window);
