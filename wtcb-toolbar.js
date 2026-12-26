/* Shared .wtcb -> Tacview converter strip, drag-drop controller & online replay action helpers */
(function (global) {
  'use strict';

  const PACK_URL = 'https://github.com/SuzumiyaHaruhi719/wt-air-rb-kobe-web/releases/download/wtcb-tacview-v1/wtcb-tacview.exe';
  const GUI_HINT = '双击打开图形界面：自动识别本机战雷与 Tacview 目录，一键安装 29 张地图高程 + 1,705 个载具/导弹 3D 模型，支持拖入或双击 .wtcb 直开 Tacview';
  const STORAGE_KEY = 'wtcb_use_3d_pack';
  const DEFAULT_EXE_BYTES = 1504256;
  const NON_WTCB_DROP_MSG = '仅支持 .wtcb 录像归档文件（不支持直接拖入游戏原生 .wrpl）';

  function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, ch => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    }[ch]));
  }

  function formatExeSize(bytes) {
    const n = Number(bytes);
    if (!Number.isFinite(n) || n <= 0) return '1.5 MB';
    return (n / 1e6).toFixed(1) + ' MB';
  }

  let currentExeBytes = DEFAULT_EXE_BYTES;
  let currentExeLabel = formatExeSize(DEFAULT_EXE_BYTES);
  let metaProbeStarted = false;

  function setExeBytes(bytes) {
    const n = Number(bytes);
    if (!Number.isFinite(n) || n <= 0) return currentExeLabel;
    currentExeBytes = Math.round(n);
    currentExeLabel = formatExeSize(currentExeBytes);
    if (typeof document !== 'undefined') {
      document.querySelectorAll('[data-wtcb-exe-size]').forEach(el => {
        el.textContent = `(${currentExeLabel})`;
      });
    }
    return currentExeLabel;
  }

  function probeExeSizeFromMeta() {
    if (metaProbeStarted || typeof fetch !== 'function') return;
    metaProbeStarted = true;
    // Share the page's single pages_meta.json request (site-nav readPagesMeta).
    const chrome = globalThis.KobeSiteChrome;
    (chrome?.readPagesMeta
      ? chrome.readPagesMeta().then(x => x.meta)
      : fetch('./pages_meta.json', { cache: 'no-cache' }).then(resp => (resp.ok ? resp.json() : null)))
      .then(meta => {
        if (meta && Number(meta.wtcb_exe_bytes) > 0) {
          setExeBytes(meta.wtcb_exe_bytes);
        }
      })
      .catch(() => {});
  }

  function getUse3dPack() {
    try {
      return typeof localStorage !== 'undefined' && localStorage.getItem(STORAGE_KEY) === '1';
    } catch {
      return false;
    }
  }

  const packListeners = new Set();

  function sync3dCheckboxes(enabled = getUse3dPack()) {
    if (typeof document === 'undefined') return;
    document.querySelectorAll('[data-wtcb-3d-toggle]').forEach(el => {
      el.checked = Boolean(enabled);
    });
  }

  function setUse3dPack(enabled) {
    const next = Boolean(enabled);
    try {
      if (typeof localStorage !== 'undefined') localStorage.setItem(STORAGE_KEY, next ? '1' : '0');
    } catch {}
    sync3dCheckboxes(next);
    for (const fn of packListeners) {
      try {
        fn(next);
      } catch {}
    }
    return next;
  }

  function onUse3dPackChange(fn) {
    if (typeof fn !== 'function') return () => {};
    packListeners.add(fn);
    return () => packListeners.delete(fn);
  }

  function notifyToast(msg, durationMs = 3200) {
    if (global.KobeSiteChrome && typeof global.KobeSiteChrome.toast === 'function') {
      global.KobeSiteChrome.toast(msg, durationMs);
      return;
    }
    if (typeof document !== 'undefined') {
      const legacy = document.getElementById('toast');
      if (legacy) {
        legacy.textContent = String(msg ?? '');
        legacy.hidden = false;
        setTimeout(() => { legacy.hidden = true; }, durationMs);
      }
    }
  }

  function saveBlob(bytesOrBlob, filename, mime = 'application/octet-stream') {
    const blob = bytesOrBlob instanceof Blob ? bytesOrBlob : new Blob([bytesOrBlob], { type: mime });
    const blobUrl = URL.createObjectURL(blob);
    try {
      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
    } finally {
      setTimeout(() => URL.revokeObjectURL(blobUrl), 10000);
    }
  }

  let wtcbClientPromise = null;
  async function getWtcbClient() {
    if (!wtcbClientPromise) {
      const baseUri = (typeof document !== 'undefined' && document.baseURI)
        ? document.baseURI
        : (typeof location !== 'undefined' ? location.href : 'http://localhost/');
      const modUrl = new URL('./wtcb_client.js', baseUri).href;
      wtcbClientPromise = import(modUrl)
        .then(({ getSharedWtcbClient, WtcbWorkerClient }) => (
          typeof getSharedWtcbClient === 'function' ? getSharedWtcbClient() : new WtcbWorkerClient()
        ))
        .catch(err => {
          wtcbClientPromise = null;
          throw err;
        });
    }
    return wtcbClientPromise;
  }

  function html(opts = {}) {
    if (Number(opts.exeBytes) > 0) setExeBytes(opts.exeBytes);
    const sizeLabel = opts.exeSizeLabel ? String(opts.exeSizeLabel) : currentExeLabel;
    const checked = getUse3dPack() ? ' checked' : '';
    const extraClass = opts.className ? ' ' + escapeHtml(opts.className) : '';
    return `<div class="wtcb-bar${extraClass}" data-wtcb-dropzone role="region" aria-label="Tacview 工具栏">` +
      `<div class="wtcb-bar__actions">` +
      `<input type="file" accept=".wtcb" multiple class="wtcb-bar__file" data-wtcb-file hidden>` +
      `<button type="button" class="wtcb-bar__btn" data-wtcb-convert>拖入或选择本地 .wtcb 转 Tacview</button>` +
      `<input type="file" accept=".wtcb,.acmi" class="wtcb-bar__file" data-wtcb-view-file hidden>` +
      `<button type="button" class="wtcb-bar__btn wtcb-bar__view" data-wtcb-view-pick data-wtcb-view-drop ` +
      `title="选择或拖入一个本地 .wtcb / .acmi（含 .zip.acmi、.txt.acmi），在新标签页的网页播放器中打开">${VIEW_LABEL}</button>` +
      `<label class="wtcb-bar__toggle">` +
      `<input type="checkbox" data-wtcb-3d-toggle${checked}>` +
      `<span>附带战雷 3D 模型映射 <small>(已装模型包勾选)</small></span>` +
      `</label>` +
      `<a class="wtcb-bar__pack" href="${PACK_URL}" target="_blank" rel="noopener noreferrer" title="${escapeHtml(GUI_HINT)}">` +
      `Tacview 战雷 3D 模型与地形包安装器 <small data-wtcb-exe-size>(${escapeHtml(sizeLabel)})</small>` +
      `</a>` +
      `</div>` +
      `<span class="wtcb-bar__hint">${escapeHtml(GUI_HINT)}</span>` +
      `<span class="wtcb-bar__drop" data-for="convert">松开：把 .wtcb 转成 Tacview 的 .zip.acmi 并下载</span>` +
      `<span class="wtcb-bar__drop" data-for="view">松开：在新标签页的网页播放器中打开（.wtcb / .acmi，一次一个）</span>` +
      `</div>`;
  }

  function findActiveDropzone() {
    if (typeof document === 'undefined') return null;
    const bars = document.querySelectorAll('.wtcb-bar[data-wtcb-dropzone], [data-wtcb-dropzone]');
    for (const bar of bars) {
      if (bar.closest('[hidden]')) continue;
      if (typeof bar.getClientRects === 'function' && bar.getClientRects().length === 0) continue;
      return bar;
    }
    return null;
  }

  // mode: 'convert' (anywhere on the page, the default) or 'view' (over the 网页观看 button).
  function setDragHighlight(active, mode = 'convert') {
    if (typeof document === 'undefined') return;
    document.querySelectorAll('.wtcb-bar[data-wtcb-dropzone], [data-wtcb-dropzone]').forEach(el => {
      const on = Boolean(active) && !el.closest('[hidden]');
      el.classList.toggle('is-dragover', on && mode === 'convert');
      if (on) el.dataset.drop = mode;
      else delete el.dataset.drop;
    });
  }

  function dropMode(event) {
    return event?.target?.closest?.('[data-wtcb-view-drop]') ? 'view' : 'convert';
  }

  function hasDraggedFiles(event) {
    const types = event?.dataTransfer?.types;
    return Boolean(types && Array.from(types).includes('Files'));
  }

  async function convertLocalFiles(fileList, barEl) {
    const allFiles = Array.from(fileList || []).filter(Boolean);
    if (!allFiles.length) return false;
    const files = allFiles.filter(f => /\.wtcb$/i.test(String(f.name || '')));
    if (!files.length) {
      notifyToast(NON_WTCB_DROP_MSG);
      return false;
    }

    const bar = barEl || findActiveDropzone();
    const btn = bar?.querySelector('[data-wtcb-convert]') || (typeof document !== 'undefined' ? document.querySelector('[data-wtcb-convert]') : null);
    if (btn && btn.dataset.busy === '1') return false;

    const orig = btn ? (btn.dataset.origLabel || btn.textContent || '拖入或选择本地 .wtcb 转 Tacview') : '';
    if (btn) {
      btn.dataset.origLabel = orig;
      btn.dataset.busy = '1';
      btn.disabled = true;
      btn.setAttribute('aria-busy', 'true');
    }

    try {
      const useMeshes = getUse3dPack();
      let lastOut = 'replay.zip.acmi';
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        const suffix = files.length > 1 ? ` (${i + 1}/${files.length})` : '';
        if (btn) btn.textContent = `读取文件${suffix}…`;
        const buf = await file.arrayBuffer();
        if (btn) btn.textContent = `WASM 转换中${suffix}…`;
        const client = await getWtcbClient();
        const res = await client.compile(buf, {
          zip: true,
          customTerrain: true,
          customMeshes: useMeshes,
          publicMode: false,
          transferInput: true,
        });
        const rawSid = res?.stats?.sessionId || String(file.name || '').replace(/\.wtcb$/i, '');
        const safeSid = String(rawSid || '').trim().replace(/[^A-Za-z0-9._-]/g, '_') || 'replay';
        lastOut = `${safeSid}.zip.acmi`;
        saveBlob(res.bytes, lastOut, 'application/zip');
      }
      const doneText = files.length > 1 ? `已导出 ${files.length} 个 .zip.acmi` : `已导出 ${lastOut}`;
      if (btn) {
        btn.textContent = doneText;
        setTimeout(() => {
          if (btn.isConnected && btn.dataset.busy !== '1') btn.textContent = orig;
        }, 4000);
      }
      if (allFiles.length > files.length) {
        notifyToast(`${doneText}（已跳过 ${allFiles.length - files.length} 个非 .wtcb 文件）`);
      }
      return true;
    } catch (err) {
      if (btn) {
        btn.textContent = '转换失败';
        setTimeout(() => {
          if (btn.isConnected && btn.dataset.busy !== '1') btn.textContent = orig;
        }, 3500);
      }
      notifyToast('本地 .wtcb 转换失败：' + (err?.message || String(err)));
      return false;
    } finally {
      if (btn) {
        delete btn.dataset.busy;
        btn.disabled = false;
        btn.removeAttribute('aria-busy');
      }
    }
  }

  function resolveSid(explicitSid, el, url) {
    const candidate = explicitSid || el?.dataset?.sid || el?.dataset?.raw || '';
    if (candidate) {
      const clean = String(candidate).trim().toLowerCase();
      if (/^[0-9a-f]{16}$/.test(clean)) return clean;
      const safe = String(candidate).trim().replace(/[^A-Za-z0-9._-]/g, '_');
      if (safe) return safe;
    }
    const fromUrl = String(url || '').match(/([0-9a-f]{16})\.wtcb(?:$|[?#])/i);
    return fromUrl ? fromUrl[1].toLowerCase() : 'replay';
  }

  async function convertRemoteButton(btn, wtcbUrl, fallbackSid) {
    if (!btn || btn.dataset.busy === '1') return false;
    const url = String(wtcbUrl || btn.dataset?.wtcbOnline || '').trim();
    if (!url) {
      notifyToast('录像地址缺失，无法转换');
      return false;
    }
    const sid = resolveSid(fallbackSid, btn, url);
    const orig = btn.dataset.origLabel || btn.textContent || '在线转 Tacview';
    btn.dataset.origLabel = orig;
    btn.dataset.busy = '1';
    if ('disabled' in btn) btn.disabled = true;
    btn.setAttribute('aria-busy', 'true');
    btn.textContent = '拉取 .wtcb…';

    try {
      const resp = await fetch(url);
      if (!resp.ok) throw new Error('HTTP ' + resp.status);
      const buf = await resp.arrayBuffer();
      btn.textContent = 'WASM 转换中…';
      const client = await getWtcbClient();
      const res = await client.compile(buf, {
        zip: true,
        publicMode: true,
        customTerrain: true,
        customMeshes: getUse3dPack(),
        transferInput: true,
      });
      const finalSid = /^[0-9a-f]{16}$/.test(sid)
        ? sid
        : (String(res?.stats?.sessionId || sid || 'replay').trim().replace(/[^A-Za-z0-9._-]/g, '_') || 'replay');
      saveBlob(res.bytes, `${finalSid}.zip.acmi`, 'application/zip');
      btn.textContent = '已导出';
      setTimeout(() => {
        if (btn.isConnected && btn.dataset.busy !== '1') btn.textContent = orig;
      }, 4000);
      return true;
    } catch (err) {
      btn.textContent = '转换失败';
      setTimeout(() => {
        if (btn.isConnected && btn.dataset.busy !== '1') btn.textContent = orig;
      }, 3500);
      notifyToast('在线转换 Tacview 失败：' + (err?.message || String(err)));
      return false;
    } finally {
      delete btn.dataset.busy;
      if ('disabled' in btn) btn.disabled = false;
      btn.removeAttribute('aria-busy');
    }
  }

  // Browser replay player: a separate Pages repo on the same origin. The source URL is made
  // absolute so the player can fetch it whichever page linked to it.
  const VIEWER_URL = 'https://suzumiyaharuhi719.github.io/kobe-viewer/';

  function viewerHref(wtcbUrl, sid, base) {
    const from = base || (typeof location !== 'undefined' ? location.href : undefined);
    const src = new URL(String(wtcbUrl), from).href;
    return VIEWER_URL + '#src=' + encodeURIComponent(src) + '&sid=' + encodeURIComponent(String(sid));
  }

  function viewerLinkHtml(wtcbUrl, sid, className) {
    if (!wtcbUrl || !sid) return '';
    let href;
    try {
      href = viewerHref(wtcbUrl, sid);
    } catch {
      return '';
    }
    return `<a class="wtcb-view${className ? ' ' + escapeHtml(className) : ''}" href="${escapeHtml(href)}" target="_blank" rel="noopener" ` +
      `data-wtcb-view="${escapeHtml(sid)}" aria-label="网页回放（新标签页打开）">网页回放</a>`;
  }

  // Local file → player (viewer contract v0.27 §2): open the player with a one-off handoff id, wait
  // for its ready message, then post the File itself. Same origin, so nothing leaves the browser.
  const VIEWER_FILE_RE = /\.(wtcb|acmi)$/i; // .acmi also covers .zip.acmi and .txt.acmi
  const VIEWER_READY_MS = 10000;
  const VIEW_LABEL = '网页观看';
  const NON_VIEWER_DROP_MSG = '网页观看只支持 .wtcb 和 .acmi（含 .zip.acmi、.txt.acmi）';

  function newHandoffId() {
    const bytes = new Uint8Array(16);
    global.crypto.getRandomValues(bytes);
    return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
  }

  function viewButtonOf(bar) {
    return bar?.querySelector?.('[data-wtcb-view-pick]') ||
      (typeof document !== 'undefined' ? document.querySelector('[data-wtcb-view-pick]') : null);
  }

  function setViewButton(btn, label, busy) {
    if (!btn) return;
    btn.textContent = label;
    if (busy) {
      btn.dataset.busy = '1';
      btn.setAttribute('aria-busy', 'true');
    } else {
      delete btn.dataset.busy;
      btn.removeAttribute('aria-busy');
    }
  }

  function shortName(name) {
    const s = String(name || '');
    return s.length > 28 ? s.slice(0, 12) + '…' + s.slice(-12) : s;
  }

  // The browser blocked the new tab (no user gesture left after the picker or a drop): keep the
  // file and let the next click on the button, which is a gesture, open it.
  function holdForClick(btn, file) {
    if (!btn) {
      notifyToast('浏览器拦截了新标签页，请允许本站打开弹出窗口后再试');
      return;
    }
    btn._pendingViewFile = file;
    btn.dataset.pending = '1';
    setViewButton(btn, '点此打开 ' + shortName(file.name), false);
    notifyToast('浏览器拦截了新标签页。再点一次按钮，就会在播放器中打开 ' + shortName(file.name), 5000);
    clearTimeout(btn._pendingTimer);
    btn._pendingTimer = setTimeout(() => {
      if (btn._pendingViewFile !== file) return;
      btn._pendingViewFile = null;
      delete btn.dataset.pending;
      setViewButton(btn, VIEW_LABEL, false);
    }, 60000);
  }

  function handOffToViewer(file, barEl) {
    const btn = viewButtonOf(barEl);
    if (btn) {
      clearTimeout(btn._pendingTimer);
      btn._pendingViewFile = null;
      delete btn.dataset.pending;
    }
    const handoff = newHandoffId();
    const origin = new URL(VIEWER_URL).origin;
    let win = null;
    try {
      win = global.open(VIEWER_URL + '#handoff=' + handoff, '_blank');
    } catch {}
    if (!win) {
      holdForClick(btn, file);
      return Promise.resolve(false);
    }
    setViewButton(btn, '等待播放器…', true);
    return new Promise(resolve => {
      let settled = false;
      const finish = (ok, message) => {
        if (settled) return;
        settled = true;
        global.removeEventListener('message', onMessage);
        clearTimeout(timer);
        setViewButton(btn, ok ? '已在新标签页打开' : '打开失败', false);
        if (btn) {
          setTimeout(() => {
            if (btn.isConnected && btn.dataset.busy !== '1' && btn.dataset.pending !== '1') btn.textContent = VIEW_LABEL;
          }, ok ? 3000 : 3500);
        }
        if (message) notifyToast(message, ok ? 3200 : 6000);
        resolve(ok);
      };
      const onMessage = event => {
        if (event.origin !== origin || event.source !== win) return;
        const data = event.data;
        if (!data || data.type !== 'kobe-viewer-ready' || data.handoff !== handoff) return;
        try {
          win.postMessage({ type: 'kobe-open-file', handoff, file }, origin);
          finish(true);
        } catch (err) {
          finish(false, '没能把文件交给网页播放器：' + (err?.message || String(err)));
        }
      };
      const timer = setTimeout(() => finish(false,
        `网页播放器 10 秒内没有响应，${shortName(file.name)} 没有打开。请关掉那个标签页再试一次`), VIEWER_READY_MS);
      global.addEventListener('message', onMessage);
    });
  }

  function openFilesInViewer(fileList, barEl) {
    const all = Array.from(fileList || []).filter(Boolean);
    if (!all.length) return Promise.resolve(false);
    const file = all.find(f => VIEWER_FILE_RE.test(String(f.name || '')));
    if (!file) {
      notifyToast(NON_VIEWER_DROP_MSG);
      return Promise.resolve(false);
    }
    if (all.length > 1) notifyToast('一次只能打开一个文件，这次打开的是 ' + shortName(file.name), 4000);
    return handOffToViewer(file, barEl);
  }

  async function downloadRawLink(anchor, wtcbUrl, fallbackSid) {
    if (!anchor || anchor.dataset.busy === '1') return false;
    const url = String(wtcbUrl || anchor.dataset?.wtcbDl || anchor.getAttribute?.('href') || '').trim();
    if (!url) {
      notifyToast('录像下载地址缺失');
      return false;
    }
    const sid = resolveSid(fallbackSid, anchor, url);
    const orig = anchor.dataset.origLabel || anchor.textContent || '.wtcb';
    anchor.dataset.origLabel = orig;
    anchor.dataset.busy = '1';
    if ('disabled' in anchor) anchor.disabled = true;
    anchor.setAttribute('aria-busy', 'true');
    anchor.textContent = '下载中…';

    try {
      const resp = await fetch(url);
      if (!resp.ok) throw new Error('HTTP ' + resp.status);
      const blob = await resp.blob();
      saveBlob(blob, `${sid}.wtcb`, 'application/octet-stream');
      anchor.textContent = '已导出';
      setTimeout(() => {
        if (anchor.isConnected && anchor.dataset.busy !== '1') anchor.textContent = orig;
      }, 3500);
      return true;
    } catch (err) {
      anchor.textContent = '下载失败';
      setTimeout(() => {
        if (anchor.isConnected && anchor.dataset.busy !== '1') anchor.textContent = orig;
      }, 3500);
      notifyToast('录像 .wtcb 下载失败：' + (err?.message || String(err)));
      return false;
    } finally {
      delete anchor.dataset.busy;
      if ('disabled' in anchor) anchor.disabled = false;
      anchor.removeAttribute('aria-busy');
    }
  }

  // ---- 发射与击杀明细: every launch, kill and death of each player in one replay ----
  // Decodes the match's public .wtcb with the site's own wtcb_wasm (unchanged) and reads the ACMI
  // stream once, line by line, without keeping it. Self-contained because it is serialised into a
  // Blob worker: it must not refer to anything outside its own body.
  function fireLogEngine() {
    const VERSION = 2;
    const LINK_S = 0.6; // a Fired message and its weapon object appear within this window
    const KILL_WINDOW_S = 3; // a weapon may have detonated this long before the kill message
    const KILL_RADIUS_M = 1500; // fallback: the killer's weapon closest to the victim, within this radius
    const STEP_BYTES = 512 * 1024;
    const FIRED = /^Fired (.+?)(?: at (.+) \(([^()]*)\))?$/;
    const HIT = /^Hit (.+) \(([^()]*)\)$/;
    const KILLED = /^Destroyed by (.+) \(([^()]*)\) \((.+)\)$/;
    const wkey = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    const sameWeapon = (a, b) => {
      const x = wkey(a), y = wkey(b);
      return !!x && !!y && (x.startsWith(y) || y.startsWith(x));
    };

    function createParser() {
      const dec = new TextDecoder();
      const TEN = Array.from({ length: 16 }, (_, i) => 10 ** i);
      let buf = new Uint8Array(0), rest = buf, t = 0, refLat = 0;
      // ACMI object id -> the current life of that object. An id that comes back after its removal
      // line starts a new record, so launches, targets and kills hold records, never bare ids.
      const obj = new Map();
      const byNum = new Map(); // the same records by numeric id, for quick()
      const byKey = new Map(); // 'pilot|craft' -> aircraft record, as written in messages
      const crafts = new Map(); // pilot -> aircraft names flown in this match
      const units = new Set(); // aircraft and ground units not yet removed: snapshotted at each launch
      const msgs = [], kq = [], waiting = [], born = [], fires = [], kills = [];
      const targets = { lock: 0, at: 0, radar: 0, none: 0 };
      const rejected = {}; // why a launch fell through to "目标未确认"
      const ok = v => typeof v === 'number' && v === v;
      const dist = (a, b) => {
        if (!a || !b || !ok(a.lon) || !ok(a.lat) || !ok(b.lon) || !ok(b.lat)) return null;
        const lat = (refLat + (a.lat + b.lat) / 2) * Math.PI / 180;
        return Math.hypot((a.lon - b.lon) * 111320 * Math.cos(lat), (a.lat - b.lat) * 110574, (a.alt || 0) - (b.alt || 0));
      };
      const at = o => (o ? { lon: o.lon, lat: o.lat, alt: o.alt } : null);
      const combat = o => !!(o && o.type && /^(Air|Ground|Sea)\b/.test(o.type));

      function fire(m, x) {
        const by = obj.get(m.id);
        if (!by || !by.pilot) return; // only players' launches are listed
        // Where every aircraft and ground unit was at launch: launch and kill distances are measured here.
        const snap = new Map();
        for (const u of units) if (u.end == null) snap.set(u, at(u));
        const F = { t: m.t, by, byId: m.id, w: x[1], at: null, atText: null, from: at(by), snap, obj: null, radar: null, why: '' };
        if (x[2]) {
          F.atText = [x[2], x[3]];
          F.at = byKey.get(x[2] + '|' + x[3]) || null;
        }
        // The launcher's LockedTarget2 is the first entry of its radar track list (FocusedTarget repeats
        // it), not the weapon's target. It may stand in only as an inferred target, and only if it is
        // an enemy aircraft or ground unit that is alive now, in the life the radar pick was made in.
        const r = by.radar ? obj.get(by.radar) : null;
        if (!r || !r.type) F.why = 'empty';
        else if (!combat(r)) F.why = /^(Weapon|Projectile|Misc)\b/.test(r.type) ? 'missile' : 'other';
        else if (r.end != null) F.why = 'dead';
        else if (by.radarAt < r.born) F.why = 'stale'; // picked in an earlier life of that id
        else if (!r.color || !by.color) F.why = 'other';
        else if (r.color === by.color) F.why = 'friend';
        else F.radar = r;
        fires.push(F);
        waiting.push(F);
      }

      // Target: the weapon's own LockedTarget (an object id) and the Fired message's "at X" both carry
      // the launcher's last radar designation around launch; the id wins, the text is only shown.
      // Neither proves an IR seeker lock. Failing both, a missile may take the launcher's radar pick
      // as an inferred target (s = 1); otherwise the target is unconfirmed (s = -1).
      function resolve(F) {
        const w = F.obj, ml = w && w.lock ? obj.get(w.lock) : null;
        let tg = null, s = -1;
        if (ml && ml.type) { tg = ml; s = 0; targets.lock++; }
        else if (F.atText) { tg = F.at; s = 0; targets.at++; }
        else if (F.radar && w && w.type && w.type.indexOf('Missile') >= 0) { tg = F.radar; s = 1; targets.radar++; }
        else {
          // weapon: bombs and rockets never take a radar pick; unlinked: no weapon object to check
          const why = !w ? 'unlinked' : !w.type || w.type.indexOf('Missile') < 0 ? 'weapon' : F.why;
          rejected[why] = (rejected[why] || 0) + 1;
          targets.none++;
        }
        F.tg = tg;
        F.s = s;
        F.lm = tg ? dist(F.from, F.snap.get(tg) || at(tg)) : null;
      }

      function link(final) {
        for (let i = 0; i < waiting.length; i++) {
          const F = waiting[i];
          let k = born.findIndex(o => !o.fire && o.parent === F.byId && Math.abs(o.born - F.t) <= LINK_S && sameWeapon(o.name, F.w));
          const due = final || t - F.t > LINK_S;
          if (k < 0 && due) k = born.findIndex(o => !o.fire && o.parent === F.byId && Math.abs(o.born - F.t) <= LINK_S);
          if (k >= 0) { F.obj = born[k]; born[k].fire = F; }
          if (k >= 0 || due) { resolve(F); waiting.splice(i--, 1); }
        }
        for (let i = born.length - 1; i >= 0; i--) {
          if (final || born[i].fire || t - born[i].born > 2 * LINK_S) born.splice(i, 1);
        }
      }

      // The kill goes to the killer's weapon that reported "Hit <victim>" just before; failing that,
      // to the killer's weapon closest to the victim (same weapon type first). The victim is always
      // the object the kill message is on, never a radar pick.
      function kill(m, x) {
        const vo = obj.get(m.id), ko = byKey.get(x[1] + '|' + x[2]) || null;
        const K = { t: m.t, vo, ko, killerText: [x[1], x[2]], w: x[3], km: ko ? dist(ko, vo) : null, fire: null };
        let best = null;
        if (ko && vo) {
          for (const F of fires) {
            const o = F.obj;
            if (F.by !== ko || F.v || !o || !o.hit) continue;
            const dt = m.t - o.hit.t;
            if (dt >= -0.05 && dt <= KILL_WINDOW_S && byKey.get(o.hit.key) === vo) { best = F; break; }
          }
          if (!best) {
            let score = Infinity;
            for (const F of fires) {
              const o = F.obj;
              if (F.by !== ko || F.v || !o || o.born > m.t) continue;
              if (o.end != null && m.t - o.end > KILL_WINDOW_S) continue;
              const d = dist(o, vo);
              if (d == null || d > KILL_RADIUS_M) continue;
              const s = d + (sameWeapon(F.w, K.w) ? 0 : KILL_RADIUS_M);
              if (s < score) { score = s; best = F; }
            }
          }
        }
        if (best) {
          // Kill distance of a weapon kill: launcher to the aircraft the kill message names, both
          // where they were at launch. Gun and unattributed kills keep the distance at the kill.
          best.v = vo;
          best.km = dist(best.from, best.snap.get(vo));
          best.snap = null; // a weapon kills once; its launch snapshot is no longer needed
          K.fire = best;
        }
        kills.push(K);
      }

      function flush() {
        for (const m of msgs) {
          let x = FIRED.exec(m.text);
          if (x) { fire(m, x); continue; }
          x = HIT.exec(m.text);
          if (x) {
            const o = obj.get(m.id);
            if (o) o.hit = { t: m.t, key: x[1] + '|' + x[2] };
            continue;
          }
          x = KILLED.exec(m.text);
          if (x) kq.push([m, x]);
        }
        msgs.length = 0;
        link(false);
        for (const [m, x] of kq) kill(m, x);
        kq.length = 0;
      }

      function line(s) {
        const c = s.charCodeAt(0);
        if (c === 35) { flush(); t = +s.slice(1); return; } // #<time>
        if (c === 45) { // -<id> removed
          const o = obj.get(s.slice(1));
          if (o) {
            if (o.end == null) o.end = t;
            o.gone = true;
            units.delete(o);
          }
          return;
        }
        const comma = s.indexOf(',');
        if (comma < 0) return;
        const id = s.slice(0, comma);
        if (id === '0') {
          const r = s.slice(comma + 1);
          if (r.startsWith('ReferenceLatitude=')) refLat = +r.slice(18) || 0;
          else if (r.startsWith('Event=Message|')) {
            const p = r.split('|');
            msgs.push({ t, id: p[1], text: p.slice(2).join('|').replace(/\\,/g, ',') });
          } else if (r.startsWith('Event=Destroyed|')) {
            const o = obj.get(r.split('|')[1]);
            if (o && o.end == null) o.end = t;
          }
          return;
        }
        let o = obj.get(id), named = false;
        if (!o || o.gone) {
          o = { id, born: t, lon: NaN, lat: NaN, alt: NaN };
          obj.set(id, o);
          if (/^[1-9a-f][0-9a-f]{0,11}$/.test(id)) byNum.set(parseInt(id, 16), o);
        }
        let i = comma + 1;
        const n = s.length;
        while (i < n) {
          let j = s.indexOf(',', i);
          while (j > 0 && s.charCodeAt(j - 1) === 92) j = s.indexOf(',', j + 1);
          if (j < 0) j = n;
          // Only T, Type, Name, Pilot, Parent, Color and LockedTarget(2) matter: skip other keys unsliced.
          const c0 = s.charCodeAt(i);
          const eq = c0 === 84 || c0 === 78 || c0 === 80 || c0 === 76 || c0 === 67 ? s.indexOf('=', i) : -1;
          if (eq > 0 && eq < j) {
            const k = s.slice(i, eq);
            if (k === 'T') {
              // T=lon|lat|alt|… (empty = unchanged)
              let a = eq + 1;
              for (let part = 0; part < 3 && a <= j; part++) {
                let b = s.indexOf('|', a);
                if (b < 0 || b > j) b = j;
                if (b > a) {
                  const v = +s.slice(a, b);
                  if (part === 0) o.lon = v; else if (part === 1) o.lat = v; else o.alt = v;
                }
                a = b + 1;
              }
            } else if (k === 'Type') { o.type = s.slice(eq + 1, j); named = true; }
            else if (k === 'Name') { o.name = s.slice(eq + 1, j).replace(/\\,/g, ','); named = true; }
            else if (k === 'Pilot') { o.pilot = s.slice(eq + 1, j).replace(/\\,/g, ','); named = true; }
            else if (k === 'Parent') o.parent = s.slice(eq + 1, j);
            else if (k === 'Color') o.color = s.slice(eq + 1, j);
            else if (k === 'LockedTarget') o.lock = s.slice(eq + 1, j) || null;
            else if (k === 'LockedTarget2') { o.radar = s.slice(eq + 1, j) || null; o.radarAt = t; }
          }
          i = j + 1;
        }
        if (named && o.type) {
          if (o.type.startsWith('Weapon')) {
            if (!o.queued) { o.queued = true; born.push(o); }
          } else {
            if (!o.gone && combat(o)) units.add(o);
            if (o.pilot && o.name && o.type.startsWith('Air')) {
              byKey.set(o.pilot + '|' + o.name, o);
              let p = crafts.get(o.pilot);
              if (!p) crafts.set(o.pilot, p = { list: [], side: '' });
              if (!p.list.includes(o.name)) p.list.push(o.name);
              if (o.color) p.side = o.color;
            }
          }
        }
        approach(o);
      }

      const text = (a, b) => dec.decode(buf.subarray(a, b));

      // Number() of plain decimal digits; anything longer or unusual goes through Number() itself.
      function number(a, b) {
        const minus = buf[a] === 45;
        let n = 0, digits = 0, dot = -1;
        for (let i = minus ? a + 1 : a; i < b; i++) {
          const c = buf[i] - 48;
          if (c >= 0 && c <= 9) { n = n * 10 + c; digits++; } else if (c === -2 && dot < 0) dot = i;
          else return +text(a, b);
        }
        if (!digits || digits > 15) return +text(a, b);
        if (dot >= 0) n /= TEN[b - dot - 1];
        return minus ? -n : n;
      }

      // Nearly every line is a new position of a known object. Those are read from the bytes, without making
      // strings; false = the line is something else (or names a key that line() keeps), so line() must read it.
      function quick(a, b) {
        let i = a, id = 0;
        if (buf[a] === 48) return false;
        for (; buf[i] !== 44; i++) {
          const c = buf[i], h = c >= 48 && c <= 57 ? c - 48 : c >= 97 && c <= 102 ? c - 87 : -1;
          if (h < 0 || i >= b || i - a > 11) return false;
          id = id * 16 + h;
        }
        const o = byNum.get(id);
        if (!o || o.gone || buf[i + 1] !== 84 || buf[i + 2] !== 61) return false;
        i += 3;
        for (let part = 0; part < 3; part++) {
          const from = i;
          while (i < b && buf[i] !== 124 && buf[i] !== 44) i++;
          if (i > from) {
            const v = number(from, i);
            if (part === 0) o.lon = v; else if (part === 1) o.lat = v; else o.alt = v;
          }
          if (i >= b || buf[i] === 44) break;
          i++;
        }
        for (;;) {
          while (i < b && buf[i] !== 44) i++;
          if (i >= b) break;
          i++;
          if (buf[i - 2] === 92) continue;
          const c = buf[i], d = buf[i + 1], e = buf[i + 2];
          if ((c === 84 && (d === 121 || d === 61)) || (c === 78 && d === 97) // Type, T, Name
            || (c === 80 && (d === 97 || (d === 105 && e === 108))) // Parent, Pilot
            || (d === 111 && ((c === 76 && e === 99) || (c === 67 && e === 108)))) return false; // LockedTarget, Color
        }
        approach(o);
        return true;
      }

      // Closest approach of a weapon to the target it was launched at.
      function approach(o) {
        const F = o.fire;
        if (F && F.tg) {
          const d = dist(o, F.tg);
          if (d != null && (F.cm == null || d < F.cm)) F.cm = d;
        }
      }

      function push(view) {
        buf = view;
        if (rest.length) {
          buf = new Uint8Array(rest.length + view.length);
          buf.set(rest);
          buf.set(view, rest.length);
        }
        let start = 0, nl;
        while ((nl = buf.indexOf(10, start)) >= 0) {
          const end = nl > start && buf[nl - 1] === 13 ? nl - 1 : nl;
          if (end > start && !quick(start, end)) line(text(start, end));
          start = nl + 1;
        }
        rest = buf.slice(start); // the decoder reuses its memory: keep a copy
      }

      function result() {
        if (rest.length) { line(dec.decode(rest)); rest = new Uint8Array(0); }
        flush();
        link(true);
        const players = new Map();
        const get = name => {
          let p = players.get(name);
          if (!p) players.set(name, p = { name, side: '', crafts: [], fires: [], kills: [], deaths: [] });
          return p;
        };
        const round = v => (v == null ? null : Math.round(v));
        const tenth = v => Math.round(v * 10) / 10;
        // [name, craft, ai?]: players by pilot name, AI and ground units by their unit name
        const label = o => (o ? (o.pilot ? [o.pilot, o.name || ''] : [o.name || o.id, '', 1]) : null);
        for (const [pilot, c] of crafts) Object.assign(get(pilot), { side: c.side, crafts: c.list });
        // s: 0 = the launcher's radar designation as recorded on the weapon or in the Fired message,
        // 1 = inferred from the launcher's radar pick, -1 = unconfirmed. "at X" is the text shown.
        for (const F of fires) {
          get(F.by.pilot).fires.push({
            t: tenth(F.t), w: F.w, tg: F.s === 0 && F.atText ? F.atText : label(F.tg), s: F.s, lm: round(F.lm),
            v: F.v ? label(F.v) : null, km: F.v ? round(F.km) : null, cm: F.v ? null : round(F.cm),
          });
        }
        for (const K of kills) {
          const { ko, vo } = K, km = round(K.fire ? K.fire.km : K.km);
          if (ko && ko.pilot && !K.fire) get(ko.pilot).kills.push({ t: tenth(K.t), w: K.w, v: label(vo), km });
          if (vo && vo.pilot) get(vo.pilot).deaths.push({ t: tenth(K.t), w: K.w, by: ko ? label(ko) : K.killerText, km });
        }
        return {
          v: VERSION,
          players: [...players.values()],
          stats: {
            fires: fires.length, kills: kills.length, linked: kills.filter(k => k.fire).length,
            unlinked: kills.filter(k => !k.fire).map(k => k.w), targets, rejected,
          },
        };
      }

      return { push, result, time: () => t };
    }

    // opts: { url | bytes, sid, moduleUrl, wasmUrl, yield }. progress({ phase, got, total, at }).
    async function run(opts, progress = () => {}) {
      const t0 = Date.now();
      let mod;
      try {
        mod = await import(opts.moduleUrl);
      } catch (err) {
        const e = new Error('无法载入录像解码模块：' + ((err && err.message) || err));
        e.code = 'import';
        throw e;
      }
      let bytes = opts.bytes ? new Uint8Array(opts.bytes) : null;
      if (!bytes) {
        progress({ phase: 'download', got: 0, total: 0 });
        let resp;
        try {
          resp = await fetch(opts.url);
        } catch (err) {
          throw new Error('录像下载失败，请检查网络后重试');
        }
        if (!resp.ok) throw new Error(resp.status === 404 ? '录像文件不存在（HTTP 404）' : '录像下载失败（HTTP ' + resp.status + '）');
        const total = Number(resp.headers.get('content-length')) || 0;
        if (resp.body && resp.body.getReader) {
          const reader = resp.body.getReader(), parts = [];
          let got = 0, last = 0;
          for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            parts.push(value);
            got += value.length;
            if (Date.now() - last > 100) { last = Date.now(); progress({ phase: 'download', got, total }); }
          }
          bytes = new Uint8Array(got);
          let off = 0;
          for (const part of parts) { bytes.set(part, off); off += part.length; }
        } else {
          bytes = new Uint8Array(await resp.arrayBuffer());
        }
      }
      if (!bytes.length) throw new Error('录像文件是空的');
      progress({ phase: 'decode', at: 0 });
      const inst = await mod.initWtcbWasm(opts.wasmUrl);
      const parser = createParser();
      const ex = inst.exports, sink = inst._sinkState;
      const fail = rc => {
        let msg = '';
        try {
          const n = ex.wtcb_error_len();
          if (n > 0) msg = new TextDecoder().decode(new Uint8Array(inst.memory.buffer, ex.wtcb_error_ptr(), n));
        } catch {}
        return new Error('录像解码失败' + (msg ? '：' + msg : '（错误码 ' + rc + '）'));
      };
      if (sink && typeof ex.wtcb_compile_begin === 'function' && typeof ex.wtcb_compile_step === 'function') {
        sink.onChunk = view => parser.push(view);
        try {
          const ptr = ex.wtcb_alloc(bytes.length);
          if (!ptr) throw new Error('内存不足，无法解析这局录像');
          new Uint8Array(inst.memory.buffer, ptr, bytes.length).set(bytes);
          let rc = ex.wtcb_compile_begin(ptr, bytes.length, mod.FLAG_PUBLIC_MODE, 0, 0);
          ex.wtcb_free(ptr, bytes.length);
          if (rc !== 0) throw fail(rc);
          let last = 0;
          for (;;) {
            rc = ex.wtcb_compile_step(STEP_BYTES);
            if (rc < 0) throw fail(rc);
            if (Date.now() - last > 120) { last = Date.now(); progress({ phase: 'decode', at: parser.time() }); }
            if (opts.yield) await new Promise(r => setTimeout(r, 0));
            if (rc === 0) break;
          }
        } finally {
          sink.onChunk = null;
          ex.wtcb_reset();
        }
      } else {
        // Older wasm wrapper without the streaming exports: decode the whole ACMI, then read it.
        const res = await inst.compile(bytes, { zip: false, publicMode: true });
        parser.push(res.bytes);
      }
      const out = parser.result();
      out.sid = opts.sid || '';
      out.ms = Date.now() - t0;
      return out;
    }

    return { VERSION, run, createParser };
  }

  const FIRE_VERSION = 2; // bump with fireLogEngine's VERSION when the 口径 changes; old caches are then ignored
  const FIRE_STORE = 'kobe_fire_v' + FIRE_VERSION;
  const FIRE_KEEP = 40; // most recently opened matches kept in localStorage (each about 10–25 KB)
  const FIRE_INFERRED = '录像没有记下这发导弹的目标。这里取发射时发射者雷达跟踪列表的第一个目标，不代表导弹锁定了它';
  const FIRE_NOTE = '时间从录像开始计。目标是发射时的雷达指定，不代表导引头已锁定。距离为直线距离，含高度差，按发射时刻计；' +
    '击杀距离量到实际被击落的那架，机炮击杀按击落时刻计。';
  const fireJobs = new Map(); // sid -> { promise, listeners, last }
  let fireQueue = Promise.resolve();
  let firePending = 0;
  let fireWorkerUrl = '';
  let fireSeq = 0;

  function fireStoreIndex() {
    try {
      const list = JSON.parse(localStorage.getItem(FIRE_STORE) || '[]');
      return Array.isArray(list) ? list.filter(s => typeof s === 'string') : [];
    } catch {
      return [];
    }
  }

  function fireStoreGet(sid) {
    try {
      const raw = localStorage.getItem(FIRE_STORE + ':' + sid);
      const res = raw ? JSON.parse(raw) : null;
      if (res && res.v === FIRE_VERSION && Array.isArray(res.players)) {
        localStorage.setItem(FIRE_STORE, JSON.stringify([sid, ...fireStoreIndex().filter(s => s !== sid)]));
        return res;
      }
    } catch {}
    return null;
  }

  // Entries written under an older 口径 are never read again: drop them once per page.
  let fireStoreSwept = false;
  function fireStoreSweep() {
    if (fireStoreSwept) return;
    fireStoreSwept = true;
    const old = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i) || '';
      if (key.startsWith('kobe_fire_v') && key !== FIRE_STORE && !key.startsWith(FIRE_STORE + ':')) old.push(key);
    }
    for (const key of old) localStorage.removeItem(key);
  }

  function fireStorePut(sid, res) {
    try {
      fireStoreSweep();
      const raw = JSON.stringify(res);
      let list = [sid, ...fireStoreIndex().filter(s => s !== sid)];
      for (;;) {
        while (list.length > FIRE_KEEP) localStorage.removeItem(FIRE_STORE + ':' + list.pop());
        try {
          localStorage.setItem(FIRE_STORE + ':' + sid, raw);
          localStorage.setItem(FIRE_STORE, JSON.stringify(list));
          return;
        } catch (err) {
          if (list.length <= 1) return; // storage full or blocked: keep the in-memory copy only
          localStorage.removeItem(FIRE_STORE + ':' + list.pop());
        }
      }
    } catch {}
  }

  function fireAssetUrls() {
    const base = (typeof document !== 'undefined' && document.baseURI) ? document.baseURI : location.href;
    return { moduleUrl: new URL('./wtcb_wasm.js', base).href, wasmUrl: new URL('./wtcb_wasm_bg.wasm', base).href };
  }

  function runFireOnPage(opts, progress) {
    return fireLogEngine().run({ ...opts, yield: true }, progress);
  }

  // One worker per match, dropped when done so its ~40 MB of wasm memory goes with it. If module
  // workers are unavailable the same engine runs on the page, yielding between decode steps.
  function runFire(url, sid, progress) {
    const opts = { url: new URL(url, location.href).href, sid, ...fireAssetUrls() };
    if (typeof Worker !== 'function' || typeof Blob !== 'function') return runFireOnPage(opts, progress);
    let worker;
    try {
      if (!fireWorkerUrl) {
        const src = 'const engine = (' + fireLogEngine.toString() + ')();\n' +
          'self.onmessage = async e => {\n' +
          '  try { self.postMessage({ type: "done", res: await engine.run(e.data, p => self.postMessage({ type: "progress", p })) }); }\n' +
          '  catch (err) { self.postMessage({ type: "error", code: (err && err.code) || "", message: String((err && err.message) || err) }); }\n' +
          '};\n';
        fireWorkerUrl = URL.createObjectURL(new Blob([src], { type: 'text/javascript' }));
      }
      worker = new Worker(fireWorkerUrl, { type: 'module' });
    } catch {
      return runFireOnPage(opts, progress);
    }
    return new Promise((resolve, reject) => {
      let started = false;
      worker.onmessage = e => {
        const d = e.data || {};
        started = true;
        if (d.type === 'progress') return progress(d.p);
        worker.terminate();
        if (d.type === 'done') resolve(d.res);
        else if (d.code === 'import') runFireOnPage(opts, progress).then(resolve, reject); // no module import in workers
        else reject(new Error(d.message || '解析失败'));
      };
      worker.onerror = e => {
        e.preventDefault?.();
        worker.terminate();
        if (!started) runFireOnPage(opts, progress).then(resolve, reject);
        else reject(new Error('解析录像时出错：' + (e.message || '未知错误')));
      };
      worker.postMessage(opts);
    });
  }

  // Shared per match: the .wtcb is fetched and decoded once, then every player of that match opens
  // instantly. Matches are decoded one at a time.
  function fireJob(url, sid) {
    let job = fireJobs.get(sid);
    if (job) return job;
    job = { listeners: new Set(), last: { phase: firePending ? 'queue' : 'start' } };
    const cached = fireStoreGet(sid);
    if (cached) {
      job.last = { phase: 'start' };
      job.promise = Promise.resolve(cached);
    } else {
      const report = p => {
        job.last = p;
        for (const fn of job.listeners) fn(p);
      };
      firePending++;
      job.promise = fireQueue.then(() => runFire(url, sid, report));
      fireQueue = job.promise.catch(() => {});
      job.promise.then(res => fireStorePut(sid, res), () => fireJobs.delete(sid))
        .finally(() => { firePending--; });
    }
    fireJobs.set(sid, job);
    return job;
  }

  function loadFireLog(url, sid, onProgress) {
    const job = fireJob(url, sid);
    if (onProgress) {
      job.listeners.add(onProgress);
      onProgress(job.last);
      job.promise.then(() => job.listeners.delete(onProgress), () => job.listeners.delete(onProgress));
    }
    return job.promise;
  }

  const fireName = s => String(s || '').normalize('NFC').replace(/^\[[^\]]*\]\s*/, '').trim();

  function findFirePlayer(res, name) {
    const want = fireName(name);
    if (!want) return null;
    const list = res?.players || [];
    return list.find(p => fireName(p.name) === want) ||
      list.find(p => fireName(p.name).toLowerCase() === want.toLowerCase()) || null;
  }

  function fireClock(t) {
    const s = Math.max(0, Math.floor(Number(t) || 0));
    return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
  }

  function fireDist(m) {
    if (m == null || !Number.isFinite(m)) return '—';
    return m < 1000 ? Math.round(m) + ' m' : (m / 1000).toFixed(1) + ' km';
  }

  function fireWho(lab, cls = '') {
    if (!lab) return '—';
    const [name, craft, ai] = lab;
    return `<span class="fl-who${cls ? ' ' + cls : ''}">${escapeHtml(name)}${craft ? ` <small>${escapeHtml(craft)}</small>` : ''}${ai ? ' <small class="fl-ai">AI</small>' : ''}</span>`;
  }

  // Picture of the weapon (unit-art.js), found by its label; guns and bombs keep an empty box so the names stay aligned.
  // The log writes "AIM-9X"; the only one in the game is the Block II.
  const is9x = w => /^AIM-9X/i.test(w || ''), fireWeapon = w => escapeHtml(is9x(w) ? 'AIM-9X Block II' : w);
  const fireArt = w => global.KobeArt?.html('weapon', is9x(w) ? 'us_aim9x_block_2_sidewinder' : w, 'fl-art') || '';

  function fireSame(a, b) {
    return !!a && !!b && a[0] === b[0] && (a[1] || '') === (b[1] || '');
  }

  function firePanelHtml(res, name) {
    const p = findFirePlayer(res, name);
    if (!p) {
      return `<p class="fl-empty">录像里没有找到 ${escapeHtml(name)}：名字和录像对不上，或者这名玩家中途加入或离开。</p>`;
    }
    const rows = [
      ...p.fires.map(f => ({ t: f.t, f })),
      ...p.kills.map(k => ({ t: k.t, k })),
    ].sort((a, b) => a.t - b.t);
    const killCount = p.fires.filter(f => f.v).length + p.kills.length;
    const killDists = [...p.fires.filter(f => f.v).map(f => f.km), ...p.kills.map(k => k.km)].filter(v => v != null);
    const summary = [`发射 ${p.fires.length}`, `击杀 ${killCount}`];
    if (killDists.length) summary.push('最远击杀 ' + fireDist(Math.max(...killDists)));
    // ARIA table of divs: the scoreboards' own td/th styles never reach it. .fl-br is the line break
    // of the two-line card layout used in narrow panels.
    const cell = (cls, html, extra = '') => `<span role="cell" class="${cls}"${extra}>${html}</span>`;
    const row = r => {
      if (r.k) {
        const k = r.k;
        return `<div role="row" class="fl-r is-kill is-gun">${cell('fl-t', fireClock(k.t))}${cell('fl-w', fireArt(k.w) + fireWeapon(k.w || '机炮'))}` +
          `${cell('fl-tg', fireWho(k.v))}<span class="fl-br" aria-hidden="true"></span>${cell('fl-lm', '—', ' data-none')}` +
          `${cell('fl-res', '<b>击杀</b>')}${cell('fl-km', fireDist(k.km))}</div>`;
      }
      const f = r.f;
      const inferred = f.s === 1
        ? ` <span class="fl-inf" title="${escapeHtml(FIRE_INFERRED)}">推断 · 雷达选中</span>` : '';
      const target = f.tg && f.s >= 0 ? fireWho(f.tg) + inferred : '<span class="fl-none">目标未确认</span>';
      const victim = f.v && !fireSame(f.v, f.tg) ? ' ' + fireWho(f.v, 'fl-v') : '';
      const result = f.v
        ? `<b>击杀</b>${victim}`
        : '未击杀' + (f.tg && f.cm != null ? ' · 最近 ' + fireDist(f.cm) : '');
      return `<div role="row" class="fl-r ${f.v ? 'is-kill' : 'is-miss'}${victim ? ' has-v' : ''}">${cell('fl-t', fireClock(f.t))}` +
        `${cell('fl-w', fireArt(f.w) + fireWeapon(f.w))}${cell('fl-tg', target)}<span class="fl-br" aria-hidden="true"></span>` +
        `${cell('fl-lm', fireDist(f.lm), f.lm == null ? ' data-none' : '')}${cell('fl-res', result)}` +
        `${cell('fl-km', f.v ? fireDist(f.km) : '—', f.v ? '' : ' data-none')}</div>`;
    };
    const head = ['fl-t|时间', 'fl-w|武器', 'fl-tg|目标', 'fl-lm|发射距离', 'fl-res|结果', 'fl-km|击杀距离']
      .map(x => x.split('|')).map(([cls, text]) => `<span role="columnheader" class="${cls}">${text}</span>`).join('');
    const table = rows.length
      ? `<div class="fl-list" role="table" aria-label="${escapeHtml(p.name)} 的发射与击杀明细">` +
        `<div role="row" class="fl-r fl-h">${head}</div>${rows.map(row).join('')}</div>`
      : '<p class="fl-empty">这局没有发射记录。</p>';
    const deaths = p.deaths.map(d =>
      `<p class="fl-death"><b>阵亡</b> ${fireClock(d.t)} · 被 ${fireWho(d.by)} 用 ${fireWeapon(d.w || '未知武器')} 击落 · 距离 ${fireDist(d.km)}</p>`).join('');
    return `<p class="fl-sum">${summary.join(' · ')}<small>${FIRE_NOTE}</small></p>${table}${deaths}`;
  }

  // The live region announces each phase once; the running numbers update silently beside it.
  const FIRE_PHASES = { start: '准备解析录像…', queue: '排队中：正在解析另一局录像…', download: '下载录像', decode: '解析录像' };

  function fireProgressDetail(p) {
    const kb = n => Math.max(1, Math.round(n / 1024)).toLocaleString('en-US');
    if (p.phase === 'download') return p.total ? ` ${kb(p.got)} / ${kb(p.total)} KB` : (p.got ? ` ${kb(p.got)} KB` : '…');
    if (p.phase === 'decode') return ' · 已到 ' + fireClock(p.at);
    return '';
  }

  function renderFireProgress(status, p) {
    p = p && FIRE_PHASES[p.phase] ? p : { phase: 'start' };
    if (status.dataset.phase !== p.phase) {
      status.dataset.phase = p.phase;
      status.innerHTML = `<span>${FIRE_PHASES[p.phase]}<span class="fl-num" aria-hidden="true"></span></span><progress></progress>`;
    }
    status.querySelector('.fl-num').textContent = fireProgressDetail(p);
    const bar = status.querySelector('progress');
    if (p.phase === 'download' && p.total) {
      bar.max = p.total;
      bar.value = Math.min(p.got, p.total);
    }
  }

  // Keep the panel within the visible part of a horizontally scrolling scoreboard.
  function fitFirePanel(row) {
    const panel = row?.querySelector('.fl-panel');
    if (!panel || row.hidden) return;
    let box = row.parentElement;
    while (box && box !== document.body) {
      const ox = getComputedStyle(box).overflowX;
      if (ox === 'auto' || ox === 'scroll') break;
      box = box.parentElement;
    }
    panel.style.maxWidth = box && box !== document.body ? Math.max(240, box.clientWidth - 2) + 'px' : '';
  }

  let fireResizeBound = false;
  function bindFireResize() {
    if (fireResizeBound || typeof global.addEventListener !== 'function') return;
    fireResizeBound = true;
    let timer = 0;
    global.addEventListener('resize', () => {
      clearTimeout(timer);
      timer = setTimeout(() => document.querySelectorAll('tr.fl-row:not([hidden])').forEach(fitFirePanel), 100);
    });
  }

  function fillFire(cell, scope, name) {
    const panel = cell.querySelector('.fl-panel');
    panel.setAttribute('aria-busy', 'true');
    panel.innerHTML = '<div class="fl-status" role="status" aria-live="polite"></div>';
    const status = panel.firstElementChild;
    loadFireLog(scope.dataset.fireSrc, scope.dataset.fireSid, p => renderFireProgress(status, p))
      .then(res => {
        panel.innerHTML = firePanelHtml(res, name);
      }, err => {
        panel.innerHTML = `<p class="fl-error" role="alert">没能读出这局的发射记录：${escapeHtml(err?.message || String(err))}` +
          ` <button type="button" class="fl-retry" data-fire-retry>重试</button></p>`;
      })
      .finally(() => panel.removeAttribute('aria-busy'));
  }

  function toggleFire(btn) {
    const row = btn.closest('tr');
    const scope = btn.closest('[data-fire-src]');
    if (!row || !scope) return;
    const open = btn.getAttribute('aria-expanded') !== 'true';
    let detail = row.nextElementSibling?.classList.contains('fl-row') ? row.nextElementSibling : null;
    btn.setAttribute('aria-expanded', String(open));
    row.classList.toggle('fl-open', open);
    if (!open) {
      if (detail) detail.hidden = true;
      return;
    }
    if (!detail) {
      detail = document.createElement('tr');
      detail.className = 'fl-row';
      detail.id = 'fl-' + (++fireSeq);
      const cell = document.createElement('td');
      cell.className = 'fl-cell';
      cell.colSpan = row.cells.length;
      cell.innerHTML = '<div class="fl-panel"></div>';
      detail.appendChild(cell);
      row.after(detail);
      btn.setAttribute('aria-controls', detail.id);
      fillFire(cell, scope, btn.dataset.fireName || '');
    }
    detail.hidden = false;
    bindFireResize();
    fitFirePanel(detail);
  }

  // Markup helpers for the three scoreboards (pilot, #combat, tss).
  function fireScopeAttrs(wtcbUrl, sid) {
    if (!wtcbUrl || !sid) return '';
    return ` data-fire-src="${escapeHtml(wtcbUrl)}" data-fire-sid="${escapeHtml(sid)}"`;
  }

  function fireToggleHtml(name) {
    return `<button type="button" class="fl-toggle" data-fire-toggle data-fire-name="${escapeHtml(name)}" aria-expanded="false" ` +
      `aria-label="展开 ${escapeHtml(name)} 的发射与击杀明细" title="发射与击杀明细"></button>`;
  }

  function fireOffHtml(reason) {
    return `<p class="fl-off">发射与击杀明细不可展开：${escapeHtml(reason)}</p>`;
  }

  let controllerBound = false;
  function ensureGlobalController() {
    if (controllerBound || typeof document === 'undefined') return;
    controllerBound = true;

    document.addEventListener('click', event => {
      const fireBtn = event.target.closest?.('[data-fire-toggle]');
      if (fireBtn) {
        toggleFire(fireBtn);
        return;
      }
      const fireRetry = event.target.closest?.('[data-fire-retry]');
      if (fireRetry) {
        const cell = fireRetry.closest('tr.fl-row > td');
        const btn = cell && document.querySelector(`[aria-controls="${cell.parentElement.id}"]`);
        const scope = btn?.closest('[data-fire-src]');
        if (cell && btn && scope) fillFire(cell, scope, btn.dataset.fireName || '');
        return;
      }
      const viewBtn = event.target.closest?.('.wtcb-bar [data-wtcb-view-pick]');
      if (viewBtn) {
        if (viewBtn.dataset.busy === '1') return;
        const viewBar = viewBtn.closest('.wtcb-bar');
        if (viewBtn._pendingViewFile) {
          handOffToViewer(viewBtn._pendingViewFile, viewBar);
          return;
        }
        viewBar?.querySelector('[data-wtcb-view-file]')?.click();
        return;
      }
      const btn = event.target.closest?.('.wtcb-bar [data-wtcb-convert]');
      if (!btn) return;
      const bar = btn.closest('.wtcb-bar');
      const input = bar?.querySelector('[data-wtcb-file]');
      if (input) input.click();
    });

    document.addEventListener('change', event => {
      const target = event.target;
      if (!target) return;
      if (target.matches?.('[data-wtcb-3d-toggle]')) {
        setUse3dPack(target.checked);
        return;
      }
      if (target.matches?.('.wtcb-bar [data-wtcb-view-file]')) {
        const bar = target.closest('.wtcb-bar');
        const picked = Array.from(target.files || []);
        target.value = '';
        if (picked.length) openFilesInViewer(picked, bar);
        return;
      }
      if (target.matches?.('.wtcb-bar [data-wtcb-file]')) {
        const bar = target.closest('.wtcb-bar');
        const picked = Array.from(target.files || []);
        target.value = '';
        if (picked.length) convertLocalFiles(picked, bar);
      }
    });

    document.addEventListener('dragenter', event => {
      if (!hasDraggedFiles(event) || !findActiveDropzone()) return;
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
      setDragHighlight(true, dropMode(event));
    });

    document.addEventListener('dragover', event => {
      if (!hasDraggedFiles(event) || !findActiveDropzone()) return;
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
      setDragHighlight(true, dropMode(event));
    });

    document.addEventListener('dragleave', event => {
      if (!event.relatedTarget || !document.documentElement.contains(event.relatedTarget)) {
        setDragHighlight(false);
      }
    });

    document.addEventListener('drop', event => {
      if (!hasDraggedFiles(event)) return;
      const bar = event.target.closest?.('.wtcb-bar[data-wtcb-dropzone]') || findActiveDropzone();
      if (!bar) return;
      event.preventDefault();
      setDragHighlight(false);
      // Dropped on 网页观看 → player; anywhere else → Tacview conversion, as before.
      if (dropMode(event) === 'view') openFilesInViewer(event.dataTransfer?.files, bar);
      else convertLocalFiles(event.dataTransfer?.files, bar);
    });

    if (typeof global.addEventListener === 'function') {
      global.addEventListener('storage', event => {
        if (event && event.key === STORAGE_KEY) {
          const next = event.newValue === '1';
          sync3dCheckboxes(next);
          for (const fn of packListeners) {
            try {
              fn(next);
            } catch {}
          }
        }
      });
    }
  }

  function mount(containerOrSelector, opts = {}) {
    ensureGlobalController();
    if (opts.probeMeta !== false) probeExeSizeFromMeta();
    if (typeof document === 'undefined') return null;
    const container = typeof containerOrSelector === 'string'
      ? document.querySelector(containerOrSelector)
      : containerOrSelector;
    if (!container) return null;

    if (container.classList?.contains('wtcb-bar') && container.hasAttribute('data-wtcb-dropzone')) {
      const temp = document.createElement('div');
      temp.innerHTML = html(opts);
      const fresh = temp.firstElementChild;
      container.replaceWith(fresh);
      return fresh;
    }

    container.innerHTML = html(opts);
    return container.querySelector('.wtcb-bar[data-wtcb-dropzone]');
  }

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', () => {
        ensureGlobalController();
        if (document.querySelector('.wtcb-bar[data-wtcb-dropzone]')) probeExeSizeFromMeta();
      }, { once: true });
    } else {
      ensureGlobalController();
      if (document.querySelector('.wtcb-bar[data-wtcb-dropzone]')) probeExeSizeFromMeta();
    }
  }

  const KobeWtcbToolbar = {
    PACK_URL,
    GUI_HINT,
    STORAGE_KEY,
    DEFAULT_EXE_BYTES,
    NON_WTCB_DROP_MSG,
    formatExeSize,
    setExeBytes,
    getUse3dPack,
    setUse3dPack,
    onUse3dPackChange,
    html,
    mount,
    convertLocalFiles,
    openFilesInViewer,
    newHandoffId,
    VIEWER_READY_MS,
    convertRemoteButton,
    downloadRawLink,
    VIEWER_URL,
    viewerHref,
    viewerLinkHtml,
    getWtcbClient,
    saveBlob,
    fireLogEngine,
    loadFireLog,
    findFirePlayer,
    firePanelHtml,
    fireScopeAttrs,
    fireToggleHtml,
    fireOffHtml,
  };

  global.KobeWtcbToolbar = KobeWtcbToolbar;
  if (typeof module === 'object' && module && module.exports) {
    module.exports = KobeWtcbToolbar;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
