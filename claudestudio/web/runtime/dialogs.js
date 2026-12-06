// NPC conversations (web/datamodel.js Dialog, DialogChoice; classes/Dialog.yaml), run and drawn in Claude Studio's own look
// (runtime/uikit.js; not Roblox's dialog bubbles or icons):
// - A Dialog under a BasePart in the Workspace shows its badge, at the part's centre plus TriggerOffset (the docs: "rather
//   than at the part's center"), while the player's character is within TriggerDistance of the part, or within
//   ConversationDistance when TriggerDistance is 0 ("effectively disables the distance-based trigger indicator"), and no
//   one is talking with it. The badge: a round paper token with Purpose's sign (Quest !, Help ?, Shop $) and a ring in
//   Tone's colour (Neutral blue, Friendly green, Enemy red; our shades).
// - A click or tap on the badge, within ConversationDistance, starts the talk: InUse, GetCurrentPlayers; a card over the
//   part with the NPC's line (InitialPrompt) and the player's choices (its DialogChoices' UserDialog, in child order),
//   then the goodbye (GoodbyeDialog; OURS: "Goodbye" when empty) when GoodbyeChoiceActive.
// - Picking a choice fires DialogChoiceSelected(player, choice) on the Dialog, the NPC says its ResponseDialog, and its
//   own DialogChoices (and goodbye) are offered. Nothing left to say: the card stays a moment and closes (OURS: 4 s).
// - The goodbye, walking beyond ConversationDistance, or the Dialog or its part going away ends it.
import { UI, injectKit, esc } from './uikit.js';
import { isA } from '../datamodel.js';

const en = v => (v && v.name) || v;
const SIGN = { Quest: '!', Help: '?', Shop: '$' };
const TONE = { Neutral: '#3F7FD0', Friendly: '#3A9A5B', Enemy: '#D0463F' };
const LINGER = 4; // seconds a card with nothing left to choose stays

