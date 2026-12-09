"""Bake the greybox study to lightmap atlases and export an unlit GLB for the web.

Run:
  "/Applications/Blender 5.app/Contents/MacOS/Blender" -b blender/sherlock_study_greybox.blend \
      --python blender/bake_and_export.py -- [--out build/study_raw.glb] [--quick]

--quick drops to 16 samples and 1/4 resolution for pipeline testing.

Pipeline:
  1. Remove the preview-only volume, the window glass and the exterior cards (the
     exterior is exported with flat emissive colours instead of being baked).
  2. Realise modifiers and parenting, then join every mesh into one object per atlas:
     Shell, FireplaceBuiltins, Furniture, Props.
  3. Give each joined mesh a "Lightmap" UV map (Smart UV Project, island margin 0.02).
  4. Bake Cycles COMBINED (direct + indirect diffuse/transmission/emission, no
     glossy) on the Metal GPU, 128 samples, then denoise with OpenImageDenoise via the
     compositor.
  5. Store each atlas as an sRGB PNG scaled into 0..1 and swap every material for one
     emissive material per atlas whose emission strength restores the HDR range.
  6. Export GLB with cameras and empties (including STA_* station targets).
"""
import bpy, math, os, sys, time
import numpy as np
from mathutils import Vector

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
QUICK = "--quick" in argv
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(bpy.data.filepath)))
OUT = os.path.join(ROOT, "build", "study_raw.glb")
if "--out" in argv:
    OUT = os.path.abspath(argv[argv.index("--out") + 1])
TEX_DIR = os.path.join(os.path.dirname(OUT), "lightmaps")
os.makedirs(TEX_DIR, exist_ok=True)

SAMPLES = 16 if QUICK else 128
RES_DIV = 4 if QUICK else 1
ATLAS_RES = {"Shell": 2048, "FireplaceBuiltins": 1024, "Furniture": 2048, "Props": 1024}
MARGIN_PX = 16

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
scene.cycles.use_denoising = False          # bakes are denoised explicitly below
scene.cycles.max_bounces = 6
log("devices:", [d.name for d in prefs.devices if d.use])

# ---------------------------------------------------------------- cleanup
def delete(names):
    for n in names:
        o = bpy.data.objects.get(n)
        if o:
            bpy.data.objects.remove(o, do_unlink=True)

delete(["Atmosphere_Volume_PREVIEWONLY", "Window_Glass"])

# Exterior cards: export with flat emissive colour, never baked (huge, far away).
EXTERIOR = [bpy.data.objects[n] for n in ("Exterior_Sky", "Exterior_Trees")]

# ---------------------------------------------------------------- station targets
# Look-at points from build_study.py; the web app orbits around these.
STATIONS = {
    "STA_00_Overview": ("CAM_00_Overview", (2.9, 3.9, 1.05)),
    "STA_01_ThinkingChair": ("CAM_01_ThinkingChair", (2.5, 4.1, 1.05)),
    "STA_02_Desk": ("CAM_02_Desk", (4.25, 1.55, 0.78)),
    "STA_03_PuzzleBox": ("CAM_03_PuzzleBox", (0.2, 3.6, 0.98)),
}
sta_coll = bpy.data.collections.get("11_Cameras")
for name, (cam, target) in STATIONS.items():
    e = bpy.data.objects.new(name, None)
    e.location = target
    e["camera"] = cam
    sta_coll.objects.link(e)
    bpy.data.objects[cam]["station"] = name
    bpy.data.objects[cam]["aspect"] = 9 / 16

# ---------------------------------------------------------------- atlas groups
PROP_NAMES = ("Desk_Paper", "Desk_BookStack", "Desk_Mug", "Desk_PenPot", "Desk_InkDish",
              "PuzzleBox_HERO", "Mantel_Ornament", "Door_Knob")

def atlas_for(o):
    if o in EXTERIOR:
        return None
    colls = {c.name for c in o.users_collection}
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

# Realise modifiers (bevels) and unparent while keeping world transforms.
all_meshes = [o for g in groups.values() for o in g] + EXTERIOR
select_only(all_meshes)
bpy.ops.object.make_single_user(object=True, obdata=True)
bpy.ops.object.convert(target="MESH")
bpy.ops.object.parent_clear(type="CLEAR_KEEP_TRANSFORM")

