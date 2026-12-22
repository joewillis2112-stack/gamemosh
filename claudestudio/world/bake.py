"""A film set to a place a game can draw: .cache/film/venv/bin/python world/bake.py NAME [--draft] [--only step,step]
Steps: set (geometry, one texture atlas), light (the light of each group, bounces and all, apart), ground, pano (what lies
beyond), fire (a flame's frames), parts (loose things). Everything lands in build/world/NAME; world/pack.py packs it.

The atlas holds the whole set, so the game draws it in one call. Colour, normal and roughness are read off the materials
as light they give out, so any Blender material works."""
import argparse, importlib.util, json, math, os, struct, sys, time
HERE = os.path.dirname(os.path.abspath(__file__)); STUDIO = os.path.dirname(HERE)
sys.path[:0] = [os.path.join(STUDIO, 'film'), os.path.join(STUDIO, 'film', 'films')]
import bpy
import numpy as np
from mathutils import Matrix, Vector
from studio import CACHE, ROOT, Film

a = argparse.ArgumentParser(); a.add_argument('name'); a.add_argument('--draft', action='store_true'); a.add_argument('--only', default='set,light,ground,pano,fire,parts'); a = a.parse_args()
steps, DIR = a.only.split(','), os.path.join(HERE, 'games', a.name); sys.path.insert(0, DIR)
OUT = os.path.join(STUDIO, 'build', 'world', a.name); os.makedirs(OUT, exist_ok=True)
import place
ATLAS, LIGHT, SAMPLES = (2048, 512, 12) if a.draft else (4096, 2048, 48)
T0 = time.time()
def say(*x): print(f'[{time.time() - T0:5.0f}s]', *x, flush=True)


def new_film(size=(64, 64), samples=16):
    f = Film(a.name, size=size, seconds=6, samples=samples, exposure=place.EXPOSURE); f.scene.cycles.use_denoising = False
    return f


def save(name, img):
    """float rows, bottom first (Blender's order), to .npy top first"""
    np.save(os.path.join(OUT, name + '.npy'), img[::-1].astype(np.float32)); say('saved', name, img.shape)


def meshes(film):
    """Every shape in the scene as its own plain mesh, in the world's place but with its own object space (its wood grain)."""
    dg, out = bpy.context.evaluated_depsgraph_get(), []
    for o in list(film.scene.objects):
        if o.type not in ('MESH', 'CURVE') or o.hide_render: continue
        e = o.evaluated_get(dg); m = bpy.data.meshes.new_from_object(e, preserve_all_data_layers=True, depsgraph=dg)
        if not m.polygons: continue
        n = bpy.data.objects.new(o.name, m); n.matrix_world = o.matrix_world.copy(); film.scene.collection.objects.link(n); out.append(n)
        if len(m.polygons) > 9000: d = n.modifiers.new('fewer', 'DECIMATE'); d.ratio = 9000 / len(m.polygons)
    for o in list(film.scene.objects):
        if o not in out and o.type != 'LIGHT': bpy.data.objects.remove(o)
    return out


def only(objs, active=None):
    bpy.context.view_layer.update()
    for o in bpy.context.scene.objects: o.select_set(False)
    for o in objs: o.select_set(True)
    bpy.context.view_layer.objects.active = active or objs[0]


def source(node_input):
    """What feeds a socket: (its socket or None, its plain value)."""
    return (node_input.links[0].from_socket if node_input.is_linked else None), getattr(node_input, 'default_value', None)


