// Walking and looking, by touch (left thumb walks, right thumb looks) or by keyboard and mouse. read() gives this frame's
// { x, y, run, turn, tilt }; act is called for the action key. Push the thumb past the ring, or hold Shift, to run.
export function createControls(el, { act = () => {}, touch = matchMedia('(pointer: coarse)').matches } = {}) {
  const keys = new Set(), C = { touch, on: false, stick: null, turn: 0, tilt: 0, sense: 1 }; let look = null;
  const R = 52, ring = document.createElement('div'); ring.className = 'ring'; ring.innerHTML = '<i></i>'; ring.hidden = true; el.append(ring);
  const turnBy = (dx, dy, k) => { C.turn += dx * k * C.sense; C.tilt -= dy * k * C.sense * .85; };
  el.addEventListener('pointerdown', e => {
    if (!C.on || e.target.closest('button')) return; e.preventDefault();
    if (e.pointerType === 'mouse') { if (document.pointerLockElement !== el) { try { const p = el.requestPointerLock(); if (p && p.catch) p.catch(() => {}); } catch { /* (dragging works too) */ } } look = { id: e.pointerId, x: e.clientX, y: e.clientY }; el.setPointerCapture?.(e.pointerId); return; }
    C.touch = true; if (e.clientX < innerWidth * .45 && !C.stick) { C.stick = { id: e.pointerId, x0: e.clientX, y0: e.clientY, x: 0, y: 0 }; ring.hidden = false; ring.style.left = e.clientX + 'px'; ring.style.top = e.clientY + 'px'; ring.firstChild.style.transform = ''; }
    else if (!look) look = { id: e.pointerId, x: e.clientX, y: e.clientY };
  });
  el.addEventListener('pointermove', e => {
    if (!C.on) return; if (document.pointerLockElement === el) return turnBy(e.movementX, e.movementY, .0022);
    if (C.stick && e.pointerId === C.stick.id) { let x = e.clientX - C.stick.x0, y = e.clientY - C.stick.y0; const d = Math.hypot(x, y), k = d > R * 1.35 ? R * 1.35 / d : 1; x *= k; y *= k; C.stick.x = x / R; C.stick.y = -y / R; C.stick.far = d > R * 1.2; ring.classList.toggle('far', C.stick.far); ring.firstChild.style.transform = `translate(${x}px,${y}px)`; }
    else if (look && e.pointerId === look.id) { turnBy(e.clientX - look.x, e.clientY - look.y, e.pointerType === 'mouse' ? .004 : .0062); look.x = e.clientX; look.y = e.clientY; }
  });
  const up = e => { if (C.stick && e.pointerId === C.stick.id) { C.stick = null; ring.hidden = true; } if (look && e.pointerId === look.id) look = null; };
  addEventListener('pointerup', up); addEventListener('pointercancel', up);
  addEventListener('keydown', e => { if (!C.on) return; keys.add(e.code); if (['KeyE', 'Space', 'Enter'].includes(e.code) && !e.repeat) { e.preventDefault(); act(); } if (e.code.startsWith('Arrow')) e.preventDefault(); }); addEventListener('keyup', e => keys.delete(e.code)); addEventListener('blur', () => keys.clear());
  C.read = dt => { const k = (...c) => c.some(x => keys.has(x)) ? 1 : 0; let x = k('KeyD') - k('KeyA'), y = k('KeyW', 'ArrowUp') - k('KeyS', 'ArrowDown'), run = !!k('ShiftLeft', 'ShiftRight'); C.turn += (k('ArrowRight') - k('ArrowLeft')) * dt * 1.9; if (C.stick) { x = C.stick.x; y = C.stick.y; run = C.stick.far; } const o = { x, y, run, turn: C.turn, tilt: C.tilt }; C.keys = keys; C.turn = C.tilt = 0; return o; };
  C.release = () => { C.stick = look = null; ring.hidden = true; keys.clear(); if (document.pointerLockElement === el) document.exitPointerLock(); };
  return C;
}
