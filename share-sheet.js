// A tiny layout kit for tall canvas images. Views record drawing operations on a Sheet (text is measured for
// real, nothing is painted), so the height is known before a canvas exists. paint() then replays them in short
// slices, which keeps the page responsive, and checks that the canvas really took the pixels.

export const W = 1080; // logical width; the file is W × scale pixels wide
export const PAD = 56;
export const INNER = W - 2 * PAD;

const FALLBACK = '"Noto Sans SC","Microsoft YaHei UI","PingFang SC","Hiragino Sans","Yu Gothic UI","Malgun Gothic","Apple SD Gothic Neo","Segoe UI","Segoe UI Symbol","Apple Symbols","Noto Sans Symbols 2",sans-serif';
export const SANS = '"WT Tags","Noto Sans SC Web",' + FALLBACK;
export const WIDE = '"WT Tags","Archivo Web","Noto Sans SC Web",' + FALLBACK;

// ── Colour ──────────────────────────────────────────────────────────────────────────────────────
const parse = css => {
  const c = document.createElement('canvas');
  c.width = c.height = 1;
  const x = c.getContext('2d', { willReadFrequently: true });
  x.fillStyle = css;
  x.fillRect(0, 0, 1, 1);
  return [...x.getImageData(0, 0, 1, 1).data.slice(0, 3)];
};
const lum = c => c.map(v => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
export const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)]; return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
export const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
export const rgb = (c, a = 1) => (a === 1 ? `rgb(${c.join(',')})` : `rgba(${c.join(',')},${a})`);

/** Site tokens, read when an image is made. The user picks --accent, so nothing here may assume it is yellow. */
export function theme() {
  const css = getComputedStyle(document.documentElement);
  const get = (name, or) => parse(css.getPropertyValue(name).trim() || or);
  const bg = get('--bg', '#111');
  const accent = get('--accent', '#FFF100');
  // Lines and marks in the accent colour sit on the dark ground: lift a dark accent until it reads.
  let mark = accent;
  for (let i = 0; i < 12 && contrast(mark, bg) < 6; i++) mark = mix(mark, [255, 255, 255], 0.14);
  let on = get('--on-accent', '#050505');
  if (contrast(on, accent) < 4.5) on = contrast([5, 5, 5], accent) >= contrast([255, 255, 255], accent) ? [5, 5, 5] : [255, 255, 255];
  return {
    bg, accent, mark, on, surface: get('--surface', '#161616'), raised: get('--surface-2', '#1F1F1F'), line: get('--line', '#2C2C2C'),
    edge: get('--edge', '#3D3D3D'), text: get('--text', '#F2F2F2'), body: get('--body', '#C8C8C8'), muted: get('--muted', '#949494'),
    plate: parse('#E4E5E0'), onPlate: parse('#181818') /* the picture keeps its light fills; the page has none */, pos: get('--pos', '#53E394'), neg: get('--neg', '#FF5A5E'),
    ally: get('--viz-cyan', '#56dffa'), enemy: get('--viz-coral', '#ff8b7b'),
  };
}

// ── Glyph check: a character none of the fonts has is drawn as a box. Such characters are left out. ─
let probe = null;
const seen = new Map();
function hasGlyph(ch, font) {
  if (/^[\u0020-\u024f\u0400-\u04ff\u3000-\u30ff\u4e00-\u9fff\uac00-\ud7a3]$/u.test(ch)) return true;
  if (/^[\p{Co}\p{Cn}\p{Cc}]$/u.test(ch)) return false;
  if (seen.has(ch)) return seen.get(ch);
  if (!probe) {
    const c = document.createElement('canvas');
    c.width = c.height = 40;
    probe = c.getContext('2d', { willReadFrequently: true });
  }
  const shot = s => {
    probe.clearRect(0, 0, 40, 40);
    probe.font = '24px ' + font;
    probe.fillText(s, 4, 30);
    return probe.getImageData(0, 0, 40, 40).data.join();
  };
  const ok = /^[\p{M}\p{Cf}\p{Z}]$/u.test(ch) || shot(ch) !== shot('\u{10FFFF}');
  seen.set(ch, ok);
  return ok;
}
export const drawable = s => Array.from(String(s ?? '').normalize('NFC')).filter(ch => hasGlyph(ch, SANS)).join('').trim();

