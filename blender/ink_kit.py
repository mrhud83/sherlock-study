"""Ink kit: the shared building blocks for pen-and-ink rooms.

A room script does

    import sys, os; sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    from ink_kit import *
    begin(W=..., D=..., H=..., S=..., collections=[...])
    ... build ...
    finish(out_path)

Conventions shared with blender/bake_and_export.py and src/engine/ink.js:
  * metres; +X east, +Y north, +Z up; a room spans x 0..W, y S..D, z 0..H;
  * every material carries ink_albedo (paper 1 .. ink 0), ink_pattern (PAT id) and ink_emit;
  * objects carrying labelled art name an atlas cell: o["atlas"] (+ o["atlas_rot"]);
  * collections decide the lightmap atlas (see ROOM["atlases"]); objects in a "People" collection are
    exported whole and unbaked, with their origin at their feet, so the viewer can move them.
"""
import bpy, bmesh, json, math, os, random
from mathutils import Vector, Matrix

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
ATLAS = json.load(open(os.path.join(ROOT, "art", "atlas.json")))

PAT = dict(PLAIN=0, DAMASK=1, FLEUR=2, RUG=3, FLOOR=4, BOOK=5, FLAME=6, PAPER=7,
           TREE=8, BOTANICAL=9, BOX_FRONT=10, BOX_TOP=11, NOTE=12, FRINGE=13, GLOW=14,
           ATLAS=15, BRICK=16, LETTER=17, SKY=18, SOOT=19, GLASS=20)

ROOM = dict(W=6.0, D=5.0, H=3.0, S=0.0)
C = {}
M = {}
scene = None


# ================================================================= setup
def begin(W, D, H, S=0.0, collections=(), seed=1897):
    """Start an empty scene for a room spanning x 0..W, y S..D, z 0..H."""
    global scene
    random.seed(seed)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    ROOM.update(W=W, D=D, H=H, S=S)
    C.clear()
    for n in list(collections) + ["10_Lighting", "11_Cameras", "People", "Movables"]:
        if n not in C:
            c = bpy.data.collections.new(n)
            scene.collection.children.link(c)
            C[n] = c
    M.clear()
    M.update(base_palette())
    return scene


def finish(out):
    scene.render.engine = "CYCLES"
    scene.render.resolution_x, scene.render.resolution_y = 1080, 1920
    scene.view_settings.view_transform = "Standard"
    bpy.ops.wm.save_as_mainfile(filepath=out)
    print("saved", out, len(bpy.data.objects), "objects")


# ================================================================= materials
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


def base_palette():
    """Tones every room can use. Rooms add their own with M.update(...)."""
    return dict(
        plaster=mat("plaster_white", 0.97), damask=mat("wallpaper_damask", 0.93, "DAMASK"),
        floor=mat("floor_boards", 0.78, "FLOOR"), ceiling=mat("ceiling", 0.95), trim=mat("trim_white", 0.9),
        marble=mat("mantel_marble", 0.93), soot=mat("firebox_soot", 0.03, "SOOT"), iron=mat("grate_iron", 0.08),
        ebony=mat("ebony", 0.07), walnut=mat("walnut", 0.32), leather=mat("leather_black", 0.2),
        fleur=mat("upholstery_fleur", 0.94, "FLEUR"), curtain=mat("curtain_velvet", 0.22),
        frame=mat("window_frame", 0.35), brass=mat("brass", 0.5), paper=mat("paper", 0.97),
        note=mat("note", 1.0, "NOTE"), china=mat("china", 0.97), bone=mat("bone", 0.9),
        glass=mat("glass", 0.98, "GLASS"), shade=mat("lampshade", 0.96, "GLOW", emit=1.5, emit_col=(1.0, 0.85, 0.6)),
        flame=mat("flame", 1.0, "FLAME", emit=6.0, emit_col=(1.0, 0.62, 0.25)),
        soot_solid=mat("firebox_soot_solid", 0.02, "SOOT"), fringe=mat("fringe", 0.9, "FRINGE"),
        art=mat("atlas_art", 0.95, "ATLAS"), art_plaster=mat("atlas_plaster", 0.97, "ATLAS"),
        # violin: varnished maple back and ribs, a paler spruce front, ebony fittings
        maple=mat("violin_maple", 0.36), spruce=mat("violin_spruce", 0.5), horsehair=mat("bow_hair", 0.93),
        # out of doors
        brick=mat("brick", 0.5, "BRICK"), stucco=mat("stucco", 0.86), stone=mat("pavement", 0.8),
        road=mat("road", 0.62), pane=mat("window_dark", 0.05), sash=mat("sash_white", 0.93),
        pane_lit=mat("window_lit", 0.97, "GLOW", emit=3.0, emit_col=(1.0, 0.8, 0.5)),
        slate=mat("roof_slate", 0.32), sky_night=mat("sky_night", 0.42), sky_dome=mat("sky_dome", 0.4, "SKY"), moon=mat("moon", 1.0, "PAPER"),
        lamp_glass=mat("lamp_glass", 0.97, "GLOW", emit=4.0, emit_col=(1.0, 0.78, 0.45)),
        # people
        coat=mat("coat_black", 0.1), fur=mat("coat_fur", 0.16), skin=mat("face_pale", 0.95),
        scarf_light=mat("scarf_pale", 0.92), scarf_dark=mat("scarf_dark", 0.12), dress=mat("dress", 0.3),
        horse=mat("horse", 0.16), cat=mat("cat_black", 0.06),
    )


# ================================================================= geometry
def new_obj(name, me, c, m):
    o = bpy.data.objects.new(name, me)
    c.objects.link(o)
    for mm in (m if isinstance(m, (list, tuple)) else [m]):
        o.data.materials.append(mm)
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
    """profile: list of (radius, z), spun around local Z."""
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    rings = []
    for (rad, z) in profile:
        rings.append([bm.verts.new((rad * math.cos(2 * math.pi * i / segs), rad * math.sin(2 * math.pi * i / segs), z)) for i in range(segs)])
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


def rod(name, p0, p1, r0, m, c, r1=None, segs=10):
    """A (tapered) round rod from p0 to p1: legs, stretchers, spokes. Both ends land exactly."""
    p0, p1 = Vector(p0), Vector(p1)
    d = p1 - p0
    o = cyl(name, (0, 0, 0), r0, d.length, m, c, segs, r1)
    o.location = p0
    o.rotation_euler = d.to_track_quat("Z", "Y").to_euler()
    return o


def turned_rod(name, p0, p1, m, c, fat=1.0, segs=12):
    """A turned leg between two points: bulb, ring and taper, landing on both."""
    p0, p1 = Vector(p0), Vector(p1)
    d = p1 - p0
    h = d.length
    prof = [(0, 0), (0.02, 0), (0.016, 0.06 * h), (0.016, 0.5 * h), (0.026 * fat, 0.64 * h), (0.017, 0.76 * h),
            (0.022, 0.9 * h), (0.022, h), (0, h)]
    o = lathe(name, prof, (0, 0, 0), m, c, segs)
    o.location = p0
    o.rotation_euler = d.to_track_quat("Z", "Y").to_euler()
    return o


def sphere(name, loc, r, m, c, scale=(1, 1, 1), segs=(20, 12)):
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=segs[0], v_segments=segs[1], radius=r)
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


def slab_xy(name, outline, z0, z1, m, c):
    """Extrude a closed (x, y) outline along Z."""
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    a = [bm.verts.new((x, y, z0)) for x, y in outline]
    b = [bm.verts.new((x, y, z1)) for x, y in outline]
    n = len(outline)
    bm.faces.new(list(reversed(a))); bm.faces.new(b)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((a[i], a[j], b[j], b[i]))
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
    """Assign material m to faces whose (local) normal passes test(n)."""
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


def empty(name, loc, c):
    e = bpy.data.objects.new(name, None)
    e.location = loc
    c.objects.link(e)
    return e


def join(name, parts, origin):
    """Join parts (applying their transforms and modifiers) into one object with its origin at `origin`."""
    bpy.ops.object.select_all(action="DESELECT")
    for p in parts:
        p.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.convert(target="MESH")
    bpy.ops.object.parent_clear(type="CLEAR_KEEP_TRANSFORM")
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active
    o.name = o.data.name = name
    off = Vector(origin)
    for v in o.data.vertices:
        v.co -= off
    o.location = off
    return o


# ================================================================= labelled art
FACE_S = lambda n: n.y < -0.9      # faces looking south (on a north wall)
FACE_N = lambda n: n.y > 0.9       # on a south wall
FACE_E = lambda n: n.x > 0.9       # on a west wall
FACE_W = lambda n: n.x < -0.9      # on an east wall, or a facade across the street
FACE_UP = lambda n: n.z > 0.9


