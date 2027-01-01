/**
 * wtcb_wasm.js — Zero-dependency ES module wrapper for wtcb_wasm_bg.wasm (ABI v3 streaming).
 * - Loads wtcb_wasm_bg.wasm + cacheable sidecar wtcb_tables.bin.zst in parallel
 * - Streams 64 KiB UTF-8 ACMI chunks directly out of WASM linear memory via `env.wtcb_emit_chunk`
 *   (zero intermediate 35 MB String in WASM RAM)
 * - Compresses chunks via native C++ SIMD Deflate (`CompressionStream('deflate-raw')` in Browser,
 *   `node:zlib` in Node.js) and packages a standard Tacview `.zip.acmi` archive
 * - Browser exports intentionally omit `Shape=` (no local disk `Data\Meshes\` check)
 */

export const FLAG_ZIP = 1 << 0;
export const FLAG_CUSTOM_TERRAIN = 1 << 1;
export const FLAG_CUSTOM_MESHES = 1 << 2;
export const FLAG_PUBLIC_MODE = 1 << 3;

const textDecoder = new TextDecoder('utf-8');
const textEncoder = new TextEncoder();

// Precomputed IEEE 802.3 CRC-32 lookup table (1 KiB in JS, zero bytes in WASM)
const CRC32_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  }
  CRC32_TABLE[i] = c >>> 0;
}

function crc32Update(crc, bytes) {
  let c = crc ^ 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c = CRC32_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

export class WtcbWasmError extends Error {
  constructor(code, message) {
    super(`wtcb-wasm error (${code}): ${message}`);
    this.name = 'WtcbWasmError';
    this.code = code;
  }
}

function encodeNulNameOverrides(nameOverrides) {
  if (nameOverrides == null) return null;
  let obj;
  if (nameOverrides instanceof Uint8Array) {
    const str = textDecoder.decode(nameOverrides);
    try {
      obj = JSON.parse(str);
    } catch {
      throw new WtcbWasmError(-5, 'invalid nameOverrides JSON');
    }
  } else if (typeof nameOverrides === 'string') {
    try {
      obj = JSON.parse(nameOverrides);
    } catch {
      throw new WtcbWasmError(-5, 'invalid nameOverrides JSON');
    }
  } else if (typeof nameOverrides === 'object' && !Array.isArray(nameOverrides)) {
    obj = nameOverrides;
  } else {
    throw new WtcbWasmError(-5, 'invalid nameOverrides type');
  }

  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
    throw new WtcbWasmError(-5, 'nameOverrides must be a JSON object');
  }

  const parts = [];
  for (const [k, v] of Object.entries(obj)) {
    if (typeof k !== 'string' || typeof v !== 'string') {
      throw new WtcbWasmError(-5, 'nameOverrides keys and values must be strings');
    }
    if (k.includes('\0') || v.includes('\0')) {
      throw new WtcbWasmError(-5, 'nameOverrides cannot contain NUL bytes');
    }
    parts.push(k, v);
  }
  if (parts.length === 0) return null;
  return textEncoder.encode(`${parts.join('\0')}\0`);
}

let cachedNodeZlib = null;
async function getNodeZlib() {
  if (!cachedNodeZlib && typeof process !== 'undefined' && process.versions?.node) {
    cachedNodeZlib = await import('node:zlib');
  }
  return cachedNodeZlib;
}

