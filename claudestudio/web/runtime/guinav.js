// Gamepad GUI navigation (classes/GuiService.yaml SelectedObject, AutoSelectGuiEnabled, GuiNavigationEnabled;
// GuiObject.yaml Selectable, SelectionOrder, NextSelection*, SelectionGained / SelectionLost; GuiBase2d.yaml
// SelectionGroup, SelectionBehavior*), driven by the active gamepad (runtime/input.js onPadButton, onPadStick):
// - GuiService.SelectedObject is what's selected; setting it (a script, or navigation) fires SelectionLost on the old
//   one and SelectionGained(direction) on the new; it goes back to nil when its object is hidden, destroyed or leaves
//   the screen ("may reset to nil if the object is off screen");
// - ButtonSelect: with nothing selected and AutoSelectGuiEnabled, the first selectable shown object (lowest
//   SelectionOrder, then tree order) is selected; with something selected, nothing is. ButtonB lets go of it too;
// - DPad, or Thumbstick1 past half way (again every 0.25 s while held: OURS), moves the selection: to the object's
//   NextSelection* when set (and Selectable), else to the nearest selectable object that way, inside its
//   SelectionGroup first; out of the group unless that way's SelectionBehavior is Stop (OURS: the docs say an empty
//   NextSelection "will not change the selected GUI", but Roblox's navigation finds the nearest one; UNSURE);
// - ButtonA on a selected button: MouseButton1Down, MouseButton1Up, MouseButton1Click, Activated; on a TextBox: focus;
// - while something is selected the pad's movement, jump and those buttons go to the GUI, not the character.
// The selection's mark is our own look (runtime/uikit.js: a coral ring with a paper edge), not Roblox's; OURS:
// SelectionImageObject (the object's, or PlayerGui's) isn't drawn in its place yet.
import { UI, injectKit } from './uikit.js';
import { EnumItem, ENUMS, isA } from '../datamodel.js';

const INSET = 58, REPEAT = 0.25;
const DIRS = { Up: [0, -1], Down: [0, 1], Left: [-1, 0], Right: [1, 0] };

export class GuiNavigator {
  constructor(dm, root) {
    this.dm = dm;
    injectKit();
    const el = this.el = document.createElement('div');
    el.id = 'cs-gui-selection';
    Object.assign(el.style, { position: 'absolute', display: 'none', pointerEvents: 'none', zIndex: '1100', borderRadius: '10px', boxShadow: `0 0 0 2px ${UI.paperSolid}, 0 0 0 5px ${UI.accent}, 0 0 14px 4px rgba(227, 107, 69, 0.45)` });
    root.appendChild(el);
    this.was = null; this.dir = 'None'; this.stickAt = -1; this.stickDir = null;
    dm.watch((inst, key) => { if (key === 'SelectedObject' && inst.ClassName === 'GuiService') this.changed(); });
  }
  svc() { return this.dm.service('GuiService'); }
  selected() { const s = this.svc().props.SelectedObject; return s && !s.destroyed ? s : null; }
  // SelectedObject changed: SelectionLost on the old one, SelectionGained on the new.
  changed() {
    const now = this.selected(), was = this.was;
    if (now === was) return;
    this.was = now;
    if (was && !was.destroyed) this.dm.fire(was, 'SelectionLost', []);
    if (now) this.dm.fire(now, 'SelectionGained', [new EnumItem('GuiNavigationDirection', this.dir, ENUMS.GuiNavigationDirection[this.dir])]);
    this.dir = 'None';
  }
  select(inst, dir = 'None') { this.dir = dir; this.dm.set(this.svc(), 'SelectedObject', inst); }