joined = {}
for name, objs in groups.items():
    select_only(objs)
    bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active
    o.name = o.data.name = f"BAKED_{name}"
    select_only([o])
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    joined[name] = o
select_only(EXTERIOR)
bpy.ops.object.join()
ext = bpy.context.view_layer.objects.active
ext.name = ext.data.name = "EXTERIOR"

# ---------------------------------------------------------------- cull never-seen faces
# Outer faces of the shell and the undersides of things standing on the floor would
# otherwise take a large share of atlas space.
import bmesh
RW, RD, RH, EPS = 5.0, 4.6, 3.2, 0.012
def never_seen(f):
    c, n = f.calc_center_median(), f.normal
    return ((n.x > 0.5 and c.x > RW + 0.11) or (n.x < -0.5 and c.x < -EPS) or
            (n.y > 0.5 and c.y > RD + EPS) or (n.y < -0.5 and c.y < -EPS) or
            (n.z > 0.5 and c.z > RH + EPS) or (n.z < -0.5 and c.z < 0.006))
for name, o in joined.items():
    bm = bmesh.new(); bm.from_mesh(o.data)
    dead = [f for f in bm.faces if never_seen(f)]
    bmesh.ops.delete(bm, geom=dead, context="FACES")
    bm.to_mesh(o.data); bm.free()
    log(f"cull {name}: removed {len(dead)} faces")

# ---------------------------------------------------------------- lightmap UVs
for name, o in joined.items():
    me = o.data
    while me.uv_layers:
        me.uv_layers.remove(me.uv_layers[0])
    uv = me.uv_layers.new(name="Lightmap")
    me.uv_layers.active = uv
    uv.active_render = True
    select_only([o])
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.02,
                             area_weight=0.0, correct_aspect=True, scale_to_bounds=False)
    bpy.ops.uv.select_all(action="SELECT")
    bpy.ops.uv.pack_islands(udim_source="CLOSEST_UDIM", rotate=True, rotate_method="CARDINAL",
                            scale=True, merge_overlap=False, margin_method="FRACTION",
                            margin=0.02, shape_method="CONCAVE")
    bpy.ops.object.mode_set(mode="OBJECT")
    log(f"UV {name}: {len(me.polygons)} faces")

# ---------------------------------------------------------------- bake prep
# Metals have no diffuse response, so with glossy excluded they would bake black.
# Bake them as dielectrics of the same base colour instead.
for m in bpy.data.materials:
    if not m.node_tree:
        continue
    for n in m.node_tree.nodes:
        if n.type == "BSDF_PRINCIPLED":
            n.inputs["Metallic"].default_value = 0.0

def ensure_bake_node(mat, img):
    nt = mat.node_tree
    n = nt.nodes.get("__bake_target")
    if n is None:
        n = nt.nodes.new("ShaderNodeTexImage")
        n.name = "__bake_target"
    n.image = img
    nt.nodes.active = n
    n.select = True

