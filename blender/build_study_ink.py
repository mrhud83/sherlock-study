"""The Detective's Study, ink-drawing edition.

  "/Applications/Blender 5.app/Contents/MacOS/Blender" -b --python blender/build_study_ink.py -- blender/study_ink.blend

Units: meters. +X east (window wall), +Y north (fireplace wall), +Z up.
Proportions are exaggerated on purpose: a 7 m ceiling, a very tall arched window, spindly
furniture. Every material carries two custom properties read by the bake/export script:
  ink_albedo   0..1 paper (1) to ink (0) tone of the surface
  ink_pattern  pattern id understood by the web ink shader (see PAT below / src/ink.js)
"""
import bpy, bmesh, json, math, os, random, sys
from mathutils import Vector, Matrix

random.seed(1897)
argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
OUT = argv[0] if argv else "study_ink.blend"

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
W, D, H = 6.4, 5.2, 7.0
S = -2.6                       # the south wall (the door and a second window)
ZST = -4.4                     # Baker Street, one flight of seventeen steps below the floor
ATLAS = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "art", "atlas.json")))

PAT = dict(PLAIN=0, DAMASK=1, FLEUR=2, RUG=3, FLOOR=4, BOOK=5, FLAME=6, PAPER=7,
           TREE=8, BOTANICAL=9, BOX_FRONT=10, BOX_TOP=11, NOTE=12, FRINGE=13, GLOW=14,
           ATLAS=15, BRICK=16)

# ---------------------------------------------------------------- collections
def coll(name):
    c = bpy.data.collections.new(name)
    scene.collection.children.link(c)
    return c
C = {n: coll(n) for n in ["01_Shell", "02_Fireplace", "03_Builtins", "04_Window",
                          "05_Station_ThinkingChair", "06_Station_Desk", "07_Station_PuzzleBox",
                          "08_Furniture", "09_Props", "10_Lighting", "11_Cameras", "12_Street",
                          "13_Exterior"]}

# ---------------------------------------------------------------- materials
def mat(name, albedo, pattern="PLAIN", emit=0.0, emit_col=(1.0, 0.8, 0.5)):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (albedo, albedo, albedo, 1)
    b.inputs["Roughness"].default_value = 0.9
    if emit:
        b.inputs["Emission Color"].default_value = (*emit_col, 1)
        b.inputs["Emission Strength"].default_value = emit
    m["ink_albedo"] = albedo
    m["ink_pattern"] = PAT[pattern]
    m["ink_emit"] = emit
    m.diffuse_color = (albedo, albedo, albedo, 1)
    return m

M = dict(
    plaster=mat("plaster_white", 0.97),
    damask=mat("wallpaper_damask", 0.93, "DAMASK"),
    floor=mat("floor_boards", 0.78, "FLOOR"),
    ceiling=mat("ceiling", 0.95),
    trim=mat("trim_white", 0.9),
    marble=mat("mantel_marble", 0.93),
    soot=mat("firebox_soot", 0.03),
    iron=mat("grate_iron", 0.08),
    log=mat("logs", 0.55),
    flame=mat("flame", 1.0, "FLAME", emit=6.0, emit_col=(1.0, 0.62, 0.25)),
    case=mat("bookcase_wood", 0.42),
    case_back=mat("bookcase_back", 0.3),
    ebony=mat("ebony", 0.07),
    walnut=mat("walnut", 0.32),
    leather=mat("leather_black", 0.2),
    wool=mat("throw_wool", 0.92),
    fringe=mat("throw_fringe", 0.9, "FRINGE"),
    fleur=mat("upholstery_fleur", 0.94, "FLEUR"),
    rug=mat("rug_sprig", 0.94, "RUG"),
    rug_border=mat("rug_border", 0.6),
    curtain=mat("curtain_velvet", 0.22),
    frame=mat("window_frame", 0.35),
    sky=mat("sky_paper", 1.0, "PAPER"),
    shade=mat("lampshade", 0.96, "GLOW", emit=1.5, emit_col=(1.0, 0.85, 0.6)),
    brass=mat("brass", 0.5),
    paper=mat("paper", 0.97),
    note=mat("note", 1.0, "NOTE"),
    tree=mat("picture_tree", 1.0, "TREE"),
    botanical=mat("picture_botanical", 1.0, "BOTANICAL"),
    box_front=mat("puzzlebox_front", 1.0, "BOX_FRONT"),
    box_top=mat("puzzlebox_top", 1.0, "BOX_TOP"),
    box=mat("puzzlebox_ebony", 0.05),
    china=mat("china", 0.97),
    bone=mat("bone", 0.9),
    urn=mat("urn_black", 0.18),
    glass=mat("bell_jar", 0.98),
    art=mat("atlas_art", 0.95, "ATLAS"),
    art_plaster=mat("atlas_plaster", 0.97, "ATLAS"),   # drawn straight onto the plaster
    deal=mat("deal_table", 0.74),
    brick=mat("brick", 0.6, "BRICK"),
    stucco=mat("stucco", 0.9),
    stone=mat("pavement", 0.86),
    road=mat("road", 0.7),
    pane=mat("window_dark", 0.06),
    sash=mat("sash_white", 0.95),
    slate=mat("roof_slate", 0.4),
    figure=mat("figure_black", 0.1),
    horse=mat("horse", 0.16),
    sky_far=mat("sky_far", 0.84),
    lamp_glass=mat("lamp_glass", 0.96, "GLOW"),
)
DARK_SPINES = {"spine_ashes", "spine_tattoo", "spine_ears", "spine_index_v", "spine_bees", "spine_whitaker",
               "spine_martyrdom", "spine_catullus", "spine_rat", "spine_petrarch"}
BOOK_TONES = [0.12, 0.22, 0.4, 0.62, 0.8, 0.9, 0.95]
BOOKS = [mat(f"book_{i}", t, "BOOK") for i, t in enumerate(BOOK_TONES)]

# ---------------------------------------------------------------- geometry helpers
def new_obj(name, me, c, m):
    o = bpy.data.objects.new(name, me)
    c.objects.link(o)
    if isinstance(m, (list, tuple)):
        for mm in m: o.data.materials.append(mm)
    else:
        o.data.materials.append(m)
    return o

def box(name, mn, mx, m, c, bevel=0.0, seg=2):
    mn, mx = Vector(mn), Vector(mx)
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        v.co = mn + Vector(((v.co.x + 0.5) * (mx.x - mn.x), (v.co.y + 0.5) * (mx.y - mn.y), (v.co.z + 0.5) * (mx.z - mn.z)))
    bm.to_mesh(me); bm.free()
    o = new_obj(name, me, c, m)
    if bevel:
        b = o.modifiers.new("Bevel", "BEVEL"); b.width = bevel; b.segments = seg; b.limit_method = "ANGLE"
    return o

def soft(o, levels=2):
    s = o.modifiers.new("Subsurf", "SUBSURF"); s.levels = levels; s.render_levels = levels
    return o

def lathe(name, profile, loc, m, c, segs=24, rot=None):
    """profile: list of (radius, z). Spun around local Z."""
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    rings = []
    for (rad, z) in profile:
        ring = []
        for i in range(segs):
            a = 2 * math.pi * i / segs
            ring.append(bm.verts.new((rad * math.cos(a), rad * math.sin(a), z)))
        rings.append(ring)
    for r0, r1 in zip(rings, rings[1:]):
        for i in range(segs):
            j = (i + 1) % segs
            try: bm.faces.new((r0[i], r0[j], r1[j], r1[i]))
            except ValueError: pass
    for ring, rev in ((rings[0], True), (rings[-1], False)):
        if profile[rings.index(ring)][0] > 1e-4:
            try: bm.faces.new(list(reversed(ring)) if rev else ring)
            except ValueError: pass
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me); bm.free()
    for p in me.polygons: p.use_smooth = True
    o = new_obj(name, me, c, m)
    o.location = loc
    if rot: o.rotation_euler = rot
    return o

def cyl(name, loc, r, h, m, c, segs=20, r2=None):
    return lathe(name, [(0, 0), (r, 0), (r if r2 is None else r2, h), (0, h)], loc, m, c, segs)

def sphere(name, loc, r, m, c, scale=(1, 1, 1)):
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=20, v_segments=12, radius=r)
    bm.to_mesh(me); bm.free()
    for p in me.polygons: p.use_smooth = True
    o = new_obj(name, me, c, m)
    o.location = loc; o.scale = scale
    return o

