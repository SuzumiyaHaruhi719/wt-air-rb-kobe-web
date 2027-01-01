/* Pictures of aircraft and weapons.
   The files are published with the replay player (same origin on the live site), never in this repository.
   index.json: { v, units: { id: bits }, weapons: { id: bits }, alias: { siteId: fileId } }. Bits:
     1 small   unit/<id>.webp     512 x 256     weapon/<id>.webp     256 x 256
     2 large   unit-hd/<id>.webp  2048 x 1024   weapon-hd/<id>.webp  1024 x 1024
     4 row     unit-xs/<id>.webp  160 x 80      weapon-xs/<id>.webp  80 x 80
   Every picture has a transparent background.

   <k-art unit="f_15ex"></k-art> / <k-art weapon="us_aim_120d"></k-art> is the one picture component of the site:
   - the box has its final size from the first frame (--art-h, set by the page), so nothing moves when a picture arrives;
   - it downloads only when it is about to be seen, and only the smallest file that is sharp in this box;
   - a picture seen before is there at once, a new one fades in, and a changed one replaces the old one in place;
   - with no picture (or no library) a quiet outline keeps the box. The name beside it stays text; screen readers skip it. */
(function (global) {
  'use strict';
  const LIVE = 'https://suzumiyaharuhi719.github.io/kobe-viewer/art/';
  const base = () => global.KOBE_ART_BASE || LIVE;
  const SIZES = { xs: [4, '-xs'], sm: [1, ''], hd: [2, '-hd'] };
  const WIDTH = { unit: { xs: 160, sm: 512 }, weapon: { xs: 80, sm: 256 } };
  let index = null, job = null, labels = null;

  // Replays name a weapon by its label ("AIM-120C-5"), not its id: compare letters and digits only, without the country and the nickname.
  const plain = s => s.toLowerCase().replace(/^(us|su|cn|fr|il|de|ir|jp|swd|sws|uk|it|br|ro)_/, '').replace(/[_ -]?(sidewinder|sparrow|falcon|dogfight|ejection|matra).*$/, '').replace(/[^a-z0-9]/g, '');
  function byLabel(text) {
    if (!labels) {
      labels = new Map();
      for (const id of [...Object.keys(index.weapons), ...Object.keys(index.alias)]) if (!labels.has(plain(id))) labels.set(plain(id), id);
    }
    return labels.get(plain(text));
  }

  /** Load the list of pictures once. Resolves to null when it can't be read; pages then show no picture. */
  function ready() {
    return job ||= fetch(base() + 'index.json')
      .then(r => { if (!r.ok) throw Error('HTTP ' + r.status); return r.json(); })
      .then(j => (index = j))
      .catch(() => { job = null; return null; });
  }

  /** Address of a picture, or null when there is none. kind: 'unit' | 'weapon'; id: site id (weapons also by label); size: 'xs' | 'sm' | 'hd'. */
  function url(kind, id, size = 'sm') {
    const list = index?.[kind + 's'], find = x => index.alias?.[x] || x;
    if (!list) return null;
    let file = find(String(id ?? '').toLowerCase());
    if (kind === 'weapon' && file && !Object.hasOwn(list, file)) file = find(byLabel(file) || file);
    const [bit, dir] = SIZES[size] || SIZES.sm;
    if (!Object.hasOwn(list, file) || !(list[file] & bit)) return null;
    return `${base()}${kind}${dir}/${encodeURIComponent(file)}.webp?v=${encodeURIComponent(index.v)}`;
  }

  /** The picture as a decoded image that a canvas may read back, best size first. Null when there is none. */
  async function image(kind, id, size = 'hd') {
    await ready();
    for (const s of size === 'hd' ? ['hd', 'sm'] : ['sm']) {
      const src = url(kind, id, s);
      if (!src) continue;
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.src = src;
      try { await img.decode(); return img; } catch { /* try the next size */ }
    }
    return null;
  }

  /** Which cells of a picture are covered: { cols, rows, mask, box: [left, top, right, bottom] as shares }. Null when it can't be read. */
  const outlines = new Map();
  function outline(kind, id) {
    const key = kind + ':' + id;
    if (!outlines.has(key)) outlines.set(key, (async () => {
      await ready();
      const src = url(kind, id, 'xs') || url(kind, id, 'sm');
      if (!src) return null;
      const img = new Image(), rows = 40, cols = kind === 'weapon' ? 40 : 80;
      img.crossOrigin = 'anonymous';
      img.src = src;
      try {
        await img.decode();
        const c = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
        c.canvas.width = cols; c.canvas.height = rows;
        c.drawImage(img, 0, 0, cols, rows);
        const a = c.getImageData(0, 0, cols, rows).data, mask = new Uint8Array(cols * rows);
        let l = cols, t = rows, r = 0, b = 0;
        for (let i = 0; i < mask.length; i++) if (a[i * 4 + 3] > 60) { const x = i % cols, y = i / cols | 0; mask[i] = 1; l = Math.min(l, x); r = Math.max(r, x + 1); t = Math.min(t, y); b = Math.max(b, y + 1); }
        return r ? { cols, rows, mask, box: [l / cols, t / rows, r / cols, b / rows] } : null;
      } catch { return null; }
    })());
    return outlines.get(key);
  }

  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
  /** Markup of one picture. cls picks the slot size in the page's stylesheet. */
  const html = (kind, id, cls = '') => `<k-art ${kind === 'weapon' ? 'weapon' : 'unit'}="${esc(id)}"${cls ? ` class="${esc(cls)}"` : ''} aria-hidden="true"></k-art>`;

  global.KobeArt = Object.freeze({ ready, url, image, outline, html });
  if (!global.customElements || customElements.get('k-art')) return;

  // An outline as a mask, so it takes the text colour of wherever it stands.
  const shape = d => `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="${d}"/></svg>`)}")`;
  const PLANE = shape('m2 15 8-6 1-5 1-2 1 2 1 5 8 6v2l-8-2-1 4 3 2v1l-4-1-4 1v-1l3-2-1-4-8 2z');
  const ROUND = shape('M20.5 3.5 17 4.6 7.7 13.9 4 14.4l-1 1 2.8 1L3.5 18.700l1.800 1.800 2.300-2.300 1 2.800 1-1 .5-3.700L19.400 7z');
  const css = `
    :host { display: inline-block; flex: none; position: relative; width: calc(var(--art-h, 32px) * var(--art-ratio, 2)); height: var(--art-h, 32px); vertical-align: middle; pointer-events: none; contain: strict; }
    :host([weapon]) { --art-ratio: 1; }
    :host([hidden]) { display: none; }
    :host(.fl-art) { --art-h: 28px; --art-outline: 0; margin: -6px 6px -6px 0; }
    @container (max-width: 560px) { :host(.fl-art) { --art-h: 26px; position: absolute; left: 4px; top: 25px; margin: 0; } } /* narrow log: under the time */
    img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: contain; filter: brightness(var(--art-light, 1.18)); }
    img.new { animation: in 180ms ease-out; }
    i { position: absolute; inset: 0; background: currentColor; opacity: var(--art-outline, .16); -webkit-mask: ${PLANE} center / auto 62% no-repeat; mask: ${PLANE} center / auto 62% no-repeat; }
    :host([weapon]) i { -webkit-mask-image: ${ROUND}; mask-image: ${ROUND}; }
    @keyframes in { from { opacity: 0; } }
    @media (prefers-reduced-motion: reduce) { img.new { animation: none; } }`;
  let sheet = null;
  const loaded = new Set(), failed = new Set();

  // One request for the list however many boxes ask; after a failure the next try waits a minute.
  let list = null;
  const listed = () => list ||= ready().then(j => { if (!j) setTimeout(() => { list = null; }, 60000); return j; });

  const near = new IntersectionObserver(entries => {
    for (const e of entries) if (e.isIntersecting) { near.unobserve(e.target); e.target.show(); }
  }, { rootMargin: '48px 0px' });

  class Art extends HTMLElement {
    static observedAttributes = ['unit', 'weapon'];
    connectedCallback() {
      if (!this.shadowRoot) {
        const root = this.attachShadow({ mode: 'open' });
        if (!sheet) { sheet = new CSSStyleSheet(); sheet.replaceSync(css); }
        root.adoptedStyleSheets = [sheet];
      }
      this.look();
    }
    disconnectedCallback() { near.unobserve(this); }
    attributeChangedCallback(name, old, now) { if (this.shadowRoot && old !== now && this.isConnected) this.look(); }

    // A picture the page has already shown needs no waiting: a sorted or redrawn list keeps its pictures.
    look() {
      const src = index && this.pick();
      if (src && loaded.has(src)) this.put(src, false);
      else near.observe(this);
    }
    pick() {
      const kind = this.hasAttribute('weapon') ? 'weapon' : 'unit', id = this.getAttribute(kind), full = WIDTH[kind];
      const need = this.offsetWidth * (global.devicePixelRatio || 1);
      const order = need <= full.xs * 1.25 ? ['xs', 'sm', 'hd'] : need <= full.sm * 1.35 ? ['sm', 'hd', 'xs'] : ['hd', 'sm', 'xs'];
      for (const size of order) { const src = url(kind, id, size); if (src && !failed.has(src)) return src; }
      return null;
    }
    async show() {
      if (!(this.getAttribute('weapon') || this.getAttribute('unit'))) return; // not decided yet: an empty box, no outline
      await listed();
      if (!this.isConnected) return;
      const src = index && this.pick();
      if (src) this.put(src, !loaded.has(src)); else this.none();
    }
    put(src, fresh) {
      if (this.src === src) return;
      this.src = src;
      const img = new Image();
      img.alt = '';
      img.decoding = fresh ? 'async' : 'sync';
      const swap = () => { if (this.src === src) this.shadowRoot.replaceChildren(img); };
      img.onload = () => { loaded.add(src); swap(); };
      img.onerror = () => { failed.add(src); if (this.src === src) { this.src = null; this.show(); } };
      if (fresh) img.className = 'new';
      img.src = src;
      if (!fresh) swap();
    }
    none() { this.src = null; this.shadowRoot.replaceChildren(document.createElement('i')); }
  }
  customElements.define('k-art', Art);
})(window);
