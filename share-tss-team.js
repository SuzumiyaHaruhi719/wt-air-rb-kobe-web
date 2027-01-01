// One more tournament image: a team with its pilots, aircraft and way of flying. The boards are in share-rank.js.
import { W, PAD, INNER, WIDE, nameFace } from './share-sheet.js?v=ia-2';
import { topline, section, footer, method, picture, plate, splitCraft } from './share-views.js?v=ia-2';
import { craftName } from './share-names.js?v=ia-1';
import { craftGrid } from './share-tss-views.js?v=ia-2';

/** What the team image can hold, as in share-tss-views.js. */
export const TEAM_PARTS = [['people', '阵容', 1], ['style', '打法特点', 1], ['crafts', '常用机型', 1], ['maps', '地图', 1], ['last', '最近几局', 1]];

const RIGHT = W - PAD;
const short = id => splitCraft(craftName(id))[0];

function title(s, y, name, line) {
  s.text(name, PAD - 2, y + 66, { size: 68, min: 36, weight: 700, face: nameFace(name), max: INNER });
  s.text(line, PAD, y + 112, { size: 24, min: 19, color: s.t.body, max: INNER });
  return y + 146;
}

/** A sentence on the left, the accent block with one name or figure on the right. */
function lead(s, d, y, { say, label, value, lines, img }) {
  const h = 300, x = 420, tx = x + 110, { on } = s.t;
  plate(s, x, y, h, d.seed);
  s.text(label, tx - 40, y + 54, { size: 26, weight: 600, color: on });
  s.text(value, tx - 26, y + 130, { size: 76, min: 36, weight: 700, face: nameFace(value), color: on, max: RIGHT - tx + 30 });
  if (img) { const [w, ih] = s.fit(img, 330, 165, 1.7); s.image(img, W - 20 - w, y + 134 + (165 - ih) / 2, w, ih); }
  lines.filter(Boolean).forEach((t, i) => s.text(t, tx + 26 + i * 12, y + 180 + i * 36, { size: 24, min: 19, weight: 500, color: on, max: img ? W - 372 - tx : RIGHT - tx - 40 }));
  const o = { size: 40, lh: 1.36, weight: 700, lines: 5, balance: true }, dry = Object.create(s, { op: { value() {} }, words: { value: [] } }), last = dry.para(say, 0, 0, 370, o);
  s.para(say, PAD, y + (h - last) / 2 + 14, 370, { ...o, color: s.t.text });
  return y + h;
}

