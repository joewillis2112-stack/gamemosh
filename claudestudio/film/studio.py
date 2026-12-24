"""Claude Studio, film: realistic pictures and video, rendered with Blender's Cycles.

A film is a Python file in film/films/ that defines build(film). See film/README.md.
Everything here is free: Blender (bpy), and CC0 skies, models and textures from Poly Haven,
downloaded on first use into .cache/film/assets.
"""
import json, math, os, random, urllib.request
import bpy                                                              # first: the others live inside it
import addon_utils, bmesh
from mathutils import Matrix, Quaternion, Vector, noise
import numpy as np

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
CACHE = os.path.join(ROOT, '.cache', 'film', 'assets')
UA = {'User-Agent': 'claude-studio-film'}


# ---- downloads -------------------------------------------------------------------------------

def _get(url, dest):
    if not os.path.exists(dest):
        os.makedirs(os.path.dirname(dest), exist_ok=True)
        for tries in range(4):
            try:
                with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=120) as r, open(dest + '.part', 'wb') as f:
                    f.write(r.read())
                break
            except OSError:
                if tries == 3: raise
        os.replace(dest + '.part', dest)
    return dest


def _files(id):
    return json.load(open(_get(f'https://api.polyhaven.com/files/{id}', os.path.join(CACHE, id, 'files.json'))))


def _size(options, res):
    """The size asked for, or the nearest one there is."""
    want = int(res[:-1])
    return min(options, key=lambda k: abs(int(k[:-1]) - want))


def hash_of(*things): import hashlib; return hashlib.sha1(b'|'.join(np.round(t, 5).tobytes() if isinstance(t, np.ndarray) else repr(t).encode() for t in things)).hexdigest()[:16]


# ---- the film --------------------------------------------------------------------------------