function buildSingleEntryZip(entryName, deflatedChunks, deflatedSize, uncompSize, crc32) {
  const nameBytes = textEncoder.encode(entryName);
  const nameLen = nameBytes.byteLength;
  const localHeaderLen = 30 + nameLen;
  const cdLen = 46 + nameLen;
  const totalLen = localHeaderLen + deflatedSize + cdLen + 22;

  const out = new Uint8Array(totalLen);
  const view = new DataView(out.buffer);

  // Local file header
  view.setUint32(0, 0x04034b50, true);
  view.setUint16(4, 20, true); // version needed 2.0
  view.setUint16(6, 0x0800, true); // UTF-8 filename flag
  view.setUint16(8, 8, true); // method = Deflate
  view.setUint16(10, 0, true); // mod time
  view.setUint16(12, 0x5421, true); // mod date
  view.setUint32(14, crc32 >>> 0, true);
  view.setUint32(18, deflatedSize >>> 0, true);
  view.setUint32(22, uncompSize >>> 0, true);
  view.setUint16(26, nameLen, true);
  view.setUint16(28, 0, true);
  out.set(nameBytes, 30);

  let off = localHeaderLen;
  for (let i = 0; i < deflatedChunks.length; i++) {
    const chunk = deflatedChunks[i];
    out.set(chunk, off);
    off += chunk.byteLength;
    deflatedChunks[i] = null;
  }
  deflatedChunks.length = 0;

  // Central directory header
  const cdOff = off;
  view.setUint32(off, 0x02014b50, true);
  view.setUint16(off + 4, 20, true);
  view.setUint16(off + 6, 20, true);
  view.setUint16(off + 8, 0x0800, true);
  view.setUint16(off + 10, 8, true);
  view.setUint16(off + 12, 0, true);
  view.setUint16(off + 14, 0x5421, true);
  view.setUint32(off + 16, crc32 >>> 0, true);
  view.setUint32(off + 20, deflatedSize >>> 0, true);
  view.setUint32(off + 24, uncompSize >>> 0, true);
  view.setUint16(off + 28, nameLen, true);
  view.setUint16(off + 30, 0, true);
  view.setUint16(off + 32, 0, true);
  view.setUint16(off + 34, 0, true);
  view.setUint16(off + 36, 0, true);
  view.setUint32(off + 38, 0, true);
  view.setUint32(off + 42, 0, true);
  out.set(nameBytes, off + 46);
  off += cdLen;

  // End of central directory
  view.setUint32(off, 0x06054b50, true);
  view.setUint16(off + 4, 0, true);
  view.setUint16(off + 6, 0, true);
  view.setUint16(off + 8, 1, true);
  view.setUint16(off + 10, 1, true);
  view.setUint32(off + 12, cdLen, true);
  view.setUint32(off + 16, cdOff, true);
  view.setUint16(off + 20, 0, true);

  return out;
}

const STEP_BUDGET_BYTES = 512 * 1024; // 512 KiB per WASM yield -> <= 0.6 MiB uncompressed JS RAM!

async function createStreamingDeflater() {
  const zlib = await getNodeZlib();
  if (zlib) {
    // Fast C++ SIMD zlib in Node.js (level 4, bounded 128 KiB highWaterMark for immediate backpressure drain)
    const def = zlib.createDeflateRaw({ level: 4, highWaterMark: 128 * 1024 });
    const outChunks = [];
    let outLen = 0;
    let needDrain = false;
    let streamErr = null;
    const done = new Promise((resolve, reject) => {
      def.on('data', (c) => {
        outChunks.push(new Uint8Array(c.buffer, c.byteOffset, c.byteLength));
        outLen += c.byteLength;
      });
      def.on('end', resolve);
      def.on('error', (e) => {
        streamErr = e;
        reject(e);
      });
    });
    const waitDrain = () =>
      new Promise((resolve, reject) => {
        if (streamErr) return reject(streamErr);
        const onDrain = () => { cleanup(); resolve(); };
        const onErr = (e) => { cleanup(); reject(e); };
        const onClose = () => { cleanup(); resolve(); };
        const cleanup = () => {
          def.off('drain', onDrain);
          def.off('error', onErr);
          def.off('close', onClose);
        };
        def.once('drain', onDrain);
        def.once('error', onErr);
        def.once('close', onClose);
      });

    return {
      push(view) {
        if (streamErr) throw streamErr;
        // Single copy from WASM linear memory straight into zlib Writable stream (zero plainChunks array!)
        const ok = def.write(Buffer.from(view));
        if (!ok) needDrain = true;
      },
      async drainStep() {
        if (streamErr) throw streamErr;
        if (needDrain) {
          needDrain = false;
          await waitDrain();
        }
      },
      async finish() {
        if (streamErr) throw streamErr;
        def.end();
        await done;
        return { chunks: outChunks, byteLength: outLen };
      },
      abort() {
        def.destroy();
        done.catch(() => {});
        outChunks.length = 0;
      },
    };
  }

  if (typeof CompressionStream === 'function') {
    const cs = new CompressionStream('deflate-raw');
    const writer = cs.writable.getWriter();
    const reader = cs.readable.getReader();
    const outChunks = [];
    let outLen = 0;
    const stepQueue = [];

    const readLoop = (async () => {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        outChunks.push(value);
        outLen += value.byteLength;
      }
    })();

    return {
      push(view) {
        // Bounded <= 512 KiB step queue drained to CompressionStream after every step yield
        stepQueue.push(view.slice());
      },
      async drainStep() {
        for (let i = 0; i < stepQueue.length; i++) {
          const ch = stepQueue[i];
          stepQueue[i] = null;
          await writer.write(ch);
        }
        stepQueue.length = 0;
      },
      async finish() {
        await this.drainStep();
        await writer.close();
        await readLoop;
        return { chunks: outChunks, byteLength: outLen };
      },
      abort() {
        stepQueue.length = 0;
        writer.abort().catch(() => {});
        reader.cancel().catch(() => {});
        readLoop.catch(() => {});
        outChunks.length = 0;
      },
    };
  }

  throw new WtcbWasmError(-104, 'no deflate-raw compressor available');
}

