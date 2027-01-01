// 陆战, and air battles below 12.0, on a dossier: how many, 科比率, K/D (kd-data.js). Each is a section of its own and shows
// itself only when this pilot has such battles; the rest of the dossier counts the replays of rooms from 12.0 on.
import { WINDOWS, RULE, open, pilot, num, pct, rate, kdText, when } from './kd-data.js?v=ia-2';

const MODES = {
  ground: { id: 'ground', name: '陆战', top: '你是顶', note: '你是顶：全场没人比他权重高。', none: '还没采到过这名飞行员的陆战。' },
  air: { id: 'low', name: '12.0 以下的空战', top: '科比率', note: '和上面的战绩分开算。' },
};

/** env: { mode, onChange(visible), asked() }. asked: the visitor came for this one, so say it when there is nothing.
 *  Returns { host, show(key), hide(), refresh() }, like pilot_official.js. */
export function openKdPilot({ mode, onChange, asked = () => false }) {
  const { id, name, top, note, none } = MODES[mode], host = document.createElement('section');
  host.className = 'panel pd-part po pk';
  host.id = id;
  host.hidden = true;
  host.setAttribute('aria-labelledby', id + '-title');
  let now = '', own = null, known = false, asof = 0, win = 'all';
  const see = on => { if (host.hidden !== on) return; host.hidden = !on; onChange?.(on); };
  const cells = s => [['局数', num(s.n)], ['K/D', kdText(s), !s.kdOK], ['击杀 / 阵亡', s.kdN ? num(s.k) + ' / ' + num(s.d) : '—'], [top, pct(rate(s)), !s.rateOK], ['被拉满', pct(s.gaps[3] / s.n), !s.rateOK]];
  function paint() {
    if (!own) { host.innerHTML = `<div class="pd-section"><h2 id="${id}-title">${name}</h2></div><p class="po-note">${none}</p>`; return; }
    const held = host.contains(document.activeElement), s = own[win];
    host.innerHTML = `<div class="pd-section"><h2 id="${id}-title">${name}${s && !(s.rateOK && s.kdOK) ? ' <small>只有 ' + num(s.games) + ' 局，先当参考</small>' : ''}</h2><div class="pd-switch" role="group" aria-label="时间">${[...WINDOWS].reverse().map(([k, label]) => `<button type="button" data-kd-win="${k}" aria-pressed="${k === win}">${label}</button>`).join('')}</div></div>
      <p class="po-note">${note}${RULE}数据到 ${when(asof)}。</p>${s ? '<dl class="po-totals">' + cells(s).map(([k, v, thin]) => `<div${thin ? ' class="is-thin"' : ''}><dt>${k}</dt><dd>${v}</dd></div>`).join('') + '</dl>' : '<p class="po-note">这段时间没有。</p>'}`;
    if (held) host.querySelector('[aria-pressed="true"]').focus({ preventScroll: true });
  }
  host.addEventListener('click', e => { const k = e.target.closest('[data-kd-win]')?.dataset.kdWin; if (k && k !== win) { win = k; paint(); } });
  const refresh = () => { if (!known) return; const on = Boolean(own) || Boolean(none) && asked(); if (on) paint(); else host.replaceChildren(); see(on); };
  return {
    host, refresh,
    async show(key) {
      now = key;
      known = false;
      const got = await pilot(key).then(all => ({ all }), () => null); // null: not published yet, or no connection: no section
      if (now !== key) return;
      own = got?.all?.[mode] || null;
      known = Boolean(got);
      if (own) asof = (await open()).asof;
      if (known) refresh(); else see(false);
    },
    hide() { now = ''; known = false; see(false); },
  };
}
