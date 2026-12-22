"""A small flame solver: hot gas on a grid (Stam's stable fluids with vorticity confinement), burning fuel as it rises.
Writes one OpenVDB file a frame with two grids: 'flame' (0..1, how hard it burns there) and 'density' (soot).
Called by Film.fire(); Blender's own fluid solver doesn't run in the pip build (its LevelsetGrid binding is broken)."""
import glob, os, sys
from concurrent.futures import ThreadPoolExecutor
import numpy as np
from scipy.fft import irfftn, rfftn
from scipy.ndimage import map_coordinates


pool = ThreadPoolExecutor(4)


def simulate(folder, size=.25, height=1.2, res=112, frames=48, fps=24, warm=40, wind=(0, 0), lift=11.0, burn=2.0, curl=.42, seed=0, substeps=3, write=None):
    dx = height / res
    n = int(round(size * 4.4 / dx / 8)) * 8
    nz = int(round(height / dx / 8)) * 8
    shape = (n, n, nz)
    rng = np.random.default_rng(seed)
    F = np.float32
    g = np.meshgrid(*[np.arange(k, dtype=F) for k in shape], indexing='ij')
    x, y, z = (g[0] - n / 2 + .5) * dx, (g[1] - n / 2 + .5) * dx, (g[2] + .5) * dx
    u = [np.zeros(shape, F) for _ in range(3)]
    fuel, heat, soot = (np.zeros(shape, F) for _ in range(3))
    k = [np.fft.fftfreq(n), np.fft.fftfreq(n), np.fft.rfftfreq(nz)]
    k = [np.sin(2 * np.pi * a).astype(F) for a in k]                    # matches the central differences below
    kx, ky, kz = k[0][:, None, None], k[1][None, :, None], k[2][None, None, :]
    k2 = kx * kx + ky * ky + kz * kz; k2[k2 < 1e-6] = np.inf
    # Still air at the sides and the lid, so nothing wraps round.
    edge = np.minimum.reduce([g[0], n - 1 - g[0], g[1], n - 1 - g[1]]) / (n * .10)
    calm = np.clip(edge, 0, 1) * np.clip((nz - 1 - g[2]) / (nz * .10), 0, 1)
    calm = (calm * calm * (3 - 2 * calm)).astype(F)
    # The bed: several tongues that surge and die on their own.
    beds = [(size * .62 * np.sqrt(rng.random()) * np.array([np.cos(a), np.sin(a)]), size * rng.uniform(.26, .42), rng.uniform(1.1, 2.4), rng.random() * 9) for a in np.arange(7) * 2.4]
    dt = 1 / fps / substeps
    diff = lambda f, a: (np.roll(f, -1, a) - np.roll(f, 1, a)) * .5

    def project():
        U = [rfftn(c, workers=4) for c in u]
        d = (kx * U[0] + ky * U[1] + kz * U[2]) / k2
        for i, kk in enumerate((kx, ky, kz)): u[i] = irfftn(U[i] - kk * d, s=shape, workers=4).astype(F)

    def sharp(f):                                                       # MacCormack: undoes most of the blur of one step
        a = map_coordinates(f, back, order=1, mode='nearest', output=F)
        b = map_coordinates(a, ahead, order=1, mode='nearest', output=F)
        r = a + .5 * (f - b)
        near = np.maximum.reduce([np.abs(np.roll(a, 1, i) - a) for i in range(3)] + [np.abs(np.roll(a, -1, i) - a) for i in range(3)])
        return np.clip(r, a - near, a + near).astype(F)

    for step in range((warm + frames) * substeps):
        t = step * dt
        src = np.zeros(shape, F)
        for (c, r, rate, ph) in beds:
            k_ = .62 + .38 * np.sin(rate * t * 2.3 + ph) + .25 * np.sin(rate * t * 5.1 + 2 * ph)
            if k_ <= 0: continue
            d2 = ((x - c[0]) ** 2 + (y - c[1]) ** 2) / (r * r)
            src = np.maximum(src, k_ * np.exp(-d2 * 1.6) * (z < .07))
        src *= .75 + .5 * rng.random(shape, dtype=F)
        fuel = np.maximum(fuel, np.clip(src * 1.15, 0, 1)); heat = np.maximum(heat, np.clip(src, 0, 1))
        # Forces: hot gas rises, wind leans it, confinement keeps its curls.
        u[2] += dt * lift * heat
        u[0] += dt * wind[0] * 9 * heat; u[1] += dt * wind[1] * 9 * heat
        w = [diff(u[2], 1) - diff(u[1], 2), diff(u[0], 2) - diff(u[2], 0), diff(u[1], 0) - diff(u[0], 1)]
        m = np.sqrt(w[0] ** 2 + w[1] ** 2 + w[2] ** 2)
        e = [diff(m, i) for i in range(3)]; l = np.sqrt(e[0] ** 2 + e[1] ** 2 + e[2] ** 2) + 1e-5
        e = [c / l for c in e]
        c = curl * dt * 24
        u[0] += c * (e[1] * w[2] - e[2] * w[1]); u[1] += c * (e[2] * w[0] - e[0] * w[2]); u[2] += c * (e[0] * w[1] - e[1] * w[0])
        for i in range(3): u[i] *= calm
        u[2][:, :, :2] = np.maximum(u[2][:, :, :2], 0)
        project()
        s = dt / dx
        back, ahead = [g[i] - u[i] * s for i in range(3)], [g[i] + u[i] * s for i in range(3)]
        *vel, fuel, heat, soot = pool.map(sharp, [*u, fuel, heat, soot])
        u[:] = vel
        lost = np.minimum(fuel, burn * dt * (.55 + 1.3 * (1 - fuel)))         # wisps die faster than the core
        fuel = np.clip(fuel - lost, 0, 1) * calm
        heat = np.clip(heat * (1 - .55 * dt) - .25 * dt, 0, 1.2) * calm
        soot = np.clip(soot * (1 - 1.1 * dt) + lost * .35 * (fuel < .35), 0, 1) * calm
        frame = step // substeps - warm + 1
        if step % substeps == substeps - 1 and frame >= 0:
            f = np.clip(fuel * 1.05 - .03, 0, 1)
            (write or vdb)(os.path.join(folder, f'fire_{frame:04d}.vdb'), dict(flame=f * calm, density=soot), dx, (-n / 2 * dx, -n / 2 * dx, 0))