export class WtcbWasmInstance {
  constructor(instance, sinkState, tablesBytes) {
    this.instance = instance;
    this.exports = instance.exports;
    this.memory = instance.exports.memory;
    this._sinkState = sinkState;
    this._sinkState.memory = this.memory;
    const abi = this.exports.wtcb_abi_version();
    if (abi !== 3) {
      throw new WtcbWasmError(-100, `unsupported wtcb-wasm ABI version ${abi} (expected 3)`);
    }
    if (!tablesBytes || tablesBytes.byteLength === 0) {
      throw new WtcbWasmError(-105, 'missing sidecar wtcb_tables.bin.zst');
    }
    this._initTables(tablesBytes);
  }

  _initTables(tablesBytes) {
    const len = tablesBytes.byteLength;
    const ptr = this.exports.wtcb_alloc(len);
    if (ptr === 0) {
      throw new WtcbWasmError(-1, `failed to allocate ${len} bytes for sidecar tables`);
    }
    try {
      new Uint8Array(this.memory.buffer, ptr, len).set(tablesBytes);
      const rc = this.exports.wtcb_init_tables(ptr, len);
      if (rc !== 0) {
        const errPtr = this.exports.wtcb_error_ptr();
        const errLen = this.exports.wtcb_error_len();
        const msg = errLen > 0
          ? textDecoder.decode(new Uint8Array(this.memory.buffer, errPtr, errLen))
          : 'failed to initialize sidecar tables';
        throw new WtcbWasmError(rc, msg);
      }
    } finally {
      this.exports.wtcb_free(ptr, len);
    }
  }

  /** Current linear memory size in bytes. */
  getMemoryBytes() {
    return this.memory.buffer.byteLength;
  }

  /** Explicitly drop cached WASM error/stats buffers. */
  reset() {
    this.exports.wtcb_reset();
  }

  _readStats() {
    const statsPtr = this.exports.wtcb_stats_ptr();
    const view = new DataView(this.memory.buffer, statsPtr, 40);
    const acmiBytes = Number(view.getBigUint64(0, true));
    const outputBytes = Number(view.getBigUint64(8, true));
    const lines = Number(view.getBigUint64(16, true));
    const units = view.getUint32(24, true);
    const weapons = view.getUint32(28, true);
    const frames = view.getUint32(32, true);
    const formatVersion = view.getUint32(36, true);

    const metaPtr = this.exports.wtcb_meta_ptr();
    const metaLen = this.exports.wtcb_meta_len();
    let level = '';
    let sessionId = '';
    let gameVersion = '';
    if (metaLen > 0) {
      const metaStr = textDecoder.decode(new Uint8Array(this.memory.buffer, metaPtr, metaLen));
      const parts = metaStr.split('\0');
      level = parts[0] || '';
      sessionId = parts[1] || '';
      gameVersion = parts[2] || '';
    }

    return {
      acmiBytes,
      outputBytes,
      lines,
      units,
      weapons,
      frames,
      formatVersion,
      level,
      sessionId,
      gameVersion,
    };
  }

