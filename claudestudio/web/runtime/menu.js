// The in-game menu's graphics settings, as Roblox's own (CoreScripts Settings/Pages/GameSettings.lua):
// "Graphics Mode", a selector of Automatic and Manual, and "Graphics Quality", a slider of 10 steps,
// dimmed and fixed while Automatic (it rests at 5, Roblox's start), live while Manual; a change sets
// UserGameSettings.SavedQualityLevel (runtime/graphics.js follows it). F10 and Shift+F10 step the
// level in Manual, as Roblox's GraphicsQualityChangeRequest does. Opened with Esc or the menu
// button (top left, in the top bar's place); while open, the game's keys and touches stay out.
// Reset Character (SettingsHub.lua, ResetCharacter.lua at v0.748): a button, or R while the menu is open, asks "Are you
// sure you want to reset your character?" with Reset and Don't Reset; Reset calls onReset (web/play.js: the Humanoid's
// Health to 0, or ResetButtonCallback's BindableEvent fired) and closes the menu. Greyed and inert while
// SetCore("ResetButtonCallback", false) (setResetEnabled).
// Ours: the look, Claude Studio's own (runtime/uikit.js: a paper button with a sliders mark, a paper panel, coral
// level bars and pill buttons; not Roblox's SettingsHub or top bar), a single page, sizes for fingers.
import { UI, injectKit } from './uikit.js';
const SLIDERS = `<svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true"><g stroke="${UI.ink}" stroke-width="2" stroke-linecap="round"><line x1="3" y1="7" x2="19" y2="7"/><line x1="3" y1="15" x2="19" y2="15"/></g><circle cx="8" cy="7" r="3" fill="${UI.accent}" stroke="${UI.paperSolid}" stroke-width="1.5"/><circle cx="14" cy="15" r="3" fill="${UI.accent}" stroke="${UI.paperSolid}" stroke-width="1.5"/></svg>`;
const PILL = { border: 'none', borderRadius: '999px', fontFamily: UI.font, fontWeight: '600', cursor: 'pointer', WebkitTapHighlightColor: 'transparent' };

