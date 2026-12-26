/* Canonical KOBE shared site chrome, active nav sync, timezone engine & top-layer toast */
(function (global) {
  'use strict';

  const TZ_STORAGE_KEY = 'kobe_tz';
  const LEGACY_TZ_KEY = 'pilot_zone';
  const DEFAULT_TZ = 'Asia/Shanghai';

  const TZ_OPTIONS = [
    { value: 'Asia/Shanghai', label: '北京时间 (UTC+8)', short: '北京时间' },
    { value: 'America/New_York', label: '美东时间 (ET)', short: '美东时间' },
    { value: 'Europe/Berlin', label: '中欧时间 (CET)', short: '中欧时间' },
    { value: 'UTC', label: 'UTC (标准时)', short: 'UTC' },
    { value: 'local', label: '本地时区', short: '本地时间' },
  ];

  const TZ_MAP = new Map(TZ_OPTIONS.map(item => [item.value, item]));

  // 空战 and 陆战 are the top level: every section belongs to one of them (side) or to both. One list in one order,
  // so a section both have stays the same link when the visitor changes over.
  const SIDES = { air: '空战', ground: '陆战' };
  const NAV_ITEMS = [
    { key: 'kobe', label: '吃肉', href: './#kobe', title: '会进什么房，怎么排最容易吃肉',
      icon: '<circle cx="8" cy="8" r="5.5"/><path d="M8 1v2.5M8 12.5V15M1 8h2.5M12.5 8H15"/><circle cx="8" cy="8" r="1.4"/>' },
    { key: 'avoid', label: '避开天敌', href: './#avoid?battle=air', title: '怎么排最不容易遇到天敌',
      icon: '<path d="M8 1.6 2.8 3.8v4.1c0 3.4 2.2 5.7 5.2 6.6 3-.9 5.2-3.2 5.2-6.6V3.8L8 1.6Z"/>' },
    { key: 'combat', label: '强度榜', href: './#combat', title: '谁更强：战绩和 K/D 排行',
      icon: '<path d="M2.5 13.5V9.5M6.2 13.5V6M9.8 13.5V3.5M13.5 13.5V7.5"/>' },
    { key: 'tactical', side: 'air', label: '战术地图', href: './tactical.html', title: '每张空战地图该怎么飞',
      icon: '<path d="M1.8 3.6 5.8 2l4.4 1.6 4-1.6v10.4L10.2 14 5.8 12.4l-4 1.6V3.6Z"/><path d="M5.8 2v10.4M10.2 3.6V14"/>' },
    { key: 'tss', side: 'air', label: 'TSS 赛事', href: './tss.html', title: 'TSS 空战锦标赛的对阵和数据',
      icon: '<path d="M4.5 2.5h7v3.2a3.5 3.5 0 0 1-7 0V2.5Z"/><path d="M4.5 3.8H2.6v1.3a2.2 2.2 0 0 0 2 2.2M11.5 3.8h1.9v1.3a2.2 2.2 0 0 1-2 2.2M8 9.2v3M5.3 13.5h5.4"/>' },
    { key: 'squadron', side: 'ground', label: '联队战', href: './squadron.html', title: '联队、选手、载具的成绩和地图热力图',
      icon: '<path d="M2.75 14V2.25l4.5 2.25-4.5 2.25M13.25 14V2.25L8.75 4.5l4.5 2.25"/>' },
    { key: 'gtss', side: 'ground', label: '赛事', href: './ground-tss.html', title: '坦克、混合、海战 TSS 赛事',
      icon: '<path d="M4.5 2.5h7v3.2a3.5 3.5 0 0 1-7 0V2.5Z"/><path d="M4.5 3.8H2.6v1.3a2.2 2.2 0 0 0 2 2.2M11.5 3.8h1.9v1.3a2.2 2.2 0 0 1-2 2.2M8 9.2v3M5.3 13.5h5.4"/>' },
    { key: 'pilot', label: '飞行员', href: './pilot.html', title: '查一名飞行员或一个联队',
      icon: '<circle cx="7" cy="5.2" r="2.6"/><path d="M2.4 13.4c.5-2.4 2.3-3.8 4.6-3.8 1 0 1.9.2 2.6.7"/><circle cx="11.8" cy="11.5" r="2.1"/><path d="m13.3 13 1.4 1.4"/>' },
    // The replay player is a separate Pages repo on the same origin; it opens in this tab.
    { key: 'viewer', label: '回放', href: 'https://suzumiyaharuhi719.github.io/kobe-viewer/', title: '打开 WTCB / ACMI 录像，在网页里看',
      icon: '<rect x="1.75" y="2.5" width="12.5" height="9" rx="1.5"/><path d="M5.5 14h5M8 11.5V14"/><path d="M6.75 5.25v3.5L9.75 7Z"/>' },
  ];

  const VALID_NAV_KEYS = new Set(NAV_ITEMS.map(item => item.key));

  // 联队战 is offered only when the published snapshot has its data (pages_meta.sqb), so nothing asks for a missing
  // sqb/index.json. The last answer is remembered: the entry is there from the first paint on the next page.
  const SQB_KEY = 'kobe_sqb';
  let squadronOn = false;
  try { squadronOn = global.localStorage?.getItem(SQB_KEY) === '1'; } catch {}
  const markSquadron = () => global.document?.documentElement?.classList?.toggle('has-sqb', squadronOn);
  markSquadron();
  // 陆战赛事 the same way (pages_meta.gtss).
  const GTSS_KEY = 'kobe_gtss';
  let gtssOn = false;
  try { gtssOn = global.localStorage?.getItem(GTSS_KEY) === '1'; } catch {}
  const markGtss = () => global.document?.documentElement?.classList?.toggle('has-gtss', gtssOn);
  markGtss();
  // 避开天敌 of 陆战 the same way (pages_meta.gavoid). 空战 always has it.
  const GAVOID_KEY = 'kobe_gavoid';
  let gavoidOn = false;
  try { gavoidOn = global.localStorage?.getItem(GAVOID_KEY) === '1'; } catch {}
  const markGavoid = () => global.document?.documentElement?.classList?.toggle('has-gavoid', gavoidOn);
  markGavoid();

  // The side on screen. kobeSide() in the head of every page finds it before the first paint: from the address, else
  // from this step of the history, this tab, or the last choice in this browser.
  const SIDE_KEY = 'kobe_side';
  let side = global.document?.documentElement?.dataset?.side === 'ground' ? 'ground' : 'air', sideHandler = null;
  const sideStore = (where, value) => { try { global[where]?.setItem(SIDE_KEY, value); } catch {} };
  const onSide = (item, at = side) => !item.side || item.side === at;
  /** Where a section leads on one side. The air address stays short unless this browser would read it as 陆战. */
  function navHref(item, at = side) {
    if (item.key === 'avoid') return './#avoid?battle=' + at; // without its side the address means 空战
    const [air, ground] = { kobe: ['battle=air', 'battle=ground'], combat: ['board=aircraft', 'board=ground'] }[item.key] || [];
    if (!air) return item.href;
    if (at === 'ground') return item.href + '?' + ground;
    let last = ''; try { last = global.localStorage?.getItem(SIDE_KEY); } catch {}
    return item.href + (last === 'ground' || side === 'ground' ? '?' + air : '');
  }

  function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, ch => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    }[ch]));
  }

  function resolveLocalIana() {
    try {
      const resolved = Intl.DateTimeFormat().resolvedOptions().timeZone;
      if (resolved && typeof resolved === 'string') return resolved;
    } catch {}
    return 'UTC';
  }

  function normalizeTz(candidate) {
    const raw = String(candidate ?? '').trim();
    if (TZ_MAP.has(raw)) return raw;
    return '';
  }

  function readStorage(key) {
    try {
      if (typeof localStorage !== 'undefined') return localStorage.getItem(key);
    } catch {}
    return null;
  }

  function writeStorage(key, value) {
    try {
      if (typeof localStorage !== 'undefined') localStorage.setItem(key, value);
    } catch {}
  }

  let currentTz = DEFAULT_TZ;
  (function initTimezoneState() {
    const primary = normalizeTz(readStorage(TZ_STORAGE_KEY));
    if (primary) {
      currentTz = primary;
      const legacyVal = primary === 'local' ? resolveLocalIana() : primary;
      if (readStorage(LEGACY_TZ_KEY) !== legacyVal) writeStorage(LEGACY_TZ_KEY, legacyVal);
      return;
    }
    const legacy = normalizeTz(readStorage(LEGACY_TZ_KEY));
    if (legacy) {
      currentTz = legacy;
      writeStorage(TZ_STORAGE_KEY, legacy);
      return;
    }
    currentTz = DEFAULT_TZ;
  })();

  function getTz() {
    return currentTz;
  }

  function ianaTz(tz = currentTz) {
    const norm = normalizeTz(tz) || currentTz;
    if (norm === 'local') return resolveLocalIana();
    return norm;
  }

  function shortLabel(tz = currentTz) {
    const norm = normalizeTz(tz) || currentTz;
    return TZ_MAP.get(norm)?.short || '北京时间';
  }

  const formatterCache = new Map();
  function getFormatter(zoneIana, withSeconds) {
    const cacheKey = zoneIana + (withSeconds ? ':sec' : ':min');
    let fmt = formatterCache.get(cacheKey);
    if (!fmt) {
      try {
        fmt = new Intl.DateTimeFormat('zh-CN', {
          timeZone: zoneIana,
          hourCycle: 'h23',
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
          ...(withSeconds ? { second: '2-digit' } : {}),
        });
      } catch {
        fmt = new Intl.DateTimeFormat('zh-CN', {
          timeZone: 'UTC',
          hourCycle: 'h23',
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
          ...(withSeconds ? { second: '2-digit' } : {}),
        });
      }
      formatterCache.set(cacheKey, fmt);
    }
    return fmt;
  }

  function formatTime(epochSec, opts = {}) {
    if (epochSec == null || epochSec === '') return '—';
    const rawNum = epochSec instanceof Date ? epochSec.getTime() / 1000 : Number(epochSec);
    if (!Number.isFinite(rawNum) || rawNum <= 0) return '—';
    const ms = rawNum > 1e11 ? rawNum : rawNum * 1000;

    const tz = opts.tz ? (normalizeTz(opts.tz) || currentTz) : currentTz;
    const zoneIana = ianaTz(tz);
    const dateOnly = Boolean(opts.dateOnly);
    const withYear = opts.withYear !== undefined ? Boolean(opts.withYear) : opts.style !== 'short';
    const withZone = opts.withZone !== undefined ? Boolean(opts.withZone) : !dateOnly;
    const withSeconds = Boolean(opts.withSeconds);
    const sep = opts.separator || '-';

    const parts = {};
    for (const part of getFormatter(zoneIana, withSeconds).formatToParts(new Date(ms))) {
      if (part.type !== 'literal') parts[part.type] = part.value;
    }

    const dateStr = withYear
      ? `${parts.year}${sep}${parts.month}${sep}${parts.day}`
      : `${parts.month}${sep}${parts.day}`;

    if (dateOnly) {
      return withZone ? `${dateStr} ${shortLabel(tz)}` : dateStr;
    }

    const timeStr = withSeconds
      ? `${parts.hour}:${parts.minute}:${parts.second}`
      : `${parts.hour}:${parts.minute}`;
    const core = `${dateStr} ${timeStr}`;
    return withZone ? `${core} ${shortLabel(tz)}` : core;
  }

  const tzListeners = new Set();
  let footerEpochSec = null;
  let footerPrefix = '最近同步 ';

  function renderFooterSync() {
    if (footerEpochSec == null || typeof document === 'undefined') return;
    const el = document.getElementById('siteFooterSync'), when = document.querySelector('.site-status__when');
    if (el) el.textContent = footerPrefix + formatTime(footerEpochSec);
    if (when) when.textContent = footerPrefix.trim() + ' ' + formatTime(footerEpochSec, { withZone: false });
  }

  function syncTzSelects() {
    if (typeof document === 'undefined') return;
    document.querySelectorAll('#siteTz, select.site-tz').forEach(sel => {
      if (sel.value !== currentTz) sel.value = currentTz;
    });
  }

  function emitTzChange() {
    syncTzSelects();
    renderFooterSync();
    const detail = {
      tz: currentTz,
      iana: ianaTz(currentTz),
      shortLabel: shortLabel(currentTz),
    };
    for (const fn of tzListeners) {
      try {
        fn(detail);
      } catch (err) {
        if (typeof console !== 'undefined' && console.error) console.error(err);
      }
    }
    if (typeof global.dispatchEvent === 'function' && typeof CustomEvent === 'function') {
      global.dispatchEvent(new CustomEvent('kobe:tz-change', { detail }));
    }
  }

  function setTz(tz) {
    const next = normalizeTz(tz) || DEFAULT_TZ;
    const changed = next !== currentTz;
    currentTz = next;
    writeStorage(TZ_STORAGE_KEY, next);
    writeStorage(LEGACY_TZ_KEY, next === 'local' ? resolveLocalIana() : next);
    syncTzSelects();
    if (changed) emitTzChange();
    return currentTz;
  }

  function onTzChange(fn) {
    if (typeof fn !== 'function') return () => {};
    tzListeners.add(fn);
    return () => tzListeners.delete(fn);
  }

  function isIndexPathname(pathname) {
    const p = String(pathname || '');
    return p === '' || p.endsWith('/') || /\/index\.html$/i.test(p);
  }

  function detectActiveKey(headerEl) {
    if (typeof location !== 'undefined') {
      const path = String(location.pathname || '');
      if (/\/pilot\.html$/i.test(path)) return 'pilot';
      if (/\/tactical\.html$/i.test(path)) return 'tactical';
      if (/\/tss\.html$/i.test(path)) return 'tss';
      if (/\/squadron\.html$/i.test(path)) return 'squadron';
      if (/\/ground-tss\.html$/i.test(path)) return 'gtss';
      // event.html only redirects to the rankings' event mode now.
      if (/\/event\.html$/i.test(path)) return 'combat';
      if (isIndexPathname(path)) {
        const rawHash = String(location.hash || '').replace(/^#/, '').split(/[?&]/)[0];
        if (rawHash === 'data') return 'none';
        if (rawHash === 'avoid') return 'avoid';
        if (rawHash === 'combat') return 'combat';
        return 'kobe';
      }
    }
    const fallback = headerEl?.dataset?.active;
    return VALID_NAV_KEYS.has(fallback) ? fallback : 'kobe';
  }

  function tzOptionsHtml(selectedTz = currentTz) {
    return TZ_OPTIONS.map(opt => {
      const sel = opt.value === selectedTz ? ' selected' : '';
      return `<option value="${escapeHtml(opt.value)}"${sel}>${escapeHtml(opt.label)}</option>`;
    }).join('');
  }

  function navLinksHtml(activeKey) {
    const active = activeKey === 'none' ? 'none' : (VALID_NAV_KEYS.has(activeKey) ? activeKey : 'kobe');
    return NAV_ITEMS.map(item => {
      const isCurrent = item.key === active;
      const cls = isCurrent ? 'site-nav__link is-active' : 'site-nav__link';
      const aria = isCurrent ? ' aria-current="page"' : '';
      return `<a class="${cls}" data-nav="${item.key}"${item.side ? ` data-side="${item.side}"` : ''} href="${navHref(item)}" title="${escapeHtml(item.title)}"${aria}>` +
        `<svg class="site-nav__icon" viewBox="0 0 16 16" aria-hidden="true">${item.icon}</svg>` +
        `<span class="site-nav__label">${item.label}</span></a>`;
    }).join('');
  }

  // Wide screens: the two modes in large words at the left edge, as on phones, and the pages of the one on show below them.
  // Pages both have stand in the same row, so changing over moves nothing.
  const dirHtml = activeKey => `<nav class="site-dir" aria-label="页面">${Object.entries(SIDES).map(([at, name]) =>
    `<section data-at="${at}" aria-label="${name}">${NAV_ITEMS.filter(item => onSide(item, at)).map(item =>
      `<a data-key="${item.key}"${item.key === activeKey ? ' class="is-on"' : ''} href="${navHref(item, at)}" title="${escapeHtml(item.title)}"><svg class="site-nav__icon" viewBox="0 0 16 16" aria-hidden="true">${item.icon}</svg>${item.label}</a>`).join('')}</section>`).join('')}</nav>`;
  let dirLast = null, dirWas = null; // the row with the plate, and where it stood
  function paintDir() {
    const key = document.querySelector('.site-header')?.dataset.active, from = !canMove() ? null : dirLast?.getClientRects().length ? plateRect(dirLast) : dirWas; // its list may be hidden by now
    for (const a of document.querySelectorAll('.site-dir a[data-key]')) {
      const at = a.closest('[data-at]').dataset.at, on = a.dataset.key === key;
      a.setAttribute('href', navHref(NAV_ITEMS.find(item => item.key === a.dataset.key), at));
      a.classList.toggle('is-on', on);
      if (!on || at !== side) { a.removeAttribute('aria-current'); continue; }
      a.setAttribute('aria-current', 'page');
      dirWas = a.getClientRects().length ? { x: a.getBoundingClientRect().left + a.offsetWidth / 2, y: a.getBoundingClientRect().top, w: a.offsetWidth } : null;
      if (dirLast !== a) { if (from) slidePlate(a, from); dirLast = a; }
    }
  }
  /** The address stays: on the home page the part after # names the section. */
  function skipToMain() {
    const main = document.querySelector('body > main');
    if (!main) return;
    main.tabIndex = -1;
    main.focus({ preventScroll: true });
    main.scrollIntoView({ block: 'start' });
  }
  /** A page of the other mode: remember the mode first, then follow the link. */
  function followDir(event, link) {
    const at = link.closest('[data-at]').dataset.at, key = link.dataset.key;
    if (at !== side && key === document.querySelector('.site-header')?.dataset.active) { event.preventDefault(); return chooseSide(at); }
    if (at !== side) { sideStore('localStorage', at); sideStore('sessionStorage', at); return; }
    if (isIndexPathname(location.pathname) && /^(kobe|avoid|combat)$/.test(key)) {
      event.preventDefault();
      if (location.hash !== '#' + key) goSection(key); else setActive(key);
    }
  }

  // One diagonal cut, the word and the vehicle of the mode on show on the bright side of it (site-nav.css, 4). The second
  // pictures stand in when the page itself is about the first one: the same vehicle is never on screen twice in this size.
  const SIDE_ART = { air: 'su_30sm', ground: 'ussr_t_80bvm' }, SIDE_ART_2 = { air: 'rafale_c_f3', ground: 'germ_leopard_2a7v' };
  const sideSwitchHtml = () => `<div class="site-side" role="group" aria-label="看空战还是陆战">${Object.entries(SIDES).map(([key, name]) =>
    `<button type="button" data-side-set="${key}" aria-pressed="${key === side}"><k-art unit="${SIDE_ART[key]}" aria-hidden="true"></k-art><span>${name}</span></button>`).join('')}</div>`;

  const SEARCH_BUTTON_HTML = '<button type="button" class="site-find" data-site-find aria-haspopup="dialog" aria-label="全站搜索 Ctrl K">' +
    '<svg class="ui-icon" viewBox="0 0 16 16" aria-hidden="true"><circle cx="7" cy="7" r="4.25"/><path d="m10.2 10.2 3.3 3.3"/></svg>' +
    '<span class="site-find__word" aria-hidden="true">搜索</span></button>';

  // Pages ship these two buttons in their static header, so the column is complete at the first paint; others get them here.
  function ensureSearchButton(header) {
    const tools = header.querySelector('.site-tools');
    if (tools && !tools.querySelector('[data-site-accent]')) {
      const tz = tools.querySelector('.site-tz');
      if (tz) tz.insertAdjacentHTML('beforebegin', ACCENT_BUTTON_HTML);
      else tools.insertAdjacentHTML('beforeend', ACCENT_BUTTON_HTML);
    }
    if (!tools || tools.querySelector('[data-site-find]')) return;
    const tz = tools.querySelector('[data-site-accent]');
    if (tz) tz.insertAdjacentHTML('beforebegin', SEARCH_BUTTON_HTML);
    else tools.insertAdjacentHTML('beforeend', SEARCH_BUTTON_HTML);
  }

  /** Wide screens: when the data is from, and what this visitor looked at last. */
  function ensureColumnExtras(header) {
    const status = header.querySelector('.site-status'), tools = header.querySelector('.site-tools');
    if (status && !status.querySelector('.site-status__when')) { status.insertAdjacentHTML('beforeend', '<span class="site-status__when"></span>'); renderFooterSync(); }
    if (tools && !header.querySelector('.site-seen')) tools.insertAdjacentHTML('beforebegin', '<nav class="site-seen" aria-label="最近看过" hidden></nav>');
    paintSeen();
  }
  function paintSeen() {
    const box = document.querySelector('.site-seen'), list = recentVisits().slice(0, 3);
    if (!box) return;
    box.hidden = !list.length;
    box.innerHTML = '<h2>最近看过</h2>' + list.map(r => `<a href="${escapeHtml(r.href)}"><b>${escapeHtml(r.label)}</b>${r.kind ? `<small>${escapeHtml(r.kind)}</small>` : ''}</a>`).join('');
  }

  function headerInnerHtml(activeKey, statusOpts = {}) {
    const state = statusOpts.state || 'sync';
    const text = statusOpts.text || '云端同步';
    const title = statusOpts.title || '数据源与样本规模';
    return `<div class="site-header__inner">` +
      `<a class="site-skip" href="#main">跳到正文</a><a class="site-brand" href="${navHref(NAV_ITEMS[0])}" aria-label="KOBE 首页">` +
      `<img class="site-brand__logo" src="./logo.svg" width="26" height="26" alt="">` +
      `<span class="site-brand__word">KOBE</span>` +
      `</a>` + sideSwitchHtml() + dirHtml(activeKey) +
      `<nav class="site-nav" aria-label="主导航">${navLinksHtml(activeKey)}</nav>` +
      `<div class="site-tools">` +
      `<span class="site-status" id="siteStatus" data-state="${escapeHtml(state)}" title="${escapeHtml(title)}">` +
      `<i class="site-status__dot" aria-hidden="true"></i>` +
      `<span class="site-status__text">${escapeHtml(text)}</span>` +
      `</span>` +
      SEARCH_BUTTON_HTML + ACCENT_BUTTON_HTML +
      `<select class="site-tz" id="siteTz" aria-label="显示时区">${tzOptionsHtml(currentTz)}</select>` +
      `</div>` +
      `</div>`;
  }

  function HEADER_HTML(activeKey = 'kobe', statusOpts = {}) {
    const resolved = activeKey === 'none' ? 'none' : (VALID_NAV_KEYS.has(activeKey) ? activeKey : detectActiveKey(null));
    return `<header class="site-header" data-site-header data-active="${escapeHtml(resolved)}">` +
      headerInnerHtml(resolved, statusOpts) +
      `</header>`;
  }

  function FOOTER_HTML(opts = {}) {
    const note = opts.note || '数据来自公开战局回放元数据 · 仅供战术研究';
    const syncText = opts.syncText || '';
    return `<footer class="site-footer">` +
      `<span class="site-footer__note">${escapeHtml(note)}</span>` +
      `<span class="site-footer__sync" id="siteFooterSync">${escapeHtml(syncText)}</span>` +
      `</footer>`;
  }

  function setActive(key) {
    if (typeof document === 'undefined') return;
    const header = document.querySelector('.site-header[data-site-header], .site-header');
    const resolved = (key === 'none' || key === '') ? 'none' : (VALID_NAV_KEYS.has(key) ? key : detectActiveKey(header));
    if (header?.dataset.active === resolved && document.querySelector('.site-nav__link.is-active, .site-nav__link[aria-current]')?.dataset.nav === resolved) return; // already there: no measuring
    const prev = canMove() ? document.querySelector('.site-nav__link.is-active') : null, from = prev && plateRect(prev);
    if (header) header.dataset.active = resolved;
    document.querySelectorAll('.site-nav__link[data-nav]').forEach(link => {
      const match = link.dataset.nav === resolved;
      link.classList.toggle('is-active', match);
      if (match) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    });
    if (prev && !prev.classList.contains('is-active')) slidePlate(document.querySelector('.site-nav__link.is-active'), from);
    pageContour?.flowTo(groundTurn(resolved));
    paintDir();
  }

  // ---- 空战 / 陆战 ----------------------------------------------------------------
  const shownLinks = () => [...document.querySelectorAll('.site-nav__link[data-nav]')].filter(el => el.getClientRects().length);
  function paintSide() {
    for (const b of document.querySelectorAll('[data-side-set]')) b.setAttribute('aria-pressed', String(b.dataset.sideSet === side));
    for (const a of document.querySelectorAll('.site-nav__link[data-nav]')) a.setAttribute('href', navHref(NAV_ITEMS.find(item => item.key === a.dataset.nav)));
    document.querySelector('.site-brand')?.setAttribute('href', navHref(NAV_ITEMS[0]));
    paintDir();
  }
  /** Sections both sides have travel to their new place, the others fade where they were or appear. */
  function showSide(next) {
    if (next === side) return;
    const header = document.querySelector('.site-header'), nav = header?.querySelector('.site-nav'), knob = header?.querySelector('.site-side [aria-pressed="true"]');
    const from = knob && canMove() ? plateRect(knob) : null, was = from ? shownLinks().filter(el => el.dataset.side).map(el => [el, copyOf(el, seen(el) || { x: 0, y: 0, w: 0, h: 0 })]) : [];
    const put = () => { side = next; document.documentElement.dataset.side = side; paintSide(); };
    if (!nav) return put();
    flip(nav, put, { items: '.site-nav__link', key: el => el.dataset.nav });
    if (from) slidePlate(header.querySelector('.site-side [aria-pressed="true"]'), from);
    const gone = was.filter(([el]) => !el.getClientRects().length);
    if (gone.length) {
      const layer = document.createElement('div');
      layer.className = 'site-side__gone';
      layer.append(...gone.map(([, twin]) => twin));
      document.body.append(layer);
      layer.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, easing: 'linear', fill: 'forwards' }).finished.finally(() => layer.remove());
    }
    pageContour?.flowTo(groundTurn(header.dataset.active));
  }
  /** Reads the side from the address again. The page calls it when its address has changed. */
  function readSide() {
    const next = global.kobeSide?.() || side;
    showSide(next);
    sideStore('sessionStorage', next);
    return next;
  }
  /** The visitor changes over: the same section on the other side where there is one, else its 吃肉. */
  function chooseSide(next) {
    if (!Object.hasOwn(SIDES, next) || next === side) return;
    sideStore('localStorage', next);
    sideStore('sessionStorage', next);
    // What both sides have (吃肉, 避开天敌, 强度榜, 飞行员) stays the same section. 避开天敌 is told apart by its address alone;
    // the pages see to the others themselves (onSideChosen).
    if (document.querySelector('.site-header')?.dataset.active === 'avoid' && isIndexPathname(location.pathname) && (next === 'air' || gavoidOn)) { location.hash = '#avoid?battle=' + next; return; }
    if (sideHandler) return sideHandler(next, () => showSide(next));
    location.href = navHref(NAV_ITEMS[0], next);
  }

  // ---- Statistics and shared UI pieces (KobeSiteChrome.ui) ----------------
  // Every rate on the site is k successes in n matches. These helpers state how sure a rate is, so no
  // page presents a two-match sample as a finding. 95 % intervals: Wilson (one rate), Newcombe (difference).
  const Z95 = 1.959964;
  function wilson(k, n, z = Z95) {
    if (!(n > 0) || !(k >= 0)) return null;
    const p = Math.min(1, k / n), z2 = z * z, d = 1 + z2 / n;
    const mid = (p + z2 / (2 * n)) / d, half = z * Math.sqrt(p * (1 - p) / n + z2 / (4 * n * n)) / d;
    return { p, lo: Math.max(0, mid - half), hi: Math.min(1, mid + half), n };
  }
  // Difference a − b with its 95 % interval; `significant` means the interval excludes 0.
  function rateDiff(k1, n1, k2, n2) {
    const a = wilson(k1, n1), b = wilson(k2, n2);
    if (!a || !b) return null;
    const d = a.p - b.p;
    const lo = d - Math.hypot(a.p - a.lo, b.hi - b.p), hi = d + Math.hypot(a.hi - a.p, b.p - b.lo);
    return { d, lo, hi, significant: lo > 0 || hi < 0, minN: Math.min(n1, n2) };
  }
  // Evidence grade of a sample: below 30 matches no percentage deserves a headline or a colour.
  function evidence(n) {
    if (!(n > 0)) return { level: 'none', label: '无样本' };
    if (n < 30) return { level: 'thin', label: '样本不足' };
    if (n < 200) return { level: 'fair', label: '样本有限' };
    return { level: 'solid', label: '样本充分' };
  }
  const pct = (v, digits = 1) => (100 * v).toFixed(digits) + '%';

  // Interval on a shared 0–max axis: whisker = 95 % interval, dot = estimate, tick = baseline.
  function intervalHtml({ value, lo, hi, base = null, max = 1, tone = '', label = '' }) {
    const x = v => (100 * Math.min(1, Math.max(0, v / max))).toFixed(2) + '%';
    const text = `${label ? label + '：' : ''}${pct(value)}，95% 区间 ${pct(lo)} 至 ${pct(hi)}` + (base == null ? '' : `，基线 ${pct(base)}`);
    return `<span class="ui-ci${tone ? ' is-' + tone : ''}" role="img" aria-label="${escapeHtml(text)}" title="${escapeHtml(text)}">` +
      (base == null ? '' : `<i class="ui-ci__base" style="left:${x(base)}"></i>`) +
      `<i class="ui-ci__range" style="left:${x(lo)};right:calc(100% - ${x(hi)})"></i><i class="ui-ci__dot" style="left:${x(value)}"></i></span>`;
  }
  const evidenceHtml = n => { const e = evidence(n); return `<span class="ui-evidence is-${e.level}">${e.label}<b>${Number(n || 0).toLocaleString('en-US')} 局</b></span>`; };

  // The page's answer in one sentence, before any table. tone: '' | pos | neg | warn.
  function insightHtml({ title, body = '', facts = [], tone = '', id = '' }) {
    return `<section class="ui-insight${tone ? ' is-' + tone : ''}"${id ? ` id="${escapeHtml(id)}"` : ''} aria-label="结论">` +
      `<div class="ui-insight__main"><h2 class="ui-insight__title">${title}</h2>${body ? `<p class="ui-insight__body">${body}</p>` : ''}</div>` +
      (facts.length ? `<dl class="ui-insight__facts">${facts.map(([k, v, s]) => `<div><dt>${k}</dt><dd>${v}${s ? `<small>${s}</small>` : ''}</dd></div>`).join('')}</dl>` : '') + '</section>';
  }
  // Link to the match on warthunder.com. Shown in every expanded match, next to its scoreboard.
  function officialReplayHtml(sid) {
    const id = String(sid || '').toLowerCase();
    return /^[0-9a-f]{16}$/.test(id) ? `<a class="ui-official" href="https://warthunder.com/en/tournament/replay/${id}" target="_blank" rel="noopener noreferrer">官方录像页</a>` : '';
  }
  // Placeholder with the final height, so arriving data never pushes the page around.
  function skeletonHtml(rows = 6, { height = 48, label = '正在载入' } = {}) {
    return `<div class="ui-skel" role="status" aria-label="${escapeHtml(label)}" style="--skel-h:${height}px">${'<i></i>'.repeat(rows)}</div>`;
  }

  // ---- Site search (Ctrl K) -------------------------------------------------
  // Pages, a pilot or squadron by name, a match by replay ID or official replay link, recent visits.
  // It never loads the 30 MB pilot index: names are handed to pilot.html, which owns that search.
  const RECENT_KEY = 'kobe.recent.v1';
  function recentVisits() {
    try { const v = JSON.parse(global.localStorage?.getItem(RECENT_KEY) || '[]'); return Array.isArray(v) ? v.filter(r => r && typeof r.href === 'string' && /^\.\//.test(r.href) && typeof r.label === 'string').slice(0, 6) : []; } catch { return []; }
  }
  function remember(label, href, kind = '') {
    if (!label || !/^\.\//.test(href || '')) return;
    try { global.localStorage?.setItem(RECENT_KEY, JSON.stringify([{ label: String(label).slice(0, 60), href, kind }, ...recentVisits().filter(r => r.href !== href)].slice(0, 6))); } catch {}
    paintSeen();
  }
  let finder = null, finderIndex = 0;
  function finderRows(q) {
    const s = q.trim(), rows = [];
    const sid = /(?:^|[^0-9a-f])([0-9a-f]{16})(?:$|[^0-9a-f])/i.exec(' ' + s + ' ')?.[1];
    if (sid) rows.push({ group: '对局', label: '打开录像 ' + sid.toLowerCase(), hint: '当局战绩与发射明细', href: './pilot.html?q=' + sid.toLowerCase() });
    else if (s) rows.push({ group: '飞行员', label: '查找飞行员或联队「' + s + '」', hint: '按昵称、联队标签匹配', href: './pilot.html?q=' + encodeURIComponent(s) });
    if (s && !sid && squadronOn) rows.push({ group: '联队战', label: '在联队战里搜「' + s + '」', hint: '联队和选手', href: './squadron.html?q=' + encodeURIComponent(s) });
    const has = t => t.toLowerCase().includes(s.toLowerCase());
    if (!s) for (const r of recentVisits()) rows.push({ group: '最近查看', label: r.label, hint: r.kind || '', href: r.href });
    for (const at of [side, side === 'air' ? 'ground' : 'air']) for (const n of NAV_ITEMS) {
      if ((n.key === 'squadron' && !squadronOn) || (n.key === 'gtss' && !gtssOn) || (n.key === 'avoid' && at === 'ground' && !gavoidOn) || !onSide(n, at) || (at !== side && /pilot|viewer/.test(n.key))) continue; // these two are one page for both
      if (!s || has(n.label) || has(n.title) || has(SIDES[at])) rows.push({ group: SIDES[at], label: n.label, hint: n.title, href: navHref(n, at) });
    }
    if (!s || has('分房机制与样本')) rows.push({ group: '说明', label: '机制与样本', hint: '空战的分房规则、统计口径和样本范围', href: './#data' });
    return rows;
  }
  function drawFinder() {
    const q = finder.querySelector('input').value, rows = finderRows(q), list = finder.querySelector('.ui-find__list');
    finderIndex = Math.min(Math.max(0, finderIndex), rows.length - 1);
    let group = '';
    list.innerHTML = rows.map((r, i) => {
      const head = r.group === group ? '' : `<li class="ui-find__group" role="presentation">${escapeHtml(group = r.group)}</li>`;
      return head + `<li role="option" id="uiFind${i}" aria-selected="${i === finderIndex}"><a href="${escapeHtml(r.href)}" tabindex="-1"><b>${escapeHtml(r.label)}</b><small>${escapeHtml(r.hint)}</small></a></li>`;
    }).join('');
    finder.querySelector('input').setAttribute('aria-activedescendant', 'uiFind' + finderIndex);
    list.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
  }
  function openFinder() {
    if (typeof document === 'undefined') return;
    if (!finder) {
      finder = document.createElement('dialog');
      finder.className = 'ui-find';
      finder.setAttribute('aria-label', '全站搜索');
      finder.innerHTML = '<div class="ui-find__box"><input type="text" role="combobox" aria-expanded="true" aria-controls="uiFindList" aria-label="搜索飞行员、录像 ID 或页面" placeholder="飞行员、联队、录像 ID 或页面" autocomplete="off" spellcheck="false" enterkeyhint="go"><button type="button" class="ui-find__close" aria-label="关闭搜索">Esc</button></div>' +
        '<ul class="ui-find__list" id="uiFindList" role="listbox" aria-label="搜索结果"></ul>';
      document.body.appendChild(finder);
      const input = finder.querySelector('input');
      input.addEventListener('input', () => { finderIndex = 0; drawFinder(); });
      finder.addEventListener('keydown', e => {
        const n = finder.querySelectorAll('[role="option"]').length;
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); finderIndex = (finderIndex + (e.key === 'ArrowDown' ? 1 : n - 1)) % Math.max(1, n); drawFinder(); }
        else if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); finder.querySelector('[aria-selected="true"] a')?.click(); }
        e.stopPropagation();
      });
      finder.addEventListener('click', e => {
        if (e.target === finder || e.target.closest('.ui-find__close') || e.target.closest('a')) finder.close();
      });
    }
    if (finder.open) return;
    finder.querySelector('input').value = '';
    finderIndex = 0;
    finder.showModal();
    drawFinder();
    finder.querySelector('input').focus();
  }
  let finderBound = false;
  function bindFinder() {
    if (finderBound || typeof document === 'undefined' || typeof document.addEventListener !== 'function') return;
    finderBound = true;
    document.addEventListener('click', e => {
      if (e.target?.closest?.('[data-site-find]')) openFinder();
      const swatch = e.target?.closest?.('[data-site-accent]');
      if (swatch) toggleAccentPanel(swatch);
    });
    document.addEventListener('keydown', e => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && String(e.key).toLowerCase() === 'k') { e.preventDefault(); openFinder(); }
    });
  }

  // ---- Accent colour -----------------------------------------------------------
  // The visitor chooses one colour, everything the accent touches follows from it. `kobe_accent` holds the
  // final `#rrggbb` (absent = default); the replay viewer on the same origin reads the same key. The inline
  // script in each page's head applies the same rules before the first paint: change both or neither.
  const ACCENT_KEY = 'kobe_accent', ACCENT_DEFAULT = '#fff100';
  const ACCENTS = [['终末地黄', '#fff100'], ['青柠', '#c4e538'], ['松绿', '#1fa89a'], ['雾蓝', '#a9c1ff'], ['鸢尾', '#a78bfa'], ['洋红', '#f064d2'], ['樱粉', '#ffb3d1'], ['沙金', '#e3c578'], ['瓷白', '#e4e5e0']];
  // Colours that already mean something here. A close accent still works, it just gets a word of warning.
  const MEANINGS = [['「更好」的绿色', '#53e394'], ['「更差」的红色', '#ff5a5e'], ['警告的橙色', '#ff8a1f'], ['数据条的蓝色', '#4da6e0'], ['蓝队的颜色', '#56dffa'], ['红队的颜色', '#ff8b7b']];
  const rgbOf = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
  const hexOf = c => '#' + c.map(x => (256 + x).toString(16).slice(1)).join('');
  const linear = x => { x /= 255; return x <= .04045 ? x / 12.92 : Math.pow((x + .055) / 1.055, 2.4); };
  const luminance = c => { const [r, g, b] = c.map(linear); return .2126 * r + .7152 * g + .0722 * b; };
  const contrastOf = (a, b) => { const x = luminance(rgbOf(a)) + .05, y = luminance(rgbOf(b)) + .05; return Math.max(x, y) / Math.min(x, y); };
  const mixTo = (c, to, t) => c.map(x => Math.round(x + (to - x) * t));
  function normalizeAccent(value) {
    const s = String(value ?? '').trim().toLowerCase(), m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/.exec(s)?.[1];
    return m ? '#' + (m.length === 3 ? [...m].map(ch => ch + ch).join('') : m) : '';
  }
  // Lines, focus rings and selection marks are drawn on surfaces up to #1F1F1F: 3:1 there means more on #111.
  // Text on the accent is ink or white, whichever is stronger; one of the two always reaches 4.5:1.
  function accentTokens(value) {
    const picked = normalizeAccent(value) || ACCENT_DEFAULT, base = rgbOf(picked);
    // Too dark: first the same hue at full strength, only then towards white.
    const gain = 255 / (Math.max(...base) || 255), full = base.map(x => x * gain);
    let c = base, n = 0;
    while ((luminance(c) + .05) / .0637 < 3 && n < 80) { n++; c = n <= 40 ? base.map(x => Math.round(x * (1 + (gain - 1) * n / 40))) : mixTo(full, 255, (n - 40) / 40); }
    const l = luminance(c) + .05, ink = l / .05152 >= 1.05 / l, accent = hexOf(c), rgb = 'rgb(' + c.join(' ') + ' / ';
    const vars = accent === ACCENT_DEFAULT ? {} : { '--accent': accent, '--accent-strong': hexOf(mixTo(c, ink ? 255 : 5, .12)), '--accent-bg': rgb + '0.08)', '--accent-edge': rgb + '0.45)', '--on-accent': ink ? '#050505' : '#ffffff', '--plate-yellow': accent };
    return { picked, accent, onAccent: ink ? '#050505' : '#ffffff', brightened: n > 0, isDefault: accent === ACCENT_DEFAULT, vars };
  }
  // Perceived distance (OKLab): below .09 two swatches are easily taken for each other.
  function oklab(hex) {
    const [r, g, b] = rgbOf(hex).map(linear);
    const l = Math.cbrt(.4122214708 * r + .5363325363 * g + .0514459929 * b), m = Math.cbrt(.2119034982 * r + .6806995451 * g + .1073969566 * b), s = Math.cbrt(.0883024619 * r + .2817188376 * g + .6299787005 * b);
    return [.2104542553 * l + .793617785 * m - .0040720468 * s, 1.9779984951 * l - 2.428592205 * m + .4505937099 * s, .0259040371 * l + .7827717662 * m - .808675766 * s];
  }
  function accentClash(hex) {
    const a = oklab(hex);
    let best = null;
    for (const [name, other] of MEANINGS) { const b = oklab(other), d = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]); if (d < .09 && (!best || d < best.d)) best = { name, d }; }
    return best?.name || '';
  }
  const ACCENT_VARS = ['--accent', '--accent-strong', '--accent-bg', '--accent-edge', '--on-accent', '--plate-yellow'];
  let accentNow = accentTokens(readStorage(ACCENT_KEY));
  function applyAccent(tokens) {
    const changed = tokens.accent !== accentNow.accent;
    accentNow = tokens;
    if (typeof document === 'undefined') return;
    const style = document.documentElement.style;
    for (const k of ACCENT_VARS) if (tokens.vars[k]) style.setProperty(k, tokens.vars[k]); else style.removeProperty(k);
    if (!changed) return;
    paintAccentUi();
    for (const plate of plates) plate.recolour();
    global.dispatchEvent?.(new CustomEvent('kobe:accent-change', { detail: { accent: tokens.accent, onAccent: tokens.onAccent, isDefault: tokens.isDefault } }));
  }
  function setAccent(value) {
    const tokens = accentTokens(value);
    if (tokens.isDefault) { try { localStorage.removeItem(ACCENT_KEY); } catch {} } else writeStorage(ACCENT_KEY, tokens.accent);
    applyAccent(tokens);
    return tokens;
  }

  const ACCENT_BUTTON_HTML = '<button type="button" class="site-accent" data-site-accent aria-haspopup="dialog" aria-expanded="false" aria-label="主题色" title="主题色"><i aria-hidden="true"></i></button>';
  let accentPanel = null, accentTyping = false;
  function paintAccentUi(tokens = accentNow) {
    if (!accentPanel) return;
    for (const b of accentPanel.querySelectorAll('[data-accent]')) b.setAttribute('aria-pressed', String(b.dataset.accent === tokens.accent));
    const well = accentPanel.querySelector('[type="color"]'), text = accentPanel.querySelector('[type="text"]');
    if (document.activeElement !== well) well.value = tokens.accent;
    if (!accentTyping) { text.value = tokens.accent.toUpperCase(); text.removeAttribute('aria-invalid'); }
    accentPanel.querySelector('[data-accent-reset]').disabled = tokens.isDefault;
    const clash = accentClash(tokens.accent), notes = [];
    if (tokens.brightened) notes.push(`${tokens.picked.toUpperCase()} 太暗，线条和焦点框在黑底上看不清，已调亮到 ${tokens.accent.toUpperCase()}。`);
    if (clash) notes.push(`和${clash}接近，看表格和地图时容易混。仍然可以用。`);
    accentPanel.querySelector('.ui-accent__note').textContent = notes.join('');
  }
  function buildAccentPanel() {
    accentPanel = document.createElement('div');
    accentPanel.className = 'ui-accent';
    accentPanel.id = 'uiAccent';
    accentPanel.setAttribute('popover', 'auto');
    accentPanel.setAttribute('role', 'dialog');
    accentPanel.setAttribute('aria-label', '主题色');
    accentPanel.innerHTML = '<div class="ui-accent__head"><b>主题色</b><button type="button" data-accent-reset>恢复默认</button></div>' +
      `<div class="ui-accent__set" role="group" aria-label="预设颜色">${ACCENTS.map(([name, hex]) => `<button type="button" data-accent="${hex}" aria-pressed="false" style="--c:${hex}"><i aria-hidden="true"></i>${name}</button>`).join('')}</div>` +
      '<div class="ui-accent__own"><label class="ui-accent__well"><input type="color" aria-label="取色器"></label>' +
      '<label class="ui-accent__hex"><span>自选颜色</span><input type="text" maxlength="7" spellcheck="false" autocomplete="off" aria-label="十六进制颜色，例如 #FFF100"></label></div>' +
      '<p class="ui-accent__note" role="status"></p>';
    accentPanel.addEventListener('click', e => {
      const b = e.target.closest('button');
      if (!b) return;
      accentTyping = false;
      paintAccentUi(setAccent(b.hasAttribute('data-accent-reset') ? ACCENT_DEFAULT : b.dataset.accent));
    });
    let frame = 0;
    accentPanel.addEventListener('input', e => {
      const typed = e.target.type === 'text', value = normalizeAccent(e.target.value);
      accentTyping = typed;
      if (typed) e.target.toggleAttribute('aria-invalid', false);
      if (!value || (typed && e.target.value.trim().replace('#', '').length < 6)) return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => paintAccentUi(setAccent(value))); // dragging the picker: one update per frame
    });
    accentPanel.addEventListener('change', e => {
      if (e.target.type !== 'text') return;
      const value = normalizeAccent(e.target.value);
      accentTyping = !value;
      if (value) return paintAccentUi(setAccent(value));
      e.target.setAttribute('aria-invalid', 'true');
      accentPanel.querySelector('.ui-accent__note').textContent = '请输入 3 位或 6 位十六进制颜色，例如 #FFF100。';
    });
    accentPanel.addEventListener('toggle', e => {
      document.querySelector('[data-site-accent]')?.setAttribute('aria-expanded', String(e.newState === 'open'));
      if (e.newState === 'open') accentPanel.querySelector('[aria-pressed="true"], [type="color"]')?.focus({ preventScroll: true });
      else accentTyping = false;
    });
    document.body.appendChild(accentPanel);
    paintAccentUi();
  }
  function toggleAccentPanel(button) {
    if (!accentPanel) buildAccentPanel();
    if (typeof accentPanel.showPopover !== 'function') return;
    const r = button.getBoundingClientRect();
    const low = r.bottom > innerHeight / 2, at = accentPanel.style; // at the foot of the list on the left it opens beside the button, else below it
    Object.assign(at, low ? { top: 'auto', right: 'auto', bottom: Math.max(12, Math.round(innerHeight - r.bottom)) + 'px', left: Math.round(r.right + 12) + 'px' } : { top: Math.round(r.bottom + 8) + 'px', bottom: 'auto', left: 'auto' });
    const wide = document.documentElement.clientWidth;
    if (!low) at.right = Math.max(12, Math.min(Math.round(wide - r.right), wide - Math.min(328, wide - 24) - 12)) + 'px';
    accentPanel.togglePopover();
  }

  // ---- Motion ----------------------------------------------------------------
  // Movement answers an action (a selection slides, a view hands over, a list re-orders) and then stops:
  // no loops, no idle frames. Only transform and opacity move, so it stays smooth while a page renders.
  // Everything is a no-op without WAAPI, in a hidden tab, and under prefers-reduced-motion.
  const canAnimate = typeof document !== 'undefined' && typeof Element !== 'undefined' && typeof Element.prototype?.animate === 'function' && typeof matchMedia === 'function';
  const calmQuery = canAnimate ? matchMedia('(prefers-reduced-motion: reduce)') : { matches: true };
  const canMove = () => canAnimate && !calmQuery.matches && document.visibilityState !== 'hidden';
  const EASE_OUT = 'cubic-bezier(.16,1,.3,1)';
  // Critically damped spring sampled into linear(): eases in as well as out, never overshoots.
  const EASE_SPRING = canAnimate && global.CSS?.supports?.('transition-timing-function', 'linear(0, 1)')
    ? 'linear(0, .0318 3%, .1065 6%, .2015 9%, .3027 12%, .4332 16%, .5495 20%, .6698 25%, .7628 30%, .8437 36%, .9061 43%, .9447 50%, .9749 60%, .9909 72%, .9978 86%, 1)'
    : 'cubic-bezier(.3,.9,.3,1)';
  const near = (r, pad = 0) => r.width > 0 && r.bottom > -pad && r.top < innerHeight + pad;

  // Numeric spring for things CSS cannot animate (canvas camera, shader uniforms). `set` may be called at
  // any time and keeps the current velocity, so an interrupted move bends instead of jumping.
  function spring({ value = 0, omega = 12, epsilon = 0.0005 } = {}) {
    let to = value, v = 0;
    return {
      get value() { return value; },
      get target() { return to; },
      get resting() { return value === to && v === 0; },
      set(next) { to = next; },
      jump(next) { value = to = next; v = 0; },
      step(dt) {
        const d = value - to, k = (v + omega * d) * dt, e = Math.exp(-omega * dt);
        v = (v - omega * k) * e;
        value = to + (d + k) * e;
        if (Math.abs(value - to) < epsilon && Math.abs(v) < epsilon * omega) { value = to; v = 0; }
        return value;
      },
    };
  }

  // Where the selection plate (::before of the selected item) is drawn right now, mid-flight included.
  function plateRect(el) {
    const r = el.getBoundingClientRect();
    const t = getComputedStyle(el, '::before').transform;
    if (!t || t === 'none') return { x: r.left + r.width / 2, y: r.top, w: r.width };
    const m = new DOMMatrixReadOnly(t);
    return { x: r.left + r.width / 2 + m.e, y: r.top + m.f, w: r.width * m.a };
  }
  function slidePlate(el, from) {
    if (!el || !from || !canMove()) return;
    const r = el.getBoundingClientRect();
    if (!r.width || !from.w) return;
    const dx = from.x - (r.left + r.width / 2), dy = from.y - r.top;
    if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return;
    try {
      el.animate([{ transform: `translate(${dx}px, ${dy}px) scaleX(${from.w / r.width})` }, { transform: 'none' }],
        { duration: 420, easing: EASE_SPRING, pseudoElement: '::before', id: 'ui-plate' });
    } catch {}
  }

  // Segmented controls: the plate slides to the chosen segment. Pages rebuild their controls when state
  // changes, so the old position is taken on the click and matched to whatever is there afterwards.
  const SEG = '.seg-ctrl, .segments, .pd-switch, #tss .seg, .app .tabs';
  const SEG_ON = ':scope > .is-active, :scope > [aria-pressed="true"], :scope > [aria-selected="true"]';
  function bindSegments() {
    if (!canAnimate) return;
    document.addEventListener('click', e => {
      const host = e.target?.closest?.(SEG), btn = e.target?.closest?.('button');
      if (!host || !btn || btn.parentElement !== host || !canMove()) return;
      const old = host.querySelector(SEG_ON);
      if (!old || old === btn) return;
      const from = plateRect(old), index = [...host.children].indexOf(btn), label = btn.textContent;
      const same = () => {
        if (host.isConnected) return host;
        if (host.id) return document.getElementById(host.id);
        const all = [...document.querySelectorAll(SEG)].filter(h => h.className === host.className && h.children[index]?.textContent === label);
        return all.length === 1 ? all[0] : null;
      };
      let frames = 0;
      const look = () => {
        const now = same(), on = now?.querySelector(SEG_ON);
        if (on && [...now.children].indexOf(on) === index) return slidePlate(on, from);
        if (++frames < 20) requestAnimationFrame(look);
      };
      requestAnimationFrame(look);
    }, true);
  }

  /** The conclusion stands on the stage at the top of the page. The stage stays, only its words change over. */
  const onStage = el => el instanceof Element && el.matches('.ui-insight') && !!el.closest('#insight, #combat-view, .tss-answer-slot, #verdict');

  // First appearance of a block or list, at most ten on-screen items, 16 ms apart. Everything is readable from the
  // first frame (it replaces a placeholder: starting from nothing would leave a hole), then it settles.
  function enter(target, { max = 10, y = 10, delay = 0 } = {}) {
    if (!canMove() || !target) return;
    const items = (target instanceof Element ? [target] : [...target]).flatMap(el => (onStage(el) ? [...el.children] : [el]));
    let i = 0;
    for (const el of items) {
      if (i >= max) break;
      if (!near(el.getBoundingClientRect())) continue;
      el.animate([{ opacity: .4, transform: `translateY(${y}px)` }, { opacity: 1, transform: 'none' }],
        { duration: 300, delay: delay + 16 * i, easing: EASE_OUT, fill: 'backwards' });
      i++;
    }
  }

  // Re-order or filter a list and let every row travel to its new place. `host` may be a function when
  // `mutate` rebuilds the element. Rows are matched by `key`; rows that were off screen fade in.
  function flip(host, mutate, { items = ':scope > *', key = el => el.dataset.key || el.id, max = 60 } = {}) {
    const root = () => (typeof host === 'function' ? host() : host);
    const before = new Map();
    if (canMove()) {
      let n = 0;
      for (const el of root()?.querySelectorAll(items) || []) {
        const r = el.getBoundingClientRect();
        if (r.top > innerHeight + 200 || n >= max) break;
        if (near(r, 200)) { before.set(key(el), r); n++; }
      }
    }
    const play = () => {
      if (!before.size || !canMove()) return;
      const moves = [], fresh = [];
      for (const el of root()?.querySelectorAll(items) || []) {
        const r = el.getBoundingClientRect();
        if (r.top > innerHeight || moves.length + fresh.length >= max) break;
        if (!near(r)) continue;
        const was = before.get(key(el));
        if (!was) fresh.push(el);
        else if (Math.abs(was.top - r.top) > 1 || Math.abs(was.left - r.left) > 1) moves.push([el, was.left - r.left, was.top - r.top]);
      }
      for (const [el, dx, dy] of moves) el.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], { duration: 420, easing: EASE_SPRING });
      for (const el of fresh) el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200, delay: 60, easing: 'linear', fill: 'backwards' });
    };
    const done = mutate();
    if (done && typeof done.then === 'function') return done.then(v => { play(); return v; });
    play();
    return done;
  }

  // A changed value: the new one is in the page at once and rises into place, the old one leaves upward.
  // Calls are measured together on the next frame: one layout for all of them instead of one each.
  let swaps = [];
  function playSwaps() {
    const batch = swaps.filter(s => s.el.isConnected).map(s => ({ ...s, r: s.el.getBoundingClientRect(), cs: getComputedStyle(s.el) })).filter(s => near(s.r));
    swaps = [];
    if (!batch.length || !canMove()) return;
    // longhands: the `font` shorthand reads back empty once tabular numerals are set
    for (const s of batch) s.look = { fontStyle: s.cs.fontStyle, fontWeight: s.cs.fontWeight, fontStretch: s.cs.fontStretch, fontSize: s.cs.fontSize, lineHeight: s.cs.lineHeight, fontFamily: s.cs.fontFamily, fontVariantNumeric: s.cs.fontVariantNumeric, letterSpacing: s.cs.letterSpacing, color: s.cs.color };
    const x = scrollX, y = scrollY, layer = document.createDocumentFragment();
    for (const { el, old, r, cs, look } of batch) {
      const ghost = document.createElement('span'), end = /^(right|end)$/.test(cs.textAlign);
      ghost.textContent = old;
      ghost.setAttribute('aria-hidden', 'true');
      ghost.className = 'ui-ghost';
      Object.assign(ghost.style, look, { top: r.top + y + 'px' }, end ? { right: document.documentElement.clientWidth - r.right - x + 'px' } : { left: r.left + x + 'px' });
      layer.appendChild(ghost);
      const out = ghost.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(-45%)' }], { duration: 90, easing: 'ease-in', fill: 'forwards' });
      out.onfinish = out.oncancel = () => ghost.remove();
      el.animate([{ opacity: 0, transform: 'translateY(45%)' }, { opacity: 1, transform: 'none' }], { duration: 200, delay: 90, easing: EASE_OUT, fill: 'backwards' });
    }
    document.body.appendChild(layer);
  }
  function swapText(el, text) {
    const next = String(text ?? '');
    if (!el || el.textContent === next) return false;
    const old = el.textContent, plain = !el.childElementCount;
    el.textContent = next;
    if (!old || !plain || !canMove() || !document.body) return true;
    queueSwap(el, old);
    return true;
  }
  function queueSwap(el, old) {
    if (!swaps.length) requestAnimationFrame(playSwaps);
    if (!swaps.some(s => s.el === el)) swaps.push({ el, old });
  }

  // ---- Continuity --------------------------------------------------------------
  // One rule: what is on screen stays there until its successor covers it. Things both views have travel to
  // their new place, things only one view has open from (or close towards) where they belong. Every movement
  // starts from what is visible at that moment, so a change of mind bends the motion instead of restarting it.
  // Page state never waits for any of this: it is already final when the first frame is drawn.
  const TURN_MS = 420;
  const px = n => n.toFixed(1) + 'px';
  const clipTo = (t, r, b, l) => `inset(${[t, r, b, l].map(n => px(Math.max(0, n))).join(' ')})`;
  // The visible box of an element right now, mid-flight included.
  function seen(el) {
    if (!el?.getClientRects().length) return null;
    const r = el.getBoundingClientRect(), cs = getComputedStyle(el), m = /^inset\(([^)]*)\)/.exec(cs.clipPath);
    const v = m ? m[1].split(' ').map(parseFloat) : [0], [t, ri = t, b = t, l = ri] = v;
    const box = { x: r.left + l, y: r.top + t, w: r.width - l - ri, h: r.height - t - b, o: +cs.opacity };
    return box.w > 0 && box.h > 0 ? box : null;
  }
  const onScreen = b => Boolean(b) && b.y < innerHeight && b.y + b.h > 0;

  // Keep drawing something the page has already put away: out of the flow, inert, under the new content.
  const pins = new Map();
  // `frame` is the corner of its containing block on screen; without it the block is measured (one layout).
  // No `inert`, no pointer-events: both are inherited and would restyle the whole subtree. Clicks are dropped below.
  function pin(el, box, { display = 'block', under = true, frame = null } = {}) {
    unpin(el);
    const css = el.style.cssText, cells = /^TR$/.test(el.nodeName) ? [...el.children].map(c => [c, c.style.cssText]) : [];
    const set = (n, k, v) => n.style.setProperty(k, v, 'important');
    for (const [k, v] of Object.entries({ display: cells.length ? 'block' : display, position: 'absolute', left: '0px', top: '0px', right: 'auto', bottom: 'auto', width: px(box.w), 'max-width': 'none', margin: '0', 'z-index': under ? '-1' : '1' })) set(el, k, v);
    for (const [c] of cells) { set(c, 'display', 'block'); set(c, 'width', '100%'); }
    const r = frame || el.getBoundingClientRect();
    set(el, 'left', px(box.x - r.x)); set(el, 'top', px(box.y - r.y));
    // Nothing below the screen: it would only make the page longer for a moment.
    // (A folding copy keeps its full height: its clipped edge is measured from there.)
    if (under) set(el, 'max-height', px(Math.max(1, Math.min(box.h, innerHeight - box.y + 40))));
    set(el, 'min-height', '0'); set(el, 'overflow', 'clip');
    pins.set(el, () => { el.style.cssText = css; for (const [c, was] of cells) c.style.cssText = was; });
  }
  function unpin(el) {
    const undo = pins.get(el);
    if (!undo) return false;
    pins.delete(el);
    undo();
    return true;
  }
  // A copy that no longer depends on the page's selectors, for the few pieces whose own element moves on.
  const LOOK = ['display', 'flexDirection', 'flexWrap', 'gap', 'alignItems', 'alignSelf', 'justifyContent', 'fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'fontStretch', 'fontVariantNumeric', 'lineHeight', 'letterSpacing', 'color', 'whiteSpace', 'textAlign', 'padding', 'margin', 'backgroundColor', 'clipPath', 'border', 'borderRadius', 'gridTemplateColumns', 'gridRow', 'gridColumn'];
  function copyOf(el, box) {
    const twin = el.cloneNode(true), a = [el, ...el.querySelectorAll('*')], b = [twin, ...twin.querySelectorAll('*')];
    a.forEach((n, i) => {
      const cs = getComputedStyle(n);
      if (b[i].style) for (const k of LOOK) b[i].style[k] = cs[k];
      b[i].removeAttribute('id');
    });
    Object.assign(twin.style, { position: 'absolute', left: px(box.x), top: px(box.y), width: px(Math.ceil(box.w) + 1), height: px(box.h), margin: 0, transform: 'none', opacity: 1 });
    twin.setAttribute('aria-hidden', 'true');
    return twin;
  }

  // ---- Index page: one section turns into another ----
  const SECTION = { kobe: '#workspace', avoid: '#workspace', combat: '#combat-view', data: '#dashboard' };
  const ROLES = {
    '#workspace': { rail: '#sidebar', lead: '#insight > .ui-insight', panel: '#results > .panel' },
    '#combat-view': { lead: '.ui-insight', panel: '.cb-table' },
    '#dashboard': { lead: '.ui-insight', panel: '.panel' },
  };
  function partsOf(name, column) {
    const view = document.querySelector(SECTION[name]), parts = { view };
    if (view) for (const [role, sel] of Object.entries(ROLES[SECTION[name]])) parts[role] = (role !== 'rail' && column || view).querySelector(sel);
    return parts;
  }
  // Everything in a view that has no counterpart, as few elements as possible.
  function restOf({ view, ...roles }) {
    const known = Object.values(roles).filter(Boolean), out = [];
    (function walk(n) {
      for (const c of n?.children || []) {
        if (known.includes(c)) continue;
        if (known.some(k => c.contains(k))) walk(c); else out.push(c);
      }
    })(view);
    return out;
  }
  const HEAD = ['#meta', '.headline__actions', '.head-answer'];
  const OUT_MS = 90; // the old words are gone before the new ones begin: two texts never lie over each other
  const TAIL = ['#viewerEntry', '.server-note'];
  let turning = null;
  // `column`: between two lists the frame stays and only this element is replaced (its successor stands before it).
  function turn(change, { from, to, y = null, column = null } = {}) {
    const main = typeof document !== 'undefined' && document.querySelector('body > main');
    if (!canMove() || !main || !SECTION[from] || !SECTION[to]) {
      turning?.end();
      change();
      column?.remove();
      if (y != null) scrollTo(0, y);
      return;
    }
    const $ = s => document.querySelector(s), same = SECTION[from] === SECTION[to];
    groundRest = performance.now() + 110;
    // 1. What is on screen.
    const a = partsOf(from, column), back = pins.has(document.querySelector(SECTION[to])) ? partsOf(to) : null;
    const read = p => p && Object.fromEntries(Object.entries(p).map(([k, el]) => [k, seen(el)]));
    const was = read(a), own = read(back) || {}, viewDisplay = getComputedStyle(a.view).display;
    const title = $('#title'), titleWas = { text: title?.textContent, box: seen(title) };
    if (titleWas.box) {
      titleWas.scale = titleWas.box.h / title.offsetHeight; // not 1 while a previous turn is still resizing it
      titleWas.size = parseFloat(getComputedStyle(title).fontSize);
      titleWas.twin = copyOf(title, { ...titleWas.box, w: title.offsetWidth, h: title.offsetHeight });
    }
    const head = new Map(HEAD.map(s => { const el = $(s), box = seen(el); return [s, { box, html: box && el.innerHTML, twin: box ? copyOf(el, box) : null }]; }));
    const tail = new Map(TAIL.map(s => [s, seen($(s))]));
    // Corner of the block an absolutely placed element is measured from, in page coordinates.
    const cornerOf = el => { const host = el?.offsetParent; if (!host || (host === document.body && getComputedStyle(host).position === 'static')) return { x: 0, y: 0 }; const r = host.getBoundingClientRect(); return { x: r.x + scrollX + host.clientLeft, y: r.y + scrollY + host.clientTop }; };
    const corner = cornerOf(column || a.view), rest = y == null ? scrollY : y;
    const rows = new Map(), rail = new Map();
    if (same) {
      for (const el of (column || a.view).querySelectorAll('#results .combo')) { const b = seen(el); if (!onScreen(b)) { if (b && b.y > innerHeight) break; continue; } rows.set(el.dataset.key, b); }
      for (const el of railBlocks()) rail.set(railKey(el), { ...seen(el), el, display: getComputedStyle(el).display });
    }
    const columnWas = column && seen(column);
    const oldRest = restOf(a).map(el => [el, seen(el)]).filter(([, b]) => onScreen(b));
    // 2. The new page.
    turning?.end(document.querySelector(SECTION[to]));
    // Everything that stays drawn is placed before the change, so that old and new are laid out together, once.
    const frame = { x: corner.x - scrollX, y: corner.y - rest };
    if (!same && was.view) pin(a.view, was.view, { display: viewDisplay, frame });
    if (column) pin(column, columnWas, { frame });
    change();
    fitStage();
    if (y != null) scrollTo(0, y);
    // 3. Where things ended up. Reads first, then writes.
    const b = partsOf(to), now = read(b), ghosts = document.createElement('div'), anims = [], clean = [];
    ghosts.className = 'ui-held ui-held--top';
    ghosts.setAttribute('aria-hidden', 'true');
    const origin = { x: -scrollX, y: -scrollY };
    const titleNow = seen(title), titleSize = title && parseFloat(getComputedStyle(title).fontSize);
    const headNow = new Map(HEAD.map(s => [s, seen($(s))])), tailNow = new Map(TAIL.map(s => [s, seen($(s))]));
    const newRest = restOf(b).map(el => [el, seen(el)]).filter(([el, r]) => onScreen(r) && !column?.contains(el)).slice(0, 24);
    const rowsNow = same ? [...(b.panel?.querySelectorAll('.combo') || [])].slice(0, 16).map(el => [el, seen(el)]).filter(([, r]) => onScreen(r)) : [];
    const railNow = same ? railBlocks().map(el => [el, seen(el)]).filter(([, r]) => r) : [];
    const railBox = same && a.rail ? a.rail.getBoundingClientRect() : null;
    swaps = swaps.filter(s => !s.el.closest('.page-head')); // the head changes over here
    const go = (el, frames, o = {}) => { const an = el.animate(frames, { duration: TURN_MS, easing: EASE_SPRING, fill: 'backwards', id: 'ui-turn', ...o }); anims.push(an); return an; };
    const show = (el, o = 0, ms = 140) => { if (o < 1) go(el, [{ opacity: o }, { opacity: 1 }], { duration: ms, delay: OUT_MS, easing: 'linear' }); };
    const leave = (el, o = 1) => go(el, [{ opacity: o }, { opacity: 0 }], { duration: OUT_MS, easing: 'linear', fill: 'both' });
    const bar = $('.site-header')?.getBoundingClientRect(), sticky = bar && bar.width > innerWidth / 2 ? bar.bottom : 0; // the list at the left edge covers nothing
    const visible = s => { const top = Math.max(s.y, Math.min(sticky, s.y + s.h - 1)); return { ...s, y: top, h: s.h - (top - s.y) }; };
    // A box becomes another box: it slides and its edge opens. Text is never stretched.
    const become = (el, start, end) => {
      const s = visible(start), dx = Math.min(0, s.x - end.x), l = Math.max(0, s.x - end.x), r = Math.max(0, end.x + dx + end.w - (s.x + s.w)), bot = Math.max(0, end.h - s.h);
      go(el, [{ transform: `translate(${px(dx)}, ${px(s.y - end.y)})`, clipPath: clipTo(0, r, bot, l) }, { transform: 'none', clipPath: clipTo(0, 0, 0, 0) }]);
    };
    // Only the ground of a panel travels to its new place; its words fade where they are, so none cross each other.
    const grounds = document.createElement('div'), tall = innerHeight + 80;
    grounds.className = 'ui-held ui-held--under';
    grounds.setAttribute('aria-hidden', 'true');
    grounds.style.cssText = 'left:0;top:0';
    const ground = (s, e) => {
      const p = document.createElement('i'), w = Math.max(s.w, e.w), h = Math.min(tall, Math.max(s.h, e.h)), at = r => ({ transform: `translate(${px(r.x)}, ${px(r.y)})`, clipPath: clipTo(0, w - r.w, h - Math.min(h, r.h), 0) });
      Object.assign(p.style, { width: px(w), height: px(h) });
      grounds.append(p);
      go(p, [at(s), at(e)], { fill: 'both' });
    };
    for (const role of ['lead', 'panel']) {
      const s = own[role] || was[role], e = now[role], carried = same && role === 'panel' && rowsNow.length;
      if (onScreen(e)) {
        if (carried) { if (onScreen(s)) become(b[role], s, e); }
        else if (role === 'lead' && onStage(b.lead)) show(b.lead);
        else { ground(onScreen(s) ? s : { ...e, h: 0 }, e); show(b[role], own[role]?.o); }
      }
      if (!same && onScreen(was[role])) leave(a[role], was[role].o);
    }
    // The rail closes towards its own edge while the table takes its place, and opens the same way back.
    if (!same) for (const [el, box, open] of [[a.rail, was.rail, false], [b.rail, now.rail, true]]) {
      if (!onScreen(box)) continue;
      const shut = box.w > innerWidth * .6 ? { ...box, h: 0 } : { ...box, w: 0 };
      if (open) { ground(own.rail || shut, box); show(el, own.rail?.o); } else { ground(box, shut); leave(el, box.o); }
    }
    document.querySelector('body > main').prepend(grounds);
    // Same frame, new question: line-ups travel to their new rank, a new condition opens in its gap.
    if (same) {
      if (b.panel) { b.panel.style.background = 'none'; clean.push(() => { b.panel.style.background = ''; }); }
      for (const [el, r] of rowsNow) {
        const s = rows.get(el.dataset.key);
        if (s) go(el, [{ transform: `translate(${px(s.x - r.x)}, ${px(s.y - r.y)})` }, { transform: 'none' }]); else show(el);
      }
      // 空战 and 陆战 ask for other things: the frame of the conditions stays, all of its content changes over at once.
      const other = railNow.filter(([el]) => rail.has(railKey(el))).length < railNow.length / 2;
      if (other) for (const [el] of railNow) show(el);
      else for (const [el, r] of railNow) {
        const s = rail.get(railKey(el));
        if (!s) go(el, [{ clipPath: clipTo(0, 0, r.h, 0) }, { clipPath: clipTo(0, 0, 0, 0) }]);
        else if (Math.abs(s.y - r.y) > 1) go(el, [{ transform: `translate(0, ${px(s.y - r.y)})` }, { transform: 'none' }]);
      }
      const left = new Set(railNow.map(([el]) => railKey(el))), box = $('#controls');
      for (const [key, s] of rail) if ((other || !left.has(key)) && onScreen(s) && !s.el.isConnected) { for (const n of [s.el, ...s.el.querySelectorAll('[id]')]) n.removeAttribute('id'); s.el.inert = true; box.append(s.el); s.el.classList.add('ui-stand-in'); pin(s.el, s, { display: s.display, under: false, frame: getComputedStyle(a.rail).position === 'static' ? { x: corner.x - scrollX, y: corner.y - scrollY } : railBox }); clean.push(() => { pins.delete(s.el); s.el.remove(); }); leave(s.el); }
      if (was.rail && now.rail && was.rail.h < now.rail.h - 1) go(b.rail, [{ clipPath: clipTo(0, 0, now.rail.h - was.rail.h, 0) }, { clipPath: clipTo(0, 0, 0, 0) }]);
      if (column) leave(column);
    } else for (const [el, box] of oldRest) leave(el, box.o);
    // Parts only the new view has: bars unfold from the edge above them, blocks appear over what they replace.
    for (const [el, r] of newRest) {
      if (el.matches('.cb-top, .cb-controls, .jumps')) go(el, [{ clipPath: clipTo(0, 0, r.h, 0) }, { clipPath: clipTo(0, 0, 0, 0) }], { duration: 300, easing: EASE_OUT });
      show(el);
    }
    // Page head.
    if (titleNow && titleWas.box) carryTitle(title, titleWas, titleNow, titleSize);
    else if (titleNow) show(title);
    else if (titleWas.box) { ghosts.append(titleWas.twin); leave(titleWas.twin); } // phones: the rankings have no visible title
    for (const [s, w] of head) {
      const el = $(s), n = headNow.get(s), moved = n && w.box && (Math.abs(n.x - w.box.x) > 1 || Math.abs(n.y - w.box.y) > 1), changed = n && w.box && el.innerHTML !== w.html;
      if (moved && !changed) go(el, [{ transform: `translate(${px(w.box.x - n.x)}, ${px(w.box.y - n.y)})` }, { transform: 'none' }]);
      if (n && (!w.box || changed)) show(el);
      if (w.twin && (!n || changed)) { ghosts.append(w.twin); leave(w.twin); }
    }
    for (const [s, w] of tail) { const n = tailNow.get(s); if (!onScreen(n)) continue; if (onScreen(w)) go($(s), [{ transform: `translate(0, ${px(w.y - n.y)})` }, { transform: 'none' }]); else show($(s)); }
    Object.assign(ghosts.style, { left: px(-origin.x), top: px(-origin.y) });
    document.body.append(ghosts);
    const zero = grounds.getBoundingClientRect();
    Object.assign(grounds.style, { left: px(-zero.x), top: px(-zero.y) });

    const over = { end(keep) {
      if (turning === over) turning = null;
      for (const an of anims) an.cancel();
      for (const f of clean) f();
      ghosts.remove();
      grounds.remove();
      if (column) { pins.delete(column); column.remove(); }
      if (!same) unpin(a.view);
      if (keep) unpin(keep);
    } };
    turning = over;
    Promise.allSettled(anims.map(an => an.finished)).then(() => { if (turning === over) over.end(); });
    return;

    function railBlocks() { return [...document.querySelectorAll('#controls .primary-fields > *, #controls > .fields:first-child > *, #controls > .more-filters')]; }
    function railKey(el) { return el.id || el.querySelector('input, select')?.id || el.className + '|' + (el.getAttribute('aria-label') || (el.matches('.label, .hint') ? el.textContent.slice(0, 12) : '')); }

    // The words both titles share stay put; the rest changes over.
    function carryTitle(el, old, end, size) {
      const s0 = old.size, k = s0 * old.scale / size, text = el.textContent;
      const A = [...old.text], B = [...text];
      let n = 0;
      while (n < A.length && n < B.length && A[n] === B[n]) n++;
      if (n && /\w/.test(A[n - 1]) && /\w/.test((A[n] || '') + (B[n] || ''))) while (n && /\w/.test(A[n - 1])) n--; // never cut a name in two
      const oneLine = end.h < size * 1.7 && old.box.h < s0 * old.scale * 1.7;
      const from = `translate(${px(old.box.x - end.x)}, ${px(old.box.y - end.y)}) scale(${k.toFixed(4)})`;
      if (from !== 'translate(0.0px, 0.0px) scale(1.0000)') { el.style.transformOrigin = '0 0'; clean.push(() => { el.style.transformOrigin = ''; }); go(el, [{ transform: from }, { transform: 'none' }]); }
      if (old.text === text) return;
      const part = t => { const i = document.createElement('span'); i.textContent = t; if (oneLine) i.style.cssText = 'display:inline-block;white-space:pre'; return i; };
      const fresh = part(B.slice(n).join('')), gone = part(A.slice(n).join('')), kept = document.createElement('span');
      kept.textContent = A.slice(0, n).join(''); kept.style.visibility = 'hidden';
      el.replaceChildren(B.slice(0, n).join(''), fresh);
      clean.push(() => { if (fresh.parentNode === el) el.textContent = text; });
      old.twin.replaceChildren(kept, gone);
      Object.assign(old.twin.style, { height: 'auto', transformOrigin: '0 0', whiteSpace: oneLine ? 'pre' : 'normal' });
      ghosts.append(old.twin);
      go(old.twin, [{ transform: `scale(${old.scale.toFixed(4)})` }, { transform: `translate(${px(end.x - old.box.x)}, ${px(end.y - old.box.y)}) scale(${(size / s0).toFixed(4)})` }], { fill: 'both' });
      go(gone, [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(-38%)' }], { duration: OUT_MS, easing: 'ease-in', fill: 'both' });
      go(fresh, [{ opacity: 0, transform: 'translateY(38%)' }, { opacity: 1, transform: 'none' }], { duration: 220, delay: OUT_MS, easing: EASE_OUT });
    }

  }
  if (canAnimate) document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') turning?.end(); });

  // ---- Page head ---------------------------------------------------------------
  // Every page has the same head: title and one line under it, at the right end a picture and one number on a dark wedge
  // with an accent edge, below them what can be chosen for the whole page (look.css, 1).
  const HEAD_PARTS = '<div class="ef-stage" data-contour="light" aria-hidden="true"><i class="ef-wedge"></i><i class="ef-slash"></i></div><k-art class="head-art" aria-hidden="true" hidden></k-art>' +
    '<div class="head-answer"><span class="head-answer__label"></span><data></data><span class="head-answer__note"></span></div>';
  /** Fills the right end. What is left out stays as it is; art: '' takes the picture away. */
  function pageHead(head, { label, text, value, note, art } = {}) {
    const box = head?.querySelector('.head-answer'), pic = head?.querySelector('.head-art');
    if (!box) return;
    const put = (el, t) => { if (t != null && el.textContent !== t) { const had = el.textContent; if (had) swapText(el, t); else el.textContent = t; } };
    put(box.querySelector('.head-answer__label'), label);
    put(box.querySelector('data'), text);
    if (text != null) sizeNumber(box, text);
    if (value != null) box.querySelector('data').value = value;
    put(box.querySelector('.head-answer__note'), note);
    if (art != null) headPicture(pic, 'unit', art);
  }
  /** Long numbers get a smaller size (look.css, 1). */
  function sizeNumber(box, text) { box.style.setProperty('--len', String(text).length); box.classList.toggle('is-wait', text === '—'); fitStage(); }
  /** The picture in the head. Another one waits until the old one has faded. No id: no picture. */
  function headPicture(pic, kind, id) {
    if (!pic || pic.want === kind + id) return;
    const had = !pic.hidden && (pic.hasAttribute('unit') || pic.hasAttribute('weapon')), mine = () => pic.want === kind + id;
    pic.want = kind + id;
    if (kind === 'unit' && id) for (const [key, first] of Object.entries(SIDE_ART)) document.querySelector(`.site-side [data-side-set="${key}"] k-art`)?.setAttribute('unit', first === id ? SIDE_ART_2[key] : first);
    const moves = canMove() && pic.getClientRects().length, shape = id ? global.KobeArt?.outline?.(kind, id) : null;
    const out = had && moves ? pic.animate([{ opacity: 1 }, { opacity: 0 }], { duration: OUT_MS, easing: 'linear', fill: 'forwards' }) : null;
    Promise.all([shape, out?.finished]).then(([outline]) => {
      if (!mine()) return;
      pic.hidden = !id;
      pic.outline = outline;
      if (id) { pic.removeAttribute(kind === 'unit' ? 'weapon' : 'unit'); pic.setAttribute(kind, id); }
      fitStage();
      if (id && moves) pic.animate([{ opacity: 0, transform: 'translateX(28px)' }, { opacity: 1, offset: .5 }, { opacity: 1, transform: 'none' }], { duration: 320, easing: EASE_SPRING });
    }, () => {}).finally(() => out?.cancel());
  }

  // ---- Stage -----------------------------------------------------------------
  // The stage of a page (look.css, 1) is as high as its words need. On it the vehicle gets the largest place where all of it
  // can be seen: inside the stage, right of the words, clear of the number. Its real outline is used, not its box.
  const STAGE_SAYS = '#insight > .ui-insight, #combat-view > .ui-insight, #dashboard > .ui-insight, .tss-answer > .ui-insight, .hm > .page-head ~ .hm-lead, #pilotHead:not([hidden]) ~ .pd-searchbar';
  let stageWatch = null;
  const placeOf = el => { let x = 0, y = 0; for (let n = el; n; n = n.offsetParent) { x += n.offsetLeft; y += n.offsetTop; } return { x, y }; }; // where it is laid out, whatever moves it now
  function fitStage() {
    if (typeof document === 'undefined' || !global.ResizeObserver) return;
    const head = [...document.querySelectorAll('.page-head, .pd-head')].find(el => el.offsetWidth), ans = head?.querySelector('.head-answer, .pd-rating');
    if (!ans || !head.querySelector('.ef-stage')) return;
    stageWatch ||= new ResizeObserver(() => fitStage());
    const main = head.closest('main'), phone = innerWidth < 760, H = placeOf(head), up = Math.max(0, H.y - placeOf(main).y);
    const says = [...main.querySelectorAll(STAGE_SAYS)].find(el => el.offsetHeight && !el.closest('.is-staged, .ui-stand-in, [style*="position: absolute"]'));
    const box = el => { const p = placeOf(el), l = p.x - H.x, t = p.y - H.y; return { l, t, r: l + el.offsetWidth, b: t + el.offsetHeight }; };
    for (const el of [head, ans, ans.querySelector('data, strong'), says]) if (el) stageWatch.observe(el);
    head.classList.toggle('has-say', !!says);
    head.style.setProperty('--up', px(up));
    const min = (parseFloat(getComputedStyle(head).getPropertyValue('--stage-min')) || 240) - up;
    let high, top = 0;
    if (phone) {
      const a = box(ans);
      top = a.t; high = a.b;
      head.style.setProperty('--band', px(top + up));
    } else {
      const need = () => { if (says) main.style.setProperty('--say-min', px(Math.max(0, min - box(says).t))); return says ? box(says).b : box(head).b; };
      main.classList.remove('is-tight');
      if ((high = need()) > min + 1) { main.classList.add('is-tight'); high = need(); }
      high = Math.max(min, high);
    }
    high = Math.round(high);
    head.style.setProperty('--stage-to', px(high + up));
    placeArt(head, ans, { top, high, phone, H, box });
    if (!head.classList.contains('is-live')) requestAnimationFrame(() => requestAnimationFrame(() => head.classList.add('is-live')));
  }
  function placeArt(head, ans, { top, high, phone, H, box }) {
    const pic = head.querySelector('.head-art');
    if (!pic || pic.hidden) return;
    const shape = pic.outline;
    pic.classList.toggle('is-set', !!shape || !pic.hasAttribute('unit') && !pic.hasAttribute('weapon'));
    if (!shape) return;
    const { cols, rows, mask, box: [l, t, r, b] } = shape, ratio = cols / rows;
    const root = document.documentElement, right = Math.min(root.clientWidth - H.x - 10, head.offsetWidth + 160);
    const left = phone ? 0 : (parseFloat(getComputedStyle(head).getPropertyValue('--wedge-x')) || head.offsetWidth / 2) - 30, foot = high - 5, room = foot - top - 5, gap = phone ? 8 : 18;
    const hits = (x, y, h, o) => {
      const cell = h / rows, c0 = Math.max(0, Math.floor((o.l - gap - x) / cell)), c1 = Math.min(cols - 1, Math.floor((o.r + gap - x) / cell));
      const r0 = Math.max(0, Math.floor((o.t - 4 - y) / cell)), r1 = Math.min(rows - 1, Math.floor((o.b + 4 - y) / cell));
      for (let j = r0; j <= r1; j++) for (let i = c0; i <= c1; i++) if (mask[j * cols + i]) return true;
      return false;
    };
    let best = null;
    for (const k of [1, .82]) { // a very wide or tall one: the number steps back a little
      head.style.setProperty('--num-k', k);
      const words = [...ans.children].filter(el => el.offsetWidth).map(box), most = Math.min(room / (b - t), (right - left) / (r - l) / ratio);
      search: for (let h = most; h > most * .3; h *= .97) {
        const free = right - left - (r - l) * ratio * h, y = foot - b * h;
        for (const at of phone ? [1, .96, .92, .85, .75] : [.3, .15, 0, .45, .6]) {
          const x = left - l * ratio * h + free * at;
          if (words.some(o => hits(x, y, h, o))) continue;
          if (!best || h > best.h * 1.12) best = { h, x, y, k };
          break search;
        }
      }
      if (best && best.h * (b - t) > room * .64) break;
    }
    if (!best) return;
    head.style.setProperty('--num-k', best.k);
    pic.style.setProperty('--art-h', px(Math.round(best.h)));
    pic.style.left = px(best.x); pic.style.top = px(best.y);
  }
  // A tank for 陆战 at a BR and, if one is chosen, of a country: up to 5.7, up to 8.7, up to 10.7, above.
  const TANKS = {
    '': ['ussr_t_34_85_zis_53', 'germ_pzkpfw_vi_ausf_b_tiger_iih', 'germ_leopard_1a5', 'germ_leopard_2a7v'],
    usa: ['us_m4a3e8_76w_sherman', 'us_m46_patton', 'us_m60a3_tts', 'us_m1a2_sep2_abrams'],
    germany: ['germ_pzkpfw_vi_ausf_h1_tiger', 'germ_pzkpfw_vi_ausf_b_tiger_iih', 'germ_leopard_1a5', 'germ_leopard_2a7v'],
    ussr: ['ussr_t_34_85_zis_53', 'ussr_t_54_1951', 'ussr_t_72a', 'ussr_t_90m_2020'],
    britain: ['uk_sherman_vc_firefly', 'uk_centurion_mk_3', 'uk_chieftain_mk_10', 'uk_challenger_2_tes'],
    japan: ['jp_type_3_chi_nu', 'jp_type_61', 'jp_type_74', 'jp_type_10'],
    china: ['cn_t_34_85_d_5t', 'cn_type_59', 'cn_ztz_96', 'cn_ztz_99a'],
    italy: ['it_m26_ariete', 'it_leopard_1a2', 'it_of_40_mk_2a', 'it_c1_ariete'],
    france: ['fr_arl_44', 'fr_amx_50_surbaisse', 'fr_amx_30_b2', 'fr_leclerc_s2'],
    sweden: ['sw_strv_74', 'sw_strv_81', 'sw_strv_103c', 'sw_strv_122b_plus'],
    israel: ['il_m_51', 'il_magach_3', 'il_merkava_mk_1', 'il_merkava_mk_4m'],
  };
  const PLANES = ['spitfire_ix', 'mig_29smt_9_19', 'f_14b', 'rafale_c_f3'];
  /** An aircraft for 空战 pages that are about no aircraft in particular. */
  const planeAt = br => PLANES[!(br > 0) || br > 13.7 ? 3 : br > 12 ? 2 : br > 8 ? 1 : 0];
  const tankAt = (br, nation = '') => (Object.hasOwn(TANKS, nation) ? TANKS[nation] : TANKS[''])[!(br > 0) || br > 10.7 ? 3 : br > 8.7 ? 2 : br > 5.7 ? 1 : 0];

  // ---- Unfolding ---------------------------------------------------------------
  // A detail opens out of the row that was clicked: its lower edge and everything below it move as one.
  // Closing plays the same way back. Pages just toggle `hidden`, `open` or insert a row; this watches the click.
  const FOLD_MS = 360;
  const folding = new Map(); // element (or the stand-in of a closed one) -> its running reveal
  const POPUP = 'details > :is(.pd-more__menu), .cb-more > div, .cb-picker > div, .pd-fields > div';
  function watchFold(trigger) {
    const line = trigger.closest('tr, summary') || trigger, stop = trigger.closest('dialog') || document.body;
    const sweep = () => {
      const out = new Map();
      for (let n = line; n && n !== stop; n = n.parentElement) {
        for (let s = n.nextElementSibling; s && out.size < 60; s = s.nextElementSibling) {
          if (pins.has(s) || s.matches('script, .ui-held, .ui-ghost, dialog, .site-toast')) continue;
          // The content of a closed <details> has boxes but is not shown.
          const r = (s.checkVisibility ? s.checkVisibility() : s.getClientRects().length) ? s.getBoundingClientRect() : null;
          if (r && r.top > innerHeight + 900) break;
          out.set(s, r && r.height ? r : null);
        }
      }
      return out;
    };
    const popups = [...document.querySelectorAll(POPUP)].filter(el => el.getClientRects().length).map(el => [el, copyMenu(el)]);
    const before = sweep(), details = line.matches('summary') && line.parentElement.open && !line.parentElement.querySelector(POPUP) ? [...line.parentElement.children].filter(c => c !== line).map(c => [c, c.getBoundingClientRect()]) : [];
    const stood = details.map(([c, r]) => [c.cloneNode(true), r, seen(c)]);
    requestAnimationFrame(() => {
      for (const [el, ghost] of popups) if (!el.getClientRects().length) closeMenu(el, ghost);
      for (const el of document.querySelectorAll(POPUP)) if (el.getClientRects().length && !popups.some(([p]) => p === el)) openMenu(el);
      for (const el of before.keys()) for (const a of el.getAnimations()) if (a.id === 'ui-fold' && !folding.has(el)) a.cancel(); // measure where things rest
      const after = sweep(), moved = [];
      let shown = null, gone = null;
      for (const [el, r] of after) {
        const old = before.get(el);
        // New: it was hidden, or it was just put right behind the row. (Others merely came into range.)
        if (r && !shown && (before.has(el) ? !old : el === line.nextElementSibling) && !el.matches(POPUP)) shown = [el, r];
        else if (r && old && Math.abs(old.top - r.top) > 1) moved.push([el, old.top - r.top]);
      }
      if (!shown && !moved.length && !details.length) return;
      for (const [el, old] of before) if (old && el.isConnected && !after.get(el) && !el.matches(POPUP)) { gone = [el, old]; break; }
      const opts = { duration: FOLD_MS, easing: EASE_SPRING, fill: 'backwards', id: 'ui-fold' };
      if (shown) {
        const [el, r] = shown, was = folding.get(el), h = was ? was.height() : 0;
        was?.end();
        reveal(el, h, r.height, opts);
      } else if (gone) {
        const [el, r] = gone, h = folding.get(el)?.height() ?? r.height;
        folding.get(el)?.end();
        stow(el, r, h, opts);
      } else if (details.length && !line.parentElement.open) {
        // A closed <details> cannot show its content any more: a stand-in folds up in its place.
        const host = line.parentElement.parentElement;
        for (const [twin, r, box] of stood) { host.append(twin); stow(twin, r, box ? box.h : r.height, opts, twin); }
      }
      for (const [el, d] of moved) { if (near(el.getBoundingClientRect(), Math.abs(d))) el.animate([{ transform: `translateY(${px(d)})` }, { transform: 'none' }], opts); }
    });
  }
  function reveal(el, from, full, opts) {
    // Table rows cannot be clipped as a box in every browser, their cells can.
    const parts = el.nodeName === 'TR' ? [...el.children] : [el];
    const runs = parts.map(c => c.animate([{ clipPath: clipTo(0, 0, full - from, 0) }, { clipPath: clipTo(0, 0, 0, 0) }], opts));
    track(el, parts[0], full, runs, () => {});
  }
  // What was closed is gone at once, for the page and for assistive technology; a copy folds up in its place.
  function stow(el, r, from, opts, twin = el.cloneNode(true)) {
    let layer = twin;
    twin.hidden = false;
    for (const n of [twin, ...twin.querySelectorAll('[id]')]) n.removeAttribute('id');
    if (el.nodeName === 'TR') { layer = document.createElement('tbody'); layer.append(twin); el.closest('table').append(layer); }
    else if (!twin.isConnected) el.after(twin);
    layer.classList.add('ui-stand-in');
    layer.setAttribute('aria-hidden', 'true');
    pin(layer, { x: r.left, y: r.top, w: r.width, h: r.height }, { under: false }); // above the panel's own ground; its clipped edge meets the rows moving up
    if (layer !== twin) for (const n of [twin, ...twin.children]) n.style.cssText = 'display:block;width:100%';
    const run = layer.animate([{ clipPath: clipTo(0, 0, r.height - from, 0) }, { clipPath: clipTo(0, 0, r.height, 0) }], { ...opts, fill: 'both' });
    track(el, layer, r.height, [run], () => { pins.delete(layer); layer.remove(); });
  }
  function track(el, face, full, runs, done) {
    const job = { height: () => Math.max(0, full - (seen(face) ? full - seen(face).h : full)), end() { if (folding.get(el) !== job) return; folding.delete(el); for (const a of runs) a.cancel(); done(); } };
    folding.set(el, job);
    Promise.allSettled(runs.map(a => a.finished)).then(() => job.end());
  }
  // Content that arrives later (a scoreboard after its download) opens the space it needs the same way.
  function grow(el, change) {
    if (!canMove() || !el?.getClientRects().length) return change();
    const h = el.getBoundingClientRect().height, out = [];
    const each = fn => { for (let n = el; n && n !== document.body; n = n.parentElement) for (let s = n.nextElementSibling, i = 0; s && i < 30; s = s.nextElementSibling, i++) fn(s); };
    each(s => { if (s.getClientRects().length) out.push([s, s.getBoundingClientRect().top]); });
    folding.get(el.closest('tr') || el)?.end();
    const done = change();
    const now = el.getBoundingClientRect(), opts = { duration: FOLD_MS, easing: EASE_SPRING, fill: 'backwards', id: 'ui-fold' };
    if (now.height > h + 1) reveal(el, h, now.height, opts);
    for (const [s, top] of out) { const d = top - s.getBoundingClientRect().top; if (Math.abs(d) > 1 && near(s.getBoundingClientRect(), Math.abs(d))) s.animate([{ transform: `translateY(${px(d)})` }, { transform: 'none' }], opts); }
    return done;
  }

  // Menus come out of the corner of their button.
  function menuCorner(el) {
    const r = el.getBoundingClientRect(), b = (el.parentElement.querySelector(':scope > summary') || el.parentElement).getBoundingClientRect();
    return clipTo(0, Math.max(0, r.right - b.right), Math.max(0, r.height - 4), Math.max(0, b.left - r.left));
  }
  const OPEN_BOX = 'inset(-48px)';
  function openMenu(el) { el.animate([{ clipPath: menuCorner(el), opacity: .4 }, { clipPath: OPEN_BOX, opacity: 1 }], { duration: 220, easing: EASE_OUT, id: 'ui-menu' }); }
  function copyMenu(el) { return { box: seen(el), corner: menuCorner(el), twin: el.cloneNode(true) }; }
  function closeMenu(el, { box, corner, twin }) {
    if (!box || !el.isConnected) return;
    const host = el.parentElement.parentElement;
    twin.className = (el.className + ' ui-stand-in ui-stand-in--menu').trim();
    twin.setAttribute('aria-hidden', 'true');
    twin.querySelectorAll('[id]').forEach(n => n.removeAttribute('id'));
    twin.style.cssText = `background:${getComputedStyle(el).backgroundColor};padding:${getComputedStyle(el).padding};display:grid`;
    host.append(twin);
    pin(twin, box, { display: 'grid', under: false });
    const a = twin.animate([{ clipPath: OPEN_BOX, opacity: 1 }, { clipPath: corner, opacity: .4 }], { duration: 130, easing: 'ease-in', fill: 'forwards' });
    a.onfinish = a.oncancel = () => { pins.delete(twin); twin.remove(); };
  }

  // Dialogs and popovers open out of whatever was pressed and close back into it. Nothing pressed (a link
  // from elsewhere, a shortcut): the site search uses its button, the rest rises a little.
  let pressed = null;
  const press = el => { const t = el?.closest?.('button, a, summary, label, tr, [role="button"], [tabindex]:not(main *[tabindex="-1"])'); if (t) pressed = { el: t, at: performance.now() }; };
  function sourceBox(layer) {
    const el = layer.matches('.ui-find') ? document.querySelector('[data-site-find]') : layer.matches('.ui-accent') ? document.querySelector('[data-site-accent]') : layer.uiSource;
    const r = el?.isConnected && !layer.contains(el) && el.getClientRects().length ? el.getBoundingClientRect() : null;
    return r && near(r) ? r : null;
  }
  function doorway(layer) {
    const s = sourceBox(layer), f = layer.getBoundingClientRect();
    if (!s || !f.width) return { transform: 'translateY(8px)', clipPath: OPEN_BOX, opacity: 0 };
    const w = Math.min(s.width, f.width), h = Math.min(s.height, f.height);
    const x = Math.min(Math.max(s.left - f.left, 0), f.width - w), y = Math.min(Math.max(s.top - f.top, 0), f.height - h);
    return { transform: `translate(${px(s.left - f.left - x)}, ${px(s.top - f.top - y)})`, clipPath: clipTo(y, f.width - w - x, f.height - h - y, x), opacity: 0 };
  }
  const OPENED = { transform: 'none', clipPath: OPEN_BOX, opacity: 1 };
  function watchLayer(e) {
    const el = e.target;
    if (!canMove() || !el.matches?.('dialog, [popover]') || el.matches('.site-toast')) return;
    const running = el.uiMotion;
    if (e.newState === 'open') {
      el.uiSource = pressed && performance.now() - pressed.at < 4000 && !el.contains(pressed.el) ? pressed.el : null;
      requestAnimationFrame(() => {
        if (!el.isConnected || !el.getClientRects().length) return;
        running?.cancel();
        const door = doorway(el), hop = door.transform.startsWith('translateY');
        el.uiMotion = el.animate([door, { opacity: 1, offset: hop ? .6 : .22 }, OPENED], { duration: hop ? 220 : 340, easing: hop ? EASE_OUT : EASE_SPRING, id: 'ui-layer' });
      });
    } else if (el.getClientRects().length) {
      const cs = getComputedStyle(el), now = { transform: cs.transform, clipPath: cs.clipPath === 'none' ? OPEN_BOX : cs.clipPath, opacity: cs.opacity };
      running?.cancel();
      el.uiMotion = el.animate([now, { opacity: 1, offset: .55 }, doorway(el)], { duration: 200, easing: 'cubic-bezier(.4, 0, .7, .4)', fill: 'forwards', id: 'ui-layer' });
      const mine = el.uiMotion;
      mine.finished.then(() => { if (el.uiMotion === mine) { mine.cancel(); el.uiMotion = null; } }, () => {});
    }
  }
  function bindContinuity() {
    document.addEventListener('beforetoggle', watchLayer, true);
    document.addEventListener('click', e => {
      if (!e.target?.closest || e.button) return;
      for (const el of pins.keys()) if (el.contains(e.target)) { e.preventDefault(); e.stopPropagation(); return; } // on its way out
      press(e.target);
      if (!canMove()) return;
      const t = e.target.closest('summary, [aria-expanded], main tr, dialog tr') || (document.querySelector('details[open] > summary') && e.target);
      if (t && !t.closest('.site-header')) watchFold(t);
    }, true);
  }

  // Swap a whole block through a view transition: the old one stays until the new one lies over it (CSS 9.2).
  // `dir`: -1, 0 or 1. Called again while one is running, that one hurries to its end first, so nothing jumps.
  let vtRunning = null, vtWaiting = [];
  function transition(update, dir = 0) {
    if (!canMove() || typeof document.startViewTransition !== 'function') return Promise.resolve(update());
    return new Promise((done, fail) => {
      vtWaiting.push({ update, dir, done, fail });
      if (vtRunning) for (const a of document.getAnimations()) { if (a.effect?.pseudoElement?.startsWith('::view-transition')) a.updatePlaybackRate(4); }
      else nextTransition();
    });
  }
  function nextTransition() {
    const jobs = vtWaiting.splice(0);
    if (!jobs.length) return;
    const rootStyle = document.documentElement.style, dir = jobs.at(-1).dir;
    rootStyle.setProperty('--vt-x', dir * 24 + 'px');
    rootStyle.setProperty('--vt-y', dir ? '0px' : '10px');
    const top = () => document.querySelector('body > main')?.getBoundingClientRect().top ?? 0, was = top();
    const vt = vtRunning = document.startViewTransition(async () => {
      for (const j of jobs) { try { j.done(await j.update()); } catch (err) { j.fail(err); } }
      rootStyle.setProperty('--vt-top', was - top() + 'px');
    });
    vt.ready.catch(() => {});
    const over = () => { vtRunning = null; for (const p of ['--vt-x', '--vt-y', '--vt-top']) rootStyle.removeProperty(p); nextTransition(); };
    vt.finished.then(over, over);
  }
  // Sections of the index page: the hash drives the router. The answer to the click comes first (the plate and
  // the ground move at once); the router keeps the old view on screen until the new one is ready, then calls turn().
  function goSection(navKey) {
    setActive(navKey);
    location.hash = navKey === 'avoid' ? '#avoid?battle=' + side : navKey === 'combat' && side === 'ground' ? '#combat?board=ground' : '#' + navKey;
  }

  // The nav plate also travels between pages: the page being left notes its section, the next one starts there.
  const NAV_FROM_KEY = 'kobe.nav.from';
  function noteNavFrom() {
    try { global.sessionStorage?.setItem(NAV_FROM_KEY, JSON.stringify({ key: detectActiveKey(null), side, at: Date.now(), y: Math.round(scrollY) })); } catch {}
  }
  /** The cut of the switch starts where the last page had it. Within one page the stylesheet moves it. */
  function slideCut(was) {
    const box = document.querySelector('.site-side'), root = document.documentElement;
    if (!box || !canMove()) return;
    const to = getComputedStyle(box).getPropertyValue('--cut'); root.dataset.side = was;
    const start = getComputedStyle(box).getPropertyValue('--cut-at'); root.dataset.side = side;
    if (start.trim()) box.animate([{ '--cut': start }, { '--cut': to }], { duration: 420, easing: EASE_SPRING });
  }
  function slideNavFromLastPage(header, active) {
    if (!canMove()) return;
    let from = null;
    try { from = JSON.parse(global.sessionStorage?.getItem(NAV_FROM_KEY) || 'null'); global.sessionStorage?.removeItem(NAV_FROM_KEY); } catch {}
    if (!from || Date.now() - from.at > 8000) return;
    if (from.side && from.side !== side) slideCut(from.side);
    if (from.key === active) return;
    cameFrom = from.key;
    const a = header.querySelector(`.site-nav__link[data-nav="${VALID_NAV_KEYS.has(from.key) ? from.key : ''}"]`);
    const b = header.querySelector('.site-nav__link.is-active');
    if (a && b) slidePlate(b, plateRect(a));
  }

  // ---- Contour field ---------------------------------------------------------
  // Survey contour lines as the one ground texture of a screen (endfield decoration.md: few, smooth, never
  // crossing, very faint). Each section has its own terrain and changing section makes it flow into the
  // next; under a mouse the ground lifts slightly. The loop stops as soon as it is at rest.
  // Edges are analytic: distance to the line = |height − level| / |gradient| with the exact gradient of the
  // noise (fwidth() works in 2×2 blocks), drawn at the display's real pixel grid. Hence no jaggies at any scale.
  const CONTOUR_VS = '#version 300 es\nvoid main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(p*2.-1.,0.,1.);}';
  const CONTOUR_FS = `#version 300 es
precision highp float;
uniform vec2 uSize; uniform float uDpr, uTurn, uRise, uShift; uniform vec3 uHill; uniform vec4 uInk; uniform vec2 uAlpha; uniform float uField;
out vec4 color;
vec2 dirAt(ivec2 c){
  uvec2 q = uvec2(c + 32768) * uvec2(1597334673u, 3812015801u);
  uint h = q.x ^ q.y; h ^= h >> 15; h *= 2246822519u; h ^= h >> 13;
  float a = float(h & 65535u) * 9.58737992e-5 + uTurn;
  return vec2(cos(a), sin(a));
}
// Gradient noise with its exact derivative (value, d/dx, d/dy).
vec3 noise(vec2 p){
  ivec2 i = ivec2(floor(p)); vec2 f = fract(p);
  vec2 u = f*f*f*(f*(f*6.-15.)+10.), du = 30.*f*f*(f*(f-2.)+1.);
  vec2 ga = dirAt(i), gb = dirAt(i+ivec2(1,0)), gc = dirAt(i+ivec2(0,1)), gd = dirAt(i+ivec2(1,1));
  float va = dot(ga,f), vb = dot(gb,f-vec2(1,0)), vc = dot(gc,f-vec2(0,1)), vd = dot(gd,f-vec2(1,1));
  return vec3(va+u.x*(vb-va)+u.y*(vc-va)+u.x*u.y*(va-vb-vc+vd),
    ga+u.x*(gb-ga)+u.y*(gc-ga)+u.x*u.y*(ga-gb-gc+gd)+du*(u.yx*(va-vb-vc+vd)+vec2(vb,vc)-va));
}
void main(){
  vec2 px = vec2(gl_FragCoord.x, uSize.y - gl_FragCoord.y) / uDpr;      // CSS px, y down
  float s1 = 1./430., s2 = 1./190.;
  vec3 a = noise((px + vec2(uShift, 0.)) * s1), b = noise((px + vec2(uShift + 910., 370.)) * s2);
  float h = a.x + .13 * b.x; vec2 g = a.yz * s1 + .13 * b.yz * s2;
  h += px.x * .00042; g.x += .00042;                                    // a long slope keeps lines open
  vec2 d = px - uHill.xy; float r2 = 1./(150.*150.), e = uHill.z * exp(-dot(d,d) * .5 * r2);
  h += e; g -= e * d * r2;
  h *= uRise; g *= uRise;
  const float STEP = .068;
  float n = h / STEP, k = floor(n + .5), slope = max(length(g), 1e-6);
  float dist = abs(n - k) * STEP / slope * uDpr, gap = STEP / slope;    // device px to the line; CSS px between lines
  bool index = mod(k, 5.) == 0.;
  float half_ = .5 * (index ? 1.3 : 1.) * uDpr;
  float line = 1. - smoothstep(half_ - .75, half_ + .75, dist);
  line *= 1. - smoothstep(260., 620., gap);                             // plateaus: fade, do not smear
  if (!index) line *= smoothstep(5., 11., gap);                         // steep ground: index lines only
  vec2 q = px / (uSize / uDpr);
  float field = uField > .5 ? 1. : mix(.22, 1., smoothstep(.18, .78, q.x)) * (1. - smoothstep(.42, 1., q.y));
  float alpha = line * (index ? uAlpha.y : uAlpha.x) * field * uInk.a;
  color = vec4(uInk.rgb * alpha, alpha);
}`;
  const CONTOUR_TURN = { kobe: 0, avoid: 1.15, combat: 2.3, pilot: 3.45, tss: 4.6, squadron: 5.2, gtss: 5.35, none: 5.5 };
  const groundTurn = key => (CONTOUR_TURN[key] ?? 0) + (side === 'ground' ? .7 : 0);
  const plates = new Set(); // contours on a coloured plate follow its ink
  const CONTOUR_TONES = { light: { ink: [0.95, 0.95, 0.95], minor: 0.085, index: 0.17 }, ink: { ink: [0.03, 0.03, 0.03], minor: 0.13, index: 0.26 } };

  function contour(canvas, { tone = 'light', turn = 0, whole = false, hover = true, shift = 0, settled = false } = {}) {
    if (!canAnimate || !canvas || typeof ResizeObserver !== 'function') return null;
    const opts = { alpha: true, antialias: false, depth: false, stencil: false, premultipliedAlpha: true, powerPreference: 'low-power' };
    // No GPU (software rendering): draw one still frame per state instead of animating on the CPU.
    let gl = null, soft = false;
    try { gl = canvas.getContext('webgl2', { ...opts, failIfMajorPerformanceCaveat: true }); if (!gl) { gl = canvas.getContext('webgl2', opts); soft = true; } } catch {}
    if (!gl) { canvas.remove(); return null; }
    const paint = { ...(CONTOUR_TONES[tone] || CONTOUR_TONES.light) };
    const sTurn = spring({ value: turn, omega: 6.2, epsilon: 0.001 }), sRise = spring({ value: settled ? 1 : 0.35, omega: 5.5, epsilon: 0.001 }), sInk = spring({ value: settled ? 1 : 0, omega: 6 });
    const hx = spring({ value: 0, omega: 8, epsilon: 0.05 }), hy = spring({ value: 0, omega: 8, epsilon: 0.05 }), hz = spring({ value: 0, omega: 6 });
    const all = [sTurn, sRise, sInk, hx, hy, hz];
    let u = null, dpr = 1, raf = 0, last = 0, seen = true, lost = false;
    const build = () => {
      const p = gl.createProgram();
      for (const [type, src] of [[gl.VERTEX_SHADER, CONTOUR_VS], [gl.FRAGMENT_SHADER, CONTOUR_FS]]) {
        const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(p, s);
      }
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) return false;
      gl.useProgram(p);
      u = {}; for (const n of ['uSize', 'uDpr', 'uTurn', 'uRise', 'uShift', 'uHill', 'uInk', 'uAlpha', 'uField']) u[n] = gl.getUniformLocation(p, n);
      return true;
    };
    if (!build()) { canvas.remove(); return null; }
    const draw = () => {
      if (lost || !canvas.width) return;
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform2f(u.uSize, canvas.width, canvas.height); gl.uniform1f(u.uDpr, dpr);
      gl.uniform1f(u.uTurn, sTurn.value); gl.uniform1f(u.uRise, sRise.value); gl.uniform1f(u.uShift, shift);
      gl.uniform3f(u.uHill, hx.value, hy.value, hz.value);
      gl.uniform4f(u.uInk, ...paint.ink, sInk.value); const quiet = canvas.width / dpr < 700 ? 0.7 : 1; // phones: text runs across the whole field
      gl.uniform2f(u.uAlpha, paint.minor * quiet, paint.index * quiet); gl.uniform1f(u.uField, whole ? 1 : 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    const tick = now => {
      raf = 0;
      if (now < groundRest) { last = 0; if (seen) raf = requestAnimationFrame(tick); return; }
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
      last = now;
      for (const s of all) s.step(dt);
      draw();
      if (all.some(s => !s.resting) && seen) raf = requestAnimationFrame(tick); else last = 0;
    };
    const wake = () => {
      if (soft || calmQuery.matches) { for (const s of all) s.jump(s.target); draw(); return; }
      if (!raf && seen) raf = requestAnimationFrame(tick);
    };
    const fit = entry => {
      const box = entry?.devicePixelContentBoxSize?.[0], ratio = global.devicePixelRatio || 1;
      if (!canvas.offsetWidth || !canvas.offsetHeight) return;
      // The observed device-pixel box is exact on fractional scales; ignore it if it disagrees with the ratio (emulated DPR).
      const px = (seen, len) => (seen && Math.abs(seen - len * ratio) < 2 ? seen : Math.round(len * ratio));
      const w = px(box?.inlineSize, canvas.offsetWidth), h = px(box?.blockSize, canvas.offsetHeight);
      const cap = Math.min(1, Math.sqrt(6e6 / (w * h)));
      canvas.width = Math.max(1, Math.round(w * cap)); canvas.height = Math.max(1, Math.round(h * cap));
      dpr = canvas.width / canvas.offsetWidth;
      draw();
    };
    const ro = new ResizeObserver(es => fit(es[es.length - 1]));
    try { ro.observe(canvas, { box: 'device-pixel-content-box' }); } catch { ro.observe(canvas); }
    if (typeof IntersectionObserver === 'function') new IntersectionObserver(es => { seen = es[es.length - 1].isIntersecting; if (seen) wake(); }).observe(canvas);
    canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); lost = true; });
    canvas.addEventListener('webglcontextrestored', () => { lost = !build(); draw(); });
    if (hover && matchMedia('(hover: hover) and (pointer: fine)').matches) {
      document.addEventListener('pointermove', e => {
        if (!seen || soft || calmQuery.matches) return;
        const r = canvas.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
        const inside = x >= 0 && y >= 0 && x <= r.width && y <= r.height;
        if (inside) { if (hz.value < 0.002 && hz.target === 0) { hx.jump(x); hy.jump(y); } else { hx.set(x); hy.set(y); } }
        const lift = inside ? 0.11 : 0;
        if (inside || hz.target !== lift) { hz.set(lift); wake(); }
      }, { passive: true });
      document.documentElement.addEventListener('pointerleave', () => { hz.set(0); wake(); });
    }
    sRise.set(1); sInk.set(1); wake();
    canvas.redraw = draw; // for whoever copies the picture (a WebGL canvas is empty after it was shown)
    if (tone === 'ink') {
      const plate = { recolour() {
        if (!canvas.isConnected) return;
        const ground = getComputedStyle(canvas.parentElement).backgroundColor.match(/[\d.]+/g)?.map(Number) || [255, 255, 255], dark = luminance(ground.slice(0, 3)) < .18;
        paint.ink = dark ? [1, 1, 1] : CONTOUR_TONES.ink.ink;
        draw();
      } };
      plates.add(plate);
      plate.recolour();
    }
    return { flowTo(next) { sTurn.set(next); wake(); }, redraw: draw };
  }

  let pageContour = null, cameFrom = '';
  // While a section is being exchanged the ground holds still for a few frames: both need the GPU at that moment.
  let groundRest = 0;
  // Contours on the stage (<… data-contour="light">) or on a bright plate ("ink"). One per screen besides the ground.
  function contourPlate(host) {
    if (!canAnimate || !host || host.querySelector(':scope > .ui-contour')) return null;
    const c = document.createElement('canvas');
    c.className = 'ui-contour';
    c.setAttribute('aria-hidden', 'true');
    host.prepend(c);
    return contour(c, { tone: host.dataset.contour === 'ink' ? 'ink' : 'light', turn: 0.6, whole: true, hover: false, shift: 1700 });
  }
  function mountContours() {
    if (!canAnimate) return;
    const key = detectActiveKey(document.querySelector('.site-header'));
    if (key !== 'tactical' && !document.querySelector('.site-contour')) {
      const c = document.createElement('canvas');
      c.className = 'site-contour';
      c.setAttribute('aria-hidden', 'true');
      document.body.prepend(c);
      // Coming from another section's page the ground is already there and flows on.
      pageContour = contour(c, { turn: groundTurn(cameFrom || key), settled: Boolean(cameFrom) });
      if (cameFrom) pageContour?.flowTo(groundTurn(key));
    }
    contourPlate(document.querySelector('[data-contour]'));
  }
  let motionStarted = false;
  function startMotion() {
    if (!canAnimate || motionStarted) return;
    motionStarted = true;
    bindSegments();
    bindContinuity();
    global.addEventListener('pagehide', noteNavFrom);
    // Leaving for another page: name what its counterpart may have (CSS 9.2). The head script does it for the page
    // being entered. Only what is on screen: a named element out of sight would fly in from nowhere.
    global.addEventListener('pageswap', e => {
      if (!e.viewTransition) return;
      noteNavFrom(); // the next page may read it before this one is hidden
      for (const [cls, sel] of [['vt-lead', '.ui-insight, .pd-say, .answer'], ['vt-panel', '#results > .panel, .cb-table, .pd-recent, .pd-match-tables, .deck, .body > *']]) {
        document.querySelectorAll('.' + cls).forEach(el => el.classList.remove(cls));
        [...document.querySelectorAll('main :is(' + sel + ')')].find(el => onScreen(seen(el)))?.classList.add(cls);
      }
      document.documentElement.classList.add('vt-from');
    });
    global.addEventListener('pageshow', () => document.documentElement.classList.remove('vt-from'));
    if (cameFrom) requestAnimationFrame(() => requestAnimationFrame(mountContours));
    const idle = global.requestIdleCallback || (fn => setTimeout(fn, 200));
    idle(mountContours, { timeout: 1500 });
  }

  let resizeObserver = null;
  function updateStickyOffset(header) {
    if (typeof document === 'undefined') return;
    const target = header || document.querySelector('.site-header[data-site-header], .site-header');
    if (!target || typeof getComputedStyle !== 'function') return;
    const pos = target.offsetWidth > innerWidth / 2 ? getComputedStyle(target).position : 'static'; // the list at the left edge covers nothing
    const height = (pos === 'sticky' || pos === 'fixed')
      ? Math.max(0, Math.round((target.getBoundingClientRect?.().height || target.offsetHeight || 0) + (parseFloat(getComputedStyle(target).top) || 0)))
      : 0;
    document.documentElement.style.setProperty('--site-sticky-top', `${height}px`);
  }

  function observeHeader(header) {
    if (!header) return;
    updateStickyOffset(header);
    if (typeof ResizeObserver === 'function') {
      if (!resizeObserver) {
        resizeObserver = new ResizeObserver(() => updateStickyOffset());
      }
      resizeObserver.observe(header);
    }
  }

  function hydrate(headerEl) {
    if (typeof document === 'undefined') return null;
    const header = headerEl || document.querySelector('header.site-header[data-site-header], .site-header[data-site-header]');
    if (!header) return null;

    const existingStatus = header.querySelector('#siteStatus, .site-status');
    const preservedStatus = existingStatus ? {
      state: existingStatus.dataset.state || 'sync',
      text: existingStatus.querySelector('.site-status__text')?.textContent?.trim() || existingStatus.textContent?.trim() || '云端同步',
      title: existingStatus.getAttribute('title') || '数据源与样本规模',
    } : {};

    bindFinder();
    const active = detectActiveKey(header);
    if (!header.querySelector('.site-side') || !header.querySelector('.site-dir') || header.querySelectorAll('.site-nav__link[data-nav]').length !== NAV_ITEMS.length) {
      header.innerHTML = headerInnerHtml(active, preservedStatus);
    } else {
      paintSide(); // the static header is written for 空战; the head script has hidden what does not belong
      const tzSelect = header.querySelector('#siteTz, select.site-tz');
      if (tzSelect && tzSelect.options.length !== TZ_OPTIONS.length) {
        tzSelect.innerHTML = tzOptionsHtml(currentTz);
      }
    }

    header.classList.add('site-header');
    header.setAttribute('data-site-header', '');
    setActive(active);
    if (header.dataset.kobeHydrated !== '1') slideNavFromLastPage(header, active);
    syncTzSelects();

    if (header.dataset.kobeHydrated !== '1') {
      header.dataset.kobeHydrated = '1';
      header.addEventListener('change', event => {
        const target = event.target;
        if (target && (target.id === 'siteTz' || target.classList?.contains('site-tz'))) {
          setTz(target.value);
        }
      });
      header.addEventListener('click', event => {
        const other = event.target.closest?.('[data-side-set]');
        if (other) return chooseSide(other.dataset.sideSet);
        if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
          return;
        }
        if (event.target.closest?.('.site-skip')) { event.preventDefault(); return skipToMain(); }
        const row = event.target.closest?.('.site-dir a[data-key]');
        if (row) return followDir(event, row);
        const link = event.target.closest?.('.site-nav__link[data-nav], .site-brand');
        if (!link || typeof location === 'undefined') return;
        const navKey = link.classList.contains('site-brand') ? 'kobe' : link.dataset.nav;
        if (isIndexPathname(location.pathname) && (navKey === 'kobe' || navKey === 'avoid' || navKey === 'combat')) {
          event.preventDefault();
          if (location.hash !== '#' + navKey) goSection(navKey);
          else setActive(navKey);
        }
      });
    }

    ensureSearchButton(header);
    ensureColumnExtras(header);
    observeHeader(header);
    return header;
  }

  // The header shows the state and, on wide screens, one fact. The rest stays in the text (and the
  // tooltip) instead of being cut mid-number by an ellipsis.
  function renderStatusText(node, text) {
    const parts = text.split(' · ');
    node.textContent = parts[0];
    const add = (cls, t) => { const s = document.createElement('span'); s.className = cls; s.textContent = ' · ' + t; node.appendChild(s); };
    if (parts.length > 1) {
      add('site-status__fact', parts[1]);
      const fact = node.lastChild, m = /^( · )(.*?)([\d,]{2,})\s?(\D*)$/.exec(fact.textContent); // in the column the figure is the large part
      if (m) { fact.innerHTML = '<i>' + m[1] + '</i>' + (m[2] ? '<small>' + escapeHtml(m[2]) + '</small>' : '') + '<b>' + m[3] + '</b> <small>' + escapeHtml(m[4]) + '</small>'; }
    }
    if (parts.length > 2) add('site-status__more', parts.slice(2).join(' · '));
  }

  function setStatus(opts = {}) {
    if (typeof document === 'undefined') return;
    const statusEl = document.getElementById('siteStatus') || document.querySelector('.site-status');
    if (statusEl) {
      if (opts.state) statusEl.dataset.state = opts.state;
      if (opts.title !== undefined) statusEl.title = String(opts.title ?? '');
      if (opts.text !== undefined) {
        const textNode = statusEl.querySelector('.site-status__text');
        if (textNode) renderStatusText(textNode, String(opts.text ?? ''));
        else statusEl.textContent = String(opts.text ?? '');
      }
    }
    if (opts.footerEpoch !== undefined) {
      setFooterSync(opts.footerEpoch, opts.footerPrefix);
    } else if (opts.footerText !== undefined) {
      footerEpochSec = null;
      const footerSync = document.getElementById('siteFooterSync');
      if (footerSync) footerSync.textContent = String(opts.footerText ?? '');
    }
  }

  function setFooterSync(epochSecOrText, prefix = '最近同步 ') {
    if (typeof document === 'undefined') return;
    const num = Number(epochSecOrText);
    if (typeof epochSecOrText === 'number' || (typeof epochSecOrText === 'string' && /^\d+(\.\d+)?$/.test(epochSecOrText.trim()) && num > 0)) {
      footerEpochSec = num;
      footerPrefix = prefix;
      renderFooterSync();
      return;
    }
    footerEpochSec = null;
    const el = document.getElementById('siteFooterSync');
    if (el) el.textContent = String(epochSecOrText ?? '');
  }

  let toastEl = null;
  let toastTimer = null;

  function ensureToastElement() {
    if (typeof document === 'undefined') return null;
    if (!toastEl || !toastEl.isConnected) {
      toastEl = document.querySelector('.site-toast[data-kobe-toast]');
      if (!toastEl) {
        toastEl = document.createElement('div');
        toastEl.className = 'site-toast';
        toastEl.setAttribute('data-kobe-toast', '');
        toastEl.setAttribute('role', 'status');
        toastEl.setAttribute('aria-live', 'polite');
        if ('popover' in toastEl || typeof HTMLElement !== 'undefined' && 'popover' in HTMLElement.prototype) {
          toastEl.setAttribute('popover', 'manual');
        }
        toastEl.hidden = true;
      }
    }
    return toastEl;
  }

  function hideToast() {
    if (!toastEl) return;
    try {
      if (typeof toastEl.hidePopover === 'function' && toastEl.matches?.(':popover-open')) {
        toastEl.hidePopover();
      }
    } catch {}
    toastEl.hidden = true;
  }

  function toast(msg, durationMs = 2800) {
    if (typeof document === 'undefined' || !document.body) return null;
    const text = String(msg ?? '').trim();
    if (!text) return null;
    const el = ensureToastElement();
    if (!el) return null;

    if (toastTimer) {
      clearTimeout(toastTimer);
      toastTimer = null;
    }

    const openDialog = document.querySelector('dialog[open]');
    const canPopover = typeof el.showPopover === 'function';
    let shownInTopLayer = false;

    if (canPopover) {
      if (el.parentElement !== document.body) document.body.appendChild(el);
      el.textContent = text;
      el.hidden = false;
      try {
        if (el.matches?.(':popover-open')) el.hidePopover();
        el.showPopover();
        shownInTopLayer = true;
      } catch {
        shownInTopLayer = false;
      }
    }

    if (!shownInTopLayer) {
      const host = openDialog || document.body;
      if (el.parentElement !== host) host.appendChild(el);
      el.textContent = text;
      el.hidden = false;
    }

    if (durationMs > 0) {
      toastTimer = setTimeout(() => {
        toastTimer = null;
        hideToast();
      }, durationMs);
    }
    return el;
  }

  let listenersBound = false;
  function bindGlobalListeners() {
    if (listenersBound || typeof global.addEventListener !== 'function') return;
    listenersBound = true;

    global.addEventListener('hashchange', () => setActive());
    global.addEventListener('popstate', () => setActive());
    global.addEventListener('resize', () => updateStickyOffset(), { passive: true });
    global.addEventListener('pageshow', e => { if (e.persisted) { applyAccent(accentTokens(readStorage(ACCENT_KEY))); sideStore('sessionStorage', side); } }); // a page kept in memory heard no storage events
    applyAccent(accentNow); // the head script has done this already, unless the page has none
    global.addEventListener('storage', event => {
      if (!event) return;
      if (event.key === ACCENT_KEY || event.key === null) applyAccent(accentTokens(event.newValue)); // another tab, or the replay viewer
      if (event.key === TZ_STORAGE_KEY || event.key === LEGACY_TZ_KEY) {
        const incoming = normalizeTz(event.newValue);
        if (incoming && incoming !== currentTz) {
          currentTz = incoming;
          emitTzChange();
        }
      }
    });
  }

  function init() {
    bindGlobalListeners();
    if (typeof document !== 'undefined') {
      sideStore('sessionStorage', side);
      hydrate();
      startMotion();
    }
  }

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', init, { once: true });
    } else {
      init();
    }
  } else {
    bindGlobalListeners();
  }

  const SHARD_CACHE_NAME = 'kobe-shards-v1';
  const META_CACHE_KEY = 'kobe.pagesMetaCache.v1';
  const META_CACHE_TTL_MS = 180000;
  let metaMemory = null, metaInflight = null;
  const BUCKET_LIMITS = {
    boards: 12,
    pilot_history: 12,
    pilot_matches: 12,
    tactical: 10,
    squadron: 40,
  };

  let shardCachePromise = null;
  function openShardCache() {
    if (typeof caches === 'undefined' || !caches?.open) return Promise.resolve(null);
    if (!shardCachePromise) {
      shardCachePromise = caches.open(SHARD_CACHE_NAME).catch(() => {
        shardCachePromise = null;
        return null;
      });
    }
    return shardCachePromise;
  }

  function shardUrlKey(file, sha, bucket = '') {
    const base = typeof location !== 'undefined' ? location.href : 'https://local.invalid/';
    const cleanFile = String(file || '').replace(/^\/+/, '');
    const u = new URL('./__kobe_shard__/' + cleanFile, base);
    u.searchParams.set('sha', String(sha || ''));
    if (bucket) u.searchParams.set('b', String(bucket));
    return u.href;
  }

  function shardPrefix(file) {
    const base = typeof location !== 'undefined' ? location.href : 'https://local.invalid/';
    const cleanFile = String(file || '').replace(/^\/+/, '');
    return new URL('./__kobe_shard__/' + cleanFile, base).href + '?';
  }

  async function cacheGet(file, sha, bucket = '') {
    if (!file || !sha) return null;
    try {
      const c = await openShardCache();
      if (!c) return null;
      const res = await c.match(shardUrlKey(file, sha, bucket));
      if (!res || !res.ok) return null;
      return await res.arrayBuffer();
    } catch {
      return null;
    }
  }

  async function cacheDel(file, sha, bucket = '') {
    if (!file || !sha) return;
    try {
      const c = await openShardCache();
      if (c) await c.delete(shardUrlKey(file, sha, bucket));
    } catch {}
  }

  async function cachePut(file, sha, buffer, bucket = '') {
    if (!file || !sha || !buffer) return;
    try {
      const c = await openShardCache();
      if (!c) return;
      const key = shardUrlKey(file, sha, bucket);
      const copy = buffer instanceof Uint8Array
        ? buffer.slice()
        : new Uint8Array(buffer).slice();
      await c.put(key, new Response(copy, {
        status: 200,
        headers: {
          'Content-Type': 'application/octet-stream',
          'X-Kobe-Cached-At': String(Date.now()),
        },
      }));
      const allKeys = await c.keys();
      const prefix = shardPrefix(file);
      const stale = [];
      const sameBucket = [];
      for (const req of allKeys) {
        const href = req.url;
        if (href !== key && href.startsWith(prefix)) {
          stale.push(req);
        } else if (bucket && href.includes('&b=' + encodeURIComponent(bucket))) {
          sameBucket.push(req);
        }
      }
      await Promise.all(stale.map(req => c.delete(req).catch(() => {})));
      const limit = bucket ? (BUCKET_LIMITS[bucket] || 12) : 0;
      if (limit > 0 && sameBucket.length > limit) {
        const stamped = await Promise.all(sameBucket.map(async req => {
          try {
            const r = await c.match(req);
            const ts = Number(r?.headers?.get('X-Kobe-Cached-At') || 0);
            return { req, ts };
          } catch {
            return { req, ts: 0 };
          }
        }));
        stamped.sort((a, b) => a.ts - b.ts);
        const dropCount = stamped.length - limit;
        await Promise.all(stamped.slice(0, dropCount).map(x => c.delete(x.req).catch(() => {})));
      }
    } catch {}
  }

  // ---- Shared data download helper -------------------------------------
  // Downloads fail on a stall, not on total time: a request is aborted only
  // when none of its bytes arrived for STALL_MS. While its headers are still
  // pending, the clock also waits for every other tracked download, because a
  // request queued behind them (HTTP/1.1 socket limit, HTTP/2 flow control)
  // is not dead. Every failed attempt is counted and logged.
  const STALL_MS = 20000;
  const net = {
    stallMs: STALL_MS,
    active: 0,
    lastByteAt: 0,
    failures: 0,
    retries: 0,
    lastError: '',
    received: 0,
    expected: 0,
  };
  const netListeners = new Set();

  function emitNet(type, detail) {
    for (const fn of netListeners) {
      try { fn(type, detail, net); } catch {}
    }
  }

  function noteFailure(url, err) {
    net.failures++;
    net.lastError = String(err?.message || err || '下载失败');
    try { console.warn('[kobe-net] ' + String(url).split('?')[0] + ': ' + net.lastError); } catch {}
    emitNet('failure', { url, error: net.lastError });
  }

  function retryable(err) {
    return err?.kobeStall || err?.kobeStatus || err?.name === 'TypeError' || err?.name === 'AbortError' ||
      err?.name === 'TimeoutError' || /abort|network|fetch/i.test(String(err?.message || ''));
  }

  async function fetchAttempt(url, init, opts) {
    const stallMs = opts.stallMs || STALL_MS;
    const controller = new AbortController();
    const outer = init?.signal;
    if (outer?.aborted) throw outer.reason || new DOMException('Aborted', 'AbortError');
    const onOuter = () => controller.abort(outer.reason);
    outer?.addEventListener?.('abort', onOuter, { once: true });
    let lastByte = Date.now(), headers = false, stalled = false;
    let received = 0, expected = 0;
    const touch = n => {
      lastByte = Date.now();
      net.lastByteAt = lastByte;
      if (n) {
        received += n;
        net.received += n;
        emitNet('progress', { url, received, expected });
      }
    };
    const watchdog = setInterval(() => {
      const now = Date.now();
      if (now - lastByte < stallMs) return;
      // Queued behind other downloads that are still moving: keep waiting.
      if (!headers && net.lastByteAt && now - net.lastByteAt < stallMs) return;
      stalled = true;
      controller.abort();
    }, Math.min(1000, stallMs / 4));
    net.active++;
    emitNet('start', { url });
    try {
      const response = await fetch(url, { ...init, signal: controller.signal });
      headers = true;
      touch(0);
      if (!response.ok) {
        try { await response.body?.cancel(); } catch {}
        const err = new Error('数据下载失败 (' + response.status + ')');
        if ([502, 503, 504].includes(response.status)) err.kobeStatus = response.status;
        else err.kobeFatal = true;
        throw err;
      }
      expected = Number(response.headers?.get?.('content-length')) || 0;
      if (expected) net.expected += expected;
      const reader = response.body?.getReader?.();
      if (!reader) return await response.arrayBuffer();
      const chunks = [];
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value);
        touch(value.byteLength);
      }
      if (chunks.length === 1) {
        const only = chunks[0];
        return only.byteOffset === 0 && only.byteLength === only.buffer.byteLength ? only.buffer : only.slice().buffer;
      }
      const out = new Uint8Array(received);
      let at = 0;
      for (const c of chunks) { out.set(c, at); at += c.byteLength; }
      return out.buffer;
    } catch (err) {
      if (stalled) {
        const e = new Error('下载停滞：' + Math.round(stallMs / 1000) + ' 秒没有收到数据');
        e.kobeStall = true;
        throw e;
      }
      throw err;
    } finally {
      clearInterval(watchdog);
      outer?.removeEventListener?.('abort', onOuter);
      net.active--;
      net.received -= received;
      if (expected) net.expected -= expected;
      emitNet('end', { url });
    }
  }

  // Returns an ArrayBuffer. Retries stalls, network errors and 502/503/504.
  async function fetchBytes(url, opts = {}) {
    const attempts = opts.attempts || 3;
    for (let attempt = 0; ; attempt++) {
      try {
        return await fetchAttempt(url, opts.init || {}, opts);
      } catch (err) {
        if (opts.init?.signal?.aborted) throw err;
        noteFailure(url, err);
        if (err?.kobeFatal || !retryable(err)) throw err;
        if (attempt >= attempts - 1) {
          const final = new Error(err?.kobeStall
            ? '数据下载停滞（' + Math.round((opts.stallMs || STALL_MS) / 1000) + ' 秒无数据，已重试 ' + attempt + ' 次），请检查网络后重试'
            : err?.kobeStatus ? err.message : '数据下载中断，请检查网络后重试');
          final.kobeNetwork = true;
          final.cause = err;
          throw final;
        }
        net.retries++;
        emitNet('retry', { url, attempt: attempt + 1, error: String(err?.message || err) });
        await new Promise(resolve => setTimeout(resolve, err?.kobeStall ? 1000 : 300 * (attempt + 1)));
      }
    }
  }

  async function fetchJson(url, opts = {}) {
    const buf = await fetchBytes(url, opts);
    return JSON.parse(new TextDecoder().decode(buf));
  }

  function netBusy() {
    return net.active > 0;
  }

  // Byte progress on the "正在载入…" texts (header status while loading, the
  // board and pilot loading notes). Only plain-text elements are touched.
  const progressBase = new WeakMap();
  let progressTimer = 0;
  function paintProgress() {
    progressTimer = 0;
    if (typeof document === 'undefined') return;
    const mb = n => (n / 1048576).toFixed(1);
    const suffix = net.active && net.received > 0
      ? ' ' + mb(net.received) + (net.expected > net.received ? ' / ' + mb(net.expected) : '') + ' MB'
      : '';
    const statusEl = document.getElementById('siteStatus') || document.querySelector('.site-status');
    const targets = [...document.querySelectorAll('#board-loading:not([hidden]), .ui-loading, .pd-loading small')];
    if (statusEl?.dataset.state === 'loading') targets.push(statusEl.querySelector('.site-status__text'));
    for (const el of targets) {
      if (!el || el.childElementCount) continue;
      const current = el.textContent || '';
      let base = progressBase.get(el);
      if (base == null || !current.startsWith(base)) base = current;
      progressBase.set(el, base);
      if (current !== base + suffix) el.textContent = base + suffix;
    }
  }
  netListeners.add(type => {
    if ((type === 'progress' || type === 'end') && !progressTimer) progressTimer = setTimeout(paintProgress, 400);
  });

  function onNet(fn) {
    netListeners.add(fn);
    return () => netListeners.delete(fn);
  }

  function invalidatePagesMeta() {
    metaMemory = null;
    try {
      global.sessionStorage?.removeItem(META_CACHE_KEY);
    } catch {}
  }

  function readCachedPagesMeta(maxAgeMs = META_CACHE_TTL_MS) {
    try {
      const raw = global.sessionStorage?.getItem(META_CACHE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object' || !parsed.meta || typeof parsed.savedAt !== 'number') return null;
      if (Date.now() - parsed.savedAt > maxAgeMs) return null;
      return parsed.meta;
    } catch {
      return null;
    }
  }

  function writeCachedPagesMeta(meta) {
    if (!meta || typeof meta !== 'object') return;
    try {
      global.sessionStorage?.setItem(META_CACHE_KEY, JSON.stringify({ savedAt: Date.now(), meta }));
    } catch {}
  }

  async function readPagesMeta(opts = {}) {
    const forceFresh = Boolean(opts?.forceFresh);
    const maxAgeMs = typeof opts?.maxAgeMs === 'number' ? opts.maxAgeMs : META_CACHE_TTL_MS;
    if (!forceFresh) {
      const cached = readCachedPagesMeta(maxAgeMs);
      if (cached) return { meta: cached, fromCache: true };
    }
    // Every module on the page shares one in-flight request; a forced refresh
    // (health poll, reload) joins a request in flight but never reuses data.
    if (!forceFresh && metaMemory && Date.now() - metaMemory.at < maxAgeMs) return { meta: metaMemory.meta, fromCache: true };
    if (!metaInflight) {
      metaInflight = (async () => {
        try {
          const meta = await fetchJson('./pages_meta.json?t=' + Date.now(), { init: { cache: 'no-store' } });
          metaMemory = { meta, at: Date.now() };
          writeCachedPagesMeta(meta);
          return { meta, fromCache: false };
        } catch (err) {
          const status = /\((\d{3})\)/.exec(err?.message || '')?.[1];
          const e = new Error(status ? '云端快照索引未就绪 (' + status + ')'
            : err?.cause?.kobeStall ? '索引下载停滞，请检查网络后重试' : '索引下载中断，请检查网络后重试');
          e.kobeNetwork = Boolean(err?.kobeNetwork);
          throw e;
        } finally {
          metaInflight = null;
        }
      })();
    }
    return await metaInflight;
  }

  const shardCache = {
    get: cacheGet,
    put: cachePut,
    del: cacheDel,
  };

  const KobeSiteChrome = {
    NAV_ITEMS,
    TZ_OPTIONS,
    HEADER_HTML,
    FOOTER_HTML,
    init,
    hydrate,
    SIDES,
    side: () => side,
    readSide,
    /** fn(next, show): the page changes over by itself; show() does the header. */
    onSideChosen: fn => { sideHandler = fn; },
    detectActiveKey,
    setActive,
    updateStickyOffset,
    getTz,
    setTz,
    ianaTz,
    shortLabel,
    formatTime,
    onTzChange,
    setStatus,
    setFooterSync,
    toast,
    hideToast,
    cache: shardCache,
    readPagesMeta,
    invalidatePagesMeta,
    ui: { wilson, rateDiff, evidence, evidenceHtml, intervalHtml, insightHtml, skeletonHtml, officialReplayHtml, openFinder, remember, pct, accentTokens, accentClash, setAccent, accent: () => accentNow, ACCENTS,
      enter, flip, swapText, transition, turn, grow, spring, contourPlate, canMove, headParts: HEAD_PARTS, pageHead, sizeNumber, fitStage, headPicture, tankAt, planeAt },
    net: {
      fetchBytes,
      fetchJson,
      busy: netBusy,
      on: onNet,
      stats: () => ({ ...net }),
      STALL_MS,
    },
  };

  global.KobeSiteChrome = KobeSiteChrome;

  let squadronAsked = null;
  function hasSquadron() {
    return (squadronAsked ||= readPagesMeta().then(({ meta }) => {
      const appears = !squadronOn && Boolean(meta?.sqb);
      squadronOn = Boolean(meta?.sqb);
      try { global.localStorage?.setItem(SQB_KEY, squadronOn ? '1' : '0'); } catch {}
      markSquadron();
      if (appears) enter(global.document?.querySelectorAll?.('.site-nav__link[data-nav="squadron"]:not([aria-current])') || []);
      return squadronOn;
    }, () => { squadronAsked = null; return squadronOn; }));
  }
  KobeSiteChrome.hasSquadron = hasSquadron;
  let gtssAsked = null;
  function hasGtss() {
    return (gtssAsked ||= readPagesMeta().then(({ meta }) => {
      const appears = !gtssOn && Boolean(meta?.gtss);
      gtssOn = Boolean(meta?.gtss);
      try { global.localStorage?.setItem(GTSS_KEY, gtssOn ? '1' : '0'); } catch {}
      markGtss();
      if (appears) enter(global.document?.querySelectorAll?.('.site-nav__link[data-nav="gtss"]:not([aria-current])') || []);
      return gtssOn;
    }, () => { gtssAsked = null; return gtssOn; }));
  }
  KobeSiteChrome.hasGtss = hasGtss;
  let gavoidAsked = null;
  function hasGroundAvoid() {
    return (gavoidAsked ||= readPagesMeta().then(({ meta }) => {
      gavoidOn = Boolean(meta?.gavoid);
      try { global.localStorage?.setItem(GAVOID_KEY, gavoidOn ? '1' : '0'); } catch {}
      markGavoid();
      return gavoidOn;
    }, () => { gavoidAsked = null; return gavoidOn; }));
  }
  KobeSiteChrome.hasGroundAvoid = hasGroundAvoid;
  if (typeof document !== 'undefined' && document.querySelector?.('.site-header')) { hasSquadron(); hasGtss(); hasGroundAvoid(); }
  if (typeof module === 'object' && module && module.exports) {
    module.exports = KobeSiteChrome;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