  /**
   * Stream-compile a `.wtcb` Uint8Array into `.zip.acmi` (default) or plain UTF-8 `.acmi`.
   *
   * @param {Uint8Array | ArrayBuffer} input
   * @param {object} [options]
   * @param {boolean} [options.zip=true] Wrap streamed ACMI chunks in standard Deflate `.zip.acmi`
   * @param {boolean} [options.customTerrain=false] Project to WT CustomHeightmapList coords + emit `0,Theater=WarThunder.<level>`
   * @param {boolean} [options.customMeshes=false] Emit `Shape=WTCB_<id>.obj` for installed War Thunder 3D mesh pack
   * @param {Record<string, string> | string | Uint8Array | null} [options.nameOverrides=null]
   * @param {boolean} [options.resetAfter=true] Release WASM scratch buffers after completion
   * @returns {Promise<{ bytes: Uint8Array, stats: object, peakMemoryBytes: number, elapsedMs: number }>}
   */
  async compile(input, options = {}) {
    const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
    if (bytes.byteLength === 0) {
      throw new WtcbWasmError(-1, 'empty input buffer');
    }

    const wantZip = options.zip !== false;
    const customTerrain = Boolean(options.customTerrain);
    const customMeshes = Boolean(options.customMeshes);
    const publicMode = Boolean(options.publicMode);
    const resetAfter = options.resetAfter !== false;
    const flags =
      (customTerrain ? FLAG_CUSTOM_TERRAIN : 0) |
      (customMeshes ? FLAG_CUSTOM_MESHES : 0) |
      (publicMode ? FLAG_PUBLIC_MODE : 0);

    const namesBytes = encodeNulNameOverrides(options.nameOverrides ?? null);

    const deflater = wantZip ? await createStreamingDeflater() : null;
    const plainChunks = wantZip ? null : [];
    const inLen = bytes.byteLength;
    let inPtr = this.exports.wtcb_alloc(inLen);
    if (inPtr === 0) {
      deflater?.abort();
      throw new WtcbWasmError(-1, `failed to allocate ${inLen} bytes in WASM`);
    }

    let namesPtr = 0;
    const namesLen = namesBytes ? namesBytes.byteLength : 0;
    const t0 = performance.now();
    let totalPlainBytes = 0;
    let crc = 0;
    let peakMemoryBytes = this.memory.buffer.byteLength;

    this._sinkState.onChunk = (view) => {
      totalPlainBytes += view.byteLength;
      if (deflater) {
        crc = crc32Update(crc, view);
        deflater.push(view);
      } else {
        plainChunks.push(view.slice());
      }
      const curMem = this.memory.buffer.byteLength;
      if (curMem > peakMemoryBytes) peakMemoryBytes = curMem;
    };

    const throwWasmErr = (rc) => {
      const errPtr = this.exports.wtcb_error_ptr();
      const errLen = this.exports.wtcb_error_len();
      const errMsg = errLen > 0
        ? textDecoder.decode(new Uint8Array(this.memory.buffer, errPtr, errLen))
        : 'unknown compilation failure';
      throw new WtcbWasmError(rc, errMsg);
    };

    let stats;
    let ok = false;
    try {
      new Uint8Array(this.memory.buffer, inPtr, inLen).set(bytes);

      if (namesLen > 0) {
        namesPtr = this.exports.wtcb_alloc(namesLen);
        if (namesPtr === 0) {
          throw new WtcbWasmError(-1, `failed to allocate ${namesLen} bytes for names`);
        }
        new Uint8Array(this.memory.buffer, namesPtr, namesLen).set(namesBytes);
      }

      if (deflater && typeof this.exports.wtcb_compile_begin === 'function' && typeof this.exports.wtcb_compile_step === 'function') {
        const rcBegin = this.exports.wtcb_compile_begin(inPtr, inLen, flags, namesPtr, namesLen);
        peakMemoryBytes = Math.max(peakMemoryBytes, this.memory.buffer.byteLength);
        // Input & names buffers are already decoded into ReplayModel; free them immediately!
        this.exports.wtcb_free(inPtr, inLen);
        inPtr = 0;
        if (namesPtr !== 0 && namesLen > 0) {
          this.exports.wtcb_free(namesPtr, namesLen);
          namesPtr = 0;
        }
        if (rcBegin !== 0) throwWasmErr(rcBegin);
        await deflater.drainStep();

        for (;;) {
          const rcStep = this.exports.wtcb_compile_step(STEP_BUDGET_BYTES);
          peakMemoryBytes = Math.max(peakMemoryBytes, this.memory.buffer.byteLength);
          if (rcStep < 0) throwWasmErr(rcStep);
          await deflater.drainStep();
          if (rcStep === 0) break;
        }
      } else {
        const rc = this.exports.wtcb_compile(inPtr, inLen, flags, namesPtr, namesLen);
        peakMemoryBytes = Math.max(peakMemoryBytes, this.memory.buffer.byteLength);
        this.exports.wtcb_free(inPtr, inLen);
        inPtr = 0;
        if (namesPtr !== 0 && namesLen > 0) {
          this.exports.wtcb_free(namesPtr, namesLen);
          namesPtr = 0;
        }
        if (rc !== 0) throwWasmErr(rc);
      }

      stats = this._readStats();
      ok = true;
    } finally {
      this._sinkState.onChunk = null;
      if (inPtr !== 0) {
        this.exports.wtcb_free(inPtr, inLen);
        inPtr = 0;
      }
      if (namesPtr !== 0 && namesLen > 0) {
        this.exports.wtcb_free(namesPtr, namesLen);
        namesPtr = 0;
      }
      if (!ok) {
        deflater?.abort();
        this.exports.wtcb_reset();
      } else if (resetAfter) {
        this.exports.wtcb_reset();
      }
    }

    let out;
    if (deflater) {
      const { chunks: defChunks, byteLength: defLen } = await deflater.finish();
      const entryName = stats.sessionId ? `${stats.sessionId}.txt.acmi` : 'replay.acmi';
      out = buildSingleEntryZip(entryName, defChunks, defLen, totalPlainBytes, crc);
      stats.outputBytes = out.byteLength;
    } else {
      out = new Uint8Array(totalPlainBytes);
      let off = 0;
      for (let i = 0; i < plainChunks.length; i++) {
        out.set(plainChunks[i], off);
        off += plainChunks[i].byteLength;
        plainChunks[i] = null;
      }
      plainChunks.length = 0;
      stats.outputBytes = out.byteLength;
    }

    const elapsedMs = performance.now() - t0;
    peakMemoryBytes = Math.max(peakMemoryBytes, this.memory.buffer.byteLength);

    return {
      bytes: out,
      stats,
      peakMemoryBytes,
      wasmLinearMemoryBytes: peakMemoryBytes,
      jsOutputBytes: out.byteLength,
      elapsedMs,
    };
  }
}

