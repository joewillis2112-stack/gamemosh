// PlayerGui.ScreenOrientation and CurrentScreenOrientation (classes/PlayerGui.yaml): the orientation a game asks for and
// the one the device is displaying.
// - CurrentScreenOrientation follows the page each frame: the browser's screen.orientation.type where it has one
//   (portrait: Portrait; landscape-primary: LandscapeRight; landscape-secondary: LandscapeLeft, UNSURE which side Roblox
//   calls which), else the window's shape (wider than tall: LandscapeRight).
// - ScreenOrientation, when a script sets it, asks the browser to lock to it (Portrait: portrait; LandscapeLeft,
//   LandscapeRight, LandscapeSensor: landscape; Sensor: any). Browsers allow that only in some cases (Android, full
//   screen); a refusal is ignored (OURS: the page can't turn the phone otherwise).
const LOCK = { Portrait: 'portrait', LandscapeLeft: 'landscape-secondary', LandscapeRight: 'landscape-primary', LandscapeSensor: 'landscape', Sensor: 'any' };

export function currentOrientation(win = globalThis) {
  const type = win.screen && win.screen.orientation && win.screen.orientation.type;
  if (type) return type.startsWith('portrait') ? 'Portrait' : type === 'landscape-secondary' ? 'LandscapeLeft' : 'LandscapeRight';
  return (win.innerWidth || 1) >= (win.innerHeight || 0) ? 'LandscapeRight' : 'Portrait';
}

export class ScreenOrientationSync {
  constructor(dm, win = globalThis) {
    this.dm = dm; this.win = win;
    dm.watch((inst, key) => {
      if (key !== 'ScreenOrientation' || inst.ClassName !== 'PlayerGui') return;
      const o = win.screen && win.screen.orientation, want = LOCK[String(inst.props.ScreenOrientation && inst.props.ScreenOrientation.name || inst.props.ScreenOrientation)];
      if (o && o.lock && want) { try { const p = o.lock(want); if (p && p.catch) p.catch(() => {}); } catch { /* not allowed here */ } }
    });
  }
  update() {
    const pl = this.dm.services.Players && this.dm.services.Players.props.LocalPlayer, pg = pl && pl.children.find(c => c.ClassName === 'PlayerGui');
    if (!pg) return;
    const now = currentOrientation(this.win);
    if (pg.props.CurrentScreenOrientation !== now) this.dm.set(pg, 'CurrentScreenOrientation', now);
  }
}
