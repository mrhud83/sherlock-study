"""Bake the ink-style study to lighting-only lightmaps and export a GLB for the web ink shader.

Run:
  "/Applications/Blender 5.app/Contents/MacOS/Blender" -b blender/study_ink.blend \
      --python blender/bake_and_export.py -- [--out build/full/study_raw.glb] [--quick]

The web renders everything as pen and ink, so the bake carries *light*, not colour:
  * every material is baked as the same neutral grey diffuse (lamp shades and flames still
    emit), Cycles DIFFUSE direct + indirect without the colour term, 128 spp, Metal GPU,
    denoised with OpenImageDenoise through the compositor;
  * per-face ink data goes into a float colour attribute "Ink" = (albedo, pattern/32, emit, 1),
    read from each material's ink_albedo / ink_pattern custom properties;
  * UV map "UVMap" holds world-scale (metres) planar pattern coordinates, or 0..1 per face for
    decals (pictures, puzzle box faces, the note); UV map "Lightmap" is Smart UV Project, packed per
    atlas with a ~4 texel island margin;
  * meshes are joined into four atlases (Shell, FireplaceBuiltins, Furniture, Props), plus the
    unbaked paper "Exterior" outside the window;
  * normals are exported because the web outline pass needs them.
"""
import bpy, bmesh, json, math, os, random, sys, time
import numpy as np
from mathutils import Vector

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
QUICK = "--quick" in argv
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(bpy.data.filepath)))
OUT = os.path.join(ROOT, "build", "full", "study_raw.glb")
if "--out" in argv:
    OUT = os.path.abspath(argv[argv.index("--out") + 1])
TEX_DIR = os.path.join(os.path.dirname(OUT), "lightmaps")
os.makedirs(TEX_DIR, exist_ok=True)

SAMPLES = 16 if QUICK else 128
RES_DIV = 4 if QUICK else 1
ATLAS_RES = {"Shell": 2048, "FireplaceBuiltins": 1024, "Furniture": 2048, "Props": 1024, "Street": 1024, "Hall": 1024}
MARGIN_PX = 16
DECALS = {8, 9, 10, 11, 12, 15, 17}  # TREE, BOTANICAL, BOX_FRONT, BOX_TOP, NOTE, ATLAS, LETTER
PAT_ATLAS = 15
PAT_FLAME = 6
PAT_BOOK = 5
ART = json.load(open(os.path.join(ROOT, "art", "atlas.json")))
PATTERN_DIV = 32.0

scene = bpy.context.scene
t0 = time.time()
def log(*a):
    print(f"[bake {time.time() - t0:6.1f}s]", *a, flush=True)

# ---------------------------------------------------------------- device
prefs = bpy.context.preferences.addons["cycles"].preferences
prefs.compute_device_type = "METAL"
prefs.get_devices()
for d in prefs.devices:
    d.use = d.type == "METAL"
if not any(d.use for d in prefs.devices):
    raise RuntimeError("No Metal device found")
scene.render.engine = "CYCLES"
scene.cycles.device = "GPU"
scene.cycles.samples = SAMPLES
scene.cycles.use_denoising = False
scene.cycles.max_bounces = 6
log("devices:", [d.name for d in prefs.devices if d.use])

for n in ("Atmosphere_Volume_PREVIEWONLY", "Window_Glass"):
    if n in bpy.data.objects:
        bpy.data.objects.remove(bpy.data.objects[n], do_unlink=True)
EXTERIOR = [o for o in scene.objects if o.type == "MESH" and o.name.startswith("Exterior_")]
# people are exported whole and unbaked (the viewer moves them); occluders only cast shadows in the bake
PEOPLE = [o for o in scene.objects if o.type == "MESH" and "People" in {c.name for c in o.users_collection}]
# movables (the violin, its bow, the hands that pick them up): indoors, unbaked, exported whole
MOVABLES = [o for o in scene.objects if o.type == "MESH" and "Movables" in {c.name for c in o.users_collection}]
OCCLUDERS = [o for o in scene.objects if o.type == "MESH" and o.name.startswith("Occluder_")]
OUTDOOR = {o.name for o in scene.objects if o.type == "MESH" and
           ({c.name for c in o.users_collection} & {"12_Street", "13_Exterior", "People"} or o in EXTERIOR)}