def art(name, cell, mn, mx, c, face, frame=None, rot=0, art_mat=None):
    """A box whose `face` (test on its normal) carries the atlas cell `cell`."""
    if cell not in ATLAS:
        raise KeyError(f"atlas has no cell {cell!r}; run scripts/build-atlas.mjs")
    o = box(name, mn, mx, frame or M["ebony"], c)
    o["atlas"] = cell
    o["atlas_rot"] = rot
    face_material(o, art_mat or M["art"], face)
    return o


def framed(name, cell, c, wall, a0, a1, z0, z1, border=0.045, depth=0.035):
    """A picture on a wall: wall is 'N', 'S', 'W' or 'E'; a0..a1 run along the wall."""
    W, D, S = ROOM["W"], ROOM["D"], ROOM["S"]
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


# ================================================================= furnishings
def turned_leg(name, base, h, m, c, fat=1.0):
    p = [(0, 0), (0.022, 0), (0.02, 0.04), (0.03, 0.1), (0.017, 0.16), (0.017, h * 0.55),
         (0.032 * fat, h * 0.66), (0.018, h * 0.78), (0.026, h * 0.9), (0.02, h), (0, h)]
    return lathe(name, p, base, m, c, 16)


def side_chair(name, loc, rot, c, cushion=None):
    """A balloon-back side chair. Splayed legs meet the seat rail at its corners and are tied by stretchers."""
    cushion = cushion or M["fleur"]
    e = empty(name, loc, c)
    parts = [soft(box(f"{name}_Seat", (-0.24, -0.24, 0.42), (0.24, 0.22, 0.52), cushion, c, 0.04, 2)),
             box(f"{name}_Rail", (-0.23, -0.23, 0.34), (0.23, 0.21, 0.43), M["ebony"], c, 0.01)]
    back = sphere(f"{name}_Back", (0, 0.205, 0.86), 0.24, cushion, c, (0.95, 0.12, 1.25))
    rim = lathe(f"{name}_BackRim", [(0.23, -0.01), (0.25, -0.01), (0.25, 0.01), (0.23, 0.01)], (0, 0.205, 0.86), M["ebony"], c, 32,
                rot=(math.pi / 2, 0, 0))
    rim.scale = (0.98, 1.3, 1.0)
    parts += [back, rim]
    for s in (-1, 1):   # back posts run from the rail up into the rim
        parts.append(box(f"{name}_Post_{s}", (0.2 * s - 0.018, 0.185, 0.36), (0.2 * s + 0.018, 0.225, 0.64), M["ebony"], c))
    feet = []
    for i, (x, y) in enumerate([(-0.2, -0.2), (0.2, -0.2), (-0.2, 0.19), (0.2, 0.19)]):
        top = (x, y, 0.35)
        foot = (x * 1.14, y * 1.14, 0.0)
        parts.append(turned_rod(f"{name}_Leg_{i}", foot, top, M["ebony"], c))
        feet.append(Vector(foot) * 0.75 + Vector(top) * 0.25)
    for i, (a, b) in enumerate([(0, 1), (2, 3), (0, 2), (1, 3)]):
        parts.append(rod(f"{name}_Stretcher_{i}", feet[a], feet[b], 0.008, M["ebony"], c))
    for p in parts: p.parent = e
    e.rotation_euler = (0, 0, math.radians(rot))
    return e


def flame_tongue(name, base, h, r, c, segs=10):
    """A small round flame (candle, oil lamp, gas jet): animated by the viewer like the fire,
    scaled to its own size (o["flame_base"], o["flame_h"] tell the bake where it stands)."""
    x, y, z = base
    prof = [(0, 0), (r * 0.55, h * 0.06), (r, h * 0.28), (r * 0.8, h * 0.6), (r * 0.35, h * 0.86), (0, h)]
    o = lathe(name, prof, (x, y, z), M["flame"], c, segs)
    o["flame_base"] = z
    o["flame_h"] = h
    return o


def floor_lamp(name, loc, c, power=60):
    """A late-Victorian brass piano lamp: a tripod of scrolled legs, a turned column, an oil font,
    a glass chimney with its flame, and a wide fringed shade on a wire carrier."""
    x, y, z = loc
    P = []
    for k in range(3):
        a = k * 2 * math.pi / 3 + 0.3
        foot = (x + 0.21 * math.cos(a), y + 0.21 * math.sin(a), z + 0.02)
        rod(f"{name}_Leg_{k}", (x + 0.03 * math.cos(a), y + 0.03 * math.sin(a), z + 0.16), foot, 0.014, M["brass"], c, 0.01)
        sphere(f"{name}_Foot_{k}", foot, 0.025, M["brass"], c)
    lathe(f"{name}_Column", [(0, 0.12), (0.035, 0.12), (0.05, 0.2), (0.02, 0.3), (0.016, 0.9), (0.03, 0.98), (0.018, 1.06),
                             (0.022, 1.18), (0.04, 1.22), (0, 1.22)], (x, y, z), M["brass"], c, 16)
    lathe(f"{name}_Font", [(0, 1.22), (0.06, 1.23), (0.095, 1.29), (0.08, 1.35), (0.03, 1.37), (0, 1.37)], (x, y, z), M["brass"], c, 20)
    cyl(f"{name}_Burner", (x, y, z + 1.37), 0.032, 0.04, M["brass"], c, 14)
    lathe(f"{name}_Chimney", [(0.022, 1.41), (0.03, 1.45), (0.03, 1.5), (0.017, 1.56), (0.015, 1.68), (0.0145, 1.68)], (x, y, z), M["glass"], c, 14)
    flame_tongue(f"{name}_Flame", (x, y, z + 1.415), 0.055, 0.011, c)
    lathe(f"{name}_Shade", [(0.34, 1.47), (0.33, 1.5), (0.24, 1.62), (0.14, 1.72), (0.12, 1.73)], (x, y, z), M["shade"], c, 32)
    lathe(f"{name}_Fringe", [(0.345, 1.4), (0.35, 1.4), (0.345, 1.475), (0.338, 1.475)], (x, y, z), M["fringe"], c, 32)
    for k in range(3):
        a = k * 2 * math.pi / 3
        rod(f"{name}_Carrier_{k}", (x + 0.035 * math.cos(a), y + 0.035 * math.sin(a), z + 1.42), (x + 0.13 * math.cos(a), y + 0.13 * math.sin(a), z + 1.72), 0.004, M["brass"], c)
    point_light(f"{name}_Bulb", (x, y, z + 1.45), power, 0.02)


def table_lamp(name, loc, c, power=35, scale=1.0):
    """A Victorian oil table lamp: brass foot and stem, a glass font, the burner and chimney with
    its flame, and an etched glass globe round it all."""
    x, y, z = loc
    k = scale
    lathe(f"{name}_Foot", [(0, 0), (0.08 * k, 0), (0.08 * k, 0.012 * k), (0.05 * k, 0.03 * k), (0.02 * k, 0.05 * k),
                           (0.018 * k, 0.12 * k), (0.03 * k, 0.14 * k), (0, 0.14 * k)], (x, y, z), M["brass"], c, 18)
    lathe(f"{name}_Font", [(0, 0.14 * k), (0.05 * k, 0.145 * k), (0.075 * k, 0.19 * k), (0.06 * k, 0.24 * k), (0.02 * k, 0.255 * k), (0, 0.255 * k)],
          (x, y, z), M["glass"], c, 18)
    cyl(f"{name}_Burner", (x, y, z + 0.255 * k), 0.026 * k, 0.03 * k, M["brass"], c, 12)
    flame_tongue(f"{name}_Flame", (x, y, z + 0.29 * k), 0.045 * k, 0.009 * k, c)
    lathe(f"{name}_Chimney", [(0.02 * k, 0.285 * k), (0.026 * k, 0.32 * k), (0.016 * k, 0.37 * k), (0.014 * k, 0.45 * k), (0.0135 * k, 0.45 * k)], (x, y, z), M["glass"], c, 12)
    lathe(f"{name}_Globe", [(0.03 * k, 0.27 * k), (0.1 * k, 0.29 * k), (0.125 * k, 0.33 * k), (0.11 * k, 0.39 * k), (0.045 * k, 0.42 * k), (0.042 * k, 0.42 * k)],
          (x, y, z), M["shade"], c, 24)
    point_light(f"{name}_Bulb", (x, y, z + 0.31 * k), power, 0.02)


