// The player list (CoreGuiType.PlayerList) showing each player's leaderstats. Behaviour as Roblox's (its CoreScripts at
// v0.719, mashup-research/ROBLOX_GUI_2026-10-09.md §7): column order (IsPrimary, Priority, first seen; at most 4, 1 on a
// phone), row order, number formatting, team groups, Tab, SetCoreGuiEnabled. The look is Claude Studio's own
// (runtime/uikit.js; not Roblox's): a paper card 12 px in from the top right; a header row of the column names in small
// capitals; 36 px rows, the local player's name in coral; teams as rows tinted with their TeamColor, a stripe of it down
// the left. Ours where Roblox is unknown: the abbreviation format, no status icons or player dropdown.

import { BrickColor } from '../brickcolor.js';
import { UI, injectKit } from './uikit.js';

const L = { pad: 12, rowH: 36, headH: 30, statW: 72, extra: 12, teamH: 28, teamPad: 16, teamAlpha: 0.82, entryBase: 140, entryPerStat: 10, maxStats: 4, maxStatsSmall: 1, namePad: 16, dropDown: 304 };
const HEADER_PX = 11, NAME_PX = 14, FAMILY = UI.font;
const EMPHASIS = UI.accentDark, DEFAULT = UI.ink, MUTED = UI.muted; // row hover: .cs-pl-row in gui.js
const STAT_CLASSES = new Set(['StringValue', 'IntValue', 'BoolValue', 'NumberValue', 'DoubleConstrainedValue', 'IntConstrainedValue']);

const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
// Luau's tostring for numbers ("%.14g"), which decides when a stat is abbreviated.
const luauNum = n => String(+n.toPrecision(14));

// FormatStatString.lua: nil is "-", a number of 7+ characters is abbreviated
// (truncating), other numbers get thousands separators, anything else tostring.
export function formatStat(v) {
  if (v === undefined || v === null) return '-';
  if (typeof v === 'number') {
    if (luauNum(v).length >= 7 && Math.abs(v) >= 1000) return abbreviate(v);
    return v.toLocaleString('en-US', { maximumFractionDigits: 14 });
  }
  return String(v);
}
// Ours: three significant digits, truncated, with K/M/B/T.
function abbreviate(v) {
  const units = [[1e12, 'T'], [1e9, 'B'], [1e6, 'M'], [1e3, 'K']];
  const [u, s] = units.find(([u]) => Math.abs(v) >= u);
  const q = Math.abs(v) / u, dp = Math.max(0, 3 - String(Math.floor(q)).length), f = 10 ** dp;
  return (v < 0 ? '-' : '') + String(Math.floor(q * f + 1e-9) / f) + s;
}

// PlayerSorting.keyCmp: rows by the first column, highest first; ties and
// equal stats by upper-cased display name; players without the stat last;
// mixed types compare as strings.
export function keyCmp(a, b) {
  let l = a.stat, r = b.stat;
  if (l === r) return a.name < b.name;
  if (l === undefined) return false;
  if (r === undefined) return true;
  if (typeof l !== typeof r) { l = String(l); r = String(r); }
  if (l === r) return a.name < b.name;
  return l > r;
}

export class PlayerList {
  constructor(dm, players, root, onChange) {
    this.dm = dm; this.players = players;
    this.addIds = new Map(); this.nextId = 0; // stat name -> first-seen order (Roblox's addId)
    this.setVisible = true;                   // the Tab toggle (desktop)
    this.el = document.createElement('div');
    injectKit();
    this.el.className = 'cs-ui cs-ui-card';
    Object.assign(this.el.style, { position: 'absolute', top: L.pad + 'px', right: L.pad + 'px', zIndex: '1000', pointerEvents: 'auto', fontFamily: FAMILY, overflow: 'hidden', display: 'none', userSelect: 'none' });
    // Input on the panel stays on the panel, as CoreGui sinks it.
    for (const t of ['pointerdown', 'pointerup', 'touchstart', 'touchmove', 'touchend', 'wheel']) this.el.addEventListener(t, ev => ev.stopPropagation(), { passive: true });
    root.appendChild(this.el);
    addEventListener('keydown', e => { if (e.code === 'Tab' && !e.repeat) { e.preventDefault(); this.setVisible = !this.setVisible; onChange(); } });
  }