# ---------------------------------------------------------------- station targets
def look_target(cam, dist=3.0):
    return cam.matrix_world @ Vector((0, 0, -dist))
for cam in [o for o in scene.objects if o.type == "CAMERA"]:
    name = "STA_" + cam.name[4:]
    e = bpy.data.objects.new(name, None)
    e.location = look_target(cam)
    e["camera"] = cam.name
    cam.users_collection[0].objects.link(e)
    cam["station"] = name
    cam["aspect"] = 9 / 16

# ---------------------------------------------------------------- atlas groups
PROP_NAMES = ("PuzzleBox", "Note", "Teacup", "Saucer", "Skull", "Mantel_Book", "Picture_",
              "Desk_Books", "Desk_Inkwell", "Desk_Quill", "BellJar", "Botanical_",
              "Paper_", "GameLetter", "Crumple_")
def atlas_for(o):
    if o in EXTERIOR or o in PEOPLE or o in MOVABLES or o in OCCLUDERS:
        return None
    colls = {c.name for c in o.users_collection}
    if "12_Street" in colls:
        return "Street"
    if "14_Hall" in colls:
        return "Hall"
    if o.name.startswith(PROP_NAMES) or "09_Props" in colls:
        return "Props"
    if colls & {"01_Shell", "04_Window"}:
        return "Shell"
    if colls & {"02_Fireplace", "03_Builtins"}:
        return "FireplaceBuiltins"
    return "Furniture"

groups = {k: [] for k in ATLAS_RES}
for o in [o for o in scene.objects if o.type == "MESH"]:
    g = atlas_for(o)
    if g:
        groups[g].append(o)
for k, v in groups.items():
    log(f"{k}: {len(v)} meshes")

def select_only(objs, active=None):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = active or objs[0]

all_meshes = [o for g in groups.values() for o in g] + EXTERIOR
select_only(all_meshes)
bpy.ops.object.make_single_user(object=True, obdata=True)
bpy.ops.object.convert(target="MESH")
bpy.ops.object.parent_clear(type="CLEAR_KEEP_TRANSFORM")
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

# ---------------------------------------------------------------- per-face ink data + pattern UVs
def face_uv(co, n, decal, bounds):
    """World-space planar mapping by dominant normal axis, oriented as seen from outside."""
    ax = max(range(3), key=lambda i: abs(n[i]))
    s = 1 if n[ax] >= 0 else -1
    x, y, z = co
    if ax == 2:   u, v = x, y * s              # floor/ceiling: x right, y away
    elif ax == 1: u, v = -x * s, z             # north/south facing
    else:         u, v = y * s, z              # east/west facing
    if decal:
        (u0, v0), (u1, v1) = bounds
        return ((u - u0) / max(u1 - u0, 1e-6), (v - v0) / max(v1 - v0, 1e-6))
    return (u, v)

