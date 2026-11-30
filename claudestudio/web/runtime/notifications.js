// StarterGui:SetCore("SendNotification", {...}) drawn in Claude Studio's own look (runtime/uikit.js; not Roblox's
// toast): paper cards stacked at the top centre, newest on top, a coral stripe down the left, the Icon (when it can be
// loaded), Title over Text, and Button1 / Button2 as pills. They drop in from above and fade out. At most
// three show: a new one sends the oldest away (Roblox's rule), the rest wait their turn. Each goes after its Duration (seconds; 5 when not given), or when a button is
// pressed: web/corescripts/setcore.js then invokes the notification's BindableFunction Callback with the button's text.
import { UI, injectKit, esc } from './uikit.js';

const MAX = 3;
export class Notifications {
  constructor(dm, root) {
    Object.assign(this, { dm, root });
    injectKit();
    this.el = document.createElement('div');
    Object.assign(this.el.style, { position: 'absolute', top: '12px', left: '50%', transform: 'translateX(-50%)', width: 'min(320px, calc(100vw - 136px))', display: 'flex', flexDirection: 'column', gap: '10px', pointerEvents: 'none', zIndex: '1050' });
    root.appendChild(this.el);
    this.queue = []; // waiting: { id, title, text, icon, duration, b1, b2 }
    this.shown = []; // { n, el, left, out }
    dm.hooks.notify = n => { this.queue.push(n); this.fill(); };
  }
  // Waiting ones show as room frees; one arriving when three show sends the oldest away first (as Roblox does).
  fill() {
    const live = () => this.shown.filter(s => !s.out);
    if (this.queue.length && live().length >= MAX) this.hide(live()[0]);
    while (live().length < MAX && this.queue.length && this.shown.length < MAX + 1) this.show(this.queue.shift());
  }
  show(n) {
    const el = document.createElement('div');
    el.className = 'cs-ui cs-ui-card';
    Object.assign(el.style, { position: 'relative', display: 'flex', gap: '10px', padding: '12px 14px 12px 18px', overflow: 'hidden', pointerEvents: 'auto', opacity: '0', transform: 'translateY(-14px)', transition: 'opacity 0.22s, transform 0.22s' });
    const icon = n.icon && !/^rbxasset/.test(n.icon) ? `<img data-n="icon" src="${esc(n.icon)}" style="flex:none;width:40px;height:40px;border-radius:${UI.radiusSmall}px;object-fit:cover" onerror="this.remove()">` : '';
    const btn = (t, primary, k) => t ? `<button data-n="${k}" class="cs-ui-pill" style="flex:1;height:32px;font-size:13px;${primary ? `background:${UI.accent};color:#fff` : `background:transparent;color:${UI.ink};box-shadow:inset 0 0 0 1.5px ${UI.line}`}">${esc(t)}</button>` : '';
    el.innerHTML = `<div style="position:absolute;left:0;top:0;bottom:0;width:5px;background:${UI.accent}"></div>${icon}`
      + `<div style="flex:1;min-width:0"><div data-n="title" style="font-weight:600;font-size:15px;line-height:1.25">${esc(n.title)}</div>`
      + `<div data-n="text" style="font-size:13px;line-height:1.35;color:${UI.muted};margin-top:2px;white-space:normal;overflow-wrap:anywhere;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden">${esc(n.text)}</div>`
      + (n.b1 || n.b2 ? `<div style="display:flex;gap:8px;margin-top:10px">${btn(n.b1, true, 'b1')}${btn(n.b2, false, 'b2')}</div>` : '') + '</div>';
    const s = { n, el, left: n.duration > 0 ? n.duration : 5, out: 0 };
    for (const k of ['b1', 'b2']) { const b = el.querySelector(`[data-n=${k}]`); if (b) b.addEventListener('click', e => { e.stopPropagation(); this.press(s, k === 'b1' ? n.b1 : n.b2); }); }
    el.addEventListener('pointerdown', e => e.stopPropagation());
    this.el.prepend(el);
    requestAnimationFrame(() => { el.style.opacity = '1'; el.style.transform = 'translateY(0)'; });
    this.shown.push(s);
  }
  press(s, text) { if (s.out) return; this.fire('__NotificationButton', [s.n.id, text]); this.hide(s); }
  hide(s) { if (s.out) return; s.out = 0.22; s.el.style.opacity = '0'; s.el.style.transform = 'translateY(-14px)'; s.el.style.pointerEvents = 'none'; this.fire('__NotificationGone', [s.n.id]); }
  fire(ev, args) { const sg = this.dm.services.StarterGui; if (sg) this.dm.fire(sg, ev, args); }
  /** Each frame. */
  update(dt) {
    for (const s of this.shown) { if (!s.out) { s.left -= dt; if (s.left <= 0) this.hide(s); } }
    for (const s of [...this.shown]) if (s.out) { s.out -= dt; if (s.out <= 0) { s.el.remove(); this.shown.splice(this.shown.indexOf(s), 1); } }
    this.fill();
  }
  /** What's shown (tests), top first. */
  state() {
    return this.shown.filter(s => !s.out).sort((a, b) => b.n.id - a.n.id).map(s => { const r = s.el.getBoundingClientRect(); return { id: s.n.id, title: s.n.title, text: s.n.text, buttons: [s.n.b1, s.n.b2].filter(Boolean), x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) }; });
  }
}
