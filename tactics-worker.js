/** tactics-worker.js — runs tactics.js off the main thread: one .wtcb in, progress and one result out. */
import { analyzeHere } from './tactics.js?v=2';

self.onmessage = async ({ data }) => {
  try {
    self.postMessage({ res: await analyzeHere(data, { progress: progress => self.postMessage({ progress }) }) });
  } catch (err) {
    self.postMessage({ error: err?.message || String(err) });
  }
};