/** Archivo only covers Latin: a name with any other script is set in one face instead of two. */
export const nameFace = s => (/^[\u0020-\u024f]*$/.test(s) ? WIDE : SANS);

// ── Studio: a zero-size frame that holds nothing but the site's two font families ───────────────
// A character that needs one more font file would make the whole page lay itself out again. In a frame of its
// own that costs nothing; the finished canvas simply moves into the page.
let room = null;
function studio() {
  return room ||= (async () => {
    try {
      const frame = document.createElement('iframe');
      frame.setAttribute('aria-hidden', 'true');
      frame.tabIndex = -1;
      frame.title = '';
      frame.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;border:0;visibility:hidden';
      document.body.append(frame);
      const doc = frame.contentDocument, css = [];
      for (const sheet of document.styleSheets) {
        let rules = [];
        try { rules = sheet.cssRules; } catch { continue; }
        for (const r of rules) {
          if (r.constructor.name !== 'CSSFontFaceRule' || !/WT Tags|Archivo Web|Noto Sans SC Web/.test(r.style.getPropertyValue('font-family'))) continue;
          css.push(r.cssText.replace(/url\(["']?([^"')]+)["']?\)/g, (_, u) => `url("${new URL(u, sheet.href || document.baseURI).href}")`));
        }
      }
      if (!doc?.fonts || !css.length) throw Error('no frame');
      doc.head.append(Object.assign(doc.createElement('style'), { textContent: css.join('\n') }));
      return doc;
    } catch { return document; }
  })();
}

// ── Sheet ───────────────────────────────────────────────────────────────────────────────────────
/** Break opportunities: Latin words with their digits and signs, otherwise single CJK characters, or whole
    Chinese words where the browser knows them (headlines). A number keeps its unit. */
function words(s, whole) {
  const parts = s.match(/前 [\d.]+%|全服(?: 2\.63)?|同机型(?:平均)?|活到最后|全场(?:并列)?最多|[\u0021-\u024f\u0400-\u04ff]+(?: (?:km|m|架|发|场|局|人|分|秒|II|III|IV|V)(?![\u0021-\u024f]))?|\s+|(?:(?!全服|同机型|活到最后|全场)[^\s\u0021-\u024f\u0400-\u04ff])+|[^]/gu) || [];
  const cut = whole && Intl.Segmenter ? new Intl.Segmenter('zh', { granularity: 'word' }) : null;
  return parts.flatMap(p => (/^(?:前 |同机型|活到最后$|全场|全服|[\s\u0021-\u024f\u0400-\u04ff])/.test(p) ? [p] : cut ? [...cut.segment(p)].map(x => x.segment) : Array.from(p)));
}
const NO_START = /^[，。、；：！？）」』】》%·…,.;:!?)\]]/;
const widths = new Map(); // font + text → width, filled in slices before the real layout pass
export class Sheet {
  /** draft: guess widths and only note what will have to be measured. */
  constructor(t, doc, draft = null) {
    this.t = t;
    this.draft = draft;
    this.ops = [];
    this.words = []; // every string drawn, for tests and for the image's text alternative
    this.fonts = new Map();
    this.sections = []; // [title, y] of every block, so the preview can go to one
    this.doc = doc;
    this.m = doc.createElement('canvas').getContext('2d');
  }

  op(fn) { this.ops.push(fn); }
  font(size, weight, face) { return `${weight} ${size}px ${face}`; }

  width(s, size, { weight = 400, face = SANS, track = 0 } = {}) {
    const font = this.font(size, weight, face), key = font + '\n' + s, extra = track * s.length;
    if (this.draft) {
      this.draft.set(key, [font, s]);
      if (!widths.has(key)) return size * [...s].reduce((w, c) => w + (c > '\u2e7f' ? 1 : face === WIDE ? 0.7 : 0.55), 0) + extra;
    }
    let w = widths.get(key);
    if (w === undefined) { this.m.font = font; widths.set(key, w = this.m.measureText(s).width); }
    return w + extra;
  }