# ---------------------------------------------------------------- denoise via compositor
def denoise(img):
    """Run OpenImageDenoise over a float image through the compositor, return ndarray."""
    w, h = img.size
    tree = bpy.data.node_groups.new("BakeDenoise", "CompositorNodeTree")
    tree.interface.new_socket("Image", in_out="OUTPUT", socket_type="NodeSocketColor")
    n_img = tree.nodes.new("CompositorNodeImage"); n_img.image = img
    n_dn = tree.nodes.new("CompositorNodeDenoise")
    for attr, val in (("use_hdr", True), ("prefilter", "ACCURATE"), ("quality", "HIGH")):
        if hasattr(n_dn, attr):
            setattr(n_dn, attr, val)
    for key, val in (("HDR", True),):
        if key in n_dn.inputs:
            n_dn.inputs[key].default_value = val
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
    dn.colorspace_settings.name = "Non-Color"   # EXR is already scene-linear; read raw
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
    log(f"baking {name} {res}x{res} @ {SAMPLES} spp")
    bpy.ops.object.bake(type="COMBINED",
                        pass_filter={"DIRECT", "INDIRECT", "DIFFUSE", "TRANSMISSION", "EMIT"},
                        margin=MARGIN_PX // RES_DIV + 2, margin_type="EXTEND",
                        uv_layer="Lightmap", use_clear=True, target="IMAGE_TEXTURES")
    log(f"baked {name}")
    try:
        px = denoise(img)
        log(f"denoised {name}")
    except Exception as e:  # keep the pipeline alive; report loudly
        log(f"!! denoise failed for {name}: {e!r}; using raw bake")
        px = np.array(img.pixels[:], dtype=np.float32).reshape(res, res, 4)

    rgb = px[..., :3]
    peak = float(np.percentile(rgb.max(axis=2), 99.7))
    # Emission strength that restores the HDR range. Fill the 8-bit range per atlas;
    # cap at 4 so lamp hotspots clip rather than crushing everything else.
    k = float(np.clip(peak, 0.05, 4.0))
    scale_for[name] = k
    out = np.ones_like(px)
    out[..., :3] = linear_to_srgb(rgb / k)
    png = bpy.data.images.new(f"LM_{name}", res, res, alpha=False)
    png.colorspace_settings.name = "sRGB"
    png.pixels.foreach_set(out.ravel())
    png.filepath_raw = os.path.join(TEX_DIR, f"LM_{name}.png")
    png.file_format = "PNG"
    png.save()
    png.reload()
    bpy.data.images.remove(img)
    log(f"{name}: peak {peak:.3f} -> emission strength {k:.3f}")

# ---------------------------------------------------------------- unlit (emissive) materials
def emissive_material(name, image=None, color=(1, 1, 1), strength=1.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Base Color"].default_value = (0, 0, 0, 1)
    bsdf.inputs["Roughness"].default_value = 1.0
    bsdf.inputs["Specular IOR Level"].default_value = 0.0
    bsdf.inputs["Emission Strength"].default_value = strength
    if image:
        tex = nt.nodes.new("ShaderNodeTexImage"); tex.image = image
        tex.interpolation = "Linear"; tex.extension = "EXTEND"
        uvn = nt.nodes.new("ShaderNodeUVMap"); uvn.uv_map = "Lightmap"
        nt.links.new(uvn.outputs["UV"], tex.inputs["Vector"])
        nt.links.new(tex.outputs["Color"], bsdf.inputs["Emission Color"])
    else:
        bsdf.inputs["Emission Color"].default_value = (*color, 1)
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return m

def set_single_material(o, m):
    o.data.materials.clear()
    o.data.materials.append(m)
    for p in o.data.polygons:
        p.material_index = 0

for name, o in joined.items():
    img = bpy.data.images[f"LM_{name}"]
    set_single_material(o, emissive_material(f"MAT_{name}", img, strength=scale_for[name]))

# Exterior keeps its two slots with flat emissive colours (sky, trees).
for slot in ext.material_slots:
    src = slot.material
    b = src.node_tree.nodes["Principled BSDF"]
    col = tuple(b.inputs["Emission Color"].default_value)[:3]
    st = b.inputs["Emission Strength"].default_value
    slot.material = emissive_material(f"MAT_EXT_{src.name}", color=col, strength=st)
ext.data.uv_layers.clear() if hasattr(ext.data.uv_layers, "clear") else None

# ---------------------------------------------------------------- export
bpy.ops.object.select_all(action="DESELECT")
keep_types = {"MESH", "CAMERA", "EMPTY"}
for o in scene.objects:
    o.hide_set(False)
    o.select_set(o.type in keep_types)

bpy.ops.export_scene.gltf(
    filepath=OUT,
    export_format="GLB",
    use_selection=True,
    export_cameras=True,
    export_lights=False,
    export_extras=True,
    export_yup=True,
    export_apply=True,
    export_normals=False,          # unlit: normals are dead weight
    export_tangents=False,
    export_texcoords=True,
    export_image_format="AUTO",
    export_materials="EXPORT",
)
log("exported", OUT, f"{os.path.getsize(OUT) / 1e6:.2f} MB", "scales:",
    {k: round(v, 3) for k, v in scale_for.items()})
