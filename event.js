/* Limited-time events as a data mode (KobeEvents).
   Data: ./data/events/<id>/summary.json written by sync/events_export.py (fields: event, name, counts,
   pilot_count, pilots, aircraft, modes.{rb,sb}, matches). The site shows events inside the existing
   pages: #combat?ev=<id> (rankings) and the pilot dossier ("活动战绩"). event.html only redirects.
   No rendering here — app.js / pilot.js draw with the shared components. */
(function (global) {
  'use strict';

  // Same ids and names as EVENTS in sync/events_export.py. summary.json's `name` wins once loaded.
  const EVENTS = [
    { id: 'nuclear', fallback: 'Nuclear Thunder' },
    { id: 'bullethell', fallback: 'Bullet Hell' },
  ];
  const MODES = [['all', '全部'], ['rb', 'RB'], ['sb', 'SB']];
  const BOARDS = { players: '飞行员榜', aircraft: '机型榜', pvp: '单局榜' };
  const DISABLED_REASON = '活动结算只记录击落、阵亡、得分和机型，没有导弹与对 AI 明细';
  const COLUMNS = {
    players: [['matches', '局数'], ['kills', '击落'], ['deaths', '阵亡'], ['kd', 'K/D'], ['score', '总分'], ['avg', '每局分']],
    aircraft: [['br', 'BR'], ['seats', '出场'], ['kills', '击落'], ['deaths', '阵亡'], ['kd', 'K/D'], ['kr', '每局击落'], ['avg', '每局分']],
    pvp: [['mode', '模式'], ['mission', '地图'], ['duration', '时长'], ['players', '人数'], ['br', '最高 BR'], ['start', '开局时间']],
  };
  const FIRST_COLUMN = { players: '飞行员', aircraft: '机型', pvp: '最佳玩家' };
  const DEFAULT_SORT = { players: 'score', aircraft: 'seats', pvp: 'start' };
  const TEXT_KEYS = new Set(['name', 'mode', 'mission']);

  const ids = new Set(EVENTS.map(e => e.id));
  const pending = new Map();
  const loaded = new Map();

  const isEvent = id => ids.has(String(id || ''));
  const label = id => (loaded.get(id) && loaded.get(id).name) || (EVENTS.find(e => e.id === id) || {}).fallback || String(id || '');
  const peek = id => (loaded.has(id) ? loaded.get(id) : undefined);

  function valid(summary) {
    return summary && typeof summary === 'object' && summary.counts && Number.isFinite(Number(summary.counts.matches)) ? summary : null;
  }

  // Resolves to the summary, or null when the event has no published file yet.
  function load(id) {
    if (!isEvent(id)) return Promise.resolve(null);
    if (loaded.has(id)) return Promise.resolve(loaded.get(id));
    if (!pending.has(id)) {
      pending.set(id, fetch('./data/events/' + id + '/summary.json', { cache: 'no-cache' })
        .then(r => (r.ok ? r.json() : null))
        .then(valid)
        .catch(() => null)
        .then(summary => { loaded.set(id, summary); pending.delete(id); return summary; }));
    }
    return pending.get(id);
  }

  function count(summary, mode) {
    const c = (summary && summary.counts) || {};
    return Number((mode === 'all' ? c.matches : c[mode]) || 0);
  }

  function view(summary, mode) {
    if (!summary) return { pilots: [], aircraft: [], matches: [], pilotCount: 0, count: 0 };
    if (mode === 'rb' || mode === 'sb') {
      const t = (summary.modes || {})[mode] || {};
      return { pilots: t.pilots || [], aircraft: t.aircraft || [], pilotCount: t.pilot_count || 0,
        matches: (summary.matches || []).filter(m => m.mode === mode), count: count(summary, mode) };
    }
    return { pilots: summary.pilots || [], aircraft: summary.aircraft || [], pilotCount: summary.pilot_count || 0,
      matches: summary.matches || [], count: count(summary, 'all') };
  }

  const ratio = (a, b) => (b ? a / b : a);
  const mission = m => String(m || '').replace(/^\[[^\]]*\]\s*/, '');

  function rows(summary, mode, board) {
    const v = view(summary, mode);
    if (board === 'players') {
      return v.pilots.map((p, i) => ({ rank: i + 1, name: p.name, clan: p.clan || '', matches: p.matches, kills: p.kills, deaths: p.deaths,
        kd: ratio(p.kills, p.deaths), score: p.score, avg: p.matches ? p.score / p.matches : 0 }));
    }
    if (board === 'aircraft') {
      return v.aircraft.map(a => ({ name: a.label || a.craft, craft: a.craft, br: Number(a.br) || 0, seats: a.seats, kills: a.kills, deaths: a.deaths,
        kd: ratio(a.kills, a.deaths), kr: a.seats ? a.kills / a.seats : 0, avg: a.seats ? a.score / a.seats : 0 }));
    }
    return v.matches.map(m => ({ name: m.top || '', sid: m.sid, mode: String(m.mode || '').toUpperCase(), mission: mission(m.mission),
      duration: Number(m.duration) || 0, players: m.players || 0, bots: m.bots || 0, br: Number(m.br) || 0, start: m.start || 0 }));
  }

  function filter(list, q) {
    const needle = String(q || '').trim().toLowerCase();
    if (!needle) return list;
    return list.filter(r => [r.name, r.clan, r.craft, r.mission].some(x => x && String(x).toLowerCase().includes(needle)));
  }

  function sort(list, key, direction) {
    const dir = direction === 'asc' ? 1 : -1;
    const text = TEXT_KEYS.has(key);
    return list.slice().sort((a, b) => {
      const x = a[key], y = b[key];
      const c = text ? String(x).localeCompare(String(y), 'zh-CN', { numeric: true }) : (Number(x) || 0) - (Number(y) || 0);
      return c * dir || String(a.name).localeCompare(String(b.name), 'zh-CN');
    });
  }

  // A pilot's event record by in-game nickname. summary.pilots holds only the published top N
  // (pilot_count is the full total), so a miss does not mean the pilot did not take part.
  function pilotRecord(summary, name) {
    if (!summary || !name) return null;
    const all = (summary.pilots || []).findIndex(p => p.name === name);
    if (all < 0) return null;
    const p = summary.pilots[all];
    return { ...p, rank: all + 1, of: summary.pilot_count || summary.pilots.length, kd: ratio(p.kills, p.deaths),
      avg: p.matches ? p.score / p.matches : 0 };
  }

  const KobeEvents = { EVENTS, MODES, BOARDS, COLUMNS, FIRST_COLUMN, DEFAULT_SORT, DISABLED_REASON,
    isEvent, label, peek, load, count, view, rows, filter, sort, pilotRecord };
  global.KobeEvents = KobeEvents;
  if (typeof module === 'object' && module && module.exports) module.exports = KobeEvents;
})(typeof window !== 'undefined' ? window : globalThis);