function makeImports() {
  const sinkState = { memory: null, onChunk: null };
  const imports = {
    env: {
      wtcb_emit_chunk(ptr, len) {
        if (!sinkState.onChunk || !sinkState.memory || len === 0) return;
        sinkState.onChunk(new Uint8Array(sinkState.memory.buffer, ptr, len));
      },
      m_sin: Math.sin,
      m_cos: Math.cos,
      m_atan2: Math.atan2,
      m_asin: Math.asin,
      m_acos: Math.acos,
    },
  };
  return { imports, sinkState };
}

async function loadBinaryAsset(source, defaultRelPath) {
  if (source instanceof ArrayBuffer) {
    return new Uint8Array(source);
  }
  if (ArrayBuffer.isView(source)) {
    return new Uint8Array(source.buffer, source.byteOffset, source.byteLength);
  }
  const url = source
    ? source instanceof URL
      ? source
      : new URL(String(source), import.meta.url)
    : new URL(defaultRelPath, import.meta.url);

  if (url.protocol === 'file:' && typeof process !== 'undefined' && process.versions?.node) {
    const { readFile } = await import('node:fs/promises');
    const buf = await readFile(url);
    return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
  }

  const resp = await fetch(url);
  if (!resp.ok) {
    throw new WtcbWasmError(-101, `failed to fetch ${url} (${resp.status} ${resp.statusText})`);
  }
  return new Uint8Array(await resp.arrayBuffer());
}

let defaultPromise = null;

/**
 * Load & instantiate `wtcb_wasm_bg.wasm` + sidecar `wtcb_tables.bin.zst`.
 * Accepts a URL/string, ArrayBuffer/Uint8Array, or WebAssembly.Module.
 * Optional `options.tables` overrides the sidecar tables asset URL or bytes.
 */