def write_ink(o):
    me = o.data
    outdoor = 0.0 if o.name in OUTDOOR else 1.0       # alpha 0 = out of doors (fogged by the viewer)
    cell = ART.get(o.get("atlas", ""), None)
    flame_base, flame_h = o.get("flame_base"), o.get("flame_h")
    rot = int(o.get("atlas_rot", 0))
    while me.uv_layers:
        me.uv_layers.remove(me.uv_layers[0])
    uv = me.uv_layers.new(name="UVMap")
    if "Ink" in me.color_attributes:
        me.color_attributes.remove(me.color_attributes["Ink"])
    col = me.color_attributes.new("Ink", "FLOAT_COLOR", "CORNER")
    mats = [s.material for s in o.material_slots]
    # books: every volume (a connected island) gets its own number in the third channel, so the
    # viewer can bind, band and hatch each one differently; their faces map 0..1 for the bands
    book_var = {}
    if any(m and int(m.get("ink_pattern", 0)) == PAT_BOOK for m in mats):
        parent = list(range(len(me.vertices)))
        def find(i):
            while parent[i] != i:
                parent[i] = parent[parent[i]]; i = parent[i]
            return i
        for p in me.polygons:
            vs = list(p.vertices)
            for v in vs[1:]:
                ra, rb = find(vs[0]), find(v)
                if ra != rb: parent[rb] = ra
        rng = random.Random(o.name)
        seen = {}
        for p in me.polygons:
            r_ = find(p.vertices[0])
            if r_ not in seen: seen[r_] = rng.random()
            book_var[p.index] = seen[r_]
    for p in me.polygons:
        m = mats[p.material_index] if p.material_index < len(mats) else None
        albedo = float(m.get("ink_albedo", 0.8)) if m else 0.8
        pat = int(m.get("ink_pattern", 0)) if m else 0
        emit = 1.0 if (m and float(m.get("ink_emit", 0)) > 0) else 0.0
        n = p.normal
        decal = pat in DECALS or pat == PAT_BOOK
        if pat == PAT_BOOK:
            emit = book_var.get(p.index, 0.5)
        raw = [face_uv(me.vertices[me.loops[li].vertex_index].co, n, False, None) for li in p.loop_indices]
        # a picture hung crooked (o["atlas_tilt"], radians, turned about the wall's normal): turn its
        # face coordinates back level first, so the picture fills its tilted canvas square
        tilt = float(o.get("atlas_tilt", 0.0)) if decal else 0.0
        if tilt:
            cu, cv = sum(r[0] for r in raw) / len(raw), sum(r[1] for r in raw) / len(raw)
            ct, st_ = math.cos(tilt), math.sin(tilt)
            raw = [(cu + (r[0] - cu) * ct - (r[1] - cv) * st_, cv + (r[0] - cu) * st_ + (r[1] - cv) * ct) for r in raw]
        bounds = ((min(r[0] for r in raw), min(r[1] for r in raw)), (max(r[0] for r in raw), max(r[1] for r in raw)))
        if pat == PAT_ATLAS and not cell:
            raise RuntimeError(f"{o.name}: atlas material without an atlas cell")
        for li, r in zip(p.loop_indices, raw):
            if decal and tilt:
                (bu0, bv0), (bu1, bv1) = bounds
                fu, fv = (r[0] - bu0) / max(bu1 - bu0, 1e-6), (r[1] - bv0) / max(bv1 - bv0, 1e-6)
                if pat == PAT_ATLAS:
                    u0, v0, u1, v1 = cell["rect"]
                    fu, fv = u0 + fu * (u1 - u0), v0 + fv * (v1 - v0)
                uv.data[li].uv = (fu, fv)
            elif decal:
                fu, fv = face_uv(me.vertices[me.loops[li].vertex_index].co, n, decal, bounds)
                if rot == 1:
                    fu, fv = 1 - fv, fu
                if pat == PAT_ATLAS:
                    u0, v0, u1, v1 = cell["rect"]
                    fu, fv = u0 + fu * (u1 - u0), v0 + fv * (v1 - v0)
                uv.data[li].uv = (fu, fv)
            elif pat == PAT_FLAME and flame_base is not None:
                # flames: (height above the flame's own base, its full height), for the viewer's animation
                uv.data[li].uv = (max(0.0, (o.matrix_world @ me.vertices[me.loops[li].vertex_index].co).z - flame_base), flame_h)
            else:
                uv.data[li].uv = r
            col.data[li].color = (albedo, pat / PATTERN_DIV, emit, outdoor)
    me.color_attributes.active_color = col

for o in all_meshes + PEOPLE + MOVABLES:
    write_ink(o)
for o in PEOPLE + MOVABLES:                 # their true pivots (compression moves mesh origins)
    loc, q, _ = o.matrix_world.decompose()
    o["pivot"] = [loc.x, loc.y, loc.z, q.w, q.x, q.y, q.z]
log("ink attributes + pattern UVs written")

joined = {}
for name, objs in groups.items():
    select_only(objs)
    bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active
    o.name = o.data.name = f"BAKED_{name}"
    joined[name] = o