  /** One line at a baseline. `max` shrinks to `min` px, then cuts with an ellipsis. Returns the drawn width. */
  text(s, x, y, { size = 24, weight = 400, face = SANS, color = this.t.text, align = 'left', max = 0, min = size, track = 0 } = {}) {
    s = String(s);
    const o = { weight, face, track };
    let w = this.width(s, size, o);
    while (max && w > max && size > min) { size = Math.max(min, size - 1); w = this.width(s, size, o); }
    if (max && w > max) {
      const all = Array.from(s);
      while (all.length > 1 && w > max) { all.pop(); s = all.join('').trimEnd() + '…'; w = this.width(s, size, o); }
    }
    const font = this.font(size, weight, face);
    this.need(font, s);
    this.words.push(s);
    const left = align === 'right' ? x - w : align === 'center' ? x - w / 2 : x;
    const fill = Array.isArray(color) ? rgb(color) : color;
    this.op(c => {
      c.font = font;
      c.fillStyle = fill;
      if (track) c.letterSpacing = track + 'px';
      c.fillText(s, left, y);
      if (track) c.letterSpacing = '0px';
    });
    return w;
  }

  need(font, s) {
    if (!this.fonts.has(font)) this.fonts.set(font, new Set());
    const set = this.fonts.get(font);
    for (const ch of s) set.add(ch);
  }

  /** Wrapped text. runs: a string, or [{ t, color, weight }]. y is the first baseline; returns the last one. */
  para(runs, x, y, max, { size = 24, lh = 1.5, color = this.t.body, weight = 400, face = SANS, lines = 0, balance = false } = {}) {
    const list = typeof runs === 'string' ? [{ t: runs }] : runs;
    const parts = [];
    for (const r of list) {
      const st = { color: r.color || color, weight: r.weight || weight };
      for (const t of words(String(r.t), balance)) parts.push({ t, st, w: this.width(t, size, { weight: st.weight, face }) });
    }
    const wrap = room => {
      const rows = [[]];
      let w = 0;
      for (const p of parts) {
        const row = rows[rows.length - 1];
        if (w + p.w > room && row.length && !NO_START.test(p.t)) {
          if (/^\s+$/.test(p.t)) continue;
          rows.push([p]);
          w = p.w;
        } else { row.push(p); w += p.w; }
      }
      return rows;
    };
    let rows = wrap(max);
    if (balance && rows.length > 1) { // headline: lines of similar length instead of a stray last word
      for (let room = max - 16; room > max * 0.5; room -= 16) {
        const next = wrap(room);
        if (next.length > rows.length) break;
        rows = next;
      }
    }
    if (lines && rows.length > lines) {
      rows.length = lines;
      rows[lines - 1].push({ t: '…', st: rows[lines - 1].at(-1).st, w: 0 });
    }
    this.words.push(list.map(r => r.t).join(''));
    rows.forEach((row, i) => {
      let at = x;
      for (let j = 0; j < row.length;) { // neighbours with the same style are drawn together, so kerning holds
        const st = row[j].st;
        let s = '';
        while (j < row.length && row[j].st === st) s += row[j++].t;
        const font = this.font(size, st.weight, face), left = at, base = y + i * size * lh;
        this.need(font, s);
        this.op(c => { c.font = font; c.fillStyle = rgb(st.color); c.fillText(s, left, base); });
        at += this.width(s, size, { weight: st.weight, face });
      }
    });
    return y + (rows.length - 1) * size * lh;
  }

