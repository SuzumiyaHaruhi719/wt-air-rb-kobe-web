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
    fetch('./pages_meta.json', { cache: 'no-cache' })
      .then(resp => (resp.ok ? resp.json() : null))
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
      `<label class="wtcb-bar__toggle">` +
      `<input type="checkbox" data-wtcb-3d-toggle${checked}>` +
      `<span>附带战雷 3D 模型映射 <small>(已装模型包勾选)</small></span>` +
      `</label>` +
      `<a class="wtcb-bar__pack" href="${PACK_URL}" target="_blank" rel="noopener noreferrer" title="${escapeHtml(GUI_HINT)}">` +
      `↓ Tacview 战雷3D模型+地形包安装器 <small data-wtcb-exe-size>(${escapeHtml(sizeLabel)})</small>` +
      `</a>` +
      `</div>` +
      `<span class="wtcb-bar__hint">${escapeHtml(GUI_HINT)}</span>` +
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

  function setDragHighlight(active) {
    if (typeof document === 'undefined') return;
    document.querySelectorAll('.wtcb-bar[data-wtcb-dropzone], [data-wtcb-dropzone]').forEach(el => {
      el.classList.toggle('is-dragover', Boolean(active) && !el.closest('[hidden]'));
    });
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
      const doneText = files.length > 1 ? `✓ 已导出 ${files.length} 个 .zip.acmi` : `✓ 已导出 ${lastOut}`;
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
    const orig = btn.dataset.origLabel || btn.textContent || '⚡ 在线转 Tacview';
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
      btn.textContent = '✓ 已导出';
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

  async function downloadRawLink(anchor, wtcbUrl, fallbackSid) {
    if (!anchor || anchor.dataset.busy === '1') return false;
    const url = String(wtcbUrl || anchor.dataset?.wtcbDl || anchor.getAttribute?.('href') || '').trim();
    if (!url) {
      notifyToast('录像下载地址缺失');
      return false;
    }
    const sid = resolveSid(fallbackSid, anchor, url);
    const orig = anchor.dataset.origLabel || anchor.textContent || '↓ .wtcb';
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
      anchor.textContent = '✓ 已导出';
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

  let controllerBound = false;
  function ensureGlobalController() {
    if (controllerBound || typeof document === 'undefined') return;
    controllerBound = true;

    document.addEventListener('click', event => {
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
      setDragHighlight(true);
    });

    document.addEventListener('dragover', event => {
      if (!hasDraggedFiles(event) || !findActiveDropzone()) return;
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
      setDragHighlight(true);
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
      convertLocalFiles(event.dataTransfer?.files, bar);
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
    convertRemoteButton,
    downloadRawLink,
    getWtcbClient,
    saveBlob,
  };

  global.KobeWtcbToolbar = KobeWtcbToolbar;
  if (typeof module === 'object' && module && module.exports) {
    module.exports = KobeWtcbToolbar;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
