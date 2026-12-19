// Background Web Worker for < 40 ms live dynamic BVR + MCM route solving.
import { parseRoutesPack, prepareRouteMap, solveDynamicRoute } from './tactical-planner-core.js';

let routesPack = null;
const wtm2Cache = new Map();

self.onmessage = async (ev) => {
  const { id, type, payload } = ev.data || {};
  try {
    if (type === 'init') {
      const bytes = new Uint8Array(payload.buffer);
      routesPack = parseRoutesPack(bytes);
      wtm2Cache.clear();
      self.postMessage({
        id, ok: true,
        profiles: Object.values(routesPack.header.physics.profiles).map(p => ({
          id: p.id, label: p.label, short_label: p.short_label, br_band: p.br_band,
          radar_name: p.radar_name, radar_gimbal_deg: p.radar_gimbal_deg, tactical_role: p.tactical_role,
        })),
        aces_parsed: routesPack.header.aces?.parsed || 0,
        empirical_matches: routesPack.header.empirical_59k?.matches || 0,
      });
    } else if (type === 'setMap') {
      // The initial view uses this selection. Geometry, priors and WTM2
      // aggregation do not depend on the selected aircraft.
      if (!routesPack) throw Error('物理核尚未初始化');
      const before = performance.now();
      const opt = { scene: 0, team: 1, scope: 3, era: '2.63', br: 'top' };
      const prepared = prepareRouteMap(routesPack, payload.pack, opt);
      wtm2Cache.set(payload.key, { pack: payload.pack, prepared });
      if (wtm2Cache.size > 4) {
        const first = wtm2Cache.keys().next().value;
        wtm2Cache.delete(first);
      }
      self.postMessage({ id, ok: true, prepare_ms: performance.now() - before });
    } else if (type === 'solve') {
      if (!routesPack) throw Error('物理核尚未初始化');
      const cache = payload.pack ? null : wtm2Cache.get(payload.mapKey);
      const pack = payload.pack || cache?.pack;
      if (!pack) throw Error('地图数据未就绪');
      const plan = solveDynamicRoute(routesPack, pack, payload.opt, cache);
      self.postMessage({ id, ok: true, plan });
    }
  } catch (err) {
    self.postMessage({ id, ok: false, error: err?.message || String(err) });
  }
};
