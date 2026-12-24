"""Renders one corner of a finished still again and drops it into the raw light: python film/patch.py film/films/x.py x0,y0,x1,y1 [samples]   (pixels from the top left of the full picture)
For small repairs: minutes become seconds. The rest of the picture is kept as it was."""
import importlib.util, os, shutil, sys, time
H = os.path.dirname(os.path.abspath(__file__)); sys.path[:0] = [H, os.path.join(H, 'films')]
import bpy, studio, numpy as np
name = os.path.splitext(os.path.basename(sys.argv[1]))[0]; spec = importlib.util.spec_from_file_location(name, sys.argv[1]); mod = importlib.util.module_from_spec(spec); spec.loader.exec_module(mod); film = studio.Film(name, **mod.FILM); mod.build(film); x0, y0, x1, y1 = map(int, sys.argv[2].split(',')); r = film.scene.render; W, Hh = film.size
if len(sys.argv) > 3: film.scene.cycles.samples = int(sys.argv[3])
r.use_border, r.use_crop_to_border = True, False; r.border_min_x, r.border_max_x, r.border_min_y, r.border_max_y = x0 / W, x1 / W, 1 - y1 / Hh, 1 - y0 / Hh; out = os.path.join(H, '..', 'build', 'film', name); full, part = os.path.join(out, 'still_0001.exr'), os.path.join(out, 'patch.exr'); film.scene.frame_set(1); r.filepath = part; t = time.time(); bpy.ops.render.render(write_still=True)
def px(p): i = bpy.data.images.load(p); i.colorspace_settings.name = 'Non-Color'; a = np.empty(i.size[0] * i.size[1] * 4, np.float32); i.pixels.foreach_get(a); return i, a.reshape(i.size[1], i.size[0], 4)
i, a = px(full); _, b = px(part); shutil.copy(full, full[:-4] + '_before.exr'); e = 10; yy, xx = np.mgrid[0:Hh, 0:W]; d = np.minimum.reduce([xx - x0, x1 - 1 - xx, yy - (Hh - y1), Hh - y0 - 1 - yy]); k = np.clip(d / e, 0, 1)[..., None]; a = a * (1 - k) + b * k; i.pixels.foreach_set(a.astype(np.float32).ravel()); i.filepath_raw = full; i.file_format = 'OPEN_EXR'; i.save(); print(f'patched in {time.time() - t:.0f}s', flush=True)
