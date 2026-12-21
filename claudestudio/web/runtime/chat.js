// The chat the engine draws: TextChatService's default window (ChatWindowConfiguration), input bar
// (ChatInputBarConfiguration) and bubbles (BubbleChatConfiguration), and the legacy Chat's bubbles (Chat:Chat,
// SetBubbleChatSettings). What a message goes through is luau/lib_chat.h; this draws what it's told (dm.hooks.chatShow,
// chatBubble, chatClear, chatConfig) and sends what's typed (TextChatService.__Submit).
// Behaviour as Roblox documents it (mashup-research/ROBLOX_CHAT_2026-12-01.md):
// - the window sits by HorizontalAlignment / VerticalAlignment (Left, Top at first), WidthScale / HeightScale (0.5 to
//   2), Enabled; the input bar under it, Enabled; "/" (and KeyboardKeyCode) focuses it, Enter sends, Escape lets go;
//   IsFocused, AbsolutePosition and AbsoluteSize follow; SetCoreGuiEnabled(Chat, false) hides both;
// - bubbles over a character's head (or a part's top): MaxBubbles per speaker, the oldest going first; each fades after
//   BubbleDuration; none past MaxDistance; past MinimizeDistance one small bubble of dots; BubblesSpacing between,
//   VerticalStudsOffset above, a tail when TailVisible;
// - a script's colours, sizes and fonts (on the configurations, or a message's ChatWindowMessageProperties /
//   BubbleChatMessageProperties) are drawn as set. Left at Roblox's defaults, they're drawn in Claude Studio's own look.
// The look is ours (runtime/uikit.js; RESEARCH.md §1): a paper card in Lexend with ink text and names in our own
// palette, a pill input with a coral send button, paper bubbles; a chat button with our own two-bubble mark beside the
// menu button. OURS: the window fades after 20 s without news (back on a message, a hover or the bar's focus); it shows
// the last 100 messages; it starts open on a desktop and closed on a phone, where the button opens it; a coral dot on
// the button marks news while it's closed.
import { UI, injectKit } from './uikit.js';
import { richText } from './gui.js';
import { V2, isA } from '../datamodel.js';
import { cssFont } from '../fonts.js';

const MAX_LINES = 100, FADE_AFTER = 20;
const CHAT_MARK = `<svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true"><rect x="2" y="3" width="13" height="10" rx="3.5" fill="none" stroke="${UI.ink}" stroke-width="2"/><path d="M8 16.5h7.2l3.3 2.8v-2.8a2 2 0 0 0 1.5-2V8.5" fill="none" stroke="${UI.accent}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const SEND_MARK = `<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 13V3.5M3.8 7.4 8 3.2l4.2 4.2" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
// Roblox's defaults (its API dump): a value still at its default is drawn in our look instead.
const DEF = {
  windowBg: [25, 27, 29], barBg: [25, 27, 29], text: [255, 255, 255], windowTransp: 0.3, barTransp: 0.2, windowSize: 14, barSize: 14,
  bubbleBg: [250, 250, 250], bubbleText: [57, 59, 61], bubbleTransp: 0.1, bubbleSize: 16, msgText: [255, 255, 255], msgSize: 18,
};
const same = (c, rgb) => !c || (Math.abs(c.r * 255 - rgb[0]) < 0.6 && Math.abs(c.g * 255 - rgb[1]) < 0.6 && Math.abs(c.b * 255 - rgb[2]) < 0.6);
const css = (c, a = 1) => `rgba(${Math.round(c.r * 255)},${Math.round(c.g * 255)},${Math.round(c.b * 255)},${a})`;
const fontOf = f => { if (!f || !f.family || /BuilderSans|GothamSSm/.test(f.family)) return null; const [family, weight, style] = cssFont(f); return { family: `'${family}'`, weight, style }; };
const en = v => (v && v.name) || v;
// The legacy Chat:Chat colours (Enum.ChatColor), in our palette: Blue (the default) and White are plain.
const CHAT_COLORS = { Green: '#3F7F35', Red: '#C4452F' };

