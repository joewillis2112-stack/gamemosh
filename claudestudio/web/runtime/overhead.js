// The name and health bar over each Humanoid (Roblox draws them itself, over a Model's part named "Head"; the old trick
// of a Model with a Humanoid and a Head to label a part relies on it). Claude Studio's own look (runtime/uikit.js): the
// name on a small paper pill in Lexend, the health in a teal bar (coral when low) under it. Not Roblox's white
// outlined text or its green bar.
// Roblox's docs list the members with no prose (checked 2026-12-01), so the rules here are its known behaviour, and the
// parts I don't know are marked:
// - Who: every Humanoid whose parent is a Model in the Workspace with a BasePart child named "Head", but not the local
//   player's own character. Its text: Humanoid.DisplayName, or the Model's Name when that is empty.
// - How far (DisplayDistanceType): Viewer, the local character's Humanoid's NameDisplayDistance / HealthDisplayDistance
//   (the LocalPlayer's when there's no character); Subject, its own; None, never. 0 hides. Measured from the camera to
//   the head (I don't know whether Roblox measures from the camera or the viewer's character).
// - Health (HealthDisplayType): DisplayWhenDamaged while Health < MaxHealth; AlwaysOn; AlwaysOff.
// - Behind something (NameOcclusion, the subject's own: I don't know whether Roblox reads the viewer's): OccludeAll
//   hides it while a part stands between the camera and the head; EnemyOcclusion only for enemies (a character not on
//   the local player's team; an NPC counts as one); NoOcclusion never.
// - OURS: it fades out over the last 10% of its distance; nearer tags draw over farther ones.
import { UI, injectKit } from './uikit.js';
import { occlusionStale } from './gui.js';

const en = v => (v && v.name) || v;
const FADE = 0.1;

