/**
 * wtcb_client.js — Main-thread Web Worker client & GitHub Pages (`#combat` / `tss.html`) helper.
 * Compiles `.wtcb` archives client-side off the main thread with zero-copy Transferables.
 */

export class WtcbWorkerClient {
  constructor(options = {}) {
    const workerUrl = options.workerUrl || new URL('./wtcb_worker.js', import.meta.url);
    this.wasmUrl = options.wasmUrl ? String(options.wasmUrl) : undefined;
    this.worker = new Worker(workerUrl, { type: 'module' });
    this._nextId = 1;
    this._pending = new Map();

    this.worker.addEventListener('message', (event) => {
      const data = event.data || {};
      const entry = this._pending.get(data.id);
      if (!entry) return;
      this._pending.delete(data.id);
      if (data.ok) {
        entry.resolve(data);
      } else {
        const err = new Error(data.error || 'wtcb worker failed');
        err.code = data.code ?? -1;
        entry.reject(err);
      }
    });

    this.worker.addEventListener('error', (event) => {
      const err = new Error(event.message || 'wtcb worker crashed');
      for (const entry of this._pending.values()) entry.reject(err);
      this._pending.clear();
    });
  }

  _call(payload, transfer = []) {
    const id = this._nextId++;
    return new Promise((resolve, reject) => {
      this._pending.set(id, { resolve, reject });
      this.worker.postMessage({ ...payload, id, wasmUrl: this.wasmUrl }, transfer);
    });
  }

  async init() {
    return this._call({ type: 'init' });
  }

  /**
   * @param {Uint8Array | ArrayBuffer} wtcbData
   * @param {object} [options]
   * @param {boolean} [options.zip=true]
   * @param {boolean} [options.customTerrain=false]
   * @param {boolean} [options.customMeshes=false]
   * @param {Record<string, string> | null} [options.nameOverrides=null]
   * @param {boolean} [options.transferInput=false] If true and input is owned ArrayBuffer, detaches input
   */
  async compile(wtcbData, options = {}) {
    let buffer;
    if (wtcbData instanceof ArrayBuffer) {
      buffer = options.transferInput ? wtcbData : wtcbData.slice(0);
    } else if (ArrayBuffer.isView(wtcbData)) {
      if (options.transferInput && wtcbData.byteOffset === 0 && wtcbData.byteLength === wtcbData.buffer.byteLength) {
        buffer = wtcbData.buffer;
      } else {
        buffer = wtcbData.buffer.slice(wtcbData.byteOffset, wtcbData.byteOffset + wtcbData.byteLength);
      }
    } else {
      throw new TypeError('wtcbData must be Uint8Array or ArrayBuffer');
    }

    const res = await this._call(
      {
        type: 'compile',
        buffer,
        zip: options.zip !== false,
        customTerrain: Boolean(options.customTerrain),
        customMeshes: Boolean(options.customMeshes),
        publicMode: Boolean(options.publicMode),
        nameOverrides: options.nameOverrides ?? null,
      },
      [buffer],
    );

    return {
      bytes: new Uint8Array(res.buffer),
      stats: res.stats,
      peakMemoryBytes: res.peakMemoryBytes,
      memoryBytes: res.memoryBytes,
      elapsedMs: res.elapsedMs,
    };
  }

  terminate() {
    this.worker.terminate();
    for (const entry of this._pending.values()) {
      entry.reject(new Error('wtcb worker terminated'));
    }
    this._pending.clear();
  }
}

let sharedClient = null;

export function getSharedWtcbClient() {
  if (!sharedClient) {
    sharedClient = new WtcbWorkerClient();
  }
  return sharedClient;
}

/**
 * Drop-in helper for GitHub Pages (`index.html` #combat & `tss.html`):
 * Fetches a `.wtcb` URL, converts it client-side in a Web Worker, and triggers a `.zip.acmi` download.
 */
export async function downloadWtcbAsTacview({
  wtcbUrl,
  filename = 'replay.zip.acmi',
  zip = true,
  customTerrain = true,
  customMeshes = false,
  publicMode = true,
  nameOverrides = null,
  onStatus = null,
} = {}) {
  const client = getSharedWtcbClient();
  onStatus?.('fetching');
  const resp = await fetch(wtcbUrl);
  if (!resp.ok) {
    throw new Error(`Failed to fetch ${wtcbUrl}: ${resp.status}`);
  }
  const buf = await resp.arrayBuffer();
  onStatus?.('compiling');
  const result = await client.compile(buf, {
    zip,
    customTerrain,
    customMeshes,
    publicMode,
    nameOverrides,
    transferInput: true,
  });
  onStatus?.('saving');
  const mime = zip ? 'application/zip' : 'text/plain;charset=utf-8';
  const blob = new Blob([result.bytes], { type: mime });
  const blobUrl = URL.createObjectURL(blob);
  try {
    const a = document.createElement('a');
    a.href = blobUrl;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
  } finally {
    setTimeout(() => URL.revokeObjectURL(blobUrl), 10_000);
  }
  onStatus?.('done');
  return result;
}
