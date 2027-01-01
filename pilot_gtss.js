// 赛事 on a dossier: one pilot's ground, mixed and naval tournament battles, read from the same files as
// ground-tss.html. Shows only when this pilot has battles there; without the data it stays out of the page.
import { KINDS, PAGE, openData, writeUrl, readUrl } from './ground-tss-data.js?v=ia-7';
import { unitNames, unit, esc, int, pct, two, value } from './squadron-data.js?v=ia-7';

/** env: { art, onChange(visible) }. Returns { host, find(key), show(key), hide() }, like pilot_squadron.js. */
export function openGtss({ art, onChange, data = Object.keys(KINDS).map(k => [k, openData(k)]) }) {
  const host = document.createElement('section');
  host.className = 'panel pd-part po';
  host.id = 'gtss';
  host.hidden = true;
  host.setAttribute('aria-labelledby', 'gtss-title');
  let now = '';
  const published = async () => (await globalThis.KobeSiteChrome?.hasGtss?.()) !== false;
  const see = on => { if (host.hidden !== on) return; host.hidden = !on; onChange?.(on); };
  /** [[kind, pilot]] of the kinds this pilot played; a kind that is not published is left out. */
  const read = async key => (await Promise.all(data.map(async ([kind, d]) => { try { await d.open(); const p = await d.pilot(key); return p && [kind, p]; } catch { return null; } }))).filter(Boolean);
  function paint(list) {
    host.innerHTML = '<div class="pd-section"><h2 id="gtss-title">赛事</h2></div><p class="po-note">坦克、混合、海战 TSS 赛事，和空战战绩分开。</p>' + list.map(([kind, p]) => {
      const page = PAGE + writeUrl({ ...readUrl(''), kind, view: 'pilots', key: p.player_key });
      const cells = [['夺冠', int(p.titles) + ' 次'], ['局数', int(p.games)], ['胜率', pct(p.wr)], ['每局击毁', two(value(p, 'kpg'))], ['每局阵亡', two(value(p, 'dpg'))]];
      return '<div class="pd-section"><h3>' + KINDS[kind].name + '</h3><a href="' + esc(page) + '">看全部 ' + int(p.games) + ' 局</a></div><dl class="po-totals">' + cells.map(([k, v]) => '<div><dt>' + k + '</dt><dd>' + v + '</dd></div>').join('') + '</dl>' +
        '<ul class="ps-units" aria-label="常用载具">' + p.vehicles.slice(0, 5).map(v => '<li class="po-unit">' + (art?.html('unit', v.id) || '') + '<span>' + esc(unit(v.id).name) + ' <small>' + int(v.games) + ' 局</small></span></li>').join('') + '</ul>';
    }).join('');
  }
  return {
    host,
    find: async key => { try { if (!(await published())) return null; return (await read(key))[0]?.[1] || null; } catch { return null; } },
    async show(key) {
      now = key;
      if (!(await published())) return;
      try {
        const [list] = await Promise.all([read(key), unitNames()]);
        if (now !== key) return;
        if (list.length) paint(list);
        see(!!list.length);
      } catch { if (now === key) see(false); }
    },
    hide() { now = ''; see(false); },
  };
}
