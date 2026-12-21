// The Backpack's hotbar (CoreGuiType.Backpack), in Claude Studio's own look (runtime/uikit.js; not Roblox's backpack art):
// - behaviour as Roblox's: one slot per tool (a HopperBin too: chosen, it stays in the Backpack, Active), up to 10 (3 on a touch screen under 1024 wide), only the filled ones shown,
//   centred at the bottom; a new tool (in the Backpack or the character) takes the lowest empty slot and keeps it; one
//   leaving both clears it; a click or tap on a slot, or its number key (1-9, then 0, with a keyboard), equips its tool
//   (the others put away) or puts it away if held; not while typing in a TextBox; SetCoreGuiEnabled(Backpack, false)
//   hides it and its keys (Backspace still drops: runtime/tools.js);
// - the look (OURS): 64 px paper tiles 8 apart, 12 px over the bottom edge; the tool's TextureId as its picture or its
//   Name in Lexend; its number in a small coral disc at the tile's foot corner; the held one lifted 6 px and ringed in
//   coral; its ToolTip in an ink pill over it while hovered.
// - a gamepad's ButtonL1 / ButtonR1 (Roblox's BackpackScript, "RBXHotbarEquip": -1 and +1, acted on 0.06 s later, and
//   both inside that time unequip every tool): the filled slot left or right of the held one (OURS: round the ends; with
//   none held, R1 the first and L1 the last).
// Not here (OURS): the inventory, dragging slots, search, the gamepad's other inventory buttons, and VR. Tools beyond the hotbar's slots have none.
import { UI, injectKit } from './uikit.js';
import { isA } from '../datamodel.js';

const ICON = 64, BUF = 8, FOOT = 12, LIFT = 6, FULL = 10, MINI = 3, WIDTH_CUTOFF = 1024;
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

