// Copied from kv-art by web/tools/sync_userskin.mjs. Change it there, then run the script again.
import { Buffer } from './skin-buf.js?v=skin-2';
// Match the camera, the lean, the loadout and the propeller phase to the official 512 x 256 picture.
export const W = 512, H = 256;
/** Official RGBA pixels -> 1 aircraft, 0 outside (the shadow counts as outside), 255 undecided. */
export function reference(d) {
  const r = Buffer.alloc(W * H);
  for (let i = 0; i < r.length; i++) { const a = d[i * 4 + 3], m = Math.max(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]); r[i] = a >= 244 ? 1 : a < 8 || m < 14 ? 0 : 255; }
  // Flying boats float on painted water: rows from its surface down say nothing about the aircraft.
  const line = waterline(d);
  if (line) r.fill(255, (line - 3) * W);
  return r;
}
/** First row of the water in the official picture, or 0. */
export function waterline(d) {
  const blue = y => { let n = 0; for (let x = 0; x < W; x++) { const i = (y * W + x) * 4; if (d[i + 3] > 120 && d[i + 2] > d[i] + 45 && d[i + 2] > d[i + 1] + 12) n++; } return n > W * .62; };
  // Water is a deep band; a blue belly is not.
  for (let y = 120; y < H - 20; y++) if (blue(y) && blue(y + 3) && blue(y + 7) && blue(y + 11)) return y;
  return 0;
}
const FREE = ['ox', 'oy', 'dist', 'yaw', 'pitch', 'fov', 'tilt'];
const WIDE = { ox: .06, oy: .06, dist: .06, yaw: 3, pitch: 2.4, fov: .12, tilt: .8 }, FINE = { ox: .012, oy: .012, dist: .012, yaw: .8, pitch: .8, fov: .04, tilt: .3 };
export async function match(br, head, ref) {
  const b = head.bbox, at = [0, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2], size = Math.hypot(b[3] - b[0], b[4] - b[1], b[5] - b[2]);
  const groups = [...new Set(head.draws.map(d => d.group))].filter(g => g !== 'base'), props = head.draws.some(d => d.prop);
  await br.call('target', { ref: ref.toString('base64'), w: W, h: H });
  const show = async off => { await br.call('toggle', off); if (props) await br.call('hideProps', true); };
  const fit = (cam, rounds, steps = FINE) => br.call('fit', { cam, free: FREE, steps, rounds, lean: head.heli ? 3 : 9 });
  const start = async (yaw, pitch, fov, tilt) => {
    const cam = await br.call('frame', { cam: { yaw, pitch, fov, tilt, dist: size * 1.2 / Math.tan(fov * Math.PI / 360) / 2, at, ox: 0, oy: 0 }, aspect: 2 });
    return fit(cam, 4, WIDE);
  };
  const best = list => list.reduce((a, x) => x.score > a.score ? x : a);
  // Official pictures cluster round yaw 29, height 4 and a long lens; jets lean about two degrees more than the bare model.
  await show([]);
  let top = await start(29, 4, 16, 1.4), others = [];
  if (top.score < .955) top = best([top, await start(29, 4, 16, 3), await start(29, 4, 16, 0)]);
  if (top.score < .9) top = best([top, await start(38, 6, 18, 0), await start(22, 2, 14, 0), await start(30, 10, 26, -1.5)]);
  if (top.score < .9) {
    const tries = [];
    for (const yaw of [14, 22, 30, 38, 46, 54]) for (const pitch of [1, 6, 11]) for (const fov of [12, 24]) tries.push(await start(yaw, pitch, fov, 1));
    tries.sort((a, b) => b.score - a.score);
    others = [top];
    for (const t of tries.slice(0, 5)) others.push(await fit(t.cam, 5, WIDE));
    top = best(others);
  }
  let off = [];
  if (groups.length) {
    await show(groups);
    const bare = await fit(top.cam, 3, WIDE);
    if (bare.score > top.score - .0004) { top = bare; off = [...groups]; }
    // Then item by item, always keeping what makes the outline agree better.
    for (const g of groups) { const t = off.includes(g) ? off.filter(x => x !== g) : [...off, g]; await show(t); const f = await fit(top.cam, 1); if (f.score > top.score + .0008) { top = f; off = t; } }
  }
  await show(off);
  let phase = [0, 0];
  const settle = async () => {
    phase = [0, 0];
    if (!props) return;
    await br.call('spin', phase); await br.call('hideProps', true); top = await fit(top.cam, 3); await br.call('hideProps', false);
    for (const set of [...new Set(head.draws.filter(d => d.prop).map(d => d.prop.set))]) {
      let peak = -1, found = 0;
      const turn = async p => { await br.call('spin', set ? [phase[0], p] : [p, phase[1]]); const s = await br.call('score', top.cam); if (s > peak) { peak = s; found = p; } };
      for (let p = 0; p < 180; p += 5) await turn(p);
      for (const s of [2.5, 1.2]) for (const k of [-1, 1]) await turn(found + k * s);
      phase[set] = found;
    }
    await br.call('spin', phase);
  };
  await settle();
  top = await fit(top.cam, 5);
  // Rotor blades fill much of a helicopter's outline: judge every candidate with its blades turned into place.
  if (props && head.heli && top.score < .93 && others.length) {
    let won = { top, phase };
    for (const o of others) { top = o; await settle(); top = await fit(top.cam, 4, WIDE); if (top.score > won.top.score) won = { top, phase }; }
    ({ top, phase } = won); await br.call('spin', phase);
  }
  if (top.score < .975) top = best([top, await fit(top.cam, 6, WIDE)]);
  if (top.score < .93 && !head.heli) for (const yaw of [24, 33, 43]) for (const lean of [-2, 1, 4]) { const f = await start(yaw, 5, 18, lean); if (f.score > top.score) top = await fit(f.cam, 6); }
  const tilt = top.cam.tilt || 0, cam = { ...top.cam };
  delete cam.tilt;
  if (tilt) {
    if (props) await br.call('spin', [0, 0]);
    const { low } = await br.call('lean', tilt);
    cam.at = [cam.at[0], cam.at[1] - low, cam.at[2]];
    if (props) await br.call('spin', phase);
  }
  return { cam, score: top.score, off, phase, tilt };
}