export class Dialogs {
  constructor(dm, players, gui, root) {
    Object.assign(this, { dm, players, gui, root });
    injectKit();
    this.badges = new Map(); // Dialog -> element
    this.talk = null; // { dialog, at: Dialog or DialogChoice, card, linger }
    this.list = null;
    dm.watch((inst, key) => { if (key === 'Parent' && (inst.ClassName === 'Dialog' || inst.children.length)) this.list = null; });
  }
  dialogs() {
    if (this.list) return this.list;
    const out = [], walk = i => { for (const c of i.children) { if (c.ClassName === 'Dialog') out.push(c); walk(c); } };
    walk(this.dm.workspace);
    return (this.list = out);
  }
  player() { return this.dm.services.Players && this.dm.services.Players.props.LocalPlayer; }
  // The character's distance to a Dialog's part (Infinity without either).
  distance(d) {
    const lp = this.player(), ch = lp && lp.props.Character, root = ch && ch.props.PrimaryPart, part = d.parent;
    if (!root || !root.props.CFrame || this.players.dead || !part || !isA(part.ClassName, 'BasePart') || !part.props.CFrame) return Infinity;
    const a = root.props.CFrame, b = part.props.CFrame;
    return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
  }
  screen(d, el) {
    const part = d.parent, V = this.gui.view, o = d.props.TriggerOffset, cf = part.props.CFrame;
    const s = V && V.project([cf.x + o.x, cf.y + o.y, cf.z + o.z]);
    if (!s) return null;
    const hw = el ? el.offsetWidth / 2 : 0, hh = el ? el.offsetHeight / 2 : 0;
    if (s.x + hw < 0 || s.x - hw > innerWidth || s.y + hh < 0 || s.y - hh > innerHeight) return null;
    return s;
  }
  badge(d) {
    const el = document.createElement('div');
    el.className = 'cs-ui';
    Object.assign(el.style, { position: 'absolute', width: '38px', height: '38px', borderRadius: '50%', background: UI.paperSolid, display: 'flex', alignItems: 'center', justifyContent: 'center',
      fontWeight: '700', fontSize: '20px', transform: 'translate(-50%, -50%)', pointerEvents: 'auto', cursor: 'pointer', userSelect: 'none', touchAction: 'none', zIndex: '6' });
    el.dataset.dialogBadge = '1';
    el.addEventListener('pointerdown', ev => { ev.stopPropagation(); ev.preventDefault(); this.begin(d); });
    this.root.appendChild(el);
    return el;
  }
  styleBadge(d, el) {
    const sign = SIGN[en(d.props.Purpose)] || '?', tone = TONE[en(d.props.Tone)] || TONE.Neutral;
    if (el.dataset.sign !== sign) { el.textContent = sign; el.dataset.sign = sign; }
    el.style.color = UI.ink; el.style.boxShadow = `0 0 0 3px ${tone}, ${UI.shadow}`;
  }
  // Start talking with a Dialog (the badge's click).
  begin(d) {
    if (this.talk || d.props.InUse || this.distance(d) > d.props.ConversationDistance) return;
    const lp = this.player();
    d.talking = new Set([lp]);
    this.dm.set(d, 'InUse', true);
    this.talk = { dialog: d, at: d, card: this.card(d), linger: 0 };
    this.show(d.props.InitialPrompt, d);
  }
  end() {
    const t = this.talk; if (!t) return;
    this.talk = null;
    t.card.remove();
    t.dialog.talking = new Set();
    if (!t.dialog.destroyed) this.dm.set(t.dialog, 'InUse', false);
  }
  card(d) {
    const el = document.createElement('div');
    el.className = 'cs-ui cs-ui-card';
    el.dataset.dialogCard = '1';
    Object.assign(el.style, { position: 'absolute', maxWidth: '300px', minWidth: '180px', padding: '12px 14px', transform: 'translate(-50%, -100%)', pointerEvents: 'auto', zIndex: '7', userSelect: 'none',
      borderTop: `4px solid ${TONE[en(d.props.Tone)] || TONE.Neutral}` });
    el.innerHTML = `<div data-d="line" style="font-size:15px;line-height:1.35;font-weight:500"></div><div data-d="choices" style="display:flex;flex-direction:column;gap:6px;margin-top:10px"></div>`;
    el.addEventListener('pointerdown', ev => ev.stopPropagation());
    this.root.appendChild(el);
    return el;
  }
  // The NPC's line and what the player can say next (`from`: the Dialog or the DialogChoice just picked).
  show(line, from) {
    const t = this.talk, card = t.card;
    card.querySelector('[data-d=line]').textContent = line || '';
    const box = card.querySelector('[data-d=choices]');
    box.innerHTML = '';
    const choices = from.children.filter(c => c.ClassName === 'DialogChoice');
    const button = (text, goodbye, pick) => {
      const b = document.createElement('button');
      b.className = 'cs-ui-pill'; b.textContent = text; b.dataset.choice = goodbye ? 'goodbye' : text;
      Object.assign(b.style, { padding: '7px 14px', fontSize: '14px', textAlign: 'left', background: goodbye ? 'transparent' : UI.accentSoft, color: goodbye ? UI.muted : UI.ink, border: goodbye ? `1px solid ${UI.line}` : 'none' });
      b.addEventListener('pointerdown', ev => { ev.stopPropagation(); ev.preventDefault(); pick(); });
      box.appendChild(b);
    };
    for (const c of choices) button(c.props.UserDialog, false, () => this.pick(c));
    if (from.props.GoodbyeChoiceActive) button(from.props.GoodbyeDialog || 'Goodbye', true, () => this.end());
    t.at = from; t.linger = box.children.length ? 0 : LINGER;
  }
  pick(choice) {
    const t = this.talk; if (!t || choice.destroyed) return;
    this.dm.fire(t.dialog, 'DialogChoiceSelected', [this.player(), choice]);
    this.show(choice.props.ResponseDialog, choice);
  }
  /** Each frame, after the camera. */
  update(dt) {
    const t = this.talk;
    if (t) {
      const d = t.dialog;
      if (d.destroyed || !d.parent || !this.dialogs().includes(d) || this.distance(d) > d.props.ConversationDistance) this.end();
      else if (t.linger > 0 && (t.linger -= dt) <= 0) this.end();
      else { const s = this.screen(d, null); t.card.style.display = s ? 'block' : 'none'; if (s) { t.card.style.left = s.x + 'px'; t.card.style.top = (s.y - 26) + 'px'; } }
    }
    const want = new Set();
    for (const d of this.dialogs()) {
      if (d.destroyed || d.props.InUse || (this.talk && this.talk.dialog === d)) continue;
      const range = d.props.TriggerDistance > 0 ? Math.min(400, d.props.TriggerDistance) : d.props.ConversationDistance;
      if (this.distance(d) <= range) want.add(d);
    }
    for (const [d, el] of this.badges) if (!want.has(d)) { el.remove(); this.badges.delete(d); }
    for (const d of want) {
      let el = this.badges.get(d);
      if (!el) this.badges.set(d, el = this.badge(d));
      this.styleBadge(d, el);
      const s = this.screen(d, el);
      el.style.display = s ? 'flex' : 'none';
      if (s) { el.style.left = s.x + 'px'; el.style.top = s.y + 'px'; }
    }
  }
}