def show(mat, what):
    """Makes a material give out one of its own properties as light."""
    t = mat.node_tree; n, l = t.nodes, t.links
    out = next(x for x in n if x.type == 'OUTPUT_MATERIAL' and x.is_active_output)
    if 'keep' not in mat: mat['keep'] = out.inputs[0].links[0].from_node.name; mat['keep_s'] = out.inputs[0].links[0].from_socket.name
    b = next((x for x in n if x.type == 'BSDF_PRINCIPLED'), None) or next((x for x in n if x.type == 'GROUP'), None)
    e = n.get('show') or n.new('ShaderNodeEmission'); e.name = 'show'; e.inputs[1].default_value = 1
    for k in list(e.inputs[0].links): l.remove(k)
    if what == 'color':
        s, v = source(b.inputs['Base Color'] if b and 'Base Color' in b.inputs else next(x for x in n if x.type == 'BSDF_DIFFUSE').inputs[0])
        l.new(s, e.inputs[0]) if s else setattr(e.inputs[0], 'default_value', v)
    elif what == 'normal':
        i = next((b.inputs[k] for k in ('Normal',) if b and k in b.inputs), None) or next(x for x in n if x.type == 'BSDF_DIFFUSE').inputs['Normal']
        s, _ = source(i); s = s or (n.get('geo') or n.new('ShaderNodeNewGeometry')).outputs['Normal']
        if not n.get('turn'):                                                        # from the thing's own space to the world's
            n.new('ShaderNodeCombineXYZ').name = 'turn'
            for k in range(3):
                at, dot = n.new('ShaderNodeAttribute'), n.new('ShaderNodeVectorMath'); at.attribute_name = f'turn{k}'; dot.operation = 'DOT_PRODUCT'; dot.name = f'dot{k}'
                l.new(at.outputs['Vector'], dot.inputs[1]); l.new(dot.outputs['Value'], n['turn'].inputs[k])
        for k in range(3): l.new(s, n[f'dot{k}'].inputs[0])
        s = n['turn'].outputs[0]
        m = n.get('halve') or n.new('ShaderNodeVectorMath'); m.name = 'halve'; m.operation = 'MULTIPLY_ADD'; m.inputs[1].default_value = m.inputs[2].default_value = (.5, .5, .5)
        l.new(s, m.inputs[0]); l.new(m.outputs[0], e.inputs[0])
    else:                                                                           # rough, metal, glow
        c = n.get('three') or n.new('ShaderNodeCombineColor'); c.name = 'three'
        for k in range(3):
            for x in list(c.inputs[k].links): l.remove(x)
        if b and 'Roughness' in b.inputs:
            for k, name in enumerate(('Roughness', 'Metallic')): s, v = source(b.inputs[name]); l.new(s, c.inputs[k]) if s else setattr(c.inputs[k], 'default_value', v)
            c.inputs[2].default_value = min(1, b.inputs['Emission Strength'].default_value / 60) if b.inputs['Emission Strength'].default_value > .6 else 0
        else: c.inputs[0].default_value, c.inputs[1].default_value, c.inputs[2].default_value = .95, 0, 0
        l.new(c.outputs[0], e.inputs[0])
    l.new(e.outputs[0], out.inputs[0])


def back(mat):
    if 'keep' in mat: t = mat.node_tree; out = next(x for x in t.nodes if x.type == 'OUTPUT_MATERIAL' and x.is_active_output); t.links.new(t.nodes[mat['keep']].outputs[mat['keep_s']], out.inputs[0])


def bake_to(objs, img, kind='EMIT', samples=1, margin=6, **k):
    s = bpy.context.scene; s.cycles.samples = samples
    for m in {m for o in objs for m in o.data.materials}:
        n = m.node_tree.nodes; i = n.get('target') or n.new('ShaderNodeTexImage'); i.name = 'target'; i.image = img; n.active = i
    only(objs); bpy.ops.object.bake(type=kind, margin=margin, use_clear=False, **k)


def pixels(img): p = np.empty(img.size[0] * img.size[1] * 4, np.float32); img.pixels.foreach_get(p); return p.reshape(img.size[1], img.size[0], 4)[:, :, :3]


def picture(name, size): i = bpy.data.images.new(name, size, size, float_buffer=True, alpha=False); i.colorspace_settings.name = 'Non-Color'; return i


