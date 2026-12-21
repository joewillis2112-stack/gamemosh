// ParticleEmitter2D's particles (runtime/particles2d.js Emitter2D; classes/ParticleEmitter2D.yaml): where they're emitted
// from and toward, how they move (Speed, Acceleration on the parent's axes, Drag, TimeScale), Rate and Lifetime,
// LockedToParent, Size and Squash over the life, the flipbook, FastForward and Clear. (Drawn: test/scenarios/particles2d.mjs.)
import { DataModel, V2, NumberRange, NumberSequence } from '../web/datamodel.js';
import { Emitter2D } from '../web/runtime/particles2d.js';

let fails = 0;
const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fails++; };
const dm = new DataModel();
const F = { cx: 100, cy: 200, w: 50, h: 20, rot: 0 };
const make = (props = {}) => { const i = dm.create('ParticleEmitter2D'); Object.assign(i.props, { EmissionMode: 'Point', Speed: new NumberRange(64), Lifetime: new NumberRange(1), Rate: 0 }, props); return new Emitter2D(i, 5); };
const r2 = v => +v.toFixed(2);
const step = (e, s, f = F) => { for (let i = 0; i < Math.round(s * 60); i++) e.step(1 / 60, f); };

// Point emission, upward at Speed; EmissionAngle turns it clockwise; the parent's Rotation too.
let e = make({ Lifetime: new NumberRange(5) }); e.emit(4, F);
check(e.ps.length === 4 && e.ps.every(p => p.x === 100 && p.y === 200 && r2(p.vx) === 0 && p.vy === -64), `Point, no spread: from the parent's centre, upward at Speed (${JSON.stringify(e.ps[0])})`);
step(e, 0.5);
check(e.ps.every(p => r2(p.y) === 168), `half a second on: 32 up (${r2(e.ps[0].y)})`);
e = make({ EmissionAngle: 90 }); e.emit(1, F);
check(r2(e.ps[0].vx) === 64 && r2(e.ps[0].vy) === 0, `EmissionAngle 90: to the right (${r2(e.ps[0].vx)}, ${r2(e.ps[0].vy)})`);
e = make(); e.emit(1, { ...F, rot: 90 });
check(r2(e.ps[0].vx) === 64 && r2(e.ps[0].vy) === 0, `the parent turned 90 degrees: its "up" points right (${r2(e.ps[0].vx)}, ${r2(e.ps[0].vy)})`);
e = make({ SpreadAngle: 360 }); e.emit(200, F);
const dirs = e.ps.map(p => Math.atan2(p.vx, -p.vy) * 180 / Math.PI), q = [dirs.some(a => a > 135), dirs.some(a => a < -135), dirs.some(a => Math.abs(a) < 45)];
check(q.every(Boolean), `SpreadAngle 360: every way (${q})`);
// Where from: BoundingBox fills the box grown by EmissionSpread; Point's spread is an ellipse; EmissionOffset shifts it.
e = make({ EmissionMode: 'BoundingBox', EmissionSpread: new V2(1, 0) }); e.emit(300, F);
const xs = e.ps.map(p => p.x - 100), ys = e.ps.map(p => p.y - 200);
check(Math.max(...xs) <= 50 && Math.min(...xs) >= -50 && Math.max(...xs) > 40 && Math.max(...ys) <= 10 && Math.min(...ys) >= -10, `BoundingBox with EmissionSpread (1, 0): across twice the width, the height as is (${r2(Math.min(...xs))}..${r2(Math.max(...xs))}, ${r2(Math.min(...ys))}..${r2(Math.max(...ys))})`);
e = make({ EmissionSpread: new V2(1, 1) }); e.emit(300, F);
check(e.ps.every(p => ((p.x - 100) / 25) ** 2 + ((p.y - 200) / 10) ** 2 <= 1.0001), 'Point with EmissionSpread (1, 1): inside the ellipse of the parent\'s size');
e = make({ EmissionOffset: new V2(1, -0.5) }); e.emit(1, F);
check(e.ps[0].x === 150 && e.ps[0].y === 190, `EmissionOffset (1, -0.5): a width right, half a height up (${e.ps[0].x}, ${e.ps[0].y})`);
// Motion: Acceleration (on the parent's axes), Drag, TimeScale.
e = make({ Acceleration: new V2(0, 128), Lifetime: new NumberRange(5) }); e.emit(1, F); step(e, 1);
check(Math.abs(e.ps[0].y - 200) < 0.01 && Math.abs(e.ps[0].vy - 64) < 0.01, `Acceleration (0, 128) against 64 up: back at the start after a second, coming down at 64 (${r2(e.ps[0].y)}, ${r2(e.ps[0].vy)})`);
e = make({ Acceleration: new V2(0, 128), Lifetime: new NumberRange(5) }); e.emit(1, { ...F, rot: 90 }); step(e, 1, { ...F, rot: 90 });
check(Math.abs(e.ps[0].vx + 64) < 0.01 && Math.abs(e.ps[0].vy) < 0.01, `the parent turned 90 degrees: its up is right and its down left, so a second on it moves left at 64 (velocity ${r2(e.ps[0].vx)}, ${r2(e.ps[0].vy)})`);
e = make({ Drag: 0.5, Lifetime: new NumberRange(5) }); e.emit(1, F); step(e, 0.5);
check(Math.abs(e.ps[0].vy + 32) < 0.01, `Drag 0.5: half the speed after half a second (${r2(e.ps[0].vy)})`);
e = make({ TimeScale: 0.5, Lifetime: new NumberRange(5) }); e.emit(1, F); step(e, 0.5);
check(r2(e.ps[0].y) === 184, `TimeScale 0.5: half as far (${r2(e.ps[0].y)})`);
// Rate and Lifetime.
e = make({ Rate: 20, Lifetime: new NumberRange(5) }); step(e, 1);
check(e.ps.length === 20, `Rate 20 for a second: 20 particles (${e.ps.length})`);
e = make({ Rate: 20, Enabled: false }); step(e, 1);
check(e.ps.length === 0, 'Enabled false: none');
e = make({ Rate: 20, Lifetime: new NumberRange(0) }); step(e, 1); e.emit(5, F);
check(e.ps.length === 0, 'a Lifetime of 0 emits none');
e = make({ Lifetime: new NumberRange(1) }); e.emit(3, F); step(e, 1.05);
check(e.ps.length === 0, 'gone at the end of their Lifetime');
// LockedToParent: they move with it; otherwise they stay where they were.
const moved = { ...F, cx: 150 };
e = make({ LockedToParent: true }); e.emit(1, F); const lockedView = e.view(moved)[0];
const free = make(); free.emit(1, F); const freeView = free.view(moved)[0];
check(lockedView.x === 0 && r2(freeView.x) === -50, `the parent moved 50 right: locked particles go with it, free ones stay (${lockedView.x}, ${r2(freeView.x)})`);
// Size and Squash over the life; the flipbook.
e = make({ Size: new NumberSequence([[0, 10, 0], [1, 30, 0]]), Squash: new NumberSequence([[0, 1, 0], [1, 1, 0]]), Lifetime: new NumberRange(2) }); e.emit(1, F); step(e, 1);
const v = e.view(F)[0];
check(r2(v.hw) === 10 && r2(v.hh) === 40, `Size 10 to 30 at mid-life is 20, Squash 1 halves the width and doubles the height (${r2(v.hw)} x ${r2(v.hh)})`);
e = make({ FlipbookLayout: 'Grid2x2', FlipbookFramerate: new NumberRange(1), Lifetime: new NumberRange(5) }); e.emit(1, F); step(e, 1.5);
const fv = e.view(F)[0];
check(fv.cols === 2 && fv.frames[0] === 1 && fv.frames[1] === 2 && r2(fv.frames[2]) === 0.5, `a 2x2 flipbook at 1 frame a second, 1.5 s in: frame 1 blending into 2 (${JSON.stringify(fv.frames)})`);
// FastForward and Clear.
e = make({ Rate: 10, Lifetime: new NumberRange(5) }); e.fastForward(60, F);
check(e.ps.length === 10, `FastForward(60): a second's worth at once (${e.ps.length})`);
e.clear();
check(e.ps.length === 0, 'Clear: none left');
console.log(fails ? `${fails} FAILED` : 'PASS');