def hurricane_candle(name, loc, c, power=12):
    """A candle under a glass hurricane shade, as stood on writing desks: a brass dish and socket,
    the candle, and a tall bellied glass chimney round the flame (drawn by its rim)."""
    x, y, z = loc
    lathe(f"{name}_Dish", [(0, 0), (0.075, 0), (0.08, 0.012), (0.07, 0.016), (0.03, 0.02), (0.026, 0.05), (0.034, 0.056), (0, 0.056)], (x, y, z), M["brass"], c, 20)
    cyl(f"{name}_Candle", (x, y, z + 0.056), 0.012, 0.11, M["china"], c, 12)
    cyl(f"{name}_Wick", (x, y, z + 0.166), 0.0015, 0.008, M["soot"], c, 6)
    flame_tongue(f"{name}_Flame", (x, y, z + 0.169), 0.034, 0.0075, c)
    lathe(f"{name}_Shade", [(0.05, 0.018), (0.056, 0.05), (0.068, 0.12), (0.06, 0.19), (0.042, 0.25), (0.04, 0.29), (0.039, 0.29)], (x, y, z), M["glass"], c, 24)
    point_light(f"{name}_Light", (x, y, z + 0.19), power, 0.012, (1.0, 0.72, 0.4))


SKULL_SCAN = os.path.join(ROOT, "art", "source", "scattering_skull", "ScatteringSkull.glb")
_skull_mesh = None


def _skull_scan_mesh():
    """The scanned skull (Khronos glTF sample "ScatteringSkull", Vladimir Petkovic, CC0), read once,
    cut down from 189k triangles to a few thousand, faced -Y, its base on z = 0, 13 cm across."""
    global _skull_mesh
    if _skull_mesh is not None:
        return _skull_mesh
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=SKULL_SCAN)
    new = [o for o in bpy.data.objects if o not in before]
    src = next(o for o in new if o.type == "MESH")
    bpy.ops.object.select_all(action="DESELECT")
    src.select_set(True); bpy.context.view_layer.objects.active = src
    bpy.ops.object.parent_clear(type="CLEAR_KEEP_TRANSFORM")
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    dec = src.modifiers.new("cut", "DECIMATE"); dec.ratio = 6500 / max(1, len(src.data.polygons))
    bpy.ops.object.modifier_apply(modifier=dec.name)
    me = src.data
    vs = [v.co.copy() for v in me.vertices]
    lo = Vector((min(v.x for v in vs), min(v.y for v in vs), min(v.z for v in vs)))
    hi = Vector((max(v.x for v in vs), max(v.y for v in vs), max(v.z for v in vs)))
    ctr = (lo + hi) / 2
    # which end is the face: the teeth and jaw sit low and forward, the vault high and back
    low = [v for v in vs if v.z < lo.z + 0.25 * (hi.z - lo.z)]
    fy = sum(v.y for v in low) / len(low) - ctr.y
    fx = sum(v.x for v in low) / len(low) - ctr.x
    # turn her so the face looks -Y (the long axis is whichever of x, y the face lies along)
    if abs(fx) > abs(fy):
        turn = math.pi / 2 if fx > 0 else -math.pi / 2     # +x face -> -y
    else:
        turn = 0.0 if fy < 0 else math.pi
    width = (hi.y - lo.y) if abs(fx) > abs(fy) else (hi.x - lo.x)
    k = 0.13 / width
    R = Matrix.Rotation(turn, 4, "Z")
    for v in me.vertices:
        v.co = (R @ ((v.co - Vector((ctr.x, ctr.y, lo.z))) * k).to_4d()).to_3d()
    me.materials.clear(); me.materials.append(M["bone"])
    for p_ in me.polygons: p_.use_smooth = True
    me.name = "SkullScan"
    for o in new:
        bpy.data.objects.remove(o, do_unlink=True)
    _skull_mesh = me
    return me


def skull(name, loc, rot, c):
    """A human skull from the scan, if it is there; otherwise the sculpted one below."""
    if not os.path.exists(SKULL_SCAN):
        return skull_sculpted(name, loc, rot, c)
    me = _skull_scan_mesh().copy()
    me.name = name
    o = bpy.data.objects.new(name, me)
    c.objects.link(o)
    o.location = Vector(loc)
    o.rotation_euler = rot
    return o


def skull_sculpted(name, loc, rot, c):
    """A human skull, a little under life size, facing -Y, sculpted from metaballs so the cranium,
    brow, cheekbones and upper jaw flow into one another, with the orbits, nasal aperture and
    temporal hollows carved out by negative balls; then a separate jaw and two rows of teeth."""
    mb = bpy.data.metaballs.new(f"{name}_mb")
    mb.resolution = 0.003
    mb.render_resolution = 0.003
    mb.threshold = 0.6
    def ell(co, half, r=None, neg=False, stiff=2.0):
        # half: the half-extents wanted; a metaball's surface sits at ~0.57 x radius x size
        m = max(half)
        e = mb.elements.new(type="ELLIPSOID")
        e.co = co; e.radius = m / 0.57
        e.size_x, e.size_y, e.size_z = (h / m for h in half)
        e.use_negative = neg; e.stiffness = stiff
        return e
    # proportions of a real skull, a little under life: 13 cm wide, 17 long, 12 high in the vault
    ell((0, 0.022, 0.088), (0.064, 0.084, 0.058))                # the vault
    ell((0, -0.03, 0.078), (0.056, 0.04, 0.045))                 # the forehead, rounding forward
    ell((0, -0.056, 0.07), (0.05, 0.014, 0.011), stiff=3.0)      # the brow ridge over the orbits
    ell((0, -0.046, 0.046), (0.046, 0.03, 0.03))                 # the face
    for sx in (-1, 1):
        ell((0.044 * sx, -0.048, 0.044), (0.015, 0.018, 0.012))  # cheekbones
        ell((0.054 * sx, -0.018, 0.044), (0.007, 0.022, 0.007))  # zygomatic arches, close to the head
    ell((0, -0.062, 0.022), (0.028, 0.02, 0.015))                # the upper jaw
    # the mandible: chin, body, angle and ramus on each side up to the hinge
    ell((0, -0.07, -0.002), (0.02, 0.012, 0.012))
    for sx in (-1, 1):
        ell((0.03 * sx, -0.055, 0.0), (0.011, 0.02, 0.01))
        ell((0.042 * sx, -0.022, 0.004), (0.009, 0.016, 0.011))
        ell((0.046 * sx, -0.006, 0.026), (0.007, 0.01, 0.02))
    # carved: deep orbits under the brow, the nasal aperture, the temples, and the mouth
    for sx in (-1, 1):
        ell((0.025 * sx, -0.074, 0.056), (0.021, 0.032, 0.02), neg=True, stiff=4.5)
        ell((0.064 * sx, 0.0, 0.068), (0.008, 0.026, 0.018), neg=True)
    ell((0, -0.077, 0.033), (0.011, 0.03, 0.016), neg=True, stiff=4.5)
    ell((0, -0.07, 0.011), (0.022, 0.02, 0.005), neg=True, stiff=3.0)
    ob = bpy.data.objects.new(f"{name}_Cranium", mb)
    c.objects.link(ob)
    bpy.context.view_layer.update()
    bpy.ops.object.select_all(action="DESELECT")
    ob.select_set(True); bpy.context.view_layer.objects.active = ob
    bpy.ops.object.convert(target="MESH")
    cr = bpy.context.view_layer.objects.active
    cr.data.materials.clear(); cr.data.materials.append(M["bone"])
    for p_ in cr.data.polygons: p_.use_smooth = True
    P = [cr]
    for sx in (-1, 1):   # the dark inside of each orbit, set well back in the socket
        P.append(sphere(f"{name}_OrbitDark_{sx}", (0.025 * sx, -0.05, 0.056), 0.016, M["ebony"], c, (1.0, 0.45, 0.85)))
    P.append(sphere(f"{name}_NoseDark", (0, -0.054, 0.034), 0.009, M["ebony"], c, (1.0, 0.7, 1.5)))
    for k in range(8):                                     # upper teeth along the front of the jaw
        a = (k - 3.5) / 3.5
        tx, ty = a * 0.02, -0.078 + 0.012 * a * a
        P.append(box(f"{name}_ToothU_{k}", (tx - 0.0022, ty - 0.002, 0.011), (tx + 0.0022, ty + 0.004, 0.02), M["paper"], c))
    for k in range(8):
        a = (k - 3.5) / 3.5
        tx, ty = a * 0.018, -0.075 + 0.012 * a * a
        P.append(box(f"{name}_ToothL_{k}", (tx - 0.002, ty - 0.002, 0.002), (tx + 0.002, ty + 0.004, 0.0105), M["paper"], c))
    o = join(name, P, (0, 0, 0))
    o.location = Vector(loc)
    o.rotation_euler = rot
    return o


