"""Look at a scanned thing from all sides before using it: python film/turn.py ID [ID ...]  ->  build/film/turn_ID.jpg, eight sides with the `turn=` that shows each.
A thing everybody owns is judged hardest: if a side looks wrong or bare here, it will in the picture."""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy, studio
from PIL import Image, ImageDraw
from mathutils import Vector
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'build', 'film')
for id in sys.argv[1:]:
    f = studio.Film('turn', size=(400, 340), fps=24, seconds=8 / 24, samples=12); f.sky('small_workshop', '8k', strength=2.2, turn=-60); f.box((9, 9, .02), (0, 0, -.01), (0, 0, 0), f.paint((.30, .29, .27), .7)); g = f.model(id, (0, 0, 0), res='4k'); bpy.context.view_layer.update()
    P = [o.matrix_world @ Vector(c) for o in f.scene.objects if o.type == 'MESH' and o.name != 'box' and o.data.materials and len(o.data.vertices) > 8 and max(o.dimensions) < 8 for c in o.bound_box]; r = max(p.length for p in P); mid = Vector((0, 0, max(p.z for p in P) / 2)); f.camera([(0, (0, -3.1 * r, 1.5 * r + mid.z), mid)], lens=50); s = Image.new('RGB', (1600, 680)); d = ImageDraw.Draw(s)
    for k in range(8):
        g.rotation_euler[2] = k * 3.14159 / 4; f.scene.frame_set(1); f.scene.render.filepath = os.path.join(OUT, 'turn.png'); bpy.ops.render.render(write_still=True); s.paste(Image.open(f.scene.render.filepath).convert('RGB'), (k % 4 * 400, k // 4 * 340)); d.text((k % 4 * 400 + 6, k // 4 * 340 + 5), f'turn={k * 45}', fill='yellow')
    s.save(os.path.join(OUT, f'turn_{id}.jpg'), quality=88); print(f'turn_{id}.jpg')