export class ChatUI {
  constructor(dm, root, { gui, players, touch = false }) {
    Object.assign(this, { dm, root, gui, players, touch });
    injectKit();
    this.open = !touch;
    this.lines = [];
    this.bubbles = new Map(); // target -> { el, items: [{ el, born }] }
    this.clock = 0; this.lastNews = 0; this.hover = false; this.unread = false;
    this.onFocus = null; // (play.js: held movement keys let go)
    const st = document.createElement('style');
    st.textContent = `.cs-chat-list{overflow-y:auto;overflow-x:hidden;display:flex;flex-direction:column;gap:2px;scrollbar-width:thin;scrollbar-color:${UI.line} transparent;min-height:0}
.cs-chat-line{font-size:14px;line-height:1.38;white-space:pre-wrap;overflow-wrap:anywhere}
.cs-chat-line .pre{font-weight:600}
.cs-chat-bar input{flex:1;min-width:0;border:none;outline:none;background:transparent;font-family:${UI.font};font-weight:500;font-size:14px;color:${UI.ink};padding:0}
.cs-chat-bar input::placeholder{color:${UI.muted};opacity:1}
.cs-chat-bubble{position:relative;max-width:240px;padding:6px 11px;border-radius:12px;background:${UI.paper};box-shadow:0 2px 8px rgba(20,14,8,0.28);font-size:15px;line-height:1.3;font-weight:500;color:${UI.ink};white-space:pre-wrap;overflow-wrap:anywhere;text-align:center;transition:opacity .3s}
.cs-chat-bubble.tail::after{content:'';position:absolute;left:50%;bottom:-7px;margin-left:-7px;border:7px solid transparent;border-bottom:0;border-top-color:var(--bubble-bg,${UI.paperSolid})}`;
    document.head.appendChild(st);

    // The button (beside the menu's).
    const b = this.button = document.createElement('button');
    b.className = 'cs-ui cs-ui-card'; b.setAttribute('aria-label', 'Chat'); b.innerHTML = CHAT_MARK + `<span data-dot style="position:absolute;top:7px;right:7px;width:9px;height:9px;border-radius:50%;background:${UI.accent};box-shadow:0 0 0 2px ${UI.paperSolid};display:none"></span>`;
    Object.assign(b.style, { pointerEvents: 'auto', position: 'absolute', top: '7px', left: '64px', width: '44px', height: '44px', zIndex: '1000', border: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '0', cursor: 'pointer', WebkitTapHighlightColor: 'transparent' });
    // The button opens the chat and its bar (focused); while the bar shows, it closes the chat.
    b.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); }); // (the bar keeps the keyboard)
    b.addEventListener('click', e => { e.stopPropagation(); if (this.open && this.bar.style.display !== 'none') this.setOpen(false); else this.focusBar(); });
    this.dot = b.querySelector('[data-dot]');

    // The window.
    const w = this.win = document.createElement('div');
    w.className = 'cs-ui cs-ui-card';
    Object.assign(w.style, { pointerEvents: 'auto', position: 'absolute', zIndex: '1000', display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', padding: '8px 12px', boxSizing: 'border-box', transition: 'opacity .4s' });
    this.list = document.createElement('div'); this.list.className = 'cs-chat-list';
    w.appendChild(this.list);
    w.addEventListener('pointerenter', () => { this.hover = true; });
    w.addEventListener('pointerleave', () => { this.hover = false; this.lastNews = this.clock; });
    for (const ev of ['pointerdown', 'wheel', 'touchstart']) w.addEventListener(ev, e => e.stopPropagation(), { passive: true });

    // The input bar.
    const bar = this.bar = document.createElement('form');
    bar.className = 'cs-ui cs-ui-card cs-chat-bar';
    Object.assign(bar.style, { pointerEvents: 'auto', position: 'absolute', zIndex: '1000', display: 'flex', alignItems: 'center', gap: '6px', height: '40px', padding: '0 5px 0 14px', boxSizing: 'border-box', borderRadius: '999px', margin: '0' });
    bar.innerHTML = `<span data-mode style="display:none;flex:none;padding:2px 8px;border-radius:999px;background:${UI.accentSoft};color:${UI.accentDark};font-weight:600;font-size:12px"></span>`
      + `<input data-input maxlength="200" autocomplete="off" spellcheck="false" enterkeyhint="send" aria-label="Chat message">`
      + `<button data-send type="submit" aria-label="Send" style="flex:none;width:30px;height:30px;border:none;border-radius:50%;background:${UI.accent};display:flex;align-items:center;justify-content:center;padding:0;cursor:pointer;-webkit-tap-highlight-color:transparent">${SEND_MARK}</button>`;
    this.input = bar.querySelector('[data-input]'); this.mode = bar.querySelector('[data-mode]');
    this.input.placeholder = touch ? 'Tap to talk' : 'Press / to talk';
    bar.addEventListener('submit', e => { e.preventDefault(); this.send(); });
    // The send button sends as it's pressed, keeping the keyboard (a tap that moved the focus first would hide the bar
    // under the finger); the click that follows finds the bar empty.
    bar.querySelector('[data-send]').addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); this.send(); });
    for (const ev of ['pointerdown', 'touchstart']) bar.addEventListener(ev, e => e.stopPropagation(), { passive: true });
    const inp = this.input;
    inp.addEventListener('keydown', e => {
      e.stopPropagation(); // the game's keys stay out while typing
      if (e.key === 'Escape') { e.preventDefault(); inp.blur(); }
    });
    inp.addEventListener('keyup', e => e.stopPropagation());
    inp.addEventListener('focus', () => { this.focused(true); if (this.onFocus) this.onFocus(); });
    inp.addEventListener('blur', () => { this.wantBar = false; this.focused(false); });
    // "/" (or KeyboardKeyCode) focuses the bar, when nothing else has the keyboard.
    addEventListener('keydown', e => {
      if (e.repeat || !this.barShown() || document.activeElement === inp) return;
      const a = document.activeElement;
      if (this.dm.focusedTextBox || (a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA'))) return;
      const key = en(this.cfg('ChatInputBarConfiguration')?.props.KeyboardKeyCode) || 'Slash';
      if (e.code === 'Slash' || e.code === `Key${key}` || e.code === key) { e.preventDefault(); e.stopPropagation(); this.focusBar(); } // (OURS: that key is the chat's, not the game's)
    }, true);

    // The bubbles, under the ScreenGuis (as the name tags: runtime/overhead.js).
    this.layer = document.createElement('div');
    Object.assign(this.layer.style, { position: 'absolute', left: '0', top: '0', width: '100%', height: '100%', zIndex: '0', pointerEvents: 'none' });
    root.insertBefore(this.layer, root.firstChild);
    root.append(b, w, bar);

    dm.hooks.chatShow = msg => this.show(msg);
    dm.hooks.chatBubble = (target, msg, color) => this.bubble(target, msg, color);
    dm.hooks.chatClear = () => { this.lines = []; this.list.textContent = ''; this.layout(); };
    dm.hooks.chatConfig = () => this.layout();
    // The configurations' and CoreGui's changes move or restyle it (not its own measuring).
    dm.watch((inst, key) => { if (key === 'CoreGui' || (inst && /^(ChatWindow|ChatInputBar)Configuration$/.test(inst.ClassName) && !/^(Absolute|IsFocused)/.test(key))) this.layout(); });
    this.layout();
  }
  cfg(cls) { const s = this.dm.services.TextChatService; return s && s.children.find(c => c.ClassName === cls); }
  enabled() { return this.dm.coreGui ? this.dm.coreGui.Chat !== false : true; }
  // The window shows once there's a message, while open; the bar while focused or the window is awake (OURS: until
  // then only the button shows).
  windowShown() { const c = this.cfg('ChatWindowConfiguration'); return this.enabled() && this.open && (!c || c.props.Enabled) && this.lines.length > 0; }
  barShown() { const c = this.cfg('ChatInputBarConfiguration'); return this.enabled() && (!c || c.props.Enabled); }
  awake() { return this.hover || document.activeElement === this.input || this.clock - this.lastNews <= FADE_AFTER; }
  setOpen(on) { this.open = on; if (on) { this.unread = false; this.lastNews = this.clock; } else this.input.blur(); this.layout(); }
  // The bar shown and focused ("/", the button): shown first, since an input that isn't shown can't take the keyboard.
  focusBar() { this.wantBar = true; this.setOpen(true); this.input.focus(); }
  focused(on) {
    const c = this.cfg('ChatInputBarConfiguration');
    if (c && c.props.IsFocused !== on) this.dm.set(c, 'IsFocused', on);
    this.lastNews = this.clock;
    this.layout();
  }
  send() {
    const text = this.input.value.trim();
    this.input.value = '';
    this.input.blur();
    const svc = this.dm.services.TextChatService;
    if (text && svc) this.dm.fire(svc, '__Submit', [text]);
  }

  /** One message into the window: its prefix (a name, rich text) and text, with any ChatWindowMessageProperties. */
  show(msg) {
    const P = msg.props, wp = P.ChatWindowMessageProperties, W = wp && wp.props;
    const prefix = (W && W.PrefixText) || P.PrefixText || '', text = (W && W.Text) || P.Text || '';
    const line = document.createElement('div');
    line.className = 'cs-chat-line';
    line.innerHTML = (prefix ? `<span class="pre">${richText(prefix)}:</span> ` : '') + `<span class="txt">${richText(text)}</span>`;
    if (W) {
      if (!same(W.TextColor3, DEF.msgText)) line.style.color = css(W.TextColor3);
      if (W.TextSize !== DEF.msgSize) line.style.fontSize = W.TextSize + 'px';
      const f = fontOf(W.FontFace); if (f) Object.assign(line.style, { fontFamily: f.family, fontWeight: f.weight, fontStyle: f.style });
      const pp = W.PrefixTextProperties && W.PrefixTextProperties.props, pre = line.querySelector('.pre');
      if (pp && pre && !same(pp.TextColor3, DEF.msgText)) pre.style.color = css(pp.TextColor3);
    }
    this.list.appendChild(line);
    this.lines.push({ prefix, text });
    while (this.lines.length > MAX_LINES) { this.lines.shift(); this.list.firstChild.remove(); }
    this.list.scrollTop = this.list.scrollHeight;
    this.lastNews = this.clock;
    if (!this.open) this.unread = true;
    this.layout();
  }

  // The bubble settings: BubbleChatConfiguration under TextChatService; the legacy chat's SetBubbleChatSettings table.
  bubbleCfg() {
    const svc = this.dm.services.TextChatService, legacy = svc && en(svc.props.ChatVersion) === 'LegacyChatService';
    const c = this.cfg('BubbleChatConfiguration'), B = c ? c.props : {}, L = legacy ? this.dm.bubbleSettings || {} : {};
    const pick = (k, d) => L[k] ?? B[k] ?? d;
    return { duration: pick('BubbleDuration', 15), max: pick('MaxBubbles', 3), maxDist: pick('MaxDistance', 100), minDist: pick('MinimizeDistance', 40), spacing: pick('BubblesSpacing', 6), offset: pick('VerticalStudsOffset', 0), tail: pick('TailVisible', true), local: B.LocalPlayerStudsOffset, adornee: B.AdorneeName || 'HumanoidRootPart', bg: pick('BackgroundColor3', null), text: pick('TextColor3', null), size: pick('TextSize', DEF.bubbleSize), transp: pick('BackgroundTransparency', DEF.bubbleTransp), font: B.FontFace, enabled: legacy ? true : (c ? c.props.Enabled : true) };
  }
  /** A bubble over `target` (a part, or a character or other Model). */
  bubble(target, msg, color) {
    const B = this.bubbleCfg();
    if (!B.enabled || !target) return;
    let s = this.bubbles.get(target);
    if (!s) {
      const el = document.createElement('div');
      el.className = 'cs-ui';
      Object.assign(el.style, { position: 'absolute', display: 'flex', flexDirection: 'column', alignItems: 'center', transform: 'translate(-50%, -100%)', userSelect: 'none' });
      this.layer.appendChild(el);
      this.bubbles.set(target, s = { el, items: [] });
    }
    const P = msg.props || {}, bp = P.BubbleChatMessageProperties, M = bp && bp.props;
    const b = document.createElement('div');
    b.className = 'cs-chat-bubble';
    const text = (M && M.Text) || P.Text || '';
    b.innerHTML = richText(text);
    const bg = M && !same(M.BackgroundColor3, DEF.bubbleBg) ? M.BackgroundColor3 : B.bg && !same(B.bg, DEF.bubbleBg) ? B.bg : null;
    const transp = M && M.BackgroundTransparency !== DEF.bubbleTransp ? M.BackgroundTransparency : B.transp !== DEF.bubbleTransp ? B.transp : null;
    if (bg || transp != null) { const c = css(bg || { r: 251 / 255, g: 246 / 255, b: 236 / 255 }, 1 - (transp ?? 0.03)); b.style.background = c; b.style.setProperty('--bubble-bg', c); }
    const tc = M && !same(M.TextColor3, DEF.bubbleText) ? M.TextColor3 : B.text && !same(B.text, DEF.bubbleText) ? B.text : null;
    if (tc) b.style.color = css(tc); else if (CHAT_COLORS[color]) b.style.color = CHAT_COLORS[color];
    const size = M && M.TextSize !== DEF.bubbleSize ? M.TextSize : B.size !== DEF.bubbleSize ? B.size : null;
    if (size) b.style.fontSize = size + 'px';
    const f = fontOf((M && M.FontFace) || B.font); if (f) Object.assign(b.style, { fontFamily: f.family, fontWeight: f.weight, fontStyle: f.style });
    b._tail = M ? M.TailVisible : B.tail;
    s.el.appendChild(b);
    s.items.push({ el: b, born: this.clock, text });
    while (s.items.length > Math.max(1, B.max)) s.items.shift().el.remove(); // "removes bubbles from the oldest one"
    s.dots = null;
  }
  // Where a bubble stack sits: over a Model's Head (else its AdorneeName part, its PrimaryPart, a part), or a part's
  // top; VerticalStudsOffset higher; LocalPlayerStudsOffset's height for the local character (OURS: its height only).
  anchor(target, B) {
    if (target.destroyed || !target.parent) return null;
    let part = null;
    if (target.ClassName === 'Model') {
      const kids = target.children.filter(c => c.props.CFrame && c.props.Size);
      part = kids.find(c => c.props.Name === 'Head') || kids.find(c => c.props.Name === B.adornee) || (target.props.PrimaryPart && target.props.PrimaryPart.props.CFrame ? target.props.PrimaryPart : null) || kids[0];
    } else if (target.props.CFrame && target.props.Size) part = target;
    else if (isA(target.ClassName, 'Attachment') && target.parent && target.parent.props.CFrame) part = target.parent;
    if (!part) return null;
    const cf = part.props.CFrame, up = part.props.Size.y / 2 + 0.6 + (B.offset || 0) + (target === this.players.model && B.local ? B.local.y : 0);
    return [cf.x, cf.y + up, cf.z];
  }

  /** Each frame: the bubbles follow their speakers and age; the window fades; the configurations' places update. */
  update(dt) {
    this.clock += dt;
    const V = this.gui.view, eye = V && V.eye && V.eye(), B = this.bubbleCfg();
    for (const [target, s] of [...this.bubbles]) {
      for (const it of [...s.items]) {
        const age = this.clock - it.born;
        if (age > B.duration) { it.el.remove(); s.items.splice(s.items.indexOf(it), 1); }
        else it.el.style.opacity = age > B.duration - 0.3 ? '0' : '1';
      }
      const at = eye && s.items.length ? this.anchor(target, B) : null;
      if (!at) { if (!s.items.length || target.destroyed) { s.el.remove(); this.bubbles.delete(target); } else s.el.style.display = 'none'; continue; }
      const d = Math.hypot(at[0] - eye[0], at[1] - eye[1], at[2] - eye[2]), p = d <= B.maxDist ? V.project(at) : null;
      if (!p) { s.el.style.display = 'none'; continue; }
      const mini = d > B.minDist;
      if (s.mini !== mini) {
        s.mini = mini;
        if (mini) { s.dots = s.dots || Object.assign(document.createElement('div'), { className: 'cs-chat-bubble tail', innerHTML: `<span style="letter-spacing:2px;color:${UI.accent};font-weight:700">•••</span>` }); s.el.appendChild(s.dots); }
        else if (s.dots) s.dots.remove();
      }
      s.items.forEach((it, i) => { it.el.style.display = mini ? 'none' : ''; it.el.classList.toggle('tail', !!it.el._tail && i === s.items.length - 1); it.el.style.marginTop = i ? B.spacing + 'px' : '0'; });
      Object.assign(s.el.style, { display: 'flex', left: p.x + 'px', top: p.y + 'px', zIndex: String(Math.max(0, 100000 - Math.round(d * 10))) });
    }
    const awake = this.awake();
    if (awake !== this.shownAwake) this.layout();
    this.win.style.opacity = awake ? '1' : '0';
    this.dot.style.display = this.unread && !this.open ? 'block' : 'none';
    if ((this.tick = (this.tick || 0) + 1) % 15 === 0) this.measure();
  }
  /** Where the window and bar go (their configurations), and whether they show. */
  layout() {
    const W = this.cfg('ChatWindowConfiguration'), I = this.cfg('ChatInputBarConfiguration'), WP = W ? W.props : {}, IP = I ? I.props : {};
    const on = this.enabled() && (!W || WP.Enabled || !I || IP.Enabled);
    this.button.style.display = on ? 'flex' : 'none';
    const awake = this.awake(), showWin = this.windowShown(), showBar = this.barShown() && this.open && (this.wantBar || document.activeElement === this.input || (showWin && awake));
    this.shownAwake = awake;
    const clamp = v => Math.max(0.5, Math.min(2, +v || 1));
    const narrow = innerWidth < 500;
    const width = Math.min(Math.round((narrow ? 300 : 340) * clamp(WP.WidthScale)), innerWidth - 24), height = Math.round((narrow ? 150 : 190) * clamp(WP.HeightScale));
    const h = en(WP.HorizontalAlignment) || 'Left', v = en(WP.VerticalAlignment) || 'Top', barH = 40, gap = 6;
    const total = (showWin ? height : 0) + (showWin && showBar ? gap : 0) + (showBar ? barH : 0);
    const top = v === 'Bottom' ? innerHeight - 12 - total : v === 'Center' ? Math.round((innerHeight - total) / 2) : 60;
    const left = h === 'Right' ? innerWidth - 12 - width : h === 'Center' ? Math.round((innerWidth - width) / 2) : 12;
    Object.assign(this.win.style, { display: showWin ? 'flex' : 'none', left: left + 'px', top: top + 'px', width: width + 'px', height: height + 'px' });
    Object.assign(this.bar.style, { display: showBar ? 'flex' : 'none', left: left + 'px', top: (top + (showWin ? height + gap : 0)) + 'px', width: width + 'px' });
    // A script's look on the configurations; left at the defaults, ours.
    this.win.style.background = WP.BackgroundColor3 && (!same(WP.BackgroundColor3, DEF.windowBg) || WP.BackgroundTransparency !== DEF.windowTransp) ? css(WP.BackgroundColor3, 1 - WP.BackgroundTransparency) : '';
    this.list.style.color = WP.TextColor3 && !same(WP.TextColor3, DEF.text) ? css(WP.TextColor3) : '';
    this.list.style.fontSize = WP.TextSize && WP.TextSize !== DEF.windowSize ? WP.TextSize + 'px' : '';
    const wf = fontOf(WP.FontFace); this.list.style.fontFamily = wf ? wf.family : '';
    this.bar.style.background = IP.BackgroundColor3 && (!same(IP.BackgroundColor3, DEF.barBg) || IP.BackgroundTransparency !== DEF.barTransp) ? css(IP.BackgroundColor3, 1 - IP.BackgroundTransparency) : '';
    this.input.style.color = IP.TextColor3 && !same(IP.TextColor3, DEF.text) ? css(IP.TextColor3) : '';
    this.input.style.fontSize = IP.TextSize && IP.TextSize !== DEF.barSize ? IP.TextSize + 'px' : '';
    // The team or whisper mode a command chose.
    const t = this.dm.chatTarget, name = t && !t.destroyed ? t.props.Name : '';
    this.mode.textContent = name.startsWith('RBXTeam') ? 'Team' : name.startsWith('RBXWhisper:') ? 'Whisper' : '';
    this.mode.style.display = this.mode.textContent ? 'block' : 'none';
    if (!showBar && document.activeElement === this.input) this.input.blur();
    this.measure();
  }
  // AbsolutePosition / AbsoluteSize of the window and the bar (read-only to scripts).
  measure() {
    for (const [cls, el] of [['ChatWindowConfiguration', this.win], ['ChatInputBarConfiguration', this.bar]]) {
      const c = this.cfg(cls); if (!c) continue;
      const r = el.style.display === 'none' ? { left: 0, top: 0, width: 0, height: 0 } : el.getBoundingClientRect();
      const pos = new V2(Math.round(r.left), Math.round(r.top)), size = new V2(Math.round(r.width), Math.round(r.height));
      const eq = (a, b) => a && a.x === b.x && a.y === b.y;
      if (!eq(c.props.AbsolutePosition, pos)) this.dm.set(c, 'AbsolutePosition', pos);
      if (!eq(c.props.AbsoluteSize, size)) this.dm.set(c, 'AbsoluteSize', size);
    }
  }
  /** What's drawn (tests). */
  state() {
    const box = el => { if (el.style.display === 'none') return null; const r = el.getBoundingClientRect(); return { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) }; };
    return {
      open: this.open, button: this.button.style.display !== 'none', unread: this.dot.style.display !== 'none',
      window: box(this.win), faded: this.win.style.opacity === '0', bar: box(this.bar), focused: document.activeElement === this.input, mode: this.mode.textContent, placeholder: this.input.placeholder,
      lines: [...this.list.children].map(l => ({ prefix: (l.querySelector('.pre') || { textContent: '' }).textContent.replace(/:$/, ''), text: l.querySelector('.txt').textContent, color: l.querySelector('.pre font, .pre span') ? l.querySelector('.pre span').style.color : '' })),
      bubbles: [...this.bubbles].filter(([, s]) => s.el.style.display !== 'none').map(([t, s]) => { const r = s.el.getBoundingClientRect(); return { target: t.props.Name, texts: s.items.map(i => i.text), mini: !!s.mini, x: Math.round(r.left + r.width / 2), y: Math.round(r.bottom) }; }),
    };
  }
}