  // The columns: every stat any player has, IsPrimary first, then Priority
  // (higher first), then the order they first appeared, at most 4 (1 on phones).
  gameStats(list, small) {
    const stats = new Map();
    for (const p of list) for (const v of this.leaderstats(p)) {
      const name = v.props.Name;
      if (!this.addIds.has(name)) this.addIds.set(name, this.nextId++);
      if (stats.has(name)) continue;
      const prim = v.children.find(c => c.props.Name === 'IsPrimary' && c.ClassName === 'BoolValue');
      const pri = v.children.find(c => c.props.Name === 'Priority' && isNumberValue(c));
      stats.set(name, { name, isPrimary: !!(prim && prim.props.Value), priority: pri ? +pri.props.Value || 0 : 0, addId: this.addIds.get(name) });
    }
    const sorted = [...stats.values()].sort((a, b) => a.isPrimary !== b.isPrimary ? (a.isPrimary ? -1 : 1) : a.priority !== b.priority ? b.priority - a.priority : a.addId - b.addId);
    return sorted.slice(0, small ? L.maxStatsSmall : L.maxStats);
  }
  leaderstats(p) {
    const f = p.children.find(c => c.props.Name === 'leaderstats');
    return f ? f.children.filter(c => STAT_CLASSES.has(c.ClassName)) : [];
  }
  statOf(p, name) { const v = this.leaderstats(p).find(c => c.props.Name === name); return v ? v.props.Value : undefined; }

