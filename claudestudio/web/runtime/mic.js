// The microphone, for AudioDeviceInput (classes/AudioDeviceInput.yaml; datamodel.js has the class, runtime/audiograph.js
// hears it). In Roblox the core scripts set an input's Active when the player's device records; here a button of our
// own does: it shows beside the menu and chat buttons while some AudioDeviceInput in the game has the local player as
// its Player. The first press asks the browser for the microphone; once given, each such input is Active and IsReady
// (and stays so while its Player is the local player). Later presses mute and unmute them all (Muted; UNSURE: Roblox's
// own button mutes the same way). Refused: the button says so, and the inputs stay inactive.
// Ours, the look (runtime/uikit.js): a paper card with an ink microphone mark; live, the mark turns coral and a coral
// ring grows with the level heard; muted, the mark is struck through. Not Roblox's top-bar voice icon.
import { UI, injectKit } from './uikit.js';

const MARK = (slash) => `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
<rect x="8.5" y="2.5" width="7" height="12" rx="3.5"/><path d="M5 11.5a7 7 0 0 0 14 0"/><path d="M12 18.5v3"/>${slash ? '<path d="M4 3.5l16 17"/>' : ''}</svg>`;

export class MicButton {
  constructor(dm, root, graph) {
    Object.assign(this, { dm, graph });
    injectKit();
    this.state = 'off'; // off (not asked), asking, live, refused
    this.stream = null; this.level = 0;
    const b = this.button = document.createElement('button');
    b.className = 'cs-ui cs-ui-card'; b.setAttribute('aria-label', 'Microphone'); b.dataset.mic = 'off';
    Object.assign(b.style, { pointerEvents: 'auto', position: 'absolute', top: '7px', left: '116px', width: '44px', height: '44px', zIndex: '1000', border: 'none', display: 'none', alignItems: 'center', justifyContent: 'center', padding: '0', cursor: 'pointer', color: UI.ink, WebkitTapHighlightColor: 'transparent', transition: 'box-shadow .08s' });
    b.addEventListener('pointerdown', e => e.stopPropagation());
    b.addEventListener('click', e => { e.stopPropagation(); this.press(); });
    root.appendChild(b);
    this.draw();
  }
  local() { const P = this.dm.services.Players; return P && P.props.LocalPlayer; }
  /** The AudioDeviceInputs in the game whose Player is the local player. */
  mine() { const lp = this.local(); return lp ? [...this.dm.audioSets.AudioDeviceInput].filter(i => !i.destroyed && this.dm.inGame(i) && i.props.Player === lp) : []; }
  async press() {
    const mine = this.mine();
    if (this.state === 'live') {
      const mute = mine.some(i => !i.props.Muted);
      for (const i of mine) this.dm.set(i, 'Muted', mute);
      return this.draw();
    }
    if (this.state === 'asking') return;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { this.state = 'refused'; this.dm.output('Microphone: this browser gives no microphone access', 1); return this.draw(); }
    this.state = 'asking'; this.draw();
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
      this.state = 'live';
      const ctx = this.graph.ctx;
      if (ctx.state !== 'running') ctx.resume();
      this.an = ctx.createAnalyser(); this.an.fftSize = 512; ctx.createMediaStreamSource(this.stream).connect(this.an);
      this.graph.setMic(this.stream);
    } catch (err) {
      this.state = 'refused';
      this.dm.output(`Microphone: not allowed (${err && err.name || err})`, 1);
    }
    this.update();
  }
  // Each input's Active and IsReady, set by the engine (scripts can't), with Changed.
  setOut(i, k, v) { if (i.props[k] !== v) { i.props[k] = v; this.dm.notify(i, k); this.dm.fire(i, 'Changed', [k]); } }
  update() {
    const mine = new Set(this.mine()), live = this.state === 'live';
    this.button.style.display = mine.size || live ? 'flex' : 'none';
    for (const i of this.dm.audioSets.AudioDeviceInput) {
      if (i.destroyed) continue;
      const on = live && mine.has(i);
      this.setOut(i, 'Active', on); this.setOut(i, 'IsReady', on);
    }
    if (this.an) {
      const t = new Float32Array(this.an.fftSize); this.an.getFloatTimeDomainData(t);
      let sum = 0; for (const v of t) sum += v * v;
      this.level = Math.min(1, Math.sqrt(sum / t.length) * 6);
    }
    this.draw();
  }
  draw() {
    const b = this.button, mine = this.mine(), muted = this.state === 'live' && mine.length > 0 && mine.every(i => i.props.Muted);
    const look = this.state === 'refused' ? 'refused' : this.state === 'live' ? (muted ? 'muted' : 'live') : this.state;
    if (b.dataset.mic !== look) {
      b.dataset.mic = look;
      b.innerHTML = MARK(look === 'muted' || look === 'refused');
      b.style.color = look === 'live' ? UI.accent : look === 'refused' || look === 'muted' ? UI.muted : UI.ink;
      b.title = { off: 'Turn on your microphone', asking: 'Waiting for the microphone', live: 'Microphone on: tap to mute', muted: 'Muted: tap to unmute', refused: 'Microphone blocked' }[look];
    }
    const ring = look === 'live' ? Math.round(1 + this.level * 5) : 0;
    b.style.boxShadow = ring ? `${UI.shadow}, 0 0 0 ${ring}px ${UI.accentSoft}` : UI.shadow;
  }
}
