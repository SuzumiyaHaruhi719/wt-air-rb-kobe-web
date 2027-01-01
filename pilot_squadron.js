// 联队战 on a dossier: one pilot's squadron battles, read from the same files as squadron.html (squadron-data.js).
// The section shows itself only when this pilot has battles there; without the data it stays out of the page.
import { openData, choose, seasonName, bracketName, unitNames, unit, esc, int, pct, two, value } from './squadron-data.js?v=ia-7';

/** env: { art, onChange(visible) }. Returns { host, show(key), hide() }, like pilot_official.js. */
export function openSquadron({ art, onChange, data = openData('clan') }) {
  const host = document.createElement('section');
  host.className = 'panel pd-part po';
  host.id = 'squadron';
  host.hidden = true;
  host.setAttribute('aria-labelledby', 'squadron-title');
  let now = '', none = false;
  const published = async () => (await globalThis.KobeSiteChrome?.hasSquadron?.()) !== false;
  const see = on => { if (host.hidden !== on) return; host.hidden = !on; onChange?.(on); };
  /** This pilot in the newest bracket they played; battles of different caps are never added up. */
  async function latest(key) {
    const root = await data.open();
    if (!root.seasons) return { p: await data.pilot(key), set: null };
    for (const [i, season] of root.seasons.entries()) for (const period of season.periods) {
      const id = root.seasons.length - 1 - i, part = await data.file(choose(root, String(id), String(period.br)).file), shard = part.lookup[String(key)[0]], p = shard && (await data.file(shard))[key];
      if (p) return { p, set: { season: i ? String(id) : '', br: period === season.periods[0] ? '' : String(period.br), name: seasonName(root, id) + bracketName(period.br) } };
    }
    return { p: null };
  }
  function paint(p, set) {
    const at = set ? (set.season ? '&season=' + set.season : '') + (set.br ? '&br=' + set.br : '') : '';
    const page = './squadron.html?view=pilots' + at + '&key=' + encodeURIComponent(p.player_key), cells = [['局数', int(p.games)], ['胜率', pct(p.wr)], ['每局击毁', two(value(p, 'kpg'))], ['每局阵亡', two(value(p, 'dpg'))], ['总击毁', int(p.kills)], ['占点', int(p.captures)]];
    host.innerHTML = '<div class="pd-section"><h2 id="squadron-title">联队战</h2><a href="' + esc(page) + '">看全部 ' + int(p.games) + ' 局</a></div><p class="po-note">' + (set ? esc(set.name) + '。' : '') + '坦克、飞机都算，和空战战绩分开。</p>' +
      '<dl class="po-totals">' + cells.map(([k, v]) => '<div><dt>' + k + '</dt><dd>' + v + '</dd></div>').join('') + '</dl>' +
      '<ul class="ps-units" aria-label="常用载具">' + p.vehicles.slice(0, 5).map(v => '<li class="po-unit">' + (art?.html('unit', v.id) || '') + '<span>' + esc(unit(v.id).name) + ' <small>' + int(v.games) + ' 局</small></span></li>').join('') + '</ul>';
  }
  return {
    host,
    /** This pilot's squadron record, or null. For a link to somebody the air directory does not know. */
    find: async key => { try { if (!(await published())) return null; return (await latest(key)).p; } catch { return null; } },
    async show(key) {
      now = key;
      if (none || !(await published())) return;
      try { await data.open(); } catch { none = true; see(false); return; } // not published yet, or no connection: no section
      try {
        const [{ p, set }] = await Promise.all([latest(key), unitNames()]);
        if (now !== key) return;
        if (p) paint(p, set);
        see(!!p);
      } catch { if (now === key) see(false); }
    },
    hide() { now = ''; see(false); },
  };
}