  update(W, H, small, enabled) {
    const svc = this.players.service;
    const list = svc ? svc.children.filter(c => c.ClassName === 'Player') : [];
    if (!enabled || !this.setVisible || !list.length) { this.el.style.display = 'none'; this.state = null; return; }
    const cols = this.gameStats(list, small), n = cols.length;
    // Rows: PlayerKeys (name upper-cased, stat as a number where it reads as one).
    const key = p => {
      let stat = n ? this.statOf(p, cols[0].name) : undefined;
      if (typeof stat === 'boolean') stat = String(stat);
      if (typeof stat === 'string' && stat.trim() !== '' && !isNaN(+stat)) stat = +stat;
      return { name: (p.props.DisplayName || p.props.Name).toUpperCase(), stat };
    };
    const keys = new Map(list.map(p => [p, key(p)]));
    const rows = [...list].sort((a, b) => keyCmp(keys.get(a), keys.get(b)) ? -1 : keyCmp(keys.get(b), keys.get(a)) ? 1 : 0);
    // Width (PlayerListApp): stat columns + 16, plus the name column, which
    // shrinks if the screen can't fit it beside the (desktop) dropdown space.
    let entry = L.entryBase + Math.min(4, n) * L.entryPerStat;
    const used = n * L.statW + L.extra + L.pad * 2 + (small ? 0 : L.dropDown);
    if (W - used < entry) entry = Math.max(0, W - used);
    const width = n * L.statW + L.extra + entry;
    const local = this.players.player;
    const cell = (w, txt, align, color, weight, px, pad) => `<div style="flex:none;width:${w}px;box-sizing:border-box;${pad ? `padding-left:${pad}px;` : ''}text-align:${align};color:${color};font-weight:${weight};font-size:${px}px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(txt)}</div>`;
    let h = '';
    if (n) {
      h += `<div data-pl="title" style="height:${L.headH}px;display:flex;align-items:center;border-bottom:1px solid ${UI.line};letter-spacing:0.06em;text-transform:uppercase">` +
        cell(entry, 'Players', 'left', MUTED, 600, HEADER_PX, L.namePad) + cols.map(c => cell(L.statW, c.name, 'center', MUTED, 600, HEADER_PX)).join('') + '</div>';
    }
    h += `<div style="max-height:${Math.max(0, Math.floor(H / 2) - (n ? L.headH : 0))}px;overflow-y:auto;scrollbar-width:thin">`;
    // Teams (TeamListContainer, TeamListView, TeamEntryView at v0.719): each Team in the Teams service, in its order (OURS:
    // Roblox's LeaderboardStore, which orders them, isn't published), as a 24 px row in its TeamColor at 0.5
    // transparency across the panel, its name white (CaptionHeader) 15 px in, its players' stats summed in the columns
    // (OURS); its players under it in row order, a 1 px Divider (white at 0.8 transparency) between two. Players on no
    // team go under "Neutral" (White), shown only when a team exists and someone is on it; with no teams, no team row.
    const teamSvc = this.dm.services.Teams, teams = teamSvc ? teamSvc.children.filter(c => c.ClassName === 'Team') : [];
    const teamOf = p => !p.props.Neutral && p.props.Team && teams.includes(p.props.Team) ? p.props.Team : null;
    const groups = teams.length
      ? [...teams.map(tm => ({ name: tm.props.Name, color: tm.props.TeamColor || NEUTRAL, players: rows.filter(p => teamOf(p) === tm), team: true })), { name: 'Neutral', color: NEUTRAL, players: rows.filter(p => !teamOf(p)), team: false }].filter(g => g.team || g.players.length)
      : [{ name: null, players: rows }];
    const sum = (ps, name) => { let t, any = false; for (const p of ps) { const v = +this.statOf(p, name); if (this.statOf(p, name) !== undefined && Number.isFinite(v)) { t = (t || 0) + v; any = true; } } return any ? t : undefined; };
    const nameW = Math.max(0, entry - L.namePad);
    for (const g of groups) {
      if (g.name !== null) {
        const rgb = `${Math.round(g.color.r * 255)},${Math.round(g.color.g * 255)},${Math.round(g.color.b * 255)}`;
        h += `<div data-pl="team" data-name="${esc(g.name)}" data-color="${rgb}" style="height:${L.teamH}px;display:flex;align-items:center;background:rgba(${rgb},${(1 - L.teamAlpha).toFixed(2)});box-shadow:inset 4px 0 0 rgb(${rgb})">` +
          cell(entry, g.name, 'left', UI.ink, 600, 13, L.teamPad) + cols.map(c => cell(L.statW, formatStat(sum(g.players, c.name)), 'center', UI.ink, 600, 13)).join('') +
          `<div style="flex:none;width:${L.extra}px"></div></div>`;
      }
      g.players.forEach((p, i) => {
        const me = p === local, color = me ? EMPHASIS : DEFAULT, weight = me ? 600 : 400;
        if (i > 0) h += `<div data-pl="divider" style="height:1px;background:${UI.line}"></div>`;
        h += `<div data-pl="row" data-name="${esc(p.props.Name)}" class="cs-pl-row" style="height:${L.rowH}px;display:flex;align-items:center">` +
          `<div style="flex:none;width:${entry}px;padding-left:${L.namePad}px;box-sizing:border-box;display:flex">` +
          cell(nameW, p.props.DisplayName || p.props.Name, 'left', color, weight, NAME_PX) + '</div>' +
          cols.map(c => cell(L.statW, formatStat(this.statOf(p, c.name)), 'center', color, me ? 600 : 500, NAME_PX)).join('') +
          `<div style="flex:none;width:${L.extra}px"></div></div>`;
      });
    }
    h += `</div>`;
    if (h !== this.html) { this.el.innerHTML = h; this.html = h; }
    Object.assign(this.el.style, { display: 'block', width: width + 'px' });
    this.state = { width, entry, columns: cols.map(c => c.name), rows: rows.map(p => [p.props.Name, ...cols.map(c => formatStat(this.statOf(p, c.name)))]),
      teams: groups.filter(g => g.name !== null).map(g => ({ name: g.name, players: g.players.map(p => p.props.Name), stats: cols.map(c => formatStat(sum(g.players, c.name))) })) };
  }
}
const isNumberValue = c => c.ClassName === 'NumberValue' || c.ClassName === 'IntValue';
const NEUTRAL = BrickColor.byName('White'); // LayoutValues.NeutralTeamColor, NeutralTeamName "Neutral"