def vdb(path, grids, dx, origin):
    try: import openvdb
    except ImportError:                                                 # bpy keeps its copy in its own folder
        import bpy
        sys.path += glob.glob(os.path.join(bpy.utils.resource_path('LOCAL'), 'python', 'lib', 'python3*', 'site-packages'))
        import openvdb
    out = []
    for name, a in grids.items():
        v = openvdb.FloatGrid(); v.name = name
        v.copyFromArray(a.astype(np.float32), tolerance=.004)
        v.transform = openvdb.createLinearTransform([[dx, 0, 0, 0], [0, dx, 0, 0], [0, 0, dx, 0], [*origin, 1]])
        v.gridClass = openvdb.GridClass.FOG_VOLUME
        out.append(v)
    openvdb.write(path, out)


if __name__ == '__main__':                                              # a quick look: columns through the flame, 12 moments
    import time
    from PIL import Image
    shots, t = [], time.time()
    def look(p, grids, dx, o):
        a = grids['flame']; s = (a ** 1.8).sum(1) * dx * 9
        rgb = np.stack([1 - np.exp(-s * q) for q in (6, 2.0, .5)], -1)
        shots.append((np.flipud(rgb.transpose(1, 0, 2)) * 255).astype(np.uint8))
    simulate('', frames=36, warm=30, res=int(sys.argv[2]) if len(sys.argv) > 2 else 72, write=look)
    Image.fromarray(np.hstack(shots[::3])).resize((1500, 1500 * shots[0].shape[0] // (12 * shots[0].shape[1] if len(shots[::3]) == 12 else len(shots[::3]) * shots[0].shape[1]))).save(sys.argv[1])
    print(f'{time.time() - t:.0f}s', len(shots), 'frames', shots[0].shape)