def dump(name, o, uv='atlas'):
    """Triangles to a small file: positions, normals, uv."""
    m = o.data; m.calc_loop_triangles(); L_ = len(m.loops)
    v = np.empty(len(m.vertices) * 3, np.float32); m.vertices.foreach_get('co', v); v = v.reshape(-1, 3); w = np.array(o.matrix_world); v = v @ w[:3, :3].T + w[:3, 3]
    vi = np.empty(L_, np.int32); m.loops.foreach_get('vertex_index', vi); nr = np.empty(L_ * 3, np.float32); m.corner_normals.foreach_get('vector', nr); nr = nr.reshape(-1, 3) @ np.linalg.inv(w[:3, :3])
    u = np.empty(L_ * 2, np.float32); m.uv_layers[uv].uv.foreach_get('vector', u); u = u.reshape(-1, 2)
    tri = np.empty(len(m.loop_triangles) * 3, np.int32); m.loop_triangles.foreach_get('loops', tri)
    nr /= np.linalg.norm(nr, axis=1, keepdims=True) + 1e-9
    key = np.concatenate([vi[:, None], np.round(nr * 60), np.round(u * 8192)], 1).astype(np.int64); _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
    np.savez(os.path.join(OUT, name + '.npz'), pos=v[vi[first]], nor=nr[first], uv=u[first], idx=inv.reshape(-1)[tri]); say(name, len(first), 'points', len(tri) // 3, 'triangles')


def light_from(film, group):
    """Leaves only one group of light burning."""
    for o in film.scene.objects:
        if o.type == 'LIGHT': o.hide_render = o.get('lights') != group; o.data.animation_data_clear(); o.data.energy = o.get('power', o.data.energy)
    w = film.scene.world
    if group == 'sky': film.sky(**{k: v for k, v in place.SKIES['dusk'].items()}, res='1k')
    else: w.node_tree.nodes.clear()


def ground_mesh(film, n=400):
    S = place.SIZE; at = lambda i: (i / n - .5) * S
    v = [(at(i), at(j), place.height(at(i), at(j))) for j in range(n + 1) for i in range(n + 1)]
    m = film.material('grass_path_2', 2.6, res='1k', tint=(.95, .74, .52), dark=.42)
    o = film.mesh('ground', v, [(j * (n + 1) + i, j * (n + 1) + i + 1, (j + 1) * (n + 1) + i + 1, (j + 1) * (n + 1) + i) for j in range(n) for i in range(n)], m, smooth=True, uvs=[(x / S + .5, y / S + .5) for x, y, z in v])
    o.data.uv_layers[0].name = 'atlas'; return o


def unwrap(objs):
    """One atlas for everything: a scan keeps its own cuts, our own shapes are cut by angle."""
    ours = []
    for o in objs:
        m = o.data; scan = any(x.type == 'TEX_IMAGE' and not (x.projection == 'BOX') for mt in m.materials if mt for x in mt.node_tree.nodes) and m.uv_layers
        for l in list(m.uv_layers)[1:]: m.uv_layers.remove(l)
        if m.uv_layers: m.uv_layers[0].name = 'src'
        else: m.uv_layers.new(name='src')
        m.uv_layers['src'].active_render = True; k = m.uv_layers.new(name='atlas'); m.uv_layers.active = k
        if not scan: ours.append(o)
    only(ours); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.smart_project(angle_limit=math.radians(62), island_margin=0, scale_to_bounds=False); bpy.ops.object.mode_set(mode='OBJECT')
    only(objs); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.select_all(action='SELECT'); bpy.ops.uv.average_islands_scale()
    bpy.ops.uv.pack_islands(margin=.0009, rotate=True, scale=True, shape_method='AABB'); bpy.ops.object.mode_set(mode='OBJECT')


if {'set', 'light', 'ground'} & set(steps):
    film = new_film(); place.build(film); bpy.context.view_layer.update()
    objs = meshes(film)
    for o in objs:                                                                  # a material that does nothing special stands in for a missing one
        if not o.data.materials: o.data.materials.append(film.paint((.3, .3, .3)))
        for i in range(len(o.data.materials)):
            if o.data.materials[i] is None: o.data.materials[i] = film.paint((.3, .3, .3))
    for o in objs:
        if o.modifiers: only([o]); bpy.ops.object.modifier_apply(modifier='fewer')
    say(len(objs), 'things', sum(len(o.data.polygons) for o in objs), 'faces'); unwrap(objs); say('unwrapped')
    film.scene.render.bake.use_pass_direct = film.scene.render.bake.use_pass_indirect = True
    if 'set' in steps:
        mats = {m for o in objs for m in o.data.materials}
        # All of them stacked at the middle, unturned, as one: textures laid by a thing's own space stay right, and Blender
        # sets up once and not once a thing. Nothing is lit here, so standing in each other doesn't matter.
        flat = []
        for o in objs:
            c = o.copy(); c.data = o.data.copy(); r = o.matrix_world.to_3x3().normalized(); c.matrix_world = Matrix(); film.scene.collection.objects.link(c); flat.append(c)
            for k in range(3): at = c.data.attributes.new(f'turn{k}', 'FLOAT_VECTOR', 'POINT'); at.data.foreach_set('vector', np.tile(np.array(r[k], np.float32), len(c.data.vertices)))
        only(flat); bpy.ops.object.join(); flat = bpy.context.view_layer.objects.active
        for o in objs: o.hide_render = True
        for what in ('color', 'normal', 'surface'):
            for m in mats: show(m, what)
            size = ATLAS if what == 'color' else ATLAS // 2; img = picture(what, size); bake_to([flat], img, samples=4 if what == 'color' else 2); save('set_' + what, pixels(img))
        for m in mats: back(m)
        bpy.data.objects.remove(flat)
        for o in objs: o.hide_render = False
    only(objs); bpy.ops.object.join(); one = bpy.context.view_layer.objects.active; one.name = 'set'
    if 'set' in steps: dump('set', one)
    ground = ground_mesh(film)
    for m in one.data.materials:                                                    # what glows is drawn by the game, not baked into a layer
        for x in m.node_tree.nodes:
            if x.type == 'BSDF_PRINCIPLED': x.inputs['Emission Strength'].default_value = 0
    if 'light' in steps:
        for g in ('sky', *place.LAMPS):
            light_from(film, g)
            for name, o, size in (('set', one, LIGHT), ('ground', ground, LIGHT)):
                img = picture(f'{name}_{g}', size); one.data.uv_layers.active = one.data.uv_layers['atlas']
                bake_to([o], img, 'DIFFUSE', SAMPLES * (1 if g == 'sky' else 1), 4, pass_filter={'DIRECT', 'INDIRECT'}); save(f'{name}_light_{g}', pixels(img))
    if 'ground' in steps:
        n, S = 1024, place.SIZE; c = (np.arange(n) + .5) / n * S - S / 2
        save('ground_height', np.array([[place.height(x, y) for x in c] for y in c])[::1]); save('ground_grass', np.array([[place.grass(x, y) for x in c] for y in c]))

if 'pano' in steps:
    for name, sky in place.SKIES.items():
        W, lo, hi = (2048, -7, 90) if a.draft else (5120, -7, 90); film = new_film((W, round(W * (hi - lo) / 360)), 24 if a.draft else 48); film.scene.cycles.use_denoising = True
        place.far(film, name); film.sky(**sky); d = bpy.data.cameras.new('pano'); d.type, d.panorama_type = 'PANO', 'EQUIRECTANGULAR'; d.latitude_min, d.latitude_max, d.clip_end = math.radians(lo), math.radians(hi), 20000
        o = film.add(bpy.data.objects.new('pano', d)); o.location = (0, 0, 1.7 + place.height(0, 0)); o.rotation_euler = (math.radians(90), 0, 0); film.scene.camera = o
        s = film.scene.render; s.image_settings.file_format = 'OPEN_EXR'; s.image_settings.color_mode = 'RGB'; s.filepath = os.path.join(OUT, f'pano_{name}.exr'); bpy.ops.render.render(write_still=True)
        img = bpy.data.images.load(s.filepath); img.colorspace_settings.name = 'Non-Color'; save(f'pano_{name}', pixels(img))

if 'fire' in steps:                                                                 # 64 moments of the simulated flame, seen level, for a turning card
    n, w, h = 64, *((160, 240) if a.draft else (256, 384)); film = new_film((w, h), 24); film.scene.render.film_transparent = True; film.scene.cycles.use_denoising = True; film.scene.view_settings.exposure = 0
    film.fire((0, 0, 0), .24, 1.25, res=96, wind=(.05, .02), glow=30, smoke=0)
    d = bpy.data.cameras.new('c'); d.type, d.ortho_scale = 'ORTHO', 1.35; o = film.add(bpy.data.objects.new('c', d)); o.location, o.rotation_euler = (0, -6, .62), (math.radians(90), 0, 0); film.scene.camera = o
    s = film.scene.render; s.image_settings.file_format = 'OPEN_EXR'; s.image_settings.color_mode = 'RGBA'; rows = []
    for i in range(n + 8):
        film.scene.frame_set(1 + round(i * 2)); s.filepath = os.path.join(OUT, 'flame.exr'); bpy.ops.render.render(write_still=True)
        img = bpy.data.images.load(s.filepath, check_existing=False); img.colorspace_settings.name = 'Non-Color'; rows.append(pixels(img)[::-1].copy()); bpy.data.images.remove(img)
    for i in range(8): k = i / 8; rows[i] = rows[i] * k + rows[n + i] * (1 - k)      # its end runs into its beginning
    np.save(os.path.join(OUT, 'flame.npy'), np.array(rows[:n], np.float32)); say('flame', len(rows))

if 'parts' in steps:                                                                # loose things keep their own pictures
    film = new_film(); pics = {}
    for name, id, pick in (('stick', place.STICKS, None), ('lantern', 'Lantern_01', None)):
        objs = [o for o in film.load(id, '1k') if o.type == 'MESH' and 'glass' not in o.name]
        for o in objs: film.scene.collection.objects.link(o)
        bpy.context.view_layer.update(); say(name, [(o.name, [round(v, 2) for v in o.dimensions], len(o.data.polygons)) for o in objs])
        for m in {m for o in objs for m in o.data.materials}:
            for x in m.node_tree.nodes:
                if x.type == 'TEX_IMAGE' and x.image: pics.setdefault(name, []).append([m.name, x.image.name, bpy.path.abspath(x.image.filepath)])
        for i, o in enumerate(objs if name == 'stick' else [None]):
            if o is None: only(objs); bpy.ops.object.join(); o = bpy.context.view_layer.objects.active
            if len(o.data.polygons) > 2500: only([o]); d = o.modifiers.new('f', 'DECIMATE'); d.ratio = 2500 / len(o.data.polygons); bpy.ops.object.modifier_apply(modifier='f')
            dump(name + (str(i) if name == 'stick' else ''), o, o.data.uv_layers[0].name)
        for o in list(film.scene.objects): bpy.data.objects.remove(o)
    json.dump(pics, open(os.path.join(OUT, 'parts.json'), 'w'), indent=1)
say('done')
