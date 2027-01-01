/**
 * wtcb_worker.js — Off-main-thread Web Worker for `.wtcb -> .zip.acmi` compilation.
 * Transfers ArrayBuffers zero-copy between main thread and worker.
 */

import { initWtcbWasm } from './wtcb_wasm.js';

let wasmPromise = null;

function ensureWasm(wasmUrl) {
  if (!wasmPromise) {
    wasmPromise = initWtcbWasm(wasmUrl || new URL('./wtcb_wasm_bg.wasm', import.meta.url)).catch(
      (err) => {
        wasmPromise = null;
        throw err;
      },
    );
  }
  return wasmPromise;
}

let jobChain = Promise.resolve();

async function handleMessage(event) {
  const msg = event.data || {};
  const id = msg.id;

  try {
    if (msg.type === 'init') {
      const inst = await ensureWasm(msg.wasmUrl);
      self.postMessage({
        id,
        ok: true,
        memoryBytes: inst.getMemoryBytes(),
      });
      return;
    }

    if (msg.type === 'compile') {
      const inst = await ensureWasm(msg.wasmUrl);
      const input = msg.buffer instanceof ArrayBuffer
        ? new Uint8Array(msg.buffer)
        : new Uint8Array(msg.bytes);

      const result = await inst.compile(input, {
        zip: msg.zip !== false,
        customTerrain: Boolean(msg.customTerrain),
        customMeshes: Boolean(msg.customMeshes),
        publicMode: Boolean(msg.publicMode),
        nameOverrides: msg.nameOverrides ?? null,
        resetAfter: true,
      });

      const outBuf = result.bytes.buffer;
      self.postMessage(
        {
          id,
          ok: true,
          buffer: outBuf,
          stats: result.stats,
          peakMemoryBytes: result.peakMemoryBytes,
          wasmLinearMemoryBytes: result.wasmLinearMemoryBytes,
          jsOutputBytes: result.jsOutputBytes,
          memoryBytes: inst.getMemoryBytes(),
          elapsedMs: result.elapsedMs,
        },
        [outBuf],
      );
      return;
    }

    if (msg.type === 'reset') {
      if (wasmPromise) {
        const inst = await wasmPromise;
        inst.reset();
      }
      self.postMessage({ id, ok: true });
      return;
    }

    self.postMessage({ id, ok: false, code: -102, error: `unknown message type: ${msg.type}` });
  } catch (err) {
    self.postMessage({
      id,
      ok: false,
      code: typeof err?.code === 'number' ? err.code : -1,
      error: err?.message || String(err),
    });
  }
}

self.addEventListener('message', (event) => {
  jobChain = jobChain.then(() => handleMessage(event)).catch(() => {});
});