  rect(x, y, w, h, color, a = 1) { this.op(c => { c.fillStyle = rgb(color, a); c.fillRect(x, y, w, h); }); }
  hair(x1, y1, x2, y2, color = this.t.line, w = 1, a = 1) {
    this.op(c => { c.strokeStyle = rgb(color, a); c.lineWidth = w; c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke(); });
  }
  poly(points, color, a = 1) {
    this.op(c => { c.fillStyle = rgb(color, a); c.beginPath(); points.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath(); c.fill(); });
  }
  disc(x, y, r, color, ring = null, rw = 2) {
    this.op(c => { c.beginPath(); c.arc(x, y, r, 0, 7); if (color) { c.fillStyle = rgb(color); c.fill(); } if (ring) { c.strokeStyle = rgb(ring); c.lineWidth = rw; c.stroke(); } });
  }

  /** Largest box for a picture that never enlarges its pixels. */
  fit(img, maxW, maxH, scale = 2) {
    const k = Math.min(maxW / img.naturalWidth, maxH / img.naturalHeight, 1 / scale);
    return [img.naturalWidth * k, img.naturalHeight * k];
  }
  image(img, x, y, w, h, { round = false, alpha = 1 } = {}) {
    this.op(c => {
      c.save();
      c.globalAlpha = alpha;
      c.imageSmoothingQuality = 'high';
      if (round) { c.beginPath(); c.arc(x + w / 2, y + h / 2, w / 2, 0, 7); c.clip(); }
      c.drawImage(img, x, y, w, h);
      c.restore();
    });
  }
}

/** Run a view twice: once to learn which characters each font needs, once with the real fonts. */
export async function compose(view, t) {
  const doc = await studio(), asked = new Map(), first = new Sheet(t, doc, asked);
  view(first);
  if (doc.fonts?.load) {
    const jobs = [...first.fonts].map(([font, set]) => doc.fonts.load(font, [...set].join('')).catch(() => null));
    await Promise.race([Promise.all(jobs), new Promise(r => setTimeout(r, 12000))]);
  }
  // The first use of a font costs the most: measure in slices, then lay out from the results.
  widths.clear();
  const pen = first.m;
  let slice = performance.now();
  for (const [key, [font, s]] of asked) {
    pen.font = font;
    widths.set(key, pen.measureText(s).width);
    if (performance.now() - slice > 10) { await breathe(); slice = performance.now(); }
  }
  const sheet = new Sheet(t, doc);
  sheet.height = Math.ceil(view(sheet));
  return sheet;
}

// ── Survey contours: our own terrain, one per image kind ────────────────────────────────────────
function terrain(seed) {
  let s = seed * 9301 + 49297;
  const rnd = () => (s = (s * 9301 + 49297) % 233280) / 233280;
  const hills = Array.from({ length: 7 }, () => [rnd() * 6.28, 0.0011 + rnd() * 0.0032, rnd() * 6.28, 0.35 + rnd() * 0.65]);
  return (x, y) => {
    let v = 0;
    for (const [dir, f, ph, a] of hills) v += a * Math.sin((x * Math.cos(dir) + y * Math.sin(dir)) * f * 1.9 + ph + 0.9 * Math.sin(y * f * 0.7 + ph * 2));
    return v;
  };
}
/** Contour lines of one horizontal band as [level, Path2D-ready segment list]. */
export function contourBand(seed, x0, y0, w, h, step = 9, levels = 15) {
  const f = terrain(seed), nx = Math.ceil(w / step), ny = Math.ceil(h / step), g = [];
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) g.push(f(x0 + i * step, y0 + j * step));
  const out = [];
  for (let l = 0; l < levels; l++) {
    const z = -3.2 + 6.4 * l / (levels - 1), seg = [];
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        const a = g[j * (nx + 1) + i], b = g[j * (nx + 1) + i + 1], c = g[(j + 1) * (nx + 1) + i + 1], d = g[(j + 1) * (nx + 1) + i];
        if ((a > z) === (b > z) && (b > z) === (c > z) && (c > z) === (d > z)) continue;
        const x = x0 + i * step, y = y0 + j * step, p = [];
        if ((a > z) !== (b > z)) p.push([x + step * (z - a) / (b - a), y]);
        if ((b > z) !== (c > z)) p.push([x + step, y + step * (z - b) / (c - b)]);
        if ((d > z) !== (c > z)) p.push([x + step * (z - d) / (c - d), y + step]);
        if ((a > z) !== (d > z)) p.push([x, y + step * (z - a) / (d - a)]);
        for (let k = 0; k + 1 < p.length; k += 2) seg.push(p[k], p[k + 1]);
      }
    }
    if (seg.length) out.push([l, seg]);
  }
  return out;
}
export function strokeContours(c, bands, color, a, w) {
  c.strokeStyle = rgb(color, a);
  c.lineCap = 'round';
  for (const [l, seg] of bands) {
    c.lineWidth = l % 5 === 0 ? w * 1.7 : w;
    c.beginPath();
    for (let i = 0; i < seg.length; i += 2) { c.moveTo(seg[i][0], seg[i][1]); c.lineTo(seg[i + 1][0], seg[i + 1][1]); }
    c.stroke();
  }
  c.lineCap = 'butt';
}

