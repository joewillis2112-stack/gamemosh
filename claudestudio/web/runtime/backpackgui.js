// The Backpack's hotbar: Roblox's CoreGui Backpack, as its CoreScript (Roblox-Client-Tracker
// scripts/CoreScripts/Modules/BackpackScript.lua, "Backpack Version 5.1", fetched 2026-11-28) lays it out:
// - slots of ICON_SIZE 60 with ICON_BUFFER 5 between, in a bar at the bottom middle of the screen (Position (0.5, -w/2,
//   1, -h)); HOTBAR_SLOTS_FULL 10 of them, HOTBAR_SLOTS_MINI 3 on a touch screen under 1024 wide (IS_PHONE); only the
//   filled ones show, centred (slot:Readjust);
// - a slot: BACKGROUND_COLOR (31, 31, 31) at slotFadeLocked 0.5 transparency; the tool's TextureId as an icon (0.8 of
//   it, in the middle) or, with none, its Name (SourceSans 14, white, wrapped); the equipped one edged in
//   SLOT_EQUIP_COLOR (90, 142, 233), SLOT_EQUIP_THICKNESS 0.1 of the slot; its number (1-9, then 0) at the top left,
//   0.15 of it, when there's a keyboard; its ToolTip above it while hovered (grey (0.4, 0.4, 0.4), 16 high, its
//   text's width + 6, 25 up);
// - a new tool (in the Backpack or the character) takes the lowest empty slot and keeps it; one leaving both clears it;
// - clicking or tapping a slot, or its number key, equips its tool (the Backpack's tool parented to the character,
//   others put away), or puts it away if held (Humanoid:UnequipTools); not while typing in a TextBox;
// - StarterGui:SetCoreGuiEnabled(Enum.CoreGuiType.Backpack, false) hides it and its keys (Backspace still drops:
//   runtime/tools.js).
// Not here (OURS): the inventory (` and the arrow), dragging slots, search, gamepad and VR. Tools beyond the hotbar's
// slots have none.

const ICON = 60, BUF = 5, FULL = 10, MINI = 3, WIDTH_CUTOFF = 1024, TIP_H = 16, TIP_BUF = 6, TIP_OFF = -25, EQUIP_T = 0.1;
const BG = 'rgba(31,31,31,0.5)', EQUIP = 'rgb(90,142,233)', TIP_BG = 'rgb(102,102,102)';
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

export class BackpackHotbar {
  // font: the CSS family the GUI draws Enum.Font.SourceSans in.
  constructor(dm, players, root, font) {
    Object.assign(this, { dm, players, font });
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
      if (!this.enabled || e.repeat || this.dm.focusedTextBox) return;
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
    return [...(pack ? pack.children : []), ...(ch ? ch.children : [])].filter(c => c.ClassName === 'Tool');
  }
  select(i) {
    const tool = this.slots[i], ch = this.character();
    if (!tool || !ch) return;
    const hum = ch.children.find(c => c.ClassName === 'Humanoid');
    if (tool.parent === ch) { for (const t of ch.children.slice()) if (t.ClassName === 'Tool') this.dm.setParent(t, this.backpack()); } // (UnequipTools)
    else if (tool.parent === this.backpack() && hum) { for (const t of ch.children.slice()) if (t.ClassName === 'Tool') this.dm.setParent(t, this.backpack()); this.dm.setParent(tool, ch); }
  }
  update(W, H, touch, enabled) {
    this.enabled = enabled;
    this.count = touch && W < WIDTH_CUTOFF ? MINI : FULL;
    const have = this.tools(), set = new Set(have);
    for (let i = 0; i < this.slots.length; i++) if (this.slots[i] && !set.has(this.slots[i])) this.slots[i] = undefined; // (left both)
    for (const t of have) if (!this.slots.includes(t)) { const i = [...Array(this.count).keys()].find(k => !this.slots[k]); if (i !== undefined) this.slots[i] = t; }
    this.slots.length = Math.min(this.slots.length, this.count);
    const filled = [...this.slots.keys()].filter(i => this.slots[i]);
    if (!enabled || !filled.length) { this.el.style.display = 'none'; this.state = null; return; }
    const w = BUF + this.count * (ICON + BUF), h = BUF + ICON + BUF, ch = this.character(), font = `'${this.font}'`, mid = filled.length / 2 + 0.5;
    const key = JSON.stringify([w, touch, filled.map(i => [i, this.slots[i].props.Name, this.slots[i].props.TextureId, this.slots[i].props.ToolTip, this.slots[i].parent === ch])]);
    Object.assign(this.el.style, { display: 'block', width: w + 'px', height: h + 'px', marginLeft: -w / 2 + 'px' });
    if (key === this.state) return;
    this.state = key;
    const t = EQUIP_T * ICON;
    this.el.innerHTML = filled.map((i, v) => {
      const tool = this.slots[i], P = tool.props, x = w / 2 - ICON / 2 + (ICON + BUF) * (v + 1 - mid), num = i < 9 ? i + 1 : i === this.count - 1 ? 0 : null;
      const img = P.TextureId ? this.imageUrl(P.TextureId) : null;
      return `<div data-slot="${i}" style="position:absolute;left:${x}px;top:${BUF}px;width:${ICON}px;height:${ICON}px;background:${BG};pointer-events:auto;cursor:pointer;font-family:${font};color:#fff">` +
        (img ? `<img src="${esc(img)}" style="position:absolute;left:10%;top:10%;width:80%;height:80%;object-fit:contain;pointer-events:none">` :
          `<div data-name style="position:absolute;left:1px;top:1px;right:1px;bottom:1px;display:flex;align-items:center;justify-content:center;text-align:center;font-size:14px;line-height:1;overflow-wrap:anywhere;pointer-events:none">${esc(P.Name)}</div>`) +
        (tool.parent === ch ? `<div style="position:absolute;inset:0;pointer-events:none"><div style="position:absolute;left:0;top:0;width:${t}px;height:100%;background:${EQUIP}"></div><div style="position:absolute;left:${t}px;top:0;width:${ICON - 2 * t}px;height:${t}px;background:${EQUIP}"></div><div style="position:absolute;right:0;top:0;width:${t}px;height:100%;background:${EQUIP}"></div><div style="position:absolute;left:${t}px;bottom:0;width:${ICON - 2 * t}px;height:${t}px;background:${EQUIP}"></div></div>` : '') +
        (num !== null && !touch ? `<div data-num style="position:absolute;left:0;top:0;width:${0.15 * ICON}px;height:${0.15 * ICON}px;display:flex;align-items:center;justify-content:center;font-size:14px;line-height:1;pointer-events:none">${num}</div>` : '') +
        (P.ToolTip ? `<div data-tip style="position:absolute;left:50%;top:${TIP_OFF}px;height:${TIP_H}px;transform:translateX(-50%);padding:0 ${TIP_BUF / 2}px;background:${TIP_BG};font-size:14px;line-height:1;white-space:nowrap;display:none;pointer-events:none">${esc(P.ToolTip)}</div>` : '') +
        '</div>';
    }).join('');
    this.tips();
  }
  tips() { for (const s of this.el.querySelectorAll('[data-slot]')) { const tip = s.querySelector('[data-tip]'); if (tip) tip.style.display = +s.dataset.slot === this.hover ? 'block' : 'none'; } }
}