def prism(name, outline, x0, x1, m, c):
    """Extrude a closed (y, z) outline along X from x0 to x1."""
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    a = [bm.verts.new((x0, y, z)) for y, z in outline]
    b = [bm.verts.new((x1, y, z)) for y, z in outline]
    n = len(outline)
    bm.faces.new(list(reversed(a))); bm.faces.new(b)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((a[i], a[j], b[j], b[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me); bm.free()
    return new_obj(name, me, c, m)

def slab_xz(name, outline, y0, y1, m, c):
    """Extrude a closed (x, z) outline along Y."""
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    a = [bm.verts.new((x, y0, z)) for x, z in outline]
    b = [bm.verts.new((x, y1, z)) for x, z in outline]
    n = len(outline)
    bm.faces.new(a); bm.faces.new(list(reversed(b)))
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((a[j], a[i], b[i], b[j]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me); bm.free()
    return new_obj(name, me, c, m)

def arch_outline(c0, c1, z0, zs, steps=24):
    """Round-topped opening from c0..c1 (horizontal), z0 bottom, zs spring line."""
    r = (c1 - c0) / 2; cm = (c0 + c1) / 2
    pts = [(c0, z0), (c1, z0)]
    for i in range(steps + 1):
        a = math.pi * i / steps
        pts.append((cm + r * math.cos(a), zs + r * math.sin(a)))
    return pts

def boolean(target, cutter, op="DIFFERENCE"):
    mod = target.modifiers.new("Bool", "BOOLEAN")
    mod.operation = op; mod.object = cutter; mod.solver = "EXACT"
    bpy.context.view_layer.objects.active = target
    bpy.ops.object.modifier_apply(modifier=mod.name)
    bpy.data.objects.remove(cutter, do_unlink=True)

def face_material(o, m, test):
    """Assign material m to faces whose world-space normal passes test(n)."""
    if m.name not in [s.material.name for s in o.material_slots if s.material]:
        o.data.materials.append(m)
    idx = [s.material.name for s in o.material_slots].index(m.name)
    for p in o.data.polygons:
        if test(p.normal):
            p.material_index = idx

def turn(o, euler):
    """Rotate an absolute-coordinate mesh about its own centre."""
    me = o.data
    c = sum((v.co for v in me.vertices), Vector()) / len(me.vertices)
    for v in me.vertices:
        v.co -= c
    o.location = c
    o.rotation_euler = euler
    return o

def art(name, cell, mn, mx, c, face, frame=None, rot=0, art_mat=None):
    """A box whose `face` (test on its normal) carries the atlas cell `cell`."""
    o = box(name, mn, mx, frame or M["ebony"], c)
    o["atlas"] = cell
    o["atlas_rot"] = rot
    face_material(o, art_mat or M["art"], face)
    return o

FACE_S = lambda n: n.y < -0.9      # faces looking south (on the north wall)
FACE_N = lambda n: n.y > 0.9       # on the south wall
FACE_E = lambda n: n.x > 0.9       # on the west wall
FACE_W = lambda n: n.x < -0.9      # on the east wall, or across the street
FACE_UP = lambda n: n.z > 0.9

def framed(name, cell, c, wall, a0, a1, z0, z1, border=0.045, depth=0.035):
    """A picture on a wall: wall is 'N', 'S', 'W' or 'E'; a0..a1 run along the wall."""
    b = border
    if wall == "N":
        box(f"{name}_Frame", (a0 - b, D - depth, z0 - b), (a1 + b, D, z1 + b), M["ebony"], c, 0.004)
        return art(f"{name}_Canvas", cell, (a0, D - depth - 0.006, z0), (a1, D - depth + 0.01, z1), c, FACE_S)
    if wall == "S":
        box(f"{name}_Frame", (a0 - b, S, z0 - b), (a1 + b, S + depth, z1 + b), M["ebony"], c, 0.004)
        return art(f"{name}_Canvas", cell, (a0, S + depth - 0.01, z0), (a1, S + depth + 0.006, z1), c, FACE_N)
    if wall == "W":
        box(f"{name}_Frame", (0, a0 - b, z0 - b), (depth, a1 + b, z1 + b), M["ebony"], c, 0.004)
        return art(f"{name}_Canvas", cell, (depth - 0.01, a0, z0), (depth + 0.006, a1, z1), c, FACE_E)
    box(f"{name}_Frame", (W - depth, a0 - b, z0 - b), (W, a1 + b, z1 + b), M["ebony"], c, 0.004)
    return art(f"{name}_Canvas", cell, (W - depth - 0.006, a0, z0), (W - depth + 0.01, a1, z1), c, FACE_W)

def empty(name, loc, c):
    e = bpy.data.objects.new(name, None)
    e.location = loc
    c.objects.link(e)
    return e

# ================================================================= SHELL
sh = C["01_Shell"]
T = 0.15
box("Floor", (0, S, -0.05), (W, D, 0), M["floor"], sh)
box("Ceiling", (0, S, H), (W, D, H + 0.1), M["ceiling"], sh)
box("Wall_N", (0, D, 0), (W, D + T, H), M["plaster"], sh)
box("Wall_W", (-T, S, 0), (0, D, H), M["plaster"], sh)
# East wall with a tall arched window onto Baker Street (y 2.2-3.6, sill 0.65, spring 5.0, top 5.7)
WY0, WY1, WZ0, WZS = 2.2, 3.6, 0.65, 5.0
east = box("Wall_E", (W, S, 0), (W + T, D, H), M["plaster"], sh)
boolean(east, prism("cut", arch_outline(WY0, WY1, WZ0, WZS), W - 0.1, W + T + 0.1, M["plaster"], sh))
# South wall: the door (with a fanlight) and a second, narrower arched window
DX0, DX1, DZ = 0.95, 2.05, 3.0
SX0, SX1, SZ0, SZS = 3.7, 4.9, 0.8, 4.3
south = box("Wall_S", (0, S - T, 0), (W, S, H), M["plaster"], sh)
boolean(south, slab_xz("cut", arch_outline(DX0, DX1, -0.1, DZ), S - T - 0.1, S + 0.1, M["plaster"], sh))
boolean(south, slab_xz("cut", arch_outline(SX0, SX1, SZ0, SZS), S - T - 0.1, S + 0.1, M["plaster"], sh))
for nm, a, b in [("N", (0, D - 0.03, 0), (W, D, 0.18)), ("W", (0, S, 0), (0.03, D, 0.18)),
                 ("E_a", (W - 0.03, S, 0), (W, WY0, 0.18)),
                 ("E_b", (W - 0.03, WY1, 0), (W, D, 0.18)),
                 ("S_a", (0, S, 0), (DX0 - 0.12, S + 0.03, 0.18)),
                 ("S_b", (DX1 + 0.12, S, 0), (W, S + 0.03, 0.18))]:
    box(f"Skirting_{nm}", a, b, M["trim"], sh)
box("Cornice_N", (0, D - 0.12, H - 0.25), (W, D, H), M["trim"], sh)
box("Cornice_S", (0, S, H - 0.25), (W, S + 0.12, H), M["trim"], sh)
box("Cornice_W", (0, S, H - 0.25), (0.12, D, H), M["trim"], sh)
box("Cornice_E", (W - 0.12, S, H - 0.25), (W, D, H), M["trim"], sh)
# a ceiling rose for the gasolier
lathe("CeilingRose", [(0, H), (0.32, H), (0.28, H - 0.04), (0.16, H - 0.07), (0.05, H - 0.09), (0, H - 0.09)], (0, 0, 0), M["trim"], sh, 28).location = (3.2, 0.9, 0)

# ================================================================= FIREPLACE + chimney breast
fp = C["02_Fireplace"]
CB0, CB1, CBY = 2.35, 4.05, D - 0.42
box("ChimneyBreast", (CB0, CBY, 0), (CB1, D, H), M["damask"], fp)
face_material(bpy.data.objects["ChimneyBreast"], M["damask"], lambda n: True)
MX0, MX1 = 2.45, 3.95           # mantel surround
surround = slab_xz("Mantel_Surround", [(MX0, 0), (MX1, 0), (MX1, 1.42), (MX0, 1.42)], CBY - 0.12, CBY, M["marble"], fp)
boolean(surround, slab_xz("cut", arch_outline(2.78, 3.62, -0.1, 0.62), CBY - 0.3, CBY + 0.1, M["marble"], fp))
for x in (MX0 + 0.08, MX1 - 0.08):   # pilasters and corbels
    box(f"Mantel_Pilaster_{x:.2f}", (x - 0.08, CBY - 0.17, 0), (x + 0.08, CBY - 0.12, 1.2), M["marble"], fp, 0.01)
    box(f"Mantel_Corbel_{x:.2f}", (x - 0.09, CBY - 0.24, 1.12), (x + 0.09, CBY - 0.12, 1.42), M["marble"], fp, 0.03, 3)
box("Mantel_Shelf", (MX0 - 0.1, CBY - 0.3, 1.42), (MX1 + 0.1, CBY, 1.5), M["marble"], fp, 0.02, 3)
# hollow firebox: back wall, cheeks and hearth floor, so the fire shows through the arch
box("Firebox_Back", (2.75, CBY + 0.3, 0), (3.65, CBY + 0.36, 1.05), M["soot"], fp)
box("Firebox_Cheek_L", (2.72, CBY - 0.12, 0), (2.8, CBY + 0.36, 1.05), M["soot"], fp)
box("Firebox_Cheek_R", (3.6, CBY - 0.12, 0), (3.68, CBY + 0.36, 1.05), M["soot"], fp)
box("Firebox_Floor", (2.75, CBY - 0.12, 0), (3.65, CBY + 0.36, 0.03), M["soot"], fp)
box("Firebox_Roof", (2.75, CBY - 0.12, 0.98), (3.65, CBY + 0.36, 1.05), M["soot"], fp)
# open the arch through the chimney breast itself (new faces take the soot material)
boolean(bpy.data.objects["ChimneyBreast"], slab_xz("cut", arch_outline(2.78, 3.62, -0.1, 0.62), CBY - 0.3, CBY + 0.3, M["soot"], fp))
box("Hearth", (MX0 - 0.15, CBY - 0.5, 0), (MX1 + 0.15, CBY - 0.12, 0.05), M["marble"], fp, 0.01)
box("Grate_Bar", (2.88, CBY - 0.02, 0.12), (3.52, CBY + 0.02, 0.15), M["iron"], fp)
for x in (2.9, 3.5):
    box(f"Grate_Leg_{x}", (x - 0.015, CBY - 0.04, 0.05), (x + 0.015, CBY + 0.2, 0.16), M["iron"], fp)
for i, (y, ang) in enumerate([(CBY + 0.08, 0.12), (CBY + 0.14, -0.1), (CBY + 0.1, 0.0)]):
    lg = cyl(f"Log_{i}", (2.92, y, 0.2 + 0.05 * (i == 2)), 0.055, 0.56, M["log"], fp, 12)
    lg.rotation_euler = (0, math.pi / 2, ang)

def flame(name, x, y, z, h, w, lean, m, c):
    pts = []
    for i in range(25):
        t = i / 24
        a = math.pi * t
        rad = w * math.sin(a) ** 1.2 * (1 - 0.55 * t)
        px = rad * math.cos(0) * (1 if True else 1)
        pts.append((t, rad))
    outline = []
    for t, rad in pts:
        sway = math.sin(t * 5.0) * 0.05 * h * lean + lean * t * t * 0.25 * h
        outline.append((x + sway + rad, z + t * h))
    for t, rad in reversed(pts):
        sway = math.sin(t * 5.0) * 0.05 * h * lean + lean * t * t * 0.25 * h
        outline.append((x + sway - rad * 0.8, z + t * h))
    outline = [p for i, p in enumerate(outline) if i == 0 or (abs(p[0] - outline[i - 1][0]) + abs(p[1] - outline[i - 1][1])) > 1e-4]
    return slab_xz(name, outline, y - 0.015, y + 0.015, m, c)

for i, (x, h, w, lean) in enumerate([(3.02, 0.42, 0.06, 1.0), (3.22, 0.55, 0.075, -0.8), (3.4, 0.36, 0.055, 0.7)]):
    flame(f"Flame_{i}", x, CBY + 0.06 + 0.03 * i, 0.22, h, w, lean, M["flame"], fp)
fire = bpy.data.lights.new("Fire_Glow", "POINT"); fire.energy = 60; fire.color = (1.0, 0.55, 0.25); fire.shadow_soft_size = 0.25
fo = bpy.data.objects.new("Fire_Glow", fire); fo.location = (3.2, CBY + 0.05, 0.4); C["10_Lighting"].objects.link(fo)

# Mantel: the Falls at Reichenbach leaning on the breast; beneath it, the skull resting on the
# Professor's own treatise; a Persian slipper of shag; letters transfixed by a jack-knife.
mz = 1.5
turn(box("Picture_Falls_Frame", (2.84, CBY - 0.06, mz), (3.40, CBY - 0.02, mz + 0.72), M["ebony"], fp, 0.004), (math.radians(-8), 0, 0))
pf = art("Picture_Falls_Canvas", "reichenbach", (2.89, CBY - 0.068, mz + 0.05), (3.35, CBY - 0.05, mz + 0.663), fp, FACE_S)
turn(pf, (math.radians(-8), 0, 0))
cup = lathe("Teacup", [(0, 0), (0.03, 0), (0.045, 0.02), (0.05, 0.06), (0.046, 0.065), (0, 0.065)], (3.5, CBY - 0.2, mz), M["china"], fp)
lathe("Saucer", [(0, 0), (0.07, 0), (0.075, 0.012), (0, 0.012)], (3.5, CBY - 0.2, mz - 0.004), M["china"], fp)
for i, cell in enumerate(["mantel_scrapbook", "mantel_binomial", "mantel_asteroid"]):
    bk = box(f"Mantel_Book_{i}", (3.58, CBY - 0.24 + i * 0.006, mz + i * 0.045), (3.88, CBY - 0.04, mz + (i + 1) * 0.045 - 0.004), BOOKS[(i * 2 + 3) % 7], fp)
    bk["atlas"] = cell; bk["atlas_rot"] = 0
    face_material(bk, M["art"], FACE_S)
# the Persian slipper, toe curled, stuffed with tobacco
sl = sphere("Mantel_Slipper", (2.6, CBY - 0.17, mz + 0.035), 0.1, M["leather"], fp, (1.0, 0.42, 0.36))
sphere("Mantel_Slipper_Shag", (2.64, CBY - 0.17, mz + 0.055), 0.06, M["log"], fp, (1.0, 0.55, 0.3))
toe = cyl("Mantel_Slipper_Toe", (2.5, CBY - 0.17, mz + 0.03), 0.018, 0.07, M["leather"], fp, 10, 0.004)
toe.rotation_euler = (0, math.radians(-35), 0)
# the jack-knife, driven into the centre of the mantel with the unanswered letters
for k, (dx, rot) in enumerate([(-0.03, 0.12), (0.02, -0.08), (0.0, 0.03)]):
    lt = box(f"Mantel_Letter_{k}", (3.08 + dx, CBY - 0.315 - k * 0.002, 1.24 + k * 0.01), (3.24 + dx, CBY - 0.313 - k * 0.002, 1.47), M["note"], fp)
    turn(lt, (0, rot, 0))
    face_material(lt, M["paper"], lambda n: abs(n.y) < 0.5)
box("Mantel_Knife_Handle", (3.135, CBY - 0.42, 1.43), (3.165, CBY - 0.32, 1.455), M["ebony"], fp, 0.004)
box("Mantel_Knife_Bolster", (3.13, CBY - 0.325, 1.425), (3.17, CBY - 0.318, 1.46), M["brass"], fp)
# a coal-scuttle of cigars beside the hearth
lathe("CoalScuttle", [(0, 0), (0.14, 0), (0.17, 0.2), (0.19, 0.3), (0.0, 0.3)], (2.05, CBY - 0.5, 0), M["iron"], fp, 20)
for k in range(9):
    a = k * 2.4
    cg = cyl(f"Cigar_{k}", (2.05 + 0.07 * math.cos(a), CBY - 0.5 + 0.07 * math.sin(a), 0.22), 0.012, 0.16, M["log"], fp, 8)
    cg.rotation_euler = (0.25 * math.sin(a), 0.25 * math.cos(a), 0)
sk = sphere("Skull", (3.72, CBY - 0.15, mz + 0.22), 0.075, M["bone"], fp, (0.85, 1.0, 0.95))
sphere("Skull_Jaw", (3.72, CBY - 0.19, mz + 0.16), 0.05, M["bone"], fp, (0.75, 0.8, 0.5))
for dx in (-0.028, 0.028):
    sphere(f"Skull_Eye_{dx}", (3.72 + dx, CBY - 0.215, mz + 0.23), 0.02, M["soot"], fp)
# A tall black urn by the hearth
lathe("Urn", [(0, 0), (0.11, 0), (0.09, 0.05), (0.08, 0.12), (0.17, 0.32), (0.2, 0.48), (0.14, 0.66),
              (0.08, 0.74), (0.09, 0.8), (0.12, 0.83), (0, 0.84)], (4.3, CBY - 0.3, 0), M["urn"], fp, 28)

# ================================================================= BOOKCASES + wallpaper strips
bc = C["03_Builtins"]
def titled_book(name, cell, x, sz, y1, c):
    """A volume whose spine carries a legible title from the atlas (spines are 84:420)."""
    w, h, d = 0.072, 0.36, 0.24
    o = box(name, (x, y1 - 0.03 - d, sz + 0.03), (x + w, y1 - 0.03, sz + 0.03 + h), BOOKS[1 if cell in DARK_SPINES else 5], c)
    o["atlas"] = cell; o["atlas_rot"] = 0
    face_material(o, M["art"], FACE_S)
    return x + w + 0.003

def bookcase(tag, x0, x1, top=4.25, titles=None):
    titles = titles or {}
    y0, y1 = D - 0.38, D
    box(f"{tag}_Side_L", (x0, y0, 0), (x0 + 0.05, y1, top), M["case"], bc)
    box(f"{tag}_Side_R", (x1 - 0.05, y0, 0), (x1, y1, top), M["case"], bc)
    box(f"{tag}_Back", (x0, y1 - 0.02, 0), (x1, y1, top), M["case_back"], bc)
    box(f"{tag}_Plinth", (x0, y0 - 0.02, 0), (x1, y1, 0.16), M["case"], bc)
    box(f"{tag}_Crown", (x0 - 0.05, y0 - 0.06, top), (x1 + 0.05, y1, top + 0.1), M["case"], bc, 0.01)
    box(f"{tag}_CrownLip", (x0 - 0.07, y0 - 0.08, top + 0.1), (x1 + 0.07, y1, top + 0.13), M["case"], bc)
    me = bpy.data.meshes.new(f"{tag}_Books"); bm = bmesh.new()
    mats = []
    z = 0.16
    shelves = []
    while z < top - 0.3:
        shelves.append(z); z += 0.43
    for si, sz in enumerate(shelves):
        box(f"{tag}_Shelf_{sz:.2f}", (x0 + 0.05, y0, sz), (x1 - 0.05, y1, sz + 0.03), M["case"], bc)
        x = x0 + 0.06
        run = titles.get(si)
        while x < x1 - 0.1:
            if run and x > x0 + 0.28:          # a run of titled volumes near the middle of the shelf
                for k, cell in enumerate(run):
                    x = titled_book(f"{tag}_Title_{si}_{k}", cell, x, sz, y1, bc)
                run = None
                continue
            roll = random.random()
            if roll < 0.06:                    # gap
                x += random.uniform(0.05, 0.14); continue
            if roll < 0.14:                    # a stack lying flat
                sw = random.uniform(0.16, 0.24)
                if x + sw > x1 - 0.06: break
                zz = sz + 0.03
                for k in range(random.randint(2, 5)):
                    hh = random.uniform(0.03, 0.05)
                    add_book(bm, mats, (x + random.uniform(-0.01, 0.01), y1 - 0.29, zz), (x + sw, y1 - 0.04, zz + hh))
                    zz += hh
                x += sw + 0.02; continue
            w = random.uniform(0.025, 0.055); h = random.uniform(0.24, 0.37); d = random.uniform(0.2, 0.28)
            if x + w > x1 - 0.06: break
            add_book(bm, mats, (x, y1 - 0.03 - d, sz + 0.03), (x + w, y1 - 0.03, sz + 0.03 + h))
            x += w + random.uniform(0, 0.004)
    bm.to_mesh(me); bm.free()
    o = new_obj(f"{tag}_Books", me, bc, BOOKS)

def add_book(bm, mats, mn, mx):
    r = bmesh.ops.create_cube(bm, size=1.0)
    mi = random.choices(range(len(BOOKS)), weights=[1, 1, 2, 3, 5, 6, 5])[0]
    for v in r["verts"]:
        v.co = Vector((mn[0] + (v.co.x + 0.5) * (mx[0] - mn[0]), mn[1] + (v.co.y + 0.5) * (mx[1] - mn[1]), mn[2] + (v.co.z + 0.5) * (mx[2] - mn[2])))
    vs = set(r["verts"])
    for f_ in bm.faces:
        if all(v in vs for v in f_.verts): f_.material_index = mi

# His own monographs and the commonplace index (west); the reference shelf, the bookseller's
# disguise from his return, and one story the world is not yet prepared for (east).
bookcase("Bookcase_L", 0.85, 2.2, titles={
    3: ["spine_ashes", "spine_footsteps", "spine_tattoo", "spine_hand", "spine_ears"],
    2: ["spine_lassus", "spine_index_v", "spine_index_m", "spine_bees"]})
bookcase("Bookcase_R", 4.2, 5.55, titles={
    3: ["spine_bradshaw", "spine_whitaker", "spine_britannica", "spine_martyrdom", "spine_rat"],
    2: ["spine_birds", "spine_catullus", "spine_holywar", "spine_hafiz", "spine_petrarch"]})
for tag, a, b in [("L", 0.32, 0.85), ("R", 5.55, 6.05)]:
    box(f"WallpaperStrip_{tag}", (a, D - 0.012, 0.18), (b, D, H - 0.25), M["damask"], bc)
# The Devil's-foot root, pressed and framed, on the left strip; the dancing men, pinned up on
# the right strip.
framed("Botanical_Devil", "devilsfoot", bc, "N", 0.445, 0.735, 2.25, 2.85, border=0.04)
dm = art("Paper_Dancing", "dancing", (5.6, D - 0.016, 1.95), (6.02, D - 0.012, 2.25), bc, FACE_S, frame=M["paper"])
sphere("Paper_Dancing_Pin", (5.81, D - 0.02, 2.23), 0.008, M["brass"], bc)

# ================================================================= WINDOW + curtain
wn = C["04_Window"]
fr = prism("Window_Frame", arch_outline(WY0, WY1, WZ0, WZS), W + 0.02, W + 0.1, M["frame"], wn)
boolean(fr, prism("cut", arch_outline(WY0 + 0.07, WY1 - 0.07, WZ0 + 0.07, WZS), W, W + 0.2, M["frame"], wn))
box("Window_Mullion", (W + 0.04, 2.88, WZ0), (W + 0.08, 2.92, WZS + 0.7), M["frame"], wn)
for z in (1.75, 2.85, 3.95, WZS):
    box(f"Window_Transom_{z}", (W + 0.04, WY0, z - 0.02), (W + 0.08, WY1, z + 0.02), M["frame"], wn)
box("Window_Sill", (W - 0.12, WY0 - 0.08, WZ0 - 0.05), (W + 0.05, WY1 + 0.08, WZ0), M["trim"], wn)

def curtain(name, y0, y1, ztop, x, m, c, folds=7, amp=0.06):
    nu, nv = 48, 30
    me = bpy.data.meshes.new(name); bm = bmesh.new()
    grid = []
    for j in range(nv + 1):
        z = ztop * j / nv
        row = []
        for i in range(nu + 1):
            u = i / nu
            y = y0 + (y1 - y0) * u
            gather = 0.75 + 0.25 * (j / nv)          # gathered toward the floor
            yy = y0 + (y - y0) * gather + (1 - gather) * 0.1
            dx = amp * math.sin(u * folds * 2 * math.pi + j * 0.02)
            row.append(bm.verts.new((x - abs(dx) - 0.02, yy, z)))
        grid.append(row)
    for j in range(nv):
        for i in range(nu):
            bm.faces.new((grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i]))
    bm.to_mesh(me); bm.free()
    for p in me.polygons: p.use_smooth = True
    o = new_obj(name, me, c, m)
    s = o.modifiers.new("Solid", "SOLIDIFY"); s.thickness = 0.03
    return o
curtain("Curtain_N", WY1 - 0.15, WY1 + 0.75, WZS + 0.95, W - 0.03, M["curtain"], wn)
curtain("Curtain_S", WY0 - 0.35, WY0 + 0.05, WZS + 0.95, W - 0.03, M["curtain"], wn, folds=3, amp=0.05)
box("Curtain_Rod", (W - 0.14, WY0 - 0.5, WZS + 0.95), (W - 0.1, WY1 + 0.9, WZS + 0.99), M["ebony"], wn)

# ---- the south window (looking over the roofs) and its curtains
sf = slab_xz("WindowS_Frame", arch_outline(SX0, SX1, SZ0, SZS), S - 0.1, S - 0.02, M["frame"], wn)
boolean(sf, slab_xz("cut", arch_outline(SX0 + 0.07, SX1 - 0.07, SZ0 + 0.07, SZS), S - 0.2, S + 0.05, M["frame"], wn))
box("WindowS_Mullion", ((SX0 + SX1) / 2 - 0.02, S - 0.08, SZ0), ((SX0 + SX1) / 2 + 0.02, S - 0.04, SZS + 0.6), M["frame"], wn)
for z in (1.9, 3.1, SZS):
    box(f"WindowS_Transom_{z}", (SX0, S - 0.08, z - 0.02), (SX1, S - 0.04, z + 0.02), M["frame"], wn)
box("WindowS_Sill", (SX0 - 0.08, S - 0.05, SZ0 - 0.05), (SX1 + 0.08, S + 0.12, SZ0), M["trim"], wn)

def curtain_s(name, x0, x1, ztop, y, m, c, folds=5, amp=0.05):
    """As curtain(), but hung along X on the south wall, falling into the room (+y)."""
    nu, nv = 40, 26
    me = bpy.data.meshes.new(name); bm = bmesh.new()
    grid = []
    for j in range(nv + 1):
        z = ztop * j / nv
        row = []
        for i in range(nu + 1):
            u = i / nu
            gather = 0.75 + 0.25 * (j / nv)
            xx = x0 + (x1 - x0) * u * gather + (1 - gather) * 0.08
            dy = amp * math.sin(u * folds * 2 * math.pi + j * 0.03)
            row.append(bm.verts.new((xx, y + abs(dy) + 0.02, z)))
        grid.append(row)
    for j in range(nv):
        for i in range(nu):
            bm.faces.new((grid[j][i], grid[j + 1][i], grid[j + 1][i + 1], grid[j][i + 1]))
    bm.to_mesh(me); bm.free()
    for p_ in me.polygons: p_.use_smooth = True
    o = new_obj(name, me, c, m)
    sm = o.modifiers.new("Solid", "SOLIDIFY"); sm.thickness = 0.03
    return o
curtain_s("CurtainS_W", SX0 - 0.55, SX0 + 0.08, SZS + 0.9, S + 0.03, M["curtain"], wn)
curtain_s("CurtainS_E", SX1 - 0.08, SX1 + 0.5, SZS + 0.9, S + 0.03, M["curtain"], wn, folds=4)
box("CurtainS_Rod", (SX0 - 0.7, S + 0.1, SZS + 0.9), (SX1 + 0.7, S + 0.14, SZS + 0.94), M["ebony"], wn)

# ---- the door: six panels, a brass knob, an architrave, and a dark landing behind the fanlight
dr = C["01_Shell"]
box("Door_Leaf", (DX0, S - 0.09, 0), (DX1, S - 0.05, DZ), M["walnut"], dr)
for i, (zz0, zz1) in enumerate([(0.15, 0.95), (1.1, 1.9), (2.05, 2.85)]):
    for j, (xx0, xx1) in enumerate([(DX0 + 0.1, (DX0 + DX1) / 2 - 0.05), ((DX0 + DX1) / 2 + 0.05, DX1 - 0.1)]):
        box(f"Door_Panel_{i}_{j}", (xx0, S - 0.05, zz0), (xx1, S - 0.035, zz1), M["walnut"], dr, 0.006)
sphere("Door_Knob", (DX1 - 0.12, S - 0.02, 1.05), 0.035, M["brass"], dr)
box("Door_Escutcheon", (DX1 - 0.135, S - 0.045, 0.93), (DX1 - 0.105, S - 0.04, 1.0), M["brass"], dr)
box("Door_Landing", (DX0 - 0.3, S - 0.9, 0), (DX1 + 0.3, S - 0.85, DZ + 0.8), M["soot"], dr)
fl = slab_xz("Door_Fanlight", arch_outline(DX0, DX1, DZ - 0.05, DZ), S - 0.1, S - 0.07, M["frame"], dr)
boolean(fl, slab_xz("cut", arch_outline(DX0 + 0.05, DX1 - 0.05, DZ - 0.1, DZ), S - 0.2, S, M["frame"], dr))
for k in range(5):                                       # fanlight glazing bars, like a sunburst
    a = math.pi * (k + 1) / 6
    bar = box(f"Door_Fan_Bar_{k}", (-0.01, -0.012, 0), (0.01, 0.012, 0.52), M["frame"], dr)
    bar.location = ((DX0 + DX1) / 2, S - 0.085, DZ); bar.rotation_euler = (0, math.pi / 2 - a, 0)
for nm, a, b in [("L", (DX0 - 0.14, S, 0), (DX0, S + 0.035, DZ + 0.6)), ("R", (DX1, S, 0), (DX1 + 0.14, S + 0.035, DZ + 0.6)),
                 ("T", (DX0 - 0.18, S, DZ + 0.6), (DX1 + 0.18, S + 0.05, DZ + 0.72))]:
    box(f"Door_Architrave_{nm}", a, b, M["trim"], dr, 0.008)

# ================================================================= FURNITURE
fu = C["08_Furniture"]
def turned_leg(name, base, h, m, c, fat=1.0):
    p = [(0, 0), (0.022, 0), (0.02, 0.04), (0.03, 0.1), (0.017, 0.16), (0.017, h * 0.55),
         (0.032 * fat, h * 0.66), (0.018, h * 0.78), (0.026, h * 0.9), (0.02, h), (0, h)]
    return lathe(name, p, base, m, c, 16)

# Rug with border and fringe
RX0, RX1, RY0, RY1 = 1.0, 5.2, 0.45, 3.35
box("Rug", (RX0, RY0, 0), (RX1, RY1, 0.012), M["rug"], fu)
for nm, a, b in [("S", (RX0 + 0.08, RY0 + 0.08, 0.012), (RX1 - 0.08, RY0 + 0.1, 0.013)),
                 ("N", (RX0 + 0.08, RY1 - 0.1, 0.012), (RX1 - 0.08, RY1 - 0.08, 0.013)),
                 ("W", (RX0 + 0.08, RY0 + 0.08, 0.012), (RX0 + 0.1, RY1 - 0.08, 0.013)),
                 ("E", (RX1 - 0.1, RY0 + 0.08, 0.012), (RX1 - 0.08, RY1 - 0.08, 0.013))]:
    box(f"Rug_Border_{nm}", a, b, M["rug_border"], fu)
for x0, x1 in ((RX0 - 0.07, RX0), (RX1, RX1 + 0.07)):
    box(f"Rug_Fringe_{x0:.2f}", (x0, RY0 + 0.02, 0), (x1, RY1 - 0.02, 0.006), M["fringe"], fu)

# Thinking chair: a tall black wingback with an arched back, ear-like wings, rolled arms,
# clawed feet, and a fringed wool throw slung over one shoulder.
ch = C["05_Station_ThinkingChair"]
CHX, CHY = 0.95, 1.9
chair_parts = []
chair_parts.append(soft(box("Chair_Seat", (-0.4, -0.36, 0.17), (0.4, 0.42, 0.47), M["leather"], ch, 0.05, 2), 1))
chair_parts.append(soft(box("Chair_Cushion", (-0.31, -0.42, 0.47), (0.31, 0.3, 0.6), M["leather"], ch, 0.06, 2)))
BACK_R, BACK_SPRING = 0.43, 1.18
def back_top(x):
    return BACK_SPRING + math.sqrt(max(BACK_R ** 2 - x ** 2, 0.0)) * 1.05
back = slab_xz("Chair_Back", arch_outline(-BACK_R, BACK_R, 0.45, BACK_SPRING, 20), 0.3, 0.48, M["leather"], ch)
b_ = back.modifiers.new("Bevel", "BEVEL"); b_.width = 0.04; b_.segments = 3; b_.limit_method = "ANGLE"
chair_parts.append(back)
for sx in (-1, 1):
    ear = [(0.42, 1.36), (0.2, 1.36), (0.0, 1.27), (-0.12, 1.1), (-0.16, 0.9), (-0.1, 0.74), (0.0, 0.66), (0.42, 0.66)]
    wing = prism(f"Chair_Wing_{sx}", ear, 0.36 * sx - 0.055, 0.36 * sx + 0.055, M["leather"], ch)
    bw = wing.modifiers.new("Bevel", "BEVEL"); bw.width = 0.035; bw.segments = 3; bw.limit_method = "ANGLE"
    chair_parts.append(wing)
    chair_parts.append(soft(box(f"Chair_ArmPanel_{sx}", (0.4 * sx - 0.07, -0.38, 0.17), (0.4 * sx + 0.07, 0.36, 0.64), M["leather"], ch, 0.03, 2), 1))
    roll = cyl(f"Chair_ArmRoll_{sx}", (0.42 * sx, -0.44, 0.66), 0.085, 0.8, M["leather"], ch, 20)
    roll.rotation_euler = (-math.pi / 2, 0, 0); chair_parts.append(roll)
    scroll = cyl(f"Chair_ArmScroll_{sx}", (0.42 * sx, -0.455, 0.66), 0.06, 0.02, M["ebony"], ch, 20)
    scroll.rotation_euler = (-math.pi / 2, 0, 0); chair_parts.append(scroll)
for i, (x, y) in enumerate([(-0.35, -0.3), (0.35, -0.3), (-0.35, 0.38), (0.35, 0.38)]):
    chair_parts.append(lathe(f"Chair_Claw_{i}", [(0, 0), (0.05, 0), (0.035, 0.04), (0.02, 0.1), (0.028, 0.17), (0, 0.17)], (x, y, 0), M["ebony"], ch, 10))
    for k in range(3):
        a_ = -math.pi / 2 + (k - 1) * 0.6
        cl = cyl(f"Chair_Talon_{i}_{k}", (x + 0.04 * math.cos(a_), y + 0.04 * math.sin(a_), 0.0), 0.013, 0.055, M["ebony"], ch, 8, 0.004)
        cl.rotation_euler = (math.cos(a_) * 0.9, -math.sin(a_) * 0.9, 0); chair_parts.append(cl)

def draped_throw(name, x0, x1, m, c):
    """A wool throw slung over the back: up the rear, over the arched top, down the front."""
    nu, nv = 18, 26
    me = bpy.data.meshes.new(name); bm = bmesh.new()
    grid = []
    for j in range(nv + 1):
        t = j / nv                                     # 0 behind the back -> 1 front hem
        row = []
        for i in range(nu + 1):
            u = i / nu
            x = x0 + (x1 - x0) * u
            top = back_top(x) + 0.03
            fold = 0.018 * math.sin(u * 9.0 + t * 3.0)
            if t < 0.35:                               # rear face, hanging down behind
                k = t / 0.35
                y, z = 0.5 + 0.02, top - (1 - k) * 0.42
            elif t < 0.5:                              # over the crest
                k = (t - 0.35) / 0.15
                y, z = 0.5 - k * 0.24, top + 0.025 * math.sin(k * math.pi)
            else:                                      # front, falling onto the seat back
                k = (t - 0.5) / 0.5
                y, z = 0.26 - k * 0.05, top - k * (top - 0.78) - 0.06 * k * k * (u - 0.5)
            row.append(bm.verts.new((x, y - fold * (t > 0.5), z)))
        grid.append(row)
    for j in range(nv):
        for i in range(nu):
            bm.faces.new((grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i]))
    bm.to_mesh(me); bm.free()
    for p in me.polygons: p.use_smooth = True
    o = new_obj(name, me, c, m)
    sm = o.modifiers.new("Solid", "SOLIDIFY"); sm.thickness = 0.02
    hem = [(v.x, v.y, v.z) for v in [Vector(co) for co in [(x0 + (x1 - x0) * i / 30, 0.0, 0.0) for i in range(31)]]]
    return o
TX0, TX1 = -0.42, 0.1
chair_parts.append(draped_throw("Chair_Throw", TX0, TX1, M["wool"], ch))
for k in range(26):                                     # fringe along the front hem
    x = TX0 + 0.01 + k * (TX1 - TX0 - 0.02) / 25
    z_hem = 0.78 - 0.06 * ((x - TX0) / (TX1 - TX0) - 0.5)
    chair_parts.append(box(f"Chair_Fringe_{k}", (x, 0.2, z_hem - 0.11 - random.uniform(0, 0.02)), (x + 0.008, 0.215, z_hem + 0.01), M["fringe"], ch))
chair = empty("ThinkingChair", (CHX, CHY, 0), ch)
for p in chair_parts: p.parent = chair
chair.rotation_euler = (0, 0, math.radians(52))     # three-quarter view, turned toward the room
# spindly tripod side table
st = empty("SideTable", (1.75, 1.35, 0), ch)
for p in [cyl("SideTable_Top", (0, 0, 0.66), 0.17, 0.02, M["walnut"], ch, 24),
          lathe("SideTable_Column", [(0, 0.16), (0.02, 0.16), (0.03, 0.24), (0.012, 0.3), (0.012, 0.6), (0.022, 0.64), (0, 0.66)], (0, 0, 0), M["walnut"], ch, 12)]:
    p.parent = st
for k in range(3):
    a = k * 2 * math.pi / 3
    lg = cyl(f"SideTable_Leg_{k}", (0.07 * math.cos(a), 0.07 * math.sin(a), 0.0), 0.009, 0.22, M["walnut"], ch, 8)
    lg.rotation_euler = (math.sin(a) * -0.75, math.cos(a) * 0.75, 0); lg.parent = st

def floor_lamp(name, loc, c, power=25, h=1.6, table=False):
    e = empty(name, loc, c)
    parts = [cyl(f"{name}_Base", (0, 0, 0), 0.13 if not table else 0.07, 0.03, M["ebony"], c, 20, 0.08 if not table else 0.05),
             cyl(f"{name}_Pole", (0, 0, 0.03), 0.01, h - 0.25, M["ebony"], c, 8),
             lathe(f"{name}_Shade", [(0.2 if not table else 0.13, h - 0.27), (0.21 if not table else 0.14, h - 0.26),
                                     (0.11 if not table else 0.07, h), (0.1 if not table else 0.065, h - 0.01)], (0, 0, 0), M["shade"], c, 24),
             sphere(f"{name}_Finial", (0, 0, h + 0.03), 0.02, M["ebony"], c)]
    for p in parts: p.parent = e
    L = bpy.data.lights.new(f"{name}_Bulb", "POINT"); L.energy = power; L.color = (1.0, 0.8, 0.55); L.shadow_soft_size = 0.06
    lo = bpy.data.objects.new(f"{name}_Bulb", L); lo.location = (loc[0], loc[1], loc[2] + h - 0.12)
    C["10_Lighting"].objects.link(lo)
    return e
floor_lamp("FloorLamp_Bookcase", (5.85, 4.3, 0), fu, 22)
# left cabinet with a table lamp
box("Cabinet_W", (0.0, 3.2, 0), (0.5, 4.2, 1.05), M["walnut"], fu, 0.01)
box("Cabinet_W_Top", (-0.0, 3.17, 1.05), (0.53, 4.23, 1.09), M["walnut"], fu, 0.01)
floor_lamp("TableLamp_Cabinet", (0.26, 3.7, 1.09), fu, 10, h=0.62, table=True)

# Patterned side chair (balloon back) beside the right bookcase
def side_chair(name, loc, rot, c, cushion=M["fleur"]):
    e = empty(name, loc, c)
    parts = [soft(box(f"{name}_Seat", (-0.24, -0.24, 0.42), (0.24, 0.22, 0.52), cushion, c, 0.04, 2)),
             box(f"{name}_Rail", (-0.23, -0.23, 0.36), (0.23, 0.21, 0.42), M["ebony"], c, 0.01)]
    back = sphere(f"{name}_Back", (0, 0.22, 0.86), 0.24, cushion, c, (0.95, 0.12, 1.25))
    rim = lathe(f"{name}_BackRim", [(0.23, -0.01), (0.25, -0.01), (0.25, 0.01), (0.23, 0.01)], (0, 0.22, 0.86), M["ebony"], c, 32,
                rot=(math.pi / 2, 0, 0))
    rim.scale = (0.98, 1.3, 1.0)
    parts += [back, rim]
    for s in (-1, 1):
        parts.append(box(f"{name}_Post_{s}", (0.21 * s - 0.018, 0.19, 0.42), (0.21 * s + 0.018, 0.23, 0.62), M["ebony"], c))
    for i, (x, y) in enumerate([(-0.2, -0.2), (0.2, -0.2), (-0.2, 0.19), (0.2, 0.19)]):
        lg = lathe(f"{name}_Leg_{i}", [(0, 0), (0.02, 0), (0.014, 0.08), (0.016, 0.25), (0.024, 0.36), (0, 0.36)], (x, y, 0), M["ebony"], c, 10)
        lg.rotation_euler = (0.12 * (1 if y < 0 else -1), 0.1 * (1 if x > 0 else -1), 0)
        parts.append(lg)
    for p in parts: p.parent = e
    e.rotation_euler = (0, 0, math.radians(rot))
    return e
side_chair("SideChair_Fleur", (4.75, 3.65, 0), 200, fu)

# Desk by the window
dk = C["06_Station_Desk"]
desk = empty("Desk", (5.65, 1.45, 0), dk)
parts = [box("Desk_Top", (-0.34, -0.62, 0.76), (0.34, 0.62, 0.8), M["walnut"], dk, 0.008),
         box("Desk_Apron", (-0.3, -0.58, 0.64), (0.3, 0.58, 0.76), M["walnut"], dk),
         box("Desk_Drawer", (-0.31, -0.3, 0.655), (-0.3, 0.3, 0.745), M["ebony"], dk)]
for i, (x, y) in enumerate([(-0.28, -0.56), (0.28, -0.56), (-0.28, 0.56), (0.28, 0.56)]):
    parts.append(turned_leg(f"Desk_Leg_{i}", (x, y, 0), 0.64, M["walnut"], dk))
for k in range(3):
    zz = 0.8 + k * 0.05
    parts.append(box(f"Desk_Books_{k}", (-0.15 + 0.01 * k, 0.24, zz), (0.14, 0.58 - 0.02 * k, zz + 0.046), BOOKS[(k * 3 + 1) % 7], dk, 0.003))
parts.append(box("Desk_Books2", (-0.1, -0.5, 0.8), (0.16, -0.15, 0.86), BOOKS[5], dk, 0.003))
inkwell = cyl("Desk_Inkwell", (0.2, -0.42, 0.8), 0.035, 0.06, M["ebony"], dk, 12)
quill = cyl("Desk_Quill", (0.2, -0.42, 0.84), 0.004, 0.28, M["bone"], dk, 6, 0.012)
quill.rotation_euler = (0.4, 0.2, 0)
parts += [inkwell, quill]
for p in parts: p.parent = desk
side_chair("DeskChair", (5.08, 1.45, 0), 90, dk)    # faces the desk

# The letter on the desk (the way into the game) and papers strewn about the desk and table.
LETTER = (5.5005, 1.45)          # centre, world x/y; 0.297 long (+x, away from the seat) x 0.21 wide
gl = box("GameLetter", (LETTER[0] - 0.1485, LETTER[1] - 0.105, 0.8), (LETTER[0] + 0.1485, LETTER[1] + 0.105, 0.8015), M["paper"], dk)
gl["atlas"] = "letter"; gl["atlas_rot"] = 1          # read from the chair: the top of the page points away (+x)
face_material(gl, M["art"], FACE_UP)
empty("GAME_LETTER", (LETTER[0], LETTER[1], 0.8016), dk)["size"] = [0.297, 0.21]

def sheet(name, x, y, z, rot, tilt=0.0):
    o = box(name, (x - 0.105, y - 0.1485, z), (x + 0.105, y + 0.1485, z + 0.0015), M["note"], C["09_Props"])
    turn(o, (tilt, 0, rot))
    face_material(o, M["paper"], lambda n: abs(n.z) < 0.5)
    return o

def on_rug(x, y):
    return 1.0 < x < 5.2 and 0.45 < y < 3.35

for i, (x, y) in enumerate([(5.78, 1.78), (5.86, 1.08), (5.2, 2.0)]):
    sheet(f"Paper_Desk_{i}", x, y, 0.8 if x > 5.3 else 0.0, random.uniform(-0.9, 0.9))
for i, (x, y) in enumerate([(4.62, 1.0), (4.85, 2.3), (5.35, 0.62), (4.42, 1.72), (5.95, 2.55),
                            (2.25, 1.05), (3.95, 0.85), (2.6, 2.45), (4.2, 2.25), (3.05, 0.7), (1.8, 2.9)]):
    sheet(f"Paper_Floor_{i}", x, y, 0.0125 if on_rug(x, y) else 0.001, random.uniform(-3.1, 3.1),
          random.uniform(-0.04, 0.04))
for i, (x, y) in enumerate([(4.75, 1.55), (5.5, 2.35), (2.85, 0.95), (4.05, 2.55)]):
    ball = sphere(f"Crumple_{i}", (x, y, 0.06), 0.055, M["paper"], C["09_Props"])
    for v in ball.data.vertices:
        v.co *= random.uniform(0.75, 1.2)
    ball.location.z = 0.05 + (0.012 if on_rug(x, y) else 0)

# Centre table with the puzzle box
pb = C["07_Station_PuzzleBox"]
tbl = empty("CentreTable", (3.2, 1.65, 0), pb)
parts = [box("CentreTable_Top", (-0.8, -0.42, 0.56), (0.8, 0.42, 0.6), M["walnut"], pb, 0.012),
         box("CentreTable_Apron", (-0.74, -0.36, 0.5), (0.74, 0.36, 0.56), M["walnut"], pb)]
for i, (x, y, fat) in enumerate([(-0.7, -0.33, 1.0), (0.7, -0.33, 1.6), (-0.7, 0.33, 1.0), (0.7, 0.33, 1.0)]):
    parts.append(turned_leg(f"CentreTable_Leg_{i}", (x, y, 0), 0.5, M["walnut"], pb, fat))
for p in parts: p.parent = tbl
BX, BY, BZ = 3.25, 1.68, 0.6
boxo = box("PuzzleBox_HERO", (BX - 0.31, BY - 0.12, BZ), (BX + 0.31, BY + 0.12, BZ + 0.2), M["box"], pb, 0.012, 3)
bpy.context.view_layer.objects.active = boxo
bpy.ops.object.modifier_apply(modifier="Bevel")
face_material(boxo, M["box_front"], lambda n: n.y < -0.95)
face_material(boxo, M["box_top"], lambda n: n.z > 0.95)
nt = turn(box("Note", (2.55, 1.45, 0.6), (2.8, 1.72, 0.602), M["note"], pb), (0, 0, 0.12))
face_material(nt, M["paper"], lambda n: abs(n.z) < 0.5)
# Bell jar with a small bird skeleton-ish bone (whimsy) on the desk side of the table
lathe("BellJar", [(0.0, 0.0), (0.07, 0.0), (0.07, 0.14), (0.06, 0.18), (0.03, 0.2), (0.012, 0.21), (0.015, 0.235), (0, 0.24)],
      (3.85, 1.85, 0.6), M["glass"], pb, 20)
lathe("BellJar_Base", [(0, 0), (0.085, 0), (0.085, 0.02), (0, 0.02)], (3.85, 1.85, 0.6), M["ebony"], pb, 20)

# ================================================================= THE REST OF THE ROOM
fu2 = C["08_Furniture"]
pr = C["09_Props"]

# ---- the chemical corner (west wall, south): an acid-scarred deal table, retorts and a rack of
# test tubes, a high stool, and above it the patriotic V.R. done in bullet-pocks
CT = (0.05, -2.35, 0.85, -0.75)
box("ChemTable_Top", (CT[0], CT[1], 0.8), (CT[2], CT[3], 0.84), M["deal"], fu2, 0.005)
for i, (x, y) in enumerate([(CT[0] + 0.06, CT[1] + 0.06), (CT[2] - 0.06, CT[1] + 0.06), (CT[0] + 0.06, CT[3] - 0.06), (CT[2] - 0.06, CT[3] - 0.06)]):
    turned_leg(f"ChemTable_Leg_{i}", (x, y, 0), 0.8, M["walnut"], fu2)
for k, (x, y, r_) in enumerate([(0.45, -1.1, 0.06), (0.2, -0.95, 0.03), (0.6, -1.9, 0.045)]):   # acid scars
    cyl(f"ChemTable_Stain_{k}", (x, y, 0.8401), r_, 0.001, M["soot"], pr, 16)
def flask(name, loc, rb, neck, c, tilt=None):
    o = lathe(name, [(0, 0), (rb * 0.6, 0), (rb, rb * 0.6), (rb * 0.9, rb * 1.3), (0.018, rb * 1.9), (0.016, rb * 1.9 + neck), (0.02, rb * 1.9 + neck + 0.01), (0, rb * 1.9 + neck + 0.01)], loc, M["glass"], c, 18)
    if tilt: o.rotation_euler = tilt
    return o
flask("Chem_Flask_0", (0.3, -1.95, 0.84), 0.07, 0.12, pr)
flask("Chem_Flask_1", (0.55, -1.6, 0.84), 0.05, 0.16, pr)
rt = lathe("Chem_Retort", [(0, 0), (0.07, 0.02), (0.09, 0.08), (0.07, 0.15), (0.03, 0.18), (0, 0.18)], (0.35, -1.35, 0.84), M["glass"], pr, 18)
spout = cyl("Chem_Retort_Spout", (0.37, -1.35, 1.0), 0.015, 0.32, M["glass"], pr, 8, 0.008)
spout.rotation_euler = (0, math.radians(70), 0)
box("Chem_Rack", (0.15, -1.15, 0.84), (0.6, -1.05, 0.9), M["walnut"], pr, 0.004)
for k in range(6):
    cyl(f"Chem_Tube_{k}", (0.19 + k * 0.075, -1.1, 0.86), 0.011, 0.16, M["glass"], pr, 8)
lathe("Chem_Burner", [(0, 0), (0.04, 0), (0.04, 0.01), (0.012, 0.02), (0.01, 0.14), (0, 0.14)], (0.62, -1.3, 0.84), M["brass"], pr, 12)
lathe("Chem_Stool", [(0, 0), (0.17, 0), (0.17, 0.035), (0, 0.035)], (1.05, -1.45, 0.72), M["walnut"], fu2, 20)
for k in range(3):
    a = k * 2 * math.pi / 3
    lg = cyl(f"Chem_Stool_Leg_{k}", (1.05 + 0.13 * math.cos(a), -1.45 + 0.13 * math.sin(a), 0), 0.012, 0.74, M["walnut"], fu2, 8, 0.012)
    lg.rotation_euler = (math.sin(a) * 0.12, -math.cos(a) * 0.12, 0)
for k, (x, z, h) in enumerate([(0.08, 1.2, 0.03)]):
    box("Chem_Shelf", (0, -2.3, 1.25), (0.22, -0.8, 1.28), M["walnut"], fu2)
for k in range(7):
    y = -2.2 + k * 0.2
    lathe(f"Chem_Bottle_{k}", [(0, 0), (0.035, 0), (0.035, 0.09 + 0.03 * (k % 3)), (0.012, 0.12 + 0.03 * (k % 3)), (0.012, 0.15 + 0.03 * (k % 3)), (0, 0.15 + 0.03 * (k % 3))],
          (0.1, y, 1.28), BOOKS[k % 3] if k % 2 else M["glass"], pr, 12)
art("Wall_VR", "vr", (0.0, -2.05, 1.62), (0.0012, -1.0, 2.27), pr, FACE_E, frame=M["plaster"], art_mat=M["art_plaster"])

# ---- the moor, on the west wall above the chair
framed("Map_Dartmoor", "dartmoor", pr, "W", 0.1, 0.98, 1.75, 2.39)

# ---- by the door: a coat-stand with the Inverness and the travelling cap, and a stick-stand
cs = (0.42, S + 0.38)
lathe("CoatStand", [(0, 0), (0.2, 0), (0.18, 0.04), (0.03, 0.08), (0.025, 1.85), (0.04, 1.88), (0.02, 1.95), (0, 1.97)], (cs[0], cs[1], 0), M["ebony"], fu2, 16)
for k in range(4):
    a = k * math.pi / 2 + 0.4
    hk = cyl(f"CoatStand_Hook_{k}", (cs[0] + 0.03 * math.cos(a), cs[1] + 0.03 * math.sin(a), 1.75), 0.01, 0.16, M["ebony"], fu2, 6)
    hk.rotation_euler = (-math.sin(a) * 0.9, math.cos(a) * 0.9, 0)
lathe("CoatStand_Cape", [(0, 0), (0.33, 0), (0.3, 0.2), (0.24, 0.55), (0.12, 0.8), (0.06, 0.86), (0, 0.86)], (cs[0] + 0.04, cs[1] + 0.06, 0.92), M["curtain"], pr, 24)
lathe("CoatStand_Cap", [(0, 0), (0.11, 0), (0.115, 0.03), (0.1, 0.08), (0.06, 0.12), (0, 0.13)], (cs[0] - 0.02, cs[1] + 0.02, 1.9), M["fleur"], pr, 20)
for sx in (-1, 1):                                        # fore-and-aft peaks
    pk = sphere(f"CoatStand_Cap_Peak_{sx}", (cs[0] - 0.02 + 0.11 * sx, cs[1] + 0.02, 1.91), 0.06, M["fleur"], pr, (0.9, 1.0, 0.2))
lathe("StickStand", [(0, 0), (0.12, 0), (0.13, 0.55), (0.12, 0.56), (0, 0.56)], (0.42, S + 0.95, 0), M["china"], fu2, 20)
for k, (dx, dy, l) in enumerate([(0.03, 0.02, 0.95), (-0.04, -0.01, 0.9), (0.0, 0.05, 0.98)]):
    st_ = cyl(f"StickStand_Stick_{k}", (0.42 + dx, S + 0.95 + dy, 0.05), 0.012, l, M["ebony"], pr, 8)
    st_.rotation_euler = (dy * 3, -dx * 3, 0)

# ---- a tall, thin long-case clock, stopped at a quarter past four
CKX = 2.65
box("Clock_Base", (CKX - 0.26, S, 0), (CKX + 0.26, S + 0.36, 0.55), M["ebony"], fu2, 0.01)
box("Clock_Trunk", (CKX - 0.18, S, 0.55), (CKX + 0.18, S + 0.3, 1.7), M["ebony"], fu2, 0.01)
box("Clock_Hood", (CKX - 0.25, S, 1.7), (CKX + 0.25, S + 0.36, 2.25), M["ebony"], fu2, 0.01)
art("Clock_Dial", "clockface", (CKX - 0.19, S + 0.36, 1.79), (CKX + 0.19, S + 0.365, 2.17), fu2, FACE_N, frame=M["ebony"])
prism("Clock_Pediment", [(S, 2.25), (S + 0.36, 2.25), (S + 0.36, 2.35), (S, 2.35)], CKX - 0.27, CKX + 0.27, M["ebony"], fu2)
for sx in (-1, 0, 1):
    sphere(f"Clock_Finial_{sx}", (CKX + 0.22 * sx, S + 0.18, 2.42 + 0.06 * (sx == 0)), 0.04, M["brass"], fu2)
box("Clock_Door", (CKX - 0.12, S + 0.3, 0.75), (CKX + 0.12, S + 0.31, 1.55), M["walnut"], fu2, 0.004)

# ---- the settee under the south window, with the violin and its bow left on it
SOX0, SOX1 = 3.35, 5.25
so_ = [soft(box("Settee_Seat", (SOX0 + 0.12, S + 0.12, 0.22), (SOX1 - 0.12, S + 0.86, 0.48), M["fleur"], fu2, 0.05, 2), 1),
       soft(box("Settee_Cushion", (SOX0 + 0.16, S + 0.2, 0.48), (SOX1 - 0.16, S + 0.84, 0.56), M["fleur"], fu2, 0.05, 2), 1)]
back_outline = [(SOX0 + 0.1, 0.45), (SOX1 - 0.1, 0.45), (SOX1 - 0.1, 0.9)]
for i in range(1, 24):
    t = i / 24
    x = SOX1 - 0.1 - (SOX1 - SOX0 - 0.2) * t
    back_outline.append((x, 0.9 + 0.32 * math.sin(math.pi * t) ** 1.5 + 0.05 * math.sin(math.pi * t * 3) ** 2))
back_outline.append((SOX0 + 0.1, 0.9))
sb = slab_xz("Settee_Back", back_outline, S + 0.06, S + 0.24, M["fleur"], fu2)
bb = sb.modifiers.new("Bevel", "BEVEL"); bb.width = 0.04; bb.segments = 3; bb.limit_method = "ANGLE"
for sx, x in ((-1, SOX0 + 0.12), (1, SOX1 - 0.12)):
    ar = cyl(f"Settee_Arm_{sx}", (x, S + 0.1, 0.62), 0.12, 0.8, M["fleur"], fu2, 20)
    ar.rotation_euler = (-math.pi / 2, 0, 0)
    box(f"Settee_ArmPanel_{sx}", (x - 0.1, S + 0.1, 0.2), (x + 0.1, S + 0.88, 0.62), M["fleur"], fu2, 0.03)
for i, (x, y) in enumerate([(SOX0 + 0.1, S + 0.12), (SOX1 - 0.1, S + 0.12), (SOX0 + 0.1, S + 0.84), (SOX1 - 0.1, S + 0.84)]):
    lathe(f"Settee_Leg_{i}", [(0, 0), (0.025, 0), (0.035, 0.08), (0.03, 0.2), (0, 0.22)], (x, y, 0), M["ebony"], fu2, 12)
vx, vy, vz = 4.05, S + 0.55, 0.58
for k, (dx, rr) in enumerate([(-0.1, 0.105), (0.08, 0.09)]):
    sphere(f"Violin_Body_{k}", (vx + dx, vy, vz), rr, M["walnut"], pr, (1.0, 1.0, 0.18))
box("Violin_Neck", (vx + 0.15, vy - 0.018, vz - 0.008), (vx + 0.42, vy + 0.018, vz + 0.016), M["ebony"], pr)
sphere("Violin_Scroll", (vx + 0.44, vy, vz + 0.01), 0.025, M["walnut"], pr)
bow = cyl("Violin_Bow", (vx - 0.3, vy + 0.2, vz - 0.01), 0.005, 0.72, M["ebony"], pr, 6)
bow.rotation_euler = (0, math.radians(90), math.radians(-12))
for k in range(4):
    box(f"Violin_String_{k}", (vx - 0.12, vy - 0.009 + k * 0.006, vz + 0.02), (vx + 0.42, vy - 0.008 + k * 0.006, vz + 0.021), M["bone"], pr)

# ---- General Gordon and Henry Ward Beecher, on the south wall beside the window
framed("Portrait_Gordon", "portrait_gordon", pr, "S", 5.3, 5.62, 2.15, 2.57, border=0.03)
framed("Portrait_Beecher", "portrait_beecher", pr, "S", 5.82, 6.14, 2.15, 2.57, border=0.03)

# ---- the sideboard (east wall, south) with the gasogene and the tantalus; the Gloria Scott above
SBY0, SBY1 = -2.1, -0.7
box("Sideboard", (W - 0.5, SBY0, 0.12), (W, SBY1, 0.92), M["walnut"], fu2, 0.01)
box("Sideboard_Top", (W - 0.54, SBY0 - 0.04, 0.92), (W, SBY1 + 0.04, 0.96), M["walnut"], fu2, 0.008)
for k in range(3):
    y0_ = SBY0 + 0.06 + k * (SBY1 - SBY0 - 0.12) / 3
    box(f"Sideboard_Door_{k}", (W - 0.51, y0_ + 0.02, 0.18), (W - 0.5, y0_ + (SBY1 - SBY0 - 0.12) / 3 - 0.02, 0.86), M["ebony"], fu2)
for i, y in enumerate([SBY0 + 0.05, SBY1 - 0.05]):
    lathe(f"Sideboard_Foot_{i}", [(0, 0), (0.03, 0), (0.04, 0.12), (0, 0.12)], (W - 0.45, y, 0), M["ebony"], fu2, 10)
gx, gy = W - 0.25, SBY0 + 0.35
sphere("Gasogene_Low", (gx, gy, 1.06), 0.1, M["glass"], pr)
sphere("Gasogene_High", (gx, gy, 1.24), 0.075, M["glass"], pr)
cyl("Gasogene_Neck", (gx, gy, 1.3), 0.02, 0.12, M["brass"], pr, 10)
for k in range(6):                                        # its wire cage
    a = k * math.pi / 3
    wr = cyl(f"Gasogene_Wire_{k}", (gx + 0.1 * math.cos(a), gy + 0.1 * math.sin(a), 0.96), 0.003, 0.36, M["iron"], pr, 4)
box("Tantalus", (W - 0.42, SBY1 - 0.55, 0.96), (W - 0.1, SBY1 - 0.15, 1.0), M["walnut"], pr, 0.005)
for k in range(3):
    lathe(f"Tantalus_Decanter_{k}", [(0, 0), (0.05, 0), (0.055, 0.12), (0.02, 0.17), (0.02, 0.2), (0.035, 0.22), (0, 0.25)], (W - 0.26, SBY1 - 0.48 + k * 0.13, 1.0), M["glass"], pr, 16)
box("Tantalus_Bar", (W - 0.28, SBY1 - 0.55, 1.18), (W - 0.24, SBY1 - 0.15, 1.2), M["brass"], pr)
framed("Print_GloriaScott", "gloria", pr, "E", -1.8, -0.98, 1.6, 2.22)

# ---- the woman's photograph, propped on the desk, facing the chair
ph = art("Desk_Photo", "woman", (5.95, 1.66, 0.8), (5.962, 1.76, 0.939), pr, FACE_W)
turn(ph, (0, math.radians(-10), 0))
box("Desk_Photo_Strut", (5.97, 1.7, 0.8), (6.01, 1.72, 0.9), M["ebony"], pr)

# ---- a gasolier, unlit, hanging from the rose
gz = 3.6
cyl("Gasolier_Rod", (3.2, 0.9, gz + 0.3), 0.012, H - gz - 0.3, M["brass"], fu2, 8)
lathe("Gasolier_Body", [(0, 0), (0.05, 0), (0.09, 0.1), (0.06, 0.22), (0.03, 0.3), (0, 0.32)], (3.2, 0.9, gz), M["brass"], fu2, 16)
for k in range(4):
    a = k * math.pi / 2 + math.pi / 4
    ax, ay = 3.2 + 0.42 * math.cos(a), 0.9 + 0.42 * math.sin(a)
    arm = cyl(f"Gasolier_Arm_{k}", (3.2, 0.9, gz + 0.12), 0.01, 0.43, M["brass"], fu2, 6)
    arm.rotation_euler = (-math.sin(a) * math.pi / 2, math.cos(a) * math.pi / 2, 0)
    lathe(f"Gasolier_Globe_{k}", [(0, 0), (0.05, 0), (0.08, 0.08), (0.06, 0.16), (0.04, 0.18), (0, 0.18)], (ax, ay, gz + 0.12), M["glass"], fu2, 16)

# ================================================================= BAKER STREET (outside the east window)
# The street is one flight below the floor. Across it stands a terrace of tall brick houses,
# backlit by the afternoon: a tobacconist's, lodgings to let, a gas lamp with a man beneath it
# who does not look up, and a hansom waiting at the kerb.
stc = C["12_Street"]
FX = W + 14.0                                         # the opposite building line
box("Street_Road", (W + 0.15, -30, ZST - 0.1), (FX - 2.5, 40, ZST), M["road"], stc)
box("Street_PavementNear", (W + 0.15, -30, ZST), (W + 2.6, 40, ZST + 0.15), M["stone"], stc)
box("Street_PavementFar", (FX - 2.5, -30, ZST), (FX, 40, ZST + 0.15), M["stone"], stc)
for k in range(-6, 10):                               # paving joints on the far pavement
    box(f"Street_Kerb_{k}", (FX - 2.52, k * 3.6, ZST), (FX - 2.46, k * 3.6 + 3.55, ZST + 0.16), M["stucco"], stc)

def window_unit(name, y0, y1, z0, z1, c, bars=True, sill=True, head=True):
    box(f"{name}_Pane", (FX - 0.03, y0, z0), (FX + 0.01, y1, z1), M["pane"], c)
    if bars:
        ym = (y0 + y1) / 2
        box(f"{name}_BarV", (FX - 0.06, ym - 0.025, z0), (FX - 0.03, ym + 0.025, z1), M["sash"], c)
        box(f"{name}_BarH", (FX - 0.06, y0, (z0 + z1) / 2 - 0.03), (FX - 0.03, y1, (z0 + z1) / 2 + 0.03), M["sash"], c)
        for yy in (y0, y1 - 0.06):
            box(f"{name}_Jamb_{yy:.2f}", (FX - 0.06, yy, z0), (FX - 0.02, yy + 0.06, z1), M["sash"], c)
    if sill:
        box(f"{name}_Sill", (FX - 0.16, y0 - 0.08, z0 - 0.1), (FX, y1 + 0.08, z0), M["stucco"], c)
    if head:
        box(f"{name}_Head", (FX - 0.12, y0 - 0.12, z1), (FX, y1 + 0.12, z1 + 0.22), M["stucco"], c)

HW = 5.6
for hi in range(-3, 6):
    y0, y1 = 1.0 + hi * HW - HW / 2, 1.0 + hi * HW + HW / 2
    nm = f"House_{hi + 3}"
    top = ZST + 14.2 + (0.8 if hi % 3 == 1 else 0) - (0.5 if hi % 4 == 2 else 0)
    box(f"{nm}_Brick", (FX, y0, ZST), (FX + 0.5, y1, top), M["brick"], stc)
    box(f"{nm}_Stucco", (FX - 0.012, y0, ZST), (FX, y1, ZST + 3.7), M["stucco"], stc)
    box(f"{nm}_Band", (FX - 0.14, y0, ZST + 3.7), (FX, y1, ZST + 3.92), M["stucco"], stc)
    box(f"{nm}_Cornice", (FX - 0.45, y0, top - 0.35), (FX, y1, top), M["stucco"], stc)
    box(f"{nm}_Parapet", (FX - 0.05, y0, top), (FX + 0.1, y1, top + 0.7), M["brick"], stc)
    box(f"{nm}_Pilaster", (FX - 0.1, y0, ZST), (FX, y0 + 0.28, top - 0.35), M["stucco"], stc)
    box(f"{nm}_Roof", (FX + 0.1, y0, top), (FX + 5.0, y1, top + 0.1), M["slate"], stc)
    # chimney stack on the party wall, with pots
    cz = top + 0.7
    box(f"{nm}_Chimney", (FX + 0.6, y0 - 0.45, top), (FX + 1.4, y0 + 0.45, cz + 1.6), M["brick"], stc)
    box(f"{nm}_ChimneyCap", (FX + 0.55, y0 - 0.5, cz + 1.6), (FX + 1.45, y0 + 0.5, cz + 1.72), M["stucco"], stc)
    for k in range(3):
        cyl(f"{nm}_Pot_{k}", (FX + 1.0, y0 - 0.28 + k * 0.28, cz + 1.72), 0.1, 0.55 + 0.1 * (k == 1), M["slate"], stc, 10, 0.075)
    cols = [y0 + 0.9, (y0 + y1) / 2, y1 - 0.9]
    for fi, (z0, hgt, wdt) in enumerate([(ZST + 4.5, 2.6, 1.05), (ZST + 8.0, 2.1, 0.95), (ZST + 11.1, 1.5, 0.85)]):
        for ci, yc in enumerate(cols):
            window_unit(f"{nm}_W{fi}{ci}", yc - wdt / 2, yc + wdt / 2, z0, z0 + hgt, stc)
    # first-floor balcony with iron railings
    box(f"{nm}_Balcony", (FX - 0.7, y0 + 0.4, ZST + 4.25), (FX, y1 - 0.4, ZST + 4.4), M["stucco"], stc)
    box(f"{nm}_BalconyRail", (FX - 0.7, y0 + 0.4, ZST + 5.25), (FX - 0.65, y1 - 0.4, ZST + 5.3), M["figure"], stc)
    for k in range(int((y1 - y0 - 0.8) / 0.16)):
        yy = y0 + 0.42 + k * 0.16
        box(f"{nm}_Baluster_{k}", (FX - 0.69, yy, ZST + 4.4), (FX - 0.67, yy + 0.02, ZST + 5.25), M["figure"], stc)
    # ground floor: a door with a fanlight, and either a shop or the area railings
    dy0 = y1 - 1.6
    box(f"{nm}_Door", (FX - 0.02, dy0, ZST + 0.15), (FX + 0.01, dy0 + 1.0, ZST + 2.5), M["pane"], stc)
    box(f"{nm}_DoorCase", (FX - 0.12, dy0 - 0.15, ZST + 2.5), (FX, dy0 + 1.15, ZST + 2.75), M["stucco"], stc)
    box(f"{nm}_Fan", (FX - 0.02, dy0 + 0.1, ZST + 2.75), (FX + 0.01, dy0 + 0.9, ZST + 3.2), M["pane"], stc)
    if hi == 0:      # the tobacconist's, opposite our window
        box(f"{nm}_ShopWin", (FX - 0.03, y0 + 0.5, ZST + 0.6), (FX + 0.01, dy0 - 0.4, ZST + 2.7), M["pane"], stc)
        for k in range(4):
            yy = y0 + 0.5 + (k + 1) * (dy0 - 0.9 - y0) / 5
            box(f"{nm}_ShopBar_{k}", (FX - 0.06, yy - 0.025, ZST + 0.6), (FX - 0.03, yy + 0.025, ZST + 2.7), M["sash"], stc)
        box(f"{nm}_ShopStall", (FX - 0.25, y0 + 0.4, ZST + 0.15), (FX, dy0 - 0.3, ZST + 0.6), M["walnut"], stc)
        art(f"{nm}_Fascia", "fascia_bradley", (FX - 0.2, y0 + 0.5, ZST + 2.95), (FX - 0.15, dy0 - 0.3, ZST + 3.5), stc, FACE_W, frame=M["figure"])
    else:
        box(f"{nm}_AreaRail", (FX - 1.05, y0, ZST + 1.0), (FX - 1.0, dy0 - 0.2, ZST + 1.05), M["figure"], stc)
        for k in range(int((dy0 - 0.2 - y0) / 0.14)):
            yy = y0 + 0.05 + k * 0.14
            box(f"{nm}_AreaSpike_{k}", (FX - 1.04, yy, ZST + 0.15), (FX - 1.02, yy + 0.02, ZST + 1.15), M["figure"], stc)
        window_unit(f"{nm}_WG", y0 + 0.9, y0 + 2.2, ZST + 0.9, ZST + 3.0, stc)
    if hi == 1:
        art(f"{nm}_ToLet", "sign_lodgings", (FX - 0.07, y0 + 1.25, ZST + 1.4), (FX - 0.065, y0 + 1.85, ZST + 1.68), stc, FACE_W, frame=M["paper"])
    if hi == -1:
        art(f"{nm}_StreetName", "sign_baker", (FX - 0.03, y1 - 1.9, ZST + 3.98), (FX - 0.02, y1 - 0.4, ZST + 4.28), stc, FACE_W, frame=M["paper"])

def gas_lamp(name, x, y, c):
    lathe(f"{name}_Post", [(0, 0), (0.14, 0), (0.12, 0.3), (0.06, 0.45), (0.045, 3.0), (0.07, 3.1), (0, 3.12)], (x, y, ZST + 0.15), M["figure"], c, 12)
    box(f"{name}_Bar", (x - 0.03, y - 0.35, ZST + 2.8), (x + 0.03, y + 0.35, ZST + 2.84), M["figure"], c)
    lathe(f"{name}_Lantern", [(0, 0), (0.11, 0), (0.2, 0.5), (0, 0.5)], (x, y, ZST + 3.12), M["lamp_glass"], c, 4)
    lathe(f"{name}_Cap", [(0, 0), (0.24, 0), (0.06, 0.18), (0.02, 0.3), (0, 0.3)], (x, y, ZST + 3.62), M["figure"], c, 4)
gas_lamp("Lamp_A", FX - 1.6, 1.4, stc)
gas_lamp("Lamp_B", FX - 1.6, 13.0, stc)
gas_lamp("Lamp_C", W + 2.2, -6.0, stc)

def figure(name, x, y, c, hat="bowler", umbrella=False, h=1.75):
    lathe(f"{name}_Coat", [(0, 0), (0.32, 0), (0.25, 0.5), (0.17, 1.15), (0.2, 1.3), (0.1, 1.42), (0, 1.44)], (x, y, ZST + 0.15), M["figure"], c, 16)
    sphere(f"{name}_Head", (x, y, ZST + 0.15 + 1.55), 0.11, M["figure"], c, (0.9, 0.9, 1.1))
    if hat == "bowler":
        sphere(f"{name}_Hat", (x, y, ZST + 0.15 + 1.66), 0.12, M["figure"], c, (1, 1, 0.75))
        cyl(f"{name}_Brim", (x, y, ZST + 0.15 + 1.63), 0.18, 0.015, M["figure"], c, 16)
    else:
        cyl(f"{name}_Hat", (x, y, ZST + 0.15 + 1.62), 0.1, 0.3, M["figure"], c, 14, 0.11)
        cyl(f"{name}_Brim", (x, y, ZST + 0.15 + 1.62), 0.17, 0.015, M["figure"], c, 16)
    if umbrella:
        cyl(f"{name}_Shaft", (x + 0.18, y, ZST + 0.15 + 0.9), 0.01, 1.3, M["figure"], c, 6)
        lathe(f"{name}_Umbrella", [(0, 0), (0.62, 0), (0.45, 0.2), (0.15, 0.32), (0, 0.36)], (x + 0.18, y, ZST + 0.15 + 2.05), M["figure"], c, 9)
figure("Watcher", FX - 1.95, 1.9, stc, umbrella=True)
figure("Passerby", FX - 1.2, 7.2, stc, hat="top")

# the hansom, waiting at the near kerb, facing north, with its horse
hx, hy = FX - 3.4, 5.6
for sx in (-1, 1):
    ring = lathe(f"Hansom_Wheel_{sx}", [(0.8, -0.02), (0.86, -0.02), (0.86, 0.02), (0.8, 0.02)], (hx + 0.75 * sx, hy, ZST + 0.86), M["figure"], stc, 32)
    ring.rotation_euler = (0, math.pi / 2, 0)
    for k in range(8):
        sp = box(f"Hansom_Spoke_{sx}_{k}", (-0.015, -0.015, -0.8), (0.015, 0.015, 0.8), M["figure"], stc)
        sp.location = (hx + 0.75 * sx, hy, ZST + 0.86); sp.rotation_euler = (k * math.pi / 8, 0, 0)
box("Hansom_Body", (hx - 0.65, hy - 0.7, ZST + 0.9), (hx + 0.65, hy + 0.5, ZST + 2.5), M["figure"], stc, 0.08)
box("Hansom_Apron", (hx - 0.6, hy + 0.5, ZST + 0.9), (hx + 0.6, hy + 0.56, ZST + 1.8), M["walnut"], stc)
box("Hansom_Roof", (hx - 0.7, hy - 0.8, ZST + 2.5), (hx + 0.7, hy + 0.6, ZST + 2.58), M["figure"], stc)
box("Hansom_Perch", (hx - 0.3, hy - 1.05, ZST + 2.4), (hx + 0.3, hy - 0.75, ZST + 2.55), M["figure"], stc)
for sx in (-1, 1):
    sh_ = box(f"Hansom_Shaft_{sx}", (hx + 0.45 * sx - 0.03, hy + 0.4, ZST + 1.2), (hx + 0.45 * sx + 0.03, hy + 3.2, ZST + 1.26), M["walnut"], stc)
figure("Cabman", hx, hy - 0.9, stc, hat="top")
bpy.data.objects["Cabman_Coat"].location.z = ZST + 2.55 - 0.15
bpy.data.objects["Cabman_Head"].location.z = ZST + 2.55 + 1.4
bpy.data.objects["Cabman_Hat"].location.z = ZST + 2.55 + 1.47
bpy.data.objects["Cabman_Brim"].location.z = ZST + 2.55 + 1.47
whip = cyl("Cabman_Whip", (hx + 0.2, hy - 0.8, ZST + 3.3), 0.008, 1.4, M["figure"], stc, 4)
whip.rotation_euler = (math.radians(-35), 0, 0)
# the horse, head low
hz = ZST + 1.35
sphere("Horse_Body", (hx, hy + 2.6, hz), 0.42, M["horse"], stc, (0.62, 1.55, 0.72))
for k, (dy, dz) in enumerate([(3.15, 0.35), (3.4, 0.6)]):
    sphere(f"Horse_Neck_{k}", (hx, hy + dy, hz + dz * 0.8), 0.2, M["horse"], stc, (0.7, 1.1, 1.3))
sphere("Horse_Head", (hx, hy + 3.7, hz + 0.55), 0.13, M["horse"], stc, (0.8, 2.1, 0.9))
for sx in (-1, 1):
    cyl(f"Horse_Ear_{sx}", (hx + 0.06 * sx, hy + 3.55, hz + 0.68), 0.025, 0.12, M["horse"], stc, 6, 0.004)
for k, (dx, dy) in enumerate([(-0.17, 2.1), (0.17, 2.1), (-0.17, 3.05), (0.17, 3.05)]):
    cyl(f"Horse_Leg_{k}", (hx + dx, hy + dy, ZST), 0.05, hz - ZST - 0.15, M["horse"], stc, 8, 0.07)
tl = cyl("Horse_Tail", (hx, hy + 1.95, hz + 0.1), 0.06, 0.7, M["horse"], stc, 8, 0.02)
tl.rotation_euler = (math.radians(160), 0, 0)

# ---- unbaked distance: a hatched sky beyond the terrace, and roofs beyond the south window
exc = C["13_Exterior"]
box("Exterior_SkyE", (W + 70, -80, -30), (W + 70.5, 90, 70), M["sky_far"], exc)
art("Exterior_Roofs", "rooftops", (-14, S - 18.5, -5.0), (20, S - 18.0, 12.0), exc, FACE_N, frame=M["sky_far"])
box("Exterior_SkyS", (-60, S - 60.5, -30), (70, S - 60, 70), M["sky_far"], exc)

# ================================================================= LIGHTING (for the bake)
sun = bpy.data.lights.new("Sun_Window", "SUN"); sun.energy = 5.0; sun.angle = math.radians(4); sun.color = (1, 0.95, 0.88)
so = bpy.data.objects.new("Sun_Window", sun)
so.rotation_euler = Vector((-0.8, -0.25, -0.55)).normalized().to_track_quat("-Z", "Y").to_euler()
C["10_Lighting"].objects.link(so)
# skylight through each window, emitting into the room (an area light shines along its local -Z)
area = bpy.data.lights.new("Window_Sky", "AREA"); area.energy = 110; area.shape = "RECTANGLE"
area.size, area.size_y = 4.6, 1.3                 # local x is vertical once turned, local y runs along the wall
ao = bpy.data.objects.new("Window_Sky", area); ao.location = (W - 0.05, 2.9, 3.1)
ao.rotation_euler = (0, math.radians(90), 0)
C["10_Lighting"].objects.link(ao)
area2 = bpy.data.lights.new("WindowS_Sky", "AREA"); area2.energy = 60; area2.shape = "RECTANGLE"
area2.size, area2.size_y = 1.1, 3.4
ao2 = bpy.data.objects.new("WindowS_Sky", area2); ao2.location = ((SX0 + SX1) / 2, S + 0.05, 2.6)
ao2.rotation_euler = (math.radians(90), 0, 0)
C["10_Lighting"].objects.link(ao2)
fill = bpy.data.lights.new("Room_Fill", "AREA"); fill.energy = 650; fill.size = 5.0
fo2 = bpy.data.objects.new("Room_Fill", fill); fo2.location = (3.2, 1.0, H - 0.3)
C["10_Lighting"].objects.link(fo2)
fill2 = bpy.data.lights.new("Room_Fill_S", "AREA"); fill2.energy = 380; fill2.size = 4.0
fo3 = bpy.data.objects.new("Room_Fill_S", fill2); fo3.location = (3.2, -1.6, H - 0.3)
C["10_Lighting"].objects.link(fo3)
world = bpy.data.worlds.new("World"); world.use_nodes = True
world.node_tree.nodes["Background"].inputs["Color"].default_value = (1, 1, 1, 1)
world.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.6
scene.world = world

# ================================================================= CAMERAS (composed for portrait 9:16)
def cam(name, loc, target, vfov_deg):
    cd = bpy.data.cameras.new(name)
    cd.sensor_fit = "VERTICAL"; cd.sensor_height = 24.0
    cd.lens = 12.0 / math.tan(math.radians(vfov_deg) / 2)
    cd.clip_start = 0.05; cd.clip_end = 60
    o = bpy.data.objects.new(name, cd)
    o.location = loc
    o.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
    o["vfov_deg"] = vfov_deg
    C["11_Cameras"].objects.link(o)
    return o

cams = [
    cam("CAM_00_Overview", (3.2, -1.9, 1.95), (3.2, D, 1.8), 58),
    cam("CAM_01_ThinkingChair", (2.3, -0.35, 1.45), (0.85, 2.05, 0.95), 56),
    cam("CAM_02_Desk", (4.0, -0.1, 1.65), (5.65, 1.6, 0.95), 52),
    cam("CAM_03_PuzzleBox", (3.4, -0.15, 1.55), (3.25, 2.6, 0.7), 54),
]
scene.camera = cams[0]
scene.render.engine = "CYCLES"
scene.render.resolution_x, scene.render.resolution_y = 1080, 1920
scene.view_settings.view_transform = "Standard"
bpy.ops.wm.save_as_mainfile(filepath=OUT)
print("saved", OUT, len(bpy.data.objects), "objects")