// ── Painting ────────────────────────────────────────────────────────────────────────────────────
// iOS Safari gives a blank canvas above 16,777,216 pixels, other browsers above 16,384 per side.
const IOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (/Mac/.test(navigator.platform || '') && navigator.maxTouchPoints > 1);
export function pickScale(height, limit = IOS ? 16777216 : 268435456) {
  const s = Math.min(2, Math.sqrt(limit / (W * height)), 16384 / height);
  return s >= 2 ? 2 : Math.floor(s * 100) / 100;
}
const breathe = () => new Promise(r => { const c = new MessageChannel(); c.port1.onmessage = r; c.port2.postMessage(0); });

/** Paint a composed sheet. Retries at a lower scale when the browser refuses the canvas. */
export async function paint(sheet, { seed = 1, limit, onProgress = () => {}, cancelled = () => false } = {}) {
  let scale = pickScale(sheet.height, limit);
  const { t } = sheet, H = sheet.height;
  for (; scale > 0.4; scale = Math.floor(scale * 80) / 100) {
    const canvas = sheet.doc.createElement('canvas');
    canvas.width = Math.round(W * scale);
    canvas.height = Math.round(H * scale);
    // Kept in main memory: reading a canvas this size back from the GPU for the PNG would freeze the page.
    const c = canvas.getContext('2d', { willReadFrequently: true });
    if (!c) continue;
    c.fillStyle = rgb(t.bg);
    c.fillRect(0, 0, canvas.width, canvas.height);
    let took = false;
    try { took = c.getImageData(canvas.width - 1, canvas.height - 1, 1, 1).data[3] === 255; } catch { /* no memory */ }
    if (!took) { canvas.width = canvas.height = 0; continue; }
    c.setTransform(canvas.width / W, 0, 0, canvas.height / H, 0, 0);
    c.textBaseline = 'alphabetic';
    const BAND = 270, bands = Math.ceil(H / BAND), total = bands + sheet.ops.length;
    let done = 0, told = 0, slice = performance.now();
    const rest = async () => {
      done++;
      c.getImageData(0, 0, 1, 1); // browsers queue drawing calls: make this one happen inside its own slice
      if (performance.now() - slice < 14) return true;
      if (performance.now() - told > 120) { told = performance.now(); onProgress(done / total); }
      await breathe();
      slice = performance.now();
      return !cancelled();
    };
    for (let i = 0; i < bands; i++) {
      strokeContours(c, contourBand(seed, 0, i * BAND, W, Math.min(BAND, H - i * BAND)), t.text, 0.055, 1);
      if (!await rest()) return null;
    }
    for (const op of sheet.ops) {
      op(c);
      if (!await rest()) return null;
    }
    onProgress(1);
    return { canvas, scale: canvas.width / W };
  }
  throw Error('这台设备的内存不够画这张图，换更短的时间范围再试');
}

export const toBlob = canvas => new Promise((ok, no) => {
  try { canvas.toBlob(b => (b ? ok(b) : no(Error('浏览器没能把图片编码成 PNG'))), 'image/png'); } catch (err) { no(err); }
});