def hand(name, side, c):
    """A pale hand with its shirt cuff and coat sleeve, built for first-person use: palm centred at the
    origin, fingers along +Y, back of the hand +Z, the sleeve running back along -Y. side: 'L' or 'R'."""
    sx = -1 if side == "L" else 1
    P = [sphere(f"{name}_Palm", (0, 0, 0), 0.042, M["skin"], c, (1.0, 1.25, 0.42), segs=(18, 12))]
    for k, (fx, ln) in enumerate([(-0.027, 0.055), (-0.009, 0.064), (0.009, 0.06), (0.026, 0.048)]):
        fx *= sx
        k1 = Vector((fx, 0.045, 0.004))
        k2 = k1 + Vector((0, ln * 0.55, -0.012))
        tip = k2 + Vector((0, ln * 0.42, -0.02))
        P.append(rod(f"{name}_F{k}a", k1, k2, 0.0085, M["skin"], c, 0.0078, 8))
        P.append(rod(f"{name}_F{k}b", k2, tip, 0.0078, M["skin"], c, 0.0062, 8))
        P.append(sphere(f"{name}_F{k}tip", tuple(tip), 0.0062, M["skin"], c, segs=(8, 6)))
    t0 = Vector((0.036 * sx, 0.0, -0.008))
    t1 = t0 + Vector((0.02 * sx, 0.035, -0.008))
    t2 = t1 + Vector((0.006 * sx, 0.03, -0.006))
    P.append(rod(f"{name}_Thumb_a", t0, t1, 0.011, M["skin"], c, 0.009, 8))
    P.append(rod(f"{name}_Thumb_b", t1, t2, 0.009, M["skin"], c, 0.007, 8))
    P.append(rod(f"{name}_Wrist", (0, -0.03, 0), (0, -0.075, -0.002), 0.03, M["skin"], c, 0.032))
    P.append(rod(f"{name}_Cuff", (0, -0.07, -0.002), (0, -0.11, -0.004), 0.04, M["scarf_light"], c, 0.041, 16))
    P.append(rod(f"{name}_Sleeve", (0, -0.105, -0.004), (0, -0.5, -0.02), 0.052, M["coat"], c, 0.06, 16))
    o = join(name, P, (0, 0, 0))
    return o


def point_light(name, loc, power, radius=0.08, color=(1.0, 0.8, 0.55)):
    L = bpy.data.lights.new(name, "POINT"); L.energy = power; L.color = color; L.shadow_soft_size = radius
    lo = bpy.data.objects.new(name, L); lo.location = loc
    C["10_Lighting"].objects.link(lo)
    return lo


def sun_light(name, toward, energy, angle_deg=0.6, color=(0.9, 0.93, 1.0)):
    """A sun (or the moon) shining along `toward`."""
    L = bpy.data.lights.new(name, "SUN"); L.energy = energy; L.angle = math.radians(angle_deg); L.color = color
    o = bpy.data.objects.new(name, L)
    o.rotation_euler = Vector(toward).normalized().to_track_quat("-Z", "Y").to_euler()
    C["10_Lighting"].objects.link(o)
    return o


def area_light(name, loc, toward, energy, size, size_y):
    L = bpy.data.lights.new(name, "AREA"); L.energy = energy; L.shape = "RECTANGLE"
    L.size, L.size_y = size, size_y
    o = bpy.data.objects.new(name, L); o.location = loc
    o.rotation_euler = Vector(toward).normalized().to_track_quat("-Z", "Z" if abs(Vector(toward).z) < 0.9 else "Y").to_euler()
    C["10_Lighting"].objects.link(o)
    return o


def world_light(strength):
    world = bpy.data.worlds.new("World"); world.use_nodes = True
    world.node_tree.nodes["Background"].inputs["Color"].default_value = (1, 1, 1, 1)
    world.node_tree.nodes["Background"].inputs["Strength"].default_value = strength
    scene.world = world


def curtain_x(name, y0, y1, ztop, x, m, c, folds=7, amp=0.06):
    """Curtain hung along Y on an east wall at x, falling into the room (-x)."""
    nu, nv = 48, 30
    me = bpy.data.meshes.new(name); bm = bmesh.new()
    grid = []
    for j in range(nv + 1):
        z = ztop * j / nv
        row = []
        for i in range(nu + 1):
            u = i / nu
            gather = 0.75 + 0.25 * (j / nv)
            yy = y0 + (y1 - y0) * u * gather + (1 - gather) * 0.1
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


def curtain_y(name, x0, x1, ztop, y, m, c, folds=5, amp=0.05):
    """Curtain hung along X on a south wall at y, falling into the room (+y)."""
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
    for p in me.polygons: p.use_smooth = True
    o = new_obj(name, me, c, m)
    sm = o.modifiers.new("Solid", "SOLIDIFY"); sm.thickness = 0.03
    return o


# ================================================================= the violin
def _spline(pts, n):
    """Catmull-Rom through pts (open), n samples per span."""
    out = []
    P = [pts[0]] + pts + [pts[-1]]
    for i in range(1, len(P) - 2):
        p0, p1, p2, p3 = (Vector(P[k]) for k in (i - 1, i, i + 1, i + 2))
        for s in range(n):
            t = s / n
            out.append(0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (-p0 + 3 * p1 - 3 * p2 + p3) * t ** 3))
    out.append(Vector(pts[-1]))
    return out


def violin_outline():
    """Half-outline of a full-size violin body (x = half width, y along the 356 mm length), closed."""
    half = [(0.0, 0.0), (0.06, 0.004), (0.095, 0.03), (0.104, 0.08), (0.098, 0.125), (0.082, 0.152),
            (0.07, 0.155),                       # lower corner
            (0.058, 0.175), (0.056, 0.2), (0.06, 0.222),
            (0.068, 0.226),                      # upper corner
            (0.08, 0.245), (0.084, 0.28), (0.072, 0.322), (0.04, 0.35), (0.0, 0.356)]
    right = [Vector((x, y, 0)) for x, y in [(p.x, p.y) for p in _spline(half, 6)]]
    left = [Vector((-v.x, v.y, 0)) for v in reversed(right[1:-1])]
    return right + left