class Film:
    def __init__(self, name, size=(1280, 536), fps=24, seconds=6, samples=64, seed=1, blur=False, exposure=0.0):
        self.name, self.size, self.fps = name, size, fps
        self.frames = round(seconds * fps)
        self.random = random.Random(seed)
        self.lights = 'main'                                             # lamps added now belong to this group (world/bake.py bakes each apart)
        bpy.ops.wm.read_factory_settings(use_empty=True)
        addon_utils.enable('cycles', default_set=True)
        s = self.scene = bpy.context.scene
        s.render.engine = 'CYCLES'
        s.render.resolution_x, s.render.resolution_y, s.render.resolution_percentage = *size, 100
        s.render.fps, s.frame_start, s.frame_end = fps, 1, self.frames
        s.render.use_persistent_data = True
        s.render.use_motion_blur, s.render.motion_blur_shutter = blur, 0.5     # triples a frame's time with many scattered things
        s.render.image_settings.file_format = 'PNG'
        c = s.cycles
        c.samples, c.use_adaptive_sampling, c.adaptive_threshold = samples, True, 0.04
        c.use_denoising, c.denoiser = True, 'OPENIMAGEDENOISE'
        c.max_bounces, c.diffuse_bounces, c.glossy_bounces = 5, 2, 2
        c.transmission_bounces, c.transparent_max_bounces, c.volume_bounces = 4, 16, 0
        c.sample_clamp_indirect, c.caustics_reflective, c.caustics_refractive = 6, False, False
        c.use_animated_seed = True
        s.view_settings.view_transform, s.view_settings.exposure = 'AgX', exposure
        s.world = bpy.data.worlds.new('World')

    def photo(self, samples=300, **camera):
        """For one still meant to pass as a photograph (see ../real/README.md): light kept honest, then a camera's own faults. camera: what develop() takes (ev, iso, warm, ...)."""
        c = self.scene.cycles
        c.samples, c.adaptive_threshold, c.max_bounces, c.diffuse_bounces, c.glossy_bounces, c.transmission_bounces = samples, .012, 14, 6, 6, 12
        c.sample_clamp_indirect, c.caustics_reflective, c.caustics_refractive, c.blur_glossy = 20, True, True, .3
        c.denoising_prefilter, c.denoising_input_passes, c.filter_width = 'ACCURATE', 'RGB_ALBEDO_NORMAL', 1.2
        self.camera_faults = camera
        i = self.scene.render.image_settings
        i.file_format, i.color_depth = 'OPEN_EXR', '16'

    # -- light

    def sky(self, id, res='4k', strength=1.0, turn=0.0, seen=1.0, tint=(1, 1, 1)):
        """A photographed sky that lights the scene. turn: degrees. seen: how bright the camera sees it, against its light."""
        f = _files(id)['hdri']
        r = _size(f, res)
        path = _get(f[r]['hdr']['url'], os.path.join(CACHE, id, f'{id}_{r}.hdr'))
        w = self.scene.world
        w.use_nodes = True
        t = w.node_tree
        t.nodes.clear()
        n, l = t.nodes.new, t.links.new
        coord, mapping, env, out = n('ShaderNodeTexCoord'), n('ShaderNodeMapping'), n('ShaderNodeTexEnvironment'), n('ShaderNodeOutputWorld')
        env.image = bpy.data.images.load(path)
        mapping.inputs['Rotation'].default_value[2] = math.radians(turn)
        l(coord.outputs['Generated'], mapping.inputs[0]); l(mapping.outputs[0], env.inputs[0])
        light, view, mix, ray = n('ShaderNodeBackground'), n('ShaderNodeBackground'), n('ShaderNodeMixShader'), n('ShaderNodeLightPath')
        for b, k in ((light, strength), (view, strength * seen)):
            tn = n('ShaderNodeMix'); tn.data_type, tn.blend_type = 'RGBA', 'MULTIPLY'
            tn.inputs[0].default_value = 1
            l(env.outputs[0], tn.inputs[6]); tn.inputs[7].default_value = (*tint, 1)
            l(tn.outputs[2], b.inputs[0]); b.inputs[1].default_value = k
        l(ray.outputs['Is Camera Ray'], mix.inputs[0]); l(light.outputs[0], mix.inputs[1]); l(view.outputs[0], mix.inputs[2])
        l(mix.outputs[0], out.inputs[0])

    def sun(self, elevation, heading, strength=3, color=(1, .9, .8), size=.5):
        d = bpy.data.lights.new('sun', 'SUN')
        d.energy, d.color, d.angle = strength, color, math.radians(size)
        o = self.add(bpy.data.objects.new('sun', d))
        o.rotation_euler = (math.radians(90 - elevation), 0, math.radians(heading))
        return o

    def lamp(self, at, power, color=(1, .55, .22), radius=.04, flicker=0.0, speed=6, seed=0, skip=(), only=()):
        """A small light. flicker: 0..1, how much its power wanders, as a flame's does.
        skip: things it doesn't light (the logs right under it, which it would bleach). only: the only things it lights."""
        d = bpy.data.lights.new('lamp', 'POINT')
        d.energy, d.color, d.shadow_soft_size = power, color, radius
        o = self.add(bpy.data.objects.new('lamp', d))
        o.location = at
        o['lights'], o['power'] = self.lights, power
        if skip or only:
            col = bpy.data.collections.new('lit')
            for x in skip or only:
                for y in (x, *x.children_recursive): col.objects.link(y)
            o.light_linking.receiver_collection = col
            if skip:
                for c in col.collection_objects: c.light_linking.link_state = 'EXCLUDE'
        if flicker:
            for f in range(0, self.frames + 2):
                t = f / self.fps * speed
                k = noise.noise((t, seed * 7.3, 0)) * .7 + noise.noise((t * 2.7, seed * 7.3, 5)) * .3
                d.energy = power * (1 + flicker * k)
                d.keyframe_insert('energy', frame=f)
        return o

    # -- things

    def flash(self, power=6.0, up=.055, side=-.03, color=(1, .97, .92)):
        """The little flash on a pocket camera or phone, just beside the lens: flat, hard, hot on anything shiny, and gone a couple of metres away. Call after camera(). Keep the room dim with it."""
        d = bpy.data.lights.new('flash', 'AREA'); d.shape, d.size, d.size_y, d.energy, d.color = 'RECTANGLE', .022, .012, power, color; o = self.add(bpy.data.objects.new('flash', d)); o.parent = self.scene.camera; o.location = (side, up, .0); o.visible_camera = False; return o

    def add(self, o, parent=None):
        self.scene.collection.objects.link(o)
        if parent: o.parent = parent
        return o

    def group(self, name, at=(0, 0, 0), turn=0, tilt=(0, 0), scale=1):
        e = self.add(bpy.data.objects.new(name, None))
        e.location, e.scale = at, (scale,) * 3
        e.rotation_euler = (math.radians(tilt[0]), math.radians(tilt[1]), math.radians(turn))
        return e

    def load(self, id, res='2k', lod=0):
        """A Poly Haven model's objects, not placed yet. lod: the level of detail to keep, where it has them."""
        f = _files(id)['blend']
        r = _size(f, res)
        entry = f[r]['blend']
        base = os.path.join(CACHE, id, r)
        path = _get(entry['url'], os.path.join(base, os.path.basename(entry['url'])))
        for name, inc in entry.get('include', {}).items():
            _get(inc['url'], os.path.join(base, name))
        with bpy.data.libraries.load(path, link=False) as (src, dst):
            dst.objects = src.objects
        objs = [o for o in dst.objects if o]
        # Some files also hold the demo the pieces were made for (a whole ball of grass): not a piece.
        objs = [o for o in objs if 'geometry_nodes' not in o.name and 'geonodes' not in o.name]
        level = lambda o: int(o.name.split('_LOD')[1][0]) if '_LOD' in o.name else 0
        base = lambda o: o.name.split('_LOD')[0]
        kept = {}
        for o in objs: kept.setdefault(base(o), []).append(o)
        return [min(v, key=lambda o: abs(level(o) - lod)) for v in kept.values()]                      # one of each

    def model(self, id, at=(0, 0, 0), turn=0, tilt=(0, 0), scale=1, res='2k', only=None, center=True, parent=None):
        """A Poly Haven model, set on the ground at a place. only: a part of the names to keep."""
        objs = [o for o in self.load(id, res) if o.type in ('MESH', 'EMPTY') and (not only or only in o.name)]
        root = self.group(id, at, turn, tilt, scale)
        if parent: root.parent = parent
        for o in objs: self.scene.collection.objects.link(o)
        bpy.context.view_layer.update()
        pts = [o.matrix_world @ Vector(c) for o in objs if o.type == 'MESH' for c in o.bound_box]
        mid = Vector(((min(p.x for p in pts) + max(p.x for p in pts)) / 2, (min(p.y for p in pts) + max(p.y for p in pts)) / 2, min(p.z for p in pts)))
        for o in objs:
            if o.parent not in objs:
                if center: o.location -= mid
                o.parent = root
        root['size'] = [max(p[i] for p in pts) - min(p[i] for p in pts) for i in range(3)]
        return root

    def mesh(self, name, verts, faces, material=None, smooth=False, parent=None, uvs=None):
        m = bpy.data.meshes.new(name)
        m.from_pydata(verts, [], faces)
        if uvs:
            layer = m.uv_layers.new(name='UVMap')
            for loop in m.loops: layer.data[loop.index].uv = uvs[loop.vertex_index]
        if smooth: m.shade_smooth()
        o = self.add(bpy.data.objects.new(name, m), parent)
        if material: m.materials.append(material)
        return o

    def box(self, size, at=(0, 0, 0), rot=(0, 0, 0), material=None, bevel=.006, parent=None, rough=0.0, name='box'):
        """A beveled block. rough: how far its corners wander (metres), so cut wood isn't perfect."""
        bm = bmesh.new()
        bmesh.ops.create_cube(bm, size=1)
        for v in bm.verts:
            v.co = Vector((v.co.x * size[0], v.co.y * size[1], v.co.z * size[2])) + Vector([self.random.uniform(-rough, rough) for _ in range(3)])
        if bevel: bmesh.ops.bevel(bm, geom=bm.edges[:], offset=min(bevel, min(size) * .3), segments=2, affect='EDGES', profile=.6)
        m = bpy.data.meshes.new(name)
        bm.to_mesh(m); bm.free()
        o = self.add(bpy.data.objects.new(name, m), parent)
        o.location, o.rotation_euler = at, [math.radians(a) for a in rot]
        if material: m.materials.append(material)
        return o

    def tube(self, points, radius, material=None, parent=None, sides=6, name='tube'):
        """A round rod along points: rope, hoops, handles."""
        c = bpy.data.curves.new(name, 'CURVE')
        c.dimensions, c.bevel_depth, c.bevel_resolution, c.use_fill_caps = '3D', radius, sides // 2, True
        s = c.splines.new('POLY')
        s.points.add(len(points) - 1)
        for p, q in zip(s.points, points): p.co = (*q, 1)
        o = self.add(bpy.data.objects.new(name, c), parent)
        if material: c.materials.append(material)
        return o

    # -- surfaces

    def material(self, id, scale=1.0, res='2k', tint=None, rough=None, bump=1.0, space='Object', dark=1.0):
        """A Poly Haven surface. scale: metres one tile covers. Projected from all sides, so any shape takes it."""
        f = _files(id)
        m = bpy.data.materials.new(id)
        m.use_nodes = True
        t = m.node_tree
        n, l = t.nodes.new, t.links.new
        bsdf = next(x for x in t.nodes if x.type == 'BSDF_PRINCIPLED')
        coord, mapping = n('ShaderNodeTexCoord'), n('ShaderNodeMapping')
        mapping.inputs['Scale'].default_value = (1 / scale,) * 3
        l(coord.outputs[space], mapping.inputs[0])

        def tex(kind, color):
            maps = next((f[k] for k in f if k.lower() == kind), None)
            if not maps: return None
            r = _size(maps, res)
            ext = 'jpg' if 'jpg' in maps[r] else 'png'
            i = n('ShaderNodeTexImage')
            i.image = bpy.data.images.load(_get(maps[r][ext]['url'], os.path.join(CACHE, id, f'{kind}_{r}.{ext}')), check_existing=True)
            if not color: i.image.colorspace_settings.name = 'Non-Color'
            if space != 'UV': i.projection, i.projection_blend = 'BOX', .25
            l(mapping.outputs[0], i.inputs[0])
            return i.outputs[0]

        col = tex('diffuse', True)
        mul = n('ShaderNodeMix'); mul.data_type, mul.blend_type = 'RGBA', 'MULTIPLY'
        mul.inputs[0].default_value = 1
        l(col, mul.inputs[6]); mul.inputs[7].default_value = (*[c * dark for c in (tint or (1, 1, 1))], 1)
        l(mul.outputs[2], bsdf.inputs['Base Color'])
        r = tex('rough', False)
        if rough is not None: bsdf.inputs['Roughness'].default_value = rough
        elif r: l(r, bsdf.inputs['Roughness'])
        h = tex('displacement', False)
        if h and bump:
            b = n('ShaderNodeBump')
            b.inputs['Strength'].default_value, b.inputs['Distance'].default_value = min(1, bump), .012 * scale * max(1, bump)
            l(h, b.inputs['Height']); l(b.outputs[0], bsdf.inputs['Normal'])
        return m

    def paint(self, color, rough=.6, metal=0.0, glow=None, name='paint'):
        m = bpy.data.materials.new(name)
        m.use_nodes = True
        b = next(x for x in m.node_tree.nodes if x.type == 'BSDF_PRINCIPLED')
        b.inputs['Base Color'].default_value, b.inputs['Roughness'].default_value, b.inputs['Metallic'].default_value = (*color, 1), rough, metal
        if glow: b.inputs['Emission Color'].default_value, b.inputs['Emission Strength'].default_value = (*glow[0], 1), glow[1]
        return m

    def set_down(self):
        """Remembers everything placed so far as something to rest things on. Call it after the big things, before scattering many small ones: `under` is then quick."""
        from mathutils.bvhtree import BVHTree
        bpy.context.view_layer.update(); V, F, k = [], [], 0
        for o in self.scene.objects:
            if o.type != 'MESH' or not o.data.polygons or o.hide_render: continue
            m, n = o.data, len(o.data.vertices); m.calc_loop_triangles(); v = np.empty(n * 3); m.vertices.foreach_get('co', v); t = np.empty(len(m.loop_triangles) * 3, int); m.loop_triangles.foreach_get('vertices', t); M = np.array(o.matrix_world); V.append(v.reshape(-1, 3) @ M[:3, :3].T + M[:3, 3]); F.append(t.reshape(-1, 3) + k); k += n
        self.resting = BVHTree.FromPolygons(np.vstack(V).tolist(), np.vstack(F).tolist())

    def under(self, x, y, top=3.0):
        """How high the first thing below (x, y) is: set things on it, not in it."""
        if getattr(self, 'resting', None): at = self.resting.ray_cast(Vector((x, y, top)), Vector((0, 0, -1)))[0]; return at.z if at else 0.0
        hit, at, *_ = self.scene.ray_cast(bpy.context.evaluated_depsgraph_get(), Vector((x, y, top)), Vector((0, 0, -1)))
        return at.z if hit else 0.0

    def _points(self, o):
        n = len(o.data.vertices); v = np.empty(n * 3); o.data.vertices.foreach_get('co', v); M = np.array(o.matrix_basis if not o.parent else o.matrix_world); return v.reshape(-1, 3) @ M[:3, :3].T + M[:3, 3]

    def drop(self, things, onto, seconds=3.0, bounce=.12, grip=.7, loose=()):
        """Lets things fall, knock into each other and come to rest where physics puts them (cached). Place them above the table, apart, turned any way; `onto` is what they land on. Never set small things down by hand:
        most would be standing on an edge or passing through a neighbour, and that is the first thing people see (user, 2026-12-24)."""
        K = 25; key = os.path.join(CACHE, 'drop', hash_of(*[self._points(o)[::7] for o in [*things, *onto]], seconds, bounce, grip) + '.npy')  # (the solver likes things a metre wide: everything is sized up and gravity with it)
        if not os.path.exists(key):
            sc = self.scene; keep = sc.gravity.copy(), sc.frame_start, sc.frame_end; bpy.ops.rigidbody.world_add() if not sc.rigidbody_world else None; w = sc.rigidbody_world; w.collection = bpy.data.collections.new('falling'); w.substeps_per_frame, w.solver_iterations = 24, 60; rate = 60; end = int(seconds * rate) + 1
            sc.gravity = (0, 0, -9.81 * K); fps = sc.render.fps; sc.render.fps = rate; sc.frame_start, sc.frame_end = 1, end; w.point_cache.frame_start, w.point_cache.frame_end = 1, end; twins = []
            for o, moving in [(o, True) for o in things] + [(o, False) for o in onto]:
                V = self._points(o); c = V.mean(0) if moving else np.zeros(3); m = bpy.data.meshes.new('twin'); o.data.calc_loop_triangles(); m.from_pydata(((V - c) * K).tolist(), [], [tuple(t.vertices) for t in o.data.loop_triangles]); t = bpy.data.objects.new('twin', m); t.location = c * K; sc.collection.objects.link(t); w.collection.objects.link(t); r = t.rigid_body; r.type, r.collision_shape = ('ACTIVE', 'CONVEX_HULL') if moving else ('PASSIVE', 'MESH'); r.friction, r.restitution, r.use_margin, r.collision_margin = grip, bounce, True, .0
                if moving: r.mass, r.linear_damping, r.angular_damping = .05, .12, .35; twins.append((t, c))
            for f in range(1, end + 1): sc.frame_set(f)
            D = bpy.context.evaluated_depsgraph_get(); out = []
            for t, c in twins: M = np.array(t.evaluated_get(D).matrix_world); R = M[:3, :3]; T = np.eye(4); T[:3, :3] = R; T[:3, 3] = M[:3, 3] / K - R @ c; out.append(T)
            for t in list(w.collection.objects): bpy.data.objects.remove(t)
            bpy.ops.rigidbody.world_remove(); sc.gravity, sc.frame_start, sc.frame_end = keep; sc.render.fps = fps; os.makedirs(os.path.dirname(key), exist_ok=True); np.save(key, np.array(out)); sc.frame_set(1)
        for o, T in zip(things, np.load(key)): o.matrix_world = Matrix(T.tolist()) @ (o.matrix_basis if not o.parent else o.matrix_world)
        bpy.context.view_layer.update(); return [o for o in things if self._points(o)[:, 2].min() > min(self._points(x)[:, 2].min() for x in onto) - .01]

    def physical(self, things, onto=(), say=True):
        """What a sharp eye would catch: things passing through each other, floating, or standing where they'd fall. Run it on every scene; an empty list is the pass mark."""
        from mathutils.bvhtree import BVHTree
        bpy.context.view_layer.update(); T = []; bad = []
        for o in [*things, *onto]: o.data.calc_loop_triangles(); w = self._points(o); f = [tuple(t.vertices) for t in o.data.loop_triangles]; c = w.mean(0); T.append((o, w, BVHTree.FromPolygons(w.tolist(), f), BVHTree.FromPolygons((c + (w - c) * .97).tolist(), f)))
        for i, (o, w, b, inner) in enumerate(T[:len(things)]):
            for j, (q, v, c, _) in enumerate(T[i + 1:], i + 1):  # (touching isn't passing through: the thing is drawn in by 3% first)
                n = len(inner.overlap(T[j][3] if j < len(things) else c))
                if n: bad.append((o.name, 'passes through', q.name, n))
            low = w[w[:, 2] < w[:, 2].min() + .0012]; near = [p for p in w[::max(1, len(w) // 400)] if any((lambda h: h[3] is not None and h[3] < .0012)(c.find_nearest(Vector(p))) for _, _, c, _ in T if c is not b)]
            touch = np.array(near) if near else np.empty((0, 3)); mid = w.mean(0)
            if not len(touch): bad.append((o.name, 'floats', '', 0)); continue
            a = np.sort(np.arctan2(*(touch - mid)[:, :2].T)); gap = np.max(np.diff(np.r_[a, a[0] + 2 * np.pi])) if len(a) > 1 else 7
            if gap > np.pi + .25: bad.append((o.name, 'would tip', '', round(float(np.degrees(gap)))))
        if say: print(f'physics: {len(things)} things, {len(bad)} wrong', *bad[:12], flush=True)
        return bad

    def settle(self, o, frames=45, on=(), **cloth):
        """Lets a mesh fall as cloth onto the things in `on`, then keeps it as it landed (cached: the fall takes a minute, the second time none). cloth: Blender's cloth settings, to change how it hangs."""
        n = len(o.data.vertices); P = np.empty(n * 3, np.float32); o.data.vertices.foreach_get('co', P); Q = []
        for x in on: q = np.empty(len(x.data.vertices) * 3, np.float32); x.data.vertices.foreach_get('co', q); Q.append(hash_of(q, np.array(x.matrix_world)))
        key = os.path.join(CACHE, 'cloth', hash_of(P, np.array(o.matrix_world), frames, sorted(cloth.items()), Q) + '.npy')
        if not os.path.exists(key):
            hits = [(x, x.modifiers.new('hit', 'COLLISION')) for x in on]; m = o.modifiers.new('cloth', 'CLOTH'); s, c = m.settings, m.collision_settings
            for x, _ in hits: x.collision.thickness_outer, x.collision.cloth_friction = .0006, 12
            s.quality, s.mass, s.tension_stiffness, s.compression_stiffness, s.shear_stiffness, s.bending_stiffness, s.air_damping = 9, .22, 18, 18, 6, .35, 2
            c.use_self_collision, c.self_distance_min, c.distance_min, c.collision_quality = True, .0016, .0012, 3
            for k, v in cloth.items(): setattr(s, k, v)
            m.point_cache.frame_start, m.point_cache.frame_end = 1, frames
            for f in range(1, frames + 1): self.scene.frame_set(f)
            e = o.evaluated_get(bpy.context.evaluated_depsgraph_get()).data; e.vertices.foreach_get('co', P); os.makedirs(os.path.dirname(key), exist_ok=True); np.save(key, P); o.modifiers.remove(m); [x.modifiers.remove(h) for x, h in hits]; self.scene.frame_set(1)
        o.data.vertices.foreach_set('co', np.load(key)); o.data.update()
        return o

    # -- many things

    def scatter(self, ground, objects, density, scale=(.8, 1.2), sway=0.0, wind=(1, 0), mask=None, seed=0, near=None, stand=1.0):
        """Copies of objects over ground (density per square metre), as grass, stones or shrubs.
        sway: degrees they lean in the wind. mask: a vertex group name that says where. stand: 1 upright, 0 along the slope."""
        col = bpy.data.collections.new(f'scatter{seed}')
        for o in objects:
            o.location, o.rotation_euler, o.parent = (0, 0, 0), (0, 0, 0), None
            for c in list(o.users_collection): c.objects.unlink(o)
            col.objects.link(o)
        g = bpy.data.node_groups.new('scatter', 'GeometryNodeTree')
        g.interface.new_socket('Geometry', in_out='INPUT', socket_type='NodeSocketGeometry')
        g.interface.new_socket('Geometry', in_out='OUTPUT', socket_type='NodeSocketGeometry')
        n, l = g.nodes.new, g.links.new
        gin, gout = n('NodeGroupInput'), n('NodeGroupOutput')
        pts = n('GeometryNodeDistributePointsOnFaces')
        pts.inputs['Seed'].default_value = seed
        l(gin.outputs[0], pts.inputs['Mesh'])
        if mask:
            attr, mul = n('GeometryNodeInputNamedAttribute'), n('ShaderNodeMath')
            attr.data_type, attr.inputs['Name'].default_value = 'FLOAT', mask
            mul.operation, mul.inputs[1].default_value = 'MULTIPLY', density
            l(attr.outputs[0], mul.inputs[0]); l(mul.outputs[0], pts.inputs['Density'])
        else: pts.inputs['Density'].default_value = density
        info = n('GeometryNodeCollectionInfo')
        info.inputs['Collection'].default_value = col
        info.inputs['Separate Children'].default_value = info.inputs['Reset Children'].default_value = True
        inst = n('GeometryNodeInstanceOnPoints')
        inst.inputs['Pick Instance'].default_value = True
        l(pts.outputs['Points'], inst.inputs['Points']); l(info.outputs[0], inst.inputs['Instance'])
        size = n('FunctionNodeRandomValue')
        size.data_type = 'FLOAT'
        size.inputs[0].default_value, size.inputs[1].default_value, size.inputs['Seed'].default_value = scale[0], scale[1], seed + 11
        l(size.outputs[0], inst.inputs['Scale'])
        yaw, comb = n('FunctionNodeRandomValue'), n('ShaderNodeCombineXYZ')
        yaw.data_type = 'FLOAT'
        yaw.inputs[0].default_value, yaw.inputs[1].default_value, yaw.inputs['Seed'].default_value = 0, math.tau, seed + 23
        l(yaw.outputs[0], comb.inputs[2])
        l(comb.outputs[0], inst.inputs['Rotation'])
        last = inst.outputs[0]
        if sway:
            # Gusts: noise over the ground that drifts downwind, turning each copy about its foot.
            pos, time, off, nz = n('GeometryNodeInputPosition'), n('GeometryNodeInputSceneTime'), n('ShaderNodeVectorMath'), n('ShaderNodeTexNoise')
            drift, sub, amt = n('ShaderNodeCombineXYZ'), n('ShaderNodeMath'), n('ShaderNodeMath')
            nz.noise_dimensions = '4D'
            k1, k2, k3 = n('ShaderNodeMath'), n('ShaderNodeMath'), n('ShaderNodeMath')
            for k, v in ((k1, -wind[0] * 1.6), (k2, -wind[1] * 1.6), (k3, .35)):
                k.operation, k.inputs[1].default_value = 'MULTIPLY', v
                l(time.outputs['Seconds'], k.inputs[0])
            l(k1.outputs[0], drift.inputs[0]); l(k2.outputs[0], drift.inputs[1])
            off.operation = 'ADD'
            l(pos.outputs[0], off.inputs[0]); l(drift.outputs[0], off.inputs[1])
            l(off.outputs[0], nz.inputs['Vector']); l(k3.outputs[0], nz.inputs['W'])
            nz.inputs['Scale'].default_value, nz.inputs['Detail'].default_value = .7, 3
            sub.operation, sub.inputs[1].default_value = 'SUBTRACT', .32
            l(nz.outputs[0], sub.inputs[0])
            amt.operation, amt.inputs[1].default_value = 'MULTIPLY', math.radians(sway) * 3
            l(sub.outputs[0], amt.inputs[0])
            axis = n('FunctionNodeAxisAngleToRotation')
            axis.inputs[0].default_value = Vector((-wind[1], wind[0], 0)).normalized()
            l(amt.outputs[0], axis.inputs[1])
            rot = n('GeometryNodeRotateInstances')
            rot.inputs['Local Space'].default_value = False
            l(last, rot.inputs['Instances']); l(axis.outputs[0], rot.inputs['Rotation'])
            l(pos.outputs[0], rot.inputs['Pivot Point'])                        # its own foot, not the world's middle
            last = rot.outputs[0]
        l(last, gout.inputs[0])
        host = self.add(bpy.data.objects.new(f'scatter{seed}', ground.data))
        host.matrix_world = ground.matrix_world
        mod = host.modifiers.new('scatter', 'NODES')
        mod.node_group = g
        return host

    def grass(self, height=.24, blades=34, width=.0042, spread=.075, kinds=6, dry=.7, seed=0):
        """Clumps of solid grass blades for scatter(): each blade a bent, tapering strip. Solid shapes render far faster
        than photographed cards, whose see-through parts every ray has to pass. dry: 0 green, 1 straw."""
        m = bpy.data.materials.new('blades'); m.use_nodes = True
        t = m.node_tree; t.nodes.clear(); n, l = t.nodes.new, t.links.new
        out, dif, tra, mix, col = n('ShaderNodeOutputMaterial'), n('ShaderNodeBsdfDiffuse'), n('ShaderNodeBsdfTranslucent'), n('ShaderNodeMixShader'), n('ShaderNodeAttribute')
        col.attribute_name = 'tint'; mix.inputs[0].default_value = .38
        for b in (dif, tra): l(col.outputs['Color'], b.inputs[0])
        l(dif.outputs[0], mix.inputs[1]); l(tra.outputs[0], mix.inputs[2]); l(mix.outputs[0], out.inputs[0])
        rnd, made = random.Random(seed), []
        for k in range(kinds):
            verts, faces, tints = [], [], []
            for _ in range(int(blades * rnd.uniform(.7, 1.3))):
                r, a = spread * rnd.random() ** .5, rnd.uniform(0, math.tau)
                x, y, face = r * math.cos(a), r * math.sin(a), rnd.uniform(0, math.tau)
                h, w = height * rnd.uniform(.35, 1.1), width * rnd.uniform(.7, 1.4)
                lean, bend = rnd.uniform(.05, .35) + r / spread * .35, rnd.uniform(.1, 1.3) * rnd.random()
                d = a + rnd.uniform(-.7, .7); dx, dy, sx, sy = math.cos(d), math.sin(d), -math.sin(face) * w, math.cos(face) * w
                straw = rnd.random() < dry
                tip = Vector((.42, .33, .16)) if straw else Vector((.12, .19, .05)); tip *= rnd.uniform(.6, 1.25); foot = tip * .35
                ang, px, pz, base, seg = lean, 0, 0, len(verts), 4
                for i in range(seg + 1):
                    u = i / seg; k_ = (1 - u) ** .7
                    verts += [(x + dx * px - sx * k_, y + dy * px - sy * k_, pz), (x + dx * px + sx * k_, y + dy * px + sy * k_, pz)] if i < seg else [(x + dx * px, y + dy * px, pz)]
                    tints += [(*foot.lerp(tip, min(1, u * 1.6)), 1)] * (2 if i < seg else 1)
                    px += math.sin(ang) * h / seg; pz += math.cos(ang) * h / seg; ang += bend / seg * (1 + u)
                for i in range(seg - 1): b = base + i * 2; faces.append((b, b + 1, b + 3, b + 2))
                b = base + (seg - 1) * 2; faces.append((b, b + 1, b + 2))
            me = bpy.data.meshes.new('clump'); me.from_pydata(verts, [], faces); me.shade_smooth(); me.materials.append(m)
            me.attributes.new('tint', 'FLOAT_COLOR', 'POINT').data.foreach_set('color', [c for v in tints for c in v])
            made.append(bpy.data.objects.new('clump', me))
        return made

    # -- fire

    def fire(self, at, size=.25, height=1.2, res=112, warm=40, wind=(0, 0), glow=30.0, smoke=.6, seed=0):
        """A simulated flame (film/fire.py). size: the bed's radius in metres. warm: frames burnt before the film starts.
        Kept in .cache/film/sim, so only its first run costs time."""
        import hashlib, fire
        key = hashlib.md5(repr((size, height, res, warm, wind, seed, self.frames, self.fps, open(fire.__file__).read())).encode()).hexdigest()[:12]
        folder = os.path.join(ROOT, '.cache', 'film', 'sim', key)
        if not os.path.exists(os.path.join(folder, 'done')):
            os.makedirs(folder, exist_ok=True)
            print('simulating the fire', flush=True)
            fire.simulate(folder, size, height, res, self.frames + 2, self.fps, warm, wind, seed=seed)
            open(os.path.join(folder, 'done'), 'w').close()
        v = bpy.data.volumes.new('fire')
        v.filepath = os.path.join(folder, 'fire_0001.vdb')
        v.is_sequence, v.frame_start, v.frame_duration, v.frame_offset = True, 1, self.frames + 1, 0
        o = self.add(bpy.data.objects.new('fire', v))
        o.location = at
        m = bpy.data.materials.new('flame')
        m.use_nodes = True
        t = m.node_tree; t.nodes.clear()
        n, l = t.nodes.new, t.links.new
        out, vol, flame, dens = n('ShaderNodeOutputMaterial'), n('ShaderNodeVolumePrincipled'), n('ShaderNodeAttribute'), n('ShaderNodeAttribute')
        flame.attribute_name, dens.attribute_name = 'flame', 'density'
        ramp, power, dm = n('ShaderNodeValToRGB'), n('ShaderNodeMath'), n('ShaderNodeMath')
        e = ramp.color_ramp.elements
        e[0].position, e[0].color = 0, (1, .045, .002, 1)
        e[1].position, e[1].color = 1, (1, .62, .2, 1)
        x = e.new(.45); x.color = (1, .2, .018, 1)
        l(flame.outputs['Fac'], ramp.inputs[0]); l(ramp.outputs[0], vol.inputs['Emission Color'])
        power.operation, power.inputs[1].default_value = 'POWER', 1.35
        l(flame.outputs['Fac'], power.inputs[0])
        g = n('ShaderNodeMath'); g.operation, g.inputs[1].default_value = 'MULTIPLY', glow
        l(power.outputs[0], g.inputs[0]); l(g.outputs[0], vol.inputs['Emission Strength'])
        dm.operation, dm.inputs[1].default_value = 'MULTIPLY', smoke
        l(dens.outputs['Fac'], dm.inputs[0]); l(dm.outputs[0], vol.inputs['Density'])
        vol.inputs['Color'].default_value = (.12, .1, .09, 1)
        l(vol.outputs[0], out.inputs['Volume'])
        v.materials.append(m)
        return o

    def sparks(self, at, count=40, height=2.2, drift=(.3, .1), glow=60, seed=0):
        """Embers that ride the hot air up and go out."""
        rnd, m = random.Random(seed), self.paint((1, .3, .05), glow=((1, .28, .04), glow), name='spark')
        for i in range(count):
            r, life, start = rnd.uniform(.0014, .0032), rnd.uniform(.7, 1.9), rnd.uniform(-2, self.frames / self.fps)
            top, a, k = height * rnd.uniform(.4, 1), rnd.uniform(0, math.tau), rnd.uniform(.0, .12)
            o = self.box((r * 2,) * 3, material=m, bevel=0, name='spark')
            for f in range(0, self.frames + 2):
                u = (f / self.fps - start) / life
                if u < -.1 or u > 1.1: continue
                u = min(1, max(0, u)); h = top * (1 - (1 - u) ** 1.7)
                w = [noise.noise((i * 3.3, h * 2.6, j * 8 + seed)) * .28 * u ** .6 for j in range(2)]
                o.location = (at[0] + math.cos(a) * k + w[0] + drift[0] * h * u, at[1] + math.sin(a) * k + w[1] + drift[1] * h * u, at[2] + .1 + h)
                o.scale = (max(.001, math.sin(math.pi * min(1, u * 1.02)) ** .5 if 0 < u < 1 else .001),) * 3
                o.keyframe_insert('location', frame=f); o.keyframe_insert('scale', frame=f)

    # -- camera

    def camera(self, keys, lens=35, fstop=2.8, focus=None, shake=0.0, cut=None, roll=0.0):
        """keys: [(seconds, position, look at)], eased between. focus: a point in sharp focus. shake: metres of hand sway. roll: degrees off level (nobody holds a camera straight).
        cut: the second this camera takes over; call once a shot."""
        d = bpy.data.cameras.new('camera')
        d.lens, d.sensor_width = lens, 36
        d.clip_end = 20000
        if focus is not None:
            d.dof.use_dof, d.dof.aperture_fstop = True, fstop
            self._focus = Vector(focus)
        o = self.add(bpy.data.objects.new('camera', d))
        o.rotation_mode = 'QUATERNION'
        self.scene.camera = o
        if cut is not None:
            if not hasattr(self, 'cuts'): self.cuts = []; bpy.app.handlers.frame_change_post.append(lambda sc, dg=None: setattr(sc, 'camera', [c for t, c in self.cuts if t <= (sc.frame_current - 1) / self.fps + 1e-6][-1]))
            self.cuts.append((cut, o))
        last = None
        for f in range(0, self.frames + 2):
            t = (f - 1) / self.fps
            a = max([k for k in keys if k[0] <= t] or [keys[0]], key=lambda k: k[0])
            b = min([k for k in keys if k[0] > t] or [keys[-1]], key=lambda k: k[0])
            u = 0 if b[0] <= a[0] else (t - a[0]) / (b[0] - a[0])
            u = u * u * (3 - 2 * u) if len(keys) > 2 else u * u * (3 - 2 * u) * .5 + u * .5
            p, at = Vector(a[1]).lerp(Vector(b[1]), u), Vector(a[2]).lerp(Vector(b[2]), u)
            if shake:
                p += Vector([noise.noise((t * .5, i * 9.1, 3)) for i in range(3)]) * shake
                at += Vector([noise.noise((t * .6, i * 9.1, 40)) for i in range(3)]) * shake
            q = (at - p).to_track_quat('-Z', 'Y') @ Quaternion((0, 0, 1), math.radians(roll))
            if last and q.dot(last) < 0: q.negate()
            last = q
            o.location, o.rotation_quaternion = p, q
            o.keyframe_insert('location', frame=f); o.keyframe_insert('rotation_quaternion', frame=f)
            if focus is not None:
                d.dof.focus_distance = (self._focus - p).length
                d.dof.keyframe_insert('focus_distance', frame=f)
        return o


def fbm(x, y, octaves=5, seed=0.0):
    """Smooth hills: about -1..1."""
    v, a = 0.0, .5
    for i in range(octaves):
        v += a * noise.noise((x, y, seed + i * 3.7)); x, y, a = x * 2.03, y * 2.03, a * .5
    return v * 1.6
