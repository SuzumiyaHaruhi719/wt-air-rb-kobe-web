/* Canonical KOBE Air RB shared site chrome, active nav sync, timezone engine & top-layer toast */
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

  const NAV_ITEMS = [
    {
      key: 'kobe',
      href: './#kobe',
      title: '我要吃肉 / 抢班长高胜率分房推荐',
      icon: '<circle cx="8" cy="8" r="5.5"/><path d="M8 1v2.5M8 12.5V15M1 8h2.5M12.5 8H15"/><circle cx="8" cy="8" r="1.4"/>',
      labelHtml: '<span class="site-nav__label"><em class="site-nav__opt">我要</em>吃肉<em class="site-nav__opt"> / 抢班长</em></span>',
    },
    {
      key: 'avoid',
      href: './#avoid',
      title: '我要避开天敌 / 壮丁重灾区预警',
      icon: '<path d="M8 1.6 2.8 3.8v4.1c0 3.4 2.2 5.7 5.2 6.6 3-.9 5.2-3.2 5.2-6.6V3.8L8 1.6Z"/>',
      labelHtml: '<span class="site-nav__label"><em class="site-nav__opt">我要</em>避开天敌</span>',
    },
    {
      key: 'combat',
      href: './#combat',
      title: '空战战绩、机型与导弹强度排行榜',
      icon: '<path d="M2.5 13.5V9.5M6.2 13.5V6M9.8 13.5V3.5M13.5 13.5V7.5"/>',
      labelHtml: '<span class="site-nav__label">强度排行榜</span>',
    },
    {
      key: 'pilot',
      href: './pilot.html',
      title: '飞行员与联队档案查询',
      icon: '<circle cx="7" cy="5.2" r="2.6"/><path d="M2.4 13.4c.5-2.4 2.3-3.8 4.6-3.8 1 0 1.9.2 2.6.7"/><circle cx="11.8" cy="11.5" r="2.1"/><path d="m13.3 13 1.4 1.4"/>',
      labelHtml: '<span class="site-nav__label">飞行员查询</span>',
    },
    {
      key: 'tactical',
      href: './tactical.html',
      title: '顶喷空战战术地图与最优走线推演',
      icon: '<path d="M1.8 3.6 5.8 2l4.4 1.6 4-1.6v10.4L10.2 14 5.8 12.4l-4 1.6V3.6Z"/><path d="M5.8 2v10.4M10.2 3.6V14"/>',
      labelHtml: '<span class="site-nav__label">战术地图</span>',
    },
    {
      key: 'tss',
      href: './tss.html',
      title: 'TSS 空战锦标赛目录、对阵与数据榜单',
      icon: '<path d="M4.5 2.5h7v3.2a3.5 3.5 0 0 1-7 0V2.5Z"/><path d="M4.5 3.8H2.6v1.3a2.2 2.2 0 0 0 2 2.2M11.5 3.8h1.9v1.3a2.2 2.2 0 0 1-2 2.2M8 9.2v3M5.3 13.5h5.4"/>',
      labelHtml: '<span class="site-nav__label">TSS 空战赛事</span>',
    },
  ];

  const VALID_NAV_KEYS = new Set(NAV_ITEMS.map(item => item.key));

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
    const el = document.getElementById('siteFooterSync');
    if (el) el.textContent = footerPrefix + formatTime(footerEpochSec);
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
      return `<a class="${cls}" data-nav="${item.key}" href="${item.href}" title="${escapeHtml(item.title)}"${aria}>` +
        `<svg class="site-nav__icon" viewBox="0 0 16 16" aria-hidden="true">${item.icon}</svg>` +
        item.labelHtml +
        `</a>`;
    }).join('');
  }

  function headerInnerHtml(activeKey, statusOpts = {}) {
    const state = statusOpts.state || 'sync';
    const text = statusOpts.text || '云端同步';
    const title = statusOpts.title || '数据源与样本规模';
    return `<div class="site-header__inner">` +
      `<a class="site-brand" href="./#kobe" aria-label="KOBE Air RB 首页">` +
      `<img class="site-brand__logo" src="./logo.svg" width="26" height="26" alt="">` +
      `<span class="site-brand__word">KOBE</span>` +
      `<span class="site-brand__tag">Air RB</span>` +
      `</a>` +
      `<nav class="site-nav" aria-label="主导航">${navLinksHtml(activeKey)}</nav>` +
      `<div class="site-tools">` +
      `<span class="site-status" id="siteStatus" data-state="${escapeHtml(state)}" title="${escapeHtml(title)}">` +
      `<i class="site-status__dot" aria-hidden="true"></i>` +
      `<span class="site-status__text">${escapeHtml(text)}</span>` +
      `</span>` +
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
    if (header) header.dataset.active = resolved;
    document.querySelectorAll('.site-nav__link[data-nav]').forEach(link => {
      const match = link.dataset.nav === resolved;
      link.classList.toggle('is-active', match);
      if (match) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    });
  }

  let resizeObserver = null;
  function updateStickyOffset(header) {
    if (typeof document === 'undefined') return;
    const target = header || document.querySelector('.site-header[data-site-header], .site-header');
    if (!target || typeof getComputedStyle !== 'function') return;
    const pos = getComputedStyle(target).position;
    const height = (pos === 'sticky' || pos === 'fixed')
      ? Math.round(target.getBoundingClientRect?.().height || target.offsetHeight || 0)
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

    const active = detectActiveKey(header);
    if (!header.querySelector('.site-header__inner') || header.querySelectorAll('.site-nav__link[data-nav]').length !== NAV_ITEMS.length) {
      header.innerHTML = headerInnerHtml(active, preservedStatus);
    } else {
      const tzSelect = header.querySelector('#siteTz, select.site-tz');
      if (tzSelect && tzSelect.options.length !== TZ_OPTIONS.length) {
        tzSelect.innerHTML = tzOptionsHtml(currentTz);
      }
    }

    header.classList.add('site-header');
    header.setAttribute('data-site-header', '');
    setActive(active);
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
        if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
          return;
        }
        const link = event.target.closest?.('.site-nav__link[data-nav], .site-brand');
        if (!link || typeof location === 'undefined') return;
        const navKey = link.classList.contains('site-brand') ? 'kobe' : link.dataset.nav;
        if (isIndexPathname(location.pathname) && (navKey === 'kobe' || navKey === 'avoid' || navKey === 'combat')) {
          event.preventDefault();
          const nextHash = '#' + navKey;
          if (location.hash !== nextHash) location.hash = nextHash;
          else setActive(navKey);
        }
      });
    }

    observeHeader(header);
    return header;
  }

  function setStatus(opts = {}) {
    if (typeof document === 'undefined') return;
    const statusEl = document.getElementById('siteStatus') || document.querySelector('.site-status');
    if (statusEl) {
      if (opts.state) statusEl.dataset.state = opts.state;
      if (opts.title !== undefined) statusEl.title = String(opts.title ?? '');
      if (opts.text !== undefined) {
        const textNode = statusEl.querySelector('.site-status__text');
        if (textNode) textNode.textContent = String(opts.text ?? '');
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
    global.addEventListener('storage', event => {
      if (!event) return;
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
      hydrate();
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
  const BUCKET_LIMITS = {
    boards: 12,
    pilot_history: 12,
    pilot_matches: 12,
    tactical: 10,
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

  function invalidatePagesMeta() {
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
    const timeout = typeof opts?.timeout === 'number' ? opts.timeout : 15000;
    let lastErr = null;
    for (let attempt = 0; attempt < 3; attempt++) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeout);
      try {
        const resp = await fetch('./pages_meta.json?t=' + Date.now(), {cache:'no-store', signal:controller.signal});
        if (resp.ok) {
          const meta = await resp.json();
          writeCachedPagesMeta(meta);
          return { meta, fromCache: false };
        }
        if (attempt === 2 || ![502, 503, 504].includes(resp.status)) {
          throw new Error('云端快照索引未就绪 (' + resp.status + ')');
        }
        await resp.body?.cancel();
      } catch (err) {
        lastErr = err;
        if (!['TimeoutError', 'TypeError', 'AbortError'].includes(err?.name) && !/abort/i.test(err?.message)) throw err;
        if (attempt === 2) throw new Error('索引下载中断，请检查网络后重试');
      } finally {
        clearTimeout(timer);
      }
      await new Promise(resolve => setTimeout(resolve, 300 * (attempt + 1)));
    }
    throw lastErr || new Error('云端快照索引未就绪');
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
  };

  global.KobeSiteChrome = KobeSiteChrome;
  if (typeof module === 'object' && module && module.exports) {
    module.exports = KobeSiteChrome;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