export class Menu {
  constructor(root, graphics) {
    this.graphics = graphics;
    this.open = false;
    this.slider = graphics.manager.level || 5; // the slider's own value; Automatic leaves it where it was (5 at first)
    injectKit();

    const button = this.button = document.createElement('button');
    button.setAttribute('aria-label', 'Menu');
    button.className = 'cs-ui cs-ui-card';
    button.innerHTML = SLIDERS;
    Object.assign(button.style, { pointerEvents: 'auto', position: 'absolute', top: '7px', left: '12px', width: '44px', height: '44px', zIndex: '1100', border: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '0', cursor: 'pointer', WebkitTapHighlightColor: 'transparent' });
    button.addEventListener('click', e => { e.stopPropagation(); this.toggle(); });

    const shade = this.el = document.createElement('div');
    shade.className = 'cs-ui';
    Object.assign(shade.style, { pointerEvents: 'auto', position: 'absolute', inset: '0', zIndex: '1090', display: 'none', background: 'rgba(20, 14, 8, 0.42)', alignItems: 'center', justifyContent: 'center' });
    const card = (pad) => { const c = document.createElement('div'); c.className = 'cs-ui-card'; Object.assign(c.style, { width: 'min(520px, calc(100% - 24px))', borderRadius: '18px', padding: pad, boxSizing: 'border-box' }); return c; };
    const panel = card('18px 20px 20px');
    panel.innerHTML = `<div style="font-size:20px;font-weight:600;margin-bottom:10px">Settings</div>`;
    shade.appendChild(panel);

    // Graphics Mode: < Automatic > / < Manual >
    const row = (label) => { const r = document.createElement('div'); Object.assign(r.style, { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px', minHeight: '56px', borderTop: `1px solid ${UI.line}`, flexWrap: 'wrap' }); const l = document.createElement('div'); l.textContent = label; Object.assign(l.style, { fontSize: '16px', fontWeight: '500' }); r.appendChild(l); panel.appendChild(r); return [r, l]; };
    const arrow = (txt, fn) => { const b = document.createElement('button'); b.textContent = txt; Object.assign(b.style, { width: '40px', height: '40px', border: 'none', borderRadius: '12px', background: UI.accentSoft, color: UI.accentDark, fontSize: '20px', fontWeight: '600', fontFamily: UI.font, cursor: 'pointer', padding: '0', WebkitTapHighlightColor: 'transparent' }); b.addEventListener('click', e => { e.stopPropagation(); fn(); }); return b; };
    const [modeRow] = row('Graphics Mode');
    const mode = document.createElement('div'); Object.assign(mode.style, { display: 'flex', alignItems: 'center', gap: '8px' });
    this.modeText = document.createElement('div'); Object.assign(this.modeText.style, { minWidth: '96px', textAlign: 'center', fontSize: '16px', fontWeight: '600' });
    const flip = () => this.setMode(this.graphics.manager.level ? 'Automatic' : 'Manual');
    mode.append(this.modeLeft = arrow('‹', flip), this.modeText, this.modeRight = arrow('›', flip));
    modeRow.appendChild(mode);

    // Graphics Quality: - [10 bars] +
    const [qRow, qLabel] = row('Graphics Quality');
    this.qLabel = qLabel;
    const q = this.quality = document.createElement('div'); Object.assign(q.style, { display: 'flex', alignItems: 'center', gap: '8px' });
    this.bars = [];
    const bars = document.createElement('div'); Object.assign(bars.style, { display: 'flex', alignItems: 'flex-end', gap: '4px' });
    for (let i = 1; i <= 10; i++) {
      const b = document.createElement('div'); b.dataset.level = i;
      Object.assign(b.style, { width: '12px', height: 14 + i * 1.6 + 'px', borderRadius: '6px', cursor: 'pointer' }); // rising, as a level does (OURS)
      b.addEventListener('click', e => { e.stopPropagation(); this.setSlider(i); });
      bars.appendChild(b); this.bars.push(b);
    }
    q.append(this.minus = arrow('−', () => this.setSlider(this.slider - 1)), bars, this.plus = arrow('+', () => this.setSlider(this.slider + 1)));
    qRow.appendChild(q);

    // Reset Character, and its confirmation in the panel's place.
    const reset = this.resetButton = document.createElement('button'); reset.textContent = 'Reset Character';
    Object.assign(reset.style, PILL, { marginTop: '14px', width: '100%', height: '46px', background: 'transparent', boxShadow: `inset 0 0 0 1.5px ${UI.line}`, color: UI.ink, fontSize: '16px' });
    reset.addEventListener('click', e => { e.stopPropagation(); this.askReset(); });
    panel.appendChild(reset);
    const confirm = this.confirm = card('24px 20px 20px');
    Object.assign(confirm.style, { display: 'none', textAlign: 'center' });
    confirm.innerHTML = `<div style="font-size:20px;font-weight:600;line-height:1.3;margin-bottom:20px">Are you sure you want to reset your character?</div>`;
    const choice = document.createElement('div'); Object.assign(choice.style, { display: 'flex', gap: '10px' });
    const pick = (text, primary, fn) => { const b = document.createElement('button'); b.textContent = text; Object.assign(b.style, PILL, { flex: '1', height: '48px', fontSize: '17px' }, primary ? { background: UI.accent, color: '#fff' } : { background: 'transparent', color: UI.ink, boxShadow: `inset 0 0 0 1.5px ${UI.line}` }); b.addEventListener('click', e => { e.stopPropagation(); fn(); }); return b; };
    choice.append(this.resetYes = pick('Reset', true, () => this.doReset()), this.resetNo = pick("Don't Reset", false, () => this.showPage(false)));
    confirm.appendChild(choice);
    shade.appendChild(confirm);
    this.panel = panel;
    this.resetEnabled = true;

    const resume = this.resume = document.createElement('button'); resume.textContent = 'Resume';
    Object.assign(resume.style, PILL, { marginTop: '10px', width: '100%', height: '48px', background: UI.accent, color: '#fff', fontSize: '17px' });
    resume.addEventListener('click', e => { e.stopPropagation(); this.toggle(false); });
    panel.appendChild(resume);

    // Input on the menu stays on the menu; outside the panel, a tap closes it.
    for (const t of ['pointerdown', 'pointerup', 'touchstart', 'touchmove', 'touchend', 'wheel']) shade.addEventListener(t, ev => ev.stopPropagation(), { passive: true });
    shade.addEventListener('click', e => { if (e.target === shade) this.toggle(false); });
    root.append(shade, button);
    // Esc opens and closes it; F10 / Shift+F10 step the level (Manual). While open, the game's keys stay out.
    // Keys typed into a TextBox's field are the TextBox's (its Escape lets go of it; runtime/gui.js).
    const typing = e => e.target && e.target.classList && e.target.classList.contains('cs-tb');
    addEventListener('keydown', e => {
      if (typing(e)) return;
      if (e.code === 'Escape' && !e.repeat) { e.preventDefault(); this.toggle(); }
      else if (e.code === 'F10') { e.preventDefault(); if (this.graphics.manager.level) this.setSlider(this.slider + (e.shiftKey ? -1 : 1)); }
      else if (this.open) { e.stopImmediatePropagation(); if (e.code === 'KeyR' && !e.repeat) this.askReset(); }
    }, { capture: true });
    addEventListener('keyup', e => { if (this.open && !typing(e)) e.stopImmediatePropagation(); }, { capture: true });
    graphics.onChange = () => this.draw();
    this.draw();
  }

  toggle(open = !this.open) {
    this.open = open;
    this.showPage(false);
    this.el.style.display = open ? 'flex' : 'none';
    if (open && this.onOpen) this.onOpen(); // the game drops held keys
    if (this.onToggle) this.onToggle(open); // (GuiService.MenuIsOpen, MenuOpened / MenuClosed: web/play.js)
    this.draw();
  }
  // The confirmation in the panel's place (true), or the panel (false).
  showPage(confirming) { this.confirming = confirming; this.confirm.style.display = confirming ? 'block' : 'none'; this.panel.style.display = confirming ? 'none' : 'block'; }
  askReset() { if (this.resetEnabled) this.showPage(true); }
  doReset() { this.toggle(false); if (this.onReset) this.onReset(); }
  /** SetCore("ResetButtonCallback", false) greys the button out; true or a BindableEvent bring it back. */
  setResetEnabled(on) { this.resetEnabled = on; Object.assign(this.resetButton.style, { opacity: on ? '1' : '0.4', cursor: on ? 'pointer' : 'default' }); this.resetButton.disabled = !on; }
  setMode(m) {
    if (m === 'Automatic') this.graphics.setLevel(0);
    else this.graphics.setLevel(this.slider);
    this.draw();
  }
  setSlider(v) {
    if (!this.graphics.manager.level) return; // fixed while Automatic
    this.slider = Math.max(1, Math.min(10, v));
    this.graphics.setLevel(this.slider);
    this.draw();
  }
  draw() {
    const m = this.graphics.manager, manual = !!m.level;
    if (manual) this.slider = m.level;
    this.modeText.textContent = manual ? 'Manual' : 'Automatic';
    const shown = manual ? m.level : this.slider;
    this.bars.forEach((b, i) => { b.dataset.on = i < shown ? '1' : ''; b.style.background = i < shown ? UI.accent : 'rgba(42, 36, 32, 0.14)'; });
    this.quality.style.opacity = this.qLabel.style.opacity = manual ? '1' : '0.4';
    for (const b of [this.minus, this.plus]) b.disabled = !manual;
  }
}