select_only(EXTERIOR)
bpy.ops.object.join()
ext = bpy.context.view_layer.objects.active
ext.name = ext.data.name = "EXTERIOR"

# ---------------------------------------------------------------- cull never-seen faces
W, D, H, S, EPS = 6.4, 5.2, 7.0, -2.6, 0.012
def never_seen(f):
    c, n = f.calc_center_median(), f.normal
    return ((n.x > 0.5 and c.x > W + 0.16) or (n.x < -0.5 and c.x < -EPS) or
            (n.y > 0.5 and c.y > D + EPS) or (n.y < -0.5 and c.y < S - EPS) or
            (n.z > 0.5 and c.z > H + EPS) or (n.z < -0.5 and c.z < 0.006))
def never_seen_street(f):
    # Outside is only ever seen from inside the room: Baker Street (east) through the east window,
    # the mews (south) through the side window. Faces turned away from the room, and undersides
    # below eye level, are never seen.
    c, n = f.calc_center_median(), f.normal
    if n.z < -0.5 and c.z < 1.0:
        return True
    if c.x < W + 0.3 and c.y < S:          # the mews
        return n.y < -0.5 or (n.x > 0.5 and c.x > W)
    return n.x > 0.5
def never_seen_hall(f):
    # the hall and the dining room are walked through and looked round, so only the outsides of
    # their own walls (and the undersides of their floors) are never seen
    c, n = f.calc_center_median(), f.normal
    if n.z < -0.5 and c.z < 0.006:
        return True
    if c.y < -2.6 and c.x > -1.7:                             # the landing outside the study door
        return (n.y < -0.5 and c.y < -4.4 - EPS) or (n.x > 0.5 and c.x > 2.8 + EPS) or (n.z > 0.5 and c.z > 3.9 + EPS)
    if c.x > -4.75:                                           # the hall: x -4.6..-0.15, y -0.35..1.45
        return (n.y < -0.5 and c.y < -0.35 - EPS) or (n.y > 0.5 and c.y > 1.45 + EPS) or (n.z > 0.5 and c.z > 3.6 + EPS)
    return ((n.x < -0.5 and c.x < -9.4 - EPS) or (n.y < -0.5 and c.y < -2.2 - EPS) or
            (n.y > 0.5 and c.y > 3.3 + EPS) or (n.z > 0.5 and c.z > 4.4 + EPS))
for name, o in joined.items():
    bm = bmesh.new(); bm.from_mesh(o.data)
    test = never_seen_street if name == "Street" else never_seen_hall if name == "Hall" else never_seen
    dead = [f for f in bm.faces if test(f)]
    bmesh.ops.delete(bm, geom=dead, context="FACES")
    bm.to_mesh(o.data); bm.free()
    log(f"cull {name}: removed {len(dead)} faces, {len(o.data.polygons)} left")

# ---------------------------------------------------------------- lightmap UVs
for name, o in joined.items():
    me = o.data
    lm = me.uv_layers.new(name="Lightmap")
    me.uv_layers.active = lm
    me.uv_layers["UVMap"].active_render = True
    select_only([o])
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    # Island margin of ~4 texels. The earlier 0.02 (2% of the atlas per island) cannot fit the
    # thousands of islands books and turned legs produce, and the packer shrinks them to nothing.
    margin = (2.0 if name == "Street" else 4.0) / ATLAS_RES[name]
    bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=margin,
                             area_weight=0.0, correct_aspect=True, scale_to_bounds=False)
    bpy.ops.uv.select_all(action="SELECT")
    bpy.ops.uv.pack_islands(udim_source="CLOSEST_UDIM", rotate=True, rotate_method="CARDINAL",
                            scale=True, merge_overlap=False, margin_method="FRACTION",
                            margin=margin, shape_method="CONCAVE")
    bpy.ops.object.mode_set(mode="OBJECT")
    # Report faces whose lightmap UVs collapsed (they would sample a single texel).
    bm = bmesh.new(); bm.from_mesh(me)
    lay = bm.loops.layers.uv["Lightmap"]
    def uv_area(f):
        pts = [l[lay].uv for l in f.loops]
        return abs(sum(pts[i].x * pts[(i + 1) % len(pts)].y - pts[(i + 1) % len(pts)].x * pts[i].y for i in range(len(pts)))) / 2
    bad = [f for f in bm.faces if f.calc_area() > 1e-4 and uv_area(f) < 1e-9]
    log(f"UV {name}: {len(me.polygons)} faces, {len(bad)} collapsed")
    bm.free()