export const team = d => s => {
  const { r, info } = d;
  topline(s, d, d.solo ? '选手战绩' : '队伍战绩');
  let y = title(s, 116, d.name, d.meta) + 16;
  y = lead(s, d, y, d.lead);
  const cells = d.cells, cw = INNER / cells.length;
  s.rect(PAD, y + 32, INNER, 130, s.t.surface);
  cells.forEach(([label, v], i) => {
    if (i) s.hair(PAD + cw * i, y + 54, PAD + cw * i, y + 140, s.t.edge, 2);
    s.text(label, PAD + cw * i + 22, y + 72, { size: 22, color: s.t.body });
    s.text(v, PAD + cw * i + 21, y + 130, { size: 46, min: 28, weight: 700, face: WIDE, max: cw - 36 });
  });
  y += 162;

  if (!d.solo && d.on('people')) {
    y = section(s, y + 44, '阵容', '条越长，出战越多');
    for (const p of d.people) {
      picture(s, d.art.unit.get(p.craft[0]), PAD, y, 168, 84);
      const w = s.text(d.pilot(p), PAD + 186, y + 36, { size: 28, min: 20, weight: 700, face: nameFace(d.pilot(p)), max: p.core ? 360 : 300 });
      if (!p.core) s.text('替补', PAD + 186 + w + 14, y + 35, { size: 20, color: s.t.muted });
      s.text(p.craft.slice(0, 2).map(short).join('、') || '—', PAD + 186, y + 68, { size: 20, color: s.t.body, max: 330 });
      s.rect(614, y + 20, 150, 14, s.t.line);
      s.rect(614, y + 20, Math.max(3, 150 * p.n / r.games), 14, p.core ? s.t.plate : s.t.muted);
      s.text(p.n + ' / ' + r.games + ' 局', 614, y + 64, { size: 21, color: s.t.body });
      [['打下', p.k], ['被打下', p.d]].forEach(([label, v], i) => {
        const x = RIGHT - 104 * (1 - i);
        s.text(label, x, y + 30, { size: 20, color: s.t.muted, align: 'right' });
        s.text(String(v), x, y + 66, { size: 28, weight: 700, face: WIDE, align: 'right' });
      });
      y += 98;
    }
  }

  if (info.ref && d.on('style')) {
    y = section(s, y + 36, '打法特点', info.gauges.length ? '中线是所有队的平均' : '');
    if (!info.gauges.length) { s.text(info.need, PAD, y + 26, { size: 23, color: s.t.body, max: INNER }); y += 44; }
    for (const g of info.gauges) {
      const x0 = 400, w = 330, at = v => x0 + w * Math.min(1, Math.max(0, 0.5 + (v - g.ax.mean) / g.ax.sd / 6)), ink = g.sure ? s.t.mark : s.t.muted, mid = y + 28;
      s.text(g.ax.name, PAD, mid + 9, { size: 25, weight: 500, max: 180 });
      s.text(info.show(g.ax, g.mean), 376, mid + 9, { size: 25, weight: 700, align: 'right', max: 150, min: 19 });
      s.rect(x0, mid - 3, w, 6, s.t.line);
      s.hair(x0 + w / 2, mid - 15, x0 + w / 2, mid + 15, s.t.edge, 3);
      s.rect(Math.min(at(g.mean), x0 + w / 2), mid - 3, Math.abs(at(g.mean) - x0 - w / 2), 6, ink);
      s.disc(at(g.mean), mid, 10, ink, s.t.bg, 3);
      s.text(g.sure ? info.trait(g) : '差不多', RIGHT, mid + 9, { size: 24, weight: g.sure ? 700 : 400, color: g.sure ? s.t.text : s.t.muted, align: 'right', max: 250 });
      y += 60;
    }
  }

  if (d.crafts.length && d.on('crafts')) y = craftGrid(s, d, section(s, y + 36, '常用机型', '按出战次数'));

  if (d.maps.length && d.on('maps')) {
    y = section(s, y + 32, '打过的地图', '绿色赢，红色输');
    const most = d.maps[0].n;
    for (const m of d.maps) {
      const w = 420 * m.n / most;
      s.text(m.name, PAD, y + 30, { size: 25, weight: 500, max: 300, min: 19 });
      s.rect(380, y + 12, w, 20, s.t.edge);
      s.rect(380, y + 12, w * m.w / m.n, 20, s.t.pos);
      s.rect(380 + w * (m.n - m.l) / m.n, y + 12, w * m.l / m.n, 20, s.t.neg);
      s.text(m.w + ' 胜 ' + m.l + ' 负' + (m.n - m.w - m.l ? ' ' + (m.n - m.w - m.l) + ' 平' : ''), RIGHT, y + 30, { size: 23, color: s.t.body, align: 'right' });
      y += 52;
    }
  }

  if (d.last.length && d.on('last')) {
    y = section(s, y + 32, '最近 ' + d.last.length + ' 局');
    for (const g of d.last) {
      const tone = { 胜: s.t.pos, 负: s.t.neg, 平: s.t.muted }[g.res];
      s.rect(PAD, y + 6, 36, 36, tone);
      s.text(g.res, PAD + 18, y + 33, { size: 22, weight: 700, color: s.t.bg, align: 'center' });
      s.text('对 ' + g.foe, PAD + 54, y + 34, { size: 25, weight: 600, max: 290 });
      s.text(g.map, 420, y + 33, { size: 22, color: s.t.body, max: 170 });
      s.text(g.event, 600, y + 33, { size: 22, color: s.t.body, max: 300 });
      s.text(g.day, RIGHT, y + 33, { size: 22, color: s.t.muted, align: 'right' });
      y += 54;
    }
  }
  const how = d.on('style') ? d.how : [];
  if (how.length) y = method(s, y, how);
  return footer(s, d, y - (how.length ? 40 : 10));
};