export class BackpackHotbar {
  constructor(dm, players, root) {
    Object.assign(this, { dm, players });
    injectKit();
    this.imageUrl = id => (/^rbxasset/.test(id) ? null : id); // (as ImageLabels: a file or data URL; Roblox's own ids aren't fetched)
    this.slots = []; // index -> tool (or undefined)
    this.el = document.createElement('div');
    this.el.className = 'cs-hotbar';
    Object.assign(this.el.style, { position: 'absolute', bottom: '0px', left: '50%', zIndex: '1000', pointerEvents: 'none', display: 'none', userSelect: 'none' });
    for (const t of ['pointerdown', 'pointerup', 'touchstart', 'touchmove', 'touchend', 'wheel']) this.el.addEventListener(t, ev => ev.stopPropagation(), { passive: true }); // (CoreGui sinks its input)
    this.el.addEventListener('click', ev => { const s = ev.target.closest('[data-slot]'); if (s) this.select(+s.dataset.slot); });
    this.el.addEventListener('pointerover', ev => { const s = ev.target.closest('[data-slot]'); this.hover = s ? +s.dataset.slot : null; this.tips(); });
    this.el.addEventListener('pointerout', ev => { if (!ev.relatedTarget || !this.el.contains(ev.relatedTarget)) { this.hover = null; this.tips(); } });
    root.appendChild(this.el);
    addEventListener('keydown', e => {
      const typing = document.activeElement && ['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName); // (the chat bar, a TextChannelWindow's)
      if (!this.enabled || e.repeat || this.dm.focusedTextBox || typing) return;
      const m = /^Digit([0-9])$/.exec(e.code);
      if (!m) return;
      const n = +m[1], i = n === 0 ? this.count - 1 : n - 1; // (0 is the last slot, the tenth)
      if (n === 0 && this.count < 10) return;
      if (i < this.count) this.select(i);
    });
  }
  character() { return this.players.hasCharacter ? this.players.model : null; }
  backpack() { const p = this.players.player; return p && p.children.find(c => c.ClassName === 'Backpack'); }
  // The tools the player has: the Backpack's and the character's, in the order they came.
  tools() {
    const ch = this.character(), pack = this.backpack();
    return [...(pack ? pack.children : []), ...(ch ? ch.children : [])].filter(c => isA(c.ClassName, 'Tool') || (c.ClassName === 'HopperBin' && c.parent === pack));
  }
  // Held: a Tool in the character, a HopperBin chosen (Active: it stays in the Backpack).
  held(tool, ch) { return tool.ClassName === 'HopperBin' ? !!tool.props.Active : tool.parent === ch; }
  // ButtonL1 / ButtonR1 pressed on the active pad (runtime/input.js onPadButton); acted on in update, 0.06 s on.
  padButton(kc) {
    if (kc !== 'ButtonL1' && kc !== 'ButtonR1') return false;
    const now = this.dm.clock || 0, other = kc === 'ButtonL1' ? 'ButtonR1' : 'ButtonL1';
    if (this.pending && this.pending.kc === other && now - this.pending.t <= 0.06) { this.pending = null; this.unequipAll(); return true; }
    this.pending = { kc, t: now };
    return true;
  }
  unequipAll() { const ch = this.character(), pl = this.players.player; if (ch) for (const t of ch.children.slice()) if (isA(t.ClassName, 'Tool')) this.dm.setParent(t, this.backpack()); if (pl) this.dm.deselectBins(pl); }
  cycle(dir) {
    const filled = [...this.slots.keys()].filter(i => this.slots[i]);
    if (!filled.length) return;
    const ch = this.character(), cur = filled.findIndex(i => this.held(this.slots[i], ch));
    const next = cur < 0 ? (dir > 0 ? 0 : filled.length - 1) : (cur + dir + filled.length) % filled.length;
    if (next !== cur) this.select(filled[next]);
  }
  select(i) {
    const tool = this.slots[i], ch = this.character();
    if (!tool || !ch) return;
    if (ch.children.some(c => isA(c.ClassName, 'Flag'))) return; // ("A player cannot select other weapons while carrying a flag", nor put it away: Backspace drops it. classes/Flag.yaml)
    if (tool.ClassName === 'HopperBin') { this.dm.selectBin(tool, !tool.props.Active); return; } // (Tools put away by it: DataModel.selectBin)
    const hum = ch.children.find(c => c.ClassName === 'Humanoid');
    if (tool.parent === ch) { for (const t of ch.children.slice()) if (isA(t.ClassName, 'Tool')) this.dm.setParent(t, this.backpack()); } // (UnequipTools)
    else if (tool.parent === this.backpack() && hum) { for (const t of ch.children.slice()) if (isA(t.ClassName, 'Tool')) this.dm.setParent(t, this.backpack()); this.dm.setParent(tool, ch); }
  }
  // Each frame (play.js): a pending L1 / R1 acted on once 0.06 s has passed.
  padTick() { if (this.pending && (this.dm.clock || 0) - this.pending.t >= 0.06 - 1e-9) { const kc = this.pending.kc; this.pending = null; if (this.enabled) this.cycle(kc === 'ButtonL1' ? -1 : 1); } }
  update(W, H, touch, enabled) {
    this.enabled = enabled;
    this.count = touch && W < WIDTH_CUTOFF ? MINI : FULL;
    const have = this.tools(), set = new Set(have);
    for (let i = 0; i < this.slots.length; i++) if (this.slots[i] && !set.has(this.slots[i])) this.slots[i] = undefined; // (left both)
    for (const t of have) if (!this.slots.includes(t)) { const i = [...Array(this.count).keys()].find(k => !this.slots[k]); if (i !== undefined) this.slots[i] = t; }
    this.slots.length = Math.min(this.slots.length, this.count);
    const filled = [...this.slots.keys()].filter(i => this.slots[i]);
    if (!enabled || !filled.length) { this.el.style.display = 'none'; this.state = null; return; }
    const w = BUF + this.count * (ICON + BUF), h = LIFT + ICON + FOOT, ch = this.character(), mid = filled.length / 2 + 0.5;
    const key = JSON.stringify([w, touch, filled.map(i => [i, this.slots[i].props.Name, this.slots[i].props.TextureId, this.slots[i].props.ToolTip, this.held(this.slots[i], ch)])]);
    Object.assign(this.el.style, { display: 'block', width: w + 'px', height: h + 'px', marginLeft: -w / 2 + 'px' });
    if (key === this.state) return;
    this.state = key;
    this.el.innerHTML = filled.map((i, v) => {
      const tool = this.slots[i], P = tool.props, x = w / 2 - ICON / 2 + (ICON + BUF) * (v + 1 - mid), num = i < 9 ? i + 1 : i === this.count - 1 ? 0 : null;
      const img = P.TextureId ? this.imageUrl(P.TextureId) : null, held = this.held(tool, ch);
      return `<div data-slot="${i}"${held ? ' data-held="1"' : ''} class="cs-ui cs-ui-card" style="position:absolute;left:${x}px;top:${held ? 0 : LIFT}px;width:${ICON}px;height:${ICON}px;pointer-events:auto;cursor:pointer;${held ? `box-shadow:inset 0 0 0 3px ${UI.accent},0 8px 18px rgba(227,107,69,0.45)` : ''}">` +
        (img ? `<img src="${esc(img)}" style="position:absolute;left:12%;top:12%;width:76%;height:76%;object-fit:contain;pointer-events:none">` :
          `<div data-name style="position:absolute;inset:4px;display:flex;align-items:center;justify-content:center;text-align:center;font-size:12px;font-weight:500;line-height:1.1;overflow-wrap:anywhere;pointer-events:none">${esc(P.Name)}</div>`) +
        (num !== null && !touch ? `<div data-num style="position:absolute;right:-5px;bottom:-5px;width:20px;height:20px;border-radius:50%;background:${UI.accent};color:#fff;display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:600;line-height:1;pointer-events:none;box-shadow:0 0 0 2px ${UI.paperSolid}">${num}</div>` : '') +
        (P.ToolTip ? `<div data-tip style="position:absolute;left:50%;bottom:${ICON + 8}px;transform:translateX(-50%);padding:4px 10px;border-radius:999px;background:${UI.ink};color:${UI.paperSolid};font-size:12px;line-height:1.2;white-space:nowrap;display:none;pointer-events:none">${esc(P.ToolTip)}</div>` : '') +
        '</div>';
    }).join('');
    this.tips();
  }
  tips() { for (const s of this.el.querySelectorAll('[data-slot]')) { const tip = s.querySelector('[data-tip]'); if (tip) tip.style.display = +s.dataset.slot === this.hover ? 'block' : 'none'; } }
}