# ---------------------------------------------------------------- bake prep: neutral grey world
for m in bpy.data.materials:
    if not m.node_tree:
        continue
    for n in m.node_tree.nodes:
        if n.type == "BSDF_PRINCIPLED" and m.name.startswith("window_lit"):
            n.inputs["Emission Strength"].default_value = 0.0
        if n.type == "BSDF_PRINCIPLED":
            n.inputs["Base Color"].default_value = (0.8, 0.8, 0.8, 1)
            n.inputs["Metallic"].default_value = 0.0
            if "Transmission Weight" in n.inputs:
                n.inputs["Transmission Weight"].default_value = 0.0

def ensure_bake_node(mat, img):
    nt = mat.node_tree
    n = nt.nodes.get("__bake_target") or nt.nodes.new("ShaderNodeTexImage")
    n.name = "__bake_target"
    n.image = img
    nt.nodes.active = n

def denoise(img):
    w, h = img.size
    tree = bpy.data.node_groups.new("BakeDenoise", "CompositorNodeTree")
    tree.interface.new_socket("Image", in_out="OUTPUT", socket_type="NodeSocketColor")
    n_img = tree.nodes.new("CompositorNodeImage"); n_img.image = img
    n_dn = tree.nodes.new("CompositorNodeDenoise")
    for attr, val in (("use_hdr", True), ("prefilter", "ACCURATE"), ("quality", "HIGH")):
        if hasattr(n_dn, attr):
            setattr(n_dn, attr, val)
    if "HDR" in n_dn.inputs:
        n_dn.inputs["HDR"].default_value = True
    n_out = tree.nodes.new("NodeGroupOutput")
    tree.links.new(n_img.outputs["Image"], n_dn.inputs["Image"])
    tree.links.new(n_dn.outputs["Image"], n_out.inputs[0])
    prev = (scene.render.engine, scene.render.resolution_x, scene.render.resolution_y,
            scene.render.resolution_percentage, scene.compositing_node_group)
    scene.compositing_node_group = tree
    scene.render.use_compositing = True
    scene.render.engine = "BLENDER_WORKBENCH"
    scene.render.resolution_x, scene.render.resolution_y = w, h
    scene.render.resolution_percentage = 100
    path = os.path.join(TEX_DIR, f"_{img.name}_dn.exr")
    s = scene.render.image_settings
    s.file_format = "OPEN_EXR"; s.color_depth = "32"; s.exr_codec = "ZIP"
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)
    (scene.render.engine, scene.render.resolution_x, scene.render.resolution_y,
     scene.render.resolution_percentage, scene.compositing_node_group) = prev
    bpy.data.node_groups.remove(tree)
    dn = bpy.data.images.load(path)
    dn.colorspace_settings.name = "Non-Color"
    arr = np.array(dn.pixels[:], dtype=np.float32).reshape(h, w, 4)
    bpy.data.images.remove(dn)
    os.remove(path)
    return arr

def linear_to_srgb(x):
    x = np.clip(x, 0.0, 1.0)
    return np.where(x <= 0.0031308, x * 12.92, 1.055 * np.power(x, 1 / 2.4) - 0.055)

