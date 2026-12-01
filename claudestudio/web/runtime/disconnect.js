// The notice when the local player is removed from the game (Player:Kick; mashup-research/ROBLOX_PLATFORM_SERVICES_2026-12-01.md),
// in Claude Studio's own look (runtime/uikit.js; not Roblox's dialog): the game stops behind a dimmed screen with a paper
// card, "Disconnected" and the message. Nothing can be done but leave the page (OURS: no reconnect).
import { UI, injectKit, esc } from './uikit.js';

export class Disconnect {
  constructor(dm, root) {
    Object.assign(this, { dm, root, message: null });
    injectKit();
    dm.hooks.kick = msg => this.show(msg);
  }
  show(msg) {
    if (this.el) return;
    this.message = msg;
    this.dm.kicked = true;
    const el = this.el = document.createElement('div');
    Object.assign(el.style, { position: 'absolute', inset: '0', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(20, 14, 8, 0.55)', zIndex: '1200', pointerEvents: 'auto' });
    for (const ev of ['pointerdown', 'pointerup', 'click', 'wheel', 'touchstart', 'keydown']) el.addEventListener(ev, e => e.stopPropagation());
    el.innerHTML = `<div data-k="card" class="cs-ui cs-ui-card" style="width:min(340px, calc(100vw - 32px));padding:20px;display:flex;flex-direction:column;gap:8px">`
      + `<div style="font-size:12px;font-weight:600;letter-spacing:0.06em;text-transform:uppercase;color:${UI.accentDark}">Disconnected</div>`
      + `<div data-k="msg" style="font-size:16px;font-weight:500;line-height:1.4;overflow-wrap:anywhere">${esc(msg)}</div>`
      + `<div style="font-size:13px;color:${UI.muted}">The game has stopped. Close this page or go back to the editor.</div></div>`;
    this.root.appendChild(el);
  }
  /** What's shown (tests). */
  state() { return this.el ? { message: this.message, shown: this.el.isConnected } : null; }
}