export async function initWtcbWasm(source, options = {}) {
  const { imports, sinkState } = makeImports();

  let defaultTablesUrl = new URL('./wtcb_tables.bin.zst', import.meta.url);
  if (typeof source === 'string' || source instanceof URL) {
    try {
      const wasmUrl = source instanceof URL ? source : new URL(String(source), import.meta.url);
      defaultTablesUrl = new URL('./wtcb_tables.bin.zst', wasmUrl);
    } catch {
      // keep module-relative default
    }
  }
  const tablesPromise = loadBinaryAsset(options.tables ?? defaultTablesUrl, './wtcb_tables.bin.zst');

  if (source instanceof WebAssembly.Module) {
    const [inst, tablesBytes] = await Promise.all([
      WebAssembly.instantiate(source, imports),
      tablesPromise,
    ]);
    return new WtcbWasmInstance(inst, sinkState, tablesBytes);
  }

  if (source instanceof ArrayBuffer || ArrayBuffer.isView(source)) {
    const bytes = source instanceof Uint8Array
      ? source
      : new Uint8Array(source.buffer ?? source, source.byteOffset ?? 0, source.byteLength);
    const [{ instance }, tablesBytes] = await Promise.all([
      WebAssembly.instantiate(bytes, imports),
      tablesPromise,
    ]);
    return new WtcbWasmInstance(instance, sinkState, tablesBytes);
  }

  const url = source
    ? source instanceof URL
      ? source
      : new URL(String(source), import.meta.url)
    : new URL('./wtcb_wasm_bg.wasm', import.meta.url);

  if (url.protocol === 'file:' && typeof process !== 'undefined' && process.versions?.node) {
    const { readFile } = await import('node:fs/promises');
    const [buf, tablesBytes] = await Promise.all([readFile(url), tablesPromise]);
    const { instance } = await WebAssembly.instantiate(buf, imports);
    return new WtcbWasmInstance(instance, sinkState, tablesBytes);
  }

  const [resp, tablesBytes] = await Promise.all([fetch(url), tablesPromise]);
  if (!resp.ok) {
    throw new WtcbWasmError(-101, `failed to fetch WASM (${resp.status} ${resp.statusText})`);
  }

  if (typeof WebAssembly.instantiateStreaming === 'function') {
    const ct = resp.headers?.get('content-type') || '';
    if (ct.includes('application/wasm')) {
      const { instance } = await WebAssembly.instantiateStreaming(resp, imports);
      return new WtcbWasmInstance(instance, sinkState, tablesBytes);
    }
  }

  const buf = await resp.arrayBuffer();
  const { instance } = await WebAssembly.instantiate(buf, imports);
  return new WtcbWasmInstance(instance, sinkState, tablesBytes);
}

/** Lazily initialize and reuse a singleton instance in the current realm (window or worker). */
export function getDefaultWtcbWasm(source, options) {
  if (!defaultPromise) {
    defaultPromise = initWtcbWasm(source, options).catch((err) => {
      defaultPromise = null;
      throw err;
    });
  }
  return defaultPromise;
}

export async function compileWtcb(input, options = {}) {
  const inst = await getDefaultWtcbWasm(options.wasmUrl, options);
  return inst.compile(input, options);
}

/**
 * Extract the single `.acmi` payload from a `.zip.acmi` Uint8Array using zero dependencies
 * (Node `node:zlib` or Browser `DecompressionStream('deflate-raw')`).
 */
export async function extractSingleZipEntry(zipBytes) {
  const view = new DataView(zipBytes.buffer, zipBytes.byteOffset, zipBytes.byteLength);
  if (zipBytes.byteLength < 22 || view.getUint32(0, true) !== 0x04034b50) {
    throw new WtcbWasmError(-103, 'invalid ZIP local file header');
  }
  let eocd = -1;
  const start = Math.max(0, zipBytes.byteLength - 65557);
  for (let i = zipBytes.byteLength - 22; i >= start; i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new WtcbWasmError(-103, 'missing ZIP EOCD');
  const cdOff = view.getUint32(eocd + 16, true);
  const method = view.getUint16(cdOff + 10, true);
  const compSize = view.getUint32(cdOff + 20, true);
  const lName = view.getUint16(26, true);
  const lExtra = view.getUint16(28, true);
  const dataOff = 30 + lName + lExtra;
  const comp = zipBytes.subarray(dataOff, dataOff + compSize);
  if (method === 0) return comp.slice();
  if (method !== 8) throw new WtcbWasmError(-103, `unsupported ZIP method ${method}`);

  if (typeof DecompressionStream === 'function') {
    const ds = new DecompressionStream('deflate-raw');
    const writer = ds.writable.getWriter();
    writer.write(comp);
    writer.close();
    const buf = await new Response(ds.readable).arrayBuffer();
    return new Uint8Array(buf);
  }
  const zlib = await getNodeZlib();
  if (zlib) {
    const out = zlib.inflateRawSync(comp);
    return new Uint8Array(out.buffer, out.byteOffset, out.byteLength);
  }
  throw new WtcbWasmError(-103, 'no deflate-raw decompressor available');
}