# ---------------------------------------------------------------- bake
scale_for = {}
for name, o in joined.items():
    res = ATLAS_RES[name] // RES_DIV
    img = bpy.data.images.new(f"LM_{name}_float", res, res, float_buffer=True, alpha=False)
    img.colorspace_settings.name = "Linear Rec.709"
    for slot in o.material_slots:
        if slot.material:
            ensure_bake_node(slot.material, img)
    select_only([o])
    # night street: clean shadows; fireplace and bookcases: smooth firelight on the pale marble
    scene.cycles.samples = SAMPLES * ((3 if name == "Street" else 4 if name == "FireplaceBuiltins" else 1) if not QUICK else 1)
    log(f"baking {name} {res}x{res} @ {scene.cycles.samples} spp")
    bpy.ops.object.bake(type="DIFFUSE", pass_filter={"DIRECT", "INDIRECT"},
                        margin=MARGIN_PX // RES_DIV + 2, margin_type="EXTEND",
                        uv_layer="Lightmap", use_clear=True, target="IMAGE_TEXTURES")
    try:
        px = denoise(img)
    except Exception as e:
        log(f"!! denoise failed for {name}: {e!r}; using raw bake")
        px = np.array(img.pixels[:], dtype=np.float32).reshape(res, res, 4)
    lum = px[..., 0] * 0.2126 + px[..., 1] * 0.7152 + px[..., 2] * 0.0722
    peak = float(np.percentile(lum, 99.7))
    k = float(np.clip(peak, 0.05, 8.0))
    scale_for[name] = k
    g = linear_to_srgb(lum / k)
    out = np.ones((res, res, 4), dtype=np.float32)
    out[..., 0] = out[..., 1] = out[..., 2] = g
    png = bpy.data.images.new(f"LM_{name}", res, res, alpha=False)
    png.colorspace_settings.name = "sRGB"
    png.pixels.foreach_set(out.ravel())
    png.filepath_raw = os.path.join(TEX_DIR, f"LM_{name}.png")
    png.file_format = "PNG"
    png.save(); png.reload()
    bpy.data.images.remove(img)
    log(f"{name}: light p99.7 {peak:.3f} -> scale {k:.3f}")

# ---------------------------------------------------------------- export materials
def lightmap_material(name, image, strength):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree; nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Base Color"].default_value = (0, 0, 0, 1)
    bsdf.inputs["Emission Strength"].default_value = strength
    if image:
        tex = nt.nodes.new("ShaderNodeTexImage"); tex.image = image; tex.extension = "EXTEND"
        uvn = nt.nodes.new("ShaderNodeUVMap"); uvn.uv_map = "Lightmap"
        nt.links.new(uvn.outputs["UV"], tex.inputs["Vector"])
        nt.links.new(tex.outputs["Color"], bsdf.inputs["Emission Color"])
    else:
        bsdf.inputs["Emission Color"].default_value = (1, 1, 1, 1)
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    m["lightmap_scale"] = strength
    return m

def set_single_material(o, m):
    o.data.materials.clear()
    o.data.materials.append(m)
    for p in o.data.polygons:
        p.material_index = 0

for name, o in joined.items():
    set_single_material(o, lightmap_material(f"MAT_{name}", bpy.data.images[f"LM_{name}"], scale_for[name]))
set_single_material(ext, lightmap_material("MAT_Exterior", None, 1.0))
unlit = lightmap_material("MAT_Unlit", None, 1.0)
for o in PEOPLE + MOVABLES:
    set_single_material(o, unlit)
for o in OCCLUDERS:
    bpy.data.objects.remove(o, do_unlink=True)

bpy.ops.object.select_all(action="DESELECT")
for o in scene.objects:
    o.hide_set(False)
    o.select_set(o.type in {"MESH", "CAMERA", "EMPTY"})
bpy.ops.export_scene.gltf(
    filepath=OUT, export_format="GLB", use_selection=True,
    export_cameras=True, export_lights=False, export_extras=True, export_yup=True,
    export_apply=True, export_normals=True, export_tangents=False, export_texcoords=True,
    export_vertex_color="NAME", export_vertex_color_name="Ink", export_all_vertex_colors=False,
    export_image_format="AUTO", export_materials="EXPORT",
)
log("exported", OUT, f"{os.path.getsize(OUT) / 1e6:.2f} MB", "scales:",
    {k: round(v, 3) for k, v in scale_for.items()})