  // Shown on screen: in an enabled ScreenGui of the player's PlayerGui, it and every GuiObject above it Visible, and
  // with a size on screen.
  shown(i) {
    const pl = this.dm.service('Players').props.LocalPlayer, pg = pl && pl.children.find(c => c.ClassName === 'PlayerGui');
    if (!pg || !i || i.destroyed || !isA(i.ClassName, 'GuiObject')) return false;
    for (let p = i; p; p = p.parent) {
      if (p === pg) { const s = i.props.AbsoluteSize; return !!s && s.x > 0 && s.y > 0; }
      if (p.props.Visible === false || (isA(p.ClassName, 'ScreenGui') && p.props.Enabled === false)) return false;
    }
    return false;
  }
  candidates(under = null) {
    const pl = this.dm.service('Players').props.LocalPlayer, pg = pl && pl.children.find(c => c.ClassName === 'PlayerGui'), out = [];
    const walk = i => { for (const c of i.children) { if (c.props.Selectable && this.shown(c)) out.push(c); walk(c); } };
    if (under || pg) walk(under || pg);
    return out;
  }
  // The first to select: lowest SelectionOrder, then the order they come in the tree.
  first(under = null) {
    const list = this.candidates(under);
    return list.map((c, i) => [c, i]).sort((a, b) => (a[0].props.SelectionOrder || 0) - (b[0].props.SelectionOrder || 0) || a[1] - b[1]).map(x => x[0])[0] || null;
  }
  centre(i) { const p = i.props.AbsolutePosition, s = i.props.AbsoluteSize; return [p.x + s.x / 2, p.y + s.y / 2]; }
  // The nearest of `list` from `from` the way `d` goes (ahead of it, the distance ahead plus twice the distance aside: OURS).
  nearest(from, list, d) {
    const [cx, cy] = this.centre(from);
    let best = null, bs = Infinity;
    for (const c of list) {
      if (c === from) continue;
      const [x, y] = this.centre(c), vx = x - cx, vy = y - cy, along = vx * d[0] + vy * d[1], aside = Math.abs(vx * d[1] - vy * d[0]);
      if (along <= 1) continue;
      const s = along + 2 * aside;
      if (s < bs) { bs = s; best = c; }
    }
    return best;
  }
  move(dirName) {
    const cur = this.selected(), d = DIRS[dirName];
    if (!cur || !d) return;
    const set = cur.props['NextSelection' + dirName];
    if (set) { if (set.props && set.props.Selectable && this.shown(set)) this.select(set, dirName); return; }
    // Inside its SelectionGroup first; out of it unless that way's behaviour is Stop.
    let group = null; for (let p = cur.parent; p; p = p.parent) if (p.props && p.props.SelectionGroup) { group = p; break; }
    let next = group ? this.nearest(cur, this.candidates(group), d) : null;
    const b = group && group.props['SelectionBehavior' + dirName], stop = !!b && (b.name || b) === 'Stop';
    if (!next && !stop) next = this.nearest(cur, this.candidates(), d);
    if (next) this.select(next, dirName);
  }
  // A pad button (the active pad's); true when the GUI took it.
  press(kc, down) {
    const S = this.svc().props, cur = this.selected();
    if (!S.GuiNavigationEnabled) return false;
    if (kc === 'ButtonSelect') { if (down) { if (cur) this.select(null); else if (S.AutoSelectGuiEnabled) { const f = this.first(); if (f) this.select(f); } } return true; }
    if (!cur) return false;
    if (kc === 'ButtonB') { if (down) this.select(null); return true; }
    if (kc === 'DPadUp' || kc === 'DPadDown' || kc === 'DPadLeft' || kc === 'DPadRight') { if (down) this.move(kc.slice(4)); return true; }
    if (kc === 'ButtonA') {
      if (isA(cur.ClassName, 'GuiButton') && cur.props.Interactable !== false) {
        if (down) this.dm.fire(cur, 'MouseButton1Down', []);
        else { this.dm.fire(cur, 'MouseButton1Up', []); if (cur.props.Active !== false) { this.dm.fire(cur, 'MouseButton1Click', []); this.dm.fire(cur, 'Activated', []); } }
      } else if (cur.ClassName === 'TextBox' && down) this.dm.focusTextBox(cur);
      return true;
    }
    return false;
  }
  // Thumbstick1 while something is selected: a step past half way, again every 0.25 s held that way.
  stick([x, y], now) {
    if (!this.selected() || !this.svc().props.GuiNavigationEnabled) { this.stickDir = null; return false; }
    const dir = Math.hypot(x, y) < 0.5 ? null : Math.abs(x) > Math.abs(y) ? (x > 0 ? 'Right' : 'Left') : (y > 0 ? 'Up' : 'Down');
    if (!dir) { this.stickDir = null; return true; }
    if (dir !== this.stickDir || now - this.stickAt >= REPEAT) { this.stickDir = dir; this.stickAt = now; this.move(dir); }
    return true;
  }
  // Each frame: the mark over the selected object, or none; a selection hidden or gone lets go.
  update() {
    const cur = this.selected();
    if (cur && !this.shown(cur)) this.select(null);
    const s = this.selected();
    if (!s) { if (this.el.style.display !== 'none') this.el.style.display = 'none'; return; }
    const p = s.props.AbsolutePosition, z = s.props.AbsoluteSize;
    Object.assign(this.el.style, { display: 'block', left: p.x - 4 + 'px', top: p.y + INSET - 4 + 'px', width: z.x + 8 + 'px', height: z.y + 8 + 'px' });
  }
}
