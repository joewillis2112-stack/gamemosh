"""Renders a film.  .cache/film/venv/bin/python film/render.py film/films/x.py [options]
  --still 40        one frame (or several: 1,40,80)
  --size 50         percent of the film's size
  --samples 16      fewer is faster and rougher
  --frames 1-48     a part of the film; frames already rendered are kept, so a stopped render carries on
  --out dir         default: build/film/<name>
Prints the time each frame took. film/cut.sh turns the frames into a video."""
import argparse, importlib.util, os, sys, time
sys.path[:0] = [os.path.dirname(os.path.abspath(__file__)), os.path.join(os.path.dirname(os.path.abspath(__file__)), 'films')]  # (a film can use another film's set)
import bpy
import studio

a = argparse.ArgumentParser()
a.add_argument('film'); a.add_argument('--still'); a.add_argument('--size', type=int, default=100); a.add_argument('--samples', type=int)
a.add_argument('--frames'); a.add_argument('--out'); a.add_argument('--save'); a.add_argument('--again', action='store_true')
a = a.parse_args()
name = os.path.splitext(os.path.basename(a.film))[0]
spec = importlib.util.spec_from_file_location(name, a.film)
mod = importlib.util.module_from_spec(spec); spec.loader.exec_module(mod)
t = time.time()
film = studio.Film(name, **getattr(mod, 'FILM', {}))
mod.build(film)
s = film.scene
if a.samples: s.cycles.samples = a.samples
s.render.resolution_percentage = a.size
out = os.path.abspath(a.out or os.path.join(os.path.dirname(__file__), '..', 'build', 'film', name))
os.makedirs(out, exist_ok=True)
if a.save: bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(a.save))
print(f'built in {time.time() - t:.0f}s: {len(s.objects)} objects', flush=True)
if a.still: frames, kind = [int(x) for x in a.still.split(',')], 'still'
else:
    lo, hi = (int(x) for x in a.frames.split('-')) if a.frames else (1, film.frames)
    frames, kind = range(lo, hi + 1), 'frame'
for f in frames:
    path = os.path.join(out, f'{kind}_{f:04d}.png')
    if kind == 'frame' and os.path.exists(path) and not a.again: continue
    t = time.time()
    s.frame_set(f)
    s.render.filepath = path + '.part.png'
    bpy.ops.render.render(write_still=True)
    os.replace(path + '.part.png', path)
    print(f'{kind} {f}: {time.time() - t:.1f}s  {path}', flush=True)