def violin(name, loc, rot, c):
    """A violin made the way they are made: arched front and back on ribs, purfling-thin edges,
    f-holes, bridge, tailpiece, chinrest, fingerboard, pegbox with four pegs, and a carved scroll.
    Built along +Y (scroll at +Y), front facing +Z; then placed at loc with rotation rot."""
    parts = []
    outline = violin_outline()
    RIB = 0.032
    me = bpy.data.meshes.new(f"{name}_Body"); bm = bmesh.new()
    # rings: (scale of the outline, z) — the back arches down, the ribs stand up, the front arches over
    rings_spec = [(0.0, -0.016), (0.35, -0.0145), (0.62, -0.011), (0.82, -0.006), (0.95, -0.002), (1.0, 0.0),
                  (1.0, RIB), (0.95, RIB + 0.002), (0.82, RIB + 0.007), (0.62, RIB + 0.013), (0.35, RIB + 0.016), (0.0, RIB + 0.017)]
    centre = Vector((0, 0.178, 0))
    rings = []
    for s, z in rings_spec:
        if s == 0.0:
            rings.append([bm.verts.new((centre.x, centre.y, z))])
        else:
            rings.append([bm.verts.new((centre.x + (p.x - centre.x) * s, centre.y + (p.y - centre.y) * s, z)) for p in outline])
    for r0, r1 in zip(rings, rings[1:]):
        if len(r0) == 1:
            for i in range(len(r1)):
                bm.faces.new((r0[0], r1[(i + 1) % len(r1)], r1[i]))
        elif len(r1) == 1:
            for i in range(len(r0)):
                bm.faces.new((r0[i], r0[(i + 1) % len(r0)], r1[0]))
        else:
            for i in range(len(r0)):
                j = (i + 1) % len(r0)
                bm.faces.new((r0[i], r0[j], r1[j], r1[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me); bm.free()
    for p in me.polygons: p.use_smooth = True
    body = new_obj(f"{name}_Body", me, c, [M["maple"], M["spruce"]])
    for p in body.data.polygons:         # the front is spruce
        if p.center.z > RIB * 0.9:
            p.material_index = 1
    parts.append(body)
    top = lambda x, y: RIB + 0.017 * max(0.0, 1 - ((x / 0.1) ** 2 + ((y - 0.178) / 0.19) ** 2)) + 0.001
    # f-holes: two long S strokes with a nick, sunk in the front either side of the bridge
    for sx in (-1, 1):
        pts = [Vector((sx * (0.036 + 0.01 * math.sin(t * math.pi * 1.6 - 0.4)), 0.15 + t * 0.075, 0)) for t in [k / 10 for k in range(11)]]
        for k in range(10):
            a, b = pts[k], pts[k + 1]
            a.z = top(a.x, a.y); b.z = top(b.x, b.y)
            parts.append(rod(f"{name}_FHole_{sx}_{k}", a, b, 0.0022 + 0.0015 * math.sin(k / 9 * math.pi), M["soot"], c, segs=6))
        for yy in (0.15, 0.225):
            parts.append(sphere(f"{name}_FEye_{sx}_{yy}", (pts[0 if yy < 0.2 else -1].x, yy, top(pts[0].x, yy)), 0.0045, M["soot"], c, segs=(8, 6)))
    # neck, fingerboard, pegbox, scroll
    ny0, ny1 = 0.352, 0.482
    parts.append(slab_xy(f"{name}_Neck", [(-0.0105, ny0), (0.0105, ny0), (0.0125, ny1), (-0.0125, ny1)][::-1], RIB - 0.006, RIB + 0.01, M["maple"], c))
    fb = [(-0.0105, ny1 + 0.002), (0.0105, ny1 + 0.002), (0.021, 0.21), (-0.021, 0.21)]
    parts.append(slab_xy(f"{name}_Fingerboard", fb, RIB + 0.012, RIB + 0.02, M["ebony"], c))
    parts.append(box(f"{name}_Nut", (-0.0115, ny1 - 0.002, RIB + 0.01), (0.0115, ny1 + 0.002, RIB + 0.024), M["ebony"], c))
    parts.append(box(f"{name}_Pegbox", (-0.011, ny1, RIB - 0.012), (0.011, ny1 + 0.072, RIB + 0.014), M["maple"], c, 0.003))
    parts.append(box(f"{name}_PegboxHollow", (-0.0065, ny1 + 0.008, RIB + 0.004), (0.0065, ny1 + 0.064, RIB + 0.0145), M["soot"], c))
    for k in range(4):                    # pegs, alternating sides
        sx = -1 if k % 2 == 0 else 1
        y = ny1 + 0.014 + k * 0.014
        parts.append(rod(f"{name}_Peg_{k}", (0, y, RIB), (sx * 0.034, y, RIB + 0.002), 0.0035, M["ebony"], c, 0.0045, 8))
        parts.append(sphere(f"{name}_PegHead_{k}", (sx * 0.036, y, RIB + 0.002), 0.008, M["ebony"], c, (0.35, 1.0, 1.0), segs=(10, 8)))
    sy, sz = ny1 + 0.082, RIB + 0.0
    for sxn in (-1, 1):                   # the scroll: a volute winding in on each cheek
        for k in range(26):
            t = k / 25
            ang = t * 2.4 * math.pi
            rr = 0.016 * (1 - 0.72 * t)
            p = Vector((sxn * (0.0105 - 0.004 * t), sy + rr * math.sin(ang), sz + rr * math.cos(ang)))
            parts.append(sphere(f"{name}_Scroll_{sxn}_{k}", p, 0.0055 * (1 - 0.5 * t), M["maple"], c, segs=(8, 6)))
    parts.append(sphere(f"{name}_ScrollEye", (0, sy, sz), 0.006, M["maple"], c, (1.8, 1, 1), segs=(10, 8)))
    # bridge, tailpiece, saddle, end button, chinrest
    by = 0.19
    parts.append(slab_xz(f"{name}_Bridge", [(-0.021, 0), (0.021, 0), (0.017, 0.032), (-0.017, 0.032)], by - 0.002, by + 0.002, M["paper"], c))
    bpy.data.objects[f"{name}_Bridge"].location.z = top(0, by)
    parts.append(slab_xy(f"{name}_Tailpiece", [(-0.0085, 0.015), (0.0085, 0.015), (0.021, 0.098), (-0.021, 0.098)], RIB + 0.017, RIB + 0.024, M["ebony"], c))
    parts.append(box(f"{name}_Saddle", (-0.012, 0.0, RIB - 0.004), (0.012, 0.008, RIB + 0.012), M["ebony"], c))
    parts.append(sphere(f"{name}_EndButton", (0, -0.004, RIB * 0.5), 0.006, M["ebony"], c, segs=(10, 8)))
    parts.append(sphere(f"{name}_Chinrest", (-0.045, 0.03, RIB + 0.018), 0.035, M["ebony"], c, (1.0, 0.75, 0.22), segs=(16, 8)))
    # strings: tailpiece over the bridge to the nut
    for k in range(4):
        x0, x1 = -0.0075 + k * 0.005, -0.0081 + k * 0.0054
        parts.append(rod(f"{name}_String_{k}", (x0 * 1.4, 0.09, RIB + 0.025), (x1 * 1.3, by, top(0, by) + 0.033), 0.0006, M["bone"], c, segs=4))
        parts.append(rod(f"{name}_StringB_{k}", (x1 * 1.3, by, top(0, by) + 0.033), (x0, ny1, RIB + 0.025), 0.0006, M["bone"], c, segs=4))
    o = join(name, parts, Vector((0, 0.2, 0)))
    o.location = Vector(loc)
    o.rotation_euler = rot
    return o


def violin_bow(name, p0, p1, c):
    """A bow from frog (p0) to tip (p1): a slightly cambered stick, ribbon of hair, ebony frog, ivory tip."""
    p0, p1 = Vector(p0), Vector(p1)
    d = p1 - p0
    up = Vector((0, 0, 1))
    side = d.cross(up).normalized()
    parts = []
    n = 10
    prev = None
    for k in range(n + 1):
        t = k / n
        p = p0 + d * t + up * (0.006 * math.sin(math.pi * t) + 0.012)        # camber toward the hair
        if prev is not None:
            parts.append(rod(f"{name}_Stick_{k}", prev, p, 0.0042 - 0.0018 * t, M["walnut"], c, segs=8))
        prev = p
    parts.append(rod(f"{name}_Hair", p0 + up * 0.002, p1 + up * 0.009, 0.0035, M["horsehair"], c, segs=4))
    fr = p0 + d.normalized() * 0.025
    parts.append(box(f"{name}_Frog", (-0.006, -0.025, -0.008), (0.006, 0.025, 0.008), M["ebony"], c))
    bpy.data.objects[f"{name}_Frog"].location = fr + up * 0.006
    bpy.data.objects[f"{name}_Frog"].rotation_euler = d.to_track_quat("Y", "Z").to_euler()
    parts.append(sphere(f"{name}_Eye", fr + up * 0.006 + side * 0.007, 0.0028, M["bone"], c, segs=(8, 6)))
    parts.append(sphere(f"{name}_Tip", p1 + up * 0.012, 0.006, M["bone"], c, (1.0, 1.0, 1.6), segs=(8, 6)))
    return join(name, parts, p0)


# ================================================================= Gorey people (exported whole, unbaked)
def person(name, kind, loc, facing_deg=0.0, hat="bowler", umbrella=None, scarf=True, h=1.8):
    """A tall, narrow figure: long fur-trimmed coat to the shins, a long striped scarf, a pale egg of a
    face with dot eyes and a long nose, a hat, and thin legs in pointed boots. kinds: gent, lady,
    constable. Built facing -Y (toward the viewer) with feet at the origin, then joined into one mesh."""
    c = C["People"]
    P = []
    k = h / 1.8
    if kind == "lady":
        P.append(lathe(f"{name}_Skirt", [(0, 0.0), (0.34, 0.0), (0.33, 0.06), (0.27, 0.45), (0.2, 0.8), (0.13, 1.0), (0, 1.0)], (0, 0, 0), M["dress"], c, 20))
        P.append(sphere(f"{name}_Bustle", (0, 0.12, 0.85 * k), 0.16, M["dress"], c, (1.0, 1.0, 0.8)))
        P.append(lathe(f"{name}_Bodice", [(0.13, 1.0 * k), (0.11, 1.12 * k), (0.15, 1.3 * k), (0.12, 1.4 * k), (0, 1.42 * k)], (0, 0, 0), M["coat"], c, 16))
        for sx in (-1, 1):
            P.append(sphere(f"{name}_Sleeve_{sx}", (0.15 * sx, 0, 1.33 * k), 0.07, M["coat"], c, (1, 1, 1.3)))
            P.append(rod(f"{name}_Arm_{sx}", (0.17 * sx, 0, 1.28 * k), (0.12 * sx, -0.06, 1.0 * k), 0.03, M["coat"], c))
        P.append(sphere(f"{name}_Muff", (0, -0.1, 1.0 * k), 0.08, M["fur"], c, (1.4, 0.9, 0.9)))
    else:
        # boots and thin legs below a long coat
        for sx in (-1, 1):
            P.append(rod(f"{name}_Leg_{sx}", (0.06 * sx, 0, 0.04), (0.06 * sx, 0, 0.5 * k), 0.022, M["coat"], c))
            P.append(sphere(f"{name}_Boot_{sx}", (0.06 * sx, -0.05, 0.03), 0.04, M["coat"], c, (0.8, 1.8, 0.7)))
        hem = 0.42 * k
        coat = [(0, hem), (0.27, hem), (0.26, hem + 0.06), (0.2, 0.9 * k), (0.17, 1.12 * k), (0.2, 1.34 * k), (0.12, 1.46 * k), (0, 1.48 * k)]
        P.append(lathe(f"{name}_Coat", coat, (0, 0, 0), M["coat"], c, 18))
        P.append(lathe(f"{name}_FurHem", [(0.27, hem - 0.02), (0.3, hem + 0.02), (0.28, hem + 0.09), (0.25, hem + 0.06)], (0, 0, 0), M["fur"], c, 18))
        P.append(lathe(f"{name}_Collar", [(0.14, 1.36 * k), (0.25, 1.38 * k), (0.23, 1.47 * k), (0.12, 1.5 * k)], (0, 0, 0), M["fur"], c, 18))
        for sx in (-1, 1):
            P.append(rod(f"{name}_Arm_{sx}", (0.19 * sx, 0, 1.36 * k), (0.21 * sx, -0.03, 0.92 * k), 0.05, M["coat"], c, 0.045))
            P.append(sphere(f"{name}_Cuff_{sx}", (0.21 * sx, -0.03, 0.92 * k), 0.06, M["fur"], c, (1, 1, 0.7)))
        if kind == "constable":
            for j in range(4):
                P.append(sphere(f"{name}_Button_{j}", (0, -0.2, (1.25 - j * 0.12) * k), 0.012, M["skin"], c, segs=(8, 6)))
    # the face: a pale egg, dot eyes, a long nose
    hz = (1.62 if kind != "lady" else 1.56) * k
    P.append(sphere(f"{name}_Head", (0, 0, hz), 0.105, M["skin"], c, (0.85, 0.9, 1.18)))
    P.append(rod(f"{name}_Nose", (0, -0.08, hz + 0.01), (0, -0.13, hz - 0.015), 0.016, M["skin"], c, 0.004, 8))
    for sx in (-1, 1):
        P.append(sphere(f"{name}_Eye_{sx}", (0.03 * sx, -0.083, hz + 0.03), 0.009, M["coat"], c, segs=(8, 6)))
    if kind == "gent" and hat != "top":
        P.append(sphere(f"{name}_Beard", (0, -0.03, hz - 0.07), 0.08, M["coat"], c, (0.95, 0.8, 0.9)))
    if scarf and kind != "constable":
        # a long scarf in broad stripes, one end over the shoulder and down the back, one down the front
        for side, y in ((-1, -0.17), (1, 0.15)):
            for j in range(7):
                z = (1.42 - j * 0.1) * k
                P.append(box(f"{name}_Scarf_{side}_{j}", (0.03 * side - 0.05, y - 0.02, z - 0.1), (0.03 * side + 0.05, y + 0.02, z),
                             M["scarf_dark"] if j % 2 else M["scarf_light"], c))
        P.append(lathe(f"{name}_ScarfWrap", [(0.08, 1.44 * k), (0.12, 1.45 * k), (0.12, 1.52 * k), (0.08, 1.53 * k)], (0, 0, 0), M["scarf_light"], c, 14))
    # hats
    top = hz + 0.1
    if kind == "constable":
        P.append(lathe(f"{name}_Helmet", [(0, top - 0.03), (0.15, top - 0.03), (0.12, top + 0.02), (0.11, top + 0.14), (0.06, top + 0.22), (0, top + 0.24)], (0, 0, 0), M["coat"], c, 16))
        P.append(sphere(f"{name}_HelmetBoss", (0, 0, top + 0.25), 0.02, M["skin"], c, segs=(8, 6)))
    elif kind == "lady":
        P.append(lathe(f"{name}_Bonnet", [(0, top - 0.05), (0.17, top - 0.05), (0.16, top - 0.02), (0.08, top + 0.04), (0, top + 0.05)], (0, 0, 0), M["coat"], c, 16))
        P.append(rod(f"{name}_Feather", (0.05, 0.02, top + 0.03), (0.13, 0.08, top + 0.2), 0.012, M["scarf_light"], c, 0.002))
    elif hat == "top":
        P.append(cyl(f"{name}_Brim", (0, 0, top - 0.03), 0.17, 0.015, M["coat"], c, 18))
        P.append(cyl(f"{name}_Crown", (0, 0, top - 0.02), 0.1, 0.27, M["coat"], c, 16, 0.11))
    elif hat == "bowler":
        P.append(cyl(f"{name}_Brim", (0, 0, top - 0.03), 0.16, 0.012, M["coat"], c, 18))
        P.append(sphere(f"{name}_Crown", (0, 0, top + 0.0), 0.11, M["coat"], c, (1, 1, 0.78)))
    if umbrella == "open":
        P.append(rod(f"{name}_Shaft", (0.2, -0.08, 0.95 * k), (0.2, -0.08, 2.1 * k), 0.008, M["coat"], c))
        P.append(lathe(f"{name}_Canopy", [(0, 0), (0.62, 0), (0.5, 0.14), (0.25, 0.27), (0, 0.32)], (0.2, -0.08, 2.0 * k), M["coat"], c, 8))
        P.append(rod(f"{name}_Ferrule", (0.2, -0.08, 2.32 * k), (0.2, -0.08, 2.42 * k), 0.006, M["coat"], c))
    elif umbrella == "furled":
        P.append(rod(f"{name}_Furled", (0.24, -0.1, 0.0), (0.22, -0.06, 0.95 * k), 0.012, M["coat"], c, 0.035))
        P.append(rod(f"{name}_Crook", (0.22, -0.06, 0.95 * k), (0.17, -0.06, 0.99 * k), 0.012, M["coat"], c))
    o = join(name, P, (0, 0, 0))
    o.location = Vector(loc)
    o.rotation_euler = (0, 0, math.radians(facing_deg))
    o["person"] = kind
    return o


def cat(name, loc, facing_deg=0.0):
    """A Gorey cat: black, sitting tall, tail curled round its feet."""
    c = C["People"]
    P = [sphere(f"{name}_Body", (0, 0, 0.13), 0.1, M["cat"], c, (0.8, 1.0, 1.35)),
         sphere(f"{name}_Head", (0, -0.03, 0.31), 0.065, M["cat"], c, (1.0, 0.95, 0.9))]
    for sx in (-1, 1):
        P.append(rod(f"{name}_Ear_{sx}", (0.035 * sx, -0.03, 0.35), (0.05 * sx, -0.03, 0.42), 0.02, M["cat"], c, 0.002, 6))
        P.append(sphere(f"{name}_Eye_{sx}", (0.025 * sx, -0.088, 0.32), 0.012, M["skin"], c, segs=(8, 6)))
    for k in range(9):
        a0, a1 = k / 9 * math.pi * 1.2, (k + 1) / 9 * math.pi * 1.2
        p0 = (0.12 * math.cos(a0 - 1.0), 0.12 * math.sin(a0 - 1.0), 0.015)
        p1 = (0.12 * math.cos(a1 - 1.0), 0.12 * math.sin(a1 - 1.0), 0.015)
        P.append(rod(f"{name}_Tail_{k}", p0, p1, 0.016, M["cat"], c))
    o = join(name, P, (0, 0, 0))
    o.location = Vector(loc)
    o.rotation_euler = (0, 0, math.radians(facing_deg))
    o["person"] = "cat"
    return o


# ================================================================= street furniture
def gas_lamp(name, x, y, z0, c, power=130):
    """A London street gas lamp: a fluted iron post with a ladder bar, and a four-sided lantern of
    glass panes in an iron frame under a domed crown, the gas jet burning inside."""
    lathe(f"{name}_Post", [(0, 0), (0.16, 0), (0.15, 0.08), (0.1, 0.12), (0.1, 0.5), (0.065, 0.62), (0.05, 2.75), (0.075, 2.85),
                           (0.05, 2.92), (0.06, 3.0), (0, 3.02)], (x, y, z0), M["coat"], c, 14)
    box(f"{name}_Bar", (x - 0.025, y - 0.38, z0 + 2.55), (x + 0.025, y + 0.38, z0 + 2.59), M["coat"], c)
    lz = z0 + 3.02
    # the lantern: wider at the top, as they were
    cyl(f"{name}_Base", (x, y, lz), 0.11, 0.05, M["coat"], c, 4).rotation_euler = (0, 0, math.pi / 4)
    for k in range(4):
        a = math.pi / 4 + k * math.pi / 2
        rod(f"{name}_Stile_{k}", (x + 0.12 * math.cos(a), y + 0.12 * math.sin(a), lz + 0.05), (x + 0.2 * math.cos(a), y + 0.2 * math.sin(a), lz + 0.52), 0.01, M["coat"], c)
    lathe(f"{name}_Glass", [(0, 0.05), (0.11, 0.05), (0.19, 0.52), (0, 0.52)], (x, y, lz), M["glass"], c, 4).rotation_euler = (0, 0, math.pi / 4)
    lathe(f"{name}_Crown", [(0, 0), (0.24, 0), (0.22, 0.04), (0.12, 0.16), (0.05, 0.24), (0.03, 0.3), (0.045, 0.33), (0, 0.36)], (x, y, lz + 0.52), M["coat"], c, 4).rotation_euler = (0, 0, math.pi / 4)
    flame_tongue(f"{name}_Jet", (x, y, lz + 0.18), 0.09, 0.03, c)
    point_light(f"{name}_Flame", (x, y, lz + 0.26), power, 0.06, (1.0, 0.75, 0.45))


def cam(name, loc, target, vfov_deg):
    cd = bpy.data.cameras.new(name)
    cd.sensor_fit = "VERTICAL"; cd.sensor_height = 24.0
    cd.lens = 12.0 / math.tan(math.radians(vfov_deg) / 2)
    cd.clip_start = 0.05; cd.clip_end = 200
    o = bpy.data.objects.new(name, cd)
    o.location = loc
    o.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
    o["vfov_deg"] = vfov_deg
    C["11_Cameras"].objects.link(o)
    return o


# ================================================================= terraces
class Facade:
    """Maps (a, d, z) to world space for a building line: a runs along the street, d is depth into
    the buildings from the facade (negative = out toward the street), z is up.
      Facade('W', x0): facade at x = x0 facing west (-x), buildings extending east;
      Facade('N', y0): facade at y = y0 facing north (+y), buildings extending south."""
    def __init__(self, faces, line):
        self.faces, self.line = faces, line

    def p(self, a, d, z):
        return (self.line + d, a, z) if self.faces == "W" else (a, self.line - d, z)

    def box(self, name, a0, a1, d0, d1, z0, z1, m, c, bevel=0.0):
        p, q = self.p(a0, d0, z0), self.p(a1, d1, z1)
        return box(name, tuple(map(min, p, q)), tuple(map(max, p, q)), m, c, bevel)

    @property
    def face(self):
        return FACE_W if self.faces == "W" else FACE_N

    def art(self, name, cell, a0, a1, d0, d1, z0, z1, c, frame=None):
        p, q = self.p(a0, d0, z0), self.p(a1, d1, z1)
        return art(name, cell, tuple(map(min, p, q)), tuple(map(max, p, q)), c, self.face, frame=frame)


def window(F, name, a0, a1, z0, z1, c, lit=False, sill=True, head=True, panes=2):
    """A sash window flush in a facade: dark (or lit) glass, white glazing bars, a stucco sill and head."""
    F.box(f"{name}_Pane", a0, a1, -0.03, 0.01, z0, z1, M["pane_lit"] if lit else M["pane"], c)
    am = (a0 + a1) / 2
    F.box(f"{name}_BarV", am - 0.025, am + 0.025, -0.06, -0.03, z0, z1, M["sash"], c)
    for k in range(1, panes):
        zz = z0 + (z1 - z0) * k / panes
        F.box(f"{name}_BarH_{k}", a0, a1, -0.06, -0.03, zz - 0.03, zz + 0.03, M["sash"], c)
    for aa in (a0, a1 - 0.06):
        F.box(f"{name}_Jamb_{aa:.2f}", aa, aa + 0.06, -0.06, -0.02, z0, z1, M["sash"], c)
    if sill:
        F.box(f"{name}_Sill", a0 - 0.08, a1 + 0.08, -0.16, 0, z0 - 0.1, z0, M["stucco"], c)
    if head:
        F.box(f"{name}_Head", a0 - 0.12, a1 + 0.12, -0.12, 0, z1, z1 + 0.22, M["stucco"], c)


def terrace(prefix, F, a_from, n, width, z0, c, rng, lit=0.25, front=True, passage=None, skip=(), force_lit=()):
    """A row of tall London houses along a facade line, a_from onward, `n` houses `width` wide.
    front=True: stucco ground floor, balconies, doors with fanlights, area railings.
    front=False: the backs: plain brick, small windows, drainpipes and lean-to sculleries.
    passage=(house index, a0, a1, height): a covered alley through that house's ground floor.
    Returns a list of (a0, a1, top) per house."""
    out = []
    for hi in range(n):
        a0, a1 = a_from + hi * width, a_from + (hi + 1) * width
        nm = f"{prefix}_{hi}"
        top = z0 + 14.2 + (0.8 if hi % 3 == 1 else 0) - (0.5 if hi % 4 == 2 else 0) - (1.5 if not front else 0)
        out.append((a0, a1, top))
        if hi in skip:
            continue
        pas = passage if passage and passage[0] == hi else None
        g = z0 + 3.7 if front else z0 + 3.0
        if pas:
            _, p0, p1, ph = pas
            F.box(f"{nm}_BrickL", a0, p0, 0, 0.5, z0, g, M["brick"], c)
            F.box(f"{nm}_BrickR", p1, a1, 0, 0.5, z0, g, M["brick"], c)
            F.box(f"{nm}_BrickP", p0, p1, 0, 0.5, z0 + ph, g, M["brick"], c)
            F.box(f"{nm}_BrickU", a0, a1, 0, 0.5, g, top, M["brick"], c)
            F.box(f"{nm}_Lintel", p0 - 0.15, p1 + 0.15, -0.1, 0.02, z0 + ph, z0 + ph + 0.3, M["stucco"], c)
            F.box(f"{nm}_Key", (p0 + p1) / 2 - 0.12, (p0 + p1) / 2 + 0.12, -0.14, 0.0, z0 + ph - 0.05, z0 + ph + 0.36, M["stucco"], c)
        else:
            F.box(f"{nm}_Brick", a0, a1, 0, 0.5, z0, top, M["brick"], c)
        if front:
            for lo, hi_ in ([(a0, pas[1]), (pas[2], a1)] if pas else [(a0, a1)]):
                F.box(f"{nm}_Stucco_{lo:.1f}", lo, hi_, -0.012, 0, z0, g, M["stucco"], c)
            F.box(f"{nm}_Band", a0, a1, -0.14, 0, g, g + 0.22, M["stucco"], c)
        F.box(f"{nm}_Cornice", a0, a1, -0.45 if front else -0.2, 0, top - 0.35, top, M["stucco"] if front else M["brick"], c)
        F.box(f"{nm}_Parapet", a0, a1, -0.05, 0.1, top, top + 0.7, M["brick"], c)
        F.box(f"{nm}_Pilaster", a0, a0 + 0.28, -0.1, 0, z0, top - 0.35, M["stucco"] if front else M["brick"], c)
        F.box(f"{nm}_Roof", a0, a1, 0.1, 5.0, top, top + 0.1, M["slate"], c)
        cz = top + 0.7
        F.box(f"{nm}_Chimney", a0 - 0.45, a0 + 0.45, 0.6, 1.4, top, cz + 1.6, M["brick"], c)
        F.box(f"{nm}_ChimneyCap", a0 - 0.5, a0 + 0.5, 0.55, 1.45, cz + 1.6, cz + 1.72, M["stucco"], c)
        for k in range(3):
            pa = a0 - 0.28 + k * 0.28
            cyl(f"{nm}_Pot_{k}", F.p(pa, 1.0, cz + 1.72), 0.1, 0.55 + 0.1 * (k == 1) + 0.15 * rng.random(), M["slate"], c, 10, 0.075)
        cols = [a0 + 0.9, (a0 + a1) / 2, a1 - 0.9]
        floors = [(z0 + 4.5, 2.6, 1.05), (z0 + 8.0, 2.1, 0.95), (z0 + 11.1, 1.5, 0.85)] if front else \
                 [(z0 + 3.6, 1.6, 0.8), (z0 + 6.7, 1.6, 0.8), (z0 + 9.6, 1.3, 0.7)]
        for fi, (wz, hgt, wdt) in enumerate(floors):
            for ci, ac in enumerate(cols):
                if not front and ci == 1 and fi == 0:
                    continue                      # the stair window sits between floors on the backs
                window(F, f"{nm}_W{fi}{ci}", ac - wdt / 2, ac + wdt / 2, wz, wz + hgt, c,
                       lit=(rng.random() < lit) or f"{nm}_W{fi}{ci}" in force_lit)
        if front:
            F.box(f"{nm}_Balcony", a0 + 0.4, a1 - 0.4, -0.7, 0, z0 + 4.25, z0 + 4.4, M["stucco"], c)
            F.box(f"{nm}_BalconyRail", a0 + 0.4, a1 - 0.4, -0.7, -0.65, z0 + 5.25, z0 + 5.3, M["coat"], c)
            for k in range(int((a1 - a0 - 0.8) / 0.16)):
                aa = a0 + 0.42 + k * 0.16
                F.box(f"{nm}_Baluster_{k}", aa, aa + 0.02, -0.69, -0.67, z0 + 4.4, z0 + 5.25, M["coat"], c)
            if not pas:
                da = a1 - 1.6
                F.box(f"{nm}_Door", da, da + 1.0, -0.02, 0.01, z0 + 0.15, z0 + 2.5, M["pane"], c)
                F.box(f"{nm}_DoorCase", da - 0.15, da + 1.15, -0.12, 0, z0 + 2.5, z0 + 2.75, M["stucco"], c)
                F.box(f"{nm}_Fan", da + 0.1, da + 0.9, -0.02, 0.01, z0 + 2.75, z0 + 3.2, M["pane_lit"] if rng.random() < 0.5 else M["pane"], c)
        else:
            window(F, f"{nm}_Stair", (a0 + a1) / 2 - 0.4, (a0 + a1) / 2 + 0.4, z0 + 5.0, z0 + 6.2, c, lit=rng.random() < lit)
            F.box(f"{nm}_Drain", a1 - 0.35, a1 - 0.27, -0.12, -0.04, z0, top, M["coat"], c)
            F.box(f"{nm}_Scullery", a0 + 0.6, a0 + 2.6, -1.8, 0, z0, z0 + 2.4, M["brick"], c)
            F.box(f"{nm}_SculleryRoof", a0 + 0.5, a0 + 2.7, -1.95, 0, z0 + 2.4, z0 + 2.55, M["slate"], c)
            F.box(f"{nm}_BackDoor", a1 - 1.6, a1 - 0.8, -0.02, 0.01, z0, z0 + 2.1, M["pane"], c)
    return out


# ================================================================= people seen in lit windows
# Profiles (a forward, z up, feet at 0), facing +a. Only what shows inside the window is kept.
_PROFILES = {
    "man": [(0.16, 0), (0.16, 0.04), (0.06, 0.06), (0.07, 0.5), (0.15, 0.85), (0.12, 1.05), (0.15, 1.28), (0.12, 1.42),
            (0.06, 1.48), (0.085, 1.53), (0.095, 1.565), (0.125, 1.6), (0.1, 1.63), (0.105, 1.66), (0.09, 1.72),
            (0.02, 1.765), (-0.06, 1.75), (-0.095, 1.68), (-0.075, 1.58), (-0.07, 1.5), (-0.14, 1.42), (-0.15, 1.2),
            (-0.18, 0.85), (-0.07, 0.6), (-0.09, 0.06), (-0.11, 0)],
    "old": [(0.2, 0), (0.2, 0.04), (0.1, 0.06), (0.12, 0.44), (0.34, 0.5), (0.32, 0.6), (0.12, 0.62), (0.13, 0.85),
            (0.16, 1.0), (0.13, 1.08), (0.07, 1.12), (0.1, 1.15), (0.13, 1.2), (0.105, 1.23), (0.11, 1.27), (0.08, 1.33),
            (0.0, 1.36), (-0.08, 1.31), (-0.09, 1.22), (-0.08, 1.12), (-0.16, 1.02), (-0.15, 0.62), (-0.02, 0.48),
            (-0.04, 0.06), (-0.05, 0)],
    "woman": [(0.24, 0), (0.17, 0.55), (0.1, 0.95), (0.07, 1.05), (0.13, 1.24), (0.09, 1.36), (0.05, 1.45),
              (0.075, 1.5), (0.08, 1.525), (0.105, 1.56), (0.085, 1.59), (0.085, 1.63), (0.06, 1.67), (0.0, 1.7),
              (-0.08, 1.68), (-0.13, 1.63), (-0.12, 1.56), (-0.07, 1.54), (-0.05, 1.47), (-0.1, 1.3), (-0.08, 1.05),
              (-0.24, 0.95), (-0.22, 0.7), (-0.3, 0)],
}
_SHOULDER = {"man": (0.0, 1.4), "old": (0.0, 1.03), "woman": (0.0, 1.38)}
_ARM = [(-0.04, 0.02), (0.04, 0.02), (0.045, -0.3), (0.04, -0.52), (0.05, -0.58), (0.01, -0.64), (-0.035, -0.6), (-0.045, -0.3)]
_HAT = [(-0.12, 1.715), (0.15, 1.715), (0.15, 1.73), (0.085, 1.735), (0.09, 1.93), (-0.07, 1.93), (-0.065, 1.735), (-0.12, 1.73)]


def _clip(poly, x0, x1, y0, y1):
    """Sutherland-Hodgman: clip a polygon to an axis-aligned rectangle."""
    def cut(pts, inside, inter):
        out = []
        for i, p in enumerate(pts):
            q = pts[i - 1]
            if inside(p):
                if not inside(q): out.append(inter(q, p))
                out.append(p)
            elif inside(q):
                out.append(inter(q, p))
        return out
    def ix(x): return lambda p, q: (x, p[1] + (q[1] - p[1]) * (x - p[0]) / (q[0] - p[0]))
    def iy(y): return lambda p, q: (p[0] + (q[0] - p[0]) * (y - p[1]) / (q[1] - p[1]), y)
    for inside, inter in ((lambda p: p[0] >= x0, ix(x0)), (lambda p: p[0] <= x1, ix(x1)),
                          (lambda p: p[1] >= y0, iy(y0)), (lambda p: p[1] <= y1, iy(y1))):
        poly = cut(poly, inside, inter)
        if not poly: break
    return poly


def window_figure(name, kind, F, a, z_floor, facing, rect, c, hat=None):
    """A person standing (or sitting, "old") in a lit window of facade F, drawn flat against the
    glass: a body (origin at the feet) and a separate arm (origin at the shoulder, parented to the
    body) for the viewer to move. facing = +1 toward +a, -1 toward -a. rect = the glass (a0, a1, z0, z1)."""
    d = -0.045                                       # just in front of the glass, behind the glazing bars
    a0, a1, z0, z1 = rect
    hat = kind == "man" if hat is None else hat
    def prism_at(nm, pts, origin_a, origin_z):
        poly = [(origin_a + facing * u, origin_z + v) for u, v in pts]
        if facing < 0: poly.reverse()
        return poly
    body = prism_at(name, _PROFILES[kind], a, z_floor)
    shapes = [_clip(body, a0, a1, z0, z1)]
    if hat:
        shapes.append(_clip(prism_at(name, _HAT, a, z_floor), a0, a1, z0, z1))
    parts = []
    for k, poly in enumerate(s for s in shapes if len(s) >= 3):
        rel = [(u - a, v - z_floor) for u, v in poly]
        o = prism(f"{name}_P{k}", rel, -0.002, 0.002, M["coat"], C["People"]) if F.faces == "W" else None
        parts.append(o)
    o = join(name, parts, (0, 0, 0)) if len(parts) > 1 else parts[0]
    o.name = o.data.name = name
    o.location = F.p(a, d, z_floor)
    sa, sz = _SHOULDER[kind]
    arm = prism(f"{name}_Arm", [(facing * u, v) for u, v in (_ARM if facing > 0 else list(reversed(_ARM)))], -0.0025, 0.0025, M["coat"], C["People"])
    arm.location = F.p(a + facing * sa, d - 0.006, z_floor + sz)
    o["person"] = kind
    return o, arm