export class Overhead {
  constructor(dm, players, gui) {
    Object.assign(this, { dm, players, gui });
    injectKit();
    this.layer = document.createElement('div');
    Object.assign(this.layer.style, { position: 'absolute', left: '0', top: '0', width: '100%', height: '100%', zIndex: '0', pointerEvents: 'none' });
    gui.root.insertBefore(this.layer, gui.root.firstChild); // under SurfaceGuis, billboards and ScreenGuis
    this.tags = new Map(); // humanoid -> { el, pill, name, bar, fill }
    this.list = []; this.scan = 0; this.clock = 0;
    this.occ = new Map(); // humanoid -> { t, hid }: the last occlusion ray's answer
  }
  // Humanoids that can show a name: [humanoid, model, head], found in the Workspace's Models and Folders (a few times
  // a second: placing them is per frame).
  subjects() {
    const out = [], mine = this.players.model;
    const walk = i => {
      for (const c of i.children) {
        if (c.ClassName !== 'Model' && c.ClassName !== 'Folder') continue;
        if (c.ClassName === 'Model' && c !== mine) {
          const hum = c.children.find(x => x.ClassName === 'Humanoid'), head = hum && c.children.find(x => x.props.Name === 'Head' && x.props.CFrame && x.props.Size);
          if (head) out.push([hum, c, head]);
        }
        walk(c);
      }
    };
    walk(this.dm.workspace);
    return out;
  }
  tag() {
    const el = document.createElement('div');
    el.className = 'cs-ui';
    Object.assign(el.style, { position: 'absolute', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '3px', transform: 'translate(-50%, -100%)', whiteSpace: 'nowrap', userSelect: 'none' });
    el.innerHTML = `<div data-p="pill" style="display:flex;align-items:center;background:${UI.paper};border-radius:999px;padding:2px 9px;font-weight:600;font-size:13px;line-height:18px;box-shadow:0 2px 6px rgba(20,14,8,0.25)">`
      + `<span data-p="name"></span></div>`
      + `<div data-p="bar" style="width:58px;height:7px;border-radius:4px;background:rgba(42,36,32,0.55);box-shadow:0 0 0 1.5px ${UI.paperSolid};overflow:hidden">`
      + `<div data-p="fill" style="height:100%;border-radius:4px;background:${UI.teal}"></div></div>`;
    const q = p => el.querySelector(`[data-p=${p}]`);
    this.layer.appendChild(el);
    return { el, pill: q('pill'), name: q('name'), bar: q('bar'), fill: q('fill') };
  }
  // Whether the local player counts `model` as an enemy (EnemyOcclusion): not both on the same team.
  enemy(model) {
    const P = this.dm.service('Players'), me = P.props.LocalPlayer, them = P.children.find(p => p.props.Character === model);
    if (!me || !them) return true;
    return me.props.Neutral || them.props.Neutral || me.props.Team !== them.props.Team;
  }
  /** Each frame, after the camera. */
  update(dt) {
    const V = this.gui.view;
    this.clock += dt;
    if ((this.scan -= dt) <= 0) { this.scan = 0.25; this.list = this.subjects(); const live = new Set(this.list.map(s => s[0])); for (const h of [...this.occ.keys()]) if (!live.has(h)) this.occ.delete(h); }
    const eye = V && V.eye && V.eye(), viewer = this.players.hasCharacter ? this.players.humanoid : this.dm.service('Players').props.LocalPlayer;
    const seen = new Set();
    for (const [hum, model, head] of this.list) {
      if (hum.destroyed || head.destroyed || !model.parent || hum.parent !== model || head.parent !== model || !eye) continue;
      const H = hum.props, kind = en(H.DisplayDistanceType);
      if (kind === 'None') continue;
      const from = kind === 'Subject' ? H : (viewer ? viewer.props : H);
      const cf = head.props.CFrame, at = [cf.x, cf.y + head.props.Size.y / 2 + 0.4, cf.z];
      const d = Math.hypot(at[0] - eye[0], at[1] - eye[1], at[2] - eye[2]);
      const nameD = from.NameDisplayDistance, healthD = from.HealthDisplayDistance;
      const ht = en(H.HealthDisplayType), hurt = H.MaxHealth > 0 && H.Health < H.MaxHealth;
      const showName = nameD > 0 && d <= nameD, showHealth = ht !== 'AlwaysOff' && (ht === 'AlwaysOn' || hurt) && healthD > 0 && d <= healthD;
      if (!showName && !showHealth) continue;
      const occ = en(H.NameOcclusion);
      if ((occ === 'OccludeAll' || (occ === 'EnemyOcclusion' && this.enemy(model))) && this.hidden(hum, eye, at, model)) continue;
      const s = V.project(at);
      if (!s || s.x < -100 || s.x > innerWidth + 100 || s.y < -60 || s.y > innerHeight + 60) continue;
      let t = this.tags.get(hum);
      if (!t) this.tags.set(hum, t = this.tag());
      seen.add(hum);
      const text = H.DisplayName || model.props.Name;
      if (t.name.textContent !== text) t.name.textContent = text;
      t.pill.style.display = showName ? 'flex' : 'none';
      t.bar.style.display = showHealth ? 'block' : 'none';
      const frac = H.MaxHealth > 0 ? Math.max(0, Math.min(1, H.Health / H.MaxHealth)) : 0;
      t.frac = frac; t.showName = showName; t.showHealth = showHealth; t.d = d;
      t.fill.style.width = (frac * 100).toFixed(1) + '%';
      t.fill.style.background = frac < 1 / 3 ? UI.accent : UI.teal;
      const far = Math.max(showName ? nameD : 0, showHealth ? healthD : 0);
      t.el.style.opacity = String(Math.max(0, Math.min(1, (far - d) / (far * FADE))));
      t.el.style.left = s.x + 'px'; t.el.style.top = s.y + 'px';
      t.el.style.zIndex = String(Math.max(0, 100000 - Math.round(d * 10))); // nearer above farther
      t.el.style.display = 'flex';
    }
    for (const [hum, t] of [...this.tags]) if (!seen.has(hum)) { if (hum.destroyed || !this.list.some(s => s[0] === hum)) { t.el.remove(); this.tags.delete(hum); } else t.el.style.display = 'none'; }
  }
  // Whether a part stands between the camera and the head: a ray through the Workspace, so asked ten times a second
  // per Humanoid, and at once after a cut (as BillboardGuis are: runtime/gui.js occlusionStale).
  hidden(hum, eye, at, model) {
    const now = this.clock, c = this.occ.get(hum);
    if (!occlusionStale(c, now, eye, at)) return c.hid;
    const hid = this.gui.view.occluded(eye, at, [model]);
    this.occ.set(hum, { t: now, eye, at, hid });
    return hid;
  }
  /** What's drawn (tests): each shown tag's text, whether its name and bar show, health fraction, page place. */
  state() {
    return [...this.tags].filter(([, t]) => t.el.style.display !== 'none').map(([hum, t]) => {
      const r = t.el.getBoundingClientRect();
      return { name: t.name.textContent, nameShown: t.showName, health: t.showHealth ? t.frac : null, fill: t.fill.style.background, x: Math.round(r.left + r.width / 2), y: Math.round(r.bottom), opacity: +t.el.style.opacity };
    });
  }
}
